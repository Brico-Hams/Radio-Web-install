package org.bricohams.radio

import android.app.Activity
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter.from
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class SstvActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun result(activity: SstvActivity, code: Int, uri: Uri) {
        ReflectionHelpers.callInstanceMethod<Unit>(activity, "onActivityResult",
            from(Int::class.javaPrimitiveType, code), from(Int::class.javaPrimitiveType, Activity.RESULT_OK),
            from(Intent::class.java, Intent().setData(uri)))
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(15, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun wav(audio: PcmAudio): ByteArray {
        val size = audio.samples.size * 2
        return ByteBuffer.allocate(size + 44).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray()); putInt(size + 36); put("WAVEfmt ".toByteArray()); putInt(16)
            putShort(1); putShort(1); putInt(audio.sampleRate); putInt(audio.sampleRate * 2); putShort(2); putShort(16)
            put("data".toByteArray()); putInt(size)
            audio.samples.forEach { putShort(it) }
        }.array()
    }
    @Test fun decodesWavAndExportsActualPngThenRotationClearsPreview() {
        val controller = Robolectric.buildActivity(SstvActivity::class.java).setup()
        try {
            val activity = controller.get()
            val input = Uri.parse("content://test/robot36.wav")
            shadowOf(activity.contentResolver).registerInputStream(input, ByteArrayInputStream(wav(Robot36Test().signal())))
            result(activity, 50, input)
            assertTrue(views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains("Imagen completa") })
            assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == "Guardar imagen PNG" }.isEnabled)
            val output = Uri.parse("content://test/image.png")
            val bytes = ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(output, bytes)
            result(activity, 51, output)
            val png = bytes.toByteArray()
            val image = BitmapFactory.decodeByteArray(png, 0, png.size)
            assertNotNull(image)
            assertEquals(320, image.width)
            assertEquals(240, image.height)
            controller.recreate()
            assertFalse(views(controller.get().window.decorView).filterIsInstance<Button>()
                .single { it.text == "Guardar imagen PNG" }.isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test @Config(sdk = [34], qualifiers = "es")
    fun finishedPictureGoesToTheGalleryOnceAndIsSharedFromThere() {
        for (automatic in listOf(true, false)) {
            val controller = Robolectric.buildActivity(SstvActivity::class.java).setup()
            try {
                val activity = controller.get()
                val resolver = shadowOf(activity.contentResolver)
                val before = resolver.insertStatements.size
                views(activity.window.decorView).filterIsInstance<android.widget.CheckBox>().single().isChecked = automatic
                val share = views(activity.window.decorView).filterIsInstance<Button>().single { it.text == "Compartir imagen" }
                assertFalse(share.isEnabled)
                val input = Uri.parse("content://test/robot36-$automatic.wav")
                resolver.registerInputStream(input, ByteArrayInputStream(wav(Robot36Test().signal())))
                result(activity, 50, input)
                assertEquals(if (automatic) 1 else 0, resolver.insertStatements.size - before)
                assertNull(shadowOf(activity).nextStartedActivity)
                share.performClick()
                ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(15, TimeUnit.SECONDS)
                shadowOf(Looper.getMainLooper()).idle()
                assertEquals(1, resolver.insertStatements.size - before)
                val values = resolver.insertStatements.last().contentValues
                assertEquals("Pictures/RadiCodex", values.getAsString("relative_path"))
                assertEquals("image/png", values.getAsString("mime_type"))
                assertEquals(0, resolver.updateStatements.last().contentValues.getAsInteger("is_pending"))
                @Suppress("DEPRECATION")
                val sent = shadowOf(activity).nextStartedActivity.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
                assertEquals(Intent.ACTION_SEND, sent.action)
                assertEquals("image/png", sent.type)
                @Suppress("DEPRECATION")
                assertEquals(sent.clipData!!.getItemAt(0).uri, sent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
                assertTrue(sent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
            } finally { controller.pause().stop().destroy() }
        }
    }
    @Test fun aLockedModeReadsAPictureWhoseHeaderIsNotSupported() {
        val controller = Robolectric.buildActivity(SstvActivity::class.java).setup()
        try {
            val activity = controller.get()
            fun open(name: String) {
                val input = Uri.parse("content://test/$name.wav")
                shadowOf(activity.contentResolver).registerInputStream(input, ByteArrayInputStream(wav(Robot36Test().signal(vis = 5))))
                result(activity, 50, input)
            }
            fun shown(phrase: String) = views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains(phrase) }
            open("auto")
            assertTrue(shown("SSTV no completado"))
            views(activity.window.decorView).filterIsInstance<android.widget.Spinner>().single().setSelection(1)
            open("locked")
            assertTrue(shown("Imagen "))
            assertEquals(320, ReflectionHelpers.getField<android.graphics.Bitmap>(activity, "bitmap").width)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun invalidAudioShowsErrorAndNeverOffersPng() {
        val controller = Robolectric.buildActivity(SstvActivity::class.java).setup()
        try {
            val activity = controller.get()
            val input = Uri.parse("content://test/invalid.wav")
            shadowOf(activity.contentResolver).registerInputStream(input, ByteArrayInputStream(ByteArray(50)))
            result(activity, 50, input)
            assertTrue(views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains("SSTV no completado") })
            assertFalse(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == "Guardar imagen PNG" }.isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
}
