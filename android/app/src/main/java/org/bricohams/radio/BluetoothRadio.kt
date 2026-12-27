package org.bricohams.radio

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * CAT over a classic Bluetooth serial link (SPP). The socket streams have no timeouts, so a thread reads into a queue and another
 * one writes. [onLost] is called once, from any thread, when the link drops by itself: it is the Bluetooth equivalent of
 * unplugging the cable. Closing it on purpose does not call it.
 */
class BluetoothRadio internal constructor(
    private val input: InputStream, private val output: OutputStream, private val closeLink: () -> Unit, private val onLost: () -> Unit
) : RadioBytes {
    private val queue = LinkedBlockingQueue<ByteArray>()
    private val buffer = RadioReadBuffer(R.string.err_bt_timeout)
    private val writer = Executors.newSingleThreadExecutor()
    private var state = State.OPEN
    private enum class State { OPEN, LOST, CLOSED }
    override val latencyMs = 150

    init {
        Thread({
            val chunk = ByteArray(1024)
            try {
                while (true) {
                    val count = input.read(chunk)
                    if (count < 0) break
                    if (count > 0) queue.add(chunk.copyOf(count))
                }
            } catch (_: IOException) {
                // Same as the end of the stream.
            }
            lose()
        }, "bt-cat-read").apply { isDaemon = true }.start()
    }

    private fun end(next: State): Boolean = synchronized(queue) {
        if (state != State.OPEN) return false
        state = next
        true
    }
    private fun lose() {
        if (!end(State.LOST)) return
        release()
        onLost()
    }
    private fun release() {
        queue.add(ByteArray(0)) // wakes a waiting read
        writer.shutdown()
        try { closeLink() } catch (_: IOException) { }
    }
    private fun requireOpen() {
        val now = synchronized(queue) { state }
        checkUi(now != State.CLOSED) { UiText(R.string.err_bt_closed) }
        if (now == State.LOST) throw LocalizedIOException(UiText(R.string.err_bt_lost))
    }

    @Synchronized override fun write(bytes: ByteArray, timeoutMs: Int) {
        requireOpen()
        require(timeoutMs > 0)
        try {
            writer.submit { output.write(bytes); output.flush() }.get(timeoutMs.toLong() + latencyMs, TimeUnit.MILLISECONDS)
        } catch (error: Exception) {
            if (error !is TimeoutException && error !is ExecutionException && error !is java.util.concurrent.RejectedExecutionException) throw error
            // Part of the command may be on its way: the link cannot be trusted any more.
            lose()
            throw LocalizedIOException(UiText(R.string.err_bt_lost), error)
        }
    }
    @Synchronized override fun read(length: Int, timeoutMs: Int): ByteArray {
        requireOpen()
        return buffer.read(length, timeoutMs) { left ->
            val chunk = queue.poll(left.toLong(), TimeUnit.MILLISECONDS)
            requireOpen()
            chunk ?: throw LocalizedIOException(UiText(R.string.err_bt_timeout))
        }
    }
    @Synchronized override fun discardPending() {
        buffer.clear()
        queue.clear()
    }
    /** Not synchronized on purpose: it has to break a read or write in progress. */
    override fun close() { if (end(State.CLOSED)) release() }

    companion object {
        /** Serial Port Profile. */
        val SPP: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

        fun allowed(context: Context) = Build.VERSION.SDK_INT < 31 ||
            context.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        fun adapter(context: Context): BluetoothAdapter {
            val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
            checkUi(adapter?.isEnabled == true) { UiText(R.string.rotor_err_ble_off) }
            return requireNotNull(adapter)
        }
        /** Paired devices only; the app never scans here. Needs [allowed]. */
        @SuppressLint("MissingPermission")
        fun paired(context: Context): List<BluetoothDevice> =
            adapter(context).bondedDevices.orEmpty().filter { it.type != BluetoothDevice.DEVICE_TYPE_LE }.sortedBy { label(it) }
        @SuppressLint("MissingPermission")
        fun label(device: BluetoothDevice): String = device.name ?: device.address
    }
}

/** One connection attempt. [open] blocks for several seconds when the radio is off; [cancel], from any thread, ends it at once. */
class BluetoothDial(private val device: BluetoothDevice) {
    private var socket: BluetoothSocket? = null
    private var cancelled = false

    @SuppressLint("MissingPermission")
    fun open(onLost: () -> Unit): BluetoothRadio {
        val link = synchronized(this) {
            if (cancelled) throw LocalizedIOException(UiText(R.string.err_bt_cancelled))
            device.createRfcommSocketToServiceRecord(BluetoothRadio.SPP).also { socket = it }
        }
        try {
            link.connect()
            return BluetoothRadio(link.inputStream, link.outputStream, link::close, onLost)
        } catch (error: IOException) {
            val text = synchronized(this) { if (cancelled) R.string.err_bt_cancelled else R.string.err_bt_connect }
            try { link.close() } catch (cleanup: IOException) { error.addSuppressed(cleanup) }
            throw LocalizedIOException(UiText(text), error)
        }
    }
    fun cancel() {
        val link = synchronized(this) { cancelled = true; socket }
        try { link?.close() } catch (_: IOException) { }
    }
}
