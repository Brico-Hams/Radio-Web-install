package org.bricohams.radio

import java.io.File
import java.io.IOException
import java.security.MessageDigest

/** A sector did not read back as written. The link still works, so the backup can be restored in the same session. */
class Dm32MismatchException(sector: Int) : IOException("sector 0x%X".format(sector)), LocalizedError {
    override val text = UiText(R.string.dm32_err_mismatch, "0x%05X".format(sector * Dm32Cps.SECTOR))
}

/**
 * Open-firmware CPS protocol of a DM-32UV with RadioFoundry-based firmware, over the programming cable (115200 8N1).
 * Port of tools/cps_client.py (sizes, timeouts, retries, sector plan and protected ranges), Copyright (c) 2026
 * The RadioFoundry Authors, MIT licence (see assets/LICENSE-RADIOFOUNDRY-MIT.txt). The protocol has no checksum: replies are
 * checked by length and every written sector is read back. No reboot, flashing or PTT command is implemented.
 */
class Dm32Cps(
    private val port: RadioBytes,
    private val allowExchange: () -> Boolean = { true },
    private val pause: (Long) -> Unit = Thread::sleep
) {
    /** [unit] tells two radios apart: a hash of the factory calibration page, which differs in each one and is never written. */
    data class Info(val type: Int, val git: String, val build: String, val unit: String = "") {
        /** False when the firmware reports the generic open-firmware type, which other radios share. */
        val namesModel get() = type == TYPE_DM32
    }

    /** Part of one 4 KB sector, as image offsets. */
    data class Job(val start: Int, val end: Int) { val sector get() = start / SECTOR }

    /** Whether the last [write] got as far as sending a sector: if it then failed, the radio may hold a mix. */
    @Volatile var touched = false
        private set

    /** Reads only. Accepts a radio with this protocol, a 16 MB flash (of any maker) and the DM-32UV factory calibration page. */
    fun identify(): Info {
        drain()
        val d = try { read(AREA_INFO, 0, 0x20) } catch (error: IOException) {
            throw LocalizedIOException(UiText(R.string.dm32_err_no_answer), error)
        }
        fun u32(at: Int) = (0..3).fold(0L) { sum, i -> sum or ((d[at + i].toLong() and 255) shl 8 * i) }
        fun text(at: Int) = String(d, at, 16, Charsets.ISO_8859_1).substringBefore('\u0000').filter { it in ' '..'~' }
        val wrong = UiText(R.string.dm32_err_wrong_radio)
        requireUi(d.size == INFO_SIZE && u32(0) == 3L && u32(4) in listOf(TYPE_DM32.toLong(), TYPE_GENERIC.toLong()) &&
            u32(40) and 0xFF == FLASH_16MB) { wrong }
        // The firmware takes the first page tagged 2 as the factory calibration, which starts with the UHF band limits
        // (two BCD halfwords in 100 kHz units, 400.0 and 470.0 from the factory).
        val page = (CALIBRATION until CALIBRATION_END step SECTOR).firstOrNull { read(AREA_FLASH, it + SECTOR - 1, 1)[0].toInt() == 2 }
        requireUi(page != null) { wrong }
        val limits = read(AREA_FLASH, page, 4)
        fun bcd(at: Int) = "%02x%02x".format(java.util.Locale.ROOT, limits[at + 1], limits[at]).toIntOrNull() ?: 0
        requireUi(bcd(0) in 4000..4700 && bcd(2) in 4700..5200) { wrong }
        val calibration = (0 until SECTOR step READ_BLOCK).fold(ByteArray(0)) { all, at -> all + read(AREA_FLASH, page + at, READ_BLOCK) }
        return Info(u32(4).toInt(), text(8), text(24), Dm32Backups.sha256(calibration).take(16))
    }

    /** Flat image (offset = open-firmware address); bytes outside [regions] stay 0xFF. */
    fun readImage(regions: List<IntRange> = ALL, progress: (Float) -> Unit = {}): ByteArray {
        val image = ByteArray(Dm32Codeplug.IMAGE_SIZE) { -1 }
        open(writing = false)
        val total = regions.sumOf { it.count() }
        var done = 0
        for (region in regions) for (at in region step READ_BLOCK) {
            val length = minOf(READ_BLOCK, region.last + 1 - at)
            read(AREA_FLASH, at + OFFSET, length).copyInto(image, at)
            done += length
            progress(done.toFloat() / total)
        }
        control(5)
        return image
    }

    /**
     * Writes the codeplug sectors of [image] that differ from [base], what the radio held at the last read. Everything is
     * checked before the first write; each sector is read back and the first difference stops the write.
     */
    fun write(image: ByteArray, base: ByteArray, progress: (Float) -> Unit = {}): Int {
        touched = false
        requireUi(image.size == Dm32Codeplug.IMAGE_SIZE && base.size == image.size) { UiText(R.string.dm32_err_image) }
        var jobs = plan(image, base)
        if (jobs.any { it.start == Dm32Codeplug.SETTINGS }) {
            val radio = image.copyOf()
            readPart(Job(Dm32Codeplug.SETTINGS, Dm32Codeplug.SETTINGS + SECTOR)).copyInto(radio, Dm32Codeplug.SETTINGS)
            if (Dm32Codeplug.areaState(image) != Dm32Codeplug.Area.VALID || Dm32Codeplug.areaState(radio) == Dm32Codeplug.Area.NEWER) {
                jobs = jobs.filter { it.start != Dm32Codeplug.SETTINGS } // the radio keeps its settings area
            }
        }
        checkProtected(jobs)
        if (jobs.isEmpty()) return 0
        open(writing = true)
        for (job in jobs) checkUi(same(readPart(job), base, job)) { UiText(R.string.dm32_err_changed) }
        jobs.forEachIndexed { index, job ->
            // Cancelled only between sectors, so a sector is never left without its check.
            checkAllowed()
            touched = true
            writeSector(image, job)
            if (!same(readPart(job, cancellable = false), image, job)) throw Dm32MismatchException(job.sector)
            progress((index + 1f) / jobs.size)
        }
        control(5) // the radio loads the new codeplug
        return jobs.size
    }

    fun restore(backup: ByteArray, progress: (Float) -> Unit = {}): Int {
        touched = false
        val current = readImage(CODEPLUG) { progress(it / 2) }
        return write(backup, current) { progress(0.5f + it / 2) }
    }

    private fun checkAllowed() = checkUi(allowExchange()) { UiText(R.string.channel_cancelled_session) }

    private fun control(sub: Int, vararg args: Int) {
        port.write(bytes(0x43, sub, *args), TIMEOUT)
        if (port.read(1, TIMEOUT)[0] != DONE) throw noReply()
    }

    private fun screenText(y: Int, text: String) = retry {
        port.write(bytes(0x43, 2, 0, y, 1, 1, 0) + text.toByteArray(Charsets.US_ASCII) + 0, TIMEOUT)
        if (port.read(1, TIMEOUT)[0] != DONE) throw noReply()
    }

    private fun open(writing: Boolean) {
        checkAllowed()
        control(0)
        control(1)
        screenText(0, "RadiCodex")
        screenText(16, if (writing) "Writing" else "Reading")
        control(3)
        control(6, if (writing) 4 else 3)
        control(6, 2) // the radio saves its own settings and VFO first
    }

    private fun read(area: Int, address: Int, length: Int, cancellable: Boolean = true): ByteArray {
        if (cancellable) checkAllowed()
        return retry {
            port.write(bytes(0x52, area) + big(address, 4) + big(length, 2), TIMEOUT)
            if (port.read(1, TIMEOUT)[0].toInt() != 0x52) throw noReply()
            val size = port.read(2, TIMEOUT).let { (it[0].toInt() and 255 shl 8) or (it[1].toInt() and 255) }
            if (size !in 1..READ_BLOCK || area == AREA_FLASH && size != length) throw noReply()
            port.read(size, TIMEOUT)
        }
    }

    private fun readPart(job: Job, cancellable: Boolean = true): ByteArray {
        val out = ByteArray(job.end - job.start)
        for (at in out.indices step READ_BLOCK) {
            read(AREA_FLASH, job.start + at + OFFSET, minOf(READ_BLOCK, out.size - at), cancellable).copyInto(out, at)
        }
        return out
    }

    private fun writeSector(image: ByteArray, job: Job) = retry {
        val prepare = bytes(0x58, 1) + big(job.sector + OFFSET / SECTOR, 3)
        port.write(prepare, TIMEOUT)
        var first = port.read(1, TIMEOUT)[0]
        if (first == DONE) { // a sector left open by a failed attempt: the radio has just dropped it
            port.write(prepare, TIMEOUT)
            first = port.read(1, TIMEOUT)[0]
        }
        if (first.toInt() != 0x58 || port.read(1, TIMEOUT)[0].toInt() != 1) throw noReply()
        for (at in job.start until job.end step WRITE_BLOCK) {
            val data = image.copyOfRange(at, minOf(at + WRITE_BLOCK, job.end))
            port.write(bytes(0x58, 2) + big(at + OFFSET, 4) + big(data.size, 2) + data, TIMEOUT)
            acknowledge(2)
        }
        port.write(bytes(0x58, 3), TIMEOUT)
        acknowledge(3)
    }

    private fun acknowledge(sub: Int) {
        if (port.read(1, TIMEOUT * 3)[0].toInt() != 0x58 || port.read(1, TIMEOUT)[0].toInt() != sub) throw noReply()
    }

    /** Three attempts, as cps_client.py: noise on the cable now and then spoils a request. */
    private fun <T> retry(exchange: () -> T): T {
        repeat(ATTEMPTS - 1) {
            try { return exchange() } catch (_: IOException) { drain() }
        }
        return exchange()
    }

    /** Lets the radio give up on a spoiled request and throws away what is still coming. */
    private fun drain() {
        pause(100)
        try { repeat(DRAIN_LIMIT) { port.read(1, 100) } } catch (_: IOException) { /* quiet */ }
    }

    private fun noReply() = LocalizedIOException(UiText(R.string.dm32_err_reply))
    private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }
    private fun big(value: Int, size: Int) = ByteArray(size) { (value shr 8 * (size - 1 - it)).toByte() }

    companion object {
        const val SECTOR = 4096
        /** The DM-32UV keeps the open-firmware image at this address of its data flash. */
        const val OFFSET = 0x700000
        const val READ_BLOCK = 1024
        private const val WRITE_BLOCK = 32
        private const val TIMEOUT = 2000
        private const val ATTEMPTS = 3
        private const val DRAIN_LIMIT = 4096
        private const val DONE = 0x2D.toByte()
        private const val AREA_FLASH = 1
        private const val AREA_INFO = 9
        private const val INFO_SIZE = 46
        const val TYPE_DM32 = 11
        /** RadioFoundry reports 6 on a DM-32UV unless the build names its model. */
        const val TYPE_GENERIC = 6
        /** Capacity byte of the JEDEC id: the radio is made with several flash chips (0x4018, 0x2018). */
        private const val FLASH_16MB = 0x18L
        const val CALIBRATION = 0x1000
        const val CALIBRATION_END = 0xC9000

        /** Codeplug, DMR ID database and voice prompts. The hole at 0x10000 is the firmware's own storage. */
        val ALL = listOf(0x0 until 0x10000, 0x20000 until 0x120000)
        val CODEPLUG = listOf(0x0 until 0x10000, 0x9B000 until 0xAEE60)
        /** Flash addresses that are never written (RadioFoundry boards/dm32/board.toml): factory calibration and its decoded copy. */
        val PROTECTED = listOf(CALIBRATION until CALIBRATION_END, 0x710000 until 0x711000)
        /** A read shows the live VFO A here, so it can differ from what was written. */
        private val VFO_A = 0x7590 until 0x7590 + Dm32Codeplug.RECORD

        fun plan(image: ByteArray, base: ByteArray): List<Job> = CODEPLUG.flatMap { region ->
            (region.first until region.last + 1 step SECTOR).map { Job(it, minOf(it + SECTOR, region.last + 1)) }
        }.filterNot { same(image.copyOfRange(it.start, it.end), base, it) }

        fun checkProtected(jobs: List<Job>) = jobs.forEach { job ->
            val first = job.sector * SECTOR + OFFSET
            checkUi(PROTECTED.none { first <= it.last && first + SECTOR > it.first }) { UiText(R.string.dm32_err_protected) }
        }

        private fun same(part: ByteArray, image: ByteArray, job: Job) =
            part.indices.all { part[it] == image[job.start + it] || job.start + it in VFO_A }
    }
}

/** Backups in the app's private storage: one flat image, its SHA-256 and what radio firmware it came from. */
class Dm32Backups(private val root: File) {
    /** [mixed]: read while an interrupted write was pending, so it may hold two codeplugs. */
    data class Receipt(val directory: File, val sha256: String, val firmware: String, val created: Long, val unit: String = "",
        val mixed: Boolean = false)

    fun save(info: Dm32Cps.Info, image: ByteArray, now: Long = System.currentTimeMillis(), mixed: Boolean = false): Receipt {
        requireUi(image.size == Dm32Codeplug.IMAGE_SIZE) { UiText(R.string.err_backup_incomplete) }
        val directory = File(root, "$PREFIX$now")
        if (!directory.mkdirs()) throw LocalizedIOException(UiText(R.string.err_backup_folder))
        val receipt = Receipt(directory, sha256(image), "${info.git} ${info.build}".trim(), now, info.unit, mixed)
        File(directory, IMAGE).writeBytes(image)
        File(directory, INFO).writeText("radio=DM-32UV\nfirmware=${receipt.firmware}\ncreated=$now\nunit=${info.unit}\nmixed=$mixed\n")
        File(directory, SUMS).writeText("${receipt.sha256}  $IMAGE\n")
        load(receipt)
        return receipt
    }

    /** The image of [receipt], after proving it is still the one that was saved. */
    fun load(receipt: Receipt): ByteArray {
        val file = File(receipt.directory, IMAGE)
        val image = if (file.isFile) file.readBytes() else ByteArray(0)
        requireUi(image.size == Dm32Codeplug.IMAGE_SIZE && sha256(image) == receipt.sha256) { UiText(R.string.err_backup_copy_corrupt, IMAGE) }
        return image
    }

    /** Newest first; a folder without its checksum (interrupted save) is skipped. */
    fun list(): List<Receipt> = root.listFiles { file -> file.isDirectory && file.name.startsWith(PREFIX) }.orEmpty().mapNotNull { directory ->
        val sum = File(directory, SUMS).takeIf { it.isFile }?.readText()?.substringBefore("  ") ?: return@mapNotNull null
        val info = File(directory, INFO).takeIf { it.isFile }?.readLines().orEmpty()
        fun value(key: String) = info.firstOrNull { it.startsWith("$key=") }?.substringAfter('=').orEmpty()
        Receipt(directory, sum, value("firmware"), directory.name.removePrefix(PREFIX).toLongOrNull() ?: return@mapNotNull null, value("unit"),
            value("mixed").toBoolean())
    }.sortedByDescending { it.created }

    fun files(receipt: Receipt): List<File> {
        load(receipt)
        return listOf(IMAGE, SUMS, INFO).map { File(receipt.directory, it) }
    }

    companion object {
        private const val PREFIX = "dm32-"
        private const val IMAGE = "codeplug.bin"
        private const val SUMS = "SHA256SUMS"
        private const val INFO = "info.txt"
        fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    }
}
