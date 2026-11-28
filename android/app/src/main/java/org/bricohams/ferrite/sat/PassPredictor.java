package org.bricohams.ferrite.sat;

import java.util.ArrayList;
import java.util.List;

/** Finds passes above a minimum elevation and computes Doppler-corrected frequencies. */
public final class PassPredictor implements DopplerSource {
    private static final double C_KM_S = 299_792.458;
    private final OrbitPropagator orbit;
    private final Observer observer;

    public PassPredictor(OrbitPropagator orbit, Observer observer) { this.orbit = orbit; this.observer = observer; }

    public static final class Pass {
        public final long aosMillis, tcaMillis, losMillis;
        public final double maxElevationDeg;
        public Pass(long aos, long tca, long los, double maxEl) { aosMillis = aos; tcaMillis = tca; losMillis = los; maxElevationDeg = maxEl; }
        public boolean contains(long t) { return t >= aosMillis && t < losMillis; }
    }

    public double elevationDeg(long t) { return observer.elevationDeg(orbit.positionEcefKm(t)); }

    /** Range rate in km/s, positive when the satellite recedes (central difference over +-0.5 s). */
    public double rangeRateKmS(long t) {
        return (observer.rangeKm(orbit.positionEcefKm(t + 500)) - observer.rangeKm(orbit.positionEcefKm(t - 500))) / 1.0;
    }

    /** Frequency the radio must listen on for a satellite downlink of {@code downHz}. */
    @Override public long rxHz(long downHz, long t) { return Math.round(downHz * (1.0 - rangeRateKmS(t) / C_KM_S)); }

    /** Frequency the radio must transmit on so the satellite receives {@code upHz}. */
    @Override public long txHz(long upHz, long t) { return Math.round(upHz * (1.0 + rangeRateKmS(t) / C_KM_S)); }

    public List<Pass> predict(long fromMillis, long toMillis, double minElevationDeg) {
        final long step = 20_000;
        List<Pass> passes = new ArrayList<>();
        boolean up = elevationDeg(fromMillis) >= minElevationDeg;
        long aos = up ? fromMillis : 0;
        double maxEl = up ? elevationDeg(fromMillis) : -90;
        long tca = fromMillis;
        for (long t = fromMillis + step; t <= toMillis + step; t += step) {
            double el = elevationDeg(t);
            boolean nowUp = el >= minElevationDeg;
            if (!up && nowUp) { aos = bisect(t - step, t, minElevationDeg); maxEl = el; tca = t; }
            if (nowUp && el > maxEl) { maxEl = el; tca = t; }
            if (up && !nowUp) {
                long los = bisect(t - step, t, minElevationDeg);
                passes.add(new Pass(aos, refinePeak(tca, step), los, peakElevation(tca, step)));
            }
            up = nowUp;
            if (t > toMillis && !up) break;
        }
        return passes;
    }

    private long bisect(long lo, long hi, double minEl) {
        boolean loUp = elevationDeg(lo) >= minEl;
        while (hi - lo > 500) {
            long mid = (lo + hi) / 2;
            if ((elevationDeg(mid) >= minEl) == loUp) lo = mid; else hi = mid;
        }
        return hi;
    }

    private long refinePeak(long around, long span) {
        long lo = around - span, hi = around + span;
        while (hi - lo > 1000) {
            long m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
            if (elevationDeg(m1) < elevationDeg(m2)) lo = m1; else hi = m2;
        }
        return (lo + hi) / 2;
    }

    private double peakElevation(long around, long span) { return elevationDeg(refinePeak(around, span)); }
}
