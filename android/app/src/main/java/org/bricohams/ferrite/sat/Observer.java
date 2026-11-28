package org.bricohams.ferrite.sat;

/** Ground station and topocentric geometry (WGS-84). */
public final class Observer {
    private static final double A = 6378.137, F = 1 / 298.257223563;
    private final double lat, lon;
    private final double[] ecef;

    public Observer(double latDeg, double lonDeg, double altMeters) {
        if (latDeg < -90 || latDeg > 90 || lonDeg < -180 || lonDeg > 180) throw new IllegalArgumentException("Invalid observer position");
        lat = Math.toRadians(latDeg); lon = Math.toRadians(lonDeg);
        double e2 = F * (2 - F), s = Math.sin(lat), n = A / Math.sqrt(1 - e2 * s * s), h = altMeters / 1000.0;
        ecef = new double[] {(n + h) * Math.cos(lat) * Math.cos(lon), (n + h) * Math.cos(lat) * Math.sin(lon), (n * (1 - e2) + h) * s};
    }

    public double rangeKm(double[] sat) {
        double dx = sat[0] - ecef[0], dy = sat[1] - ecef[1], dz = sat[2] - ecef[2];
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    public double elevationDeg(double[] sat) {
        double dx = sat[0] - ecef[0], dy = sat[1] - ecef[1], dz = sat[2] - ecef[2];
        double up = Math.cos(lat) * Math.cos(lon) * dx + Math.cos(lat) * Math.sin(lon) * dy + Math.sin(lat) * dz;
        return Math.toDegrees(Math.asin(up / Math.sqrt(dx * dx + dy * dy + dz * dz)));
    }
}
