package org.bricohams.radiolink

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** Vectors in the first block were produced by the reference Python implementation (bricohams_station.protocol). */
class RemoteV2Test {
    private val key = ByteArray(32) { it.toByte() }

    @Test fun deriveProofAndCanonicalMatchThePythonReference() {
        assertEquals("eb23d0987028fc91d187bf82961e57f997321ca09eccc746c2976d2afda6718c",
            RemoteV2Crypto.hex(RemoteV2Crypto.derive(key, "session", "cli1", "nc", "na", "sid")))
        assertEquals("0a3b90d85406a606bd2c6b5559f45dad90299b7724da3849d01063d6a75d397b",
            RemoteV2Crypto.proof(key, "srv", "cli1", "nc", "na", "sid"))
        val frame = mapOf("v" to 2, "t" to "req", "sid" to "0123456789abcdef", "seq" to 7, "req" to "r-1", "ts" to 1764345600,
            "op" to "rig.set_freq", "args" to mapOf("hz" to 145800000, "note" to "caf\u00e9 \u00ff \"q\" \\ \n"))
        assertEquals("{\"args\":{\"hz\":145800000,\"note\":\"caf\\u00e9 \\u00ff \\\"q\\\" \\\\ \\n\"},\"op\":\"rig.set_freq\",\"req\":\"r-1\"," +
            "\"seq\":7,\"sid\":\"0123456789abcdef\",\"t\":\"req\",\"ts\":1764345600,\"v\":2}", String(RemoteV2Crypto.canonical(frame)))
        assertEquals("eba050c0575bb2942e992504fd0f965b01682e63abfcaf26067d84feea80c07e", RemoteV2Crypto.sign(frame, key)["mac"])
    }

    @Test fun aSignedResponseWithFloatsVerifiesAfterReparsing() {
        val wire = "{\"v\": 2, \"t\": \"res\", \"sid\": \"0123456789abcdef\", \"req\": \"r-1\", \"seq\": 7, \"ok\": true, \"result\": " +
            "{\"ttl\": 29.9, \"freq\": 145800000, \"list\": [1, 2.5, null, true]}, \"mac\": " +
            "\"281df2c981703360fc27340081fcc2f5300f2b0130f9a48e6977c8cdc0ef787a\"}"
        @Suppress("UNCHECKED_CAST") val frame = MiniJson.parse(wire) as Map<String, Any?>
        assertTrue(RemoteV2Crypto.verify(frame, key))
        assertFalse(RemoteV2Crypto.verify(frame + ("ok" to false), key))
    }

    @Test fun pairingVectorsMatchThePythonReference() {
        val (code, pairKey) = RemoteV2Crypto.pairKeyFromToken("0a1b2c3d.00112233445566778899aabbccddeeff")
        assertEquals("0a1b2c3d", code)
        assertEquals("819824df262711d0c6eba6b2c177313e289ec1f3b8ac0579d3803aa88062866a", RemoteV2Crypto.hex(pairKey))
        val info = mapOf("client" to "cli1", "role" to "operator", "modes" to listOf("manual", "sat"), "expires_at" to JsonNumber("1764999999.5"))
        assertEquals("8bca3534cb0e2afe449564c920702cd87266d2846551a6fdec82a2d8ca5e2c22",
            RemoteV2Crypto.pairProof(pairKey, code, "ncnc", "00".repeat(16), info))
        assertEquals("7e0a57ed5befd2ca3937be40dcab1d668f188aa8897804b9213f510569ac9ef4",
            RemoteV2Crypto.hex(RemoteV2Crypto.clientKeyFromPairing(pairKey, code, "ncnc", "00".repeat(16))))
        assertEquals("7ef2e6b5fe2014cf531c13208d8b7329d18f1c29d7c42773fe1b39e645939ae9",
            RemoteV2Crypto.attachMac("brokersecret".toByteArray(), "client", "ST1", "nonce1"))
    }

    @Test fun badTokensAreRejected() {
        for (token in listOf("", "zz.00", "0a1b2c3d.0011", "0A1B2C3D.00112233445566778899aabbccddeeff"))
            try { RemoteV2Crypto.pairKeyFromToken(token); fail(token) } catch (e: RemoteV2Exception) { assertEquals("bad_token", e.code) }
    }

    @Test fun parserRejectsMalformedAndDeepInput() {
        for (bad in listOf("", "{", "[1,]", "{\"a\":}", "{} x", "[" .repeat(100), "{\"a\":01}", "\"\u0001\""))
            try { MiniJson.parse(bad); fail(bad) } catch (e: RemoteV2Exception) { assertEquals("malformed", e.code) }
    }

    /** In-memory agent speaking the reference protocol, with switches to misbehave. */
    private class FakeAgent(val key: ByteArray, val clientId: String) : RemoteV2Line {
        val inbox = ArrayDeque<String>()
        var sid = "00112233445566778899aabbccddeeff".substring(0, 16)
        var na = "ab".repeat(16)
        var nc = ""
        var sessionKey = ByteArray(0)
        var lastSeq = 0L
        var forgeProof = false
        var badResponseMac = false
        var wrongSeq = false
        var failNext: String? = null
        var executed = 0
        val sent = ArrayList<String>()

        init { inbox.add("{\"t\":\"challenge\",\"n\":\"bn1\"}") }

        private fun fwd(frame: Map<String, Any?>) = inbox.add(MiniJson.encode(mapOf("t" to "fwd", "d" to frame)))

        @Suppress("UNCHECKED_CAST")
        override fun send(line: String) {
            sent += line
            val msg = MiniJson.parse(line) as Map<String, Any?>
            when (msg["t"]) {
                "attach" -> inbox.add("{\"t\":\"attached\",\"station_up\":true}")
                "fwd" -> onFrame(msg["d"] as Map<String, Any?>)
            }
        }

        private fun onFrame(f: Map<String, Any?>) {
            when (f["t"]) {
                "hello" -> {
                    nc = f["nc"] as String
                    val p = if (forgeProof) "0".repeat(64) else RemoteV2Crypto.proof(key, "srv", clientId, nc, na, sid)
                    fwd(mapOf("v" to 2, "t" to "challenge", "sid" to sid, "na" to na, "proof" to p))
                }
                "auth" -> {
                    assertEquals(RemoteV2Crypto.proof(key, "cli", clientId, nc, na, sid), f["proof"])
                    sessionKey = RemoteV2Crypto.derive(key, "session", clientId, nc, na, sid)
                    fwd(RemoteV2Crypto.sign(mapOf("v" to 2, "t" to "ready", "sid" to sid, "ttl" to JsonNumber("30.0"), "role" to "operator",
                        "modes" to listOf("manual")), sessionKey))
                }
                "req" -> {
                    assertTrue(RemoteV2Crypto.verify(f, sessionKey))
                    val seq = (f["seq"] as JsonNumber).raw.toLong()
                    assertTrue(seq > lastSeq)
                    lastSeq = seq
                    executed++
                    val body = mutableMapOf<String, Any?>("v" to 2, "t" to "res", "sid" to sid, "req" to f["req"],
                        "seq" to if (wrongSeq) seq + 1 else seq)
                    val err = failNext
                    if (err != null) { body["ok"] = false; body["error"] = err; body["holder"] = "other" }
                    else { body["ok"] = true; body["result"] = mapOf("op" to f["op"]) }
                    val signed = RemoteV2Crypto.sign(body, sessionKey)
                    fwd(if (badResponseMac) signed + ("mac" to "0".repeat(64)) else signed)
                }
            }
        }

        override fun read(timeoutMs: Long): String? = inbox.removeFirstOrNull() ?: throw RemoteV2Exception("timeout", false)
        override fun close() {}
    }

    private fun client(agent: FakeAgent) = RemoteV2Client(agent, "cli1", clock = { 1_764_345_600_000 }, nonce = { "cd".repeat(16) }, timeoutMs = 500)

    private fun opened(agent: FakeAgent): RemoteV2Client = client(agent).also {
        it.attach("ST1", "s".toByteArray())
        it.handshake(agent.key)
    }

    @Test fun attachHandshakeAndSignedRequestRoundTrip() {
        val agent = FakeAgent(key, "cli1")
        val c = opened(agent)
        assertEquals("operator", c.role)
        assertEquals(listOf("manual"), c.modes)
        @Suppress("UNCHECKED_CAST") val result = c.request("station.health") as Map<String, Any?>
        assertEquals("station.health", result["op"])
        assertTrue(agent.sent.last().contains("\"ts\":1764345600"))
        assertTrue(agent.sent.any { it.contains("\"mac\"") && it.contains("attach") })
    }

    @Test fun anAgentThatCannotProveTheKeyIsRefused() {
        val agent = FakeAgent(key, "cli1").apply { forgeProof = true }
        val c = client(agent).also { it.attach("ST1", "s".toByteArray()) }
        try { c.handshake(key); fail() } catch (e: RemoteV2Exception) { assertEquals("agent_not_authentic", e.code); assertFalse(e.authentic) }
        assertFalse(c.open)
    }

    @Test fun badResponseSignatureOrSequenceFailsClosed() {
        for (mode in 0..1) {
            val agent = FakeAgent(key, "cli1")
            val c = opened(agent)
            if (mode == 0) agent.badResponseMac = true else agent.wrongSeq = true
            try { c.request("station.ping"); fail() } catch (e: RemoteV2Exception) { assertEquals("bad_response_signature", e.code) }
        }
    }

    @Test fun agentErrorsAreAuthenticAndCarryTheHolder() {
        val agent = FakeAgent(key, "cli1")
        val c = opened(agent)
        agent.failNext = "lease_held"
        try { c.request("lease.acquire", mapOf("resource" to "rig")); fail() } catch (e: RemoteV2Exception) {
            assertEquals("lease_held", e.code); assertTrue(e.authentic); assertEquals("other", e.holder)
        }
    }

    @Test fun transmitOperationsAndUnopenedSessionsAreNeverSent() {
        val agent = FakeAgent(key, "cli1")
        val c = client(agent)
        try { c.request("station.ping"); fail() } catch (e: RemoteV2Exception) { assertEquals("not_connected", e.code) }
        c.attach("ST1", "s".toByteArray()); c.handshake(key)
        for (op in listOf("rig.ptt", "atu.tune", "amp.operate", "amp.standby", "x"))
            try { c.request(op); fail(op) } catch (e: RemoteV2Exception) { assertEquals("op_not_allowed", e.code) }
        assertEquals(0, agent.executed)
    }

    @Test fun pairingProducesTheClientKeyAndRefusesAForgedAgent() {
        val token = "0a1b2c3d.00112233445566778899aabbccddeeff"
        val (code, pairKey) = RemoteV2Crypto.pairKeyFromToken(token)
        val nc = "ncnc"
        val na = "00".repeat(16)
        fun run(forge: Boolean): ByteArray {
            val line = object : RemoteV2Line {
                val inbox = ArrayDeque<String>()
                override fun send(line: String) {
                    @Suppress("UNCHECKED_CAST") val d = (MiniJson.parse(line) as Map<String, Any?>)["d"] as Map<String, Any?>
                    assertTrue(RemoteV2Crypto.verify(d, pairKey))
                    val info = mapOf("client" to "cli1", "role" to "operator", "modes" to listOf("manual", "sat"), "expires_at" to JsonNumber("1764999999.5"))
                    val proof = if (forge) "1".repeat(64) else RemoteV2Crypto.pairProof(pairKey, code, nc, na, info)
                    inbox.add(MiniJson.encode(mapOf("t" to "fwd", "d" to info + mapOf("v" to 2, "t" to "paired", "na" to na, "proof" to proof))))
                }
                override fun read(timeoutMs: Long) = inbox.removeFirstOrNull()
                override fun close() {}
            }
            return RemoteV2Client(line, "cli1", nonce = { nc }).pair(token)
        }
        assertArrayEquals(RemoteV2Crypto.unhex("7e0a57ed5befd2ca3937be40dcab1d668f188aa8897804b9213f510569ac9ef4"), run(false))
        try { run(true); fail() } catch (e: RemoteV2Exception) { assertEquals("agent_not_authentic", e.code) }
    }

    @Test fun clientIdIsValidated() {
        try { RemoteV2Client(FakeAgent(key, "x"), "bad id!"); fail() } catch (_: IllegalArgumentException) { assertNotNull(1) }
    }
}
