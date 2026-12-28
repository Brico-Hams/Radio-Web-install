package org.bricohams.radio

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.TextView
import org.robolectric.RuntimeEnvironment
import org.junit.After
import org.junit.Before
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.util.ReflectionHelpers
import java.io.File
import java.io.IOException
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.concurrent.ExecutorService
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class SatelliteActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun all(activity: Activity) = views(activity.window.decorView)
    private fun text(activity: Activity) = all(activity).filterIsInstance<TextView>().joinToString("\n") { it.text }
    private fun click(activity: Activity, label: String) {
        val target = all(activity).filterIsInstance<TextView>().first { it.text.toString() == label && it.isShown }
        assertTrue(label, target.performClick())
    }
    private fun idle(activity: Activity) {
        repeat(3) {
            for (name in listOf("audioWorker", "worker")) {
                ReflectionHelpers.getField<ExecutorService>(activity, name).submit {}.get(60, TimeUnit.SECONDS)
            }
            shadowOf(Looper.getMainLooper()).idle()
        }
    }
    internal fun freshTle(daysAgo: Long = 0): Tle {
        val today = LocalDate.now(ZoneOffset.UTC).minusDays(daysAgo)
        val epoch = "%02d%03d.00000000".format(java.util.Locale.ROOT, today.year % 100, today.dayOfYear)
        val base = SatellitesTest.tle.line1.substring(0, 18) + epoch + SatellitesTest.tle.line1.substring(32, 68)
        val checksum = base.sumOf { if (it in '0'..'9') it - '0' else if (it == '-') 1 else 0 } % 10
        return Tle("ISS (ZARYA)", base + checksum, SatellitesTest.tle.line2)
    }
    // The next pass depends on the wall clock and can be a short one, so check the 10 s sampling against the pass length
    // instead of a fixed count: AOS and LOS are both sampled and no gap is longer than one step.
    private fun assertDenseTrack(track: List<SatelliteLook>) {
        assertTrue("track ${track.size}", track.size >= 2)
        val seconds = (track.last().time - track.first().time) / 1000.0
        assertEquals("track ${track.size} over $seconds s", Math.ceil(seconds / PassPointing.DEFAULT_STEP_SECONDS).toInt() + 1, track.size)
        assertTrue(track.zipWithNext().all { (a, b) -> b.time - a.time in 1..PassPointing.DEFAULT_STEP_SECONDS * 1000L })
    }
    private fun observer(latitude: String = "40.4168") {
        RuntimeEnvironment.getApplication().getSharedPreferences("satellite-observer", Context.MODE_PRIVATE).edit()
            .putString("latitude", latitude).putString("longitude", "-3.7038").putString("height", "0.667").commit()
    }
    @After fun restoreNetwork() { SatelliteActivity.fetch = SatelliteSources::fetch }
    @Before fun rejectUnexpectedNetwork() {
        SatelliteActivity.fetch = { _, _ -> throw AssertionError("Unexpected network request") }
    }

    @Test fun theCardUnderTheFingerSurvivesWhileMorePassesAreCalculated() {
        observer()
        val tle = freshTle()
        SatelliteActivity.fetch = { url, _ ->
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray() else "[]".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            fun card() = all(activity).first { it.isClickable && it.contentDescription?.startsWith("ISS (ZARYA) (25544)") == true }
            fun touch(action: Int) = activity.dispatchTouchEvent(android.view.MotionEvent.obtain(0, 0, action, 1f, 1f, 0))
            val pressed = card()
            touch(android.view.MotionEvent.ACTION_DOWN)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "recompute")
            idle(activity)
            assertSame(pressed, card())
            touch(android.view.MotionEvent.ACTION_UP)
            idle(activity)
            assertNotSame("the held-back list is drawn once the finger is up", pressed, card())
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun downloadedCatalogGivesPassCardsRadarAndCatPlanWithSatnogsDownlink() {
        observer()
        val tle = freshTle()
        val requests = ArrayList<String>()
        val allowDownload = CountDownLatch(1)
        SatelliteActivity.fetch = { url, _ ->
            assertTrue("Download was not released", allowDownload.await(60, TimeUnit.SECONDS))
            requests.add(url)
            if (url == SatelliteSources.TLE_URL) "${tle.name}          \n${tle.line1}\n${tle.line2}\n".toByteArray()
            else """[{"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":437800000,"mode":"FM","description":"Repeater"},
                     {"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":145800000,"mode":"FM","description":"Voice"}]""".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            assertTrue(text(activity).contains("Sin satélites"))
            // Opening the screen starts the download; a second tap must not duplicate it.
            click(activity, "Actualizar TLE y frecuencias")
            allowDownload.countDown()
            idle(activity)
            assertEquals(listOf(SatelliteSources.TLE_URL, SatelliteSources.TRANSMITTERS_URL), requests)
            val cards = all(activity).filter { it.isClickable && it.contentDescription?.startsWith("ISS (ZARYA) (25544)") == true }
            assertTrue(text(activity), cards.isNotEmpty())
            assertTrue(text(activity), text(activity).contains("AOS ") && text(activity).contains("FM"))
            cards.first().performClick()
            idle(activity)
            val radar = all(activity).filterIsInstance<PassRadarView>().single()
            assertTrue(text(activity), text(activity).contains("Seguimiento en vivo") && text(activity).contains("Az ") && text(activity).contains("El "))
            assertTrue(radar.contentDescription.toString().startsWith("Radar polar del pase."))
            assertDenseTrack(radar.track)
            assertTrue(text(activity).contains("437.8000 MHz  FM  Repeater"))
            click(activity, MORE_SHOW)
            click(activity, "Conectar CAT: Doppler, SSTV y grabación")
            val intent = shadowOf(activity).nextStartedActivity
            assertEquals(CatActivity::class.java.name, intent.component?.className)
            val plan = SatellitePlanJson.decode(requireNotNull(intent.getStringExtra("satellite-plan")))
            // FM transmitters are offered in frequency order; the first one is preselected.
            assertEquals(145800000L, plan.downlinkHz)
            assertEquals(tle.line1, plan.tle.line1)
            assertEquals(radar.track.first().time, plan.pass.aos.time)
            assertEquals(radar.track.last().time, plan.pass.los.time)
            click(activity, "Rotor AZ/EL: preparar y seguir este pase")
            val rotor = shadowOf(activity).nextStartedActivity
            assertEquals(RotorActivity::class.java.name, rotor.component?.className)
            val rotorPlan = SatellitePlanJson.decode(requireNotNull(rotor.getStringExtra(RotorActivity.EXTRA_PLAN)))
            assertEquals(tle.line1, rotorPlan.tle.line1)
            assertEquals(plan.pass.aos.time, rotorPlan.pass.aos.time)
            activity.findViewById<EditText>(R.id.satellite_downlink).setText("200")
            click(activity, "Conectar CAT: Doppler, SSTV y grabación")
            assertNull(shadowOf(activity).nextStartedActivity)
            click(activity, "Mapa")
            idle(activity)
            assertTrue(text(activity), text(activity).contains("25544 - ISS (ZARYA)\nLat "))
        } finally {
            allowDownload.countDown()
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun openingAPassShowsLiveViewWithAzElAndStopsUpdatingOnPause() {
        observer()
        val tle = freshTle()
        SatelliteActivity.fetch = { url, _ ->
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
            else """[{"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":145800000,"uplink_low":145900000,"mode":"FM","description":"Voice"}]""".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            all(activity).first { it.isClickable && it.contentDescription?.startsWith("ISS (ZARYA) (25544)") == true }.performClick()
            idle(activity)
            val radar = all(activity).filterIsInstance<PassRadarView>().single()
            assertDenseTrack(radar.track)
            val shown = text(activity)
            assertTrue(shown, shown.contains("Seguimiento en vivo") && Regex("Az [\\d.—]+").containsMatchIn(shown))
            assertTrue(shown, shown.contains("Voice · FM") && shown.contains("Invertido: no"))
            // Robolectric has no compass: the view falls back to north up with a message.
            assertTrue(shown, shown.contains("no tiene brújula"))
            val looper = shadowOf(Looper.getMainLooper())
            looper.idleFor(java.time.Duration.ofSeconds(3))
            val running = activity.liveTicks
            controller.pause()
            looper.idleFor(java.time.Duration.ofSeconds(5))
            assertEquals(running, activity.liveTicks)
            controller.resume()
            looper.idleFor(java.time.Duration.ofSeconds(3))
            assertTrue(activity.liveTicks > running)
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun firstLaunchDrawsLandAndSatellitesWithoutObserverOrGpsPermission() {
        val tle = freshTle()
        val requests = ArrayList<String>()
        SatelliteActivity.fetch = { url, _ ->
            requests.add(url)
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
            else "[]".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            val map = all(activity).filterIsInstance<WorldMapView>().single()
            assertNull(map.observer)
            assertEquals(listOf(25544), map.satellites.map { it.norad })
            assertEquals(91, map.satellites.single().track.size)
            assertTrue(map.land.size > 100)
            assertTrue(text(activity), text(activity).contains("25544 - ISS"))
            assertEquals(listOf(SatelliteSources.TLE_URL, SatelliteSources.TRANSMITTERS_URL), requests)
            map.measure(View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
            map.layout(0, 0, map.measuredWidth, map.measuredHeight)
            val bitmap = Bitmap.createBitmap(600, 300, Bitmap.Config.ARGB_8888)
            map.draw(Canvas(bitmap))
            val pixels = IntArray(600 * 300)
            bitmap.getPixels(pixels, 0, 600, 0, 0, 600, 300)
            assertTrue("Continents must be drawn", pixels.count { it == Brand.SURFACE_HIGH } > 1000)
            assertTrue("Selected satellite and footprint must be drawn", pixels.count { it == Brand.ORANGE } > 10)
            bitmap.recycle()
            controller.pause().resume()
            idle(activity)
            assertEquals(2, requests.size)
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun offlineFailureIsVisibleAndManualRetryPopulatesTheOpenMap() {
        var attempts = 0
        SatelliteActivity.fetch = { url, _ -> if (url == SatelliteSources.TLE_URL) attempts++; throw IOException("offline-test") }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            assertTrue(text(activity), text(activity).contains("offline-test"))
            assertTrue(all(activity).filterIsInstance<WorldMapView>().single().land.isNotEmpty())
            controller.pause().resume()
            idle(activity)
            assertEquals("Do not retry failed downloads on every resume", 1, attempts)
            val tle = freshTle()
            SatelliteActivity.fetch = { url, _ ->
                if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
                else throw IOException("satnogs-test")
            }

            click(activity, "Actualizar TLE y frecuencias")
            idle(activity)
            assertEquals(25544, all(activity).filterIsInstance<WorldMapView>().single().satellites.single().norad)
            assertTrue(text(activity), text(activity).contains("satnogs-test"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun expiredTleIsReportedInsteadOfSilentlyHidingSatellites() {
        val context = RuntimeEnvironment.getApplication()
        context.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE).edit().putBoolean("auto-update", false).commit()
        SatelliteStore(File(context.filesDir, "satellites")).saveCatalog(listOf(freshTle(10)), emptyList())
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            assertTrue(all(activity).filterIsInstance<WorldMapView>().single().satellites.isEmpty())
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.err_tle_stale)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun cachedCatalogOfflinePreferenceAndEmptySelectionSurviveReopening() {
        val context = RuntimeEnvironment.getApplication()
        SatelliteStore(File(context.filesDir, "satellites")).saveCatalog(listOf(freshTle()), emptyList())
        val preferences = context.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE)
        preferences.edit().putBoolean("auto-update", false).commit()
        assertTrue(File(context.filesDir, "satellites/catalog.tle").setLastModified(System.currentTimeMillis() - 2 * 86400000L))
        var controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            assertEquals(1, all(activity).filterIsInstance<WorldMapView>().single().satellites.size)
            click(activity, "Catálogo")
            click(activity, "Ninguno")
            click(activity, "Mapa")
            idle(activity)
            assertTrue(all(activity).filterIsInstance<WorldMapView>().single().satellites.isEmpty())
        } finally { controller.pause().stop().destroy() }
        controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            idle(controller.get())
            assertTrue(all(controller.get()).filterIsInstance<WorldMapView>().single().satellites.isEmpty())
            assertTrue(text(controller.get()), text(controller.get()).contains("Ningún satélite elegido"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun staleCacheRefreshesAutomaticallyAndPreservesSavedSelection() {
        val context = RuntimeEnvironment.getApplication()
        val tle = freshTle()
        SatelliteStore(File(context.filesDir, "satellites")).saveCatalog(listOf(tle), emptyList())
        assertTrue(File(context.filesDir, "satellites/catalog.tle").setLastModified(System.currentTimeMillis() - 2 * 86400000L))
        context.getSharedPreferences("satellite-observer", Context.MODE_PRIVATE).edit().putString("selected", "25544").commit()
        val requests = ArrayList<String>()
        SatelliteActivity.fetch = { url, _ ->
            requests.add(url)
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
            else "[]".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            idle(controller.get())
            assertEquals(2, requests.size)
            assertEquals(listOf(25544), all(controller.get()).filterIsInstance<WorldMapView>().single().satellites.map { it.norad })
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun selectionSearchObserverValidationAndRecordingDeletion() {
        observer()
        val context = RuntimeEnvironment.getApplication()
        SatelliteStore(File(context.filesDir, "satellites")).saveCatalog(listOf(freshTle()), emptyList())
        val recording = File(context.filesDir, "recordings/20261027-101500-25544.wav").apply {
            parentFile?.mkdirs(); writeBytes(PassAudio.header(16000 * 90) + ByteArray(16000 * 90 * 2))
        }
        File(recording.parentFile, "20261027-101500-25544-sstv1.png").writeBytes(ByteArray(10))
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            click(activity, "Catálogo")
            val box = all(activity).filterIsInstance<CheckBox>().single()
            assertTrue(box.text.toString(), box.isChecked && box.text.startsWith("25544 - ISS"))
            activity.findViewById<EditText>(R.id.satellite_search).setText("nothing")
            assertTrue(all(activity).filterIsInstance<CheckBox>().isEmpty())
            click(activity, "Ninguno")
            click(activity, "Pases")
            assertTrue(text(activity).contains("Ningún satélite elegido"))
            click(activity, "Ajustes")
            assertTrue(text(activity), text(activity).contains("1 min 30 s"))
            activity.findViewById<EditText>(R.id.satellite_latitude).setText("")
            click(activity, "Guardar y calcular pases")
            assertTrue(text(activity), text(activity).contains("Observador: latitud") && !text(activity).contains("empty String"))
            activity.findViewById<EditText>(R.id.satellite_latitude).setText("91")
            click(activity, "Guardar y calcular pases")
            assertTrue(text(activity).contains("Observador: latitud"))
            click(activity, "Borrar")
            ShadowAlertDialog.getLatestAlertDialog().getButton(android.content.DialogInterface.BUTTON_POSITIVE).performClick()
            shadowOf(Looper.getMainLooper()).idle()
            assertFalse(recording.exists())
            assertTrue(recording.parentFile!!.listFiles()!!.isEmpty())
            assertTrue(text(activity).contains("Sin grabaciones"))
        } finally { controller.pause().stop().destroy() }
    }

    private val MORE_SHOW = "Mostrar más datos del pase"
    private val MORE_HIDE = "Ocultar más datos del pase"

    private fun issFixture() {
        observer()
        val tle = freshTle()
        SatelliteActivity.fetch = { url, _ ->
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
            else """[{"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":145800000,"uplink_low":145900000,"mode":"FM","description":"Voice"}]""".toByteArray()
        }
    }
    private fun openFirstPass(activity: SatelliteActivity) {
        idle(activity)
        all(activity).first { it.isClickable && it.contentDescription?.startsWith("ISS (ZARYA) (25544)") == true }.performClick()
        idle(activity)
    }

    @Test fun theFerriteButtonCarriesThePassOnlyWithThatProfile() {
        issFixture()
        val profile = RuntimeEnvironment.getApplication().getSharedPreferences("profile", Context.MODE_PRIVATE)
        val label = RuntimeEnvironment.getApplication().getString(R.string.satellite_open_ferrite)
        for (radio in listOf(null, ProfileRadio.RT950_FERRITE)) {
            profile.edit().putString("radio", radio?.name).commit()
            val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
            try {
                val activity = controller.get()
                openFirstPass(activity)
                click(activity, MORE_SHOW)
                if (radio == null) { assertFalse(text(activity).contains(label)); continue }
                click(activity, label)
                val intent = shadowOf(activity).nextStartedActivity
                assertEquals(org.bricohams.radiolink.FerriteSatelliteActivity::class.java.name, intent.component?.className)
                assertEquals(3, intent.getStringExtra("ferrite-tle")!!.lines().size)
                assertEquals(145_800_000L, intent.getLongExtra("ferrite-down", 0))
                assertEquals(145_900_000L, intent.getLongExtra("ferrite-up", 0))
            } finally { controller.pause().stop().destroy() }
        }
    }

    private fun chosenDays(activity: SatelliteActivity): Double {
        val list = ReflectionHelpers.getField<List<PassTrack>>(activity, "passes")
        assertTrue(text(activity), list.isNotEmpty())
        assertTrue("sorted and without repeats", list.zipWithNext().all { (a, b) -> a.plan.pass.los.time < b.plan.pass.aos.time })
        return (list.last().plan.pass.aos.time - System.currentTimeMillis()) / 86_400_000.0
    }
    @Test fun endedPassesLeaveTheListAndAnOldListIsCalculatedAgain() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            fun cards() = ReflectionHelpers.getField<List<*>>(activity, "cards").size
            val list = ReflectionHelpers.getField<List<PassTrack>>(activity, "passes")
            val soon = System.currentTimeMillis() + 1_500
            val ending = list.first().let { it.copy(plan = it.plan.copy(pass = it.plan.pass.copy(los = it.plan.pass.los.copy(time = soon)))) }
            ReflectionHelpers.setField(activity, "passes", listOf(ending) + list)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "renderPasses")
            val before = cards()
            Thread.sleep(1_600)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "tick")
            assertEquals(before - 1, cards())

            ReflectionHelpers.setField(activity, "computedAt", System.currentTimeMillis() - 3_600_000L)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "tick")
            assertTrue("the old list stays while the new one is calculated", cards() > 0)
            idle(activity); idle(activity)
            assertTrue(System.currentTimeMillis() - ReflectionHelpers.getField<Long>(activity, "computedAt") < 60_000)
            assertEquals(list.size, cards())
        } finally { controller.pause().stop().destroy() }
    }
    @Test fun passesCoverTheChosenHoursUpToTheLifeOfTheTleAndCanBeShownInUtc() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            assertTrue(chosenDays(activity) < 1.0)
            assertFalse(text(activity).contains("UTC"))
            click(activity, "Ajustes")
            for (wrong in listOf("0", "241", "1.5")) {
                activity.findViewById<EditText>(R.id.satellite_hours).setText(wrong)
                click(activity, "Guardar y calcular pases")
                assertTrue(text(activity), text(activity).contains(activity.getString(R.string.satellite_hours_invalid, 240)))
            }
            activity.findViewById<EditText>(R.id.satellite_hours).setText("240")
            all(activity).filterIsInstance<CheckBox>().single { it.text == activity.getString(R.string.satellite_utc) }.performClick()
            click(activity, "Guardar y calcular pases")
            repeat(5) { idle(activity) }
            // The fixture's epoch is today at 00:00 UTC, so six to seven days are left.
            val days = chosenDays(activity)
            assertTrue("$days", days in 5.0..7.0)
            assertTrue(text(activity), text(activity).contains("UTC"))
            assertTrue(text(activity), text(activity).contains("Errores: 0"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun theModeFilterLeavesOnlySatellitesWithThatMode() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            click(activity, "Catálogo")
            fun choose(modes: Set<String>) {
                ReflectionHelpers.getField<android.content.SharedPreferences>(activity, "preferences").edit().putStringSet("mode-filter", modes).commit()
                ReflectionHelpers.callInstanceMethod<Unit>(activity, "saveSelection")
            }
            click(activity, activity.getString(R.string.satellite_mode_filter, activity.getString(R.string.satellite_mode_filter_all)))
            val dialog = ShadowAlertDialog.getLatestAlertDialog()
            assertEquals("FM", dialog.listView.adapter.getItem(0))
            shadowOf(dialog).clickOnItem(0)
            dialog.getButton(android.content.DialogInterface.BUTTON_POSITIVE).performClick()
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.satellite_mode_filter, "FM")))
            assertEquals(1, all(activity).filterIsInstance<CheckBox>().size)
            click(activity, "Pases")
            idle(activity)
            assertTrue(ReflectionHelpers.getField<List<PassTrack>>(activity, "passes").isNotEmpty())
            choose(setOf("SSB"))
            click(activity, "Catálogo")
            assertTrue(all(activity).filterIsInstance<CheckBox>().isEmpty())
            click(activity, "Pases")
            idle(activity)
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.satellite_mode_filter_none)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun downlinksOutsideTheRadioRangeAreShownButNotOffered() {
        observer()
        val tle = freshTle()
        SatelliteActivity.fetch = { url, _ ->
            if (url == SatelliteSources.TLE_URL) "${tle.name}\n${tle.line1}\n${tle.line2}\n".toByteArray()
            else """[{"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":2400000000,"mode":"FM","description":"S band"},
                     {"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":29400000,"mode":"FM","description":"Ten metres"},
                     {"norad_cat_id":25544,"alive":true,"status":"active","downlink_low":145825000,"mode":"AFSK","description":"APRS"}]""".toByteArray()
        }
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            openFirstPass(activity)
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(2))
            val rows = all(activity).filterIsInstance<TextView>().filter { it.text.contains(activity.getString(R.string.live_tx_display_only)) }
            assertEquals(2, rows.size)
            val offered = all(activity).filterIsInstance<android.widget.RadioButton>().map { it.text.toString() }
            assertTrue("$offered", offered.any { it.contains("APRS") } && offered.none { it.contains("S band") || it.contains("Ten metres") })
            assertEquals(145825000L, ReflectionHelpers.callInstanceMethod<Long>(activity, "defaultDownlink",
                ReflectionHelpers.ClassParameter.from(Int::class.javaPrimitiveType, 25544)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun aPictureDecodedFromARecordingIsExportedAsPng() {
        observer()
        val context = RuntimeEnvironment.getApplication()
        SatelliteStore(File(context.filesDir, "satellites")).saveCatalog(listOf(freshTle()), emptyList())
        val recording = File(context.filesDir, "recordings/20261027-101500-25544.wav").apply {
            parentFile?.mkdirs(); writeBytes(PassAudio.header(16000) + ByteArray(32000))
        }
        val png = byteArrayOf(1, 2, 3, 4)
        File(recording.parentFile, "20261027-101500-25544-sstv1.png").writeBytes(png)
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            click(activity, "Ajustes")
            click(activity, activity.getString(R.string.sstv_export))
            val request = shadowOf(activity).nextStartedActivityForResult
            assertEquals(android.content.Intent.ACTION_CREATE_DOCUMENT, request.intent.action)
            assertEquals("image/png", request.intent.type)
            val target = android.net.Uri.parse("content://test/picture.png")
            val bytes = java.io.ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(target, bytes)
            shadowOf(activity).receiveResult(request.intent, Activity.RESULT_OK, android.content.Intent().setData(target))
            idle(activity)
            assertArrayEquals(png, bytes.toByteArray())
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.sstv_saved)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun theDm32ButtonNeedsItsCable() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            idle(activity)
            click(activity, activity.getString(R.string.satellite_tab_satellites))
            click(activity, activity.getString(R.string.dm32_sat_send))
            assertTrue(text(activity).contains(activity.getString(R.string.dm32_sat_no_cable)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun backFromDetailReturnsToThePassList() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            openFirstPass(activity)
            assertEquals(1, all(activity).filterIsInstance<PassRadarView>().size)
            @Suppress("DEPRECATION") activity.onBackPressed()
            idle(activity)
            assertTrue(all(activity).filterIsInstance<PassRadarView>().isEmpty())
            assertTrue(all(activity).any { it.isShown && it.isClickable && it.contentDescription?.startsWith("ISS (ZARYA) (25544)") == true })
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun moreDataToggleShowsAndHidesTheSecondaryBlockAndRadioBlockStaysVisible() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            val activity = controller.get()
            openFirstPass(activity)
            val share = activity.getString(R.string.pass_share)
            fun shareShown() = all(activity).filterIsInstance<TextView>().first { it.text.toString() == share }.isShown
            assertFalse(shareShown())
            assertTrue(all(activity).filterIsInstance<TextView>().first { it.text.contains("RX ↓") }.isShown)
            click(activity, MORE_SHOW)
            assertTrue(shareShown())
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(2))
            assertTrue("state survives the 1 s tick", shareShown())
            click(activity, MORE_HIDE)
            assertFalse(shareShown())
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun nextPassSummaryIsWrittenAfterRecompute() {
        issFixture()
        val controller = Robolectric.buildActivity(SatelliteActivity::class.java).setup()
        try {
            idle(controller.get())
            val stored = RuntimeEnvironment.getApplication().getSharedPreferences("satellite-observer", Context.MODE_PRIVATE)
                .getString("next-pass", null)
            val summary = NextPassSummary.decode(stored)
            assertNotNull(stored, summary)
            assertEquals(25544, summary!!.norad)
            assertTrue(summary.losMs > System.currentTimeMillis() - 1000)
        } finally { controller.pause().stop().destroy() }
    }
}
