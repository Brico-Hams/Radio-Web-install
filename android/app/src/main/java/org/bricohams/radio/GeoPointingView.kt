package org.bricohams.radio

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * Three small drawings side by side: compass with the azimuth, elevation arc, and the LNB seen from behind the dish rotated
 * by the skew (positive = clockwise on screen, as in [GeoPointing]).
 */
class GeoPointingView(context: Context) : ToolsChartView(context, 0.42f) {
    private var result: GeoPointing.Result? = null
    private val ring = stroke(colors.outline, 1.5f)
    private val tick = stroke(colors.muted, 1f)
    private val reference = dashed(stroke(colors.muted, 2f))
    private val line = stroke(colors.orange, 4f)
    private val hidden = dashed(stroke(colors.error, 3f))
    private val cardinal = text(12f, colors.text, bold = true)
    private val caption = text(11f, colors.muted)
    private val value = text(13f, colors.text, bold = true)
    private val body = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colors.orange }
    private val cardinals = listOf(R.string.tools_cardinal_n, R.string.tools_cardinal_e, R.string.tools_cardinal_s, R.string.tools_cardinal_w)
        .map { context.getString(it) }
    private val labels = listOf(R.string.geo_draw_compass, R.string.geo_draw_elevation, R.string.geo_draw_lnb).map { context.getString(it) }

    init { contentDescription = context.getString(R.string.geo_cd_empty) }

    override fun heightFor(width: Int) = min((width * 0.42f).toInt(), (220 * density).toInt())

    /** Where the phone points now (true azimuth, elevation), drawn over the compass and the elevation arc. */
    var phone: Pair<Double, Double>? = null
        set(value) { field = value; invalidate() }
    private val live = stroke(colors.positive, 3f)

    fun show(value: GeoPointing.Result?) {
        result = value
        contentDescription = when {
            value == null -> context.getString(R.string.geo_cd_empty)
            !value.visible -> context.getString(R.string.geo_cd_hidden, toolsNumber(value.elevationDeg, 1))
            else -> context.getString(R.string.geo_cd, toolsNumber(value.azimuthDeg, 1), toolsNumber(value.elevationDeg, 1),
                toolsNumber(kotlin.math.abs(value.skewDeg), 1),
                context.getString(if (value.skewDeg >= 0) R.string.geo_clockwise else R.string.geo_counterclockwise))
        }
        invalidate()
    }

    override fun draw(canvas: Canvas, w: Float, h: Float) {
        val cell = w / 3
        val radius = min(cell, h - 44 * density) / 2 - 6 * density
        val cy = (h - 22 * density) / 2 + 4 * density
        for (i in 0..2) canvas.drawText(labels[i], cell * (i + 0.5f), h - 6 * density, caption)
        val r = result
        compass(canvas, cell * 0.5f, cy, radius, r)
        elevation(canvas, cell * 1.5f, cy, radius, r)
        lnb(canvas, cell * 2.5f, cy, radius, r)
    }

    private fun compass(canvas: Canvas, cx: Float, cy: Float, radius: Float, r: GeoPointing.Result?) {
        canvas.drawCircle(cx, cy, radius, ring)
        for (k in 0 until 4) {
            val a = Math.toRadians(k * 90.0)
            canvas.drawLine(cx + sin(a).toFloat() * radius * 0.88f, cy - cos(a).toFloat() * radius * 0.88f,
                cx + sin(a).toFloat() * radius, cy - cos(a).toFloat() * radius, tick)
            canvas.drawText(cardinals[k], cx + sin(a).toFloat() * (radius - 12 * density),
                baseline(cardinal, cy - cos(a).toFloat() * (radius - 12 * density)), cardinal)
        }
        phone?.let { (azimuth, _) ->
            val p = Math.toRadians(azimuth)
            canvas.drawLine(cx, cy, cx + sin(p).toFloat() * radius * 0.85f, cy - cos(p).toFloat() * radius * 0.85f, live)
        }
        if (r == null) return
        val a = Math.toRadians(r.azimuthDeg)
        canvas.drawLine(cx, cy, cx + sin(a).toFloat() * radius * 0.7f, cy - cos(a).toFloat() * radius * 0.7f, if (r.visible) line else hidden)
        canvas.drawText(toolsNumber(r.azimuthDeg, 0) + "°", cx, cy + radius * 0.35f, value)
    }

    private fun elevation(canvas: Canvas, cx: Float, cy: Float, radius: Float, r: GeoPointing.Result?) {
        val left = cx - radius
        val ground = cy + radius * 0.6f
        canvas.drawLine(left, ground, cx + radius, ground, ring)
        val arc = RectF(left, ground - radius * 2, left + radius * 2, ground)
        canvas.drawArc(arc, -90f, 90f, false, tick)
        canvas.drawLine(left, ground, left, ground - radius * 1.8f, tick)
        phone?.let { (_, elevation) ->
            val p = Math.toRadians(elevation.coerceIn(-30.0, 90.0))
            canvas.drawLine(left, ground, left + cos(p).toFloat() * radius * 1.9f, ground - sin(p).toFloat() * radius * 1.9f, live)
        }
        if (r == null) return
        val clamped = r.elevationDeg.coerceIn(-30.0, 90.0)
        val a = Math.toRadians(clamped)
        canvas.drawLine(left, ground, left + cos(a).toFloat() * radius * 1.8f, ground - sin(a).toFloat() * radius * 1.8f,
            if (r.visible) line else hidden)
        canvas.drawText(toolsNumber(r.elevationDeg, 1) + "°", cx + radius * 0.3f, ground + 14 * density, value)
    }

    private fun lnb(canvas: Canvas, cx: Float, cy: Float, radius: Float, r: GeoPointing.Result?) {
        canvas.drawCircle(cx, cy, radius, ring)
        canvas.drawLine(cx, cy - radius, cx, cy + radius, reference)
        if (r == null) return
        canvas.save()
        canvas.rotate(r.skewDeg.toFloat(), cx, cy)
        val half = radius * 0.5f
        canvas.drawRoundRect(RectF(cx - radius * 0.14f, cy - half, cx + radius * 0.14f, cy + half), 4 * density, 4 * density, body)
        canvas.drawLine(cx, cy - radius, cx, cy - half, line)
        canvas.restore()
        canvas.drawText((if (r.skewDeg >= 0) "+" else "-") + toolsNumber(kotlin.math.abs(r.skewDeg), 1) + "°", cx, cy + radius + 12 * density, value)
    }
}
