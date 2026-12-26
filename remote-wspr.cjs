"use strict";
// WSPR type 1 encoder (call, 4-character locator, power in dBm): 162 symbols of 4-FSK.
// Ported from QMX Manager (https://qmx-manager.com/, netVD, HB9HPG), src/wspr/wspr.ts, GPL-3.0. Changes: CommonJS, a single
// text message, a waveform for radios without tones of their own. Only the encoder: its unattended beacon is not used.
const SAMPLE_RATE = 12000;
const SYMBOL_SAMPLES = 8192;
const SYMBOLS = 162;
const TONE_SPACING_HZ = SAMPLE_RATE / SYMBOL_SAMPLES;
const SYMBOL_MS = (SYMBOL_SAMPLES * 1000) / SAMPLE_RATE;
const DBM = Object.freeze([0, 3, 7, 10, 13, 17, 20, 23, 27, 30, 33, 37, 40, 43, 47, 50, 53, 57, 60]);
const SYNC = "110000001000111000100101111000000010010100000010110011010001101000011010101010010010110001101010001000001001001110110011010001110000010100110000000110101100011000";

const code = char => (char === " " ? 36 : /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 55);
function parity(value) {
  let x = value;
  for (const shift of [16, 8, 4, 2, 1]) x ^= x >>> shift;
  return x & 1;
}

function parseMessage(text) {
  const match = /^([A-Z0-9]{3,6}) ([A-R]{2}\d\d) (\d{1,2})$/.exec(text);
  if (!match || !DBM.includes(Number(match[3]))) throw new RangeError("Invalid WSPR message");
  let call = match[1];
  // The third character must be the digit: a one-letter prefix gets a leading space.
  if (!/\d/.test(call[2]) && /\d/.test(call[1])) call = ` ${call}`;
  call = call.padEnd(6, " ");
  if (!/^[A-Z0-9 ][A-Z0-9]\d[A-Z ]{3}$/.test(call)) throw new RangeError("Invalid WSPR message");
  return { call, grid: match[2], dbm: Number(match[3]) };
}

// Place in the frame of each coded bit: the bit-reversed count, without the places past the end.
function interleaved() {
  const places = [];
  for (let i = 0; i < 256; i += 1) {
    let j = 0;
    for (let k = 0; k < 8; k += 1) j |= ((i >> k) & 1) << (7 - k);
    if (j < SYMBOLS) places.push(j);
  }
  return places;
}

function wsprTones(text) {
  const { call, grid, dbm } = parseMessage(text);
  let n = code(call[0]) * 36 + code(call[1]);
  n = n * 10 + code(call[2]);
  for (let i = 3; i < 6; i += 1) n = n * 27 + (code(call[i]) - 10);
  const m = ((179 - 10 * (grid.charCodeAt(0) - 65) - Number(grid[2])) * 180 + 10 * (grid.charCodeAt(1) - 65) + Number(grid[3])) * 128 + dbm + 64;
  const bits = [];
  for (let i = 27; i >= 0; i -= 1) bits.push(Math.floor(n / 2 ** i) & 1);
  for (let i = 21; i >= 0; i -= 1) bits.push((m >>> i) & 1);
  while (bits.length < 81) bits.push(0);
  const coded = [];
  let register = 0;
  for (const bit of bits) {
    register = ((register << 1) | bit) >>> 0;
    coded.push(parity((register & 0xf2d05351) >>> 0), parity((register & 0xe4613c47) >>> 0));
  }
  const mixed = new Array(SYMBOLS).fill(0);
  interleaved().forEach((place, i) => { mixed[place] = coded[i]; });
  return mixed.map((bit, i) => Number(SYNC[i]) + 2 * bit);
}

// Continuous-phase waveform at 12 kHz with 20 ms raised-cosine edges, tone 0 at tone0Hz.
function encodeWspr(text, tone0Hz) {
  const tones = wsprTones(text);
  const wave = new Float32Array(SYMBOLS * SYMBOL_SAMPLES);
  const edge = SAMPLE_RATE / 50;
  let phase = 0;
  for (let i = 0; i < wave.length; i += 1) {
    phase += (2 * Math.PI * (tone0Hz + tones[Math.floor(i / SYMBOL_SAMPLES)] * TONE_SPACING_HZ)) / SAMPLE_RATE;
    if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
    const left = Math.min(i, wave.length - 1 - i);
    wave[i] = Math.sin(phase) * (left < edge ? 0.5 - 0.5 * Math.cos((Math.PI * left) / edge) : 1);
  }
  return wave;
}

module.exports = { SYNC, interleaved, DBM, SYMBOLS, SYMBOL_SAMPLES, SYMBOL_MS, TONE_SPACING_HZ, wsprTones, encodeWspr };
