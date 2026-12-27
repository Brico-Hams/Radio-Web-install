package org.bricohams.radio

import android.media.MediaFormat
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowMediaCodec
import org.robolectric.shadows.ShadowMediaExtractor
import org.robolectric.shadows.util.DataSource
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SstvAudioFileTest {
    private val tone = ShortArray(9600) { (12000 * sin(2 * PI * 1000 * it / 8000)).toInt().toShort() }

    /** WAV whose channels are given per frame; [format] 1 is PCM and 3 float, inside an extensible header if asked. */
    private fun wav(rate: Int, bits: Int, format: Int, channels: List<ShortArray>, extensible: Boolean = false): ByteArray {
        val width = bits / 8
        val header = if (extensible) 40 else 16
        val size = channels[0].size * channels.size * width
        val out = ByteBuffer.allocate(28 + header + size).order(ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()).putInt(out.capacity() - 8).put("WAVEfmt ".toByteArray()).putInt(header)
        out.putShort(if (extensible) 0xfffe.toShort() else format.toShort()).putShort(channels.size.toShort()).putInt(rate)
        out.putInt(rate * channels.size * width).putShort((channels.size * width).toShort()).putShort(bits.toShort())
        if (extensible) { out.putShort(22).putShort(bits.toShort()).putInt(3).putShort(format.toShort()); out.put(ByteArray(14)) }
        out.put("data".toByteArray()).putInt(size)
        for (i in channels[0].indices) for (channel in channels) {
            val v = channel[i].toInt()
            when {
                format == 3 && bits == 32 -> out.putFloat(v / 32768f)
                format == 3 && bits == 64 -> out.putDouble(v / 32768.0)
                bits == 8 -> out.put(((v shr 8) + 128).toByte())
                bits == 16 -> out.putShort(v.toShort())
                bits == 24 -> out.put(0x55).putShort(v.toShort())
                else -> out.putShort(0x5555).putShort(v.toShort())
            }
        }
        return out.array()
    }
    private fun assertTone(audio: PcmAudio, rate: Int, tolerance: Int) {
        assertEquals(rate, audio.sampleRate)
        assertEquals(tone.size, audio.samples.size)
        for (i in tone.indices) assertTrue("sample $i", kotlin.math.abs(tone[i] - audio.samples[i]) <= tolerance)
    }

    @Test fun everyWavDepthIsReadInMonoAndStereoFromTheChannelWithSignal() {
        val quiet = ShortArray(tone.size)
        val offset = ShortArray(tone.size) { 20000 }
        for ((format, bits) in listOf(1 to 8, 1 to 16, 1 to 24, 1 to 32, 3 to 32, 3 to 64)) for (rate in listOf(8000, 96000)) {
            val tolerance = if (bits == 8) 256 else 2
            assertTone(SstvAudioFile.read(wav(rate, bits, format, listOf(tone))), rate, tolerance)
            assertTone(SstvAudioFile.read(wav(rate, bits, format, listOf(quiet, tone), extensible = true)), rate, tolerance)
            assertTone(SstvAudioFile.read(wav(rate, bits, format, listOf(tone, offset))), rate, tolerance)
        }
    }
    @Test fun wrongWavLayoutsAreStillRefused() {
        for (bad in listOf(wav(8000, 16, 7, listOf(tone)), wav(8000, 16, 1, listOf(tone, tone, tone)), wav(192000, 16, 1, listOf(tone)),
            wav(8000, 16, 1, listOf(tone)).also { it[32] = 4 }, wav(8000, 16, 3, listOf(tone))))
            assertThrows(IllegalArgumentException::class.java) { SstvAudioFile.read(bad) }
        val endless = wav(8000, 8, 1, listOf(ShortArray(8000 * (Sstv.MAX_SECONDS + 1))))
        assertThrows(IllegalArgumentException::class.java) { SstvAudioFile.read(endless) }
    }
    @Test fun otherFormatsGoThroughThePhoneCodecsAndUnreadableOnesAreExplained() {
        val pcm = ByteBuffer.allocate(tone.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        for (sample in tone) pcm.putShort(sample).putShort(0)
        val format = MediaFormat.createAudioFormat("audio/flac", 8000, 2)
        // The shadow codec hands back what it is fed, so the "compressed" samples are already PCM.
        ShadowMediaCodec.addDecoder("audio/flac", ShadowMediaCodec.CodecConfig(65536, 65536) { input, output -> output.put(input) })
        ShadowMediaExtractor.addTrack(DataSource.toDataSource(object : android.media.MediaDataSource() {
            override fun getSize() = 0L
            override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int) = -1
            override fun close() = Unit
        }), format, pcm.array())
        try {
            assertTone(SstvAudioFile.read("fLaC-test".toByteArray()), 8000, 0)
        } finally { ShadowMediaCodec.clearCodecs(); ShadowMediaExtractor.reset() }
        val error = assertThrows(IOException::class.java) { SstvAudioFile.read(ByteArray(50)) }
        assertEquals(R.string.parity_audio_unsupported, (error as LocalizedError).text.id)
    }
}
