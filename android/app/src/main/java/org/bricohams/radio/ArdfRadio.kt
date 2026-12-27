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
 * Radio reads of the ARDF tab: the live S-meter of a CAT rig (USB or Bluetooth) and the ARDF statistics of a Quansheng. Read-only: it never tunes,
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
    @Volatile private var dial: BluetoothDial? = null

    fun stop() {
        turn++
        active = false
        dial?.cancel()
        dial = null
        receiver?.let { activity.unregisterReceiver(it) }
        receiver = null
    }
    fun close() { stop(); worker.shutdown() }

    private fun kind(device: UsbDevice) = RadioIdentifier.identify(device.vendorId, device.productId)
    private fun devices() = manager.deviceList.values.filter { SerialRadio.description(it) != null }

    /**
     * The radio last connected in the CAT screen when it has a readable S-meter and its device is there; otherwise an FTX-1 found by its
     * USB ids, the only rig that can be told apart that way. An FTX-1 on the cable also goes before a remembered Bluetooth radio, which
     * may not be there.
     */
    fun levels(onLevel: (RigModel, Int) -> Unit, onEnd: () -> Unit) {
        val preferences = activity.getSharedPreferences(RigActivity.PREFERENCES, Context.MODE_PRIVATE)
        val choice = RigChoice.load(preferences).takeIf { preferences.contains("model") && it.model.hasSMeter }
        if (choice?.wireless == true && choice.bluetooth != null && devices().none { kind(it) == RadioKind.FTX1 }) {
            val dialing = try {
                BluetoothDial(BluetoothRadio.adapter(activity).getRemoteDevice(choice.bluetooth))
            } catch (error: IllegalStateException) { say(activity.errorText(error)); return }
            run({ granted, _ -> dial = dialing; granted() }, onEnd) { token ->
                dialing.open { }.use { link -> poll(openRig(choice.model, link, choice.address).apply { identify() }, token, onLevel) }
            }
            return
        }
        val entries = devices().sortedBy { it.deviceName }.flatMap { device -> (0 until SerialRadio.portCount(device).coerceAtLeast(1)).map { device to it } }
        val stored = choice?.usb?.takeUnless { choice.wireless }?.let { usb -> UsbIdentity.find(usb, entries.map { (device, port) -> UsbIdentity.of(device, port) }) }
        val chosen = stored?.let { id -> entries.first { (device, port) -> UsbIdentity.of(device, port) == id } }
            // Connected before the CAT screen kept the device.
            ?: if (choice?.model == RigModel.IC705 && choice.usb == null && !choice.wireless) entries.firstOrNull { kind(it.first) == RadioKind.UNKNOWN } else null
        val (device, port) = chosen ?: entries.firstOrNull { kind(it.first) == RadioKind.FTX1 }
            ?: run { say(activity.getString(R.string.ardf_level_no_radio)); return }
        val model = if (chosen != null && choice != null) choice.model else RigModel.FTX1
        val baud = choice?.takeIf { it.model == model }?.baud ?: model.defaultBaud
        run({ granted, denied -> withPermission(device, granted, denied) }, onEnd) { token ->
            val (rig, open) = tryRigPorts(model, baud, false) { rate, dtr ->
                val link = SerialRadio.open(manager, device, rigSerialSettings(model, rate, port, SerialRadio.enhancedPort(device), dtr))
                try {
                    openRig(model, link, choice?.address ?: RigChoice.DEFAULT_ADDRESS).apply { identify() } to link
                } catch (error: Exception) { link.close(); throw error }
            }
            open.use { poll(rig, token, onLevel) }
        }
    }

    private fun poll(rig: Rig, token: Int, onLevel: (RigModel, Int) -> Unit) =
        pollLevels(rig::signalLevel, { token == turn }, { Thread.sleep(POLL_MS) }) { raw -> post(token) { onLevel(rig.model, raw) } }

    fun ardfStats(onStats: (ArdfDeviceStats?) -> Unit, onEnd: () -> Unit) {
        val device = devices().firstOrNull { kind(it) == RadioKind.QUANSHENG } ?: devices().firstOrNull {
            it.vendorId == RadioIdentifier.CH340_VID && it.productId == RadioIdentifier.CH340_PID
        } ?: run { say(activity.getString(R.string.ardf_device_no_radio)); return }
        run({ granted, denied -> withPermission(device, granted, denied) }, onEnd) { token ->
            SerialRadio.open(manager, device, SerialRadio.quanshengSettings(device)).use { link ->
                val memory = QuanshengMemory(link)
                memory.identify()
                val stats = QuanshengReadOnly(memory).ardfStats()
                post(token) { onStats(stats) }
            }
        }
    }

    private fun post(token: Int, action: () -> Unit) = activity.runOnUiThread { if (token == turn) action() }

    private fun run(permission: (() -> Unit, () -> Unit) -> Unit, onEnd: () -> Unit, work: (Int) -> Unit) {
        stop()
        val token = turn
        active = true
        val end = { active = false; onEnd() }
        permission({
            worker.execute {
                try {
                    if (token == turn) work(token)
                    post(token, end)
                } catch (error: Exception) {
                    post(token) { end(); say(activity.getString(R.string.ardf_radio_error, activity.errorText(error))) }
                }
            }
        }, { end(); say(activity.getString(R.string.cat_permission_denied)) })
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
