package org.bricohams.radiolink

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.charset.StandardCharsets
import javax.net.ssl.SSLSocketFactory

/** Newline-delimited JSON over TCP (optionally TLS with the platform trust store) to the station broker. */
internal class RemoteV2Socket private constructor(private val socket: Socket) : RemoteV2Line {
    private val input: InputStream = socket.getInputStream()
    private val output: OutputStream = socket.getOutputStream()
    private val pending = ByteArrayOutputStream()
    private val writeLock = Any()

    companion object {
        fun connect(host: String, port: Int, tls: Boolean, timeoutMs: Int = 10_000): RemoteV2Socket {
            require(host.isNotBlank() && port in 1..65535) { "endpoint" }
            val raw = Socket()
            try {
                raw.connect(InetSocketAddress(host.trim(), port), timeoutMs)
                val socket = if (tls) (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, host.trim(), port, true) else raw
                socket.soTimeout = timeoutMs
                return RemoteV2Socket(socket)
            } catch (error: IOException) {
                try { raw.close() } catch (_: IOException) { }
                throw error
            }
        }
    }

    override fun send(line: String) {
        val data = (line + "\n").toByteArray(StandardCharsets.UTF_8)
        if (data.size > RemoteV2Crypto.LINE_LIMIT) throw RemoteV2Exception("frame_too_large", false)
        synchronized(writeLock) { output.write(data); output.flush() }
    }

    override fun read(timeoutMs: Long): String? {
        socket.soTimeout = timeoutMs.toInt().coerceAtLeast(1)
        while (true) {
            val buffered = pending.toByteArray()
            val newline = buffered.indexOf('\n'.code.toByte())
            if (newline >= 0) {
                pending.reset()
                pending.write(buffered, newline + 1, buffered.size - newline - 1)
                return String(buffered, 0, newline, StandardCharsets.UTF_8)
            }
            if (buffered.size > RemoteV2Crypto.LINE_LIMIT) throw RemoteV2Exception("frame_too_large", false)
            val chunk = ByteArray(2048)
            val n = try { input.read(chunk) } catch (_: SocketTimeoutException) { throw RemoteV2Exception("timeout", false) }
            if (n < 0) return null
            pending.write(chunk, 0, n)
        }
    }

    override fun close() = socket.close()
}
