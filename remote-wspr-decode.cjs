"use strict";
// SPDX-License-Identifier: GPL-3.0-or-later
// WSPR receiver: 12 kHz mono audio of one even-minute window to the messages heard in 1400-1600 Hz. Written from the public
// protocol (same tables as the encoder in remote-wspr.cjs); it only reads audio and never transmits.
// shortcut: one pass without subtracting decoded signals and no type 3 (hashed) messages; wsprd is used instead when WSJT-X is installed.
const { SYNC, DBM, SYMBOLS, interleaved, wsprTones } = require("./remote-wspr.cjs");

const RATE = 375;            // baseband rate, 1500 Hz moved to 0
const DECIMATE = 32;
const SYM = 256;             // samples of one symbol at 375 Hz
const SPACING = RATE / SYM;
const FFT = 512;
const HOP = 128;
const HALF_SPAN_HZ = 110;
const MAX_CANDIDATES = 60;
const MIN_SYNC = 0.1;
const POLY1 = 0xf2d05351, POLY2 = 0xe4613c47;
const SYNC_BITS = Uint8Array.from(SYNC, Number);

const parity = value => { let x = value; for (const shift of [16, 8, 4, 2, 1]) x ^= x >>> shift; return x & 1; };

function baseband(samples) {
  const taps = 16 * DECIMATE, half = taps / 2, fir = new Float64Array(taps + 1);
  let sum = 0;
  for (let i = 0; i <= taps; i += 1) {
    const x = i - half, cut = 160 / 12000;
    fir[i] = (x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x)) * (0.54 + 0.46 * Math.cos((Math.PI * x) / half));
    sum += fir[i];
  }
  // 1500 Hz is one eighth of the sample rate: the mixer is a table of eight values.
  const cos = Float64Array.from({ length: 8 }, (_, i) => Math.cos((Math.PI * i) / 4)), sin = Float64Array.from({ length: 8 }, (_, i) => -Math.sin((Math.PI * i) / 4));
  const n = Math.floor(samples.length / DECIMATE), re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < n; k += 1) {
    const mid = k * DECIMATE;
    let a = 0, b = 0;
    for (let i = Math.max(0, half - mid), end = Math.min(taps, samples.length - 1 - mid + half); i <= end; i += 1) {
      const at = mid + i - half, v = samples[at] * fir[i];
      a += v * cos[at & 7]; b += v * sin[at & 7];
    }
    re[k] = a / sum; im[k] = b / sum;
  }
  return { re, im };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k += 1) {
      const c = Math.cos(angle * k), s = Math.sin(angle * k);
      for (let i = k; i < n; i += len) {
        const x = re[i + half] * c - im[i + half] * s, y = re[i + half] * s + im[i + half] * c;
        re[i + half] = re[i] - x; im[i + half] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
}

// Power by time step (128 samples) and by bin (0.73 Hz); bin FFT/2 is 1500 Hz.
function spectrogram({ re, im }) {
  const rows = [];
  for (let at = 0; at + FFT <= re.length; at += HOP) {
    const a = new Float64Array(FFT), b = new Float64Array(FFT), out = new Float64Array(FFT);
    for (let i = 0; i < FFT; i += 1) { const w = Math.sin((Math.PI * (i + 0.5)) / FFT); a[i] = re[at + i] * w; b[i] = im[at + i] * w; }
    fft(a, b);
    for (let i = 0; i < FFT; i += 1) { const j = (i + FFT / 2) % FFT; out[i] = a[j] * a[j] + b[j] * b[j]; }
    rows.push(out);
  }
  return rows;
}

function candidates(rows) {
  const mean = new Float64Array(FFT), smooth = new Float64Array(FFT);
  for (const row of rows) for (let i = 0; i < FFT; i += 1) mean[i] += row[i] / rows.length;
  const reach = Math.floor(HALF_SPAN_HZ / (RATE / FFT)), from = FFT / 2 - reach, to = FFT / 2 + reach;
  for (let i = from; i <= to; i += 1) for (let k = -3; k <= 3; k += 1) smooth[i] += mean[i + k] / 7;
  const noise = [...smooth.slice(from, to + 1)].sort((a, b) => a - b)[Math.floor((to - from) * 0.3)];
  if (!(noise > 0)) return [];
  const found = [];
  for (let i = from + 1; i < to; i += 1) if (smooth[i] > smooth[i - 1] && smooth[i] >= smooth[i + 1]) found.push({ bin: i, excess: smooth[i] / noise - 1 });
  return found.filter(item => item.excess > 0.01).sort((a, b) => b.excess - a.excess).slice(0, MAX_CANDIDATES);
}

// Best start, frequency and drift of a candidate on the spectrogram.
function coarse(rows, bin) {
  const amp = rows.amp ||= rows.map(row => row.map(Math.sqrt));
  let best = { score: -1 };
  for (let start = -8; start <= 34; start += 1) for (let drift = -4; drift <= 4; drift += 1) for (let shift = -3; shift <= 3; shift += 1) {
    let sync = 0, total = 0;
    for (let k = 0; k < SYMBOLS; k += 1) {
      const row = amp[start + 2 * k - 1];
      if (!row) continue;
      const base = bin + shift + Math.round(((k - 81) / 81) * drift * 0.5 / (RATE / FFT));
      const p0 = row[base - 3], p1 = row[base - 1], p2 = row[base + 1], p3 = row[base + 3];
      sync += (SYNC_BITS[k] ? 1 : -1) * (p1 + p3 - p0 - p2);
      total += p0 + p1 + p2 + p3;
    }
    const score = sync / total;
    if (score > best.score) best = { score, lag: start * HOP, hz: (bin + shift - FFT / 2) * (RATE / FFT), drift };
  }
  return best;
}

// Amplitude of the four tones in every symbol. `hz` is the middle of the four tones, `drift` the change over the frame.
function toneAmps({ re, im }, { hz, lag, drift }) {
  const amps = new Float64Array(SYMBOLS * 4);
  let sync = 0, total = 0;
  for (let k = 0; k < SYMBOLS; k += 1) {
    const centre = hz + (drift / 2) * ((k - 81) / 81);
    for (let tone = 0; tone < 4; tone += 1) {
      const step = (-2 * Math.PI * (centre + (tone - 1.5) * SPACING)) / RATE, dc = Math.cos(step), ds = Math.sin(step);
      let c = 1, s = 0, a = 0, b = 0;
      for (let i = 0, at = lag + k * SYM; i < SYM; i += 1, at += 1) {
        if (at >= 0 && at < re.length) { a += re[at] * c - im[at] * s; b += re[at] * s + im[at] * c; }
        const next = c * dc - s * ds; s = c * ds + s * dc; c = next;
      }
      const amp = Math.hypot(a, b);
      amps[k * 4 + tone] = amp;
      total += amp;
      sync += (tone & 1) === SYNC_BITS[k] ? amp : -amp;
    }
  }
  return { amps, score: total > 0 ? sync / total : 0 };
}

function refine(signal, start) {
  let best = { ...start, ...toneAmps(signal, start) };
  const attempt = change => { const next = { ...best, ...change }; const out = toneAmps(signal, next); if (out.score > best.score) best = { ...next, ...out }; };
  for (const [lagStep, hzStep, driftStep] of [[32, 0.25, 1], [16, 0.1, 0.5], [8, 0.05, 0.25]]) {
    const { lag, hz, drift } = best;
    for (let i = -3; i <= 3; i += 1) if (i) attempt({ lag: lag + i * lagStep });
    for (let i = -3; i <= 3; i += 1) if (i) attempt({ hz: hz + i * hzStep });
    for (let i = -2; i <= 2; i += 1) if (i) attempt({ drift: drift + i * driftStep });
  }
  return best;
}

// Fano sequential decoder of the K=32, rate 1/2 code. metric[i][b]: how well coded bit i fits the value b.
function fano(metric) {
  const bits = 81, delta = 1.5, maxSteps = 10_000 * bits;
  const state = new Uint32Array(bits + 1), gamma = new Float64Array(bits + 1), tried = new Uint8Array(bits + 1), first = new Float64Array(bits), second = new Float64Array(bits), order = new Uint8Array(bits);
  const load = n => {
    const zero = (state[n] << 1) >>> 0, value = bit => { const s = (zero | bit) >>> 0; return metric[2 * n][parity((s & POLY1) >>> 0)] + metric[2 * n + 1][parity((s & POLY2) >>> 0)]; };
    const m0 = value(0), m1 = n >= 50 ? -Infinity : value(1); // the last 31 bits are zero
    order[n] = m1 > m0 ? 1 : 0; first[n] = Math.max(m0, m1); second[n] = Math.min(m0, m1);
  };
  let n = 0, limit = 0;
  load(0);
  for (let step = 0; step < maxSteps; step += 1) {
    const next = gamma[n] + (tried[n] ? second[n] : first[n]);
    if (next >= limit) {
      if (gamma[n] < limit + delta) while (next >= limit + delta) limit += delta;
      gamma[n + 1] = next;
      state[n + 1] = ((state[n] << 1) | (tried[n] ? 1 - order[n] : order[n])) >>> 0;
      n += 1;
      if (n === bits) {
        const out = new Uint8Array(50);
        for (let i = 0; i < 50; i += 1) out[i] = state[i + 1] & 1;
        return out;
      }
      tried[n] = 0;
      load(n);
      continue;
    }
    for (;;) {
      if (n === 0 || gamma[n - 1] < limit) { limit -= delta; tried[n] = 0; break; }
      n -= 1;
      if (!tried[n] && second[n] > -Infinity) { tried[n] = 1; break; }
    }
  }
  return null;
}

const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ ";
const number = (bits, from, count) => { let value = 0; for (let i = 0; i < count; i += 1) value = value * 2 + bits[from + i]; return value; };

// 50 bits to "CALL GRID dBm", or "PREFIX/CALL dBm" and "CALL/SUFFIX dBm" for a compound callsign. Null when it is not a message.
function unpack(bits) {
  let n = number(bits, 0, 28);
  const m = number(bits, 28, 22), tail = [];
  if (n >= 262_177_560) return null;
  for (let i = 0; i < 3; i += 1) { tail.unshift(LETTERS[(n % 27) + 10]); n = Math.floor(n / 27); }
  const digit = n % 10; n = Math.floor(n / 10);
  const call = `${LETTERS[Math.floor(n / 36)]}${LETTERS[n % 36]}${digit}${tail.join("")}`.trim();
  if (!/^[A-Z0-9]{1,2}\d[A-Z]{1,3}$/.test(call)) return null;
  const type = (m % 128) - 64, extra = Math.floor(m / 128);
  if (DBM.includes(type)) {
    const lat = extra % 180, lon = 179 - Math.floor(extra / 180);
    if (lon < 0) return null;
    const grid = String.fromCharCode(65 + Math.floor(lon / 10), 65 + Math.floor(lat / 10)) + (lon % 10) + (lat % 10);
    return /^[A-R]{2}\d\d$/.test(grid) ? `${call} ${grid} ${type}` : null;
  }
  if (type < 0) return null; // type 3 carries a hash instead of the callsign
  const over = type % 10, add = over > 7 ? over - 7 : over > 3 ? over - 3 : over, dbm = type - add;
  if (!DBM.includes(dbm)) return null;
  let code = extra + 32_768 * (add - 1);
  if (code < 60_000) {
    let prefix = "";
    for (let i = 0; i < 3; i += 1) { prefix = LETTERS[code % 37] + prefix; code = Math.floor(code / 37); }
    return /^ *[A-Z0-9]+$/.test(prefix) ? `${prefix.trim()}/${call} ${dbm}` : null;
  }
  code -= 60_000;
  const suffix = code < 36 ? LETTERS[code] : code < 126 ? String(code - 26) : null;
  return suffix ? `${call}/${suffix} ${dbm}` : null;
}

function decodeOne(signal, rows, candidate) {
  const start = coarse(rows, candidate.bin);
  if (start.score < MIN_SYNC) return null;
  const found = refine(signal, start);
  if (found.score < MIN_SYNC) return null;
  const soft = new Float64Array(SYMBOLS);
  for (let k = 0; k < SYMBOLS; k += 1) soft[k] = found.amps[k * 4 + 2 + SYNC_BITS[k]] - found.amps[k * 4 + SYNC_BITS[k]];
  const rms = Math.sqrt(soft.reduce((sum, value) => sum + value * value, 0) / SYMBOLS);
  if (!(rms > 0)) return null;
  const metric = interleaved().map(place => {
    const like = (2 * soft[place]) / rms;
    return [1 - Math.log2(1 + Math.exp(like)) - 0.45, 1 - Math.log2(1 + Math.exp(-like)) - 0.45];
  });
  const bits = fano(metric), text = bits && unpack(bits);
  if (!text) return null;
  // The message must also explain the symbols heard: noise that happens to decode does not.
  let register = 0, agree = 0, all = 0;
  const order = interleaved();
  for (let i = 0; i < 81; i += 1) {
    register = ((register << 1) | (bits[i] ?? 0)) >>> 0;
    [POLY1, POLY2].forEach((poly, j) => { const value = soft[order[2 * i + j]]; agree += parity((register & poly) >>> 0) ? value : -value; all += Math.abs(value); });
  }
  if (agree / all < 0.35) return null;
  return { text, hz: 1500 + found.hz, seconds: found.lag / RATE - 1, amps: found.amps, bits };
}

// Signal to noise in 2500 Hz, from the tone sent in each symbol against the two tones that cannot be there.
function snrOf({ amps }) {
  let strong = 0, noise = 0;
  for (let k = 0; k < SYMBOLS; k += 1) {
    const s = SYNC_BITS[k], low = amps[k * 4 + s] ** 2, high = amps[k * 4 + 2 + s] ** 2;
    strong += low + high;
    noise += amps[k * 4 + 1 - s] ** 2 + amps[k * 4 + 3 - s] ** 2;
  }
  return Math.max(-34, 10 * Math.log10(Math.max(strong - noise, 1e-12) / Math.max(noise / 2, 1e-12)) - 10 * Math.log10(2500 / SPACING));
}

function decodeWspr(samples, { maxWorkMs = 12_000, now = Date.now } = {}) {
  const began = now(), signal = baseband(samples), rows = spectrogram(signal), results = [];
  for (const candidate of candidates(rows)) {
    if (now() - began > maxWorkMs) break;
    const at = 1500 + (candidate.bin - FFT / 2) * (RATE / FFT);
    if (results.some(item => Math.abs(item.frequencyHz - at) < 2)) continue;
    const found = decodeOne(signal, rows, candidate);
    if (found && !results.some(item => item.text === found.text)) results.push({ snrDb: snrOf(found), dtSeconds: found.seconds, frequencyHz: found.hz, text: found.text });
  }
  return results;
}

module.exports = { decodeWspr, unpack };
