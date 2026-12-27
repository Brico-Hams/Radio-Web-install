package org.bricohams.radio

import android.app.Activity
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
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.File
import java.io.IOException
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.Executors

/** Quansheng F4HWN v6-v8 channel editor (edit, add, copy, delete, templates, CSV) with full backup and re-read, as the web editor. */
class ChannelActivity : LocalizedActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val backups by lazy { QuanshengBackups(File(filesDir, "backups")) }
    private val manager by lazy { getSystemService(USB_SERVICE) as UsbManager }
    private lateinit var status: TextView
    override val statusLine get() = status
    private lateinit var name: EditText
    private lateinit var rx: EditText
    private lateinit var tx: EditText
    private lateinit var rxTone: EditText
    private lateinit var txTone: EditText
    private lateinit var power: Spinner
    private lateinit var narrow: CheckBox
    private lateinit var txLock: CheckBox
    private val controls = ArrayList<Button>()
    private var requested: UsbDevice? = null
    private var permissionResult = false
    @Volatile private var foreground = false
    @Volatile private var generation = 0
    private var busy = false
    // Session state: a new USB connection always needs a new backup, like the web connector.
    private var transport: RadioBytes? = null
    private var memory: QuanshengMemory? = null
    private var receipt: QuanshengBackups.Receipt? = null
    // PRO mode: session-only (this screen instance), off by default; waives the mandatory backup like Bricohams-Studio.
    @Volatile private var pro = false
    private var original: ByteArray? = null
    private var working: ByteArray? = null
    private var selected: Int? = null
    // The system document picker stops this screen; the USB session and its backup stay open while it is in front.
    private var picking = false
    private var onDocument: ((Uri) -> Unit)? = null
    private var document: Uri? = null
    // Next step of an operation, run on the screen once the worker has finished.
    @Volatile private var followUp: (() -> Unit)? = null
    private val detachReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (intent.action == UsbManager.ACTION_USB_DEVICE_DETACHED && device?.deviceName == requested?.deviceName) {
                requested = null
                endSession(getString(R.string.channel_usb_detached))
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val content = LinearLayout(this).apply {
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
        status = TextView(this).apply { textSize = 17f }
        show(getString(R.string.channel_intro))
        content.addView(status)
        fun button(label: Int, action: () -> Unit) {
            val button = Button(this).apply { setText(label); setOnClickListener { action() } }
            controls.add(button); content.addView(button)
        }
        fun field(label: Int, hint: String, input: Int): EditText {
            content.addView(TextView(this).apply { setText(label) })
            return EditText(this).apply { this.hint = hint; inputType = input }.also(content::addView)
        }
        val decimal = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
        val plain = android.text.InputType.TYPE_CLASS_TEXT
        button(R.string.channel_choose_device) { chooseDevice() }
        button(R.string.channel_backup) { backup() }
        button(R.string.channel_read) { readChannels() }
        button(R.string.channel_choose) { chooseChannel() }
        name = field(R.string.channel_name_label, "REPE R1", plain)
        rx = field(R.string.channel_rx_label, "145.60000", decimal)
        tx = field(R.string.channel_tx_label, "145.00000", decimal)
        rxTone = field(R.string.channel_rx_tone_label, "OFF", plain)
        txTone = field(R.string.channel_tx_tone_label, "88.5", plain)
        content.addView(TextView(this).apply { setText(R.string.channel_power_label) })
        power = Spinner(this).apply {
            adapter = ArrayAdapter(this@ChannelActivity, android.R.layout.simple_spinner_dropdown_item, QuanshengChannels.POWER)
            setSelection(1)
        }.also(content::addView)
        narrow = CheckBox(this).apply { setText(R.string.channel_narrow_label) }.also(content::addView)
        // A new channel transmits only when the operator says so.
        txLock = CheckBox(this).apply { setText(R.string.channel_tx_lock_label); isChecked = true }.also(content::addView)
        button(R.string.channel_apply) { applyEdit() }
        button(R.string.chan_add) { addChannel() }
        button(R.string.chan_copy) { copyChannel() }
        button(R.string.chan_delete) { deleteChannel() }
        button(R.string.chan_template) { addTemplate() }
        button(R.string.chan_csv_import) { importCsv() }
        button(R.string.chan_restore) { chooseBackup { restoreChannels(it) } }
        button(R.string.channel_write) { confirmWrite() }
        button(R.string.chan_csv_export) { exportCsv() }
        button(R.string.chan_backup_export) { chooseBackup { exportBackup(it) } }
        button(R.string.chan_backup_import) { importBackup() }
        button(R.string.usb_disconnect) { endSession(getString(R.string.usb_disconnected)) }
        content.addView(CheckBox(this).apply {
            setText(R.string.pro_mode_label)
            setOnCheckedChangeListener { box, checked ->
                if (!checked) { pro = false; return@setOnCheckedChangeListener }
                if (pro) return@setOnCheckedChangeListener
                // Keep the box unchecked until the warning is accepted.
                box.isChecked = false
                AlertDialog.Builder(this@ChannelActivity).setTitle(R.string.pro_mode_title)
                    .setMessage(R.string.pro_mode_warning)
                    .setNegativeButton(R.string.action_cancel, null)
                    .setPositiveButton(R.string.pro_mode_accept) { _, _ -> pro = true; box.isChecked = true }.show()
            }
        })
        setContentView(ScrollView(this).apply {
            addView(content, android.widget.FrameLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT, android.view.Gravity.CENTER_HORIZONTAL))
        })
    }

    private fun show(message: String) { status.text = message }
    private fun show(message: Int) { status.setText(message) }

    private fun chooseDevice() {
        if (busy) return
        val devices = manager.deviceList.values.filter { SerialRadio.description(it) != null }.sortedBy { it.deviceName }
        if (devices.isEmpty()) { show(R.string.channel_no_devices); return }
        AlertDialog.Builder(this).setTitle(R.string.usb_select_device)
            .setItems(devices.map { "VID %04X PID %04X - %s".format(it.vendorId, it.productId, SerialRadio.description(it)) }.toTypedArray()) { _, index ->
                val device = devices[index]
                requested = device
                if (manager.hasPermission(device)) connect(device)
                else {
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                    val intent = Intent(this, ChannelActivity::class.java).apply {
                        action = PERMISSION_ACTION
                        addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    }
                    try {
                        manager.requestPermission(device, PendingIntent.getActivity(this, 12, intent, flags))
                        show(R.string.channel_waiting_permission)
                    } catch (error: SecurityException) {
                        show(getString(R.string.channel_permission_rejected, errorText(error)))
                    }
                }
            }.show()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action != PERMISSION_ACTION) return
        @Suppress("DEPRECATION")
        val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
        if (device == null || device.deviceName != requested?.deviceName) { show(R.string.channel_other_device); return }
        permissionResult = true
        if (foreground) consumePermission()
    }

    private fun consumePermission() {
        if (!permissionResult) return
        permissionResult = false
        val device = requested
        if (device != null && manager.hasPermission(device)) connect(device) else show(R.string.channel_permission_denied)
    }

    private fun connect(device: UsbDevice) {
        val token = generation
        operation(R.string.channel_op_connecting) {
            closeTransport()
            val port = SerialRadio.open(manager, device, SerialRadio.quanshengSettings(device))
            transport = port
            val radio = QuanshengMemory(port, allowExchange = { foreground && token == generation })
            memory = radio
            val found = identifySupported(radio)
            getString(if (radio.legacyReadOnly) R.string.channel_connected_readonly else R.string.channel_connected, found)
        }
    }

    private fun backup() = operation(R.string.channel_op_backup) {
        val radio = requireNotNull(memory) { getString(R.string.channel_connect_first) }
        val files = radio.backup { stage, value -> progress(getString(R.string.channel_progress, stage.resolve(this@ChannelActivity), (value * 100).toInt())) }
        val configuration = radio.readConfiguration()
        val saved = backups.save(radio.firmware, files + (QuanshengBackups.CONFIGURATION to configuration))
        receipt = saved
        getString(R.string.channel_backup_saved, saved.directory.absolutePath)
    }

    private fun readChannels() = operation(R.string.channel_op_read) {
        val radio = requireNotNull(memory) { getString(R.string.channel_connect_first) }
        val image = radio.readConfiguration { progress(getString(R.string.channel_reading_progress, (it * 100).toInt())) }
        val channels = QuanshengChannels.read(image)
        original = image; working = image.copyOf(); selected = null
        getString(R.string.channel_read_done, QuanshengChannels.version(image), channels.size)
    }

    private fun chooseChannel() {
        if (busy) return
        val image = working ?: run { show(R.string.channel_read_first); return }
        val channels = try { QuanshengChannels.read(image) } catch (error: IllegalArgumentException) {
            show(getString(R.string.channel_invalid_configuration, errorText(error))); return
        }
        if (channels.isEmpty()) { show(R.string.channel_no_fm); return }
        AlertDialog.Builder(this).setTitle(R.string.channel_choose_title)
            .setItems(channels.map { "${it.number}. ${it.name}${if (it.mode == 0) "" else " (${getString(R.string.chan_not_fm)})"} RX ${QuanshengChannels.mhz(it.rx10Hz)} TX ${QuanshengChannels.mhz(it.tx10Hz)}" }.toTypedArray()) { _, index ->
                val channel = channels[index]
                selected = channel.number
                name.setText(channel.name)
                rx.setText(QuanshengChannels.mhz(channel.rx10Hz))
                tx.setText(QuanshengChannels.mhz(channel.tx10Hz))
                rxTone.setText(channel.rxTone.label)
                txTone.setText(channel.txTone.label)
                power.setSelection(channel.power)
                narrow.isChecked = channel.narrow
                txLock.isChecked = channel.txLock
                show(getString(R.string.channel_editing, channel.number))
            }.show()
    }

    private fun applyEdit() {
        if (busy) return
        val number = selected
        if (working == null || number == null) { show(R.string.channel_select_before_apply); return }
        edit({ getString(R.string.channel_updated, number, it) }) { QuanshengChannels.update(it, form(number)) }
    }

    private fun form(number: Int) = QuanshengChannel(number, name.text.toString().trim(), QuanshengChannels.frequency(rx.text.toString()),
        QuanshengChannels.frequency(tx.text.toString()), 0, QuanshengTone.parse(rxTone.text.toString()),
        QuanshengTone.parse(txTone.text.toString()), power.selectedItemPosition, narrow.isChecked, txLock.isChecked)

    /** Changes only the local copy; [message] gets the 8-byte blocks still to be written. */
    private fun edit(message: (Int) -> String, change: (ByteArray) -> ByteArray) {
        val image = working
        val base = original
        if (busy) return
        if (image == null || base == null) { show(R.string.channel_read_first); return }
        try {
            val result = change(image)
            working = result
            show(message(QuanshengMemory.plan(result, base).size))
        } catch (error: IllegalArgumentException) {
            show(getString(R.string.channel_not_applied, errorText(error)))
        } catch (error: ArithmeticException) {
            show(R.string.channel_too_many_decimals)
        }
    }

    private fun askMemory(title: Int, above: View? = null, then: (Int) -> Unit) {
        if (busy) return
        val image = working ?: run { show(R.string.channel_read_first); return }
        val number = EditText(this).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
            contentDescription = getString(R.string.chan_memory)
            setText((1..QuanshengChannels.COUNT).firstOrNull { !QuanshengChannels.occupied(image, it) }?.toString() ?: "")
        }
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(context, 20)
            setPadding(padding, padding / 2, padding, 0)
            above?.let(::addView)
            addView(TextView(context).apply { setText(R.string.chan_memory) })
            addView(number)
        }
        AlertDialog.Builder(this).setTitle(title).setView(ScrollView(this).apply { addView(body) })
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_continue) { _, _ -> then(number.text.toString().toIntOrNull() ?: 0) }.show()
    }

    private fun addChannel() = askMemory(R.string.chan_add) { number ->
        edit({ getString(R.string.channel_updated, number, it) }) { QuanshengChannels.add(it, form(number)) }
    }

    private fun copyChannel() {
        val from = selected ?: run { show(R.string.channel_select_before_apply); return }
        askMemory(R.string.chan_copy) { number ->
            edit({ getString(R.string.channel_updated, number, it) }) { QuanshengChannels.copy(it, from, number) }
        }
    }

    private fun deleteChannel() {
        if (busy) return
        val number = selected ?: run { show(R.string.channel_select_before_apply); return }
        val image = working ?: return
        AlertDialog.Builder(this).setTitle(R.string.chan_delete)
            .setMessage(getString(R.string.chan_delete_body, describe(image)[number] ?: number.toString()))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_delete) { _, _ ->
                edit({ selected = null; getString(R.string.channel_updated, number, it) }) { QuanshengChannels.delete(it, number) }
            }.show()
    }

    private fun addTemplate() {
        if (busy) return
        if (working == null) { show(R.string.channel_read_first); return }
        val picker = try { TemplatePicker(this) } catch (error: Exception) {
            show(getString(R.string.template_load_error, errorText(error))); return
        }
        askMemory(R.string.chan_template, picker.view) { first ->
            var plan: ChannelTemplates.ZonePlan? = null
            addAll(first, { plan?.omitted ?: 0 }) { picker.plan("uvk5v3").also { plan = it }.accepted.map(QuanshengChannels::fromTemplate) }
        }
    }

    private fun addAll(first: Int, omitted: () -> Int = { 0 }, channels: () -> List<QuanshengChannel>) {
        var added: QuanshengChannels.Added? = null
        edit({ blocks -> getString(R.string.chan_added, added?.numbers.orEmpty().size, (added?.duplicates ?: 0), omitted(), blocks) }) { image ->
            QuanshengChannels.addAll(image, channels(), first).also { added = it }.image
        }
    }

    /** One line per occupied memory, by number. */
    private fun describe(image: ByteArray): Map<Int, String> = QuanshengChannels.read(image).associate {
        it.number to "${it.number}. ${it.name} RX ${QuanshengChannels.mhz(it.rx10Hz)} ${it.rxTone.label} " +
            (if (it.txLock) getString(R.string.chan_tx_locked) else "TX ${QuanshengChannels.mhz(it.tx10Hz)} ${it.txTone.label} ${QuanshengChannels.POWER[it.power]}")
    }

    private fun changes(before: ByteArray, after: ByteArray): String {
        val old = describe(before)
        val new = describe(after)
        val empty = getString(R.string.rt950_sat_empty)
        return QuanshengChannels.changed(before, after).joinToString("\n") {
            getString(R.string.chan_change, new[it] ?: "$it. $empty", old[it]?.substringAfter(". ") ?: empty)
        }
    }

    // Files

    private fun pick(intent: Intent, then: (Uri) -> Unit) {
        if (busy) return
        onDocument = then
        picking = true
        try { @Suppress("DEPRECATION") startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), DOCUMENT_REQUEST) }
        catch (_: ActivityNotFoundException) { picking = false; onDocument = null; show(R.string.chan_no_picker) }
    }

    private fun create(title: String, type: String, then: (Uri) -> Unit) =
        pick(Intent(Intent.ACTION_CREATE_DOCUMENT).setType(type).putExtra(Intent.EXTRA_TITLE, title), then)
    // Providers label CSV and ZIP files in many ways, so the content is checked instead of the type.
    private fun open(then: (Uri) -> Unit) = pick(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), then)

    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != DOCUMENT_REQUEST) return
        document = data?.data?.takeIf { resultCode == RESULT_OK }
        if (document == null) { onDocument = null; show(R.string.chan_cancelled) }
    }

    // The result can arrive before onStart, when operations are still refused.
    override fun onResume() {
        super.onResume()
        picking = false
        val uri = document ?: return
        val then = onDocument
        document = null; onDocument = null
        if (then == null) show(R.string.chan_cancelled) else then(uri)
    }

    private fun exportCsv() {
        val image = original ?: run { show(R.string.channel_read_first); return }
        create("quansheng-channels.csv", "text/csv") { uri ->
            operation(R.string.chan_op_files, endsSession = false) {
                val channels = QuanshengChannels.read(image)
                val rows = channels.mapNotNull(QuanshengChannels::toChirp)
                RadioBackupArchive.writeText(this, uri, ChirpCsv.write(rows))
                getString(R.string.chan_csv_exported, rows.size, channels.size - rows.size)
            }
        }
    }

    private fun importCsv() {
        if (working == null) { show(R.string.channel_read_first); return }
        open { uri ->
            operation(R.string.chan_op_files, endsSession = false) {
                val rows = ChirpCsv.parse(RadioBackupArchive.readText(this, uri))
                followUp = { askMemory(R.string.chan_csv_import) { first -> addAll(first) { rows.map(QuanshengChannels::fromChirp) } } }
                getString(R.string.chan_csv_read, rows.size)
            }
        }
    }

    private fun chooseBackup(then: (QuanshengBackups.Receipt) -> Unit) {
        if (busy) return
        val saved = backups.list()
        if (saved.isEmpty()) { show(R.string.chan_no_backups); return }
        AlertDialog.Builder(this).setTitle(R.string.chan_backup_choose)
            .setItems(saved.map(::label).toTypedArray()) { _, index -> then(saved[index]) }
            .setNegativeButton(R.string.action_cancel, null).show()
    }

    private fun label(saved: QuanshengBackups.Receipt) =
        "${DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(saved.created))} · ${saved.firmware}"

    private fun exportBackup(saved: QuanshengBackups.Receipt) {
        AlertDialog.Builder(this).setTitle(R.string.chan_backup_export).setMessage(R.string.chan_backup_warning)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_continue) { _, _ ->
                create("${saved.directory.name}.zip", "application/zip") { uri ->
                    operation(R.string.chan_op_files, endsSession = false) {
                        RadioBackupArchive.export(this, uri, backups.files(saved))
                        getString(R.string.chan_backup_exported)
                    }
                }
            }.show()
    }

    private fun importBackup() = open { uri ->
        operation(R.string.chan_op_files, endsSession = false) {
            getString(R.string.chan_backup_imported, label(backups.import(RadioBackupArchive.import(this, uri))))
        }
    }

    private fun restoreChannels(saved: QuanshengBackups.Receipt) {
        val image = working ?: run { show(R.string.channel_read_first); return }
        operation(R.string.chan_op_files, endsSession = false) {
            val backup = backups.configuration(saved)
            val numbers = QuanshengChannels.changed(image, backup)
            if (numbers.isEmpty()) return@operation getString(R.string.chan_restore_none)
            val lines = changes(image, backup).lines().toTypedArray()
            followUp = { selectRestore(backup, numbers, lines) }
            getString(R.string.chan_restore_differences, numbers.size)
        }
    }

    private fun selectRestore(backup: ByteArray, numbers: List<Int>, lines: Array<String>) {
        val chosen = BooleanArray(numbers.size)
        AlertDialog.Builder(this).setTitle(R.string.chan_restore)
            .setMultiChoiceItems(lines, chosen) { _, index, checked -> chosen[index] = checked }
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_continue) { _, _ ->
                val picked = numbers.filterIndexed { index, _ -> chosen[index] }
                edit({ getString(R.string.chan_restored, picked.size, it) }) { QuanshengChannels.restore(backup, it, picked) }
            }.show()
    }

    private fun confirmWrite() {
        if (busy) return
        val image = working
        val base = original
        if (image == null || base == null) { show(R.string.channel_read_before_write); return }
        if (!WritePolicy.mayWrite(pro, receipt != null)) { show(R.string.channel_backup_required); return }
        val blocks = QuanshengMemory.plan(image, base).size
        if (blocks == 0) { show(R.string.channel_no_changes); return }
        val message = getString(R.string.channel_write_message, blocks) + "\n\n" + changes(base, image) +
            if (pro && receipt == null) "\n\n" + getString(R.string.pro_no_backup_warning) else ""
        AlertDialog.Builder(this).setTitle(R.string.channel_write_title)
            .setMessage(message)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_write) { _, _ -> write(image, base) }.show()
    }

    private fun write(image: ByteArray, base: ByteArray) = operation(R.string.channel_op_write) {
        val radio = requireNotNull(memory) { getString(R.string.channel_connect_first) }
        val saved = receipt
        if (!WritePolicy.mayWrite(pro, saved != null)) throw IllegalStateException(getString(R.string.channel_backup_required))
        if (saved != null && WritePolicy.mustVerifyBackup(pro, true)) {
            try {
                backups.verify(saved)
            } catch (error: IllegalArgumentException) {
                receipt = null
                throw IllegalStateException(getString(R.string.channel_write_blocked, errorText(error)), error)
            }
        }
        val blocks = radio.writeConfiguration(image, base) { progress(getString(R.string.channel_writing_progress, (it * 100).toInt())) }
        original = image.copyOf()
        working = image.copyOf()
        getString(R.string.channel_write_done, blocks)
    }

    private fun progress(message: String) = runOnUiThread { if (!isDestroyed) show(message) }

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
                check(foreground && token == generation) { getString(R.string.channel_cancelled_session) }
                action()
            } catch (error: IOException) {
                fail(error, endsSession)
            } catch (error: IllegalArgumentException) {
                fail(error, endsSession)
            } catch (error: IllegalStateException) {
                fail(error, endsSession)
            } catch (error: SecurityException) {
                fail(error, endsSession)
            } catch (error: UnsupportedOperationException) {
                fail(error, endsSession)
            }
            runOnUiThread {
                if (token == generation && !isDestroyed) {
                    busy = false
                    controls.forEach { it.isEnabled = true }
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    show(message)
                    followUp?.invoke()
                }
                followUp = null
            }
        }
    }

    // Any communication error ends the session: a backup does not carry over to a new connection.
    private fun fail(error: Exception, endsSession: Boolean): String {
        if (endsSession) closeTransport()
        return getString(R.string.channel_error, errorText(error))
    }

    private fun closeTransport() {
        val port = transport
        transport = null; memory = null; receipt = null
        try { port?.close() } catch (error: IOException) {
            android.util.Log.w("BricohamsChannels", "Cierre USB", error)
        }
    }

    private fun endSession(message: String) {
        generation++
        busy = false
        controls.forEach { it.isEnabled = true }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        worker.execute { closeTransport() }
        original = null; working = null; selected = null
        show(message)
    }

    override fun onStart() {
        super.onStart()
        foreground = true
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(detachReceiver, IntentFilter(UsbManager.ACTION_USB_DEVICE_DETACHED), RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(detachReceiver, IntentFilter(UsbManager.ACTION_USB_DEVICE_DETACHED))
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
        private const val DOCUMENT_REQUEST = 73

        /** Refuses a firmware with an unknown channel layout before the user spends 20 minutes on a backup. */
        fun identifySupported(radio: QuanshengMemory): String = radio.identify()
            .also { requireUi(radio.channelsSupported) { UiText(R.string.err_channels_v6_only) } }
        private const val PERMISSION_ACTION = "org.bricohams.radio.CHANNEL_USB_PERMISSION"
    }
}
