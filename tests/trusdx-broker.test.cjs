"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const lib = require("../trusdx-broker.cjs");
const { createAudio, captureArgs, playbackArgs } = require("../remote-audio.cjs");
const { runRadioAgent } = require("../remote-radio-agent.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { findHamlibBinary, createController, loadStationConfig } = require("../remote-station.cjs");
const { createTrusdxSim } = require("./helpers/trusdx-sim.cjs");

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, text, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) { if (Date.now() > end) assert.fail(`timeout: ${text}`); await wait(5); }
}
const cleanups = [];
test.afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

async function setup(simOptions, brokerOptions = {}) {
  const sim = createTrusdxSim(simOptions);
  const lines = [];
  const broker = lib.createTrusdxBroker({ open: sim.open, log: line => lines.push(line), settleMs: 5, pollMs: 40, retryMs: 20, reopenMs: 20, ...brokerOptions });
  cleanups.push(() => broker.close());
  const port = await broker.listen();
  const socket = net.connect(port, "127.0.0.1");
  await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
  socket.on("error", () => {});
  cleanups.push(() => socket.destroy());
  let text = "";
  socket.on("data", data => { text += data; });
  const ask = async (command, pattern = /;$/) => { text = ""; socket.write(command); await until(() => pattern.test(text), `${command} -> ${text}`); return text; };
  if (!sim.deaf && !sim.missing) await ask("FA;", /^FA\d{11};$/);
  return { sim, broker, port, socket, ask, lines, heard: () => text };
}

test("the reader separates sound from CAT replies, however the bytes are cut", () => {
  const stream = Buffer.concat([Buffer.from("US"), Buffer.from([1, 2, 0x55, 0x53, 200]), Buffer.from(";FA00014074000;US"), Buffer.from([9, 8]), Buffer.from(";MD2;")]);
  for (const size of [1, 2, 3, 7, stream.length]) {
    const replies = [], sound = [];
    const read = lib.createReader({ onReply: reply => replies.push(reply), onAudio: samples => sound.push(...samples) });
    for (let i = 0; i < stream.length; i += size) read(stream.subarray(i, i + size));
    assert.deepEqual(replies, ["FA00014074000;", "MD2;"], `size ${size}`);
    assert.deepEqual(sound, [1, 2, 0x55, 0x53, 200, 9, 8], `size ${size}`);
  }
});

test("Hamlib's questions are answered and its settings reach the radio", async () => {
  const { sim, ask, broker } = await setup();
  assert.equal(broker.endpoint().address, "127.0.0.1");
  assert.equal(await ask("ID;"), "ID020;");
  assert.equal(await ask("MD;"), "MD2;");
  const status = await ask("IF;");
  assert.equal(status.length, 38);
  assert.equal(status[28], "0");
  assert.equal(await ask("FA00007074000;MD1;FA;MD;", /MD1;$/), "FA00007074000;MD1;");
  await until(() => sim.freq === 7074000 && sim.mode === "1", "set");
  assert.equal(await ask("TX2;"), "?;", "no tune carrier");
  assert.equal(await ask("KS020;"), "?;");
  assert.equal(sim.tx, false);
  sim.freq = 7080000; // its knob
  await wait(100);
  assert.equal(await ask("FA;"), "FA00007080000;");
});

test("received sound flows only while somebody listens", async () => {
  const { sim, broker } = await setup();
  sim.quiet = true;
  const heard = [];
  sim.play([1, 2, 3]);
  const stop = broker.listenAudio(samples => heard.push(...samples));
  await until(() => sim.stream === 2, "UA2");
  sim.play([10, 20, 30]);
  assert.deepEqual(heard, [10, 20, 30]);
  sim.stream = 0; // the radio was switched off and on
  await until(() => sim.stream === 2, "asked again");
  stop();
  await until(() => sim.stream === 0, "UA0");
});

test("sound goes out only with PTT, without ';' and without CAT in between", async () => {
  const { sim, broker, socket } = await setup();
  assert.equal(broker.sendAudio(Buffer.from([1])), false, "no PTT");
  socket.write("TX0;");
  await until(() => sim.tx && sim.soundIn, "keyed");
  const from = sim.log.length;
  const sound = Buffer.alloc(2300, 100);
  sound[5] = 0x3b;
  assert.equal(broker.sendAudio(sound, { live: false }), true);
  const started = Date.now();
  await until(() => sim.sound.length === 2300, "sound");
  assert.ok(Date.now() - started >= 80, "paced, not dumped into the port");
  assert.equal(sim.sound[5], 0x3a);
  await wait(100);
  assert.equal(sim.log.length, from, "no polling during TX");
  socket.write("RX;");
  await until(() => !sim.tx, "RX");
  await until(() => !broker.onAir(), "confirmed");
});

test("a release drops the queued sound and is repeated until the radio obeys", async () => {
  const { sim, broker, socket, lines } = await setup();
  socket.write("TX1;");
  await until(() => sim.tx, "keyed");
  broker.sendAudio(Buffer.alloc(lib.TX_RATE * 5, 90), { live: false });
  await wait(60);
  sim.ignoreRx = 12;
  socket.write("RX;");
  await wait(60);
  assert.equal(broker.onAir(), true, "still transmitting as far as anyone knows");
  await until(() => !sim.tx, "RX");
  await until(() => !broker.onAir(), "confirmed");
  assert.ok(lines.some(line => /no confirma/.test(line)));
  assert.ok(sim.sound.length < lib.TX_RATE, "the rest was not transmitted");
  assert.equal(broker.sendAudio(Buffer.from([1])), false);
});

test("live voice never falls more than half a second behind", async () => {
  const { sim, broker, socket } = await setup();
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  for (let i = 0; i < 100; i += 1) broker.sendAudio(Buffer.alloc(230, i));
  await wait(700);
  assert.ok(sim.sound.length <= lib.TX_RATE * 0.5 + 4 * 230 && sim.sound.length > 4000, String(sim.sound.length));
  assert.equal(sim.sound.at(-1), 99);
});

test("a lost Hamlib or a lost cable ends the transmission", async () => {
  const first = await setup();
  first.socket.write("TX0;");
  await until(() => first.sim.tx, "keyed");
  first.socket.destroy();
  await until(() => !first.sim.tx, "RX after Hamlib is gone");

  const { sim, socket, broker, ask, heard } = await setup();
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  sim.missing = true;
  sim.unplug();
  await wait(60);
  assert.equal(broker.onAir(), true);
  assert.equal(await ask("TX0;ID;"), "?;", "no transmission without the radio");
  assert.equal(await ask("ID;"), "ID020;");
  socket.write("FA;");
  await wait(30);
  assert.equal(heard(), "ID020;", "no old frequency as if it were current");
  sim.missing = false;
  await until(() => !sim.tx, "RX when it is plugged in again");
  await until(() => !broker.onAir(), "confirmed");
  assert.match(await ask("FA;", /FA\d{11};$/), /FA00014074000;$/);
});

test("closing releases the radio, and only when this program was transmitting", async () => {
  const keyed = await setup();
  keyed.socket.write("TX0;");
  await until(() => keyed.sim.tx, "keyed");
  await keyed.broker.close();
  assert.equal(keyed.sim.tx, false);

  // Unplugged while transmitting, and closed while the port is being opened again.
  const { sim, socket, broker } = await setup();
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  sim.openMs = 100;
  sim.unplug();
  await wait(60);
  await broker.close();
  assert.equal(sim.tx, false);

  const idle = await setup();
  await idle.broker.close();
  assert.ok(!idle.sim.log.includes("RX"), "in-person TX is left alone");
});

test("a radio an earlier process left transmitting is stopped as soon as it can be reached", async () => {
  const sim = createTrusdxSim();
  sim.tx = true;
  sim.missing = true;
  const broker = lib.createTrusdxBroker({ open: sim.open, mayBeKeyed: true, settleMs: 5, pollMs: 40, retryMs: 20, reopenMs: 20 });
  cleanups.push(() => broker.close());
  await broker.listen();
  await wait(60);
  assert.equal(broker.onAir(), true);
  sim.missing = false;
  sim.ignoreRx = 3;
  await until(() => !sim.tx && !broker.onAir(), "stopped and proven");
});

test("an answer to an older question does not prove that the radio stopped", async () => {
  const { sim, socket, broker } = await setup();
  sim.latency = 30;
  sim.ignoreRx = 3;
  socket.write("FA00007074000;TX0;");
  await until(() => sim.tx, "keyed");
  socket.write("RX;");
  await wait(45);
  assert.equal(broker.onAir(), true);
  await until(() => !sim.tx && !broker.onAir(), "stopped and proven");
});

test("a radio that stops answering loses its frequency and cannot be keyed", async () => {
  const { sim, ask, heard, socket } = await setup();
  sim.deaf = true;
  await wait(300);
  socket.write("FA;");
  await wait(30);
  assert.equal(heard(), "FA00014074000;", "only the answer of the set-up");
  assert.equal(await ask("TX1;ID;"), "?;");
});

test("sound keeps ahead of a port that takes its time", async () => {
  const { sim, broker, socket } = await setup();
  const write = sim.write;
  let line = Promise.resolve();
  const slow = bytes => (line = line.then(async () => { await wait(bytes.length * 1000 / lib.TX_RATE); await write(bytes); }));
  sim.write = slow;
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  broker.sendAudio(Buffer.alloc(lib.TX_RATE * 3, 90), { live: false });
  await wait(1000);
  const before = Date.now();
  socket.write("RX;");
  await until(() => !sim.tx, "stopped");
  assert.ok(Date.now() - before < 300, "a stop does not wait behind a pile of sound");
});

test("sound comes back after a port that never finished its last pieces", async () => {
  const { sim, broker, socket, ask } = await setup();
  let stuck = true;
  const write = sim.write;
  sim.write = bytes => (stuck && sim.soundIn ? new Promise(() => {}) : write(bytes));
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  broker.sendAudio(Buffer.alloc(4600, 90), { live: false });
  await wait(100);
  assert.equal(sim.sound.length, 0);
  sim.unplug();
  stuck = false;
  await until(() => !sim.tx && !broker.onAir(), "stopped after it came back");
  await ask("FA;", /^FA\d{11};$/);
  await wait(150); // a key-down right behind the stop is refused on purpose
  socket.write("TX0;");
  await until(() => sim.tx, "keyed again");
  broker.sendAudio(Buffer.alloc(2300, 90), { live: false });
  await until(() => sim.sound.length === 2300, "sound");
});

test("a listener who leaves during the stop does not leave the speaker off", async () => {
  const { sim, broker, socket } = await setup();
  const stop = broker.listenAudio(() => {});
  await until(() => sim.stream === 2, "listening");
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  sim.latency = 30;
  socket.write("RX;");
  await until(() => !sim.tx, "RX");
  stop();
  await until(() => sim.stream === 0 && !broker.onAir(), "UA0");
});

test("a key-down right behind a stop is refused, not lost", async () => {
  const { sim, socket, broker, ask } = await setup();
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  await wait(200);
  assert.equal(await ask("RX;TX0;ID;"), "?;");
  assert.equal(sim.tx, false);
  await until(() => !broker.onAir(), "confirmed");
  await wait(80);
  assert.equal(await ask("TX0;ID;"), "ID020;");
  await until(() => sim.tx, "keyed again");
});

test("closing without proof still gives the speaker back", async () => {
  const { sim, socket, broker } = await setup();
  socket.write("TX0;");
  await until(() => sim.tx, "keyed");
  sim.ignoreRx = 6;
  await broker.close();
  assert.equal(sim.tx, false);
  assert.equal(sim.stream, 0);
});

test("the last resort opens the port and orders receive twice", async () => {
  const sim = createTrusdxSim();
  sim.tx = true;
  sim.ignoreRx = 1;
  await lib.releasePort({ path: "COM19", SerialPort: sim.SerialPort, settleMs: 5 });
  assert.equal(sim.tx, false);
  assert.equal(sim.options.path, "COM19");
  assert.deepEqual(sim.lines, { dtr: false, rts: false });
});

test("the silence of a transmission lasts what the transmission lasts", async () => {
  const child = Object.assign(new EventEmitter(), { stdin: Object.assign(new EventEmitter(), { writable: true, bytes: 0, write(chunk) { this.bytes += chunk.length; } }), stdout: new EventEmitter(), stderr: new EventEmitter(), kill(signal) { this.signal = signal; } });
  const audio = createAudio({ input: lib.DEVICE, spawn: () => child, cable: { listenAudio: () => () => {} } });
  cleanups.push(() => audio.close());
  const started = Date.now();
  audio.subscribe({});
  await wait(1500);
  const seconds = child.stdin.bytes / lib.RX_RATE;
  assert.ok(Math.abs(seconds - (Date.now() - started) / 1000) < 0.08, `${seconds} s`);
  audio.close();
  assert.equal(child.signal, "SIGKILL", "ffmpeg ignores SIGTERM while it waits for its input");
});

test("who owns the port", () => {
  const entry = findRadio(lib.PROFILE);
  const base = { entry, rigctld: { baud: 115200, setConf: "rts_state=OFF" }, audioInput: lib.DEVICE, serialPortAvailable: true };
  assert.deepEqual(lib.useTrusdxBroker(base), { use: true });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, audioInput: "Micrófono" }), { reason: "sound-card" });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, entry: findRadio("yaesu-ftx-1") }), { reason: "not-trusdx" });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, rigctld: null }), { reason: "not-usb" });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, rigctld: { baud: 38400 } }), { reason: "baud" });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, rigctld: { setConf: "ptt_type=RTS" } }), { reason: "ptt-line" });
  assert.deepEqual(lib.useTrusdxBroker({ ...base, serialPortAvailable: false }), { reason: "no-serialport" });
});

function agentArgs(t, port = "4532") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trusdx-agent-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return ["--radio-id", "t1", "--config-dir", dir, "--rigctld-port", port, "--radio-model", lib.PROFILE,
    "--rigctld-model", "2055", "--rigctld-device", "COM19", "--rigctld-baud", "115200", "--audio-input", lib.DEVICE, "--audio-output", lib.DEVICE];
}
const ipcOf = sent => Object.assign(new EventEmitter(), { send: message => sent.push(message) });

test("the radio process keeps the port and puts Hamlib behind it", async t => {
  const sim = createTrusdxSim();
  const spawned = [], sent = [];
  const child = Object.assign(new EventEmitter(), { pid: 4321, kill() {} });
  const options = { argv: agentArgs(t), ipc: ipcOf(sent), exit: () => {}, spawnProcess: (binary, args) => { spawned.push(args); return child; }, findBinary: () => "rigctld" };
  const running = runRadioAgent({ ...options, civ: { SerialPort: sim.SerialPort, available: true, trusdx: { settleMs: 5 } } });
  assert.equal(spawned.length, 0);
  await running.prepare();
  assert.match(spawned[0][spawned[0].indexOf("-r") + 1], /^127\.0\.0\.1:\d+$/);
  await until(() => sim.log.includes("FA"), "radio asked");
  assert.equal(sim.options.path, "COM19");
  assert.equal(sim.options.baudRate, 115200);
  assert.deepEqual(sim.lines, { dtr: false, rts: false });
  await running.stopRigctld();

  spawned.length = 0;
  const plain = runRadioAgent({ ...options, civ: { available: false } });
  await plain.prepare();
  assert.equal(spawned[0][spawned[0].indexOf("-r") + 1], "COM19", "Hamlib keeps the port");
  assert.ok(sent.some(message => /sin audio por USB: no-serialport/.test(message.line)));
  await plain.stopRigctld();
});

test("the panel's cable option covers both directions and only this radio on USB", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trusdx-panel-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: "test" }));
  const controller = createController({ configDir: dir });
  const save = change => controller.configureAdminRadio({ radioId: "t1", profile: lib.PROFILE, transport: "usb", endpoint: "COM19", audioInput: lib.DEVICE, ...change }, () => {});
  const saved = () => loadStationConfig(dir).radios.find(radio => radio.id === "t1");
  save({});
  assert.deepEqual([saved().audioInput, saved().audioOutput, saved().baud], [lib.DEVICE, lib.DEVICE, 115200]);
  save({ audioInput: "Micrófono" });
  assert.deepEqual([saved().audioInput, saved().audioOutput], ["Micrófono", undefined]);
  assert.throws(() => save({ baud: 38400 }), /115200/);
  assert.throws(() => save({ transport: "bridge", endpoint: "127.0.0.1:4532" }), /tr\)uSDX/);
  assert.throws(() => save({ profile: "yaesu-ftx-1" }), /tr\)uSDX/);
});

test("ffmpeg gets the cable's formats, also on macOS", () => {
  assert.match(captureArgs(lib.DEVICE, "darwin").join(" "), /-f u8 -ar 7825 -ac 1 -i pipe:0/);
  assert.match(playbackArgs(lib.DEVICE, "win32").join(" "), /-ar 11520 -f u8 pipe:1$/);
  const cable = { listenAudio: () => () => {}, sendAudio() {}, dropAudio() {} };
  assert.equal(createAudio({ platform: "darwin", output: lib.DEVICE, cable }).tx, true);
  assert.equal(createAudio({ platform: "darwin", output: "Altavoz" }).tx, false);
});

test("stopping cuts the sound that ffmpeg still had", () => {
  const decoder = Object.assign(new EventEmitter(), { stdin: Object.assign(new EventEmitter(), { writable: true, write() {}, end() {} }), stdout: new EventEmitter(), kill() {} });
  const sent = [];
  let dropped = 0;
  const audio = createAudio({ output: lib.DEVICE, spawn: () => decoder, cable: { sendAudio: samples => sent.push(samples), dropAudio() { dropped += 1; } } });
  assert.equal(audio.txPcm(Buffer.alloc(10)), true);
  decoder.stdout.emit("data", Buffer.from([1]));
  audio.txBegin();
  decoder.stdout.emit("data", Buffer.from([2]));
  assert.equal(sent.length, 1);
  assert.equal(dropped, 1);
});

const ffmpeg = process.env.RADICODEX_FFMPEG || "ffmpeg";
const hasFfmpeg = spawnSync(ffmpeg, ["-version"], { windowsHide: true }).status === 0;
test("real ffmpeg: a tone keeps its pitch in both directions", { skip: hasFfmpeg ? false : "ffmpeg not installed", timeout: 20_000 }, async () => {
  const crossings = (samples, zero) => { let count = 0; for (let i = 1; i < samples.length; i += 1) if (samples[i - 1] < zero && samples[i] >= zero) count += 1; return count; };
  const { sim, broker, socket } = await setup();
  const audio = createAudio({ input: lib.DEVICE, output: lib.DEVICE, cable: broker, idleMs: 10 });
  cleanups.push(() => audio.close());
  let pcm = Buffer.alloc(0), packets = 0;
  audio.subscribe({ onPacket: () => { packets += 1; }, onPcm: chunk => { pcm = Buffer.concat([pcm, chunk]); } });
  await until(() => sim.stream === 2, "listening");
  let at = 0;
  const timer = setInterval(() => sim.play(Array.from({ length: 157 }, () => { const value = Math.round(128 + 60 * Math.sin(2 * Math.PI * 1000 * at++ / lib.RX_RATE)); return value === 0x3b ? 0x3a : value; })), 20);
  cleanups.push(() => clearInterval(timer));
  await until(() => pcm.length > 24000 * 2, "2 s of sound", 12000);
  clearInterval(timer);
  assert.ok(packets > 20);
  const last = new Int16Array(pcm.buffer.slice(pcm.byteOffset + pcm.length - 24000, pcm.byteOffset + pcm.length));
  const tone = crossings(last, 0);
  assert.ok(tone > 700 && tone <= 1050, `about 1000 Hz, got ${tone}`);

  socket.write("TX0;");
  await until(() => sim.tx && sim.soundIn, "keyed");
  const wave = new Int16Array(12000);
  for (let i = 0; i < wave.length; i += 1) wave[i] = 12000 * Math.sin(2 * Math.PI * 1500 * i / 12000);
  assert.equal(audio.txPcm(Buffer.from(wave.buffer)), true);
  audio.txRelease();
  await until(() => sim.sound.length > 10000, "1 s sent", 6000);
  const sent = crossings(sim.sound.subarray(0, 10000), 128) * lib.TX_RATE / 10000;
  assert.ok(Math.abs(sent - 1500) < 25, `1500 Hz, got ${sent}`);
});

const binary = findHamlibBinary("rigctld", { model: 2055 });
test("real Hamlib works behind it", { skip: binary ? false : "rigctld not installed", timeout: 30_000 }, async t => {
  const { sim, broker, port, socket: spare } = await setup();
  spare.destroy();
  await wait(20);
  const rigPort = await new Promise(resolve => { const server = net.createServer().listen(0, "127.0.0.1", () => { const { port: free } = server.address(); server.close(() => resolve(free)); }); });
  const child = spawn(binary, ["-m", "2055", "-r", `127.0.0.1:${port}`, "-T", "127.0.0.1", "-t", String(rigPort)], { stdio: "ignore", windowsHide: true });
  t.after(() => child.kill());
  let socket;
  await until(() => { if (!socket || socket.destroyed) { socket = net.connect(rigPort, "127.0.0.1"); socket.on("error", () => {}); } return socket.readyState === "open"; }, "rigctld", 8000);
  t.after(() => socket.destroy());
  const command = async line => { let text = ""; const onData = data => { text += data; }; socket.on("data", onData); socket.write(`${line}\n`); await until(() => /\n$/.test(text), line, 6000); await wait(20); socket.off("data", onData); return text.trim(); };
  assert.equal(await command("f"), "14074000");
  assert.match(await command("m"), /^USB/);
  assert.equal(await command("F 7074000"), "RPRT 0");
  assert.equal(sim.freq, 7074000);
  assert.equal(await command("M LSB 0"), "RPRT 0");
  assert.equal(sim.mode, "1");
  assert.equal(await command("T 1"), "RPRT 0");
  assert.equal(sim.tx, true);
  assert.equal(await command("t"), "1");
  assert.equal(await command("T 0"), "RPRT 0");
  await until(() => !sim.tx && !broker.onAir(), "RX");
  assert.equal(await command("t"), "0");
  sim.missing = true;
  sim.unplug();
  assert.match(await command("T 1"), /^RPRT -/, "a refused key-down is an error, not a transmission");
});
