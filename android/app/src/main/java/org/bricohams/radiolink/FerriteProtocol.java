package org.bricohams.radiolink;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Ferrite Link v1 framing and record codecs; uses the published link protocol. */
final class FerriteProtocol {
    static final int PROTOCOL = 1; // every 0.9 radio answers 1; there are no capability bits for channels, SLOT or satellites
    static final int HELLO = 0x01, AUTH = 0x04, READ_MANY = 0x17, WRITE_MANY = 0x18;
    static final int USED = 0x15, MSGS = 0x53, MSG_SEND = 0x54;
    static final int CLOCK = 0x63, SLOT = 0x16, TUNE = 0x35, DATA_READ = 0x61, DATA_WRITE = 0x62, KEY = 0x30, STATE = 0x34;
    static final int CHANNEL = 2, CONTACT = 6, SATELLITE = 12, SAT_INFO = 13;
    static final int STATUS_OK = 0, STATUS_BUSY = 7;
    static final long CLOCK_MIN_UTC = 1_577_836_800L; // 2020-01-01T00:00:00Z
    static final long CLOCK_MAX_UTC_EXCLUSIVE = 4_102_444_800L; // 2100-01-01T00:00:00Z

    private FerriteProtocol() {}

    static byte[] frame(int type, int seq, byte[] payload) {
        byte[] body = new byte[2 + payload.length + 2];
        body[0] = (byte) type;
        body[1] = (byte) seq;
        System.arraycopy(payload, 0, body, 2, payload.length);
        int crc = crc16(body, 0, 2 + payload.length);
        body[body.length - 2] = (byte) crc;
        body[body.length - 1] = (byte) (crc >>> 8);
        byte[] encoded = cobsEncode(body);
        return Arrays.copyOf(encoded, encoded.length + 1); // zero delimiter
    }

    static Packet decodeFrame(byte[] wireWithoutDelimiter) {
        byte[] body = cobsDecode(wireWithoutDelimiter);
        if (body.length < 4) throw new IllegalArgumentException("Frame too short");
        int expected = u16(body, body.length - 2);
        if (crc16(body, 0, body.length - 2) != expected) throw new IllegalArgumentException("CRC mismatch");
        return new Packet(body[0] & 255, body[1] & 255, Arrays.copyOfRange(body, 2, body.length - 2));
    }

    static int crc16(byte[] data, int offset, int length) {
        int crc = 0xffff;
        for (int i = offset; i < offset + length; i++) {
            crc ^= (data[i] & 255) << 8;
            for (int b = 0; b < 8; b++) crc = (crc & 0x8000) != 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
        }
        return crc;
    }

    static byte[] cobsEncode(byte[] input) {
        byte[] out = new byte[input.length + input.length / 254 + 2];
        int write = 1, codeIndex = 0, code = 1;
        for (byte value : input) {
            if (value == 0) {
                out[codeIndex] = (byte) code;
                codeIndex = write++; code = 1;
            } else {
                out[write++] = value; code++;
                if (code == 0xff) {
                    out[codeIndex] = (byte) code;
                    codeIndex = write++; code = 1;
                }
            }
        }
        out[codeIndex] = (byte) code;
        return Arrays.copyOf(out, write);
    }

    static byte[] cobsDecode(byte[] input) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(input.length);
        int i = 0;
        while (i < input.length) {
            int code = input[i++] & 255;
            if (code == 0 || i + code - 1 > input.length) throw new IllegalArgumentException("Bad COBS frame");
            for (int j = 1; j < code; j++) out.write(input[i++]);
            if (code != 0xff && i < input.length) out.write(0);
        }
        return out.toByteArray();
    }

    static byte[] helloPayload(int protocol) {
        byte[] name = "BricoHamsRadioLink".getBytes(StandardCharsets.US_ASCII);
        byte[] p = new byte[9 + name.length];
        p[0] = (byte) protocol; // request compression off; seven reserved bytes
        System.arraycopy(name, 0, p, 9, name.length);
        return p;
    }

    static byte[] authPayload(String pin) {
        return pin.getBytes(StandardCharsets.US_ASCII);
    }

    static byte[] usedPayload(int what, int first) {
        return new byte[] {(byte) what, (byte) first, (byte) (first >>> 8)};
    }

    static byte[] readManyPayload(int what, int first, int count) {
        return new byte[] {(byte) what, (byte) first, (byte) (first >>> 8), (byte) count, (byte) (count >>> 8)};
    }

    static byte[] writeManyPayload(int what, int index, byte[] record) {
        byte[] p = new byte[3 + 3 + record.length];
        p[0] = (byte) what; p[1] = (byte) index; p[2] = (byte) (index >>> 8);
        p[3] = (byte) record.length;
        System.arraycopy(record, 0, p, 4, record.length);
        return Arrays.copyOf(p, 4 + record.length);
    }

    /** Ferrite Link CLOCK set payload: unsigned Unix epoch seconds, UTC, little-endian u32. */
    static byte[] clockSetPayload(long utcSeconds) {
        if (utcSeconds < CLOCK_MIN_UTC || utcSeconds >= CLOCK_MAX_UTC_EXCLUSIVE)
            throw new IllegalArgumentException("Hora UTC fuera del intervalo Ferrite (2020-2100)");
        return new byte[] {(byte) utcSeconds, (byte) (utcSeconds >>> 8), (byte) (utcSeconds >>> 16), (byte) (utcSeconds >>> 24)};
    }

    /** CLOCK answer body after the Link status byte: UTC seconds u32 LE, then source 0/1/2. */
    static long clockAnswerUtcSeconds(byte[] data) {
        if (data.length != 5) throw new IllegalArgumentException("Respuesta CLOCK debe tener 5 bytes");
        int source = data[4] & 255;
        if (source > 2) throw new IllegalArgumentException("Origen CLOCK desconocido");
        return u32(data, 0);
    }

    /** Firmware version string from a HELLO body (status removed); "unknown" when absent or malformed. */
    static String firmwareVersion(byte[] hello) {
        if (hello.length < 4) return "unknown";
        int len = hello[3] & 255;
        if (len == 0 || 4 + len > hello.length) return "unknown";
        String v = new String(hello, 4, len, StandardCharsets.US_ASCII).trim();
        return v.matches("[\\x20-\\x7E]+") ? v : "unknown";
    }

    static byte[] msgSendPayload(String to, String text) {
        byte[] dst = AprsFrame.normalizeAddressee(to).getBytes(StandardCharsets.US_ASCII);
        AprsFrame.checkText(text);
        byte[] msg = text.getBytes(StandardCharsets.US_ASCII);
        byte[] p = new byte[2 + dst.length + msg.length];
        p[0] = (byte) dst.length; System.arraycopy(dst, 0, p, 1, dst.length);
        p[1 + dst.length] = (byte) msg.length; System.arraycopy(msg, 0, p, 2 + dst.length, msg.length);
        return p;
    }

    static int u16(byte[] b, int i) { return (b[i] & 255) | ((b[i + 1] & 255) << 8); }
    static long u32(byte[] b, int i) { return Integer.toUnsignedLong((b[i] & 255) | ((b[i + 1] & 255) << 8) | ((b[i + 2] & 255) << 16) | (b[i + 3] << 24)); }
    static void putU16(byte[] b, int i, int v) { b[i]=(byte)v; b[i+1]=(byte)(v>>>8); }
    static void putU32(byte[] b, int i, long v) { b[i]=(byte)v; b[i+1]=(byte)(v>>>8); b[i+2]=(byte)(v>>>16); b[i+3]=(byte)(v>>>24); }

    static final class Packet {
        final int type, seq; final byte[] payload;
        Packet(int type, int seq, byte[] payload) { this.type=type; this.seq=seq; this.payload=payload; }
    }
}
