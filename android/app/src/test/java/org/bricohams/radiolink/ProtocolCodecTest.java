package org.bricohams.radiolink;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

public class ProtocolCodecTest {
    private static byte[] b(int... v) { byte[] r = new byte[v.length]; for (int i = 0; i < v.length; i++) r[i] = (byte) v[i]; return r; }

    @Test public void crc16MatchesCcittFalseCheckValue() {
        byte[] data = "123456789".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        assertEquals(0x29B1, FerriteProtocol.crc16(data, 0, data.length));
    }

    @Test public void cobsVectors() {
        assertArrayEquals(b(0x01, 0x01), FerriteProtocol.cobsEncode(b(0x00)));
        assertArrayEquals(b(0x01, 0x01, 0x01), FerriteProtocol.cobsEncode(b(0x00, 0x00)));
        assertArrayEquals(b(0x03, 0x11, 0x22, 0x02, 0x33), FerriteProtocol.cobsEncode(b(0x11, 0x22, 0x00, 0x33)));
        assertArrayEquals(b(0x11, 0x22, 0x00, 0x33), FerriteProtocol.cobsDecode(b(0x03, 0x11, 0x22, 0x02, 0x33)));
    }

    @Test public void frameRoundTripAndCorruption() {
        byte[] wire = FerriteProtocol.frame(FerriteProtocol.USED, 7, b(6, 0, 0));
        assertEquals(0, wire[wire.length - 1]);
        byte[] noDelimiter = java.util.Arrays.copyOf(wire, wire.length - 1);
        FerriteProtocol.Packet p = FerriteProtocol.decodeFrame(noDelimiter);
        assertEquals(FerriteProtocol.USED, p.type);
        assertEquals(7, p.seq);
        assertArrayEquals(b(6, 0, 0), p.payload);
        noDelimiter[2] ^= 0x10;
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.decodeFrame(noDelimiter));
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.decodeFrame(b(0x01, 0x01)));
    }

    @Test public void clockSetPayloadIsUtcU32LittleEndian() {
        assertArrayEquals(b(0x00, 0xE1, 0x0B, 0x5E), FerriteProtocol.clockSetPayload(1_577_836_800L)); // 2020-01-01T00:00:00Z
        assertArrayEquals(b(0xFF, 0x56, 0x86, 0xF4), FerriteProtocol.clockSetPayload(4_102_444_799L)); // last second before 2100
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.clockSetPayload(1_577_836_799L));
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.clockSetPayload(4_102_444_800L));
    }

    @Test public void clockAnswerParsing() {
        assertEquals(1_577_836_800L, FerriteProtocol.clockAnswerUtcSeconds(b(0x00, 0xE1, 0x0B, 0x5E, 2)));
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.clockAnswerUtcSeconds(b(0, 0, 0, 0, 3)));
        assertThrows(IllegalArgumentException.class, () -> FerriteProtocol.clockAnswerUtcSeconds(b(0, 0, 0, 0)));
    }

    @Test public void contactRecordIs23BytesWithFixedLayout() {
        byte[] rec = RadioRecords.encodeContact(" ea5kao-7 ", "Anatol");
        assertEquals(23, rec.length);
        byte[] expected = new byte[23];
        System.arraycopy("EA5KAO-7".getBytes(), 0, expected, 0, 8);
        System.arraycopy("Anatol".getBytes(), 0, expected, 10, 6);
        assertArrayEquals(expected, rec);
        RadioRecords.Contact c = new RadioRecords.Contact(4, rec);
        assertEquals("EA5KAO-7", c.callsign);
        assertEquals("Anatol", c.name);
        assertArrayEquals(rec, c.raw);
    }

    @Test public void contactRejectsInvalidRecords() {
        byte[] ok = RadioRecords.encodeContact("EA5KAO", "X");
        byte[] flagged = ok.clone(); flagged[22] = 1;
        assertThrows(IllegalArgumentException.class, () -> new RadioRecords.Contact(0, flagged));
        assertThrows(IllegalArgumentException.class, () -> new RadioRecords.Contact(0, java.util.Arrays.copyOf(ok, 22)));
        byte[] nonAscii = ok.clone(); nonAscii[10] = (byte) 0xC3;
        assertThrows(IllegalArgumentException.class, () -> new RadioRecords.Contact(0, nonAscii));
        assertThrows(IllegalArgumentException.class, () -> RadioRecords.encodeContact("AB", "x"));
        assertThrows(IllegalArgumentException.class, () -> RadioRecords.encodeContact("EA5KAO", "0123456789abc"));
    }

    @Test public void readContactsParsesPageAndRejectsTruncation() {
        byte[] r0 = RadioRecords.encodeContact("EA5AAA", "Uno"), r1 = RadioRecords.encodeContact("EA5BBB", "Dos");
        byte[] page = new byte[2 + 2 * (3 + 23)];
        page[0] = 2; // next index
        int p = 2;
        for (int i = 0; i < 2; i++) { page[p] = (byte) i; page[p + 2] = 23; System.arraycopy(i == 0 ? r0 : r1, 0, page, p + 3, 23); p += 26; }
        List<RadioRecords.Contact> list = RadioRecords.readContacts(page);
        assertEquals(2, list.size());
        assertEquals(1, list.get(1).index);
        assertEquals("EA5BBB", list.get(1).callsign);
        assertThrows(IllegalArgumentException.class, () -> RadioRecords.readContacts(java.util.Arrays.copyOf(page, page.length - 1)));
        byte[] badLen = page.clone(); badLen[4] = 22;
        assertThrows(IllegalArgumentException.class, () -> RadioRecords.readContacts(badLen));
    }

    @Test public void channelEditPreservesUnknownBytes() {
        byte[] raw = new byte[41];
        for (int i = 0; i < raw.length; i++) raw[i] = (byte) (0xA0 + i);
        java.util.Arrays.fill(raw, 8, 24, (byte) 0);
        System.arraycopy("SIMPLEX".getBytes(), 0, raw, 8, 7);
        FerriteProtocol.putU32(raw, 4, 14_580_000L); // 145.8 MHz in 10 Hz units
        RadioRecords.Channel c = new RadioRecords.Channel(3, raw);
        assertEquals(145_800_000L, c.rxHz);
        assertEquals("SIMPLEX", c.name);
        byte[] changed = c.changed("ISS", 145.825);
        assertEquals(41, changed.length);
        assertEquals(14_582_500L, FerriteProtocol.u32(changed, 4));
        for (int i = 0; i < raw.length; i++) if (i < 4 || i >= 24 && i != 0) assertEquals("byte " + i, raw[i], changed[i]);
        assertThrows(IllegalArgumentException.class, () -> new RadioRecords.Channel(0, new byte[39]));
        assertThrows(IllegalArgumentException.class, () -> c.changed("X", 2000.0));
    }

    @Test public void writeManyPayloadLayout() {
        byte[] p = FerriteProtocol.writeManyPayload(FerriteProtocol.CONTACT, 0xFFFF, new byte[23]);
        assertEquals(27, p.length);
        assertEquals(6, p[0]); assertEquals((byte) 0xFF, p[1]); assertEquals((byte) 0xFF, p[2]); assertEquals(23, p[3]);
    }

    @Test public void firmwareVersionFromHello() {
        byte[] hello = b(3, 0, 1, 5, 'v', '0', '.', '9', '6');
        assertEquals("v0.96", FerriteProtocol.firmwareVersion(hello));
        assertEquals("unknown", FerriteProtocol.firmwareVersion(b(3, 0, 1, 9, 'x')));
        assertTrue(FerriteProtocol.firmwareVersion(b(1)).equals("unknown"));
    }
}
