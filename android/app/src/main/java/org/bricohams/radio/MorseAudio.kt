package org.bricohams.radio

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.roundToInt
import kotlin.math.sin

data class PcmAudio(val sampleRate: Int, val samples: ShortArray)
data class MorseAudioResult(val morse: String, val text: String, val warning: UiText, val toneHz: Int = 0, val wordsPerMinute: Int = 0)

object MorseAudio {
    const val MAX_WAV_BYTES = 8 * 1024 * 1024
    private const val TONE_STEP = 20
    // Log-likelihood prices: a new mark (keeps noise from making letters), a letter gap, a word gap and another sender's speed.
    private const val ELEMENT_COST = 8.0
    private const val LETTER_COST = 1.0
    private const val WORD_COST = 3f
    private const val CHANGE_COST = 15f
    /** Little-endian sample of [bytes] bytes at [at] as 16 bits; wider integers lose only their low bits. */
    internal fun pcm16(view: ByteBuffer, at: Int, bytes: Int, float: Boolean): Short = when {
        float -> ((if (bytes == 8) view.getDouble(at) else view.getFloat(at).toDouble()) * 32767).toInt().coerceIn(-32768, 32767).toShort()
        bytes == 1 -> (((view.get(at).toInt() and 255) - 128) shl 8).toShort()
        else -> view.getShort(at + bytes - 2)
    }
    /** The interleaved channel with most signal: recorders often leave the other one silent or with noise only. */
    internal fun strongest(parts: List<ShortArray>, channels: Int): ShortArray {
        if (channels == 1 && parts.size == 1) return parts[0]
        val sum = LongArray(channels)
        val squares = DoubleArray(channels)
        var index = 0
        for (part in parts) for (sample in part) { val c = index++ % channels; sum[c] += sample.toLong(); squares[c] += sample.toDouble() * sample }
        val out = ShortArray(index / channels)
        // Without the mean, a channel that only carries a DC offset is not taken for the strongest.
        val best = (0 until channels).maxByOrNull { squares[it] - sum[it].toDouble() * sum[it] / maxOf(out.size, 1) } ?: 0
        index = 0
        for (part in parts) for (sample in part) { if (index % channels == best && index / channels < out.size) out[index / channels] = sample; index++ }
        return out
    }
    /** RIFF/WAVE with integer PCM of 8 to 32 bits or float samples, mono or stereo. */
    fun readWav(bytes: ByteArray, maxSeconds: Int = 60, maxBytes: Int = MAX_WAV_BYTES): PcmAudio {
        requireUi(bytes.size in 44..maxBytes) { UiText(R.string.err_wav_size, maxBytes / (1024 * 1024)) }
        val view = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        fun tag(offset: Int) = String(bytes, offset, 4, Charsets.US_ASCII)
        fun u32(offset: Int) = view.getInt(offset).toLong() and 0xffffffffL
        requireUi(tag(0) == "RIFF" && tag(8) == "WAVE" && u32(4) + 8 == bytes.size.toLong()) { UiText(R.string.err_wav_container) }
        var sampleRate: Int? = null
        var channels = 0
        var width = 0
        var float = false
        var data: Int? = null
        var dataBytes = 0
        var offset = 12
        while (offset < bytes.size) {
            requireUi(offset + 8 <= bytes.size) { UiText(R.string.err_wav_header_truncated) }
            val length = u32(offset + 4)
            val start = offset + 8
            requireUi(length <= bytes.size - start) { UiText(R.string.err_wav_chunk_truncated) }
            when (tag(offset)) {
                "fmt " -> {
                    requireUi(sampleRate == null && length >= 16) { UiText(R.string.err_wav_format_duplicate) }
                    var format = view.getShort(start).toInt() and 0xffff
                    // WAVE_FORMAT_EXTENSIBLE carries the real format at the start of its GUID.
                    if (format == 0xfffe && length >= 40) format = view.getShort(start + 24).toInt() and 0xffff
                    val bits = view.getShort(start + 14).toInt()
                    channels = view.getShort(start + 2).toInt()
                    width = bits / 8
                    float = format == 3
                    requireUi(channels in 1..2 && view.getShort(start + 12).toInt() == channels * width &&
                        (format == 1 && bits in listOf(8, 16, 24, 32) || float && bits in listOf(32, 64))) {
                        UiText(R.string.err_wav_pcm16_only)
                    }
                    val rate = view.getInt(start + 4)
                    requireUi(rate in 8000..96000 && view.getInt(start + 8) == rate * channels * width) { UiText(R.string.err_wav_rate) }
                    sampleRate = rate
                }
                "data" -> {
                    requireUi(data == null) { UiText(R.string.err_wav_data_duplicate) }
                    data = start; dataBytes = length.toInt()
                }
            }
            val next = start.toLong() + length + length % 2
            requireUi(next <= bytes.size) { UiText(R.string.err_wav_padding) }
            offset = next.toInt()
        }
        val rate = requireNotNullUi(sampleRate) { UiText(R.string.err_wav_no_fmt) }
        val first = requireNotNullUi(data) { UiText(R.string.err_wav_no_data) }
        requireUi(dataBytes % (channels * width) == 0) { UiText(R.string.err_wav_data_duplicate) }
        requireUi(dataBytes / (channels * width) in rate / 10..rate * maxSeconds) { UiText(R.string.err_wav_duration, maxSeconds) }
        val samples = ShortArray(dataBytes / width) { pcm16(view, first + it * width, width, float) }
        return PcmAudio(rate, strongest(listOf(samples), channels))
    }

    /** Null tone or speed means automatic; a given tone is searched within 100 Hz and a given speed within 25 %. */
    fun decode(audio: PcmAudio, toneHz: Int? = null, wordsPerMinute: Int? = null): MorseAudioResult {
        requireUi(audio.sampleRate in 8000..96000 && audio.samples.size in audio.sampleRate / 10..audio.sampleRate * 60) {
            UiText(R.string.err_audio_bounds)
        }
        requireUi((toneHz ?: 700) in 300..1200 && (wordsPerMinute ?: 15) in 5..45) { UiText(R.string.err_morse_tone_speed) }
        val warning = UiText(R.string.morse_warning)
        val none = MorseAudioResult("", "", UiText(R.string.morse_no_tone, warning))
        val factor = audio.sampleRate / 8000
        val rate = audio.sampleRate.toDouble() / factor
        val pcm = FloatArray(audio.samples.size / factor) { index ->
            var sum = 0
            for (k in index * factor until (index + 1) * factor) sum += audio.samples[k]
            sum / (32768f * factor)
        }
        val hop = (rate / 200).toInt()
        val tone = findTone(pcm, rate, hop * 10, toneHz) ?: return none
        val level = envelope(pcm, rate, hop, tone)
        val gain = keyingGain(level) ?: return none
        val speeds = generateSequence(5.0) { it * 1.1 }.takeWhile { it < 46 }
            .filter { wordsPerMinute == null || it in wordsPerMinute / 1.25..wordsPerMinute * 1.25 }.toList()
        val dots = speeds.map { 1.2 / it * rate / hop }.toDoubleArray()
        val (morse, speed) = segment(gain, dots)
        if (morse.isEmpty()) return none
        return MorseAudioResult(morse, Morse.decode(morse), warning, tone.roundToInt(), speeds[speed].roundToInt())
    }

    /** Strongest keyed tone: level above the bin's median (a steady carrier scores 0) weighted by how much of the band it holds (a click scores little). */
    private fun findTone(pcm: FloatArray, rate: Double, size: Int, wanted: Int?): Double? {
        val bins = (1200 - 300) / TONE_STEP + 1
        val blocks = pcm.size / size
        if (blocks < 2) return null
        val window = FloatArray(size) { (0.5 - 0.5 * cos(2 * PI * (it + 0.5) / size)).toFloat() }
        val block = FloatArray(size)
        val power = Array(bins) { FloatArray(blocks) }
        for (b in 0 until blocks) {
            for (i in 0 until size) block[i] = pcm[b * size + i] * window[i]
            for (k in 0 until bins) {
                val c = (2 * cos(2 * PI * (300 + k * TONE_STEP) / rate)).toFloat()
                var s1 = 0f
                var s2 = 0f
                for (x in block) { val s = x + c * s1 - s2; s2 = s1; s1 = s }
                power[k][b] = (s1 * s1 + s2 * s2 - c * s1 * s2).coerceAtLeast(0f)
            }
        }
        val total = FloatArray(blocks) { b -> var sum = 0f; for (k in 0 until bins) sum += power[k][b]; sum }
        val score = DoubleArray(bins) { k ->
            val median = power[k].sortedArray()[blocks / 2]
            var sum = 0.0
            for (b in 0 until blocks) if (power[k][b] > median) sum += (power[k][b] - median).toDouble() * power[k][b] / total[b]
            sum
        }
        val best = score.indices.filter { wanted == null || abs(300 + it * TONE_STEP - wanted) <= 100 }.maxBy { score[it] }
        // Under 1e-4 of the strongest it is only the sideband of another tone.
        if (score[best] <= score.max() * 1e-4) return null
        val left = score.getOrElse(best - 1) { 0.0 }
        val right = score.getOrElse(best + 1) { 0.0 }
        return 300 + TONE_STEP * (best + (0.5 * (right - left) / (2 * score[best] - left - right)).coerceIn(-0.5, 0.5))
    }

    /** Amplitude of the tone every 5 ms, over 15 ms. */
    private fun envelope(pcm: FloatArray, rate: Double, hop: Int, tone: Double): FloatArray {
        val frames = pcm.size / hop
        val re = FloatArray(frames + 2)
        val im = FloatArray(frames + 2)
        val turn = 2 * PI * tone / rate
        val stepCos = cos(turn)
        val stepSin = sin(turn)
        for (f in 0 until frames) {
            var a = 0.0
            var b = 0.0
            var c = cos(turn * f * hop)
            var s = sin(turn * f * hop)
            for (i in f * hop until (f + 1) * hop) {
                a += pcm[i] * c
                b += pcm[i] * s
                val next = c * stepCos - s * stepSin
                s = s * stepCos + c * stepSin
                c = next
            }
            re[f + 1] = (a * 2 / hop).toFloat()
            im[f + 1] = (b * 2 / hop).toFloat()
        }
        return FloatArray(frames) { hypot(re[it] + re[it + 1] + re[it + 2], im[it] + im[it + 1] + im[it + 2]) / 3 }
    }

    /** Log-likelihood gain of "key down" against "key up" for every frame, with the mark level followed through fading. */
    private fun keyingGain(level: FloatArray): FloatArray? {
        val sorted = level.sortedArray()
        val noise = sorted[sorted.size / 5] / 0.85f
        // Level that marks reach within one second each way; a percentile, so a click cannot raise it.
        val local = FloatArray(level.size / 50 + 2) { n ->
            val from = (n * 50 - 200).coerceIn(0, level.size - 1)
            val part = level.copyOfRange(from, (n * 50 + 200).coerceIn(from + 1, level.size)).apply { sort() }
            part[part.size * 4 / 5]
        }
        val strongest = local.max()
        if (strongest < maxOf(1e-4f, noise * 3)) return null // noise alone gives about 2.3
        return FloatArray(level.size) { i ->
            val n = i / 50
            val near = local[n] + (local[n + 1] - local[n]) * (i % 50) / 50
            val mark = maxOf(near, strongest * 0.2f, noise * 5)
            val spread = noise * noise + 0.0225f * mark * mark
            mark * mark / spread / 3 * ((level[i] / mark).coerceAtMost(1.5f) - 0.5f)
        }
    }

    /**
     * Most likely sequence of marks and gaps (Viterbi over whole elements), for every speed at once; the speed may change after a word.
     * Returns the Morse text and the index of the speed used most.
     */
    private fun segment(gain: FloatArray, dots: DoubleArray): Pair<String, Int> {
        val size = gain.size
        val sum = FloatArray(size + 1)
        for (i in 0 until size) sum[i + 1] = sum[i] + gain[i]
        val low = -1e9f
        val count = dots.size
        val mark = Array(count) { FloatArray(size + 1) { low } }
        val gap = Array(count) { FloatArray(size + 1) { low } }
        val markLength = Array(count) { ShortArray(size + 1) }
        val gapLength = Array(count) { ShortArray(size + 1) } // 0: this mark starts a word
        val word = FloatArray(count) { low }
        val wordEnd = Array(count) { IntArray(size + 1) }
        var any = 0f
        val anySpeed = ShortArray(size + 1) { -1 }
        val anyEnd = IntArray(size + 1)
        fun cost(length: Int, units: Double) = ln(length / units).let { it * it / (2 * 0.25 * 0.25) }
        val longest = dots.map { (it * 5).toInt() }
        val markCost = Array(count) { s -> FloatArray(longest[s] + 1) { (minOf(cost(it, dots[s]), cost(it, 3 * dots[s])) + ELEMENT_COST).toFloat() } }
        val gapCost = Array(count) { s -> FloatArray(longest[s] + 1) { minOf(cost(it, dots[s]), cost(it, 3 * dots[s]) + LETTER_COST).toFloat() } }
        val wordFrom = IntArray(count)
        val startFrom = Array(count) { ByteArray(size + 1) } // 1: word began after another speed
        var end = 0
        var endSpeed = -1
        var best = 0f
        for (t in 0..size) {
            if (t > 0) { anySpeed[t] = anySpeed[t - 1]; anyEnd[t] = anyEnd[t - 1] }
            // The likelihood is best when elements begin and end where the tone crosses the threshold, so only those frames are tried.
            val before = t > 0 && gain[t - 1] > 0
            val after = t < size && gain[t] > 0
            for (s in 0 until count) {
                if (before && !after) {
                    var top = low
                    for (d in maxOf(1, (dots[s] * 0.4).toInt())..minOf(longest[s], t)) {
                        val value = gap[s][t - d] - sum[t - d] - markCost[s][d]
                        if (value > top) { top = value; markLength[s][t] = d.toShort() }
                    }
                    mark[s][t] = top + sum[t]
                    if (mark[s][t] > best) { best = mark[s][t]; end = t; endSpeed = s }
                }
                val far = t - longest[s]
                if (far > 0 && mark[s][far] - WORD_COST > word[s]) { word[s] = mark[s][far] - WORD_COST; wordFrom[s] = far }
                wordEnd[s][t] = wordFrom[s]
                if (word[s] > any) { any = word[s]; anySpeed[t] = s.toShort(); anyEnd[t] = wordFrom[s] }
            }
            if (before || !after) continue
            for (s in 0 until count) {
                var top = word[s]
                if (any - CHANGE_COST > top) { top = any - CHANGE_COST; startFrom[s][t] = 1 }
                for (d in maxOf(1, (dots[s] * 0.25).toInt())..minOf(longest[s], t)) {
                    val value = mark[s][t - d] - gapCost[s][d]
                    if (value > top) { top = value; gapLength[s][t] = d.toShort() }
                }
                gap[s][t] = top
            }
        }
        val parts = ArrayList<String>()
        val used = IntArray(count)
        var t = end
        var s = endSpeed
        while (s >= 0) {
            val on = markLength[s][t].toInt()
            parts.add(if (on * on < 3 * dots[s] * dots[s]) "." else "-")
            used[s]++
            t -= on
            val off = gapLength[s][t].toInt()
            if (off > 0) {
                if (off * off >= 3 * dots[s] * dots[s]) parts.add(" ")
                t -= off
            } else {
                val previous = if (startFrom[s][t].toInt() == 1) anySpeed[t].toInt() else s
                t = if (startFrom[s][t].toInt() == 1) anyEnd[t] else wordEnd[s][t]
                s = previous
                if (s >= 0) parts.add(" / ")
            }
        }
        return parts.asReversed().joinToString("") to used.indices.maxBy { used[it] }
    }
}
