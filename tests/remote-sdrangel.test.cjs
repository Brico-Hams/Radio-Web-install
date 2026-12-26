"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { createService, adminScript, PACKAGE, CONFIG_FILE } = require("../remote-sdrangel.cjs");
const { tempDir } = require("./helpers/remote-v2.cjs");

const bytes = Buffer.from("fake installer");
const pack = { ...PACKAGE, size: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
const DONGLE = "USB\\VID_0BDA&PID_2838&MI_00\\6&38A180A5&0&0000";
const settle = async (service, times = 4) => { for (let i = 0; i < times; i += 1) await service.tick(); };
const decode = args => Buffer.from(args.at(-1), "base64").toString("utf16le");

// SDRangel's local API as v8.4.0 answers it, with one receiver and a test source.
function fakeAngel(sets = []) {
  const fake = { up: false, sets, calls: [], devices: [{ hwType: "TestSource", serial: "0", deviceSetIndex: -1 }, { hwType: "RTLSDR", serial: "00000001", deviceSetIndex: -1 }] };
  fake.api = async (port, method, route, body) => {
    if (!fake.up) throw new Error("fetch failed");
    fake.calls.push([method, route, body]);
    if (fake.slow > 0 && route === "/devicesets") fake.slow -= 1;
    if (route === "/audio") return { outputDevices: [{ index: 0, name: "Speakers (Realtek(R) Audio)", isSystemDefault: 1 }] };
    if (route === "/audio/output/parameters") return {};
    const set = fake.sets[Number(route.match(/^\/deviceset\/(\d+)/)?.[1])];
    const rest = route.replace(/^\/deviceset\/\d+/, "");
    if (route === "/devicesets") return { devicesetcount: fake.sets.length, deviceSets: fake.sets.map(item => ({ samplingDevice: { ...item.device, ...(fake.slow > 0 ? { bandwidth: 0 } : {}), state: item.run ?? "idle" }, channels: item.channels ?? [] })) };
    if (route === "/devices?direction=0") return { devices: fake.devices };
    if (route === "/deviceset?direction=0") { fake.sets.push({ device: { hwType: "TestSource", direction: 0, centerFrequency: 435e6, bandwidth: 768e3 }, server: {} }); return {}; }
    if (rest === "/device") { Object.assign(set.device, body, { centerFrequency: 435e6, bandwidth: 2e6 }); return {}; }
    if (rest === "/device/report") return { rtlSdrReport: { gains: [{ gainCB: 0 }, { gainCB: 280 }, { gainCB: 300 }, { gainCB: 496 }] } };
    if (rest === "/device/settings") {
      const { centerFrequency, ...others } = body.rtlSdrSettings;
      if (centerFrequency) set.device.centerFrequency = centerFrequency; else set.rtl = others;
      return {};
    }
    if (rest === "/channel") { (set.channels ??= []).push({ index: set.channels.length, uid: set.channels.length + 1, id: body.channelType, title: "", deltaFrequency: 0 }); return {}; }
    if (method === "DELETE" && /^\/channel\/\d+$/.test(rest)) { set.channels.splice(Number(rest.split("/")[2]), 1); set.channels.forEach((item, at) => { item.index = at; }); return {}; }
    if (/^\/channel\/\d+\/settings$/.test(rest)) { const channel = set.channels[Number(rest.split("/")[2])], settings = body[`${body.channelType}Settings`]; Object.assign(channel, { title: settings.title, deltaFrequency: settings.inputFrequencyOffset }); return {}; }
    if (rest === "/device/run") {
      assert.ok(!(fake.slow > 0), "SDRangel would crash: its receiver is not open yet");
      if (method === "DELETE") set.run = "idle";
      if (method === "POST") set.run = fake.broken ? "error" : "running"; return { state: set.run ?? "idle" }; }
    if (rest === "/spectrum/settings") { set.server = { ...set.server, listeningAddress: body.wsSpectrumAddress, listeningPort: body.wsSpectrumPort }; return {}; }
    if (rest === "/spectrum/server") { if (method !== "GET") set.server.run = method === "POST"; return { ...set.server }; }
    throw new Error(`unexpected ${method} ${route}`);
  };
  return fake;
}

function setup(t, more = {}) {
  const dir = tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ProgramFiles: path.join(dir, "Program Files"), SystemRoot: "C:\\Windows" };
  const exe = path.join(env.ProgramFiles, "SDRangel", "sdrangel.exe");
  const world = { driver: more.driver ?? false, pids: more.pids ?? [], elevated: [], killed: 0, starts: [], frequency: 14_250_000, changes: [] };
  const angel = fakeAngel(more.sets);
  const run = async (file, args) => {
    if (file === "taskkill") { world.killed += 1; world.pids = world.pids.filter(pid => pid !== args[1]); angel.up = false; return ""; }
    const script = decode(args);
    if (script.includes("Win32_Process")) return world.pids.join("\r\n");
    if (script.includes("BusReportedDeviceDesc")) return `USB\\VID_0BDA&PID_2838\\00000001|${more.product ?? "Blog V4L"}\r\n`;
    if (script.includes("Win32_PnPEntity")) return `USB\\ROOT_HUB30\\1|USBHUB3\r\n${DONGLE}|${world.driver ? "WINUSB" : more.service ?? ""}\r\n${DONGLE.replace("MI_00", "MI_01")}|\r\n`;
    assert.match(script, /-Verb RunAs/);
    if (more.denied) return "code=denied";
    if (more.hang) return new Promise(() => {});
    const inner = Buffer.from(script.match(/-EncodedCommand ([A-Za-z0-9+/=]+)'/)[1], "base64").toString("utf16le");
    world.elevated.push(inner);
    if (inner.includes("/S")) { fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ""); }
    if (inner.includes("SdrDriver") && !more.driverFails) world.driver = true;
    return `code=${world.code ?? (more.driverFails ? 100 : 0)}`;
  };
  const options = {
    configDir: dir, env, platform: "win32", pack, run, isFree: async port => port !== 8091, api: angel.api, tickMs: 1e6, untilMs: 1, pauseMs: 1, closeWaitMs: 20,
    fetchImpl: async () => new Response(more.body ?? bytes), frequencyOf: () => world.frequency, onChange: config => world.changes.push(config),
    startProcess: config => { world.starts.push(config); world.pids = [...world.pids, String(40 + world.starts.length)]; angel.up = true; return 40 + world.starts.length; }
  };
  return { dir, exe, world, angel, options, service: createService(options) };
}

test("one request installs SDRangel and the driver with a single permission, and opens the receiver on this machine only", async t => {
  const env = setup(t);
  assert.deepEqual((await env.service.state()).devices, [{ name: "RTL-SDR", ready: false, other: false }]);
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  const state = await env.service.state();
  assert.deepEqual([state.failure, state.phase, state.installed, state.service, state.radio], [null, null, true, "on", "ftx-1"]);
  assert.deepEqual(state.devices, [{ name: "RTL-SDR", ready: true, other: false }]);
  assert.equal(env.world.elevated.length, 1);
  assert.ok(env.world.elevated[0].includes(pack.sha256) && env.world.elevated[0].includes(DONGLE) && !env.world.elevated[0].includes("MI_01"));
  assert.equal(fs.existsSync(path.join(env.dir, "sdrangel-setup.exe")), false);
  const saved = JSON.parse(fs.readFileSync(path.join(env.dir, CONFIG_FILE), "utf8"));
  assert.deepEqual(saved, { executable: env.exe, port: 8092, spectrumPort: 8093, radio: "ftx-1", follow: true });
  assert.deepEqual(env.angel.sets[0].server, { run: true, listeningAddress: "127.0.0.1", listeningPort: 8093 });
  assert.equal(env.angel.sets[0].device.serial, "00000001");
  assert.deepEqual([env.angel.sets[0].rtl.gain, env.angel.sets[0].rtl.devSampleRate, env.angel.sets[0].rtl.log2Decim, env.angel.sets[0].rtl.biasTee], [300, 2_400_000, 0, 0]);
  assert.ok(Math.abs(env.angel.sets[0].device.centerFrequency - 14_250_000) === 250_000);
  assert.ok(env.angel.calls.every(([, route]) => !route.includes("direction=1")));
  await env.service.close();
  assert.equal(env.world.killed, 1);
  const next = createService(env.options);
  await next.mount();
  assert.equal(env.world.starts.length, 2);
  await next.disable();
  assert.equal((await next.state()).service, "off");
  assert.deepEqual([env.world.changes.at(-1), createService(env.options).config()], [null, null]);
});

test("the receiver moves only when the radio leaves the middle of the span, and never when following is off", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  const centre = () => env.angel.sets[0].device.centerFrequency;
  const before = centre();
  env.world.frequency = before + 500_000;
  await env.service.tick();
  assert.equal(centre(), before);
  env.world.frequency = 7_100_000;
  await env.service.tick();
  assert.equal(centre(), 7_350_000);
  await env.service.enable("ftx-1", false);
  env.world.frequency = 21_000_000;
  await settle(env.service);
  assert.equal(centre(), 7_350_000);
  await env.service.close();
});

test("a receiver the owner already had open is used as it is", async t => {
  const env = setup(t, { driver: true, sets: [{ device: { hwType: "RTLSDR", serial: "7", direction: 0, centerFrequency: 14_200_000, bandwidth: 2e6 }, run: "running", server: {} }] });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  assert.equal(env.angel.sets.length, 1);
  assert.equal(env.angel.sets[0].rtl, undefined);
  assert.equal((await env.service.state()).receiver.frequencyHz, 14_200_000);
  await env.service.close();
});

test("a file that is not the pinned one never reaches the installer", async t => {
  const env = setup(t, { body: Buffer.from("other content!") });
  await env.service.enable("ftx-1", true);
  assert.equal((await env.service.state()).failure, "SDRANGEL_DIGEST");
  assert.deepEqual([env.world.elevated.length, env.world.starts.length, fs.existsSync(path.join(env.dir, "sdrangel-setup.exe"))], [0, 0, false]);
});

test("a refused permission installs nothing and says so", async t => {
  const env = setup(t, { denied: true });
  await env.service.enable("ftx-1", true);
  const state = await env.service.state();
  assert.deepEqual([state.failure, state.service, env.world.starts.length], ["SDRANGEL_PERMISSION", "off", 0]);
});

test("a driver that fails does not stop the program from being installed, and can be tried again alone", async t => {
  const env = setup(t, { driverFails: true });
  env.angel.devices.pop();
  await env.service.enable("ftx-1", true);
  assert.equal(env.world.starts.length, 1);
  assert.equal((await env.service.state()).failure, "SDRANGEL_DRIVER");
  await env.service.installDriver();
  assert.equal((await env.service.state()).failure, "SDRANGEL_DRIVER");
  assert.ok(!env.world.elevated[1].includes("'/S'"));
  await env.service.close();
});

test("a receiver that is missing or busy is reported, without filling SDRangel with empty places", async t => {
  const env = setup(t, { driver: true });
  env.angel.broken = true;
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  await env.service.tick();
  assert.equal((await env.service.state()).failure, "SDRANGEL_DEVICE");
  assert.equal(env.angel.sets.length, 1);
  await env.service.close();
});

test("an SDRangel the owner opened on their own is neither closed nor taken over", async t => {
  const env = setup(t, { driver: true, pids: ["7"] });
  fs.mkdirSync(path.dirname(env.exe), { recursive: true });
  fs.writeFileSync(env.exe, "");
  await env.service.enable("ftx-1", true);
  assert.deepEqual([(await env.service.state()).failure, env.world.starts.length, env.world.killed], ["SDRANGEL_RUNNING", 0, 0]);
  await env.service.close();
  assert.equal(env.world.killed, 0);
});

test("SDRangel is not touched while it restores its receiver, and no second place is added", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  await env.service.tick();
  env.angel.sets.push({ device: { hwType: "RTLSDR", serial: "00000001", direction: 0, centerFrequency: 14_200_000, bandwidth: 2e6 }, server: {} });
  env.angel.slow = 4;
  await settle(env.service, 8);
  assert.equal(env.angel.sets.length, 1);
  assert.equal((await env.service.state()).service, "on");
  await env.service.close();
});

test("a receiver that stops is named, and started again later", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  env.angel.sets[0].run = "error";
  await settle(env.service, 3);
  assert.deepEqual([(await env.service.state()).service, (await env.service.state()).failure], ["idle", "SDRANGEL_DEVICE"]);
  await settle(env.service, 25);
  assert.deepEqual([(await env.service.state()).service, (await env.service.state()).failure], ["on", null]);
  await env.service.close();
});

test("what the owner opens in SDRangel is never replaced, retuned or started, whatever place it moves to", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  for (const mine of [{ hwType: "FileOutput", serial: "tx", direction: 1 }, { hwType: "PlutoSDR", serial: "p", direction: 0 }]) {
    env.angel.sets.splice(0, env.angel.sets.length, { device: { ...mine, centerFrequency: 1e8, bandwidth: 1e6 }, server: {} });
    await settle(env.service, 6);
    assert.deepEqual([env.angel.sets[0].device.hwType, env.angel.sets[0].device.centerFrequency, env.angel.sets[0].run], [mine.hwType, 1e8, undefined]);
    assert.deepEqual([env.angel.sets.length, env.angel.sets[1].device.hwType], [2, "RTLSDR"]);
  }
  await env.service.close();
});

test("failed starts are spaced out, and closing forgets the fault", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  const starts = () => env.angel.calls.filter(([method, route]) => method === "POST" && route.endsWith("/device/run")).length;
  env.angel.broken = true;
  env.angel.sets[0].run = "error";
  const before = starts();
  await settle(env.service, 100);
  assert.ok(starts() - before >= 2 && starts() - before <= 4, `${starts() - before} starts`);
  await env.service.disable();
  assert.deepEqual([(await env.service.state()).service, (await env.service.state()).failure], ["off", null]);
  await env.service.close();
});

test("an RTL-SDR that cannot tune HF is not sent there", async t => {
  const env = setup(t, { driver: true, product: "RTL2838UHIDIR" });
  await env.service.enable("ftx-1", true);
  await settle(env.service);
  assert.equal((await env.service.state()).failure, "SDRANGEL_HF");
  assert.equal(env.angel.sets[0].device.centerFrequency, 435e6);
  env.world.frequency = 144_300_000;
  await env.service.tick();
  assert.equal((await env.service.state()).failure, null);
  assert.equal(env.angel.sets[0].device.centerFrequency, 144_550_000);
  await env.service.close();
});

test("a new driver opens SDRangel again, which looks for receivers only at its start", async t => {
  const env = setup(t);
  fs.mkdirSync(path.dirname(env.exe), { recursive: true });
  fs.writeFileSync(env.exe, "");
  await env.service.enable("ftx-1", true);
  env.world.driver = false;
  const starts = env.world.starts.length;
  await env.service.installDriver();
  assert.deepEqual([env.world.starts.length, (await env.service.state()).failure], [starts + 1, null]);
  await env.service.close();
});

test("a receiver with another Windows driver is named and its driver is never replaced", async t => {
  const env = setup(t, { service: "RTL2832UUSB" });
  await env.service.enable("ftx-1", true);
  assert.ok(!env.world.elevated[0].includes("SdrDriver"));
  assert.deepEqual((await env.service.state()).devices, [{ name: "RTL-SDR", ready: false, other: true }]);
  await env.service.close();
});

test("an installation cut half way is repeated, not trusted", async t => {
  const env = setup(t, { driver: true });
  env.world.code = 22;
  await env.service.enable("ftx-1", true);
  assert.deepEqual([(await env.service.state()).failure, (await env.service.state()).installed, env.world.starts.length], ["SDRANGEL_INSTALL", false, 0]);
  env.world.code = 0;
  await env.service.enable("ftx-1", true);
  assert.deepEqual([env.world.elevated.length, (await env.service.state()).installed, env.world.starts.length], [2, true, 1]);
  await env.service.close();
});

test("with SDRangel already installed, refusing the driver still opens it", async t => {
  const env = setup(t, { denied: true });
  fs.mkdirSync(path.dirname(env.exe), { recursive: true });
  fs.writeFileSync(env.exe, "");
  await env.service.enable("ftx-1", true);
  assert.deepEqual([(await env.service.state()).failure, env.world.starts.length], ["SDRANGEL_PERMISSION", 1]);
  await env.service.close();
});

test("stopping the station does not wait for a question Windows has open", async t => {
  const env = setup(t, { hang: true });
  void env.service.enable("ftx-1", true);
  while ((await env.service.state()).phase !== "installing") await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(env.service.busy(), true);
  await env.service.close();
  assert.equal(env.world.starts.length, 0);
});

test("only the agent's own copy is closed", async t => {
  const env = setup(t, { driver: true });
  await env.service.enable("ftx-1", true);
  env.world.pids = ["99"];
  await env.service.close();
  assert.deepEqual([env.world.killed, env.world.pids], [0, ["99"]]);
});

test("the administrator script quotes paths and is short enough for a command line", () => {
  const script = adminScript({ installer: "C:\\Users\\o'k\\a.exe", sha256: "ab", drivers: [DONGLE, DONGLE] });
  assert.ok(script.includes("'C:\\Users\\o''k\\a.exe'"));
  assert.ok(Buffer.from(script, "utf16le").toString("base64").length < 30_000);
});

test("an unknown system never installs anything", async t => {
  const env = setup(t);
  const service = createService({ ...env.options, platform: "aix" });
  assert.throws(() => service.enable("ftx-1", true), { code: "SDRANGEL_UNSUPPORTED" });
  assert.equal((await service.state()).supported, false);
});

test("the receiver as a radio of its own is tuned by its operator and disappears when it stops", async t => {
  const port = await new Promise(resolve => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const free = probe.address().port; probe.close(() => resolve(free)); }); });
  const { angel, options } = setup(t, { driver: true });
  const service = createService({ ...options, isReceiver: id => id === "rtl-sdr", sdrPorts: { port } });
  t.after(() => service.close());
  await service.enable("rtl-sdr", false);
  await settle(service);
  const ask = line => new Promise((resolve, reject) => { const socket = net.connect(port, "127.0.0.1").once("error", reject).once("close", () => reject(new Error("closed"))).once("data", data => { resolve(String(data)); socket.destroy(); }); socket.write(`${line}\n`); });
  assert.equal(await ask("M USB 0"), "RPRT 0\n");
  assert.equal(await ask("F 14200000"), "RPRT 0\n");
  const { device, channels } = angel.sets[0];
  assert.equal(device.centerFrequency + channels.at(-1).deltaFrequency, 14_200_000);
  assert.ok(Math.abs(channels.at(-1).deltaFrequency) > 50_000, "away from the false signal in the centre");
  assert.deepEqual([(await service.state()).service, (await service.state()).failure], ["on", null]);
  await service.enable("ftx-1", false);
  await settle(service);
  assert.deepEqual(channels, [], "the agent's demodulator goes when the receiver only shows a radio's spectrum");
  await assert.rejects(ask("f"));
  await service.enable("rtl-sdr", false);
  await settle(service);
  angel.up = false;
  await service.tick();
  await assert.rejects(ask("f"));
});

test("Linux: the same request installs the system's package, opens its server and closes only that copy", async t => {
  const { dir, angel, options } = setup(t);
  const program = path.join(dir, "bin", "sdrangelsrv");
  const world = { pids: [], ready: false, asked: [], ended: [], plan: { kind: "repository" }, reason: null };
  const unix = {
    receivers: async () => [{ id: "1-1", name: "RTL-SDR", type: "RTLSDR", ready: world.ready, other: false, product: "Blog V4L", serial: "00000001" }],
    processes: async () => world.pids, end: async (pid, force) => { world.ended.push([pid, force]); world.pids = []; }, programs: () => [program], plan: async () => world.plan,
    install: async (plan, file, drivers) => { world.asked.push([plan?.kind ?? null, drivers]); if (world.reason && world.reason !== "DRIVER") return world.reason; fs.mkdirSync(path.dirname(program), { recursive: true }); fs.writeFileSync(program, ""); if (world.reason) return world.reason; world.ready = true; return null; }
  };
  const make = () => createService({ ...options, platform: "linux", unixOf: () => unix, run: async () => { throw new Error("no Windows tools"); }, fetchImpl: async () => { throw new Error("nothing to download"); },
    startProcess: () => { world.pids = ["77"]; angel.up = true; return 77; } });
  const service = make();
  world.plan = null;
  await service.enable("main", true);
  assert.deepEqual([(await service.state()).failure, world.asked.length], ["SDRANGEL_MANUAL", 0]);
  world.plan = { kind: "repository" };
  world.reason = "PERMISSION";
  await service.enable("main", true);
  assert.deepEqual([(await service.state()).failure, (await service.state()).service], ["SDRANGEL_PERMISSION", "off"]);
  world.reason = "DRIVER"; // The package went in, only the receiver's access failed.
  await service.enable("main", true);
  assert.deepEqual([(await service.state()).installed, (await service.state()).failure], [true, "SDRANGEL_DRIVER"]);
  await service.disable();
  fs.rmSync(program);
  Object.assign(world, { ended: [], reason: null });
  await service.enable("main", true);
  await settle(service);
  const state = await service.state();
  assert.deepEqual([state.supported, state.installed, state.service, state.failure], [true, true, "on", null]);
  assert.deepEqual(world.asked.at(-1), ["repository", true], "one permission for the package and the receiver");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, CONFIG_FILE), "utf8")).executable, program);
  await service.close();
  assert.deepEqual(world.ended, [["77", false]]);
});
