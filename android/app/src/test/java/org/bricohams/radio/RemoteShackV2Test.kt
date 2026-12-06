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
                   agent: String = Vectors.input("agentId"), invite: String = Vectors.input("inviteId"), code: String = Vectors.text("code")) =
    "radicodex-remote://pair?v=2&host=$host&port=$port#spki=$spki&agent=$agent&invite=$invite&code=$code"

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class RemoteAuthV2Test {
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
