package org.bricohams.foxhunt;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/** One hunt: an id, an optional time window (0 = open) and the NFC tags that belong to it, each mapped to a fox label. */
final class GameConfig {
    final String gameId, name, player;
    final long startsAtUtc, endsAtUtc;
    private final Map<String, String> tagToFox;

    GameConfig(String gameId, String name, String player, long startsAtUtc, long endsAtUtc, Map<String, String> tagToFox) {
        if (!gameId.matches("[A-Za-z0-9._-]{1,32}")) throw new IllegalArgumentException("Identificador de partida no válido");
        if (endsAtUtc != 0 && endsAtUtc <= startsAtUtc) throw new IllegalArgumentException("La partida termina antes de empezar");
        this.gameId = gameId; this.name = name; this.player = player; this.startsAtUtc = startsAtUtc; this.endsAtUtc = endsAtUtc;
        Map<String, String> canonical = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : tagToFox.entrySet()) {
            String uid = FoxEvent.normalizeUid(e.getKey());
            if (uid.isEmpty()) throw new IllegalArgumentException("UID de etiqueta no válido: " + e.getKey());
            canonical.put(uid, e.getValue());
        }
        this.tagToFox = Collections.unmodifiableMap(canonical);
    }

    /** Fox label for a normalized UID, or null when the tag is not part of this game (fail closed). */
    String foxFor(String uid) { return tagToFox.get(uid); }
    int tagCount() { return tagToFox.size(); }
}
