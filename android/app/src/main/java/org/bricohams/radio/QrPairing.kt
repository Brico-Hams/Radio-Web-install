package org.bricohams.radio

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.ImageReader
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.util.Size
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader

object QrPairing {
    private val HINTS = mapOf(DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE), DecodeHintType.TRY_HARDER to true)

    /** The text of a QR in a luminance plane, or null. Never logged: an invitation carries its one-time code. */
    fun decode(luma: ByteArray, stride: Int, width: Int, height: Int): String? = try {
        val source = PlanarYUVLuminanceSource(luma, stride, height, 0, 0, width, height, false)
        QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source)), HINTS).text
    } catch (error: ReaderException) { null }

    /** Only pairing links are handed on, so a QR with anything else never reaches the pairing screen. */
    fun isInvitation(text: String): Boolean =
        text.startsWith("radicodex-remote://pair") && (RemoteLinkV2.parse(text) != null || RemoteShack.parseAny(text) != null)
}

/** Reads the invitation QR shown by the agent. The camera is asked for here, on request, and only runs while this screen is in front. */
class QrPairingActivity : LocalizedActivity(), SurfaceHolder.Callback {
    companion object {
        const val EXTRA_LINK = "link"
        private const val CAMERA_REQUEST = 73
    }

    private lateinit var status: TextView
    private lateinit var preview: SurfaceView
    private var camera: CameraDevice? = null
    private var reader: ImageReader? = null
    private var thread: HandlerThread? = null
    private var opening = false
    private var surfaceReady = false
    private var front = false
    private var done = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The invitation in the picture is private: no screenshots and no preview in the app switcher.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val pad = Brand.dp(this, 16)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(getColor(R.color.brand_background))
            setPadding(pad, pad, pad, pad)
            fitsSystemWindows = true
        }
        layout.addView(Brand.heading(this, getString(R.string.remote_scan)))
        layout.addView(Brand.text(this, 15f).apply { setText(R.string.remote_scan_help); setPadding(0, pad / 2, 0, pad / 2) })
        preview = SurfaceView(this).apply { contentDescription = getString(R.string.remote_scan); holder.addCallback(this@QrPairingActivity) }
        val width = minOf(resources.displayMetrics.widthPixels - 2 * pad, resources.displayMetrics.heightPixels / 2)
        layout.addView(preview, LinearLayout.LayoutParams(width, width * 4 / 3))
        status = Brand.text(this, 14f).apply { setPadding(0, pad / 2, 0, pad / 2) }
        layout.addView(status)
        layout.addView(BrandUi.secondaryButton(this, getString(R.string.remote_pair_cancel)) { finish() })
        setContentView(layout)
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA_REQUEST)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != CAMERA_REQUEST) return
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) start() else status.setText(R.string.remote_scan_denied)
    }

    override fun onResume() { super.onResume(); front = true; start() }
    override fun onPause() { front = false; stop(); super.onPause() }
    override fun surfaceCreated(holder: SurfaceHolder) { surfaceReady = true; start() }
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit
    override fun surfaceDestroyed(holder: SurfaceHolder) { surfaceReady = false; stop() }

    @SuppressLint("MissingPermission")
    private fun start() {
        if (!front || !surfaceReady || opening || camera != null || done) return
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return
        val manager = getSystemService(CameraManager::class.java)
        try {
            val id = manager.cameraIdList.let { ids ->
                ids.firstOrNull { manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK }
                    ?: ids.firstOrNull()
            } ?: return status.setText(R.string.remote_scan_failed)
            val map = manager.getCameraCharacteristics(id).get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
            val shown = map?.getOutputSizes(SurfaceHolder::class.java).orEmpty().toSet()
            val size = map?.getOutputSizes(ImageFormat.YUV_420_888).orEmpty()
                .filter { it in shown && it.width * 3 == it.height * 4 && it.width <= 1280 }.maxByOrNull { it.width } ?: Size(640, 480)
            preview.holder.setFixedSize(size.width, size.height)
            val worker = HandlerThread("qr").apply { start() }
            val handler = Handler(worker.looper)
            val frames = ImageReader.newInstance(size.width, size.height, ImageFormat.YUV_420_888, 2)
            frames.setOnImageAvailableListener({ source ->
                val image = source.acquireLatestImage() ?: return@setOnImageAvailableListener
                val text = image.use {
                    val plane = it.planes[0]
                    val bytes = ByteArray(plane.rowStride * it.height)
                    plane.buffer.get(bytes, 0, minOf(bytes.size, plane.buffer.remaining()))
                    QrPairing.decode(bytes, plane.rowStride, it.width, it.height)
                } ?: return@setOnImageAvailableListener
                runOnUiThread { found(text) }
            }, handler)
            thread = worker
            reader = frames
            opening = true
            manager.openCamera(id, object : CameraDevice.StateCallback() {
                override fun onOpened(device: CameraDevice) {
                    opening = false
                    if (!front || !surfaceReady || reader !== frames) { device.close(); return }
                    camera = device
                    preview(device, frames)
                }
                override fun onDisconnected(device: CameraDevice) { opening = false; device.close(); stop() }
                override fun onError(device: CameraDevice, error: Int) { opening = false; device.close(); stop(); status.setText(R.string.remote_scan_failed) }
            }, Handler(mainLooper))
        } catch (error: CameraAccessException) { failed() } catch (error: IllegalArgumentException) { failed() } catch (error: SecurityException) { failed() }
    }

    private fun failed() { opening = false; stop(); status.setText(R.string.remote_scan_failed) }

    private fun preview(device: CameraDevice, frames: ImageReader) {
        val screen = preview.holder.surface
        try {
            @Suppress("DEPRECATION")
            device.createCaptureSession(listOf(screen, frames.surface), object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(session: CameraCaptureSession) {
                    if (camera !== device) return
                    try {
                        val request = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                            addTarget(screen); addTarget(frames.surface)
                            set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
                        }.build()
                        session.setRepeatingRequest(request, null, null)
                    } catch (error: CameraAccessException) { failed() } catch (error: IllegalStateException) { failed() }
                }
                override fun onConfigureFailed(session: CameraCaptureSession) = failed()
            }, Handler(mainLooper))
        } catch (error: CameraAccessException) { failed() } catch (error: IllegalArgumentException) { failed() } catch (error: IllegalStateException) { failed() }
    }

    private fun found(text: String) {
        if (done || !front) return
        if (!QrPairing.isInvitation(text)) { status.setText(R.string.remote_scan_other); return }
        done = true
        setResult(RESULT_OK, Intent().putExtra(EXTRA_LINK, text))
        finish()
    }

    private fun stop() {
        camera?.close(); camera = null
        reader?.close(); reader = null
        thread?.quitSafely(); thread = null
    }
}
