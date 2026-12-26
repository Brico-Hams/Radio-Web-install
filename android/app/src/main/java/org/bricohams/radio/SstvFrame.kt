package org.bricohams.radio

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface

/** Picture ready to send: the mode's size with the station callsign printed on it, because identification is mandatory. */
internal object SstvFrame {
    /** Decodes at the smallest power-of-two subsampling that still covers the mode resolution, never the full-size bitmap. */
    fun load(bytes: ByteArray, call: String, mode: SstvMode): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw LocalizedIOException(UiText(R.string.cat_image_unknown))
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= mode.width && bounds.outHeight / (sample * 2) >= mode.height) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val source = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            ?: throw LocalizedIOException(UiText(R.string.cat_image_unknown))
        try {
            return stamp(source, call, mode)
        } finally {
            source.recycle()
        }
    }

    private fun stamp(source: Bitmap, call: String, mode: SstvMode): Bitmap {
        val frame = Bitmap.createScaledBitmap(source, mode.width, mode.height, true).copy(Bitmap.Config.ARGB_8888, true)
        val scale = mode.height / 240f
        val canvas = Canvas(frame)
        canvas.drawRect(0f, 200f * scale, mode.width.toFloat(), mode.height.toFloat(), Paint().apply { color = Color.BLACK })
        canvas.drawText(call, 8f * scale, mode.height - 8f * scale, Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE; textSize = 32f * scale; typeface = Typeface.DEFAULT_BOLD
        })
        return frame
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
