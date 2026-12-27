package org.bricohams.radio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import java.io.Closeable

internal interface PcmSource : Closeable {
    fun start()
    fun read(buffer: ShortArray, count: Int): Int
    fun stop()
}

internal class MicrophoneSource : PcmSource {
    private val recorder: AudioRecord
    @SuppressLint("MissingPermission")
    constructor(context: Context? = null, preferUsb: Boolean = true) {
        val minimum = AudioRecord.getMinBufferSize(LiveAudio.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT)
        checkUi(minimum > 0) { UiText(R.string.err_audio_no_pcm48) }
        val manager = context?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        // UNPROCESSED avoids AGC and noise suppression; fall back to VOICE_RECOGNITION, then MIC.
        val sources = buildList {
            if (Build.VERSION.SDK_INT >= 24 && manager?.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED) == "true") {
                add(MediaRecorder.AudioSource.UNPROCESSED)
            }
            add(MediaRecorder.AudioSource.VOICE_RECOGNITION)
            add(MediaRecorder.AudioSource.MIC)
        }
        var opened: AudioRecord? = null
        for (source in sources) {
            val candidate = try {
                AudioRecord(source, LiveAudio.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, maxOf(minimum, 19200))
            } catch (error: IllegalArgumentException) {
                continue
            }
            if (candidate.state == AudioRecord.STATE_INITIALIZED) { opened = candidate; break }
            candidate.release()
        }
        recorder = opened ?: throw LocalizedIOException(UiText(R.string.err_mic_init))
        (if (preferUsb) AudioRouting.usbInput(manager) else AudioRouting.microphone(manager))?.let { recorder.setPreferredDevice(it) }
    }
    override fun start() {
        recorder.startRecording()
        checkUi(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) { UiText(R.string.err_mic_not_recording) }
    }
    override fun read(buffer: ShortArray, count: Int) =
        recorder.read(buffer, 0, count, AudioRecord.READ_BLOCKING)
    override fun stop() = recorder.stop()
    override fun close() = recorder.release()
}

/** Finds USB audio devices so SSTV avoids the phone's own (processed) microphone and speaker when a radio interface is attached. */
internal object AudioRouting {
    private val usbTypes = setOf(AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_HEADSET)
    private val wiredTypes = setOf(AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_LINE_ANALOG)
    fun usbInput(manager: AudioManager?): AudioDeviceInfo? =
        manager?.getDevices(AudioManager.GET_DEVICES_INPUTS)?.firstOrNull { it.type in usbTypes }
    fun usbOutput(manager: AudioManager?): AudioDeviceInfo? =
        manager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.firstOrNull { it.type in usbTypes }
    fun microphone(manager: AudioManager?): AudioDeviceInfo? =
        manager?.getDevices(AudioManager.GET_DEVICES_INPUTS)?.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_MIC }
    fun speaker(manager: AudioManager?): AudioDeviceInfo? =
        manager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
    /** USB output first, else a wired output; null leaves the system routing (usually the speaker). */
    fun externalOutput(manager: AudioManager?): AudioDeviceInfo? =
        usbOutput(manager) ?: manager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.firstOrNull { it.type in wiredTypes }
}

internal class LiveAudio(
    private val maxSeconds: Int = MAX_SECONDS,
    private val sourceFactory: () -> PcmSource = { MicrophoneSource() }
) {
    companion object {
        const val SAMPLE_RATE = 48000
        const val MAX_SECONDS = 60
        const val SSTV_SECONDS = Sstv.MAX_SECONDS
        /** How long a screen may wait for an SSTV picture; the buffer only ever holds [SSTV_SECONDS]. */
        const val SSTV_WAIT_SECONDS = 1800
    }
    private val lock = Any()
    private var source: PcmSource? = null
    private var recording = false
    @Volatile private var finish = false
    @Volatile private var cancelled = false
    @Volatile private var captured = 0
    @Volatile private var pcm: ShortArray? = null
    private var used = false
    private val buffered = Any()
    private var dropped = 0L
    private var returned = false
    private var unfinished: SstvImage? = null
    private var unfinishedStart = 0.0
    /** Hears every block on the capture thread, for level meters. */
    @Volatile var monitor: ((ShortArray, Int) -> Unit)? = null
    private val ended = java.util.concurrent.CountDownLatch(1)

    /** Copy of what has been captured so far (for live progress); null before enough audio exists. */
    fun snapshot(): PcmAudio? = synchronized(buffered) {
        val samples = pcm ?: return null
        val size = captured
        if (size >= SAMPLE_RATE) PcmAudio(SAMPLE_RATE, samples.copyOf(size)) else null
    }
    /** Forgets the oldest [count] samples, so a long wait never fills the buffer. */
    fun dropOldest(count: Int): Unit = synchronized(buffered) {
        val samples = pcm ?: return
        val gone = count.coerceIn(0, captured)
        samples.copyInto(samples, 0, gone, captured)
        captured -= gone
        dropped += gone
    }
    /** Like [dropOldest], but false (and nothing dropped) once [record] has returned that audio to its caller. */
    private fun claim(count: Int): Boolean = synchronized(buffered) {
        if (returned) false else { dropOldest(count); true }
    }
    /**
     * SSTV picture received so far, or null while none has been recognised. Ends the capture once the last line has been heard
     * and forgets the audio before the picture, so a long wait never fills the buffer. Slow: never call it from the main thread.
     * With [finished] the capture goes on instead, and every picture is handed over once it is over.
     */
    fun picture(forced: SstvMode? = null, finished: ((SstvImage) -> Unit)? = null): SstvImage? {
        val heard = snapshot() ?: return null
        val image = try { Sstv.decode(heard, forced) } catch (_: IllegalArgumentException) {
            unfinished?.let { finished?.invoke(it) }
            unfinished = null
            // Nothing yet: keep enough to recognise a picture that is just starting.
            dropOldest(heard.samples.size - 20 * SAMPLE_RATE)
            return null
        }
        val over = heard.samples.size > (image.startSeconds + image.mode.imageSeconds + 1) * SAMPLE_RATE
        // Once the capture has ended, record() returns this same audio to its caller, which decodes it.
        if (finished != null) {
            if (ended.count == 0L) return image
            val start = dropped.toDouble() / SAMPLE_RATE + image.startSeconds
            // shortcut: a picture cut short by the next one lacks its last 4 s, the time between two calls.
            unfinished?.let { if (start > unfinishedStart + 5) finished(it) }
            unfinished = if (over) null else image
            unfinishedStart = start
            if (over) {
                // Forgotten before the slow hand-over: a capture that ends meanwhile must not return the same picture again.
                if (!claim(((image.startSeconds + image.mode.imageSeconds) * SAMPLE_RATE).toInt())) return image
                finished(image)
                return image
            }
        }
        if (over) stop()
        else dropOldest(((image.startSeconds - 3) * SAMPLE_RATE).toInt())
        return image
    }
    /** Calls [picture] every few seconds on its own thread until the capture ends; [show] runs on that thread. */
    fun watchPicture(show: (SstvImage) -> Unit) {
        kotlin.concurrent.thread(name = "bricohams-sstv-live", isDaemon = true) {
            try {
                while (!ended.await(4, java.util.concurrent.TimeUnit.SECONDS)) picture()?.let(show)
            } catch (_: java.io.IOException) {
            } catch (_: OutOfMemoryError) {
            }
        }
    }
    fun stop() {
        synchronized(lock) {
            if (finish) return
            finish = true
            if (recording) source?.stop()
        }
    }
    fun cancel() {
        cancelled = true
        stop()
    }
    fun record(): PcmAudio {
        synchronized(lock) { checkUi(!used) { UiText(R.string.err_capture_used) }; used = true }
        val samples = ShortArray(SAMPLE_RATE * maxSeconds)
        pcm = samples
        val buffer = ShortArray(4800)
        try {
            synchronized(lock) {
                if (cancelled || finish) throw LocalizedCancellationException(UiText(R.string.err_capture_cancelled_before_start))
                val opened = sourceFactory()
                source = opened
                opened.start()
                recording = true
            }
            while (!finish && captured < samples.size) {
                if (Thread.currentThread().isInterrupted) throw LocalizedCancellationException(UiText(R.string.err_capture_interrupted))
                val current = checkNotNull(source)
                val wanted = minOf(buffer.size, samples.size - captured)
                val count = current.read(buffer, wanted)
                if (count <= 0) {
                    if (finish) break
                    throw LocalizedIOException(UiText(R.string.err_mic_no_pcm, count))
                }
                checkUi(count <= wanted) { UiText(R.string.err_pcm_read_bounds) }
                synchronized(buffered) {
                    buffer.copyInto(samples, captured, 0, count)
                    captured += count
                }
                monitor?.invoke(buffer, count)
            }
        } finally {
            ended.countDown()
            synchronized(lock) {
                val current = source
                source = null
                if (current != null) {
                    try { if (recording && !finish) current.stop() } finally { recording = false; current.close() }
                }
            }
        }
        if (cancelled) throw LocalizedCancellationException(UiText(R.string.err_capture_cancelled_discarded))
        return synchronized(buffered) {
            returned = true
            requireUi(captured >= SAMPLE_RATE / 10) { UiText(R.string.err_capture_too_short) }
            PcmAudio(SAMPLE_RATE, samples.copyOf(captured))
        }
    }
}
