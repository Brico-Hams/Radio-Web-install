package org.bricohams.radio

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
import java.io.IOException
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class ChannelActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()

    private fun click(activity: ChannelActivity, label: String) {
        assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == label }.performClick())
    }

    private fun text(activity: ChannelActivity) =
        views(activity.window.decorView).filterIsInstance<TextView>().joinToString("\n") { it.text }

    private fun drain(activity: ChannelActivity) {
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(5, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test fun noUsbOrConfigurationNeverOffersAnUnprotectedWrite() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            click(activity, "1. Elegir dispositivo USB y conectar")
            assertTrue(text(activity).contains("No hay cable USB-serie o CDC reconocido"))
            click(activity, "6. Escribir en la radio y releer")
            assertTrue(text(activity).contains("Lee los canales antes de escribir"))
            click(activity, "2. Respaldo completo (Flash 2 MiB, 10-20 min)")
            drain(activity)
            assertTrue(text(activity).contains("Conecta primero la radio"))
            assertTrue(text(activity).contains("Sesión invalidada"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun leavingClearsChannelCopiesAndDoesNotResumeTheSession() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            val image = QuanshengChannelsTest.image()
            ReflectionHelpers.setField(activity, "original", image)
            ReflectionHelpers.setField(activity, "working", image.copyOf())
            ReflectionHelpers.setField(activity, "selected", 1)
            controller.pause().stop()
            drain(activity)
            assertNull(ReflectionHelpers.getField<ByteArray?>(activity, "original"))
            assertNull(ReflectionHelpers.getField<ByteArray?>(activity, "working"))
            assertNull(ReflectionHelpers.getField<Int?>(activity, "selected"))
            assertNull(ReflectionHelpers.getField<QuanshengBackups.Receipt?>(activity, "receipt"))
            controller.start().resume()
            click(activity, "6. Escribir en la radio y releer")
            assertTrue(text(activity).contains("Lee los canales antes de escribir"))
        } finally { controller.pause().stop().destroy() }
    }

    private fun load(activity: ChannelActivity) = QuanshengChannelsTest.image().also {
        ReflectionHelpers.setField(activity, "original", it)
        ReflectionHelpers.setField(activity, "working", it.copyOf())
    }

    @Test fun filePickerKeepsTheUsbSessionAndABadCsvDoesNotCloseIt() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            load(activity)
            var closed = false
            val port = object : RadioBytes {
                override fun write(bytes: ByteArray, timeoutMs: Int) = Unit
                override fun read(length: Int, timeoutMs: Int): ByteArray = throw IOException("No response")
                override fun close() { closed = true }
            }
            ReflectionHelpers.setField(activity, "transport", port)
            click(activity, "Importar canales de un CSV")
            val started = shadowOf(activity).nextStartedActivityForResult
            assertEquals(android.content.Intent.ACTION_OPEN_DOCUMENT, started.intent.action)
            controller.pause().stop()
            drain(activity)
            assertFalse(closed)
            val uri = android.net.Uri.parse("content://test/bad.csv")
            shadowOf(activity.contentResolver).registerInputStream(uri, "a,b\n1,2\n".byteInputStream())
            shadowOf(activity).receiveResult(started.intent, android.app.Activity.RESULT_OK, android.content.Intent().setData(uri))
            controller.start().resume()
            drain(activity)
            assertTrue(text(activity), text(activity).contains("cabecera no es la de un CSV"))
            assertFalse(closed)
            assertNotNull(ReflectionHelpers.getField<ByteArray?>(activity, "working"))
            // Leaving for any other reason still ends the session.
            controller.pause().stop()
            drain(activity)
            assertTrue(closed)
        } finally { controller.destroy() }
    }

    @Test fun aNewChannelStartsWithTheTransmitterLocked() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            assertTrue(ReflectionHelpers.getField<android.widget.CheckBox>(controller.get(), "txLock").isChecked)
            assertEquals("LOW1", ReflectionHelpers.getField<android.widget.Spinner>(controller.get(), "power").selectedItem)
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun deletingNeedsConfirmationAndTheWriteDialogListsTheChange() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            val image = load(activity)
            fun working() = ReflectionHelpers.getField<ByteArray>(activity, "working")
            ReflectionHelpers.setField(activity, "selected", 1)
            click(activity, "Borrar el canal elegido")
            assertArrayEquals(image, working())
            org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick()
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(QuanshengChannels.read(working()).isEmpty())
            click(activity, "6. Escribir en la radio y releer")
            assertTrue(text(activity).contains("respaldo"))
            ReflectionHelpers.setField(activity, "receipt", QuanshengBackups.Receipt(activity.filesDir, emptyMap(), "F4HWN v8.0.0", 0))
            click(activity, "6. Escribir en la radio y releer")
            val message = shadowOf(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog()).message.toString()
            assertTrue(message, message.contains("1. vacío (antes: REPE R1"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun aCountryTemplateGoesToFreeMemoriesOfTheLocalCopy() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            val image = load(activity)
            click(activity, "Añadir plantilla de un país")
            val dialog = org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog()
            val fields = views(dialog.window!!.decorView)
            // The smallest region that has channels keeps the template within the 1023 free memories.
            val region = fields.filterIsInstance<android.widget.Spinner>()[1]
            assertTrue(region.count > 1)
            region.setSelection(1)
            dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick()
            shadowOf(Looper.getMainLooper()).idle()
            val channels = QuanshengChannels.read(ReflectionHelpers.getField(activity, "working"))
            assertTrue(text(activity), channels.size > 1 && channels.drop(1).all { it.txLock })
            assertEquals(QuanshengChannels.read(image).single(), channels.first())
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun unsupportedFirmwareIsRefusedRightAfterIdentification() {
        val memory = QuanshengMemory(object : RadioBytes {
            private val buffer = java.util.ArrayDeque<Byte>()
            override fun write(bytes: ByteArray, timeoutMs: Int) =
                QuanshengFrames.encode(0x0515, "F4HWN v9.0.0".toByteArray().copyOf(16)).forEach(buffer::add)
            override fun read(length: Int, timeoutMs: Int) = ByteArray(length) { buffer.pollFirst() ?: throw IOException("empty") }
            override fun close() = Unit
        })
        val error = assertThrows(LocalizedArgumentException::class.java) { ChannelActivity.identifySupported(memory) }
        assertEquals(R.string.err_channels_v6_only, error.text.id)
    }

    @Test fun communicationErrorClosesTransportAndRequiresNewConnection() {
        val controller = Robolectric.buildActivity(ChannelActivity::class.java).setup()
        try {
            val activity = controller.get()
            var closed = false
            var writes = 0
            val port = object : RadioBytes {
                override fun write(bytes: ByteArray, timeoutMs: Int) {
                    writes++
                    throw IOException("Disconnected fixture")
                }
                override fun read(length: Int, timeoutMs: Int): ByteArray = throw IOException("No response")
                override fun close() { closed = true }
            }
            ReflectionHelpers.setField(activity, "transport", port)
            ReflectionHelpers.setField(activity, "memory", QuanshengMemory(port))
            click(activity, "2. Respaldo completo (Flash 2 MiB, 10-20 min)")
            drain(activity)
            assertTrue(closed)
            assertEquals(1, writes)
            assertNull(ReflectionHelpers.getField<RadioBytes?>(activity, "transport"))
            assertNull(ReflectionHelpers.getField<QuanshengMemory?>(activity, "memory"))
            assertTrue(text(activity).contains("Disconnected fixture"))
            click(activity, "2. Respaldo completo (Flash 2 MiB, 10-20 min)")
            drain(activity)
            assertEquals(1, writes)
            assertTrue(text(activity).contains("Conecta primero la radio"))
        } finally { controller.pause().stop().destroy() }
    }
}
