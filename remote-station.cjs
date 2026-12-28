"use strict";
// Station supervisor shared by the desktop app (server.cjs /api/remote/*) and the Raspberry Pi headless mode.
// It finds and supervises Hamlib rigctld/rotctld, detects USB radios without opening any port and runs the remote agent.
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { once } = require("node:events");
const { isDeepStrictEqual } = require("node:util");
const { loadCatalog, findRotor, rotorMotionAllowed, loadRotorProfiles, catAllowList, TUNER_KINDS } = require("./remote-catalog.cjs");
const { findStationRadio, adminProfiles } = require("./remote-hamlib-inventory.cjs");
const { writeAtomic } = require("./remote-files.cjs");
const { loadParity } = require("./remote-parity.cjs");
const sdrRadio = require("./remote-sdr-radio.cjs");
const trusdx = require("./trusdx-broker.cjs");
const { RigctldClient, stopSequence } = require("./rigctld-client.cjs");

const RIGCTLD_PORT = 4532;
const ROTCTLD_PORT = 4533;
const DEFAULT_AGENT_PORT = 8788;
const SETUP_PORT = 8073;
const BODY_LIMIT = 4096;
const CONFIG_FILE = "remote-station.json";
const SERIAL_BAUDS = new Set([1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800]);
const PORT_PATTERN = /^(?:COM\d{1,3}|\/dev\/(?:tty(?:USB|ACM)\d+|serial\/by-id\/[\w.:-]+))$/;
const NET_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?:\d{1,5}$/;
const RELAY_STATION = /^[a-z0-9-]{3,32}$/;
const NON_CAT = Object.freeze([{ vid: "26AA", pid: "0030", label: "YAESU HRI USB I/F" }]);
const WINDOWS_PNP_COMMAND = "Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match '\\(COM\\d+\\)' } | Select-Object Name,PNPDeviceID | ConvertTo-Json -Compress";

const defaultConfigDir = () => path.join(os.homedir(), ".radicodex");
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function isValidPort(name) { return typeof name === "string" && PORT_PATTERN.test(name); }
function isValidNetAddress(value) {
  if (typeof value !== "string" || !NET_PATTERN.test(value)) return false;
  const port = Number(value.slice(value.lastIndexOf(":") + 1));
  return port >= 1 && port <= 65535;
}

// ---- Hamlib binaries ----
function hamlibDirs(platform, env, fsImpl) {
  const win = platform === "win32";
  const p = win ? path.win32 : path.posix;
  const dirs = (env.PATH || env.Path || "").split(win ? ";" : ":").filter(Boolean);
  if (win) {
    const bases = [env.ProgramFiles, env["ProgramFiles(x86)"], "C:\\Program Files"].filter(Boolean);
    for (const base of new Set(bases)) {
      let entries = [];
      try { entries = fsImpl.readdirSync(base); } catch { /* base folder missing */ }
      for (const entry of entries) if (/^hamlib/i.test(entry)) dirs.push(p.join(base, entry, "bin"));
    }
  } else {
    dirs.push("/usr/bin", "/usr/local/bin");
  }
  return dirs;
}

function findHamlibBinary(name, { platform = process.platform, env = process.env, fsImpl = fs, model } = {}) {
  if (!/^(?:rigctld|rotctld)$/.test(name)) throw new Error("Binario Hamlib no admitido.");
  const p = platform === "win32" ? path.win32 : path.posix;
  function findWsjtxRigctld() {
    if (name !== "rigctld" || platform !== "win32") return null;
    const dirs = [env.RADICODEX_WSJTX_BIN, typeof env.ProgramFiles === "string" && env.ProgramFiles ? p.join(env.ProgramFiles, "wsjtx", "bin") : null];
    for (const dir of dirs.filter(value => typeof value === "string" && p.isAbsolute(value))) {
      const candidate = p.join(dir, "rigctld-wsjtx.exe");
      try { if (fsImpl.statSync(candidate).isFile()) return candidate; } catch { /* try the next installation */ }
    }
    return null;
  }
  // The standalone 4.7.2 package predates the TH-D75 backend.
  if (model === 2059) {
    const wsjtx = findWsjtxRigctld();
    if (wsjtx) return wsjtx;
  }
  const file = platform === "win32" ? `${name}.exe` : name;
  for (const dir of hamlibDirs(platform, env, fsImpl)) {
    const candidate = p.join(dir, file);
    try { if (fsImpl.statSync(candidate).isFile()) return candidate; } catch { /* keep looking */ }
  }
  return findWsjtxRigctld();
}

const findForModel = (name, model) => findHamlibBinary(name, { model });

// ---- Serial detection (parsers are pure; nothing ever opens a port) ----
function parseWindowsPnp(text) {
  let data;
  try { data = JSON.parse(String(text).replace(/^\uFEFF/, "").trim() || "[]"); } catch { return []; }
  const ports = [];
  for (const item of Array.isArray(data) ? data : [data]) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.Name || "");
    const id = String(item.PNPDeviceID || "");
    const com = /\((COM\d{1,3})\)/.exec(name);
    const usb = /VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(id);
    if (!com) continue;
    const iface = /&MI_(\d{2})/i.exec(id);
    ports.push({ port: com[1], vid: usb ? usb[1].toUpperCase() : null, pid: usb ? usb[2].toUpperCase() : null, name, iface: iface ? Number(iface[1]) : null });
  }
  return ports;
}

// entries: [{ name, target }] as read from /dev/serial/by-id (name) and its symlink target.
function parseByIdLinks(entries) {
  const result = [];
  for (const { name, target } of entries) {
    const tty = /(tty(?:USB|ACM)\d+)$/.exec(String(target));
    if (!tty || !/^[\w.:-]+$/.test(name)) continue;
    const iface = /-if(\d{2})(?:-|$)/.exec(name);
    result.push({ byId: `/dev/serial/by-id/${name}`, tty: tty[1], iface: iface ? Number(iface[1]) : null });
  }
  return result;
}

// Text of `ls -l /dev/serial/by-id`.
function parseByIdListing(text) {
  const entries = [];
  for (const line of String(text).split(/\r?\n/)) {
    const match = /\s(usb-[\w.:-]+)\s+->\s+(\S+)\s*$/.exec(line);
    if (match) entries.push({ name: match[1], target: match[2] });
  }
  return parseByIdLinks(entries);
}

function readSysfsIds(tty, fsImpl = fs) {
  const read = file => { try { return fsImpl.readFileSync(file, "utf8").trim(); } catch { return ""; } };
  let dir;
  try { dir = fsImpl.realpathSync(`/sys/class/tty/${tty}/device`); } catch { return null; }
  for (let level = 0; level < 4 && dir && dir !== "/"; level += 1) {
    const vid = read(`${dir}/idVendor`);
    const pid = read(`${dir}/idProduct`);
    if (/^[0-9a-f]{4}$/i.test(vid) && /^[0-9a-f]{4}$/i.test(pid)) return { vid: vid.toUpperCase(), pid: pid.toUpperCase() };
    dir = path.posix.dirname(dir);
  }
  return null;
}

function listLinuxPorts(fsImpl = fs) {
  let links = [];
  try {
    const dir = "/dev/serial/by-id";
    links = parseByIdLinks(fsImpl.readdirSync(dir).map(name => {
      let target = "";
      try { target = fsImpl.readlinkSync(`${dir}/${name}`); } catch { /* dangling */ }
      return { name, target };
    }));
  } catch { /* no USB serial devices */ }
  const known = new Set(links.map(link => link.tty));
  let ttys = [];
  try { ttys = fsImpl.readdirSync("/sys/class/tty").filter(name => /^tty(?:USB|ACM)\d+$/.test(name) && !known.has(name)); } catch { /* no sysfs */ }
  const all = [...links, ...ttys.map(tty => ({ byId: null, tty, iface: null }))];
  const ports = [];
  for (const entry of all) {
    const ids = readSysfsIds(entry.tty, fsImpl);
    if (!ids) continue;
    ports.push({ port: entry.byId || `/dev/${entry.tty}`, ...ids, name: entry.byId ? path.posix.basename(entry.byId) : entry.tty, iface: entry.iface });
  }
  return ports;
}

function annotatePorts(ports, catalog) {
  return ports.map(port => {
    const nonCat = NON_CAT.find(item => item.vid === port.vid && item.pid === port.pid);
    const radios = nonCat ? [] : catalog.radios.filter(radio => radio.serial.usb.some(usb => usb.vid === port.vid && usb.pid === port.pid)).map(radio => radio.id);
    return { ...port, radios, nonCat: nonCat ? nonCat.label : null, preferred: !nonCat && (/enhanced/i.test(port.name) || port.iface === 0) };
  });
}

function runCommand(command, args, { spawn = childProcess.spawn, timeoutMs = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    let output = "";
    let child;
    try { child = spawn(command, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true, shell: false }); } catch (error) { reject(error); return; }
    const timer = setTimeout(() => { child.kill(); reject(new Error("La detección de puertos tardó demasiado.")); }, timeoutMs);
    child.stdout.on("data", chunk => { if (output.length < 1_000_000) output += chunk; });
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("close", () => { clearTimeout(timer); resolve(output); });
  });
}

async function detectPorts({ platform = process.platform, run = runCommand, fsImpl = fs, catalog = loadCatalog() } = {}) {
  let ports = [];
  if (platform === "win32") {
    const powershell = command => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command]);
    ports = parseWindowsPnp(await powershell(WINDOWS_PNP_COMMAND).catch(() => ""));
    if (!ports.length) {
      const names = await powershell("[System.IO.Ports.SerialPort]::GetPortNames()").catch(() => "");
      ports = [...new Set(names.split(/\s+/).filter(name => /^COM\d{1,3}$/.test(name)))]
        .map(port => ({ port, name: port, vid: null, pid: null, iface: null }));
    }
  } else if (platform === "linux") {
    ports = listLinuxPorts(fsImpl);
  }
  return annotatePorts(ports, catalog);
}

// ---- Configuration ----
function validateRelay(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw fail("Relé no válido.");
  for (const key of Object.keys(value)) if (!["url", "station", "secret"].includes(key)) throw fail(`Campo de relé no admitido: ${key}`);
  let url;
  try { url = new URL(String(value.url)); } catch { throw fail("La URL del relé no es válida."); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const loopback = host === "localhost" || host === "::1" || /^127\./.test(host);
  if (!(url.protocol === "https:" || (url.protocol === "http:" && loopback)) || url.username || url.password) throw fail("El relé debe usar https.");
  if (typeof value.station !== "string" || !RELAY_STATION.test(value.station)) throw fail("Estación de relé no válida (3-32 letras minúsculas, cifras o guiones).");
  const secret = value.secret === undefined || value.secret === null ? "" : value.secret;
  if (typeof secret !== "string" || secret.length > 256 || /[\s\u0000-\u001f]/.test(secret)) throw fail("Secreto de relé no válido.");
  return { url: url.href.replace(/\/+$/, ""), station: value.station, secret };
}

const AUDIO_DEVICE = /^[^\u0000-\u001f\u007f"'`]{0,128}$/;

function validateAudio(value) {
  if (value === null || value === undefined) return { input: "", output: "" };
  if (typeof value !== "object" || Array.isArray(value)) throw fail("Audio no válido.");
  for (const key of Object.keys(value)) if (!["input", "output"].includes(key)) throw fail(`Campo de audio no admitido: ${key}`);
  const audio = {};
  for (const key of ["input", "output"]) {
    const device = value[key] === undefined || value[key] === null ? "" : value[key];
    if (typeof device !== "string" || !AUDIO_DEVICE.test(device)) throw fail("Nombre de dispositivo de audio no válido (máximo 128 caracteres, sin comillas ni saltos de línea).");
    audio[key] = device.trim();
  }
  return audio;
}

const CONFIG_KEYS = ["radio", "link", "port", "baud", "netAddress", "rotor", "relay", "listen", "agentPort", "audio", "tunerKind", "radios"];
const MAX_RADIOS = 8;

// v2 only: the radios the supervisor starts, each with its own agent and rigctld. Unknown keys are rejected.
function validateRadios(input, catalog) {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_RADIOS) throw fail("Lista de radios no válida.");
  const seen = new Set();
  return input.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw fail("Radio no válida.");
    for (const key of Object.keys(item)) if (!["id", "external", "model", "path", "baud", "setConf", "audioInput", "audioOutput", "profile", "sdrangelSpectrumPort", "sdrangelRfOffsetHz", "rtlIqPort", "sdrppServer", "accessories"].includes(key)) throw fail(`Campo de radio no admitido: ${key}`);
    if (typeof item.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(item.id) || seen.has(item.id)) throw fail("Identificador de radio no válido o repetido.");
    seen.add(item.id);
    let radio;
    if (item.external !== undefined) {
      if (["model", "path", "baud", "setConf"].some(key => item[key] !== undefined)) throw fail("Una radio con rigctld externo no lleva modelo, puerto, velocidad ni ajustes.");
      const error = require("./remote-radio-agent.cjs").externalEndpointError(item.external);
      if (error) throw fail(error);
      radio = { id: item.id, external: item.external };
    } else {
      if (!Number.isInteger(item.model) || item.model < 1 || item.model > 99999) throw fail("Modelo Hamlib no válido.");
      if (!isValidPort(item.path)) throw fail("Puerto serie de la radio no válido.");
      radio = { id: item.id, model: item.model, path: item.path };
    }
    if (item.baud !== undefined && item.external === undefined) {
      if (!SERIAL_BAUDS.has(item.baud)) throw fail("Velocidad no válida.");
      radio.baud = item.baud;
    }
    if (item.setConf !== undefined && item.external === undefined) {
      if (typeof item.setConf !== "string" || !/^[A-Za-z0-9_=,.-]{1,120}$/.test(item.setConf)) throw fail("Ajuste de la radio no válido.");
      radio.setConf = item.setConf;
    }
    if (item.profile !== undefined) {
      const profile = findStationRadio(item.profile, catalog);
      if (!profile || (radio.external ? profile.bridge === false : profile.hamlibModel !== radio.model || profile.usb === false)) throw fail("Perfil de radio no válido.");
      radio.profile = profile.id;
    }
    if (item.accessories !== undefined) {
      const accessoriesModule = require("./station-accessories.cjs");
      try { radio.accessories = accessoriesModule.validateAccessories(item.accessories, accessoriesModule.loadCatalog(), radio.profile); }
      catch (error) { throw fail(error.message); }
    }
    if (item.rtlIqPort !== undefined) {
      if (!Number.isInteger(item.rtlIqPort) || item.rtlIqPort < 1024 || item.rtlIqPort > 65535) throw fail("Puerto I/Q no válido.");
      radio.rtlIqPort = item.rtlIqPort;
    }
    if (item.sdrppServer !== undefined) {
      if (typeof item.sdrppServer !== "boolean") throw fail("Configuración SDR++ no válida.");
      radio.sdrppServer = item.sdrppServer;
    }
    if (item.sdrangelRfOffsetHz !== undefined) {
      const offset = item.sdrangelRfOffsetHz;
      if (!Number.isSafeInteger(offset) || Math.abs(offset) > 100_000_000_000) throw fail("Desplazamiento RF no válido.");
      radio.sdrangelRfOffsetHz = offset;
    }
    if (item.sdrangelSpectrumPort !== undefined) {
      const port = item.sdrangelSpectrumPort;
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw fail("Puerto de espectro SDRangel no válido.");
      radio.sdrangelSpectrumPort = port;
    }
    if (item.audioInput !== undefined) {
      if (typeof item.audioInput !== "string" || !AUDIO_DEVICE.test(item.audioInput)) throw fail("Nombre de dispositivo de audio no válido (máximo 128 caracteres, sin comillas ni saltos de línea).");
      if (item.audioInput.trim()) radio.audioInput = item.audioInput.trim();
    }
    if (item.audioOutput !== undefined) {
      if (typeof item.audioOutput !== "string" || !AUDIO_DEVICE.test(item.audioOutput)) throw fail("Nombre de dispositivo de audio no válido (máximo 128 caracteres, sin comillas ni saltos de línea).");
      if (item.audioOutput.trim()) radio.audioOutput = item.audioOutput.trim();
    }
    return radio;
  });
}

// Returns the normalised configuration or throws an error with status 400. Unknown keys are rejected.
function validateConfig(input, catalog = loadCatalog()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail("Configuración no válida.");
  for (const key of Object.keys(input)) if (!CONFIG_KEYS.includes(key)) throw fail(`Campo no admitido: ${key}`);
  const radio = typeof input.radio === "string" ? findStationRadio(input.radio, catalog) : null;
  if (!radio) throw fail("Radio desconocida.");
  const link = input.link === undefined ? radio.links[0] : input.link;
  if (link !== "usb" && link !== "lan") throw fail("Enlace no válido (usb o lan).");
  if (link === "usb" && !radio.links.includes("usb")) throw fail("Esta radio no tiene enlace USB.");
  if (link === "lan" && input.radios === undefined && !radio.links.some(item => item === "lan" || item === "wifi")) throw fail("Esta radio no tiene enlace de red.");
  const config = { radio: radio.id, link, listen: "local", agentPort: DEFAULT_AGENT_PORT, rotor: null, relay: null };
  if (link === "usb") {
    if (!isValidPort(input.port)) throw fail("Puerto serie no válido (COMn o /dev/ttyUSBn, /dev/ttyACMn, /dev/serial/by-id/...).");
    config.port = input.port;
    if (input.baud !== undefined) {
      if (!Number.isInteger(input.baud) || input.baud < 300 || input.baud > 4_000_000) throw fail("Velocidad no válida.");
      config.baud = input.baud;
    }
    if (input.netAddress !== undefined) throw fail("netAddress solo se usa con enlace de red.");
  } else {
    if (!isValidNetAddress(input.netAddress)) throw fail("Dirección de red no válida (equipo:puerto).");
    config.netAddress = input.netAddress;
    if (input.port !== undefined || input.baud !== undefined) throw fail("port y baud solo se usan con enlace USB.");
  }
  if (input.rotor !== undefined && input.rotor !== null) {
    const rotor = input.rotor;
    if (typeof rotor !== "object" || Array.isArray(rotor)) throw fail("Rotor no válido.");
    for (const key of Object.keys(rotor)) if (!["id", "port", "baud", "motion", "park", "azimuthOffset", "elevationOffset", "resource"].includes(key)) throw fail(`Campo de rotor no admitido: ${key}`);
    const rotorEntry = typeof rotor.id === "string" ? findRotor(rotor.id, catalog) : null;
    if (!rotorEntry) throw fail("Rotor desconocido.");
    if (rotorEntry.link && rotorEntry.link !== "serial") throw fail("Este perfil de rotor no usa puerto serie y aún no se admite.");
    if (!isValidPort(rotor.port)) throw fail("Puerto del rotor no válido.");
    config.rotor = { id: rotor.id, port: rotor.port };
    if (rotor.motion !== undefined) {
      if (typeof rotor.motion !== "boolean") throw fail("Movimiento del rotor no válido.");
      // Profiles that are only documented never move: the flag is stored as false until bench evidence exists.
      config.rotor.motion = rotor.motion && rotorMotionAllowed(rotorEntry);
    }
    if (rotor.park !== undefined && rotor.park !== null) {
      const park = rotor.park;
      if (typeof park !== "object" || !Number.isFinite(park.azimuth) || !Number.isFinite(park.elevation)) throw fail("Aparcado del rotor no válido.");
      config.rotor.park = { azimuth: park.azimuth, elevation: park.elevation };
    }
    for (const key of ["azimuthOffset", "elevationOffset"]) {
      if (rotor[key] === undefined) continue;
      if (!Number.isFinite(rotor[key]) || Math.abs(rotor[key]) > 180) throw fail("Calibración del rotor no válida.");
      config.rotor[key] = rotor[key];
    }
    if (rotor.resource !== undefined && rotor.resource !== null && rotor.resource !== "") {
      if (typeof rotor.resource !== "string" || !/^[a-z0-9-]{1,32}$/.test(rotor.resource)) throw fail("Recurso de antena del rotor no válido.");
      config.rotor.resource = rotor.resource;
    }
    if (rotor.baud !== undefined) {
      if (!Number.isInteger(rotor.baud) || rotor.baud < 300 || rotor.baud > 115200) throw fail("Velocidad del rotor no válida.");
      config.rotor.baud = rotor.baud;
    }
  }
  config.relay = validateRelay(input.relay);
  config.audio = validateAudio(input.audio);
  if (input.tunerKind !== undefined) {
    if (!TUNER_KINDS.includes(input.tunerKind)) throw fail("Sintonizador no válido (interno o atas).");
    config.tunerKind = input.tunerKind;
  }
  if (input.listen !== undefined) {
    if (input.listen !== "local" && input.listen !== "lan") throw fail("Modo de escucha no válido (local o lan).");
    config.listen = input.listen;
  }
  if (input.agentPort !== undefined) {
    if (!Number.isInteger(input.agentPort) || input.agentPort < 1024 || input.agentPort > 65535 || input.agentPort === RIGCTLD_PORT || input.agentPort === ROTCTLD_PORT) throw fail("Puerto del agente no válido.");
    config.agentPort = input.agentPort;
  }
  if (input.radios !== undefined) config.radios = validateRadios(input.radios, catalog);
  return config;
}

function loadStationConfig(dir, catalog = loadCatalog()) {
  const file = path.join(dir, CONFIG_FILE);
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  let stored;
  try { stored = JSON.parse(text); } catch { throw new Error(`Configuración corrupta: ${file}`); }
  return validateConfig(stored, catalog);
}

function writeStationConfig(dir, config) {
  const file = path.join(dir, CONFIG_FILE);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeAtomic(file, `${JSON.stringify(config, null, 2)}\n`, fs.renameSync);
  try { fs.chmodSync(file, 0o600); } catch { /* not supported on every platform */ }
}

function redactConfig(config) {
  if (!config) return null;
  return { ...config, relay: config.relay ? { url: config.relay.url, station: config.relay.station, hasSecret: Boolean(config.relay.secret) } : null };
}

// ---- Launch plan ----
const isExternalRig = (radio, config) => radio.maker === "Icom" && config.link === "lan";

function rigctldArgs({ model, path: rigPath, baud, setConf, port = RIGCTLD_PORT }) {
  const args = ["-m", String(model), "-r", rigPath];
  if (baud) args.push("-s", String(baud));
  if (setConf) args.push(`--set-conf=${setConf}`);
  args.push("-T", "127.0.0.1", "-t", String(port));
  return args;
}

// Profiles offered by the picker, each with whether motion may be enabled.
function rotorPickerList() {
  return loadRotorProfiles().profiles.map(profile => ({
    id: profile.id, maker: profile.maker, model: profile.model, variant: profile.variant, kind: profile.kind, link: profile.link, axes: profile.axes,
    protocol: profile.protocol, evidence: profile.evidence, sensor: profile.sensor, drive: profile.drive, hamlibModel: profile.hamlibModel,
    pending: profile.pending || [], notes_es: profile.notes_es, motionAllowed: rotorMotionAllowed(profile)
  }));
}

function rotctldArgs({ profile, model = profile?.hamlibModel, path: rotorPath, baud = profile?.serial?.baud, port = ROTCTLD_PORT }) {
  const args = ["-m", String(model), "-r", rotorPath];
  if (baud) args.push("-s", String(baud));
  args.push("-T", "127.0.0.1", "-t", String(port));
  return args;
}

// Elevation limits default to 0/0 (azimuth-only): the catalog has no verified limits, so none are inferred.
function rotorAgentConfig(rotor, catalog = loadCatalog(), port = ROTCTLD_PORT) {
  const entry = findRotor(rotor.id, catalog);
  return {
    port, label: `${entry.maker} ${entry.model}`, motionEnabled: rotor.motion === true && rotorMotionAllowed(entry),
    park: rotor.park || null, azimuthOffset: rotor.azimuthOffset || 0, elevationOffset: rotor.elevationOffset || 0,
    resource: rotor.resource || null
  };
}

// Icom over LAN goes through wfview's rigctld-compatible server, which the agent talks to directly.
function buildPlan(config, { catalog = loadCatalog(), find = findForModel, v2 = false, rigPort, rotorPort } = {}) {
  const radio = findStationRadio(config.radio, catalog);
  if (!radio) throw fail("Radio desconocida.");
  // v2 never uses the fixed 4532/4533: the caller picks free loopback ports first.
  if (v2 && (!Number.isInteger(rigPort) || (config.rotor && !Number.isInteger(rotorPort)))) throw fail("Falta un puerto libre para rigctld o rotctld.", 409);
  const rigListen = v2 ? rigPort : RIGCTLD_PORT;
  const plan = { rig: null, rotor: null, agent: { rigctldHost: "127.0.0.1", rigctldPort: rigListen }, openDelayMs: radio.serial.openDelayMs || 0 };
  if (v2) { plan.rotorPort = config.rotor ? rotorPort : null; plan.radios = []; }
  if (v2 && config.radios) {
    if (config.radios.some(entry => !entry.external && !find("rigctld", entry.model))) throw fail("No se encuentra rigctld. Instala Hamlib 4.x.", 409);
    plan.radios = config.radios;
  } else if (isExternalRig(radio, config)) {
    const index = config.netAddress.lastIndexOf(":");
    plan.agent = { rigctldHost: config.netAddress.slice(0, index), rigctldPort: Number(config.netAddress.slice(index + 1)) };
    plan.openDelayMs = 0;
    if (v2) {
      // The v2 child connects to this address itself; the same strict grammar as its --rigctld-external flag applies here.
      if (!require("./remote-radio-agent.cjs").parseExternalEndpoint(config.netAddress)) throw fail("La dirección de la radio por LAN no es válida en el modo multioperador (equipo o IPv4 con puerto; IPv6 no admitido).", 409);
      plan.radios = [{ id: "main", external: config.netAddress }];
    }
  } else {
    if (v2 && config.link === "lan") throw fail(`${radio.maker} ${radio.model}: las radios por red (FlexRadio/SmartSDR incluido) no se admiten todavía en el modo multioperador; usa una Icom por LAN o el cable USB.`, 409);
    if (radio.hamlibModel === null) throw fail(`${radio.maker} ${radio.model}: sin modelo Hamlib citado (${radio.nativeProtocol}); CAT del shack pendiente de fuente.`, 409);
    const command = find("rigctld", radio.hamlibModel);
    if (!command) throw fail("No se encuentra rigctld. Instala Hamlib 4.x (https://github.com/Hamlib/Hamlib/releases).", 409);
    const usb = config.link === "usb";
    const rigConfig = {
      model: radio.hamlibModel, path: usb ? config.port : config.netAddress,
      baud: usb ? config.baud || radio.serial.baud : 0, setConf: usb ? radio.serial.setConf : ""
    };
    plan.rig = { name: "rigctld", command, args: rigctldArgs({ ...rigConfig, port: rigListen }) };
    if (v2) plan.radios = [{ id: "main", ...rigConfig }];
  }
  if (config.rotor) {
    const rotor = findRotor(config.rotor.id, catalog);
    const command = find("rotctld");
    if (!command) throw fail("No se encuentra rotctld. Instala Hamlib 4.x.", 409);
    plan.rotor = { name: "rotctld", command, args: rotctldArgs({ profile: rotor, path: config.rotor.port, baud: config.rotor.baud || rotor.serial?.baud, ...(v2 ? { port: rotorPort } : {}) }) };
  }
  return plan;
}

// ---- Process supervision ----
function createManaged({ name, command, args, spawn, log, backoff, now = Date.now }) {
  let child = null;
  let stopped = true;
  let timer = null;
  let killTimer = null;
  let failures = 0;
  let startedAt = 0;
  let immediate = false;
  const state = { restarts: 0, lastExit: null };
  const waiters = [];

  function settle() {
    clearTimeout(killTimer);
    while (waiters.length) waiters.shift()();
  }
  function schedule() {
    if (stopped) return;
    failures = now() - startedAt > 10_000 ? 1 : failures + 1;
    const delay = immediate ? 0 : Math.min(backoff.max, backoff.min * 2 ** (failures - 1));
    immediate = false;
    state.restarts += 1;
    log(`${name} terminó; reintento en ${delay} ms`);
    timer = setTimeout(launch, delay);
    timer.unref?.();
  }
  function launch() {
    timer = null;
    startedAt = now();
    let current;
    try {
      current = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, shell: false });
    } catch (error) {
      state.lastExit = { error: error.message };
      schedule();
      return;
    }
    child = current;
    let done = false;
    const finish = exit => {
      if (done) return;
      done = true;
      state.lastExit = exit;
      if (child === current) child = null;
      settle();
      schedule();
    };
    for (const stream of [current.stdout, current.stderr]) {
      stream?.on("data", chunk => { const text = String(chunk).trim(); if (text) log(`[${name}] ${text.slice(0, 500)}`); });
    }
    current.once("error", error => finish({ error: error.message }));
    current.once("exit", (code, signal) => finish({ code, signal }));
  }

  return {
    name, command, args,
    start() { stopped = false; failures = 0; if (!child && !timer) launch(); },
    // Hard kill and immediate relaunch (no backoff), used when the process stops answering.
    restart() {
      if (stopped) return;
      immediate = true;
      clearTimeout(timer);
      timer = null;
      if (!child) { launch(); return; }
      try { child.kill("SIGKILL"); } catch { /* already gone */ }
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      if (!child) return Promise.resolve();
      return new Promise(resolve => {
        waiters.push(resolve);
        killTimer = setTimeout(() => { try { child?.kill("SIGKILL"); } catch { /* already gone */ } }, 2000);
        killTimer.unref?.();
        try { child.kill(); } catch { settle(); }
      });
    },
    state: () => ({ running: child !== null, pid: child?.pid ?? null, restarts: state.restarts, lastExit: state.lastExit })
  };
}

// The radios the central supervises. A single configured radio takes the id the access store already uses for it.
function registeredRadioIds(configDir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(configDir, "remote-access.json"), "utf8"));
    return data.stations.flatMap(station => station.radios);
  } catch { return null; }
}

function originalRadioId(config, known) {
  return known.includes(config.radio) || known.length !== 1 ? config.radio : known[0];
}

function centralRadios(config, plan, configDir) {
  if (config.radios) {
    const registered = registeredRadioIds(configDir);
    const unknown = registered ? plan.radios.map(radio => radio.id).filter(id => !registered.includes(id)) : [];
    if (unknown.length) throw fail(`Estas radios no están en ninguna estación: ${unknown.join(", ")}. En esta versión solo se usan las radios registradas al activar el modo multioperador.`, 409);
    return plan.radios;
  }
  const id = originalRadioId(config, registeredRadioIds(configDir) ?? []);
  return plan.radios.map(radio => {
    const { setConf, ...rest } = radio;
    return { ...rest, id, profile: config.radio, ...(setConf ? { setConf } : {}), ...(config.audio?.input ? { audioInput: config.audio.input } : {}), ...(config.audio?.output ? { audioOutput: config.audio.output } : {}) };
  });
}

// The station only needs a few members of the single agent; the central provides them for its first radio.
function centralAsAgent(central, radioIds) {
  const [radioId] = radioIds;
  return {
    central, start: () => central.start(), close: () => central.close(),
    get spki() { return central.spki; }, get auth() { return central.auth; }, get store() { return central.store; },
    get server() { return central.server; },
    snapshot() {
      const base = central.snapshotOf(radioId) ?? {};
      return { ...base, connected: central.stateOf(radioId) !== "offline" && base.connected !== false, relay: null };
    },
    transmitting: () => radioIds.some(id => central.snapshotOf(id)?.ptt === true),
    relayLinks: () => null
  };
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter(item => item && item.family === "IPv4" && !item.internal).map(item => item.address);
}

function createStation(options = {}) {
  const catalog = options.catalog || loadCatalog();
  const spawn = options.spawn || childProcess.spawn;
  const find = options.findBinary || findForModel;
  const createAgent = options.createAgent || (agentOptions => require("./remote-agent.cjs").createRemoteAgent(agentOptions));
  // In v2 the station runs the central with one child per radio, never the single agent.
  const createCentral = options.createCentral || (centralOptions => require("./remote-central.cjs").createCentral(centralOptions));
  // The agent's access mode, read before anything starts. Writes nothing (remote-agent.cjs readAccessMode).
  const readAccessMode = options.readAccessMode || (dir => require("./remote-agent.cjs").readAccessMode(dir));
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const log = options.log || (() => {});
  const configDir = options.configDir || defaultConfigDir();
  const backoff = { min: options.backoffMinMs ?? 1000, max: options.backoffMaxMs ?? 30_000 };
  let rig = null;
  let rotor = null;
  let agent = null;
  let running = false;
  let starting = false;
  let active = null;
  let external = null;
  let failure = null;
  let emergency = null;
  const makeClient = options.createRigctldClient || (clientOptions => new RigctldClient(clientOptions));
  const emergencyMs = options.emergencyTimeoutMs ?? 30_000;
  const restartCooldownMs = options.restartCooldownMs ?? 30_000;
  const lastRestartAt = new Map();
  const wait = ms => new Promise(resolve => { setTimeout(resolve, ms).unref?.(); });
  const pickPort = options.pickFreePort || (pickOptions => require("./remote-central.cjs").pickFreePort(pickOptions));

  // The agent reports rigctld hung while transmitting: kill it, relaunch it and, as soon as it accepts
  // connections, send tuner stop + txOff + T 0 before anything else can touch the radio.
  function emergencyStop({ cat, tunerKind, target, radioId = "main" }) {
    if (emergency) return emergency;
    if (Date.now() - (lastRestartAt.get(radioId) ?? -Infinity) < restartCooldownMs) return Promise.resolve();
    lastRestartAt.set(radioId, Date.now());
    emergency = (async () => {
      log("rigctld no responde con TX activo: se reinicia para parar la transmisión");
      rig?.restart();
      const deadline = Date.now() + emergencyMs;
      let stopped = false;
      while (!stopped && Date.now() < deadline && rig) {
        const client = makeClient({ host: target.rigctldHost, port: target.rigctldPort, reconnectMs: 100, timeoutMs: 1500, rawAllow: catAllowList(cat), socketFactory: options.socketFactory });
        const connected = new Promise(resolve => client.once("connect", () => resolve(true)));
        client.start();
        try {
          if (await Promise.race([connected, wait(Math.max(0, deadline - Date.now())).then(() => false)])) {
            stopped = await stopSequence(client, { cat, tunerKind, tuner: true, log });
          }
        } finally { client.stop(); }
        if (!stopped) await wait(200);
      }
      const message = stopped ? "Parada de emergencia: rigctld no respondía" : "Parada de emergencia fallida: rigctld no responde tras reiniciarlo";
      if (agent?.notify) agent.notify(message); else log(message);
    })().finally(() => { emergency = null; });
    return emergency;
  }

  async function start(config) {
    if (running || starting) throw fail("La estación ya está en marcha.", 409);
    starting = true;
    failure = null;
    try {
      // F9: in the new (v2) mode the agent chooses its own LAN address, always uses TLS with its stable key and has no
      // relay, so an incompatible setting is an error and is never ignored. Checked before any process starts.
      const v2 = readAccessMode(configDir) === "v2";
      if (v2 && config.relay) throw fail("El modo multioperador no admite relé: quita el relé de la configuración.", 409);
      if (v2 && config.listen !== "lan") throw fail("El modo multioperador solo escucha en la red local: usa listen \"lan\".", 409);
      if (!v2 && config.radios) throw fail("La lista de radios solo se usa en el modo multioperador.", 409);
      let ports = {};
      if (v2) {
        const reserved = [config.agentPort, config.agentPort + 1];
        const rigPort = await pickPort({ reserved });
        ports = { v2: true, rigPort, rotorPort: config.rotor ? await pickPort({ reserved, taken: [rigPort] }) : undefined };
      }
      const plan = buildPlan(config, { catalog, find, ...ports });
      external = plan.rig ? null : plan.agent;
      // In v2 each radio's own child starts its rigctld; the station only supervises the rotor's.
      if (plan.rig && !v2) rig = createManaged({ ...plan.rig, spawn, log, backoff });
      if (plan.rotor) rotor = createManaged({ ...plan.rotor, spawn, log, backoff });
      let radios = null;
      if (v2) {
        radios = centralRadios(config, plan, configDir);
        if (radios.length === 0) throw fail("El modo multioperador necesita una radio con puerto serie; las radios por LAN no se admiten todavía.", 409);
      }
      rig?.start();
      rotor?.start();
      if (plan.openDelayMs) await sleep(plan.openDelayMs);
      const lan = config.listen === "lan";
      const radioEntry = findStationRadio(config.radio, catalog);
      if (v2) {
        const central = createCentral({
          configDir, port: config.agentPort, radios, log,
          rotor: plan.rotor ? rotorAgentConfig(config.rotor, catalog, plan.rotorPort) : undefined,
          supervisor: { reservedPorts: [config.agentPort, config.agentPort + 1, ...(plan.rotorPort ? [plan.rotorPort] : [])] }
        });
        agent = centralAsAgent(central, radios.map(radio => radio.id));
      } else agent = createAgent({
        configDir, host: lan ? "0.0.0.0" : "127.0.0.1", tls: lan, port: config.agentPort,
        rigctldHost: plan.agent.rigctldHost, rigctldPort: plan.agent.rigctldPort,
        rotor: plan.rotor ? rotorAgentConfig(config.rotor, catalog, ROTCTLD_PORT) : undefined,
        radioScope: radioEntry?.scope, radioCat: radioEntry?.cat, radioId: radioEntry?.id, radio: radioEntry, tunerKind: config.tunerKind,
        socketFactory: options.socketFactory,
        onRigctldHung: plan.rig ? () => emergencyStop({ cat: radioEntry?.cat || null, tunerKind: config.tunerKind || "internal", target: plan.agent }) : undefined,
        relay: config.relay || undefined, audio: config.audio, log
      });
      await agent.start();
      active = config;
      running = true;
    } catch (error) {
      failure = error.message;
      await teardown();
      throw error;
    } finally {
      starting = false;
    }
  }

  async function teardown() {
    const current = agent;
    agent = null;
    await current?.close().catch(() => {});
    await rotor?.stop();
    await rig?.stop();
    rig = null;
    rotor = null;
    external = null;
    active = null;
    running = false;
  }

  async function stop() {
    await teardown();
  }

  function links() {
    if (!agent || !active) return null;
    // v2 clients enrol with an invitation: the links carry no token, fingerprint or relay.
    if (agent.spki) {
      const address = agent.server?.address?.();
      const console = address && typeof address === "object" ? [`https://${address.address}:${address.port}/`] : [];
      return { console, android: [], relay: null };
    }
    const port = active.agentPort;
    const hosts = active.listen === "lan" ? lanAddresses() : ["127.0.0.1"];
    const fragment = `#token=${agent.token}${agent.tls ? `&fp=${agent.fingerprint}` : ""}`;
    return {
      console: hosts.map(host => `${agent.tls ? "https" : "http"}://${host}:${port}/${fragment}`),
      android: hosts.map(host => `radicodex-remote://pair?host=${host}&port=${port}${fragment}`),
      relay: agent.relayLinks()
    };
  }

  function status() {
    const snapshot = agent ? agent.snapshot() : null;
    const rigState = rig ? rig.state() : null;
    return {
      running, starting, error: failure,
      rigctld: rig ? { mode: "managed", ...rigState } : external ? { mode: "external", running: Boolean(snapshot?.connected), host: external.rigctldHost, port: external.rigctldPort } : agent?.central ? { mode: "managed", running: Boolean(snapshot?.connected) } : { mode: "none", running: false },
      rotctld: rotor ? rotor.state() : null,
      agent: agent && active ? { running: true, port: active.agentPort, listen: active.listen, rigConnected: Boolean(snapshot.connected), relay: snapshot.relay } : { running: false },
      links: links()
    };
  }

  // Read-only sample for the antenna page "Measure SWR from radio": never sends anything to the radio. The SWR value is
  // present only while the radio itself reports TX (rig.ptt comes from polling rigctld) and has a meter reading; "raw" is the
  // 0-255 RM6 value of a raw-CAT radio (convert with AntennaCore.swrFromMeter), "hamlib" is already an SWR ratio.
  function swrSample() {
    const snapshot = agent ? agent.snapshot() : null;
    if (!snapshot) return { running: false, connected: false, ptt: false, radioId: null, freqHz: null, swr: null, source: null };
    const transmitting = Boolean(snapshot.ptt && snapshot.tx);
    const reading = transmitting && Number.isFinite(snapshot.tx.swr) ? snapshot.tx.swr : null;
    return {
      running: true, connected: Boolean(snapshot.connected), ptt: Boolean(snapshot.ptt), radioId: active?.radio ?? null,
      freqHz: Number.isFinite(snapshot.freq) ? snapshot.freq : null, swr: reading, source: reading === null ? null : snapshot.tx.source
    };
  }

  // v2 only, for the local admin server in this process: the running agent's auth, store and address.
  function access() {
    if (!agent?.spki || !agent.auth || !agent.store) return null;
    const address = agent.server?.address?.();
    if (!address || typeof address !== "object") return null;
    return { auth: agent.auth, store: agent.store, spki: agent.spki, agentId: agent.store.data().agentId, address, central: agent.central ?? null };
  }

  // Any radio of the station, not only the first: an update must not restart the station under an operator.
  const transmitting = () => Boolean(agent && (agent.transmitting ? agent.transmitting() : agent.snapshot().ptt));

  return { start, stop, status, swrSample, transmitting, access, get running() { return running; } };
}

// ---- Controller: configuration file + supervisor + detection ----
function createController(options = {}) {
  const configDir = options.configDir || defaultConfigDir();
  const catalog = options.catalog || loadCatalog();
  const log = options.log || (() => {});
  const station = options.station || createStation({ configDir, catalog, log });
  const detect = options.detect || (() => detectPorts({ catalog }));
  const listDevices = options.listDevices || (() => require("./remote-audio.cjs").listAudioDevices());
  const mode = options.mode || "desktop";

  const readConfig = () => loadStationConfig(configDir, catalog);
  function configuredRadios(config) {
    if (!config) return [];
    if (config.radios) return config.radios;
    const profile = findStationRadio(config.radio, catalog);
    const known = registeredRadioIds(configDir) ?? [];
    const id = originalRadioId(config, known);
    if (isExternalRig(profile, config)) return [{ id, profile: profile.id, external: config.netAddress, audioInput: config.audio?.input, audioOutput: config.audio?.output }];
    if (config.link !== "usb" || profile.hamlibModel === null) return [];
    return [{ id, profile: profile.id, model: profile.hamlibModel, path: config.port,
      baud: config.baud || profile.serial.baud || undefined, setConf: profile.serial.setConf, audioInput: config.audio?.input, audioOutput: config.audio?.output }];
  }
  let admin = null;
  let adminUrl = null;
  return {
    mode, configDir,
    hasConfig() { try { return readConfig() !== null; } catch { return false; } },
    catalog: () => ({ radios: catalog.radios, rotors: catalog.rotors, rotorProfiles: rotorPickerList(), rotorAliases: Object.fromEntries(catalog.rotors.filter(item => item.profile).map(item => [item.id, item.profile])), amplifiers: catalog.amplifiers, hamlibVersion: catalog.hamlibVersion, parity: loadParity() }),
    ports: () => detect(),
    devices: () => listDevices(),
    async probeLocalCat(port) {
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw fail("Introduce un puerto TCP local válido (1024–65535).");
      const rig = new RigctldClient({ host: "127.0.0.1", port, timeoutMs: 1200, authorize(line) {
        if (!["f", "m", "t"].includes(line)) throw new Error("La comprobación CAT solo admite lecturas.");
      } });
      try {
        const connected = once(rig, "connect", { signal: AbortSignal.timeout(1200) });
        rig.start();
        await connected;
        const frequencyHz = await rig.getFreq();
        const { mode, passband } = await rig.getMode();
        const ptt = await rig.getPtt({ strict: true });
        if (!Number.isSafeInteger(frequencyHz) || frequencyHz < 1 || !/^[A-Z0-9-]{1,16}$/.test(mode) || ptt === null) {
          throw new Error("Respuesta CAT incompleta.");
        }
        return { frequencyHz, mode, passband, ptt };
      } catch {
        throw fail("El puente local no respondió con frecuencia, modo y estado PTT válidos.", 409);
      } finally {
        rig.stop();
      }
    },
    adminRadioConfig() {
      // Tuners and amplifiers the admin may pick; `fits` limits a device to the radio profiles it names.
      const accessoryDevices = require("./station-accessories.cjs").loadCatalog().devices
        .filter(device => device.kind === "tuner" || device.kind === "amplifier")
        .map(({ id, kind, maker, model, fits, driver, status }) => ({ id, kind, maker, model, fits: fits ?? null, driver: driver ?? null, status }));
      return { profiles: adminProfiles(catalog), bauds: [...SERIAL_BAUDS], connections: configuredRadios(readConfig()), accessoryDevices };
    },
    configureAdminRadio(input, register) {
      const profile = typeof input.profile === "string" && findStationRadio(input.profile, catalog);
      if (!profile || !["usb", "bridge"].includes(input.transport)) throw fail("Elige un modelo y un enlace válidos.");
      if (input.transport === "bridge" && profile.bridge === false) throw fail("El backend necesita un adaptador específico.");
      if (input.transport === "usb" && (!profile.links.includes("usb") || profile.hamlibModel === null)) throw fail("Este perfil no admite CAT por USB. Usa un puente rigctld compatible.");
      const previous = readConfig();
      const existing = configuredRadios(previous);
      const entry = { id: input.radioId, profile: profile.id };
      if (input.transport === "bridge") {
        if (input.baud !== undefined) throw fail("El puente LAN no lleva velocidad serie.");
        entry.external = input.endpoint;
      } else {
        entry.model = profile.hamlibModel;
        entry.path = input.endpoint;
        entry.baud = input.baud ?? (profile.serial.baud || undefined);
        entry.setConf = profile.serial.setConf;
      }
      if (input.audioInput) entry.audioInput = input.audioInput;
      const saved = existing.find(value => value.id === entry.id);
      const receiver = profile.id === sdrRadio.PROFILE;
      // The agent answers for the receiver itself, on ports of its own.
      if (receiver) Object.assign(entry, { external: `127.0.0.1:${sdrRadio.RIG_PORT}`, audioInput: `udp:127.0.0.1:${sdrRadio.AUDIO_PORT}` });
      // The (tr)uSDX's own cable carries both directions, and only at its full speed.
      const cable = trusdx.DEVICE;
      const wanted = [input.audioInput, input.audioOutput].includes(cable);
      if (wanted && (profile.id !== trusdx.PROFILE || input.transport !== "usb")) throw fail("El audio por el cable CAT solo existe en la (tr)uSDX conectada por USB.");
      if (wanted && entry.baud && entry.baud !== trusdx.BAUD) throw fail("El audio por el cable de la (tr)uSDX necesita 115200 baudios.");
      const audioOutput = receiver ? undefined : input.audioOutput ?? (input.audioInput === cable ? cable : saved?.audioOutput === cable ? undefined : saved?.audioOutput);
      if (audioOutput) entry.audioOutput = audioOutput;
      for (const key of receiver ? [] : ["rtlIqPort", "sdrangelSpectrumPort", "sdrangelRfOffsetHz", "sdrppServer", "accessories"]) {
        const value = Object.hasOwn(input, key) ? input[key] : saved?.[key];
        if (value !== undefined && value !== null) entry[key] = value;
      }
      const endpointKey = value => String(value.external ?? value.path).toLowerCase().replace(/^localhost:/, "127.0.0.1:");
      if (existing.some(value => value.id !== entry.id && endpointKey(value) === endpointKey(entry))) throw fail("Otra radio ya usa ese puerto o dirección.", 409);
      const radios = existing.some(value => value.id === entry.id)
        ? existing.map(value => value.id === entry.id ? entry : value) : [...existing, entry];
      const base = previous ?? (input.transport === "usb"
        ? { radio: profile.id, link: "usb", port: entry.path }
        : { radio: profile.id, link: "lan", netAddress: entry.external });
      const config = validateConfig({ ...base, radios }, catalog);
      // A disk failure leaves an editable entry with no permissions and the previous runnable configuration intact.
      register();
      writeStationConfig(configDir, config);
      const plain = value => JSON.parse(JSON.stringify(value ?? null));
      return { changed: !isDeepStrictEqual(plain(saved), plain(config.radios.find(value => value.id === entry.id))) };
    },
    status() {
      let config = null;
      let configError = null;
      try { config = readConfig(); } catch (error) { configError = error.message; }
      return { available: true, mode: this.mode, config: redactConfig(config), configError, ...station.status() };
    },
    saveConfig(body) {
      if (station.running) throw fail("Detén la estación antes de cambiar la configuración.", 409);
      const config = validateConfig(body, catalog);
      if (config.relay && !config.relay.secret) {
        let previous = null;
        try { previous = readConfig(); } catch { /* corrupt file is replaced */ }
        if (!previous?.relay?.secret || previous.relay.url !== config.relay.url || previous.relay.station !== config.relay.station) {
          throw fail("Indica el secreto del relé.");
        }
        config.relay.secret = previous.relay.secret;
      }
      if (!fs.existsSync(path.join(configDir, CONFIG_FILE)) && !fs.existsSync(path.join(configDir, "remote-access.json"))) {
        require("./remote-tls.cjs").ensureStable(configDir, { create: true });
      }
      writeStationConfig(configDir, config);
      return redactConfig(config);
    },
    transmitting: () => station.transmitting?.() === true,
    swrSample: () => (station.swrSample ? station.swrSample() : { running: false, connected: false, ptt: false, radioId: null, freqHz: null, swr: null, source: null }),
    async start() {
      const config = readConfig();
      if (!config) throw fail("Guarda primero la configuración.", 409);
      await station.start(config);
      // In v2 the local administration starts with the station.
      if (readAccessModeOf(configDir) === "v2") await this.adminStart().catch(error => log(`Administración: ${error.message}`));
      return this.status();
    },
    async stop() {
      await station.stop();
      return this.status();
    },
    access: () => station.access?.() ?? null,
    // 127.0.0.1 only, on the agent port + 1. A busy or invalid port is an error; no other port is tried.
    async adminStart() {
      if (admin) return { url: adminUrl };
      let config = null;
      try { config = readConfig(); } catch { /* default port */ }
      const port = (config?.agentPort ?? DEFAULT_AGENT_PORT) + 1;
      // The one-time code for the first PIN goes to the console and to a private file in the config dir (the admin
      // server writes it): never to a log or a response.
      const onSetupCode = code => console.log(`BricoHams: código de un solo uso para crear el PIN de administración (solo este PC): ${code} (también en ${path.join(configDir, "admin-setup-code.txt")})`);
      const server = require("./remote-admin.cjs").createAdminServer({ configDir, controller: this, port, onSetupCode, onStopStation: options.onStopRequest });
      await server.start();
      admin = server;
      adminUrl = `http://127.0.0.1:${port}/`;
      return { url: adminUrl };
    },
    async adminStop() {
      const current = admin;
      admin = null;
      adminUrl = null;
      await current?.close();
    }
  };
}

function readAccessModeOf(configDir) {
  try { return require("./remote-agent.cjs").readAccessMode(configDir); } catch { return "legacy"; }
}

// ---- HTTP API shared by server.cjs (desktop) and the headless setup server ----
async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw fail("Petición demasiado grande.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Returns true when the request belonged to /api/remote/ (and was answered).
async function handleRemoteApi(controller, request, response, url, { protocol = "http", authorize, allowAdmin = false } = {}) {
  if (!url.pathname.startsWith("/api/remote/")) return false;
  const send = (status, body) => {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  };
  const routes = {
    "GET /api/remote/status": () => controller.status(),
    "GET /api/remote/catalog": () => controller.catalog(),
    "GET /api/remote/ports": async () => ({ ports: await controller.ports() }),
    "GET /api/remote/devices": async () => controller.devices(),
    "GET /api/remote/swr": () => controller.swrSample(),
    "POST /api/remote/config": body => controller.saveConfig(body),
    "POST /api/remote/start": () => controller.start(),
    "POST /api/remote/stop": () => controller.stop(),
    // Only the desktop server on this PC offers it (allowAdmin); the LAN setup server answers 404.
    ...(allowAdmin ? { "POST /api/remote/admin/start": () => controller.adminStart() } : {})
  };
  const route = routes[`${request.method} ${url.pathname}`];
  if (!route) {
    const known = Object.keys(routes).some(key => key.endsWith(` ${url.pathname}`));
    send(known ? 405 : 404, { error: known ? "Método no permitido." : "Ruta no encontrada." });
    return true;
  }
  if (url.search) { send(400, { error: "Parámetros no permitidos." }); return true; }
  try {
    if (authorize) {
      const denied = authorize(request);
      if (denied) { send(denied.status, { error: denied.message, pinRequired: denied.status === 401 }); return true; }
    }
    let body;
    if (request.method === "POST") {
      if (!request.headers.host || request.headers.origin !== `${protocol}://${request.headers.host}`) throw fail("Origen no permitido.", 403);
      if (url.pathname === "/api/remote/admin/start" && !/^(?:127\.0\.0\.1|localhost):\d+$/.test(request.headers.host)) throw fail("Origen no permitido.", 403);
      const text = await readBody(request);
      if (url.pathname === "/api/remote/config") {
        if (request.headers["content-type"] !== "application/json") throw fail("Tipo no permitido.", 403);
        try { body = JSON.parse(text); } catch { throw fail("Configuración JSON no válida."); }
      } else if (text.trim() !== "" && text.trim() !== "{}") {
        throw fail("Esta petición no admite cuerpo.");
      }
    }
    send(200, await route(body));
  } catch (error) {
    send(error.status || 500, { error: error.status ? error.message : "Error interno de la estación." });
    if (!error.status) console.error(`Estación remota: ${error.message}`);
  }
  return true;
}

// ---- Headless mode (Raspberry Pi "Super Station") ----
const SETUP_FILES = Object.freeze({
  "/": ["remoto.html", "text/html; charset=utf-8"],
  "/remoto.html": ["remoto.html", "text/html; charset=utf-8"],
  "/remoto-ui.js": ["remoto-ui.js", "text/javascript; charset=utf-8"],
  "/remoto.css": ["remoto.css", "text/css; charset=utf-8"],
  "/bricohams-logo.png": ["bricohams-logo.png", "image/png"],
  "/ui-i18n.js": ["ui-i18n.js", "text/javascript; charset=utf-8"],
  "/ui-translations.js": ["ui-translations.js", "text/javascript; charset=utf-8"]
});
const SETUP_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const generatePin = () => String(crypto.randomInt(0, 100_000_000)).padStart(8, "0");

function pinAuthorizer(pin, now = Date.now) {
  const digest = value => crypto.createHash("sha256").update(value).digest();
  let failures = 0;
  let lockedUntil = 0;
  return request => {
    if (now() < lockedUntil) return { status: 429, message: "Demasiados intentos. Espera un minuto." };
    const supplied = request.headers["x-setup-pin"];
    if (typeof supplied === "string" && supplied && crypto.timingSafeEqual(digest(pin), digest(supplied))) { failures = 0; return null; }
    if (typeof supplied === "string" && supplied) {
      failures += 1;
      if (failures >= 5) { failures = 0; lockedUntil = now() + 60_000; }
    }
    return { status: 401, message: "PIN de configuración necesario." };
  };
}

// HTTPS (self-signed, fingerprint stored beside the agent identity) on the LAN, protected by a one-time PIN.
// Closes itself once the station has started successfully.
function createSetupServer({ controller, pin, tlsIdentity, log = () => {}, closeDelayMs = 1000 }) {
  const authorize = pinAuthorizer(pin);
  let server;
  let closing = false;
  const setupController = Object.create(controller, {
    start: { value: async () => {
      const result = await controller.start();
      if (!closing) { closing = true; setTimeout(() => close(), closeDelayMs).unref?.(); }
      return result;
    } }
  });
  const handler = async (request, response) => {
    response.setHeader("Content-Security-Policy", SETUP_CSP);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Cache-Control", "no-store");
    let url;
    try { url = new URL(request.url, "https://setup.invalid"); } catch { response.writeHead(400); response.end(); return; }
    if (await handleRemoteApi(setupController, request, response, url, { protocol: tlsIdentity ? "https" : "http", authorize })) return;
    const entry = SETUP_FILES[url.pathname];
    if (!["GET", "HEAD"].includes(request.method) || !entry) { response.writeHead(entry ? 405 : 404); response.end(); return; }
    try {
      const body = fs.readFileSync(path.join(__dirname, entry[0]));
      response.writeHead(200, { "Content-Type": entry[1], "Content-Length": body.length });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch { response.writeHead(500); response.end(); }
  };
  server = tlsIdentity ? https.createServer({ key: tlsIdentity.key, cert: tlsIdentity.cert }, handler) : http.createServer(handler);
  function close() {
    log("Configuración guardada: el servidor de configuración se cierra.");
    return new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); });
  }
  return { server, close };
}

function parseHeadlessArgs(argv) {
  const args = { headless: false, configDir: undefined, setupPort: SETUP_PORT, admin: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--headless") args.headless = true;
    else if (argv[i] === "--admin") args.admin = true;
    else if (argv[i] === "--config-dir" && i + 1 < argv.length) args.configDir = argv[i += 1];
    else if (argv[i] === "--setup-port" && i + 1 < argv.length) {
      const port = Number(argv[i += 1]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Puerto de configuración no válido.");
      args.setupPort = port;
    } else throw new Error(`Argumento no válido: ${argv[i]}`);
  }
  return args;
}

function printLinks(status) {
  for (const url of status.links?.console || []) console.log(`Consola: ${url}`);
  for (const url of status.links?.android || []) console.log(`Android: ${url}`);
  if (status.links?.relay) {
    console.log(`Consola por relé: ${status.links.relay.console}`);
    console.log(`Android por relé: ${status.links.relay.android}`);
  }
}

async function runHeadless(argv = process.argv.slice(2)) {
  const args = parseHeadlessArgs(argv);
  if (!args.headless) throw new Error("Uso: node remote-station.cjs --headless [--config-dir <dir>] [--setup-port <puerto>] [--admin]");
  const configDir = args.configDir || defaultConfigDir();
  const log = message => console.log(`[station] ${message}`);
  const controller = createController({ configDir, log, mode: "station", onStopRequest: () => shutdown() });
  let setup = null;
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await setup?.close().catch(() => {});
    await controller.adminStop().catch(() => {});
    await controller.stop().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  // Packaged service only (the launcher sets it): signed OTA, applied by restarting while the radio is not transmitting.
  if (process.env.RADICODEX_OTA_STATE) require("./ota-updater.cjs").startOta({
    stateDir: process.env.RADICODEX_OTA_STATE, appDir: __dirname, log, isIdle: () => !controller.transmitting(), restart: () => { void shutdown(); }
  });
  if (controller.hasConfig()) {
    printLinks(await controller.start());
    // Old mode: only with --admin. In v2 it already started with the station. Without a screen, use an SSH tunnel.
    if (args.admin) console.log(`Administración (solo este PC): ${(await controller.adminStart()).url}`);
    return controller;
  }
  const pin = generatePin();
  const remoteTls = require("./remote-tls.cjs");
  const tlsIdentity = remoteTls.ensureStable(configDir, { create: true });
  setup = createSetupServer({ controller: Object.assign(Object.create(controller), { mode: "setup" }), pin, tlsIdentity, log });
  await new Promise((resolve, reject) => { setup.server.once("error", reject); setup.server.listen(args.setupPort, "0.0.0.0", resolve); });
  const port = setup.server.address().port;
  const banner = `PIN de configuración RadiCodex: ${pin}`;
  console.log(banner);
  for (const ip of lanAddresses()) console.log(`Configura la estación en https://${ip}:${port}/ (huella TLS SHA-256: ${remoteTls.fingerprint(tlsIdentity.cert)})`);
  console.log("El PIN solo sirve una vez: se descarta al guardar y arrancar la estación.");
  return controller;
}

module.exports = {
  isValidPort, isValidNetAddress, SERIAL_BAUDS, findHamlibBinary, parseWindowsPnp, parseByIdLinks, parseByIdListing, readSysfsIds, listLinuxPorts,
  annotatePorts, detectPorts, validateConfig, loadStationConfig, writeStationConfig, redactConfig, rigctldArgs, rotctldArgs, rotorAgentConfig, buildPlan,
  createManaged, centralAsAgent, createStation, createController, handleRemoteApi, createSetupServer, pinAuthorizer, generatePin, parseHeadlessArgs,
  runHeadless, WINDOWS_PNP_COMMAND, SETUP_PORT, DEFAULT_AGENT_PORT, CONFIG_FILE
};

// After module.exports: the central and radio agent require this file back while the headless station starts.
if (require.main === module) {
  runHeadless().catch(error => { console.error(error.message); process.exit(1); });
}
