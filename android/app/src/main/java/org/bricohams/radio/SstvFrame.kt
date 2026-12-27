package org.bricohams.radio

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Typeface
import android.media.ExifInterface
import java.io.ByteArrayInputStream
import java.io.IOException

/** Picture ready to send: the mode's size with the station callsign printed on it, because identification is mandatory. */
internal object SstvFrame {
    const val MAX_TEXT = 40

    /**
     * Decodes at the smallest power-of-two subsampling that still covers the mode resolution, never the full-size bitmap.
     * The photo is shown upright, turned [turns] quarters clockwise more and cropped to the centre; [text] goes on top.
     */
    fun load(bytes: ByteArray, call: String, mode: SstvMode, text: String = "", turns: Int = 0): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw LocalizedIOException(UiText(R.string.cat_image_unknown))
        val upright = upright(bytes).apply { postRotate(90f * turns) }
        // Stored width that ends up as height when the photo lies on its side.
        val lying = upright.mapVector(1f, 0f).let { kotlin.math.abs(it[1]) > 0.5f }
        val width = if (lying) mode.height else mode.width
        val height = if (lying) mode.width else mode.height
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= width && bounds.outHeight / (sample * 2) >= height) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val source = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            ?: throw LocalizedIOException(UiText(R.string.cat_image_unknown))
        try {
            return stamp(source, upright, lying, call, text.trim().take(MAX_TEXT), mode)
        } finally {
            source.recycle()
        }
    }

    private fun Matrix.mapVector(x: Float, y: Float) = floatArrayOf(x, y).also { mapVectors(it) }

    /** Rotation and mirroring that the camera left written in the file instead of applying them. */
    private fun upright(bytes: ByteArray): Matrix {
        val orientation = try {
            ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
        } catch (_: IOException) { ExifInterface.ORIENTATION_NORMAL }
        return Matrix().apply {
            when (orientation) {
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
                ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
                ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(-90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(-90f)
            }
        }
    }

    private fun stamp(source: Bitmap, upright: Matrix, lying: Boolean, call: String, text: String, mode: SstvMode): Bitmap {
        val frame = Bitmap.createBitmap(mode.width, mode.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(frame)
        canvas.drawColor(Color.BLACK)
        val shownWidth = if (lying) source.height else source.width
        val shownHeight = if (lying) source.width else source.height
        val cover = maxOf(mode.width.toFloat() / shownWidth, mode.height.toFloat() / shownHeight)
        val place = Matrix().apply {
            postTranslate(-source.width / 2f, -source.height / 2f)
            postConcat(upright)
            postScale(cover, cover)
            postTranslate(mode.width / 2f, mode.height / 2f)
        }
        canvas.drawBitmap(source, place, Paint(Paint.FILTER_BITMAP_FLAG))
        val scale = mode.height / 240f
        if (text.isNotEmpty()) label(canvas, text, scale) { 6 * scale + it }
        label(canvas, call, scale) { mode.height - 8 * scale }
        return frame
    }

    /** White letters with a black outline: readable on any photo without covering it with a band. */
    private fun label(canvas: Canvas, text: String, scale: Float, baseline: (Float) -> Float) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 26 * scale; typeface = Typeface.DEFAULT_BOLD; strokeJoin = Paint.Join.ROUND }
        val room = canvas.width - 16 * scale
        val wide = paint.measureText(text)
        if (wide > room) paint.textSize *= room / wide
        val y = baseline(paint.textSize)
        paint.style = Paint.Style.STROKE; paint.strokeWidth = 5 * scale; paint.color = Color.BLACK
        canvas.drawText(text, 8 * scale, y, paint)
        paint.style = Paint.Style.FILL; paint.color = Color.WHITE
        canvas.drawText(text, 8 * scale, y, paint)
    }
}

/** A radio's PTT held from the phone. [release] is always called after [key], also when that failed. */
internal interface RemoteKey {
    fun key()
    /** Throws once the radio stopped transmitting. */
    fun check()
    fun release()
}

/** Plays a picture through the phone's speaker next to the radio's microphone; without a [RemoteKey] the operator holds the PTT. */
internal object SstvSpeaker {
    private const val STALL_MS = 2_000L
    private const val KEY_LEAD_MS = 400L

    /** Returns false when [keepGoing] ended it early. */
    fun play(audio: ShortArray, sampleRate: Int, sink: AudioSink, clock: () -> Long = { System.nanoTime() / 1_000_000 },
        sleep: (Long) -> Unit = Thread::sleep, radio: RemoteKey? = null, keepGoing: () -> Boolean): Boolean {
        var keyed = false
        try {
            requireUi(radio == null || audio.size * 1000L / sampleRate <= CatTransmitter.MAX_AUDIO_MS) {
                UiText(R.string.err_audio_length, CatTransmitter.MAX_AUDIO_MS / 1000, CatTransmitter.RADIO_LIMIT_MS / 1000)
            }
            checkUi(sink.requestFocus()) { UiText(R.string.err_audio_focus) }
            if (!keepGoing()) return false
            if (radio != null) { keyed = true; radio.key(); sleep(KEY_LEAD_MS) }
            sink.start()
            var offset = 0
            var last = -1L
            var progressAt = clock()
            while (offset < audio.size || sink.playedFrames() < audio.size) {
                if (!keepGoing()) return false
                radio?.check()
                checkUi(!sink.focusLost()) { UiText(R.string.err_audio_focus_lost) }
                val written = if (offset < audio.size) sink.write(audio, offset, minOf(sampleRate / 10, audio.size - offset)) else 0
                if (written < 0) throw LocalizedIOException(UiText(R.string.err_audio_out_open))
                offset += written
                val played = sink.playedFrames()
                if (written > 0 || played != last) { last = played; progressAt = clock() }
                else if (clock() - progressAt > STALL_MS) throw LocalizedIOException(UiText(R.string.err_audio_out_open))
                sleep(20)
            }
            return true
        } finally {
            try { sink.stop() } catch (_: IllegalStateException) { }
            if (keyed) radio?.release()
            try { sink.abandonFocus() } finally { sink.close() }
        }
    }
}
