package org.bricohams.radio

import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.URI
import java.net.URISyntaxException
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.Base64
import java.util.Locale
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * Multi-operator v2 stations. The phone keeps one P-256 key per agent, made in the Android Keystore, and opens short
 * sessions signed with it. What a client may do (listen, transmit) is decided by the agent's grants, never by the phone.
 */

/** What the agent still needs to approve an enrolment. None of it is secret; the invitation code is never stored. */
data class RemoteEnrolmentV2(val inviteId: String, val clientNonce: String, val serverNonce: String, val number: String)

/** A station enrolled with a v2 agent. [clientId] is null while the owner has not approved it on the agent. */
data class RemoteAgentV2(
    val agentId: String,
    val name: String,
    val host: String,
    val port: Int,
    val spki: String,
    val clientId: String? = null,
    val enrolment: RemoteEnrolmentV2? = null,
    /** "host:port" of our relay, used only as a relay after the LAN host cannot be reached; never as a station address. */
    val relay: String? = null
) : RemoteTarget {
    val active: Boolean get() = clientId != null
    val hostPort: String get() = "$host:$port"

    /** A new station is named after its host; only a name given by the user is shown next to the address. */
    val title: String get() = if (name == host) hostPort else "$name ($hostPort)"

    /** An empty name goes back to the address. */
    fun renamed(text: String) = copy(name = text.trim().take(40).trim().ifEmpty { host })

    fun moved(host: String, port: Int) = copy(name = if (name == this.host) host else name, host = host, port = port)

    /** The session never goes in the URL: Android hands it to the page with window.radicodexSession(). */
    override val consoleUrl: String get() = "https://$host:$port/#v=2"

    override fun toString() = "RemoteAgentV2(agentId=$agentId, host=$host, port=$port, spki=$spki, active=$active)"
}

/** A parsed v2 invitation link. The code only lives in memory, in this object, for the time of the enrolment. */
class RemoteLinkV2 private constructor(
    val host: String,
    val port: Int,
    val spki: String,
    val agentId: String,
    val inviteId: String,
    val relay: String?,
    private val code: String
) {
    /** The 16 bytes of the invitation code: the HMAC key of the enrolment proofs. */
    internal fun codeKey(): ByteArray = RemoteAuthV2.decode(code) ?: throw IllegalStateException("code")

    override fun toString() = "RemoteLinkV2(host=$host, port=$port, agentId=$agentId, code=***)"

    companion object {
        private const val PREFIX = "radicodex-remote://pair?"
        private val PATTERNS = mapOf(
            "v" to Regex("^2$"),
            "host" to Regex("^[A-Za-z0-9.-]{1,253}$"),
            "port" to Regex("^[1-9][0-9]{0,4}$"),
            "spki" to RemoteAuthV2.SPKI,
            "agent" to RemoteAuthV2.AGENT_ID,
            "invite" to RemoteAuthV2.INVITE_ID,
            "code" to Regex("^[A-Za-z0-9_-]{22}$"),
            "relay" to Regex("^[A-Za-z0-9.:-]{1,260}$")
        )

        /** Same rules as the desktop client: exact fields, private IPv4 or .local only, no VPN name; an optional relay in the fragment. */
        fun parse(text: String): RemoteLinkV2? {
            val input = text.trim()
            if (input.length > 1024 || !input.startsWith(PREFIX)) return null
            val rest = input.substring(PREFIX.length)
            val hash = rest.indexOf('#')
            if (hash < 0 || rest.indexOf('#', hash + 1) >= 0) return null
            val query = pairs(rest.substring(0, hash), listOf("v", "host", "port")) ?: return null
            val secret = pairs(rest.substring(hash + 1), listOf("spki", "agent", "invite", "code"), listOf("relay")) ?: return null
            val relay = secret["relay"]?.let { RemoteAuthV2.parseRelay(it) ?: return null }
            val host = query.getValue("host").lowercase(Locale.ROOT)
            val port = query.getValue("port").toIntOrNull() ?: return null
            if (!RemoteAuthV2.validHost(host) || !RemoteAuthV2.validPort(port)) return null
            if (RemoteAuthV2.decode(secret.getValue("code"))?.size != 16) return null
            return RemoteLinkV2(host, port, secret.getValue("spki"), secret.getValue("agent"), secret.getValue("invite"), relay,
                secret.getValue("code"))
        }

        private fun pairs(text: String, keys: List<String>, optional: List<String> = emptyList()): Map<String, String>? {
            val result = LinkedHashMap<String, String>()
            for (part in text.split('&')) {
                val at = part.indexOf('=')
                if (at <= 0) return null
                val key = part.substring(0, at)
                if ((key !in keys && key !in optional) || result.containsKey(key)) return null
                val value = part.substring(at + 1)
                if (PATTERNS.getValue(key).matches(value).not()) return null
                result[key] = value
            }
            return result.takeIf { keys.all { key -> result.containsKey(key) } }
        }
    }
}

/** The v2 messages, proofs and pins. tests/fixtures/remote-auth-v2.json has the shared examples. */
object RemoteAuthV2 {
    val AGENT_ID = Regex("^agt_[0-9a-f]{16}$")
    val INVITE_ID = Regex("^inv_[0-9a-f]{16}$")
    val CLIENT_ID = Regex("^[A-Za-z0-9_-]{1,64}$")

    // The agent accepts device names of 1 to 40 characters (code points); a longer one is cut, never refused.
    const val LABEL_MAX = 40

    fun fitLabel(text: String): String {
        val trimmed = text.trim()
        val count = trimmed.codePointCount(0, trimmed.length)
        return if (count <= LABEL_MAX) trimmed else trimmed.substring(0, trimmed.offsetByCodePoints(0, LABEL_MAX)).trim()
    }
    val SPKI = Regex("^([0-9A-F]{2}:){31}[0-9A-F]{2}$")
    private val FIELD = Regex("^[!-~]+$")
    private val BASE64URL = Regex("^[A-Za-z0-9_-]*$")
    private val LOCAL_NAME = Regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+local$")
    const val PUBLIC_KEY_BYTES = 91

    fun encode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    /** Canonical base64url without padding only; anything else is null. */
    fun decode(text: String): ByteArray? {
        if (!BASE64URL.matches(text)) return null
        val bytes = try { Base64.getUrlDecoder().decode(text) } catch (error: IllegalArgumentException) { return null }
        return bytes.takeIf { encode(it) == text }
    }

    private fun join(vararg fields: String): String {
        require(fields.all { FIELD.matches(it) }) { "field" }
        return fields.joinToString("\n")
    }

    fun enrollMessage(agentId: String, spki: String, inviteId: String, publicKey: String, clientNonce: String) =
        join("radicodex-enroll-v2", agentId, spki, inviteId, publicKey, clientNonce)

    fun statusMessage(inviteId: String, agentId: String, spki: String, clientNonce: String, serverNonce: String) =
        join("radicodex-enroll-status-v2", inviteId, agentId, spki, clientNonce, serverNonce)

    fun sessionMessage(challenge: String, clientId: String, agentId: String, spki: String) =
        join("radicodex-session-v2", challenge, clientId, agentId, spki)

    private fun hmac(key: ByteArray, text: String): ByteArray = Mac.getInstance("HmacSHA256").run {
        init(SecretKeySpec(key, "HmacSHA256"))
        doFinal(text.toByteArray(Charsets.UTF_8))
    }

    private fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

    fun proof(key: ByteArray, message: String): String = encode(hmac(key, "client\n$message"))

    /** Constant-time check that the agent knows the invitation code. Only then is the number shown. */
    fun serverProofValid(key: ByteArray, message: String, serverNonce: String, serverProof: String): Boolean {
        val expected = encode(hmac(key, "server\n$message\n$serverNonce")).toByteArray(Charsets.US_ASCII)
        return MessageDigest.isEqual(expected, serverProof.toByteArray(Charsets.US_ASCII))
    }

    /** Six digits, as text, that the owner compares on the agent's screen. */
    fun compareNumber(message: String, serverNonce: String): String {
        val digest = sha256("number\n$message\n$serverNonce".toByteArray(Charsets.UTF_8))
        val value = ((digest[0].toLong() and 0xff) shl 24) or ((digest[1].toLong() and 0xff) shl 16) or
            ((digest[2].toLong() and 0xff) shl 8) or (digest[3].toLong() and 0xff)
        return (value % 1_000_000).toString().padStart(6, '0')
    }

    /** Pin of the agent key: SHA-256 of the SPKI DER. A renewed certificate with the same key keeps it. */
    fun spkiPin(cert: X509Certificate): String = pinOf(cert.publicKey.encoded)

    fun pinOf(spkiDer: ByteArray): String = sha256(spkiDer).joinToString(":") { String.format(Locale.ROOT, "%02X", it) }

    /** RFC 1918 IPv4 or a .local name. No CGNAT/Tailscale, no public address, no relay. */
    fun validHost(host: String): Boolean {
        if (host.length > 253) return false
        if (host.all { it == '.' || it in '0'..'9' }) {
            val parts = host.split('.')
            if (parts.size != 4) return false
            val octets = parts.map { part ->
                if (part.isEmpty() || part.length > 3 || (part.length > 1 && part[0] == '0')) return false
                part.toInt().takeIf { it <= 255 } ?: return false
            }
            val (a, b) = octets
            return a == 10 || (a == 172 && b in 16..31) || (a == 192 && b == 168)
        }
        return LOCAL_NAME.matches(host.lowercase(Locale.ROOT))
    }

    /** rigctld ports are never a station address. */
    fun validPort(port: Int) = port in 1..65535 && port != 4532 && port != 4533

    private val RELAY_HOST = Regex("^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$")
    private val RELAY_ADDRESS = Regex("^([^:\\s]+)(?::(0|[1-9][0-9]{0,4}))?$")

    private fun isIPv4(host: String): Boolean {
        val parts = host.split('.')
        return parts.size == 4 && parts.all { it.isNotEmpty() && it.length <= 3 && it.all { c -> c in '0'..'9' } &&
            (it.length == 1 || it[0] != '0') && it.toInt() <= 255 }
    }

    /** Hostname or IPv4 with an optional port (default 443), as "host:port"; anything else is null. Same rules as the desktop client. */
    fun parseRelay(value: String): String? {
        val match = RELAY_ADDRESS.matchEntire(value.lowercase(Locale.ROOT)) ?: return null
        val host = match.groupValues[1]
        val port = match.groupValues[2].ifEmpty { "443" }.toInt()
        val numeric = host.all { it == '.' || it in '0'..'9' }
        if (!(if (numeric) isIPv4(host) else RELAY_HOST.matches(host)) || port !in 1..65535) return null
        return "$host:$port"
    }

    fun valid(agent: RemoteAgentV2): Boolean {
        val enrolment = agent.enrolment
        val enrolmentOk = enrolment == null || (INVITE_ID.matches(enrolment.inviteId) && decode(enrolment.clientNonce)?.size == 32 &&
            decode(enrolment.serverNonce)?.size == 32 && Regex("^[0-9]{6}$").matches(enrolment.number))
        return AGENT_ID.matches(agent.agentId) && agent.name.isNotBlank() && agent.name.length <= 64 &&
            validHost(agent.host) && validPort(agent.port) && SPKI.matches(agent.spki) &&
            (agent.relay == null || parseRelay(agent.relay) == agent.relay) &&
            (agent.clientId == null || CLIENT_ID.matches(agent.clientId)) && (agent.clientId != null || enrolment != null) && enrolmentOk
    }

    /** True only for the agent's own https origin. */
    fun sameOrigin(agent: RemoteAgentV2, url: String?): Boolean {
        val uri = try { URI(url ?: return false) } catch (error: URISyntaxException) { return false }
        if (uri.scheme != "https" || uri.rawUserInfo != null) return false
        val port = if (uri.port == -1) 443 else uri.port
        return uri.host.equals(agent.host, ignoreCase = true) && port == agent.port
    }

    /** WebView TLS errors on a v2 station: proceed only on its own origin and with its pinned key. */
    fun maySkipCertificateError(agent: RemoteAgentV2, url: String?, cert: X509Certificate?): Boolean {
        if (cert == null || !sameOrigin(agent, url)) return false
        val pin = try { spkiPin(cert) } catch (error: RuntimeException) { return false }
        return MessageDigest.isEqual(pin.toByteArray(Charsets.US_ASCII), agent.spki.toByteArray(Charsets.US_ASCII))
    }

    /** The session is only handed to an approved station's page, on its origin, showing its own key. */
    fun mayReceiveSession(target: RemoteTarget?, url: String?, cert: X509Certificate?): Boolean {
        if (target !is RemoteAgentV2 || !target.active || cert == null || !sameOrigin(target, url)) return false
        val pin = try { spkiPin(cert) } catch (error: RuntimeException) { return false }
        return MessageDigest.isEqual(pin.toByteArray(Charsets.US_ASCII), target.spki.toByteArray(Charsets.US_ASCII))
    }
}

/** One key per agent. [create] returns the SPKI DER of the new public key; [sign] returns a DER ECDSA signature. */
interface DeviceKeys {
    fun create(agentId: String): ByteArray
    fun sign(agentId: String, data: ByteArray): ByteArray
    fun remove(agentId: String)
}

class RemoteReplyV2(val status: Int, val json: JSONObject?)

/** Raised when the agent's key is not the pinned one: no byte of the request was sent. */
class RemotePinMismatch : IOException("PIN_MISMATCH")

/** Errors carry a code only: never the link, the code, a key or a session. */
class RemoteV2Exception(val code: String) : Exception(code)

fun interface RemoteTransportV2 {
    fun post(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2

    /** Same request with a shorter wait to connect: used for the LAN attempt when a relay is saved. */
    fun postWithin(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?, connectTimeoutMs: Int): RemoteReplyV2 =
        post(host, port, spki, path, body, bearer)
}

/** Reaches a station through its relay: `GET /connect/<agentId>` upgrade, then the same pinned TLS inside the tunnel. */
fun interface RemoteRelayTransportV2 {
    fun post(relay: String, agentId: String, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2
}

/** HTTPS with a trust manager for this connection only: the pin is checked during the handshake, before sending. */
object PinnedHttpsV2 : RemoteTransportV2 {
    const val TIMEOUT_MS = 10_000
    private const val RESPONSE_LIMIT = 64 * 1024

    internal class PinTrust(private val spki: String) : X509TrustManager {
        var mismatch = false
        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = throw CertificateException("client")
        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
            val leaf = chain?.firstOrNull() ?: throw CertificateException("empty")
            val pin = RemoteAuthV2.spkiPin(leaf).toByteArray(Charsets.US_ASCII)
            if (!MessageDigest.isEqual(pin, spki.toByteArray(Charsets.US_ASCII))) { mismatch = true; throw CertificateException("pin") }
        }
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }

    override fun post(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2 =
        postWithin(host, port, spki, path, body, bearer, TIMEOUT_MS)

    override fun postWithin(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?, connectTimeoutMs: Int): RemoteReplyV2 {
        val trust = PinTrust(spki)
        val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), SecureRandom()) }
        val connection = URL("https", host, port, path).openConnection() as HttpsURLConnection
        try {
            connection.sslSocketFactory = tls.socketFactory
            // The name in a self-signed agent certificate is not checked: its key is, here and in the trust manager.
            connection.hostnameVerifier = HostnameVerifier { _, session ->
                val leaf = try { session.peerCertificates.firstOrNull() as? X509Certificate } catch (error: IOException) { null }
                leaf != null && MessageDigest.isEqual(RemoteAuthV2.spkiPin(leaf).toByteArray(Charsets.US_ASCII), spki.toByteArray(Charsets.US_ASCII))
            }
            connection.instanceFollowRedirects = false
            connection.connectTimeout = connectTimeoutMs
            connection.readTimeout = TIMEOUT_MS
            connection.useCaches = false
            connection.requestMethod = "POST"
            connection.doOutput = true
            val bytes = (body?.toString() ?: "").toByteArray(Charsets.UTF_8)
            connection.setRequestProperty("Accept", "application/json")
            if (body != null) connection.setRequestProperty("Content-Type", "application/json")
            if (bearer != null) connection.setRequestProperty("Authorization", "Bearer $bearer")
            connection.setFixedLengthStreamingMode(bytes.size)
            try {
                connection.outputStream.use { it.write(bytes) }
            } catch (error: IOException) {
                if (trust.mismatch) throw RemotePinMismatch()
                throw error
            }
            val status = connection.responseCode
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val text = stream?.use { read(it) } ?: ""
            val json = try { if (text.isEmpty()) null else JSONObject(text) } catch (error: JSONException) { null }
            return RemoteReplyV2(status, json)
        } finally {
            connection.disconnect()
        }
    }

    private fun read(stream: InputStream): String {
        val buffer = ByteArray(8192)
        val out = java.io.ByteArrayOutputStream()
        while (true) {
            val count = stream.read(buffer)
            if (count < 0) break
            out.write(buffer, 0, count)
            if (out.size() > RESPONSE_LIMIT) throw IOException("too long")
        }
        return out.toString("UTF-8")
    }
}

/**
 * The relay is only a relay: it is asked for the station by id, and the TLS to the station, with its pin, runs inside the
 * tunnel it opens. A relay that forwards to another key fails the handshake before any request byte is sent.
 * Plain TCP is only for a loopback relay in tests; any other relay is reached over verified TLS.
 */
class PinnedRelayHttpsV2(private val allowLoopback: Boolean = false) : RemoteRelayTransportV2 {
    private companion object {
        const val TIMEOUT_MS = 10_000
        const val LIMIT = 64 * 1024
        const val UPGRADE = "radicodex-tunnel/1"
    }

    override fun post(relay: String, agentId: String, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2 {
        val tls = open(relay, agentId, spki)
        try {
            val host = relay.substringBefore(':')
            val port = relay.substringAfter(':').toInt()
            val bytes = (body?.toString() ?: "").toByteArray(Charsets.UTF_8)
            val request = StringBuilder("POST $path HTTP/1.1\r\nHost: $host:$port\r\nAccept: application/json\r\nConnection: close\r\n")
            if (body != null) request.append("Content-Type: application/json\r\n")
            if (bearer != null) request.append("Authorization: Bearer $bearer\r\n")
            request.append("Content-Length: ${bytes.size}\r\n\r\n")
            tls.outputStream.apply { write(request.toString().toByteArray(Charsets.US_ASCII)); write(bytes); flush() }
            return parse(readAll(tls.inputStream))
        } finally {
            try { tls.close() } catch (error: IOException) { }
        }
    }

    /**
     * A relay pipe to the station with pinned TLS already completed inside it: a key other than [spki] fails the handshake
     * (RemotePinMismatch) before any byte of the caller goes out. The caller closes the socket.
     */
    fun open(relay: String, agentId: String, spki: String): javax.net.ssl.SSLSocket {
        val parsed = RemoteAuthV2.parseRelay(relay)?.takeIf { it == relay } ?: throw IOException("relay")
        require(RemoteAuthV2.AGENT_ID.matches(agentId))
        val host = parsed.substringBefore(':')
        val port = parsed.substringAfter(':').toInt()
        val plain = allowLoopback && (host == "localhost" || host.startsWith("127."))
        val raw: java.net.Socket = if (plain) java.net.Socket() else javax.net.ssl.SSLSocketFactory.getDefault().createSocket() as javax.net.ssl.SSLSocket
        var done = false
        try {
            raw.connect(java.net.InetSocketAddress(host, port), TIMEOUT_MS)
            raw.soTimeout = TIMEOUT_MS
            if (raw is javax.net.ssl.SSLSocket) {
                raw.sslParameters = raw.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
                raw.startHandshake()
            }
            raw.getOutputStream().apply {
                write("GET /connect/$agentId HTTP/1.1\r\nHost: $host:$port\r\nConnection: Upgrade\r\nUpgrade: $UPGRADE\r\n\r\n".toByteArray(Charsets.US_ASCII))
                flush()
            }
            // Byte by byte, so not one byte of the station's TLS is consumed here.
            val head = StringBuilder()
            val input = raw.getInputStream()
            while (!head.endsWith("\r\n\r\n")) {
                val b = input.read()
                if (b < 0 || head.length > 8192) throw IOException("relay")
                head.append(b.toChar())
            }
            if (!head.startsWith("HTTP/1.1 101") || !Regex("(?im)^upgrade: *radicodex-tunnel/1\r?$").containsMatchIn(head)) throw IOException("relay")
            val trust = PinnedHttpsV2.PinTrust(spki)
            val context = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), SecureRandom()) }
            val tls = context.socketFactory.createSocket(raw, host, port, true) as javax.net.ssl.SSLSocket
            try {
                tls.startHandshake()
            } catch (error: IOException) {
                if (trust.mismatch) throw RemotePinMismatch()
                throw error
            }
            done = true
            return tls
        } finally {
            if (!done) try { raw.close() } catch (error: IOException) { }
        }
    }

    private fun readAll(stream: InputStream): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val count = stream.read(buffer)
            if (count < 0) break
            out.write(buffer, 0, count)
            if (out.size() > LIMIT) throw IOException("too long")
        }
        return out.toByteArray()
    }

    private fun parse(reply: ByteArray): RemoteReplyV2 {
        val text = String(reply, Charsets.ISO_8859_1)
        val end = text.indexOf("\r\n\r\n")
        if (end < 0) throw IOException("reply")
        val lines = text.substring(0, end).split("\r\n")
        val status = Regex("^HTTP/1\\.1 (\\d{3})").find(lines[0])?.groupValues?.get(1)?.toInt() ?: throw IOException("reply")
        val chunked = lines.any { it.lowercase(Locale.ROOT).replace(" ", "") == "transfer-encoding:chunked" }
        var rest = reply.copyOfRange(end + 4, reply.size)
        if (chunked) rest = unchunk(rest)
        val content = String(rest, Charsets.UTF_8)
        val json = try { if (content.isEmpty()) null else JSONObject(content) } catch (error: JSONException) { null }
        return RemoteReplyV2(status, json)
    }

    private fun unchunk(data: ByteArray): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        var at = 0
        while (true) {
            var eol = at
            while (eol + 1 < data.size && !(data[eol] == '\r'.code.toByte() && data[eol + 1] == '\n'.code.toByte())) eol++
            if (eol + 1 >= data.size) throw IOException("chunk")
            val size = String(data, at, eol - at, Charsets.US_ASCII).substringBefore(';').trim().toIntOrNull(16) ?: throw IOException("chunk")
            if (size == 0) return out.toByteArray()
            at = eol + 2
            if (at + size > data.size) throw IOException("chunk")
            out.write(data, at, size)
            at += size + 2
        }
    }
}

data class RemoteSessionV2(val token: String, val expiresInMs: Long, private val relaySent: Boolean = false, private val relay: String? = null) {
    /** [agent] with the relay the station uses now. An older station says nothing, and the saved address stays. */
    fun applied(agent: RemoteAgentV2): RemoteAgentV2 = if (relaySent) agent.copy(relay = relay) else agent
}

sealed interface RemoteEnrolStateV2 {
    object Pending : RemoteEnrolStateV2
    object Rejected : RemoteEnrolStateV2
    object Expired : RemoteEnrolStateV2
    data class Active(val agent: RemoteAgentV2) : RemoteEnrolStateV2
}

/** Talks to v2 agents. Blocking: never call it on the main thread. */
class RemoteClientV2(
    private val keys: DeviceKeys,
    private val transport: RemoteTransportV2 = PinnedHttpsV2,
    private val random: SecureRandom = SecureRandom(),
    private val relayTransport: RemoteRelayTransportV2 = PinnedRelayHttpsV2()
) {
    private val token = Regex("^[A-Za-z0-9_-]{16,512}$")

    private companion object { const val LAN_TIMEOUT_MS = 1_500 }

    /** Only a connection that never opened (before any request byte) falls back to the relay; a wrong key never does. */
    private fun notReached(error: IOException): Boolean = error is java.net.ConnectException || error is java.net.NoRouteToHostException ||
        error is java.net.UnknownHostException || (error is java.net.SocketTimeoutException && error.message?.contains("connect", ignoreCase = true) == true)

    /** LAN host first, with a short wait when a relay is saved; then the relay. The relay host is never used as a station address. */
    private fun send(host: String, port: Int, relay: String?, agentId: String, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2 {
        if (relay == null) return transport.post(host, port, spki, path, body, bearer)
        try {
            return transport.postWithin(host, port, spki, path, body, bearer, LAN_TIMEOUT_MS)
        } catch (error: IOException) {
            if (error is RemotePinMismatch || !notReached(error)) throw error
        }
        return relayTransport.post(relay, agentId, spki, path, body, bearer)
    }
    private fun nonce(): String = ByteArray(32).also { random.nextBytes(it) }.let { RemoteAuthV2.encode(it) }

    private fun text(json: JSONObject?, key: String): String? = json?.opt(key) as? String

    private fun bytes32(value: String?): Boolean = value != null && RemoteAuthV2.decode(value)?.size == 32

    /** Starts an enrolment. On any failure the new key is deleted; a failed serverProof shows no number. */
    fun enroll(link: RemoteLinkV2, label: String): RemoteAgentV2 {
        val agentId = link.agentId
        keys.remove(agentId)
        try {
            val publicKeyDer = keys.create(agentId)
            if (publicKeyDer.size != RemoteAuthV2.PUBLIC_KEY_BYTES) throw RemoteV2Exception("KEY_INVALID")
            val publicKey = RemoteAuthV2.encode(publicKeyDer)
            val clientNonce = nonce()
            val message = RemoteAuthV2.enrollMessage(agentId, link.spki, link.inviteId, publicKey, clientNonce)
            val key = link.codeKey()
            val body = JSONObject()
                .put("inviteId", link.inviteId).put("publicKey", publicKey).put("clientNonce", clientNonce)
                .put("proof", RemoteAuthV2.proof(key, message))
                .put("signature", RemoteAuthV2.encode(keys.sign(agentId, message.toByteArray(Charsets.UTF_8))))
                .put("label", RemoteAuthV2.fitLabel(label).ifEmpty { "RadiCodex Android" })
            val reply = send(link.host, link.port, link.relay, agentId, link.spki, "/api/v2/enroll/start", body, null)
            if (reply.status != 200) throw RemoteV2Exception("AGENT_REFUSED")
            val serverNonce = text(reply.json, "serverNonce")
            val serverProof = text(reply.json, "serverProof")
            if (!bytes32(serverNonce) || serverProof == null) throw RemoteV2Exception("AGENT_REPLY_INVALID")
            if (!RemoteAuthV2.serverProofValid(key, message, serverNonce!!, serverProof)) throw RemoteV2Exception("SERVER_PROOF_INVALID")
            val number = RemoteAuthV2.compareNumber(message, serverNonce)
            if (text(reply.json, "number") != number) throw RemoteV2Exception("SERVER_PROOF_INVALID")
            return RemoteAgentV2(agentId, link.host, link.host, link.port, link.spki, null,
                RemoteEnrolmentV2(link.inviteId, clientNonce, serverNonce, number), link.relay)
        } catch (error: Exception) {
            keys.remove(agentId)
            throw error
        }
    }

    /** Only the agent's uniform refusal (403) ends the enrolment; a limit or a server error leaves it pending. */
    fun enrollState(agent: RemoteAgentV2): RemoteEnrolStateV2 {
        val enrolment = agent.enrolment ?: return if (agent.active) RemoteEnrolStateV2.Active(agent) else RemoteEnrolStateV2.Rejected
        val message = RemoteAuthV2.statusMessage(enrolment.inviteId, agent.agentId, agent.spki, enrolment.clientNonce, enrolment.serverNonce)
        val body = JSONObject().put("inviteId", enrolment.inviteId)
            .put("signature", RemoteAuthV2.encode(keys.sign(agent.agentId, message.toByteArray(Charsets.UTF_8))))
        val reply = send(agent.host, agent.port, agent.relay, agent.agentId, agent.spki, "/api/v2/enroll/status", body, null)
        if (reply.status == 403) return RemoteEnrolStateV2.Rejected
        if (reply.status != 200) return RemoteEnrolStateV2.Pending
        val clientId = text(reply.json, "clientId")
        return when (text(reply.json, "state")) {
            "pending" -> RemoteEnrolStateV2.Pending
            "expired" -> RemoteEnrolStateV2.Expired
            "rejected" -> RemoteEnrolStateV2.Rejected
            "active" -> if (clientId != null && RemoteAuthV2.CLIENT_ID.matches(clientId))
                RemoteEnrolStateV2.Active(agent.copy(clientId = clientId, enrolment = null))
            else throw RemoteV2Exception("AGENT_REPLY_INVALID")
            else -> throw RemoteV2Exception("AGENT_REPLY_INVALID")
        }
    }

    fun openSession(agent: RemoteAgentV2): RemoteSessionV2 {
        val clientId = agent.clientId ?: throw RemoteV2Exception("STATION_NOT_ACTIVE")
        val challenged = send(agent.host, agent.port, agent.relay, agent.agentId, agent.spki, "/api/v2/session/challenge",
            JSONObject().put("clientId", clientId), null)
        val challenge = text(challenged.json, "challenge")
        if (challenged.status != 200 || !bytes32(challenge)) throw RemoteV2Exception("SESSION_FAILED")
        val message = RemoteAuthV2.sessionMessage(challenge!!, clientId, agent.agentId, agent.spki)
        val body = JSONObject().put("challenge", challenge).put("clientId", clientId)
            .put("signature", RemoteAuthV2.encode(keys.sign(agent.agentId, message.toByteArray(Charsets.UTF_8))))
        val opened = send(agent.host, agent.port, agent.relay, agent.agentId, agent.spki, "/api/v2/session", body, null)
        val session = text(opened.json, "token")
        val expires = (opened.json?.opt("expiresInMs") as? Number)?.toLong()
        if (opened.status != 200 || session == null || !token.matches(session) || expires == null || expires <= 0)
            throw RemoteV2Exception("SESSION_FAILED")
        val said = opened.json?.opt("relay")
        val relay = (said as? String)?.let { RemoteAuthV2.parseRelay(it) }
        return RemoteSessionV2(session, expires, relay != null || said == JSONObject.NULL, relay)
    }

    /** True only when the agent answered 200 to the release of this client's control. */
    fun release(agent: RemoteAgentV2): Boolean = releaseOutcome(agent) == ReleaseOutcome.RELEASED

    /** Tells a refusal (the agent answered) from an agent that cannot be reached at all. */
    fun releaseOutcome(agent: RemoteAgentV2): ReleaseOutcome = try {
        val session = openSession(agent)
        val status = send(agent.host, agent.port, agent.relay, agent.agentId, agent.spki, "/api/v2/control/release", null, session.token).status
        if (status == 200) ReleaseOutcome.RELEASED else ReleaseOutcome.REFUSED
    } catch (error: RemoteV2Exception) { ReleaseOutcome.REFUSED
    } catch (error: Exception) { ReleaseOutcome.UNREACHABLE }

    /** One radio per client across agents: another station may only be opened once the previous agent released it. */
    fun mayOpen(previous: RemoteAgentV2?, next: RemoteTarget): Boolean =
        previous == null || (next is RemoteAgentV2 && next.agentId == previous.agentId) || release(previous)
}

/** How the last release of a station's control ended. */
enum class ReleaseOutcome { RELEASED, REFUSED, UNREACHABLE }

/** Drops a session answer that arrives after the screen moved to another station or another page load. */
class RemoteSessionGate {
    private var ticket = 0
    private var target: RemoteTarget? = null

    fun begin(target: RemoteTarget?): Int { ticket += 1; this.target = target; return ticket }
    fun accept(ticket: Int, target: RemoteTarget?): Boolean = ticket == this.ticket && target != null && target == this.target
    fun cancel() { ticket += 1; target = null }
}

/**
 * When the previous agent cannot confirm its release (switched off, out of reach), another station may open once the
 * agent has surely dropped the control on its own: 35 s after the first failed attempt, as when a station is removed.
 */
class RemoteControlHold(private val now: () -> Long) {
    companion object { const val CONTROL_EXPIRY_MS = 35_000L }
    private var agentId: String? = null
    private var since = 0L

    /** Records a failed release; true once that agent has been unreachable for the whole expiry time. A reached agent (even a refusal) restarts the wait. */
    fun releaseFailed(previous: String, reached: Boolean = false): Boolean {
        if (reached) { agentId = null; return false }
        val time = now()
        if (agentId != previous) { agentId = previous; since = time }
        return time - since >= CONTROL_EXPIRY_MS
    }

    fun clear() { agentId = null }
}
