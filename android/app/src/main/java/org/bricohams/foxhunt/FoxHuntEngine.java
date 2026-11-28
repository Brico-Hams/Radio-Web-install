package org.bricohams.foxhunt;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * NFC tag read -> game event -> GPS/time -> offline queue. Pure logic (no Android classes) so it is unit tested on the
 * host. It never transmits on RF and never talks to a radio.
 */
final class FoxHuntEngine {
    enum Status { QUEUED, BAD_UID, NO_GAME, UNKNOWN_TAG, GAME_NOT_STARTED, GAME_ENDED, DUPLICATE_TAP }

    static final long DEBOUNCE_MS = 5000;

    static final class Result {
        final Status status;
        final FoxEvent event;
        final boolean timeUnverified, noPosition;
        final String gameId;

        Result(Status status, FoxEvent event, boolean timeUnverified, boolean noPosition, String gameId) {
            this.status = status; this.event = event; this.timeUnverified = timeUnverified; this.noPosition = noPosition; this.gameId = gameId;
        }
    }

    private final String nodeId;
    private final byte[] key;
    private final SeqAllocator seq;
    private final FoxQueue queue;
    private final Map<String, Long> lastTap = new HashMap<>();
    private GameConfig game;

    FoxHuntEngine(String nodeId, byte[] key, SeqAllocator seq, FoxQueue queue) {
        this.nodeId = nodeId; this.key = key.clone(); this.seq = seq; this.queue = queue;
    }

    GameConfig game() { return game; }

    /**
     * Switches the active hunt. Events already queued keep the game they were captured in and still sync; the tag list
     * and the debounce memory belong to the new game. The node sequence is never reset.
     */
    void setGame(GameConfig next) {
        this.game = next;
        lastTap.clear();
    }

    /**
     * @param fix phone fix at the moment of the tap ({@link PhoneFix#NONE} when there is none)
     * @param phoneClockTrusted true only if the OS reports automatic (network) time, which makes the phone clock "net" time
     * @param phoneUtc phone clock, Unix seconds
     * @param uptimeMs monotonic time since boot (SystemClock.elapsedRealtime), also used for debouncing
     */
    synchronized Result onTag(byte[] rawUid, PhoneFix fix, boolean phoneClockTrusted, long phoneUtc, long uptimeMs) throws IOException {
        String uid = FoxEvent.uidFromBytes(rawUid);
        if (uid.isEmpty()) return new Result(Status.BAD_UID, null, false, false, null);
        if (game == null) return new Result(Status.NO_GAME, null, false, false, null);
        String fox = game.foxFor(uid);
        if (fox == null) return new Result(Status.UNKNOWN_TAG, null, false, false, game.gameId);

        long utc = 0;
        int source = FoxEvent.TIME_NONE;
        if (fix.quality() == PhoneFix.GOOD) {
            utc = fix.utcSeconds;
            source = FoxEvent.TIME_GPS;
        } else if (phoneClockTrusted && phoneUtc > 0) {
            utc = phoneUtc;
            source = FoxEvent.TIME_NET;
        }
        if (source != FoxEvent.TIME_NONE) {
            if (game.startsAtUtc != 0 && utc < game.startsAtUtc) return new Result(Status.GAME_NOT_STARTED, null, false, false, game.gameId);
            if (game.endsAtUtc != 0 && utc >= game.endsAtUtc) return new Result(Status.GAME_ENDED, null, false, false, game.gameId);
        }

        Long previous = lastTap.get(uid);
        if (previous != null && uptimeMs >= previous && uptimeMs - previous < DEBOUNCE_MS)
            return new Result(Status.DUPLICATE_TAP, null, false, false, game.gameId);
        lastTap.put(uid, uptimeMs);

        FoxEvent unsigned = new FoxEvent(nodeId, seq.next(), uid, game.player, fox, source, utc, uptimeMs & 0xFFFFFFFFL, "");
        String line = FoxEvent.encodeLine(unsigned, key);
        FoxEvent signed = FoxEvent.decodeLine(line, key);
        boolean pos = fix.hasUsablePosition();
        queue.push(new FoxQueue.Entry(line, signed.eventId(), game.gameId, pos, pos ? fix.lat : 0, pos ? fix.lon : 0, pos ? fix.accuracyM : Float.NaN, source));
        return new Result(Status.QUEUED, signed, source == FoxEvent.TIME_NONE, !pos, game.gameId);
    }
}
