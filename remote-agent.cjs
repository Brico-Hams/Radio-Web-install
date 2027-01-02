"use strict";
// Remote shack agent: runs next to the radio, controls it through Hamlib rigctld and exposes a small
// token-protected HTTP/SSE API plus the browser console (remote.html). Separate from server.cjs on purpose:
// the local workspace server stays 127.0.0.1-only.
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { RigctldClient, RADIO_MODES, VFO_NAMES, stopSequence, isReceiveLine } = require("./rigctld-client.cjs");
const { SmartSdrRigClient } = require("./smartsdr-core.cjs");
const { catAllowList, TUNER_KINDS } = require("./remote-catalog.cjs");
const radioSettings = require("./radio-settings.cjs");
const qmxMenu = require("./qmx-menu.cjs");
const qcxMenu = require("./qcx-menu.cjs");
const k3Menu = require("./k3-menu.cjs");
const remoteTls = require("./remote-tls.cjs");
const remoteWs = require("./remote-ws.cjs");
const remoteAudio = require("./remote-audio.cjs");
const { TuneCheck, swrFromRaw, normalizeMeter, normalizeLevel, parsePowerFrame, tunePowerCheck } = require("./remote-meters.cjs");
const { OrphanWatch, parseTxRanges, createTxInhibit } = require("./remote-txsafety.cjs");
const { createAccessories, loadCatalog: loadAccessoryCatalog, findDevice: findAccessoryDevice, normalizeAccessories, legacyAccessories } = require("./station-accessories.cjs");
const { createAmplifierDriver, createTcpTransport } = require("./station-amplifier-drivers.cjs");
const stationDevicesLib = require("./station-devices.cjs");
const { createRotor, RotorError } = require("./remote-rotor.cjs");
const { createDxCluster, normalizeDxConfig } = require("./remote-dxcluster.cjs");
const remoteOps = require("./remote-ops.cjs");
const { planCwSend, createCwGuard, createMemoryStore, CwError } = require("./remote-cw.cjs");
const remoteQsl = require("./remote-qsl.cjs");
const { createFtx, isMode: isFtxMode } = require("./remote-ftx.cjs");
const ftxTxLib = require("./remote-ftx-tx.cjs");
const qmxLib = require("./remote-qmx.cjs");
const { createAccessStore } = require("./remote-access.cjs");
const accessBackup = require("./remote-access-backup.cjs");
const { createAuth } = require("./remote-auth.cjs");
const { selectLan, createAddressLimiter, createConnectionGuard } = require("./remote-lan.cjs");
const { createKeying, validWindow, validPress } = require("./remote-keying.cjs");
const { confirmRx } = require("./remote-rxconfirm.cjs");
const { createLeaseHolder, LEASE_TTL_MS } = require("./remote-lease.cjs");
const { Readable } = require("node:stream");

const isLoopbackHost = value => value === "localhost" || value === "::1" || /^127\./.test(value);

const MODES = Object.freeze(["USB", "LSB", "CW", "CWR", "AM", "FM", "WFM", "RTTY", "PKTUSB", "PKTLSB", "PKTFM"]);
// Level kinds: unit = 0..1 float, steps = 0 (off) or one of the rig's own values, enum = Hamlib AGC enum, hertz = within the rig's own limits.
const LEVELS = Object.freeze({
  AF: { key: "af", kind: "unit" }, RF: { key: "rf", kind: "unit" }, RFPOWER: { key: "rfpower", kind: "unit" },
  PREAMP: { key: "preamp", kind: "steps" }, ATT: { key: "att", kind: "steps" }, AGC: { key: "agc", kind: "enum" },
  SQL: { key: "sql", kind: "unit" }, IF: { key: "shift", kind: "hertz" }, PBT_IN: { key: "pbtin", kind: "unit" }, PBT_OUT: { key: "pbtout", kind: "unit" },
  NOTCHF: { key: "notch", kind: "hertz" }, NOTCHF_RAW: { key: "notchraw", kind: "unit" }
});
const FUNCS = Object.freeze({ NB: "nb", NR: "nr", ANF: "anf", MN: "mn", APF: "apf", TUNER: "tuner", DUAL_WATCH: "dual", SATMODE: "sat" });
// MD P2 codes of the FTX-1 (docs/FTX1-KNOWLEDGE.md, MD row).
const SUB_MODES = Object.freeze({ 1: "LSB", 2: "USB", 3: "CW-U", 4: "FM", 5: "AM", 6: "RTTY-L", 7: "CW-L", 8: "DATA-L", 9: "RTTY-U", A: "DATA-FM", B: "FM-N", C: "DATA-U", D: "AM-N", E: "PSK", F: "DATA-FM-N", H: "C4FM-DN", I: "C4FM-VW" });
const SIDE_MISSES_MAX = 2;
const SIDE_RETRY_POLLS = 64;
const AGC_MAX = 6;
const PASSBAND_MAX = 50_000;
const FREQ_MIN = 30_000;
const FREQ_MAX = 3_000_000_000;
const STEP_MAX = 1_000_000;
const BODY_LIMIT = 4096;
const CMD_RATE_LIMIT = 20;
const HEARTBEAT_TIMEOUT_MS = 1000;
// Each of the tune's three stop attempts confirms RX within 2 s (stricter than the 5 s maximum).
const TUNE_CONFIRM_MS = 2000;
const SLOW_POLL_MS = 10000;
const CONTROL_IDLE_MS = 30_000;
const AUDIO_PATH = "/api/audio";
const AUDIO_AUTH_MS = 5000;
const AUDIO_MAX_CLIENTS = 8;
const AUDIO_TX_RATE = 60;
const AUDIO_BACKLOG_BYTES = 4 * 1024;
const AUDIO_FRAME = Object.freeze({ codec: "opus", sampleRate: 48000, channels: 1, frameMs: 20 });
const SWR_TRIP_MS = 1000;
// A remote transmission without any SWR reading for this long is unprotected, so it is released.
const SWR_BLIND_MS = 3000;
const TUNE_MAX_SECONDS = Object.freeze({ atas: { default: 45, cap: 60 }, internal: { default: 20, cap: 30 } });
const TUNE_MAX_SECONDS_CAP = 60;
const TUNE_POLL_MS = 300;
const TUNE_HI_SWR_MS = 2000;
const TUNE_SWR_MS = 3000;
const HANG_MS = 2000;
const HANG_RETRY_MS = 500;
const TUNE_DONE = "Sintonía terminada";
const NOTICE_MS = 15_000;
const TUNE_FAILED = "La radio no ha iniciado la sintonía (revisa el sintonizador/ATAS en el equipo)";
// ---- v2 mode ----
const TX_UNAVAILABLE = "TX no disponible en este modo.";
const V2_PROTOCOL = "radicodex-v2";
// A LAN peer needs far less. Event streams and WebSockets are not affected by these timeouts.
const V2_MAX_HEADERS = 64;
const V2_NET_TIMEOUT_MS = 10_000;
const V2_LAN_CHECK_MS = 3000;
// ---- radio role (one internal agent process per radio, driven over IPC by the central process) ----
const RADIO_CALL_ROUTES = Object.freeze(["GET /api/ftx", "POST /api/ftx", "GET /api/state", "POST /api/heartbeat", "POST /api/cmd", "POST /api/v2/control/release",
  "GET /api/settings", "GET /api/settings/value", "POST /api/settings", "GET /api/qmx"]);
// One total deadline from the IPC loss to the process exit: stop + RX confirmation, then close, then exit no matter what.
const RADIO_IPC_EXIT_MS = 5000;
// Voice uplink: 20 ms Opus frames, a small jitter buffer and the longest silence tolerated while a voice PTT is keyed.
const TX_FRAME_MS = 20;
const TX_JITTER_MS = 60;
const TX_AUDIO_TIMEOUT_MS = 1000;
const RADIO_IPC_STOP_MS = 3500;
const RADIO_IPC_CLOSE_MS = 1000;
// Must stay well under the central's hungMs (1500 ms) so event-loop jitter never looks like a hung agent.
const RADIO_STATE_EVERY_MS = 500;
const RADIO_MAX_CALLERS = 256;
const RADIO_MAX_BANDS = 64;
// Settings a radio agent may take from remote-agent.json. Nothing else is read: no token, relay, credentials or devices.
const RADIO_CONFIG_KEYS = Object.freeze([
  "radioId", "radioLabel", "txLimitSeconds", "txRanges", "swrLimit", "swrRawLimit", "tuneMaxSeconds", "tunerKind", "rigMaxPowerW", "cwMaxSeconds", "menuUnlocks"
]);
// A client's oldest stream or socket is closed to make room for a new one, so broken ones never lock it out.
const V2_STREAMS_PER_CLIENT = 4;
const V2_AUDIO_PER_CLIENT = 2;
const V2_MAX_STREAMS = 32;
const V2_STREAM_BACKLOG_BYTES = 256 * 1024;
// Every route that exists in v2, and who may use it. Anything else is refused. In /api/cmd, /api/rotor and
// /api/devices/cmd, "session" only covers stops.
const { V2_ROUTES, V2_PUBLIC_FIELDS } = require("./remote-v2-routes.cjs");
const V2_COMMANDS = Object.freeze(["freq", "mode", "step", "vfo", "split", "txfreq", "vfoop", "level", "func", "rit", "clock"]);
// Apart from their stops, these key the radio or arm the amplifier, so the gate is checked first.
const V2_KEYING = Object.freeze(["ptt", "tune", "cw", "amp"]);
// Commands whose v2 body may carry { window, press }.
const V2_PRESS_COMMANDS = Object.freeze(["ptt", "tune", "cw"]);

// Fixed texts: errors that stop the agent from starting never contain values.
const START_MESSAGES = Object.freeze({
  ACCESS_MODE_INVALID: "accessMode debe ser \"legacy\" o \"v2\".",
  LAN_INTERFACE_INVALID: "lanInterface debe ser un texto.",
  ACCESS_STORE_UNEXPECTED: "Hay datos del modo nuevo, pero la configuración no lo activa. El agente no arranca.",
  ACCESS_MISSING: "Faltan los datos de acceso del modo nuevo.",
  ACCESS_DAMAGED: "Los datos de acceso del modo nuevo están dañados. No se han modificado.",
  ACCESS_UNREADABLE: "No se pueden leer los archivos del modo nuevo.",
  IDENTITY_MISSING: "Falta la clave del agente.",
  IDENTITY_DAMAGED: "La clave del agente está dañada. No se ha modificado.",
  STATION_NOT_UNIQUE: "El equipo del agente debe estar en una sola estación.",
  RELAY_NOT_ALLOWED: "El modo nuevo no admite relé. Quita su configuración para arrancar.",
  TLS_REQUIRED: "El modo nuevo siempre usa TLS. Quita --no-tls para arrancar.",
  LISTEN_LIVE_NOT_ALLOWED: "El modo nuevo no admite la escucha pública. Desactiva listenLive para arrancar.",
  HOST_NOT_ALLOWED: "El modo nuevo solo escucha en la interfaz elegida. Quita la dirección indicada para arrancar.",
  LAN_UNREADABLE: "No se pueden leer las interfaces de red.",
  LAN_CHANGED: "La red elegida ha cambiado antes de arrancar.",
  LISTEN_FAILED: "No se puede escuchar en la interfaz elegida. Comprueba si el puerto está ocupado.",
  RESTORE_PENDING: "Una restauración se interrumpió. Repítela antes de arrancar el agente.",
  AGENT_RUNNING: "Ya hay un agente en marcha con esta configuración.",
  MENU_UNLOCKS_INVALID: "menuUnlocks solo admite una lista con: tx-region, tx-safety, link-serial, auto-off, calibration-reset, power, keying."
});
const startError = code => Object.assign(new Error(START_MESSAGES[code]), { code });

const hasExactly = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

const STATIC_FILES = Object.freeze({
  "/": ["remote.html", "text/html; charset=utf-8"],
  "/remote.html": ["remote.html", "text/html; charset=utf-8"],
  "/remote-ui.js": ["remote-ui.js", "text/javascript; charset=utf-8"],
  "/remote-signup.js": ["remote-signup.js", "text/javascript; charset=utf-8"],
  "/remote-audio-core.js": ["remote-audio-core.js", "text/javascript; charset=utf-8"],
  "/remote-speech-proc.js": ["remote-speech-proc.js", "text/javascript; charset=utf-8"],
  "/remote-vox.js": ["remote-vox.js", "text/javascript; charset=utf-8"],
  "/remote-digital.js": ["remote-digital.js", "text/javascript; charset=utf-8"],
  "/digital-code-tables.json": ["data/digital-code-tables.json", "application/json; charset=utf-8"],
  "/remote-rotor-ui.js": ["remote-rotor-ui.js", "text/javascript; charset=utf-8"],
  "/remote-ftx-qso.js": ["remote-ftx-qso.js", "text/javascript; charset=utf-8"],
  "/remote-map.js": ["remote-map.js", "text/javascript; charset=utf-8"],
  "/world-land-110m.txt": ["data/world-land-110m.txt", "text/plain; charset=utf-8"],
  "/remote-front.js": ["remote-front.js", "text/javascript; charset=utf-8"],
  "/remote-tune-ui.js": ["remote-tune-ui.js", "text/javascript; charset=utf-8"],
  "/remote-dxcluster-ui.js": ["remote-dxcluster-ui.js", "text/javascript; charset=utf-8"],
  "/remote-qmx-ui.js": ["remote-qmx-ui.js", "text/javascript; charset=utf-8"],
  "/remote-cw-decode.js": ["remote-cw-decode.js", "text/javascript; charset=utf-8"],
  "/remote-ftx-ui.js": ["remote-ftx-ui.js", "text/javascript; charset=utf-8"],
  "/remote-dashboard.js": ["remote-dashboard.js", "text/javascript; charset=utf-8"],
  "/spectrum-core.js": ["spectrum-core.js", "text/javascript; charset=utf-8"],
  "/remote-audio-worklet.js": ["remote-audio-worklet.js", "text/javascript; charset=utf-8"],
  "/remote.css": ["remote.css", "text/css; charset=utf-8"],
  "/manifest.webmanifest": ["remote.webmanifest", "application/manifest+json; charset=utf-8"],
  "/sw.js": ["remote-sw.js", "text/javascript; charset=utf-8"],
  "/bricohams-logo.png": ["bricohams-logo.png", "image/png"],
  "/ui-i18n.js": ["ui-i18n.js", "text/javascript; charset=utf-8"],
  "/ui-translations.js": ["ui-translations.js", "text/javascript; charset=utf-8"]
});

const defaultConfigDir = () => path.join(os.homedir(), ".radicodex");

function readStoredConfig(dir) {
  const file = path.join(dir, "remote-agent.json");
  if (!fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch { throw Object.assign(new Error(`Configuración corrupta: ${file}`), { code: "CONFIG_DAMAGED" }); }
}

const radioIdOf = stored => (typeof stored?.radioId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(stored.radioId) ? stored.radioId : "main");

// The radio agent never looks at remote-access.json or the keys: only the allowed settings, always as v2.
function readRadioConfig(dir) {
  const stored = readStoredConfig(dir);
  const picked = { accessMode: "v2" };
  for (const key of RADIO_CONFIG_KEYS) if (Object.hasOwn(stored, key)) picked[key] = stored[key];
  return picked;
}

function checkAccessMode(configDir, config) {
  const mode = config?.accessMode === undefined ? "legacy" : config.accessMode;
  if (mode !== "legacy" && mode !== "v2") throw startError("ACCESS_MODE_INVALID");
  if (config?.lanInterface !== undefined && typeof config.lanInterface !== "string") throw startError("LAN_INTERFACE_INVALID");
  if (mode === "legacy") {
    let found;
    // Unlike existsSync, this only counts the file as missing if it really is.
    try { found = fs.lstatSync(path.join(configDir, "remote-access.json"), { throwIfNoEntry: false }); }
    catch { throw startError("ACCESS_UNREADABLE"); }
    if (found) throw startError("ACCESS_STORE_UNEXPECTED");
  }
  return mode;
}

// For the station supervisor, which needs the mode before it starts anything. Writes nothing.
const readAccessMode = (configDir = defaultConfigDir()) => checkAccessMode(configDir, readStoredConfig(configDir));

// Returns null in legacy mode. In v2, the configuration, the store and the identity must all be valid: nothing is
// created, and half an installation is an error. `config` is the content of remote-agent.json.
function loadAccess(configDir, config, { ips, radioId = radioIdOf(config) } = {}) {
  if (checkAccessMode(configDir, config) === "legacy") return null;
  // Half-restored files are never read.
  if (fs.existsSync(path.join(configDir, accessBackup.RESTORE_MARKER))) throw startError("RESTORE_PENDING");
  try {
    const store = createAccessStore({ dir: configDir });
    const { agentId, agentName, stations } = store.data();
    const found = stations.filter(station => station.radios.includes(radioId));
    if (found.length !== 1) throw startError("STATION_NOT_UNIQUE");
    const [{ id, name, timeZone }] = found;
    // Last, because it may renew the certificate on disk. The key never changes.
    const identity = remoteTls.ensureStable(configDir, { ips });
    return { store, identity, agentId, agentName, station: { id, name, timeZone } };
  } catch (error) {
    throw startError(Object.hasOwn(START_MESSAGES, error?.code ?? "") ? error.code : "ACCESS_UNREADABLE");
  }
}

// `options.interfaces` is only for tests, and only then can the LAN be 127.0.0.0/8.
function readLan(options, lanInterface) {
  let interfaces;
  try { interfaces = (options.interfaces || os.networkInterfaces)(); } catch { throw startError("LAN_UNREADABLE"); }
  return selectLan(interfaces, lanInterface, { allowLoopback: Boolean(options.interfaces) });
}

// These settings would open another way in, so they are errors instead of being ignored.
function checkV2Network(options, stored) {
  if ((options.relay ?? null) !== null || (stored.relay ?? null) !== null) throw startError("RELAY_NOT_ALLOWED");
  if (options.tls !== undefined && options.tls !== true) throw startError("TLS_REQUIRED");
  if (options.listenLive?.enabled || stored.listenLive?.enabled) throw startError("LISTEN_LIVE_NOT_ALLOWED");
  const lan = readLan(options, stored.lanInterface);
  if (options.host !== undefined && options.host !== lan.address) throw startError("HOST_NOT_ALLOWED");
  return lan;
}

function menuUnlocksOf(list) {
  try { return radioSettings.normalizeMenuUnlocks(list); } catch { throw startError("MENU_UNLOCKS_INVALID"); }
}

function loadConfig(dir, stored) {
  const config = {
    accessMode: stored.accessMode ?? "legacy",
    lanInterface: stored.lanInterface,
    token: typeof stored.token === "string" && stored.token.length >= 32 ? stored.token : "",
    callsign: typeof stored.callsign === "string" && /^[A-Za-z0-9/]{3,16}$/.test(stored.callsign) ? stored.callsign.toUpperCase() : "",
    rigctldHost: typeof stored.rigctldHost === "string" ? stored.rigctldHost : "127.0.0.1",
    rigctldPort: Number.isInteger(stored.rigctldPort) ? stored.rigctldPort : 4532,
    txLimitSeconds: Number(stored.txLimitSeconds) > 0 ? Number(stored.txLimitSeconds) : 180,
    // Transmit (PTT, tune and CW) is off unless the owner sets true in this local file. No API or client can change it.
    txEnabled: stored.txEnabled === true,
    // Allowed TX ranges [{ startHz, endHz }] set by the operator; empty = out-of-band inhibit not configured (off).
    txRanges: parseTxRanges(stored.txRanges),
    // Protection thresholds: SWR ratio for radios that report one, raw 0-255 RM6 value for raw-CAT radios (not calibrated).
    swrLimit: Number(stored.swrLimit) > 1 ? Number(stored.swrLimit) : undefined,
    swrRawLimit: Number.isInteger(stored.swrRawLimit) && stored.swrRawLimit >= 1 && stored.swrRawLimit <= 255 ? stored.swrRawLimit : undefined,
    tuneMaxSeconds: Number(stored.tuneMaxSeconds) > 0 ? Math.min(TUNE_MAX_SECONDS_CAP, Number(stored.tuneMaxSeconds)) : undefined,
    tunerKind: TUNER_KINDS.includes(stored.tunerKind) ? stored.tunerKind : undefined,
    // Radio identity for guests/TX log; rigMaxPowerW is operator-declared (needed to enforce guest watt limits).
    radioId: radioIdOf(stored),
    radioLabel: typeof stored.radioLabel === "string" ? stored.radioLabel.slice(0, 40) : "",
    rigMaxPowerW: Number(stored.rigMaxPowerW) > 0 ? Number(stored.rigMaxPowerW) : undefined,
    // Optional, off by default: public read-only audio and idle update check of signed GitHub releases.
    listenLive: stored.listenLive?.enabled === true ? { enabled: true, maxClients: Number(stored.listenLive.maxClients) || 4 } : { enabled: false },
    updateCheck: stored.updateCheck?.enabled === true && typeof stored.updateCheck.asset === "string" ? { enabled: true, asset: stored.updateCheck.asset } : { enabled: false },
    relay: normalizeRelay(stored.relay),
    accessories: normalizeAccessories(stored.accessories),
    // Station devices (power/relay, rotors); credentials stay in this 0600 file and are never sent to clients.
    devices: Array.isArray(stored.devices) ? stored.devices : [],
    // Remote CW through the radio's own keyer: off unless the operator enables it.
    cwEnabled: stored.cwEnabled === true,
    // Locked menu groups the owner opens for remote writes (TX limits, link, power...). Only this local file sets it.
    menuUnlocks: menuUnlocksOf(stored.menuUnlocks),
    cwMaxSeconds: Number(stored.cwMaxSeconds) > 0 ? Math.min(120, Number(stored.cwMaxSeconds)) : undefined,
    // QRZ.com lookup (off by default, the operator's own credentials) and LoTW upload through the operator's local TQSL.
    // Both stay in this 0600 file and are never sent to clients.
    qrz: remoteQsl.normalizeQrzConfig(stored.qrz),
    lotw: remoteQsl.normalizeLotwConfig(stored.lotw),
    // DX cluster telnet client (read-only, plain TCP): off unless the operator sets host, port and callsign here.
    dxCluster: normalizeDxConfig(stored.dxCluster, dir)
  };
  if (config.accessMode === "v2") {
    // Legacy tokens do not exist in v2, not even in memory, and this file is never written.
    config.token = "";
    return config;
  }
  if (!config.token) {
    config.token = crypto.randomBytes(32).toString("base64url");
    writeConfig(dir, config);
  }
  return config;
}

function writeConfig(dir, config) {
  const file = path.join(dir, "remote-agent.json");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* not supported on every platform */ }
}

// Returns { url, station, secret } or null. https is required unless the relay is on loopback (tests, local setups).
function normalizeRelay(value) {
  if (!value || typeof value !== "object") return null;
  let url;
  try { url = new URL(String(value.url)); } catch { return null; }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const allowed = url.protocol === "https:" || (url.protocol === "http:" && isLoopbackHost(hostname));
  if (!allowed || !RELAY_STATION.test(String(value.station)) || typeof value.secret !== "string" || !value.secret) return null;
  return { url: url.href.replace(/\/+$/, ""), station: String(value.station), secret: value.secret };
}

const RELAY_STATION = /^[a-z0-9-]{3,32}$/;
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
const RELAY_UPGRADE = "radicodex-tunnel/1";
const SCOPES = Object.freeze(["civ", "smartsdr", "sdr", "audio", "none"]);
const QSL_ROUTES = Object.freeze(["GET /api/qso", "POST /api/qso", "POST /api/qso/import", "GET /api/qso.adif", "GET /api/qrz/lookup", "POST /api/lotw/upload"]);

function tokenMatches(expected, supplied) {
  if (typeof supplied !== "string" || !supplied) return false;
  const digest = value => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(expected), digest(supplied));
}

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Extra keys each command may carry besides "cmd"; anything else is rejected.
const COMMAND_KEYS = Object.freeze({ level: ["name", "value"], func: ["name", "on"], tune: [], mode: ["value", "passband"], ptt: ["value", "location"], cw: ["text", "wpm", "slot"], cwstop: [], clock: [] });

function validateCommand(body, state) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Cuerpo no válido." };
  const allowed = Object.hasOwn(COMMAND_KEYS, body.cmd) ? COMMAND_KEYS[body.cmd] : ["value"];
  if (Object.keys(body).some(key => key !== "cmd" && !allowed.includes(key))) return { error: "Cuerpo no válido." };
  const { cmd, value } = body;
  switch (cmd) {
    case "freq":
    case "txfreq":
      if (!Number.isSafeInteger(value) || value < FREQ_MIN || value > FREQ_MAX) return { error: "Frecuencia fuera de rango (30 kHz-3 GHz)." };
      return { cmd, value };
    case "mode": {
      if (typeof value !== "string" || !(MODES.includes(value) || RADIO_MODES.includes(value))) return { error: "Modo no permitido." };
      const { passband = 0 } = body;
      if (!Number.isSafeInteger(passband) || passband < 0 || passband > PASSBAND_MAX) return { error: "Ancho de filtro no válido." };
      return { cmd, value, passband };
    }
    case "level": {
      const spec = typeof body.name === "string" && Object.hasOwn(LEVELS, body.name) ? LEVELS[body.name] : null;
      if (!spec) return { error: "Nivel no permitido." };
      if (typeof value !== "number" || !Number.isFinite(value)) return { error: "Valor de nivel no válido." };
      if (spec.kind === "unit" && (value < 0 || value > 1)) return { error: "El nivel debe estar entre 0 y 1." };
      if (spec.kind === "steps" && (!Number.isSafeInteger(value) || value < 0 || value > 1000)) return { error: "Valor de nivel no válido." };
      if (spec.kind === "hertz" && (!Number.isSafeInteger(value) || Math.abs(value) > PASSBAND_MAX)) return { error: "Valor de nivel no válido." };
      if (spec.kind === "enum" && (!Number.isSafeInteger(value) || value < 0 || value > AGC_MAX)) return { error: "Valor de AGC no válido." };
      return { cmd, name: body.name, value: spec.kind === "unit" ? Math.round(value * 1000) / 1000 : value };
    }
    case "func":
      if (typeof body.name !== "string" || !Object.hasOwn(FUNCS, body.name)) return { error: "Función no permitida." };
      if (typeof body.on !== "boolean") return { error: "El estado debe ser booleano." };
      return { cmd, name: body.name, on: body.on };
    case "rit":
      if (!Number.isSafeInteger(value) || Math.abs(value) > qmxLib.RIT_MAX) return { error: "RIT no válido." };
      return { cmd, value };
    case "clock":
    case "tune":
      return { cmd };
    case "cwstop":
      return { cmd };
    case "cw": {
      if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 80) return { error: "Texto CW no válido." };
      const { wpm = 20, slot = 5 } = body;
      if (!Number.isSafeInteger(wpm) || wpm < 5 || wpm > 60) return { error: "Velocidad CW no válida (5-60 WPM)." };
      if (!Number.isSafeInteger(slot) || slot < 1 || slot > 5) return { error: "Memoria de manipulador no válida (1-5)." };
      return { cmd, text: body.text, wpm, slot };
    }
    case "ptt":
      if (typeof value !== "boolean") return { error: "PTT debe ser booleano." };
      if (body.location !== undefined) {
        const loc = body.location;
        if (!loc || typeof loc !== "object" || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lon) || Math.abs(loc.lat) > 90 || Math.abs(loc.lon) > 180 ||
          Object.keys(loc).some(key => key !== "lat" && key !== "lon")) return { error: "Ubicación no válida." };
        return { cmd, value, location: { lat: loc.lat, lon: loc.lon } };
      }
      return { cmd, value };
    case "amp":
      if (value !== "operate" && value !== "standby") return { error: "Amplificador: usa operate o standby." };
      return { cmd, value };
    case "vfo": {
      const vfo = { A: "VFOA", B: "VFOB", VFOA: "VFOA", VFOB: "VFOB" }[value];
      return vfo ? { cmd, value: vfo } : { error: "VFO no válido." };
    }
    case "vfoop":
      return value === "CPY" || value === "XCHG" ? { cmd, value } : { error: "Orden de VFO no válida." };
    case "split":
      if (typeof value !== "boolean") return { error: "Split debe ser booleano." };
      return { cmd, value };
    case "step": {
      if (!Number.isSafeInteger(value) || value === 0 || Math.abs(value) > STEP_MAX) return { error: "Paso no válido." };
      if (!Number.isSafeInteger(state.freq)) return { error: "Frecuencia desconocida.", status: 503 };
      const next = state.freq + value;
      if (next < FREQ_MIN || next > FREQ_MAX) return { error: "Frecuencia fuera de rango (30 kHz-3 GHz)." };
      return { cmd: "freq", value: next };
    }
    default:
      return { error: "Comando desconocido." };
  }
}

function emptyReadings(table) {
  return Object.fromEntries(Object.values(table).map(item => [typeof item === "string" ? item : item.key, null]));
}

function emptyCaps() {
  return { detected: false, model: "", level: {}, func: {}, tune: false };
}

// Raw CAT reply parsers (Yaesu format). Meter values are 0-255; PC carries the set power in watts.
function parseRawMeter(reply, cmd) {
  const match = /^RM(\d)(\d{3})(\d{3});?$/.exec(reply || "");
  if (!match || `RM${match[1]}` !== cmd) return null;
  // The TX meters (3-8) answer MAIN then SUB and the side that is not transmitting reads 0, so the higher one counts
  // (reported by EA4IXR, Bitacora 26 valorRm, GPL-3.0; rigplane RM{type}{main}{sub}). Reading only MAIN would hide a high SWR while SUB transmits.
  const raw = Number(match[1]) >= 3 ? Math.max(Number(match[2]), Number(match[3])) : Number(match[2]);
  return Math.min(255, raw);
}

function parsePower(reply) {
  const match = /^PC\d(\d{3});?$/.exec(reply || "");
  return match ? Number(match[1]) : null;
}

// RI0 answers "RI P1..P8;" (one digit each): P2 1 = Hi-SWR, P4 0 RX / 1 TX / 2 TX inhibit, P6 1 = antenna tuner tuning.
function parseRadioInfo(reply) {
  const match = /^RI\d(\d)\d(\d)\d(\d)\d\d;?$/.exec(reply || "");
  return match ? { hiSwr: match[1] === "1", tx: Number(match[2]), tuning: match[3] === "1" } : null;
}

const round3 = value => Math.round(value * 1000) / 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clamp01 = value => Math.max(0, Math.min(1, value));

function meterFraction(key, value, raw) {
  if (value === null || value === undefined) return null;
  if (raw) return round3(value / 255);
  if (key === "swr") return round3(clamp01((value - 1) / 4));
  if (key === "alc") return round3(clamp01(value));
  return null;
}

function createRemoteAgent(options = {}) {
  const radioRole = options.role === "radio";
  const configDir = options.configDir || defaultConfigDir();
  // Everything that can stop a v2 agent from starting is checked before anything is written, opened or connected.
  // The radio role never touches the access store, the keys or the network choice: the central process owns them.
  const stored = radioRole ? readRadioConfig(configDir) : readStoredConfig(configDir);
  const lan = !radioRole && checkAccessMode(configDir, stored) === "v2" ? checkV2Network(options, stored) : null;
  const access = radioRole ? null : loadAccess(configDir, stored, { ips: lan ? [lan.address] : undefined, radioId: options.radioId });
  // Same safety rules as v2 (no relay, no guests, no TX audio), with or without an access store.
  const v2 = Boolean(access) || radioRole;
  const config = loadConfig(configDir, stored);
  if (radioRole && !(options.ipc && typeof options.ipc.send === "function" && typeof options.ipc.on === "function")) {
    throw new Error("El agente de radio necesita un canal IPC.");
  }
  if (radioRole && !Number.isInteger(options.rigctldPort)) throw new Error("El agente de radio necesita el puerto de su rigctld.");
  if (radioRole) {
    config.relay = null;
    // v2: each radio's accessories come from its entry in remote-station.json; the old one-radio file only still
    // speaks for the radio it named.
    config.accessories = options.accessories !== undefined ? normalizeAccessories(options.accessories)
      : config.radioId === options.radioId ? legacyAccessories(config) : normalizeAccessories(undefined);
  }
  const ipc = radioRole ? options.ipc : null;
  const monotonic = options.monotonic || (() => performance.now());
  const leaseHolder = radioRole ? createLeaseHolder({ radioId: options.radioId ?? config.radioId, now: monotonic }) : null;
  // v2 only: remote-agent.lock with this PID, so no backup is restored under a running agent. Taken last among the
  // start checks, so a refused start changes no file.
  let releaseLock = () => {};
  if (access) {
    try { releaseLock = accessBackup.acquireLock(configDir); }
    catch (error) { throw startError(error?.code === "RESTORE_PENDING" ? "RESTORE_PENDING" : "AGENT_RUNNING"); }
  } else if (!radioRole) {
    releaseLock = accessBackup.markLegacyRunning(configDir);
  }
  // Radio role state. `radioState` is one of RADIO_STATES; only "rx" can ever open the TX gate.
  let radioState = "unknown";
  let pttReadable = false;
  let rxConfirmedAt = null;
  let ipcLost = false;
  let startupGen = 0;
  let unreachableTimer = null;
  let releasing = false;
  let lastPermit = null;
  let lastReport = "";
  let lastReportKey = "";
  let lastReportAt = -Infinity;
  // Highest control generation any accepted lease has carried. A lease for an older one never authorises control.
  let leaseGen = -1;
  let ipcListeners = null;
  let stopAudio = null;
  const radioCallers = new Map();
  // Phase 1 never transmits in v2. Only tests can replace this gate, and legacy mode has none.
  // The radio role has its own: the last permit from the central, valid only while the lease and the permit are fresh.
  const txGate = radioRole ? radioTxGate : access ? options.txGate ?? (() => TX_UNAVAILABLE) : () => null;
  function radioTxGate() {
    if (radioState !== "rx" || ipcLost || releasing || leaseHolder.valid() === null) return TX_UNAVAILABLE;
    if (!lastPermit || monotonic() - lastPermit.at >= LEASE_TTL_MS) return TX_UNAVAILABLE;
    return lastPermit.verdict;
  }
  const now = options.now || Date.now;
  const log = options.log || (() => {});
  const txLimitMs = (options.txLimitSeconds ?? config.txLimitSeconds) * 1000;
  const heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? HEARTBEAT_TIMEOUT_MS;
  // The radio role ignores the file: its config cannot open TX. It is open only while a fresh verdict from the central says so
  // (`options.txEnabled` is the test entry's, which the central never passes).
  const centralOpen = () => lastPermit !== null && lastPermit.verdict === null && lastPermit.central === true && monotonic() - lastPermit.at < LEASE_TTL_MS;
  const txEnabledNow = () => (radioRole ? options.txEnabled === true || centralOpen() : (options.txEnabled ?? config.txEnabled) === true);
  const txInhibit = createTxInhibit({ ranges: options.txRanges ?? config.txRanges, log });
  const orphanWatch = new OrphanWatch();
  const pollMs = options.pollMs ?? 250;
  const host = access ? lan.address : options.host || "127.0.0.1";
  const radioScope = SCOPES.includes(options.radioScope) ? options.radioScope : "none";
  const canSetMode = options.radio?.setMode !== false && options.radio?.nativeProtocol !== "quansheng-cat";
  const canReadMode = options.radio?.getMode !== false && options.radio?.nativeProtocol !== "quansheng-cat";
  const profileCat = options.radioCat || null;
  const cat = ["qmx", "qcx"].includes(profileCat?.protocol) ? null : profileCat;
  const swrLimit = options.swrLimit ?? config.swrLimit ?? 3;
  const swrRawLimit = options.swrRawLimit ?? config.swrRawLimit ?? cat?.swrRawLimit ?? 100;
  const meterMs = options.meterMs ?? 400;
  const tuneWatchMs = options.tuneWatchMs ?? 3000;
  const tunePollMs = options.tunePollMs ?? 250;
  const tuneStatusMs = options.tuneStatusMs ?? TUNE_POLL_MS;
  const tuneHiSwrMs = options.tuneHiSwrMs ?? TUNE_HI_SWR_MS;
  const tuneSwrMs = options.tuneSwrMs ?? TUNE_SWR_MS;
  const hangMs = options.hangMs ?? HANG_MS;
  const hangRetryMs = options.hangRetryMs ?? HANG_RETRY_MS;
  const hangCooldownMs = options.hangCooldownMs ?? 30_000;
  let lastHangAt = -Infinity;
  const stepMs = options.stopStepMs ?? 1000;
  const meterReadMs = options.meterReadMs ?? 1000;
  const meterPollMs = options.meterPollMs ?? 4000;
  const tunerDriver = config.accessories?.tuner?.device ? findAccessoryDevice(loadAccessoryCatalog(), config.accessories.tuner.device)?.driver : null;
  const accessoryKind = tunerDriver === "ftx1-atas" ? "atas" : tunerDriver === "ftx1-atu" ? "internal" : undefined;
  const wantedKind = TUNER_KINDS.includes(options.tunerKind) ? options.tunerKind : accessoryKind || (radioRole ? null : config.tunerKind) || "internal";
  const tunerKind = cat?.tuner?.[wantedKind] ? wantedKind : cat?.tuner?.internal ? "internal" : "atas";
  const tunerSpec = cat?.tuner?.[tunerKind] || null;
  const tuneLimits = TUNE_MAX_SECONDS[tunerKind];
  const tuneMaxMs = Math.min(tuneLimits.cap, options.tuneMaxSeconds ?? config.tuneMaxSeconds ?? tuneLimits.default) * 1000;
  // Bridge between the accessories layer and the existing tune flow (AC103/AC123 raw CAT or Hamlib G TUNE).
  // Stopping only acts on a tracked raw-CAT tune; a Hamlib tune is run and ended by the radio itself.
  let bridgeClient = null;
  let bridgeTicket = null;
  let lastTuneSwr = null;
  const tunerBridge = {
    async start() {
      lastTuneSwr = null;
      if (cat?.tuner) {
        const refused = await startCatTune(bridgeClient, bridgeTicket);
        if (refused) throw new Error(refused.body.error);
      } else await keyRadio(bridgeTicket, guarded => client.tune(guarded));
    },
    async stop() { if (tune) await pttOff("acoplador: parada"); }
  };
  // The amplifier driver comes from the catalog entry and a local TCP link; it is lazy, so nothing connects until the first use.
  let amplifierDriver = options.amplifier || null;
  const ampConfig = config.accessories?.amplifier;
  const ampCatalogDevice = ampConfig?.device ? findAccessoryDevice(loadAccessoryCatalog(), ampConfig.device) : null;
  if (!amplifierDriver && ampCatalogDevice?.driver && ampConfig.host && ampConfig.port) {
    amplifierDriver = createAmplifierDriver(ampCatalogDevice.driver, createTcpTransport({ host: ampConfig.host, port: ampConfig.port }), { model: ampConfig.model });
  }
  const accessories = createAccessories({
    now, log, swrLimit, tuneMaxSeconds: tuneMaxMs / 1000, config: config.accessories, amplifier: amplifierDriver,
    pollIntervalMs: options.amplifier ? 0 : 1000,
    tuner: options.tuner || tunerBridge,
    assertTx: v2 ? assertTx : undefined
  });
  const useTls = access ? true : radioRole ? false : options.tls ?? !isLoopbackHost(host);
  const identity = access ? access.identity : useTls ? remoteTls.ensure(configDir) : null;
  const radioId = options.radioId ?? config.radioId;
  // In the radio role the radio's rated power is the administrator's value sent by the central; unknown stays the rig maximum.
  // Never below the declared rig maximum: a smaller rated power would make the same RFPOWER fraction look like fewer watts.
  const txRatedW = perm => (radioRole && Number.isFinite(perm?.ratedPowerW) && perm.ratedPowerW > 0 ? Math.max(perm.ratedPowerW, Number.isFinite(rigMaxW) ? rigMaxW : 0) : rigMaxW);
  // The measured watts (PC read) over the rated power; without them, the Hamlib fraction as before. A radio that reports
  // neither (QMX, truSDX) counts at its full rated power, the same worst case the central's permit uses.
  const txPowerFraction = ratedW => (Number.isFinite(rfpowerW) && Number.isFinite(ratedW) && ratedW > 0 ? rfpowerW / ratedW : rig.levels.rfpower ?? (radioRole ? 1 : undefined));
  const rigMaxW = options.rigMaxPowerW ?? config.rigMaxPowerW;
  const guests = v2 ? null : options.guestStore || remoteOps.createGuestStore({ dir: configDir, now });
  const cwMemories = options.cwMemories || createMemoryStore({ dir: configDir });
  const txLog = options.txLog || remoteOps.createTxLog({ file: path.join(configDir, "remote-txlog.jsonl"), now });
  const listenGate = remoteOps.createListenGate({ ...(options.listenLive ?? config.listenLive), now });
  const powerOffCmd = cat?.powerOff || null;
  const wantedUpdate = options.updateCheck ?? config.updateCheck;
  let ownerLabel = "";
  let ownerGuestId = null;
  let txLocation = null;
  let updateInfo = null;
  let updateTimer = null;
  if (options.relay && !radioRole) {
    const merged = normalizeRelay({ ...config.relay, ...options.relay });
    if (!merged) throw new Error("Rele no valido: usa --relay <url https>, --station <id> y --station-secret <secreto>.");
    config.relay = merged;
    writeConfig(configDir, config);
  }
  const relayConfig = config.relay;
  // Without an output device, v2 can never play audio into the radio (VOX could key it). Only the radio agent plays voice
  // (never from a socket of its own), and only through the output the administrator chose for that radio.
  const audio = options.audioService || remoteAudio.createAudio({ ...options.audio, ...(v2 && !radioRole ? { output: "" } : {}), log });
  const audioSockets = new Set();
  let audioTalkerSeq = 0;
  // Receive-only FT8 decoder (remote-ftx.cjs): off until the owner enables it; it only lists decodes and never keys the radio.
  const ftx = createFtx({ audio, now, log, workerFactory: options.ftxWorkerFactory, setInterval: options.ftxSetInterval, clearInterval: options.ftxClearInterval });
  // Optional rotctld rotor (options.rotor = { port, motionEnabled, park, ... }); no rotor commands are sent at startup.
  const rotor = options.rotor ? createRotor({ config: options.rotor, now: options.now, connect: options.rotorConnect }) : null;
  // Read-only DX cluster feed (remote-dxcluster.cjs); tuning to a spot goes through the normal freq command only.
  const dxCluster = createDxCluster({ config: options.dxCluster || config.dxCluster, connect: options.dxConnect, now, log, setTimer: options.dxSetTimer, clearTimer: options.dxClearTimer });
  const relayState = { connected: false };
  const relayBackoff = { min: options.relayBackoffMinMs ?? 1000, max: options.relayBackoffMaxMs ?? 30_000 };

  // A pure EX menu read (no value) cannot key the radio; menu writes still go through the gate.
  // The menu family comes from the catalog profile when there is one, else from the radio's name (v1 / tests).
  const menuFamily = radioSettings.familyOf(options.radio?.id || options.radioId || "");
  // EX menu reads: the FTX-1 through its catalog CAT block; FT-710/FTDX10/FTDX101 read-only maps need none.
  const exMenuLive = () => radioSettings.isExMenuFamily(menuFamily) && (menuFamily !== "ftx1-menu" || Boolean(cat));
  const exMatchers = radioSettings.exMenuMatchers(menuFamily);
  const isFtx1MenuRead = line => exMenuLive() && exMatchers.readLine.test(line);
  // Menus read from the radio itself: QMX menu manager (MM<path>?, MM<path>, ML<n>) or QCX QM (QMm?ss, QMm.ss).
  // These reads only read the configuration menu.
  const discovered = profileCat?.protocol === "qmx"
    ? { family: "qmx-mm", prefix: "mm-", name: "QMX", readLine: qmxMenu.MM_READ_LINE, raw: qmxMenu.MM_RAW_MATCHER, discover: qmxMenu.discoverQmxMenu }
    : profileCat?.protocol === "qcx"
      ? { family: "qcx-qm", prefix: "qm-", name: "QCX", readLine: qcxMenu.QM_READ_LINE, raw: qcxMenu.QM_RAW_MATCHER, discover: qcxMenu.discoverQcxMenu }
      : null;
  const qmxLive = () => discovered !== null;
  // The QMX and QMX+ have their own client: Hamlib gives neither their real mode nor any meter (remote-qmx.cjs).
  const dualCat = options.radio?.dualCat || null;
  const isQmx = profileCat?.protocol === "qmx";
  // Elecraft K3/K3S, KX3, KX2: MN (menu entry) and MP (its value) reads, read-only; MN also selects and leaves an entry.
  const k3Live = () => k3Menu.isElecraftMenuFamily(menuFamily);
  const ftx1Cat = menuFamily === "ftx1-menu" && exMenuLive() ? radioSettings.ftx1CatMatchers() : null;
  const isMenuRead = line => isFtx1MenuRead(line) || Boolean(ftx1Cat?.readLine.test(line)) || (qmxLive() && discovered.readLine.test(line)) || (k3Live() && k3Menu.MN_READ_LINE.test(line));

  const client = options.rigClient || (radioScope === "smartsdr" && options.smartsdr
    ? new SmartSdrRigClient({
      host: options.smartsdr.host, port: options.smartsdr.port, udpPort: options.smartsdr.udpPort,
      receiveUdp: !v2,
      allowTx: options.smartsdr.allowTx === true && (!v2 || (!radioRole && options.txGate !== undefined)),
      assertTx: v2 ? assertTx : undefined, tunePower: options.smartsdr.tunePower, tuneLimit: options.smartsdr.tuneLimit,
      txCapMs: Math.min(txLimitMs, tuneMaxMs), swrLimit, reconnectMs: options.reconnectMs
    })
    : new (isQmx ? qmxLib.QmxClient : RigctldClient)({
      host: options.rigctldHost || (radioRole ? "127.0.0.1" : config.rigctldHost),
      port: options.rigctldPort ?? config.rigctldPort,
      socketFactory: options.socketFactory,
      reconnectMs: options.reconnectMs,
      timeoutMs: options.rigTimeoutMs,
      rawAllow: [...catAllowList(profileCat), ...Object.values(dualCat || {})],
      rawMatchers: [...(exMenuLive() ? [exMatchers.raw] : []), ...(ftx1Cat ? [ftx1Cat.read] : []), ...(qmxLive() ? [discovered.raw] : []), ...(isQmx ? [qmxLib.RAW_MATCHER] : []), ...(k3Live() ? [k3Menu.MN_RAW_MATCHER] : [])],
      catMatchers: ftx1Cat ? [ftx1Cat.write] : [],
      settingMatchers: [...(exMenuLive() ? [exMatchers.write] : []), ...(k3Live() ? [k3Menu.MP_WRITE_MATCHER] : [])],
      rawIdleMs: options.rawIdleMs,
      isTransmitting: () => (client.connected ? Boolean(rig.ptt || agentTx || tune || swrTripped) : null),
      // Last check, when each command is written: in v2, only known receive commands and stops do not need the gate.
      // A QMX tone keys nothing: it shapes the transmission this agent already has on the air, for as long as that lives.
      authorize: v2 ? line => { if (!isReceiveLine(line, profileCat, dualCat) && !isMenuRead(line) && !(isQmx && (qmxLib.RECEIVE_LINE.test(line) || (qmxLib.TONE_LINE.test(line) && ftxTx.active && agentTx && rig.ptt)))) assertTx(); } : null
    }));

  const rig = {
    freq: null, mode: null, passband: null, ptt: false, vfo: null, split: false, txFreq: null, smeter: null,
    levels: emptyReadings(LEVELS), funcs: emptyReadings(FUNCS)
  };
  let otherFreq = null;
  // Second receiver of a radio with `cat.sub` (FTX-1); null while single receive.
  let sub = null;
  // The radio transmits on another VFO than the one `rig.freq` reads (`cat.side`).
  let txAway = false;
  // Whether it transmits on SUB (`cat.side`), and whether split has been read since the last change that may move it.
  let txOnSub = false;
  let splitUnread = false;
  // Unanswered `cat.side` reads in a row; each one holds the rigctld queue, so after SIDE_MISSES_MAX they are only tried every SIDE_RETRY_POLLS.
  let sideMisses = 0;
  // Not read yet since the start, a reconnection or a dual receive change: no known transmit frequency until then.
  let sideUnread = Boolean(cat?.side);
  let caps = emptyCaps();
  let capsDone = false;
  let capsAttempts = 0;
  const unreadable = new Set();
  const controlStats = {};
  const slowMs = options.slowControlMs ?? 1500;
  // Frequency, mode and VFO changes sent, and how many of them a later reading has covered. While they differ, what
  // `rig` holds is what was asked for, not what the radio says: some radios answer "done" and stay where they were.
  let changesSent = 0;
  let changesRead = 0;
  let readFreq = null;
  let wantedFreq = null;
  let agentTx = false;
  let tx = null;
  let swrSince = 0;
  let swrReadAt = 0;
  let swrTripped = false;
  let meterTrace = [];
  let tune = null;
  let tuneResult = null;
  let hamlibRun = null;
  let tuneSeq = 0;
  let powerHead = null;
  // Set power in watts from the raw PC read; undefined while unknown or unparsable (callers keep their conservative path).
  let rfpowerW;
  // Hamlib rfpower level at the time of the PC read: a different polled level means the watts are stale.
  let rfpowerLevel;
  const dropPowerW = () => { rfpowerW = undefined; rfpowerLevel = undefined; };
  let powerLogged = false;
  const extraMeters = {};
  let tuneWasActive = false;
  let keyedBeforeDrop = false;
  let startupRemoteActivity = options.remoteActivity === true;
  // Remote menu settings: only radios with a sourced CAT menu map (FTX-1) get a live service; others get the read-only model.
  const settingsFamily = qmxLive() ? discovered.family : menuFamily; // qmx-mm / qcx-qm items come from the radio
  const menuUnlocks = options.menuUnlocks === undefined ? config.menuUnlocks || [] : menuUnlocksOf(options.menuUnlocks);
  if (menuUnlocks.length) log(`settings menu unlocks set by the station owner: ${menuUnlocks.join(", ")}`);
  const ftx1Live = exMenuLive;
  // QMX / QCX: the menu is read from the radio once per CAT connection; null until discovered.
  let qmxItems = null;
  let qmxDiscovering = false;
  const liveFor = id => (id === "power-w" ? Boolean(powerItem()) : id.startsWith("hl:") ? caps.detected : qmxLive() && id.startsWith(discovered.prefix) ? Array.isArray(qmxItems) : k3Live() && id.startsWith("mn-") ? true : ftx1Live() || civLive());
  // RF power in watts: FTX-1 PC with the head the radio reports; other radios L RFPOWER over the declared rated watts.
  let powerRatedW = null;
  const powerContext = () => ({ pc: cat?.power === "PC", head: powerHead, ratedW: powerRatedW ?? (Number.isFinite(rigMaxW) && rigMaxW > 0 ? rigMaxW : null) });
  const powerItem = () => (cat?.power === "PC" || caps.level?.RFPOWER?.set ? radioSettings.powerSetting(powerContext) : null);
  // Icom 1A 05 menus are writable only while the CI-V broker owns the port (remote-radio-agent.cjs passes a getter).
  const civBrokerOf = () => (typeof options.civBroker === "function" ? options.civBroker() : options.civBroker) || null;
  const civFamily = radioSettings.familySettings(settingsFamily).some(setting => setting.civ);
  const civLive = () => civFamily && Boolean(civBrokerOf());
  let civCodec = null;
  const civCodecFor = broker => (civCodec?.broker === broker ? civCodec.codec : (civCodec = { broker, codec: radioSettings.brokerCivCodec(broker) }).codec);
  const settingsService = radioSettings.createSettingsService({
    settings: () => [
      // The QMX levels do not go through Hamlib (QmxClient), and its own menu has the rest.
      ...(isQmx ? [] : radioSettings.frontPanelSettings(caps)),
      ...[powerItem()].filter(Boolean),
      ...(qmxItems || []),
      ...(ftx1Live()
        ? radioSettings.familySettings(settingsFamily, undefined, { unlocks: menuUnlocks })
        : civLive()
          ? radioSettings.familySettings(settingsFamily, undefined, { unlocks: menuUnlocks }).map(setting => (setting.civ ? { ...setting, codec: civCodecFor(civBrokerOf()) } : setting))
          : radioSettings.familySettings(settingsFamily).map(setting => ({ ...setting, writable: false })))
    ],
    menuUnlocks,
    send: async (command, opts) => {
      // Writes use the narrow settings path: it never opens the TX gate and refuses keying lines and TX.
      if (opts.read) {
        if (/^[lLuU] [A-Z0-9_]+/.test(command)) return client.send(command, { read: true, timeoutMs: opts.timeoutMs || 2000 });
        return client.sendRaw(command, { ...opts, timeoutMs: opts.timeoutMs || 2000, abandon: true });
      }
      // K3 menu selection (MNnnn / MN255): no reply and no value, so it takes the read path, not the settings write path.
      if (opts.menuSelect) {
        if (!k3Live() || !/^MN\d{3}$/.test(command)) throw new Error("menu selection not allowed");
        return client.sendRaw(command, { read: false, timeoutMs: opts.timeoutMs || 2000 });
      }
      if (opts.power) await client.sendPower(command, { approved: command, timeoutMs: opts.timeoutMs || 2000 });
      else await client.sendSetting(command, { approved: command, timeoutMs: opts.timeoutMs || 2000 });
      return null;
    },
    isTransmitting: () => (client.connected ? Boolean(rig.ptt || agentTx || tune || swrTripped) : null),
    // With the broker the radio itself must answer "not transmitting" (1C 00), inside the section that holds Hamlib's TX.
    confirmRx: async () => {
      const broker = civBrokerOf();
      if (!broker || options.radio?.transmit === false) return true;
      return (await broker.readPtt()) === false;
    },
    exclusive: fn => { const broker = civBrokerOf(); return broker ? broker.settingsSection(fn) : fn(); },
    now, log
  });
  let stopping = 0;
  const stopRuns = new Set();
  let lastStopOk = null;
  let emergency = false;
  let retryTimer = null;
  let meterBusy = false;
  let meterGen = 0;
  let pttEpoch = 0;
  let meterCycle = 0;
  let meterTimer = null;
  let notice = null;
  const meterOff = new Set();
  let txStart = 0;
  let lastBeat = 0;
  // v2: which press of which window holds the PTT (task 5). Legacy mode keeps its own rules.
  const keying = createKeying();
  let owner = null;
  let ownerSeen = 0;
  // v2 counters: each new period of control, each stop, each attempt to key the radio, and attempts still in progress.
  let controlGen = 0;
  let stopCount = 0;
  let keyStarts = 0;
  let keyOps = 0;
  let networkDown = false;
  let lanTimer = null;
  let pollTimer = null;
  let watchdog = null;
  let sseTimer = null;
  let keepAliveTimer = null;
  let aliveTimer = null;
  let pollCount = 0;
  let polling = false;
  let closing = false;
  const sseClients = new Set();
  const commandTimes = [];

  // Voice uplink (radio role only). Frames come from the central over IPC and are played only while this agent's own PTT is
  // keyed and the central said that key-down is a voice one; silence for TX_AUDIO_TIMEOUT_MS releases the PTT. This is in
  // addition to the control-loss release and every other watchdog.
  const txAudioClock = options.txAudioClock || monotonic;
  const txJitterMs = Number.isFinite(options.txJitterMs) && options.txJitterMs >= 0 ? options.txJitterMs : TX_JITTER_MS;
  const txVoice = { keyed: false, lastAt: 0, playing: false, queue: [], timer: null };
  function voiceReset() {
    clearTimeout(txVoice.timer);
    Object.assign(txVoice, { keyed: false, lastAt: 0, playing: false, queue: [], timer: null });
  }
  function voiceFlush() {
    clearTimeout(txVoice.timer);
    txVoice.timer = null;
    txVoice.playing = true;
    const queued = txVoice.queue;
    txVoice.queue = [];
    for (const packet of queued) audio.txWrite(packet);
  }
  function voiceBegin() {
    if (!radioRole || !(agentTx && rig.ptt) || tune || hamlibRun || cwGuard.active()) return;
    // Without an output the voice cannot be played: the key-down is undone instead of left on with no audio.
    if (!audio.tx) { pttOff("sin salida de audio para TX"); return; }
    voiceReset();
    txVoice.keyed = true;
    txVoice.lastAt = txAudioClock();
  }
  function voiceFrame(packet) {
    if (!txVoice.keyed || !(agentTx && rig.ptt)) return;
    if (!(packet instanceof Uint8Array) || packet.length === 0 || packet.length > 1024) return;
    txVoice.lastAt = txAudioClock();
    if (txVoice.playing) { audio.txWrite(packet); return; }
    txVoice.queue.push(Buffer.from(packet));
    if (txVoice.queue.length * TX_FRAME_MS >= txJitterMs) voiceFlush();
    else if (!txVoice.timer) { txVoice.timer = setTimeout(voiceFlush, txJitterMs); txVoice.timer.unref?.(); }
  }
  // FT8/FT4 uplink (radio role only): the central keyed this agent's PTT for one operator request and then sends the
  // order to play it. The waveform is synthesised here, played once and the PTT is released at its end. Any PTT-off before
  // the end discards what is still queued; nothing is ever repeated.
  const ftxTimeScale = Number.isFinite(options.ftxTimeScale) && options.ftxTimeScale > 0 ? options.ftxTimeScale : 1;
  const ftxTx = { active: false, finished: false, timer: null };
  const qmxIdle = () => client.connected && !rig.ptt && !agentTx && !tune && stopping === 0 && !closing;
  const qmxPanel = isQmx ? qmxLib.createPanel({ client, now, idle: qmxIdle }) : null;
  // True until the radio's own CAT timeout is known to be off; a restarted agent does not know how the last one left it.
  let qmxGuarded = true;
  let qmxKeying = false; // a key-down is on its way: the poll must not switch the radio's timeout off behind it
  let firmwareTries = 0;
  function ftxReset() {
    clearTimeout(ftxTx.timer);
    Object.assign(ftxTx, { active: false, finished: false, timer: null });
  }
  function ftxBegin(message) {
    if (!radioRole || !(agentTx && rig.ptt) || tune || hamlibRun || cwGuard.active() || ftxTx.active || txVoice.keyed) return;
    let rendered;
    try {
      const request = ftxTxLib.parseRequest({ mode: message.mode, message: message.message, slot: message.slot, audioHz: message.audioHz });
      const plan = isQmx && rig.mode === "PKTUSB" ? ftxTxLib.toneSchedule(request.mode, request.message, request.audioHz) : null;
      if (plan) { ftxTones(plan); return; }
      if (!audio.tx || typeof audio.txPcm !== "function") { pttOff("sin salida de audio para TX"); return; }
      // The QMX in its digital mode measures the tone and makes its own signal: sound under 80 % of full scale ("Rise threshold")
      // gives no power at all, and more of it does not overdrive anything.
      rendered = ftxTxLib.renderPcm(request.mode, request.message, request.audioHz, isQmx && rig.mode === "PKTUSB" ? 1.9 : 1);
    } catch { pttOff("mensaje FT8 no válido"); return; }
    ftxTx.active = true;
    const lead = rendered.pcm.subarray(0, rendered.lead);
    if (!audio.txPcm(lead) || !audio.txPcm(rendered.pcm.subarray(rendered.lead))) { pttOff("sin salida de audio para TX"); return; }
    ftxTx.timer = setTimeout(() => { ftxTx.finished = true; pttOff("fin de la transmisión FT8/FT4"); }, rendered.durationMs / ftxTimeScale);
    ftxTx.timer.unref?.();
  }
  // The QMX in its digital mode makes the tones itself: no sound card and no audio level to set.
  function ftxTones({ tones, leadMs }) {
    ftxTx.active = true;
    const began = txBegins;
    const live = () => ftxTx.active && txBegins === began && agentTx && rig.ptt && !closing;
    qmxLib.playTones({ client, tones, leadMs, live, timeScale: ftxTimeScale }).then(done => {
      if (!done || !live()) return;
      ftxTx.finished = true;
      pttOff("fin de la transmisión digital");
    }, error => {
      if (!live()) return;
      log(`Tonos de la QMX: ${error.message}`);
      pttOff("la radio no acepta los tonos");
    });
  }
  const ownerActive = () => owner !== null && now() - ownerSeen < CONTROL_IDLE_MS;
  const isTransmitting = () => Boolean(rig.ptt || agentTx || tune);
  const stationDevices = options.stationDevices || stationDevicesLib.createStationDevices({
    devices: stationDevicesLib.devicesFromConfig(v2 ? config.devices.map(entry => ({ ...entry, enabled: false })) : config.devices, { isTransmitting, serialFactory: options.serialFactory }),
    isTransmitting
  });
  let rotorLockHeld = false;

  // Satellite mode is a split between bands: it also transmits on another frequency than the one shown.
  const inSplit = () => rig.split || txAway || rig.funcs.sat === true;

  function snapshot(clientId) {
    const active = ownerActive();
    const activeTune = tune || hamlibRun;
    const view = {
      connected: client.connected,
      freq: rig.freq,
      mode: rig.mode,
      passband: rig.passband,
      ptt: rig.ptt,
      vfo: rig.vfo,
      split: inSplit(),
      ...(inSplit() ? { txFreq: rig.txFreq } : Number.isSafeInteger(otherFreq) ? { otherFreq } : {}),
      smeter: rig.smeter,
      levels: { ...rig.levels, ...(Number.isFinite(rfpowerW) ? { rfpowerW } : {}) },
      ...(Number.isFinite(rfpowerW) && powerHead ? { powerHead: powerHead === 2 ? "spa1" : "field" } : {}),
      funcs: { ...rig.funcs },
      ...(rig.funcs.dual && sub ? { sub: { ...sub } } : {}),
      caps: canSetMode ? capsView() : { ...capsView(), setMode: false },
      ...(profileCat?.firmware ? { firmware: rig.firmware ?? null } : {}),
      ...(isQmx ? { panel: "qmx" } : {}),
      txSeconds: rig.ptt ? Math.max(0, Math.floor((now() - txStart) / 1000)) : 0,
      tx: rig.ptt && tx ? { ...tx, fraction: { ...tx.fraction } } : null,
      txAlert: swrTripped ? "swr" : null,
      cw: { enabled: cwGuard.enabled, active: Boolean(cwGuard.active()), maxSeconds: cwMaxSeconds },
      tune: activeTune ? { kind: activeTune.kind, seconds: Math.max(0, Math.floor((now() - activeTune.startedAt) / 1000)), maxSeconds: Math.round(tuneMaxMs / 1000) } : null,
      tuneResult: tuneResult ? { ...tuneResult } : null,
      txEnabled: txEnabledNow(),
      txInhibit: txInhibit.snapshot(),
      meters: metersView(),
      notice: notice && now() - notice.at < NOTICE_MS ? { id: notice.id, text: notice.text } : null,
      accessories: accessories.snapshot(),
      operator: !active ? null : owner === clientId ? "me" : "other",
      relay: { configured: Boolean(relayConfig), connected: relayState.connected }
    };
    if (!v2) return view;
    const readOnly = (list, name) => (list[name] ? { ...list, [name]: { ...list[name], set: false } } : list);
    const amplifier = { ...view.accessories.amplifier, operateAllowed: false };
    // A v2 agent without a central stays receive only.
    if (!radioRole) {
      return {
        ...view,
        txEnabled: false,
        cw: { ...view.cw, enabled: false },
        caps: { ...view.caps, tune: false, level: readOnly(view.caps.level, "RFPOWER"), func: readOnly(view.caps.func, "TUNER") },
        accessories: { amplifier, tuner: { ...view.accessories.tuner, supported: false } }
      };
    }
    // Behind the central, power is never changed remotely. Tune, the tuner function and CW are shown as the radio supports them:
    // the central's per-client verdict (txEnabled/txReason) decides whether they can be used, and CW keeps the agent's own switch.
    return {
      ...view,
      caps: { ...view.caps, level: readOnly(view.caps.level, "RFPOWER") },
      accessories: { amplifier, tuner: view.accessories.tuner }
    };
  }

  function setNotice(text) {
    notice = { id: (notice?.id || 0) + 1, text, at: now() };
  }

  // Normalized meters for the consoles (remote-meters.cjs): TX meters while keyed, the S-meter in RX.
  function metersView() {
    const out = {};
    if (rig.ptt && tx) {
      for (const key of ["po", "swr", "alc"]) {
        if (tx[key] === null) continue;
        out[key] = cat ? normalizeMeter(key, tx[key], { head: powerHead }) : normalizeLevel(key, tx[key]);
      }
      for (const [key, value] of Object.entries(extraMeters)) out[key] = normalizeMeter(key, value);
    } else if (Number.isFinite(rig.smeter)) out.smeter = normalizeLevel("smeter", rig.smeter);
    return out;
  }

  // Remote CW (remote-cw.cjs): the radio's own keyer sends the text; the guard is off by default, one message at a time and time capped.
  let cwAllowed = options.cwEnabled ?? config.cwEnabled === true;
  const cwGuard = createCwGuard({
    enabled: () => cwAllowed,
    now,
    isBlocked: () => swrTripped || emergency || tune !== null || rig.ptt || closing
  });
  const cwMaxSeconds = options.cwMaxSeconds ?? config.cwMaxSeconds ?? 60;
  let cwTimer = null;

  // QSO book, ADIF, optional QRZ.com lookup and operator-triggered LoTW upload (remote-qsl.cjs). Nothing here keys the radio.
  const qsl = remoteQsl.createQslService({
    dir: configDir, config, now, log, request: options.qslRequest, spawn: options.qslSpawn, tmpdir: options.qslTmpdir
  });

  // The CI-V frame has no transport through rigctld here: Icom models use the Hamlib send_morse baseline.
  function planCw(text, planOptions) {
    const plan = planCwSend(options.radio, text, planOptions);
    return plan.via === "civ" ? planCwSend({ ...options.radio, id: "hamlib-baseline" }, text, planOptions) : plan;
  }

  let cwStops = 0;
  async function cwHalt({ profileStop = false, silent = false } = {}) {
    cwStops += 1;
    clearTimeout(cwTimer);
    cwTimer = null;
    // A CW that ends on its own also ends its v2 press.
    keying.clear();
    let steps = cwGuard.stop();
    // A stop request also reaches a keyer this agent did not start (a restart, another console).
    if (profileStop && !steps.length) {
      try { steps = planCw("E").stop; } catch { steps = []; }
    }
    if (silent || !client.connected) return;
    for (const step of steps) {
      try { await (step === "\\stop_morse" ? client.stopMorse({ priority: true }) : client.sendKeyer(step, { priority: true })); } catch (error) { log(`CW stop: ${error.message}`); }
    }
  }

  const QMX_LOCKED = "La radio se ha bloqueado por ROE alta. Revisa la antena o la carga y quita el bloqueo en la propia radio: apágala y enciéndela.";
  async function startCw(command, ticket) {
    if (!cwGuard.enabled) return { status: 403, body: { error: "El CW remoto está desactivado (acción explícita del operador)." } };
    const radio = options.radio;
    const stops = cwStops;
    let style = null;
    // Asked before the checks below, so nothing can change between them and the first keyer command.
    if (isQmx) {
      try {
        if (await client.swrLocked()) return { status: 409, body: { error: QMX_LOCKED } };
        style = await client.keyerStyle();
      } catch (error) { return { status: 502, body: { error: `rigctld: ${error.message}` } }; }
      if (cwStops !== stops) return { status: 409, body: { error: "Envío de CW cancelado." } };
      if (inPersonTx()) return { status: 409, body: { error: "La radio se está usando en persona." } };
    }
    const outOfBand = txRefusal();
    if (outOfBand) return outOfBand;
    if (isQmx && !["CW", "CWR"].includes(rig.mode)) return { status: 409, body: { error: "Pon la radio en CW para enviar CW." } };
    if (isQmx && style === null) return { status: 409, body: { error: "La radio está ocupada: espera a que termine de enviar CW." } };
    let plan;
    try {
      const planOptions = { wpm: command.wpm, slot: command.slot, maxSeconds: cwMaxSeconds, ts480: style === "ts480" };
      plan = planCw(command.text, planOptions);
    } catch (error) {
      if (error.name !== "CwError") throw error;
      return { status: error.code === "unsourced" ? 501 : 400, body: { error: error.message } };
    }
    try { cwGuard.authorize(plan); }
    catch (error) { return { status: error.code === "busy" ? 409 : error.code === "blocked" ? 423 : 403, body: { error: error.message } }; }
    // A radio that takes no speed may still be sending when the estimated time ends: that end must not cut it.
    let silent = false;
    try {
      if (plan.via === "hamlib") {
        try { await keyRadio(ticket, guarded => client.setKeyerSpeed(command.wpm ?? 20, guarded)); }
        catch (error) { if (typeof error.code !== "number") throw error; silent = true; }
        if (cwStops !== stops) return { status: 409, body: { error: "Envío de CW cancelado." } };
        await keyRadio(ticket, guarded => client.sendMorse(plan.text, guarded));
      } else for (const step of plan.steps) {
        if (cwStops !== stops) return { status: 409, body: { error: "Envío de CW cancelado." } };
        await keyRadio(ticket, guarded => client.sendKeyer(step, guarded));
      }
    } catch (error) {
      await cwHalt();
      if (error.refusal) return error.refusal;
      return { status: 502, body: { error: `rigctld: ${error.message}` } };
    }
    cwTimer = setTimeout(() => { cwHalt({ silent }); }, (plan.seconds + 1) * 1000);
    cwTimer.unref?.();
    return null;
  }

  let txBegins = 0;
  let permitRatedW = null;
  function setRigPtt(on, { keepLog = false } = {}) {
    // Any PTT edge starts a fresh meter generation so a read left over from the previous transmission cannot block or pollute this one.
    if (on !== rig.ptt) { pttEpoch += 1; meterGen += 1; meterBusy = false; for (const key of Object.keys(extraMeters)) delete extraMeters[key]; }
    if (on && !rig.ptt) {
      audio.txBegin?.();
      txStart = now();
      tx = { po: null, swr: null, alc: null, powerSetW: null, source: cat ? "raw" : "hamlib", fraction: { po: null, swr: null, alc: null } };
      swrSince = 0;
      meterTrace = [];
      meterCycle = 0;
      const pct = rig.levels.rfpower;
      const setW = Number.isFinite(rfpowerW) ? rfpowerW : null;
      // The permit's rated power (the administrator's, behind the central) is what the central used for the watts.
      const loggedRatedW = Number.isFinite(permitRatedW) && permitRatedW > 0 ? permitRatedW : rigMaxW;
      txBegins += 1;
      txLog.begin({
        operator: ownerActive() ? ownerLabel : "local", radio: radioId, freq: emissionFreq(),
        powerPct: setW !== null && loggedRatedW > 0 ? round3(setW / loggedRatedW) : Number.isFinite(pct) ? pct : null,
        powerW: setW !== null ? setW : Number.isFinite(pct) && loggedRatedW ? Math.round(pct * loggedRatedW * 10) / 10 : null,
        location: ownerActive() ? txLocation : null
      });
      setImmediate(pollTxMeters);
    }
    rig.ptt = on;
    if (!on) {
      // An early release discards what is still queued; the normal end lets the tail play out.
      const abort = ftxTx.active && !ftxTx.finished;
      // A high SWR only means something next to the power read with it, so that transmission's readings go to the log.
      if (meterTrace.some(entry => entry.swr > (cat ? swrRawLimit : swrLimit))) {
        log(`Medidores TX (ms:PO/ROE/ALC): ${meterTrace.map(entry => `${entry.ms}:${entry.po ?? "-"}/${entry.swr ?? "-"}/${entry.alc ?? "-"}${entry.hiSwr ? "!" : ""}`).join(" ")} (! = aviso Hi-SWR de la radio: ${meterTrace.some(entry => typeof entry.hiSwr === "boolean") ? "leído" : "no leído"})`);
      }
      meterTrace = [];
      agentTx = false; tx = null; swrSince = 0; txLocation = null; if (!keepLog) txLog.end(); voiceReset(); ftxReset();
      if (abort) audio.txBegin?.(); else audio.txRelease?.();
    }
  }

  // Ordered stop (tuner stop, raw txOff, Hamlib T 0); `tuner` says a tune may be active.
  // `guarded` stops (PTT off, tune end) are watched by the hang watchdog; the connect-time one is not.
  async function runStop({ tuner = false, guarded = true, ptt = true } = {}) {
    stopCount += 1;
    if (guarded) stopping += 1;
    const run = stopSequence(client, { cat, tunerKind, tuner, stepMs, log, ptt });
    stopRuns.add(run);
    try {
      const ok = await run;
      lastStopOk = ok === true;
      return ok;
    } catch (error) {
      lastStopOk = false;
      throw error;
    } finally {
      stopRuns.delete(run);
      if (guarded) stopping -= 1;
    }
  }

  // close() must not drop the client under an in-flight stop: wait for it (bounded) and retry once if it did not take.
  async function settleStopBeforeClose(wasEmergency) {
    if (!client.connected || (stopRuns.size === 0 && !wasEmergency)) return;
    let timer;
    let timedOut = false;
    if (stopRuns.size > 0) {
      const settled = Promise.allSettled([...stopRuns]);
      await Promise.race([settled, new Promise(resolve => { timer = setTimeout(() => { timedOut = true; resolve(); }, stepMs * 5 + 500); })]);
      clearTimeout(timer);
    }
    if (!client.connected) return;
    if (!timedOut && lastStopOk === true) { log("close: in-flight stop completed"); return; }
    log(`close: final stop sequence (${timedOut ? "in-flight stop timed out" : wasEmergency ? "pending stop retry" : "in-flight stop failed"})`);
    try {
      const ok = await Promise.race([
        runStop({ tuner: true, guarded: false }),
        new Promise(resolve => { timer = setTimeout(() => resolve(false), stepMs * 5 + 500); })
      ]);
      log(`close: final stop sequence ${ok ? "acknowledged" : "failed"}`);
    } catch (error) { log(`close: final stop sequence failed: ${error.message}`); }
    finally { clearTimeout(timer); }
  }

  function endEmergency() {
    emergency = false;
    clearInterval(retryTimer);
    retryTimer = null;
  }

  // Last raw SWR read while still transmitting during the tune; falls back to one bounded read when there is none.
  async function readFinalSwrRaw(run, fresh = true) {
    if (!cat?.meters?.swr) return null;
    if (Number.isFinite(run?.lastSwr)) return run.lastSwr;
    if (!fresh || closing || !client.connected) return null;
    const cmd = cat.meters.swr;
    let timer;
    try {
      const value = await Promise.race([
        client.sendRaw(cmd, { read: true, timeoutMs: meterReadMs }).then(reply => parseRawMeter(reply, cmd)),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 800); })
      ]);
      return Number.isFinite(value) ? value : null;
    } catch { return null; } finally { clearTimeout(timer); }
  }

  // One fresh read of the radio's PTT state: true when it reports RX, false when still keyed, null when it cannot be read.
  async function readTxOff() {
    // Hamlib answers from its own memory just after a stop; the (tr)uSDX broker knows whether the radio obeyed.
    if (options.audio?.cable?.onAir()) return false;
    let timer;
    try {
      const read = cat
        ? client.sendRaw(cat.txState, { read: true, timeoutMs: meterReadMs, abandon: true, fresh: true }).then(reply => {
          const match = /^TX(\d);?$/.exec(reply || "");
          return match ? match[1] === "0" : null;
        })
        : client.getPtt({ strict: true, timeoutMs: meterReadMs }).then(ptt => (ptt === null ? null : !ptt));
      return await Promise.race([read, new Promise(resolve => { timer = setTimeout(() => resolve(null), meterReadMs + 500); })]);
    } catch { return null; } finally { clearTimeout(timer); }
  }

  // RX is confirmed only by two consecutive fresh reads after the stop order (see remote-rxconfirm.cjs).
  // `windowMs` may be shorter than the design's 5 s maximum (stricter), e.g. for the tune's three stop attempts.
  const readTxOffConfirmed = ({ windowMs = Math.max(5000, meterReadMs * 5) } = {}) => confirmRx(readTxOff, { readTimeoutMs: meterReadMs, windowMs });

  // Keeps sending the stop sequence until one gets through (a stop that did not take).
  function startStopRetry() {
    if (emergency || closing) return;
    emergency = true;
    const retry = () => {
      if (!emergency || closing) { endEmergency(); return; }
      if (client.connected) runStop({ tuner: true }).then(ok => { if (ok) endEmergency(); });
    };
    retry();
    retryTimer = setInterval(retry, hangRetryMs);
    retryTimer.unref?.();
  }

  const reasonCode = reason => {
    if (reason === "sin latido") return "heartbeat";
    if (reason === "límite de TX") return "tx-limit";
    if (reason.startsWith("tiempo máximo")) return "time-cap";
    if (reason === "ROE alta") return "swr-trip";
    if (reason.startsWith("Hi-SWR")) return "hi-swr";
    if (reason === "cierre del agente") return "closing";
    return "operator";
  };

  // Ends a tune exactly once: final SWR, stop sequence, TX-off readback, then the result is kept in tuneResult.
  // `tune` stays set until the very end so nothing else (poll, watchdog, SWR trip) can re-enter or clear it early.
  // `outcome` null = the radio left tune by itself; time-cap is reported as "timeout", every other cut as "fail".
  function endTune(run, outcome, reason, detail = "") {
    if (run.ending) return run.ending;
    run.ending = (async () => {
      const check = run.check;
      if (outcome) check.cut(outcome, reason);
      else if (!check.finished()) check.cut("fail", "other");
      // Natural ATAS end without the tuner busy bit ever seen: nothing proves a tune ran (2 m / 70 cm bench, 1 s).
      else if (run.kind === "atas") check.evidence(run.tuningSeen);
      check.tick(Math.max(0, Math.round((now() - run.startedAt) / 1000)));
      // Any cut stops the transmitter first: only the last SWR already read while keyed is used, never a new read.
      const settled = !outcome;
      // Hamlib radios already report the SWR as a ratio; raw-CAT radios report RM6 0-255 (one shared conversion).
      let swrRaw = null;
      let ratio = null;
      if (run.kind === "hamlib") ratio = Number.isFinite(run.lastSwr) ? run.lastSwr : null;
      else {
        swrRaw = await readFinalSwrRaw(run, settled);
        ratio = Number.isFinite(swrRaw) ? Math.min(99, swrFromRaw(swrRaw)) : null;
      }
      check.finalSwr(ratio);
      check.stopping();
      setRigPtt(false);
      if (await runStop({ tuner: true })) endEmergency();
      let rx = await readTxOffConfirmed({ windowMs: TUNE_CONFIRM_MS });
      for (let attempt = 0; !rx.ok && attempt < 2 && !closing && client.connected; attempt += 1) {
        await runStop({ tuner: true });
        rx = await readTxOffConfirmed({ windowMs: TUNE_CONFIRM_MS });
      }
      if (!rx.ok && !closing) startStopRetry();
      check.verified(rx.ok);
      const result = check.result();
      const swrText = Number.isFinite(swrRaw) ? ` (ROE bruta ${Math.round(swrRaw)}/255)` : ratio !== null ? ` (ROE ${ratio.toFixed(1)}:1)` : "";
      let text;
      if (result.reason === "not-started") text = TUNE_FAILED;
      else if (result.reason === "unconfirmed") text = "La radio no ha confirmado la sintonía (Hamlib no informa del estado del sintonizador)";
      else if (result.reason === "tx-stuck") text = "Sintonía terminada pero la radio sigue en TX: se reintenta la parada";
      else if (result.reason === "swr-high") text = `Sintonía terminada con ROE alta${swrText}`;
      else if (result.reason === "no-tune-evidence") text = `Sintonía sin verificar: la radio no indicó que el sintonizador trabajara${swrText}`;
      else if (!outcome) text = TUNE_DONE + swrText;
      else if (reason === "time-cap" && run.kind === "atas") text = `Sintonía cortada a los ${result.seconds} s${swrText}: la antena no ha sintonizado`;
      else text = `Sintonía abortada: ${detail || reason}${swrText}`;
      log(outcome || result.outcome !== "success" ? `Sintonía abortada: ${detail || reason || result.reason}` : TUNE_DONE + swrText);
      tuneSeq += 1;
      tuneResult = { id: tuneSeq, ...result, swrRaw: Number.isFinite(swrRaw) ? Math.round(swrRaw) : null, at: now() };
      setNotice(text);
      if (tune === run) tune = null;
      if (hamlibRun === run) hamlibRun = null;
      // A tune that ends on its own also ends its v2 press.
      keying.clear();
    })();
    return run.ending;
  }

  // Frequency a new key-up would use; null when unknown.
  const emissionFreq = () => (inSplit() ? rig.txFreq : rig.freq);
  const txFreq = () => (sideUnread || splitUnread || changesSent !== changesRead ? null : emissionFreq());
  // The transmit side's own mode is not read in split, so it is judged as FM: wide, and to both sides of the carrier.
  const emissionMode = () => (inSplit() ? ["FM", 0] : [rig.mode, rig.passband]);

  // The v2 transmit gate. Only `null` allows TX: another value, or an error, refuses it. Stops never ask.
  function gateRefusal() {
    let verdict;
    try { verdict = txGate(); } catch { /* refused below */ }
    if (verdict === null) return null;
    return { status: 403, body: { error: typeof verdict === "string" && verdict ? verdict : TX_UNAVAILABLE } };
  }

  const refusalError = refusal => Object.assign(new Error(refusal.body.error), { refusal });

  function assertTx() {
    const refusal = gateRefusal();
    if (refusal) throw refusalError(refusal);
  }

  // Each v2 attempt to key the radio has its own ticket. Any stop, or losing control, cancels it. Otherwise a key-down
  // waiting in the queue could be sent after a stop, because stops go ahead of it.
  function openTicket(clientId) {
    keyStarts += 1;
    return { clientId, control: controlGen, stops: stopCount };
  }

  function ticketRefusal(ticket) {
    if (!v2) return null;
    const refusal = gateRefusal();
    if (refusal) return refusal;
    const valid = ticket && !closing && ticket.stops === stopCount && ticket.control === controlGen &&
      owner === ticket.clientId && ownerActive() && hasAccess(owner, "control");
    return valid ? null : { status: 409, body: { error: "Transmisión cancelada." } };
  }

  // Every command that keys the radio goes through here. It is checked now, and again when it is written to the radio.
  function keyRadio(ticket, command) {
    if (!v2) return command();
    const guard = () => {
      const refusal = ticketRefusal(ticket);
      if (refusal) throw refusalError(refusal);
    };
    guard();
    return command({ guard });
  }

  // Every key-up (PTT, tune, CW) asks here before anything is sent; PTT off never does.
  // Out-of-band inhibit (remote-txsafety.cjs): a new key-up needs a known frequency and mode whose emission stays inside a configured range.
  function txRefusal() {
    const closed = gateRefusal();
    if (closed) return closed;
    if (!txEnabledNow()) {
      const error = "TX desactivada en esta estación (solo recepción). Solo se activa en el propio equipo.";
      log(error);
      return { status: 403, body: { error, code: "tx-disabled" } };
    }
    const verdict = txInhibit.evaluate(txFreq(), ...emissionMode());
    if (verdict.state === "inside" || verdict.state === "not-configured") return null;
    const unknown = verdict.state === "unknown";
    const error = unknown && inSplit()
      ? "Split activo: no se conoce la frecuencia de emisión. Desactívalo para transmitir con rangos de emisión permitidos."
      : unknown
      ? "Frecuencia o modo desconocidos: no se transmite sin comprobar los rangos de emisión permitidos."
      : `Fuera de los rangos de emisión permitidos (${verdict.span.low} a ${verdict.span.high} Hz).`;
    log(error);
    return { status: 409, body: { error, code: unknown ? "tx-range-unknown" : "tx-out-of-band", span: verdict.span } };
  }

  // Cuts a transmission the agent keyed when the emission leaves every range. An unknown reading (one failed poll) never cuts it,
  // and during a tune the mode the radio reports is not evaluated (the FTX-1 switches to CW-L during an ATAS tune).
  function checkTxRange() {
    if (!txInhibit.configured) return;
    const tuning = tune !== null || hamlibRun !== null;
    const verdict = txInhibit.observe(emissionFreq(), ...emissionMode(), { tuning });
    if (verdict.state === "outside" && !tuning && ((agentTx && rig.ptt) || cwGuard.active())) pttOff("fuera de banda");
  }

  // In-person TX (PTT on that the agent did not key, design 16.3) is never cut by the agent; the radio role refuses to touch it.
  const inPersonTx = () => radioRole && rig.ptt === true && !agentKeyed() && (radioState !== "blocked" || ipcLost) && !emergency;

  // force is for hardware protections only (design 16.3 exception: TX limits are never weakened, so they still cut in-person TX).
  async function pttOff(reason, { force = false } = {}) {
    keying.clear();
    if (!force && inPersonTx()) { log(`PTT off omitido (uso en persona): ${reason}`); return false; }
    stopCount += 1;
    log(`PTT off: ${reason}`);
    if (cwGuard.active()) cwHalt();
    const run = tune || hamlibRun;
    if (run) {
      const code = reasonCode(reason);
      // A cut at the time cap is a timeout (not a failure); every other cut is a failure.
      await endTune(run, code === "time-cap" ? "timeout" : "fail", code, reason).catch(error => log(`sintonía: ${error.message}`));
      if (tune === run) tune = null;
      if (hamlibRun === run) hamlibRun = null;
      return;
    }
    // The operations log entry is stamped once the stop is confirmed, so its duration covers the real RF time.
    const began = txBegins;
    setRigPtt(false, { keepLog: true });
    try { if (await runStop({ tuner: false })) endEmergency(); }
    finally { if (txBegins === began) txLog.end(); }
  }

  // Radios with a raw-CAT tuner override are driven through it, whatever Hamlib reports.
  const withCatCaps = value => {
    const func = { ...value.func, ...(cat?.tuner ? { TUNER: { get: true, set: true } } : {}), ...(dualCat ? { DUAL_WATCH: { get: true, set: true } } : {}) };
    return { ...value, func, tune: value.tune || Boolean(cat?.tuner) };
  };

  async function detectCaps() {
    if (capsDone) return;
    capsAttempts += 1;
    try {
      caps = withCatCaps({ ...(await client.dumpCaps()), detected: true });
      capsDone = true;
      log(`capacidades: ${Object.keys(caps.level).length} niveles, ${Object.keys(caps.func).length} funciones, tune=${caps.tune}`);
    } catch (error) {
      // A rig that cannot dump its caps simply gets no extra controls; never retry in a loop.
      if (typeof error.code !== "number" && capsAttempts < 2) return;
      caps = withCatCaps({ ...emptyCaps(), detected: true });
      capsDone = true;
      log(`dump_caps no disponible: ${error.message}`);
    }
  }

  const nativeSpectrum = !v2 && radioScope === "smartsdr" && typeof client.startScope === "function";
  let nativeFrame = null;
  let nativeFrameAt = -Infinity;
  let nativeScopeAttemptAt = -Infinity;
  if (nativeSpectrum) client.on("scope", frame => {
    if (!client.connected || !Number.isSafeInteger(frame.startHz) || !Number.isSafeInteger(frame.endHz) ||
        frame.endHz <= frame.startHz || !(frame.levels instanceof Uint8Array) || frame.levels.length < 2 ||
        frame.levels.length > 16384) return;
    nativeFrame = {
      startHz: frame.startHz, endHz: frame.endHz,
      levels: Array.from(frame.levels, level => -120 + level * (120 / 255))
    };
    nativeFrameAt = monotonic();
  });

  function readNativeSpectrum() {
    const now = monotonic();
    if (client.connected && now - nativeFrameAt > 2000 && now - nativeScopeAttemptAt >= 5000) {
      nativeScopeAttemptAt = now;
      client.startScope(5).catch(() => { /* An active panadapter may not be available yet. */ });
    }
    return client.connected && now - nativeFrameAt <= 2000 ? nativeFrame : null;
  }

  client.on("connect", () => {
    // Whatever happened while the link was down, make sure the rig is not transmitting.
    const tuner = tuneWasActive;
    tuneWasActive = false;
    // The stop is sent only if this agent may have keyed the radio: told at spawn (first connect of a new child) or keyed before the link dropped.
    const mayHaveKeyed = startupRemoteActivity || keyedBeforeDrop || tuner;
    startupRemoteActivity = false;
    keyedBeforeDrop = false;
    if (radioRole) confirmStartup(tuner, mayHaveKeyed);
    else runStop({ tuner, guarded: false }).then(ok => { if (ok) endEmergency(); });
    unreadable.clear();
    meterOff.clear();
    qmxPanel?.reset();
    qmxGuarded = isQmx;
    firmwareTries = 0;
    rig.firmware = undefined;
    dropPowerW();
    detectCaps().finally(() => schedulePoll(0));
  });
  client.on("shifted", ({ cmd, reply }) => log(`rigctld entrega las respuestas CAT con retraso (${cmd} -> ${reply}): se vuelve a sincronizar.`));
  client.on("disconnect", () => {
    nativeFrame = null;
    nativeFrameAt = nativeScopeAttemptAt = -Infinity;
    rig.firmware = undefined;
    dropPowerW();
    if (agentKeyed()) keyedBeforeDrop = true;
    if (radioRole && radioState !== "blocked") radioState = "offline";
    cwGuard.stop();
    clearTimeout(cwTimer);
    if (tune) tuneWasActive = true;
    tune = null;
    hamlibRun = null;
    setRigPtt(false);
    accessories.standby("disconnect");
    sub = null;
    txAway = false;
    txOnSub = false;
    // The next connection reads the split again before anything is judged on VFO A.
    splitUnread = true;
    pollCount = 0;
    sideMisses = 0;
    sideUnread = Boolean(cat?.side);
    Object.assign(rig, {
      freq: null, mode: null, passband: null, vfo: null, split: false, txFreq: null, smeter: null,
      levels: emptyReadings(LEVELS), funcs: emptyReadings(FUNCS)
    });
  });

  // Reads every supported level/function once; a read the rig refuses is reported as null and never retried.
  // Skipped while transmitting or when a client command is waiting, so it never delays PTT or user actions.
  const controlsBusy = () => rig.ptt || agentTx || client.pending > 0 || closing || !client.connected;

  // Reads the QMX menu in the background; stops at the first sign of TX and tries again later (max once a minute).
  let qmxRetryAt = 0;
  async function discoverQmx() {
    if (now() < qmxRetryAt) return;
    qmxDiscovering = true;
    try {
      const query = command => {
        if (rig.ptt || agentTx || tune || closing) throw new Error(`TX or shutdown during ${discovered.name} menu discovery.`);
        return client.sendRaw(command, { read: true, timeoutMs: 800, abandon: true }).catch(error => {
          if (error.code === "rejected") return null;
          throw error;
        });
      };
      const items = await discovered.discover(query);
      qmxItems = items;
      log(`${discovered.name}: menú leído, ${items.length} ajustes (${items.filter(item => item.writable).length} editables).`);
    } catch (error) {
      qmxRetryAt = now() + 60000;
      log(`${discovered.name}: no se ha podido leer el menu (${error.message}); se reintenta.`);
    } finally {
      qmxDiscovering = false;
    }
  }

  // Reads one control. An RPRT error (null) disables it for the session; a slow reply twice in a row
  // throttles it to SLOW_POLL_MS (and disables it when it also failed).
  async function readControl(id, read, store) {
    const stat = (controlStats[id] ||= { slow: 0, last: -Infinity });
    if (stat.slow >= 2 && now() - stat.last < SLOW_POLL_MS) return;
    const started = now();
    const value = await read();
    const elapsed = now() - started;
    stat.last = started;
    stat.slow = elapsed > slowMs ? stat.slow + 1 : 0;
    store(value);
    if (value === null) unreadable.add(id);
  }

  // Read-only PC query: PC P1 nnn; (P1 1 field head, 2 SPA-1). An answer that does not parse leaves the power unknown.
  async function readSetPower() {
    try {
      const reply = await client.sendRaw(cat.power, { read: true, timeoutMs: meterReadMs, abandon: true });
      const frame = parsePowerFrame(reply);
      if (!client.connected) return;
      if (frame) { rfpowerW = frame.watts; rfpowerLevel = rig.levels.rfpower; powerHead = frame.head; return; }
      dropPowerW();
      if (!powerLogged) { powerLogged = true; log("La radio no ha dado una potencia PC legible: se usa la potencia nominal."); }
    } catch (error) {
      if (error.code !== "rejected") throw error;
      dropPowerW();
    }
  }

  async function pollControls() {
    for (const [name, spec] of Object.entries(LEVELS)) {
      if (controlsBusy()) return;
      if (!caps.level[name]?.get || unreadable.has(name)) continue;
      await readControl(name, () => client.getLevel(name), value => {
        rig.levels[spec.key] = value === null ? null : spec.kind === "unit" ? Math.round(value * 1000) / 1000 : Math.round(value);
        if (spec.key === "rfpower" && Number.isFinite(rfpowerW) && rig.levels.rfpower !== rfpowerLevel) dropPowerW();
      });
    }
    for (const [name, key] of Object.entries(FUNCS)) {
      if (controlsBusy()) return;
      if (!caps.func[name]?.get || unreadable.has(name) || name === "SATMODE") continue;
      if (name === "DUAL_WATCH") { await readControl(name, readDual, value => { rig.funcs[key] = value; }); continue; }
      if (name === "TUNER" && cat?.tuner) { await readControl(name, readCatTuner, value => { rig.funcs[key] = value; }); continue; }
      await readControl(name, () => client.getFunc(name), value => { rig.funcs[key] = value; });
    }
  }

  const readCat = cmd => client.sendRaw(cmd, { read: true, timeoutMs: meterReadMs, abandon: true }).catch(() => null);

  // Hamlib keeps the FTX-1 split as its own flag, so a split (ST) or a SUB transmitter (FT) chosen on the radio is read here.
  // An unanswered read keeps the last known state.
  async function readTxSide() {
    const digits = {};
    for (const key of ["rx", "tx", "split"]) {
      if (controlsBusy()) return;
      const match = /^[A-Z]{2}([01]);?$/.exec(await readCat(cat.side[key]) || "");
      if (!match) {
        sideMisses += 1;
        if (sideMisses >= SIDE_MISSES_MAX) sideUnread = false;
        if (sideMisses === SIDE_MISSES_MAX) log("La radio no dice con qué VFO transmite: el split puesto en la radio no se detecta.");
        return;
      }
      digits[key] = match[1];
    }
    sideMisses = 0;
    sideUnread = false;
    txAway = digits.split === "1" || digits.rx !== digits.tx;
    txOnSub = digits.tx === "1";
  }

  // Both are safe to repeat on every poll: they never move the radio to another VFO.
  async function readSplitFreq() {
    if (cat?.side) {
      const reply = txOnSub && cat.sub ? await readCat(cat.sub.freq) : null;
      return Number(/^FB(\d{9});?$/.exec(reply || "")?.[1]) || null;
    }
    if (!caps.split?.freq) return null;
    try { return await client.getSplitFreq(); } catch (error) { if (typeof error.code !== "number") throw error; return null; }
  }

  async function readDual() {
    if (!dualCat) return client.getFunc("DUAL_WATCH");
    const reply = String(await readCat(dualCat.read) || "").replace(/;$/, "");
    return reply === dualCat.on ? true : reply.startsWith(dualCat.read) && reply.length === dualCat.on.length ? false : null;
  }

  // shortcut: always the SUB side; if the operator selects SUB on the radio, this repeats it instead of showing MAIN.
  async function readSub() {
    const replies = {};
    for (const key of ["freq", "mode", "smeter", "af", "squelch"]) {
      // A key-up must not wait behind these reads.
      if (controlsBusy()) return;
      replies[key] = await readCat(cat.sub[key]);
    }
    const value = (pattern, reply) => pattern.exec(reply || "")?.[1] ?? null;
    const number = text => (text === null ? null : Number(text));
    const raw = parseRawMeter(replies.smeter, cat.sub.smeter);
    if (client.connected) sub = {
      freq: number(value(/^FB(\d{9});?$/, replies.freq)),
      mode: SUB_MODES[value(/^MD1([0-9A-Z]);?$/, replies.mode)] ?? null,
      smeter: raw === null ? null : normalizeMeter("smeter-sub", raw),
      af: number(value(/^AG1(\d{3});?$/, replies.af)),
      squelch: number(value(/^SQ1(\d{3});?$/, replies.squelch))
    };
  }

  // The VFO that is neither received nor transmitted on, only to show it; null when reading it would move the radio.
  async function readOtherFreq() {
    if (inSplit() || rig.funcs.dual) return null;
    if (cat?.sub) return Number(/^FB(\d{9});?$/.exec(await readCat(cat.sub.freq) || "")?.[1]) || null;
    if (!caps.split?.both || caps.vfo?.sides || !["VFOA", "VFOB"].includes(rig.vfo)) return null;
    try { return await client.getOtherFreq(rig.vfo === "VFOA" ? "VFOB" : "VFOA"); }
    catch (error) { if (typeof error.code !== "number") throw error; return null; }
  }

  // AC10x: x=1 tuner on, 0 off. Null when the radio refuses or answers something else.
  async function readCatTuner() {
    try {
      const match = /^AC10([01]);?$/.exec(await client.sendRaw(cat.tuner.read, { read: true }) || "");
      return match ? match[1] === "1" : null;
    } catch (error) {
      if (error.code === "rejected") return null;
      throw error;
    }
  }

  function setMeter(key, value) {
    tx[key] = value;
    tx.fraction[key] = meterFraction(key, value, Boolean(cat));
  }

  async function readCatMeters(gen) {
    const live = () => gen === meterGen && rig.ptt && tx;
    for (const key of ["alc", "po", "swr"]) {
      if (!live()) return;
      if (meterOff.has(key)) continue;
      const cmd = cat.meters[key];
      try {
        const run = tune;
        const value = parseRawMeter(await client.sendRaw(cmd, { read: true, timeoutMs: meterReadMs, abandon: true }), cmd);
        if (!live()) return;
        if (key === "swr" && Number.isFinite(value)) swrReadAt = now();
        if (key === "swr" && run && tune === run && Number.isFinite(value)) {
          // A zero read is what the radio reports once it is back in RX (the tuner drops to RX before the tune loop notices), so it never replaces a real TX reading.
          if (value > 0 || !Number.isFinite(run.lastSwr)) { run.lastSwr = value; lastTuneSwr = value; }
        }
        setMeter(key, value);
      } catch (error) {
        if (error.code !== "rejected") throw error;
        meterOff.add(key);
        log(`medidor ${key} no disponible: ${error.message}`);
      }
    }
    if (meterCycle % 5 === 0 && live()) {
      try {
        const reply = await client.sendRaw(cat.power, { read: true, timeoutMs: meterReadMs, abandon: true });
        const watts = parsePower(reply);
        if (live() && watts !== null) { tx.powerSetW = watts; powerHead = parsePowerFrame(reply)?.head ?? null; }
      } catch (error) { if (error.code !== "rejected") throw error; }
    }
  }

  // COMP, ID and VDD are read less often and after the SWR check, so a slow or refused read never delays the trip.
  async function readExtraMeters(gen) {
    for (const key of ["comp", "id", "vdd"]) {
      const cmd = cat.meters[key];
      if (!cmd || meterOff.has(key)) continue;
      if (gen !== meterGen || !rig.ptt || !tx) return;
      try {
        const value = parseRawMeter(await client.sendRaw(cmd, { read: true, timeoutMs: meterReadMs, abandon: true }), cmd);
        if (gen === meterGen && rig.ptt && value !== null) extraMeters[key] = value;
      } catch (error) {
        if (error.code === "rejected") meterOff.add(key);
      }
    }
  }

  // Radios without a raw-CAT override: only the meters Hamlib advertises, shown as they come.
  async function readHamlibMeters(gen) {
    for (const [key, name] of [["po", "RFPOWER_METER_WATTS"], ["swr", "SWR"], ["alc", "ALC"]]) {
      if (gen !== meterGen || !rig.ptt || !tx) return;
      if (!caps.level[name]?.get || meterOff.has(key)) continue;
      const value = await client.getLevel(name, { timeoutMs: meterReadMs });
      if (gen !== meterGen || !rig.ptt || !tx) return;
      // One refused read must never end the SWR protection of a QMX: it is asked again on the next cycle.
      if (value === null) { if (!isQmx) meterOff.add(key); }
      else {
        setMeter(key, round3(value));
        if (key === "swr") swrReadAt = now();
        if (key === "swr" && hamlibRun) hamlibRun.lastSwr = value;
      }
    }
  }

  async function checkSwr() {
    const limit = cat ? swrRawLimit : swrLimit;
    const tuning = tune !== null;
    // An ATAS starts mismatched and the radio reports high SWR while the motor searches. The exemption ends once the radio
    // reported the tuner busy bit and then dropped it: with TX still on, a high SWR is a plain mismatch and trips as usual.
    if (tuning && tunerKind === "atas" && !(tune.tuningSeen && tune.tunerBusy === false)) { swrSince = 0; return; }
    const over = tx && tx.swr !== null && (tuning ? tx.swr >= limit : tx.swr > limit);
    if (!over) { swrSince = 0; return; }
    const time = now();
    if (!swrSince) { swrSince = time; return; }
    if (time - swrSince <= (tuning ? tuneSwrMs : SWR_TRIP_MS)) return;
    swrTripped = true;
    log(`ROE alta: lectura ${tx.swr} por encima del límite ${limit}.`);
    accessories.standby("swr");
    setNotice(tuning ? "ROE alta: sintonía cortada" : "ROE alta: transmisión cortada");
    // Hardware protection: cuts even in-person TX (design 16.3 exception).
    await pttOff("ROE alta", { force: true });
  }

  // The radio's own Hi-SWR flag tells a real mismatch from a doubtful meter reading. Two reads per transmission at most, after
  // the check, so they do not hold the trip back.
  async function readHiSwr(gen) {
    const entry = meterTrace.at(-1);
    if (!cat?.status || tune || !tx || gen !== meterGen || !entry || !(entry.swr > swrRawLimit)) return;
    if (meterTrace.filter(item => item.hiSwr !== undefined).length >= 2) return;
    entry.hiSwr = null;
    try { entry.hiSwr = parseRadioInfo(await client.sendRaw(cat.status, { read: true, timeoutMs: meterReadMs, abandon: true }))?.hiSwr ?? null; }
    catch (error) { if (error.code !== "rejected") throw error; }
  }

  // Runs on the same serialized rigctld connection; PTT off keeps queue priority, so it waits for at most one meter read.
  async function pollTxMeters() {
    if (meterBusy || !rig.ptt || !tx || closing || !client.connected) return;
    meterBusy = true;
    const gen = meterGen;
    let timer;
    try {
      // A poll that never settles is abandoned after meterPollMs so it cannot block later ones.
      await Promise.race([
        (async () => {
          if (cat) await readCatMeters(gen); else await readHamlibMeters(gen);
          if (gen !== meterGen) return;
          meterCycle += 1;
          if (tx && meterTrace.length < 100) meterTrace.push({ ms: now() - txStart, po: tx.po, swr: tx.swr, alc: tx.alc });
          await checkSwr();
          await readHiSwr(gen);
          if (cat && gen === meterGen && meterCycle % 5 === 1) await readExtraMeters(gen);
        })(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("meter poll timeout"), { code: "timeout" })), meterPollMs); })
      ]);
    } catch (error) {
      if (typeof error.code === "number") log(`rigctld: ${error.message}`);
    } finally {
      clearTimeout(timer);
      if (gen === meterGen) meterBusy = false;
    }
  }

  // After the start command the radio must report TX1/TX2; an ATAS antenna may never key it.
  async function tuneKeyed(run) {
    let expired = false;
    const timer = setTimeout(() => { expired = true; }, tuneWatchMs);
    const live = () => tune === run && !run.ending;
    try {
      while (!expired && !closing && live()) {
        try {
          if (/^TX[12];?$/.test(await client.sendRaw(cat.txState, { read: true }) || "")) return true;
        } catch (error) { if (error.code !== "rejected") throw error; }
        if (expired || !live()) break;
        // The client is still waiting for this request, so it counts as alive during the start window.
        lastBeat = now();
        await sleep(tunePollMs);
      }
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // Tune state from RI0 (Hi-SWR, TX state, antenna tuner tuning); falls back to the TX state when RI0 is refused.
  async function readTuneInfo() {
    try {
      const info = cat.status ? parseRadioInfo(await client.sendRaw(cat.status, { read: true })) : null;
      if (info) return info;
    } catch (error) { if (error.code !== "rejected") throw error; }
    const match = /^TX(\d);?$/.exec(await client.sendRaw(cat.txState, { read: true }) || "");
    return match ? { hiSwr: false, tx: Number(match[1]), tuning: Number(match[1]) > 0 } : null;
  }

  // Polls the radio until the tune ends. Limits (time, Hi-SWR, raw SWR, heartbeat) are enforced by watchTx/checkSwr,
  // so a stuck poll can never keep a tune alive.
  async function tuneLoop(run) {
    while (tune === run && !run.ending && !closing) {
      await sleep(tuneStatusMs);
      if (tune !== run || run.ending || closing) return;
      try {
        const info = await readTuneInfo();
        if (tune !== run || run.ending) return;
        if (info) {
          if (info.tuning || info.tx > 0) run.seen = true;
          if (info.tuning) run.tuningSeen = true;
          run.tunerBusy = info.tuning;
          run.hiSwrSince = info.hiSwr ? run.hiSwrSince || now() : 0;
          if (run.seen && !info.tuning && info.tx === 0) { await endTune(run, null); return; }
        }
      } catch (error) {
        if (typeof error.code !== "number" && error.code !== "rejected") log(`sintonía: ${error.message}`);
      }
    }
  }

  const newTuneRun = (clientId, kind) => ({
    owner: clientId, startedAt: now(), hiSwrSince: 0, seen: false, tuningSeen: false, tunerBusy: null, kind, lastSwr: null, ending: null,
    check: new TuneCheck({ kind, swrLimit, maxSeconds: Math.round(tuneMaxMs / 1000) })
  });

  // Tune is refused above TUNE_POWER_MAX_W (remote-meters.cjs): the operator lowers the power, it is never changed here.
  async function tunePowerGate() {
    let watts = null;
    try {
      const reply = await client.sendRaw(cat.power, { read: true, timeoutMs: meterReadMs });
      watts = parsePower(reply);
      const frame = parsePowerFrame(reply);
      if (frame) { powerHead = frame.head; rfpowerW = frame.watts; rfpowerLevel = rig.levels.rfpower; }
    } catch { watts = null; }
    const verdict = tunePowerCheck(watts);
    if (verdict.ok) return null;
    const unknown = verdict.reason === "unknown";
    const error = unknown
      ? "No se puede leer la potencia configurada: no se sintoniza sin conocerla."
      : `Baja la potencia a ${verdict.maxW} W o menos antes de sintonizar (ahora ${verdict.watts} W). La potencia no se cambia sola.`;
    log(error);
    return { status: 409, body: { error, code: unknown ? "tune-power-unknown" : "tune-power-high", powerSetW: verdict.watts, maxW: verdict.maxW } };
  }

  async function startCatTune(clientId, ticket) {
    const refused = await tunePowerGate() || ticketRefusal(ticket);
    if (refused) return refused;
    const run = newTuneRun(clientId, tunerKind);
    run.check.confirming();
    tune = run;
    swrTripped = false;
    setRigPtt(true);
    agentTx = true;
    txStart = run.startedAt;
    lastBeat = run.startedAt;
    try {
      await keyRadio(ticket, guarded => client.sendRaw(tunerSpec.start, guarded));
      lastBeat = now();
      if (!(await tuneKeyed(run))) {
        if (run.ending) return { status: 409, body: { error: "Sintonía cancelada." } };
        await endTune(run, "fail", "not-started");
        return { status: 502, body: { error: TUNE_FAILED } };
      }
    } catch (error) {
      if (tune === run) endTune(run, "fail", "error", error.message).catch(() => {});
      throw error;
    }
    if (tune !== run || run.ending) return { status: 409, body: { error: "Sintonía cancelada." } };
    run.seen = true;
    run.check.entered();
    log(`Sintonía iniciada (${tunerKind})`);
    tuneLoop(run);
    return null;
  }

  // Radios without a raw-CAT tuner (Hamlib G TUNE): bounded by the same cap and checked by Hamlib's own PTT readback.
  // The tune is not owned by the agent (no agentTx), so only the cap, the SWR trip and the final TX-off check apply.
  async function startHamlibTune(clientId, ticket) {
    await keyRadio(ticket, guarded => client.tune(guarded));
    const run = newTuneRun(clientId, "hamlib");
    run.check.confirming();
    hamlibRun = run;
    lastBeat = now();
    hamlibTuneWatch(run);
  }

  async function hamlibTuneWatch(run) {
    let keyed = false;
    while (hamlibRun === run && !run.ending && !closing) {
      await sleep(tuneStatusMs);
      if (hamlibRun !== run || run.ending || closing) return;
      const elapsed = now() - run.startedAt;
      const off = await readTxOff();
      if (off === false && !keyed) { keyed = true; run.check.entered(); }
      if (keyed && off === true && (await readTxOffConfirmed()).ok) { await endTune(run, null); return; }
      if (elapsed >= tuneMaxMs) { await endTune(run, "timeout", "time-cap"); return; }
      if (!keyed && elapsed >= tuneWatchMs) { await endTune(run, "fail", "unconfirmed"); return; }
    }
  }

  // Capabilities as shown to the console: controls found unreadable are reported as not gettable.
  function capsView() {
    if (!unreadable.size) return caps;
    const view = { ...caps, level: { ...caps.level }, func: { ...caps.func } };
    for (const name of unreadable) {
      if (view.level[name]) view.level[name] = { ...view.level[name], get: false };
      if (view.func[name]) view.func[name] = { ...view.func[name], get: false };
    }
    return view;
  }

  const rigVfoName = letter => {
    const named = rig.vfo ? rig.vfo === "Main" || rig.vfo === "Sub" : Boolean(caps.vfo?.sides);
    return named ? (letter === "A" ? "Main" : "Sub") : (letter === "A" ? "VFOA" : "VFOB");
  };
  const isFirstVfo = () => !rig.vfo || rig.vfo === "VFOA" || rig.vfo === "Main";

  async function pollOnce() {
    if (polling || !client.connected || closing) return;
    polling = true;
    pollCount += 1;
    // Commands go out in order: these readings are newer than every change sent before this line.
    const covered = changesSent;
    try {
      rig.freq = await client.getFreq();
      if (canReadMode) {
        try {
          const mode = await client.getMode();
          rig.mode = mode.mode;
          rig.passband = mode.passband;
        } catch (error) {
          if (error.code !== -11 && error.code !== -4) throw error;
          rig.mode = null;
          rig.passband = null;
        }
      }
      if (covered === changesSent) {
        changesRead = covered;
        if (wantedFreq && rig.freq !== wantedFreq.value && rig.freq === wantedFreq.before) notify("La radio no ha cambiado de frecuencia. Comprueba si está en una memoria o bloqueada.");
        wantedFreq = null;
        readFreq = rig.freq;
      }
      const epoch = pttEpoch;
      const genBefore = meterGen;
      const ptt = await client.getPtt();
      // A read that was in flight while PTT changed or a stop ran is stale and must not re-key the state; the next poll sees the settled state.
      if (ptt !== rig.ptt && !tune && epoch === pttEpoch && genBefore === meterGen && stopping === 0) setRigPtt(ptt);
      rig.smeter = rig.ptt ? null : await client.getStrength();
      checkTxRange();
      if (pollCount % 4 === 1) {
        try {
          const vfo = await client.getVfo();
          if (VFO_NAMES.includes(vfo)) rig.vfo = vfo;
        } catch (error) { if (typeof error.code !== "number") throw error; }
        try {
          const sat = caps.func.SATMODE?.get ? await client.getFunc("SATMODE") : false;
          // In satellite mode Hamlib only knows the transmit side after a split order, which changes nothing on the radio then.
          if (sat && rig.txFreq === null && !controlsBusy()) await client.setSplit(true, "Sub");
          const split = sat ? { split: false } : await client.getSplit();
          if (covered === changesSent) {
            rig.funcs.sat = caps.func.SATMODE?.get ? sat : null;
            rig.split = split.split;
            splitUnread = false;
          }
        } catch (error) {
          if (typeof error.code !== "number") throw error;
          // A radio that cannot tell its split keeps working as before.
          if (covered === changesSent) splitUnread = false;
        }
      }
      if (cat?.side && (sideUnread || sideMisses < SIDE_MISSES_MAX && pollCount % 4 === 1 || pollCount % SIDE_RETRY_POLLS === 1) && !controlsBusy() && !tune) await readTxSide();
      if (!inSplit()) rig.txFreq = null;
      else if (!controlsBusy() && !tune) {
        const value = await readSplitFreq();
        if (covered === changesSent && !rig.ptt) rig.txFreq = value;
      }
      // The amplifier follows the frequency really transmitted on, whoever changed it; with an unknown one it goes to standby.
      if (covered === changesSent && !splitUnread && !controlsBusy() && !tune) await accessories.followBand(emissionFreq());
      if (pollCount % 4 === 2 && !controlsBusy()) await pollControls();
      if (pollCount % 4 === 0 && !controlsBusy() && !tune && !rig.ptt) {
        const value = await readOtherFreq();
        if (covered === changesSent) otherFreq = value;
      }
      if (cat?.sub && !rig.funcs.dual) sub = null;
      else if (cat?.sub && pollCount % 4 === 3 && !controlsBusy() && !tune) await readSub();
      // Read-only and only while idle: never adds CAT traffic during a transmission or a tune.
      if (cat?.power && (rfpowerW === undefined || pollCount % 8 === 3) && !controlsBusy() && !rig.ptt && !tune && stopping === 0 && !releasing) await readSetPower();
      if (profileCat?.firmware && rig.firmware === undefined && !controlsBusy()) {
        // QRP Labs CAT manual, VN: read the reported firmware identifier once per CAT connection.
        const reply = await client.sendRaw(profileCat.firmware, { read: true, timeoutMs: 400, abandon: true }).catch(error => (error.code === "rejected" ? null : undefined));
        // A lost answer is asked again on the next polls: the QMX's own transmit timeout depends on it.
        if (client.connected && (reply !== undefined || ++firmwareTries >= 5)) rig.firmware = /^VN([0-9]+_[0-9]+_[0-9]+QMX(?:\+)?);?$/.exec(reply || "")?.[1] ?? null;
      }
      if (isQmx && qmxGuarded && !qmxKeying && qmxIdle() && qmxLib.hasWatchdog(rig.firmware)) {
        qmxGuarded = false;
        await client.watchdog(false);
      }
      if (qmxLive() && qmxItems === null && !qmxDiscovering && !controlsBusy() && !rig.ptt && !tune && stopping === 0) discoverQmx();
    } catch (error) {
      if (typeof error.code === "number") log(`rigctld: ${error.message}`);
    } finally {
      polling = false;
    }
  }

  function schedulePoll(delay = pollMs) {
    clearTimeout(pollTimer);
    if (closing) return;
    pollTimer = setTimeout(async () => {
      await pollOnce();
      schedulePoll();
    }, delay);
    pollTimer.unref?.();
  }

  // The central refreshes the permission with every call: a keyed owner that lost TX or sits outside its bands is released.
  function ownerLostTx() {
    const permission = owner === null ? null : radioCallers.get(owner);
    if (!permission) return false;
    if (permission.transmit !== true) return true;
    // A lowered power limit also takes effect during the transmission (unreadable power is left to the key-time check).
    const ratedW = txRatedW(permission);
    const fraction = txPowerFraction(ratedW);
    if (Number.isFinite(permission.maxPowerW) && Number.isFinite(ratedW) && ratedW > 0 && Number.isFinite(fraction) && fraction > Math.min(1, permission.maxPowerW / ratedW) + 1e-9) return true;
    return permission.bands.length > 0 && Number.isFinite(emissionFreq()) && !permission.bands.some(band => emissionFreq() >= band.minHz && emissionFreq() <= band.maxHz);
  }

  function watchTx() {
    if (v2) reviewLive();
    if (radioRole) {
      // Without a valid lease, what the agent keyed is released at the next cycle. In-person TX is only reported.
      if (leaseHolder.valid() === null && !releasing && agentKeyed()) { accessories.standby("lease"); releaseTx("sin autorización del central"); return; }
      reportState();
    }
    // Rotors stop when the operator that moved them goes idle or disconnects.
    if (rotorLockHeld && !ownerActive()) { rotorLockHeld = false; stationDevices.safeAll().catch(() => {}); }
    checkHung();
    accessories.tick().catch(() => {});
    accessories.poll().catch(() => {});
    if (!tune && accessories.snapshot().tuner.tuning) accessories.stopTune("done", lastTuneSwr).catch(() => {});
    // Lease: a CW message does not outlive the operator's control.
    if (cwGuard.active() && !ownerActive()) cwHalt();
    // Second line behind the heartbeat: a transmission the agent keyed with nobody holding the lease is released once (OrphanWatch).
    // A Hamlib G TUNE is keyed by the agent too, but it has no agentTx, so the heartbeat is enforced here as well.
    if (hamlibRun && now() - lastBeat > heartbeatTimeoutMs) { accessories.standby("lease"); pttOff("sin latido"); return; }
    if (orphanWatch.observe((agentTx && rig.ptt) || hamlibRun !== null, ownerActive())) { accessories.standby("lease"); pttOff("TX huérfano"); return; }
    if (!agentTx || !rig.ptt) return;
    const time = now();
    if (time - lastBeat > heartbeatTimeoutMs) { accessories.standby("lease"); pttOff("sin latido"); }
    else if (ownerGuestId && !guests.isActiveId(ownerGuestId)) { accessories.standby("lease"); pttOff("invitado revocado o caducado"); }
    else if (radioRole && ownerLostTx()) { accessories.standby("lease"); pttOff("permiso de TX retirado o frecuencia fuera de banda"); }
    else if (time - txStart >= txLimitMs) pttOff("límite de TX");
    else if ((cat?.meters?.swr || (isQmx && qmxLib.hasWatchdog(rig.firmware))) && !tune && time - Math.max(txStart, swrReadAt) > SWR_BLIND_MS) {
      accessories.standby("swr");
      setNotice("Sin lectura de ROE: transmisión cortada");
      pttOff("sin lectura de ROE");
    }
    else if (txVoice.keyed && txAudioClock() - txVoice.lastAt >= TX_AUDIO_TIMEOUT_MS) {
      log("tx-audio-timeout");
      accessories.standby("lease");
      pttOff("tx-audio-timeout");
    }
    else if (tune && time - tune.startedAt >= tuneMaxMs) pttOff(`tiempo máximo de sintonía (${Math.round(tuneMaxMs / 1000)} s)`);
    else if (tunerKind !== "atas" && tune?.hiSwrSince && time - tune.hiSwrSince > tuneHiSwrMs) pttOff("Hi-SWR de la radio");
  }

  // A command pending for too long while transmitting means rigctld hung with the radio possibly keyed.
  // With a supervisor (onRigctldHung) it restarts rigctld; otherwise the stop is retried until it gets through.
  function checkHung() {
    // checkHung is a hardware protection: it still cuts in-person TX (design 16.3 exception).
    if (emergency || closing || !client.connected) return;
    if (!(rig.ptt || agentTx || tune || stopping > 0) || client.oldestPendingMs() <= hangMs) return;
    if (options.onRigctldHung && Date.now() - lastHangAt < hangCooldownMs) return;
    emergency = true;
    accessories.emergencyStop("emergency");
    log(`rigctld no responde (${hangMs} ms) con TX activo: parada de emergencia`);
    if (options.onRigctldHung) {
      lastHangAt = Date.now();
      Promise.resolve().then(() => options.onRigctldHung()).catch(error => log(`parada de emergencia: ${error.message}`));
      return;
    }
    const retry = () => {
      if (!emergency || closing) { endEmergency(); return; }
      if (client.connected) runStop({ tuner: true }).then(ok => { if (ok) endEmergency(); });
    };
    retry();
    retryTimer = setInterval(retry, hangRetryMs);
    retryTimer.unref?.();
  }

  function clientIdOf(request, url) {
    const supplied = request.headers["x-client-id"] || url.searchParams.get("cid") || "";
    const forwarded = request.socket.radicodexTunnel ? String(request.headers["x-forwarded-for"] || "").split(",").pop().trim() : "";
    return /^[\w-]{1,64}$/.test(supplied) ? supplied : `ip:${forwarded || request.socket.remoteAddress}`;
  }

  // Returns { clientId, operatorId } or null. In v2, only the session says who the client is.
  function identifyClient(request, url) {
    if (closing || networkDown) return null;
    const header = request.headers.authorization;
    let token = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
    // EventSource cannot set headers.
    if (header === undefined && request.method === "GET" && url.pathname === "/api/events") {
      const supplied = url.searchParams.getAll("token");
      if (supplied.length === 1) [token] = supplied;
    }
    return auth.authenticate(token);
  }

  // Permission of this agent's radio for a client. In the radio role it is what the central sent with the latest call.
  function permissionOf(clientId) {
    return radioRole ? radioCallers.get(clientId) ?? null : access.store.permissionOf(clientId, access.station.id, radioId);
  }

  // Live permission for this agent's station and radio. `control` also needs `listen`.
  // In the radio role, control also needs the central's lease for exactly this client.
  function allows(clientId, need) {
    try {
      const permission = permissionOf(clientId);
      if (!(permission?.listen === true && permission[need] === true)) return false;
      if (!radioRole || need !== "control") return true;
      const lease = leaseHolder.valid();
      return lease?.clientId === clientId && lease.controlGen === leaseGen;
    } catch { return false; }
  }

  function hasAccess(clientId, need) {
    try {
      if (radioRole) return !ipcLost && !closing && allows(clientId, need);
      return !networkDown && auth.hasSession(clientId) && allows(clientId, need);
    } catch { return false; }
  }

  // Returns { role: "owner" | "guest", label, guest } or null. Guest tokens are separate per invitation and revocable.
  function identify(request, url) {
    const header = request.headers.authorization || "";
    const candidates = [header.startsWith("Bearer ") ? header.slice(7) : ""];
    if (url.pathname === "/api/events") candidates.push(url.searchParams.get("token") || "");
    for (const supplied of candidates) {
      if (tokenMatches(config.token, supplied)) return { role: "owner", label: config.callsign || "owner", guest: null };
      const guest = guests.authenticate(supplied);
      if (guest) return { role: "guest", label: guest.label, guest };
    }
    return null;
  }

  const guestPerm = who => who.guest?.permissions[radioId] || null;
  // Control claims must keep the guest id: revoking or expiring that guest releases PTT through it.
  const claimAs = who => ({ label: who.label, guestId: who.guest?.id || null });

  function send(response, status, body, headers = {}) {
    const payload = typeof body === "string" ? body : JSON.stringify(body);
    response.writeHead(status, {
      "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
      ...headers
    });
    response.end(payload);
  }

  function readBody(request, limit = BODY_LIMIT) {
    return new Promise((resolve, reject) => {
      const tooBig = () => reject(Object.assign(new Error("Cuerpo demasiado grande."), { status: 413 }));
      if (Number(request.headers["content-length"]) > limit) { request.resume(); tooBig(); return; }
      let size = 0;
      let rejected = false;
      const chunks = [];
      request.on("data", chunk => {
        size += chunk.length;
        if (size > limit) {
          // Keep draining so the 413 reaches the client instead of a reset connection.
          if (!rejected) { rejected = true; tooBig(); }
          return;
        }
        chunks.push(chunk);
      });
      request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      request.on("error", reject);
    });
  }

  async function readJson(request, limit = BODY_LIMIT) {
    if (!/^application\/json\s*(?:;|$)/i.test(request.headers["content-type"] || "")) {
      throw Object.assign(new Error("Se requiere application/json."), { status: 415 });
    }
    try { return JSON.parse(await readBody(request, limit)); }
    catch (error) {
      if (error.status) throw error;
      throw Object.assign(new Error("JSON no válido."), { status: 400 });
    }
  }

  // Returns true when this client may control the rig (and refreshes/claims control).
  function claimControl(clientId, { acquire = true, label = "", guestId = null } = {}) {
    if (ownerActive() && owner !== clientId) return false;
    if (acquire || owner === clientId) {
      if (owner !== clientId || !ownerActive()) controlGen += 1;
      owner = clientId;
      audio.txWarm?.();
      ownerSeen = now();
      if (acquire) { ownerLabel = label; ownerGuestId = guestId; }
    }
    return true;
  }

  // True if this client has control, or had it and something it keyed is still on.
  const holdsControl = clientId => clientId !== null && owner === clientId &&
    (ownerActive() || agentTx || tune !== null || hamlibRun !== null || Boolean(cwGuard.active()));

  function removeControl() {
    owner = null;
    ownerSeen = 0;
    controlGen += 1;
  }

  // Sends the stop before anything else, without waiting for the radio. It never throws.
  function releaseTx(reason) {
    const done = pttOff(reason);
    done.catch(() => log("Error al liberar el PTT."));
    if (radioRole) confirmAfterRelease(done);
    if (accessories.snapshot().amplifier.state === "operate") accessories.standby("lease").catch(() => {});
  }

  // True while something the agent itself keyed is on. A PTT the agent did not start is in-person TX (design 16.3).
  const agentKeyed = () => Boolean((agentTx && rig.ptt) || tune !== null || hamlibRun !== null || cwGuard.active());

  function dropControl(reason) {
    // In the radio role, losing control never cuts a transmission the agent did not start.
    if (holdsControl(owner) && (!radioRole || agentKeyed())) releaseTx(reason);
    removeControl();
  }

  function closeStream(entry) {
    sseClients.delete(entry);
    entry.response.destroy();
  }

  function closeLive(clientId) {
    for (const entry of sseClients) if (entry.clientId === clientId) closeStream(entry);
    for (const ws of audioSockets) if (ws.clientId === clientId) ws.fail(4401, "auth");
  }

  // A heartbeat body is { window, press }; anything else keeps nothing on.
  async function heartbeatOwns(request, clientId) {
    let body;
    try { body = await readJson(request); } catch { return false; }
    return Boolean(body) && typeof body === "object" && keying.owns({ clientId, windowId: body.window, press: body.press });
  }

  // PTT first, then control, then this client's streams and sockets.
  function endClient(clientId) {
    if (owner === clientId) dropControl("acceso terminado");
    keying.forget(clientId);
    closeLive(clientId);
  }

  function reviewClient(clientId) {
    if (owner === clientId && !allows(clientId, "control")) dropControl("permiso retirado");
    if (!allows(clientId, "listen")) closeLive(clientId);
  }

  // Also runs on a timer, so a missed notification cannot keep access open.
  function reviewLive() {
    if (owner !== null && !hasAccess(owner, "control")) dropControl("acceso terminado");
    const clientIds = new Set([...sseClients, ...audioSockets].map(item => item.clientId));
    for (const clientId of clientIds) if (!hasAccess(clientId, "listen")) closeLive(clientId);
  }

  // True only if the client does not have control, or once the radio confirms RX and its control has been removed.
  // Control taken again meanwhile, or anything keyed meanwhile, is kept.
  async function releaseControl(clientId) {
    if (!holdsControl(clientId)) return true;
    // In-person TX is not cut: control is simply removed (nothing the agent keyed is on).
    if (inPersonTx()) { removeControl(); return true; }
    const control = controlGen;
    const starts = keyStarts;
    let rx = { ok: false };
    try {
      await pttOff("control liberado");
      rx = await readTxOffConfirmed();
    } catch { /* not confirmed */ }
    if (!holdsControl(clientId)) return true;
    const quiet = keyStarts === starts && keyOps === 0 && !isTransmitting() && hamlibRun === null && !cwGuard.active();
    if (!rx.ok || !client.connected || controlGen !== control || !quiet) return false;
    removeControl();
    return true;
  }

  // In v2, every command that keys the radio needs a `ticket` (see openTicket).
  async function applyCommand(command, clientId, who = null, ticket = null) {
    // Stopping CW is never refused.
    if (command.cmd === "cwstop") {
      // In v2 this also sends the general stop, so it works even if the agent did not start the CW.
      if (inPersonTx()) {
        if (cwGuard.active()) await cwHalt();
        return { status: 200, body: { ok: true, sent: false, inPerson: true, state: snapshot(clientId) } };
      }
      if (v2) await Promise.all([cwHalt({ profileStop: true }), pttOff("parada de CW")]);
      else await cwHalt({ profileStop: true });
      return { status: 200, body: { ok: true, state: snapshot(clientId) } };
    }
    if (command.cmd === "amp" && command.value === "standby") {
      await accessories.standby("operator");
      return { status: 200, body: { ok: true, state: snapshot(clientId) } };
    }
    if (who?.guest) {
      const perm = guestPerm(who);
      const ratedW = txRatedW(perm);
      const keys = (command.cmd === "ptt" && command.value === true) || command.cmd === "tune" || command.cmd === "cw";
      let refusal = remoteOps.guestCommandRefusal(perm, command);
      if (!refusal && keys) refusal = remoteOps.guestTxRefusal(perm, { freq: txFreq(), rfpower: txPowerFraction(ratedW), rigMaxW: ratedW });
      if (!refusal && command.cmd === "level" && command.name === "RFPOWER") {
        const cap = remoteOps.powerCapFraction(perm, ratedW);
        if (cap === null || command.value > cap + 1e-9) refusal = "Potencia por encima del límite del invitado.";
      }
      if (refusal) return { status: 403, body: { error: refusal } };
    }
    // Never convert in-person TX into agent TX.
    if (radioRole && (command.cmd === "tune" || command.cmd === "cw" || (command.cmd === "ptt" && command.value === true)) && inPersonTx()) {
      return { status: 409, body: { error: "La radio se está usando en persona." } };
    }
    if (command.cmd === "ptt" && command.value === true && !client.connected) {
      return { status: 503, body: { error: "Radio sin conexión." } };
    }
    const quietDuringTx = command.cmd === "level" && command.name === "AF";
    if (command.cmd !== "ptt" && !quietDuringTx && rig.ptt && agentTx) {
      return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
    }
    if (!client.connected) return { status: 503, body: { error: "Radio sin conexión." } };
    try {
      switch (command.cmd) {
        case "freq":
          changesSent += 1;
          await client.setFreq(command.value);
          wantedFreq = { value: command.value, before: readFreq };
          rig.freq = command.value;
          if (!inSplit()) await accessories.followBand(command.value, { tx: rig.ptt });
          break;
        case "txfreq":
          if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
          if (!caps.split?.setFreq || !caps.split.freq) return { status: 501, body: { error: "La radio no admite fijar la frecuencia de emisión." } };
          if (!inSplit()) return { status: 409, body: { error: "Activa SPLIT o SAT para usar otra frecuencia de emisión." } };
          changesSent += 1;
          rig.txFreq = null;
          pollCount = 0;
          await client.setSplitFreq(command.value);
          await accessories.followBand(command.value, { tx: rig.ptt });
          break;
        case "amp": {
          // Standby is always allowed; operate is refused while transmitting, tuning or after a SWR trip.
          if (command.value === "standby") {
            if (radioRole && inPersonTx()) return { status: 200, body: { ok: true, sent: false, inPerson: true } };
            await accessories.standby("operator");
            break;
          }
          const closed = gateRefusal();
          if (closed) return closed;
          const result = await accessories.operate({ tx: rig.ptt, tuning: tune !== null, swrTripped });
          if (!result.ok) return gateRefusal() || { status: 409, body: { error: `Amplificador: ${result.reason}` } };
          break;
        }
        case "mode":
          if (!canSetMode) {
            return { status: 501, body: { error: "La radio no admite cambiar el modo mediante este perfil CAT." } };
          }
          if (!MODES.includes(command.value) && !caps.modes?.includes(command.value)) return { status: 400, body: { error: "La radio no tiene ese modo." } };
          changesSent += 1;
          await client.setMode(command.value, command.passband);
          rig.mode = command.value;
          rig.passband = command.passband;
          break;
        case "level": {
          const cap = caps.level[command.name];
          if (!cap?.set) return { status: 501, body: { error: "La radio no admite este nivel." } };
          if (LEVELS[command.name].kind === "steps" && command.value !== 0 && !cap.values?.includes(command.value)) {
            return { status: 400, body: { error: "Valor no admitido por la radio." } };
          }
          if (cap.range && (command.value < cap.range[0] || command.value > cap.range[1])) {
            return { status: 400, body: { error: "Valor no admitido por la radio." } };
          }
          if (command.name === "RFPOWER") dropPowerW();
          await client.setLevel(command.name, command.value);
          rig.levels[LEVELS[command.name].key] = command.value;
          break;
        }
        case "func":
          if (!caps.func[command.name]?.set) return { status: 501, body: { error: "La radio no admite esta función." } };
          if (command.name === "SATMODE") {
            if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
            // It moves the transmit side to another band: nothing read before may authorize a key-up.
            changesSent += 1;
            pollCount = 0;
            splitUnread = true;
            rig.txFreq = null;
            await client.setFunc("SATMODE", command.on);
            if (await client.getFunc("SATMODE") === !command.on) return { status: 409, body: { error: "La radio no ha cambiado el modo satélite." } };
            break;
          }
          if (command.name === "DUAL_WATCH") {
            if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
            // The change may move the receive or transmit side: no key-up until the frequency is read again.
            changesSent += 1;
            pollCount = 0;
            sideUnread = Boolean(cat?.side);
            splitUnread = true;
            if (dualCat) await client.sendRaw(command.on ? dualCat.on : dualCat.off);
            else await client.setFunc("DUAL_WATCH", command.on);
            rig.funcs.dual = await readDual();
            if (cat?.side) await readTxSide();
            if (rig.funcs.dual === !command.on) return { status: 409, body: { error: "La radio no ha cambiado la doble escucha." } };
            break;
          }
          if (command.name === "TUNER" && cat?.tuner) {
            if (!cat.tuner.internal) return { status: 501, body: { error: "La radio no admite esta función." } };
            if (command.on) await keyRadio(ticket, guarded => client.sendRaw(cat.tuner.internal.on, guarded));
            else await client.sendRaw(cat.tuner.internal.off);
          } else if (command.name === "TUNER" && command.on) {
            await keyRadio(ticket, guarded => client.setFunc("TUNER", true, guarded));
          } else await client.setFunc(command.name, command.on);
          rig.funcs[FUNCS[command.name]] = command.on;
          break;
        case "tune":
          if (!caps.tune) return { status: 501, body: { error: "La radio no admite TUNE." } };
          if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
          {
            // Checked once with the operator's mode and frequency: the radio's temporary tune mode is never evaluated.
            const outOfBand = txRefusal();
            if (outOfBand) return outOfBand;
          }
          if (accessories.snapshot().tuner.supported) {
            // A configured tuner goes through the accessories layer: explicit request, low power, time cap, no amplifier in operate.
            const rated = config.accessories?.tuner?.ratedPowerW;
            const fraction = rig.levels.rfpower;
            bridgeClient = clientId;
            bridgeTicket = ticket;
            const started = await accessories.startTune({
              tx: rig.ptt,
              powerW: Number.isFinite(rated) && Number.isFinite(fraction) ? rated * fraction : undefined
            });
            if (!started.ok) {
              return ticketRefusal(ticket) || { status: started.reason === "driver_error" ? 502 : 409, body: { error: started.error || `Acoplador: ${started.reason}` } };
            }
          } else if (cat?.tuner) {
            const refused = await startCatTune(clientId, ticket);
            if (refused) return refused;
          } else {
            if (hamlibRun) return { status: 409, body: { error: "Sintonía en curso." } };
            await startHamlibTune(clientId, ticket);
          }
          break;
        case "rit":
        case "clock":
          if (!isQmx) return { status: 501, body: { error: "La radio no admite esta función." } };
          for (const raw of command.cmd === "rit" ? qmxLib.ritCommands(command.value) : [qmxLib.clockCommand(Date.now())]) await client.sendRaw(raw);
          qmxPanel.changed();
          break;
        case "cw": {
          const refused = await startCw(command, ticket);
          if (refused) return refused;
          break;
        }
        case "vfo": {
          if (caps.vfo?.set === false) return { status: 501, body: { error: "La radio no admite cambiar de VFO." } };
          if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
          const name = rigVfoName(command.value === "VFOA" ? "A" : "B");
          changesSent += 1;
          rig.txFreq = null;
          await client.setVfo(name);
          wantedFreq = null;
          rig.vfo = name;
          // The old VFO's values must not authorize a key-up; the next poll reads the new one.
          rig.freq = null;
          rig.mode = null;
          rig.passband = null;
          break;
        }
        case "vfoop":
          if (!caps.vfoOps?.includes(command.value)) return { status: 501, body: { error: "La radio no admite esta orden de VFO." } };
          if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
          changesSent += 1;
          pollCount = 0;
          splitUnread = true;
          wantedFreq = null;
          rig.txFreq = null;
          if (command.value === "XCHG") Object.assign(rig, { freq: null, mode: null, passband: null });
          await client.vfoOp(command.value);
          break;
        case "split":
          if (caps.split?.set === false) return { status: 501, body: { error: "La radio no admite SPLIT." } };
          if (rig.ptt) return { status: 409, body: { error: "Cambio bloqueado durante TX." } };
          changesSent += 1;
          pollCount = 0;
          rig.txFreq = null;
          await client.setSplit(command.value, rigVfoName(isFirstVfo() ? "B" : "A"));
          rig.split = command.value;
          break;
        case "ptt":
          if (command.value) {
            if (tune) return { status: 409, body: { error: "Sintonía en curso." } };
            const outOfBand = txRefusal();
            if (outOfBand) return outOfBand;
            txLocation = command.location || null;
            if (cwGuard.active()) await cwHalt();
            if (isQmx) {
              qmxKeying = true;
              if (await client.swrLocked()) return { status: 409, body: { error: QMX_LOCKED } };
              if (qmxLib.hasWatchdog(rig.firmware)) { qmxGuarded = true; await client.watchdog(true); }
              else log("QMX sin límite de transmisión propio: firmware antiguo o sin leer.");
              // The radio may have been retuned or keyed in person during those commands.
              if (inPersonTx()) return { status: 409, body: { error: "La radio se está usando en persona." } };
              const refusedNow = txRefusal();
              if (refusedNow) return refusedNow;
            }
            await keyRadio(ticket, guarded => client.setPtt(true, guarded));
            swrTripped = false;
            setRigPtt(true);
            agentTx = true;
            txStart = now();
            lastBeat = txStart;
          } else if (inPersonTx()) return { status: 200, body: { ok: true, sent: false, inPerson: true, state: snapshot(clientId) } };
          else await pttOff("solicitado por el operador");
          break;
        default: break;
      }
      // A stop, or the end of this client's access, may have arrived while the key-down was on its way.
      const late = ticket && ticketRefusal(ticket);
      if (late) {
        if (command.cmd === "amp") await accessories.standby("lease");
        await pttOff("transmisión cancelada");
        return late;
      }
    } catch (error) {
      if (error.refusal) return error.refusal;
      // A key-down that failed may still have reached the radio.
      if (ticket) await pttOff("error al transmitir").catch(() => {});
      return { status: 502, body: { error: `rigctld: ${error.message}` } };
    } finally {
      if (command.cmd === "ptt" && command.value) qmxKeying = false;
    }
    schedulePoll(50);
    return { status: 200, body: { ok: true, state: snapshot(clientId) } };
  }

  // At most CMD_RATE_LIMIT commands per second. Stops are never counted.
  function commandAllowed() {
    const time = now();
    while (commandTimes.length && time - commandTimes[0] >= 1000) commandTimes.shift();
    if (commandTimes.length >= CMD_RATE_LIMIT) return false;
    commandTimes.push(time);
    return true;
  }

  const isStop = command => (command.cmd === "ptt" && command.value === false) ||
    (command.cmd === "amp" && command.value === "standby") || command.cmd === "cwstop";

  async function handlePublic(request, response, route) {
    // Counted before the body is read. The address is the socket's, never one from a header.
    if (!publicLimiter.allow(request.socket.remoteAddress)) { send(response, 429, { error: "Demasiadas peticiones." }); return; }
    let body;
    try { body = await readJson(request); }
    catch (error) { send(response, error.status || 400, { error: error.status ? error.message : "Cuerpo no válido." }); return; }
    const fields = V2_PUBLIC_FIELDS[route];
    if (!hasExactly(body, fields) || fields.some(field => typeof body[field] !== "string")) {
      send(response, 400, { error: "Cuerpo no válido." });
      return;
    }
    try {
      let result;
      if (route === "POST /api/v2/enroll/start") result = auth.startEnroll(body);
      else if (route === "POST /api/v2/enroll/status") result = auth.enrollStatus(body);
      else if (route === "POST /api/v2/session/challenge") result = auth.challenge(body.clientId);
      else result = auth.openSession(body);
      const { expiresAt, ...reply } = result;
      // Client clocks may differ, so replies give the time left.
      if (expiresAt !== undefined) reply.expiresInMs = Math.max(0, Math.floor(expiresAt - authNow())) || 0;
      send(response, 200, reply);
    } catch (error) {
      // The same reply whatever the reason, so it never says whether an invitation or client exists.
      if (["INVITE_INVALID", "LOGIN_REFUSED"].includes(error?.code)) { send(response, 403, { error: "Solicitud rechazada." }); return; }
      log("Error interno en una petición de acceso.");
      send(response, 500, { error: "Error interno." });
    }
  }

  // All of v2 is here, so a request can never reach the legacy routes below.
  async function handleV2(request, response, url) {
    const route = `${request.method} ${url.pathname}`;
    const need = Object.hasOwn(V2_ROUTES, route) ? V2_ROUTES[route] : null;
    if (need === "public") { await handlePublic(request, response, route); return; }
    const unauthorized = () => send(response, 401, { error: "Sesión no válida." }, { "WWW-Authenticate": "Bearer" });
    const forbidden = () => send(response, 403, { error: "Sin permiso." });
    const who = identifyClient(request, url);
    if (!who) { unauthorized(); return; }
    const { clientId } = who;
    if (need === null || (need === "listen" && !allows(clientId, "listen"))) { forbidden(); return; }
    // Must be checked again after every wait.
    const stillValid = () => identifyClient(request, url)?.clientId === clientId;

    switch (route) {
      case "GET /api/state": send(response, 200, snapshot(clientId)); return;
      case "GET /api/config":
        // The station's callsign belongs to another operator.
        // `keying: "window"` tells the console to bind each key press to its window (task 5).
        send(response, 200, { callsign: "", radioScope, audio: { rx: Boolean(audio.rx), tx: false }, keying: "window" });
        return;
      case "GET /api/me":
        send(response, 200, {
          role: "client", label: access.store.getClient(clientId).label, radio: radioId,
          listen: true, control: allows(clientId, "control"), transmit: false, bands: [], maxPowerW: null
        });
        return;
      case "GET /api/radios":
        send(response, 200, { radios: [{ id: radioId, label: config.radioLabel || radioId, connected: client.connected, busy: ownerActive(), transmitting: rig.ptt }] });
        return;
      case "GET /api/v2/stations":
        send(response, 200, {
          agentId: access.agentId, agentName: access.agentName,
          stations: allows(clientId, "listen") ? [{ ...access.station, radios: [radioId] }] : []
        });
        return;
      case "GET /api/events": {
        const own = [...sseClients].filter(entry => entry.clientId === clientId);
        for (const entry of own.slice(0, Math.max(0, own.length - V2_STREAMS_PER_CLIENT + 1))) closeStream(entry);
        if (sseClients.size >= V2_MAX_STREAMS) send(response, 429, { error: "Demasiadas conexiones." });
        else startStream(response, clientId);
        return;
      }
      case "POST /api/heartbeat":
        if (ownerActive() && owner !== clientId) { send(response, 409, { error: "Otro operador tiene el control." }); return; }
        // Keeps a transmission alive, but unlike in legacy mode it never renews control.
        // Only the window and press that hold the PTT keep it on (task 5).
        if (ownerActive() && owner === clientId && allows(clientId, "control") && await heartbeatOwns(request, clientId) &&
          ((rig.ptt && agentTx) || hamlibRun || cwGuard.active())) lastBeat = now();
        send(response, 200, { ok: true });
        return;
      case "POST /api/v2/control/release": {
        let text = null;
        try { text = await readBody(request); } catch { /* refused below */ }
        if (!stillValid()) { unauthorized(); return; }
        if (text !== "") { send(response, 400, { error: "Esta petición no admite cuerpo." }); return; }
        const inPerson = inPersonTx();
        const released = await releaseControl(clientId);
        if (!stillValid()) unauthorized();
        else if (released) send(response, 200, inPerson ? { ok: true, sent: false, inPerson: true } : { ok: true });
        else send(response, 503, { error: "No se ha confirmado la recepción. Se mantiene el control." });
        return;
      }
      case "POST /api/rotor":
      case "POST /api/devices/cmd": {
        let body = null;
        try { body = await readJson(request); } catch { /* refused below */ }
        if (!stillValid()) { unauthorized(); return; }
        // Only the stop is passed on, rebuilt here, so no other field can change what it does.
        const isRotor = route === "POST /api/rotor";
        const valid = isRotor
          ? hasExactly(body, ["operation"]) && body.operation === "stop"
          : hasExactly(body, ["id", "command"]) && body.command === "stop" && typeof body.id === "string" && /^[a-z0-9_-]{1,32}$/.test(body.id);
        if (!valid) { forbidden(); return; }
        if (isRotor && !rotor) { send(response, 503, { error: "rotor_not_configured" }); return; }
        try {
          if (isRotor) await rotor.operate({ operation: "stop" }, clientId);
          else await stationDevices.command(body.id, { command: "stop" });
          send(response, 200, { ok: true });
        } catch { send(response, 503, { error: "Parada no confirmada." }); }
        return;
      }
      case "POST /api/cmd": await handleV2Command(request, response, clientId, { stillValid, unauthorized, forbidden }); return;
      default: forbidden();
    }
  }

  async function handleV2Command(request, response, clientId, { stillValid, unauthorized, forbidden, unclaimed = false }) {
    let body = null;
    let failure = null;
    try { body = await readJson(request); } catch (error) { failure = error; }
    if (!stillValid()) { unauthorized(); return; }
    // v2 keying carries { window, press }; the command itself is checked with the legacy rules.
    const pressKey = body && typeof body === "object" && !Array.isArray(body)
      ? { clientId, windowId: body.window, press: body.press } : null;
    let plain = body;
    if (pressKey && V2_PRESS_COMMANDS.includes(body.cmd)) plain = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "window" && key !== "press"));
    const command = failure ? null : validateCommand(plain, rig);
    if (command && isStop(command)) {
      // Any session may stop. It never takes control, and the state is only for clients that can listen.
      // The press named is closed too, so its key-down cannot arrive late. The stop never depends on it.
      if (command.cmd === "ptt" && pressKey) keying.release(pressKey);
      const { status, body: { state, ...result } } = await applyCommand(command, clientId);
      send(response, status, state && stillValid() && allows(clientId, "listen") ? { ...result, state } : result);
      return;
    }
    // `unclaimed`: the central lets the operator of another radio tune this receiver without holding it; keying always needs the lease.
    const free = unclaimed && permissionOf(clientId)?.control === true && !V2_KEYING.includes(body?.cmd) && !ownerActive();
    if (!free && !allows(clientId, "control")) { forbidden(); return; }
    if (failure) { send(response, failure.status || 400, { error: failure.status ? failure.message : "Cuerpo no válido." }); return; }
    const keys = V2_KEYING.includes(body?.cmd);
    if (!keys && !V2_COMMANDS.includes(body?.cmd)) { forbidden(); return; }
    const closed = keys ? gateRefusal() : null;
    if (closed) { send(response, closed.status, closed.body); return; }
    if (command.error) { send(response, command.status || 400, { error: command.error }); return; }
    if (keys) permitRatedW = txRatedW(permissionOf(clientId)) ?? null;
    const refusal = keys
      ? remoteOps.guestTxRefusal(permissionOf(clientId), { freq: txFreq(), rfpower: txPowerFraction(txRatedW(permissionOf(clientId))), rigMaxW: txRatedW(permissionOf(clientId)) })
      : remoteOps.guestCommandRefusal({ transmit: false }, command);
    if (refusal) {
      // A keying refusal says why in the radio role; other refusals stay generic.
      if (keys && radioRole) send(response, 403, { error: refusal });
      else forbidden();
      return;
    }
    if (!commandAllowed()) { send(response, 429, { error: "Demasiados comandos." }); return; }
    // Each key-down reserves one press of one window; a closed, older or foreign press is refused. This comes before
    // claimControl, so a refused key-down never takes the control from anyone (same rule as legacy guests).
    const pressed = keys && V2_PRESS_COMMANDS.includes(command.cmd);
    if (pressed && !(validWindow(pressKey?.windowId) && validPress(pressKey?.press))) { send(response, 400, { error: "Falta la ventana o la pulsación." }); return; }
    const idle = keyOps === 0 && !isTransmitting() && hamlibRun === null && !cwGuard.active();
    if (pressed && !keying.start(pressKey, { idle })) { send(response, 409, { error: "Pulsación no válida para esta ventana." }); return; }
    if (!free && !claimControl(clientId, { label: clientId })) {
      if (pressed) keying.release(pressKey);
      send(response, 409, { error: "Otro operador tiene el control." });
      return;
    }
    let result;
    if (keys) keyOps += 1;
    try { result = await applyCommand(command, clientId, null, keys ? openTicket(clientId) : null); }
    finally {
      if (keys) keyOps -= 1;
      // A key-down that did not key the radio closes its press.
      if (pressed && result?.status !== 200) keying.release(pressKey);
    }
    if (!stillValid()) { unauthorized(); return; }
    const { state, ...rest } = result.body;
    send(response, result.status, state && allows(clientId, "listen") ? { ...rest, state } : rest);
  }

  function startStream(response, clientId) {
    response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    const entry = { response, clientId, last: "" };
    sseClients.add(entry);
    response.on("close", () => { sseClients.delete(entry); rotor?.release(clientId); });
    response.write("retry: 1000\n\n");
    pushState(entry, true);
  }

  async function handleApi(request, response, url) {
    if (access) { await handleV2(request, response, url); return; }
    const clientIp = request.socket.radicodexTunnel ? String(request.headers["x-forwarded-for"] || "").split(",").pop().trim() || request.socket.remoteAddress : request.socket.remoteAddress;
    if (request.method === "GET" && url.pathname === "/api/listen/state") {
      // Public read-only view of "listen live": off by default, rate limited, never any control or token.
      const gate = listenGate.admit(`ip:${clientIp}`);
      if (!gate.ok) { send(response, gate.reason === "disabled" ? 404 : 429, { error: gate.reason === "disabled" ? "No encontrado." : "Demasiadas peticiones." }); return; }
      gate.release();
      send(response, 200, { radio: radioId, freq: rig.freq, mode: rig.mode, smeter: rig.smeter, audio: { rx: Boolean(audio.rx) } });
      return;
    }
    const who = identify(request, url);
    if (!who) {
      send(response, 401, { error: "Token no válido." }, { "WWW-Authenticate": "Bearer" });
      return;
    }
    const owner_ = who.role === "owner";
    const clientId = clientIdOf(request, url);
    const route = `${request.method} ${url.pathname}`;
    if (who.guest && !guestPerm(who)) { send(response, 403, { error: "Sin permiso en esta radio." }); return; }
    if (route === "GET /api/radios") {
      send(response, 200, { radios: [{ id: radioId, label: config.radioLabel || radioId, connected: client.connected, busy: ownerActive(), transmitting: rig.ptt, power: remoteOps.powerSupport(radioId) }] });
      return;
    }
    if (route === "GET /api/me") {
      const perm = guestPerm(who);
      send(response, 200, { role: who.role, label: who.label, radio: radioId, transmit: owner_ ? true : perm.transmit, bands: perm?.bands || [], maxPowerW: perm?.maxPowerW ?? null });
      return;
    }
    if (route.startsWith("GET /api/guests") || route.startsWith("POST /api/guests") || route.startsWith("GET /api/txlog") || route === "POST /api/power" || route === "GET /api/update") {
      if (!owner_) { send(response, 403, { error: "Solo el propietario." }); return; }
      if (route === "GET /api/guests") { send(response, 200, { guests: guests.list() }); return; }
      if (route === "GET /api/txlog") { send(response, 200, { entries: txLog.entries() }); return; }
      if (route === "GET /api/txlog.csv") {
        send(response, 200, txLog.toCsv(), { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tx-log.csv"' });
        return;
      }
      if (route === "GET /api/update") { send(response, 200, { enabled: wantedUpdate.enabled, info: updateInfo }); return; }
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      if (route === "POST /api/guests") {
        const result = guests.invite({ label: body?.label, ttlHours: body?.ttlHours, permissions: { [radioId]: { transmit: body?.transmit === true, bands: body?.bands, maxPowerW: body?.maxPowerW } } });
        if (result.error) { send(response, 400, { error: result.error }); return; }
        send(response, 201, { guest: result.guest, token: result.token });
        return;
      }
      if (route === "POST /api/guests/revoke") {
        if (!guests.revoke(body?.id)) { send(response, 404, { error: "Invitado desconocido." }); return; }
        if (ownerGuestId === body.id && (rig.ptt || agentTx)) await pttOff("invitado revocado");
        send(response, 200, { ok: true });
        return;
      }
      if (route === "POST /api/power") {
        if (body?.on !== false && body?.on !== true) { send(response, 400, { error: "Estado no válido." }); return; }
        if (body.on || !powerOffCmd) { send(response, 501, { error: "Orden de encendido/apagado pendiente de fuente para esta radio." }); return; }
        if (body.confirm !== true) { send(response, 400, { error: "Confirma el apagado de la radio." }); return; }
        if (rig.ptt || agentTx || tune) { send(response, 409, { error: "Apagado bloqueado durante TX." }); return; }
        if (!client.connected) { send(response, 503, { error: "Radio sin conexión." }); return; }
        if (!claimControl(clientId, { label: who.label })) { send(response, 409, { error: "Otro operador tiene el control." }); return; }
        try { await client.sendRaw(powerOffCmd); }
        catch (error) { send(response, 502, { error: `rigctld: ${error.message}` }); return; }
        send(response, 200, { ok: true });
        return;
      }
      send(response, 404, { error: "No encontrado." });
      return;
    }
    if (QSL_ROUTES.includes(route)) {
      // Credentials and TQSL stay at the agent; only the owner reaches the QSO book, the lookup and the LoTW upload.
      if (!owner_) { send(response, 403, { error: "Solo el propietario." }); return; }
      let result;
      if (route === "GET /api/qso") result = qsl.list();
      else if (route === "GET /api/qso.adif") result = await qsl.exportAdif();
      else if (route === "GET /api/qrz/lookup") result = await qsl.lookup(url.searchParams.get("call"));
      else {
        let body;
        try { body = await readJson(request, route === "POST /api/qso/import" ? remoteQsl.IMPORT_LIMIT_BYTES : BODY_LIMIT); }
        catch (error) { send(response, error.status || 400, { error: error.message }); return; }
        if (route === "POST /api/qso") result = await qsl.add(body);
        else if (route === "POST /api/qso/import") result = await qsl.importAdif(body);
        else result = await qsl.uploadLotw(body);
      }
      send(response, result.status, result.body, result.headers);
      return;
    }
    if (route === "GET /api/state") { send(response, 200, snapshot(clientId)); return; }
    if (route === "GET /api/cw/memories" || route === "POST /api/cw/memories") {
      // Listen-only guests get no CW at all; everyone else has their own F1-F8 set, stored here.
      const refusal = remoteOps.guestCommandRefusal(who.guest ? guestPerm(who) : { transmit: true }, { cmd: "cw" });
      if (refusal) { send(response, 403, { error: refusal }); return; }
      const operator = who.guest ? `guest:${who.guest.id}` : "owner";
      if (route === "GET /api/cw/memories") { send(response, 200, { memories: cwMemories.get(operator) }); return; }
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      try { send(response, 200, { memories: cwMemories.set(operator, body?.memories) }); }
      catch (error) {
        if (!(error instanceof CwError)) throw error;
        send(response, 400, { error: error.message });
      }
      return;
    }
    if (route === "GET /api/config") {
      send(response, 200, { callsign: config.callsign, radioScope, audio: { rx: Boolean(audio.rx), tx: Boolean(audio.tx) },
        ...(nativeSpectrum ? { rfSpectrum: "smartsdr" } : {}) });
      return;
    }
    if (route === "GET /api/spectrum" && nativeSpectrum) {
      send(response, 200, { frame: readNativeSpectrum() });
      return;
    }
    if (route === "GET /api/dxcluster") { send(response, 200, dxCluster.snapshot()); return; }
    if (route === "GET /api/ftx") { send(response, 200, ftx.snapshot()); return; }
    if (route === "POST /api/ftx") {
      // Only the owner switches decoding on or off; guests may read the list.
      if (!owner_) { send(response, 403, { error: "Solo el propietario." }); return; }
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      if (typeof body?.enabled !== "boolean" || (body.mode !== undefined && !isFtxMode(body.mode))) { send(response, 400, { error: "Estado no válido." }); return; }
      if (body.enabled && !audio.rx) { send(response, 503, { error: "Audio de recepción no disponible." }); return; }
      if (body.enabled && !ftx.enable(true, body.mode)) { send(response, 503, { error: "Decodificador no disponible." }); return; }
      if (!body.enabled) ftx.enable(false, body.mode);
      send(response, 200, ftx.snapshot());
      return;
    }
    if (route === "GET /api/rotor" || route === "POST /api/rotor") {
      if (!rotor) { send(response, 503, { error: "rotor_not_configured" }); return; }
      try {
        if (request.method === "GET") {
          send(response, 200, await rotor.snapshot({ readPositionNow: url.searchParams.get("command") === "position", clientId }));
          return;
        }
        const body = await readJson(request);
        // Moving the rotor is a device command: listen-only guests may only stop it.
        const refusal = who.guest && body?.operation !== "stop" ? remoteOps.guestCommandRefusal(guestPerm(who), { cmd: "device" }) : null;
        if (refusal) { send(response, 403, { error: refusal }); return; }
        send(response, 200, await rotor.operate(body, clientId));
      } catch (error) {
        if (error instanceof RotorError) send(response, error.status, { error: error.code });
        else send(response, error.status || 500, { error: error.message || "Error interno." });
      }
      return;
    }
    if (route === "GET /api/events") { startStream(response, clientId); return; }
    if (route === "GET /api/devices") { send(response, 200, await stationDevices.status()); return; }
    if (route === "POST /api/devices/cmd") {
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      const stop = body?.command === "stop";
      // Stop never needs the operator lock or a guest permission; every other device command except read needs both.
      if (stop) claimControl(clientId, { acquire: false });
      else if (body?.command !== "read") {
        const refusal = who.guest ? remoteOps.guestCommandRefusal(guestPerm(who), { cmd: "device" }) : null;
        if (refusal) { send(response, 403, { error: refusal }); return; }
        if (!claimControl(clientId, claimAs(who))) { send(response, 409, { error: "Otro operador tiene el control." }); return; }
      }
      try {
        const result = await stationDevices.command(String(body?.id), body);
        if (body?.command === "move") rotorLockHeld = true;
        if (stop) rotorLockHeld = false;
        send(response, 200, { ok: true, result });
      } catch (error) {
        send(response, error.status || 502, { error: error.message, code: error.code });
      }
      return;
    }
    if (route === "POST /api/heartbeat") {
      // Latency probes must not keep an idle operator's control alive; only a held PTT does.
      if (ownerActive() && owner !== clientId) { send(response, 409, { error: "Otro operador tiene el control." }); return; }
      if (owner === clientId && ((rig.ptt && agentTx) || hamlibRun || cwGuard.active())) { lastBeat = now(); ownerSeen = now(); }
      send(response, 200, { ok: true });
      return;
    }
    if (route === "POST /api/cmd") {
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      const command = validateCommand(body, rig);
      if (command.error) { send(response, command.status || 400, { error: command.error }); return; }
      // Releasing PTT or stopping CW is never rate limited or refused: it must always be possible to stop transmitting.
      const release = isStop(command);
      if (!release && !commandAllowed()) { send(response, 429, { error: "Demasiados comandos." }); return; }
      if (release) claimControl(clientId, { acquire: false });
      else {
        // A guest that will be refused must not take the operator lock.
        const refusal = who.guest ? remoteOps.guestCommandRefusal(guestPerm(who), command) : null;
        if (refusal) { send(response, 403, { error: refusal }); return; }
        if (!claimControl(clientId, claimAs(who))) {
          send(response, 409, { error: "Otro operador tiene el control." });
          return;
        }
      }
      const result = await applyCommand(command, clientId, who);
      send(response, result.status, result.body);
      return;
    }
    if (route === "GET /api/qmx") {
      if (qmxPanel) send(response, 200, await qmxPanel.read()); else send(response, 404, { error: "Esta radio no es una QMX." });
      return;
    }
    if (route === "GET /api/settings") {
      send(response, 200, {
        radioId: options.radioId || null, family: settingsFamily, settings: settingsService.list(),
        warning: "Never transmit without a matched load or antenna. Settings are refused while transmitting."
      });
      return;
    }
    if (route === "GET /api/settings/value") {
      const settingId = url.searchParams.get("id") || "";
      if (!liveFor(settingId)) { send(response, 501, { ok: false, error: "Live settings reads are not wired for this radio on the Node shack (model is read-only)." }); return; }
      send(response, ...Object.values(await settingsService.read(settingId)));
      return;
    }
    if (route === "POST /api/settings") {
      let body;
      try { body = await readJson(request); }
      catch (error) { send(response, error.status || 400, { error: error.message }); return; }
      const refusal = who.guest ? remoteOps.guestCommandRefusal(guestPerm(who), { cmd: "setting" }) : null;
      if (refusal) { send(response, 403, { error: refusal }); return; }
      // The bearer-token holder who owns control is the operator; a second client is a viewer.
      const role = claimControl(clientId, claimAs(who)) ? radioSettings.OPERATOR_ROLE : "viewer";
      const result = await settingsService.write(typeof body?.id === "string" ? body.id : "", body?.value, { role });
      send(response, result.status, result.body);
      return;
    }
    send(response, 404, { error: "No encontrado." });
  }

  function serveStatic(request, response, url) {
    const entry = Object.hasOwn(STATIC_FILES, url.pathname) ? STATIC_FILES[url.pathname] : null;
    if (!entry || (request.method !== "GET" && request.method !== "HEAD")) { send(response, 404, "No encontrado."); return; }
    fs.readFile(path.join(__dirname, entry[0]), (error, data) => {
      if (error) { send(response, 404, "No encontrado."); return; }
      response.writeHead(200, { "Content-Type": entry[1], "Content-Length": data.length });
      response.end(request.method === "HEAD" ? undefined : data);
    });
  }

  const upgradedSockets = new Set();

  const requestHandler = async (request, response) => {
    response.setHeader("Content-Security-Policy", CSP);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Cache-Control", "no-store");
    try {
      const url = new URL(request.url, "http://agent.local");
      if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
      else serveStatic(request, response, url);
    } catch (error) {
      if (!response.headersSent) send(response, 500, { error: "Error interno." });
      else response.end();
    }
  };
  const netTimeoutMs = options.netTimeoutMs ?? V2_NET_TIMEOUT_MS;
  const v2Tls = access ? {
    minVersion: "TLSv1.2", handshakeTimeout: netTimeoutMs, headersTimeout: netTimeoutMs, requestTimeout: netTimeoutMs,
    connectionsCheckingInterval: Math.min(1000, netTimeoutMs)
  } : {};
  const server = useTls ? https.createServer({ key: identity.key, cert: identity.cert, ...v2Tls }, requestHandler) : http.createServer(requestHandler);
  if (access) {
    // v2 bounds every request: a fixed header count, and the request/header timeouts above instead of an idle timer
    // (event streams and audio stay open while they are quiet).
    server.maxHeadersCount = V2_MAX_HEADERS;
    server.timeout = 0;
  }
  const connectionGuard = access ? createConnectionGuard({ cidr: lan.cidr }) : null;
  if (connectionGuard) {
    // Every raw connection passes here first, so TLS never sees the ones that are refused.
    const { emit } = server;
    server.emit = function emitGuarded(event, ...args) {
      if (event === "connection" && !connectionGuard.accept(args[0])) return true;
      return emit.call(this, event, ...args);
    };
  }
  // Tunnel sockets carry plain HTTP, so a TLS agent needs a separate plain server for them. v2 has no tunnels.
  const tunnelServer = useTls && !access ? http.createServer(requestHandler) : server;

  // ---- audio WebSocket (/api/audio): RX Opus packets out, TX Opus packets in from the PTT owner ----
  const wsPingMs = options.wsPingMs ?? 10_000;

  // In v2, `clientId` was authenticated before the upgrade.
  function handleAudioSocket(ws, request, clientId = null) {
    ws.clientId = clientId;
    const talker = `audio-${++audioTalkerSeq}`;
    const state = { cid: "", authed: false, rxOn: true, seq: 0, unsubscribe: null, txTimes: [], lastRefusal: 0, lastSeen: now() };
    const fallbackId = `ip:${request.socket.radicodexTunnel ? String(request.headers["x-forwarded-for"] || "").split(",").pop().trim() || request.socket.remoteAddress : request.socket.remoteAddress}`;
    audioSockets.add(ws);
    const authTimer = setTimeout(() => ws.close(4401, "auth"), AUDIO_AUTH_MS);
    authTimer.unref?.();
    const pingTimer = setInterval(() => {
      if (now() - state.lastSeen > wsPingMs * 3) { ws.fail(1001, "timeout"); return; }
      ws.ping();
    }, wsPingMs);
    pingTimer.unref?.();

    const sendJson = value => ws.send(JSON.stringify(value));
    const refuse = reason => {
      const time = now();
      if (time - state.lastRefusal < 1000) return;
      state.lastRefusal = time;
      sendJson({ type: "tx_refused", reason });
    };

    function authenticateV2(body) {
      const valid = hasExactly(body, ["type", "window"]) && body.type === "auth" &&
        typeof body.window === "string" && /^[0-9a-f]{32}$/.test(body.window);
      if (!valid || !hasAccess(clientId, "listen")) { ws.fail(4401, "auth"); return; }
      clearTimeout(authTimer);
      state.authed = true;
      state.cid = clientId;
      state.window = body.window;
      const hello = { type: "hello", tx: { allowed: false, ...AUDIO_FRAME, reason: TX_UNAVAILABLE } };
      if (audio.rx) hello.rx = { ...AUDIO_FRAME };
      sendJson(hello);
      if (audio.rx) subscribeRx();
    }

    function authenticate(message) {
      let body;
      try { body = JSON.parse(message); } catch { body = null; }
      if (access) { authenticateV2(body); return; }
      const ownerOk = body?.type === "auth" && tokenMatches(config.token, body.token);
      const guest = body?.type === "auth" && !ownerOk ? guests.authenticate(body.token) : null;
      const guestOk = Boolean(guest?.permissions[radioId]);
      // Public listen-live: no token, RX only, gated (off by default, rate limited).
      let listen = null;
      if (body?.type === "auth" && !ownerOk && !guestOk && body.listen === true) {
        const gate = listenGate.admit(fallbackId);
        if (gate.ok) listen = gate;
      }
      if (!body || (!ownerOk && !guestOk && !listen) || audioSockets.size > AUDIO_MAX_CLIENTS) {
        listen?.release();
        ws.close(4401, "auth");
        return;
      }
      if (listen) {
        state.listen = listen;
        state.canTx = false;
      } else state.canTx = ownerOk || Boolean(guest.permissions[radioId].transmit);
      state.guestId = guest?.id || null;
      clearTimeout(authTimer);
      state.authed = true;
      state.cid = listen ? `listen:${fallbackId}` : typeof body.cid === "string" && /^[\w-]{1,64}$/.test(body.cid) ? body.cid : fallbackId;
      const hello = { type: "hello" };
      if (audio.rx) hello.rx = { ...AUDIO_FRAME };
      if (!listen && (audio.tx || audio.txReason)) {
        hello.tx = { allowed: Boolean(audio.tx), ...AUDIO_FRAME };
        if (!audio.tx) hello.tx.reason = audio.txReason;
      }
      sendJson(hello);
      if (audio.rx) subscribeRx();
    }

    // Checked each time something is sent, so audio stops even if a notification is missed.
    function mayReceive() {
      if (!ws.open) return false;
      if (!access || hasAccess(clientId, "listen")) return true;
      ws.fail(4401, "auth");
      return false;
    }

    function subscribeRx() {
      if (state.unsubscribe) return;
      state.unsubscribe = audio.subscribe({
        onPacket: packet => {
          if (!mayReceive() || ws.socket.writableLength > AUDIO_BACKLOG_BYTES) return;
          const frame = Buffer.alloc(5 + packet.length);
          frame[0] = 1;
          frame.writeUInt32BE(state.seq >>> 0, 1);
          state.seq = (state.seq + 1) >>> 0;
          packet.copy(frame, 5);
          ws.send(frame);
        },
        onLevel: rms => {
          if (mayReceive() && ws.socket.writableLength <= AUDIO_BACKLOG_BYTES) sendJson({ type: "level", rms });
        }
      });
    }

    function unsubscribeRx() {
      state.unsubscribe?.();
      state.unsubscribe = null;
    }

    function handleTx(data) {
      // v2 audio is receive only.
      if (access) { refuse(TX_UNAVAILABLE); return; }
      if (data.length < 6) return;
      const time = now();
      while (state.txTimes.length && time - state.txTimes[0] >= 1000) state.txTimes.shift();
      if (state.txTimes.length >= AUDIO_TX_RATE) return;
      state.txTimes.push(time);
      if (!audio.tx) { refuse("TX de audio no disponible."); return; }
      if (!state.canTx) { refuse("Sin permiso de TX."); return; }
      if (owner !== state.cid) { refuse("No tienes el control."); return; }
      if (!rig.ptt || !agentTx) { refuse("PTT apagado."); return; }
      lastBeat = time;
      ownerSeen = time;
      audio.txWrite(data.subarray(5), talker);
    }

    ws.on("message", (data, binary) => {
      state.lastSeen = now();
      if (!state.authed) {
        if (binary) ws.close(4401, "auth");
        else authenticate(data);
        return;
      }
      if (binary) {
        if (access || data[0] === 2) handleTx(data);
        return;
      }
      let body;
      try { body = JSON.parse(data); } catch { return; }
      if (body?.type === "rx" && typeof body.on === "boolean" && audio.rx) {
        if (body.on) subscribeRx(); else unsubscribeRx();
      }
    });
    ws.on("pong", () => { state.lastSeen = now(); });
    ws.on("close", () => {
      // Unkey first: nothing may delay or skip T 0 when the PTT owner's socket goes away.
      try {
        if (state.authed && owner === state.cid && (rig.ptt || agentTx)) pttOff("socket de audio cerrado");
      } finally {
        clearTimeout(authTimer);
        clearInterval(pingTimer);
        audioSockets.delete(ws);
        state.listen?.release();
        unsubscribeRx();
      }
    });
  }

  // The session must be offered as `auth.<token>` next to `radicodex-v2`, in any order and with nothing else.
  function offeredToken(request) {
    const lines = request.headersDistinct["sec-websocket-protocol"] || [];
    const offered = lines.length === 1 ? lines[0].split(",").map(item => item.trim()) : [];
    const credential = offered.find(item => item.startsWith("auth."));
    return offered.length === 2 && offered.includes(V2_PROTOCOL) && credential ? credential.slice(5) : null;
  }

  function handleUpgradeV2(request, socket, head, pathname) {
    socket.on("error", () => {});
    const reject = status => {
      socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () => socket.destroy());
    };
    if (pathname !== AUDIO_PATH) { reject(403); return; }
    const who = closing || networkDown ? null : auth.authenticate(offeredToken(request));
    if (!who) { reject(401); return; }
    const { clientId } = who;
    if (!allows(clientId, "listen")) { reject(403); return; }
    const own = [...audioSockets].filter(ws => ws.open && ws.clientId === clientId);
    for (const ws of own.slice(0, Math.max(0, own.length - V2_AUDIO_PER_CLIENT + 1))) ws.fail(4408, "replaced");
    if ([...audioSockets].filter(ws => ws.open).length >= AUDIO_MAX_CLIENTS) { reject(429); return; }
    const ws = remoteWs.acceptUpgrade(request, socket, head, { maxPayload: 4096, protocol: V2_PROTOCOL });
    if (ws) handleAudioSocket(ws, request, clientId);
  }

  function handleUpgrade(request, socket, head) {
    let pathname = "";
    try { pathname = new URL(request.url, "http://agent.local").pathname; } catch { /* rejected below */ }
    if (access) { handleUpgradeV2(request, socket, head, pathname); return; }
    if (pathname !== AUDIO_PATH || closing) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    const ws = remoteWs.acceptUpgrade(request, socket, head, { maxPayload: 4096 });
    if (ws) handleAudioSocket(ws, request);
  }
  server.on("upgrade", handleUpgrade);
  if (tunnelServer !== server) tunnelServer.on("upgrade", handleUpgrade);

  // ---- relay client: outgoing control channel + one data channel per client session ----
  let relayControl = null;
  let relayAttempt = 0;
  let relayRetry = null;

  const relayRequests = new Set();

  function relayRequest(pathname) {
    const base = new URL(relayConfig.url);
    const transport = base.protocol === "https:" ? https : http;
    const request = transport.request({
      host: base.hostname.replace(/^\[|\]$/g, ""),
      port: base.port || (base.protocol === "https:" ? 443 : 80),
      method: "GET",
      path: `${base.pathname.replace(/\/$/, "")}/tunnel/${relayConfig.station}${pathname}`,
      agent: false,
      headers: { Authorization: `Bearer ${relayConfig.secret}`, Connection: "Upgrade", Upgrade: RELAY_UPGRADE }
    });
          relayRequests.add(request);
          request.on("close", () => relayRequests.delete(request));
          return request;
  }

  function openDataChannel(sessionId) {
    if (closing || !SESSION_ID.test(sessionId)) return;
    const request = relayRequest(`/data/${sessionId}`);
    request.setTimeout(10_000, () => request.destroy());
    request.on("error", () => {});
    request.on("response", reply => { reply.resume(); });
    request.on("upgrade", (reply, socket, head) => {
      request.setTimeout(0);
      socket.setTimeout(0);
      socket.setNoDelay(true);
      socket.on("error", () => {});
      socket.radicodexTunnel = true;
      upgradedSockets.add(socket);
      socket.on("close", () => upgradedSockets.delete(socket));
      if (head?.length) socket.unshift(head);
      tunnelServer.emit("connection", socket);
    });
    request.end();
  }

  function scheduleRelayRetry() {
    if (closing || relayRetry) return;
    const delay = Math.min(relayBackoff.max, relayBackoff.min * 2 ** relayAttempt);
    relayAttempt += 1;
    relayRetry = setTimeout(() => { relayRetry = null; connectRelay(); }, delay * (0.8 + Math.random() * 0.4));
    relayRetry.unref?.();
  }

  function connectRelay() {
    if (access || closing || !relayConfig) return;
    const request = relayRequest("");
    let up = false;
    request.setTimeout(15_000, () => request.destroy());
    request.on("error", error => { log(`rele: ${error.message}`); if (!up) scheduleRelayRetry(); });
    request.on("response", reply => {
      reply.resume();
      log(reply.statusCode === 401 ? "relé: secreto o estación no válidos" : `relé: respuesta ${reply.statusCode}`);
    });
    request.on("close", () => { if (!up) scheduleRelayRetry(); });
    request.on("upgrade", (reply, socket, head) => {
      up = true;
      request.setTimeout(0);
      socket.setTimeout(0);
      socket.setKeepAlive(true, 30_000);
      relayControl?.destroy();
      relayControl = socket;
      relayState.connected = true;
      relayAttempt = 0;
      log("relé conectado");
      let buffer = "";
      // The relay pings every 20 s; a silent link means a dead relay or NAT mapping.
      let idle = setTimeout(() => socket.destroy(), 60_000);
      idle.unref?.();
      const feed = chunk => {
        buffer += chunk.toString("latin1");
        if (buffer.length > 4096) { socket.destroy(); return; }
        let index;
        while ((index = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          clearTimeout(idle);
          idle = setTimeout(() => socket.destroy(), 60_000);
          idle.unref?.();
          if (line === "PING") socket.write("PONG\n");
          else if (line.startsWith("OPEN ")) openDataChannel(line.slice(5).trim());
        }
      };
      socket.on("data", feed);
      socket.on("error", () => {});
      socket.once("close", () => {
        clearTimeout(idle);
        if (relayControl === socket) {
          relayControl = null;
          relayState.connected = false;
          log("relé desconectado");
          scheduleRelayRetry();
        }
      });
      if (head?.length) feed(head);
    });
    request.end();
  }

  function relayLinks() {
    if (!relayConfig) return null;
    const base = new URL(relayConfig.url);
    return {
      url: relayConfig.url,
      station: relayConfig.station,
      console: `${base.protocol}//${base.host}/s/${relayConfig.station}/#token=${config.token}`,
      android: `radicodex-remote://pair?relay=${encodeURIComponent(relayConfig.url)}&station=${relayConfig.station}#token=${config.token}`
    };
  }

  // In v2, access is checked every time, and a peer that stops reading cannot make the agent store data without limit.
  function writeStream(entry, text) {
    if (access && (!hasAccess(entry.clientId, "listen") || entry.response.writableLength > V2_STREAM_BACKLOG_BYTES)) closeStream(entry);
    else entry.response.write(text);
  }

  function pushState(entry, force = false) {
    const text = JSON.stringify(snapshot(entry.clientId));
    if (!force && text === entry.last) return;
    entry.last = text;
    writeStream(entry, `data: ${text}\n\n`);
  }

  // Idle-only, opt-in: downloads a signed release asset and tells the operator; installing stays a manual step.
  async function runUpdateCheck() {
    const idle = !rig.ptt && !agentTx && !tune && !ownerActive();
    if (!wantedUpdate.enabled || !idle || closing) return null;
    const http = async (url, kind) => {
      const reply = await fetch(url, { headers: { "User-Agent": "BricohamsRemoteShack" }, signal: AbortSignal.timeout(30_000), redirect: "follow" });
      if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
      return kind === "json" ? reply.json() : reply.arrayBuffer();
    };
    try {
      updateInfo = await remoteOps.checkForUpdate({
        currentVersion: options.currentVersion ?? require("./package.json").version, assetName: wantedUpdate.asset,
        fetchJson: options.updateFetchJson || (url => http(url, "json")), fetchBytes: options.updateFetchBytes || (url => http(url, "bytes")),
        saveDir: path.join(configDir, "updates")
      });
      if (updateInfo.status === "downloaded") setNotice(`Actualización ${updateInfo.version} descargada y verificada (SHA-256 ${updateInfo.sha256.slice(0, 12)}...). Instalala manualmente.`);
    } catch (error) { log(`actualizacion: ${error.message}`); }
    return updateInfo;
  }

  function lanChanged() {
    try {
      const current = readLan(options, config.lanInterface);
      return current.address !== lan.address || current.cidr !== lan.cidr;
    } catch { return true; }
  }

  // PTT first, without waiting for the radio. Nothing listens again until the agent is restarted.
  function checkLan() {
    if (closing || networkDown || !lanChanged()) return;
    networkDown = true;
    clearInterval(lanTimer);
    releaseTx("red cambiada");
    removeControl();
    for (const entry of sseClients) closeStream(entry);
    connectionGuard.shutdown();
    server.close();
    notify("La red elegida ha cambiado o no está disponible. El acceso remoto queda cerrado hasta que reinicies el agente.");
  }

  // ---- radio role: everything below runs only in the internal agent child; the central process drives it over IPC ----
  function sendIpc(message) {
    try { if (ipc.connected !== false) ipc.send(message, () => {}); } catch { /* a dead channel is handled by its "disconnect" event */ }
  }

  function setRadioState(next) {
    radioState = next;
    reportState();
  }

  // Sent when state, ptt, agentTx or rxConfirmedAt change, and otherwise at most every RADIO_STATE_EVERY_MS (500 ms) for the snapshot.
  // `agentTx` tells the central whether the agent keyed the radio: `ptt && !agentTx` is TX in person.
  // The supervisor forks this child with serialization "advanced" so audio Buffers cross the channel intact.
  function reportState() {
    if (!radioRole || ipcLost) return;
    const message = {
      type: "state", radioId, state: radioState === "rx" && rig.ptt ? "tx" : radioState, ptt: Boolean(rig.ptt),
      agentTx: agentKeyed(), rxConfirmedAt, snapshot: snapshot("")
    };
    const key = JSON.stringify([message.state, message.ptt, message.agentTx, message.rxConfirmedAt]);
    const at = monotonic();
    if (key === lastReportKey && at - lastReportAt < RADIO_STATE_EVERY_MS) return;
    const text = JSON.stringify(message);
    lastReportKey = key;
    lastReport = text;
    lastReportAt = at;
    sendIpc(message);
  }

  // A new agent, or a reconnected rigctld, is "unknown" until two fresh reads confirm RX. The PTT stop is sent only when this
  // agent may have keyed the radio itself (`mayHaveKeyed`); otherwise a PTT that is on is in-person TX (design 16.3), which is
  // never cut: the agent stays "unknown", reports it and waits until the PTT is off. Tuner stops never touch the PTT.
  // A radio that cannot be read reliably is "rx-only"; one that does not confirm after the stop is "blocked".
  async function confirmStartup(tuner, mayHaveKeyed) {
    const gen = ++startupGen;
    if (radioState !== "blocked") setRadioState("unknown");
    try { if (await runStop({ tuner, guarded: false, ptt: mayHaveKeyed }) && mayHaveKeyed) endEmergency(); } catch { /* the reads below decide */ }
    if (gen !== startupGen || closing || ipcLost) return;
    let rx;
    for (;;) {
      try { rx = await readTxOffConfirmed(); } catch { rx = { ok: false, last: "slow" }; }
      if (gen !== startupGen || closing || ipcLost || radioState === "blocked") return;
      if (rx.ok || mayHaveKeyed || rx.last !== "tx") break;
      await sleep(500);
      if (gen !== startupGen || closing || ipcLost || radioState === "blocked") return;
    }
    if (rx.ok) {
      rxConfirmedAt = now();
      pttReadable = true;
      setRadioState("rx");
    } else {
      pttReadable = rx.last !== "unreadable";
      setRadioState(pttReadable ? "blocked" : "rx-only");
    }
    sendIpc({ type: "ready", radioId, pttReadable });
  }

  // After the agent released its own PTT, RX must be confirmed again; otherwise the radio stays blocked until the
  // administrator unlocks it. The gate stays closed meanwhile.
  async function confirmAfterRelease(done) {
    if (releasing) return;
    releasing = true;
    try {
      await done.catch(() => {});
      const rx = await readTxOffConfirmed();
      if (rx.ok) rxConfirmedAt = now();
      else if (radioState === "rx" && !ipcLost) { setRadioState("blocked"); startStopRetry(); }
    } catch {
      if (radioState === "rx") setRadioState("blocked");
    } finally { releasing = false; }
  }

  function replyIpc(id, status, body) {
    sendIpc({ type: "reply", id, status, body });
  }

  // An open permit is accepted in the radio role only from the central over IPC (the channel is exclusive between the two
  // processes) and marked `from: "central"`. Other roles accept it only when a test built them with allowOpenTxPermit.
  function acceptPermit(message) {
    if (message.radioId !== radioId) return;
    const { verdict } = message;
    let central = false;
    if (verdict === null) {
      central = radioRole && message.from === "central";
      if (!central && options.allowOpenTxPermit !== true) { lastPermit = null; return; }
    } else if (typeof verdict !== "string" || !verdict) return;
    lastPermit = { verdict, at: monotonic(), central };
  }

  // Always accepted, whoever is in control and whatever the permit says.
  async function stopFromCentral(message) {
    if (inPersonTx()) { replyIpc(message.id, 200, { ok: true, sent: false, inPerson: true }); return; }
    accessories.standby("operator").catch(() => {});
    let ok = false;
    try {
      await pttOff("parada del central");
      ok = lastStopOk === true;
    } catch { /* reported below */ }
    replyIpc(message.id, ok ? 200 : 503, ok ? { ok: true } : { ok: false, error: "Parada no confirmada." });
  }

  async function confirmRxFromCentral(message) {
    let rx = { ok: false };
    try { rx = await readTxOffConfirmed(); } catch { /* not confirmed */ }
    if (rx.ok) rxConfirmedAt = now();
    // Only the administrator's unlock (asked by the central) takes a radio out of "blocked", and only after the reads.
    if (rx.ok && message.unlock === true && radioState === "blocked" && !ipcLost && !closing) {
      endEmergency();
      setRadioState("rx");
    }
    replyIpc(message.id, rx.ok ? 200 : 503, rx.ok ? { ok: true } : { ok: false, error: "No se ha confirmado la recepción." });
  }

  function rememberCaller(clientId, permission) {
    const bands = Array.isArray(permission.bands)
      ? permission.bands.slice(0, RADIO_MAX_BANDS).filter(band => band && Number.isFinite(band.minHz) && Number.isFinite(band.maxHz)).map(({ minHz, maxHz }) => ({ minHz, maxHz }))
      : [];
    radioCallers.delete(clientId);
    radioCallers.set(clientId, {
      listen: permission.listen === true, control: permission.control === true, transmit: permission.transmit === true,
      bands, maxPowerW: Number.isFinite(permission.maxPowerW) && permission.maxPowerW > 0 ? permission.maxPowerW : null,
      ratedPowerW: Number.isFinite(permission.ratedPowerW) && permission.ratedPowerW > 0 ? permission.ratedPowerW : null
    });
    if (radioCallers.size > RADIO_MAX_CALLERS) radioCallers.delete(radioCallers.keys().next().value);
  }

  // The central already authenticated the client. The route runs through the same handlers as v2 over a fake request.
  async function radioCall(message) {
    const { id, route, clientId, permission, body } = message;
    if (closing) { replyIpc(id, 503, { error: "Agente cerrándose." }); return; }
    const plain = permission && typeof permission === "object" && !Array.isArray(permission);
    if (!RADIO_CALL_ROUTES.includes(route) || typeof clientId !== "string" || !clientId || clientId.length > 128 || !plain) {
      replyIpc(id, 400, { error: "Petición no válida." });
      return;
    }
    rememberCaller(clientId, permission);
    const request = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      headers: { "content-type": "application/json" }
    });
    let finished = false;
    let captured;
    const reply = new Promise(resolve => {
      captured = {
        status: 500,
        writeHead(status) { this.status = status; },
        end(payload) {
          if (finished) return;
          finished = true;
          let parsed = payload;
          try { parsed = JSON.parse(payload); } catch { /* plain text */ }
          resolve({ status: this.status, body: parsed });
        }
      };
    });
    const stillValid = () => !closing && !ipcLost;
    const unauthorized = () => send(captured, 401, { error: "Sesión no válida." });
    const forbidden = () => send(captured, 403, { error: "Sin permiso." });
    try {
      if (route === "GET /api/ftx" || route === "POST /api/ftx") {
        if (permission.listen !== true || (route === "POST /api/ftx" && permission.control !== true)) forbidden();
        else if (route === "POST /api/ftx" && (typeof body?.enabled !== "boolean" || (body.mode !== undefined && !isFtxMode(body.mode)))) send(captured, 400, { error: "Estado no válido." });
        else if (route === "POST /api/ftx" && body.enabled && !audio.rx) send(captured, 503, { error: "Audio de recepción no disponible." });
        else {
          if (route === "POST /api/ftx" && body.enabled && !ftx.enable(true, body.mode)) {
            send(captured, 503, { error: "Decodificador no disponible." });
            return;
          }
          if (route === "POST /api/ftx" && !body.enabled) ftx.enable(false, body.mode);
          send(captured, 200, ftx.snapshot());
        }
      } else if (route === "GET /api/settings" || route === "GET /api/settings/value" || route === "POST /api/settings") {
        await settingsCall(route, clientId, permission, body, captured);
      } else if (route === "GET /api/qmx") {
        if (permission.listen !== true) forbidden();
        else if (!qmxPanel) send(captured, 404, { error: "Esta radio no es una QMX." });
        else send(captured, 200, await qmxPanel.read());
      } else if (route.startsWith("GET") || route === "POST /api/heartbeat") {
        if (!allows(clientId, "listen")) forbidden();
        else if (route === "GET /api/state") send(captured, 200, snapshot(clientId));
        else if (ownerActive() && owner !== clientId) send(captured, 409, { error: "Otro operador tiene el control." });
        else {
          // Keeps a transmission alive; only the window and press that hold the PTT do (as in v2).
          if (ownerActive() && owner === clientId && allows(clientId, "control") && await heartbeatOwns(request, clientId) &&
            ((rig.ptt && agentTx) || hamlibRun || cwGuard.active())) lastBeat = now();
          send(captured, 200, { ok: true });
        }
      } else if (route === "POST /api/v2/control/release") {
        let text = null;
        try { text = await readBody(request); } catch { /* refused below */ }
        if (text !== "") send(captured, 400, { error: "Esta petición no admite cuerpo." });
        else {
          const inPerson = inPersonTx();
          if (await releaseControl(clientId)) send(captured, 200, inPerson ? { ok: true, sent: false, inPerson: true } : { ok: true });
          else send(captured, 503, { error: "No se ha confirmado la recepción. Se mantiene el control." });
        }
      } else await handleV2Command(request, captured, clientId, { stillValid, unauthorized, forbidden, unclaimed: message.unclaimed === true });
    } catch (error) {
      log(`Error interno al atender una llamada del central (${error?.message || "sin detalle"}).`);
      send(captured, 500, { error: "Error interno." });
    }
    if (!finished) send(captured, 500, { error: "Error interno." });
    const { status, body: replyBody } = await reply;
    replyIpc(id, status, replyBody);
  }

  // Settings behind the central. The central already judged the permit; here the class, the holder and the TX state are checked again.
  async function settingsCall(route, clientId, permission, body, out) {
    if (permission.listen !== true) { send(out, 403, { error: "Sin permiso." }); return; }
    powerRatedW = txRatedW(permission) ?? null;
    if (route === "GET /api/settings") {
      send(out, 200, { radioId: options.radioId || null, family: settingsFamily, settings: settingsService.list(), warning: "Settings are refused while transmitting." });
      return;
    }
    const id = typeof body?.id === "string" ? body.id : "";
    if (route === "GET /api/settings/value") {
      if (!liveFor(id)) { send(out, 501, { ok: false, error: "Live settings reads are not wired for this radio." }); return; }
      send(out, ...Object.values(await settingsService.read(id)));
      return;
    }
    const setting = settingsService.list().find(item => item.id === id);
    const cls = radioSettings.settingClass(setting);
    if (!setting || body?.class !== cls || !["rx", "tx", "power"].includes(cls)) { send(out, 403, { error: "Ajuste no permitido." }); return; }
    if (permission.control !== true || leaseHolder?.valid()?.clientId !== clientId) { send(out, 403, { error: "Sin control del equipo." }); return; }
    if (cls !== "rx" && permission.transmit !== true) { send(out, 403, { error: "Sin permiso de transmisión." }); return; }
    if (cls === "power") {
      // Checked again here: raising the power needs a known current value and stays within the operator's limit and the rated watts.
      const requested = Number(body.value);
      const current = Number.isFinite(rfpowerW) ? rfpowerW : Number.isFinite(rig.levels.rfpower) && powerRatedW > 0 ? rig.levels.rfpower * powerRatedW : null;
      const limits = [permission.maxPowerW, powerRatedW].filter(value => Number.isFinite(value) && value > 0);
      const lowering = Number.isFinite(current) && requested <= current;
      if (!Number.isFinite(requested) || (!lowering && (!limits.length || requested > Math.min(...limits)))) { send(out, 403, { error: "Potencia por encima del límite permitido." }); return; }
    }
    const result = await settingsService.write(id, body.value, { role: radioSettings.OPERATOR_ROLE });
    if (cls === "power" && result.status === 200) dropPowerW();
    send(out, result.status, result.body);
  }

  function handleIpcMessage(message) {
    if (!message || typeof message !== "object" || ipcLost || closing) return;
    const hasId = typeof message.id === "string" || Number.isSafeInteger(message.id);
    if (message.type === "lease") {
      if (leaseHolder.accept(message) && message.clientId !== null) leaseGen = Math.max(leaseGen, message.controlGen);
    }
    else if (message.type === "tx-permit") acceptPermit(message);
    else if (message.type === "cw-enabled" && message.radioId === radioId && typeof message.enabled === "boolean") {
      cwAllowed = message.enabled;
      if (!cwAllowed && cwGuard.active()) releaseTx("CW remota desactivada");
    }
    else if (message.type === "tx-voice" && message.radioId === radioId && message.on === true) voiceBegin();
    else if (message.type === "tx-audio" && message.radioId === radioId) voiceFrame(message.frame);
    else if (message.type === "tx-ftx" && message.radioId === radioId) ftxBegin(message);
    else if (message.type === "stop" && hasId) stopFromCentral(message).catch(() => {});
    else if (message.type === "confirm-rx" && hasId) confirmRxFromCentral(message).catch(() => {});
    else if (message.type === "call" && hasId) radioCall(message).catch(error => log(`Error interno al atender una llamada del central (${error?.message || "sin detalle"}).`));
  }

  // The central is gone: release what the agent keyed, send the stop, accept nothing more and leave. One 5 s deadline
  // counts from the disconnect: stop + RX confirmation up to 3.5 s, close up to 1 s, then exit whatever happened.
  async function onIpcLost() {
    if (ipcLost) return;
    ipcLost = true;
    radioState = "blocked";
    lastPermit = null;
    startupGen += 1;
    let confirmed = false;
    let exited = false;
    const finish = () => {
      if (exited) return;
      exited = true;
      clearTimeout(hardTimer);
      options.onExit?.({ confirmed });
    };
    const hardTimer = setTimeout(finish, RADIO_IPC_EXIT_MS);
    const within = (promise, ms) => new Promise(resolve => {
      const timer = setTimeout(resolve, ms);
      promise.then(() => { clearTimeout(timer); resolve(); }, () => { clearTimeout(timer); resolve(); });
    });
    await within((async () => {
      await pttOff("canal interno perdido");
      confirmed = inPersonTx() ? false : (await readTxOffConfirmed()).ok;
    })(), RADIO_IPC_STOP_MS);
    await within(close(), RADIO_IPC_CLOSE_MS);
    finish();
  }

  async function startRadio() {
    ipcListeners = { message: handleIpcMessage, disconnect: onIpcLost };
    ipc.on("message", ipcListeners.message);
    ipc.on("disconnect", ipcListeners.disconnect);
    reportState();
    client.start();
    watchdog = setInterval(watchTx, 100);
    meterTimer = setInterval(pollTxMeters, meterMs);
    for (const timer of [watchdog, meterTimer]) timer.unref?.();
    // A rigctld that never answers leaves the state "unknown", which is not "offline": report it after a grace period.
    const startedAt = monotonic();
    unreachableTimer = setInterval(() => {
      if (radioState === "unknown" && !client.connected && monotonic() - startedAt > (options.unreachableMs ?? 1500)) setRadioState("offline");
    }, 100);
    unreachableTimer.unref?.();
    // Receive audio goes to the central as it is; there is no TX audio path in this role.
    if (audio.rx) {
      stopAudio = audio.subscribe({ onPacket: packet => sendIpc({ type: "audio", radioId, frame: Buffer.from(packet) }), onLevel: () => {} });
    }
    return { role: "radio", radioId };
  }

  async function start() {
    if (radioRole) return startRadio();
    if (!access) return open();
    try {
      if (lanChanged()) throw startError("LAN_CHANGED");
      const address = await open();
      lanTimer = setInterval(checkLan, options.lanCheckMs ?? V2_LAN_CHECK_MS);
      lanTimer.unref?.();
      return address;
    } catch (error) {
      await close();
      throw Object.hasOwn(START_MESSAGES, error?.code ?? "") ? error : startError("LISTEN_FAILED");
    }
  }

  async function open() {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(options.port ?? 8788, host, resolve);
    });
    client.start();
    dxCluster.start();
    connectRelay();
    watchdog = setInterval(watchTx, 100);
    meterTimer = setInterval(pollTxMeters, meterMs);
    sseTimer = setInterval(() => { for (const entry of sseClients) pushState(entry); }, 250);
    keepAliveTimer = setInterval(() => { for (const entry of sseClients) writeStream(entry, ": keep-alive\n\n"); }, 15_000);
    // State is only sent when it changes: this named event lets the console tell "no change" from a dead stream.
    aliveTimer = setInterval(() => { for (const entry of sseClients) writeStream(entry, "event: alive\ndata: 1\n\n"); }, options.aliveMs ?? 2000);
    for (const timer of [watchdog, meterTimer, sseTimer, keepAliveTimer, aliveTimer]) timer.unref?.();
    if (wantedUpdate.enabled) {
      updateTimer = setInterval(runUpdateCheck, options.updateEveryMs ?? 6 * 3_600_000);
      updateTimer.unref?.();
    }
    return server.address();
  }

  async function close() {
    if (closing) return;
    closing = true;
    clearTimeout(pollTimer);
    clearInterval(watchdog);
    clearInterval(meterTimer);
    clearInterval(sseTimer);
    clearInterval(keepAliveTimer);
    clearInterval(aliveTimer);
    clearInterval(updateTimer);
    clearInterval(lanTimer);
    clearInterval(unreachableTimer);
    if (radioRole) {
      stopAudio?.();
      stopAudio = null;
      if (ipcListeners) { ipc.off?.("message", ipcListeners.message); ipc.off?.("disconnect", ipcListeners.disconnect); }
    }
    const wasEmergency = emergency;
    endEmergency();
    // PTT off first; CW, accessories and station devices are made safe even if it fails.
    try {
      if (client.connected && (rig.ptt || agentTx || tune || hamlibRun)) await pttOff("cierre del agente");
      await settleStopBeforeClose(wasEmergency);
    } finally {
      stopWatchingStore?.();
      stopWatchingClients?.();
      auth?.close();
      try { if (cwGuard.active()) await cwHalt(); } catch { /* CW stop is best effort */ }
      clearTimeout(cwTimer);
      try { await accessories.emergencyStop("close"); }
      finally { await amplifierDriver?.close?.().catch(() => {}); await stationDevices.safeAll().catch(() => {}); }
    }
    client.stop();
    dxCluster.stop();
    ftx.close();
    for (const ws of audioSockets) { ws.fail(1001, "shutdown"); ws.socket.destroy(); }
    audio.close?.();
    await rotor?.close();
    relayRequests.clear();
    for (const entry of sseClients) entry.response.end();
    sseClients.clear();
    for (const socket of upgradedSockets) socket.destroy();
    connectionGuard?.shutdown();
    clearTimeout(relayRetry);
    relayControl?.destroy();
    relayState.connected = false;
    await new Promise(resolve => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    if (tunnelServer !== server) {
      await new Promise(resolve => {
        tunnelServer.close(() => resolve());
        tunnelServer.closeAllConnections();
      });
    }
    releaseLock();
  }

  // Lets the station supervisor surface an emergency stop in the console.
  function notify(text) {
    log(text);
    setNotice(text);
  }

  // Last, because this starts a timer. Auth's store listener must be registered before the agent's own one.
  const authNow = options.authNow || (() => performance.now());
  const publicLimiter = access ? createAddressLimiter({ now: authNow }) : null;
  const auth = access ? createAuth({
    store: access.store, spki: access.identity.spki, now: authNow, onError: () => log("Error interno de autenticación.")
  }) : null;
  // Nothing may throw out of these listeners, and one client's failure must not affect the others.
  const quietly = action => clientId => {
    try { action(clientId); } catch { log("Error interno al revisar un acceso."); }
  };
  const stopWatchingClients = auth?.onClientEnd(quietly(endClient));
  const stopWatchingStore = access?.store.onChange(clientIds => { clientIds.forEach(quietly(reviewClient)); });

  return {
    auth, store: access ? access.store : null, spki: access ? access.identity.spki : null,
    server, client, token: config.token, config, start, close, snapshot, relayLinks, notify, guests, txLog, runUpdateCheck,
    tls: useTls, fingerprint: identity?.fingerprint || "", settings: settingsService,
    // Read-only, for diagnostics and tests: which client and press hold the v2 key, never the window id.
    pressHolder: () => { const held = keying.current(); return held ? { clientId: held.clientId, press: held.press } : null; }
  };
}

function parseArgs(argv, env = process.env) {
  const args = { listen: env.REMOTE_LISTEN || "127.0.0.1" };
  // v2 refuses other listen addresses, so it must know if this one is only the default.
  if (env.REMOTE_LISTEN) args.listenExplicit = true;
  const flags = {
    "--listen": "listen", "--port": "port", "--rigctld-host": "rigctldHost", "--rigctld-port": "rigctldPort",
    "--config-dir": "configDir", "--relay": "relayUrl", "--station": "relayStation",
    "--station-secret": "relaySecret", "--audio-input": "audioInput", "--audio-output": "audioOutput",
    "--rotor-port": "rotorPort", "--rotor-park": "rotorPark", "--rotor-offset": "rotorOffset",
    "--smartsdr-host": "smartsdrHost", "--smartsdr-port": "smartsdrPort",
    // The backup password is always asked on the console: never as an argument or a variable.
    "--restore-access": "restoreAccess", "--leave-access": "leaveAccess"
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--tls" || argv[i] === "--no-tls") { args.tls = argv[i] === "--tls"; continue; }
    if (argv[i] === "--new-identity") { args.newIdentity = true; continue; }
    if (argv[i] === "--allow-tx") { args.allowTx = true; continue; }
    if (argv[i] === "--rotor-motion") { args.rotorMotion = true; continue; }
    if (argv[i] === "--smartsdr-allow-tx") { args.smartsdrAllowTx = true; continue; }
    const name = flags[argv[i]];
    if (!name || i + 1 >= argv.length) throw new Error(`Argumento no válido: ${argv[i]}`);
    args[name] = argv[i += 1];
    if (name === "listen") args.listenExplicit = true;
  }
  for (const key of ["port", "rigctldPort", "rotorPort", "smartsdrPort"]) {
    if (args[key] === undefined) continue;
    const value = Number(args[key]);
    if (!Number.isInteger(value) || value < 0 || value > 65535) throw new Error(`Puerto no válido: ${args[key]}`);
    args[key] = value;
  }
  return args;
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(item => item && item.family === "IPv4" && !item.internal).map(item => item.address);
}

function rotorFromArgs(args) {
  if (args.rotorPort === undefined) return undefined;
  const pair = (text, name) => {
    const parts = String(text).split(",").map(Number);
    if (parts.length !== 2 || !parts.every(Number.isFinite)) throw new Error(`${name} requiere "azimut,elevación".`);
    return parts;
  };
  const rotor = { port: args.rotorPort, label: "Rotor", motionEnabled: args.rotorMotion === true };
  if (args.rotorPark) { const [azimuth, elevation] = pair(args.rotorPark, "--rotor-park"); rotor.park = { azimuth, elevation }; }
  if (args.rotorOffset) [rotor.azimuthOffset, rotor.elevationOffset] = pair(args.rotorOffset, "--rotor-offset");
  return rotor;
}

// What the command line prints in v2: no links, because they would need a token.
function v2StartupLines(agent, address) {
  return [
    `Agente remoto (modo nuevo) escuchando en ${address.address}:${address.port}`,
    `${TX_UNAVAILABLE} Solo recepción.`,
    `Huella de la clave del agente (SHA-256): ${agent.spki}`
  ];
}

// Reads a line from the console without echoing it. Refuses when there is no console to ask.
function askHidden(question, { input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY || typeof input.setRawMode !== "function") return Promise.reject(new Error("Hace falta una consola para escribir la contraseña."));
  return new Promise((resolve, reject) => {
    let value = "";
    output.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");
    const done = (error, result) => {
      input.setRawMode(false);
      input.pause();
      input.off("data", onData);
      output.write("\n");
      if (error) reject(error); else resolve(result);
    };
    function onData(chunk) {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") { done(null, value); return; }
        if (char === "\u0003") { done(new Error("Cancelado.")); return; }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    }
    input.on("data", onData);
  });
}

// --restore-access FILE and --leave-access FILE run with the agent stopped, change the files and exit.
async function runAccessCommand(args) {
  const dir = args.configDir || defaultConfigDir();
  const password = await askHidden("Contraseña de la copia: ");
  if (args.restoreAccess) {
    accessBackup.restore({ dir, file: args.restoreAccess, password });
    console.log("Copia restaurada. La TX está apagada y todos los clientes quedan suspendidos hasta que los confirmes.");
  } else {
    accessBackup.leaveV2({ dir, file: args.leaveAccess, password });
    console.log("Modo anterior restaurado con una clave del propietario nueva. La TX está apagada y los invitados no vuelven.");
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.restoreAccess && args.leaveAccess) throw new Error("Usa solo una de --restore-access y --leave-access.");
  if (args.restoreAccess || args.leaveAccess) { await runAccessCommand(args); return; }
  if (args.newIdentity) {
    accessBackup.renewIdentity({ dir: args.configDir || defaultConfigDir() });
    console.log("Clave de la estación renovada. Olvida la estación en cada cliente y dalo de alta otra vez con una invitación nueva.");
    return;
  }
  const relay = {};
  if (args.relayUrl) relay.url = args.relayUrl;
  if (args.relayStation) relay.station = args.relayStation;
  if (args.relaySecret) relay.secret = args.relaySecret;
  const agent = createRemoteAgent({
    host: args.listenExplicit ? args.listen : undefined, port: args.port, rigctldHost: args.rigctldHost, rigctldPort: args.rigctldPort,
    txEnabled: args.allowTx,
    rotor: rotorFromArgs(args),
    configDir: args.configDir, tls: args.tls, relay: Object.keys(relay).length ? relay : undefined,
    radioScope: args.smartsdrHost ? "smartsdr" : undefined,
    smartsdr: args.smartsdrHost ? { host: args.smartsdrHost, port: args.smartsdrPort, allowTx: args.smartsdrAllowTx === true } : undefined,
    audio: { input: args.audioInput || "", output: args.audioOutput || "" },
    log: message => console.log(`[remote] ${message}`)
  });
  const address = await agent.start();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await agent.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (agent.spki) {
    for (const line of v2StartupLines(agent, address)) console.log(line);
    return;
  }
  const hosts = args.listen === "0.0.0.0" || args.listen === "::" ? lanAddresses()
    : args.listen === "127.0.0.1" ? ["127.0.0.1"] : [args.listen];
  console.log(`Remote shack escuchando en ${args.listen}:${address.port}`);
  console.log(agent.snapshot("").txEnabled ? "AVISO: TX ACTIVADA en esta estación." : "TX desactivada: solo recepción.");
  if (args.tls === false) console.warn("AVISO: --no-tls usa HTTP sin cifrar; el token y el control viajan en claro.");
  const fragment = `#token=${agent.token}${agent.tls ? `&fp=${agent.fingerprint}` : ""}`;
  for (const ip of hosts) {
    console.log(`Consola: ${agent.tls ? "https" : "http"}://${ip}:${address.port}/${fragment}`);
    console.log(`Android: radicodex-remote://pair?host=${ip}&port=${address.port}${fragment}`);
  }
  if (agent.tls) console.log(`Huella TLS (SHA-256): ${agent.fingerprint}`);
  const links = agent.relayLinks();
  if (links) {
    console.log(`Rele: ${links.url} (estacion ${links.station}, secreto guardado en ${path.join(args.configDir || defaultConfigDir(), "remote-agent.json")})`);
    console.log(`Consola por relé: ${links.console}`);
    console.log(`Android por relé: ${links.android}`);
  }
  if (args.listen === "127.0.0.1") console.log("Solo acceso local. Usa --listen 0.0.0.0 para LAN/Tailscale.");
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}

module.exports = {
  createRemoteAgent, loadAccess, readAccessMode, v2StartupLines, V2_ROUTES, STATIC_FILES,
  parseArgs, askHidden, validateCommand, parseRawMeter, parsePower, parseRadioInfo, MODES
};
