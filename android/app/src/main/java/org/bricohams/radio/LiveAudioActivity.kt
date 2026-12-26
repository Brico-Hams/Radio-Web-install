package org.bricohams.radio

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.WindowInsets
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors

class LiveAudioActivity : LocalizedActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    private lateinit var mode: Spinner
    private lateinit var tone: EditText
    private lateinit var speed: EditText
    private lateinit var start: Button
    private lateinit var stop: Button
    private lateinit var cancel: Button
    private lateinit var export: Button
    private lateinit var image: ImageView
    private var capture: LiveAudio? = null
    private var limitSeconds = LiveAudio.MAX_SECONDS
    private val captureFactory: () -> LiveAudio = { LiveAudio(limitSeconds) { MicrophoneSource(applicationContext, !phoneMicrophone) } }
    private val probe = Executors.newSingleThreadExecutor()
    @Volatile private var probing = false
    private var bitmap: Bitmap? = null
    private var busy = false
    private var foreground = false
    private var generation = 0
    private lateinit var sendMode: Spinner
    private lateinit var send: Button
    @Volatile private var phoneMicrophone = false
    @Volatile private var playing = false
    internal var sinkFactory: () -> AudioSink = { AudioTrackSink(LiveAudio.SAMPLE_RATE, applicationContext, speaker = true) }
    private val deadline = Runnable { stopCapture(false) }
    private val progressTick = object : Runnable {
        override fun run() {
            val recording = capture ?: return
            val morse = mode.selectedItemPosition == 0
            val toneHz = tone.text.toString().toIntOrNull()
            val wpm = speed.text.toString().toIntOrNull()
            if (!probing) {
                probing = true
                try {
                    probe.execute {
                        try {
                            try {
                                if (morse) recording.snapshot()?.let { MorseAudio.decode(it, toneHz, wpm).text }?.ifEmpty { null }
                                    ?.let { text -> live(recording) { status.text = text } }
                                else picture(recording)
                            } catch (error: IllegalArgumentException) {
                                null
                            } catch (error: IOException) {
                                null
                            } catch (error: OutOfMemoryError) {
                                null
                            } ?: live(recording) {
                                status.text = if (morse) getString(R.string.live_recording, limitSeconds) else getString(R.string.live_listening)
                            }
                        } finally {
                            probing = false
                        }
                    }
                } catch (error: java.util.concurrent.RejectedExecutionException) {
                    probing = false
                }
            }
            handler.postDelayed(this, if (morse) 1000 else 4000)
        }
    }

    private fun picture(recording: LiveAudio): Unit? {
        val result = recording.picture() ?: return null
        val decoded = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
        live(recording) {
            bitmap = decoded; image.setImageBitmap(decoded)
            status.text = getString(R.string.sstv_progress, result.mode.name, result.decodedRows, result.height)
        }
        return Unit
    }
    private fun live(recording: LiveAudio, action: () -> Unit) {
        runOnUiThread { if (!isDestroyed && foreground && capture === recording) action() }
    }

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
        layout.addView(TextView(this).apply { setText(R.string.live_intro); textSize = 18f })
        layout.addView(TextView(this).apply { setText(R.string.live_limits) })
        mode = Spinner(this).apply {
            id = R.id.live_mode
            adapter = ArrayAdapter(this@LiveAudioActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("Morse", "SSTV"))
        }
        layout.addView(mode)
        fun field(label: Int, identifier: Int, value: String): EditText {
            layout.addView(TextView(this).apply { setText(label) })
            return EditText(this).apply {
                id = identifier; hint = getString(label); setText(value)
                inputType = InputType.TYPE_CLASS_NUMBER; layout.addView(this)
            }
        }
        tone = field(R.string.live_tone, R.id.live_tone, "")
        speed = field(R.string.live_speed, R.id.live_speed, "")
        fun button(label: Int, action: () -> Unit) = Button(this).apply {
            setText(label); setOnClickListener { action() }; layout.addView(this)
        }
        val manager = getSystemService(AUDIO_SERVICE) as? android.media.AudioManager
        if (AudioRouting.usbInput(manager) != null) layout.addView(android.widget.CheckBox(this).apply {
            setText(R.string.live_phone_microphone)
            setOnCheckedChangeListener { _, checked -> phoneMicrophone = checked }
        })
        start = button(R.string.live_start) { begin() }
        stop = button(R.string.live_stop) { stopCapture(false) }
        cancel = button(R.string.live_cancel) { stopCapture(true) }
        export = button(R.string.sstv_export) {
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "image/png"
                putExtra(Intent.EXTRA_TITLE, "bricohams-sstv-microfono.png")
            }, 61)
        }
        layout.addView(TextView(this).apply { setText(R.string.live_send_help) })
        sendMode = Spinner(this).apply {
            contentDescription = getString(R.string.live_send_mode)
            adapter = ArrayAdapter(this@LiveAudioActivity, android.R.layout.simple_spinner_dropdown_item, SstvModes.ALL.map { it.name })
        }
        layout.addView(sendMode)
        send = button(R.string.live_send) {
            try {
                ProfileStore.requireCallsign(this)
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "image/*"
                }, 62)
            } catch (error: IllegalArgumentException) { status.text = errorText(error) }
        }
        status = TextView(this).apply { setText(R.string.live_idle) }
        layout.addView(status)
        image = ImageView(this).apply {
            adjustViewBounds = true; contentDescription = getString(R.string.sstv_image_description)
        }
        layout.addView(image)
        setContentView(ScrollView(this).apply { addView(layout) })
        controls()
    }
    private fun controls() {
        start.isEnabled = !busy
        mode.isEnabled = !busy; tone.isEnabled = !busy; speed.isEnabled = !busy
        stop.isEnabled = capture != null; cancel.isEnabled = capture != null || playing
        send.isEnabled = !busy; sendMode.isEnabled = !busy
        export.isEnabled = !busy && bitmap != null
        // A screen that times out would pause this screen and throw the capture away.
        start.keepScreenOn = capture != null || playing
    }
    private fun begin() {
        if (!foreground || busy) return
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 60)
            return
        }
        val selected = mode.selectedItemPosition
        val toneText = tone.text.toString()
        val speedText = speed.text.toString()
        val toneHz = toneText.toIntOrNull()
        val wpm = speedText.toIntOrNull()
        if (selected == 0 && (toneText.isNotEmpty() && toneHz !in 300..1200 || speedText.isNotEmpty() && wpm !in 5..45)) {
            status.setText(R.string.live_invalid_morse)
            return
        }
        bitmap = null; image.setImageDrawable(null)
        limitSeconds = if (selected == 0) LiveAudio.MAX_SECONDS else LiveAudio.SSTV_SECONDS
        val recording = captureFactory()
        capture = recording; busy = true
        val token = ++generation
        status.text = if (selected == 0) getString(R.string.live_recording, limitSeconds) else getString(R.string.live_listening)
        controls()
        handler.postDelayed(deadline, (if (selected == 0) limitSeconds else LiveAudio.SSTV_WAIT_SECONDS) * 1000L)
        handler.removeCallbacks(progressTick)
        handler.postDelayed(progressTick, if (selected == 0) 1000 else 4000)
        worker.execute {
            try {
                val audio = recording.record()
                runOnUiThread {
                    if (token == generation && foreground) {
                        handler.removeCallbacks(deadline); capture = null; controls()
                        status.setText(R.string.live_decoding)
                    }
                }
                if (selected == 0) {
                    val result = MorseAudio.decode(audio, toneHz, wpm)
                    val warning = result.warning.resolve(this@LiveAudioActivity)
                    show(token) { status.text = if (result.text.isEmpty()) warning
                        else getString(R.string.live_morse_result, result.text, result.morse, warning, result.toneHz, result.wordsPerMinute) }
                } else {
                    val result = Sstv.decode(audio) { sstvMode, rows, total ->
                        show(token) { status.text = getString(R.string.sstv_progress, sstvMode.name, rows, total) }
                    }
                    val decoded = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
                    runOnUiThread {
                        if (token == generation && foreground && !isDestroyed) {
                            bitmap = decoded; image.setImageBitmap(decoded)
                            val warning = result.warning.resolve(this@LiveAudioActivity)
                            status.text = if (result.complete) getString(R.string.sstv_complete, result.startSeconds, warning)
                            else getString(R.string.sstv_partial, result.decodedRows, result.height, result.startSeconds, warning)
                        } else decoded.recycle()
                    }
                }
            } catch (error: CancellationException) {
                show(token) { status.setText(R.string.live_cancelled) }
            } catch (error: OutOfMemoryError) {
                show(token) { status.text = getString(R.string.live_error, getString(R.string.err_image_memory)) }
            } catch (error: IOException) {
                failed(token, error)
            } catch (error: IllegalArgumentException) {
                failed(token, error)
            } catch (error: IllegalStateException) {
                failed(token, error)
            } catch (error: SecurityException) {
                failed(token, error)
            } finally {
                runOnUiThread {
                    if (!isDestroyed) {
                        handler.removeCallbacks(deadline); handler.removeCallbacks(progressTick); capture = null; busy = false; controls()
                    }
                }
            }
        }
    }
    private fun show(token: Int, action: () -> Unit) {
        runOnUiThread { if (!isDestroyed && foreground && token == generation) action() }
    }
    private fun failed(token: Int, error: Exception) {
        show(token) { status.text = getString(R.string.live_error, errorText(error)) }
    }
    private fun stopCapture(discard: Boolean) {
        handler.removeCallbacks(deadline)
        playing = false
        if (discard) { generation++; status.setText(R.string.live_cancelled) }
        val recording = capture ?: return
        try {
            if (discard) recording.cancel() else recording.stop()
            stop.isEnabled = false; cancel.isEnabled = false
            if (!discard) status.setText(R.string.live_decoding)
        } catch (error: IllegalStateException) {
            status.text = getString(R.string.live_error, errorText(error))
        }
    }
    @Deprecated("Platform callback")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 60 && foreground) status.setText(
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) R.string.live_permission_ready
            else R.string.live_permission_denied)
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode !in 61..62) return
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) { status.setText(R.string.sstv_cancelled); return }
        if (requestCode == 62) { prepareSending(uri); return }
        val snapshot = bitmap
        if (snapshot == null) { status.setText(R.string.live_image_lost); return }
        busy = true; controls()
        worker.execute {
            try {
                val stream = contentResolver.openOutputStream(uri, "wt") ?: throw IOException(getString(R.string.provider_no_stream))
                stream.use { check(snapshot.compress(Bitmap.CompressFormat.PNG, 100, it)) { getString(R.string.png_encode_error) } }
                exportResult(getString(R.string.sstv_saved))
            } catch (error: IOException) {
                exportResult(getString(R.string.live_error, errorText(error)))
            } catch (error: SecurityException) {
                exportResult(getString(R.string.live_error, errorText(error)))
            } catch (error: IllegalStateException) {
                exportResult(getString(R.string.live_error, errorText(error)))
            } finally {
                runOnUiThread { if (!isDestroyed) { busy = false; controls() } }
            }
        }
    }
    // ---- Sending through the phone's own speaker; the operator keys the radio, nothing here touches a PTT ----

    private fun prepareSending(uri: android.net.Uri) {
        val call = try { ProfileStore.requireCallsign(this) } catch (error: IllegalArgumentException) { status.text = errorText(error); return }
        val sstvMode = SstvModes.ALL[sendMode.selectedItemPosition.coerceIn(0, SstvModes.ALL.lastIndex)]
        busy = true; controls()
        worker.execute {
            val frame = try {
                SstvFrame.load(contentResolver.readDocument(uri, 20 shl 20), call, sstvMode)
            } catch (error: IOException) {
                exportResult(getString(R.string.sstv_error, errorText(error))); null
            } catch (error: SecurityException) {
                exportResult(getString(R.string.sstv_error, errorText(error))); null
            } catch (error: OutOfMemoryError) {
                exportResult(getString(R.string.sstv_error, getString(R.string.err_image_memory))); null
            }
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                busy = false; controls()
                if (frame == null) return@runOnUiThread
                image.setImageBitmap(frame)
                val ferrite = org.bricohams.radiolink.FerriteConnection.session?.takeIf { it.ready }
                val seconds = Sstv.durationSeconds(sstvMode).toInt()
                android.app.AlertDialog.Builder(this).setTitle(R.string.live_send)
                    .setMessage(getString(R.string.live_send_confirm, call, sstvMode.name, seconds) +
                        if (ferrite == null) "" else "\n\n" + getString(R.string.live_send_ferrite_help))
                    .apply {
                        if (ferrite != null) setNeutralButton(R.string.live_send_ferrite) { _, _ ->
                            playPicture(frame, sstvMode, org.bricohams.radiolink.FerritePtt(ferrite))
                        }
                    }
                    .setNegativeButton(R.string.action_cancel) { _, _ -> status.setText(R.string.sstv_cancelled) }
                    .setPositiveButton(R.string.live_send_play) { _, _ -> playPicture(frame, sstvMode) }.show()
            }
        }
    }
    private fun playPicture(frame: Bitmap, sstvMode: SstvMode, radio: RemoteKey? = null) {
        if (busy || !foreground) return
        busy = true; playing = true
        val token = ++generation
        status.setText(if (radio == null) R.string.live_send_playing else R.string.live_send_keyed); controls()
        worker.execute {
            val message = try {
                val pixels = IntArray(sstvMode.width * sstvMode.height)
                frame.getPixels(pixels, 0, sstvMode.width, 0, 0, sstvMode.width, sstvMode.height)
                val done = SstvSpeaker.play(Sstv.encode(pixels, LiveAudio.SAMPLE_RATE, sstvMode), LiveAudio.SAMPLE_RATE, sinkFactory(), radio = radio) {
                    playing && token == generation
                }
                getString(if (!done) R.string.sstv_cancelled else if (radio == null) R.string.live_send_done else R.string.live_send_keyed_done)
            } catch (error: IOException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalArgumentException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: IllegalStateException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: InterruptedException) {
                getString(R.string.sstv_cancelled)
            } catch (error: UnsupportedOperationException) {
                getString(R.string.sstv_error, errorText(error))
            } catch (error: OutOfMemoryError) {
                getString(R.string.sstv_error, getString(R.string.err_image_memory))
            }
            runOnUiThread { if (!isDestroyed) { playing = false; busy = false; controls(); status.text = message } }
        }
    }
    private fun exportResult(message: String) {
        runOnUiThread { if (!isDestroyed) status.text = message }
    }
    override fun onResume() { super.onResume(); foreground = true }
    override fun onPause() {
        foreground = false
        stopCapture(true)
        super.onPause()
    }
    override fun onDestroy() {
        handler.removeCallbacks(deadline); handler.removeCallbacks(progressTick); worker.shutdownNow(); probe.shutdownNow()
        super.onDestroy()
    }
}
