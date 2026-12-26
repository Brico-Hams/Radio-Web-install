"use strict";
// Desktop client keys (phase 1, task 7).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createKeyStore } = require("../remote-client-keys.cjs");

const A = "agt_0123456789abcdef";
const B = "agt_fedcba9876543210";
const unix = process.platform !== "win32";

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-keys-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "keys");
}

const verify = (publicKey, message, signature) => crypto.verify("sha256", Buffer.from(message),
  crypto.createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" }), Buffer.from(signature, "base64url"));

test("each agent gets its own key, and a signature checks with its public key", { skip: !unix }, async t => {
  const dir = temp(t);
  const keys = createKeyStore({ dir });
  const a = await keys.create(A);
  const b = await keys.create(B);
  assert.notEqual(a.publicKey, b.publicKey);
  await assert.rejects(() => keys.create(A), { code: "KEY_EXISTS" });
  // A new store reads the key from disk.
  const again = createKeyStore({ dir });
  assert.equal(await again.publicKey(A), a.publicKey);
  assert.ok(verify(a.publicKey, "hola", await again.sign(A, "hola")));
  assert.equal(verify(b.publicKey, "hola", await again.sign(A, "hola")), false);
  again.remove(A);
  await assert.rejects(() => createKeyStore({ dir }).sign(A, "x"), { code: "KEY_MISSING" });
  await assert.rejects(() => keys.create("../escape"), { code: "AGENT_INVALID" });
});

test("Linux and macOS: a 0600 file in a 0700 folder, and other modes are refused", { skip: !unix }, async t => {
  const dir = temp(t);
  await createKeyStore({ dir }).create(A);
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(dir, `${A}.pem`)).mode & 0o777, 0o600);
  fs.chmodSync(path.join(dir, `${A}.pem`), 0o644);
  await assert.rejects(() => createKeyStore({ dir }).sign(A, "x"), { code: "KEY_PERMISSIONS" });
  fs.chmodSync(path.join(dir, `${A}.pem`), 0o600);
  fs.chmodSync(dir, 0o755);
  await assert.rejects(() => createKeyStore({ dir }).sign(A, "x"), { code: "KEY_PERMISSIONS" });
  await assert.rejects(() => createKeyStore({ dir }).create(B), { code: "KEY_PERMISSIONS" });
  assert.equal(fs.existsSync(path.join(dir, `${B}.pem`)), false);
});

test("Windows: the key goes to DPAPI on standard input, never in the arguments", async t => {
  const dir = temp(t);
  const calls = [];
  // A stand-in for powershell.exe that "protects" by reversing the bytes.
  const spawn = (command, args, options) => {
    calls.push({ command, args, input: options.input });
    const bytes = Buffer.from(options.input, "base64").reverse();
    return { status: 0, stdout: bytes.toString("base64") };
  };
  const keys = createKeyStore({ dir, platform: "win32", spawn });
  const { publicKey } = await keys.create(A);
  assert.equal(calls[0].command, "powershell.exe");
  assert.match(calls[0].args.join(" "), /ProtectedData\]::Protect\(.*CurrentUser/);
  const stored = fs.readFileSync(path.join(dir, `${A}.dpapi`), "utf8");
  for (const call of calls) assert.ok(!call.args.join(" ").includes(call.input), "the key is never an argument");
  assert.ok(!stored.includes("PRIVATE KEY"));
  const again = createKeyStore({ dir, platform: "win32", spawn });
  assert.ok(verify(publicKey, "hola", await again.sign(A, "hola")));
  assert.match(calls.at(-1).args.join(" "), /Unprotect/);
});

test("Windows: if DPAPI fails the key is not saved, not even without encryption", async t => {
  const dir = temp(t);
  for (const reply of [{ status: 1, stdout: "" }, { error: new Error("no powershell") }, { status: 0, stdout: "not base64!" }]) {
    const keys = createKeyStore({ dir, platform: "win32", spawn: () => reply });
    await assert.rejects(() => keys.create(A), { code: "DPAPI_FAILED" });
    assert.deepEqual(fs.readdirSync(dir), []);
  }
});

test("Windows: a real DPAPI round trip with a temporary key", { skip: process.platform !== "win32" }, async t => {
  const dir = temp(t);
  const { publicKey } = await createKeyStore({ dir }).create(A);
  assert.ok(!fs.readFileSync(path.join(dir, `${A}.dpapi`), "utf8").includes("PRIVATE"));
  assert.ok(verify(publicKey, "hola", await createKeyStore({ dir }).sign(A, "hola")));
});

test("a key removed while Windows is unprotecting it does not come back", async t => {
  const dir = temp(t);
  const reply = input => ({ status: 0, stdout: Buffer.from(input, "base64").reverse().toString("base64") });
  await createKeyStore({ dir, platform: "win32", spawn: (command, args, { input }) => reply(input) }).create(A);
  let finish;
  const slow = createKeyStore({ dir, platform: "win32", spawn: (command, args, { input }) => new Promise(resolve => { finish = () => resolve(reply(input)); }) });
  const signing = slow.sign(A, "x");
  slow.remove(A);
  finish();
  await assert.rejects(signing, { code: "KEY_MISSING" });
  assert.equal(slow.has(A), false);
});
