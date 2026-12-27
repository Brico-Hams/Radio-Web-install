package org.bricohams.radio

import android.content.ClipData
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.view.View
import android.widget.CheckBox
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Received pictures in the phone's gallery, which is also where they are shared from. */
internal object SstvGallery {
    const val FOLDER = "Pictures/RadiCodex"
    /** Older versions need a storage permission that the app does not ask for. */
    val available: Boolean get() = Build.VERSION.SDK_INT >= 29

    fun save(resolver: ContentResolver, bitmap: Bitmap): Uri {
        if (Build.VERSION.SDK_INT < 29) throw LocalizedIOException(UiText(R.string.parity_gallery_old))
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "SSTV_${SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())}.png")
            put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH, FOLDER)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
            ?: throw LocalizedIOException(UiText(R.string.provider_no_stream))
        try {
            val stream = resolver.openOutputStream(uri, "wt") ?: throw LocalizedIOException(UiText(R.string.provider_no_stream))
            stream.use { if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) throw LocalizedIOException(UiText(R.string.png_encode_error)) }
            resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        } catch (error: Exception) {
            resolver.delete(uri, null, null)
            throw error
        }
        return uri
    }

    /** Switch for storing finished pictures by itself, on unless the user turned it off; hidden where it cannot work. */
    fun autosaveBox(context: Context): CheckBox = CheckBox(context).apply {
        val preferences = context.getSharedPreferences("sstv", Context.MODE_PRIVATE)
        text = context.getString(R.string.parity_gallery_auto, FOLDER)
        visibility = if (available) View.VISIBLE else View.GONE
        isChecked = preferences.getBoolean("autosave", true)
        setOnCheckedChangeListener { _, checked -> preferences.edit().putBoolean("autosave", checked).apply() }
    }

    fun shareIntent(uri: Uri): Intent = Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        clipData = ClipData.newRawUri("", uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }, null)
}
