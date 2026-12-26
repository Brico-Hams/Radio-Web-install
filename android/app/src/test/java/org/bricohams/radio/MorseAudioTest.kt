package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin

class MorseAudioTest {
    internal fun audio(rate: Int, morse: String, wpm: Int): PcmAudio {
        val samples = ArrayList<Short>()
        val dot = (rate * 1.2 / wpm).toInt()
        fun segment(units: Int, on: Boolean) {
            repeat(dot * units) { index ->
                samples.add(if (on) (16000 * sin(2 * PI * 700 * index / rate)).toInt().toShort() else 0)
            }
        }
        segment(7, false)
        val words = morse.split(" / ")
        for ((wordIndex, word) in words.withIndex()) {
            for ((letterIndex, letter) in word.split(" ").withIndex()) {
                for ((symbolIndex, symbol) in letter.withIndex()) {
                    segment(if (symbol == '.') 1 else 3, true)
                    if (symbolIndex < letter.lastIndex) segment(1, false)
                }
                if (letterIndex < word.split(" ").lastIndex) segment(3, false)
            }
            if (wordIndex < words.lastIndex) segment(7, false)
        }
        segment(7, false)
        return PcmAudio(rate, samples.toShortArray())
    }
    private fun wav(audio: PcmAudio): ByteArray {
        val out = ByteBuffer.allocate(44 + audio.samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()); out.putInt(out.capacity() - 8); out.put("WAVEfmt ".toByteArray())
        out.putInt(16); out.putShort(1); out.putShort(1); out.putInt(audio.sampleRate); out.putInt(audio.sampleRate * 2)
        out.putShort(2); out.putShort(16); out.put("data".toByteArray()); out.putInt(audio.samples.size * 2)
        audio.samples.forEach(out::putShort)
        return out.array()
    }
    @Test fun decodesKnownSignalsAcrossRatesAndSpeeds() {
        for (rate in listOf(8000, 16000, 44100, 48000)) {
            for (speed in listOf(5, 15, 30, 45)) {
                val input = audio(rate, "... --- ... / . .- .----", speed)
                val decoded = MorseAudio.decode(MorseAudio.readWav(wav(input)), 700, speed)
                assertEquals("$rate Hz $speed ppm", "SOS EA1", decoded.text)
                assertEquals("... --- ... / . .- .----", decoded.morse)
            }
        }
    }
    @Test fun silenceAndWrongToneNeverInventWords() {
        assertEquals("", MorseAudio.decode(PcmAudio(8000, ShortArray(8000)), 700, 15).text)
        assertEquals("", MorseAudio.decode(audio(16000, "... --- ...", 15), 1200, 15).text)
    }
    /** What a microphone hears: any pitch, a quiet level and white noise [snr] dB under the tone in 2.5 kHz. */
    private fun heard(morse: String, wpm: Int, tone: Int, amplitude: Double = 0.3, snr: Double? = null, change: (Int, Double) -> Double = { _, x -> x }): PcmAudio {
        val rate = 16000
        val keyed = audio(rate, morse, wpm).samples
        // The generator restarts its sine on every element, so the key is the envelope over two periods of it.
        val key = BooleanArray(keyed.size) { i -> (i until minOf(i + 23, keyed.size)).any { keyed[it].toInt() != 0 } }
        val random = java.util.Random(7)
        val sigma = if (snr == null) 0.0 else kotlin.math.sqrt(amplitude * amplitude / 2 / Math.pow(10.0, snr / 10) * (rate / 2.0) / 2500)
        return PcmAudio(rate, ShortArray(keyed.size) { i ->
            val value = change(i, if (key[i]) amplitude * sin(2 * PI * tone * i / rate) else 0.0) + sigma * random.nextGaussian()
            (value * 32767).toInt().coerceIn(-32768, 32767).toShort()
        })
    }
    private val call = "-.-. --.- / -.. . / . .- .---- .- -... -.-."
    @Test fun findsToneAndSpeedByItself() {
        for (tone in listOf(320, 640, 780, 1190)) for (wpm in listOf(5, 12, 25, 45)) {
            val result = MorseAudio.decode(heard(call, wpm, tone))
            assertEquals("$tone Hz $wpm wpm", "CQ DE EA1ABC", result.text)
            assertEquals(tone.toDouble(), result.toneHz.toDouble(), 15.0)
            assertEquals(1.0, result.wordsPerMinute.toDouble() / wpm, 0.2)
        }
    }
    @Test fun survivesWhatAMicrophoneHears() {
        for (wpm in listOf(12, 20)) assertEquals("noise $wpm", "CQ DE EA1ABC", MorseAudio.decode(heard(call, wpm, 640, snr = 0.0)).text)
        assertEquals("quiet", "CQ DE EA1ABC", MorseAudio.decode(heard(call, 15, 640, amplitude = 0.003)).text)
        assertEquals("clicks", "CQ DE EA1ABC", MorseAudio.decode(heard(call, 15, 640) { i, x -> if (i % 5333 < 32) 0.9 else x }).text)
        assertEquals("fading", "CQ DE EA1ABC",
            MorseAudio.decode(heard(call, 15, 640, snr = 15.0) { i, x -> x * (0.625 + 0.375 * sin(2 * PI * i / 16000 / 4)) }).text)
        assertEquals("off the given tone", "CQ DE EA1ABC", MorseAudio.decode(heard(call, 15, 760), 700, 15).text)
    }
    @Test fun followsTwoSendersAndNeverReadsNoise() {
        val both = heard("-.-. --.- / -.. . / . .- .----", 13, 640).samples + heard("--- -. .-.. -.--", 28, 640).samples
        assertEquals("CQ DE EA1 ONLY", MorseAudio.decode(PcmAudio(16000, both)).text)
        val random = java.util.Random(11)
        assertEquals("", MorseAudio.decode(PcmAudio(16000, ShortArray(16000 * 30) { (random.nextGaussian() * 2000).toInt().toShort() })).text)
    }
    @Test fun rejectsTruncatedAndUnsupportedAudio() {
        val bytes = wav(audio(8000, "...", 15))
        assertThrows(IllegalArgumentException::class.java) { MorseAudio.readWav(bytes.copyOf(bytes.size - 1)) }
        val stereo = bytes.copyOf()
        stereo[22] = 2
        assertThrows(IllegalArgumentException::class.java) { MorseAudio.readWav(stereo) }
        assertThrows(IllegalArgumentException::class.java) { MorseAudio.decode(audio(8000, "...", 15), 700, 0) }
    }
}
