package org.bricohams.radiolink

import android.app.AlertDialog
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import org.bricohams.radio.ProfileRadio
import org.bricohams.radio.ProfileStore
import org.bricohams.radio.R
import org.bricohams.radio.StationProfile
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter.from
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class FerriteLinkActivityTest {
    private class Radio : FerriteTransport {
        lateinit var session: FerriteSession
        var written = ByteArray(0)
        var aprsOn = false
        val asked: MutableList<Int> = java.util.Collections.synchronizedList(ArrayList())
        override fun send(wire: ByteArray) {
            val p = FerriteProtocol.decodeFrame((if (wire[0].toInt() == 0) wire.drop(1) else wire.toList()).dropLast(1).toByteArray())
            val answer = when (p.type) {
                FerriteProtocol.HELLO -> byteArrayOf(0, 1, 0, 1, 0)
                FerriteProtocol.WRITE_MANY -> { written = p.payload; byteArrayOf(0, 1) }
                FerriteProtocol.READ_MANY -> byteArrayOf(0, 0, 0) + written.copyOfRange(1, written.size)
                FerriteProtocol.MSG_SEND -> byteArrayOf(0, if (aprsOn) 1 else 0)
                FerriteProtocol.MSGS -> byteArrayOf(0, 1, 0, 0, 5, 0, -1, -1, -1, -1, 6) + "EA5XXX".toByteArray() + byteArrayOf(2) + "73".toByteArray()
                else -> byteArrayOf(2)
            }
            asked += p.type
            session.onBytes(FerriteProtocol.frame(p.type or 0x80, p.seq, answer))
        }
        override fun close() {}
    }
    private fun channel(index: Int): RadioRecords.Channel {
        val raw = ByteArray(40)
        "CH ${index + 1}".toByteArray().copyInto(raw, 8)
        FerriteProtocol.putU32(raw, 4, 14_500_000L + index * 1250L)
        return RadioRecords.Channel(index, raw)
    }
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()

    @After fun drop() = FerriteConnection.drop()

    @Test fun aRadioThatStopsAnsweringGetsOneRefreshAtATime() {
        val controller = Robolectric.buildActivity(FerriteLinkActivity::class.java).setup()
        val activity = controller.get()
        try {
            val radio = Radio()
            FerriteConnection.adopt(FerriteSession(radio, 1000).also { radio.session = it; it.negotiate() }, null)
            val worker = ReflectionHelpers.getField<ExecutorService>(activity, "worker")
            val hold = java.util.concurrent.CountDownLatch(1)
            worker.execute { hold.await() }
            val tick = ReflectionHelpers.getField<Runnable>(activity, "batteryTick")
            tick.run()
            assertTrue(ReflectionHelpers.getField(activity, "refreshing"))
            tick.run()
            hold.countDown()
            worker.submit {}.get(20, TimeUnit.SECONDS)
            assertEquals("one refresh, not two", 1, radio.asked.count { it == FerriteProtocol.MSGS })
            assertFalse(ReflectionHelpers.getField(activity, "refreshing"))
        } finally { controller.pause().stop().destroy() }
    }

    /** With APRS mode off the radio keeps the message and sends it later: asking again would send it twice. */
    @Test fun aMessageWaitingForAprsModeIsNotReportedAsRefused() {
        val controller = Robolectric.buildActivity(FerriteLinkActivity::class.java).setup()
        val activity = controller.get()
        try {
            ProfileStore.save(activity, StationProfile(ProfileRadio.RT950_FERRITE, "EA5XXX", null))
            val radio = Radio()
            FerriteConnection.adopt(FerriteSession(radio, 1000).also { radio.session = it; it.negotiate() }, null)
            for ((on, notice) in listOf(false to R.string.ferrite_aprs_waiting, true to R.string.ferrite_aprs_queued)) {
                radio.aprsOn = on
                ReflectionHelpers.setField(activity, "lastSendAt", 0L)
                val input = EditText(activity).apply { setText("73") }
                ReflectionHelpers.callInstanceMethod<Any>(activity, "confirmSend", from(String::class.java, "EA5YYY"),
                    from(String::class.java, "73"), from(EditText::class.java, input))
                (ShadowAlertDialog.getLatestDialog() as AlertDialog).getButton(AlertDialog.BUTTON_POSITIVE).performClick()
                repeat(3) {
                    shadowOf(Looper.getMainLooper()).idle()
                    ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(20, TimeUnit.SECONDS)
                    shadowOf(Looper.getMainLooper()).idle()
                }
                val texts = views(activity.window.decorView).filterIsInstance<TextView>().map { it.text.toString() }
                assertTrue(texts.toString(), activity.getString(notice) in texts)
                assertTrue(texts.toString(), "→ EA5XXX [sin respuesta] 73" in texts)
                assertEquals("", input.text.toString())
            }
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun everyChannelOfALongListCanBeFoundAndEdited() {
        val controller = Robolectric.buildActivity(FerriteLinkActivity::class.java).setup()
        val activity = controller.get()
        try {
            fun rows() = views(activity.window.decorView).filterIsInstance<Button>().filter { it.text.endsWith(" MHz") }
            fun shows(shown: Int, of: Int) = assertTrue(views(activity.window.decorView).filterIsInstance<TextView>()
                .any { it.text == activity.getString(R.string.ferrite_showing, shown, of) })
            val radio = Radio()
            FerriteConnection.adopt(FerriteSession(radio, 1000).also { radio.session = it; it.negotiate() }, null)
            val list = FerriteDownload(1011, List(1011, ::channel))
            ReflectionHelpers.setField(activity, "channels", list)
            ReflectionHelpers.callInstanceMethod<Any>(activity, "showChannels", from(FerriteDownload::class.java, list))
            assertEquals(100, rows().size); shows(100, 1011)
            repeat(10) { page ->
                views(activity.window.decorView).filterIsInstance<Button>()
                    .single { it.text == activity.getString(R.string.ferrite_more_rows, 100 * (page + 1), 1011) }.performClick()
            }
            assertEquals("the whole list can be reached without searching", 1011, rows().size); shows(1011, 1011)
            ReflectionHelpers.callInstanceMethod<Any>(activity, "showChannels", from(FerriteDownload::class.java, list))
            assertEquals("a list drawn again after an edit keeps its length", 1011, rows().size)

            views(activity.window.decorView).filterIsInstance<EditText>()
                .single { it.contentDescription == activity.getString(R.string.ferrite_search) }.setText("1011 ")
            assertEquals("1011 CH 1011 157.62500 MHz", rows().single().text.toString()); shows(1, 1)

            rows().single().performClick()
            val dialog = ShadowAlertDialog.getLatestDialog() as AlertDialog
            views(dialog.window!!.decorView).filterIsInstance<EditText>().first().setText("NUEVO")
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick()
            repeat(2) {
                shadowOf(Looper.getMainLooper()).idle()
                ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(20, TimeUnit.SECONDS)
                shadowOf(Looper.getMainLooper()).idle()
            }
            assertEquals("the list keeps the search and shows what the radio holds now", "1011 NUEVO 157.62500 MHz", rows().single().text.toString())
        } finally { controller.pause().stop().destroy() }
    }
}
