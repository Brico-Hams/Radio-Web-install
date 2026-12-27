package org.bricohams.radio

import android.app.AlertDialog
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.util.ReflectionHelpers

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class Rt950ActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()

    private fun click(activity: Rt950Activity, label: String) {
        assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == label }.performClick())
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun notice(activity: Rt950Activity) = ReflectionHelpers.getField<TextView>(activity, "notice").text.toString()

    @Test fun editingNeedsABackupAndShowsOldAndNewBeforeWriting() {
        val activity = Robolectric.buildActivity(Rt950Activity::class.java).create().get()
        click(activity, "Ver y editar los canales de la zona")
        assertEquals(activity.getString(R.string.err_rt950_need_backup), notice(activity))

        val blank = Rt950Backup("RT-950 Pro", Rt950Protocol.READ_REGIONS.map { Rt950Backup.Part(it.name, it.cmd, it.address, ByteArray(it.length) { -1 }) })
        val old = Rt950Channel(145_600_000, 145_000_000, txTone = Rt950Tone.Ctcss(885), name = "REPE")
        ReflectionHelpers.setField(activity, "backup", blank.withChannels(1, mapOf(1 to old)))
        ReflectionHelpers.setField(activity, "backupDone", true)
        click(activity, "Ver y editar los canales de la zona")
        val list = ShadowAlertDialog.getLatestAlertDialog()
        assertEquals(99, list.listView.count)
        shadowOf(list).clickOnItem(0)
        shadowOf(Looper.getMainLooper()).idle()

        val editor = ShadowAlertDialog.getLatestAlertDialog()
        val fields = views(editor.window!!.decorView)
        val texts = fields.filterIsInstance<EditText>()
        assertEquals(listOf("REPE", "145.60000", "145.00000", "OFF", "88.5"), texts.map { it.text.toString() })
        texts[0].setText("NUEVO")
        fields.filterIsInstance<CheckBox>().last().isChecked = false
        editor.getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        shadowOf(Looper.getMainLooper()).idle()
        val message = shadowOf(ShadowAlertDialog.getLatestAlertDialog()).message.toString()
        assertTrue(message, message.contains("NUEVO") && message.contains("TX bloqueada") && message.contains("REPE"))
        // Nothing is assumed written before the radio confirms it.
        assertEquals(old, Rt950Channels.decode(ReflectionHelpers.getField<Rt950Backup>(activity, "backup").channelRecord(1, 1)))
    }
}
