"use strict";
// Encrypted backups of the remote station's access data, activation of the multi-operator mode (v2), restore and the
// way back to the old mode (phase 1, task 6). Everything here runs on the station's PC with the agent stopped.
// Backups never contain private keys, the admin PIN, the legacy owner key, guests or relay secrets.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");
const { initAccessStore, parseAccessBytes, normalizeText, normalizeTimeZone, FILE_NAME: ACCESS_FILE } = require("./remote-access.cjs");
const remoteTls = require("./remote-tls.cjs");

const AGENT_FILE = "remote-agent.json";
const STATION_FILE = "remote-station.json";
const GUESTS_FILE = "remote-guests.json";
const ADMIN_FILE = "remote-admin.json";
// The other administrators and their sign-in providers: a new PIN must not bring them back.
const IDENTITY_FILES = ["remote-identities.sqlite", "remote-identities.sqlite-wal", "remote-identities.sqlite-shm", "remote-federation.json"];
const LOCK_FILE = "remote-agent.lock";
const LEGACY_LOCK_FILE = "remote-agent-legacy.lock";
const RESTORE_MARKER = "remote-access.restore";
const EXTENSION = ".radicodex-backup";
const MAGIC = Buffer.from("RADICODEX-BACKUP\n");
const MAX_HEADER = 1024;
const MAX_BACKUP = 16 * 1024 * 1024;
const KDF = Object.freeze({ name: "scrypt", N: 2 ** 17, r: 8, p: 1 });
const MAX_MEM = 256 * 1024 * 1024;
const MIN_PASSWORD = 12;
const MAX_PASSWORD = 1024;
const KINDS = Object.freeze({ legacy: [AGENT_FILE, STATION_FILE], v2: [AGENT_FILE, STATION_FILE, ACCESS_FILE] });
const ACTIVATION_STEPS = Object.freeze(["backup", "identity", "config", "store"]);

// Fixed texts only: no paths, passwords or file contents.
const MESSAGES = Object.freeze({
  BACKUP_INVALID: "The backup is damaged, was changed or the password is wrong",
  BACKUP_KIND: "This backup is for the other access mode",
  PASSWORD_WEAK: "The backup password needs at least 12 characters",
  AGENT_RUNNING: "Stop the agent first",
  RESTORE_PENDING: "A restore was interrupted: repeat it before starting the agent",
  V2_FILES_EXIST: "The multi-operator mode is already set up here",
  NOT_V2: "The multi-operator mode is not active here",
  CONFIG_DAMAGED: "The agent configuration is damaged and was left untouched",
  VALUE_INVALID: "Invalid value",
  STOPPED: "Stopped on purpose (test)"
});
const backupError = code => Object.assign(new Error(MESSAGES[code]), { code });
const check = (condition, code = "VALUE_INVALID") => { if (!condition) throw backupError(code); };
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function checkPassword(password) {
  check(typeof password === "string" && [...password].length >= MIN_PASSWORD, "PASSWORD_WEAK");
  check(password.length <= MAX_PASSWORD);
}

function deriveKey(password, salt) {
  return crypto.scryptSync(password.normalize("NFC"), salt, 32, { N: KDF.N, r: KDF.r, p: KDF.p, maxmem: MAX_MEM });
}

// The same key without blocking the event loop, for a backup made while the agent runs.
function deriveKeyAsync(password, salt) {
  return new Promise((resolve, reject) => crypto.scrypt(password.normalize("NFC"), salt, 32, { N: KDF.N, r: KDF.r, p: KDF.p, maxmem: MAX_MEM },
    (error, key) => (error ? reject(error) : resolve(key))));
}

// ---- files of the configuration folder ----

function readOptional(dir, name) {
  try {
    return fs.readFileSync(path.join(dir, name));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

const exists = (dir, name) => fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false }) !== undefined;

function readJsonFile(dir, name) {
  const bytes = readOptional(dir, name);
  if (bytes === null) return null;
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    check(isObject(value));
    return value;
  } catch {
    throw backupError("CONFIG_DAMAGED");
  }
}

const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

// The legacy owner key and the relay secret are credentials of the old mode: they are never copied.
function withoutSecrets(name, value) {
  const copy = structuredClone(value);
  if (name === AGENT_FILE) delete copy.token;
  delete copy.relay;
  return copy;
}

function writeNew(file, bytes) {
  writeAtomic(file, bytes, publishExclusive());
}

function replaceFile(file, bytes) {
  writeAtomic(file, bytes, fs.renameSync);
}

// ---- agent lock (v2 only): remote-agent.lock holds the PID of the running agent ----

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function lockOwner(dir, name = LOCK_FILE) {
  const bytes = readOptional(dir, name);
  if (bytes === null) return null;
  const pid = Number(bytes.toString("utf8").trim());
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
}

function agentRunning(dir, { alive = processAlive } = {}) {
  for (const name of [LOCK_FILE, LEGACY_LOCK_FILE]) {
    const pid = lockOwner(dir, name);
    if (pid !== null && alive(pid)) return true;
  }
  return false;
}

// Old-mode agents only mark themselves so that activating or restoring from another process is refused while one runs.
// The mark never refuses a start: the old mode behaves as before. It never throws.
function markLegacyRunning(dir, { pid = process.pid } = {}) {
  const file = path.join(dir, LEGACY_LOCK_FILE);
  try {
    if (!fs.existsSync(dir)) return () => {};
    replaceFile(file, Buffer.from(`${pid}\n`));
  } catch { return () => {}; }
  return function releaseMark() {
    try {
      if (lockOwner(dir, LEGACY_LOCK_FILE) === pid) fs.rmSync(file, { force: true });
    } catch { /* a mark of a dead process is ignored */ }
  };
}

// Taken by a v2 agent when it starts. A lock whose process is gone is replaced; a live one is never removed.
function acquireLock(dir, { pid = process.pid, alive = processAlive } = {}) {
  check(!exists(dir, RESTORE_MARKER), "RESTORE_PENDING");
  const file = path.join(dir, LOCK_FILE);
  const bytes = Buffer.from(`${pid}\n`);
  try {
    writeNew(file, bytes);
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
    const owner = lockOwner(dir);
    if (owner !== null && owner !== pid && alive(owner)) throw backupError("AGENT_RUNNING");
    replaceFile(file, bytes);
  }
  return function releaseLock() {
    try {
      if (lockOwner(dir) === pid) fs.rmSync(file, { force: true });
    } catch { /* a lock left behind is replaced at the next start */ }
  };
}

function checkStopped(dir, options) {
  check(!agentRunning(dir, options), "AGENT_RUNNING");
}

// ---- backup format ----
// MAGIC, one line of JSON header, then AES-256-GCM ciphertext and its 16-byte tag. MAGIC and the header line are the
// authenticated data, so the kind, the date and the parameters cannot be changed either.

function encode(kind, files, password, { now = Date.now, randomBytes = crypto.randomBytes, salt = randomBytes(16), key } = {}) {
  checkPassword(password);
  const iv = randomBytes(12);
  const header = { v: 1, kind, createdAt: new Date(now()).toISOString(), kdf: KDF, salt: salt.toString("base64"), iv: iv.toString("base64") };
  const head = Buffer.concat([MAGIC, Buffer.from(`${JSON.stringify(header)}\n`)]);
  const cipher = crypto.createCipheriv("aes-256-gcm", key ?? deriveKey(password, salt), iv);
  cipher.setAAD(head);
  const plain = Buffer.from(JSON.stringify({ kind, files }));
  const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  return Buffer.concat([head, body]);
}

function decodeHeader(buffer) {
  check(Buffer.isBuffer(buffer) && buffer.length > MAGIC.length && buffer.length <= MAX_BACKUP, "BACKUP_INVALID");
  check(buffer.subarray(0, MAGIC.length).equals(MAGIC), "BACKUP_INVALID");
  const end = buffer.indexOf(0x0a, MAGIC.length);
  check(end > MAGIC.length && end - MAGIC.length <= MAX_HEADER, "BACKUP_INVALID");
  let header;
  try { header = JSON.parse(buffer.subarray(MAGIC.length, end).toString("utf8")); } catch { header = null; }
  check(isObject(header) && Object.keys(header).length === 6 && header.v === 1 && Object.hasOwn(KINDS, header.kind), "BACKUP_INVALID");
  // Fixed parameters: a backup cannot ask for more memory or time than these. deriveKey never reads the header, so
  // this check is a second guard; the authenticated header already refuses any change.
  check(isObject(header.kdf) && JSON.stringify(header.kdf) === JSON.stringify(KDF), "BACKUP_INVALID");
  check(typeof header.createdAt === "string" && typeof header.salt === "string" && typeof header.iv === "string", "BACKUP_INVALID");
  const salt = Buffer.from(header.salt, "base64");
  const iv = Buffer.from(header.iv, "base64");
  check(salt.length === 16 && iv.length === 12 && salt.toString("base64") === header.salt && iv.toString("base64") === header.iv, "BACKUP_INVALID");
  return { header, salt, iv, head: buffer.subarray(0, end + 1), body: buffer.subarray(end + 1) };
}

function readBackup(buffer, password) {
  check(typeof password === "string" && password.length <= MAX_PASSWORD, "BACKUP_INVALID");
  const { header, salt, iv, head, body } = decodeHeader(buffer);
  check(body.length > 16, "BACKUP_INVALID");
  let plain;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(password, salt), iv);
    decipher.setAAD(head);
    decipher.setAuthTag(body.subarray(body.length - 16));
    plain = Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]);
  } catch {
    throw backupError("BACKUP_INVALID");
  }
  let content;
  try { content = JSON.parse(plain.toString("utf8")); } catch { content = null; }
  check(isObject(content) && content.kind === header.kind && isObject(content.files), "BACKUP_INVALID");
  const allowed = KINDS[header.kind];
  for (const [name, text] of Object.entries(content.files)) check(allowed.includes(name) && typeof text === "string", "BACKUP_INVALID");
  check(typeof content.files[AGENT_FILE] === "string", "BACKUP_INVALID");
  if (header.kind === "v2") check(typeof content.files[ACCESS_FILE] === "string", "BACKUP_INVALID");
  return { kind: header.kind, createdAt: header.createdAt, files: content.files };
}

function currentKind(dir) {
  const config = readJsonFile(dir, AGENT_FILE) ?? {};
  return config.accessMode === "v2" ? "v2" : "legacy";
}

function backupFiles(dir, password) {
  checkPassword(password);
  const kind = currentKind(dir);
  const files = {};
  for (const name of [AGENT_FILE, STATION_FILE]) {
    const value = readJsonFile(dir, name);
    if (value !== null) files[name] = JSON.stringify(withoutSecrets(name, value), null, 2);
    else if (name === AGENT_FILE) files[name] = "{}";
  }
  if (kind === "v2") {
    const bytes = readOptional(dir, ACCESS_FILE);
    check(bytes !== null, "NOT_V2");
    parseAccessBytes(bytes);
    files[ACCESS_FILE] = bytes.toString("utf8");
  }
  return { kind, files };
}

function createBackup({ dir, password, now, randomBytes }) {
  const { kind, files } = backupFiles(dir, password);
  return encode(kind, files, password, { now, randomBytes });
}

// For the admin page while the agent runs: scrypt in the thread pool, so the watchdog and the audio keep their pace.
async function createBackupAsync({ dir, password, now, randomBytes = crypto.randomBytes }) {
  const { kind, files } = backupFiles(dir, password);
  const salt = randomBytes(16);
  const key = await deriveKeyAsync(password, salt);
  return { kind, buffer: encode(kind, files, password, { now, randomBytes, salt, key }) };
}

// A new file next to the configuration; an existing backup is never replaced.
function saveBackup(dir, kind, buffer, { now = Date.now, randomBytes = crypto.randomBytes } = {}) {
  const stamp = new Date(now()).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const file = path.join(dir, `radicodex-${kind}-${stamp}-${randomBytes(3).toString("hex")}${EXTENSION}`);
  writeNew(file, buffer);
  return file;
}

// ---- activation: copy, key, configuration, store, in this order ----

// What can be checked before stopping anything: the page calls this before it stops the station.
function checkActivation({ dir, password, callsign, lanInterface, radioId, agentName, stationName, timeZone }) {
  checkPassword(password);
  // The same checks as initAccessStore, so a typo cannot stop the station halfway through the activation.
  normalizeText(agentName);
  normalizeText(stationName);
  normalizeTimeZone(timeZone);
  check(typeof lanInterface === "string" && lanInterface.length > 0 && lanInterface.length <= 64);
  check(typeof callsign === "string" && /^[A-Za-z0-9/]{3,16}$/.test(callsign));
  check(typeof radioId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(radioId));
  check(!exists(dir, RESTORE_MARKER), "RESTORE_PENDING");
  check(!exists(dir, ACCESS_FILE) && currentKind(dir) === "legacy", "V2_FILES_EXIST");
}

function activate({ dir, password, agentName, callsign, stationName, timeZone, lanInterface, radioId, failAfter, now, randomBytes, alive }) {
  checkActivation({ dir, password, callsign, lanInterface, radioId, agentName, stationName, timeZone });
  check(failAfter === undefined || ACTIVATION_STEPS.includes(failAfter));
  checkStopped(dir, { alive });
  check(!exists(dir, RESTORE_MARKER), "RESTORE_PENDING");
  check(!exists(dir, ACCESS_FILE) && currentKind(dir) === "legacy", "V2_FILES_EXIST");
  const stop = step => { if (failAfter === step) throw backupError("STOPPED"); };

  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const backupFile = saveBackup(dir, "legacy", createBackup({ dir, password, now, randomBytes }), { now, randomBytes });
  stop("backup");
  remoteTls.ensureStable(dir, { create: true });
  stop("identity");
  const stored = readJsonFile(dir, AGENT_FILE) ?? {};
  const config = withoutSecrets(AGENT_FILE, stored);
  Object.assign(config, { accessMode: "v2", txEnabled: false, lanInterface, callsign: callsign.toUpperCase(), radioId, listenLive: { enabled: false } });
  replaceFile(path.join(dir, AGENT_FILE), jsonBytes(config));
  // Guests of the old mode lose their access, and they must not come back if the old mode is restored later.
  if (exists(dir, GUESTS_FILE)) disable(dir, GUESTS_FILE, now);
  stop("config");
  initAccessStore({ dir, agentName, station: { name: stationName, timeZone, radioId } });
  stop("store");
  return { backupFile };
}

// Moves a file aside as NAME.STAMP.disabled, never over another file.
function disable(dir, name, now = Date.now) {
  const stamp = new Date(now()).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const target = path.join(dir, `${name}.${stamp}${attempt ? `-${attempt}` : ""}.disabled`);
    try {
      fs.linkSync(path.join(dir, name), target);
    } catch (error) {
      if (error?.code === "EEXIST") continue;
      throw error;
    }
    fs.rmSync(path.join(dir, name));
    return target;
  }
  throw backupError("VALUE_INVALID");
}

// ---- restore of a v2 backup ----

// Revoked and deleted in the current data stay so; every other client waits for the administrator's confirmation.
function mergeRevocations(restored, current) {
  const data = structuredClone(restored);
  const revokedClients = new Set();
  const revokedKeys = new Set();
  const revokedOperators = new Map();
  if (current) {
    for (const client of current.clients) if (client.status === "revoked") { revokedClients.add(client.id); revokedKeys.add(client.publicKey); }
    for (const operator of current.operators) if (operator.status === "revoked") revokedOperators.set(operator.id, operator.deleted === true);
  }
  data.operators = data.operators.map(operator => {
    if (!revokedOperators.has(operator.id)) return operator;
    return revokedOperators.get(operator.id) ? { id: operator.id, status: "revoked", deleted: true } : { ...operator, status: "revoked" };
  });
  // A revocation made after the backup also holds: an operator or a key revoked now and missing from the backup
  // comes back revoked, so a lost phone cannot enrol again with a new invitation.
  if (current) {
    const known = new Set(data.operators.map(operator => operator.id));
    for (const operator of current.operators) {
      if (operator.status === "revoked" && !known.has(operator.id)) { data.operators.push({ id: operator.id, status: "revoked", deleted: true }); known.add(operator.id); }
    }
    const clientIds = new Set(data.clients.map(client => client.id));
    const clientKeys = new Set(data.clients.map(client => client.publicKey));
    for (const client of current.clients) {
      if (client.status !== "revoked" || clientIds.has(client.id) || clientKeys.has(client.publicKey)) continue;
      if (!known.has(client.operatorId)) { data.operators.push({ id: client.operatorId, status: "revoked", deleted: true }); known.add(client.operatorId); }
      // The label goes only where the operator is deleted; the pass below removes it there.
      data.clients.push({ ...client, status: "revoked" });
    }
  }
  const deleted = new Set(data.operators.filter(operator => operator.deleted === true).map(operator => operator.id));
  data.clients = data.clients.map(client => {
    const operatorGone = revokedOperators.has(client.operatorId);
    if (revokedClients.has(client.id) || revokedKeys.has(client.publicKey) || operatorGone || client.status === "revoked") {
      const { label, ...rest } = client;
      return deleted.has(client.operatorId) ? { ...rest, status: "revoked" } : { ...client, status: "revoked" };
    }
    return { ...client, status: "suspended" };
  });
  return data;
}

function restore({ dir, file, password, alive }) {
  checkStopped(dir, { alive });
  const backup = readBackup(fs.readFileSync(file), password);
  check(backup.kind === "v2", "BACKUP_KIND");
  const restored = parseAccessBytes(Buffer.from(backup.files[ACCESS_FILE]));
  let current = null;
  const currentBytes = readOptional(dir, ACCESS_FILE);
  // A damaged current store cannot say who was revoked; every client of the backup is suspended anyway.
  if (currentBytes !== null) { try { current = parseAccessBytes(currentBytes); } catch { current = null; } }
  // No backup can bring a permission to transmit or an enabled radio: TX is opened only by the administrator on this PC.
  const merged = mergeRevocations(restored, current);
  for (const operator of merged.operators) {
    if (operator.deleted === true) continue;
    for (const permission of operator.permissions) {
      permission.transmit = false;
      permission.transmitRemote = false;
    }
  }
  for (const station of merged.stations) delete station.radioTx;
  // The sealed relay secret is useless without this PC's key file: the relay is set again by the administrator.
  delete merged.relay;
  const accessBytes = jsonBytes(merged);
  parseAccessBytes(accessBytes);
  let config;
  try { config = JSON.parse(backup.files[AGENT_FILE]); } catch { config = null; }
  check(isObject(config), "BACKUP_INVALID");
  const agentBytes = jsonBytes({ ...withoutSecrets(AGENT_FILE, config), accessMode: "v2", txEnabled: false, listenLive: { enabled: false } });
  let stationBytes = null;
  if (typeof backup.files[STATION_FILE] === "string") {
    let station;
    try { station = JSON.parse(backup.files[STATION_FILE]); } catch { station = null; }
    check(isObject(station), "BACKUP_INVALID");
    stationBytes = jsonBytes(withoutSecrets(STATION_FILE, station));
  }
  // Everything is ready and checked. While the marker exists, the agent does not start.
  replaceFile(path.join(dir, RESTORE_MARKER), Buffer.from("restore\n"));
  replaceFile(path.join(dir, AGENT_FILE), agentBytes);
  if (stationBytes) replaceFile(path.join(dir, STATION_FILE), stationBytes);
  replaceFile(path.join(dir, ACCESS_FILE), accessBytes);
  // Another PC has no identity: it gets a new one, and every client pairs again.
  remoteTls.ensureStable(dir, { create: true });
  fs.rmSync(path.join(dir, RESTORE_MARKER), { force: true });
}

// ---- new agent identity ----

// The old key is moved aside and every client, pinned to it, has to pair again. Run again if it stops halfway.
function renewIdentity({ dir, now, alive }) {
  checkStopped(dir, { alive });
  check(!exists(dir, RESTORE_MARKER), "RESTORE_PENDING");
  check(currentKind(dir) === "v2", "NOT_V2");
  if (exists(dir, remoteTls.STABLE_FILE_NAME)) disable(dir, remoteTls.STABLE_FILE_NAME, now);
  return { spki: remoteTls.ensureStable(dir, { create: true }).spki };
}

// ---- back to the old mode from the activation backup ----

function leaveV2({ dir, file, password, now, randomBytes = crypto.randomBytes, alive }) {
  checkStopped(dir, { alive });
  check(currentKind(dir) === "v2" || exists(dir, ACCESS_FILE), "NOT_V2");
  const backup = readBackup(fs.readFileSync(file), password);
  check(backup.kind === "legacy", "BACKUP_KIND");
  let config;
  try { config = JSON.parse(backup.files[AGENT_FILE]); } catch { config = null; }
  check(isObject(config), "BACKUP_INVALID");
  const legacy = withoutSecrets(AGENT_FILE, config);
  delete legacy.accessMode;
  delete legacy.lanInterface;
  // A new owner key: the old one is not in the backup, and guests are not brought back.
  Object.assign(legacy, { token: randomBytes(32).toString("base64url"), txEnabled: false });
  let stationBytes = null;
  if (typeof backup.files[STATION_FILE] === "string") {
    let station;
    try { station = JSON.parse(backup.files[STATION_FILE]); } catch { station = null; }
    check(isObject(station), "BACKUP_INVALID");
    stationBytes = jsonBytes(withoutSecrets(STATION_FILE, station));
  }
  const moved = [];
  for (const name of [ACCESS_FILE, remoteTls.STABLE_FILE_NAME, ADMIN_FILE, ...IDENTITY_FILES, GUESTS_FILE, AGENT_FILE, ...(stationBytes ? [STATION_FILE] : [])]) {
    if (exists(dir, name)) moved.push(disable(dir, name, now));
  }
  writeNew(path.join(dir, AGENT_FILE), jsonBytes(legacy));
  if (stationBytes) writeNew(path.join(dir, STATION_FILE), stationBytes);
  return { disabled: moved };
}

module.exports = {
  createBackupAsync, checkActivation,
  createBackup, readBackup, saveBackup, activate, restore, renewIdentity, leaveV2, acquireLock, agentRunning, mergeRevocations,
  LOCK_FILE, LEGACY_LOCK_FILE, markLegacyRunning, RESTORE_MARKER, EXTENSION, KDF, MIN_PASSWORD, ACTIVATION_STEPS
};
