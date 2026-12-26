package org.bricohams.radio

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.EditText
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.SensorEventBuilder
import org.robolectric.shadows.ShadowSensor

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class GeoPointingActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun text(activity: GeoPointingActivity, phrase: String) = views(activity.window.decorView).filterIsInstance<TextView>()
        .any { it.visibility == View.VISIBLE && it.text.contains(phrase) }

    @Test fun thePhoneCompassGuidesTheDishAndStopsWithTheScreen() {
        val manager = RuntimeEnvironment.getApplication().getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val sensor = ShadowSensor.newInstance(Sensor.TYPE_ROTATION_VECTOR)
        shadowOf(manager).addSensor(sensor)
        val controller = Robolectric.buildActivity(GeoPointingActivity::class.java).setup()
        try {
            val activity = controller.get()
            assertTrue(text(activity, "Falta tu posición"))
            assertFalse(shadowOf(manager).hasListener(null))
            val edits = views(activity.window.decorView).filterIsInstance<EditText>()
            edits[0].setText("37.4"); edits[1].setText("-5.9")
            assertTrue(text(activity, "Esperando datos de la brújula"))
            // Flat on a table with the top edge to magnetic north: the satellite is to the right and above.
            shadowOf(manager).sendSensorEventToListeners(SensorEventBuilder.newBuilder().setSensor(sensor)
                .setValues(floatArrayOf(0f, 0f, 0f, 1f)).build())
            assertTrue(text(activity, "a la derecha")); assertTrue(text(activity, "Sube 3"))
            assertTrue(text(activity, "borde superior"))
            assertTrue(activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0)
            controller.pause()
            assertEquals(0, shadowOf(manager).listeners.size)
        } finally { controller.stop().destroy() }
    }
}
