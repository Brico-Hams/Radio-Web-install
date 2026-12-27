package org.bricohams.radio

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Side by side buttons on a narrow phone: same height, whole inside their row and with room for every line. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "es-w360dp-h800dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ButtonRowTest {
    private fun views(view: View): List<View> = listOf(view) +
        if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()
    private fun assertWhole(row: ViewGroup) {
        val buttons = (0 until row.childCount).map { row.getChildAt(it) as TextView }
        assertEquals(1, buttons.map { it.height }.toSet().size)
        for (button in buttons) {
            assertTrue("${button.text}: ${button.top}..${button.bottom} in ${row.height}", button.top >= 0 && button.bottom <= row.height)
            assertTrue("${button.text}", button.layout.height <= button.height - button.totalPaddingTop - button.totalPaddingBottom)
        }
    }
    private fun <T : Activity> rows(type: Class<T>, check: (List<ButtonRow>) -> Unit) {
        val controller = Robolectric.buildActivity(type).setup()
        try { check(views(controller.get().window.decorView).filterIsInstance<ButtonRow>()) } finally { controller.pause().stop().destroy() }
    }

    @Test fun ftxModesAndSwrButtonsAreNeverClippedNorBroken() {
        for (scale in listOf(1f, 1.5f)) for (language in listOf("es", "en", "fr", "de")) {
            RuntimeEnvironment.setQualifiers("$language-w360dp-h800dp-xhdpi")
            RuntimeEnvironment.setFontScale(scale)
            rows(FtxActivity::class.java) { rows ->
                assertWhole(rows.single())
                val chips = views(rows.single()).filterIsInstance<TextView>()
                assertEquals(listOf("FT8", "FT4", "FT2"), chips.map { it.text.toString() })
                assertTrue(chips.last().contentDescription.contains("FT2 ("))
                if (scale == 1f) assertTrue(chips.all { it.lineCount == 1 })
            }
            rows(AntennaActivity::class.java) { assertWhole(it.single()) }
        }
    }

    @Test fun aLongLabelBesideAShortOneKeepsBothWhole() {
        val controller = Robolectric.buildActivity(Activity::class.java).setup()
        try {
            val activity = controller.get()
            val row = ButtonRow(activity).apply {
                addView(Brand.button(activity, "Medir SWR desde la radio con un texto de varias líneas") {})
                addView(Brand.button(activity, "Parar") {})
            }
            row.measure(View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
            row.layout(0, 0, row.measuredWidth, row.measuredHeight)
            assertWhole(row)
        } finally { controller.pause().stop().destroy() }
    }
}
