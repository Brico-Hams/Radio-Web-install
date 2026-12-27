package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.os.Looper
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.Spinner
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter.from
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

/** Text over the picture, camera, shared pictures and remembered settings of the screens that send SSTV. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 34], qualifiers = "es")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SstvSendingTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private val shared = Uri.parse("content://org.example.gallery/1")

    @Before fun profile() = ProfileStore.save(app, StationProfile(ProfileRadio.UVK5, "EA5XXX", null))

    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun button(activity: Activity, label: Int) =
        views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(label) }
    private fun shows(activity: Activity, label: Int) =
        views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains(activity.getString(label)) }
    private fun spinner(activity: Activity, label: Int) =
        views(activity.window.decorView).filterIsInstance<Spinner>().single { it.contentDescription == activity.getString(label) }
    private fun await(activity: Activity, worker: String = "worker") = repeat(4) {
        ReflectionHelpers.getField<ExecutorService>(activity, worker).submit {}.get(20, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun picture(colour: Int = Color.BLUE): ByteArray {
        val bitmap = Bitmap.createBitmap(640, 480, Bitmap.Config.ARGB_8888).apply { eraseColor(colour) }
        return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }
    private fun outgoing(activity: Activity, field: String = "outgoing") =
        (ReflectionHelpers.getField<ImageView>(activity, field).drawable as? BitmapDrawable)?.bitmap
    private fun outcome(activity: Activity, code: Int, result: Int, uri: Uri? = null) =
        ReflectionHelpers.callInstanceMethod<Unit>(activity, "onActivityResult", from(Int::class.javaPrimitiveType, code),
            from(Int::class.javaPrimitiveType, result), from(Intent::class.java, uri?.let { Intent().setData(it) }))
    private fun answer(activity: Activity, code: Int, granted: Boolean) =
        ReflectionHelpers.callInstanceMethod<Unit>(activity, "onRequestPermissionsResult", from(Int::class.javaPrimitiveType, code),
            from(Array<String>::class.java, arrayOf(Manifest.permission.CAMERA)),
            from(IntArray::class.java, intArrayOf(if (granted) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED)))
    private fun share(type: String?, uri: Uri?) = Intent(app, LiveAudioActivity::class.java).setAction(Intent.ACTION_SEND)
        .setType(type).apply { if (uri != null) putExtra(Intent.EXTRA_STREAM, uri) }
    private fun <T : Activity> open(type: Class<T>, intent: Intent? = null, check: (T) -> Unit) {
        val controller = Robolectric.buildActivity(type, intent).setup()
        try { check(controller.get()) } finally { controller.pause().stop().destroy() }
    }

    @Test fun anotherAppCanSharePicturesAndOnlyPictures() {
        fun offered(type: String) = app.packageManager.queryIntentActivities(Intent(Intent.ACTION_SEND).setType(type), 0)
            .any { it.activityInfo.name == LiveAudioActivity::class.java.name }
        assertTrue(offered("image/jpeg"))
        assertFalse(offered("audio/x-wav"))
    }

    @Test fun aSharedPictureIsShownAndNeverSentByItself() {
        shadowOf(app.contentResolver).registerInputStream(shared, picture().inputStream())
        open(LiveAudioActivity::class.java, share("image/png", shared)) { activity ->
            var opened = 0
            activity.sinkFactory = { opened++; throw IllegalStateException("no output in this test") }
            await(activity)
            assertEquals(Color.BLUE, outgoing(activity)?.getPixel(160, 120))
            assertTrue(shows(activity, R.string.parity_photo_ready))
            assertTrue(button(activity, R.string.live_send).isEnabled)
            assertNull(ShadowAlertDialog.getLatestAlertDialog())
            assertEquals(0, opened)
        }
    }

    @Test fun whatIsNotAPictureIsRefusedWithAMessage() {
        for ((type, uri) in listOf("text/plain" to shared, null to shared, "image/png" to null, "image/png" to Uri.parse("file:///data/x.png")))
            open(LiveAudioActivity::class.java, share(type, uri)) { activity ->
                await(activity)
                assertTrue(shows(activity, R.string.gap_sstv_share_invalid))
                assertFalse(button(activity, R.string.live_send).isEnabled)
            }
        shadowOf(app.contentResolver).registerInputStream(shared, "not a picture".byteInputStream())
        open(LiveAudioActivity::class.java, share("image/png", shared)) { activity ->
            await(activity)
            assertTrue(shows(activity, R.string.cat_image_unknown))
            assertFalse(button(activity, R.string.live_send).isEnabled)
        }
        shadowOf(app.contentResolver).registerInputStream(shared, ByteArray((20 shl 20) + 1).inputStream())
        open(LiveAudioActivity::class.java, share("image/png", shared)) { activity ->
            await(activity)
            assertTrue(views(activity.window.decorView).filterIsInstance<TextView>().any { it.text.contains(activity.getString(R.string.err_file_too_large, 20)) })
            assertFalse(button(activity, R.string.live_send).isEnabled)
        }
    }

    @Test fun theCameraWritesOnePrivateFileThatIsDeletedOnceRead() {
        open(LiveAudioActivity::class.java) { activity ->
            button(activity, R.string.gap_sstv_camera).performClick()
            // Robolectric records the permission dialog as a started activity.
            assertNotEquals("the permission comes first", MediaStore.ACTION_IMAGE_CAPTURE, shadowOf(activity).nextStartedActivityForResult?.intent?.action)
            answer(activity, 64, false)
            assertTrue(shows(activity, R.string.gap_sstv_camera_denied))
            shadowOf(app).grantPermissions(Manifest.permission.CAMERA)
            answer(activity, 64, true)
            val request = shadowOf(activity).nextStartedActivityForResult
            assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, request.intent.action)
            assertTrue(request.intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
            @Suppress("DEPRECATION") val target = request.intent.getParcelableExtra<Uri>(MediaStore.EXTRA_OUTPUT)!!
            assertEquals("content", target.scheme)
            val provider = app.packageManager.resolveContentProvider(target.authority!!, 0)!!
            assertEquals(SstvPhotoProvider::class.java.name, provider.name)
            assertFalse(provider.exported); assertTrue(provider.grantUriPermissions)
            app.contentResolver.openFileDescriptor(target, "w")!!.use { java.io.FileOutputStream(it.fileDescriptor).write(picture()) }
            assertTrue(SstvCamera.file(app).length() > 0)
            // Android may have recreated the screen while the camera was in front.
            open(LiveAudioActivity::class.java) { again ->
                outcome(again, 64, Activity.RESULT_OK)
                await(again)
                assertEquals(Color.BLUE, outgoing(again)?.getPixel(160, 120))
                assertFalse(SstvCamera.file(app).exists())
                outcome(again, 64, Activity.RESULT_CANCELED)
                assertTrue(shows(again, R.string.sstv_cancelled))
                assertTrue("the earlier photo is still there", button(again, R.string.live_send).isEnabled)
                outcome(again, 64, Activity.RESULT_OK)
                await(again)
                assertTrue(shows(again, R.string.cat_image_unknown))
            }
        }
    }

    @Test fun aPhoneWithoutCameraAppIsToldSo() {
        shadowOf(app).grantPermissions(Manifest.permission.CAMERA)
        shadowOf(app).checkActivities(true)
        open(LiveAudioActivity::class.java) { activity ->
            button(activity, R.string.gap_sstv_camera).performClick()
            assertTrue(shows(activity, R.string.gap_sstv_no_camera))
        }
    }

    @Test fun settingsAreRememberedButNotThePicture() {
        open(LiveAudioActivity::class.java) { activity ->
            activity.findViewById<EditText>(R.id.sstv_caption).setText("CQ\nEA5XXX")
            for ((label, position) in listOf(R.string.live_send_mode to SstvModes.ALL.indexOf(SstvModes.PD120), R.string.gap_sstv_place to 2,
                R.string.gap_sstv_size to 0, R.string.gap_sstv_colour to 3)) spinner(activity, label).setSelection(position)
            shadowOf(Looper.getMainLooper()).idle()
        }
        // A screen that does not offer that mode must not make the others forget it.
        open(CatActivity::class.java) { shadowOf(Looper.getMainLooper()).idle() }
        open(LiveAudioActivity::class.java) { activity ->
            shadowOf(Looper.getMainLooper()).idle()
            assertEquals(SstvModes.PD120.name, spinner(activity, R.string.live_send_mode).selectedItem)
            assertEquals(SstvCaption("CQ\nEA5XXX", SstvCaption.Place.BOTTOM, SstvCaption.Size.SMALL, SstvCaption.Colour.BLACK),
                ReflectionHelpers.getField<SstvCaptionView>(activity, "caption").caption)
            assertFalse(button(activity, R.string.live_send).isEnabled)
        }
    }

    @Test fun theRadioScreensPrintTheTextToo() {
        app.getSharedPreferences("sstv", Context.MODE_PRIVATE).edit().putString("caption", "CQ").putString("caption-colour", "YELLOW").commit()
        for ((type, codes) in listOf(CatActivity::class.java to listOf(70, 73), RigActivity::class.java to listOf(72, 77))) for (code in codes) open(type) { activity ->
            shadowOf(app.contentResolver).registerInputStream(shared, picture().inputStream())
            SstvCamera.file(app).apply { parentFile!!.mkdirs(); writeBytes(picture()) }
            outcome(activity, code, Activity.RESULT_OK, shared.takeIf { code == codes[0] })
            await(activity, "audioWorker")
            val frame = outgoing(activity, "picture")!!
            val top = (0 until 40).flatMap { y -> (0 until frame.width).map { frame.getPixel(it, y) } }
            assertTrue("${type.simpleName} $code", SstvCaption.Colour.YELLOW.fill in top)
            assertNotNull("asks before transmitting", ShadowAlertDialog.getLatestAlertDialog())
        }
    }

    @Test fun theQuanshengLinkStaysOpenBehindThePickerAndTheCamera() {
        shadowOf(app).grantPermissions(Manifest.permission.CAMERA)
        for (label in listOf(R.string.cat_send_robot36, R.string.gap_sstv_camera)) {
            var closed = 0
            val port = object : RadioBytes by ScriptedRadio() { override fun close() { closed++ } }
            val controller = Robolectric.buildActivity(CatActivity::class.java).setup()
            val activity = controller.get()
            ReflectionHelpers.setField(activity, "transport", port)
            ReflectionHelpers.setField(activity, "protocol", CatProtocol(port))
            shadowOf(app.contentResolver).registerInputStream(shared, picture().inputStream())
            button(activity, label).performClick()
            controller.pause().stop()
            if (label == R.string.gap_sstv_camera) SstvCamera.file(app).writeBytes(picture())
            await(activity)
            assertEquals("the picture needs the radio", 0, closed)
            controller.restart()
            outcome(activity, if (label == R.string.gap_sstv_camera) 73 else 70, Activity.RESULT_OK, shared)
            controller.resume()
            await(activity, "audioWorker")
            assertEquals(activity.getString(R.string.cat_transmit_title), shadowOf(ShadowAlertDialog.getLatestAlertDialog()).title.toString())
            controller.pause().stop()
            await(activity)
            assertEquals("leaving the screen still closes it", 1, closed)
            controller.destroy()
        }
    }
}
