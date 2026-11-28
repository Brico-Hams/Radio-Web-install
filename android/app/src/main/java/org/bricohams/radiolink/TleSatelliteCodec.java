package org.bricohams.radiolink;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Locale;

/** Converts a two-line TLE and one VHF/UHF transponder into Ferrite's 152-byte satellite record. */
final class TleSatelliteCodec {
    private TleSatelliteCodec() {}

    static byte[] encode(String name, String line1, String line2, int index, double upMhz, double downMhz, int kind) {
        String l1 = line1.trim(), l2 = line2.trim(), n = name.trim();
        if (index < 0 || index > 31) throw new IllegalArgumentException("Índice de satélite: 0-31");
        if (l1.length() < 69 || l2.length() < 69 || l1.charAt(0) != '1' || l2.charAt(0) != '2') throw new IllegalArgumentException("Pega las dos líneas TLE completas");
        checkChecksum(l1); checkChecksum(l2);
        if (n.isEmpty()) n = "SAT-" + l1.substring(2, 7).trim();
        if (n.length() > 16 || !n.matches("[\\x20-\\x7E]+")) throw new IllegalArgumentException("Nombre de satélite: máximo 16 caracteres ASCII");
        long norad = parseLong(l1.substring(2, 7).trim(), "NORAD");
        int year2 = parseInt(l1.substring(18, 20), "año TLE");
        int year = year2 >= 57 ? 1900 + year2 : 2000 + year2;
        double day = parseDouble(l1.substring(20, 32), "época TLE");
        int wholeDay = (int) Math.floor(day);
        if (wholeDay < 1 || wholeDay > (LocalDate.of(year, 1, 1).isLeapYear() ? 366 : 365) + 1) throw new IllegalArgumentException("Día de época TLE no válido");
        long millisOfDay = Math.round((day - wholeDay) * 86_400_000.0);
        Instant epoch = LocalDate.of(year, 1, 1).plusDays(wholeDay - 1L).atStartOfDay(ZoneOffset.UTC).toInstant().plusMillis(millisOfDay);
        long ferriteEpochMs = epoch.toEpochMilli() - Instant.parse("2000-01-01T00:00:00Z").toEpochMilli();
        if (ferriteEpochMs < 0) throw new IllegalArgumentException("TLE anterior al año 2000");

        long incl = degTo1e7(parseDouble(l2.substring(8, 16), "inclinación"));
        long raan = degTo1e7(parseDouble(l2.substring(17, 25), "RAAN"));
        long ecc = parseLong(l2.substring(26, 33).trim(), "excentricidad"); // seven implied-decimal digits are 1e-7 units
        long argp = degTo1e7(parseDouble(l2.substring(34, 42), "argumento perigeo"));
        long meanAnomaly = degTo1e7(parseDouble(l2.substring(43, 51), "anomalía media"));
        long meanMotion = Math.round(parseDouble(l2.substring(52, 63), "movimiento medio") * 100_000_000.0);
        float bstar = parseBstar(l1.substring(53, 61));
        if (incl > 1800000000L || raan > 3600000000L || argp > 3600000000L || meanAnomaly > 3600000000L || ecc >= 10000000L || meanMotion == 0)
            throw new IllegalArgumentException("Elementos orbitales fuera de rango");
        long parsedNorad2 = parseLong(l2.substring(2, 7).trim(), "NORAD línea 2");
        if (norad != parsedNorad2) throw new IllegalArgumentException("NORAD distinto entre líneas TLE");

        long up = frequency10Hz(upMhz, true), down = frequency10Hz(downMhz, false);
        if (kind < 0 || kind > 2) throw new IllegalArgumentException("Tipo de transpondedor: voz, APRS o baliza");
        byte[] rec = new byte[152];
        rec[0] = 0; rec[1] = 0; rec[2] = 1;
        FerriteProtocol.putU32(rec, 4, norad);
        byte[] nameBytes = n.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(nameBytes, 0, rec, 8, nameBytes.length);
        FerriteProtocol.putU32(rec, 24, ferriteEpochMs / 1000L);
        FerriteProtocol.putU16(rec, 28, (int) (ferriteEpochMs % 1000L));
        FerriteProtocol.putU32(rec, 32, incl);
        FerriteProtocol.putU32(rec, 36, raan);
        FerriteProtocol.putU32(rec, 40, argp);
        FerriteProtocol.putU32(rec, 44, meanAnomaly);
        FerriteProtocol.putU32(rec, 48, ecc);
        FerriteProtocol.putU32(rec, 52, meanMotion);
        FerriteProtocol.putU32(rec, 56, Integer.toUnsignedLong(Float.floatToIntBits(bstar)));
        FerriteProtocol.putU32(rec, 72, up);
        FerriteProtocol.putU32(rec, 76, down);
        FerriteProtocol.putU16(rec, 80, 0); // access tone: none
        FerriteProtocol.putU16(rec, 82, 0); // arming tone: none
        rec[84] = (byte) kind;
        return rec;
    }

    static byte[] infoRecord() {
        byte[] info = new byte[16];
        FerriteProtocol.putU16(info, 0, 0x7fff); // unknown declination
        long now = Instant.now().getEpochSecond();
        FerriteProtocol.putU32(info, 4, 0); // no source-catalog build timestamp supplied
        FerriteProtocol.putU32(info, 8, now); // sent now
        return info;
    }

    static String summary(String name, String line1, double up, double down) {
        String satName = name.trim().isEmpty() && line1.length() >= 7 ? "SAT-" + line1.substring(2, 7).trim() : name.trim();
        return String.format(Locale.US, "Sincronizar %s · ↑ %.4f MHz · ↓ %.4f MHz", satName, up, down);
    }

    private static long frequency10Hz(double mhz, boolean allowZero) {
        if (allowZero && mhz == 0.0) return 0;
        if (!Double.isFinite(mhz) || mhz < 144.0 || mhz > 440.0 || !((mhz >= 144.0 && mhz <= 148.0) || (mhz >= 430.0 && mhz <= 440.0)))
            throw new IllegalArgumentException("Frecuencia de transpondedor: 144-148 o 430-440 MHz; uplink 0 = solo recepción");
        return Math.round(mhz * 100_000.0);
    }
    private static long degTo1e7(double degrees) { return Math.round(degrees * 10_000_000.0); }
    private static void checkChecksum(String line) {
        int sum = 0;
        for (int i = 0; i < 68; i++) {
            char c = line.charAt(i);
            if (c >= '0' && c <= '9') sum += c - '0';
            else if (c == '-') sum++;
        }
        if (!Character.isDigit(line.charAt(68)) || (sum % 10) != (line.charAt(68) - '0')) throw new IllegalArgumentException("El checksum de una línea TLE no coincide");
    }
    private static long parseLong(String s, String field) { try { return Long.parseLong(s.trim()); } catch (Exception e) { throw new IllegalArgumentException("Campo TLE no válido: " + field); } }
    private static int parseInt(String s, String field) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { throw new IllegalArgumentException("Campo TLE no válido: " + field); } }
    private static double parseDouble(String s, String field) { try { double d=Double.parseDouble(s.trim()); if (!Double.isFinite(d)) throw new NumberFormatException(); return d; } catch (Exception e) { throw new IllegalArgumentException("Campo TLE no válido: " + field); } }
    private static float parseBstar(String s) {
        String t = s;
        if (t.length() != 8) throw new IllegalArgumentException("B* TLE no válido");
        int sign = t.charAt(0) == '-' ? -1 : 1;
        int mantissa = parseInt(t.substring(1, 6), "B* mantisa");
        int exponent = parseInt(t.substring(6, 8), "B* exponente");
        if (t.charAt(6) == '-') exponent = -parseInt(t.substring(7, 8), "B* exponente");
        else if (t.charAt(6) == '+') exponent = parseInt(t.substring(7, 8), "B* exponente");
        else throw new IllegalArgumentException("B* TLE no válido");
        return (float) (sign * mantissa * 1.0e-5 * Math.pow(10, exponent));
    }
}
