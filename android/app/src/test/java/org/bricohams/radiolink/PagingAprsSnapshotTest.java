package org.bricohams.radiolink;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class PagingAprsSnapshotTest {
    private static byte[] used(int total, int start, int bitmapBytes) {
        byte[] d = new byte[4 + bitmapBytes];
        FerriteProtocol.putU16(d, 0, total); FerriteProtocol.putU16(d, 2, start);
        return d;
    }

    @Test public void usedPagingAdvancesAndEnds() {
        assertEquals(64, PageValidator.nextUsedStart(used(200, 0, 8), 0, -1));
        assertEquals(-1, PageValidator.nextUsedStart(used(64, 0, 8), 0, 64));
        assertThrows(IllegalArgumentException.class, () -> PageValidator.nextUsedStart(used(200, 64, 8), 0, 200)); // wrong block
        assertThrows(IllegalArgumentException.class, () -> PageValidator.nextUsedStart(used(100, 64, 8), 64, 200)); // total changed
        assertThrows(IllegalArgumentException.class, () -> PageValidator.nextUsedStart(used(200, 0, 0), 0, -1)); // no progress
        assertThrows(IllegalArgumentException.class, () -> PageValidator.nextUsedStart(new byte[3], 0, -1));
    }

    @Test public void continuationAndContiguity() {
        PageValidator.checkContinuation(0, 5, 12);
        PageValidator.checkContinuation(10, 12, 12);
        assertThrows(IllegalArgumentException.class, () -> PageValidator.checkContinuation(5, 5, 12));
        assertThrows(IllegalArgumentException.class, () -> PageValidator.checkContinuation(5, 13, 12));
        PageValidator.checkContiguous(3, 3);
        assertThrows(IllegalArgumentException.class, () -> PageValidator.checkContiguous(3, 4));
    }

    @Test public void aprsInfoFieldFraming() {
        assertEquals(":EA5KAO-7 :Hola mundo{12", AprsFrame.infoField("ea5kao-7", "Hola mundo", 12));
        assertEquals(":N0CALL   :hi", AprsFrame.infoField("N0CALL", "hi", null));
        AprsFrame.Message m = AprsFrame.parseInfoField(":EA5KAO-7 :Hola mundo{12");
        assertEquals("EA5KAO-7", m.addressee); assertEquals("Hola mundo", m.text); assertEquals("12", m.id);
        assertNull(AprsFrame.parseInfoField(":N0CALL   :hi").id);
        assertEquals(":N0CALL   :ack12", AprsFrame.ackBody("N0CALL", "12"));
    }

    @Test public void aprsLimits() {
        char[] c67 = new char[67]; java.util.Arrays.fill(c67, 'a');
        AprsFrame.checkText(new String(c67));
        assertThrows(IllegalArgumentException.class, () -> AprsFrame.checkText(new String(c67) + "a"));
        for (String bad : new String[] {"", "a|b", "a~b", "a{b", "caf\u00e9"}) assertThrows(bad, IllegalArgumentException.class, () -> AprsFrame.checkText(bad));
        assertThrows(IllegalArgumentException.class, () -> AprsFrame.normalizeAddressee("TOOLONGCALL1"));
        assertThrows(IllegalArgumentException.class, () -> AprsFrame.parseInfoField("hello"));
    }

    @Test public void linkMsgSendPayloadUsesLengthPrefixes() {
        byte[] p = FerriteProtocol.msgSendPayload("ea5kao-7", "Hi");
        assertArrayEquals(new byte[] {8, 'E', 'A', '5', 'K', 'A', 'O', '-', '7', 2, 'H', 'i'}, p);
    }

    @Test public void messageInboxParsing() {
        byte[] data = {1, 0, /* incoming */ 1, /* state */ 3, /* tries */ 0, 5, 0, 0, 0, 3, 'A', 'B', 'C', 2, 'o', 'k'};
        List<String> msgs = RadioRecords.parseMessages(data);
        assertEquals(1, msgs.size());
        assertEquals("↓ de ABC · confirmado\nok\n5 s", msgs.get(0));
    }

    private static SnapshotCodec.Snapshot sample(int announcedContacts) {
        List<RadioRecords.Contact> contacts = new ArrayList<>();
        contacts.add(new RadioRecords.Contact(0, RadioRecords.encodeContact("EA5AAA", "Uno")));
        contacts.add(new RadioRecords.Contact(1, RadioRecords.encodeContact("EA5BBB", "Dos")));
        byte[] raw = new byte[41];
        for (int i = 0; i < raw.length; i++) raw[i] = (byte) (i * 7 + 1);
        java.util.Arrays.fill(raw, 8, 24, (byte) 0);
        System.arraycopy("CH1".getBytes(), 0, raw, 8, 3);
        List<RadioRecords.Channel> channels = new ArrayList<>();
        channels.add(new RadioRecords.Channel(0, raw));
        return new SnapshotCodec.Snapshot("Radtel", "RT-950 Pro", "ferrite", "0.9.6", 1, 1_780_000_000L, announcedContacts, contacts, 1, channels);
    }

    @Test public void snapshotRoundTripPreservesNativeBytes() {
        SnapshotCodec.Snapshot s = sample(2);
        SnapshotCodec.Snapshot back = SnapshotCodec.fromJson(SnapshotCodec.toJson(s));
        assertEquals("radtel/rt-950-pro/ferrite/0.9.6/1", back.templateKey());
        assertEquals(2, back.contacts.size());
        assertArrayEquals(s.contacts.get(1).raw, back.contacts.get(1).raw);
        assertArrayEquals(s.channels.get(0).raw, back.channels.get(0).raw);
        assertEquals(1_780_000_000L, back.savedAtUtc);
        assertEquals(true, back.contactsComplete());
    }

    @Test public void snapshotFlagsIncompleteAndRejectsBadInput() {
        assertEquals(false, SnapshotCodec.fromJson(SnapshotCodec.toJson(sample(3))).contactsComplete());
        String json = SnapshotCodec.toJson(sample(2));
        assertThrows(IllegalArgumentException.class, () -> SnapshotCodec.fromJson(json.replace("\"schema\": 1", "\"schema\": 2")));
        assertThrows(IllegalArgumentException.class, () -> SnapshotCodec.fromJson(json.replace("\"schema\": 1", "\"schema\": 0")));
        String chHex = SnapshotCodec.hex(sample(2).channels.get(0).raw);
        String tampered = json.replace(chHex, "02" + chHex.substring(2));
        assertThrows(IllegalArgumentException.class, () -> SnapshotCodec.fromJson(tampered));
        assertThrows(IllegalArgumentException.class, () -> SnapshotCodec.fromJson("{not json"));
    }

    @Test public void storeWritesAtomicallyAndKeepsBackup() throws Exception {
        File dir = Files.createTempDirectory("snap").toFile();
        SnapshotStore store = new SnapshotStore(dir);
        assertNull(store.load());
        store.save(sample(2));
        store.save(sample(2));
        assertEquals(2, store.load().contacts.size());
        assertEquals(true, new File(dir, "radio-snapshot.json.bak").exists());
        assertEquals(false, new File(dir, "radio-snapshot.json.tmp").exists());
    }
}
