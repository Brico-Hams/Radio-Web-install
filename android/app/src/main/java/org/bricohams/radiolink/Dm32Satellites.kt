package org.bricohams.radiolink

import org.bricohams.ferrite.sat.Tle as ParsedTle
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.RadioBytes
import org.bricohams.radio.Tle
import org.bricohams.radio.UiText
import org.bricohams.radio.requireUi
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.CRC32

/** An FM satellite as the ground station uses it: [tone] opens it and [arm] arms its timer, both in tenths of Hz (0 = none). */
internal data class FmSatellite(val norad: Int, val rxHz: Long, val txHz: Long, val tone: Int, val arm: Int = 0)

/**
 * Checked on 2026-12-26 against AMSAT's FM frequency summary and SatNOGS DB, which agree on every line.
 * LilacSat-2 (40908) is left out: SatNOGS lists its FM transponder as inactive.
 */
internal val FM_SATELLITES = listOf(
    FmSatellite(25544, 437_800_000, 145_990_000, 670), // ISS
    FmSatellite(27607, 436_795_000, 145_850_000, 670, 744), // SO-50
    FmSatellite(43017, 145_960_000, 435_250_000, 0), // AO-91, no tone any longer
    FmSatellite(43678, 145_900_000, 437_500_000, 1413), // PO-101
    FmSatellite(61781, 435_400_000, 145_850_000, 670), // AO-123
    FmSatellite(40931, 435_880_000, 145_880_000, 885), // IO-86
    FmSatellite(67291, 436_950_000, 145_920_000, 670), // RS95S
    FmSatellite(63217, 436_400_000, 145_970_000, 0), // TEVEL2-1
    FmSatellite(63219, 436_400_000, 145_970_000, 0)) // TEVEL2-2

/**
 * Satellite list of the DM-32UV with the BricoHams (RadioFoundry) firmware: its debug link, SATELLITE command, on the programming
 * cable. The radio only takes a whole list; the change is atomic, so a broken transfer leaves the previous one. Never keys the radio.
 */
internal class Dm32Satellites(private val radio: RadioBytes) {
    companion object {
        private const val COMMAND = 0x26
        private const val INFO = 0
        private const val LIST = 1
        private const val DATA = 3
        private const val COMMIT = 4
        private const val ABORT = 5
        private const val REPLACE_BEGIN = 9
        private const val PROFILES = 11
        private const val PROFILE_CHUNK = 12
        private const val CAPACITY = 10
        private const val DATA_BYTES = 59
        private const val PROFILES_PER_CHUNK = 4

        /** The FM satellites of [catalog] in the order the radio wants them. */
        fun choose(catalog: List<Tle>): List<Pair<FmSatellite, Tle>> {
            val byId = catalog.associateBy { it.norad }
            val chosen = FM_SATELLITES.mapNotNull { sat -> byId[sat.norad]?.let { sat to it.validated() } }.take(CAPACITY).sortedBy { it.first.norad }
            requireUi(chosen.isNotEmpty()) { UiText(R.string.dm32_sat_err_empty) }
            return chosen
        }
    }

    private var seq = 0

    private fun le(size: Int, fill: ByteBuffer.() -> Unit): ByteArray =
        ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN).apply(fill).array()
    private fun buffer(bytes: ByteArray) = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    private fun bad(): Nothing = throw LocalizedIOException(UiText(R.string.dm32_sat_err_reply))

    private fun exchange(payload: ByteArray): ByteArray {
        seq = (seq + 1) and 255
        val body = le(4 + payload.size) { put(COMMAND.toByte()); put(seq.toByte()); putShort(payload.size.toShort()); put(payload) }
        radio.write(byteArrayOf(0xA5.toByte(), 0x5A) + body +
            le(2) { putShort(FerriteProtocol.crc16(body, 0, body.size).toShort()) }, 1000)
        val until = System.nanoTime() + 5_000_000_000L
        var last = 0
        while (System.nanoTime() < until) {
            val now = radio.read(1, 3000)[0].toInt() and 255
            val start = last == 0xA5 && now == 0x5A
            last = now
            if (!start) continue
            last = 0
            val head = radio.read(4, 1000)
            val size = FerriteProtocol.u16(head, 2)
            if (size > 1024) continue
            val rest = radio.read(size + 2, 1000)
            val all = head + rest.copyOf(size)
            if (FerriteProtocol.crc16(all, 0, all.size) != FerriteProtocol.u16(rest, size)) continue
            if ((head[1].toInt() and 255) != seq) continue
            if ((head[0].toInt() and 255) != (COMMAND or 0x80) || size == 0) bad()
            return rest.copyOf(size)
        }
        bad()
    }

    /** One operation; a busy radio (status 3) applied nothing and is asked again. At least [atLeast] bytes must follow the status. */
    private fun ask(payload: ByteArray, atLeast: Int = 0): ByteBuffer {
        repeat(60) {
            val reply = exchange(payload)
            when (val status = reply[0].toInt() and 255) {
                0 -> return if (reply.size > atLeast) buffer(reply.copyOfRange(1, reply.size)) else bad()
                3 -> Thread.sleep(30)
                1, 4 -> throw LocalizedIOException(UiText(R.string.dm32_sat_err_unsupported))
                else -> throw LocalizedIOException(UiText(R.string.dm32_sat_err_refused, status))
            }
        }
        bad()
    }

    /** Satellites the radio holds now; also tells whether it speaks this protocol. Read only. */
    fun count(): Int {
        radio.discardPending()
        val info = ask(byteArrayOf(INFO.toByte()), 5)
        if (info.get(0) < 6 || info.getShort(1) < CAPACITY) throw LocalizedIOException(UiText(R.string.dm32_sat_err_unsupported))
        return info.getShort(3).toInt()
    }

    /** Catalogue number to epoch (UTC seconds). Read only. */
    fun list(): Map<Int, Long> {
        val reply = ask(byteArrayOf(LIST.toByte(), 0, 0), 1)
        val count = reply.get().toInt()
        if (reply.remaining() != count * 8) bad()
        return List(count) { reply.int to (reply.int.toLong() and 0xffffffffL) }.toMap()
    }

    /** Frequencies and tone by catalogue number, as the radio uses them. Read only. */
    fun profiles(): List<FmSatellite> {
        val reply = ask(byteArrayOf(PROFILES.toByte()), 1)
        val count = reply.get().toInt()
        if (reply.remaining() != count * 14) bad()
        return List(count) { FmSatellite(reply.int, reply.int.toLong(), reply.int.toLong(), reply.short.toInt()) }
    }

    /** Replaces the radio's list with the FM satellites of [catalog] and reads it back; returns how many it holds. */
    fun replace(catalog: List<Tle>): Int {
        val chosen = choose(catalog)
        count()
        val epochs = chosen.associate { (sat, tle) ->
            sat.norad to Math.floorDiv(ParsedTle.parse(tle.name, tle.line1, tle.line2).epochMillis, 1000L)
        }
        val held = list()
        chosen.firstOrNull { (sat, _) -> (held[sat.norad] ?: 0L) > epochs.getValue(sat.norad) + 1 }?.let {
            throw LocalizedIOException(UiText(R.string.dm32_sat_err_newer, it.second.name))
        }
        val stream = chosen.map { (sat, tle) ->
            val name = tle.name.filter { it in ' '..'~' }.trim().take(48).trim().ifEmpty { "SAT-${sat.norad}" }.toByteArray(Charsets.US_ASCII)
            le(5) { putInt(sat.norad); put(name.size.toByte()) } + name + (tle.line1 + tle.line2).toByteArray(Charsets.US_ASCII)
        }.reduce { a, b -> a + b }
        val crc = CRC32().apply { update(stream) }.value.toInt()
        val transaction = ask(le(9) { put(REPLACE_BEGIN.toByte()); putShort(chosen.size.toShort()); putShort(stream.size.toShort()); putInt(crc) }, 2).getShort(0)
        var committed = false
        try {
            for (offset in stream.indices step DATA_BYTES) {
                val part = stream.copyOfRange(offset, minOf(offset + DATA_BYTES, stream.size))
                val next = ask(le(5 + part.size) { put(DATA.toByte()); putShort(transaction); putShort(offset.toShort()); put(part) }, 2).getShort(0)
                if (next.toInt() != offset + part.size) bad()
            }
            chosen.map { it.first }.chunked(PROFILES_PER_CHUNK).forEachIndexed { i, group ->
                ask(le(6 + group.size * 14) {
                    put(PROFILE_CHUNK.toByte()); putShort(transaction)
                    put(chosen.size.toByte()); put((i * PROFILES_PER_CHUNK).toByte()); put(group.size.toByte())
                    group.forEach { putInt(it.norad); putInt(it.rxHz.toInt()); putInt(it.txHz.toInt()); putShort(it.tone.toShort()) }
                })
            }
            ask(le(7) { put(COMMIT.toByte()); putShort(transaction); putInt(crc) })
            committed = true
        } finally {
            // Best effort: without the abort the radio drops the transfer by itself at the next one.
            if (!committed) try { exchange(le(3) { put(ABORT.toByte()); putShort(transaction) }) } catch (_: IOException) { }
        }
        val now = list()
        if (now.keys != epochs.keys || now.any { (id, epoch) -> Math.abs(epoch - epochs.getValue(id)) > 1 }) bad()
        if (profiles().toSet() != chosen.map { it.first.copy(arm = 0) }.toSet()) bad()
        return now.size
    }
}
