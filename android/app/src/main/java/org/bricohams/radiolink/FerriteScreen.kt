package org.bricohams.radiolink

import android.app.PendingIntent
import android.content.Intent
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.bricohams.radio.Brand
import org.bricohams.radio.BrandUi
import org.bricohams.radio.LocalizedActivity
import org.bricohams.radio.R
import org.bricohams.radio.SerialRadio
import org.bricohams.radio.SerialSettings
import org.bricohams.radio.errorText
import java.util.concurrent.Executors

/** Shared scaffolding of the Ferrite screens: scrolling body, header, live notice line, background worker and form helpers. */
abstract class FerriteScreen : LocalizedActivity() {
    private companion object { const val USB_PERMISSION = "org.bricohams.radiolink.USB_PERMISSION" }
    protected val colors by lazy { Brand.Palette(this) }
    protected val worker = Executors.newSingleThreadExecutor()
    protected val ui = Handler(Looper.getMainLooper())
    protected lateinit var body: LinearLayout
    protected lateinit var notice: TextView

    protected abstract val titleRes: Int
    protected abstract val helpRes: Int
    protected abstract val tipKey: String

    protected abstract fun buildContent()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = Brand.dp(this@FerriteScreen, 16)
            setPadding(padding, padding, padding, padding)
        }
        // Outside the scrolling part: the result of a button further down must be seen without scrolling back.
        val gutter = Brand.dp(this, 16)
        notice = Brand.text(this, 14f, colors.accent).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setPadding(gutter, gutter / 2, gutter, gutter / 2)
        }
        val screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colors.background)
            addView(ScrollView(context).apply { addView(body) }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(notice)
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                        insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                }
                insets
            }
        }
        body.addView(BrandUi.sectionHeader(this, getString(titleRes), getString(helpRes), large = true))
        BrandUi.firstRunTip(this, tipKey, getString(helpRes))?.let { body.addView(it) }
        buildContent()
        setContentView(screen)
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        worker.shutdown()
        super.onDestroy()
    }

    protected fun section(title: Int, help: Int, build: (LinearLayout) -> Unit) {
        val card = BrandUi.card(this, getString(title), getString(help))
        build(card)
        body.addView(card)
    }

    protected fun note(parent: LinearLayout, text: Int, vararg args: Any): TextView =
        Brand.text(this, 13f, colors.muted).apply { setText(getString(text, *args)); parent.addView(this) }

    protected fun live(parent: LinearLayout, size: Float = 14f): TextView =
        Brand.text(this, size).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE; parent.addView(this) }

    protected fun button(parent: LinearLayout, label: Int, primary: Boolean = false, action: () -> Unit): Button =
        Brand.button(this, getString(label), primary, action).also { parent.addView(it) }

    protected fun field(parent: LinearLayout, label: Int, initial: String = "", type: Int = InputType.TYPE_CLASS_TEXT): EditText {
        note(parent, label)
        return EditText(this).apply {
            setTextColor(colors.text); setHintTextColor(colors.muted)
            inputType = type
            setText(initial)
            contentDescription = getString(label)
            parent.addView(this, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
    }

    protected fun check(parent: LinearLayout, label: Int, checked: Boolean = false) = CheckBox(this).apply {
        setText(label)
        setTextColor(colors.text)
        isChecked = checked
        minHeight = Brand.dp(this@FerriteScreen, 48)
        parent.addView(this)
    }

    /** Runs [task] off the UI thread; any failure becomes a localized notice. */
    protected fun work(task: () -> Unit) {
        if (worker.isShutdown) return
        worker.execute {
            try { task() } catch (error: Exception) { runOnUiThread { notice.text = errorText(error) } }
        }
    }

    /** The radio's programming cable, ready to open; null after telling the operator what is missing. */
    protected fun cable(missing: Int): UsbDevice? {
        val manager = getSystemService(USB_SERVICE) as UsbManager
        // The radio's programming cable is a CH340; another adapter could be a CAT/PTT cable.
        val device = manager.deviceList.values.singleOrNull { it.vendorId == 0x1A86 && SerialRadio.description(it) != null }
            ?: run { notice.setText(missing); return null }
        if (manager.hasPermission(device)) return device
        val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        manager.requestPermission(device, PendingIntent.getBroadcast(this, 0, Intent(USB_PERMISSION).setPackage(packageName), flags))
        notice.setText(R.string.ferrite_sstv_permission)
        return null
    }

    /** Runs [task] on a session of its own over the cable. Worker thread only. */
    internal fun overCable(device: UsbDevice, task: (FerriteSession) -> Unit) {
        val port = SerialRadio.open(getSystemService(USB_SERVICE) as UsbManager, device, SerialSettings(115200, dtr = false, rts = false))
        val transport = FerriteCableTransport(port)
        val link = FerriteSession(transport, 200)
        transport.session = link
        try {
            transport.open()
            task(link)
        } finally {
            link.close()
        }
    }

    protected fun say(text: String) = runOnUiThread { notice.text = text }
}
