package org.bricohams.radio

import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 34], qualifiers = "es")
class RemoteShackServiceTest {
    private val context get() = RuntimeEnvironment.getApplication()
    private val notices get() = shadowOf(context.getSystemService(NotificationManager::class.java))

    @After fun clear() { RemoteShackService.onDisconnect = null }

    private fun intent(state: RemoteLinkState) = Intent(context, RemoteShackService::class.java)
        .putExtra(RemoteShackService.EXTRA_STATION, "Estación v2 · 10.0.0.5:8443").putExtra(RemoteShackService.EXTRA_STATE, state.name)

    @Test fun linkStateOnlyCallsItALossAfterBeingConnected() {
        assertEquals(RemoteLinkState.OPENING, nextLinkState(RemoteLinkState.OPENING, "false"))
        assertEquals(RemoteLinkState.CONNECTED, nextLinkState(RemoteLinkState.OPENING, "true"))
        assertEquals(RemoteLinkState.LOST, nextLinkState(RemoteLinkState.CONNECTED, "false"))
        assertEquals(RemoteLinkState.LOST, nextLinkState(RemoteLinkState.LOST, "false"))
        assertEquals(RemoteLinkState.CONNECTED, nextLinkState(RemoteLinkState.LOST, "true"))
        assertEquals(RemoteLinkState.CONNECTED, nextLinkState(RemoteLinkState.CONNECTED, "null"))
        assertEquals(RemoteLinkState.OPENING, nextLinkState(RemoteLinkState.OPENING, null))
    }

    @Test fun noticeIsPermanentWarnsOfALossOnceAndDisconnects() {
        val controller = Robolectric.buildService(RemoteShackService::class.java, intent(RemoteLinkState.CONNECTED)).create().startCommand(0, 1)
        val service = controller.get()
        assertTrue(RemoteShackService.running)
        val notice = shadowOf(service).lastForegroundNotification
        assertTrue(notice.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertEquals(context.getString(R.string.remote_notice_connected), notice.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(context.getString(R.string.remote_disconnect_now), notice.actions.single().title.toString())
        assertNull(notices.getNotification(RemoteShackService.LOST_ID))

        service.onStartCommand(intent(RemoteLinkState.LOST), 0, 2)
        assertEquals(context.getString(R.string.remote_notice_lost), shadowOf(service).lastForegroundNotification.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(RemoteShackService.CHANNEL_LOST, notices.getNotification(RemoteShackService.LOST_ID).channelId)
        service.onStartCommand(intent(RemoteLinkState.CONNECTED), 0, 3)
        assertNull(notices.getNotification(RemoteShackService.LOST_ID))

        var disconnected = 0
        RemoteShackService.onDisconnect = { disconnected++ }
        service.onStartCommand(Intent(context, RemoteShackService::class.java).setAction(RemoteShackService.ACTION_DISCONNECT), 0, 4)
        assertEquals(1, disconnected)
        assertTrue(shadowOf(service).isStoppedBySelf)
        controller.destroy()
        assertFalse(RemoteShackService.running)
    }

    @Test fun invitationQrIsReadAndAnythingElseIsRefused() {
        fun read(text: String): String? {
            val size = 400
            val stride = 416 // camera rows are often padded
            val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size)
            val luma = ByteArray(stride * size) { i -> if (i % stride < size && matrix[i % stride, i / stride]) 0 else -1 }
            return QrPairing.decode(luma, stride, size, size)
        }
        assertEquals("https://example.org/", read("https://example.org/"))
        assertNull(QrPairing.decode(ByteArray(400 * 400), 400, 400, 400))
        assertFalse(QrPairing.isInvitation("https://example.org/"))
        assertFalse(QrPairing.isInvitation("radicodex-remote://pair"))
        val host = "192.168.1.20"
        val token = "a".repeat(43)
        val link = "radicodex-remote://pair?host=$host&port=8443" + "#token=$token&fp=" + List(32) { "AB" }.joinToString(":")
        assertTrue(QrPairing.isInvitation(link))
        assertEquals(link, read(link))
    }
}
