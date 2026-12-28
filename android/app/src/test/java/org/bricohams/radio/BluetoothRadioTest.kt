package org.bricohams.radio

import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class BluetoothRadioTest {
    /** Like a socket stream: blocks until there is data, and fails when the socket is closed. */
    private class Incoming : InputStream() {
        val chunks = LinkedBlockingQueue<ByteArray>()
        override fun read(): Int = throw AssertionError("one byte at a time")
        override fun read(target: ByteArray): Int {
            val chunk = chunks.take()
            if (chunk.isEmpty()) throw IOException("socket closed")
            chunk.copyInto(target)
            return chunk.size
        }
    }
    private val incoming = Incoming()
    private val losses = AtomicInteger()
    private val lost = CountDownLatch(1)
    private val closes = AtomicInteger()
    private var radio: BluetoothRadio? = null
    private fun open(output: OutputStream = ByteArrayOutputStream()) =
        BluetoothRadio(incoming, output, { closes.incrementAndGet(); incoming.chunks.add(ByteArray(0)) }) { losses.incrementAndGet(); lost.countDown() }
            .also { radio = it }
    private fun error(id: Int, block: () -> Unit) = assertEquals(id, (assertThrows(Exception::class.java) { block() } as LocalizedError).text.id)

    @After fun close() { radio?.close() }

    @Test fun joinsAndSplitsChunksAndDropsStaleBytes() {
        val sent = ByteArrayOutputStream()
        val link = open(sent)
        link.write(ascii("ID;"), 500)
        assertEquals("ID;", sent.toString())
        incoming.chunks.add(ascii("ID0"))
        incoming.chunks.add(ascii("20;x"))
        assertEquals("ID020;", String(link.read(6, 2_000)))
        link.discardPending()
        error(R.string.err_bt_timeout) { link.read(1, 30) }
        assertEquals("a slow radio is not a lost link", 0, losses.get())
    }

    @Test fun aLostLinkIsReportedOnceAndEverythingFailsAtOnce() {
        val link = open()
        incoming.chunks.add(ByteArray(0))
        assertTrue(lost.await(5, TimeUnit.SECONDS))
        error(R.string.err_bt_lost) { link.read(1, 60_000) }
        error(R.string.err_bt_lost) { link.write(ascii("FA;"), 500) }
        link.close()
        assertEquals(1, losses.get())
        assertEquals(1, closes.get())
    }

    @Test fun losingTheLinkWakesAWaitingRead() {
        val link = open()
        Thread { Thread.sleep(100); incoming.chunks.add(ByteArray(0)) }.start()
        val start = System.nanoTime()
        error(R.string.err_bt_lost) { link.read(1, 60_000) }
        assertTrue(System.nanoTime() - start < 30_000_000_000L)
    }

    @Test fun closingOnPurposeIsNotALossAndBreaksAWaitingRead() {
        val link = open()
        val closer = Thread { Thread.sleep(100); link.close() }.apply { start() }
        error(R.string.err_bt_closed) { link.read(1, 60_000) }
        closer.join(5_000) // the read wakes up before the link itself is closed
        link.close()
        error(R.string.err_bt_closed) { link.write(ascii("FA;"), 500) }
        assertEquals(0, losses.get())
        assertEquals(1, closes.get())
    }

    @Test fun aStuckOrFailedWriteEndsTheLink() {
        val gate = CountDownLatch(1)
        val stuck = open(object : OutputStream() {
            override fun write(byte: Int) { gate.await() }
        })
        error(R.string.err_bt_lost) { stuck.write(ascii("F"), 50) }
        gate.countDown()
        assertEquals(1, losses.get())
        val broken = open(object : OutputStream() {
            override fun write(byte: Int) = throw IOException("broken pipe")
        })
        error(R.string.err_bt_lost) { broken.write(ascii("F"), 500) }
        assertEquals(2, losses.get())
    }

    @Test fun onlyASilentRadioTriesTheOtherPortSettings() {
        fun tries(model: RigModel, baud: Int, wireless: Boolean, error: Exception): List<Pair<Int, Boolean>> {
            val seen = ArrayList<Pair<Int, Boolean>>()
            assertThrows(Exception::class.java) { tryRigPorts<Unit>(model, baud, wireless) { rate, dtr -> seen.add(rate to dtr); throw error } }
            return seen
        }
        val silent = LocalizedIOException(UiText(R.string.err_rig_timeout))
        assertEquals(listOf(38400 to false, 115200 to false), tries(RigModel.TRUSDX, 38400, false, silent))
        assertEquals(listOf(115200 to false, 38400 to false), tries(RigModel.TRUSDX, 115200, false, silent))
        assertEquals(listOf(9600 to false, 9600 to true), tries(RigModel.THD75, 9600, false, silent))
        assertEquals(1, tries(RigModel.THD75, 9600, true, silent).size)
        assertEquals(1, tries(RigModel.FT817, 4800, false, silent).size)
        assertEquals(1, tries(RigModel.THD75, 9600, false, IOException("unplugged")).size)
    }
}
