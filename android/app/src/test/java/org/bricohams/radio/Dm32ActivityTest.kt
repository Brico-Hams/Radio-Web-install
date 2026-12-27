package org.bricohams.radio

import android.app.AlertDialog
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ListView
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
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class Dm32ActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun text(activity: Dm32Activity) = ReflectionHelpers.getField<TextView>(activity, "status").text.toString()
    private fun click(activity: Dm32Activity, label: Int) {
        assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(label) }.performClick())
        drain(activity)
    }
    private fun drain(activity: Dm32Activity) {
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(20, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun accept(activity: Dm32Activity) {
        ShadowAlertDialog.getLatestAlertDialog().getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        shadowOf(Looper.getMainLooper()).idle()
        drain(activity)
    }
    private fun connect(activity: Dm32Activity, radio: FakeDm32) {
        ReflectionHelpers.setField(activity, "transport", radio)
        ReflectionHelpers.setField(activity, "cps", Dm32Cps(radio) { })
        ReflectionHelpers.setField(activity, "info", Dm32Cps.Info(6, "test-build", "20261201120000"))
    }
    private fun screen(check: (Dm32Activity) -> Unit) {
        val controller = Robolectric.buildActivity(Dm32Activity::class.java).setup()
        try { check(controller.get()) } finally { controller.pause().stop().destroy() }
    }
    private fun rename(activity: Dm32Activity) {
        click(activity, R.string.dm32_choose)
        val dialog = ShadowAlertDialog.getLatestAlertDialog()
        val inside = views(dialog.window!!.decorView)
        inside.filterIsInstance<EditText>().single().setText("test r1")
        val list = inside.filterIsInstance<ListView>().single()
        assertEquals(1, list.adapter.count)
        shadowOf(list).performItemClick(0)
        ReflectionHelpers.getField<EditText>(activity, "name").setText("EA5XXX")
        click(activity, R.string.dm32_apply)
        assertTrue(text(activity), text(activity).contains("Sectores por escribir: 1"))
    }

    @Test fun nothingIsWrittenWithoutARadioAndABackup() = screen { activity ->
        click(activity, R.string.dm32_connect)
        assertEquals(activity.getString(R.string.dm32_sat_no_cable), text(activity))
        click(activity, R.string.dm32_write)
        assertEquals(activity.getString(R.string.dm32_backup_first), text(activity))
        click(activity, R.string.dm32_backup)
        assertTrue(text(activity).contains(activity.getString(R.string.channel_connect_first)))
    }

    @Test fun backupEditWriteAndReadBack() = screen { activity ->
        val radio = FakeDm32()
        connect(activity, radio)
        click(activity, R.string.dm32_backup)
        assertTrue(text(activity), text(activity).contains("3 canales"))
        rename(activity)
        assertTrue(radio.committed.isEmpty())
        click(activity, R.string.dm32_write)
        val message = shadowOf(ShadowAlertDialog.getLatestAlertDialog()).message.toString()
        assertTrue(message, message.contains("2. EA5XXX") && message.contains("TEST R1"))
        accept(activity)
        assertEquals(activity.getString(R.string.dm32_write_done, 1), text(activity))
        assertEquals(listOf(0x703), radio.committed)
        assertEquals("EA5XXX", String(radio.flash, 0x700000 + Dm32Codeplug.address(2), 6))
        assertFalse(radio.closed)
    }

    @Test fun aMismatchOffersToRestoreTheBackup() = screen { activity ->
        val radio = FakeDm32()
        val before = radio.flash.copyOf()
        connect(activity, radio)
        click(activity, R.string.dm32_backup)
        rename(activity)
        radio.corrupt = 0x703
        click(activity, R.string.dm32_write)
        accept(activity)
        val offer = ShadowAlertDialog.getLatestAlertDialog()
        assertEquals(activity.getString(R.string.dm32_mismatch_title), shadowOf(offer).title.toString())
        radio.corrupt = -1
        accept(activity)
        assertEquals(activity.getString(R.string.dm32_restore_done, 1), text(activity))
        assertArrayEquals(before, radio.flash)
    }

    @Test fun aDamagedBackupBlocksTheWrite() = screen { activity ->
        val radio = FakeDm32()
        connect(activity, radio)
        click(activity, R.string.dm32_backup)
        rename(activity)
        ReflectionHelpers.getField<Dm32Backups.Receipt>(activity, "receipt").directory.listFiles()!!
            .single { it.name == "codeplug.bin" }.appendBytes(byteArrayOf(0))
        click(activity, R.string.dm32_write)
        accept(activity)
        assertTrue(radio.committed.isEmpty())
        assertTrue(radio.closed)
    }

    @Test fun aPulledCableEndsTheSession() = screen { activity ->
        val radio = FakeDm32().apply { disconnectAfter = 30 }
        connect(activity, radio)
        click(activity, R.string.dm32_backup)
        assertTrue(text(activity).contains("Sesión invalidada"))
        assertTrue(radio.closed)
        click(activity, R.string.dm32_write)
        assertEquals(activity.getString(R.string.dm32_backup_first), text(activity))
    }
}
