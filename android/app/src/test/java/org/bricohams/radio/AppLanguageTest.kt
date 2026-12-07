package org.bricohams.radio

import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.content.res.Resources
import android.os.LocaleList
import android.widget.Spinner
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class AppLanguageTest {
    @Test fun explicitLanguagesPersistWithoutChangingSystemResources() {
        RuntimeEnvironment.setQualifiers("es")
        val context = RuntimeEnvironment.getApplication()
        try {
            for ((tag, label) in listOf("es" to "Idioma de RadiCodex", "en-US" to "RadiCodex language",
                "fr" to "Langue de RadiCodex", "de" to "RadiCodex-Sprache")) {
                AppLanguage.save(context, tag)
                assertEquals(tag, AppLanguage.selected(context))
                assertEquals(label, AppLanguage.localized(context).getString(R.string.language_label))
                assertEquals("Idioma de RadiCodex", context.getString(R.string.language_label))
            }
            AppLanguage.save(context, "")
            assertEquals("Idioma de RadiCodex", AppLanguage.localized(context, LocaleList.forLanguageTags("es-ES")).getString(R.string.language_label))
            try {
                AppLanguage.save(context, "invalid")
                fail("Unsupported language must be rejected")
            } catch (expected: IllegalArgumentException) {
                assertEquals("", AppLanguage.selected(context))
            }
        } finally { AppLanguage.save(context, "") }
    }

    @Test fun systemLanguageFollowsTheFirstSupportedLocaleOfTheList() {
        RuntimeEnvironment.setQualifiers("es")
        val app = RuntimeEnvironment.getApplication()
        AppLanguage.save(app, "")
        fun contextFor(tags: String): Context {
            val configuration = Configuration(app.resources.configuration)
            configuration.setLocales(LocaleList.forLanguageTags(tags))
            @Suppress("DEPRECATION")
            val resources = object : Resources(app.assets, app.resources.displayMetrics, configuration) {
                override fun getConfiguration() = configuration
            }
            return object : ContextWrapper(app) {
                override fun getResources() = resources
            }
        }
        fun label(tags: String) = AppLanguage.localized(contextFor(tags), LocaleList.forLanguageTags(tags)).getString(R.string.language_label)
        assertEquals("Idioma de RadiCodex", label("es-ES,en-US"))
        assertEquals("Langue de RadiCodex", label("fr-FR"))
        assertEquals("RadiCodex-Sprache", label("ja-JP,de-DE"))
        // Android hands activities a list reordered to the app's best match (en-US first); the system list must win.
        assertEquals("Idioma de RadiCodex",
            AppLanguage.localized(contextFor("en-US,es-ES"), LocaleList.forLanguageTags("es-ES,en-US")).getString(R.string.language_label))
        val japanese = contextFor("ja-JP")
        assertSame(japanese, AppLanguage.localized(japanese, LocaleList.forLanguageTags("ja-JP")))
    }

    @Test fun selectorAndOtherScreensUseTheSavedLanguage() {
        val context = RuntimeEnvironment.getApplication()
        AppLanguage.save(context, "fr")
        val main = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            val activity = main.get()
            val selector = activity.findViewById<Spinner>(R.id.app_language)
            assertEquals(3, selector.selectedItemPosition)
            assertEquals("Langue de RadiCodex", activity.getString(R.string.language_label))
            selector.onItemSelectedListener!!.onItemSelected(selector, null, 2, 2L)
            assertEquals("en-US", AppLanguage.selected(context))
            val sstv = Robolectric.buildActivity(SstvActivity::class.java).setup()
            try {
                assertEquals("Save PNG image", sstv.get().getString(R.string.sstv_export))
            } finally { sstv.pause().stop().destroy() }
            for (type in listOf(MainActivity::class.java, SatelliteActivity::class.java, ChannelActivity::class.java,
                SstvActivity::class.java, LiveAudioActivity::class.java, CatActivity::class.java)) {
                assertTrue(type.name, LocalizedActivity::class.java.isAssignableFrom(type))
            }
        } finally {
            main.pause().stop().destroy()
            AppLanguage.save(context, "")
        }
    }
}
