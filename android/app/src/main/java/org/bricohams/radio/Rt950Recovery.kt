package org.bricohams.radio

import android.content.SharedPreferences

/**
 * Zones of one radio (by Bluetooth address) that an unfinished channel write may have damaged, and the backup taken before it.
 * Stored before the write starts and kept until a restore succeeds, so a lost link or a closed app does not forget it.
 */
class Rt950Recovery(private val preferences: SharedPreferences, address: String) {
    private val manifestKey = "recovery_manifest_$address"
    private val zonesKey = "recovery_zones_$address"
    val manifest: String? get() = preferences.getString(manifestKey, null)
    val zones: Set<Int> get() = preferences.getStringSet(zonesKey, null).orEmpty().mapNotNull { it.toIntOrNull() }.toSet()

    /**
     * Runs [write], which calls its argument right before the first flash write: [atRisk] is marked then, so a refusal before
     * it marks nothing. A later exception leaves them marked; otherwise only what [damaged] reports stays. The
     * backup of an earlier, still unrepaired failure is never replaced by a newer one, which already holds the damage.
     */
    fun <T> guard(atRisk: Set<Int>, backup: String, damaged: (T) -> Set<Int> = { emptySet() }, write: (begin: () -> Unit) -> T): T {
        val pending = zones
        val source = manifest ?: backup
        var begun = false
        val result = write { if (!begun) { save(source, pending + atRisk); begun = true } }
        if (begun) save(source, pending + damaged(result))
        return result
    }

    fun clear() = save(null, emptySet())

    private fun save(manifest: String?, zones: Set<Int>) {
        val edit = preferences.edit()
        if (zones.isEmpty()) edit.remove(manifestKey).remove(zonesKey)
        else edit.putString(manifestKey, manifest).putStringSet(zonesKey, zones.map { it.toString() }.toSet())
        checkUi(edit.commit()) { UiText(R.string.err_chan_recovery) }
    }
}
