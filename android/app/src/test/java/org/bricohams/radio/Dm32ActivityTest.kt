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
        val cps = Dm32Cps(radio) { }
        ReflectionHelpers.setField(activity, "cps", cps)
        ReflectionHelpers.setField(activity, "info", cps.identify())
    }
    private fun screen(check: (Dm32Activity) -> Unit) {
        val controller = Robolectric.buildActivity(Dm32Activity::class.java).setup()
        try { check(controller.get()) } finally { controller.pause().stop().destroy() }
    }
    private fun rename(activity: Dm32Activity, to: String = "EA5XXX", from: String = "test r1") {
        click(activity, R.string.dm32_choose)
        val dialog = ShadowAlertDialog.getLatestAlertDialog()
        val inside = views(dialog.window!!.decorView)
        inside.filterIsInstance<EditText>().single().setText(from)
        val list = inside.filterIsInstance<ListView>().single()
        assertEquals(1, list.adapter.count)
        shadowOf(list).performItemClick(0)
        ReflectionHelpers.getField<EditText>(activity, "name").setText(to)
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

    /** The write button is pages below the status: its message must be readable there, and only there. */
    @Test fun aMessageOutOfSightIsRepeatedAtTheBottom() = screen { activity ->
        val scroll = views(activity.window.decorView).filterIsInstance<android.widget.ScrollView>().single()
        fun copies() = views(activity.window.decorView).filterIsInstance<TextView>()
            .filter { it.isShown && it.text.toString() == activity.getString(R.string.dm32_backup_first) }
        click(activity, R.string.dm32_write)
        assertEquals("the status is in sight", 1, copies().size)
        click(activity, R.string.dm32_connect)
        scroll.scrollTo(0, scroll.getChildAt(0).height)
        click(activity, R.string.dm32_write)
        assertEquals(2, copies().size)
        scroll.scrollTo(0, 0)
        ReflectionHelpers.callInstanceMethod<Unit>(scroll.viewTreeObserver, "dispatchOnScrollChanged")
        assertEquals(1, copies().size)
        scroll.scrollTo(0, scroll.getChildAt(0).height)
        click(activity, R.string.dm32_write)
        assertEquals("the same message again", 2, copies().size)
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

    /** Same codeplug, but its own factory calibration. */
    private fun anotherRadio() = FakeDm32().also { it.flash[0x5010] = 1 }

    @Test fun movingTheCableToAnotherRadioIsNoticed() {
        for (button in listOf(R.string.dm32_write, R.string.dm32_restore, R.string.dm32_backup)) screen { activity ->
            val radio = FakeDm32()
            connect(activity, radio)
            click(activity, R.string.dm32_backup)
            rename(activity)
            radio.flash[0x5010] = 1
            radio.flash[0x703000] = 1
            click(activity, button)
            if (button == R.string.dm32_restore) {
                shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(0)
                shadowOf(Looper.getMainLooper()).idle()
            }
            if (button != R.string.dm32_backup) accept(activity)
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.dm32_err_other_radio)))
            assertTrue(radio.committed.isEmpty())
            assertTrue(radio.closed)
        }
    }

    private fun restore(activity: Dm32Activity, index: Int): String {
        click(activity, R.string.dm32_restore)
        val list = shadowOf(ShadowAlertDialog.getLatestAlertDialog())
        val label = list.items[index].toString()
        list.clickOnItem(index)
        shadowOf(Looper.getMainLooper()).idle()
        accept(activity)
        return label
    }

    /** What the radio held just before is the good copy, not the old one that was half restored. */
    @Test fun anInterruptedRestoreOffersTheBackupOfThatDay() {
        val radio = FakeDm32()
        screen { activity ->
            connect(activity, radio)
            click(activity, R.string.dm32_backup)
            radio.flash[0x703000] = 1
            radio.flash[0x708000] = 1
            val today = radio.flash.copyOf()
            click(activity, R.string.dm32_backup)
            radio.pullAfterCommits = 1
            restore(activity, 1)
            assertEquals(View.VISIBLE, notice(activity).visibility)
            assertFalse(today.contentEquals(radio.flash))
            val again = FakeDm32(radio.flash)
            connect(activity, again)
            click(activity, R.string.dm32_backup)
            assertEquals(activity.getString(R.string.dm32_restore), latestTitle())
            accept(activity)
            assertArrayEquals(today, again.flash)
            assertEquals(View.GONE, notice(activity).visibility)
        }
    }

    @Test fun aMixedCopyRepairsNoRadio() {
        val mix = interruptedFlash()
        screen { activity ->
            connect(activity, FakeDm32(mix))
            click(activity, R.string.dm32_backup)
            ShadowAlertDialog.getLatestAlertDialog().dismiss()
        }
        screen { activity ->
            val radio = anotherRadio()
            connect(activity, radio)
            click(activity, R.string.dm32_backup)
            assertEquals(View.GONE, notice(activity).visibility)
            val label = restore(activity, 1)
            assertTrue(label, label.contains(activity.getString(R.string.dm32_backup_mixed)))
            assertTrue(label, label.contains(activity.getString(R.string.dm32_backup_other)))
            assertEquals("its own good backup is still pointed at", View.VISIBLE, notice(activity).visibility)
        }
    }
    private fun interruptedFlash(): ByteArray {
        var flash = ByteArray(0)
        screen { flash = interrupt(it, FakeDm32().flash, 1) }
        return flash
    }

    private fun notice(activity: Dm32Activity) = ReflectionHelpers.getField<TextView>(activity, "unfinishedNotice")
    private fun latestTitle() = shadowOf(ShadowAlertDialog.getLatestAlertDialog()).title.toString()

    /** Writes a change of two sectors and pulls the cable after the first one is stored; returns what the radio holds then. */
    private fun interrupt(activity: Dm32Activity, flash: ByteArray, mark: Int, from: String = "test r1"): ByteArray {
        val radio = FakeDm32(flash)
        connect(activity, radio)
        click(activity, R.string.dm32_backup)
        if (from != "test r1") ShadowAlertDialog.getLatestAlertDialog().dismiss()
        rename(activity, "EA5XX$mark", from)
        ReflectionHelpers.getField<ByteArray>(activity, "working")[0x8000] = mark.toByte()
        radio.pullAfterCommits = 1
        click(activity, R.string.dm32_write)
        accept(activity)
        assertEquals(1, radio.committed.size)
        assertEquals(View.VISIBLE, notice(activity).visibility)
        return radio.flash
    }

    @Test fun anInterruptedWriteKeepsPointingAtTheGoodBackupUntilItIsRestored() {
        val before = FakeDm32().flash.copyOf()
        var flash = ByteArray(0)
        screen { activity ->
            assertEquals(View.GONE, notice(activity).visibility)
            flash = interrupt(activity, FakeDm32().flash, 1)
        }
        assertFalse(before.contentEquals(flash))
        // A second interrupted write must not replace the good backup with the copy of the mix.
        screen { activity ->
            assertEquals("still there in a new screen", View.VISIBLE, notice(activity).visibility)
            flash = interrupt(activity, flash, 2, "ea5xx1")
        }
        screen { activity ->
            val radio = FakeDm32(flash)
            connect(activity, radio)
            click(activity, R.string.dm32_backup)
            val offer = ShadowAlertDialog.getLatestAlertDialog()
            assertEquals(activity.getString(R.string.dm32_restore), latestTitle())
            offer.dismiss()
            // The newest backup is the mix: restoring it changes nothing and repairs nothing.
            click(activity, R.string.dm32_restore)
            shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(0)
            shadowOf(Looper.getMainLooper()).idle()
            accept(activity)
            assertEquals(activity.getString(R.string.dm32_restore_done, 0), text(activity))
            assertEquals(View.VISIBLE, notice(activity).visibility)
            click(activity, R.string.dm32_backup)
            accept(activity)
            assertArrayEquals(before, radio.flash)
            assertEquals(View.GONE, notice(activity).visibility)
        }
    }

    @Test fun anotherRadioIsNotOfferedThatBackup() {
        screen { interrupt(it, FakeDm32().flash, 1) }
        screen { activity ->
            assertEquals(View.VISIBLE, notice(activity).visibility)
            ShadowAlertDialog.reset()
            connect(activity, anotherRadio())
            click(activity, R.string.dm32_backup)
            assertNull(ShadowAlertDialog.getLatestAlertDialog())
            assertEquals(View.GONE, notice(activity).visibility)
        }
        screen { assertEquals("the first radio is still pending", View.VISIBLE, notice(it).visibility) }
    }

    @Test fun aPulledCableEndsTheSession() = screen { activity ->
        val radio = FakeDm32()
        connect(activity, radio)
        radio.disconnectAfter = 30
        click(activity, R.string.dm32_backup)
        assertTrue(text(activity).contains("Sesión invalidada"))
        assertTrue(radio.closed)
        click(activity, R.string.dm32_write)
        assertEquals(activity.getString(R.string.dm32_backup_first), text(activity))
    }
}
