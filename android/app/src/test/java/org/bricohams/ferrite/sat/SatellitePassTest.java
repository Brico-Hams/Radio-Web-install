package org.bricohams.ferrite.sat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class SatellitePassTest {
    static final String L1 = "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927";
    static final String L2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537";
    static final long DOWN = 145_800_000L, UP = 145_200_000L;

    private static PassPredictor predictor() {
        Tle tle = Tle.parse("ISS (ZARYA)", L1, L2);
        return new PassPredictor(new KeplerJ2Propagator(tle), new Observer(39.47, -0.38, 20));
    }

    private static PassPredictor.Pass firstPass(PassPredictor p) {
        long t0 = Tle.parse("ISS", L1, L2).epochMillis;
        return p.predict(t0, t0 + 86_400_000L, 10).get(0);
    }

    static final class FakeCat implements CatPort {
        final List<String> log = new ArrayList<>();
        final List<long[]> tunes = new ArrayList<>();
        boolean grant = true, failTune;
        @Override public boolean acquire() { log.add("acquire"); return grant; }
        @Override public void tune(long rx, long tx) throws IOException {
            if (failTune) throw new IOException("radio refused");
            log.add("tune"); tunes.add(new long[] {rx, tx});
        }
        @Override public void release() { log.add("release"); }
        int count(String what) { int n = 0; for (String s : log) if (s.equals(what)) n++; return n; }
    }

    @Test public void tleParsingValidatesChecksumAndEpoch() {
        Tle tle = Tle.parse("ISS", L1, L2);
        assertEquals(25544, tle.norad);
        assertEquals("2008-09-20T12:25:40.104Z", java.time.Instant.ofEpochMilli(tle.epochMillis).toString());
        assertThrows(IllegalArgumentException.class, () -> Tle.parse("ISS", L1.substring(0, 68) + "0", L2));
        assertThrows(IllegalArgumentException.class, () -> Tle.parse("ISS", L1, L2.substring(0, 60)));
    }

    @Test public void passGeometryIsConsistent() {
        PassPredictor p = predictor();
        long t0 = Tle.parse("ISS", L1, L2).epochMillis;
        List<PassPredictor.Pass> passes = p.predict(t0, t0 + 86_400_000L, 10);
        assertTrue("expected several passes in 24 h", passes.size() >= 3);
        for (PassPredictor.Pass s : passes) {
            assertTrue(s.aosMillis < s.tcaMillis && s.tcaMillis < s.losMillis);
            assertTrue(s.maxElevationDeg >= 10 && s.maxElevationDeg < 90);
            assertTrue("ISS pass shorter than 15 min", s.losMillis - s.aosMillis < 15 * 60_000L);
            assertEquals(10.0, p.elevationDeg(s.aosMillis), 0.3);
            assertEquals(10.0, p.elevationDeg(s.losMillis), 0.3);
            assertTrue(p.rangeRateKmS(s.aosMillis) < 0 && p.rangeRateKmS(s.losMillis) > 0);
            assertEquals(0.0, p.rangeRateKmS(s.tcaMillis), 0.35);
        }
    }

    @Test public void fixedTimeRegressionAgainstSgp4Reference() {
        PassPredictor.Pass s = firstPass(predictor());
        // Reference AOS/LOS (10 deg) from python-sgp4 for the same TLE/observer are recorded in the run report.
        assertEquals(java.time.Instant.parse("2008-09-20T18:17:02Z").toEpochMilli(), s.aosMillis, 8_000);
        assertEquals(java.time.Instant.parse("2008-09-20T18:21:57Z").toEpochMilli(), s.losMillis, 8_000);
    }

    @Test public void dopplerSignsAndMagnitude() {
        PassPredictor p = predictor();
        PassPredictor.Pass s = firstPass(p);
        long rxAos = p.rxHz(DOWN, s.aosMillis), rxLos = p.rxHz(DOWN, s.losMillis);
        assertTrue("approaching: RX above nominal", rxAos > DOWN + 2_000 && rxAos < DOWN + 4_000);
        assertTrue("receding: RX below nominal", rxLos < DOWN - 2_000 && rxLos > DOWN - 4_000);
        assertEquals(DOWN, p.rxHz(DOWN, s.tcaMillis), 400);
        assertTrue("uplink pre-compensation is opposite to downlink", p.txHz(UP, s.aosMillis) < UP && p.txHz(UP, s.losMillis) > UP);
    }

    @Test public void normalPassAcquiresBeforeAosTracksWithoutJumpsAndReleasesAtLos() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        PassSession session = new PassSession(p, pass, cat, DOWN, UP, new PassSession.Config());
        long acquiredAt = -1;
        for (long t = pass.aosMillis - 120_000; t <= pass.losMillis + 10_000; t += 250) {
            session.tick(t);
            if (acquiredAt < 0 && cat.count("acquire") > 0) acquiredAt = t;
        }
        assertEquals(PassSession.State.DONE, session.state());
        assertEquals(1, cat.count("acquire"));
        assertEquals(1, cat.count("release"));
        assertEquals("release is the last operation", "release", cat.log.get(cat.log.size() - 1));
        assertTrue("acquired within lead time before AOS", acquiredAt >= pass.aosMillis - 30_000 - 250 && acquiredAt <= pass.aosMillis);
        assertFalse(session.holdsCatPriority());
        long durationS = (pass.losMillis - pass.aosMillis) / 1000;
        assertTrue("write rate limited to <= 1 per 750 ms", cat.tunes.size() <= durationS * 1000 / 750 + 1);
        assertTrue("enough writes to follow the Doppler curve", cat.tunes.size() > durationS / 6);
        for (int i = 1; i < cat.tunes.size(); i++) {
            assertTrue("no jump above limit", Math.abs(cat.tunes.get(i)[0] - cat.tunes.get(i - 1)[0]) <= 2_000);
            assertTrue("downlink falls monotonically through the pass", cat.tunes.get(i)[0] <= cat.tunes.get(i - 1)[0]);
        }
        assertTrue(cat.tunes.get(0)[0] > DOWN && cat.tunes.get(cat.tunes.size() - 1)[0] < DOWN);
    }

    @Test public void linkLossMidPassStopsWritingAndReleases() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        PassSession session = new PassSession(p, pass, cat, DOWN, 0, new PassSession.Config());
        long mid = pass.tcaMillis;
        for (long t = pass.aosMillis; t < mid; t += 250) session.tick(t);
        int writesBefore = cat.tunes.size();
        assertTrue(writesBefore > 0);
        session.onLinkLost();
        for (long t = mid; t <= pass.losMillis + 5_000; t += 250) session.tick(t);
        assertEquals(PassSession.State.SAFE_LOST, session.state());
        assertEquals(writesBefore, cat.tunes.size());
        assertEquals(1, cat.count("release"));
        assertEquals(0L, cat.tunes.get(0)[1]); // RX-only transponder never programs split
    }

    @Test public void radioRefusalIsSafeAndReleases() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        cat.failTune = true;
        PassSession session = new PassSession(p, pass, cat, DOWN, UP, new PassSession.Config());
        for (long t = pass.aosMillis; t < pass.aosMillis + 5_000; t += 250) session.tick(t);
        assertEquals(PassSession.State.SAFE_LOST, session.state());
        assertTrue(session.reason().contains("radio refused"));
        assertEquals(1, cat.count("release"));
        assertEquals(0, cat.tunes.size());
    }

    @Test public void manualOverrideReleasesAndNeverReacquires() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        PassSession session = new PassSession(p, pass, cat, DOWN, UP, new PassSession.Config());
        for (long t = pass.aosMillis; t < pass.aosMillis + 10_000; t += 250) session.tick(t);
        session.manualOverride();
        int writes = cat.tunes.size();
        for (long t = pass.aosMillis + 10_000; t <= pass.losMillis; t += 250) session.tick(t);
        assertEquals(PassSession.State.MANUAL, session.state());
        assertEquals(writes, cat.tunes.size());
        assertEquals(1, cat.count("acquire"));
        assertEquals(1, cat.count("release"));
    }

    @Test public void deniedPriorityNeverWrites() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        cat.grant = false;
        PassSession session = new PassSession(p, pass, cat, DOWN, UP, new PassSession.Config());
        for (long t = pass.aosMillis - 60_000; t <= pass.losMillis; t += 250) session.tick(t);
        assertEquals(PassSession.State.ACQUIRE_DENIED, session.state());
        assertEquals(0, cat.tunes.size());
        assertEquals(0, cat.count("release"));
    }

    @Test public void implausibleFrequencyJumpFailsClosed() {
        long aos = 1_000_000, los = aos + 600_000;
        PassPredictor.Pass pass = new PassPredictor.Pass(aos, aos + 300_000, los, 30);
        DopplerSource jumpy = new DopplerSource() {
            @Override public long rxHz(long downHz, long t) { return t < aos + 5_000 ? downHz : downHz + 50_000; }
            @Override public long txHz(long upHz, long t) { return upHz; }
        };
        FakeCat cat = new FakeCat();
        PassSession session = new PassSession(jumpy, pass, cat, DOWN, 0, new PassSession.Config());
        for (long t = aos; t < aos + 20_000; t += 250) session.tick(t);
        assertEquals(PassSession.State.SAFE_LOST, session.state());
        assertTrue(session.reason().contains("jump"));
        assertEquals(1, cat.count("release"));
        assertEquals(DOWN, cat.tunes.get(cat.tunes.size() - 1)[0]);
    }

    @Test public void lateStartAfterLosDoesNotTouchTheRadio() {
        PassPredictor p = predictor();
        PassPredictor.Pass pass = firstPass(p);
        FakeCat cat = new FakeCat();
        PassSession session = new PassSession(p, pass, cat, DOWN, UP, new PassSession.Config());
        session.tick(pass.losMillis + 1);
        assertEquals(PassSession.State.DONE, session.state());
        assertTrue(cat.log.isEmpty());
    }
}
