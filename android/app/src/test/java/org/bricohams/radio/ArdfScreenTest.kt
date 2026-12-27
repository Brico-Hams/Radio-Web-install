package org.bricohams.radio

import android.app.Activity
import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorManager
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
import org.robolectric.shadows.ShadowSensor
import org.robolectric.util.ReflectionHelpers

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
}
