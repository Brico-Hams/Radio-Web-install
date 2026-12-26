"use strict";
// FT8/FT4/FT2/WSPR transmit helpers shared by the central (request validation and slot timing) and the radio agent (waveform).
// Licence rule of data/ftx-ldpc174.json: no robotic or unattended QSOs. One explicit operator request is exactly one
// transmission: nothing here replies, sequences or repeats, and nothing here keys a radio.
const { encodeFtx, SAMPLE_RATE, ft8Tones, codeword, pack77, loadLdpc } = require("./ftx-core.js");
const { encodeWspr, wsprTones, SYMBOLS, SYMBOL_SAMPLES, SYMBOL_MS, TONE_SPACING_HZ } = require("./remote-wspr.cjs");

const MESSAGE_ERROR = "Mensaje FT8 no válido";
// Slot length and the longest waveform (samples at 12 kHz) of each mode. FT8 is 12.64 s; FT4 is 105 symbols of 576
// samples (103 protocol symbols plus a ramp symbol at each end), which is 5.04 s: the 4.48 s of the plan cannot carry
// a protocol-conforming FT4 frame.
const TX_MODES = Object.freeze({
  FT8: Object.freeze({ slotMs: 15_000, maxSamples: 151_680 }),
  FT4: Object.freeze({ slotMs: 7_500, maxSamples: 60_480 }),
  // Half the length of FT4 in a slot of 3.75 s; receivers take 0.15 s as the nominal start.
  FT2: Object.freeze({ slotMs: 3_750, maxSamples: 30_240, leadMs: 150 }),
  // One 110.6 s frame that starts 1 s into an even UTC minute, inside the 200 Hz every WSPR receiver listens to.
  WSPR: Object.freeze({ slotMs: 120_000, maxSamples: SYMBOLS * SYMBOL_SAMPLES, leadMs: 1000, minHz: 1400, maxHz: 1600 })
});
const LEAD_MS = 500;
const leadMsOf = mode => TX_MODES[mode].leadMs ?? LEAD_MS;
const encode = (mode, message, audioHz) => (mode === "WSPR" ? encodeWspr(message, audioHz) : encodeFtx(mode, message, audioHz));
// The sound card starts up to 0.5 s after the PTT, so the end of the message needs that long to come out.
const TAIL_MS = 600;
const AUDIO_HZ_MIN = 200;
const AUDIO_HZ_MAX = 3000;
const MESSAGE_MAX = 40;

class TxRequestError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

// The body is exactly {mode, message, slot, audioHz}; anything else is a 400.
function parseRequest(body) {
  const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : null;
  if (!keys || keys.length !== 4 || !["mode", "message", "slot", "audioHz"].every(key => keys.includes(key))) throw new TxRequestError("Petición no válida.");
  const { mode, message, slot, audioHz } = body;
  if (!Object.hasOwn(TX_MODES, mode)) throw new TxRequestError("Modo no válido.");
  if (slot !== "even" && slot !== "odd") throw new TxRequestError("Ventana no válida.");
  if (!Number.isFinite(audioHz) || audioHz < (TX_MODES[mode].minHz ?? AUDIO_HZ_MIN) || audioHz > (TX_MODES[mode].maxHz ?? AUDIO_HZ_MAX)) throw new TxRequestError("Frecuencia de audio no válida.");
  if (typeof message !== "string" || message.length === 0 || message.length > MESSAGE_MAX) throw new TxRequestError(MESSAGE_ERROR);
  const text = message.trim().replace(/\s+/g, " ").toUpperCase();
  if (mode === "WSPR") {
    try { wsprTones(text); } catch { throw new TxRequestError("Mensaje WSPR no válido: indicativo, locator de 4 caracteres y potencia en dBm."); }
  } else {
    try { encodeFtx(mode, text, audioHz); } catch { throw new TxRequestError(MESSAGE_ERROR); }
  }
  return { mode, message: text, slot, audioHz };
}

// The first boundary of a slot of the requested parity strictly after `nowMs` (the station clock, UTC epoch ms).
function nextSlotStart(nowMs, mode, slot) {
  const { slotMs } = TX_MODES[mode];
  let index = Math.floor(nowMs / slotMs) + 1;
  // Every WSPR slot starts at an even minute: the next one is always the right one.
  if (mode !== "WSPR" && (index % 2 === 0) !== (slot === "even")) index += 1;
  return index * slotMs;
}

// One transmission's PCM (12 kHz mono s16le): the waveform preceded by the nominal start offset of silence. The waveform peaks
// at half scale, which leaves headroom for an SSB transmitter; `gain` changes that.
function renderPcm(mode, message, audioHz, gain = 1) {
  const wave = encode(mode, message, audioHz);
  if (wave.length > TX_MODES[mode].maxSamples) throw new RangeError("Waveform longer than the mode allows");
  const leadMs = leadMsOf(mode);
  const lead = Math.round((SAMPLE_RATE * leadMs) / 1000);
  const pcm = Buffer.alloc((lead + wave.length) * 2);
  for (let i = 0; i < wave.length; i += 1) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(wave[i] * gain * 32767))), (lead + i) * 2);
  return { pcm, lead: lead * 2, samples: wave.length, durationMs: leadMs + (wave.length * 1000) / SAMPLE_RATE + TAIL_MS };
}

// The same transmission as a list of tones, for a radio that makes them itself (QMX, TA). Null for FT4 and FT2: their symbols are
// too short to be sent one by one over CAT.
function toneSchedule(mode, message, audioHz) {
  if (mode === "FT4" || mode === "FT2") return null;
  const wspr = mode === "WSPR";
  const symbols = wspr ? wsprTones(message) : ft8Tones(codeword(pack77(message), loadLdpc()));
  const spacing = wspr ? TONE_SPACING_HZ : 6.25;
  const ms = wspr ? SYMBOL_MS : 160;
  return { leadMs: leadMsOf(mode), tones: Array.from(symbols, symbol => ({ hz: audioHz + symbol * spacing, ms })) };
}

// The longest the radio may stay keyed for a mode; the central's backstop is this plus a margin.
const maxKeyedMs = mode => leadMsOf(mode) + (TX_MODES[mode].maxSamples * 1000) / SAMPLE_RATE + TAIL_MS;

module.exports = { MESSAGE_ERROR, TX_MODES, LEAD_MS, TAIL_MS, TxRequestError, parseRequest, nextSlotStart, renderPcm, toneSchedule, maxKeyedMs };
