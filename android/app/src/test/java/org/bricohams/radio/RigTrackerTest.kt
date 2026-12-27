package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.abs

class RigTrackerTest {
    private class FakeRig(
        override val model: RigModel = RigModel.FT857,
        override val supportsVfoB: Boolean = true,
        override val silentVfoB: Boolean = false,
        override val supportsSplit: Boolean = true
    ) : Rig {
        override val supportsMemories = false
        override val supportsMemoryWrite = false
        override fun writeMemory(memory: RigMemory) = unsupported("memory write")
        val calls = ArrayList<String>()
        override fun identify() = "fake"
        override fun status() = RigStatus(0, null)
        override fun frequency(vfo: Vfo) = 0L
        override fun setFrequency(vfo: Vfo, hz: Long) { calls.add("${vfo.name}:$hz") }
        override fun setMode(mode: RigMode) = Unit
        override fun ptt(on: Boolean) = Unit
        override fun setSplit(on: Boolean) { calls.add("split:$on") }
        val txCalls = ArrayList<Vfo>()
        override fun selectTxVfo(vfo: Vfo) { txCalls.add(vfo) }
        override fun checkTunable(vfo: Vfo, hz: Long) {
            checkRange(model, hz)
            if (model == RigModel.THD75 && vfo == Vfo.A) requireUi(Th75Rig.BAND_A_RANGES.any { hz in it }) { UiText(R.string.err_rig_range, mhzText(hz)) }
        }
        override fun memories(channels: IntRange, keepGoing: () -> Boolean) = emptyList<RigMemory>()
    }
    private var now = 0L
    private var rate = 0.0
    private var elevation = 30.0
    private fun tracker(rig: Rig, uplink: Long? = 435_200_000, step: Long = 100) = RigTracker(
        rig, 145_800_000, uplink, { rate }, { SatelliteLook(it, 0.0, elevation, 1000.0) }, step, { now })

    @Test fun dopplerMath() {
        assertTrue(abs(Doppler.downlink(145_800_000, 7.0) - 145_796_596L) <= 1)
        assertTrue(Doppler.downlink(145_800_000, -7.0) > 145_800_000)
        assertTrue(Doppler.uplink(435_200_000, 7.0) > 435_200_000)
        assertEquals(145_800_000L, Doppler.downlink(145_800_000, 0.0))
        val sent = Doppler.uplink(435_200_000, 7.0)
        assertTrue(abs(sent * (1 - 7.0 / Doppler.C_KM_S) - 435_200_000) < 1.0)
    }
    @Test fun stepsAreSentOnlyBeyondTheThreshold() {
        val rig = FakeRig(silentVfoB = true)
        val tracker = tracker(rig, uplink = null)
        assertTrue(tracker.step().sentDownlink)
        rate = 0.1
        assertFalse(tracker.step().sentDownlink)
        rate = 0.3
        val step = tracker.step()
        assertTrue(step.sentDownlink && !step.sentUplink && step.uplinkHz == null)
        assertEquals(listOf("A:145800000", "A:${step.downlinkHz}"), rig.calls)
    }
    @Test fun splitFollowsStartAndStop() {
        val rig = FakeRig()
        val tracker = tracker(rig)
        tracker.start()
        assertEquals(listOf("split:true", "A:145800000", "B:435200000"), rig.calls)
        tracker.stop()
        assertEquals("split:false", rig.calls.last())
        val plain = FakeRig(supportsSplit = false)
        tracker(plain).apply { start(); stop() }
        assertTrue(plain.calls.none { it.startsWith("split") })
        val receiveOnly = FakeRig()
        tracker(receiveOnly, uplink = null).apply { start(); stop() }
        assertTrue(receiveOnly.calls.none { it.startsWith("split") })
    }
    @Test fun aStartDuringATransmissionWaitsAndThenEnablesSplit() {
        val rig = FakeRig()
        var ptt = true
        val tracker = RigTracker(rig, 145_800_000, 435_200_000, { rate }, { SatelliteLook(it, 0.0, 30.0, 1000.0) }, 100, { now }, { ptt })
        assertTrue(tracker.start().heldForTx)
        assertTrue(rig.calls.isEmpty() && !tracker.started)
        ptt = false
        tracker.start()
        assertTrue(tracker.started)
        assertEquals("split:true", rig.calls.first())
    }
    @Test fun toggleRigsSendTheUplinkAtMostEveryFiveSeconds() {
        val rig = FakeRig()
        val tracker = tracker(rig)
        tracker.start()
        rate = 1.0
        now = 1000
        val early = tracker.step()
        assertTrue(early.sentDownlink && !early.sentUplink)
        now = 5000
        assertTrue(tracker.step().sentUplink)
        assertEquals(2, rig.calls.count { it.startsWith("B:") })
    }
    @Test fun silentRigsSendTheUplinkImmediately() {
        val rig = FakeRig(model = RigModel.IC705, silentVfoB = true)
        val tracker = tracker(rig)
        tracker.start()
        rate = 1.0
        now = 1000
        assertTrue(tracker.step().sentUplink)
        val noVfoB = FakeRig(supportsVfoB = false)
        assertFalse(tracker(noVfoB).step().sentUplink)
    }
    @Test fun th75TracksTheDownlinkOnBandBAndTheUplinkOnBandA() {
        val rig = FakeRig(model = RigModel.THD75, silentVfoB = true, supportsSplit = false)
        val tracker = RigTracker(rig, 436_795_000, 145_850_000, { rate }, { SatelliteLook(it, 0.0, elevation, 1000.0) }, 100, { now })
        rate = 0.0
        tracker.start()
        assertEquals(listOf(Vfo.A), rig.txCalls)
        assertEquals(listOf("B:436795000", "A:145850000"), rig.calls)
        rate = 1.0
        val step = tracker.step()
        assertTrue(step.sentDownlink && step.sentUplink)
        assertEquals("B:${step.downlinkHz}", rig.calls[2])
        assertEquals("A:${step.uplinkHz}", rig.calls[3])
        assertEquals(Doppler.uplink(145_850_000, 1.0), step.uplinkHz)
        assertTrue(rig.calls.none { it.startsWith("split") })
    }
    @Test fun th75UplinkOutsideBandAFailsBeforeAnythingIsWritten() {
        val rig = FakeRig(model = RigModel.THD75, silentVfoB = true, supportsSplit = false)
        val tracker = RigTracker(rig, 436_795_000, 131_725_000, { rate }, { SatelliteLook(it, 0.0, elevation, 1000.0) }, 100, { now })
        val error = assertThrows(LocalizedArgumentException::class.java) { tracker.start() }
        assertEquals(R.string.err_rig_range, error.text.id)
        assertTrue(rig.calls.isEmpty())
    }
    @Test fun toggleRigsNeverWriteVfoBWhileOurPttIsOn() {
        val rig = FakeRig()
        var ptt = false
        val tracker = RigTracker(rig, 436_888_000, 145_925_000, { rate }, { SatelliteLook(it, 0.0, 30.0, 1000.0) }, 100, { now }, { ptt })
        tracker.start()
        val before = rig.calls.size
        ptt = true
        rate = 3.0
        now = 10_000
        val held = tracker.step()
        assertTrue(held.heldForTx && !held.sentDownlink && !held.sentUplink)
        assertEquals(before, rig.calls.size)
        assertFalse(tracker.stop())
        assertEquals("split:true", rig.calls.filter { it.startsWith("split") }.last())
        ptt = false
        now = 20_000
        val resumed = tracker.step()
        assertTrue(!resumed.heldForTx && resumed.sentDownlink && resumed.sentUplink)
        assertTrue(tracker.stop())
        assertEquals("split:false", rig.calls.last())
    }
    @Test fun aRadioReportingTxHoldsEveryWriteAndUnknownStateFallsBackToOurPtt() {
        var tx = true
        val rig = object : Rig by FakeRig(model = RigModel.IC705, silentVfoB = true) {
            val written = ArrayList<String>()
            override fun setFrequency(vfo: Vfo, hz: Long) { written.add("${vfo.name}:$hz") }
            override fun setSplit(on: Boolean) { written.add("split:$on") }
            override val supportsTxStatus = true
            override fun isTransmitting() = tx
        }
        val tracker = tracker(rig)
        assertTrue(tracker.step().heldForTx)
        assertTrue(rig.written.isEmpty())
        tx = false
        assertTrue(tracker.step().sentUplink)
        val unknown = FakeRig(silentVfoB = true)
        assertFalse(tracker(unknown).step().heldForTx)
    }
    @Test fun aRadioThatStopsAnsweringEndsTheSessionInsteadOfLookingLikeATransmission() {
        var answers = true
        val rig = object : Rig by FakeRig(model = RigModel.IC705, silentVfoB = true) {
            override val supportsTxStatus = true
            override fun isTransmitting(): Boolean = if (answers) false else throw java.io.IOException("timeout")
        }
        val tracker = tracker(rig)
        tracker.start()
        answers = false
        repeat(RigTracker.SILENT_TRIES - 1) { assertFalse(tracker.stop()) }
        assertThrows(java.io.IOException::class.java) { tracker.stop() }
    }
    @Test fun satelliteExampleUplinkAndDownlinkAtSevenKmPerSecond() {
        for ((rr, downExpected, upExpected) in listOf(
            Triple(7.0, 436_888_000.0 * (1 - 7.0 / Doppler.C_KM_S), 145_925_000.0 / (1 - 7.0 / Doppler.C_KM_S)),
            Triple(-7.0, 436_888_000.0 * (1 + 7.0 / Doppler.C_KM_S), 145_925_000.0 / (1 + 7.0 / Doppler.C_KM_S)))) {
            val rig = FakeRig(model = RigModel.IC705, silentVfoB = true)
            rate = rr
            val tracker = RigTracker(rig, 436_888_000, 145_925_000, { rate }, { SatelliteLook(it, 0.0, 30.0, 1000.0) }, 100, { now })
            val step = tracker.start()
            assertTrue(abs(step.downlinkHz - downExpected) <= 1)
            assertTrue(abs(step.uplinkHz!! - upExpected) <= 1)
            assertEquals(listOf("split:true", "A:${step.downlinkHz}", "B:${step.uplinkHz}"), rig.calls)
            assertTrue((step.downlinkHz < 436_888_000) == (step.uplinkHz!! > 145_925_000))
            tracker.stop()
            assertEquals("split:false", rig.calls.last())
        }
    }
    @Test fun belowHorizonAndOutOfRangeAreRejected() {
        val rig = FakeRig()
        elevation = -1.0
        assertThrows(IllegalStateException::class.java) { tracker(rig).step() }
        assertTrue(rig.calls.isEmpty())
        elevation = 10.0
        assertThrows(IllegalArgumentException::class.java) { tracker(FakeRig(model = RigModel.TRUSDX)).step() }
    }

    private fun dual(down: Rig, up: Rig, modes: Pair<RigMode, RigMode>? = null, tone: Int? = null) = RigTracker(
        down, 145_800_000, 435_200_000, { rate }, { SatelliteLook(it, 0.0, elevation, 1000.0) }, 100, { now },
        modes = modes, uplinkTone = tone, uplinkRig = up)
    /** Records modes and tones too, and fails the test if the tracker ever keys it. */
    private class SatRig(val fake: FakeRig, var fails: Boolean = false, var sending: Boolean = false) : Rig by fake {
        override val supportsTxStatus = true
        override fun isTransmitting() = if (fails) throw java.io.IOException("timeout") else sending
        override fun ptt(on: Boolean) = throw AssertionError("the tracker keyed the radio")
        override fun setFrequency(vfo: Vfo, hz: Long) { if (fails) throw java.io.IOException("gone") else fake.setFrequency(vfo, hz) }
        override fun swapMode(vfo: Vfo, mode: RigMode, undo: (() -> Unit) -> Unit) { fake.calls.add("$vfo=$mode"); undo { fake.calls.add("$vfo=back") } }
        override fun swapTone(vfo: Vfo, tone: Int, undo: (() -> Unit) -> Unit) { fake.calls.add("$vfo tone $tone"); undo { fake.calls.add("$vfo tone back") } }
    }

    @Test fun twoRadiosGetOneFrequencyEach() {
        val down = SatRig(FakeRig(model = RigModel.IC705))
        val up = SatRig(FakeRig(model = RigModel.FT818))
        val tracker = dual(down, up, RigMode.USB to RigMode.LSB, 670)
        tracker.start()
        rate = 1.0
        val step = tracker.step()
        assertTrue(step.sentDownlink && step.sentUplink)
        assertTrue(tracker.stop())
        assertEquals(listOf("A:145800000", "A=USB", "A:${step.downlinkHz}", "A=back"), down.fake.calls)
        assertEquals(listOf("split:false", "A:435200000", "A=LSB", "A tone 670", "A:${step.uplinkHz}", "A tone back", "A=back"), up.fake.calls)
        assertNull(tracker.failedUplink)
    }
    @Test fun theUplinkRadioIsCorrectedWithoutWaitingForAVfoToggle() {
        val up = SatRig(FakeRig(model = RigModel.FT818))
        val tracker = dual(SatRig(FakeRig()), up)
        tracker.start()
        now += 1000; rate = 1.0
        assertTrue(tracker.step().sentUplink)
    }
    @Test fun aTransmittingUplinkRadioIsLeftAloneWhileTheDownlinkFollows() {
        val down = SatRig(FakeRig(model = RigModel.IC705))
        val up = SatRig(FakeRig(model = RigModel.IC705))
        val tracker = dual(down, up)
        tracker.start()
        val before = up.fake.calls.toList()
        up.sending = true; rate = 1.0
        val held = tracker.step()
        assertTrue(held.sentDownlink && !held.sentUplink && held.heldForTx)
        assertEquals(before, up.fake.calls)
        up.sending = false
        assertTrue(tracker.step().sentUplink)
    }
    @Test fun theFailedRadioIsNamedAndTheOtherOneIsRestored() {
        for (uplinkFails in listOf(true, false)) {
            val down = SatRig(FakeRig(model = RigModel.IC705))
            val up = SatRig(FakeRig(model = RigModel.IC705))
            val tracker = dual(down, up, RigMode.FM to RigMode.FM)
            tracker.start()
            val (bad, good) = if (uplinkFails) up to down else down to up
            bad.fails = true
            rate = 1.0
            assertThrows(java.io.IOException::class.java) { repeat(RigTracker.SILENT_TRIES) { tracker.step() } }
            assertEquals(uplinkFails, tracker.failedUplink)
            var error: Exception? = null
            for (i in 1..RigTracker.SILENT_TRIES) try { if (tracker.stop()) break } catch (failure: java.io.IOException) { error = failure; break }
            assertEquals("A=back", good.fake.calls.last())
            assertNotNull("the radio left with another mode is reported", error)
        }
    }
    @Test fun theUplinkRadioIsRangeCheckedOnItsOwn() {
        val tracker = dual(SatRig(FakeRig()), SatRig(FakeRig(model = RigModel.TRUSDX)))
        assertThrows(IllegalArgumentException::class.java) { tracker.start() }
        assertEquals(true, tracker.failedUplink)
    }
}
