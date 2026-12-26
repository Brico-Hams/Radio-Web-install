"use strict";
// Entry for `fork`: one internal agent per radio. The central process drives it over IPC; it opens no port of its own,
// never reads keys or the access store, and starts and stops its own rigctld on the port the supervisor gives it.
// It takes no test options: only tests/helpers/remote-radio-agent-test-entry.cjs may accept an open tx-permit.
const { spawn } = require("node:child_process");
const net = require("node:net");
const { createRemoteAgent } = require("./remote-agent.cjs");
const { findStationRadio } = require("./remote-hamlib-inventory.cjs");
const { isValidPort, findHamlibBinary } = require("./remote-station.cjs");
const radioSettings = require("./radio-settings.cjs");
const { openRaw, openTransport } = require("./icom-civ-transport.cjs");
const { createBroker } = require("./icom-civ-broker.cjs");
const trusdxLib = require("./trusdx-broker.cjs");
const ICOM_PROFILES = require("./data/icom-civ-profiles.json");

const FLAGS = Object.freeze({
  "--radio-id": "radioId", "--config-dir": "configDir", "--rigctld-port": "rigctldPort", "--radio-model": "radioModel",
  "--rigctld-model": "rigModel", "--rigctld-device": "rigDevice", "--rigctld-baud": "rigBaud",   "--rigctld-set-conf": "rigSetConf",
    "--rigctld-external": "rigExternal", "--remote-activity": "remoteActivity", "--audio-input": "audioInput", "--audio-output": "audioOutput", "--accessories": "accessories"
});

// Only these serial/PTT keys may reach `--set-conf`; values are plain tokens, so nothing can add a flag or a second argument.
const SET_CONF_KEYS = Object.freeze(new Set([
  "dtr_state", "rts_state", "ptt_type", "serial_handshake", "data_bits", "stop_bits", "serial_parity",
  "timeout", "retry", "write_delay", "post_write_delay", "civaddr"
]));
const SET_CONF_VALUE = /^[A-Za-z0-9_.]{1,32}$/;

// Accepts "k=v,k=v" or { k: v }; returns the canonical "k=v,k=v" string or null when anything is not allowed.
function normalizeSetConf(input) {
  let pairs;
  if (typeof input === "string") pairs = input.split(",").map(item => item.split("="));
  else if (input && typeof input === "object" && !Array.isArray(input)) pairs = Object.entries(input).map(([key, value]) => [key, typeof value === "number" ? String(value) : value]);
  else return null;
  if (pairs.length === 0 || pairs.length > SET_CONF_KEYS.size) return null;
  const seen = new Set();
  for (const pair of pairs) {
    if (pair.length !== 2 || !SET_CONF_KEYS.has(pair[0]) || seen.has(pair[0]) || typeof pair[1] !== "string" || !SET_CONF_VALUE.test(pair[1])) return null;
    seen.add(pair[0]);
  }
  return pairs.map(([key, value]) => `${key}=${value}`).join(",");
}

const intIn = (text, min, max) => {
  if (typeof text !== "string" || !/^\d{1,9}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

const HOSTNAME = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

// Only this machine or the local network: "localhost", 127.0.0.0/8, RFC1918, link-local 169.254/16 and the RadioFoundry radio net 12.0.0.0/8 IPv4 literals.
function isLocalExternalHost(host) {
  if (host.toLowerCase() === "localhost") return true;
  const quad = IPV4.exec(host);
  if (!quad || !net.isIPv4(host) || quad.slice(1).some(octet => /^0\d/.test(octet))) return false;
  const [a, b] = quad.slice(1).map(Number);
  return a === 127 || a === 10 || a === 12 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

const EXTERNAL_HOST_ERROR = "--rigctld-external solo admite localhost o una dirección IPv4 de esta máquina o de la red local (127.x, 10.x, 172.16-31.x, 192.168.x, 169.254.x, 12.x (radios RadioFoundry por red USB)).";

// "host:port" of an external rigctld (e.g. wfview's). IPv4 literal or "localhost" on this machine or the local network; no IPv6. Returns null when invalid.
function parseExternalEndpoint(text) {
  const endpoint = parseEndpointSyntax(text);
  return endpoint !== null && isLocalExternalHost(endpoint.host) ? endpoint : null;
}

// Spanish reason why `text` is not a valid external endpoint, or null when it is valid.
function externalEndpointError(text) {
  const endpoint = parseEndpointSyntax(text);
  if (endpoint === null) return "--rigctld-external no válido (equipo:puerto; IPv6 no admitido).";
  return isLocalExternalHost(endpoint.host) ? null : EXTERNAL_HOST_ERROR;
}

function parseEndpointSyntax(text) {
  if (typeof text !== "string" || text.length > 260) return null;
  const index = text.lastIndexOf(":");
  if (index < 1) return null;
  const host = text.slice(0, index);
  const port = intIn(text.slice(index + 1), 1, 65535);
  if (port === null || host.length > 253 || host.includes(":")) return null;
  const quad = IPV4.exec(host);
  if (quad) return net.isIPv4(host) && quad.slice(1).every(octet => Number(octet) <= 255 && !/^0\d/.test(octet)) ? { host, port } : null;
  // A dotted run of digits that is not a valid IPv4 literal is never taken for a hostname.
  if (/^[\d.]+$/.test(host) || !HOSTNAME.test(host)) return null;
  return { host, port };
}

// The command line is never taken from argv: only these validated fields are accepted, and any other argument is refused.
function parseRadioArgs(argv) {
  const args = {};
  if (!Array.isArray(argv) || argv.length % 2 !== 0) throw new Error("Argumentos no válidos.");
  for (let index = 0; index < argv.length; index += 2) {
    const key = Object.hasOwn(FLAGS, argv[index]) ? FLAGS[argv[index]] : null;
    // The production entry ignores test options entirely; the value is never read.
    if (argv[index] === "--test-options") continue;
    if (!key || typeof argv[index + 1] !== "string" || key in args) throw new Error(`Argumento no admitido: ${String(argv[index]).slice(0, 40)}`);
    args[key] = argv[index + 1];
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(args.radioId ?? "")) throw new Error("--radio-id no válido.");
  if (typeof args.configDir !== "string" || !args.configDir) throw new Error("--config-dir es obligatorio.");
  if (args.remoteActivity !== undefined && args.remoteActivity !== "1") throw new Error("--remote-activity no válido.");
  // Set by the supervisor when the previous child of this radio ended with remote TX activity (agent TX, an unconfirmed stop or a lease):
  // only then may the new child send the PTT stop at startup. Otherwise the PTT may be in-person TX and is left alone.
  const remoteActivity = args.remoteActivity === "1";
  if (args.audioInput !== undefined && (args.audioInput.length < 1 || args.audioInput.length > 128 || /[\u0000-\u001f\u007f"'`]/.test(args.audioInput))) throw new Error("--audio-input no válido.");
  const audioInput = args.audioInput;
  if (args.audioOutput !== undefined && (args.audioOutput.length < 1 || args.audioOutput.length > 128 || /[\u0000-\u001f\u007f"'`]/.test(args.audioOutput))) throw new Error("--audio-output no válido.");
  const audioOutput = args.audioOutput;
  // The central passes the radio's accessories as JSON; the agent normalizes them again, so a bad field is only dropped.
  let accessories;
  if (args.accessories !== undefined) {
    try { accessories = args.accessories.length <= 2048 ? JSON.parse(args.accessories) : null; } catch { accessories = null; }
    if (!accessories || typeof accessories !== "object" || Array.isArray(accessories)) throw new Error("--accessories no válido.");
  }
  if (args.rigExternal !== undefined) {
    if (["rigctldPort", "rigModel", "rigDevice", "rigBaud", "rigSetConf"].some(key => args[key] !== undefined)) throw new Error("--rigctld-external no se combina con las opciones de rigctld propio.");
    const endpoint = parseExternalEndpoint(args.rigExternal);
    if (endpoint === null) throw new Error(externalEndpointError(args.rigExternal));
    return { radioId: args.radioId, configDir: args.configDir, rigctldHost: endpoint.host, rigctldPort: endpoint.port, radioModel: args.radioModel, rigctld: null, remoteActivity, audioInput, audioOutput, accessories };
  }
  const port = intIn(args.rigctldPort, 1024, 65535);
  if (port === null) throw new Error("--rigctld-port no válido.");
  let rigctld = null;
  if (args.rigSetConf !== undefined && args.rigModel === undefined) throw new Error("--rigctld-set-conf necesita --rigctld-model.");
  if (args.rigModel !== undefined || args.rigDevice !== undefined || args.rigBaud !== undefined) {
    const model = intIn(args.rigModel, 1, 99999);
    if (model === null) throw new Error("--rigctld-model no válido.");
    if (!isValidPort(args.rigDevice)) throw new Error("--rigctld-device no válido.");
    let baud = null;
    if (args.rigBaud !== undefined) {
      baud = intIn(args.rigBaud, 300, 4000000);
      if (baud === null) throw new Error("--rigctld-baud no válido.");
    }
    let setConf = null;
    if (args.rigSetConf !== undefined) {
      setConf = normalizeSetConf(args.rigSetConf);
      if (setConf === null || setConf !== args.rigSetConf) throw new Error("--rigctld-set-conf no válido.");
    }
    rigctld = { model, device: args.rigDevice, baud, setConf };
  }
  return { radioId: args.radioId, configDir: args.configDir, rigctldHost: "127.0.0.1", rigctldPort: port, radioModel: args.radioModel, rigctld, remoteActivity, audioInput, audioOutput, accessories };
}

// Always listens on 127.0.0.1 only.
function rigctldArgs({ model, device, baud, setConf }, port) {
  const list = ["-m", String(model), "-r", device];
  if (baud) list.push("-s", String(baud));
  if (setConf) list.push(`--set-conf=${setConf}`);
  list.push("-T", "127.0.0.1", "-t", String(port));
  return list;
}

const confOf = setConf => Object.fromEntries(String(setConf || "").split(",").filter(Boolean).map(pair => pair.split("=")));
// Loaded, not only found: its native part does not exist for every system (FreeBSD).
const serialPortResolvable = () => { try { require("serialport"); return true; } catch { return false; } };

// Whether the CI-V broker owns the COM port (docs/superpowers/specs/2026-12-20-icom-civ-broker-design.md):
// Icom over USB with a CI-V menu map, PTT through CAT and serialport installed. Returns { address } or { reason }.
function useCivBroker({ entry, rigctld, serialPortAvailable }) {
  if (!entry || !/^icom-/.test(entry.id)) return { reason: "not-icom" };
  if (!rigctld) return { reason: "not-usb" };
  if (!radioSettings.familySettings(radioSettings.familyOf(entry.id)).some(setting => setting.civ)) return { reason: "no-map" };
  const conf = confOf(rigctld.setConf);
  // A PTT on the RTS/DTR line bypasses CI-V: the broker could not hold it during a menu write.
  if (/^(RTS|DTR)$/i.test(conf.ptt_type || "")) return { reason: "ptt-line" };
  if (!serialPortAvailable) return { reason: "no-serialport" };
  let address = parseInt(ICOM_PROFILES.models[entry.id]?.address, 16);
  if (conf.civaddr !== undefined) {
    address = /^0x[0-9a-f]{1,2}$/i.test(conf.civaddr) ? parseInt(conf.civaddr, 16) : /^\d{1,3}$/.test(conf.civaddr) ? Number(conf.civaddr) : NaN;
    if (!(address >= 1 && address <= 0xdf)) return { reason: "bad-civaddr" };
  }
  if (!(address >= 1 && address <= 0xdf)) return { reason: "no-profile" };
  return { address };
}

function catalogEntry(parsed) {
  try { return findStationRadio(parsed.radioModel || parsed.radioId) ?? null; } catch { return null; }
}

const LOG_MAX_PER_SECOND = 5;
const LOG_REPEAT_MS = 60_000;
// Release reasons are rare and must always reach the station log.
const RELEASE_REASON = /^(PTT off|tx-audio-timeout|rigctld no responde|close:)/;

// Wraps `send(text)`: an identical line is sent once and then counted; a change (or 60 s) sends "(repetido N veces) <line>".
// At most 5 lines per second go out; the dropped count rides on the next sent line. Never throws, never waits.
function createLogLimiter(send, now = Date.now) {
  let last = null, lastAt = 0, repeats = 0, dropped = 0, windowStart = 0, windowCount = 0;
  const emit = (text, counted) => {
    const at = now();
    if (counted) {
      if (at - windowStart >= 1000) { windowStart = at; windowCount = 0; }
      if (windowCount >= LOG_MAX_PER_SECOND) { dropped += 1; return false; }
      windowCount += 1;
    }
    const prefix = dropped > 0 ? `(${dropped} líneas omitidas) ` : "";
    try { send(`${prefix}${text}`.slice(0, 300)); } catch { /* channel closed */ }
    dropped = 0;
    return true;
  };
  const flushRepeats = () => {
    if (repeats > 0 && last !== null) emit(`(repetido ${repeats} veces) ${last}`, true);
    repeats = 0;
  };
  return line => {
    try {
      const text = typeof line === "string" ? line : line instanceof Error ? line.message : "";
      if (!text) return;
      if (RELEASE_REASON.test(text)) { flushRepeats(); emit(text, false); last = null; return; }
      const at = now();
      if (text === last) {
        repeats += 1;
        if (at - lastAt >= LOG_REPEAT_MS && emit(`(repetido ${repeats} veces) ${text}`, true)) { repeats = 0; lastAt = at; }
        return;
      }
      flushRepeats();
      if (emit(text, true)) { last = text; lastAt = at; repeats = 0; } else last = null;
    } catch { /* never throw from logging */ }
  };
}

// `extra` is for the test entry only; the production main() never passes it.
function runRadioAgent({ argv, ipc, exit, extra = {}, spawnProcess = spawn, findBinary = (name, model) => findHamlibBinary(name, { model }), civ = {} }) {
  const parsed = parseRadioArgs(argv);
  const entry = catalogEntry(parsed);
  // Release reasons and errors reach the station log through the central; only text travels, never objects.
  const log = createLogLimiter(text => { if (ipc.connected !== false) ipc.send({ type: "log", line: text }, () => {}); });
  let rigctld = null;
  let binary = null;
  let broker = null;
  const spawnRigctld = args => {
    rigctld = spawnProcess(binary, args, { stdio: "ignore", windowsHide: true, shell: false });
    rigctld.on?.("error", () => {});
    // The supervisor records this PID so a killed agent cannot leave its rigctld holding the serial port.
    if (Number.isSafeInteger(rigctld.pid) && rigctld.pid > 1) { try { ipc.send({ type: "rigctld", pid: rigctld.pid }); } catch { /* channel closed */ } }
  };
  const serialPortAvailable = parsed.rigctld ? civ.available ?? serialPortResolvable() : false;
  const decision = parsed.rigctld ? useCivBroker({ entry, rigctld: parsed.rigctld, serialPortAvailable }) : null;
  // A (tr)uSDX whose sound comes through its USB cable: the broker keeps the port and Hamlib goes behind it.
  const cable = trusdxLib.useTrusdxBroker({ entry, rigctld: parsed.rigctld, audioInput: parsed.audioInput, audioOutput: parsed.audioOutput, serialPortAvailable });
  const trusdx = cable.use ? trusdxLib.createTrusdxBroker({
    log, mayBeKeyed: parsed.remoteActivity, open: () => openRaw({ path: parsed.rigctld.device, baud: trusdxLib.BAUD, SerialPort: civ.SerialPort }), ...civ.trusdx
  }) : null;
  const audioDevice = name => (name === trusdxLib.DEVICE && !trusdx ? "" : name || "");
  if (!trusdx && [parsed.audioInput, parsed.audioOutput].includes(trusdxLib.DEVICE)) log(`(tr)uSDX sin audio por USB: ${cable.reason}`);
  if (parsed.rigctld) {
    binary = findBinary("rigctld", parsed.rigctld.model);
    if (!binary) throw new Error("No se ha encontrado rigctld.");
    // With the broker, rigctld starts in prepare(), once the broker listens.
    if (!decision.address && !trusdx) spawnRigctld(rigctldArgs(parsed.rigctld, parsed.rigctldPort));
  }
  if (decision?.reason && decision.reason !== "not-icom") log(`CI-V menus read-only: ${decision.reason}`);
  let prepared = null;
  const prepare = () => (prepared ||= (async () => {
    if (trusdx) {
      const port = await trusdx.listen();
      // DTR/RTS settings belong to the port the broker holds, not to Hamlib's TCP connection.
      spawnRigctld(rigctldArgs({ model: parsed.rigctld.model, device: `127.0.0.1:${port}` }, parsed.rigctldPort));
      log(`${parsed.rigctld.device}: CAT y audio de la (tr)uSDX por el mismo cable`);
      return;
    }
    if (!decision?.address) return;
    const conf = confOf(parsed.rigctld.setConf);
    try {
      const transport = await openTransport({
        path: parsed.rigctld.device, baud: parsed.rigctld.baud || entry.serial?.baud || 19200,
        dtr: /^ON$/i.test(conf.dtr_state || ""), rts: /^ON$/i.test(conf.rts_state || ""), SerialPort: civ.SerialPort
      });
      broker = createBroker({ transport, address: decision.address, log });
      // The broker does not outlive its port: the station starts this process again, and it finds the radio when it is back.
      transport.onClose(() => {
        if (stopping) return;
        log(`Se ha perdido el puerto ${parsed.rigctld.device}: el agente de la radio se reinicia`);
        stopRigctld();
        exit(1);
      });
      const port = await broker.listen(0);
      spawnRigctld(rigctldArgs({ ...parsed.rigctld, device: `127.0.0.1:${port}`, baud: null }, parsed.rigctldPort));
      log(`CI-V broker owns ${parsed.rigctld.device}; Hamlib goes through it`);
    } catch (error) {
      if (stopping) return;
      stopping = true;
      await broker?.close().catch(() => {});
      stopping = false;
      broker = null;
      log(`CI-V broker not started (${String(error.message).slice(0, 120)}): Hamlib opens the port, menus read-only`);
      spawnRigctld(rigctldArgs(parsed.rigctld, parsed.rigctldPort));
    }
  })());
  let stopping = false;
  const stopRigctld = () => {
    stopping = true;
    try { rigctld?.kill(); } catch { /* already gone */ }
    return (broker || trusdx)?.close().catch(() => {}) ?? Promise.resolve();
  };
  const agent = createRemoteAgent({
    role: "radio", radioId: parsed.radioId, configDir: parsed.configDir, rigctldHost: parsed.rigctldHost, rigctldPort: parsed.rigctldPort, ipc,
    radio: entry ?? undefined, radioCat: entry?.cat, radioScope: entry?.scope, remoteActivity: parsed.remoteActivity, accessories: parsed.accessories,
    onExit: () => {
      const stopped = stopRigctld();
      if (!trusdx) { exit(0); return; }
      // Its last order to receive must leave before the process ends; a port that hangs does not hold the exit.
      void Promise.race([stopped, new Promise(resolve => { setTimeout(resolve, 1900); })]).then(() => exit(0));
    },
    log,
    civBroker: () => broker,
    ...extra,
    // The test entry may add hooks (a fake sink); the devices always come from the central's arguments.
    audio: { ...extra.audio, input: audioDevice(parsed.audioInput), output: audioDevice(parsed.audioOutput), cable: trusdx }
  });
  return { agent, stopRigctld, prepare, start: () => prepare().then(() => agent.start()) };
}

function main() {
  if (typeof process.send !== "function") { process.exit(1); return; }
  let running;
  try {
    running = runRadioAgent({ argv: process.argv.slice(2), ipc: process, exit: code => process.exit(code) });
  } catch {
    process.exit(1);
    return;
  }
  process.on("exit", running.stopRigctld);
  running.start().catch(() => { running.stopRigctld(); process.exit(1); });
}

if (require.main === module) main();

module.exports = { runRadioAgent, useCivBroker, createLogLimiter, parseRadioArgs, normalizeSetConf, parseExternalEndpoint, externalEndpointError };
