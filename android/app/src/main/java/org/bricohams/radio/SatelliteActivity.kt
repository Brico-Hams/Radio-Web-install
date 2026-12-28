package org.bricohams.radio

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.hardware.SensorManager
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.IOException
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import org.bricohams.radiolink.Dm32Satellites
import org.bricohams.radiolink.FerriteSatelliteActivity

class SatelliteActivity : LocalizedActivity() {
    private val colors by lazy { Brand.Palette(this) }
    companion object {
        /** Host tests replace the HTTPS catalogue transport. */
        internal var fetch: (String, Int) -> ByteArray = SatelliteSources::fetch
        private const val DEFAULT_DOWNLINK = 145800000L
        private const val CATALOG_REFRESH_MS = 86400000L
        private const val RETRY_DELAY_MS = 900000L
        private const val PASS_REDRAW_MS = 5000L
        private const val REQUEST_CALENDAR = 62
        private const val DM32_PERMISSION = "org.bricohams.radio.DM32_USB_PERMISSION"
        const val EXTRA_OPEN_PLAN = "open-pass-plan"
        const val EXTRA_OPEN_NEXT_NORAD = "open-next-norad"
        const val EXTRA_OPEN_NEXT_AOS = "open-next-aos"
        private const val PREF_NEXT_PASS = "next-pass"
        private const val AOS_TOLERANCE_MS = 60_000L
        private const val STATE_PAGE = "state-page"
        private const val STATE_NORAD = "state-norad"
        private const val STATE_AOS = "state-aos"
        private const val STATE_SCROLL = "state-scroll"
        private const val STATE_MORE = "state-more"
        private const val PREF_MODES = "mode-filter"
        private const val MAX_HOURS = 240
        private const val PASSES_SHOWN = 200
        private const val HOUR_MS = 3_600_000L
        private const val TLE_LIFE_MS = 7 * 24 * HOUR_MS

        /** Encoded summary of the first pass that has not ended yet, or null when there is none. */
        internal fun encodeNextPass(passes: List<PassTrack>, nowMs: Long): String? {
            val next = passes.filter { it.plan.pass.los.time > nowMs }.minByOrNull { it.plan.pass.aos.time } ?: return null
            return NextPassSummary(next.plan.tle.norad, next.plan.tle.name, next.plan.pass.aos.time, next.plan.pass.los.time,
                next.plan.pass.maximum.elevation, nowMs).encode()
        }
    }
    private enum class Page { PASSES, MAP, SATELLITES, SETTINGS, DETAIL }
    /** Pass to open once the next recompute finishes (from Home, or restored after process recreation). */
    private data class OpenRequest(val norad: Int, val aosMs: Long, val scroll: Int? = null, val expanded: Boolean = false)
    private data class OrbitKey(val tle: Tle, val observer: ObserverPosition)
    private class Card(val track: PassTrack, val countdown: TextView, val progress: ProgressBar, val view: View)

    private val worker = Executors.newSingleThreadExecutor()
    private val audioWorker = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var preferences: SharedPreferences
    private lateinit var store: SatelliteStore
    private lateinit var status: TextView
    private lateinit var countdown: TextView
    private lateinit var countdownName: TextView
    private lateinit var content: FrameLayout
    private lateinit var navigation: LinearLayout
    private val pages = HashMap<Page, ScrollView>()
    private var page = Page.PASSES
    private var catalog: List<Tle> = emptyList()
    private var transmitters: Map<Int, List<Transmitter>> = emptyMap()
    private val selected = LinkedHashSet<Int>()
    private var passes: List<PassTrack> = emptyList()
    private val cards = ArrayList<Card>()
    private var dirty = true
    /** When the list on the screen was calculated; 0 while there is none. */
    private var computedAt = 0L
    private var passesShown = PASSES_SHOWN
    private var opened: PassTrack? = null
    private var liveRadar: PassRadarView? = null
    private var liveStatus: TextView? = null
    private var moreExpanded = false
    private var pendingScroll: Int? = null
    private var touching = false
    private var redrawPasses = false
    private var passesDrawnAt = 0L
    private var openRequest: OpenRequest? = null
    private var liveCountdown: TextView? = null
    private var liveValues: TextView? = null
    private var liveRange: TextView? = null
    private var liveHeadingNote: TextView? = null
    private var livePoint: TextView? = null
    private var liveModes: LinearLayout? = null
    private var liveSummary: TextView? = null
    private var liveActions: LinearLayout? = null
    private var liveHelp: TextView? = null
    private var liveSstv: LinearLayout? = null
    private var sstvTab = false
    private val liveTransmitters = ArrayList<Pair<Transmitter, TextView>>()
    private var pointer: PointingSensor? = null
    private var sensorsAvailable = false
    private var aiming = false
    private var deviceAzimuth: Double? = null
    private var deviceElevation: Double? = null
    private var sensorAccuracy = SensorManager.SENSOR_STATUS_ACCURACY_HIGH
    private var updating = false
    /** Counts live-view refreshes; host tests use it to prove updates stop in onPause. */
    @Volatile internal var liveTicks = 0
        private set
    private lateinit var map: WorldMapView
    private lateinit var mapInfo: TextView
    private var mapSelected: Int? = null
    private var pendingExport: File? = null
    private var pendingCalendar: List<PassTrack> = emptyList()
    private var liveDx: TextView? = null
    private var liveDxWindow: TextView? = null
    private var dxStation: ObserverPosition? = null
    private var dxLocator = ""
    private var dxBusy = false
    private var dxLastMs = 0L
    private var ticks = 0
    private var downloading = false
    private var refreshingMap = false
    @Volatile private var generation = 0
    // Worker thread only: one Rhino context for every satellite.
    private var engine: OrbitalEngine? = null
    private val orbits = HashMap<OrbitKey, SatelliteOrbit>()
    private val ticker = object : Runnable {
        override fun run() {
            tick()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        preferences = getSharedPreferences("satellite-observer", MODE_PRIVATE)
        store = SatelliteStore(File(filesDir, "satellites"))
        preferences.getString("selected", null)?.split(',')?.mapNotNull { it.toIntOrNull() }?.let { selected.addAll(it) }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colors.background)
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
        val gutter = Brand.dp(this, 16)
        root.addView(Brand.row(this,
            ImageView(this).apply {
                setImageResource(R.drawable.bricohams_logo)
                contentDescription = getString(R.string.app_name)
                Brand.logoPlate(this)
                layoutParams = LinearLayout.LayoutParams(Brand.dp(this@SatelliteActivity, 52), Brand.dp(this@SatelliteActivity, 52))
            },
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                setPadding(Brand.dp(this@SatelliteActivity, 12), 0, 0, 0)
                addView(Brand.text(this@SatelliteActivity, 20f, bold = true).apply { setText(R.string.satellite_title) })
                status = Brand.text(this@SatelliteActivity, 14f, colors.muted)
                addView(status)
            }).apply { setPadding(gutter, gutter, gutter, Brand.dp(this@SatelliteActivity, 8)) })
        val banner = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = Brand.rounded(this@SatelliteActivity, colors.surface, 20)
            setPadding(gutter, Brand.dp(this@SatelliteActivity, 10), gutter, Brand.dp(this@SatelliteActivity, 10))
            countdown = Brand.text(this@SatelliteActivity, 34f, colors.accent, bold = true).apply { gravity = Gravity.CENTER; tabular() }
            countdownName = Brand.text(this@SatelliteActivity, 14f, colors.muted).apply { gravity = Gravity.CENTER }
            addView(countdown); addView(countdownName)
            isClickable = true; isFocusable = true
            setOnClickListener { nextPass()?.let { openPass(it) } }
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                .apply { setMargins(gutter, 0, gutter, Brand.dp(this@SatelliteActivity, 8)) }
        }
        root.addView(banner)
        content = FrameLayout(this)
        root.addView(content, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(Brand.dp(this@SatelliteActivity, 8), Brand.dp(this@SatelliteActivity, 6), Brand.dp(this@SatelliteActivity, 8),
                Brand.dp(this@SatelliteActivity, 8))
        }
        root.addView(navigation)
        map = WorldMapView(this).apply {
            onSelect = { mapSelected = it; refreshMap() }
            contentDescription = getString(R.string.satellite_map_description)
        }
        mapInfo = Brand.text(this, 14f)
        audioWorker.execute {
            try {
                val land = WorldMap.parseLand(assets.open("world-land-110m.txt").bufferedReader().use { it.readText() })
                runOnUiThread { if (!isDestroyed) map.land = land }
            } catch (error: IOException) { report(error) }
            catch (error: IllegalArgumentException) { report(error) }
        }
        setContentView(root)
        loadCatalog()
        val requested = intent.getStringExtra(EXTRA_OPEN_PLAN)?.let {
            try { SatellitePlanJson.decode(it) } catch (error: IllegalArgumentException) { report(error); null }
        }
        val restoredPage = savedInstanceState?.getString(STATE_PAGE)?.let { runCatching { Page.valueOf(it) }.getOrNull() }
        openRequest = when {
            requested != null -> null
            savedInstanceState != null -> if (restoredPage == Page.DETAIL && savedInstanceState.containsKey(STATE_NORAD))
                OpenRequest(savedInstanceState.getInt(STATE_NORAD), savedInstanceState.getLong(STATE_AOS),
                    savedInstanceState.getInt(STATE_SCROLL, 0), savedInstanceState.getBoolean(STATE_MORE)) else null
            intent.hasExtra(EXTRA_OPEN_NEXT_NORAD) && intent.hasExtra(EXTRA_OPEN_NEXT_AOS) ->
                OpenRequest(intent.getIntExtra(EXTRA_OPEN_NEXT_NORAD, 0), intent.getLongExtra(EXTRA_OPEN_NEXT_AOS, 0L))
            else -> null
        }
        show(when {
            observer() == null && requested == null -> Page.MAP
            restoredPage != null && restoredPage != Page.DETAIL -> restoredPage
            else -> Page.PASSES
        })
        requested?.let { openPass(PassTrack(it, emptyList())) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.hasExtra(EXTRA_OPEN_NEXT_NORAD) && intent.hasExtra(EXTRA_OPEN_NEXT_AOS)) {
            openRequest = OpenRequest(intent.getIntExtra(EXTRA_OPEN_NEXT_NORAD, 0), intent.getLongExtra(EXTRA_OPEN_NEXT_AOS, 0L))
            dirty = true
            show(Page.PASSES)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(STATE_PAGE, page.name)
        outState.putBoolean(STATE_MORE, moreExpanded)
        outState.putInt(STATE_SCROLL, if (page == Page.DETAIL) pendingScroll ?: 0 else pages[Page.PASSES]?.scrollY ?: 0)
        opened?.takeIf { page == Page.DETAIL }?.let {
            outState.putInt(STATE_NORAD, it.plan.tle.norad)
            outState.putLong(STATE_AOS, it.plan.pass.aos.time)
        }
    }

    @Deprecated("Platform callback")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (page == Page.DETAIL) show(Page.PASSES) else super.onBackPressed()
    }

    /** Opens the requested pass if the fresh list still has it; otherwise stays on the list with a short note. */
    private fun applyOpenRequest(last: Boolean) {
        val request = openRequest ?: return
        val match = passes.firstOrNull {
            it.plan.tle.norad == request.norad && Math.abs(it.plan.pass.aos.time - request.aosMs) <= AOS_TOLERANCE_MS
        }
        if (match == null && !last) return
        openRequest = null
        if (match == null) status.setText(R.string.pass_gone)
        else if (page == Page.PASSES) openPass(match, request.scroll, request.expanded)
    }
    /** After the first day ([last] false) only a requested pass that is already there is opened. */
    private fun finishRecompute(list: List<PassTrack>, last: Boolean) {
        val encoded = encodeNextPass(list, System.currentTimeMillis())
        preferences.edit().apply { if (encoded == null) remove(PREF_NEXT_PASS) else putString(PREF_NEXT_PASS, encoded) }.apply()
        applyOpenRequest(last)
    }

    /** Rebuilding the list under the finger loses the tap: wait until the finger is up. */
    override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean {
        if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) touching = true
        val handled = super.dispatchTouchEvent(event)
        if (event.actionMasked == android.view.MotionEvent.ACTION_UP || event.actionMasked == android.view.MotionEvent.ACTION_CANCEL)
            window.decorView.post { // after the click, which the card posts as well
                touching = false
                if (redrawPasses) { redrawPasses = false; if (page == Page.PASSES) renderPasses() }
            }
        return handled
    }

    private fun page(key: Page, build: LinearLayout.() -> Unit) {
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val gutter = Brand.dp(this@SatelliteActivity, 16)
            setPadding(gutter, 0, gutter, gutter)
            build()
        }
        val scroll = pages.getOrPut(key) { ScrollView(this).apply { isFillViewport = true } }
        scroll.removeAllViews()
        scroll.addView(body)
    }
    private fun show(target: Page) {
        if (target != Page.SETTINGS) cancelGps()
        if (target == Page.PASSES && dirty) recompute()
        page = target
        when (target) {
            Page.PASSES -> renderPasses()
            Page.MAP -> renderMap()
            Page.SATELLITES -> renderSatellites("")
            Page.SETTINGS -> renderSettings()
            Page.DETAIL -> Unit
        }
        content.removeAllViews()
        content.addView(pages.getValue(target))
        if (target == Page.PASSES) pendingScroll?.let { y ->
            pendingScroll = null
            val list = pages.getValue(target)
            list.post { list.scrollTo(0, y) }
        }
        navigation.removeAllViews()
        for ((key, label) in listOf(Page.PASSES to R.string.satellite_tab_passes, Page.MAP to R.string.satellite_tab_map,
            Page.SATELLITES to R.string.satellite_tab_satellites, Page.SETTINGS to R.string.satellite_tab_settings)) {
            navigation.addView(Brand.chip(this, getString(label), key == target || (target == Page.DETAIL && key == Page.PASSES)) { show(key) }.apply {
                // One line whatever the font size of the phone: a tab name must not break inside a word.
                maxLines = 1
                setPadding(Brand.dp(context, 6), paddingTop, Brand.dp(context, 6), paddingBottom)
                compoundDrawablePadding = Brand.dp(context, 2)
                setAutoSizeTextTypeUniformWithConfiguration(9, 16, 1, android.util.TypedValue.COMPLEX_UNIT_SP)
            })
        }
        syncSensor()
        tick()
    }

    private fun loadCatalog() {
        try {
            catalog = store.catalog()
            transmitters = store.transmitters().groupBy { it.norad }
        } catch (error: IllegalArgumentException) {
            catalog = emptyList(); transmitters = emptyMap()
            report(error)
        } catch (error: IOException) {
            catalog = emptyList(); transmitters = emptyMap()
            report(error)
        }
        if (!preferences.contains("selected") && catalog.isNotEmpty()) {
            selected.addAll(catalog.map { it.norad }.filter(::receivable).ifEmpty { catalog.map { it.norad }.take(20) })
            saveSelection()
        }
        selected.retainAll(catalog.map { it.norad }.toSet())
        generation++
        passes = emptyList()
        dirty = true
    }
    private fun receivable(norad: Int) = transmitters[norad].orEmpty().any { it.tunable }
    private fun modeFilter(): Set<String> = preferences.getStringSet(PREF_MODES, emptySet()).orEmpty()
    /** Satellites with a transmitter in one of the chosen modes; every satellite when no mode is chosen. */
    private fun filtered(): List<Tle> = modeFilter().let { modes ->
        if (modes.isEmpty()) catalog else catalog.filter { tle -> transmitters[tle.norad].orEmpty().any { it.mode in modes } }
    }
    private fun chosenSatellites() = filtered().filter { it.norad in selected }
    private fun saveSelection() {
        preferences.edit().putString("selected", selected.joinToString(",")).apply()
        generation++
        passes = emptyList()
        dirty = true
    }
    private fun observer(): ObserverPosition? = try {
        ObserverPosition(preferences.getString("latitude", "")!!.toDouble(), preferences.getString("longitude", "")!!.toDouble(),
            preferences.getString("height", "0")!!.toDouble()).validated()
    } catch (error: NumberFormatException) { null } catch (error: IllegalArgumentException) { null }
    private fun minimum() = preferences.getString("minimum", "10")?.toDoubleOrNull()?.takeIf { it in 0.0..60.0 } ?: 10.0

    private fun hours() = preferences.getString("hours", null)?.toIntOrNull()?.takeIf { it in 1..MAX_HOURS } ?: 24

    private fun orbit(tle: Tle, observer: ObserverPosition): SatelliteOrbit {
        val shared = engine ?: OrbitalEngine(assets.open("satellite-6.0.1.js").bufferedReader().use { it.readText() },
            assets.open("orbital-engine.js").bufferedReader().use { it.readText() }).also { engine = it }
        if (orbits.size > 400) orbits.clear()
        return orbits.getOrPut(OrbitKey(tle, observer)) { SatelliteOrbit(tle, observer, shared) }
    }

    /** A first calculation still running: an empty list does not mean yet that there are no passes. */
    private var computing = false

    /** [refresh] keeps the present list, its length and its scroll until the new one is complete. */
    private fun recompute() = recompute(refresh = false)
    private fun recompute(refresh: Boolean) {
        dirty = false
        computedAt = 0L
        computing = false
        val observer = observer()
        val chosen = chosenSatellites()
        val token = ++generation
        if (!refresh) {
            passes = emptyList()
            passesShown = PASSES_SHOWN
        }
        fun noPasses(message: Int) {
            preferences.edit().remove(PREF_NEXT_PASS).apply()
            status.setText(message)
            if (openRequest != null) { openRequest = null; status.setText(R.string.pass_gone) }
        }
        when {
            catalog.isEmpty() -> { noPasses(R.string.satellite_no_catalog); return }
            observer == null -> { noPasses(R.string.satellite_no_observer); return }
            chosen.isEmpty() -> { noPasses(noneChosen()); return }
        }
        computing = true
        val position = requireNotNull(observer)
        val minimum = minimum()
        val now = System.currentTimeMillis()
        if (!refresh) status.text = getString(R.string.satellite_progress, 0, chosen.size)
        val hours = hours()
        val days = (hours + 23) / 24
        val found = LinkedHashMap<Tle, List<SatellitePass>>()
        val errors = LinkedHashMap<Tle, String>()
        /** One satellite for one day of the period; a prediction never goes past the seven days its TLE is valid for. */
        fun predict(tle: Tle, day: Int) {
            if (tle in errors) return
            try {
                val orbit = orbit(tle, position)
                val start = now + day * 24 * HOUR_MS
                val valid = ((orbit.epoch + TLE_LIFE_MS - start) / HOUR_MS).toInt()
                if (day > 0 && valid < 1) return
                val passes = orbit.predict(start, minOf(24, hours - day * 24, maxOf(1, valid)), minimum)
                found[tle] = SatellitePasses.join(found[tle].orEmpty(), passes)
            } catch (error: IllegalArgumentException) {
                errors[tle] = "${tle.name}: ${errorText(error)}"
            } catch (error: IOException) {
                errors[tle] = "${tle.name}: ${errorText(error)}"
            }
        }
        fun publish(day: Int, done: Int) {
            val snapshot = found.flatMap { (tle, list) ->
                val downlink = defaultDownlink(tle.norad)
                list.map { PassTrack(SatellitePlan(tle, position, downlink, it), emptyList()) }
            }.sortedBy { it.plan.pass.aos.time }
            val failures = errors.values.toList()
            runOnUiThread {
                if (token == generation && !isDestroyed) {
                    val dayDone = done == chosen.size
                    val allDone = dayDone && day == days - 1
                    if (allDone) computedAt = now
                    if (refresh && !allDone) return@runOnUiThread
                    passes = snapshot
                    if (allDone) computing = false
                    status.text = when {
                        allDone -> getString(R.string.satellite_results, snapshot.size, chosen.size, failures.size, failures.firstOrNull() ?: "")
                        days == 1 -> getString(R.string.satellite_progress, done, chosen.size)
                        else -> getString(R.string.satellite_progress_days, day + 1, days, done, chosen.size)
                    }
                    // Cards just rebuilt have no place on the screen yet and miss taps, so not for every satellite.
                    if (page == Page.PASSES && (allDone || day == 0 && dayDone || cards.isEmpty() && snapshot.isNotEmpty() ||
                            android.os.SystemClock.uptimeMillis() - passesDrawnAt >= PASS_REDRAW_MS)) {
                        if (touching) redrawPasses = true else if (refresh) redrawInPlace() else renderPasses()
                    }
                    if (allDone || day == 0 && dayDone) finishRecompute(snapshot, allDone)
                }
            }
        }
        // Queued satellite by satellite so that opening a pass or the map is not held up.
        fun queue(day: Int, index: Int) {
            if (day == days || token != generation) return
            try {
                worker.execute {
                    if (token != generation) return@execute
                    predict(chosen[index], day)
                    // After the first day the list only has to be rebuilt now and then: sorting it for every satellite would cost more than the orbits.
                    if (day == 0 || index == chosen.lastIndex || index % 10 == 9) publish(day, index + 1)
                    if (index == chosen.lastIndex) queue(day + 1, 0) else queue(day, index + 1)
                }
            } catch (_: java.util.concurrent.RejectedExecutionException) {
                // The screen was closed.
            }
        }
        queue(0, 0)
    }
    private fun noneChosen() = if (selected.isEmpty() || modeFilter().isEmpty()) R.string.satellite_none_selected else R.string.satellite_mode_filter_none
    private fun defaultDownlink(norad: Int) = preferences.getLong("downlink-$norad", 0).takeIf { it > 0 }
        ?: transmitters[norad].orEmpty().filter { it.tunable }.let { list -> list.firstOrNull { it.mode.startsWith("FM") } ?: list.firstOrNull() }?.downlinkHz
        ?: DEFAULT_DOWNLINK

    private fun TextView.tabular() { fontFeatureSettings = "tnum" }
    private fun TextView.markHeading() { if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true }

    private fun nextPass(): PassTrack? = System.currentTimeMillis().let { now -> passes.firstOrNull { it.plan.pass.los.time > now } }

    private fun redrawInPlace() {
        val scroll = pages[Page.PASSES]?.scrollY ?: 0
        renderPasses()
        pages[Page.PASSES]?.let { it.post { it.scrollTo(0, scroll) } }
    }
    /** Passes that ended leave the list, and an hour-old list is calculated again so that new ones come in at the end. */
    private fun keepPassesCurrent(now: Long) {
        if (page != Page.PASSES || touching) return
        val ended = cards.filter { it.track.plan.pass.los.time <= now }
        for (card in ended) (card.view.parent as? android.view.ViewGroup)?.removeView(card.view)
        cards.removeAll(ended)
        if (ended.isNotEmpty() && cards.isEmpty()) renderPasses()
        if (!computing && computedAt > 0 && now - computedAt >= HOUR_MS) recompute(refresh = true)
    }
    private fun renderPasses() {
        cards.clear()
        page(Page.PASSES) {
            val now = System.currentTimeMillis()
            addView(Brand.button(this@SatelliteActivity, getString(R.string.geo_title)) {
                startActivity(Intent(this@SatelliteActivity, GeoPointingActivity::class.java))
            }.apply { contentDescription = getString(R.string.geo_open_description) })
            val all = passes.filter { it.plan.pass.los.time > now }
            val upcoming = all.take(passesShown)
            if (upcoming.isEmpty() && computing) {
                // The status line above already shows the progress.
            } else if (upcoming.isEmpty()) {
                addView(Brand.text(this@SatelliteActivity, 15f, colors.muted).apply {
                    setText(when {
                        catalog.isEmpty() -> R.string.satellite_no_catalog
                        observer() == null -> R.string.satellite_no_observer
                        chosenSatellites().isEmpty() -> noneChosen()
                        else -> R.string.satellite_no_passes
                    })
                    setPadding(0, Brand.dp(this@SatelliteActivity, 24), 0, 0)
                })
                // Also with a catalogue: an out-of-date one gives no passes either.
                addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_download), true) { download() })
            } else {
                addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_export_calendar)) {
                    pendingCalendar = upcoming
                    startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE); type = "text/calendar"; putExtra(Intent.EXTRA_TITLE, "radicodex-pases.ics")
                    }, REQUEST_CALENDAR)
                }.apply { contentDescription = getString(R.string.satellite_export_calendar_description) })
            }
            for (track in upcoming) {
                val pass = track.plan.pass
                val zone = SatellitePasses.zone(this@SatelliteActivity)
                val clock = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT).withZone(zone)
                val day = DateTimeFormatter.ofPattern(if (zone == ZoneOffset.UTC) "EEE dd/MM 'UTC'" else "EEE dd/MM", resources.configuration.locales[0]).withZone(zone)
                val card = Brand.card(this@SatelliteActivity).apply {
                    isClickable = true; isFocusable = true
                    contentDescription = SatellitePasses.card(track, now, zone, this@SatelliteActivity)
                    setOnClickListener { openPass(track) }
                }
                card.addView(Brand.row(this@SatelliteActivity,
                    Brand.text(this@SatelliteActivity, 15f, colors.accent, true).apply { text = String.format(Locale.ROOT, "%d", track.plan.tle.norad) },
                    Brand.text(this@SatelliteActivity, 15f, bold = true).apply {
                        text = track.plan.tle.name
                        setPadding(Brand.dp(this@SatelliteActivity, 8), 0, 0, 0)
                        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                    },
                    Brand.text(this@SatelliteActivity, 15f, colors.accent, true).apply {
                        text = String.format(Locale.ROOT, "%.0f°", pass.maximum.elevation)
                    }))
                card.addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply {
                    text = getString(R.string.satellite_card_times, day.format(Instant.ofEpochMilli(pass.aos.time)),
                        clock.format(Instant.ofEpochMilli(pass.aos.time)), clock.format(Instant.ofEpochMilli(pass.los.time)),
                        pass.aos.azimuth, pass.los.azimuth)
                })
                val modes = transmitters[track.plan.tle.norad]?.map { it.mode }?.distinct()?.take(3)?.joinToString(" · ") ?: ""
                val remaining = Brand.text(this@SatelliteActivity, 13f).apply { tabular() }
                card.addView(Brand.row(this@SatelliteActivity, remaining.apply {
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                }, Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { text = modes }))
                val bar = ProgressBar(this@SatelliteActivity, null, android.R.attr.progressBarStyleHorizontal).apply {
                    max = 1000
                    progressTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                }
                card.addView(bar)
                cards.add(Card(track, remaining, bar, card))
                addView(card)
            }
            if (all.size > upcoming.size) addView(Brand.button(this@SatelliteActivity,
                getString(R.string.satellite_more_passes, upcoming.size, all.size)) {
                passesShown += PASSES_SHOWN
                redrawInPlace()
            })
        }
        passesDrawnAt = android.os.SystemClock.uptimeMillis()
        tick()
    }

    private fun openPass(track: PassTrack, restoreScroll: Int? = null, expanded: Boolean = false) {
        pendingScroll = restoreScroll ?: if (page == Page.PASSES) pages[Page.PASSES]?.scrollY else pendingScroll
        moreExpanded = expanded
        opened = track
        liveTransmitters.clear()
        deviceAzimuth = null; deviceElevation = null
        sstvTab = false
        sensorsAvailable = PointingSensor.supported(this)
        aiming = sensorsAvailable
        val tle = track.plan.tle
        page(Page.DETAIL) {
            addView(Brand.row(this@SatelliteActivity,
                Brand.chip(this@SatelliteActivity, getString(R.string.satellite_back), false) { show(Page.PASSES) },
                Brand.text(this@SatelliteActivity, 17f, bold = true).apply {
                                    text = getString(R.string.pass_detail_header, tle.name, tle.norad)
                    setPadding(Brand.dp(this@SatelliteActivity, 10), 0, 0, 0)
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 3f)
                }))
            val modeList = transmitters[tle.norad].orEmpty()
            liveStatus = Brand.text(this@SatelliteActivity, 16f, colors.accent, true).apply {
                setPadding(0, Brand.dp(this@SatelliteActivity, 8), 0, 0); markHeading()
            }.also { addView(it) }
            liveCountdown = Brand.text(this@SatelliteActivity, 34f, colors.accent, bold = true).apply { tabular() }.also { addView(it) }
            // Above the radar, so that it is on screen without scrolling; two lines always, so that the radar does not jump.
            livePoint = Brand.text(this@SatelliteActivity, 22f, colors.accent, true).apply {
                minLines = 2
                setPadding(0, Brand.dp(this@SatelliteActivity, 8), 0, Brand.dp(this@SatelliteActivity, 8))
            }.also { addView(it) }
            val view = PassRadarView(this@SatelliteActivity).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
                cardinals = getString(R.string.live_cardinals).split(',').toTypedArray()
                this.track = opened?.track.orEmpty()
                eclipsed = opened?.let { PassSky.eclipseFlags(it.track, it.plan.observer) }.orEmpty()
                legendSunlit = getString(R.string.pass_legend_sunlit)
                legendShadow = getString(R.string.pass_legend_shadow)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                    .apply { topMargin = Brand.dp(this@SatelliteActivity, 8); bottomMargin = Brand.dp(this@SatelliteActivity, 8) }
            }
            liveRadar = view
            addView(view)
            liveHeadingNote = Brand.text(this@SatelliteActivity, 13f, colors.muted).also { addView(it) }
            liveModes = Brand.row(this@SatelliteActivity).also { addView(it) }
            buildModeChips()
            liveValues = Brand.text(this@SatelliteActivity, 22f, bold = true).apply { tabular() }.also { addView(it) }
            liveRange = Brand.text(this@SatelliteActivity, 15f, colors.muted).apply { tabular() }.also { addView(it) }
            addView(Brand.card(this@SatelliteActivity).apply {
                addView(Brand.text(this@SatelliteActivity, 16f, colors.accent, true).apply { setText(R.string.pass_radio_title); markHeading() })
                if (modeList.isEmpty()) addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.satellite_no_downlinks) })
                for (transmitter in modeList) {
                    val row = Brand.text(this@SatelliteActivity, 14f).apply {
                        setPadding(0, Brand.dp(this@SatelliteActivity, 6), 0, Brand.dp(this@SatelliteActivity, 6)); tabular()
                    }
                    liveTransmitters.add(Pair(transmitter, row))
                    addView(row)
                }
                if (ProfileStore.load(this@SatelliteActivity).radio == ProfileRadio.RTS10) {
                    addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.pass_radio_rts10_note) })
                }
            }.apply { (layoutParams as LinearLayout.LayoutParams).topMargin = Brand.dp(this@SatelliteActivity, 8) })
            // No CAT/rig tracking session is started from this screen (SatelliteTracking runs inside CatActivity), so
            // there is no status or "stop tracking" control to show here.
            val more = LinearLayout(this@SatelliteActivity).apply { orientation = LinearLayout.VERTICAL }
            val toggle = Brand.button(this@SatelliteActivity, "", false) {}
            fun syncMore() {
                more.visibility = if (moreExpanded) View.VISIBLE else View.GONE
                val label = getString(if (moreExpanded) R.string.pass_more_hide else R.string.pass_more_show)
                toggle.text = label
                toggle.contentDescription = label
            }
            toggle.setOnClickListener { moreExpanded = !moreExpanded; syncMore() }
            syncMore()
            addView(toggle)
            addView(more)
            liveSummary = Brand.text(this@SatelliteActivity, 13f, colors.muted).apply {
                val pass = track.plan.pass
                text = getString(R.string.pass_summary,
                    DateTimeFormatter.ofPattern(if (SatellitePasses.zone(this@SatelliteActivity) == ZoneOffset.UTC) "dd/MM HH:mm:ss 'UTC'" else "dd/MM HH:mm:ss", Locale.ROOT)
                        .withZone(SatellitePasses.zone(this@SatelliteActivity)).format(Instant.ofEpochMilli(pass.aos.time)),
                    pass.maximum.rangeKm, pass.maximum.elevation, pass.aos.azimuth, pass.los.azimuth)
            }.also { more.addView(it) }
            liveDx = null; liveDxWindow = null; dxStation = null; dxBusy = false; dxLastMs = 0L
            dxLocator = preferences.getString("dx-locator", "").orEmpty()
            if (Maidenhead.isValid(dxLocator)) {
                val place = Maidenhead.toLatLon(dxLocator)
                val station = try { ObserverPosition(place.latitude, place.longitude, 0.0).validated() } catch (error: IllegalArgumentException) { null }
                if (station != null) {
                    dxStation = station
                    liveDx = Brand.text(this@SatelliteActivity, 15f, colors.accent, true).apply {
                        visibility = View.GONE
                    }.also { more.addView(it) }
                    liveDxWindow = Brand.text(this@SatelliteActivity, 14f, colors.muted).apply {
                        visibility = View.GONE
                    }.also { more.addView(it) }
                    computeMutualWindow(track, station)
                }
            }
            liveActions = Brand.row(this@SatelliteActivity).also { more.addView(it) }
            liveHelp = Brand.text(this@SatelliteActivity, 13f).apply {
                setText(R.string.pass_help_text); visibility = View.GONE
                setPadding(Brand.dp(this@SatelliteActivity, 8), Brand.dp(this@SatelliteActivity, 8), Brand.dp(this@SatelliteActivity, 8), Brand.dp(this@SatelliteActivity, 8))
            }.also { more.addView(it) }
            buildPassActions()
            val transceivers = LinearLayout(this@SatelliteActivity).apply { orientation = LinearLayout.VERTICAL }
            val sstvBox = LinearLayout(this@SatelliteActivity).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
            liveSstv = sstvBox
            val tabs = Brand.row(this@SatelliteActivity)
            fun showTabs() {
                tabs.removeAllViews()
                for (sstv in listOf(false, true)) {
                    tabs.addView(Brand.chip(this@SatelliteActivity,
                        getString(if (sstv) R.string.pass_tab_sstv else R.string.pass_tab_transceivers), sstv == sstvTab) {
                        sstvTab = sstv
                        transceivers.visibility = if (sstv) View.GONE else View.VISIBLE
                        sstvBox.visibility = if (sstv) View.VISIBLE else View.GONE
                        if (sstv) buildSstv(track, sstvBox)
                        showTabs()
                    })
                }
            }
            showTabs()
            more.addView(tabs)
            more.addView(transceivers)
            more.addView(sstvBox)
            transceivers.apply {
            addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { text = SatellitePasses.detail(track, 0, this@SatelliteActivity, SatellitePasses.zone(this@SatelliteActivity)).substringBeforeLast('\n') })
            addView(Brand.text(this@SatelliteActivity, 16f, colors.accent, true).apply {
                setText(R.string.satellite_downlinks); setPadding(0, Brand.dp(this@SatelliteActivity, 12), 0, 0); markHeading()
            })
            val manual = EditText(this@SatelliteActivity).apply {
                id = R.id.satellite_downlink
                setHint(R.string.satellite_manual_downlink)
                setTextColor(colors.text); setHintTextColor(colors.muted)
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            }
            val group = RadioGroup(this@SatelliteActivity)
            val list = transmitters[tle.norad].orEmpty().filter { it.tunable }
            list.forEachIndexed { index, transmitter ->
                group.addView(RadioButton(this@SatelliteActivity).apply {
                    id = View.generateViewId()
                    tag = transmitter.downlinkHz
                    setTextColor(colors.text)
                    buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                    text = String.format(Locale.ROOT, "%.4f MHz  %s  %s", transmitter.downlinkHz / 1e6, transmitter.mode, transmitter.description)
                    minHeight = Brand.dp(this@SatelliteActivity, 48)
                    isChecked = transmitter.downlinkHz == track.plan.downlinkHz || (index == 0 && list.none { it.downlinkHz == track.plan.downlinkHz })
                })
            }
            if (list.isEmpty()) {
                addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.satellite_no_downlinks) })
                manual.setText(String.format(Locale.ROOT, "%.5f", track.plan.downlinkHz / 1e6))
            }
            addView(group); addView(manual)
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_open_cat), true) {
                try {
                    val typed = manual.text.toString().trim()
                    val downlink = if (typed.isNotEmpty()) typed.toBigDecimal().movePointRight(6).longValueExact()
                        else group.findViewById<RadioButton>(group.checkedRadioButtonId)?.tag as? Long
                        ?: throw LocalizedArgumentException(UiText(R.string.err_downlink_choose))
                    requireUi(downlink % 10 == 0L && CatProtocol.inBand(downlink / 10)) { UiText(R.string.err_downlink_band) }
                    requireUi(System.currentTimeMillis() < track.plan.pass.los.time) { UiText(R.string.err_pass_ended) }
                    preferences.edit().putLong("downlink-${tle.norad}", downlink).apply()
                    startActivity(Intent(this@SatelliteActivity, CatActivity::class.java)
                        .putExtra("satellite-plan", SatellitePlanJson.encode(track.plan.copy(downlinkHz = downlink))))
                } catch (error: NumberFormatException) { report(error) }
                catch (error: ArithmeticException) { report(error) }
                catch (error: IllegalArgumentException) { report(error) }
            })
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_open_rig_cat), false) {
                try {
                    val typed = manual.text.toString().trim()
                    val downlink = if (typed.isNotEmpty()) typed.toBigDecimal().movePointRight(6).longValueExact()
                        else group.findViewById<RadioButton>(group.checkedRadioButtonId)?.tag as? Long
                        ?: throw LocalizedArgumentException(UiText(R.string.err_downlink_choose))
                    requireUi(downlink % 10 == 0L && CatProtocol.inBand(downlink / 10)) { UiText(R.string.err_downlink_band) }
                    requireUi(System.currentTimeMillis() < track.plan.pass.los.time) { UiText(R.string.err_pass_ended) }
                    val array = org.json.JSONArray(list.map { it.toJson() })
                    startActivity(Intent(this@SatelliteActivity, RigActivity::class.java)
                        .putExtra(RigActivity.EXTRA_PLAN, SatellitePlanJson.encode(track.plan.copy(downlinkHz = downlink)))
                        .putExtra(RigActivity.EXTRA_TRANSMITTERS, array.toString()))
                } catch (error: NumberFormatException) { report(error) }
                catch (error: ArithmeticException) { report(error) }
                catch (error: IllegalArgumentException) { report(error) }
            })
            addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.satellite_cat_hint) })
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_open_rt950), false) {
                try {
                    requireUi(System.currentTimeMillis() < track.plan.pass.los.time) { UiText(R.string.err_pass_ended) }
                    val array = org.json.JSONArray(list.map { it.toJson() })
                    startActivity(Intent(this@SatelliteActivity, Rt950Activity::class.java)
                        .putExtra(Rt950Activity.EXTRA_PLAN, SatellitePlanJson.encode(track.plan))
                        .putExtra(Rt950Activity.EXTRA_TRANSMITTERS, array.toString()))
                } catch (error: IllegalArgumentException) { report(error) }
            })
            if (ProfileStore.load(this@SatelliteActivity).radio == ProfileRadio.RT950_FERRITE)
                addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_open_ferrite), true) {
                    try {
                        val typed = manual.text.toString().trim()
                        val downlink = if (typed.isNotEmpty()) typed.toBigDecimal().movePointRight(6).longValueExact()
                            else group.findViewById<RadioButton>(group.checkedRadioButtonId)?.tag as? Long ?: track.plan.downlinkHz
                        startActivity(Intent(this@SatelliteActivity, FerriteSatelliteActivity::class.java)
                            .putExtra(FerriteSatelliteActivity.EXTRA_TLE, "${tle.name}\n${tle.line1}\n${tle.line2}")
                            .putExtra(FerriteSatelliteActivity.EXTRA_DOWN, downlink)
                            .putExtra(FerriteSatelliteActivity.EXTRA_LOS, track.plan.pass.los.time)
                            .putExtra(FerriteSatelliteActivity.EXTRA_UP, list.firstOrNull { it.downlinkHz == downlink && it.uplinkHz != null }?.uplinkHz ?: 0L))
                    } catch (error: NumberFormatException) { report(error) }
                    catch (error: ArithmeticException) { report(error) }
                })
            addView(Brand.button(this@SatelliteActivity, getString(R.string.rotor_open), false) {
                val current = track.plan.downlinkHz
                val downlink = if (current % 10 == 0L && CatProtocol.inBand(current / 10)) current else DEFAULT_DOWNLINK
                startActivity(Intent(this@SatelliteActivity, RotorActivity::class.java)
                    .putExtra(RotorActivity.EXTRA_PLAN, SatellitePlanJson.encode(track.plan.copy(downlinkHz = downlink))))
            })
            addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.rotor_hint) })
            }
        }
        show(Page.DETAIL)
        if (track.track.isEmpty()) {
            val token = generation
            worker.execute {
                try {
                    val orbit = orbit(track.plan.tle, track.plan.observer)
                    val sampled = track.copy(track = PassPointing.sampleTrack(track.plan.pass) { orbit.look(it) })
                    runOnUiThread {
                        if (!isDestroyed && token == generation) {
                            passes = passes.map { if (it == track) sampled else it }
                            if (opened == track) { opened = sampled; liveRadar?.track = sampled.track; liveRadar?.eclipsed = PassSky.eclipseFlags(sampled.track, sampled.plan.observer); tick() }
                        }
                    }
                } catch (error: IllegalArgumentException) { report(error) }
                catch (error: IOException) { report(error) }
            }
        }
    }

    private fun renderMap() {
        page(Page.MAP) {
            (map.parent as? LinearLayout)?.removeView(map)
            (mapInfo.parent as? LinearLayout)?.removeView(mapInfo)
            addView(map)
            addView(mapInfo.apply { setPadding(0, Brand.dp(this@SatelliteActivity, 10), 0, 0) })
            addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply { setText(R.string.satellite_map_hint) })
            if (observer() == null) addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_no_observer)) {
                show(Page.SETTINGS)
            })
            if (catalog.isEmpty()) addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_download), true) { download() })
        }
        refreshMap()
    }
    private fun refreshMap() {
        if (refreshingMap) return
        val observer = observer()
        map.observer = observer
        val chosen = chosenSatellites()
        if (chosen.isEmpty()) {
            map.satellites = emptyList()
            map.selected = null
            mapInfo.setText(if (catalog.isEmpty()) R.string.satellite_no_catalog else noneChosen())
            return
        }
        val focus = mapSelected?.takeIf { norad -> chosen.any { it.norad == norad } } ?: nextPass()?.plan?.tle?.norad ?: chosen.first().norad
        val token = generation
        refreshingMap = true
        worker.execute {
            val now = System.currentTimeMillis()
            val errors = ArrayList<String>()
            val points = chosen.mapNotNull { tle ->
                try {
                    // Geocentric positions do not depend on an observer; this reference is never shown as the user's location.
                    val orbit = orbit(tle, observer ?: ObserverPosition(0.0, 0.0, 0.0))
                    val track = if (tle.norad == focus) (-45..45).map { orbit.geo(now + it * 60000L) } else emptyList()
                    MapSatellite(tle.norad, tle.name, orbit.geo(now), track)
                } catch (error: IllegalArgumentException) {
                    errors.add("${tle.name}: ${errorText(error)}"); null
                } catch (error: IOException) {
                    errors.add("${tle.name}: ${errorText(error)}"); null
                }
            }
            runOnUiThread {
                refreshingMap = false
                if (isDestroyed) return@runOnUiThread
                if (token != generation) {
                    if (page == Page.MAP) refreshMap()
                    return@runOnUiThread
                }
                map.observer = observer
                map.time = now
                map.satellites = points
                map.selected = focus
                val chosenPoint = points.firstOrNull { it.norad == focus }
                val info = if (chosenPoint == null) "" else getString(R.string.satellite_map_info, chosenPoint.norad, chosenPoint.name,
                    chosenPoint.point.latitude, chosenPoint.point.longitude, chosenPoint.point.altitudeKm,
                    passes.firstOrNull { it.plan.tle.norad == focus && it.plan.pass.los.time > now }?.let {
                        SatellitePasses.countdown(it.plan.pass, now, this@SatelliteActivity)
                    } ?: getString(R.string.satellite_map_no_pass))
                mapInfo.text = listOfNotNull(info.takeIf { it.isNotBlank() }, errors.firstOrNull()?.let {
                    getString(R.string.satellite_error, it)
                }).joinToString("\n")
            }
        }
    }

    private fun renderSatellites(query: String) {
        page(Page.SATELLITES) {
            val search = EditText(this@SatelliteActivity).apply {
                id = R.id.satellite_search
                setHint(R.string.satellite_search)
                setTextColor(colors.text); setHintTextColor(colors.muted)
                setSingleLine(true)
                setText(query)
            }
            addView(search)
            val list = LinearLayout(this@SatelliteActivity).apply { orientation = LinearLayout.VERTICAL }
            fun fill() {
                list.removeAllViews()
                val text = search.text.toString().trim().lowercase(Locale.ROOT)
                for (tle in filtered().filter { text.isEmpty() || it.name.lowercase(Locale.ROOT).contains(text) || it.norad.toString().startsWith(text) }) {
                    list.addView(CheckBox(this@SatelliteActivity).apply {
                        val modes = transmitters[tle.norad]?.map { it.mode }?.distinct()?.joinToString(" · ")
                        this.text = if (modes == null) getString(R.string.satellite_row, tle.norad, tle.name)
                            else getString(R.string.satellite_row_modes, tle.norad, tle.name, modes)
                        setTextColor(colors.text)
                        buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                        minHeight = Brand.dp(this@SatelliteActivity, 48)
                        isChecked = tle.norad in selected
                        setOnCheckedChangeListener { _, checked ->
                            if (checked) selected.add(tle.norad) else selected.remove(tle.norad)
                            saveSelection()
                            status.text = getString(R.string.satellite_selected_count, selected.size, catalog.size)
                        }
                    })
                }
            }
            addView(Brand.row(this@SatelliteActivity,
                Brand.chip(this@SatelliteActivity, getString(R.string.satellite_select_all), false) {
                    selected.addAll(filtered().map { it.norad }); saveSelection(); fill()
                },
                Brand.chip(this@SatelliteActivity, getString(R.string.satellite_select_radio), false) {
                    selected.clear(); selected.addAll(filtered().map { it.norad }.filter(::receivable)); saveSelection(); fill()
                },
                Brand.chip(this@SatelliteActivity, getString(R.string.satellite_select_none), false) {
                    selected.clear(); saveSelection(); fill()
                }))
            if (catalog.isEmpty()) addView(Brand.text(this@SatelliteActivity, 15f, colors.muted).apply { setText(R.string.satellite_no_catalog) })
            else {
                val modes = modeFilter()
                addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_mode_filter,
                    if (modes.isEmpty()) getString(R.string.satellite_mode_filter_all) else modes.sorted().joinToString(" · "))) {
                    chooseModes { renderSatellites(search.text.toString()) }
                })
                addView(Brand.button(this@SatelliteActivity, getString(R.string.dm32_sat_send)) { chooseDm32Cable() })
                addView(Brand.text(this@SatelliteActivity, 13f, colors.muted).apply { setText(R.string.dm32_sat_note) })
            }
            addView(list)
            search.addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(value: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(value: CharSequence?, start: Int, before: Int, count: Int) = fill()
                override fun afterTextChanged(value: Editable?) = Unit
            })
            fill()
        }
        status.text = getString(R.string.satellite_selected_count, selected.size, catalog.size)
    }

    private fun chooseModes(done: () -> Unit) {
        val chosen = modeFilter().toSortedSet()
        val modes = (transmitters.values.flatten().map { it.mode } + chosen).distinct().sorted()
        fun save(value: Set<String>) {
            preferences.edit().putStringSet(PREF_MODES, value).apply()
            saveSelection()
            done()
        }
        AlertDialog.Builder(this).setTitle(R.string.satellite_mode_filter_title)
            .setMultiChoiceItems(modes.toTypedArray(), BooleanArray(modes.size) { modes[it] in chosen }) { _, which, checked ->
                if (checked) chosen.add(modes[which]) else chosen.remove(modes[which])
            }
            .setNegativeButton(R.string.action_cancel, null)
            .setNeutralButton(R.string.satellite_mode_filter_all) { _, _ -> save(emptySet()) }
            .setPositiveButton(android.R.string.ok) { _, _ -> save(chosen.toSet()) }.show()
    }

    /** The operator names the cable: any other adapter may belong to a radio that takes CAT commands. */
    private fun chooseDm32Cable() {
        val manager = getSystemService(USB_SERVICE) as UsbManager
        val devices = manager.deviceList.values.filter { !CdcRadio.compatible(it) && SerialRadio.portCount(it) == 1 }
        if (devices.isEmpty()) { status.setText(R.string.dm32_sat_no_cable); return }
        AlertDialog.Builder(this).setTitle(R.string.dm32_sat_choose)
            .setItems(devices.map { listOfNotNull(SerialRadio.description(it), it.productName, it.deviceName).joinToString(" · ") }.toTypedArray()) { _, which ->
                val device = devices[which]
                if (manager.hasPermission(device)) confirmDm32(manager, device)
                else {
                    val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                    manager.requestPermission(device, PendingIntent.getBroadcast(this, 0, Intent(DM32_PERMISSION).setPackage(packageName), flags))
                    status.setText(R.string.ferrite_sstv_permission)
                }
            }.setNegativeButton(R.string.action_cancel, null).show()
    }
    private fun dm32(manager: UsbManager, device: UsbDevice, task: (Dm32Satellites) -> Unit) = audioWorker.execute {
        try {
            SerialRadio.open(manager, device, SerialSettings(115200, dtr = false, rts = false)).use { task(Dm32Satellites(it)) }
        } catch (error: Exception) { report(error) }
    }
    private fun confirmDm32(manager: UsbManager, device: UsbDevice) {
        val list = catalog
        status.setText(R.string.dm32_sat_reading)
        dm32(manager, device) { radio ->
            val names = Dm32Satellites.choose(list).map { it.second.name }
            val held = radio.count()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                status.text = ""
                val text = names.joinToString(", ")
                AlertDialog.Builder(this).setTitle(R.string.dm32_sat_send)
                    .setMessage(if (held > 0) getString(R.string.dm32_sat_confirm_replace, held, names.size, text)
                        else getString(R.string.dm32_sat_confirm, names.size, text))
                    .setNegativeButton(R.string.action_cancel, null)
                    .setPositiveButton(R.string.dm32_sat_ok) { _, _ ->
                        status.setText(R.string.dm32_sat_sending)
                        dm32(manager, device) {
                            val sent = it.replace(list)
                            runOnUiThread { if (!isDestroyed) status.text = getString(R.string.dm32_sat_done, sent) }
                        }
                    }.show()
            }
        }
    }

    private fun renderSettings() {
        page(Page.SETTINGS) {
            fun heading(label: Int) = addView(Brand.text(this@SatelliteActivity, 16f, colors.accent, true).apply {
                setText(label); setPadding(0, Brand.dp(this@SatelliteActivity, 14), 0, Brand.dp(this@SatelliteActivity, 4))
            })
            val fields = LinkedHashMap<String, EditText>()
            fun field(key: String, id: Int, label: Int, initial: String, numeric: Boolean = true) {
                addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply { setText(label) })
                val input = EditText(this@SatelliteActivity).apply {
                    this.id = id
                    setText(preferences.getString(key, initial))
                    setTextColor(colors.text)
                    setSingleLine(true)
                    inputType = if (numeric) InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
                        else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                }
                fields[key] = input; addView(input)
            }
            heading(R.string.satellite_observer)
            gpsFields = fields
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_use_gps)) { useGps(fields) })
            gpsCancel = Brand.button(this@SatelliteActivity, getString(R.string.satellite_gps_cancel)) { phoneLocation?.finishNow() }
                .apply { visibility = if (phoneLocation?.running == true) View.VISIBLE else View.GONE }
            addView(gpsCancel)
            gpsSettings = Brand.button(this@SatelliteActivity, getString(R.string.satellite_gps_open_settings)) {
                runCatching { startActivity(Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
            }.apply { visibility = View.GONE }
            addView(gpsSettings)
            val saved = PhoneLocation.loadLast(this@SatelliteActivity)
            if (saved != null) {
                val age = java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT, resources.configuration.locales[0]).format(java.util.Date(saved.timeMs))
                addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_gps_use_saved, age)) { applyFix(fields, saved, saved = true) })
            }
            field("latitude", R.id.satellite_latitude, R.string.satellite_latitude, "")
            field("longitude", R.id.satellite_longitude, R.string.satellite_longitude, "")
            field("height", R.id.satellite_height, R.string.satellite_height, "0")
            field("minimum", R.id.satellite_minimum, R.string.satellite_minimum, "10")
            field("hours", R.id.satellite_hours, R.string.satellite_hours, "24")
            field("dx-locator", View.generateViewId(), R.string.satellite_dx_locator, "", numeric = false)
            val dxInput = fields.remove("dx-locator")!!.apply { contentDescription = getString(R.string.satellite_dx_locator_description) }
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_save_observer), true) {
                try {
                    // Blank or non-numeric input becomes NaN so validation shows the translated message, not "empty String".
                    fun value(key: String) = fields.getValue(key).text.toString().trim().toDoubleOrNull() ?: Double.NaN
                    ObserverPosition(value("latitude"), value("longitude"), value("height")).validated()
                    val minimum = value("minimum")
                    require(minimum.isFinite() && minimum in 0.0..60.0) { getString(R.string.satellite_minimum_invalid) }
                    val hours = value("hours")
                    require(hours in 1.0..MAX_HOURS.toDouble() && hours % 1.0 == 0.0) { getString(R.string.satellite_hours_invalid, MAX_HOURS) }
                    val editor = preferences.edit()
                    fields.getValue("hours").setText(hours.toInt().toString())
                    fields.forEach { (key, input) -> editor.putString(key, input.text.toString().trim()) }
                    val dx = dxInput.text.toString().trim()
                    require(dx.isEmpty() || Maidenhead.isValid(dx)) { getString(R.string.profile_locator_invalid) }
                    if (dx.isEmpty()) editor.remove("dx-locator") else editor.putString("dx-locator", Maidenhead.format(dx))
                    check(editor.commit()) { getString(R.string.satellite_preferences_error) }
                    dirty = true
                    show(Page.PASSES)
                } catch (error: NumberFormatException) { report(error) }
                catch (error: IllegalArgumentException) { report(error) }
                catch (error: IllegalStateException) { report(error) }
            })
            addView(CheckBox(this@SatelliteActivity).apply {
                setText(R.string.satellite_utc)
                setTextColor(colors.text)
                buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                isChecked = preferences.getBoolean(SatellitePasses.PREF_UTC, false)
                setOnCheckedChangeListener { _, checked -> preferences.edit().putBoolean(SatellitePasses.PREF_UTC, checked).apply() }
            })
            heading(R.string.satellite_data)
            addView(CheckBox(this@SatelliteActivity).apply {
                setText(R.string.satellite_auto_update)
                setTextColor(colors.text)
                buttonTintList = android.content.res.ColorStateList.valueOf(colors.accent)
                isChecked = preferences.getBoolean("auto-update", true)
                setOnCheckedChangeListener { _, checked ->
                    if (!preferences.edit().putBoolean("auto-update", checked).commit()) {
                        status.setText(R.string.satellite_preferences_error)
                    } else if (checked) updateCatalogIfNeeded()
                }
            })
            addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply {
                text = if (catalog.isEmpty()) getString(R.string.satellite_no_catalog) else getString(R.string.satellite_data_state, catalog.size,
                    transmitters.values.sumOf { it.size }, Instant.ofEpochMilli(store.updated).toString())
            })
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_download), true) { download() })
            addView(Brand.button(this@SatelliteActivity, getString(R.string.satellite_import)) {
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*" }, 60)
            })
            addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply { setText(R.string.satellite_credits) })
            heading(R.string.satellite_recordings)
            val recordings = File(filesDir, "recordings").listFiles { file -> file.name.endsWith(".wav") }.orEmpty().sortedByDescending { it.lastModified() }
            if (recordings.isEmpty()) addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply { setText(R.string.satellite_no_recordings) })
            for (file in recordings) addView(recordingCard(file))
        }
    }

    private fun recordingCard(file: File): View = Brand.card(this).apply {
        val seconds = (file.length() - 44).coerceAtLeast(0) / 2 / PassRecorder.RATE
        addView(Brand.text(this@SatelliteActivity, 15f, bold = true).apply { text = file.nameWithoutExtension })
        addView(Brand.text(this@SatelliteActivity, 14f, colors.muted).apply {
            text = getString(R.string.satellite_recording_info, seconds / 60, seconds % 60, file.length() / 1048576.0)
        })
        val images = LinearLayout(this@SatelliteActivity).apply { orientation = LinearLayout.VERTICAL }
        fun showImages() {
            images.removeAllViews()
            file.parentFile?.listFiles { image -> image.name.startsWith(file.nameWithoutExtension + "-sstv") && image.name.endsWith(".png") }
                .orEmpty().sortedBy { it.name }.forEach { png ->
                    images.addView(ImageView(this@SatelliteActivity).apply {
                        adjustViewBounds = true
                        contentDescription = getString(R.string.sstv_image_description)
                        setImageBitmap(BitmapFactory.decodeFile(png.path))
                    })
                    images.addView(Brand.button(this@SatelliteActivity, getString(R.string.sstv_export)) {
                        pendingExport = png
                        startActivityForResult(ReceivedPicture.document(png.name), 61)
                    })
                }
        }
        showImages()
        addView(images)
        val result = Brand.text(this@SatelliteActivity, 13f)
        addView(Brand.row(this@SatelliteActivity,
            Brand.chip(this@SatelliteActivity, getString(R.string.satellite_decode_sstv), false) {
                result.setText(R.string.satellite_decoding)
                audioWorker.execute {
                    val message = try {
                        val decoded = PassAudio.decodeSstv(file) { isDestroyed }
                        decoded.forEachIndexed { index, image ->
                            val bitmap = Bitmap.createBitmap(image.pixels, image.width, image.height, Bitmap.Config.ARGB_8888)
                            File(file.parentFile, "${file.nameWithoutExtension}-sstv${index + 1}.png").outputStream().use {
                                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) { getString(R.string.png_encode_error) }
                            }
                            bitmap.recycle()
                        }
                        getString(R.string.satellite_decoded, decoded.size, decoded.joinToString { String.format(Locale.ROOT, "%.0f s", it.startSeconds) })
                    } catch (error: IOException) { getString(R.string.sstv_error, errorText(error)) }
                    catch (error: IllegalArgumentException) { getString(R.string.sstv_error, errorText(error)) }
                    catch (error: IllegalStateException) { getString(R.string.sstv_error, errorText(error)) }
                    catch (error: CancellationException) { getString(R.string.live_cancelled) }
                    runOnUiThread { if (!isDestroyed) { result.text = message; showImages() } }
                }
            },
            Brand.chip(this@SatelliteActivity, getString(R.string.satellite_export), false) {
                pendingExport = file
                startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "audio/wav"; putExtra(Intent.EXTRA_TITLE, file.name)
                }, 61)
            },
            Brand.chip(this@SatelliteActivity, getString(R.string.satellite_delete), false) {
                AlertDialog.Builder(this@SatelliteActivity).setTitle(R.string.satellite_delete_title)
                    .setMessage(getString(R.string.satellite_delete_message, file.name))
                    .setNegativeButton(android.R.string.cancel, null)
                    .setPositiveButton(R.string.satellite_delete) { _, _ ->
                        file.parentFile?.listFiles { image -> image.name.startsWith(file.nameWithoutExtension + "-sstv") }?.forEach { it.delete() }
                        if (!file.delete()) status.setText(R.string.satellite_delete_failed)
                        show(Page.SETTINGS)
                    }.show()
            }))
        addView(result)
    }

    private fun updateCatalogIfNeeded() {
        val now = System.currentTimeMillis()
        if (preferences.getBoolean("auto-update", true) &&
            (catalog.isEmpty() || now - store.updated >= CATALOG_REFRESH_MS) &&
            now - preferences.getLong("update-attempt", 0) >= RETRY_DELAY_MS) download()
    }

    private fun download() {
        if (downloading) return
        downloading = true
        preferences.edit().putLong("update-attempt", System.currentTimeMillis()).apply()
        status.setText(R.string.satellite_downloading)
        audioWorker.execute {
            try {
                val result = SatelliteSources.download(fetch)
                val list = if (result.warning.isEmpty()) result.transmitters else store.transmitters()
                store.saveCatalog(result.tle, list)
                preferences.edit().putString("tle-source", result.source.name).apply()
                val sourceText = if (result.source == SatelliteSources.TleSource.CELESTRAK)
                    getString(R.string.satellite_tle_source, result.source.label)
                else getString(R.string.satellite_tle_source_fallback, result.source.label)
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    loadCatalog()
                    if (page != Page.DETAIL && page != Page.SETTINGS) show(page) // Settings holds unsaved coordinates.
                    status.text = getString(R.string.satellite_downloaded, catalog.size, transmitters.values.sumOf { it.size },
                        listOf(sourceText, result.warning).filter { it.isNotBlank() }.joinToString(" "))
                }
            } catch (error: IOException) { report(error) }
            catch (error: IllegalArgumentException) { report(error) }
            catch (error: SecurityException) { report(error) }
            finally { runOnUiThread { downloading = false } }
        }
    }

    private var gpsFields: Map<String, EditText>? = null
    private var phoneLocation: PhoneLocation? = null
    private var gpsCancel: Button? = null
    private var gpsSettings: Button? = null

    /** Requests FINE+COARSE together (Android 12+ lets the user pick approximate only, which is enough for passes). */
    private fun useGps(fields: Map<String, EditText>) {
        phoneLocation?.takeIf { it.running }?.let { it.finishNow(); return }
        gpsFields = fields
        if (!PhoneLocation.hasPermission(this)) {
            status.setText(R.string.satellite_gps_asking)
            requestPermissions(PhoneLocation.PERMISSIONS, 62)
            return
        }
        if (!PhoneLocation.servicesEnabled(this)) {
            status.setText(R.string.satellite_gps_off)
            runCatching { startActivity(Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
            return
        }
        status.text = getString(R.string.satellite_gps_searching, (PhoneLocation.TIMEOUT_MS / 1000).toInt())
        gpsCancel?.visibility = View.VISIBLE
        val search = PhoneLocation(this, { progress -> if (!isDestroyed) showProgress(progress) }) { fix, live ->
            if (!isDestroyed) showFix(fix, live)
        }
        phoneLocation = search
        search.start()
    }

    private fun cancelGps() {
        if (phoneLocation?.running == true) { phoneLocation?.stop(); status.text = "" }
        gpsCancel?.visibility = View.GONE
    }

    private fun showProgress(progress: SearchProgress) {
        val seconds = ((progress.remainingMs + 999) / 1000).toInt()
        val lines = ArrayList<String>()
        lines += getString(if (progress.haveFix) R.string.satellite_gps_refining else R.string.satellite_gps_searching, seconds)
        if (progress.visibleSatellites != null) lines += getString(R.string.satellite_gps_sats, progress.visibleSatellites, progress.usedSatellites ?: 0)
        if (progress.networkHint) lines += getString(R.string.satellite_gps_network_hint)
        status.text = lines.joinToString("\n")
        gpsSettings?.visibility = if (progress.networkHint) View.VISIBLE else View.GONE
    }

    private fun showFix(fix: PositionFix?, live: Boolean) {
        gpsCancel?.visibility = View.GONE
        val fields = gpsFields
        if (fix == null || fields == null) {
            status.setText(if (live) R.string.satellite_gps_timeout else R.string.satellite_gps_none)
            return
        }
        applyFix(fields, fix, saved = false)
    }

    private fun applyFix(fields: Map<String, EditText>, fix: PositionFix, saved: Boolean) {
        if (!saved && fix.ageMs(System.currentTimeMillis()) <= LocationSelector.FRESH_MS) PhoneLocation.saveLast(this, fix)
        fields.getValue("latitude").setText(String.format(Locale.ROOT, "%.5f", fix.latitude))
        fields.getValue("longitude").setText(String.format(Locale.ROOT, "%.5f", fix.longitude))
        fix.altitudeM?.let { fields.getValue("height").setText(String.format(Locale.ROOT, "%.3f", it / 1000)) }
        val height = fields.getValue("height")
        if (height.text.toString().trim().toDoubleOrNull()?.let { it in -0.5..9.0 } != true) height.setText("0")
        val ageS = fix.ageMs(System.currentTimeMillis()) / 1000
        val accuracy = fix.accuracyM?.let { String.format(Locale.ROOT, "%.0f m", it) } ?: "?"
        val note = if (PhoneLocation.precise(this)) "" else " " + getString(R.string.satellite_gps_approximate)
        // The position counts at once: filling only the fields left the passes on the old one until "Save" was pressed.
        val editor = preferences.edit()
        for (key in listOf("latitude", "longitude", "height")) editor.putString(key, fields.getValue(key).text.toString().trim())
        editor.remove(PREF_NEXT_PASS).apply()
        // Nothing calculated for the old place may stay or still arrive.
        generation++
        computing = false
        passes = emptyList()
        dirty = true
        status.text = getString(R.string.satellite_gps_applied, fix.source, accuracy, ageS) + note
    }
    @Deprecated("Platform callback")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 62) return
        if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) gpsFields?.let { useGps(it) }
        else status.setText(R.string.satellite_gps_denied)
    }

    private fun tick() {
        val now = System.currentTimeMillis()
        keepPassesCurrent(now)
        val next = nextPass()
        if (next == null) {
            countdown.text = getString(R.string.satellite_countdown_none)
            countdownName.setText(R.string.satellite_countdown_hint)
        } else {
            val pass = next.plan.pass
            val rising = now < pass.aos.time
            val left = ((if (rising) pass.aos.time else pass.los.time) - now) / 1000
            countdown.text = getString(if (rising) R.string.satellite_countdown_aos else R.string.satellite_countdown_los,
                left / 3600, left / 60 % 60, left % 60)
            countdownName.text = getString(R.string.satellite_countdown_name, next.plan.tle.norad, next.plan.tle.name, pass.maximum.elevation)
        }
        for (card in cards) {
            val pass = card.track.plan.pass
            card.countdown.text = SatellitePasses.countdown(pass, now, this)
            card.countdown.setTextColor(if (now >= pass.aos.time) colors.positive else colors.text)
            card.progress.progress = (((now - pass.aos.time).toDouble() / (pass.los.time - pass.aos.time)).coerceIn(0.0, 1.0) * 1000).toInt()
        }
        if (page == Page.DETAIL && opened != null) renderLive(now)
        if (page == Page.MAP && ++ticks % 5 == 0) refreshMap()
    }

    private fun buildPassActions() {
        val row = liveActions ?: return
        val track = opened ?: return
        val key = PassSky.bookmarkKey(track.plan.tle.norad, track.plan.pass.aos.time)
        val saved = preferences.getStringSet("pass-bookmarks", emptySet()).orEmpty()
        row.removeAllViews()
        row.addView(Brand.chip(this, getString(R.string.pass_share), false) { sharePass() })
        row.addView(Brand.chip(this, getString(R.string.pass_chat), false) { chatPass() }.apply {
            contentDescription = getString(R.string.pass_chat_description)
        })
        row.addView(Brand.chip(this, getString(if (key in saved) R.string.pass_saved else R.string.pass_save), key in saved) {
            preferences.edit().putStringSet("pass-bookmarks", PassSky.toggle(preferences.getStringSet("pass-bookmarks", emptySet()).orEmpty(), key)).apply()
            buildPassActions()
        })
        row.addView(Brand.chip(this, getString(R.string.pass_help_button), liveHelp?.visibility == View.VISIBLE) {
            liveHelp?.let { it.visibility = if (it.visibility == View.VISIBLE) View.GONE else View.VISIBLE }
            buildPassActions()
        })
    }

    private fun sharePassText(): String? {
        val track = opened ?: return null
        val look = SatellitePasses.at(track.track, System.currentTimeMillis()) ?: track.plan.pass.aos
        return PassSky.shareText(getString(R.string.pass_share_text), track.plan.tle.name, look.azimuth, look.elevation,
            track.plan.downlinkHz.toDouble(), resources.configuration.locales[0])
    }

    private fun sharePass() {
        val text = sharePassText() ?: return
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text),
            getString(R.string.pass_share)))
    }

    /** Opens the APRS chat with the share text as an unsent draft; sending stays the user's decision there. */
    private fun chatPass() {
        val text = sharePassText() ?: return
        startActivity(Intent(this, AprsChatActivity::class.java).putExtra(AprsChatActivity.EXTRA_PREFILL, PassSky.chatPrefill(text)))
    }

    /** Pass SSTV reuses the CAT screen recorder (microphone, until LOS) and the saved-recording decoder; no new audio path. */
    private fun buildSstv(track: PassTrack, box: LinearLayout) {
        box.removeAllViews()
        val tle = track.plan.tle
        box.addView(Brand.text(this, 13f, colors.muted).apply {
            text = getString(R.string.pass_sstv_requirement, track.plan.downlinkHz / 1e6)
        })
        box.addView(Brand.button(this, getString(R.string.satellite_open_cat), true) {
            try {
                val downlink = track.plan.downlinkHz
                requireUi(downlink % 10 == 0L && CatProtocol.inBand(downlink / 10)) { UiText(R.string.err_downlink_band) }
                requireUi(System.currentTimeMillis() < track.plan.pass.los.time) { UiText(R.string.err_pass_ended) }
                startActivity(Intent(this, CatActivity::class.java).putExtra("satellite-plan", SatellitePlanJson.encode(track.plan)))
            } catch (error: IllegalArgumentException) { report(error) }
        })
        box.addView(Brand.text(this, 16f, colors.accent, true).apply { setText(R.string.satellite_recordings); markHeading() })
        val recordings = File(filesDir, "recordings").listFiles { f -> f.name.endsWith("-${tle.norad}.wav") }
            .orEmpty().sortedByDescending { it.name }
        if (recordings.isEmpty()) box.addView(Brand.text(this, 13f, colors.muted).apply { setText(R.string.satellite_no_recordings) })
        recordings.forEach { box.addView(recordingCard(it)) }
    }

    private fun buildModeChips() {
        val row = liveModes ?: return
        row.removeAllViews()
        if (!sensorsAvailable) { row.visibility = View.GONE; return }
        row.visibility = View.VISIBLE
        row.addView(Brand.chip(this, getString(R.string.pass_aim), aiming) {
            aiming = !aiming
            deviceAzimuth = null; deviceElevation = null
            buildModeChips(); syncSensor(); renderLive(System.currentTimeMillis())
        })
    }

    private var lastSensorRender = 0L
    private var heldAsCamera = false

    /** Sensors run only in Apuntar mode while the pass view is visible and resumed; the screen stays on meanwhile. */
    private fun syncSensor() {
        val wanted = updating && page == Page.DETAIL && opened != null && sensorsAvailable && aiming
        if (wanted && pointer == null) {
            pointer = PointingSensor(this) { reading ->
                if (reading.camera != heldAsCamera) { heldAsCamera = reading.camera; deviceAzimuth = null; deviceElevation = null }
                deviceAzimuth = deviceAzimuth?.let { PassGeometry.smooth(it, reading.trueAzimuth, 0.25) } ?: reading.trueAzimuth
                deviceElevation = deviceElevation?.let { PassPointing.smoothLinear(it, reading.elevation, 0.25) } ?: reading.elevation
                sensorAccuracy = reading.accuracy
                val time = System.currentTimeMillis()
                if (time - lastSensorRender >= 80) { lastSensorRender = time; renderLive(time) }
            }.also { it.start(opened?.plan?.observer ?: observer()) }
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else if (!wanted) {
            pointer?.stop()
            pointer = null
            deviceAzimuth = null; deviceElevation = null
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun accuracyName(value: Int) = getString(when (value) {
        SensorManager.SENSOR_STATUS_ACCURACY_HIGH -> R.string.pass_aim_acc_high
        SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM -> R.string.pass_aim_acc_medium
        SensorManager.SENSOR_STATUS_ACCURACY_LOW -> R.string.pass_aim_acc_low
        else -> R.string.pass_aim_acc_unreliable
    })

    private fun computeMutualWindow(track: PassTrack, station: ObserverPosition) {
        val pass = track.plan.pass
        worker.execute {
            val text = try {
                val from = pass.aos.time - 30 * 60_000L
                val to = pass.los.time + 30 * 60_000L
                val dxPasses = orbit(track.plan.tle, station).predict(from, 2, 0.0).filter { it.los.time >= from && it.aos.time <= to }
                val window = MutualPasses.intersect(listOf(pass), dxPasses).firstOrNull()
                if (window == null) getString(R.string.satellite_dx_no_window) else {
                    val clock = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT).withZone(SatellitePasses.zone(this))
                    getString(R.string.satellite_dx_window, clock.format(Instant.ofEpochMilli(window.start)),
                        clock.format(Instant.ofEpochMilli(window.end)), window.maxHere, window.maxDx)
                }
            } catch (error: IllegalArgumentException) { null }
            catch (error: IOException) { null }
            runOnUiThread {
                if (isDestroyed || opened !== track) return@runOnUiThread
                liveDxWindow?.let { it.text = text.orEmpty(); it.visibility = if (text == null) View.GONE else View.VISIBLE }
            }
        }
    }

    private fun updateDx(track: PassTrack, now: Long) {
        val station = dxStation ?: return
        if (dxBusy || now - dxLastMs < 1000) return
        dxBusy = true; dxLastMs = now
        worker.execute {
            val text = try {
                val look = orbit(track.plan.tle, station).look(now)
                getString(R.string.satellite_dx_look, dxLocator, look.azimuth, look.elevation)
            } catch (error: IllegalArgumentException) { null }
            catch (error: IOException) { null }
            runOnUiThread {
                dxBusy = false
                if (isDestroyed || opened !== track) return@runOnUiThread
                liveDx?.let { it.text = text.orEmpty(); it.visibility = if (text == null) View.GONE else View.VISIBLE }
            }
        }
    }

    private fun renderLive(now: Long) {
        val track = opened ?: return
        liveTicks++
        updateDx(track, now)
        val pass = track.plan.pass
        val position = SatellitePasses.at(track.track, now)
        val rising = now < pass.aos.time
        val left = (((if (rising) pass.aos.time else pass.los.time) - now) / 1000).coerceAtLeast(0)
        liveStatus?.text = getString(R.string.pass_status_line, getString(when {
            rising -> R.string.pass_state_next
            now < pass.los.time -> R.string.pass_state_now
            else -> R.string.pass_state_over
        }))
        liveCountdown?.apply {
            text = if (now >= pass.los.time) getString(R.string.pass_finished)
                else getString(if (rising) R.string.satellite_countdown_aos else R.string.satellite_countdown_los, left / 3600, left / 60 % 60, left % 60)
            setTextColor(if (!rising && now < pass.los.time) colors.positive else colors.accent)
        }
        val values = if (position == null) getString(R.string.live_azel_none) else getString(R.string.live_azel, position.azimuth, position.elevation)
        liveValues?.text = getString(R.string.live_name_values, track.plan.tle.name, values)
        liveRange?.text = if (position == null) getString(R.string.live_aos_hint, pass.aos.azimuth)
            else getString(R.string.live_alt_range, PassGeometry.altitudeKm(position, track.plan.observer.heightKm), position.rangeKm)
        val rotor = RotorLink.pointing(now)
        val cross = PassSky.crosshair(rotor, if (deviceAzimuth != null && deviceElevation != null) Pair(deviceAzimuth!!, deviceElevation!!) else null, aiming)
        val phone = cross?.takeIf { it.source == PassSky.AimSource.PHONE }
        val azimuth = phone?.azimuth
        val elevation = phone?.elevation
        val target = position ?: pass.aos.takeIf { rising }
        val aim = if (cross != null && target != null) PassPointing.aim(cross.azimuth, cross.elevation, target) else null
        val sourceLabel = when (cross?.source) {
            PassSky.AimSource.ROTOR -> getString(R.string.pass_aim_source_rotor)
            PassSky.AimSource.PHONE -> getString(R.string.pass_aim_source_phone)
            null -> ""
        }
        liveRadar?.let {
            it.now = now
            it.headingUp = azimuth
            it.device = cross?.let { c -> Pair(c.azimuth, c.elevation) }
            it.sourceLabel = sourceLabel
            it.target = target
            it.onTarget = aim?.onTarget == true
            it.headingLabel = azimuth?.let { value -> getString(R.string.live_heading, value) }.orEmpty()
        }
        val hold = getString(if (heldAsCamera) R.string.point_hold_camera else R.string.point_hold_top) + "\n"
        liveHeadingNote?.text = when {
            !sensorsAvailable -> getString(R.string.live_compass_missing)
            !aiming -> ""
            azimuth == null -> getString(R.string.live_compass_waiting)
            sensorAccuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW ->
                hold + getString(R.string.pass_aim_accuracy, accuracyName(sensorAccuracy)) + "\n" + getString(R.string.pass_aim_calibrate)
            else -> hold + getString(R.string.pass_aim_accuracy, accuracyName(sensorAccuracy))
        }
        liveHeadingNote?.visibility = if (liveHeadingNote?.text.isNullOrEmpty()) View.GONE else View.VISIBLE
        val phrases = PassPointing.Phrases({ getString(R.string.pass_aim_left, it) }, { getString(R.string.pass_aim_right, it) },
            { getString(R.string.pass_aim_up, it) }, { getString(R.string.pass_aim_down, it) }, getString(R.string.pass_aim_on_target))
        val aimText = when {
            target == null -> ""
            aim == null || phone == null -> getString(R.string.live_point_abs, target.azimuth, target.elevation)
            else -> PassPointing.instruction(aim, phrases)
        }
        livePoint?.text = aimText
        livePoint?.setTextColor(if (aim?.onTarget == true) colors.positive else colors.accent)
        livePoint?.visibility = if (aimText.isEmpty()) View.GONE else View.VISIBLE
        val bodies = track.plan.observer
        val sun = PassSky.sun(now, bodies)
        val moon = PassSky.moon(now, bodies)
        liveRadar?.let { it.sun = sun; it.moon = moon }
        val direction = track.track.takeIf { position != null && it.size >= 2 }?.let { points ->
            PassSky.motionBearing(position!!, SatellitePasses.at(points, (now + 10_000).coerceAtMost(points.last().time)) ?: position)
        }?.let { getString(R.string.pass_radar_direction, getString(R.string.pass_cardinals8).split(',')[PassSky.octant(it)]) }
        liveRadar?.contentDescription = getString(R.string.satellite_radar_description,
            listOf(getString(R.string.pass_radar_summary, pass.aos.azimuth, pass.maximum.azimuth, pass.maximum.elevation, pass.los.azimuth),
                values, aimText, sourceLabel, direction.orEmpty(),
                if (sun.elevation >= 0) getString(R.string.pass_radar_sun, sun.azimuth, sun.elevation) else "",
                if (moon.elevation >= 0) getString(R.string.pass_radar_moon, moon.azimuth, moon.elevation) else "")
                .filter { it.isNotEmpty() }.joinToString(". "))
        val rate = if (position == null) null else PassGeometry.rangeRateKmS(track.track, now)
        val nominal = if (rate == null) " " + getString(R.string.live_tx_nominal) else ""
        for ((transmitter, row) in liveTransmitters) {
            val down = transmitter.downlinkHz.let { if (rate == null) it.toDouble() else PassGeometry.dopplerHz(it, rate) }
            val up = transmitter.uplinkHz?.let {
                getString(R.string.pass_radio_tx_up, (if (rate == null) it.toDouble() else PassGeometry.dopplerHz(it, rate, true)) / 1e6)
            } ?: getString(R.string.pass_radio_tx_none)
            row.text = getString(R.string.pass_radio_row, transmitter.description, transmitter.mode, down / 1e6, up,
                getString(if (transmitter.invert) R.string.live_tx_inverted_yes else R.string.live_tx_inverted_no)) + nominal +
                if (transmitter.tunable) "" else "\n" + getString(R.string.live_tx_display_only)
        }
    }

    override fun onResume() {
        super.onResume()
        updateCatalogIfNeeded()
        updating = true
        syncSensor()
        handler.post(ticker)
    }
    override fun onPause() {
        cancelGps()
        updating = false
        handler.removeCallbacks(ticker)
        syncSensor()
        super.onPause()
    }
    private fun report(error: Exception) {
        runOnUiThread { if (!isDestroyed) status.text = getString(R.string.satellite_error, errorText(error)) }
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data
        if (requestCode !in 60..REQUEST_CALENDAR) return
        if (resultCode != RESULT_OK || uri == null) { status.setText(R.string.satellite_cancelled); return }
        if (requestCode == REQUEST_CALENDAR) {
            val exported = pendingCalendar
            if (exported.isEmpty()) { status.setText(R.string.satellite_cancelled); return }
            audioWorker.execute {
                try {
                    val text = PassCalendar.ics(exported, System.currentTimeMillis())
                    val output = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                    output.use { it.write(text.toByteArray(Charsets.UTF_8)) }
                    runOnUiThread {
                        if (!isDestroyed) Toast.makeText(this, R.string.satellite_calendar_saved, Toast.LENGTH_LONG).show()
                    }
                } catch (error: IOException) { report(error) }
                catch (error: IllegalArgumentException) { report(error) }
                catch (error: SecurityException) { report(error) }
            }
            return
        }
        if (requestCode == 61) {
            val file = pendingExport ?: run { status.setText(R.string.satellite_cancelled); return }
            audioWorker.execute {
                try {
                    val output = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                    output.use { stream -> file.inputStream().use { it.copyTo(stream) } }
                    runOnUiThread { if (!isDestroyed) status.setText(if (file.extension == "png") R.string.sstv_saved else R.string.satellite_exported) }
                } catch (error: IOException) { report(error) }
                catch (error: SecurityException) { report(error) }
            }
            return
        }
        status.setText(R.string.satellite_working)
        audioWorker.execute {
            try {
                val imported = SatelliteSources.parseTle(contentResolver.readDocument(uri, 256 * 1024))
                val norads = imported.map { it.norad }.toSet()
                store.saveCatalog(imported, store.transmitters().filter { it.norad in norads })
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    loadCatalog()
                    if (page != Page.DETAIL && page != Page.SETTINGS) show(page) // Settings holds unsaved coordinates.
                    status.text = getString(R.string.satellite_imported, catalog.size)
                }
            } catch (error: IllegalArgumentException) { report(error) }
            catch (error: IOException) { report(error) }
            catch (error: SecurityException) { report(error) }
        }
    }
    override fun onDestroy() {
        generation++
        worker.execute {
            orbits.values.forEach { it.close() }
            orbits.clear()
            engine?.close()
        }
        worker.shutdown()
        audioWorker.shutdownNow()
        super.onDestroy()
    }
}
