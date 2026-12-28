"use strict";
// Supervisor for the multi-radio central: one internal agent child (remote-radio-agent.cjs) per radio, each with its own
// rigctld on a free loopback port. The supervisor only forks, watches, restarts and relays; it never builds a rigctld
// command line, never reads keys and has no TX path: send() relays exactly what it is given.
const fs = require("node:fs");
const crypto = require("node:crypto");
const net = require("node:net");
const path = require("node:path");
const { Transform } = require("node:stream");
const childProcess = require("node:child_process");
const { performance } = require("node:perf_hooks");
const { normalizeSetConf, parseExternalEndpoint, externalEndpointError } = require("./remote-radio-agent.cjs");
const trusdx = require("./trusdx-broker.cjs");
const https = require("node:https");
const tls = require("node:tls");
const { createRelayLink } = require("./remote-relay-link.cjs");
const http = require("node:http");
const foxsdr = require("./remote-foxsdr.cjs");
const { createDxService } = require("./remote-dxcluster.cjs");
const sdrangel = require("./remote-sdrangel.cjs");
const { PROFILE: SDR_PROFILE } = require("./remote-sdr-radio.cjs");
const os = require("node:os");
const { isValidPort, SERIAL_BAUDS } = require("./remote-station.cjs");
const { createAccessStore } = require("./remote-access.cjs");
const { renameWithRetry, writeAtomic } = require("./remote-files.cjs");
const { releasePttDirect } = require("./remote-ptt-release.cjs");
const accessBackup = require("./remote-access-backup.cjs");
const { createAuth } = require("./remote-auth.cjs");
const { selectLan, inSubnet, createAddressLimiter, createConnectionGuard } = require("./remote-lan.cjs");
const remoteTls = require("./remote-tls.cjs");
const { createLeaseIssuer } = require("./remote-lease.cjs");
const { createControlTable } = require("./remote-control.cjs");
const { createTurns } = require("./remote-turns.cjs");
const { createMdns } = require("./remote-mdns.cjs");
const { groupsOf, createGroupTx } = require("./remote-resources.cjs");
const { txPermit: evaluateTxPermit } = require("./remote-txpermit.cjs");
const { loadCaps } = require("./remote-hamlib-caps.cjs");
const { onLocalTx } = require("./remote-priority.cjs");
const { CENTRAL_ROUTES, V2_PUBLIC_FIELDS } = require("./remote-v2-routes.cjs");
const radioSettings = require("./radio-settings.cjs");
const { createQslService, createQsoStore, IMPORT_LIMIT_BYTES } = require("./remote-qsl.cjs");
const { createMemoryStore, CwError } = require("./remote-cw.cjs");
const { isMode: isFtxMode } = require("./remote-ftx.cjs");
const ftxTx = require("./remote-ftx-tx.cjs");
const remoteWs = require("./remote-ws.cjs");
const { findRadio } = require("./remote-catalog.cjs");
const { createRotor, RotorError } = require("./remote-rotor.cjs");
const preflight = require("./remote-preflight.cjs");
const { createPreflightStore } = require("./remote-preflight-store.cjs");
const { opusTone } = require("./remote-preflight-tone.cjs");
const { BAND_PLAN, bandOf } = require("./remote-ops.cjs");
const { NATIVE: cwNative } = require("./remote-cw.cjs");
const { PROFILE: QMX_PROFILE } = require("./remote-qmx.cjs");

// SDRangel Spectrum Server, 36-byte little-endian header followed by Float32 power bins.
function parseSdrangelSpectrum(bytes, offsetHz = 0) {
  const b = Buffer.from(bytes);
  if (b.length < 36 || b.length > 36 + 32768 * 4) return null;
  const sourceCenter = Number(b.readBigInt64LE(0));
  if (!Number.isSafeInteger(sourceCenter) || sourceCenter < 0 || !Number.isSafeInteger(offsetHz)) return null;
  const center = sourceCenter + offsetHz;
  const size = b.readUInt32LE(24);
  const span = b.readUInt32LE(28);
  const flags = b.readUInt32LE(32);
  if (!Number.isSafeInteger(center) || center < span / 2 || center + span / 2 > Number.MAX_SAFE_INTEGER || !span || size < 2 || b.length !== 36 + size * 4 || (flags & ~5)) return null; // 1: linear, 4: upper sideband, set by default and only meaningful with 2 (SSB)
  const bins = Math.min(size, 1024);
  const levels = Array.from({ length: bins }, (_, i) => {
    let peak = -160;
    for (let j = Math.floor(i * size / bins); j < Math.floor((i + 1) * size / bins); j++) {
      const value = b.readFloatLE(36 + j * 4);
      const db = flags & 1 ? 10 * Math.log10(value) : value;
      if (Number.isFinite(db)) peak = Math.max(peak, Math.min(20, db));
    }
    return peak;
  });
  return { startHz: center - span / 2, endHz: center + span / 2, levels };
}

const PID_FILE = "remote-central.pids.json";
const LOCK_FILE = "remote-central.lock";
const STATE_FILE = "remote-central-state.json";

// A Set that reports real changes, so the central can persist them.
class ChangeSet extends Set {
  constructor(onChange) { super(); this.onChange = onChange; }
  add(value) { const had = this.has(value); super.add(value); if (!had) this.onChange(); return this; }
  delete(value) { const had = super.delete(value); if (had) this.onChange(); return had; }
  restore(value) { super.add(value); }
}
const LEGACY_PORTS = Object.freeze([4532, 4533]);
const RADIO_ID = /^[A-Za-z0-9_-]{1,64}$/;
const STATE_NAME = /^[a-z][a-z-]{0,19}$/;
const AGENT_LOG_PER_SECOND = 20;
const AGENT_LOG_SECRET = /token|secret|\bpin\b|passw|clave|\bkey\b|bearer|authorization|invit|c[oó]digo|credential/i;
const PORT_ATTEMPTS = 5;
const AUDIO_AUTH_MS = 5000;
const AUDIO_MAX_CLIENTS = 64;
const AUDIO_BACKLOG_BYTES = 4 * 1024;

function listenProbe() {
  return new Promise((resolve, reject) => {
    const server = net.createServer(); // not unref(): it is the only handle while start() awaits the port
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Asks the OS for a free port on 127.0.0.1 and closes it again. Ports of the old mode, reserved ports (administration,
// client) and ports already given to another radio are discarded; after 5 attempts it gives up.
async function pickFreePort({ reserved = [], taken = [], attempts = PORT_ATTEMPTS, probe = listenProbe } = {}) {
  const refused = new Set([...LEGACY_PORTS, ...reserved, ...taken]);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let port;
    try { port = await probe(); } catch { continue; }
    if (Number.isInteger(port) && port >= 1024 && port <= 65535 && !refused.has(port)) return port;
  }
  throw new Error("No se ha encontrado un puerto libre para la radio.");
}

// Only a process whose command line matches exactly what this supervisor spawned may ever be killed from the PID file:
// our agent (remote-radio-agent.cjs with this config dir and radio id) or its rigctld (loopback, this entry's port).
const tokenize = text => [...text.matchAll(/"([^"]*)"|(\S+)/g)].map(match => match[1] ?? match[2]);
const baseName = token => token.split(/[\\/]/).pop();
const valueAfter = (tokens, flag) => { const index = tokens.indexOf(flag); return index >= 0 ? tokens[index + 1] : undefined; };

function normalizeDir(dir, platform) {
  const flavour = platform === "win32" ? path.win32 : path.posix;
  const clean = flavour.normalize(String(dir)).replace(/[\\/]+$/, "");
  return platform === "win32" ? clean.toLowerCase() : clean;
}

function ownsProcess(commandLine, entry, platform = process.platform) {
  if (typeof commandLine !== "string" || !commandLine || !entry || typeof entry !== "object") return false;
  if (typeof entry.configDir !== "string" || !entry.configDir || !RADIO_ID.test(entry.radioId ?? "")) return false;
  const tokens = tokenize(commandLine);
  if (entry.kind === "agent") {
    if (!tokens.some(token => baseName(token).toLowerCase() === "remote-radio-agent.cjs")) return false;
    const dir = valueAfter(tokens, "--config-dir");
    return valueAfter(tokens, "--radio-id") === entry.radioId && typeof dir === "string" && dir !== "" && normalizeDir(dir, platform) === normalizeDir(entry.configDir, platform);
  }
  if (entry.kind === "rigctld") {
    if (!Number.isInteger(entry.port) || entry.port < 1024 || !tokens.length || !/^rigctld(\.exe)?$/i.test(baseName(tokens[0]))) return false;
    return valueAfter(tokens, "-T") === "127.0.0.1" && valueAfter(tokens, "-t") === String(entry.port);
  }
  return false;
}

const run = (file, args) => new Promise(resolve => {
  childProcess.execFile(file, args, { windowsHide: true, timeout: 5000, shell: false }, (error, stdout) => resolve(error ? null : String(stdout).trim() || null));
});

// Fixed arguments only; the PID is a validated integer. null means "could not be checked": the caller must not kill.
// Platform and I/O are injectable so tests can feed canned output instead of looking up real processes.
function createDescribeProcess({ platform = process.platform, exec = run, readFile = file => fs.readFileSync(file, "utf8") } = {}) {
  return async function describe(pid) {
    if (!Number.isSafeInteger(pid) || pid <= 1) return null;
    try {
      if (platform === "win32") {
        const powershell = `${process.env.SystemRoot || "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
        const output = await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", `Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object CommandLine | ConvertTo-Json -Compress`]);
        const commandLine = output ? JSON.parse(output)?.CommandLine : null;
        return typeof commandLine === "string" && commandLine.trim() ? commandLine.trim() : null;
      }
      if (platform === "linux") return readFile(`/proc/${pid}/cmdline`).replace(/\0/g, " ").trim() || null;
      return await exec("ps", ["-p", String(pid), "-o", "command="]);
    } catch { return null; }
  };
}

const describeProcess = createDescribeProcess();

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; }
}

function killPid(pid, signal) {
  try { process.kill(pid, signal); } catch { /* already gone */ }
}

function validateRadios(radios) {
  if (!Array.isArray(radios) || radios.length === 0) throw new Error("Faltan las radios del supervisor.");
  const seen = new Set();
  const endpoints = new Set();
  return radios.map(radio => {
    if (!radio || typeof radio !== "object" || !RADIO_ID.test(radio.id ?? "") || seen.has(radio.id)) throw new Error("Radio del supervisor no válida.");
    seen.add(radio.id);
    const profile = typeof radio.profile === "string" ? { profile: radio.profile } : {};
    if (radio.rtlIqPort !== undefined) {
      if (!Number.isInteger(radio.rtlIqPort) || radio.rtlIqPort < 1024 || radio.rtlIqPort > 65535) throw new Error("Puerto I/Q no válido.");
      profile.rtlIqPort = radio.rtlIqPort;
    }
    if (radio.sdrppServer === true) profile.sdrppServer = true;
    if (radio.sdrangelRfOffsetHz !== undefined) {
      const offset = radio.sdrangelRfOffsetHz;
      if (!Number.isSafeInteger(offset) || Math.abs(offset) > 100_000_000_000) throw new Error("Desplazamiento RF no válido.");
      profile.sdrangelRfOffsetHz = offset;
    }
    if (radio.sdrangelSpectrumPort !== undefined) {
      const port = radio.sdrangelSpectrumPort;
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Puerto de espectro SDRangel no válido.");
      profile.sdrangelSpectrumPort = port;
    }
    const present = key => radio[key] !== undefined && radio[key] !== null;
    if (present("external")) {
      if (["model", "path", "baud", "setConf"].some(present)) throw new Error(`Radio ${radio.id}: es serie o externa, no ambas.`);
      const endpoint = parseExternalEndpoint(radio.external);
      if (endpoint === null) throw new Error(`Radio ${radio.id}: ${externalEndpointError(radio.external)}`);
      const key = `${endpoint.host.toLowerCase()}:${endpoint.port}`;
      if (endpoints.has(key)) throw new Error(`Radio ${radio.id}: la dirección externa ya la usa otra radio.`);
      endpoints.add(key);
      return { id: radio.id, external: `${endpoint.host}:${endpoint.port}`, ...profile, ...audioInputOf(radio), ...audioOutputOf(radio) };
    }
    let setConf = null;
    if (radio.setConf !== undefined && radio.setConf !== null) {
      setConf = normalizeSetConf(radio.setConf);
      if (setConf === null) throw new Error(`Radio ${radio.id}: setConf no válido.`);
    }
    if (!Number.isInteger(radio.model) || radio.model <= 0) throw new Error(`Radio ${radio.id}: modelo no válido.`);
    if (!isValidPort(radio.path)) throw new Error(`Radio ${radio.id}: puerto serie no válido.`);
    if (radio.baud !== undefined && radio.baud !== null && !SERIAL_BAUDS.has(radio.baud)) throw new Error(`Radio ${radio.id}: velocidad no válida.`);
    return { id: radio.id, model: radio.model, path: radio.path, baud: radio.baud || null, setConf, ...profile, ...audioInputOf(radio), ...audioOutputOf(radio) };
  });
}

// Optional RX capture device of a radio; it only ever feeds receive audio.
function audioInputOf(radio) {
  if (radio.audioInput === undefined || radio.audioInput === null) return {};
  const device = radio.audioInput;
  if (typeof device !== "string" || device.length < 1 || device.length > 128 || /[\u0000-\u001f\u007f"'`]/.test(device)) throw new Error(`Radio ${radio.id}: dispositivo de audio no válido.`);
  return { audioInput: device };
}

// Optional TX playback device of a radio (voice and digital audio go out through it).
function audioOutputOf(radio) {
  if (radio.audioOutput === undefined || radio.audioOutput === null) return {};
  const device = radio.audioOutput;
  if (typeof device !== "string" || device.length < 1 || device.length > 128 || /[\u0000-\u001f\u007f"'`]/.test(device)) throw new Error(`Radio ${radio.id}: dispositivo de salida de audio no válido.`);
  return { audioOutput: device };
}

function createSupervisor({
  radios, fork = childProcess.fork, log = () => {}, configDir, reservedPorts = [], pickFreePort: pickPort = pickFreePort, remoteActivity = () => false,
  isAlive: alive = isAlive, describeProcess: describe = describeProcess, killPid: kill = killPid,
  releasePtt = releasePttDirect, onPttUnconfirmed = () => {}, releaseCableMs = 4000,
  agentPath = path.join(__dirname, "remote-radio-agent.cjs"), backoffMinMs = 1000, backoffMaxMs = 30_000,
  hungMs = 1500, idleHungMs = 5000, startupMs = 5000, stopGraceMs = 6000, stopExitMs = 2000, leftoverGraceMs = 3000, leftoverWaitMs = 5000, now = () => performance.now()
}) {
  if (typeof configDir !== "string" || !configDir) throw new Error("Falta la carpeta de configuración.");
  const configs = validateRadios(radios);
  const pidFile = path.join(configDir, PID_FILE);
  const lockFile = path.join(configDir, LOCK_FILE);
  let hasLock = false;
  const records = new Map(configs.map(cfg => [cfg.id, {
    cfg, child: null, state: "offline", port: null, failures: 0, timer: null, watchdog: null, startedAt: 0, lastMsgAt: 0, seen: false, stopping: false, gone: Promise.resolve()
  }]));
  const stateListeners = new Set();
  const messageListeners = new Set();
  const usedPorts = new Set();
  let entries = [];
  let stopped = true;

  // Awaited timers stay referenced: an unref'd one lets the process exit mid start()/stop() once nothing else is alive.
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const within = (promise, ms) => {
    let timer;
    return Promise.race([promise.then(() => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), ms); })]).finally(() => clearTimeout(timer));
  };

  function loadEntries() {
    try {
      const data = JSON.parse(fs.readFileSync(pidFile, "utf8"));
      const list = Array.isArray(data?.entries) ? data.entries : [];
      return list.filter(entry => entry && Number.isSafeInteger(entry.pid) && entry.pid > 1 && (entry.kind === "agent" || entry.kind === "rigctld") && RADIO_ID.test(entry.radioId ?? ""))
        .map(entry => ({
          pid: entry.pid, kind: entry.kind, radioId: entry.radioId,
          configDir: typeof entry.configDir === "string" ? entry.configDir : null, port: Number.isInteger(entry.port) ? entry.port : null
        }));
    } catch (error) {
      if (error.code !== "ENOENT") log("El archivo de procesos del central no es válido; se ignora.");
      return [];
    }
  }

  function saveEntries() {
    const temp = `${pidFile}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(temp, `${JSON.stringify({ version: 1, entries }, null, 2)}\n`, { mode: 0o600 });
      renameWithRetry(fs, temp, pidFile);
      try { fs.chmodSync(pidFile, 0o600); } catch { /* not supported on every platform */ }
    } catch {
      try { fs.rmSync(temp, { force: true }); } catch { /* nothing to clean */ }
      log("No se ha podido guardar el archivo de procesos del central.");
    }
  }

  const dropEntry = pid => { entries = entries.filter(entry => entry.pid !== pid); saveEntries(); };

  // PTT off over loopback (or the external endpoint) right before an agent is SIGKILLed; the kill happens whatever the result.
  // An unconfirmed release may leave the radio keyed, so the radio gets blocked until the administrator unlocks it.
  async function releaseBeforeKill(radioId, port, { block = true } = {}) {
    const cfg = records.get(radioId)?.cfg;
    const endpoint = cfg?.external ? parseExternalEndpoint(cfg.external) : (Number.isInteger(port) ? { host: "127.0.0.1", port } : null);
    if (!endpoint) return;
    let confirmed = false;
    try { confirmed = (await releasePtt({ host: endpoint.host, port: endpoint.port })) === true; } catch { /* treated as unconfirmed */ }
    if (confirmed) { log(`PTT apagado y confirmado antes de cerrar el agente de la radio ${radioId}.`); return; }
    if (!block) { log(`No se ha podido confirmar el PTT apagado tras la caída del agente de la radio ${radioId}.`); return; }
    log(`No se ha confirmado el PTT apagado antes de cerrar el agente de la radio ${radioId}: la radio queda bloqueada.`);
    try { onPttUnconfirmed(radioId); } catch { /* the kill must go on */ }
  }

  // A (tr)uSDX with its sound on the USB cable is only reachable through its agent, so once that is gone its port is free
  // and a short process orders receive. Never when the agent last said the radio was idle, or said nothing: it may be in use in person.
  function releaseCable({ cfg, idleRx, seen }) {
    if (cfg.profile !== trusdx.PROFILE || ![cfg.audioInput, cfg.audioOutput].includes(trusdx.DEVICE) || idleRx || !seen) return Promise.resolve();
    return new Promise(resolve => {
      let helper;
      const end = ok => {
        clearTimeout(timer);
        log(ok ? `Orden de recepción enviada por el puerto de la radio ${cfg.id}.` : `No se ha podido ordenar recepción a la radio ${cfg.id} por su puerto: comprueba que no está transmitiendo.`);
        resolve();
      };
      const timer = setTimeout(() => { try { helper?.kill("SIGKILL"); } catch { /* already gone */ } end(false); }, releaseCableMs);
      try {
        helper = fork(path.join(__dirname, "trusdx-broker.cjs"), ["--release", cfg.path], { stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true, execArgv: [] });
        helper.once("error", () => end(false));
        helper.once("exit", code => end(code === 0));
      } catch { end(false); }
    });
  }

  async function waitGone(pid, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (!await alive(pid)) return true;
      await sleep(25);
    }
    return !await alive(pid);
  }

  // Closes what a previous central left behind. Returns false while any old process may still hold a radio.
  // Every kill is preceded by a fresh lookup of the live command line; anything that is not exactly ours is dropped.
  async function clearLeftovers(radioId) {
    let clear = true;
    const verify = async entry => {
      const commandLine = await describe(entry.pid);
      if (commandLine === null) { log(`No se puede comprobar el proceso heredado de la radio ${entry.radioId}; no se toca y la radio no arranca.`); clear = false; return "unknown"; }
      if (!ownsProcess(commandLine, entry)) { log(`El proceso ${entry.pid} de la radio ${entry.radioId} no es el que se lanzó; se descarta sin tocarlo.`); dropEntry(entry.pid); return "foreign"; }
      return "ours";
    };
    for (const entry of entries.filter(item => radioId === null || item.radioId === radioId)) {
      if (!await alive(entry.pid)) { dropEntry(entry.pid); continue; }
      if (await verify(entry) !== "ours") continue;
      // Its IPC is gone, so it releases the PTT and stops its rigctld by itself; the kill is only the fallback.
      // An orphaned rigctld has no such channel and holds the serial port, so it is killed right away.
      if (entry.kind === "agent" && await waitGone(entry.pid, leftoverGraceMs)) { dropEntry(entry.pid); continue; }
      if (!await alive(entry.pid)) { dropEntry(entry.pid); continue; }
      if (await verify(entry) !== "ours") continue;
      await releaseBeforeKill(entry.radioId, entry.port);
      kill(entry.pid, "SIGKILL");
      if (!await waitGone(entry.pid, leftoverWaitMs)) { log(`El proceso anterior de la radio ${entry.radioId} no termina; la radio no arranca.`); clear = false; continue; }
      dropEntry(entry.pid);
    }
    return clear;
  }

  function setState(record, next, message) {
    if (record.state === next) return;
    record.state = next;
    for (const listener of [...stateListeners]) { try { listener(record.cfg.id, next, message); } catch { /* a listener must not break supervision */ } }
  }

  function retryLater(record) {
    if (stopped) return;
    record.failures += 1;
    const delay = Math.min(backoffMaxMs, backoffMinMs * 2 ** (record.failures - 1));
    record.timer = setTimeout(() => launch(record), delay);
    record.timer.unref?.();
  }

  // One line per event from a radio agent; anything that looks like a secret is dropped and the flow is capped.
  function forwardAgentLog(record, line) {
    if (typeof line !== "string") return;
    const time = now();
    if (!record.logWindow || time - record.logWindow >= 1000) { record.logWindow = time; record.logCount = 0; }
    if (++record.logCount > AGENT_LOG_PER_SECOND) return;
    const text = line.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 300);
    if (!text || AGENT_LOG_SECRET.test(text)) return;
    log(`[agent ${record.cfg.id}] ${text}`);
  }

  function onMessage(record, message) {
    if (!message || typeof message !== "object") return;
    record.lastMsgAt = now();
    record.seen = true;
    // An idle-RX state can have been composed before the child handled the latest order, so one arriving within hungMs of an order is not trusted.
    if (message.type === "state") record.idleRx = message.state === "rx" && message.ptt === false && message.agentTx === false && !(record.lastOrderAt !== undefined && record.lastMsgAt - record.lastOrderAt < hungMs);
    if (message.type === "rigctld") {
      if (!record.cfg.external && Number.isSafeInteger(message.pid) && message.pid > 1) {
        entries = entries.filter(entry => !(entry.kind === "rigctld" && entry.radioId === record.cfg.id));
        entries.push({ pid: message.pid, kind: "rigctld", radioId: record.cfg.id, configDir, port: record.port });
        saveEntries();
      }
      return;
    }
    if (message.type === "log") { forwardAgentLog(record, message.line); return; }
    if (message.type === "state" && typeof message.state === "string" && STATE_NAME.test(message.state)) setState(record, message.state, message);
    for (const listener of [...messageListeners]) { try { listener(record.cfg.id, message); } catch { /* ignore */ } }
  }

  async function launch(record) {
    record.timer = null;
    if (stopped) return;
    if (!await clearLeftovers(record.cfg.id)) { retryLater(record); return; }
    if (stopped) return;
    let port = null;
    const { cfg } = record;
    // An external rigctld (e.g. wfview's) is not ours: no port is picked for it and nothing of it is ever recorded or killed.
    if (!cfg.external) {
      try { port = await pickPort({ reserved: reservedPorts, taken: [...usedPorts] }); } catch (error) { log(error.message); retryLater(record); return; }
      if (stopped) return;
    }
    const args = cfg.external
      ? ["--radio-id", cfg.id, "--config-dir", configDir, "--rigctld-external", cfg.external]
      : ["--radio-id", cfg.id, "--config-dir", configDir, "--rigctld-port", String(port), "--rigctld-model", String(cfg.model), "--rigctld-device", cfg.path];
    if (cfg.profile) args.push("--radio-model", cfg.profile);
    if (cfg.baud) args.push("--rigctld-baud", String(cfg.baud));
    if (cfg.setConf) args.push("--rigctld-set-conf", cfg.setConf);
    if (cfg.audioInput) args.push("--audio-input", cfg.audioInput);
    if (cfg.audioOutput) args.push("--audio-output", cfg.audioOutput);
    if (cfg.accessories) args.push("--accessories", JSON.stringify(cfg.accessories));
    // Tells the new child it may send the PTT stop at startup; without it a PTT that is on is taken for in-person TX.
    if (remoteActivity(cfg.id)) args.push("--remote-activity", "1");
    let child;
    try {
      child = fork(agentPath, args, { serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true, execArgv: [] });
    } catch {
      log(`No se ha podido iniciar el agente de la radio ${cfg.id}.`);
      retryLater(record);
      return;
    }
    record.child = child;
    record.port = port;
    record.startedAt = now();
    record.lastMsgAt = record.startedAt;
    record.seen = false;
    record.idleRx = false;
    record.stopping = false;
    if (port !== null) usedPorts.add(port);
    let release;
    record.gone = new Promise(resolve => { release = resolve; });
    if (Number.isSafeInteger(child.pid)) { entries.push({ pid: child.pid, kind: "agent", radioId: cfg.id, configDir, port }); saveEntries(); }
    setState(record, "unknown");

    let hungLogged = false;
    let releasingHung = false;
    const tick = Math.max(10, Math.min(50, Math.floor(hungMs / 20)));
    let lastTick = now();
    record.watchdog = setInterval(() => {
      const time = now();
      const stalled = time - lastTick > tick * 4;
      lastTick = time;
      // Timers run before the IPC messages queued meanwhile: after a stall of this very process the silence is not the child's, so it is judged again at the next tick.
      if (stalled && !hungLogged) return;
      // Only an idle radio in RX gets the longer silence; keyed, unknown or stopping radios keep hungMs.
      const limit = !record.seen ? startupMs : record.idleRx ? Math.max(hungMs, idleHungMs) : hungMs;
      if (record.stopping || releasingHung || time - record.lastMsgAt <= limit) return;
      if (hungLogged) { try { child.kill("SIGKILL"); } catch { /* already gone */ } return; }
      log(`El agente de la radio ${cfg.id} no responde: se cierra y se reinicia.`);
      hungLogged = true;
      setState(record, "offline");
      // The PTT is released out of process once per hang, then the agent is killed whatever the result.
      releasingHung = true;
      releaseBeforeKill(cfg.id, port).catch(() => {}).finally(() => {
        releasingHung = false;
        try { child.kill("SIGKILL"); } catch { /* already gone */ }
      });
    }, tick);
    record.watchdog.unref?.();

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(record.watchdog);
      record.watchdog = null;
      const requestedStop = stopped || record.stopping;
      if (record.child === child) { record.child = null; record.port = null; }
      usedPorts.delete(port);
      if (Number.isSafeInteger(child.pid)) dropEntry(child.pid);
      setState(record, "offline");
      release();
      if (stopped) return;
      if (now() - record.startedAt > 10_000) record.failures = 0;
      if (requestedStop) { retryLater(record); return; }
      if (hungLogged) { void releaseCable(record).then(() => retryLater(record)); return; }
      // The agent died on its own: the PTT may still be on, so it is released out of process before the restart.
      releaseBeforeKill(cfg.id, port, { block: false }).catch(() => {}).then(() => releaseCable(record)).finally(() => retryLater(record));
    };
    child.on("message", message => { if (!done) onMessage(record, message); });
    child.once("exit", finish);
    child.once("error", () => {
      if (child.pid === undefined || child.pid === null) finish(); else { try { child.kill("SIGKILL"); } catch { /* already gone */ } }
    });
  }

  async function lockHeldByLiveCentral() {
    let lock;
    try { lock = JSON.parse(fs.readFileSync(lockFile, "utf8")); } catch { return false; }
    if (!lock || !Number.isSafeInteger(lock.pid) || lock.pid <= 1 || typeof lock.configDir !== "string" || normalizeDir(lock.configDir, process.platform) !== normalizeDir(configDir, process.platform)) return false;
    if (!await alive(lock.pid)) return false;
    const commandLine = await describe(lock.pid);
    // An unreadable process is treated as the live central: refusing is safe, a second central would not be.
    if (commandLine === null || typeof lock.commandLine !== "string") return true;
    return commandLine === lock.commandLine;
  }

  async function acquireLock() {
    const body = `${JSON.stringify({ pid: process.pid, configDir, commandLine: await describe(process.pid) })}\n`;
    const busy = () => new Error("El central ya está en marcha con esta carpeta de configuración.");
    try { fs.mkdirSync(configDir, { recursive: true, mode: 0o700 }); } catch { throw new Error("No se ha podido preparar la carpeta de configuración del central."); }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        fs.writeFileSync(lockFile, body, { flag: "wx", mode: 0o600 });
        hasLock = true;
        return;
      } catch (error) {
        if (error.code !== "EEXIST") throw new Error("No se ha podido crear el bloqueo del central.");
      }
      if (await lockHeldByLiveCentral()) throw busy();
      log("Se sustituye un bloqueo antiguo del central.");
      try { fs.rmSync(lockFile, { force: true }); } catch { throw new Error("No se ha podido crear el bloqueo del central."); }
    }
    throw busy();
  }

  function releaseLock() {
    if (!hasLock) return;
    hasLock = false;
    try {
      if (JSON.parse(fs.readFileSync(lockFile, "utf8"))?.pid === process.pid) fs.rmSync(lockFile, { force: true });
    } catch { /* already gone */ }
  }

  async function start() {
    if (!stopped) return;
    stopped = false;
    try { await acquireLock(); } catch (error) { stopped = true; throw error; }
    entries = loadEntries();
    await clearLeftovers(null);
    await Promise.all([...records.values()].map(record => launch(record)));
  }

  async function stopRecord(record) {
    clearTimeout(record.timer);
    record.timer = null;
    const { child } = record;
    if (!child) return;
    const stopId = `stop-${record.cfg.id}`;
    record.stopping = true;
    const replied = new Promise(resolve => {
      const onReply = message => { if (message?.type === "reply" && message.id === stopId) { child.off?.("message", onReply); resolve(); } };
      child.on("message", onReply);
    });
    try { child.send({ type: "stop", id: stopId }); } catch { /* channel closed */ }
    // The agent needs up to 5 s to release the PTT and confirm RX; killing it earlier could leave the radio keyed.
    const answered = await within(Promise.race([replied, record.gone]), stopGraceMs);
    if (answered) {
      // Closing the channel makes the agent stop its own rigctld and exit.
      try { child.disconnect?.(); } catch { /* channel closed */ }
      if (await within(record.gone, stopExitMs)) return;
    }
    await releaseBeforeKill(record.cfg.id, record.port);
    try { child.kill("SIGKILL"); } catch { /* already gone */ }
    if (!await within(record.gone, 2000)) { log(`El agente de la radio ${record.cfg.id} no termina tras cerrarlo.`); return; }
    await releaseCable(record);
  }

  async function stop() {
    stopped = true;
    if (!hasLock) return;
    await Promise.all([...records.values()].map(async record => { await stopRecord(record); await clearLeftovers(record.cfg.id); }));
    for (const record of records.values()) { clearTimeout(record.timer); record.timer = null; }
    saveEntries();
    releaseLock();
  }

  function send(radioId, message) {    const record = records.get(radioId);
    if (!record?.child || record.state === "offline" || record.child.connected === false) return false;
    // Any order may key the radio: the idle-RX allowance is dropped until the child's next state message.
    if (message?.type !== "stop") { record.idleRx = false; record.lastOrderAt = now(); }
    try { record.child.send(message); return true; } catch { return false; }
  }

  return {
    start, stop, send,
    stateOf: radioId => records.get(radioId)?.state ?? "offline",
    onState(listener) { stateListeners.add(listener); return () => stateListeners.delete(listener); },
    onMessage(listener) { messageListeners.add(listener); return () => messageListeners.delete(listener); }
  };
}

// ---- central process: one TLS entry for every station and one internal agent per radio ----
const CENTRAL_BODY_LIMIT = 4096;
const NO_AUDIO_OUTPUT = "Esta radio no tiene salida de audio configurada para TX.";
const CALL_TIMEOUT_MS = 8000;
const STOP_TIMEOUT_MS = 6000;
const CONFIRM_TIMEOUT_MS = 7000;
const RX_REFRESH_MS = 4000;
const CONTROL_IDLE_MS = 30_000;
const STREAMS_PER_CLIENT = 4;
const MAX_STREAMS = 32;
const CENTRAL_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const KEYING_COMMANDS = Object.freeze(["ptt", "tune", "cw", "amp"]);
const PLAIN_COMMANDS = Object.freeze(["freq", "mode", "step", "vfo", "split", "txfreq", "vfoop", "level", "func", "rit", "clock"]);
const NO_PERMISSION = Object.freeze({ listen: false, control: false, transmit: false, bands: [], maxPowerW: null });
const DEFAULT_RIG_MAX_W = 100;
const CENTRAL_PORT = 8788;
// The reserved TX fields are constants in the central. Only a test may replace them, through createCentral's `txPermit`.
const CLOSED_TX_FIELDS = Object.freeze({ adminTxEnabled: false, physicalProtection: false, noForwardingConfirmed: false });
// Options that could open TX. No command line, configuration file or `main()` may carry them.
const TX_OPTION_KEYS = Object.freeze(["fork", "txPermit", "testTxPermit", "txEnabled", "txGate", "allowTx", "allowOpenTxPermit"]);
const CENTRAL_FLAGS = Object.freeze({ "--config-dir": "configDir", "--port": "port" });
const CENTRAL_CONFIG_KEYS = Object.freeze(["accessMode", "lanInterface", "radios", "port"]);

function parseCentralArgs(argv) {
  const args = {};
  if (!Array.isArray(argv) || argv.length % 2 !== 0) throw new Error("Argumentos del central no válidos.");
  for (let index = 0; index < argv.length; index += 2) {
    const key = Object.hasOwn(CENTRAL_FLAGS, argv[index]) ? CENTRAL_FLAGS[argv[index]] : null;
    if (!key || typeof argv[index + 1] !== "string" || key in args) throw new Error(`Argumento no admitido: ${String(argv[index]).slice(0, 40)}`);
    args[key] = argv[index + 1];
  }
  if (args.port !== undefined) {
    const port = Number(args.port);
    if (!/^\d{1,5}$/.test(args.port) || port > 65535) throw new Error("--port no válido.");
    args.port = port;
  }
  return args;
}

// What the production central takes from the command line and remote-agent.json. A TX-related option stops it.
function productionOptions(argv, stored = {}) {
  const args = parseCentralArgs(argv);
  const source = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  for (const key of TX_OPTION_KEYS) {
    if (Object.hasOwn(source, key)) throw new Error("El central no admite opciones de transmisión.");
  }
  const options = { configDir: args.configDir, port: args.port ?? (Number.isInteger(source.port) ? source.port : CENTRAL_PORT) };
  if (typeof source.lanInterface === "string") options.lanInterface = source.lanInterface;
  if (Array.isArray(source.radios)) options.radios = source.radios;
  return options;
}

function createCentral(options = {}) {
  const {
    configDir, log = () => {}, fork, txPermit: txFields, controlIdleMs = CONTROL_IDLE_MS, rigMaxPowerW = DEFAULT_RIG_MAX_W,
    supervisor: supervisorOptions = {}, authNow = () => performance.now(), monotonic = () => performance.now()
  } = options;
  if (typeof configDir !== "string" || !configDir) throw new Error("Falta la carpeta de configuración.");
  const dxCluster = createDxService({ configDir, log, connect: options.dxConnect });
  const fox = foxsdr.createService({ configDir, log, startProcess: options.foxsdrStart });
  const importsInFlight = new Set();
  // Whole book of each operator, read again only when the file changes: the consoles ask for the spots every few seconds.
  const workedBooks = new Map();
  function workedBy(operatorId) {
    const dir = path.join(configDir, "operator-logs", operatorId);
    const stat = fs.statSync(path.join(dir, "qso-log.json"), { throwIfNoEntry: false });
    const key = stat ? `${stat.size}:${stat.mtimeMs}` : "";
    if (workedBooks.get(operatorId)?.key !== key) workedBooks.set(operatorId, { key, contacts: stat ? createQsoStore({ dir }).all().map(({ call, frequencyMHz }) => ({ call, frequencyMHz })) : [] });
    return workedBooks.get(operatorId).contacts;
  }
  function foxPortFor(radioId) {
    const port = fox.config()?.port ?? Number(process.env.RADICODEX_FOXSDR_PORT);
    const radio = fox.config()?.radio ?? process.env.RADICODEX_FOXSDR_RADIO;
    return radioId === radio && Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
  }
  if (fork !== undefined && typeof fork !== "function") throw new Error("fork no válido.");
  if (txFields !== undefined && typeof txFields !== "function") throw new Error("txPermit no válido.");

  let stored;
  try { stored = JSON.parse(fs.readFileSync(path.join(configDir, "remote-agent.json"), "utf8")); } catch { stored = null; }
  if (!stored || typeof stored !== "object" || stored.accessMode !== "v2") throw new Error("El central necesita el modo nuevo (accessMode v2).");
  if (typeof stored.lanInterface !== "string") throw new Error("lanInterface debe ser un texto.");
  if (fs.existsSync(path.join(configDir, accessBackup.RESTORE_MARKER))) throw new Error("Hay una restauración pendiente.");
  const store = createAccessStore({ dir: configDir });
  const data = store.data();

  // One radio id belongs to one station: the central addresses radios by id alone.
  const stationOf = new Map();
  for (const station of data.stations) {
    for (const radioId of station.radios) {
      if (stationOf.has(radioId)) throw new Error("Un equipo no puede estar en dos estaciones.");
      stationOf.set(radioId, station);
    }
  }
  const configured = (Array.isArray(options.radios) ? options.radios : stored.radios ?? []).filter(radio => radio && stationOf.has(radio.id));
  const supervised = new Set(configured.map(radio => radio.id));

  // ---- preflight (docs/superpowers/specs/2026-12-16-radio-preflight-design.md) ----
  // A radio is offered to remote operators only once the owner validated a preflight for its current configuration, or
  // while it is "legacy" (configured before the preflight existed and unchanged since). Listening is never gated.
  const PREFLIGHT_CLIENT = "preflight:";
  const PREFLIGHT_PENDING = "Pendiente de preflight del titular.";
  const PREFLIGHT_MODE = "Modo no validado en el preflight.";
  const PREFLIGHT_MENU_WRITE = "La escritura de menús de esta radio se activa al validar un preflight cuyo paso de escritura de menú haya pasado.";
  // Menu items, not the front-panel Hamlib levels (hl:) nor the RF power: those keep their own TX-class rules.
  const isMenuSetting = id => !id.startsWith("hl:") && id !== "power-w";
  const menuWriteEnabled = radioId => { try { return preflightStore.menuWrite(radioId, printOf(radioId)); } catch { return false; } };
  const preflightStore = createPreflightStore({ dir: path.join(configDir, "preflight") });
  // The rated power is left out on purpose: switching TX off and on again must not invalidate a validation.
  const printOf = radioId => {
    const station = stationOf.get(radioId);
    let resources = { resources: [], isolated: false };
    try { resources = store.radioResources(station.id, radioId); } catch { /* unknown radio: empty resources */ }
    return preflight.fingerprint({ radio: configured.find(radio => radio.id === radioId) ?? null, resources: resources.resources, isolated: resources.isolated });
  };
  const preflightCache = new Map();
  // radioId -> the running preflight; radioId -> RX audio packet counter while the preflight listens; radioId -> last report id.
  const preflightRuns = new Map();
  const preflightAudio = new Map();
  const preflightLast = new Map();
  const preflightStatusOf = radioId => {
    const cached = preflightCache.get(radioId);
    if (cached && monotonic() - cached.at < 1000) return cached.status;
    let status;
    try { status = preflightStore.status(radioId, printOf(radioId)); } catch { status = { state: "pending", modes: [] }; }
    preflightCache.set(radioId, { at: monotonic(), status });
    return status;
  };
  function preflightGate(clientId, radioId, mode) {
    if (clientId === PREFLIGHT_CLIENT + radioId) return null;
    const status = preflightStatusOf(radioId);
    if (status.state !== "validated" && status.state !== "legacy") return PREFLIGHT_PENDING;
    // WSPR and FT2 have no preflight step of their own: they need the FT8 and FT4 ones, the same path.
    const step = String(mode).toLowerCase();
    if (mode && !status.modes.includes({ wspr: "ft8", ft2: "ft4" }[step] ?? step)) return PREFLIGHT_MODE;
    return null;
  }
  try {
    if (preflightStore.markLegacyOnce(Object.fromEntries([...stationOf.keys()].map(radioId => [radioId, printOf(radioId)])))) {
      log("Preflight: los equipos ya configurados siguen disponibles con aviso hasta pasar su preflight.");
    }
  } catch (error) { log(`Preflight: no se ha podido registrar los equipos existentes (${error.message}).`); }
  const spectrumFeeds = new Map(configured.filter(radio => radio.sdrangelSpectrumPort)
    .map(radio => [radio.id, { port: radio.sdrangelSpectrumPort, offsetHz: radio.sdrangelRfOffsetHz, socket: null, frame: null, at: 0 }]));

  // The managed SDRangel feeds its radio's spectrum, unless the owner typed a port of their own for that radio.
  function feedFromSdrangel(config) {
    for (const [radioId, feed] of spectrumFeeds) if (feed.managed) { spectrumFeeds.delete(radioId); feed.socket?.close(); }
    if (config && stationOf.has(config.radio) && !spectrumFeeds.has(config.radio)) {
      spectrumFeeds.set(config.radio, { port: config.spectrumPort, offsetHz: 0, socket: null, frame: null, at: 0, managed: true });
    }
  }
  const isReceiver = radioId => configured.find(radio => radio.id === radioId)?.profile === SDR_PROFILE;
  const angel = sdrangel.createService({
    configDir, log, startProcess: options.sdrangelStart, onChange: feedFromSdrangel, frequencyOf: radioId => info.get(radioId)?.snapshot?.freq ?? null,
    isReceiver, sdrPorts: options.sdrPorts, radioCards: configured.filter(radio => !isReceiver(radio.id)).flatMap(radio => [radio.audioInput, radio.audioOutput]).filter(Boolean)
  });

  function spectrumFrame(feed) {
    if (!feed.socket) {
      const url = `ws://127.0.0.1:${feed.port}/`;
      const ws = options.spectrumConnect ? options.spectrumConnect(url) : new WebSocket(url);
      feed.socket = ws;
      ws.binaryType = "arraybuffer";
      ws.addEventListener("message", event => {
        if (feed.socket !== ws || !(event.data instanceof ArrayBuffer)) return;
        const frame = parseSdrangelSpectrum(event.data, feed.offsetHz);
        if (frame) { feed.frame = frame; feed.at = monotonic(); }
      });
      ws.addEventListener("error", () => ws.close(), { once: true });
      ws.addEventListener("close", () => { feed.socket = null; feed.frame = null; }, { once: true });
    }
    return monotonic() - feed.at < 2000 ? feed.frame : null;
  }

  const radioScopes = new Map(configured.map(radio => [radio.id, radio.profile ? findRadio(radio.profile)?.scope : null]));
  const rxAudio = new Set(configured.filter(radio => typeof radio.audioInput === "string" && radio.audioInput).map(radio => radio.id));
  const txAudio = new Set(configured.filter(radio => typeof radio.audioOutput === "string" && radio.audioOutput).map(radio => radio.id));

  // A QMX makes FT8 and WSPR tones itself, without a sound card, while it is in its digital mode.
  const makesTones = radioId => configured.find(radio => radio.id === radioId)?.profile === QMX_PROFILE;
  function digitalRefusal(radioId, mode) {
    if (txAudio.has(radioId)) return null;
    if (!makesTones(radioId) || mode === "FT4" || mode === "FT2") return NO_AUDIO_OUTPUT;
    return info.get(radioId)?.snapshot?.mode === "PKTUSB" ? null : "Pon la radio en modo DATA para transmitir en digital.";
  }

  let lan;
  try { lan = selectLan((options.interfaces || os.networkInterfaces)(), stored.lanInterface, { allowLoopback: Boolean(options.interfaces) }); } catch (error) { throw new Error(`Red local no válida: ${error.code ?? "LAN"}.`); }
  const identity = remoteTls.ensureStable(configDir, { ips: [lan.address] });
  const auth = createAuth({ store, spki: identity.spki, now: authNow, onError: () => log("Error interno de autenticación.") });
  const publicLimiter = createAddressLimiter({ now: authNow });
  const guard = createConnectionGuard({ cidr: lan.cidr });

  const supervisor = createSupervisor({ radios: configured, fork, log, configDir, remoteActivity: radioId => remoteActivity.has(radioId), onPttUnconfirmed: radioId => blockUnconfirmedKill(radioId), ...supervisorOptions });
  const leases = createLeaseIssuer({ send: message => { if (!supervisor.send(message.radioId, message)) throw new Error("offline"); } });
  const control = createControlTable({ now: monotonic });
  const groups = () => groupsOf([...stationOf].map(([radioId, station]) => {
    const { resources, isolated } = store.radioResources(station.id, radioId);
    return { radioId, resources, isolated };
  }));
  const groupTx = createGroupTx({ groupsOf: groups, now: monotonic });
  const info = new Map();
  const pending = new Map();
  const reserved = new Map();
  // Radios with remote TX activity (agent TX, a reserved TX or a lease) since the last fresh RX confirmation; the next child
  // of such a radio is told at spawn that it may send the PTT stop at startup.
  const stateFile = path.join(configDir, STATE_FILE);
  // True while the state file is unreadable: it is not overwritten until an unlock writes a valid state.
  let stateBad = false;

  function persistState() {
    if (stateBad) return;
    const text = `${JSON.stringify({ version: 1, remoteActivity: [...remoteActivity], blocked: [...supervised].filter(id => control.isBlocked(id)) }, null, 2)}\n`;
    try {
      fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
      writeAtomic(stateFile, text, (from, to) => fs.renameSync(from, to));
      try { fs.chmodSync(stateFile, 0o600); } catch { /* not supported on every platform */ }
    } catch {
      log("No se ha podido guardar el estado del central (actividad remota y radios bloqueadas).");
    }
  }

  const remoteActivity = new ChangeSet(persistState);

  // Restores remote activity and blocked radios before any agent starts; ids of radios no longer configured are dropped.
  (function loadState() {
    let text;
    try { text = fs.readFileSync(stateFile, "utf8"); } catch (error) {
      if (error.code === "ENOENT") return;
      text = null;
    }
    let state = null;
    try { state = text === null ? null : JSON.parse(text); } catch { state = null; }
    const valid = state && state.version === 1 && Array.isArray(state.remoteActivity) && Array.isArray(state.blocked);
    if (!valid) {
      log("El estado guardado del central no es válido: todas las radios quedan bloqueadas hasta que el administrador las desbloquee.");
      stateBad = true;
      for (const id of supervised) control.restoreBlocked(id);
      return;
    }
    for (const id of state.remoteActivity) if (supervised.has(id)) remoteActivity.restore(id);
    for (const id of state.blocked) if (supervised.has(id)) control.restoreBlocked(id);
  })();

  control.onChange(event => {
    if (event.type !== "blocked" && event.type !== "unblocked") return;
    if (event.type === "unblocked") stateBad = false;
    persistState();
  });

  let mdns = null;
  const turnsFile = path.join(configDir, "turns.json");
  const turns = createTurns({
    load() {
      try { return JSON.parse(fs.readFileSync(turnsFile, "utf8")).reservations; }
      catch (error) { if (error.code !== "ENOENT") log("El archivo de reservas no es válido: se empieza sin reservas."); return []; }
    },
    save(reservations) {
      fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
      writeAtomic(turnsFile, `${JSON.stringify({ version: 1, reservations }, null, 2)}\n`, (from, to) => fs.renameSync(from, to));
    },
    log: entry => auditLine("turns", entry),
    radioState: radioId => ({ free: control.holder(radioId) === null, receiving: ["rx", "rx-only"].includes(stateOf(radioId)) })
  });
  const TURN_REFUSALS = Object.freeze({ turn: "Hay otro operador con turno en este equipo.", reserved: "El equipo está reservado ahora por otro operador." });
  const CLAIM_REFUSALS = Object.freeze({ ...TURN_REFUSALS, busy: "Otro operador tiene el control.", "other-radio": "Ya controlas otro equipo." });
  const claimRefusal = reason => CLAIM_REFUSALS[reason] ?? "El equipo no se puede controlar ahora.";
  const notHeld = radioId => control.holder(radioId) ? CLAIM_REFUSALS.busy : "Toma antes el control del equipo.";

  // A kill whose PTT release was not confirmed may leave the radio keyed.
  function blockUnconfirmedKill(radioId) {
    if (!supervised.has(radioId)) return;
    holdUnconfirmed(radioId);
    control.restoreBlocked(radioId);
  }

  const streams = new Set();
  const idleTimers = new Map();
  // Radios whose group has a plug or rotor change in flight: none of them may start to transmit meanwhile.
  const changing = new Map();
  // In-person TX (PTT the agent did not start): radios keyed now, and radios of an ended episode whose RX is not yet confirmed.
  const localTx = new Set();
  const localHold = new Set();
  const confirming = new Set();
  const stoppingLocal = new Set();
  const audioSockets = new Set();
  const iqSockets = new Set();
  const iqSources = new Map(configured.map(radio => [radio.id, { rtl0: radio.rtlIqPort, sdrpp: radio.sdrppServer ? 5259 : null }]));
  // Accessories and rotors exist only when the station gives a backend; without one every move is denied.
  const rotorBackend = options.rotorService ?? (options.rotor ? createRotor({ config: options.rotor, now: options.now, connect: options.rotorConnect }) : null);
  const devicesBackend = options.stationDevices ?? null;
  const ownsRotor = !options.rotorService && Boolean(rotorBackend);
  let callSeq = 0;
  let closing = false;
  let releaseLock = () => {};
  let stopWatchingStore = null;
  let stopWatchingEnd = null;
  let timers = [];

  const childStateOf = radioId => (supervised.has(radioId) ? supervisor.stateOf(radioId) : "offline");
  // A blocked radio is reported blocked whatever its child says, until the administrator unlocks it.
  const stateOf = radioId => (control.isBlocked(radioId) ? "blocked" : childStateOf(radioId));
  const recordOf = radioId => { if (!info.has(radioId)) info.set(radioId, { snapshot: null, ptt: false, agentTx: false, rawRx: null, rxAt: null }); return info.get(radioId); };
  // In production the fields come only from the access store, which only the PC's admin panel can change. A test may inject them.
  const reservedFields = radioId => {
    if (typeof txFields === "function") {
      const fields = txFields(radioId);
      return fields && typeof fields === "object" ? fields : CLOSED_TX_FIELDS;
    }
    try {
      const tx = store.radioTx(stationOf.get(radioId)?.id, radioId);
      if (tx.enabled !== true) return CLOSED_TX_FIELDS;
      return {
        adminTxEnabled: true,
        physicalProtection: { txTimeLimitOrCutoff: tx.confirmations.tot !== null, groupInterlock: tx.confirmations.interlock !== null },
        noForwardingConfirmed: tx.confirmations.noForwarding !== null
      };
    } catch { return CLOSED_TX_FIELDS; }
  };
  const groupOf = radioId => groups().find(members => members.includes(radioId)) ?? [radioId];
  // The rotor belongs to an antenna resource (virtual panel spec, decision 7). A station rotor saved before that field
  // migrates to the only resource in use; with none or several it keeps the group rule of the radio asked for.
  const rotorResource = () => {
    const given = options.rotorResource ?? options.rotor?.resource ?? null;
    if (given) return given;
    const used = new Set([...stationOf].flatMap(([id, station]) => store.radioResources(station.id, id).resources ?? []));
    return used.size === 1 ? [...used][0] : null;
  };
  const rotorUsers = () => {
    const resource = rotorResource();
    return resource ? [...stationOf].filter(([id, station]) => store.radioResources(station.id, id).resources?.includes(resource)).map(([id]) => id) : null;
  };
  const states = () => new Map([...stationOf.keys()].map(radioId => [radioId, { state: stateOf(radioId), rxConfirmedAt: info.get(radioId)?.rxAt ?? null }]));
  const permissionOf = (clientId, radioId) => {
    // The owner's preflight session: the permission of this run only (its band, its power limit, LAN only).
    if (clientId === PREFLIGHT_CLIENT + radioId) return preflightRuns.get(radioId)?.permission ?? null;
    try { return store.permissionOf(clientId, stationOf.get(radioId)?.id, radioId); } catch { return null; }
  };
  const permissionView = (permission, radioId) => (permission ? {
    listen: permission.listen === true, control: permission.control === true, transmit: permission.transmit === true,
    bands: permission.bands, maxPowerW: permission.maxPowerW, ratedPowerW: ratedPowerOf(radioId)
  } : NO_PERMISSION);

  function endTx(radioId) {
    if (reserved.delete(radioId)) groupTx.end(radioId);
    finishTxLog(radioId);
  }

  function failPending(radioId) {
    for (const [id, entry] of [...pending]) {
      if (entry.radioId !== radioId) continue;
      pending.delete(id);
      entry.resolve({ status: 503, body: { error: "Equipo no disponible." } });
    }
  }

  function callRadio(radioId, message, timeoutMs = CALL_TIMEOUT_MS) {
    return new Promise(resolve => {
      callSeq += 1;
      const id = `c${callSeq}`;
      const timer = setTimeout(() => { pending.delete(id); resolve({ status: 504, body: { error: "El equipo no responde." } }); }, timeoutMs);
      pending.set(id, { radioId, resolve: value => { clearTimeout(timer); resolve(value); } });
      if (!supervisor.send(radioId, { ...message, id })) {
        pending.delete(id);
        clearTimeout(timer);
        resolve({ status: 503, body: { error: "Equipo no disponible." } });
      }
    });
  }

  async function stopRadio(radioId) {
    // The in-person radio is never cut: the agent did not key it, so it gets no stop.
    if (isLocal(radioId)) return { status: 200, body: { ok: true, sent: false, inPerson: true } };
    const reply = await callRadio(radioId, { type: "stop" }, STOP_TIMEOUT_MS);
    if (reply.status === 200) endTx(radioId);
    return reply;
  }

  // A stop that was not confirmed may have left the radio keyed: it is blocked (only the administrator unlocks it, after
  // RX is confirmed) and its group stays reserved until the radio reports reception with a new confirmation.
  function holdUnconfirmed(radioId) {
    // A radio left keyed by an unconfirmed stop is blocked, not in-person.
    localTx.delete(radioId);
    const holder = control.holder(radioId);
    if (holder) control.finishRelease(holder.clientId, { confirmed: false, controlGen: holder.controlGen });
    const entry = reserved.get(radioId);
    if (entry) entry.unconfirmed = true;
  }

  const sleepMs = ms => new Promise(resolve => setTimeout(resolve, ms));
  // A blocked radio (unconfirmed stop) is not in-person TX.
  const isLocal = id => localTx.has(id) && !control.isBlocked(id);
  const localBlocked = radioId => groupOf(radioId).some(id => isLocal(id) || localHold.has(id));
  const localReason = radioId => (groupOf(radioId).some(id => isLocal(id))
    ? "Hay uso en persona en un equipo de este grupo: la transmisión remota está bloqueada."
    : "Terminó un uso en persona: se espera la confirmación de recepción del grupo.");

  // Stops what the agent itself keys in the group of an in-person radio; the in-person radio is never touched.
  function enforceLocal(radioId) {
    const keyed = new Set([...info].filter(([id, record]) => record.agentTx === true).map(([id]) => id));
    for (const id of onLocalTx(radioId, { groups: groups(), agentTx: keyed }).stop) {
      if (stoppingLocal.has(id) || isLocal(id)) continue;
      stoppingLocal.add(id);
      stopRadio(id).then(reply => { if (reply.status !== 200) holdUnconfirmed(id); }, () => holdUnconfirmed(id)).finally(() => stoppingLocal.delete(id));
    }
  }

  // Two fresh reads on each radio of the group after the episode; only then may remote TX or a control change resume.
  async function confirmHold(radioId) {
    if (confirming.has(radioId)) return;
    confirming.add(radioId);
    try {
      while (localHold.has(radioId) && !closing && stateOf(radioId) !== "offline" && stateOf(radioId) !== "unknown") {
        if (groupOf(radioId).some(id => isLocal(id))) return;
        const reply = await callRadio(radioId, { type: "confirm-rx" }, CONFIRM_TIMEOUT_MS);
        if (reply.status === 200 && !groupOf(radioId).some(id => isLocal(id)) && info.get(radioId)?.ptt !== true) {
          recordOf(radioId).rxAt = monotonic();
          localHold.delete(radioId);
          return;
        }
        await sleepMs(500);
      }
      localHold.delete(radioId);
    } finally { confirming.delete(radioId); }
  }

  // The group stays blocked until every member that is online has confirmed RX; an offline member does not release it early.
  function startLocalHold(radioId) {
    log(`Fin del uso en persona en el equipo ${radioId}: transmisión remota bloqueada hasta confirmar la recepción.`);
    for (const id of groupOf(radioId)) {
      if (stateOf(id) === "offline" || stateOf(id) === "unknown") continue;
      localHold.add(id);
      confirmHold(id).catch(() => {});
    }
  }

  function watchLocal(radioId) {
    const record = info.get(radioId);
    const inPerson = record?.ptt === true && record.agentTx !== true && !control.isBlocked(radioId);
    if (inPerson && !localTx.has(radioId)) {
      localTx.add(radioId);
      localHold.delete(radioId);
      log(onLocalTx(radioId, { groups: groups(), agentTx: [] }).log);
    } else if (!inPerson && localTx.delete(radioId) && !control.isBlocked(radioId)) {
      startLocalHold(radioId);
    }
    for (const id of groupOf(radioId)) if (isLocal(id)) { enforceLocal(id); break; }
  }

  function dropRadioControl(radioId, reason) {
    const holder = control.holder(radioId);
    control.drop(radioId, reason);
    leases.revoke(radioId);
    endTx(radioId);
    if (holder) armIdle(holder.clientId);
  }

  supervisor.onState((radioId, next) => {
    if (next === "offline" || next === "unknown") {
      const record = info.get(radioId);
      if (record) { record.rawRx = null; record.rxAt = null; }
      const wasLocal = localTx.delete(radioId);
      localHold.delete(radioId);
      if (wasLocal) startLocalHold(radioId);
      dropRadioControl(radioId, next);
      failPending(radioId);
      if (next === "offline") endTx(radioId);
    } else groupTx.radioAppeared(radioId);
  });

  supervisor.onMessage((radioId, message) => {
    if (message.type === "reply") {
      const entry = pending.get(message.id);
      if (entry && entry.radioId === radioId) { pending.delete(message.id); entry.resolve({ status: message.status, body: message.body }); }
      return;
    }
    if (message.type === "audio") { relayAudio(radioId, message.frame); return; }
    if (message.type !== "state") return;
    const record = recordOf(radioId);
    // The agent's own clock is not trusted for freshness: a new confirmation is stamped with the central's monotonic clock.
    let fresh = false;
    if (Number.isFinite(message.rxConfirmedAt) && message.rxConfirmedAt !== record.rawRx) { record.rawRx = message.rxConfirmedAt; record.rxAt = monotonic(); fresh = true; }
    record.snapshot = message.snapshot && typeof message.snapshot === "object" ? message.snapshot : null;
    record.ptt = message.ptt === true;
    record.agentTx = message.agentTx === true;
    if (record.agentTx) remoteActivity.add(radioId);
    else if (fresh && message.state === "rx" && !record.ptt && !reserved.has(radioId) && !control.holder(radioId)) remoteActivity.delete(radioId);
    // Any sign of transmission makes the last reception confirmation worthless.
    if (message.state === "tx" || record.ptt || record.agentTx) record.rxAt = null;
    const held = reserved.get(radioId);
    // After an unconfirmed stop the reservation stays until the radio itself reports reception with a new confirmation.
    if (held?.unconfirmed) { if (fresh && message.state === "rx" && !record.ptt && !record.agentTx) endTx(radioId); }
    else if (held?.replied && !record.ptt && !record.agentTx) endTx(radioId);
    if (!record.ptt && !record.agentTx) ftxFinished(radioId);
    watchLocal(radioId);
  });

  // ---- control and connections ----
  const streamCount = clientId => (clientId.startsWith(PREFLIGHT_CLIENT) && preflightRuns.has(clientId.slice(PREFLIGHT_CLIENT.length))
    ? 1 : [...streams].filter(entry => entry.clientId === clientId).length);

  function clearIdle(clientId) {
    clearTimeout(idleTimers.get(clientId));
    idleTimers.delete(clientId);
  }

  // Control lasts while the client has a live event stream, even if it only listens; 30 s without one withdraws it.
  function armIdle(clientId) {
    clearIdle(clientId);
    if (closing || !control.radioOf(clientId) || streamCount(clientId) > 0) return;
    const timer = setTimeout(() => { idleTimers.delete(clientId); dropClient(clientId, "idle").catch(() => {}); }, controlIdleMs);
    timer.unref?.();
    idleTimers.set(clientId, timer);
  }

  // The PTT is released and the stop sent before the control is taken away.
  async function dropClient(clientId, reason) {
    const radioId = control.radioOf(clientId);
    if (!radioId) return false;
    const holder = control.holder(radioId);
    const stopped = (await stopRadio(radioId)).status === 200;
    if (control.holder(radioId)?.controlGen !== holder.controlGen) return false;
    // An unconfirmed stop may leave the radio keyed: it is blocked and its group reservation stays.
    if (!stopped) holdUnconfirmed(radioId);
    control.drop(radioId, reason);
    leases.revoke(radioId);
    if (stopped) endTx(radioId);
    clearIdle(clientId);
    rotorBackend?.release?.(clientId)?.catch?.(() => {});
    log(`Control retirado en el equipo ${radioId} (${reason}).`);
    return true;
  }

  function claimFor(clientId, radioId) {
    // A control change in a group that had in-person TX waits for the RX confirmation.
    if (control.holder(radioId)?.clientId !== clientId && localBlocked(radioId)) return { ok: false, reason: "not-controllable" };
    if (control.holder(radioId)?.clientId !== clientId && preflightGate(clientId, radioId, null)) return { ok: false, reason: "preflight" };
    // The owner's own preflight is not subject to turns or reservations.
    if (control.holder(radioId)?.clientId !== clientId && preflightClientOf(radioId) !== clientId) {
      const refusal = turns.refusal(radioId, { clientId, operatorId: store.getClient(clientId)?.operatorId });
      if (refusal && control.holder(radioId) === null) return { ok: false, reason: refusal };
    }
    const result = control.claim(clientId, radioId, { stateOf });
    if (result.ok) { turns.taken(radioId, clientId); leases.grant(radioId, { clientId, controlGen: result.controlGen }); armIdle(clientId); }
    return result;
  }

  // The administrator unlocks a radio only after two fresh reads confirm reception.
  async function unlock(radioId) {
    if (!stationOf.has(radioId)) return false;
    const reply = await callRadio(radioId, { type: "confirm-rx", unlock: true }, CONFIRM_TIMEOUT_MS);
    if (reply.status !== 200) return false;
    recordOf(radioId).rxAt = monotonic();
    control.clearBlocked(radioId);
    endTx(radioId);
    return true;
  }

  // ---- administration (called by the PC's admin page, never reachable from the network) ----
  const transmitting = radioId => childStateOf(radioId) === "tx" || localHold.has(radioId) || reserved.has(radioId) || info.get(radioId)?.ptt === true || info.get(radioId)?.agentTx === true;
  const groupTransmits = members => members.some(transmitting);

  const admin = {
    dxCluster,
    // Absent when FoxSDR itself hosts this agent: it must not start a second copy.
    foxsdr: options.foxsdrHosted === true ? null : {
      state: async () => ({ ...await fox.state(), radios: [...stationOf.keys()] }), disable: fox.disable,
      enable: radio => { if (!stationOf.has(radio)) throw Object.assign(new Error("FOXSDR_RADIO"), { code: "FOXSDR_RADIO", status: 400 }); if (angel.config() || angel.busy()) throw Object.assign(new Error("FOXSDR_SDRANGEL"), { code: "FOXSDR_SDRANGEL", status: 409 }); return fox.enable(radio); }
    },
    sdrangel: options.foxsdrHosted === true ? null : {
      state: async () => ({ ...await angel.state(), radios: [...stationOf.keys()], receiverRadio: [...stationOf.keys()].find(isReceiver) ?? null, foxsdr: fox.config() !== null }), disable: angel.disable, installDriver: angel.installDriver,
      enable: (radio, follow) => {
        if (!stationOf.has(radio)) throw Object.assign(new Error("SDRANGEL_RADIO"), { code: "SDRANGEL_RADIO", status: 400 });
        // One receiver can be opened by one program.
        if (fox.config() || fox.busy()) throw Object.assign(new Error("SDRANGEL_FOXSDR"), { code: "SDRANGEL_FOXSDR", status: 409 });
        return angel.enable(radio, follow || isReceiver(radio));
      }
    },
    reservations: () => turns.list(),
    cancelReservation: (radioId, id) => turns.cancel(radioId, { id }).ok,
    applyRelay: () => applyRelay(),
    relayConnected: () => relayLink?.connected() === true,
    knownMaxPowerW: radioId => knownMaxPowerOf(radioId),
    cwSupported: radioId => cwSupported(radioId),
    radios: () => [...stationOf].map(([radioId, station]) => {
      const holder = control.holder(radioId);
      const { resources, isolated } = store.radioResources(station.id, radioId);
      return {
        id: radioId, stationId: station.id, state: stateOf(radioId), holder: holder ? holder.clientId : null, blocked: control.isBlocked(radioId),
        disconnected: groupTx.isMarked(radioId), resources, isolated, group: groupOf(radioId)
      };
    }),
    // Read-only view for the panel's live page: what each radio reports now. An offline or unconfirmed radio shows no old values.
    live: () => [...stationOf].map(([radioId, station]) => {
      const state = stateOf(radioId);
      const running = !["offline", "unknown"].includes(state);
      const snapshot = running ? info.get(radioId)?.snapshot ?? null : null;
      const finite = value => (Number.isFinite(value) ? value : null);
      const { powerW, swr, alc } = running ? preflightSample(radioId) : { powerW: null, swr: null, alc: null };
      const profileId = configured.find(radio => radio.id === radioId)?.profile;
      const profile = profileId ? findRadio(profileId) : null;
      const holder = control.holder(radioId);
      const data = store.data();
      const operatorId = holder && data.clients.find(client => client.id === holder.clientId)?.operatorId;
      return {
        id: radioId, stationId: station.id, name: profile ? `${profile.maker} ${profile.model}` : null, state,
        transmitting: running && transmitting(radioId), blocked: control.isBlocked(radioId),
        freq: finite(snapshot?.freq), mode: typeof snapshot?.mode === "string" ? snapshot.mode : null,
        smeter: snapshot?.ptt ? null : finite(snapshot?.smeter), powerW, swr: finite(swr), swrInfinite: swr === Infinity, alc,
        setPowerW: finite(snapshot?.levels?.rfpowerW), ratedPowerW: ratedPowerOf(radioId),
        swrTrip: snapshot?.txAlert === "swr", tuning: Boolean(snapshot?.tune),
        inUse: holder !== null, operator: data.operators.find(operator => operator.id === operatorId)?.callsign ?? null,
        preflightStep: preflightRuns.get(radioId)?.step ?? (preflightRuns.has(radioId) ? "identify" : null)
      };
    }),
    // The PTT is released first (dropClient stops the radio before the control goes) and the withdrawal is logged.
    async withdraw(radioId) {
      const holder = stationOf.has(radioId) ? control.holder(radioId) : null;
      return holder ? dropClient(holder.clientId, "admin") : false;
    },
    unlock,
    // Preflight reports and the owner's validation; the run itself is added by startPreflight below.
    preflight: {
      status: radioId => (stationOf.has(radioId) ? preflightStatusOf(radioId) : null),
      list: radioId => (stationOf.has(radioId) ? preflightStore.list(radioId) : []),
      get: (radioId, id) => (stationOf.has(radioId) ? preflightStore.get(radioId, id) : null),
      start: body => startPreflight(body),
      stop(radioId) {
        const running = preflightRuns.get(radioId);
        if (!running) return false;
        running.controller.abort();
        return true;
      },
      stopAll() { for (const running of preflightRuns.values()) running.controller.abort(); },
      state(radioId) {
        const running = preflightRuns.get(radioId);
        return { running: Boolean(running), step: running?.step ?? null, reportId: running ? null : preflightLast.get(radioId) ?? null, supported: stationOf.has(radioId) ? preflightSupported(radioId) : [] };
      },
      validate(radioId, id) {
        if (!stationOf.has(radioId)) throw new preflight.PreflightError("RADIO_UNKNOWN");
        preflightStore.validate(radioId, id, printOf(radioId));
        preflightStore.dropLegacy(radioId);
        preflightCache.delete(radioId);
        log(`Equipo ${radioId}: preflight ${id} validado por el titular.`);
        return preflightStatusOf(radioId);
      }
    },
    // Read-only: who is transmitting on a radio now, from the log state of keyRadio.
    transmitting(radioId) {
      const session = txSessions.get(radioId);
      if (!session) return null;
      const operator = store.data().operators.find(item => item.id === session.operatorId);
      return { radioId, operator: operator?.callsign ?? session.operatorId, entry: session.entry, since: session.since };
    },
    // The mark only exempts a radio that is offline; it never opens TX by itself.
    setDisconnected(radioId, on) {
      if (!stationOf.has(radioId)) return false;
      if (on === true) groupTx.markDisconnected(radioId); else groupTx.radioAppeared(radioId);
      log(`Equipo ${radioId}: desconexión física ${on === true ? "marcada" : "desmarcada"}.`);
      return true;
    },
    // Refused while the old group or the new one transmits; none of it opens TX.
    setResources(radioId, value) {
      const station = stationOf.get(radioId);
      if (!station) return { ok: false, reason: "RADIO_UNKNOWN" };
      const wanted = groupsOf([...stationOf].map(([id, owner]) => {
        const current = id === radioId ? value : store.radioResources(owner.id, id);
        return { radioId: id, resources: current.resources, isolated: current.isolated };
      }));
      const touched = new Set([...groupOf(radioId), ...(wanted.find(members => members.includes(radioId)) ?? [])]);
      if (groupTransmits([...touched]) || [...touched].some(id => changing.has(id))) return { ok: false, reason: "GROUP_TRANSMITTING" };
      store.setRadioResources(station.id, radioId, value);
      groupTx.radioConfigChanged(radioId);
      return { ok: true };
    }
  };

  // ---- preflight run (Task 4): the owner's own session, keyed through keyRadio/ftxKey like any remote operator ----
  const PREFLIGHT_WHO = Object.freeze({ operatorId: "owner-preflight" });
  // Menu values read by the preflight: enough to prove the menu path, short enough for a slow CAT link.
  const PREFLIGHT_MENU_SAMPLE = 20;
  // The agent refuses a second settings write within 1 s (radio-settings.cjs minIntervalMs).
  const PREFLIGHT_WRITE_GAP_MS = 1100;
  const pause = ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref?.(); });
  const preflightClientOf = radioId => PREFLIGHT_CLIENT + radioId;
  const preflightSupported = radioId => {
    const profile = configured.find(radio => radio.id === radioId)?.profile;
    return [
      ...(txAudio.has(radioId) ? ["voice"] : []),
      ...(profile && cwNative[profile] && info.get(radioId)?.snapshot?.cw?.enabled === true ? ["cw"] : []),
      ...["ft8", "ft4"].filter(mode => (mode === "ft8" && makesTones(radioId)) || digitalRefusal(radioId, mode.toUpperCase()) === null)
    ];
  };
  // Samples of the agent's normalized TX meters (remote-meters.cjs): po in W, swr as a ratio, alc in % of full scale.
  const preflightSample = radioId => {
    const meters = info.get(radioId)?.snapshot?.meters ?? {};
    const num = (meter, unit) => (meter && meter.unit === unit && Number.isFinite(meter.value) ? meter.value : null);
    const alc = num(meters.alc, "%");
    // A full-scale SWR has no finite value (raw reading, value null): that is an infinite SWR, not a missing meter.
    const swr = Number.isFinite(meters.swr?.raw) && meters.swr.value === null ? Infinity : num(meters.swr, "");
    return { powerW: num(meters.po, "W"), swr, alc: alc === null ? null : alc / 100 };
  };
  const callAs = (radioId, route, body) => callRadio(radioId, {
    type: "call", route, clientId: preflightClientOf(radioId), permission: permissionView(permissionOf(preflightClientOf(radioId), radioId), radioId), body
  });

  function preflightIo(radioId, runState) {
    const clientId = preflightClientOf(radioId);
    const snapshot = () => info.get(radioId)?.snapshot ?? {};
    const beat = () => clientBeatAt.set(clientId, monotonic());
    const cmd = async body => {
      const reply = await callAs(radioId, "POST /api/cmd", body);
      if (reply.status !== 200) throw new Error(`orden ${body.cmd} rechazada (${reply.status})`);
    };
    const waitUntil = async (check, ms) => { const end = monotonic() + ms; while (!check() && monotonic() < end) await pause(100); return check(); };
    async function confirmAfter(startedAt) {
      const stopped = await stopRadio(radioId);
      if (stopped.status !== 200) { holdUnconfirmed(radioId); return { released: false, rxConfirmedMs: null }; }
      const reply = await callRadio(radioId, { type: "confirm-rx" }, CONFIRM_TIMEOUT_MS);
      const rxConfirmedMs = reply.status === 200 ? monotonic() - startedAt : null;
      // The state the child last pushed may still say TX, which would refuse the key-down of the next test.
      if (rxConfirmedMs !== null && await waitUntil(() => stateOf(radioId) === "rx", CONFIRM_TIMEOUT_MS)) recordOf(radioId).rxAt = monotonic();
      return { released: true, rxConfirmedMs, swrTrip: snapshot().txAlert === "swr" };
    }
    // Keeps the session alive, samples the meters every 500 ms and stops when asked, aborted or out of time.
    async function hold({ until, maxMs, onSample, signal, heartbeat, isKeyed = () => true }) {
      const started = monotonic();
      let sawTx = false;
      let lastSample = -Infinity;
      while (monotonic() - started < maxMs) {
        beat();
        if (heartbeat) await heartbeat();
        const keyed = isKeyed() && (info.get(radioId)?.ptt === true || childStateOf(radioId) === "tx");
        sawTx ||= keyed;
        if (keyed && monotonic() - lastSample >= 500) {
          lastSample = monotonic();
          if (onSample(preflightSample(radioId)) === false) break;
        }
        if (signal?.aborted || until(sawTx, keyed)) break;
        await pause(100);
      }
      return sawTx;
    }
    return {
      now: () => Date.now(),
      async identify() {
        const snap = snapshot();
        const profile = configured.find(radio => radio.id === radioId)?.profile ?? null;
        return { profile, model: snap.caps?.model ?? null, firmware: snap.firmware ?? null, swrMeter: makesTones(radioId) || Boolean(findRadio(profile)?.cat?.meters?.swr) };
      },
      async readRx({ settle = false } = {}) {
        // The values to put back at the end: a run may start before the first poll has read them.
        if (settle) await waitUntil(() => Number.isFinite(snapshot().freq) && Boolean(snapshot().mode), 3000);
        const snap = snapshot();
        return { freqHz: snap.freq ?? null, mode: snap.mode ?? null, smeter: Number.isFinite(snap.meters?.smeter?.value) ? snap.meters.smeter.value : null };
      },
      async setFreq(hz) { await cmd({ cmd: "freq", value: hz }); await waitUntil(() => snapshot().freq === hz, 3000); },
      async setMode(mode) { await cmd({ cmd: "mode", value: mode }); },
      async rxAudio(ms) {
        if (!rxAudio.has(radioId)) return { configured: false, packets: 0 };
        const counter = { packets: 0 };
        preflightAudio.set(radioId, counter);
        try { await pause(ms); } finally { preflightAudio.delete(radioId); }
        return { configured: true, packets: counter.packets };
      },
      // Reads real values: up to PREFLIGHT_MENU_SAMPLE menu items (the radio's own menu first, else the front panel).
      // Items the agent cannot read live (501, read-only models) are left out rather than counted as failures.
      async menuRead() {
        runState.step = "menu";
        const reply = await callAs(radioId, "GET /api/settings", {}).catch(() => null);
        if (reply?.status !== 200 || !Array.isArray(reply.body?.settings)) return null;
        const all = reply.body.settings.filter(item => typeof item?.id === "string");
        const menu = all.filter(item => !item.id.startsWith("hl:") && item.id !== "power-w");
        const result = { listed: 0, read: 0, unavailable: 0, failed: 0 };
        for (const item of (menu.length ? menu : all).slice(0, PREFLIGHT_MENU_SAMPLE)) {
          const value = await callAs(radioId, "GET /api/settings/value", { id: item.id }).catch(() => null);
          if (value?.status === 501) continue;
          result.listed += 1;
          if (value?.status === 200 && value.body?.available === false) result.unavailable += 1;
          else if (value?.status === 200) result.read += 1;
          else result.failed += 1;
        }
        return result;
      },
      // One menu write with the agent's own backup and read-back, then the old value back. Receive-class items only.
      async menuWrite() {
        runState.step = "menu-write";
        const reply = await callAs(radioId, "GET /api/settings", {}).catch(() => null);
        if (reply?.status !== 200 || !Array.isArray(reply.body?.settings)) return null;
        const item = reply.body.settings.find(entry => typeof entry?.id === "string" && isMenuSetting(entry.id) && entry.writable === true
          && radioSettings.settingClass(entry) === "rx"
          && ((entry.type === "enum" && Array.isArray(entry.options) && entry.options.length > 1)
            || (entry.type === "number" && Number.isFinite(entry.min) && Number.isFinite(entry.max) && entry.max > entry.min)));
        if (!item) return null;
        const base = { id: item.id, label: String(item.label ?? item.id).slice(0, 120) };
        const current = await callAs(radioId, "GET /api/settings/value", { id: item.id }).catch(() => null);
        if (current?.status !== 200 || current.body?.available === false || current.body?.value === undefined) return { ...base, written: false, restored: true, error: "no se pudo leer el valor actual" };
        const from = String(current.body.value);
        const enumType = item.type === "enum";
        // A number moves by its own step (an FTX-1 delay goes in 20 ms steps), staying inside the range.
        const stride = Number.isFinite(item.step) && item.step > 0 ? item.step : 1;
        const to = enumType ? String(item.options.find(option => String(option.value) !== from).value) : Number(from) + stride <= item.max ? Number(from) + stride : Number(from) - stride;
        const write = value => callAs(radioId, "POST /api/settings", { id: item.id, value, class: "rx" }).catch(error => ({ status: 0, body: { error: error.message } }));
        const first = await write(to);
        const result = { ...base, from, to: String(to) };
        if (first.status !== 200) return { ...result, written: false, restored: first.body?.restored !== false, error: first.body?.error ?? `HTTP ${first.status}` };
        await new Promise(resolve => setTimeout(resolve, PREFLIGHT_WRITE_GAP_MS));
        const back = await write(enumType ? from : Number(from));
        return { ...result, written: true, restored: back.status === 200, ...(back.status === 200 ? {} : { error: back.body?.error ?? `HTTP ${back.status}` }) };
      },
      async transmit(mode, { onSample, signal }) {
        runState.step = `tx-${mode}`;
        // The power the radio is set to, read before keying: above the run's limit nothing is keyed.
        const setW = snapshot().levels?.rfpowerW;
        if (Number.isFinite(setW) && onSample({ powerW: setW, swr: null, alc: null }) === false) return { keyed: false, released: true, rxConfirmedMs: 0 };
        // The QMX only sends CW in CW and makes its tones in DATA. The runner puts the first mode back at the end.
        const wanted = makesTones(radioId) ? { cw: "CW", ft8: "PKTUSB", ft4: "PKTUSB" }[mode] : null;
        if (wanted && snapshot().mode !== wanted) {
          const failed = await cmd({ cmd: "mode", value: wanted }).then(() => null, error => error.message);
          if (failed || !await waitUntil(() => snapshot().mode === wanted, 3000)) return { keyed: false, released: true, rxConfirmedMs: 0, error: failed ?? `la radio no cambió a ${wanted}` };
        }
        const live = () => preflightRuns.get(radioId) === runState && !signal?.aborted;
        const permission = permissionOf(clientId, radioId);
        if (mode === "ft8" || mode === "ft4") {
          const holder = control.holder(radioId);
          const parsed = ftxTx.parseRequest({ mode: mode.toUpperCase(), message: `DE ${runState.run.callsign}`, slot: "even", audioHz: 1500 });
          const session = { ...parsed, clientId, who: PREFLIGHT_WHO, entry: "lan", controlGen: holder?.controlGen, phase: "pending", cancelled: false, timer: null };
          beat();
          ftxSessions.set(radioId, session);
          const startsAt = ftxTx.nextSlotStart(ftxClock.now(), parsed.mode, parsed.slot);
          session.timer = ftxClock.setTimeout(() => { ftxKey(radioId, session).catch(() => ftxClear(radioId, session)); }, Math.max(0, startsAt - ftxClock.now()));
          const maxMs = Math.max(0, startsAt - ftxClock.now()) + ftxTx.maxKeyedMs(parsed.mode) + 5000;
          let stopAt = null;
          // Only this session's own key-down counts: the previous test's TX state may still be on the snapshot.
          const own = () => session.keyedAt !== undefined;
          await hold({
            maxMs, signal, isKeyed: own, onSample: sample => { const go = onSample(sample); if (go === false) stopAt = monotonic(); return go; },
            // TX reaches the snapshot after the key-down reply: "not in TX" only means finished once TX has been seen.
            until: (sawTx, now) => ftxSessions.get(radioId) !== session || (own() && sawTx && !now)
          });
          const startedAt = stopAt ?? monotonic();
          const cut = own() && stopAt === null && startedAt - session.keyedAt < (ftxTx.maxKeyedMs(parsed.mode) / (options.ftxTimeScale ?? 1)) * 0.9;
          if (ftxSessions.get(radioId) === session) ftxCancel(radioId, "preflight");
          return { keyed: own(), cut, ...(await confirmAfter(startedAt)) };
        }
        const window = crypto.randomBytes(16).toString("hex");
        const body = mode === "voice" ? { cmd: "ptt", value: true, voice: true, window, press: 1 } : { cmd: "cw", text: "TEST", wpm: 20, slot: 1, window, press: 1 };
        const tone = mode === "voice" ? await opusTone() : null;
        beat();
        const reply = await keyRadio(clientId, PREFLIGHT_WHO, radioId, permission, body, null, live, { digital: { entry: "lan", mode } });
        if (reply.status !== 200) { const after = await confirmAfter(monotonic()); return { keyed: false, ...after, error: reply.body?.error ?? null }; }
        let sent = 0;
        const heartbeat = () => callAs(radioId, "POST /api/heartbeat", { window, press: 1 }).catch(() => {});
        const pump = tone ? setInterval(() => {
          if (sent >= tone.length) return;
          const frame = Buffer.alloc(5 + tone[sent].length);
          frame[0] = 1;
          frame.writeUInt32BE(sent, 1);
          tone[sent].copy(frame, 5);
          forwardUplink({ clientId, radioId }, frame);
          sent += 1;
        }, 20) : null;
        let cut = false;
        const keyed = await hold({
          maxMs: mode === "voice" ? preflight.LIMITS.voiceMs : preflight.LIMITS.cwMs, signal, onSample, heartbeat,
          until: (sawTx, now) => {
            const ended = sawTx && !now;
            if (mode !== "voice") return ended;
            const sentAll = sent >= tone.length;
            cut = ended && !sentAll;
            return ended || sentAll;
          }
        });
        if (pump) clearInterval(pump);
        return { keyed, cut, ...(await confirmAfter(monotonic())) };
      },
      async restore(previous) {
        runState.step = "restore";
        // The station refuses changes until it has read RX again after the last test: a few tries, then the failure is reported.
        const putBack = async body => {
          for (let attempt = 1; ; attempt += 1) {
            try { return await cmd(body); } catch (error) { if (attempt === 4) throw error; }
            await pause(500);
          }
        };
        if (Number.isSafeInteger(previous.freqHz)) await putBack({ cmd: "freq", value: previous.freqHz });
        if (typeof previous.mode === "string" && previous.mode) await putBack({ cmd: "mode", value: previous.mode });
      },
      async release() { await dropClient(clientId, "preflight"); clearIdle(clientId); clientBeatAt.delete(clientId); }
    };
  }

  function startPreflight(body) {
    const radioId = body?.radioId;
    if (typeof radioId !== "string" || !stationOf.has(radioId)) return { ok: false, code: "RADIO_UNKNOWN" };
    if (preflightRuns.has(radioId)) return { ok: false, code: "RUNNING" };
    if (reservedFields(radioId).adminTxEnabled !== true) return { ok: false, code: "TX_NOT_ENABLED" };
    let run;
    try { run = preflight.validateRun(body, { bandsOf: hz => bandOf(hz), supported: preflightSupported(radioId) }); }
    catch (error) { return { ok: false, code: "RUN_INVALID", message: error.message }; }
    if (run.modes.some(mode => mode === "ft8" || mode === "ft4")) {
      try { ftxTx.parseRequest({ mode: "FT8", message: `DE ${run.callsign}`, slot: "even", audioHz: 1500 }); }
      catch { return { ok: false, code: "RUN_INVALID", message: "El indicativo no se puede codificar en FT8." }; }
    }
    const clientId = preflightClientOf(radioId);
    const holder = control.holder(radioId);
    if ((holder && holder.clientId !== clientId) || transmitting(radioId) || stateOf(radioId) !== "rx") return { ok: false, code: "BUSY" };
    const plan = BAND_PLAN[run.band];
    const runState = {
      run, step: "start", reportId: null, controller: new AbortController(),
      permission: { listen: true, control: true, transmit: true, bands: [{ name: run.band, minHz: plan[0], maxHz: plan[1] }], maxPowerW: run.powerLimitW, transmitRemote: false }
    };
    preflightRuns.set(radioId, runState);
    if (!claimFor(clientId, radioId).ok) { preflightRuns.delete(radioId); return { ok: false, code: "BUSY" }; }
    log(`Equipo ${radioId}: preflight iniciado por el titular (${run.modes.join(", ")}).`);
    (async () => {
      let report = null;
      try { report = await preflight.runPreflight(preflightIo(radioId, runState), run, { signal: runState.controller.signal }); }
      catch (error) { log(`Equipo ${radioId}: preflight interrumpido (${error.message}).`); }
      try {
        if (report) {
          if (closing && report.outcome === "cancelled") report.outcome = "interrupted";
          preflightStore.save(report);
          runState.reportId = report.id;
          log(`Equipo ${radioId}: preflight ${report.id} terminado (${report.outcome}).`);
        }
      } catch (error) { log(`Equipo ${radioId}: no se ha podido guardar el preflight (${error.message}).`); }
      finally { preflightRuns.delete(radioId); preflightLast.set(radioId, report?.id ?? null); }
    })();
    return { ok: true };
  }

  // ---- HTTP ----
  const send = (response, status, body, headers = {}) => {
    const payload = typeof body === "string" ? body : JSON.stringify(body);
    response.writeHead(status, { "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8", ...headers });
    response.end(payload);
  };
  const forbid = response => send(response, 403, { error: "Sin permiso." });
  const hasExactly = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

  function readBody(request, limit = CENTRAL_BODY_LIMIT) {
    return new Promise((resolve, reject) => {
      const tooBig = () => reject(Object.assign(new Error("Cuerpo demasiado grande."), { status: 413 }));
      if (Number(request.headers["content-length"]) > limit) { request.resume(); tooBig(); return; }
      let size = 0;
      let rejected = false;
      const chunks = [];
      request.on("data", chunk => {
        size += chunk.length;
        if (size > limit) { if (!rejected) { rejected = true; tooBig(); } return; }
        chunks.push(chunk);
      });
      request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      request.on("error", reject);
    });
  }

  async function readJson(request, limit) {
    if (!/^application\/json\s*(?:;|$)/i.test(request.headers["content-type"] || "")) throw Object.assign(new Error("Se requiere application/json."), { status: 415 });
    const text = await readBody(request, limit);
    try { return JSON.parse(text); } catch { throw Object.assign(new Error("JSON no válido."), { status: 400 }); }
  }

  function identify(request, url) {
    if (closing) return null;
    const header = request.headers.authorization;
    let token = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
    if (header === undefined && request.method === "GET" && url.pathname === "/api/events") {
      const supplied = url.searchParams.getAll("token");
      if (supplied.length === 1) [token] = supplied;
    }
    return auth.authenticate(token);
  }

  // Decided by the socket that received the request, never by anything the client sends. Relayed sockets are the ones
  // this central itself wrapped in TLS (see acceptRelayed); no client byte can mark a socket.
  const relayed = new WeakSet();
  const entryOf = socket => (relayed.has(socket) ? "relay" : inSubnet(socket.remoteAddress, lan.cidr) ? "lan" : "other");
  const RELAYED_MAX = 64;
  const relayedOpen = new Set();
  let relayLink = null;

  // The client's TLS runs end to end through the relay: this central finishes the handshake with its own key,
  // in memory, so the bytes never reach a local port and the LAN-only connection guard is not involved.
  function acceptRelayed(raw) {
    if (closing || relayedOpen.size >= RELAYED_MAX) { raw.destroy(); return; }
    const secureContext = tls.createSecureContext({ key: identity.key, cert: identity.cert, minVersion: "TLSv1.2" });
    const socket = new tls.TLSSocket(raw, { isServer: true, secureContext });
    relayed.add(socket);
    relayedOpen.add(socket);
    socket.once("close", () => relayedOpen.delete(socket));
    socket.on("error", () => socket.destroy());
    const timer = setTimeout(() => socket.destroy(), netTimeoutMs);
    timer.unref?.();
    socket.once("secure", () => { clearTimeout(timer); server.emit("secureConnection", socket); });
    socket.once("close", () => clearTimeout(timer));
  }

  function applyRelay() {
    relayLink?.close();
    relayLink = null;
    const credentials = closing ? null : store.relayCredentials();
    for (const socket of [...relayedOpen]) socket.destroy();
    if (!credentials) return;
    relayLink = createRelayLink({
      address: credentials.address, secret: credentials.secret, stationId: store.data().agentId,
      onChannel: acceptRelayed, log: message => log(message), backoff: options.relayBackoff
    });
    relayLink.start();
  }

  // Relayed clients all arrive from the relay, so they cannot share an address bucket: a registered client has its own
  // bucket, and everything else (unknown ids, enrolments, junk) shares one that can never starve a registered client.
  const relayBuckets = new Map();
  const RELAY_LIMIT = 30;
  const RELAY_WINDOW_MS = 60_000;
  const RELAY_MAX_BUCKETS = 1024;
  function relayAllow(key) {
    const time = authNow();
    const recent = list => list.filter(at => !(time - at >= RELAY_WINDOW_MS));
    if (!relayBuckets.has(key) && relayBuckets.size >= RELAY_MAX_BUCKETS) {
      for (const [name, list] of relayBuckets) if (!recent(list).length) relayBuckets.delete(name);
      if (relayBuckets.size >= RELAY_MAX_BUCKETS) key = "anonymous";
    }
    const list = recent(relayBuckets.get(key) ?? []);
    const allowed = list.length < RELAY_LIMIT;
    if (allowed) list.push(time);
    relayBuckets.set(key, list);
    return allowed;
  }

  async function handlePublic(request, response, route) {
    const isRelayed = relayed.has(request.socket);
    if (!isRelayed && !publicLimiter.allow(request.socket.remoteAddress)) { send(response, 429, { error: "Demasiadas peticiones." }); return; }
    let body;
    try { body = await readJson(request); } catch (error) { send(response, error.status || 400, { error: error.status ? error.message : "Cuerpo no válido." }); return; }
    const fields = V2_PUBLIC_FIELDS[route];
    if (!hasExactly(body, fields) || fields.some(field => typeof body[field] !== "string")) { send(response, 400, { error: "Cuerpo no válido." }); return; }
    if (isRelayed) {
      let known = false;
      try { known = typeof body.clientId === "string" && !!store.getClient(body.clientId); } catch { /* unknown */ }
      if (!relayAllow(known ? `client:${body.clientId}` : "anonymous")) { send(response, 429, { error: "Demasiadas peticiones." }); return; }
    }
    try {
      let result;
      if (route === "POST /api/v2/enroll/start") result = auth.startEnroll(body);
      else if (route === "POST /api/v2/enroll/status") result = auth.enrollStatus(body);
      else if (route === "POST /api/v2/session/challenge") result = auth.challenge(body.clientId);
      else result = auth.openSession(body);
      const { expiresAt, ...reply } = result;
      // A client enrolled before the relay was set up learns it here, inside its pinned TLS; null means there is none any more.
      if (route === "POST /api/v2/session") reply.relay = store.relay()?.address ?? null;
      if (expiresAt !== undefined) reply.expiresInMs = Math.max(0, Math.floor(expiresAt - authNow())) || 0;
      send(response, 200, reply);
    } catch (error) {
      if (["INVITE_INVALID", "LOGIN_REFUSED"].includes(error?.code)) { send(response, 403, { error: "Solicitud rechazada." }); return; }
      log("Error interno en una petición de acceso.");
      send(response, 500, { error: "Error interno." });
    }
  }

  // `?radio=<id>`. Without it only a central running a single radio (else a single registered one) answers, so phase 1 clients keep working.
  function resolveRadio(url) {
    const asked = url.searchParams.getAll("radio");
    if (asked.length > 1) return { status: 400, error: "Equipo no válido." };
    if (asked.length === 1) return stationOf.has(asked[0]) ? { radioId: asked[0] } : { status: 404, error: "Equipo no encontrado." };
    if (supervised.size === 1) return { radioId: [...supervised][0] };
    return stationOf.size === 1 ? { radioId: [...stationOf.keys()][0] } : { status: 400, error: "Falta el equipo." };
  }

  const bandName = (permission, freq) => (Number.isFinite(freq) ? permission?.bands?.find(band => freq >= band.minHz && freq <= band.maxHz)?.name ?? null : null);

  // In split or satellite mode the transmit frequency is another one; null while the agent does not know it.
  const emissionFreq = snapshot => (snapshot?.split ? snapshot.txFreq : snapshot?.freq);

  // The radio's rated power, set by the administrator. A test that injects the TX fields keeps the fixed rig maximum.
  // The catalog's maximum output for the radio's profile is a floor: an owner who types less cannot make the watts look smaller.
  function knownMaxPowerOf(radioId) {
    const profile = configured.find(radio => radio.id === radioId)?.profile;
    const value = profile ? findRadio(profile)?.maxPowerW : undefined;
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  function ratedPowerOf(radioId) {
    if (typeof txFields === "function") return rigMaxPowerW;
    try {
      const tx = store.radioTx(stationOf.get(radioId)?.id, radioId);
      if (tx.enabled !== true || !Number.isFinite(tx.ratedPowerW) || tx.ratedPowerW <= 0) return null;
      return Math.max(tx.ratedPowerW, knownMaxPowerOf(radioId) ?? 0);
    } catch { return null; }
  }

  // A receive-only backend (Hamlib declares no set_ptt) can never be keyed over CAT, whatever the administrator enabled.
  // A model missing from the capabilities file is not blocked by this rule.
  const hamlibCaps = (() => { try { return loadCaps(); } catch { return null; } })();
  function noCatPtt(radioId) {
    const model = configured.find(radio => radio.id === radioId)?.model;
    return Number.isInteger(model) && hamlibCaps?.backends?.[String(model)]?.handlers?.set_ptt === false;
  }

  // One evaluation of the permit for keying and for the audio hello. It reserves nothing: `groupResult` comes from the caller.
  function permitVerdict(clientId, operatorId, radioId, permission, entry, groupResult, wouldClaim = false) {
    if (noCatPtt(radioId)) return "Este equipo no admite PTT por CAT.";
    const snapshot = info.get(radioId)?.snapshot;
    const rated = ratedPowerOf(radioId);
    const level = snapshot?.levels?.rfpower;
    // The measured watts (FTX-1 PC read) are what the radio is set to whatever the head; the Hamlib fraction saturates with an SPA-1.
    const setW = snapshot?.levels?.rfpowerW;
    const known = rated !== null && Number.isFinite(setW) && setW >= 0;
    return evaluateTxPermit({
      radio: reservedFields(radioId), groupShared: groupOf(radioId).length > 1, entry,
      client: { active: true, id: clientId, operatorId }, controlHolder: control.holder(radioId)?.clientId ?? (wouldClaim ? clientId : null),
      permission: { transmit: permission?.transmit, bands: (permission?.bands ?? []).map(band => band.name), maxPowerW: permission?.maxPowerW, transmitRemote: permission?.transmitRemote },
      request: { band: bandName(permission, emissionFreq(snapshot)), powerW: rated === null ? null : known ? setW : Number.isFinite(level) ? level * rated : rated, ...(rated !== null && !known && !Number.isFinite(level) ? { powerUnknown: true } : {}) },
      groupTx: groupResult,
      // The internal agent applies its own guards to the command itself.
      existingGuards: null
    });
  }

  // Why this client could not transmit on this radio right now, or null. Used by the audio hello; it never reserves the group.
  // `wouldClaim`: a free radio is taken by the first command, so a client without a holder is judged as the future holder (state reports only).
  // `report`: the answer is only shown (state, audio hello), so a member currently in "rx" counts as freshly confirmed. Keying paths leave it off.
  function txRefusalFor(clientId, operatorId, radioId, entry, wouldClaim = false, report = wouldClaim) {
    const gate = preflightGate(clientId, radioId, null);
    if (gate) return gate;
    const group = groupOf(radioId);
    if (localBlocked(radioId)) return localReason(radioId);
    if (group.some(id => control.isBlocked(id))) return "Equipo bloqueado: el administrador debe desbloquearlo.";
    if (group.some(id => changing.has(id))) return "Hay un cambio de accesorios en curso.";
    const permission = permissionOf(clientId, radioId);
    // State reports only: keyRadio refreshes stale RX reads before keying, so the age of the confirmation must not
    // disable the console. Members that are currently "rx" count as freshly confirmed; any other state still refuses.
    const reported = report ? new Map([...states()].map(([id, entry]) => [id, entry.state === "rx" ? { ...entry, rxConfirmedAt: monotonic() } : entry])) : states();
    const probe = groupTx.check(radioId, reported);
    return permitVerdict(clientId, operatorId, radioId, permission, entry, probe.reason === "ALREADY_TRANSMITTING" ? { ok: true } : probe, wouldClaim);
  }

  // Remote CW follows the administrator's switch, which is saved with the radio's TX. The agent starts with it off.
  // The IC-705 is left out: its text goes through Hamlib, which has no order to stop a message in progress.
  const cwSupported = radioId => ["ftx1", "qmx"].includes(cwNative[configured.find(radio => radio.id === radioId)?.profile]);
  const cwSent = new Map();
  function syncCw() {
    for (const { id } of configured) {
      const seen = info.get(id)?.snapshot?.cw?.enabled;
      if (typeof seen !== "boolean" || !cwSupported(id)) continue;
      let wanted = false;
      try { const tx = store.radioTx(stationOf.get(id)?.id, id); wanted = tx.enabled === true && tx.cw === true; } catch { /* closed */ }
      // An agent that restarted reports it off again; one that was never told keeps its own setting.
      if (wanted ? !seen : seen && cwSent.get(id) === true) { if (supervisor.send(id, { type: "cw-enabled", radioId: id, enabled: wanted })) cwSent.set(id, true); }
    }
  }

  const txSessions = new Map();
  // Radios whose agent holds an open verdict from this central.
  const openVerdicts = new Set();

  // Radios already being stopped because the permit no longer holds, so the 250 ms loop does not stack stops.
  const permitStops = new Set();
  // When the administrator switches a radio's TX off (or its configuration changes), the agent is told to close and anything it keyed is stopped.
  // A keyed radio is also judged again with the full permit every cycle: a lowered maxPowerW or a removed transmitRemote stops it.
  function closeDisabledTx() {
    for (const [radioId, session] of [...txSessions]) {
      if (permitStops.has(radioId) || reservedFields(radioId).adminTxEnabled !== true) continue;
      if (!reserved.has(radioId) && info.get(radioId)?.agentTx !== true) continue;
      let refusal;
      try { refusal = txRefusalFor(session.clientId, session.operatorId, radioId, session.entry); } catch { refusal = "error"; }
      if (refusal === null) continue;
      log(`Transmisión detenida en el equipo ${radioId}: el permiso ya no la autoriza.`);
      permitStops.add(radioId);
      stopRadio(radioId).then(reply => { if (reply.status !== 200) holdUnconfirmed(radioId); }).catch(() => holdUnconfirmed(radioId)).finally(() => permitStops.delete(radioId));
    }
    for (const radioId of [...openVerdicts]) {
      if (reservedFields(radioId).adminTxEnabled === true) continue;
      openVerdicts.delete(radioId);
      supervisor.send(radioId, { type: "tx-permit", radioId, verdict: "TX no activada por el administrador para este equipo.", from: "central" });
      if (reserved.has(radioId) || info.get(radioId)?.agentTx === true) {
        stopRadio(radioId).then(reply => { if (reply.status !== 200) holdUnconfirmed(radioId); }).catch(() => holdUnconfirmed(radioId));
      }
    }
  }
  // The operations log of the access store; a failed write never blocks keying or un-keying.
  function logTx(event, radioId, details) {
    // The owner's preflight is no enrolled operator or client: it is logged under its own event names, without them.
    const own = typeof details.clientId === "string" && details.clientId.startsWith(PREFLIGHT_CLIENT);
    const who = own ? {} : { operatorId: details.operatorId, clientId: details.clientId };
    try { store.record(own ? `preflight-${event}` : event, { ...who, stationId: stationOf.get(radioId)?.id, radioId, entry: details.entry, ...(details.band ? { band: details.band } : {}), ...(details.mode ? { mode: details.mode } : {}) }); }
    catch { log("No se pudo anotar la transmisión."); }
  }
  function beginTxLog(radioId, details) {
    if (txSessions.has(radioId)) return false;
    txSessions.set(radioId, { ...details, since: new Date().toISOString() });
    logTx("tx-start", radioId, details);
    return true;
  }
  function finishTxLog(radioId) {
    const details = txSessions.get(radioId);
    if (!details) return;
    txSessions.delete(radioId);
    logTx("tx-end", radioId, details);
  }

  // ---- FT8/FT4 transmission synthesised at the station ----
  // One operator request is one transmission: at most one session per radio, no queue, and the session is removed when the
  // radio unkeys, so nothing repeats. The station clock (options.ftxClock in tests) only decides when the slot starts; the key
  // goes through keyRadio, so the TX permit and every guard apply at that moment.
  const ftxClock = options.ftxClock ?? { now: Date.now, setTimeout: (fn, ms) => { const timer = setTimeout(fn, ms); timer.unref?.(); return timer; }, clearTimeout };
  const ftxSessions = new Map();
  const FTX_BACKSTOP_MS = 3000;
  // The client's own heartbeat (1 s) must keep arriving: the central's heartbeats to the agent say nothing about the operator.
  const FTX_CLIENT_BEAT_MS = 1500;
  const clientBeatAt = new Map();

  function ftxClientAlive(radioId, session) {
    const permission = permissionOf(session.clientId, radioId);
    return control.holder(radioId)?.clientId === session.clientId && control.holder(radioId)?.controlGen === session.controlGen &&
      permission?.control === true && permission.transmit === true &&
      streamCount(session.clientId) > 0 &&
      monotonic() - (clientBeatAt.get(session.clientId) ?? -Infinity) < FTX_CLIENT_BEAT_MS;
  }

  function ftxClear(radioId, session) {
    ftxClock.clearTimeout(session.timer);
    if (ftxSessions.get(radioId) === session) ftxSessions.delete(radioId);
  }

  // Cancels a pending request, or unkeys one in progress; the stop is confirmed like any other.
  function ftxCancel(radioId, reason) {
    const session = ftxSessions.get(radioId);
    if (!session) return;
    session.cancelled = true;
    ftxClear(radioId, session);
    log(`Transmisión FT8/FT4 cancelada en el equipo ${radioId} (${reason}).`);
    if (session.phase === "keyed") stopRadio(radioId).then(reply => { if (reply.status !== 200) holdUnconfirmed(radioId); }, () => holdUnconfirmed(radioId));
  }

  // Every 250 ms: the keyed session is kept alive with the heartbeat the agent requires, but only while its client is.
  function ftxTick() {
    for (const [radioId, session] of [...ftxSessions]) {
      if (!ftxClientAlive(radioId, session)) { ftxCancel(radioId, "operador desconectado o sin control"); continue; }
      if (session.phase !== "keyed") continue;
      if (monotonic() - session.keyedAt > ftxTx.maxKeyedMs(session.mode) + FTX_BACKSTOP_MS) { ftxCancel(radioId, "tiempo máximo"); continue; }
      callRadio(radioId, { type: "call", route: "POST /api/heartbeat", clientId: session.clientId, permission: permissionView(permissionOf(session.clientId, radioId), radioId), body: { window: session.window, press: session.press } }, 1000).catch(() => {});
    }
  }

  async function ftxKey(radioId, session) {
    if (ftxSessions.get(radioId) !== session || session.cancelled) return;
    if (!ftxClientAlive(radioId, session)) { ftxCancel(radioId, "operador desconectado o sin control"); return; }
    session.phase = "keying";
    session.window = crypto.randomBytes(16).toString("hex");
    session.press = 1;
    const live = () => ftxSessions.get(radioId) === session && !session.cancelled;
    let reply;
    try {
      reply = await keyRadio(session.clientId, session.who, radioId, permissionOf(session.clientId, radioId),
        { cmd: "ptt", value: true, window: session.window, press: session.press }, null, live, { digital: { entry: session.entry, mode: session.mode } });
    } catch { reply = { status: 500 }; }
    if (reply.status !== 200) {
      ftxClear(radioId, session);
      log(`Transmisión FT8/FT4 no iniciada en el equipo ${radioId} (${reply.status}).`);
      return;
    }
    // Cancelled while the key command was in flight: the radio is keyed now and is stopped at once.
    if (!live()) {
      stopRadio(radioId).then(stopped => { if (stopped.status !== 200) holdUnconfirmed(radioId); }, () => holdUnconfirmed(radioId));
      return;
    }
    session.phase = "keyed";
    session.keyedAt = monotonic();
    supervisor.send(radioId, { type: "tx-ftx", radioId, mode: session.mode, message: session.message, slot: session.slot, audioHz: session.audioHz });
  }

  // The radio reported PTT off: the transmission is over and nothing follows it.
  function ftxFinished(radioId) {
    const session = ftxSessions.get(radioId);
    if (session?.phase === "keyed") ftxClear(radioId, session);
  }

  // Losing control (released, dropped, blocked, radio gone) cancels the request: nothing transmits without its operator.
  control.onChange(event => { if (event.radioId && ["release", "drop", "blocked"].includes(event.type)) ftxCancel(event.radioId, event.type); });

  // Key-downs that are still on their way to the agent, per radio. A PTT off or CW stop that reaches the central meanwhile
  // cancels them: the stop is sent at once and goes ahead, so a key-down sent later would key a radio nobody holds.
  const keyAttempts = new Map();
  function cancelKeyAttempts(radioId) {
    for (const attempt of keyAttempts.get(radioId) ?? []) attempt.cancelled = true;
  }

  async function keyRadio(clientId, who, radioId, permission, rawBody, request, still = () => true, options = {}) {
    const attempt = { cancelled: false };
    if (!keyAttempts.has(radioId)) keyAttempts.set(radioId, new Set());
    keyAttempts.get(radioId).add(attempt);
    try { return await keyRadioNow(attempt, clientId, who, radioId, permission, rawBody, request, still, options); }
    finally {
      const open = keyAttempts.get(radioId);
      open.delete(attempt);
      if (open.size === 0) keyAttempts.delete(radioId);
    }
  }

  // Order matters: nothing between the reservation and the permit awaits, so two requests cannot both reserve a group.
  async function keyRadioNow(attempt, clientId, who, radioId, permission, rawBody, request, still, { digital = null } = {}) {
    // `voice` is the central's own request flag: the agent never sees it in the command.
    const { voice: voiceFlag, ...body } = rawBody;
    const voice = body.cmd === "ptt" && body.value === true && voiceFlag === true;
    if (voice && !txAudio.has(radioId)) return { status: 403, body: { error: NO_AUDIO_OUTPUT } };
    // Modes the owner's validated preflight did not pass stay closed: a station-synthesised send carries its own mode.
    const gateMode = digital ? digital.mode ?? null : body.cmd === "cw" ? "cw" : body.cmd === "ptt" && body.value === true ? "voice" : null;
    const gate = preflightGate(clientId, radioId, gateMode);
    if (gate) return { status: 403, body: { error: gate } };
    const fields = reservedFields(radioId);
    const group = groupOf(radioId);
    const blockedIn = members => members.some(id => control.isBlocked(id));
    if (group.some(id => changing.has(id))) return { status: 409, body: { error: "Hay un cambio de accesorios en curso." } };
    if (localBlocked(radioId)) return { status: 403, body: { error: localReason(radioId) } };
    if (blockedIn(group)) return { status: 409, body: { error: "Equipo bloqueado: el administrador debe desbloquearlo." } };
    if (fields.adminTxEnabled === true) {
      // Fresh reads for the members whose confirmation is old; the stamp is the central's, taken after the reply.
      await Promise.all(group.map(async id => {
        const record = info.get(id);
        if (stateOf(id) !== "rx" || (record?.rxAt != null && monotonic() - record.rxAt < RX_REFRESH_MS)) return;
        const reply = await callRadio(id, { type: "confirm-rx" }, CONFIRM_TIMEOUT_MS);
        if (reply.status === 200) recordOf(id).rxAt = monotonic();
      }));
    }
    // Everything below runs in one synchronous block: what was true before the awaits is checked again here.
    if (!still()) return { status: 401, body: { error: "Sesión no válida." } };
    if (attempt.cancelled) return { status: 409, body: { error: "Transmisión cancelada." } };
    const current = groupOf(radioId);
    if (current.some(id => changing.has(id))) return { status: 409, body: { error: "Hay un cambio de accesorios en curso." } };
    if (localBlocked(radioId)) return { status: 403, body: { error: localReason(radioId) } };
    if (blockedIn(current)) return { status: 409, body: { error: "Equipo bloqueado: el administrador debe desbloquearlo." } };
    permission = permissionOf(clientId, radioId);
    if (permission?.listen !== true || permission.control !== true) return { status: 403, body: { error: "Sin permiso." } };
    if (control.holder(radioId)?.clientId !== clientId) return { status: 409, body: { error: notHeld(radioId) } };
    const probe = groupTx.check(radioId, states());
    // A station-synthesised transmission never joins a key-down that is already on: that radio is in use.
    if (digital && probe.reason === "ALREADY_TRANSMITTING") return { status: 409, body: { error: "El equipo ya está transmitiendo." } };
    let began = false;
    let result;
    if (probe.reason === "ALREADY_TRANSMITTING") result = { ok: true };
    else { result = groupTx.tryBegin(radioId, states()); began = result.ok; }
    const entry = digital ? digital.entry : entryOf(request.socket);
    const verdict = permitVerdict(clientId, who.operatorId, radioId, permission, entry, result);
    if (verdict !== null) {
      if (began) groupTx.end(radioId);
      return { status: 403, body: { error: verdict } };
    }
    if (began) { remoteActivity.add(radioId); reserved.set(radioId, { replied: false }); }
    const give = supervisor.send(radioId, { type: "tx-permit", radioId, verdict: null, from: "central" });
    if (give) openVerdicts.add(radioId);
    if (!give) { if (began) endTx(radioId); return { status: 503, body: { error: "Equipo no disponible." } }; }
    // A key-down is audited from the moment the command is sent: the agent may key the radio and still reply 409/502/504.
    const keysDown = body.cmd !== "amp" && !(body.cmd === "ptt" && body.value === false);
    let logged = false;
    if (keysDown) {
      const snapshot = info.get(radioId)?.snapshot;
      logged = beginTxLog(radioId, { operatorId: who.operatorId, clientId, entry, band: bandName(permission, emissionFreq(snapshot)), mode: typeof snapshot?.mode === "string" ? snapshot.mode : null });
    }
    const reply = await callRadio(radioId, { type: "call", route: "POST /api/cmd", clientId, permission: permissionView(permission, radioId), body });
    if (reply.status === 504) {
      // The agent never answered: the command may have keyed the radio. Stop it; if that is not confirmed, keep it blocked and reserved.
      // A confirmed stop closes the log through endTx; an unconfirmed one keeps the reservation and the log open until the hold ends (endTx).
      if ((await stopRadio(radioId)).status !== 200) { holdUnconfirmed(radioId); if (logged && !began) finishTxLog(radioId); }
    } else if (reply.status !== 200) {
      if (began) endTx(radioId);
      else if (logged) finishTxLog(radioId);
    }
    else {
      if (reserved.has(radioId)) reserved.get(radioId).replied = true;
      if (keysDown) {
        // Only this client's voice PTT opens the uplink; the agent is told so it accepts audio for this key-down only.
        if (body.cmd === "ptt") {
          const session = txSessions.get(radioId);
          if (session?.clientId === clientId) session.voice = voice;
          if (voice) supervisor.send(radioId, { type: "tx-voice", radioId, on: true });
        }
      }
    }
    return reply;
  }

  function startStream(response, clientId, radioId, operatorId, network) {
    const own = [...streams].filter(entry => entry.clientId === clientId);
    for (const entry of own.slice(0, Math.max(0, own.length - STREAMS_PER_CLIENT + 1))) closeStream(entry);
    if (streams.size >= MAX_STREAMS) { send(response, 429, { error: "Demasiadas conexiones." }); return; }
    response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    const entry = { response, clientId, radioId, operatorId, network, last: "" };
    streams.add(entry);
    clearIdle(clientId);
    response.on("close", () => { streams.delete(entry); armIdle(clientId); });
    response.write("retry: 1000\n\n");
    pushState(entry, true);
  }

  function closeStream(entry) {
    streams.delete(entry);
    entry.response.destroy();
  }

  function viewFor(entry) {
    const holder = control.holder(entry.radioId);
    const base = info.get(entry.radioId)?.snapshot ?? {};
    const txReason = txRefusalFor(entry.clientId, entry.operatorId, entry.radioId, entry.network, true);
    return { ...base, preflight: preflightStatusOf(entry.radioId), txEnabled: txReason === null, txReason, controlAllowed: permissionOf(entry.clientId, entry.radioId)?.control === true, connected: stateOf(entry.radioId) !== "offline" && base.connected !== false, state: stateOf(entry.radioId), operator: !holder ? null : holder.clientId === entry.clientId ? "me" : "other", ...(localBlocked(entry.radioId) ? { inPerson: true } : {}) };
  }

  function pushState(entry, force = false) {
    if (permissionOf(entry.clientId, entry.radioId)?.listen !== true) { closeStream(entry); return; }
    const text = JSON.stringify(viewFor(entry));
    if (!force && text === entry.last) return;
    entry.last = text;
    try { entry.response.write(`data: ${text}\n\n`); } catch { closeStream(entry); }
  }

  async function handleApi(request, response, url) {
    const route = `${request.method} ${url.pathname}`;
    const need = Object.hasOwn(CENTRAL_ROUTES, route) ? CENTRAL_ROUTES[route] : null;
    if (need === "public") { await handlePublic(request, response, route); return; }
    const who = identify(request, url);
    if (!who) { send(response, 401, { error: "Sesión no válida." }, { "WWW-Authenticate": "Bearer" }); return; }
    const { clientId } = who;
    if (need === null) { send(response, 404, { error: "not_offered" }); return; }
    const still = () => identify(request, url)?.clientId === clientId;
    const expired = () => send(response, 401, { error: "Sesión no válida." }, { "WWW-Authenticate": "Bearer" });

    if (url.pathname === "/api/cw/memories") {
      let body;
      if (request.method === "POST") {
        try { body = await readJson(request, CENTRAL_BODY_LIMIT); }
        catch (error) { send(response, error.status || 400, { error: error.message }); return; }
        if (!still()) { expired(); return; }
        if (!body || Object.keys(body).length !== 2 || !Number.isInteger(body.slot) || body.slot < 1 ||
          body.slot > 8 || typeof body.text !== "string") {
          send(response, 400, { error: "Memoria CW no válida." });
          return;
        }
      }
      const operator = store.getOperator(who.operatorId);
      const memory = createMemoryStore({ dir: path.join(configDir, "operator-logs", who.operatorId) });
      let memories = memory.get("owner");
      if (body) {
        memories[body.slot - 1] = body.text;
        try { memories = memory.set("owner", memories); }
        catch (error) {
          if (!(error instanceof CwError)) throw error;
          send(response, 400, { error: error.message });
          return;
        }
      }
      send(response, 200, { memories, callsign: operator?.callsign || "", slotUpdates: true });
      return;
    }

    if (route === "GET /api/dxcluster") {
      // New or worked is told from this operator's own book, never from another's.
      let contacts = null;
      try { contacts = workedBy(who.operatorId); }
      catch (error) { log(`dxcluster: libro no disponible (${error.message})`); }
      send(response, 200, dxCluster.snapshot(contacts));
      return;
    }

    if (url.pathname === "/api/qso" || url.pathname === "/api/qso/import" || url.pathname === "/api/qso.adif") {
      const importing = route === "POST /api/qso/import";
      if (importing) {
        if (importsInFlight.has(who.operatorId)) { send(response, 429, { error: "Ya hay una importación en curso." }); return; }
        importsInFlight.add(who.operatorId);
      }
      try {
        let body;
        if (request.method === "POST") {
          try { body = await readJson(request, importing ? IMPORT_LIMIT_BYTES : CENTRAL_BODY_LIMIT); }
          catch (error) { send(response, error.status || 400, { error: error.message }); return; }
          if (!still()) { expired(); return; }
        }
        const book = createQslService({ dir: path.join(configDir, "operator-logs", who.operatorId),
          config: { callsign: store.getOperator(who.operatorId)?.callsign } });
        const result = route === "GET /api/qso" ? book.list() :
          route === "GET /api/qso.adif" ? await book.exportAdif() :
          importing ? await book.importAdif(body) : await book.add(body);
        if (!still()) { expired(); return; }
        send(response, result.status, result.body, result.headers);
      } finally { if (importing) importsInFlight.delete(who.operatorId); }
      return;
    }

    if (route === "GET /api/v2/stations") {
      const stations = [];
      for (const station of store.data().stations) {
        const radios = station.radios.filter(radioId => permissionOf(clientId, radioId)?.listen === true);
        if (radios.length) stations.push({ id: station.id, name: station.name, timeZone: station.timeZone, radios, radioStates: radios.map(id => {
          const source = iqSources.get(id);
          const iq = [source?.rtl0 && "rtl0", source?.sdrpp && permissionOf(clientId, id)?.control === true && "sdrpp"].filter(Boolean);
          return { id, state: stateOf(id), ...(iq.length ? { iq } : {}) };
        }) });
      }
      send(response, 200, { agentId: data.agentId, agentName: data.agentName, stations });
      return;
    }

    if (url.pathname === "/api/v2/turns") {
      const me = { clientId, operatorId: who.operatorId };
      turns.seen(clientId);
      if (request.method === "POST") {
        let body = null;
        try { body = await readJson(request); } catch { /* refused below */ }
        if (!still()) { expired(); return; }
        const keys = { join: ["action", "radio"], leave: ["action", "radio"], reserve: ["action", "radio", "start", "end"], cancel: ["action", "radio", "id"] };
        if (typeof body?.radio !== "string" || !Object.hasOwn(keys, body.action) || !hasExactly(body, keys[body.action])) { send(response, 400, { error: "Turno no válido." }); return; }
        const granted = stationOf.has(body.radio) ? permissionOf(clientId, body.radio) : null;
        if (granted?.listen !== true) { send(response, 404, { error: "Equipo no encontrado." }); return; }
        if (granted.control !== true) { forbid(response); return; }
        // Turns for the control are for the station's own network; from outside only reservations are taken.
        if (body.action === "join" && entryOf(request.socket) !== "lan") { send(response, 403, { error: "Los turnos solo se piden desde la red de la estación. Desde fuera puedes reservar." }); return; }
        if (body.action === "join" && control.holder(body.radio)?.clientId === clientId) { send(response, 409, { error: "Ya tienes el control." }); return; }
        let result;
        try { result = body.action === "join" ? turns.join(body.radio, me) : body.action === "leave" ? turns.leave(body.radio, me) : turns[body.action](body.radio, { ...me, id: body.id, start: body.start, end: body.end }); }
        catch { send(response, 500, { error: "No se ha podido guardar la reserva." }); return; }
        const errors = { free: "El equipo está libre: puedes tomar el control sin turno.", full: "La cola de turnos está llena.", time: "Reserva entre 10 minutos y 4 horas, como máximo a 14 días.",
          overlap: "Ese horario ya está reservado.", limit: "Has llegado al máximo de reservas.", unknown: "Reserva no encontrada." };
        if (result.ok) send(response, 200, result); else send(response, result.reason === "unknown" ? 404 : result.reason === "time" ? 400 : 409, { error: errors[result.reason] });
        return;
      }
      const radios = [];
      for (const [id, station] of stationOf) {
        const granted = permissionOf(clientId, id);
        if (granted?.listen !== true) continue;
        const holder = control.holder(id);
        radios.push({ id, station: station.name, state: stateOf(id), transmitting: transmitting(id), holder: holder === null ? null : holder.clientId === clientId ? "me" : "other", control: granted.control === true, ...turns.view(id, me) });
      }
      send(response, 200, { lan: entryOf(request.socket) === "lan", radios });
      return;
    }

    const releaseCurrent = route === "POST /api/v2/control/release" && !url.searchParams.has("radio");
    const heldRadio = releaseCurrent ? control.radioOf(clientId) : null;
    if (releaseCurrent && !heldRadio) {
      if ((await readBody(request)) !== "") { send(response, 400, { error: "Esta petición no admite cuerpo." }); return; }
      if (!still()) { expired(); return; }
      send(response, 200, { ok: true });
      return;
    }
    const target = heldRadio ? { radioId: heldRadio } : resolveRadio(url);
    if (target.error) { send(response, target.status, { error: target.error }); return; }
    const { radioId } = target;
    const permission = permissionOf(clientId, radioId);
    // A radio the client cannot listen to looks exactly like an unknown one, except for stops (own handlers below).
    const explicit = url.searchParams.has("radio");
    const hidden = () => send(response, 404, { error: "Equipo no encontrado." });
    const stopRoutes = ["POST /api/cmd", "POST /api/rotor", "POST /api/devices/cmd"];
    if (explicit && permission?.listen !== true && !stopRoutes.includes(route)) { hidden(); return; }
    if (need === "listen" && permission?.listen !== true) { forbid(response); return; }
    const call = (extra = {}) => callRadio(radioId, { type: "call", clientId, permission: permissionView(permission, radioId), ...extra });
    const relay = reply => (still() ? send(response, reply.status, reply.body ?? {}) : expired());

    switch (route) {
      case "GET /api/foxsdr/status": {
        const port = foxPortFor(radioId);
        if (port === null) {
          send(response, 404, { error: "FoxSDR no configurado." });
          return;
        }
        try {
          const status = await foxsdr.readStatus(port);
          if (!still()) { expired(); return; }
          if (permissionOf(clientId, radioId)?.listen !== true) { hidden(); return; }
          send(response, 200, status);
        } catch {
          if (!still()) { expired(); return; }
          if (permissionOf(clientId, radioId)?.listen !== true) { hidden(); return; }
          send(response, 503, { error: "FoxSDR no disponible." });
        }
        return;
      }
      case "GET /api/state": {
        const reply = await call({ route });
        if (reply.status === 200) {
          const txReason = txRefusalFor(clientId, who.operatorId, radioId, entryOf(request.socket), true);
          reply.body = { ...reply.body, preflight: preflightStatusOf(radioId), txEnabled: txReason === null, txReason, controlAllowed: permission.control === true, receiver: isReceiver(radioId) };
        }
        relay(reply);
        return;
      }
      case "GET /api/config":
        send(response, 200, { callsign: "", radioScope: radioScopes.get(radioId) || (rxAudio.has(radioId) ? "audio" : "none"), audio: { rx: rxAudio.has(radioId), tx: false }, keying: "window", ...(spectrumFeeds.has(radioId) ? { rfSpectrum: "sdrangel" } : {}), ...(foxPortFor(radioId) !== null ? { foxsdr: true } : {}) });
        return;
      case "GET /api/spectrum": {
        const feed = spectrumFeeds.get(radioId);
        if (!feed) { send(response, 404, { error: "Espectro RF no configurado." }); return; }
        send(response, 200, { frame: spectrumFrame(feed) });
        return;
      }
      case "GET /api/ftx":
      case "POST /api/ftx": {
        const controlAllowed = permission.control === true;
        let body;
        if (request.method === "POST") {
          if (!controlAllowed) { forbid(response); return; }
          try { body = JSON.parse(await readBody(request)); } catch { send(response, 400, { error: "Cuerpo no válido." }); return; }
          if (typeof body?.enabled !== "boolean" || Object.keys(body).some(key => key !== "enabled" && key !== "mode") ||
              (body.mode !== undefined && !isFtxMode(body.mode))) {
            send(response, 400, { error: "Estado no válido." });
            return;
          }
          if (!still()) { expired(); return; }
          if (permissionOf(clientId, radioId)?.control !== true) { forbid(response); return; }
          if (control.holder(radioId)?.clientId !== clientId) { send(response, 409, { error: notHeld(radioId) }); return; }
        }
        const reply = await call({ route, body });
        if (!still()) { expired(); return; }
        if (permissionOf(clientId, radioId)?.listen !== true) { hidden(); return; }
        if (reply.status === 200) reply.body = { ...reply.body, controlAllowed: permissionOf(clientId, radioId)?.control === true };
        relay(reply);
        return;
      }
      case "POST /api/ftx/tx": {
        if (permission.control !== true) { forbid(response); return; }
        let parsed;
        try { parsed = ftxTx.parseRequest(JSON.parse(await readBody(request))); }
        catch (error) { send(response, 400, { error: error instanceof ftxTx.TxRequestError ? error.message : "Cuerpo no válido." }); return; }
        if (!still()) { expired(); return; }
        // Everything below is synchronous: two requests cannot both pass the single-session check.
        const grant = permissionOf(clientId, radioId);
        if (grant?.listen !== true || grant.control !== true) { forbid(response); return; }
        // The scheduled send is an order from the operator: like a command, it takes the control when nobody holds it.
        const ftxGate = preflightGate(clientId, radioId, parsed.mode);
        if (ftxGate) { send(response, 403, { error: ftxGate }); return; }
        const taken = control.holder(radioId)?.clientId === clientId ? { ok: true } : claimFor(clientId, radioId);
        if (!taken.ok) { send(response, 409, { error: claimRefusal(taken.reason) }); return; }
        const holder = control.holder(radioId);
        const digitalError = digitalRefusal(radioId, parsed.mode);
        if (digitalError) { send(response, 403, { error: digitalError }); return; }
        if (ftxSessions.has(radioId) || transmitting(radioId)) { send(response, 409, { error: "Ya hay una transmisión en curso o pendiente." }); return; }
        if (streamCount(clientId) === 0) { send(response, 409, { error: "Sin conexión de eventos." }); return; }
        const entry = entryOf(request.socket);
        const verdict = txRefusalFor(clientId, who.operatorId, radioId, entry);
        if (verdict !== null) { send(response, 403, { error: verdict }); return; }
        const startsAt = ftxTx.nextSlotStart(ftxClock.now(), parsed.mode, parsed.slot);
        const session = { ...parsed, clientId, who: { operatorId: who.operatorId }, entry, controlGen: holder.controlGen, phase: "pending", cancelled: false, timer: null };
        ftxSessions.set(radioId, session);
        clientBeatAt.set(clientId, monotonic());
        session.timer = ftxClock.setTimeout(() => { ftxKey(radioId, session).catch(() => ftxClear(radioId, session)); }, Math.max(0, startsAt - ftxClock.now()));
        send(response, 202, { ok: true, mode: parsed.mode, slot: parsed.slot, audioHz: parsed.audioHz, startsAt: new Date(startsAt).toISOString() });
        return;
      }
      case "GET /api/me":
        send(response, 200, { role: "client", label: store.getClient(clientId)?.label ?? "", radio: radioId, listen: true, control: permission.control === true, transmit: false, bands: [], maxPowerW: null });
        return;
      case "GET /api/radios": {
        const visible = [...stationOf.keys()].filter(id => stationOf.get(id) === stationOf.get(radioId) && permissionOf(clientId, id)?.listen === true);
        send(response, 200, { radios: visible.map(id => ({ id, label: id, connected: stateOf(id) !== "offline", busy: control.holder(id) !== null, transmitting: childStateOf(id) === "tx" })) });
        return;
      }
      case "GET /api/rotor": {
        if (!rotorBackend || rotorUsers()?.includes(radioId) === false) { send(response, 503, { error: "rotor_not_configured" }); return; }
        if (permission?.listen !== true) { forbid(response); return; }
        try {
          const snapshot = await rotorBackend.snapshot({ readPositionNow: url.searchParams.get("command") === "position", clientId });
          if (still()) send(response, 200, snapshot); else expired();
        } catch (error) {
          if (error instanceof RotorError) send(response, error.status, { error: error.code });
          else send(response, 502, { error: "Operación no confirmada." });
        }
        return;
      }
      case "GET /api/events": startStream(response, clientId, radioId, who.operatorId, entryOf(request.socket)); return;
      case "POST /api/heartbeat": {
        let body;
        try { const text = await readBody(request); body = text === "" ? undefined : JSON.parse(text); } catch { send(response, 400, { error: "Cuerpo no válido." }); return; }
        const holder = control.holder(radioId);
        if (holder && holder.clientId !== clientId) { send(response, 409, { error: "Otro operador tiene el control." }); return; }
        clientBeatAt.set(clientId, monotonic());
        relay(await call({ route, body }));
        return;
      }
      case "POST /api/v2/control/claim": {
        if (permission?.listen !== true || permission.control !== true) { forbid(response); return; }
        if ((await readBody(request)) !== "") { send(response, 400, { error: "Esta petición no admite cuerpo." }); return; }
        const result = claimFor(clientId, radioId);
        if (!still()) { expired(); return; }
        if (result.ok) send(response, 200, { ok: true, radio: radioId, controlGen: result.controlGen });
        else if (result.reason === "preflight") send(response, 403, { error: PREFLIGHT_PENDING });
        else send(response, 409, { error: claimRefusal(result.reason) });
        return;
      }
      case "POST /api/v2/control/release": {
        if ((await readBody(request)) !== "") { send(response, 400, { error: "Esta petición no admite cuerpo." }); return; }
        const holder = control.holder(radioId);
        if (holder?.clientId !== clientId) { relay({ status: 200, body: { ok: true } }); return; }
        control.beginSwitch(clientId, holder);
        if (isLocal(radioId)) {
          // Nothing the agent keyed is on: the control goes away and the in-person TX is not touched.
          control.finishRelease(clientId, { confirmed: true, controlGen: holder.controlGen });
          leases.revoke(radioId);
          clearIdle(clientId);
          relay({ status: 200, body: { ok: true, sent: false, inPerson: true } });
          return;
        }
        let confirmed = (await call({ route })).status === 200;
        if (confirmed) {
          // Accepting the order is not enough: two fresh reads of the radio must say it is receiving.
          confirmed = (await callRadio(radioId, { type: "confirm-rx" }, CONFIRM_TIMEOUT_MS)).status === 200;
          if (confirmed) recordOf(radioId).rxAt = monotonic();
        }
        control.finishRelease(clientId, { confirmed, controlGen: holder.controlGen });
        if (confirmed) { leases.revoke(radioId); endTx(radioId); clearIdle(clientId); }
        relay(confirmed ? { status: 200, body: { ok: true } } : { status: 503, body: { error: "No se ha confirmado la recepción. Se mantiene el control." } });
        return;
      }
      case "POST /api/rotor":
      case "POST /api/devices/cmd": {
        let body = null;
        try { body = await readJson(request); } catch { /* refused below */ }
        if (!still()) { expired(); return; }
        const isRotor = route === "POST /api/rotor";
        const backend = isRotor ? rotorBackend : devicesBackend;
        const plain = body !== null && typeof body === "object" && !Array.isArray(body);
        const deviceShape = plain && typeof body.id === "string" && /^[a-z0-9_-]{1,32}$/.test(body.id) && typeof body.command === "string";
        // A stop is accepted from any valid session, rebuilt here so no other field can change what it does.
        if (isRotor ? hasExactly(body, ["operation"]) && body.operation === "stop" : deviceShape && hasExactly(body, ["id", "command"]) && body.command === "stop") {
          if (!backend) { send(response, 503, { error: isRotor ? "rotor_not_configured" : "Parada no confirmada." }); return; }
          try {
            if (isRotor) await backend.operate({ operation: "stop" }, clientId); else await backend.command(body.id, { command: "stop" });
            if (still()) send(response, 200, { ok: true }); else expired();
          } catch { send(response, 503, { error: "Parada no confirmada." }); }
          return;
        }
        // Denied by default; only a client holding a radio of the group moves it, and never while the group transmits.
        const held = control.radioOf(clientId);
        const users = isRotor ? rotorUsers() : null;
        const group = users ? [...new Set(users.flatMap(groupOf))] : groupOf(radioId);
        const drives = users ? users.includes(held) && users.includes(radioId) : group.includes(held);
        if (!backend || !plain || (isRotor ? typeof body.operation !== "string" : !deviceShape) || permission?.listen !== true || permission.control !== true ||
          !held || !drives) { if (explicit && permission?.listen !== true) hidden(); else forbid(response); return; }
        if (groupTransmits(group) || group.some(id => changing.has(id))) { send(response, 409, { error: "Hay una transmisión en curso." }); return; }
        for (const id of group) changing.set(id, (changing.get(id) ?? 0) + 1);
        try {
          const result = isRotor ? await backend.operate(body, clientId) : await backend.command(body.id, body);
          if (still()) send(response, 200, isRotor ? result : { ok: true, result }); else expired();
        } catch (error) {
          if (error instanceof RotorError) send(response, error.status, { error: error.code });
          else send(response, error?.status >= 400 && error.status < 600 ? error.status : 502, { error: "Operación no confirmada." });
        } finally {
          for (const id of group) { const left = (changing.get(id) ?? 1) - 1; if (left > 0) changing.set(id, left); else changing.delete(id); }
        }
        return;
      }
      case "GET /api/qmx":
      case "GET /api/settings":
      case "GET /api/settings/value": {
        if (permission?.listen !== true) { forbid(response); return; }
        relay(await call({ route, body: route === "GET /api/settings/value" ? { id: String(url.searchParams.get("id") || "").slice(0, 80) } : undefined }));
        return;
      }
      case "POST /api/settings": await handleSettingWrite(request, response, { clientId, who, radioId, call, still, expired, relay }); return;
      case "POST /api/cmd": await handleCommand(request, response, { clientId, who, radioId, permission, call, still, expired, hidden: explicit ? hidden : null }); return;
      default: forbid(response);
    }
  }

  // One JSON line per settings write attempt; never a secret, token or PIN.
  const auditSetting = entry => auditLine("settings", entry);
  function auditLine(name, entry) {
    try {
      const dir = path.join(configDir, "audit");
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const day = new Date().toISOString().slice(0, 10);
      fs.appendFileSync(path.join(dir, `${name}-${day}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 });
    } catch (error) { log(`Auditoría (${name}): ${error.message}`); }
  }

  // Set power the radio reports: the FTX-1 PC watts, else the Hamlib fraction over the rated watts; null while unknown.
  function currentPowerOf(radioId) {
    const levels = info.get(radioId)?.snapshot?.levels;
    if (Number.isFinite(levels?.rfpowerW)) return levels.rfpowerW;
    const rated = ratedPowerOf(radioId);
    return Number.isFinite(levels?.rfpower) && Number.isFinite(rated) ? levels.rfpower * rated : null;
  }

  // Settings writes: the central judges the permit by the item's class, then the agent checks class, holder and TX again.
  async function handleSettingWrite(request, response, { clientId, who, radioId, call, still, expired, relay }) {
    let body = null;
    try { body = await readJson(request); } catch { /* refused below */ }
    if (!still()) { expired(); return; }
    const id = typeof body?.id === "string" && body.id.length <= 80 ? body.id : null;
    const value = body?.value;
    if (!id || !hasExactly(body, ["id", "value"]) || !["string", "number"].includes(typeof value)) { send(response, 400, { error: "Ajuste no válido." }); return; }
    const audit = (result, extra = {}) => auditSetting({ clientId, operatorId: who.operatorId ?? null, radioId, id, value, result, ...extra });
    const listed = await call({ route: "GET /api/settings" });
    if (!still()) { expired(); return; }
    const item = listed.status === 200 && Array.isArray(listed.body?.settings) ? listed.body.settings.find(setting => setting?.id === id) : null;
    if (!item) { audit("refused", { reason: "unknown" }); send(response, 404, { error: "Ajuste no encontrado." }); return; }
    const cls = radioSettings.settingClass(item);
    if (isMenuSetting(id) && !menuWriteEnabled(radioId)) { audit("refused", { class: cls, reason: "menu-write-preflight" }); send(response, 403, { error: PREFLIGHT_MENU_WRITE }); return; }
    const permission = permissionOf(clientId, radioId);
    // Like a command or an FT8 send, a settings change is the operator's order: it takes the control when nobody holds it.
    if (cls !== "never" && permission?.listen === true && permission.control === true && control.holder(radioId)?.clientId !== clientId) {
      const claimed = claimFor(clientId, radioId);
      if (claimed.reason === "preflight") { audit("refused", { class: cls, reason: "preflight" }); send(response, 403, { error: PREFLIGHT_PENDING }); return; }
      if (!claimed.ok) { audit("refused", { class: cls, reason: "held" }); send(response, 409, { error: claimRefusal(claimed.reason) }); return; }
    }
    const limits = [permission?.maxPowerW, ratedPowerOf(radioId)].filter(Number.isFinite);
    const refusal = radioSettings.settingsRefusal({
      holder: control.holder(radioId)?.clientId === clientId, permission, txEnabled: reservedFields(radioId).adminTxEnabled === true, cls,
      requestedW: Number(value), currentW: currentPowerOf(radioId), limitW: limits.length ? Math.min(...limits) : null
    });
    if (refusal) { audit("refused", { class: cls, reason: refusal }); send(response, 403, { error: refusal }); return; }
    const group = groupOf(radioId);
    if (groupTransmits(group) || group.some(member => changing.has(member))) { audit("refused", { class: cls, reason: "busy" }); send(response, 409, { error: "Hay una transmisión o un cambio en curso." }); return; }
    // Counted as a change in progress, so a key-down cannot start while the radio is being written.
    for (const member of group) changing.set(member, (changing.get(member) ?? 0) + 1);
    let reply;
    try { reply = await call({ route: "POST /api/settings", body: { id, value, class: cls } }); }
    finally { for (const member of group) { const left = (changing.get(member) ?? 1) - 1; if (left > 0) changing.set(member, left); else changing.delete(member); } }
    audit(reply.status === 200 ? "ok" : "refused", { class: cls, status: reply.status, ...(reply.status === 200 ? { previous: reply.body?.backup ?? null } : { reason: reply.body?.error ?? null }) });
    relay(reply);
  }

  const isStop = body => body?.cmd === "cwstop" || (body?.cmd === "ptt" && body.value === false) || (body?.cmd === "amp" && body.value === "standby");

  async function handleCommand(request, response, { clientId, who, radioId, permission, call, still, expired, hidden = null }) {
    let body = null;
    let failure = null;
    try { body = await readJson(request); } catch (error) { failure = error; }
    if (!still()) { expired(); return; }
    const plain = body !== null && typeof body === "object" && !Array.isArray(body);
    // Stops are accepted from any valid session, whatever its permission or the TX permit.
    if (!failure && plain && isStop(body)) {
      // A stop is accepted, but the in-person radio is never given a PTT-off, and its amplifier is not put in standby.
      if (isLocal(radioId) && (body.cmd === "ptt" || body.cmd === "cwstop" || body.cmd === "amp")) { if (still()) send(response, 200, { ok: true, sent: false, inPerson: true }); else expired(); return; }
      if (body.cmd !== "amp") cancelKeyAttempts(radioId);
      const reply = await call({ route: "POST /api/cmd", body });
      if (reply.status === 200 && body.cmd !== "amp") endTx(radioId);
      if (still()) send(response, reply.status, reply.body ?? {}); else expired();
      return;
    }
    if (permission?.listen !== true && hidden) { hidden(); return; }
    if (permission?.listen !== true || permission.control !== true) { forbid(response); return; }
    if (failure) { send(response, failure.status || 400, { error: failure.status ? failure.message : "Cuerpo no válido." }); return; }
    const keys = plain && KEYING_COMMANDS.includes(body.cmd);
    if (!keys && !(plain && PLAIN_COMMANDS.includes(body.cmd))) { forbid(response); return; }
    // Phase 1 clients never claim: the first command takes control, as in the single-radio agent.
    // A receiver cannot transmit: whoever drives another radio may also tune it while nobody holds it, without giving up theirs.
    const second = !keys && isReceiver(radioId) && control.holder(radioId) === null && (control.radioOf(clientId) ?? radioId) !== radioId;
    if (!second && control.holder(radioId)?.clientId !== clientId) {
      const claimed = claimFor(clientId, radioId);
      if (claimed.reason === "preflight") { send(response, 403, { error: PREFLIGHT_PENDING }); return; }
      if (!claimed.ok) { send(response, 409, { error: claimRefusal(claimed.reason) }); return; }
    }
    const reply = keys ? await keyRadio(clientId, who, radioId, permission, body, request, still) : await call({ route: "POST /api/cmd", body, ...(second ? { unclaimed: true } : {}) });
    if (still()) send(response, reply.status, reply.body ?? {}); else expired();
  }

  function serveStatic(request, response, url) {
    const { STATIC_FILES } = require("./remote-agent.cjs");
    const entry = Object.hasOwn(STATIC_FILES, url.pathname) ? STATIC_FILES[url.pathname] : null;
    if (!entry || (request.method !== "GET" && request.method !== "HEAD")) { send(response, 404, "No encontrado."); return; }
    fs.readFile(path.join(__dirname, entry[0]), (error, file) => {
      if (error) { send(response, 404, "No encontrado."); return; }
      response.writeHead(200, { "Content-Type": entry[1], "Content-Length": file.length });
      response.end(request.method === "HEAD" ? undefined : file);
    });
  }

  const requestHandler = async (request, response) => {
    response.setHeader("Content-Security-Policy", CENTRAL_CSP);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Cache-Control", "no-store");
    try {
      const url = new URL(request.url, "http://agent.local");
      if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
      else serveStatic(request, response, url);
    } catch {
      if (!response.headersSent) send(response, 500, { error: "Error interno." });
      else response.end();
    }
  };
  const netTimeoutMs = options.netTimeoutMs ?? 10_000;
  const server = https.createServer({
    key: identity.key, cert: identity.cert, minVersion: "TLSv1.2", handshakeTimeout: netTimeoutMs, headersTimeout: netTimeoutMs,
    requestTimeout: netTimeoutMs, connectionsCheckingInterval: Math.min(1000, netTimeoutMs)
  }, requestHandler);
  server.maxHeadersCount = 64;
  server.timeout = 0;
  const { emit } = server;
  server.emit = function emitGuarded(event, ...args) {
    if (event === "connection" && !guard.accept(args[0])) return true;
    return emit.call(this, event, ...args);
  };

  // ---- audio (/api/audio?radio=): receive only; one stream per client on each of two radios at most ----
  const AUDIO_PROTOCOL = "radicodex-v2";
  const AUDIO_FRAME = Object.freeze({ codec: "opus", sampleRate: 48_000, channels: 1, frameMs: 20 });
  const TX_UNAVAILABLE = "TX no disponible en este modo.";
  const wsPingMs = options.wsPingMs ?? 10_000;

  function offeredToken(request) {
    const lines = request.headersDistinct["sec-websocket-protocol"] || [];
    const offered = lines.length === 1 ? lines[0].split(",").map(item => item.trim()) : [];
    const credential = offered.find(item => item.startsWith("auth."));
    return offered.length === 2 && offered.includes(AUDIO_PROTOCOL) && credential ? credential.slice(5) : null;
  }

  const mayListen = entry => permissionOf(entry.clientId, entry.radioId)?.listen === true;

  function relayAudio(radioId, packet) {
    if (!(packet instanceof Uint8Array) || packet.length === 0 || packet.length > 1024) return;
    const counter = preflightAudio.get(radioId);
    if (counter) counter.packets += 1;
    for (const entry of audioSockets) {
      const { ws } = entry;
      if (entry.radioId !== radioId || !entry.authed || !entry.rxOn || !ws.open) continue;
      if (!mayListen(entry)) { ws.fail(4401, "auth"); continue; }
      if (ws.socket.writableLength > AUDIO_BACKLOG_BYTES) continue;
      const frame = Buffer.alloc(5 + packet.length);
      frame[0] = 1;
      frame.writeUInt32BE(entry.seq >>> 0, 1);
      entry.seq = (entry.seq + 1) >>> 0;
      Buffer.from(packet.buffer, packet.byteOffset, packet.length).copy(frame, 5);
      ws.send(frame);
    }
  }

  // Uplink: one Opus packet per frame, same header as the downlink (type 1, 32-bit sequence). It is forwarded only when this
  // client holds the control and its own voice PTT is the one keyed now on that radio; everything else is dropped.
  function forwardUplink(entry, data) {
    const { clientId, radioId } = entry;
    if (!Buffer.isBuffer(data) || data.length < 6 || data.length > 5 + 1024 || data[0] !== 1) return false;
    const session = txSessions.get(radioId);
    if (!session || session.voice !== true || session.clientId !== clientId || !txAudio.has(radioId)) return false;
    if (closing || control.holder(radioId)?.clientId !== clientId || permissionOf(clientId, radioId)?.transmit !== true) return false;
    return supervisor.send(radioId, { type: "tx-audio", radioId, frame: Buffer.from(data.subarray(5)) });
  }

  // The tx part of the audio hello. It is a report: it reserves nothing and members in "rx" count as confirmed.
  function audioTxStatus(clientId, operatorId, radioId, connectionEntry) {
    const refusal = txRefusalFor(clientId, operatorId, radioId, connectionEntry, false, true);
    const voice = txAudio.has(radioId);
    return refusal === null
      ? { allowed: true, ...AUDIO_FRAME, voice, digital: voice || makesTones(radioId), ...(voice ? {} : { voiceReason: NO_AUDIO_OUTPUT }) }
      : { allowed: false, ...AUDIO_FRAME, reason: refusal };
  }

  // The hello is sent once at auth; when the verdict later changes (control, TX switch, permit) the client gets the new one.
  function pushAudioTx() {
    for (const entry of [...audioSockets]) {
      if (!entry.authed || entry.txJson === undefined) continue;
      let text;
      try { text = JSON.stringify(audioTxStatus(entry.clientId, entry.operatorId, entry.radioId, entry.connectionEntry)); } catch { continue; }
      if (text === entry.txJson) continue;
      entry.txJson = text;
      try { entry.ws.send(JSON.stringify({ type: "tx", tx: JSON.parse(text) })); } catch { /* closed */ }
    }
  }

  function handleAudioSocket(ws, clientId, radioId, operatorId, connectionEntry) {
    const entry = { ws, clientId, radioId, authed: false, rxOn: true, seq: 0, lastRefusal: 0, lastSeen: monotonic() };
    audioSockets.add(entry);
    const authTimer = setTimeout(() => ws.close(4401, "auth"), AUDIO_AUTH_MS);
    authTimer.unref?.();
    const pingTimer = setInterval(() => {
      if (monotonic() - entry.lastSeen > wsPingMs * 3) { ws.fail(1001, "timeout"); return; }
      ws.ping();
    }, wsPingMs);
    pingTimer.unref?.();
    const sendJson = value => ws.send(JSON.stringify(value));
    ws.on("message", (data, binary) => {
      entry.lastSeen = monotonic();
      if (!entry.authed) {
        let body = null;
        if (!binary) { try { body = JSON.parse(data); } catch { body = null; } }
        const valid = hasExactly(body, ["type", "window"]) && body.type === "auth" && typeof body.window === "string" && /^[0-9a-f]{32}$/.test(body.window);
        if (!valid || !mayListen(entry)) { ws.fail(4401, "auth"); return; }
        clearTimeout(authTimer);
        entry.authed = true;
        entry.txJson = JSON.stringify(audioTxStatus(clientId, operatorId, radioId, connectionEntry));
        sendJson({ type: "hello", rx: { ...AUDIO_FRAME }, tx: JSON.parse(entry.txJson) });
        entry.operatorId = operatorId;
        entry.connectionEntry = connectionEntry;
        return;
      }
      if (binary) {
        if (forwardUplink(entry, data)) return;
        const time = monotonic();
        if (time - entry.lastRefusal >= 1000) { entry.lastRefusal = time; sendJson({ type: "tx_refused", reason: TX_UNAVAILABLE }); }
        return;
      }
      let body = null;
      try { body = JSON.parse(data); } catch { return; }
      if (body?.type === "rx" && typeof body.on === "boolean") entry.rxOn = body.on;
    });
    ws.on("pong", () => { entry.lastSeen = monotonic(); });
    ws.on("close", () => { clearTimeout(authTimer); clearInterval(pingTimer); audioSockets.delete(entry); });
  }

  function handleUpgrade(request, socket, head) {
    socket.on("error", () => {});
    const reject = status => {
      socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () => socket.destroy());
    };
    let url;
    try { url = new URL(request.url, "http://agent.local"); } catch { reject(400); return; }
    if (url.pathname === "/api/iq") {
      const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
      const who = closing ? null : auth.authenticate(token);
      if (!who) { reject(401); return; }
      if (request.method !== "GET" || request.headers.upgrade !== "radicodex-iq" || head.length) { reject(400); return; }
      const target = resolveRadio(url);
      if (target.error) { reject(target.status); return; }
      const mode = url.searchParams.get("mode");
      if (mode !== "rtl0" && mode !== "sdrpp") { reject(400); return; }
      const permitted = () => {
        const grant = permissionOf(who.clientId, target.radioId);
        return grant?.listen === true && (mode === "rtl0" || (grant.control === true && control.holder(target.radioId)?.clientId === who.clientId));
      };
      const port = iqSources.get(target.radioId)?.[mode];
      if (!permitted() || !port) { reject(404); return; }
      if (iqSockets.size >= 8 || [...iqSockets].some(entry => entry.clientId === who.clientId || (mode === "sdrpp" && entry.port === port))) { reject(429); return; }
      const upstream = (options.iqConnect || net.connect)({ host: "127.0.0.1", port });
      let established = false;
      const entry = { clientId: who.clientId, port, permitted, close: () => { upstream.destroy(); socket.destroy(); } };
      iqSockets.add(entry);
      const timer = setInterval(() => { if (!auth.authenticate(token) || !permitted()) entry.close(); }, 1000);
      timer.unref();
      socket.once("close", () => { clearInterval(timer); iqSockets.delete(entry); upstream.destroy(); });
      upstream.setTimeout?.(10000, () => entry.close());
      upstream.once("error", () => { if (established) entry.close(); else reject(502); });
      upstream.once("close", () => { if (established) socket.destroy(); });
      upstream.once("connect", () => {
        if (!auth.authenticate(token) || !permitted() || closing) { entry.close(); return; }
        established = true;
        socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: radicodex-iq\r\n\r\n");
        if (mode === "sdrpp") {
          upstream.pipe(socket);
          socket.pipe(upstream);
        } else {
          let header = Buffer.alloc(0);
          const rtl = new Transform({
            transform(chunk, _encoding, done) {
              if (header === null) { done(null, chunk); return; }
              const take = Math.min(chunk.length, 12 - header.length);
              header = Buffer.concat([header, chunk.subarray(0, take)]);
              if (header.length !== 12) { done(); return; }
              if (header.toString("ascii", 0, 4) !== "RTL0") { done(new Error("Cabecera RTL0 incorrecta.")); return; }
              this.push(header);
              header = null;
              done(null, chunk.subarray(take));
            }
          });
          rtl.once("error", entry.close);
          upstream.pipe(rtl).pipe(socket);
          socket.resume();
        }
      });
      return;
    }
    if (url.pathname !== "/api/audio") { reject(403); return; }
    const who = closing ? null : auth.authenticate(offeredToken(request));
    if (!who) { reject(401); return; }
    const { clientId } = who;
    const target = resolveRadio(url);
    if (target.error) { reject(target.status); return; }
    if (permissionOf(clientId, target.radioId)?.listen !== true) { reject(404); return; }
    // One audio stream per client and radio, and two radios at most: one to listen on and one to transmit with.
    const own = [...audioSockets].filter(entry => entry.clientId === clientId && entry.ws.open);
    const others = own.filter(entry => entry.radioId !== target.radioId);
    for (const entry of own) if (entry.radioId === target.radioId || others.indexOf(entry) < others.length - 1) entry.ws.fail(4408, "replaced");
    if (audioSockets.size >= AUDIO_MAX_CLIENTS) { reject(429); return; }
    const ws = remoteWs.acceptUpgrade(request, socket, head, { maxPayload: 4096, protocol: AUDIO_PROTOCOL });
    if (ws) handleAudioSocket(ws, clientId, target.radioId, who.operatorId, entryOf(request.socket));
  }
  server.on("upgrade", handleUpgrade);

  const quietly = action => clientId => { try { action(clientId); } catch { log("Error interno al revisar un acceso."); } };
  const endClient = clientId => {
    for (const entry of [...streams]) if (entry.clientId === clientId) closeStream(entry);
    for (const entry of [...audioSockets]) if (entry.clientId === clientId) entry.ws.fail(4401, "auth");
    for (const entry of iqSockets) if (entry.clientId === clientId) entry.close();
    dropClient(clientId, "client-ended").catch(() => {});
  };
  // A client that lost its control permission (or was revoked) loses its radio.
  const reviewClient = clientId => {
    for (const entry of iqSockets) if (entry.clientId === clientId && !entry.permitted()) entry.close();
    const radioId = control.radioOf(clientId);
    if (radioId && permissionOf(clientId, radioId)?.control !== true) dropClient(clientId, "permission").catch(() => {});
    else if (radioId && transmitting(radioId)) {
      // Still in control but no longer allowed to transmit here (or the frequency left its bands): the PTT goes off now.
      const grant = permissionOf(clientId, radioId);
      if (grant?.transmit !== true || bandName(grant, emissionFreq(info.get(radioId)?.snapshot)) === null) {
        stopRadio(radioId).then(reply => { if (reply.status !== 200) holdUnconfirmed(radioId); }, () => holdUnconfirmed(radioId));
      }
    }
    for (const entry of [...audioSockets]) if (entry.clientId === clientId && !mayListen(entry)) entry.ws.fail(4401, "auth");
  };
  stopWatchingEnd = auth.onClientEnd(quietly(endClient));
  stopWatchingStore = store.onChange(clientIds => { clientIds.forEach(quietly(reviewClient)); });

  async function start() {
    if (closing) throw new Error("El central está cerrado.");
    try { releaseLock = accessBackup.acquireLock(configDir); } catch { throw new Error("Hay otro agente o una restauración pendiente en esta carpeta."); }
    try {
      await supervisor.start();
      const address = await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port ?? CENTRAL_PORT, lan.address, () => { server.off("error", reject); resolve(server.address()); });
      });
      if (stored.mdns === true) { mdns = createMdns({ ...lan, log }); mdns.start(); }
      timers = [
        setInterval(() => {
          for (const entry of [...streams]) pushState(entry);
          for (const entry of [...audioSockets]) if (entry.authed && !mayListen(entry)) entry.ws.fail(4401, "auth");
          try { closeDisabledTx(); } catch { log("Error interno al cerrar la TX."); }
          try { syncCw(); } catch { log("Error interno al aplicar la CW remota."); }
          try { pushAudioTx(); } catch { log("Error interno al informar del estado TX de audio."); }
          try { ftxTick(); } catch { log("Error interno en la TX FT8/FT4."); }
        }, 250),
        setInterval(() => { for (const entry of streams) { try { entry.response.write("event: alive\ndata: 1\n\n"); } catch { /* closed */ } } }, options.aliveMs ?? 2000)
      ];
      for (const timer of timers) timer.unref?.();
      applyRelay();
      // Windows may fail to open the key once, for example while it is busy starting: one retry, without blocking.
      if (store.relay() && !relayLink) {
        log("No se pudo abrir el secreto del relé. Se intenta otra vez.");
        store.secretsReady().then(() => {
          if (closing || relayLink) return;
          applyRelay();
          if (!relayLink) log("El secreto del relé no se puede abrir: vuelve a guardarlo en el panel.");
        }).catch(() => log("El secreto del relé no se puede abrir: vuelve a guardarlo en el panel."));
      }
      dxCluster.mount();
      if (stationOf.has(fox.config()?.radio) && options.foxsdrHosted !== true) await fox.mount();
      if (stationOf.has(angel.config()?.radio) && options.foxsdrHosted !== true) { feedFromSdrangel(angel.config()); await angel.mount(); }
      return address;
    } catch (error) {
      await close();
      throw error;
    }
  }

  async function close() {
    if (closing) return;
    closing = true;
    dxCluster.close();
    await mdns?.close();
    for (const timer of timers) clearInterval(timer);
    for (const timer of idleTimers.values()) clearTimeout(timer);
    idleTimers.clear();
    for (const running of preflightRuns.values()) running.controller.abort();
    for (const [radioId, session] of [...ftxSessions]) ftxClear(radioId, session);
    for (const entry of [...streams]) closeStream(entry);
    for (const entry of [...audioSockets]) entry.ws.fail(1001, "closing");
    relayLink?.close();
    relayLink = null;
    for (const socket of [...relayedOpen]) socket.destroy();
    leases.stop();
    stopWatchingStore?.();
    stopWatchingEnd?.();
    try { await supervisor.stop(); }
    finally {
      for (const radioId of [...reserved.keys()]) endTx(radioId);
      groupTx.endAll();
      for (const radioId of stationOf.keys()) failPending(radioId);
      guard.shutdown();
      if (ownsRotor) await rotorBackend.close().catch(() => {});
      await devicesBackend?.safeAll?.().catch(() => {});
      for (const feed of spectrumFeeds.values()) feed.socket?.close();
      for (const entry of iqSockets) entry.close();
      auth.close();
      await new Promise(resolve => { if (!server.listening) { resolve(); return; } server.close(() => resolve()); server.closeAllConnections(); });
      await Promise.all([fox.close(), angel.close()]);
      releaseLock();
    }
  }

  return {
    start, close, unlock, auth, store, spki: identity.spki, stateOf, control, stopRadio,
    snapshotOf: radioId => info.get(radioId)?.snapshot ?? null, groupOf, server, admin,
    rotorSnapshot: () => rotorBackend?.snapshot?.() ?? null
  };
}

// The production entry point. It never takes `fork`, `txPermit` or any TX option from the command line or the file.
async function main() {
  const argv = process.argv.slice(2);
  const hosted = argv[0] === "--foxsdr-host";
  if (hosted) argv.shift();
  const args = parseCentralArgs(argv);
  const configDir = args.configDir || path.join(os.homedir(), ".radicodex-remote");
  let stored = {};
  try { stored = JSON.parse(fs.readFileSync(path.join(configDir, "remote-agent.json"), "utf8")); } catch { stored = {}; }
  const unexpected = Object.keys(stored).filter(key => TX_OPTION_KEYS.includes(key));
  if (unexpected.length) throw new Error("El central no admite opciones de transmisión.");
  const central = createCentral({
    ...productionOptions(argv, Object.fromEntries(CENTRAL_CONFIG_KEYS.filter(key => Object.hasOwn(stored, key)).map(key => [key, stored[key]]))),
    configDir, foxsdrHosted: hosted, log: message => console.log(`[central] ${message}`)
  });
  await central.start();
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await central.close().catch(() => {}); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (hosted) {
    process.stdin.once("end", stop);
    process.stdin.once("error", stop);
    process.stdin.resume();
  }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exit(1); });

module.exports = { parseSdrangelSpectrum, createCentral, productionOptions, parseCentralArgs, createSupervisor, pickFreePort, ownsProcess, describeProcess, createDescribeProcess, PID_FILE };
