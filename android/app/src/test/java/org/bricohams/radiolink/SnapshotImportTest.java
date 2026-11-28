package org.bricohams.radiolink;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class SnapshotImportTest {
    private static byte[] chan(int zone, String name, double mhz, boolean ext) {
        byte[] raw = new byte[ext ? 41 : 40];
        raw[0] = (byte) 0xA5;
        raw[1] = 0x5A;
        raw[2] = (byte) (zone & 255);
        raw[3] = (byte) (zone >> 8);
        long u = Math.round(mhz * 100_000.0);
        FerriteProtocol.putU32(raw, 4, u);
        byte[] n = name.getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        System.arraycopy(n, 0, raw, 8, n.length);
        raw[30] = 0x7F; // opaque native bytes that must survive untouched
        raw[raw.length - 1] = (byte) (ext ? 0x81 : 0x01);
        return raw;
    }

    private static SnapshotCodec.Snapshot snap(String version, List<RadioRecords.Contact> contacts, List<RadioRecords.Channel> channels) {
        return new SnapshotCodec.Snapshot("Radtel", "RT-950 Pro", "ferrite", version, 1, 1_780_000_000L, contacts.size(), contacts, channels.size(), channels);
    }

    private static RadioRecords.Contact contact(int i, String call, String name) {
        return new RadioRecords.Contact(i, RadioRecords.encodeContact(call, name));
    }

    private static List<RadioRecords.Channel> sampleChannels() {
        List<RadioRecords.Channel> l = new ArrayList<>();
        l.add(new RadioRecords.Channel(0, chan(0, "PMR 1", 446.00625, false)));
        l.add(new RadioRecords.Channel(1, chan(0, "VHF Rep", 145.6, true)));
        l.add(new RadioRecords.Channel(2, chan(3, "SAT ISS", 145.8, false)));
        return l;
    }

    @Test public void roundTripPreservesNativeBytesAndHash() {
        List<RadioRecords.Contact> cs = new ArrayList<>();
        cs.add(contact(0, "EA5AAA", "Uno"));
        cs.add(contact(1, "EA5BBB-9", "Dos"));
        SnapshotCodec.Snapshot a = snap("0.9.6", cs, sampleChannels());
        SnapshotCodec.Snapshot b = SnapshotCodec.fromJson(SnapshotCodec.toJson(a));
        assertEquals(SnapshotCodec.toJson(a), SnapshotCodec.toJson(b));
        for (int i = 0; i < a.channels.size(); i++) assertArrayEquals(a.channels.get(i).raw, b.channels.get(i).raw);
        for (int i = 0; i < a.contacts.size(); i++) assertArrayEquals(a.contacts.get(i).raw, b.contacts.get(i).raw);
        assertEquals(41, b.channels.get(1).raw.length);
        assertEquals(0x7F, b.channels.get(0).raw[30]);
    }

    @Test public void importingIdenticalSnapshotWritesNothing() {
        List<RadioRecords.Contact> cs = new ArrayList<>();
        cs.add(contact(0, "EA5AAA", "Uno"));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", cs, sampleChannels()), snap("0.9.6", cs, sampleChannels()));
        assertTrue(p.errors.toString(), p.writesAllowed());
        assertTrue(p.ops.isEmpty());
        assertEquals(1, p.unchangedContacts);
        assertEquals(3, p.unchangedChannels);
    }

    @Test public void zonesAreSummarisedAndChangesBecomeOps() {
        List<RadioRecords.Channel> in = sampleChannels();
        in.set(2, new RadioRecords.Channel(2, chan(3, "SAT ISS", 145.825, false)));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", new ArrayList<>(), in), snap("0.9.6", new ArrayList<>(), sampleChannels()));
        assertEquals(Integer.valueOf(2), p.zoneCounts.get(0));
        assertEquals(Integer.valueOf(1), p.zoneCounts.get(3));
        assertEquals(1, p.ops.size());
        assertFalse(p.ops.get(0).contact);
        assertEquals(2, p.ops.get(0).index);
        assertArrayEquals(in.get(2).raw, p.ops.get(0).raw);
    }

    @Test public void duplicateChannelIndexConflictBlocksWrites() {
        List<RadioRecords.Channel> in = sampleChannels();
        in.add(new RadioRecords.Channel(1, chan(0, "Other", 144.8, false)));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", new ArrayList<>(), in), snap("0.9.6", new ArrayList<>(), sampleChannels()));
        assertFalse(p.writesAllowed());
    }

    @Test public void identicalDuplicateChannelIsOnlyAWarning() {
        List<RadioRecords.Channel> in = sampleChannels();
        in.add(new RadioRecords.Channel(1, in.get(1).raw));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", new ArrayList<>(), in), snap("0.9.6", new ArrayList<>(), sampleChannels()));
        assertTrue(p.errors.toString(), p.writesAllowed());
        assertEquals(1, p.skippedDuplicates);
    }

    @Test public void sameZoneNameFrequencyOnTwoIndexesWarns() {
        List<RadioRecords.Channel> in = sampleChannels();
        in.add(new RadioRecords.Channel(3, chan(0, "PMR 1", 446.00625, false)));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", new ArrayList<>(), in), snap("0.9.6", new ArrayList<>(), sampleChannels()));
        assertTrue(p.writesAllowed());
        assertTrue(p.warnings.toString(), p.warnings.toString().contains("repite zona/nombre/frecuencia"));
    }

    @Test public void aprsContactDuplicatesAndUpserts() {
        List<RadioRecords.Contact> cur = new ArrayList<>();
        cur.add(contact(0, "EA5AAA", "Uno"));
        List<RadioRecords.Contact> in = new ArrayList<>();
        in.add(contact(0, "EA5AAA", "Uno"));
        in.add(contact(1, "EA5BBB", "Nuevo"));
        in.add(contact(2, "EA5BBB", "Nuevo"));
        SnapshotImporter.Plan p = SnapshotImporter.analyse(snap("0.9.6", in, sampleChannels()), snap("0.9.6", cur, sampleChannels()));
        assertTrue(p.errors.toString(), p.writesAllowed());
        assertEquals(1, p.skippedDuplicates);
        assertEquals(1, p.unchangedContacts);
        assertEquals(1, p.ops.size());
        assertTrue(p.ops.get(0).contact);
        assertEquals(SnapshotImporter.UPSERT_INDEX, p.ops.get(0).index);
        assertArrayEquals(RadioRecords.encodeContact("EA5BBB", "Nuevo"), p.ops.get(0).raw);

        in.add(contact(3, "EA5BBB", "Distinto"));
        assertFalse(SnapshotImporter.analyse(snap("0.9.6", in, sampleChannels()), snap("0.9.6", cur, sampleChannels())).writesAllowed());
    }

    @Test public void wrongTemplateIncompleteOrUnknownRadioBlockWrites() {
        List<RadioRecords.Contact> cs = new ArrayList<>();
        assertFalse(SnapshotImporter.analyse(snap("0.9.6", cs, sampleChannels()), snap("0.9.7", cs, sampleChannels())).writesAllowed());
        assertFalse(SnapshotImporter.analyse(snap("0.9.6", cs, sampleChannels()), null).writesAllowed());
        SnapshotCodec.Snapshot partial = new SnapshotCodec.Snapshot("Radtel", "RT-950 Pro", "ferrite", "0.9.6", 1, 1L, 5, cs, 3, sampleChannels());
        assertFalse(SnapshotImporter.analyse(partial, snap("0.9.6", cs, sampleChannels())).writesAllowed());
    }

    @Test public void suggestedFileNameIsStableAndSafe() {
        SnapshotCodec.Snapshot s = new SnapshotCodec.Snapshot("Radtel", "RT-950 Pro", "ferrite", "0.9.6", 1, 1_795_860_900L, 0, new ArrayList<>(), 0, new ArrayList<>());
        assertEquals("radtel-rt-950-pro-20261128T101500Z.bricohams.json", SnapshotImporter.suggestedFileName(s));
    }
}
