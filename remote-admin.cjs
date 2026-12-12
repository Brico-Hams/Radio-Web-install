"use strict";
// Local administration of the multi-operator station (phase 1, task 6). Runs in the agent's own process, because
// invitations live only in memory, and listens only on 127.0.0.1. It manages operators, permissions, invitations,
// enrolments, clients, backups and the activation of v2, and (phase 2a) the radios of the central: withdraw control,
// unlock after RX is confirmed, the physical-disconnect mark and the resources. It has no route that keys a radio or
// moves a device: nothing here opens TX.
const crypto = require("node:crypto");
const qrCode = require("./remote-qr-vendor.cjs");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");
const { createAccessStore } = require("./remote-access.cjs");
const accessBackup = require("./remote-access-backup.cjs");

const ADMIN_FILE = "remote-admin.json";
const SETUP_CODE_FILE = "admin-setup-code.txt";
const KDF = Object.freeze({ N: 2 ** 17, r: 8, p: 1 });
const MAX_MEM = 256 * 1024 * 1024;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const SESSION_MS = 10 * 60_000;
const MAX_SESSIONS = 4;
const MAX_BODY = 16 * 1024;
const RIGCTLD_PORTS = Object.freeze([4532, 4533]);
const COOKIE = "radicodex_admin";
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
const STATIC = Object.freeze({
  "/": ["remote-admin.html", "text/html; charset=utf-8"],
  "/remote-admin-ui.js": ["remote-admin-ui.js", "text/javascript; charset=utf-8"],
  "/ui-translations.js": ["ui-translations.js", "text/javascript; charset=utf-8"],
  "/ui-i18n.js": ["ui-i18n.js", "text/javascript; charset=utf-8"],
  "/remote.css": ["remote.css", "text/css; charset=utf-8"]
});

const MESSAGES = Object.freeze({
  PIN_INVALID: "The PIN needs 8 to 64 characters",
  PIN_EXISTS: "An admin PIN already exists",
  SETUP_CODE: "The one-time code shown on the PC console is missing or wrong",
  PIN_MISSING: "No admin PIN has been created",
  PIN_WRONG: "Wrong PIN",
  PIN_LOCKED: "Too many wrong PINs: wait 15 minutes",
  ADMIN_DAMAGED: "The admin file is damaged and was left untouched",
  PORT_INVALID: "The admin port is not valid",
  RECEIVE_ONLY: "This version only gives permission to listen and control, never to transmit",
  RADIO_INVALID: "The radio request is not valid",
  STOP_INVALID: "The stop request is not valid",
  STOP_UNAVAILABLE: "This version cannot stop the station from the page; close it from its window"
});
const adminError = (code, status = 400) => Object.assign(new Error(MESSAGES[code] || code), { code, status });
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// ---- PIN (remote-admin.json): only a scrypt hash, plus the failure counter so a restart does not reset it ----

function readAdmin(dir) {
  let bytes;
  try { bytes = fs.readFileSync(path.join(dir, ADMIN_FILE)); } catch (error) { if (error?.code === "ENOENT") return null; throw error; }
  try {
    const data = JSON.parse(bytes.toString("utf8"));
    if (!isObject(data) || data.version !== 1 || !isObject(data.pin) || typeof data.pin.salt !== "string" || typeof data.pin.hash !== "string") throw new Error();
    if (!Number.isSafeInteger(data.failures) || !Number.isFinite(data.lockedUntil)) throw new Error();
    return data;
  } catch {
    throw adminError("ADMIN_DAMAGED", 500);
  }
}

function writeAdmin(dir, data, publish = fs.renameSync) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeAtomic(path.join(dir, ADMIN_FILE), Buffer.from(`${JSON.stringify(data, null, 2)}\n`), publish);
}

function checkPinText(pin) {
  if (typeof pin !== "string" || [...pin].length < 8 || [...pin].length > 64) throw adminError("PIN_INVALID");
}

// scrypt runs in the thread pool: in the agent's process a synchronous hash would hold the event loop, and with it
// the watchdog, for a few hundred milliseconds on a slow PC.
const hashPin = (pin, salt) => new Promise((resolve, reject) =>
  crypto.scrypt(pin.normalize("NFC"), salt, 32, { ...KDF, maxmem: MAX_MEM }, (error, key) => (error ? reject(error) : resolve(key))));

// One PIN operation at a time per folder, so two logins at once cannot both read the same failure count.
const queues = new Map();
function serial(dir, run) {
  const key = path.resolve(dir);
  const next = (queues.get(key) ?? Promise.resolve()).then(run, run);
  const tail = next.catch(() => {});
  queues.set(key, tail);
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return next;
}

async function pinRecord(pin) {
  const salt = crypto.randomBytes(16);
  return { salt: salt.toString("base64"), hash: (await hashPin(pin, salt)).toString("base64"), ...KDF };
}

// The first PIN only: a hard link refuses to replace one that exists.
function setPin(dir, pin) {
  return serial(dir, async () => {
    checkPinText(pin);
    if (readAdmin(dir)) throw adminError("PIN_EXISTS", 409);
    const record = await pinRecord(pin);
    try {
      writeAdmin(dir, { version: 1, pin: record, failures: 0, lockedUntil: 0 }, publishExclusive());
    } catch (error) {
      if (error?.code === "EEXIST") throw adminError("PIN_EXISTS", 409);
      throw error;
    }
  });
}

// Returns { ok, lockedUntil }. Five wrong PINs lock it for 15 minutes, and the lock is on disk.
async function checkPinNow(dir, pin, now) {
  const data = readAdmin(dir);
  if (!data) throw adminError("PIN_MISSING", 409);
  if (now() < data.lockedUntil) return { ok: false, lockedUntil: data.lockedUntil };
  const salt = Buffer.from(data.pin.salt, "base64");
  const expected = Buffer.from(data.pin.hash, "base64");
  const supplied = typeof pin === "string" && pin.length <= 256 ? await hashPin(pin, salt) : crypto.randomBytes(32);
  const ok = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected) && typeof pin === "string";
  const failures = ok ? 0 : data.failures + 1;
  const lockedUntil = failures >= MAX_FAILURES ? now() + LOCK_MS : 0;
  if (ok || failures !== data.failures) writeAdmin(dir, { ...data, failures: failures >= MAX_FAILURES ? 0 : failures, lockedUntil });
  return { ok, lockedUntil };
}

const checkPin = (dir, pin, now = Date.now) => serial(dir, () => checkPinNow(dir, pin, now));

const verifyPin = async (dir, pin, now) => (await checkPin(dir, pin, now)).ok;

function changePin(dir, current, pin, now = Date.now) {
  return serial(dir, async () => {
    checkPinText(pin);
    const result = await checkPinNow(dir, current, now);
    if (!result.ok) throw adminError(result.lockedUntil ? "PIN_LOCKED" : "PIN_WRONG", result.lockedUntil ? 429 : 401);
    const record = await pinRecord(pin);
    writeAdmin(dir, { ...readAdmin(dir), pin: record, failures: 0, lockedUntil: 0 });
  });
}

// ---- server ----

function lanInterfaces(networkInterfaces = os.networkInterfaces) {
  return Object.entries(networkInterfaces())
    .filter(([, list]) => (list || []).some(item => item.family === "IPv4" && !item.internal))
    .map(([name]) => name);
}

function pairLink({ address, spki, agentId, invite }) {
  const host = address.address;
  return `radicodex-remote://pair?v=2&host=${host}&port=${address.port}#spki=${spki}&agent=${agentId}&invite=${invite.id}&code=${invite.code}`;
}

function createAdminServer({ configDir, controller, port, now = Date.now, networkInterfaces, randomBytes = crypto.randomBytes, setupCode: fixedCode, onSetupCode, onStopStation }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || RIGCTLD_PORTS.includes(port)) throw adminError("PORT_INVALID");
  const sessions = new Map();
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);

  // The first PIN needs a one-time code that only the PC console shows: another process or user of this PC cannot
  // create it by calling the local page. Five wrong codes burn it and a new one is shown.
  // Installed apps hide the console, so the code is also written to a private file next to the configuration. It is
  // deleted when the PIN exists, when the code is burnt (a new file replaces it) and when the server closes.
  const setupFile = path.join(configDir, SETUP_CODE_FILE);
  const removeSetupFile = () => { try { fs.rmSync(setupFile, { force: true }); } catch { /* best effort */ } };
  let setupCode = null;
  let setupFailures = 0;
  const newSetupCode = () => {
    setupFailures = 0;
    setupCode = fixedCode ?? randomBytes(6).toString("hex");
    try {
      writeAtomic(setupFile, `${setupCode}\nCódigo de un solo uso para crear el PIN de administración de RadiCodex. Se borra al crear el PIN.\n`, fs.renameSync);
    } catch { /* the console still shows it */ }
    if (typeof onSetupCode === "function") onSetupCode(setupCode);
  };
  const setupCodeOk = supplied => {
    const code = typeof supplied === "string" ? supplied.trim() : supplied;
    const ok = setupCode !== null && typeof code === "string" && code.length === setupCode.length &&
      crypto.timingSafeEqual(Buffer.from(code), Buffer.from(setupCode));
    if (!ok && (setupFailures += 1) >= MAX_FAILURES) newSetupCode();
    return ok;
  };

  const send = (response, status, body, headers = {}) => {
    const text = JSON.stringify(body);
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text), ...headers });
    response.end(text);
  };
  const fail = (response, error) => {
    const status = Number.isInteger(error?.status) ? error.status : error?.code ? 400 : 500;
    // Only fixed texts: an internal error never shows its message.
    send(response, status, { error: status === 500 && !MESSAGES[error?.code] ? "Error interno." : error.message, code: error?.code });
  };

  function readBody(request) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      request.on("data", chunk => {
        size += chunk.length;
        if (size > MAX_BODY) { reject(Object.assign(new Error("Too large"), { status: 413 })); request.destroy(); return; }
        chunks.push(chunk);
      });
      request.on("end", () => {
        if (!chunks.length) { resolve({}); return; }
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!isObject(value)) throw new Error();
          resolve(value);
        } catch { reject(Object.assign(new Error("Invalid body"), { status: 400 })); }
      });
      request.on("error", reject);
    });
  }

  function cookieOf(request) {
    const header = request.headers.cookie;
    if (typeof header !== "string") return null;
    for (const part of header.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === COOKIE) return rest.join("=");
    }
    return null;
  }

  function sessionOf(request) {
    const token = cookieOf(request);
    const session = token ? sessions.get(token) : null;
    if (!session) return null;
    if (!(now() < session.expiresAt)) { sessions.delete(token); return null; }
    return session;
  }

  function openSession(response) {
    for (const [token, session] of sessions) if (!(now() < session.expiresAt)) sessions.delete(token);
    while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = randomBytes(32).toString("base64url");
    const csrf = randomBytes(32).toString("base64url");
    sessions.set(token, { csrf, expiresAt: now() + SESSION_MS });
    response.setHeader("Set-Cookie", `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
    return { csrf, expiresInS: SESSION_MS / 1000 };
  }

  const sameText = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

  // The running agent's store when there is one: one store instance per folder.
  function store() {
    const access = controller.access?.();
    return access ? access.store : createAccessStore({ dir: configDir });
  }

  function accessView() {
    const data = store().data();
    return {
      agentName: data.agentName,
      stations: data.stations,
      operators: data.operators.map(operator => (operator.deleted ? { id: operator.id, status: operator.status, deleted: true } :
        { id: operator.id, status: operator.status, callsign: operator.callsign, name: operator.name, permissions: operator.permissions })),
      // Public keys stay out of the page.
      clients: data.clients.map(({ id, operatorId, label, status }) => ({ id, operatorId, label: label ?? "", status }))
    };
  }

  function v2Mode() {
    try { return JSON.parse(fs.readFileSync(path.join(configDir, "remote-agent.json"), "utf8")).accessMode === "v2"; } catch { return false; }
  }

  // The central lives in this process; without it (agent stopped or old mode) there are no radios to manage.
  function centralOf(response) {
    const central = controller.access?.()?.central;
    if (!central?.admin) { send(response, 409, { error: "Start the agent first", code: "AGENT_STOPPED" }); return null; }
    return central;
  }

  function radioIdOf(body, keys) {
    if (!isObject(body) || Object.keys(body).length !== keys.length || !keys.every(key => Object.hasOwn(body, key)) || typeof body.radioId !== "string") throw adminError("RADIO_INVALID");
    return body.radioId;
  }

  const routes = {
    "GET /api/admin/state": async (request, response, session) => {
      const pinSet = readAdmin(configDir) !== null;
      send(response, 200, {
        pinSet, loggedIn: Boolean(session), v2: v2Mode(), agentRunning: Boolean(controller.status?.().running), canStopStation: typeof onStopStation === "function",
        // The path of the code file is not secret; the code itself is never sent.
        ...(pinSet ? {} : { setupFile }),
        // A reloaded page gets its session's CSRF key back. Host, Origin and the loopback check keep it on this PC, and
        // another site cannot read this answer.
        ...(session ? { csrf: session.csrf } : {})
      });
    },
    "POST /api/admin/pin/setup": async (request, response, session, body) => {
      if (readAdmin(configDir) !== null) throw adminError("PIN_EXISTS", 409);
      if (!setupCodeOk(body.code)) throw adminError("SETUP_CODE", 403);
      await setPin(configDir, body.pin);
      setupCode = null;
      removeSetupFile();
      send(response, 200, openSession(response));
    },
    "POST /api/admin/login": async (request, response, session, body) => {
      const result = await checkPin(configDir, body.pin, now);
      if (!result.ok) { fail(response, adminError(result.lockedUntil ? "PIN_LOCKED" : "PIN_WRONG", result.lockedUntil ? 429 : 401)); return; }
      send(response, 200, openSession(response));
    },
    "POST /api/admin/logout": { auth: true, run: async (request, response) => {
      sessions.delete(cookieOf(request));
      send(response, 200, { ok: true }, { "Set-Cookie": `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    } },
    "POST /api/admin/pin/change": { auth: true, run: async (request, response, session, body) => {
      await changePin(configDir, body.current, body.pin, now);
      sessions.clear();
      send(response, 200, { ok: true });
    } },
    "GET /api/admin/access": { auth: true, run: async (request, response) => send(response, 200, accessView()) },
    "POST /api/admin/operators": { auth: true, run: async (request, response, session, body) => {
      send(response, 200, { id: store().addOperator({ callsign: body.callsign, name: body.name }).id });
    } },
    "POST /api/admin/operators/revoke": { auth: true, run: async (request, response, session, body) => {
      store().revokeOperator(body.operatorId);
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/permissions": { auth: true, run: async (request, response, session, body) => {
      // Phase 1 is receive only: a permission to transmit is refused here, so none waits in the store for phase 2a.
      const permission = body.permission;
      if (!isObject(permission) || ["transmit", "reserve", "maxPowerW"].some(name => Object.hasOwn(permission, name))) {
        throw adminError("RECEIVE_ONLY");
      }
      store().setPermission(body.operatorId, body.stationId, permission);
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/clients/revoke": { auth: true, run: async (request, response, session, body) => {
      store().revokeClient(body.clientId);
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/clients/confirm": { auth: true, run: async (request, response, session, body) => {
      store().confirmClient(body.clientId);
      send(response, 200, { ok: true });
    } },
    // The secret link appears only in this answer, never in a list, a log or a later answer.
    "POST /api/admin/invites": { auth: true, run: async (request, response, session, body) => {
      const access = controller.access?.();
      if (!access) { send(response, 409, { error: "Start the agent to create an invitation", code: "AGENT_STOPPED" }); return; }
      const invite = access.auth.createInvite({ operatorId: body.operatorId });
      const link = pairLink({ ...access, invite });
      const qr = qrCode(0, "M");
      qr.addData(link);
      qr.make();
      send(response, 200, { inviteId: invite.id, expiresAt: invite.expiresAt, link, qr: qr.createDataURL(4, 16) });
    } },
    "GET /api/admin/enrollments": { auth: true, run: async (request, response) => {
      const access = controller.access?.();
      send(response, 200, { pending: access ? access.auth.pending() : [] });
    } },
    "POST /api/admin/enrollments/confirm": { auth: true, run: async (request, response, session, body) => {
      const access = controller.access?.();
      if (!access) { send(response, 409, { error: "Start the agent first", code: "AGENT_STOPPED" }); return; }
      send(response, 200, access.auth.confirmEnroll(body.inviteId, body.number));
    } },
    "POST /api/admin/enrollments/reject": { auth: true, run: async (request, response, session, body) => {
      const access = controller.access?.();
      if (!access) { send(response, 409, { error: "Start the agent first", code: "AGENT_STOPPED" }); return; }
      access.auth.rejectEnroll(body.inviteId);
      send(response, 200, { ok: true });
    } },
    // Radios of the central (phase 2a). Withdrawing control releases the PTT first; nothing here opens TX.
    "GET /api/admin/radio-config": { auth: true, run: async (request, response) => {
      if (!v2Mode() || !controller.adminRadioConfig) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      send(response, 200, controller.adminRadioConfig());
    } },
    "GET /api/admin/radio-ports": { auth: true, run: async (request, response) => {
      if (!v2Mode() || !controller.ports) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      send(response, 200, { ports: await controller.ports() });
    } },
    "POST /api/admin/radio-config": { auth: true, run: async (request, response, session, body) => {
      if (!v2Mode() || !controller.configureAdminRadio) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      const { stationId, radioId, endpoint, baud, audioInput } = body;
      if (Object.keys(body).some(key => !["stationId", "radioId", "profile", "transport", "endpoint", "baud", "audioInput", "rtlIqPort", "sdrangelSpectrumPort", "sdrangelRfOffsetHz", "sdrppServer"].includes(key))
          || typeof stationId !== "string" || typeof radioId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(radioId)
          || typeof endpoint !== "string" || (baud !== undefined && !Number.isInteger(baud))
          || (audioInput !== undefined && typeof audioInput !== "string")) throw adminError("RADIO_INVALID");
      const access = store();
      const stations = access.data().stations;
      const station = stations.find(value => value.id === stationId);
      if (!station) throw adminError("STATION_NOT_FOUND", 404);
      if (stations.some(value => value.id !== stationId && value.radios.includes(radioId))) throw adminError("RADIO_EXISTS", 409);
      try {
        controller.configureAdminRadio(body, () => {
          if (!station.radios.includes(radioId)) access.addRadio(stationId, radioId);
        });
      } catch (error) {
        if (error.status === 400 || error.status === 409) error.code = "RADIO_CONNECTION_INVALID";
        throw error;
      }
      send(response, 200, { ok: true, restartRequired: true });
    } },
    "GET /api/admin/radios": { auth: true, run: async (request, response) => {
      const central = centralOf(response);
      if (central) send(response, 200, { radios: central.admin.radios() });
    } },
    "POST /api/admin/radios/add": { auth: true, run: async (request, response, session, body) => {
      if (Object.keys(body).length !== 2 || typeof body.stationId !== "string" || typeof body.radioId !== "string") throw adminError("RADIO_INVALID");
      try {
        store().addRadio(body.stationId, body.radioId);
      } catch (error) {
        if (error?.code === "RADIO_EXISTS") error.status = 409;
        else if (error?.code === "STATION_NOT_FOUND") error.status = 404;
        throw error;
      }
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/radios/withdraw": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = radioIdOf(body, ["radioId"]);
      send(response, 200, { withdrawn: await central.admin.withdraw(radioId) });
    } },
    // Only after the radio confirms reception; otherwise it stays locked.
    "POST /api/admin/radios/unlock": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      if (!(await central.admin.unlock(radioIdOf(body, ["radioId"])))) { send(response, 409, { error: "No se ha confirmado la recepción", code: "RX_NOT_CONFIRMED" }); return; }
      send(response, 200, { ok: true });
    } },
    // Memory only: it is forgotten when the station restarts.
    "POST /api/admin/radios/disconnected": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = radioIdOf(body, ["radioId", "disconnected"]);
      if (typeof body.disconnected !== "boolean") throw adminError("RADIO_INVALID");
      send(response, 200, { ok: central.admin.setDisconnected(radioId, body.disconnected) });
    } },
    "POST /api/admin/radios/resources": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = radioIdOf(body, ["radioId", "resources", "isolated"]);
      const result = central.admin.setResources(radioId, { resources: body.resources, isolated: body.isolated });
      if (!result.ok) { send(response, 409, { error: "No se pueden cambiar los recursos mientras el grupo transmite", code: result.reason }); return; }
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/backup": { auth: true, run: async (request, response, session, body) => {
      const { kind, buffer } = await accessBackup.createBackupAsync({ dir: configDir, password: body.password });
      const file = accessBackup.saveBackup(configDir, kind, buffer);
      send(response, 200, { file: path.basename(file) });
    } },
    // Runs the same clean shutdown as Ctrl+C, but only after the answer has been sent.
    "POST /api/admin/station/stop": { auth: true, run: async (request, response, session, body) => {
      if (Object.keys(body).length !== 1 || body.confirm !== true) throw adminError("STOP_INVALID");
      if (typeof onStopStation !== "function") throw adminError("STOP_UNAVAILABLE", 409);
      response.once("finish", () => {
        try { Promise.resolve(onStopStation()).catch(() => {}); } catch { /* never thrown */ }
      });
      send(response, 202, { stopping: true });
    } },
    "GET /api/admin/interfaces": { auth: true, run: async (request, response) => send(response, 200, { interfaces: lanInterfaces(networkInterfaces) }) },
    // The agent is stopped first and not started again: the administrator does that on the page.
    "POST /api/admin/activate": { auth: true, run: async (request, response, session, body) => {
      if (v2Mode()) { send(response, 409, { error: "The multi-operator mode is already active", code: "V2_FILES_EXIST" }); return; }
      const radioId = controller.status?.().config?.radio;
      const activation = {
        dir: configDir, password: body.password, callsign: body.callsign, lanInterface: body.lanInterface, radioId: typeof radioId === "string" ? radioId : "main",
        agentName: body.agentName, stationName: body.stationName, timeZone: body.timeZone
      };
      // A request that cannot succeed leaves the station running.
      accessBackup.checkActivation(activation);
      await controller.stop();
      const { backupFile } = accessBackup.activate({
        dir: configDir, password: body.password, agentName: body.agentName, callsign: body.callsign,
        stationName: body.stationName, timeZone: body.timeZone, lanInterface: body.lanInterface, radioId: typeof radioId === "string" ? radioId : "main"
      });
      send(response, 200, { backupFile: path.basename(backupFile) });
    } }
  };

  async function handler(request, response) {
    response.setHeader("Content-Security-Policy", CSP);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Cache-Control", "no-store");
    // Only this PC, by its own name for this port: another site or a rebound DNS name cannot reach it.
    if (!["127.0.0.1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress) || !hosts.has(request.headers.host)) {
      send(response, 403, { error: "Forbidden" });
      return;
    }
    let url;
    try { url = new URL(request.url, `http://127.0.0.1:${port}`); } catch { send(response, 400, { error: "Bad request" }); return; }
    const key = `${request.method} ${url.pathname}`;
    if (request.method === "GET" && Object.hasOwn(STATIC, url.pathname)) {
      const [file, type] = STATIC[url.pathname];
      try {
        const body = fs.readFileSync(path.join(__dirname, file));
        response.writeHead(200, { "Content-Type": type, "Content-Length": body.length });
        response.end(body);
      } catch { send(response, 404, { error: "Not found" }); }
      return;
    }
    if (!Object.hasOwn(routes, key)) { send(response, 404, { error: "Not found" }); return; }
    if (request.method !== "GET" && !origins.has(request.headers.origin)) { send(response, 403, { error: "Forbidden" }); return; }
    const route = typeof routes[key] === "function" ? { auth: false, run: routes[key] } : routes[key];
    const session = sessionOf(request);
    if (route.auth) {
      if (!session) { send(response, 401, { error: "Log in first", code: "ADMIN_SESSION" }); return; }
      if (request.method !== "GET" && !sameText(request.headers["x-csrf-token"], session.csrf)) { send(response, 403, { error: "Forbidden", code: "CSRF" }); return; }
    }
    try {
      const body = request.method === "GET" ? {} : await readBody(request);
      await route.run(request, response, session, body);
    } catch (error) {
      fail(response, error);
    }
  }

  const server = http.createServer(handler);
  server.requestTimeout = 30_000;
  return {
    server,
    // Never tries another port: a busy or invalid one is an error.
    start: () => new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        let hasPin = true;
        try { hasPin = readAdmin(configDir) !== null; } catch { /* a damaged file blocks setup anyway */ }
        if (!hasPin && setupCode === null) newSetupCode();
        resolve(server.address());
      });
    }),
    close: () => new Promise(resolve => { sessions.clear(); removeSetupFile(); server.close(() => resolve()); server.closeAllConnections?.(); })
  };
}

module.exports = { createAdminServer, setPin, verifyPin, checkPin, changePin, lanInterfaces, pairLink, ADMIN_FILE, SESSION_MS, LOCK_MS };
