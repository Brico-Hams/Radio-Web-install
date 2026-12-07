package org.bricohams.radio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class GeoPointingTest {
    private fun check(lat: Double, lon: Double, az: Double, el: Double, skew: Double) {
        val r = geoPointing(lat, lon, GeoPointing.QO100_LONGITUDE)
        assertEquals(az, r.azimuthDeg, 0.3)
        assertEquals(el, r.elevationDeg, 0.3)
        assertEquals(skew, r.skewDeg, 0.5)
    }

    @Test fun madrid() = check(40.4168, -3.7038, 138.75, 34.29, -30.33)
    @Test fun valencia() = check(39.4699, -0.3763, 142.14, 36.88, -28.45)
    @Test fun tenerife() = check(28.4636, -16.2518, 117.74, 33.43, -51.31)
    @Test fun london() = check(51.5074, -0.1278, 148.02, 26.24, -19.41)
    @Test fun doha() = check(25.2854, 51.5310, 228.35, 48.92, 42.64)

    // Values read from the BATC/AMSAT-UK pointer (TLE 2026.340) for IM98IB; it uses the real orbit, so allow its 0.3 deg skew difference
    @Test fun batcIm98ib() = check(38.0823, -1.2536, 140.3, 37.6, -30.1)

    @Test fun buenosAiresNotVisible() {
        val r = geoPointing(-34.6037, -58.3816, GeoPointing.QO100_LONGITUDE)
        assertEquals(-3.97, r.elevationDeg, 0.3)
        assertFalse(r.visible)
        assertTrue(geoPointing(40.4168, -3.7038, 25.9).visible)
    }

    @Test fun invalidInput() {
        assertThrows(IllegalArgumentException::class.java) { geoPointing(90.1, 0.0, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(-91.0, 0.0, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(40.0, 180.1, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(40.0, -181.0, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(Double.NaN, 0.0, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(40.0, Double.NaN, 25.9) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(40.0, 0.0, Double.NaN) }
        assertThrows(IllegalArgumentException::class.java) { geoPointing(40.0, 0.0, 200.0) }
    }
}
