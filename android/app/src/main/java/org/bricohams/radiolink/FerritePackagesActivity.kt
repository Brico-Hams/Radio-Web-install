package org.bricohams.radiolink

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.text.InputType
import android.widget.TextView
import org.bricohams.radio.LocalizedIOException
import org.bricohams.radio.R
import org.bricohams.radio.UiText
import org.bricohams.radio.errorText
import java.io.File
import java.io.IOException

/**
 * FPKG app installer for Ferrite. It fails closed: a package is only accepted when the radio identity is known, the signer is a
 * key the operator trusted explicitly, and version, rollback floor, ABI and size checks pass. The radio does not report its identity
 * over Link yet, and no write path to the radio exists, so today every package is refused after validation (documented gap).
 */
class FerritePackagesActivity : FerriteScreen() {
    companion object {
        private const val PICK = 71
        const val MAX_PACKAGE_BYTES = 256 * 1024
    }

    override val titleRes = R.string.ferrite_pkg_title
    override val helpRes = R.string.ferrite_pkg_help
    override val tipKey = "screen_ferrite_pkg"

    private lateinit var keysText: TextView
    private lateinit var verdict: TextView
    private val keyStore by lazy { TrustedKeyStore(File(noBackupFilesDir, "ferrite-trusted-keys.txt")) }
    private val stateStore by lazy { InstallStateStore(File(noBackupFilesDir, "ferrite-install-state.txt")) }

    override fun buildContent() {
        section(R.string.ferrite_pkg_section_keys, R.string.ferrite_pkg_help_keys) { card ->
            note(card, R.string.ferrite_pkg_keys_note)
            keysText = live(card)
            val hex = field(card, R.string.ferrite_pkg_key_hex)
            button(card, R.string.ferrite_pkg_key_add) {
                try {
                    val key = keyStore.add(hex.text.toString())
                    hex.setText("")
                    notice.text = getString(R.string.ferrite_pkg_key_added, SnapshotCodec.hex(key.keyId))
                } catch (error: IllegalArgumentException) {
                    notice.setText(R.string.ferrite_pkg_key_invalid)
                } catch (error: Exception) {
                    notice.text = errorText(error)
                }
                refreshKeys()
            }
            button(card, R.string.ferrite_pkg_key_clear) { keyStore.clear(); refreshKeys() }
            refreshKeys()
        }
        section(R.string.ferrite_pkg_section_install, R.string.ferrite_pkg_help_install) { card ->
            note(card, R.string.ferrite_pkg_install_note)
            button(card, R.string.ferrite_pkg_pick, true) {
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"
                }, PICK)
            }
            verdict = live(card)
        }
    }

    private fun refreshKeys() {
        keysText.text = try {
            val keys = keyStore.load()
            if (keys.isEmpty()) getString(R.string.ferrite_pkg_no_keys)
            else keys.joinToString("\n") { getString(R.string.ferrite_pkg_key_line, SnapshotCodec.hex(it.keyId)) }
        } catch (error: IOException) {
            errorText(error)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data
        if (requestCode == PICK && resultCode == Activity.RESULT_OK && uri != null) inspect(uri)
    }

    private fun inspect(uri: Uri) = work {
        val bytes = read(uri)
        val result = verify(bytes, keyStore.load(), stateStore.load())
        runOnUiThread { verdict.text = result }
    }

    private fun read(uri: Uri): ByteArray {
        val input = contentResolver.openInputStream(uri) ?: throw LocalizedIOException(UiText(R.string.ferrite_pkg_err_read))
        input.use { stream ->
            val buffer = ByteArray(MAX_PACKAGE_BYTES + 1)
            var total = 0
            while (total < buffer.size) {
                val n = stream.read(buffer, total, buffer.size - total)
                if (n < 0) break
                total += n
            }
            if (total > MAX_PACKAGE_BYTES) throw LocalizedIOException(UiText(R.string.ferrite_pkg_err_big))
            return buffer.copyOf(total)
        }
    }

    private fun verify(bytes: ByteArray, keys: List<FerritePackage.TrustedKey>, state: PackageInstaller.InstallState): String {
        // The radio identity is not reported by the Link protocol yet: passing null makes the installer refuse (IdentityUnknown).
        val installer = PackageInstaller(null, keys, state)
        return try {
            installer.preflight(bytes)
            getString(R.string.ferrite_pkg_valid_no_writer)
        } catch (error: FerritePackage.PackageException) {
            getString(R.string.ferrite_pkg_refused, error.name)
        }
    }
}
