package org.bricohams.radio

import android.os.Build
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/** Verifies one Ed25519 signature with a platform provider; returns null when the provider cannot be used. */
fun interface PlatformEd25519 {
    fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean?
}

/** Default platform verifier: the java.security Ed25519 provider that Android ships from API 33. */
object JcaEd25519 : PlatformEd25519 {
    // DER SubjectPublicKeyInfo prefix of an Ed25519 key (RFC 8410): SEQUENCE { OID 1.3.101.112, BIT STRING(32) }.
    private val SPKI_PREFIX = byteArrayOf(0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00)

    override fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean? = try {
        val key = KeyFactory.getInstance("Ed25519").generatePublic(X509EncodedKeySpec(SPKI_PREFIX + publicKey))
        Signature.getInstance("Ed25519").run { initVerify(key); update(message); verify(signature) }
    } catch (_: GeneralSecurityException) {
        null
    }
}

/**
 * Ed25519 signature verification (RFC 8032, verify only). Strict structural checks (lengths, canonical S, canonical
 * points, no small-order key or R) always run first with the BigInteger implementation in [org.bricohams.radiolink.Ed25519];
 * the actual check then uses the platform provider on API 33+ and falls back to that same tested implementation when
 * the platform cannot do it. A platform "no" is final: there is no second chance on the fallback.
 */
object Ed25519 {
    /** Injectable so host tests can exercise the platform path (SDK_INT is not 33+ in plain JVM tests). */
    @Volatile
    internal var platform: PlatformEd25519? = null
    @Volatile
    internal var platformMinSdk: Int = 33

    private fun activePlatform(): PlatformEd25519? = platform ?: if (Build.VERSION.SDK_INT >= platformMinSdk) JcaEd25519 else null

    fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean {
        if (!org.bricohams.radiolink.Ed25519.canonicalInputs(publicKey, signature)) return false
        val viaPlatform = try {
            activePlatform()?.verify(publicKey, message, signature)
        } catch (_: RuntimeException) {
            null
        }
        return viaPlatform ?: org.bricohams.radiolink.Ed25519.verifyStrict(publicKey, message, signature)
    }

    /** True when [verify] would use the platform provider. */
    fun usesPlatform(): Boolean = activePlatform() != null
}
