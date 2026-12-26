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
const { createAccessStore, normalizeRelayAddress } = require("./remote-access.cjs");
const accessBackup = require("./remote-access-backup.cjs");
const { toMarkdown: preflightMarkdown } = require("./remote-preflight.cjs");
const { PROFILE: SDR_PROFILE } = require("./remote-sdr-radio.cjs");
const { createFederation, MAX_SAML } = require("./remote-federation.cjs");

const ADMIN_FILE = "remote-admin.json";
const SETUP_CODE_FILE = "admin-setup-code.txt";
const KDF = Object.freeze({ N: 2 ** 17, r: 8, p: 1 });
const MAX_MEM = 256 * 1024 * 1024;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const SESSION_MS = 10 * 60_000;
const SESSION_MAX_MS = 60 * 60_000;
const MAX_SESSIONS = 4;
const MAX_BODY = 16 * 1024;
const ACCOUNT_LOGIN = /^[a-z0-9][a-z0-9_.-]{2,63}$/;
// What the owner types when linking: capitals, accents, spaces or an email address become a valid name; empty means "propietario".
const linkLogin = text => typeof text !== "string" ? "" : text.trim().split("@")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, "-") || "propietario";
const ACCOUNT_PASSWORD = value => typeof value === "string" && value.length <= 256 && [...value].length >= 15;
const auditActor = Symbol("auditActor");
const auditTarget = Symbol("auditTarget");
// Which operator, client, station or radio a change was about, and the permissions it left: identifiers and switches only,
// never names, addresses or secrets.
function auditedIds(body) {
  if (!isObject(body)) return null;
  const found = ["operatorId", "clientId", "inviteId", "stationId", "radioId"].filter(key => typeof body[key] === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body[key])).map(key => `${key}=${body[key]}`);
  for (const [key, value] of Object.entries({ enabled: body.enabled, cw: body.cw, ...(isObject(body.permission) ? body.permission : {}) })) {
    if (/^[A-Za-z]{1,24}$/.test(key) && (typeof value === "boolean" || Number.isFinite(value))) found.push(`${key}=${value}`);
  }
  return found.length ? found.join(" ").slice(0, 400) : null;
}
const auditReason = Symbol("auditReason");
// Why an external sign-in stopped, in words the owner can act on. Only someone at this PC who chose an account sees them.
const FEDERATED_REASONS = Object.freeze({
  expired: "La petición ha caducado o se abrió en otro navegador. Vuelve al panel y empieza de nuevo.",
  cancelled: "El proveedor no autorizó la entrada o se canceló. Vuelve al panel y empieza de nuevo.",
  unreachable: "No se pudo conectar con el proveedor. Comprueba la conexión a Internet de este PC.",
  refused: "El proveedor rechazó los datos de la estación. Revisa en Ajustes el ID y el secreto.",
  invalid: "La respuesta del proveedor no superó la comprobación de seguridad. Comprueba la hora de este PC y la configuración del proveedor.",
  owner: "La sesión del PIN terminó antes de vincular la cuenta. Entra otra vez con el PIN y repítelo.",
  linked: "Esa cuenta externa o ese administrador ya tienen un vínculo con este proveedor. Prueba a entrar con la cuenta.",
  unlinked: "Esta cuenta todavía no está vinculada. Entra con el PIN y vincúlala en Ajustes, apartado 2. Vincula la cuenta."
});
const federatedError = reason => Object.assign(new Error(`Federated sign-in: ${reason}`), { reason });
const RIGCTLD_PORTS = Object.freeze([4532, 4533]);
const COOKIE = "radicodex_admin";
const OIDC_COOKIE = "radicodex_oidc";
const OIDC_MS = 5 * 60_000;
const MS_CONSUMERS = "9188040d-6c67-4c5b-b112-36a304b66dad";
const OIDC_PROVIDERS = Object.freeze({
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    keys: "https://www.googleapis.com/oauth2/v3/certs",
    issuers: ["https://accounts.google.com", "accounts.google.com"]
  },
  microsoft: {
    authorize: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
    keys: "https://login.microsoftonline.com/consumers/discovery/v2.0/keys",
    issuers: [`https://login.microsoftonline.com/${MS_CONSUMERS}/v2.0`]
  }
});

async function oidcJson(fetchJson, url, options = {}) {
  let response;
  try { response = await fetchJson(url, { ...options, redirect: "error", signal: AbortSignal.timeout(8000) }); }
  catch { throw federatedError("unreachable"); }
  if (!response.ok || !response.body) throw federatedError(response.status < 500 ? "refused" : "unreachable");
  let length = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 128 * 1024) throw new Error("OIDC response too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function oidcSubject(fetchJson, settings, flow, code, now) {
  const provider = OIDC_PROVIDERS[flow.provider];
  const form = new URLSearchParams({
    client_id: settings.clientId, grant_type: "authorization_code", code,
    redirect_uri: flow.redirect, code_verifier: flow.verifier
  });
  if (settings.secret) form.set("client_secret", settings.secret);
  const { id_token: token } = await oidcJson(fetchJson, provider.token, { method: "POST", body: form });
  if (typeof token !== "string" || token.length > 16384 ||
      !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error("OIDC token");
  const [header, payload, signature] = token.split(".");
  const parse = part => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  const { alg, kid, crit } = parse(header);
  const claims = parse(payload);
  const time = Math.floor(now() / 1000);
  if (alg !== "RS256" || crit !== undefined || typeof kid !== "string" || !provider.issuers.includes(claims.iss) ||
      claims.aud !== settings.clientId || (claims.azp !== undefined && claims.azp !== settings.clientId) ||
      claims.nonce !== flow.nonce || !Number.isSafeInteger(claims.exp) || claims.exp <= time ||
      !Number.isSafeInteger(claims.iat) || claims.iat > time + 60 || claims.iat < time - 600 ||
      (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > time)) ||
      (flow.provider === "microsoft" && claims.tid !== MS_CONSUMERS) ||
      typeof claims.sub !== "string" || !/^[\x21-\x7e]{1,255}$/.test(claims.sub)) throw new Error("OIDC claims");
  // Shown to the owner only. The identity is always `sub`: an address can change hands.
  const label = typeof claims.email === "string" && /^[^\s@<>]{1,64}@[^\s@<>]{1,189}$/.test(claims.email) ? claims.email : null;
  const { keys } = await oidcJson(fetchJson, provider.keys);
  const jwk = keys.find(key => key.kid === kid && key.kty === "RSA" && (!key.use || key.use === "sig") &&
    (!key.alg || key.alg === "RS256") && (!key.issuer || key.issuer === claims.iss ||
      (flow.provider === "microsoft" && key.issuer.replace("{tenantid}", MS_CONSUMERS) === claims.iss)));
  if (!jwk || !crypto.verify("RSA-SHA256", Buffer.from(`${header}.${payload}`),
    crypto.createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(signature, "base64url"))) throw new Error("OIDC signature");
  return { subject: claims.sub, label };
}
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
const STATIC = Object.freeze({
  "/": ["remote-admin.html", "text/html; charset=utf-8"],
  "/remote-admin-ui.js": ["remote-admin-ui.js", "text/javascript; charset=utf-8"],
  "/ui-translations.js": ["ui-translations.js", "text/javascript; charset=utf-8"],
  "/ui-i18n.js": ["ui-i18n.js", "text/javascript; charset=utf-8"],
  "/remote.css": ["remote.css", "text/css; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/help-docs.css": ["help-docs.css", "text/css; charset=utf-8"],
  "/appearance.js": ["appearance.js", "text/javascript; charset=utf-8"],
  "/bricohams-logo.png": ["bricohams-logo.png", "image/png"]
});

const MESSAGES = Object.freeze({
  PREFLIGHT_TX_NOT_ENABLED: "Switch TX on for this radio first",
  PREFLIGHT_BUSY: "The radio is in use, transmitting or not in confirmed RX",
  PREFLIGHT_RUNNING: "A preflight is already running on this radio",
  PREFLIGHT_RUN_INVALID: "Check the frequency, limits, modes, callsign and both declarations",
  PREFLIGHT_RADIO_UNKNOWN: "Unknown radio",
  PREFLIGHT_NOT_VALIDATABLE: "Only a complete report without failures can be validated",
  PIN_INVALID: "The PIN needs 8 to 64 characters",
  PIN_EXISTS: "An admin PIN already exists",
  SETUP_CODE: "The one-time code shown on the PC console is missing or wrong",
  LINK_LOGIN_INVALID: "The administrator name needs 3 to 64 lowercase letters, digits, dots, hyphens or underscores",
  LINK_LOGIN_REVOKED: "That administrator was revoked: restore it or choose another name",
  IDENTITY_MISSING: "That administrator has no account linked with this provider",
  PIN_MISSING: "No admin PIN has been created",
  PIN_WRONG: "Wrong PIN",
  PIN_LOCKED: "Too many wrong PINs: wait 15 minutes",
  ADMIN_DAMAGED: "The admin file is damaged and was left untouched",
  PORT_INVALID: "The admin port is not valid",
  RESERVE_REFUSED: "Esta versión no permite conceder reservas de grupo",
  PERMISSION_INVALID: "El permiso no es válido",
  TX_POWER_REQUIRED: "Un permiso para transmitir necesita una potencia máxima (W) entre 0 y 10000",
  TX_INVALID: "La petición de transmisión no es válida",
  TX_POWER_INVALID: "Indica la potencia máxima de salida de la radio en vatios (mayor que 0 y hasta 10000)",
  TX_POWER_BELOW_MAX: "La potencia indicada es menor que la máxima conocida de este modelo: indica la potencia máxima de la radio, no un límite (los límites se fijan por operador)",
  TX_CONFIRMATIONS_MISSING: "Para activar la TX hay que marcar las confirmaciones de límite de tiempo de TX y de accesos remotos",
  TX_INTERLOCK_REQUIRED: "Esta radio comparte antena o amplificador: hay que confirmar el bloqueo físico",
  RADIO_NOT_FOUND: "La radio no existe en esta estación",
  RADIO_INVALID: "The radio request is not valid",
  TX_RECEIVER: "This radio is a receiver: it cannot transmit",
  SDRANGEL_AUDIO: "SDRangel needs a sound output that belongs to no radio",
  FOXSDR_SDRANGEL: "Disable SDRangel first: both use the same receiver",
  SDRANGEL_INVALID: "Choose a radio of this station",
  SDRANGEL_RADIO: "That radio is not on this station",
  SDRANGEL_FOXSDR: "Disable FoxSDR first: both use the same receiver",
  SDRANGEL_UNSUPPORTED: "The agent can install SDRangel only on Windows",
  SDRANGEL_BUSY: "SDRangel is still being prepared",
  FOXSDR_INVALID: "Choose a radio and accept FoxSDR's licence",
  FOXSDR_RADIO: "That radio is not on this station",
  FOXSDR_UNSUPPORTED: "The agent can install FoxSDR only on Windows",
  FOXSDR_BUSY: "FoxSDR is still being prepared",
  RELAY_INVALID: "The relay request is not valid",
  RELAY_ADDRESS_INVALID: "The relay address must be a host name or IPv4 address, with an optional port from 1 to 65535",
  RELAY_SECRET_INVALID: "The relay secret must have 16 to 128 characters (letters, digits and . _ ~ + / = -)",
  SECRETS_UNAVAILABLE: "The station's secrets cannot be protected",
  STOP_INVALID: "The stop request is not valid",
  STOP_UNAVAILABLE: "This version cannot stop the station from the page; close it from its window"
});
const adminError = (code, status = 400) => Object.assign(new Error(MESSAGES[code] || code), { code, status });
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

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

function pairLink({ address, spki, agentId, invite, relay }) {
  const host = address.address;
  return `radicodex-remote://pair?v=2&host=${host}&port=${address.port}#spki=${spki}&agent=${agentId}&invite=${invite.id}&code=${invite.code}${relay ? `&relay=${relay}` : ""}`;
}

function createAdminServer({ configDir, controller, port, now = Date.now, networkInterfaces, randomBytes = crypto.randomBytes, setupCode: fixedCode, onSetupCode, onStopStation,
  oidcEnv = process.env, oidcFetch = fetch }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || RIGCTLD_PORTS.includes(port)) throw adminError("PORT_INVALID");
  const sessions = new Map();
  let embedded;
  // Open console connections and the panel session each belongs to: they end with it.
  const upgraded = new Map();
  function dropClosedConsoles() {
    const open = new Set(sessions.values());
    for (const [connection, session] of upgraded) if (!open.has(session)) connection.destroy();
    if (!open.size) embedded?.client.stopIqBridge();
  }
  function webClient() {
    if (!embedded) {
      const { createRemoteClient } = require("./remote-client.cjs");
      const { createKeyStore } = require("./remote-client-keys.cjs");
      const dir = path.join(configDir, "remote-client");
      const client = createRemoteClient({ dir, keys: createKeyStore({ dir: path.join(dir, "keys") }), allowLocalhostOrigin: true });
      const router = require("./server.cjs").createServer(null, null, null, null, null, client, { embeddedClient: true });
      embedded = { client, router };
    }
    return embedded;
  }
  const oidcFlows = new Map();
  const federation = createFederation({ configDir, port, env: oidcEnv });
  const oidcRedirect = `http://localhost:${port}/api/admin/oidc/callback`;
  let auditQueue = Promise.resolve();
  let auditFailed = false;
  function audit(response, action, actor) {
    response.once("finish", () => {
      const time = new Date(now()).toISOString();
      const event = { time, action, actor: response[auditActor] ?? actor, status: response.statusCode,
        ...(response[auditTarget] ? { target: response[auditTarget] } : {}),
        ...(response[auditReason] ? { reason: response[auditReason] } : {}) };
      auditQueue = auditQueue.then(async () => {
        try {
          const directory = path.join(configDir, "audit");
          await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
          const file = path.join(directory, `admin-${time.slice(0, 10)}.jsonl`);
          await fs.promises.appendFile(file, JSON.stringify(event) + "\n",
            { mode: 0o600, flush: true });
          auditFailed = false;
        } catch {
          if (!auditFailed) process.emitWarning("RadiCodex: administrative audit log unavailable.", { code: "RADICODEX_AUDIT" });
          auditFailed = true;
        }
      });
    });
  }

  // The verified identity either gets linked to the account the owner chose, or signs in to the account it is linked to.
  function completeFederated(response, flow, { subject, label }) {
    if (flow.accountId) {
      const owner = sessions.get(flow.ownerToken);
      if (owner?.actor !== "local-pin" || now() >= owner.expiresAt) throw federatedError("owner");
      const linked = accounts(db => {
        db.exec("BEGIN IMMEDIATE");
        try {
          // A new administrator exists only once its external account is proven.
          if (flow.newAccount) db.prepare("INSERT INTO local_admin (id, login, salt, hash) VALUES (?, ?, ?, ?) ON CONFLICT(login) DO NOTHING")
            .run(flow.accountId, flow.newAccount.login, flow.newAccount.salt, flow.newAccount.hash);
          const { changes } = db.prepare(`INSERT INTO federated_admin (provider, subject, account_id, label, linked_at)
            SELECT ?, ?, id, ?, ? FROM local_admin WHERE id = ? AND enabled = 1 ON CONFLICT DO NOTHING`)
            .run(flow.provider, subject, label, now(), flow.accountId);
          db.exec(changes === 1 ? "COMMIT" : "ROLLBACK");
          return changes;
        } catch (error) { db.exec("ROLLBACK"); throw error; }
      });
      if (linked !== 1) throw federatedError("linked");
      response[auditActor] = owner.actor;
      response[auditTarget] = flow.accountId;
      return "linked";
    } else {
      const account = accounts(db => db.prepare(`SELECT a.id FROM local_admin a JOIN federated_admin f
        ON a.id = f.account_id WHERE f.provider = ? AND f.subject = ? AND a.enabled = 1`).get(flow.provider, subject));
      if (!account) throw federatedError("unlinked");
      if (label) accounts(db => db.prepare("UPDATE federated_admin SET label = ? WHERE provider = ? AND subject = ?").run(label, flow.provider, subject));
      openSession(response, account.id);
      return "signed-in";
    }
  }

  function endFederated(response, location, reason) {
    if (location) { response.writeHead(303, { Location: location }); response.end(); return; }
    if (!Object.hasOwn(FEDERATED_REASONS, reason)) reason = "invalid";
    response[auditReason] = reason;
    response.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">
<title>RadiCodex</title><link rel="stylesheet" href="/remote.css"><script src="/ui-translations.js" defer></script><script src="/ui-i18n.js" defer></script></head>
<body class="admin-page station-page"><main class="admin station"><section><h1>No se pudo completar el acceso federado.</h1><p>${FEDERATED_REASONS[reason]}</p>
<p><a href="/">Volver al panel</a></p><p><a href="/ayuda-cuentas-panel.html">Guía paso a paso, con todas las direcciones</a></p></section></main></body></html>`);
  }
  // Buttons for signing in are only useful for the providers that already have an account linked.
  function linkedProviders() {
    const ready = Object.keys(federation.settings());
    if (!ready.length) return ready;
    const linked = new Set(accounts(db => db.prepare(`SELECT DISTINCT f.provider FROM federated_admin f
      JOIN local_admin a ON a.id = f.account_id WHERE a.enabled = 1`).all()).map(row => row.provider));
    return ready.filter(provider => linked.has(provider));
  }

  function accounts(run) {
    const { DatabaseSync } = require("node:sqlite");
    const file = path.join(configDir, "remote-identities.sqlite");
    try { fs.closeSync(fs.openSync(file, "wx", 0o600)); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
    if (!fs.lstatSync(file).isFile()) throw new Error("Invalid identity database");
    const db = new DatabaseSync(file);
    try {
      db.exec(`PRAGMA trusted_schema = OFF;
        CREATE TABLE IF NOT EXISTS local_admin (
          id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE,
          salt TEXT NOT NULL, hash TEXT NOT NULL,
          failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
          enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1))
        ) STRICT;
        CREATE TABLE IF NOT EXISTS federated_admin (
          provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES local_admin(id),
          PRIMARY KEY (provider, subject), UNIQUE (provider, account_id)
        ) STRICT`);
      if (!db.prepare("SELECT 1 FROM pragma_table_info('federated_admin') WHERE name = 'label'").get()) {
        db.exec(`BEGIN IMMEDIATE;
          ALTER TABLE federated_admin ADD COLUMN label TEXT;
          ALTER TABLE federated_admin ADD COLUMN linked_at INTEGER;
          ALTER TABLE local_admin ADD COLUMN last_at INTEGER;
          COMMIT`);
      }
      return run(db);
    } finally { db.close(); }
  }
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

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
    const ok = sameText(code, setupCode);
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
    response[auditReason] = error?.code;
    // Only fixed texts: an internal error never shows its message.
    send(response, status, { error: status === 500 && !MESSAGES[error?.code] ? "Error interno." : error.message, code: error?.code });
  };

  function readBody(request, max = MAX_BODY, parse = text => {
    const value = JSON.parse(text);
    if (!isObject(value)) throw new Error();
    return value;
  }) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      request.on("data", chunk => {
        size += chunk.length;
        if (size > max) { reject(Object.assign(new Error("Too large"), { status: 413 })); request.destroy(); return; }
        chunks.push(chunk);
      });
      request.on("end", () => {
        if (!chunks.length && max === MAX_BODY) { resolve({}); return; }
        try { resolve(parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(Object.assign(new Error("Invalid body"), { status: 400 })); }
      });
      request.on("error", reject);
    });
  }

  function cookieOf(request, cookieName = COOKIE) {
    const header = request.headers.cookie;
    if (typeof header !== "string") return null;
    for (const part of header.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === cookieName) return rest.join("=");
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

  // Slides the idle expiry on a request the user triggered, never past the absolute maximum since login. The cookie is
  // reissued with the remaining time, and the page learns it from a header.
  // A preflight transmits only while the owner who started it stays logged in: when that session ends (logout, expiry,
  // PIN change) the run is stopped. radioId -> session token.
  const preflightOwners = new Map();
  let preflightWatch = null;
  function checkPreflightOwners() {
    const central = controller.access?.()?.central;
    for (const [radioId, token] of preflightOwners) {
      const running = central?.admin?.preflight?.state(radioId)?.running === true;
      const live = sessions.get(token);
      if (running && live && now() < live.expiresAt) continue;
      preflightOwners.delete(radioId);
      if (running) central.admin.preflight.stop(radioId);
    }
    if (!preflightOwners.size) { clearInterval(preflightWatch); preflightWatch = null; }
  }
  function watchPreflight(radioId, token) {
    preflightOwners.set(radioId, token);
    if (!preflightWatch) { preflightWatch = setInterval(checkPreflightOwners, 500); preflightWatch.unref?.(); }
  }

  function renewSession(request, response, session) {
    const expiresAt = Math.min(now() + SESSION_MS, session.startedAt + SESSION_MAX_MS);
    session.expiresAt = expiresAt;
    const left = Math.max(0, Math.floor((expiresAt - now()) / 1000));
    response.appendHeader("Set-Cookie", `${COOKIE}=${cookieOf(request)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${left}`);
    response.setHeader("X-Admin-Session-Expires", String(left));
  }

  function closeSessionsOf(actor) {
    for (const [token, session] of sessions) if (session.actor === actor) sessions.delete(token);
    dropClosedConsoles();
  }

  function openSession(response, actor = "local-pin") {
    for (const [token, session] of sessions) if (!(now() < session.expiresAt)) sessions.delete(token);
    while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = randomBytes(32).toString("base64url");
    const csrf = randomBytes(32).toString("base64url");
    sessions.set(token, { csrf, expiresAt: now() + SESSION_MS, startedAt: now(), actor });
    response[auditActor] = actor;
    if (actor !== "local-pin") accounts(db => db.prepare("UPDATE local_admin SET last_at = ? WHERE id = ?").run(now(), actor));
    response.appendHeader("Set-Cookie", `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
    return { csrf, expiresInS: SESSION_MS / 1000 };
  }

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

  function httpsPublication() {
    const access = controller.access?.();
    return access ? {
      running: true, url: `https://${access.address.address}:${access.address.port}/`, spki: access.spki
    } : { running: false, canStart: v2Mode() && typeof controller.start === "function" };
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
        oidcProviders: !pinSet ? [] : session ? Object.keys(federation.settings()) : linkedProviders(),
        oidcPanel: `http://localhost:${port}/`,
        ...(session ? { csrf: session.csrf, manageLocalAccounts: session.actor === "local-pin", auditFailed, publication: httpsPublication() } : {})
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
    "POST /api/admin/oidc/start": async (request, response, session, body) => {
      if (request.headers.host !== `localhost:${port}` || request.headers.origin !== `http://localhost:${port}`) {
        throw adminError("OIDC_LOCALHOST", 400);
      }
      const providers = federation.settings();
      if (!readAdmin(configDir) || typeof body.provider !== "string" || !Object.hasOwn(providers, body.provider)) {
        throw adminError("OIDC_DISABLED", 404);
      }
      const settings = providers[body.provider];
      const link = Object.hasOwn(body, "login");
      if (link && (session?.actor !== "local-pin" || !sameText(request.headers["x-csrf-token"], session.csrf))) {
        throw adminError("LOCAL_PIN_REQUIRED", 403);
      }
      let accountId = null;
      let newAccount = null;
      if (link) {
        const login = linkLogin(body.login);
        if (!ACCOUNT_LOGIN.test(login)) throw adminError("LINK_LOGIN_INVALID");
        const row = accounts(db => db.prepare("SELECT id, enabled FROM local_admin WHERE login = ?").get(login));
        if (row && !row.enabled) throw adminError("LINK_LOGIN_REVOKED", 409);
        accountId = row?.id ?? crypto.randomUUID();
        // Created when the link succeeds, with a password nobody knows: that administrator signs in with the external account.
        if (!row) newAccount = { login, ...(await pinRecord(randomBytes(32).toString("base64url"))) };
      }
      for (const [state, flow] of oidcFlows) if (!flow.consumed && now() >= flow.expires) oidcFlows.delete(state);
      if (oidcFlows.size >= 32) throw adminError("LOCAL_LOGIN_BUSY", 429);
      const state = randomBytes(32).toString("base64url");
      const binding = randomBytes(32).toString("base64url");
      const verifier = randomBytes(32).toString("base64url");
      const nonce = randomBytes(32).toString("base64url");
      const flow = { provider: body.provider, settings, binding, verifier, nonce, redirect: oidcRedirect, accountId, newAccount,
        ownerToken: link ? cookieOf(request) : null, expires: now() + OIDC_MS };
      const bind = page => response.setHeader("Set-Cookie", `${OIDC_COOKIE}=${binding}; HttpOnly; SameSite=Lax; Path=${page}; Max-Age=300`);
      if (body.provider === "saml") {
        const { client, url } = await federation.samlStart(settings, state);
        oidcFlows.set(state, { ...flow, client });
        bind("/api/admin/saml/finish");
        send(response, 200, { url });
        return;
      }
      oidcFlows.set(state, flow);
      const authorize = new URL(OIDC_PROVIDERS[body.provider].authorize);
      authorize.search = new URLSearchParams({ client_id: settings.clientId,
        redirect_uri: oidcRedirect, response_type: "code", scope: "openid email",
        state, nonce, prompt: "select_account", code_challenge_method: "S256",
        code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url") }).toString();
      bind("/api/admin/oidc/callback");
      send(response, 200, { url: authorize.href });
    },
    "GET /api/admin/oidc/callback": async (request, response) => {
      const query = new URL(request.url, oidcRedirect).searchParams;
      const state = query.get("state");
      const flow = oidcFlows.get(state);
      let result = null;
      let reason = "expired";
      if (request.headers.host === `localhost:${port}` && flow && !flow.consumed && sameText(cookieOf(request, OIDC_COOKIE), flow.binding)) {
        flow.consumed = true;
        response.appendHeader("Set-Cookie", `${OIDC_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/admin/oidc/callback; Max-Age=0`);
        try {
          const code = query.get("code");
          if (query.has("error")) throw federatedError("cancelled");
          if (now() >= flow.expires) throw federatedError("expired");
          if (query.getAll("state").length !== 1 || query.getAll("code").length !== 1 ||
              typeof code !== "string" || code.length > 4096) throw new Error("OIDC flow");
          const identity = await oidcSubject(oidcFetch, flow.settings, flow, code, now);
          if (now() >= flow.expires || oidcFlows.get(state) !== flow) throw federatedError("expired");
          result = completeFederated(response, flow, identity);
        } catch (error) { reason = error?.reason ?? "invalid"; /* The provider's own codes and texts are never shown. */ }
        finally { oidcFlows.delete(state); }
      }
      endFederated(response, result && `/?oidc=${result}`, reason);
    },
    // The provider's page posts its answer here from another site, so neither the Origin rule nor the browser's cookies
    // apply: the answer is only checked and kept under a one-use ticket. The next route, which does get the cookie,
    // proves it is the browser that asked.
    "POST /api/admin/saml/acs": async (request, response, session, form) => {
      const state = form.get("RelayState");
      const flow = oidcFlows.get(state);
      let next = null;
      let reason = "expired";
      if (request.headers.host === `localhost:${port}` && flow?.client && !flow.consumed && now() < flow.expires) {
        flow.consumed = true;
        try {
          const subject = await federation.samlSubject(flow.settings, flow.client, form.get("SAMLResponse"));
          if (now() >= flow.expires || oidcFlows.get(state) !== flow) throw federatedError("expired");
          const ticket = randomBytes(32).toString("base64url");
          oidcFlows.set(ticket, { ...flow, client: null, consumed: false, subject, expires: now() + 60_000 });
          next = `/api/admin/saml/finish?ticket=${ticket}`;
        } catch (error) { reason = error?.reason ?? "invalid"; /* The library's own reason is never shown. */ }
        finally { oidcFlows.delete(state); }
      }
      endFederated(response, next, reason);
    },
    "GET /api/admin/saml/finish": async (request, response) => {
      const ticket = new URL(request.url, oidcRedirect).searchParams.get("ticket");
      const flow = oidcFlows.get(ticket);
      let result = null;
      let reason = "expired";
      if (request.headers.host === `localhost:${port}` && flow?.subject && sameText(cookieOf(request, OIDC_COOKIE), flow.binding)) {
        oidcFlows.delete(ticket);
        response.appendHeader("Set-Cookie", `${OIDC_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/admin/saml/finish; Max-Age=0`);
        try { if (now() < flow.expires) result = completeFederated(response, flow, { subject: flow.subject, label: JSON.parse(flow.subject)[1] }); }
        catch (error) { reason = error?.reason ?? "invalid"; }
      }
      endFederated(response, result && `/?oidc=${result}`, reason);
    },
    "GET /api/admin/federation": { auth: true, run: async (request, response, session) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      send(response, 200, federation.view());
    } },
    "POST /api/admin/federation": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      // What a stored identity depends on: Microsoft gives each application its own subjects; Google's never change.
      const source = () => {
        // A Google entry whose secret cannot be opened now is still the same source.
        if (body.provider === "google") return federation.view().google.locked || federation.settings().google ? "google" : undefined;
        const settings = federation.settings()[body.provider];
        return settings && { microsoft: settings.clientId, saml: settings.idpIssuer }[body.provider];
      };
      const before = source();
      await federation.save(body);
      // Links to a source that is gone lead nowhere and would block linking again.
      if (before !== source()) {
        accounts(db => db.prepare("DELETE FROM federated_admin WHERE provider = ?").run(body.provider));
      }
      // A sign-in already under way was started with the old settings.
      for (const [state, flow] of oidcFlows) if (flow.provider === body.provider) oidcFlows.delete(state);
      send(response, 200, federation.view());
    } },
    "POST /api/admin/local/login": async (request, response, session, body) => {
      if (!readAdmin(configDir) || !ACCOUNT_LOGIN.test(typeof body.login === "string" ? body.login : "") ||
          !ACCOUNT_PASSWORD(body.password)) throw adminError("LOCAL_LOGIN_FAILED", 401);
      if (queues.has(path.resolve(configDir))) throw adminError("LOCAL_LOGIN_BUSY", 429);
      const signedIn = await serial(configDir, async () => {
        const row = accounts(db => db.prepare("SELECT * FROM local_admin WHERE login = ?").get(body.login));
        if (row && (!row.enabled || now() < row.locked_until)) return null;
        const hash = await hashPin(body.password, row ? Buffer.from(row.salt, "base64") : Buffer.alloc(16));
        if (!row) return null;
        const expected = Buffer.from(row.hash, "base64");
        const ok = expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
        const locked = !ok && row.failures + 1 >= MAX_FAILURES;
        accounts(db => db.prepare("UPDATE local_admin SET failures = ?, locked_until = ? WHERE id = ?")
          .run(ok || locked ? 0 : row.failures + 1, locked ? now() + LOCK_MS : 0, row.id));
        if (ok) send(response, 200, openSession(response, row.id));
        return ok;
      });
      if (!signedIn) throw adminError("LOCAL_LOGIN_FAILED", 401);
    },
    "POST /api/admin/local/accounts": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (!ACCOUNT_LOGIN.test(typeof body.login === "string" ? body.login : "") ||
          !ACCOUNT_PASSWORD(body.password)) throw adminError("LOCAL_ACCOUNT_INVALID");
      if (queues.has(path.resolve(configDir))) throw adminError("LOCAL_LOGIN_BUSY", 429);
      const id = await serial(configDir, async () => {
        const record = await pinRecord(body.password);
        const id = crypto.randomUUID();
        const changes = accounts(db => db.prepare("INSERT INTO local_admin (id, login, salt, hash) VALUES (?, ?, ?, ?) ON CONFLICT(login) DO NOTHING")
          .run(id, body.login, record.salt, record.hash)).changes;
        if (!changes) throw adminError("LOCAL_ACCOUNT_EXISTS", 409);
        return id;
      });
      response[auditTarget] = id;
      send(response, 201, { id });
    } },
    "POST /api/admin/local/revoke": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (!ACCOUNT_LOGIN.test(typeof body.login === "string" ? body.login : "")) throw adminError("LOCAL_ACCOUNT_INVALID");
      await serial(configDir, () => {
        const row = accounts(db => db.prepare("UPDATE local_admin SET enabled = 0 WHERE login = ? RETURNING id").get(body.login));
        if (!row) throw adminError("LOCAL_ACCOUNT_MISSING", 404);
        response[auditTarget] = row.id;
        closeSessionsOf(row.id);
      });
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/local/restore": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (!ACCOUNT_LOGIN.test(typeof body.login === "string" ? body.login : "")) throw adminError("LOCAL_ACCOUNT_INVALID");
      await serial(configDir, () => {
        const row = accounts(db => db.prepare("UPDATE local_admin SET enabled = 1, failures = 0, locked_until = 0 WHERE login = ? RETURNING id").get(body.login));
        if (!row) throw adminError("LOCAL_ACCOUNT_MISSING", 404);
        response[auditTarget] = row.id;
      });
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/local/unlink": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (typeof body.login !== "string" || typeof body.provider !== "string") throw adminError("LOCAL_ACCOUNT_INVALID");
      const row = accounts(db => db.prepare(`DELETE FROM federated_admin WHERE provider = ?
        AND account_id = (SELECT id FROM local_admin WHERE login = ?) RETURNING account_id AS id`).get(body.provider, body.login));
      if (!row) throw adminError("IDENTITY_MISSING", 404);
      response[auditTarget] = row.id;
      closeSessionsOf(row.id);
      send(response, 200, { ok: true });
    } },
    // The owner sees every administrator; an administrator sees only their own accounts.
    "GET /api/admin/users": { auth: true, run: async (request, response, session) => {
      const owner = session.actor === "local-pin";
      const users = accounts(db => {
        const links = db.prepare("SELECT account_id, provider, label, linked_at FROM federated_admin ORDER BY provider").all();
        return db.prepare("SELECT id, login, enabled, last_at FROM local_admin ORDER BY enabled DESC, login").all()
          .filter(row => owner || row.id === session.actor)
          .map(row => ({ login: row.login, enabled: row.enabled === 1, lastAt: row.last_at,
            identities: links.filter(link => link.account_id === row.id).map(({ provider, label, linked_at: linkedAt }) => ({ provider, label, linkedAt })) }));
      });
      send(response, 200, { owner, users });
    } },
    "POST /api/admin/logout": { auth: true, run: async (request, response) => {
      sessions.delete(cookieOf(request));
      dropClosedConsoles();
      // The owner leaves: a preflight they started must not keep transmitting without them.
      controller.access?.()?.central?.admin?.preflight?.stopAll?.();
      send(response, 200, { ok: true }, { "Set-Cookie": `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    } },
    "POST /api/admin/pin/change": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      await changePin(configDir, body.current, body.pin, now);
      sessions.clear();
      dropClosedConsoles();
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
      // transmit, transmitRemote and maxPowerW are checked by the store; group reservation is never granted from here.
      const permission = body.permission;
      if (!isObject(permission)) throw adminError("PERMISSION_INVALID");
      if (Object.hasOwn(permission, "reserve")) throw adminError("RESERVE_REFUSED");
      if (permission.transmit === true && (typeof permission.maxPowerW !== "number" || !Number.isFinite(permission.maxPowerW) || permission.maxPowerW <= 0 || permission.maxPowerW > 10_000)) {
        throw adminError("TX_POWER_REQUIRED");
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
      const link = pairLink({ ...access, invite, relay: store().relay()?.address });
      const qr = qrCode(0, "M");
      qr.addData(link);
      qr.make();
      send(response, 200, { inviteId: invite.id, expiresAt: invite.expiresAt, link, spki: access.spki, qr: qr.createDataURL(4, 16) });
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
    "GET /api/admin/radio-audio-devices": { auth: true, run: async (request, response) => {
      if (!v2Mode() || !controller.devices) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      const { inputs } = await controller.devices();
      send(response, 200, { inputs });
    } },
    "POST /api/admin/radio-probe-local": { auth: true, run: async (request, response, session, body) => {
      if (!v2Mode() || !controller.probeLocalCat) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      if (Object.keys(body).length !== 1 || !Number.isInteger(body.port)) throw adminError("RADIO_INVALID");
      try {
        send(response, 200, await controller.probeLocalCat(body.port));
      } catch (error) {
        if (error.status === 400 || error.status === 409) error.code = "RADIO_CONNECTION_INVALID";
        throw error;
      }
    } },
    "POST /api/admin/radio-config": { auth: true, run: async (request, response, session, body) => {
      if (!v2Mode() || !controller.configureAdminRadio) throw adminError("RADIO_CONFIG_UNAVAILABLE", 409);
      const { stationId, radioId, endpoint, baud, audioInput, audioOutput } = body;
      if (Object.keys(body).some(key => !["stationId", "radioId", "profile", "transport", "endpoint", "baud", "audioInput", "audioOutput", "rtlIqPort", "sdrangelSpectrumPort", "sdrangelRfOffsetHz", "sdrppServer", "accessories"].includes(key))
          || typeof stationId !== "string" || typeof radioId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(radioId)
          || typeof endpoint !== "string" || (baud !== undefined && !Number.isInteger(baud))
          || (audioInput !== undefined && typeof audioInput !== "string")
          || (audioOutput !== undefined && typeof audioOutput !== "string")) throw adminError("RADIO_INVALID");
      const access = store();
      const stations = access.data().stations;
      const station = stations.find(value => value.id === stationId);
      if (!station) throw adminError("STATION_NOT_FOUND", 404);
      if (stations.some(value => value.id !== stationId && value.radios.includes(radioId))) throw adminError("RADIO_EXISTS", 409);
      // The radio must be confirmed again after any configuration change. A failure that is not a plain refusal may have
      // written part of the change, so it switches TX off as well.
      const switchTxOff = () => {
        if (access.data().stations.some(value => value.id === stationId && value.radios.includes(radioId))) access.radioConfigChanged(stationId, radioId);
      };
      let changed = true;
      try {
        const saved = controller.configureAdminRadio(body, () => {
          if (!station.radios.includes(radioId)) access.addRadio(stationId, radioId);
        });
        changed = saved?.changed !== false;
      } catch (error) {
        if (error.status === 400 || error.status === 409) error.code = "RADIO_CONNECTION_INVALID";
        else switchTxOff();
        throw error;
      }
      if (changed) switchTxOff();
      send(response, 200, { ok: true, changed, restartRequired: changed });
    } },
    "GET /api/admin/radios": { auth: true, run: async (request, response) => {
      const central = centralOf(response);
      if (central) send(response, 200, { radios: central.admin.radios() });
    } },
    // Polled every second by the live page. A GET never renews the session, so leaving the page open does not keep it alive.
    "GET /api/admin/live": { auth: true, run: async (request, response) => {
      const access = store();
      const central = controller.access?.()?.central;
      const radios = (central?.admin?.live?.() ?? []).map(radio => ({ ...radio, txEnabled: access.radioTx(radio.stationId, radio.id).enabled === true }));
      send(response, 200, {
        running: Boolean(central), radios, https: httpsPublication().running === true,
        relay: { configured: access.relay() !== null, connected: central?.admin?.relayConnected?.() === true },
        clients: access.data().clients.filter(client => client.status === "active").length
      });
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
    // The relay entry. TX is switched off first, so no radio keeps transmitting through a relay that is being replaced.
    // The secret is never returned: the page only shows the address and whether the link is up.
    "GET /api/admin/relay": { auth: true, run: async (request, response) => {
      const relay = store().relay();
      send(response, 200, { configured: relay !== null, address: relay?.address ?? null, connected: controller.access?.()?.central?.admin?.relayConnected?.() === true });
    } },
    "POST /api/admin/relay": { auth: true, run: async (request, response, session, body) => {
      if (!isObject(body) || Object.keys(body).length !== 2 || typeof body.address !== "string" || typeof body.secret !== "string") throw adminError("RELAY_INVALID");
      try { normalizeRelayAddress(body.address); } catch { throw adminError("RELAY_ADDRESS_INVALID"); }
      if (!/^[A-Za-z0-9._~+/=-]{16,128}$/.test(body.secret)) throw adminError("RELAY_SECRET_INVALID");
      await store().secretsReady();
      const access = store(); // read after the wait: with the station stopped it is a copy, and an old one would undo other changes
      access.disableAllTx("relay-changed");
      access.setRelay({ address: body.address, secret: body.secret });
      controller.access?.()?.central?.admin?.applyRelay?.();
      send(response, 200, { ok: true });
    } },
    "GET /api/admin/sdrangel": { auth: true, run: async (request, response, session) => {
      const service = controller.access?.()?.central?.admin?.sdrangel;
      send(response, 200, service ? { available: true, owner: session.actor === "local-pin", ...await service.state() } : { available: false });
    } },
    // They install a program or a driver on this computer: only the owner may ask, and Windows asks again on its screen.
    "POST /api/admin/sdrangel/enable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length !== 2 || typeof body.radio !== "string" || typeof body.follow !== "boolean") throw adminError("SDRANGEL_INVALID");
      const service = controller.access?.()?.central?.admin?.sdrangel;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { void service.enable(body.radio, body.follow); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 202, { ok: true });
    } },
    "POST /api/admin/sdrangel/driver": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length) throw adminError("SDRANGEL_INVALID");
      const service = controller.access?.()?.central?.admin?.sdrangel;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { void service.installDriver(); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 202, { ok: true });
    } },
    "POST /api/admin/sdrangel/disable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length) throw adminError("SDRANGEL_INVALID");
      const service = controller.access?.()?.central?.admin?.sdrangel;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { await service.disable(); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 200, { ok: true });
    } },
    "GET /api/admin/dxcluster": { auth: true, run: async (request, response, session) => {
      const service = controller.access?.()?.central?.admin?.dxCluster;
      send(response, 200, service ? { available: true, owner: session.actor === "local-pin", ...service.state() } : { available: false });
    } },
    "POST /api/admin/dxcluster/enable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length !== 3 || typeof body.host !== "string" || !Number.isInteger(body.port) || typeof body.callsign !== "string") throw adminError("DXCLUSTER_INVALID");
      const service = controller.access?.()?.central?.admin?.dxCluster;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { service.enable(body); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/dxcluster/disable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length) throw adminError("DXCLUSTER_INVALID");
      const service = controller.access?.()?.central?.admin?.dxCluster;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      service.disable();
      send(response, 200, { ok: true });
    } },
    "GET /api/admin/foxsdr": { auth: true, run: async (request, response, session) => {
      const service = controller.access?.()?.central?.admin?.foxsdr;
      send(response, 200, service ? { available: true, owner: session.actor === "local-pin", ...await service.state() } : { available: false });
    } },
    // It installs a program on this computer, so only the owner may ask for it. The work goes on after the answer.
    "POST /api/admin/foxsdr/enable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length !== 2 || typeof body.radio !== "string" || body.acceptLicense !== true) throw adminError("FOXSDR_INVALID");
      const service = controller.access?.()?.central?.admin?.foxsdr;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { void service.enable(body.radio); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 202, { ok: true });
    } },
    "POST /api/admin/foxsdr/disable": { auth: true, run: async (request, response, session, body) => {
      if (session.actor !== "local-pin") throw adminError("LOCAL_PIN_REQUIRED", 403);
      if (Object.keys(body).length) throw adminError("FOXSDR_INVALID");
      const service = controller.access?.()?.central?.admin?.foxsdr;
      if (!service) throw adminError("AGENT_STOPPED", 409);
      try { await service.disable(); } catch (error) { throw adminError(error.code, error.status); }
      send(response, 200, { ok: true });
    } },
    "POST /api/admin/relay/remove": { auth: true, run: async (request, response, session, body) => {
      if (!isObject(body) || Object.keys(body).length !== 0) throw adminError("RELAY_INVALID");
      const access = store();
      access.disableAllTx("relay-changed");
      access.clearRelay();
      controller.access?.()?.central?.admin?.applyRelay?.();
      send(response, 200, { ok: true });
    } },
    // The only way to switch a radio's TX on or off. It exists only on this server, which listens on 127.0.0.1.
    "GET /api/admin/radios/tx": { auth: true, run: async (request, response) => {
      const access = store();
      const central = controller.access?.()?.central;
      const radios = [];
      const known = central?.admin?.radios?.() ?? [];
      for (const station of access.data().stations) {
        for (const radioId of station.radios) {
          const { resources, isolated } = access.radioResources(station.id, radioId);
          radios.push({
            stationId: station.id, radioId, tx: access.radioTx(station.id, radioId), transmitting: central?.admin?.transmitting?.(radioId) ?? null,
            blocked: known.some(radio => radio.id === radioId && radio.blocked === true),
            cwSupported: central?.admin?.cwSupported?.(radioId) === true, resources, isolated
          });
        }
      }
      send(response, 200, { radios });
    } },
    "POST /api/admin/radios/tx": { auth: true, run: async (request, response, session, body) => {
      const allowed = ["stationId", "radioId", "enabled", "ratedPowerW", "confirmations", "cw"];
      if (!isObject(body) || Object.keys(body).some(key => !allowed.includes(key)) || typeof body.stationId !== "string" || typeof body.radioId !== "string" || typeof body.enabled !== "boolean") {
        throw adminError("TX_INVALID");
      }
      const access = store();
      const station = access.data().stations.find(value => value.id === body.stationId);
      if (!station) throw adminError("STATION_NOT_FOUND", 404);
      if (!station.radios.includes(body.radioId)) throw adminError("RADIO_NOT_FOUND", 404);
      if (!body.enabled) {
        if (Object.keys(body).length !== 3) throw adminError("TX_INVALID");
        access.disableRadioTx(station.id, body.radioId, "admin");
        send(response, 200, { ok: true });
        return;
      }
      const { ratedPowerW, confirmations } = body;
      if (controller.adminRadioConfig?.().connections.find(value => value.id === body.radioId)?.profile === SDR_PROFILE) throw adminError("TX_RECEIVER", 409);
      if (!isObject(confirmations) || Object.keys(confirmations).some(key => !["tot", "interlock", "noForwarding"].includes(key)) ||
          Object.values(confirmations).some(value => typeof value !== "boolean")) throw adminError("TX_INVALID");
      // Without the choice in the request, what the owner saved before stays.
      const cw = body.cw ?? access.radioTx(station.id, body.radioId).cw === true;
      if (typeof cw !== "boolean" || (body.cw && controller.access?.()?.central?.admin?.cwSupported?.(body.radioId) !== true)) throw adminError("TX_INVALID");
      if (typeof ratedPowerW !== "number" || !Number.isFinite(ratedPowerW) || ratedPowerW <= 0 || ratedPowerW > 10_000) throw adminError("TX_POWER_INVALID");
      const knownMax = controller.access?.()?.central?.admin?.knownMaxPowerW?.(body.radioId);
      if (Number.isFinite(knownMax) && ratedPowerW < knownMax) throw adminError("TX_POWER_BELOW_MAX");
      if (confirmations.tot !== true || confirmations.noForwarding !== true) throw adminError("TX_CONFIRMATIONS_MISSING");
      const stamp = new Date(now()).toISOString();
      try {
        access.setRadioTx(station.id, body.radioId, {
          enabled: true, ratedPowerW, cw,
          confirmations: { tot: stamp, interlock: confirmations.interlock === true ? stamp : null, noForwarding: stamp }
        });
      } catch (error) {
        // Everything else was checked above, so the store only refuses a grouped radio without its interlock confirmation.
        throw error?.code === "VALUE_INVALID" ? adminError("TX_INTERLOCK_REQUIRED") : error;
      }
      send(response, 200, { ok: true });
    } },
    // Withdrawing control is the admin's emergency action on a radio, not a removal: the radio stays registered, so its TX
    // is switched off (and must be confirmed again) rather than the radio being deleted with removeRadio.
    "POST /api/admin/radios/withdraw": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = radioIdOf(body, ["radioId"]);
      const owner = central.admin.radios().find(radio => radio.id === radioId);
      if (owner) store().disableRadioTx(owner.stationId, radioId, "admin");
      const withdrawn = await central.admin.withdraw(radioId);
      send(response, 200, { withdrawn });
    } },
    // ---- preflight per radio: the owner's check of RX and of every TX mode before the radio is offered remotely ----
    "GET /api/admin/preflight": { auth: true, run: async (request, response) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = new URL(request.url, "http://local").searchParams.get("radioId") ?? "";
      if (!central.admin.radios().some(radio => radio.id === radioId)) throw adminError("RADIO_NOT_FOUND", 404);
      const { preflight } = central.admin;
      send(response, 200, { status: preflight.status(radioId), state: preflight.state(radioId), reports: preflight.list(radioId) });
    } },
    "POST /api/admin/preflight/start": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const result = central.admin.preflight.start(body);
      if (!result.ok) {
        const error = adminError(`PREFLIGHT_${result.code}`, result.code === "RADIO_UNKNOWN" ? 404 : result.code === "RUN_INVALID" ? 400 : 409);
        // Which field is wrong: without it the owner can only guess.
        if (result.message) error.message = result.message;
        throw error;
      }
      watchPreflight(body.radioId, cookieOf(request));
      send(response, 202, { ok: true });
    } },
    "POST /api/admin/preflight/stop": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      send(response, 200, { stopped: central.admin.preflight.stop(radioIdOf(body, ["radioId"])) });
    } },
    "POST /api/admin/preflight/validate": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      const radioId = radioIdOf(body, ["radioId", "reportId"]);
      if (typeof body.reportId !== "string") throw adminError("RADIO_INVALID");
      try { send(response, 200, { status: central.admin.preflight.validate(radioId, body.reportId) }); }
      catch (error) { throw error?.code === "NOT_VALIDATABLE" ? adminError("PREFLIGHT_NOT_VALIDATABLE", 409) : error?.code === "RADIO_UNKNOWN" ? adminError("RADIO_NOT_FOUND", 404) : adminError("RADIO_INVALID"); }
    } },
    // The report stays on this PC: it is only handed to the owner's own browser as a download.
    "GET /api/admin/preflight/export": { auth: true, run: async (request, response) => {
      const central = centralOf(response);
      if (!central) return;
      const query = new URL(request.url, "http://local").searchParams;
      const radioId = query.get("radioId") ?? "";
      const format = query.get("format");
      if (format !== "json" && format !== "md") throw adminError("RADIO_INVALID");
      let report = null;
      try { report = central.admin.preflight.get(radioId, query.get("reportId") ?? ""); } catch { report = null; }
      if (!report) { send(response, 404, { error: "Not found" }); return; }
      // share=1: the copy the owner may send to BricoHams support, without the callsign.
      const share = query.get("share") === "1";
      if (share) report = { ...report, run: Object.fromEntries(Object.entries(report.run ?? {}).filter(([key]) => key !== "callsign")) };
      const body = format === "json" ? JSON.stringify(report, null, 2) : preflightMarkdown(report);
      response.writeHead(200, {
        "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="preflight-${radioId}-${report.id}${share ? "-share" : ""}.${format}"`,
        "Cache-Control": "no-store"
      });
      response.end(body);
    } },
    // Only after the radio confirms reception; otherwise it stays locked.
    "POST /api/admin/radios/unlock": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      if (!(await central.admin.unlock(radioIdOf(body, ["radioId"])))) { send(response, 409, { error: "No se ha confirmado la recepción", code: "RX_NOT_CONFIRMED" }); return; }
      send(response, 200, { ok: true });
    } },
    "GET /api/admin/reservations": { auth: true, run: async (request, response) => {
      send(response, 200, { reservations: controller.access?.()?.central?.admin?.reservations() ?? [] });
    } },
    "POST /api/admin/reservations/cancel": { auth: true, run: async (request, response, session, body) => {
      const central = centralOf(response);
      if (!central) return;
      if (!central.admin.cancelReservation(radioIdOf(body, ["radioId", "id"]), body.id)) { send(response, 404, { error: "Reserva no encontrada", code: "RESERVATION_MISSING" }); return; }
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
    "GET /api/admin/station/https": { auth: true, run: async (request, response) => {
      send(response, 200, httpsPublication());
    } },
    "POST /api/admin/station/https/start": { auth: true, run: async (request, response, session, body) => {
      if (Object.keys(body).length) throw adminError("HTTPS_INVALID");
      if (!httpsPublication().running) {
        if (!v2Mode() || typeof controller.start !== "function") throw adminError("HTTPS_UNAVAILABLE", 409);
        try { await controller.start(); }
        catch (error) {
          if (!httpsPublication().running) throw adminError("HTTPS_START_FAILED", error.status === 409 ? 409 : 503);
        }
      }
      const state = httpsPublication();
      if (!state.running) throw adminError("HTTPS_START_FAILED", 503);
      send(response, 200, state);
    } },
    "POST /api/admin/station/https/check": { auth: true, run: async (request, response, session, body) => {
      if (Object.keys(body).length) throw adminError("HTTPS_INVALID");
      const access = controller.access?.();
      if (!access) throw adminError("AGENT_STOPPED", 409);
      let socket;
      try {
        const { connectPinned } = require("./remote-client.cjs");
        socket = await connectPinned({ host: access.address.address, port: access.address.port, spki: access.spki, timeoutMs: 3000 });
        const current = httpsPublication();
        if (current.url !== `https://${access.address.address}:${access.address.port}/` || current.spki !== access.spki) {
          throw new Error("Station changed during verification");
        }
        send(response, 200, { ...current, ...socket.radicodexTls });
      } catch {
        throw adminError("HTTPS_CHECK_FAILED", 502);
      } finally { socket?.destroy(); }
    } },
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
    const rawPath = request.url.split("?")[0];
    const clientPage = rawPath === "/remote-client.html";
    const consolePage = /^\/remote-client\/agt_[0-9a-f]{16}\/$/.test(url.pathname);
    if (clientPage || rawPath === "/remote-client-ui.js" ||
        request.url.startsWith("/api/remote-client/") || request.url.startsWith("/remote-client/")) {
      const session = sessionOf(request);
      if (!session) { send(response, 401, { error: "Log in first", code: "ADMIN_SESSION" }); return; }
      // An open console is the user at work: its heartbeats and event stream keep the session alive (up to the maximum).
      renewSession(request, response, session);
      try {
        if (clientPage || consolePage) response.removeHeader("X-Frame-Options");
        // Every administrator uses the radio through the same enrolled client, so the panel log says who opened the console.
        if (consolePage && request.method === "GET") { response[auditTarget] = url.pathname.split("/")[2]; audit(response, "console-open", session.actor); }
        if (url.pathname.endsWith("/api/events")) { upgraded.set(response, session); response.once("close", () => upgraded.delete(response)); }
        await webClient().router.listeners("request")[0](request, response);
      } catch {
        if (!response.headersSent) send(response, 500, { error: "Cliente web no disponible." });
        else response.destroy();
      }
      return;
    }
    const key = `${request.method} ${url.pathname}`;
    // The help guides, so the panel can link its own. Links to pages of the app, which is not served here, become plain text.
    if (request.method === "GET" && /^\/ayuda(-[a-z0-9-]+)?(\.(en|fr|de|it))?\.html$/.test(url.pathname)) {
      try {
        const page = fs.readFileSync(path.join(__dirname, url.pathname.slice(1)), "utf8")
          .replace(/<a href="(?!ayuda|#|https:)[^"]*">([\s\S]*?)<\/a>/g, "$1");
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end(page);
      } catch { send(response, 404, { error: "Not found" }); }
      return;
    }
    if (request.method === "GET" && Object.hasOwn(STATIC, url.pathname)) {
      const [file, type] = STATIC[url.pathname];
      try {
        const body = fs.readFileSync(path.join(__dirname, file));
        if (url.pathname === "/") response.setHeader("Content-Security-Policy", `${CSP}; frame-src 'self'`);
        response.writeHead(200, { "Content-Type": type, "Content-Length": body.length });
        response.end(body);
      } catch { send(response, 404, { error: "Not found" }); }
      return;
    }
    if (!Object.hasOwn(routes, key)) { send(response, 404, { error: "Not found" }); return; }
    const session = sessionOf(request);
    const samlAnswer = key === "POST /api/admin/saml/acs";
    if (request.method === "POST" || ["GET /api/admin/oidc/callback", "GET /api/admin/saml/finish"].includes(key)) audit(response, key, session?.actor ?? null);
    if (request.method !== "GET" && !samlAnswer && request.headers.origin !== `http://${request.headers.host}`) {
      send(response, 403, { error: "Forbidden" });
      return;
    }
    const route = typeof routes[key] === "function" ? { auth: false, run: routes[key] } : routes[key];
    if (route.auth) {
      if (!session) { send(response, 401, { error: "Log in first", code: "ADMIN_SESSION" }); return; }
      if (request.method !== "GET" && !sameText(request.headers["x-csrf-token"], session.csrf)) { send(response, 403, { error: "Forbidden", code: "CSRF" }); return; }
    }
    // Only what the user triggers renews the session: actions and the explicit state refresh, not background polls.
    if (session && key !== "POST /api/admin/logout" && (route.auth ? request.method === "POST" : key === "GET /api/admin/state")) renewSession(request, response, session);
    try {
      // Base64 and form encoding make the answer larger than the XML limit.
      const body = request.method === "GET" ? {} : samlAnswer ? await readBody(request, 2 * MAX_SAML, text => new URLSearchParams(text)) : await readBody(request);
      const affected = auditedIds(body);
      if (affected) response[auditTarget] = affected;
      await route.run(request, response, session, body);
    } catch (error) {
      fail(response, error);
    }
  }

  const server = http.createServer(handler);
  server.on("upgrade", (request, socket, head) => {
    if (!["127.0.0.1", "::ffff:127.0.0.1"].includes(socket.remoteAddress) ||
        !hosts.has(request.headers.host) || !request.url?.startsWith("/remote-client/")) return socket.destroy();
    const session = sessionOf(request);
    if (!session) return socket.destroy();
    try {
      upgraded.set(socket, session);
      socket.once("close", () => upgraded.delete(socket));
      webClient().router.emit("upgrade", request, socket, head);
    } catch { socket.destroy(); }
  });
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
    close: () => new Promise(resolve => {
      sessions.clear();
      checkPreflightOwners();
      oidcFlows.clear();
      embedded?.client.stopIqBridge();
      for (const connection of upgraded.keys()) connection.destroy();
      removeSetupFile();
      server.close(() => resolve(auditQueue));
      server.closeAllConnections?.();
    })
  };
}

module.exports = { createAdminServer, setPin, verifyPin, checkPin, changePin, lanInterfaces, pairLink, ADMIN_FILE, SESSION_MS, LOCK_MS };
