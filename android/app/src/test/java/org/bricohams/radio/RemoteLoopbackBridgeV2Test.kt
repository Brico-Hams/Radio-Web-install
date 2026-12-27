package org.bricohams.radio

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/** Real loopback sockets: a fake "station" stands where the relay pipe would be. */
class RemoteLoopbackBridgeV2Test {
    private val agent = RemoteAgentV2("agt_0123456789abcdef", "Shack", "192.168.1.20", 8443, "AA:BB", "cli_0123456789abcdef", null, "relay.example.org:443")
    private val station = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val opened = AtomicInteger(0)
    private val seen = CopyOnWriteArrayList<String>()
    private var bridge: RemoteLoopbackBridgeV2? = null

    init {
        Thread {
            while (true) {
                val socket = try { station.accept() } catch (error: Exception) { break }
                Thread {
                    try {
                        val input = socket.getInputStream()
                        val head = StringBuilder()
                        while (!head.endsWith("\r\n\r\n")) { val b = input.read(); if (b < 0) break; head.append(b.toChar()) }
                        seen.add(head.toString())
                        socket.getOutputStream().apply {
                            write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".toByteArray()); flush()
                        }
                    } catch (error: Exception) { } finally { try { socket.close() } catch (error: Exception) { } }
                }.apply { isDaemon = true }.start()
            }
        }.apply { isDaemon = true }.start()
    }

    private fun bridge(max: Int = RemoteLoopbackBridgeV2.MAX_CONNECTIONS): RemoteLoopbackBridgeV2 =
        RemoteLoopbackBridgeV2(agent, max) { opened.incrementAndGet(); Socket("127.0.0.1", station.localPort) }.start().also { bridge = it }

    @After fun tearDown() { bridge?.close(); station.close() }

    private fun tokenOf(b: RemoteLoopbackBridgeV2) = b.entryUrl.substringAfter("bridge=").substringBefore('#')

    private fun exchange(b: RemoteLoopbackBridgeV2, request: String): String =
        Socket("127.0.0.1", b.port).use { socket ->
            socket.soTimeout = 5000
            socket.getOutputStream().apply { write(request.toByteArray()); flush() }
            String(socket.getInputStream().readBytes(), Charsets.ISO_8859_1)
        }

    private fun get(b: RemoteLoopbackBridgeV2, extra: String = "", path: String = "/api/x") =
        exchange(b, "GET $path HTTP/1.1\r\nHost: 127.0.0.1:${b.port}\r\nOrigin: http://127.0.0.1:${b.port}\r\n$extra\r\n")

    @Test fun refusesWithoutTokenAndNeverContactsRelay() {
        val b = bridge()
        assertTrue(get(b).startsWith("HTTP/1.1 403"))
        assertTrue(get(b, "Cookie: ${RemoteLoopbackBridgeV2.COOKIE}=wrong\r\n").startsWith("HTTP/1.1 403"))
        assertTrue(get(b, path = "/?bridge=wrong").startsWith("HTTP/1.1 403"))
        assertEquals(0, opened.get())
    }

    @Test fun firstRequestWithTokenGets302AndCookie() {
        val b = bridge()
        val reply = exchange(b, "GET /app?a=1&bridge=${tokenOf(b)}&b=2 HTTP/1.1\r\nHost: 127.0.0.1:${b.port}\r\n\r\n")
        assertTrue(reply.startsWith("HTTP/1.1 302"))
        assertTrue(reply.contains("Location: /app?a=1&b=2\r\n"))
        assertTrue(reply.contains("Set-Cookie: ${RemoteLoopbackBridgeV2.COOKIE}=${tokenOf(b)}; HttpOnly; SameSite=Strict; Path=/"))
        assertEquals(0, opened.get())
    }

    @Test fun cookieRequestIsForwardedWithoutCookieAndWithLanHostAndOrigin() {
        val b = bridge()
        val reply = get(b, "Cookie: other=1; ${RemoteLoopbackBridgeV2.COOKIE}=${tokenOf(b)}\r\nConnection: keep-alive\r\n")
        assertTrue(reply.startsWith("HTTP/1.1 200") && reply.endsWith("ok"))
        val head = seen.single()
        assertFalse(head.contains(tokenOf(b)))
        assertFalse(head.contains(RemoteLoopbackBridgeV2.COOKIE))
        assertTrue(head.contains("Cookie: other=1\r\n"))
        assertTrue(head.contains("Host: 192.168.1.20:8443\r\n"))
        assertTrue(head.contains("Origin: https://192.168.1.20:8443\r\n"))
        assertFalse(head.contains("127.0.0.1"))
        assertTrue(head.contains("Connection: close\r\n"))
    }

    @Test fun webSocketUpgradeKeepsUpgradeHeaders() {
        val b = bridge()
        get(b, "Cookie: ${RemoteLoopbackBridgeV2.COOKIE}=${tokenOf(b)}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n")
        val head = seen.single()
        assertTrue(head.contains("Connection: Upgrade\r\n") && head.contains("Upgrade: websocket\r\n"))
        assertFalse(head.contains("Connection: close"))
    }

    @Test fun oversizedHeadIsRefusedWithoutRelay() {
        val b = bridge()
        val reply = get(b, "X-Pad: ${"a".repeat(RemoteLoopbackBridgeV2.MAX_HEAD)}\r\n")
        assertTrue(reply.startsWith("HTTP/1.1 400"))
        assertEquals(0, opened.get())
    }

    @Test fun connectionCapRefusesTheExtraOne() {
        val b = bridge(max = 2)
        val idle = List(2) { Socket("127.0.0.1", b.port) }
        try {
            Thread.sleep(300)
            assertTrue(exchange(b, "").startsWith("HTTP/1.1 503"))
        } finally { idle.forEach { it.close() } }
    }

    @Test fun closedBridgeRefusesTheConnection() {
        val b = bridge()
        val port = b.port
        b.close()
        try { Socket("127.0.0.1", port).close(); throw AssertionError("port still open") } catch (error: java.net.ConnectException) { assertNotNull(error) }
    }

    @Test fun samePortComesBackSoThePageKeepsItsStorage() {
        val first = bridge()
        val (port, token) = first.port to tokenOf(first)
        get(first)
        first.close()
        val again = RemoteLoopbackBridgeV2(agent, preferredPort = port) { throw AssertionError("no relay") }.start().also { bridge = it }
        assertEquals(port, again.port)
        assertEquals("http://127.0.0.1:$port", again.origin)
        assertTrue(get(again, "Cookie: ${RemoteLoopbackBridgeV2.COOKIE}=$token\r\n").startsWith("HTTP/1.1 403"))
    }

    @Test fun aClosedBridgeHasAlreadyFreedItsPort() {
        repeat(500) {
            val first = bridge()
            Socket("127.0.0.1", first.port).close()
            first.close()
            ServerSocket(first.port, 50, InetAddress.getByName("127.0.0.1")).close()
        }
    }

    @Test fun busyPortFallsBackToAFreeOne() {
        ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")).use { other ->
            val b = RemoteLoopbackBridgeV2(agent, preferredPort = other.localPort) { throw AssertionError("no relay") }.start().also { bridge = it }
            assertFalse(b.port == other.localPort)
            assertTrue(get(b).startsWith("HTTP/1.1 403"))
        }
    }

    @Test fun originMatchIsExact() {
        assertTrue(RemoteLoopbackBridgeV2.sameOrigin("http://127.0.0.1:5000", "http://127.0.0.1:5000/#v=2"))
        assertFalse(RemoteLoopbackBridgeV2.sameOrigin("http://127.0.0.1:5000", "http://127.0.0.1:50001/"))
        assertFalse(RemoteLoopbackBridgeV2.sameOrigin("http://127.0.0.1:5000", "http://127.0.0.1:5000@evil.example/"))
    }
}
