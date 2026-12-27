package org.bricohams.radio

import java.math.BigDecimal

/** One analogue channel as a CHIRP row holds it. Tones use the text of [QuanshengTone.label]: OFF, "88.5", "D023N". */
data class ChirpChannel(val number: Int, val name: String, val rxHz: Long, val txHz: Long, val txOff: Boolean, val am: Boolean,
    val narrow: Boolean, val rxTone: String = OFF, val txTone: String = OFF) {
    companion object { const val OFF = "OFF" }
}

/**
 * CHIRP generic CSV, written and read with the same columns as the template export. Reading is strict: one bad row refuses
 * the whole file, so a channel is never imported with a guessed value.
 */
object ChirpCsv {
    val HEADER = listOf("Location", "Name", "Frequency", "Duplex", "Offset", "Tone", "rToneFreq", "cToneFreq", "DtcsCode",
        "DtcsPolarity", "RxDtcsCode", "CrossMode", "Mode", "TStep", "Skip", "Comment")
    const val MAX_ROWS = 1024
    private const val NOMINAL = "TX nominal "

    fun write(channels: List<ChirpChannel>): String = ChannelTemplates.csv(listOf(HEADER) + channels.map(::row))

    private fun mhz(hz: Long) = BigDecimal.valueOf(hz, 6).toPlainString()

    private fun row(channel: ChirpChannel): List<String> {
        val shift = channel.txHz - channel.rxHz
        val (tx, rx) = channel.txTone to channel.rxTone
        fun kind(tone: String) = if (tone == ChirpChannel.OFF) "" else if (tone[0] == 'D') "DTCS" else "Tone"
        val mode = when {
            tx == ChirpChannel.OFF && rx == ChirpChannel.OFF -> ""
            rx == ChirpChannel.OFF && kind(tx) == "Tone" -> "Tone"
            tx == rx -> if (kind(tx) == "Tone") "TSQL" else "DTCS"
            else -> "Cross"
        }
        fun ctcss(tone: String) = if (kind(tone) == "Tone") tone else "88.5"
        fun code(tone: String) = if (kind(tone) == "DTCS") tone.substring(1, 4) else "023"
        fun polarity(tone: String) = if (kind(tone) == "DTCS" && tone.endsWith("I")) "R" else "N"
        return listOf(channel.number.toString(), channel.name, mhz(channel.rxHz),
            if (channel.txOff) "off" else if (shift > 0) "+" else if (shift < 0) "-" else "",
            if (channel.txOff) "0.000000" else mhz(kotlin.math.abs(shift)), mode, ctcss(tx), ctcss(rx), code(tx),
            polarity(tx) + polarity(rx), code(rx), if (mode == "Cross") "${kind(tx)}->${kind(rx)}" else "Tone->Tone",
            if (channel.am) "AM" else if (channel.narrow) "NFM" else "FM", "5.00", "",
            if (channel.txOff) "RX ONLY. $NOMINAL${mhz(channel.txHz)}" else "")
    }

    fun parse(text: String): List<ChirpChannel> {
        val rows = records(text.removePrefix("\uFEFF"))
        val header = rows.firstOrNull().orEmpty()
        val missing = HEADER.filter { it !in header }
        requireUi(missing.isEmpty() && header.toSet().size == header.size) { UiText(R.string.err_csv_header, missing.joinToString(", ")) }
        requireUi(rows.size in 2..MAX_ROWS + 1) { UiText(R.string.err_csv_rows, MAX_ROWS) }
        val channels = rows.drop(1).mapIndexed { index, cells ->
            requireUi(cells.size == header.size) { UiText(R.string.err_csv_row, index + 2, "-", "${cells.size}/${header.size}") }
            channel(index + 2, header.zip(cells).toMap())
        }
        val repeated = channels.groupingBy { it.number }.eachCount().filterValues { it > 1 }.keys
        requireUi(repeated.isEmpty()) { UiText(R.string.err_csv_row, "-", "Location", repeated.first()) }
        return channels
    }

    private fun channel(line: Int, cells: Map<String, String>): ChirpChannel {
        fun value(column: String): String {
            val raw = cells.getValue(column)
            // Undo the apostrophe the export adds in front of a cell a spreadsheet could run.
            return if (raw.length > 1 && raw[0] == '\'' && raw[1] in ChannelTemplates.FORMULA_START) raw.substring(1) else raw
        }
        fun bad(column: String): Nothing = throw LocalizedArgumentException(UiText(R.string.err_csv_row, line, column, value(column).take(40)))
        fun hz(column: String): Long {
            if (!Regex("\\d{1,4}(\\.\\d{1,6})?").matches(value(column))) bad(column)
            return BigDecimal(value(column)).movePointRight(6).longValueExact().also { if (it % 10 != 0L) bad(column) }
        }
        fun ctcss(column: String): String {
            if (!Regex("\\d{2,3}(\\.\\d)?").matches(value(column))) bad(column)
            return BigDecimal(value(column)).setScale(1).toPlainString()
        }
        fun dcs(column: String, direction: Int): String {
            if (!Regex("[0-7]{1,3}").matches(value(column))) bad(column)
            if (!Regex("[NR]{2}").matches(value("DtcsPolarity"))) bad("DtcsPolarity")
            return "D${value(column).padStart(3, '0')}${if (value("DtcsPolarity")[direction] == 'R') "I" else "N"}"
        }
        val number = value("Location").toIntOrNull()?.takeIf { it in 0..9999 } ?: bad("Location")
        val name = value("Name").trim()
        if (name.isEmpty() || name.length > 16 || name.any { it !in ' '..'~' }) bad("Name")
        val rx = hz("Frequency")
        if (rx == 0L) bad("Frequency")
        val off = value("Duplex") == "off"
        val tx = when (value("Duplex")) {
            "" -> rx
            "+" -> rx + hz("Offset")
            "-" -> rx - hz("Offset")
            "split" -> hz("Offset")
            // The export keeps the nominal TX of a locked channel in the comment, the only place CHIRP has for it.
            "off" -> Regex(NOMINAL + "(\\d{1,4}\\.\\d{1,6})").find(value("Comment"))
                ?.let { BigDecimal(it.groupValues[1]).movePointRight(6).longValueExact() } ?: rx
            else -> bad("Duplex")
        }
        if (tx <= 0 || tx % 10 != 0L) bad("Offset")
        val (txTone, rxTone) = when (value("Tone")) {
            "" -> ChirpChannel.OFF to ChirpChannel.OFF
            "Tone" -> ctcss("rToneFreq") to ChirpChannel.OFF
            "TSQL" -> ctcss("cToneFreq") to ctcss("cToneFreq")
            "DTCS" -> dcs("DtcsCode", 0) to dcs("DtcsCode", 1)
            "Cross" -> {
                val match = Regex("(Tone|DTCS|)->(Tone|DTCS|)").matchEntire(value("CrossMode")) ?: bad("CrossMode")
                fun side(kind: String, tone: String, code: String, direction: Int) =
                    if (kind == "Tone") ctcss(tone) else if (kind == "DTCS") dcs(code, direction) else ChirpChannel.OFF
                side(match.groupValues[1], "rToneFreq", "DtcsCode", 0) to side(match.groupValues[2], "cToneFreq", "RxDtcsCode", 1)
            }
            else -> bad("Tone")
        }
        // An unknown table value is refused here, where the row is still known.
        for ((column, tone) in listOf("rToneFreq" to txTone, "cToneFreq" to rxTone)) {
            try { QuanshengTone.parse(tone) } catch (_: IllegalArgumentException) { bad(if (tone[0] == 'D') "DtcsCode" else column) }
        }
        val mode = value("Mode")
        if (mode !in listOf("FM", "NFM", "AM")) bad("Mode")
        return ChirpChannel(number, name, rx, tx, off, mode == "AM", mode == "NFM", rxTone, txTone)
    }

    /** RFC 4180 records; blank lines are ignored and an unbalanced or misplaced quote refuses the file. */
    private fun records(text: String): List<List<String>> {
        val rows = ArrayList<List<String>>()
        var row = ArrayList<String>()
        val cell = StringBuilder()
        var quoted = false
        var closed = false
        fun fail(): Nothing = throw LocalizedArgumentException(UiText(R.string.err_csv_row, rows.size + 1, "-", "\""))
        fun endCell() { row.add(cell.toString()); cell.setLength(0); closed = false }
        fun endRow() { endCell(); if (row.size > 1 || row[0].isNotEmpty()) rows.add(row); row = ArrayList() }
        var index = 0
        while (index < text.length) {
            val char = text[index++]
            when {
                quoted -> if (char != '"') cell.append(char)
                    else if (text.getOrNull(index) == '"') { cell.append('"'); index++ } else { quoted = false; closed = true }
                char == ',' -> endCell()
                char == '\n' -> endRow()
                char == '\r' && text.getOrNull(index) == '\n' -> Unit
                closed -> fail()
                char == '"' -> if (cell.isEmpty()) quoted = true else fail()
                else -> cell.append(char)
            }
        }
        if (quoted) fail()
        endRow()
        return rows
    }
}
