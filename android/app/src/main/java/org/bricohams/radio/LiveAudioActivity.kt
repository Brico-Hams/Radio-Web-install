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
import android.widget.CheckBox
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors

class LiveAudioActivity : LocalizedActivity() {
    companion object {
        /** Opens the screen on SSTV instead of Morse. */
        const val EXTRA_SSTV = "sstv"
        /** Received pictures kept on the screen; the largest takes 2 MB. */
        private const val MAX_RECEIVED = 12
    }
    private val worker = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    override val statusLine get() = status
    private lateinit var mode: Spinner
    private lateinit var tone: EditText
    private lateinit var speed: EditText
    private lateinit var start: Button
    private lateinit var stop: Button
    private lateinit var cancel: Button
    private lateinit var export: Button
    private lateinit var image: ImageView
    private lateinit var share: Button
    private lateinit var lock: Spinner
    private lateinit var continuous: CheckBox
    private lateinit var autosave: CheckBox
    private lateinit var scope: SstvScope
    private lateinit var galleryStatus: TextView
    private lateinit var received: LinearLayout
    private val saved = java.util.concurrent.ConcurrentHashMap<Bitmap, android.net.Uri>()
    private var receivedCount = 0
    private var userStop = false
    @Volatile private var lockedMode: SstvMode? = null
    @Volatile private var keepReceiving = false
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
    private lateinit var choose: Button
    private lateinit var rotate: Button
    private lateinit var saveSignal: Button
    private lateinit var caption: SstvCaptionView
    private lateinit var camera: Button
    private lateinit var preview: Button
    private lateinit var scroll: ScrollView
    private lateinit var outgoing: ImageView
    private var photo: ByteArray? = null
    private var turns = 0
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
        var kept: Pair<SstvImage, Bitmap>? = null
        val result = recording.picture(lockedMode, if (keepReceiving) { over -> bitmapOf(over).let { kept = over to it; keep(it) } } else null)
            ?: return null
        // The same Bitmap as the saved one: sharing looks its gallery entry up by it.
        val decoded = kept?.takeIf { it.first === result }?.second ?: bitmapOf(result)
        live(recording) {
            bitmap = decoded; image.setImageBitmap(decoded)
            status.text = getString(R.string.sstv_progress, result.mode.name, result.decodedRows, result.height)
        }
        return Unit
    }
    private fun bitmapOf(result: SstvImage) = Bitmap.createBitmap(result.pixels, result.width, result.height, Bitmap.Config.ARGB_8888)
    /** Lists a finished picture and, if wanted, writes it to the gallery; never call it from the main thread. */
    private fun keep(decoded: Bitmap) {
        val note = if (!autosave.isChecked || !SstvGallery.available) null else try {
            saved[decoded] = SstvGallery.save(contentResolver, decoded)
            getString(R.string.parity_gallery_saved, SstvGallery.FOLDER)
        } catch (error: IOException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: SecurityException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: IllegalArgumentException) { getString(R.string.parity_gallery_failed, errorText(error))
        } catch (error: IllegalStateException) { getString(R.string.parity_gallery_failed, errorText(error)) }
        runOnUiThread {
            if (isDestroyed) return@runOnUiThread
            receivedCount++
            if (note != null) galleryStatus.text = note
            val side = (72 * resources.displayMetrics.density).toInt()
            if (received.childCount >= MAX_RECEIVED) {
                saved.remove(received.getChildAt(0).tag as Bitmap)
                received.removeViewAt(0)
            }
            received.addView(ImageView(this).apply {
                setImageBitmap(decoded); tag = decoded
                contentDescription = getString(R.string.parity_received, receivedCount)
                setOnClickListener { bitmap = decoded; image.setImageBitmap(decoded); controls() }
            }, LinearLayout.LayoutParams(side * 4 / 3, side).apply { marginEnd = side / 12 })
        }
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
            if (intent.getBooleanExtra(EXTRA_SSTV, false) || intent.action == Intent.ACTION_SEND) setSelection(1)
        }
        layout.addView(mode)
        fun field(label: Int, identifier: Int, value: String): EditText {
            layout.addView(TextView(this).apply { setText(label) })
            return EditText(this).apply {
                id = identifier; hint = getString(label); setText(value)
                inputType = InputType.TYPE_CLASS_NUMBER; layout.addView(this)
            }
        }
        layout.addView(TextView(this).apply { setText(R.string.parity_mode_label) })
        lock = Spinner(this).apply {
            contentDescription = getString(R.string.parity_mode_label)
            adapter = ArrayAdapter(this@LiveAudioActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf(getString(R.string.parity_mode_auto)) + SstvModes.ALL.map { it.name })
        }
        layout.addView(lock)
        continuous = CheckBox(this).apply { setText(R.string.parity_continuous); layout.addView(this) }
        autosave = SstvGallery.autosaveBox(this).also(layout::addView)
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
        share = button(R.string.parity_share) { sharePicture() }
        scope = SstvScope(this).also(layout::addView)
        status = TextView(this).apply { setText(R.string.live_idle) }
        layout.addView(status)
        image = ImageView(this).apply {
            adjustViewBounds = true; contentDescription = getString(R.string.sstv_image_description)
        }
        layout.addView(image)
        galleryStatus = TextView(this).also(layout::addView)
        received = LinearLayout(this)
        layout.addView(HorizontalScrollView(this).apply { addView(received) })
        layout.addView(TextView(this).apply { setText(R.string.live_send_help) })
        sendMode = Spinner(this).apply {
            contentDescription = getString(R.string.live_send_mode)
            adapter = ArrayAdapter(this@LiveAudioActivity, android.R.layout.simple_spinner_dropdown_item, SstvModes.ALL.map { it.name })
            rememberSendMode(SstvModes.ALL)
        }
        layout.addView(sendMode)
        caption = SstvCaptionView(this).also(layout::addView)
        choose = button(R.string.parity_choose) {
            try {
                ProfileStore.requireCallsign(this)
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "image/*"
                }, 62)
            } catch (error: IllegalArgumentException) { status.text = errorText(error) }
        }
        camera = button(R.string.gap_sstv_camera) { takePhoto() }
        outgoing = ImageView(this).apply { adjustViewBounds = true; contentDescription = getString(R.string.parity_outgoing) }
        layout.addView(outgoing)
        preview = button(R.string.gap_sstv_preview) { showPhoto() }
        rotate = button(R.string.parity_rotate) { turns = (turns + 1) % 4; showPhoto() }
        send = button(R.string.live_send) { prepare(::confirmSending) }
        saveSignal = button(R.string.parity_save_wav) {
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "audio/x-wav"
                putExtra(Intent.EXTRA_TITLE, "bricohams-sstv.wav")
            }, 63)
        }
        scroll = ScrollView(this).apply { addView(layout) }
        setContentView(scroll)
        controls()
        if (savedInstanceState == null && intent.action == Intent.ACTION_SEND) receiveShared()
    }
    /** A picture shared by another app is only loaded and shown: sending it still takes the button and its confirmation. */
    private fun receiveShared() {
        @Suppress("DEPRECATION")
        val uri = intent.getParcelableExtra<android.os.Parcelable>(Intent.EXTRA_STREAM) as? android.net.Uri
        // Only content: a file: address could name a private file of this app.
        if (intent.type?.startsWith("image/") == true && uri?.scheme == "content") loadPhoto { contentResolver.readDocument(uri, 20 shl 20) }
        else status.setText(R.string.gap_sstv_share_invalid)
        scroll.post { scroll.scrollTo(0, status.top) }
    }
    private fun takePhoto() {
        try {
            ProfileStore.requireCallsign(this)
            SstvCamera.open(this, 64)
        } catch (error: IllegalArgumentException) { status.text = errorText(error)
        } catch (error: IOException) { status.text = getString(R.string.sstv_error, errorText(error)) }
    }
    private fun controls() {
        start.isEnabled = !busy
        mode.isEnabled = !busy; tone.isEnabled = !busy; speed.isEnabled = !busy
        stop.isEnabled = capture != null; cancel.isEnabled = capture != null || playing
        choose.isEnabled = !busy; camera.isEnabled = !busy; sendMode.isEnabled = !busy
        for (view in listOf(send, preview, rotate, saveSignal)) view.isEnabled = !busy && photo != null
        lock.isEnabled = !busy; continuous.isEnabled = !busy
        export.isEnabled = !busy && bitmap != null; share.isEnabled = export.isEnabled
        // A screen that times out would pause this screen and throw the capture away.
        start.keepScreenOn = capture != null || playing
    }
    private fun begin(restart: Boolean = false) {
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
        userStop = false
        if (!restart) receivedCount = 0
        lockedMode = SstvModes.ALL.getOrNull(lock.selectedItemPosition - 1)
        val forced = lockedMode
        val goOn = selected != 0 && continuous.isChecked
        keepReceiving = goOn
        limitSeconds = if (selected == 0) LiveAudio.MAX_SECONDS else LiveAudio.SSTV_SECONDS
        val recording = captureFactory()
        capture = recording; busy = true
        recording.monitor = scope::feed
        val token = ++generation
        status.text = if (selected == 0) getString(R.string.live_recording, limitSeconds) else getString(R.string.live_listening)
        controls()
        if (!goOn) handler.postDelayed(deadline, (if (selected == 0) limitSeconds else LiveAudio.SSTV_WAIT_SECONDS) * 1000L)
        handler.removeCallbacks(progressTick)
        handler.postDelayed(progressTick, if (selected == 0) 1000 else 4000)
        worker.execute {
            var decodedLast = false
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
                    val result = Sstv.decode(audio, forced) { sstvMode, rows, total ->
                        show(token) { status.text = getString(R.string.sstv_progress, sstvMode.name, rows, total) }
                    }
                    val decoded = bitmapOf(result)
                    decodedLast = true
                    keep(decoded)
                    runOnUiThread {
                        if (token == generation && foreground && !isDestroyed) {
                            bitmap = decoded; image.setImageBitmap(decoded)
                            val warning = result.warning.resolve(this@LiveAudioActivity)
                            status.text = if (result.complete) getString(R.string.sstv_complete, result.startSeconds, warning)
                            else getString(R.string.sstv_partial, result.decodedRows, result.height, result.startSeconds, warning)
                        }
                    }
                }
            } catch (error: CancellationException) {
                show(token) { status.setText(R.string.live_cancelled) }
            } catch (error: OutOfMemoryError) {
                show(token) { status.text = getString(R.string.live_error, getString(R.string.err_image_memory)) }
            } catch (error: IOException) {
                failed(token, error)
            } catch (error: IllegalArgumentException) {
                // Nothing after the pictures already received is the normal end of a continuous reception.
                show(token) {
                    status.text = if (goOn && receivedCount > 0) getString(R.string.parity_received_end, receivedCount)
                    else getString(R.string.live_error, errorText(error))
                }
            } catch (error: IllegalStateException) {
                failed(token, error)
            } catch (error: SecurityException) {
                failed(token, error)
            } finally {
                runOnUiThread {
                    if (!isDestroyed) {
                        handler.removeCallbacks(deadline); handler.removeCallbacks(progressTick); capture = null; busy = false; controls()
                        // The audio buffer filled up before the operator stopped: go on with an empty one.
                        if (goOn && decodedLast && !userStop && token == generation) begin(restart = true)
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
        playing = false; userStop = true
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
        if (requestCode == 64) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) takePhoto() else status.setText(R.string.gap_sstv_camera_denied)
        }
        if (requestCode == 60 && foreground) status.setText(
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) R.string.live_permission_ready
            else R.string.live_permission_denied)
    }
    @Deprecated("Platform callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 64) {
            if (resultCode == RESULT_OK) loadPhoto { SstvCamera.take(this) } else status.setText(R.string.sstv_cancelled)
            return
        }
        if (requestCode !in 61..63) return
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) { status.setText(R.string.sstv_cancelled); return }
        if (requestCode == 62) { loadPhoto { contentResolver.readDocument(uri, 20 shl 20) }; return }
        if (requestCode == 63) { prepare { frame, sstvMode, _ -> writeSignal(uri, frame, sstvMode) }; return }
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

    /** Runs [action] on the worker with the screen busy; any failure is shown in the status. */
    private fun background(action: () -> Unit) {
        busy = true; controls()
        worker.execute {
            val problem = try { action(); null
            } catch (error: IOException) { errorText(error)
            // The app that shares the picture chooses what its provider throws.
            } catch (error: RuntimeException) { errorText(error)
            } catch (error: OutOfMemoryError) { getString(R.string.err_image_memory) }
            if (problem != null) runOnUiThread {
                if (!isDestroyed) { busy = false; controls(); status.text = getString(R.string.sstv_error, problem) }
            }
        }
    }
    private fun idle(action: () -> Unit) = runOnUiThread { if (!isDestroyed) { busy = false; controls(); action() } }

    private fun loadPhoto(read: () -> ByteArray) = background {
        val bytes = read().also { SstvFrame.size(it) }
        idle { photo = bytes; turns = 0; showPhoto() }
    }
    private fun showPhoto() = prepare { _, _, _ -> status.setText(R.string.parity_photo_ready) }
    /** Draws the chosen photo with the present mode, text and rotation, shows it and hands it over on the main thread. */
    private fun prepare(then: (Bitmap, SstvMode, String) -> Unit) {
        val bytes = photo
        if (bytes == null) { status.setText(R.string.parity_photo_lost); return }
        val call = try { ProfileStore.requireCallsign(this) } catch (error: IllegalArgumentException) { status.text = errorText(error); return }
        val sstvMode = SstvModes.ALL[sendMode.selectedItemPosition.coerceIn(0, SstvModes.ALL.lastIndex)]
        val text = caption.caption
        val quarters = turns
        background {
            val frame = SstvFrame.load(bytes, call, sstvMode, text, quarters)
            idle { outgoing.setImageBitmap(frame); then(frame, sstvMode, call) }
        }
    }
    private fun confirmSending(frame: Bitmap, sstvMode: SstvMode, call: String) {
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
    private fun pixelsOf(frame: Bitmap) = IntArray(frame.width * frame.height).also { frame.getPixels(it, 0, frame.width, 0, 0, frame.width, frame.height) }

    /** The signal as a file, at the rate of the pass recordings; nothing is played. */
    private fun writeSignal(uri: android.net.Uri, frame: Bitmap, sstvMode: SstvMode) = background {
        val audio = Sstv.encode(pixelsOf(frame), PassRecorder.RATE, sstvMode)
        val data = java.nio.ByteBuffer.allocate(audio.size * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        data.asShortBuffer().put(audio)
        val stream = contentResolver.openOutputStream(uri, "wt") ?: throw LocalizedIOException(UiText(R.string.provider_no_stream))
        stream.use { it.write(PassAudio.header(audio.size)); it.write(data.array()) }
        idle { status.setText(R.string.parity_wav_saved) }
    }
    private fun sharePicture() {
        val picture = bitmap ?: return
        background {
            val uri = saved[picture] ?: SstvGallery.save(contentResolver, picture).also { saved[picture] = it }
            idle { startActivity(SstvGallery.shareIntent(uri)) }
        }
    }
    private fun playPicture(frame: Bitmap, sstvMode: SstvMode, radio: RemoteKey? = null) {
        if (busy || !foreground) return
        busy = true; playing = true
        val token = ++generation
        status.setText(if (radio == null) R.string.live_send_playing else R.string.live_send_keyed); controls()
        worker.execute {
            val message = try {
                val done = SstvSpeaker.play(Sstv.encode(pixelsOf(frame), LiveAudio.SAMPLE_RATE, sstvMode), LiveAudio.SAMPLE_RATE, sinkFactory(), radio = radio) {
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
