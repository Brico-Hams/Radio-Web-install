package org.bricohams.radio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RemoteShackPauseTest {
    @Test
    fun bridgedConsoleIsBlankedBeforeThePortIsFreed() {
        assertEquals("about:blank", RemoteShackActivity.pageToLoadOnPause(true))
    }

    @Test
    fun directConsoleKeepsItsPage() {
        assertNull(RemoteShackActivity.pageToLoadOnPause(false))
    }
}
