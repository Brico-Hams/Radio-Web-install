package org.bricohams.radio

import org.junit.Assert.*
import org.junit.Test
import java.io.File

class ChirpCsvTest {
    private val header = ChirpCsv.HEADER.joinToString(",")
    private fun row(vararg values: Pair<String, String>): String {
        val cells = mapOf("Location" to "1", "Name" to "REPE", "Frequency" to "145.600000", "Duplex" to "", "Offset" to "0.600000",
            "rToneFreq" to "88.5", "cToneFreq" to "88.5", "DtcsCode" to "023", "DtcsPolarity" to "NN", "RxDtcsCode" to "023",
            "CrossMode" to "Tone->Tone", "Mode" to "FM") + values
        return ChirpCsv.HEADER.joinToString(",") { "\"" + (cells[it] ?: "").replace("\"", "\"\"") + "\"" }
    }
    private fun parse(vararg rows: String) = ChirpCsv.parse((listOf(header) + rows).joinToString("\r\n"))

    @Test fun readsDuplexTonesAndModes() {
        assertEquals(145_000_000L, parse(row("Duplex" to "-")).single().txHz)
        assertEquals(146_200_000L, parse(row("Duplex" to "'+")).single().txHz)
        assertEquals(433_000_000L, parse(row("Duplex" to "split", "Offset" to "433.0")).single().txHz)
        val locked = parse(row("Duplex" to "off", "Comment" to "RX ONLY. TX nominal 145.00000; \"x\", y\nz")).single()
        assertTrue(locked.txOff); assertEquals(145_000_000L, locked.txHz)
        fun tones(vararg values: Pair<String, String>) = parse(row(*values)).single().let { it.txTone to it.rxTone }
        assertEquals("OFF" to "OFF", tones())
        assertEquals("88.5" to "OFF", tones("Tone" to "Tone"))
        assertEquals("100.0" to "100.0", tones("Tone" to "TSQL", "cToneFreq" to "100"))
        assertEquals("D023N" to "D023I", tones("Tone" to "DTCS", "DtcsPolarity" to "NR"))
        assertEquals("OFF" to "D754N", tones("Tone" to "Cross", "CrossMode" to "->DTCS", "RxDtcsCode" to "754"))
        assertTrue(parse(row("Mode" to "AM")).single().am)
        assertTrue(parse(row("Mode" to "NFM")).single().narrow)
    }

    @Test fun oneBadCellRefusesTheWholeFile() {
        for (bad in listOf("Location" to "x", "Location" to "-1", "Name" to "", "Name" to "ñ", "Frequency" to "145,6", "Frequency" to "0",
            "Frequency" to "145.600001", "Duplex" to "x", "Tone" to "x", "Mode" to "DMR", "Mode" to "")) {
            assertThrows("$bad", IllegalArgumentException::class.java) { parse(row(), row("Location" to "2", bad)) }
        }
        for (bad in listOf(arrayOf("Tone" to "Tone", "rToneFreq" to "88.6"), arrayOf("Tone" to "DTCS", "DtcsCode" to "999"),
            arrayOf("Tone" to "DTCS", "DtcsCode" to "001"), arrayOf("Tone" to "DTCS", "DtcsPolarity" to "N"),
            arrayOf("Tone" to "Cross", "CrossMode" to "x"), arrayOf("Duplex" to "-", "Offset" to "200"))) {
            assertThrows(bad.joinToString(), IllegalArgumentException::class.java) { parse(row(*bad)) }
        }
        for (text in listOf("", header, "a,b\n1,2", header + "\n1,2", header + "\n" + row().dropLast(1), header + "\n" + row() + "\n" + row(),
            (listOf(header) + (0..1024).map { row("Location" to "$it") }).joinToString("\n"))) {
            assertThrows(text.take(40), IllegalArgumentException::class.java) { ChirpCsv.parse(text) }
        }
        val error = assertThrows(LocalizedArgumentException::class.java) { parse(row(), row("Location" to "2", "Mode" to "DMR")) }
        assertEquals(listOf<Any?>(3, "Mode", "DMR"), error.text.args)
    }

    @Test fun readsTheTemplateExportsTheAppShips() {
        val file = File("../../templates/repeaters/uvk5v3/ES.csv")
        val channels = ChirpCsv.parse(file.readText())
        assertTrue(channels.isNotEmpty() && channels.all { it.txOff })
        QuanshengChannels.addAll(QuanshengChannelsTest.image(), channels.map(QuanshengChannels::fromChirp).take(1000), 2)
    }
}
