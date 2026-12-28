package org.bricohams.radio

import android.Manifest
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.http.SslCertificate
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.security.MessageDigest
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.concurrent.Executors

/**
 * Controls a radio through the desktop RadiCodex remote agent: list of saved stations, then the web console of one of
 * them in a locked-down WebView. v2 stations sign in with a key from the Android Keystore; their session
 * is handed to the page with window.radicodexSession() and never goes in a URL. A v2 station that is only reachable
 * through its relay is shown through a loopback bridge (RemoteLoopbackBridgeV2) that lives while this screen is open.
 * With notifications allowed, RemoteShackService keeps the console listening in the background (never transmitting).
 */
class RemoteShackActivity : LocalizedActivity() {
    private var pairing: RemoteTarget? = null
    private var pending: RemoteTarget? = null
    /** The invitation being confirmed. Its code only lives here, in memory, and is dropped once the enrolment ends. */
    private var stagedV2: RemoteLinkV2? = null
    private var enrolling: RemoteAgentV2? = null
    private var web: WebView? = null
    private var status: TextView? = null
    private var pendingMic: PermissionRequest? = null
    /** The last v2 agent whose console was open: it must release the radio before another station is opened. */
    private var controlAgent: RemoteAgentV2? = null
    private var heldUntil = 0L
    private var busy = false
    private var pageLoaded = false
    /** The console is open through the loopback bridge (LAN host unreachable); [bridge] is only alive while the screen is in front. */
    private var viaRelay = false
    private var bridge: RemoteLoopbackBridgeV2? = null
    /** The page's file field waiting for the system picker, and the text waiting for the place to save it. */
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSave: String? = null
    private val pickerTimeout = Runnable { suspendConsole() }
    private val gate = RemoteSessionGate()
    private val hold = RemoteControlHold { SystemClock.elapsedRealtime() }
    private val handler = Handler(Looper.getMainLooper())
    private var renewTask: Runnable? = null
    private var linkState = RemoteLinkState.OPENING
    private var askedNotice = false
    private val linkPoll = object : Runnable {
        override fun run() {
            val view = web ?: return
            view.evaluateJavascript("window.radicodexLink ? window.radicodexLink() : null") { answer ->
                if (view === web) nextLinkState(linkState, answer).let { if (it != linkState) { linkState = it; showNotice() } }
            }
            handler.postDelayed(this, LINK_POLL_MS)
        }
    }
    private val worker = Executors.newSingleThreadExecutor()
    private val keys: DeviceKeys by lazy { keysForTest ?: AndroidKeystoreKeys() }
    private val client: RemoteClientV2 by lazy { RemoteClientV2(keys, transportForTest ?: PinnedHttpsV2) }

    companion object {
        private const val MIC_REQUEST = 72
        private const val NOTICE_REQUEST = 74
        private const val SCAN_REQUEST = 75
        private const val OPEN_FILE_REQUEST = 76
        private const val SAVE_FILE_REQUEST = 77
        /** How long the console stays connected behind the system file picker. */
        internal const val PICKER_HOLD_MS = 120_000L
        private const val LINK_POLL_MS = 5_000L
        private const val RENEW_BEFORE_MS = 120_000L
        private const val RETRY_MS = 15_000L
        private const val LAN_PROBE_MS = 1_500
        private const val REPROBE_MS = 5_000L
        private const val CONTROL_EXPIRY_MS = RemoteControlHold.CONTROL_EXPIRY_MS
        internal const val BLANK_PAGE = "about:blank"
        /** While bridged, the page is replaced before the loopback port is freed; direct stations keep their page. */
        internal fun pageToLoadOnPause(bridged: Boolean): String? = if (bridged) BLANK_PAGE else null
        /** Answer of the page's radicodexDownload(): the proposed file name, made safe, and its text. Null when it has none. */
        internal fun offeredFile(answer: String?): Pair<String, String>? = try {
            val json = JSONObject(answer ?: "")
            val name = json.getString("name").replace(Regex("[^A-Za-z0-9._-]+"), "_").trimStart('.').take(100)
            name.ifEmpty { "radicodex.txt" } to json.getString("text")
        } catch (error: JSONException) { null }
        /** Tests only. */
        internal var keysForTest: DeviceKeys? = null
        internal var transportForTest: RemoteTransportV2? = null
        internal var probeForTest: ((String, Int) -> Boolean)? = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        // A single approved station opens straight away, as before; several show the list.
        pairing = RemoteShackStore.all(this).singleOrNull()?.takeIf { it !is RemoteAgentV2 || it.active }
        (pairing as? RemoteAgentV2)?.let { controlAgent = it }
        // After a restart the agent that held the control before is still the one to release first.
        RemoteShackStore.controlHolder(this)?.let { id -> RemoteShackStore.agents(this).firstOrNull { it.agentId == id }?.let { controlAgent = it } }
        val link = intent?.dataString
        if (link != null && !stageLink(link)) Toast.makeText(this, R.string.remote_pair_invalid, Toast.LENGTH_LONG).show()
        render()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = intent.dataString ?: return
        if (stageLink(link)) render() else Toast.makeText(this, R.string.remote_pair_invalid, Toast.LENGTH_LONG).show()
    }

    /** Parses a link and holds it for confirmation; nothing is saved until the user confirms the detected mode and target. */
    private fun stageLink(link: String): Boolean {
        val invitation = RemoteLinkV2.parse(link)
        if (invitation != null) { stagedV2 = invitation; pending = null; return true }
        pending = RemoteShack.parseAny(link) ?: return false
        stagedV2 = null
        return true
    }

    private fun confirmPending() {
        val parsed = pending ?: return
        if (!RemoteShackStore.save(this, parsed)) { status?.text = getString(R.string.remote_pair_invalid); return }
        pending = null
        switchTo(parsed)
    }

    private fun describe(target: RemoteTarget): String = when (target) {
        is RemoteRelay -> getString(R.string.remote_detected_relay, target.hostPort, target.station)
        is RemotePairing -> getString(R.string.remote_detected_direct, target.host, target.port)
        is RemoteAgentV2 -> label(target)
    }

    private fun label(target: RemoteTarget): String = when (target) {
        is RemotePairing -> getString(R.string.remote_station_direct, target.host, target.port)
        is RemoteRelay -> getString(R.string.remote_station_relay, target.hostPort, target.station)
        is RemoteAgentV2 -> getString(if (target.active) R.string.remote_station_v2 else R.string.remote_station_v2_pending, target.title)
    }

    /** Runs blocking work off the main thread; the answer is dropped if the screen is gone. */
    private fun <T> background(work: () -> T, done: (Result<T>) -> Unit) {
        worker.execute {
            val result = runCatching(work)
            runOnUiThread { if (!isFinishing && !isDestroyed) done(result) }
        }
    }

    private fun errorText(error: Throwable?): String = getString(when {
        error is RemotePinMismatch -> R.string.remote_cert_mismatch
        error is RemoteV2Exception && error.code == "SERVER_PROOF_INVALID" -> R.string.remote_enrol_proof_failed
        error is RemoteV2Exception && error.code == "AGENT_REFUSED" -> R.string.remote_enrol_refused
        error is RemoteV2Exception && error.code == "SESSION_FAILED" -> R.string.remote_session_failed
        else -> R.string.remote_connect_failed
    })

    /** One radio per client: before another station opens, the previous v2 agent must confirm it released the radio. */
    private fun switchTo(target: RemoteTarget) {
        val previous = controlAgent
        if (SystemClock.elapsedRealtime() < heldUntil) { showStatus(getString(R.string.remote_switch_refused)); return }
        if (previous == null || (target is RemoteAgentV2 && target.agentId == previous.agentId)) { open(target); return }
        if (busy) return
        busy = true
        background({
            if (target is RemoteAgentV2 && target.agentId == previous.agentId) ReleaseOutcome.RELEASED else client.releaseOutcome(previous)
        }) { result ->
            busy = false
            val outcome = result.getOrDefault(ReleaseOutcome.UNREACHABLE)
            // Only an agent that stays unreachable for the whole expiry time has dropped the control on its own;
            // one that answered (a 503, a refusal) restarts the wait.
            if (outcome == ReleaseOutcome.RELEASED || hold.releaseFailed(previous.agentId, reached = outcome == ReleaseOutcome.REFUSED)) {
                hold.clear(); holdControl(null); open(target)
            }
            else showStatus(getString(R.string.remote_switch_refused))
        }
    }

    private fun holdControl(agent: RemoteAgentV2?) {
        controlAgent = agent
        RemoteShackStore.setControlHolder(this, agent?.agentId)
    }

    private fun open(target: RemoteTarget) {
        pairing = target
        if (target is RemoteAgentV2) holdControl(target)
        render()
    }

    private fun choose(target: RemoteTarget) {
        if (target is RemoteAgentV2 && !target.active) { enrolling = target; render(); return }
        switchTo(target)
    }

    private fun startEnrol() {
        val link = stagedV2 ?: return
        val saved = RemoteShackStore.agents(this).firstOrNull { it.agentId == link.agentId }
        if (saved != null) {
            // A pending enrolment keeps its key: it has to be cancelled before another invitation of that agent.
            showStatus(getString(if (saved.active) R.string.remote_already_saved else R.string.remote_enrol_pending_exists))
            return
        }
        if (busy) return
        busy = true
        status?.text = getString(R.string.remote_enrol_working)
        // The station is saved by the worker, so a closed screen never leaves a key without its station.
        background({ client.enroll(link, "RadiCodex Android").also { RemoteShackStore.put(this, it) } }) { result ->
            busy = false
            stagedV2 = null
            val agent = result.getOrNull()
            if (agent != null) { enrolling = agent; render() }
            else { render(); showStatus(errorText(result.exceptionOrNull())) }
        }
    }

    private fun checkEnrol(agent: RemoteAgentV2) {
        if (busy) return
        busy = true
        background({
            client.enrollState(agent).also { state ->
                when (state) {
                    is RemoteEnrolStateV2.Active -> RemoteShackStore.put(this, state.agent)
                    RemoteEnrolStateV2.Rejected, RemoteEnrolStateV2.Expired -> RemoteStationsV2.forget(this, keys, agent)
                    RemoteEnrolStateV2.Pending -> Unit
                }
            }
        }) { result ->
            busy = false
            when (val state = result.getOrNull()) {
                is RemoteEnrolStateV2.Active -> { enrolling = null; switchTo(state.agent) }
                RemoteEnrolStateV2.Pending -> showStatus(getString(R.string.remote_enrol_waiting))
                RemoteEnrolStateV2.Rejected, RemoteEnrolStateV2.Expired -> {
                    enrolling = null; render(); showStatus(getString(R.string.remote_enrol_rejected))
                }
                null -> showStatus(errorText(result.exceptionOrNull()))
            }
        }
    }

    private fun root(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(getColor(R.color.brand_background))
        setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            } else {
                @Suppress("DEPRECATION")
                view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                    insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }
    }

    private fun mayNotify(): Boolean = getSystemService(NotificationManager::class.java).areNotificationsEnabled()

    /** Starts or refreshes the background listening notice; without notifications the console stops in the background instead. */
    private fun showNotice() {
        val target = pairing ?: return
        if (!mayNotify()) return
        RemoteShackService.onDisconnect = { disconnect() }
        RemoteShackService.show(this, label(target), linkState)
    }

    private fun startNotice() {
        handler.removeCallbacks(linkPoll)
        linkState = RemoteLinkState.OPENING
        if (Build.VERSION.SDK_INT >= 33 && !askedNotice && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            askedNotice = true
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTICE_REQUEST)
        }
        showNotice()
        handler.postDelayed(linkPoll, LINK_POLL_MS)
    }

    private fun stopNotice() {
        handler.removeCallbacks(linkPoll)
        RemoteShackService.stop(this)
    }

    /** The Disconnect button of the notice: the page lets go of the PTT, the station gets its radio back and the list is shown. */
    private fun disconnect() {
        if (isFinishing || isDestroyed) return
        releasePage()
        val agent = controlAgent
        pairing = null
        render()
        if (agent == null) return
        background({ client.release(agent) }) { result ->
            if (result.getOrDefault(false) && controlAgent?.agentId == agent.agentId && pairing == null) holdControl(null)
        }
    }

    /** Tells the page to release PTT first (the agent's 1 s heartbeat is the backstop) and to stop any rotor motion. */
    private fun releasePage() {
        web?.evaluateJavascript("window.dispatchEvent(new Event('radicodex-release'))", null)
        web?.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null)
    }

    private fun scan() {
        @Suppress("DEPRECATION") startActivityForResult(Intent(this, QrPairingActivity::class.java), SCAN_REQUEST)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
        val chosen = data?.data?.takeIf { resultCode == RESULT_OK }
        if (requestCode == OPEN_FILE_REQUEST) { answerFile(chosen); return }
        if (requestCode == SAVE_FILE_REQUEST) { writeSave(chosen); return }
        if (requestCode != SCAN_REQUEST || resultCode != RESULT_OK) return
        val link = data?.getStringExtra(QrPairingActivity.EXTRA_LINK) ?: return
        if (stageLink(link)) render() else showStatus(getString(R.string.remote_pair_invalid))
    }

    private fun answerFile(uri: Uri?) {
        val callback = fileCallback
        fileCallback = null
        callback?.onReceiveValue(uri?.let { arrayOf(it) })
    }

    private fun pick(intent: Intent, request: Int): Boolean = try {
        @Suppress("DEPRECATION") startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), request)
        true
    } catch (error: ActivityNotFoundException) {
        showStatus(getString(R.string.remote_no_file_picker))
        false
    }

    /** Only a file created by the console itself: the blob must belong to the station's origin and the page must still be its own. */
    private fun download(view: WebView, url: String, current: RemoteTarget) {
        if (pendingSave != null || view !== web || !url.startsWith("blob:") || !allowed(view.url, current) ||
            !originAllowed(current, url.removePrefix("blob:").substringBeforeLast('/'))) return
        view.evaluateJavascript("window.radicodexDownload ? window.radicodexDownload(${JSONObject.quote(url)}) : null") { answer ->
            if (view !== web || pendingSave != null) return@evaluateJavascript
            val file = offeredFile(answer)
            if (file == null) { showStatus(getString(R.string.remote_save_unsupported)); return@evaluateJavascript }
            pendingSave = file.second
            // A generic type keeps the ".adi" extension; with text/plain Android would add ".txt".
            val type = if (file.first.endsWith(".json")) "application/json" else "application/octet-stream"
            if (!pick(Intent(Intent.ACTION_CREATE_DOCUMENT).setType(type).putExtra(Intent.EXTRA_TITLE, file.first), SAVE_FILE_REQUEST)) pendingSave = null
        }
    }

    private fun writeSave(uri: Uri?) {
        val text = pendingSave
        pendingSave = null
        if (uri == null) { showStatus(getString(R.string.export_cancelled)); return }
        background({
            // Android closed the app behind the picker: the chosen file exists but there is nothing left to write.
            if (text == null) throw IOException(getString(R.string.remote_save_lost))
            val stream = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
            stream.bufferedWriter(Charsets.UTF_8).use { it.write(text) }
        }) { result ->
            showStatus(result.exceptionOrNull()?.let { getString(R.string.export_write_error, it.message ?: it.javaClass.simpleName) }
                ?: getString(R.string.export_saved))
        }
    }

    private fun render() {
        answerFile(null)
        stopRenewing()
        stopNotice()
        closeBridge()
        pageLoaded = false
        web?.let { it.stopLoading(); it.destroy() }
        web = null
        val invitation = stagedV2
        val waiting = enrolling
        when {
            invitation != null -> invitationScreen(invitation)
            waiting != null -> numberScreen(waiting)
            pairing == null || pending != null -> pairingScreen()
            else -> consoleScreen()
        }
        // The pairing screens can show an invitation: no screenshots of them.
        if (web == null) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun invitationScreen(link: RemoteLinkV2) {
        val pad = Brand.dp(this, 16)
        val layout = root().apply { setPadding(pad, pad, pad, pad) }
        layout.addView(Brand.heading(this, getString(R.string.remote_shack_title)))
        layout.addView(Brand.text(this, 15f).apply { text = getString(R.string.remote_detected_v2, link.host, link.port); setPadding(0, pad, 0, pad) })
        layout.addView(BrandUi.primaryButton(this, getString(R.string.remote_enrol)) { startEnrol() })
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_pair_cancel)) { stagedV2 = null; render() })
        status = Brand.text(this, 14f).apply { setPadding(0, pad, 0, 0) }
        layout.addView(status)
        setContentView(layout)
    }

    private fun numberScreen(agent: RemoteAgentV2) {
        val pad = Brand.dp(this, 16)
        val layout = root().apply { setPadding(pad, pad, pad, pad) }
        layout.addView(Brand.heading(this, getString(R.string.remote_shack_title)))
        layout.addView(Brand.text(this, 15f).apply {
            text = getString(R.string.remote_enrol_number, agent.enrolment?.number ?: "")
            setPadding(0, pad, 0, pad)
        })
        layout.addView(BrandUi.primaryButton(this, getString(R.string.remote_enrol_check)) { checkEnrol(agent) })
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_enrol_later)) { enrolling = null; render() })
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_enrol_cancel)) { forgetStation(agent) })
        status = Brand.text(this, 14f).apply { setPadding(0, pad, 0, 0) }
        layout.addView(status)
        setContentView(layout)
    }

    private fun stationList(layout: LinearLayout) {
        val stations = RemoteShackStore.all(this)
        if (stations.isEmpty()) return
        layout.addView(Brand.text(this, 17f, bold = true).apply {
            text = getString(R.string.remote_stations_title)
            isFocusable = true
            setPadding(0, Brand.dp(this@RemoteShackActivity, 12), 0, 0)
        })
        for (target in stations) {
            val name = label(target)
            layout.addView(BrandUi.primaryButton(this, name) { choose(target) }.apply { contentDescription = name })
            val actions = ButtonRow(this)
            if (target is RemoteAgentV2) {
                actions.addView(BrandUi.secondaryButton(this, getString(R.string.remote_station_rename)) { rename(target) }.apply {
                    contentDescription = getString(R.string.remote_station_rename_named, name)
                })
                actions.addView(BrandUi.secondaryButton(this, getString(R.string.remote_station_address)) { editAddress(target) }.apply {
                    contentDescription = getString(R.string.remote_station_address_named, name)
                })
            }
            actions.addView(BrandUi.secondaryButton(this, getString(R.string.remote_station_remove)) { confirmForget(target) }.apply {
                contentDescription = getString(R.string.remote_station_remove_named, name)
            })
            layout.addView(actions)
        }
    }

    /** The name is only a label on this phone. */
    private fun rename(agent: RemoteAgentV2) {
        val input = EditText(this).apply {
            setText(if (agent.name == agent.host) "" else agent.name)
            hint = agent.host
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            filters = arrayOf(android.text.InputFilter.LengthFilter(40))
            setSingleLine(true)
        }
        AlertDialog.Builder(this).setTitle(R.string.remote_station_rename).setView(input)
            .setPositiveButton(R.string.remote_address_save) { _, _ -> replaceStation(agent.renamed(input.text.toString())) }
            .setNegativeButton(R.string.remote_pair_cancel, null).show()
    }

    private fun replaceStation(agent: RemoteAgentV2) {
        RemoteShackStore.put(this, agent)
        if ((pairing as? RemoteAgentV2)?.agentId == agent.agentId) pairing = agent
        if (controlAgent?.agentId == agent.agentId) controlAgent = agent
        render()
    }

    /** Keeps the key, the pin and the approval: only where the agent is reached changes. */
    private fun editAddress(agent: RemoteAgentV2) {
        val input = EditText(this).apply {
            setText(agent.hostPort)
            hint = getString(R.string.remote_address_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine(true)
        }
        AlertDialog.Builder(this).setTitle(R.string.remote_station_address).setView(input)
            .setPositiveButton(R.string.remote_address_save) { _, _ ->
                val text = input.text.toString().trim().lowercase(java.util.Locale.ROOT)
                val host = text.substringBeforeLast(':', "")
                val port = text.substringAfterLast(':', "").takeIf { it.all { c -> c in '0'..'9' } && it.length in 1..5 }?.toInt()
                if (port == null || !RemoteAuthV2.validHost(host) || !RemoteAuthV2.validPort(port)) {
                    Toast.makeText(this, R.string.remote_address_invalid, Toast.LENGTH_LONG).show()
                    return@setPositiveButton
                }
                replaceStation(agent.moved(host, port))
            }
            .setNegativeButton(R.string.remote_pair_cancel, null).show()
    }

    private fun pairingScreen() {
        val pad = Brand.dp(this, 16)
        val layout = root().apply { setPadding(pad, pad, pad, pad) }
        layout.addView(Brand.heading(this, getString(R.string.remote_shack_title)))
        val staged = pending
        if (staged != null) {
            layout.addView(Brand.text(this, 15f).apply { text = describe(staged); setPadding(0, pad, 0, pad) })
            layout.addView(BrandUi.primaryButton(this, getString(R.string.remote_pair_confirm)) { confirmPending() })
            layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_pair_cancel)) { pending = null; render() })
            status = Brand.text(this, 14f).apply { setPadding(0, pad, 0, 0) }
            layout.addView(status)
            setContentView(layout)
            return
        }
        stationList(layout)
        layout.addView(Brand.text(this, 15f).apply { text = getString(R.string.remote_pair_help); setPadding(0, pad, 0, pad) })
        val input = EditText(this).apply {
            hint = getString(R.string.remote_pair_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine(false); minLines = 3
        }
        if (packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY))
            layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_scan)) { scan() })
        layout.addView(input)
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_paste)) { paste(input) })
        layout.addView(BrandUi.primaryButton(this, getString(R.string.remote_pair)) {
            if (stageLink(input.text.toString())) { input.setText(""); render() }
            else status?.text = getString(R.string.remote_pair_invalid)
        })
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_own_server)) { startActivity(Intent(this, RemoteStationActivity::class.java)) })
        status = Brand.text(this, 14f).apply { setPadding(0, pad, 0, 0) }
        layout.addView(status)
        setContentView(android.widget.ScrollView(this).apply { isFillViewport = true; addView(layout) })
    }

    private fun paste(input: EditText) {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val text = clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()
        if (text.isNullOrBlank()) status?.text = getString(R.string.remote_clipboard_empty) else input.setText(text.trim())
    }

    private fun consoleScreen() {
        val current = pairing ?: return
        val layout = root()
        val touch = Brand.dp(this, 48)
        fun action(glyph: String, description: String, click: () -> Unit) = Brand.text(this, 22f, bold = true).apply {
            text = glyph
            contentDescription = description
            gravity = Gravity.CENTER
            minWidth = touch; minHeight = touch
            minimumWidth = touch; minimumHeight = touch
            isClickable = true; isFocusable = true
            setOnClickListener { click() }
        }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        bar.addView(action("←", getString(R.string.remote_back)) { finish() }, LinearLayout.LayoutParams(-2, touch))
        bar.addView(Brand.text(this, 16f, bold = true).apply {
            text = getString(R.string.remote_shack_title)
            maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(0, -2, 1f))
        bar.addView(action("⋮", getString(R.string.remote_more)) { showMore() }, LinearLayout.LayoutParams(-2, touch))
        layout.addView(bar, LinearLayout.LayoutParams(-1, touch))
        status = Brand.text(this, 14f).apply { visibility = View.GONE; setPadding(Brand.dp(this@RemoteShackActivity, 12), 0, 0, 0) }
        layout.addView(status)
        val view = WebView(this)
        configure(view, current)
        layout.addView(view, LinearLayout.LayoutParams(-1, 0, 1f))
        web = view
        setContentView(layout)
        loadConsole(view, current)
    }

    /** The agent did not answer: it is tried again while the screen is in front. */
    private var waiting = false
    private var inFront = false
    private val reprobe = Runnable {
        val view = web
        val current = pairing
        if (view != null && current != null) loadConsole(view, current)
    }

    private fun closeBridge() {
        bridge?.close()
        bridge = null
    }

    /** True unless the LAN host definitely cannot be reached (nothing connected, no request byte sent). */
    private fun lanReachable(host: String, port: Int): Boolean = probeForTest?.invoke(host, port) ?: try {
        java.net.Socket().use { it.connect(java.net.InetSocketAddress(host, port), LAN_PROBE_MS) }
        true
    } catch (error: IOException) {
        !(error is java.net.ConnectException || error is java.net.NoRouteToHostException || error is java.net.UnknownHostException ||
            error is java.net.SocketTimeoutException)
    }

    /** The browser takes two minutes to give up on a computer that is off, with a blank page meanwhile: ask first and say so. */
    private fun loadDirect(view: WebView, current: RemoteTarget) {
        viaRelay = false
        val (host, port) = when (current) {
            is RemoteAgentV2 -> current.host to current.port
            is RemotePairing -> current.host to current.port
            else -> { view.loadUrl(current.consoleUrl); return }
        }
        background({ lanReachable(host, port) }) { result ->
            if (web !== view || pairing != current) return@background
            if (result.getOrDefault(true)) { status?.visibility = View.GONE; view.loadUrl(current.consoleUrl); return@background }
            waiting = true
            if (!inFront) return@background
            status?.apply { text = getString(R.string.remote_agent_unreachable, "$host:$port"); visibility = View.VISIBLE }
            handler.postDelayed(reprobe, REPROBE_MS)
        }
    }

    /** A v2 station with a relay whose LAN host is out of reach is opened through the in-app loopback bridge. */
    private fun loadConsole(view: WebView, current: RemoteTarget) {
        handler.removeCallbacks(reprobe)
        waiting = false
        if (current !is RemoteAgentV2 || current.relay == null) { loadDirect(view, current); return }
        background({ lanReachable(current.host, current.port) }) { result ->
            if (web !== view || pairing != current) return@background
            if (result.getOrDefault(true)) { viaRelay = false; pageLoaded = false; view.loadUrl(current.consoleUrl); return@background }
            closeBridge()
            val relay = current.relay ?: return@background
            try {
                val started = RemoteLoopbackBridgeV2(current, preferredPort = RemoteShackStore.bridgePort(this, current.agentId)) { PinnedRelayHttpsV2().open(relay, current.agentId, current.spki) }.start()
                bridge = started
                RemoteShackStore.keepBridgePort(this, current.agentId, started.port)
                viaRelay = true
                pageLoaded = false
                view.loadUrl(started.entryUrl)
            } catch (error: IOException) {
                showStatus(getString(R.string.remote_session_failed))
            }
        }
    }

    private fun showMore() {
        val labels = arrayOf(getString(R.string.remote_reload), getString(R.string.remote_forget), getString(R.string.remote_stations))
        AlertDialog.Builder(this).setItems(labels) { _, which ->
            when (which) {
                0 -> { val view = web; val agent = pairing
                    if (view != null && agent is RemoteAgentV2 && agent.relay != null && !viaRelay) loadConsole(view, agent) else web?.reload() }
                1 -> pairing?.let { confirmForget(it) }
                else -> { pairing = null; render() }
            }
        }.show()
    }

    private fun confirmForget(target: RemoteTarget) {
        AlertDialog.Builder(this).setTitle(R.string.remote_forget_title).setMessage(R.string.remote_forget_message)
            .setPositiveButton(R.string.remote_forget) { _, _ -> forgetStation(target) }
            .setNegativeButton(R.string.remote_pair_cancel, null).show()
    }

    /** A v2 station is released first (while its key still exists), then removed together with its key. */
    private fun forgetStation(target: RemoteTarget) {
        fun after() {
            if (pairing == target || (target is RemoteAgentV2 && (pairing as? RemoteAgentV2)?.agentId == target.agentId)) pairing = null
            if (target is RemoteAgentV2 && enrolling?.agentId == target.agentId) enrolling = null
            render()
        }
        if (target !is RemoteAgentV2) { RemoteShackStore.remove(this, target); after(); return }
        val holding = controlAgent?.agentId == target.agentId
        if (busy) return
        busy = true
        background({
            val released = !holding || client.release(target)
            RemoteStationsV2.forget(this, keys, target)
            released
        }) { result ->
            busy = false
            if (holding) {
                holdControl(null)
                // Not confirmed: the agent drops the control on its own once the session expires.
                if (result.getOrDefault(false) != true) heldUntil = SystemClock.elapsedRealtime() + CONTROL_EXPIRY_MS
            }
            after()
        }
    }

    private fun stopRenewing() {
        gate.cancel()
        renewTask?.let { handler.removeCallbacks(it) }
        renewTask = null
    }

    /** Opens or renews the session and hands it to the page only if the page still shows this agent and its key. */
    private fun deliverSession(view: WebView, agent: RemoteAgentV2) {
        renewTask?.let { handler.removeCallbacks(it) }
        val ticket = gate.begin(agent)
        background({ client.openSession(agent) }) { result ->
            if (!gate.accept(ticket, pairing) || web !== view) return@background
            val session = result.getOrNull()
            if (session == null) {
                showStatus(errorText(result.exceptionOrNull()))
                if (result.exceptionOrNull() !is RemotePinMismatch) renewLater(view, agent, RETRY_MS)
                return@background
            }
            val cert = view.certificate?.let { x509(it) }
            val bridged = bridge
            val trusted = if (bridged != null) agent.active && RemoteLoopbackBridgeV2.sameOrigin(bridged.origin, view.url)
                else RemoteAuthV2.mayReceiveSession(agent, view.url, cert)
            if (!trusted) { showStatus(getString(R.string.remote_cert_mismatch)); return@background }
            view.evaluateJavascript("window.radicodexSession && window.radicodexSession(${JSONObject.quote(session.token)})", null)
            // The relay may have been set up, changed or removed after this phone was enrolled.
            val current = session.applied(agent)
            if (current != agent) {
                RemoteShackStore.put(this, current)
                pairing = current
                if (controlAgent?.agentId == current.agentId) controlAgent = current
            }
            renewLater(view, current, maxOf(session.expiresInMs - RENEW_BEFORE_MS, RETRY_MS))
        }
    }

    private fun renewLater(view: WebView, agent: RemoteAgentV2, delayMs: Long) {
        val task = Runnable { if (web === view && pairing == agent) deliverSession(view, agent) }
        renewTask = task
        handler.postDelayed(task, delayMs)
    }

    private fun configure(view: WebView, current: RemoteTarget) {
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION") allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION") allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false)
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
        }
        view.webViewClient = object : WebViewClient() {
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                // v2: the agent's key is pinned, so a renewed certificate with the same key is still accepted.
                if (current is RemoteAgentV2) {
                    if (RemoteAuthV2.maySkipCertificateError(current, error.url, error.certificate?.let { x509(it) })) {
                        handler.proceed()
                    } else {
                        handler.cancel()
                        showStatus(getString(R.string.remote_cert_mismatch))
                    }
                    return
                }
                // Relay mode relies on system CA validation only: never bypass.
                if (current !is RemotePairing) {
                    handler.cancel()
                    showStatus(getString(R.string.remote_cert_invalid))
                    return
                }
                val seen = error.certificate?.let { x509(it) }?.let { RemoteShack.fingerprintOf(it) }
                if (seen != null && sameHost(error.url, current) &&
                    MessageDigest.isEqual(seen.toByteArray(), current.fingerprint.toByteArray())) {
                    handler.proceed()
                } else {
                    handler.cancel()
                    showStatus(getString(R.string.remote_cert_mismatch))
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (view !== web) return
                // The blank page loaded on pause never receives a session.
                if (url == BLANK_PAGE) return
                pageLoaded = true
                startNotice()
                if (current is RemoteAgentV2) deliverSession(view, current)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (allowed(request.url.toString(), current)) return false
                if (request.url.scheme == "http" || request.url.scheme == "https") {
                    try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (error: android.content.ActivityNotFoundException) { }
                }
                return true
            }
        }
        view.setDownloadListener { url, _, _, _, _ -> download(view, url, current) }
        view.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams?): Boolean {
                answerFile(null)
                if (view !== web || !allowed(view.url, current)) { callback.onReceiveValue(null); return true }
                fileCallback = callback
                // Any type: phones do not know the MIME type of .adi or pass files and would grey them out.
                if (!pick(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), OPEN_FILE_REQUEST)) answerFile(null)
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                val wantsMic = PermissionRequest.RESOURCE_AUDIO_CAPTURE in request.resources
                if (!wantsMic || !originAllowed(current, request.origin?.toString())) { request.deny(); return }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    return
                }
                pendingMic?.deny()
                pendingMic = request
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC_REQUEST)
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingMic === request) pendingMic = null
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) =
                callback.invoke(origin, false, false)

            override fun onJsConfirm(view: WebView, url: String?, message: String?, result: JsResult) =
                WebConfirm.show(this@RemoteShackActivity, message, result)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == NOTICE_REQUEST && pageLoaded) showNotice()
        if (requestCode != MIC_REQUEST) return
        val request = pendingMic ?: return
        pendingMic = null
        val target = pairing
        if (target != null && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED &&
            originAllowed(target, request.origin?.toString())) {
            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } else {
            request.deny()
            Toast.makeText(this, R.string.remote_mic_denied, Toast.LENGTH_LONG).show()
        }
    }

    /** The microphone goes to the console's own origin only: the bridge origin while bridged, the station's https origin otherwise. */
    private fun originAllowed(target: RemoteTarget, origin: String?): Boolean {
        val bridged = bridge
        if (bridged != null) return origin == bridged.origin || origin == bridged.origin + "/"
        return RemoteShack.originMatches(target, origin)
    }

    private fun allowed(url: String?, current: RemoteTarget): Boolean = when (current) {
        is RemoteAgentV2 -> bridge?.let { RemoteLoopbackBridgeV2.sameOrigin(it.origin, url) } ?: RemoteAuthV2.sameOrigin(current, url)
        is RemotePairing -> sameHost(url, current)
        is RemoteRelay -> {
            val uri = try { Uri.parse(url ?: "") } catch (error: RuntimeException) { null }
            uri != null && current.allows(uri.scheme, uri.host, uri.port, uri.path, uri.pathSegments)
        }
    }

    private fun sameHost(url: String?, current: RemotePairing): Boolean {
        val uri = try { Uri.parse(url ?: return false) } catch (error: RuntimeException) { return false }
        val port = if (uri.port == -1) 443 else uri.port
        return uri.scheme == "https" && uri.host.equals(current.host, ignoreCase = true) && port == current.port
    }

    private fun x509(certificate: SslCertificate): X509Certificate? {
        if (Build.VERSION.SDK_INT >= 29) return certificate.x509Certificate
        val der = SslCertificate.saveState(certificate)?.getByteArray("x509-certificate") ?: return null
        return try {
            CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(der)) as? X509Certificate
        } catch (error: java.security.GeneralSecurityException) { null }
    }

    private fun showStatus(message: String) {
        status?.apply { text = message; visibility = View.VISIBLE }
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }

    override fun onResume() {
        super.onResume()
        inFront = true
        handler.removeCallbacks(pickerTimeout)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web?.onResume()
        if (web != null && pageLoaded && !RemoteShackService.running) startNotice()
        // The session may have run out while paused: ask for a fresh one.
        val view = web
        val agent = pairing
        if (waiting) { handler.removeCallbacks(reprobe); handler.post(reprobe); return }
        if (view != null && agent is RemoteAgentV2 && viaRelay && bridge == null) { loadConsole(view, agent); return }
        // Opened at home and resumed away from it: the page still points at the LAN, so it is opened again through the relay.
        if (view != null && agent is RemoteAgentV2 && agent.relay != null && !viaRelay && pageLoaded) {
            background({ lanReachable(agent.host, agent.port) }) { result ->
                if (web === view && pairing == agent && !viaRelay && !result.getOrDefault(true)) loadConsole(view, agent)
            }
        }
        if (view != null && pageLoaded && agent is RemoteAgentV2 && renewTask == null) deliverSession(view, agent)
    }

    override fun onPause() {
        inFront = false
        handler.removeCallbacks(reprobe)
        releasePage()
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // With its notice on screen the console keeps listening; the page never transmits while it is hidden.
        if (web != null && pageLoaded && !isFinishing && RemoteShackService.running && mayNotify()) { super.onPause(); return }
        // The system file picker is in front for a moment: closing the console now would lose the page that asked for the file.
        if (web != null && pageLoaded && !isFinishing && (fileCallback != null || pendingSave != null)) {
            handler.postDelayed(pickerTimeout, PICKER_HOLD_MS)
            super.onPause()
            return
        }
        suspendConsole()
        super.onPause()
    }

    private fun suspendConsole() {
        // The bridge port is about to be freed: the page must not keep reconnecting to it with the session token.
        pageToLoadOnPause(bridge != null)?.let { blank -> pageLoaded = false; web?.loadUrl(blank) }
        web?.onPause()
        stopNotice()
        stopRenewing()
        closeBridge()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val view = web
        if (view != null && view.canGoBack()) view.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onDestroy() {
        handler.removeCallbacks(pickerTimeout)
        handler.removeCallbacks(reprobe)
        stopNotice()
        stopRenewing()
        closeBridge()
        worker.shutdown()
        web?.destroy()
        web = null
        super.onDestroy()
    }
}
