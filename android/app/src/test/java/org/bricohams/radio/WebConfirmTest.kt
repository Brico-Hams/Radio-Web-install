package org.bricohams.radio

import android.app.Activity
import android.app.AlertDialog
import android.content.DialogInterface
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class WebConfirmTest {
    private var answer: Boolean? = null

    private fun show(activity: Activity = Robolectric.buildActivity(Activity::class.java).setup().get()): AlertDialog? {
        answer = null
        assertTrue(WebConfirm.show(activity, "Aviso: sin comprobar", { answer = true }, { answer = false }))
        return ShadowAlertDialog.getLatestAlertDialog() as AlertDialog?
    }

    @Test fun okConfirmsTheWrite() {
        val dialog = show()!!
        assertEquals("Aviso: sin comprobar", shadowOf(dialog).message)
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).performClick()
        ShadowLooper.idleMainLooper()
        assertEquals(true, answer)
    }

    @Test fun cancelOrBackRefusesTheWrite() {
        show()!!.getButton(DialogInterface.BUTTON_NEGATIVE).performClick()
        ShadowLooper.idleMainLooper()
        assertEquals(false, answer)
        show()!!.cancel()
        ShadowLooper.idleMainLooper()
        assertEquals(false, answer)
    }

    @Test fun aClosedActivityRefusesWithoutADialog() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        activity.finish()
        ShadowAlertDialog.reset()
        assertNull(show(activity))
        assertEquals(false, answer)
    }
}
