package org.bricohams.radiolink

import android.Manifest
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.RectF
import android.hardware.usb.UsbManager
import android.net.Uri
import android.os.Build
import android.text.InputType
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import org.bricohams.foxhunt.FoxHuntActivity
import org.bricohams.radio.BleRt950Transport
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.ProfileStore
import org.bricohams.radio.R
import org.bricohams.radio.SerialRadio
import org.bricohams.radio.SerialSettings
import org.bricohams.radio.UiText
import org.bricohams.radio.errorText
import java.io.File
import java.io.IOException
import java.util.Locale

/**
 * Ferrite Link over BLE: HELLO/AUTH, clock (UTC), paginated channels and contacts with verify-after-write, local snapshot and
 * APRS messages. Radio writes stay disabled until the matching list was downloaded completely in this session.
 */
class FerriteLinkActivity : FerriteScreen() {
    companion object {
        private const val PERMISSION_REQUEST = 96
        private const val PICTURE_REQUEST = 97
        private const val USB_PERMISSION = "org.bricohams.radiolink.USB_PERMISSION"
        private const val SCAN_MS = 15_000L
        const val SEND_COOLDOWN_MS = 10_000L
    }

    override val titleRes = R.string.ferrite_title
    override val helpRes = R.string.ferrite_help
    override val tipKey = "screen_ferrite_link"

    private lateinit var status: TextView
    private lateinit var devices: LinearLayout
    private lateinit var channelList: LinearLayout
    private lateinit var contactList: LinearLayout
    private lateinit var messageList: LinearLayout
    private lateinit var snapshotInfo: TextView
    private lateinit var slotState: TextView
    private lateinit var slotMhz: EditText
    private lateinit var slotMode: Spinner
    private lateinit var pictureSlot: Spinner
    private var pictureName = ""
    @Volatile private var picture: ByteArray? = null
    private var stopScan: (() -> Unit)? = null
    private val found = HashSet<String>()
    @Volatile private var channels: FerriteDownload<RadioRecords.Channel>? = null
    @Volatile private var contacts: FerriteDownload<RadioRecords.Contact>? = null
    @Volatile private var lastSendAt = 0L
    private val store by lazy { SnapshotStore(File(filesDir, "ferrite").apply { mkdirs() }) }

    private val session get() = FerriteConnection.session

    override fun buildContent() {
        status = live(body, 15f).apply { setText(R.string.ferrite_disconnected) }
        note(body, R.string.ferrite_intro)
        section(R.string.ferrite_section_connect, R.string.ferrite_help_connect) { card ->
            note(card, R.string.ferrite_connect_help)
            button(card, R.string.ferrite_scan, true) { startScan() }
            devices = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(devices)
            button(card, R.string.ferrite_disconnect) { disconnect() }
        }
        section(R.string.ferrite_section_control, R.string.ferrite_help_control) { card ->
            slotState = live(card)
            note(card, R.string.ferrite_control_slot)
            val slot = spinner(card, R.string.ferrite_control_slot, listOf("A", "B", "C"))
            button(card, R.string.ferrite_control_read) { control { readSlot(slot.selectedItemPosition) } }
            slotMhz = field(card, R.string.ferrite_channel_mhz, "", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
            note(card, R.string.ferrite_control_mode)
            slotMode = spinner(card, R.string.ferrite_control_mode, FerriteSession.MODES.keys.toList())
            button(card, R.string.ferrite_control_tune, true) {
                val hz = slotMhz.text.toString().replace(',', '.').toDoubleOrNull()?.let { Math.round(it * 100_000) * 10 }
                if (hz == null || hz !in 100_000L..1_300_000_000L) notice.setText(R.string.ferrite_err_channel_input)
                else { val index = slot.selectedItemPosition; val mode = FerriteSession.MODES[slotMode.selectedItem]; control { tuneSlot(index, hz, mode) } }
            }
            val channel = field(card, R.string.ferrite_control_channel, "", InputType.TYPE_CLASS_NUMBER)
            button(card, R.string.ferrite_control_go) {
                val number = channel.text.toString().toIntOrNull()
                if (number == null || number !in 1..FerriteSession.MAX_CHANNEL_SLOTS) notice.setText(R.string.ferrite_err_channel_input)
                else { val index = slot.selectedItemPosition; control { tuneChannel(index, number - 1) } }
            }
        }
        section(R.string.ferrite_section_sstv, R.string.ferrite_help_sstv) { card ->
            note(card, R.string.ferrite_sstv_note)
            button(card, R.string.ferrite_sstv_choose) {
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE), PICTURE_REQUEST)
            }
            note(card, R.string.ferrite_sstv_slot)
            pictureSlot = spinner(card, R.string.ferrite_sstv_slot, listOf("1", "2"))
            button(card, R.string.ferrite_sstv_send, true) { sendPicture() }
            note(card, R.string.ferrite_sstv_bluetooth)
            button(card, R.string.ferrite_sstv_live) { startActivity(Intent(this, org.bricohams.radio.LiveAudioActivity::class.java)) }
        }
        section(R.string.ferrite_section_clock, R.string.ferrite_help_clock) { card ->
            note(card, R.string.ferrite_clock_note)
            button(card, R.string.ferrite_clock_sync) { syncClock() }
        }
        section(R.string.ferrite_section_channels, R.string.ferrite_help_channels) { card ->
            button(card, R.string.ferrite_read_channels) { readChannels() }
            channelList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(channelList)
        }
        section(R.string.ferrite_section_contacts, R.string.ferrite_help_contacts) { card ->
            button(card, R.string.ferrite_read_contacts) { readContacts() }
            button(card, R.string.ferrite_add_contact) { addContactDialog() }
            contactList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(contactList)
        }
        section(R.string.ferrite_section_snapshot, R.string.ferrite_help_snapshot) { card ->
            snapshotInfo = live(card)
            button(card, R.string.ferrite_snapshot_save) { saveSnapshot() }
            refreshSnapshotInfo()
        }
        section(R.string.ferrite_section_aprs, R.string.ferrite_help_aprs) { card ->
            val to = field(card, R.string.ferrite_aprs_to, "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS)
            val text = field(card, R.string.ferrite_aprs_text)
            button(card, R.string.ferrite_aprs_send, true) { confirmSend(to.text.toString(), text.text.toString(), text) }
            button(card, R.string.ferrite_aprs_refresh) { readMessages() }
            messageList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(messageList)
        }
        section(R.string.ferrite_section_more, R.string.ferrite_help_more) { card ->
            button(card, R.string.ferrite_open_satellite) { startActivity(Intent(this, FerriteSatelliteActivity::class.java)) }
            button(card, R.string.ferrite_open_packages) { startActivity(Intent(this, FerritePackagesActivity::class.java)) }
            button(card, R.string.ferrite_open_foxhunt) { startActivity(Intent(this, FoxHuntActivity::class.java)) }
        }
        showState()
    }

    override fun onDestroy() {
        stopScan?.invoke()
        super.onDestroy()
    }

    private fun showState() {
        val s = session
        status.text = when {
            s == null || s.closed -> getString(R.string.ferrite_disconnected)
            s.ready -> getString(R.string.ferrite_connected, s.hello?.firmware ?: "?", s.hello?.protocol ?: 0)
            else -> getString(R.string.ferrite_need_pin)
        }
    }

    // Connection

    private fun blePermissions(): Boolean {
        val needed = if (Build.VERSION.SDK_INT >= 31) arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
            else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        val missing = needed.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) return true
        requestPermissions(missing.toTypedArray(), PERMISSION_REQUEST)
        return false
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != PERMISSION_REQUEST) return
        if (grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) startScan()
        else notice.setText(R.string.ferrite_permission_denied)
    }

    private fun startScan() {
        if (!blePermissions()) return
        stopScan?.invoke()
        devices.removeAllViews(); found.clear()
        try {
            stopScan = BleRt950Transport.scan(this) { _, address ->
                runOnUiThread {
                    if (found.add(address)) devices.addView(org.bricohams.radio.Brand.button(this, getString(R.string.ferrite_device, address), false) { connectTo(address) })
                }
            }
            notice.setText(R.string.ferrite_scanning)
            val scan = stopScan
            ui.postDelayed({
                if (scan != null && stopScan === scan) {
                    stopScan?.invoke(); stopScan = null
                    notice.setText(if (found.isEmpty()) R.string.ble_scan_none else R.string.ble_scan_done)
                }
            }, SCAN_MS)
        } catch (error: IOException) {
            notice.text = errorText(error)
        }
    }

    private fun connectTo(address: String) {
        stopScan?.invoke(); stopScan = null
        status.setText(R.string.ferrite_connecting)
        channels = null; contacts = null
        work {
            val transport = FerriteBleTransport(this, address)
            val link = FerriteSession(transport)
            try {
                transport.open(link)
                link.negotiate()
            } catch (error: Exception) {
                link.close()
                runOnUiThread { showState() }
                throw error
            }
            link.onClosed = { runOnUiThread { showState(); notice.setText(R.string.ferrite_link_lost) } }
            FerriteConnection.adopt(link, transport)
            runOnUiThread { showState(); notice.text = ""; if (!link.ready) askPin() }
        }
    }

    private fun askPin() {
        val input = EditText(this).apply { inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD }
        AlertDialog.Builder(this).setTitle(R.string.ferrite_pin_title).setMessage(R.string.ferrite_pin_message).setView(input)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.ferrite_pin_ok) { _, _ ->
                val pin = input.text.toString()
                input.setText("")
                work { session?.authenticate(pin); runOnUiThread { showState(); notice.text = "" } }
            }.show()
    }

    private fun disconnect() = work {
        FerriteConnection.drop()
        runOnUiThread { showState() }
    }

    private fun ready(): FerriteSession {
        val s = session
        if (s == null || !s.ready) throw LocalizedIOException(UiText(R.string.ferrite_err_not_authorised))
        return s
    }

    private fun spinner(parent: LinearLayout, label: Int, items: List<String>) = Spinner(this).apply {
        adapter = ArrayAdapter(this@FerriteLinkActivity, android.R.layout.simple_spinner_dropdown_item, items)
        contentDescription = getString(label)
        minimumHeight = org.bricohams.radio.Brand.dp(this@FerriteLinkActivity, 48)
        parent.addView(this)
    }

    // Control: frequency, mode and channel. There is no PTT here on purpose.

    private fun control(action: FerriteSession.() -> FerriteSlot) = work {
        val now = ready().action()
        runOnUiThread {
            val mhz = String.format(Locale.ROOT, "%.5f", now.rxHz / 1_000_000.0)
            val mode = FerriteSession.MODES.entries.firstOrNull { it.value == now.mode }?.key
            slotMhz.setText(mhz)
            if (mode != null) slotMode.setSelection(FerriteSession.MODES.keys.indexOf(mode))
            val place = now.channel?.let { getString(R.string.ferrite_control_on_channel, it + 1) } ?: "VFO"
            slotState.text = getString(R.string.ferrite_control_state, "ABC"[now.slot].toString(), mhz, mode ?: "?", place)
            notice.text = ""
        }
    }

    // SSTV picture, over the programming cable

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data
        if (requestCode != PICTURE_REQUEST || resultCode != RESULT_OK || uri == null) return
        picture = null
        work {
            val source = try { decodePicture(uri) } catch (e: IOException) { null } ?: throw LocalizedIOException(UiText(R.string.ferrite_sstv_err_picture))
            val out = Bitmap.createBitmap(FerriteSstv.WIDTH, FerriteSstv.LINES, Bitmap.Config.ARGB_8888)
            val scale = maxOf(out.width / source.width.toFloat(), out.height / source.height.toFloat())
            val w = source.width * scale
            val h = source.height * scale
            val left = (out.width - w) / 2
            val top = (out.height - h) / 2
            Canvas(out).apply { drawColor(android.graphics.Color.BLACK); drawBitmap(source, null, RectF(left, top, left + w, top + h), Paint(Paint.FILTER_BITMAP_FLAG)) }
            val argb = IntArray(out.width * out.height)
            out.getPixels(argb, 0, out.width, 0, 0, out.width, out.height)
            pictureName = uri.lastPathSegment?.substringAfterLast('/')?.substringAfterLast(':')?.substringBeforeLast('.') ?: ""
            picture = FerriteSstv.rgb565(argb)
            say(getString(R.string.ferrite_sstv_ready))
        }
    }

    private fun decodePicture(uri: Uri): Bitmap? {
        if (Build.VERSION.SDK_INT >= 28) return ImageDecoder.decodeBitmap(ImageDecoder.createSource(contentResolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSampleSize(maxOf(1, minOf(info.size.width, info.size.height) / 640))
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val options = BitmapFactory.Options().apply { inSampleSize = maxOf(1, minOf(bounds.outWidth, bounds.outHeight) / 640) }
        return contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    }

    private fun sendPicture() {
        val pixels = picture ?: run { notice.setText(R.string.ferrite_sstv_first); return }
        val manager = getSystemService(USB_SERVICE) as UsbManager
        // The radio's programming cable is a CH340; another adapter could be a CAT/PTT cable.
        val device = manager.deviceList.values.singleOrNull { it.vendorId == 0x1A86 && SerialRadio.description(it) != null }
            ?: run { notice.setText(R.string.ferrite_sstv_no_cable); return }
        if (!manager.hasPermission(device)) {
            val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            manager.requestPermission(device, PendingIntent.getBroadcast(this, 0, Intent(USB_PERMISSION).setPackage(packageName), flags))
            notice.setText(R.string.ferrite_sstv_permission)
            return
        }
        val slot = pictureSlot.selectedItemPosition
        val name = pictureName
        work {
            say(getString(R.string.ferrite_connecting))
            val transport = FerriteCableTransport(SerialRadio.open(manager, device, SerialSettings(115200, dtr = false, rts = false)))
            val link = FerriteSession(transport, 200)
            transport.session = link
            try {
                transport.open()
                var shown = -1
                FerriteSstv.upload(link, slot, pixels, name) { done, total ->
                    val percent = done * 100 / total
                    if (percent != shown) { shown = percent; say(getString(R.string.ferrite_sstv_progress, percent)) }
                }
                say(getString(R.string.ferrite_sstv_done))
            } finally {
                link.close()
            }
        }
    }

    // Clock

    private fun syncClock() = work {
        val result = ready().syncClock(System.currentTimeMillis() / 1000)
        say(getString(if (result.synchronised) R.string.ferrite_clock_ok else R.string.ferrite_clock_off, result.deltaSeconds))
    }

    // Channels

    private fun readChannels() = work {
        val s = ready()
        say(getString(R.string.ferrite_reading))
        val download = s.readChannels { done, total -> say(getString(R.string.ferrite_progress, done, total)) }
        channels = if (download.complete) download else null
        runOnUiThread {
            channelList.removeAllViews()
            download.records.take(200).forEach { record ->
                channelList.addView(org.bricohams.radio.Brand.button(this, record.label(), false) { editChannelDialog(record) })
            }
            notice.text = getString(if (download.complete) R.string.ferrite_channels_done else R.string.ferrite_incomplete,
                download.records.size, download.announced)
        }
    }

    private fun editChannelDialog(record: RadioRecords.Channel) {
        if (channels == null) { notice.setText(R.string.ferrite_need_complete); return }
        val form = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 20, 40, 0) }
        val name = field(form, R.string.ferrite_channel_name, record.name)
        val mhz = field(form, R.string.ferrite_channel_mhz, String.format(Locale.ROOT, "%.5f", record.rxHz / 1_000_000.0),
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        AlertDialog.Builder(this).setTitle(record.label()).setView(form)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.ferrite_write) { _, _ ->
                val newName = name.text.toString()
                val newMhz = mhz.text.toString().replace(',', '.').toDoubleOrNull()
                work {
                    val raw = try { record.changed(newName, newMhz ?: Double.NaN) } catch (e: IllegalArgumentException) {
                        throw org.bricohams.radio.LocalizedArgumentException(UiText(R.string.ferrite_err_channel_input), e)
                    }
                    val back = ready().writeChannel(record.index, raw)
                    say(getString(R.string.ferrite_write_verified, back.label()))
                }
            }.show()
    }

    // Contacts

    private fun readContacts() = work {
        val s = ready()
        say(getString(R.string.ferrite_reading))
        val download = s.readContacts { done, total -> say(getString(R.string.ferrite_progress, done, total)) }
        contacts = if (download.complete) download else null
        showContacts(download)
    }

    private fun showContacts(download: FerriteDownload<RadioRecords.Contact>) = runOnUiThread {
        contactList.removeAllViews()
        download.records.take(200).forEach { contactList.addView(TextView(this).apply { text = it.label(); setTextColor(colors.text) }) }
        notice.text = getString(if (download.complete) R.string.ferrite_contacts_done else R.string.ferrite_incomplete,
            download.records.size, download.announced)
    }

    private fun addContactDialog() {
        val form = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 20, 40, 0) }
        val call = field(form, R.string.ferrite_contact_call, "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS)
        val name = field(form, R.string.ferrite_contact_name)
        AlertDialog.Builder(this).setTitle(R.string.ferrite_add_contact).setView(form)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.ferrite_write) { _, _ ->
                val callsign = call.text.toString()
                val label = name.text.toString()
                work {
                    try { RadioRecords.encodeContact(callsign, label) } catch (e: IllegalArgumentException) {
                        throw org.bricohams.radio.LocalizedArgumentException(UiText(R.string.ferrite_err_contact_input), e)
                    }
                    val book = ready().writeContact(callsign, label)
                    contacts = if (book.complete) book else null
                    showContacts(book)
                }
            }.show()
    }

    // Snapshot

    private fun refreshSnapshotInfo() {
        snapshotInfo.text = try {
            val saved = store.load()
            if (saved == null) getString(R.string.ferrite_snapshot_none)
            else getString(R.string.ferrite_snapshot_info, saved.channels.size, saved.contacts.size, saved.firmwareVersion, saved.savedAtUtc)
        } catch (error: IOException) {
            errorText(error)
        }
    }

    private fun saveSnapshot() = work {
        val s = ready()
        val ch = channels
        val co = contacts
        if (ch == null || co == null || !ch.complete || !co.complete) throw LocalizedIOException(UiText(R.string.ferrite_need_complete))
        val hello = s.hello
        store.save(SnapshotCodec.Snapshot("Radtel", "RT-950", "ferrite", hello?.firmware ?: "unknown", hello?.protocol ?: 0,
            System.currentTimeMillis() / 1000, co.announced, co.records, ch.announced, ch.records))
        runOnUiThread { refreshSnapshotInfo(); notice.setText(R.string.ferrite_snapshot_saved) }
    }

    // APRS messages. Sending is a transmission request: confirmed by the operator, rate limited, needs the profile callsign.

    private fun readMessages() = work {
        val list = ready().readMessages()
        runOnUiThread {
            messageList.removeAllViews()
            if (list.isEmpty()) notice.setText(R.string.ferrite_aprs_empty)
            list.forEach { m ->
                messageList.addView(TextView(this).apply {
                    text = getString(if (m.incoming) R.string.ferrite_aprs_in else R.string.ferrite_aprs_out, m.who, m.state, m.text)
                    setTextColor(colors.text)
                })
            }
        }
    }

    private fun confirmSend(to: String, text: String, input: EditText) {
        if (ProfileStore.load(this).callsign.isBlank()) { notice.setText(R.string.ferrite_aprs_need_callsign); return }
        val wait = lastSendAt + SEND_COOLDOWN_MS - System.currentTimeMillis()
        if (wait > 0) { notice.text = getString(R.string.ferrite_aprs_cooldown, (wait + 999) / 1000); return }
        try { FerriteProtocol.msgSendPayload(to, text) } catch (e: IllegalArgumentException) {
            notice.setText(R.string.ferrite_err_aprs_input); return
        }
        AlertDialog.Builder(this).setTitle(R.string.ferrite_aprs_confirm_title)
            .setMessage(getString(R.string.ferrite_aprs_confirm, to.trim().uppercase(Locale.ROOT), text))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.ferrite_aprs_send) { _, _ ->
                lastSendAt = System.currentTimeMillis()
                work {
                    val queued = ready().sendMessage(to, text)
                    runOnUiThread { if (queued) input.setText(""); notice.setText(if (queued) R.string.ferrite_aprs_queued else R.string.ferrite_aprs_refused) }
                    if (queued) readMessages()
                }
            }.show()
    }
}
