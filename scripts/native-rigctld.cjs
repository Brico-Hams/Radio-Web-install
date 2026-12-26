"use strict";

const net = require("node:net");
const { findRadio } = require("../remote-catalog.cjs");
const { isValidPort } = require("../remote-station.cjs");
const { createNativeRig, handleRigctldLine } = require("../remote-native-cat.cjs");
require("../radio-core.js");
const { BufferedTransport } = require("../transports.js");

const models = new Set(["xiegu-g106", "quansheng-uv-k5"]);
const commands = new Map([
  ["get_freq", "f"], ["set_freq", "F"], ["get_mode", "m"],
  ["set_mode", "M"], ["get_ptt", "t"]
]);
const modeNames = new Set(["LSB", "USB", "CW", "AM"]);

async function dispatch(rig, profile, line) {
  const [name, ...args] = line.trim().split(/\s+/);
  const command = commands.get(name.replace(/^\\/, "")) ?? name;
  const g106 = profile.id === "xiegu-g106";
  if ((command === "\\get_info" || command === "_") && !args.length) return profile.model + "\n";
  if ((command === "\\dump_caps" || command === "1") && !args.length) {
    return [
      "Model name: " + profile.model, "Can get Frequency: Y", "Can set Frequency: Y",
      "Can get Mode: " + (g106 ? "Y" : "N"), "Can set Mode: " + (g106 ? "Y" : "N"),
      "Can get PTT: Y", "Can set PTT: N", ...(g106 ? ["Mode list: " + [...modeNames].join(" ")] : []), "RPRT 0", ""
    ].join("\n");
  }
  if (["f", "m", "t"].includes(command) && !args.length) return handleRigctldLine(rig, command);
  const frequency = /^\d{1,9}$/.test(args[0] ?? "") ? Number(args[0]) : 0;
  if (command === "F" && args.length === 1 && frequency > 0) {
    if (g106 && (frequency < 550000 || frequency > 30000000)) return "RPRT -1\n";
    if (await rig.getPtt() !== false) return "RPRT -1\n";
    return handleRigctldLine(rig, "F " + frequency);
  }
  if (command === "M" && g106 && args.length === 2 && modeNames.has(args[0]) && /^\d{1,6}$/.test(args[1])) {
    if (await rig.getPtt() !== false) return "RPRT -1\n";
    return handleRigctldLine(rig, "M " + args[0]);
  }
  return "RPRT -11\n";
}

function createBridge({ rig, profile, run = operation => operation() }) {
  let client;
  return net.createServer({ pauseOnConnect: true }, socket => {
    socket.on("error", () => {});
    if (client) { socket.end("RPRT -8\n"); return; }
    client = socket;
    // Keep ownership until an in-flight serial transaction has settled, even if the client drops.
    void (async () => {
      let pending = "";
      try {
        socket.setEncoding("utf8");
        for await (const chunk of socket) {
          pending += chunk;
          if (pending.length > 1024) break;
          let end;
          while ((end = pending.indexOf("\n")) !== -1) {
            const line = pending.slice(0, end);
            pending = pending.slice(end + 1);
            if (line === "q" || line === "\\quit") return;
            let response;
            try { response = await run(() => dispatch(rig, profile, line)); }
            catch { response = "RPRT -5\n"; }
            if (socket.destroyed) return;
            socket.write(response);
          }
        }
      } catch { /* The socket closed while processing a request. */ }
      finally { socket.destroy(); client = null; }
    })();
  });
}

async function start(argv = process.argv.slice(2)) {
  const [id, device, tcpPort = "4542", lineControl] = argv;
  if (!models.has(id) || !isValidPort(device) || !/^\d{4,5}$/.test(tcpPort) ||
      +tcpPort < 1024 || +tcpPort > 65535 ||
      (lineControl !== undefined && (id !== "quansheng-uv-k5" || lineControl !== "--usb-cdc")) || argv.length > 4) {
    throw new Error("Uso: node scripts/native-rigctld.cjs <xiegu-g106|quansheng-uv-k5> <COMn|/dev/ttyUSBn> [4542] [--usb-cdc]");
  }
  let SerialPort;
  try { ({ SerialPort } = require("serialport")); }
  catch { throw new Error("Instala serialport en el entorno de Node antes de arrancar el puente CAT."); }
  const profile = findRadio(id);
  const serial = new SerialPort({ path: device, baudRate: profile.serial.baud, dataBits: 8,
    stopBits: 1, parity: "none", rtscts: false, autoOpen: false, lock: true });
  const call = (method, ...args) => new Promise((resolve, reject) =>
    serial[method](...args, error => error ? reject(error) : resolve()));
  const buffer = new BufferedTransport();
  let deadline = 0;
  const remaining = () => {
    const ms = deadline - Date.now();
    if (ms <= 0) throw new Error("Tiempo CAT agotado.");
    return ms;
  };
  serial.on("data", data => buffer.push(data));
  serial.on("error", error => buffer.fail(error));
  serial.on("close", () => buffer.fail(new Error("Puerto serie cerrado.")));
  const rig = createNativeRig(profile.nativeProtocol, {
    async write(data) { remaining(); await call("write", data); },
    read: (length, timeout) => buffer.readExact(length, Math.min(timeout, remaining()), false)
  }, { radio: id, timeoutMs: 650 });
  const bridge = createBridge({ rig, profile, run: async operation => {
    deadline = Date.now() + 2000;
    buffer.clear();
    return operation();
  } });
  try {
    await call("open");
    await call("set", { dtr: lineControl === "--usb-cdc", rts: false });
    buffer.opened = true;
    await new Promise((resolve, reject) => {
      bridge.once("error", reject);
      bridge.listen(Number(tcpPort), "127.0.0.1", resolve);
    });
  } catch (error) {
    if (serial.isOpen) await call("close").catch(() => {});
    throw error;
  }
  console.log(profile.model + " / " + device + " / rigctld 127.0.0.1:" + tcpPort);
  const shutdown = () => {
    bridge.close();
    if (serial.isOpen) void call("close").finally(() => process.exit());
    else process.exit();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

module.exports = { createBridge, dispatch };
if (require.main === module) start().catch(error => { console.error(error.message); process.exitCode = 1; });
