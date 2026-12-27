package org.bricohams.radio

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaDataSource
import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.IOException
import java.nio.ByteOrder

/** Recordings for the SSTV decoder: WAV is read here, anything else (FLAC, MP3, AAC...) goes through the phone's own codecs. */
internal object SstvAudioFile {
    private const val WAIT_US = 10_000L
    private const val STALL_NS = 10_000_000_000L

    fun read(bytes: ByteArray): PcmAudio =
        if (bytes.size >= 4 && String(bytes, 0, 4, Charsets.US_ASCII) == "RIFF") MorseAudio.readWav(bytes, Sstv.MAX_SECONDS, Sstv.MAX_WAV_BYTES)
        else decode(bytes)

    private class Memory(private val bytes: ByteArray) : MediaDataSource() {
        override fun getSize() = bytes.size.toLong()
        override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
            if (position >= bytes.size) return -1
            val count = minOf(size.toLong(), bytes.size - position).toInt()
            bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + count)
            return count
        }
        override fun close() = Unit
    }

    private fun unsupported(cause: Throwable? = null) = LocalizedIOException(UiText(R.string.parity_audio_unsupported), cause)

    private fun decode(bytes: ByteArray): PcmAudio {
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            extractor.setDataSource(Memory(bytes))
            val track = (0 until extractor.trackCount).firstOrNull { mime(extractor.getTrackFormat(it)).startsWith("audio/") } ?: throw unsupported()
            val format = extractor.getTrackFormat(track)
            extractor.selectTrack(track)
            codec = MediaCodec.createDecoderByType(mime(format))
            codec.configure(format, null, null, 0)
            codec.start()
            return drain(extractor, codec, format)
        } catch (error: IOException) {
            throw if (error is LocalizedError) error else unsupported(error)
        } catch (error: IllegalArgumentException) {
            throw if (error is LocalizedError) error else unsupported(error)
        } catch (error: IllegalStateException) {
            throw unsupported(error)
        } finally {
            codec?.release()
            extractor.release()
        }
    }

    private fun mime(format: MediaFormat) = format.getString(MediaFormat.KEY_MIME).orEmpty()

    private fun drain(extractor: MediaExtractor, codec: MediaCodec, source: MediaFormat): PcmAudio {
        val info = MediaCodec.BufferInfo()
        var rate = source.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        var channels = source.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        var encoding = AudioFormat.ENCODING_PCM_16BIT
        val parts = ArrayList<ShortArray>()
        var total = 0L
        var fed = false
        var progressAt = System.nanoTime()
        while (true) {
            if (Thread.currentThread().isInterrupted) throw LocalizedInterruptedIOException(UiText(R.string.err_sstv_cancelled))
            if (System.nanoTime() - progressAt > STALL_NS) throw unsupported()
            if (!fed) {
                val index = codec.dequeueInputBuffer(WAIT_US)
                if (index >= 0) {
                    val size = extractor.readSampleData(checkNotNull(codec.getInputBuffer(index)), 0)
                    fed = size < 0
                    if (fed) codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    else { codec.queueInputBuffer(index, 0, size, extractor.sampleTime, 0); extractor.advance() }
                    progressAt = System.nanoTime()
                }
            }
            val index = codec.dequeueOutputBuffer(info, WAIT_US)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val format = codec.outputFormat
                rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) encoding = format.getInteger(MediaFormat.KEY_PCM_ENCODING)
            } else if (index >= 0) {
                val bytes = when (encoding) {
                    AudioFormat.ENCODING_PCM_8BIT -> 1
                    AudioFormat.ENCODING_PCM_16BIT -> 2
                    AudioFormat.ENCODING_PCM_24BIT_PACKED -> 3
                    AudioFormat.ENCODING_PCM_FLOAT, AudioFormat.ENCODING_PCM_32BIT -> 4
                    else -> throw unsupported()
                }
                val view = checkNotNull(codec.getOutputBuffer(index)).order(ByteOrder.LITTLE_ENDIAN)
                val part = ShortArray(info.size / bytes) {
                    MorseAudio.pcm16(view, info.offset + it * bytes, bytes, encoding == AudioFormat.ENCODING_PCM_FLOAT)
                }
                codec.releaseOutputBuffer(index, false)
                parts.add(part)
                total += part.size
                requireUi(total <= Sstv.MAX_SECONDS.toLong() * rate * channels) { UiText(R.string.err_wav_duration, Sstv.MAX_SECONDS) }
                progressAt = System.nanoTime()
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return PcmAudio(rate, MorseAudio.strongest(parts, channels))
            }
        }
    }
}
