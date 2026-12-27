package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.IOException
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class ArdfToolsTest {
    private val app get() = RuntimeEnvironment.getApplication()

    @Test fun foxesTakeTurnsFromTheSync() {
        val timer = FoxTimer(5, 60, 1_000_000)
        fun fox(ms: Long) = timer.at(1_000_000 + ms).let { it.fox to it.remainingMs }
        assertEquals(1 to 60_000L, fox(0))
        assertEquals(1 to 1L, fox(59_999))
        assertEquals(2 to 60_000L, fox(60_000))
        assertEquals(5 to 30_000L, fox(270_000))
        assertEquals(1 to 60_000L, fox(300_000))
        assertEquals("a clock corrected backwards", 5 to 1_000L, fox(-1_000))
        assertEquals(1, timer.next(5))
        assertEquals(10_000L, timer.warnMs)
        assertEquals(4_000L, FoxTimer(1, 12, 0).warnMs)
        for ((count, seconds) in listOf(0 to 60, 11 to 60, 5 to 4, 5 to 1000)) {
            assertThrows(LocalizedArgumentException::class.java) { FoxTimer(count, seconds, 0) }
        }
    }

    @Test fun timerSurvivesReopeningButNotAnotherDay() {
        val store = FoxTimerStore(app)
        assertNull(store.load(5_000))
        val timer = FoxTimer(3, 45, 1_800_000_000_000)
        store.save(timer)
        assertEquals(timer, FoxTimerStore(app).load(timer.syncMs + 3_600_000))
        assertNull(store.load(timer.syncMs + 13 * 3_600_000))
        store.stop()
        assertNull(store.load(timer.syncMs))
        assertEquals(3 to 45, store.foxes to store.seconds)
    }

    @Test fun historyKeepsOneMinuteWithPeakMinimumTrendAndBars() {
        val history = SignalHistory()
        assertNull(history.trend())
        assertNull(history.peak)
        history.add(0, 255)
        for (t in 1L..60) history.add(t * 1000, (t * 2).toInt())
        assertEquals("the reading older than a minute is gone", 120, history.peak)
        assertEquals(2, history.minimum)
        assertEquals(120, history.last)
        assertEquals(SignalTrend.UP, history.trend())
        assertEquals(31, history.bars().length)
        for (t in 61L..70) history.add(t * 1000, 100)
        assertEquals(SignalTrend.STEADY, history.trend())
        for (t in 71L..73) history.add(t * 1000, 40)
        assertEquals(SignalTrend.DOWN, history.trend())
        history.clear()
        assertNull(history.last)
    }

    @Test fun onlyRigsWithASourcedScaleGetSUnits() {
        assertEquals("S9", SignalLevel.of(RigModel.IC705, 120)!!.text)
        assertEquals("S0", SignalLevel.of(RigModel.IC705, 0)!!.text)
        assertEquals("S9+60 dB", SignalLevel.of(RigModel.IC705, 241)!!.text)
        assertEquals(Pair(9.0, StrengthUnit.S_UNITS), SignalLevel.of(RigModel.FTX1, 128)!!.strength(144.5))
        val over = SignalLevel.of(RigModel.FTX1, 202)!!
        assertEquals("S9+20 dB", over.text)
        assertEquals(Pair(-73.0, StrengthUnit.DBM), over.strength(144.5))
        assertEquals(Pair(-53.0, StrengthUnit.DBM), over.strength(3.5))
        assertEquals(Pair(5.0, StrengthUnit.S_UNITS), SignalLevel.of(RigModel.FT817, 5 * SignalLevel.NIBBLE)!!.strength(144.5))
        assertNull("10 dB steps are not written down as dBm", SignalLevel.of(RigModel.FT817, 12 * SignalLevel.NIBBLE)!!.strength(144.5))
        for (model in listOf(RigModel.QDX, RigModel.TRUSDX, RigModel.THD75)) assertNull(SignalLevel.of(model, 100))
        for (model in RigModel.values()) assertEquals(model.name, openRig(model, ScriptedRadio()).supportsMeter, model.hasSMeter)
    }

    @Test fun aLostAnswerIsForgivenButThreeInARowEndTheReading() {
        val answers = ArrayDeque(listOf<Int?>(10, null, null, 20, null, null, null, 30))
        val levels = ArrayList<Int>()
        assertThrows(IOException::class.java) {
            pollLevels({ answers.removeFirst() ?: throw IOException("timeout") }, { true }, {}) { levels.add(it) }
        }
        assertEquals(listOf(10, 20), levels)
        assertEquals(1, answers.size)
    }

    @Test fun aRouteOfAnImportedHuntStaysInsideTheAppFolder() {
        val track = HuntTrack(app, "../../shared_prefs/profile")
        track.startSegment()
        track.add(TrackPoint(40.0, -3.0, Instant.ofEpochMilli(5)))
        assertEquals(1, app.filesDir.resolve("ardf-tracks").listFiles()!!.size)
        assertEquals(listOf(listOf(TrackPoint(40.0, -3.0, Instant.ofEpochMilli(5)))), track.segments())
        track.delete()
        assertTrue(track.segments().isEmpty())
    }
}
