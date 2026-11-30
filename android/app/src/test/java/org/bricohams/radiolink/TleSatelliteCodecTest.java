package org.bricohams.radiolink;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.junit.Test;

public class TleSatelliteCodecTest {
    static final String L1 = "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927";
    static final String L2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537";

    @Test public void encodesFixedTleToNative152ByteRecord() {
        byte[] rec = TleSatelliteCodec.encode("ISS", L1, L2, 0, 145.2, 145.8, 0);
        assertEquals(152, rec.length);
        assertEquals(25544L, FerriteProtocol.u32(rec, 4));
        assertEquals("ISS", new String(rec, 8, 3, java.nio.charset.StandardCharsets.US_ASCII));
        assertEquals(516_416_000L, FerriteProtocol.u32(rec, 32));   // inclination, 1e-7 deg
        assertEquals(6703L, FerriteProtocol.u32(rec, 48));          // eccentricity, 1e-7
        assertEquals(1_572_125_391L, FerriteProtocol.u32(rec, 52)); // mean motion, 1e-8 rev/day
        assertEquals(14_520_000L, FerriteProtocol.u32(rec, 72));
        assertEquals(14_580_000L, FerriteProtocol.u32(rec, 76));
        // 2008-09-20T12:25:40.104Z relative to 2000-01-01T00:00:00Z
        assertEquals(java.time.Instant.parse("2008-09-20T12:25:40Z").getEpochSecond() - 946_684_800L, FerriteProtocol.u32(rec, 24));
        assertEquals(104, FerriteProtocol.u16(rec, 28));
        assertArrayEquals(rec, TleSatelliteCodec.encode("ISS", L1, L2, 0, 145.2, 145.8, 0));
    }

    @Test public void rejectsBadInput() {
        assertThrows(IllegalArgumentException.class, () -> TleSatelliteCodec.encode("ISS", L1.substring(0, 68) + "0", L2, 0, 145.2, 145.8, 0));
        assertThrows(IllegalArgumentException.class, () -> TleSatelliteCodec.encode("ISS", L1, L2, 32, 145.2, 145.8, 0));
        assertThrows(IllegalArgumentException.class, () -> TleSatelliteCodec.encode("ISS", L1, L2, 0, 145.2, 1296.0, 0));
        assertThrows(IllegalArgumentException.class, () -> TleSatelliteCodec.encode("ISS", L1, L2, 0, 145.2, 145.8, 3));
    }
}
