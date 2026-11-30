package org.bricohams.radiolink;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Import analysis for a {@link SnapshotCodec.Snapshot} file. Pure and offline: it decides what WOULD be written and why a
 * write must be refused; it never writes. Native record bytes are carried through untouched, so exporting and importing
 * again reproduces the exact same bytes. Any blocking error makes {@link Plan#writesAllowed()} false.
 */
final class SnapshotImporter {
    /** Index value that makes the radio upsert a contact by callsign (WRITE_MANY). */
    static final int UPSERT_INDEX = 0xFFFF;

    private SnapshotImporter() {}

    static final class WriteOp {
        final boolean contact;
        final int index;
        final byte[] raw;
        final String reason;

        WriteOp(boolean contact, int index, byte[] raw, String reason) {
            this.contact = contact; this.index = index; this.raw = raw.clone(); this.reason = reason;
        }
    }

    static final class Plan {
        final List<String> errors = new ArrayList<>(), warnings = new ArrayList<>();
        final List<WriteOp> ops = new ArrayList<>();
        /** Channels per zone id in the imported file. */
        final Map<Integer, Integer> zoneCounts = new TreeMap<>();
        int unchangedContacts, unchangedChannels, skippedDuplicates;

        boolean writesAllowed() { return errors.isEmpty(); }
    }

    /** @param current snapshot read back from the connected radio, or null when none is available (writes stay blocked). */
    static Plan analyse(SnapshotCodec.Snapshot in, SnapshotCodec.Snapshot current) {
        Plan p = new Plan();
        if (!in.contactsComplete()) p.errors.add("Importación incompleta: contactos " + in.contacts.size() + " de " + in.contactsAnnounced);
        if (!in.channelsComplete()) p.errors.add("Importación incompleta: canales " + in.channels.size() + " de " + in.channelsAnnounced);
        if (current == null) p.errors.add("No hay copia de la radio conectada: lee la radio antes de importar");
        else if (!in.templateKey().equals(current.templateKey()))
            p.errors.add("Plantilla distinta: archivo " + in.templateKey() + " / radio " + current.templateKey());

        Map<String, RadioRecords.Contact> currentContacts = new HashMap<>();
        Map<Integer, RadioRecords.Channel> currentChannels = new HashMap<>();
        if (current != null) {
            for (RadioRecords.Contact c : current.contacts) currentContacts.put(c.callsign, c);
            for (RadioRecords.Channel c : current.channels) currentChannels.put(c.index, c);
        }

        Map<String, RadioRecords.Contact> seenCalls = new TreeMap<>();
        for (RadioRecords.Contact c : in.contacts) {
            RadioRecords.Contact prev = seenCalls.get(c.callsign);
            if (prev != null) {
                if (Arrays.equals(prev.raw, c.raw)) { p.warnings.add("Contacto duplicado idéntico omitido: " + c.callsign); p.skippedDuplicates++; }
                else p.errors.add("Contacto " + c.callsign + " repetido con datos distintos ('" + prev.name + "' / '" + c.name + "')");
                continue;
            }
            seenCalls.put(c.callsign, c);
        }
        for (RadioRecords.Contact c : seenCalls.values()) {
            RadioRecords.Contact now = currentContacts.get(c.callsign);
            if (now != null && Arrays.equals(now.raw, c.raw)) p.unchangedContacts++;
            else p.ops.add(new WriteOp(true, UPSERT_INDEX, c.raw, now == null ? "contacto nuevo" : "contacto modificado"));
        }

        Map<Integer, RadioRecords.Channel> seenIdx = new TreeMap<>();
        Map<String, Integer> seenKey = new HashMap<>();
        for (RadioRecords.Channel c : in.channels) {
            RadioRecords.Channel prev = seenIdx.get(c.index);
            if (prev != null) {
                if (Arrays.equals(prev.raw, c.raw)) { p.warnings.add("Canal " + (c.index + 1) + " duplicado idéntico omitido"); p.skippedDuplicates++; }
                else p.errors.add("Índice de canal " + (c.index + 1) + " repetido con datos distintos");
                continue;
            }
            seenIdx.put(c.index, c);
        }
        int expected = 0;
        for (RadioRecords.Channel c : seenIdx.values()) {
            if (c.index != expected) p.warnings.add("Hueco en los índices de canal antes de " + (c.index + 1));
            expected = c.index + 1;
            String key = c.zone + "|" + c.name.toLowerCase(java.util.Locale.ROOT) + "|" + c.rxHz;
            Integer other = seenKey.get(key);
            if (other != null) p.warnings.add("Canal " + (c.index + 1) + " repite zona/nombre/frecuencia del canal " + (other + 1));
            else seenKey.put(key, c.index);
            Integer n = p.zoneCounts.get(c.zone);
            p.zoneCounts.put(c.zone, n == null ? 1 : n + 1);
            RadioRecords.Channel now = currentChannels.get(c.index);
            if (now != null && Arrays.equals(now.raw, c.raw)) p.unchangedChannels++;
            else p.ops.add(new WriteOp(false, c.index, c.raw, now == null ? "canal nuevo" : "canal modificado"));
        }
        return p;
    }

    /** Suggested export file name, e.g. {@code radtel-rt-950-ferrite-20261128T101500Z.bricohams.json}. */
    static String suggestedFileName(SnapshotCodec.Snapshot s) {
        String base = (s.vendor + "-" + s.model).toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        String stamp = java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
                .withZone(java.time.ZoneOffset.UTC).format(java.time.Instant.ofEpochSecond(s.savedAtUtc));
        return base + "-" + stamp + ".bricohams.json";
    }
}
