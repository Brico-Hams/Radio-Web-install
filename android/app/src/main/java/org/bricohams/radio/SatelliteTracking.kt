package org.bricohams.radio

class SatelliteTracking(
    private val target: (Long) -> SatelliteTarget,
    private val tune: (Long, () -> Boolean) -> CatState,
    private val clock: () -> Long = System::currentTimeMillis,
    private val monotonic: () -> Long = { System.nanoTime() / 1_000_000 },
    /** Used instead of [tune] when the target carries an uplink (CAT RX v2); null keeps RX-only tracking. */
    private val tuneWithUplink: ((Long, Long, () -> Boolean) -> CatState)? = null
) {
    @Volatile var active = true
        private set
    /** Last radio state, with [CatState.uplinkReason] telling whether the uplink was sent. */
    @Volatile var lastState: CatState? = null
        private set
    private var lastUtc: Long? = null
    private var lastElapsed: Long? = null
    fun cancel() { active = false }
    fun step(): SatelliteTarget? {
        checkUi(active) { UiText(R.string.err_tracking_cancelled) }
        try {
            val now = clock()
            val elapsed = monotonic()
            val oldUtc = lastUtc
            val oldElapsed = lastElapsed
            if (oldUtc != null && oldElapsed != null) {
                requireUi(now > oldUtc && now - oldUtc <= 2000 && elapsed > oldElapsed &&
                    elapsed - oldElapsed <= 2000 && kotlin.math.abs((now - oldUtc) - (elapsed - oldElapsed)) <= 500) {
                    UiText(R.string.err_tracking_clock)
                }
            }
            val next = target(now)
            checkUi(active) { UiText(R.string.err_tracking_cancelled_before_set) }
            lastUtc = now; lastElapsed = elapsed
            val state = if (next.uplink10Hz > 0 && tuneWithUplink != null) tuneWithUplink.invoke(next.frequency10Hz, next.uplink10Hz) { active }
                else tune(next.frequency10Hz) { active }
            lastState = state
            if (!active) return null
            requireUi(clock() - now in 0..1999 && monotonic() - elapsed in 0..1999) { UiText(R.string.err_cat_response_late) }
            // While keyed the radio holds its frequencies (half duplex): the step is reported but nothing was changed.
            if (state.keyed && state.uplinkReason == UplinkReason.KEYED) return next
            requireUi(state.active && state.remote && !state.pending && state.frequency10Hz == next.frequency10Hz) {
                UiText(R.string.err_doppler_unconfirmed)
            }
            return next
        } catch (error: Exception) {
            active = false
            throw error
        }
    }
}

/**
 * Decides whether a failed step ends the pass. A lost or late answer is asked again for [WAIT_MS] and a radio that is only out of
 * SAT RX is waited for until [losMs]; anything else (the pass itself, a rejected frequency, a closed port) ends it at once.
 */
class TrackingPatience(private val losMs: Long, private val clock: () -> Long = System::currentTimeMillis) {
    private var lastGood = clock()
    fun good() { lastGood = clock() }
    fun mayRetry(error: Exception): Boolean {
        val now = clock()
        if (now >= losMs) return false
        if (error is CatNotArmedException) { lastGood = now; return true }
        return now - lastGood < WAIT_MS && (error is java.io.IOException || (error as? LocalizedError)?.text?.id in TRANSIENT)
    }
    companion object {
        const val WAIT_MS = 10_000L
        private val TRANSIENT = setOf(R.string.err_tracking_clock, R.string.err_cat_response_late, R.string.err_doppler_unconfirmed,
            R.string.err_cat_change_unconfirmed, R.string.err_cat_left_sat_rx)
    }
}
