(function (root) {
  "use strict";
  // Fox Hunt link (FHE1 events) following Fox_Hunt_Beacon-Secure-Firmware SERVER_API.md.
  // The web client is its own node: it never holds a beacon's key. Events are queued, signed and uploaded over HTTPS with
  // idempotent retry; position stays local-only metadata (it is not part of the signed line).
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const H = typeof module !== "undefined" ? require("./ferrite-hash.js") : R.FerriteHash;

  const MAX_LINE = 400, MAX_PLAYER = 24, MAX_FOX = 8, U32 = 0xffffffff;
  const SOURCES = ["none", "gps", "net"];
  class FoxError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

  function pctEncode(text) {
    let out = "";
    for (const b of H.utf8(text)) {
      const ch = String.fromCharCode(b);
      out += /[A-Za-z0-9._:@ -]/.test(ch) ? ch : "%" + b.toString(16).toUpperCase().padStart(2, "0");
    }
    return out;
  }
  function pctDecode(text) {
    if (/%(?![0-9A-F]{2})/.test(text)) throw new FoxError("bad_encoding");
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "%") { bytes.push(parseInt(text.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(text.charCodeAt(i));
    }
    try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes)); } catch { throw new FoxError("bad_encoding"); }
  }
  const NODE_ID = /^[0-9A-F]{12}$/;
  const UID = /^[0-9A-F]{2}(:[0-9A-F]{2}){3}$|^[0-9A-F]{2}(:[0-9A-F]{2}){6}$|^[0-9A-F]{2}(:[0-9A-F]{2}){9}$/;
  const sigOf = (key, body) => H.toHex(H.hmacSha256(key, H.utf8(body))).slice(0, 32);

  function checkEvent(e) {
    if (!NODE_ID.test(e.nodeId)) throw new FoxError("bad_node");
    if (!Number.isInteger(e.seq) || e.seq < 1 || e.seq > U32) throw new FoxError("bad_seq");
    if (!UID.test(e.uid)) throw new FoxError("bad_uid");
    if (H.utf8(e.player).length > MAX_PLAYER || e.player.length === 0) throw new FoxError("bad_player");
    if (H.utf8(e.fox).length > MAX_FOX || e.fox.length === 0) throw new FoxError("bad_fox");
    if (![0, 1, 2].includes(e.timeSrc)) throw new FoxError("bad_time_source");
    if (!Number.isInteger(e.utc) || e.utc < 0 || e.utc > U32 || (e.timeSrc === 0 && e.utc !== 0)) throw new FoxError("bad_utc");
    if (!Number.isInteger(e.uptimeMs) || e.uptimeMs < 0 || e.uptimeMs > U32) throw new FoxError("bad_uptime");
  }
  function encodeLine(e, key) {
    checkEvent(e);
    if (!(key instanceof Uint8Array) || key.length < 16) throw new FoxError("bad_key");
    const body = ["FHE1", e.nodeId, e.seq, "NFC", e.uid, pctEncode(e.player), pctEncode(e.fox), e.timeSrc, e.utc, e.uptimeMs].join(",");
    const line = body + "," + sigOf(key, body);
    if (line.length > MAX_LINE || /[\u0000-\u001f\u007f]/.test(line)) throw new FoxError("bad_line");
    return line;
  }
  /** Parses and authenticates a line; it must also re-encode to exactly the same text (canonical form). */
  function decodeLine(line, key) {
    if (typeof line !== "string" || line.length > MAX_LINE) throw new FoxError("bad_line");
    const f = line.split(",");
    if (f.length !== 11 || f[0] !== "FHE1" || f[3] !== "NFC") throw new FoxError("bad_line");
    const num = s => { if (!/^(0|[1-9][0-9]*)$/.test(s)) throw new FoxError("bad_number"); return Number(s); };
    const e = { nodeId: f[1], seq: num(f[2]), uid: f[4], player: pctDecode(f[5]), fox: pctDecode(f[6]), timeSrc: num(f[7]), utc: num(f[8]), uptimeMs: num(f[9]) };
    const body = f.slice(0, 10).join(",");
    if (!H.constantTimeEqual(H.utf8(sigOf(key, body)), H.utf8(f[10]))) throw new FoxError("bad_signature");
    if (encodeLine(e, key) !== line) throw new FoxError("not_canonical");
    return e;
  }
  function toBody(e, key) {
    const line = encodeLine(e, key);
    return { v: 1, eventId: e.nodeId + ":" + e.seq, nodeId: e.nodeId, seq: e.seq, kind: "NFC", tag: e.uid, player: e.player, fox: e.fox,
      timeSource: SOURCES[e.timeSrc], utc: e.utc, uptimeMs: e.uptimeMs, sig: line.slice(line.lastIndexOf(",") + 1), line };
  }

  function newNode(randomBytes = n => (root.crypto || require("node:crypto").webcrypto).getRandomValues(new Uint8Array(n))) {
    return { nodeId: H.toHex(randomBytes(6)).toUpperCase(), key: randomBytes(32) };
  }

  /** Reserves sequence numbers in blocks so a crash never reuses a number. store: { get():number, set(n) } */
  class SeqAllocator {
    constructor(store, block = 32) {
      this.store = store; this.block = block;
      const stored = Number(store.get() || 0);
      this.next = Number.isSafeInteger(stored) && stored >= 0 ? stored : 0;
      this.limit = this.next;
    }
    take() {
      if (this.next >= this.limit) { this.limit = this.next + this.block; this.store.set(this.limit); }
      this.next++;
      if (this.next > U32) throw new FoxError("seq_exhausted");
      return this.next;
    }
  }

  class FoxQueue {
    constructor({ max = 1000, now = () => Date.now(), parkAfter = 5 } = {}) { Object.assign(this, { max, now, parkAfter }); this.items = []; }
    add(body) {
      if (this.items.some(i => i.body.eventId === body.eventId)) return false;
      if (this.items.length >= this.max) throw new FoxError("queue_full", "Cola llena: no se descartan eventos pendientes.");
      this.items.push({ body, attempts: 0, rejections: 0, nextTryMs: this.now(), parked: false });
      return true;
    }
    due() { const t = this.now(); return this.items.filter(i => !i.parked && i.nextTryMs <= t); }
    ack(eventId) { const n = this.items.length; this.items = this.items.filter(i => i.body.eventId !== eventId); return this.items.length !== n; }
    fail(item, rejected) {
      item.attempts++;
      if (rejected && ++item.rejections >= this.parkAfter) { item.parked = true; return; }
      item.nextTryMs = this.now() + Math.min(5000 * 2 ** Math.min(item.attempts - 1, 6), 300000);
    }
    get pending() { return this.items.filter(i => !i.parked).length; }
    get parked() { return this.items.filter(i => i.parked).length; }
  }

  function checkServerUrl(url, { allowLoopbackHttp = false } = {}) {
    let u; try { u = new URL(url); } catch { throw new FoxError("bad_url", "URL no valida."); }
    const loop = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(allowLoopbackHttp && loop && u.protocol === "http:")) throw new FoxError("https_required", "Solo HTTPS.");
    if (u.username || u.password) throw new FoxError("bad_url", "Sin credenciales en la URL.");
    return new URL("api/foxhunt/events", `${u.origin}/`).href;
  }

  /** Uploads due events one by one. fetchFn(url, init) is injectable; 200 stored|duplicate is an acknowledgement. */
  class FoxSyncer {
    constructor(queue, serverUrl, fetchFn, options) { this.q = queue; this.url = checkServerUrl(serverUrl, options); this.fetch = fetchFn; }
    async pump() {
      const result = { sent: 0, failed: 0, rejected: 0 };
      for (const item of this.q.due()) {
        let res;
        try { res = await this.fetch(this.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.body), redirect: "error", credentials: "omit" }); }
        catch { this.q.fail(item, false); result.failed++; continue; }
        let status = null;
        if (res.status === 200) { try { status = (await res.json()).status; } catch { status = null; } }
        if (res.status === 200 && (status === "stored" || status === "duplicate")) { this.q.ack(item.body.eventId); result.sent++; }
        else if (res.status === 400) { this.q.fail(item, true); result.rejected++; }
        else { this.q.fail(item, false); result.failed++; }
      }
      return result;
    }
  }

  /** Turns tag reads into queued events: per-uid debounce, game switch keeps pending events and the sequence. */
  class FoxEngine {
    constructor({ node, queue, seq, now = () => Date.now(), clockUtc = () => Math.floor(Date.now() / 1000), debounceMs = 5000, startMs = now() }) {
      Object.assign(this, { node, queue, seq, now, clockUtc, debounceMs, startMs }); this.last = new Map(); this.game = { player: "", fox: "" };
    }
    setGame(player, fox) {
      if (!player || !fox || H.utf8(player).length > MAX_PLAYER || H.utf8(fox).length > MAX_FOX) throw new FoxError("bad_game");
      this.game = { player, fox };
    }
    /** utc: seconds from the host clock or null when unverified; position (if any) stays local only. */
    tag(uidText, { position = null } = {}) {
      const uid = String(uidText).toUpperCase().replace(/[^0-9A-F]/g, "").match(/../g)?.join(":") || "";
      if (!UID.test(uid)) throw new FoxError("bad_uid", "UID no valido (4, 7 o 10 bytes).");
      if (!this.game.player) throw new FoxError("no_game", "Define jugador y zorro antes de registrar.");
      const t = this.now();
      if (t - (this.last.get(uid) ?? -Infinity) < this.debounceMs) return null;
      this.last.set(uid, t);
      const utc = this.clockUtc();
      const timeSrc = Number.isInteger(utc) && utc > 1577836800 ? 2 : 0;
      const e = { nodeId: this.node.nodeId, seq: this.seq.take(), uid, player: this.game.player, fox: this.game.fox, timeSrc, utc: timeSrc ? utc : 0, uptimeMs: Math.min(Math.max(0, t - this.startMs), U32) };
      const body = toBody(e, this.node.key);
      this.queue.add(body);
      return { event: e, body, position };
    }
  }

  const api = { FoxError, pctEncode, pctDecode, encodeLine, decodeLine, toBody, newNode, SeqAllocator, FoxQueue, checkServerUrl, FoxSyncer, FoxEngine };
  Object.assign(R, { FerriteFoxHunt: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
