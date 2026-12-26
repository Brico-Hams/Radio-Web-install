package org.bricohams.radiolink;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

final class RadioRecords {
    private RadioRecords() {}

    /** Ferrite Link APRS contact: callsign[10], name[12], flags[1], fixed 23-byte record. */
    static final class Contact {
        final int index;
        final String callsign;
        final String name;
        final byte[] raw;

        Contact(int index, byte[] raw) {
            if (raw.length != 23 || raw[22] != 0) throw new IllegalArgumentException("Registro contacto Ferrite inválido");
            this.index = index;
            this.raw = raw.clone();
            this.callsign = fixedAscii(raw, 0, 10).toUpperCase(java.util.Locale.ROOT);
            this.name = fixedAscii(raw, 10, 12);
            if (!callsign.matches("[A-Z0-9-]{3,9}")) throw new IllegalArgumentException("Indicativo de contacto inválido");
            if (!name.matches("[\\x20-\\x7E]{0,12}")) throw new IllegalArgumentException("Nombre de contacto no ASCII");
        }

        String label() { return String.format(java.util.Locale.ROOT, "%04d  %-9s  %s", index + 1, callsign, name); }
    }

    private static String fixedAscii(byte[] raw, int offset, int length) {
        int end = offset;
        while (end < offset + length && raw[end] != 0) {
            if ((raw[end] & 0x80) != 0) throw new IllegalArgumentException("Campo Ferrite debe ser ASCII");
            end++;
        }
        return new String(raw, offset, end - offset, StandardCharsets.US_ASCII).trim();
    }

    static byte[] encodeContact(String callsign, String name) {
        String call = callsign.trim().toUpperCase(java.util.Locale.ROOT);
        String label = name.trim();
        if (!call.matches("[A-Z0-9-]{3,9}")) throw new IllegalArgumentException("Indicativo: 3-9 letras, cifras o guion");
        if (!label.matches("[\\x20-\\x7E]{0,12}")) throw new IllegalArgumentException("Nombre: hasta 12 caracteres ASCII imprimibles");
        byte[] record = new byte[23];
        byte[] callBytes = call.getBytes(StandardCharsets.US_ASCII);
        byte[] nameBytes = label.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(callBytes, 0, record, 0, callBytes.length);
        System.arraycopy(nameBytes, 0, record, 10, nameBytes.length);
        return record;
    }

    /** Strictly decodes Ferrite READ_MANY response data (status already removed). */
    static List<Contact> readContacts(byte[] data) {
        if (data.length < 2) throw new IllegalArgumentException("Respuesta READ_MANY incompleta");
        List<Contact> contacts = new ArrayList<>();
        int p = 2;
        while (p < data.length) {
            if (p + 3 > data.length) throw new IllegalArgumentException("Cabecera de contacto truncada");
            int index = FerriteProtocol.u16(data, p);
            int len = data[p + 2] & 255;
            p += 3;
            if (len != 23 || p + len > data.length) throw new IllegalArgumentException("Longitud de contacto Ferrite no válida");
            contacts.add(new Contact(index, Arrays.copyOfRange(data, p, p + len)));
            p += len;
        }
        return contacts;
    }

    static final class Channel {
        final int index;
        final byte[] raw;
        final int zone;
        final long rxHz;
        final String name;
        Channel(int index, byte[] raw) {
            if (raw.length != 40 && raw.length != 41) throw new IllegalArgumentException("Longitud de canal inesperada: " + raw.length);
            this.index = index; this.raw = raw.clone();
            this.zone = FerriteProtocol.u16(raw, 2);
            this.rxHz = FerriteProtocol.u32(raw, 4) * 10L;
            int end = 8;
            while (end < 24 && raw[end] != 0) end++;
            this.name = new String(raw, 8, end - 8, StandardCharsets.US_ASCII).trim();
        }
        String label() { return String.format(java.util.Locale.US, "%04d  %-16s  %.5f MHz", index + 1, name, rxHz / 1_000_000.0); }
        byte[] changed(String newName, double newRxMhz) {
            if (!Double.isFinite(newRxMhz) || newRxMhz < 0.1 || newRxMhz > 1300.0) throw new IllegalArgumentException("Frecuencia RX fuera de rango");
            String safeName = newName.trim();
            if (safeName.isEmpty() || safeName.length() > 16 || !safeName.matches("[\\x20-\\x7E]+")) throw new IllegalArgumentException("Nombre: 1-16 caracteres ASCII imprimibles");
            byte[] copy = raw.clone();
            Arrays.fill(copy, 8, 24, (byte) 0);
            byte[] nameBytes = safeName.getBytes(StandardCharsets.US_ASCII);
            System.arraycopy(nameBytes, 0, copy, 8, Math.min(16, nameBytes.length));
            long units10Hz = Math.round(newRxMhz * 100_000.0);
            FerriteProtocol.putU32(copy, 4, units10Hz);
            return copy;
        }
    }

    static List<Channel> readMany(byte[] data) {
        List<Channel> channels = new ArrayList<>();
        if (data.length < 2) return channels;
        int p = 2; // first u16 is the next index
        while (p + 3 <= data.length) {
            int index = FerriteProtocol.u16(data, p); int len = data[p + 2] & 255; p += 3;
            if (p + len > data.length) break;
            try { channels.add(new Channel(index, Arrays.copyOfRange(data, p, p + len))); }
            catch (IllegalArgumentException ignored) { }
            p += len;
        }
        return channels;
    }

    /** Strictly decodes a READ_MANY page of fixed-length records into {@code into}, by index; returns the next index to ask for. */
    static int readFixed(byte[] data, int first, int length, java.util.Map<Integer, byte[]> into) {
        if (data.length < 2) throw new IllegalArgumentException("READ_MANY");
        int next = FerriteProtocol.u16(data, 0);
        if (next <= first) throw new IllegalArgumentException("READ_MANY " + first + " -> " + next);
        for (int p = 2; p < data.length; p += 3 + length) {
            if (p + 3 + length > data.length || (data[p + 2] & 255) != length) throw new IllegalArgumentException("READ_MANY record");
            int index = FerriteProtocol.u16(data, p);
            if (index < first || index >= next) throw new IllegalArgumentException("READ_MANY index " + index);
            into.put(index, Arrays.copyOfRange(data, p + 3, p + 3 + length));
        }
        return next;
    }

    static int bitmapCount(byte[] data) { return FerriteProtocol.u16(data, 0); }
    static int bitmapStart(byte[] data) { return FerriteProtocol.u16(data, 2); }
    static List<Integer> usedIndexes(byte[] data) {
        List<Integer> out = new ArrayList<>();
        int first = bitmapStart(data);
        for (int i = 4; i < data.length; i++) {
            int bits = data[i] & 255;
            for (int b = 0; b < 8; b++) if ((bits & (1 << b)) != 0) out.add(first + (i - 4) * 8 + b);
        }
        return out;
    }

    static List<String> parseMessages(byte[] data) {
        List<String> result = new ArrayList<>();
        if (data.length < 2) return result;
        int count = FerriteProtocol.u16(data, 0), p = 2;
        for (int n = 0; n < count && p + 9 <= data.length; n++) {
            int incoming = data[p++] & 255, state = data[p++] & 255, tries = data[p++] & 255;
            long age = FerriteProtocol.u32(data, p); p += 4;
            int whoLen = data[p++] & 255;
            if (p + whoLen + 1 > data.length) break;
            String who = new String(data, p, whoLen, StandardCharsets.UTF_8); p += whoLen;
            int textLen = data[p++] & 255;
            if (p + textLen > data.length) break;
            String text = new String(data, p, textLen, StandardCharsets.UTF_8); p += textLen;
            String[] states = {"sin leer", "leído", "pendiente", "confirmado", "reintentando", "fallido", "rechazado"};
            String stateText = state < states.length ? states[state] : "desconocido";
            result.add((incoming == 1 ? "↓ de " : "↑ a ") + who + " · " + stateText + (state == 4 ? " (" + tries + " intentos)" : "") + "\n" + text + "\n" + age + " s");
        }
        return result;
    }
}
