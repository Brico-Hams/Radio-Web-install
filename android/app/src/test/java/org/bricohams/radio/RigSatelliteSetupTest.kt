package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

/** Mode and uplink tone of a satellite session: set at the start, restored at the end, listed when the radio cannot take them. */
class RigSatelliteSetupTest {
    private val fm = RigMode.FM to RigMode.FM
    private var ptt = false
    private fun tracker(rig: Rig, modes: Pair<RigMode, RigMode>?, tone: Int?, down: Long = 436_795_000, up: Long? = 145_850_000) =
        RigTracker(rig, down, up, { 0.0 }, { SatelliteLook(it, 0.0, 30.0, 1000.0) }, 100, { 0L }, { ptt }, modes, tone)

    /** An IC-705 as CI-V sees it; tone and tone type belong to each VFO and are only reachable on the selected one. */
    private class Ic705(private val refuseTone: Boolean = false) {
        class Side(var hz: Long, var mode: List<Int>, var tone: List<Int> = listOf(0, 0x08, 0x85), var type: Int = 0)
        val a = Side(7_100_000, listOf(0x00, 0x01, 0x02))
        val b = Side(145_500_000, listOf(0x05, 0x00, 0x03), type = 2)
        var sides = listOf(a, b)
        var split = false
        val radio = ScriptedRadio { request ->
            val body = request.copyOfRange(4, request.size - 1).map { it.toInt() and 255 }
            request + IcomCiv.frame(0xE0, answer(body).let { r -> ByteArray(r.size) { r[it].toByte() } }, 0xA4)
        }
        private val ok = listOf(0xFB)
        private fun answer(body: List<Int>): List<Int> = when (body[0]) {
            0x07 -> { sides = sides.reversed(); ok }
            0x0F -> { split = body[1] == 1; ok }
            0x1C -> body + 0
            0x25 -> if (body.size > 2) { sides[body[1]].hz = IcomCiv.decodeFrequency(ByteArray(5) { body[it + 2].toByte() }, 0); ok }
                else body + IcomCiv.encodeFrequency(sides[body[1]].hz).map { it.toInt() and 255 }
            0x26 -> if (body.size == 3) { sides[body[1]].mode = listOf(body[2], 0, 1); ok }
                else if (body.size > 3) { sides[body[1]].mode = body.drop(2); ok } else body + sides[body[1]].mode
            0x1B -> if (refuseTone) listOf(0xFA) else if (body.size > 2) { sides[0].tone = body.drop(2); ok } else body + sides[0].tone
            0x16 -> if (body.size > 2) { sides[0].type = body[2]; ok } else body + sides[0].type
            else -> listOf(0xFA)
        }
    }

    @Test fun ic705SetsModesAndToneAndRestoresThem() {
        val state = Ic705()
        val tracker = tracker(IcomCivRig(state.radio), fm, 670)
        tracker.start()
        assertTrue(state.split)
        assertEquals(listOf(0x05, 0, 1), state.a.mode)
        assertEquals(listOf(0x05, 0x00, 0x03), state.b.mode)
        assertEquals(listOf(0x00, 0x06, 0x70), state.b.tone)
        assertEquals(1, state.b.type)
        assertEquals(listOf(0, 0x08, 0x85), state.a.tone)
        assertSame(state.a, state.sides[0])
        assertTrue(tracker.setByHand.isEmpty())
        assertTrue(tracker.stop())
        assertFalse(state.split)
        assertEquals(listOf(0x00, 0x01, 0x02), state.a.mode)
        assertEquals(listOf(0, 0x08, 0x85), state.b.tone)
        assertEquals(2, state.b.type)
        assertSame(state.a, state.sides[0])
    }

    @Test fun ic705KeepsTheVfosInPlaceWhenTheToneIsRefused() {
        val state = Ic705(refuseTone = true)
        val tracker = tracker(IcomCivRig(state.radio), fm, 670)
        tracker.start()
        assertSame(state.a, state.sides[0])
        assertEquals(listOf(RigTracker.ByHand(Vfo.B, null, 670)), tracker.setByHand)
    }

    @Test fun ftx1SetsModesAndToneAndRestoresThem() {
        val values = mutableMapOf("FA" to "014250000", "FB" to "007100000", "ST" to "0", "MD0" to "2", "MD1" to "E", "CT1" to "3", "CN10" to "012", "TX" to "0")
        val before = values.toMap()
        val rig = Ftx1Rig(ScriptedRadio { request ->
            val text = String(request, Charsets.US_ASCII).dropLast(1)
            val key = values.keys.first { text.startsWith(it) }
            if (text == key) ascii(key + values[key] + ";") else { values[key] = text.removePrefix(key); ByteArray(0) }
        })
        val tracker = tracker(rig, fm, 1413)
        tracker.start()
        assertEquals("4", values["MD0"])
        assertEquals("4", values["MD1"])
        assertEquals("1", values["CT1"])
        assertEquals("022", values["CN10"])
        assertTrue(tracker.stop())
        assertEquals(before - "FA" - "FB", values - "FA" - "FB")
    }

    @Test fun ft8x7SetsBothModesRestoresThemAndAsksForTheToneByHand() {
        val vfos = arrayOf(bytes(0, 0x71, 0, 0, 0x04), bytes(0x14, 0x55, 0, 0, 0x08))
        var active = 0
        val rig = YaesuFiveByteRig(ScriptedRadio { request ->
            when (request[4].toInt() and 255) {
                0x01 -> { request.copyInto(vfos[active], 0, 0, 4); ByteArray(0) }
                0x03 -> vfos[active].copyOf()
                0x07 -> { vfos[active][4] = request[0]; ByteArray(0) }
                0x81 -> { active = 1 - active; ByteArray(0) }
                else -> ByteArray(0)
            }
        }, RigModel.FT857)
        val tracker = tracker(rig, RigMode.USB to RigMode.LSB, 670)
        tracker.start()
        assertEquals(listOf(0x01, 0x00), vfos.map { it[4].toInt() })
        assertEquals(listOf(RigTracker.ByHand(Vfo.B, null, 670)), tracker.setByHand)
        assertTrue(tracker.stop())
        assertEquals(listOf(0x04, 0x08), vfos.map { it[4].toInt() })
        assertEquals(0, active)
    }

    @Test fun th75SetsTheReceiveBandAndListsWhatItCannotDo() {
        val state = mutableMapOf("FQ 0" to "0145000000", "FQ 1" to "0118000000", "MD 0" to "0", "MD 1" to "2", "VM 0" to "0", "VM 1" to "0")
        var band = 1
        val rig = Th75Rig(ScriptedRadio { request ->
            val text = String(request, Charsets.US_ASCII).trim()
            when {
                text == "BC" -> ascii("BC $band\r")
                text.startsWith("BC") -> { band = text.last() - '0'; ByteArray(0) }
                ',' in text -> { state[text.substringBefore(',')] = text.substringAfter(','); ByteArray(0) }
                else -> ascii(text + "," + state[text] + "\r")
            }
        })
        val tracker = tracker(rig, RigMode.USB to RigMode.LSB, 670)
        tracker.start()
        assertEquals("4", state["MD 1"])
        assertEquals("0", state["MD 0"])
        assertEquals(listOf(RigTracker.ByHand(Vfo.A, RigMode.LSB, null), RigTracker.ByHand(Vfo.A, null, 670)), tracker.setByHand)
        assertTrue(tracker.stop())
        assertEquals("2", state["MD 1"])
    }

    @Test fun nothingIsChangedOrRestoredWhileTransmitting() {
        val state = Ic705()
        val tracker = tracker(IcomCivRig(state.radio), fm, 670)
        ptt = true
        assertTrue(tracker.start().heldForTx)
        assertEquals(listOf(0x00, 0x01, 0x02), state.a.mode)
        ptt = false
        tracker.start()
        ptt = true
        assertFalse(tracker.stop())
        assertEquals(1, state.b.type)
        ptt = false
        assertTrue(tracker.stop())
        assertEquals(2, state.b.type)
    }

    @Test fun oneFailedRestoreDoesNotSkipTheOthers() {
        val state = Ic705()
        val rig = object : Rig by IcomCivRig(state.radio) {
            override fun setSplit(on: Boolean) { if (!on) throw IOException("lost") }
        }
        val tracker = tracker(rig, fm, 670)
        tracker.start()
        assertThrows(IOException::class.java) { tracker.stop() }
        assertEquals(listOf(0x00, 0x01, 0x02), state.a.mode)
        assertEquals(2, state.b.type)
    }

    @Test fun withoutAnUplinkOnlyTheReceiverIsTouched() {
        val state = Ic705()
        tracker(IcomCivRig(state.radio), fm, 670, up = null).start()
        assertEquals(0x05, state.a.mode[0])
        assertEquals(listOf(listOf(0, 0x08, 0x85)), listOf(state.b.tone))
        assertFalse(state.split)
    }

    private val linear = Transmitter(1, "Linear", 435_610_000, "USB", 145_995_000, true, 435_670_000)

    @Test fun retuneSendsTheNewFrequenciesOnTheNextStep() {
        val state = Ic705()
        val tracker = tracker(IcomCivRig(state.radio), null, null, linear.downlinkHz, linear.uplinkHz)
        tracker.start()
        val (down, up) = linear.tune(linear.downlinkHz, linear.uplinkHz, 5000)
        tracker.retune(down, up)
        ptt = true
        tracker.step()
        assertEquals(435_610_000L, state.a.hz)
        ptt = false
        tracker.step()
        assertEquals(435_615_000L to 145_990_000L, state.a.hz to state.b.hz)
    }

    @Test fun passbandTuningStaysInsideAndMirrorsAnInvertingUplink() {
        assertEquals(435_670_000L to 145_935_000L, linear.tune(435_669_000, 145_936_000, 5000))
        assertEquals(435_610_000L to 145_995_000L, linear.tune(435_610_000, 145_995_000, -100))
        val straight = linear.copy(invert = false, uplinkHz = 145_935_000)
        assertEquals(435_611_000L to 145_936_000L, straight.tune(435_610_000, 145_935_000, 1000))
        // An offset the operator found by ear is kept.
        assertEquals(435_611_000L to 145_994_300L, linear.tune(435_610_000, 145_995_300, 1000))
        assertEquals(435_611_000L to null, linear.tune(435_610_000, null, 1000))
    }

    @Test fun modesFollowTheTransponder() {
        assertEquals(RigMode.USB to RigMode.LSB, linear.rigModes())
        assertEquals(RigMode.USB to RigMode.LSB, linear.copy(mode = "?").rigModes())
        assertEquals(RigMode.LSB to RigMode.USB, linear.copy(mode = "LSB").rigModes())
        assertEquals(RigMode.USB to RigMode.USB, linear.copy(mode = "SSB", invert = false).rigModes())
        assertEquals(RigMode.CW to RigMode.CW, Transmitter(1, "", 1, "CW").rigModes())
        assertEquals(RigMode.FM to RigMode.FM, Transmitter(1, "", 1, "AFSK").rigModes())
        assertNull(Transmitter(1, "", 1, "BPSK").rigModes())
    }
}
