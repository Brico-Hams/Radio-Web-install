package org.bricohams.radiolink;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * APRS message framing helpers (APRS 1.0.1 chapter 14 "Messages"). The Ferrite Link MSG_SEND payload is
 * not this wire body: the radio builds the AX.25 frame itself. This class only gives the operator a
 * faithful preview and validates the limits that the radio accepts.
 */
final class AprsFrame {
    static final int MAX_TEXT = 67;
    static final int ADDRESSEE_WIDTH = 9;

    private AprsFrame() {}

    static String normalizeAddressee(String to) {
        String t = to.trim().toUpperCase(Locale.ROOT);
        if (!t.matches("[A-Z0-9-]{1,9}")) throw new IllegalArgumentException("Indicativo APRS no válido");
        return t;
    }

    static void checkText(String text) {
        byte[] bytes = text.getBytes(StandardCharsets.US_ASCII);
        if (bytes.length < 1 || bytes.length > MAX_TEXT || !text.matches("[\\x20-\\x7E]+") || text.contains("|") || text.contains("~") || text.contains("{"))
            throw new IllegalArgumentException("El texto APRS debe tener 1-67 caracteres imprimibles; no uses |, ~ ni {");
    }

    /** Information field of an APRS message: ":ADDRESSEE:text{id}" with the addressee padded to nine characters. */
    static String infoField(String to, String text, Integer messageId) {
        String addressee = normalizeAddressee(to);
        checkText(text);
        StringBuilder sb = new StringBuilder(":").append(addressee);
        while (sb.length() < 1 + ADDRESSEE_WIDTH) sb.append(' ');
        sb.append(':').append(text);
        if (messageId != null) {
            if (messageId < 0 || messageId > 99999) throw new IllegalArgumentException("ID de mensaje APRS: 0-99999");
            sb.append('{').append(messageId);
        }
        return sb.toString();
    }

    /** Parsed message info field. */
    static final class Message {
        final String addressee, text, id; // id is null when absent
        Message(String addressee, String text, String id) { this.addressee = addressee; this.text = text; this.id = id; }
    }

    static Message parseInfoField(String info) {
        if (info.length() < 11 || info.charAt(0) != ':' || info.charAt(10) != ':') throw new IllegalArgumentException("Campo de mensaje APRS no válido");
        String addressee = info.substring(1, 10).trim();
        String body = info.substring(11);
        String id = null;
        int brace = body.lastIndexOf('{');
        if (brace >= 0) {
            id = body.substring(brace + 1);
            if (!id.matches("[A-Za-z0-9]{1,5}")) throw new IllegalArgumentException("ID de mensaje APRS no válido");
            body = body.substring(0, brace);
        }
        return new Message(addressee, body, id);
    }

    /** Ack/reject bodies "ackNNN" and "rejNNN" that answer a message id. */
    static String ackBody(String to, String id) { return infoField(to, "ack" + id, null); }
}
