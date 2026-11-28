package org.bricohams.radiolink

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
import org.bricohams.radio.errorText
import java.util.concurrent.Executors

/** Shared scaffolding of the Ferrite screens: scrolling body, header, live notice line, background worker and form helpers. */
abstract class FerriteScreen : LocalizedActivity() {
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
        val scroll = ScrollView(this).apply {
            setBackgroundColor(colors.background)
            addView(body)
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
        notice = Brand.text(this, 14f, colors.accent).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        body.addView(notice)
        buildContent()
        setContentView(scroll)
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

    protected fun say(text: String) = runOnUiThread { notice.text = text }
}
