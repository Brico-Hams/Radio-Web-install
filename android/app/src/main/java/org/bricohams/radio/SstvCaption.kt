package org.bricohams.radio

import android.content.Context
import android.graphics.Color
import android.text.InputFilter
import android.text.InputType
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.Editable
import android.text.TextWatcher
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner

/** What the operator writes over an SSTV picture; the callsign is printed apart from it. */
internal data class SstvCaption(val text: String = "", val place: Place = Place.TOP, val size: Size = Size.MEDIUM, val colour: Colour = Colour.WHITE) {
    enum class Place(val label: Int) {
        TOP(R.string.gap_sstv_top), CENTRE(R.string.gap_sstv_centre), BOTTOM(R.string.gap_sstv_bottom)
    }
    /** Letter height on a 240-line picture. */
    enum class Size(val label: Int, val lines: Int) {
        SMALL(R.string.gap_sstv_small, 18), MEDIUM(R.string.gap_sstv_medium, 26), LARGE(R.string.gap_sstv_large, 38)
    }
    enum class Colour(val label: Int, val fill: Int, val outline: Int) {
        WHITE(R.string.gap_sstv_white, Color.WHITE, Color.BLACK), YELLOW(R.string.gap_sstv_yellow, Color.rgb(255, 230, 0), Color.BLACK),
        CYAN(R.string.gap_sstv_cyan, Color.rgb(0, 230, 255), Color.BLACK), BLACK(R.string.gap_sstv_black, Color.BLACK, Color.WHITE)
    }

    /** Draws between [top] and [bottom], wrapping long lines and shrinking the letters until everything fits. */
    fun draw(canvas: Canvas, scale: Float, top: Float, bottom: Float) {
        val shown = text.trim().take(MAX_TEXT)
        if (shown.isEmpty()) return
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT_BOLD; strokeJoin = Paint.Join.ROUND }
        val margin = 8 * scale
        var height = size.lines * scale
        var layout: StaticLayout
        do {
            paint.textSize = height
            layout = StaticLayout.Builder.obtain(shown, 0, shown.length, paint, (canvas.width - 2 * margin).toInt())
                .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).build()
            height *= 0.9f
        } while (layout.height > bottom - top)
        val y = when (place) {
            Place.TOP -> top
            Place.CENTRE -> minOf((canvas.height - layout.height) / 2f, bottom - layout.height)
            Place.BOTTOM -> bottom - layout.height
        }
        canvas.save()
        canvas.translate(margin, y)
        paint.style = Paint.Style.STROKE; paint.strokeWidth = paint.textSize / 5; paint.color = colour.outline
        layout.draw(canvas)
        paint.style = Paint.Style.FILL; paint.color = colour.fill
        layout.draw(canvas)
        canvas.restore()
    }

    companion object { const val MAX_TEXT = 120 }
}

/** Text, position, size and colour fields shared by every screen that sends SSTV; what is set here is remembered. */
internal class SstvCaptionView(context: Context) : LinearLayout(context) {
    private val text: EditText
    private val place: Spinner
    private val size: Spinner
    private val colour: Spinner

    val caption get() = SstvCaption(text.text.toString(), SstvCaption.Place.values()[place.selectedItemPosition.coerceAtLeast(0)],
        SstvCaption.Size.values()[size.selectedItemPosition.coerceAtLeast(0)], SstvCaption.Colour.values()[colour.selectedItemPosition.coerceAtLeast(0)])

    init {
        orientation = VERTICAL
        val preferences = context.sstvPreferences()
        text = EditText(context).apply {
            id = R.id.sstv_caption
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            filters = arrayOf(InputFilter.LengthFilter(SstvCaption.MAX_TEXT))
            setText(preferences.getString("caption", ""))
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: Editable?) = preferences.edit().putString("caption", s.toString()).apply()
            })
        }
        label(R.string.parity_text).labelFor = text.id
        addView(text, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
        place = choice(R.string.gap_sstv_place, "caption-place", SstvCaption.Place.values().map { it.name to it.label }, SstvCaption().place.name)
        size = choice(R.string.gap_sstv_size, "caption-size", SstvCaption.Size.values().map { it.name to it.label }, SstvCaption().size.name)
        colour = choice(R.string.gap_sstv_colour, "caption-colour", SstvCaption.Colour.values().map { it.name to it.label }, SstvCaption().colour.name)
    }

    private fun label(label: Int) = Brand.text(context, 14f, Brand.Palette(context).muted).also { it.setText(label); addView(it) }

    private fun choice(label: Int, key: String, options: List<Pair<String, Int>>, fallback: String): Spinner {
        label(label)
        return Spinner(context).apply {
            contentDescription = context.getString(label)
            adapter = ArrayAdapter(context, android.R.layout.simple_spinner_dropdown_item, options.map { context.getString(it.second) })
            remember(key, options.map { it.first }, fallback)
        }.also { addView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)) }
    }
}

private fun Context.sstvPreferences() = getSharedPreferences("sstv", Context.MODE_PRIVATE)

/** Selects the value of [values] stored under [key] and stores each later choice. */
internal fun Spinner.remember(key: String, values: List<String>, fallback: String = values.first()) {
    val preferences = context.sstvPreferences()
    var last = values.indexOf(preferences.getString(key, fallback)).let { if (it < 0) values.indexOf(fallback) else it }
    setSelection(last)
    onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
        override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
            // Android also reports the initial selection; storing it would lose a mode that only another screen offers.
            if (position == last) return
            last = position
            preferences.edit().putString(key, values[position]).apply()
        }
        override fun onNothingSelected(parent: AdapterView<*>?) {}
    }
}

/** Mode spinner choice shared by the sending screens. */
internal fun Spinner.rememberSendMode(modes: List<SstvMode>) = remember("send-mode", modes.map { it.name })
