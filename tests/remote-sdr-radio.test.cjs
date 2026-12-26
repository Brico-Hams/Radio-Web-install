"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { createSdrRadio, demodulator, pickOutput } = require("../remote-sdr-radio.cjs");

const RANGE = [500_000, 1_766_000_000];
const OUTPUTS = [{ index: -1, name: "System default device", isSystemDefault: 0 }, { index: 0, name: "Speakers (2- USB Audio Device)", isSystemDefault: 1 }, { index: 1, name: "Speakers (Realtek(R) Audio)" }];

function setup(more = {}) {
  const set = { channels: more.channels ?? [] };
  const world = { set, centre: 100_000_000, calls: [], uid: 100, running: true, leaked: false, outputs: more.outputs ?? OUTPUTS, fail: false };
  const call = async (method, route, body) => {
    world.calls.push([method, route, body]);
    const at = Number(/channel\/(\d+)/.exec(route)?.[1]);
    if (route === "/audio") return { outputDevices: world.outputs };
    if (route.endsWith("/device/run")) { world.running = method === "POST"; return {}; }
    if (method === "POST" && world.running && !world.outputs.find(item => item.isSystemDefault)?.name.includes("Realtek")) world.leaked = true;
    if (method === "POST") set.channels.push({ index: set.channels.length, uid: ++world.uid, id: body.channelType, title: body.channelType, deltaFrequency: 0 });
    if (method === "DELETE") { set.channels.splice(at, 1); set.channels.forEach((item, index) => { item.index = index; }); }
    if (method === "PATCH" && Number.isInteger(at)) { if (world.refuse) throw new Error("gone"); const settings = body[`${body.channelType}Settings`]; Object.assign(set.channels[at], { title: settings.title, deltaFrequency: settings.inputFrequencyOffset, settings }); }
    return {};
  };
  const radio = createSdrRadio({ call, setsOf: async () => [set], until: async check => { const result = await check(); assert.ok(result); return result; }, radioCards: ["Microphone (2- USB Audio Device)"], port: 0, ...more.options,
    retune: async () => { if (world.fail) throw new Error("gone"); world.centre = radio.frequency() + 300_000; await radio.sync(0, set, world.centre); } });
  return { radio, world, set, sync: () => { radio.limit(...RANGE); return radio.sync(0, set, world.centre); }, mine: () => set.channels.filter(item => item.title === "RadiCodex") };
}

test("each mode has the right demodulator and side", () => {
  assert.deepEqual([demodulator("USB", 2700).settings.rfBandwidth, demodulator("USB", 2700).settings.lowCutoff], [3000, 300]);
  assert.deepEqual([demodulator("LSB", 2700).settings.rfBandwidth, demodulator("LSB", 2700).settings.lowCutoff], [-3000, -300]);
  assert.equal(demodulator("PKTUSB", 3000).settings.lowCutoff, 100);
  assert.deepEqual([demodulator("CW", 500).shift, demodulator("CWR", 500).shift], [-600, 600]);
  assert.deepEqual(["AM", "FM", "WFM"].map(mode => demodulator(mode, 10_000).type), ["AMDemod", "NFMDemod", "BFMDemod"]);
});

test("its sound never goes into a radio's sound card", () => {
  assert.equal(pickOutput(OUTPUTS, ["Microphone (2- USB Audio Device)"]).name, "Speakers (Realtek(R) Audio)", "not even when Windows uses that card by default");
  assert.equal(pickOutput(OUTPUTS.slice(0, 2), ["Microphone (2- USB Audio Device)"]), null);
  // Windows cuts long names.
  assert.equal(pickOutput([{ index: 0, name: "Speakers (2- USB Audio Dev" }], ["Microphone (2- USB Audio Device)"]), null);
  const linux = [{ index: 0, name: "CM108 Audio Controller Analog Stereo", isSystemDefault: 1 }, { index: 1, name: "Built-in Audio Analog Stereo" }];
  assert.equal(pickOutput(linux, ["hw:1,0"]).name, "Built-in Audio Analog Stereo");
  assert.equal(pickOutput(linux.slice(0, 1), ["hw:1,0"]), null);
  // A radio saved without its card.
  assert.equal(pickOutput([{ index: 0, name: "Speakers (USB Audio CODEC)", isSystemDefault: 1 }], []), null);
  assert.equal(pickOutput([{ index: 0, name: "Speakers (USB Audio CODEC)", isSystemDefault: 1 }, { index: 1, name: "Speakers (Conexant ISST Audio)" }], []).index, 1);
});

test("tuning and changing mode move one demodulator and leave the owner's alone", async () => {
  const { radio, world, set, sync, mine } = setup({ channels: [{ index: 0, uid: 1, id: "AMDemod", title: "Mine", deltaFrequency: 5 }] });
  await sync();
  assert.deepEqual([mine().length, mine()[0].id, mine()[0].settings.audioDeviceName], [1, "BFMDemod", "Speakers (Realtek(R) Audio)"]);
  const sound = world.calls.find(([, route]) => route === "/audio/output/parameters")[2];
  assert.deepEqual([sound.index, sound.sampleRate, sound.copyToUDP, sound.udpAddress, sound.udpPort], [1, 48_000, 1, "127.0.0.1", 8141]);
  assert.equal(await radio.answer("M USB 2400"), "RPRT 0");
  assert.equal(await radio.answer("F 14200000"), "RPRT 0");
  assert.deepEqual([await radio.answer("f"), await radio.answer("m")], ["14200000", "USB\n2400"]);
  assert.deepEqual([mine().length, mine()[0].id, mine()[0].deltaFrequency], [1, "SSBDemod", -300_000]);
  assert.deepEqual(set.channels[0], { index: 0, uid: 1, id: "AMDemod", title: "Mine", deltaFrequency: 5 });
  const before = world.calls.length;
  await sync();
  assert.equal(world.calls.length, before, "nothing is sent when nothing changed");
});

test("a new demodulator never plays on a radio's card, not even for a moment or when it fails", async () => {
  const { radio, world, set, sync, mine } = setup();
  await sync();
  await radio.answer("M USB 2400");
  assert.deepEqual([world.leaked, world.running, mine().length], [false, true, 1]);
  world.refuse = true; // Its settings cannot be sent.
  assert.equal(await radio.answer("M AM 6000"), "RPRT -6");
  assert.deepEqual([set.channels.length, world.running], [0, false], "nothing is left to play");
  world.refuse = false;
  await sync();
  assert.deepEqual([mine()[0].id, world.running, world.leaked], ["SSBDemod", true, false]);
});

test("a receiver that cannot reach the last frequency goes back to the start, and its demodulator can be taken away", async () => {
  const { radio, set, sync, mine } = setup({ channels: [{ index: 0, uid: 1, id: "AMDemod", title: "Mine", deltaFrequency: 5 }] });
  await sync();
  await radio.answer("F 7100000");
  radio.limit(24_000_000, 1_766_000_000);
  assert.deepEqual([radio.frequency(), await radio.answer("m")], [100_000_000, "WFM\n180000"]);
  await radio.remove(0, set);
  assert.deepEqual([mine().length, set.channels.map(item => item.title)], [0, ["Mine"]]);
});

test("it never transmits, stays inside the receiver's range and undoes a change that failed", async () => {
  const { radio, world, sync } = setup();
  assert.equal(await radio.answer("F 14200000"), "RPRT -1", "before the receiver works");
  await sync();
  for (const line of ["T 1", "T 2", "L RFPOWER 1", "w TX1;", "G TUNE", "", "S 1 VFOB"]) assert.equal(await radio.answer(line), "RPRT -11", line);
  assert.deepEqual([await radio.answer("t"), await radio.answer("T 0")], ["0", "RPRT 0"]);
  for (const line of ["F 100", "F 9000000000", "F x", "M DIGITAL 0", "M constructor 0"]) assert.equal(await radio.answer(line), "RPRT -1", line);
  world.fail = true;
  assert.equal(await radio.answer("F 14200000"), "RPRT -6");
  assert.equal(await radio.answer("f"), "100000000");
});

test("without a safe sound output it still tunes, muted, until there is one", async () => {
  const { radio, world, sync, mine } = setup({ outputs: OUTPUTS.slice(0, 2) });
  await sync();
  assert.deepEqual([radio.silent(), mine()[0].settings.audioMute, mine()[0].settings.audioDeviceName], [true, 1, undefined]);
  world.outputs = OUTPUTS;
  await sync();
  assert.deepEqual([radio.silent(), mine()[0].settings.audioMute], [false, 0]);
});

test("its port listens on this machine only while the receiver works", async t => {
  const port = await new Promise(resolve => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const free = probe.address().port; probe.close(() => resolve(free)); }); });
  const { radio, sync } = setup({ options: { port } });
  t.after(() => radio.close());
  await sync();
  radio.open();
  const socket = net.connect(port, "127.0.0.1");
  const reply = await new Promise((resolve, reject) => { socket.once("error", reject); socket.once("data", data => resolve(String(data))); socket.write("f\n"); });
  assert.equal(reply, "100000000\n");
  const ended = new Promise(resolve => socket.once("close", resolve));
  radio.close();
  await ended;
  await assert.rejects(new Promise((resolve, reject) => { net.connect(port, "127.0.0.1").once("connect", resolve).once("error", reject); }));
});

test("an operator tunes the receiver through the real agent and can never key it", { timeout: 60_000 }, async t => {
  const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");
  const port = await new Promise(resolve => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const free = probe.address().port; probe.close(() => resolve(free)); }); });
  const { radio, sync, mine } = setup({ options: { port } });
  await sync();
  radio.open();
  t.after(() => radio.close());
  const audio = process.env.RADICODEX_SDR_AUDIO_PORT; // A bench run sends sound to this port through a real ffmpeg.
  // deadExternal: the helper would wait for a transmit power, which a receiver does not have.
  const env = await startCentral({ stations: [{ id: "s1", radios: ["s1r1"] }], deadExternal: ["s1r1"], centralOptions: { fork: undefined,
    radios: [{ id: "s1r1", external: `127.0.0.1:${port}`, profile: "rtl-sdr", ...(audio ? { audioInput: `udp:127.0.0.1:${audio}` } : {}) }] } });
  t.after(() => env.cleanup());
  await waitFor(() => env.central.snapshotOf("s1r1")?.freq === 100_000_000 && env.central.snapshotOf("s1r1").mode === "WFM", 40_000); // A slow disk takes long to start the agent; the mode is read after the frequency.
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  for (const body of [{ cmd: "mode", value: "USB" }, { cmd: "freq", value: 14_200_000 }]) { const reply = await env.cmd(body, env.a, { radio: "s1r1" }); assert.equal(reply.status, 200, `${body.cmd}: ${reply.text}`); }
  await waitFor(() => env.central.snapshotOf("s1r1").freq === 14_200_000 && env.central.snapshotOf("s1r1").mode === "USB", 15_000);
  assert.equal(mine()[0].id, "SSBDemod");
  assert.notEqual((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(!env.central.snapshotOf("s1r1").ptt);
  if (!audio) return;
  const dgram = require("node:dgram").createSocket("udp4");
  let at = 0;
  const tone = setInterval(() => { for (let n = 0; n < 4; n += 1) { const packet = Buffer.alloc(512); for (let i = 0; i < 256; i += 1) packet.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 1000 * at++) / 48_000)), i * 2); dgram.send(packet, Number(audio), "127.0.0.1"); } }, 21);
  t.after(() => { clearInterval(tone); dgram.close(); });
  const ws = await env.openAudio(env.a, "s1r1");
  let bytes = 0;
  for (let n = 0; n < 20; n += 1) bytes += (await ws.next(message => message.data?.length > 20 || message.binary?.length > 20, 10_000)) ? 1 : 0;
  t.diagnostic(`audio frames received by the operator: ${bytes}`);
});

test("the operator of one radio also tunes a free receiver, and keeps their radio", { timeout: 60_000 }, async t => {
  const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");
  const env = await startCentral({ stations: [{ id: "s1", radios: ["s1r1", "s1r2", "s1r3"] }], external: ["s1r2"], profiles: {}, centralOptions: {} , configured: null,
    receivers: ["s1r2"] });
  t.after(() => env.cleanup());
  const freq = (radio, value, client) => env.cmd({ cmd: "freq", value }, client, { radio });
  await waitFor(() => ["s1r1", "s1r2", "s1r3"].every(id => env.central.stateOf(id) === "rx"), 40_000);
  assert.equal((await freq("s1r1", 7_110_000, env.a)).status, 200);
  { const reply = await freq("s1r2", 7_120_000, env.a); assert.equal(reply.status, 200, `the receiver, beside the radio they drive: ${reply.text}`); }
  assert.equal(env.radio("s1r2").freq, 7_120_000);
  assert.equal((await freq("s1r3", 7_130_000, env.a)).status, 409, "still one transceiver per operator");
  assert.equal((await freq("s1r1", 7_140_000, env.a)).status, 200, "their radio is still theirs");
  const state = await env.get("/api/state?radio=s1r2", env.a);
  assert.deepEqual([state.json.receiver, (await env.get("/api/state?radio=s1r1", env.a)).json.receiver], [true, false]);
  assert.notEqual((await env.ptt(env.a, "s1r2")).status, 200, "a receiver is never keyed");
  assert.equal((await env.claim(env.b, "s1r2")).status, 200);
  assert.equal((await freq("s1r2", 7_150_000, env.a)).status, 409, "not while another operator holds it");
});
