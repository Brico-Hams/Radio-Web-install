package org.bricohams.radio

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import org.bricohams.digital.dsp.Fft
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** What a capture hears, as numbers: peak level and one spectrum column every [STEP_HZ]. Not thread-safe. */
internal class SstvSpectrum {
    companion object {
        const val LOW_HZ = 300
        const val HIGH_HZ = 2700
        const val STEP_HZ = 20
        const val COLUMNS = (HIGH_HZ - LOW_HZ) / STEP_HZ
        const val FLOOR_DB = -90f
        private const val SIZE = LiveAudio.SAMPLE_RATE / STEP_HZ
        private fun db(ratio: Double) = if (ratio <= 0) FLOOR_DB else (20 * log10(ratio)).toFloat().coerceAtLeast(FLOOR_DB)
        /** Peak in dB below full scale. */
        fun peakDb(samples: ShortArray, count: Int): Float {
            var peak = 0
            for (i in 0 until count) peak = maxOf(peak, abs(samples[i].toInt()))
            return db(peak / 32768.0)
        }
    }
    private val fft = Fft(SIZE)
    private val window = DoubleArray(SIZE) { 0.5 - 0.5 * cos(2 * PI * it / SIZE) }
    private val re = DoubleArray(SIZE)
    private val im = DoubleArray(SIZE)
    /** dB below full scale of every column, from the last [SIZE] samples of [samples]. */
    fun columns(samples: ShortArray, count: Int): FloatArray {
        val from = maxOf(0, count - SIZE)
        for (i in 0 until SIZE) { re[i] = if (from + i < count) samples[from + i] * window[i] else 0.0; im[i] = 0.0 }
        fft.forward(re, im)
        return FloatArray(COLUMNS) {
            val k = LOW_HZ / STEP_HZ + it
            db(sqrt(re[k] * re[k] + im[k] * im[k]) / (SIZE / 4 * 32768.0))
        }
    }
}

/** Level bar over a small waterfall with the SSTV tones marked; [feed] may run on the capture thread. */
internal class SstvScope(context: Context) : View(context) {
    companion object {
        private const val ROWS = 64
        private const val LOW_DB = -45f
        private const val CLIP_DB = -0.5f
        private val MARKS = intArrayOf(1200, 1500, 2300)
        fun state(db: Float) = when {
            db > CLIP_DB -> R.string.parity_level_clip
            db < LOW_DB -> R.string.parity_level_low
            else -> R.string.parity_level_good
        }
    }
    private val spectrum = SstvSpectrum()
    private val pixels = IntArray(SstvSpectrum.COLUMNS * ROWS) { Color.BLACK }
    private val picture = Bitmap.createBitmap(SstvSpectrum.COLUMNS, ROWS, Bitmap.Config.ARGB_8888)
    private var level = SstvSpectrum.FLOOR_DB
    private val density = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { textSize = 13 * resources.displayMetrics.scaledDensity }
    private val target = RectF()
    init { describe(R.string.parity_level_none) }

    fun feed(samples: ShortArray, count: Int) {
        val columns = spectrum.columns(samples, count)
        synchronized(pixels) {
            level = SstvSpectrum.peakDb(samples, count)
            pixels.copyInto(pixels, SstvSpectrum.COLUMNS, 0, pixels.size - SstvSpectrum.COLUMNS)
            for (x in columns.indices) pixels[x] = color((columns[x] + 80) / 65)
        }
        post { describe(state(level)); invalidate() }
    }
    private fun describe(text: Int) { contentDescription = context.getString(R.string.parity_scope, context.getString(text)) }
    private fun color(value: Float): Int {
        val v = value.coerceIn(0f, 1f)
        return Color.rgb((255 * v).roundToInt(), (255 * v * v).roundToInt(), (255 * (if (v < 0.5f) v else 1 - v)).roundToInt())
    }
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), (150 * density).toInt())

    override fun onDraw(canvas: Canvas) {
        val db: Float
        synchronized(pixels) {
            db = level
            picture.setPixels(pixels, 0, SstvSpectrum.COLUMNS, 0, 0, SstvSpectrum.COLUMNS, ROWS)
        }
        val text = paint.textSize * 1.4f
        paint.color = Color.DKGRAY
        canvas.drawRect(0f, 0f, width.toFloat(), text, paint)
        paint.color = if (state(db) == R.string.parity_level_good) Color.rgb(0, 120, 60) else Color.rgb(170, 60, 0)
        canvas.drawRect(0f, 0f, width * (1 - db / SstvSpectrum.FLOOR_DB), text, paint)
        paint.color = Color.WHITE
        canvas.drawText(context.getString(R.string.parity_level, context.getString(state(db)), db.roundToInt()), 6 * density, text * 0.75f, paint)
        target.set(0f, text, width.toFloat(), height.toFloat())
        canvas.drawBitmap(picture, null, target, paint)
        for (hz in MARKS) {
            val x = width * (hz - SstvSpectrum.LOW_HZ).toFloat() / (SstvSpectrum.HIGH_HZ - SstvSpectrum.LOW_HZ)
            canvas.drawRect(x, text, x + density, height.toFloat(), paint)
            canvas.drawText(hz.toString(), x + 3 * density, height - 4 * density, paint)
        }
    }
}
