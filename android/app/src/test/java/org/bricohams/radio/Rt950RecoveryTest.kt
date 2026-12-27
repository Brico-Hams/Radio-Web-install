package org.bricohams.radio

import android.content.Context
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.IOException

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class Rt950RecoveryTest {
    @get:Rule val folder = TemporaryFolder()
    private val preferences get() = RuntimeEnvironment.getApplication().getSharedPreferences("rt950", Context.MODE_PRIVATE)
    private fun recovery(address: String = "AA") = Rt950Recovery(preferences, address)

    @Test fun failedWriteIsRememberedAcrossConnectionsUntilRestored() {
        assertThrows(IOException::class.java) { recovery().guard(setOf(1, 2), "good.json") { begin -> begin(); throw IOException("lost") } }
        // A new connection sees it; another radio does not.
        assertEquals(setOf(1, 2), recovery().zones)
        assertEquals("good.json", recovery().manifest)
        assertTrue(recovery("BB").zones.isEmpty())
        // A later backup already holds the damage, so it never replaces the good one.
        recovery().guard(setOf(5), "damaged.json") { it() }
        assertEquals("good.json", recovery().manifest)
        assertEquals(setOf(1, 2), recovery().zones)
        recovery().guard(setOf(3), "damaged.json", { it }) { begin -> begin(); setOf(3, 4) }
        assertEquals(setOf(1, 2, 3, 4), recovery().zones)
        recovery().clear()
        assertNull(recovery().manifest)
        assertTrue(recovery().zones.isEmpty())
    }

    @Test fun zonesAreMarkedBeforeTheWriteStartsAndReleasedAfterSuccess() {
        // A refusal before the first flash write (no link, wrong radio, bad slot) damages nothing.
        assertThrows(IOException::class.java) { recovery().guard(setOf(7), "good.json") { throw IOException("no link") } }
        assertTrue(recovery().zones.isEmpty())
        recovery().guard(setOf(7), "good.json") { begin ->
            assertTrue(recovery().zones.isEmpty())
            begin()
            assertEquals(setOf(7), recovery().zones)
        }
        assertTrue(recovery().zones.isEmpty())
        assertNull(recovery().manifest)
    }

    private fun backup(seed: Int) = Rt950Backup("RT-950 Pro", Rt950Protocol.READ_REGIONS.map { region ->
        Rt950Backup.Part(region.name, region.cmd, region.address, ByteArray(region.length) { (it + seed).toByte() })
    })

    @Test fun backupLeavesAndReturnsWithoutReplacingAnother() {
        val phone = folder.newFolder("phone")
        val saved = Rt950BackupStore.write(phone, backup(1), "20261227-101112")
        val zip = java.io.ByteArrayOutputStream().also { RadioBackupArchive.write(Rt950BackupStore.files(saved.manifest), it) }.toByteArray()
        val files = RadioBackupArchive.read(zip.inputStream())
        val other = folder.newFolder("other")
        val imported = Rt950BackupStore.import(other, files)
        assertArrayEquals(saved.backup.image(), imported.backup.image())
        assertEquals(1, Rt950BackupStore.list(other).size)
        Rt950BackupStore.import(other, files)
        assertEquals(1, Rt950BackupStore.list(other).size)

        val bin = files.keys.first { it.endsWith(".bin") }
        val damaged = files + (bin to files.getValue(bin).copyOf().also { it[0] = 99 })
        val clean = folder.newFolder("clean")
        for (bad in listOf(damaged, files - bin, files + ("extra.bin" to ByteArray(1)))) {
            assertThrows(Exception::class.java) { Rt950BackupStore.import(clean, bad) }
            assertTrue(clean.listFiles()!!.isEmpty())
        }
        val clash = folder.newFolder("clash")
        Rt950BackupStore.write(clash, backup(2), "20261227-101112")
        assertThrows(IllegalArgumentException::class.java) { Rt950BackupStore.import(clash, files) }
        assertArrayEquals(backup(2).image(), Rt950BackupStore.load(Rt950BackupStore.list(clash).single().manifest).image())
    }
}
