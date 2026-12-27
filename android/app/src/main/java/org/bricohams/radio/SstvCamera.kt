package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.provider.OpenableColumns
import java.io.File

/** Takes the picture to send with the phone's own camera app, into one private file that is deleted once read. */
internal object SstvCamera {
    /** Fixed name: the result is still found when Android recreated the screen meanwhile. */
    fun file(context: Context) = File(File(context.cacheDir, "sstv"), "photo.jpg")

    /** True when the camera app was opened; false when the permission was asked for instead, with the same [requestCode]. */
    fun open(activity: Activity, requestCode: Int): Boolean {
        // Android refuses ACTION_IMAGE_CAPTURE to an app that declares CAMERA (here, for the pairing QR) without holding it.
        if (activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(arrayOf(Manifest.permission.CAMERA), requestCode)
            return false
        }
        val target = file(activity)
        target.delete()
        target.parentFile?.mkdirs()
        val uri = Uri.parse("content://${activity.packageName}.sstvphoto/${target.name}")
        try {
            activity.startActivityForResult(Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                clipData = ClipData.newRawUri("", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }, requestCode)
        } catch (error: ActivityNotFoundException) {
            throw LocalizedIOException(UiText(R.string.gap_sstv_no_camera))
        }
        return true
    }

    /** The photo just taken; never call it from the main thread. */
    fun take(context: Context): ByteArray {
        val taken = file(context)
        try {
            if (taken.length() == 0L) throw LocalizedIOException(UiText(R.string.cat_image_unknown))
            return context.contentResolver.readDocument(Uri.fromFile(taken), 20 shl 20)
        } finally {
            taken.delete()
        }
    }
}

/** Lets the camera app write [SstvCamera.file], and nothing else, through a one-off permission grant. */
class SstvPhotoProvider : ContentProvider() {
    private val file get() = SstvCamera.file(requireNotNull(context))
    override fun onCreate() = true
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.parseMode(mode))
    override fun getType(uri: Uri) = "image/jpeg"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor =
        MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)).apply { addRow(arrayOf<Any>(file.name, file.length())) }
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
}
