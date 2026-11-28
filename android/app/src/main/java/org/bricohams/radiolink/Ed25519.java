package org.bricohams.radiolink;

import java.math.BigInteger;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;

/**
 * Ed25519 signature verification (RFC 8032) written for this client so it does not depend on the platform
 * provider (Android only offers Ed25519 from API 33; this app supports API 26+). Verification only: it handles
 * public data, so it is not constant time and has no signing code.
 *
 * <p>It is strict like {@code ed25519-dalek}'s {@code verify_strict}: the scalar S must be canonical, public key
 * and R must be canonical point encodings, and a public key or R of small order is refused.
 */
public final class Ed25519 {
    private static final BigInteger P = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19));
    private static final BigInteger L = BigInteger.ONE.shiftLeft(252).add(new BigInteger("27742317777372353535851937790883648493"));
    private static final BigInteger D = BigInteger.valueOf(-121665).multiply(BigInteger.valueOf(121666).modInverse(P)).mod(P);
    private static final BigInteger D2 = D.shiftLeft(1).mod(P);
    private static final BigInteger SQRT_M1 = BigInteger.valueOf(2).modPow(P.subtract(BigInteger.ONE).shiftRight(2), P);
    private static final BigInteger[] BASE = basePoint();

    private Ed25519() {}

    /** Returns true only for a valid, strictly canonical signature. {@code publicKey} must already be a valid point. */
    public static boolean verifyStrict(byte[] publicKey, byte[] message, byte[] signature) {
        if (!canonicalInputs(publicKey, signature)) return false;
        BigInteger s = leToBig(Arrays.copyOfRange(signature, 32, 64));
        BigInteger[] a = decode(publicKey);
        BigInteger[] r = decode(Arrays.copyOfRange(signature, 0, 32));
        BigInteger k = leToBig(sha512(Arrays.copyOfRange(signature, 0, 32), publicKey, message)).mod(L);
        BigInteger[] left = mul(s, BASE);
        BigInteger[] right = add(r, mul(k, a));
        return Arrays.equals(encode(left), encode(right));
    }

    /**
     * Strict structural checks shared by the platform and the fallback verifier: lengths, canonical S (below the group
     * order), canonical point encodings and no small-order public key or R.
     */
    public static boolean canonicalInputs(byte[] publicKey, byte[] signature) {
        if (publicKey.length != 32 || signature.length != 64) return false;
        BigInteger s = leToBig(Arrays.copyOfRange(signature, 32, 64));
        if (s.compareTo(L) >= 0) return false;
        BigInteger[] a = decode(publicKey);
        BigInteger[] r = decode(Arrays.copyOfRange(signature, 0, 32));
        return a != null && r != null && !isSmallOrder(a) && !isSmallOrder(r);
    }

    /** True when the 32 bytes are a canonical encoding of a curve point (what dalek's key parsing accepts). */
    public static boolean isValidPublicKey(byte[] publicKey) {
        return publicKey.length == 32 && decode(publicKey) != null;
    }

    private static byte[] sha512(byte[]... parts) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-512");
            for (byte[] p : parts) md.update(p);
            return md.digest();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static BigInteger leToBig(byte[] le) {
        byte[] be = new byte[le.length];
        for (int i = 0; i < le.length; i++) be[i] = le[le.length - 1 - i];
        return new BigInteger(1, be);
    }

    private static byte[] bigToLe(BigInteger v, int len) {
        byte[] be = v.toByteArray();
        byte[] le = new byte[len];
        for (int i = 0; i < be.length && i < len + 1; i++) {
            int dst = be.length - 1 - i;
            if (dst >= 0 && i < len) le[i] = be[dst];
        }
        return le;
    }

    // Extended homogeneous coordinates {X, Y, Z, T} with x = X/Z, y = Y/Z, xy = T/Z.
    private static BigInteger[] basePoint() {
        BigInteger y = BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)).mod(P);
        BigInteger[] pt = recoverX(y, false);
        if (pt == null) throw new IllegalStateException("bad base point");
        return pt;
    }

    private static BigInteger[] recoverX(BigInteger y, boolean xOdd) {
        BigInteger y2 = y.multiply(y).mod(P);
        BigInteger x2 = y2.subtract(BigInteger.ONE).multiply(D.multiply(y2).add(BigInteger.ONE).modInverse(P)).mod(P);
        BigInteger x = x2.modPow(P.add(BigInteger.valueOf(3)).shiftRight(3), P);
        if (!x.multiply(x).subtract(x2).mod(P).equals(BigInteger.ZERO)) x = x.multiply(SQRT_M1).mod(P);
        if (!x.multiply(x).subtract(x2).mod(P).equals(BigInteger.ZERO)) return null;
        if (x.signum() == 0 && xOdd) return null;
        if (x.testBit(0) != xOdd) x = P.subtract(x).mod(P);
        return new BigInteger[] {x, y, BigInteger.ONE, x.multiply(y).mod(P)};
    }

    private static BigInteger[] decode(byte[] enc) {
        boolean xOdd = (enc[31] & 0x80) != 0;
        byte[] yb = enc.clone();
        yb[31] &= 0x7f;
        BigInteger y = leToBig(yb);
        if (y.compareTo(P) >= 0) return null;
        return recoverX(y, xOdd);
    }

    private static byte[] encode(BigInteger[] pt) {
        BigInteger zi = pt[2].modInverse(P);
        BigInteger x = pt[0].multiply(zi).mod(P);
        BigInteger y = pt[1].multiply(zi).mod(P);
        byte[] out = bigToLe(y, 32);
        if (x.testBit(0)) out[31] |= (byte) 0x80;
        return out;
    }

    private static BigInteger[] add(BigInteger[] p, BigInteger[] q) {
        BigInteger a = p[1].subtract(p[0]).multiply(q[1].subtract(q[0])).mod(P);
        BigInteger b = p[1].add(p[0]).multiply(q[1].add(q[0])).mod(P);
        BigInteger c = p[3].multiply(D2).multiply(q[3]).mod(P);
        BigInteger d = p[2].shiftLeft(1).multiply(q[2]).mod(P);
        BigInteger e = b.subtract(a), f = d.subtract(c), g = d.add(c), h = b.add(a);
        return new BigInteger[] {e.multiply(f).mod(P), g.multiply(h).mod(P), f.multiply(g).mod(P), e.multiply(h).mod(P)};
    }

    private static BigInteger[] mul(BigInteger s, BigInteger[] p) {
        BigInteger[] q = {BigInteger.ZERO, BigInteger.ONE, BigInteger.ONE, BigInteger.ZERO};
        for (int i = s.bitLength() - 1; i >= 0; i--) {
            q = add(q, q);
            if (s.testBit(i)) q = add(q, p);
        }
        return q;
    }

    private static boolean isSmallOrder(BigInteger[] p) {
        BigInteger[] e = mul(BigInteger.valueOf(8), p);
        return e[0].mod(P).signum() == 0 && e[1].subtract(e[2]).mod(P).signum() == 0;
    }
}
