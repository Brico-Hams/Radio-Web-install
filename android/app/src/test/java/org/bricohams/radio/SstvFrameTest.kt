package org.bricohams.radio

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.ByteArrayOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SstvFrameTest {
    private val mode = SstvModes.ROBOT36

    /** JPEG of [width] x [height] as stored, with the EXIF [orientation] a phone writes when it is held upright. */
    private fun jpeg(width: Int, height: Int, orientation: Int = 1, draw: (Canvas, Paint) -> Unit): ByteArray {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        Canvas(bitmap).apply { drawColor(Color.WHITE); draw(this, Paint()) }
        val plain = ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, 95, it) }.toByteArray()
        val exif = "Exif".toByteArray() + byteArrayOf(0, 0, 'M'.code.toByte(), 'M'.code.toByte(), 0, 42, 0, 0, 0, 8,
            0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation.toByte(), 0, 0, 0, 0, 0, 0)
        val size = exif.size + 2
        return plain.copyOf(2) + byteArrayOf(0xff.toByte(), 0xe1.toByte(), (size shr 8).toByte(), size.toByte()) + exif + plain.copyOfRange(2, plain.size)
    }
    private fun halves(orientation: Int) = jpeg(400, 300, orientation) { canvas, paint ->
        paint.color = Color.RED; canvas.drawRect(0f, 0f, 200f, 300f, paint)
        paint.color = Color.BLUE; canvas.drawRect(200f, 0f, 400f, 300f, paint)
    }
    private fun name(pixel: Int) = when {
        Color.red(pixel) > 180 && Color.blue(pixel) < 80 -> "red"
        Color.blue(pixel) > 180 && Color.red(pixel) < 80 -> "blue"
        else -> Integer.toHexString(pixel)
    }

    @Test fun thePhotoIsSentUprightAsThePhoneShowsIt() {
        fun ends(orientation: Int, turns: Int): List<String> {
            val frame = SstvFrame.load(halves(orientation), "EA1ABC", mode, turns = turns)
            assertEquals(320, frame.width); assertEquals(240, frame.height)
            return listOf(name(frame.getPixel(160, 40)), name(frame.getPixel(160, 170)), name(frame.getPixel(40, 100)), name(frame.getPixel(280, 100)))
        }
        // top, bottom, left, right
        assertEquals(listOf("red", "blue"), ends(1, 0).drop(2))
        assertEquals(listOf("blue", "red"), ends(3, 0).drop(2))
        assertEquals(listOf("red", "blue"), ends(6, 0).take(2))
        assertEquals(listOf("blue", "red"), ends(8, 0).take(2))
        assertEquals(listOf("blue", "red"), ends(2, 0).drop(2))
        // The button turns clockwise from what is seen.
        assertEquals(listOf("red", "blue"), ends(1, 1).take(2))
        assertEquals(listOf("blue", "red"), ends(6, 1).drop(2))
    }

    @Test fun proportionsAreKeptAndTheCentreIsUsed() {
        for ((width, height) in listOf(1200 to 400, 400 to 1200)) {
            val photo = jpeg(width, height) { canvas, paint ->
                paint.color = Color.RED
                canvas.drawRect(width / 2f - 50, height / 2f - 50, width / 2f + 50, height / 2f + 50, paint)
            }
            val frame = SstvFrame.load(photo, "EA1ABC", mode)
            val across = (0 until 320).count { name(frame.getPixel(it, 120)) == "red" }
            val down = (0 until 240).count { name(frame.getPixel(160, it)) == "red" }
            assertTrue("$width x $height: $across x $down", across > 50 && kotlin.math.abs(across - down) <= 3)
        }
    }

    @Test fun theCallsignIsAlwaysPrintedWithoutHidingTheBottomOfThePhoto() {
        for (background in listOf(Color.WHITE, Color.BLACK)) for (size in listOf(SstvModes.ROBOT36, SstvModes.PD120)) {
            val photo = jpeg(640, 480) { canvas, _ -> canvas.drawColor(background) }
            fun changed(frame: Bitmap, rows: IntRange): Double {
                val total = rows.count() * frame.width
                return rows.sumOf { y -> (0 until frame.width).count {
                    val p = frame.getPixel(it, y); kotlin.math.abs(Color.green(p) - Color.green(background)) > 100 } }.toDouble() / total
            }
            val band = size.height * 5 / 6 until size.height
            val top = 0 until size.height / 6
            val plain = SstvFrame.load(photo, "EA1ABC", size)
            assertTrue("printed ${changed(plain, band)}", changed(plain, band) in 0.02..0.35)
            assertEquals(0.0, changed(plain, top), 0.0)
            val written = SstvFrame.load(photo, "EA1ABC", size, SstvCaption("CQ SSTV 73 " + "W".repeat(80)))
            assertTrue(changed(written, top) > 0.02)
            // Long text wraps instead of running out of the picture.
            assertTrue((0 until size.height).all { kotlin.math.abs(Color.green(written.getPixel(size.width - 1, it)) - Color.green(background)) < 100 })
            assertTrue(changed(written, band) in 0.02..0.35)
        }
    }

    @Test fun theCaptionGoesWhereItsSizeAndColourSayAndNeverOverTheCallsign() {
        for (size in listOf(SstvModes.ROBOT36, SstvModes.PD120)) {
            val photo = jpeg(640, 480) { canvas, _ -> canvas.drawColor(Color.rgb(128, 128, 128)) }
            val plain = SstvFrame.load(photo, "EA5XXX", size)
            fun rows(caption: SstvCaption): List<Int> {
                val frame = SstvFrame.load(photo, "EA5XXX", size, caption)
                return (0 until size.height).filter { y -> (0 until size.width).any { frame.getPixel(it, y) != plain.getPixel(it, y) } }
            }
            val top = rows(SstvCaption("CQ"))
            assertTrue("$top", top.last() < size.height / 4)
            val centre = rows(SstvCaption("CQ", SstvCaption.Place.CENTRE))
            assertEquals(size.height / 2f, (centre.first() + centre.last()) / 2f, size.height / 20f)
            val bottom = rows(SstvCaption("CQ", SstvCaption.Place.BOTTOM))
            assertTrue("$bottom", bottom.first() > size.height * 0.6)
            val heights = SstvCaption.Size.values().map { rows(SstvCaption("CQ", size = it)).size }
            assertTrue("$heights", heights[0] < heights[1] && heights[1] < heights[2])
            assertTrue(rows(SstvCaption("CQ\nEA5XXX")).size > top.size * 3 / 2)
            // The longest text at the largest size stays inside the picture and leaves the callsign strip alone.
            val callTop = (0 until size.height).first { y -> (0 until size.width).any { Color.red(plain.getPixel(it, y)) < 40 } }
            for (place in SstvCaption.Place.values()) for (text in listOf("W".repeat(200), "W\n".repeat(60))) {
                val full = rows(SstvCaption(text, place, SstvCaption.Size.LARGE))
                assertTrue("$place ${full.first()}..${full.last()} < $callTop", full.first() > 0 && full.last() < callTop)
            }
            for (colour in SstvCaption.Colour.values()) {
                val frame = SstvFrame.load(photo, "EA5XXX", size, SstvCaption("HHH", size = SstvCaption.Size.LARGE, colour = colour))
                val seen = top.flatMap { y -> (0 until size.width).map { frame.getPixel(it, y) } }
                assertTrue("$colour", colour.fill in seen && colour.outline in seen)
            }
        }
    }
}
