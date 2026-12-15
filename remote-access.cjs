"use strict";
// Access store for the multi-operator station (v2): stations, operators, their clients, permissions and a
// pseudonymous audit log. Everything is denied by default, and a missing or damaged file is always an error.
// shortcut: one store instance per folder (changes made by another one are not seen), reload before saving if that changes.
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");
const { normalizeBands } = require("./remote-ops.cjs");
const { groupsOf } = require("./remote-resources.cjs");

const FILE_NAME = "remote-access.json";
const AUDIT_RETENTION_MS = 365 * 86_400_000;
// Revoked clients and deleted operators count too, because their keys and IDs stay reserved.
const LIMITS = Object.freeze({ stations: 32, radios: 32, operators: 500, clients: 1000, audit: 10_000, radioResources: 16 });
const FLAGS = Object.freeze(["listen", "reserve", "control", "transmit", "transmitRemote"]);
const PERMISSION_KEYS = Object.freeze([...FLAGS, "bands", "maxPowerW", "radios", "controlRadios"]);
// 91 bytes of DER as base64url.
const P256_SPKI_TEXT = /^[A-Za-z0-9_-]{122}$/;
// SPKI header for P-256 plus 0x04, the uncompressed point marker.
const P256_SPKI_PREFIX = Buffer.from("3059301306072a8648ce3d020106082a8648ce3d03010703420004", "hex");

// Messages are fixed texts: they never include values, so they cannot leak personal data or keys.
const MESSAGES = Object.freeze({
  ACCESS_MISSING: "The access store does not exist",
  ACCESS_DAMAGED: "The access store is damaged and was left untouched",
  ACCESS_EXISTS: "The access store already exists",
  VALUE_INVALID: "Invalid value",
  KEY_INVALID: "The public key is not a valid P-256 key",
  KEY_IN_USE: "The public key is already registered",
  OPERATOR_NOT_FOUND: "The operator does not exist",
  OPERATOR_REVOKED: "The operator is revoked",
  CLIENT_NOT_FOUND: "The client does not exist",
  CLIENT_REVOKED: "The client is revoked",
  CLIENT_NOT_SUSPENDED: "The client is not suspended",
  STATION_NOT_FOUND: "The station does not exist",
  RADIO_INVALID: "The radio identifier is not valid",
  RADIO_EXISTS: "The radio is already registered",
  LIMIT_REACHED: "The access store has reached its limit",
  ID_UNAVAILABLE: "A new identifier could not be created"
});

const accessError = code => Object.assign(new Error(MESSAGES[code]), { code });

function check(condition, code = "VALUE_INVALID") {
  if (!condition) throw accessError(code);
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const hasOnly = (value, keys) => isObject(value) && Object.keys(value).every(key => keys.includes(key));
const hasExactly = (value, keys) => hasOnly(value, keys) && Object.keys(value).length === keys.length;
const isUnique = list => new Set(list).size === list.length;
const isList = (value, limit) => Array.isArray(value) && value.length <= limit;
const matches = (value, pattern) => typeof value === "string" && pattern.test(value);
const isId = (prefix, value) => matches(value, /^[a-z]+_[0-9a-f]{16}$/) && value.startsWith(`${prefix}_`);
const isRadioId = value => matches(value, /^[A-Za-z0-9_-]{1,64}$/) && !(value in Object.prototype);
const isEvent = value => matches(value, /^[a-z0-9-]{1,40}$/);
const isTime = value => Number.isSafeInteger(value) && value >= 0;
// Extra detail a TX log entry may carry; the values come from the central, never straight from a client.
const AUDIT_DETAIL = Object.freeze({
  radioId: isRadioId,
  entry: value => value === "lan" || value === "relay",
  band: value => matches(value, /^[\w .-]{1,16}$/),
  mode: value => matches(value, /^[\w .+-]{1,16}$/)
});
const AUDIT_DETAIL_KEYS = Object.keys(AUDIT_DETAIL);

// Bidirectional controls, line separators and lone surrogates are refused too: labels come from remote devices.
function normalizeText(value) {
  check(typeof value === "string");
  const text = value.trim();
  check(/^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]{1,40}$/u.test(text));
  return text;
}

// Same rule as loadConfig in remote-agent.cjs.
function normalizeCallsign(value) {
  check(matches(value, /^[A-Za-z0-9/]{3,16}$/));
  return value.toUpperCase();
}

function normalizeTimeZone(value) {
  // Intl also accepts UTC offsets such as "+01:00", which are not IANA zones.
  check(matches(value, /^[A-Za-z][\w+/-]{0,63}$/));
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    throw accessError("VALUE_INVALID");
  }
  return value;
}

function normalizePermission(value, station) {
  check(hasOnly(value, PERMISSION_KEYS));
  const permission = {};
  for (const flag of FLAGS) {
    const allowed = value[flag] === undefined ? false : value[flag];
    check(typeof allowed === "boolean");
    permission[flag] = allowed;
  }
  const bands = normalizeBands(value.bands);
  check(bands !== null);
  const maxPowerW = value.maxPowerW ?? null;
  check(maxPowerW === null || (Number.isFinite(maxPowerW) && maxPowerW > 0 && maxPowerW <= 10_000));
  const list = value.radios === undefined ? [] : value.radios;
  check(isList(list, LIMITS.radios));
  // Copied before checking: every() skips the holes of a sparse array, and the copy turns them into undefined.
  const radios = [...list];
  check(isUnique(radios) && radios.every(id => station.radios.includes(id)));
  if (Object.hasOwn(value, "controlRadios")) {
    check(isList(value.controlRadios, LIMITS.radios));
    const controlRadios = [...value.controlRadios];
    check(isUnique(controlRadios) && controlRadios.every(id => radios.includes(id)));
    check(permission.listen && permission.control && !permission.transmit && !permission.transmitRemote && !permission.reserve);
    return { ...permission, bands, maxPowerW, radios, controlRadios };
  }
  return { ...permission, bands, maxPowerW, radios };
}

// OpenSSL also reads compressed and hybrid points and writes them back unchanged, so besides the round trip only the
// uncompressed form is accepted: each key has exactly one valid text.
// `isolated: true` is the administrator's confirmation that the list is complete, so it needs a list.
const RESERVED_KEYS = Object.freeze(["__proto__", "constructor", "prototype"]);
const isResourceKey = key => !RESERVED_KEYS.includes(key) && !(key in Object.prototype);

function normalizeRadioResources(value) {
  check(hasExactly(value, ["resources", "isolated"]) && typeof value.isolated === "boolean");
  if (value.resources === null) {
    check(!value.isolated);
    return { resources: null, isolated: false };
  }
  check(isList(value.resources, LIMITS.radioResources) && isUnique(value.resources));
  check(value.resources.every(resource => matches(resource, /^[a-z0-9-]{1,32}$/)));
  return { resources: [...value.resources], isolated: value.isolated };
}

const TX_CONFIRMATIONS = Object.freeze(["tot", "interlock", "noForwarding"]);
const NO_TX = Object.freeze({ enabled: false, ratedPowerW: null, confirmations: Object.freeze({ tot: null, interlock: null, noForwarding: null }) });
const isIsoTime = value => matches(value, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

// Enabled TX always carries its rated power and the confirmations that do not depend on the group. The interlock
// confirmation depends on the radio's group, so setRadioTx checks it.
function normalizeRadioTx(value) {
  check(isObject(value) && hasOnly(value, ["enabled", "ratedPowerW", "confirmations"]) && typeof value.enabled === "boolean");
  const ratedPowerW = value.ratedPowerW ?? null;
  check(ratedPowerW === null || (Number.isFinite(ratedPowerW) && ratedPowerW > 0 && ratedPowerW <= 10_000));
  const given = value.confirmations ?? {};
  check(hasOnly(given, TX_CONFIRMATIONS));
  const confirmations = {};
  for (const key of TX_CONFIRMATIONS) {
    const stamp = given[key] ?? null;
    check(stamp === null || isIsoTime(stamp));
    confirmations[key] = stamp;
  }
  if (value.enabled) check(ratedPowerW !== null && confirmations.tot !== null && confirmations.noForwarding !== null);
  return { enabled: value.enabled, ratedPowerW, confirmations };
}

// Files written before remote TX have no transmitRemote: they load as "not granted".
function migrate(data) {
  if (!isObject(data) || !Array.isArray(data.operators)) return;
  for (const operator of data.operators) {
    if (!isObject(operator) || !Array.isArray(operator.permissions)) continue;
    for (const permission of operator.permissions) {
      if (isObject(permission) && !Object.hasOwn(permission, "transmitRemote")) permission.transmitRemote = false;
    }
  }
}

function normalizePublicKey(text) {
  if (!matches(text, P256_SPKI_TEXT)) throw accessError("KEY_INVALID");
  try {
    const der = Buffer.from(text, "base64url");
    if (der.toString("base64url") === text && der.subarray(0, P256_SPKI_PREFIX.length).equals(P256_SPKI_PREFIX)) {
      const key = crypto.createPublicKey({ key: der, type: "spki", format: "der" });
      if (key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1" &&
        key.export({ type: "spki", format: "der" }).equals(der)) return text;
    }
  } catch { /* reported below without details */ }
  throw accessError("KEY_INVALID");
}

// Deleted operators keep only { id, status, deleted } and their clients lose the label.
// `validKeys` holds keys that were already checked: parsing every key again on each save would block the agent.
const ACCESS_KEYS = ["version", "active", "agentId", "agentName", "stations", "operators", "clients", "audit"];
const RELAY_SECRET = /^[A-Za-z0-9._~+/=-]{16,128}$/;
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

// Relay address: IPv4 or hostname, with an optional port 1-65535. Returns the lower-case form, or throws.
function normalizeRelayAddress(value) {
  check(typeof value === "string");
  const match = /^([^:\s]+)(?::(0|[1-9][0-9]{0,4}))?$/.exec(value.trim().toLowerCase());
  check(match, "RELAY_ADDRESS_INVALID");
  const [, host, port] = match;
  const numeric = /^[0-9.]+$/.test(host);
  check(numeric ? net.isIPv4(host) : HOSTNAME.test(host), "RELAY_ADDRESS_INVALID");
  check(port === undefined || (Number(port) >= 1 && Number(port) <= 65535), "RELAY_ADDRESS_INVALID");
  return port === undefined ? host : `${host}:${port}`;
}

function validate(data, validKeys) {
  check(hasOnly(data, [...ACCESS_KEYS, "relay"]) && ACCESS_KEYS.every(key => Object.hasOwn(data, key)));
  if (Object.hasOwn(data, "relay")) {
    check(hasExactly(data.relay, ["address", "sealed"]) && normalizeRelayAddress(data.relay.address) === data.relay.address);
    check(typeof data.relay.sealed === "string" && /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,400}$/.test(data.relay.sealed));
  }
  check(data.version === 2 && data.active === true && isId("agt", data.agentId));
  check(normalizeText(data.agentName) === data.agentName);
  for (const name of ["stations", "operators", "clients", "audit"]) check(isList(data[name], LIMITS[name]));

  const stations = new Map();
  for (const station of data.stations) {
    check(hasOnly(station, ["id", "name", "timeZone", "radios", "radioResources", "radioTx"]));
    check(["id", "name", "timeZone", "radios"].every(key => Object.hasOwn(station, key)));
    check(isId("sta", station.id) && !stations.has(station.id));
    check(normalizeText(station.name) === station.name);
    normalizeTimeZone(station.timeZone);
    check(isList(station.radios, LIMITS.radios) && isUnique(station.radios) && station.radios.every(isRadioId));
    if (Object.hasOwn(station, "radioResources")) {
      check(isObject(station.radioResources));
      for (const [radioId, value] of Object.entries(station.radioResources)) {
        check(isResourceKey(radioId) && station.radios.includes(radioId) && isDeepStrictEqual(normalizeRadioResources(value), value));
      }
    }
    if (Object.hasOwn(station, "radioTx")) {
      check(isObject(station.radioTx));
      for (const [radioId, value] of Object.entries(station.radioTx)) {
        check(isResourceKey(radioId) && station.radios.includes(radioId) && isDeepStrictEqual(normalizeRadioTx(value), value));
      }
    }
    stations.set(station.id, station);
  }
  check(stations.size > 0);

  const operators = new Map();
  for (const operator of data.operators) {
    check(isObject(operator) && isId("op", operator.id) && !operators.has(operator.id));
    operators.set(operator.id, operator);
    if (Object.hasOwn(operator, "deleted")) {
      check(hasExactly(operator, ["id", "status", "deleted"]) && operator.deleted === true && operator.status === "revoked");
      continue;
    }
    check(hasExactly(operator, ["id", "status", "callsign", "name", "permissions"]));
    check(["active", "revoked"].includes(operator.status));
    check(normalizeCallsign(operator.callsign) === operator.callsign);
    check(operator.name === null || normalizeText(operator.name) === operator.name);
    check(isList(operator.permissions, LIMITS.stations) && operator.permissions.every(isObject));
    check(isUnique(operator.permissions.map(permission => permission.stationId)));
    for (const { stationId, ...permission } of operator.permissions) {
      check(stations.has(stationId) && isDeepStrictEqual(normalizePermission(permission, stations.get(stationId)), permission));
    }
  }

  const clients = new Map();
  for (const client of data.clients) {
    check(isObject(client) && isId("cl", client.id) && !clients.has(client.id) && operators.has(client.operatorId));
    clients.set(client.id, client);
    if (!validKeys.has(client.publicKey)) normalizePublicKey(client.publicKey);
    const operator = operators.get(client.operatorId);
    check(operator.status === "active" || client.status === "revoked");
    if (operator.deleted) {
      check(hasExactly(client, ["id", "operatorId", "publicKey", "status"]));
      continue;
    }
    check(hasExactly(client, ["id", "operatorId", "publicKey", "label", "status"]));
    check(["active", "suspended", "revoked"].includes(client.status) && normalizeText(client.label) === client.label);
  }
  check(isUnique(data.clients.map(client => client.publicKey)));

  for (const entry of data.audit) {
    check(hasOnly(entry, ["event", "at", "operatorId", "clientId", "stationId", ...AUDIT_DETAIL_KEYS]) && isEvent(entry.event) && isTime(entry.at));
    for (const key of AUDIT_DETAIL_KEYS) check(!Object.hasOwn(entry, key) || AUDIT_DETAIL[key](entry[key]));
    check(!Object.hasOwn(entry, "operatorId") || operators.has(entry.operatorId));
    check(!Object.hasOwn(entry, "clientId") || clients.has(entry.clientId));
    check(!Object.hasOwn(entry, "stationId") || stations.has(entry.stationId));
  }
}

function parse(bytes, code, validKeys = new Set()) {
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
    migrate(data);
    validate(data, validKeys);
    return data;
  } catch {
    // The original error is dropped on purpose: JSON.parse quotes the file's content.
    throw accessError(code);
  }
}

function load(file, fsImpl) {
  let bytes;
  try {
    bytes = fsImpl.readFileSync(file);
  } catch (error) {
    if (error?.code === "ENOENT") throw accessError("ACCESS_MISSING");
    throw error;
  }
  return parse(bytes, "ACCESS_DAMAGED");
}

// Returns the bytes to save and the data they contain, after the same checks as when loading.
function prepare(candidate, validKeys) {
  const bytes = Buffer.from(`${JSON.stringify(candidate, null, 2)}\n`);
  return { bytes, data: parse(bytes, "VALUE_INVALID", validKeys) };
}

function newId(prefix, randomBytes, existing = []) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = `${prefix}_${randomBytes(8).toString("hex")}`;
    if (isId(prefix, id) && !existing.some(item => item.id === id)) return id;
  }
  throw accessError("ID_UNAVAILABLE");
}

function initAccessStore({ dir, agentName, station, randomBytes = crypto.randomBytes, fsImpl = fs, platform = process.platform }) {
  check(isObject(station) && isRadioId(station.radioId));
  const data = {
    version: 2, active: true, agentId: newId("agt", randomBytes), agentName: normalizeText(agentName),
    stations: [{
      id: newId("sta", randomBytes), name: normalizeText(station.name),
      timeZone: normalizeTimeZone(station.timeZone), radios: [station.radioId]
    }],
    operators: [], clients: [], audit: []
  };
  const { bytes } = prepare(data);
  fsImpl.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const publish = publishExclusive(fsImpl, platform);
  writeAtomic(path.join(dir, FILE_NAME), bytes, (tmp, file) => {
    try {
      publish(tmp, file);
    } catch (error) {
      throw error?.code === "EEXIST" ? accessError("ACCESS_EXISTS") : error;
    }
  }, fsImpl);
}

function createAccessStore({
  dir, now = Date.now, randomBytes = crypto.randomBytes, fsImpl = fs, auditRetentionMs = AUDIT_RETENTION_MS
}) {
  check(Number.isFinite(auditRetentionMs) && auditRetentionMs > 0);
  const file = path.join(dir, FILE_NAME);
  const listeners = new Set();
  let state = load(file, fsImpl);

  function find(list, id, code) {
    const item = list.find(entry => entry.id === id);
    check(item, code);
    return item;
  }
  const findOperator = (data, id) => find(data.operators, id, "OPERATOR_NOT_FOUND");
  const findClient = (data, id) => find(data.clients, id, "CLIENT_NOT_FOUND");
  const findStation = (data, id) => find(data.stations, id, "STATION_NOT_FOUND");
  const clientsOf = (data, operatorId) => data.clients.filter(client => client.operatorId === operatorId);

  const resourcesOf = (station, radioId) =>
    (Object.hasOwn(station.radioResources ?? {}, radioId) ? station.radioResources[radioId] : { resources: null, isolated: false });
  // Groups as sorted keys per radio: a radio's key changes when its group gains or loses a member.
  function groupKeys(station) {
    const groups = groupsOf(station.radios.map(radioId => ({ radioId, ...resourcesOf(station, radioId) })));
    const keys = new Map();
    for (const members of groups) for (const id of members) keys.set(id, [...members].sort().join("\n"));
    return keys;
  }
  const isGrouped = (station, radioId) => groupKeys(station).get(radioId).includes("\n");
  const txOf = (station, radioId) => (Object.hasOwn(station.radioTx ?? {}, radioId) ? station.radioTx[radioId] : NO_TX);

  // Edits a copy: switches TX off and drops its confirmations, so enabling again needs a fresh confirmation.
  function switchTxOff(next, station, radioIds) {
    for (const radioId of radioIds) {
      if (!Object.hasOwn(station.radioTx ?? {}, radioId)) continue;
      const wasEnabled = station.radioTx[radioId].enabled;
      delete station.radioTx[radioId];
      if (wasEnabled) next.audit.push({ event: "tx-disabled", at: now(), stationId: station.id });
    }
    if (station.radioTx && Object.keys(station.radioTx).length === 0) delete station.radioTx;
  }
  // `change` edits a copy and returns the affected clients. The copy must pass the load checks before it is saved, and
  // memory changes only after that.
  function commit(change) {
    const next = structuredClone(state);
    const clientIds = change(next).map(client => client.id);
    const oldest = now() - auditRetentionMs;
    // Written so that an invalid clock (NaN) keeps every entry.
    next.audit = next.audit.filter(entry => !(entry.at < oldest)).slice(-LIMITS.audit);
    const { bytes, data } = prepare(next, new Set(state.clients.map(client => client.publicKey)));
    writeAtomic(file, bytes, fsImpl.renameSync, fsImpl);
    state = data;
    if (!clientIds.length) return;
    const errors = [];
    for (const { listener } of [...listeners]) {
      try {
        listener([...clientIds]);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw errors[0];
  }

  // The relay secret is sealed with AES-256-GCM under a key file kept next to the store; the store only holds the seal.
  const keyFile = path.join(dir, "relay.key");
  function sealKey(create) {
    try {
      const key = fsImpl.readFileSync(keyFile);
      return key.length === 32 ? key : null;
    } catch (error) {
      if (error?.code !== "ENOENT" || !create) return null;
    }
    const key = randomBytes(32);
    fsImpl.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fsImpl.writeFileSync(keyFile, key, { mode: 0o600, flag: "wx" });
    return key;
  }
  function seal(secret) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", sealKey(true), iv);
    cipher.setAAD(Buffer.from("relay-secret"));
    const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
  }
  function unseal(sealed) {
    try {
      const key = sealKey(false);
      const [, iv, tag, body] = sealed.split(".");
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      decipher.setAAD(Buffer.from("relay-secret"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }

  return {
    data: () => structuredClone(state),

    relay: () => (state.relay ? { address: state.relay.address } : null),

    // For in-process use by the relay link only. Null when no relay is set or the seal cannot be opened.
    relayCredentials() {
      if (!state.relay) return null;
      const secret = unseal(state.relay.sealed);
      return secret === null ? null : { address: state.relay.address, secret };
    },

    setRelay({ address, secret } = {}) {
      const normalized = normalizeRelayAddress(address);
      check(typeof secret === "string" && RELAY_SECRET.test(secret), "RELAY_SECRET_INVALID");
      const relay = { address: normalized, sealed: seal(secret) };
      commit(next => {
        next.relay = relay;
        return [];
      });
    },

    clearRelay() {
      commit(next => {
        delete next.relay;
        return [];
      });
    },

    // Cheap reads of the current state for frequent checks. Both return null for unknown IDs, and their callers must
    // check the status. A linear search is enough for the limits above and needs no index to keep up to date.
    getClient: id => structuredClone(state.clients.find(client => client.id === id) ?? null),

    getOperator(id) {
      const operator = state.operators.find(item => item.id === id);
      return operator ? { id: operator.id, status: operator.status } : null;
    },

    addOperator({ callsign, name } = {}) {
      const operator = {
        id: newId("op", randomBytes, state.operators), status: "active", callsign: normalizeCallsign(callsign),
        name: name === undefined || name === null ? null : normalizeText(name), permissions: []
      };
      check(state.operators.length < LIMITS.operators, "LIMIT_REACHED");
      commit(next => {
        next.operators.push(operator);
        return [];
      });
      return structuredClone(operator);
    },

    revokeOperator(id) {
      commit(next => {
        findOperator(next, id).status = "revoked";
        const clients = clientsOf(next, id);
        for (const client of clients) client.status = "revoked";
        return clients;
      });
    },

    deleteOperator(id) {
      commit(next => {
        next.operators[next.operators.indexOf(findOperator(next, id))] = { id, status: "revoked", deleted: true };
        const clients = clientsOf(next, id);
        for (const client of clients) {
          client.status = "revoked";
          delete client.label;
        }
        return clients;
      });
    },

    setPermission(operatorId, stationId, permission) {
      commit(next => {
        const operator = findOperator(next, operatorId);
        check(operator.status === "active", "OPERATOR_REVOKED");
        const normalized = normalizePermission(permission, findStation(next, stationId));
        // Checked here and not in normalizePermission, so a store saved before this rule still loads.
        check(!normalized.transmit || normalized.maxPowerW !== null);
        operator.permissions = operator.permissions.filter(item => item.stationId !== stationId);
        operator.permissions.push({ stationId, ...normalized });
        return clientsOf(next, operatorId);
      });
    },

    // Missing data means "shares with everyone" (resources: null, isolated: false).
    radioResources(stationId, radioId) {
      const station = findStation(state, stationId);
      check(isResourceKey(radioId) && station.radios.includes(radioId));
      return { radioId, ...structuredClone((isResourceKey(radioId) && Object.hasOwn(station.radioResources ?? {}, radioId) ? station.radioResources[radioId] : { resources: null, isolated: false })) };
    },

    // Admin-only: registers a radio id in a station with no permission for anyone, so every operator is denied until the admin grants it.
    addRadio(stationId, radioId) {
      check(isRadioId(radioId), "RADIO_INVALID");
      commit(next => {
        const station = findStation(next, stationId);
        check(!next.stations.some(other => other.radios.includes(radioId)), "RADIO_EXISTS");
        check(station.radios.length < LIMITS.radios, "LIMIT_REACHED");
        station.radios.push(radioId);
        next.audit.push({ event: "radio-added", at: now(), stationId: station.id });
        return [];
      });
    },

    // Admin-only: nothing but the PC's admin code calls this.
    setRadioResources(stationId, radioId, value) {
      const normalized = normalizeRadioResources(value);
      commit(next => {
        const station = findStation(next, stationId);
        check(isResourceKey(radioId) && station.radios.includes(radioId));
        const before = groupKeys(station);
        station.radioResources = { ...(station.radioResources ?? {}), [radioId]: normalized };
        // The group, and with it the confirmations that were given, may have changed for this radio and for others.
        const after = groupKeys(station);
        switchTxOff(next, station, station.radios.filter(id => id === radioId || before.get(id) !== after.get(id)));
        next.audit.push({ event: "radio-resources", at: now(), stationId: station.id });
        return [];
      });
    },

    radioTx(stationId, radioId) {
      const station = findStation(state, stationId);
      check(isResourceKey(radioId) && station.radios.includes(radioId));
      return structuredClone(txOf(station, radioId));
    },

    // Admin-only: nothing but the PC's admin code calls this.
    setRadioTx(stationId, radioId, value) {
      const normalized = normalizeRadioTx(value);
      commit(next => {
        const station = findStation(next, stationId);
        check(isResourceKey(radioId) && station.radios.includes(radioId));
        if (normalized.enabled) check(normalized.confirmations.interlock !== null || !isGrouped(station, radioId));
        station.radioTx = { ...(station.radioTx ?? {}), [radioId]: normalized };
        next.audit.push({ event: "radio-tx", at: now(), stationId: station.id });
        return [];
      });
    },

    disableRadioTx(stationId, radioId, reason) {
      check(typeof reason === "string" && reason.length > 0);
      commit(next => {
        const station = findStation(next, stationId);
        check(isResourceKey(radioId) && station.radios.includes(radioId));
        switchTxOff(next, station, [radioId]);
        return [];
      });
    },

    disableAllTx(reason) {
      check(typeof reason === "string" && reason.length > 0);
      commit(next => {
        for (const station of next.stations) switchTxOff(next, station, station.radios);
        return [];
      });
    },

    // For every change of a radio's port or model: it must be confirmed again before it can transmit.
    radioConfigChanged(stationId, radioId) {
      commit(next => {
        const station = findStation(next, stationId);
        check(isResourceKey(radioId) && station.radios.includes(radioId));
        switchTxOff(next, station, [radioId]);
        return [];
      });
    },

    // Admin-only: the radio and everything configured for it are removed, so adding it back starts with TX off.
    removeRadio(stationId, radioId) {
      commit(next => {
        const station = findStation(next, stationId);
        check(isResourceKey(radioId) && station.radios.includes(radioId));
        switchTxOff(next, station, [radioId]);
        station.radios = station.radios.filter(id => id !== radioId);
        if (station.radioResources) {
          delete station.radioResources[radioId];
          if (Object.keys(station.radioResources).length === 0) delete station.radioResources;
        }
        for (const operator of next.operators) {
          for (const permission of operator.permissions ?? []) {
            if (permission.stationId !== station.id) continue;
            permission.radios = permission.radios.filter(id => id !== radioId);
            if (permission.controlRadios) permission.controlRadios = permission.controlRadios.filter(id => id !== radioId);
          }
        }
        next.audit.push({ event: "radio-removed", at: now(), stationId: station.id });
        return next.clients;
      });
    },

    addClient({ operatorId, publicKey, label } = {}) {
      check(findOperator(state, operatorId).status === "active", "OPERATOR_REVOKED");
      const client = {
        id: newId("cl", randomBytes, state.clients), operatorId, publicKey: normalizePublicKey(publicKey),
        label: normalizeText(label), status: "active"
      };
      check(!state.clients.some(item => item.publicKey === client.publicKey), "KEY_IN_USE");
      check(state.clients.length < LIMITS.clients, "LIMIT_REACHED");
      commit(next => {
        next.clients.push(client);
        return [client];
      });
      return structuredClone(client);
    },

    // Also finds suspended and revoked clients, so callers must check the status.
    findClientByKey(publicKey) {
      const key = normalizePublicKey(publicKey);
      return structuredClone(state.clients.find(client => client.publicKey === key) ?? null);
    },

    revokeClient(id) {
      commit(next => {
        const client = findClient(next, id);
        client.status = "revoked";
        return [client];
      });
    },

    confirmClient(id) {
      commit(next => {
        const client = findClient(next, id);
        check(client.status !== "revoked", "CLIENT_REVOKED");
        check(findOperator(next, client.operatorId).status === "active", "OPERATOR_REVOKED");
        check(client.status === "suspended", "CLIENT_NOT_SUSPENDED");
        client.status = "active";
        return [client];
      });
    },

    suspendAllClients() {
      commit(next => {
        const clients = next.clients.filter(client => client.status === "active");
        for (const client of clients) client.status = "suspended";
        return clients;
      });
    },

    permissionOf(clientId, stationId, radioId) {
      const client = state.clients.find(item => item.id === clientId);
      if (client?.status !== "active") return null;
      const operator = state.operators.find(item => item.id === client.operatorId);
      if (operator?.status !== "active") return null;
      const station = state.stations.find(item => item.id === stationId);
      const found = operator.permissions.find(item => item.stationId === stationId);
      if (!station?.radios.includes(radioId) || !found?.radios.includes(radioId)) return null;
      const { stationId: _station, ...permission } = found;
      const { controlRadios, ...result } = permission;
      if (controlRadios) result.control = controlRadios.includes(radioId);
      return structuredClone(result);
    },

    record(event, fields = {}) {
      check(isEvent(event) && hasOnly(fields, ["operatorId", "clientId", "stationId", ...AUDIT_DETAIL_KEYS]));
      const entry = { event, at: now() };
      check(isTime(entry.at));
      const finders = { operatorId: findOperator, clientId: findClient, stationId: findStation };
      for (const [key, findItem] of Object.entries(finders)) {
        if (fields[key] !== undefined) entry[key] = findItem(state, fields[key]).id;
      }
      for (const key of AUDIT_DETAIL_KEYS) {
        if (fields[key] === undefined) continue;
        check(AUDIT_DETAIL[key](fields[key]));
        entry[key] = fields[key];
      }
      commit(next => {
        next.audit.push(entry);
        return [];
      });
    },

    onChange(listener) {
      check(typeof listener === "function");
      const subscription = { listener };
      listeners.add(subscription);
      return () => { listeners.delete(subscription); };
    }
  };
}

// Checks bytes with the same rules as when loading, for files that are prepared before they are written (restore).
const parseAccessBytes = bytes => parse(bytes, "ACCESS_DAMAGED");

module.exports = { createAccessStore, initAccessStore, normalizePublicKey, normalizeText, normalizeTimeZone, normalizeRelayAddress, parseAccessBytes, LIMITS, FILE_NAME };
