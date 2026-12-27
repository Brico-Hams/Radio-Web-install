package org.bricohams.radio

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Looper
import android.view.View
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.PI
import kotlin.math.sin

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SstvScopeTest {
    private fun tone(hz: Int, amplitude: Int) = ShortArray(4800) { (amplitude * sin(2 * PI * hz * it / 48000)).toInt().toShort() }

    @Test fun aToneShowsInItsColumnWithItsLevel() {
        val spectrum = SstvSpectrum()
        for (hz in listOf(1200, 1900, 2300)) {
            val columns = spectrum.columns(tone(hz, 16384), 4800)
            val loudest = columns.indices.maxByOrNull { columns[it] }!!
            assertEquals((hz - SstvSpectrum.LOW_HZ) / SstvSpectrum.STEP_HZ, loudest)
            assertEquals(-6f, columns[loudest], 0.5f)
            assertTrue(columns[(loudest + 20) % columns.size] < -60)
        }
        assertEquals(-6f, SstvSpectrum.peakDb(tone(1900, 16384), 4800), 0.1f)
        assertEquals(SstvSpectrum.FLOOR_DB, SstvSpectrum.peakDb(ShortArray(4800), 4800), 0f)
        assertTrue(spectrum.columns(ShortArray(100), 100).all { it == SstvSpectrum.FLOOR_DB })
    }
    @Test fun theViewTellsLowGoodAndClippedAudioApart() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val view = SstvScope(activity)
        activity.setContentView(view)
        shadowOf(Looper.getMainLooper()).idle()
        view.measure(View.MeasureSpec.makeMeasureSpec(480, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED)
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        for ((amplitude, expected) in listOf(20 to "nivel bajo", 9000 to "nivel correcto", 32767 to "saturado")) {
            repeat(70) { view.feed(tone(1900, amplitude), 4800) }
            shadowOf(Looper.getMainLooper()).idle()
            view.draw(Canvas(bitmap))
            assertTrue(view.contentDescription.toString(), view.contentDescription.contains(expected))
        }
        // The loud tone paints its own column and leaves the others dark.
        val row = view.height * 2 / 3
        fun light(hz: Int) = bitmap.getPixel(view.width * (hz - 300 + 10) / 2400, row).let { android.graphics.Color.red(it) }
        assertTrue(light(1900) > 200)
        assertTrue(light(800) < 60)
    }
}
