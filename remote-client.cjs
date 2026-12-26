"use strict";
// Desktop client for v2 agents (phase 1, task 7). It enrols with a pairing link, keeps one key per agent and opens
// sessions itself. The browser talks only to this PC: the local server swaps the local key for the agent session in
// Authorization and in the audio subprotocol, and never gives the agent session to the browser or the local key to
// the agent. Every connection to an agent is a new TLS connection that is used only after the agent's key matches the
// stored SPKI pin.
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const tls = require("node:tls");
const { enrollMessage, statusMessage, sessionMessage, compareNumber } = require("./remote-auth.cjs");
const { spkiPin } = require("./remote-tls.cjs");
const { writeAtomic } = require("./remote-files.cjs");
const { AGENT_ID } = require("./remote-client-keys.cjs");
const { normalizeRelayAddress } = require("./remote-access.cjs");

const RENEW_BEFORE_MS = 2 * 60_000;
const RETRY_AFTER_MS = 15_000;
// An agent drops a control that is not renewed after 30 s (phase 1); a margin is added before another agent may take it.
const CONTROL_EXPIRY_MS = 35_000;
// How long one control order may hold the hand-off queue while it waits for the agent's answer.
const COMMAND_HOLD_MS = 15_000;
const CONNECT_TIMEOUT_MS = 10_000;
// With a relay saved, the LAN host gets this long before the relay is tried.
const LAN_TIMEOUT_MS = 1_500;
// While the relay is in use, the LAN is looked for this often, beside the requests and never in front of them.
const LAN_LOOK_MS = 30_000;
const RELAY_UPGRADE = "radicodex-tunnel/1";
const RESPONSE_LIMIT = 64 * 1024;
const { IMPORT_LIMIT_BYTES } = require("./remote-qsl.cjs");
const REQUEST_LIMIT = 16 * 1024;
const DEFAULT_LABEL = "RadiCodex escritorio";
// The agent accepts device names of 1 to 40 characters (code points); a longer one is cut, never refused.
const LABEL_MAX = 40;
const fitLabel = text => [...text.trim()].slice(0, LABEL_MAX).join("").trim();
const PROTOCOL = "radicodex-v2";

// Agent routes the browser may reach through this PC; enrolment and sessions are only done by the client itself.
const PROXY_ROUTES = Object.freeze(new Set([
  "GET /api/state", "GET /api/events", "GET /api/config", "GET /api/me", "GET /api/radios", "POST /api/heartbeat", "GET /api/foxsdr/status",
  "GET /api/qso", "POST /api/qso", "POST /api/qso/import", "GET /api/qso.adif",
  "GET /api/dxcluster", "GET /api/cw/memories", "POST /api/cw/memories",
  "GET /api/spectrum", "GET /api/ftx", "POST /api/ftx", "POST /api/ftx/tx", "GET /api/rotor", "POST /api/cmd", "POST /api/rotor", "POST /api/devices/cmd", "GET /api/v2/stations", "POST /api/v2/control/release",
  "GET /api/qmx", "GET /api/settings", "GET /api/settings/value", "POST /api/settings", "GET /api/v2/turns", "POST /api/v2/turns"
]));
// Orders that take a radio: before one goes to another agent, the previous agent must confirm the release.
const CONTROL_ROUTES = Object.freeze(new Set(["POST /api/cmd", "POST /api/rotor", "POST /api/devices/cmd", "POST /api/ftx/tx", "POST /api/settings"]));

const MESSAGES = Object.freeze({
  LINK_INVALID: "The pairing link is not valid",
  PIN_MISMATCH: "The agent's key does not match the one saved for this station",
  CERT_INVALID: "The station certificate is outside its validity period",
  CONNECT_FAILED: "Could not connect to the agent",
  AGENT_REFUSED: "The agent refused the request",
  AGENT_REPLY_INVALID: "The agent's reply is not valid",
  SERVER_PROOF_INVALID: "The agent could not prove it knows the invitation; the enrolment was cancelled",
  ALREADY_ENROLLED: "This agent is already saved",
  STATION_MISSING: "There is no saved station with this agent",
  STATION_NOT_ACTIVE: "This station is not active yet",
  ADDRESS_INVALID: "The address is not valid",
  SESSION_FAILED: "Could not open a session with the agent; try again in a few seconds",
  CLIENT_REVOKED: "This client was removed by the station owner",
  CONTROL_HELD: "Another agent could not confirm the release of its radio"
});
const clientError = code => Object.assign(new Error(MESSAGES[code]), { code });

// ---- addresses and links ----

function isPrivateIPv4(host, allowLoopback) {
  if (net.isIPv4(host) !== true) return false;
  const [a, b] = host.split(".").map(Number);
  if (allowLoopback && host === "127.0.0.1") return true;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// RFC 1918 addresses or .local names only; no relay, no public name, no ts.net.
function validHost(host, allowLoopback = false) {
  if (typeof host !== "string" || host.length > 253) return false;
  if (/^[0-9.]+$/.test(host)) return isPrivateIPv4(host, allowLoopback);
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+local$/i.test(host);
}

const validPort = port => Number.isInteger(port) && port >= 1 && port <= 65535 && port !== 4532 && port !== 4533;

const FIELD_PATTERNS = Object.freeze({
  v: /^2$/, host: /^[A-Za-z0-9.-]{1,253}$/, port: /^[1-9][0-9]{0,4}$/,
  spki: /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/, agent: AGENT_ID, invite: /^inv_[0-9a-f]{16}$/,   code: /^[A-Za-z0-9_-]{22}$/, relay: /^[A-Za-z0-9.:-]{1,260}$/
});

  // Relay address of a link: hostname or IPv4, optional :port (default 443). Returns "host:port", or null.
  function parseRelay(value) {
    try {
      const [host, port = "443"] = normalizeRelayAddress(value).split(":");
      return `${host}:${port}`;
    } catch { return null; }
  }

  function pairs(text, keys, optional = []) {
  const result = {};
  for (const part of text.split("&")) {
    const at = part.indexOf("=");
    const key = at > 0 ? part.slice(0, at) : null;
    if (!key ||     !(keys.includes(key) || optional.includes(key)) || Object.hasOwn(result, key)) throw clientError("LINK_INVALID");
    const value = part.slice(at + 1);
    if (!FIELD_PATTERNS[key].test(value)) throw clientError("LINK_INVALID");
    result[key] = value;
  }
      if (!keys.every(key => Object.hasOwn(result, key))) throw clientError("LINK_INVALID");
  return result;
}

// Errors never repeat the link: it holds the invitation code.
function parseLink(text, { allowLoopback = false } = {}) {
  const prefix = "radicodex-remote://pair?";
  if (typeof text !== "string" || text.length > 1024 || !text.startsWith(prefix)) throw clientError("LINK_INVALID");
  const rest = text.slice(prefix.length);
  const hash = rest.indexOf("#");
  if (hash < 0 || rest.indexOf("#", hash + 1) >= 0) throw clientError("LINK_INVALID");
  const query = pairs(rest.slice(0, hash), ["v", "host", "port"]);
  const secret = pairs(rest.slice(hash + 1),   ["spki", "agent", "invite", "code"], ["relay"]);
    const relay = Object.hasOwn(secret, "relay") ? parseRelay(secret.relay) : undefined;
    if (relay === null) throw clientError("LINK_INVALID");
  const port = Number(query.port);
  if (!validHost(query.host, allowLoopback) || !validPort(port)) throw clientError("LINK_INVALID");
  return { host: query.host, port, spki: secret.spki, agentId: secret.agent, inviteId: secret.invite, code: secret.code, ...(relay ? { relay } : {}) };
}

// ---- pinned TLS ----

// Certificate checks are replaced by the pin: the connection is only handed out after `secureConnect` compared the
// agent's public key, so not one byte of a request reaches a different agent.
function connectPinned({ host, port, spki, timeoutMs = CONNECT_TIMEOUT_MS, socket: carrier }) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) { socket.destroy(); reject(error); } else resolve(value);
    };
    // `carrier` is an already open relay tunnel: the same TLS and the same pin run inside it.
    const socket = tls.connect({
      ...(carrier ? { socket: carrier } : { host, port }), rejectUnauthorized: false, minVersion: "TLSv1.2", ...(net.isIP(host) ? {} : { servername: host })
    });
    const timer = setTimeout(() => finish(clientError("CONNECT_FAILED")), timeoutMs);
    socket.once("secureConnect", () => {
      let cert;
      let pin = null;
      try {
        cert = socket.getPeerX509Certificate();
        pin = spkiPin(cert.toString());
      } catch { /* refused below */ }
      if (pin === null || pin !== spki) { finish(clientError("PIN_MISMATCH")); return; }
      const now = Date.now();
      const expiresAt = Date.parse(cert.validTo);
      if (!(Date.parse(cert.validFrom) <= now && now < expiresAt)) {
        finish(clientError("CERT_INVALID"));
        return;
      }
      socket.radicodexTls = { protocol: socket.getProtocol(), expiresAt: new Date(expiresAt).toISOString() };
      socket.removeAllListeners("error");
      socket.on("error", () => {});
      finish(null, socket);
    });
    socket.once("error", () => finish(clientError("CONNECT_FAILED")));
  });
}

// The relay only forwards bytes: it is asked for the station by id and never answers for it. The pinned TLS to the
// station runs inside the tunnel, so a relay that forwards to another key fails here before any request is sent.
function connectViaRelay({ relay, agentId, spki, timeoutMs = CONNECT_TIMEOUT_MS, allowLoopback = false }) {
  const [host, portText] = relay.split(":");
  const port = Number(portText);
  const plain = allowLoopback && (host === "localhost" || host.startsWith("127."));
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) { raw.destroy(); reject(error); } else resolve(value);
    };
    const raw = plain ? net.connect({ host, port }) : tls.connect({ host, port, minVersion: "TLSv1.2", ...(net.isIP(host) ? {} : { servername: host }) });
    const timer = setTimeout(() => finish(clientError("CONNECT_FAILED")), timeoutMs);
    raw.on("error", () => finish(clientError("CONNECT_FAILED")));
    raw.once(plain ? "connect" : "secureConnect", () => {
      let head = Buffer.alloc(0);
      const onData = chunk => {
        head = Buffer.concat([head, chunk]);
        const end = head.indexOf("\r\n\r\n");
        if (end < 0) { if (head.length > 8192) finish(clientError("CONNECT_FAILED")); return; }
        raw.off("data", onData);
        const lines = head.subarray(0, end).toString("latin1").split("\r\n");
        const upgraded = lines[0].startsWith("HTTP/1.1 101") && lines.some(line => /^upgrade:\s*radicodex-tunnel\/1$/i.test(line));
        // Nothing may follow the head: the station speaks only after our ClientHello.
        if (!upgraded || head.length > end + 4) { finish(clientError("CONNECT_FAILED")); return; }
        clearTimeout(timer);
        done = true;
        connectPinned({ host, port, spki, timeoutMs, socket: raw }).then(resolve, reject);
      };
      raw.on("data", onData);
      raw.write(`GET /connect/${agentId} HTTP/1.1\r\nHost: ${host}:${port}\r\nConnection: Upgrade\r\nUpgrade: ${RELAY_UPGRADE}\r\n\r\n`);
    });
  });
}

const hmac = (key, text) => crypto.createHmac("sha256", Buffer.from(key, "base64url")).update(text).digest();
function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// ---- the client ----

function createRemoteClient({ dir, keys, connect = connectPinned, connectRelay = args => connectViaRelay({ ...args, allowLoopback }), now = Date.now, allowLoopback = false, allowLocalhostOrigin = false, label = DEFAULT_LABEL }) {
  const stationsDir = path.join(dir, "stations");
  const sessions = new Map();
  let controlAgent = null;
  // After a removed station whose release was not confirmed: no other agent takes control before this time.
  let controlHeldUntil = 0;
  let controlQueue = Promise.resolve();

  // The agent that holds the control survives a restart of this app (agent id and hold time only, no secrets): the next
  // control order to another agent releases it first. A damaged file is ignored: there is nothing else to go on.
  const controlFile = path.join(dir, "control-agent.json");
  function saveControl() {
    try {
      if (controlAgent === null && controlHeldUntil <= now()) { fs.rmSync(controlFile, { force: true }); return; }
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeAtomic(controlFile, Buffer.from(`${JSON.stringify({ version: 1, agentId: controlAgent, heldUntil: controlHeldUntil })}\n`), fs.renameSync);
    } catch { /* the in-memory state still holds for this run */ }
  }
  try {
    const saved = JSON.parse(fs.readFileSync(controlFile, "utf8"));
    if (saved?.version === 1) {
      if (typeof saved.agentId === "string" && AGENT_ID.test(saved.agentId)) controlAgent = saved.agentId;
      if (Number.isFinite(saved.heldUntil)) controlHeldUntil = saved.heldUntil;
    }
  } catch { /* no file, or a damaged one */ }

  // LAN first, with a short wait when a relay is saved; the relay only when the LAN host cannot be reached at all.
  // A wrong key on the LAN is never retried through the relay. Once the relay has answered, the next requests go straight to
  // it: waiting for the LAN every time would delay each order, and the 1 s heartbeat that keeps the control and the PTT.
  const away = new Map();
  const viaLan = station => connect({ host: station.host, port: station.port, spki: station.spki, ...(station.relay ? { timeoutMs: LAN_TIMEOUT_MS } : {}) });
  async function reach(station) {
    const route = `${station.host}:${station.port} ${station.relay}`;
    const known = station.relay && away.get(station.agentId);
    if (known?.route === route) {
      if (now() - known.lookedAt >= LAN_LOOK_MS) {
        known.lookedAt = now();
        viaLan(station).then(socket => { socket.destroy(); if (away.get(station.agentId) === known) away.delete(station.agentId); }, () => {});
      }
      try { return await connectRelay({ relay: station.relay, agentId: station.agentId, spki: station.spki }); } catch (error) {
        if (error?.code !== "CONNECT_FAILED") throw error;
        away.delete(station.agentId);
        return viaLan(station);
      }
    }
    try { return await viaLan(station); } catch (error) {
      if (!station.relay || error?.code !== "CONNECT_FAILED") throw error;
    }
    const socket = await connectRelay({ relay: station.relay, agentId: station.agentId, spki: station.spki });
    away.set(station.agentId, { route, lookedAt: now() });
    return socket;
  }

  const fileOf = agentId => {
    if (typeof agentId !== "string" || !AGENT_ID.test(agentId)) throw clientError("STATION_MISSING");
    return path.join(stationsDir, `${agentId}.json`);
  };

  function readStation(agentId) {
    let text;
    try { text = fs.readFileSync(fileOf(agentId), "utf8"); } catch (error) {
      if (error?.code === "ENOENT") throw clientError("STATION_MISSING");
      throw error;
    }
    const data = JSON.parse(text);
    if (data?.version !== 1 || data.agentId !== agentId || !validHost(data.host, allowLoopback) || !validPort(data.port) ||
      !FIELD_PATTERNS.spki.test(data.spki) || (data.relay !== undefined && parseRelay(data.relay) !== data.relay)) throw new Error("damaged");
    return data;
  }

  function saveStation(data) {
    fs.mkdirSync(stationsDir, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(data.agentId), Buffer.from(`${JSON.stringify(data, null, 2)}\n`), fs.renameSync);
  }

  // One request on a new pinned connection; the reply is read whole (JSON, bounded).
  async function call(station, method, route, { body, token } = {}) {
    const socket = await reach(station);
    const text = body === undefined ? "" : JSON.stringify(body);
    const headers = { Host: `${station.host}:${station.port}`, Accept: "application/json", Connection: "close" };
    if (body !== undefined) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = Buffer.byteLength(text); }
    if (token) headers.Authorization = `Bearer ${token}`;
    return new Promise((resolve, reject) => {
      const request = http.request({ method, path: route, headers, createConnection: () => socket }, response => {
        const chunks = [];
        let size = 0;
        response.on("data", chunk => {
          size += chunk.length;
          if (size > RESPONSE_LIMIT) { response.destroy(); reject(clientError("AGENT_REPLY_INVALID")); return; }
          chunks.push(chunk);
        });
        response.on("end", () => {
          let json = null;
          try { json = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* not JSON */ }
          resolve({ status: response.statusCode, json });
        });
        response.on("error", () => reject(clientError("CONNECT_FAILED")));
      });
      request.on("error", () => reject(clientError("CONNECT_FAILED")));
      request.end(text);
    });
  }

  async function enroll(link, options = {}) {
    const parsed = parseLink(link, { allowLoopback });
    const { agentId } = parsed;
    let existing = null;
    try { existing = readStation(agentId); } catch { /* none, or damaged: replaced below */ }
    if (existing?.state === "active") throw clientError("ALREADY_ENROLLED");
    // A key left by an enrolment that never finished is replaced.
    if (keys.has(agentId)) keys.remove(agentId);
    const { publicKey } = await keys.create(agentId);
    try {
      const clientNonce = crypto.randomBytes(32).toString("base64url");
      const message = enrollMessage({ agentId, spki: parsed.spki, inviteId: parsed.inviteId, publicKey, clientNonce });
      const reply = await call(parsed, "POST", "/api/v2/enroll/start", {
        body: {
          inviteId: parsed.inviteId, publicKey, clientNonce,
          proof: hmac(parsed.code, `client\n${message}`).toString("base64url"),
          signature: await keys.sign(agentId, message),
          label: typeof options.label === "string" && options.label.trim() ? fitLabel(options.label) : label
        }
      });
      if (reply.status !== 200) throw clientError("AGENT_REFUSED");
      const { serverNonce, serverProof, number } = reply.json ?? {};
      if (typeof serverNonce !== "string" || typeof serverProof !== "string") throw clientError("AGENT_REPLY_INVALID");
      // Only an agent that knows the invitation code can answer this; otherwise no number is shown.
      const expected = hmac(parsed.code, `server\n${message}\n${serverNonce}`).toString("base64url");
      if (!sameText(serverProof, expected)) throw clientError("SERVER_PROOF_INVALID");
      const shown = compareNumber(message, serverNonce);
      if (number !== shown) throw clientError("SERVER_PROOF_INVALID");
      saveStation({
        version: 1, agentId, host: parsed.host, port: parsed.port, ...(parsed.relay ? { relay: parsed.relay } : {}), spki: parsed.spki, state: "pending",
        inviteId: parsed.inviteId, clientNonce, serverNonce, number: shown, addedAt: now()
      });
      return { agentId, number: shown };
    } catch (error) {
      keys.remove(agentId);
      try { if (readStation(agentId).state !== "active") fs.rmSync(fileOf(agentId), { force: true }); } catch { /* nothing saved */ }
      throw error;
    }
  }

  async function enrollState(agentId) {
    const station = readStation(agentId);
    if (station.state !== "pending") return { state: station.state };
    const text = statusMessage({ inviteId: station.inviteId, agentId, spki: station.spki, clientNonce: station.clientNonce, serverNonce: station.serverNonce });
    const reply = await call(station, "POST", "/api/v2/enroll/status", { body: { inviteId: station.inviteId, signature: await keys.sign(agentId, text) } });
    // Only the agent's uniform refusal (403) ends the enrolment. A limit (429) or a server error leaves it waiting.
    if (reply.status === 403) {
      saveStation({ ...station, state: "rejected" });
      return { state: "rejected" };
    }
    if (reply.status !== 200) return { state: "pending", number: station.number };
    const { state, clientId } = reply.json ?? {};
    if (state === "pending") return { state, number: station.number };
    if (state === "active" && typeof clientId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(clientId)) {
      const { inviteId, clientNonce, serverNonce, number, ...kept } = station;
      saveStation({ ...kept, state: "active", clientId });
      return { state: "active" };
    }
    if (state === "expired" || state === "rejected") { saveStation({ ...station, state }); return { state }; }
    throw clientError("AGENT_REPLY_INVALID");
  }

  function list() {
    let names = [];
    try { names = fs.readdirSync(stationsDir); } catch (error) { if (error?.code !== "ENOENT") throw error; }
    const result = [];
    for (const name of names.sort()) {
      const match = /^(agt_[0-9a-f]{16})\.json$/.exec(name);
      if (!match) continue;
      try {
        const station = readStation(match[1]);
        result.push({
          agentId: station.agentId, host: station.host, port: station.port, state: station.state, addedAt: station.addedAt ?? 0, spki: station.spki,
                    ...(station.relay ? { relay: station.relay } : {}),
          ...(station.state === "pending" ? { number: station.number } : {})
        });
      } catch {
        // A damaged station is shown as an error; the others stay usable.
        result.push({ agentId: match[1], state: "damaged", addedAt: Number.MAX_SAFE_INTEGER });
      }
    }
    return result.sort((a, b) => a.addedAt - b.addedAt).map(({ addedAt, ...item }) => item);
  }

  function updateAddress(agentId, { host, port } = {}) {
    const station = readStation(agentId);
    if (!validHost(host, allowLoopback) || !validPort(port)) throw clientError("ADDRESS_INVALID");
    saveStation({ ...station, host, port });
    if (iqBridge?.agentId === agentId) stopIqBridge();
  }

  async function openSession(station) {
    const challenged = await call(station, "POST", "/api/v2/session/challenge", { body: { clientId: station.clientId } });
    const challenge = challenged.json?.challenge;
    if (challenged.status !== 200 || typeof challenge !== "string") throw clientError("SESSION_FAILED");
    const message = sessionMessage({ challenge, clientId: station.clientId, agentId: station.agentId, spki: station.spki });
    const opened = await call(station, "POST", "/api/v2/session", { body: { challenge, clientId: station.clientId, signature: await keys.sign(station.agentId, message) } });
    const { token, expiresInMs, relay } = opened.json ?? {};
    // The agent answers the same 403 to every refused login; for a saved, active station that means this client was removed.
    if (opened.status === 403) throw clientError("CLIENT_REVOKED");
    if (opened.status !== 200 || typeof token !== "string" || !Number.isFinite(expiresInMs)) throw clientError("SESSION_FAILED");
    // The station says which relay it uses now. An older one says nothing and the saved address stays.
    const address = typeof relay === "string" ? parseRelay(relay) : relay === null ? null : undefined;
    if (address !== undefined && !(typeof relay === "string" && address === null) && address !== (station.relay ?? null)) {
      try {
        const { relay: old, ...saved } = readStation(station.agentId);
        saveStation({ ...saved, ...(address ? { relay: address } : {}) });
      } catch { /* removed meanwhile, or the disk refuses: the session is still good */ }
    }
    return { token, expiresAt: now() + expiresInMs };
  }

  // Renewed 2 minutes before it ends. Requests at the same time share one renewal, and a failed one is not retried
  // in a loop: for a while the old session is used while it lasts, and then the request fails.
  async function session(agentId) {
    const station = readStation(agentId);
    if (station.state !== "active") throw clientError("STATION_NOT_ACTIVE");
    const entry = sessions.get(agentId) ?? { token: null, expiresAt: 0, renewing: null, failedAt: -Infinity };
    sessions.set(agentId, entry);
    const time = now();
    const valid = entry.token && time < entry.expiresAt;
    if (valid && time < entry.expiresAt - RENEW_BEFORE_MS) return entry.token;
    if (!entry.renewing && time - entry.failedAt < RETRY_AFTER_MS) {
      if (valid) return entry.token;
      throw clientError(entry.failedCode ?? "SESSION_FAILED");
    }
    if (!entry.renewing) {
      entry.renewing = openSession(station).then(fresh => {
        Object.assign(entry, fresh, { failedAt: -Infinity, failedCode: undefined });
        return fresh.token;
      }, error => {
        entry.failedAt = now();
        entry.failedCode = error?.code === "CLIENT_REVOKED" ? "CLIENT_REVOKED" : undefined;
        throw ["PIN_MISMATCH", "CERT_INVALID", "CLIENT_REVOKED"].includes(error?.code) ? error : clientError("SESSION_FAILED");
      }).finally(() => { entry.renewing = null; });
    }
    try {
      return await entry.renewing;
    } catch (error) {
      if (valid && now() < entry.expiresAt && !["PIN_MISMATCH", "CERT_INVALID", "CLIENT_REVOKED"].includes(error.code)) return entry.token;
      throw error;
    }
  }

  // The agent refused this session (it restarted, or the session was revoked): the next request opens a new one.
  // The refused request itself is not repeated, because the agent may have acted on part of it.
  function dropSession(agentId, token) {
    const entry = sessions.get(agentId);
    if (entry && entry.token === token) Object.assign(entry, { token: null, expiresAt: 0, failedAt: -Infinity });
  }

  async function open(agentId) {
    const station = readStation(agentId);
    const socket = await reach(station);
    socket.destroy();
    await session(agentId);
    return { agentId };
  }

  async function release(agentId) {
    let station;
    try { station = readStation(agentId); } catch (error) {
      // A removed station counts as released only once the agent has surely dropped the control; a damaged one never.
      return error?.code === "STATION_MISSING" && now() >= controlHeldUntil;
    }
    const token = await session(agentId);
    const socket = await reach(station);
    return new Promise(resolve => {
      const request = http.request({
        method: "POST", path: "/api/v2/control/release", createConnection: () => socket,
        headers: { Host: `${station.host}:${station.port}`, Authorization: `Bearer ${token}`, "Content-Length": 0, Connection: "close" }
      }, response => { response.resume(); resolve(response.statusCode === 200); });
      request.on("error", () => resolve(false));
      request.end();
    });
  }

  // One radio per client across agents: before a control order goes to another agent, the previous one must answer
  // 200 to its release. Anything else refuses the order.
  // The order itself stays in the queue until `done()` (its answer has ended), so a delayed order to the previous agent
  // can never reach it after another agent has taken over. A stuck order lets the queue go after COMMAND_HOLD_MS.
  function takeControl(agentId) {
    let finish;
    const finished = new Promise(resolve => { finish = resolve; });
    const step = controlQueue.then(async () => {
      if (controlAgent !== null && controlAgent !== agentId) {
        let released = false;
        try { released = await release(controlAgent); } catch { released = false; }
        if (!released) throw clientError("CONTROL_HELD");
      }
      controlAgent = agentId;
      saveControl();
    });
    controlQueue = step.then(() => new Promise(resolve => {
      const timer = setTimeout(resolve, COMMAND_HOLD_MS);
      timer.unref?.();
      finished.then(() => { clearTimeout(timer); resolve(); });
    }), () => {});
    return step.then(() => finish);
  }

  async function remove(agentId) {
    fileOf(agentId);
    if (iqBridge?.agentId === agentId) stopIqBridge();
    if (controlAgent === agentId) {
      let released = false;
      try { released = await release(agentId); } catch { released = false; }
      if (released) controlAgent = null;
      else controlHeldUntil = now() + CONTROL_EXPIRY_MS;
      saveControl();
    }
    sessions.delete(agentId);
    keys.remove(agentId);
    fs.rmSync(fileOf(agentId), { force: true });
  }

  // ---- proxy for the browser ----

  // `/remote-client/<agentId>/<rest>`; no dot segments, encoded dots, backslashes or full URLs.
  function splitPath(raw) {
    if (typeof raw !== "string" || !raw.startsWith("/remote-client/") || /\.\.|%2e|%5c|\\|\/\//i.test(raw)) return null;
    const match = /^\/remote-client\/(agt_[0-9a-f]{16})(\/[^?#]*)(?:\?([^#]*))?$/.exec(raw);
    return match ? { agentId: match[1], rest: match[2], query: match[3] ?? "" } : null;
  }

  function radioPath(parts, params) {
    const radios = params.getAll("radio");
    if (radios.length === 0) return parts.rest;
    if (radios.length !== 1 || !/^[A-Za-z0-9_-]{1,64}$/.test(radios[0])) return null;
    return parts.rest + "?radio=" + encodeURIComponent(radios[0]);
  }

  function localRequestAllowed(request, { needOrigin }) {
    const port = request.socket.localPort;
    const host = request.headers.host;
    if (host !== `127.0.0.1:${port}` && !(allowLocalhostOrigin && host === `localhost:${port}`)) return false;
    const origin = request.headers.origin;
    if (origin === undefined) return !needOrigin;
    return origin === `http://${host}`;
  }

  const send = (response, status, body) => {
    const text = JSON.stringify(body);
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text), "Cache-Control": "no-store" });
    response.end(text);
  };

  function readBody(request, limit = REQUEST_LIMIT) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      const tooLarge = () => reject(Object.assign(new Error("too large"), { status: 413 }));
      if (Number(request.headers["content-length"]) > limit) { request.resume(); tooLarge(); return; }
      request.on("data", chunk => {
        if (size > limit) return;
        size += chunk.length;
        if (size > limit) { chunks.length = 0; tooLarge(); return; }
        chunks.push(chunk);
      });
      request.on("end", () => resolve(Buffer.concat(chunks)));
      request.on("error", reject);
    });
  }

  // Stops never wait for another agent. The rotor and the accessories take {operation:"stop"} and {command:"stop"}.
  const isStop = (route, command) => {
    if (!command || typeof command !== "object") return false;
    if (route === "POST /api/rotor") return command.operation === "stop";
    if (route === "POST /api/devices/cmd") return command.command === "stop";
    return (command.cmd === "ptt" && command.value === false) || (command.cmd === "amp" && command.value === "standby") || command.cmd === "cwstop";
  };

  // `localKey(request)` tells whether the request carries this run's local key.
  async function proxy(request, response, { localKey }) {
    const parts = splitPath(request.url);
    if (!parts || !localRequestAllowed(request, { needOrigin: request.method !== "GET" })) { send(response, 403, { error: "Not allowed" }); return; }
    const route = `${request.method} ${parts.rest}`;
    if (!PROXY_ROUTES.has(route)) { send(response, 404, { error: "Not found" }); return; }
    const params = new URLSearchParams(parts.query);
    const isEvents = route === "GET /api/events";
    let supplied = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
    if (isEvents && request.headers.authorization === undefined && params.getAll("token").length === 1) supplied = params.get("token");
    if (!localKey(supplied)) { send(response, 403, { error: "Not allowed" }); return; }

    let upstreamPath = radioPath(parts, params);
    // A settings read names its item; only that parameter, checked, goes along with the radio.
    if (upstreamPath && route === "GET /api/settings/value") {
      const id = params.get("id") || "";
      upstreamPath = /^[A-Za-z0-9:_.|[\]-]{1,80}$/.test(id) ? `${upstreamPath}${upstreamPath.includes("?") ? "&" : "?"}id=${encodeURIComponent(id)}` : null;
    }
    if (!upstreamPath) { send(response, 400, { error: "Invalid radio" }); return; }

    let body = Buffer.alloc(0);
    try { if (request.method !== "GET") body = await readBody(request, route === "POST /api/qso/import" ? IMPORT_LIMIT_BYTES : REQUEST_LIMIT); } catch (error) { send(response, error.status || 400, { error: "Invalid body" }); return; }
    let command = null;
    if (CONTROL_ROUTES.has(route)) { try { command = JSON.parse(body.toString("utf8")); } catch { /* the agent refuses it */ } }

    let station;
    let token;
    try {
      station = readStation(parts.agentId);
      if (CONTROL_ROUTES.has(route) && !isStop(route, command)) {
        const done = await takeControl(parts.agentId);
        if (response.destroyed || response.writableEnded) done(); else response.on("close", done);
      }
      token = await session(parts.agentId);
    } catch (error) {
      const status = error?.code === "CONTROL_HELD" ? 409 : error?.code === "STATION_MISSING" ? 404 : 502;
      send(response, status, { error: MESSAGES[error?.code] ?? "Agent not available", code: error?.code ?? "AGENT_UNAVAILABLE" });
      return;
    }

    let socket;
    try { socket = await reach(station); } catch (error) {
      send(response, 502, { error: MESSAGES[error.code] ?? "Agent not available", code: error.code });
      return;
    }
    // The browser may have gone while the session or the connection was opening: nothing is sent for it then.
    if (response.destroyed || response.writableEnded) { socket.destroy(); return; }
    // Only these headers go to the agent: no cookies, no local key, and the session only in Authorization.
    const headers = { Host: `${station.host}:${station.port}`, Authorization: `Bearer ${token}`, Connection: "close" };
    for (const name of ["accept", "content-type", "last-event-id"]) if (typeof request.headers[name] === "string") headers[name] = request.headers[name];
    if (request.method !== "GET") headers["Content-Length"] = body.length;
    const upstream = http.request({ method: request.method, path: upstreamPath, headers, createConnection: () => socket }, reply => {
      if (reply.statusCode >= 300 && reply.statusCode < 400) { reply.destroy(); send(response, 502, { error: "The agent tried to redirect" }); return; }
      if (reply.statusCode === 401) dropSession(parts.agentId, token);
      if (route === "POST /api/v2/control/release" && reply.statusCode === 200 && controlAgent === parts.agentId) { controlAgent = null; saveControl(); }
      // No Set-Cookie, Location or anything else from the agent reaches the browser.
      const out = { "Cache-Control": "no-store" };
      if (typeof reply.headers["content-type"] === "string") out["Content-Type"] = reply.headers["content-type"];
      response.writeHead(reply.statusCode, out);
      reply.pipe(response);
      reply.on("error", () => response.destroy());
    });
    // If the browser goes, the agent's connection goes too.
    response.on("close", () => { upstream.destroy(); socket.destroy(); });
    upstream.on("error", () => { if (!response.headersSent) send(response, 502, { error: "Agent not available" }); else response.destroy(); });
    upstream.end(body);
  }

  // Audio: the browser offers `radicodex-v2` and `auth.<local key>`; the agent gets `auth.<session>`. Frames pass
  // through unchanged; nothing is created or repeated here.
  async function proxyUpgrade(request, socket, head, { localKey }) {
    socket.on("error", () => {});
    const refuse = status => socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () => socket.destroy());
    const parts = splitPath(request.url);
    if (!parts || parts.rest !== "/api/audio" || request.method !== "GET" || !localRequestAllowed(request, { needOrigin: true })) { refuse(403); return; }
    const params = new URLSearchParams(parts.query);
    const upstreamPath = radioPath(parts, params);
    if (!upstreamPath || [...params.keys()].some(key => key !== "radio")) { refuse(403); return; }
    const lines = request.headersDistinct["sec-websocket-protocol"] || [];
    const offered = lines.length === 1 ? lines[0].split(",").map(item => item.trim()) : [];
    const credential = offered.find(item => item.startsWith("auth."));
    const wsKey = request.headers["sec-websocket-key"];
    if (offered.length !== 2 || !offered.includes(PROTOCOL) || !credential || !localKey(credential.slice(5)) ||
      typeof wsKey !== "string" || !/^[A-Za-z0-9+/]{22}==$/.test(wsKey) || request.headers["sec-websocket-version"] !== "13") { refuse(403); return; }
    let station;
    let token;
    let agent;
    try {
      station = readStation(parts.agentId);
      token = await session(parts.agentId);
      agent = await reach(station);
    } catch { refuse(502); return; }
    // The browser may have gone while the session or the connection was opening: nothing is sent for it then.
    if (socket.destroyed) { agent.destroy(); return; }
    socket.on("close", () => agent.destroy());
    agent.on("close", () => socket.destroy());
    agent.write([
      `GET ${upstreamPath} HTTP/1.1`, `Host: ${station.host}:${station.port}`, "Upgrade: websocket", "Connection: Upgrade",
      "Sec-WebSocket-Version: 13", `Sec-WebSocket-Key: ${wsKey}`, `Sec-WebSocket-Protocol: ${PROTOCOL}, auth.${token}`, "", ""
    ].join("\r\n"));
    let buffered = Buffer.alloc(0);
    const onData = chunk => {
      buffered = Buffer.concat([buffered, chunk]);
      const end = buffered.indexOf("\r\n\r\n");
      if (end < 0) { if (buffered.length > 8192) { agent.destroy(); refuse(502); } return; }
      agent.off("data", onData);
      const headLines = buffered.subarray(0, end).toString("latin1").split("\r\n");
      const rest = buffered.subarray(end + 4);
      const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(headLines[0])?.[1]);
      const fields = new Map(headLines.slice(1).map(line => { const at = line.indexOf(":"); return [line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim()]; }));
      if (status === 401) dropSession(parts.agentId, token);
      if (status !== 101) { agent.destroy(); refuse([401, 403, 429].includes(status) ? status : 502); return; }
      const accept = fields.get("sec-websocket-accept");
      const expected = crypto.createHash("sha1").update(`${wsKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      if (accept !== expected || fields.get("sec-websocket-protocol") !== PROTOCOL) { agent.destroy(); refuse(502); return; }
      socket.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${accept}`, `Sec-WebSocket-Protocol: ${PROTOCOL}`, "", ""].join("\r\n"));
      if (rest.length) socket.write(rest);
      if (head?.length) agent.write(head);
      agent.pipe(socket);
      socket.pipe(agent);
    };
    agent.on("data", onData);
  }

  let iqBridge = null;
  function stopIqBridge() {
    if (!iqBridge) return;
    iqBridge.listener.close();
    iqBridge.local?.destroy();
    iqBridge = null;
  }

  async function startIqBridge(agentId, radio, mode) {
    if (typeof radio !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(radio) || (mode !== "rtl0" && mode !== "sdrpp")) {
      throw Object.assign(new Error("Radio o protocolo I/Q no valido."), { status: 400 });
    }
    const station = readStation(agentId);
    await session(agentId);
    stopIqBridge();
    const bridge = { agentId, local: null, listener: null };
    const listener = net.createServer({ pauseOnConnect: true }, async local => {
      if (bridge.local) { local.destroy(); return; }
      bridge.local = local;
      local.on("error", () => {});
      let remote;
      let upstream;
      local.once("close", () => { bridge.local = null; upstream?.destroy(); remote?.destroy(); });
      try {
        const token = await session(agentId);
        remote = await reach(station);
        if (local.destroyed) { remote.destroy(); return; }
        upstream = http.request({
          path: `/api/iq?radio=${encodeURIComponent(radio)}&mode=${mode}`,
          headers: { Host: `${station.host}:${station.port}`, Authorization: `Bearer ${token}`, Connection: "Upgrade", Upgrade: "radicodex-iq" },
          createConnection: () => remote
        });
        upstream.once("error", () => local.destroy());
        upstream.once("response", response => { response.destroy(); local.destroy(); });
        upstream.once("upgrade", (response, socket, head) => {
          if (response.statusCode !== 101 || response.headers.upgrade !== "radicodex-iq") { local.destroy(); return; }
          socket.setTimeout(0);
          socket.on("error", () => local.destroy());
          socket.once("close", () => local.destroy());
          if (head.length) local.write(head);
          socket.pipe(local);
          if (mode === "sdrpp") local.pipe(socket); else local.resume();
        });
        upstream.setTimeout(CONNECT_TIMEOUT_MS, () => local.destroy());
        upstream.end();
      } catch { local.destroy(); }
    });
    bridge.listener = listener;
    iqBridge = bridge;
    await new Promise((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(0, "127.0.0.1", resolve);
    }).catch(error => { if (iqBridge === bridge) stopIqBridge(); throw error; });
    if (iqBridge !== bridge) { listener.close(); throw Object.assign(new Error("Puente reemplazado."), { status: 409 }); }
    listener.unref();
    return { host: "127.0.0.1", port: listener.address().port };
  }

  return { startIqBridge, stopIqBridge, parseLink: text => parseLink(text, { allowLoopback }), enroll, enrollState, list, updateAddress, remove, open, session, release, proxy, proxyUpgrade, controlAgent: () => controlAgent };
}

module.exports = { createRemoteClient, connectPinned, connectViaRelay, parseLink, parseRelay, validHost, PROXY_ROUTES, RENEW_BEFORE_MS, RETRY_AFTER_MS };
