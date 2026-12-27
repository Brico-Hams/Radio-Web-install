package org.bricohams.radio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class KenwoodThd75Test {
    private fun sent(transport: ScriptedRadio) = transport.writes.map { String(it, Charsets.US_ASCII) }
    private fun radio(answer: (String) -> String): Pair<Th75Rig, ScriptedRadio> {
        val transport = ScriptedRadio { ascii(answer(String(it, Charsets.US_ASCII))) }
        return Th75Rig(transport) to transport
    }

    @Test fun identifyChecksTheModel() {
        val (rig, transport) = radio { "ID TH-D75\r" }
        assertEquals("TH-D75", rig.identify())
        assertEquals(listOf("ID\r"), sent(transport))
        assertThrows(LocalizedArgumentException::class.java) { radio { "ID TH-D74\r" }.first.identify() }
    }

    @Test fun frequencyIsParsed() {
        val (rig, transport) = radio { "FQ 0,0145500000\r" }
        assertEquals(145_500_000L, rig.frequency(Vfo.A))
        assertEquals(listOf("FQ 0\r"), sent(transport))
    }

    @Test fun setFrequencyLeavesMemoryModeThenReadsBack() {
        var vfoMode = 1
        var hz = 0L
        val (rig, transport) = radio {
            when {
                it == "VM 1\r" -> "VM 1,$vfoMode\r"
                it == "VM 1,0\r" -> { vfoMode = 0; "" }
                it.startsWith("FQ 1,") -> { hz = it.substring(5, 15).toLong(); "" }
                it == "FQ 1\r" -> "FQ 1,%010d\r".format(hz)
                else -> "?\r"
            }
        }
        rig.setFrequency(Vfo.B, 131_725_000)
        assertEquals(listOf("VM 1\r", "VM 1,0\r", "FQ 1,0131725000\r", "FQ 1\r"), sent(transport))
    }

    @Test fun readBackMismatchIsNotConfirmed() {
        val (rig, _) = radio { if (it == "VM 1\r") "VM 1,0\r" else if (it == "FQ 1\r") "FQ 1,0131700000\r" else "" }
        assertThrows(LocalizedStateException::class.java) { rig.setFrequency(Vfo.B, 131_725_000) }
    }

    @Test fun bandAOnlyTunesTheAmateurBands() {
        val (rig, transport) = radio { "" }
        val error = assertThrows(LocalizedArgumentException::class.java) { rig.setFrequency(Vfo.A, 131_725_000) }
        assertEquals(R.string.err_rig_range, error.text.id)
        assertTrue(transport.writes.isEmpty())
    }

    @Test fun modesAreMappedPerBand() {
        val (rig, transport) = radio { if (it == "MD 1\r") "MD 1,2\r" else "" }
        rig.setMode(Vfo.B, RigMode.AM)
        assertEquals(listOf("MD 1,2\r", "MD 1\r"), sent(transport))
        assertThrows(LocalizedUnsupportedException::class.java) { rig.setMode(Vfo.A, RigMode.AM) }
    }

    @Test fun drModeReadsAsDv() {
        val (rig, _) = radio { if (it == "BC\r") "BC 0\r" else if (it == "FQ 0\r") "FQ 0,0145500000\r" else "MD 0,7\r" }
        assertEquals(RigStatus(145_500_000L, RigMode.DV), rig.status())
    }

    @Test fun rejectionsRaiseRigRejected() {
        for (reply in listOf("?\r", "N\r")) {
            val error = assertThrows(LocalizedIOException::class.java) { radio { reply }.first.frequency(Vfo.A) }
            assertEquals(R.string.err_rig_rejected, error.text.id)
        }
    }

    @Test fun pttKeysAndUnkeysTheActiveBand() {
        val (rig, transport) = radio { if (it == "TX\r") "TX\r" else "RX\r" }
        rig.ptt(true)
        rig.ptt(false)
        assertEquals(listOf("TX\r", "RX\r"), sent(transport))
    }

    @Test fun selectTxVfoSetsTheControlBandAndConfirms() {
        val (rig, transport) = radio { if (it == "BC\r") "BC 0\r" else "" }
        rig.selectTxVfo(Vfo.A)
        assertEquals(listOf("BC 0\r", "BC\r"), sent(transport))
        val (stuck, _) = radio { if (it == "BC\r") "BC 1\r" else "" }
        assertThrows(LocalizedStateException::class.java) { stuck.selectTxVfo(Vfo.A) }
    }

    @Test fun tunabilityIsCheckedPerVfo() {
        val rig = Th75Rig(ScriptedRadio())
        rig.checkTunable(Vfo.A, 145_850_000)
        rig.checkTunable(Vfo.A, 436_795_000)
        rig.checkTunable(Vfo.A, 137_100_000)
        rig.checkTunable(Vfo.B, 100_000_000)
        val error = assertThrows(LocalizedArgumentException::class.java) { rig.checkTunable(Vfo.A, 100_000_000) }
        assertEquals(R.string.err_rig_range, error.text.id)
    }

    private val channel5 = "0145500000,0,0,0,0,0,0,08,08,000,00600000,0,0,0,0,0,0,0,0"

    private fun memoryRadio(initial: String?, onWrite: (String) -> Unit = {}): Pair<Th75Rig, ScriptedRadio> {
        var fields = initial
        var name = "OLD"
        return radio {
            when {
                it == "ME 005\r" -> fields?.let { f -> "ME 005,$f\r" } ?: "N\r"
                it.startsWith("ME 005,") -> { fields = it.removePrefix("ME 005,").trimEnd('\r'); onWrite(it); "" }
                it == "MN 005\r" -> "MN 005,$name\r"
                it.startsWith("MN 005,") -> { name = it.removePrefix("MN 005,").trimEnd('\r'); onWrite(it); "" }
                else -> "?\r"
            }
        }
    }

    @Test fun memoriesParseFrequencyAndNameAndSkipEmptyChannels() {
        val (rig, transport) = radio {
            when (it) {
                "ME 000\r" -> "ME 000,0145500000,0,0\r"
                "ME 001\r" -> "N\r"
                "ME 002\r" -> "ME 002,0433500000,0,0\r"
                "MN 000\r" -> "MN 000,Calling\r"
                else -> "N\r"
            }
        }
        assertEquals(
            listOf(RigMemory(0, 145_500_000L, null, "Calling"), RigMemory(2, 433_500_000L, null, "")),
            rig.memories(0..2)
        )
        assertTrue(sent(transport).none { it.startsWith("ME 001,") || it.startsWith("MN 001") })
    }

    @Test fun writeMemoryChangesOnlyTheFrequencyAndName() {
        val writes = ArrayList<String>()
        val (rig, transport) = memoryRadio(channel5) { writes.add(it) }
        rig.writeMemory(RigMemory(5, 433_500_000L, RigMode.FM, "Home"))
        assertEquals(listOf("ME 005,0433500000,0,0,0,0,0,0,08,08,000,00600000,0,0,0,0,0,0,0,0\r", "MN 005,Home\r"), writes)
        assertEquals(listOf("ME 005\r", "ME 005,0433500000,0,0,0,0,0,0,08,08,000,00600000,0,0,0,0,0,0,0,0\r", "MN 005,Home\r", "ME 005\r", "MN 005\r"),
            sent(transport))
    }

    @Test fun writeMemoryRefusesEmptyChannelsWithoutWriting() {
        val (rig, transport) = memoryRadio(null)
        val error = assertThrows(LocalizedStateException::class.java) { rig.writeMemory(RigMemory(5, 433_500_000L, null, "Home")) }
        assertEquals(R.string.err_rig_channel_empty, error.text.id)
        assertEquals(listOf("ME 005\r"), sent(transport))
    }

    @Test fun writeMemoryReadBackMismatchIsNotConfirmed() {
        val (rig, _) = radio {
            when {
                it == "ME 005\r" -> "ME 005,$channel5\r"
                it == "MN 005\r" -> "MN 005,Home\r"
                else -> ""
            }
        }
        val error = assertThrows(LocalizedStateException::class.java) { rig.writeMemory(RigMemory(5, 433_500_000L, null, "Home")) }
        assertEquals(R.string.err_rig_unconfirmed, error.text.id)
    }

    @Test fun writeMemoryRejectsBadNamesAndFrequenciesBeforeSending() {
        val (rig, transport) = memoryRadio(channel5)
        for (name in listOf("A".repeat(17), "Ñandú", "a,b")) {
            val error = assertThrows(LocalizedArgumentException::class.java) { rig.writeMemory(RigMemory(5, 433_500_000L, null, name)) }
            assertEquals(R.string.err_rig_memory_name, error.text.id)
        }
        assertThrows(LocalizedArgumentException::class.java) { rig.writeMemory(RigMemory(5, 900_000_000L, null, "")) }
        assertThrows(LocalizedArgumentException::class.java) { rig.writeMemory(RigMemory(1000, 433_500_000L, null, "")) }
        assertTrue(transport.writes.isEmpty())
    }

    @Test fun setModeOnVfoASendsFm() {
        val (rig, transport) = radio { if (it == "MD 0\r") "MD 0,0\r" else "" }
        rig.setMode(Vfo.A, RigMode.FM)
        assertEquals(listOf("MD 0,0\r", "MD 0\r"), sent(transport))
    }

    @Test fun diagnosticsOnlyIssueReadCommands() {
        val (rig, transport) = radio {
            when (it) {
                "ID\r" -> "ID TH-D75\r"
                "FV 0\r" -> "FV 0,1.00\r"
                else -> it.trim() + ",0\r"
            }
        }
        val result = DiagnosticsRunner({ "" }).runTh75(rig)
        assertTrue(result.passed)
        assertEquals(Th75Rig.DIAGNOSTIC_QUERIES.size, result.steps.size)
        assertEquals(Th75Rig.DIAGNOSTIC_QUERIES, sent(transport))
        assertTrue(sent(transport).none { it.startsWith("TX") || it.contains(",") })
        assertThrows(LocalizedArgumentException::class.java) { rig.diagnosticReply("TX\r") }
    }

    @Test fun splitIsUnsupported() {
        val rig = Th75Rig(ScriptedRadio())
        assertThrows(LocalizedUnsupportedException::class.java) { rig.setSplit(true) }
        assertTrue(rig.supportsMemories && rig.supportsMemoryWrite && !rig.supportsSplit)
    }

    @Test fun signalIsReadOnTheActiveBandAsBars() {
        for (bars in 0..5) {
            val (rig, transport) = radio { if (it == "BC\r") "BC 1\r" else if (it == "SM 1\r") "SM 1,$bars\r" else "?\r" }
            val raw = rig.signalLevel()
            assertEquals("$bars/5", SignalLevel.text(RigModel.THD75, raw))
            assertEquals("no S-units are invented", null, SignalLevel.of(RigModel.THD75, raw))
            assertEquals("SM 1\r", sent(transport).last())
        }
        val (odd, _) = radio { if (it == "BC\r") "BC 0\r" else "SM 0,9\r" }
        assertThrows(LocalizedArgumentException::class.java) { odd.signalLevel() }
    }
}
