package org.bricohams.radiolink

import org.bricohams.radio.RadioBytes
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.util.ArrayDeque
import java.util.zip.CRC32

/** The rules of Ferrite 0.9.x: answers carry type | 0x80, SLOT takes no spare bytes and 10 s of silence give the port to the terminal. */
class FerriteSessionTest {
    private class Radio(val pin: String? = null, val version: String = "v0.9.18") : FerriteTransport, RadioBytes {
        lateinit var session: FerriteSession
        var now = 0L
        var heard = -100_000L
        var authorised = pin == null
        val requests = ArrayList<List<Int>>()
        val channels = HashMap<Int, ByteArray>()
        var channel = 3; var freq = 14_552_000L; var mode = 0; var offset = 0; var split = 0; var tone = 0
        val flash = ByteArray(0x210000) { 0x5a }
        val satellites = java.util.TreeMap<Int, ByteArray>(); var info: ByteArray? = null; var clock = 0L; var forget = false
        var messages = 0
        /** Messages that come in after the first page. */
        var arriving = 0
        var refusal: String? = null; var power = byteArrayOf(0, 1, 0, 0x10, 89, 0x9a.toByte(), 0x1f, 1, 0)
        var busyOnce = false; var dropAt = 0; var writes = 0; var lose = 0; var losses = 0
        private val out = ArrayDeque<Byte>()

        /** Answers the frame, or null when it went to the terminal. */
        fun take(wire: ByteArray): ByteArray? {
            val body = if (wire[0].toInt() == 0) wire.copyOfRange(1, wire.size) else wire.also { if (now - heard >= 10_000) return null }
            heard = now
            val p = FerriteProtocol.decodeFrame(body.copyOf(body.size - 1))
            requests.add(listOf(p.type) + p.payload.map { it.toInt() and 255 })
            val answer = answer(p.type, p.payload) ?: return null
            if (p.type == lose && losses > 0) { losses--; return null }
            return FerriteProtocol.frame(p.type or 0x80, p.seq, answer)
        }
        private fun answer(type: Int, p: ByteArray): ByteArray? {
            if (type == FerriteProtocol.HELLO) return byteArrayOf(0, 1, 240.toByte(), if (authorised) 1 else 0, version.length.toByte()) +
                version.toByteArray() + byteArrayOf(1, 6, 3, 3, 0, 0, 0, 0)
            if (type == FerriteProtocol.AUTH) { authorised = String(p) == pin; return byteArrayOf(if (authorised) 0 else 5) }
            if (!authorised) return byteArrayOf(5)
            if (busyOnce) { busyOnce = false; return byteArrayOf(7) }
            if (type == FerriteProtocol.USED && p[0].toInt() >= FerriteProtocol.SATELLITE) return byteArrayOf(3)
            if (type == FerriteProtocol.READ_MANY && p[0].toInt() >= FerriteProtocol.SATELLITE) {
                val first = FerriteProtocol.u16(p, 1); val end = first + FerriteProtocol.u16(p, 3)
                val held = if (p[0].toInt() == FerriteProtocol.SATELLITE) satellites else info?.let { mapOf(0 to it) }.orEmpty()
                val at = held.keys.firstOrNull { it in first until end } // one record fills a frame
                val next = if (at == null) end else at + 1
                return byteArrayOf(0, next.toByte(), 0) + (at?.let { byteArrayOf(it.toByte(), 0, held.getValue(it).size.toByte()) + held.getValue(it) } ?: ByteArray(0))
            }
            return when (type) {
                FerriteProtocol.WRITE_MANY -> {
                    val record = p.copyOfRange(4, p.size)
                    check(record.size == p[3].toInt() and 255)
                    if (p[0].toInt() == FerriteProtocol.SAT_INFO) info = record else if (!forget) satellites[FerriteProtocol.u16(p, 1)] = record
                    byteArrayOf(0, 1)
                }
                FerriteProtocol.CLOCK -> { clock = FerriteProtocol.u32(p, 0); byteArrayOf(0) + p + byteArrayOf(1) }
                FerriteProtocol.SLOT -> slot(p)
                FerriteProtocol.TUNE -> { channel = FerriteProtocol.u16(p, 2); state(p[0]) }
                FerriteProtocol.USED -> {
                    val first = FerriteProtocol.u16(p, 1); val count = (channels.keys.maxOrNull() ?: -1) + 1
                    val bits = ByteArray((minOf(count - first, 1880) + 7) / 8)
                    channels.keys.filter { it in first until first + 1880 }.forEach { val i = it - first; bits[i / 8] = (bits[i / 8].toInt() or (1 shl i % 8)).toByte() }
                    byteArrayOf(0, count.toByte(), (count shr 8).toByte(), first.toByte(), (first shr 8).toByte()) + bits
                }
                FerriteProtocol.READ_MANY -> {
                    val first = FerriteProtocol.u16(p, 1); val next = first + FerriteProtocol.u16(p, 3)
                    var a = byteArrayOf(0, next.toByte(), (next shr 8).toByte())
                    for (i in first until next) channels[i]?.let { a = a + byteArrayOf(i.toByte(), (i shr 8).toByte(), it.size.toByte()) + it }
                    a
                }
                FerriteProtocol.DATA_WRITE -> {
                    if (++writes == dropAt) return null
                    val a = FerriteProtocol.u32(p, 1).toInt()
                    check(a >= 0x15D000 && a < 0x15D000 + 2 * 41 * 4096)
                    if (p[0].toInt() == 0) flash.fill(-1, a, a + 4096)
                    else for (i in 5 until p.size) flash[a + i - 5] = (flash[a + i - 5].toInt() and p[i].toInt()).toByte()
                    byteArrayOf(0)
                }
                FerriteProtocol.DATA_READ -> {
                    val a = FerriteProtocol.u32(p, 1).toInt()
                    if (p[0].toInt() == 0) byteArrayOf(0) + flash.copyOfRange(a, a + p[5])
                    else ByteArray(5).also { FerriteProtocol.putU32(it, 1, CRC32().apply { update(flash, a, FerriteProtocol.u32(p, 5).toInt()) }.value) }
                }
                FerriteProtocol.STATE -> power
                FerriteProtocol.MSGS -> { // three fit in a frame
                    val from = FerriteProtocol.u16(p, 0)
                    if (from > 0) { messages += arriving; arriving = 0 }
                    (from until minOf(messages, from + 3)).fold(byteArrayOf(0, messages.toByte(), 0)) { a, i ->
                        a + byteArrayOf(1, 0, 0, 0, 0, 0, 0, 3) + "EA5".toByteArray() + byteArrayOf(2) + "M$i".toByteArray()
                    }
                }
                else -> byteArrayOf(2)
            }
        }
        private fun slot(p: ByteArray): ByteArray {
            if (p.size == 1) return state(p[0])
            refusal?.let { return byteArrayOf(3) + it.toByteArray() }
            val m = p[1].toInt() and 255; var o = 2
            if (m and 32 != 0) channel = 0xffff
            if (m and 1 != 0) { freq = FerriteProtocol.u32(p, o); o += 4 }
            if (m and 2 != 0) mode = p[o++].toInt()
            if (m and 16 != 0) { tone = FerriteProtocol.u16(p, o); o += 2 }
            if (m and 128 != 0) { offset = FerriteProtocol.u32(p, o).toInt(); split = p[o + 4].toInt(); o += 5 }
            return if (o != p.size) byteArrayOf(3) else state(p[0])
        }
        private fun state(slot: Byte) = ByteArray(20).also {
            it[1] = slot; it[2] = 1; FerriteProtocol.putU16(it, 3, channel); FerriteProtocol.putU32(it, 5, freq)
            it[9] = mode.toByte(); FerriteProtocol.putU16(it, 13, tone); FerriteProtocol.putU32(it, 15, offset.toLong() and 0xffffffffL); it[19] = split.toByte()
        }
        // Bluetooth
        override fun send(wire: ByteArray) { take(wire)?.let(session::onBytes) }
        // Cable
        override fun write(bytes: ByteArray, timeoutMs: Int) { if (bytes.size > 1) take(bytes)?.forEach(out::add) }
        override fun read(length: Int, timeoutMs: Int): ByteArray { if (out.size < length) throw IOException("silence"); return ByteArray(length) { out.removeFirst() } }
        override fun close() {}
    }
    private fun connect(radio: Radio) = FerriteSession(radio, 100) { radio.now }.also { radio.session = it }
    private fun record(name: String) = ByteArray(41).also { FerriteProtocol.putU32(it, 4, 14_550_000); name.toByteArray().copyInto(it, 8) }

    @Test fun greetsOnceAndReadsEveryChannelAfterASlowPin() {
        val radio = Radio(pin = "4321")
        listOf(0, 7, 1900, 3999).forEach { radio.channels[it] = record("CH$it") }
        val link = connect(radio)
        assertFalse(link.negotiate().authorised)
        assertEquals(1, radio.requests.size)
        radio.now = 60_000 // the operator types the PIN slowly
        assertEquals("v0.9.18", link.authenticate("4321").firmware)
        radio.now = 120_000
        val all = link.readChannels()
        assertTrue(all.complete)
        assertEquals(listOf(0, 7, 1900, 3999), all.records.map { it.index })
    }

    @Test fun readsTheBatteryAndAcceptsARadioWithoutIt() {
        val radio = Radio(); val link = connect(radio).also { it.negotiate() }
        assertEquals(FerriteBattery(89, 8.09, false), link.readBattery())
        val full = radio.power.copyOf(104)
        for ((flags, slotC, aprs) in listOf(Triple(16, 16, FerriteAprs.PAGER), Triple(32, 16, FerriteAprs.KISS), Triple(0, 16, FerriteAprs.ON), Triple(0, 0, FerriteAprs.OFF))) {
            radio.power = full.copyOf().also { it[3] = flags.toByte(); it[75] = slotC.toByte() }
            assertEquals(aprs, link.readBattery()!!.aprs)
        }
        radio.power = full.copyOf(9)
        radio.power[3] = 8
        assertTrue(link.readBattery()!!.low)
        radio.power[1] = 2 // another layout: no number is better than a wrong one
        assertNull(link.readBattery())
        radio.power = byteArrayOf(2)
        assertThrows(IOException::class.java) { link.readBattery() }
    }

    @Test fun oneLostTuningDoesNotEndThePass() {
        val radio = Radio()
        val port = FerriteCatPort(connect(radio).also { it.negotiate() })
        assertTrue(port.acquire())
        radio.lose = FerriteProtocol.SLOT; radio.losses = 1
        port.tune(436_795_000, 145_990_000)
        assertTrue(port.held)
        assertEquals(43_679_500L, radio.freq)
    }

    @Test fun messagesThatDoNotFitInOneAnswerAreAskedForToo() {
        val radio = Radio().apply { messages = 7 }
        assertEquals((0 until 7).map { "M$it" }, connect(radio).also { it.negotiate() }.readMessages().map { it.text })
    }

    @Test fun aMessageThatArrivesWhileTheListIsReadIsNotLostNorAnotherRepeated() {
        val radio = Radio().apply { messages = 7; arriving = 1 }
        val texts = connect(radio).also { it.negotiate() }.readMessages().map { it.text }
        assertEquals(8, texts.size)
        assertEquals(texts.distinct(), texts)
    }

    @Test fun oneLostAnswerDoesNotLoseTheWholeDownload() {
        val radio = Radio()
        listOf(0, 7).forEach { radio.channels[it] = record("CH$it") }
        val link = connect(radio).also { it.negotiate() }
        for (type in listOf(FerriteProtocol.USED, FerriteProtocol.READ_MANY)) {
            radio.lose = type; radio.losses = 1
            assertEquals(listOf(0, 7), link.readChannels().records.map { it.index })
            radio.losses = 2 // two in a row: the radio is not there
            assertThrows(IOException::class.java) { link.request(type, byteArrayOf(0, 0, 0, 1, 0)) }
        }
        radio.lose = FerriteProtocol.TUNE; radio.losses = 1
        val before = radio.requests.count { it[0] == FerriteProtocol.TUNE }
        assertThrows(IOException::class.java) { link.tuneChannel(0, 5) }
        assertEquals("a change is never repeated", before + 1, radio.requests.count { it[0] == FerriteProtocol.TUNE })
    }

    @Test fun controlsFrequencyModeAndChannel() {
        val radio = Radio()
        val link = connect(radio).also { it.negotiate() }
        assertEquals(3, link.readSlot(0).channel)
        val tuned = link.tuneSlot(0, 433_500_000, FerriteSession.MODES["NFM"])
        assertEquals(433_500_000L, tuned.rxHz); assertEquals(1, tuned.mode); assertNull(tuned.channel)
        assertEquals(12, link.tuneChannel(0, 12).channel)
        radio.busyOnce = true
        assertEquals(12, link.readSlot(0).channel)
    }

    @Test fun satellitePortUsesSplitAndGoesBackToSimplex() {
        val radio = Radio()
        radio.mode = 2
        val port = FerriteCatPort(connect(radio).also { it.negotiate() })
        assertTrue(port.acquire())
        port.tune(436_795_000, 145_990_000)
        assertEquals(43_679_500L, radio.freq); assertEquals(14_599_000, radio.offset); assertEquals(1, radio.split)
        assertEquals("FM whatever the VFO was in", 0, radio.mode)
        port.tune(145_800_000, 0)
        assertEquals(0, radio.offset); assertEquals(0, radio.split)
        port.release()
        assertThrows(IOException::class.java) { port.tune(145_800_000, 0) }
    }

    @Test fun satellitePortSendsTheToneAndPutsTheOldOneBack() {
        val radio = Radio().apply { tone = 885 }
        val session = connect(radio).also { it.negotiate() }
        val port = FerriteCatPort(session, tone = 670)
        assertTrue(port.acquire())
        port.tune(436_795_000, 145_850_000)
        assertEquals(670, radio.tone)
        port.release()
        assertEquals(885, radio.tone)
        FerriteCatPort(session).let { it.acquire(); it.tune(436_795_000, 145_850_000); it.release() }
        assertEquals("unknown satellite: the tone is left alone", 885, radio.tone)
        port.acquire(); port.tune(436_795_000, 145_850_000)
        radio.channel = 3 // the operator went to a channel: its tone is not ours
        port.release()
        assertEquals(670, radio.tone)
    }

    @Test fun afterThePassTheRadioGoesBackToWhereItWas() {
        val radio = Radio().apply { channel = 0xffff; freq = 14_550_000; mode = 1 }
        val port = FerriteCatPort(connect(radio).also { it.negotiate() })
        fun pass() { assertTrue(port.acquire()); port.tune(436_795_000, 145_990_000) }
        pass(); port.release()
        assertEquals(14_550_000L, radio.freq); assertEquals(1, radio.mode)
        assertEquals(0, radio.offset); assertEquals(0, radio.split)
        radio.offset = -60_000 // a repeater shift stays a shift: it must keep following the VFO
        pass(); port.release()
        assertEquals(-60_000, radio.offset); assertEquals(0, radio.split)
        radio.offset = 14_490_000; radio.split = 1
        pass(); port.release()
        assertEquals(14_490_000, radio.offset); assertEquals(1, radio.split)
        radio.channel = 3
        pass(); port.release()
        assertEquals("a memory channel comes back too", 3, radio.channel)
        radio.channel = 0xffff
        pass(); radio.freq = 44_650_000 // the operator already tuned somewhere else
        port.release()
        assertEquals(44_650_000L, radio.freq)
        val before = radio.freq
        assertTrue(port.acquire()); port.release()
        assertEquals("nothing was tuned: nothing is written", before, radio.freq)
    }

    @Test fun aTuningWhoseAnswerIsLostIsUndoneToo() {
        val radio = Radio().apply { channel = 0xffff; freq = 14_550_000; tone = 885 }
        val port = FerriteCatPort(connect(radio).also { it.negotiate() }, tone = 670)
        fun lost(rxHz: Long) {
            radio.lose = FerriteProtocol.SLOT; radio.losses = 2
            assertThrows(IOException::class.java) { port.tune(rxHz, 145_990_000) }
            port.release()
            assertEquals(14_550_000L, radio.freq); assertEquals(0, radio.split); assertEquals(885, radio.tone)
        }
        assertTrue(port.acquire()); lost(436_795_000)
        assertTrue(port.acquire()); port.tune(436_795_000, 145_990_000); lost(436_794_000)
    }

    @Test fun aRejectedPinIsNotReady() {
        val link = connect(Radio(pin = "4321")).also { it.negotiate() }
        assertThrows(FerriteStatusException::class.java) { link.authenticate("1111") }
        assertFalse(link.ready)
    }

    private fun cable(radio: Radio) = FerriteCableTransport(radio).let { t -> FerriteSession(t, 20).also { t.session = it; t.open() } }

    @Test fun pictureGoesWholeIntoItsSlotOverTheCable() {
        val radio = Radio().apply { dropAt = 60 }
        val pixels = FerriteSstv.rgb565(IntArray(320 * 256) { it * 7919 })
        FerriteSstv.upload(cable(radio), 1, pixels, "Balcón")
        val base = FerriteSstv.slotAddress(1).toInt()
        assertArrayEquals(pixels, radio.flash.copyOfRange(base + 4096, base + 4096 + pixels.size))
        assertArrayEquals(byteArrayOf(83, 83, 84, 86, 1, 2, 0, -2, 64, 1, 0, 1), radio.flash.copyOfRange(base, base + 12))
        assertEquals("Balcon", String(radio.flash, base + 20, 6))
        assertEquals(0x5a, radio.flash[base - 1].toInt())
        assertArrayEquals(byteArrayOf(0, -8), FerriteSstv.rgb565(IntArray(320 * 256) { 0xffff0000.toInt() }).copyOf(2))
    }

    @Test fun olderFirmwareIsNeverWritten() {
        for ((version, slot) in listOf("v0.9.5" to 0, "v0.9.10" to 1)) {
            val radio = Radio(version = version)
            assertThrows(IOException::class.java) { FerriteSstv.upload(cable(radio), slot, ByteArray(320 * 256 * 2), "x") }
            assertEquals(0, radio.writes)
        }
    }

    @Test fun pttOnlyPausesTheDoppler() {
        val radio = Radio()
        val port = FerriteCatPort(connect(radio).also { it.negotiate() })
        assertTrue(port.acquire())
        radio.refusal = "transmitting: nothing changes while keyed (TX-22)"
        port.tune(436_795_000, 145_850_000)
        assertTrue(port.held)
        radio.refusal = null
        port.tune(436_796_000, 145_850_000)
        assertEquals(43_679_600L, radio.freq)
        radio.refusal = "channel only"
        assertThrows(FerriteStatusException::class.java) { port.tune(436_797_000, 145_850_000) }
    }

    /** Place 0 of the owner's radio: the ISS with five modes (READ_MANY answer, 2026-12-26). */
    private val issAnswer = ("010000009800000500c86300004953530000000000000000000000000035ecb732bf020000485fc61ee07f2840207bb05438baf9811f1b00002bd8615c94b69a38" +
        "00000000000000000000000058c3de00a0079c029e020000000000006879dc002079de000000000000000000c08edd002079de00000000000000000000000000f8a59b0200000000" +
        "02000000e482de00e482de000000000001000000").chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    private fun iss() = java.util.TreeMap<Int, ByteArray>().also { assertEquals(1, RadioRecords.readFixed(issAnswer, 0, 152, it)) }.getValue(0)
    private fun tle(line: String) = line + line.sumOf { if (it in '0'..'9') it - '0' else if (it == '-') 1 else 0 } % 10
    private fun line1(norad: Int, epoch: String) = tle("1 %05dU 98067A   %s  .00006108  00000-0  11495-3 0  999".format(java.util.Locale.ROOT, norad, epoch))
    private fun line2(norad: Int) = tle("2 %05d  51.6324  74.7365 0006737 165.0456 195.0733 15.4998650060136".format(java.util.Locale.ROOT, norad))
    private fun fm(norad: Int, epoch: String = "26360.18679360") =
        TleSatelliteCodec.encode("NEW", line1(norad, epoch), line2(norad), 0, 145.85, 436.795, 0, 670, 744)

    @Test fun satellitesAlreadyInTheRadioOnlyGetFreshElements() {
        val old = iss()
        assertEquals(25544L, FerriteProtocol.u32(old, 4)); assertEquals(5, old[2].toInt())
        val pictures = old.copyOf().also { FerriteProtocol.putU32(it, 4, 2_000_025_544L) }
        val other = old.copyOf().also { FerriteProtocol.putU32(it, 4, 43678) }
        val radio = Radio().apply {
            satellites[0] = old; satellites[1] = pictures; satellites[5] = other
            info = ByteArray(16).also { FerriteProtocol.putU16(it, 0, 13) }
        }
        val link = connect(radio).also { it.negotiate() }
        val orbit = TleSatelliteCodec.orbit("X", line1(99999, "26360.18679360"), line2(99999))
        assertEquals(FerriteSatelliteResult(updated = 2, added = 1, kept = 1, noRoom = 0), link.sendSatellites(listOf(fm(25544), fm(27607), orbit)))
        assertEquals(setOf(0, 1, 2, 5), radio.satellites.keys)
        for ((place, before) in listOf(0 to old, 1 to pictures)) {
            val now = radio.satellites.getValue(place)
            assertArrayEquals(before.copyOf(24), now.copyOf(24))
            assertArrayEquals(fm(25544).copyOfRange(24, 60), now.copyOfRange(24, 60))
            assertArrayEquals(before.copyOfRange(60, 152), now.copyOfRange(60, 152))
        }
        assertArrayEquals(fm(27607), radio.satellites[2])
        assertArrayEquals(other, radio.satellites[5])
        assertEquals("declination kept", 13, FerriteProtocol.u16(radio.info!!, 0))
        assertTrue(FerriteProtocol.u32(radio.info!!, 8) > 0)
    }

    @Test fun olderElementsAndFullListsChangeNothing() {
        val radio = Radio().apply { for (i in 0 until 32) satellites[i] = iss().also { if (i > 0) FerriteProtocol.putU32(it, 4, 50_000L + i) } }
        val before = radio.satellites.mapValues { it.value.copyOf() }
        val link = connect(radio).also { it.negotiate() }
        assertEquals(FerriteSatelliteResult(0, 0, 32, 1), link.sendSatellites(listOf(fm(25544, "26300.00000000"), fm(27607))))
        before.forEach { (i, record) -> assertArrayEquals(record, radio.satellites[i]) }
        assertNull(radio.info)
    }

    @Test fun aSatelliteThatDoesNotReadBackIsAnError() {
        val link = connect(Radio().apply { forget = true }).also { it.negotiate() }
        assertThrows(FerriteVerifyException::class.java) { link.sendSatellites(listOf(fm(27607))) }
        val odd = connect(Radio().apply { satellites[0] = ByteArray(100) }).also { it.negotiate() }
        assertThrows(IOException::class.java) { odd.sendSatellites(listOf(fm(27607))) }
    }
}
