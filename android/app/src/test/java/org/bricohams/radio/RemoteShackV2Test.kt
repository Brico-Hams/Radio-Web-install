package org.bricohams.radio

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

/** Shared examples of tests/fixtures/remote-auth-v2.json, also used by the desktop agent and client tests. */
private object Vectors {
    val json: JSONObject by lazy {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val file = File(dir, "tests/fixtures/remote-auth-v2.json")
            if (file.isFile) return@lazy JSONObject(file.readText())
            dir = dir.parentFile
        }
        throw IllegalStateException("tests/fixtures/remote-auth-v2.json not found")
    }
    fun text(key: String): String = json.getString(key)
    fun input(key: String): String = json.getJSONObject("input").getString(key)
}

/** Throwaway self-signed test certificates; their private keys were deleted. A1 and A2 share one key, B has another. */
private object Certs {
    private fun cert(base64: String): X509Certificate = CertificateFactory.getInstance("X.509")
        .generateCertificate(ByteArrayInputStream(Base64.getDecoder().decode(base64))) as X509Certificate
    val a1 = cert("MIIBeTCCAR6gAwIBAgIBATAKBggqhkjOPQQDAjAbMRkwFwYDVQQDDBByYWRpY29kZXgtdGVzdC1hMB4XDTI2MTIwNjA1MDYyNVoXDTI3MDEwNTA1MDYyNVowGzEZMBcGA1UEAwwQcmFkaWNvZGV4LXRlc3QtYTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABL4dJJlppivyar3r0kmMbDdU+E33HdPQFZ7l8Soj4+LCK+Bo9WWmQUpVQIgSdLurKgWovjDL7/WtPG2PE65mYvOjUzBRMB0GA1UdDgQWBBR1uG1omYCoQKr2Gw5AXMdhksosDTAfBgNVHSMEGDAWgBR1uG1omYCoQKr2Gw5AXMdhksosDTAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0kAMEYCIQDafoSykPDAGz+DjOElQDTCC/cDX1r8Qr5WfUF/okojxgIhAMsn0a0ssvx4tDYO3V9vEyd1mFQ+My4UZRYMUoPxsmlj")
    val a2 = cert("MIIBeDCCAR6gAwIBAgIBAjAKBggqhkjOPQQDAjAbMRkwFwYDVQQDDBByYWRpY29kZXgtdGVzdC1hMB4XDTI2MTIwNjA1MDYyNVoXDTI3MDIwNDA1MDYyNVowGzEZMBcGA1UEAwwQcmFkaWNvZGV4LXRlc3QtYTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABL4dJJlppivyar3r0kmMbDdU+E33HdPQFZ7l8Soj4+LCK+Bo9WWmQUpVQIgSdLurKgWovjDL7/WtPG2PE65mYvOjUzBRMB0GA1UdDgQWBBR1uG1omYCoQKr2Gw5AXMdhksosDTAfBgNVHSMEGDAWgBR1uG1omYCoQKr2Gw5AXMdhksosDTAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIBB0qfDUsaiMOxeXaegje0V5rNkRbQgQjmq6ZFWqwaxAAiEA+ziuumoNo/x1FzpS7GjTeOTumnjLsTAwlyOxnIiQOVI=")
    val b = cert("MIIBdzCCAR6gAwIBAgIBAzAKBggqhkjOPQQDAjAbMRkwFwYDVQQDDBByYWRpY29kZXgtdGVzdC1iMB4XDTI2MTIwNjA1MDYyNVoXDTI3MDEwNTA1MDYyNVowGzEZMBcGA1UEAwwQcmFkaWNvZGV4LXRlc3QtYjBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABG6mbESvaEwcObP5A+POe4cDGmaUO5U2KkzOqMRCEp9hlTu+Fu6O6IqAtQcAvm6eVdF2c1McDcx8/DqV9+hNgiujUzBRMB0GA1UdDgQWBBT/3iStd6hx/XbpxbuKvcrxIBYH1jAfBgNVHSMEGDAWgBT/3iStd6hx/XbpxbuKvcrxIBYH1jAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0cAMEQCIHGtZwdGEbU1c8sQFRHr/c1Gz1zOlwMF2VDCYkhknnxTAiByyhx8y3Kt6P/GAOsZgWyypAr+Xr0QKmgyBhPbwcCK3A==")
    val pinA = RemoteAuthV2.spkiPin(a1)
    val pinB = RemoteAuthV2.spkiPin(b)
}

/** Software keys standing in for the Android Keystore in JVM tests. */
class FakeKeys : DeviceKeys {
    val pairs = LinkedHashMap<String, KeyPair>()
    val removed = mutableListOf<String>()
    override fun create(agentId: String): ByteArray {
        val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        pairs[agentId] = pair
        return pair.public.encoded
    }
    override fun sign(agentId: String, data: ByteArray): ByteArray {
        val pair = pairs[agentId] ?: throw RemoteV2Exception("KEY_MISSING")
        return Signature.getInstance("SHA256withECDSA").run { initSign(pair.private); update(data); sign() }
    }
    override fun remove(agentId: String) { removed += agentId; pairs.remove(agentId) }
}

private fun verify(publicKey: String, message: String, signature: String): Boolean {
    val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getUrlDecoder().decode(publicKey)))
    return Signature.getInstance("SHA256withECDSA").run {
        initVerify(key); update(message.toByteArray(Charsets.UTF_8)); verify(Base64.getUrlDecoder().decode(signature))
    }
}

private val agentOne = RemoteAgentV2("agt_0123456789abcdef", "Shack", "192.168.1.20", 8443, Certs.pinA, "cl_fedcba9876543210")
private val agentTwo = RemoteAgentV2("agt_1111111111111111", "Portable", "radio.local", 9443, Certs.pinB, "cl_2222")
private const val AGENT_ONE_URL = "https://192.168.1.20:8443/"

private fun v2Link(host: String = "192.168.1.20", port: String = "8443", spki: String = Certs.pinA,
                   agent: String = Vectors.input("agentId"), invite: String = Vectors.input("inviteId"), code: String = Vectors.text("code"),
                   relay: String? = null) =
    "radicodex-remote://pair?v=2&host=$host&port=$port#spki=$spki&agent=$agent&invite=$invite&code=$code" + (relay?.let { "&relay=$it" } ?: "")

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteAuthV2Test {
    // Codex review on PR 16: the agent refuses names over 40 code points, so the client cuts them.
    @Test fun deviceNamesAreCutToTheAgentLimitWithoutSplittingCharacters() {
        assertEquals("Pixel", RemoteAuthV2.fitLabel("  Pixel  "))
        assertEquals("a".repeat(40), RemoteAuthV2.fitLabel("a".repeat(64)))
        val emoji = "\uD83D\uDCFB".repeat(41)
        val cut = RemoteAuthV2.fitLabel(emoji)
        assertEquals(40, cut.codePointCount(0, cut.length))
        assertEquals("\uD83D\uDCFB".repeat(40), cut)
    }

    @Test fun messagesAndNumberMatchTheSharedExamples() {
        val message = RemoteAuthV2.enrollMessage(Vectors.input("agentId"), Vectors.input("spki"), Vectors.input("inviteId"),
            Vectors.input("publicKey"), Vectors.input("clientNonce"))
        assertEquals(Vectors.text("enrollMessage"), message)
        assertEquals(Vectors.text("number"), RemoteAuthV2.compareNumber(message, Vectors.text("serverNonce")))
        val numbers = Vectors.json.getJSONArray("numbers")
        for (i in 0 until numbers.length()) {
            val entry = numbers.getJSONObject(i)
            assertEquals(entry.getString("number"), RemoteAuthV2.compareNumber(message, entry.getString("serverNonce")))
        }
        val key = RemoteAuthV2.decode(Vectors.text("code"))!!
        assertEquals(16, key.size)
        assertEquals(Vectors.text("proof"), RemoteAuthV2.proof(key, message))
        assertTrue(RemoteAuthV2.serverProofValid(key, message, Vectors.text("serverNonce"), Vectors.text("serverProof")))
        assertFalse(RemoteAuthV2.serverProofValid(key, message, Vectors.text("serverNonce"), Vectors.text("proof")))
        assertTrue(verify(Vectors.input("publicKey"), message, Vectors.text("enrollSignature")))
    }

    @Test fun statusAndSessionMessagesMatchTheSharedExamples() {
        val status = Vectors.json.getJSONObject("statusInput")
        val statusMessage = RemoteAuthV2.statusMessage(status.getString("inviteId"), status.getString("agentId"), status.getString("spki"),
            status.getString("clientNonce"), status.getString("serverNonce"))
        assertEquals(Vectors.text("statusMessage"), statusMessage)
        assertTrue(verify(Vectors.input("publicKey"), statusMessage, Vectors.text("statusSignature")))
        val session = Vectors.json.getJSONObject("sessionInput")
        val sessionMessage = RemoteAuthV2.sessionMessage(session.getString("challenge"), session.getString("clientId"),
            session.getString("agentId"), session.getString("spki"))
        assertEquals(Vectors.text("sessionMessage"), sessionMessage)
        assertTrue(verify(Vectors.input("publicKey"), sessionMessage, Vectors.text("sessionSignature")))
    }

    @Test fun refusesFieldsThatWouldChangeTheMessage() {
        for (bad in listOf("", "a b", "a\nb", "ñ")) {
            try { RemoteAuthV2.sessionMessage(bad, "cl_1", "agt_0123456789abcdef", Certs.pinA); fail(bad) } catch (expected: IllegalArgumentException) { }
        }
    }

    @Test fun base64urlIsCanonicalOnly() {
        assertNotNull(RemoteAuthV2.decode(Vectors.text("code")))
        assertNull(RemoteAuthV2.decode(Vectors.text("code").dropLast(1) + "x"))
        assertNull(RemoteAuthV2.decode(Vectors.text("code") + "="))
        assertNull(RemoteAuthV2.decode("ab+/"))
    }

    @Test fun renewedCertificateWithTheSameKeyIsAccepted() {
        assertNotEquals(RemoteShack.fingerprintOf(Certs.a1), RemoteShack.fingerprintOf(Certs.a2))
        assertEquals(RemoteAuthV2.spkiPin(Certs.a1), RemoteAuthV2.spkiPin(Certs.a2))
        assertNotEquals(RemoteAuthV2.spkiPin(Certs.a1), RemoteAuthV2.spkiPin(Certs.b))
        assertTrue(RemoteAuthV2.SPKI.matches(Certs.pinA))
        assertEquals("6B:74:1B:CA:30:69:3C:C9:2F:E1:33:1D:84:A9:AB:BE:CE:A7:39:41:10:74:A4:23:1F:A8:7A:24:F3:4E:3A:E0", Certs.pinA)
    }

    @Test fun sessionIsNeverGivenToAnotherOriginOrKey() {
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, "https://192.168.1.99:8443/", Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, AGENT_ONE_URL, Certs.b))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, AGENT_ONE_URL, null))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, "http://192.168.1.20:8443/", Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, "https://u@192.168.1.20:8443/", Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, "https://192.168.1.20:9443/", Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, null, Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne.copy(clientId = null, enrolment = RemoteEnrolmentV2(
            Vectors.input("inviteId"), Vectors.input("clientNonce"), Vectors.text("serverNonce"), "123456")), AGENT_ONE_URL, Certs.a1))
        assertFalse(RemoteAuthV2.mayReceiveSession(RemotePairing("192.168.1.20", 8443, "AbC-_".repeat(8) + "xyz",
            RemoteShack.fingerprintOf(Certs.a1)), AGENT_ONE_URL, Certs.a1))
        assertTrue(RemoteAuthV2.mayReceiveSession(agentOne, AGENT_ONE_URL, Certs.a1))
        assertTrue(RemoteAuthV2.mayReceiveSession(agentOne, "https://192.168.1.20:8443/index.html", Certs.a2))
        assertEquals("https://192.168.1.20:8443/#v=2", agentOne.consoleUrl)
        assertFalse(agentOne.consoleUrl.contains("token"))
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteLinkV2Test {
    @Test fun parsesAnInvitation() {
        val link = RemoteLinkV2.parse(" ${v2Link()} ")!!
        assertEquals("192.168.1.20", link.host)
        assertEquals(8443, link.port)
        assertEquals(Certs.pinA, link.spki)
        assertEquals(Vectors.input("agentId"), link.agentId)
        assertEquals(Vectors.input("inviteId"), link.inviteId)
        assertEquals("radio.local", RemoteLinkV2.parse(v2Link(host = "Radio.Local"))!!.host)
        for (host in listOf("10.0.0.1", "172.16.0.1", "172.31.255.254")) assertNotNull(host, RemoteLinkV2.parse(v2Link(host = host)))
    }

    @Test fun v2LinksRefuseVpnNamesAddressesAndRelay() {
        for (host in listOf("100.64.0.5", "shack.ts.net", "8.8.8.8", "relay.example.org", "127.0.0.1", "172.32.0.1", "010.0.0.1", ".local"))
            assertNull(host, RemoteLinkV2.parse(v2Link(host = host)))
        assertNull(RemoteLinkV2.parse("radicodex-remote://pair?v=2&relay=https%3A%2F%2Frelay.example.org&station=abc#spki=${Certs.pinA}"))
    }

    @Test fun parsesTheOptionalRelayLikeTheDesktopClient() {
        assertNull(RemoteLinkV2.parse(v2Link())!!.relay)
        assertEquals("relay.example.org:443", RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!.relay)
        assertEquals("relay.example.org:8443", RemoteLinkV2.parse(v2Link(relay = "Relay.Example.org:8443"))!!.relay)
        assertEquals("203.0.113.9:65535", RemoteLinkV2.parse(v2Link(relay = "203.0.113.9:65535"))!!.relay)
        assertEquals("r.example.org:443", RemoteLinkV2.parse(v2Link().replace("#spki", "#relay=r.example.org&spki"))!!.relay)
        for (bad in listOf("", "a:0", "a:65536", "a:08080", "a:1:2", "1.2.3", "999.1.1.1", "bad_host", "https%3A%2F%2Fr.example", "a/b", "-a.example", "x".repeat(254)))
            assertNull(bad, RemoteLinkV2.parse(v2Link(relay = bad)))
        assertNull(RemoteLinkV2.parse(v2Link(relay = "a.example") + "&relay=b.example"))
        assertNull(RemoteLinkV2.parse(v2Link().replace("&port=8443", "&port=8443&relay=a.example")))
        assertFalse(RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!.toString().contains(Vectors.text("code")))
    }

    @Test fun refusesMalformedInvitations() {
        for (port in listOf("4532", "4533", "0", "65536", "08443", "")) assertNull(port, RemoteLinkV2.parse(v2Link(port = port)))
        assertNull(RemoteLinkV2.parse(v2Link(spki = Certs.pinA.lowercase())))
        assertNull(RemoteLinkV2.parse(v2Link(agent = "agt_0123")))
        assertNull(RemoteLinkV2.parse(v2Link(invite = "inv_XYZ")))
        assertNull(RemoteLinkV2.parse(v2Link(code = Vectors.text("code").dropLast(1))))
        assertNull(RemoteLinkV2.parse(v2Link(code = Vectors.text("code").dropLast(1) + "x")))
        assertNull(RemoteLinkV2.parse(v2Link().replace("v=2", "v=3")))
        assertNull(RemoteLinkV2.parse(v2Link() + "&code=" + Vectors.text("code")))
        assertNull(RemoteLinkV2.parse(v2Link() + "#x"))
        assertNull(RemoteLinkV2.parse(v2Link().replace("#", "&")))
        assertNull(RemoteLinkV2.parse(v2Link() + "&x=1"))
        assertNull(RemoteLinkV2.parse(v2Link() + "a".repeat(1024)))
    }

    @Test fun oldLinksStillParseTheOldWay() {
        val token = "AbC-_".repeat(8) + "xyz"
        val fp = RemoteShack.fingerprintOf(Certs.a1)
        assertNull(RemoteLinkV2.parse("radicodex-remote://pair?host=192.168.1.20&port=8443#token=$token&fp=$fp"))
        assertTrue(RemoteShack.parseAny("radicodex-remote://pair?host=192.168.1.20&port=8443#token=$token&fp=$fp") is RemotePairing)
        assertNull(RemoteShack.parseAny(v2Link()))
    }

    @Test fun theCodeIsNeverShown() {
        val code = Vectors.text("code")
        val link = RemoteLinkV2.parse(v2Link())!!
        assertFalse(link.toString().contains(code))
        assertFalse(agentOne.toString().contains("cl_fedcba9876543210"))
        val pending = RemoteAgentV2(agentOne.agentId, "Shack", "192.168.1.20", 8443, Certs.pinA, null,
            RemoteEnrolmentV2(Vectors.input("inviteId"), Vectors.input("clientNonce"), Vectors.text("serverNonce"), "642041"))
        assertFalse(pending.toString().contains(code))
        assertFalse(RemoteV2Exception("SERVER_PROOF_INVALID").message!!.contains(code))
    }
}

/** A fake v2 agent: checks the proof and the signature like the real one and answers with a configurable twist. */
private class FakeAgent(private val code: ByteArray, var mode: String = "ok") : RemoteTransportV2 {
    val paths = mutableListOf<String>()
    val bodies = mutableListOf<String>()
    var publicKey: String? = null
    var released = 200
    var statusAnswer: Pair<Int, JSONObject?> = 200 to JSONObject().put("state", "active").put("clientId", "cl_abc")
    private val serverNonce = Vectors.text("serverNonce")

    override fun post(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2 {
        paths += path
        bodies += body?.toString() ?: ""
        if (mode == "pin") throw RemotePinMismatch()
        if (mode == "down") throw IOException("down")
        return when (path) {
            "/api/v2/enroll/start" -> {
                val key = body!!.getString("publicKey")
                publicKey = key
                val message = RemoteAuthV2.enrollMessage(Vectors.input("agentId"), spki, body.getString("inviteId"), key, body.getString("clientNonce"))
                if (body.getString("proof") != RemoteAuthV2.proof(code, message)) return RemoteReplyV2(403, null)
                if (!verify(key, message, body.getString("signature"))) return RemoteReplyV2(403, null)
                if (mode == "refuse") return RemoteReplyV2(403, null)
                val proofKey = if (mode == "badProof") ByteArray(16) else code
                val serverProof = Base64.getUrlEncoder().withoutPadding().encodeToString(
                    javax.crypto.Mac.getInstance("HmacSHA256").run {
                        init(javax.crypto.spec.SecretKeySpec(proofKey, "HmacSHA256")); doFinal("server\n$message\n$serverNonce".toByteArray())
                    })
                // Even with a wrong proof the number is right: only the proof may stop the enrolment.
                RemoteReplyV2(200, JSONObject().put("serverNonce", serverNonce).put("serverProof", serverProof)
                    .put("number", RemoteAuthV2.compareNumber(message, serverNonce)))
            }
            "/api/v2/enroll/status" -> RemoteReplyV2(statusAnswer.first, statusAnswer.second)
            "/api/v2/session/challenge" -> RemoteReplyV2(200, JSONObject().put("challenge", Vectors.json.getJSONObject("sessionInput").getString("challenge")))
            "/api/v2/session" -> {
                val message = RemoteAuthV2.sessionMessage(body!!.getString("challenge"), body.getString("clientId"), Vectors.input("agentId"), spki)
                if (publicKey != null && !verify(publicKey!!, message, body.getString("signature"))) RemoteReplyV2(403, null)
                else RemoteReplyV2(200, JSONObject().put("token", "s".repeat(43)).put("expiresInMs", 600_000))
            }
            "/api/v2/control/release" -> RemoteReplyV2(released, null)
            else -> RemoteReplyV2(404, null)
        }
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteClientV2Test {
    private val code = RemoteAuthV2.decode(Vectors.text("code"))!!
    private val link get() = RemoteLinkV2.parse(v2Link())!!

    @Test fun enrolsChecksApprovalAndOpensASession() {
        val keys = FakeKeys()
        val agent = FakeAgent(code)
        val client = RemoteClientV2(keys, agent)
        val pending = client.enroll(link, "Phone")
        assertFalse(pending.active)
        assertEquals(6, pending.enrolment!!.number.length)
        assertTrue(keys.pairs.containsKey(link.agentId))
        assertFalse(agent.bodies.joinToString().contains(Vectors.text("code")))
        val state = client.enrollState(pending) as RemoteEnrolStateV2.Active
        assertEquals("cl_abc", state.agent.clientId)
        assertNull(state.agent.enrolment)
        val session = client.openSession(state.agent)
        assertEquals(600_000L, session.expiresInMs)
        assertEquals(listOf("/api/v2/enroll/start", "/api/v2/enroll/status", "/api/v2/session/challenge", "/api/v2/session"), agent.paths)
    }

    @Test fun aFailedServerProofCancelsTheEnrolmentAndDeletesTheKey() {
        val keys = FakeKeys()
        val client = RemoteClientV2(keys, FakeAgent(code, "badProof"))
        try { client.enroll(link, "Phone"); fail() } catch (error: RemoteV2Exception) { assertEquals("SERVER_PROOF_INVALID", error.code) }
        assertTrue(keys.pairs.isEmpty())
        assertEquals(listOf(link.agentId, link.agentId), keys.removed)
    }

    @Test fun anyOtherEnrolmentFailureAlsoDeletesTheKey() {
        for (mode in listOf("refuse", "pin", "down")) {
            val keys = FakeKeys()
            try { RemoteClientV2(keys, FakeAgent(code, mode)).enroll(link, "Phone"); fail(mode) } catch (expected: Exception) { }
            assertTrue(mode, keys.pairs.isEmpty())
        }
    }

    @Test fun onlyTheUniformRefusalEndsAPendingEnrolment() {
        val keys = FakeKeys()
        val agent = FakeAgent(code)
        val client = RemoteClientV2(keys, agent)
        val pending = client.enroll(link, "Phone")
        agent.statusAnswer = 429 to null
        assertEquals(RemoteEnrolStateV2.Pending, client.enrollState(pending))
        agent.statusAnswer = 500 to null
        assertEquals(RemoteEnrolStateV2.Pending, client.enrollState(pending))
        agent.statusAnswer = 200 to JSONObject().put("state", "pending")
        assertEquals(RemoteEnrolStateV2.Pending, client.enrollState(pending))
        agent.statusAnswer = 403 to null
        assertEquals(RemoteEnrolStateV2.Rejected, client.enrollState(pending))
        agent.statusAnswer = 200 to JSONObject().put("state", "active").put("clientId", "bad id")
        try { client.enrollState(pending); fail() } catch (error: RemoteV2Exception) { assertEquals("AGENT_REPLY_INVALID", error.code) }
    }

    @Test fun anotherStationOpensOnlyAfterTheAgentReleasedTheRadio() {
        val keys = FakeKeys().apply { create(agentOne.agentId) }
        val agent = FakeAgent(code)
        val client = RemoteClientV2(keys, agent)
        assertTrue(client.mayOpen(null, agentTwo))
        assertTrue(client.mayOpen(agentOne, agentOne.copy(host = "192.168.1.21")))
        assertTrue(agent.paths.isEmpty())
        assertTrue(client.mayOpen(agentOne, agentTwo))
        assertEquals("/api/v2/control/release", agent.paths.last())
        agent.released = 409
        assertFalse(client.mayOpen(agentOne, agentTwo))
        assertFalse(client.mayOpen(agentOne, RemotePairing("192.168.1.30", 8443, "AbC-_".repeat(8) + "xyz", RemoteShack.fingerprintOf(Certs.b))))
        agent.mode = "down"
        assertFalse(client.mayOpen(agentOne, agentTwo))
    }

    @Test fun aLateSessionAnswerForAnotherTargetIsDropped() {
        val gate = RemoteSessionGate()
        val ticket = gate.begin(agentOne)
        assertTrue(gate.accept(ticket, agentOne))
        val renewal = gate.begin(agentOne)
        assertFalse(gate.accept(ticket, agentOne))
        assertFalse(gate.accept(renewal, agentTwo))
        gate.cancel()
        assertFalse(gate.accept(renewal, agentOne))
    }
    @Test fun theStationTellsTheRelayItUsesNow() {
        val agent = agentOne.copy(relay = null)
        assertEquals("relay.example.org:443", RemoteSessionV2("t", 1, true, "relay.example.org:443").applied(agent).relay)
        assertNull(RemoteSessionV2("t", 1, true, null).applied(agent.copy(relay = "old.example.org:443")).relay)
        assertEquals("an older station says nothing", "old.example.org:443", RemoteSessionV2("t", 1).applied(agent.copy(relay = "old.example.org:443")).relay)
    }
    @Test fun aLanHostThatCannotBeReachedFallsBackToTheRelay() {
        val keys = FakeKeys()
        val agent = FakeAgent(code)
        val lan = mutableListOf<Int>()
        val relayCalls = mutableListOf<String>()
        val down = object : RemoteTransportV2 {
            override fun post(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?): RemoteReplyV2 = throw java.net.ConnectException("no route")
            override fun postWithin(host: String, port: Int, spki: String, path: String, body: JSONObject?, bearer: String?, connectTimeoutMs: Int): RemoteReplyV2 {
                lan += connectTimeoutMs
                throw java.net.SocketTimeoutException("failed to connect to /192.168.1.20 (port 8443) after $connectTimeoutMs ms")
            }
        }
        val relay = RemoteRelayTransportV2 { address, agentId, spki, path, body, bearer ->
            relayCalls += "$address $agentId"
            agent.post("relay", 443, spki, path, body, bearer)
        }
        val client = RemoteClientV2(keys, down, relayTransport = relay)
        val pending = client.enroll(RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!, "Phone")
        assertEquals("relay.example.org:443", pending.relay)
        assertEquals("192.168.1.20", pending.host)
        val active = (client.enrollState(pending) as RemoteEnrolStateV2.Active).agent
        assertEquals("relay.example.org:443", active.relay)
        assertEquals(600_000L, client.openSession(active).expiresInMs)
        assertTrue(lan.isNotEmpty() && lan.all { it == 1_500 })
        assertEquals(setOf("relay.example.org:443 ${link.agentId}"), relayCalls.toSet())
        assertFalse(relayCalls.joinToString().contains(Vectors.text("code")))
    }

    @Test fun aWrongKeyOnTheLanOrNoSavedRelayNeverUsesTheRelay() {
        var relayCalls = 0
        val relay = RemoteRelayTransportV2 { _, _, _, _, _, _ -> relayCalls += 1; RemoteReplyV2(200, null) }
        try { RemoteClientV2(FakeKeys(), FakeAgent(code, "pin"), relayTransport = relay).enroll(RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!, "Phone"); fail() }
        catch (expected: RemotePinMismatch) { }
        val offline = RemoteTransportV2 { _, _, _, _, _, _ -> throw java.net.ConnectException("down") }
        try { RemoteClientV2(FakeKeys(), offline, relayTransport = relay).enroll(link, "Phone"); fail() } catch (expected: java.net.ConnectException) { }
        // A refused handshake or a lost answer is not a connection that never opened.
        val lost = RemoteTransportV2 { _, _, _, _, _, _ -> throw java.net.SocketTimeoutException("Read timed out") }
        try { RemoteClientV2(FakeKeys(), lost, relayTransport = relay).enroll(RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!, "Phone"); fail() }
        catch (expected: java.net.SocketTimeoutException) { }
        assertEquals(0, relayCalls)
    }

    @Test fun aRelayThatAnswersWithAnotherKeyFailsBeforeAnyNumberIsShown() {
        val keys = FakeKeys()
        val down = RemoteTransportV2 { _, _, _, _, _, _ -> throw java.net.ConnectException("down") }
        val impostor = RemoteRelayTransportV2 { _, _, _, _, _, _ -> throw RemotePinMismatch() }
        try { RemoteClientV2(keys, down, relayTransport = impostor).enroll(RemoteLinkV2.parse(v2Link(relay = "relay.example.org"))!!, "Phone"); fail() }
        catch (expected: RemotePinMismatch) { }
        assertTrue(keys.pairs.isEmpty())
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteShackStoreV2Test {
    private val token = "AbC-_".repeat(8) + "xyz"
    private val legacyDirect = RemotePairing("192.168.1.20", 8443, token, RemoteShack.fingerprintOf(Certs.a1))
    private val context: android.content.Context get() = RuntimeEnvironment.getApplication()
    private fun stations() = context.getSharedPreferences("remote-shack-v2", android.content.Context.MODE_PRIVATE)

    @Before fun clean() {
        RemoteShackStore.clear(context)
        stations().edit().clear().commit()
    }

    @Test fun theRelayIsKeptWithTheStationAndNeverReplacesItsHost() {
        val viaRelay = agentOne.copy(relay = "relay.example.org:443")
        RemoteShackStore.put(context, viaRelay)
        assertEquals(listOf(viaRelay), RemoteShackStore.agents(context))
        assertEquals("192.168.1.20", RemoteShackStore.agents(context)[0].host)
        assertEquals("https://192.168.1.20:8443/#v=2", viaRelay.consoleUrl)
        assertFalse(RemoteAuthV2.valid(agentOne.copy(relay = "bad host")))
        assertFalse(RemoteAuthV2.valid(agentOne.copy(relay = "Relay.example.org")))
    }

    @Test fun theAgentHoldingTheControlSurvivesARestartUntilItIsReleased() {
        RemoteShackStore.put(context, agentOne)
        assertNull(RemoteShackStore.controlHolder(context))
        RemoteShackStore.setControlHolder(context, agentOne.agentId)
        assertEquals(agentOne.agentId, RemoteShackStore.controlHolder(context))
        RemoteShackStore.setControlHolder(context, null)
        assertNull(RemoteShackStore.controlHolder(context))
        // A holder that is no longer a saved station is forgotten.
        RemoteShackStore.setControlHolder(context, agentTwo.agentId)
        assertNull(RemoteShackStore.controlHolder(context))
    }

    @Test fun savingAnotherStationKeepsTheOldOnes() {
        RemoteShackStore.save(context, legacyDirect)
        RemoteShackStore.put(context, agentOne); RemoteShackStore.put(context, agentTwo)
        assertEquals(listOf(legacyDirect, agentOne, agentTwo), RemoteShackStore.all(context))
        RemoteShackStore.remove(context, agentOne)
        assertEquals(listOf(legacyDirect, agentTwo), RemoteShackStore.all(context))
        RemoteShackStore.remove(context, legacyDirect)
        assertEquals(listOf<RemoteTarget>(agentTwo), RemoteShackStore.all(context))
    }

    @Test fun aRelayStationStaysNextToV2Stations() {
        val relay = RemoteRelay("https://relay.example.org", "abc", token)
        RemoteShackStore.put(context, relay)
        RemoteShackStore.put(context, agentTwo)
        assertEquals(listOf(relay, agentTwo), RemoteShackStore.all(context))
        assertEquals(relay, RemoteShackStore.load(context))
    }

    @Test fun aDamagedEntryDoesNotEraseTheOthers() {
        RemoteShackStore.put(context, agentOne)
        RemoteShackStore.put(context, agentTwo)
        stations().edit().putString(agentOne.agentId, "{not json").putString("agt_2222222222222222", "{\"order\":3,\"host\":\"8.8.8.8\"}").commit()
        assertEquals(listOf(agentTwo), RemoteShackStore.agents(context))
        assertTrue(stations().contains(agentOne.agentId))
    }

    @Test fun changingTheAddressKeepsTheKeyPinAndApproval() {
        RemoteShackStore.put(context, agentOne)
        RemoteShackStore.put(context, agentTwo)
        val moved = agentOne.copy(host = "192.168.1.77", port = 9000)
        RemoteShackStore.put(context, moved)
        assertEquals(listOf(moved, agentTwo), RemoteShackStore.agents(context))
        assertEquals(agentOne.spki, RemoteShackStore.agents(context).first().spki)
        assertEquals(agentOne.clientId, RemoteShackStore.agents(context).first().clientId)
    }

    @Test fun pendingEnrolmentsKeepNoSecret() {
        val pending = RemoteAgentV2(agentOne.agentId, "Shack", "192.168.1.20", 8443, Certs.pinA, null,
            RemoteEnrolmentV2(Vectors.input("inviteId"), Vectors.input("clientNonce"), Vectors.text("serverNonce"), "642041"))
        RemoteShackStore.put(context, pending)
        assertEquals(listOf(pending), RemoteShackStore.agents(context))
        val saved = stations().all.values.joinToString()
        assertFalse(saved.contains(Vectors.text("code")))
    }

    @Test fun forgettingAStationDeletesItsKey() {
        val keys = FakeKeys().apply { create(agentOne.agentId); create(agentTwo.agentId) }
        RemoteShackStore.put(context, agentOne)
        RemoteShackStore.put(context, agentTwo)
        assertTrue(RemoteStationsV2.forget(context, keys, agentOne))
        assertEquals(listOf(agentOne.agentId), keys.removed)
        assertEquals(listOf(agentTwo), RemoteShackStore.agents(context))
        assertTrue(keys.pairs.containsKey(agentTwo.agentId))
    }

    @Test fun refusesInvalidStations() {
        for (bad in listOf(agentOne.copy(host = "8.8.8.8"), agentOne.copy(port = 4532), agentOne.copy(spki = "AA"),
            agentOne.copy(agentId = "agt_1"), agentOne.copy(clientId = null), agentOne.copy(name = "")))
            try { RemoteShackStore.put(context, bad); fail(bad.toString()) } catch (expected: IllegalArgumentException) { }
        assertTrue(RemoteShackStore.agents(context).isEmpty())
    }
}

/** A real TLS server on 127.0.0.1 with a test-only key. It records every request byte it receives after the handshake. */
private class TlsTestServer(private val status: Int = 200, private val extraHeaders: String = "") : AutoCloseable {
    companion object {
        const val KEY = "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQguEnPYS5kOFw3bM3MnoiEDu80CM9j1yuDkVq54+YZIKChRANCAAQnfo1/fXDJsCFxx8NcAMOZZxFpCfMHcDV1iDfiBck/BKAvzIJTd91NgW5lxlv3mzY0fDSFqmskZp1MWFQN06It"
        const val CERT = "MIIBgzCCASigAwIBAgIBCTAKBggqhkjOPQQDAjAgMR4wHAYDVQQDDBVyYWRpY29kZXgtdGVzdC1zZXJ2ZXIwHhcNMjYxMjA2MDUzOTM5WhcNMzYxMjAzMDUzOTM5WjAgMR4wHAYDVQQDDBVyYWRpY29kZXgtdGVzdC1zZXJ2ZXIwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAAQnfo1/fXDJsCFxx8NcAMOZZxFpCfMHcDV1iDfiBck/BKAvzIJTd91NgW5lxlv3mzY0fDSFqmskZp1MWFQN06Ito1MwUTAdBgNVHQ4EFgQUfml6R+KPu1mQzE+qhEVQ0tn1eCYwHwYDVR0jBBgwFoAUfml6R+KPu1mQzE+qhEVQ0tn1eCYwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjOPQQDAgNJADBGAiEA/l7cnkGpFX9NRxGR43a7+Q5dHCGwILh4c5smz/qixX4CIQCtQV6YZP/VPEbsT8W3uEdf3fUxKYcadk/tYxHuJPmiRA=="
        val cert: X509Certificate = CertificateFactory.getInstance("X.509")
            .generateCertificate(ByteArrayInputStream(Base64.getDecoder().decode(CERT))) as X509Certificate
        val pin: String = RemoteAuthV2.spkiPin(cert)
    }
    val received = java.util.Collections.synchronizedList(mutableListOf<String>())
    /** Every server-side failure, so a broken test server never passes for a refused client. */
    val errors = java.util.Collections.synchronizedList(mutableListOf<String>())
    private val socket: javax.net.ssl.SSLServerSocket
    val port: Int get() = socket.localPort

    init {
        val key = KeyFactory.getInstance("EC").generatePrivate(java.security.spec.PKCS8EncodedKeySpec(Base64.getDecoder().decode(KEY)))
        // The JDK's own TLS on the server side, whatever provider the test sandbox installs for the client.
        val store = java.security.KeyStore.getInstance("PKCS12", "SUN").apply { load(null); setKeyEntry("k", key, "test".toCharArray(), arrayOf(cert)) }
        val managers = javax.net.ssl.KeyManagerFactory.getInstance("SunX509", "SunJSSE").apply { init(store, "test".toCharArray()) }
        val context = javax.net.ssl.SSLContext.getInstance("TLS", "SunJSSE").apply { init(managers.keyManagers, null, null) }
        socket = context.serverSocketFactory.createServerSocket(0, 5, java.net.InetAddress.getByName("127.0.0.1")) as javax.net.ssl.SSLServerSocket
        Thread {
            while (!socket.isClosed) {
                val client = try { socket.accept() as javax.net.ssl.SSLSocket } catch (error: IOException) { break }
                try {
                    client.soTimeout = 5_000
                    val input = client.inputStream
                    val head = StringBuilder()
                    while (!head.endsWith("\r\n\r\n")) { val b = input.read(); if (b < 0) break; head.append(b.toChar()) }
                    val length = Regex("(?i)content-length: *(\\d+)").find(head)?.groupValues?.get(1)?.toInt() ?: 0
                    val body = ByteArray(length).also { var read = 0; while (read < length) { val n = input.read(it, read, length - read); if (n < 0) break; read += n } }
                    if (head.isNotEmpty()) received += head.toString() + String(body)
                    val reply = "{\"ok\":true}"
                    client.outputStream.write(("HTTP/1.1 $status X\r\nContent-Type: application/json\r\n$extraHeaders" +
                        "Content-Length: ${reply.length}\r\nConnection: close\r\n\r\n$reply").toByteArray())
                    client.outputStream.flush()
                } catch (error: IOException) {
                    // A refused handshake ends here, before any request byte.
                    errors += "${error.javaClass.simpleName}: ${error.message}"
                } finally { try { client.close() } catch (error: IOException) { } }
            }
        }.apply { isDaemon = true; start() }
    }

    override fun close() = socket.close()
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
@org.robolectric.annotation.ConscryptMode(org.robolectric.annotation.ConscryptMode.Mode.OFF)
class PinnedHttpsV2Test {
    @Test fun sendsOnlyToThePinnedKey() {
        TlsTestServer().use { server ->
            assertTrue(server.errors.toString(), server.errors.isEmpty())
            val reply = try {
                PinnedHttpsV2.post("127.0.0.1", server.port, TlsTestServer.pin, "/api/v2/session", JSONObject().put("a", 1), "s".repeat(43))
            } catch (error: IOException) { throw AssertionError("server: ${server.errors}", error) }
            assertEquals(200, reply.status)
            assertEquals(true, reply.json!!.getBoolean("ok"))
            assertEquals(1, server.received.size)
            assertTrue(server.received[0].startsWith("POST /api/v2/session HTTP/1.1"))
            assertTrue(server.received[0].contains("Authorization: Bearer " + "s".repeat(43)))
            assertTrue(server.received[0].endsWith("{\"a\":1}"))
        }
    }

    @Test fun anotherKeySendsNotOneByte() {
        TlsTestServer().use { server ->
            // The right pin works on this server first, so the refusal below is the pin and nothing else.
            assertEquals(200, PinnedHttpsV2.post("127.0.0.1", server.port, TlsTestServer.pin, "/api/v2/ping", null, null).status)
            server.received.clear()
            try {
                PinnedHttpsV2.post("127.0.0.1", server.port, Certs.pinA, "/api/v2/session", JSONObject().put("secret", "x"), "s".repeat(43))
                fail()
            } catch (expected: RemotePinMismatch) { }
            Thread.sleep(200)
            assertTrue(server.received.isEmpty())
        }
    }

    @Test fun redirectsAreNotFollowed() {
        TlsTestServer(302, "Location: https://example.org/\r\n").use { server ->
            assertEquals(server.errors.toString(), 302, PinnedHttpsV2.post("127.0.0.1", server.port, TlsTestServer.pin, "/api/v2/session", null, null).status)
            assertEquals(1, server.received.size)
        }
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
@org.robolectric.annotation.ConscryptMode(org.robolectric.annotation.ConscryptMode.Mode.OFF)
class PinnedRelayHttpsV2Test {
    /** A relay on 127.0.0.1: answers the tunnel upgrade, then copies bytes to `target` without looking at them. */
    private class TestRelay(private val target: Int, private val reply: String = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: radicodex-tunnel/1\r\nConnection: Upgrade\r\n\r\n") : AutoCloseable {
        private val server = java.net.ServerSocket(0, 5, java.net.InetAddress.getByName("127.0.0.1"))
        val port: Int get() = server.localPort
        val heads = java.util.Collections.synchronizedList(mutableListOf<String>())
        init {
            Thread {
                while (!server.isClosed) {
                    val client = try { server.accept() } catch (error: IOException) { break }
                    Thread {
                        try {
                            val head = StringBuilder()
                            while (!head.endsWith("\r\n\r\n")) { val b = client.getInputStream().read(); if (b < 0) break; head.append(b.toChar()) }
                            heads += head.toString()
                            client.getOutputStream().write(reply.toByteArray()); client.getOutputStream().flush()
                            if (!reply.startsWith("HTTP/1.1 101")) return@Thread
                            val upstream = java.net.Socket("127.0.0.1", target)
                            Thread { try { client.getInputStream().copyTo(upstream.getOutputStream()) } catch (error: IOException) { } finally { upstream.close() } }.apply { isDaemon = true; start() }
                            upstream.getInputStream().copyTo(client.getOutputStream())
                        } catch (error: IOException) { } finally { try { client.close() } catch (error: IOException) { } }
                    }.apply { isDaemon = true; start() }
                }
            }.apply { isDaemon = true; start() }
        }
        override fun close() = server.close()
    }

    private val agentId = "agt_0123456789abcdef"

    @Test fun talksToThePinnedStationInsideTheTunnel() {
        TlsTestServer().use { station -> TestRelay(station.port).use { relay ->
            val reply = PinnedRelayHttpsV2(allowLoopback = true).post("127.0.0.1:${relay.port}", agentId, TlsTestServer.pin, "/api/v2/session", JSONObject().put("a", 1), "s".repeat(43))
            assertEquals(station.errors.toString(), 200, reply.status)
            assertEquals(true, reply.json!!.getBoolean("ok"))
            assertTrue(relay.heads[0].startsWith("GET /connect/$agentId HTTP/1.1"))
            assertFalse(relay.heads[0].contains("s".repeat(43)))
            assertTrue(station.received[0].startsWith("POST /api/v2/session HTTP/1.1"))
        } }
    }

    @Test fun aRelayForwardingToAnotherKeyGetsNotOneRequestByte() {
        TlsTestServer().use { station -> TestRelay(station.port).use { relay ->
            try {
                PinnedRelayHttpsV2(allowLoopback = true).post("127.0.0.1:${relay.port}", agentId, Certs.pinA, "/api/v2/enroll/start", JSONObject().put("secret", "x"), null)
                fail()
            } catch (expected: RemotePinMismatch) { }
            Thread.sleep(200)
            assertTrue(station.received.isEmpty())
        } }
    }

    @Test fun aRelayThatDoesNotUpgradeIsRefused() {
        TlsTestServer().use { station -> TestRelay(station.port, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n").use { relay ->
            try {
                PinnedRelayHttpsV2(allowLoopback = true).post("127.0.0.1:${relay.port}", agentId, TlsTestServer.pin, "/api/v2/session", null, null)
                fail()
            } catch (expected: IOException) { }
            assertTrue(station.received.isEmpty())
        } }
    }

    @Test fun aLoopbackRelayNeedsTheTestSwitchAndTheAddressIsStrict() {
        for (bad in listOf("Relay.example.org:443", "relay.example.org:0", "relay.example.org:443:1", "")) {
            try { PinnedRelayHttpsV2(allowLoopback = true).post(bad, agentId, TlsTestServer.pin, "/x", null, null); fail(bad) } catch (expected: IOException) { }
        }
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteShackV2ScreenRulesTest {
    @Test fun aCertificateErrorIsSkippedOnlyForTheAgentsOwnKeyAndOrigin() {
        assertTrue(RemoteAuthV2.maySkipCertificateError(agentOne, AGENT_ONE_URL, Certs.a1))
        assertTrue(RemoteAuthV2.maySkipCertificateError(agentOne, AGENT_ONE_URL, Certs.a2))
        assertFalse(RemoteAuthV2.maySkipCertificateError(agentOne, AGENT_ONE_URL, Certs.b))
        assertFalse(RemoteAuthV2.maySkipCertificateError(agentOne, AGENT_ONE_URL, null))
        assertFalse(RemoteAuthV2.maySkipCertificateError(agentOne, "https://192.168.1.21:8443/", Certs.a1))
        assertFalse(RemoteAuthV2.maySkipCertificateError(agentOne, "http://192.168.1.20:8443/", Certs.a1))
    }

    @Test fun aChangedCertificateBetweenTheAppAndThePageGetsNoSession() {
        // The native connection checked key A; the page then shows key B: the session stays in the app.
        assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, AGENT_ONE_URL, Certs.b))
    }

    @Test fun reachingTheAgentClearsTheWaitAndARefusalNeverStartsIt() {
        var time = 1_000L
        val hold = RemoteControlHold { time }
        assertFalse(hold.releaseFailed(agentOne.agentId))
        time += RemoteControlHold.CONTROL_EXPIRY_MS - 1
        // The agent answered (for example a 503): the wait starts over instead of running out.
        assertFalse(hold.releaseFailed(agentOne.agentId, reached = true))
        time += 1
        assertFalse(hold.releaseFailed(agentOne.agentId))
        time += RemoteControlHold.CONTROL_EXPIRY_MS
        assertFalse(hold.releaseFailed(agentOne.agentId, reached = true))
    }

    @Test fun anUnreachableAgentReleasesTheSwitchAfterTheExpiryTime() {
        var time = 1_000L
        val hold = RemoteControlHold { time }
        assertFalse(hold.releaseFailed(agentOne.agentId))
        time += RemoteControlHold.CONTROL_EXPIRY_MS - 1
        assertFalse(hold.releaseFailed(agentOne.agentId))
        time += 1
        assertTrue(hold.releaseFailed(agentOne.agentId))
        assertFalse(hold.releaseFailed(agentTwo.agentId))
        hold.clear()
        assertFalse(hold.releaseFailed(agentTwo.agentId))
    }

    @Test fun aStationNameIsALabelThatSurvivesANewAddress() {
        val agent = agentOne.copy(name = agentOne.host)
        assertEquals(agent.hostPort, agent.title)
        assertEquals("10.0.0.9:8443", agent.moved("10.0.0.9", 8443).title)
        val named = agent.renamed("  Casa  ")
        assertEquals("Casa (${agent.hostPort})", named.title)
        assertEquals("Casa (10.0.0.9:8443)", named.moved("10.0.0.9", 8443).title)
        assertEquals(agent, named.renamed("   "))
        assertTrue(RemoteAuthV2.valid(agent.renamed("x".repeat(200))))
    }
}
