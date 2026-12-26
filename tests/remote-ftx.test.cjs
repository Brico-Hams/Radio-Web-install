"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const core = require("../ftx-core.js");
const remoteAudio = require("../remote-audio.cjs");
const { createFtx, findDecoder, SLOT_MS, SLOT_SAMPLES, SAMPLE_RATE } = require("../remote-ftx.cjs");
const { createRemoteAgent } = require("../remote-agent.cjs");
const ui = require("../remote-ftx-ui.js");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const ldpc = core.loadLdpc();
const SLOT_START = 1_700_000_100_000 - (1_700_000_100_000 % SLOT_MS); // UTC-aligned slot boundary
const NOMINAL_START = 6000; // 0.5 s into the slot: DT = 0

// Deterministic noise (LCG), no Math.random.
function noise(length, sigma, seed) {
  let state = seed >>> 0;
  const uniform = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 - 0.5; };
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) out[i] = sigma * Math.sqrt(3) * (uniform() + uniform() + uniform() + uniform());
  return out;
}

function synthSlot(message, hz) {
  const out = noise(SLOT_SAMPLES, 0.02, 12345);
  const wave = core.encodeFt8(message, hz, ldpc);
  for (let i = 0; i < wave.length && NOMINAL_START + i < SLOT_SAMPLES; i += 1) out[NOMINAL_START + i] += wave[i];
  return out;
}

const toPcm = samples => {
  const buffer = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  return buffer;
};

function fakeAudio(rx = true) {
  const audio = { rx, subscribed: [], unsubscribed: 0 };
  audio.subscribe = entry => { audio.subscribed.push(entry); return () => { audio.unsubscribed += 1; }; };
  return audio;
}

function fakeClock(time) {
  const clock = { time, timers: [] };
  clock.now = () => clock.time;
  clock.setTimer = (fn, ms) => { const timer = { fn, ms, cancelled: false, unref() {} }; clock.timers.push(timer); return timer; };
  clock.clearTimer = timer => { if (timer) timer.cancelled = true; };
  clock.setInterval = () => ({ unref() {} });
  clock.clearInterval = () => {};
  return clock;
}

// Worker that decodes inline with ftx-core when `inline` is set, or holds jobs until reply() otherwise.
function workerFactory({ inline }) {
  const made = [];
  const factory = () => {
    const worker = new EventEmitter();
    worker.posted = [];
    worker.terminated = false;
    worker.unref = () => {};
    worker.terminate = () => { worker.terminated = true; };
    worker.reply = (index, results) => worker.emit("message", { id: worker.posted[index].id, ok: true, results });
    worker.postMessage = message => {
      worker.posted.push(message);
      if (!inline) return;
      let results;
      try { results = core.decodeFt8(message.samples, { ldpc }); }
      catch (error) { worker.emit("message", { id: message.id, ok: false, error: error.code }); return; }
      worker.emit("message", { id: message.id, ok: true, results });
    };
    made.push(worker);
    return worker;
  };
  factory.made = made;
  return factory;
}

function makeFtx({ inline = false, audio = fakeAudio(), start = SLOT_START } = {}) {
  const clock = fakeClock(start);
  const factory = workerFactory({ inline });
  const ftx = createFtx({
    audio, now: clock.now, workerFactory: factory, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    setInterval: clock.setInterval, clearInterval: clock.clearInterval
  });
  return { ftx, clock, factory, audio };
}

// Feeds `seconds` of PCM in 1 s chunks, advancing the fake clock to each chunk's end like a live stream.
function stream(env, pcm, seconds) {
  const chunk = SAMPLE_RATE * 2;
  for (let second = 0; second < seconds; second += 1) {
    env.clock.time += 1000;
    env.ftx.feed(pcm.subarray(second * chunk, (second + 1) * chunk));
  }
}

test("a synthesized UTC-aligned slot is buffered, decoded in the worker and listed with UTC, SNR, DT, Hz and message", () => {
  const env = makeFtx({ inline: true });
  assert.equal(env.ftx.enable(true), true);
  stream(env, toPcm(synthSlot("CQ EA1ABC IN80", 1500)), 15);
  env.clock.time = SLOT_START + SLOT_MS;
  env.ftx.tick();
  const view = env.ftx.snapshot();
  assert.equal(view.decodes.length, 1);
  const [row] = view.decodes;
  assert.equal(row.message, "CQ EA1ABC IN80");
  assert.equal(row.utc, new Date(SLOT_START).toISOString());
  assert.ok(Math.abs(row.hz - 1500) <= 3, `hz ${row.hz}`);
  assert.ok(Math.abs(row.dt) <= 0.1, `dt ${row.dt}`);
  assert.ok(Number.isFinite(row.snr));
  assert.equal(view.stats.slots, 1);
  assert.equal(view.modes.ft4, true);
  assert.equal(view.modes.ft2, true);
});

test("off by default: PCM is ignored, nothing subscribes, and enabling needs RX audio", () => {
  const env = makeFtx();
  env.ftx.feed(Buffer.alloc(48000));
  assert.equal(env.audio.subscribed.length, 0);
  assert.equal(env.ftx.snapshot().enabled, false);
  const none = makeFtx({ audio: fakeAudio(false) });
  assert.equal(none.ftx.enable(true), false);
  assert.equal(none.audio.subscribed.length, 0);
  assert.equal(none.ftx.snapshot().available, false);
  env.ftx.enable(true);
  assert.equal(typeof env.audio.subscribed[0].onPcm, "function");
  env.ftx.enable(false);
  assert.equal(env.audio.unsubscribed, 1);
  assert.deepEqual(env.ftx.snapshot().decodes, []);
});

test("a slot that is not fully received is skipped, not decoded", () => {
  const env = makeFtx({ start: SLOT_START + 5000 });
  env.ftx.enable(true);
  stream(env, Buffer.alloc(SAMPLE_RATE * 2 * 10), 10);
  env.clock.time = SLOT_START + SLOT_MS;
  env.ftx.tick();
  assert.equal(env.factory.made.length, 0);
  assert.equal(env.ftx.snapshot().stats.skipped, 1);
});

test("bounded queue: while the worker is busy one slot waits and older ones are dropped", () => {
  const env = makeFtx();
  env.ftx.enable(true);
  const silence = Buffer.alloc(SAMPLE_RATE * 2 * 45);
  stream(env, silence, 45);
  env.clock.time = SLOT_START + 4 * SLOT_MS;
  env.ftx.tick();
  const [worker] = env.factory.made;
  assert.equal(env.factory.made.length, 1);
  assert.equal(worker.posted.length, 1);
  assert.equal(worker.posted[0].samples.length, SLOT_SAMPLES);
  let view = env.ftx.snapshot();
  assert.equal(view.stats.queued, 1);
  assert.equal(view.stats.dropped, 1);
  assert.equal(view.stats.busy, true);
  worker.reply(0, [{ text: "CQ TEST", frequencyHz: 1000, dtSeconds: 0.2, snrDb: -10 }]);
  assert.equal(worker.posted.length, 2);
  worker.reply(1, []);
  view = env.ftx.snapshot();
  assert.equal(view.stats.busy, false);
  assert.equal(view.stats.queued, 0);
  assert.equal(view.decodes[0].message, "CQ TEST");
});

test("a decode that overruns its watchdog is abandoned and the worker is replaced", () => {
  const env = makeFtx();
  env.ftx.enable(true);
  stream(env, Buffer.alloc(SAMPLE_RATE * 2 * 16), 16);
  env.clock.time = SLOT_START + SLOT_MS;
  env.ftx.tick();
  const [first] = env.factory.made;
  assert.equal(env.ftx.snapshot().stats.busy, true);
  const timer = env.clock.timers.filter(item => !item.cancelled).pop();
  timer.fn();
  assert.equal(first.terminated, true);
  const view = env.ftx.snapshot();
  assert.equal(view.stats.busy, false);
  assert.equal(view.stats.dropped, 1);
  first.reply(0, [{ text: "LATE", frequencyHz: 1000, dtSeconds: 0, snrDb: 0 }]);
  assert.deepEqual(env.ftx.snapshot().decodes, []);
});

test("capture tap: the PCM output is only requested for PCM subscribers and restarts a running capture once", () => {
  assert.ok(!remoteAudio.captureArgs("hw:1", "linux").join(" ").includes("pipe:3"));
  const args = remoteAudio.captureArgs("hw:1", "linux", { pcm: true }).join(" ");
  assert.match(args, /-ar 12000 -f s16le pipe:3$/);
  const events = [];
  let params;
  const capture = { running: true, pcm: false, start: () => events.push("start"), stop: () => { events.push("stop"); capture.running = false; } };
  const service = remoteAudio.createAudio({ input: "hw:1", output: "", platform: "linux", createCapture: given => { params = given; return capture; } });
  service.subscribe({ onPacket() {} });
  capture.running = true;
  const pcm = [];
  service.subscribe({ onPcm: chunk => pcm.push(chunk) });
  assert.deepEqual(events, ["start", "stop", "start"]);
  assert.equal(params.wantsPcm(), true);
  params.onPcm(Buffer.from([1, 2]));
  assert.equal(pcm.length, 1);
});

async function withAgent(audio, run) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-ftxagent-"));
  const agent = createRemoteAgent({ configDir, port: 0, rigctldPort: 1, reconnectMs: 5000, pollMs: 5000, audioService: audio });
  const { port } = await agent.start();
  const call = (method, route, token, body) => new Promise((resolve, reject) => {
    const payload = body === undefined ? "" : JSON.stringify(body);
    const request = http.request({
      host: "127.0.0.1", port, path: route, method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}) }
    }, response => {
      let text = "";
      response.on("data", chunk => { text += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null }));
    });
    request.on("error", reject);
    request.end(payload);
  });
  try { await run({ agent, call }); }
  finally { await agent.close(); fs.rmSync(configDir, { recursive: true, force: true }); }
}

test("the decoder is found only through RADICODEX_WSJTX_BIN, PATH or %ProgramFiles%\\wsjtx\\bin", { skip: process.platform !== "win32" }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ftx-pf-"));
  const saved = { ...process.env };
  t.after(() => { for (const key of ["ProgramFiles", "PATH", "RADICODEX_WSJTX_BIN"]) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } fs.rmSync(dir, { recursive: true, force: true }); });
  delete process.env.RADICODEX_WSJTX_BIN;
  process.env.PATH = "";
  process.env.ProgramFiles = dir;
  assert.equal(findDecoder("ftx-test-tool"), null);
  fs.mkdirSync(path.join(dir, "wsjtx", "bin"), { recursive: true });
  fs.writeFileSync(path.join(dir, "wsjtx", "bin", "ftx-test-tool.exe"), "");
  assert.equal(findDecoder("ftx-test-tool"), path.join(dir, "wsjtx", "bin", "ftx-test-tool.exe"));
  delete process.env.ProgramFiles;
  assert.equal(findDecoder("ftx-test-tool"), null);
});

test("GET and POST /api/ftx need the token, the owner switches decoding and it is off by default", async () => {
  const audio = fakeAudio(true);
  audio.tx = false;
  audio.close = () => {};
  await withAgent(audio, async ({ agent, call }) => {
    assert.equal((await call("GET", "/api/ftx", "")).status, 401);
    assert.equal((await call("POST", "/api/ftx", "", { enabled: true })).status, 401);
    const off = await call("GET", "/api/ftx", agent.token);
    assert.equal(off.status, 200);
    assert.equal(off.body.enabled, false);
    assert.deepEqual(off.body.decodes, []);
    assert.equal(audio.subscribed.length, 0);
    assert.equal((await call("POST", "/api/ftx", agent.token, { enabled: "yes" })).status, 400);
    const on = await call("POST", "/api/ftx", agent.token, { enabled: true });
    assert.equal(on.status, 200);
    assert.equal(on.body.enabled, true);
    assert.equal(audio.subscribed.length, 1);
    assert.equal((await call("POST", "/api/ftx", agent.token, { enabled: false })).body.enabled, false);
    assert.equal(audio.unsubscribed, 1);
  });
});

test("enabling FT8 is refused when the agent has no RX audio", async () => {
  const audio = fakeAudio(false);
  audio.tx = false;
  audio.close = () => {};
  await withAgent(audio, async ({ agent, call }) => {
    const refused = await call("POST", "/api/ftx", agent.token, { enabled: true });
    assert.equal(refused.status, 503);
    assert.equal((await call("GET", "/api/ftx", agent.token)).body.available, false);
  });
});

test("the decoder and its list have no path to PTT, no reply button and no auto-sequence", () => {
  for (const name of ["remote-ftx.cjs", "remote-ftx-ui.js"]) {
    const code = read(name).replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(code, /ptt|setPtt|\bcmd\b|api\/cmd|rigctld|encodeFt8|ft8Waveform|txWrite|reply|answer|respond/i, name);
  }
  const html = read("remote.html");
  const section = html.slice(html.lastIndexOf("<button", html.indexOf('id="ftx-toggle"')), html.indexOf('id="panel-dx"'));
  // The toggle and the single operator-driven transmit button; the others start listening, tune to a spot or open the log.
  assert.deepEqual(section.match(/<button[^>]*>/g).map(tag => /(?:id|class)="([^"]+)"/.exec(tag)[1]), ["ftx-toggle", "fall-start", "map-tune", "map-log", "ftx-tx", "ftx-log"]);
  // What writes the messages of a contact can neither send them nor press the transmit button.
  assert.doesNotMatch(read("remote-ftx-qso.js").replace(/\/\/.*$/gm, ""), /\bapi\(|fetch\(|ftx-tx"|\.click\(|ptt/i);
});

test("console helper: status texts and mounted list rendering", async () => {
  assert.match(ui.statusText({ available: false }), /no disponible/);
  assert.equal(ui.statusText({ available: true, enabled: false }), "FT8 apagado.");
  assert.match(ui.statusText({ available: true, enabled: true, stats: { slots: 0 } }), /esperando/);
  assert.equal(ui.statusText({ available: true, enabled: true, stats: { slots: 2 } }), "FT8 activo: escuchando.");
  assert.equal(ui.clock("2026-11-23T14:00:15.000Z"), "14:00:15");
  const ids = ["ftx-toggle", "ftx-status", "ftx-list", "ftx-slots", "ftx-dropped"];
  const nodes = Object.fromEntries(ids.map(id => [id, { textContent: "", attrs: {}, listeners: {}, children: [], setAttribute(name, value) { this.attrs[name] = value; }, addEventListener(type, fn) { this.listeners[type] = fn; }, replaceChildren(...items) { this.children = items; } }]));
  const doc = {
    getElementById: id => nodes[id],
    createElement: tag => ({ tag, textContent: "", children: [], append(...items) { this.children.push(...items); } })
  };
  const calls = [];
  const info = { enabled: true, available: true, stats: { slots: 1, dropped: 1, skipped: 1 }, decodes: [{ utc: "2026-11-23T14:00:15.000Z", snr: -7, dt: 0.2, hz: 1500, message: "CQ EA1ABC IN80" }] };
  const api = async (route, options) => { calls.push([route, options && options.body]); return { ...info, enabled: options ? JSON.parse(options.body).enabled : false }; };
  const mounted = ui.mount({ doc, api, notify() {} });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(nodes["ftx-toggle"].textContent, "Activar FT8");
    await mounted.flip();
    assert.deepEqual(calls[1], ["api/ftx", JSON.stringify({ enabled: true })]);
    assert.equal(nodes["ftx-toggle"].attrs["aria-pressed"], "true");
    assert.equal(nodes["ftx-slots"].textContent, "1");
    assert.equal(nodes["ftx-dropped"].textContent, "2");
    assert.deepEqual(nodes["ftx-list"].children[0].children.map(cell => cell.textContent), ["14:00:15", "-7", "0.2", "1500", "CQ EA1ABC IN80"]);
  } finally { clearInterval(mounted.state.timer); }
});

test("clock warning: shown only when the median |DT| of recent decodes is above 1 s, with no correction", () => {
  const rows = dts => dts.map(dt => ({ utc: "2026-11-23T14:00:15.000Z", snr: -7, dt, hz: 1500, message: "CQ EA1ABC IN80" }));
  assert.equal(ui.clockWarning(rows([-1.2, -1.7, -1.4, -1.5, 0.2])), ui.CLOCK_WARNING);
  assert.equal(ui.clockWarning(rows([0.2, -0.1, 0.3, -1.6, 1.3])), "");
  assert.equal(ui.clockWarning(rows([-1.5, -1.6])), "");
  assert.equal(ui.clockWarning(rows([1, -1, 1])), "");
  assert.equal(ui.clockWarning([]), "");
  assert.ok(Math.abs(ui.medianAbsDt(rows([-1.2, -1.6, 0.4, 2])) - 1.4) < 1e-9);
  // Only the 20 most recent decodes (list is newest first) count.
  assert.equal(ui.clockWarning(rows([...new Array(20).fill(0.1), ...new Array(30).fill(-1.5)])), "");
  const nodes = {};
  for (const id of ["ftx-toggle", "ftx-status", "ftx-list", "ftx-clock-warning"]) {
    nodes[id] = { textContent: "", hidden: true, setAttribute() {}, addEventListener() {}, replaceChildren() {} };
  }
  const doc = { getElementById: id => nodes[id], querySelectorAll: () => [], createElement: () => ({ textContent: "", children: [], append(...items) { this.children.push(...items); } }) };
  const mounted = ui.mount({ doc, api: async () => ({ enabled: true, available: true, stats: {}, decodes: rows([-1.5, -1.6, -1.2]) }), notify() {} });
  try {
    mounted.render({ enabled: true, available: true, stats: {}, decodes: rows([-1.5, -1.6, -1.2]) });
    assert.equal(nodes["ftx-clock-warning"].hidden, false);
    assert.equal(nodes["ftx-clock-warning"].textContent, ui.CLOCK_WARNING);
    mounted.render({ enabled: true, available: true, stats: {}, decodes: rows([0.1, 0.2, -0.3]) });
    assert.equal(nodes["ftx-clock-warning"].hidden, true);
    assert.equal(nodes["ftx-clock-warning"].textContent, "");
  } finally { clearInterval(mounted.state.timer); }
  assert.match(read("remote.html"), /id="ftx-clock-warning"/);
  const row = require("../ui-translations.js").find(item => item[0] === ui.CLOCK_WARNING);
  assert.ok(row && row.length === 4 && row.every(text => text.length > 20));
});

test("transmit request: exact body, uppercase message validated by the encoder, one slot of the requested parity", () => {
  const tx = require("../remote-ftx-tx.cjs");
  const good = { mode: "FT8", message: "cq  ea1abc in80", slot: "odd", audioHz: 1500 };
  assert.deepEqual(tx.parseRequest(good), { mode: "FT8", message: "CQ EA1ABC IN80", slot: "odd", audioHz: 1500 });
  assert.throws(() => tx.parseRequest({ ...good, message: "hello there general" }), { message: "Mensaje FT8 no válido", status: 400 });
  for (const bad of [null, [], { ...good, extra: 1 }, { ...good, mode: "JT65" }, { ...good, slot: "now" }, { ...good, audioHz: 199 }, { ...good, audioHz: 3001 }, { ...good, audioHz: "1500" }]) {
    assert.throws(() => tx.parseRequest(bad), { status: 400 });
  }
  const base = 1_900_000_020_000; // multiple of 30 s: an even FT8 slot starts here
  assert.equal(tx.nextSlotStart(base + 3000, "FT8", "even"), base + 30_000);
  assert.equal(tx.nextSlotStart(base + 3000, "FT8", "odd"), base + 15_000);
  assert.equal(tx.nextSlotStart(base + 15_000, "FT8", "odd"), base + 45_000);
  assert.equal(tx.nextSlotStart(base + 3000, "FT4", "odd"), base + 7500);
  const out = tx.renderPcm("FT4", "CQ EA1ABC IN80", 1500);
  assert.equal(out.pcm.length - out.lead, 60_480 * 2);
});

test("console transmit button: one POST per click, enabled only with tx.allowed and tx.voice, 400 text shown", async () => {
  const make = () => ({ textContent: "", value: "", disabled: false, attrs: {}, listeners: {}, children: [], setAttribute(name, value) { this.attrs[name] = value; }, addEventListener(type, fn) { this.listeners[type] = fn; }, replaceChildren(...items) { this.children = items; }, options: [], selectedOptions: [] });
  const nodes = Object.fromEntries(["ftx-toggle", "ftx-status", "ftx-list", "ftx-mode", "ftx-tx", "ftx-tx-message", "ftx-tx-slot", "ftx-tx-hz"].map(id => [id, make()]));
  nodes["ftx-mode"].value = "ft8";
  nodes["ftx-tx-message"].value = "CQ EA1ABC IN80";
  nodes["ftx-tx-slot"].value = "odd";
  nodes["ftx-tx-hz"].value = "1200";
  const doc = { getElementById: id => nodes[id], querySelectorAll: () => [], createElement: () => ({ textContent: "", children: [], append(...items) { this.children.push(...items); } }) };
  const calls = [];
  const notes = [];
  let fail = null;
  let allowed = false;
  const api = async (route, options) => {
    if (route === "api/ftx/tx") { calls.push([route, options.method, JSON.parse(options.body)]); if (fail) throw fail; return { ok: true }; }
    return { enabled: false, available: true, stats: {}, decodes: [] };
  };
  const mounted = ui.mount({ doc, api, notify: text => notes.push(text), canTransmit: () => allowed });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(nodes["ftx-tx"].disabled, true);
    await mounted.transmit();
    assert.equal(calls.length, 0);
    allowed = true;
    mounted.render(mounted.state.info);
    assert.equal(nodes["ftx-tx"].disabled, false);
    nodes["ftx-mode"].value = "q65";
    mounted.render(mounted.state.info);
    assert.equal(nodes["ftx-tx"].disabled, true);
    nodes["ftx-mode"].value = "ft8";
    mounted.render(mounted.state.info);
    await mounted.transmit();
    assert.deepEqual(calls, [["api/ftx/tx", "POST", { mode: "FT8", message: "CQ EA1ABC IN80", slot: "odd", audioHz: 1200 }]]);
    fail = Object.assign(new Error("Mensaje FT8 no válido"), { status: 400 });
    await mounted.transmit();
    assert.equal(notes.at(-1), "Mensaje FT8 no válido");
    nodes["ftx-tx-message"].value = "  ";
    await mounted.transmit();
    assert.equal(calls.length, 2);
    assert.equal(notes.at(-1), ui.TX_INVALID);
  } finally { clearInterval(mounted.state.timer); }
  const rows = require("../ui-translations.js");
  for (const key of ["Transmitir en la próxima ventana", "Mensaje FT8 no válido"]) assert.ok(rows.find(item => item[0] === key && item.length === 4), key);
  assert.match(read("remote-ui.js"), /RemoteFtxUI\.mount\(\{[^}]*canTransmit: \(\) => Boolean\(audio\.on && Core\.digitalTx\(/);
});

test("console transmit button: without control it stays clickable (the send claims it) and any other refusal is shown next to it", async () => {
  const make = () => ({ textContent: "", value: "", disabled: false, hidden: true, attrs: {}, listeners: {}, children: [], setAttribute(name, value) { this.attrs[name] = value; }, addEventListener(type, fn) { this.listeners[type] = fn; }, replaceChildren(...items) { this.children = items; }, options: [], selectedOptions: [] });
  const nodes = Object.fromEntries(["ftx-toggle", "ftx-status", "ftx-list", "ftx-mode", "ftx-tx", "ftx-tx-message", "ftx-tx-slot", "ftx-tx-hz", "ftx-tx-reason"].map(id => [id, make()]));
  nodes["ftx-mode"].value = "ft8";
  nodes["ftx-tx-message"].value = "CQ EA1ABC IN80";
  const doc = { getElementById: id => nodes[id], querySelectorAll: () => [], createElement: () => ({ textContent: "", children: [], append(...items) { this.children.push(...items); } }) };
  const calls = [];
  const api = async (route, options) => {
    if (route === "api/ftx/tx") { calls.push(route); return { ok: true }; }
    return { enabled: false, available: true, stats: {}, decodes: [] };
  };
  let reason = "Hace falta ser el cliente activo con el control.";
  const mounted = ui.mount({ doc, api, notify() {}, canTransmit: () => false, txReason: () => reason });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(nodes["ftx-tx"].disabled, false, "no control yet: the click takes it");
    assert.equal(nodes["ftx-tx-reason"].hidden, true);
    await mounted.transmit();
    assert.deepEqual(calls, ["api/ftx/tx"]);
    reason = "Sin permiso para transmitir.";
    mounted.render(mounted.state.info);
    assert.equal(nodes["ftx-tx"].disabled, true);
    assert.equal(nodes["ftx-tx-reason"].textContent, "Sin permiso para transmitir.");
    assert.equal(nodes["ftx-tx-reason"].hidden, false);
    await mounted.transmit();
    assert.equal(calls.length, 1);
  } finally { clearInterval(mounted.state.timer); }
  assert.match(read("remote-ui.js"), /RemoteFtxUI\.mount\(\{[^}]*txReason: \(\) =>/);
  assert.match(read("remote.html"), /id="ftx-tx-reason"/);
});

test("registration: static route, service worker, page, translations and build lists", () => {
  assert.match(read("remote-agent.cjs"), /"\/remote-ftx-ui\.js"/);
  assert.match(read("remote-agent.cjs"), /GET \/api\/ftx/);
  assert.match(read("remote-sw.js"), /remote-ftx-ui\.js/);
  assert.match(read("remote.html"), /<script src="remote-ftx-ui\.js" defer>/);
  assert.match(read("remote-ui.js"), /RemoteFtxUI\.mount/);
  assert.match(read("package.json"), /tests\/remote-ftx\.test\.cjs/);
  assert.match(read("package.json"), /node --check remote-ftx\.cjs && node --check remote-ftx-ui\.js/);
  assert.match(read(".github/workflows/remote-station.yml"), /tests\/remote-ftx\.test\.cjs/);
  const installers = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  for (const name of ["remote-ftx.cjs", "remote-ftx-ui.js", "ftx-core.js", "ftx-ldpc174.json"]) assert.match(installers, new RegExp(name.replace(".", "\\.")));
  const rows = require("../ui-translations.js");
  for (const key of ["FT8 (solo recepcion)", "Activar FT8", "Detener FT8", "FT8 apagado.", "FT4: todavia no disponible.", "Sin decodificaciones FT8 todavia.", "Mensaje"]) {
    const row = rows.find(item => item[0] === key);
    assert.ok(row && row.length === 4, key);
  }
});

test("WSJT-X CLI output keeps weak-signal messages and audio frequency", () => {
  const { parseDecoderOutput } = require("../remote-ftx.cjs");
  const jt9 = "1200 -10  0.1 1500 :  K1ABC W9XYZ EN37                      q3 \r\n<DecodeFinished> 0 1 0";
  assert.deepEqual(parseDecoderOutput(jt9, "q65"), [
    { snrDb: -10, dtSeconds: 0.1, frequencyHz: 1500, text: "K1ABC W9XYZ EN37" }
  ]);
  assert.deepEqual(parseDecoderOutput("1200 -12 0.2 0.001500 0 K1JT FN20 37", "wspr"), [
    { snrDb: -12, dtSeconds: 0.2, frequencyHz: 1500, text: "K1JT FN20 37" }
  ]);
});

test("FT2 is sent in its own slot and read back by the receiver", () => {
  const core = require("../ftx-core.js"), tx = require("../remote-ftx-tx.cjs");
  const request = tx.parseRequest({ mode: "FT2", message: "cq ea5xxx im98", slot: "odd", audioHz: 1200 });
  const base = Date.UTC(2026, 0, 1);
  assert.equal(tx.nextSlotStart(base + 10, "FT2", "odd"), base + 3_750);
  assert.ok(tx.maxKeyedMs("FT2") < 3_750, "the radio is back in receive before the next slot");
  assert.equal(tx.toneSchedule("FT2", request.message, 1200), null);
  const { pcm } = tx.renderPcm("FT2", request.message, 1200);
  const samples = new Float32Array(45_000);
  for (let i = 0; i < pcm.length / 2; i += 1) samples[i] = pcm.readInt16LE(i * 2) / 32768;
  const [heard] = core.decodeFtx("ft2", samples, { ldpc: core.loadLdpc() });
  assert.equal(heard.text, "CQ EA5XXX IM98");
  assert.ok(Math.abs(heard.dtSeconds) < 0.05 && Math.abs(heard.frequencyHz - 1200) < 3);
});

test("WSPR is decoded without WSJT-X: two weak stations in noise, and nothing in noise alone", () => {
  const { encodeWspr } = require("../remote-wspr.cjs"), { decodeWspr, unpack } = require("../remote-wspr-decode.cjs");
  let seed = 7;
  const uniform = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 0.5) / 2 ** 32; };
  const noise = Float32Array.from({ length: 1_440_000 }, () => 0.05 * Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()));
  assert.deepEqual(decodeWspr(noise), []);
  const add = (text, hz, snr, seconds) => { const gain = Math.sqrt(2 * 0.0025 * (2500 / 6000) * 10 ** (snr / 10)); encodeWspr(text, hz).forEach((value, i) => { noise[i + Math.round(seconds * 12_000)] += gain * value; }); };
  add("EA5XXX IM98 37", 1450, -20, 1);
  add("K1ABC FN42 33", 1530, -24, 1.6);
  const found = decodeWspr(noise);
  assert.deepEqual(found.map(item => item.text).sort(), ["EA5XXX IM98 37", "K1ABC FN42 33"]);
  const own = found.find(item => item.text.startsWith("EA5XXX"));
  assert.ok(Math.abs(own.snrDb + 20) < 2 && Math.abs(own.dtSeconds) < 0.3 && Math.abs(own.frequencyHz - 1452.2) < 1);
  assert.equal(unpack(new Uint8Array(50).fill(1)), null);
});

test("the quick buttons change mode while receiving, with one order", async () => {
  const { mount } = require("../remote-ftx-ui.js");
  const make = extra => ({ dataset: {}, attrs: {}, listeners: {}, options: [], selectedOptions: [], setAttribute(name, value) { this.attrs[name] = value; }, addEventListener(type, fn) { this.listeners[type] = fn; }, replaceChildren() {}, append() {}, ...extra });
  const quick = ["ft8", "ft4", "ft2", "wspr"].map(ftx => make({ dataset: { ftx } }));
  const nodes = { "ftx-toggle": make(), "ftx-status": make(), "ftx-list": make(), "ftx-mode": make({ value: "ft8" }) };
  const doc = { getElementById: id => nodes[id] ?? null, querySelectorAll: () => quick, createElement: () => make() };
  let info = { enabled: true, available: true, controlAllowed: true, mode: "ft8", modes: { ft8: true, ft4: true, ft2: true, wspr: false }, decodes: [] };
  const sent = [], chosen = [];
  const mounted = mount({ doc, notify() {}, onMode: mode => chosen.push(mode), api: async (path, options) => { if (options) { const body = JSON.parse(options.body); sent.push(body); info = { ...info, ...body }; } return info; } });
  try {
    await mounted.poll();
    assert.deepEqual(quick.map(button => button.disabled), [false, false, false, true]);
    await quick[2].listeners.click();
    assert.deepEqual(sent, [{ enabled: true, mode: "ft2" }]);
    assert.deepEqual([chosen, nodes["ftx-mode"].value, quick[2].attrs["aria-pressed"]], [["ft2"], "ft2", "true"]);
  } finally { clearInterval(mounted.state.timer); }
});
