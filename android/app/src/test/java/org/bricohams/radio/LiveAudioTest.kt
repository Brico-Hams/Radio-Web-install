package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class LiveAudioTest {
    internal open class Source : PcmSource {
        var started = false
        var stopped = false
        var closed = false
        override fun start() { started = true }
        override fun read(buffer: ShortArray, count: Int): Int {
            buffer.fill(123, 0, count)
            return count
        }
        override fun stop() { stopped = true }
        override fun close() { closed = true }
    }
    @Test fun automaticLimitIsExactlySixtySecondsAndReleasesMicrophone() {
        val source = Source()
        val capture = LiveAudio { source }
        val audio = capture.record()
        assertEquals(48000, audio.sampleRate)
        assertEquals(48000 * 60, audio.samples.size)
        assertEquals(123.toShort(), audio.samples.last())
        assertTrue(source.started && source.stopped && source.closed)
        assertThrows(IllegalStateException::class.java) { capture.record() }
    }
    @Test fun manualStopKeepsOnlyCapturedSamplesAndNeverPadsSilence() {
        lateinit var capture: LiveAudio
        val source = object : Source() {
            override fun read(buffer: ShortArray, count: Int): Int {
                val result = super.read(buffer, count)
                capture.stop()
                return result
            }
        }
        capture = LiveAudio { source }
        assertEquals(4800, capture.record().samples.size)
        assertTrue(source.stopped && source.closed)
    }
    @Test fun cancellationBeforeOpeningDoesNotRequestAnyHardware() {
        var opened = false
        val capture = LiveAudio { opened = true; Source() }
        capture.cancel()
        assertThrows(CancellationException::class.java) { capture.record() }
        assertFalse(opened)
    }
    @Test fun cancelUnblocksReadAndDiscardsAudioBeforeReleasing() {
        val entered = CountDownLatch(1)
        val stopped = CountDownLatch(1)
        val source = object : Source() {
            override fun read(buffer: ShortArray, count: Int): Int {
                entered.countDown()
                check(stopped.await(5, TimeUnit.SECONDS))
                return -3
            }
            override fun stop() { super.stop(); stopped.countDown() }
        }
        val capture = LiveAudio { source }
        val worker = Executors.newSingleThreadExecutor()
        try {
            val result = worker.submit<Boolean> {
                try { capture.record(); false } catch (_: CancellationException) { true }
            }
            assertTrue(entered.await(5, TimeUnit.SECONDS))
            capture.cancel()
            assertTrue(result.get(5, TimeUnit.SECONDS))
            assertTrue(source.closed)
        } finally { worker.shutdownNow() }
    }
    /** Plays what the test queues and then waits like a quiet room. */
    private class Room : Source() {
        val queue = java.util.concurrent.LinkedBlockingQueue<ShortArray>()
        private var block = ShortArray(0)
        private var at = 0
        override fun read(buffer: ShortArray, count: Int): Int {
            while (at == block.size) { if (stopped) return -3; block = queue.poll(20, TimeUnit.MILLISECONDS) ?: continue; at = 0 }
            val size = minOf(count, block.size - at)
            block.copyInto(buffer, 0, at, at + size)
            at += size
            return size
        }
    }
    @Test fun continuousReceptionHandsOverEveryPictureAndKeepsListening() {
        val room = Room()
        val capture = LiveAudio(LiveAudio.SSTV_SECONDS) { room }
        val heard = java.util.concurrent.atomic.AtomicInteger()
        capture.monitor = { _, count -> heard.addAndGet(count) }
        val worker = Executors.newSingleThreadExecutor()
        try {
            val recorded = worker.submit { try { capture.record() } catch (_: IllegalArgumentException) { } }
            var sent = 0
            fun hear(audio: ShortArray) {
                room.queue.add(audio); sent += audio.size
                val limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(30)
                while (heard.get() < sent) { check(System.nanoTime() < limit); Thread.sleep(5) }
            }
            val pixels = IntArray(320 * 240) { 0xff808080.toInt() }
            val picture = Sstv.encode(pixels, 48000, SstvModes.ROBOT36)
            val over = ArrayList<SstvImage>()
            // The first one is heard from its 80th line on, without header, and the next begins as soon as it ends.
            hear(picture.copyOfRange(48000 * 13, picture.size))
            assertEquals(SstvModes.ROBOT36, capture.picture(null, over::add)?.mode)
            assertTrue(over.isEmpty())
            hear(picture)
            hear(picture + ShortArray(48000 * 3))
            repeat(4) { capture.picture(null, over::add) }
            assertEquals(3, over.size)
            assertTrue(over[0].decodedRows in 140..180)
            assertTrue(over.drop(1).all { it.complete })
            assertFalse(room.stopped)
            capture.stop()
            recorded.get(10, TimeUnit.SECONDS)
            assertTrue(room.closed)
        } finally { capture.cancel(); worker.shutdownNow() }
    }
    @Test fun aCaptureEndingDuringTheHandOverDoesNotReturnThatPictureAgain() {
        val room = Room()
        val capture = LiveAudio(LiveAudio.SSTV_SECONDS) { room }
        val heard = java.util.concurrent.atomic.AtomicInteger()
        capture.monitor = { _, count -> heard.addAndGet(count) }
        val worker = Executors.newSingleThreadExecutor()
        try {
            val recorded = worker.submit<PcmAudio> { capture.record() }
            val audio = Sstv.encode(IntArray(320 * 240) { 0xff808080.toInt() }, 48000, SstvModes.ROBOT36) + ShortArray(48000 * 3)
            room.queue.add(audio)
            val limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(30)
            while (heard.get() < audio.size) { check(System.nanoTime() < limit); Thread.sleep(5) }
            var over = 0
            capture.picture(null) {
                over++
                capture.stop()
                assertTrue(recorded.get(10, TimeUnit.SECONDS).samples.size < 48000 * 5)
            }
            assertEquals(1, over)
        } finally { capture.cancel(); worker.shutdownNow() }
    }
    @Test fun deviceErrorsAndStartFailureAreExplicitAndAlwaysClose() {
        for (result in listOf(0, -1, -3, -6)) {
            val source = object : Source() {
                override fun read(buffer: ShortArray, count: Int) = result
            }
            assertThrows(IOException::class.java) { LiveAudio { source }.record() }
            assertTrue(source.stopped && source.closed)
        }
        val source = object : Source() {
            override fun start() { throw SecurityException("Permission revoked") }
        }
        assertThrows(SecurityException::class.java) { LiveAudio { source }.record() }
        assertTrue(source.closed)
    }
}
