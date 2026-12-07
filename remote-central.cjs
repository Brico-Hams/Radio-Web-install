"use strict";
// Supervisor for the multi-radio central: one internal agent child (remote-radio-agent.cjs) per radio, each with its own
// rigctld on a free loopback port. The supervisor only forks, watches, restarts and relays; it never builds a rigctld
// command line, never reads keys and has no TX path: send() relays exactly what it is given.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const childProcess = require("node:child_process");
const { performance } = require("node:perf_hooks");
const { normalizeSetConf } = require("./remote-radio-agent.cjs");
const { isValidPort } = require("./remote-station.cjs");

const PID_FILE = "remote-central.pids.json";
const LOCK_FILE = "remote-central.lock";
const SERIAL_BAUDS = new Set([1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800]);
const LEGACY_PORTS = Object.freeze([4532, 4533]);
const RADIO_ID = /^[A-Za-z0-9_-]{1,64}$/;
const STATE_NAME = /^[a-z][a-z-]{0,19}$/;
const PORT_ATTEMPTS = 5;

function listenProbe() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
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
  return radios.map(radio => {
    if (!radio || typeof radio !== "object" || !RADIO_ID.test(radio.id ?? "") || seen.has(radio.id)) throw new Error("Radio del supervisor no válida.");
    seen.add(radio.id);
    let setConf = null;
    if (radio.setConf !== undefined && radio.setConf !== null) {
      setConf = normalizeSetConf(radio.setConf);
      if (setConf === null) throw new Error(`Radio ${radio.id}: setConf no válido.`);
    }
    if (!Number.isInteger(radio.model) || radio.model <= 0) throw new Error(`Radio ${radio.id}: modelo no válido.`);
    if (!isValidPort(radio.path)) throw new Error(`Radio ${radio.id}: puerto serie no válido.`);
    if (radio.baud !== undefined && radio.baud !== null && !SERIAL_BAUDS.has(radio.baud)) throw new Error(`Radio ${radio.id}: velocidad no válida.`);
    return { id: radio.id, model: radio.model, path: radio.path, baud: radio.baud || null, setConf };
  });
}

function createSupervisor({
  radios, fork = childProcess.fork, log = () => {}, configDir, reservedPorts = [], pickFreePort: pickPort = pickFreePort,
  isAlive: alive = isAlive, describeProcess: describe = describeProcess, killPid: kill = killPid,
  agentPath = path.join(__dirname, "remote-radio-agent.cjs"), backoffMinMs = 1000, backoffMaxMs = 30_000,
  hungMs = 1500, startupMs = 5000, stopGraceMs = 6000, stopExitMs = 2000, leftoverGraceMs = 3000, leftoverWaitMs = 5000, now = () => performance.now()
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

  const sleep = ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref?.(); });
  const within = (promise, ms) => {
    let timer;
    return Promise.race([promise.then(() => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), ms); timer.unref?.(); })]).finally(() => clearTimeout(timer));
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
      fs.renameSync(temp, pidFile);
      try { fs.chmodSync(pidFile, 0o600); } catch { /* not supported on every platform */ }
    } catch {
      try { fs.rmSync(temp, { force: true }); } catch { /* nothing to clean */ }
      log("No se ha podido guardar el archivo de procesos del central.");
    }
  }

  const dropEntry = pid => { entries = entries.filter(entry => entry.pid !== pid); saveEntries(); };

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

  function onMessage(record, message) {
    if (!message || typeof message !== "object") return;
    record.lastMsgAt = now();
    record.seen = true;
    if (message.type === "rigctld") {
      if (Number.isSafeInteger(message.pid) && message.pid > 1) {
        entries = entries.filter(entry => !(entry.kind === "rigctld" && entry.radioId === record.cfg.id));
        entries.push({ pid: message.pid, kind: "rigctld", radioId: record.cfg.id, configDir, port: record.port });
        saveEntries();
      }
      return;
    }
    if (message.type === "state" && typeof message.state === "string" && STATE_NAME.test(message.state)) setState(record, message.state, message);
    for (const listener of [...messageListeners]) { try { listener(record.cfg.id, message); } catch { /* ignore */ } }
  }

  async function launch(record) {
    record.timer = null;
    if (stopped) return;
    if (!await clearLeftovers(record.cfg.id)) { retryLater(record); return; }
    if (stopped) return;
    let port;
    try { port = await pickPort({ reserved: reservedPorts, taken: [...usedPorts] }); } catch (error) { log(error.message); retryLater(record); return; }
    if (stopped) return;
    const { cfg } = record;
    const args = ["--radio-id", cfg.id, "--config-dir", configDir, "--rigctld-port", String(port), "--rigctld-model", String(cfg.model), "--rigctld-device", cfg.path];
    if (cfg.baud) args.push("--rigctld-baud", String(cfg.baud));
    if (cfg.setConf) args.push("--rigctld-set-conf", cfg.setConf);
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
    record.stopping = false;
    usedPorts.add(port);
    let release;
    record.gone = new Promise(resolve => { release = resolve; });
    if (Number.isSafeInteger(child.pid)) { entries.push({ pid: child.pid, kind: "agent", radioId: cfg.id, configDir, port }); saveEntries(); }
    setState(record, "unknown");

    let hungLogged = false;
    const tick = Math.max(10, Math.min(50, Math.floor(hungMs / 20)));
    record.watchdog = setInterval(() => {
      if (record.stopping || now() - record.lastMsgAt <= (record.seen ? hungMs : startupMs)) return;
      if (!hungLogged) log(`El agente de la radio ${cfg.id} no responde: se cierra y se reinicia.`);
      hungLogged = true;
      setState(record, "offline");
      // Before TX can ever open (later phase), a hung agent must get PTT off over loopback before its rigctld is killed.
      try { child.kill("SIGKILL"); } catch { /* already gone */ }
    }, tick);
    record.watchdog.unref?.();

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(record.watchdog);
      record.watchdog = null;
      if (record.child === child) { record.child = null; record.port = null; }
      usedPorts.delete(port);
      if (Number.isSafeInteger(child.pid)) dropEntry(child.pid);
      setState(record, "offline");
      release();
      if (stopped) return;
      if (now() - record.startedAt > 10_000) record.failures = 0;
      retryLater(record);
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
    try { child.kill("SIGKILL"); } catch { /* already gone */ }
    if (!await within(record.gone, 2000)) log(`El agente de la radio ${record.cfg.id} no termina tras cerrarlo.`);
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
    try { record.child.send(message); return true; } catch { return false; }
  }

  return {
    start, stop, send,
    stateOf: radioId => records.get(radioId)?.state ?? "offline",
    onState(listener) { stateListeners.add(listener); return () => stateListeners.delete(listener); },
    onMessage(listener) { messageListeners.add(listener); return () => messageListeners.delete(listener); }
  };
}

module.exports = { createSupervisor, pickFreePort, ownsProcess, describeProcess, createDescribeProcess, PID_FILE };
