package org.bricohams.radio

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/** P-256 keys in the Android Keystore, one per agent: signing only, never exportable, deleted with the station. */
class AndroidKeystoreKeys : DeviceKeys {
    private companion object {
        const val PROVIDER = "AndroidKeyStore"
        const val PREFIX = "radicodex-remote-"
    }

    private fun alias(agentId: String): String {
        require(RemoteAuthV2.AGENT_ID.matches(agentId)) { "agent" }
        return PREFIX + agentId
    }

    private fun store(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

    override fun create(agentId: String): ByteArray {
        val spec = KeyGenParameterSpec.Builder(alias(agentId), KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .build()
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
        generator.initialize(spec)
        return generator.generateKeyPair().public.encoded
    }

    override fun sign(agentId: String, data: ByteArray): ByteArray {
        val key = store().getKey(alias(agentId), null) as? PrivateKey ?: throw RemoteV2Exception("KEY_MISSING")
        return Signature.getInstance("SHA256withECDSA").run { initSign(key); update(data); sign() }
    }

    override fun remove(agentId: String) {
        val keys = store()
        val name = alias(agentId)
        if (keys.containsAlias(name)) keys.deleteEntry(name)
    }
}
