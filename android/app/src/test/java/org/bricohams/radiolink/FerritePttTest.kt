package org.bricohams.radiolink

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class FerritePttTest {
    /** Answers HELLO and remote PTT as Ferrite 0.9.x does; [ended] is why its own transmission stopped. */
    private class Radio : FerriteTransport {
        lateinit var session: FerriteSession
        val asked = ArrayList<List<Int>>()
        var refuse: String? = null
        @Volatile var ended: String? = null
        @Volatile var keyed = false
        override fun send(wire: ByteArray) {
            val start = if (wire[0].toInt() == 0) 1 else 0
            val p = FerriteProtocol.decodeFrame(wire.copyOfRange(start, wire.size - 1))
            val answer = if (p.type == FerriteProtocol.HELLO) byteArrayOf(0, 1, 0, 1, 1, 'v'.code.toByte()) else {
                val body = p.payload.map { it.toInt() and 255 }
                synchronized(asked) { asked.add(listOf(p.type) + body) }
                when (body[1]) {
                    1 -> refuse?.let { byteArrayOf(6) + it.toByteArray() } ?: byteArrayOf(0, 0).also { keyed = true }
                    2 -> ended?.let { keyed = false; byteArrayOf(6) + it.toByteArray() } ?: byteArrayOf(0)
                    else -> byteArrayOf(0).also { keyed = false }
                }
            }
            session.onBytes(FerriteProtocol.frame(p.type or 0x80, p.seq, answer))
        }
        override fun close() {}
    }
    private fun radio() = Radio().also { it.session = FerriteSession(it, 500); it.session.negotiate() }

    @Test fun keysTheActiveSlotKeepsItAliveAndLetsGo() {
        val radio = radio()
        val ptt = FerritePtt(radio.session, 20)
        ptt.key()
        assertTrue(radio.keyed)
        Thread.sleep(200)
        ptt.check()
        ptt.release()
        assertFalse(radio.keyed)
        val asked = synchronized(radio.asked) { radio.asked.toList() }
        assertEquals(listOf(0x30, 0x80, 1, 0xff), asked.first())
        assertTrue(asked.count { it == listOf(0x30, 0x80, 2) } >= 2)
        assertEquals(listOf(0x30, 0x80, 0), asked.last())
    }

    @Test fun aRefusalOrACutOnTheRadioReachesTheOperator() {
        val refused = radio().apply { refuse = "busy channel" }
        val error = assertThrows(FerriteStatusException::class.java) { FerritePtt(refused.session).key() }
        assertEquals("busy channel", error.detail)
        assertEquals(listOf(0x30, 0x80, 0), refused.asked.last())
        val cut = radio()
        val ptt = FerritePtt(cut.session, 20)
        ptt.key()
        cut.ended = "ended: transmit timeout"
        Thread.sleep(200)
        assertThrows(IOException::class.java) { ptt.check() }
        ptt.release()
        assertFalse(cut.keyed)
    }
}
