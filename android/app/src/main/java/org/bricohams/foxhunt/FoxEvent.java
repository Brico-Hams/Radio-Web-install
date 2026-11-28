package org.bricohams.foxhunt;

import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Fox Hunt signed event, wire line {@code FHE1}, as specified in the beacon repo's SERVER_API.md section 3
 * (branch copilot/t5-foxhunt; reference implementation {@code lib/foxcore/foxcore.cpp}). Written from the spec for
 * this client. The phone enrols as its own node with its own random key; it never holds a beacon's key.
 */
public final class FoxEvent {
    public static final int TIME_NONE = 0, TIME_GPS = 1, TIME_NET = 2;
    static final int MAX_PLAYER = 24, MAX_FOX = 8, MIN_KEY = 16;

    public final String nodeId, uid, player, fox;
    public final long seq, utcSeconds, uptimeMs;
    public final int timeSource;
    /** 32 lowercase hex characters (HMAC-SHA256 truncated to 128 bits); empty until signed. */
    public final String sig;

    public FoxEvent(String nodeId, long seq, String uid, String player, String fox, int timeSource, long utcSeconds, long uptimeMs, String sig) {
        this.nodeId = nodeId; this.seq = seq; this.uid = uid; this.player = player; this.fox = fox;
        this.timeSource = timeSource; this.utcSeconds = utcSeconds; this.uptimeMs = uptimeMs; this.sig = sig;
    }

    public String eventId() { return nodeId + ":" + seq; }

    static boolean fieldsValid(FoxEvent e) {
        if (!e.nodeId.matches("[0-9A-F]{12}")) return false;
        if (e.seq < 1 || e.seq > 0xFFFFFFFFL) return false;
        if (e.uptimeMs < 0 || e.uptimeMs > 0xFFFFFFFFL) return false;
        if (e.uid.isEmpty() || !normalizeUid(e.uid).equals(e.uid)) return false;
        if (!decentText(e.player, MAX_PLAYER) || !decentText(e.fox, MAX_FOX)) return false;
        if (e.timeSource < 0 || e.timeSource > 2) return false;
        if (e.timeSource == TIME_NONE && e.utcSeconds != 0) return false;
        return e.utcSeconds >= 0;
    }

    private static boolean decentText(String s, int maxBytes) {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        if (b.length == 0 || b.length > maxBytes) return false;
        for (byte c : b) if ((c & 255) < 0x20 || c == 0x7F) return false;
        return true;
    }

    /** Uppercase hex bytes separated by ':', 4, 7 or 10 bytes; "" when the input is not a UID. */
    public static String normalizeUid(String raw) {
        StringBuilder digits = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == ':' || c == '-' || c == ' ') continue;
            if (c > 'f' || Character.digit(c, 16) < 0) return "";
            digits.append(Character.toUpperCase(c));
        }
        int n = digits.length() / 2;
        if (digits.length() % 2 != 0 || (n != 4 && n != 7 && n != 10)) return "";
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < digits.length(); i += 2) {
            if (out.length() > 0) out.append(':');
            out.append(digits, i, i + 2);
        }
        return out.toString();
    }

    public static String uidFromBytes(byte[] id) {
        StringBuilder sb = new StringBuilder();
        for (byte b : id) {
            if (sb.length() > 0) sb.append(':');
            sb.append(String.format(Locale.ROOT, "%02X", b & 255));
        }
        return normalizeUid(sb.toString());
    }

    static String percentEncode(String s) {
        StringBuilder o = new StringBuilder();
        for (byte b : s.getBytes(StandardCharsets.UTF_8)) {
            int c = b & 255;
            boolean safe = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-' || c == ':' || c == '@' || c == ' ';
            if (safe) o.append((char) c); else o.append(String.format(Locale.ROOT, "%%%02X", c));
        }
        return o.toString();
    }

    static String percentDecode(String s) {
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
        byte[] in = s.getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < in.length; i++) {
            if (in[i] == '%') {
                if (i + 2 >= in.length) return null;
                int hi = Character.digit((char) in[i + 1], 16), lo = Character.digit((char) in[i + 2], 16);
                if (hi < 0 || lo < 0) return null;
                o.write(hi * 16 + lo);
                i += 2;
            } else {
                o.write(in[i]);
            }
        }
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String unsignedLine(FoxEvent e) {
        return "FHE1," + e.nodeId + "," + e.seq + ",NFC," + e.uid + "," + percentEncode(e.player) + "," + percentEncode(e.fox) + ","
                + e.timeSource + "," + e.utcSeconds + "," + e.uptimeMs;
    }

    private static String sign(String unsigned, byte[] key) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] d = mac.doFinal(unsigned.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 16; i++) sb.append(String.format(Locale.ROOT, "%02x", d[i] & 255));
            return sb.toString();
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Signed wire line; throws on an invalid event or a key shorter than 16 bytes. */
    public static String encodeLine(FoxEvent e, byte[] key) {
        if (!fieldsValid(e)) throw new IllegalArgumentException("Evento Fox Hunt no válido");
        if (key == null || key.length < MIN_KEY) throw new IllegalArgumentException("Clave de nodo demasiado corta");
        String u = unsignedLine(e);
        return u + "," + sign(u, key);
    }

    /** Parses and canonical-checks a line; verifies the signature when {@code key} is not null. Returns null if rejected. */
    public static FoxEvent decodeLine(String line, byte[] key) {
        if (line.length() > 400) return null;
        for (int i = 0; i < line.length(); i++) if (line.charAt(i) < 0x20 || line.charAt(i) == 0x7F) return null;
        List<String> p = Arrays.asList(line.split(",", -1));
        if (p.size() != 11 || !p.get(0).equals("FHE1") || !p.get(3).equals("NFC")) return null;
        long seq, src, utc, up;
        try {
            seq = parseU(p.get(2)); src = parseU(p.get(7)); utc = parseU(p.get(8)); up = parseU(p.get(9));
        } catch (NumberFormatException ex) {
            return null;
        }
        String player = percentDecode(p.get(5)), fox = percentDecode(p.get(6));
        if (player == null || fox == null || src > 2 || p.get(10).length() != 32) return null;
        FoxEvent e = new FoxEvent(p.get(1), seq, p.get(4), player, fox, (int) src, utc, up, p.get(10));
        if (!fieldsValid(e)) return null;
        String u = unsignedLine(e);
        if (!line.startsWith(u + ",")) return null;
        if (key != null && !MessageDigest.isEqual(sign(u, key).getBytes(StandardCharsets.US_ASCII), e.sig.getBytes(StandardCharsets.US_ASCII))) return null;
        return e;
    }

    private static long parseU(String s) {
        if (s.isEmpty() || s.length() > 19 || !s.matches("[0-9]+")) throw new NumberFormatException(s);
        return Long.parseLong(s);
    }

    /** JSON body for POST /api/foxhunt/events (SERVER_API.md section 2). */
    public static String toJson(FoxEvent e, String line) {
        String[] src = {"none", "gps", "net"};
        return "{\"v\":1,\"eventId\":\"" + e.eventId() + "\",\"nodeId\":\"" + e.nodeId + "\",\"seq\":" + e.seq + ",\"kind\":\"NFC\",\"tag\":\""
                + e.uid + "\",\"player\":\"" + jsonEscape(e.player) + "\",\"fox\":\"" + jsonEscape(e.fox) + "\",\"timeSource\":\"" + src[e.timeSource]
                + "\",\"utc\":" + e.utcSeconds + ",\"uptimeMs\":" + e.uptimeMs + ",\"sig\":\"" + e.sig + "\",\"line\":\"" + jsonEscape(line) + "\"}";
    }

    private static String jsonEscape(String s) {
        StringBuilder o = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') o.append('\\').append(c);
            else if (c < 0x20) o.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
            else o.append(c);
        }
        return o.toString();
    }
}
