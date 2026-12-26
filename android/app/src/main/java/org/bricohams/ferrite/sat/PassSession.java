package org.bricohams.ferrite.sat;

import java.io.IOException;

/**
 * Drives one satellite pass: acquires CAT priority shortly before AOS, writes Doppler-corrected
 * frequencies with rate/step limits, and always ends in a state where the radio is released to manual
 * control (normal LOS, operator override, BLE loss, refused write or implausible frequency jump).
 * Time is injected through {@link #tick(long)} so the logic is deterministic.
 */
public final class PassSession {
    public enum State { WAITING, TRACKING, DONE, MANUAL, SAFE_LOST, ACQUIRE_DENIED }

    public static final class Config {
        public long acquireLeadMillis = 30_000;
        public long minWriteIntervalMillis = 750;
        public long minStepHz = 100;       // do not write for smaller Doppler changes
        public long maxStepHz = 2_000;     // a larger change between two writes is treated as a fault
        public long maxIdleMillis = 5_000; // refresh even when the change is small
    }

    private final PassPredictor.Pass pass;
    private final DopplerSource predictor;
    private final CatPort cat;
    private final long downHz, upHz;
    private final Config cfg;
    private State state = State.WAITING;
    private boolean acquired;
    private long lastWriteAt = Long.MIN_VALUE, lastRx = -1, lastTx = -1;
    private int writes;
    private String reason = "";

    public PassSession(DopplerSource predictor, PassPredictor.Pass pass, CatPort cat, long downHz, long upHz, Config cfg) {
        if (downHz <= 0 || upHz < 0) throw new IllegalArgumentException("Invalid transponder frequencies");
        this.predictor = predictor; this.pass = pass; this.cat = cat; this.downHz = downHz; this.upHz = upHz; this.cfg = cfg;
    }

    public State state() { return state; }
    public int writes() { return writes; }
    public String reason() { return reason; }
    /** Last frequencies written to the radio, -1 before the first one. */
    public long rxHz() { return lastRx; }
    public long txHz() { return lastTx; }
    public boolean holdsCatPriority() { return acquired; }

    public synchronized void tick(long now) {
        if (state != State.WAITING && state != State.TRACKING) return;
        if (!acquired) {
            if (now < pass.aosMillis - cfg.acquireLeadMillis) return;
            if (now >= pass.losMillis) { finish(State.DONE, "pass already over"); return; }
            if (!cat.acquire()) { state = State.ACQUIRE_DENIED; reason = "CAT priority denied"; return; }
            acquired = true;
        }
        if (now >= pass.losMillis) { finish(State.DONE, "LOS"); return; }
        if (now < pass.aosMillis) return;
        state = State.TRACKING;
        if (lastWriteAt != Long.MIN_VALUE && now - lastWriteAt < cfg.minWriteIntervalMillis) return;
        long rx = predictor.rxHz(downHz, now);
        long tx = upHz == 0 ? 0 : predictor.txHz(upHz, now);
        if (lastRx >= 0) {
            long delta = Math.abs(rx - lastRx);
            if (delta > cfg.maxStepHz) { finish(State.SAFE_LOST, "implausible Doppler jump of " + delta + " Hz"); return; }
            boolean stale = now - lastWriteAt >= cfg.maxIdleMillis;
            if (delta < cfg.minStepHz && Math.abs(tx - lastTx) < cfg.minStepHz && !stale) return;
        }
        try {
            cat.tune(rx, tx);
        } catch (IOException | RuntimeException e) {
            finish(State.SAFE_LOST, "CAT write failed: " + e.getMessage());
            return;
        }
        lastRx = rx; lastTx = tx; lastWriteAt = now; writes++;
    }

    /** BLE/link loss: stop writing and give control back. The radio keeps its last frequency. */
    public synchronized void onLinkLost() {
        if (state == State.WAITING || state == State.TRACKING) finish(State.SAFE_LOST, "link lost");
    }

    /** The operator took manual control; never write again in this session. */
    public synchronized void manualOverride() {
        if (state == State.WAITING || state == State.TRACKING) finish(State.MANUAL, "manual override");
    }

    private void finish(State end, String why) {
        state = end; reason = why;
        if (acquired) { acquired = false; try { cat.release(); } catch (RuntimeException ignored) { } }
    }
}
