"use strict";
// Minimal Hamlib rigctld client (text protocol over TCP). One command in flight at a time, per-command
// timeout, automatic reconnect. The socket factory is injectable so tests can talk to a fake rigctld.
const net = require("node:net");
const { EventEmitter } = require("node:events");

class RigctldError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "RigctldError";
    this.code = code;
  }
}

// Number of reply lines for each "get" command when the rig answers successfully (errors are a single RPRT line).
const GET_LINES = Object.freeze({ f: 1, m: 2, t: 1, l: 1, u: 1, v: 1, s: 2, i: 1, "\\get_vfo_info": 5 });
// Levels/functions the console may touch; anything else is never sent to rigctld.
const LEVEL_NAMES = Object.freeze(["AF", "RF", "RFPOWER", "PREAMP", "ATT", "AGC", "SQL", "IF", "PBT_IN", "PBT_OUT", "NOTCHF", "NOTCHF_RAW"]);
// Levels in hertz: their limits differ from one radio to another.
const HERTZ_LEVELS = Object.freeze(["IF", "NOTCHF"]);
const FUNC_NAMES = Object.freeze(["NB", "NR", "ANF", "MN", "APF", "TUNER", "DUAL_WATCH", "SATMODE"]);
const VFO_OPS = Object.freeze(["CPY", "XCHG"]);
const VFO_NAMES = Object.freeze(["VFOA", "VFOB", "Main", "Sub", "MEM"]);
// Read-only transmit meters, polled while the PTT is on.
const METER_NAMES = Object.freeze(["RFPOWER_METER_WATTS", "SWR", "ALC"]);
// Raw CAT strings: upper-case letters/digits only, and only when the radio entry allows that exact string.
const RAW_FORMAT = /^[A-Z0-9]{1,8}$/;
// FTX-1 (KM, KY0n) and QRP Labs QMX (KS0nn, "KY text", RX) keyer commands of remote-cw.cjs.
const KEYER_FORMAT = /^(KM[1-5][A-Z0-9 /?,.=+\-():@]{1,50}|KY0[0-5]|KS0\d\d|KY [A-Z0-9 /?,.=+\-():@[_]{1,72}|RX);$/;
const MORSE_FORMAT = /^[A-Z0-9 /?,.=+\-():@]{1,80}$/;
// Safety net only: a set normally completes on rigctld's immediate NUL.
const RAW_IDLE_MS = 1000;
// `\dump_caps` has no fixed length: it ends with a RPRT line, or (older builds) simply goes quiet.
const BLOCK_IDLE_MS = 250;

// Lines that cannot key the radio: reads, receive settings and stops. Every other line needs the v2 transmit gate,
// including RF power, the tuner, raw strings and anything added later.
const RECEIVE_LINE = new RegExp(`^(?:${[
  "[fmtvsi]", "\\\\dump_caps", "[lu] [A-Z_]+", "F \\d+", "M [A-Z][A-Z0-9-]* \\d+", "V [A-Za-z]+", "S [01] [A-Za-z]+", "I \\d+", "G (?:CPY|XCHG)", "T 0", "\\\\get_vfo_info VFO[AB]",
  "L (?:AF|RF|PREAMP|ATT|AGC|SQL|PBT_IN|PBT_OUT|NOTCHF|NOTCHF_RAW) \\d+(?:\\.\\d+)?", "L IF -?\\d+", "U (?:NB|NR|ANF|MN|APF|DUAL_WATCH|SATMODE) [01]", "U TUNER 0", "W KY00; 0", "\\\\stop_morse"
].join("|")})$`);

function isReceiveLine(line, cat = null, dual = null) {
  if (RECEIVE_LINE.test(line)) return true;
  const raw = /^W ([A-Z0-9]+); ([;0])$/.exec(line);
  if (raw && dual && (raw[2] === ";" ? [dual.read] : [dual.on, dual.off]).includes(raw[1])) return true;
  if (!raw || !cat) return false;
  const allowed = raw[2] === ";"
    ? [cat.txState, cat.power, cat.status, cat.firmware, cat.tuner?.read, ...Object.values(cat.meters || {}), ...Object.values(cat.sub || {}), ...Object.values(cat.side || {})]
    : [cat.txOff, cat.tuner?.atas?.stop, cat.tuner?.internal?.stop, cat.tuner?.internal?.off];
  return allowed.includes(raw[1]);
}

// RF power set (radio-settings.cjs powerCommand): FTX-1 PC<head><www> or Hamlib L RFPOWER <fraction>. Only via sendPower.
const POWER_SHAPE = /^(?:PC[12]\d{3}|L RFPOWER (?:0(?:\.\d{1,2})?|1(?:\.0{1,2})?))$/;

// Keying mnemonics never allowed on the settings path, with or without the `W ` prefix and trailing `;`:
// PTT/TX/MX/VX/BI/KY/AC/PS0 CAT writes, radio VOX/MOX/BK-IN/QSK/tuner/tune switches, RF power (Task 5) and tune.
const KEYING_DENY = /^(?:T [^0]|G |L RFPOWER|U (?:VOX|MOX|TUNER|TUNE|FBKIN|SBKIN|BKIN|QSK|TUNER) [^0]|(?:W )?(?:TX[0-9]|MX\d|VX\d|BI\d|KY\d|AC\d{2}\d|PC\d|PS\d|VOX|MOX|QSK|TUNE|TUNER)(?:[;\d+-]|$))/i;
// QMX menu set (qmx-menu.cjs): MM<index path>=<value>, no ";" and no "\\". QCX menu set (qcx-menu.cjs): QMm.ss<list index>.
// Menu values without a sourced range: printable ASCII without ";" or "\\" (the radio-settings same-shape writes).
const SETTING_SHAPE = /^(?:L [A-Z0-9_]+ -?\d+(?:\.\d+)?|U [A-Z0-9_]+ [01]|EX\d{3,7}[ -:<-[\]-~]{0,32}|ME\d{4}\.[ -:<-[\]-~]{1,32}|MP\d{3}|MM\d{1,2}(?:\|\d{1,2}){0,3}=[ -:<-[\]-~]{1,16}|QM\d\.\d{2}\d{1,2})$/;

// True only for the exact command the codec built for an authorised item, and never for a keying line.
// rigctld splits "W" arguments on spaces: "W EX00001 002; 0" would send "EX00001" with no ";" (checked with Hamlib
// 4.7.2). A line with a space (Kenwood EX set) goes as "\0xNN" bytes, which rigctld sends exactly.
function rawArgument(line) {
  if (!line.includes(" ")) return `${line};`;
  return [...`${line};`].map(char => `\\0x${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join("");
}

function isSettingsLine(line, approved) {
  if (typeof line !== "string" || typeof approved !== "string" || line !== approved) return false;
  if (!SETTING_SHAPE.test(line) || KEYING_DENY.test(line.trim())) return false;
  return true;
}

function splitTokens(text) {
  return text.trim().split(/\s+(?![^(]*\))/).filter(Boolean);
}

// Modes a radio can offer, with the names of Hamlib 4.7 and in the order of the console. The FTX-1 backend declares modes
// that radio does not have (P25, D-STAR, NXDN) and leaves its C4FM out, so only the real ones are taken.
const RADIO_MODES = Object.freeze(["LSB", "USB", "CW", "CWR", "AM", "AMN", "SAM", "SAL", "SAH", "FM", "FMN", "WFM", "RTTY", "RTTYR", "PKTLSB", "PKTUSB",
  "LSBD1", "USBD1", "LSBD2", "USBD2", "LSBD3", "USBD3", "PKTFM", "FM-D", "PKTFMN", "AM-D", "PSK", "PSKR", "D-STAR", "C4FM", "P25", "DPMR", "NXDN-VN", "NXDN-N", "DCR"]);
const FTX1_MODES = Object.freeze(["LSB", "USB", "CW", "CWR", "AM", "AMN", "FM", "FMN", "RTTY", "RTTYR", "PKTLSB", "PKTUSB", "FM-D", "PSK"]);

// Parses the output of `\dump_caps` into the capabilities the console cares about.
function parseCaps(lines) {
  const caps = { model: "", level: {}, func: {}, tune: false };
  let maker = "";
  const entry = (group, names, name) => {
    if (!names.includes(name)) return null;
    return (group[name] ||= { get: false, set: false });
  };
  for (const raw of lines) {
    const line = String(raw).trim();
    const field = /^([A-Za-z ]+?):\s*(.*)$/.exec(line);
    if (!field) continue;
    const key = field[1].toLowerCase();
    const rest = field[2];
    if (key === "model name") caps.model = rest.replace(/[^\x20-\x7e]/g, "").slice(0, 40);
    else if (key === "mfg name") maker = rest.replace(/[^\x20-\x7e]/g, "").slice(0, 24);
    else if (key === "mode list") { const names = splitTokens(rest); caps.modes = RADIO_MODES.filter(name => names.includes(name)); }
    else if (key === "vfo ops" || key === "vfo op") {
      caps.tune = splitTokens(rest).includes("TUNE");
      caps.vfoOps = splitTokens(rest).filter(name => VFO_OPS.includes(name));
    }
    else if (key === "can set vfo") (caps.vfo ||= {}).set = /^[YE]/.test(rest);
    else if (key === "vfo list") (caps.vfo ||= {}).sides = /\bMain\b/.test(rest) && !/\bVFOA\b/.test(rest);
    else if (key === "can set split vfo") (caps.split ||= {}).set = /^[YE]/.test(rest);
    else if (key === "can set split freq") (caps.split ||= {}).setFreq = /^[YE]/.test(rest);
    // Without a targetable frequency Hamlib reads it by moving the radio to the other VFO: never done here.
    else if (key === "targetable features") caps.split = { ...caps.split, freq: splitTokens(rest).includes("FREQ"), both: ["FREQ", "MODE"].every(name => splitTokens(rest).includes(name)) };
    else if (key === "get level" || key === "set level") {
      const mode = key.startsWith("get") ? "get" : "set";
      for (const token of splitTokens(rest)) {
        const parsed = /^([A-Z0-9_]+)(?:\((.*)\))?$/.exec(token);
        const item = parsed && entry(caps.level, [...LEVEL_NAMES, ...METER_NAMES], parsed[1]);
        if (!item) continue;
        item[mode] = true;
        const limits = HERTZ_LEVELS.includes(parsed[1]) && /^(-?\d+)\.\.(-?\d+)\/(\d+)$/.exec(parsed[2] || "");
        if (limits) item.range = limits.slice(1).map(Number);
        if (parsed[2] && !parsed[2].includes("..")) {
          const values = parsed[2].split(/[,\s]+/).map(part => Number.parseInt(part, 10)).filter(value => Number.isInteger(value) && value > 0);
          if (values.length) item.values = [...new Set([...(item.values || []), ...values])];
        }
      }
    } else if (key === "get functions" || key === "set functions") {
      const mode = key.startsWith("get") ? "get" : "set";
      for (const token of splitTokens(rest)) {
        const item = entry(caps.func, FUNC_NAMES, token);
        if (item) item[mode] = true;
      }
    }
  }
  if (caps.modes && /^FTX-1\b/.test(caps.model)) caps.modes = caps.modes.filter(name => FTX1_MODES.includes(name));
  caps.model = [maker, caps.model].filter(Boolean).join(" ");
  return caps;
}

const REALIGN_TRIES = 3;
const DRAIN_BYTES = 100;
const DRAIN_TIMEOUT_MS = 8000;

class RigctldClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.host = options.host || "127.0.0.1";
    this.port = options.port || 4532;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.reconnectMs = options.reconnectMs ?? 3000;
    this.rawAllow = new Set(options.rawAllow || []);
    // Exact-shape matchers for sourced commands longer than RAW_FORMAT (FTX-1 EX menu, see radio-settings.cjs).
    this.rawMatchers = (options.rawMatchers || []).filter(matcher => matcher instanceof RegExp);
    // Menu write shapes for sendSetting only (the exact line the settings service built); never used by sendRaw.
    // Direct CAT set commands of the settings service (FTX-1), also for sendSetting only.
    this.catMatchers = (options.catMatchers || []).filter(matcher => matcher instanceof RegExp);
    this.settingMatchers = (options.settingMatchers || []).filter(matcher => matcher instanceof RegExp);
    this.rawIdleMs = options.rawIdleMs ?? RAW_IDLE_MS;
    // Called with each line right before it is written. It refuses the line by throwing.
    this.authorize = options.authorize || null;
    // Agent's TX state: true/false, or null when unknown. The settings path needs a confirmed false.
    this.isTransmitting = options.isTransmitting || null;
    this.socketFactory = options.socketFactory || ((port, host) => net.connect({ port, host }));
    this.connected = false;
    this.socket = null;
    this.running = false;
    this.queue = [];
    this.current = null;
    this.buffer = "";
    this.lines = [];
    this.ghosts = [];
    // Raw replies one or more steps late (see readAligned): a drain is due.
    this.shifted = false;
    this.draining = null;
    this.unaligned = new Set();
    this.reconnectTimer = null;
  }

  // Commands queued behind the one in flight.
  get pending() { return this.queue.length; }

  start() {
    if (this.running) return;
    this.running = true;
    this.connect();
  }

  stop() {
    this.running = false;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const socket = this.socket;
    this.socket = null;
    this.dropConnection(new RigctldError("client stopped", "stopped"), false);
    if (socket) socket.destroy();
  }

  connect() {
    if (!this.running || this.socket) return;
    let socket;
    try {
      socket = this.socketFactory(this.port, this.host);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.setEncoding?.("utf8");
    socket.setNoDelay?.(true);
    socket.on("connect", () => {
      if (this.socket !== socket) return;
      this.connected = true;
      this.buffer = "";
      this.lines = [];
      this.emit("connect");
      this.pump();
    });
    socket.on("data", chunk => {
      if (this.socket !== socket) return;
      this.buffer += chunk;
      this.consume();
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.dropConnection(new RigctldError("rigctld disconnected", "disconnected"), true);
      this.scheduleReconnect();
    });
  }

  scheduleReconnect() {
    if (!this.running || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, this.reconnectMs);
    this.reconnectTimer.unref?.();
  }

  dropConnection(error, emit) {
    const wasConnected = this.connected;
    this.connected = false;
    const pending = [this.current, ...this.queue].filter(Boolean);
    this.current = null;
    this.queue = [];
    this.buffer = "";
    this.lines = [];
    for (const item of pending) {
      clearTimeout(item.timer);
      clearTimeout(item.idle);
      item.reject(error);
    }
    if (emit && wasConnected) this.emit("disconnect");
  }

  // Queue one rigctld command. `priority` jumps ahead of waiting commands (used for PTT off);
  // `block` collects a variable-length reply (`\dump_caps`).
  // `guard` runs right before the command is written, after any wait in the queue. It refuses the command by throwing.
  send(line, { priority = false, block = false, raw = false, read = false, idleMs = 0, timeoutMs = 0, abandon = false, guard = null, fresh = false, settings = false, expected = GET_LINES[line.split(" ")[0]] || 0 } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        reject(new RigctldError("rigctld not connected", "disconnected"));
        return;
      }
      const item = { line, block, raw, read, idleMs, timeoutMs, abandon, guard, fresh, settings, cmd: raw ? line.split(" ")[1].replace(";", "") : "", queuedAt: Date.now(), expected, resolve, reject,       timer: null, idle: null };
      if (priority) this.queue.unshift(item); else this.queue.push(item);
      this.pump();
    });
  }

  // Age in ms of the oldest command still waiting for an answer (in flight or queued); 0 when idle.
  oldestPendingMs() {
    const items = [this.current, ...this.queue].filter(Boolean);
    return items.length ? Date.now() - Math.min(...items.map(item => item.queuedAt)) : 0;
  }

  // Queues several commands while the pump is paused, so none is dispatched before the whole batch is in place.
  holdPump(fn) {
    this.pumpHeld = (this.pumpHeld || 0) + 1;
    try { return fn(); } finally { this.pumpHeld -= 1; this.pump(); }
  }

  pump() {
    if (this.pumpHeld || this.current || !this.connected || !this.queue.length || !this.socket) return;
    const item = this.queue.shift();
    this.current = item;
    this.lines = [];
    if ((this.authorize && !item.settings) || item.guard) {
      let allowed = false;
      let refusal = null;
      try {
        if (!item.settings) this.authorize?.(item.line);
        item.guard?.();
        allowed = true;
      } catch (error) { refusal = error; }
      // The checks may have closed the connection, which already rejected this command.
      if (this.current !== item) return;
      if (!allowed) { this.finish(item, refusal || new RigctldError("command refused", "refused")); return; }
    }
    // A `fresh` read never trusts the stream after an earlier read of its command went unanswered: ghosts of the
    // same command younger than FRESH_GHOST_MS are kept (their late reply is discarded), an older one means the
    // reply may be lost or still arriving, so the connection is dropped and resynchronised.
    const nowMs = Date.now();
    if (item.fresh && this.ghosts.some(ghost => ghost.cmd === item.cmd && nowMs - ghost.at >= FRESH_GHOST_MS)) {
      this.dropForTimeout(item, `rigctld pending late reply before "${item.line}"`);
      return;
    }
    this.ghosts = this.ghosts.filter(ghost => nowMs - ghost.at < GHOST_TTL_MS && (item.fresh || ghost.cmd !== item.cmd));
    item.timer = setTimeout(() => {
      if (this.current !== item) return;
      // A fresh read that timed out never leaves a ghost: a late reply could be read later as a new answer.
      if (item.abandon && item.raw && item.read && !item.fresh) {
        // The late reply is recognised by its command prefix and discarded; the connection stays up.
        this.ghosts.push({ cmd: item.cmd, at: Date.now() });
        this.buffer = "";
        this.finish(item, new RigctldError(`rigctld timeout on "${item.line}"`, "timeout"));
        return;
      }
      // A late answer would desynchronise the stream: drop the connection and reconnect.
      this.dropForTimeout(item, `rigctld timeout on "${item.line}"`);
    }, item.timeoutMs || this.timeoutMs);
    this.socket.write(`${item.line}\n`);
    // A raw set the radio does not answer must not drop the connection: it just goes quiet.
    if (item.raw && !item.read) this.armRawIdle(item);
  }

  dropForTimeout(item, message) {
    const socket = this.socket;
    this.socket = null;
    this.dropConnection(new RigctldError(message, "timeout"), true);
    socket?.destroy();
    this.scheduleReconnect();
  }

  armRawIdle(item) {
    clearTimeout(item.idle);
    item.idle = setTimeout(() => {
      if (this.current === item) this.finishRaw(item, this.buffer);
    }, item.idleMs || this.rawIdleMs);
  }

  // Raw replies end with NUL (e.g. "PC2010;\0"); a rejected command answers "?;".
  consumeRaw(item) {
    this.discardGhostReplies();
    if (!this.buffer) return;
    // Hamlib 4.7.2 may prefix a report with NUL bytes; in raw mode NUL is also the terminator, so only tolerate it before RPRT.
    const report = /^[\0 \t]*RPRT[ \t]+(-?\d+)[ \t]*\r?\n/.exec(this.buffer);
    if (report) {
      this.buffer = this.buffer.slice(report[0].length);
      const code = Number(report[1]);
      this.finish(item, code === 0 ? null : new RigctldError(`rigctld error RPRT ${code}`, code), code === 0 ? null : undefined);
      return;
    }
    // A command sent as hex bytes (sendKeyer) is answered with a line end instead of a NUL.
    const end = this.buffer.search(item.line.includes("\\0x") ? /[\0\n]/ : /\0/);
    if (end >= 0) {
      const text = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      this.finishRaw(item, text);
      return;
    }
    // No terminator seen: whatever arrived counts as the reply once the line goes quiet.
    this.armRawIdle(item);
  }

  // Drops complete replies that belong to abandoned (timed-out) reads.
  discardGhostReplies() {
    let end;
    while (this.ghosts.length && (end = this.buffer.indexOf("\0")) >= 0) {
      const index = this.ghosts.findIndex(ghost => this.buffer.startsWith(ghost.cmd));
      if (index < 0) return;
      this.ghosts.splice(index, 1);
      this.buffer = this.buffer.slice(end + 1);
    }
  }

  finishRaw(item, text) {
    this.buffer = "";
    const reply = String(text).replace(/[\0\r\n]/g, "").trim();
    if (reply.startsWith("?")) this.finish(item, new RigctldError("radio rejected the raw command", "rejected"));
    else this.finish(item, null, reply || null);
  }

  consume() {
    if (!this.current) { this.discardGhostReplies(); this.buffer = ""; return; }
    if (this.current.raw) { this.consumeRaw(this.current); return; }
    let index;
    while ((index = this.buffer.indexOf("\n")) >= 0) {
      // Hamlib 4.7.2 can emit stray NUL bytes (e.g. "\0RPRT 0"); they are never part of a reply line.
      const line = this.buffer.slice(0, index).replace(/\0/g, "").replace(/\r$/, "");
      this.buffer = this.buffer.slice(index + 1);
      if (!this.current) continue;
      this.lines.push(line);
      this.settle();
    }
  }

  settle() {
    const item = this.current;
    const first = this.lines[0];
    // Hamlib 4.7.2 can answer " RPRT 0" with a leading space: surrounding whitespace is not an error.
    const report = /^\s*RPRT\s+(-?\d+)\s*$/.exec(first);
    let done = false;
    let error = null;
    let result = null;
    if (report) {
      done = true;
      const code = Number(report[1]);
      if (code === 0) result = [];
      else error = new RigctldError(`rigctld error RPRT ${code}`, code);
    } else if (item.block) {
      const last = /^\s*RPRT\s+(-?\d+)\s*$/.exec(this.lines[this.lines.length - 1]);
      if (last) {
        done = true;
        if (Number(last[1]) === 0) result = this.lines.slice(0, -1);
        else error = new RigctldError(`rigctld error RPRT ${last[1]}`, Number(last[1]));
      } else {
        clearTimeout(item.idle);
        item.idle = setTimeout(() => {
          if (this.current !== item) return;
          this.finish(item, null, this.lines.slice());
        }, BLOCK_IDLE_MS);
        return;
      }
    } else if (item.expected && this.lines.length >= item.expected) {
      done = true;
      result = this.lines.slice();
    } else if (!item.expected) {
      done = true;
      error = new RigctldError(`unexpected reply "${first}"`, "protocol");
    }
    if (!done) return;
    this.finish(item, error, result);
  }

  finish(item, error, result) {
    clearTimeout(item.timer);
    clearTimeout(item.idle);
    this.current = null;
    this.lines = [];
    if (error) item.reject(error); else item.resolve(result);
    this.pump();
  }

  async getFreq() {
    const [reply] = await this.send("f");
    const hz = Number(reply);
    if (!Number.isFinite(hz)) throw new RigctldError(`bad frequency "${reply}"`, "protocol");
    return Math.round(hz);
  }

  setFreq(hz) { return this.send(`F ${hz}`); }

  async getMode() {
    const [mode, passband] = await this.send("m");
    return { mode: mode.trim(), passband: Number.parseInt(passband, 10) || 0 };
  }

  setMode(mode, passband = 0) { return this.send(`M ${mode} ${passband}`); }

  // `strict` gives null for a reply that is not a valid PTT state, so it is never taken as "receiving".
  async getPtt({ strict = false, timeoutMs = 0 } = {}) {
    const [reply] = await this.send("t", { timeoutMs });
    if (strict && !/^[0-3]$/.test(reply.trim())) return null;
    return Number(reply) > 0;
  }

  setPtt(on, options) { return this.send(`T ${on ? 1 : 0}`, options); }

  // Signal strength in dB relative to S9; null when the rig does not support it.
  async getStrength() {
    try {
      const [reply] = await this.send("l STRENGTH");
      const value = Number(reply);
      return Number.isFinite(value) ? value : null;
    } catch (error) {
      if (error instanceof RigctldError && typeof error.code === "number") return null;
      throw error;
    }
  }

  async getVfo() {
    const [reply] = await this.send("v");
    return reply.trim();
  }

  setVfo(vfo) {
    if (!VFO_NAMES.includes(vfo)) throw new RigctldError(`vfo "${vfo}" not allowed`, "invalid");
    return this.send(`V ${vfo}`);
  }

  vfoOp(op) {
    if (!VFO_OPS.includes(op)) throw new RigctldError(`vfo op "${op}" not allowed`, "invalid");
    return this.send(`G ${op}`);
  }

  async getSplit() {
    const [split, txVfo] = await this.send("s");
    return { split: Number(split) > 0, txVfo: txVfo.trim() };
  }

  setSplit(on, txVfo = "VFOB") {
    if (!VFO_NAMES.includes(txVfo)) throw new RigctldError(`vfo "${txVfo}" not allowed`, "invalid"); return this.send(`S ${on ? 1 : 0} ${txVfo}`); }

  // Transmit frequency in split. Hamlib answers 0 while it does not know it.
  async getSplitFreq() {
    const [reply] = await this.send("i");
    const value = Number(reply);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }

  // Frequency of the VFO not in use. Only for radios where Hamlib reads frequency and mode without changing VFO (caps.split.both).
  async getOtherFreq(vfo) {
    if (!["VFOA", "VFOB"].includes(vfo)) throw new RigctldError("VFO not allowed", "invalid");
    const value = Number((await this.send(`\\get_vfo_info ${vfo}`))[0]);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }

  setSplitFreq(freq) {
    if (!Number.isSafeInteger(freq) || freq <= 0) throw new RigctldError("split frequency not allowed", "invalid");
    return this.send(`I ${freq}`);
  }

  // Level value, or null when the rig does not support/answer it (RPRT error).
  async getLevel(name, { timeoutMs = 0 } = {}) {
    if (!LEVEL_NAMES.includes(name) && !METER_NAMES.includes(name)) throw new RigctldError(`level "${name}" not allowed`, "invalid");
    try {
      const [reply] = await this.send(`l ${name}`, { timeoutMs });
      const value = Number(reply);
      return Number.isFinite(value) ? value : null;
    } catch (error) {
      if (error instanceof RigctldError && typeof error.code === "number") return null;
      throw error;
    }
  }

  setLevel(name, value) {
    if (!LEVEL_NAMES.includes(name)) throw new RigctldError(`level "${name}" not allowed`, "invalid");
    if (typeof value !== "number" || !Number.isFinite(value)) throw new RigctldError("level value must be a number", "invalid");
    return this.send(`L ${name} ${value}`);
  }

  async getFunc(name) {
    if (!FUNC_NAMES.includes(name)) throw new RigctldError(`function "${name}" not allowed`, "invalid");
    try {
      const [reply] = await this.send(`u ${name}`);
      const value = Number(reply);
      return Number.isFinite(value) ? value > 0 : null;
    } catch (error) {
      if (error instanceof RigctldError && typeof error.code === "number") return null;
      throw error;
    }
  }

  setFunc(name, on, options) {
    if (!FUNC_NAMES.includes(name)) throw new RigctldError(`function "${name}" not allowed`, "invalid");
    return this.send(`U ${name} ${on ? 1 : 0}`, options);
  }

  tune(options) { return this.send("G TUNE", options); }

  // Raw CAT through rigctld's `W` command. `read` commands wait for the reply; others resolve with null
  // on rigctld's single NUL (or after a long safety silence). Rejects with code "rejected" on a "?;" reply.
  // `abandon`: a timed-out read is dropped without reconnecting; its late reply is discarded by command prefix.
  sendRaw(cmd, { priority = false, read = false, idleMs = 0, timeoutMs = 0, abandon = false, guard = null, fresh = false } = {}) {
    const matched = typeof cmd === "string" && cmd.length <= 24 && this.rawMatchers.some(matcher => matcher.test(cmd));
    if (!matched && (typeof cmd !== "string" || !RAW_FORMAT.test(cmd) || !this.rawAllow.has(cmd))) {
      return Promise.reject(new RigctldError("raw command not allowed", "invalid"));
    }
    // Sets use expected reply length 0 ("; 0"): rigctld answers a single NUL at once. The "; ;" terminator form
    // makes it wait ~1.8 s for a reply the radio never sends, blocking every following command.
    const send = () => this.send(read ? `W ${cmd}; ;` : `W ${cmd}; 0`, { priority, raw: true, read, idleMs, timeoutMs, abandon, guard, fresh });
    return read ? this.readAligned(cmd, send) : send();
  }

  // What the answer to `cmd` must start with.
  replyHead(cmd) { return cmd; }

  // One reply nobody read (a refused set, a late answer) makes Hamlib 4.7.2 hand out every later raw reply one step late, for
  // good: ordinary commands and a new connection do not clear it (checked on an FTX-1, 2026-12-24). A reply to another command
  // is therefore never returned as the answer: in RX the backlog is drained, in TX (no time for that) the question is repeated.
  async readAligned(cmd, send) {
    const wrong = reply => typeof reply === "string" && !reply.startsWith(this.replyHead(cmd)) && !this.unaligned.has(cmd);
    if (this.shifted) await this.drain(cmd);
    let reply = await send();
    let drained = false;
    for (let tries = 0; wrong(reply) && tries < REALIGN_TRIES; tries += 1) {
      if (!this.shifted) this.emit("shifted", { cmd, reply });
      this.shifted = true;
      drained = await this.drain(cmd) || drained;
      reply = await send();
    }
    // Still different right after a drain: this radio simply answers that way.
    if (wrong(reply) && drained) this.unaligned.add(cmd);
    return reply;
  }

  // Asks for more bytes than there can be, so rigctld reads everything pending until its own timeout (2.2 s). It answers nothing,
  // hence the frequency read behind it. It blocks the radio, so it runs only while the agent confirms RX.
  drain(cmd) {
    if (this.draining) return this.draining;
    if (this.isTransmitting?.() !== false) return Promise.resolve(false);
    const guard = () => { if (this.isTransmitting() !== false) throw new RigctldError("drain refused", "refused"); };
    this.draining = this.send(`W ${cmd}; ${DRAIN_BYTES}\nf`, { timeoutMs: DRAIN_TIMEOUT_MS, guard, settings: true, expected: 1 })
      .then(() => { this.shifted = false; return true; }, () => false)
      .finally(() => { this.draining = null; });
    return this.draining;
  }

  // Settings write that never opens the TX gate: only the exact `approved` command built by the catalog codec,
  // never a keying line, and only while the agent confirms RX. TX state is checked again when the line is written.
  sendSetting(line, { approved, timeoutMs = 0, idleMs = 0 } = {}) {
    const refused = () => new RigctldError("settings-path-refused", "refused");
    const cat = typeof line === "string" && line === approved && !KEYING_DENY.test(line) && this.catMatchers.some(matcher => matcher.test(line));
    if (!(cat || isSettingsLine(line, approved)) || !this.isTransmitting || this.isTransmitting() !== false) return Promise.reject(refused());
    const guard = () => { if (this.isTransmitting() !== false) throw refused(); };
    if (cat || /^(?:EX|MM|ME|MP)/.test(line)) {
      if (!cat && ![...this.rawMatchers, ...this.settingMatchers].some(matcher => matcher.test(line))) return Promise.reject(refused());
      return this.send(`W ${rawArgument(line)} 0`, { raw: true, timeoutMs, idleMs, guard, settings: true });
    }
    return this.send(line, { timeoutMs, guard, settings: true });
  }

  // RF power write: only the exact line the power codec built, only while the agent confirms RX (checked again on write).
  sendPower(line, { approved, timeoutMs = 0 } = {}) {
    const refused = () => new RigctldError("power-path-refused", "refused");
    if (typeof line !== "string" || line !== approved || !POWER_SHAPE.test(line) || !this.isTransmitting || this.isTransmitting() !== false) return Promise.reject(refused());
    const guard = () => { if (this.isTransmitting() !== false) throw refused(); };
    if (line.startsWith("PC")) return this.send(`W ${line}; 0`, { raw: true, timeoutMs, guard, settings: true });
    return this.send(line, { timeoutMs, guard, settings: true });
  }

  // CW keyer commands built by remote-cw.cjs: FTX-1 `KM<slot><text>;` / `KY0<slot>;` / `KY00;` as raw CAT (docs/FTX1-KNOWLEDGE.md).
  sendKeyer(cmd, { priority = false, guard = null } = {}) {
    if (typeof cmd !== "string" || !KEYER_FORMAT.test(cmd)) return Promise.reject(new RigctldError("keyer command not allowed", "invalid"));
    // rigctld splits its line at spaces, so a text with spaces reached the radio cut short: its bytes go as \0xNN instead.
    const line = cmd.includes(" ") ? [...cmd].map(char => `\\0x${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join("") : cmd;
    return this.send(`W ${line} 0`, { priority, raw: true, guard });
  }

  // Hamlib send_morse (`b`), the generic baseline for radios without a sourced native keyer command.
  sendMorse(text, options) {
    if (typeof text !== "string" || !MORSE_FORMAT.test(text)) return Promise.reject(new RigctldError("morse text not allowed", "invalid"));
    return this.send(`b ${text}`, options);
  }

  // Ends what `b` left in the radio's keyer (CI-V 17 FF on Icom). A model without it answers with an error.
  stopMorse(options) {
    return this.send("\\stop_morse", options);
  }

  setKeyerSpeed(wpm, options) {
    if (!Number.isInteger(wpm) || wpm < 5 || wpm > 60) return Promise.reject(new RigctldError("keyer speed not allowed", "invalid"));
    return this.send(`L KEYSPD ${wpm}`, options);
  }

  async dumpCaps() {
    return parseCaps(await this.send("\\dump_caps", { block: true }));
  }
}

const STOP_IDLE_MS = 100;
const GHOST_TTL_MS = 10_000;
const FRESH_GHOST_MS = 3000;

function withinMs(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new RigctldError(`no answer within ${ms} ms`, "timeout")), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// Stops any transmission, in this order: tuner stop (only when a tune may be active, or the tuner is an ATAS whose
// stop is harmless), raw txOff, then Hamlib `T 0`. Every step has queue priority and none waits more than `stepMs`
// for the previous one. Resolves true when all steps were acknowledged.
async function stopSequence(client, { cat = null, tunerKind = "internal", tuner = false, stepMs = 1000, log = () => {}, ptt = true } = {}) {
  const steps = [];
  const tunerStop = cat?.tuner?.[tunerKind]?.stop;
  if (tunerStop && (tuner || tunerKind === "atas")) steps.push([tunerStop, () => client.sendRaw(tunerStop, { priority: true, idleMs: STOP_IDLE_MS })]);
  // `ptt: false` leaves the PTT alone (it may be in-person TX); only the tuner stop is sent.
  if (ptt && cat?.txOff) steps.push([cat.txOff, () => client.sendRaw(cat.txOff, { priority: true, idleMs: STOP_IDLE_MS })]);
  if (ptt) steps.push(["T 0", () => client.setPtt(false, { priority: true })]);
  // Every step is queued at once (last first, so the head of the queue keeps the order): no queued meter or tune
  // poll can slip in between two stop commands. Each step still gets its own stepMs once its turn comes.
  const started = [];
  const queueAll = () => {
    for (const [name, run] of [...steps].reverse()) {
      const pending = run();
      pending.catch(() => {});
      started.unshift([name, pending]);
    }
  };
  if (typeof client.holdPump === "function") client.holdPump(queueAll); else queueAll();
  let ok = true;
  for (const [name, pending] of started) {
    try { await withinMs(pending, stepMs); } catch (error) { ok = false; log(`stop ${name} failed: ${error.message}`); }
  }
  return ok;
}

module.exports = { RigctldClient, RigctldError, parseCaps, stopSequence, isReceiveLine, isSettingsLine, KEYING_DENY, RECEIVE_LINE, RADIO_MODES, LEVEL_NAMES, FUNC_NAMES, VFO_NAMES, METER_NAMES };
