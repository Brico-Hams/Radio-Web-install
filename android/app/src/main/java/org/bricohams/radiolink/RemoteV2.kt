package org.bricohams.radiolink

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Wire protocol v2 of the BricoHams remote station (reference: bricohams-remote-station, bricohams_station/protocol.py and
 * client.py): mutual HMAC authentication, per-session key and signed, strictly ordered requests. This is the phone-side
 * client half only. Keys and secrets are never logged or put in exception messages.
 */
internal class RemoteV2Exception(val code: String, val authentic: Boolean = true, val holder: Any? = null) :
    Exception(code), org.bricohams.radio.LocalizedError {
    override val text: org.bricohams.radio.UiText get() = org.bricohams.radio.UiText(org.bricohams.radio.R.string.rv2_err_code, code)
}

/** A JSON number kept as its source text, so re-serialising for the MAC reproduces the sender's exact bytes. */
internal class JsonNumber(val raw: String)

internal object MiniJson {
    private const val MAX_DEPTH = 32

    fun parse(text: String): Any? {
        val parser = Parser(text)
        val value = parser.value(0)
        parser.skipSpace()
        if (parser.pos != text.length) throw RemoteV2Exception("malformed", false)
        return value
    }

    /** Sorted keys, compact separators and ASCII-only output, identical to Python's json.dumps(sort_keys=True, separators=(",", ":")). */
    fun encode(value: Any?): String = StringBuilder().also { write(it, value) }.toString()

    private fun write(out: StringBuilder, value: Any?) {
        when (value) {
            null -> out.append("null")
            is Boolean -> out.append(if (value) "true" else "false")
            is Int, is Long -> out.append(value.toString())
            is JsonNumber -> out.append(value.raw)
            is String -> string(out, value)
            is Map<*, *> -> {
                out.append('{')
                var first = true
                for (key in value.keys.map { it as String }.sorted()) {
                    if (!first) out.append(',')
                    first = false
                    string(out, key); out.append(':'); write(out, value[key])
                }
                out.append('}')
            }
            is List<*> -> {
                out.append('[')
                value.forEachIndexed { i, item -> if (i > 0) out.append(','); write(out, item) }
                out.append(']')
            }
            else -> throw IllegalArgumentException("unsupported JSON value")
        }
    }

    private fun string(out: StringBuilder, s: String) {
        out.append('"')
        for (c in s) when {
            c == '"' -> out.append("\\\"")
            c == '\\' -> out.append("\\\\")
            c == '\n' -> out.append("\\n")
            c == '\r' -> out.append("\\r")
            c == '\t' -> out.append("\\t")
            c == '\b' -> out.append("\\b")
            c == '\u000c' -> out.append("\\f")
            c.code < 0x20 || c.code > 0x7e && c.code != 0x7f -> out.append("\\u").append("%04x".format(c.code))
            else -> out.append(c)
        }
        out.append('"')
    }

    private class Parser(val s: String) {
        var pos = 0

        fun fail(): Nothing = throw RemoteV2Exception("malformed", false)

        fun skipSpace() { while (pos < s.length && s[pos] in " \t\r\n") pos++ }

        fun value(depth: Int): Any? {
            if (depth > MAX_DEPTH) fail()
            skipSpace()
            if (pos >= s.length) fail()
            return when (val c = s[pos]) {
                '{' -> obj(depth)
                '[' -> arr(depth)
                '"' -> str()
                't' -> literal("true", true)
                'f' -> literal("false", false)
                'n' -> literal("null", null)
                else -> if (c == '-' || c in '0'..'9') num() else fail()
            }
        }

        fun literal(word: String, result: Any?): Any? {
            if (!s.startsWith(word, pos)) fail()
            pos += word.length
            return result
        }

        fun num(): JsonNumber {
            val m = Regex("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?").matchAt(s, pos) ?: fail()
            pos += m.value.length
            return JsonNumber(m.value)
        }

        fun str(): String {
            pos++
            val sb = StringBuilder()
            while (true) {
                if (pos >= s.length) fail()
                val c = s[pos++]
                when {
                    c == '"' -> return sb.toString()
                    c == '\\' -> {
                        if (pos >= s.length) fail()
                        when (val e = s[pos++]) {
                            '"', '\\', '/' -> sb.append(e)
                            'n' -> sb.append('\n'); 'r' -> sb.append('\r'); 't' -> sb.append('\t')
                            'b' -> sb.append('\b'); 'f' -> sb.append('\u000c')
                            'u' -> {
                                if (pos + 4 > s.length) fail()
                                sb.append(s.substring(pos, pos + 4).toIntOrNull(16)?.toChar() ?: fail())
                                pos += 4
                            }
                            else -> fail()
                        }
                    }
                    c.code < 0x20 -> fail()
                    else -> sb.append(c)
                }
            }
        }

        fun arr(depth: Int): List<Any?> {
            pos++
            val list = ArrayList<Any?>()
            skipSpace()
            if (pos < s.length && s[pos] == ']') { pos++; return list }
            while (true) {
                list.add(value(depth + 1))
                skipSpace()
                if (pos >= s.length) fail()
                when (s[pos++]) { ',' -> continue; ']' -> return list; else -> fail() }
            }
        }

        fun obj(depth: Int): Map<String, Any?> {
            pos++
            val map = LinkedHashMap<String, Any?>()
            skipSpace()
            if (pos < s.length && s[pos] == '}') { pos++; return map }
            while (true) {
                skipSpace()
                if (pos >= s.length || s[pos] != '"') fail()
                val key = str()
                skipSpace()
                if (pos >= s.length || s[pos++] != ':') fail()
                map[key] = value(depth + 1)
                skipSpace()
                if (pos >= s.length) fail()
                when (s[pos++]) { ',' -> continue; '}' -> return map; else -> fail() }
            }
        }
    }
}

internal object RemoteV2Crypto {
    const val VERSION = 2
    const val MAX_FRAME_BYTES = 16 * 1024
    const val LINE_LIMIT = MAX_FRAME_BYTES + 1024
    private val HEX32 = Regex("^[0-9a-f]{32}$")
    private val CODE = Regex("^[0-9a-f]{8}$")

    private fun hmac(key: ByteArray, message: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(if (key.isEmpty()) ByteArray(1) else key, "HmacSHA256"))
        return mac.doFinal(message)
    }

    fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }

    fun unhex(text: String): ByteArray = ByteArray(text.length / 2) { text.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

    /** HMAC-SHA256(key, label 0x00 part1 0x00 part2 ...). An empty key is rejected: the reference never derives from one. */
    fun derive(key: ByteArray, label: String, vararg parts: String): ByteArray {
        require(key.isNotEmpty()) { "empty key" }
        val out = java.io.ByteArrayOutputStream()
        out.write(label.toByteArray(StandardCharsets.UTF_8))
        for (part in parts) { out.write(0); out.write(part.toByteArray(StandardCharsets.UTF_8)) }
        return hmac(key, out.toByteArray())
    }

    fun proof(key: ByteArray, label: String, vararg parts: String) = hex(derive(key, label, *parts))

    fun constantTimeEquals(a: String, b: Any?): Boolean =
        b is String && MessageDigest.isEqual(a.toByteArray(StandardCharsets.UTF_8), b.toByteArray(StandardCharsets.UTF_8))

    fun canonical(frame: Map<String, Any?>): ByteArray =
        MiniJson.encode(frame.filterKeys { it != "mac" }).toByteArray(StandardCharsets.US_ASCII)

    fun sign(frame: Map<String, Any?>, key: ByteArray): Map<String, Any?> =
        LinkedHashMap(frame).also { it["mac"] = hex(hmac(key, canonical(frame))) }

    fun verify(frame: Map<String, Any?>, key: ByteArray): Boolean {
        val mac = frame["mac"] as? String ?: return false
        return constantTimeEquals(hex(hmac(key, canonical(frame))), mac)
    }

    fun attachMac(secret: ByteArray, role: String, station: String, nonce: String): String =
        hex(hmac(secret, "attach\u0000$role\u0000$station\u0000$nonce".toByteArray(StandardCharsets.UTF_8)))

    /** Pairing token `code8hex.secret32hex` -> (code, pair key). */
    fun pairKeyFromToken(token: String): Pair<String, ByteArray> {
        val code = token.substringBefore('.')
        val secret = token.substringAfter('.', "")
        if (!CODE.matches(code) || !HEX32.matches(secret)) throw RemoteV2Exception("bad_token", false)
        return code to derive(unhex(secret), "pair-key")
    }

    fun pairProof(pairKey: ByteArray, code: String, nc: String, na: String, info: Map<String, Any?>) =
        proof(pairKey, "pair-srv", code, nc, na, MiniJson.encode(info))

    fun clientKeyFromPairing(pairKey: ByteArray, code: String, nc: String, na: String) = derive(pairKey, "clientkey", code, nc, na)

    fun isHex32(text: Any?) = text is String && HEX32.matches(text)
}

/** One text line in, one text line out. The socket implementation lives in [RemoteV2Socket]; tests use an in-memory pipe. */
internal interface RemoteV2Line {
    fun send(line: String)

    /** Next line or null at end of stream; throws RemoteV2Exception("timeout") when nothing arrives. */
    fun read(timeoutMs: Long): String?

    fun close()
}

internal class RemoteV2Client(
    private val line: RemoteV2Line,
    private val clientId: String,
    private val clock: () -> Long = System::currentTimeMillis,
    private val nonce: () -> String = ::randomHex16,
    private val timeoutMs: Long = 10_000
) {
    companion object {
        private val CLIENT_ID = Regex("^[A-Za-z0-9_.-]{1,32}$")
        private val SID = Regex("^[0-9a-f]{16}$")
        private val REQ_ID = Regex("^[A-Za-z0-9_.-]{1,64}$")
        /** Operations this client may send. TX-class operations (ptt, atu.tune, amp.operate) are deliberately absent. */
        val ALLOWED_OPS = setOf(
            "station.ping", "station.health", "lease.status", "lease.acquire", "lease.renew", "lease.release",
            "rig.get_status", "rig.get_freq", "rig.get_mode", "rig.set_freq", "rotor.get_az", "rotor.stop", "atu.status", "amp.status"
        )

        fun randomHex16(): String {
            val bytes = ByteArray(16)
            java.security.SecureRandom().nextBytes(bytes)
            return RemoteV2Crypto.hex(bytes)
        }
    }

    private var sid = ""
    private var sessionKey = ByteArray(0)
    private var seq = 0L
    var role = ""
        private set
    var modes: List<String> = emptyList()
        private set
    val open: Boolean get() = sid.isNotEmpty()

    init { require(CLIENT_ID.matches(clientId)) { "client id" } }

    private fun readFrame(): Map<String, Any?> {
        val text = line.read(timeoutMs) ?: throw RemoteV2Exception("connection_lost", false)
        if (text.length > RemoteV2Crypto.LINE_LIMIT) throw RemoteV2Exception("frame_too_large", false)
        @Suppress("UNCHECKED_CAST")
        return MiniJson.parse(text) as? Map<String, Any?> ?: throw RemoteV2Exception("malformed", false)
    }

    private fun send(frame: Map<String, Any?>) {
        val text = MiniJson.encode(frame)
        if (text.length > RemoteV2Crypto.LINE_LIMIT) throw RemoteV2Exception("frame_too_large", false)
        line.send(text)
    }

    /** The next relayed frame from the agent; broker notices are turned into errors. */
    @Suppress("UNCHECKED_CAST")
    private fun readAgent(): Map<String, Any?> {
        while (true) {
            val msg = readFrame()
            when (msg["t"]) {
                "fwd" -> return msg["d"] as? Map<String, Any?> ?: throw RemoteV2Exception("malformed", false)
                "station_down" -> throw RemoteV2Exception("station_offline", false)
            }
        }
    }

    private fun forward(frame: Map<String, Any?>) = send(mapOf("t" to "fwd", "d" to frame))

    /** Broker attach. The broker secret is only used to compute the MAC. */
    fun attach(station: String, brokerSecret: ByteArray) {
        val challenge = readFrame()
        val n = challenge["n"] as? String
        if (challenge["t"] != "challenge" || n == null) throw RemoteV2Exception("broker_no_challenge", false)
        send(mapOf("t" to "attach", "role" to "client", "station" to station, "mac" to RemoteV2Crypto.attachMac(brokerSecret, "client", station, n)))
        val ack = readFrame()
        if (ack["t"] != "attached") throw RemoteV2Exception("broker_refused", false)
        if (ack["station_up"] != true) throw RemoteV2Exception("station_offline", false)
    }

    /** Pairs with a one-time token and returns the long-term client key to store privately. The agent must prove it knows the token. */
    fun pair(token: String): ByteArray {
        val (code, pairKey) = RemoteV2Crypto.pairKeyFromToken(token)
        val nc = nonce()
        forward(RemoteV2Crypto.sign(mapOf("v" to RemoteV2Crypto.VERSION, "t" to "pair", "code" to code, "nc" to nc), pairKey))
        val resp = readAgent()
        if (resp["t"] != "paired") throw RemoteV2Exception("pair_failed", false)
        val info = listOf("client", "role", "modes", "expires_at").associateWith { resp[it] }
        val na = resp["na"]
        if (!RemoteV2Crypto.isHex32(na) ||
            !RemoteV2Crypto.constantTimeEquals(RemoteV2Crypto.pairProof(pairKey, code, nc, na as String, info), resp["proof"]))
            throw RemoteV2Exception("agent_not_authentic", false)
        if (info["client"] != clientId) throw RemoteV2Exception("pairing_for_other_client", false)
        return RemoteV2Crypto.clientKeyFromPairing(pairKey, code, nc, na)
    }

    /** Mutual authentication with the long-term key. Nothing but the handshake may flow before this returns. */
    fun handshake(key: ByteArray) {
        val nc = nonce()
        forward(mapOf("v" to RemoteV2Crypto.VERSION, "t" to "hello", "client" to clientId, "nc" to nc))
        val challenge = readAgent()
        val newSid = challenge["sid"]
        val na = challenge["na"]
        if (challenge["t"] != "challenge" || newSid !is String || na !is String || !SID.matches(newSid)) throw RemoteV2Exception("handshake_failed", false)
        if (!RemoteV2Crypto.constantTimeEquals(RemoteV2Crypto.proof(key, "srv", clientId, nc, na, newSid), challenge["proof"]))
            throw RemoteV2Exception("agent_not_authentic", false)
        forward(mapOf("v" to RemoteV2Crypto.VERSION, "t" to "auth", "sid" to newSid, "proof" to RemoteV2Crypto.proof(key, "cli", clientId, nc, na, newSid)))
        val ready = readAgent()
        val derived = RemoteV2Crypto.derive(key, "session", clientId, nc, na, newSid)
        if (ready["t"] != "ready" || ready["sid"] != newSid || !RemoteV2Crypto.verify(ready, derived)) throw RemoteV2Exception("handshake_failed", false)
        sid = newSid; sessionKey = derived; seq = 0
        role = ready["role"] as? String ?: ""
        modes = (ready["modes"] as? List<*>)?.filterIsInstance<String>() ?: emptyList()
    }

    /**
     * One signed request. [reqId] is reused by the caller when retrying after a reconnect so the agent answers from its cache
     * instead of executing twice. Responses are accepted only with a valid session MAC, the right session, request id and seq.
     */
    @Suppress("UNCHECKED_CAST")
    fun request(op: String, args: Map<String, Any?> = emptyMap(), reqId: String = randomHex16()): Any? {
        if (!open) throw RemoteV2Exception("not_connected", false)
        if (op !in ALLOWED_OPS) throw RemoteV2Exception("op_not_allowed", false)
        if (!REQ_ID.matches(reqId)) throw RemoteV2Exception("bad_request_id", false)
        seq++
        val mine = seq
        forward(RemoteV2Crypto.sign(mapOf("v" to RemoteV2Crypto.VERSION, "t" to "req", "sid" to sid, "seq" to mine, "req" to reqId,
            "ts" to clock() / 1000, "op" to op, "args" to args), sessionKey))
        val deadline = System.nanoTime() + timeoutMs * 1_000_000
        while (true) {
            if (System.nanoTime() > deadline) throw RemoteV2Exception("timeout", false)
            val resp = readAgent()
            if (resp["t"] != "res" || resp["req"] != reqId) continue
            val seqBack = (resp["seq"] as? JsonNumber)?.raw?.toLongOrNull()
            if (!RemoteV2Crypto.verify(resp, sessionKey) || resp["sid"] != sid || seqBack != mine)
                throw RemoteV2Exception("bad_response_signature", false)
            if (resp["ok"] != true) throw RemoteV2Exception(resp["error"]?.toString() ?: "failed", true, resp["holder"])
            return resp["result"]
        }
    }

    fun close() {
        if (open) try { forward(RemoteV2Crypto.sign(mapOf("v" to RemoteV2Crypto.VERSION, "t" to "bye", "sid" to sid), sessionKey)) } catch (_: Exception) { }
        sid = ""; sessionKey = ByteArray(0)
        try { line.close() } catch (_: Exception) { }
    }
}
