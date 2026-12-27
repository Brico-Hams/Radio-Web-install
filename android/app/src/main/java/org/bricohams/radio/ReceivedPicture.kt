package org.bricohams.radio

import android.content.ContentResolver
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri

/** Saves an SSTV picture received on a CAT screen as PNG through the system document picker. */
internal object ReceivedPicture {
    fun document(name: String): Intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE); type = "image/png"; putExtra(Intent.EXTRA_TITLE, name)
    }
    fun save(resolver: ContentResolver, target: Uri, picture: Bitmap) {
        val output = resolver.openOutputStream(target, "wt") ?: throw LocalizedIOException(UiText(R.string.provider_no_stream))
        output.use { checkUi(picture.compress(Bitmap.CompressFormat.PNG, 100, it)) { UiText(R.string.png_encode_error) } }
    }
}
