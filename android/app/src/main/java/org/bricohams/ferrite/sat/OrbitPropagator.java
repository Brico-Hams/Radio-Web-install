package org.bricohams.ferrite.sat;

/** Source of satellite positions in the Earth-fixed frame. RadiCodex can plug its own SGP4 engine behind this. */
public interface OrbitPropagator {
    /** ECEF position in kilometres at the given UTC instant. */
    double[] positionEcefKm(long utcMillis);
}
