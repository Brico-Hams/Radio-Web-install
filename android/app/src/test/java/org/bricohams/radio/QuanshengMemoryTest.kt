package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque

class QuanshengMemoryTest {
    @get:Rule val folder = TemporaryFolder()

    /** Simulated F4HWN v6 radio: logical configuration, calibration, 2 MiB external Flash and channel writes. */
    private class Radio(var firmware: String = "F4HWN v6.1.0") : RadioBytes {
        val buffer = ArrayDeque<Byte>()
        val config = QuanshengChannelsTest.image()
        val calibration = ByteArray(512) { (it * 7).toByte() }
        val flash = ByteArray(QuanshengMemory.FLASH_SIZE) { 0xff.toByte() }
        val writes = ArrayList<Int>()
        var rejectWriteAt = -1
        var crcOffset = 0
        var crcFaultAddress = -1
        val crcRequests = ArrayList<Pair<Int, Int>>()
        var crcResponse: (ByteArray) -> ByteArray = { it }
        val flashRequests = ArrayList<Pair<Int, Int>>()
        var flashReader = true
        /** Requests (type to address) whose reply is lost this many times; [late] sends it before the next reply instead. */
        val lost = HashMap<Pair<Int, Int>, Int>()
        var late = false
        private val delayed = ArrayList<ByteArray>()
        init {
            calibration.copyInto(flash, 0x10000)
            val main = ByteArray(4096) { (it % 251).toByte() }
            main.copyInto(flash, 0x21000)
            ByteBuffer.wrap(flash).order(ByteOrder.LITTLE_ENDIAN).putInt(0x20000, 0x31424d46).putShort(0x20004, 1)
                .putShort(0x20006, 1).putInt(0x20008, main.size).putInt(0x2000c, QuanshengMemory.crc32(main).toInt())
        }
        private fun reply(type: Int, data: ByteArray) {
            val view = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
            val key = type - 1 to if (type == 0x051c) view.getShort(0).toInt() and 65535 else if (type == 0x0739 || type == 0x073f) view.getInt(0) else -1
            val frame = QuanshengFrames.encode(type, data)
            val left = lost[key] ?: 0
            if (left > 0) { lost[key] = left - 1; if (late) delayed.add(frame); return }
            delayed.forEach { it.forEach(buffer::add) }; delayed.clear()
            frame.forEach(buffer::add)
        }
        override fun write(bytes: ByteArray, timeoutMs: Int) {
            val (type, request) = QuanshengFrames.decode(bytes)
            val view = ByteBuffer.wrap(request).order(ByteOrder.LITTLE_ENDIAN)
            when (type) {
                0x0514 -> reply(0x0515, firmware.toByteArray().copyOf(16))
                0x051b -> {
                    val offset = view.getShort(0).toInt() and 65535
                    val length = request[2].toInt() and 255
                    val source = if (offset >= 0xb000) calibration.copyOfRange(offset - 0xb000, offset - 0xb000 + length)
                        else config.copyOfRange(offset, offset + length)
                    reply(0x051c, request.copyOfRange(0, 4) + source)
                }
                0x051d -> {
                    val offset = view.getShort(0).toInt() and 65535
                    assertEquals(8, request[2].toInt())
                    if (offset == rejectWriteAt) { reply(0x051e, byteArrayOf(0, 0)); return }
                    request.copyInto(config, offset, 8, 16)
                    writes.add(offset)
                    reply(0x051e, request.copyOfRange(0, 2))
                }
                0x0738 -> {
                    if (!flashReader) return
                    val address = view.getInt(0)
                    val length = view.getShort(4).toInt()
                    flashRequests.add(address to length)
                    reply(0x0739, request.copyOfRange(0, 6) + byteArrayOf(0) + flash.copyOfRange(address, address + length))
                }
                0x073e -> {
                    val address = view.getInt(0)
                    val length = view.getInt(4)
                    require(address >= 0 && length in 1..4096 && address <= flash.size - length)
                    crcRequests.add(address to length)
                    val error = crcOffset + if (address == crcFaultAddress) 1 else 0
                    reply(0x073f, crcResponse(ByteBuffer.allocate(13).order(ByteOrder.LITTLE_ENDIAN).putInt(address)
                        .putInt(length).putInt((QuanshengMemory.crc32(flash.copyOfRange(address, address + length)) + error).toInt())
                        .put(0).array()))
                }
                else -> fail("Comando inesperado 0x%04x".format(type))
            }
        }
        override fun read(length: Int, timeoutMs: Int): ByteArray {
            if (buffer.size < length) throw IOException("Mock timeout")
            return ByteArray(length) { buffer.removeFirst() }
        }
        override fun close() = Unit
    }

    private fun edited(image: ByteArray): ByteArray {
        val channel = QuanshengChannels.read(image).single()
        return QuanshengChannels.update(image, channel.copy(txTone = QuanshengTone.parse("D023N"), power = 3, narrow = true))
    }

    @Test fun fullBackupMatchesTheWebScopeAndIsVerifiedOnDisk() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        val files = memory.backup()
        assertEquals(listOf("calibration.bin", "external-flash.bin", "base-firmware.bin"), files.keys.toList())
        assertArrayEquals(radio.calibration, files["calibration.bin"])
        assertArrayEquals(radio.flash, files["external-flash.bin"])
        assertEquals(listOf(0 to 128) + (0 until QuanshengMemory.FLASH_SIZE step 4096).map { it to 4096 }, radio.crcRequests)
        assertEquals(4096, files.getValue("base-firmware.bin").size)
        val backups = QuanshengBackups(folder.root)
        val receipt = backups.save(memory.firmware, files, now = 1)
        backups.verify(receipt)
        assertTrue(File(receipt.directory, "SHA256SUMS").readText().contains("external-flash.bin"))
        File(receipt.directory, "calibration.bin").appendBytes(byteArrayOf(1))
        assertThrows(IllegalArgumentException::class.java) { backups.verify(receipt) }
    }

    @Test fun backupRefusesWrongCrcLegacyFirmwareAndMissingFlashReader() {
        assertThrows(IllegalArgumentException::class.java) { QuanshengMemory(Radio().apply { crcOffset = 1 }).backup() }
        assertThrows(IllegalArgumentException::class.java) { QuanshengMemory(Radio("F4HWN v6.0.0")).backup() }
        val noReader = Radio().apply { flashReader = false }
        assertThrows(IOException::class.java) { QuanshengMemory(noReader, clock = sequence()).backup() }
        val badMain = Radio().apply { flash[0x21000] = (flash[0x21000] + 1).toByte() }
        assertThrows(IllegalArgumentException::class.java) { QuanshengMemory(badMain).backup() }
    }

    @Test fun backupRepeatsALostBlockAndKeepsEverythingElse() {
        for (late in listOf(false, true)) {
            val radio = Radio().apply {
                this.late = late
                lost[0x0738 to 0x4000] = QuanshengMemory.LOST_REPLY_RETRIES
                lost[0x073e to 0x5000] = 1
            }
            val files = QuanshengMemory(radio, clock = sequence()).backup()
            assertArrayEquals(radio.flash, files["external-flash.bin"])
            assertEquals(1 + QuanshengMemory.LOST_REPLY_RETRIES, radio.flashRequests.count { it.first == 0x4000 })
        }
        val dead = Radio().apply { lost[0x0738 to 0x4000] = 99 }
        assertThrows(IOException::class.java) { QuanshengMemory(dead, clock = sequence()).backup() }
        assertEquals(1 + QuanshengMemory.LOST_REPLY_RETRIES, dead.flashRequests.count { it.first == 0x4000 })
    }

    @Test fun v7AndV8AreReadAndWrittenAndOtherMajorsAskForNothing() {
        for (version in listOf("v7.0.0", "v8.0.0")) {
            val radio = Radio("F4HWN $version").apply { version.toByteArray().copyInto(config, 0xa160) }
            val memory = QuanshengMemory(radio)
            memory.identify()
            assertTrue(memory.channelsSupported)
            val original = memory.readConfiguration()
            // Add, copy and delete in one write: the radio ends with exactly the previewed image.
            val channel = QuanshengChannels.read(original).single()
            val image = QuanshengChannels.delete(QuanshengChannels.copy(QuanshengChannels.add(original, channel.copy(number = 9)), 1, 500), 1)
            memory.writeConfiguration(image, original)
            assertArrayEquals(image, radio.config)
        }
        val radio = Radio("F4HWN v9.0.0")
        val memory = QuanshengMemory(radio)
        memory.identify()
        assertFalse(memory.channelsSupported)
        assertThrows(IllegalArgumentException::class.java) { memory.readConfiguration() }
        assertTrue(radio.writes.isEmpty())
    }

    @Test fun exportedBackupComesBackOnlyWhenEveryByteAgrees() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        val files = memory.backup()
        val root = folder.newFolder("phone")
        val backups = QuanshengBackups(root)
        val saved = backups.save(memory.firmware, files + (QuanshengBackups.CONFIGURATION to memory.readConfiguration()), now = 1_000)
        val zip = java.io.ByteArrayOutputStream().also { RadioBackupArchive.write(backups.files(saved), it) }.toByteArray()
        assertTrue(RadioBackupArchive.matches(zip.inputStream(), backups.files(saved)))

        val other = QuanshengBackups(folder.newFolder("other"))
        val unpacked = RadioBackupArchive.read(zip.inputStream())
        val imported = other.import(unpacked, now = 5_000)
        assertEquals(1_000L, imported.created)
        assertEquals(saved.sha256, imported.sha256)
        assertEquals(listOf(imported), other.list())
        assertArrayEquals(radio.config, other.configuration(imported))
        for (name in saved.sha256.keys) {
            val damaged = unpacked + (name to unpacked.getValue(name).copyOf().also { it[it.size - 1] = (it.last() + 1).toByte() })
            assertThrows(name, IllegalArgumentException::class.java) { other.import(damaged, now = 6_000) }
            assertThrows(name, IllegalArgumentException::class.java) { other.import(unpacked - name, now = 6_000) }
        }
        assertEquals(1, other.list().size)
        val old = other.save("F4HWN v6.1.0", files, now = 7_000)
        assertThrows(IllegalArgumentException::class.java) { other.configuration(old) }
    }

    @Test fun archiveRefusesPathsRepeatsAndOversizedContent() {
        fun zip(vararg names: String, size: Int = 1) = java.io.ByteArrayOutputStream().also { out ->
            java.util.zip.ZipOutputStream(out).use { zip -> for (name in names) { zip.putNextEntry(java.util.zip.ZipEntry(name)); zip.write(ByteArray(size)); zip.closeEntry() } }
        }.toByteArray().inputStream()
        assertEquals(setOf("a.bin"), RadioBackupArchive.read(zip("a.bin")).keys)
        for (bad in listOf(zip("../a.bin"), zip("dir/a.bin"), zip("a.bin", size = 5 shl 20), "no zip".byteInputStream(),
            zip(*Array(9) { "f$it.bin" }))) {
            assertThrows(IllegalArgumentException::class.java) { RadioBackupArchive.read(bad) }
        }
    }

    private fun sequence(): () -> Long { var time = 0L; return { time += 500; time } }

    @Test fun crcVerificationChecksLastSectorAndRejectsInvalidScopeBeforeTransport() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        assertThrows(IllegalArgumentException::class.java) { memory.verifyFlash(radio.flash) }
        memory.identify()
        assertThrows(IllegalArgumentException::class.java) { memory.verifyFlash(ByteArray(4096)) }
        assertTrue(radio.crcRequests.isEmpty())
        radio.crcFaultAddress = QuanshengMemory.FLASH_SIZE - 4096
        val error = assertThrows(IllegalArgumentException::class.java) { memory.verifyFlash(radio.flash) }
        assertTrue(error.message!!.contains("1ff000"))
        assertEquals(512, radio.crcRequests.size)
        assertTrue(radio.writes.isEmpty())
        radio.crcFaultAddress = -1
        radio.crcRequests.clear()
        assertEquals(QuanshengMemory.crc32(radio.flash), memory.verifyFlash(radio.flash))
        assertEquals(512, radio.crcRequests.size)
    }

    @Test fun writeFollowsWebOrderAndIsConfirmedByReread() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        memory.identify()
        val original = memory.readConfiguration()
        val image = edited(original)
        assertEquals(QuanshengMemory.plan(image, original).size, memory.writeConfiguration(image, original))
        assertEquals(listOf(0x8000, 8, 0x8000), radio.writes)
        assertArrayEquals(image, radio.config)
        val channel = QuanshengChannels.read(radio.config).single()
        assertEquals("D023N", channel.txTone.label)
        assertEquals(3, channel.power)
        assertTrue(channel.narrow)
    }

    @Test fun crcVerificationRejectsMalformedMetadataBeforeNextSector() {
        val malformed: List<(ByteArray) -> ByteArray> = listOf(
            { it.copyOf(12) },
            { it + byteArrayOf(0) },
            { it.copyOf().apply { this[0] = 1 } },
            { it.copyOf().apply { this[5] = 0 } },
            { it.copyOf().apply { this[12] = 1 } }
        )
        for (response in malformed) {
            val radio = Radio().apply { crcResponse = response }
            val memory = QuanshengMemory(radio).apply { identify() }
            assertThrows(IllegalArgumentException::class.java) { memory.verifyFlash(radio.flash) }
            assertEquals(listOf(0 to 4096), radio.crcRequests)
            assertTrue(radio.writes.isEmpty())
        }
    }

    @Test fun physicalFlashReadRequiresIdentityAndOverflowSafeRange() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        assertThrows(IllegalArgumentException::class.java) { memory.readFlashBlock(0, 128) }
        memory.identify()
        for ((address, length) in listOf(-1 to 1, 0 to 0, 0 to 129,
            QuanshengMemory.FLASH_SIZE to 1, Int.MAX_VALUE to 128)) {
            assertThrows(IllegalArgumentException::class.java) { memory.readFlashBlock(address, length) }
        }
        assertTrue(radio.flashRequests.isEmpty())
        val last = QuanshengMemory.FLASH_SIZE - 128
        assertArrayEquals(radio.flash.copyOfRange(last, radio.flash.size), memory.readFlashBlock(last, 128))
        assertEquals(listOf(last to 128), radio.flashRequests)
        assertTrue(radio.writes.isEmpty())
    }

    @Test fun writeIsBlockedWhenUnsafe() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        assertThrows(IllegalArgumentException::class.java) { memory.readConfiguration() }
        memory.identify()
        val original = memory.readConfiguration()
        val image = edited(original)
        val settings = image.copyOf().also { it[0xa000] = 1 }
        assertThrows(IllegalArgumentException::class.java) { memory.writeConfiguration(settings, original) }
        radio.config[0x4005] = 'X'.code.toByte()
        assertThrows(IllegalArgumentException::class.java) { memory.writeConfiguration(image, original) }
        assertTrue(radio.writes.isEmpty())
        val legacy = Radio("F4HWN v6.0.0")
        val readOnly = QuanshengMemory(legacy).apply { identify() }
        val legacyImage = readOnly.readConfiguration()
        assertThrows(IllegalArgumentException::class.java) { readOnly.writeConfiguration(edited(legacyImage), legacyImage) }
        assertTrue(legacy.writes.isEmpty())
    }

    @Test fun rejectedBlockStopsTheWrite() {
        val radio = Radio().apply { rejectWriteAt = 8 }
        val memory = QuanshengMemory(radio).apply { identify() }
        val original = memory.readConfiguration()
        assertThrows(IllegalArgumentException::class.java) { memory.writeConfiguration(edited(original), original) }
        // The memory stays hidden (attribute 7) rather than half-written and visible.
        assertEquals(listOf(0x8000), radio.writes)
        assertEquals(7, radio.config[0x8000].toInt() and 7)
    }

    @Test fun cancelledSessionDoesNotSendAnotherWriteOrResume() {
        val radio = Radio()
        var active = true
        val memory = QuanshengMemory(radio, allowExchange = { active }).apply { identify() }
        val original = memory.readConfiguration()
        assertThrows(IllegalStateException::class.java) {
            memory.writeConfiguration(edited(original), original) { active = false }
        }
        assertEquals(listOf(0x8000), radio.writes)
        assertEquals(7, radio.config[0x8000].toInt() and 7)
        assertThrows(IllegalStateException::class.java) { memory.writeConfiguration(edited(original), original) }
        assertEquals(listOf(0x8000), radio.writes)
    }

    @Test fun cancelledBackupDoesNotRequestAnotherFlashBlock() {
        val radio = Radio()
        var active = true
        val memory = QuanshengMemory(radio, allowExchange = { active })
        assertThrows(IllegalStateException::class.java) {
            memory.backup { stage, _ -> if (stage.id == R.string.backup_stage_flash) active = false }
        }
        assertEquals(listOf(0 to 128), radio.flashRequests)
        assertEquals(listOf(0 to 128), radio.crcRequests) // only the reader probe
        assertTrue(radio.writes.isEmpty())
    }

    @Test fun backupProbeFailsFastWhenTheFlashCrcDisagreesBeforeTheFullRead() {
        val radio = Radio().apply { crcOffset = 1 }
        assertThrows(IllegalArgumentException::class.java) { QuanshengMemory(radio).backup() }
        assertEquals(listOf(0 to 128), radio.flashRequests)
    }

    @Test fun flashRangeCrcMatchesLocalCrcAndRejectsBadRanges() {
        val radio = Radio()
        val memory = QuanshengMemory(radio)
        assertThrows(IllegalArgumentException::class.java) { memory.flashRangeCrc(0, 128) }
        memory.identify()
        assertEquals(QuanshengMemory.crc32(radio.flash.copyOfRange(0x21000, 0x21000 + 128)), memory.flashRangeCrc(0x21000, 128))
        for ((address, length) in listOf(-1 to 1, 0 to 0, 0 to 4097, QuanshengMemory.FLASH_SIZE to 1)) {
            assertThrows(IllegalArgumentException::class.java) { memory.flashRangeCrc(address, length) }
        }
        assertTrue(radio.writes.isEmpty())
    }

    /** Records raw writes so the 64-byte packet padding can be observed. */
    private class PaddingRadio : RadioBytes {
        val writes = ArrayList<ByteArray>()
        override fun write(bytes: ByteArray, timeoutMs: Int) { writes.add(bytes) }
        override fun read(length: Int, timeoutMs: Int): ByteArray = throw IOException("Mock timeout")
        override fun close() = Unit
    }

    @Test fun exactSixtyFourBytePacketsArePaddedLikeTheWebTransport() {
        val radio = PaddingRadio()
        val memory = QuanshengMemory(radio)
        // payload 51 -> encoded frame of exactly 64 bytes
        assertThrows(IOException::class.java) { memory.exchange(0x0514, ByteArray(51)) }
        assertEquals(64, radio.writes[0].size)
        assertArrayEquals(byteArrayOf(0), radio.writes[1])
        radio.writes.clear()
        assertThrows(IOException::class.java) { memory.exchange(0x0514, ByteArray(4)) }
        assertEquals(1, radio.writes.size)
    }
}
