"use strict";
// Receive-only FTx decoder of the remote shack agent. It takes 12 kHz mono s16le RX PCM from remote-audio.cjs,
// places it into UTC-aligned slots for the selected mode and decodes each
// closed slot in a worker using the built-in decoder or an installed WSJT-X utility. The queue is bounded: a slot is dropped rather than letting the
// decoder fall behind. Off by default; only the authenticated owner switches it on (remote-agent.cjs, POST /api/ftx).
// Licence rule of data/ftx-ldpc174.json: no robotic or unattended QSOs. This module only lists decodes: it has no
// answer, no auto-sequence and no path to the radio, to PTT or to any TX code.
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

const SAMPLE_RATE = 12000;
const SLOT_MS = 15_000;
const SLOT_SAMPLES = SAMPLE_RATE * 15;
// Shortest buffer ftx-core.decodeFt8 accepts (one full FT8 frame).
const MIN_SLOT_SAMPLES = 151_680;
const MODES = {
  ft8: { ms: SLOT_MS, min: MIN_SLOT_SAMPLES }, ft4: { ms: 7500, min: 60480 }, ft2: { ms: 3750, min: 30240 },
  wspr: { ms: 120000, tool: "wsprd", builtIn: true },
  fst4: { ms: 60000, tool: "jt9", flag: "-7" }, fst4w: { ms: 120000, tool: "jt9", flag: "-W" },
  jt4: { ms: 60000, tool: "jt9", flag: "-4" }, jt9: { ms: 60000, tool: "jt9", flag: "-9" },
  jt65: { ms: 60000, tool: "jt9", flag: "-6" }, q65: { ms: 60000, tool: "jt9", flag: "-3" },
  msk144: { ms: 15000, tool: "jt9", flag: "-k" }
};
const isMode = value => typeof value === "string" && Object.hasOwn(MODES, value);
const QUEUE_MAX = 1;
const DECODES_MAX = 100;
const DECODE_WORK_MS = 12_000;
const DECODE_TIMEOUT_MS = 20_000;
const TICK_MS = 1000;
const RESYNC_MS = 1000;

function findDecoder(tool) {
  const name = process.platform === "win32" ? tool + ".exe" : tool;
  const dirs = [process.env.RADICODEX_WSJTX_BIN, ...(process.env.PATH || "").split(path.delimiter)];
  if (process.platform === "win32" && process.env.ProgramFiles) dirs.push(path.join(process.env.ProgramFiles, "wsjtx", "bin"));
  for (const dir of dirs) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const candidate = path.join(dir, name);
    try { if (fs.statSync(candidate).isFile()) return candidate; } catch { /* try next directory */ }
  }
  return null;
}

function wavFor(samples) {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return wav;
}

function parseDecoderOutput(text, mode) {
  const results = [];
  for (const line of text.split(/\r?\n/)) {
    const pattern = mode === "wspr"
      ? /^\s*\d{4}\s+([-+]?\d+)\s+([-+]?\d+(?:\.\d+)?)\s+(\d+\.\d+)\s+[-+]?\d+\s+(.+?)\s*$/
      : /^\s*\d{4,6}\s+([-+]?\d+)\s+([-+]?\d+(?:\.\d+)?)\s+(\d+)\s+\S\s+(.+?)\s*$/;
    const match = pattern.exec(line);
    if (!match) continue;
    const [, snr, dt, freq, message] = match;
    results.push({ snrDb: Number(snr), dtSeconds: Number(dt), frequencyHz: Number(freq) * (mode === "wspr" ? 1e6 : 1), text: message.split(/\s{2,}/)[0] });
  }
  return results;
}

function decodeExternal(mode, samples, utcMs) {
  const profile = MODES[mode];
  const binary = findDecoder(profile.tool);
  if (!binary) throw Object.assign(new Error("Decoder unavailable"), { code: "DECODER_UNAVAILABLE" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-decode-"));
  try {
    const utc = new Date(utcMs).toISOString();
    const stamp = utc.slice(2, 10).replace(/-/g, "") + "_" + utc.slice(11, 16).replace(/:/g, "");
    const file = path.join(dir, stamp + ".wav");
    fs.writeFileSync(file, wavFor(samples));
    const args = mode === "wspr" ? ["-H", "-q", "-a", dir, file] :
      [profile.flag, "-p", String(profile.ms / 1000), "-a", dir, "-t", dir, file];
    return parseDecoderOutput(execFileSync(binary, args, { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 12000, maxBuffer: 128 * 1024 }), mode);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

if (!isMainThread && workerData && workerData.ftxWorker) {
  const core = require("./ftx-core.js");
  const ldpc = core.loadLdpc();
  parentPort.on("message", ({ id, samples, mode, utcMs }) => {
    try {
      const results = MODES[mode].builtIn && !findDecoder(MODES[mode].tool) ? require("./remote-wspr-decode.cjs").decodeWspr(samples, { maxWorkMs: DECODE_WORK_MS }) :
        MODES[mode].tool ? decodeExternal(mode, samples, utcMs) : core.decodeFtx(mode, samples, { ldpc, maxWorkMs: DECODE_WORK_MS });
      parentPort.postMessage({ id, ok: true, results });
    } catch (error) {
      parentPort.postMessage({ id, ok: false, error: String(error && error.code || "DECODE_FAILED") });
    }
  });
}

const defaultWorkerFactory = () => new Worker(__filename, { workerData: { ftxWorker: true } });

function createFtx(options = {}) {
  const audio = options.audio;
  const now = options.now || Date.now;
  const log = options.log || (() => {});
  const workerFactory = options.workerFactory || defaultWorkerFactory;
  const setTick = options.setInterval || setInterval;
  const clearTick = options.clearInterval || clearInterval;
  const decodeTimeoutMs = options.decodeTimeoutMs ?? DECODE_TIMEOUT_MS;
  const setTimer = options.setTimer || setTimeout;
  const clearTimer = options.clearTimer || clearTimeout;

  const availableModes = Object.fromEntries(Object.entries(MODES).map(([id, profile]) => [id, !profile.tool || Boolean(profile.builtIn) || Boolean(findDecoder(profile.tool))]));
  let enabled = false;
  let mode = "ft8";
  let slotMs = SLOT_MS;
  let slotSamples = SLOT_SAMPLES;
  let unsubscribe = null;
  let tickTimer = null;
  let slot = null;
  let lastClosed = -Infinity;
  let carry = null;
  let anchorMs = null;
  let totalSamples = 0;
  let worker = null;
  let busy = null;
  let watchdog = null;
  let nextId = 1;
  let queue = [];
  let decodes = [];
  const stats = { slots: 0, dropped: 0, skipped: 0, errors: 0 };

  function startSlot(index) {
    slot = { index, samples: new Float32Array(slotSamples), filled: 0 };
  }

  function closeSlot() {
    const closed = slot;
    slot = null;
    if (!closed) return;
    lastClosed = closed.index;
    if (closed.filled < (MODES[mode].min ?? slotSamples * 0.95)) { stats.skipped += 1; return; }
    enqueue({ utcMs: closed.index * slotMs, samples: closed.samples });
  }

  function enqueue(job) {
    if (!busy) { run(job); return; }
    // Bounded queue: when full the oldest waiting slot is dropped, never the live one.
    while (queue.length >= QUEUE_MAX) { queue.shift(); stats.dropped += 1; }
    queue.push(job);
  }

  function next() {
    clearTimer(watchdog);
    watchdog = null;
    busy = null;
    const job = queue.shift();
    if (job && enabled) run(job);
  }

  function dropWorker() {
    const current = worker;
    worker = null;
    try { current?.terminate?.(); } catch { /* already gone */ }
  }

  function ensureWorker() {
    if (worker) return worker;
    const created = workerFactory();
    worker = created;
    created.unref?.();
    created.on("message", message => {
      if (created !== worker || !busy || message?.id !== busy.id) return;
      const job = busy;
      stats.slots += 1;
      if (message.ok && Array.isArray(message.results)) addDecodes(job.utcMs, message.results);
      else { stats.errors += 1; log(`FT8: decodificación fallida (${message.error || "error"})`); }
      next();
    });
    created.on("error", error => {
      if (created !== worker) return;
      log(`FT8: worker: ${error && error.message}`);
      dropWorker();
      if (busy) { stats.errors += 1; next(); }
    });
    created.on("exit", () => {
      if (created !== worker) return;
      worker = null;
      if (busy) { stats.errors += 1; next(); }
    });
    return created;
  }

  function run(job) {
    busy = { id: nextId, utcMs: job.utcMs };
    nextId += 1;
    clearTimer(watchdog);
    watchdog = setTimer(() => {
      // A decode that overruns is abandoned together with its worker.
      stats.dropped += 1;
      dropWorker();
      next();
    }, decodeTimeoutMs);
    watchdog.unref?.();
    try { ensureWorker().postMessage({ id: busy.id, samples: job.samples, mode, utcMs: job.utcMs }, [job.samples.buffer]); }
    catch (error) {
      log(`FT8: ${error.message}`);
      stats.errors += 1;
      dropWorker();
      next();
    }
  }

  function addDecodes(utcMs, results) {
    const utc = new Date(utcMs).toISOString();
    const rows = results.map(item => ({
      utc, snr: Math.round(item.snrDb), dt: Math.round(item.dtSeconds * 10) / 10, hz: Math.round(item.frequencyHz), message: String(item.text)
    }));
    decodes = [...rows.reverse(), ...decodes].slice(0, DECODES_MAX);
  }

  // Places s16le mono 12 kHz bytes into UTC-aligned slots. Samples are timed by a counter anchored to the clock and
  // re-anchored whenever the stream drifts from the clock by more than RESYNC_MS (gaps, restarts).
  function feed(chunk) {
    if (!enabled || !chunk || !chunk.length) return;
    const bytes = carry ? Buffer.concat([carry, chunk]) : chunk;
    const count = bytes.length >> 1;
    carry = bytes.length & 1 ? Buffer.from(bytes.subarray(bytes.length - 1)) : null;
    if (!count) return;
    const arrival = now();
    const expectedEnd = anchorMs === null ? null : anchorMs + ((totalSamples + count) * 1000) / SAMPLE_RATE;
    if (anchorMs === null || Math.abs(arrival - expectedEnd) > RESYNC_MS) {
      anchorMs = arrival - (count * 1000) / SAMPLE_RATE;
      totalSamples = 0;
    }
    let done = 0;
    while (done < count) {
      const t = anchorMs + ((totalSamples + done) * 1000) / SAMPLE_RATE;
      const index = Math.floor(t / slotMs);
      // Late bytes of a slot already closed by tick() carry nothing the decoder needs.
      if (index <= lastClosed && (!slot || slot.index !== index)) {
        const skip = Math.min(count - done, Math.max(1, Math.ceil(((index + 1) * slotMs - t) * SAMPLE_RATE / 1000)));
        done += skip;
        continue;
      }
      if (!slot || slot.index !== index) { closeSlot(); startSlot(index); }
      const offset = Math.min(slotSamples - 1, Math.max(0, Math.round(((t - index * slotMs) * SAMPLE_RATE) / 1000)));
      const take = Math.min(count - done, slotSamples - offset);
      for (let k = 0; k < take; k += 1) slot.samples[offset + k] = bytes.readInt16LE((done + k) * 2) / 32768;
      slot.filled += take;
      done += take;
    }
    totalSamples += count;
  }

  function tick() {
    if (enabled && slot && now() >= (slot.index + 1) * slotMs) closeSlot();
  }

  function reset() {
    slot = null;
    lastClosed = -Infinity;
    carry = null;
    anchorMs = null;
    totalSamples = 0;
    queue = [];
    decodes = [];
    clearTimer(watchdog);
    watchdog = null;
    busy = null;
    dropWorker();
  }

  function enable(on, selected = mode) {
    if (!isMode(selected) || (on && !availableModes[selected])) return false;
    if (selected !== mode) {
      reset();
      Object.assign(stats, { slots: 0, dropped: 0, skipped: 0, errors: 0 });
      mode = selected;
      slotMs = MODES[mode].ms;
      slotSamples = SAMPLE_RATE * slotMs / 1000;
    }
    if (on === enabled) return enabled;
    if (on) {
      if (!audio || !audio.rx) return false;
      enabled = true;
      unsubscribe = audio.subscribe({ onPcm: feed });
      tickTimer = setTick(tick, TICK_MS);
      tickTimer.unref?.();
      return true;
    }
    enabled = false;
    unsubscribe?.();
    unsubscribe = null;
    clearTick(tickTimer);
    tickTimer = null;
    reset();
    return false;
  }

  function snapshot() {
    return {
      enabled,
      available: Boolean(audio && audio.rx),
      mode,
      modes: { ...availableModes },
      slotSeconds: slotMs / 1000,
      decodes: decodes.map(row => ({ ...row })),
      stats: { ...stats, queued: queue.length, busy: Boolean(busy) }
    };
  }

  return { enable, feed, tick, snapshot, close: () => enable(false) };
}

module.exports = {
  createFtx, isMode, decodeExternal, parseDecoderOutput, findDecoder, SAMPLE_RATE, SLOT_MS, SLOT_SAMPLES, MIN_SLOT_SAMPLES, QUEUE_MAX, DECODES_MAX,   DECODE_TIMEOUT_MS
};
