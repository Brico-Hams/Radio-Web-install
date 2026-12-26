const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../remote-audio-core.js");
const { createJitterBuffer } = require("../remote-audio-worklet.js");
const { deviceNames } = require("../remoto-ui.js");

test("buildFrame/parseFrame hacen ida y vuelta con secuencia big-endian", () => {
  const frame = core.buildFrame(core.TYPE_TX, 0x01020304, new Uint8Array([9, 8, 7]));
  assert.deepEqual([...frame], [2, 1, 2, 3, 4, 9, 8, 7]);
  const parsed = core.parseFrame(frame);
  assert.equal(parsed.type, 2);
  assert.equal(parsed.seq, 0x01020304);
  assert.deepEqual([...parsed.packet], [9, 8, 7]);
  assert.equal(core.parseFrame(core.buildFrame(1, 0xffffffff, [1])).seq, 0xffffffff);
});

test("parseFrame rechaza tipos desconocidos, vacios y mensajes de mas de 4 KB", () => {
  assert.equal(core.parseFrame(new Uint8Array([1, 0, 0, 0, 1])), null);
  assert.equal(core.parseFrame(new Uint8Array([7, 0, 0, 0, 1, 5])), null);
  assert.equal(core.parseFrame(new Uint8Array(4097).fill(1)), null);
  assert.notEqual(core.parseFrame(new Uint8Array([1, 0, 0, 0, 1, 5]).buffer), null);
});

test("passbandHz: 6 kHz en AM/FM y 4 kHz en el resto", () => {
  for (const mode of ["AM", "FM", "WFM", "PKTFM"]) assert.equal(core.passbandHz(mode), 6000);
  for (const mode of ["USB", "LSB", "CW", "CWR", "PKTUSB", "RTTY", "", null]) assert.equal(core.passbandHz(mode), 4000);
});

test("rmsToPercent acota dBFS a 0-100", () => {
  assert.equal(core.rmsToPercent(-60), 0);
  assert.equal(core.rmsToPercent(-30), 50);
  assert.equal(core.rmsToPercent(0), 100);
  assert.equal(core.rmsToPercent(12), 100);
  assert.equal(core.rmsToPercent(-Infinity), 0);
});

const ramp = (start, length) => Float32Array.from({ length }, (_, index) => start + index);

test("jitter: silencio hasta llenar el objetivo de 80 ms y luego audio en orden", () => {
  const jitter = createJitterBuffer({ sampleRate: 48000, targetMs: 80, maxMs: 300 });
  const out = new Float32Array(128);
  jitter.push(ramp(1, 960));
  assert.equal(jitter.pull(out), false);
  assert.ok(out.every(value => value === 0));
  for (let index = 0; index < 3; index++) jitter.push(ramp(1, 960));
  assert.equal(jitter.depthMs(), 80);
  assert.equal(jitter.pull(out), true);
  assert.equal(out[0], 1);
  assert.equal(out[127], 128);
});

test("jitter: underrun rellena con silencio y vuelve a cebar", () => {
  const jitter = createJitterBuffer({ sampleRate: 48000, targetMs: 20, maxMs: 300 });
  jitter.push(ramp(1, 960));
  const out = new Float32Array(1000);
  assert.equal(jitter.pull(out), true);
  assert.equal(out[959], 960);
  assert.equal(out[960], 0);
  jitter.push(ramp(1, 100));
  assert.equal(jitter.pull(new Float32Array(100)), false);
});

test("voice output ramps after priming, at an underrun, and after discarding old samples", () => {
  const buffer = createJitterBuffer({ sampleRate: 1000, targetMs: 4, maxMs: 6, rampMs: 2 });
  const out = new Float32Array(6);
  buffer.push(Float32Array.of(1, 1, 1, 1));
  assert.equal(buffer.pull(out), true);
  assert.deepEqual([...out], [0, 0.5, 0.5, 0, 0, 0]);
  buffer.push(new Float32Array(6).fill(1));
  buffer.pull(new Float32Array(2));
  buffer.push(new Float32Array(6).fill(-1));
  buffer.pull(out);
  assert.deepEqual([...out], [0.5, -0.25, -1, -1, -1, -1]);
  assert.equal(buffer.gaps(), 1);
  assert.equal(buffer.droppedSamples(), 4);
  assert.equal(buffer.pull(out), false);
  assert.deepEqual([...out], [-0.5, 0, 0, 0, 0, 0]);
});

test("jitter: cuenta cada corte una sola vez y no cuenta el cebado inicial", () => {
  const jitter = createJitterBuffer({ sampleRate: 48000, targetMs: 20, maxMs: 300 });
  const block = () => jitter.pull(new Float32Array(960));
  assert.equal(block(), false);
  assert.equal(jitter.gaps(), 0);
  jitter.push(ramp(1, 960));
  assert.equal(block(), true);
  assert.equal(jitter.gaps(), 0);
  // Three silent blocks in a row are one gap.
  for (let index = 0; index < 3; index++) assert.equal(block(), false);
  assert.equal(jitter.gaps(), 1);
  jitter.push(ramp(1, 960));
  jitter.push(ramp(1, 480));
  assert.equal(block(), true);
  assert.equal(block(), true);
  assert.equal(jitter.gaps(), 2);
});

test("la reserva de la consola aguanta un retraso de 110 ms en bloques de 40 ms sin cortes ni descartes", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  const [, targetMs, maxMs] = /"radio-rx".*processorOptions: \{ targetMs: (\d+), maxMs: (\d+) \}/.exec(source).map(Number);
  // Two 20 ms packets every 40 ms, like the FTX-1. Once a second a block is 110 ms late and, as in TCP, holds back the next ones.
  const play = options => {
    const jitter = createJitterBuffer({ sampleRate: 48000, ...options });
    const arrivals = [];
    let previous = 0;
    for (let block = 0; block < 250; block++) {
      previous = Math.max(previous, block * 40 + (block % 25 === 24 ? 110 : 5));
      arrivals.push(previous, previous);
    }
    let next = 0;
    for (let time = 0; time < arrivals.at(-1); time += 128 / 48) {
      while (next < arrivals.length && arrivals[next] <= time) { jitter.push(new Float32Array(960)); next++; }
      jitter.pull(new Float32Array(128));
    }
    return { gaps: jitter.gaps(), dropped: jitter.droppedSamples() };
  };
  assert.deepEqual(play({ targetMs, maxMs }), { gaps: 0, dropped: 0 });
  assert.deepEqual(play({}), { gaps: 0, dropped: 0 });
  assert.ok(play({ targetMs: 80, maxMs }).gaps > 0);
});

test("la consola muestra bufer, cortes y audio descartado, traducidos", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const source = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  // The worklet only runs in a browser: give its processor the few globals it needs.
  const posted = [];
  let Processor;
  class Base { constructor() { this.port = { postMessage: value => posted.push(value) }; } }
  new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", source("remote-audio-worklet.js"))(
    Base, (name, type) => { if (name === "radio-rx") Processor = type; }, 48000);
  const processor = new Processor({ processorOptions: { targetMs: 20, maxMs: 300 } });
  processor.port.onmessage({ data: { pcm: new Float32Array(20 * 960) } });
  for (let index = 0; index < 200; index++) processor.process([], [[new Float32Array(128)]]);
  assert.deepEqual(posted.at(-1), { depthMs: 0, gaps: 1, droppedMs: 100 });
  const text = "Búfer de audio: {0} ms, cortes: {1}, descartado: {2} ms";
  const entry = require("../ui-translations.js").find(item => item[0] === text);
  assert.ok(entry && entry.length >= 4 && entry.every(item => ["{0}", "{1}", "{2}"].every(mark => item.includes(mark))));
  assert.ok(source("remote-ui.js").includes("`Búfer de audio: ${event.data.depthMs} ms, cortes: ${event.data.gaps}, descartado: ${event.data.droppedMs} ms`"));
});

test("jitter: al desbordar 300 ms descarta lo mas antiguo", () => {
  const jitter = createJitterBuffer({ sampleRate: 48000, targetMs: 80, maxMs: 300 });
  for (let index = 0; index < 20; index++) jitter.push(ramp(index * 960, 960));
  assert.equal(jitter.depthMs(), 300);
  assert.equal(jitter.droppedSamples(), 5 * 960);
  const out = new Float32Array(4);
  jitter.pull(out);
  assert.equal(out[0], 5 * 960);
});

test("deviceNames acepta cadenas y objetos, quita duplicados y conserva el guardado", () => {
  assert.deepEqual(deviceNames(["USB Audio Device", { name: "Mic" }, "USB Audio Device", 5, null], ""), ["USB Audio Device", "Mic"]);
  assert.deepEqual(deviceNames(undefined, "Guardado"), ["Guardado"]);
  assert.deepEqual(deviceNames([], ""), []);
});

// ---- task 5: one window per page, one number per key press ----
const fakeRandom = fill => ({ getRandomValues: bytes => bytes.fill(fill) });

test("task 5: la ventana tiene 32 hex en memoria y la pulsacion solo crece", () => {
  const presses = core.createPressWindow(fakeRandom(0xab));
  assert.match(presses.id, /^[0-9a-f]{32}$/);
  assert.equal(presses.key(), null, "sin pulsar no hay clave");
  assert.equal(presses.next(), 1);
  assert.equal(presses.next(), 2);
  assert.deepEqual(presses.key(), { window: presses.id, press: 2 });
  const other = core.createPressWindow({ getRandomValues: bytes => require("node:crypto").getRandomValues(bytes) });
  assert.notEqual(other.id, core.createPressWindow({ getRandomValues: bytes => require("node:crypto").getRandomValues(bytes) }).id);
});

test("task 5: la pulsacion no pasa de uint32", () => {
  const presses = core.createPressWindow(fakeRandom(1));
  for (let i = 0; i < 3; i++) presses.next();
  assert.throws(() => core.buildPressFrame(0, 1, [1]), RangeError);
  assert.throws(() => core.buildPressFrame(core.MAX_PRESS + 1, 1, [1]), RangeError);
  assert.equal(core.parsePressFrame(core.buildPressFrame(core.MAX_PRESS, 7, [5])).press, core.MAX_PRESS);
});

test("task 5: trama tipo 3 con pulsacion y secuencia big-endian, y tipo 2 no se lee como 3", () => {
  const frame = core.buildPressFrame(0x0a0b0c0d, 0x01020304, new Uint8Array([9, 8]));
  assert.deepEqual([...frame], [3, 10, 11, 12, 13, 1, 2, 3, 4, 9, 8]);
  const parsed = core.parsePressFrame(frame);
  assert.equal(parsed.type, core.TYPE_TX_PRESS);
  assert.equal(parsed.press, 0x0a0b0c0d);
  assert.equal(parsed.seq, 0x01020304);
  assert.deepEqual([...parsed.packet], [9, 8]);
  assert.equal(core.parsePressFrame(core.buildFrame(core.TYPE_TX, 1, [1, 2, 3, 4, 5])), null);
  assert.equal(core.parsePressFrame(new Uint8Array([3, 0, 0, 0, 0, 0, 0, 0, 1, 5])), null, "pulsacion 0");
  assert.equal(core.parsePressFrame(new Uint8Array([3, 0, 0, 0, 1, 0, 0, 0, 1])), null, "sin audio");
  assert.equal(core.parseFrame(frame), null, "el lector antiguo no acepta el tipo 3");
});

test("task 5: la consola solo envia ventana y pulsacion con un agente v2", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  assert.match(source, /windowKeying = config\.keying === "window"/);
  assert.doesNotMatch(source, /sessionStorage\.setItem\([^)]*presses/, "la ventana no se guarda");
  assert.doesNotMatch(source, /localStorage\.setItem\([^)]*presses/, "la ventana no se guarda");
  for (const call of ['keyed({ cmd: "ptt", value: true })', 'keyed({ cmd: "ptt", value: false })', 'keyed({ cmd: "tune" })', 'keyed({ cmd: "cw"']) {
    assert.ok(source.includes(call), call);
  }
  // The latency probe stays unkeyed on purpose: it must never keep a press alive.
  assert.doesNotMatch(source, /api\("api\/heartbeat", \{ method: "POST", body: "\{\}" \}\)/, "los latidos llevan la pulsacion en v2");
  // Each press (button, VOX, tune, CW) takes a new number before its request.
  assert.equal((source.match(/nextPress\(\);/g) || []).length, 3);
});

// ---- task 5: microphone uplink ----
const helloOf = tx => ({ type: "hello", rx: {}, tx });
const VOICE_OK = helloOf({ allowed: true, codec: "opus", sampleRate: 48000, channels: 1, frameMs: 20, voice: true });

function fakeUplink(hello, { windowKeying = true, open = true } = {}) {
  const sent = [];
  const uplink = core.createUplink({ send: frame => sent.push(frame), ready: () => open && core.voiceTx(hello, windowKeying), windowKeying });
  return { uplink, sent };
}

test("task 5: voiceTx needs tx.allowed and, for a v2 station, tx.voice", () => {
  assert.equal(core.voiceTx(VOICE_OK, true), true);
  assert.equal(core.voiceTx(helloOf({ allowed: true, voice: false, voiceReason: "no audio output" }), true), false);
  assert.equal(core.voiceTx(helloOf({ allowed: true }), true), false, "v2 without voice");
  assert.equal(core.voiceTx(helloOf({ allowed: false, reason: "x", voice: true }), true), false);
  assert.equal(core.voiceTx(helloOf({ allowed: true }), false), true, "legacy hello has no voice field");
  assert.equal(core.voiceTx(helloOf({ allowed: true, voice: false }), false), false);
  assert.equal(core.voiceTx(null, true), false);
  assert.equal(core.voiceTx({ type: "hello", rx: {} }, true), false);
});

test("task 5: no frames are sent before PTT, while held yes, and none after release", () => {
  const { uplink, sent } = fakeUplink(VOICE_OK);
  assert.equal(uplink.push(new Uint8Array([1, 2])), false);
  assert.equal(sent.length, 0);
  uplink.start();
  assert.equal(uplink.push(new Uint8Array([1, 2])), true);
  assert.equal(uplink.push(new Uint8Array([3])), true);
  assert.equal(sent.length, 2);
  assert.deepEqual([...sent[0]], [1, 0, 0, 0, 0, 1, 2], "v2 uplink: type 1, 32-bit sequence, Opus packet");
  assert.deepEqual([...sent[1]], [1, 0, 0, 0, 1, 3]);
  uplink.stop();
  assert.equal(uplink.push(new Uint8Array([4])), false);
  assert.equal(sent.length, 2);
});

test("task 5: nothing is sent when hello tx.allowed is false or tx.voice is false", () => {
  for (const tx of [{ allowed: false, reason: "tx off" }, { allowed: true, voice: false }]) {
    const { uplink, sent } = fakeUplink(helloOf(tx));
    uplink.start();
    assert.equal(uplink.push(new Uint8Array([1])), false);
    assert.equal(sent.length, 0);
  }
});

test("task 5: a closed socket stops sending at once, even with PTT held", () => {
  let open = true;
  const sent = [];
  const uplink = core.createUplink({ send: frame => sent.push(frame), ready: () => open, windowKeying: true });
  uplink.start();
  assert.equal(uplink.push(new Uint8Array([1])), true);
  open = false;
  assert.equal(uplink.push(new Uint8Array([2])), false);
  assert.equal(sent.length, 1);
});

test("task 5: a legacy agent keeps the type 2 uplink frame", () => {
  const { uplink, sent } = fakeUplink(helloOf({ allowed: true }), { windowKeying: false });
  uplink.start();
  uplink.push(new Uint8Array([7]));
  assert.deepEqual([...sent[0]], [2, 0, 0, 0, 0, 7]);
});

test("task 5: oversized packets are dropped", () => {
  const { uplink, sent } = fakeUplink(VOICE_OK);
  uplink.start();
  assert.equal(uplink.push(new Uint8Array(core.MAX_MESSAGE)), false);
  assert.equal(sent.length, 0);
});

test("task 5: the console asks for the microphone only at PTT, without processing, and flags voice PTT", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  assert.match(source, /getUserMedia\(\{ audio: \{ echoCancellation: false, noiseSuppression: false, autoGainControl: false \} \}\)/);
  assert.equal((source.match(/getUserMedia\(/g) || []).length, 1, "a single microphone request");
  const bind = source.slice(source.indexOf("function bindAudio"), source.indexOf("// Speech processor"));
  assert.doesNotMatch(bind, /ensureMic\(/, "no microphone request on page or audio start");
  const down = source.slice(source.indexOf("async function pttDown"), source.indexOf("function pttSendOff"));
  assert.ok(down.indexOf("ensureMic()") > -1 && down.indexOf("ensureMic()") < down.indexOf("await command("), "microphone before keying");
  assert.match(down, /Core\.voiceTx\(audio\.hello, windowKeying\)/);
  assert.match(down, /\.voice = true/);
  assert.match(source, /audio\.uplink\.stop\(\)/);
  for (const text of ["Permitir micrófono", "Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.", "No se ha encontrado ningún micrófono.", "Transmitiendo"]) assert.ok(source.includes(`"${text}"`), text);
});

test("task 5: microphone copy is translated and the socket close releases a voice PTT", () => {
  const catalog = require("../ui-translations.js");
  for (const text of ["Permitir micrófono", "Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.", "No se ha encontrado ningún micrófono.", "Transmitiendo"]) {
    const row = catalog.find(item => item[0] === text);
    assert.ok(row && row.length === 4 && row.slice(1).every(value => value.trim()), text);
  }
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  const stop = source.slice(source.indexOf("function stopAudio"), source.indexOf("const txAllowed"));
  assert.match(stop, /view\.voicePtt[\s\S]*pttUp\(\)/);
});

test("remote TX v1: VOX can never be armed on a v2 station", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  const context = source.slice(source.indexOf("function voxContext"), source.indexOf("function onVoxChange"));
  assert.match(context, /transmit: !windowKeying && txAllowed\(\)/);
});

// Runs the real microphone / PTT functions of remote-ui.js against stubs; nothing here touches a browser or a radio.
function micHarness({ txActive = false, voicePtt = false } = {}) {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  const take = name => {
    const found = source.indexOf(`${name}(`);
    assert.ok(found >= 0, name);
    const start = source.slice(found - 6, found) === "async " ? found - 6 : found;
    const end = /\r?\n  }\r?\n/.exec(source.slice(start));
    return source.slice(start, start + end.index + end[0].length);
  };
  const body = ["function ensureMic", "function micLost", "function releaseMic", "function stopTx", "function noteTxWithdrawn"].map(take).join("\n");
  const calls = [];
  const notes = [];
  const notices = [];
  const tracks = [];
  const audio = { mic: null, txActive, uplink: { stop: () => calls.push("uplink-stop") }, ctx: { createMediaStreamSource: () => ({ connect() {}, disconnect() {} }) }, encoder: null, micFill: 0 };
  const view = { voicePtt, wantPtt: voicePtt, ptt: voicePtt, state: null };
  const nodes = [];
  const stubs = {
    audio, view, MIC_MUTE_GRACE_MS: 20, calls,
    navigator: { mediaDevices: { getUserMedia: async () => {
      calls.push("getUserMedia");
      const listeners = {};
      const track = { listeners, addEventListener: (type, fn) => { listeners[type] = fn; }, stop: () => calls.push("track-stop") };
      tracks.push(track);
      return { getAudioTracks: () => [track], getTracks: () => [track] };
    } } },
    AudioWorkletNode: function () { this.port = { postMessage: message => calls.push(`worklet:${JSON.stringify(message)}`) }; nodes.push(this); },
    vox: { isArmed: () => false, isKeyed: () => false, isPending: () => false },
    voxFeed() {}, sendMicBlock() {},
    audioNote: text => notes.push(text), notify: text => notices.push(text),
    pttUp: () => { calls.push("pttUp"); view.wantPtt = false; view.voicePtt = false; view.ptt = false; },
    $: () => ({ hidden: false }), renderGainReduction() {}, setMeter() {}
  };
  const names = Object.keys(stubs);
  const api = new Function(...names, `${body}\nreturn { ensureMic, micLost, stopTx, noteTxWithdrawn };`)(...names.map(name => stubs[name]));
  return { api, audio, view, calls, notes, notices, tracks };
}

test("a microphone track that ends during voice TX stops the frames, keys up and tells the operator", async () => {
  const h = micHarness({ txActive: true, voicePtt: true });
  await h.api.ensureMic();
  h.tracks[0].listeners.ended();
  assert.equal(h.audio.txActive, false, "frames stop at once");
  assert.equal(h.view.wantPtt, false);
  assert.ok(h.calls.indexOf("pttUp") >= 0, "released through the normal key-up path");
  assert.equal(h.audio.mic, null, "dead stream dropped");
  assert.equal(h.notes.at(-1), "Micrófono desconectado: transmisión detenida.");
  await h.api.ensureMic();
  assert.equal(h.calls.filter(call => call === "getUserMedia").length, 2, "next press asks for the microphone again");
});

test("a microphone mute that lasts during voice TX releases the PTT; a short one does not", async () => {
  const h = micHarness({ txActive: true, voicePtt: true });
  await h.api.ensureMic();
  h.tracks[0].listeners.mute();
  h.tracks[0].listeners.unmute();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(h.calls.includes("pttUp"), false);
  h.tracks[0].listeners.mute();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(h.calls.includes("pttUp"), true);
  assert.equal(h.notes.at(-1), "Micrófono desconectado: transmisión detenida.");
});

test("a microphone track that ends while not transmitting only drops the stream", async () => {
  const h = micHarness();
  await h.api.ensureMic();
  h.tracks[0].listeners.ended();
  assert.equal(h.audio.mic, null);
  assert.equal(h.calls.includes("pttUp"), false);
  assert.equal(h.calls.includes("uplink-stop"), false);
  assert.deepEqual(h.notes, []);
});

test("TX withdrawn while keyed shows the notice once per transition, with the station reason when given", () => {
  const h = micHarness({ voicePtt: true });
  h.view.state = { txEnabled: true, ptt: true };
  h.api.noteTxWithdrawn({ txEnabled: false });
  h.view.state = { txEnabled: false };
  h.api.noteTxWithdrawn({ txEnabled: false });
  h.api.noteTxWithdrawn({ txEnabled: false });
  assert.deepEqual(h.notices, ["La estación ha desactivado la transmisión."]);
  h.view.state = { txEnabled: true, ptt: true };
  h.api.noteTxWithdrawn({ txEnabled: false, txReason: "Mantenimiento" });
  assert.equal(h.notices.at(-1), "Mantenimiento");
  const idle = micHarness();
  idle.view.state = { txEnabled: true, ptt: false };
  idle.api.noteTxWithdrawn({ txEnabled: false });
  assert.deepEqual(idle.notices, []);
});

test("the console announces the notices through live regions", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote.html"), "utf8");
  assert.match(html, /id="notice"[^>]*role="alert"/);
  assert.match(html, /id="audio-note"[^>]*role="status"/);
});

// Real pttDown against stubs: a microphone that cannot be opened must tell the operator why and never key the radio.
async function pttWithMicError(error) {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  const start = source.indexOf("async function pttDown");
  const body = source.slice(start, source.indexOf("function pttSendOff"));
  const sent = [];
  const notes = [];
  const view = { wantPtt: false, ptt: false, locked: false };
  const stubs = {
    view, vox: { isArmed: () => false, buttonPressed: () => false }, $: () => ({ disabled: false }), nextPress() {},
    txAllowed: () => true, audio: { txSupported: true }, audioNote: text => notes.push(text),
    ensureMic: async () => { throw error; }, command: async request => { sent.push(request); }, notify() {}
  };
  const names = Object.keys(stubs);
  const pttDown = new Function(...names, `${body}\nreturn pttDown;`)(...names.map(name => stubs[name]));
  const keyed = await pttDown();
  return { keyed, view, sent, notes };
}

test("voice PTT without microphone access explains what to do and stays released", async () => {
  const denied = await pttWithMicError(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
  assert.equal(denied.keyed, false);
  assert.equal(denied.view.wantPtt, false);
  assert.deepEqual(denied.sent, [], "no ptt order is sent");
  assert.equal(denied.notes.at(-1), "Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.");
  const missing = await pttWithMicError(Object.assign(new Error("none"), { name: "NotFoundError" }));
  assert.equal(missing.notes.at(-1), "No se ha encontrado ningún micrófono.");
  assert.deepEqual(missing.sent, []);
  const other = await pttWithMicError(new TypeError("no mediaDevices"));
  assert.equal(other.notes.at(-1), "Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.");
  assert.equal(other.view.wantPtt, false);
});
