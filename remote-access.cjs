"use strict";
// Access store for the multi-operator station (v2): stations, operators, their clients, permissions and a
// pseudonymous audit log. Everything is denied by default, and a missing or damaged file is always an error.
// shortcut: one store instance per folder (changes made by another one are not seen), reload before saving if that changes.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");
const { normalizeBands } = require("./remote-ops.cjs");

const FILE_NAME = "remote-access.json";
const AUDIT_RETENTION_MS = 365 * 86_400_000;
// Revoked clients and deleted operators count too, because their keys and IDs stay reserved.
const LIMITS = Object.freeze({ stations: 32, radios: 32, operators: 500, clients: 1000, audit: 10_000, radioResources: 16 });
const FLAGS = Object.freeze(["listen", "reserve", "control", "transmit"]);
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
    check(permission.listen && permission.control && !permission.transmit && !permission.reserve);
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
function validate(data, validKeys) {
  check(hasExactly(data, ["version", "active", "agentId", "agentName", "stations", "operators", "clients", "audit"]));
  check(data.version === 2 && data.active === true && isId("agt", data.agentId));
  check(normalizeText(data.agentName) === data.agentName);
  for (const name of ["stations", "operators", "clients", "audit"]) check(isList(data[name], LIMITS[name]));

  const stations = new Map();
  for (const station of data.stations) {
    check(hasOnly(station, ["id", "name", "timeZone", "radios", "radioResources"]));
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
    check(hasOnly(entry, ["event", "at", "operatorId", "clientId", "stationId"]) && isEvent(entry.event) && isTime(entry.at));
    check(!Object.hasOwn(entry, "operatorId") || operators.has(entry.operatorId));
    check(!Object.hasOwn(entry, "clientId") || clients.has(entry.clientId));
    check(!Object.hasOwn(entry, "stationId") || stations.has(entry.stationId));
  }
}

function parse(bytes, code, validKeys = new Set()) {
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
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

  return {
    data: () => structuredClone(state),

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
        station.radioResources = { ...(station.radioResources ?? {}), [radioId]: normalized };
        next.audit.push({ event: "radio-resources", at: now(), stationId: station.id });
        return [];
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
      check(isEvent(event) && hasOnly(fields, ["operatorId", "clientId", "stationId"]));
      const entry = { event, at: now() };
      check(isTime(entry.at));
      const finders = { operatorId: findOperator, clientId: findClient, stationId: findStation };
      for (const [key, findItem] of Object.entries(finders)) {
        if (fields[key] !== undefined) entry[key] = findItem(state, fields[key]).id;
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

module.exports = { createAccessStore, initAccessStore, normalizePublicKey, normalizeText, normalizeTimeZone, parseAccessBytes, LIMITS, FILE_NAME };
