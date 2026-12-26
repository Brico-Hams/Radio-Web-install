package org.bricohams.radio

import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.GeomagneticField
import android.hardware.SensorManager
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale

/**
 * Dish pointing for a geostationary satellite (default QO-100 at 25.9 E). Position from the profile, the last phone fix or the
 * GPS (same permission flow as the radio tools); everything is computed on the device by [GeoPointing]. While the satellite is
 * above the horizon the phone's compass says how far to turn and tilt; the sensors run only with this screen in front.
 */
class GeoPointingActivity : LocalizedActivity() {
    private companion object { const val LOCATION_REQUEST = 82 }

    private val colors by lazy { Brand.Palette(this) }
    private var phoneLocation: PhoneLocation? = null
    private var updating = false

    private lateinit var latEdit: EditText
    private lateinit var lonEdit: EditText
    private lateinit var locatorEdit: EditText
    private lateinit var satEdit: EditText
    private lateinit var gpsStatus: TextView
    private lateinit var resultText: TextView
    private lateinit var errorView: TextView
    private lateinit var drawing: GeoPointingView
    private lateinit var aimText: TextView
    private lateinit var aimNote: TextView
    private var target: SatelliteLook? = null
    private var pointer: PointingSensor? = null
    private var pointerPlace: Pair<Double, Double>? = null
    private var foreground = false
    private var heading: Pair<Double, Double>? = null
    private var heldAsCamera = false
    private var lastAim = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(this@GeoPointingActivity, 16)
            setPadding(padding, padding, padding, padding)
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(colors.background)
            addView(body)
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
        body.addView(BrandUi.sectionHeader(this, getString(R.string.geo_title), getString(R.string.geo_help), large = true))
        val card = BrandUi.card(this).also { body.addView(it) }
        val start = startPosition()
        latEdit = field(card, R.string.tools_latitude, start.first, false) { onCoordinatesChanged() }
        lonEdit = field(card, R.string.tools_longitude, start.second, false) { onCoordinatesChanged() }
        locatorEdit = field(card, R.string.tools_locator_input, "", true) { onLocatorChanged() }
        satEdit = field(card, R.string.geo_sat_longitude, GeoPointing.QO100_LONGITUDE.toString(), false) { refresh() }
        card.addView(BrandUi.secondaryButton(this, getString(R.string.tools_use_gps)) { useGps() })
        gpsStatus = Brand.text(this, 14f, colors.accent).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            visibility = View.GONE
        }
        card.addView(gpsStatus)
        resultText = Brand.text(this, 16f).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setPadding(0, Brand.dp(this@GeoPointingActivity, 12), 0, 0)
        }
        errorView = Brand.text(this, 15f, colors.error).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            visibility = View.GONE
        }
        aimText = Brand.text(this, 24f, colors.accent, true).apply { setPadding(0, Brand.dp(this@GeoPointingActivity, 12), 0, 0) }
        aimNote = Brand.text(this, 14f, colors.muted)
        card.addView(aimText); card.addView(aimNote)
        card.addView(resultText); card.addView(errorView)
        drawing = GeoPointingView(this)
        card.addView(drawing, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            .apply { topMargin = Brand.dp(this@GeoPointingActivity, 10) })
        card.addView(Brand.text(this, 13f, colors.muted).apply {
            setText(R.string.geo_source); setPadding(0, Brand.dp(this@GeoPointingActivity, 8), 0, 0)
        })
        setContentView(scroll)
        if (start.first.isNotBlank()) syncLocator()
        refresh()
    }

    override fun onPause() { foreground = false; syncAim(null); phoneLocation?.stop(); clearGpsStatus(); super.onPause() }

    override fun onResume() { super.onResume(); foreground = true; refresh(); clearGpsStatus() }

    private fun clearGpsStatus() {
        if (::gpsStatus.isInitialized) { gpsStatus.text = ""; gpsStatus.visibility = View.GONE }
    }
    override fun onDestroy() { phoneLocation?.stop(); super.onDestroy() }

    private fun field(parent: LinearLayout, label: Int, initial: String, locator: Boolean, onChange: () -> Unit): EditText {
        val caption = Brand.text(this, 14f, colors.muted).apply { setText(label); setPadding(0, Brand.dp(this@GeoPointingActivity, 8), 0, 0) }
        val edit = EditText(this).apply {
            id = View.generateViewId()
            setTextColor(colors.text); setHintTextColor(colors.muted)
            setSingleLine()
            if (locator) {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                filters = arrayOf(InputFilter.LengthFilter(8))
            } else {
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
            }
            setText(initial)
        }
        caption.labelFor = edit.id
        parent.addView(caption); parent.addView(edit)
        edit.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) { if (!updating) onChange() }
        })
        return edit
    }

    private fun startPosition(): Pair<String, String> {
        val profile = ProfileStore.load(this)
        if (profile.latitude.isNotBlank() && profile.longitude.isNotBlank()) return profile.latitude to profile.longitude
        if (Maidenhead.isValid(profile.locator)) {
            val centre = Maidenhead.toLatLon(profile.locator)
            return number(centre.latitude, 5) to number(centre.longitude, 5)
        }
        PhoneLocation.loadLast(this)?.let { return number(it.latitude, 5) to number(it.longitude, 5) }
        return "" to ""
    }

    private fun number(value: Double, digits: Int) = String.format(Locale.ROOT, "%.${digits}f", value)

    private fun parse(edit: EditText): Double {
        val value = edit.text.toString().trim().replace(',', '.').toDoubleOrNull()
        requireUi(value != null && value.isFinite()) { UiText(R.string.tools_err_number) }
        return value
    }

    private fun setSilently(edit: EditText, text: String) {
        updating = true
        try { edit.setText(text) } finally { updating = false }
    }

    private fun onCoordinatesChanged() { syncLocator(); refresh() }

    private fun syncLocator() {
        val lat = latEdit.text.toString().trim().replace(',', '.').toDoubleOrNull()
        val lon = lonEdit.text.toString().trim().replace(',', '.').toDoubleOrNull()
        setSilently(locatorEdit, if (lat != null && lon != null) runCatching { Maidenhead.fromLatLon(lat, lon) }.getOrDefault("") else "")
    }

    private fun onLocatorChanged() {
        val text = locatorEdit.text.toString()
        if (Maidenhead.isValid(text)) {
            val point = Maidenhead.toLatLon(text)
            setSilently(latEdit, number(point.latitude, 5)); setSilently(lonEdit, number(point.longitude, 5))
        }
        refresh()
    }

    private fun refresh() {
        resultText.visibility = View.GONE; errorView.visibility = View.GONE
        drawing.show(null)
        target = null
        var place: Pair<Double, Double>? = null
        if (latEdit.text.isNullOrBlank() || lonEdit.text.isNullOrBlank() || satEdit.text.isNullOrBlank()) {
            errorView.setText(R.string.geo_need_position); errorView.visibility = View.VISIBLE
        } else try {
            val lat = parse(latEdit)
            val lon = parse(lonEdit)
            val result = GeoPointing.geoPointing(lat, lon, parse(satEdit))
            drawing.show(result)
            resultText.text = describe(lat, lon, result); resultText.visibility = View.VISIBLE
            if (result.visible) {
                target = SatelliteLook(0, result.azimuthDeg, result.elevationDeg, 0.0)
                place = lat to lon
            }
        } catch (failure: IllegalArgumentException) {
            errorView.text = errorText(failure, R.string.main_invalid_data); errorView.visibility = View.VISIBLE
        }
        syncAim(place)
    }

    // ---- Live aiming with the phone's own sensors ----

    /** Follows the phone while there is a visible satellite and this screen is in front; [place] sets the declination. */
    private fun syncAim(place: Pair<Double, Double>?) {
        val wanted = place.takeIf { foreground }
        if (wanted == null || wanted != pointerPlace) {
            pointer?.stop(); pointer = null; pointerPlace = null
            heading = null; drawing.phone = null
        }
        if (wanted != null && pointer == null) {
            val sensor = PointingSensor(this, ::onHeading)
            if (sensor.available) {
                sensor.start(ObserverPosition(wanted.first, wanted.second, 0.0))
                pointer = sensor; pointerPlace = wanted
            }
        }
        if (pointer != null) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        aimText.visibility = if (wanted == null) View.GONE else View.VISIBLE
        aimNote.visibility = aimText.visibility
        if (wanted != null && heading == null) {
            aimText.setTextColor(colors.accent)
            aimText.setText(if (pointer == null) R.string.geo_no_compass else R.string.live_compass_waiting)
            aimNote.text = ""
        }
    }

    private fun onHeading(reading: PointingSensor.Reading) {
        val satellite = target ?: return
        if (reading.camera != heldAsCamera) { heldAsCamera = reading.camera; heading = null }
        val smooth = heading?.let {
            PassGeometry.smooth(it.first, reading.trueAzimuth, 0.25) to PassPointing.smoothLinear(it.second, reading.elevation, 0.25)
        } ?: (reading.trueAzimuth to reading.elevation)
        heading = smooth
        val now = System.currentTimeMillis()
        if (now - lastAim in 0..79) return
        lastAim = now
        drawing.phone = smooth
        val aim = PassPointing.aim(smooth.first, smooth.second, satellite)
        aimText.text = PassPointing.instruction(aim, PassPointing.Phrases({ getString(R.string.pass_aim_left, it) },
            { getString(R.string.pass_aim_right, it) }, { getString(R.string.pass_aim_up, it) }, { getString(R.string.pass_aim_down, it) },
            getString(R.string.pass_aim_on_target)))
        aimText.setTextColor(if (aim.onTarget) colors.positive else colors.accent)
        aimNote.text = listOfNotNull(getString(if (reading.camera) R.string.point_hold_camera else R.string.point_hold_top),
            getString(R.string.geo_phone_now, number(smooth.first, 0), number(smooth.second, 0)),
            getString(R.string.pass_aim_calibrate).takeIf { reading.accuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW },
            getString(R.string.geo_aim_note)).joinToString("\n")
    }

    private fun describe(lat: Double, lon: Double, r: GeoPointing.Result): String {
        if (!r.visible) return getString(R.string.geo_not_visible, number(r.elevationDeg, 1))
        val skewLine = getString(if (r.skewDeg >= 0) R.string.geo_skew_cw else R.string.geo_skew_ccw, number(kotlin.math.abs(r.skewDeg), 1))
        val declination = GeomagneticField(lat.toFloat(), lon.toFloat(), 0f, System.currentTimeMillis()).declination.toDouble()
        val magnetic = ((r.azimuthDeg - declination) % 360.0 + 360.0) % 360.0
        return getString(R.string.geo_az, number(r.azimuthDeg, 1)) + "\n" +
            getString(R.string.geo_az_magnetic, number(magnetic, 1), number(declination, 1)) + "\n" +
            getString(R.string.geo_el, number(r.elevationDeg, 1)) + "\n" + skewLine + "\n" + getString(R.string.geo_skew_note)
    }

    // ---- GPS: same permission and search flow as the radio tools ----

    private fun gps(message: String) { gpsStatus.text = message; gpsStatus.visibility = View.VISIBLE }

    private fun useGps() {
        phoneLocation?.takeIf { it.running }?.let { it.finishNow(); return }
        if (!PhoneLocation.hasPermission(this)) {
            gps(getString(R.string.satellite_gps_asking))
            requestPermissions(PhoneLocation.PERMISSIONS, LOCATION_REQUEST)
            return
        }
        if (!PhoneLocation.servicesEnabled(this)) {
            gps(getString(R.string.satellite_gps_off))
            runCatching { startActivity(Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
            return
        }
        gps(getString(R.string.satellite_gps_searching, (PhoneLocation.TIMEOUT_MS / 1000).toInt()))
        val search = PhoneLocation(this, { progress -> if (!isDestroyed) showProgress(progress) }) { fix, live ->
            if (!isDestroyed) showFix(fix, live)
        }
        phoneLocation = search
        search.start()
    }

    private fun showProgress(progress: SearchProgress) {
        val seconds = ((progress.remainingMs + 999) / 1000).toInt()
        gps(getString(if (progress.haveFix) R.string.satellite_gps_refining else R.string.satellite_gps_searching, seconds))
    }

    private fun showFix(fix: PositionFix?, live: Boolean) {
        if (fix == null) {
            gps(getString(if (live) R.string.satellite_gps_timeout else R.string.satellite_gps_none))
            return
        }
        val now = System.currentTimeMillis()
        if (fix.ageMs(now) <= LocationSelector.FRESH_MS) PhoneLocation.saveLast(this, fix)
        setSilently(latEdit, number(fix.latitude, 5)); setSilently(lonEdit, number(fix.longitude, 5))
        syncLocator(); refresh()
        val accuracy = fix.accuracyM?.let { String.format(Locale.ROOT, "%.0f m", it) } ?: "?"
        val approximate = if (PhoneLocation.precise(this)) "" else " " + getString(R.string.satellite_gps_approximate)
        gps(getString(R.string.satellite_gps_fix_detail, fix.source, accuracy, fix.ageMs(now) / 1000) + approximate)
    }

    @Deprecated("Platform callback")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != LOCATION_REQUEST) return
        if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) useGps() else gps(getString(R.string.satellite_gps_denied))
    }
}
