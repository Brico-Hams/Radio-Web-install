"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const { spawn, execFile } = require("node:child_process");
const { writeAtomic, renameWithRetry } = require("./remote-files.cjs");

const CONFIG_FILE = "foxsdr-service.json";
// The official Windows installer, fetched from its author's own release and never redistributed here (PolyForm
// Noncommercial). It is not code-signed: the pinned digest is what proves the file. Raise all four values together.
const PACKAGE = Object.freeze({
  version: "0.99.122", size: 49536822,
  url: "https://github.com/wonderingStars/foxsdr/releases/download/v0.99.122/foxsdr-setup-0.99.122.exe",
  sha256: "a5b3774ecf04093eb812a8e263857662468cf31059b6b24b444ef4885b0978f4"
});
// The installer writes its folder here, whichever one the owner chose.
const UNINSTALL = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{B3D4A7E2-6C51-4F8B-9A0D-2E7F5C8B1A64}_is1";
const PROGRAMS = ["foxsdr-slint.exe", "cascade.exe"];
const FIRST_PORT = 8073;
const foxError = (code, status = 409) => Object.assign(new Error(code), { code, status });

// GET /api/status of the local FoxSDR, reduced to what the consoles show. A FoxSDR with its own password answers 401.
async function readStatus(port, signal = AbortSignal.timeout(2000)) {
  const response = await fetch(`http://127.0.0.1:${port}/api/status`, { redirect: "error", signal });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error("FoxSDR unavailable"), { status: response.status });
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > 65536) throw new Error("FoxSDR response too large");
    chunks.push(chunk);
  }
  const status = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (typeof status?.running !== "boolean" || typeof status.faulted !== "boolean") {
    throw new Error("Invalid FoxSDR status");
  }
  return {
    running: status.running, faulted: status.faulted,
    frequencyHz: Number.isFinite(status.centerHz) && Number.isFinite(status.vfoOffsetHz) ? status.centerHz + status.vfoOffsetHz : null,
    mode: typeof status.mode === "string" ? status.mode.slice(0, 24) : null,
    signalDb: Number.isFinite(status.signalDb) ? status.signalDb : null
  };
}

function validate(config) {
  if (!["win32", "linux"].includes(process.platform)) throw new Error("FoxSDR gestionado requiere Windows o Linux.");
  if (!config || typeof config.executable !== "string" || !path.isAbsolute(config.executable) ||
      !Number.isInteger(config.port) || config.port < 1 || config.port > 65535 ||
      typeof config.radio !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(config.radio)) {
    throw new Error("Indica la ruta absoluta de FoxSDR, el puerto local y el identificador de radio.");
  }
  return config;
}

function load(configDir) {
  try {
    return validate(JSON.parse(fs.readFileSync(path.join(configDir, CONFIG_FILE), "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function start(config, log) {
  fs.accessSync(config.executable, fs.constants.X_OK);
  const child = spawn(config.executable, [], {
    shell: false, cwd: path.dirname(config.executable), stdio: "ignore"
  });
  let stopping = false;
  let alive = true;
  const stopped = new Promise((resolve, reject) => {
    child.once("error", error => { alive = false; reject(error); });
    child.once("exit", code => {
      alive = false;
      if (!stopping) log(`FoxSDR terminó (código ${code ?? "desconocido"}).`);
      resolve();
    });
  });
  stopped.catch(error => log(`FoxSDR: ${error.message}`));
  return {
    alive: () => alive,
    async close() {
      stopping = true;
      if (alive) child.kill();
      const force = setTimeout(() => child.kill("SIGKILL"), 3000);
      try { await stopped.catch(() => {}); } finally { clearTimeout(force); }
    }
  };
}

async function fetchInstaller(file, { fetchImpl = fetch, pack = PACKAGE, signal }) {
  const response = await fetchImpl(pack.url, { signal });
  if (!response.ok) throw foxError("FOXSDR_DOWNLOAD");
  const hash = crypto.createHash("sha256");
  const out = await fs.promises.open(file, "w", 0o600);
  let length = 0;
  try {
    for await (const chunk of response.body) {
      length += chunk.byteLength;
      if (length > pack.size) break;
      hash.update(chunk);
      await out.write(chunk);
    }
  } finally { await out.close(); }
  if (length !== pack.size || hash.digest("hex") !== pack.sha256) throw foxError("FOXSDR_DIGEST");
}

const runProgram = (file, args, timeout, input) => new Promise((resolve, reject) => {
  const child = execFile(file, args, { windowsHide: true, timeout }, (error, stdout) => (error ? reject(error) : resolve(String(stdout))));
  if (input !== undefined) child.stdin.on("error", () => {}).end(input);
});

const portFree = port => new Promise(resolve => {
  const probe = net.createServer().once("error", () => resolve(false));
  probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
});

// Turns on FoxSDR's own web server, on this machine only, and returns its port. A web access the owner already set up is
// left exactly as it is; nothing else in the file changes. A new file starts with usage and crash reports off.
async function prepareSettings(file, { running, isFree = portFree }) {
  let text = null;
  try { text = fs.readFileSync(file, "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  // With its file gone, FoxSDR restores the owner's settings from its own dated copy: a new file would prevent that.
  const folder = path.dirname(file);
  if (text === null && fs.existsSync(folder) && fs.readdirSync(folder).some(name => /^config\.json\..+\.bak$/.test(name))) throw foxError("FOXSDR_SETTINGS");
  let settings = { schemaVersion: 1, telemetryEnabled: false, diagnosticsEnabled: false };
  if (text !== null) {
    try { settings = JSON.parse(text); } catch { throw foxError("FOXSDR_SETTINGS"); }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw foxError("FOXSDR_SETTINGS");
    if (settings.webEnabled === true) return Number.isInteger(settings.webPort) ? settings.webPort : FIRST_PORT;
  }
  // FoxSDR writes its settings when it closes: a change made while it is open would be lost.
  if (await running()) throw foxError("FOXSDR_RUNNING");
  let port = FIRST_PORT;
  while (!await isFree(port)) if (++port > FIRST_PORT + 20) throw foxError("FOXSDR_PORT");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (text !== null) fs.writeFileSync(`${file}.before-radicodex`, text, { mode: 0o600 });
  writeAtomic(file, JSON.stringify({ ...settings, webEnabled: true, webBindAddress: "127.0.0.1", webPort: port }, null, 2) + "\n",
    (tmp, target) => renameWithRetry(fs, tmp, target));
  return port;
}

// FoxSDR as a part of the agent: installs it once when the owner asks, starts it with the agent and closes it with it.
function createService({ configDir, log = () => {}, startProcess = start, platform = process.platform, env = process.env,
  fetchImpl, pack = PACKAGE, run = runProgram, isFree, closePauseMs = 2000 } = {}) {
  let config = null;
  let child = null;
  let phase = null;
  let failure = null;
  let work = Promise.resolve();
  let closed = false;
  let mountedAt = null;
  let adopted = false;
  const abort = new AbortController();
  try { config = load(configDir); }
  catch (error) { log(`Configuración FoxSDR: ${error.message}`); }

  const home = () => (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "Programs", "FoxSDR") : null);
  const supported = platform === "win32" && Boolean(env.LOCALAPPDATA && env.APPDATA);
  async function program() {
    const folders = [home()];
    for (const hive of ["HKCU", "HKLM"]) {
      const text = await run("reg", ["query", `${hive}\\${UNINSTALL}`, "/v", "InstallLocation", "/reg:64"], 15_000).catch(() => "");
      folders.push(/InstallLocation\s+REG_SZ\s+(.+)/.exec(text)?.[1].trim());
    }
    return [config?.executable, ...folders.filter(Boolean).flatMap(folder => PROGRAMS.map(name => path.join(folder, name)))]
      .find(file => file && fs.existsSync(file)) ?? null;
  }
  async function running() {
    const list = (await run("tasklist", ["/FO", "CSV", "/NH"], 15_000)).toLowerCase();
    return PROGRAMS.some(name => list.includes(`"${name}"`));
  }
  // FoxSDR hands over between its two programs, so its processes are found by folder and not by the one that was started.
  async function processes() {
    const folder = path.dirname(config.executable).replaceAll("'", "''");
    const names = PROGRAMS.map(name => `Name='${name}'`).join(" OR ");
    const text = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command",
      `Get-CimInstance Win32_Process -Filter "${names}" | Where-Object { (Split-Path $_.ExecutablePath) -eq '${folder}' } | ForEach-Object ProcessId`], 20_000);
    return text.split(/\s+/).filter(pid => /^\d+$/.test(pid));
  }
  // Its windows are asked to close, so it saves its settings; again after a pause, because its first-run assistant opens the
  // main window when it closes. What is still there after that is ended.
  async function closeProgram() {
    if (platform !== "win32") { await child?.close(); return; }
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const pids = await processes();
        if (!pids.length) return;
        for (const pid of pids) await run("taskkill", ["/PID", pid, ...(attempt === 5 ? ["/F"] : [])], 15_000).catch(() => {});
        await new Promise(resolve => setTimeout(resolve, closePauseMs));
      }
    } catch (error) {
      log(`FoxSDR: ${error.message}`);
      await child?.close();
    }
  }

  async function mount() {
    if (!config || closed || child?.alive?.()) return;
    try {
      // Already open, by the owner or left over from a station that was cut off: a second copy would share its settings and receiver.
      const open = await readStatus(config.port).then(() => true, error => error.status === 401) || (platform === "win32" && (await processes()).length > 0);
      if (closed) return;
      mountedAt = Date.now();
      if (!open) child = startProcess(config, log);
      else child = null;
      adopted = open;
    } catch (error) {
      failure = "FOXSDR_START";
      log(`FoxSDR: ${error.message}`);
    }
  }

  async function install() {
    phase = "downloading";
    const file = path.join(configDir, "foxsdr-setup.exe");
    try {
      await fetchInstaller(file, { fetchImpl, pack, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15 * 60_000)]) })
        .catch(error => { throw error.code?.startsWith?.("FOXSDR_") ? error : foxError("FOXSDR_DOWNLOAD"); });
      if (closed) throw foxError("FOXSDR_DOWNLOAD");
      phase = "installing";
      await run(file, ["/CURRENTUSER", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/TASKS=", `/DIR=${home()}`], 5 * 60_000)
        .catch(() => { throw foxError("FOXSDR_INSTALL"); });
    } finally { fs.rmSync(file, { force: true }); }
    if (!await program()) throw foxError("FOXSDR_INSTALL");
  }

  function enable(radio) {
    if (!supported) throw foxError("FOXSDR_UNSUPPORTED");
    if (phase) throw foxError("FOXSDR_BUSY");
    failure = null;
    phase = "preparing";
    work = (async () => {
      try {
        if (!await program()) {
          // A copy that was never installed, or the Microsoft Store one.
          if (await running()) throw foxError("FOXSDR_RUNNING");
          await install();
        }
        phase = "preparing";
        const executable = await program();
        const port = await prepareSettings(path.join(env.APPDATA, "foxsdr", "config.json"), { running, isFree });
        if (closed) return;
        config = validate({ executable, port, radio });
        writeAtomic(path.join(configDir, CONFIG_FILE), JSON.stringify(config, null, 2) + "\n", (tmp, target) => renameWithRetry(fs, tmp, target));
        await mount();
      } catch (error) {
        failure = error.code?.startsWith?.("FOXSDR_") ? error.code : "FOXSDR_FAILED";
        log(`FoxSDR: ${error.message}`);
      } finally { phase = null; }
    })();
    return work;
  }

  async function disable() {
    if (phase) throw foxError("FOXSDR_BUSY");
    if (!config) return;
    failure = null;
    phase = "closing";
    try {
      fs.rmSync(path.join(configDir, CONFIG_FILE), { force: true });
      await closeProgram();
      config = null;
      child = null;
      adopted = false;
    } finally { phase = null; }
  }

  async function state() {
    const reading = config ? await readStatus(config.port).catch(error => ({ status: error.status })) : null;
    const open = child?.alive?.() || adopted;
    const service = !config ? "off" : reading.running !== undefined ? "on" : reading.status === 401 ? "password"
      : !open ? "stopped" : Date.now() - mountedAt < 60_000 ? "starting" : "silent";
    return {
      supported, installed: Boolean(config) || (supported && !phase && await program() !== null), version: pack.version, sizeMb: Math.round(pack.size / 1e6),
      phase, failure, service, radio: config?.radio ?? null, port: config?.port ?? null, receiver: service === "on" ? reading : null
    };
  }

  return {
    config: () => config, busy: () => phase !== null, mount, enable, disable, state,
    async close() { closed = true; abort.abort(); await work; if (config && mountedAt !== null) await closeProgram(); }
  };
}

if (require.main === module) {
  try {
    const [directory, executable, port, radio] = process.argv.slice(2);
    if (process.argv.length !== 6) throw new Error("Uso: node remote-foxsdr.cjs <config-dir> <ejecutable> <puerto> <radio>");
    const configDir = path.resolve(directory);
    const config = validate({ executable: path.resolve(executable), port: Number(port), radio });
    fs.accessSync(config.executable, fs.constants.X_OK);
    writeAtomic(path.join(configDir, CONFIG_FILE), JSON.stringify(config, null, 2) + "\n", (tmp, file) => renameWithRetry(fs, tmp, file));
    console.log("FoxSDR registrado como proceso gestionado del agente central.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { load, start, readStatus, createService, prepareSettings, fetchInstaller, runProgram, portFree, PACKAGE };
