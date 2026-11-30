package org.bricohams.radiolink

import org.bricohams.ferrite.sat.CatPort
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import java.io.IOException

/**
 * [CatPort] over the Ferrite SLOT request. It never keys the transmitter: SLOT only programs frequencies.
 * Every write is read back and any difference fails closed (the pass session then releases and stops).
 * SLOT semantics are not yet confirmed on real firmware, so this is simulator-tested only.
 */
internal class FerriteCatPort(private val session: FerriteSession, private val slot: Int = 0) : CatPort {
    companion object {
        const val MASK_ACTIVATE = 1
        const val MASK_RX = 32
        const val MASK_TX = 64
        const val MASK_SPLIT = 128
        const val ANSWER_SIZE = 19

        fun slotPayload(slot: Int, mask: Int, rxHz: Long, txHz: Long, split: Boolean): ByteArray {
            require(slot in 0..2) { "slot" }
            require(rxHz in 0..42_949_672_950L && txHz in 0..42_949_672_950L) { "frequency" }
            val p = ByteArray(11)
            p[0] = slot.toByte()
            p[1] = mask.toByte()
            FerriteProtocol.putU32(p, 2, rxHz / 10)
            FerriteProtocol.putU32(p, 6, txHz / 10)
            p[10] = if (split) 1 else 0
            return p
        }
    }

    @Volatile var held = false
        private set

    override fun acquire(): Boolean {
        if (!session.ready) return false
        return try {
            val data = session.request(FerriteSession.SLOT, slotPayload(slot, MASK_ACTIVATE, 0, 0, false))
            held = data.size >= ANSWER_SIZE && (data[0].toInt() and 255) == slot && data[1].toInt() != 0
            held
        } catch (_: IOException) {
            false
        }
    }

    @Throws(IOException::class)
    override fun tune(rxHz: Long, txHz: Long) {
        if (!held || !session.ready) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
        val split = txHz > 0
        val mask = MASK_ACTIVATE or MASK_RX or (if (split) MASK_TX or MASK_SPLIT else 0)
        val data = session.request(FerriteSession.SLOT, slotPayload(slot, mask, rxHz, txHz, split))
        if (data.size < ANSWER_SIZE) throw FerriteVerifyException("short SLOT answer")
        val rx = FerriteProtocol.u32(data, 4) * 10
        val tx = FerriteProtocol.u32(data, 14) * 10
        val splitBack = (data[18].toInt() and 1) != 0
        val wantedRx = rxHz / 10 * 10
        val wantedTx = txHz / 10 * 10
        if ((data[0].toInt() and 255) != slot || rx != wantedRx || (split && (tx != wantedTx || !splitBack)) || (!split && splitBack)) {
            held = false
            throw FerriteVerifyException("SLOT read-back differs")
        }
    }

    /** There is no CAT-release request: releasing means we stop writing. Never throws, also with the link gone. */
    override fun release() {
        held = false
    }
}
