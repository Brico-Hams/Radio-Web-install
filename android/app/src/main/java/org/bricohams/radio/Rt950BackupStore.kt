package org.bricohams.radio

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File

/** Persists a full RT-950 Pro backup (image plus manifest) and reloads it verifying the SHA-256 of the image and of every part. */
object Rt950BackupStore {
    class Saved(val manifest: File, val hash: String, val backup: Rt950Backup)

    fun write(root: File, backup: Rt950Backup, stamp: String): Saved {
        if (!root.isDirectory && !root.mkdirs()) throw LocalizedIOException(UiText(R.string.err_backup_folder))
        val image = backup.image()
        val hash = QuanshengBackups.sha256(image)
        val bin = File(root, "rt950pro-$stamp.bin")
        bin.writeBytes(image)
        val parts = JSONArray()
        for (part in backup.parts) {
            parts.put(JSONObject().put("name", part.name).put("cmd", part.cmd).put("address", part.address)
                .put("length", part.data.size).put("sha256", QuanshengBackups.sha256(part.data)))
        }
        val manifest = File(root, "rt950pro-$stamp.json")
        manifest.writeText(JSONObject().put("model", backup.model).put("createdAt", stamp)
            .put("size", image.size).put("sha256", hash).put("file", bin.name).put("parts", parts).toString(2))
        return Saved(manifest, hash, load(manifest))
    }

    /** Files of one backup, as [RadioBackupArchive] exports them; checked against the manifest first. */
    fun files(manifest: File): List<File> {
        load(manifest)
        return listOf(manifest, File(manifest.parentFile, manifest.nameWithoutExtension + ".bin"))
    }

    /** Stores a copy unpacked by [RadioBackupArchive] after checking names, checksums and regions; never replaces another backup. */
    fun import(root: File, files: Map<String, ByteArray>): Saved {
        val name = files.keys.singleOrNull { it.endsWith(".json") }.orEmpty()
        val stamp = Regex("rt950pro-(\\d{8}-\\d{6})\\.json").matchEntire(name)?.groupValues?.get(1)
        requireUi(stamp != null && files.keys == setOf(name, "rt950pro-$stamp.bin")) { UiText(R.string.err_chan_archive) }
        val temporary = File(root, "import")
        temporary.deleteRecursively()
        if (!temporary.mkdirs()) throw LocalizedIOException(UiText(R.string.err_backup_folder))
        try {
            for ((file, bytes) in files) File(temporary, file).writeBytes(bytes)
            val json = try { JSONObject(File(temporary, name).readText()) } catch (_: JSONException) { corrupt(name) }
            if (json.optString("file") != "rt950pro-$stamp.bin") corrupt(name)
            val backup = load(File(temporary, name))
            val expected = Rt950Protocol.READ_REGIONS.map { listOf(it.name, it.cmd, it.address, it.length) }
            if (backup.parts.map { listOf(it.name, it.cmd, it.address, it.data.size) } != expected) corrupt(name)
            val target = File(root, name)
            if (target.exists()) {
                requireUi(load(target).image().contentEquals(backup.image())) { UiText(R.string.err_chan_backup_exists, stamp) }
                return Saved(target, QuanshengBackups.sha256(backup.image()), backup)
            }
            return write(root, backup, stamp)
        } finally {
            temporary.deleteRecursively()
        }
    }

    class Entry(val manifest: File, val createdAt: String, val hash: String)

    /** Every saved manifest in [root], newest first; unreadable manifests are skipped (they fail on [load] anyway). */
    fun list(root: File): List<Entry> = (root.listFiles { f -> f.name.startsWith("rt950pro-") && f.name.endsWith(".json") } ?: emptyArray())
        .mapNotNull { file ->
            try {
                val json = JSONObject(file.readText())
                Entry(file, json.getString("createdAt"), json.getString("sha256"))
            } catch (_: JSONException) {
                null
            }
        }.sortedByDescending { it.createdAt }

    /** Throws [LocalizedIOException] when the image or any part does not match the manifest. */
    fun load(manifest: File): Rt950Backup {
        var name = manifest.name
        try {
            val json = JSONObject(manifest.readText())
            val bin = File(manifest.parentFile, json.getString("file"))
            name = bin.name
            val image = bin.readBytes()
            if (image.size != json.getInt("size") || QuanshengBackups.sha256(image) != json.getString("sha256")) corrupt(name)
            val list = json.getJSONArray("parts")
            var offset = 0
            val parts = (0 until list.length()).map { index ->
                val item = list.getJSONObject(index)
                val length = item.getInt("length")
                if (length < 0 || offset + length > image.size) corrupt(name)
                val data = image.copyOfRange(offset, offset + length)
                if (QuanshengBackups.sha256(data) != item.getString("sha256")) corrupt(name)
                offset += length
                Rt950Backup.Part(item.getString("name"), item.getInt("cmd"), item.getInt("address"), data)
            }
            if (offset != image.size) corrupt(name)
            return Rt950Backup(json.getString("model"), parts)
        } catch (error: JSONException) {
            throw LocalizedIOException(UiText(R.string.err_backup_copy_corrupt, name), error)
        }
    }

    private fun corrupt(name: String): Nothing = throw LocalizedIOException(UiText(R.string.err_backup_copy_corrupt, name))
}
