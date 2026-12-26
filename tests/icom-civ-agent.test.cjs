"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const radioSettings = require("../radio-settings.cjs");
const { useCivBroker, runRadioAgent } = require("../remote-radio-agent.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { createBroker } = require("../icom-civ-broker.cjs");
const { createIcomSim } = require("./helpers/icom-sim.cjs");
const { startV2 } = require("./helpers/remote-v2.cjs");
const profiles = require("../data/icom-civ-profiles.json");

const usb = (setConf = null) => ({ model: 3081, device: "COM7", baud: 19200, setConf });

test("useBroker decision", () => {
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb(), serialPortAvailable: true }), { address: 0xa2 });
  assert.deepEqual(useCivBroker({ entry: findRadio("yaesu-ftx-1"), rigctld: usb(), serialPortAvailable: true }), { reason: "not-icom" });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb("ptt_type=RTS"), serialPortAvailable: true }), { reason: "ptt-line" });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb("ptt_type=DTR,dtr_state=OFF"), serialPortAvailable: true }), { reason: "ptt-line" });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb(), serialPortAvailable: false }), { reason: "no-serialport" });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-7200"), rigctld: usb(), serialPortAvailable: true }), { reason: "no-map" });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: null, serialPortAvailable: true }), { reason: "not-usb" });
});

test("civaddr in setConf overrides the profile address", () => {
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb("civaddr=0x9a"), serialPortAvailable: true }), { address: 0x9a });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb("civaddr=154"), serialPortAvailable: true }), { address: 154 });
  assert.deepEqual(useCivBroker({ entry: findRadio("icom-ic-9700"), rigctld: usb("civaddr=0xfe"), serialPortAvailable: true }), { reason: "bad-civaddr" });
});

test("every Icom profile address matches Hamlib's default, and every mapped family has a profile", () => {
  const expected = {
    "icom-ic-7100": 0x88, "icom-ic-7300": 0x94, "icom-ic-7300mk2": 0xb6, "icom-ic-7410": 0x80, "icom-ic-7600": 0x7a,
    "icom-ic-7610": 0x98, "icom-ic-7700": 0x74, "icom-ic-7760": 0xb2, "icom-ic-7850-7851": 0x8e, "icom-ic-9100": 0x7c,
    "icom-ic-9700": 0xa2, "icom-ic-705": 0xa4, "icom-ic-905": 0xac, "icom-ic-r8600": 0x96, "icom-ic-7200": 0x76, "icom-ic-7800": 0x6a
  };
  assert.equal(profiles.format, "radicodex-icom-civ-profiles");
  for (const [id, address] of Object.entries(expected)) assert.equal(parseInt(profiles.models[id]?.address, 16), address, id);
  for (const id of Object.keys(expected)) {
    const mapped = radioSettings.familySettings(radioSettings.familyOf(id)).some(setting => setting.civ);
    if (mapped) assert.ok(profiles.models[id], `${id} has a map but no profile`);
  }
});

// Minimal stand-in for serialport's SerialPort (the broker never touches a real COM port in tests).
class FakePort extends EventEmitter {
  constructor(options) { super(); this.options = options; FakePort.last = this; }
  open(cb) { setImmediate(cb); }
  set(lines, cb) { this.lines = lines; setImmediate(cb); }
  write(bytes, cb) { setImmediate(cb); return true; }
  drain(cb) { setImmediate(cb); }
  close(cb) { setImmediate(() => { cb?.(); this.emit("close"); }); }
}

test("rigctld goes through the broker", async t => {
  const spawned = [];
  const sent = [];
  const fakeChild = Object.assign(new EventEmitter(), { pid: 4321, kill() {} });
  const dir = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "civ-agent-"));
  t.after(() => require("node:fs").rmSync(dir, { recursive: true, force: true }));
  const argv = ["--radio-id", "r1", "--config-dir", dir, "--rigctld-port", "4532", "--radio-model", "icom-ic-9700",
    "--rigctld-model", "3081", "--rigctld-device", "COM7", "--rigctld-baud", "19200", "--rigctld-set-conf", "dtr_state=OFF"];
  const running = runRadioAgent({
    argv, ipc: Object.assign(new EventEmitter(), { send: message => sent.push(message) }), exit: () => {},
    spawnProcess: (binary, args) => { spawned.push(args); return fakeChild; }, findBinary: () => "rigctld",
    civ: { SerialPort: FakePort, available: true }
  });
  await running.prepare();
  assert.equal(spawned.length, 1);
  const args = spawned[0];
  const remote = args[args.indexOf("-r") + 1];
  assert.match(remote, /^127\.0\.0\.1:\d+$/);
  assert.ok(!args.includes("-s"), "no serial speed on a network rig");
  assert.ok(args.includes("--set-conf=dtr_state=OFF"));
  assert.equal(FakePort.last.options.path, "COM7");
  assert.deepEqual(FakePort.last.lines, { dtr: false, rts: false });
  assert.ok(sent.some(message => message.type === "rigctld" && message.pid === 4321));
  await running.stopRigctld();
});

test("losing the port ends the radio process so the station can start it again", async t => {
  const fakeChild = Object.assign(new EventEmitter(), { pid: 4322, kill() {} });
  const dir = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "civ-agent-"));
  t.after(() => require("node:fs").rmSync(dir, { recursive: true, force: true }));
  const codes = [];
  const running = runRadioAgent({
    argv: ["--radio-id", "r1", "--config-dir", dir, "--rigctld-port", "4532", "--radio-model", "icom-ic-9700", "--rigctld-model", "3081", "--rigctld-device", "COM7"],
    ipc: Object.assign(new EventEmitter(), { send() {} }), exit: code => codes.push(code), spawnProcess: () => fakeChild, findBinary: () => "rigctld",
    civ: { SerialPort: FakePort, available: true }
  });
  await running.prepare();
  FakePort.last.emit("close");
  assert.deepEqual(codes, [1]);
});

test("agent exposes writable CI-V items only with a broker", async t => {
  const radio = findRadio("icom-ic-9700");
  const sim = createIcomSim({ address: 0xa2 });
  const broker = createBroker({ transport: sim.transport, address: 0xa2 });
  const sample = list => list.filter(entry => entry.civ);
  const without = await startV2({ radioId: radio.id, radio, radioCat: radio.cat, radioScope: radio.scope });
  t.after(() => without.cleanup());
  assert.ok(sample(without.agent.settings.list()).length > 100);
  assert.ok(sample(without.agent.settings.list()).every(entry => !entry.writable), "no broker: read-only");
  const withBroker = await startV2({ radioId: radio.id, radio, radioCat: radio.cat, radioScope: radio.scope, civBroker: () => broker });
  t.after(async () => { await withBroker.cleanup(); await broker.close(); });
  const items = sample(withBroker.agent.settings.list());
  assert.ok(items.some(entry => entry.writable), "broker: the map's writable items are live");
  const locked = radioSettings.familySettings("ic9700-civmenu").filter(entry => entry.civ && !entry.writable).map(entry => entry.id);
  assert.ok(locked.length > 0);
  for (const id of locked) assert.equal(items.find(entry => entry.id === id).writable, false, id);
});

test("installers stage the CI-V maps and profiles the agent loads", () => {
  const stage = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "scripts", "stage-app.sh"), "utf8");
  assert.match(stage, /cp "\$root"\/data\/icom-civ-menus\/\*\.json "\$destination\/data\/icom-civ-menus\/"/);
  assert.match(stage, /cp "\$root\/data\/icom-civ-profiles\.json" "\$destination\/data\/icom-civ-profiles\.json"/);
});
