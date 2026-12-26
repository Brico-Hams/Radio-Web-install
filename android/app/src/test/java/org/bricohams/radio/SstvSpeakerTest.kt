package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class SstvSpeakerTest {
    private class Sink(private val stuck: Boolean = false, private val focus: Boolean = true) : AudioSink {
        val heard = ArrayList<Short>()
        var stopped = false; var closed = false; var abandoned = false
        override fun requestFocus() = focus
        override fun abandonFocus() { abandoned = true }
        override fun start() {}
        override fun write(samples: ShortArray, offset: Int, count: Int): Int {
            if (stuck) return 0
            val accepted = minOf(count, 1000)
            for (i in offset until offset + accepted) heard.add(samples[i])
            return accepted
        }
        override fun playedFrames() = heard.size.toLong()
        override fun stop() { stopped = true }
        override fun close() { closed = true }
    }
    private val audio = ShortArray(12_345) { it.toShort() }
    private var now = 0L
    private fun play(sink: Sink, keepGoing: () -> Boolean = { true }) =
        SstvSpeaker.play(audio, 48000, sink, { now }, { now += it }, keepGoing = keepGoing)

    @Test fun playsEverySampleOnceAndReleasesTheSpeaker() {
        val sink = Sink()
        assertTrue(play(sink))
        assertArrayEquals(audio, sink.heard.toShortArray())
        assertTrue(sink.stopped && sink.closed && sink.abandoned)
    }
    private class Key(private val refuse: Boolean = false, private val cutAfter: Int = Int.MAX_VALUE) : RemoteKey {
        val log = ArrayList<String>()
        var checks = 0
        override fun key() { log.add("key"); if (refuse) throw IOException("busy") }
        override fun check() { if (++checks > cutAfter) throw IOException("cut") }
        override fun release() { log.add("release") }
    }
    private fun keyed(sink: Sink, key: Key, samples: ShortArray = audio) =
        SstvSpeaker.play(samples, 48000, sink, { now }, { now += it }, key) { true }

    @Test fun theRadioIsAlwaysLetGo() {
        val good = Key()
        assertTrue(keyed(Sink(), good)); assertEquals(listOf("key", "release"), good.log)
        val refused = Key(refuse = true)
        val silent = Sink()
        assertThrows(IOException::class.java) { keyed(silent, refused) }
        assertEquals(listOf("key", "release"), refused.log); assertTrue(silent.heard.isEmpty() && silent.closed)
        val cut = Key(cutAfter = 2)
        assertThrows(IOException::class.java) { keyed(Sink(), cut) }
        assertEquals(listOf("key", "release"), cut.log)
        val dead = Key()
        assertThrows(IOException::class.java) { keyed(Sink(stuck = true), dead) }
        assertEquals(listOf("key", "release"), dead.log)
        val long = Key()
        assertThrows(IllegalArgumentException::class.java) { keyed(Sink(), long, ShortArray(48000 * 111)) }
        assertTrue(long.log.isEmpty())
    }
    @Test fun stopsWhenAskedAndNeverHangsOnADeadOutput() {
        val cut = Sink()
        var turns = 0
        assertFalse(play(cut) { turns++ < 4 })
        assertEquals(3000, cut.heard.size); assertTrue(cut.closed)
        val stuck = Sink(stuck = true)
        assertThrows(IOException::class.java) { play(stuck) }
        assertTrue(stuck.closed)
        val refused = Sink(focus = false)
        assertThrows(IllegalStateException::class.java) { play(refused) }
        assertTrue(refused.closed && refused.heard.isEmpty())
    }
}
