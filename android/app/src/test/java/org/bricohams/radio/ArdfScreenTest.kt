package org.bricohams.radio

import android.app.Activity
import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.Vibrator
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.TextView
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.shadows.ShadowSensor
import org.robolectric.util.ReflectionHelpers
import java.time.Duration
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class ArdfScreenTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private var controller: ActivityController<MainActivity>? = null

    @After fun tearDown() { controller?.let { runCatching { it.pause().stop().destroy() } } }

    private fun open(hunt: HuntSession = HuntSession(id = "h", name = "Test")): MainActivity {
        HuntStore(app).update(hunt)
        val built = Robolectric.buildActivity(MainActivity::class.java)
        controller = built
        shadowOf(built.get().getSystemService(Context.SENSOR_SERVICE) as SensorManager)
            .addSensor(ShadowSensor.newInstance(Sensor.TYPE_ROTATION_VECTOR))
        built.setup()
        return built.get().also { click(it, R.string.tab_ardf) }
    }
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun texts(activity: Activity) = views(activity.window.decorView).filterIsInstance<TextView>()
    private fun click(activity: Activity, id: Int) {
        assertTrue(texts(activity).first { it.text.toString() == app.getString(id) && it.isClickable }.performClick())
    }
    private fun field(activity: Activity, label: Int) =
        views(activity.window.decorView).filterIsInstance<EditText>().first { it.hint?.toString() == app.getString(label) }
    private fun status(activity: Activity) = ReflectionHelpers.getField<TextView>(activity, "status").text.toString()

    @Test fun compassUsesTheDeclinationOfTheLocatorWhenThereIsNoLatitude() {
        val activity = open()
        field(activity, R.string.tri_latitude).setText("")
        field(activity, R.string.tri_longitude).setText("")
        field(activity, R.string.tri_locator).setText("FN31")
        click(activity, R.string.tri_compass)
        val place = Maidenhead.toLatLon("FN31")
        val expected = GeomagneticField(place.latitude.toFloat(), place.longitude.toFloat(), 0f, System.currentTimeMillis()).declination
        assertTrue(Math.abs(expected) > 5)
        assertEquals(expected.toDouble(), ReflectionHelpers.getField<PointingSensor>(activity, "compass").declination, 0.05)
    }

    @Test fun compassAsksForAPositionInsteadOfTakingAMagneticBearingAsTrue() {
        val activity = open()
        for (label in listOf(R.string.tri_latitude, R.string.tri_longitude, R.string.tri_locator)) field(activity, label).setText("")
        click(activity, R.string.tri_compass)
        assertNull(ReflectionHelpers.getField<PointingSensor?>(activity, "compass"))
        assertEquals(app.getString(R.string.tri_err_position), status(activity))
    }

    /** GrapheneOS lists the compass but delivers nothing while the Sensors permission is off. */
    @Test fun aCompassWithoutDataPointsToTheSensorsPermissionInsteadOfSayingThereIsNone() {
        val activity = open()
        field(activity, R.string.tri_locator).setText("IM98")
        click(activity, R.string.tri_compass)
        click(activity, R.string.tri_compass)
        assertEquals(app.getString(R.string.live_compass_waiting), status(activity))
    }

    private fun shows(activity: Activity, id: Int, vararg args: Any) = texts(activity).any { it.text.toString() == app.getString(id, *args) }
    private fun time(seconds: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(seconds))

    @Test fun foxTimerNamesTheFoxVibratesBeforeTheChangeAndRespectsATypedFox() {
        RadioStore(app).use { it.session("Field") }
        val activity = open()
        // Robolectric does not advance the wall clock with the looper, so the timer is moved instead.
        fun startedAgo(ms: Long) {
            ReflectionHelpers.setField(activity, "foxTimer", FoxTimer(3, 30, System.currentTimeMillis() - ms))
            time(1)
        }
        field(activity, R.string.fox_timer_count).setText("0")
        click(activity, R.string.fox_timer_sync)
        assertEquals(app.getString(R.string.fox_timer_err_count), status(activity))
        assertTrue(shows(activity, R.string.fox_timer_stopped))
        field(activity, R.string.fox_timer_count).setText("3")
        field(activity, R.string.fox_timer_seconds).setText("30")
        click(activity, R.string.fox_timer_sync)
        assertTrue(shows(activity, R.string.fox_timer_live, 1, 3, 30, 2))
        val vibrator = shadowOf(activity.getSystemService(Vibrator::class.java))
        assertFalse(vibrator.isVibrating)
        val fox = activity.findViewById<EditText>(R.id.fox_number)
        startedAgo(31_000)
        assertEquals("2", fox.text.toString())
        assertFalse(vibrator.isVibrating)
        // An observation already begun keeps its fox when the turn changes.
        val notes = activity.findViewById<EditText>(R.id.observation_notes)
        notes.setText("north")
        startedAgo(61_000)
        assertEquals("2", fox.text.toString())
        notes.setText("")
        startedAgo(52_000)
        assertNotNull(vibrator.pattern)
        fox.setText("1")
        startedAgo(61_000)
        assertEquals("1", fox.text.toString())
        assertNotNull(FoxTimerStore(app).load(System.currentTimeMillis()))
        click(activity, R.string.fox_timer_stop)
        assertNull(FoxTimerStore(app).load(System.currentTimeMillis()))
    }

    @Test fun missingRadiosAreNamedInsteadOfShowingALevel() {
        val activity = open()
        click(activity, R.string.ardf_level_start)
        assertEquals(app.getString(R.string.ardf_level_no_radio), status(activity))
        assertTrue(shows(activity, R.string.ardf_level_none))
        assertTrue(shows(activity, R.string.ardf_level_start))
        click(activity, R.string.ardf_level_use)
        assertEquals(app.getString(R.string.ardf_level_none), status(activity))
        click(activity, R.string.ardf_device_read)
        assertEquals(app.getString(R.string.ardf_device_no_radio), status(activity))
    }

    @Test fun estimateOpensInAMapAndAMissingMapAppIsSaid() {
        val hunt = HuntSession(id = "h", name = "Fox (1)", observations = listOf(
            BearingObservation("a", "EA5XXX", 40.0, -3.0, 45.0, 5.0, utc = Instant.EPOCH),
            BearingObservation("b", "EA1ABC", 40.0, -2.9, 315.0, 5.0, utc = Instant.EPOCH)))
        val estimate = Triangulation.estimate(hunt.observations)
        val activity = open(hunt)
        click(activity, R.string.tri_open_map)
        val uri = shadowOf(activity).nextStartedActivity.data.toString()
        assertEquals("%.6f,%.6f".format(java.util.Locale.ROOT, estimate.latitude, estimate.longitude), uri.removePrefix("geo:").substringBefore('?'))
        assertTrue(uri, uri.endsWith("(TX%20Fox%20(1))"))
        shadowOf(app).checkActivities(true)
        click(activity, R.string.tri_open_map)
        assertEquals(app.getString(R.string.tri_no_map_app), status(activity))
    }

    @Test fun routeIsRecordedOnlyWhileAskedAndVisible() {
        shadowOf(app).grantPermissions(*PhoneLocation.PERMISSIONS)
        val activity = open()
        val location = shadowOf(activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager)
        location.setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        fun fix(latitude: Double, accuracy: Float = 5f) {
            location.simulateLocation(Location(LocationManager.GPS_PROVIDER).apply {
                this.latitude = latitude; longitude = -3.0; this.accuracy = accuracy; time = System.currentTimeMillis()
                elapsedRealtimeNanos = android.os.SystemClock.elapsedRealtimeNanos()
            })
            time(10)
        }
        fun route() = HuntTrack(app, "h").segments().map { segment -> segment.map { it.latitude } }
        fix(40.0)
        assertEquals(emptyList<Any>(), route())
        click(activity, R.string.track_start)
        fix(40.1)
        fix(40.2, 80f)
        controller!!.pause().stop()
        fix(40.3)
        controller!!.start().resume()
        fix(40.4)
        click(activity, R.string.track_stop)
        fix(40.5)
        assertEquals(listOf(listOf(40.1), listOf(40.4)), route())
        click(activity, R.string.track_delete)
        ShadowAlertDialog.getLatestAlertDialog().getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick()
        time(1)
        assertEquals(emptyList<Any>(), route())
    }

    @Test fun aLevelWithoutAKnownScaleIsNotCopiedAsSUnits() {
        val activity = open()
        ReflectionHelpers.setField(activity, "signalModel", RigModel.THD75)
        ReflectionHelpers.getField<SignalHistory>(activity, "signal").add(0, 3 * 51)
        click(activity, R.string.ardf_level_use)
        assertEquals(app.getString(R.string.ardf_level_no_scale, "3/5"), status(activity))
    }

    @Test fun theBluetoothRadioOfTheCatScreenIsUsedAndABluetoothSwitchedOffIsSaid() {
        RigChoice(RigModel.FT817, 4800, 0xA4, true, "00:11:22:33:44:55", "test", null)
            .save(app.getSharedPreferences(RigActivity.PREFERENCES, Context.MODE_PRIVATE))
        val activity = open()
        shadowOf(app.getSystemService(android.bluetooth.BluetoothManager::class.java).adapter).setEnabled(false)
        click(activity, R.string.ardf_level_start)
        assertEquals(app.getString(R.string.rotor_err_ble_off), status(activity))
        assertTrue(shows(activity, R.string.ardf_level_start))
    }
}
