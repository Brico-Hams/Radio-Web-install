package org.bricohams.radio

import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.net.BindException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Opens a relay pipe to a station with its pinned TLS already done (see [PinnedRelayHttpsV2.open]). */
fun interface RemotePipeOpenerV2 {
    fun open(agent: RemoteAgentV2): Socket
}

/**
 * Lets the v2 web console reach a station that is only reachable through the relay. A ServerSocket on 127.0.0.1 hands
 * each accepted connection to a relay pipe with pinned TLS inside; bytes then pass both ways, so HTTP and WebSocket
 * upgrades are untouched. Other apps can reach loopback too, so nothing is forwarded (and the relay is not contacted)
 * unless the request head carries this console's random token: the WebView loads `/?bridge=<token>` once, gets a 302 and
 * an HttpOnly cookie with the token, and every later request has to bring that cookie back. The cookie is never
 * forwarded, and Host/Origin are rewritten to the station's LAN origin so the station sees what it sees on the LAN.
 * One request per connection (Connection: close), except WebSocket upgrades, so each request head is checked.
 */
class RemoteLoopbackBridgeV2(
    private val agent: RemoteAgentV2,
    private val maxConnections: Int = MAX_CONNECTIONS,
    random: SecureRandom = SecureRandom(),
    /** Port of the last time, so the page keeps its origin and with it its localStorage; 0 or a busy one gives any free port. */
    preferredPort: Int = 0,
    private val opener: RemotePipeOpenerV2
) : Closeable {
    companion object {
        const val MAX_CONNECTIONS = 16
        const val MAX_HEAD = 16 * 1024
        const val COOKIE = "radicodex_bridge"
        private const val PARAM = "bridge"
        private const val HEAD_TIMEOUT_MS = 10_000
        private const val CLOSE_WAIT_MS = 500L

        /** True only for exactly this bridge origin ("http://127.0.0.1:<port>"), with nothing but an optional path/query/fragment in [url]. */
        fun sameOrigin(origin: String, url: String?): Boolean {
            if (url == null || !url.startsWith(origin)) return false
            val rest = url.substring(origin.length)
            return rest.isEmpty() || rest[0] in "/?#"
        }
    }

    private val token: String = ByteArray(32).also { random.nextBytes(it) }.let { RemoteAuthV2.encode(it) }
    private val tokenBytes = token.toByteArray(Charsets.US_ASCII)
    private val server = InetAddress.getByName("127.0.0.1").let { loopback ->
        try { ServerSocket(preferredPort, 50, loopback) } catch (error: BindException) { ServerSocket(0, 50, loopback) }
    }
    private val active = AtomicInteger(0)
    private val sockets = ConcurrentHashMap.newKeySet<Socket>()
    @Volatile private var closed = false
    private var accepting: Thread? = null

    val port: Int get() = server.localPort
    val origin: String get() = "http://127.0.0.1:$port"

    /** The one URL the WebView loads; the fragment is the console's own (#v=2). */
    val entryUrl: String get() = "$origin/?$PARAM=$token#v=2"

    /** The station's origin as the LAN browser would send it. */
    private val lanAuthority: String = if (agent.port == 443) agent.host else "${agent.host}:${agent.port}"

    override fun toString() = "RemoteLoopbackBridgeV2(port=$port)"

    fun start(): RemoteLoopbackBridgeV2 {
        accepting = Thread({ acceptLoop() }, "radicodex-bridge").apply { isDaemon = true; start() }
        return this
    }

    override fun close() {
        closed = true
        try { server.close() } catch (error: IOException) { }
        // Linux frees the port when the thread inside accept() has left it; the next bridge wants that same port.
        accepting?.join(CLOSE_WAIT_MS)
        sockets.forEach { quiet(it) }
        sockets.clear()
    }

    private fun quiet(socket: Socket?) { try { socket?.close() } catch (error: IOException) { } }

    private fun acceptLoop() {
        while (!closed) {
            val socket = try { server.accept() } catch (error: IOException) { return }
            if (active.incrementAndGet() > maxConnections) {
                active.decrementAndGet()
                refuse(socket, 503)
                continue
            }
            sockets.add(socket)
            Thread({
                try { serve(socket) } catch (error: Exception) { } finally {
                    sockets.remove(socket); quiet(socket); active.decrementAndGet()
                }
            }, "radicodex-bridge-conn").apply { isDaemon = true }.start()
        }
    }

    private fun refuse(socket: Socket, status: Int) {
        try {
            socket.getOutputStream().apply {
                write("HTTP/1.1 $status ${if (status == 403) "Forbidden" else if (status == 503) "Service Unavailable" else if (status == 400) "Bad Request" else "Bad Gateway"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n".toByteArray(Charsets.US_ASCII))
                flush()
            }
        } catch (error: IOException) { } finally { quiet(socket) }
    }

    /** Reads up to the blank line; the bytes read past it (start of a body) come back in [rest]. Null if too long or closed early. */
    private class Head(val text: String, val rest: ByteArray)

    private fun readHead(input: InputStream): Head? {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) return null
            out.write(buffer, 0, count)
            val bytes = out.toByteArray()
            val end = indexOfBlankLine(bytes)
            if (end >= 0) {
                if (end + 4 > MAX_HEAD) return null
                return Head(String(bytes, 0, end, Charsets.ISO_8859_1), bytes.copyOfRange(end + 4, bytes.size))
            }
            if (bytes.size > MAX_HEAD) return null
        }
    }

    private fun indexOfBlankLine(bytes: ByteArray): Int {
        for (i in 0..bytes.size - 4) {
            if (bytes[i] == '\r'.code.toByte() && bytes[i + 1] == '\n'.code.toByte() && bytes[i + 2] == '\r'.code.toByte() && bytes[i + 3] == '\n'.code.toByte()) return i
        }
        return -1
    }

    private fun tokenOk(value: String?): Boolean =
        value != null && MessageDigest.isEqual(value.toByteArray(Charsets.US_ASCII), tokenBytes)

    private fun serve(client: Socket) {
        client.soTimeout = HEAD_TIMEOUT_MS
        val head = readHead(client.getInputStream()) ?: return refuse(client, 400)
        val lines = head.text.split("\r\n")
        val request = Regex("^([A-Z]{3,10}) (\\S{1,8000}) HTTP/1\\.1$").matchEntire(lines[0]) ?: return refuse(client, 400)
        val headers = lines.drop(1).map {
            val colon = it.indexOf(':')
            if (colon <= 0 || it[0] == ' ' || it[0] == '\t') return refuse(client, 400)
            it.substring(0, colon).trim() to it.substring(colon + 1).trim()
        }
        val method = request.groupValues[1]
        val target = request.groupValues[2]

        val cookies = headers.filter { it.first.equals("Cookie", ignoreCase = true) }.flatMap { it.second.split(';') }.map { it.trim() }
        val tokenCookie = cookies.firstOrNull { it.startsWith("$COOKIE=") }?.substring(COOKIE.length + 1)
        if (!tokenOk(tokenCookie)) {
            // No cookie yet: the one accepted entry is GET with the token in the query; answered locally with a 302.
            val query = target.substringAfter('?', "")
            val queryToken = query.split('&').firstOrNull { it.startsWith("$PARAM=") }?.substring(PARAM.length + 1)
            if (method == "GET" && target.startsWith("/") && tokenOk(queryToken)) return redirect(client, target)
            return refuse(client, 403)
        }

        val forwarded = StringBuilder("$method $target HTTP/1.1\r\n")
        val upgrade = headers.any { it.first.equals("Upgrade", ignoreCase = true) } &&
            headers.any { it.first.equals("Connection", ignoreCase = true) && it.second.lowercase(Locale.ROOT).contains("upgrade") }
        for ((name, value) in headers) {
            when (name.lowercase(Locale.ROOT)) {
                "host", "origin", "cookie", "keep-alive" -> Unit
                "connection" -> if (upgrade) forwarded.append("$name: $value\r\n")
                else -> forwarded.append("$name: $value\r\n")
            }
        }
        val rest = cookies.filter { it.isNotEmpty() && !it.startsWith("$COOKIE=") }
        forwarded.append("Host: $lanAuthority\r\n")
        if (headers.any { it.first.equals("Origin", ignoreCase = true) }) forwarded.append("Origin: https://$lanAuthority\r\n")
        if (rest.isNotEmpty()) forwarded.append("Cookie: ${rest.joinToString("; ")}\r\n")
        if (!upgrade) forwarded.append("Connection: close\r\n")
        forwarded.append("\r\n")

        val pipe = try { opener.open(agent) } catch (error: Exception) { return refuse(client, 502) }
        sockets.add(pipe)
        try {
            client.soTimeout = 0
            val out = pipe.getOutputStream()
            out.write(forwarded.toString().toByteArray(Charsets.ISO_8859_1))
            if (head.rest.isNotEmpty()) out.write(head.rest)
            out.flush()
            val up = Thread({
                try { copy(client.getInputStream(), out) } catch (error: IOException) { } finally { quiet(pipe); quiet(client) }
            }, "radicodex-bridge-up").apply { isDaemon = true }
            up.start()
            try { copy(pipe.getInputStream(), client.getOutputStream()) } catch (error: IOException) { }
        } finally {
            quiet(pipe); sockets.remove(pipe); quiet(client)
        }
    }

    private fun copy(from: InputStream, to: java.io.OutputStream) {
        val buffer = ByteArray(16 * 1024)
        while (true) {
            val count = try { from.read(buffer) } catch (error: SocketException) { return }
            if (count < 0) return
            to.write(buffer, 0, count)
            to.flush()
        }
    }

    /** Same path, without the bridge parameter; the cookie carries the token from now on. */
    private fun redirect(client: Socket, target: String) {
        val path = target.substringBefore('?')
        val query = target.substringAfter('?', "").split('&').filter { it.isNotEmpty() && !it.startsWith("$PARAM=") }.joinToString("&")
        val location = if (query.isEmpty()) path else "$path?$query"
        try {
            client.getOutputStream().apply {
                write(("HTTP/1.1 302 Found\r\nLocation: $location\r\nSet-Cookie: $COOKIE=$token; HttpOnly; SameSite=Strict; Path=/\r\n" +
                    "Cache-Control: no-store\r\nConnection: close\r\nContent-Length: 0\r\n\r\n").toByteArray(Charsets.US_ASCII))
                flush()
            }
        } finally { quiet(client) }
    }
}
