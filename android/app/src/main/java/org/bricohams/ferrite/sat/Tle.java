package org.bricohams.ferrite.sat;

import java.time.LocalDate;
import java.time.ZoneOffset;

/** Parsed two-line element set (NORAD format). Only the fields needed for scheduling are kept. */
public final class Tle {
    public final String name;
    public final int norad;
    public final long epochMillis;
    public final double inclinationDeg, raanDeg, eccentricity, argPerigeeDeg, meanAnomalyDeg, meanMotionRevPerDay;

    private Tle(String name, int norad, long epochMillis, double inc, double raan, double ecc, double argp, double ma, double mm) {
        this.name = name; this.norad = norad; this.epochMillis = epochMillis;
        this.inclinationDeg = inc; this.raanDeg = raan; this.eccentricity = ecc;
        this.argPerigeeDeg = argp; this.meanAnomalyDeg = ma; this.meanMotionRevPerDay = mm;
    }

    public static Tle parse(String name, String line1, String line2) {
        String l1 = line1.trim(), l2 = line2.trim();
        if (l1.length() != 69 || l2.length() != 69 || l1.charAt(0) != '1' || l2.charAt(0) != '2')
            throw new IllegalArgumentException("TLE must have two 69-character lines");
        checkChecksum(l1);
        checkChecksum(l2);
        int norad = Integer.parseInt(l1.substring(2, 7).trim());
        if (norad != Integer.parseInt(l2.substring(2, 7).trim())) throw new IllegalArgumentException("NORAD mismatch between TLE lines");
        int yy = Integer.parseInt(l1.substring(18, 20).trim());
        int year = yy >= 57 ? 1900 + yy : 2000 + yy;
        double day = Double.parseDouble(l1.substring(20, 32).trim());
        long epoch = LocalDate.of(year, 1, 1).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
                + Math.round((day - 1.0) * 86_400_000.0);
        double ecc = Double.parseDouble("0." + l2.substring(26, 33).trim());
        double mm = Double.parseDouble(l2.substring(52, 63).trim());
        if (mm <= 0) throw new IllegalArgumentException("Invalid mean motion");
        return new Tle(name.trim(), norad, epoch,
                Double.parseDouble(l2.substring(8, 16).trim()), Double.parseDouble(l2.substring(17, 25).trim()), ecc,
                Double.parseDouble(l2.substring(34, 42).trim()), Double.parseDouble(l2.substring(43, 51).trim()), mm);
    }

    private static void checkChecksum(String line) {
        int sum = 0;
        for (int i = 0; i < 68; i++) {
            char c = line.charAt(i);
            if (c >= '0' && c <= '9') sum += c - '0';
            else if (c == '-') sum++;
        }
        if (!Character.isDigit(line.charAt(68)) || sum % 10 != line.charAt(68) - '0') throw new IllegalArgumentException("TLE checksum mismatch");
    }
}
