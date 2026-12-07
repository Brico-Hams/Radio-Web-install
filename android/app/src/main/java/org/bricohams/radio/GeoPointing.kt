package org.bricohams.radio

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Dish pointing for a geostationary satellite (default QO-100 / Es'hail-2 at 25.9 E, orbital position per AMSAT-DL).
 * WGS84 ECEF vectors: observer on the ellipsoid (plus height), satellite at radius 42 164 172 m in the equatorial plane.
 * Pure Kotlin, no Android types.
 */
object GeoPointing {
    const val QO100_LONGITUDE = 25.9
    private const val WGS84_A = 6378137.0
    private const val WGS84_F = 1.0 / 298.257223563
    private const val GEO_RADIUS_M = 42164172.0

    /**
     * [azimuthDeg] true north 0..360; [elevationDeg] negative = below the horizon (not visible);
     * [skewDeg] LNB polarisation offset, positive = clockwise seen from behind the dish looking toward the satellite.
     */
    data class Result(val azimuthDeg: Double, val elevationDeg: Double, val skewDeg: Double) {
        val visible get() = elevationDeg > 0.0
    }

    private data class V(val x: Double, val y: Double, val z: Double) {
        operator fun minus(o: V) = V(x - o.x, y - o.y, z - o.z)
        operator fun times(k: Double) = V(x * k, y * k, z * k)
        infix fun dot(o: V) = x * o.x + y * o.y + z * o.z
        infix fun cross(o: V) = V(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
        val norm get() = sqrt(this dot this)
        fun unit() = this * (1.0 / norm)
    }

    fun geoPointing(latDeg: Double, lonDeg: Double, satLonDeg: Double, heightM: Double = 0.0): Result {
        requireUi(latDeg.isFinite() && latDeg in -90.0..90.0 && lonDeg.isFinite() && lonDeg in -180.0..180.0 &&
            heightM.isFinite() && heightM in -500.0..9000.0) { UiText(R.string.profile_position_invalid) }
        requireUi(satLonDeg.isFinite() && satLonDeg in -180.0..180.0) { UiText(R.string.geo_err_sat_longitude) }
        val rad = PI / 180.0
        val lat = latDeg * rad
        val lon = lonDeg * rad
        val satLon = satLonDeg * rad
        val e2 = WGS84_F * (2 - WGS84_F)
        val n = WGS84_A / sqrt(1 - e2 * sin(lat) * sin(lat))
        val observer = V((n + heightM) * cos(lat) * cos(lon), (n + heightM) * cos(lat) * sin(lon), (n * (1 - e2) + heightM) * sin(lat))
        val satellite = V(GEO_RADIUS_M * cos(satLon), GEO_RADIUS_M * sin(satLon), 0.0)
        val east = V(-sin(lon), cos(lon), 0.0)
        val north = V(-sin(lat) * cos(lon), -sin(lat) * sin(lon), cos(lat))
        val up = V(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat))
        val los = (satellite - observer).unit()
        val azimuth = (atan2(los dot east, los dot north) / rad + 360.0) % 360.0
        val elevation = asin((los dot up).coerceIn(-1.0, 1.0)) / rad
        // Local vertical and Earth axis projected on the plane perpendicular to the line of sight.
        val vertical = up - los * (up dot los)
        val axis = V(0.0, 0.0, 1.0).let { it - los * (it dot los) }
        // Right-handed rotation about the line of sight looks clockwise when seen from behind the dish.
        val skew = atan2((vertical cross axis) dot los, vertical dot axis) / rad
        return Result(azimuth, elevation, skew)
    }
}

fun geoPointing(latDeg: Double, lonDeg: Double, satLonDeg: Double, heightM: Double = 0.0) =
    GeoPointing.geoPointing(latDeg, lonDeg, satLonDeg, heightM)
