package org.bricohams.foxhunt;

/** Phone position/time sample and its quality, modelled on the beacon's {@code classifyGps} (docs/security-and-events.md). */
final class PhoneFix {
    static final int UNUSABLE = 0, DEGRADED = 1, GOOD = 2;

    final boolean hasFix, gnssProvider;
    final double lat, lon;
    /** Unix seconds from the fix itself (GNSS time), 0 when absent. */
    final long utcSeconds;
    final float accuracyM;
    final long ageMs;

    PhoneFix(boolean hasFix, boolean gnssProvider, double lat, double lon, long utcSeconds, float accuracyM, long ageMs) {
        this.hasFix = hasFix; this.gnssProvider = gnssProvider; this.lat = lat; this.lon = lon;
        this.utcSeconds = utcSeconds; this.accuracyM = accuracyM; this.ageMs = ageMs;
    }

    static final PhoneFix NONE = new PhoneFix(false, false, 0, 0, 0, Float.NaN, Long.MAX_VALUE);

    /**
     * Android has no HDOP, so horizontal accuracy replaces it: Good = GNSS fix, valid date/time, accuracy &lt;= 20 m and age
     * &lt;= 2 s; Degraded = accuracy &lt;= 50 m and age &lt;= 10 s. Anything else is Unusable. (The beacon uses satellites/HDOP.)
     */
    int quality() {
        boolean coordsOk = hasFix && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !Double.isNaN(accuracyM);
        if (!coordsOk || utcSeconds <= 0) return UNUSABLE;
        if (gnssProvider && accuracyM <= 20f && ageMs <= 2000) return GOOD;
        if (accuracyM <= 50f && ageMs <= 10000) return DEGRADED;
        return UNUSABLE;
    }

    boolean hasUsablePosition() { return quality() != UNUSABLE; }
}
