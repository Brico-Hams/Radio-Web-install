"use strict";
// QRP Labs QMX / QMX+ native CAT for the station agent.
// Ported to CommonJS and adapted from QMX Manager (https://qmx-manager.com/, netVD, HB9HPG), src/cat/qmx.ts, GPL-3.0.
// Changes: runs through rigctld's W command and the agent's transmit gate, allow-listed command shapes, no raw terminal,
// no SWR-lock reset, no power-off, no key or power commands.
// Every command was checked against the QRP Labs "CAT programming manual", firmware 1_04_004.
//
// Why not Hamlib alone: model 2057 of Hamlib 4.7.2 reports no S-meter, SWR, power or gains for this radio, knows no LSB, USB
// or AM, and sends MD9 (FSK reverse) for PKTUSB while it reads MD6 (Digi) as PKTLSB (checked against a simulated radio).
const { RigctldClient, RigctldError } = require("./rigctld-client.cjs");

const PROFILE = "qrplabs-qmx";
// MD8 is the SWR tune mode: it transmits, so it is never set and has no name here.
const MODE_CODES = Object.freeze({ LSB: 1, USB: 2, CW: 3, AM: 5, PKTUSB: 6, CWR: 7, PKTLSB: 9 });
const MODE_NAMES = Object.freeze(Object.fromEntries(Object.entries(MODE_CODES).map(([name, code]) => [code, name])));
const AF_STEPS = 400; // 0.25 dB each; the radio takes up to 799, "far too high gain" in the manual
const RF_MAX_DB = 80;
const S9_DBM = -73; // IARU Region 1 R.1, HF
const S0_DBM = -127; // operating manual 1_04_003, "S-meter display": S0 is -127 dBm, 6 dB per S-unit
const RIT_MAX = 9999;

const READS = "MD|KY|FW|SM|SW|PC|AG0|RG|SA|SR|SP|LC|TB|GP|TM|IF";
// Sets that cannot key the radio, and the two stops: RX and TA0 (tone off).
const RECEIVE_SETS = String.raw`MD[1235679]|AG0\d{3}|RG0\d{2}|SP[01]|RT[01]|RC|RU\d{1,4}|RD\d{1,4}|TM\d{6}|QC5|QB[01]|TA0|RX`;
const TONE = String.raw`TA\d{3,4}\.\d{2}`;
const RAW_MATCHER = new RegExp(`^(?:${READS}|${RECEIVE_SETS}|${TONE})$`);
const RECEIVE_LINE = new RegExp(`^W (?:(?:${READS}); ;|(?:${RECEIVE_SETS}); 0)$`);

const TONE_LINE = new RegExp(`^W ${TONE}; 0$`);

const body = (reply, prefix) => {
  const text = String(reply ?? "").replace(/;$/, "");
  return text.startsWith(prefix) ? text.slice(prefix.length) : null;
};
const digits = text => (/^[+-]?\d+$/.test(text ?? "") ? Number(text) : null);
const pad = (value, size) => String(value).padStart(size, "0");

class QmxClient extends RigctldClient {
  async ask(cmd, options = {}) {
    return body(await this.sendRaw(cmd, { read: true, timeoutMs: 800, abandon: true, ...options }), cmd);
  }
  // null for a command this firmware does not know ("?;"); a lost link is still an error.
  async askOptional(cmd, options) {
    try { return await this.ask(cmd, options); } catch (error) { if (error.code === "rejected" || typeof error.code === "number") return null; throw error; }
  }

  async getMode() {
    const code = await this.askOptional("MD");
    // Firmware before 1_04_001 may not know MD: Hamlib's own reading is all there is.
    if (code === null) return super.getMode();
    const mode = MODE_NAMES[digits(code)];
    // SWR tune mode, or something unknown: never guessed, so the transmit checks see "mode unknown".
    if (!mode) throw new RigctldError("QMX mode without a remote name", -11);
    return { mode, passband: digits(await this.askOptional("FW")) || 0 };
  }
  setMode(mode) {
    const code = MODE_CODES[mode];
    return code ? this.sendRaw(`MD${code}`) : Promise.reject(new RigctldError(`mode "${mode}" not available on the QMX`, -11));
  }

  // How the radio wants KY text: the idle answer is KY2 normally and KY0 in Kenwood TS480 mode ("KY TS480" in its menu).
  // KY0 also means "sending" in normal mode, so the characters still to be sent (first digit of TB) decide. null = busy.
  async keyerStyle() {
    const answer = await this.askOptional("KY");
    if (answer === "2") return "plain";
    return answer === "0" && /^0/.test(await this.askOptional("TB") ?? "") ? "ts480" : null;
  }

  // Menu answers repeat only the command name (MM0|0? -> MM54;), so nothing more can be compared.
  replyHead(cmd) { return /^M[ML]/.test(cmd) ? cmd.slice(0, 2) : cmd; }

  // SR1: the radio locked its own transmitter after a high SWR. It still takes TX; but gives no power. Never cleared from here.
  async swrLocked() { return (await this.askOptional("SR")) === "1"; }

  async getSplit() {
    const answer = await this.askOptional("SP");
    // Like any other model without the reading: a refused SP must not stop the rest of the poll.
    if (answer === null) throw new RigctldError("split not reported", -11);
    return { split: answer === "1", txVfo: "VFOB" };
  }
  setSplit(on) { return this.sendRaw(`SP${on ? 1 : 0}`); }

  // SM is "the S-meter value in dB" and the manual names no reference. A real QMX with firmware 1_04_010 answers 006..014 on band
  // noise: dB above S0, the base the operating manual gives. A negative value is taken as dBm, as QMX Manager does.
  async getStrength() {
    const dbm = digits(await this.askOptional("SM"));
    return dbm === null ? null : (dbm < 0 ? dbm : dbm + S0_DBM) - S9_DBM;
  }

  async getLevel(name, { timeoutMs = 0 } = {}) {
    const ask = cmd => this.askOptional(cmd, timeoutMs ? { timeoutMs } : undefined);
    switch (name) {
      case "AF": { const value = digits(await ask("AG0")); return value === null ? null : Math.min(1, value / AF_STEPS); }
      case "RF": { const value = digits(await ask("RG")); return value === null ? null : Math.min(1, value / RF_MAX_DB); }
      // Tenths of a watt and hundredths of SWR. "SW;" with no number means no RF yet: 0, which is "no reading", not a failure.
      case "RFPOWER_METER_WATTS": { const value = digits(await ask("PC")); return value === null ? null : value / 10; }
      case "SWR": { const text = await ask("SW"); return text === null ? null : text === "" ? 0 : digits(text) === null ? null : digits(text) / 100; }
      default: return null;
    }
  }
  setLevel(name, value) {
    if (typeof value !== "number" || !(value >= 0 && value <= 1)) throw new RigctldError("level value must be 0..1", "invalid");
    if (name === "AF") return this.sendRaw(`AG0${pad(Math.round(value * AF_STEPS), 3)}`);
    if (name === "RF") return this.sendRaw(`RG${pad(Math.round(value * RF_MAX_DB), 3)}`);
    throw new RigctldError(`level "${name}" not allowed`, "invalid");
  }

  async dumpCaps() {
    const caps = await super.dumpCaps();
    return { ...caps, model: "QRP Labs QMX", level: { AF: { get: true, set: true }, RF: { get: true, set: true }, RFPOWER_METER_WATTS: { get: true, set: false }, SWR: { get: true, set: false } }, func: {}, tune: false };
  }

  // The radio's own safety net: with it on, 5 s without a CAT command while transmitting put it back in receive.
  // Session settings, not stored in the radio. Off outside our transmissions so it never cuts somebody at the radio.
  // TA0 clears a tone left by a transmission that was cut, so the next one never starts with it.
  async watchdog(on) {
    for (const cmd of on ? ["TA0", "QC5", "QB1"] : ["QB0", "TA0"]) await this.sendRaw(cmd);
  }
}

// "1_04_004QMX+" -> true from the first firmware with a published CAT manual (1_02_006). A set that an older one refuses would
// leave its "?;" unread in the link.
function hasWatchdog(firmware) {
  const match = /^(\d+)_(\d+)_(\d+)QMX/.exec(firmware ?? "");
  return Boolean(match) && Number(match[1]) * 1e6 + Number(match[2]) * 1e3 + Number(match[3]) >= 1002006;
}

// ---- Front panel (GET /api/qmx) ----

function locator(lat, lon) {
  const x = Math.min(lon + 180, 359.99999), y = Math.min(lat + 90, 179.99999);
  const letter = value => String.fromCharCode(65 + Math.floor(value));
  return letter(x / 20) + letter(y / 10) + Math.floor((x % 20) / 2) + Math.floor(y % 10) +
    letter((x % 2) * 12).toLowerCase() + letter((y % 1) * 24).toLowerCase();
}

// GP+DD.DDDDDD+DDD.DDDDDD+YYYYMMDDHHMMSS. The manual says "longitude east negative": the sign is kept as QMX Manager reads it
// (east positive, the usual convention), so the locator is only shown together with the coordinates it comes from.
function parseGps(text) {
  const match = /^([+-]\d{1,2}\.\d+)([+-]\d{1,3}\.\d+)\+?(\d{14})$/.exec(text ?? "");
  if (!match) return null;
  const lat = Number(match[1]), lon = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return { lat, lon, locator: locator(lat, lon) };
}

// IF, TS-480 format: RIT offset at 16..20 and RIT state at 21, counted after the "IF".
function parseRit(text) {
  const match = /^.{16}([+-]\d{4}|\d{5})([01])/.exec(text ?? "");
  return match ? { hz: Number(match[1]), on: match[2] === "1" } : null;
}

// TBtnns: characters still to be sent, number of decoded characters, the characters.
function parseDecoded(text) {
  const match = /^\d(\d\d)([\s\S]*)$/.exec(text ?? "");
  return match ? match[2].slice(0, Number(match[1])) : "";
}

const TEXT_MAX = 600;
const PANEL_MIN_MS = 900;
const SLOW_EVERY = 10;

// Reads happen only while somebody asks, at most once per PANEL_MIN_MS and shared by every viewer. Reading TB empties the
// radio's own 40-character buffer, so the decoded text is kept here.
function createPanel({ client, now = Date.now, idle = () => true }) {
  const view = { lcd: null, decoded: "", agcDb: null, swrLocked: null, rit: null, gps: null, clock: null };
  let at = -Infinity, round = 0, running = null;
  async function refresh() {
    const steps = [
      ["LC", text => { if (text !== null) view.lcd = text.replace(/[^\x20-\x7e]/g, " ").padEnd(32).slice(0, 32); }],
      ["TB", text => { view.decoded = (view.decoded + parseDecoded(text).replace(/[^\x20-\x7e]/g, "")).slice(-TEXT_MAX); }],
      ["SA", text => { view.agcDb = digits(text); }],
      ["SR", text => { view.swrLocked = text === null ? null : text === "1"; }],
      ["IF", text => { view.rit = parseRit(text); }]
    ];
    if (round++ % SLOW_EVERY === 0) steps.push(
      ["GP", text => { view.gps = parseGps(text); }],
      ["TM", text => {
        const match = /^(\d\d)(\d\d)(\d\d)$/.exec(text ?? "");
        if (!match) { view.clock = null; return; }
        const radio = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
        const drift = ((radio - Math.floor(now() / 1000) % 86400 + 129600) % 86400) - 43200;
        view.clock = { time: `${match[1]}:${match[2]}:${match[3]}`, driftSeconds: drift };
      }]);
    for (const [cmd, store] of steps) {
      if (!idle()) return;
      store(await client.askOptional(cmd));
    }
  }
  return {
    async read() {
      if (!running && idle() && now() - at >= PANEL_MIN_MS) {
        at = now();
        running = refresh().catch(() => {}).finally(() => { running = null; });
      }
      await running;
      return { ...view };
    },
    reset() { Object.assign(view, { lcd: null, decoded: "", agcDb: null, swrLocked: null, rit: null, gps: null, clock: null }); at = -Infinity; round = 0; },
    // After a RIT or clock change the next read is a full one.
    changed() { round = 0; at = -Infinity; }
  };
}

// The set takes effect on arrival, so half a second is added before rounding down (as QMX Manager does).
function clockCommand(nowMs) {
  const date = new Date(nowMs + 500);
  return `TM${pad(date.getUTCHours(), 2)}${pad(date.getUTCMinutes(), 2)}${pad(date.getUTCSeconds(), 2)}`;
}

// RIT is cleared first: RU and RD are absolute or relative depending on a menu setting, and from zero both give the same.
function ritCommands(hz) {
  if (!Number.isInteger(hz) || Math.abs(hz) > RIT_MAX) throw new RigctldError("RIT out of range", "invalid");
  return hz === 0 ? ["RC", "RT0"] : ["RC", `${hz > 0 ? "RU" : "RD"}${Math.abs(hz)}`, "RT1"];
}

// ---- Tones made by the radio (TA) ----

const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

// Plays `tones` ({ hz, ms }) with the radio already keyed. `live()` is asked before every tone and again when it is written.
// Tones follow the clock, not each other: after a delay the late ones are skipped, never squeezed. Resolves true at the end.
async function playTones({ client, tones, leadMs = 0, live, monotonic = () => performance.now(), timeScale = 1 }) {
  const guard = () => { if (!live()) throw new RigctldError("tone refused", "refused"); };
  let due = monotonic() + leadMs / timeScale;
  for (const { hz, ms } of tones) {
    const end = due + ms / timeScale;
    // Windows timers are ~15 ms coarse: sleep most of the wait and yield through the rest, as QMX Manager does.
    if (due - monotonic() > 20) await wait(due - monotonic() - 18);
    while (monotonic() < due) await new Promise(resolve => { setImmediate(resolve); });
    if (!live()) return false;
    if (monotonic() < end) await client.sendRaw(`TA${hz.toFixed(2)}`, { priority: true, guard, idleMs: 100 });
    due = end;
  }
  if (due > monotonic()) await wait(due - monotonic());
  if (!live()) return false;
  // Shaped key-up; the manual asks for a few milliseconds before RX.
  await client.sendRaw("TA0", { priority: true, idleMs: 100 });
  await wait(10);
  return true;
}

module.exports = {
  PROFILE, MODE_CODES, hasWatchdog, RAW_MATCHER, RECEIVE_LINE, TONE_LINE, RIT_MAX, QmxClient, createPanel, clockCommand, ritCommands, playTones,
  parseGps, parseRit, parseDecoded, locator
};
