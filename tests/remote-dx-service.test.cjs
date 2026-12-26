"use strict";
// DX cluster of the multi-operator station: set by the owner in the panel, shown to each operator with their own marks.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { createDxCluster, createDxService, normalizeDxConfig } = require("../remote-dxcluster.cjs");
const { startCentral, THREE_RADIOS_TWO_STATIONS, waitFor } = require("./helpers/remote-2a.cjs");

function fakeNet() {
  const sockets = [];
  return { sockets, connect: options => {
    const socket = Object.assign(new EventEmitter(), { options, writes: [], write: data => socket.writes.push(data), destroy: () => socket.emit("close") });
    sockets.push(socket);
    return socket;
  } };
}
const SPOT = "DX de EA5XXX:     14074.0  K1ABC        FT8                            1200Z\r\n";

test("the service keeps the setting in a private file, connects only while mounted and never shows the server to operators", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dx-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const wire = fakeNet();
  const service = createDxService({ configDir: dir, connect: wire.connect });
  assert.equal(service.state().enabled, false);
  assert.throws(() => service.enable({ host: "dx.example.net\r\nT 1", port: 23, callsign: "EA5XXX" }), { code: "DXCLUSTER_INVALID" });
  service.enable({ host: "dx.example.net", port: 23, callsign: "ea5xxx" });
  assert.equal(wire.sockets.length, 0, "nothing before the station starts");
  service.mount();
  wire.sockets[0].emit("connect");
  assert.deepEqual(wire.sockets[0].writes, [], "silent until the server greets");
  wire.sockets[0].emit("data", Buffer.from(`login: \r\n${SPOT}`));
  assert.deepEqual(wire.sockets[0].writes, ["EA5XXX\r\n"]);
  assert.deepEqual(service.snapshot([{ call: "K1ABC", frequencyMHz: 14.074 }]).spots.map(spot => spot.status), ["worked"]);
  assert.deepEqual(service.snapshot([]).spots.map(spot => spot.status), ["new"]);
  assert.doesNotMatch(JSON.stringify(service.snapshot([])), /example\.net|"port"|"host"/);
  service.close();
  const again = createDxService({ configDir: dir, connect: wire.connect });
  assert.equal(again.state().host, "dx.example.net");
  again.disable();
  assert.equal(again.state().enabled, false);
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "remote-dxcluster.json")).mode & 0o777, 0o600);
});

test("this same computer is refused as a cluster and never receives a line, not even through another name", async t => {
  for (const host of ["localhost", "LOCALHOST", "127.0.0.1", "127.1", "0.0.0.0", "0"]) assert.equal(normalizeDxConfig({ enabled: true, host, port: 4532, callsign: "T1A" }, "x").enabled, false, host);
  let received = "";
  let connections = 0;
  const server = net.createServer(socket => { connections += 1; socket.on("error", () => {}); socket.on("data", data => { received += data; }); socket.write("hello\r\n"); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const cluster = createDxCluster({ config: { enabled: true, host: "127.0.0.1", port: server.address().port, callsign: "T1A" }, logbook: () => null });
  t.after(() => { cluster.stop(); server.close(); });
  cluster.start();
  await waitFor(() => connections > 0, 5000);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(received, "");
  assert.equal(cluster.snapshot().connected, false);
});

test("each operator sees the spots marked with their own whole book", { timeout: 60_000 }, async () => {
  const wire = fakeNet();
  const env = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, centralOptions: { dxConnect: wire.connect } });
  try {
    env.central.admin.dxCluster.enable({ host: "dx.example.net", port: 23, callsign: "EA5XXX" });
    wire.sockets.at(-1).emit("connect");
    wire.sockets.at(-1).emit("data", Buffer.from(SPOT));
    const ask = async who => (await env.get("/api/dxcluster", who)).json;
    assert.equal((await ask(env.a)).spots[0].status, "new");
    const dir = path.join(env.dir, "operator-logs", env.a.operatorId);
    fs.mkdirSync(dir, { recursive: true });
    const contacts = Array.from({ length: 300 }, (_, index) => ({ id: index + 1, call: index ? `EA5X${String.fromCharCode(65 + index % 26)}` : "K1ABC", utc: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(), frequencyMHz: 14.074, mode: "FT8" }));
    fs.writeFileSync(path.join(dir, "qso-log.json"), JSON.stringify({ version: 1, contacts }));
    assert.equal((await ask(env.a)).spots[0].status, "worked", "older than the 200 newest contacts");
    assert.equal((await ask(env.b)).spots[0].status, "new");
  } finally { await env.cleanup(); }
});
