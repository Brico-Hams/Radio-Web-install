"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createAccessStore, initAccessStore, normalizePublicKey, LIMITS } = require("../remote-access.cjs");
const { writeAtomic } = require("../remote-files.cjs");

const FILE = "remote-access.json";
const DAY = 86_400_000;
const T0 = Date.parse("2026-01-01T00:00:00Z");
const STATION = Object.freeze({ name: "Test shack", timeZone: "Europe/Madrid", radioId: "main" });
const spki = key => key.export({ type: "spki", format: "der" }).toString("base64url");
const newKey = () => spki(crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey);
const KEY_A = newKey();
const KEY_B = newKey();
const KEY_C = newKey();

// Every test works in its own temporary folder, with its own copy of the fs functions so failures can be injected.
function setup(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-access-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { dir, file: path.join(dir, FILE), fsImpl: { ...fs }, clock: T0 };
  env.initOptions = { dir, agentName: "Test agent", station: STATION };
  env.open = (extra = {}) => createAccessStore({ dir, now: () => env.clock, fsImpl: env.fsImpl, ...options, ...extra });
  env.text = () => fs.readFileSync(env.file, "utf8");
  env.json = () => JSON.parse(env.text());
  env.failNextRename = () => {
    env.fsImpl.renameSync = () => {
      env.fsImpl.renameSync = fs.renameSync;
      throw Object.assign(new Error("boom"), { code: "EIO" });
    };
  };
  initAccessStore(env.initOptions);
  env.store = env.open();
  env.sta = env.store.data().stations[0].id;
  return env;
}

// One operator with listen permission on "main" and two clients.
function withClients(t, options) {
  const env = setup(t, options);
  env.op = env.store.addOperator({ callsign: "ea5aaa", name: " Fake Name " });
  env.a = env.store.addClient({ operatorId: env.op.id, publicKey: KEY_A, label: "Fake PC" });
  env.b = env.store.addClient({ operatorId: env.op.id, publicKey: KEY_B, label: "Fake phone" });
  env.store.setPermission(env.op.id, env.sta, { listen: true, radios: ["main"] });
  return env;
}

test("each of the nine two-radio role combinations survives reopening and stays operator-scoped", t => {
  const env = withClients(t);
  env.store.addRadio(env.sta, "second");
  const other = env.store.addOperator({ callsign: "EA5BBB" });
  const thirdClient = env.store.addClient({ operatorId: other.id, publicKey: KEY_C, label: "Other operator" });
  const roles = ["none", "listen", "control"];
  for (const first of roles) {
    for (const second of roles) {
      const pairs = [["main", first], ["second", second]];
      const radios = pairs.filter(([, role]) => role !== "none").map(([radio]) => radio);
      const controlRadios = pairs.filter(([, role]) => role === "control").map(([radio]) => radio);
      const permission = { listen: radios.length > 0, control: controlRadios.length > 0, radios };
      if (permission.control && controlRadios.length !== radios.length) permission.controlRadios = controlRadios;
      env.store.setPermission(env.op.id, env.sta, permission);
      const reopened = env.open();
      for (const [radio, role] of pairs) {
        for (const client of [env.a, env.b]) {
          const effective = reopened.permissionOf(client.id, env.sta, radio);
          if (role === "none") assert.equal(effective, null);
          else assert.deepEqual([effective.listen, effective.control, effective.transmit], [true, role === "control", false]);
        }
        assert.equal(reopened.permissionOf(thirdClient.id, env.sta, radio), null);
      }
    }
  }
  for (const controlRadios of [["second"], ["main", "main"], ["__proto__"], "main"]) {
    assert.throws(() => env.store.setPermission(env.op.id, env.sta, { listen: true, control: true, radios: ["main"], controlRadios }));
  }
});

test("init creates a complete store and data survives reopening", t => {
  const env = withClients(t);
  const data = env.store.data();
  assert.deepEqual(Object.keys(data), ["version", "active", "agentId", "agentName", "stations", "operators", "clients", "audit"]);
  assert.deepEqual([data.version, data.active, data.agentName], [2, true, "Test agent"]);
  assert.match(data.agentId, /^agt_[0-9a-f]{16}$/);
  assert.match(env.sta, /^sta_[0-9a-f]{16}$/);
  assert.match(env.op.id, /^op_[0-9a-f]{16}$/);
  assert.match(env.a.id, /^cl_[0-9a-f]{16}$/);
  assert.deepEqual(data.stations, [{ id: env.sta, name: "Test shack", timeZone: "Europe/Madrid", radios: ["main"] }]);
  assert.deepEqual(env.op, { id: env.op.id, status: "active", callsign: "EA5AAA", name: "Fake Name", permissions: [] });
  assert.deepEqual(env.a, { id: env.a.id, operatorId: env.op.id, publicKey: KEY_A, label: "Fake PC", status: "active" });
  env.store.record("client-added", { operatorId: env.op.id, clientId: env.a.id, stationId: env.sta });
  env.store.suspendAllClients();
  assert.deepEqual(env.open().data(), env.store.data());
  assert.deepEqual(env.json(), env.store.data());
  assert.deepEqual(fs.readdirSync(env.dir), [FILE]);
  if (process.platform !== "win32") assert.equal(fs.statSync(env.file).mode & 0o777, 0o600);
});

test("everything is denied until it is granted", t => {
  const { store, sta } = setup(t);
  const op = store.addOperator({ callsign: "EA5AAA" });
  assert.equal(op.name, null);
  const c = store.addClient({ operatorId: op.id, publicKey: KEY_A, label: "PC" });
  assert.equal(store.permissionOf(c.id, sta, "main"), null);
  store.setPermission(op.id, sta, { listen: true, radios: ["main"] });
  const p = store.permissionOf(c.id, sta, "main");
  assert.deepEqual([p.listen, p.reserve, p.control, p.transmit], [true, false, false, false]);
  assert.deepEqual(p, { listen: true, reserve: false, control: false, transmit: false, transmitRemote: false, bands: [], maxPowerW: null, radios: ["main"] });
  assert.equal(store.permissionOf(c.id, sta, "other"), null);
  for (const id of ["__proto__", "constructor", undefined, null, {}]) {
    assert.equal(store.permissionOf(id, sta, "main"), null);
    assert.equal(store.permissionOf(c.id, id, "main"), null);
    assert.equal(store.permissionOf(c.id, sta, id), null);
  }
  // Setting a permission replaces the previous one; no radios means no access.
  store.setPermission(op.id, sta, { control: true });
  assert.equal(store.permissionOf(c.id, sta, "main"), null);
  assert.equal(store.data().operators[0].permissions.length, 1);
  assert.equal(store.data().operators[0].permissions[0].listen, false);
});

test("revoking one client keeps the operator's other clients", t => {
  const { store, sta, op, a, b } = withClients(t);
  store.revokeClient(a.id);
  assert.equal(store.permissionOf(a.id, sta, "main"), null);
  assert.ok(store.permissionOf(b.id, sta, "main"));
  store.revokeOperator(op.id);
  assert.equal(store.permissionOf(b.id, sta, "main"), null);
  assert.throws(() => store.confirmClient(a.id), { code: "CLIENT_REVOKED" });
});

test("revoking an operator revokes all its clients in one save", t => {
  const env = withClients(t);
  const { store, op, a, b } = env;
  const other = store.addOperator({ callsign: "EA5BBB" });
  const c = store.addClient({ operatorId: other.id, publicKey: KEY_C, label: "x" });
  const d = store.addClient({ operatorId: op.id, publicKey: newKey(), label: "x" });
  store.revokeClient(a.id);
  store.suspendAllClients();
  store.confirmClient(d.id);
  const statuses = data => Object.fromEntries(data.clients.map(client => [client.id, client.status]));
  assert.deepEqual(statuses(store.data()), { [a.id]: "revoked", [b.id]: "suspended", [c.id]: "suspended", [d.id]: "active" });
  const calls = [];
  store.onChange(ids => calls.push(ids));
  let saves = 0;
  env.fsImpl.renameSync = (from, to) => { saves += 1; fs.renameSync(from, to); };
  store.revokeOperator(op.id);
  const expected = { [a.id]: "revoked", [b.id]: "revoked", [c.id]: "suspended", [d.id]: "revoked" };
  assert.deepEqual(statuses(store.data()), expected);
  assert.deepEqual(statuses(env.open().data()), expected);
  assert.deepEqual(calls, [[a.id, b.id, d.id]]);
  assert.equal(saves, 1);
  for (const client of [a, b, d]) assert.throws(() => env.open().confirmClient(client.id), { code: "CLIENT_REVOKED" });
});

test("revocation is final and only suspended clients can be confirmed", t => {
  const env = withClients(t);
  const { store, sta, op, a, b } = env;
  assert.throws(() => store.confirmClient(b.id), { code: "CLIENT_NOT_SUSPENDED" });
  store.revokeClient(a.id);
  store.suspendAllClients();
  assert.equal(store.findClientByKey(KEY_A).status, "revoked");
  assert.equal(store.findClientByKey(KEY_B).status, "suspended");
  assert.equal(store.permissionOf(b.id, sta, "main"), null);
  store.confirmClient(b.id);
  assert.ok(store.permissionOf(b.id, sta, "main"));
  store.suspendAllClients();
  store.revokeOperator(op.id);
  store.revokeOperator(op.id);
  const reopened = env.open();
  assert.throws(() => reopened.confirmClient(b.id), { code: "CLIENT_REVOKED" });
  assert.throws(() => reopened.addClient({ operatorId: op.id, publicKey: KEY_C, label: "x" }), { code: "OPERATOR_REVOKED" });
  assert.throws(() => reopened.setPermission(op.id, sta, { listen: true }), { code: "OPERATOR_REVOKED" });
  const other = reopened.addOperator({ callsign: "EA5BBB" });
  assert.throws(() => reopened.addClient({ operatorId: other.id, publicKey: KEY_A, label: "x" }), { code: "KEY_IN_USE" });
});

test("a key belongs to one client", t => {
  const { store, a } = withClients(t);
  const other = store.addOperator({ callsign: "EA5BBB" });
  assert.throws(() => store.addClient({ operatorId: other.id, publicKey: KEY_A, label: "x" }), { code: "KEY_IN_USE" });
  assert.equal(store.findClientByKey(KEY_A).id, a.id);
  assert.equal(store.findClientByKey(KEY_C), null);
  assert.throws(() => store.findClientByKey("nonsense"), { code: "KEY_INVALID" });
});

test("only one exact encoding of a P-256 public key is accepted", t => {
  const { store } = setup(t);
  const op = store.addOperator({ callsign: "EA5AAA" });
  assert.equal(normalizePublicKey(KEY_A), KEY_A);
  const der = Buffer.from(KEY_A, "base64url");
  const reencode = format => {
    const point = crypto.ECDH.convertKey(der.subarray(26), "prime256v1", undefined, undefined, format);
    const head = Buffer.from(der.subarray(0, 26));
    head[1] = 24 + point.length;
    head[24] = point.length + 1;
    return Buffer.concat([head, point]);
  };
  const hybrid = reencode("hybrid");
  const compressed = reencode("compressed");
  // OpenSSL reads both and writes them back unchanged, so a round trip alone would accept the same key three times.
  for (const bytes of [hybrid, compressed]) {
    const key = crypto.createPublicKey({ key: bytes, type: "spki", format: "der" });
    assert.ok(key.equals(crypto.createPublicKey({ key: der, type: "spki", format: "der" })));
    assert.ok(key.export({ type: "spki", format: "der" }).equals(bytes));
  }
  const offCurve = Buffer.from(der);
  offCurve[90] ^= 1;
  // The last character has four unused bits: changing them decodes to the same bytes.
  const unusedBits = KEY_A.slice(0, -1) + { A: "B", Q: "R", g: "h", w: "x" }[KEY_A.at(-1)];
  assert.ok(Buffer.from(unusedBits, "base64url").equals(der));
  const pair = (type, options) => spki(crypto.generateKeyPairSync(type, options).publicKey);
  const bad = {
    unusedBits, hybrid: hybrid.toString("base64url"), compressed: compressed.toString("base64url"),
    offCurve: offCurve.toString("base64url"), trailing: Buffer.concat([der, Buffer.from([0])]).toString("base64url"),
    rsa: pair("rsa", { modulusLength: 2048 }), p384: pair("ec", { namedCurve: "secp384r1" }),
    k256: pair("ec", { namedCurve: "secp256k1" }), ed25519: pair("ed25519"),
    base64: der.toString("base64"), padded: `${KEY_A}=`, newline: `${KEY_A}\n`, space: ` ${KEY_A}`,
    empty: "", missing: undefined, nothing: null, array: [KEY_A], object: {}, buffer: der
  };
  for (const [name, publicKey] of Object.entries(bad)) {
    assert.throws(() => normalizePublicKey(publicKey), { code: "KEY_INVALID" }, name);
    assert.throws(() => store.addClient({ operatorId: op.id, publicKey, label: "x" }), { code: "KEY_INVALID" }, name);
  }
  assert.deepEqual(store.data().clients, []);
});

test("missing or damaged data is an error, never an empty store", t => {
  const { dir, file, initOptions } = setup(t);
  const emptyDir = path.join(dir, "empty");
  fs.mkdirSync(emptyDir);
  assert.throws(() => createAccessStore({ dir: emptyDir }), { code: "ACCESS_MISSING" });
  assert.deepEqual(fs.readdirSync(emptyDir), []);
  fs.writeFileSync(file, "{");
  assert.throws(() => createAccessStore({ dir }), { code: "ACCESS_DAMAGED" });
  assert.throws(() => initAccessStore(initOptions), { code: "ACCESS_EXISTS" });
  assert.equal(fs.readFileSync(file, "utf8"), "{");
});

test("a read error other than a missing file is rethrown", t => {
  const env = setup(t);
  const before = env.text();
  env.fsImpl.readFileSync = () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); };
  assert.throws(() => env.open(), { code: "EACCES" });
  assert.equal(env.text(), before);
});

test("init never overwrites a store that appears meanwhile and cleans up after a failure", t => {
  const env = setup(t);
  const dir = path.join(env.dir, "new");
  const file = path.join(dir, FILE);
  const fsImpl = { ...fs, linkSync: (from, to) => { fs.writeFileSync(to, "winner"); return fs.linkSync(from, to); } };
  assert.throws(() => initAccessStore({ ...env.initOptions, dir, fsImpl, platform: "linux" }), { code: "ACCESS_EXISTS" });
  assert.equal(fs.readFileSync(file, "utf8"), "winner");
  assert.deepEqual(fs.readdirSync(dir), [FILE]);
  fs.rmSync(file);
  fsImpl.linkSync = () => { throw Object.assign(new Error("boom"), { code: "EIO" }); };
  assert.throws(() => initAccessStore({ ...env.initOptions, dir, fsImpl, platform: "linux" }), { code: "EIO" });
  assert.deepEqual(fs.readdirSync(dir), []);
  const winFs = { ...fs, copyFileSync: (from, to, flags) => { fs.writeFileSync(to, "winner"); return fs.copyFileSync(from, to, flags); } };
  assert.throws(() => initAccessStore({ ...env.initOptions, dir, fsImpl: winFs, platform: "win32" }), { code: "ACCESS_EXISTS" });
  assert.equal(fs.readFileSync(file, "utf8"), "winner");
  assert.deepEqual(fs.readdirSync(dir), [FILE]);
  fs.rmSync(file);
  winFs.copyFileSync = failure("EIO");
  assert.throws(() => initAccessStore({ ...env.initOptions, dir, fsImpl: winFs, platform: "win32" }), { code: "EIO" });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("init refuses invalid names, time zones and radios without creating a file", t => {
  const { dir } = setup(t);
  const target = path.join(dir, "new");
  const bad = [
    { agentName: "" }, { agentName: "x".repeat(41) }, { agentName: "a\u0007b" }, { agentName: 5 }, { station: null },
    ...[
      { name: "  " }, { name: "a‮b" }, { name: undefined }, { timeZone: "Mars/Base" }, { timeZone: "+01:00" },
      { timeZone: "" }, { timeZone: undefined }, { timeZone: ["UTC"] }, { radioId: "" }, { radioId: "a b" },
      { radioId: "__proto__" }, { radioId: "constructor" }, { radioId: ["main"] }, { radioId: undefined }
    ].map(change => ({ station: { ...STATION, ...change } }))
  ];
  for (const change of bad) {
    assert.throws(() => initAccessStore({ dir: target, agentName: "Agent", station: STATION, ...change }), { code: "VALUE_INVALID" }, JSON.stringify(change));
  }
  assert.equal(fs.existsSync(target), false);
});

test("every part of the file is validated and a damaged file is never rewritten", t => {
  const env = withClients(t);
  env.store.setPermission(env.op.id, env.sta, { listen: true, radios: ["main"], bands: ["20m"], maxPowerW: 50 });
  env.store.record("client-added", { clientId: env.a.id });
  const gone = env.store.addOperator({ callsign: "EA5GGG" });
  env.store.addClient({ operatorId: gone.id, publicKey: KEY_C, label: "x" });
  env.store.deleteOperator(gone.id);
  const good = env.json();
  const permission = d => d.operators[0].permissions[0];
  const missing = prefix => `${prefix}_${"0".repeat(16)}`;
  const cases = {
    version: d => { d.version = 3; }, versionType: d => { d.version = "2"; }, inactive: d => { d.active = false; },
    unknownField: d => { d.extra = 1; }, missingField: d => { delete d.audit; }, listType: d => { d.clients = {}; },
    agentId: d => { d.agentId = [d.agentId]; }, agentName: d => { d.agentName = " x "; },
    noStations: d => { d.stations = []; d.operators[0].permissions = []; },
    stationId: d => { d.stations.push({ ...d.stations[0], id: "__proto__" }); },
    stationDuplicate: d => { d.stations.push({ ...d.stations[0] }); }, stationField: d => { d.stations[0].extra = 1; },
    stationZone: d => { d.stations[0].timeZone = "+01:00"; }, stationRadios: d => { d.stations[0].radios = ["main", "main"]; },
    stationRadioName: d => { d.stations[0].radios.push("constructor"); },
    operatorNull: d => { d.operators.push(null); }, operatorDuplicate: d => { d.operators.push({ ...d.operators[0] }); },
    operatorField: d => { d.operators[0].extra = 1; }, operatorStatus: d => { d.operators[0].status = "suspended"; },
    callsignMissing: d => { delete d.operators[0].callsign; }, callsignEmpty: d => { d.operators[0].callsign = ""; },
    callsignLower: d => { d.operators[0].callsign = "ea5aaa"; }, callsignArray: d => { d.operators[0].callsign = ["EA5AAA"]; },
    operatorName: d => { d.operators[0].name = ""; }, tombstoneActive: d => { d.operators[1].status = "active"; },
    tombstoneCallsign: d => { d.operators[1].callsign = "EA5GGG"; }, tombstoneFlag: d => { d.operators[1].deleted = false; },
    tombstoneLabel: d => { d.clients[2].label = "x"; }, tombstoneClient: d => { d.clients[2].status = "suspended"; },
    permissionStation: d => { permission(d).stationId = missing("sta"); },
    permissionDuplicate: d => { d.operators[0].permissions.push({ ...permission(d) }); },
    permissionField: d => { permission(d).extra = true; }, permissionType: d => { permission(d).listen = 1; },
    permissionMissing: d => { delete permission(d).transmit; }, permissionBands: d => { permission(d).bands = ["20m"]; },
    permissionBandField: d => { permission(d).bands[0].extra = 1; }, permissionPower: d => { permission(d).maxPowerW = 0; },
    permissionRadio: d => { permission(d).radios = ["other"]; }, permissionsType: d => { d.operators[0].permissions = {}; },
    clientOperator: d => { d.clients[0].operatorId = missing("op"); },
    clientDuplicate: d => { d.clients[1].id = d.clients[0].id; }, keyDuplicate: d => { d.clients[1].publicKey = KEY_A; },
    keyInvalid: d => { d.clients[0].publicKey = `${KEY_A}=`; }, clientStatus: d => { d.clients[0].status = "pending"; },
    clientLabel: d => { d.clients[0].label = "a\u0000b"; }, clientField: d => { d.clients[0].extra = 1; },
    clientId: d => { d.clients[0].id = "constructor"; },
    revokedOperatorActive: d => { d.operators[0].status = "revoked"; d.clients[0].status = "revoked"; },
    revokedOperatorSuspended: d => {
      d.operators[0].status = d.clients[0].status = "revoked";
      d.clients[1].status = "suspended";
    },
    auditEvent: d => { d.audit[0].event = "Bad event"; }, auditTime: d => { d.audit[0].at = "1"; },
    auditField: d => { d.audit[0].callsign = "EA5AAA"; }, auditReference: d => { d.audit[0].clientId = missing("cl"); },
    auditNull: d => { d.audit[0].operatorId = null; },
    tooManyOperators: d => { d.operators.push(...Array.from({ length: LIMITS.operators }, (_, i) => ({ ...d.operators[1], id: `op_${String(i).padStart(16, "0")}` }))); }
  };
  const refused = (name, content) => {
    fs.writeFileSync(env.file, content);
    assert.throws(() => env.open(), error => {
      assert.equal(error.code, "ACCESS_DAMAGED", name);
      assert.doesNotMatch(error.message, /EA5|Fake|MFkw/, name);
      return true;
    }, name);
    assert.deepEqual(fs.readFileSync(env.file), Buffer.from(content), name);
  };
  for (const [name, damage] of Object.entries(cases)) {
    const data = structuredClone(good);
    damage(data);
    refused(name, JSON.stringify(data));
  }
  const text = JSON.stringify(good);
  for (const content of ["", "null", "[]", "2", text.slice(0, -1), text.replace("{", "{\"__proto__\":{},")]) refused("text", content);
  // Bytes that are not UTF-8 must not be turned into replacement characters.
  const bytes = Buffer.from(text);
  bytes[bytes.indexOf("Fake PC")] = 0xff;
  refused("utf8", bytes);
  fs.writeFileSync(env.file, text);
  assert.deepEqual(env.open().data(), good);
  assert.deepEqual(fs.readdirSync(env.dir), [FILE]);
});

test("a failed write changes neither memory nor disk", t => {
  const env = withClients(t);
  const { store, sta, op, a } = env;
  const calls = [];
  store.onChange(ids => calls.push(ids));
  const attempts = [
    () => store.addOperator({ callsign: "EA5ZZZ" }), () => store.revokeOperator(op.id), () => store.deleteOperator(op.id),
    () => store.setPermission(op.id, sta, {}), () => store.revokeClient(a.id), () => store.suspendAllClients(),
    () => store.addClient({ operatorId: op.id, publicKey: KEY_C, label: "x" }), () => store.record("test", {})
  ];
  const before = fs.readFileSync(env.file, "utf8");
  const memory = store.data();
  for (const attempt of attempts) {
    env.failNextRename();
    assert.throws(attempt, { code: "EIO" });
    assert.equal(fs.readFileSync(env.file, "utf8"), before);
    assert.equal(store.data().operators.some(o => o.callsign === "EA5ZZZ"), false);
    assert.deepEqual(store.data(), memory);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(fs.readdirSync(env.dir), [FILE]);
  store.revokeClient(a.id);
  assert.deepEqual(calls, [[a.id]]);
});

test("returned objects and caller objects are never live state", t => {
  const { store, sta, op, a } = withClients(t);
  const input = { listen: true, radios: ["main"], bands: [{ name: "x", minHz: 1, maxHz: 2 }] };
  store.setPermission(op.id, sta, input);
  const before = store.data();
  input.radios.push("other");
  input.bands[0].maxHz = 99;
  const data = store.data();
  data.clients[0].status = "revoked";
  data.operators[0].permissions[0].transmit = true;
  data.stations.length = 0;
  op.status = "revoked";
  op.permissions.push("x");
  a.status = "revoked";
  store.findClientByKey(KEY_A).status = "revoked";
  const permission = store.permissionOf(a.id, sta, "main");
  permission.transmit = true;
  permission.radios.push("other");
  permission.bands[0].maxHz = 99;
  assert.deepEqual(store.data(), before);
});

test("permissions are normalized and invalid ones change nothing", t => {
  const { store, sta, op, a } = withClients(t);
  store.setPermission(op.id, sta, { transmit: true, bands: ["20m"], maxPowerW: 10_000, radios: ["main"] });
  assert.deepEqual(store.permissionOf(a.id, sta, "main"), {
    listen: false, reserve: false, control: false, transmit: true, transmitRemote: false,
    bands: [{ name: "20m", minHz: 14_000_000, maxHz: 14_350_000 }], maxPowerW: 10_000, radios: ["main"]
  });
  const before = store.data();
  const bad = [
    undefined, null, [], "x", { listen: 1 }, { listen: null }, { transmit: "true" }, { extra: true }, { bands: ["11m"] },
    { bands: "20m" }, { bands: ["__proto__"] }, { maxPowerW: 0 }, { maxPowerW: -1 }, { maxPowerW: 10_001 },
    { maxPowerW: NaN }, { maxPowerW: Infinity }, { maxPowerW: "5" }, { radios: "main" }, { radios: null },
    { radios: ["main", "main"] }, { radios: ["other"] }, { radios: ["__proto__"] }, { radios: [["main"]] },
    { radios: [,] }, { radios: ["main", ,] }, { bands: [,] }, { bands: ["20m", ,] }
  ];
  for (const permission of bad) assert.throws(() => store.setPermission(op.id, sta, permission), { code: "VALUE_INVALID" });
  for (const id of ["__proto__", "constructor", undefined, `op_${"0".repeat(16)}`]) {
    assert.throws(() => store.setPermission(id, sta, {}), { code: "OPERATOR_NOT_FOUND" });
    assert.throws(() => store.setPermission(op.id, id, {}), { code: "STATION_NOT_FOUND" });
    assert.throws(() => store.revokeOperator(id), { code: "OPERATOR_NOT_FOUND" });
    assert.throws(() => store.deleteOperator(id), { code: "OPERATOR_NOT_FOUND" });
    assert.throws(() => store.addClient({ operatorId: id, publicKey: KEY_C, label: "x" }), { code: "OPERATOR_NOT_FOUND" });
    assert.throws(() => store.revokeClient(id), { code: "CLIENT_NOT_FOUND" });
    assert.throws(() => store.confirmClient(id), { code: "CLIENT_NOT_FOUND" });
  }
  assert.deepEqual(store.data(), before);
});

test("callsigns, names and labels follow their rules", t => {
  const { store } = setup(t);
  assert.equal(store.addOperator({ callsign: "ea5/aaa/p" }).callsign, "EA5/AAA/P");
  for (const callsign of ["", "EA", "E".repeat(17), "EA5 AAA", "EA5AAA\n", ["EA5AAA"], 12345, undefined]) {
    assert.throws(() => store.addOperator({ callsign }), { code: "VALUE_INVALID" });
  }
  for (const text of ["", "   ", "x".repeat(41), "a\nb", "a\u0085b", "a b", "a‮b", "\ud800", 5, ["x"]]) {
    assert.throws(() => store.addOperator({ callsign: "EA5AAA", name: text }), { code: "VALUE_INVALID" });
    const operatorId = store.data().operators[0].id;
    assert.throws(() => store.addClient({ operatorId, publicKey: KEY_A, label: text }), { code: "VALUE_INVALID" });
  }
  const operatorId = store.data().operators[0].id;
  assert.throws(() => store.addClient({ operatorId, publicKey: KEY_A }), { code: "VALUE_INVALID" });
  assert.equal(store.addClient({ operatorId, publicKey: KEY_A, label: ` ${"ñ".repeat(40)} ` }).label, "ñ".repeat(40));
  assert.equal(store.data().operators.length, 1);
});

test("deleting an operator removes personal data and keeps the keys blocked", t => {
  const env = withClients(t);
  const { store, sta, op, a, b } = env;
  store.record("client-added", { operatorId: op.id, clientId: a.id });
  const calls = [];
  store.onChange(ids => calls.push(ids));
  store.deleteOperator(op.id);
  assert.deepEqual(calls, [[a.id, b.id]]);
  assert.doesNotMatch(env.text(), /EA5AAA|Fake/i);
  const data = env.open().data();
  assert.deepEqual(data, store.data());
  assert.deepEqual(data.operators, [{ id: op.id, status: "revoked", deleted: true }]);
  assert.deepEqual(data.clients, [
    { id: a.id, operatorId: op.id, publicKey: KEY_A, status: "revoked" },
    { id: b.id, operatorId: op.id, publicKey: KEY_B, status: "revoked" }
  ]);
  assert.deepEqual(data.audit, [{ event: "client-added", at: T0, operatorId: op.id, clientId: a.id }]);
  assert.equal(store.permissionOf(a.id, sta, "main"), null);
  assert.throws(() => store.confirmClient(a.id), { code: "CLIENT_REVOKED" });
  assert.throws(() => store.setPermission(op.id, sta, {}), { code: "OPERATOR_REVOKED" });
  const other = store.addOperator({ callsign: "EA5BBB" });
  assert.throws(() => store.addClient({ operatorId: other.id, publicKey: KEY_A, label: "x" }), { code: "KEY_IN_USE" });
  store.revokeOperator(op.id);
  store.deleteOperator(op.id);
  assert.deepEqual(env.open().data(), store.data());
});

test("an id is never reused, even after deletion", t => {
  const env = setup(t);
  const queue = ["aa", "aa", "bb"];
  const store = env.open({ randomBytes: size => Buffer.alloc(size, queue.length > 1 ? queue.shift() : queue[0], "hex") });
  const first = store.addOperator({ callsign: "EA5AAA" });
  store.deleteOperator(first.id);
  const second = store.addOperator({ callsign: "EA5BBB" });
  assert.deepEqual([first.id, second.id], [`op_${"a".repeat(16)}`, `op_${"b".repeat(16)}`]);
  assert.throws(() => store.addOperator({ callsign: "EA5CCC" }), { code: "ID_UNAVAILABLE" });
  const short = env.open({ randomBytes: () => Buffer.alloc(2) });
  assert.throws(() => short.addOperator({ callsign: "EA5CCC" }), { code: "ID_UNAVAILABLE" });
});

test("the audit log only accepts an event and the three known ids", t => {
  const env = withClients(t);
  const { store, sta, op, a } = env;
  store.record("station-start");
  store.record("access-granted", { operatorId: op.id, clientId: a.id, stationId: sta });
  store.record("partial", { operatorId: undefined, clientId: a.id });
  const entries = [
    { event: "station-start", at: T0 }, { event: "access-granted", at: T0, operatorId: op.id, clientId: a.id, stationId: sta },
    { event: "partial", at: T0, clientId: a.id }
  ];
  assert.deepEqual(store.data().audit, entries);
  for (const event of ["", "Bad", "a b", "a".repeat(41), "x\n", ["x"], undefined]) {
    assert.throws(() => store.record(event, {}), { code: "VALUE_INVALID" });
  }
  for (const fields of [{ callsign: "EA5AAA" }, { secret: undefined }, null, [], "x", JSON.parse("{\"__proto__\":1}")]) {
    assert.throws(() => store.record("x", fields), error => error.code === "VALUE_INVALID" && !/EA5AAA|secret/.test(error.message));
  }
  assert.throws(() => store.record("x", { operatorId: a.id }), { code: "OPERATOR_NOT_FOUND" });
  assert.throws(() => store.record("x", { clientId: null }), { code: "CLIENT_NOT_FOUND" });
  assert.throws(() => store.record("x", { stationId: "__proto__" }), { code: "STATION_NOT_FOUND" });
  env.clock = NaN;
  assert.throws(() => store.record("x"), { code: "VALUE_INVALID" });
  assert.deepEqual(store.data().audit, entries);
});

test("the audit log keeps 12 months by default and drops older entries on the next saved change", t => {
  const env = setup(t);
  env.store.record("old");
  env.clock = T0 + 365 * DAY;
  env.store.record("new");
  assert.deepEqual(env.store.data().audit.map(entry => entry.event), ["old", "new"]);
  env.clock += 1;
  assert.deepEqual(env.open().data().audit.map(entry => entry.event), ["old", "new"]);
  env.store.addOperator({ callsign: "EA5AAA" });
  assert.deepEqual(env.json().audit.map(entry => entry.event), ["new"]);
  // A broken clock must not erase the log.
  env.clock = NaN;
  env.store.addOperator({ callsign: "EA5BBB" });
  assert.deepEqual(env.store.data().audit.map(entry => entry.event), ["new"]);
  env.clock = T0 + 365 * DAY + 1001;
  const short = env.open({ auditRetentionMs: 1000 });
  short.suspendAllClients();
  assert.deepEqual(short.data().audit, []);
  for (const auditRetentionMs of [0, -1, NaN, Infinity, "1000", null]) {
    assert.throws(() => env.open({ auditRetentionMs }), { code: "VALUE_INVALID" });
  }
});

test("limits refuse new entries, never a revocation, and the audit log drops its oldest entries", t => {
  const env = withClients(t);
  const data = env.json();
  const fill = (list, length, make) => { for (let i = list.length; i < length; i += 1) list.push(make(String(i).padStart(16, "0"))); };
  fill(data.operators, LIMITS.operators, hex => ({ id: `op_${hex}`, status: "revoked", deleted: true }));
  fill(data.clients, LIMITS.clients, hex => ({ id: `cl_${hex}`, operatorId: env.op.id, publicKey: newKey(), label: "x", status: "active" }));
  fill(data.audit, LIMITS.audit, hex => ({ event: `e-${Number(hex)}`, at: T0 }));
  fs.writeFileSync(env.file, JSON.stringify(data));
  const store = env.open();
  assert.throws(() => store.addOperator({ callsign: "EA5BBB" }), { code: "LIMIT_REACHED" });
  assert.throws(() => store.addClient({ operatorId: env.op.id, publicKey: KEY_C, label: "x" }), { code: "LIMIT_REACHED" });
  assert.deepEqual(env.json(), data);
  store.record("newest");
  const { audit } = store.data();
  assert.deepEqual([audit.length, audit[0].event, audit.at(-1).event], [LIMITS.audit, "e-1", "newest"]);
  store.suspendAllClients();
  store.confirmClient(env.a.id);
  store.revokeClient(env.a.id);
  store.revokeOperator(env.op.id);
  store.deleteOperator(env.op.id);
  const reopened = env.open().data();
  assert.ok(reopened.clients.every(client => client.status === "revoked"));
  assert.equal(reopened.clients.length, LIMITS.clients);
});

test("listeners receive the affected clients after every saved change", t => {
  const env = withClients(t);
  const { store, sta, op, a, b } = env;
  const other = store.addOperator({ callsign: "EA5BBB" });
  const calls = [];
  const unsubscribe = store.onChange(ids => {
    // Both memory and disk already have the change.
    assert.deepEqual(env.json(), store.data());
    calls.push([...ids]);
    ids.length = 0;
  });
  const second = [];
  store.onChange(ids => second.push(ids));
  const notified = (action, ...expected) => {
    calls.length = 0;
    second.length = 0;
    action();
    assert.deepEqual(calls, expected);
    assert.deepEqual(second, expected);
  };
  const c = store.addClient({ operatorId: other.id, publicKey: KEY_C, label: "x" });
  assert.deepEqual([calls, second], [[[c.id]], [[c.id]]]);
  notified(() => store.setPermission(op.id, sta, {}), [a.id, b.id]);
  notified(() => store.revokeClient(a.id), [a.id]);
  notified(() => store.suspendAllClients(), [b.id, c.id]);
  notified(() => store.confirmClient(b.id), [b.id]);
  notified(() => store.revokeOperator(op.id), [a.id, b.id]);
  notified(() => store.deleteOperator(other.id), [c.id]);
  // Changes that affect no client are silent.
  notified(() => {
    const empty = store.addOperator({ callsign: "EA5CCC" });
    store.setPermission(empty.id, sta, {});
    store.record("test");
    store.revokeOperator(empty.id);
  });
  unsubscribe();
  unsubscribe();
  calls.length = 0;
  store.revokeClient(a.id);
  assert.deepEqual([calls, second], [[], [[a.id]]]);
  assert.throws(() => store.onChange("x"), { code: "VALUE_INVALID" });
});

test("a failing listener neither undoes the change nor stops the others", t => {
  const env = withClients(t);
  const { store, a } = env;
  const calls = [];
  store.onChange(() => { throw new Error("first"); });
  store.onChange(() => { throw new Error("second"); });
  store.onChange(ids => calls.push(ids));
  assert.throws(() => store.revokeClient(a.id), { message: "first" });
  assert.deepEqual(calls, [[a.id]]);
  assert.equal(store.findClientByKey(KEY_A).status, "revoked");
  assert.equal(env.open().findClientByKey(KEY_A).status, "revoked");
});

const failure = code => () => { throw Object.assign(new Error("boom"), { code }); };

test("a failed cleanup after publishing does not fail the save", t => {
  const env = withClients(t);
  const { store, a } = env;
  env.fsImpl.rmSync = failure("EBUSY");
  for (const publish of ["renameSync", "linkSync"]) {
    const file = path.join(env.dir, publish);
    writeAtomic(file, "saved", fs[publish], env.fsImpl);
    assert.equal(fs.readFileSync(file, "utf8"), "saved");
  }
  const calls = [];
  store.onChange(ids => calls.push(ids));
  store.revokeClient(a.id);
  assert.equal(store.findClientByKey(KEY_A).status, "revoked");
  assert.equal(env.open().findClientByKey(KEY_A).status, "revoked");
  assert.deepEqual(calls, [[a.id]]);
});

test("a failed cleanup never hides the original error", t => {
  const env = setup(t);
  const file = path.join(env.dir, "target");
  fs.writeFileSync(file, "old");
  const save = overrides => writeAtomic(file, "new", overrides.publish ?? fs.renameSync, { ...fs, rmSync: failure("EBUSY"), ...overrides });
  // Closes the real descriptor, so nothing is left open, and then fails.
  const closeSync = fd => { fs.closeSync(fd); failure("EBADF")(); };
  assert.throws(() => save({ publish: failure("EIO") }), { code: "EIO" });
  assert.throws(() => save({ openSync: failure("EACCES") }), { code: "EACCES" });
  assert.throws(() => save({ writeFileSync: failure("ENOSPC") }), { code: "ENOSPC" });
  assert.throws(() => save({ fsyncSync: failure("EIO") }), { code: "EIO" });
  assert.throws(() => save({ writeFileSync: failure("ENOSPC"), closeSync }), { code: "ENOSPC" });
  // A close error after a complete write is the original error, and nothing is published.
  assert.throws(() => save({ closeSync }), { code: "EBADF" });
  assert.equal(fs.readFileSync(file, "utf8"), "old");
  assert.throws(() => initAccessStore({ ...env.initOptions, fsImpl: { ...fs, rmSync: failure("EBUSY") } }), { code: "ACCESS_EXISTS" });
});

test("the folder is synced after publishing, and errors there do not fail the save", t => {
  const env = withClients(t);
  const FOLDER = -100;
  let log;
  let failing;
  const step = name => {
    log.push(name);
    if (failing === name) failure("EPERM")();
  };
  // Windows cannot sync folders, so the folder descriptor is simulated.
  Object.assign(env.fsImpl, {
    openSync: (target, ...rest) => {
      if (target !== env.dir) return fs.openSync(target, ...rest);
      step("open folder");
      return FOLDER;
    },
    fsyncSync: fd => (fd === FOLDER ? step("sync folder") : (fs.fsyncSync(fd), step("sync file"))),
    closeSync: fd => (fd === FOLDER ? step("close folder") : fs.closeSync(fd)),
    renameSync: (from, to) => { fs.renameSync(from, to); step("publish"); }
  });
  const all = ["sync file", "publish", "open folder", "sync folder", "close folder"];
  for (const [name, steps] of [[null, all], ["open folder", all.slice(0, 3)], ["sync folder", all], ["close folder", all]]) {
    log = [];
    failing = name;
    const event = name ? name.replace(" ", "-") : "no-error";
    env.store.record(event);
    assert.deepEqual(log, steps);
    assert.equal(env.store.data().audit.at(-1).event, event);
    assert.deepEqual(env.json(), env.store.data());
  }
  // Nothing is synced when publishing fails.
  log = [];
  env.failNextRename();
  assert.throws(() => env.store.revokeClient(env.a.id), { code: "EIO" });
  assert.deepEqual(log, ["sync file"]);
  assert.deepEqual(fs.readdirSync(env.dir), [FILE]);
});

test("a document that could not be reopened is never saved", t => {
  const env = withClients(t);
  const { store, sta, op } = env;
  // Each value passes its own check and then changes when it is copied.
  const changing = (key, good, bad, reads) => {
    let count = 0;
    return { get [key]() { count += 1; return count > reads ? bad : good; } };
  };
  const withGetter = (values, getter) => Object.defineProperties({ ...values }, Object.getOwnPropertyDescriptors(getter));
  const calls = [];
  store.onChange(ids => calls.push(ids));
  const before = env.text();
  const memory = store.data();
  const band = withGetter({ name: "x", maxHz: 2 }, changing("minHz", 1, -5, 3));
  assert.throws(() => store.setPermission(op.id, sta, { listen: true, bands: [band] }), { code: "VALUE_INVALID" });
  assert.equal(env.text(), before);
  assert.deepEqual(store.data(), memory);
  assert.deepEqual(calls, []);
  assert.deepEqual(env.open().data(), memory);
  const dir = path.join(env.dir, "new");
  const station = withGetter({ name: "Shack", timeZone: "UTC" }, changing("radioId", "main", "a b", 1));
  assert.throws(() => initAccessStore({ dir, agentName: "Agent", station }), { code: "VALUE_INVALID" });
  assert.equal(fs.existsSync(dir), false);
  store.setPermission(op.id, sta, { control: true, radios: ["main"] });
  assert.deepEqual(env.open().data(), store.data());
});

test("getClient and getOperator return copies of one record, without operator personal data", t => {
  const { store, op, a } = withClients(t);
  assert.deepEqual(store.getClient(a.id), a);
  assert.deepEqual(store.getOperator(op.id), { id: op.id, status: "active" });
  store.getClient(a.id).status = "revoked";
  store.getOperator(op.id).status = "revoked";
  assert.deepEqual([store.getClient(a.id).status, store.getOperator(op.id).status], ["active", "active"]);
  const unknown = [
    undefined, null, 0, "", "x", {}, [], [a.id], [op.id], { toString: () => a.id }, "__proto__", "constructor",
    "toString", "length", "0", `${a.id}\n`, "cl_0000000000000000", "op_0000000000000000"
  ];
  for (const id of unknown) assert.deepEqual([store.getClient(id), store.getOperator(id)], [null, null]);
  assert.deepEqual([store.getClient(op.id), store.getOperator(a.id)], [null, null]);
});

test("getClient and getOperator show suspended, revoked and deleted records as such", t => {
  const { store, op, a, b } = withClients(t);
  store.suspendAllClients();
  assert.equal(store.getClient(a.id).status, "suspended");
  store.confirmClient(a.id);
  assert.equal(store.getClient(a.id).status, "active");
  store.revokeClient(a.id);
  assert.deepEqual([store.getClient(a.id).status, store.getClient(b.id).status], ["revoked", "suspended"]);
  store.revokeOperator(op.id);
  assert.deepEqual(store.getOperator(op.id), { id: op.id, status: "revoked" });
  store.deleteOperator(op.id);
  assert.deepEqual(store.getOperator(op.id), { id: op.id, status: "revoked" });
  assert.deepEqual(store.getClient(b.id), { id: b.id, operatorId: op.id, publicKey: KEY_B, status: "revoked" });
});

test("getClient and getOperator are current inside listeners, and unchanged after a failed save", t => {
  const env = withClients(t);
  const { store, op, a } = env;
  const read = () => [store.getClient(a.id).status, store.getOperator(op.id).status];
  const seen = [];
  store.onChange(() => {
    seen.push(read());
    throw new Error("listener");
  });
  store.onChange(() => seen.push(read()));
  env.failNextRename();
  assert.throws(() => store.revokeOperator(op.id), { code: "EIO" });
  assert.deepEqual([read(), seen], [["active", "active"], []]);
  assert.throws(() => store.revokeOperator(op.id), /listener/);
  assert.deepEqual(seen, [["revoked", "revoked"], ["revoked", "revoked"]]);
  assert.deepEqual(read(), ["revoked", "revoked"]);
});

test("record lookups never copy the whole store", t => {
  const { store, op, a } = withClients(t);
  const copied = [];
  const original = globalThis.structuredClone;
  t.mock.method(globalThis, "structuredClone", value => {
    copied.push(value);
    return original(value);
  });
  assert.equal(store.getClient(a.id).id, a.id);
  assert.equal(store.getOperator(op.id).id, op.id);
  assert.equal(store.findClientByKey(KEY_A).id, a.id);
  assert.ok(copied.every(value => value.id === a.id));
  store.data();
  assert.ok(copied.at(-1).clients, "the mock must see a full copy");
});

test("addRadio registers a radio with no permissions, rejects duplicates, bad ids, unknown stations and the limit", t => {
  const env = withClients(t);
  env.store.addRadio(env.sta, "md9600");
  assert.deepEqual(env.store.data().stations[0].radios, ["main", "md9600"]);
  assert.deepEqual(env.json().audit.at(-1), { event: "radio-added", at: T0, stationId: env.sta });
  // The operator's permission covers only "main": the new radio grants nothing, to any client.
  for (const client of [env.a, env.b]) assert.equal(env.store.permissionOf(client.id, env.sta, "md9600"), null);
  assert.deepEqual(env.open().data().stations[0].radios, ["main", "md9600"]);
  assert.throws(() => env.store.addRadio(env.sta, "md9600"), { code: "RADIO_EXISTS" });
  assert.throws(() => env.store.addRadio(env.sta, "main"), { code: "RADIO_EXISTS" });
  for (const bad of ["", "a b", "x".repeat(65), "__proto__", "constructor", 5, null]) assert.throws(() => env.store.addRadio(env.sta, bad), { code: "RADIO_INVALID" }, String(bad));
  assert.throws(() => env.store.addRadio("sta_0000000000000000", "other"), { code: "STATION_NOT_FOUND" });
  for (let i = env.store.data().stations[0].radios.length; i < 32; i += 1) env.store.addRadio(env.sta, `r${i}`);
  assert.throws(() => env.store.addRadio(env.sta, "overflow"), { code: "LIMIT_REACHED" });
  assert.equal(env.store.data().stations[0].radios.length, 32);
});

test("radioResources rejects prototype-like keys, and setRadioResources writes an audit entry", t => {
  const env = setup(t);
  for (const key of ["__proto__", "constructor", "prototype"]) {
    assert.throws(() => env.store.setRadioResources(env.sta, key, { resources: [], isolated: false }), { code: "VALUE_INVALID" }, key);
    assert.throws(() => env.store.radioResources(env.sta, key), { code: "VALUE_INVALID" }, key);
  }
  env.store.setRadioResources(env.sta, "main", { resources: ["ant"], isolated: true });
  const last = env.json().audit.at(-1);
  assert.deepEqual(last, { event: "radio-resources", at: T0, stationId: env.sta });
  assert.deepEqual(Object.keys(env.json().stations[0].radioResources), ["main"]);
});

test("a hand-written file with bad radioResources is damaged, and an old file without the field still loads", t => {
  const env = setup(t);
  const good = env.json();
  assert.equal(Object.hasOwn(good.stations[0], "radioResources"), false);
  assert.deepEqual(env.open().radioResources(env.sta, "main"), { radioId: "main", resources: null, isolated: false });
  const bad = [
    { nope: { resources: [], isolated: false } },
    { main: { resources: Array.from({ length: 17 }, (_, i) => `r${i}`), isolated: false } },
    { main: { resources: ["A B"], isolated: false } },
    { main: { resources: ["a"], isolated: true, extra: 1 } },
    JSON.parse("{\"__proto__\":{\"resources\":[],\"isolated\":false}}"),
    []
  ];
  for (const radioResources of bad) {
    const copy = structuredClone(good);
    copy.stations[0].radioResources = radioResources;
    fs.writeFileSync(env.file, JSON.stringify(copy));
    assert.throws(() => env.open(), { code: "ACCESS_DAMAGED" }, JSON.stringify(radioResources));
  }
});

// ---- per-radio TX settings (remote TX, task 1) ----

const CONFIRMED = Object.freeze({ tot: "2026-01-01T00:00:00.000Z", interlock: "2026-01-01T00:00:00.000Z", noForwarding: "2026-01-01T00:00:00.000Z" });
const enableTx = (store, sta, radio = "main", extra = {}) =>
  store.setRadioTx(sta, radio, { enabled: true, ratedPowerW: 100, confirmations: CONFIRMED, ...extra });

test("tx is disabled by default and an old store loads with TX off", t => {
  const env = setup(t);
  const off = { enabled: false, ratedPowerW: null, confirmations: { tot: null, interlock: null, noForwarding: null } };
  assert.deepEqual(env.store.radioTx(env.sta, "main"), off);
  assert.equal(Object.hasOwn(env.json().stations[0], "radioTx"), false);
  assert.deepEqual(env.open().radioTx(env.sta, "main"), off);
  assert.throws(() => env.store.radioTx(env.sta, "nope"), { code: "VALUE_INVALID" });
  assert.throws(() => env.store.radioTx(env.sta, "__proto__"), { code: "VALUE_INVALID" });
});

test("an old store without transmitRemote loads with it false", t => {
  const env = withClients(t);
  const old = env.json();
  for (const operator of old.operators) for (const permission of operator.permissions) delete permission.transmitRemote;
  fs.writeFileSync(env.file, JSON.stringify(old));
  assert.equal(env.open().permissionOf(env.a.id, env.sta, "main").transmitRemote, false);
});

test("enabling needs rated power and confirmations", t => {
  const env = setup(t);
  const bad = [
    { ratedPowerW: null }, { ratedPowerW: 0 }, { ratedPowerW: -1 }, { ratedPowerW: 10_001 }, { ratedPowerW: NaN },
    { ratedPowerW: Infinity }, { ratedPowerW: "100" },
    { confirmations: { ...CONFIRMED, tot: null } }, { confirmations: { ...CONFIRMED, noForwarding: null } },
    { confirmations: { ...CONFIRMED, tot: "yesterday" } }, { enabled: "true" }
  ];
  for (const extra of bad) assert.throws(() => enableTx(env.store, env.sta, "main", extra), { code: "VALUE_INVALID" }, JSON.stringify(extra));
  assert.equal(env.store.radioTx(env.sta, "main").enabled, false);
  // A lone radio is not in a group, so the interlock is not needed.
  enableTx(env.store, env.sta, "main", { confirmations: { ...CONFIRMED, interlock: null } });
  assert.equal(env.open().radioTx(env.sta, "main").enabled, true);
  assert.equal(env.open().radioTx(env.sta, "main").ratedPowerW, 100);
});

test("remote CW is stored only when allowed, needs TX on and goes away with it", t => {
  const env = setup(t);
  enableTx(env.store, env.sta);
  assert.equal(Object.hasOwn(env.store.radioTx(env.sta, "main"), "cw"), false, "off by default");
  enableTx(env.store, env.sta, "main", { cw: true });
  assert.equal(env.open().radioTx(env.sta, "main").cw, true);
  for (const extra of [{ cw: "yes" }, { cw: 1 }, { cw: true, enabled: false }]) assert.throws(() => enableTx(env.store, env.sta, "main", extra), { code: "VALUE_INVALID" }, JSON.stringify(extra));
  env.store.disableRadioTx(env.sta, "main", "admin");
  enableTx(env.store, env.sta);
  assert.equal(Object.hasOwn(env.open().radioTx(env.sta, "main"), "cw"), false, "each activation decides again");
});

test("a grouped radio also needs the interlock confirmation", t => {
  const env = setup(t);
  env.store.addRadio(env.sta, "second");
  assert.throws(() => enableTx(env.store, env.sta, "main", { confirmations: { ...CONFIRMED, interlock: null } }), { code: "VALUE_INVALID" });
  enableTx(env.store, env.sta, "main");
  env.store.setRadioResources(env.sta, "second", { resources: ["x"], isolated: true });
  env.store.setRadioResources(env.sta, "main", { resources: ["y"], isolated: true });
  enableTx(env.store, env.sta, "main", { confirmations: { ...CONFIRMED, interlock: null } });
});

test("config change switches TX off and leaves a tx-disabled record", t => {
  const env = setup(t);
  enableTx(env.store, env.sta);
  env.store.setRadioResources(env.sta, "main", { resources: ["ant"], isolated: true });
  assert.equal(env.store.radioTx(env.sta, "main").enabled, false);
  assert.deepEqual(env.store.radioTx(env.sta, "main").confirmations, { tot: null, interlock: null, noForwarding: null });
  assert.ok(env.json().audit.some(entry => entry.event === "tx-disabled" && entry.stationId === env.sta));
  enableTx(env.store, env.sta);
  env.store.radioConfigChanged(env.sta, "main");
  assert.equal(env.open().radioTx(env.sta, "main").enabled, false);
});

test("a change of grouping switches off TX of the other radios of the station", t => {
  const env = setup(t);
  env.store.addRadio(env.sta, "second");
  enableTx(env.store, env.sta, "main");
  env.store.setRadioResources(env.sta, "second", { resources: ["x"], isolated: true });
  assert.equal(env.store.radioTx(env.sta, "main").enabled, false);
});

test("disableRadioTx and disableAllTx switch TX off and record it", t => {
  const env = setup(t);
  env.store.addRadio(env.sta, "second");
  enableTx(env.store, env.sta, "main");
  enableTx(env.store, env.sta, "second");
  env.store.disableRadioTx(env.sta, "main", "test");
  assert.equal(env.store.radioTx(env.sta, "main").enabled, false);
  assert.equal(env.store.radioTx(env.sta, "second").enabled, true);
  env.store.disableAllTx("test");
  assert.equal(env.open().radioTx(env.sta, "second").enabled, false);
  assert.equal(env.json().audit.filter(entry => entry.event === "tx-disabled").length, 2);
  assert.throws(() => env.store.disableRadioTx(env.sta, "main", 5), { code: "VALUE_INVALID" });
  assert.throws(() => env.store.disableAllTx(""), { code: "VALUE_INVALID" });
});

test("a withdrawn radio loses TX when it is added back", t => {
  const env = setup(t);
  env.store.addRadio(env.sta, "second");
  enableTx(env.store, env.sta, "second", { confirmations: CONFIRMED });
  env.store.removeRadio(env.sta, "second");
  assert.equal(env.store.data().stations[0].radios.includes("second"), false);
  env.store.addRadio(env.sta, "second");
  assert.equal(env.open().radioTx(env.sta, "second").enabled, false);
  assert.throws(() => env.store.removeRadio(env.sta, "nope"), { code: "VALUE_INVALID" });
});

test("a hand-written file cannot enable TX without its confirmations", t => {
  const env = setup(t);
  enableTx(env.store, env.sta);
  const good = env.json();
  const bad = [
    radioTx => { radioTx.main.confirmations.tot = null; },
    radioTx => { radioTx.main.ratedPowerW = null; },
    radioTx => { radioTx.main.extra = 1; },
    radioTx => { radioTx.nope = radioTx.main; },
    radioTx => { radioTx.main.enabled = "yes"; }
  ];
  for (const change of bad) {
    const copy = structuredClone(good);
    change(copy.stations[0].radioTx);
    fs.writeFileSync(env.file, JSON.stringify(copy));
    assert.throws(() => env.open(), { code: "ACCESS_DAMAGED" });
  }
});

test("transmit needs maxPowerW and transmitRemote defaults to false", t => {
  const { store, sta, op, a } = withClients(t);
  assert.throws(() => store.setPermission(op.id, sta, { transmit: true, bands: ["20m"], radios: ["main"] }), { code: "VALUE_INVALID" });
  assert.throws(() => store.setPermission(op.id, sta, { transmit: true, bands: ["20m"], maxPowerW: null, radios: ["main"] }), { code: "VALUE_INVALID" });
  store.setPermission(op.id, sta, { transmit: true, bands: ["20m"], maxPowerW: 5, radios: ["main"] });
  assert.equal(store.permissionOf(a.id, sta, "main").transmitRemote, false);
  store.setPermission(op.id, sta, { transmit: true, transmitRemote: true, bands: ["20m"], maxPowerW: 5, radios: ["main"] });
  assert.equal(store.permissionOf(a.id, sta, "main").transmitRemote, true);
  assert.throws(() => store.setPermission(op.id, sta, { transmitRemote: "yes", radios: ["main"] }), { code: "VALUE_INVALID" });
});
