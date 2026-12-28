package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.TextView
import org.bricohams.foxhunt.FoxHuntActivity
import org.bricohams.radiolink.FerriteSatelliteActivity
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

/** From the button to the result: permission, screen lifecycle and providers of every screen that asks for the phone position. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class GpsFlowTest {
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val fine = Manifest.permission.ACCESS_FINE_LOCATION
    private val coarse = Manifest.permission.ACCESS_COARSE_LOCATION
    private val denied = intArrayOf(PackageManager.PERMISSION_DENIED, PackageManager.PERMISSION_DENIED)
    private val granted = intArrayOf(PackageManager.PERMISSION_GRANTED, PackageManager.PERMISSION_GRANTED)
    private val open = ArrayList<ActivityController<*>>()

    @Before fun setUp() {
        app.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE).edit().putBoolean("auto-update", false).commit()
        SatelliteActivity.fetch = { _, _ -> throw AssertionError("Unexpected network request") }
    }
    @After fun tearDown() {
        open.forEach { runCatching { it.pause().stop().destroy() } }
        SatelliteActivity.fetch = SatelliteSources::fetch
    }

    /** Each activity context has its own LocationManager, so its shadow state belongs to that screen. */
    private fun locations(activity: Activity) = shadowOf(activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager)
    private fun grant() = shadowOf(app).grantPermissions(fine, coarse)
    private fun <T : Activity> start(type: Class<T>): ActivityController<T> = Robolectric.buildActivity(type).also {
        open += it
        locations(it.get()).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        locations(it.get()).setProviderEnabled(LocationManager.NETWORK_PROVIDER, false)
    }.setup()
    private fun listeners(activity: Activity) = locations(activity).requestLocationUpdateListeners.size
    private fun location(accuracy: Float? = 8f, ageMs: Long = 0, latitude: Double = 41.5) = Location(LocationManager.GPS_PROVIDER).also {
        it.latitude = latitude; it.longitude = 2.25
        if (accuracy != null) it.accuracy = accuracy
        it.time = System.currentTimeMillis() - ageMs
        it.elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos() - ageMs * 1_000_000
    }
    private fun simulate(activity: Activity, location: Location) {
        locations(activity).simulateLocation(location)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun labels(activity: Activity) = views(activity.window.decorView).filterIsInstance<TextView>().filter { it.isShown }
    private fun shows(activity: Activity, text: String) = labels(activity).any { it.text.toString() == text }
    private fun click(activity: Activity, id: Int) {
        assertTrue(labels(activity).first { it.text.toString() == app.getString(id) && it.isClickable }.performClick())
    }
    private fun status(activity: Activity) = ReflectionHelpers.getField<TextView>(activity, "status").text.toString()
    private fun keepsScreenOn(activity: Activity) = activity.window.decorView.keepScreenOn

    // ---- Fox Hunt ----

    private fun foxAsksOnce() {
        val controller = start(FoxHuntActivity::class.java)
        val activity = controller.get()
        val request = shadowOf(activity).lastRequestedPermission
        assertEquals(7, request.requestCode)
        activity.onRequestPermissionsResult(7, arrayOf(fine, coarse), denied)
        controller.pause().resume()
        assertSame(request, shadowOf(activity).lastRequestedPermission)
        assertEquals(0, listeners(activity))
    }
    @Test @Config(sdk = [28, 34]) fun foxHuntAsksOnceWhenDenied() = foxAsksOnce()
    @Test @Config(sdk = [28, 34]) fun foxHuntAsksOnceWithApproximateOnly() {
        shadowOf(app).grantPermissions(coarse)
        foxAsksOnce()
    }
    @Test fun foxHuntListensOnceGranted() {
        val activity = start(FoxHuntActivity::class.java).get()
        grant()
        activity.onRequestPermissionsResult(7, arrayOf(fine, coarse), granted)
        assertEquals(1, listeners(activity))
    }

    // ---- ARDF ----

    private fun ardf(): ActivityController<MainActivity> {
        HuntStore(app).update(HuntSession(name = "Test", frequencyMhz = null))
        return start(MainActivity::class.java).also { click(it.get(), R.string.tab_ardf) }
    }
    private fun huntField(activity: Activity, name: String) = ReflectionHelpers.getField<EditText>(activity, name).text.toString()

    @Test fun grantingFromArdfStartsTheSearchWithoutWindowFocus() {
        val controller = ardf().windowFocusChanged(false)
        val activity = controller.get()
        assertFalse(activity.hasWindowFocus())
        grant()
        activity.onRequestPermissionsResult(10, arrayOf(fine, coarse), granted)
        assertEquals(app.getString(R.string.gps_waiting), status(activity))
        assertEquals(1, listeners(activity))
        assertTrue(keepsScreenOn(activity))
        activity.onRequestPermissionsResult(11, arrayOf(fine, coarse), granted)
        // One search at a time: both write the same status line.
        assertEquals(1, listeners(activity))
        assertTrue(status(activity), status(activity).contains("180"))
    }
    @Test fun denyingTheBearingGpsSaysSo() {
        val activity = ardf().get()
        activity.onRequestPermissionsResult(11, arrayOf(fine, coarse), denied)
        assertEquals(app.getString(R.string.satellite_gps_denied), status(activity))
    }
    @Test fun ardfOneShotWaitsForAColdStart() {
        grant()
        val activity = ardf().get()
        activity.onRequestPermissionsResult(10, arrayOf(fine, coarse), granted)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(170))
        assertEquals(1, listeners(activity))
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(11))
        assertEquals(0, listeners(activity))
        assertEquals(app.getString(R.string.gps_timeout), status(activity))
        assertTrue(status(activity).contains("180 s"))
        assertFalse(keepsScreenOn(activity))
    }
    @Test fun bearingRejectsAnOldLastKnownPosition() {
        grant()
        val activity = ardf().get()
        locations(activity).setLastKnownLocation(LocationManager.GPS_PROVIDER, location(ageMs = 3 * 3_600_000L))
        click(activity, R.string.tri_use_gps)
        assertEquals(1, listeners(activity))
        click(activity, R.string.tri_use_gps)
        assertEquals(app.getString(R.string.tri_gps_none), status(activity))
        assertEquals("", huntField(activity, "huntLat"))
        assertEquals(0, listeners(activity))
    }
    @Test fun bearingTakesAFreshFix() {
        grant()
        val activity = ardf().get()
        click(activity, R.string.tri_use_gps)
        simulate(activity, location())
        assertEquals("41.500000", huntField(activity, "huntLat"))
        assertEquals("2.250000", huntField(activity, "huntLon"))
        assertEquals(app.getString(R.string.tri_gps_fix, 8), status(activity))
    }
    @Test fun bearingDoesNotCallUnknownAccuracyZero() {
        grant()
        val activity = ardf().get()
        click(activity, R.string.tri_use_gps)
        simulate(activity, location(accuracy = null))
        click(activity, R.string.tri_use_gps)
        assertEquals("41.500000", huntField(activity, "huntLat"))
        assertTrue(status(activity), status(activity).contains("?"))
    }
    @Test fun bearingReportsLocationSwitchedOff() {
        grant()
        val activity = ardf().get()
        locations(activity).setProviderEnabled(LocationManager.GPS_PROVIDER, false)
        click(activity, R.string.tri_use_gps)
        assertEquals(app.getString(R.string.satellite_gps_off), status(activity))
    }
    @Test fun leavingArdfStopsTheBearingSearch() {
        grant()
        val controller = ardf()
        val activity = controller.get()
        click(activity, R.string.tri_use_gps)
        click(activity, R.string.tab_logbook)
        assertEquals(0, listeners(activity))
        click(activity, R.string.tab_ardf)
        click(activity, R.string.tri_use_gps)
        controller.pause().stop()
        assertEquals(0, listeners(activity))
        assertEquals("", status(activity))
    }

    // ---- Shared search ----

    @Test fun aCoarseFixDoesNotWaitForAGpsThatIsOff() {
        grant()
        for ((gps, wait) in listOf(true to 60_000L, false to 10_000L)) {
            val activity = Robolectric.buildActivity(Activity::class.java).also { open += it }.setup().get()
            locations(activity).setProviderEnabled(LocationManager.GPS_PROVIDER, gps)
            locations(activity).setProviderEnabled(LocationManager.NETWORK_PROVIDER, true)
            var left = -1L
            val search = PhoneLocation(activity, { left = it.remainingMs }, { _, _ -> })
            search.start()
            simulate(activity, location(accuracy = 800f).apply { provider = LocationManager.NETWORK_PROVIDER })
            search.stop()
            assertTrue("GPS $gps: $left ms", left in wait - 2_000..wait)
        }
    }
    @Test fun searchKeepsTheScreenOnUntilItEnds() {
        grant()
        val activity = start(Activity::class.java).get()
        var result: PositionFix? = null
        val search = PhoneLocation(activity) { fix, _ -> result = fix }
        search.start()
        assertTrue(keepsScreenOn(activity))
        search.stop()
        assertFalse(keepsScreenOn(activity))
        search.start()
        simulate(activity, location())
        assertEquals(41.5, result!!.latitude, 1e-9)
        assertFalse(keepsScreenOn(activity))
    }
    @Test fun fixAgeIgnoresAWrongPhoneClock() {
        val fix = PhoneLocation.toFix(location().also { it.time -= 48 * 3_600_000L })
        assertTrue(fix.ageMs(System.currentTimeMillis()) < 1000)
    }
    @Test fun profileAndToolsClearTheCountdownWhenPaused() {
        grant()
        val profile = start(ProfileActivity::class.java)
        ReflectionHelpers.callInstanceMethod<Any?>(profile.get(), "useGps")
        assertTrue(status(profile.get()).contains("180"))
        profile.pause()
        assertEquals("", status(profile.get()))
        val tools = start(ToolsActivity::class.java)
        ReflectionHelpers.callInstanceMethod<Any?>(tools.get(), "useGps")
        val line = ReflectionHelpers.getField<TextView>(tools.get(), "gpsStatus")
        assertEquals(View.VISIBLE, line.visibility)
        tools.pause()
        assertEquals(View.GONE, line.visibility)
        assertEquals(0, listeners(profile.get()) + listeners(tools.get()))
    }

    // ---- Satellites ----

    private fun satelliteSettings() = start(SatelliteActivity::class.java).also { click(it.get(), R.string.satellite_tab_settings) }
    private fun latitude(activity: Activity) = activity.findViewById<EditText>(R.id.satellite_latitude)
    private fun idle(activity: Activity) = repeat(3) {
        for (name in listOf("audioWorker", "worker"))
            ReflectionHelpers.getField<ExecutorService>(activity, name).submit {}.get(60, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test fun satelliteSecondTapDoesNotLeakASearch() {
        grant()
        val controller = satelliteSettings()
        val activity = controller.get()
        click(activity, R.string.satellite_use_gps)
        assertEquals(1, listeners(activity))
        controller.pause().resume()
        assertEquals(0, listeners(activity))
        assertFalse(status(activity), status(activity).contains("180"))
        click(activity, R.string.satellite_use_gps)
        click(activity, R.string.satellite_use_gps)
        assertEquals(0, listeners(activity))
        controller.pause()
        assertEquals(0, listeners(activity))
    }
    @Test fun satelliteKeepsTheScreenOnAfterTheGrant() {
        val controller = satelliteSettings()
        val activity = controller.get()
        click(activity, R.string.satellite_use_gps)
        controller.pause()
        grant()
        activity.onRequestPermissionsResult(62, arrayOf(fine, coarse), granted)
        controller.resume()
        assertTrue(keepsScreenOn(activity))
        assertEquals(1, listeners(activity))
    }
    @Test fun changingSatelliteTabStopsTheSearch() {
        grant()
        val activity = satelliteSettings().get()
        click(activity, R.string.satellite_use_gps)
        click(activity, R.string.satellite_tab_map)
        assertEquals(0, listeners(activity))
    }
    @Test fun reopeningSatelliteSettingsDuringASearchFillsTheVisibleFields() {
        grant()
        val activity = satelliteSettings().get()
        click(activity, R.string.satellite_use_gps)
        click(activity, R.string.satellite_tab_settings)
        assertTrue(shows(activity, app.getString(R.string.satellite_gps_cancel)))
        simulate(activity, location())
        assertEquals("41.50000", latitude(activity).text.toString())
    }
    @Test fun theGpsPositionCountsWithoutPressingSave() {
        grant()
        val activity = satelliteSettings().get()
        activity.getSharedPreferences("satellite-observer", android.content.Context.MODE_PRIVATE).edit().putString("next-pass", "old place").commit()
        activity.findViewById<android.widget.EditText>(R.id.satellite_height).setText("-")
        val before = ReflectionHelpers.getField<Int>(activity, "generation")
        click(activity, R.string.satellite_use_gps)
        simulate(activity, location())
        assertTrue("a calculation for the old place is dropped", ReflectionHelpers.getField<Int>(activity, "generation") > before)
        val saved = activity.getSharedPreferences("satellite-observer", android.content.Context.MODE_PRIVATE)
        assertEquals("41.50000", saved.getString("latitude", null))
        assertNull(saved.getString("next-pass", null))
        assertNotNull(saved.getString("height", null)!!.toDoubleOrNull())
        assertTrue(ReflectionHelpers.getField(activity, "dirty"))
        click(activity, R.string.satellite_tab_passes)
        assertFalse("calculated for the new place", ReflectionHelpers.getField(activity, "dirty"))
    }
    @Test fun catalogueDownloadKeepsTypedAndGpsCoordinates() {
        grant()
        val release = CountDownLatch(1)
        val tle = SatelliteActivityTest().freshTle()
        SatelliteActivity.fetch = { url, _ ->
            assertTrue(release.await(60, TimeUnit.SECONDS))
            if (url == SatelliteSources.TLE_URL) "ISS (ZARYA)\n${tle.line1}\n${tle.line2}\n".toByteArray() else "[]".toByteArray()
        }
        val activity = satelliteSettings().get()
        try {
            click(activity, R.string.satellite_download)
            val field = latitude(activity)
            field.setText("12.5")
            click(activity, R.string.satellite_use_gps)
            release.countDown()
            idle(activity)
            assertEquals(1, ReflectionHelpers.getField<List<*>>(activity, "catalog").size)
            assertSame(field, latitude(activity))
            assertEquals("12.5", field.text.toString())
            simulate(activity, location())
            assertEquals("41.50000", latitude(activity).text.toString())
        } finally { release.countDown() }
    }

    // ---- GEO pointing ----

    @Test fun geoKeepsTheDeniedMessageAndClearsACountdown() {
        val controller = start(GeoPointingActivity::class.java)
        val activity = controller.get()
        controller.pause()
        activity.onRequestPermissionsResult(82, arrayOf(fine, coarse), denied)
        controller.resume()
        assertTrue(shows(activity, app.getString(R.string.satellite_gps_denied)))
        controller.pause().resume()
        assertTrue(shows(activity, app.getString(R.string.satellite_gps_denied)))
        grant()
        click(activity, R.string.tools_use_gps)
        assertEquals(1, listeners(activity))
        controller.pause().resume()
        assertEquals(0, listeners(activity))
        assertEquals(View.GONE, ReflectionHelpers.getField<TextView>(activity, "gpsStatus").visibility)
    }

    // ---- Ferrite satellites ----

    private fun ferrite(activity: Activity, name: String) = ReflectionHelpers.getField<EditText>(activity, name)

    @Test fun ferriteUsesTheSavedPhonePosition() {
        PhoneLocation.saveLast(app, PositionFix("gps", 41.5, 2.25, null, 8f, System.currentTimeMillis()))
        val activity = start(FerriteSatelliteActivity::class.java).get()
        assertEquals("41.50000", ferrite(activity, "latEdit").text.toString())
        assertEquals("2.25000", ferrite(activity, "lonEdit").text.toString())
    }
    @Test fun ferriteTakesTheProfilePositionOnReturnWithoutOverwritingTypedText() {
        val controller = start(FerriteSatelliteActivity::class.java)
        val activity = controller.get()
        click(activity, R.string.next_pass_set_location)
        assertEquals(ProfileActivity::class.java.name, shadowOf(activity).nextStartedActivity.component?.className)
        controller.pause()
        val observer = app.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE)
        observer.edit().putString("latitude", "40.4").putString("longitude", "-3.7").commit()
        controller.resume()
        assertEquals("40.4", ferrite(activity, "latEdit").text.toString())
        assertEquals("-3.7", ferrite(activity, "lonEdit").text.toString())
        controller.pause()
        ferrite(activity, "latEdit").setText("10")
        observer.edit().putString("latitude", "50").commit()
        controller.resume()
        assertEquals("10", ferrite(activity, "latEdit").text.toString())
    }
}
