package org.bricohams.radiolink

import org.bricohams.ferrite.sat.CatPort
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import java.io.IOException

/**
 * [CatPort] over the Ferrite SLOT request. It never keys the transmitter: SLOT only programs frequencies.
 * [tone] (tenths of Hz, null: leave it alone) opens the satellite; the VFO gets its own tone back at the end.
 * Every write is read back and any difference fails closed (the pass session then releases and stops).
 */
internal class FerriteCatPort(private val session: FerriteSession, private val slot: Int = 0, private val tone: Int? = null) : CatPort {
    private var previousTone: Int? = null

    @Volatile var held = false
        private set

    override fun acquire(): Boolean {
        held = try { session.selectVfo(slot).also { previousTone = it.txTone }.let { it.active && it.channel == null } } catch (_: IOException) { false }
        return held
    }

    @Throws(IOException::class)
    override fun tune(rxHz: Long, txHz: Long) {
        if (!held || !session.ready) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
        try {
            session.tuneSlot(slot, rxHz, FerriteSession.MODES["FM"], txHz, tone)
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
        val restore = previousTone.takeIf { held && tone != null && it != tone }
        held = false
        previousTone = null
        if (restore != null) try {
            if (session.readSlot(slot).channel == null) session.setTxTone(slot, restore)
        } catch (_: IOException) { /* keyed or gone: the radio shows its tone */ }
    }
}
