"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const H = require("../ferrite-hash.js");
const X = require("../ferrite-remote.js");
const N = require("../ferrite-remote-net.js");

const clientKey = H.fromHex("0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20");
const brokerSecret = H.fromHex("a1".repeat(16));

// Loopback broker + agent simulator (no radio, no real network).
function startBroker({ stationUp = true, goodMac = true } = {}) {
  const server = net.createServer(sock => {
    let buf = "", state = "attach", skey = null, nc = "", sid = "00ff00ff00ff00ff", na = "ab".repeat(16);
    const send = o => sock.write(JSON.stringify(o) + "\n");
    send({ t: "challenge", n: "cafe".repeat(8) });
    sock.on("error", () => {});
    sock.on("data", d => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
        if (state === "attach") {
          const want = H.toHex(H.hmacSha256(brokerSecret, H.utf8(["attach", "client", "st1", "cafe".repeat(8)].join("\u0000"))));
          if (msg.mac !== want || !goodMac) return sock.destroy();
          state = "hello"; send({ t: "attached", station_up: stationUp });
        } else if (msg.t === "fwd") {
          const f = msg.d;
          if (f.t === "hello") { nc = f.nc; send({ t: "fwd", d: { t: "challenge", sid, na, proof: X.proof(clientKey, "srv", f.client, nc, na, sid) } }); }
          else if (f.t === "auth") { skey = X.derive(clientKey, "session", "web-1", nc, na, sid); send({ t: "fwd", d: X.sign({ v: 2, t: "ready", sid, ttl: 30, role: "viewer", modes: ["manual"] }, skey) }); }
          else if (f.t === "req" && X.verify(f, skey)) send({ t: "fwd", d: X.sign({ v: 2, t: "res", req: f.req, sid, seq: f.seq, ok: true, result: { pong: true } }, skey) });
        }
      }
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}

test("TCP broker transport completes handshake and a signed request over loopback", async () => {
  const server = await startBroker();
  try {
    const t = await N.connectBroker({ host: "127.0.0.1", port: server.address().port, stationId: "st1", brokerSecret });
    const s = new X.RemoteSession(t, { clientId: "web-1", clientKey, timeoutMs: 2000 });
    assert.equal((await s.handshake()).role, "viewer");
    assert.deepEqual(await s.request("station.ping"), { pong: true });
    await s.bye();
  } finally { server.close(); }
});

test("broker transport refuses non-overlay hosts, offline stations and bad attach", async () => {
  await assert.rejects(N.connectBroker({ host: "8.8.8.8", port: 1, stationId: "st1", brokerSecret }), /address_not_overlay/);
  await assert.rejects(N.connectBroker({ host: "0.0.0.0", port: 1, stationId: "st1", brokerSecret }), /address_not_overlay/);
  await assert.rejects(N.connectBroker({ host: "127.0.0.1", port: 0, stationId: "st1", brokerSecret }), /bad_port/);
  let server = await startBroker({ stationUp: false });
  await assert.rejects(N.connectBroker({ host: "127.0.0.1", port: server.address().port, stationId: "st1", brokerSecret, timeoutMs: 1000 }), /station_offline/);
  server.close();
  server = await startBroker({ goodMac: false });
  await assert.rejects(N.connectBroker({ host: "127.0.0.1", port: server.address().port, stationId: "st1", brokerSecret, timeoutMs: 1000 }), /broker_refused/);
  server.close();
});
