package org.bricohams.radiolink;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Versioned local snapshot of radio data. Native Ferrite record bytes are stored verbatim as hex and are
 * the source of truth; callsign/name fields are derived, informational copies re-checked on load.
 */
final class SnapshotCodec {
    static final int SCHEMA = 1;

    private SnapshotCodec() {}

    static final class Snapshot {
        final String vendor, model, firmwareFamily, firmwareVersion;
        final int protocol;
        final long savedAtUtc;
        final int contactsAnnounced, channelsAnnounced;
        final List<RadioRecords.Contact> contacts;
        final List<RadioRecords.Channel> channels;

        Snapshot(String vendor, String model, String firmwareFamily, String firmwareVersion, int protocol, long savedAtUtc,
                 int contactsAnnounced, List<RadioRecords.Contact> contacts, int channelsAnnounced, List<RadioRecords.Channel> channels) {
            this.vendor = vendor; this.model = model; this.firmwareFamily = firmwareFamily; this.firmwareVersion = firmwareVersion;
            this.protocol = protocol; this.savedAtUtc = savedAtUtc;
            this.contactsAnnounced = contactsAnnounced; this.contacts = contacts;
            this.channelsAnnounced = channelsAnnounced; this.channels = channels;
        }

        boolean contactsComplete() { return contacts.size() == contactsAnnounced; }
        boolean channelsComplete() { return channels.size() == channelsAnnounced; }

        /** Template key from the format document: manufacturer/model/firmware-family/version/protocol. */
        String templateKey() {
            return (vendor + "/" + model + "/" + firmwareFamily + "/" + firmwareVersion + "/" + protocol).toLowerCase(Locale.ROOT).replace(' ', '-');
        }
    }

    static String toJson(Snapshot s) {
        try {
            JSONObject root = new JSONObject();
            root.put("schema", SCHEMA);
            root.put("savedAtUtc", s.savedAtUtc);
            root.put("savedAtIso", Instant.ofEpochSecond(s.savedAtUtc).toString());
            JSONObject radio = new JSONObject();
            radio.put("vendor", s.vendor).put("model", s.model).put("firmwareFamily", s.firmwareFamily)
                    .put("firmwareVersion", s.firmwareVersion).put("protocol", s.protocol).put("templateKey", s.templateKey());
            root.put("radio", radio);
            JSONArray contacts = new JSONArray();
            for (RadioRecords.Contact c : s.contacts)
                contacts.put(new JSONObject().put("index", c.index).put("hex", hex(c.raw)).put("callsign", c.callsign).put("name", c.name));
            root.put("contacts", new JSONObject().put("announced", s.contactsAnnounced).put("complete", s.contactsComplete()).put("records", contacts));
            JSONArray channels = new JSONArray();
            for (RadioRecords.Channel c : s.channels)
                channels.put(new JSONObject().put("index", c.index).put("hex", hex(c.raw)).put("name", c.name).put("rxHz", c.rxHz));
            root.put("channels", new JSONObject().put("announced", s.channelsAnnounced).put("complete", s.channelsComplete()).put("records", channels));
            root.put("recordsSha256", digest(s));
            return root.toString(2);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static Snapshot fromJson(String json) {
        try {
            JSONObject root = new JSONObject(json);
            int schema = root.optInt("schema", 0);
            if (schema > SCHEMA) throw new IllegalArgumentException("Copia creada por una versión más nueva (esquema " + schema + "); actualiza la app");
            if (schema < 1) throw new IllegalArgumentException("Esquema de copia desconocido: " + schema);
            // Future schemas migrate here: while (schema < SCHEMA) root = migrate(root, schema++).
            JSONObject radio = root.getJSONObject("radio");
            JSONObject contactsObj = root.getJSONObject("contacts");
            JSONObject channelsObj = root.getJSONObject("channels");
            List<RadioRecords.Contact> contacts = new ArrayList<>();
            JSONArray cArr = contactsObj.getJSONArray("records");
            for (int i = 0; i < cArr.length(); i++) {
                JSONObject o = cArr.getJSONObject(i);
                RadioRecords.Contact c = new RadioRecords.Contact(o.getInt("index"), unhex(o.getString("hex")));
                if (!c.callsign.equals(o.optString("callsign", c.callsign)) || !c.name.equals(o.optString("name", c.name)))
                    throw new IllegalArgumentException("Contacto " + i + ": campos derivados no coinciden con los bytes nativos");
                contacts.add(c);
            }
            List<RadioRecords.Channel> channels = new ArrayList<>();
            JSONArray hArr = channelsObj.getJSONArray("records");
            for (int i = 0; i < hArr.length(); i++) {
                JSONObject o = hArr.getJSONObject(i);
                channels.add(new RadioRecords.Channel(o.getInt("index"), unhex(o.getString("hex"))));
            }
            Snapshot s = new Snapshot(radio.getString("vendor"), radio.getString("model"), radio.getString("firmwareFamily"),
                    radio.getString("firmwareVersion"), radio.getInt("protocol"), root.getLong("savedAtUtc"),
                    contactsObj.getInt("announced"), contacts, channelsObj.getInt("announced"), channels);
            if (!digest(s).equals(root.getString("recordsSha256"))) throw new IllegalArgumentException("La copia local está dañada (hash de registros no coincide)");
            return s;
        } catch (JSONException e) {
            throw new IllegalArgumentException("Copia local no válida: " + e.getMessage(), e);
        }
    }

    private static String digest(Snapshot s) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            for (RadioRecords.Contact c : s.contacts) { md.update((byte) 'C'); md.update(c.raw); }
            for (RadioRecords.Channel c : s.channels) { md.update((byte) 'H'); md.update((byte) c.raw.length); md.update(c.raw); }
            return hex(md.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte v : b) sb.append(Character.forDigit((v >> 4) & 15, 16)).append(Character.forDigit(v & 15, 16));
        return sb.toString();
    }

    static byte[] unhex(String h) {
        if ((h.length() & 1) != 0 || !h.matches("[0-9a-f]*")) throw new IllegalArgumentException("Hex no válido");
        byte[] out = new byte[h.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(h.substring(2 * i, 2 * i + 2), 16);
        return out;
    }
}
