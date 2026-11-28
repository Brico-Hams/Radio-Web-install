package org.bricohams.radiolink

import android.app.AlertDialog
import android.text.InputType
import android.widget.TextView
import org.bricohams.radio.LocalizedArgumentException
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import org.bricohams.radio.errorText
import java.io.File
import java.io.IOException

/**
 * Remote station client, protocol v2 (broker attach, pairing, mutual authentication, signed requests). Status is read first;
 * controls are enabled only after a status read worked and always need a confirmation. There is no PTT / transmit operation here.
 */
class RemoteStationV2Activity : FerriteScreen() {
    override val titleRes = R.string.rv2_title
    override val helpRes = R.string.rv2_help
    override val tipKey = "screen_remote_v2"

    private val settings by lazy { RemoteV2Settings(File(noBackupFilesDir, "remote-v2.txt")) }
    private lateinit var host: android.widget.EditText
    private lateinit var port: android.widget.EditText
    private lateinit var tls: android.widget.CheckBox
    private lateinit var station: android.widget.EditText
    private lateinit var clientId: android.widget.EditText
    private lateinit var secret: android.widget.EditText
    private lateinit var token: android.widget.EditText
    private lateinit var connState: TextView
    private lateinit var statusText: TextView
    private lateinit var freq: android.widget.EditText
    @Volatile private var client: RemoteV2Client? = null
    @Volatile private var statusSeen = false

    override fun buildContent() {
        val saved = try { settings.load() } catch (_: IOException) { RemoteV2Settings.Values() }
        section(R.string.rv2_section_link, R.string.rv2_help_link) { card ->
            note(card, R.string.rv2_link_note)
            host = field(card, R.string.rv2_host, saved.host, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI)
            port = field(card, R.string.rv2_port, if (saved.port > 0) saved.port.toString() else "", InputType.TYPE_CLASS_NUMBER)
            tls = check(card, R.string.rv2_tls, saved.tls)
            station = field(card, R.string.rv2_station, saved.station)
            clientId = field(card, R.string.rv2_client_id, saved.clientId)
            secret = field(card, R.string.rv2_broker_secret, "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
            secret.hint = if (saved.brokerSecretHex.isNotEmpty()) getString(R.string.rv2_secret_stored) else ""
            token = field(card, R.string.rv2_token, "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
            button(card, R.string.rv2_pair) { pair() }
            button(card, R.string.rv2_connect, true) { connect() }
            button(card, R.string.rv2_disconnect) { disconnect() }
            button(card, R.string.rv2_forget) { forget() }
            connState = live(card).apply { setText(R.string.rv2_disconnected) }
        }
        section(R.string.rv2_section_status, R.string.rv2_help_status) { card ->
            statusText = live(card)
            button(card, R.string.rv2_refresh) { refreshStatus() }
        }
        section(R.string.rv2_section_control, R.string.rv2_help_control) { card ->
            note(card, R.string.rv2_control_note)
            button(card, R.string.rv2_lease_acquire) { control("lease.acquire", emptyMap()) }
            button(card, R.string.rv2_lease_release) { control("lease.release", emptyMap()) }
            freq = field(card, R.string.rv2_freq_hz, "", InputType.TYPE_CLASS_NUMBER)
            button(card, R.string.rv2_set_freq) { setFrequency() }
            button(card, R.string.rv2_rotor_stop) { control("rotor.stop", emptyMap()) }
        }
    }

    override fun onStop() {
        disconnect()
        super.onStop()
    }

    private data class Form(val values: RemoteV2Settings.Values)

    private fun form(brokerSecretHex: String, clientKeyHex: String): RemoteV2Settings.Values {
        val p = port.text.toString().toIntOrNull() ?: 0
        val h = host.text.toString().trim()
        val s = station.text.toString().trim()
        val c = clientId.text.toString().trim()
        if (h.isEmpty() || p !in 1..65535 || !Regex("[A-Za-z0-9_.-]{1,64}").matches(s) || !Regex("[A-Za-z0-9_.-]{1,32}").matches(c))
            throw LocalizedArgumentException(UiText(R.string.rv2_err_form))
        return RemoteV2Settings.Values(h, p, tls.isChecked, s, c, brokerSecretHex, clientKeyHex)
    }

    private fun secretHex(typed: String, stored: String): String {
        val text = typed.trim().lowercase().ifEmpty { stored }
        if (text.length < 32 || text.length % 2 != 0 || !text.all { it in '0'..'9' || it in 'a'..'f' })
            throw LocalizedArgumentException(UiText(R.string.rv2_err_secret))
        return text
    }

    private fun open(values: RemoteV2Settings.Values, brokerSecret: String): RemoteV2Client {
        val line = RemoteV2Socket.connect(values.host, values.port, values.tls)
        val link = try { RemoteV2Client(line, values.clientId) } catch (e: IllegalArgumentException) {
            line.close(); throw LocalizedArgumentException(UiText(R.string.rv2_err_form), e)
        }
        try { link.attach(values.station, RemoteV2Crypto.unhex(brokerSecret)) } catch (e: Exception) { link.close(); throw e }
        return link
    }

    private fun pair() {
        val typedToken = token.text.toString().trim()
        val typedSecret = secret.text.toString()
        work {
            val stored = settings.load()
            val brokerSecret = secretHex(typedSecret, stored.brokerSecretHex)
            val values = form(brokerSecret, "")
            if (typedToken.isEmpty()) throw LocalizedArgumentException(UiText(R.string.rv2_err_token))
            val link = open(values, brokerSecret)
            try {
                val key = link.pair(typedToken)
                settings.save(values.copy(clientKeyHex = RemoteV2Crypto.hex(key)))
                runOnUiThread { token.setText(""); secret.setText(""); notice.setText(R.string.rv2_paired) }
            } finally {
                link.close()
            }
        }
    }

    private fun connect() {
        val typedSecret = secret.text.toString()
        work {
            val stored = settings.load()
            if (!stored.paired) throw LocalizedIOException(UiText(R.string.rv2_err_not_paired))
            val brokerSecret = secretHex(typedSecret, stored.brokerSecretHex)
            val values = form(brokerSecret, stored.clientKeyHex)
            client?.close(); client = null; statusSeen = false
            val link = open(values, brokerSecret)
            try { link.handshake(RemoteV2Crypto.unhex(stored.clientKeyHex)) } catch (e: Exception) { link.close(); throw e }
            settings.save(values)
            client = link
            runOnUiThread { connState.text = getString(R.string.rv2_connected, link.role) }
            readStatus(link)
        }
    }

    private fun disconnect() {
        val link = client ?: return
        client = null; statusSeen = false
        if (!worker.isShutdown) worker.execute { link.close() } else link.close()
        connState.setText(R.string.rv2_disconnected)
    }

    private fun forget() {
        disconnect()
        settings.forget()
        notice.setText(R.string.rv2_forgotten)
    }

    private fun refreshStatus() = work { readStatus(connected()) }

    private fun connected(): RemoteV2Client = client ?: throw LocalizedIOException(UiText(R.string.rv2_err_not_connected))

    // Status first: read-only operations, each shown with its own result; a failing one does not hide the others.
    private fun readStatus(link: RemoteV2Client) {
        val out = StringBuilder()
        var okCount = 0
        for (op in listOf("station.health", "lease.status", "rig.get_status", "rotor.get_az", "atu.status", "amp.status")) {
            val line = try {
                val value = MiniJson.encode(link.request(op))
                okCount++
                "$op: $value"
            } catch (e: RemoteV2Exception) {
                if (!e.authentic) { runOnUiThread { statusText.text = out.toString(); client = null; connState.setText(R.string.rv2_disconnected) }; throw e }
                "$op: ${e.code}"
            }
            out.append(line).append('\n')
        }
        statusSeen = okCount > 0
        runOnUiThread { statusText.text = out.toString().trimEnd() }
    }

    private fun setFrequency() {
        val hz = freq.text.toString().toLongOrNull()
        if (hz == null || hz < 100_000 || hz > 1_300_000_000L) { notice.setText(R.string.rv2_err_freq); return }
        control("rig.set_freq", mapOf("hz" to hz))
    }

    private fun control(op: String, args: Map<String, Any?>) {
        if (client == null) { notice.setText(R.string.rv2_err_not_connected); return }
        if (!statusSeen) { notice.setText(R.string.rv2_err_status_first); return }
        AlertDialog.Builder(this).setTitle(R.string.rv2_confirm_title)
            .setMessage(getString(R.string.rv2_confirm, op, MiniJson.encode(args)))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.rv2_confirm_ok) { _, _ ->
                work {
                    val link = connected()
                    val value = try { MiniJson.encode(link.request(op, args)) } catch (e: RemoteV2Exception) {
                        if (e.authentic) { say(getString(R.string.rv2_refused, e.code, e.holder?.toString() ?: "")); return@work }
                        throw e
                    }
                    say(getString(R.string.rv2_done, op, value))
                    readStatus(link)
                }
            }.show()
    }
}
