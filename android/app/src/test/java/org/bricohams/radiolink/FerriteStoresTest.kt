package org.bricohams.radiolink

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class FerriteStoresTest {
    @get:Rule val tmp = TemporaryFolder()

    @Test fun installStateRoundTripsAndRejectsUnknownSchemaOrCorruptLines() {
        val file = File(tmp.root, "state.txt")
        val store = InstallStateStore(file)
        assertTrue(store.load().entries().isEmpty())
        val state = PackageInstaller.InstallState()
        state.record("demo.app", 7, 5)
        store.save(state)
        val v = store.load().entries()["demo.app"]!!
        assertEquals(7L, v[0]); assertEquals(5L, v[1])
        file.writeText("ferrite-install-state schema=99\n")
        try { store.load(); fail() } catch (_: IOException) { assertFalse(false) }
        file.writeText("ferrite-install-state schema=1\nbad id\t1\t1\n")
        try { store.load(); fail() } catch (_: IOException) { assertFalse(false) }
    }

    @Test fun trustedKeysAreEmptyByDefaultAndRejectMalformedInput() {
        val store = TrustedKeyStore(File(tmp.root, "keys.txt"))
        assertTrue(store.load().isEmpty())
        try { store.add("zz"); fail() } catch (_: IllegalArgumentException) { assertFalse(false) }
        File(tmp.root, "keys.txt").writeText("ferrite-trusted-keys schema=1\nnothex\n")
        try { store.load(); fail() } catch (_: IOException) { assertFalse(false) }
    }

    @Test fun remoteSettingsRoundTripAndHideSecretsInToString() {
        val store = RemoteV2Settings(File(tmp.root, "rv2.txt"))
        assertFalse(store.load().paired)
        val v = RemoteV2Settings.Values("h.example", 8443, true, "st1", "cli1", "aa".repeat(32), "bb".repeat(32))
        store.save(v)
        assertEquals(v, store.load())
        assertTrue(store.load().paired)
        assertFalse(v.toString().contains("aaaa"))
        try { store.save(v.copy(host = "a\nb")); fail() } catch (_: IllegalArgumentException) { assertFalse(false) }
    }
}
