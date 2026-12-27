package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.util.Random
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

class SstvTest {
    private val rates = listOf(8000, 44100, 48000)

    private fun gradient(mode: SstvMode): IntArray = IntArray(mode.width * mode.height) { index ->
        val x = index % mode.width
        val y = index / mode.width
        val r = x * 255 / (mode.width - 1)
        val g = y * 255 / (mode.height - 1)
        (255 shl 24) or (r shl 16) or (g shl 8) or (255 - r)
    }

    private fun meanError(expected: IntArray, actual: IntArray): Double {
        assertEquals(expected.size, actual.size)
        var sum = 0L
        for (i in expected.indices) for (shift in listOf(0, 8, 16))
            sum += abs(((expected[i] ushr shift) and 255) - ((actual[i] ushr shift) and 255))
        return sum.toDouble() / (expected.size * 3)
    }

    private fun addNoise(samples: ShortArray, snrDb: Double, seed: Long): ShortArray {
        val random = Random(seed)
        val sigma = 23000.0 / sqrt(2.0) / 10.0.pow(snrDb / 20)
        return ShortArray(samples.size) { (samples[it] + random.nextGaussian() * sigma).roundToInt().coerceIn(-32768, 32767).toShort() }
    }

    private fun check(mode: SstvMode, rate: Int, label: String, limit: Double, transform: (ShortArray) -> ShortArray = { it },
        encodeRate: Int = rate, offset: Double = 0.0) {
        val pixels = gradient(mode)
        val audio = transform(Sstv.encode(pixels, encodeRate, mode, offset))
        val image = Sstv.decode(PcmAudio(rate, audio))
        assertEquals("$label ${mode.name}@$rate mode", mode, image.mode)
        assertEquals(mode.width, image.width)
        assertEquals(mode.height, image.height)
        assertEquals(mode.width * mode.height, image.pixels.size)
        val error = meanError(pixels, image.pixels)
        assertTrue("$label ${mode.name}@$rate mean error $error lost=${image.lostCount}", error <= limit)
    }

    /** Runs [test] for every mode, four at a time: one after another they take several minutes. */
    private fun everyMode(test: (SstvMode) -> Unit) {
        val pool = Executors.newFixedThreadPool(4)
        try {
            for (result in pool.invokeAll(SstvModes.ALL.map { mode -> Callable { test(mode) } })) {
                try { result.get() } catch (error: ExecutionException) { throw error.cause ?: error }
            }
        } finally { pool.shutdownNow() }
    }

    @Test fun everyModeRoundTripsCleanAtThreeRates() = everyMode { mode ->
        for (rate in rates) check(mode, rate, "clean", 12.0)
    }

    @Test fun everyModeSurvivesWhiteNoiseAt15Db() = everyMode { mode ->
        for (rate in rates)
            check(mode, rate, "noise", 40.0, transform = { addNoise(it, 15.0, 7L + rate) })
    }

    @Test fun everyModeSurvivesClockDriftOfHalfPerMille() = everyMode { mode ->
        for (rate in rates)
            check(mode, rate, "drift", 15.0, encodeRate = (rate * 1.0005).roundToInt())
    }

    @Test fun everyModeSurvivesPlus60HzToneOffset() = everyMode { mode ->
        for (rate in rates) check(mode, rate, "offset", 15.0, offset = 60.0)
    }

    @Test fun visIsDetectedForEveryCode() {
        val helper = Robot36Test()
        for (mode in SstvModes.ALL) {
            val vis = Sstv.detectVis(helper.signal(vis = mode.vis))
            assertNotNull(mode.name, vis)
            assertEquals(mode.vis, vis!!.code)
            assertEquals(mode, vis.mode)
            assertEquals(0.0, vis.offsetHz, 10.0)
        }
        assertEquals(listOf(8, 12, 44, 40, 60, 56, 76, 55, 93, 99, 95, 98, 96, 97, 94), SstvModes.ALL.map { it.vis })
    }

    @Test fun visToneOffsetIsEstimatedAndCorrected() {
        val mode = SstvModes.ROBOT36
        val audio = PcmAudio(8000, Sstv.encode(gradient(mode), 8000, mode, 60.0))
        val vis = Sstv.detectVis(audio)
        assertNotNull(vis)
        assertEquals(mode, vis!!.mode)
        assertEquals(60.0, abs(vis.offsetHz), 15.0)
    }

    @Test fun unknownVisAndBadParityAreNotAccepted() {
        val helper = Robot36Test()
        assertNull(Sstv.detectVis(helper.signal(vis = 5))?.mode)
        assertThrows(IllegalArgumentException::class.java) { Sstv.decode(helper.signal(vis = 5)) }
        assertNull(Sstv.detectVis(PcmAudio(8000, ShortArray(8000 * 5))))
    }

    @Test fun partialReceptionReturnsDecodedLinesAndMarksTheLostOnes() {
        for (mode in listOf(SstvModes.ROBOT36, SstvModes.MARTIN_M2, SstvModes.SCOTTIE_S2, SstvModes.PD90)) {
            val pixels = gradient(mode)
            val full = Sstv.encode(pixels, 8000, mode)
            val cut = full.copyOf(full.size * 45 / 100)
            val image = Sstv.decode(PcmAudio(8000, cut))
            assertEquals(mode, image.mode)
            assertEquals(mode.height, image.lostRows.size)
            assertEquals(mode.width * mode.height, image.pixels.size)
            assertFalse(mode.name, image.complete)
            assertTrue("${mode.name} decoded=${image.decodedRows}", image.decodedRows in 1 until mode.height)
            assertTrue(image.lostRows[mode.height - 1])
            assertFalse(image.lostRows[0])
        }
    }

    @Test fun headerOnlyAudioStillFailsInsteadOfReturningAnEmptyImage() {
        val mode = SstvModes.ROBOT36
        val audio = Sstv.encode(gradient(mode), 8000, mode)
        val headerOnly = audio.copyOf((1.1 * 8000).roundToInt())
        assertThrows(IllegalArgumentException::class.java) { Sstv.decode(PcmAudio(8000, headerOnly)) }
    }

    @Test fun modeTableHasTheStandardTimings() {
        assertEquals(150.0, SstvModes.ROBOT36.lineMs, 0.01)
        assertEquals(300.0, SstvModes.ROBOT72.lineMs, 0.01)
        assertEquals(15, SstvModes.ALL.size)
        assertEquals(1050.3, SstvModes.SCOTTIE_DX.lineMs, 0.01)
        assertEquals(711.0225, SstvModes.WRAASE_SC2_180.lineMs, 0.001)
        assertEquals(804.416, SstvModes.PD160.lineMs, 0.001)
        assertEquals(1000.0, SstvModes.PD240.lineMs, 0.001)
        assertEquals(937.28, SstvModes.PD290.lineMs, 0.001)
        assertTrue(SstvModes.ALL.all { Sstv.durationSeconds(it) < Sstv.MAX_SECONDS })
        assertEquals(640, SstvModes.PD120.width)
        assertEquals(496, SstvModes.PD180.height)
        assertEquals(256, SstvModes.PD90.height)
    }

    /** Rows of [expected] from [firstRow] on against the top of [image], over the rows that were received. */
    private fun shiftedError(expected: IntArray, image: SstvImage, firstRow: Int): Double {
        var sum = 0L
        var n = 0
        for (row in 0 until image.height - firstRow) if (!image.lostRows[row]) for (x in 0 until image.width) for (shift in listOf(0, 8, 16)) {
            sum += abs(((expected[(row + firstRow) * image.width + x] ushr shift) and 255) - ((image.pixels[row * image.width + x] ushr shift) and 255)); n++
        }
        assertTrue("received=$n", n > image.width * 3 * (image.height - firstRow) / 2)
        return sum.toDouble() / n
    }

    /** A person starts listening when the picture is already being heard: there is no VIS header to rely on. */
    @Test fun aPictureThatHadAlreadyStartedIsStillDecoded() = everyMode { mode ->
        val pixels = gradient(mode)
        val audio = Sstv.encode(pixels, 16000, mode)
        val skipped = 21
        val start = ((1.01 + (skipped - 0.4) * mode.lineMs / 1000) * 16000).roundToInt()
        val image = Sstv.decode(PcmAudio(16000, audio.copyOfRange(start, audio.size)))
        assertEquals(mode, image.mode)
        val perLine = mode.height / mode.lines
        // Robot36 pairs its lines, so an odd first line leaves an empty row on top.
        val top = (if (mode == SstvModes.ROBOT36) 20 else 21) * perLine
        assertTrue("${mode.name} error", shiftedError(pixels, image, top) < 25)
        assertFalse(image.complete)
    }

    @Test fun strongRoomEchoDoesNotHideThePicture() {
        val mode = SstvModes.ROBOT36
        val pixels = gradient(mode)
        val clean = Sstv.encode(pixels, 16000, mode)
        val random = Random(3)
        val rt = 0.3
        val taps = List(60) { val t = 0.002 + random.nextDouble() * rt
            (t * 16000).toInt() to (if (random.nextBoolean()) 1 else -1) * 10.0.pow(-3 * t / rt) * (0.5 + random.nextDouble()) }
        val gain = 10.0.pow(-6.0 / 20) / sqrt(taps.sumOf { it.second * it.second })
        val heard = ShortArray(clean.size) { i ->
            ((clean[i] + gain * taps.sumOf { (delay, level) -> if (i >= delay) level * clean[i - delay] else 0.0 }) * 0.1).roundToInt().toShort() }
        val image = Sstv.decode(PcmAudio(16000, heard))
        assertEquals(mode, image.mode)
        assertTrue("decoded=${image.decodedRows}", image.decodedRows > 200)
    }

    @Test fun roomNoiseIsNeitherAPictureNorItsMissingRows() {
        val random = Random(5)
        fun hiss(seconds: Int) = ShortArray(16000 * seconds) { (random.nextGaussian() * 4000).roundToInt().coerceIn(-32768, 32767).toShort() }
        assertThrows(IllegalArgumentException::class.java) { Sstv.decode(PcmAudio(16000, hiss(60))) }
        val audio = Sstv.encode(gradient(SstvModes.ROBOT36), 16000, SstvModes.ROBOT36)
        val image = Sstv.decode(PcmAudio(16000, audio.copyOf(audio.size / 2) + hiss(25)))
        assertTrue("decoded=${image.decodedRows}", image.decodedRows in 100..135)
    }
}
