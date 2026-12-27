package org.bricohams.radio

import android.content.SharedPreferences

/**
 * Radio and link last used in the CAT screen, so ARDF reads the level of that same radio. [prefix] keeps the second (uplink) radio apart.
 */
internal data class RigChoice(
    val model: RigModel, val baud: Int, val address: Int,
    /** True for Bluetooth; [bluetooth] is then the paired device last connected, if any. */
    val wireless: Boolean, val bluetooth: String?, val bluetoothName: String?, val usb: UsbIdentity?
) {
    fun save(preferences: SharedPreferences, prefix: String = "") = preferences.edit().apply {
        putString(prefix + "model", model.name)
        putInt(prefix + "baud", baud)
        putString(prefix + "address", String.format(java.util.Locale.ROOT, "%02X", address))
        putBoolean(prefix + "wireless", wireless)
        bluetooth?.let { putString(prefix + "bt", it); putString(prefix + "bt_name", bluetoothName) }
        usb?.let {
            putInt(prefix + "usb_vid", it.vendorId); putInt(prefix + "usb_pid", it.productId)
            putString(prefix + "usb_serial", it.serial); putInt(prefix + "usb_port", it.port)
        }
    }.apply()

    companion object {
        const val DEFAULT_ADDRESS = 0xA4

        fun load(p: SharedPreferences, prefix: String = ""): RigChoice {
            val model = RigModel.values().firstOrNull { it.name == p.getString(prefix + "model", null) } ?: RigModel.FT817
            return RigChoice(model, p.getInt(prefix + "baud", model.defaultBaud),
                p.getString(prefix + "address", null)?.toIntOrNull(16)?.takeIf { it in 0x01..0xDF } ?: DEFAULT_ADDRESS,
                p.getBoolean(prefix + "wireless", false), p.getString(prefix + "bt", null), p.getString(prefix + "bt_name", null),
                if (p.contains(prefix + "usb_vid")) UsbIdentity(p.getInt(prefix + "usb_vid", 0), p.getInt(prefix + "usb_pid", 0),
                    p.getString(prefix + "usb_serial", null), p.getInt(prefix + "usb_port", 0)) else null)
        }
    }
}

/**
 * Opens a serial radio trying the port settings that are known to matter for its model; only a silent or unintelligible radio moves
 * on to the next one. Bluetooth has neither speed nor control lines, so there is a single try.
 */
internal fun <T> tryRigPorts(model: RigModel, baud: Int, wireless: Boolean, open: (baud: Int, dtr: Boolean) -> T): T {
    val tries = listOf(baud to false) + when {
        wireless -> emptyList()
        // Measured: the (tr)uSDX works at 115200; 38400 is only a fallback probe for older firmware.
        model == RigModel.TRUSDX -> listOf((if (baud == 115200) 38400 else 115200) to false)
        // Not needed by the QMX (answers with DTR low); harmless fallback for CDC radios that need DTR high.
        model == RigModel.QMX || model == RigModel.QDX || model == RigModel.THD75 -> listOf(baud to true)
        else -> emptyList()
    }
    for ((rate, dtr) in tries.dropLast(1)) {
        try {
            return open(rate, dtr)
        } catch (error: Exception) {
            if ((error as? LocalizedError)?.text?.id !in SILENT) throw error
        }
    }
    return tries.last().let { (rate, dtr) -> open(rate, dtr) }
}
private val SILENT = setOf(R.string.err_rig_timeout, R.string.err_rig_reply_invalid, R.string.err_rig_wrong_model)
