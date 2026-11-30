"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const H = require("../ferrite-hash.js");
const F = require("../ferrite-fpkg.js");

const vectors = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "ferrite-package-vectors.json"), "utf8"));
const trusted = [F.trustedKey(vectors.trustedPub)];
const hex = H.fromHex;

function verdict(pkg, t) {
  try {
    const v = F.validate(pkg, { ...t, trusted });
    const m = v.manifest;
    return `Ok app=${m.appId} code=${m.versionCode} payload=${H.toHex(v.payload)}`;
  } catch (e) {
    if (!(e instanceof F.PackageError)) throw e;
    return e.message;
  }
}
const target = c => ({ model: c.model, hwRev: c.hwRev, abi: c.abi, api: c.api, granted: c.granted, maxState: c.maxState,
  maxPayload: c.maxPayload, installed: c.installed, floor: c.floor });

test("hash primitives match node:crypto", () => {
  for (const n of [0, 1, 55, 56, 63, 64, 111, 112, 127, 128, 129, 1000]) {
    const data = crypto.randomBytes(n);
    assert.equal(H.toHex(H.sha256(data)), crypto.createHash("sha256").update(data).digest("hex"), "sha256 " + n);
    assert.equal(H.toHex(H.sha512(data)), crypto.createHash("sha512").update(data).digest("hex"), "sha512 " + n);
    const key = crypto.randomBytes(n % 100);
    assert.equal(H.toHex(H.hmacSha256(key, data)), crypto.createHmac("sha256", key).update(data).digest("hex"), "hmac " + n);
  }
});

test("trusted key id matches the vector file", () => {
  assert.equal(H.toHex(trusted[0].keyId), vectors.trustedKeyId);
});

test("every shared vector case gets the reference verdict", () => {
  assert.equal(vectors.cases.length, 30);
  for (const c of vectors.cases) assert.equal(verdict(hex(c.pkg), target(c.target)), c.expect, c.name);
});

test("every truncation, bit flip and oversize package is rejected like the reference", () => {
  const good = hex(vectors.goodPkg);
  const t = target(vectors.cases[0].target);
  assert.equal(vectors.truncExpect.length, good.length);
  for (let i = 0; i < good.length; i++) assert.equal(verdict(good.subarray(0, i), t), vectors.truncExpect[i], "trunc " + i);
  assert.equal(vectors.flipExpect.length, good.length);
  for (let i = 0; i < good.length; i++) {
    const m = Uint8Array.from(good); m[i] ^= 0x40;
    assert.equal(verdict(m, t), vectors.flipExpect[i], "flip " + i);
  }
  assert.equal(verdict(new Uint8Array(256 * 1024 + 1), t), vectors.oversizeExpect);
});

test("Ed25519 verification follows RFC 8032 and rejects malleable or weak inputs", () => {
  const pub1 = hex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  const sig1 = hex("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
  assert.equal(F.verifyStrict(pub1, new Uint8Array(0), sig1), true);
  const pub2 = hex("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c");
  const sig2 = hex("92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00");
  assert.equal(F.verifyStrict(pub2, hex("72"), sig2), true);
  assert.equal(F.verifyStrict(pub2, hex("73"), sig2), false);
  // S + L is the same point equation but non-canonical: strict mode must refuse it.
  const L = (1n << 252n) + 27742317777372353535851937790883648493n;
  let s = 0n; for (let i = 31; i >= 0; i--) s = (s << 8n) | BigInt(sig2[32 + i]);
  s += L;
  const malleable = Uint8Array.from(sig2);
  for (let i = 0; i < 32; i++) { malleable[32 + i] = Number(s & 255n); s >>= 8n; }
  assert.equal(F.verifyStrict(pub2, hex("72"), malleable), false);
  // Identity point as public key (small order) is refused.
  const identity = new Uint8Array(32); identity[0] = 1;
  assert.equal(F.verifyStrict(identity, hex("72"), sig2), false);
  assert.equal(F.isValidPublicKey(identity), true);
});

test("differential check against node:crypto Ed25519 with keys made at test time", () => {
  for (let i = 0; i < 4; i++) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
    const raw = Uint8Array.from(publicKey.export({ format: "der", type: "spki" }).subarray(-32));
    const msg = crypto.randomBytes(10 + i * 37);
    const sig = Uint8Array.from(crypto.sign(null, msg, privateKey));
    assert.equal(F.verifyStrict(raw, msg, sig), true);
    sig[5] ^= 1;
    assert.equal(F.verifyStrict(raw, msg, sig), false);
  }
});

const identity = { model: "Radtel RT-950 Pro", hwRev: 1, sdkAbi: 1, apiLevel: 3, granted: 5, maxState: 64, maxPayload: 65536 };

test("installer fails closed when the radio identity is incomplete", async () => {
  let written = 0;
  const writer = { write: async () => { written++; } };
  const good = hex(vectors.goodPkg);
  for (const patch of [{ model: "" }, { hwRev: -1 }, { sdkAbi: 0 }, { apiLevel: 0 }, { maxPayload: undefined }]) {
    const inst = new F.PackageInstaller({ ...identity, ...patch }, trusted);
    await assert.rejects(inst.install(good, writer), /IdentityUnknown/);
  }
  assert.equal(written, 0);
});

test("installer writes only validated packages and records state after confirmation", async () => {
  const good = hex(vectors.goodPkg);
  const inst = new F.PackageInstaller(identity, trusted);
  await assert.rejects(inst.install(good, null), /WriterUnavailable/);
  assert.equal(inst.state.installed("bricohams.sysinfo"), null);
  const failing = { write: async () => { throw new Error("link lost"); } };
  await assert.rejects(inst.install(good, failing), /link lost/);
  assert.equal(inst.state.installed("bricohams.sysinfo"), null);
  const calls = [];
  const m = await inst.install(good, { write: async (man, payload) => calls.push([man.appId, payload.length]) });
  assert.equal(m.versionCode, 20);
  assert.deepEqual(calls, [["bricohams.sysinfo", 16]]);
  assert.equal(inst.state.installed("bricohams.sysinfo"), 20);
  const flipped = Uint8Array.from(good); flipped[good.length - 1] ^= 1;
  await assert.rejects(inst.install(flipped, { write: async () => calls.push("bad") }), /BadSignature/);
  assert.equal(calls.length, 1);
  assert.deepEqual(new F.InstallState(JSON.parse(JSON.stringify(inst.state))).apps.get("bricohams.sysinfo"), { installed: 20, floor: 0 });
  assert.throws(() => new F.InstallState({ schema: 2, apps: {} }));
});

test("installer enforces downgrade protection from recorded state", async () => {
  const up = vectors.cases.find(c => c.name === "downgrade");
  const inst = new F.PackageInstaller(identity, trusted);
  inst.state.record("bricohams.sysinfo", up.target.installed, 0);
  await assert.rejects(inst.install(hex(up.pkg), { write: async () => {} }), /Downgrade/);
});

test("catalog parsing rejects malformed entries and checks downloaded bytes", () => {
  const good = hex(vectors.goodPkg);
  const manifest = F.parse(good).manifest;
  const entry = { appId: manifest.appId, name: "Sysinfo", version: "0.1.0", versionCode: manifest.versionCode, model: manifest.model,
    size: good.length, sha256: H.toHex(H.sha256(good)), file: "sysinfo.fpkg", description: "System information" };
  const cat = F.parseCatalog(JSON.stringify({ schema: 1, apps: [entry] }));
  const inst = new F.PackageInstaller(identity, trusted);
  assert.equal(F.checkCatalogPackage(cat.apps[0], good, inst).manifest.appId, "bricohams.sysinfo");
  const tampered = Uint8Array.from(good); tampered[10] ^= 1;
  assert.throws(() => F.checkCatalogPackage(cat.apps[0], tampered, inst), /CatalogMismatch\(sha256\)/);
  assert.throws(() => F.checkCatalogPackage({ ...cat.apps[0], size: 5 }, good, inst), /CatalogMismatch\(size\)/);
  assert.throws(() => F.checkCatalogPackage({ ...cat.apps[0], versionCode: 99 }, good, inst), /CatalogMismatch\(manifest\)/);
  for (const bad of [{ file: "../x.fpkg" }, { file: "a.exe" }, { appId: "BAD ID" }, { sha256: "xyz" }, { size: 0 }, { name: "<b>" }, { version: "1.2" }]) {
    assert.throws(() => F.parseCatalog(JSON.stringify({ schema: 1, apps: [{ ...entry, ...bad }] })), /CatalogMalformed/);
  }
  assert.throws(() => F.parseCatalog(JSON.stringify({ schema: 1, apps: [entry, entry] })), /duplicate/);
  assert.throws(() => F.parseCatalog("{"), /CatalogMalformed/);
  assert.throws(() => F.parseCatalog(JSON.stringify({ schema: 2, apps: [] })), /CatalogMalformed/);
});
