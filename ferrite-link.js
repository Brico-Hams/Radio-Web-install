(function (root) {
  "use strict";
  // Ferrite Link: framing, native channel/contact records, verify-after-write and UTC clock for the RT-950 Ferrite
  // firmware. Written from the documented protocol (FERRITE_CONTRACT.md); transport-agnostic (BLE or a test simulator).
  const R = root.RadioWorkspace = root.RadioWorkspace || {};

  const OP = Object.freeze({ HELLO: 0x01, AUTH: 0x04, USED: 0x15, READ_MANY: 0x17, WRITE_MANY: 0x18, MSGS: 0x53, MSG_SEND: 0x54, CLOCK: 0x63 });
  const WHAT = Object.freeze({ CHANNEL: 2, CONTACT: 6, SATELLITE: 12, SAT_INFO: 13 });
  const MAX_PAYLOAD = 240;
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
      if (code === 0 || i + code - 1 > data.length) throw new LinkError("bad_cobs", "COBS no valido.");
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

  // ---- Records
  const CALL_RE = /^[A-Z0-9-]{3,9}$/;
  const asciiPrintable = s => /^[\x20-\x7e]*$/.test(s);
  function encodeContact(call, name) {
    const c = String(call).trim().toUpperCase(), n = String(name || "").trim();
    if (!CALL_RE.test(c)) throw new LinkError("bad_callsign", "Indicativo no valido (3-9 de A-Z, 0-9, -).");
    if (n.length > 12 || !asciiPrintable(n)) throw new LinkError("bad_name", "Nombre no valido (max. 12 ASCII imprimibles).");
    const out = new Uint8Array(CONTACT_LEN);
    for (let i = 0; i < c.length; i++) out[i] = c.charCodeAt(i);
    for (let i = 0; i < n.length; i++) out[10 + i] = n.charCodeAt(i);
    return out;
  }
  function decodeContact(raw) {
    if (raw.length !== CONTACT_LEN || raw[22] !== 0) throw new LinkError("bad_contact", "Registro de contacto no valido.");
    const cut = (a, b) => { let e = a; while (e < b && raw[e] !== 0) e++; for (let i = e; i < b; i++) if (raw[i] !== 0) throw new LinkError("bad_contact", "Relleno no valido."); return String.fromCharCode(...raw.subarray(a, e)); };
    const call = cut(0, 10), name = cut(10, 22);
    if (!CALL_RE.test(call) || !asciiPrintable(name)) throw new LinkError("bad_contact", "Contacto no valido.");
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
      if (name.length > 16 || !asciiPrintable(name)) throw new LinkError("bad_name", "Nombre no valido (max. 16 ASCII).");
      out.fill(0, 8, 24);
      for (let i = 0; i < name.length; i++) out[8 + i] = name.charCodeAt(i);
    }
    return out;
  }
  const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  // ---- Client over an injectable transport: transport.send(frameBytes) and transport.onFrame(cb)
  class LinkClient {
    constructor(transport, { timeoutMs = 5000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
      this.t = transport; this.seq = 0; this.pending = new Map(); this.timeoutMs = timeoutMs;
      this.setTimer = setTimer; this.clearTimer = clearTimer; this.identity = null;
      transport.onFrame(frame => {
        let f; try { f = decodeFrame(frame); } catch { return; }
        const p = this.pending.get(f.seq);
        if (p && p.type === f.type) { this.pending.delete(f.seq); this.clearTimer(p.timer); p.resolve(f.payload); }
      });
    }
    request(type, payload) {
      const seq = this.seq = (this.seq + 1) & 255;
      return new Promise((resolve, reject) => {
        const timer = this.setTimer(() => { this.pending.delete(seq); reject(new LinkError("timeout", "Sin respuesta del radio.")); }, this.timeoutMs);
        this.pending.set(seq, { type, resolve, timer });
        Promise.resolve(this.t.send(encodeFrame(type, seq, payload))).catch(e => { this.pending.delete(seq); this.clearTimer(timer); reject(e); });
      });
    }
    async ok(type, payload) {
      const r = await this.request(type, payload);
      if (r.length < 1 || r[0] !== 0) throw new LinkError("radio_error", "El radio devolvio error " + (r[0] ?? "?") + ".");
      return r.subarray(1);
    }
    async hello() {
      const d = await this.ok(OP.HELLO, Uint8Array.from([3, 0, 0, 0, 0, 0, 0, 0, ...Array.from("BricoHamsRadioLink", c => c.charCodeAt(0))]));
      const len = d[2] ?? 0;
      const fw = d.length >= 3 + len && len > 0 ? String.fromCharCode(...d.subarray(3, 3 + len)) : "";
      this.identity = { protocol: d[0] ?? 0, firmware: /^[\x20-\x7e]+$/.test(fw) ? fw : "unknown" };
      return this.identity;
    }
    async readAll(what, { pageSize = 5, maxRecords = 4000 } = {}) {
      const used = parseUsed(await this.ok(OP.USED, usedPayload(what, 0)));
      const records = [];
      for (let i = 0; i < used.used.length && records.length <= maxRecords;) {
        const first = used.used[i];
        const page = parseReadMany(await this.ok(OP.READ_MANY, readManyPayload(what, first, pageSize)));
        if (!page.records.length) throw new LinkError("incomplete", "Descarga incompleta: pagina vacia en " + first + ".");
        for (const r of page.records) if (used.used.includes(r.index)) records.push(r);
        while (i < used.used.length && used.used[i] < Math.max(page.next, first + 1)) i++;
      }
      const expected = what === WHAT.CONTACT ? used.count : used.used.length;
      if (records.length !== expected) throw new LinkError("incomplete", `Descarga incompleta: ${records.length}/${expected}. No se presenta como completa.`);
      return records;
    }
    /** Write one record, then re-read it and compare byte by byte. Returns {verified, readback}. */
    async writeVerified(what, index, record) {
      const ack = await this.ok(OP.WRITE_MANY, writeManyPayload(what, index, record));
      if (ack.length < 1 || ack[0] !== 1) throw new LinkError("not_confirmed", "El radio no confirmo el registro.");
      if (index === 0xffff) return { verified: null, readback: null };
      const page = parseReadMany(await this.ok(OP.READ_MANY, readManyPayload(what, index, 1)));
      const rec = page.records.find(r => r.index === index);
      if (!rec) throw new LinkError("verify_failed", "Escrito, pero la lectura posterior no devolvio el registro.");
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
      if (d.length < 5 || d[4] > 2) throw new LinkError("bad_clock", "Respuesta de reloj no valida.");
      return { utc: u32(d, 0), source: ["none", "gps", "link"][d[4]] };
    }
    async setClock(utcSeconds) {
      if (!Number.isInteger(utcSeconds) || utcSeconds < CLOCK_MIN || utcSeconds >= CLOCK_MAX) throw new LinkError("bad_clock", "Hora UTC fuera de 2020-2100.");
      const d = await this.ok(OP.CLOCK, Uint8Array.from([utcSeconds & 255, (utcSeconds >> 8) & 255, (utcSeconds >> 16) & 255, (utcSeconds >>> 24) & 255]));
      if (d.length < 5 || d[4] > 2) throw new LinkError("bad_clock", "Respuesta de reloj no valida.");
      return { utc: u32(d, 0), source: ["none", "gps", "link"][d[4]] };
    }
    /** Explicit user action: uses the host clock epoch, never a timezone guess. */
    syncClockNow(nowMs = Date.now()) { return this.setClock(Math.floor(nowMs / 1000)); }
  }

  /** Writes stay blocked unless the connected radio identifies as the Ferrite RT-950 profile. */
  function checkProfile(identity) {
    if (!identity || identity.protocol < 1 || !/^Ferrite/i.test(identity.firmware || "")) return { ok: false, reason: "Identidad del firmware incierta: escritura bloqueada." };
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

  const api = { OP, WHAT, PROFILE, MAX_PAYLOAD, LinkError, crc16, cobsEncode, cobsDecode, encodeFrame, decodeFrame, FrameSplitter, usedPayload,
    readManyPayload, writeManyPayload, parseUsed, parseReadMany, encodeContact, decodeContact, decodeChannel, editChannel, LinkClient,
    checkProfile, exportSnapshot };
  Object.assign(R, { FerriteLink: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
