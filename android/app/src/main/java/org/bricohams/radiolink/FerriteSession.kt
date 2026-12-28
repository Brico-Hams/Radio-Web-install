package org.bricohams.radiolink

import org.bricohams.radio.LocalizedArgumentException
import org.bricohams.radio.LocalizedError
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Byte pipe to the radio. [send] receives one complete wire frame (COBS body plus the 0x00 delimiter). */
internal interface FerriteTransport {
    @Throws(IOException::class)
    fun send(wire: ByteArray)

    fun close()
}

/** The radio answered with a non-zero Link status byte. */
internal class FerriteStatusException(val status: Int, val detail: String) :
    IOException("Ferrite Link status $status $detail"), LocalizedError {
    override val text: UiText get() = UiText(R.string.ferrite_err_status, status, detail)
}

/** A write was accepted but the read-back did not match (verify-after-write failed). */
internal class FerriteVerifyException(what: String) : IOException("verify failed: $what"), LocalizedError {
    override val text: UiText = UiText(R.string.ferrite_err_verify)
}

internal data class FerriteHello(
    val protocol: Int,
    val authorised: Boolean,
    val firmware: String,
    val raw: ByteArray
)

/** What a radio slot (A, B, C) is on. [channel] is null on the VFO; [txHz] is the transmit frequency it would use. */
internal data class FerriteSlot(
    val slot: Int, val active: Boolean, val channel: Int?, val rxHz: Long, val mode: Int, val txHz: Long, val split: Boolean,
    /** The tone sent: CTCSS in tenths of Hz, bit 15 for DCS, 0 none. */
    val txTone: Int = 0
)

/** What MENU 0 5 3 is doing: only [ON] receives and sends APRS messages. */
internal enum class FerriteAprs(val radioName: String) { ON("On"), OFF("Off"), KISS("KISS"), PAGER("Pager") }

/** [aprs] is null when the radio does not tell. */
internal data class FerriteBattery(val percent: Int, val volts: Double, val low: Boolean, val aprs: FerriteAprs? = null)

internal data class FerriteDownload<T>(val announced: Int, val records: List<T>) {
    val complete: Boolean get() = PageValidator.isComplete(announced, records.size)
}

internal data class FerriteClockResult(val sentUtc: Long, val radioUtc: Long) {
    val deltaSeconds: Long get() = Math.abs(radioUtc - sentUtc)
    val synchronised: Boolean get() = deltaSeconds <= 3
}

/** [kept] satellites of the radio were not touched; [noRoom] new ones found no free place. */
internal data class FerriteSatelliteResult(val updated: Int, val added: Int, val kept: Int, val noRoom: Int)

internal data class FerriteAprsMessage(
    val incoming: Boolean, val state: Int, val tries: Int, val ageSeconds: Long, val who: String, val text: String
)

/**
 * One Ferrite Link conversation: framing, one-request-at-a-time matching by sequence number and the typed operations
 * the app needs. All blocking calls must run off the UI thread. When the transport goes away every pending request
 * fails at once, so callers (CAT sessions) always reach a safe state.
 */
internal class FerriteSession(private val transport: FerriteTransport, private val defaultTimeoutMs: Long = 8_000,
    private val clock: () -> Long = { System.nanoTime() / 1_000_000 }) {
    companion object {
        const val MAX_FRAME = 300
        /** After 10 s without a frame the radio gives the port back to its terminal and loses the next one, unless a 0x00 comes first. */
        const val SYNC_QUIET_MS = 5_000L
        private const val BUSY_RETRY_MS = 5_000L
        private const val BUSY_WAIT_MS = 50L
        /** Slot modes by name; the numbers are the radio's. */
        val MODES = linkedMapOf("FM" to 0, "NFM" to 1, "AM" to 2, "NAM" to 7, "WFM" to 6)
        const val MASK_FREQ = 1
        const val MASK_MODE = 2
        const val MASK_TX_TONE = 16
        const val MASK_VFO = 32
        const val MASK_ACTIVE = 64
        const val MASK_OFFSET = 128
        const val PAGE = 5
        /** Flags byte of slot C in STATE: 16 bytes of radio, then 29 per slot. */
        private const val STATE_SLOT_C = 16 + 2 * 29
        const val UPSERT_INDEX = 0xffff
        const val MAX_CHANNEL_SLOTS = 4000
        const val SATELLITE_PLACES = 32
        private const val SATELLITE_BYTES = 152
        private const val ISS = 25_544L
        /** The radio's second ISS record (its pictures): its own number, the ISS's orbit. */
        private const val ISS_PICTURES = 2_000_025_544L
        private val PIN = Regex("[0-9]{4,6}")
        private val REPEATABLE = setOf(FerriteProtocol.USED, FerriteProtocol.READ_MANY, FerriteProtocol.SLOT, FerriteProtocol.STATE, FerriteProtocol.MSGS)
    }

    private class Pending(val type: Int, val seq: Int) {
        val latch = CountDownLatch(1)
        @Volatile var data: ByteArray? = null
        @Volatile var error: IOException? = null
    }

    private val requestLock = Any()
    private val stateLock = Any()
    private val incoming = ByteArrayOutputStream()
    private var discarding = false
    private var seq = 0
    private var sentAt: Long? = null
    private var pending: Pending? = null
    @Volatile var closed = false
        private set
    @Volatile var hello: FerriteHello? = null
        private set
    @Volatile var droppedFrames = 0
        private set
    var onClosed: (() -> Unit)? = null

    val ready: Boolean get() = !closed && hello?.authorised == true

    /** Feed raw bytes received from the radio (any chunking). */
    fun onBytes(bytes: ByteArray) = synchronized(stateLock) {
        for (value in bytes) {
            if (value.toInt() == 0) {
                val frame = incoming.toByteArray()
                incoming.reset()
                val skipped = discarding
                discarding = false
                if (frame.isEmpty()) continue
                if (skipped) { droppedFrames++; continue }
                try { handle(FerriteProtocol.decodeFrame(frame)) } catch (_: IllegalArgumentException) { droppedFrames++ }
            } else if (!discarding) {
                if (incoming.size() < MAX_FRAME) incoming.write(value.toInt()) else { incoming.reset(); discarding = true }
            }
        }
    }

    private fun handle(packet: FerriteProtocol.Packet) {
        val current = pending ?: return
        if (packet.seq != current.seq || packet.type != (current.type or 0x80)) return
        pending = null
        val payload = packet.payload
        if (payload.isEmpty()) current.error = LocalizedIOException(UiText(R.string.ferrite_err_no_status))
        else if ((payload[0].toInt() and 255) != FerriteProtocol.STATUS_OK) {
            val detail = if (payload.size > 1) String(payload, 1, minOf(payload.size - 1, 64), Charsets.US_ASCII).filter { it in ' '..'~' } else ""
            current.error = FerriteStatusException(payload[0].toInt() and 255, detail)
        } else current.data = payload.copyOfRange(1, payload.size)
        current.latch.countDown()
    }

    /** Called by the transport when the link is gone. Idempotent. */
    fun onTransportClosed() {
        val callback: (() -> Unit)?
        synchronized(stateLock) {
            if (closed) return
            closed = true
            pending?.let { it.error = LocalizedIOException(UiText(R.string.ferrite_err_disconnected)); it.latch.countDown() }
            pending = null
            callback = onClosed
        }
        callback?.invoke()
    }

    fun close() {
        try { transport.close() } catch (_: RuntimeException) { }
        onTransportClosed()
    }

    /**
     * Sends one request and returns the body after the status byte. A busy radio applied nothing, so it is asked again.
     * Reading changes nothing either and SLOT carries absolute values, so one lost answer is asked again instead of losing
     * the whole download or the satellite pass.
     */
    fun request(type: Int, payload: ByteArray, timeoutMs: Long = defaultTimeoutMs): ByteArray = synchronized(requestLock) {
        val until = clock() + BUSY_RETRY_MS
        var mayRepeat = type in REPEATABLE
        while (true) {
            try {
                return@synchronized exchange(type, payload, timeoutMs)
            } catch (error: FerriteStatusException) {
                // For the PIN, busy means locked out: never insist.
                if (error.status != FerriteProtocol.STATUS_BUSY || type == FerriteProtocol.AUTH || clock() >= until) throw error
                Thread.sleep(BUSY_WAIT_MS)
            } catch (error: LocalizedIOException) {
                if (!mayRepeat || error.text.id != R.string.ferrite_err_timeout) throw error
                mayRepeat = false
            }
        }
        @Suppress("UNREACHABLE_CODE") ByteArray(0)
    }

    private fun exchange(type: Int, payload: ByteArray, timeoutMs: Long): ByteArray {
        val current: Pending
        synchronized(stateLock) {
            if (closed) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
            current = Pending(type, seq and 255)
            seq++
            pending = current
        }
        try {
            val frame = FerriteProtocol.frame(type, current.seq, payload)
            val last = sentAt
            sentAt = clock()
            transport.send(if (last == null || clock() - last >= SYNC_QUIET_MS) byteArrayOf(0) + frame else frame)
        } catch (error: IOException) {
            synchronized(stateLock) { if (pending === current) pending = null }
            throw error
        }
        val answered = current.latch.await(timeoutMs, TimeUnit.MILLISECONDS)
        synchronized(stateLock) { if (pending === current) pending = null }
        if (!answered) { sentAt = null; throw LocalizedIOException(UiText(R.string.ferrite_err_timeout)) }
        current.error?.let { throw it }
        return current.data ?: throw LocalizedIOException(UiText(R.string.ferrite_err_no_status))
    }

    // HELLO / AUTH

    /** The radio tells whether a PIN is still needed. */
    fun negotiate(): FerriteHello {
        val data = request(FerriteProtocol.HELLO, FerriteProtocol.helloPayload(FerriteProtocol.PROTOCOL), 10_000)
        if (data.size < 3) throw LocalizedIOException(UiText(R.string.ferrite_err_hello_short))
        val reported = data[0].toInt() and 255
        if (reported != FerriteProtocol.PROTOCOL) throw LocalizedIOException(UiText(R.string.ferrite_err_protocol, reported))
        return FerriteHello(reported, (data[2].toInt() and 255) != 0, FerriteProtocol.firmwareVersion(data), data).also { hello = it }
    }

    /** The PIN is sent once and never stored or logged. */
    fun authenticate(pin: String): FerriteHello {
        if (!PIN.matches(pin)) throw LocalizedArgumentException(UiText(R.string.ferrite_err_pin_format))
        request(FerriteProtocol.AUTH, FerriteProtocol.authPayload(pin), 10_000)
        val again = negotiate()
        if (!again.authorised) throw LocalizedIOException(UiText(R.string.ferrite_err_auth))
        return again
    }

    fun requireReady() {
        if (closed) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
        if (hello?.authorised != true) throw LocalizedIOException(UiText(R.string.ferrite_err_not_authorised))
    }

    /** The radio part of STATE: version, active slot, flags (8 = battery low), percent, millivolts. Null when it is another layout. */
    fun readBattery(): FerriteBattery? {
        requireReady()
        val data = request(FerriteProtocol.STATE, ByteArray(0))
        if (data.size < 6 || data[0].toInt() != 1 || data[3] !in 0..100) return null
        val flags = data[2].toInt()
        val aprs = when {
            data.size <= STATE_SLOT_C -> null
            flags and 16 != 0 -> FerriteAprs.PAGER
            flags and 32 != 0 -> FerriteAprs.KISS
            data[STATE_SLOT_C].toInt() and 16 != 0 -> FerriteAprs.ON
            else -> FerriteAprs.OFF
        }
        return FerriteBattery(data[3].toInt(), FerriteProtocol.u16(data, 4) / 1000.0, flags and 8 != 0, aprs)
    }

    // Slots: frequency, mode and channel. Nothing here keys the transmitter.

    fun readSlot(slot: Int): FerriteSlot = slotRequest(FerriteProtocol.SLOT, byteArrayOf(slot.toByte()), slot)

    /** Tunes the slot's VFO; with [txHz] it transmits there (split), with 0 it is simplex, with null the shift is left alone.
     *  [shift]: [txHz] is stored as a repeater shift, which follows the VFO, instead of a fixed transmit frequency. */
    fun tuneSlot(slot: Int, rxHz: Long, mode: Int? = null, txHz: Long? = null, txTone: Int? = null, shift: Boolean = false): FerriteSlot {
        require(rxHz in 100_000L..1_300_000_000L && (txHz == null || txHz in 0..1_300_000_000L)) { "frequency" }
        val split = txHz != null && txHz > 0 && !shift
        val out = ByteArrayOutputStream()
        val word = ByteArray(4)
        out.write(slot)
        out.write(MASK_VFO or MASK_ACTIVE or MASK_FREQ or (if (mode != null) MASK_MODE else 0) or
            (if (txTone != null) MASK_TX_TONE else 0) or (if (txHz != null) MASK_OFFSET else 0))
        FerriteProtocol.putU32(word, 0, rxHz / 10); out.write(word)
        if (mode != null) out.write(mode)
        if (txTone != null) { out.write(txTone); out.write(txTone ushr 8) }
        if (txHz != null) { FerriteProtocol.putU32(word, 0, if (shift) (txHz - rxHz) / 10 else txHz / 10); out.write(word); out.write(if (split) 1 else 0) }
        val back = slotRequest(FerriteProtocol.SLOT, out.toByteArray(), slot)
        val wantedTx = if (split || shift) txHz!! / 10 * 10 else rxHz / 10 * 10
        if (back.channel != null || back.rxHz != rxHz / 10 * 10 || (mode != null && back.mode != mode) ||
            (txTone != null && back.txTone != txTone) ||
            (txHz != null && (back.split != split || back.txHz != wantedTx))) throw FerriteVerifyException("SLOT read-back differs")
        return back
    }

    /** Puts the slot on a stored channel ([index] from 0, as in [readChannels]). */
    fun tuneChannel(slot: Int, index: Int): FerriteSlot {
        slotRequest(FerriteProtocol.SLOT, byteArrayOf(slot.toByte(), MASK_ACTIVE.toByte()), slot)
        val back = slotRequest(FerriteProtocol.TUNE, byteArrayOf(slot.toByte(), 1, index.toByte(), (index ushr 8).toByte()), slot)
        if (back.channel != index) throw FerriteVerifyException("channel differs")
        return back
    }

    /** Selects the slot and moves it to its VFO without touching the frequency. */
    fun selectVfo(slot: Int): FerriteSlot =
        slotRequest(FerriteProtocol.SLOT, byteArrayOf(slot.toByte(), (MASK_VFO or MASK_ACTIVE).toByte()), slot)

    private fun slotRequest(type: Int, payload: ByteArray, slot: Int): FerriteSlot {
        requireReady()
        require(slot in 0..2) { "slot" }
        val data = request(type, payload)
        if (data.size < 19) throw FerriteVerifyException("short SLOT answer")
        val channel = FerriteProtocol.u16(data, 2)
        val rx = FerriteProtocol.u32(data, 4)
        val split = (data[18].toInt() and 1) != 0
        val offset = FerriteProtocol.u32(data, 14).toInt()
        val tx = if (split) offset.toLong() else rx + offset
        val back = FerriteSlot(data[0].toInt() and 255, data[1].toInt() != 0, channel.takeIf { it != 0xffff }, rx * 10,
            data[8].toInt() and 255, tx * 10, split, FerriteProtocol.u16(data, 12))
        if (back.slot != slot) throw FerriteVerifyException("another slot answered")
        return back
    }

    // Channels and contacts (paginated, every page validated)

    fun readChannels(progress: (Int, Int) -> Unit = { _, _ -> }): FerriteDownload<RadioRecords.Channel> {
        requireReady()
        val used = ArrayList<Int>()
        var start = 0
        var bound = -1
        while (true) {
            val data = request(FerriteProtocol.USED, FerriteProtocol.usedPayload(FerriteProtocol.CHANNEL, start), 15_000)
            val next = try { PageValidator.nextUsedStart(data, start, bound) } catch (e: IllegalArgumentException) {
                throw LocalizedIOException(UiText(R.string.ferrite_err_page, e.message ?: ""), e)
            }
            bound = RadioRecords.bitmapCount(data)
            used.addAll(RadioRecords.usedIndexes(data))
            if (next < 0) break
            start = next
        }
        used.sort()
        val groups = used.filter { it in 0 until MAX_CHANNEL_SLOTS }.map { it / PAGE * PAGE }.distinct()
        val channels = ArrayList<RadioRecords.Channel>()
        for ((done, first) in groups.withIndex()) {
            progress(done, groups.size)
            channels.addAll(RadioRecords.readMany(request(FerriteProtocol.READ_MANY, FerriteProtocol.readManyPayload(FerriteProtocol.CHANNEL, first, PAGE), 15_000)))
        }
        channels.sortBy { it.index }
        return FerriteDownload(used.size, channels)
    }

    fun readContacts(progress: (Int, Int) -> Unit = { _, _ -> }): FerriteDownload<RadioRecords.Contact> {
        requireReady()
        val head = request(FerriteProtocol.USED, FerriteProtocol.usedPayload(FerriteProtocol.CONTACT, 0), 12_000)
        if (head.size < 4) throw LocalizedIOException(UiText(R.string.ferrite_err_page, "USED"))
        val total = FerriteProtocol.u16(head, 0)
        val contacts = ArrayList<RadioRecords.Contact>()
        var first = 0
        while (first < total) {
            progress(contacts.size, total)
            val data = request(FerriteProtocol.READ_MANY, FerriteProtocol.readManyPayload(FerriteProtocol.CONTACT, first, PAGE), 12_000)
            if (data.size < 2) throw LocalizedIOException(UiText(R.string.ferrite_err_page, "READ_MANY"))
            val next = FerriteProtocol.u16(data, 0)
            try {
                for (contact in RadioRecords.readContacts(data)) {
                    PageValidator.checkContiguous(contacts.size, contact.index)
                    contacts.add(contact)
                }
                PageValidator.checkContinuation(first, next, total)
            } catch (e: IllegalArgumentException) {
                throw LocalizedIOException(UiText(R.string.ferrite_err_page, e.message ?: ""), e)
            }
            first = next
        }
        return FerriteDownload(total, contacts)
    }

    /** Writes the channel, reads it back and fails unless name, RX frequency and zone match. Returns the read-back record. */
    fun writeChannel(index: Int, record: ByteArray): RadioRecords.Channel {
        requireReady()
        val expected = RadioRecords.Channel(index, record)
        val ack = request(FerriteProtocol.WRITE_MANY, FerriteProtocol.writeManyPayload(FerriteProtocol.CHANNEL, index, record), 15_000)
        if (ack.isEmpty() || (ack[0].toInt() and 255) != 1) throw FerriteVerifyException("no confirmation")
        val back = RadioRecords.readMany(request(FerriteProtocol.READ_MANY, FerriteProtocol.readManyPayload(FerriteProtocol.CHANNEL, index, 1), 12_000))
            .firstOrNull { it.index == index } ?: throw FerriteVerifyException("channel not returned")
        if (back.name != expected.name || back.rxHz != expected.rxHz || back.zone != expected.zone) throw FerriteVerifyException("fields differ")
        return back
    }

    /** Upserts the contact by callsign, then re-reads the whole book and requires the exact callsign and name back. */
    fun writeContact(callsign: String, name: String): FerriteDownload<RadioRecords.Contact> {
        requireReady()
        val record = RadioRecords.encodeContact(callsign, name)
        val ack = request(FerriteProtocol.WRITE_MANY, FerriteProtocol.writeManyPayload(FerriteProtocol.CONTACT, UPSERT_INDEX, record), 15_000)
        if (ack.isEmpty() || (ack[0].toInt() and 255) != 1) throw FerriteVerifyException("no confirmation")
        val book = readContacts()
        val expected = RadioRecords.Contact(0, record)
        if (book.records.none { it.callsign == expected.callsign && it.name == expected.name }) throw FerriteVerifyException("contact not found")
        return book
    }

    // Clock

    /** Sets the radio clock to [nowUtcSeconds] (UTC epoch) and returns what the radio answered. */
    fun syncClock(nowUtcSeconds: Long): FerriteClockResult {
        requireReady()
        val payload = try { FerriteProtocol.clockSetPayload(nowUtcSeconds) } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_err_clock_range), e)
        }
        val data = request(FerriteProtocol.CLOCK, payload, 12_000)
        val radio = try { FerriteProtocol.clockAnswerUtcSeconds(data) } catch (e: IllegalArgumentException) {
            throw LocalizedIOException(UiText(R.string.ferrite_err_clock_answer), e)
        }
        return FerriteClockResult(nowUtcSeconds, radio)
    }

    // APRS messages

    fun readMessages(): List<FerriteAprsMessage> {
        requireReady()
        val out = ArrayList<FerriteAprsMessage>()
        // An answer holds what fits in one frame: the rest is asked from where it stopped.
        var total = -1
        while (true) {
            val data = request(FerriteProtocol.MSGS, byteArrayOf(out.size.toByte(), (out.size ushr 8).toByte()), 12_000)
            val page = parseMessages(data)
            val count = FerriteProtocol.u16(data, 0)
            // The newest comes first: one that arrives between two pages moves all the others, so the list is read again.
            if (total >= 0 && count != total) { out.clear(); total = -1; continue }
            total = count
            out.addAll(page)
            if (page.isEmpty() || out.size >= count) return out
        }
    }

    /** Queues one APRS message in the radio, or throws. True: APRS mode is on and it goes now; false: it waits there for APRS mode. */
    fun sendMessage(to: String, text: String): Boolean {
        requireReady()
        val payload = try { FerriteProtocol.msgSendPayload(to, text) } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_err_aprs_input), e)
        }
        val data = request(FerriteProtocol.MSG_SEND, payload, 15_000)
        return data.isNotEmpty() && data[0].toInt() == 1
    }

    // Satellite list (native Ferrite SAT records)

    private fun readFixed(what: Int, first: Int, count: Int, length: Int, into: MutableMap<Int, ByteArray>): Int {
        val data = request(FerriteProtocol.READ_MANY, FerriteProtocol.readManyPayload(what, first, count), 12_000)
        return try { RadioRecords.readFixed(data, first, length, into) } catch (e: IllegalArgumentException) {
            throw LocalizedIOException(UiText(R.string.ferrite_err_page, e.message ?: ""), e)
        }
    }

    /** The satellites the radio holds, by place. */
    fun readSatellites(): Map<Int, ByteArray> {
        requireReady()
        val held = java.util.TreeMap<Int, ByteArray>()
        var first = 0
        while (first < SATELLITE_PLACES) first = readFixed(FerriteProtocol.SATELLITE, first, SATELLITE_PLACES - first, SATELLITE_BYTES, held)
        return held
    }

    private fun writeVerified(what: Int, index: Int, record: ByteArray) {
        val ack = request(FerriteProtocol.WRITE_MANY, FerriteProtocol.writeManyPayload(what, index, record), 20_000)
        if (ack.isEmpty() || ack[0].toInt() != 1) throw FerriteVerifyException("satellite not confirmed")
        val back = HashMap<Int, ByteArray>()
        readFixed(what, index, 1, record.size, back)
        if (!record.contentEquals(back[index])) throw FerriteVerifyException("satellite differs")
    }

    /**
     * Brings [records] ([TleSatelliteCodec]) into the radio's list without losing anything in it. A satellite already there only
     * gets newer orbital elements: name, flags, modes and tones stay. A new one goes to a free place if it has a transponder.
     */
    fun sendSatellites(records: List<ByteArray>): FerriteSatelliteResult {
        val held = readSatellites()
        val used = held.keys.toMutableSet()
        fun id(record: ByteArray) = FerriteProtocol.u32(record, 4)
        fun epochMs(record: ByteArray) = FerriteProtocol.u32(record, 24) * 1000 + FerriteProtocol.u16(record, 28)
        var updated = 0; var added = 0; var noRoom = 0
        for (record in records) {
            val same = held.filterValues { id(it) == id(record) || (id(record) == ISS && id(it) == ISS_PICTURES) }
            for ((place, old) in same) if (epochMs(record) > epochMs(old)) {
                writeVerified(FerriteProtocol.SATELLITE, place,
                    record.copyInto(old.copyOf(), TleSatelliteCodec.ELEMENTS_START, TleSatelliteCodec.ELEMENTS_START, TleSatelliteCodec.ELEMENTS_END))
                updated++
            }
            if (held.values.any { id(it) == id(record) } || record[2].toInt() == 0) continue
            val free = (0 until SATELLITE_PLACES).firstOrNull { it !in used }
            if (free == null) { noRoom++; continue }
            writeVerified(FerriteProtocol.SATELLITE, free, record)
            used.add(free)
            added++
        }
        if (updated + added > 0) {
            val info = HashMap<Int, ByteArray>()
            readFixed(FerriteProtocol.SAT_INFO, 0, 1, 16, info)
            writeVerified(FerriteProtocol.SAT_INFO, 0, TleSatelliteCodec.infoRecord(info[0]))
        }
        return FerriteSatelliteResult(updated, added, held.size - updated, noRoom)
    }

    internal fun parseMessages(data: ByteArray): List<FerriteAprsMessage> {
        if (data.size < 2) return emptyList()
        val out = ArrayList<FerriteAprsMessage>()
        val count = FerriteProtocol.u16(data, 0)
        var p = 2
        var n = 0
        while (n < count && p + 9 <= data.size) {
            val incoming = (data[p++].toInt() and 255) == 1
            val state = data[p++].toInt() and 255
            val tries = data[p++].toInt() and 255
            val age = FerriteProtocol.u32(data, p); p += 4
            val whoLen = data[p++].toInt() and 255
            if (p + whoLen + 1 > data.size) break
            val who = String(data, p, whoLen, Charsets.UTF_8); p += whoLen
            val textLen = data[p++].toInt() and 255
            if (p + textLen > data.size) break
            val text = String(data, p, textLen, Charsets.UTF_8); p += textLen
            out.add(FerriteAprsMessage(incoming, state, tries, age, who, text))
            n++
        }
        return out
    }
}
