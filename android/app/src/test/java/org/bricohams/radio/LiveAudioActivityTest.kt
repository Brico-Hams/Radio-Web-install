package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.Spinner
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
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class LiveAudioActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun button(activity: LiveAudioActivity, label: Int): Button =
        views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(label) }
    private fun await(activity: LiveAudioActivity) {
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(20, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun text(activity: LiveAudioActivity, phrase: String) =
        views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains(phrase) }

    @Test fun permissionCallbackNeverStartsRecordingAndDenialIsVisible() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            var opened = false
            ReflectionHelpers.setField(activity, "captureFactory", { opened = true; LiveAudio() })
            button(activity, R.string.live_start).performClick()
            assertFalse(opened)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "onRequestPermissionsResult",
                from(Int::class.javaPrimitiveType, 60), from(Array<String>::class.java, arrayOf(Manifest.permission.RECORD_AUDIO)),
                from(IntArray::class.java, intArrayOf(PackageManager.PERMISSION_DENIED)))
            assertTrue(text(activity, "Sin permiso de micrófono"))
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "onRequestPermissionsResult",
                from(Int::class.javaPrimitiveType, 60), from(Array<String>::class.java, arrayOf(Manifest.permission.RECORD_AUDIO)),
                from(IntArray::class.java, intArrayOf(PackageManager.PERMISSION_GRANTED)))
            assertFalse(opened)
            assertTrue(text(activity, "Pulsa iniciar"))
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun capturedRobot36ProducesImageAndControlsRecoverWithoutRetainingAudio() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val audio = Robot36Test().signal(48000)
            lateinit var capture: LiveAudio
            var offset = 0
            val source = object : LiveAudioTest.Source() {
                override fun read(buffer: ShortArray, count: Int): Int {
                    val size = minOf(count, audio.samples.size - offset)
                    audio.samples.copyInto(buffer, 0, offset, offset + size)
                    offset += size
                    if (offset == audio.samples.size) capture.stop()
                    return size
                }
            }
            capture = LiveAudio { source }
            ReflectionHelpers.setField(activity, "captureFactory", { capture })
            activity.findViewById<Spinner>(R.id.live_mode).setSelection(1)
            button(activity, R.string.live_start).performClick()
            await(activity)
            assertTrue(text(activity, "Imagen completa"))
            val bitmap = ReflectionHelpers.getField<Bitmap>(activity, "bitmap")
            assertEquals(320, bitmap.width); assertEquals(240, bitmap.height)
            assertTrue(source.stopped && source.closed)
            assertTrue(button(activity, R.string.sstv_export).isEnabled)
            assertTrue(button(activity, R.string.live_start).isEnabled)
            assertFalse(button(activity, R.string.live_stop).isEnabled)
            val uri = Uri.parse("content://test/live-robot36.png")
            val bytes = ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(uri, bytes)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "onActivityResult",
                from(Int::class.javaPrimitiveType, 61), from(Int::class.javaPrimitiveType, Activity.RESULT_OK),
                from(Intent::class.java, Intent().setData(uri)))
            await(activity)
            val png = bytes.toByteArray()
            val exported = BitmapFactory.decodeByteArray(png, 0, png.size)
            assertEquals(320, exported.width); assertEquals(240, exported.height)
            assertTrue(text(activity, activity.getString(R.string.sstv_saved)))
            controller.recreate()
            assertFalse(button(controller.get(), R.string.sstv_export).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun leavingScreenCancelsBlockedMicrophoneAndNeverResumesOnReturn() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val entered = CountDownLatch(1)
            val released = CountDownLatch(1)
            val source = object : LiveAudioTest.Source() {
                override fun read(buffer: ShortArray, count: Int): Int {
                    entered.countDown()
                    check(released.await(5, TimeUnit.SECONDS))
                    return -3
                }
                override fun stop() { super.stop(); released.countDown() }
            }
            ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio { source } })
            button(activity, R.string.live_start).performClick()
            assertTrue(entered.await(5, TimeUnit.SECONDS))
            assertTrue(button(activity, R.string.live_start).keepScreenOn)
            controller.pause().stop()
            await(activity)
            assertTrue(source.stopped && source.closed)
            controller.start().resume()
            assertTrue(text(activity, "Captura cancelada"))
            assertFalse(button(activity, R.string.live_start).keepScreenOn)
            assertTrue(button(activity, R.string.live_start).isEnabled)
            assertFalse(button(activity, R.string.live_stop).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun capturedMorseFindsToneAndSpeedByItself() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val audio = MorseAudioTest().audio(48000, "... --- ... / . .- .----", 15)
            lateinit var capture: LiveAudio
            var offset = 0
            val source = object : LiveAudioTest.Source() {
                override fun read(buffer: ShortArray, count: Int): Int {
                    val size = minOf(count, audio.samples.size - offset)
                    audio.samples.copyInto(buffer, 0, offset, offset + size)
                    offset += size
                    if (offset == audio.samples.size) capture.stop()
                    return size
                }
            }
            capture = LiveAudio { source }
            ReflectionHelpers.setField(activity, "captureFactory", { capture })
            button(activity, R.string.live_start).performClick()
            await(activity)
            assertTrue(text(activity, "SOS EA1"))
            assertTrue(text(activity, "700 Hz"))
            assertTrue(source.closed)
            assertFalse(button(activity, R.string.sstv_export).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    /** Delivers [audio] at once and then blocks like a quiet microphone until the capture is stopped. */
    private fun heardSoFar(audio: ShortArray, drained: CountDownLatch) = object : LiveAudioTest.Source() {
        private var offset = 0
        private val released = CountDownLatch(1)
        override fun read(buffer: ShortArray, count: Int): Int {
            if (offset == audio.size) { drained.countDown(); check(released.await(60, TimeUnit.SECONDS)); return -3 }
            val size = minOf(count, audio.size - offset)
            audio.copyInto(buffer, 0, offset, offset + size)
            offset += size
            return size
        }
        override fun stop() { super.stop(); released.countDown() }
    }
    private fun tick(activity: LiveAudioActivity, seconds: Long) {
        shadowOf(Looper.getMainLooper()).idleFor(seconds, TimeUnit.SECONDS)
        ReflectionHelpers.getField<ExecutorService>(activity, "probe").submit {}.get(60, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    @Test fun morseTextAppearsBeforeStopIsPressed() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val drained = CountDownLatch(1)
            val source = heardSoFar(MorseAudioTest().audio(48000, "... --- ... / . .- .----", 15).samples, drained)
            ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio { source } })
            button(activity, R.string.live_start).performClick()
            assertTrue(drained.await(5, TimeUnit.SECONDS))
            tick(activity, 1)
            assertTrue(text(activity, "SOS EA1"))
            assertTrue(button(activity, R.string.live_stop).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun sstvPictureIsShownWhileItArrivesAndTheCaptureEndsByItself() {
        val signal = Robot36Test().signal(48000).samples
        for (whole in listOf(false, true)) {
            val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
            try {
                val activity = controller.get()
                shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
                val drained = CountDownLatch(1)
                val source = heardSoFar(if (whole) signal + ShortArray(48000 * 3) else signal.copyOf(48000 * 15), drained)
                ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio(LiveAudio.SSTV_SECONDS) { source } })
                activity.findViewById<Spinner>(R.id.live_mode).setSelection(1)
                button(activity, R.string.live_start).performClick()
                assertTrue(drained.await(5, TimeUnit.SECONDS))
                tick(activity, 4)
                if (whole) await(activity)
                assertEquals(320, ReflectionHelpers.getField<Bitmap>(activity, "bitmap").width)
                if (whole) {
                    assertTrue(source.closed)
                    assertTrue(text(activity, "Imagen completa"))
                } else {
                    assertTrue(text(activity, "Decodificando Robot36"))
                    assertFalse(source.closed)
                }
            } finally { controller.pause().stop().destroy() }
        }
    }
    @Test @Config(sdk = [34], qualifiers = "es")
    fun continuousReceptionStoresEachPictureUntilStopIsPressed() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val signal = Sstv.encode(IntArray(320 * 240) { -1 }, 48000, SstvModes.ROBOT36)
            val drained = CountDownLatch(1)
            val source = heardSoFar(signal + signal + ShortArray(48000 * 3), drained)
            ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio(LiveAudio.SSTV_SECONDS) { source } })
            activity.findViewById<Spinner>(R.id.live_mode).setSelection(1)
            views(activity.window.decorView).filterIsInstance<android.widget.CheckBox>()
                .single { it.text == activity.getString(R.string.parity_continuous) }.isChecked = true
            button(activity, R.string.live_start).performClick()
            assertTrue(drained.await(10, TimeUnit.SECONDS))
            repeat(3) { tick(activity, 4) }
            // Long waits do not end it either.
            shadowOf(Looper.getMainLooper()).idleFor(LiveAudio.SSTV_WAIT_SECONDS + 60L, TimeUnit.SECONDS)
            assertFalse(source.closed)
            assertEquals(2, shadowOf(activity.contentResolver).insertStatements.size)
            assertEquals(2, ReflectionHelpers.getField<ViewGroup>(activity, "received").childCount)
            button(activity, R.string.live_stop).performClick()
            await(activity)
            assertTrue(source.closed)
            assertTrue(text(activity, "Imágenes recibidas: 2"))
            assertTrue(button(activity, R.string.live_start).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun aChosenPhotoIsPreparedTurnedAndSavedAsSignalWithoutEverPlaying() {
        ProfileStore.save(org.robolectric.RuntimeEnvironment.getApplication(), StationProfile(ProfileRadio.UVK5, "EA1ABC", null))
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            var opened = 0
            activity.sinkFactory = { opened++; throw IllegalStateException("no output in this test") }
            fun outcome(code: Int, uri: Uri) {
                ReflectionHelpers.callInstanceMethod<Unit>(activity, "onActivityResult",
                    from(Int::class.javaPrimitiveType, code), from(Int::class.javaPrimitiveType, Activity.RESULT_OK),
                    from(Intent::class.java, Intent().setData(uri)))
                repeat(3) { await(activity) }
            }
            for (label in listOf(R.string.live_send, R.string.parity_rotate, R.string.parity_save_wav)) assertFalse(button(activity, label).isEnabled)
            val photo = Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888)
            photo.eraseColor(android.graphics.Color.RED)
            for (x in 0 until 160) for (y in 0 until 240) photo.setPixel(x, y, android.graphics.Color.BLUE)
            val png = ByteArrayOutputStream().also { photo.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
            val input = Uri.parse("content://test/photo.png")
            shadowOf(activity.contentResolver).registerInputStream(input, png.inputStream())
            outcome(62, input)
            fun shown() = (ReflectionHelpers.getField<android.widget.ImageView>(activity, "outgoing").drawable as android.graphics.drawable.BitmapDrawable).bitmap
            assertEquals(android.graphics.Color.BLUE, shown().getPixel(20, 100))
            button(activity, R.string.parity_rotate).performClick()
            repeat(2) { await(activity) }
            assertEquals(android.graphics.Color.BLUE, shown().getPixel(160, 40))
            assertEquals(android.graphics.Color.RED, shown().getPixel(160, 180))
            val output = Uri.parse("content://test/signal.wav")
            val bytes = ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(output, bytes)
            outcome(63, output)
            assertTrue(text(activity, "No se ha transmitido nada"))
            val image = Sstv.decode(MorseAudio.readWav(bytes.toByteArray(), Sstv.MAX_SECONDS, Sstv.MAX_WAV_BYTES))
            assertEquals(SstvModes.ROBOT36, image.mode)
            assertTrue(image.complete)
            button(activity, R.string.live_send).performClick()
            repeat(2) { await(activity) }
            assertNotNull(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog())
            assertEquals(0, opened)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun waitingForAPictureNeverFillsTheBuffer() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val drained = CountDownLatch(1)
            val source = heardSoFar(ShortArray(48000 * 50), drained)
            val recording = LiveAudio(LiveAudio.SSTV_SECONDS) { source }
            ReflectionHelpers.setField(activity, "captureFactory", { recording })
            activity.findViewById<Spinner>(R.id.live_mode).setSelection(1)
            button(activity, R.string.live_start).performClick()
            assertTrue(drained.await(5, TimeUnit.SECONDS))
            tick(activity, 4)
            assertEquals(48000 * 20, recording.snapshot()!!.samples.size)
            assertTrue(text(activity, "esperando una imagen"))
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun hardwareFailureIsVisibleAndAllowsAnotherExplicitAttempt() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val source = object : LiveAudioTest.Source() {
                override fun read(buffer: ShortArray, count: Int) = -6
            }
            ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio { source } })
            button(activity, R.string.live_start).performClick()
            await(activity)
            assertTrue(text(activity, "Audio no completado"))
            assertTrue(text(activity, "-6"))
            assertTrue(source.closed)
            assertTrue(button(activity, R.string.live_start).isEnabled)
            assertFalse(button(activity, R.string.sstv_export).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun sixtySecondDeadlineStopsBlockedReadAndDoesNotRestart() {
        val controller = Robolectric.buildActivity(LiveAudioActivity::class.java).setup()
        try {
            val activity = controller.get()
            shadowOf(activity).grantPermissions(Manifest.permission.RECORD_AUDIO)
            val entered = CountDownLatch(1)
            val stopped = CountDownLatch(1)
            var reads = 0
            val source = object : LiveAudioTest.Source() {
                override fun read(buffer: ShortArray, count: Int): Int {
                    if (reads++ == 0) return super.read(buffer, count)
                    entered.countDown()
                    check(stopped.await(5, TimeUnit.SECONDS))
                    return -3
                }
                override fun stop() { super.stop(); stopped.countDown() }
            }
            ReflectionHelpers.setField(activity, "captureFactory", { LiveAudio { source } })
            button(activity, R.string.live_start).performClick()
            assertTrue(entered.await(5, TimeUnit.SECONDS))
            shadowOf(Looper.getMainLooper()).idleFor(60, TimeUnit.SECONDS)
            await(activity)
            assertTrue(source.stopped && source.closed)
            assertTrue(button(activity, R.string.live_start).isEnabled)
            assertFalse(button(activity, R.string.live_stop).isEnabled)
        } finally { controller.pause().stop().destroy() }
    }
}
