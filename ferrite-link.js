(function (root) {
  "use strict";
  // Ferrite Link: framing, native channel/contact records, verify-after-write and UTC clock for the RT-950 Ferrite
  // firmware. Written from the documented protocol (FERRITE_CONTRACT.md); transport-agnostic (BLE or a test simulator).
  const R = root.RadioWorkspace = root.RadioWorkspace || {};

  const OP = Object.freeze({ HELLO: 0x01, AUTH: 0x04, USED: 0x15, READ_MANY: 0x17, WRITE_MANY: 0x18, SLOT: 0x16, TUNE: 0x35, MSGS: 0x53, MSG_SEND: 0x54, CLOCK: 0x63, STATE: 0x34 });
  const WHAT = Object.freeze({ CHANNEL: 2, CONTACT: 6, SATELLITE: 12, SAT_INFO: 13 });
  const MAX_PAYLOAD = 240;
  const ANSWER = 0x80; // the radio answers with the request's type and this bit
  // After 10 s without a frame the radio gives the port back to its terminal and the next frame is lost, unless a 0x00 comes first.
  const SYNC_QUIET_MS = 5000;
  const STATUS = Object.freeze(["ok", "trama erronea", "tipo desconocido", "argumento erroneo", "rechazado", "falta el PIN de la radio", "pendiente", "ocupado", "no encontrado", "no válido", "cancelado en la radio"]);
  const BUSY = 7, INVALID = 9;
  // SLOT mask: the fields that follow, in bit order. VFO and ACTIVE carry no bytes.
  const SLOT = Object.freeze({ FREQ: 1, MODE: 2, POWER: 4, RX_TONE: 8, TX_TONE: 16, VFO: 32, ACTIVE: 64, OFFSET: 128 });
  const MODES = Object.freeze({ FM: 0, NFM: 1, AM: 2, WFM: 6, NAM: 7 });
  const CLOCK_MIN = 1577836800, CLOCK_MAX = 4102444800;
  const CONTACT_LEN = 23;
  const PROFILE = Object.freeze({
    id: "radtel-rt950-ferrite", vendor: "Radtel", model: "RT-950 Pro", family: "ferrite", protocol: "ferrite-link",
    frequencyRangeHz: [100000, 1300000000], note: "Ferrite layout only; never use it for Quansheng/F4HWN/Falcon firmware."
  });

  class LinkError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

  function crc16(bytes) {
    let crc = 0xffff;
    for (const b of bytes) {
      crc ^= b << 8;
      for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc;
  }
  function cobsEncode(data) {
    const out = [0]; let codeIdx = 0, code = 1;
    for (const b of data) {
      if (b === 0) { out[codeIdx] = code; codeIdx = out.length; out.push(0); code = 1; }
      else { out.push(b); if (++code === 0xff) { out[codeIdx] = code; codeIdx = out.length; out.push(0); code = 1; } }
    }
    out[codeIdx] = code;
    return Uint8Array.from(out);
  }
  function cobsDecode(data) {
    const out = [];
    for (let i = 0; i < data.length;) {
      const code = data[i++];
      if (code === 0 || i + code - 1 > data.length) throw new LinkError("bad_cobs", "COBS no válido.");
      for (let j = 1; j < code; j++) out.push(data[i++]);
      if (code < 0xff && i < data.length) out.push(0);
    }
    return Uint8Array.from(out);
  }
  function encodeFrame(type, seq, payload = new Uint8Array(0)) {
    if (payload.length > MAX_PAYLOAD) throw new LinkError("too_long", "Carga demasiado larga.");
    const body = new Uint8Array(payload.length + 4);
    body[0] = type; body[1] = seq; body.set(payload, 2);
    const crc = crc16(body.subarray(0, payload.length + 2));
    body[payload.length + 2] = crc & 255; body[payload.length + 3] = crc >> 8;
    const enc = cobsEncode(body);
    const out = new Uint8Array(enc.length + 1);
    out.set(enc);
    return out;
  }
  function decodeFrame(frame) {
    const enc = frame[frame.length - 1] === 0 ? frame.subarray(0, frame.length - 1) : frame;
    const body = cobsDecode(enc);
    if (body.length < 4) throw new LinkError("short_frame", "Trama corta.");
    const crc = body[body.length - 2] | (body[body.length - 1] << 8);
    if (crc16(body.subarray(0, body.length - 2)) !== crc) throw new LinkError("bad_crc", "CRC incorrecto.");
    return { type: body[0], seq: body[1], payload: body.subarray(2, body.length - 2) };
  }
  /** Splits a byte stream on 0x00 delimiters; keeps the unfinished tail. */
  class FrameSplitter {
    constructor() { this.buf = []; }
    push(chunk) {
      const frames = [];
      for (const b of chunk) { this.buf.push(b); if (b === 0) { frames.push(Uint8Array.from(this.buf)); this.buf = []; } }
      return frames;
    }
  }

  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const p16 = v => [v & 255, (v >> 8) & 255];
  const usedPayload = (what, first) => Uint8Array.from([what, ...p16(first)]);
  const readManyPayload = (what, first, count) => Uint8Array.from([what, ...p16(first), ...p16(count)]);
  function writeManyPayload(what, index, record) {
    if (record.length > 255) throw new LinkError("too_long", "Registro demasiado largo.");
    return Uint8Array.from([what, ...p16(index), record.length, ...record]);
  }
  function parseUsed(data) {
    if (data.length < 4) throw new LinkError("short_used", "Respuesta USED incompleta.");
    const used = [], start = u16(data, 2);
    for (let i = 4; i < data.length; i++) for (let bit = 0; bit < 8; bit++) if (data[i] & (1 << bit)) used.push(start + (i - 4) * 8 + bit);
    return { count: u16(data, 0), start, span: (data.length - 4) * 8, used };
  }
  function parseReadMany(data) {
    if (data.length < 2) throw new LinkError("short_read", "Respuesta READ_MANY incompleta.");
    const records = []; let o = 2;
    while (o < data.length) {
      if (o + 3 > data.length || o + 3 + data[o + 2] > data.length) throw new LinkError("short_read", "Registro truncado.");
      records.push({ index: u16(data, o), raw: data.slice(o + 3, o + 3 + data[o + 2]) });
      o += 3 + data[o + 2];
    }
    return { next: u16(data, 0), records };
  }

  /** HELLO after the status: protocol, max payload, authorised, version text, build, caps, own/found layout, lists generation (4),
   *  then the model only when it is not the RT-950 Pro (or it is a flavoured build). */
  function parseHello(d) {
    if (d.length < 4 || d.length < 4 + d[3]) throw new LinkError("bad_hello", "Respuesta HELLO incompleta.");
    if (d[0] !== 1 && d[0] !== 3) throw new LinkError("bad_protocol", `Protocolo Ferrite ${d[0]} no compatible.`);
    const n = d[3], fw = String.fromCharCode(...d.subarray(4, 4 + n));
    return { protocol: d[0], authorised: d[2] !== 0, firmware: /^[\x20-\x7e]+$/.test(fw) ? fw : "unknown", model: d[12 + n] ?? 1 };
  }
  function parseSlot(d) {
    if (d.length < 19) throw new LinkError("short_slot", "Respuesta SLOT incompleta.");
    const offset = u32(d, 14) | 0, split = (d[18] & 1) !== 0, channel = u16(d, 2);
    return { slot: d[0], active: d[1] !== 0, channel: channel === 0xffff ? null : channel, rxHz: u32(d, 4) * 10,
      mode: Object.keys(MODES).find(k => MODES[k] === d[8]) || String(d[8]), power: d[9], txHz: split ? offset * 10 : (u32(d, 4) + offset) * 10,
      split, aprs: (d[18] & 2) !== 0, scanning: (d[18] & 4) !== 0 };
  }

  /** The radio part of STATE: version, active slot, flags (8 = battery low), percent, millivolts. null when it is another layout. */
  function parseBattery(d) {
    if (d.length < 6 || d[0] !== 1 || d[3] > 100) return null;
    return { percent: d[3], volts: u16(d, 4) / 1000, low: (d[2] & 8) !== 0 };
  }

  // ---- Records
  const CALL_RE = /^[A-Z0-9-]{3,9}$/;
  const asciiPrintable = s => /^[\x20-\x7e]*$/.test(s);
  function encodeContact(call, name) {
    const c = String(call).trim().toUpperCase(), n = String(name || "").trim();
    if (!CALL_RE.test(c)) throw new LinkError("bad_callsign", "Indicativo no válido (3-9 de A-Z, 0-9, -).");
    if (n.length > 12 || !asciiPrintable(n)) throw new LinkError("bad_name", "Nombre no válido (max. 12 ASCII imprimibles).");
    const out = new Uint8Array(CONTACT_LEN);
    for (let i = 0; i < c.length; i++) out[i] = c.charCodeAt(i);
    for (let i = 0; i < n.length; i++) out[10 + i] = n.charCodeAt(i);
    return out;
  }
  function decodeContact(raw) {
    if (raw.length !== CONTACT_LEN || raw[22] !== 0) throw new LinkError("bad_contact", "Registro de contacto no válido.");
    const cut = (a, b) => { let e = a; while (e < b && raw[e] !== 0) e++; for (let i = e; i < b; i++) if (raw[i] !== 0) throw new LinkError("bad_contact", "Relleno no válido."); return String.fromCharCode(...raw.subarray(a, e)); };
    const call = cut(0, 10), name = cut(10, 22);
    if (!CALL_RE.test(call) || !asciiPrintable(name)) throw new LinkError("bad_contact", "Contacto no válido.");
    return { callsign: call, name };
  }
  function decodeChannel(index, raw) {
    if (raw.length < 24) throw new LinkError("bad_channel", "Canal truncado.");
    let e = 8; while (e < 24 && raw[e] !== 0) e++;
    const name = String.fromCharCode(...raw.subarray(8, e)).replace(/[^\x20-\x7e]/g, "?");
    return { index, zone: u16(raw, 2), rxHz: u32(raw, 4) * 10, name, native: Array.from(raw, b => b.toString(16).padStart(2, "0")).join("") };
  }
  /** Changes only name and RX; every other native byte is preserved. */
  function editChannel(raw, { name, rxHz }) {
    if (raw.length < 24) throw new LinkError("bad_channel", "Canal truncado.");
    const out = Uint8Array.from(raw);
    if (rxHz !== undefined) {
      if (!Number.isInteger(rxHz) || rxHz % 10 !== 0 || rxHz < PROFILE.frequencyRangeHz[0] || rxHz > PROFILE.frequencyRangeHz[1])
        throw new LinkError("bad_freq", "Frecuencia fuera de rango (0,1-1300 MHz, pasos de 10 Hz).");
      const v = rxHz / 10;
      out[4] = v & 255; out[5] = (v >> 8) & 255; out[6] = (v >> 16) & 255; out[7] = (v >>> 24) & 255;
    }
    if (name !== undefined) {
      if (name.length > 16 || !asciiPrintable(name)) throw new LinkError("bad_name", "Nombre no válido (max. 16 ASCII).");
      out.fill(0, 8, 24);
      for (let i = 0; i < name.length; i++) out[8 + i] = name.charCodeAt(i);
    }
    return out;
  }
  const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  // ---- Client over an injectable transport: transport.send(frameBytes) and transport.onFrame(cb)
  class LinkClient {
    constructor(transport, { timeoutMs = 5000, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = t => clearTimeout(t), now = Date.now, busyMs = 150 } = {}) {
      this.now = now; this.sentAt = -Infinity; this.tail = Promise.resolve(); this.busyMs = busyMs;
      this.t = transport; this.seq = 0; this.pending = new Map(); this.timeoutMs = timeoutMs;
      this.setTimer = setTimer; this.clearTimer = clearTimer; this.identity = null;
      transport.onFrame(frame => {
        let f; try { f = decodeFrame(frame); } catch { return; }
        const p = this.pending.get(f.seq);
        if (p && f.type === (p.type | ANSWER)) { this.pending.delete(f.seq); this.clearTimer(p.timer); p.resolve(f.payload); }
      });
    }
    /** One exchange at a time: the radio holds a single request per port. */
    request(type, payload) {
      const run = this.tail.then(() => this.exchange(type, payload));
      this.tail = run.catch(() => {});
      return run;
    }
    exchange(type, payload) {
      const quiet = this.now() - this.sentAt >= SYNC_QUIET_MS;
      this.sentAt = this.now();
      const seq = this.seq = (this.seq + 1) & 255;
      return new Promise((resolve, reject) => {
        const timer = this.setTimer(() => { this.pending.delete(seq); this.sentAt = -Infinity; reject(new LinkError("timeout", "Sin respuesta del radio.")); }, this.timeoutMs);
        this.pending.set(seq, { type, resolve, timer });
        const frame = encodeFrame(type, seq, payload);
        Promise.resolve().then(() => this.t.send(quiet ? Uint8Array.from([0, ...frame]) : frame)).catch(e => { this.pending.delete(seq); this.clearTimer(timer); reject(e); });
      });
    }
    async ok(type, payload) {
      for (let tries = 0; ; tries++) {
        const r = await this.request(type, payload);
        if (r[0] === 0) return r.subarray(1);
        // busy: nothing was applied, ask again; for the PIN it means locked out, never insist
        if (r[0] === BUSY && type !== OP.AUTH && tries < 20) { await new Promise(res => this.setTimer(res, this.busyMs)); continue; }
        const why = r[0] === INVALID ? String.fromCharCode(...r.subarray(1)).replace(/[^\x20-\x7e]/g, "") : "";
        throw new LinkError("radio_error", `La radio respondió: ${STATUS[r[0]] || "error " + (r[0] ?? "?")}${why ? " (" + why + ")" : ""}.`);
      }
    }
    /** Reading changes nothing, so one lost answer is asked again instead of losing the whole download. */
    async read(type, payload) {
      try { return await this.ok(type, payload); } catch (e) { if (e.code !== "timeout") throw e; return this.ok(type, payload); }
    }
    async hello() {
      this.identity = parseHello(await this.ok(OP.HELLO, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0, ...Array.from("BricoHamsRadioLink", c => c.charCodeAt(0))])));
      return this.identity;
    }
    /** The radio's own PIN (Bluetooth only); sent once, never stored. */
    async authenticate(pin) {
      if (!/^\d{4,6}$/.test(pin)) throw new LinkError("bad_pin", "El PIN tiene de 4 a 6 cifras.");
      await this.ok(OP.AUTH, Uint8Array.from(pin, c => c.charCodeAt(0)));
      return this.hello();
    }
    async readBattery() { return parseBattery(await this.read(OP.STATE, new Uint8Array(0))); }
    async readSlot(slot) { return parseSlot(await this.ok(OP.SLOT, Uint8Array.of(slot))); }
    /** Tunes a slot's VFO and checks what the radio says it has now. Never keys the transmitter. */
    async tuneSlot(slot, { rxHz, mode }) {
      if (!Number.isInteger(rxHz) || rxHz % 10 !== 0 || rxHz < PROFILE.frequencyRangeHz[0] || rxHz > PROFILE.frequencyRangeHz[1]) throw new LinkError("bad_freq", "Frecuencia fuera de rango (0,1-1300 MHz, pasos de 10 Hz).");
      if (!(mode in MODES)) throw new LinkError("bad_mode", "Modo no válido.");
      const v = rxHz / 10;
      const s = parseSlot(await this.ok(OP.SLOT, Uint8Array.from([slot, SLOT.FREQ | SLOT.MODE | SLOT.VFO | SLOT.ACTIVE, ...p16(v & 0xffff), ...p16(v >>> 16), MODES[mode]])));
      if (s.slot !== slot || s.rxHz !== rxHz || s.mode !== mode) throw new LinkError("verify_failed", "La radio no quedó en la frecuencia o el modo pedidos.");
      return s;
    }
    /** Puts a slot on a stored channel (0-based). */
    async tuneChannel(slot, index) {
      await this.ok(OP.SLOT, Uint8Array.of(slot, SLOT.ACTIVE));
      const s = parseSlot(await this.ok(OP.TUNE, Uint8Array.from([slot, 1, ...p16(index)])));
      if (s.channel !== index) throw new LinkError("verify_failed", "La radio no quedó en el canal pedido.");
      return s;
    }
    async readAll(what, { pageSize = 5, maxRecords = 4000, onProgress = () => {} } = {}) {
      const used = { used: [] };
      for (let start = 0, count = 1; start < count;) { // 4000 channels take three answers
        const u = parseUsed(await this.read(OP.USED, usedPayload(what, start)));
        if (u.start !== start || (u.span === 0 && u.count > start)) throw new LinkError("short_used", "Respuesta USED incoherente.");
        used.used.push(...u.used); count = u.count; start += u.span;
        if (!count) break;
      }
      const records = [];
      for (let i = 0; i < used.used.length && records.length <= maxRecords;) {
        const first = used.used[i];
        onProgress(records.length, used.used.length);
        const page = parseReadMany(await this.read(OP.READ_MANY, readManyPayload(what, first, pageSize)));
        if (!page.records.length) throw new LinkError("incomplete", "Descarga incompleta: página vacía en " + first + ".");
        for (const r of page.records) if (used.used.includes(r.index)) records.push(r);
        while (i < used.used.length && used.used[i] < Math.max(page.next, first + 1)) i++;
      }
      const expected = used.used.length;
      if (records.length !== expected) throw new LinkError("incomplete", `Descarga incompleta: ${records.length}/${expected}. No se presenta como completa.`);
      return records;
    }
    /** Write one record, then re-read it and compare byte by byte. Returns {verified, readback}. */
    async writeVerified(what, index, record) {
      const ack = await this.ok(OP.WRITE_MANY, writeManyPayload(what, index, record));
      if (ack.length < 1 || ack[0] !== 1) throw new LinkError("not_confirmed", "El radio no confirmó el registro.");
      if (index === 0xffff) return { verified: null, readback: null };
      const page = parseReadMany(await this.read(OP.READ_MANY, readManyPayload(what, index, 1)));
      const rec = page.records.find(r => r.index === index);
      if (!rec) throw new LinkError("verify_failed", "Escrito, pero la lectura posterior no devolvió el registro.");
      if (!sameBytes(rec.raw, record)) throw new LinkError("verify_failed", "La lectura posterior no coincide con lo escrito.");
      return { verified: true, readback: rec.raw };
    }
    /** Upserts contact by callsign and confirms by listing the contact book. */
    async saveContact(call, name) {
      const record = encodeContact(call, name);
      await this.writeVerified(WHAT.CONTACT, 0xffff, record);
      const all = (await this.readAll(WHAT.CONTACT)).map(r => decodeContact(r.raw));
      const found = all.find(c => c.callsign === call.trim().toUpperCase());
      if (!found || found.name !== String(name || "").trim()) throw new LinkError("verify_failed", "El contacto no aparece tras guardarlo.");
      return found;
    }
    /** Writes edits in order, stops at the first failure and lists what was and was not applied. */
    async writeChannels(edits) {
      const applied = [];
      for (let i = 0; i < edits.length; i++) {
        try { await this.writeVerified(WHAT.CHANNEL, edits[i].index, edits[i].raw); applied.push(edits[i].index); }
        catch (e) { return { ok: false, applied, failed: edits[i].index, pending: edits.slice(i + 1).map(x => x.index), error: e.message }; }
      }
      return { ok: true, applied, failed: null, pending: [] };
    }
    async readClock() {
      const d = await this.ok(OP.CLOCK, new Uint8Array(0));
      if (d.length < 5 || d[4] > 2) throw new LinkError("bad_clock", "Respuesta de reloj no válida.");
      return { utc: u32(d, 0), source: ["none", "gps", "link"][d[4]] };
    }
    async setClock(utcSeconds) {
      if (!Number.isInteger(utcSeconds) || utcSeconds < CLOCK_MIN || utcSeconds >= CLOCK_MAX) throw new LinkError("bad_clock", "Hora UTC fuera de 2020-2100.");
      const d = await this.ok(OP.CLOCK, Uint8Array.from([utcSeconds & 255, (utcSeconds >> 8) & 255, (utcSeconds >> 16) & 255, (utcSeconds >>> 24) & 255]));
      if (d.length < 5 || d[4] > 2) throw new LinkError("bad_clock", "Respuesta de reloj no válida.");
      return { utc: u32(d, 0), source: ["none", "gps", "link"][d[4]] };
    }
    /** Explicit user action: uses the host clock epoch, never a timezone guess. */
    syncClockNow(nowMs = Date.now()) { return this.setClock(Math.floor(nowMs / 1000)); }
  }

  /** Writes stay blocked unless the connected radio identifies as the Ferrite RT-950 profile. */
  function checkProfile(identity) {
    if (!identity || identity.protocol < 1 || identity.model !== 1 || !/^(Ferrite |v)\d+\.\d+/i.test(identity.firmware || "")) return { ok: false, reason: "Identidad del firmware incierta: escritura bloqueada." };
    return { ok: true, profile: PROFILE };
  }

  function exportSnapshot({ identity, channels, contacts, nowMs = Date.now() }) {
    return {
      schema: 1, profile: PROFILE.id, firmware: identity?.firmware || "unknown", protocol: identity?.protocol ?? 0,
      capturedUtc: new Date(nowMs).toISOString(),
      channels: channels.map(c => ({ index: c.index, name: c.name, rxHz: c.rxHz, native: c.native })),
      contacts: contacts.map(c => ({ callsign: c.callsign, name: c.name }))
    };
  }

  const api = { OP, WHAT, MODES, SLOT, ANSWER, PROFILE, parseHello, parseSlot, MAX_PAYLOAD, LinkError, crc16, cobsEncode, cobsDecode, encodeFrame, decodeFrame, FrameSplitter, usedPayload,
    readManyPayload, writeManyPayload, parseUsed, parseReadMany, encodeContact, decodeContact, decodeChannel, editChannel, LinkClient,
    checkProfile, exportSnapshot };
  Object.assign(R, { FerriteLink: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
