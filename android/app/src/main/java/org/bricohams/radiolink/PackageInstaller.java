package org.bricohams.radiolink;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Install gate for Ferrite app packages. Every check of the shared validator runs against the connected radio's
 * identity BEFORE the transport is touched: an incompatible radio, ABI/API, firmware layout or an unverified
 * identity never reaches a write. The transport itself ({@link PackageWriter}) has no implementation yet because
 * the firmware has no package loader (see docs/FERRITE_CONTRACT.md); this class is the client side of that contract.
 */
final class PackageInstaller {
    /** Identity facts the radio must report. Today the Link protocol does not carry them (contract gap G1). */
    static final class RadioIdentity {
        final String model;
        final int hwRev, sdkAbi, apiLevel, linkProtocol;
        final long granted, maxState, maxPayload;
        final String firmwareVersion;

        RadioIdentity(String model, int hwRev, int sdkAbi, int apiLevel, long granted, long maxState, long maxPayload,
                      int linkProtocol, String firmwareVersion) {
            this.model = model; this.hwRev = hwRev; this.sdkAbi = sdkAbi; this.apiLevel = apiLevel;
            this.granted = granted; this.maxState = maxState; this.maxPayload = maxPayload;
            this.linkProtocol = linkProtocol; this.firmwareVersion = firmwareVersion;
        }
    }

    /** Persisted per-app state the installer owns: installed version code and highest rollback floor. */
    static final class InstallState {
        private final Map<String, long[]> apps = new HashMap<>();

        Long installed(String appId) { long[] v = apps.get(appId); return v == null ? null : v[0]; }
        long floor(String appId) { long[] v = apps.get(appId); return v == null ? 0 : v[1]; }
        Map<String, long[]> entries() { return new java.util.TreeMap<>(apps); }

        void record(String appId, long versionCode, long rollbackFloor) {
            long[] v = apps.get(appId);
            apps.put(appId, new long[] {versionCode, Math.max(rollbackFloor, v == null ? 0 : v[1])});
        }
    }

    interface PackageWriter {
        /** Writes the verified payload; must throw if the radio did not confirm the stored image after reading it back. */
        void write(FerritePackage.Manifest manifest, byte[] payload) throws IOException;
    }

    private final RadioIdentity identity;
    private final List<FerritePackage.TrustedKey> trusted;
    private final InstallState state;

    PackageInstaller(RadioIdentity identity, List<FerritePackage.TrustedKey> trusted, InstallState state) {
        this.identity = identity;
        this.trusted = new ArrayList<>(trusted);
        this.state = state;
    }

    /** Validates only. Throws {@link FerritePackage.PackageException} naming the reason (same names as the Rust crate). */
    FerritePackage.Verified preflight(byte[] pkg) throws FerritePackage.PackageException {
        if (identity == null || identity.model == null || identity.model.isEmpty() || identity.sdkAbi <= 0 || identity.apiLevel <= 0
                || identity.hwRev < 0)
            throw new FerritePackage.PackageException("IdentityUnknown", "IdentityUnknown");
        FerritePackage.Verified peek = FerritePackage.validate(pkg, target(null, 0));
        // Second pass with the installed state of this app id, which is only known once the manifest is parsed.
        return FerritePackage.validate(pkg, target(state.installed(peek.manifest.appId), state.floor(peek.manifest.appId)));
    }

    private FerritePackage.Target target(Long installed, long floor) {
        return new FerritePackage.Target(identity.model, identity.hwRev, identity.sdkAbi, identity.apiLevel, identity.granted,
                identity.maxState, identity.maxPayload, trusted, installed, floor);
    }

    /** Preflight, then write. State is recorded only after the writer confirms; a rejected package never calls it. */
    FerritePackage.Manifest install(byte[] pkg, PackageWriter writer) throws FerritePackage.PackageException, IOException {
        FerritePackage.Verified v = preflight(pkg);
        writer.write(v.manifest, v.payload);
        state.record(v.manifest.appId, v.manifest.versionCode, v.manifest.rollbackFloor);
        return v.manifest;
    }
}
