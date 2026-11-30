package org.bricohams.radiolink;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Validator for the Ferrite app package ({@code FPKG} v1). It is a port of the reference validator
 * {@code crates/ferrite-package} (branch copilot/t2-ferrite-framework, docs/PACKAGE_FORMAT.md): same field
 * rules, same check order and same error names, so a front end gives the same reason on every platform.
 * It only decides; it never installs.
 */
final class FerritePackage {
    static final byte[] MAGIC = {'F', 'P', 'K', 'G'};
    static final int FORMAT = 1;
    static final int SIG_LEN = 64;
    static final int HASH_LEN = 32;
    static final int KEY_ID_LEN = 8;
    static final int MAX_PACKAGE = 256 * 1024;
    static final int MAX_RESOURCES = 16;

    static final long PERM_READ_RADIO = 1, PERM_STORAGE = 2, PERM_GPS = 4, PERM_AUDIO_RX = 8;
    static final long PERM_ALL = PERM_READ_RADIO | PERM_STORAGE | PERM_GPS | PERM_AUDIO_RX;

    private FerritePackage() {}

    /** Failure with the reference crate's error name; {@link #getMessage()} is its Debug text. */
    static final class PackageException extends Exception {
        private static final long serialVersionUID = 1L;
        final String name;

        PackageException(String name, String debug) {
            super(debug);
            this.name = name;
        }
    }

    static final class Manifest {
        String appId, vendor, model;
        int[] version = new int[3];
        long versionCode, rollbackFloor, permissions, stateBytes, payloadLen;
        int hwRevMask, abi, minApi;
        final List<long[]> resources = new ArrayList<>();
        byte[] payloadSha256, keyId;
    }

    static final class Verified {
        final Manifest manifest;
        final byte[] payload;

        Verified(Manifest manifest, byte[] payload) {
            this.manifest = manifest;
            this.payload = payload;
        }
    }

    /** A trusted signer: key id (first 8 bytes of SHA-256 of the key) and the 32-byte Ed25519 public key. */
    static final class TrustedKey {
        final byte[] keyId, publicKey;

        TrustedKey(byte[] publicKey) {
            this.publicKey = publicKey.clone();
            this.keyId = keyId(publicKey);
        }
    }

    /** What the radio is, and what is already installed. */
    static final class Target {
        final String model;
        final int hwRev, abi, api;
        final long granted, maxState, maxPayload;
        final List<TrustedKey> trusted;
        final Long installed;
        final long floor;

        Target(String model, int hwRev, int abi, int api, long granted, long maxState, long maxPayload,
               List<TrustedKey> trusted, Long installed, long floor) {
            this.model = model; this.hwRev = hwRev; this.abi = abi; this.api = api; this.granted = granted;
            this.maxState = maxState; this.maxPayload = maxPayload;
            this.trusted = Collections.unmodifiableList(new ArrayList<>(trusted));
            this.installed = installed; this.floor = floor;
        }
    }

    static byte[] keyId(byte[] publicKey) {
        return Arrays.copyOf(sha256(publicKey), KEY_ID_LEN);
    }

    private static byte[] sha256(byte[] data) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(data);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static PackageException err(String name) { return new PackageException(name, name); }
    private static PackageException err(String name, String args) { return new PackageException(name, name + args); }
    private static PackageException badField(String what) { return err("BadField", "(\"" + what + "\")"); }

    private static final class Reader {
        final byte[] b;
        int pos;

        Reader(byte[] b) { this.b = b; }

        int remaining() { return b.length - pos; }

        byte[] take(long n) throws PackageException {
            if (n > remaining()) throw err("Truncated");
            byte[] out = Arrays.copyOfRange(b, pos, pos + (int) n);
            pos += (int) n;
            return out;
        }

        int u8() throws PackageException { return take(1)[0] & 255; }
        int u16() throws PackageException { byte[] v = take(2); return (v[0] & 255) | ((v[1] & 255) << 8); }
        long u32() throws PackageException { byte[] v = take(4); return FerriteProtocol.u32(v, 0); }

        String text(String what, int max, boolean identifier) throws PackageException {
            int n = u8();
            if (n == 0 || n > max) throw badField(what);
            byte[] s = take(n);
            for (byte c : s) if (!(identifier ? isIdChar(c) : isNameChar(c))) throw badField(what);
            return new String(s, StandardCharsets.US_ASCII);
        }
    }

    private static boolean isIdChar(byte c) {
        return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_';
    }

    private static boolean isNameChar(byte c) { return c >= 0x20 && c < 0x7F; }

    private static final class Parsed {
        Manifest manifest;
        byte[] payload, signed, signature;
    }

    private static Parsed parse(byte[] pkg) throws PackageException {
        if (pkg.length > MAX_PACKAGE) throw err("TooLarge");
        Reader r = new Reader(pkg);
        if (!Arrays.equals(r.take(4), MAGIC)) throw err("BadMagic");
        int fmt = r.u8();
        if (fmt != FORMAT) throw err("BadFormat", "(" + fmt + ")");
        if (r.u8() != 0) throw badField("flags");
        Manifest m = new Manifest();
        m.appId = r.text("app_id", 48, true);
        m.vendor = r.text("vendor", 32, false);
        m.version = new int[] {r.u16(), r.u16(), r.u16()};
        m.versionCode = r.u32();
        m.rollbackFloor = r.u32();
        if (m.rollbackFloor > m.versionCode) throw badField("rollback_floor");
        m.model = r.text("model", 32, false);
        m.hwRevMask = r.u16();
        if (m.hwRevMask == 0) throw badField("hw_rev_mask");
        m.abi = r.u16();
        m.minApi = r.u16();
        m.permissions = r.u32();
        if ((m.permissions & ~PERM_ALL) != 0) throw badField("permissions");
        m.stateBytes = r.u32();
        int count = r.u8();
        if (count > MAX_RESOURCES) throw badField("resources");
        long total = 0;
        for (int i = 0; i < count; i++) {
            long kind = r.u8();
            long size = r.u32();
            total += size;
            m.resources.add(new long[] {kind, size});
        }
        m.payloadLen = r.u32();
        if (total > m.payloadLen) throw err("SizeMismatch");
        m.payloadSha256 = r.take(HASH_LEN);
        m.keyId = r.take(KEY_ID_LEN);
        int headerLen = r.pos;
        Parsed p = new Parsed();
        p.payload = r.take(m.payloadLen);
        p.signature = r.take(SIG_LEN);
        if (r.remaining() != 0) throw err("TrailingBytes");
        p.manifest = m;
        p.signed = Arrays.copyOfRange(pkg, 0, headerLen + p.payload.length);
        return p;
    }

    /**
     * Checks a package for this radio. Order: layout, signer, signature, payload hash, fit to the radio
     * (model, revision, ABI/API, permissions, limits) and finally anti-downgrade.
     */
    static Verified validate(byte[] pkg, Target target) throws PackageException {
        Parsed p = parse(pkg);
        Manifest m = p.manifest;
        TrustedKey signer = null;
        for (TrustedKey k : target.trusted) if (Arrays.equals(k.keyId, m.keyId)) { signer = k; break; }
        if (signer == null || !Ed25519.isValidPublicKey(signer.publicKey)) throw err("UnknownKey");
        if (!org.bricohams.radio.Ed25519.INSTANCE.verify(signer.publicKey, p.signed, p.signature)) throw err("BadSignature");
        if (!MessageDigest.isEqual(sha256(p.payload), m.payloadSha256)) throw err("HashMismatch");
        if (!m.model.equals(target.model)) throw err("WrongModel");
        if (target.hwRev < 0 || target.hwRev >= 16 || (m.hwRevMask & (1 << target.hwRev)) == 0) throw err("WrongRevision");
        if (m.abi != target.abi) throw err("AbiMismatch", " { package: " + m.abi + ", radio: " + target.abi + " }");
        if (m.minApi > target.api) throw err("ApiTooNew", " { needs: " + m.minApi + ", radio: " + target.api + " }");
        long missing = m.permissions & ~target.granted;
        if (missing != 0) throw err("PermissionNotGranted", "(" + missing + ")");
        if (m.stateBytes > target.maxState) throw err("TooMuchState", " { needs: " + m.stateBytes + ", limit: " + target.maxState + " }");
        if (m.payloadLen > target.maxPayload) throw err("PayloadTooBig", " { size: " + m.payloadLen + ", limit: " + target.maxPayload + " }");
        if (m.versionCode < target.floor) throw err("BelowFloor", " { floor: " + target.floor + ", package: " + m.versionCode + " }");
        if (target.installed != null && m.versionCode < target.installed)
            throw err("Downgrade", " { installed: " + target.installed + ", package: " + m.versionCode + " }");
        return new Verified(m, p.payload);
    }
}
