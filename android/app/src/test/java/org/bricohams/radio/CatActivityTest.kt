package org.bricohams.radio

import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class CatActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun click(activity: CatActivity, label: String) {
        assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == label }.performClick())
    }
    private fun text(activity: CatActivity) = views(activity.window.decorView).filterIsInstance<TextView>().joinToString("\n") { it.text }
    @Test fun theReceivedPictureIsSavedAsPng() {
        val controller = Robolectric.buildActivity(CatActivity::class.java).setup()
        try {
            val activity = controller.get()
            fun save() = views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(R.string.rig_save_picture) }
            assertEquals("nothing to save yet", View.GONE, save().visibility)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "showReceived", ReflectionHelpers.ClassParameter.from(
                android.graphics.Bitmap::class.java, android.graphics.Bitmap.createBitmap(320, 240, android.graphics.Bitmap.Config.ARGB_8888)))
            assertEquals(View.VISIBLE, save().visibility)
            save().performClick()
            val request = shadowOf(activity).nextStartedActivityForResult
            assertEquals(android.content.Intent.ACTION_CREATE_DOCUMENT, request.intent.action)
            assertEquals("image/png", request.intent.type)
            val target = android.net.Uri.parse("content://test/received.png")
            val bytes = java.io.ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(target, bytes)
            shadowOf(activity).receiveResult(request.intent, android.app.Activity.RESULT_OK, android.content.Intent().setData(target))
            ReflectionHelpers.getField<ExecutorService>(activity, "audioWorker").submit {}.get(10, TimeUnit.SECONDS)
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(bytes.size() > 0)
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.sstv_saved)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun noUsbDoesNotGuessDeviceAndFrequencySurvivesRotation() {
        val controller = Robolectric.buildActivity(CatActivity::class.java).setup()
        try {
            val activity = controller.get()
            click(activity, "Elegir dispositivo USB")
            assertTrue(text(activity).contains("No hay dispositivo USB reconocido"))
            activity.findViewById<EditText>(R.id.cat_frequency).setText("145.80000")
            controller.recreate()
            assertEquals("145.80000", controller.get().findViewById<EditText>(R.id.cat_frequency).text.toString())
            click(controller.get(), "Sintonizar RX (se renueva hasta STOP)")
            val executor = ReflectionHelpers.getField<ExecutorService>(controller.get(), "worker")
            executor.submit {}.get(5, TimeUnit.SECONDS)
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(text(controller.get()).contains("Conecta primero USB."))
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun invalidFrequencyDoesNotStartUsbAndLeavingSuspends() {
        val controller = Robolectric.buildActivity(CatActivity::class.java).setup()
        try {
            val activity = controller.get()
            for (frequency in listOf("", "200", "145.800001", "999999999999999999999", "-1")) {
                activity.findViewById<EditText>(R.id.cat_frequency).setText(frequency)
                click(activity, "Sintonizar RX (se renueva hasta STOP)")
                assertTrue(text(activity).contains("Introduce MHz"))
            }
            controller.pause().stop()
            assertTrue(text(activity).contains("CAT suspendido"))
            controller.start().resume()
            assertTrue(text(activity).contains("elegir y conectar USB de nuevo"))
        } finally { controller.pause().stop().destroy() }
    }
}
