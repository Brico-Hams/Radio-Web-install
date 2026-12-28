package org.bricohams.radio

import android.app.AlertDialog
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.View
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.File
import java.io.IOException
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.Executors

/** DM-32UV with RadioFoundry-based firmware: full backup, channel list and editing of existing channels over the programming cable. */
class Dm32Activity : LocalizedActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val backups by lazy { Dm32Backups(File(filesDir, "backups")) }
    private val manager by lazy { getSystemService(USB_SERVICE) as UsbManager }
    private lateinit var status: TextView
    override val statusLine get() = status
    private lateinit var unfinishedNotice: TextView
    private val preferences by lazy { getSharedPreferences("dm32", MODE_PRIVATE) }
    private lateinit var name: EditText
    private lateinit var rx: EditText
    private lateinit var tx: EditText
    private lateinit var rxTone: EditText
    private lateinit var txTone: EditText
    private lateinit var mode: Spinner
    private lateinit var power: Spinner
    private lateinit var wide: CheckBox
    private lateinit var txAllowed: CheckBox
    private val controls = ArrayList<Button>()
    private var requested: UsbDevice? = null
    private var permissionResult = false
    @Volatile private var foreground = false
    @Volatile private var generation = 0
    private var busy = false
    // Session state: a new connection always needs a new backup, whose image is also what the channels are read from.
    private var transport: RadioBytes? = null
    private var cps: Dm32Cps? = null
    @Volatile private var info: Dm32Cps.Info? = null
    @Volatile private var receipt: Dm32Backups.Receipt? = null
    @Volatile private var original: ByteArray? = null
    @Volatile private var working: ByteArray? = null
    private var selected: Dm32Channel? = null
    // The system document picker stops this screen; the USB session stays open while it is in front.
    private var picking = false
    private var exporting: Dm32Backups.Receipt? = null
    private var document: Uri? = null
    /** Next step of an operation, run on the screen once the worker has finished. */
    @Volatile private var followUp: (() -> Unit)? = null
    private val detachReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (device != null && device.deviceName == requested?.deviceName) {
                requested = null
                endSession(getString(R.string.channel_usb_detached))
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val colors = Brand.Palette(this)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(this@Dm32Activity, 16)
            setPadding(padding, padding, padding, padding)
            setBackgroundColor(colors.background)
        }
        status = Brand.text(this).apply { setText(R.string.dm32_intro); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        content.addView(status)
        unfinishedNotice = Brand.text(this, 15f, colors.accent, true).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        content.addView(unfinishedNotice)
        fun button(label: Int, primary: Boolean = false, action: () -> Unit) =
            Brand.button(this, getString(label), primary, action).also { controls.add(it); content.addView(it) }
        fun label(text: Int, field: View) {
            if (field.id == View.NO_ID) field.id = View.generateViewId()
            content.addView(Brand.text(this, 14f, colors.muted).apply { setText(text); labelFor = field.id })
            content.addView(field)
        }
        fun field(text: Int, hint: String, input: Int) = EditText(this).apply { this.hint = hint; inputType = input }.also { label(text, it) }
        fun choice(text: Int, options: List<String>) = Spinner(this).apply {
            adapter = ArrayAdapter(this@Dm32Activity, android.R.layout.simple_spinner_dropdown_item, options)
        }.also { label(text, it) }
        val decimal = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        val plain = InputType.TYPE_CLASS_TEXT
        button(R.string.dm32_connect, true) { chooseDevice() }
        button(R.string.dm32_backup) { backup() }
        button(R.string.dm32_choose) { chooseChannel() }
        name = field(R.string.dm32_name, "EA5XXX", plain)
        rx = field(R.string.channel_rx_label, "145.50000", decimal)
        tx = field(R.string.channel_tx_label, "145.50000", decimal)
        mode = choice(R.string.dm32_mode, listOf(getString(R.string.dm32_mode_fm), getString(R.string.dm32_mode_dmr)))
        power = choice(R.string.dm32_power, powerLabels())
        rxTone = field(R.string.channel_rx_tone_label, "OFF", plain)
        txTone = field(R.string.channel_tx_tone_label, "88.5", plain)
        wide = CheckBox(this).apply { setText(R.string.dm32_wide) }.also(content::addView)
        txAllowed = CheckBox(this).apply { setText(R.string.dm32_tx_allowed) }.also(content::addView)
        button(R.string.dm32_apply) { applyEdit() }
        button(R.string.dm32_write, true) { confirmWrite() }
        button(R.string.dm32_restore) { chooseBackup(R.string.dm32_restore) { confirmRestore(it) } }
        button(R.string.chan_backup_export) { chooseBackup(R.string.chan_backup_export) { export(it) } }
        button(R.string.usb_disconnect) { endSession(getString(R.string.usb_disconnected)) }
        setContentView(ScrollView(this).apply { setBackgroundColor(colors.background); addView(content) })
    }

    /**
     * Backup to restore after a write that ended early: until then the radio may mix two codeplugs. Kept when the app closes, one
     * per radio: with a radio connected, only its own.
     */
    private fun unfinished(): Dm32Backups.Receipt? {
        val names = info?.let { listOf(preferences.getString(UNFINISHED + it.unit, null)) }
            ?: preferences.all.filterKeys { it.startsWith(UNFINISHED) }.values.map { it as? String }
        return backups.list().firstOrNull { it.directory.name in names }
    }
    private fun showUnfinished() {
        val saved = unfinished()
        unfinishedNotice.visibility = if (saved == null) View.GONE else View.VISIBLE
        if (saved != null) unfinishedNotice.text = getString(R.string.dm32_unfinished, label(saved))
    }

    private fun show(message: String) { status.text = message }
    private fun show(message: Int) { status.setText(message) }

    // Connection

    private fun chooseDevice() {
        if (busy) return
        // The operator names the cable: a Quansheng cable has the same USB ids.
        val devices = manager.deviceList.values.filter { !CdcRadio.compatible(it) && SerialRadio.portCount(it) == 1 }.sortedBy { it.deviceName }
        if (devices.isEmpty()) { show(R.string.dm32_sat_no_cable); return }
        AlertDialog.Builder(this).setTitle(R.string.dm32_sat_choose)
            .setItems(devices.map { "VID %04X PID %04X - %s".format(it.vendorId, it.productId, SerialRadio.description(it)) }.toTypedArray()) { _, index ->
                val device = devices[index]
                requested = device
                if (manager.hasPermission(device)) connect(device) else requestPermission(device)
            }.setNegativeButton(R.string.action_cancel, null).show()
    }

    private fun requestPermission(device: UsbDevice) {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        val intent = Intent(this, Dm32Activity::class.java).setAction(PERMISSION_ACTION).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        try {
            manager.requestPermission(device, PendingIntent.getActivity(this, 32, intent, flags))
            show(R.string.channel_waiting_permission)
        } catch (error: SecurityException) {
            show(getString(R.string.channel_permission_rejected, errorText(error)))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action != PERMISSION_ACTION) return
        permissionResult = true
        if (foreground) consumePermission()
    }

    // The answer is asked to the system again, so a forged intent grants nothing.
    private fun consumePermission() {
        if (!permissionResult) return
        permissionResult = false
        val device = requested
        if (device != null && manager.hasPermission(device)) connect(device) else show(R.string.channel_permission_denied)
    }

    private fun connect(device: UsbDevice) {
        original = null; working = null; selected = null
        val token = generation
        operation(R.string.channel_op_connecting) {
            closeTransport()
            attach(SerialRadio.open(manager, device, SETTINGS), token)
        }
    }

    /** Worker thread. */
    private fun attach(port: RadioBytes, token: Int): String {
        transport = port
        val radio = Dm32Cps(port, allowExchange = { foreground && token == generation })
        val found = radio.identify()
        cps = radio; info = found
        return getString(R.string.dm32_connected, "${found.git} ${found.build}".trim()) +
            if (found.namesModel) "" else "\n\n" + getString(R.string.dm32_model_note)
    }

    private fun radio() = requireNotNullUi(cps) { UiText(R.string.channel_connect_first) }

    /** Worker thread. Moving the plug to another radio leaves the USB cable connected, so nothing else tells. */
    private fun sameRadio(): Dm32Cps {
        val link = radio()
        checkUi(link.identify().unit == info?.unit) { UiText(R.string.dm32_err_other_radio) }
        return link
    }

    // Backup and channel list

    private fun backup() = operation(R.string.channel_op_backup) {
        val image = sameRadio().readImage { progress(getString(R.string.dm32_reading, (it * 100).toInt())) }
        val pending = unfinished()
        receipt = backups.save(info!!, image, mixed = pending != null)
        adopt(image)
        pending?.let { saved -> followUp = { confirmRestore(saved) } }
        getString(R.string.dm32_backup_done, Dm32Codeplug.read(image).size, receipt!!.sha256)
    }

    private fun adopt(image: ByteArray) {
        original = image
        working = image.copyOf()
        runOnUiThread { selected = null }
    }

    private fun describe(channel: Dm32Channel): String {
        fun mhz(units: Long?) = units?.let(QuanshengChannels::mhz) ?: "?"
        val transmit = if (channel.txAllowed) "TX ${mhz(channel.tx10Hz)} ${channel.txTone}" else getString(R.string.dm32_rx_only)
        return "${channel.number}. ${channel.name} · ${if (channel.digital) "DMR" else "FM"} · RX ${mhz(channel.rx10Hz)} ${channel.rxTone} · " +
            "$transmit · ${powerLabel(channel.power)} · ${if (channel.wide) "25" else "12.5"} kHz" +
            if (channel.locked) " · " + getString(R.string.dm32_locked) else ""
    }

    private fun powerLabels() = (0..10).map(::powerLabel)
    private fun powerLabel(value: Int) = if (value == 0) getString(R.string.dm32_power_radio) else getString(R.string.dm32_power_step, value)

    private fun chooseChannel() {
        if (busy) return
        val image = working ?: run { show(R.string.dm32_backup_first); return }
        val channels = Dm32Codeplug.read(image)
        if (channels.isEmpty()) { show(R.string.dm32_no_channels); return }
        var shown = channels
        val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, channels.map(::describe).toMutableList())
        val list = ListView(this).apply { this.adapter = adapter }
        val search = EditText(this).apply {
            setHint(R.string.dm32_search); inputType = InputType.TYPE_CLASS_TEXT; setSingleLine()
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
                override fun afterTextChanged(text: Editable) {
                    shown = channels.filter { describe(it).contains(text.trim(), ignoreCase = true) }
                    adapter.clear(); adapter.addAll(shown.map(::describe))
                }
            })
        }
        val dialog = AlertDialog.Builder(this).setTitle(R.string.dm32_choose)
            .setView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                val padding = Brand.dp(context, 16)
                setPadding(padding, padding / 2, padding, 0)
                addView(search)
                addView(list, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            }).setNegativeButton(R.string.action_cancel, null).show()
        list.setOnItemClickListener { _, _, position, _ -> dialog.dismiss(); select(shown[position]) }
    }

    private fun select(channel: Dm32Channel) {
        if (channel.locked) { selected = null; show(getString(R.string.dm32_err_locked, channel.number)); return }
        selected = channel
        name.setText(channel.name)
        rx.setText(QuanshengChannels.mhz(channel.rx10Hz!!))
        tx.setText(QuanshengChannels.mhz(channel.tx10Hz!!))
        mode.setSelection(if (channel.digital) 1 else 0)
        power.setSelection(channel.power.coerceAtMost(10))
        rxTone.setText(channel.rxTone)
        txTone.setText(channel.txTone)
        wide.isChecked = channel.wide
        txAllowed.isChecked = channel.txAllowed
        show(getString(R.string.dm32_editing, channel.number))
    }

    // Changes only the local copy.
    private fun applyEdit() {
        if (busy) return
        val image = working
        val base = original
        val channel = selected
        if (image == null || base == null || channel == null) { show(R.string.dm32_select_first); return }
        try {
            val edited = channel.copy(name = name.text.toString(), rx10Hz = Dm32Codeplug.parseFrequency(rx.text.toString()),
                tx10Hz = Dm32Codeplug.parseFrequency(tx.text.toString()), digital = mode.selectedItemPosition == 1,
                // A stored value over the scale stays as it is unless another one is chosen.
                power = if (power.selectedItemPosition == channel.power.coerceAtMost(10)) channel.power else power.selectedItemPosition,
                wide = wide.isChecked, txAllowed = txAllowed.isChecked,
                rxTone = rxTone.text.toString().trim(), txTone = txTone.text.toString().trim())
            val result = Dm32Codeplug.update(image, edited)
            working = result
            selected = Dm32Codeplug.read(result).first { it.number == channel.number }
            show(getString(R.string.dm32_applied, channel.number, Dm32Cps.plan(result, base).size))
        } catch (error: IllegalArgumentException) {
            show(getString(R.string.channel_not_applied, errorText(error)))
        }
    }

    // Writing

    private fun changes(before: ByteArray, after: ByteArray): String {
        val old = Dm32Codeplug.read(before).associateBy { it.number }
        return Dm32Codeplug.read(after).filter { it != old[it.number] }
            .joinToString("\n") { getString(R.string.chan_change, describe(it), old[it.number]?.let(::describe) ?: "-") }
    }

    private fun confirmWrite() {
        if (busy) return
        val image = working
        val base = original
        if (image == null || base == null || receipt == null) { show(R.string.dm32_backup_first); return }
        val sectors = Dm32Cps.plan(image, base).size
        if (sectors == 0) { show(R.string.channel_no_changes); return }
        AlertDialog.Builder(this).setTitle(R.string.dm32_write)
            .setMessage(getString(R.string.dm32_write_message, sectors) + "\n\n" + changes(base, image))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_write) { _, _ -> write(image, base) }.show()
    }

    /** Worker thread: this session's backup, read again from storage, or no write at all. */
    private fun verifiedBackup(): Dm32Backups.Receipt {
        val saved = requireNotNullUi(receipt) { UiText(R.string.dm32_backup_first) }
        backups.load(saved)
        return saved
    }

    private fun write(image: ByteArray, base: ByteArray) = operation(R.string.dm32_op_write) {
        val saved = verifiedBackup()
        sameRadio()
        val sectors = guarded(saved, restored = null) { it.write(image, base) { progress(getString(R.string.dm32_writing, (it * 100).toInt())) } }
        adopt(image)
        getString(R.string.dm32_write_done, sectors)
    }

    /** After a difference the copy on the phone no longer says what the radio holds: only restoring is offered. */
    private fun guarded(saved: Dm32Backups.Receipt, restored: Dm32Backups.Receipt?, action: (Dm32Cps) -> Int): Int = try { tracked(saved, restored, action) } catch (error: Dm32MismatchException) {
        original = null; working = null
        val good = unfinished() ?: saved
        followUp = {
            selected = null
            AlertDialog.Builder(this).setTitle(R.string.dm32_mismatch_title)
                .setMessage(errorText(error) + "\n\n" + getString(R.string.dm32_mismatch_offer))
                .setNegativeButton(R.string.action_cancel, null)
                .setPositiveButton(R.string.dm32_restore) { _, _ -> restore(good) }.show()
        }
        throw error
    }

    /**
     * Notes the backup to go back to before the first sector, so that even a killed app remembers it. An older note stays: what was
     * copied from the radio after it may be the mix. Only restoring a backup that is not one of those clears it.
     * [saved] is this session's backup and [restored] the one being written back, if any.
     */
    private fun tracked(saved: Dm32Backups.Receipt, restored: Dm32Backups.Receipt?, action: (Dm32Cps) -> Int): Int {
        val link = radio()
        val unit = info?.unit.orEmpty()
        val before = unfinished()?.directory?.name
        fun note(name: String?) = check(preferences.edit().putString(UNFINISHED + unit, name).commit())
        note(before ?: saved.directory.name)
        var finished = false
        try {
            return action(link).also { finished = true }
        } finally {
            when {
                !finished -> if (!link.touched) note(before)
                restored == null -> note(before)
                !restored.mixed -> note(null)
            }
        }
    }

    private fun confirmRestore(saved: Dm32Backups.Receipt) {
        if (receipt == null) { show(R.string.dm32_backup_first); return }
        AlertDialog.Builder(this).setTitle(R.string.dm32_restore).setMessage(getString(R.string.dm32_restore_message, label(saved)))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_write) { _, _ -> restore(saved) }.show()
    }

    private fun restore(saved: Dm32Backups.Receipt) = operation(R.string.dm32_op_write) {
        val current = verifiedBackup()
        val image = backups.load(saved)
        sameRadio()
        val sectors = guarded(current, restored = saved) { it.restore(image) { progress(getString(R.string.dm32_writing, (it * 100).toInt())) } }
        // What the radio keeps on its own (settings area, live VFO) is not in the copy, so the list needs a fresh read.
        original = null; working = null; receipt = null
        getString(R.string.dm32_restore_done, sectors)
    }

    // Saved backups

    private fun chooseBackup(title: Int, then: (Dm32Backups.Receipt) -> Unit) {
        if (busy) return
        val saved = backups.list()
        if (saved.isEmpty()) { show(R.string.chan_no_backups); return }
        AlertDialog.Builder(this).setTitle(title)
            .setItems(saved.map(::label).toTypedArray()) { _, index -> then(saved[index]) }
            .setNegativeButton(R.string.action_cancel, null).show()
    }

    private fun label(saved: Dm32Backups.Receipt) =
        "${DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(saved.created))} · ${saved.firmware}" +
            (if (saved.mixed) " · " + getString(R.string.dm32_backup_mixed) else "") +
            if (saved.unit.isNotEmpty() && info?.unit.orEmpty().let { it.isNotEmpty() && it != saved.unit }) " · " + getString(R.string.dm32_backup_other) else ""

    private fun export(saved: Dm32Backups.Receipt) {
        AlertDialog.Builder(this).setTitle(R.string.chan_backup_export).setMessage(R.string.dm32_export_warning)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_continue) { _, _ ->
                exporting = saved
                picking = true
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip")
                    .putExtra(Intent.EXTRA_TITLE, "${saved.directory.name}.zip")
                try { @Suppress("DEPRECATION") startActivityForResult(intent, DOCUMENT_REQUEST) }
                catch (_: ActivityNotFoundException) { picking = false; exporting = null; show(R.string.chan_no_picker) }
            }.show()
    }

    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != DOCUMENT_REQUEST) return
        document = data?.data?.takeIf { resultCode == RESULT_OK }
        if (document == null) { exporting = null; show(R.string.chan_cancelled) }
    }

    // The result can arrive before onStart, when operations are still refused.
    override fun onResume() {
        super.onResume()
        picking = false
        val uri = document ?: return
        val saved = exporting
        document = null; exporting = null
        if (saved == null) { show(R.string.chan_cancelled); return }
        operation(R.string.chan_op_files, endsSession = false) {
            RadioBackupArchive.export(this, uri, backups.files(saved))
            getString(R.string.chan_backup_exported)
        }
    }

    // Session

    private fun progress(message: String) = runOnUiThread { if (!isDestroyed && busy) show(message) }

    /** [endsSession]: whether a failure closes the USB session; a bad file on the phone says nothing about the radio. */
    private fun operation(label: Int, endsSession: Boolean = true, action: () -> String) {
        if (busy || !foreground) return
        busy = true
        controls.forEach { it.isEnabled = false }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        show(getString(R.string.channel_in_progress, getString(label)))
        followUp = null
        val token = generation
        worker.execute {
            val message = try {
                checkUi(foreground && token == generation) { UiText(R.string.channel_cancelled_session) }
                action()
            } catch (error: Dm32MismatchException) { errorText(error) // the link still works
            } catch (error: IOException) { fail(error, endsSession)
            } catch (error: IllegalArgumentException) { fail(error, endsSession)
            } catch (error: IllegalStateException) { fail(error, endsSession)
            } catch (error: SecurityException) { fail(error, endsSession)
            } catch (error: UnsupportedOperationException) { fail(error, endsSession) }
            val next = followUp
            runOnUiThread {
                if (!isDestroyed) showUnfinished()
                if (token == generation && !isDestroyed) {
                    busy = false
                    controls.forEach { it.isEnabled = true }
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    show(message)
                    next?.invoke()
                }
            }
        }
    }

    private fun fail(error: Exception, endsSession: Boolean): String {
        if (!endsSession) return errorText(error)
        closeTransport()
        return getString(R.string.channel_error, errorText(error))
    }

    /** Worker thread. The channel copy goes with the session: it may no longer be what the radio holds. */
    private fun closeTransport() {
        val port = transport
        transport = null; cps = null; info = null; receipt = null; original = null; working = null
        try { port?.close() } catch (error: IOException) { android.util.Log.w("BricohamsDm32", "USB close", error) }
    }

    private fun endSession(message: String) {
        generation++
        busy = false
        controls.forEach { it.isEnabled = true }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        receipt = null; original = null; working = null; selected = null
        worker.execute { closeTransport() }
        show(message)
    }

    override fun onStart() {
        super.onStart()
        foreground = true
        showUnfinished()
        val detached = IntentFilter(UsbManager.ACTION_USB_DEVICE_DETACHED)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(detachReceiver, detached, RECEIVER_NOT_EXPORTED) else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(detachReceiver, detached)
        }
        consumePermission()
    }

    override fun onStop() {
        foreground = false
        unregisterReceiver(detachReceiver)
        if (!picking) endSession(getString(R.string.channel_screen_closed))
        super.onStop()
    }

    override fun onDestroy() {
        worker.execute { closeTransport() }
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        /** Same port settings as the satellite upload over this cable (SatelliteActivity). */
        val SETTINGS = SerialSettings(115200, dtr = false, rts = false)
        private const val DOCUMENT_REQUEST = 74
        private const val UNFINISHED = "unfinished-write-"
        private const val PERMISSION_ACTION = "org.bricohams.radio.DM32_USB_PERMISSION"
    }
}
