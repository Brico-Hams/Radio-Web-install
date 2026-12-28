package org.bricohams.radio

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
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
import org.robolectric.util.ReflectionHelpers
import java.io.ByteArrayOutputStream
import java.net.Socket
import java.time.Duration
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

/** Files between the remote console and the phone: the page's file fields and the files the page creates. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class RemoteShackFilesTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private val station = RemotePairing("192.168.1.20", 8443, "a".repeat(43), List(32) { "AB" }.joinToString(":"))
    private val origin = "https://192.168.1.20:8443"
    private lateinit var controller: ActivityController<RemoteShackActivity>
    private val activity get() = controller.get()
    private val web get() = ReflectionHelpers.getField<WebView>(activity, "web")
    private val picked = Uri.parse("content://org.example/log.adi")

    private fun open(): RemoteShackActivity {
        assertTrue(RemoteShackStore.save(app, station))
        RemoteShackActivity.probeForTest = { _, _ -> true }
        controller = Robolectric.buildActivity(RemoteShackActivity::class.java).setup()
        ReflectionHelpers.getField<java.util.concurrent.ExecutorService>(activity, "worker").submit {}.get()
        shadowOf(Looper.getMainLooper()).idle()
        shadowOf(web).webViewClient.onPageFinished(web, web.url)
        return activity
    }
    @After fun tearDown() { RemoteShackActivity.probeForTest = null; runCatching { controller.pause().stop().destroy() } }

    private fun choose(answers: MutableList<List<Uri>?>) = shadowOf(web).webChromeClient.onShowFileChooser(web,
        ValueCallback { answers.add(it?.toList()) }, null)
    private fun started(): Intent? = shadowOf(activity).nextStartedActivityForResult?.intent
    private fun answer(request: Intent, uri: Uri?) = shadowOf(activity).receiveResult(request,
        if (uri == null) Activity.RESULT_CANCELED else Activity.RESULT_OK, uri?.let { Intent().setData(it) })
    private fun offer(url: String, json: String) {
        shadowOf(web).downloadListener.onDownloadStart(url, "", "", "", 1)
        shadowOf(web).lastEvaluatedJavascriptCallback?.onReceiveValue(json)
    }

    @Test fun aFileFieldOpensThePickerAndAlwaysGetsAnAnswer() {
        open()
        val answers = ArrayList<List<Uri>?>()
        assertTrue(choose(answers))
        val request = requireNotNull(started())
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, request.action)
        assertEquals("*/*", request.type)
        answer(request, picked)
        assertEquals(listOf(listOf(picked)), answers)
        choose(answers)
        answer(requireNotNull(started()), null)
        assertEquals(listOf(listOf(picked), null), answers)
    }

    @Test fun aSecondFieldReleasesTheFirstOne() {
        open()
        val first = ArrayList<List<Uri>?>()
        choose(first)
        choose(ArrayList())
        assertEquals(listOf(null), first)
    }

    @Test fun anotherPageGetsNoPickerAndNoDownload() {
        open()
        web.loadUrl("https://evil.example/")
        val answers = ArrayList<List<Uri>?>()
        choose(answers)
        assertEquals(listOf(null), answers)
        offer("blob:$origin/1", """{"name":"a.adi","text":"x"}""")
        assertNull(started())
    }

    @Test fun aFileMadeByTheConsoleIsWrittenWhereTheUserChooses() {
        open()
        offer("blob:$origin/0b0c", """{"name":"radicodex.adi","text":"<CALL:6>EA1ABC <EOR>\né"}""")
        val request = requireNotNull(started())
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, request.action)
        assertEquals("radicodex.adi", request.getStringExtra(Intent.EXTRA_TITLE))
        val out = ByteArrayOutputStream()
        shadowOf(app.contentResolver).registerOutputStream(picked, out)
        answer(request, picked)
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(10, TimeUnit.SECONDS)
        assertEquals("<CALL:6>EA1ABC <EOR>\né", out.toString("UTF-8"))
    }

    @Test fun aSecondFileWaitsForTheFirstToBeSaved() {
        open()
        offer("blob:$origin/1", """{"name":"a.adi","text":"first"}""")
        val request = requireNotNull(started())
        offer("blob:$origin/2", """{"name":"b.adi","text":"second"}""")
        assertNull(started())
        val out = ByteArrayOutputStream()
        shadowOf(app.contentResolver).registerOutputStream(picked, out)
        answer(request, picked)
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(10, TimeUnit.SECONDS)
        assertEquals("first", out.toString("UTF-8"))
    }

    @Test fun blobsOfAnotherOriginAndOrdinaryLinksAreIgnored() {
        open()
        for (url in listOf("blob:https://evil.example/1", "blob:$origin.evil.example/1", "$origin/file.adi", "blob:null/1")) {
            offer(url, """{"name":"a.adi","text":"x"}""")
            assertNull(url, started())
        }
    }

    @Test fun anOlderStationIsReportedInsteadOfClaimingASavedFile() {
        open()
        offer("blob:$origin/1", "null")
        assertNull(started())
        assertEquals(app.getString(R.string.remote_save_unsupported), ReflectionHelpers.getField<android.widget.TextView>(activity, "status").text.toString())
        assertEquals("x_y.adi" to "t", RemoteShackActivity.offeredFile("""{"name":"../x/y.adi","text":"t"}""")?.let { it.first.removePrefix("_") to it.second })
    }

    @Test fun theBridgeOutlivesThePickerButNotForever() {
        open()
        val agent = RemoteAgentV2("agt_0123456789abcdef", "Shack", "192.168.1.20", 8443, "AA:BB", "cli_0123456789abcdef", null, "relay.example.org:443")
        val bridge = RemoteLoopbackBridgeV2(agent) { throw AssertionError("no relay") }.start()
        choose(ArrayList())
        ReflectionHelpers.setField(activity, "bridge", bridge)
        controller.pause()
        Socket("127.0.0.1", bridge.port).close()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(RemoteShackActivity.PICKER_HOLD_MS))
        assertThrows(java.net.ConnectException::class.java) { Socket("127.0.0.1", bridge.port).close() }
        assertEquals(RemoteShackActivity.BLANK_PAGE, shadowOf(web).lastLoadedUrl)
        controller.resume()
    }

    @Test fun eachStationKeepsItsOwnBridgePort() {
        RemoteShackStore.keepBridgePort(app, "agt_0123456789abcdef", 40001)
        RemoteShackStore.keepBridgePort(app, "agt_0123456789abcdef", 40002)
        RemoteShackStore.keepBridgePort(app, "agt_fedcba9876543210", 40001)
        assertEquals(40001, RemoteShackStore.bridgePort(app, "agt_0123456789abcdef"))
        assertEquals(0, RemoteShackStore.bridgePort(app, "agt_fedcba9876543210"))
    }
}
