package org.bricohams.ferrite.sat;

/**
 * Two-body propagator with secular J2 terms (no drag, no periodic terms). It is accurate enough for
 * scheduling and for unit-testing the control logic, NOT a replacement for SGP4. Production use must
 * plug a real SGP4 engine (RadiCodex ships one) behind {@link OrbitPropagator}.
 */
public final class KeplerJ2Propagator implements OrbitPropagator {
    private static final double MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3;
    private static final double OMEGA_EARTH_DEG_PER_DAY = 360.98564736629;
    private final Tle tle;
    private final double a, raanDot, argpDot, meanDot;

    public KeplerJ2Propagator(Tle tle) {
        this.tle = tle;
        double n = tle.meanMotionRevPerDay * 2.0 * Math.PI / 86_400.0;
        this.a = Math.cbrt(MU / (n * n));
        double e = tle.eccentricity, i = Math.toRadians(tle.inclinationDeg);
        double p = a * (1 - e * e), k = J2 * (RE / p) * (RE / p);
        this.raanDot = -1.5 * n * k * Math.cos(i);
        this.argpDot = 0.75 * n * k * (5 * Math.cos(i) * Math.cos(i) - 1);
        this.meanDot = n * (1 + 1.5 * k * Math.sqrt(1 - e * e) * (1 - 1.5 * Math.sin(i) * Math.sin(i)));
    }

    @Override public double[] positionEcefKm(long utcMillis) {
        double dt = (utcMillis - tle.epochMillis) / 1000.0;
        double e = tle.eccentricity, inc = Math.toRadians(tle.inclinationDeg);
        double raan = Math.toRadians(tle.raanDeg) + raanDot * dt;
        double argp = Math.toRadians(tle.argPerigeeDeg) + argpDot * dt;
        double m = Math.toRadians(tle.meanAnomalyDeg) + meanDot * dt;
        double ea = m;
        for (int k = 0; k < 12; k++) ea -= (ea - e * Math.sin(ea) - m) / (1 - e * Math.cos(ea));
        double xp = a * (Math.cos(ea) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(ea);
        double cw = Math.cos(argp), sw = Math.sin(argp), co = Math.cos(raan), so = Math.sin(raan), ci = Math.cos(inc), si = Math.sin(inc);
        double x1 = xp * cw - yp * sw, y1 = xp * sw + yp * cw;
        double x = x1 * co - y1 * ci * so, y = x1 * so + y1 * ci * co, z = y1 * si;
        double gmst = Math.toRadians(gmstDeg(utcMillis));
        double cg = Math.cos(gmst), sg = Math.sin(gmst);
        return new double[] {cg * x + sg * y, -sg * x + cg * y, z};
    }

    static double gmstDeg(long utcMillis) {
        double days = utcMillis / 86_400_000.0 + 2_440_587.5 - 2_451_545.0;
        double g = (280.46061837 + OMEGA_EARTH_DEG_PER_DAY * days) % 360.0;
        return g < 0 ? g + 360.0 : g;
    }
}
