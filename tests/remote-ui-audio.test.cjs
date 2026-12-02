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

// ---- v2: one window per page load, one number per press (Task 5) ----

test("v2: each page load is a new window, kept only in memory, and every press gets the next number", () => {
  const bytes = Uint8Array.from({ length: 16 }, (_, index) => index * 17);
  const first = core.createWindowKeying(bytes);
  assert.equal(first.windowId, "00112233445566778899aabbccddeeff");
  // A duplicated tab loads the page again, so it gets other random bytes and its own numbers.
  const copy = core.createWindowKeying(Uint8Array.from({ length: 16 }, (_, index) => 255 - index));
  assert.notEqual(copy.windowId, first.windowId);
  assert.deepEqual([first.next(), first.next(), copy.next()], [
    { window: first.windowId, press: 1 }, { window: first.windowId, press: 2 }, { window: copy.windowId, press: 1 }
  ]);
  for (const bad of [new Uint8Array(15), new Uint8Array(17), [1, 2, 3], undefined]) assert.throws(() => core.createWindowKeying(bad));
});

test("v2: a TX frame is type 3 with the press and the sequence, both big-endian; type 2 is not used", () => {
  assert.deepEqual([...core.buildTxFrameV2(0x01020304, 0x05060708, new Uint8Array([9, 8]))], [3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8]);
  assert.deepEqual([...core.buildTxFrameV2(0xffffffff, 0, [1])].slice(0, 9), [3, 255, 255, 255, 255, 0, 0, 0, 0]);
  assert.equal(core.TYPE_TX_V2, 3);
});

test("v2 page: the window is never stored, presses use the next number, VOX included, and the release sends it", () => {
  const ui = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "remote-ui.js"), "utf8");
  // Created once per load from fresh random bytes, and only in v2 mode.
  assert.match(ui, /const keying = v2 \? Core\.createWindowKeying\(crypto\.getRandomValues\(new Uint8Array\(16\)\)\) : null;/);
  for (const line of ui.split("\n").filter(text => /Storage|setItem|write\(/.test(text))) {
    assert.ok(!/keying|windowId|pressKey/.test(line), `stored: ${line.trim()}`);
  }
  const body = name => {
    const start = ui.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return ui.slice(start, ui.indexOf("\n  }\n", start));
  };
  // VOX keys through pttDown too, so it gets a press number like the button.
  assert.match(ui, /down: \(\) => pttDown\(true\)/);
  assert.match(body("pttDown"), /view\.pressKey = keying\?\.next\(\) \?\? null;[\s\S]*command\(\{ cmd: "ptt", value: true, \.\.\.view\.pressKey \}\)/);
  assert.match(body("pttDown"), /body: beatBody\(\)/);
  // The release repeats that press's number, and its heartbeats stop first.
  assert.match(body("pttSendOff"), /clearInterval\(view\.heartbeat\);\s*view\.heartbeat = null;[\s\S]*JSON\.stringify\(\{ cmd: "ptt", value: false, \.\.\.view\.pressKey \}\)/);
  assert.match(body("startTuneBeat"), /body: beatBody\(\)/);
  assert.match(ui, /view\.pressKey = keying\?\.next\(\) \?\? null;\s*startTuneBeat\(\);\s*const started = await run\(\{ cmd: "tune", \.\.\.view\.pressKey \}\);/);
  assert.match(ui, /run\(\{ cmd: "cw", text, wpm: Number\(\$\("cw-wpm"\)\.value\) \|\| 20, \.\.\.keying\?\.next\(\) \}\)/);
  // Audio: the first message names the window and carries no key; TX frames carry the press.
  assert.match(ui, /JSON\.stringify\(v2 \? \{ type: "auth", window: keying\.windowId \} : \{ type: "auth", token, cid: clientId \}\)/);
  assert.match(ui, /v2 \? Core\.buildTxFrameV2\(view\.pressKey\.press, audio\.txSeq\+\+, packet\)/);
  assert.match(ui, /new WebSocket\(audioSocketUrl\(\), v2 \? \["radicodex-v2", `auth\.\$\{token\}`\] : undefined\)/);
});
