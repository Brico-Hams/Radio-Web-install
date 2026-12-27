package org.bricohams.foxhunt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class FoxHuntTest {
    private static final byte[] KEY = new byte[32];
    private static final String NODE = "A1B2C3D4E5F6";
    private static final byte[] TAG_A = {0x04, (byte) 0xA2, 0x3B, 0x1C};
    private static final byte[] TAG_X = {0x04, 0x11, 0x22, 0x33};

    static {
        for (int i = 0; i < 32; i++) KEY[i] = (byte) (i + 1);
    }

    // Lines produced by the beacon's reference foxcore.cpp (compiled with g++; see _copilot_runs/r2-radicodex/foxgolden).
    private static final String G_PLAIN = "FHE1,A1B2C3D4E5F6,1,NFC,04:A2:3B:1C,EA4XYZ,F1,1,1788000000,123456,1ec10b8f902abb5ac5848ab149f28e2c";
    private static final String G_SPECIAL = "FHE1,A1B2C3D4E5F6,2,NFC,04:A2:3B:1C,Ana%2C %22EA5%22%7Cx%3By,MOE,1,1788000000,123456,c25255afca313dffc9df11323c00ff64";
    private static final String G_NOTIME = "FHE1,A1B2C3D4E5F6,17,NFC,04:A2:3B:1C:55:66:77,EA4XYZ,F1,0,0,5,877204143cd3dd580f46d2597957b0d1";
    private static final String G_NET = "FHE1,A1B2C3D4E5F6,4294967295,NFC,04:A2:3B:1C:55:66:77:88:99:AA,Jos%C3%A9,F2,2,1788000100,4294967295,9f740d5be96968aca7a5d63c50d87120";

    private static final PhoneFix GOOD = new PhoneFix(true, true, 40.4, -3.7, 1788000000L, 8f, 500);
    private static final PhoneFix POOR = new PhoneFix(true, false, 40.4, -3.7, 1788000000L, 90f, 500);

    private static class MemSeq implements SeqAllocator.Persist {
        long saved;
        int saves;
        public long load() { return saved; }
        public void save(long v) { saved = v; saves++; }
    }

    private static GameConfig game(String id, long start, long end, String... uidFox) {
        Map<String, String> m = new LinkedHashMap<>();
        for (int i = 0; i < uidFox.length; i += 2) m.put(uidFox[i], uidFox[i + 1]);
        return new GameConfig(id, "Test", "EA4XYZ", start, end, m);
    }

    private static FoxHuntEngine engine(MemSeq p, FoxQueue q) throws IOException {
        FoxHuntEngine e = new FoxHuntEngine(NODE, KEY, new SeqAllocator(p), q);
        e.setGame(game("g1", 0, 0, "04:A2:3B:1C", "F1"));
        return e;
    }

    @Test public void goldenLinesMatchReferenceImplementation() {
        assertEquals(G_PLAIN, FoxEvent.encodeLine(new FoxEvent(NODE, 1, "04:A2:3B:1C", "EA4XYZ", "F1", 1, 1788000000L, 123456, ""), KEY));
        assertEquals(G_SPECIAL, FoxEvent.encodeLine(new FoxEvent(NODE, 2, "04:A2:3B:1C", "Ana, \"EA5\"|x;y", "MOE", 1, 1788000000L, 123456, ""), KEY));
        assertEquals(G_NOTIME, FoxEvent.encodeLine(new FoxEvent(NODE, 17, "04:A2:3B:1C:55:66:77", "EA4XYZ", "F1", 0, 0, 5, ""), KEY));
        assertEquals(G_NET, FoxEvent.encodeLine(new FoxEvent(NODE, 4294967295L, "04:A2:3B:1C:55:66:77:88:99:AA", "Jos\u00e9", "F2", 2, 1788000100L, 4294967295L, ""), KEY));
        for (String g : new String[] {G_PLAIN, G_SPECIAL, G_NOTIME, G_NET}) assertNotNull(FoxEvent.decodeLine(g, KEY));
        assertEquals("Ana, \"EA5\"|x;y", FoxEvent.decodeLine(G_SPECIAL, KEY).player);
    }

    @Test public void tamperedOrWrongKeyLinesAreRejected() {
        assertNull(FoxEvent.decodeLine(G_PLAIN.replace(",F1,", ",F2,"), KEY));
        byte[] other = KEY.clone();
        other[0] ^= 1;
        assertNull(FoxEvent.decodeLine(G_PLAIN, other));
        assertNull(FoxEvent.decodeLine(G_PLAIN + ",x", null));
        assertNull(FoxEvent.decodeLine("FHE1,a1b2c3d4e5f6,1,NFC,04:A2:3B:1C,EA4XYZ,F1,1,1788000000,123456,1ec10b8f902abb5ac5848ab149f28e2c", null));
    }

    @Test public void unknownTagIsRejectedAndNotQueued() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine e = engine(new MemSeq(), q);
        FoxHuntEngine.Result r = e.onTag(TAG_X, GOOD, true, 1788000000L, 1000);
        assertEquals(FoxHuntEngine.Status.UNKNOWN_TAG, r.status);
        assertEquals(0, q.size());
        assertEquals(FoxHuntEngine.Status.BAD_UID, e.onTag(new byte[] {1, 2}, GOOD, true, 1788000000L, 1000).status);
    }

    @Test public void noGameFailsClosed() throws IOException {
        FoxHuntEngine e = new FoxHuntEngine(NODE, KEY, new SeqAllocator(new MemSeq()), new FoxQueue(10));
        assertEquals(FoxHuntEngine.Status.NO_GAME, e.onTag(TAG_A, GOOD, true, 1788000000L, 1000).status);
    }

    @Test public void goodFixGivesGpsTimeAndPosition() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine.Result r = engine(new MemSeq(), q).onTag(TAG_A, GOOD, false, 0, 1000);
        assertEquals(FoxHuntEngine.Status.QUEUED, r.status);
        assertEquals(FoxEvent.TIME_GPS, r.event.timeSource);
        assertEquals(1788000000L, r.event.utcSeconds);
        assertFalse(r.noPosition);
        assertTrue(q.all().get(0).hasPosition);
        assertEquals("F1", r.event.fox);
    }

    @Test public void noFixIsStillQueuedWithUnverifiedTime() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine.Result r = engine(new MemSeq(), q).onTag(TAG_A, PhoneFix.NONE, false, 1788000050L, 1000);
        assertEquals(FoxHuntEngine.Status.QUEUED, r.status);
        assertEquals(FoxEvent.TIME_NONE, r.event.timeSource);
        assertEquals(0, r.event.utcSeconds);
        assertTrue(r.timeUnverified);
        assertTrue(r.noPosition);
        assertFalse(q.all().get(0).hasPosition);
    }

    @Test public void trustedPhoneClockIsAdvisoryNetTime() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine.Result r = engine(new MemSeq(), q).onTag(TAG_A, POOR, true, 1788000050L, 1000);
        assertEquals(FoxEvent.TIME_NET, r.event.timeSource);
        assertEquals(1788000050L, r.event.utcSeconds);
    }

    @Test public void duplicateTapIsDebouncedAndSequenceNeverRepeats() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine e = engine(new MemSeq(), q);
        assertEquals(FoxHuntEngine.Status.QUEUED, e.onTag(TAG_A, GOOD, true, 0, 1000).status);
        assertEquals(FoxHuntEngine.Status.DUPLICATE_TAP, e.onTag(TAG_A, GOOD, true, 0, 2000).status);
        assertEquals(1, q.size());
        FoxHuntEngine.Result later = e.onTag(TAG_A, GOOD, true, 0, 1000 + FoxHuntEngine.DEBOUNCE_MS);
        assertEquals(2, later.event.seq);
        assertEquals(2, q.size());
    }

    @Test public void queueIsIdempotentByEventId() {
        FoxQueue q = new FoxQueue(10);
        FoxQueue.Entry e = new FoxQueue.Entry(G_PLAIN, NODE + ":1", "g1", false, 0, 0, Float.NaN, 1);
        assertTrue(q.push(e));
        assertFalse(q.push(new FoxQueue.Entry(G_PLAIN, NODE + ":1", "g1", false, 0, 0, Float.NaN, 1)));
        assertFalse(q.push(new FoxQueue.Entry("garbage", "x:1", "g1", false, 0, 0, Float.NaN, 1)));
        assertEquals(1, q.size());
    }

    @Test public void queueIsBoundedAndCountsDrops() throws IOException {
        FoxQueue q = new FoxQueue(2);
        FoxHuntEngine e = engine(new MemSeq(), q);
        for (int i = 0; i < 4; i++) e.onTag(TAG_A, GOOD, true, 0, 1000 + i * 10_000L);
        assertEquals(2, q.size());
        assertEquals(2, q.dropped());
        assertEquals(3, q.all().get(0).eventId.endsWith(":3") ? 3 : -1);
    }

    @Test public void queueSurvivesPersistence() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine e = engine(new MemSeq(), q);
        e.onTag(TAG_A, GOOD, true, 0, 1000);
        q.all().get(0).attempts = 3;
        FoxQueue back = FoxQueue.fromJson(q.toJson(), 10);
        assertEquals(1, back.size());
        FoxQueue.Entry b = back.all().get(0);
        assertEquals(q.all().get(0).line, b.line);
        assertEquals(3, b.attempts);
        assertTrue(b.hasPosition);
        assertEquals(40.4, b.lat, 1e-9);
    }

    @Test public void reloadedQueueIsNotBlockedByTheUptimeOfAnEarlierBoot() throws IOException {
        FoxQueue q = new FoxQueue(10);
        engine(new MemSeq(), q).onTag(TAG_A, GOOD, true, 0, 1000);
        long fiveDays = 5L * 24 * 3600 * 1000;
        FoxSyncer.sync(q, body -> { throw new IOException("offline"); }, fiveDays);
        FoxQueue back = FoxQueue.fromJson(q.toJson(), 10);
        FoxSyncer.Report r = FoxSyncer.sync(back, body -> new FoxSyncer.Response(200, "{\"status\":\"stored\"}"), 60_000);
        assertEquals(1, r.acked);
        assertEquals(0, back.size());
    }

    @Test public void sequenceReservesBlocksAndNeverReusesAfterRestart() throws IOException {
        MemSeq p = new MemSeq();
        SeqAllocator a = new SeqAllocator(p);
        assertEquals(1, a.next());
        assertEquals(2, a.next());
        assertEquals(1, p.saves);
        assertEquals(SeqAllocator.BLOCK, p.saved);
        assertEquals(SeqAllocator.BLOCK + 1, new SeqAllocator(p).next());
    }

    @Test public void gameChangeKeepsPendingEventsAndSequence() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine e = engine(new MemSeq(), q);
        e.onTag(TAG_A, GOOD, true, 0, 1000);
        e.setGame(game("g2", 0, 0, "04:11:22:33", "F9"));
        assertEquals(FoxHuntEngine.Status.UNKNOWN_TAG, e.onTag(TAG_A, GOOD, true, 0, 20_000).status);
        FoxHuntEngine.Result r = e.onTag(TAG_X, GOOD, true, 0, 21_000);
        assertEquals("F9", r.event.fox);
        assertEquals(2, r.event.seq);
        assertEquals("g1", q.all().get(0).gameId);
        assertEquals("g2", q.all().get(1).gameId);
    }

    @Test public void gameWindowIsEnforcedOnlyWithTrustedTime() throws IOException {
        FoxQueue q = new FoxQueue(10);
        FoxHuntEngine e = engine(new MemSeq(), q);
        e.setGame(game("g3", 1788000100L, 1788000200L, "04:A2:3B:1C", "F1"));
        assertEquals(FoxHuntEngine.Status.GAME_NOT_STARTED, e.onTag(TAG_A, GOOD, true, 0, 1000).status);
        PhoneFix late = new PhoneFix(true, true, 40.4, -3.7, 1788000300L, 8f, 500);
        assertEquals(FoxHuntEngine.Status.GAME_ENDED, e.onTag(TAG_A, late, true, 0, 1000).status);
        assertEquals(FoxHuntEngine.Status.QUEUED, e.onTag(TAG_A, PhoneFix.NONE, false, 0, 1000).status);
    }

    private static class Script implements FoxSyncer.Transport {
        final List<FoxSyncer.Response> replies = new ArrayList<>();
        final List<String> bodies = new ArrayList<>();
        boolean offline;

        public FoxSyncer.Response post(String body) throws IOException {
            if (offline) throw new IOException("offline");
            bodies.add(body);
            return replies.isEmpty() ? new FoxSyncer.Response(200, "{\"status\":\"stored\"}") : replies.remove(0);
        }
    }

    private FoxQueue filled(int n) throws IOException {
        FoxQueue q = new FoxQueue(50);
        FoxHuntEngine e = engine(new MemSeq(), q);
        for (int i = 0; i < n; i++) e.onTag(TAG_A, GOOD, true, 0, 1000 + i * 10_000L);
        return q;
    }

    @Test public void syncSendsOldestFirstAndAcksStoredAndDuplicate() throws IOException {
        FoxQueue q = filled(2);
        Script t = new Script();
        t.replies.add(new FoxSyncer.Response(200, "{\"status\":\"duplicate\"}"));
        FoxSyncer.Report r = FoxSyncer.sync(q, t, 0);
        assertEquals(2, r.acked);
        assertEquals(1, r.duplicates);
        assertEquals(0, q.size());
        assertTrue(t.bodies.get(0).contains("\"seq\":1,"));
        assertTrue(t.bodies.get(1).contains("\"seq\":2,"));
        assertTrue(t.bodies.get(0).contains("\"line\":\"FHE1,"));
    }

    @Test public void offlineKeepsEventsAndBacksOffThenRetriesSuccessfully() throws IOException {
        FoxQueue q = filled(2);
        Script t = new Script();
        t.offline = true;
        FoxSyncer.Report r = FoxSyncer.sync(q, t, 1000);
        assertEquals(0, r.acked);
        assertTrue(r.stoppedByFailure);
        assertEquals(2, q.size());
        FoxQueue.Entry first = q.all().get(0);
        assertEquals(1, first.attempts);
        assertEquals(1000 + FoxSyncer.BACKOFF_BASE_MS, first.nextAttemptMs);

        t.offline = false;
        assertEquals(0, FoxSyncer.sync(q, t, 2000).acked);
        assertTrue(t.bodies.isEmpty());
        assertEquals(2, FoxSyncer.sync(q, t, 1000 + FoxSyncer.BACKOFF_BASE_MS).acked);
        assertEquals(0, q.size());
    }

    @Test public void backoffIsCapped() throws IOException {
        FoxQueue q = filled(1);
        Script t = new Script();
        t.offline = true;
        long now = 0;
        for (int i = 0; i < 20; i++) {
            now = q.all().get(0).nextAttemptMs;
            FoxSyncer.sync(q, t, now);
        }
        assertEquals(FoxSyncer.BACKOFF_MAX_MS, q.all().get(0).nextAttemptMs - now);
    }

    @Test public void serverErrorKeepsEventAndOrder() throws IOException {
        FoxQueue q = filled(2);
        Script t = new Script();
        t.replies.add(new FoxSyncer.Response(503, ""));
        FoxSyncer.Report r = FoxSyncer.sync(q, t, 0);
        assertEquals(0, r.acked);
        assertEquals(1, t.bodies.size());
        assertEquals(2, q.size());
    }

    @Test public void permanentlyRefusedEventIsParkedAndDoesNotBlockTheRest() throws IOException {
        FoxQueue q = filled(2);
        Script t = new Script();
        long now = 0;
        for (int i = 0; i < FoxSyncer.MAX_REJECTIONS; i++) {
            t.replies.add(new FoxSyncer.Response(400, "{\"error\":\"bad\"}"));
            FoxSyncer.sync(q, t, now);
            now = q.all().get(0).nextAttemptMs;
        }
        assertTrue(q.all().get(0).stuck);
        // the 5th refusal parks the first event and the same run already delivered the second one
        assertEquals(1, q.size());
        assertEquals(0, q.pending().size());
        assertEquals(0, FoxSyncer.sync(q, t, now).acked);
    }

    @Test public void unexpected200BodyIsNotAnAck() throws IOException {
        FoxQueue q = filled(1);
        Script t = new Script();
        t.replies.add(new FoxSyncer.Response(200, "<html>captive portal</html>"));
        assertEquals(0, FoxSyncer.sync(q, t, 0).acked);
        assertEquals(1, q.size());
    }
}
