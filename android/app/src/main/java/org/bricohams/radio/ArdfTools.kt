package org.bricohams.radio

import android.content.Context
import java.io.File
import java.time.Instant
import java.util.Locale
import java.util.UUID

/**
 * Which fox is on the air: [foxes] beacons take turns of [seconds] each and fox 1 started at [syncMs].
 * shortcut: counted on the wall clock so it survives a reboot; if the phone corrects its clock mid-hunt, sync again.
 */
data class FoxTimer(val foxes: Int, val seconds: Int, val syncMs: Long) {
    data class Turn(val fox: Int, val remainingMs: Long, val index: Long)

    init {
        requireUi(foxes in 1..10) { UiText(R.string.fox_timer_err_count) }
        requireUi(seconds in 5..999) { UiText(R.string.fox_timer_err_seconds) }
    }

    /** End-of-turn warning: 10 s before, or a third of a short turn. */
    val warnMs get() = minOf(10_000L, seconds * 1000L / 3)

    fun at(nowMs: Long): Turn {
        val turnMs = seconds * 1000L
        val index = Math.floorDiv(nowMs - syncMs, turnMs)
        return Turn(Math.floorMod(index, foxes.toLong()).toInt() + 1, turnMs - Math.floorMod(nowMs - syncMs, turnMs), index)
    }
    fun next(fox: Int) = fox % foxes + 1
}

/** The running timer, or null when stopped or left over from an earlier day. */
class FoxTimerStore(context: Context) {
    private val prefs = context.getSharedPreferences("ardf_timer", Context.MODE_PRIVATE)
    val foxes get() = prefs.getInt("foxes", 5)
    val seconds get() = prefs.getInt("seconds", 60)
    fun load(nowMs: Long): FoxTimer? {
        val sync = prefs.getLong("sync", 0)
        return if (sync == 0L || nowMs - sync !in -MAX_AGE_MS..MAX_AGE_MS) null else FoxTimer(foxes, seconds, sync)
    }
    fun save(timer: FoxTimer) = prefs.edit().putInt("foxes", timer.foxes).putInt("seconds", timer.seconds).putLong("sync", timer.syncMs).apply()
    fun stop() = prefs.edit().remove("sync").apply()
    private companion object { const val MAX_AGE_MS = 12 * 3_600_000L }
}

enum class SignalTrend { UP, DOWN, STEADY }

/** The last minute of S-meter readings (raw 0..255). */
class SignalHistory(private val windowMs: Long = 60_000) {
    private val samples = ArrayDeque<Pair<Long, Int>>()
    val last get() = samples.lastOrNull()?.second
    val peak get() = samples.maxOfOrNull { it.second }
    val minimum get() = samples.minOfOrNull { it.second }

    fun clear() = samples.clear()
    fun add(timeMs: Long, raw: Int) {
        samples.addLast(timeMs to raw.coerceIn(0, 255))
        while (samples.first().first <= timeMs - windowMs) samples.removeFirst()
    }

    /** Average of the last 2 s against the 4 s before them, so one noisy reading does not flip it; null until both exist. */
    fun trend(): SignalTrend? {
        val now = samples.lastOrNull()?.first ?: return null
        val recent = samples.filter { it.first > now - 2_000 }.map { it.second }
        val before = samples.filter { it.first in now - 6_000..now - 2_000 }.map { it.second }
        if (before.isEmpty()) return null
        val change = recent.average() - before.average()
        return if (change >= TREND_STEP) SignalTrend.UP else if (change <= -TREND_STEP) SignalTrend.DOWN else SignalTrend.STEADY
    }

    /** One bar for every 2 s that has readings, oldest first. */
    fun bars(): String = samples.groupBy { it.first / 2_000 }.toSortedMap().values
        .joinToString("") { group -> BARS[group.maxOf { it.second } * (BARS.length - 1) / 255].toString() }

    private companion object {
        const val TREND_STEP = 6.0
        const val BARS = "\u2581\u2582\u2583\u2584\u2585\u2586\u2587\u2588"
    }
}

/** S-units 0..9 and dB over S9 of a raw reading. Only the rigs whose scale is sourced; uncalibrated. */
data class SignalLevel(
    val units: Double, val overDb: Double,
    /** The radio only tells tens of dB over S9: too rough to be written down as dBm. */
    val coarse: Boolean = false
) {
    val text get() = if (overDb >= 0.5) String.format(Locale.ROOT, "S9+%.0f dB", overDb) else String.format(Locale.ROOT, "S%.0f", units)

    /** Value and unit for a bearing observation, which has no S-units above 9; null when the reading fits neither. */
    fun strength(frequencyMhz: Double?): Pair<Double, StrengthUnit>? =
        if (overDb > 0 && coarse) null else if (overDb > 0) Pair(BearingObservation.s9Dbm(frequencyMhz) + overDb, StrengthUnit.DBM) else Pair(units, StrengthUnit.S_UNITS)

    companion object {
        fun of(model: RigModel, raw: Int): SignalLevel? = when (model) {
            // CI-V Reference Guide p.4: 0000 = S0, 0120 = S9, 0241 = S9 + 60 dB.
            RigModel.IC705 -> if (raw <= 120) SignalLevel(raw.coerceAtLeast(0) * 9.0 / 120, 0.0)
                else SignalLevel(9.0, (raw - 120) * 60.0 / 121)
            RigModel.FTX1 -> SignalLevel(MeterModel.sMeter(raw).value ?: 0.0, MeterModel.overS9Db(raw))
            RigModel.FT817, RigModel.FT818, RigModel.FT857, RigModel.FT897 -> (raw / NIBBLE).let {
                SignalLevel(minOf(it, 9).toDouble(), maxOf(it - 9, 0) * 10.0, coarse = true)
            }
            // 6 dB per S-unit from S0 (QMX operating manual), so S9 is 54 dB.
            RigModel.QMX -> (raw.toDouble() / QMX_STEPS_PER_DB).let { SignalLevel(minOf(it / 6, 9.0), maxOf(it - 54, 0.0)) }
            // The TH-D75 gives bars and no published equivalence in S-units.
            else -> null
        }
        /** What the operator reads: S-units when the scale is known, otherwise the radio's own scale. */
        fun text(model: RigModel, raw: Int): String = of(model, raw)?.text
            ?: if (model == RigModel.THD75) "${raw * Th75Rig.SIGNAL_MAX / 255}/${Th75Rig.SIGNAL_MAX}" else "$raw/255"
        /** Raw steps of one count of the FT-817 family's 4-bit meter. */
        const val NIBBLE = 17
        const val QMX_STEPS_PER_DB = 2
    }
}

/** Models whose S-meter can be read over CAT, known before connecting. */
val RigModel.hasSMeter: Boolean get() = this != RigModel.TRUSDX && this != RigModel.QDX

/** Reads until [keepGoing] says no; a single lost answer is normal, three in a row end it with the error. */
internal fun pollLevels(read: () -> Int, keepGoing: () -> Boolean, pause: () -> Unit, onLevel: (Int) -> Unit) {
    var failures = 0
    while (keepGoing()) {
        try {
            onLevel(read())
            failures = 0
        } catch (error: Exception) {
            if (++failures >= 3) throw error
        }
        pause()
    }
}

data class TrackPoint(val latitude: Double, val longitude: Double, val utc: Instant)

/** Walked route of one hunt, one point per line in app-private storage and a blank line between recordings. */
class HuntTrack(context: Context, huntId: String) {
    // The id may come from an imported file, so it never becomes a file name as it is.
    private val file = File(File(context.filesDir, "ardf-tracks").apply { mkdirs() }, "${UUID.nameUUIDFromBytes(huntId.toByteArray())}.csv")

    fun startSegment() = file.appendText("\n")
    fun add(point: TrackPoint) =
        file.appendText(String.format(Locale.ROOT, "%d,%.6f,%.6f\n", point.utc.toEpochMilli(), point.latitude, point.longitude))
    fun delete() { file.delete() }

    fun segments(): List<List<TrackPoint>> {
        if (!file.exists()) return emptyList()
        val segments = ArrayList<ArrayList<TrackPoint>>()
        segments.add(ArrayList())
        file.forEachLine { line ->
            val parts = line.split(',')
            val time = parts[0].toLongOrNull()
            val latitude = parts.getOrNull(1)?.toDoubleOrNull()
            val longitude = parts.getOrNull(2)?.toDoubleOrNull()
            if (line.isEmpty()) segments.add(ArrayList())
            else if (time != null && latitude != null && longitude != null) segments.last().add(TrackPoint(latitude, longitude, Instant.ofEpochMilli(time)))
        }
        return segments.filter { it.isNotEmpty() }
    }
}

/** CSV of the statistics kept in the radio's RAM: manual observations with times relative to the radio's own session. */
fun ardfDeviceCsv(stats: ArdfDeviceStats, received: Instant): String = buildString {
    fun seconds(ms: Long) = String.format(Locale.ROOT, "%.3f", ms / 1000.0)
    append("session,received_utc,active,synchronized,counts_saturated,firmware_error,fox_count,fox_seconds,elapsed_s,fox,count,gain_index,first_s,last_s\n")
    val head = listOf(stats.session, received, stats.active, stats.synchronized, stats.saturated, stats.firmwareError, stats.foxCount,
        seconds(stats.durationMs), seconds(stats.elapsedMs)).joinToString(",")
    if (stats.records.isEmpty()) append(head).append(",,,,,\n")
    for (r in stats.records) append(head).append(",${r.fox},${r.count},${r.gainIndex},${seconds(r.firstMs)},${seconds(r.lastMs)}\n")
}
