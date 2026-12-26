"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createVault, KEY_FILE } = require("../remote-secrets.cjs");
const { createFederation, FEDERATION_FILE } = require("../remote-federation.cjs");

const folder = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-secrets-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
// DPAPI replaced by a reversible change, so that the file rules can be checked on every system.
function fakeWindows(dir) {
  const env = { fail: false, calls: 0 };
  const reply = input => {
    env.calls += 1;
    return env.fail ? { status: 1, stdout: "" } : { status: 0, stdout: Buffer.from(Buffer.from(input, "base64").map(byte => byte ^ 0x5a)).toString("base64") };
  };
  env.vault = () => createVault({ dir, platform: "win32", spawn: async (command, args, { input }) => reply(input), spawnSync: (command, args, { input }) => reply(input) });
  return env;
}

test("a sealed secret opens only for its purpose and only untouched", t => {
  const vault = createVault({ dir: folder(t), platform: "linux" });
  const sealed = vault.seal("one", "the secret");
  assert.equal(vault.unseal("one", sealed), "the secret");
  assert.equal(vault.unseal("two", sealed), null);
  const parts = sealed.split(".");
  parts[3] = Buffer.from("other text").toString("base64url");
  assert.equal(vault.unseal("one", parts.join(".")), null);
  parts[2] = parts[2].slice(0, 6);
  assert.equal(vault.unseal("one", parts.join(".")), null);
  assert.equal(vault.unseal("one", undefined), null);
});

test("on Windows the key file never holds the key, and an older plain key is protected without losing what it sealed", async t => {
  const dir = folder(t);
  const file = path.join(dir, KEY_FILE);
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key);
  const before = createVault({ dir, platform: "linux" }).seal("relay-secret", "relay");
  const env = fakeWindows(dir);
  assert.equal(env.vault().unseal("relay-secret", before), "relay");
  const stored = fs.readFileSync(file);
  assert.match(stored.toString(), /^dpapi:/);
  assert.ok(!stored.includes(key) && !stored.toString().includes(key.toString("base64")));
  // Later uses, by any vault of the process, need no more PowerShell.
  const calls = env.calls;
  await env.vault().ready();
  assert.equal(env.vault().unseal("relay-secret", env.vault().seal("relay-secret", "again")), "again");
  assert.equal(env.calls, calls);
});

test("nothing is saved when Windows cannot protect or open the key, and the key file is kept", async t => {
  const dir = folder(t);
  const file = path.join(dir, KEY_FILE);
  const env = fakeWindows(dir);
  env.fail = true;
  await assert.rejects(env.vault().ready(), { code: "SECRETS_UNAVAILABLE" });
  assert.throws(() => env.vault().seal("a", "b"), { code: "SECRETS_UNAVAILABLE" });
  assert.ok(!fs.existsSync(file));
  // An older plain key still opens what it sealed, but seals nothing new.
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key);
  const old = createVault({ dir, platform: "linux" }).seal("a", "old");
  assert.equal(env.vault().unseal("a", old), "old");
  assert.throws(() => env.vault().seal("a", "b"), { code: "SECRETS_UNAVAILABLE" });
  assert.deepEqual(fs.readFileSync(file), key);
  // The key of another Windows account.
  const foreign = Buffer.from("dpapi:AAAA");
  fs.writeFileSync(file, foreign);
  assert.equal(env.vault().unseal("a", old), null);
  await assert.rejects(env.vault().ready(), { code: "SECRETS_UNAVAILABLE" });
  assert.deepEqual(fs.readFileSync(file), foreign);
});

test("two first uses at once end with one key, and a deleted key file is not used from memory", async t => {
  const dir = folder(t);
  const env = fakeWindows(dir);
  await Promise.all([env.vault().ready(), env.vault().ready()]);
  const sealed = env.vault().seal("a", "b");
  assert.equal(env.vault().unseal("a", sealed), "b");
  fs.rmSync(path.join(dir, KEY_FILE));
  assert.equal(env.vault().unseal("a", sealed), null);
});

test("the Google secret is sealed on disk and survives a restart; without its key the provider is kept, but off", async t => {
  const dir = folder(t);
  const open = () => createFederation({ configDir: dir, port: 1, env: {} });
  await open().save({ provider: "google", clientId: "client", secret: "google-test-value" });
  const file = path.join(dir, FEDERATION_FILE);
  assert.ok(!fs.readFileSync(file, "utf8").includes("google-test-value"));
  assert.equal(open().settings().google.secret, "google-test-value");
  await open().save({ provider: "google", clientId: "client", secret: "" });
  assert.equal(open().settings().google.secret, "google-test-value");

  fs.rmSync(path.join(dir, KEY_FILE));
  assert.equal(open().settings().google, undefined);
  assert.equal(open().view().google.locked, true);
  await open().save({ provider: "microsoft", clientId: "10000000-0000-0000-0000-000000000000" });
  assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).google.sealed);
  await assert.rejects(open().save({ provider: "google", clientId: "client", secret: "" }), { code: "GOOGLE_INVALID" });
  await open().save({ provider: "google", clientId: "client", secret: "google-test-value" });
  assert.equal(open().view().google.locked, false);
});

test("real DPAPI: a new process opens what this one sealed", { skip: process.platform !== "win32" }, async t => {
  const dir = folder(t);
  const vault = createVault({ dir });
  await vault.ready();
  const sealed = vault.seal("a", "real");
  const code = "const { createVault } = require(process.argv[1]); process.stdout.write(String(createVault({ dir: process.argv[2] }).unseal('a', process.argv[3])))";
  const { stdout } = require("node:child_process").spawnSync(process.execPath, ["-e", code, require.resolve("../remote-secrets.cjs"), dir, sealed], { encoding: "utf8" });
  assert.equal(stdout, "real");
});
