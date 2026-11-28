(function (root) {
  "use strict";
  // Client for the BricoHams remote-station protocol v2 (docs/PROTOCOL.md of bricohams-remote-station, read-only reference).
  // Transport-agnostic core: status first, then confirmed controls. HMAC authenticates frames but does NOT encrypt them,
  // so the only allowed network path is an overlay (Tailscale, Tor onion) or loopback; see isOverlayHost().
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const H = typeof module !== "undefined" ? require("./ferrite-hash.js") : R.FerriteHash;

  const PROTOCOL_VERSION = 2;
  const MAX_FRAME_BYTES = 16 * 1024;
  const ROLES = Object.freeze({ viewer: ["read"], operator: ["read", "control"], tx_operator: ["read", "control", "tx"] });
  // Same table as the agent; anything not listed is denied.
  const OPS = Object.freeze({
    "station.ping": { perm: "read" }, "station.health": { perm: "read" }, "lease.status": { perm: "read" },
    "lease.acquire": { perm: "control" }, "lease.renew": { perm: "control" }, "lease.release": { perm: "control" },
    "rig.get_status": { perm: "read", resource: "rig" }, "rig.get_freq": { perm: "read", resource: "rig" }, "rig.get_mode": { perm: "read", resource: "rig" },
    "rig.set_freq": { perm: "control", resource: "rig", lease: true }, "rig.set_mode": { perm: "control", resource: "rig", lease: true },
    "rig.ptt": { perm: "control", resource: "rig", lease: true },
    "rotor.get_az": { perm: "read", resource: "rotor" }, "rotor.set_az": { perm: "control", resource: "rotor", lease: true },
    "rotor.stop": { perm: "control", resource: "rotor", safety: true },
    "atu.status": { perm: "read", resource: "atu" }, "atu.bypass": { perm: "control", resource: "atu", lease: true },
    "atu.tune": { perm: "tx", resource: "atu", lease: true },
    "amp.status": { perm: "read", resource: "amp" }, "amp.standby": { perm: "control", resource: "amp", safety: true },
    "amp.operate": { perm: "tx", resource: "amp", lease: true }
  });

  class RemoteError extends Error {
    constructor(code, { authentic = true, detail = null } = {}) { super(code); this.code = code; this.authentic = authentic; this.detail = detail; }
  }

  // ---- Overlay-only address policy
  function ipv4(host) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!m) return null;
    const o = m.slice(1).map(Number);
    return o.every(n => n <= 255) ? o : null;
  }
  /** True only for loopback, Tailscale CGNAT 100.64.0.0/10, fd7a:115c:a1e0::/48, *.ts.net and *.onion. Wildcards and clearnet are refused. */
  function isOverlayHost(hostRaw) {
    const host = String(hostRaw || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "0.0.0.0" || host === "::" || host === "*") return false;
    const v4 = ipv4(host);
    if (v4) return v4[0] === 127 || (v4[0] === 100 && v4[1] >= 64 && v4[1] <= 127);
    if (host === "::1" || host === "localhost") return true;
    if (/^fd7a:115c:a1e0:/.test(host) && /^[0-9a-f:]+$/.test(host)) return true;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(host)) return true;
    return /^[a-z2-7]{16,56}\.onion$/.test(host);
  }

  // ---- Frame crypto (byte-compatible with protocol.py; see tests/fixtures/remote-station-v2-vectors.json)
  const derive = (key, label, ...parts) => H.hmacSha256(key, H.utf8([label, ...parts].join("\u0000")));
  const proof = (key, label, ...parts) => H.toHex(derive(key, label, ...parts));
  const proofOk = (expectedHex, given) => typeof given === "string" && given.length === expectedHex.length && H.constantTimeEqual(H.utf8(expectedHex), H.utf8(given));

  function pyString(s) {
    let out = '"';
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 0x22) out += '\\"'; else if (c === 0x5c) out += "\\\\";
      else if (c === 10) out += "\\n"; else if (c === 13) out += "\\r"; else if (c === 9) out += "\\t"; else if (c === 8) out += "\\b"; else if (c === 12) out += "\\f";
      else if (c < 0x20 || c > 0x7e) out += "\\u" + c.toString(16).padStart(4, "0");
      else out += s[i];
    }
    return out + '"';
  }
  // Python's ensure_ascii escapes DEL (0x7f) too, as verified by the vector file.
  function pyJson(v) {
    if (v === null) return "null";
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "number") { if (!Number.isSafeInteger(v)) throw new RemoteError("unsupported_number", { authentic: false }); return String(v); }
    if (typeof v === "string") return pyString(v);
    if (Array.isArray(v)) return "[" + v.map(pyJson).join(",") + "]";
    if (typeof v === "object") return "{" + Object.keys(v).sort().map(k => pyString(k) + ":" + pyJson(v[k])).join(",") + "}";
    throw new RemoteError("unsupported_value", { authentic: false });
  }
  function canonical(frame) { const body = { ...frame }; delete body.mac; return H.utf8(pyJson(body)); }
  const mac = (frame, key) => H.toHex(H.hmacSha256(key, canonical(frame)));
  const sign = (frame, key) => ({ ...frame, mac: mac(frame, key) });
  const verify = (frame, key) => typeof frame.mac === "string" && proofOk(mac(frame, key), frame.mac);
  const randomHex = bytes => { const b = new Uint8Array(bytes); (root.crypto || require("node:crypto").webcrypto).getRandomValues(b); return H.toHex(b); };

  // ---- Permission gating (UI courtesy; the agent is the authority)
  function allowedByRole(role, op, args) {
    const spec = OPS[op];
    if (!spec || !ROLES[role]) return false;
    let perm = spec.perm;
    if (op === "rig.ptt" && args && args.on === true) perm = "tx";
    return ROLES[role].includes(perm);
  }
  function describeControl(role, op, args) {
    const spec = OPS[op];
    if (!spec) return { allowed: false, reason: "unknown_op" };
    if (!allowedByRole(role, op, args)) return { allowed: false, reason: "role_denied" };
    return { allowed: true, needsLease: !!spec.lease, needsConfirm: spec.perm !== "read", safety: !!spec.safety };
  }

  /** transport: { send(obj):Promise, recv(timeoutMs):Promise<obj|null>, close():void }. */
  class RemoteSession {
    constructor(transport, { clientId, clientKey, clock = () => Math.floor(Date.now() / 1000), timeoutMs = 8000, randomHexFn = randomHex } = {}) {
      if (!/^[A-Za-z0-9_.-]{1,32}$/.test(clientId || "")) throw new RemoteError("bad_client_id", { authentic: false });
      if (!(clientKey instanceof Uint8Array) || clientKey.length < 16) throw new RemoteError("bad_key", { authentic: false });
      Object.assign(this, { t: transport, cid: clientId, key: clientKey, clock, timeoutMs, rand: randomHexFn, sid: "", skey: null, seq: 0, info: null });
    }
    async handshake() {
      const nc = this.rand(16);
      await this.t.send({ v: PROTOCOL_VERSION, t: "hello", client: this.cid, nc });
      const chal = await this.t.recv(this.timeoutMs);
      const { sid, na } = chal || {};
      if (!chal || chal.t !== "challenge" || !/^[0-9a-f]{16}$/.test(sid || "") || !/^[0-9a-f]{32}$/.test(na || "")) throw new RemoteError("handshake_failed", { authentic: false });
      if (!proofOk(proof(this.key, "srv", this.cid, nc, na, sid), chal.proof)) throw new RemoteError("agent_not_authentic", { authentic: false });
      await this.t.send({ v: PROTOCOL_VERSION, t: "auth", sid, proof: proof(this.key, "cli", this.cid, nc, na, sid) });
      const ready = await this.t.recv(this.timeoutMs);
      const skey = derive(this.key, "session", this.cid, nc, na, sid);
      if (!ready || ready.t !== "ready" || ready.sid !== sid || !verify(ready, skey)) throw new RemoteError("handshake_failed", { authentic: false });
      if (!ROLES[ready.role]) throw new RemoteError("bad_role", { authentic: false });
      Object.assign(this, { sid, skey, seq: 0, info: { role: ready.role, ttl: ready.ttl, modes: ready.modes } });
      return this.info;
    }
    get role() { return this.info ? this.info.role : null; }
    async request(op, args = {}, req = randomHex(16)) {
      if (!this.sid) throw new RemoteError("not_connected", { authentic: false });
      if (!OPS[op]) throw new RemoteError("unknown_op", { authentic: false });
      const seq = ++this.seq;
      await this.t.send(sign({ v: PROTOCOL_VERSION, t: "req", sid: this.sid, seq, req, ts: this.clock(), op, args }, this.skey));
      const deadline = Date.now() + this.timeoutMs;
      for (;;) {
        const left = deadline - Date.now();
        if (left <= 0) throw new RemoteError("timeout", { authentic: false });
        const res = await this.t.recv(left);
        if (res === null) throw new RemoteError("connection_lost", { authentic: false });
        if (res.t !== "res" || res.req !== req) continue;
        if (!verify(res, this.skey) || res.sid !== this.sid || res.seq !== seq) throw new RemoteError("bad_response_signature", { authentic: false });
        if (!res.ok) throw new RemoteError(String(res.error), { detail: res.holder ?? null });
        return res.result;
      }
    }
    /** Idempotent retry: the same req id is reused after a reconnect so the agent returns the cached outcome. */
    async call(op, args = {}, { retries = 2, reconnect = null } = {}) {
      const req = randomHex(16);
      let last;
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          if (!this.sid && reconnect) { await reconnect(); await this.handshake(); }
          return await this.request(op, args, req);
        } catch (e) {
          if (e.authentic || ["bad_response_signature", "agent_not_authentic", "unknown_op"].includes(e.code)) throw e;
          last = e; this.sid = ""; this.skey = null;
          if (!reconnect) throw e;
        }
      }
      throw last;
    }
    async bye() {
      if (this.sid) { try { await this.t.send(sign({ v: PROTOCOL_VERSION, t: "bye", sid: this.sid }, this.skey)); } catch { /* closing anyway */ } }
      this.sid = ""; this.skey = null; this.t.close();
    }
  }

  /**
   * Status-first controller. refresh() reads health and every readable resource; controls stay disabled until a status
   * snapshot was received and the role allows them. Control ops need explicit confirmation from the caller.
   */
  class StationPanel {
    constructor(session) { this.s = session; this.status = null; this.lease = null; }
    async refresh() {
      const out = { health: await this.s.call("station.health"), lease: await this.s.call("lease.status") };
      for (const [name, op] of [["rig", "rig.get_status"], ["rotor", "rotor.get_az"], ["atu", "atu.status"], ["amp", "amp.status"]]) {
        try { out[name] = await this.s.call(op); } catch (e) { if (e.authentic === false) throw e; out[name] = { error: e.code }; }
      }
      this.status = out; this.lease = out.lease;
      return out;
    }
    controls() {
      const role = this.s.role, ready = !!this.status;
      return Object.keys(OPS).filter(op => OPS[op].perm !== "read").map(op => {
        const d = describeControl(role, op, {});
        return { op, enabled: ready && d.allowed, reason: !ready ? "status_first" : d.allowed ? "" : d.reason, tx: OPS[op].perm === "tx" };
      });
    }
    async control(op, args, { confirmed = false } = {}) {
      if (!this.status) throw new RemoteError("status_first", { authentic: false });
      const d = describeControl(this.s.role, op, args);
      if (!d.allowed) throw new RemoteError(d.reason, { authentic: false });
      if (d.needsConfirm && !confirmed) throw new RemoteError("confirmation_required", { authentic: false });
      return this.s.call(op, args || {});
    }
  }

  const api = { PROTOCOL_VERSION, MAX_FRAME_BYTES, ROLES, OPS, RemoteError, isOverlayHost, derive, proof, canonical, sign, verify, allowedByRole,
    describeControl, RemoteSession, StationPanel };
  Object.assign(R, { FerriteRemote: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
