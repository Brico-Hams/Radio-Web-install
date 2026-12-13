"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const S = require("../remote-signup.js");
const f = require("./fixtures/remote-auth-v2.json");

const subtle = globalThis.crypto.subtle;
const text = bytes => Buffer.from(bytes).toString("utf8");
const link = `radicodex-remote://pair?v=2&host=192.168.1.5&port=8443#spki=${f.input.spki}&agent=${f.input.agentId}&invite=${f.input.inviteId}&code=${f.code}`; // secrets-scan: allow test-only fixture values

test("fixture messages are rebuilt byte for byte", () => {
  assert.equal(S.enrollMessage(f.input), f.enrollMessage);
  assert.equal(S.statusMessage(f.statusInput), f.statusMessage);
  assert.equal(S.sessionMessage(f.sessionInput), f.sessionMessage);
});

test("fixture proof, serverProof and number match", async () => {
  assert.deepEqual(await S.proofs(subtle, S.fromB64u(f.code), f.enrollMessage, f.serverNonce),
    { proof: f.proof, serverProof: f.serverProof });
  assert.equal(await S.compareNumber(subtle, f.enrollMessage, f.serverNonce), f.number);
  for (const entry of f.numbers) {
    assert.equal(await S.compareNumber(subtle, f.enrollMessage, entry.serverNonce), entry.number);
  }
  assert.ok(f.numbers.some(entry => entry.number.startsWith("0")));
  assert.deepEqual(Object.keys(await S.proofs(subtle, S.fromB64u(f.code), f.enrollMessage)), ["proof"]);
});

test("p1363 to DER verifies with node crypto", async () => {
  let highBit = false;
  for (let i = 0; i < 200; i++) {
    const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const msg = Buffer.from(`message ${i}`);
    const sig = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, msg));
    if (sig[0] & 0x80 || sig[32] & 0x80) highBit = true;
    const key = crypto.createPublicKey({ key: Buffer.from(await subtle.exportKey("spki", pair.publicKey)), type: "spki", format: "der" });
    assert.equal(crypto.verify("sha256", msg, { key, dsaEncoding: "der" }, Buffer.from(S.p1363ToDer(sig))), true);
  }
  assert.ok(highBit);
  // Random signatures rarely start with a zero byte, so check that shape explicitly.
  const forced = new Uint8Array(64).fill(0x11);
  forced.set([0, 0], 0);
  forced[32] = 0x90;
  const der = S.p1363ToDer(forced);
  assert.deepEqual([...der.subarray(0, 4)], [0x30, 30 + 2 + 33 + 2, 0x02, 30]);
  assert.deepEqual([...der.subarray(34, 37)], [0x02, 33, 0x00]);
  assert.equal(der[37], 0x90);
});

test("parseInvite trims and validates", () => {
  const ok = S.parseInvite("  " + link + "." + "\n");
  assert.equal(ok.agentId, f.input.agentId);
  assert.equal(ok.spki, f.input.spki);
  assert.equal(ok.inviteId, f.input.inviteId);
  assert.equal(ok.code.length, 16);
  assert.deepEqual(S.b64u(ok.code), f.code);
  for (const key of ["code", "invite", "agent", "spki"]) {
    const broken = link.replace(new RegExp(`&${key}=[^&]*|${key}=[^&]*&`), "");
    assert.notEqual(broken, link);
    assert.equal(S.parseInvite(broken), null, key);
  }
  assert.equal(S.parseInvite(`https://example.com/#code=${f.code}`), null);
});

test("sameBytes", () => {
  assert.equal(S.sameBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 3)), true);
  assert.equal(S.sameBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 4)), false);
  assert.equal(S.sameBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3)), false);
});

test("fromB64u refuses non-canonical input", () => {
  assert.equal(S.fromB64u("QQ=="), null);
  assert.equal(S.fromB64u("QR"), null); // unused bits not zero
  assert.equal(S.fromB64u("Q"), null);
  assert.equal(text(S.fromB64u("QQ")), "A");
});
