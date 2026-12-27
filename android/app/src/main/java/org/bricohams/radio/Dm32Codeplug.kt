package org.bricohams.radio

import java.math.BigDecimal
import java.util.Locale
import java.util.zip.CRC32

/** One stored channel. Frequencies are in 10 Hz units, null when the stored digits are not valid. */
data class Dm32Channel(
    val number: Int,
    val name: String,
    val rx10Hz: Long?,
    val tx10Hz: Long?,
    val digital: Boolean,
    /** 0 = the radio's own power setting, 1-10 = scale that the radio spreads over its levels. */
    val power: Int,
    val wide: Boolean,
    val txAllowed: Boolean,
    /** "OFF", CTCSS in Hz ("88.5"), DCS ("D023N" / "D023I"), or the raw word ("0x1234") when it is none of them. */
    val rxTone: String,
    val txTone: String,
    /** Shown but not editable: invalid frequencies, or a channel of another mode whose data lives outside the record. */
    val locked: Boolean
)

/**
 * Channel records of the open-firmware codeplug image as RadioFoundry stores it on the DM-32UV (addresses are image offsets).
 * Layout from RadioFoundry docs/spec/open-firmware-cps.md 7.3.3, codeplug-settings.md, channel-modes.md and
 * core/codeplug/codeplug.c, Copyright (c) 2026 The RadioFoundry Authors, MIT licence (see assets/LICENSE-RADIOFOUNDRY-MIT.txt).
 */
object Dm32Codeplug {
    const val IMAGE_SIZE = 0x120000
    const val COUNT = 1024
    const val RECORD = 56
    const val NAME_LENGTH = 16
    const val SETTINGS = 0xE000
    const val SETTINGS_SIZE = 0x1000
    private const val PER_BANK = 128
    private const val RX = 0x10
    private const val TX = 0x14
    private const val MODE = 0x18
    private const val POWER = 0x19
    private const val RX_TONE = 0x20
    private const val TX_TONE = 0x22
    private const val FLAGS = 0x33
    private const val WIDE = 0x02
    private const val RX_ONLY = 0x04
    private const val TAG_KEY = 0x0400

    enum class Area { VALID, EMPTY, BAD, NEWER }

    private fun ByteArray.u8(at: Int) = this[at].toInt() and 255
    private fun ByteArray.u16(at: Int) = u8(at) or (u8(at + 1) shl 8)

    private fun bitmap(number: Int): Int {
        val bank = (number - 1) / PER_BANK
        return if (bank == 0) 0x3780 else 0x9B1B0 + (bank - 1) * (16 + PER_BANK * RECORD)
    }

    fun address(number: Int): Int {
        require(number in 1..COUNT)
        return bitmap(number) + 16 + (number - 1) % PER_BANK * RECORD
    }

    fun occupied(image: ByteArray, number: Int): Boolean {
        val index = (number - 1) % PER_BANK
        return image.u8(bitmap(number) + index / 8) and (1 shl index % 8) != 0
    }

    fun read(image: ByteArray): List<Dm32Channel> {
        requireUi(image.size == IMAGE_SIZE) { UiText(R.string.dm32_err_image) }
        val tagged = tagged(image)
        return (1..COUNT).filter { occupied(image, it) }.map { channel(image, it, tagged == null || it in tagged) }
    }

    private fun channel(image: ByteArray, number: Int, tagged: Boolean): Dm32Channel {
        val at = address(number)
        val name = image.copyOfRange(at, at + NAME_LENGTH).takeWhile { it.toInt() != 0 && it.toInt() != -1 }
        val rx = frequency(image, at + RX)
        val tx = frequency(image, at + TX)
        return Dm32Channel(number, String(name.toByteArray(), Charsets.ISO_8859_1), rx, tx, image.u8(at + MODE) == 1,
            image.u8(at + POWER), image.u8(at + FLAGS) and WIDE != 0, image.u8(at + FLAGS) and RX_ONLY == 0,
            tone(image.u16(at + RX_TONE)), tone(image.u16(at + TX_TONE)), tagged || rx == null || tx == null)
    }

    /** A copy of [image] where only the bytes of the fields that differ from the stored channel have changed. */
    fun update(image: ByteArray, edited: Dm32Channel): ByteArray {
        val old = requireNotNullUi(read(image).firstOrNull { it.number == edited.number }) { UiText(R.string.dm32_err_no_channel, edited.number) }
        requireUi(!old.locked) { UiText(R.string.dm32_err_locked, edited.number) }
        val out = image.copyOf()
        val at = address(edited.number)
        fun word(offset: Int, value: Int) { out[at + offset] = value.toByte(); out[at + offset + 1] = (value shr 8).toByte() }
        fun flag(mask: Int, on: Boolean) { out[at + FLAGS] = (out.u8(at + FLAGS) and mask.inv() or if (on) mask else 0).toByte() }
        fun frequency(offset: Int, units: Long?) {
            requireUi(units != null && inBand(units)) { UiText(R.string.dm32_err_band) }
            val digits = units.toString().toInt(16)
            for (i in 0..3) out[at + offset + i] = (digits shr 8 * i).toByte()
        }
        if (edited.name != old.name) {
            // One byte per character: ASCII and Latin-1; 0xFF ends the field.
            val name = edited.name.trim()
            requireUi(name.length in 1..NAME_LENGTH && name.all { it in ' '..'~' || it in '\u00A0'..'\u00FE' }) { UiText(R.string.dm32_err_name) }
            name.toByteArray(Charsets.ISO_8859_1).copyInto(ByteArray(NAME_LENGTH) { -1 }).copyInto(out, at)
        }
        if (edited.rx10Hz != old.rx10Hz) frequency(RX, edited.rx10Hz)
        if (edited.tx10Hz != old.tx10Hz) frequency(TX, edited.tx10Hz)
        if (edited.digital != old.digital) out[at + MODE] = if (edited.digital) 1 else 0
        if (edited.power != old.power) {
            require(edited.power in 0..10)
            out[at + POWER] = edited.power.toByte()
        }
        if (edited.wide != old.wide) flag(WIDE, edited.wide)
        if (edited.txAllowed != old.txAllowed) {
            requireUi(!edited.txAllowed || inBand(edited.tx10Hz!!)) { UiText(R.string.dm32_err_band) }
            flag(RX_ONLY, !edited.txAllowed)
        }
        if (edited.rxTone != old.rxTone) word(RX_TONE, toneWord(edited.rxTone))
        if (edited.txTone != old.txTone) word(TX_TONE, toneWord(edited.txTone))
        return out
    }

    /** DM-32UV transmit bands (RadioFoundry boards/dm32/board.c). */
    fun inBand(units: Long) = units in 13_600_000L..17_400_000L || units in 40_000_000L..48_000_000L

    fun parseFrequency(text: String): Long {
        val value = text.trim().replace(',', '.')
        requireUi(Regex("\\d{1,3}(\\.\\d{1,5})?").matches(value)) { UiText(R.string.err_channel_frequency_format) }
        return BigDecimal(value).movePointRight(5).longValueExact()
    }

    private fun frequency(image: ByteArray, at: Int): Long? =
        (3 downTo 0).joinToString("") { "%02x".format(Locale.ROOT, image.u8(at + it)) }.toLongOrNull()?.takeIf { it > 0 }

    private fun tone(word: Int): String {
        val digits = "%04x".format(Locale.ROOT, word)
        val code = "%03x".format(Locale.ROOT, word and 0xFFF)
        return when {
            word == 0 || word == 0xFFFF -> "OFF"
            word and 0x8000 != 0 && word and 0x3000 == 0 && code.all { it in '0'..'7' } -> "D$code${if (word and 0x4000 != 0) "I" else "N"}"
            word and 0x8000 == 0 && digits.all { it in '0'..'9' } -> "${digits.take(3).toInt()}.${digits.last()}"
            else -> "0x${digits.uppercase(Locale.ROOT)}"
        }
    }

    private fun toneWord(text: String): Int = when (val tone = QuanshengTone.parse(text)) {
        QuanshengTone.Off -> 0xFFFF
        is QuanshengTone.Ctcss -> QuanshengChannels.CTCSS[tone.index].toString().toInt(16)
        is QuanshengTone.Dcs -> "%o".format(Locale.ROOT, QuanshengChannels.DCS[tone.index]).toInt(16) or 0x8000 or if (tone.inverted) 0x4000 else 0
    }

    /** State of the settings sector as the radio reads it (area_state in cps_client.py). */
    fun areaState(image: ByteArray): Area {
        val b = image.copyOfRange(SETTINGS, SETTINGS + SETTINGS_SIZE)
        if (!b.copyOf(4).contentEquals("RFKV".toByteArray())) {
            return if ((0 until 16).all { b.u8(it) == 0xFF }) Area.EMPTY else Area.BAD
        }
        if (b.u8(4) != 1) return if (b.u8(4) > 1) Area.NEWER else Area.BAD
        val header = b.u8(5)
        val length = b.u16(6)
        if (header < 16 || header + length > SETTINGS_SIZE) return Area.BAD
        val crc = CRC32().apply { update(b, header, length) }.value
        if (crc != b.u16(8).toLong() or (b.u16(10).toLong() shl 16)) return Area.BAD
        return if (entries(b, header, length) == null) Area.BAD else Area.VALID
    }

    /** Key to first value byte (null for an empty value); null when the list is cut short. */
    private fun entries(b: ByteArray, header: Int, length: Int): Map<Int, Int?>? {
        val found = HashMap<Int, Int?>()
        var at = header
        val end = header + length
        while (at < end) {
            if (end - at < 4 || b.u16(at + 2) > end - at - 4) return null
            found[b.u16(at)] = if (b.u16(at + 2) > 0) b.u8(at + 4) else null
            at += 4 + b.u16(at + 2)
        }
        return found
    }

    /**
     * Channels with a tag (P25, NXDN, M17...): the tag is tied to the name and base record, so editing those here would break it.
     * Null when a newer firmware wrote the tags in a layout this app does not know.
     */
    private fun tagged(image: ByteArray): Set<Int>? = when (areaState(image)) {
        Area.NEWER -> null
        Area.VALID -> {
            val b = image.copyOfRange(SETTINGS, SETTINGS + SETTINGS_SIZE)
            entries(b, b.u8(5), b.u16(6)).orEmpty().filter { (key, kind) ->
                key in TAG_KEY until TAG_KEY + COUNT && kind != null && kind != 0 && kind != 0xFF
            }.keys.map { it - TAG_KEY + 1 }.toSet()
        }
        else -> emptySet()
    }
}
