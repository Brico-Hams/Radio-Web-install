package org.bricohams.foxhunt;

import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Idempotent sync to the BricoHams backend over the HTTP bridge of SERVER_API.md: {@code POST /api/foxhunt/events}
 * with the event JSON; {@code 200 {"status":"stored"|"duplicate"}} acknowledges. Events go oldest first, one at a time.
 * A transient failure stops the run (order is kept) and backs off; a 400 parks the event after a few tries so a
 * permanently refused event never blocks the rest.
 */
final class FoxSyncer {
    static final int MAX_REJECTIONS = 5;
    static final long BACKOFF_BASE_MS = 5_000, BACKOFF_MAX_MS = 300_000;

    interface Transport {
        Response post(String jsonBody) throws IOException;
    }

    static final class Response {
        final int status;
        final String body;

        Response(int status, String body) { this.status = status; this.body = body; }
    }

    static final class Report {
        int acked, duplicates, parked, retryLater;
        long nextAttemptMs;
        boolean stoppedByFailure;
    }

    static Report sync(FoxQueue queue, Transport transport, long nowMs) {
        Report r = new Report();
        for (FoxQueue.Entry e : queue.pending()) {
            if (nowMs < e.nextAttemptMs) { r.stoppedByFailure = true; r.retryLater++; r.nextAttemptMs = e.nextAttemptMs; break; }
            FoxEvent ev = FoxEvent.decodeLine(e.line, null);
            if (ev == null) { e.stuck = true; r.parked++; continue; }
            Response resp;
            try {
                resp = transport.post(FoxEvent.toJson(ev, e.line));
            } catch (IOException io) {
                fail(e, nowMs, r);
                break;
            }
            String verdict = resp.status == 200 ? verdict(resp.body) : null;
            if (verdict != null) {
                queue.ack(e.eventId);
                r.acked++;
                if (verdict.equals("duplicate")) r.duplicates++;
            } else if (resp.status == 400) {
                if (e.attempts + 1 >= MAX_REJECTIONS) { e.attempts++; e.stuck = true; r.parked++; continue; }
                fail(e, nowMs, r);
                break;
            } else {
                fail(e, nowMs, r);
                break;
            }
        }
        return r;
    }

    private static void fail(FoxQueue.Entry e, long nowMs, Report r) {
        e.attempts++;
        long delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS << Math.min(e.attempts - 1, 6));
        e.nextAttemptMs = nowMs + delay;
        r.stoppedByFailure = true;
        r.retryLater++;
        r.nextAttemptMs = e.nextAttemptMs;
    }

    private static String verdict(String body) {
        try {
            String s = new JSONObject(body).optString("status", "");
            return s.equals("stored") || s.equals("duplicate") ? s : null;
        } catch (JSONException ex) {
            return null;
        }
    }
}
