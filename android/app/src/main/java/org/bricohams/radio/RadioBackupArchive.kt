package org.bricohams.radio

import android.content.Context
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** ZIP copy of one radio backup, to keep it outside the app's private storage and bring it back. */
object RadioBackupArchive {
    private const val MAX_FILES = 8
    private const val MAX_BYTES = 4 * 1024 * 1024
    private const val MAX_TEXT = 1024 * 1024

    fun write(files: List<File>, output: OutputStream) = ZipOutputStream(output).use { zip ->
        for (file in files) {
            zip.putNextEntry(ZipEntry(file.name))
            file.inputStream().use { it.copyTo(zip) }
            zip.closeEntry()
        }
    }

    /** Plain file names and bounded sizes only: the ZIP comes from outside the app. */
    fun read(input: InputStream): Map<String, ByteArray> {
        val files = LinkedHashMap<String, ByteArray>()
        var total = 0
        ZipInputStream(input).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                requireUi(Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,63}").matches(entry.name) && entry.name !in files && files.size < MAX_FILES) {
                    UiText(R.string.err_chan_archive)
                }
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = zip.read(buffer)
                    if (count < 0) break
                    total += count
                    requireUi(total <= MAX_BYTES) { UiText(R.string.err_chan_archive) }
                    out.write(buffer, 0, count)
                }
                files[entry.name] = out.toByteArray()
            }
        }
        requireUi(files.isNotEmpty()) { UiText(R.string.err_chan_archive) }
        return files
    }

    /** Writes [files] to a document the user chose and reads it back: a copy that cannot be proved is reported as failed. */
    fun export(context: Context, uri: Uri, files: List<File>) {
        write(files, open(context, uri))
        val equal = (context.contentResolver.openInputStream(uri) ?: noStream()).use { matches(it, files) }
        if (!equal) throw LocalizedIOException(UiText(R.string.err_chan_export_check))
    }

    fun import(context: Context, uri: Uri): Map<String, ByteArray> =
        (context.contentResolver.openInputStream(uri) ?: noStream()).use { read(it) }

    fun writeText(context: Context, uri: Uri, text: String) = open(context, uri).use { it.write(text.toByteArray(Charsets.UTF_8)) }

    fun readText(context: Context, uri: Uri): String {
        val bytes = (context.contentResolver.openInputStream(uri) ?: noStream()).use { input ->
            val buffer = ByteArray(MAX_TEXT + 1)
            var size = 0
            while (size < buffer.size) { val count = input.read(buffer, size, buffer.size - size); if (count < 0) break; size += count }
            requireUi(size <= MAX_TEXT) { UiText(R.string.err_csv_rows, ChirpCsv.MAX_ROWS) }
            buffer.copyOf(size)
        }
        return bytes.toString(Charsets.UTF_8)
    }

    private fun open(context: Context, uri: Uri) = context.contentResolver.openOutputStream(uri, "wt") ?: noStream()
    private fun noStream(): Nothing = throw LocalizedIOException(UiText(R.string.provider_no_stream))

    /** Proves that a copy written to a document provider holds exactly [files]. */
    fun matches(input: InputStream, files: List<File>): Boolean {
        val copy = read(input)
        return copy.keys == files.map { it.name }.toSet() && files.all { copy.getValue(it.name).contentEquals(it.readBytes()) }
    }
}
