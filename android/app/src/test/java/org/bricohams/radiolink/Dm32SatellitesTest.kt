package org.bricohams.radiolink

import org.bricohams.ferrite.sat.Tle as ParsedTle
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.RadioBytes
import org.bricohams.radio.Tle
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque
import java.util.Locale
import java.util.zip.CRC32

/** The radio side of the RadioFoundry satellite command, with its own checks. */
class Dm32SatellitesTest {
    private class Radio : RadioBytes {
        val frames = ArrayList<ByteArray>(); val operations = ArrayList<Int>()
        val ids = java.util.TreeMap<Int, Int>(); var profiles = ByteArray(0)
        var status = 0; var busy = 0; var breakAt = -1
        private var expected = 0; private var crc = 0; private var stream = ByteArray(0); private var staged = ByteArray(0)
        private val out = ArrayDeque<Byte>()
        override fun write(bytes: ByteArray, timeoutMs: Int) {
            frames.add(bytes)
            assertEquals(0xA5, bytes[0].toInt() and 255); assertEquals(0x5A, bytes[1].toInt())
            val body = bytes.copyOfRange(2, bytes.size - 2)
            assertEquals(FerriteProtocol.crc16(body, 0, body.size), FerriteProtocol.u16(bytes, bytes.size - 2))
            assertEquals(0x26, body[0].toInt()); assertEquals(body.size - 4, FerriteProtocol.u16(body, 2)); assertTrue(body.size - 4 <= 64)
            val payload = answer(body.copyOfRange(4, body.size))
            val reply = byteArrayOf(0xA6.toByte(), body[1], payload.size.toByte(), (payload.size shr 8).toByte()) + payload
            val sum = FerriteProtocol.crc16(reply, 0, reply.size)
            // Boot chatter and a stray sync byte come before the answer.
            (byteArrayOf(10, 0xA5.toByte(), 0xA5.toByte(), 0x5A) + reply + byteArrayOf(sum.toByte(), (sum shr 8).toByte())).forEach(out::add)
        }
        private fun answer(p: ByteArray): ByteArray {
            operations.add(p[0].toInt())
            if (status != 0) return byteArrayOf(status.toByte())
            if (busy > 0) { busy--; return byteArrayOf(3) }
            val b = ByteBuffer.wrap(p).order(ByteOrder.LITTLE_ENDIAN); b.get()
            fun reply(size: Int, fill: ByteBuffer.() -> Unit) = ByteBuffer.allocate(size + 1).order(ByteOrder.LITTLE_ENDIAN).apply { put(0); fill() }.array()
            return when (p[0].toInt()) {
                0 -> reply(5) { put(7); putShort(10); putShort(ids.size.toShort()) }
                1 -> reply(1 + ids.size * 8) { put(ids.size.toByte()); ids.forEach { (id, epoch) -> putInt(id); putInt(epoch) } }
                9 -> { expected = b.short.toInt(); b.short; crc = b.int; stream = ByteArray(0); staged = ByteArray(0); reply(2) { putShort(77) } }
                3 -> {
                    if (operations.count { it == 3 } == breakAt) return byteArrayOf(7)
                    assertEquals(77, b.short.toInt()); assertEquals(stream.size, b.short.toInt())
                    stream += p.copyOfRange(5, p.size); reply(2) { putShort(stream.size.toShort()) }
                }
                12 -> {
                    b.short; assertEquals(expected, b.get().toInt()); assertEquals(staged.size / 14, b.get().toInt())
                    assertEquals(p.size, 6 + 14 * b.get()); staged += p.copyOfRange(6, p.size); reply(0) {}
                }
                4 -> {
                    b.short; assertEquals(crc, b.int); assertEquals(crc, CRC32().apply { update(stream) }.value.toInt())
                    assertEquals(expected, staged.size / 14)
                    ids.clear()
                    val s = ByteBuffer.wrap(stream).order(ByteOrder.LITTLE_ENDIAN)
                    var previous = 0
                    while (s.hasRemaining()) {
                        val id = s.int; assertTrue(id > previous); previous = id
                        val name = ByteArray(s.get().toInt()).also { s.get(it) }; assertTrue(name.size in 1..48)
                        val lines = String(ByteArray(138).also { s.get(it) })
                        ids[id] = (ParsedTle.parse("X", lines.take(69), lines.drop(69)).epochMillis / 1000).toInt()
                    }
                    profiles = staged; reply(0) {}
                }
                5 -> reply(0) {}
                11 -> reply(1 + profiles.size) { put((profiles.size / 14).toByte()); put(profiles) }
                else -> byteArrayOf(2)
            }
        }
        override fun read(length: Int, timeoutMs: Int): ByteArray {
            if (out.size < length) throw IOException("silence")
            return ByteArray(length) { out.removeFirst() }
        }
        override fun close() {}
    }
    private fun check(line: String) = line + line.sumOf { if (it in '0'..'9') it - '0' else if (it == '-') 1 else 0 } % 10
    private fun tle(norad: Int, epoch: String = "26360.18679360") = Tle("SAT $norad",
        check("1 %05dU 98067A   %s  .00006108  00000-0  11495-3 0  999".format(Locale.ROOT, norad, epoch)),
        check("2 %05d  51.6324  74.7365 0006737 165.0456 195.0733 15.4998650060136".format(Locale.ROOT, norad)))
    private val catalog = (FM_SATELLITES.map { it.norad } + 7530).map { tle(it) }

    @Test fun framesAreExactAndNoiseIsSkipped() {
        assertEquals(0x29B1, FerriteProtocol.crc16("123456789".toByteArray(), 0, 9))
        val radio = Radio()
        assertEquals(0, Dm32Satellites(radio).count())
        assertArrayEquals(byteArrayOf(0xA5.toByte(), 0x5A, 0x26, 1, 1, 0, 0), radio.frames.single().copyOf(7))
    }

    @Test fun replacesTheWholeListAndReadsItBack() {
        val radio = Radio().apply { ids[7530] = 1; busy = 2 }
        assertEquals(9, Dm32Satellites(radio).replace(catalog))
        assertEquals(FM_SATELLITES.map { it.norad }.sorted(), radio.ids.keys.toList())
        assertEquals(3, radio.operations.count { it == 12 }) // 4 + 4 + 1
        val iss = ByteBuffer.wrap(radio.profiles).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(listOf(25544, 437_800_000, 145_990_000), listOf(iss.int, iss.int, iss.int)); assertEquals(670, iss.short.toInt())
        assertFalse(5 in radio.operations)
    }

    @Test fun aBrokenTransferIsAbortedAndNeverCommitted() {
        val radio = Radio().apply { breakAt = 4 }
        assertThrows(LocalizedIOException::class.java) { Dm32Satellites(radio).replace(catalog) }
        assertEquals(5, radio.operations.last()); assertFalse(4 in radio.operations); assertTrue(radio.ids.isEmpty())
    }

    @Test fun nothingIsWrittenToAnotherFirmwareOrOverNewerData() {
        fun refused(radio: Radio, text: Int) {
            val error = assertThrows(LocalizedIOException::class.java) { Dm32Satellites(radio).replace(catalog) }
            assertEquals(text, error.text.id); assertFalse(9 in radio.operations)
        }
        refused(Radio().apply { status = 4 }, R.string.dm32_sat_err_unsupported)
        refused(Radio().apply { status = 1 }, R.string.dm32_sat_err_unsupported)
        refused(Radio().apply { ids[25544] = Int.MAX_VALUE }, R.string.dm32_sat_err_newer)
        val empty = Radio()
        assertThrows(IllegalArgumentException::class.java) { Dm32Satellites(empty).replace(listOf(tle(7530))) }
        assertTrue(empty.frames.isEmpty())
    }
}
