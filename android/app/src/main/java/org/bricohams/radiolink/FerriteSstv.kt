package org.bricohams.radiolink

import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.RadioBytes
import org.bricohams.radio.UiText
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.text.Normalizer
import java.util.zip.CRC32

/** Ferrite Link over the programming cable, half duplex: [send] writes the frame and reads until its answer. */
internal class FerriteCableTransport(private val port: RadioBytes) : FerriteTransport {
    lateinit var session: FerriteSession

    /** Ctrl-C closes the radio's terminal if it holds the cable; the session's first frame brings the 0x00. */
    fun open() {
        port.write(byteArrayOf(3), WRITE_MS)
        Thread.sleep(300)
        port.discardPending()
    }

    override fun send(wire: ByteArray) {
        port.write(wire, WRITE_MS)
        val frame = ByteArrayOutputStream()
        while (true) {
            // Silence ends the wait: the session reports the timeout and the caller decides whether to ask again.
            val byte = try { port.read(1, ANSWER_MS) } catch (_: IOException) { return }
            session.onBytes(byte)
            if (byte[0].toInt() != 0) { if (frame.size() < FerriteSession.MAX_FRAME) frame.write(byte[0].toInt()); continue }
            val answer = try { FerriteProtocol.decodeFrame(frame.toByteArray()).type and 0x80 != 0 } catch (_: IllegalArgumentException) { false }
            if (answer) return
            frame.reset()
        }
    }

    override fun close() { try { port.close() } catch (_: IOException) { /* already unplugged */ } }

    private companion object { const val WRITE_MS = 2_000; const val ANSWER_MS = 2_000 }
}

/**
 * SSTV pictures to send, written into Ferrite's own picture slots. The firmware takes them on the cable only. A slot is a
 * header sector and 320 x 256 RGB565 rows; the header goes last, so a broken upload leaves an empty slot.
 */
internal object FerriteSstv {
    const val WIDTH = 320
    const val LINES = 256
    private const val START = 0x15D000L
    private const val SECTOR = 4096
    private const val SECTORS = 41
    private const val CHUNK = 64
    private const val HEADER = 64
    private const val LAYOUT = 3

    fun slotAddress(slot: Int): Long = START + slot * SECTORS * SECTOR.toLong()

    /** Pictures to send this radio holds: one from 0.9.6, two from 0.9.12, none before or on another radio. */
    fun sendSlots(hello: FerriteHello): Int {
        val v = Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)").find(hello.firmware)?.groupValues?.drop(1)?.map { it.toIntOrNull() ?: return 0 } ?: return 0
        val after = 4 + (hello.raw[3].toInt() and 255) // build, caps, layout own, layout found, lists (4), then the model unless it is the RT-950 Pro
        if (hello.raw.size < after + 4 || hello.raw[after + 2].toInt() != LAYOUT || hello.raw[after + 3].toInt() != LAYOUT) return 0
        if (hello.raw.size > after + 8 && hello.raw[after + 8].toInt() != 1) return 0
        val number = v[0] * 1_000_000 + v[1] * 1_000 + v[2]
        return if (number >= 9_012) 2 else if (number >= 9_006) 1 else 0
    }

    /** ARGB pixels to the slot's little-endian RGB565 rows. */
    fun rgb565(argb: IntArray): ByteArray {
        require(argb.size == WIDTH * LINES) { "picture" }
        val out = ByteArray(argb.size * 2)
        argb.forEachIndexed { i, c ->
            val v = ((c shr 19) and 0x1f shl 11) or ((c shr 10) and 0x3f shl 5) or ((c shr 3) and 0x1f)
            out[i * 2] = v.toByte(); out[i * 2 + 1] = (v shr 8).toByte()
        }
        return out
    }

    private fun header(name: String): ByteArray {
        val b = ByteArray(HEADER) { -1 }
        "SSTV".toByteArray(Charsets.US_ASCII).copyInto(b)
        byteArrayOf(1, 2, 0, 0xfe.toByte()).copyInto(b, 4) // format, to send, no VIS, complete
        FerriteProtocol.putU16(b, 8, WIDTH); FerriteProtocol.putU16(b, 10, LINES)
        b.fill(0, 12, 40)
        Normalizer.normalize(name, Normalizer.Form.NFD).filter { it in ' '..'~' }.take(16).toByteArray(Charsets.US_ASCII).copyInto(b, 20)
        return b
    }

    fun upload(session: FerriteSession, slot: Int, pixels: ByteArray, name: String, progress: (Int, Int) -> Unit = { _, _ -> }) {
        require(pixels.size == WIDTH * LINES * 2) { "picture" }
        val hello = session.hello ?: session.negotiate()
        if (slot !in 0 until sendSlots(hello)) throw LocalizedIOException(UiText(R.string.ferrite_sstv_err_slot, hello.firmware))
        // Erasing or programming the same bytes again changes nothing, so a lost answer is simply asked again.
        fun ask(type: Int, op: Int, address: Long, rest: ByteArray = ByteArray(0)): ByteArray {
            val payload = ByteArray(5) + rest
            payload[0] = op.toByte(); FerriteProtocol.putU32(payload, 1, address)
            var lost = 0
            while (true) {
                try { return session.request(type, payload) } catch (error: IOException) {
                    if (error is FerriteStatusException || session.closed || ++lost > 3) throw error
                }
            }
        }
        val base = slotAddress(slot)
        val data = base + SECTOR
        val total = SECTORS + pixels.size / CHUNK
        for (i in 0 until SECTORS) { ask(FerriteProtocol.DATA_WRITE, 0, base + i * SECTOR); progress(i + 1, total) }
        for (o in pixels.indices step CHUNK) {
            val part = pixels.copyOfRange(o, o + CHUNK)
            if (part.any { it.toInt() != -1 }) ask(FerriteProtocol.DATA_WRITE, 1, data + o, part) // erased flash already reads 0xFF
            progress(SECTORS + o / CHUNK + 1, total)
        }
        val length = 0x8000
        for (o in pixels.indices step length) {
            val size = ByteArray(4).also { FerriteProtocol.putU32(it, 0, length.toLong()) }
            val back = ask(FerriteProtocol.DATA_READ, 1, data + o, size)
            val crc = CRC32().apply { update(pixels, o, length) }.value
            if (back.size < 4 || FerriteProtocol.u32(back, 0) != crc) throw FerriteVerifyException("picture CRC")
        }
        val head = header(name)
        ask(FerriteProtocol.DATA_WRITE, 1, base, head)
        if (!ask(FerriteProtocol.DATA_READ, 0, base, byteArrayOf(HEADER.toByte())).contentEquals(head)) throw FerriteVerifyException("picture header")
    }
}
