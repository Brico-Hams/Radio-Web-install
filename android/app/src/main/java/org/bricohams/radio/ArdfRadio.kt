package org.bricohams.radio

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import java.util.concurrent.Executors

/**
 * USB reads of the ARDF tab: the live S-meter of a CAT rig and the ARDF statistics of a Quansheng. Read-only: it never tunes,
 * keys or writes. Everything ends with [stop], which the screen calls when it leaves the tab or the foreground.
 */
class ArdfRadio(private val activity: Activity, private val say: (String) -> Unit) {
    private val manager by lazy { activity.getSystemService(Context.USB_SERVICE) as UsbManager }
    private val worker = Executors.newSingleThreadExecutor()
    /** Changes with every start and stop; work of an older number ends and its results are dropped. */
    @Volatile private var turn = 0
    var active = false
        private set
    private var receiver: BroadcastReceiver? = null

    fun stop() {
        turn++
        active = false
        receiver?.let { activity.unregisterReceiver(it) }
        receiver = null
    }
    fun close() { stop(); worker.shutdown() }

    private fun kind(device: UsbDevice) = RadioIdentifier.identify(device.vendorId, device.productId)
    private fun devices() = manager.deviceList.values.filter { SerialRadio.description(it) != null }

    fun levels(onLevel: (RigModel, Int) -> Unit, onEnd: () -> Unit) {
        val saved = activity.getSharedPreferences(RigActivity.PREFERENCES, Context.MODE_PRIVATE)
        val chosen = saved.getString("model", null)
        val ftx1 = devices().firstOrNull { kind(it) == RadioKind.FTX1 }
        // The IC-705 is not recognised by its USB ids: it is only asked when it is the radio chosen in the CAT screen.
        val icom = if (chosen == RigModel.IC705.name) devices().firstOrNull { kind(it) == RadioKind.UNKNOWN } else null
        val device = ftx1 ?: icom ?: run { say(activity.getString(R.string.ardf_level_no_radio)); return }
        val model = if (ftx1 != null) RigModel.FTX1 else RigModel.IC705
        val baud = if (chosen == model.name) saved.getInt("baud", model.defaultBaud) else model.defaultBaud
        val address = saved.getString("address", null)?.toIntOrNull(16)?.takeIf { it in 0x01..0xDF } ?: 0xA4
        run(device, onEnd) { token ->
            SerialRadio.open(manager, device, rigSerialSettings(model, baud, 0, SerialRadio.enhancedPort(device))).use { link ->
                val rig = openRig(model, link, address)
                rig.identify()
                pollLevels(rig::signalLevel, { token == turn }, { Thread.sleep(POLL_MS) }) { raw -> post(token) { onLevel(model, raw) } }
            }
        }
    }

    fun ardfStats(onStats: (ArdfDeviceStats?) -> Unit, onEnd: () -> Unit) {
        val device = devices().firstOrNull { kind(it) == RadioKind.QUANSHENG } ?: devices().firstOrNull {
            it.vendorId == RadioIdentifier.CH340_VID && it.productId == RadioIdentifier.CH340_PID
        } ?: run { say(activity.getString(R.string.ardf_device_no_radio)); return }
        run(device, onEnd) { token ->
            SerialRadio.open(manager, device, SerialRadio.quanshengSettings(device)).use { link ->
                val memory = QuanshengMemory(link)
                memory.identify()
                val stats = QuanshengReadOnly(memory).ardfStats()
                post(token) { onStats(stats) }
            }
        }
    }

    private fun post(token: Int, action: () -> Unit) = activity.runOnUiThread { if (token == turn) action() }

    private fun run(device: UsbDevice, onEnd: () -> Unit, work: (Int) -> Unit) {
        stop()
        val token = turn
        active = true
        val end = { active = false; onEnd() }
        withPermission(device, {
            worker.execute {
                try {
                    if (token == turn) work(token)
                    post(token, end)
                } catch (error: Exception) {
                    post(token) { end(); say(activity.getString(R.string.ardf_radio_error, activity.errorText(error))) }
                }
            }
        }) { end(); say(activity.getString(R.string.cat_permission_denied)) }
    }

    private fun withPermission(device: UsbDevice, granted: () -> Unit, denied: () -> Unit) {
        if (manager.hasPermission(device)) { granted(); return }
        val answer = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (receiver !== this) return
                activity.unregisterReceiver(this)
                receiver = null
                if (manager.hasPermission(device)) granted() else denied()
            }
        }
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(answer, IntentFilter(USB_PERMISSION), Context.RECEIVER_NOT_EXPORTED)
        else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            activity.registerReceiver(answer, IntentFilter(USB_PERMISSION))
        }
        receiver = answer
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        manager.requestPermission(device, PendingIntent.getBroadcast(activity, 16, Intent(USB_PERMISSION).setPackage(activity.packageName), flags))
        say(activity.getString(R.string.cat_waiting_permission))
    }

    private companion object {
        const val USB_PERMISSION = "org.bricohams.radio.ARDF_USB_PERMISSION"
        const val POLL_MS = 300L
    }
}
