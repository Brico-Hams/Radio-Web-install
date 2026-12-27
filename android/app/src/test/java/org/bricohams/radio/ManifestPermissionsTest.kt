package org.bricohams.radio

import android.content.pm.PackageManager
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class ManifestPermissionsTest {
    private val requested by lazy {
        val app = RuntimeEnvironment.getApplication()
        app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions!!.toSet()
    }

    /** The WebView offers the page no recording device unless the app holds both. */
    @Test fun remoteVoiceHasBothMicrophonePermissions() {
        assertTrue(requested.containsAll(listOf("android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS")))
    }

    @Test fun foxTimerMayVibrate() { assertTrue("android.permission.VIBRATE" in requested) }
}
