package org.bricohams.radio

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.IOException
import java.util.concurrent.Executors

class SstvActivity : LocalizedActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var status: TextView
    override val statusLine get() = status
    private lateinit var image: ImageView
    private lateinit var open: Button
    private lateinit var export: Button
    private lateinit var share: Button
    private lateinit var lock: Spinner
    private lateinit var autosave: CheckBox
    private lateinit var galleryStatus: TextView
    private var bitmap: Bitmap? = null
    /** Where [bitmap] is in the gallery, once it is there. */
    private var saved: Uri? = null
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = (16 * resources.displayMetrics.density).toInt()
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(bars.left + padding, bars.top + padding, bars.right + padding, bars.bottom + padding)
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(insets.systemWindowInsetLeft + padding, insets.systemWindowInsetTop + padding,
                        insets.systemWindowInsetRight + padding, insets.systemWindowInsetBottom + padding)
                }
                insets
            }
        }
        status = TextView(this).apply { setText(R.string.sstv_intro); textSize = 17f }
        layout.addView(status)
        layout.addView(Button(this).apply {
            setText(R.string.sstv_with_phone)
            setOnClickListener { startActivity(Intent(this@SstvActivity, LiveAudioActivity::class.java).putExtra(LiveAudioActivity.EXTRA_SSTV, true)) }
        })
        layout.addView(TextView(this).apply { setText(R.string.sstv_limits) })
        layout.addView(TextView(this).apply { setText(R.string.parity_mode_label) })
        lock = Spinner(this).apply {
            contentDescription = getString(R.string.parity_mode_label)
            adapter = ArrayAdapter(this@SstvActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf(getString(R.string.parity_mode_auto)) + SstvModes.ALL.map { it.name })
        }
        layout.addView(lock)
        autosave = SstvGallery.autosaveBox(this).also(layout::addView)
        open = Button(this).apply {
            setText(R.string.sstv_open)
            setOnClickListener {
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "audio/*"
                }, 50)
            }
        }
        layout.addView(open)
        export = Button(this).apply {
            setText(R.string.sstv_export); isEnabled = false
            setOnClickListener {
                startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "image/png"
                    putExtra(Intent.EXTRA_TITLE, "bricohams-sstv.png")
                }, 51)
            }
        }
        layout.addView(export)
        share = Button(this).apply {
            setText(R.string.parity_share); isEnabled = false
            setOnClickListener { sharePicture() }
        }
        layout.addView(share)
        galleryStatus = TextView(this).also(layout::addView)
        image = ImageView(this).apply {
            adjustViewBounds = true
            contentDescription = getString(R.string.sstv_image_description)
        }
        layout.addView(image)
        setContentView(ScrollView(this).apply { addView(layout) })
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode !in 50..51) return
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) {
            status.setText(R.string.sstv_cancelled)
            return
        }
        val snapshot = bitmap
        val forced = SstvModes.ALL.getOrNull(lock.selectedItemPosition - 1)
        val wanted = autosave.isChecked && SstvGallery.available
        controls(false)
        if (requestCode == 50) {
            bitmap = null; saved = null; galleryStatus.text = ""
            image.setImageDrawable(null)
        }
        status.setText(R.string.sstv_working)
        worker.execute {
            try {
                if (requestCode == 50) {
                    val bytes = contentResolver.readDocument(uri, Sstv.MAX_WAV_BYTES)
                    val result = Sstv.decode(SstvAudioFile.read(bytes), forced) { mode, rows, total ->
                        runOnUiThread {
                            if (!isDestroyed) status.text = getString(R.string.sstv_progress, mode.name, rows, total)
                        }
                    }
                    val decoded = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
                    runOnUiThread {
                        if (!isDestroyed) {
                            bitmap = decoded; image.setImageBitmap(decoded)
                            val warning = result.warning.resolve(this@SstvActivity)
                            status.text = if (result.complete) getString(R.string.sstv_complete, result.startSeconds, warning)
                            else getString(R.string.sstv_partial, result.decodedRows, result.height, result.startSeconds, warning)
                        }
                    }
                    if (wanted) store(decoded, false)
                } else {
                    requireNotNull(snapshot) { getString(R.string.sstv_image_lost) }
                    val stream = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                    stream.use { check(snapshot.compress(Bitmap.CompressFormat.PNG, 100, it)) { getString(R.string.png_encode_error) } }
                    runOnUiThread { if (!isDestroyed) status.setText(R.string.sstv_saved) }
                }
            } catch (error: IllegalArgumentException) {
                report(error)
            } catch (error: IOException) {
                report(error)
            } catch (error: SecurityException) {
                report(error)
            } catch (error: IllegalStateException) {
                report(error)
            } catch (error: OutOfMemoryError) {
                runOnUiThread { if (!isDestroyed) status.text = getString(R.string.sstv_error, getString(R.string.err_image_memory)) }
            } finally {
                runOnUiThread {
                    if (!isDestroyed) controls(true)
                }
            }
        }
    }
    private fun controls(ready: Boolean) {
        open.isEnabled = ready; export.isEnabled = ready && bitmap != null; share.isEnabled = export.isEnabled
    }
    private fun sharePicture() {
        val picture = bitmap ?: return
        saved?.let { startActivity(SstvGallery.shareIntent(it)); return }
        controls(false)
        worker.execute { store(picture, true); runOnUiThread { if (!isDestroyed) controls(true) } }
    }
    /** Runs on the worker; a failure only concerns the gallery, the picture stays on the screen. */
    private fun store(picture: Bitmap, send: Boolean) {
        var uri: Uri? = null
        val note = try {
            uri = SstvGallery.save(contentResolver, picture)
            getString(R.string.parity_gallery_saved, SstvGallery.FOLDER)
        } catch (error: IOException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: SecurityException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: IllegalArgumentException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: IllegalStateException) { getString(R.string.parity_gallery_failed, errorText(error)) }
        val stored = uri
        runOnUiThread {
            if (isDestroyed) return@runOnUiThread
            galleryStatus.text = note
            if (stored != null && bitmap === picture) { saved = stored; if (send) startActivity(SstvGallery.shareIntent(stored)) }
        }
    }
    private fun report(error: Exception) {
        runOnUiThread { if (!isDestroyed) status.text = getString(R.string.sstv_error, errorText(error)) }
    }
    override fun onDestroy() {
        worker.shutdownNow()
        super.onDestroy()
    }
}
