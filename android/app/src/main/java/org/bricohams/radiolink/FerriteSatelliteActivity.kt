package org.bricohams.radiolink

import android.app.AlertDialog
import android.content.Intent
import android.text.InputType
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import org.bricohams.ferrite.sat.DopplerSource
import org.bricohams.ferrite.sat.PassPredictor
import org.bricohams.ferrite.sat.PassSession
import org.bricohams.radio.LocalizedArgumentException
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.ObserverPosition
import org.bricohams.radio.OrbitalEngine
import org.bricohams.radio.PhoneLocation
import org.bricohams.radio.ProfileActivity
import org.bricohams.radio.ProfileRadio
import org.bricohams.radio.ProfileStore
import org.bricohams.radio.R
import org.bricohams.radio.SatelliteOrbit
import org.bricohams.radio.SatelliteStore
import org.bricohams.radio.Tle
import org.bricohams.radio.UiText
import org.bricohams.radio.errorText
import java.io.File
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Satellite passes and Doppler for the Ferrite radio. CAT control (frequency writes through the SLOT request) is offered only
 * while the Ferrite profile is active, needs an explicit confirmation, never keys the transmitter and always ends released
 * (end of pass, stop button, link loss, screen closed, refused or implausible write). Orbits come from the same SGP4 engine as
 * the pass list; it belongs to [worker], the only thread that may touch it.
 */
class FerriteSatelliteActivity : FerriteScreen() {
    companion object {
        /** A pass chosen in the satellite screen: three TLE lines and the frequencies in Hz. */
        const val EXTRA_TLE = "ferrite-tle"
        const val EXTRA_DOWN = "ferrite-down"
        const val EXTRA_UP = "ferrite-up"
        const val EXTRA_LOS = "ferrite-los"
        private fun mhz(hz: Long) = String.format(Locale.ROOT, "%.6f", hz / 1e6)
        /** Up to 48 h, but never past the seven days for which orbital elements are valid. */
        fun passWindowHours(epoch: Long, now: Long): Int = ((epoch + 7 * 86_400_000L - now) / 3_600_000L).coerceIn(1L, 48L).toInt()
    }
    override val titleRes = R.string.ferrite_sat_title
    override val helpRes = R.string.ferrite_sat_help
    override val tipKey = "screen_ferrite_sat"

    private lateinit var tleBox: android.widget.EditText
    private lateinit var latEdit: android.widget.EditText
    private lateinit var lonEdit: android.widget.EditText
    private lateinit var downEdit: android.widget.EditText
    private lateinit var upEdit: android.widget.EditText
    private lateinit var passList: LinearLayout
    private lateinit var trackState: TextView
    private var engine: OrbitalEngine? = null // worker only
    private var search = 0
    private var predictor: DopplerSource? = null
    private var chosen: PassPredictor.Pass? = null
    @Volatile private var pass: PassSession? = null
    /** Gives the followed session its previous close listener back (the link screen's). */
    private var restoreClosed: (() -> Unit)? = null
    private var cat: FerriteCatPort? = null
    private var chosenText: TextView? = null
    private val ferriteActive get() = ProfileStore.load(this).radio == ProfileRadio.RT950_FERRITE

    private val tick = object : Runnable {
        override fun run() {
            val current = pass
            if (current != null) {
                if (!worker.isShutdown) worker.execute { 
                    current.tick(System.currentTimeMillis())
                    val over = current.state() != PassSession.State.WAITING && current.state() != PassSession.State.TRACKING
                    ui.post { showTrack(current); if (over && pass === current) stopFollowing() }
                }
                ui.postDelayed(this, 500)
            }
        }
    }

    override fun buildContent() {
        val observer = getSharedPreferences("satellite-observer", MODE_PRIVATE)
        section(R.string.ferrite_sat_section_input, R.string.ferrite_sat_help_input) { card ->
            note(card, R.string.ferrite_sat_tle_note)
            button(card, R.string.ferrite_sat_pick, true) { pickSatellite() }
            tleBox = field(card, R.string.ferrite_sat_tle, intent.getStringExtra(EXTRA_TLE) ?: "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
            val decimal = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
            latEdit = field(card, R.string.ferrite_sat_lat, observer.getString("latitude", "") ?: "", decimal)
            lonEdit = field(card, R.string.ferrite_sat_lon, observer.getString("longitude", "") ?: "", decimal)
            button(card, R.string.next_pass_set_location) { startActivity(Intent(this, ProfileActivity::class.java)) }
            downEdit = field(card, R.string.ferrite_sat_down, intent.getLongExtra(EXTRA_DOWN, 0L).let { if (it > 0) mhz(it) else "" }, decimal)
            upEdit = field(card, R.string.ferrite_sat_up, intent.getLongExtra(EXTRA_UP, 0L).let { if (it > 0) mhz(it) else "0" }, decimal)
            button(card, R.string.ferrite_sat_compute) { compute() }
            passList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(passList)
        }
        section(R.string.ferrite_sat_section_radio, R.string.ferrite_sat_help_radio) { card ->
            note(card, if (ferriteActive) R.string.ferrite_sat_cat_note else R.string.ferrite_sat_cat_profile)
            chosenText = live(card)
            trackState = live(card)
            button(card, R.string.ferrite_sat_follow, true) { confirmFollow() }
            button(card, R.string.ferrite_sat_stop) { stopFollowing() }
            note(card, R.string.ferrite_sat_list_note)
            button(card, R.string.ferrite_sat_send_fm, true) { sendCatalogue() }
            button(card, R.string.ferrite_sat_send_list) { sendToRadio() }
        }
        if (tleBox.text.isNotBlank()) compute()
    }

    /** Blank coordinates take the profile/observer position, which may have just been saved, or the last phone position. */
    override fun onResume() {
        super.onResume()
        if (latEdit.text.isNotBlank() || lonEdit.text.isNotBlank()) return
        val observer = getSharedPreferences("satellite-observer", MODE_PRIVATE)
        val lat = observer.getString("latitude", null)
        val lon = observer.getString("longitude", null)
        if (!lat.isNullOrBlank() && !lon.isNullOrBlank()) { latEdit.setText(lat); lonEdit.setText(lon) }
        else PhoneLocation.loadLast(this)?.let {
            latEdit.setText(String.format(Locale.ROOT, "%.5f", it.latitude))
            lonEdit.setText(String.format(Locale.ROOT, "%.5f", it.longitude))
        }
    }

    override fun onDestroy() {
        if (!worker.isShutdown) worker.execute { engine?.close(); engine = null }
        super.onDestroy()
    }

    override fun onStop() {
        // Never leave CAT priority behind when the screen goes away.
        stopFollowing()
        super.onStop()
    }

    private fun inputs(needFrequency: Boolean = true): Triple<Tle, ObserverPosition, Pair<Long, Long>> {
        val lines = tleBox.text.toString().lines().map { it.trim() }.filter { it.isNotEmpty() }
        val name = if (lines.size >= 3) lines[0] else "SAT"
        val rest = if (lines.size >= 3) lines.drop(1) else lines
        if (rest.size < 2) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle))
        val tle = try { Tle(name, rest[0], rest[1]).validated() } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle), e)
        }
        val lat = latEdit.text.toString().replace(',', '.').toDoubleOrNull()
        val lon = lonEdit.text.toString().replace(',', '.').toDoubleOrNull()
        if (lat == null || lon == null || lat !in -90.0..90.0 || lon !in -180.0..180.0) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_location))
        val down = downEdit.text.toString().replace(',', '.').toDoubleOrNull() ?: 0.0
        val up = upEdit.text.toString().replace(',', '.').toDoubleOrNull() ?: 0.0
        if (needFrequency && (down < 64 || down > 1300 || up < 0 || up > 1300)) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_freq))
        return Triple(tle, ObserverPosition(lat, lon, 0.0), Math.round(down * 1e6) to Math.round(up * 1e6))
    }

    /** An FM satellite of the downloaded catalogue: elements, frequencies and its current or next pass in one step. */
    private fun pickSatellite() {
        val catalogue = SatelliteStore(File(filesDir, "satellites")).catalog().associateBy { it.norad }
        val known = FM_SATELLITES.mapNotNull { sat -> catalogue[sat.norad]?.let { sat to it } }
        if (known.isEmpty()) { notice.setText(R.string.ferrite_sat_err_no_catalogue); return }
        AlertDialog.Builder(this).setTitle(R.string.ferrite_sat_pick)
            .setItems(known.map { it.second.name }.toTypedArray()) { _, index ->
                val (sat, tle) = known[index]
                stopFollowing()
                intent.removeExtra(EXTRA_LOS)
                tleBox.setText("${tle.name}\n${tle.line1}\n${tle.line2}")
                downEdit.setText(mhz(sat.rxHz)); upEdit.setText(mhz(sat.txHz))
                compute()
            }.setNegativeButton(R.string.action_cancel, null).show()
    }

    private fun compute() {
        val (tle, observer, _) = try { inputs(needFrequency = false) } catch (error: Exception) { notice.text = errorText(error); return }
        val token = ++search
        chosen = null; predictor = null
        chosenText?.text = ""
        passList.removeAllViews()
        notice.setText(R.string.ferrite_sat_computing)
        work {
            val shared = engine ?: OrbitalEngine(assets.open("satellite-6.0.1.js").bufferedReader().use { it.readText() },
                assets.open("orbital-engine.js").bufferedReader().use { it.readText() }).also { engine = it }
            val orbit = SatelliteOrbit(tle, observer, shared)
            val now = System.currentTimeMillis()
            val passes = orbit.predict(now, passWindowHours(orbit.epoch, now)).map { PassPredictor.Pass(it.aos.time, it.maximum.time, it.los.time, it.maximum.elevation) }
            ui.post { if (token == search && !isDestroyed) showPasses(OrbitDoppler(orbit), passes) }
        }
    }

    private fun showPasses(source: DopplerSource, passes: List<PassPredictor.Pass>) {
        if (passes.isEmpty()) { notice.setText(R.string.ferrite_sat_none); return }
        predictor = source
        val format = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.MEDIUM)
        fun choose(p: PassPredictor.Pass) {
            chosen = p
            chosenText?.text = getString(R.string.ferrite_sat_chosen, label(p, format))
        }
        passes.take(10).forEach { p -> passList.addView(org.bricohams.radio.Brand.button(this, label(p, format), false) { choose(p) }) }
        // The pass opened in the satellite list, or the current or next one.
        val los = intent.getLongExtra(EXTRA_LOS, 0L)
        choose(if (los > 0) passes.minByOrNull { Math.abs(it.losMillis - los) }!! else passes.first())
        notice.text = ""
    }

    /** Worker thread only, like the orbit behind it. */
    private class OrbitDoppler(private val orbit: SatelliteOrbit) : DopplerSource {
        private fun shift(hz: Long, sign: Int, time: Long) = Math.round(hz * (1 + sign * orbit.rangeRateKmS(time) / 299792.458))
        override fun rxHz(downHz: Long, utcMillis: Long) = shift(downHz, -1, utcMillis)
        override fun txHz(upHz: Long, utcMillis: Long) = shift(upHz, 1, utcMillis)
    }

    private fun label(p: PassPredictor.Pass, format: DateFormat) =
        getString(R.string.ferrite_sat_pass, format.format(Date(p.aosMillis)), p.maxElevationDeg, (p.losMillis - p.aosMillis) / 60_000)

    private fun confirmFollow() {
        if (!ferriteActive) { notice.setText(R.string.ferrite_sat_cat_profile); return }
        val s = session()
        if (s == null || !s.ready) { notice.setText(R.string.ferrite_err_not_authorised); return }
        if (chosen == null || predictor == null) { notice.setText(R.string.ferrite_sat_choose); return }
        AlertDialog.Builder(this).setTitle(R.string.ferrite_sat_confirm_title).setMessage(R.string.ferrite_sat_confirm)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.ferrite_sat_follow) { _, _ -> startFollowing(s) }.show()
    }

    private fun session() = FerriteConnection.session

    private fun startFollowing(s: FerriteSession) {
        try {
            val (tle, _, freqs) = inputs()
            stopFollowing()
            val port = FerriteCatPort(s, tone = FM_SATELLITES.find { it.norad == tle.norad }?.tone)
            val config = PassSession.Config()
            val tracking = PassSession(predictor!!, chosen!!, port, freqs.first, freqs.second, config)
            cat = port
            pass = tracking
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) // onStop ends the pass, so the screen must not time out
            val previous = s.onClosed
            restoreClosed = { s.onClosed = previous }
            s.onClosed = { previous?.invoke(); tracking.onLinkLost(); ui.post { showTrack(tracking); notice.setText(R.string.ferrite_link_lost) } }
            ui.post(tick)
            notice.setText(R.string.ferrite_sat_following)
        } catch (error: Exception) {
            notice.text = errorText(error)
        }
    }

    private fun stopFollowing() {
        val current = pass ?: return
        pass = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        restoreClosed?.invoke()
        restoreClosed = null
        ui.removeCallbacks(tick)
        if (!worker.isShutdown) worker.execute { current.manualOverride() }
        showTrack(current)
    }

    private fun showTrack(current: PassSession) {
        val state = current.state().name
        val line = getString(R.string.ferrite_sat_state, state, current.writes(), current.reason())
        trackState.text = if (current.rxHz() <= 0) line
            else getString(R.string.ferrite_sat_doppler, mhz(current.rxHz()), if (current.txHz() > 0) mhz(current.txHz()) else "-") + "\n" + line
    }

    /** Sends to the radio linked by Bluetooth or, without one, over the programming cable. */
    private fun send(records: List<ByteArray>) {
        fun transfer(s: FerriteSession) {
            say(getString(R.string.ferrite_sat_sending))
            val result = s.sendSatellites(records)
            val clock = s.syncClock(System.currentTimeMillis() / 1000) // the radio predicts its own passes and needs UTC
            val done = getString(R.string.ferrite_sat_list_sent, result.updated, result.added, result.kept, result.noRoom)
            say(if (clock.synchronised) done else done + "\n" + getString(R.string.ferrite_clock_off, clock.deltaSeconds))
        }
        val linked = session()?.takeIf { it.ready }
        if (linked != null) { work { transfer(linked) }; return }
        val device = cable(R.string.ferrite_sat_no_radio) ?: return
        work { overCable(device) { it.negotiate(); transfer(it) } }
    }

    /** The FM satellites of the downloaded catalogue, and fresh elements for whatever else the radio already holds. */
    private fun sendCatalogue() {
        try {
            val catalogue = SatelliteStore(File(filesDir, "satellites")).catalog().associateBy { it.norad }
            val fm = FM_SATELLITES.mapNotNull { sat -> catalogue[sat.norad]?.let {
                TleSatelliteCodec.encode(it.name, it.line1, it.line2, 0, sat.txHz / 1e6, sat.rxHz / 1e6, 0, sat.tone, sat.arm)
            } }
            val known = FM_SATELLITES.map { it.norad }
            val others = catalogue.values.filter { it.norad !in known }.mapNotNull {
                // One element set the codec cannot express must not hold back the rest.
                try { TleSatelliteCodec.orbit(it.name, it.line1, it.line2) } catch (_: IllegalArgumentException) { null }
            }
            if (catalogue.isEmpty()) notice.setText(R.string.ferrite_sat_err_no_catalogue) else send(fm + others)
        } catch (error: Exception) {
            notice.text = errorText(error)
        }
    }

    private fun sendToRadio() {
        try {
            val (tle, _, freqs) = inputs()
            val (down, up) = freqs
            if (!TleSatelliteCodec.validFrequencies(up / 1e6, down / 1e6)) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_freq))
            val lines = tleBox.text.toString().lines().map { it.trim() }.filter { it.isNotEmpty() }
            val l = if (lines.size >= 3) lines.drop(1) else lines
            val fm = FM_SATELLITES.firstOrNull { it.norad == tle.norad && it.rxHz == down && it.txHz == up }
            val record = try {
                TleSatelliteCodec.encode(if (lines.size >= 3) tle.name else "", l[0], l[1], 0, up / 1e6, down / 1e6, 0, fm?.tone ?: 0, fm?.arm ?: 0)
            } catch (e: IllegalArgumentException) {
                throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle), e)
            }
            send(listOf(record))
        } catch (error: Exception) {
            notice.text = errorText(error)
        }
    }
}
