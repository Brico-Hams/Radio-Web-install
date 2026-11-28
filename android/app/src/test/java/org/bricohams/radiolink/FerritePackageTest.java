package org.bricohams.radiolink;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/**
 * Differential tests: every verdict in ferrite-package-vectors.json was produced by the t2 Rust reference validator
 * (see _copilot_runs/r2-radicodex/vectorgen). The Java port must return the identical verdict.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class FerritePackageTest {
    private static JSONObject vectors;
    private static List<FerritePackage.TrustedKey> trusted;

    @Before public void load() throws Exception {
        try (InputStream in = FerritePackageTest.class.getResourceAsStream("/ferrite-package-vectors.json")) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            for (int n; (n = in.read(chunk)) > 0; ) buf.write(chunk, 0, n);
            vectors = new JSONObject(new String(buf.toByteArray(), StandardCharsets.UTF_8));
        }
        trusted = Collections.singletonList(new FerritePackage.TrustedKey(SnapshotCodec.unhex(vectors.getString("trustedPub"))));
        assertEquals(vectors.getString("trustedKeyId"), SnapshotCodec.hex(trusted.get(0).keyId));
    }

    private static FerritePackage.Target target(JSONObject t) throws Exception {
        return new FerritePackage.Target(t.getString("model"), t.getInt("hwRev"), t.getInt("abi"), t.getInt("api"), t.getLong("granted"),
                t.getLong("maxState"), t.getLong("maxPayload"), trusted, t.isNull("installed") ? null : t.getLong("installed"), t.getLong("floor"));
    }

    private static String verdict(byte[] pkg, FerritePackage.Target t) {
        try {
            FerritePackage.Verified v = FerritePackage.validate(pkg, t);
            return "Ok app=" + v.manifest.appId + " code=" + v.manifest.versionCode + " payload=" + SnapshotCodec.hex(v.payload);
        } catch (FerritePackage.PackageException e) {
            return e.getMessage();
        }
    }

    @Test public void everyNamedCaseMatchesTheRustReference() throws Exception {
        JSONArray cases = vectors.getJSONArray("cases");
        assertTrue(cases.length() >= 30);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            assertEquals(c.getString("name"), c.getString("expect"), verdict(SnapshotCodec.unhex(c.getString("pkg")), target(c.getJSONObject("target"))));
        }
    }

    @Test public void everyTruncatedPrefixAndFlippedByteMatchesTheReference() throws Exception {
        byte[] good = SnapshotCodec.unhex(vectors.getString("goodPkg"));
        FerritePackage.Target t = target(vectors.getJSONArray("cases").getJSONObject(0).getJSONObject("target"));
        JSONArray trunc = vectors.getJSONArray("truncExpect"), flip = vectors.getJSONArray("flipExpect");
        assertEquals(good.length, trunc.length());
        assertEquals(good.length, flip.length());
        for (int k = 0; k < good.length; k++) {
            byte[] prefix = java.util.Arrays.copyOf(good, k);
            assertEquals("prefix " + k, trunc.getString(k), verdict(prefix, t));
            byte[] flipped = good.clone();
            flipped[k] ^= 0x40;
            assertEquals("flip " + k, flip.getString(k), verdict(flipped, t));
        }
    }

    @Test public void oversizeIsRejectedBeforeParsing() throws Exception {
        FerritePackage.Target t = target(vectors.getJSONArray("cases").getJSONObject(0).getJSONObject("target"));
        assertEquals(vectors.getString("oversizeExpect"), verdict(new byte[FerritePackage.MAX_PACKAGE + 1], t));
    }

    @Test public void ed25519MatchesRfc8032AndRejectsTampering() {
        byte[] pub1 = SnapshotCodec.unhex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
        byte[] sig1 = SnapshotCodec.unhex("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
        assertTrue(Ed25519.verifyStrict(pub1, new byte[0], sig1));
        byte[] pub2 = SnapshotCodec.unhex("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c");
        byte[] sig2 = SnapshotCodec.unhex("92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00");
        assertTrue(Ed25519.verifyStrict(pub2, new byte[] {0x72}, sig2));
        assertFalse(Ed25519.verifyStrict(pub2, new byte[] {0x73}, sig2));
        assertFalse(Ed25519.verifyStrict(pub1, new byte[0], sig2));
        byte[] bad = sig1.clone();
        bad[63] |= (byte) 0xf0; // S >= L must be refused (non-canonical scalar)
        assertFalse(Ed25519.verifyStrict(pub1, new byte[0], bad));
        byte[] identity = new byte[32];
        identity[0] = 1; // small-order public key (the neutral element)
        assertFalse(Ed25519.verifyStrict(identity, new byte[0], sig1));
        assertFalse(Ed25519.verifyStrict(pub1, new byte[0], new byte[63]));
    }

    // ---- installer gate ----

    private static PackageInstaller.RadioIdentity rt950() {
        return new PackageInstaller.RadioIdentity("Radtel RT-950 Pro", 1, 1, 3, FerritePackage.PERM_READ_RADIO | FerritePackage.PERM_GPS, 64, 64 * 1024, 1, "0.9.6");
    }

    private static byte[] named(String name) throws Exception {
        JSONArray cases = vectors.getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++)
            if (cases.getJSONObject(i).getString("name").equals(name)) return SnapshotCodec.unhex(cases.getJSONObject(i).getString("pkg"));
        throw new IllegalArgumentException(name);
    }

    private static final class CountingWriter implements PackageInstaller.PackageWriter {
        int writes;
        boolean fail;

        @Override public void write(FerritePackage.Manifest m, byte[] payload) throws IOException {
            writes++;
            if (fail) throw new IOException("read-back mismatch");
        }
    }

    private static void assertRejected(PackageInstaller installer, byte[] pkg, String expectedName, CountingWriter w) throws Exception {
        try {
            installer.install(pkg, w);
            fail("accepted, expected " + expectedName);
        } catch (FerritePackage.PackageException e) {
            assertEquals(expectedName, e.name);
        }
        assertEquals("transport touched despite rejection", 0, w.writes);
    }

    @Test public void incompatibleRadioNeverReachesTheWriter() throws Exception {
        PackageInstaller.InstallState state = new PackageInstaller.InstallState();
        CountingWriter w = new CountingWriter();
        assertRejected(new PackageInstaller(new PackageInstaller.RadioIdentity("Other Radio", 1, 1, 3, 3, 64, 65536, 1, "x"), trusted, state), named("good"), "WrongModel", w);
        assertRejected(new PackageInstaller(new PackageInstaller.RadioIdentity("Radtel RT-950 Pro", 5, 1, 3, 3, 64, 65536, 1, "x"), trusted, state), named("good"), "WrongRevision", w);
        assertRejected(new PackageInstaller(new PackageInstaller.RadioIdentity("Radtel RT-950 Pro", 1, 2, 3, 3, 64, 65536, 1, "x"), trusted, state), named("good"), "AbiMismatch", w);
        assertRejected(new PackageInstaller(rt950(), trusted, state), named("api_too_new"), "ApiTooNew", w);
        assertRejected(new PackageInstaller(rt950(), trusted, state), named("bad_signature"), "BadSignature", w);
        assertRejected(new PackageInstaller(rt950(), Collections.<FerritePackage.TrustedKey>emptyList(), state), named("good"), "UnknownKey", w);
    }

    @Test public void unverifiedIdentityFailsClosed() throws Exception {
        CountingWriter w = new CountingWriter();
        PackageInstaller.InstallState state = new PackageInstaller.InstallState();
        assertRejected(new PackageInstaller(null, trusted, state), named("good"), "IdentityUnknown", w);
        assertRejected(new PackageInstaller(new PackageInstaller.RadioIdentity("", 0, 0, 0, 0, 0, 0, 1, "x"), trusted, state), named("good"), "IdentityUnknown", w);
    }

    @Test public void installRecordsStateOnlyAfterConfirmedWriteAndBlocksDowngrade() throws Exception {
        PackageInstaller.InstallState state = new PackageInstaller.InstallState();
        PackageInstaller installer = new PackageInstaller(rt950(), trusted, state);
        CountingWriter w = new CountingWriter();
        w.fail = true;
        try {
            installer.install(named("good"), w);
            fail();
        } catch (IOException expected) {
            assertEquals(1, w.writes);
        }
        assertNull("state must not change when the radio did not confirm", state.installed("bricohams.sysinfo"));
        w.fail = false;
        assertEquals("bricohams.sysinfo", installer.install(named("good"), w).appId);
        assertEquals(Long.valueOf(20), state.installed("bricohams.sysinfo"));
        installer.install(named("good"), w); // reinstalling the same code is allowed
        state.record("bricohams.sysinfo", 21, 0);
        int before = w.writes;
        try {
            installer.install(named("good"), w);
            fail();
        } catch (FerritePackage.PackageException e) {
            assertEquals("Downgrade", e.name);
        }
        assertEquals(before, w.writes);
        state.record("bricohams.sysinfo", 21, 25); // retired release: floor above the package
        assertEquals(25, state.floor("bricohams.sysinfo"));
    }
}
