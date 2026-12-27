package org.bricohams.foxhunt;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Offline queue of signed events. Idempotent by eventId, bounded, ordered oldest first. An event leaves the queue only
 * when the server acknowledges it (stored or duplicate); events the server keeps refusing are parked as stuck so they
 * never block the rest. Position and game id are local metadata: the FHE1 contract does not carry them.
 */
final class FoxQueue {
    static final int SCHEMA = 1;

    static final class Entry {
        final String line, eventId, gameId;
        final boolean hasPosition;
        final double lat, lon;
        final float accuracyM;
        final int timeSource;
        int attempts;
        long nextAttemptMs;
        boolean stuck;

        Entry(String line, String eventId, String gameId, boolean hasPosition, double lat, double lon, float accuracyM, int timeSource) {
            this.line = line; this.eventId = eventId; this.gameId = gameId; this.hasPosition = hasPosition;
            this.lat = lat; this.lon = lon; this.accuracyM = accuracyM; this.timeSource = timeSource;
        }
    }

    private final List<Entry> entries = new ArrayList<>();
    private final int maxEntries;
    private int dropped;

    FoxQueue(int maxEntries) { this.maxEntries = maxEntries; }

    /** False when the line is malformed or the eventId is already queued (idempotent). */
    boolean push(Entry e) {
        if (FoxEvent.decodeLine(e.line, null) == null) return false;
        for (Entry o : entries) if (o.eventId.equals(e.eventId)) return false;
        entries.add(e);
        while (entries.size() > maxEntries) { entries.remove(0); dropped++; }
        return true;
    }

    /** Entries still to send, oldest first (stuck ones excluded). */
    List<Entry> pending() {
        List<Entry> out = new ArrayList<>();
        for (Entry e : entries) if (!e.stuck) out.add(e);
        return out;
    }

    List<Entry> all() { return new ArrayList<>(entries); }
    int size() { return entries.size(); }
    int dropped() { return dropped; }

    boolean ack(String eventId) {
        for (int i = 0; i < entries.size(); i++) if (entries.get(i).eventId.equals(eventId)) { entries.remove(i); return true; }
        return false;
    }

    String toJson() {
        try {
            JSONArray arr = new JSONArray();
            for (Entry e : entries) {
                JSONObject o = new JSONObject().put("line", e.line).put("eventId", e.eventId).put("gameId", e.gameId)
                        .put("hasPosition", e.hasPosition).put("timeSource", e.timeSource)
                        .put("attempts", e.attempts).put("stuck", e.stuck);
                if (e.hasPosition) o.put("lat", e.lat).put("lon", e.lon).put("accuracyM", (double) e.accuracyM);
                arr.put(o);
            }
            return new JSONObject().put("schema", SCHEMA).put("dropped", dropped).put("entries", arr).toString();
        } catch (JSONException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** Loads a persisted queue; entries that no longer parse are discarded and counted in {@link #dropped()}. */
    static FoxQueue fromJson(String json, int maxEntries) {
        try {
            JSONObject root = new JSONObject(json);
            if (root.optInt("schema", 0) != SCHEMA) throw new IllegalArgumentException("Esquema de cola Fox Hunt no soportado");
            FoxQueue q = new FoxQueue(maxEntries);
            q.dropped = root.optInt("dropped", 0);
            JSONArray arr = root.getJSONArray("entries");
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                Entry e = new Entry(o.getString("line"), o.getString("eventId"), o.getString("gameId"), o.getBoolean("hasPosition"),
                        o.optDouble("lat", 0), o.optDouble("lon", 0), (float) o.optDouble("accuracyM", Double.NaN), o.getInt("timeSource"));
                // nextAttemptMs counts from boot, so a saved value means nothing after a restart: a reloaded event may be sent at once.
                e.attempts = o.getInt("attempts"); e.stuck = o.getBoolean("stuck");
                FoxEvent parsed = FoxEvent.decodeLine(e.line, null);
                if (parsed == null || !parsed.eventId().equals(e.eventId) || !q.push(e)) q.dropped++;
            }
            return q;
        } catch (JSONException ex) {
            throw new IllegalArgumentException("Cola Fox Hunt no válida: " + ex.getMessage(), ex);
        }
    }
}
