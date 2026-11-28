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
    val satellites: Boolean,
    val raw: ByteArray
)

internal data class FerriteDownload<T>(val announced: Int, val records: List<T>) {
    val complete: Boolean get() = PageValidator.isComplete(announced, records.size)
}

internal data class FerriteClockResult(val sentUtc: Long, val radioUtc: Long) {
    val deltaSeconds: Long get() = Math.abs(radioUtc - sentUtc)
    val synchronised: Boolean get() = deltaSeconds <= 3
}

internal data class FerriteAprsMessage(
    val incoming: Boolean, val state: Int, val tries: Int, val ageSeconds: Long, val who: String, val text: String
)

/**
 * One Ferrite Link conversation: framing, one-request-at-a-time matching by sequence number and the typed operations
 * the app needs. All blocking calls must run off the UI thread. When the transport goes away every pending request
 * fails at once, so callers (CAT sessions) always reach a safe state.
 */
internal class FerriteSession(private val transport: FerriteTransport, private val defaultTimeoutMs: Long = 8_000) {
    companion object {
        const val MAX_FRAME = 300
        const val SLOT = 0x16
        const val PAGE = 5
        const val UPSERT_INDEX = 0xffff
        const val MAX_CHANNEL_SLOTS = 4000
        private val PIN = Regex("[0-9]{4,6}")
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

    /** Sends one request and returns the body after the status byte. */
    fun request(type: Int, payload: ByteArray, timeoutMs: Long = defaultTimeoutMs): ByteArray = synchronized(requestLock) {
        val current: Pending
        synchronized(stateLock) {
            if (closed) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
            current = Pending(type, seq and 255)
            seq++
            pending = current
        }
        try {
            transport.send(FerriteProtocol.frame(type, current.seq, payload))
        } catch (error: IOException) {
            synchronized(stateLock) { if (pending === current) pending = null }
            throw error
        }
        val answered = current.latch.await(timeoutMs, TimeUnit.MILLISECONDS)
        synchronized(stateLock) { if (pending === current) pending = null }
        if (!answered) throw LocalizedIOException(UiText(R.string.ferrite_err_timeout))
        current.error?.let { throw it }
        current.data ?: throw LocalizedIOException(UiText(R.string.ferrite_err_no_status))
    }

    // HELLO / AUTH

    /** Negotiates Link v3 and falls back to v1. The radio tells whether a PIN is still needed. */
    fun negotiate(): FerriteHello {
        val result = try {
            helloVersion(FerriteProtocol.PROTOCOL)
        } catch (error: IOException) {
            if (closed) throw error
            helloVersion(FerriteProtocol.LEGACY_PROTOCOL)
        }
        hello = result
        return result
    }

    private fun helloVersion(version: Int): FerriteHello {
        val data = request(FerriteProtocol.HELLO, FerriteProtocol.helloPayload(version), 10_000)
        if (data.size < 3) throw LocalizedIOException(UiText(R.string.ferrite_err_hello_short))
        val reported = data[0].toInt() and 255
        if (reported != version) throw LocalizedIOException(UiText(R.string.ferrite_err_protocol, reported))
        return FerriteHello(version, (data[2].toInt() and 255) != 0, FerriteProtocol.firmwareVersion(data),
            version >= 3 && satelliteCapability(data), data)
    }

    /** HELLO body after status: protocol, max payload, authorised, len+firmware, build kind, caps1, caps2 (bit 2 = SAT). */
    private fun satelliteCapability(data: ByteArray): Boolean {
        var p = 3
        if (p >= data.size) return false
        p += (data[p].toInt() and 255) + 1
        p += 2
        return p < data.size && (data[p].toInt() and 0x04) != 0
    }

    /** The PIN is sent once and never stored or logged. */
    fun authenticate(pin: String): FerriteHello {
        if (!PIN.matches(pin)) throw LocalizedArgumentException(UiText(R.string.ferrite_err_pin_format))
        request(FerriteProtocol.AUTH, FerriteProtocol.authPayload(pin), 10_000)
        val current = hello?.protocol ?: FerriteProtocol.PROTOCOL
        val again = helloVersion(current)
        hello = again
        if (!again.authorised) throw LocalizedIOException(UiText(R.string.ferrite_err_auth))
        return again
    }

    fun requireReady() {
        if (closed) throw LocalizedIOException(UiText(R.string.ferrite_err_disconnected))
        if (hello?.authorised != true) throw LocalizedIOException(UiText(R.string.ferrite_err_not_authorised))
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
        val data = request(FerriteProtocol.MSGS, byteArrayOf(0, 0), 12_000)
        return parseMessages(data)
    }

    /** Queues one APRS message in the radio. The firmware owns PTT; this only hands the text over. */
    fun sendMessage(to: String, text: String): Boolean {
        requireReady()
        val payload = try { FerriteProtocol.msgSendPayload(to, text) } catch (e: IllegalArgumentException) {
            throw LocalizedArgumentException(UiText(R.string.ferrite_err_aprs_input), e)
        }
        val data = request(FerriteProtocol.MSG_SEND, payload, 15_000)
        return data.isNotEmpty() && data[0].toInt() == 1
    }

    // Satellite list (native Ferrite SAT records; needs Link v3 with the SAT capability)

    fun writeSatellite(index: Int, record: ByteArray) {
        requireReady()
        if (hello?.satellites != true) throw LocalizedIOException(UiText(R.string.ferrite_err_no_sat))
        val ack = request(FerriteProtocol.WRITE_MANY, FerriteProtocol.writeManyPayload(FerriteProtocol.SATELLITE, index, record), 20_000)
        if (ack.isEmpty() || ack[0].toInt() != 1) throw FerriteVerifyException("satellite not confirmed")
        request(FerriteProtocol.WRITE_MANY, FerriteProtocol.writeManyPayload(FerriteProtocol.SAT_INFO, 0, TleSatelliteCodec.infoRecord()), 15_000)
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
