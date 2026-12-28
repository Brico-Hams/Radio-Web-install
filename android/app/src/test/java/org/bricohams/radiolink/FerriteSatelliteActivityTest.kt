package org.bricohams.radiolink

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import org.bricohams.radio.ProfileRadio
import org.bricohams.radio.R
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.util.ReflectionHelpers
import java.io.File
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class FerriteSatelliteActivityTest {
    private class Radio : FerriteTransport {
        lateinit var session: FerriteSession
        val satellites = java.util.TreeMap<Int, ByteArray>(); var info: ByteArray? = null; val types = ArrayList<Int>()
        override fun send(wire: ByteArray) {
            val p = FerriteProtocol.decodeFrame((if (wire[0].toInt() == 0) wire.drop(1) else wire.toList()).dropLast(1).toByteArray())
            types.add(p.type)
            val b = p.payload
            val answer = when (p.type) {
                FerriteProtocol.HELLO -> byteArrayOf(0, 1, 0, 1, 0)
                FerriteProtocol.READ_MANY -> {
                    val held = if (b[0].toInt() == FerriteProtocol.SATELLITE) satellites else info?.let { mapOf(0 to it) }.orEmpty()
                    val i = b[1].toInt()
                    byteArrayOf(0, (i + 1).toByte(), 0) + (held[i]?.let { byteArrayOf(i.toByte(), 0, it.size.toByte()) + it } ?: ByteArray(0))
                }
                FerriteProtocol.WRITE_MANY -> {
                    if (b[0].toInt() == FerriteProtocol.SATELLITE) satellites[b[1].toInt()] = b.copyOfRange(4, b.size) else info = b.copyOfRange(4, b.size)
                    byteArrayOf(0, 1)
                }
                FerriteProtocol.CLOCK -> byteArrayOf(0) + b + byteArrayOf(1)
                else -> byteArrayOf(2)
            }
            session.onBytes(FerriteProtocol.frame(p.type or 0x80, p.seq, answer))
        }
        override fun close() {}
    }
    private val app get() = RuntimeEnvironment.getApplication()
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun text(activity: Activity) = views(activity.window.decorView).filterIsInstance<TextView>().joinToString("\n") { it.text }
    private fun click(activity: Activity, label: Int) =
        assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(label) }.performClick())
    private fun field(activity: Activity, label: Int) =
        views(activity.window.decorView).filterIsInstance<EditText>().single { it.contentDescription == activity.getString(label) }
    private fun idle(activity: Activity) = repeat(2) {
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(60, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun check(line: String) = line + line.sumOf { if (it in '0'..'9') it - '0' else if (it == '-') 1 else 0 } % 10
    private fun tle(norad: Int): String {
        val today = LocalDate.now(ZoneOffset.UTC)
        return "SAT $norad\n" + check("1 %05dU 98067A   %02d%03d.00000000  .00006108  00000-0  11495-3 0  999".format(Locale.ROOT, norad, today.year % 100, today.dayOfYear)) +
            "\n" + check("2 %05d  51.6324  74.7365 0006737 165.0456 195.0733 15.4998650060136".format(Locale.ROOT, norad))
    }
    private fun connect() = Radio().also { radio ->
        val link = FerriteSession(radio, 1000).also { radio.session = it; it.negotiate() }
        FerriteConnection.adopt(link, null)
    }
    private fun run(intent: Intent = Intent(), task: (FerriteSatelliteActivity) -> Unit) {
        app.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE).edit().putString("latitude", "40.4").putString("longitude", "-3.7").commit()
        app.getSharedPreferences("profile", Context.MODE_PRIVATE).edit().putString("radio", ProfileRadio.RT950_FERRITE.name).commit()
        val controller = Robolectric.buildActivity(FerriteSatelliteActivity::class.java, intent).setup()
        try { idle(controller.get()); task(controller.get()) } finally { controller.pause().stop().destroy() }
    }
    private fun pass() = Intent().putExtra(FerriteSatelliteActivity.EXTRA_TLE, tle(27607))
        .putExtra(FerriteSatelliteActivity.EXTRA_DOWN, 436_795_000L).putExtra(FerriteSatelliteActivity.EXTRA_UP, 145_850_000L)
    @After fun drop() = FerriteConnection.drop()

    @Test fun theChosenPassFillsTheFields() = run(pass()) {
        assertEquals(tle(27607), field(it, R.string.ferrite_sat_tle).text.toString())
        assertEquals("436.795000", field(it, R.string.ferrite_sat_down).text.toString())
        assertEquals("145.850000", field(it, R.string.ferrite_sat_up).text.toString())
    }

    @Test fun passesNeedNoFrequencyButSendingDoes() = run(Intent().putExtra(FerriteSatelliteActivity.EXTRA_TLE, tle(25544))) {
        connect()
        click(it, R.string.ferrite_sat_compute); idle(it)
        assertTrue(text(it), text(it).contains("elevación máx."))
        click(it, R.string.ferrite_sat_send_list); idle(it)
        assertTrue(text(it).contains(it.getString(R.string.ferrite_sat_err_freq)))
    }

    @Test fun theOpenedPassIsAlreadyChosen() {
        val chosen = Regex("Paso elegido: (.*)")
        lateinit var labels: List<String>
        fun listed(activity: android.app.Activity) =
            views(activity.window.decorView).filterIsInstance<Button>().map { it.text.toString() }.filter { it.contains("elevación máx.") }
        run(pass()) { activity ->
            labels = listed(activity)
            assertEquals("the current or next one", labels.first(), chosen.find(text(activity))!!.groupValues[1])
        }
        // The same precise orbit as the pass list, not an approximation.
        val (name, one, two) = tle(27607).lines()
        val orbit = org.bricohams.radio.SatelliteOrbit(org.bricohams.radio.Tle(name, one, two), org.bricohams.radio.ObserverPosition(40.4, -3.7, 0.0),
            File("src/main/assets/satellite-6.0.1.js").readText(), File("src/main/assets/orbital-engine.js").readText())
        val passes = orbit.use { it.predict(System.currentTimeMillis(), 48) }
        val format = java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.MEDIUM)
        assertTrue(labels[2], labels[2].startsWith(format.format(java.util.Date(passes[2].aos.time)).dropLast(1)))
        run(pass().putExtra(FerriteSatelliteActivity.EXTRA_LOS, passes[2].los.time + 4_000)) { activity ->
            // Its own list: a pass worked out again a moment later may round to the next second.
            assertEquals("the one opened in the list", listed(activity)[2], chosen.find(text(activity))!!.groupValues[1])
        }
    }

    @Test fun followingKeepsTheScreenOnAndGivesTheLinkBack() = run(pass()) { activity ->
        val link = connect().session
        var told = 0
        val before = { told++; Unit }
        link.onClosed = before
        fun kept() = activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0
        assertFalse(kept())
        click(activity, R.string.ferrite_sat_follow)
        ShadowAlertDialog.getLatestAlertDialog().getButton(android.content.DialogInterface.BUTTON_POSITIVE).performClick()
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(kept())
        assertNotSame(before, link.onClosed)
        click(activity, R.string.ferrite_sat_stop)
        assertFalse(kept())
        assertSame(before, link.onClosed)
    }

    @Test fun sendsTheFmListOfTheCatalogueAndTheClock() = run { activity ->
        val radio = connect()
        click(activity, R.string.ferrite_sat_send_fm); idle(activity)
        assertTrue(text(activity).contains(activity.getString(R.string.ferrite_sat_err_no_catalogue)))
        val directory = File(activity.filesDir, "satellites").apply { mkdirs() }
        File(directory, "catalog.tle").writeText(listOf(7530, 27607, 25544).joinToString("\n") { tle(it) } + "\n")
        click(activity, R.string.ferrite_sat_send_fm); idle(activity)
        assertEquals(text(activity), listOf(25544L, 27607L), radio.satellites.values.map { FerriteProtocol.u32(it, 4) })
        assertEquals(744, FerriteProtocol.u16(radio.satellites.getValue(1), 82))
        assertEquals(FerriteProtocol.CLOCK, radio.types.last())
        assertTrue(text(activity).contains(activity.getString(R.string.ferrite_sat_list_sent, 0, 2, 0, 0)))
        directory.deleteRecursively()
    }

    @Test fun pickingAnFmSatelliteFillsEverything() = run { activity ->
        val directory = File(activity.filesDir, "satellites").apply { mkdirs() }
        File(directory, "catalog.tle").writeText(listOf(7530, 27607, 25544).joinToString("\n") { tle(it) } + "\n")
        click(activity, R.string.ferrite_sat_pick)
        shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(1)
        idle(activity)
        assertEquals(tle(27607), field(activity, R.string.ferrite_sat_tle).text.toString())
        assertEquals("436.795000", field(activity, R.string.ferrite_sat_down).text.toString())
        assertEquals("145.850000", field(activity, R.string.ferrite_sat_up).text.toString())
        assertTrue(text(activity), text(activity).contains("Paso elegido: "))
        directory.deleteRecursively()
    }

    @Test fun theManualSatelliteTakesAFreePlace() = run(pass()) { activity ->
        val radio = connect()
        val iss = TleSatelliteCodec.encode("ISS", tle(25544).lines()[1], tle(25544).lines()[2], 0, 145.99, 437.8, 0)
        radio.satellites[0] = iss
        click(activity, R.string.ferrite_sat_send_list); idle(activity)
        assertArrayEquals(text(activity), iss, radio.satellites[0])
        assertEquals(27607L, FerriteProtocol.u32(radio.satellites.getValue(1), 4))
        assertEquals("SO-50 tone", 670, FerriteProtocol.u16(radio.satellites.getValue(1), 80))
    }
}
