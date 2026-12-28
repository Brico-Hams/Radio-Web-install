package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.database.sqlite.SQLiteException
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.IOException
import java.nio.ByteBuffer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.concurrent.thread

class MainActivity : LocalizedActivity() {
    private lateinit var store: RadioStore
    private lateinit var content: LinearLayout
    private lateinit var status: TextView
    private val navigation = linkedMapOf<String, Button>()
    private var tab = TAB_HOME
    private var sessionId: String? = null
    private var editingId: String? = null
    private var contactSearch = ""
    private var logbookId = Logbook.GENERAL
    private var lastFrequency = ""
    private var lastMode = "FM"
    private var adifImportBusy = false
    private var exportKind: String? = null
    private var audioTone: Int? = null
    private var audioSpeed: Int? = null
    private var audioResult: String? = null
    private var fix: Fix? = null
    private var fixElapsedNanos: Long = 0
    private var listening = false
    private val hunts by lazy { HuntStore(this) }
    private var huntId: String? = null
    private var huntLocation: PhoneLocation? = null
    private var huntLat: EditText? = null
    private var huntLon: EditText? = null
    private var huntReference: Spinner? = null
    private var huntExportKind: String? = null
    private var compass: PointingSensor? = null
    private var compassAzimuth: Double? = null
    private var compassText: String? = null
    private var started = false
    private val foxTimers by lazy { FoxTimerStore(this) }
    private var foxTimer: FoxTimer? = null
    private var foxLive: TextView? = null
    private var foxStop: Button? = null
    private var foxField: EditText? = null
    private var foxNotes: EditText? = null
    /** Number the timer last wrote in the fox field: a number typed by hand is never overwritten. */
    private var foxFilled = ""
    private var foxWarned: Long? = null
    private val ardfRadio = lazy { ArdfRadio(this) { message(it) } }
    private val signal = SignalHistory()
    private var signalModel: RigModel? = null
    private var signalText: TextView? = null
    private var signalButton: Button? = null
    private var deviceStats: String? = null
    /** Hunt whose walked route is being recorded; kept across a rotation, paused while the screen is hidden. */
    private var trackHunt: String? = null
    private val trackListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (!location.hasAccuracy() || location.accuracy > 50f || location.isFromMockProvider) return
            val hunt = trackHunt ?: return
            try {
                HuntTrack(this@MainActivity, hunt).add(TrackPoint(location.latitude, location.longitude, Instant.ofEpochMilli(location.time)))
            } catch (error: IOException) {
                stopTrack()
                message(getString(R.string.export_write_error, errorText(error)))
            }
        }
        override fun onProviderEnabled(provider: String) = Unit
        override fun onProviderDisabled(provider: String) = Unit
        @Deprecated("Platform callback")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }
    private val handler = Handler(Looper.getMainLooper())
    private val foxTick = object : Runnable {
        override fun run() {
            handler.removeCallbacks(this)
            showFoxTurn(System.currentTimeMillis())
            if (started && tab == TAB_ARDF && foxTimer != null) handler.postDelayed(this, 250)
        }
    }
    private val timeout = Runnable {
        stopLocation()
        message(getString(R.string.gps_timeout))
    }
    private val locationManager by lazy { getSystemService(LOCATION_SERVICE) as LocationManager }
    private val locationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            val age = SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos
            if (!location.hasAccuracy() || age < 0 || age > 30_000_000_000L || location.isFromMockProvider) return
            userAction {
                fix = Fix(location.latitude, location.longitude, location.accuracy.toDouble(),
                    Instant.ofEpochMilli(location.time)).validated()
                fixElapsedNanos = location.elapsedRealtimeNanos
                stopLocation()
                message(getString(R.string.gps_fix, location.accuracy.toInt()))
            }
        }
        override fun onProviderEnabled(provider: String) = Unit
        override fun onProviderDisabled(provider: String) {
            stopLocation()
            message(getString(R.string.gps_disabled))
        }
        @Deprecated("Platform callback")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = RadioStore(this)
        tab = savedInstanceState?.getString("tab")?.takeIf { it in TABS } ?: TAB_HOME
        sessionId = savedInstanceState?.getString("session")
        editingId = savedInstanceState?.getString("editing")
        contactSearch = savedInstanceState?.getString("contactSearch") ?: ""
        logbookId = savedInstanceState?.getString("logbook") ?: Logbook.GENERAL
        lastFrequency = savedInstanceState?.getString("lastFrequency") ?: ""
        lastMode = savedInstanceState?.getString("lastMode") ?: "FM"
        exportKind = savedInstanceState?.getString("export")
        huntId = savedInstanceState?.getString("hunt")
        trackHunt = savedInstanceState?.getString("track")
        audioTone = savedInstanceState?.getInt("tone")?.takeIf { it > 0 }
        audioSpeed = savedInstanceState?.getInt("speed")?.takeIf { it > 0 }
        audioResult = savedInstanceState?.getString("audioResult")
        deviceStats = savedInstanceState?.getString("deviceStats")
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(12))
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(bars.left + dp(16), bars.top + dp(12), bars.right + dp(16), bars.bottom + dp(12))
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(insets.systemWindowInsetLeft + dp(16), insets.systemWindowInsetTop + dp(12),
                        insets.systemWindowInsetRight + dp(16), insets.systemWindowInsetBottom + dp(12))
                }
                insets
            }
        }
        val header = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        header.addView(ImageView(this).apply {
            setImageResource(org.bricohams.radio.R.drawable.bricohams_logo)
            adjustViewBounds = true
            contentDescription = "Bricohams"
            Brand.logoPlate(this)
        }, LinearLayout.LayoutParams(dp(156), dp(66)))
        header.addView(Brand.heading(this, "RadiCodex by BricoHams"))
        header.addView(Brand.text(this, 13f, Brand.Palette(this).muted).apply {
            setText(R.string.language_label); labelFor = R.id.app_language
        })
        header.addView(Spinner(this).apply {
            id = R.id.app_language
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf(getString(R.string.language_system), "Español", "English (US)", "Français", "Deutsch"))
            setSelection(AppLanguage.tags.indexOf(AppLanguage.selected(this@MainActivity)).coerceAtLeast(0))
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    val tag = AppLanguage.tags[position]
                    if (tag != AppLanguage.selected(this@MainActivity)) userAction {
                        AppLanguage.save(this@MainActivity, tag)
                        recreate()
                    }
                }
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
            }
        })
        header.addView(Brand.text(this, 13f, Brand.Palette(this).muted).apply {
            setText(R.string.theme_label); labelFor = R.id.app_theme
        })
        header.addView(Spinner(this).apply {
            id = R.id.app_theme
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf(getString(R.string.theme_system), getString(R.string.theme_light), getString(R.string.theme_dark)))
            setSelection(AppTheme.tags.indexOf(AppTheme.selected(this@MainActivity)).coerceAtLeast(0))
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    val mode = AppTheme.tags[position]
                    if (mode != AppTheme.selected(this@MainActivity)) {
                        AppTheme.save(this@MainActivity, mode)
                        recreate()
                    }
                }
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
            }
        })
        val nav = LinearLayout(this)
        for ((name, label) in NAV) {
            nav.addView(Brand.button(this, getString(label)) {
                if (name == NAV_SATELLITES) {
                    startActivity(Intent(this, SatelliteActivity::class.java))
                } else if (name != tab) {
                    stopLocation()
                    stopTrack()
                    if (ardfRadio.isInitialized()) ardfRadio.value.stop()
                    fix = null
                    tab = name
                    render()
                }
            }.also {
                if (name == NAV_SATELLITES) it.contentDescription = getString(R.string.home_open_satellites)
                navigation[name] = it
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                setMargins(dp(2), dp(8), dp(2), 0)
            })
        }
        // Tabs share the width (fit at 360 dp); on narrower screens the bar still scrolls and shows a fading edge instead of cutting a label.
        val navScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            isFillViewport = true
            isHorizontalFadingEdgeEnabled = true
            setFadingEdgeLength(dp(24))
            addView(nav, ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        status = Brand.text(this, 14f, Brand.Palette(this).accent).apply {
            setPadding(0, dp(10), 0, dp(14))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(header)
            addView(status)
            addView(content)
        })
        layout.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        layout.addView(navScroll)
        setContentView(layout)
        render()
        if (savedInstanceState == null && !ProfileStore.isConfigured(this)) startActivity(Intent(this, ProfileActivity::class.java))
        VersionTracker.check(VersionTracker.store(this), VersionTracker.running(this), VersionTracker.upgradedInPlace(this))
            ?.let { ReleaseNotices.showWhatsNew(this, it) }
        if (savedInstanceState == null) OtaAutoCheck.run(this) { message(getString(R.string.ota_available_banner, it.versionName)) }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    // Five tabs share the width at 14 sp so none is cut at 360 dp; the selected cue is fill + bold (no check mark, it would not fit).
    private fun compactNavButton(button: View) {
        (button as? Button)?.apply {
            textSize = NAV_LABEL_SP
            minWidth = 0; minimumWidth = 0
            minHeight = dp(BrandUi.MIN_TARGET_DP); minimumHeight = minHeight
            setPadding(dp(2), dp(10), dp(2), dp(10))
            gravity = Gravity.CENTER
            setCompoundDrawablesRelative(null, null, null, null)
        }
    }

    private fun text(value: String) = Brand.text(this).apply {
        text = value; setPadding(0, dp(8), 0, dp(8))
        content.addView(this)
    }
    private fun text(value: Int) = text(getString(value))
    private fun button(value: String, action: () -> Unit) =
        Brand.button(this, value) { userAction(action) }.also(content::addView)
    private fun button(value: Int, action: () -> Unit) = button(getString(value), action)
    private fun input(label: Int, identifier: Int, initial: String = "", numeric: Boolean = false) =
        input(getString(label), identifier, initial, numeric)
    private fun input(label: String, identifier: Int, initial: String = "", numeric: Boolean = false): EditText {
        val caption = text(label)
        return EditText(this).apply {
            id = identifier
            hint = label
            setText(initial)
            if (numeric) inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            content.addView(this)
            caption.labelFor = identifier
        }
    }
    private fun message(value: String) { status.text = value }
    private fun userAction(action: () -> Unit) {
        try {
            action()
        } catch (error: IllegalArgumentException) {
            message(errorText(error, R.string.main_invalid_data))
        } catch (error: DateTimeParseException) {
            message(getString(R.string.main_invalid_utc, error.parsedString))
        } catch (error: SQLiteException) {
            message(getString(R.string.main_database_error, errorText(error)))
        } catch (error: IllegalStateException) {
            message(errorText(error, R.string.main_invalid_state))
        } catch (error: SecurityException) {
            message(getString(R.string.main_permission_denied, errorText(error)))
        }
    }
    private fun render() {
        content.removeAllViews()
        val colors = Brand.Palette(this)
        navigation.forEach { (name, button) ->
            // Only the open tab is selected: orange fill, check mark and bold label; Inicio is not kept selected on other tabs.
            val active = name == tab
            button.isSelected = active
            BrandUi.styleButton(button, if (active) BrandUi.ButtonKind.SELECTED else BrandUi.ButtonKind.SECONDARY)
            compactNavButton(button)
        }
        val cards = tab == TAB_HOME
        content.background = if (cards) null else Brand.rounded(this, colors.surface, 20)
        val padding = if (cards) 0 else dp(16)
        content.setPadding(padding, padding, padding, padding)
        if (tab != TAB_HOME) content.addView(BrandUi.sectionHeader(this, getString(TABS[tab] ?: R.string.tab_home), getString(when (tab) {
            TAB_LOGBOOK -> R.string.home_group_logbook_help
            TAB_ARDF -> R.string.home_ardf_note
            else -> R.string.home_group_digital_help
        }), large = true))
        message(getString(R.string.main_beta_banner))
        userAction {
            when (tab) {
                TAB_LOGBOOK -> logbook()
                TAB_ARDF -> { foxTimerPanel(); ardf(); signalPanel(); triangulation(); deviceStatsPanel() }
                TAB_MORSE -> morse()
                else -> home()
            }
        }
    }
    private data class ToolInfo(val icon: Int, val title: Int, val desc: Int, val help: Int, val page: String)

    private fun info(tool: Tool) = when (tool) {
        Tool.RIG_CAT -> ToolInfo(R.drawable.ic_radio, R.string.tool_rig_cat_title, R.string.tool_rig_cat_desc, R.string.tool_rig_cat_help, "ayuda-android")
        Tool.UVK5_CAT -> ToolInfo(R.drawable.ic_usb, R.string.tool_uvk5_cat_title, R.string.tool_uvk5_cat_desc, R.string.tool_uvk5_cat_help, "ayuda-quansheng")
        Tool.RT950 -> ToolInfo(R.drawable.ic_radio, R.string.tool_rt950_title, R.string.tool_rt950_desc, R.string.tool_rt950_help, "ayuda-android")
        Tool.RTS10 -> ToolInfo(R.drawable.ic_radio, R.string.tool_rts10_title, R.string.tool_rts10_desc, R.string.tool_rts10_help, "ayuda-android")
        Tool.APRS_CHAT -> ToolInfo(R.drawable.ic_digital, R.string.tool_aprs_title, R.string.tool_aprs_desc, R.string.tool_aprs_help, "ayuda-android")
        Tool.DIAGNOSTICS -> ToolInfo(R.drawable.ic_tools, R.string.tool_diag_title, R.string.tool_diag_desc, R.string.tool_diag_help, "ayuda-android")
        Tool.GD77 -> ToolInfo(R.drawable.ic_radio, R.string.tool_gd77_title, R.string.tool_gd77_desc, R.string.tool_gd77_help, "ayuda-opengd77")
        Tool.CHANNELS -> ToolInfo(R.drawable.ic_channels, R.string.tool_channels_title, R.string.tool_channels_desc, R.string.tool_channels_help, "ayuda-quansheng")
        Tool.DM32 -> ToolInfo(R.drawable.ic_channels, R.string.tool_dm32_title, R.string.tool_dm32_desc, R.string.tool_dm32_help, "ayuda-dm32uv")
        Tool.TEMPLATES -> ToolInfo(R.drawable.ic_channels, R.string.tool_templates_title, R.string.tool_templates_desc, R.string.tool_templates_help, "ayuda-android")
        Tool.SSTV -> ToolInfo(R.drawable.ic_digital, R.string.tool_sstv_title, R.string.tool_sstv_desc, R.string.tool_sstv_help, "ayuda-android")
        Tool.LIVE_AUDIO -> ToolInfo(R.drawable.ic_mic, R.string.tool_live_title, R.string.tool_live_desc, R.string.tool_live_help, "ayuda-android")
        Tool.ROTOR -> ToolInfo(R.drawable.ic_satellite, R.string.tool_rotor_title, R.string.tool_rotor_desc, R.string.tool_rotor_help, "ayuda-android")
        Tool.RADIO_TOOLS -> ToolInfo(R.drawable.ic_tools, R.string.tool_radio_tools_title, R.string.tool_radio_tools_desc, R.string.tool_radio_tools_help, "ayuda-android")
        Tool.ANTENNA -> ToolInfo(R.drawable.ic_antenna, R.string.tool_antenna_title, R.string.tool_antenna_desc, R.string.tool_antenna_help, "ayuda-android")
        Tool.FERRITE_LINK -> ToolInfo(R.drawable.ic_radio, R.string.tool_ferrite_link_title, R.string.tool_ferrite_link_desc, R.string.tool_ferrite_link_help, "ayuda-android")
        Tool.FERRITE_SAT -> ToolInfo(R.drawable.ic_satellite, R.string.tool_ferrite_sat_title, R.string.tool_ferrite_sat_desc, R.string.tool_ferrite_sat_help, "ayuda-android")
        Tool.FERRITE_PACKAGES -> ToolInfo(R.drawable.ic_tools, R.string.tool_ferrite_packages_title, R.string.tool_ferrite_packages_desc, R.string.tool_ferrite_packages_help, "ayuda-android")
        Tool.FOX_HUNT -> ToolInfo(R.drawable.ic_antenna, R.string.tool_fox_hunt_title, R.string.tool_fox_hunt_desc, R.string.tool_fox_hunt_help, "ayuda-android")
        Tool.REMOTE_V2 -> ToolInfo(R.drawable.ic_radio, R.string.tool_remote_v2_title, R.string.tool_remote_v2_desc, R.string.tool_remote_v2_help, "ayuda-android")
    }

    private fun home() {
        val colors = Brand.Palette(this)
        val profile = ProfileStore.load(this)
        val radio = profile.radio
        content.addView(BrandUi.sectionHeader(this, getString(R.string.home_workspace), getString(R.string.screen_help_main), large = true))
        BrandUi.firstRunTip(this, "screen_main", getString(R.string.screen_help_main))?.let { content.addView(it) }

        // Profile header card.
        val header = BrandUi.card(this, getString(R.string.profile_title), getString(R.string.home_card_help)).apply {
            tag = "home_profile"
            id = R.id.home_profile_card
        }
        content.addView(header)
        if (radio == null) {
            header.addView(BrandUi.statusChip(this, BrandUi.Status.WARN, getString(R.string.home_profile_status_none)))
            header.addView(Brand.text(this, 14f, colors.muted).apply {
                text = getString(R.string.home_profile_empty_body); setPadding(0, dp(8), 0, dp(8))
            })
            header.addView(BrandUi.primaryButton(this, getString(R.string.home_profile_setup)) {
                startActivity(Intent(this, ProfileActivity::class.java))
            })
        } else {
            header.addView(Brand.text(this, 20f, bold = true).apply { text = radio.label(this@MainActivity); setPadding(0, 0, 0, dp(4)) })
            if (profile.callsign.isNotEmpty()) header.addView(Brand.text(this, 15f).apply {
                text = getString(R.string.home_profile_callsign, profile.callsign)
            })
            if (profile.locator.isNotEmpty()) header.addView(Brand.text(this, 15f).apply {
                text = getString(R.string.home_profile_locator, profile.locator)
            })
            val chip = if (ProfileStore.usbDevice(this) != null) BrandUi.statusChip(this, BrandUi.Status.OK, getString(R.string.home_profile_status_ok))
                else BrandUi.statusChip(this, BrandUi.Status.IDLE, getString(R.string.home_profile_status_untested))
            header.addView(chip.apply { (layoutParams as LinearLayout.LayoutParams).topMargin = dp(8) })
            header.addView(Brand.text(this, 14f, colors.muted).apply { text = getString(R.string.home_profile_help); setPadding(0, dp(8), 0, dp(8)) })
            header.addView(BrandUi.primaryButton(this, getString(R.string.profile_edit)) {
                startActivity(Intent(this, ProfileActivity::class.java))
            })
        }

        fun section(title: Int, help: Int, build: () -> Unit) {
            val parent = content
            val card = BrandUi.card(this, getString(title), getString(help))
            parent.addView(card)
            content = card
            try { build() } finally { content = parent }
        }
        section(R.string.home_next_pass_title, R.string.home_group_satellites_help) { nextPass() }
        section(R.string.remote_title, R.string.tool_remote_help) {
            content.addView(BrandUi.primaryButton(this, getString(R.string.remote_connect)) {
                startActivity(Intent(this, RemoteShackActivity::class.java))
            })
        }
        section(R.string.anon_diag_title, R.string.anon_diag_disabled) {
            content.addView(BrandUi.primaryButton(this, getString(R.string.anon_diag_inspect)) {
                startActivity(Intent(this, AnonymousDiagnosticsActivity::class.java))
            })
        }

        fun tools(tool: Tool): View {
            val data = info(tool)
            return BrandUi.tile(this, "tool_" + tool.name, data.icon, getString(data.title), getString(data.desc), getString(data.help), data.page) {
                startActivity(Intent(this, tool.activity))
            }
        }
        fun group(title: Int, help: Int, vararg entries: Any) {
            val card = BrandUi.card(this, getString(title), getString(help))
            for (entry in entries) when (entry) {
                is Tool -> if (radio.allows(entry)) card.addView(tools(entry))
                is View -> card.addView(entry)
            }
            content.addView(card)
        }
        fun fixed(tag: String, icon: Int, title: Int, desc: Int, help: Int, page: String, open: () -> Unit) =
            BrandUi.tile(this, tag, icon, getString(title), getString(desc), getString(help), page, open)

        group(R.string.home_group_station, R.string.home_group_station_help, Tool.RADIO_TOOLS, Tool.ANTENNA, Tool.REMOTE_V2,
            fixed("tool_remote_shack", R.drawable.ic_radio, R.string.tool_remote_title, R.string.tool_remote_desc,
                R.string.tool_remote_help, "ayuda-android") { startActivity(Intent(this, RemoteShackActivity::class.java)) })
        group(R.string.home_group_radio, R.string.home_group_radio_help,
            Tool.RIG_CAT, Tool.UVK5_CAT, Tool.RT950, Tool.RTS10, Tool.GD77, Tool.FERRITE_LINK, Tool.FERRITE_PACKAGES, Tool.FOX_HUNT)
        group(R.string.home_group_satellites, R.string.home_group_satellites_help,
            fixed("tool_satellites", R.drawable.ic_satellite, R.string.tool_satellites_title, R.string.tool_satellites_desc,
                R.string.tool_satellites_help, "ayuda-iniciacion-satelite") { startActivity(Intent(this, SatelliteActivity::class.java)) },
            Tool.ROTOR, Tool.FERRITE_SAT)
        group(R.string.home_group_digital, R.string.home_group_digital_help,
            fixed("tool_ftx", R.drawable.ic_digital, R.string.tool_ftx_title, R.string.tool_ftx_desc, R.string.tool_ftx_help, "ayuda-ftx1") {
                startActivity(Intent(this, FtxActivity::class.java))
            }, Tool.APRS_CHAT, Tool.SSTV, Tool.LIVE_AUDIO)
        group(R.string.home_group_channels, R.string.home_group_channels_help, Tool.CHANNELS, Tool.DM32, Tool.TEMPLATES)
        group(R.string.home_group_logbook, R.string.home_group_logbook_help,
            fixed("tool_logbook", R.drawable.ic_book, R.string.tool_logbook_title, R.string.tool_logbook_desc, R.string.tool_logbook_help,
                "ayuda-android") { tab = TAB_LOGBOOK; render() })
        group(R.string.home_group_tools, R.string.home_group_tools_help, Tool.DIAGNOSTICS)

        // Tools this radio cannot use stay discoverable, collapsed, with the reason.
        val unavailable = Tool.values().filter { !radio.allows(it) }
        if (radio != null && unavailable.isNotEmpty()) {
            val radioName = radio.label(this)
            val card = BrandUi.card(this, getString(R.string.home_unavailable_title, radioName, unavailable.size),
                getString(R.string.home_unavailable_help))
            val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; id = R.id.home_unavailable_list; visibility = View.GONE }
            for (tool in unavailable) {
                val data = info(tool)
                val radios = ProfileRadio.values().filter { it.supports(tool) }.map { it.label(this) }
                val shown = if (radios.size > 4) getString(R.string.home_unavailable_more, radios.take(4).joinToString(", ")) else radios.joinToString(", ")
                list.addView(Brand.text(this, 15f, colors.text, true).apply {
                    text = getString(data.title); setPadding(0, dp(10), 0, 0)
                    tag = "unavailable_" + tool.name
                    contentDescription = getString(R.string.home_tool_unavailable, getString(tool.label), radioName)
                })
                list.addView(Brand.text(this, 14f, colors.muted).apply {
                    text = getString(R.string.home_unavailable_reason, getString(data.desc), shown)
                })
            }
            val toggle = BrandUi.secondaryButton(this, getString(R.string.home_unavailable_title, radioName, unavailable.size)) {
                list.visibility = if (list.visibility == View.GONE) View.VISIBLE else View.GONE
            }.apply { id = R.id.home_unavailable_toggle }
            card.addView(toggle)
            card.addView(list)
            content.addView(card)
        }

        section(R.string.home_data, R.string.home_data_help) {
            button(R.string.home_export_json) { export("json") }
            button(R.string.home_import_json) {
                AlertDialog.Builder(this).setTitle(R.string.import_json_title)
                    .setMessage(R.string.import_json_message)
                    .setNegativeButton(R.string.action_cancel, null)
                    .setPositiveButton(R.string.import_json_choose) { _, _ ->
                        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE); type = "application/json"
                        }, 40)
                    }.show()
            }
        }
        section(R.string.home_about, R.string.home_about_help) {
            text(getString(R.string.home_version_line, VersionTracker.running(this).name, VersionTracker.running(this).code))
            text(R.string.home_brand_line)
            text(R.string.home_offline)
            text(R.string.home_features)
            text(R.string.home_ardf_note)
            text(R.string.home_privacy)
            if (OtaConfig.enabled) button(R.string.home_open_updates) { startActivity(Intent(this, OtaActivity::class.java)) }
        }
    }
    private fun nextPass() {
        val observer = getSharedPreferences("satellite-observer", MODE_PRIVATE)
        val hasLocation = !observer.getString("latitude", null).isNullOrBlank() &&
            !observer.getString("longitude", null).isNullOrBlank()
        if (!hasLocation) {
            text(R.string.next_pass_need_location)
            button(R.string.next_pass_set_location) { startActivity(Intent(this, ProfileActivity::class.java)) }
            return
        }
        val pass = NextPassSummary.decode(observer.getString("next-pass", null))
        val now = System.currentTimeMillis()
        if (pass == null || pass.isOver(now)) {
            text(R.string.next_pass_none)
            button(R.string.next_pass_calculate) { startActivity(Intent(this, SatelliteActivity::class.java)) }
            return
        }
        val aos = java.time.format.DateTimeFormatter.ofPattern("HH:mm")
            .withZone(java.time.ZoneId.systemDefault()).format(Instant.ofEpochMilli(pass.aosMs))
        text(getString(R.string.next_pass_name_aos, pass.name, aos))
        text(if (pass.isInProgress(now)) getString(R.string.next_pass_in_progress)
            else getString(R.string.next_pass_aos_in, pass.minutesToAos(now)))
        text(getString(R.string.next_pass_max_elevation, Math.round(pass.maxElevationDeg).toInt()))
        text(getString(R.string.next_pass_computed, pass.minutesSinceComputed(now)))
        Brand.button(this, getString(R.string.next_pass_open), true) {
            startActivity(Intent(this, SatelliteActivity::class.java)
                .putExtra("open-next-norad", pass.norad).putExtra("open-next-aos", pass.aosMs))
        }.also(content::addView)
    }
    override fun onBackPressed() {
        if (tab != TAB_HOME) {
            stopLocation()
            fix = null
            tab = TAB_HOME
            render()
        } else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }
    private fun spinner(identifier: Int, values: List<String>, selected: String) = Spinner(this).apply {
        id = identifier
        adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, values)
        setSelection(values.indexOf(selected).coerceAtLeast(0))
        content.addView(this)
    }
    private fun describe(logbook: Logbook) =
        if (logbook.kind == "GENERAL") logbook.name else "${logbook.name} (${logbook.kind} ${logbook.reference}, ${logbook.stationCall})"
    private fun rstFor(mode: String) = if (mode == "CW" || mode == "RTTY") "599" else "59"
    private fun logbook() {
        val logbooks = store.logbooks()
        val current = logbooks.find { it.id == logbookId } ?: logbooks.first().also { logbookId = it.id; editingId = null }
        val contacts = store.contacts(current.id)
        val editing = editingId?.let { identifier ->
            requireNotNull(contacts.find { it.id == identifier }) { getString(R.string.logbook_missing_contact) }
        }
        text(getString(R.string.logbook_current, describe(current), contacts.size))
        button(getString(R.string.logbook_switch, logbooks.size)) {
            AlertDialog.Builder(this).setTitle(R.string.logbook_books)
                .setItems(logbooks.map(::describe).toTypedArray()) { _, index ->
                    logbookId = logbooks[index].id; editingId = null; contactSearch = ""; render()
                }.show()
        }
        val call = input(R.string.logbook_call, R.id.contact_call, editing?.call ?: "")
        val frequency = input(R.string.logbook_frequency, R.id.contact_frequency, editing?.frequencyMHz ?: lastFrequency, numeric = true)
        val modes = listOf("FM", "SSB", "CW", "AM", "RTTY", "SSTV", "DMR", "DIGITALVOICE")
        val mode = spinner(R.id.contact_mode, modes, editing?.mode ?: lastMode)
        val sent = input(R.string.logbook_sent, R.id.contact_sent, editing?.sent ?: rstFor(lastMode))
        val received = input(R.string.logbook_received, R.id.contact_received, editing?.received ?: rstFor(lastMode))
        // Quick entry: switching mode swaps untouched default reports (59 phone, 599 CW/RTTY); edits keep stored reports.
        if (editing == null) mode.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                for (field in listOf(sent, received)) if (field.text.toString() in setOf("59", "599")) field.setText(rstFor(modes[position]))
            }
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
        }
        val utc = input(R.string.logbook_utc_auto, R.id.contact_utc, editing?.utc?.toString() ?: "")
        val notes = input(R.string.logbook_notes, R.id.contact_notes, editing?.notes ?: "")
        button(if (editing == null) R.string.logbook_save_new else R.string.logbook_save_changes) {
            val utcText = utc.text.toString().trim()
            val updated = Contact(call = call.text.toString().trim().uppercase(Locale.ROOT),
                utc = if (utcText.isEmpty()) Instant.now().truncatedTo(ChronoUnit.SECONDS) else Instant.parse(utcText),
                frequencyMHz = frequency.text.toString().trim(),
                mode = mode.selectedItem.toString(), sent = sent.text.toString().trim(),
                received = received.text.toString().trim(), notes = notes.text.toString(), logbook = current.id)
                .let { if (editing != null) it.copy(id = editing.id) else it }.validated()
            fun commit() {
                store.save(updated, editing != null)
                if (editing == null) { lastFrequency = updated.frequencyMHz; lastMode = updated.mode }
                editingId = null
                render()
                message(getString(R.string.logbook_saved_in, updated.call, current.name, updated.utc.toString()))
            }
            val duplicate = current.duplicateOf(updated, contacts)
            if (duplicate == null) commit()
            else AlertDialog.Builder(this).setTitle(getString(R.string.logbook_duplicate_title, updated.call))
                .setMessage(getString(R.string.logbook_duplicate_message, current.name, duplicate.utc.toString(),
                    Adif.band(duplicate.frequencyMHz) ?: duplicate.frequencyMHz + " MHz", duplicate.mode,
                    if (current.kind == "GENERAL") "" else getString(R.string.logbook_duplicate_rule, current.kind)))
                .setNegativeButton(R.string.logbook_dont_save) { _, _ -> message(getString(R.string.logbook_duplicate_not_saved)) }
                .setPositiveButton(R.string.logbook_save_anyway) { _, _ -> userAction(::commit) }.show()
        }
        if (editing != null) {
            button(R.string.logbook_cancel_edit) { editingId = null; render() }
            button(R.string.logbook_delete) {
                AlertDialog.Builder(this).setTitle(getString(R.string.logbook_delete_title, editing.call))
                    .setMessage(R.string.logbook_delete_message)
                    .setNegativeButton(R.string.action_cancel, null)
                    .setPositiveButton(R.string.action_delete) { _, _ -> userAction {
                        store.deleteContact(editing.id); editingId = null; render(); message(getString(R.string.logbook_deleted))
                    } }.show()
            }.also { BrandUi.styleButton(it, BrandUi.ButtonKind.DANGER) }
        }
        button(R.string.net_open_button) { startActivity(Intent(this, NetControlActivity::class.java)) }
        button(R.string.logbook_export_adif) { export("adif") }
        button(R.string.logbook_import_adif) {
            require(!adifImportBusy) { getString(R.string.adif_busy) }
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"
            }, 41)
        }
        button(getString(R.string.logbook_export_json)) { export("json") }
        text(getString(R.string.logbook_lotw))
        text(getString(R.string.logbook_unsaved))
        val search = input(R.string.logbook_search_label, R.id.contact_search, contactSearch)
        button(getString(R.string.logbook_search)) { contactSearch = search.text.toString().trim(); render() }
        button(getString(R.string.logbook_show_all)) { contactSearch = ""; render() }
        val filtered = contacts.filter {
            contactSearch.isEmpty() || listOf(it.call, it.notes, it.mode, it.frequencyMHz, it.utc.toString())
                .any { value -> value.contains(contactSearch, ignoreCase = true) }
        }
        text(getString(R.string.logbook_matches, filtered.size))
        if (contacts.isEmpty()) content.addView(BrandUi.emptyState(this, R.drawable.ic_book, getString(R.string.logbook_empty_title),
            getString(R.string.logbook_empty_body)))
        for (contact in filtered.take(50)) {
            val band = Adif.band(contact.frequencyMHz)?.let { " ($it)" } ?: ""
            text("${contact.call} - ${contact.utc}\n${contact.frequencyMHz} MHz$band ${contact.mode} ${contact.sent}/${contact.received}\n${contact.notes}")
            button(getString(R.string.logbook_edit, contact.call, contact.utc.toString())) { editingId = contact.id; render() }
        }
        if (filtered.size > 50) text(R.string.logbook_truncated)
        text(R.string.logbook_create_help)
        val bookName = input(R.string.logbook_name, R.id.logbook_name)
        val kind = spinner(R.id.logbook_kind, Logbook.KINDS, "GENERAL")
        val reference = input(R.string.logbook_reference, R.id.logbook_reference)
        val station = input(R.string.logbook_station, R.id.logbook_station, current.stationCall.ifEmpty { ProfileStore.callsign(this) })
        button(R.string.logbook_create) {
            val created = store.createLogbook(Logbook(name = bookName.text.toString().trim(), kind = kind.selectedItem.toString(),
                reference = reference.text.toString().trim().uppercase(Locale.ROOT),
                stationCall = station.text.toString().trim().uppercase(Locale.ROOT)))
            logbookId = created.id; editingId = null; contactSearch = ""
            render()
            message(getString(R.string.logbook_created, created.name))
        }
    }
    private fun foxTimerPanel() {
        content.addView(Brand.heading(this, getString(R.string.fox_timer_title)))
        text(R.string.fox_timer_help)
        val count = input(R.string.fox_timer_count, View.generateViewId(), foxTimers.foxes.toString(), true)
        val seconds = input(R.string.fox_timer_seconds, View.generateViewId(), foxTimers.seconds.toString(), true)
        foxField = null
        foxNotes = null
        foxTimer = foxTimers.load(System.currentTimeMillis())
        val live = text("")
        foxLive = live
        button(R.string.fox_timer_sync) {
            val timer = FoxTimer(count.text.toString().toIntOrNull() ?: 0, seconds.text.toString().toIntOrNull() ?: 0, System.currentTimeMillis())
            foxTimers.save(timer)
            foxTimer = timer
            foxWarned = null
            foxTick.run()
        }
        foxStop = button(R.string.fox_timer_stop) {
            foxTimers.stop()
            foxTimer = null
            foxTick.run()
        }
        foxTick.run()
    }
    /** The operator has begun this observation: its fox number stays until it is saved. */
    private fun observing() = listening || fix != null || foxField?.hasFocus() == true ||
        foxNotes?.let { it.hasFocus() || it.text.isNotEmpty() } == true
    private fun showFoxTurn(nowMs: Long) {
        val timer = foxTimer
        foxStop?.visibility = if (timer == null) View.GONE else View.VISIBLE
        val live = foxLive ?: return
        live.keepScreenOn = timer != null
        if (timer == null) { live.setText(R.string.fox_timer_stopped); return }
        val turn = timer.at(nowMs)
        val line = getString(R.string.fox_timer_live, turn.fox, timer.foxes, ((turn.remainingMs + 999) / 1000).toInt(), timer.next(turn.fox))
        if (live.text.toString() != line) live.text = line
        foxField?.let {
            if (it.text.toString() == foxFilled && !observing() && foxFilled != turn.fox.toString()) {
                foxFilled = turn.fox.toString()
                it.setText(foxFilled)
            }
        }
        if (started && turn.remainingMs <= timer.warnMs && foxWarned != turn.index) {
            foxWarned = turn.index
            getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 200, 120, 200), -1))
        }
    }

    /** Live S-meter over USB or Bluetooth for the rigs whose CAT gives one; the others keep the hand-typed level of the observation. */
    private fun signalPanel() {
        content.addView(Brand.heading(this, getString(R.string.ardf_level_title)))
        text(R.string.ardf_level_help)
        signalText = text("")
        signalButton = button(R.string.ardf_level_start) {
            if (ardfRadio.value.active) { ardfRadio.value.stop(); showSignal() } else startSignal()
        }
        button(R.string.ardf_level_radio) { startActivity(Intent(this, RigActivity::class.java)) }
        showSignal()
    }
    private fun startSignal() {
        val saved = RigChoice.load(getSharedPreferences(RigActivity.PREFERENCES, MODE_PRIVATE))
        if (saved.wireless && saved.model.hasSMeter && !BluetoothRadio.allowed(this)) {
            requestPermissions(arrayOf(android.Manifest.permission.BLUETOOTH_CONNECT), 13)
            return
        }
        signal.clear()
        signalModel = null
        ardfRadio.value.levels({ model, raw ->
            signalModel = model
            signal.add(SystemClock.elapsedRealtime(), raw)
            showSignal()
        }) { showSignal() }
        showSignal()
    }
    private fun showSignal() {
        val active = ardfRadio.isInitialized() && ardfRadio.value.active
        signalButton?.setText(if (active) R.string.ardf_level_stop else R.string.ardf_level_start)
        val view = signalText ?: return
        view.keepScreenOn = active
        val model = signalModel
        fun level(raw: Int?) = if (model == null || raw == null) "-" else SignalLevel.text(model, raw)
        if (model == null || signal.last == null) { view.setText(R.string.ardf_level_none); return }
        val trend = when (signal.trend()) {
            SignalTrend.UP -> R.string.ardf_level_up
            SignalTrend.DOWN -> R.string.ardf_level_down
            else -> R.string.ardf_level_steady
        }
        view.text = getString(R.string.ardf_level_live, level(signal.last), getString(trend), level(signal.peak), level(signal.minimum)) + "\n" + signal.bars()
        // The bars are only a drawing: a screen reader gets the words.
        view.contentDescription = view.text.toString().substringBefore('\n')
    }

    /** Statistics kept in the RAM of a Quansheng with the BricoHams ARDF module. */
    private fun deviceStatsPanel() {
        content.addView(Brand.heading(this, getString(R.string.ardf_device_title)))
        text(R.string.ardf_device_help)
        button(R.string.ardf_device_read) {
            message(getString(R.string.ardf_device_reading))
            ardfRadio.value.ardfStats({ stats ->
                if (stats == null) message(getString(R.string.diag_ardf_no_session)) else {
                    message("")
                    showDeviceStats(stats, Instant.now().truncatedTo(ChronoUnit.SECONDS))
                }
            }) { showSignal() }
            showSignal()
        }
    }
    private fun showDeviceStats(stats: ArdfDeviceStats, received: Instant) {
        val report = buildString {
            appendLine(getString(R.string.ardf_device_summary, stats.session.toString(), stats.foxCount, f(stats.durationMs / 1000.0, 0)))
            for (r in stats.records) appendLine(getString(R.string.ardf_device_record, r.fox, r.count, r.gainIndex, f(r.firstMs / 1000.0, 0), f(r.lastMs / 1000.0, 0)))
            if (stats.records.isEmpty()) appendLine(getString(R.string.ardf_no_observations))
            if (stats.saturated) appendLine(getString(R.string.ardf_device_saturated))
            if (stats.firmwareError) appendLine(getString(R.string.ardf_device_firmware_error))
            append(getString(R.string.ardf_device_note))
        }
        AlertDialog.Builder(this).setTitle(R.string.ardf_device_title).setMessage(report)
            .setNegativeButton(R.string.action_close, null)
            .setPositiveButton(R.string.ardf_device_save) { _, _ ->
                deviceStats = ardfDeviceCsv(stats, received)
                startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "text/csv"
                    putExtra(Intent.EXTRA_TITLE, "ardf-quansheng-${stats.session}.csv")
                }, 52)
            }.show()
    }

    private fun toggleTrack(hunt: String) {
        if (trackHunt != null) { stopTrack(); render(); return }
        if (!PhoneLocation.precise(this)) { requestPermissions(PhoneLocation.PERMISSIONS, 12); return }
        trackHunt = hunt
        resumeTrack()
        render()
        message(getString(R.string.track_recording))
    }
    /** Starts the updates of [trackHunt]; each start is a new segment, so a pause is not drawn as a straight walk. */
    private fun resumeTrack() {
        val hunt = trackHunt ?: return
        try {
            // The permission can be withdrawn in Settings while the route is paused.
            check(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) { getString(R.string.gps_not_authorized) }
            require(locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) { getString(R.string.gps_enable_required) }
            HuntTrack(this, hunt).startSegment()
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 5f, trackListener, Looper.getMainLooper())
        } catch (error: Exception) {
            stopTrack()
            render()
            throw if (error is IOException) IllegalStateException(getString(R.string.export_write_error, errorText(error)), error) else error
        }
    }
    private fun stopTrack() {
        if (trackHunt == null) return
        locationManager.removeUpdates(trackListener)
        trackHunt = null
    }
    private fun openMap(latitude: Double, longitude: Double, label: String) {
        val point = "${f(latitude, 6)},${f(longitude, 6)}"
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$point?q=$point(${Uri.encode(label)})"))) }
        catch (error: ActivityNotFoundException) { message(getString(R.string.tri_no_map_app)) }
    }

    private fun ardf() {
        val sessions = store.sessions()
        val name = input(R.string.ardf_session_name, R.id.session_name)
        button(R.string.ardf_create) {
            sessionId = store.session(name.text.toString().trim())
            render()
        }
        if (sessions.isEmpty()) {
            text(R.string.ardf_create_first)
            return
        }
        if (sessions.none { it.first == sessionId }) sessionId = sessions.first().first
        button(getString(R.string.ardf_select, sessions.first { it.first == sessionId }.second)) {
            AlertDialog.Builder(this).setTitle(R.string.ardf_session_title)
                .setItems(sessions.map { it.second }.toTypedArray()) { _, index ->
                    sessionId = sessions[index].first; fix = null; render()
                }.show()
        }
        text(store.observations(requireNotNull(sessionId)).groupBy { it.fox }.toSortedMap()
            .map { (beacon, entries) -> getString(R.string.ardf_count_line, beacon, entries.size) }
            .joinToString("\n").ifEmpty { getString(R.string.ardf_no_observations) })
        button(R.string.ardf_stats_button) {
            val observations = store.observations(requireNotNull(sessionId))
            val summary = ArdfStatistics.calculate(observations)
            val report = buildString {
                appendLine(getString(R.string.ardf_stats_observations, summary.count, summary.located))
                appendLine(rootFormat(R.string.ardf_stats_span, summary.spanSeconds))
                appendLine(rootFormat(R.string.ardf_stats_distance, summary.distanceMeters, summary.distanceSegments))
                appendLine(getString(R.string.ardf_stats_disclaimer))
                for (beacon in summary.beacons) {
                    append('\n').appendLine(getString(R.string.ardf_stats_beacon, beacon.fox, beacon.count, beacon.located))
                    appendLine(getString(R.string.ardf_stats_first_last, beacon.first.toString(), beacon.last.toString()))
                    appendLine(beacon.meanIntervalSeconds?.let { rootFormat(R.string.ardf_stats_mean, it) }
                        ?: getString(R.string.ardf_stats_mean_unavailable))
                }
                append('\n').appendLine(getString(R.string.ardf_stats_latest))
                for (observation in observations.takeLast(100).asReversed()) {
                    append('\n').appendLine(getString(R.string.ardf_stats_observation, observation.utc.toString(),
                        observation.fox, observation.notes))
                    val position = observation.fix
                    appendLine(if (position == null) getString(R.string.ardf_stats_no_coordinates) else
                        getString(R.string.ardf_stats_position, position.latitude.toString(), position.longitude.toString(),
                            position.accuracyMeters.toString(), position.utc.toString()))
                }
            }
            AlertDialog.Builder(this).setTitle(R.string.ardf_stats_title)
                .setView(ScrollView(this).apply {
                    addView(TextView(this@MainActivity).apply { text = report; setPadding(dp(16), dp(12), dp(16), dp(12)) })
                }).setPositiveButton(R.string.action_close, null).show()
        }
        val fox = input(R.string.ardf_fox_label, R.id.fox_number, "1", true)
        foxField = fox
        foxFilled = "1"
        foxTick.run()
        val notes = input(R.string.ardf_notes_label, R.id.observation_notes)
        foxNotes = notes
        text(R.string.ardf_coordinate_note)
        button(R.string.ardf_gps_once) { requestLocation() }
        button(R.string.ardf_save) {
            val age = SystemClock.elapsedRealtimeNanos() - fixElapsedNanos
            val current = if (age in 0..30_000_000_000L) fix else null
            val beacon = fox.text.toString().toIntOrNull()
            require(beacon != null) { getString(R.string.ardf_fox_invalid) }
            store.observe(requireNotNull(sessionId), beacon, notes.text.toString(), current)
            fix = null
            render()
            message(getString(if (current == null) R.string.ardf_saved_without else R.string.ardf_saved_with))
        }
        button(R.string.ardf_export_json) { export("json") }
    }
    private fun decimal(field: EditText, error: Int): Double? {
        val value = field.text.toString().trim().replace(',', '.')
        if (value.isEmpty()) return null
        return value.toDoubleOrNull()?.takeIf { it.isFinite() } ?: throw LocalizedArgumentException(UiText(error))
    }
    private fun signed(field: EditText) = field.apply {
        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
    }
    private fun f(value: Double, decimals: Int = 1) = String.format(Locale.ROOT, "%.${decimals}f", value)

    /** "Triangulación": fox-hunt bearings from several observers, shared as files/text (no server), least-squares estimate and plot. */
    private fun triangulation() {
        content.addView(Brand.heading(this, getString(R.string.tri_title)))
        text(R.string.tri_intro)
        val name = input(R.string.tri_hunt_name, View.generateViewId())
        val target = input(R.string.tri_hunt_frequency, View.generateViewId(), "", true)
        button(R.string.tri_hunt_create) {
            val title = name.text.toString().trim()
            requireUi(title.isNotEmpty()) { UiText(R.string.tri_err_name) }
            val frequency = decimal(target, R.string.tri_err_frequency)?.also { requireUi(it > 0.0) { UiText(R.string.tri_err_frequency) } }
            val created = HuntSession(name = title.take(80), frequencyMhz = frequency)
            hunts.update(created); huntId = created.id; render()
        }
        button(R.string.tri_import_text) { importHuntText() }
        button(R.string.tri_import_file) {
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*" }, 51)
        }
        val sessions = hunts.sessions()
        if (sessions.isEmpty()) { text(R.string.tri_no_hunts); return }
        val hunt = sessions.firstOrNull { it.id == huntId } ?: sessions.first().also { huntId = it.id }
        button(getString(R.string.tri_select, hunt.name)) {
            AlertDialog.Builder(this).setTitle(R.string.tri_session_title)
                .setItems(sessions.map { it.name }.toTypedArray()) { _, index -> huntId = sessions[index].id; render() }.show()
        }
        val profile = ProfileStore.load(this)
        val home = profile.observer()?.takeIf { it.latitude.isFinite() && it.longitude.isFinite() }
        val result = Triangulation.estimate(hunt.observations)
        content.addView(TriangulationView(this).apply {
            observations = hunt.observations; this.result = result
            contentDescription = if (result.hasEstimate) getString(R.string.tri_plot_description_estimate, hunt.observations.size, result.locator ?: "")
                else getString(R.string.tri_plot_description, hunt.observations.size)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        })
        text(huntSummary(hunt, result, profile.callsign, home))
        if (result.latitude != null && result.longitude != null) button(R.string.tri_open_map) {
            openMap(result.latitude, result.longitude, "TX ${hunt.name}")
        }
        if (trackHunt != null && trackHunt != hunt.id) stopTrack()
        val track = HuntTrack(this, hunt.id).segments()
        text(R.string.track_help)
        text(getString(if (trackHunt != null) R.string.track_points_recording else R.string.track_points, track.sumOf { it.size }))
            .keepScreenOn = trackHunt != null
        button(if (trackHunt != null) R.string.track_stop else R.string.track_start) { toggleTrack(hunt.id) }
        if (track.isNotEmpty() && trackHunt == null) button(R.string.track_delete) {
            AlertDialog.Builder(this).setTitle(R.string.track_delete).setMessage(R.string.track_delete_message)
                .setNegativeButton(R.string.action_cancel, null)
                .setPositiveButton(R.string.track_delete) { _, _ -> HuntTrack(this, hunt.id).delete(); render() }.show()
        }.also { BrandUi.styleButton(it, BrandUi.ButtonKind.DANGER) }
        for (o in hunt.observations.asReversed().take(100)) {
            val strength = o.strength?.let { " ${f(it)} " + getString(if (o.strengthUnit == StrengthUnit.S_UNITS) R.string.tri_unit_s else R.string.tri_unit_dbm) } ?: ""
            text(getString(R.string.tri_obs_line, o.callsign, o.utc.toString().take(19) + "Z", f(o.bearingTrueDeg, 0), f(o.uncertaintyDeg, 0)) + strength)
            button(getString(R.string.tri_delete, o.callsign)) {
                hunts.update(hunt.copy(observations = hunt.observations.filter { it.id != o.id })); render()
            }.also { BrandUi.styleButton(it, BrandUi.ButtonKind.DANGER) }
        }

        text(R.string.tri_bearing_note)
        val call = input(R.string.tri_callsign, View.generateViewId(), profile.callsign)
        val lat = signed(input(R.string.tri_latitude, View.generateViewId(), home?.let { f(it.latitude, 6) } ?: "", true))
        val lon = signed(input(R.string.tri_longitude, View.generateViewId(), home?.let { f(it.longitude, 6) } ?: "", true))
        huntLat = lat; huntLon = lon
        val locator = input(R.string.tri_locator, View.generateViewId(), "")
        button(R.string.tri_use_gps) {
            if (!PhoneLocation.hasPermission(this)) requestPermissions(PhoneLocation.PERMISSIONS, 11) else startHuntLocation()
        }
        val bearing = input(R.string.tri_bearing, View.generateViewId(), "", true)
        val referenceId = View.generateViewId()
        text(R.string.tri_ref_label).labelFor = referenceId
        huntReference = spinner(referenceId, listOf(getString(R.string.tri_ref_true), getString(R.string.tri_ref_magnetic)), getString(R.string.tri_ref_true))
        button(R.string.tri_compass) { toggleCompass(lat, lon, locator, bearing) }
        val uncertainty = input(R.string.tri_uncertainty, View.generateViewId(), f(BearingObservation.DEFAULT_UNCERTAINTY_DEG, 0), true)
        val strength = signed(input(R.string.tri_strength, View.generateViewId(), "", true))
        val unit = View.generateViewId()
        text(R.string.tri_strength_unit).labelFor = unit
        val unitSpinner = spinner(unit, listOf(getString(R.string.tri_unit_s), getString(R.string.tri_unit_dbm)), getString(R.string.tri_unit_s))
        val frequency = input(R.string.tri_frequency, View.generateViewId(), hunt.frequencyMhz?.toString() ?: "", true)
        button(R.string.ardf_level_use) {
            val reading = signalModel?.let { model -> signal.last?.let { model to it } }
            val level = reading?.let { (model, raw) -> SignalLevel.of(model, raw) }
            val used = level?.strength(decimal(frequency, R.string.tri_err_frequency))
            if (reading == null) message(getString(R.string.ardf_level_none))
            else if (used == null) message(getString(R.string.ardf_level_no_scale, SignalLevel.text(reading.first, reading.second)))
            else {
                val (value, scale) = used
                strength.setText(f(value))
                unitSpinner.setSelection(if (scale == StrengthUnit.DBM) 1 else 0)
                message(getString(R.string.ardf_level_used, level.text))
            }
        }
        val notes = input(R.string.tri_notes, View.generateViewId())
        button(R.string.tri_save) {
            val position = observerPosition(lat, lon, locator)
            val entered = decimal(bearing, R.string.tri_err_bearing)
            requireUi(entered != null && entered >= 0.0 && entered <= 360.0) { UiText(R.string.tri_err_bearing) }
            val magnetic = huntReference?.selectedItemPosition == 1
            val declination = if (!magnetic) 0.0 else android.hardware.GeomagneticField(
                position.latitude.toFloat(), position.longitude.toFloat(), 0f, System.currentTimeMillis()).declination.toDouble()
            val dbm = unitSpinner.selectedItemPosition == 1
            val source = when {
                magnetic -> BearingSource.MANUAL_MAGNETIC_CORRECTED
                bearing.text.toString() == compassText -> BearingSource.COMPASS_TRUE
                else -> BearingSource.MANUAL_TRUE
            }
            val observation = BearingObservation(
                callsign = call.text.toString(), latitude = position.latitude, longitude = position.longitude,
                bearingTrueDeg = ((entered + declination) % 360.0 + 360.0) % 360.0,
                uncertaintyDeg = decimal(uncertainty, R.string.tri_err_uncertainty) ?: BearingObservation.DEFAULT_UNCERTAINTY_DEG,
                strength = decimal(strength, R.string.tri_err_strength),
                strengthUnit = if (dbm) StrengthUnit.DBM else StrengthUnit.S_UNITS,
                frequencyMhz = decimal(frequency, R.string.tri_err_frequency),
                utc = Instant.now().truncatedTo(ChronoUnit.SECONDS), source = source, notes = notes.text.toString().trim()
            ).validated()
            hunts.update(hunt.copy(observations = hunt.observations + observation))
            compassText = null
            render()
            message(getString(R.string.tri_saved))
        }

        button(R.string.tri_share_text) {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_SUBJECT, hunt.name).putExtra(Intent.EXTRA_TEXT, HuntCodec.encode(hunt)),
                getString(R.string.tri_share_text)))
        }
        for ((kind, label) in listOf("json" to R.string.tri_export_json, "csv" to R.string.tri_export_csv,
            "gpx" to if (track.isEmpty()) R.string.tri_export_gpx else R.string.tri_export_gpx_track, "kml" to R.string.tri_export_kml)) {
            button(label) {
                huntExportKind = kind
                startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = when (kind) { "csv" -> "text/csv"; "gpx" -> "application/gpx+xml"; "kml" -> "application/vnd.google-earth.kml+xml"; else -> "application/json" }
                    putExtra(Intent.EXTRA_TITLE, "hunt-${hunt.name.replace(Regex("[^A-Za-z0-9-]+"), "_")}.$kind")
                }, 50)
            }
        }
    }
    private fun huntSummary(hunt: HuntSession, result: TriangulationResult, callsign: String, home: ObserverPosition?): String = buildString {
        appendLine(getString(R.string.tri_count_line, hunt.observations.size, hunt.frequencyMhz?.toString() ?: "-"))
        if (!result.hasEstimate) appendLine(getString(R.string.tri_result_none))
        else {
            val la = checkNotNull(result.latitude); val lo = checkNotNull(result.longitude)
            appendLine(getString(R.string.tri_result_estimate, f(la, 5), f(lo, 5), result.locator ?: "-"))
            appendLine(getString(R.string.tri_result_accuracy, f(result.radius95M, 0), f(result.semiMajorM, 0), f(result.semiMinorM, 0),
                f(result.majorAxisAzimuthDeg, 0)))
            val mine = hunt.observations.lastOrNull { callsign.isNotBlank() && it.callsign.equals(callsign, true) }
            val from = mine?.let { Pair(it.latitude, it.longitude) } ?: home?.let { Pair(it.latitude, it.longitude) }
            if (from != null) {
                val rb = Triangulation.rangeBearing(from.first, from.second, la, lo)
                appendLine(getString(R.string.tri_result_from_me, f(rb.distanceKm, 2), f(rb.bearingDeg, 0)))
            }
        }
        for (w in result.warnings) appendLine(when (w.kind) {
            TriangulationWarningKind.TOO_FEW -> getString(R.string.tri_warn_too_few)
            TriangulationWarningKind.NEAR_PARALLEL -> getString(R.string.tri_warn_parallel)
            TriangulationWarningKind.NEAR_PARALLEL_PAIR -> getString(R.string.tri_warn_pair, w.first ?: "", w.second ?: "")
            TriangulationWarningKind.BEHIND_OBSERVER -> getString(R.string.tri_warn_behind, w.first ?: "")
        })
        Triangulation.signalRanking(hunt.observations).firstOrNull()?.let {
            appendLine(getString(R.string.tri_signal_hint, it.observation.callsign, f(it.dbm, 0)))
        }
    }.trim()
    private fun importHuntText() {
        val paste = EditText(this).apply { hint = getString(R.string.tri_import_title); minLines = 4; contentDescription = hint }
        AlertDialog.Builder(this).setTitle(R.string.tri_import_title).setView(paste)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_import) { _, _ -> userAction { mergeHunt(HuntCodec.decode(paste.text.toString())) } }.show()
    }
    private fun mergeHunt(incoming: HuntSession) {
        val existing = hunts.sessions().firstOrNull { it.id == incoming.id }
        huntId = incoming.id
        if (existing == null) {
            hunts.update(incoming)
            message(getString(R.string.tri_imported_new, incoming.observations.size))
        } else {
            val merged = existing.merge(incoming)
            hunts.update(merged.session)
            message(getString(R.string.tri_imported, merged.added, merged.duplicates))
        }
        render()
    }
    private fun startHuntLocation() {
        huntLocation?.takeIf { it.running }?.let { it.finishNow(); return }
        stopLocation()
        if (!PhoneLocation.servicesEnabled(this)) { message(getString(R.string.satellite_gps_off)); return }
        message(getString(R.string.tri_gps_waiting))
        huntLocation = PhoneLocation(this, { progress ->
            message(getString(if (progress.haveFix) R.string.satellite_gps_refining else R.string.satellite_gps_searching,
                ((progress.remainingMs + 999) / 1000).toInt()))
        }) { fix, _ ->
            val age = fix?.ageMs(System.currentTimeMillis())
            // A bearing needs where the operator is now, not the last-known fallback.
            if (fix == null || age == null || age > LocationSelector.FRESH_MS) message(getString(R.string.tri_gps_none)) else {
                huntLat?.setText(f(fix.latitude, 6)); huntLon?.setText(f(fix.longitude, 6))
                message(fix.accuracyM?.let { getString(R.string.tri_gps_fix, it.toInt()) }
                    ?: getString(R.string.satellite_gps_fix_detail, fix.source, "?", age / 1000))
            }
        }.also { it.start() }
    }
    /** Latitude and longitude win over the locator; throws the localized position error when neither is filled in. */
    private fun observerPosition(lat: EditText, lon: EditText, locator: EditText): Maidenhead.LatLon {
        if (lat.text.isNotBlank() || lon.text.isNotBlank()) {
            val la = decimal(lat, R.string.tri_err_position); val lo = decimal(lon, R.string.tri_err_position)
            requireUi(la != null && lo != null) { UiText(R.string.tri_err_position) }
            return Maidenhead.LatLon(la, lo)
        }
        requireUi(locator.text.isNotBlank()) { UiText(R.string.tri_err_position) }
        return Maidenhead.toLatLon(locator.text.toString())
    }
    /** First press starts the sensor (declination applied for the observer position, so the azimuth is true); the second takes it. */
    private fun toggleCompass(lat: EditText, lon: EditText, locator: EditText, bearing: EditText) {
        val running = compass
        if (running == null) {
            val sensor = PointingSensor(this) { compassAzimuth = it.trueAzimuth }
            require(sensor.available) { getString(R.string.tri_compass_missing) }
            val position = observerPosition(lat, lon, locator)
            compassAzimuth = null
            sensor.start(ObserverPosition(position.latitude, position.longitude, 0.0))
            compass = sensor
            message(getString(R.string.tri_compass_hint))
        } else {
            running.stop(); compass = null
            val azimuth = compassAzimuth
            if (azimuth == null) { message(getString(R.string.live_compass_waiting)); return }
            compassText = f(azimuth, 0)
            bearing.setText(compassText)
            huntReference?.setSelection(0)
            message(getString(R.string.tri_compass_taken, compassText))
        }
    }
    private fun morse() {
        text(R.string.morse_text_help)
        val code = input(R.string.morse_code_label, R.id.morse_input, "... --- ...")
        val result = text("")
        button(R.string.morse_interpret) { result.text = Morse.decode(code.text.toString()) }
        text(R.string.morse_audio_help)
        val tone = input(R.string.morse_tone_label, R.id.morse_tone, audioTone?.toString().orEmpty(), true)
        val speed = input(R.string.morse_speed_label, R.id.morse_speed, audioSpeed?.toString().orEmpty(), true)
        button(R.string.morse_import_wav) {
            val toneText = tone.text.toString()
            val speedText = speed.text.toString()
            val selectedTone = toneText.toIntOrNull()
            val selectedSpeed = speedText.toIntOrNull()
            require((toneText.isEmpty() || selectedTone in 300..1200) && (speedText.isEmpty() || selectedSpeed in 5..45)) {
                getString(R.string.morse_invalid_settings)
            }
            audioTone = selectedTone
            audioSpeed = selectedSpeed
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "audio/*"
            }, 30)
        }
        audioResult?.let { text(it) }
    }
    private fun requestLocation() {
        AlertDialog.Builder(this).setTitle(R.string.location_title)
            .setMessage(R.string.location_message)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_continue) { _, _ ->
                userAction {
                    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 10)
                    } else startLocation()
                }
            }.show()
    }
    private fun startLocation() {
        fix = null
        stopLocation()
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            message(getString(R.string.gps_not_authorized))
            return
        }
        require(locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) { getString(R.string.gps_enable_required) }
        locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, locationListener, Looper.getMainLooper())
        listening = true
        window.decorView.keepScreenOn = true
        handler.postDelayed(timeout, FixCollector.TIMEOUT_MS)
        message(getString(R.string.gps_waiting))
    }
    /** Stops both position searches: they share the status line and the screen-on attribute. */
    private fun stopLocation() {
        handler.removeCallbacks(timeout)
        huntLocation?.stop()
        if (listening) {
            window.decorView.keepScreenOn = false
            locationManager.removeUpdates(locationListener)
            listening = false
        }
    }
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 10) userAction {
            if (tab == TAB_ARDF) startLocation()
        }
        if (requestCode == 11) userAction {
            if (!PhoneLocation.hasPermission(this)) message(getString(R.string.satellite_gps_denied))
            else if (tab == TAB_ARDF) startHuntLocation()
            else message(getString(R.string.gps_return_to_ardf))
        }
        if (requestCode == 12) userAction {
            if (!PhoneLocation.precise(this)) message(getString(R.string.gps_not_authorized))
            else if (tab == TAB_ARDF) huntId?.let { toggleTrack(it) }
        }
        if (requestCode == 13) userAction {
            if (!BluetoothRadio.allowed(this)) message(getString(R.string.rotor_permission_denied))
            else if (tab == TAB_ARDF) startSignal()
        }
    }
    private fun export(kind: String) {
        require(exportKind == null) { getString(R.string.export_pending) }
        val book = store.logbooks().single { it.id == logbookId }
        if (kind == "adif") Adif.export(store.contacts(book.id), book)
        exportKind = kind
        // POTA expects activator uploads named CALL@PARK-YYYYMMDD.adi.
        val adifName = if (book.kind == "POTA") "${book.stationCall.replace('/', '_')}@${book.reference}-" +
            LocalDate.now(ZoneOffset.UTC).format(DateTimeFormatter.BASIC_ISO_DATE) + ".adi"
            else "bricohams-${book.name.replace(Regex("[^A-Za-z0-9-]+"), "_")}.adi"
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (kind == "adif") "text/plain" else "application/json"
            putExtra(Intent.EXTRA_TITLE, if (kind == "adif") adifName else "bricohams-field-data.json")
        }, 20)
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 41) {
            val uri = data?.data
            if (resultCode != RESULT_OK || uri == null) {
                message(getString(R.string.adif_cancelled))
                return
            }
            if (adifImportBusy) {
                message(getString(R.string.adif_busy))
                return
            }
            adifImportBusy = true
            val book = logbookId
            message(getString(R.string.adif_validating))
            thread(name = "bricohams-adif-preview") {
                try {
                    val preview = AdifImport.parse(contentResolver.readDocument(uri, AdifImport.MAX_BYTES))
                    runOnUiThread {
                        if (isDestroyed || isFinishing) return@runOnUiThread
                        val warnings = if (preview.ignoredFields.isEmpty()) getString(R.string.adif_all_compatible)
                            else getString(R.string.adif_ignored, preview.ignoredFields.joinToString(", "))
                        AlertDialog.Builder(this).setTitle(getString(R.string.adif_preview_title, preview.contacts.size))
                            .setMessage(getString(R.string.adif_preview_message, warnings))
                            .setNegativeButton(R.string.action_cancel) { _, _ -> adifImportBusy = false; message(getString(R.string.adif_cancelled_unchanged)) }
                            .setOnCancelListener { adifImportBusy = false; message(getString(R.string.adif_cancelled_unchanged)) }
                            .setPositiveButton(R.string.action_import) { _, _ -> saveAdif(preview, book) }.show()
                    }
                } catch (error: IllegalArgumentException) {
                    adifImportError(errorText(error, R.string.adif_invalid))
                } catch (error: IOException) {
                    adifImportError(getString(R.string.adif_read_error, errorText(error)))
                } catch (error: SecurityException) {
                    adifImportError(getString(R.string.adif_permission_error, errorText(error)))
                }
            }
            return
        }
        if (requestCode == 40) {
            val uri = data?.data
            if (resultCode != RESULT_OK || uri == null) {
                message(getString(R.string.json_cancelled))
                return
            }
            message(getString(R.string.json_importing))
            thread(name = "bricohams-import") {
                try {
                    val imported = RadioStore(applicationContext).use { importStore ->
                        val bytes = contentResolver.readDocument(uri, 16 * 1024 * 1024)
                        val json = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
                        importStore.importSnapshot(json)
                    }
                    runOnUiThread {
                        if (!isDestroyed) {
                            render()
                            message(getString(R.string.json_imported, imported))
                        }
                    }
                } catch (error: IllegalArgumentException) {
                    exportError(errorText(error, R.string.json_invalid))
                } catch (error: IOException) {
                    exportError(getString(R.string.json_read_error, errorText(error)))
                } catch (error: SecurityException) {
                    exportError(getString(R.string.json_permission_error, errorText(error)))
                } catch (error: SQLiteException) {
                    exportError(getString(R.string.json_reverted, errorText(error)))
                }
            }
            return
        }
        if (requestCode == 30) {
            val uri = data?.data
            if (resultCode != RESULT_OK || uri == null) {
                message(getString(R.string.audio_cancelled))
                return
            }
            val tone = audioTone
            val speed = audioSpeed
            message(getString(R.string.audio_decoding))
            thread(name = "bricohams-morse") {
                try {
                    val bytes = contentResolver.readDocument(uri, MorseAudio.MAX_WAV_BYTES)
                    val decoded = MorseAudio.decode(MorseAudio.readWav(bytes), tone, speed)
                    runOnUiThread {
                        if (!isDestroyed) {
                            val warning = decoded.warning.resolve(this@MainActivity)
                            audioResult = if (decoded.text.isEmpty()) warning
                                else getString(R.string.live_morse_result, decoded.text, decoded.morse, warning, decoded.toneHz, decoded.wordsPerMinute)
                            if (tab == TAB_MORSE) render()
                            message(getString(R.string.audio_done))
                        }
                    }
                } catch (error: IllegalArgumentException) {
                    exportError(errorText(error, R.string.audio_invalid))
                } catch (error: IOException) {
                    exportError(getString(R.string.audio_read_error, errorText(error)))
                } catch (error: SecurityException) {
                    exportError(getString(R.string.audio_permission_error, errorText(error)))
                }
            }
            return
        }
        if (requestCode == 51) {
            val uri = data?.data
            if (resultCode != RESULT_OK || uri == null) { message(getString(R.string.json_cancelled)); return }
            thread(name = "bricohams-hunt-import") {
                try {
                    val text = String(contentResolver.readDocument(uri, HuntCodec.MAX_CHARS), Charsets.UTF_8)
                    val incoming = HuntCodec.decode(text)
                    runOnUiThread { if (!isDestroyed) userAction { mergeHunt(incoming) } }
                } catch (error: IllegalArgumentException) {
                    exportError(errorText(error, R.string.tri_err_import))
                } catch (error: IOException) {
                    exportError(getString(R.string.json_read_error, errorText(error)))
                } catch (error: SecurityException) {
                    exportError(getString(R.string.json_permission_error, errorText(error)))
                }
            }
            return
        }
        if (requestCode == 50) {
            val kind = huntExportKind
            huntExportKind = null
            val uri = data?.data
            val hunt = hunts.sessions().firstOrNull { it.id == huntId }
            if (resultCode != RESULT_OK || uri == null || kind == null || hunt == null) { message(getString(R.string.export_cancelled)); return }
            writeDocument(uri, when (kind) {
                "csv" -> HuntCodec.csv(hunt)
                "gpx" -> HuntCodec.gpx(hunt, Triangulation.estimate(hunt.observations), track = HuntTrack(this, hunt.id).segments())
                "kml" -> HuntCodec.kml(hunt, Triangulation.estimate(hunt.observations))
                else -> HuntCodec.encode(hunt)
            })
            return
        }
        if (requestCode == 52) {
            val stats = deviceStats
            deviceStats = null
            val uri = data?.data
            if (resultCode != RESULT_OK || uri == null || stats == null) message(getString(R.string.export_cancelled))
            else writeDocument(uri, stats)
            return
        }
        if (requestCode != 20) return
        val kind = exportKind
        exportKind = null
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null || kind == null) {
            message(getString(R.string.export_cancelled))
            return
        }
        message(getString(R.string.export_running))
        val book = logbookId
        val grid = ProfileStore.locator(this)
        thread(name = "bricohams-export") {
            try {
                val value = RadioStore(applicationContext).use { exportStore ->
                    if (kind == "adif") Adif.export(exportStore.contacts(book), exportStore.logbooks().single { it.id == book }, grid)
                    else exportStore.export()
                }
                val stream = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                stream.bufferedWriter(Charsets.UTF_8).use { it.write(value) }
                runOnUiThread { if (!isDestroyed) message(getString(R.string.export_saved)) }
            } catch (error: IOException) {
                exportError(getString(R.string.export_write_error, errorText(error)))
            } catch (error: SecurityException) {
                exportError(getString(R.string.export_permission_error, errorText(error)))
            } catch (error: IllegalArgumentException) {
                exportError(errorText(error, R.string.export_invalid))
            } catch (error: SQLiteException) {
                exportError(getString(R.string.export_database_error, errorText(error)))
            }
        }
    }
    private fun writeDocument(uri: Uri, body: String) {
        thread(name = "bricohams-hunt-export") {
            try {
                val stream = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                stream.bufferedWriter(Charsets.UTF_8).use { it.write(body) }
                runOnUiThread { if (!isDestroyed) message(getString(R.string.export_saved)) }
            } catch (error: IOException) {
                exportError(getString(R.string.export_write_error, errorText(error)))
            } catch (error: SecurityException) {
                exportError(getString(R.string.export_permission_error, errorText(error)))
            }
        }
    }
    private fun exportError(value: String) {
        runOnUiThread { if (!isDestroyed) message(value) }
    }
    private fun saveAdif(preview: AdifPreview, book: String) {
        message(getString(R.string.adif_saving))
        thread(name = "bricohams-adif-save") {
            try {
                val (inserted, skipped) = RadioStore(applicationContext).use { importStore ->
                    importStore.importAdif(preview.contacts.map { it.copy(logbook = book) })
                }
                runOnUiThread {
                    adifImportBusy = false
                    if (!isDestroyed) {
                        render()
                        message(getString(R.string.adif_imported, inserted, skipped, preview.ignoredFields.size))
                    }
                }
            } catch (error: IllegalArgumentException) {
                adifImportError(getString(R.string.adif_save_cancelled, errorText(error)))
            } catch (error: SQLiteException) {
                adifImportError(getString(R.string.adif_reverted, errorText(error)))
            }
        }
    }
    private fun adifImportError(value: String) {
        runOnUiThread {
            adifImportBusy = false
            if (!isDestroyed) message(value)
        }
    }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("tab", tab); outState.putString("session", sessionId); outState.putString("export", exportKind)
        outState.putString("hunt", huntId); outState.putString("track", trackHunt)
        outState.putString("editing", editingId)
        outState.putString("contactSearch", contactSearch)
        outState.putString("logbook", logbookId); outState.putString("lastFrequency", lastFrequency); outState.putString("lastMode", lastMode)
        outState.putInt("tone", audioTone ?: 0); outState.putInt("speed", audioSpeed ?: 0); outState.putString("audioResult", audioResult)
        outState.putString("deviceStats", deviceStats); outState.putString("foxFilled", foxFilled)
        super.onSaveInstanceState(outState)
    }
    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        // Tells a proposed fox from one typed by hand after the field got its old text back.
        foxFilled = savedInstanceState.getString("foxFilled") ?: foxFilled
        if (tab == TAB_ARDF) foxTick.run()
    }
    override fun onResume() {
        super.onResume()
        // The profile may have changed in ProfileActivity.
        if (tab == TAB_HOME && content.childCount > 0) render()
    }
    override fun onStart() {
        super.onStart()
        started = true
        if (tab == TAB_ARDF) foxTick.run()
        if (trackHunt != null) userAction { resumeTrack() }
    }
    override fun onStop() {
        super.onStop()
        started = false
        handler.removeCallbacks(foxTick)
        if (trackHunt != null) locationManager.removeUpdates(trackListener)
        if (ardfRadio.isInitialized()) { ardfRadio.value.stop(); showSignal() }
        if (listening || huntLocation?.running == true) { stopLocation(); message("") }
        compass?.stop(); compass = null
        fix = null
    }
    override fun onDestroy() {
        if (ardfRadio.isInitialized()) ardfRadio.value.close()
        store.close()
        super.onDestroy()
    }
    private fun rootFormat(format: Int, vararg values: Any): String = String.format(Locale.ROOT, getString(format), *values)

    companion object {
        // Stable tab identifiers persisted in the instance state; labels come from resources.
        private const val NAV_LABEL_SP = 14f
        private const val TAB_HOME = "Inicio"
        private const val TAB_LOGBOOK = "Guardia"
        private const val TAB_ARDF = "ARDF"
        private const val TAB_MORSE = "Morse"
        // The Satelites entry starts SatelliteActivity and never becomes the current tab.
        private const val NAV_SATELLITES = "Satelites"
        private val TABS = linkedMapOf(TAB_HOME to R.string.tab_home,
            TAB_LOGBOOK to R.string.tab_logbook, TAB_ARDF to R.string.tab_ardf, TAB_MORSE to R.string.tab_morse)
        private val NAV = linkedMapOf(TAB_HOME to R.string.tab_home, NAV_SATELLITES to R.string.nav_satellites,
            TAB_LOGBOOK to R.string.tab_logbook, TAB_ARDF to R.string.tab_ardf, TAB_MORSE to R.string.tab_morse)
    }
}
