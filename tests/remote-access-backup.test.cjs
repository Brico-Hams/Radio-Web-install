"use strict";
// Phase 1 task 6: encrypted backups, activation of v2, restore and the way back to the old mode.
// scrypt uses the real parameters (N=2^17), so each backup takes a fraction of a second.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const backup = require("../remote-access-backup.cjs");
const { createAccessStore } = require("../remote-access.cjs");
const { createRemoteAgent } = require("../remote-agent.cjs");
const { loopback, LAN_NAME } = require("./helpers/remote-v2.cjs");

const PASSWORD = "correct horse battery";
const LEGACY_TOKEN = "a".repeat(48);
const RELAY_SECRET = "relay-secret-value-0123456789";
const options = { password: PASSWORD, agentName: "Estacion EA5", callsign: "ea5tst", stationName: "Casa", timeZone: "Europe/Madrid", lanInterface: LAN_NAME, radioId: "main" };

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-backup-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function legacyInstall(t) {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({
    token: LEGACY_TOKEN, callsign: "EA5TST", txEnabled: true, radioId: "main", rigctldPort: 4532,
    relay: { url: "https://relay.example", station: "casa", secret: RELAY_SECRET }
  }));
  fs.writeFileSync(path.join(dir, "remote-guests.json"), JSON.stringify({ guests: [{ token: "guest-secret-token" }] }));
  fs.writeFileSync(path.join(dir, "remote-station.json"), JSON.stringify({ radioId: "main", relay: { url: "https://relay.example", station: "casa", secret: RELAY_SECRET } }));
  return dir;
}

const readConfig = dir => JSON.parse(fs.readFileSync(path.join(dir, "remote-agent.json"), "utf8"));
const save = (t, buffer) => { const file = path.join(temp(t), `copy${backup.EXTENSION}`); fs.writeFileSync(file, buffer); return file; };
function snapshotDir(dir) {
  const out = {};
  for (const name of fs.readdirSync(dir).sort()) out[name] = fs.readFileSync(path.join(dir, name)).toString("base64");
  return out;
}
function activated(t) {
  const dir = legacyInstall(t);
  const { backupFile } = backup.activate({ ...options, dir });
  return { dir, backupFile };
}
function addClient(store) {
  const operator = store.addOperator({ callsign: "EA5OPR" }).id;
  const { publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return store.addClient({ operatorId: operator, label: "Movil", publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url") });
}
function startsV2(t, dir) {
  const agent = createRemoteAgent({ configDir: dir, interfaces: () => loopback(), socketFactory: () => assert.fail("no radio") });
  t.after(() => agent.close());
  return agent;
}

test("activation turns TX off and cuts the old access", t => {
  const { dir, backupFile } = activated(t);
  const config = readConfig(dir);
  assert.equal(config.txEnabled, false);
  assert.equal(config.accessMode, "v2");
  assert.equal(config.token, undefined, "the old owner key is gone");
  assert.equal(config.relay, undefined);
  assert.equal(createAccessStore({ dir }).data().clients.length, 0);
  assert.ok(!fs.existsSync(path.join(dir, "remote-guests.json")), "old guests are moved aside");
  assert.ok(backupFile.endsWith(backup.EXTENSION) && fs.existsSync(backupFile));
  assert.ok(startsV2(t, dir).spki);
});

test("a stopped activation never falls back to the old mode", t => {
  for (const step of backup.ACTIVATION_STEPS) {
    const dir = legacyInstall(t);
    assert.throws(() => backup.activate({ ...options, dir, failAfter: step }), { code: "STOPPED" });
    if (step === "backup" || step === "identity") {
      const agent = createRemoteAgent({ configDir: dir });
      agent.close();
    }
    if (step === "config") assert.throws(() => createRemoteAgent({ configDir: dir, interfaces: () => loopback() }));
    if (step === "store") assert.equal(createAccessStore({ dir }).data().active, true);
  }
});

test("activation refuses a running agent, an existing v2 store and a weak password, and writes nothing", t => {
  const dir = legacyInstall(t);
  const before = snapshotDir(dir);
  assert.throws(() => backup.activate({ ...options, dir, password: "short" }), { code: "PASSWORD_WEAK" });
  fs.writeFileSync(path.join(dir, backup.LOCK_FILE), `${process.pid}\n`);
  assert.throws(() => backup.activate({ ...options, dir }), { code: "AGENT_RUNNING" });
  fs.rmSync(path.join(dir, backup.LOCK_FILE));
  assert.deepEqual(snapshotDir(dir), before);
  const { dir: v2 } = activated(t);
  assert.throws(() => backup.activate({ ...options, dir: v2 }), { code: "V2_FILES_EXIST" });
});

test("backups hold no PIN, private key, owner key, guest, relay secret or plain text", t => {
  const { dir } = activated(t);
  fs.writeFileSync(path.join(dir, "remote-admin.json"), JSON.stringify({ pin: "admin-pin-hash-value" }));
  const buffer = backup.createBackup({ dir, password: PASSWORD });
  const text = buffer.toString("latin1");
  for (const secret of [LEGACY_TOKEN, RELAY_SECRET, "guest-secret-token", "admin-pin-hash-value", "PRIVATE KEY", "EA5TST", "Casa", "agt_"]) {
    assert.ok(!text.includes(secret), `the file shows ${secret}`);
  }
  const content = backup.readBackup(buffer, PASSWORD);
  assert.equal(content.kind, "v2");
  assert.deepEqual(Object.keys(content.files).sort(), ["remote-access.json", "remote-agent.json", "remote-station.json"]);
  const inside = JSON.stringify(content.files);
  for (const secret of [LEGACY_TOKEN, RELAY_SECRET, "guest-secret-token", "admin-pin-hash-value", "PRIVATE KEY"]) assert.ok(!inside.includes(secret));
});

test("each backup has its own salt and IV, and the header is authenticated", t => {
  const { dir } = activated(t);
  const a = backup.createBackup({ dir, password: PASSWORD });
  const b = backup.createBackup({ dir, password: PASSWORD });
  const header = buffer => JSON.parse(buffer.subarray(17, buffer.indexOf(0x0a, 17)).toString());
  assert.notEqual(header(a).salt, header(b).salt);
  assert.notEqual(header(a).iv, header(b).iv);
  assert.deepEqual(header(a).kdf, { name: "scrypt", N: 131072, r: 8, p: 1 });
  const changed = Buffer.from(a.toString("latin1").replace('"kind":"v2"', '"kind":"legacy"'), "latin1");
  assert.throws(() => backup.readBackup(changed, PASSWORD), { code: "BACKUP_INVALID" });
  const greedy = Buffer.from(a.toString("latin1").replace('"N":131072', '"N":1048576'), "latin1");
  assert.throws(() => backup.readBackup(greedy, PASSWORD), { code: "BACKUP_INVALID" });
});

test("a changed backup or wrong password changes nothing", t => {
  const { dir } = activated(t);
  const buffer = backup.createBackup({ dir, password: PASSWORD });
  const before = snapshotDir(dir);
  const flipped = Buffer.from(buffer);
  flipped[flipped.length - 20] ^= 1;
  for (const bad of [flipped, buffer.subarray(0, buffer.length - 5), buffer.subarray(0, 30)]) {
    assert.throws(() => backup.restore({ dir, file: save(t, bad), password: PASSWORD }), { code: "BACKUP_INVALID" });
  }
  assert.throws(() => backup.restore({ dir, file: save(t, buffer), password: "another password" }), { code: "BACKUP_INVALID" });
  assert.deepEqual(snapshotDir(dir), before);
});

test("a restored old backup cannot bring back a revoked client", t => {
  const { dir } = activated(t);
  let store = createAccessStore({ dir });
  const a = addClient(store);
  const b = addClient(store);
  const old = backup.createBackup({ dir, password: PASSWORD });
  store.revokeClient(a.id);
  backup.restore({ dir, file: save(t, old), password: PASSWORD });
  store = createAccessStore({ dir });
  const clients = store.data().clients;
  assert.ok(clients.every(client => client.status !== "active"));
  assert.equal(clients.find(client => client.id === a.id).status, "revoked");
  assert.equal(clients.find(client => client.id === b.id).status, "suspended");
  assert.throws(() => store.confirmClient(a.id), { code: "CLIENT_REVOKED" });
  store.confirmClient(b.id);
  assert.equal(readConfig(dir).txEnabled, false);
  assert.ok(!fs.existsSync(path.join(dir, backup.RESTORE_MARKER)));
});

test("a key revoked now stays revoked even if the backup knew it under another client", t => {
  const { dir } = activated(t);
  const store = createAccessStore({ dir });
  const a = addClient(store);
  const old = backup.createBackup({ dir, password: PASSWORD });
  store.revokeOperator(a.operatorId);
  backup.restore({ dir, file: save(t, old), password: PASSWORD });
  const data = createAccessStore({ dir }).data();
  assert.equal(data.operators.find(operator => operator.id === a.operatorId).status, "revoked");
  assert.equal(data.clients.find(client => client.id === a.id).status, "revoked");
});

// Review H1: a key or an operator revoked after the backup, and missing from it, must not be forgotten on restore.
test("a key or an operator revoked after the backup, and missing from it, stays revoked", t => {
  const { dir } = activated(t);
  const old = backup.createBackup({ dir, password: PASSWORD });
  const store = createAccessStore({ dir });
  const lost = addClient(store);
  store.revokeClient(lost.id);
  const gone = addClient(store);
  store.revokeOperator(gone.operatorId);
  const kept = addClient(store);
  backup.restore({ dir, file: save(t, old), password: PASSWORD });
  const restored = createAccessStore({ dir });
  for (const client of [lost, gone]) {
    assert.equal(restored.findClientByKey(client.publicKey)?.status, "revoked");
    assert.equal(restored.data().clients.find(item => item.id === client.id).label, undefined, "a forgotten client keeps no name");
  }
  assert.equal(restored.data().operators.find(operator => operator.id === gone.operatorId).status, "revoked");
  // Only revocations are carried over: what was added after the backup and is still valid is not restored.
  assert.equal(restored.findClientByKey(kept.publicKey), null);
});

// Second review of H1: an operator who is in the backup adds a phone afterwards, and that phone is revoked.
test("a new key of an operator who is in the backup, revoked after it, stays revoked and keeps its name", t => {
  const { dir } = activated(t);
  const store = createAccessStore({ dir });
  const first = addClient(store);
  const old = backup.createBackup({ dir, password: PASSWORD });
  const { publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const phone = store.addClient({ operatorId: first.operatorId, label: "Movil nuevo", publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url") });
  store.revokeClient(phone.id);
  backup.restore({ dir, file: save(t, old), password: PASSWORD });
  const restored = createAccessStore({ dir });
  assert.deepEqual([restored.findClientByKey(phone.publicKey)?.status, restored.data().clients.find(item => item.id === phone.id).label], ["revoked", "Movil nuevo"]);
  assert.equal(restored.data().clients.find(item => item.id === first.id).status, "suspended");
});

test("restore needs a stopped agent and a v2 backup; an interrupted restore blocks the agent", t => {
  const { dir, backupFile } = activated(t);
  const buffer = backup.createBackup({ dir, password: PASSWORD });
  fs.writeFileSync(path.join(dir, backup.LOCK_FILE), `${process.pid}\n`);
  assert.throws(() => backup.restore({ dir, file: save(t, buffer), password: PASSWORD }), { code: "AGENT_RUNNING" });
  fs.rmSync(path.join(dir, backup.LOCK_FILE));
  assert.throws(() => backup.restore({ dir, file: backupFile, password: PASSWORD }), { code: "BACKUP_KIND" });
  fs.writeFileSync(path.join(dir, backup.RESTORE_MARKER), "restore\n");
  assert.throws(() => backup.acquireLock(dir), { code: "RESTORE_PENDING" });
  backup.restore({ dir, file: save(t, buffer), password: PASSWORD });
  backup.acquireLock(dir)();
});

test("the agent lock keeps a live PID and replaces a dead one", t => {
  const dir = temp(t);
  const release = backup.acquireLock(dir, { pid: 111, alive: () => true });
  assert.throws(() => backup.acquireLock(dir, { pid: 222, alive: () => true }), { code: "AGENT_RUNNING" });
  assert.equal(fs.readFileSync(path.join(dir, backup.LOCK_FILE), "utf8"), "111\n");
  const second = backup.acquireLock(dir, { pid: 222, alive: () => false });
  assert.equal(fs.readFileSync(path.join(dir, backup.LOCK_FILE), "utf8"), "222\n");
  release();
  assert.ok(fs.existsSync(path.join(dir, backup.LOCK_FILE)), "an old owner cannot remove another agent's lock");
  second();
  assert.ok(!fs.existsSync(path.join(dir, backup.LOCK_FILE)));
});

test("leaving v2 checks the backup first, keeps the v2 files aside, makes a new owner key and keeps TX off", t => {
  const { dir, backupFile } = activated(t);
  const v2 = backup.createBackup({ dir, password: PASSWORD });
  // A guests file of the old mode, wherever it came from, must not come back to life.
  fs.writeFileSync(path.join(dir, "remote-guests.json"), JSON.stringify({ guests: [{ token: "guest-secret-token" }] }));
  fs.writeFileSync(path.join(dir, "remote-identities.sqlite"), "accounts");
  fs.writeFileSync(path.join(dir, "remote-federation.json"), "{}");
  const before = snapshotDir(dir);
  assert.throws(() => backup.leaveV2({ dir, file: backupFile, password: "another password" }), { code: "BACKUP_INVALID" });
  assert.throws(() => backup.leaveV2({ dir, file: save(t, v2), password: PASSWORD }), { code: "BACKUP_KIND" });
  assert.deepEqual(snapshotDir(dir), before);
  const { disabled } = backup.leaveV2({ dir, file: backupFile, password: PASSWORD });
  const config = readConfig(dir);
  assert.equal(config.accessMode, undefined);
  assert.equal(config.txEnabled, false);
  assert.ok(typeof config.token === "string" && config.token.length >= 32 && config.token !== LEGACY_TOKEN);
  // The same format as a fresh legacy token: the Android pairing link only accepts 43 base64url characters.
  assert.match(config.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(config.relay, undefined);
  assert.ok(!fs.existsSync(path.join(dir, "remote-access.json")));
  assert.ok(!fs.existsSync(path.join(dir, "remote-guests.json")), "guests do not come back");
  for (const name of ["remote-identities.sqlite", "remote-federation.json"]) assert.ok(!fs.existsSync(path.join(dir, name)), "a new PIN does not bring the old administrators back");
  assert.ok(disabled.length >= 3 && disabled.every(file => file.endsWith(".disabled") && fs.existsSync(file)));
  for (const name of Object.keys(before)) {
    if (name.endsWith(backup.EXTENSION)) assert.ok(fs.existsSync(path.join(dir, name)), "backups are never removed");
  }
  const agent = createRemoteAgent({ configDir: dir });
  agent.close();
});

test("a new identity needs a stopped v2 agent, changes the pinned key and keeps the old file aside", t => {
  const { dir } = activated(t);
  const { ensureStable } = require("../remote-tls.cjs");
  const before = ensureStable(dir).spki;
  const release = backup.acquireLock(dir);
  assert.throws(() => backup.renewIdentity({ dir, alive: () => true }), { code: "AGENT_RUNNING" });
  release();
  const { spki } = backup.renewIdentity({ dir });
  assert.notEqual(spki, before);
  assert.equal(ensureStable(dir).spki, spki);
  assert.equal(fs.readdirSync(dir).filter(name => name.startsWith("remote-") && name.endsWith(".disabled") && name.includes("identity")).length, 1);
  assert.throws(() => backup.renewIdentity({ dir: legacyInstall(t) }), { code: "NOT_V2" });
});

test("a backup file is never overwritten", t => {
  const dir = temp(t);
  const fixed = { now: () => 0, randomBytes: size => Buffer.alloc(size, 7) };
  const file = backup.saveBackup(dir, "v2", Buffer.from("one"), fixed);
  assert.throws(() => backup.saveBackup(dir, "v2", Buffer.from("two"), fixed), { code: "EEXIST" });
  assert.equal(fs.readFileSync(file, "utf8"), "one");
});

test("a v2 agent takes the lock, refuses a live one and an interrupted restore, and frees it on close", async t => {
  const { dir } = activated(t);
  const lock = path.join(dir, backup.LOCK_FILE);
  fs.writeFileSync(lock, `${process.ppid}\n`);
  assert.throws(() => createRemoteAgent({ configDir: dir, interfaces: () => loopback() }), { code: "AGENT_RUNNING" });
  assert.equal(fs.readFileSync(lock, "utf8"), `${process.ppid}\n`, "a live lock is never removed");
  fs.rmSync(lock);
  fs.writeFileSync(path.join(dir, backup.RESTORE_MARKER), "restore\n");
  assert.throws(() => createRemoteAgent({ configDir: dir, interfaces: () => loopback() }), { code: "RESTORE_PENDING" });
  fs.rmSync(path.join(dir, backup.RESTORE_MARKER));
  const agent = createRemoteAgent({ configDir: dir, interfaces: () => loopback(), socketFactory: () => assert.fail("no radio") });
  assert.equal(fs.readFileSync(lock, "utf8"), `${process.pid}\n`);
  assert.throws(() => backup.restore({ dir, file: "unused", password: PASSWORD }), { code: "AGENT_RUNNING" });
  await agent.close();
  assert.ok(!fs.existsSync(lock));
});

test("a running old-mode agent blocks activation, restore and leaving v2 until it closes", async t => {
  const dir = legacyInstall(t);
  const agent = createRemoteAgent({ configDir: dir });
  assert.throws(() => backup.activate({ ...options, dir }), { code: "AGENT_RUNNING" });
  assert.ok(!fs.existsSync(path.join(dir, "remote-agent.lock")), "the v2 lock is not the old mode's");
  assert.deepEqual(Object.keys(readConfig(dir)).includes("accessMode"), false, "nothing was activated");
  await agent.close();
  assert.ok(backup.activate({ ...options, dir }).backupFile);
  const v2 = createRemoteAgent({ configDir: dir, interfaces: () => loopback(), socketFactory: () => assert.fail("no radio") });
  await v2.close();
  const buffer = backup.createBackup({ dir, password: PASSWORD });
  const legacy = createRemoteAgent({ configDir: temp(t) });
  await legacy.close();
  // A mark of a live process that is not ours also blocks, and a dead one does not.
  fs.writeFileSync(path.join(dir, backup.LEGACY_LOCK_FILE), `${process.ppid}\n`);
  assert.throws(() => backup.restore({ dir, file: save(t, buffer), password: PASSWORD }), { code: "AGENT_RUNNING" });
  assert.throws(() => backup.leaveV2({ dir, file: save(t, buffer), password: PASSWORD }), { code: "AGENT_RUNNING" });
  assert.equal(backup.agentRunning(dir, { alive: () => false }), false);
  fs.rmSync(path.join(dir, backup.LEGACY_LOCK_FILE));
  backup.restore({ dir, file: save(t, buffer), password: PASSWORD });
});

test("restore saves transmit: true of a backup as false and keeps the other permission flags", t => {
  const { dir } = activated(t);
  let store = createAccessStore({ dir });
  const operator = store.addOperator({ callsign: "EA5OPR" }).id;
  const station = store.data().stations[0].id;
  store.setPermission(operator, station, { listen: true, control: true, transmit: true, transmitRemote: true, reserve: true, bands: ["20m"], maxPowerW: 5, radios: ["main"] });
  store.setRadioTx(station, "main", { enabled: true, ratedPowerW: 100, confirmations: { tot: "2026-01-01T00:00:00.000Z", interlock: null, noForwarding: "2026-01-01T00:00:00.000Z" } });
  assert.equal(store.data().operators.find(item => item.id === operator).permissions[0].transmit, true, "the fixture really has transmit");
  assert.equal(store.radioTx(station, "main").enabled, true, "the fixture really has TX enabled");
  const buffer = backup.createBackup({ dir, password: PASSWORD });
  backup.restore({ dir, file: save(t, buffer), password: PASSWORD });
  store = createAccessStore({ dir });
  const [permission] = store.data().operators.find(item => item.id === operator).permissions;
  assert.equal(permission.transmit, false);
  assert.equal(permission.transmitRemote, false);
  assert.equal(store.radioTx(station, "main").enabled, false, "restore switches TX off");
  assert.equal(store.radioTx(station, "main").ratedPowerW, null);
  assert.equal(permission.listen, true);
  assert.equal(permission.control, true);
  assert.equal(permission.reserve, true);
  assert.equal(readConfig(dir).txEnabled, false);
});

test("the old mode never uses the lock", async t => {
  const dir = legacyInstall(t);
  const agent = createRemoteAgent({ configDir: dir });
  assert.ok(!fs.existsSync(path.join(dir, backup.LOCK_FILE)));
  await agent.close();
});
