"use strict";
// Entry for `fork`: one internal agent per radio. The central process drives it over IPC; it opens no port of its own,
// never reads keys or the access store, and starts and stops its own rigctld on the port the supervisor gives it.
// It takes no test options: only tests/helpers/remote-radio-agent-test-entry.cjs may accept an open tx-permit.
const { spawn } = require("node:child_process");
const { createRemoteAgent } = require("./remote-agent.cjs");
const { loadCatalog, findRadio } = require("./remote-catalog.cjs");
const { isValidPort, findHamlibBinary } = require("./remote-station.cjs");

const FLAGS = Object.freeze({
  "--radio-id": "radioId", "--config-dir": "configDir", "--rigctld-port": "rigctldPort", "--radio-model": "radioModel",
  "--rigctld-model": "rigModel", "--rigctld-device": "rigDevice", "--rigctld-baud": "rigBaud"
});

const intIn = (text, min, max) => {
  if (typeof text !== "string" || !/^\d{1,9}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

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
  const port = intIn(args.rigctldPort, 1024, 65535);
  if (port === null) throw new Error("--rigctld-port no válido.");
  let rigctld = null;
  if (args.rigModel !== undefined || args.rigDevice !== undefined || args.rigBaud !== undefined) {
    const model = intIn(args.rigModel, 1, 99999);
    if (model === null) throw new Error("--rigctld-model no válido.");
    if (!isValidPort(args.rigDevice)) throw new Error("--rigctld-device no válido.");
    let baud = null;
    if (args.rigBaud !== undefined) {
      baud = intIn(args.rigBaud, 300, 4000000);
      if (baud === null) throw new Error("--rigctld-baud no válido.");
    }
    rigctld = { model, device: args.rigDevice, baud };
  }
  return { radioId: args.radioId, configDir: args.configDir, rigctldPort: port, radioModel: args.radioModel, rigctld };
}

// Always listens on 127.0.0.1 only.
function rigctldArgs({ model, device, baud }, port) {
  const list = ["-m", String(model), "-r", device];
  if (baud) list.push("-s", String(baud));
  list.push("-T", "127.0.0.1", "-t", String(port));
  return list;
}

function catalogEntry(parsed) {
  try { return findRadio(parsed.radioModel || parsed.radioId, loadCatalog()) ?? null; } catch { return null; }
}

// `extra` is for the test entry only; the production main() never passes it.
function runRadioAgent({ argv, ipc, exit, extra = {}, spawnProcess = spawn, findBinary = name => findHamlibBinary(name) }) {
  const parsed = parseRadioArgs(argv);
  const entry = catalogEntry(parsed);
  let rigctld = null;
  if (parsed.rigctld) {
    const binary = findBinary("rigctld");
    if (!binary) throw new Error("No se ha encontrado rigctld.");
    rigctld = spawnProcess(binary, rigctldArgs(parsed.rigctld, parsed.rigctldPort), { stdio: "ignore", windowsHide: true, shell: false });
    rigctld.on?.("error", () => {});
  }
  const stopRigctld = () => { try { rigctld?.kill(); } catch { /* already gone */ } };
  const agent = createRemoteAgent({
    role: "radio", radioId: parsed.radioId, configDir: parsed.configDir, rigctldPort: parsed.rigctldPort, ipc,
    radio: entry ?? undefined, radioCat: entry?.cat, radioScope: entry?.scope,
    onExit: () => { stopRigctld(); exit(0); },
    ...extra
  });
  return { agent, stopRigctld, start: () => agent.start() };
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

module.exports = { runRadioAgent, parseRadioArgs };
