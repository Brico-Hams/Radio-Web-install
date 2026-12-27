package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.util.zip.CRC32

/** Simulated DM-32UV: a data flash behind the open-firmware CPS protocol, with synthetic channels only. */
internal class FakeDm32(val flash: ByteArray = flash()) : RadioBytes {
    var type = 6
    var flashId = 0x4018
    var answers = true
    var closed = false
    /** Exchanges left before the cable is pulled. */
    var disconnectAfter = Int.MAX_VALUE
    /** Requests (counted from now) whose reply is lost. */
    var losses = 0
    /** Wire sector whose commit stores one wrong byte. */
    var corrupt = -1
    val committed = ArrayList<Int>()
    /** The cable goes right after this many sectors are stored. */
    var pullAfterCommits = Int.MAX_VALUE
    val commands = ArrayList<String>()
    private val out = ArrayDeque<Byte>()
    private var pending: ByteArray? = null
    private var pendingSector = 0

    private fun n(b: ByteArray, at: Int, size: Int) = (0 until size).fold(0) { v, i -> (v shl 8) or (b[at + i].toInt() and 255) }
    private fun reply(vararg v: Int) = v.forEach { out.add(it.toByte()) }
    private val refuse get() = reply(0x2D)

    override fun write(bytes: ByteArray, timeoutMs: Int) {
        if (disconnectAfter-- <= 0) throw IOException("detached")
        if (!answers) return
        if (losses > 0) { losses--; return }
        when (bytes[0].toInt()) {
            0x43 -> { commands += "C${bytes[1]}" + if (bytes[1].toInt() == 6) ".${bytes[2]}" else ""; refuse }
            0x52 -> read(bytes[1].toInt(), n(bytes, 2, 4), n(bytes, 6, 2))
            0x58 -> store(bytes)
            else -> fail("unknown request ${bytes[0]}")
        }
    }

    private fun read(area: Int, address: Int, length: Int) {
        val data = when (area) {
            9 -> ByteArray(46).also { d ->
                fun u32(at: Int, v: Int) { for (i in 0..3) d[at + i] = (v shr 8 * i).toByte() }
                u32(0, 3); u32(4, type); u32(40, flashId)
                "test-build".toByteArray().copyInto(d, 8); "20261201120000".toByteArray().copyInto(d, 24)
            }
            1 -> flash.copyOfRange(address, address + length)
            else -> { refuse; return }
        }
        reply(0x52, data.size shr 8, data.size and 255)
        data.forEach(out::add)
    }

    private fun store(b: ByteArray) {
        when (b[1].toInt()) {
            1 -> if (pending != null) { pending = null; refuse } else {
                pendingSector = n(b, 2, 3)
                pending = flash.copyOfRange(pendingSector * 4096, pendingSector * 4096 + 4096)
                reply(0x58, 1)
            }
            2 -> {
                b.copyInto(pending!!, n(b, 2, 4) - pendingSector * 4096, 8, 8 + n(b, 6, 2))
                reply(0x58, 2)
            }
            3 -> {
                val data = pending!!
                if (pendingSector == corrupt) data[0] = (data[0].toInt() xor 1).toByte()
                data.copyInto(flash, pendingSector * 4096)
                committed += pendingSector
                pending = null
                reply(0x58, 3)
                if (committed.size == pullAfterCommits) disconnectAfter = 0
            }
            else -> fail("unknown write ${b[1]}")
        }
    }

    override fun read(length: Int, timeoutMs: Int): ByteArray {
        require(length in 1..1024) // RadioReadBuffer limit
        if (disconnectAfter < 0) throw IOException("detached")
        if (out.size < length) throw IOException("timeout")
        return ByteArray(length) { out.removeFirst() }
    }
    override fun close() { closed = true }

    companion object {
        fun flash(image: ByteArray = image()) = ByteArray(0x820000) { -1 }.also { flash ->
            // Factory calibration: a page tagged 2 that starts with the 400.0 / 470.0 MHz limits.
            byteArrayOf(0x00, 0x40, 0x00, 0x47).copyInto(flash, 0x5000)
            flash[0x5FFF] = 2
            image.copyInto(flash, 0x700000)
        }

        fun image() = ByteArray(Dm32Codeplug.IMAGE_SIZE) { -1 }.also { image ->
            for (bank in 0 until 8) image.fill(0, bitmap(bank), bitmap(bank) + 16)
            channel(image, 1, "SIMPLEX", 14550000, 14550000)
            channel(image, 2, "TEST R1", 14560000, 14500000, rxTone = 0x0885, txTone = 0xC023)
            channel(image, 129, "TEST DMR", 43850000, 43090000, mode = 1, flags = 0xA4)
        }

        private fun bitmap(bank: Int) = if (bank == 0) 0x3780 else 0x9B1B0 + (bank - 1) * 7184

        fun channel(image: ByteArray, number: Int, name: String, rx: Int, tx: Int, mode: Int = 0, flags: Int = 0xF0,
            rxTone: Int = 0xFFFF, txTone: Int = 0xFFFF) {
            val index = (number - 1) % 128
            val map = bitmap((number - 1) / 128)
            image[map + index / 8] = (image[map + index / 8].toInt() or (1 shl index % 8)).toByte()
            // Every byte the app does not know has its own value, so a lost one is noticed.
            val r = ByteArray(56) { (it + 0x40).toByte() }
            r.fill(-1, 0, 16)
            name.toByteArray().copyInto(r)
            fun le(at: Int, size: Int, value: Int) { for (i in 0 until size) r[at + i] = (value shr 8 * i).toByte() }
            le(0x10, 4, rx.toString().toInt(16)); le(0x14, 4, tx.toString().toInt(16))
            r[0x18] = mode.toByte(); r[0x19] = 0
            le(0x20, 2, rxTone); le(0x22, 2, txTone)
            r[0x33] = flags.toByte()
            r.copyInto(image, map + 16 + index * 56)
        }

        /** Settings area with a P25-like tag on [number]. */
        fun tag(image: ByteArray, number: Int, version: Int = 1) {
            val key = 0x0400 + number - 1
            val body = byteArrayOf(key.toByte(), (key shr 8).toByte(), 5, 0, 1, -1, 0, 0, 0)
            val area = ByteArray(4096) { -1 }
            "RFKV".toByteArray().copyInto(area)
            area[4] = version.toByte(); area[5] = 16; area[6] = body.size.toByte(); area[7] = 0
            val crc = CRC32().apply { update(body) }.value
            for (i in 0..3) area[8 + i] = (crc shr 8 * i).toByte()
            body.copyInto(area, 16)
            area.copyInto(image, 0xE000)
        }
    }
}

class Dm32CpsTest {
    @get:Rule val folder = TemporaryFolder()
    private fun cps(radio: FakeDm32, allow: () -> Boolean = { true }) = Dm32Cps(radio, allow) { }
    private fun edited(image: ByteArray, number: Int = 1, change: (Dm32Channel) -> Dm32Channel = { it.copy(name = "NEW NAME") }) =
        Dm32Codeplug.update(image, change(Dm32Codeplug.read(image).first { it.number == number }))
    private fun id(error: Throwable) = (error as LocalizedError).text.id

    @Test fun identifiesADm32ByProtocolFlashAndCalibrationPage() {
        val radio = FakeDm32()
        val info = cps(radio).identify()
        assertEquals("test-build", info.git)
        assertEquals("20261201120000", info.build)
        assertFalse(info.namesModel)
        assertTrue(cps(FakeDm32().apply { type = 11 }).identify().namesModel)
        assertFalse("another flash maker", cps(FakeDm32().apply { flashId = 0x2018 }).identify().namesModel)
        val other = FakeDm32().apply { flash[0x5100] = 0x33 }
        assertEquals("the same radio every time", info.unit, cps(FakeDm32()).identify().unit)
        assertNotEquals("each radio has its own calibration", info.unit, cps(other).identify().unit)
        assertTrue("identifying only reads", radio.commands.isEmpty() && radio.committed.isEmpty())
    }

    @Test fun refusesOtherRadios() {
        val wrong = listOf(
            FakeDm32().apply { type = 8 },                         // DM-1701
            FakeDm32().apply { flashId = 0x4014 },                 // 1 MB flash
            FakeDm32().apply { flash[0x5FFF] = 3 },                // no calibration page
            FakeDm32().apply { flash[0x5001] = 0x13 })             // page tagged 2 that is not a calibration
        for (radio in wrong) {
            val error = assertThrows(IllegalArgumentException::class.java) { cps(radio).identify() }
            assertEquals(R.string.dm32_err_wrong_radio, id(error))
        }
        val silent = assertThrows(IOException::class.java) { cps(FakeDm32().apply { answers = false }).identify() }
        assertEquals(R.string.dm32_err_no_answer, id(silent))
    }

    @Test fun readsTheWholeImageAndRepeatsLostReplies() {
        val radio = FakeDm32().apply { losses = 2 }
        val port = cps(radio)
        port.identify()
        radio.flash[0x700000 + 0x10010] = 0 // the firmware's own storage is not part of the image
        val image = port.readImage()
        val expected = radio.flash.copyOfRange(0x700000, 0x820000).also { it.fill(-1, 0x10000, 0x20000) }
        assertArrayEquals(expected, image)
        assertEquals(listOf("C0", "C1", "C2", "C2", "C3", "C6.3", "C6.2", "C5"), radio.commands)
    }

    @Test fun writesOnlyTheSectorsThatDifferAndReadsThemBack() {
        val radio = FakeDm32()
        val before = radio.flash.copyOf()
        val base = cps(radio).readImage()
        val image = edited(edited(base), 129) { it.copy(power = 3) }
        radio.commands.clear()
        assertEquals(2, cps(radio).write(image, base))
        assertEquals(listOf(0x703, 0x79B), radio.committed)
        assertArrayEquals(image.copyOfRange(0x20000, 0x120000), radio.flash.copyOfRange(0x720000, 0x820000))
        assertArrayEquals(image.copyOf(0x10000), radio.flash.copyOfRange(0x700000, 0x710000))
        assertArrayEquals("nothing below the image changes", before.copyOf(0x700000), radio.flash.copyOf(0x700000))
        // The radio reloads the codeplug (C5); C6.0 would restart it.
        assertEquals("C5", radio.commands.last())
        assertFalse("C6.0" in radio.commands)
        assertEquals(0, cps(radio).write(image, image))
    }

    @Test fun aLostAcknowledgementRepeatsTheSector() {
        val radio = FakeDm32()
        val base = cps(radio).readImage()
        val image = edited(base)
        var requests = 0
        val flaky = object : RadioBytes by radio {
            override fun discardPending() = Unit
            override fun write(bytes: ByteArray, timeoutMs: Int) {
                if (bytes[0].toInt() == 0x58 && ++requests == 3) radio.losses = 1
                radio.write(bytes, timeoutMs)
            }
        }
        assertEquals(1, Dm32Cps(flaky) { }.write(image, base))
        assertEquals(listOf(0x703), radio.committed)
        assertArrayEquals(image.copyOfRange(0x3000, 0x4000), radio.flash.copyOfRange(0x703000, 0x704000))
    }

    @Test fun stopsAtTheFirstMismatchAndTheBackupCanBeRestored() {
        val radio = FakeDm32()
        val base = cps(radio).readImage()
        val image = edited(edited(base), 129) { it.copy(power = 3) }
        radio.corrupt = 0x703
        assertThrows(Dm32MismatchException::class.java) { cps(radio).write(image, base) }
        assertEquals("the second sector is never written", listOf(0x703), radio.committed)
        radio.corrupt = -1
        assertEquals(1, cps(radio).restore(base))
        assertArrayEquals(base.copyOf(0x10000), radio.flash.copyOfRange(0x700000, 0x710000))
    }

    @Test fun refusesToWriteWhenTheRadioChangedSinceTheBackup() {
        val radio = FakeDm32()
        val base = cps(radio).readImage()
        radio.flash[0x703000 + 0x790] = 0x41
        val error = assertThrows(IllegalStateException::class.java) { cps(radio).write(edited(base), base) }
        assertEquals(R.string.dm32_err_changed, id(error))
        assertTrue(radio.committed.isEmpty())
    }

    @Test fun aPulledCableStopsBackupAndWrite() {
        assertThrows(IOException::class.java) { cps(FakeDm32().apply { disconnectAfter = 40 }).readImage() }
        val radio = FakeDm32()
        val base = cps(radio).readImage()
        val before = radio.flash.copyOf()
        radio.disconnectAfter = 40 // inside the data of the first sector
        assertThrows(IOException::class.java) { cps(radio).write(edited(base), base) }
        assertTrue(radio.committed.isEmpty())
        assertArrayEquals("an unfinished sector is not stored", before, radio.flash)
    }

    @Test fun leavingTheScreenStopsBeforeTheNextSector() {
        val radio = FakeDm32()
        val base = cps(radio).readImage()
        val image = edited(edited(base), 129) { it.copy(power = 3) }
        assertThrows(IllegalStateException::class.java) { cps(radio) { radio.committed.isEmpty() }.write(image, base) }
        assertEquals(listOf(0x703), radio.committed)
    }

    @Test fun protectedRangesAreNeverWritten() {
        // Every byte differs: the plan still stays inside the codeplug.
        val jobs = Dm32Cps.plan(ByteArray(Dm32Codeplug.IMAGE_SIZE), ByteArray(Dm32Codeplug.IMAGE_SIZE) { 1 })
        assertTrue(jobs.all { it.end <= 0x10000 || it.start >= 0x9B000 && it.end <= 0xAEE60 })
        assertEquals(0x10000 + 0xAEE60 - 0x9B000, jobs.sumOf { it.end - it.start })
        Dm32Cps.checkProtected(jobs)
        for (address in listOf(0x710000, 0x1000, 0xC8000, 0x5000)) { // decoded copy and factory calibration
            val job = Dm32Cps.Job(address - Dm32Cps.OFFSET, address - Dm32Cps.OFFSET + 4096)
            val error = assertThrows(IllegalStateException::class.java) { Dm32Cps.checkProtected(listOf(job)) }
            assertEquals(R.string.dm32_err_protected, id(error))
        }
        val radio = FakeDm32()
        val before = radio.flash.copyOf()
        val base = cps(radio).readImage()
        cps(radio).write(ByteArray(base.size) { if (it in 0xE000 until 0xF000) base[it] else 0x55 }, base)
        assertTrue(radio.committed.all { it in 0x700..0x70F || it in 0x79B..0x7AE })
        assertArrayEquals(before.copyOf(0x700000), radio.flash.copyOf(0x700000))
        assertArrayEquals(before.copyOfRange(0x710000, 0x79B000), radio.flash.copyOfRange(0x710000, 0x79B000))
        assertArrayEquals(before.copyOfRange(0x7AEE60, before.size), radio.flash.copyOfRange(0x7AEE60, before.size))
    }

    @Test fun restoringKeepsASettingsAreaThisAppMustNotReplace() {
        val empty = FakeDm32.image()
        val tagged = FakeDm32.image().also { FakeDm32.tag(it, 129) }
        val newer = FakeDm32.image().also { FakeDm32.tag(it, 129, version = 2) }
        fun restore(held: ByteArray, backup: ByteArray) = FakeDm32(FakeDm32.flash(held)).also { cps(it).restore(backup) }.committed
        assertEquals("a backup without the area leaves the radio's", emptyList<Int>(), restore(tagged, empty))
        assertEquals("a newer area stays", emptyList<Int>(), restore(newer, tagged))
        assertEquals(listOf(0x70E), restore(empty, tagged))
    }

    @Test fun backupsAreCheckedBeforeUse() {
        val store = Dm32Backups(folder.root)
        val image = FakeDm32.image()
        val receipt = store.save(Dm32Cps.Info(6, "test-build", "20261201120000"), image, now = 5)
        assertEquals(receipt, store.list().single())
        assertArrayEquals(image, store.load(receipt))
        assertEquals(listOf("codeplug.bin", "SHA256SUMS", "info.txt"), store.files(receipt).map { it.name })
        java.io.File(receipt.directory, "codeplug.bin").writeBytes(image.also { it[7] = 0 })
        assertThrows(IllegalArgumentException::class.java) { store.load(receipt) }
        assertThrows(IllegalArgumentException::class.java) { store.save(Dm32Cps.Info(6, "", ""), ByteArray(10)) }
    }
}

class Dm32CodeplugTest {
    private val image = FakeDm32.image()
    private fun channel(number: Int, from: ByteArray = image) = Dm32Codeplug.read(from).first { it.number == number }
    private fun changed(after: ByteArray, number: Int) =
        image.indices.filter { image[it] != after[it] }.map { it - Dm32Codeplug.address(number) }

    @Test fun decodesTheKnownFields() {
        assertEquals(listOf(1, 2, 129), Dm32Codeplug.read(image).map { it.number })
        assertEquals(Dm32Channel(2, "TEST R1", 14560000, 14500000, false, 0, false, true, "88.5", "D023I", false), channel(2))
        assertEquals(Dm32Channel(129, "TEST DMR", 43850000, 43090000, true, 0, false, false, "OFF", "OFF", false), channel(129))
        assertEquals(0x3790, Dm32Codeplug.address(1))
        assertEquals(0x9B1C0, Dm32Codeplug.address(129))
    }

    @Test fun eachFieldChangesOnlyItsOwnBytes() {
        val old = channel(2)
        fun bytes(edited: Dm32Channel) = Dm32Codeplug.update(image, edited).also { assertEquals(edited, channel(2, it)) }.let { changed(it, 2) }
        assertEquals(emptyList<Int>(), bytes(old))
        assertEquals(listOf(4, 5, 6), bytes(old.copy(name = "TEST")))
        assertEquals(listOf(0x11), bytes(old.copy(rx10Hz = 14562000)))
        assertEquals(listOf(0x14, 0x15), bytes(old.copy(tx10Hz = 14502550)))
        assertEquals(listOf(0x18), bytes(old.copy(digital = true)))
        assertEquals(listOf(0x19), bytes(old.copy(power = 10)))
        assertEquals(listOf(0x20, 0x21), bytes(old.copy(rxTone = "D754N")))
        assertEquals(listOf(0x22, 0x23), bytes(old.copy(txTone = "OFF")))
        assertEquals(listOf(0x33), bytes(old.copy(wide = true)))
        val receiveOnly = Dm32Codeplug.update(image, old.copy(txAllowed = false))
        assertEquals("the other flags stay", 0xF4, receiveOnly[Dm32Codeplug.address(2) + 0x33].toInt() and 255)
    }

    @Test fun refusesValuesTheRadioCannotUse() {
        val old = channel(2)
        for (bad in listOf(old.copy(name = " "), old.copy(name = "X".repeat(17)), old.copy(name = "A\u0416"),
            old.copy(rx10Hz = 13599999), old.copy(tx10Hz = 48000001), old.copy(tx10Hz = 20000000), old.copy(txTone = "88.6"),
            old.copy(number = 3))) {
            assertThrows(bad.toString(), IllegalArgumentException::class.java) { Dm32Codeplug.update(image, bad) }
        }
        // An out-of-band frequency already stored stays, but cannot be opened for transmitting.
        FakeDm32.channel(image, 4, "AIR", 11830000, 11830000, flags = 0x04)
        assertEquals("X", channel(4, Dm32Codeplug.update(image, channel(4).copy(name = "X"))).name)
        assertThrows(IllegalArgumentException::class.java) { Dm32Codeplug.update(image, channel(4).copy(txAllowed = true)) }
        assertThrows(IllegalArgumentException::class.java) { Dm32Codeplug.parseFrequency("145.500001") }
        assertEquals(14550000L, Dm32Codeplug.parseFrequency("145,5"))
    }

    @Test fun unknownValuesAreShownAndPreserved() {
        FakeDm32.channel(image, 5, "ODD", 14550000, 14550000, rxTone = 0x9F12)
        image[Dm32Codeplug.address(5) + 0x19] = 0x30
        val odd = channel(5)
        assertEquals("0x9F12", odd.rxTone)
        assertEquals(0x30, odd.power)
        assertEquals(List(3) { it }, changed(Dm32Codeplug.update(image, odd.copy(name = "NEW")), 5))
    }

    @Test fun brokenAndTaggedChannelsAreReadOnly() {
        image[Dm32Codeplug.address(1) + 0x10] = 0x0A // not a BCD digit
        assertNull(channel(1).rx10Hz)
        assertTrue(channel(1).locked)
        assertEquals(Dm32Codeplug.Area.EMPTY, Dm32Codeplug.areaState(image))
        FakeDm32.tag(image, 129)
        assertEquals(Dm32Codeplug.Area.VALID, Dm32Codeplug.areaState(image))
        assertTrue(channel(129).locked)
        assertFalse(channel(2).locked)
        assertThrows(IllegalArgumentException::class.java) { Dm32Codeplug.update(image, channel(129).copy(name = "X")) }
        image[0xE010] = 0 // breaks the CRC
        assertEquals(Dm32Codeplug.Area.BAD, Dm32Codeplug.areaState(image))
        FakeDm32.tag(image, 129, version = 2)
        assertTrue("a newer layout may tag any channel", Dm32Codeplug.read(image).all { it.locked })
    }
}
