package org.bricohams.radio

import android.Manifest
import android.app.AlertDialog
import android.app.PendingIntent
import android.bluetooth.BluetoothDevice
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Typeface
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import org.bricohams.digital.AcarsCodec
import org.bricohams.digital.CodecException
import org.bricohams.digital.WavIo
import org.bricohams.digital.WorkBudget
import org.bricohams.radiolink.FM_SATELLITES
import org.json.JSONArray
import org.json.JSONException
import java.io.IOException
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

/**
 * CAT screen for several radios (Yaesu FT-817/857/897, Icom IC-705, Yaesu FTX-1, (tr)uSDX), over USB or classic Bluetooth. All radio I/O runs on
 * [worker] (commands, satellite tracking) or [txWorker] (SSTV transmission, so Stop TX never waits behind a command);
 * [audioWorker] receives. The UI thread only renders and the radio is never polled in the background except while a
 * satellite is tracked (the optional S-meter / TX status are read then, on Read and after connecting). The manifest declares
 * configChanges so rotation does not drop the USB connection.
 * A second radio can take the uplink of a satellite; it is only tuned, never keyed.
 */
class RigActivity : LocalizedActivity() {
    companion object {
        private const val PICKER_TIMEOUT_MS = 300_000L
        const val EXTRA_PLAN = "rig-plan"
        const val EXTRA_TRANSMITTERS = "rig-transmitters"
        private const val USB_PERMISSION = "org.bricohams.radio.RIG_USB_PERMISSION"
        internal const val PREFERENCES = "rig-cat"
        private const val PREF_SPEAK = "speak"
        private const val PICK_IMAGE = 72
        private const val AUDIO_PERMISSION = 73
        private const val SAVE_ACARS_WAV = 74
        private const val SAVE_PICTURE = 75
        private const val BLUETOOTH_PERMISSION = 76
        private const val TAKE_PICTURE = 77
        private const val UPLINK = "uplink_"
        private const val MAX_TX_MS = 110_000L
        private const val STALL_MS = 2_000L
        private const val MAX_CHANNELS = 100
        /** A tracking session that is still transmitting is closed when it unkeys: twice a second for the longest transmission. */
        private const val END_TRIES = 240
        private val PASSBAND_STEPS = longArrayOf(-5000, -1000, -100, 100, 1000, 5000)
        private val FTX_METERS = listOf("S-MAIN", "S-SUB", "COMP", "ALC", "PO", "SWR", "IDD", "VDD")
    }

    private val colors by lazy { Brand.Palette(this) }
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val txWorker = Executors.newSingleThreadExecutor()
    private val audioWorker = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val manager by lazy { getSystemService(USB_SERVICE) as UsbManager }
    private val models = RigModel.values()
    private val rigModes = RigMode.values()
    /** Modes that fit the 110 s transmit cap. */
    private val transmitModes = SstvModes.ALL.filter { Sstv.durationSeconds(it) * 1000 <= MAX_TX_MS }
    private val controls = ArrayList<Button>()
    private lateinit var preferences: SharedPreferences
    private lateinit var status: TextView
    private lateinit var notice: TextView
    private lateinit var frequency: EditText
    private lateinit var modeSpinner: Spinner
    private lateinit var pttButton: Button
    private lateinit var sendImage: Button
    private lateinit var cameraImage: Button
    private val noTxNotes = ArrayList<TextView>()
    private lateinit var digMode: Spinner
    private lateinit var digBand: Spinner
    private lateinit var digPeriod: Spinner
    private lateinit var digClock: TextView
    private lateinit var digWarning: TextView
    private lateinit var setVfoB: Button
    private lateinit var meterCard: LinearLayout
    private lateinit var meterBar: ProgressBar
    private lateinit var meterText: TextView
    private lateinit var txText: TextView
    private lateinit var powerText: TextView
    private lateinit var powerSeek: SeekBar
    private lateinit var dataToggle: CheckBox
    private lateinit var ftxCard: LinearLayout
    private lateinit var ftxSide: Spinner
    private lateinit var ftxBand: Spinner
    private lateinit var ftxStatus: TextView
    private var meterSync = false
    private var powerTouch = false
    private lateinit var memFrom: EditText
    private lateinit var speakToggle: CheckBox
    private var speech: TextToSpeech? = null
    private var speechReady = false
    private var speakRunnable = Runnable { }
    private var announcedKey = ""
    private var lastSpoken = Long.MIN_VALUE / 2
    private lateinit var memTo: EditText
    private lateinit var memoriesButton: Button
    private lateinit var newMemoryButton: Button
    private lateinit var memoryNote: TextView
    private var lastMemories: List<RigMemory> = emptyList()
    private var satMode = RigMode.USB
    private lateinit var stopMemories: Button
    private lateinit var memStatus: TextView
    private lateinit var memList: LinearLayout
    private lateinit var satStatus: TextView
    private lateinit var callsign: TextView
    private lateinit var sstvModeSpinner: Spinner
    private lateinit var caption: SstvCaptionView
    private lateinit var sstvStatus: TextView
    private lateinit var picture: ImageView
    private lateinit var savePicture: Button
    private var received: Bitmap? = null
    private lateinit var stopTx: Button
    private lateinit var stopReceive: Button
    private lateinit var acarsSpinner: Spinner
    private lateinit var acarsStatus: TextView
    private lateinit var acarsMessages: TextView
    private lateinit var acarsToggle: Button
    private val acarsLog = AcarsLog()
    @Volatile private var acarsActive = false
    @Volatile private var acarsStop = false
    private var downEdit: EditText? = null
    private var upEdit: EditText? = null
    private var stepEdit: EditText? = null
    private var toneEdit: EditText? = null
    private var toneNote: TextView? = null
    private var passband: View? = null
    private var transponder: Transmitter? = null
    private val main = RadioForm("") { notice }
    private val second = RadioForm(UPLINK) { satStatus }
    private var useSecond: CheckBox? = null
    /** Once two radios have been used, the same adapter plugged back in could be the other one: no automatic reconnection. */
    private var twoRadios = false
    @Volatile private var dialing: BluetoothDial? = null
    private var pendingBluetooth: (() -> Unit)? = null
    private var reconnectTo: Pair<Int, Int>? = null
    private var profileDeviceTried = false
    private var digShown = false
    private var digShownMode: DigitalMode? = null
    private var digShownModel: RigModel? = null
    private var digBands: List<Long> = emptyList()
    private var requested: UsbDevice? = null
    private var requestedBy = main
    private var awaitingPermission = false
    private var pickingImage = false
    private var pendingAudio: (() -> Unit)? = null
    private var selectedPlan: SatellitePlan? = null
    private var capture: LiveAudio? = null
    private var identity = ""
    /** Serial rate of the open link; the (tr)uSDX audio stream needs 115200 bps. */
    @Volatile private var linkBaud = 0
    // Measured on a real (tr)uSDX: at 38400 bps the link carries ~3840 samples/s, far below the 11520 Hz TX / 7825 Hz RX stream.
    private fun audioStream(r: Rig?): TruSdxRig? = (r as? TruSdxRig)?.takeIf { linkBaud >= 115200 }
    // Worker-thread state.
    private var tracker: RigTracker? = null
    @Volatile private var trackingUplink = false
    private var ending: Any? = null
    private var orbit: SatelliteOrbit? = null
    @Volatile private var rig: Rig? = null
    @Volatile private var transport: RadioBytes? = null
        set(value) {
            field = value
            // Leaving the screen releases the radio, so it must not go to sleep on its own while connected.
            runOnUiThread { status.keepScreenOn = value != null }
        }
    @Volatile private var uplinkRig: Rig? = null
    @Volatile private var uplinkTransport: RadioBytes? = null
    /**
     * The radio keeps transmitting when its Bluetooth link drops, because the PTT-off command can no longer reach it, and there is no
     * cable to unplug. So nothing is keyed over Bluetooth.
     */
    private val wireless get() = transport is BluetoothRadio
    @Volatile private var session: Any? = null
    @Volatile private var busy = false
    @Volatile private var txActive = false
    @Volatile private var rxActive = false
    @Volatile private var foreground = false
    @Volatile private var generation = 0
    @Volatile private var txCancel = false
    @Volatile private var rxStop = false
    @Volatile private var memoryCancel = false
    @Volatile private var pttHeld = false
    @Volatile private var txFuture: Future<*>? = null
    @Volatile private var rxFuture: Future<*>? = null
    private val idle get() = !busy && !txActive && !rxActive && session == null

    private val detachReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (intent.action != UsbManager.ACTION_USB_DEVICE_DETACHED || device == null) return
            detached(device)
        }
    }
    private fun detached(device: UsbDevice) {
        for (form in listOf(main, second)) {
            val name = device.deviceName
            if (form.usb?.deviceName != name && form.linked != name) continue
            if (form.usb?.deviceName == name) form.usb = null
            // Only chosen, while another link is open: nothing to close.
            if (form.linked != null && form.linked != name) continue
            if (form === second && uplinkTransport == null) { form.linked = null; continue }
            if (form === main) reconnectTo = if (twoRadios) null else device.vendorId to device.productId
            linkLost(form, getString(R.string.cat_usb_detached))
        }
    }
    /** Leaving the picker with Home must not keep the link open for ever. */
    private val pickerTimeout = Runnable { if (!foreground) suspendConnection(getString(R.string.rig_suspended)) }
    /** Auto-reconnect: the same adapter plugged back in (cable wobble, radio power cycle) reopens the link by itself. */
    private val attachReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE) ?: return
            val wanted = reconnectTo
            if (intent.action != UsbManager.ACTION_USB_DEVICE_ATTACHED || wanted == null || !foreground || !idle) return
            if (device.vendorId != wanted.first || device.productId != wanted.second ||
                SerialRadio.description(device) == null) return
            reconnectTo = null
            main.usb = device
            notice.setText(R.string.rig_usb_reattached)
            requestUsbPermission(main, device)
        }
    }
    private val digitalTick = object : Runnable {
        override fun run() {
            updateDigital()
            mainHandler.postDelayed(this, 250)
        }
    }
    private val permissionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != USB_PERMISSION) return
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (device == null || device.deviceName != requested?.deviceName) {
                notice.setText(R.string.cat_stale_permission)
                return
            }
            awaitingPermission = false
            if (manager.hasPermission(device)) connect(requestedBy) else requestedBy.say(getString(R.string.cat_permission_denied))
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        preferences = getSharedPreferences(PREFERENCES, MODE_PRIVATE)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(this@RigActivity, 16)
            setPadding(padding, padding, padding, padding)
        }
        val scroll = ScrollView(this).apply { addView(body) }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colors.background)
            addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                        insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                }
                insets
            }
        }
        body.addView(BrandUi.sectionHeader(this, getString(R.string.rig_title), getString(R.string.screen_help_rig), large = true))
        BrandUi.firstRunTip(this, "screen_rig", getString(R.string.screen_help_rig))?.let { body.addView(it) }
        status = live(Brand.text(this, 15f)).apply { setText(R.string.rig_disconnected) }
        body.addView(Brand.card(this).apply { addView(status) })
        notice = live(Brand.text(this, 14f, colors.accent))
        body.addView(notice)
        body.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_intro) })
        memStatus = live(Brand.text(this, 14f, colors.accent))
        satStatus = live(Brand.text(this, 14f, colors.accent))
        sstvStatus = live(Brand.text(this, 14f, colors.accent))
        buildRadio(body)
        buildFrequency(body)
        buildMeters(body)
        buildFtx1(body)
        buildDigital(body)
        buildMemories(body)
        buildSatellite(body)
        buildSstv(body)
        buildAcars(body)
        Brand.followStatus(root, scroll, status)
        setContentView(root)
        updateControls()
    }

    private fun live(view: TextView) = view.apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }

    private fun section(body: LinearLayout, title: Int, build: (LinearLayout) -> Unit) {
        val card = Brand.card(this)
        val help = when (title) {
            R.string.rig_section_radio -> R.string.rig_help_radio
            R.string.rig_section_frequency -> R.string.rig_help_frequency
            R.string.rig_section_meter -> R.string.rig_help_meters
            R.string.rig_section_ftx1 -> R.string.rig_help_ftx1
            R.string.rig_dig_title -> R.string.rig_help_digital
            R.string.rig_section_memories -> R.string.rig_help_memories
            R.string.rig_section_satellite -> R.string.rig_help_satellite
            else -> R.string.rig_help_sstv
        }
        card.addView(BrandUi.sectionHeader(this, getString(title), getString(help)))
        build(card)
        body.addView(card)
    }

    private fun label(parent: LinearLayout, text: Int) =
        parent.addView(Brand.text(this, 13f, colors.muted).apply { setText(text) })

    private fun button(parent: LinearLayout, label: Int, primary: Boolean = false, tracked: Boolean = true, action: () -> Unit): Button =
        Brand.button(this, getString(label), primary, action).also {
            parent.addView(it)
            if (tracked) controls.add(it)
        }

    private fun field(hintRes: Int, initial: String, type: Int) = EditText(this).apply {
        setHint(hintRes)
        setTextColor(colors.text); setHintTextColor(colors.muted)
        inputType = type
        setText(initial)
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    }

    private fun adapterOf(items: List<String>) =
        object : ArrayAdapter<String>(this@RigActivity, android.R.layout.simple_spinner_dropdown_item, items) {
            override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
                super.getView(position, convertView, parent).also { (it as? TextView)?.setTextColor(colors.text) }
            override fun getDropDownView(position: Int, convertView: View?, parent: ViewGroup): View =
                super.getDropDownView(position, convertView, parent).also {
                    (it as? TextView)?.setTextColor(colors.text)
                    it.setBackgroundColor(colors.surfaceHigh)
                }
        }

    private fun spinner(items: List<String>) = Spinner(this).apply {
        adapter = adapterOf(items)
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    }

    private val decimal = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL

    /** Model, link and device of one radio: the one of this screen, or the second one that only takes the uplink of a satellite. */
    private inner class RadioForm(val prefix: String, private val target: () -> TextView) {
        private var lastModel = RigModel.FT817
        private lateinit var modelSpinner: Spinner
        private lateinit var baud: EditText
        private lateinit var address: EditText
        private lateinit var bluetoothButton: RadioButton
        private lateinit var bluetoothNote: TextView
        private lateinit var credit: TextView
        lateinit var cancel: Button
            private set
        var usb: UsbDevice? = null
        var port = 0
        var bluetooth: BluetoothDevice? = null
        /** USB name or Bluetooth address of the last link opened; the choice on screen may already be another one. */
        var linked: String? = null
        val wireless get() = ::bluetoothButton.isInitialized && bluetoothButton.isChecked
        val name get() = getString(if (this === main) R.string.rig_down_radio else R.string.rig_up_radio)

        fun say(text: String) { target().text = text }
        fun say(text: Int) = target().setText(text)
        fun model() = models[modelSpinner.selectedItemPosition.coerceIn(0, models.lastIndex)]
        fun showBaud(rate: Int) = baud.setText(rate.toString())

        fun build(card: LinearLayout, choose: Int, connect: Int, disconnect: Int, onDisconnect: () -> Unit) {
            val saved = RigChoice.load(preferences, prefix)
            lastModel = saved.model
            baud = field(R.string.rig_baud_hint, saved.baud.toString(), InputType.TYPE_CLASS_NUMBER)
            address = field(R.string.rig_address_hint, preferences.getString(prefix + "address", null) ?: "A4",
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS)
            // (tr)uSDX support is credited to its designers, Guido PE1NNZ and Manuel DL2MAN (see ACKNOWLEDGEMENTS.md).
            credit = Brand.text(this@RigActivity, 13f, colors.muted).apply { setText(R.string.rig_trusdx_credit) }
            label(card, R.string.rig_model_label)
            modelSpinner = spinner(models.map { it.label }).apply {
                setSelection(saved.model.ordinal)
                contentDescription = getString(R.string.rig_model_label)
                onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                    override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                        val model = models[position.coerceIn(0, models.lastIndex)]
                        if (model != lastModel) {
                            lastModel = model
                            showBaud(model.defaultBaud)
                        }
                        update()
                    }
                    override fun onNothingSelected(parent: AdapterView<*>?) {}
                }
            }
            card.addView(modelSpinner)
            card.addView(credit)
            label(card, R.string.rig_link_label)
            val link = RadioGroup(this@RigActivity).apply { orientation = LinearLayout.HORIZONTAL }
            fun option(text: Int) = RadioButton(this@RigActivity).apply {
                id = View.generateViewId()
                setText(text)
                setTextColor(colors.text)
                buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                minHeight = Brand.dp(this@RigActivity, 48)
                link.addView(this)
            }
            val cable = option(R.string.rig_link_usb)
            bluetoothButton = option(R.string.rig_link_bluetooth)
            link.check(if (saved.wireless) bluetoothButton.id else cable.id)
            link.setOnCheckedChangeListener { _, _ -> update() }
            card.addView(link)
            bluetoothNote = Brand.text(this@RigActivity, 13f, colors.muted).apply { setText(R.string.rig_bt_note) }
            card.addView(bluetoothNote)
            card.addView(baud)
            card.addView(address)
            button(card, choose) { if (idle) { if (wireless) withBluetooth(this) { chooseBluetooth(this) } else chooseDevice(this) } }
            button(card, connect, true) { connectPressed(this) }
            cancel = button(card, R.string.rig_bt_cancel, tracked = false) { dialing?.cancel() }.apply { visibility = View.GONE }
            button(card, disconnect) { onDisconnect() }
            update()
        }
        private fun update() {
            address.visibility = if (model() == RigModel.IC705) View.VISIBLE else View.GONE
            credit.visibility = if (model() == RigModel.TRUSDX) View.VISIBLE else View.GONE
            baud.visibility = if (wireless) View.GONE else View.VISIBLE
            bluetoothNote.visibility = if (wireless) View.VISIBLE else View.GONE
        }
        fun place() = if (wireless) bluetooth?.address else usb?.deviceName
        /** The settings on screen, or null after saying what is wrong with them. */
        fun choice(): RigChoice? {
            val typed = baud.text.toString().trim().toIntOrNull()?.takeIf { it in 300..4_000_000 }
            if (typed == null && !wireless) { say(R.string.rig_invalid_baud); return null }
            val civ = address.text.toString().trim().toIntOrNull(16)?.takeIf { it in 0x01..0xDF }
            if (civ == null && model() == RigModel.IC705) { say(R.string.rig_invalid_address); return null }
            return RigChoice(model(), typed ?: model().defaultBaud, civ ?: RigChoice.DEFAULT_ADDRESS, wireless,
                bluetooth?.address, bluetooth?.let(BluetoothRadio::label), usb?.let { UsbIdentity.of(it, port) })
        }
    }

    private fun buildRadio(body: LinearLayout) = section(body, R.string.rig_section_radio) { card ->
        main.build(card, R.string.rig_choose_device, R.string.rig_connect, R.string.rig_disconnect) {
            operation(notice) { closeRadio(); getString(R.string.rig_disconnected) }
        }
    }

    /** Says next to every transmit button why it is off over Bluetooth. */
    private fun noTxNote(card: LinearLayout) = card.addView(Brand.text(this, 13f, colors.muted).apply {
        setText(R.string.rig_bt_no_tx)
        visibility = View.GONE
        noTxNotes.add(this)
    })

    private fun buildFrequency(body: LinearLayout) = section(body, R.string.rig_section_frequency) { card ->
        frequency = field(R.string.rig_frequency_hint, "", decimal)
        card.addView(frequency)
        button(card, R.string.rig_set_vfo_a) { setFrequency(Vfo.A) }
        setVfoB = button(card, R.string.rig_set_vfo_b) { setFrequency(Vfo.B) }
        label(card, R.string.rig_mode_label)
        modeSpinner = spinner(rigModes.map { it.name })
        card.addView(modeSpinner)
        button(card, R.string.rig_set_mode) {
            val mode = rigModes[modeSpinner.selectedItemPosition.coerceIn(0, rigModes.lastIndex)]
            val r = rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
            operation(notice) { r.setMode(mode); refresh(r); null }
        }
        button(card, R.string.rig_read) {
            val r = rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
            operation(notice) { refresh(r); null }
        }
        pttButton = button(card, R.string.rig_ptt_test) { pttTest() }
        noTxNote(card)
        button(card, R.string.rig_settings_open) { openRadioSettings() }
        speakToggle = CheckBox(this).apply {
            setText(R.string.rig_speak)
            setTextColor(colors.text)
            isChecked = preferences.getBoolean(PREF_SPEAK, false)
            setOnCheckedChangeListener { _, on ->
                preferences.edit().putBoolean(PREF_SPEAK, on).apply()
                if (on) ensureSpeech() else { speech?.stop(); frequency.contentDescription = null }
            }
        }
        card.addView(speakToggle)
        if (speakToggle.isChecked) ensureSpeech()
    }

    private fun buildMeters(body: LinearLayout) = section(body, R.string.rig_section_meter) { card ->
        meterCard = card
        meterText = live(Brand.text(this, 14f, colors.text))
        meterBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 255
            contentDescription = getString(R.string.rig_signal_label)
        }
        txText = live(Brand.text(this, 14f, colors.text))
        powerText = Brand.text(this, 14f, colors.text)
        powerSeek = SeekBar(this).apply {
            max = 255
            contentDescription = getString(R.string.rig_power_label)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
                    powerText.text = getString(R.string.rig_power_value, progress * 100 / 255)
                    if (fromUser && !powerTouch) applyPower(progress) // accessibility actions change the value without a touch
                }
                override fun onStartTrackingTouch(bar: SeekBar) { powerTouch = true }
                override fun onStopTrackingTouch(bar: SeekBar) { powerTouch = false; applyPower(bar.progress) }
            })
        }
        dataToggle = CheckBox(this).apply {
            setText(R.string.rig_data_mode)
            setTextColor(colors.text)
            setOnCheckedChangeListener { _, on -> if (!meterSync) applyDataMode(on) }
        }
        card.addView(meterText)
        card.addView(meterBar)
        card.addView(txText)
        card.addView(powerText)
        card.addView(powerSeek)
        card.addView(dataToggle)
        card.visibility = View.GONE
    }

    private fun applyPower(level: Int) {
        val r = rig ?: run { notice.setText(R.string.rig_connect_first); return }
        operation(notice) { r.setRfPower(level); null }
    }

    /** FTX-1 only: receive controls, meters and filters. Every write is range-checked, sent, and read back by [Ftx1Rig]. */
    private fun buildFtx1(body: LinearLayout) = section(body, R.string.rig_section_ftx1) { card ->
        ftxCard = card
        label(card, R.string.rig_ftx_side)
        ftxSide = spinner(listOf("MAIN", "SUB"))
        card.addView(ftxSide)
        ftxStatus = live(Brand.text(this, 14f, colors.accent))
        card.addView(ftxStatus)
        val signed = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED
        numberRow(card, R.string.rig_ftx_af, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setAfGain(side, v) }
        numberRow(card, R.string.rig_ftx_rf, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setRfGain(side, v) }
        numberRow(card, R.string.rig_ftx_sql, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setSquelch(side, v) }
        numberRow(card, R.string.rig_ftx_width, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setWidth(side, v) }
        numberRow(card, R.string.rig_ftx_ifshift, signed) { r, side, v -> r.setIfShift(side, v) }
        numberRow(card, R.string.rig_ftx_agc, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setAgc(side, v) }
        label(card, R.string.rig_ftx_band)
        ftxBand = spinner(listOf("HF/50", "VHF", "UHF"))
        card.addView(ftxBand)
        numberRow(card, R.string.rig_ftx_preamp, InputType.TYPE_CLASS_NUMBER, { ftxBand.selectedItemPosition.coerceIn(0, 2) }) { r, band, v -> r.setPreamp(band, v) }
        numberRow(card, R.string.rig_ftx_nl, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setNoiseBlanker(side, v) }
        numberRow(card, R.string.rig_ftx_rl, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setNoiseReduction(side, v) }
        numberRow(card, R.string.rig_ftx_notch_freq, InputType.TYPE_CLASS_NUMBER) { r, side, v -> r.setManualNotchFrequency(side, v) }
        numberRow(card, R.string.rig_ftx_clar_offset, signed) { r, side, v -> r.setClarifierOffset(side, v) }
        numberRow(card, R.string.rig_ftx_keyspeed, InputType.TYPE_CLASS_NUMBER) { r, _, v -> r.setKeySpeed(v) }
        onOffRow(card, R.string.rig_ftx_att) { r, _, on -> r.setAttenuator(on) }
        onOffRow(card, R.string.rig_ftx_bc) { r, side, on -> r.setAutoNotch(side, on) }
        onOffRow(card, R.string.rig_ftx_notch) { r, side, on -> r.setManualNotch(side, on) }
        onOffRow(card, R.string.rig_ftx_na) { r, side, on -> r.setNarrow(side, on) }
        onOffRow(card, R.string.rig_ftx_clar) { r, side, on -> r.setClarifier(side, on, on) }
        onOffRow(card, R.string.rig_ftx_lock) { r, _, on -> r.setLock(on) }
        button(card, R.string.rig_ftx_meters) {
            val r = rig as? Ftx1Rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
            operation(ftxStatus) { (1..8).joinToString("\n") { "RM$it ${FTX_METERS[it - 1]}: ${r.meter(it)}" } }
        }
        card.visibility = View.GONE
    }

    private fun ftxSideIndex() = ftxSide.selectedItemPosition.coerceIn(0, 1)

    private fun numberRow(card: LinearLayout, title: Int, type: Int, sideOf: () -> Int = ::ftxSideIndex, apply: (Ftx1Rig, Int, Int) -> Unit) {
        label(card, title)
        val input = field(title, "", type)
        card.addView(input)
        button(card, R.string.rig_ftx_set) {
            val r = rig as? Ftx1Rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
            val value = input.text.toString().trim().toIntOrNull() ?: run { notice.setText(R.string.rig_ftx_invalid); return@button }
            val side = sideOf()
            operation(notice) { apply(r, side, value); getString(R.string.rig_ftx_done) }
        }
    }

    private fun onOffRow(card: LinearLayout, title: Int, apply: (Ftx1Rig, Int, Boolean) -> Unit) {
        label(card, title)
        for ((text, on) in listOf(R.string.rig_ftx_off to false, R.string.rig_ftx_on to true)) {
            button(card, text) {
                val r = rig as? Ftx1Rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
                val side = ftxSideIndex()
                operation(notice) { apply(r, side, on); getString(R.string.rig_ftx_done) }
            }
        }
    }

    private fun applyDataMode(on: Boolean) {
        val r = rig ?: run { notice.setText(R.string.rig_connect_first); return }
        operation(notice) { r.setDataMode(on); null }
    }

    /** Shows only what the connected radio supports. */
    private fun updateMeterCard(r: Rig?) {
        val any = r != null && (r.supportsMeter || r.supportsTxStatus || r.supportsRfPower || r.supportsDataMode)
        meterCard.visibility = if (any) View.VISIBLE else View.GONE
        val show = { on: Boolean? -> if (on == true) View.VISIBLE else View.GONE }
        meterText.visibility = show(r?.supportsMeter)
        meterBar.visibility = show(r?.supportsMeter)
        txText.visibility = show(r?.supportsTxStatus)
        powerText.visibility = show(r?.supportsRfPower)
        powerSeek.visibility = show(r?.supportsRfPower)
        dataToggle.visibility = show(r?.supportsDataMode)
        powerSeek.isEnabled = idle
        dataToggle.isEnabled = idle
    }

    /** Worker thread: reads the optional extras; a failed read leaves that value as it was. */
    private fun readMeters(r: Rig, settings: Boolean) {
        var signal: Int? = null
        var tx: Boolean? = null
        var power: Int? = null
        var data: Boolean? = null
        if (r.supportsMeter) attempt<Unit>({ }) { signal = r.signalLevel() }
        if (r.supportsTxStatus) attempt<Unit>({ }) { tx = r.isTransmitting() }
        if (settings && r.supportsRfPower) attempt<Unit>({ }) { power = r.rfPower() }
        if (settings && r.supportsDataMode) attempt<Unit>({ }) { data = r.dataModeOn() }
        val s = signal
        val t = tx
        val p = power
        val d = data
        runOnUiThread { if (!isDestroyed && rig === r) showMeters(s, t, p, d) }
    }

    private fun showMeters(signal: Int?, tx: Boolean?, power: Int?, data: Boolean?) {
        signal?.let {
            meterBar.progress = it
            meterText.text = getString(R.string.rig_signal_text, SignalLevel.text(rig?.model ?: RigModel.FT817, it))
            meterBar.contentDescription = meterText.text
        }
        tx?.let { txText.setText(if (it) R.string.rig_tx_tx else R.string.rig_tx_rx) }
        meterSync = true
        power?.let {
            powerSeek.progress = it
            powerText.text = getString(R.string.rig_power_value, it * 100 / 255)
        }
        data?.let { dataToggle.isChecked = it }
        meterSync = false
    }

    private fun ensureSpeech() {
        if (speech != null) return
        speech = TextToSpeech(this) { code ->
            speechReady = code == TextToSpeech.SUCCESS
            if (speechReady) speech?.language = resources.configuration.locales.get(0)
        }
    }

    /** UI thread: speaks and exposes to TalkBack the new frequency / mode (and S-meter), at most once every [RigSpeech.MIN_GAP_MS]. */
    private fun announce(hz: Long, mode: String?, signal: Int?) {
        if (!speakToggle.isChecked) return
        val key = "$hz/$mode"
        if (key == announcedKey) return
        val text = RigSpeech.text(hz, mode, signal, resources.configuration.locales.get(0),
            getString(R.string.rig_speak_mhz), getString(R.string.rig_speak_signal))
        frequency.contentDescription = text
        mainHandler.removeCallbacks(speakRunnable)
        val wait = lastSpoken + RigSpeech.MIN_GAP_MS - SystemClock.elapsedRealtime()
        speakRunnable = Runnable {
            if (isDestroyed || !speakToggle.isChecked) return@Runnable
            announcedKey = key
            lastSpoken = SystemClock.elapsedRealtime()
            frequency.announceForAccessibility(text)
            if (speechReady) speech?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "rig-announce")
        }
        if (wait <= 0) speakRunnable.run() else mainHandler.postDelayed(speakRunnable, wait)
    }

    private val digitalModes = DigitalMode.values()
    private val utcClock = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT).withZone(java.time.ZoneOffset.UTC)

    private fun periodText(ms: Long) = if (ms % 1000 == 0L) "${ms / 1000} s" else String.format(Locale.ROOT, "%.1f s", ms / 1000.0)

    private fun selectedDigital() = digitalModes[digMode.selectedItemPosition.coerceIn(0, digitalModes.lastIndex)]

    private fun buildDigital(body: LinearLayout) = section(body, R.string.rig_dig_title) { card ->
        label(card, R.string.rig_dig_mode_label)
        digMode = spinner(digitalModes.map { it.label + " · " + getString(it.purpose) })
        card.addView(digMode)
        label(card, R.string.rig_dig_band_label)
        digBand = spinner(emptyList())
        card.addView(digBand)
        label(card, R.string.rig_dig_period_label)
        digPeriod = spinner(emptyList())
        card.addView(digPeriod)
        button(card, R.string.rig_dig_tune, true) {
            val r = rig ?: run { notice.setText(R.string.rig_connect_first); return@button }
            val hz = digBands.getOrNull(digBand.selectedItemPosition) ?: return@button
            operation(notice) { r.checkTunable(Vfo.A, hz); r.setFrequency(Vfo.A, hz); r.setMode(Vfo.A, dataMode(r.model)); refresh(r); null }
        }
        // Not a live region: it changes every 250 ms and would flood TalkBack.
        digClock = Brand.text(this, 14f, colors.accent)
        digWarning = Brand.text(this, 13f, colors.accent).apply { setText(R.string.rig_dig_time_warning) }
        card.addView(digClock)
        card.addView(digWarning)
        button(card, R.string.rig_dig_release) {
            operation(notice) { closeRadio(); getString(R.string.rig_dig_released) }
        }
        button(card, R.string.rig_open_ftx, tracked = false) { startActivity(Intent(this, FtxActivity::class.java)) }
        updateDigital()
    }

    /** UI thread, every 250 ms: refreshes the band and period lists when the mode or radio changed, then the UTC clock line. */
    private fun updateDigital() {
        val mode = selectedDigital()
        val model = rig?.model
        if (!digShown || mode != digShownMode || model != digShownModel) {
            val modeChanged = !digShown || mode != digShownMode
            digShown = true; digShownMode = mode; digShownModel = model
            val kept = digBands.getOrNull(digBand.selectedItemPosition)
            digBands = if (model != null) DigitalFrequencies.forRig(mode, model) else DigitalFrequencies.table.getValue(mode)
            digBand.adapter = adapterOf(digBands.map { DigitalFrequencies.bandLabel(it) + " · " + mhzText(it) + " MHz" })
            digBands.indexOf(kept).takeIf { it >= 0 }?.let { digBand.setSelection(it) }
            if (modeChanged) {
                digPeriod.adapter = adapterOf(mode.periodsMs.map(::periodText))
                digPeriod.setSelection(mode.periodsMs.indexOf(mode.defaultPeriodMs).coerceAtLeast(0))
            }
        }
        val period = mode.periodsMs.getOrElse(digPeriod.selectedItemPosition) { mode.defaultPeriodMs }
        val now = System.currentTimeMillis()
        digClock.text = getString(R.string.rig_dig_clock, utcClock.format(Instant.ofEpochMilli(now)), mode.label,
            DigitalClock.msToNextSlot(now, period) / 1000.0,
            getString(if (DigitalClock.isEvenSlot(now, period)) R.string.rig_dig_even else R.string.rig_dig_odd))
        val autoTime = android.provider.Settings.Global.getInt(contentResolver, android.provider.Settings.Global.AUTO_TIME, 1)
        digWarning.visibility = if (autoTime == 0) View.VISIBLE else View.GONE
    }

    private fun buildMemories(body: LinearLayout) = section(body, R.string.rig_section_memories) { card ->
        memFrom = field(R.string.rig_mem_from_hint, "1", InputType.TYPE_CLASS_NUMBER)
        memTo = field(R.string.rig_mem_to_hint, "20", InputType.TYPE_CLASS_NUMBER)
        card.addView(memFrom)
        card.addView(memTo)
        memoriesButton = button(card, R.string.rig_read_memories, tracked = false) { readMemories() }
        newMemoryButton = button(card, R.string.rig_mem_new, tracked = false) {
            newMemory("", RigMode.FM, "", "", memStatus)
        }
        memoryNote = Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_mem_basic_note); visibility = View.GONE }
        card.addView(memoryNote)
        stopMemories = button(card, R.string.rig_stop, tracked = false) { memoryCancel = true }
        card.addView(memStatus)
        memList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        card.addView(memList)
    }

    private fun buildSatellite(body: LinearLayout) {
        val planText = intent.getStringExtra(EXTRA_PLAN) ?: return
        section(body, R.string.rig_section_satellite) { card ->
            try {
                val plan = SatellitePlanJson.decode(planText)
                selectedPlan = plan
                val clock = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT).withZone(SatellitePasses.zone(this@RigActivity))
                card.addView(Brand.text(this, 14f).apply {
                    text = getString(R.string.rig_pass_info, plan.tle.name, clock.format(Instant.ofEpochMilli(plan.pass.aos.time)),
                        clock.format(Instant.ofEpochMilli(plan.pass.los.time)), plan.pass.maximum.elevation)
                })
                val list = parseTransmitters(plan.tle.norad)
                val down = field(R.string.rig_downlink_hint, "", decimal)
                val up = field(R.string.rig_uplink_hint, "", decimal)
                val step = field(R.string.rig_step_hint, "100", InputType.TYPE_CLASS_NUMBER)
                val tone = field(R.string.rig_uplink_tone_hint, "", decimal)
                downEdit = down; upEdit = up; stepEdit = step; toneEdit = tone
                val armNote = Brand.text(this, 13f, colors.muted).apply { visibility = View.GONE }
                toneNote = armNote
                val steps = passbandSteps()
                passband = steps
                val group = RadioGroup(this)
                list.forEachIndexed { index, transmitter ->
                    group.addView(RadioButton(this).apply {
                        id = View.generateViewId()
                        tag = index
                        setTextColor(colors.text)
                        buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                        text = transponderText(transmitter)
                        minHeight = Brand.dp(this@RigActivity, 48)
                    })
                }
                group.setOnCheckedChangeListener { _, id ->
                    (group.findViewById<RadioButton>(id)?.tag as? Int)?.let { fillTransponder(list[it]) }
                }
                if (list.isEmpty()) {
                    card.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_no_transponders) })
                    down.setText(String.format(Locale.ROOT, "%.6f", plan.downlinkHz / 1e6))
                } else {
                    card.addView(group)
                    val first = list.indexOfFirst { it.downlinkHz == plan.downlinkHz }.takeIf { it >= 0 } ?: 0
                    (group.getChildAt(first) as RadioButton).isChecked = true
                }
                card.addView(down); card.addView(up); card.addView(steps); card.addView(tone); card.addView(armNote); card.addView(step)
                card.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_tracking_setup_note) })
                buildSecondRadio(card)
                button(card, R.string.rig_start_tracking, true) { startTracking() }
                button(card, R.string.rig_stop_tracking, tracked = false) { stopTracking() }
                button(card, R.string.rig_mem_save_sat) { saveTransponder() }
            } catch (error: IllegalArgumentException) {
                card.addView(Brand.text(this, 14f).apply { text = getString(R.string.rig_plan_error, errorText(error)) })
            }
            card.addView(satStatus)
        }
    }

    private fun buildSecondRadio(card: LinearLayout) {
        val panel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
        val toggle = CheckBox(this).apply {
            setText(R.string.rig_up_use)
            setTextColor(colors.text)
            minHeight = Brand.dp(this@RigActivity, 48)
            setOnCheckedChangeListener { _, on ->
                panel.visibility = if (on) View.VISIBLE else View.GONE
                if (!on && uplinkRig != null) disconnectSecond()
            }
        }
        useSecond = toggle
        card.addView(toggle)
        panel.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_up_help) })
        second.build(panel, R.string.rig_up_choose, R.string.rig_up_connect, R.string.rig_up_disconnect, ::disconnectSecond)
        card.addView(panel)
    }

    private fun disconnectSecond() = operation(satStatus) { closeUplink(); getString(R.string.rig_up_disconnected) }

    private fun parseTransmitters(norad: Int): List<Transmitter> {
        val text = intent.getStringExtra(EXTRA_TRANSMITTERS) ?: return emptyList()
        requireUi(text.length <= 65536) { UiText(R.string.err_plan_too_long) }
        try {
            val array = JSONArray(text)
            return (0 until minOf(array.length(), 100)).map { index ->
                val item = array.getJSONObject(index)
                val down = item.getLong("downlinkHz")
                requireUi(down > 0) { UiText(R.string.err_plan_incomplete, "downlinkHz") }
                val up = if (item.has("uplinkHz") && !item.isNull("uplinkHz")) item.getLong("uplinkHz") else null
                Transmitter(norad, item.optString("description", ""), down, item.optString("mode", ""), up, item.optBoolean("invert", false),
                    item.optLong("downlinkHighHz", 0).takeIf { it > down })
            }
        } catch (error: JSONException) {
            throw LocalizedArgumentException(UiText(R.string.err_plan_incomplete, error.message), error)
        }
    }

    private fun transponderText(transmitter: Transmitter): String {
        val inverting = if (transmitter.invert) " " + getString(R.string.rig_inverting) else ""
        val text = if (transmitter.uplinkHz == null)
            getString(R.string.rig_transponder_simplex, mhzText(transmitter.downlinkHz), transmitter.mode, transmitter.description)
        else getString(R.string.rig_transponder_duplex, mhzText(transmitter.downlinkHz), mhzText(transmitter.uplinkHz),
            transmitter.mode, transmitter.description)
        val top = transmitter.downlinkHighHz?.let { " " + getString(R.string.rig_passband_top, mhzText(it)) } ?: ""
        return text + inverting + top
    }

    private fun passbandSteps() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        visibility = View.GONE
        label(this, R.string.rig_passband_label)
        PASSBAND_STEPS.toList().chunked(3).forEach { hz ->
            addView(ButtonRow(this@RigActivity).apply {
                hz.forEach { step ->
                    addView(Brand.button(this@RigActivity, getString(R.string.rig_passband_step, step / 1000.0)) { moveInPassband(step) })
                }
            })
        }
    }

    /** Moves both nominal frequencies together; while tracking the session takes them over without restarting. */
    private fun moveInPassband(step: Long) {
        val transmitter = transponder ?: return
        val upText = upEdit?.text?.toString().orEmpty().trim()
        val oldDown = parseMhz(downEdit?.text?.toString().orEmpty())
        val oldUp = parseMhz(upText)
        if (oldDown == null || (upText.isNotEmpty() && oldUp == null)) { satStatus.setText(R.string.rig_invalid_sat_frequency); return }
        val (down, up) = transmitter.tune(oldDown, oldUp, step)
        downEdit?.setText(mhzText(down))
        up?.let { upEdit?.setText(mhzText(it)) }
        val mine = session ?: return
        worker.execute { if (session === mine) tracker?.retune(down, up) }
    }

    private fun fillTransponder(transmitter: Transmitter) {
        transponder = transmitter
        // A linear transponder starts at the centre of its passband, whose uplink is computed from the bottom.
        val centre = (transmitter.downlinkHighHz ?: transmitter.downlinkHz).minus(transmitter.downlinkHz) / 2 / 10 * 10
        val (down, up) = transmitter.tune(transmitter.downlinkHz, transmitter.uplinkHz, centre)
        downEdit?.setText(mhzText(down))
        upEdit?.setText(up?.let(::mhzText) ?: "")
        passband?.visibility = if (transmitter.downlinkHighHz != null) View.VISIBLE else View.GONE
        val known = FM_SATELLITES.firstOrNull { it.norad == transmitter.norad && it.txHz == transmitter.uplinkHz }
        toneEdit?.setText(known?.tone?.takeIf { it > 0 }?.let(::toneText) ?: "")
        toneNote?.apply {
            visibility = if ((known?.arm ?: 0) > 0) View.VISIBLE else View.GONE
            text = getString(R.string.rig_uplink_tone_arm, toneText(known?.arm ?: 0))
        }
        stepEdit?.setText(if (transmitter.mode.contains("FM", ignoreCase = true)) "100" else "20")
        satMode = if (transmitter.mode.contains("FM", ignoreCase = true)) RigMode.FM else RigMode.USB
    }

    private fun toneText(tenths: Int) = String.format(Locale.ROOT, "%.1f", tenths / 10.0)

    private fun buildSstv(body: LinearLayout) = section(body, R.string.rig_section_sstv) { card ->
        card.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.rig_sstv_help) })
        callsign = Brand.text(this, 15f).apply { text = ProfileStore.describeCallsign(this@RigActivity); contentDescription = text }
        card.addView(callsign)
        label(card, R.string.cat_sstv_mode)
        sstvModeSpinner = spinner(transmitModes.map { it.name }).apply { rememberSendMode(transmitModes) }
        card.addView(sstvModeSpinner)
        caption = SstvCaptionView(this).also(card::addView)
        sendImage = button(card, R.string.rig_send_image, true) { chooseImage() }
        cameraImage = button(card, R.string.gap_sstv_camera) { chooseImage(camera = true) }
        noTxNote(card)
        stopTx = button(card, R.string.rig_stop_tx, tracked = false) { txCancel = true; sstvStatus.setText(R.string.cat_sstv_tx_stopping) }
        button(card, R.string.rig_receive) { startReceive() }
        stopReceive = button(card, R.string.rig_stop_receive, tracked = false) { rxStop = true; capture?.stop() }
        card.addView(sstvStatus)
        picture = ImageView(this).apply { adjustViewBounds = true; contentDescription = getString(R.string.sstv_image_description) }
        card.addView(picture)
        savePicture = button(card, R.string.rig_save_picture) { chooseReceivedTarget() }.apply { visibility = View.GONE }
    }

    /*
     * ACARS is RECEIVE-ONLY. Transmitting on aeronautical frequencies is illegal for amateur stations, so nothing in this
     * section may call Rig.ptt or play encoder audio to the radio; the encoder is only used for the "Generate test WAV" file.
     */
    private fun buildAcars(body: LinearLayout) = section(body, R.string.rig_section_acars) { card ->
        card.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.acars_help) })
        label(card, R.string.acars_channel_label)
        acarsSpinner = spinner(AcarsChannels.ALL.map { channel ->
            getString(R.string.acars_channel_item, mhzText(channel.hz), getString(channel.region.labelRes))
        }).apply { contentDescription = getString(R.string.acars_channel_label) }
        card.addView(acarsSpinner)
        acarsStatus = live(Brand.text(this, 14f, colors.accent))
        button(card, R.string.acars_tune, true) { tuneAcars() }
        acarsToggle = button(card, R.string.acars_start, tracked = false) { toggleAcars() }
        button(card, R.string.acars_generate_wav) { generateAcarsWav() }
        card.addView(acarsStatus)
        acarsMessages = Brand.text(this, 12f).apply {
            typeface = Typeface.MONOSPACE
            setText(R.string.acars_no_messages)
        }
        card.addView(ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (240 * resources.displayMetrics.density).toInt())
            isNestedScrollingEnabled = true
            addView(acarsMessages)
        })
    }

    private fun selectedAcarsChannel() =
        AcarsChannels.ALL[acarsSpinner.selectedItemPosition.coerceIn(0, AcarsChannels.ALL.lastIndex)]

    private fun tuneAcars() {
        val r = rig ?: run { acarsStatus.setText(R.string.rig_connect_first); return }
        val channel = selectedAcarsChannel()
        operation(acarsStatus) {
            AcarsChannels.tune(r, channel)
            refresh(r)
            getString(R.string.acars_tuned, mhzText(channel.hz))
        }
    }

    private fun toggleAcars() {
        if (acarsActive) { acarsStop = true; return }
        if (!foreground || rxActive) return
        val channel = selectedAcarsChannel()
        if (!channel.decodable) { acarsStatus.setText(R.string.acars_vdl_not_decodable); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingAudio = { toggleAcars() }
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), AUDIO_PERMISSION)
            return
        }
        val token = generation
        acarsStop = false
        acarsActive = true
        acarsToggle.setText(R.string.acars_stop)
        acarsStatus.setText(R.string.acars_listening)
        audioWorker.execute {
            val failure = try {
                runAcars(channel, token)
                null
            } catch (error: CancellationException) {
                null
            } catch (error: CodecException) {
                if (error.reason == CodecException.Reason.CANCELLED) null else FtxCodecs.errorText(error).resolve(this)
            } catch (error: IOException) {
                errorText(error)
            } catch (error: IllegalStateException) {
                errorText(error)
            } catch (error: IllegalArgumentException) {
                errorText(error)
            }
            runOnUiThread {
                if (token == generation) acarsActive = false
                if (!isDestroyed) {
                    acarsToggle.setText(R.string.acars_start)
                    acarsStatus.text = failure ?: getString(R.string.acars_stopped)
                }
            }
        }
    }

    /** Audio worker: reads the microphone into a rolling buffer until stopped. Receive only. */
    private fun runAcars(channel: AcarsChannel, token: Int) {
        val rolling = AcarsRolling(LiveAudio.SAMPLE_RATE, channel.hz)
        val budget = WorkBudget {
            if (acarsStop || token != generation || Thread.currentThread().isInterrupted) {
                throw CodecException(CodecException.Reason.CANCELLED, "ACARS decoding stopped")
            }
        }
        MicrophoneSource(applicationContext).use { source ->
            source.start()
            try {
                val buffer = ShortArray(4800)
                val samples = FloatArray(buffer.size)
                while (!acarsStop && token == generation && !Thread.currentThread().isInterrupted) {
                    val count = source.read(buffer, buffer.size)
                    if (count <= 0) {
                        if (acarsStop) break
                        throw LocalizedIOException(UiText(R.string.err_mic_no_pcm, count))
                    }
                    for (i in 0 until count) samples[i] = buffer[i] / 32768f
                    val found = rolling.feed(samples, count, budget)
                    if (found.isNotEmpty()) runOnUiThread { if (!isDestroyed) showAcars(found) }
                }
            } finally {
                source.stop()
            }
        }
    }

    private fun showAcars(entries: List<AcarsEntry>) {
        entries.forEach { acarsLog.add(it) }
        val time = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT).withZone(ZoneId.of("UTC"))
        acarsMessages.text = acarsLog.snapshot().asReversed().joinToString("\n\n") { entry ->
            getString(R.string.acars_entry, time.format(Instant.ofEpochMilli(entry.timeMillis)), mhzText(entry.hz),
                entry.registration, entry.label, entry.flight, entry.text,
                getString(if (entry.crcOk) R.string.acars_crc_ok else R.string.acars_crc_bad))
        }
    }

    /** Test WAV for loopback only; it is saved or shared as a file and never sent to the radio. */
    private fun generateAcarsWav() {
        if (!foreground) return
        pickingImage = true
        try {
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "audio/wav"
                putExtra(Intent.EXTRA_TITLE, "bricohams-acars-test.wav")
            }, SAVE_ACARS_WAV)
        } catch (error: ActivityNotFoundException) {
            pickingImage = false
            acarsStatus.text = getString(R.string.acars_wav_error, errorText(error))
        }
    }

    private fun saveAcarsWav(uri: android.net.Uri) {
        audioWorker.execute {
            val message = try {
                val audio = AcarsCodec().encode("2|N12345|H1|1|RADICODEX ACARS TEST", 0.0)
                val stream = contentResolver.openOutputStream(uri, "wt") ?: throw LocalizedIOException(UiText(R.string.err_ftx_no_write_stream))
                stream.use { WavIo.write(audio, it) }
                getString(R.string.acars_wav_saved)
            } catch (error: IOException) {
                getString(R.string.acars_wav_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.acars_wav_error, errorText(error))
            } catch (error: CodecException) {
                getString(R.string.acars_wav_error, FtxCodecs.errorText(error).resolve(this))
            }
            runOnUiThread { if (!isDestroyed) acarsStatus.text = message }
        }
    }

    private fun updateControls() {
        val ready = idle
        controls.forEach { it.isEnabled = ready }
        val r = rig
        memoriesButton.isEnabled = ready && r?.supportsMemories != false
        newMemoryButton.isEnabled = ready && r?.supportsMemoryWrite != false && r?.memoryWriteIsBasic != true
        memoryNote.visibility = if (r?.memoryWriteIsBasic == true) View.VISIBLE else View.GONE
        setVfoB.visibility = if (r != null && !r.supportsVfoB) View.GONE else View.VISIBLE
        pttButton.isEnabled = ready && !wireless
        sendImage.isEnabled = ready && !wireless
        cameraImage.isEnabled = ready && !wireless
        noTxNotes.forEach { it.visibility = if (wireless) View.VISIBLE else View.GONE }
        useSecond?.isEnabled = ready
        main.cancel.visibility = if (dialing != null && requestedBy === main) View.VISIBLE else View.GONE
        if (useSecond != null) second.cancel.visibility = if (dialing != null && requestedBy === second) View.VISIBLE else View.GONE
        stopMemories.isEnabled = busy
        stopTx.isEnabled = txActive
        stopReceive.isEnabled = rxActive
        ftxCard.visibility = if (r is Ftx1Rig) View.VISIBLE else View.GONE
        updateMeterCard(r)
    }

    /** Runs the same catch list as the rest of the CAT code; the callers turn the exception into text. */
    private inline fun <T> attempt(failure: (Exception) -> T, block: () -> T): T = try {
        block()
    } catch (error: IOException) {
        failure(error)
    } catch (error: IllegalArgumentException) {
        failure(error)
    } catch (error: IllegalStateException) {
        failure(error)
    } catch (error: SecurityException) {
        failure(error)
    } catch (error: UnsupportedOperationException) {
        failure(error)
    }

    /** Errors that leave the serial link usable; everything else closes the connection. */
    private fun recoverable(error: Exception) = error is IllegalArgumentException || error is UnsupportedOperationException ||
        (error is LocalizedIOException && isRejected(error)) ||
        (error is LocalizedStateException && error.text.id == R.string.err_rig_unconfirmed)

    private fun fail(error: Exception): String {
        if (recoverable(error)) return errorText(error)
        return try {
            closeRadio()
            getString(R.string.rig_failed_closed, errorText(error))
        } catch (cleanup: IOException) {
            getString(R.string.rig_failed_release, errorText(error), errorText(cleanup))
        }
    }

    /** Runs [action] on the worker; its text (if any) goes to [target]. */
    private fun operation(target: TextView, progress: Int? = null, action: () -> String?) {
        if (!idle || !foreground) return
        busy = true
        progress?.let { target.setText(it) }
        updateControls()
        val token = generation
        worker.execute {
            if (token != generation) return@execute
            val message = attempt({ fail(it) }) { action() }
            runOnUiThread {
                if (token == generation && !isDestroyed) {
                    busy = false
                    if (rig == null) status.setText(R.string.rig_disconnected)
                    message?.let { target.text = it }
                    updateControls()
                }
            }
        }
    }

    /** Worker thread: re-reads the radio and updates the status card. */
    private fun refresh(r: Rig) {
        val current = r.status()
        val lines = ArrayList<String>()
        lines.add(identity)
        lines.add(getString(R.string.rig_vfo_a, mhzText(current.frequencyHz), current.mode?.name ?: "?"))
        if (r.supportsVfoB) {
            attempt<Unit>({ }) { lines.add(getString(R.string.rig_vfo_b, mhzText(r.frequency(Vfo.B)))) }
        }
        // MAIN S-meter (SM0;) only for the FTX-1; a failed read just leaves it out.
        var signal: Int? = null
        if (r is Ftx1Rig) attempt<Unit>({ }) {
            signal = r.signal()
            lines.add(getString(R.string.rig_smeter, signal, RigSpeech.bar(signal!!)))
        }
        val text = lines.joinToString("\n")
        val spoken = signal
        runOnUiThread {
            if (!isDestroyed && rig === r) {
                status.text = text
                updateMeterCard(r)
                announce(current.frequencyHz, current.mode?.name, spoken)
                if (!r.supportsMemories) memStatus.setText(R.string.rig_no_memories)
            }
        }
        readMeters(r, true)
    }

    private fun parseMhz(text: String): Long? {
        val scaled = text.trim().toBigDecimalOrNull()?.movePointRight(6)?.stripTrailingZeros() ?: return null
        if (scaled.scale() > 0 || scaled.signum() <= 0 || scaled > BigDecimal(10_000_000_000L)) return null
        return scaled.longValueExact()
    }

    private fun setFrequency(vfo: Vfo) {
        val r = rig ?: run { notice.setText(R.string.rig_connect_first); return }
        val hz = parseMhz(frequency.text.toString()) ?: run { notice.setText(R.string.rig_invalid_frequency); return }
        operation(notice) { r.setFrequency(vfo, hz); refresh(r); null }
    }

    // USB

    private fun usbEntries() = manager.deviceList.values.filter { SerialRadio.description(it) != null }.sortedBy { it.deviceName }
        .flatMap { device -> (0 until SerialRadio.portCount(device).coerceAtLeast(1)).map { device to it } }

    private fun entryLabel(device: UsbDevice, port: Int): String {
        val description = SerialRadio.description(device) ?: ""
        return if (SerialRadio.portCount(device) > 1)
            getString(R.string.rig_device_entry_port, device.vendorId, device.productId, description, port)
        else getString(R.string.rig_device_entry, device.vendorId, device.productId, description)
    }

    /** Once per screen: reuses the USB device that passed the profile connection test and connects to it. */
    private fun useProfileDevice() {
        profileDeviceTried = true
        val stored = ProfileStore.usbDevice(this) ?: return
        if (ProfileStore.load(this).radio?.rig == null || main.usb != null || main.wireless || !idle) return
        val entries = usbEntries()
        val match = UsbIdentity.find(stored, entries.map { (device, port) -> UsbIdentity.of(device, port) })
        val entry = match?.let { entries[entries.indexOfFirst { (d, p) -> UsbIdentity.of(d, p) == it }] }
        if (entry == null) {
            notice.setText(R.string.rig_profile_device_missing)
            chooseDevice(main)
            return
        }
        main.usb = entry.first
        main.port = entry.second
        connectPressed(main)
        notice.text = getString(R.string.rig_profile_device, entryLabel(entry.first, entry.second))
    }

    private fun chooseDevice(form: RadioForm) {
        val entries = usbEntries()
        if (entries.isEmpty()) {
            form.say(R.string.rig_no_devices)
            return
        }
        val labels = entries.map { (device, port) -> entryLabel(device, port) }
        AlertDialog.Builder(this).setTitle(R.string.usb_select_device)
            .setItems(labels.toTypedArray()) { _, index ->
                form.usb = entries[index].first
                form.port = entries[index].second
                form.say(getString(R.string.rig_device_selected, labels[index]))
            }.show()
    }

    /** Runs [action] with Bluetooth allowed and on, or says why it cannot. */
    private fun withBluetooth(form: RadioForm, action: () -> Unit) {
        if (!BluetoothRadio.allowed(this)) {
            pendingBluetooth = { withBluetooth(form, action) }
            requestedBy = form
            requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), BLUETOOTH_PERMISSION)
            return
        }
        attempt({ form.say(errorText(it)) }) { action() }
    }

    private fun chooseBluetooth(form: RadioForm) {
        val devices = BluetoothRadio.paired(this)
        if (devices.isEmpty()) { form.say(R.string.rig_bt_no_paired); return }
        val labels = devices.map(BluetoothRadio::label)
        AlertDialog.Builder(this).setTitle(R.string.usb_select_device)
            .setItems(labels.toTypedArray()) { _, index ->
                form.bluetooth = devices[index]
                form.say(getString(R.string.rig_device_selected, labels[index]))
            }.show()
    }

    private fun connectPressed(form: RadioForm) {
        if (!idle) return
        if (form.wireless) {
            withBluetooth(form) {
                val remembered = RigChoice.load(preferences, form.prefix).bluetooth
                val device = form.bluetooth ?: BluetoothRadio.paired(this).firstOrNull { it.address == remembered }
                form.bluetooth = device
                if (device == null) chooseBluetooth(form) else { BluetoothRadio.adapter(this); connect(form) }
            }
            return
        }
        val device = form.usb ?: run { form.say(R.string.rig_choose_first); return }
        form.choice() ?: return
        requestUsbPermission(form, device)
    }

    private fun requestUsbPermission(form: RadioForm, device: UsbDevice) {
        requested = device
        requestedBy = form
        if (manager.hasPermission(device)) { connect(form); return }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        val intent = Intent(USB_PERMISSION).setPackage(packageName)
        try {
            awaitingPermission = true
            manager.requestPermission(device, PendingIntent.getBroadcast(this, 12, intent, flags))
            form.say(R.string.cat_waiting_permission)
        } catch (error: SecurityException) {
            awaitingPermission = false
            form.say(getString(R.string.cat_permission_error, errorText(error)))
        }
    }

    /** The permission dialog may finish while the screen is stopped; the receiver only lives between start and stop. */
    private fun consumePermission() {
        if (!awaitingPermission) return
        val device = requested ?: return
        if (manager.hasPermission(device)) {
            awaitingPermission = false
            connect(requestedBy)
        }
    }

    /** The other radio already uses this device: two links to one radio would mix downlink and uplink. */
    private fun takenByTheOther(form: RadioForm): Boolean {
        val other = if (form === main) second else main
        return (if (form === main) uplinkTransport else transport) != null && other.linked == form.place()
    }

    private fun connect(form: RadioForm) {
        val choice = form.choice() ?: return
        if (!idle || !foreground) return
        if (takenByTheOther(form)) { form.say(R.string.rig_same_radio); return }
        val usb = form.usb
        val port = form.port
        val dial = if (choice.wireless) BluetoothDial(form.bluetooth ?: return) else null
        if (dial == null && usb == null) return
        choice.save(preferences, form.prefix)
        form.linked = form.place()
        dialing = dial
        requestedBy = form
        /** Worker thread. */
        fun link(rate: Int, dtr: Boolean): RadioBytes {
            if (dial == null) return requireNotNull(usb).let {
                SerialRadio.open(manager, it, rigSerialSettings(choice.model, rate, port, SerialRadio.enhancedPort(it), dtr))
            }
            var opened: RadioBytes? = null
            opened = dial.open { runOnUiThread { if (opened != null && opened === (if (form === main) transport else uplinkTransport)) linkLost(form, getString(R.string.rig_bt_lost)) } }
            return opened
        }
        if (form === main) operation(notice, R.string.rig_connecting) {
            try {
                tryRigPorts(choice.model, choice.baud, choice.wireless) { rate, dtr ->
                    closeRadio()
                    // Over Bluetooth there is no known speed, so the (tr)uSDX audio stream stays off.
                    attach(link(rate, dtr), choice.model, if (choice.wireless) 0 else rate, choice.address)
                    if (rate != choice.baud) {
                        choice.copy(baud = rate).save(preferences)
                        runOnUiThread { form.showBaud(rate) }
                    }
                }
            } finally { dialing = null }
            getString(R.string.rig_connected, choice.model.label)
        } else operation(satStatus, R.string.rig_connecting) {
            // Its own error handling: a failure here must not close the main radio.
            attempt({ closeUplink(); getString(R.string.rig_failed_closed, errorText(it)) }) {
                try {
                    tryRigPorts(choice.model, choice.baud, choice.wireless) { rate, dtr ->
                        closeUplink()
                        val opened = link(rate, dtr)
                        uplinkTransport = opened
                        openRig(choice.model, opened, choice.address).also { uplinkRig = it }.identify()
                    }
                } finally { dialing = null }
                twoRadios = true
                getString(R.string.rig_up_connected, choice.model.label)
            }
        }
    }

    /** Main thread: the cable was pulled or the Bluetooth link dropped. While tracking, losing one radio ends the session on both. */
    private fun linkLost(form: RadioForm, message: String) {
        if (isDestroyed) return
        val text = if (uplinkTransport != null || form === second) form.name + ": " + message else message
        if (form === main || session != null) suspendConnection(text)
        else { worker.execute { closeUplink() }; satStatus.text = text }
    }

    /** Worker thread. The uplink radio is never keyed from here, so there is nothing to release but the link. */
    private fun closeUplink() {
        val link = uplinkTransport
        uplinkRig = null; uplinkTransport = null
        try { link?.close() } catch (error: IOException) { android.util.Log.w("BricohamsRigCAT", "Uplink radio close", error) }
    }

    /** Worker thread: identifies the radio on an open transport and shows its state. */
    private fun attach(link: RadioBytes, model: RigModel, rate: Int, civ: Int) {
        transport = link
        val opened = openRig(model, link, civ)
        rig = opened
        identity = opened.identify()
        linkBaud = rate
        refresh(opened)
    }

    /** Worker thread. Releases PTT, turns split off and closes the transport; waits for running transmissions first. */
    private fun closeRadio() {
        session = null
        txCancel = true
        rxStop = true
        for (future in listOf(txFuture, rxFuture)) {
            try { future?.get(6, TimeUnit.SECONDS) } catch (_: Exception) { }
        }
        val r = rig
        val link = transport
        rig = null; transport = null
        val problems = ArrayList<Exception>()
        if (r != null) {
            if (pttHeld) attempt<Unit>({ problems.add(it) }) { releasePtt(r) }
            attempt<Unit>({ problems.add(it) }) { tracker?.stop() }
        }
        disposeOrbit()
        try { link?.close() } catch (error: IOException) { problems.add(error) }
        val first = problems.firstOrNull() ?: return
        problems.drop(1).forEach(first::addSuppressed)
        throw IOException(getString(R.string.rig_stop_error, errorText(first)), first)
    }

    private fun releasePtt(r: Rig) {
        var last: Exception? = null
        for (round in 1..3) {
            try {
                r.ptt(false)
                pttHeld = false
                return
            } catch (error: Exception) {
                last?.let(error::addSuppressed)
                last = error
                Thread.sleep(50)
            }
        }
        throw requireNotNull(last)
    }

    private fun suspendConnection(message: String) {
        dialing?.cancel()
        dialing = null
        if (session != null || uplinkRig != null) satStatus.text = message
        session = null
        txCancel = true
        rxStop = true
        acarsStop = true
        acarsActive = false
        capture?.cancel()
        pendingAudio = null
        pickingImage = false
        generation++
        busy = false; txActive = false; rxActive = false
        updateControls()
        val token = generation
        worker.execute {
            try { closeRadio() } catch (error: IOException) {
                android.util.Log.e("BricohamsRigCAT", "Radio release not confirmed", error)
                runOnUiThread { if (token == generation && !isDestroyed) notice.text = errorText(error) }
            } finally { closeUplink() }
        }
        status.text = message
    }

    // PTT test

    private var settingsService: Pair<IcomCivRig, RigSettingsService>? = null

    private fun settingsFor(r: IcomCivRig): RigSettingsService =
        settingsService?.takeIf { it.first === r }?.second ?: RigSettingsService(r, {
            try { r.isTransmitting() } catch (_: Exception) { null }
        }, log = { android.util.Log.i("RigSettings", it) }).also { settingsService = r to it }

    private fun settingReason(setting: Ic705Setting) = getString(when (setting.exclusion) {
        "tx-region" -> R.string.rig_settings_reason_tx_region
        "tx-safety" -> R.string.rig_settings_reason_tx_safety
        "link-serial" -> R.string.rig_settings_reason_link
        "auto-off" -> R.string.rig_settings_reason_auto_off
        "calibration-reset" -> R.string.rig_settings_reason_calibration
        else -> R.string.rig_settings_reason_pending
    })

    /** IC-705 only: lists the 1A 05 settings read from the radio; sourced and non-excluded ones can be edited. */
    private fun openRadioSettings() {
        val r = rig as? IcomCivRig ?: run { notice.setText(R.string.rig_settings_unavailable); return }
        val service = settingsFor(r)
        operation(notice, R.string.rig_settings_reading) {
            val values = Ic705Settings.all.map { setting ->
                setting to attempt<String?>({ null }) { if (setting.kind == SettingKind.COMPOSITE) null else service.read(setting) }
            }
            runOnUiThread { if (!isDestroyed && rig === r) showRadioSettings(service, values) }
            null
        }
    }

    private fun showRadioSettings(service: RigSettingsService, values: List<Pair<Ic705Setting, String?>>) {
        val lines = values.map { (setting, value) ->
            val shown = value?.let(setting::display) ?: "?"
            val suffix = if (setting.writable) "" else " " + getString(R.string.rig_settings_read_only_tag)
            "${setting.label}: $shown$suffix"
        }
        AlertDialog.Builder(this).setTitle(R.string.rig_settings_title)
            .setItems(lines.toTypedArray()) { _, which ->
                val (setting, value) = values[which]
                if (setting.writable) editRadioSetting(service, setting, value)
                else AlertDialog.Builder(this).setTitle(setting.label).setMessage(settingReason(setting)).setPositiveButton(android.R.string.ok, null).show()
            }
            .setNegativeButton(R.string.action_cancel, null).show()
    }

    private fun editRadioSetting(service: RigSettingsService, setting: Ic705Setting, current: String?) {
        if (setting.kind == SettingKind.ENUM || setting.kind == SettingKind.BOOL) {
            val choices = setting.choices
            AlertDialog.Builder(this).setTitle(setting.label)
                .setItems(choices.map { "${it.first} = ${it.second}" }.toTypedArray()) { _, which -> confirmRadioSetting(service, setting, current, choices[which].first) }
                .setNegativeButton(R.string.action_cancel, null).show()
            return
        }
        val input = field(R.string.rig_settings_value_hint, current?.toIntOrNull()?.toString().orEmpty(), InputType.TYPE_CLASS_NUMBER)
        val dialog = AlertDialog.Builder(this).setTitle(setting.label).setMessage(getString(R.string.rig_settings_range, setting.min, setting.max))
            .setView(input).setNegativeButton(R.string.action_cancel, null).setPositiveButton(android.R.string.ok, null).create()
        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val digits = setting.encode(input.text.toString())
            if (digits == null) input.error = getString(R.string.rig_settings_err_value)
            else { dialog.dismiss(); confirmRadioSetting(service, setting, current, digits) }
        }
    }

    private fun confirmRadioSetting(service: RigSettingsService, setting: Ic705Setting, current: String?, digits: String) {
        AlertDialog.Builder(this).setTitle(setting.label)
            .setMessage(getString(R.string.rig_settings_confirm, current?.let(setting::display) ?: "?", setting.display(digits)) + "\n\n" + getString(R.string.rig_settings_warning))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.rig_ftx_set) { _, _ ->
                operation(notice, R.string.rig_settings_writing) {
                    val result = service.write(setting, digits)
                    getString(R.string.rig_settings_saved, setting.label, setting.display(result.backup))
                }
            }.show()
    }

    private fun pttTest() {
        val r = rig ?: run { notice.setText(R.string.rig_connect_first); return }
        if (wireless) { notice.setText(R.string.rig_bt_no_tx); return }
        val call = try { ProfileStore.requireCallsign(this) } catch (error: IllegalArgumentException) {
            notice.text = errorText(error); return
        }
        AlertDialog.Builder(this).setTitle(R.string.rig_ptt_title)
            .setMessage(getString(R.string.rig_ptt_message, call, r.model.label))
            .setNegativeButton(R.string.action_cancel) { _, _ -> notice.setText(R.string.sstv_cancelled) }
            .setPositiveButton(R.string.action_transmit) { _, _ -> runPttTest(r) }.show()
    }

    /** Right before keying: the TH-D75 keys PTT on its control band, so band A is selected unless satellite tracking already chose the uplink band. */
    internal fun prepareTransmit(r: Rig) {
        checkUi(!wireless) { UiText(R.string.rig_bt_no_tx) }
        if (!trackingUplink) r.selectTxVfo(Vfo.A)
    }

    private fun runPttTest(r: Rig) {
        if (wireless) { notice.setText(R.string.rig_bt_no_tx); return }
        val token = generation
        operation(notice, R.string.rig_ptt_running) {
            try {
                pttHeld = true
                prepareTransmit(r)
                r.ptt(true)
                var waited = 0
                while (waited < 3000 && token == generation) { Thread.sleep(100); waited += 100 }
            } finally {
                releasePtt(r)
            }
            getString(R.string.rig_ptt_done)
        }
    }

    // Memories

    private fun channelLimits(model: RigModel) = when (model) {
        RigModel.IC705 -> 0..99
        RigModel.FTX1 -> 1..999
        RigModel.THD75 -> Th75Rig.CHANNELS
        else -> 1..99
    }

    private fun readMemories() {
        val r = rig ?: run { memStatus.setText(R.string.rig_connect_first); return }
        if (!r.supportsMemories) { memStatus.setText(R.string.rig_no_memories); return }
        val limits = channelLimits(r.model)
        val from = memFrom.text.toString().trim().toIntOrNull()
        val to = memTo.text.toString().trim().toIntOrNull()
        if (from == null || to == null || from !in limits || to !in limits || from > to || to - from + 1 > MAX_CHANNELS) {
            memStatus.text = getString(R.string.rig_invalid_channels, limits.first, limits.last, MAX_CHANNELS)
            return
        }
        memoryCancel = false
        val token = generation
        operation(memStatus, R.string.rig_reading_memories) {
            val list = r.memories(from..to) { !memoryCancel && foreground && token == generation }
            runOnUiThread { if (token == generation && !isDestroyed) showMemories(list) }
            getString(if (memoryCancel) R.string.rig_memories_stopped else R.string.rig_memories_done, list.size)
        }
    }

    private fun memoryText(memory: RigMemory): String {
        val text = getString(R.string.rig_memory_row, memory.channel, mhzText(memory.frequencyHz), memory.mode?.name ?: "-", memory.name)
        return if (memory.txHz == null) text else text + "  TX " + mhzText(memory.txHz)
    }

    private fun showMemories(list: List<RigMemory>) {
        lastMemories = list
        memList.removeAllViews()
        for (memory in list) {
            val text = memoryText(memory)
            memList.addView(Brand.card(this).apply {
                isClickable = true; isFocusable = true
                contentDescription = text
                addView(Brand.text(this@RigActivity, 14f).apply { this.text = text })
                setOnClickListener { chooseMemoryAction(memory, text) }
            })
        }
    }

    private fun chooseMemoryAction(memory: RigMemory, text: String) {
        val writable = rig?.supportsMemoryWrite == true
        val labels = listOfNotNull(getString(R.string.rig_mem_tune), if (writable) getString(R.string.rig_mem_edit) else null)
        AlertDialog.Builder(this).setTitle(text).setItems(labels.toTypedArray()) { _, which ->
            if (which == 0) applyMemory(memory)
            else showMemoryEditor(memory.channel, mhzText(memory.frequencyHz), memory.mode, memory.name,
                memory.txHz?.let(::mhzText) ?: "", memStatus, memory.channel)
        }.show()
    }

    /** First channel the radio itself reports as empty (channels already read as occupied are not asked again); null when none is left. */
    private fun firstFreeChannel(r: Rig, keepGoing: () -> Boolean): Int? {
        val used = lastMemories.map { it.channel }.toSet()
        return channelLimits(r.model).firstOrNull { !keepGoing() || (it !in used && r.memories(it..it).isEmpty()) }
            ?.takeIf { keepGoing() }
    }

    private fun newMemory(rx: String, mode: RigMode, name: String, tx: String, target: TextView) {
        val r = rig ?: run { target.setText(R.string.rig_connect_first); return }
        if (!r.supportsMemoryWrite) { target.setText(R.string.rig_mem_write_unsupported); return }
        if (r.memoryWriteIsBasic) { target.setText(R.string.rig_mem_basic_note); return }
        memoryCancel = false
        val token = generation
        operation(target, R.string.rig_mem_searching) {
            val free = firstFreeChannel(r) { !memoryCancel && foreground && token == generation }
            if (free != null) runOnUiThread {
                if (token == generation && !isDestroyed && foreground) showMemoryEditor(free, rx, mode, name, tx, target, null)
            }
            if (free != null) getString(R.string.rig_mem_free, free)
            else getString(if (memoryCancel) R.string.rig_mem_search_stopped else R.string.rig_mem_none_free)
        }
    }

    /** [mode] null = unknown, offered as "keep"; [source] is the channel being edited, null for a new one. */
    private fun showMemoryEditor(channel: Int, rx: String, mode: RigMode?, name: String, tx: String, target: TextView, source: Int?) {
        val r = rig ?: run { target.setText(R.string.rig_connect_first); return }
        if (!r.supportsMemoryWrite) { target.setText(R.string.rig_mem_write_unsupported); return }
        val limits = channelLimits(r.model)
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(this@RigActivity, 20)
            setPadding(padding, padding / 2, padding, padding / 2)
            background = Brand.rounded(this@RigActivity, colors.surface, 20)
        }
        val channelEdit = field(R.string.rig_mem_channel_hint, channel.toString(), InputType.TYPE_CLASS_NUMBER)
        val rxEdit = field(R.string.rig_mem_freq_hint, rx, decimal)
        val modes = if (mode == null) listOf(null) + rigModes else rigModes.toList()
        val modePicker = spinner(modes.map { it?.name ?: getString(R.string.rig_mem_mode_keep) }).apply { setSelection(modes.indexOf(mode)) }
        val nameEdit = field(R.string.rig_mem_name_hint, name, InputType.TYPE_CLASS_TEXT).apply {
            filters = arrayOf(InputFilter.LengthFilter(if (r.model == RigModel.THD75) Th75Rig.NAME_MAX else 12))
            if (r.model == RigModel.THD75) hint = getString(R.string.rig_mem_name_max, Th75Rig.NAME_MAX)
        }
        val txEdit = field(R.string.rig_mem_tx_hint, tx, decimal)
        form.addView(channelEdit)
        form.addView(rxEdit)
        if (r.memoryWriteIsBasic) {
            form.addView(nameEdit)
            label(form, R.string.rig_mem_basic_note)
        } else {
            label(form, R.string.rig_mem_mode_label)
            form.addView(modePicker)
            form.addView(nameEdit)
            form.addView(txEdit)
        }
        val dialog = AlertDialog.Builder(this).setTitle(R.string.rig_mem_edit_title).setView(ScrollView(this).apply { addView(form) })
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.rig_mem_save, null).create()
        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val invalid = getString(R.string.rig_mem_invalid, limits.first, limits.last)
            val number = channelEdit.text.toString().trim().toIntOrNull()
            val rxHz = parseMhz(rxEdit.text.toString())
            val txText = txEdit.text.toString().trim()
            val txHz = if (txText.isEmpty()) null else parseMhz(txText)
            val range = r.model.rangeHz
            when {
                number == null || number !in limits -> channelEdit.error = invalid
                rxHz == null || rxHz !in range -> rxEdit.error = invalid
                txText.isNotEmpty() && (txHz == null || txHz !in range) -> txEdit.error = invalid
                else -> {
                    dialog.dismiss()
                    val picked = modes[modePicker.selectedItemPosition.coerceIn(0, modes.lastIndex)]
                    saveMemory(r, RigMemory(number, rxHz, picked, nameEdit.text.toString().trim(), txHz), target, source)
                }
            }
        }
    }

    /** Asks the radio, not the last list read, whether the channel is occupied; only an empty one is written without a dialog. */
    private fun saveMemory(r: Rig, memory: RigMemory, target: TextView, source: Int?) {
        val write = { before: RigMemory? ->
            r.writeMemory(memory, source)
            val stored = r.memories(memory.channel..memory.channel).firstOrNull()
            runOnUiThread {
                if (!isDestroyed && rig === r) {
                    showMemories((lastMemories.filter { it.channel != memory.channel } + listOfNotNull(stored)).sortedBy { it.channel })
                }
            }
            val rewritten = source != memory.channel || before?.frequencyHz != memory.frequencyHz || before.mode != memory.mode
            getString(R.string.rig_mem_saved, memory.channel) +
                if (stored?.tone == true && rewritten) " " + getString(R.string.rig_mem_check_tone) else ""
        }
        val token = generation
        operation(target, R.string.rig_mem_checking) {
            val existing = r.memories(memory.channel..memory.channel).firstOrNull()
            if (existing == null) write(null) else {
                runOnUiThread {
                    if (token == generation && !isDestroyed && foreground) AlertDialog.Builder(this).setTitle(R.string.rig_mem_edit_title)
                        .setMessage(getString(R.string.rig_mem_overwrite, memory.channel, memoryText(existing)))
                        .setNegativeButton(R.string.action_cancel, null)
                        .setPositiveButton(R.string.rig_mem_save) { _, _ -> operation(target, R.string.rig_mem_writing) { write(existing) } }.show()
                }
                getString(R.string.rig_mem_occupied, memory.channel)
            }
        }
    }

    private fun saveTransponder() {
        val down = parseMhz(downEdit?.text?.toString().orEmpty())
        val upText = upEdit?.text?.toString().orEmpty().trim()
        val up = if (upText.isEmpty()) null else parseMhz(upText)
        if (down == null || (upText.isNotEmpty() && up == null)) { satStatus.setText(R.string.rig_invalid_sat_frequency); return }
        val name = selectedPlan?.tle?.name.orEmpty().take(12)
        newMemory(mhzText(down), satMode, name, up?.let(::mhzText) ?: "", satStatus)
    }

    private fun applyMemory(memory: RigMemory) {
        val r = rig ?: run { memStatus.setText(R.string.rig_connect_first); return }
        operation(memStatus) {
            r.setFrequency(Vfo.A, memory.frequencyHz)
            memory.mode?.let { r.setMode(it) }
            refresh(r)
            getString(R.string.rig_memory_applied, memory.channel)
        }
    }

    // Satellite

    private fun startTracking() {
        val plan = selectedPlan ?: return
        if (!idle || !foreground) return
        val r = rig ?: run { satStatus.setText(R.string.rig_connect_first); return }
        val downText = downEdit?.text?.toString().orEmpty()
        val upText = upEdit?.text?.toString().orEmpty().trim()
        val down = parseMhz(downText)
        val up = if (upText.isEmpty()) null else parseMhz(upText)
        if (down == null || (upText.isNotEmpty() && up == null)) { satStatus.setText(R.string.rig_invalid_sat_frequency); return }
        val step = stepEdit?.text?.toString()?.trim()?.toLongOrNull()
        if (step == null || step !in 1L..5000L) { satStatus.setText(R.string.rig_invalid_step); return }
        val toneValue = toneEdit?.text?.toString().orEmpty().trim()
        val tone = if (toneValue.isEmpty()) null else toneValue.toBigDecimalOrNull()?.movePointRight(1)?.let { value ->
            QuanshengChannels.CTCSS.firstOrNull { value.compareTo(BigDecimal(it)) == 0 }
        } ?: run { satStatus.setText(R.string.rig_uplink_tone_invalid); return }
        val modes = transponder?.rigModes()
        val downVfo = r.model.satDownlinkVfo
        val other = if (useSecond?.isChecked == true) uplinkRig ?: run { satStatus.setText(R.string.rig_up_missing); return } else null
        val uplink = up?.let { if (other != null) Triple(other, Vfo.A, it) else Triple(r, downVfo.other(), it) }
        for ((radio, vfo, hz) in listOfNotNull(Triple(r, downVfo, down), uplink)) {
            try {
                radio.checkTunable(vfo, hz)
            } catch (_: LocalizedArgumentException) {
                val model = radio.model
                val bandA = model == RigModel.THD75 && vfo == Vfo.A
                val first = if (bandA) Th75Rig.BAND_A_RANGES.first().first else model.rangeHz.first
                val last = if (bandA) Th75Rig.BAND_A_RANGES.last().last else model.rangeHz.last
                satStatus.text = getString(R.string.rig_sat_range, model.label, mhzText(hz), mhzText(first), mhzText(last))
                return
            }
        }
        if (System.currentTimeMillis() >= plan.pass.los.time) { satStatus.setText(R.string.rig_pass_over); return }
        val mine = Any()
        session = mine
        val token = generation
        updateControls()
        satStatus.setText(R.string.rig_tracking_start)
        worker.execute {
            if (token != generation || session !== mine) return@execute
            attempt<Unit>({ endTracking(mine, token, getString(R.string.rig_tracking_failed, errorText(it))) }) {
                val engine = SatelliteOrbit(plan.tle, plan.observer,
                    assets.open("satellite-6.0.1.js").bufferedReader().use { it.readText() },
                    assets.open("orbital-engine.js").bufferedReader().use { it.readText() })
                orbit = engine
                tracker = RigTracker(r, down, up, engine::rangeRateKmS, engine::look, step, pttOn = { pttHeld },
                    modes = modes, uplinkTone = tone, uplinkRig = other ?: r)
                trackingUplink = up != null && other == null
                trackStep(mine, token, requireNotNull(tracker), plan)
            }
        }
    }

    private fun trackStep(mine: Any, token: Int, current: RigTracker, plan: SatellitePlan) {
        if (token != generation || session !== mine || ending === mine) return
        attempt<Unit>({
            val who = current.failedUplink?.let { (if (it) second else main).name + ": " } ?: ""
            endTracking(mine, token, getString(R.string.rig_tracking_failed, who + errorText(it)))
        }) {
            val now = System.currentTimeMillis()
            if (now >= plan.pass.los.time) {
                endTracking(mine, token, getString(R.string.rig_pass_over))
                return
            }
            // Before AOS the satellite is below the horizon: wait instead of failing, then enable split once.
            if (now < plan.pass.aos.time) {
                val text = getString(R.string.rig_tracking_waiting, (plan.pass.aos.time - now + 999) / 1000)
                runOnUiThread { if (!isDestroyed && session === mine) satStatus.text = text }
                worker.schedule({ trackStep(mine, token, current, plan) }, 1000, TimeUnit.MILLISECONDS)
                return
            }
            val step = if (current.started) current.step() else current.start()
            val sent = listOfNotNull("RX".takeIf { step.sentDownlink }, "TX".takeIf { step.sentUplink }).joinToString("+").ifEmpty { "-" }
            val position = step.look
            val model = rig?.model ?: RigModel.FT817
            val line = if (step.uplinkHz == null)
                getString(R.string.rig_tracking_rx, mhzText(step.downlinkHz), position.azimuth, position.elevation)
            else getString(R.string.rig_tracking_rx_tx, mhzText(step.downlinkHz), mhzText(step.uplinkHz), position.azimuth, position.elevation)
            val manual = current.setByHand.joinToString(", ") { item ->
                (if (item.vfo == model.satDownlinkVfo) "RX " else "TX ") + (item.mode?.name ?: getString(R.string.rig_tone_value, toneText(item.tone ?: 0)))
            }
            val note = if (manual.isEmpty()) "" else "\n" + getString(R.string.rig_tracking_by_hand, manual)
            val text = line + "\n" + getString(R.string.rig_tracking_sent, sent) + note
            runOnUiThread { if (!isDestroyed && session === mine) satStatus.text = text }
            rig?.let { readMeters(it, false) }
            if (token == generation && session === mine) worker.schedule({ trackStep(mine, token, current, plan) }, 1000, TimeUnit.MILLISECONDS)
        }
    }

    private fun stopTracking() {
        val mine = session ?: return
        val token = generation
        worker.execute { endTracking(mine, token, getString(R.string.rig_tracking_stopped)) }
    }

    /** Worker thread: ends one tracking session, switching split off and restoring mode and tone once the radio does not transmit. */
    private fun endTracking(mine: Any, token: Int, message: String, tries: Int = END_TRIES) {
        if (session !== mine || (ending === mine && tries == END_TRIES)) return
        ending = mine
        var text = message
        val stopped = attempt({ text += " " + getString(R.string.rig_tracking_stop_failed, errorText(it)); true }) { tracker?.stop() != false }
        if (!stopped && tries > 0) {
            if (tries == END_TRIES) runOnUiThread { if (!isDestroyed && session === mine) satStatus.setText(R.string.rig_tracking_end_wait) }
            worker.schedule({ endTracking(mine, token, message, tries - 1) }, 500, TimeUnit.MILLISECONDS)
            return
        }
        if (!stopped) text += " " + getString(R.string.rig_tracking_end_tx)
        session = null
        ending = null
        disposeOrbit()
        runOnUiThread {
            if (!isDestroyed && token == generation) {
                satStatus.text = text
                updateControls()
            }
        }
    }

    private fun disposeOrbit() {
        tracker = null
        trackingUplink = false
        orbit?.close()
        orbit = null
    }

    // SSTV

    private fun chooseImage(camera: Boolean = false) {
        if (!idle || !foreground) return
        try {
            ProfileStore.requireCallsign(this)
        } catch (error: IllegalArgumentException) {
            sstvStatus.text = errorText(error)
            return
        }
        if (rig == null) { sstvStatus.setText(R.string.rig_connect_first); return }
        if (wireless) { sstvStatus.setText(R.string.rig_bt_no_tx); return }
        pickingImage = true
        try {
            if (camera) pickingImage = SstvCamera.open(this, TAKE_PICTURE)
            else startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "image/*"
            }, PICK_IMAGE)
        } catch (error: ActivityNotFoundException) {
            pickingImage = false
            sstvStatus.text = getString(R.string.sstv_error, errorText(error))
        } catch (error: IOException) {
            pickingImage = false
            sstvStatus.text = getString(R.string.sstv_error, errorText(error))
        }
    }

    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == SAVE_ACARS_WAV) {
            pickingImage = false
            val target = data?.data
            if (resultCode != RESULT_OK || target == null) acarsStatus.setText(R.string.sstv_cancelled)
            else saveAcarsWav(target)
            return
        }
        if (requestCode == SAVE_PICTURE) {
            pickingImage = false
            saveReceived(data?.data.takeIf { resultCode == RESULT_OK })
            return
        }
        if (requestCode != PICK_IMAGE && requestCode != TAKE_PICTURE) return
        pickingImage = false
        val uri = data?.data
        if (resultCode != RESULT_OK || requestCode == PICK_IMAGE && uri == null) { sstvStatus.setText(R.string.sstv_cancelled); return }
        val call = try { ProfileStore.requireCallsign(this) } catch (error: IllegalArgumentException) {
            sstvStatus.text = errorText(error); return
        }
        val mode = transmitModes[sstvModeSpinner.selectedItemPosition.coerceIn(0, transmitModes.lastIndex)]
        val text = caption.caption
        audioWorker.execute {
            val message = try {
                val bytes = if (requestCode == PICK_IMAGE) contentResolver.readDocument(requireNotNull(uri), 20 shl 20) else SstvCamera.take(this)
                val frame = SstvFrame.load(bytes, call, mode, text)
                val pixels = IntArray(mode.width * mode.height)
                frame.getPixels(pixels, 0, mode.width, 0, 0, mode.width, mode.height)
                runOnUiThread { if (!isDestroyed && foreground) { picture.setImageBitmap(frame); confirmTransmit(call, mode, pixels) } }
                null
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: SecurityException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalArgumentException) {
                getString(R.string.sstv_error, errorText(error))
            }
            if (message != null) runOnUiThread { if (!isDestroyed) sstvStatus.text = message }
        }
    }

    private fun confirmTransmit(call: String, mode: SstvMode, pixels: IntArray) {
        val model = rig?.model?.label ?: ""
        AlertDialog.Builder(this).setTitle(R.string.cat_transmit_title)
            .setMessage(getString(R.string.rig_transmit_message, call, mode.name, Sstv.durationSeconds(mode).toInt(), model))
            .setNegativeButton(R.string.action_cancel) { _, _ -> sstvStatus.setText(R.string.sstv_cancelled) }
            .setPositiveButton(R.string.action_transmit) { _, _ -> startTransmit(call, mode, pixels) }.show()
    }

    /** Runs on [txWorker] so the command worker stays free; PTT is always released in the finally blocks. */
    private fun startTransmit(call: String, mode: SstvMode, pixels: IntArray) {
        if (!idle || !foreground) return
        val r = rig ?: run { sstvStatus.setText(R.string.rig_connect_first); return }
        if (wireless) { sstvStatus.setText(R.string.rig_bt_no_tx); return }
        val token = generation
        txCancel = false
        txActive = true
        updateControls()
        sstvStatus.setText(R.string.cat_sstv_sending)
        txFuture = txWorker.submit {
            val message = try {
                attempt({ getString(R.string.sstv_error, errorText(it)) }) {
                    val keep = { !txCancel && foreground && token == generation }
                    val seconds: Double
                    val stream = audioStream(r)
                    if (stream != null) {
                        val audio = Sstv.encode(pixels, KenwoodTs480Subset.TX_RATE, mode)
                        stream.transmitAudio(audio, keep)
                        seconds = audio.size.toDouble() / KenwoodTs480Subset.TX_RATE
                    } else {
                        val audio = Sstv.encode(pixels, LiveAudio.SAMPLE_RATE, mode)
                        playWithPtt(r, audio, keep)
                        seconds = audio.size.toDouble() / LiveAudio.SAMPLE_RATE
                    }
                    if (txCancel) getString(R.string.sstv_cancelled)
                    else getString(R.string.rig_sstv_sent, call, seconds, mode.name)
                }
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            }
            runOnUiThread {
                if (!isDestroyed) {
                    sstvStatus.text = message
                    if (token == generation) { txActive = false; updateControls() }
                }
            }
        }
    }

    /** Keys PTT, plays [audio] through the phone (or a USB audio interface) and always releases PTT. */
    private fun playWithPtt(r: Rig, audio: ShortArray, keep: () -> Boolean) {
        val rate = LiveAudio.SAMPLE_RATE
        requireUi(audio.isNotEmpty() && audio.size * 1000L / rate <= MAX_TX_MS) { UiText(R.string.err_audio_length, MAX_TX_MS / 1000, 120) }
        val sink = AudioTrackSink(rate, applicationContext)
        var failure: Throwable? = null
        var cleanupFailure: Exception? = null
        try {
            checkUi(sink.requestFocus()) { UiText(R.string.err_audio_focus) }
            pttHeld = true
            prepareTransmit(r)
            r.ptt(true)
            sink.start()
            val begin = System.nanoTime() / 1_000_000
            val limit = begin + audio.size * 1000L / rate + 5_000
            var progressAt = begin
            var lastPlayed = -1L
            var offset = 0
            val chunk = maxOf(1, rate / 10)
            while (offset < audio.size || sink.playedFrames() < audio.size) {
                checkUi(keep()) { UiText(R.string.err_tx_cancelled) }
                checkUi(!sink.focusLost()) { UiText(R.string.err_audio_focus_lost) }
                var moved = false
                if (offset < audio.size) {
                    val written = sink.write(audio, offset, minOf(chunk, audio.size - offset))
                    if (written < 0) throw LocalizedIOException(UiText(R.string.err_audio_out_failed, written))
                    offset += written
                    moved = written > 0
                }
                val played = sink.playedFrames()
                if (played != lastPlayed) { lastPlayed = played; moved = true }
                val now = System.nanoTime() / 1_000_000
                if (moved) progressAt = now else checkUi(now - progressAt < STALL_MS) { UiText(R.string.err_audio_stall) }
                checkUi(now <= limit) { UiText(R.string.err_audio_stall) }
                if (!moved || offset >= audio.size) Thread.sleep(if (offset < audio.size) 20 else 50)
            }
        } catch (error: Throwable) {
            failure = error
            throw error
        } finally {
            try { sink.stop() } catch (_: RuntimeException) { }
            try {
                if (pttHeld) releasePtt(r)
            } catch (cleanup: Exception) {
                if (failure == null) cleanupFailure = cleanup else failure.addSuppressed(cleanup)
            } finally {
                try { sink.abandonFocus() } finally { sink.close() }
            }
        }
        cleanupFailure?.let { throw it }
    }

    /** The received picture is kept apart from the view, which also shows the picture about to be sent. */
    private fun showReceived(decoded: Bitmap) {
        received = decoded
        picture.setImageBitmap(decoded)
        savePicture.visibility = android.view.View.VISIBLE
    }
    private fun chooseReceivedTarget() {
        if (!idle || !foreground) return
        pickingImage = true
        try {
            startActivityForResult(ReceivedPicture.document("bricohams-sstv.png"), SAVE_PICTURE)
        } catch (error: android.content.ActivityNotFoundException) {
            pickingImage = false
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
        if (!idle || !foreground || acarsActive) return
        val trusdx = audioStream(rig)
        var recording: LiveAudio? = null
        if (trusdx == null) {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pendingAudio = { startReceive() }
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), AUDIO_PERMISSION)
                return
            }
            recording = LiveAudio(LiveAudio.SSTV_SECONDS) { MicrophoneSource(applicationContext) }
            capture = recording
        }
        val token = generation
        rxStop = false
        rxActive = true
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        updateControls()
        sstvStatus.text = getString(R.string.rig_receiving, LiveAudio.SSTV_SECONDS)
        recording?.watchPicture { received ->
            val decoded = Bitmap.createBitmap(received.pixels, received.width, received.height, Bitmap.Config.ARGB_8888)
            runOnUiThread {
                if (!isDestroyed && capture === recording) {
                    showReceived(decoded)
                    sstvStatus.text = getString(R.string.sstv_progress, received.mode.name, received.decodedRows, received.height)
                }
            }
        }
        rxFuture = audioWorker.submit {
            val message = try {
                attempt({
                    if (it is CancellationException) getString(R.string.live_cancelled) else getString(R.string.sstv_error, errorText(it))
                }) {
                    val audio = if (trusdx != null) trusdx.receiveAudio(LiveAudio.SSTV_SECONDS) { !rxStop && foreground && token == generation }
                        else requireNotNull(recording).record()
                    val result = Sstv.decode(audio)
                    val decoded = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
                    runOnUiThread { if (!isDestroyed) showReceived(decoded) }
                    val warning = result.warning.resolve(this@RigActivity)
                    if (result.complete) getString(R.string.sstv_complete, result.startSeconds, warning)
                    else getString(R.string.sstv_partial, result.decodedRows, result.height, result.startSeconds, warning)
                }
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            }
            runOnUiThread {
                if (capture === recording) capture = null
                if (!isDestroyed) {
                    window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    sstvStatus.text = message
                    if (token == generation) { rxActive = false; updateControls() }
                }
            }
        }
    }

    @Deprecated("Platform callback")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == TAKE_PICTURE) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) chooseImage(camera = true)
            else sstvStatus.setText(R.string.gap_sstv_camera_denied)
            return
        }
        if (requestCode == BLUETOOTH_PERMISSION) {
            val action = pendingBluetooth
            pendingBluetooth = null
            if (!BluetoothRadio.allowed(this)) requestedBy.say(R.string.rotor_permission_denied) else action?.invoke()
            return
        }
        if (requestCode != AUDIO_PERMISSION) return
        val action = pendingAudio
        pendingAudio = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            sstvStatus.setText(R.string.live_permission_ready)
            if (action != null && foreground) action()
        } else sstvStatus.setText(R.string.live_permission_denied)
    }

    override fun onStart() {
        super.onStart()
        foreground = true
        mainHandler.removeCallbacks(pickerTimeout)
        // Unplugged behind the picker, when nobody was listening.
        for (device in listOfNotNull(main.usb, second.usb)) if (manager.deviceList.values.none { it.deviceName == device.deviceName }) detached(device)
        registerUsbReceiver(detachReceiver, UsbManager.ACTION_USB_DEVICE_DETACHED)
        registerUsbReceiver(attachReceiver, UsbManager.ACTION_USB_DEVICE_ATTACHED)
        registerUsbReceiver(permissionReceiver, USB_PERMISSION)
        consumePermission()
        if (!profileDeviceTried) useProfileDevice()
        mainHandler.removeCallbacks(digitalTick)
        mainHandler.post(digitalTick)
    }

    private fun registerUsbReceiver(receiver: BroadcastReceiver, action: String) {
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(receiver, IntentFilter(action), RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(receiver, IntentFilter(action))
        }
    }

    override fun onStop() {
        foreground = false
        mainHandler.removeCallbacks(digitalTick)
        unregisterReceiver(permissionReceiver)
        unregisterReceiver(detachReceiver)
        unregisterReceiver(attachReceiver)
        // The system document picker stops this screen; nothing is keyed or tracked at that point, so keep the link open.
        if (!pickingImage) suspendConnection(getString(R.string.rig_suspended))
        else mainHandler.postDelayed(pickerTimeout, PICKER_TIMEOUT_MS)
        super.onStop()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        speech?.stop()
        speech?.shutdown()
        speech = null
        // Destroyed while the image picker kept the link open: release it before the worker stops.
        dialing?.cancel()
        if (transport != null || uplinkTransport != null) worker.execute { try { closeRadio() } catch (_: IOException) { } finally { closeUplink() } }
        worker.shutdown()
        txWorker.shutdown()
        audioWorker.shutdownNow()
        super.onDestroy()
    }
}
