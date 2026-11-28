package org.bricohams.radiolink

import android.content.Context
import org.bricohams.radio.BleRt950Transport
import java.io.IOException

/** Ferrite Link over the radio's BLE serial characteristic (ffe1). Hardware-only path: not exercised by unit tests. */
internal class FerriteBleTransport(context: Context, address: String) : FerriteTransport {
    private val ble = BleRt950Transport(context, address)

    /** Blocks while connecting. [session] receives every notification and is told when the link drops. */
    fun open(session: FerriteSession) {
        ble.kissListener = { session.onBytes(it) }
        ble.onLost = { session.onTransportClosed() }
        try {
            ble.connectLink()
        } catch (error: IOException) {
            close()
            throw error
        }
    }

    override fun send(wire: ByteArray) = ble.write(wire, 5000)

    override fun close() = ble.close()
}
