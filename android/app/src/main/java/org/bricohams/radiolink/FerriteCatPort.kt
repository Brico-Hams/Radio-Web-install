package org.bricohams.radiolink

import org.bricohams.ferrite.sat.CatPort
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import java.io.IOException

/**
 * [CatPort] over the Ferrite SLOT request. It never keys the transmitter: SLOT only programs frequencies.
 * [tone] (tenths of Hz, null: leave it alone) opens the satellite. At the end the radio goes back to where it was.
 * Every write is read back and any difference fails closed (the pass session then releases and stops).
 */
internal class FerriteCatPort(private val session: FerriteSession, private val slot: Int = 0, private val tone: Int? = null) : CatPort {
    private var previous: FerriteSlot? = null
    private var previousChannel: Int? = null
    private var lastRx = 0L
    /** Sent last, answered or not: the radio may have taken a tuning whose answer was lost. */
    private var sentRx = 0L

    @Volatile var held = false
        private set

    override fun acquire(): Boolean {
        lastRx = 0L
        sentRx = 0L
        held = try {
            previousChannel = session.readSlot(slot).channel
            session.selectVfo(slot).also { previous = it }.let { it.active && it.channel == null }
        } catch (_: IOException) { false }
        return held
    }

    @Throws(IOException::class)
    override fun tune(rxHz: Long, txHz: Long) {
        if (!held || !session.ready) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
        sentRx = rxHz / 10 * 10
        try {
            lastRx = session.tuneSlot(slot, rxHz, FerriteSession.MODES["FM"], txHz, tone).rxHz
        } catch (error: FerriteStatusException) {
            // Keyed: the radio changes nothing until PTT is released; the next Doppler step applies. Only the text tells this refusal apart.
            if (!error.detail.startsWith("transmitting")) throw error
        } catch (error: FerriteVerifyException) {
            held = false
            throw error
        }
    }

    /** There is no CAT-release request: releasing means we stop writing. Never throws, also with the link gone. */
    override fun release() {
        val back = previous.takeIf { held && sentRx > 0 }
        held = false
        previous = null
        if (back != null) try {
            val now = session.readSlot(slot)
            // Only our own tuning is undone: the operator may have moved the radio already.
            if (now.channel == null && (now.rxHz == lastRx || now.rxHz == sentRx)) {
                session.tuneSlot(slot, back.rxHz, back.mode, back.txHz, back.txTone, shift = !back.split)
                previousChannel?.let { session.tuneChannel(slot, it) }
            }
        } catch (_: IOException) { /* keyed or gone: the radio shows its frequency */ }
    }
}
