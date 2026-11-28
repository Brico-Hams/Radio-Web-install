package org.bricohams.radiolink

import android.app.AlertDialog
import android.text.InputType
import android.widget.LinearLayout
import android.widget.TextView
import org.bricohams.ferrite.sat.KeplerJ2Propagator
import org.bricohams.ferrite.sat.Observer
import org.bricohams.ferrite.sat.PassPredictor
import org.bricohams.ferrite.sat.PassSession
import org.bricohams.ferrite.sat.Tle
import org.bricohams.radio.LocalizedArgumentException
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.ProfileRadio
import org.bricohams.radio.ProfileStore
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import org.bricohams.radio.errorText
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Satellite passes and Doppler for the Ferrite radio. CAT control (frequency writes through the SLOT request) is offered only
 * while the Ferrite profile is active, needs an explicit confirmation, never keys the transmitter and always ends released
 * (end of pass, stop button, link loss, screen closed, refused or implausible write). The orbit model is an approximate
 * Kepler + J2 propagator; it is good enough for Doppler steps, not for pointing.
 */
class FerriteSatelliteActivity : FerriteScreen() {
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
    private var predictor: PassPredictor? = null
    private var chosen: PassPredictor.Pass? = null
    @Volatile private var pass: PassSession? = null
    private var cat: FerriteCatPort? = null
    private var chosenText: TextView? = null
    private val ferriteActive get() = ProfileStore.load(this).radio == ProfileRadio.RT950_FERRITE

    private val tick = object : Runnable {
        override fun run() {
            val current = pass
            if (current != null) {
                if (!worker.isShutdown) worker.execute { current.tick(System.currentTimeMillis()); ui.post { showTrack(current) } }
                ui.postDelayed(this, 500)
            }
        }
    }

    override fun buildContent() {
        val observer = getSharedPreferences("satellite-observer", MODE_PRIVATE)
        section(R.string.ferrite_sat_section_input, R.string.ferrite_sat_help_input) { card ->
            note(card, R.string.ferrite_sat_tle_note)
            tleBox = field(card, R.string.ferrite_sat_tle, "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
            val decimal = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
            latEdit = field(card, R.string.ferrite_sat_lat, observer.getString("latitude", "") ?: "", decimal)
            lonEdit = field(card, R.string.ferrite_sat_lon, observer.getString("longitude", "") ?: "", decimal)
            downEdit = field(card, R.string.ferrite_sat_down, "", decimal)
            upEdit = field(card, R.string.ferrite_sat_up, "0", decimal)
            button(card, R.string.ferrite_sat_compute, true) { compute() }
            passList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(passList)
        }
        section(R.string.ferrite_sat_section_radio, R.string.ferrite_sat_help_radio) { card ->
            note(card, if (ferriteActive) R.string.ferrite_sat_cat_note else R.string.ferrite_sat_cat_profile)
            chosenText = live(card)
            trackState = live(card)
            button(card, R.string.ferrite_sat_follow, true) { confirmFollow() }
            button(card, R.string.ferrite_sat_stop) { stopFollowing() }
            button(card, R.string.ferrite_sat_send_list) { sendToRadio() }
        }
    }

    override fun onStop() {
        // Never leave CAT priority behind when the screen goes away.
        stopFollowing()
        super.onStop()
    }

    private fun inputs(): Triple<Tle, Observer, Pair<Long, Long>> {
        val lines = tleBox.text.toString().lines().map { it.trim() }.filter { it.isNotEmpty() }
        val name = if (lines.size >= 3) lines[0] else "SAT"
        val rest = if (lines.size >= 3) lines.drop(1) else lines
        if (rest.size < 2) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle))
        val tle = try { Tle.parse(name, rest[0], rest[1]) } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle), e)
        }
        val lat = latEdit.text.toString().replace(',', '.').toDoubleOrNull()
        val lon = lonEdit.text.toString().replace(',', '.').toDoubleOrNull()
        if (lat == null || lon == null || lat !in -90.0..90.0 || lon !in -180.0..180.0) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_location))
        val down = downEdit.text.toString().replace(',', '.').toDoubleOrNull()
        val up = upEdit.text.toString().replace(',', '.').toDoubleOrNull() ?: 0.0
        if (down == null || down < 100 || down > 1300 || up < 0 || up > 1300) throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_freq))
        return Triple(tle, Observer(lat, lon, 0.0), Math.round(down * 1e6) to Math.round(up * 1e6))
    }

    private fun compute() {
        try {
            val (tle, observer, _) = inputs()
            val model = PassPredictor(KeplerJ2Propagator(tle), observer)
            val now = System.currentTimeMillis()
            val passes = model.predict(now, now + 48 * 3_600_000L, 10.0)
            predictor = model
            passList.removeAllViews()
            if (passes.isEmpty()) { notice.setText(R.string.ferrite_sat_none); return }
            val format = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.MEDIUM)
            passes.take(10).forEach { p ->
                val label = getString(R.string.ferrite_sat_pass, format.format(Date(p.aosMillis)), p.maxElevationDeg, (p.losMillis - p.aosMillis) / 60_000)
                passList.addView(org.bricohams.radio.Brand.button(this, label, false) {
                    chosen = p
                    chosenText?.text = getString(R.string.ferrite_sat_chosen, label)
                })
            }
            notice.text = ""
        } catch (error: Exception) {
            notice.text = errorText(error)
        }
    }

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
            val (_, _, freqs) = inputs()
            stopFollowing()
            val port = FerriteCatPort(s)
            val config = PassSession.Config()
            val tracking = PassSession(predictor!!, chosen!!, port, freqs.first, freqs.second, config)
            cat = port
            pass = tracking
            s.onClosed = { tracking.onLinkLost(); ui.post { showTrack(tracking); notice.setText(R.string.ferrite_link_lost) } }
            ui.post(tick)
            notice.setText(R.string.ferrite_sat_following)
        } catch (error: Exception) {
            notice.text = errorText(error)
        }
    }

    private fun stopFollowing() {
        val current = pass ?: return
        pass = null
        ui.removeCallbacks(tick)
        if (!worker.isShutdown) worker.execute { current.manualOverride() }
        showTrack(current)
    }

    private fun showTrack(current: PassSession) {
        val state = current.state().name
        trackState.text = getString(R.string.ferrite_sat_state, state, current.writes(), current.reason())
    }

    private fun sendToRadio() = work {
        val s = session() ?: throw LocalizedIOException(UiText(R.string.ferrite_err_not_authorised))
        if (s.hello?.satellites != true) throw LocalizedIOException(UiText(R.string.ferrite_err_no_sat))
        val (tle, _, freqs) = onUiResult { inputs() }
        val lines = onUiResult { tleBox.text.toString() }.lines().map { it.trim() }.filter { it.isNotEmpty() }
        val l = if (lines.size >= 3) lines.drop(1) else lines
        val record = try {
            TleSatelliteCodec.encode(tle.name, l[0], l[1], 0, freqs.second / 1e6, freqs.first / 1e6, 0)
        } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_sat_err_tle), e)
        }
        s.writeSatellite(0, record)
        say(getString(R.string.ferrite_sat_sent, tle.name, String.format(Locale.ROOT, "%d", tle.norad)))
    }

    private fun <T> onUiResult(block: () -> T): T {
        val latch = java.util.concurrent.CountDownLatch(1)
        var result: Result<T>? = null
        runOnUiThread { result = runCatching(block); latch.countDown() }
        latch.await()
        return result!!.getOrThrow()
    }
}
