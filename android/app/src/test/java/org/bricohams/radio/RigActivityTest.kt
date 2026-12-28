package org.bricohams.radio

import android.content.Intent
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.Spinner
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "es")
class RigActivityTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun text(activity: RigActivity) = views(activity.window.decorView).filterIsInstance<TextView>().joinToString("\n") { it.text }

    @Test fun startsWithoutRadioAndListsModels() {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            assertTrue(text(activity).contains(activity.getString(R.string.rig_title)))
            val spinner = views(activity.window.decorView).filterIsInstance<Spinner>().first()
            assertEquals(RigModel.values().size, spinner.adapter.count)
            assertEquals(10, spinner.adapter.count)
            assertEquals(RigModel.values().map { it.label }, (0 until spinner.adapter.count).map { spinner.adapter.getItem(it).toString() })
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun theReceivedPictureIsSavedAsPng() {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            fun save() = views(activity.window.decorView).filterIsInstance<Button>().single { it.text == activity.getString(R.string.rig_save_picture) }
            assertEquals("nothing to save yet", View.GONE, save().visibility)
            ReflectionHelpers.callInstanceMethod<Unit>(activity, "showReceived", ReflectionHelpers.ClassParameter.from(
                android.graphics.Bitmap::class.java, android.graphics.Bitmap.createBitmap(320, 240, android.graphics.Bitmap.Config.ARGB_8888)))
            assertEquals(View.VISIBLE, save().visibility)
            save().performClick()
            val request = shadowOf(activity).nextStartedActivityForResult
            assertEquals(android.content.Intent.ACTION_CREATE_DOCUMENT, request.intent.action)
            assertEquals("image/png", request.intent.type)
            val target = android.net.Uri.parse("content://test/received.png")
            val bytes = java.io.ByteArrayOutputStream()
            shadowOf(activity.contentResolver).registerOutputStream(target, bytes)
            shadowOf(activity).receiveResult(request.intent, android.app.Activity.RESULT_OK, android.content.Intent().setData(target))
            ReflectionHelpers.getField<ExecutorService>(activity, "audioWorker").submit {}.get(10, TimeUnit.SECONDS)
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(bytes.size() > 0)
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.sstv_saved)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun memoriesRequireConnection() {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            val label = activity.getString(R.string.rig_read_memories)
            assertTrue(views(activity.window.decorView).filterIsInstance<Button>().single { it.text == label }.performClick())
            ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(5, TimeUnit.SECONDS)
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(text(activity).contains(activity.getString(R.string.rig_connect_first)))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun newChannelButtonExists() {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            val label = activity.getString(R.string.rig_mem_new)
            assertEquals(1, views(activity.window.decorView).filterIsInstance<Button>().count { it.text == label })
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun digitalCardListsFt8() {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            assertTrue(text(activity).contains(activity.getString(R.string.rig_dig_title)))
            val spinners = views(activity.window.decorView).filterIsInstance<Spinner>()
            assertTrue(spinners.any { it.adapter.count == DigitalMode.values().size && it.adapter.getItem(0).toString().startsWith("FT8") })
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun satelliteCardListsTransponderWithUplink() {
        val point = SatelliteLook(100000, 180.0, 30.0, 1000.0)
        val plan = SatellitePlan(SatellitesTest.tle, SatellitesTest.observer, 145800000,
            SatellitePass(point.copy(time = 99000), point, point.copy(time = 101000), false, false))
        val transmitters = """[{"downlinkHz":145800000,"uplinkHz":437800000,"mode":"FM","description":"Test","invert":false}]"""
        val intent = Intent(RuntimeEnvironment.getApplication(), RigActivity::class.java)
            .putExtra(RigActivity.EXTRA_PLAN, SatellitePlanJson.encode(plan))
            .putExtra(RigActivity.EXTRA_TRANSMITTERS, transmitters)
        val controller = Robolectric.buildActivity(RigActivity::class.java, intent).setup()
        try {
            val activity = controller.get()
            val shown = text(activity)
            assertTrue(shown, shown.contains(activity.getString(R.string.rig_section_satellite)))
            assertTrue(shown, shown.contains("145.800000") && shown.contains("437.800000"))
        } finally { controller.pause().stop().destroy() }
    }

    private fun waitForWorker(activity: RigActivity) {
        ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(10, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()
    }
    private fun connected(rig: Rig, check: (RigActivity) -> Unit) {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            ReflectionHelpers.setField(activity, "rig", rig)
            ReflectionHelpers.callInstanceMethod<Any>(activity, "updateControls")
            check(activity)
        } finally { controller.pause().stop().destroy() }
    }
    private fun button(root: View, activity: RigActivity, label: Int) =
        views(root).filterIsInstance<Button>().single { it.text == activity.getString(label) }

    @Test fun linearTransponderStartsAtTheCentreAndMovesWithTheButtons() {
        val now = System.currentTimeMillis()
        val point = SatelliteLook(now, 180.0, 30.0, 1000.0)
        val plan = SatellitePlan(SatellitesTest.tle, SatellitesTest.observer, 435_610_000,
            SatellitePass(point.copy(time = now - 60_000), point, point.copy(time = now + 600_000), false, false))
        val transmitters = """[{"downlinkHz":435610000,"downlinkHighHz":435670000,"uplinkHz":145995000,"mode":"USB","description":"L","invert":true},
            {"downlinkHz":437800000,"uplinkHz":145990000,"mode":"FM","description":"FM","invert":false}]"""
        val controller = Robolectric.buildActivity(RigActivity::class.java, Intent(RuntimeEnvironment.getApplication(), RigActivity::class.java)
            .putExtra(RigActivity.EXTRA_PLAN, SatellitePlanJson.encode(plan)).putExtra(RigActivity.EXTRA_TRANSMITTERS, transmitters)).setup()
        try {
            val activity = controller.get()
            fun value(name: String) = ReflectionHelpers.getField<android.widget.EditText>(activity, name).text.toString()
            assertEquals("435.640000" to "145.965000", value("downEdit") to value("upEdit"))
            val tracker = RigTracker(PttRecordingRig(RigModel.IC705), 435_640_000, 145_965_000, { 0.0 }, { point }, 100)
            ReflectionHelpers.setField(activity, "tracker", tracker)
            ReflectionHelpers.setField(activity, "session", Any())
            views(activity.window.decorView).filterIsInstance<Button>()
                .single { it.text == activity.getString(R.string.rig_passband_step, 1.0) }.performClick()
            waitForWorker(activity)
            assertEquals("435.641000" to "145.964000", value("downEdit") to value("upEdit"))
            val step = tracker.step()
            assertEquals(435_641_000L to 145_964_000L, step.downlinkHz to step.uplinkHz)
            ReflectionHelpers.setField(activity, "session", null)
            views(activity.window.decorView).filterIsInstance<android.widget.RadioButton>().single { it.text.contains("437.800000") }.isChecked = true
            assertEquals("67.0", value("toneEdit"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun aSessionThatEndsWhileTransmittingIsClosedAfterwards() {
        val splits = ArrayList<Boolean>()
        val rig = object : Rig by PttRecordingRig(RigModel.IC705) {
            override val supportsSplit = true
            override fun setSplit(on: Boolean) { splits.add(on) }
        }
        connected(rig) { activity ->
            var ptt = false
            val tracker = RigTracker(rig, 145_800_000, 435_200_000, { 0.0 }, { SatelliteLook(it, 0.0, 30.0, 1000.0) }, 100, pttOn = { ptt })
            tracker.start()
            ptt = true
            ReflectionHelpers.setField(activity, "tracker", tracker)
            ReflectionHelpers.setField(activity, "session", Any())
            ReflectionHelpers.callInstanceMethod<Any>(activity, "stopTracking")
            waitForWorker(activity)
            assertEquals(listOf(true), splits)
            assertNotNull(ReflectionHelpers.getField<Any>(activity, "session"))
            ptt = false
            val until = System.nanoTime() + 10_000_000_000L
            while (ReflectionHelpers.getField<Any?>(activity, "session") != null && System.nanoTime() < until) Thread.sleep(20)
            assertEquals(listOf(true, false), splits)
        }
    }

    @Test fun everyTrackingSessionEnablesSplit() {
        val splits = ArrayList<Boolean>()
        val rig = object : Rig by PttRecordingRig(RigModel.IC705) {
            override val supportsSplit = true
            override fun setSplit(on: Boolean) { splits.add(on) }
        }
        val now = System.currentTimeMillis()
        val point = SatelliteLook(now, 180.0, 30.0, 1000.0)
        val plan = SatellitePlan(SatellitesTest.tle, SatellitesTest.observer, 145_800_000,
            SatellitePass(point.copy(time = now - 60_000), point, point.copy(time = now + 600_000), false, false))
        connected(rig) { activity ->
            repeat(2) {
                val tracker = RigTracker(rig, 145_800_000, 435_200_000, { 0.0 }, { point }, 100)
                val session = Any()
                ReflectionHelpers.setField(activity, "tracker", tracker)
                ReflectionHelpers.setField(activity, "session", session)
                val token = ReflectionHelpers.getField<Int>(activity, "generation")
                ReflectionHelpers.callInstanceMethod<Any>(activity, "trackStep",
                    ReflectionHelpers.ClassParameter.from(Any::class.java, session),
                    ReflectionHelpers.ClassParameter.from(Int::class.javaPrimitiveType, token),
                    ReflectionHelpers.ClassParameter.from(RigTracker::class.java, tracker),
                    ReflectionHelpers.ClassParameter.from(SatellitePlan::class.java, plan))
                ReflectionHelpers.callInstanceMethod<Any>(activity, "stopTracking")
                waitForWorker(activity)
            }
        }
        assertEquals(listOf(true, false, true, false), splits)
    }

    private class MemoryRig(vararg occupied: Int, override val memoryWriteIsBasic: Boolean = false) : Rig by PttRecordingRig(RigModel.FTX1) {
        val stored = occupied.associateWith { RigMemory(it, 145_600_000, RigMode.FM, "EA5XXX") }.toMutableMap()
        val written = ArrayList<Pair<RigMemory, Int?>>()
        override val supportsMemories = true
        override val supportsMemoryWrite = true
        override fun memories(channels: IntRange, keepGoing: () -> Boolean) = channels.mapNotNull { stored[it] }
        override fun writeMemory(memory: RigMemory, source: Int?) { written.add(memory to source); stored[memory.channel] = memory }
    }
    private fun dialog() = org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog()
    private fun save(activity: RigActivity) {
        dialog().getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick()
        // A dialog posts its click: run it first, or the worker is still idle when it is waited for.
        shadowOf(Looper.getMainLooper()).idle()
        waitForWorker(activity)
    }

    @Test fun newMemoryAsksTheRadioForAnEmptyChannel() {
        val rig = MemoryRig(1, 2)
        connected(rig) { activity ->
            assertTrue(button(activity.window.decorView, activity, R.string.rig_mem_new).performClick())
            waitForWorker(activity)
            val fields = views(dialog().window!!.decorView).filterIsInstance<android.widget.EditText>()
            assertEquals("3", fields[0].text.toString())
            fields[1].setText("145.8")
            save(activity)
            assertEquals(listOf<Pair<RigMemory, Int?>>(RigMemory(3, 145_800_000, RigMode.FM, "") to null), rig.written)
        }
    }

    @Test fun anOccupiedTargetIsNeverWrittenWithoutTheOverwriteDialog() {
        val rig = MemoryRig(1, 2)
        connected(rig) { activity ->
            button(activity.window.decorView, activity, R.string.rig_mem_new).performClick()
            waitForWorker(activity)
            val editor = dialog()
            val fields = views(editor.window!!.decorView).filterIsInstance<android.widget.EditText>()
            fields[0].setText("2")
            fields[1].setText("145.8")
            save(activity)
            assertTrue(rig.written.isEmpty())
            assertNotSame(editor, dialog())
            assertTrue(shadowOf(dialog()).message.toString().contains("EA5XXX"))
            save(activity)
            assertEquals(2, rig.written.single().first.channel)
        }
    }

    @Test fun aRadioThatOnlyStoresRxAndNameOffersNothingElse() {
        val rig = MemoryRig(1, memoryWriteIsBasic = true)
        connected(rig) { activity ->
            assertFalse(button(activity.window.decorView, activity, R.string.rig_mem_new).isEnabled)
            assertTrue(text(activity).contains(activity.getString(R.string.rig_mem_basic_note)))
            ReflectionHelpers.callInstanceMethod<Any>(activity, "chooseMemoryAction",
                ReflectionHelpers.ClassParameter.from(RigMemory::class.java, RigMemory(1, 145_600_000, null, "EA5XXX")),
                ReflectionHelpers.ClassParameter.from(String::class.java, "x"))
            shadowOf(dialog()).clickOnItem(1)
            shadowOf(Looper.getMainLooper()).idle()
            val shown = views(dialog().window!!.decorView)
            assertEquals(3, shown.filterIsInstance<android.widget.EditText>().size)
            assertTrue(shown.none { it is Spinner })
        }
        assertTrue(Th75Rig(ScriptedRadio()).memoryWriteIsBasic)
    }

    private class PttRecordingRig(override val model: RigModel) : Rig {
        override val supportsVfoB = true
        override val silentVfoB = false
        override val supportsSplit = false
        override val supportsMemories = false
        override val supportsMemoryWrite = false
        val calls = ArrayList<String>()
        override fun identify() = "fake"
        override fun status() = RigStatus(0, null)
        override fun frequency(vfo: Vfo) = 0L
        override fun setFrequency(vfo: Vfo, hz: Long) = Unit
        override fun setMode(mode: RigMode) = Unit
        // Like Rig's default, only the TH-D75 acts on it.
        override fun selectTxVfo(vfo: Vfo) { if (model == RigModel.THD75) calls.add("select:${vfo.name}") }
        override fun ptt(on: Boolean) { calls.add("ptt:$on") }
        override fun setSplit(on: Boolean) = Unit
        override fun memories(channels: IntRange, keepGoing: () -> Boolean) = emptyList<RigMemory>()
        override fun writeMemory(memory: RigMemory) = unsupported("memory write")
    }

    private fun pttTestCalls(model: RigModel): List<String> {
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            val rig = PttRecordingRig(model)
            ReflectionHelpers.setField(activity, "rig", rig)
            ReflectionHelpers.callInstanceMethod<Any>(activity, "runPttTest", ReflectionHelpers.ClassParameter.from(Rig::class.java, rig))
            ReflectionHelpers.getField<ExecutorService>(activity, "worker").submit {}.get(10, TimeUnit.SECONDS)
            return rig.calls.toList()
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun pttTestSelectsBandAFirstOnTheThd75() {
        assertEquals(listOf("select:A", "ptt:true", "ptt:false"), pttTestCalls(RigModel.THD75))
    }

    @Test fun pttTestKeepsWorkingTheSameWayOnTheFtx1() {
        assertEquals(listOf("ptt:true", "ptt:false"), pttTestCalls(RigModel.FTX1))
    }

    private fun bluetooth(onLost: () -> Unit = {}): BluetoothRadio {
        val closed = java.util.concurrent.CountDownLatch(1)
        val silent = object : java.io.InputStream() {
            override fun read(): Int { closed.await(); return -1 }
            override fun read(target: ByteArray): Int = read()
        }
        return BluetoothRadio(silent, java.io.ByteArrayOutputStream(), closed::countDown, onLost)
    }

    @Test fun nothingIsKeyedOverBluetoothAndTheScreenSaysWhy() {
        val rig = PttRecordingRig(RigModel.IC705)
        connected(rig) { activity ->
            val reason = activity.getString(R.string.rig_bt_no_tx)
            fun notes() = views(activity.window.decorView).filterIsInstance<TextView>().filter { it.text == reason && it.visibility == View.VISIBLE }
            assertTrue(notes().isEmpty())
            assertTrue(button(activity.window.decorView, activity, R.string.rig_ptt_test).isEnabled)
            ReflectionHelpers.setField(activity, "transport", bluetooth())
            ReflectionHelpers.callInstanceMethod<Any>(activity, "updateControls")
            assertFalse(button(activity.window.decorView, activity, R.string.rig_ptt_test).isEnabled)
            assertFalse(button(activity.window.decorView, activity, R.string.rig_send_image).isEnabled)
            assertEquals(2, notes().size)
            ReflectionHelpers.callInstanceMethod<Any>(activity, "runPttTest", ReflectionHelpers.ClassParameter.from(Rig::class.java, rig))
            waitForWorker(activity)
            assertThrows(IllegalStateException::class.java) { activity.prepareTransmit(rig) }
        }
        assertTrue(rig.calls.toString(), rig.calls.none { it == "ptt:true" })
    }

    private fun trackStep(activity: RigActivity, session: Any, tracker: RigTracker, plan: SatellitePlan) =
        ReflectionHelpers.callInstanceMethod<Any>(activity, "trackStep",
            ReflectionHelpers.ClassParameter.from(Any::class.java, session),
            ReflectionHelpers.ClassParameter.from(Int::class.javaPrimitiveType, ReflectionHelpers.getField<Int>(activity, "generation")),
            ReflectionHelpers.ClassParameter.from(RigTracker::class.java, tracker),
            ReflectionHelpers.ClassParameter.from(SatellitePlan::class.java, plan))

    private fun withPlan(check: (RigActivity, SatellitePlan, SatelliteLook) -> Unit) {
        val now = System.currentTimeMillis()
        val point = SatelliteLook(now, 180.0, 30.0, 1000.0)
        val plan = SatellitePlan(SatellitesTest.tle, SatellitesTest.observer, 145_800_000,
            SatellitePass(point.copy(time = now - 60_000), point, point.copy(time = now + 600_000), false, false))
        val controller = Robolectric.buildActivity(RigActivity::class.java, Intent(RuntimeEnvironment.getApplication(), RigActivity::class.java)
            .putExtra(RigActivity.EXTRA_PLAN, SatellitePlanJson.encode(plan))).setup()
        try { check(controller.get(), plan, point) } finally { controller.pause().stop().destroy() }
    }

    @Test fun trackingWithTwoRadiosStopsAndNamesTheOneThatFailed() = withPlan { activity, plan, point ->
        val down = PttRecordingRig(RigModel.IC705)
        val up = object : Rig by PttRecordingRig(RigModel.FT818) {
            override fun setFrequency(vfo: Vfo, hz: Long) = throw java.io.IOException("gone")
        }
        val session = Any()
        val tracker = RigTracker(down, 145_800_000, 435_200_000, { 0.0 }, { point }, 100, uplinkRig = up)
        ReflectionHelpers.setField(activity, "rig", down)
        ReflectionHelpers.setField(activity, "tracker", tracker)
        ReflectionHelpers.setField(activity, "session", session)
        trackStep(activity, session, tracker, plan)
        waitForWorker(activity)
        assertNull(ReflectionHelpers.getField<Any?>(activity, "session"))
        assertTrue(text(activity), text(activity).contains(activity.getString(R.string.rig_tracking_failed, activity.getString(R.string.rig_up_radio) + ": gone")))
        assertTrue(down.calls.none { it.startsWith("ptt") })
    }

    @Test fun trackingDoesNotStartOnOneRadioWhenTheSecondOneIsMissing() = withPlan { activity, _, _ ->
        ReflectionHelpers.setField(activity, "rig", PttRecordingRig(RigModel.IC705))
        views(activity.window.decorView).filterIsInstance<android.widget.CheckBox>()
            .single { it.text == activity.getString(R.string.rig_up_use) }.isChecked = true
        button(activity.window.decorView, activity, R.string.rig_start_tracking).performClick()
        assertNull(ReflectionHelpers.getField<Any?>(activity, "session"))
        assertTrue(text(activity).contains(activity.getString(R.string.rig_up_missing)))
    }

    @Test fun unpluggingOneOfTheTwoRadiosEndsTheSessionAndClosesBoth() = withPlan { activity, _, _ ->
        val lines = bluetooth()
        val upLine = bluetooth()
        ReflectionHelpers.setField(activity, "rig", PttRecordingRig(RigModel.IC705))
        ReflectionHelpers.setField(activity, "transport", lines)
        ReflectionHelpers.setField(activity, "uplinkRig", PttRecordingRig(RigModel.FT818))
        ReflectionHelpers.setField(activity, "uplinkTransport", upLine)
        ReflectionHelpers.setField(activity, "session", Any())
        val second = ReflectionHelpers.getField<Any>(activity, "second")
        ReflectionHelpers.callInstanceMethod<Any>(activity, "linkLost", ReflectionHelpers.ClassParameter.from(second.javaClass, second),
            ReflectionHelpers.ClassParameter.from(String::class.java, "gone"))
        waitForWorker(activity)
        assertNull(ReflectionHelpers.getField<Any?>(activity, "session"))
        for (line in listOf(lines, upLine)) assertThrows(IllegalStateException::class.java) { line.write(byteArrayOf(1), 100) }
        assertNull(ReflectionHelpers.getField<Any?>(activity, "uplinkRig"))
        assertTrue(text(activity).contains(activity.getString(R.string.rig_up_radio) + ": gone"))
    }

    /** The radio on USB, with the gallery in front: [check] runs while the screen is stopped. */
    private fun behindThePicker(check: (org.robolectric.android.controller.ActivityController<RigActivity>, android.hardware.usb.UsbDevice, RadioBytes) -> Unit) {
        val int = Int::class.javaPrimitiveType
        fun number(value: Int) = ReflectionHelpers.ClassParameter.from(int, value)
        fun string(value: String) = ReflectionHelpers.ClassParameter.from(String::class.java, value)
        val device = ReflectionHelpers.callConstructor(android.hardware.usb.UsbDevice::class.java, string("/dev/usb/main"), number(1), number(2),
            number(0), number(0), number(0), string("Test"), string("Serial"), string("1.0"), string("test"))
        val usb = shadowOf(RuntimeEnvironment.getApplication().getSystemService(android.content.Context.USB_SERVICE) as android.hardware.usb.UsbManager)
        usb.addOrUpdateUsbDevice(device, true)
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            val line = bluetooth()
            val main = ReflectionHelpers.getField<Any>(activity, "main")
            ReflectionHelpers.setField(main, "usb", device)
            ReflectionHelpers.setField(main, "linked", device.deviceName)
            ReflectionHelpers.setField(activity, "rig", PttRecordingRig(RigModel.IC705))
            ReflectionHelpers.setField(activity, "transport", line)
            ReflectionHelpers.setField(activity, "pickingImage", true)
            controller.pause().stop()
            check(controller, device, line)
        } finally {
            usb.removeUsbDevice(device)
            if (!controller.get().isDestroyed) controller.pause().stop().destroy()
        }
    }

    private fun closed(line: RadioBytes) { assertThrows(IllegalStateException::class.java) { line.write(byteArrayOf(1), 100) } }

    @Test fun aRadioUnpluggedBehindThePickerIsNotShownAsConnected() = behindThePicker { controller, device, line ->
        shadowOf(RuntimeEnvironment.getApplication().getSystemService(android.content.Context.USB_SERVICE) as android.hardware.usb.UsbManager).removeUsbDevice(device)
        controller.start().resume()
        waitForWorker(controller.get())
        closed(line)
        assertNull(ReflectionHelpers.getField<Any?>(controller.get(), "transport"))
        assertTrue(text(controller.get()).contains(controller.get().getString(R.string.cat_usb_detached)))
    }

    @Test fun aRadioStillPluggedInComesBackFromThePickerConnected() = behindThePicker { controller, _, line ->
        controller.start().resume()
        waitForWorker(controller.get())
        assertSame(line, ReflectionHelpers.getField<Any?>(controller.get(), "transport"))
    }

    @Test fun theLinkIsNotKeptForEverBehindThePicker() = behindThePicker { controller, _, line ->
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMinutes(4))
        waitForWorker(controller.get())
        assertSame(line, ReflectionHelpers.getField<Any?>(controller.get(), "transport"))
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMinutes(2))
        waitForWorker(controller.get())
        closed(line)
    }

    @Test fun unpluggingAnIdleUplinkAdapterKeepsTheSession() = withPlan { activity, _, _ ->
        val int = Int::class.javaPrimitiveType
        fun number(value: Int) = ReflectionHelpers.ClassParameter.from(int, value)
        fun string(value: String) = ReflectionHelpers.ClassParameter.from(String::class.java, value)
        val device = ReflectionHelpers.callConstructor(android.hardware.usb.UsbDevice::class.java, string("/dev/usb/up"), number(1), number(2),
            number(0), number(0), number(0), string("Test"), string("Serial"), string("1.0"), string("test"))
        val second = ReflectionHelpers.getField<Any>(activity, "second")
        val detached = Intent(android.hardware.usb.UsbManager.ACTION_USB_DEVICE_DETACHED).putExtra(android.hardware.usb.UsbManager.EXTRA_DEVICE, device)
        val receiver = ReflectionHelpers.getField<android.content.BroadcastReceiver>(activity, "detachReceiver")
        val session = Any()
        ReflectionHelpers.setField(activity, "rig", PttRecordingRig(RigModel.IC705))
        ReflectionHelpers.setField(activity, "session", session)
        ReflectionHelpers.setField(second, "usb", device)
        ReflectionHelpers.setField(second, "linked", device.deviceName)
        receiver.onReceive(activity, detached)
        waitForWorker(activity)
        assertSame("the second radio was not connected", session, ReflectionHelpers.getField<Any?>(activity, "session"))
        assertNull(ReflectionHelpers.getField<Any?>(second, "usb"))
        ReflectionHelpers.setField(second, "linked", device.deviceName)
        ReflectionHelpers.setField(activity, "uplinkTransport", bluetooth())
        receiver.onReceive(activity, detached)
        waitForWorker(activity)
        assertNull("in use, it ends", ReflectionHelpers.getField<Any?>(activity, "session"))
    }

    private fun choose(activity: RigActivity, label: Int) {
        views(activity.window.decorView).filterIsInstance<android.widget.RadioButton>().first { it.text == activity.getString(label) }.isChecked = true
    }

    @Config(sdk = [34], qualifiers = "es")
    @Test fun bluetoothAsksForItsPermissionAndListsPairedDevicesOnly() {
        val app = RuntimeEnvironment.getApplication()
        val adapter = app.getSystemService(android.bluetooth.BluetoothManager::class.java).adapter
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            choose(activity, R.string.rig_link_bluetooth)
            button(activity.window.decorView, activity, R.string.rig_choose_device).performClick()
            assertEquals(listOf(android.Manifest.permission.BLUETOOTH_CONNECT), shadowOf(activity).lastRequestedPermission.requestedPermissions.toList())
            activity.onRequestPermissionsResult(76, arrayOf(android.Manifest.permission.BLUETOOTH_CONNECT), intArrayOf(-1))
            assertTrue(text(activity).contains(activity.getString(R.string.rotor_permission_denied)))
            shadowOf(app).grantPermissions(android.Manifest.permission.BLUETOOTH_CONNECT)
            shadowOf(adapter).setEnabled(false)
            button(activity.window.decorView, activity, R.string.rig_choose_device).performClick()
            assertTrue(text(activity).contains(activity.getString(R.string.rotor_err_ble_off)))
            shadowOf(adapter).setEnabled(true)
            button(activity.window.decorView, activity, R.string.rig_choose_device).performClick()
            assertTrue(text(activity).contains(activity.getString(R.string.rig_bt_no_paired)))
            val device = adapter.getRemoteDevice("00:11:22:33:44:55")
            shadowOf(device).setName("TH-D75 test")
            shadowOf(adapter).setBondedDevices(setOf(device))
            button(activity.window.decorView, activity, R.string.rig_choose_device).performClick()
            shadowOf(dialog()).clickOnItem(0)
            assertTrue(text(activity).contains(activity.getString(R.string.rig_device_selected, "TH-D75 test")))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun theDeviceOfTheUplinkRadioCannotBeTheMainOneToo() {
        val app = RuntimeEnvironment.getApplication()
        val adapter = app.getSystemService(android.bluetooth.BluetoothManager::class.java).adapter
        val device = adapter.getRemoteDevice("00:11:22:33:44:55")
        shadowOf(adapter).setEnabled(true)
        shadowOf(adapter).setBondedDevices(setOf(device))
        RigChoice(RigModel.IC705, 115200, 0xA4, true, device.address, "test", null)
            .save(app.getSharedPreferences(RigActivity.PREFERENCES, android.content.Context.MODE_PRIVATE))
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            ReflectionHelpers.setField(activity, "uplinkTransport", bluetooth())
            ReflectionHelpers.setField(ReflectionHelpers.getField<Any>(activity, "second"), "linked", device.address)
            button(activity.window.decorView, activity, R.string.rig_connect).performClick()
            assertTrue(text(activity), text(activity).contains(activity.getString(R.string.rig_same_radio)))
            assertNull(ReflectionHelpers.getField<Any?>(activity, "transport"))
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun theLinkIsRemembered() {
        val app = RuntimeEnvironment.getApplication()
        val preferences = app.getSharedPreferences(RigActivity.PREFERENCES, android.content.Context.MODE_PRIVATE)
        val choice = RigChoice(RigModel.IC705, 115200, 0xA5, true, "00:11:22:33:44:55", "IC-705 test", UsbIdentity(1, 2, "s", 1))
        choice.save(preferences)
        choice.copy(model = RigModel.FT818, wireless = false).save(preferences, "uplink_")
        assertEquals(choice, RigChoice.load(preferences))
        assertEquals(RigModel.FT818, RigChoice.load(preferences, "uplink_").model)
        val controller = Robolectric.buildActivity(RigActivity::class.java).setup()
        try {
            val activity = controller.get()
            assertTrue(views(activity.window.decorView).filterIsInstance<android.widget.RadioButton>()
                .first { it.text == activity.getString(R.string.rig_link_bluetooth) }.isChecked)
        } finally { controller.pause().stop().destroy() }
    }
}
