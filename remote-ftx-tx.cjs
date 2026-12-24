"use strict";
// FT8/FT4 transmit helpers shared by the central (request validation and slot timing) and the radio agent (waveform).
// Licence rule of data/ftx-ldpc174.json: no robotic or unattended QSOs. One explicit operator request is exactly one
// transmission: nothing here replies, sequences or repeats, and nothing here keys a radio.
const { encodeFtx, SAMPLE_RATE } = require("./ftx-core.js");

const MESSAGE_ERROR = "Mensaje FT8 no válido";
// Slot length and the longest waveform (samples at 12 kHz) of each mode. FT8 is 12.64 s; FT4 is 105 symbols of 576
// samples (103 protocol symbols plus a ramp symbol at each end), which is 5.04 s: the 4.48 s of the plan cannot carry
// a protocol-conforming FT4 frame.
const TX_MODES = Object.freeze({
  FT8: Object.freeze({ slotMs: 15_000, maxSamples: 151_680 }),
  FT4: Object.freeze({ slotMs: 7_500, maxSamples: 60_480 })
});
const LEAD_MS = 500;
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
  if (!Number.isFinite(audioHz) || audioHz < AUDIO_HZ_MIN || audioHz > AUDIO_HZ_MAX) throw new TxRequestError("Frecuencia de audio no válida.");
  if (typeof message !== "string" || message.length === 0 || message.length > MESSAGE_MAX) throw new TxRequestError(MESSAGE_ERROR);
  const text = message.trim().replace(/\s+/g, " ").toUpperCase();
  try { encodeFtx(mode, text, audioHz); } catch { throw new TxRequestError(MESSAGE_ERROR); }
  return { mode, message: text, slot, audioHz };
}

// The first boundary of a slot of the requested parity strictly after `nowMs` (the station clock, UTC epoch ms).
function nextSlotStart(nowMs, mode, slot) {
  const { slotMs } = TX_MODES[mode];
  let index = Math.floor(nowMs / slotMs) + 1;
  if ((index % 2 === 0) !== (slot === "even")) index += 1;
  return index * slotMs;
}

// One transmission's PCM (12 kHz mono s16le): the waveform preceded by the nominal start offset of silence.
function renderPcm(mode, message, audioHz) {
  const wave = encodeFtx(mode, message, audioHz);
  if (wave.length > TX_MODES[mode].maxSamples) throw new RangeError("Waveform longer than the mode allows");
  const lead = Math.round((SAMPLE_RATE * LEAD_MS) / 1000);
  const pcm = Buffer.alloc((lead + wave.length) * 2);
  for (let i = 0; i < wave.length; i += 1) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(wave[i] * 32767))), (lead + i) * 2);
  return { pcm, lead: lead * 2, samples: wave.length, durationMs: LEAD_MS + (wave.length * 1000) / SAMPLE_RATE + TAIL_MS };
}

// The longest the radio may stay keyed for a mode; the central's backstop is this plus a margin.
const maxKeyedMs = mode => LEAD_MS + (TX_MODES[mode].maxSamples * 1000) / SAMPLE_RATE + TAIL_MS;

module.exports = { MESSAGE_ERROR, TX_MODES, LEAD_MS, TAIL_MS, TxRequestError, parseRequest, nextSlotStart, renderPcm, maxKeyedMs };
