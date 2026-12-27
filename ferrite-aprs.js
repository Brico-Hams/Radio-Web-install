(function (root) {
  "use strict";
  // APRS messaging for the RT-950 Ferrite link. Two formats are kept apart on purpose:
  //  - internal: conversation records with ids, states and history (this module);
  //  - radio-accepted: the MSG_SEND payload [dstLen][dst][textLen][text]. The radio builds the AX.25/APRS frame itself,
  //    so the payload carries neither the "{id}" suffix nor the ":ADDRESSEE:" padding. previewInfoField() shows what goes on air.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const MAX_TEXT = 67;
  const ADDRESSEE = /^[A-Z0-9-]{1,9}$/;
  const STATE = Object.freeze({ QUEUED: "queued", SENT: "sent", ACKED: "acked", REJECTED: "rejected", FAILED: "failed", RECEIVED: "received" });
  const RADIO_STATE = Object.freeze({ 0: "unread", 1: "read", 2: "pending", 3: "confirmed", 4: "retrying", 5: "failed", 6: "rejected", 7: "cancelled" });

  const UNKNOWN_AGE = 0xffffffff, AGE_SLACK_MS = 5000;

  class AprsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
  function normalizeAddressee(value) {
    const a = String(value || "").trim().toUpperCase();
    if (!ADDRESSEE.test(a)) throw new AprsError("bad_addressee", "Destinatario no valido (1-9 de A-Z, 0-9, -).");
    return a;
  }
  function validateText(text) {
    const t = String(text ?? "");
    if (t.length === 0) throw new AprsError("empty", "El mensaje esta vacio.");
    if (t.length > MAX_TEXT) throw new AprsError("too_long", `Maximo ${MAX_TEXT} caracteres (${t.length}).`);
    if (!/^[\x20-\x7e]+$/.test(t)) throw new AprsError("bad_chars", "Solo ASCII imprimible (sin acentos ni emojis).");
    if (/[|~{]/.test(t)) throw new AprsError("bad_chars", "Los caracteres | ~ { estan reservados por APRS.");
    return t;
  }
  /** Radio-accepted payload for MSG_SEND. */
  function buildSendPayload(addressee, text) {
    const dst = normalizeAddressee(addressee), msg = validateText(text);
    const out = new Uint8Array(2 + dst.length + msg.length);
    out[0] = dst.length;
    for (let i = 0; i < dst.length; i++) out[1 + i] = dst.charCodeAt(i);
    out[1 + dst.length] = msg.length;
    for (let i = 0; i < msg.length; i++) out[2 + dst.length + i] = msg.charCodeAt(i);
    return out;
  }
  /** Informational APRS information field (what the radio will transmit); never sent to the radio by this app. */
  function previewInfoField(addressee, text, id) {
    const dst = normalizeAddressee(addressee), msg = validateText(text);
    if (!Number.isInteger(id) || id < 0 || id > 99999) throw new AprsError("bad_id", "Id de mensaje fuera de 0-99999.");
    return ":" + dst.padEnd(9, " ") + ":" + msg + "{" + id;
  }
  function parseInfoField(info) {
    if (typeof info !== "string" || info.length < 12 || info[0] !== ":" || info[10] !== ":") return null;
    const to = info.slice(1, 10).trim();
    let body = info.slice(11), id = null;
    const m = /\{([A-Za-z0-9]{1,5})$/.exec(body);
    if (m) { id = m[1]; body = body.slice(0, m.index); }
    const ack = /^(ack|rej)([A-Za-z0-9]{1,5})$/.exec(body);
    if (ack) return { to, kind: ack[1], id: ack[2] };
    return { to, kind: "message", text: body, id };
  }
  /** Splits a long text into <=67 char chunks on word boundaries; the user confirms before each chunk is queued. */
  function splitText(text, max = MAX_TEXT) {
    const parts = []; let rest = String(text).trim();
    while (rest.length > max) {
      let cut = rest.lastIndexOf(" ", max);
      if (cut < max / 2) cut = max;
      parts.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
    return parts;
  }

  /**
   * Conversation book with ACK/retry and bounded history. The clock is injected so tests are deterministic.
   * transport.send(payload:Uint8Array) -> Promise; the radio also retries on its own (MSGS states), this layer only
   * resends when the radio never accepted the payload, with exponential backoff and a hard try limit.
   */
  class ChatBook {
    constructor({ now = () => Date.now(), maxHistory = 500, maxTries = 3, baseDelayMs = 30000, maxDelayMs = 600000 } = {}) {
      Object.assign(this, { now, maxHistory, maxTries, baseDelayMs, maxDelayMs });
      this.items = []; this.nextId = 1; this.inFlight = new Set();
    }
    _trim() { if (this.items.length > this.maxHistory) this.items.splice(0, this.items.length - this.maxHistory); }
    queue(addressee, text) {
      const to = normalizeAddressee(addressee), msg = validateText(text);
      const item = { id: this.nextId, peer: to, dir: "out", text: msg, state: STATE.QUEUED, tries: 0, createdMs: this.now(), nextTryMs: this.now(), lastError: "" };
      this.nextId = this.nextId >= 99999 ? 1 : this.nextId + 1;
      this.items.push(item); this._trim();
      return item;
    }
    receive(from, text, ms = this.now()) {
      const item = { id: 0, peer: String(from).toUpperCase(), dir: "in", text: String(text), state: STATE.RECEIVED, tries: 0, createdMs: ms, nextTryMs: 0, lastError: "" };
      this.items.push(item); this._trim();
      return item;
    }
    /** A message read from the radio's tray, added once. The radio gives its age in seconds, or all ones when it does not know it. */
    receiveOnce(from, text, ageS) {
      const peer = String(from).toUpperCase(), known = ageS !== UNKNOWN_AGE, ms = this.now() - (known ? ageS * 1000 : 0);
      if (!ADDRESSEE.test(peer) || this.items.some(i => i.dir === "in" && i.peer === peer && i.text === text && (!known || Math.abs(i.createdMs - ms) < AGE_SLACK_MS))) return null;
      return this.receive(peer, text, ms);
    }
    due() { const t = this.now(); return this.items.filter(i => i.dir === "out" && i.state === STATE.QUEUED && i.nextTryMs <= t); }
    async pump(transport) {
      for (const item of this.due()) {
        if (this.inFlight.has(item) || !this.due().includes(item)) continue; // another pump took it meanwhile
        this.inFlight.add(item);
        item.tries++; item.sentMs = this.now();
        try {
          const answer = await transport.send(buildSendPayload(item.peer, item.text));
          item.state = STATE.SENT;
          item.lastError = answer && answer[0] === 0 ? "guardado en la radio hasta que actives su modo APRS (MENU 0 5 3)" : ""; // 0: it waits for APRS mode
        }
        catch (e) {
          item.lastError = e.message || String(e);
          // No answer does not mean the radio refused it: sending again could put it on the air twice.
          if (e.code === "timeout") { item.state = STATE.SENT; item.lastError = "la radio no contesto: lee la bandeja para saber si lo tiene"; }
          else if (item.tries >= this.maxTries) item.state = STATE.FAILED;
          else item.nextTryMs = this.now() + Math.min(this.baseDelayMs * 2 ** (item.tries - 1), this.maxDelayMs);
        } finally { this.inFlight.delete(item); }
      }
    }
    retry(id) {
      const item = this.items.find(i => i.id === id && i.dir === "out");
      if (!item || (item.state !== STATE.FAILED && item.state !== STATE.REJECTED)) return false;
      Object.assign(item, { state: STATE.QUEUED, tries: 0, nextTryMs: this.now(), lastError: "" });
      return true;
    }
    /** Applies the radio's own status for a sent message (from the MSGS tray) matched by peer, text and time: the same
     *  text sent before ("73") has its own entry in the tray. */
    applyRadioState(peer, text, radioState, ageS = 0) {
      const created = ageS === UNKNOWN_AGE ? Infinity : this.now() - ageS * 1000 + AGE_SLACK_MS;
      const item = this.items.filter(i => i.dir === "out" && i.peer === peer && i.text === text && i.tries > 0 && (i.sentMs || i.createdMs) <= created).pop();
      if (!item || (item.state !== STATE.SENT && item.state !== STATE.QUEUED)) return false;
      const name = RADIO_STATE[radioState];
      if (name === "confirmed") { item.state = STATE.ACKED; item.lastError = ""; }
      else if (name === "failed") { item.state = STATE.FAILED; item.lastError = "El radio agoto los reintentos."; }
      else if (name === "rejected") { item.state = STATE.REJECTED; item.lastError = "El destinatario rechazo el mensaje."; }
      else if (name === "cancelled") { item.state = STATE.FAILED; item.lastError = "Cancelado en la radio."; }
      else if (name === "retrying") item.lastError = ""; // on the air: it no longer waits for APRS mode
      return true;
    }
    conversation(peer) { const p = String(peer).toUpperCase(); return this.items.filter(i => i.peer === p); }
    peers() { return Array.from(new Set(this.items.map(i => i.peer))); }
    toJSON() { return { schema: 1, nextId: this.nextId, items: this.items }; }
    static fromJSON(data, options) {
      const book = new ChatBook(options);
      if (!data || data.schema !== 1 || !Array.isArray(data.items)) throw new AprsError("bad_history", "Historial no valido.");
      for (const i of data.items) {
        if (!i || !["in", "out"].includes(i.dir) || !Object.values(STATE).includes(i.state) || !ADDRESSEE.test(i.peer) || typeof i.text !== "string" || i.text.length > 400)
          throw new AprsError("bad_history", "Historial no valido.");
        book.items.push({ id: i.id | 0, peer: i.peer, dir: i.dir, text: i.text, state: i.state, tries: i.tries | 0, createdMs: Number(i.createdMs) || 0, sentMs: Number(i.sentMs) || 0, nextTryMs: Number(i.nextTryMs) || 0, lastError: String(i.lastError || "").slice(0, 200) });
      }
      book.nextId = Number.isInteger(data.nextId) && data.nextId >= 1 && data.nextId <= 99999 ? data.nextId : 1;
      book._trim();
      return book;
    }
  }

  /** Parses an MSGS tray record list: [incoming][state][tries][age u32][whoLen][who][textLen][text]... */
  function parseTray(data) {
    const out = []; let o = 0;
    while (o < data.length) {
      if (o + 8 > data.length) throw new AprsError("bad_tray", "Bandeja truncada.");
      const rec = { incoming: data[o] === 1, state: RADIO_STATE[data[o + 1]] || "unknown", tries: data[o + 2], ageS: (data[o + 3] | (data[o + 4] << 8) | (data[o + 5] << 16) | (data[o + 6] << 24)) >>> 0 };
      const wl = data[o + 7]; o += 8;
      if (o + wl + 1 > data.length) throw new AprsError("bad_tray", "Bandeja truncada.");
      rec.who = String.fromCharCode(...data.subarray(o, o + wl)); o += wl;
      const tl = data[o++];
      if (o + tl > data.length) throw new AprsError("bad_tray", "Bandeja truncada.");
      rec.text = String.fromCharCode(...data.subarray(o, o + tl)); o += tl;
      out.push(rec);
    }
    return out;
  }

  const api = { MAX_TEXT, STATE, RADIO_STATE, AprsError, normalizeAddressee, validateText, buildSendPayload, previewInfoField, parseInfoField, splitText, ChatBook, parseTray };
  Object.assign(R, { FerriteAprs: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
