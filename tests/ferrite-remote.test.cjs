"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const H = require("../ferrite-hash.js");
const X = require("../ferrite-remote.js");

const V = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "remote-station-v2-vectors.json"), "utf8"));
const key = H.fromHex(V.key);

test("crypto matches the reference agent byte for byte", () => {
  assert.equal(X.proof(key, "srv", V.cid, V.nc, V.na, V.sid), V.srv);
  assert.equal(X.proof(key, "cli", V.cid, V.nc, V.na, V.sid), V.cli);
  const skey = X.derive(key, "session", V.cid, V.nc, V.na, V.sid);
  assert.equal(H.toHex(skey), V.skey);
  assert.equal(Buffer.from(X.canonical(V.frame)).toString(), V.canonical);
  assert.equal(X.sign(V.frame, skey).mac, V.mac);
  assert.equal(X.verify({ ...V.frame, mac: V.mac }, skey), true);
  assert.equal(X.verify({ ...V.frame, seq: 4, mac: V.mac }, skey), false);
  assert.equal(X.verify(V.frame, skey), false);
});

test("only overlay or loopback hosts are accepted", () => {
  for (const ok of ["100.64.0.1", "100.127.255.254", "127.0.0.1", "::1", "localhost", "fd7a:115c:a1e0::1", "[fd7a:115c:a1e0:ab12::5]", "shack.tail1234.ts.net", "abcdefghijklmnop.onion"])
    assert.equal(X.isOverlayHost(ok), true, ok);
  for (const bad of ["", "0.0.0.0", "::", "*", "8.8.8.8", "192.168.1.5", "100.63.255.255", "100.128.0.1", "example.com", "evilts.net", "fd00::1", "a.onion", "999.1.1.1"])
    assert.equal(X.isOverlayHost(bad), false, bad);
});

test("role gating: TX and amplifier need tx_operator, PTT on is escalated", () => {
  assert.equal(X.allowedByRole("viewer", "rig.get_status"), true);
  assert.equal(X.allowedByRole("viewer", "rig.set_freq"), false);
  assert.equal(X.allowedByRole("operator", "rig.set_freq"), true);
  assert.equal(X.allowedByRole("operator", "rig.ptt", { on: false }), true);
  assert.equal(X.allowedByRole("operator", "rig.ptt", { on: true }), false);
  assert.equal(X.allowedByRole("operator", "amp.operate"), false);
  assert.equal(X.allowedByRole("operator", "atu.tune"), false);
  assert.equal(X.allowedByRole("tx_operator", "amp.operate"), true);
  assert.equal(X.allowedByRole("tx_operator", "nope"), false);
  assert.equal(X.allowedByRole("root", "station.ping"), false);
});

// In-process agent that speaks the same handshake and signs with the derived keys.
function makeAgent({ role = "operator", badProof = false, badResponse = false, drop = 0 } = {}) {
  const queue = [], waiters = [], seen = new Map(), log = [];
  let skey = null, sid = V.sid, ctx = null, dropsLeft = drop;
  const push = obj => { const w = waiters.shift(); if (w) w(obj); else queue.push(obj); };
  const transport = {
    async send(f) {
      if (f.t === "hello") {
        ctx = { nc: f.nc, na: V.na };
        push({ t: "challenge", sid, na: V.na, proof: badProof ? "0".repeat(64) : X.proof(key, "srv", f.client, f.nc, V.na, sid) });
      } else if (f.t === "auth") {
        assert.equal(f.proof, X.proof(key, "cli", "web-1", ctx.nc, V.na, sid));
        skey = X.derive(key, "session", "web-1", ctx.nc, V.na, sid);
        push(X.sign({ v: 2, t: "ready", sid, ttl: 30, role, modes: ["manual", "sat"] }, skey));
      } else if (f.t === "req") {
        assert.equal(X.verify(f, skey), true, "request mac");
        log.push(f);
        if (dropsLeft > 0) { dropsLeft--; push(null); return; }
        let res = seen.get(f.req);
        if (!res) {
          res = { v: 2, t: "res", req: f.req, sid, seq: f.seq, ok: true, result: { op: f.op, n: seen.size } };
          if (f.op === "rig.set_freq" && f.args.hz < 0) res = { v: 2, t: "res", req: f.req, sid, seq: f.seq, ok: false, error: "lease_busy", holder: "manual" };
          seen.set(f.req, res);
        } else res = { ...res, seq: f.seq, cached: true };
        const signed = X.sign(res, skey);
        if (badResponse) signed.result = { op: "tampered" };
        push(signed);
      }
    },
    recv(ms) { return new Promise(resolve => { if (queue.length) return resolve(queue.shift()); const t = setTimeout(() => resolve(null), ms); waiters.push(v => { clearTimeout(t); resolve(v); }); }); },
    close() {}
  };
  return { transport, log, seen };
}
const session = (agent, extra = {}) => new X.RemoteSession(agent.transport, { clientId: "web-1", clientKey: key, randomHexFn: () => V.nc, timeoutMs: 400, ...extra });

test("handshake authenticates the agent and rejects a bad proof", async () => {
  const ok = session(makeAgent({ role: "viewer" }));
  assert.deepEqual(await ok.handshake(), { role: "viewer", ttl: 30, modes: ["manual", "sat"] });
  await assert.rejects(session(makeAgent({ badProof: true })).handshake(), e => e.code === "agent_not_authentic" && e.authentic === false);
  assert.throws(() => new X.RemoteSession({}, { clientId: "bad id", clientKey: key }), /bad_client_id/);
  assert.throws(() => new X.RemoteSession({}, { clientId: "a", clientKey: new Uint8Array(4) }), /bad_key/);
});

test("responses with a wrong signature are refused", async () => {
  const s = session(makeAgent({ badResponse: true }));
  await s.handshake();
  await assert.rejects(s.request("station.ping"), /bad_response_signature/);
});

test("panel is status first and controls obey role and confirmation", async () => {
  const agent = makeAgent({ role: "operator" });
  const s = session(agent), panel = new X.StationPanel(s);
  await s.handshake();
  assert.ok(panel.controls().every(c => !c.enabled && c.reason === "status_first"));
  await assert.rejects(panel.control("rig.set_freq", { hz: 7074000 }, { confirmed: true }), /status_first/);
  await panel.refresh();
  const c = Object.fromEntries(panel.controls().map(x => [x.op, x]));
  assert.equal(c["rig.set_freq"].enabled, true);
  assert.deepEqual([c["amp.operate"].enabled, c["amp.operate"].reason, c["atu.tune"].enabled], [false, "role_denied", false]);
  await assert.rejects(panel.control("rig.set_freq", { hz: 7074000 }), /confirmation_required/);
  await assert.rejects(panel.control("amp.operate", {}, { confirmed: true }), /role_denied/);
  await assert.rejects(panel.control("rig.ptt", { on: true }, { confirmed: true }), /role_denied/);
  assert.equal((await panel.control("rig.set_freq", { hz: 7074000 }, { confirmed: true })).op, "rig.set_freq");
  await assert.rejects(panel.control("rig.set_freq", { hz: -1 }, { confirmed: true }), e => e.code === "lease_busy" && e.detail === "manual");
  assert.equal(agent.log.filter(f => f.op === "amp.operate").length, 0);
});

test("tx_operator can enable TX controls and retries reuse the same request id", async () => {
  const agent = makeAgent({ role: "tx_operator", drop: 1 });
  const s = session(agent);
  await s.handshake();
  const panel = new X.StationPanel(s);
  panel.status = {};
  assert.equal(panel.controls().find(x => x.op === "amp.operate").enabled, true);
  let reconnects = 0;
  const result = await s.call("rig.set_freq", { hz: 14074000 }, { reconnect: async () => { reconnects++; } });
  assert.equal(result.op, "rig.set_freq");
  assert.equal(reconnects, 1);
  const reqs = agent.log.filter(f => f.op === "rig.set_freq");
  assert.equal(reqs.length, 2);
  assert.equal(reqs[0].req, reqs[1].req);
  await s.bye();
});
