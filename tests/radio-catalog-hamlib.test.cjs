"use strict";
// Every catalogue radio with a Hamlib model: the launch arguments the station really uses, the installed rigctld and our client,
// against a simulated radio (helpers/cat-sims.cjs). Reads and changes frequency and mode, reads PTT, never keys.
// It proves that profile, backend and client fit together, not that a physical radio works. Skipped without rigctld.
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { loadCatalog } = require("../remote-catalog.cjs");
const { validateConfig, buildPlan, findHamlibBinary } = require("../remote-station.cjs");
const { RigctldClient } = require("../rigctld-client.cjs");
const { startSim } = require("./helpers/cat-sims.cjs");
const ICOM_PROFILES = require("../data/icom-civ-profiles.json");

const catalog = loadCatalog();
const radios = catalog.radios.filter(radio => radio.hamlibModel !== null);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Yaesu newcat: model id and frequency digits. Kenwood: ID reply. Elecraft: option flags that tell the models apart.
const YAESU = {
  "yaesu-ft-450": ["0241", 8], "yaesu-ft-450d": ["0244", 8], "yaesu-ft-950": ["0310", 8], "yaesu-ft-2000": ["0251", 8],
  "yaesu-ftdx9000": ["0101", 8], "yaesu-ftdx5000": ["0362", 8], "yaesu-ftdx1200": ["0583", 8], "yaesu-ftdx3000": ["0460", 8],
  "yaesu-ft-891": ["0650", 9], "yaesu-ft-991": ["0570", 9], "yaesu-ft-991a": ["0670", 9], "yaesu-ftdx101d": ["0681", 9],
  "yaesu-ftdx101mp": ["0682", 9], "yaesu-ftdx10": ["0761", 9], "yaesu-ft-710": ["0800", 9], "yaesu-ftx-1": ["0840", 9]
};
const FIVE_BYTE = ["yaesu-ft-817", "yaesu-ft-818", "yaesu-ft-857", "yaesu-ft-897", "yaesu-ft-897d"];
const elecraft = flags => ({ id: "017", extra: { OM: flags, K22: "K22", K40: null, KS: "KS020", RVM: "RVM04.67", RVD: "RVD02.81", RVA: "RVA01.00", RVR: "RVR01.00", RVF: "RVF01.00" } });
const TEXT = {
  "kenwood-ts-590s": { id: "021" }, "kenwood-ts-590sg": { id: "023" }, "kenwood-ts-890s": { id: "024" }, "kenwood-ts-990s": { id: "022" },
  "elecraft-k3s": elecraft("OM A--------R--"), "elecraft-k4": elecraft("OM A-----------"),
  "elecraft-kx2": elecraft("OM A---------01"), "elecraft-kx3": elecraft("OM A---------02"),
  "qrplabs-qmx": { id: "020", extra: { VN: "VN1_00_026" } }, "qrplabs-qcx-qdx": { id: "020", extra: { VN: "VN1_10" } },
  "dl2man-trusdx": { id: "020" }, "hl2-hermes-lite-2": { id: "019" }
};
const HANDHELD = { "kenwood-th-d7a": "TH-D7", "kenwood-th-d74": "TH-D74", "kenwood-th-d75": "TH-D75" };

function simFor({ id, maker }) {
  if (maker === "Icom" || maker === "Xiegu") return ["civ", {}];
  if (maker === "FlexRadio") {
    // Hamlib refuses 127.0.0.1 for SmartSDR and always dials port 4992: one loopback address per radio.
    return ["flex", { host: `127.0.0.${10 + radios.findIndex(radio => radio.id === id)}`, port: 4992 }];
  }
  if (YAESU[id]) return ["text", { id: YAESU[id][0], digits: YAESU[id][1], yaesu: true }];
  if (FIVE_BYTE.includes(id)) return ["fiveByte", {}];
  if (HANDHELD[id]) return ["handheld", { id: HANDHELD[id], freq: 145500000 }];
  return TEXT[id] ? ["text", TEXT[id]] : null;
}

// Below the ephemeral range and never repeated: a port freed by listen(0) can be taken by a parallel radio before rigctld opens it.
let nextPort = 20000 + Math.floor(Math.random() * 10000);
const freePort = () => new Promise(resolve => {
  const port = nextPort++;
  const server = net.createServer();
  server.once("error", () => resolve(freePort()));
  server.listen(port, "127.0.0.1", () => server.close(() => resolve(port)));
});

function skipReason(radio) {
  const binary = findHamlibBinary("rigctld", { model: radio.hamlibModel });
  if (!binary) return "rigctld not installed";
  if (radio.maker === "FlexRadio" && process.platform === "darwin") return "macOS only answers on 127.0.0.1";
  if (radio.id === "kenwood-th-d75" && !/wsjtx/i.test(binary)) return "this Hamlib predates the TH-D75 backend (set RADICODEX_WSJTX_BIN)";
  return false;
}

test("every catalogue radio with a Hamlib model has a simulator", () => {
  assert.deepEqual(radios.filter(radio => !simFor(radio)).map(radio => radio.id), []);
});

test("each radio answers through the installed Hamlib", { concurrency: 6 }, async t => {
  await Promise.all(radios.map(radio => t.test(radio.id, { skip: skipReason(radio), timeout: 60_000 }, async t => {
    const [kind, options] = simFor(radio);
    const sim = await startSim(kind, options);
    t.after(() => sim.close());
    const target = `${options.host || "127.0.0.1"}:${sim.port}`;
    const config = radio.links.includes("usb") ? { radio: radio.id, link: "usb", port: "COM99" } : { radio: radio.id, link: "lan", netAddress: target };
    const { command, args } = buildPlan(validateConfig(config, catalog)).rig;
    const port = await freePort();
    const launch = args.map(arg => arg === "COM99" ? target : arg);
    launch[launch.indexOf("-t") + 1] = String(port);
    const child = spawn(command, launch, { stdio: "ignore", windowsHide: true });
    t.after(() => child.kill());
    const client = new RigctldClient({ port, reconnectMs: 200, timeoutMs: 15_000 });
    client.on("error", () => {});
    t.after(() => client.stop());
    client.start();
    for (const end = Date.now() + 15_000; !client.connected; await wait(50)) assert.ok(Date.now() < end, `rigctld ${launch.join(" ")}`);

    const vhf = kind === "handheld";
    assert.equal(Number(await client.getFreq()), vhf ? 145500000 : 14074000);
    const tuned = vhf ? 144800000 : 7074000;
    await client.setFreq(tuned);
    // SmartSDR does not wait for the radio: give the simulator a moment to receive the command.
    for (const end = Date.now() + 5000; sim.state.freq !== tuned && Date.now() < end;) await wait(20);
    assert.equal(sim.state.freq, tuned);
    assert.equal(Number(await client.getFreq()), tuned);
    for (const mode of vhf ? ["AM", "FM"] : ["CW", "USB"]) {
      // Hamlib 4.7.2 reads the TH-D7 echo one byte short: the radio changes mode but rigctld reports a protocol error.
      if (radio.id === "kenwood-th-d7a") await client.setMode(mode).catch(error => assert.match(error.message, /-8/));
      else await client.setMode(mode);
      assert.equal((await client.getMode()).mode, mode);
    }
    if (radio.id !== "icom-ic-r8600") assert.equal(await client.getPtt(), false);
    assert.equal(sim.state.keyed, false, "nothing may key the radio");
    const address = ICOM_PROFILES.models[radio.id]?.address || radio.civAddress;
    if (kind === "civ" && address) assert.equal(sim.state.address, Number.parseInt(address, 16), "CI-V address");
  })));
});
