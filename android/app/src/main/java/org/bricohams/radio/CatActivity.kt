package org.bricohams.radio

import android.app.Activity
import android.Manifest
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.view.WindowInsets
import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * CAT screen (USB only: there is no Bluetooth CAT transport). All radio I/O runs on [worker] (tracking, leases, commands)
 * or on [txWorker] (SSTV transmission, so Stop TX never waits behind it); the UI thread only renders. The manifest
 * declares configChanges for this activity so rotation does not drop the USB connection.
 */
class CatActivity : LocalizedActivity() {
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val txWorker = Executors.newSingleThreadExecutor()
    private val audioWorker = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private lateinit var callsign: TextView
    private lateinit var sstvStatus: TextView
    private lateinit var picture: ImageView
    private lateinit var savePicture: Button
    private var received: Bitmap? = null
    private lateinit var sstvModeSpinner: Spinner
    private lateinit var caption: SstvCaptionView
    private lateinit var stopTransmit: Button
    /** Modes that fit the radio's transmit cap; the long ones (Martin M1, Scottie S1, PD120 and longer) are receive-only. */
    private val transmitModes = SstvModes.ALL.filter { Sstv.durationSeconds(it) * 1000 <= CatTransmitter.MAX_AUDIO_MS }
    private var capture: LiveAudio? = null
    private var passRecorder: PassRecorder? = null
    private val manager by lazy { getSystemService(USB_SERVICE) as UsbManager }
    private lateinit var status: TextView
    override val statusLine get() = status
    private var requested: UsbDevice? = null
    private var awaitingPermission = false
    private var lastRadio: Pair<Int, Int>? = null
    private var reattachWatch = false
    private var pendingAudio: (() -> Unit)? = null
    /** The gallery or the camera is in front: this screen is stopped, but the picture needs the open link. */
    @Volatile private var pickingImage = false
    /** Leaving the picker with Home must not keep the radio tuned for ever. */
    private val pickerTimeout = Runnable { if (!foreground) suspendConnection(getString(R.string.cat_suspended)) }
    @Volatile private var transport: RadioBytes? = null
        set(value) {
            field = value
            // Leaving the screen releases the radio, so it must not go to sleep on its own while connected.
            runOnUiThread { status.keepScreenOn = value != null }
        }
    @Volatile private var protocol: CatProtocol? = null
    @Volatile private var busy = false
    @Volatile private var foreground = false
    @Volatile private var generation = 0
    @Volatile private var transmitter: CatTransmitter? = null
    @Volatile private var txFuture: Future<*>? = null
    @Volatile private var lease: CatLease? = null
    @Volatile private var leaseFuture: ScheduledFuture<*>? = null
    private val controls = ArrayList<Button>()
    private var selectedPlan: SatellitePlan? = null
    private var uplinkField: EditText? = null
    @Volatile private var trackingRequested = false
    @Volatile private var tracker: SatelliteTracking? = null
    private var orbit: SatelliteOrbit? = null
    private val detachReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (intent.action == UsbManager.ACTION_USB_DEVICE_DETACHED && device?.deviceName == requested?.deviceName) {
                detached()
            }
        }
    }
    private fun detached() {
        requested = null
        suspendConnection(getString(R.string.cat_usb_detached))
        watchReattach()
    }
    private val permissionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != USB_PERMISSION) return
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (device == null || device.deviceName != requested?.deviceName) {
                status.setText(R.string.cat_stale_permission)
                return
            }
            awaitingPermission = false
            if (manager.hasPermission(device)) connect(device) else {
                CatLog.record(this@CatActivity, "CAT USB permission denied for ${CatLink.usbId(device.vendorId, device.productId)}")
                status.setText(R.string.cat_permission_denied)
            }
        }
    }
    private val reattachCheck = object : Runnable {
        override fun run() {
            if (!reattachWatch || !foreground) return
            val id = lastRadio
            val device = if (id == null || busy || protocol != null) null else
                manager.deviceList.values.firstOrNull {
                    it.vendorId == id.first && it.productId == id.second && SerialRadio.description(it) != null
                }
            if (device == null) {
                mainHandler.postDelayed(this, 1000)
                return
            }
            reattachWatch = false
            status.setText(R.string.cat_usb_reattached)
            requestUsbPermission(device)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val content = MaxWidthLinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = (16 * resources.displayMetrics.density).toInt()
            setPadding(padding, padding, padding, padding)
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(bars.left + padding, bars.top + padding, bars.right + padding, bars.bottom + padding)
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(insets.systemWindowInsetLeft + padding, insets.systemWindowInsetTop + padding,
                        insets.systemWindowInsetRight + padding, insets.systemWindowInsetBottom + padding)
                }
                insets
            }
        }
        status = TextView(this).apply {
            setText(R.string.cat_intro)
            textSize = 17f
        }
        content.addView(status)
        content.addView(Brand.card(this).apply {
            addView(Brand.text(this@CatActivity, 16f, bold = true).apply { setText(R.string.cat_sat_steps_title) })
            addView(Brand.text(this@CatActivity, 15f).apply { setText(R.string.cat_sat_steps) })
        })
        content.addView(TextView(this).apply { setText(R.string.cat_help) })
        content.addView(BrandUi.sectionHeader(this, getString(R.string.cat_section_connect), getString(R.string.cat_help_connect), "ayuda-quansheng"))
        fun button(label: Int, action: () -> Unit): Button {
            val button = Button(this).apply { setText(label); setOnClickListener { action() } }
            controls.add(button); content.addView(button)
            return button
        }
        button(R.string.cat_choose_device) { chooseDevice() }
        button(R.string.cat_query) { operation { requireNotNull(protocol) { getString(R.string.cat_connect_first) }.query() } }
        content.addView(BrandUi.sectionHeader(this, getString(R.string.cat_section_tune), getString(R.string.cat_help_tune), "ayuda-quansheng"))
        content.addView(TextView(this).apply { setText(R.string.cat_frequency_label) })
        val frequency = EditText(this).apply {
            id = R.id.cat_frequency
            hint = "145.80000"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        content.addView(frequency)
        button(R.string.cat_tune) {
            val value = frequency.text.toString().toBigDecimalOrNull()
            val scaled = value?.movePointRight(5)?.stripTrailingZeros()
            if (scaled == null || scaled.scale() > 0 || scaled < java.math.BigDecimal(13600000) ||
                scaled > java.math.BigDecimal(47000000) || !CatProtocol.inBand(scaled.toLong())) {
                status.setText(R.string.cat_invalid_frequency)
            } else {
                val target = scaled.longValueExact()
                operation {
                    val cat = requireNotNull(protocol) { getString(R.string.cat_connect_first) }
                    cancelLease()
                    val state = cat.tune(target)
                    startLease(cat, target)
                    getString(R.string.cat_tune_active, state.frequency10Hz * 10)
                }
            }
        }
        button(R.string.cat_stop) {
            operation {
                val cat = requireNotNull(protocol) { getString(R.string.cat_connect_first) }
                cancelLease()
                cat.stop()
                getString(R.string.cat_stop_done)
            }
        }.also { BrandUi.styleButton(it, BrandUi.ButtonKind.DANGER) }
        button(R.string.usb_disconnect) { operation { closeRadio(); null } }
        content.addView(BrandUi.sectionHeader(this, getString(R.string.cat_section_sstv), getString(R.string.cat_help_sstv), "ayuda-quansheng"))
        content.addView(TextView(this).apply { setText(R.string.cat_sstv_help) })
        callsign = TextView(this).apply {
            id = R.id.cat_callsign
            text = ProfileStore.describeCallsign(this@CatActivity)
        }
        content.addView(callsign)
        content.addView(TextView(this).apply { setText(R.string.cat_sstv_mode) })
        sstvModeSpinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@CatActivity, android.R.layout.simple_spinner_dropdown_item, transmitModes.map { it.name })
            rememberSendMode(transmitModes)
        }
        content.addView(sstvModeSpinner)
        caption = SstvCaptionView(this).also(content::addView)
        button(R.string.cat_send_robot36) { chooseImage() }
        button(R.string.gap_sstv_camera) { chooseImage(camera = true) }
        stopTransmit = Button(this).apply {
            setText(R.string.cat_sstv_stop_tx)
            isEnabled = false
            setOnClickListener { cancelTransmit() }
        }
        BrandUi.styleButton(stopTransmit, BrandUi.ButtonKind.DANGER)
        content.addView(stopTransmit)
        content.addView(Button(this).apply { setText(R.string.cat_sstv_record); setOnClickListener { startReceive() } })
        content.addView(Button(this).apply { setText(R.string.cat_sstv_stop); setOnClickListener { capture?.stop() } })
        sstvStatus = TextView(this)
        content.addView(sstvStatus)
        picture = ImageView(this).apply { adjustViewBounds = true; contentDescription = getString(R.string.sstv_image_description) }
        content.addView(picture)
        savePicture = Button(this).apply {
            setText(R.string.rig_save_picture)
            visibility = android.view.View.GONE
            setOnClickListener { chooseReceivedTarget() }
        }
        content.addView(savePicture)
        val planText = intent.getStringExtra("satellite-plan")
        if (planText != null) {
            try {
                selectedPlan = SatellitePlanJson.decode(planText)
                val plan = requireNotNull(selectedPlan)
                content.addView(TextView(this).apply {
                    text = getString(R.string.cat_selected_pass, plan.tle.name,
                        java.time.Instant.ofEpochMilli(plan.pass.aos.time).toString(),
                        java.time.Instant.ofEpochMilli(plan.pass.los.time).toString(),
                        plan.downlinkHz.toString())
                })
                content.addView(TextView(this).apply { setText(R.string.cat_half_duplex_note) })
                uplinkField = EditText(this).apply {
                    hint = getString(R.string.cat_uplink_hint)
                    inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
                }
                content.addView(uplinkField)
                button(R.string.cat_start_tracking) { startTracking() }
                content.addView(Button(this).apply {
                    setText(R.string.pass_open_chart)
                    setOnClickListener {
                        startActivity(Intent(this@CatActivity, SatelliteActivity::class.java).putExtra(SatelliteActivity.EXTRA_OPEN_PLAN, planText))
                    }
                })
                content.addView(Button(this).apply {
                    setText(R.string.cat_stop_tracking)
                    setOnClickListener {
                        trackingRequested = false
                        tracker?.cancel()
                        suspendConnection(getString(R.string.cat_tracking_stopped))
                    }
                })
                content.addView(Button(this).apply { setText(R.string.cat_pass_record); setOnClickListener { startPassRecording(plan) } })
                content.addView(Button(this).apply { setText(R.string.cat_pass_record_stop); setOnClickListener { passRecorder?.stop() } })
            } catch (error: IllegalArgumentException) {
                status.text = getString(R.string.cat_plan_error, errorText(error))
            }
        }
        setContentView(ScrollView(this).apply {
            addView(content, android.widget.FrameLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT, android.view.Gravity.CENTER_HORIZONTAL))
        })
    }

    private fun chooseDevice() {
        if (busy) return
        val devices = manager.deviceList.values.filter { SerialRadio.description(it) != null }.sortedBy { it.deviceName }
        if (devices.isEmpty()) {
            status.setText(R.string.cat_no_devices)
            return
        }
        // Profile first: the device that passed the profile test (or the BricoHams CDC radio) is used without asking.
        val stored = ProfileStore.usbDevice(this)
        val match = stored?.let { id ->
            UsbIdentity.find(id, devices.map { UsbIdentity.of(it, 0) })?.let { found -> devices.firstOrNull { UsbIdentity.of(it, 0) == found } }
        } ?: devices.singleOrNull { CatLink.isBricoHamsCdc(it.vendorId, it.productId) }
        if (match != null) {
            reattachWatch = false
            requestUsbPermission(match)
            return
        }
        AlertDialog.Builder(this).setTitle(R.string.usb_select_device)
            .setItems(devices.map { "VID %04X PID %04X - %s - %s".format(it.vendorId, it.productId, SerialRadio.description(it), it.deviceName) }.toTypedArray()) { _, index ->
                reattachWatch = false
                requestUsbPermission(devices[index])
            }.show()
    }
    private fun requestUsbPermission(device: UsbDevice) {
        requested = device
        if (manager.hasPermission(device)) { connect(device); return }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        val intent = Intent(USB_PERMISSION).setPackage(packageName)
        try {
            awaitingPermission = true
            manager.requestPermission(device, PendingIntent.getBroadcast(this, 11, intent, flags))
            status.setText(R.string.cat_waiting_permission)
        } catch (error: SecurityException) {
            awaitingPermission = false
            status.text = getString(R.string.cat_permission_error, errorText(error))
        }
    }
    /** The permission dialog may finish while the screen is stopped; the receiver only lives between start and stop. */
    private fun consumePermission() {
        if (!awaitingPermission) return
        val device = requested ?: return
        if (manager.hasPermission(device)) {
            awaitingPermission = false
            connect(device)
        }
    }
    private fun watchReattach() {
        reattachWatch = true
        mainHandler.removeCallbacks(reattachCheck)
        mainHandler.postDelayed(reattachCheck, 1000)
    }
    private fun connect(device: UsbDevice) {
        val token = generation
        lastRadio = device.vendorId to device.productId
        reattachWatch = false
        val kind = if (CdcRadio.compatible(device)) CatTransport.USB_CDC else CatTransport.USB_SERIAL
        operation {
            try { closeRadio() } catch (stale: IOException) {
                // A dead previous link must not block a new connection; the failure is only logged.
                CatLog.record(this, "CAT previous link close: ${stale.message}", stale)
            }
            CatLink.connect(kind, device.vendorId, device.productId,
                open = { SerialRadio.open(manager, device, SerialRadio.quanshengSettings(device)) },
                protocol = { CatProtocol(it, allowTune = { (foreground || pickingImage) && token == generation }) },
                publish = { port, cat -> transport = port; protocol = cat })
        }
    }
    private fun chooseImage(camera: Boolean = false) {
        if (busy || trackingRequested || !foreground) return
        try {
            ProfileStore.requireCallsign(this)
            requireNotNull(protocol) { getString(R.string.cat_connect_first) }
            if (camera) { pickingImage = SstvCamera.open(this, TAKE_PICTURE); return }
        } catch (error: IllegalArgumentException) {
            sstvStatus.text = errorText(error)
            return
        } catch (error: IOException) {
            sstvStatus.text = getString(R.string.sstv_error, errorText(error))
            return
        }
        try {
            pickingImage = true
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "image/*"
            }, 70)
        } catch (error: android.content.ActivityNotFoundException) {
            pickingImage = false
            sstvStatus.text = getString(R.string.sstv_error, errorText(error))
        }
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == SAVE_PICTURE) { saveReceived(data?.data.takeIf { resultCode == RESULT_OK }); return }
        if (requestCode != 70 && requestCode != TAKE_PICTURE) return
        pickingImage = false
        val uri = data?.data
        if (resultCode != RESULT_OK || requestCode == 70 && uri == null) { sstvStatus.setText(R.string.sstv_cancelled); return }
        val call = try { ProfileStore.requireCallsign(this) } catch (error: IllegalArgumentException) {
            sstvStatus.text = errorText(error); return
        }
        val mode = transmitModes[sstvModeSpinner.selectedItemPosition.coerceIn(0, transmitModes.lastIndex)]
        val text = caption.caption
        audioWorker.execute {
            try {
                val bytes = if (requestCode == 70) contentResolver.readDocument(requireNotNull(uri), 20 shl 20) else SstvCamera.take(this)
                val frame = SstvFrame.load(bytes, call, mode, text)
                val pixels = IntArray(mode.width * mode.height)
                frame.getPixels(pixels, 0, mode.width, 0, 0, mode.width, mode.height)
                runOnUiThread { if (!isDestroyed && foreground) { picture.setImageBitmap(frame); confirmTransmit(call, mode, pixels) } }
            } catch (error: IOException) {
                sstv(getString(R.string.sstv_error, errorText(error)))
            } catch (error: SecurityException) {
                sstv(getString(R.string.sstv_error, errorText(error)))
            } catch (error: IllegalArgumentException) {
                sstv(getString(R.string.sstv_error, errorText(error)))
            } catch (error: OutOfMemoryError) {
                sstv(getString(R.string.sstv_error, getString(R.string.err_image_memory)))
            }
        }
    }
    private fun confirmTransmit(call: String, mode: SstvMode, pixels: IntArray) {
        val seconds = Sstv.durationSeconds(mode).toInt()
        AlertDialog.Builder(this).setTitle(R.string.cat_transmit_title)
            .setMessage(getString(R.string.cat_transmit_message, call, mode.name, seconds))
            .setNegativeButton(R.string.action_cancel) { _, _ -> sstvStatus.setText(R.string.sstv_cancelled) }
            .setPositiveButton(R.string.action_transmit) { _, _ -> startTransmit(call, mode, pixels) }.show()
    }
    /** Runs on [txWorker] so the connection worker stays free; PTT is always released by CatTransmitter.send's finally. */
    private fun startTransmit(call: String, mode: SstvMode, pixels: IntArray) {
        if (busy || trackingRequested || transmitting || !foreground) return
        val cat = protocol
        if (cat == null) { sstvStatus.setText(R.string.cat_connect_first); return }
        val token = generation
        val sender = CatTransmitter(cat)
        transmitter = sender
        controls.forEach { it.isEnabled = false }
        stopTransmit.isEnabled = true
        sstvStatus.setText(R.string.cat_sstv_sending)
        txFuture = txWorker.submit {
            val message = try {
                val audio = Sstv.encode(pixels, LiveAudio.SAMPLE_RATE, mode)
                sender.send(audio, LiveAudio.SAMPLE_RATE, AudioTrackSink(LiveAudio.SAMPLE_RATE, applicationContext)) {
                    foreground && token == generation
                }
                getString(R.string.cat_robot36_sent, call, audio.size.toDouble() / LiveAudio.SAMPLE_RATE, mode.name)
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalArgumentException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalStateException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: UnsupportedOperationException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            }
            runOnUiThread {
                if (transmitter === sender) transmitter = null
                if (!isDestroyed) {
                    sstvStatus.text = message
                    stopTransmit.isEnabled = false
                    if (token == generation) controls.forEach { it.isEnabled = true }
                }
            }
        }
    }
    private val transmitting get() = txFuture?.isDone == false
    private fun cancelTransmit() {
        transmitter?.cancel()
        sstvStatus.setText(R.string.cat_sstv_tx_stopping)
    }
    private fun startPassRecording(plan: SatellitePlan) {
        if (capture != null || passRecorder != null || !foreground) return
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingAudio = { startPassRecording(plan) }
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 71)
            return
        }
        if (System.currentTimeMillis() >= plan.pass.los.time) { sstvStatus.setText(R.string.cat_pass_over); return }
        val stamp = java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", java.util.Locale.ROOT)
            .withZone(java.time.ZoneOffset.UTC).format(java.time.Instant.now())
        val file = java.io.File(java.io.File(filesDir, "recordings"), "$stamp-${plan.tle.norad}.wav")
        val recorder = PassRecorder(file, plan.pass.los.time) { MicrophoneSource(applicationContext) }
        passRecorder = recorder
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        sstvStatus.setText(R.string.cat_pass_recording)
        audioWorker.execute {
            val message = try {
                val samples = recorder.record()
                getString(R.string.cat_pass_saved, file.name, samples / PassRecorder.RATE / 60, samples / PassRecorder.RATE % 60)
            } catch (error: CancellationException) {
                getString(R.string.cat_pass_saved, file.name, 0, 0)
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalStateException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.sstv_error, errorText(error))
            }
            runOnUiThread { if (passRecorder === recorder) { passRecorder = null; window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }; if (!isDestroyed) sstvStatus.text = message }
        }
    }
    /** The received picture is kept apart from the view, which also shows the picture about to be sent. */
    private fun showReceived(decoded: Bitmap) {
        received = decoded
        picture.setImageBitmap(decoded)
        savePicture.visibility = android.view.View.VISIBLE
    }
    private fun chooseReceivedTarget() {
        if (busy || trackingRequested || transmitting || capture != null || passRecorder != null) {
            sstvStatus.setText(R.string.cat_save_picture_busy)
            return
        }
        try {
            startActivityForResult(ReceivedPicture.document("bricohams-sstv.png"), SAVE_PICTURE)
        } catch (error: android.content.ActivityNotFoundException) {
            sstvStatus.text = getString(R.string.sstv_error, errorText(error))
        }
    }
    private fun saveReceived(target: android.net.Uri?) {
        val image = received
        if (target == null || image == null) { sstvStatus.setText(R.string.sstv_cancelled); return }
        audioWorker.execute {
            val message = try {
                ReceivedPicture.save(contentResolver, target, image)
                getString(R.string.sstv_saved)
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalStateException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.sstv_error, errorText(error))
            }
            runOnUiThread { if (!isDestroyed) sstvStatus.text = message }
        }
    }
    private fun startReceive() {
        if (capture != null || passRecorder != null || !foreground) return
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingAudio = { startReceive() }
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 71)
            return
        }
        val recording = LiveAudio(LiveAudio.SSTV_SECONDS) { MicrophoneSource(applicationContext) }
        capture = recording
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        recording.watchPicture { received ->
            val decoded = Bitmap.createBitmap(received.pixels, received.width, received.height, Bitmap.Config.ARGB_8888)
            runOnUiThread {
                if (!isDestroyed && capture === recording) {
                    showReceived(decoded)
                    sstvStatus.text = getString(R.string.sstv_progress, received.mode.name, received.decodedRows, received.height)
                }
            }
        }
        sstvStatus.text = getString(R.string.cat_sstv_recording, LiveAudio.SSTV_SECONDS)
        audioWorker.execute {
            val message = try {
                val result = Sstv.decode(recording.record())
                val decoded = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
                runOnUiThread { if (!isDestroyed) showReceived(decoded) }
                val warning = result.warning.resolve(this@CatActivity)
                if (result.complete) getString(R.string.sstv_complete, result.startSeconds, warning)
                else getString(R.string.sstv_partial, result.decodedRows, result.height, result.startSeconds, warning)
            } catch (error: CancellationException) {
                getString(R.string.live_cancelled)
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalArgumentException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalStateException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.sstv_error, errorText(error))
            }
            runOnUiThread { if (capture === recording) { capture = null; window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }; if (!isDestroyed) sstvStatus.text = message }
        }
    }
    private fun sstv(message: String) {
        runOnUiThread { if (!isDestroyed) sstvStatus.text = message }
    }
    @Deprecated("Platform callback")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == TAKE_PICTURE) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) chooseImage(camera = true)
            else sstvStatus.setText(R.string.gap_sstv_camera_denied)
        }
        if (requestCode != 71) return
        val action = pendingAudio
        pendingAudio = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            sstvStatus.setText(R.string.live_permission_ready)
            if (action != null && foreground) action()
        } else sstvStatus.setText(R.string.live_permission_denied)
    }
    private fun operation(action: () -> Any?) {
        if (busy || trackingRequested || transmitting || !foreground) return
        busy = true
        controls.forEach { it.isEnabled = false }
        val token = generation
        worker.execute {
            if (token != generation) return@execute
            var message: String
            try {
                val state = action()
                message = if (state == null) getString(R.string.usb_disconnected) else if (state !is CatState) state.toString() else
                    getString(R.string.cat_state, state.active.toString(), state.remote.toString(), state.pending.toString(),
                        state.frequency10Hz * 10)
            } catch (error: CatNotArmedException) {
                // Recoverable: the link is fine, the radio only needs SAT RX + key 8. Keep the connection open.
                message = errorText(error)
            } catch (error: IOException) {
                message = fail(error)
            } catch (error: IllegalArgumentException) {
                message = fail(error)
            } catch (error: IllegalStateException) {
                message = fail(error)
            } catch (error: SecurityException) {
                message = fail(error)
            } catch (error: UnsupportedOperationException) {
                message = fail(error)
            }
            runOnUiThread {
                if (token == generation && !isDestroyed) {
                    busy = false; controls.forEach { it.isEnabled = true }; status.text = message
                }
            }
        }
    }
    private fun fail(error: Exception): String {
        CatLog.record(this, "CAT failed: ${errorText(error)}", error)
        cancelLease()
        val port = transport
        protocol = null; transport = null
        return try {
            port?.close()
            getString(R.string.cat_failed_closed, errorText(error))
        } catch (cleanup: IOException) {
            getString(R.string.cat_failed_release, errorText(error), errorText(cleanup))
        }
    }
    private fun cancelLease() {
        leaseFuture?.cancel(false)
        leaseFuture = null
        lease = null
    }
    /** Keeps a manual tune alive from the worker thread until Stop, a failure or leaving the screen. */
    private fun startLease(cat: CatProtocol, frequency10Hz: Long) {
        val token = generation
        val current = CatLease(cat, frequency10Hz, permit = { (foreground || pickingImage) && token == generation })
        lease = current
        leaseFuture = worker.scheduleWithFixedDelay({ leaseTick(token, current) }, 300, 300, TimeUnit.MILLISECONDS)
    }
    private fun leaseTick(token: Int, current: CatLease) {
        if (token != generation || lease !== current) return
        val message: String? = try {
            when (current.renewIfDue()) {
                CatLease.Result.WAITING, CatLease.Result.RENEWED, CatLease.Result.RETRY,
                CatLease.Result.STILL_NOT_ARMED -> null
                CatLease.Result.REVERTED -> { cancelLease(); getString(R.string.cat_lease_reverted) }
                CatLease.Result.LEFT_SAT_RX -> getString(R.string.cat_lease_left_sat)
                CatLease.Result.RECOVERED -> getString(R.string.cat_lease_recovered)
            }
        } catch (error: Exception) {
            fail(error)
        }
        if (message != null) runOnUiThread { if (token == generation && !isDestroyed) status.text = message }
    }
    private fun closeRadio() {
        cancelLease()
        // A running SSTV transmission must release PTT through the still-open transport before it is closed.
        transmitter?.cancel()
        txFuture?.let {
            try { it.get(6, TimeUnit.SECONDS) } catch (_: Exception) { }
        }
        val cat = protocol
        val port = transport
        protocol = null; transport = null
        var failure: Exception? = null
        try {
            if (cat != null) {
                val state = cat.query()
                if (state.active && (state.remote || state.pending)) cat.stop()
            }
        } catch (error: IOException) {
            failure = error
        } catch (error: IllegalArgumentException) {
            failure = error
        } catch (error: IllegalStateException) {
            failure = error
        } catch (error: SecurityException) {
            failure = error
        } catch (error: UnsupportedOperationException) {
            failure = error
        } finally {
            try { port?.close() } catch (error: IOException) {
                if (failure == null) failure = error else failure.addSuppressed(error)
            }
        }
        failure?.let { throw IOException(getString(R.string.cat_restore_unconfirmed, errorText(it)), it) }
    }
    override fun onStart() {
        super.onStart()
        foreground = true
        mainHandler.removeCallbacks(pickerTimeout)
        // Unplugged behind the picker, when nobody was listening.
        requested?.let { device ->
            if (transport != null && manager.deviceList.values.none { it.deviceName == device.deviceName }) detached()
        }
        registerUsbReceiver(detachReceiver, UsbManager.ACTION_USB_DEVICE_DETACHED)
        registerUsbReceiver(permissionReceiver, USB_PERMISSION)
        consumePermission()
        if (reattachWatch) watchReattach()
    }
    private fun registerUsbReceiver(receiver: BroadcastReceiver, action: String) {
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(receiver, IntentFilter(action), RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(receiver, IntentFilter(action))
        }
    }
    private fun suspendConnection(message: String) {
        trackingRequested = false
        tracker?.cancel()
        cancelLease()
        pendingAudio = null
        pickingImage = false
        generation++
        val token = generation
        busy = false
        controls.forEach { it.isEnabled = true }
        stopTransmit.isEnabled = false
        worker.execute {
            disposeOrbit()
            try { closeRadio() } catch (error: IOException) {
                android.util.Log.e("BricohamsCAT", "No se confirmo STOP/cierre al ocultar pantalla", error)
                runOnUiThread {
                    if (token == generation && !isDestroyed)
                        status.text = getString(R.string.cat_stop_error, errorText(error))
                }
            }
        }
        status.text = message
    }
    private fun disposeOrbit() {
        tracker?.cancel()
        tracker = null
        orbit?.close()
        orbit = null
    }
    private fun startTracking() {
        if (busy || trackingRequested || transmitting || !foreground) return
        val chosen = selectedPlan ?: return
        val uplinkText = uplinkField?.text?.toString()?.trim().orEmpty().replace(',', '.')
        val uplinkHz = if (uplinkText.isEmpty()) 0L else uplinkText.toBigDecimalOrNull()?.movePointRight(6)?.stripTrailingZeros()
            ?.takeIf { it.scale() <= 0 }?.toLong() ?: -1L
        if (uplinkHz < 0 || (uplinkHz > 0 && !CatProtocol.inUplinkBand(uplinkHz / 10))) {
            status.setText(R.string.err_uplink_band)
            return
        }
        val plan = chosen.copy(uplinkHz = uplinkHz)
        cancelLease()
        val token = generation
        trackingRequested = true
        controls.forEach { it.isEnabled = false }
        status.setText(R.string.cat_tracking_start)
        worker.execute {
            if (token != generation || !trackingRequested) return@execute
            try {
                val cat = requireNotNull(protocol) { getString(R.string.cat_connect_before_tracking) }
                val engine = SatelliteOrbit(plan.tle, plan.observer,
                    assets.open("satellite-6.0.1.js").bufferedReader().use { it.readText() },
                    assets.open("orbital-engine.js").bufferedReader().use { it.readText() })
                orbit = engine
                val patience = TrackingPatience(plan.pass.los.time)
                fun follow() {
                    tracker = SatelliteTracking({ engine.target(plan, it) }, { frequency, permit -> cat.tune(frequency, permit) },
                        tuneWithUplink = { frequency, uplink, permit -> cat.tune(frequency, permit, uplink10Hz = uplink) })
                    trackingStep(token, patience, ::follow)
                }
                follow()
            } catch (error: IllegalArgumentException) { trackingError(token, error) }
            catch (error: IllegalStateException) { trackingError(token, error) }
            catch (error: IOException) { trackingError(token, error) }
        }
    }
    /** [follow] starts again with a new session after a failure that [patience] still allows. */
    private fun trackingStep(token: Int, patience: TrackingPatience, follow: () -> Unit) {
        if (token != generation || !trackingRequested) return
        try {
            val current = requireNotNull(tracker) { getString(R.string.cat_no_tracking_session) }
            val next = current.step()
            patience.good()
            if (next != null && token == generation && trackingRequested) {
                runOnUiThread {
                    if (!isDestroyed && token == generation && trackingRequested) {
                        val base = getString(R.string.cat_tracking_status, next.frequency10Hz * 10, next.look.azimuth, next.look.elevation)
                        val state = current.lastState
                        status.text = if (next.uplink10Hz > 0 && state != null) {
                            val reason = when (state.uplinkReason) {
                                UplinkReason.SENT -> getString(R.string.cat_uplink_sent)
                                UplinkReason.V1_FIRMWARE -> getString(R.string.cat_uplink_v1)
                                UplinkReason.TX_NOT_ARMED -> getString(R.string.cat_uplink_not_armed)
                                UplinkReason.KEYED -> getString(R.string.cat_uplink_keyed)
                                UplinkReason.NONE -> ""
                            }
                            base + "\n" + getString(R.string.cat_uplink_status, next.uplink10Hz * 10) + " " + reason + "\n" +
                                getString(R.string.cat_half_duplex_note)
                        } else base
                    }
                }
                worker.schedule({ trackingStep(token, patience, follow) }, 750, TimeUnit.MILLISECONDS)
            }
        } catch (error: IllegalArgumentException) { retryTracking(token, error, patience, follow) }
        catch (error: IllegalStateException) { retryTracking(token, error, patience, follow) }
        catch (error: IOException) { retryTracking(token, error, patience, follow) }
        catch (error: SecurityException) { trackingError(token, error) }
        catch (error: UnsupportedOperationException) { trackingError(token, error) }
    }
    private fun retryTracking(token: Int, error: Exception, patience: TrackingPatience, follow: () -> Unit) {
        if (token != generation || !trackingRequested) return
        if (!patience.mayRetry(error)) { trackingError(token, error); return }
        val message = getString(R.string.cat_tracking_retry, errorText(error))
        runOnUiThread { if (!isDestroyed && token == generation && trackingRequested) status.text = message }
        worker.schedule({ if (token == generation && trackingRequested) follow() }, 750, TimeUnit.MILLISECONDS)
    }
    private fun trackingError(token: Int, error: Exception) {
        if (token != generation) return
        trackingRequested = false
        disposeOrbit()
        var message = getString(R.string.cat_tracking_failed, errorText(error))
        try { closeRadio() } catch (cleanup: IOException) {
            message += " " + getString(R.string.cat_tracking_cleanup_failed, errorText(cleanup))
        }
        val finalMessage = message
        runOnUiThread {
            if (!isDestroyed && token == generation) {
                controls.forEach { it.isEnabled = true }
                status.text = finalMessage
            }
        }
    }
    override fun onStop() {
        foreground = false
        mainHandler.removeCallbacks(reattachCheck)
        unregisterReceiver(detachReceiver)
        unregisterReceiver(permissionReceiver)
        transmitter?.cancel()
        capture?.cancel()
        passRecorder?.stop()
        if (!pickingImage) suspendConnection(getString(R.string.cat_suspended))
        else mainHandler.postDelayed(pickerTimeout, PICKER_TIMEOUT_MS)
        super.onStop()
    }
    override fun onDestroy() {
        mainHandler.removeCallbacks(pickerTimeout)
        if (transport != null) worker.execute {
            try { closeRadio() } catch (error: IOException) { android.util.Log.w("BricohamsCAT", "Close", error) }
        }
        worker.shutdown()
        txWorker.shutdown()
        audioWorker.shutdownNow()
        super.onDestroy()
    }
    private companion object {
        const val USB_PERMISSION = "org.bricohams.radio.USB_PERMISSION"
        const val SAVE_PICTURE = 72
        const val TAKE_PICTURE = 73
        const val PICKER_TIMEOUT_MS = 300_000L
    }
}
