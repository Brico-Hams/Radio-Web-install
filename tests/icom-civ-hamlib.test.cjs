"use strict";
// Real Hamlib rigctld through the broker, against the simulated IC-7610. Skipped when rigctld is not installed.
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { findHamlibBinary } = require("../remote-station.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const radioSettings = require("../radio-settings.cjs");
const { createBroker } = require("../icom-civ-broker.cjs");
const { createIcomSim } = require("./helpers/icom-sim.cjs");

const radio = findRadio("icom-ic-7610");
const binary = findHamlibBinary("rigctld", { model: radio.hamlibModel });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

async function connectRetry(port, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return await new Promise((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1");
        socket.once("connect", () => resolve(socket));
        socket.once("error", reject);
      });
    } catch (error) {
      if (Date.now() > end) throw error;
      await wait(100);
    }
  }
}

// One rigctld command, one reply line.
function command(socket, text, ms = 5000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => { socket.off("data", onData); reject(new Error(`rigctld timeout on ${text}`)); }, ms);
    const onData = chunk => {
      buffer += chunk.toString("latin1");
      if (!buffer.includes("\n")) return;
      clearTimeout(timer);
      socket.off("data", onData);
      resolve(buffer.trim());
    };
    socket.on("data", onData);
    socket.write(`${text}\n`);
  });
}

test("Hamlib rigctld works through the broker and shares it with a settings write", { skip: binary ? false : "rigctld not installed", timeout: 60_000 }, async t => {
  const sim = createIcomSim({ address: 0x98, values: { "0026": "0100" } });
  const broker = createBroker({ transport: sim.transport, address: 0x98 });
  const brokerPort = await broker.listen(0);
  const rigPort = await freePort();
  const child = spawn(binary, ["-m", String(radio.hamlibModel), "-r", `127.0.0.1:${brokerPort}`, "-T", "127.0.0.1", "-t", String(rigPort)], { stdio: "ignore", windowsHide: true });
  t.after(async () => { child.kill(); await broker.close(); });
  const socket = await connectRetry(rigPort);
  t.after(() => socket.destroy());

  const first = await command(socket, "f");
  assert.equal(first, "14074000", `frames: ${sim.log.join(" ")}`);
  assert.equal(await command(socket, "F 7074000"), "RPRT 0");
  assert.equal(sim.freq, 7074000);

  const codec = radioSettings.brokerCivCodec(broker);
  const beep = radioSettings.familySettings("ic7610-civmenu").find(setting => setting.read === "1A050026");
  const write = broker.settingsSection(async () => {
    await codec.write(beep, "0050");
    return codec.read(beep);
  });
  const [freq, readBack] = await Promise.all([command(socket, "f"), write]);
  assert.equal(freq, "7074000");
  assert.equal(readBack, "0050");
  assert.equal(await command(socket, "t"), "0");
});
