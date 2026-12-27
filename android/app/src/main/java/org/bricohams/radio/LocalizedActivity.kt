package org.bricohams.radio

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale

object AppLanguage {
    val tags = listOf("", "es", "en-US", "fr", "de")
    private const val PREFERENCES = "app-language"

    fun selected(context: Context): String =
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getString("locale", "") ?: ""

    fun save(context: Context, tag: String) {
        require(tag in tags)
        checkUi(context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString("locale", tag).commit()) {
            UiText(R.string.language_save_error)
        }
    }

    // App resources reorder the locale list to put their best match (en-US) first, so read the system's own list.
    fun localized(context: Context, systemLocales: LocaleList = Resources.getSystem().configuration.locales): Context {
        val tag = selected(context)
        val configuration = Configuration(context.resources.configuration)
        if (tag.isEmpty()) {
            val locales = systemLocales
            val match = (0 until locales.size()).map { locales[it].language }
                .firstNotNullOfOrNull { mapOf("es" to "es", "en" to "en-US", "fr" to "fr", "de" to "de")[it] }
                ?: return context
            configuration.setLocale(Locale.forLanguageTag(match))
            return context.createConfigurationContext(configuration)
        }
        configuration.setLocale(Locale.forLanguageTag(tag))
        return context.createConfigurationContext(configuration)
    }
}

/** Light / dark / system theme choice; the override is applied as the night bit of the activity configuration. */
object AppTheme {
    val tags = listOf("system", "light", "dark")
    private const val PREFERENCES = "app-theme"

    fun selected(context: Context): String =
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getString("mode", "system") ?: "system"

    fun save(context: Context, mode: String) {
        require(mode in tags)
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString("mode", mode).commit()
    }

    fun apply(context: Context): Context {
        val night = when (selected(context)) {
            "light" -> Configuration.UI_MODE_NIGHT_NO
            "dark" -> Configuration.UI_MODE_NIGHT_YES
            else -> return context
        }
        val configuration = Configuration(context.resources.configuration)
        configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or night
        return context.createConfigurationContext(configuration)
    }
}

open class LocalizedActivity : Activity() {
    /** The status at the top of a long screen; its messages stay in sight further down. */
    protected open val statusLine: TextView? get() = null

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppTheme.apply(AppLanguage.localized(newBase)))
    }

    override fun setContentView(view: View) {
        val title = when (this) {
            is CatActivity -> R.string.screen_cat
            is ChannelActivity -> R.string.screen_channels
            is SstvActivity -> R.string.screen_sstv
            is LiveAudioActivity -> R.string.screen_live
            is FtxActivity -> R.string.screen_ftx
            is TemplateActivity -> R.string.screen_templates
            is NetControlActivity -> R.string.screen_net_control
            is Dm32Activity -> R.string.tool_dm32_title
            else -> null
        }
        if (title == null) {
            super.setContentView(view)
            return
        }
        val help = when (this) {
            is CatActivity -> R.string.screen_help_cat
            is ChannelActivity -> R.string.screen_help_channels
            is SstvActivity -> R.string.screen_help_sstv
            is LiveAudioActivity -> R.string.screen_help_live
            is FtxActivity -> R.string.screen_help_ftx
            is TemplateActivity -> R.string.screen_help_templates
            is Dm32Activity -> R.string.screen_help_dm32
            else -> R.string.screen_help_netcontrol
        }
        val page = when (this) {
            is CatActivity, is ChannelActivity -> "ayuda-quansheng"
            is Dm32Activity -> "ayuda-dm32uv"
            else -> BrandUi.DEFAULT_HELP_PAGE
        }
        (view as? ScrollView)?.let { scroll ->
            scroll.isFillViewport = true
            (scroll.getChildAt(0) as? LinearLayout)?.let { body ->
                body.setOnApplyWindowInsetsListener(null)
                Brand.styleForm(body)
            }
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(getColor(R.color.brand_background))
            setOnApplyWindowInsetsListener { target, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    target.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                } else {
                    @Suppress("DEPRECATION")
                    target.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                        insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                }
                insets
            }
        }
        root.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(Brand.dp(context, 12), Brand.dp(context, 8), Brand.dp(context, 18), Brand.dp(context, 8))
            addView(ImageButton(context).apply {
                setImageResource(R.drawable.ic_back)
                setBackgroundResource(R.drawable.brand_button)
                setPadding(Brand.dp(context, 14), Brand.dp(context, 14), Brand.dp(context, 14), Brand.dp(context, 14))
                contentDescription = getString(R.string.navigate_back)
                setOnClickListener { finish() }
            }, LinearLayout.LayoutParams(Brand.dp(context, 52), Brand.dp(context, 52)))
            addView(Brand.heading(context, getString(title)).apply {
                setPadding(Brand.dp(context, 14), 0, 0, 0)
            }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            addView(BrandUi.helpButton(context, getString(title), getString(help), page))
        })
        BrandUi.firstRunTip(this, "screen_" + javaClass.simpleName, getString(help))?.let { tip ->
            val margin = Brand.dp(this, 16)
            root.addView(tip, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginStart = margin; marginEnd = margin })
        }
        root.addView(view, LinearLayout.LayoutParams(-1, 0, 1f))
        statusLine?.let { status -> (view as? ScrollView)?.let { Brand.followStatus(root, it, status) } }
        super.setContentView(root)
    }
}
