package org.bricohams.radiolink

import java.io.File
import java.io.IOException
import java.nio.charset.StandardCharsets

/** Process-wide holder of the current Ferrite link so the link, satellite and chat screens share one session. */
internal object FerriteConnection {
    @Volatile var session: FerriteSession? = null
        private set
    private var transport: FerriteBleTransport? = null

    @Synchronized fun adopt(session: FerriteSession, transport: FerriteBleTransport?) {
        this.session?.close()
        this.session = session
        this.transport = transport
    }

    @Synchronized fun drop() {
        session?.close()
        session = null
        transport = null
    }
}

/** Small private text files with an explicit schema header, written atomically (temp file then rename) so a crash never leaves half a file. */
internal object AtomicText {
    fun write(file: File, text: String) {
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(text, StandardCharsets.UTF_8)
        if (!tmp.renameTo(file)) {
            if (file.exists() && !file.delete()) throw IOException("cannot replace ${file.name}")
            if (!tmp.renameTo(file)) throw IOException("cannot write ${file.name}")
        }
    }
}

/**
 * Versioned persistence of the Ferrite app installer state (installed version and rollback floor per app id).
 * An unknown schema or a malformed line is an error, never silently ignored: a lost rollback floor would permit a downgrade.
 */
internal class InstallStateStore(private val file: File) {
    companion object {
        const val SCHEMA = 1
        private val APP_ID = Regex("[A-Za-z0-9_.-]{1,64}")
    }

    fun load(): PackageInstaller.InstallState {
        val state = PackageInstaller.InstallState()
        if (!file.exists()) return state
        val lines = file.readLines(StandardCharsets.UTF_8)
        if (lines.firstOrNull() != "ferrite-install-state schema=$SCHEMA") throw IOException("unsupported install state schema")
        for (line in lines.drop(1).filter { it.isNotBlank() }) {
            val parts = line.split('\t')
            val installed = parts.getOrNull(1)?.toLongOrNull()
            val floor = parts.getOrNull(2)?.toLongOrNull()
            if (parts.size != 3 || !APP_ID.matches(parts[0]) || installed == null || floor == null || installed < 0 || floor < 0)
                throw IOException("corrupt install state")
            state.record(parts[0], installed, floor)
        }
        return state
    }

    fun save(state: PackageInstaller.InstallState) {
        val body = StringBuilder("ferrite-install-state schema=$SCHEMA\n")
        for ((id, v) in state.entries()) body.append(id).append('\t').append(v[0]).append('\t').append(v[1]).append('\n')
        AtomicText.write(file, body.toString())
    }
}

/**
 * Package signer keys the operator chose to trust. Empty by default, so every package is rejected as UnknownKey until a key
 * is added on purpose. The key id (first 8 bytes of SHA-256) is what the operator should compare with the publisher.
 */
internal class TrustedKeyStore(private val file: File) {
    fun load(): List<FerritePackage.TrustedKey> {
        if (!file.exists()) return emptyList()
        val lines = file.readLines(StandardCharsets.UTF_8)
        if (lines.firstOrNull() != "ferrite-trusted-keys schema=1") throw IOException("unsupported trusted key schema")
        return lines.drop(1).filter { it.isNotBlank() }.map {
            if (!Regex("[0-9a-f]{64}").matches(it)) throw IOException("corrupt trusted key")
            FerritePackage.TrustedKey(SnapshotCodec.unhex(it))
        }
    }

    fun add(publicKeyHex: String): FerritePackage.TrustedKey {
        val text = publicKeyHex.trim().lowercase()
        require(Regex("[0-9a-f]{64}").matches(text)) { "public key must be 64 hex characters" }
        val key = SnapshotCodec.unhex(text)
        require(Ed25519.isValidPublicKey(key)) { "not a valid Ed25519 public key" }
        val existing = load().map { SnapshotCodec.hex(it.publicKey) }
        if (text !in existing) AtomicText.write(file, "ferrite-trusted-keys schema=1\n" + (existing + text).joinToString("\n") + "\n")
        return FerritePackage.TrustedKey(key)
    }

    fun clear() { if (file.exists()) file.delete() }
}

/** Remote station v2 connection settings plus secrets, kept in a private no-backup file and never logged. */
internal class RemoteV2Settings(private val file: File) {
    data class Values(
        val host: String = "", val port: Int = 0, val tls: Boolean = true, val station: String = "", val clientId: String = "",
        val brokerSecretHex: String = "", val clientKeyHex: String = ""
    ) {
        val paired: Boolean get() = clientKeyHex.length == 64
        override fun toString() = "Values(host=$host, port=$port, tls=$tls, station=$station, client=$clientId, secrets=hidden)"
    }

    fun load(): Values {
        if (!file.exists()) return Values()
        val map = HashMap<String, String>()
        for (line in file.readLines(StandardCharsets.UTF_8).drop(1)) map[line.substringBefore('=')] = line.substringAfter('=', "")
        return Values(map["host"] ?: "", map["port"]?.toIntOrNull() ?: 0, map["tls"] != "0", map["station"] ?: "", map["clientId"] ?: "",
            map["brokerSecret"] ?: "", map["clientKey"] ?: "")
    }

    fun save(v: Values) {
        for (value in listOf(v.host, v.station, v.clientId)) require('\n' !in value && '\r' !in value) { "line break" }
        AtomicText.write(file, "remote-v2 schema=1\nhost=${v.host}\nport=${v.port}\ntls=${if (v.tls) 1 else 0}\nstation=${v.station}\n" +
            "clientId=${v.clientId}\nbrokerSecret=${v.brokerSecretHex}\nclientKey=${v.clientKeyHex}\n")
    }

    fun forget() { if (file.exists()) file.delete() }
}
