package org.bricohams.radiolink

import org.bricohams.radio.RemoteKey
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * PTT of the radio's active slot over Ferrite Link. The radio makes every check a PTT press meets (band plan, busy, receive only),
 * never transmits on an emergency frequency this way and lets go by itself after 2 s without a keepalive, so a lost
 * Bluetooth link, a dead app or a flat phone always end the transmission.
 */
internal class FerritePtt(private val session: FerriteSession, private val keepAliveMs: Long = 500) : RemoteKey {
    private val timer = Executors.newSingleThreadScheduledExecutor()
    private var alive: ScheduledFuture<*>? = null
    @Volatile private var failure: IOException? = null

    override fun key() {
        session.requireReady()
        try {
            session.request(FerriteProtocol.KEY, byteArrayOf(PTT, ON, ACTIVE), ANSWER_MS)
        } catch (error: IOException) {
            // The answer may be what got lost, with the radio already transmitting.
            release()
            throw error
        }
        alive = timer.scheduleWithFixedDelay({
            try {
                if (failure == null) session.request(FerriteProtocol.KEY, byteArrayOf(PTT, ALIVE), ANSWER_MS)
            } catch (error: IOException) { failure = error }
        }, keepAliveMs, keepAliveMs, TimeUnit.MILLISECONDS)
    }

    override fun check() { failure?.let { throw it } }

    override fun release() {
        alive?.cancel(false)
        timer.shutdown()
        for (attempt in 1..3) {
            try { session.request(FerriteProtocol.KEY, byteArrayOf(PTT, OFF), ANSWER_MS); return } catch (_: IOException) {
                if (session.closed) return
            }
        }
    }

    private companion object {
        const val PTT = 0x80.toByte()
        const val OFF: Byte = 0
        const val ON: Byte = 1
        const val ALIVE: Byte = 2
        const val ACTIVE = 0xff.toByte()
        const val ANSWER_MS = 1_500L
    }
}
