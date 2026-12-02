"use strict";
// v2 mode of the agent. Every radio here is simulated and everything listens on 127.0.0.1.
// First, so that nothing in this file can listen outside loopback or reach a real rigctld or rotctld.
const { guardFile, listenRefusal, connectRefusal } = require("./helpers/net-guard.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const remoteAgent = require("../remote-agent.cjs");
const { createRemoteAgent, loadAccess, V2_ROUTES } = remoteAgent;
const { enrollMessage, statusMessage, compareNumber } = require("../remote-auth.cjs");
const { ensureStable } = require("../remote-tls.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { SmartSdrSession } = require("../smartsdr-core.cjs");
const { createAccessories } = require("../station-accessories.cjs");
const stationLib = require("../remote-station.cjs");
const { startV2, install, keyingLines, loopback, tempDir, waitFor, sleep, LAN_NAME, WINDOW } = require("./helpers/remote-v2.cjs");

const TX_REFUSED = "TX no disponible en este modo.";
const LEGACY_TOKEN = "legacy-owner-token-that-must-never-work-0123";
const CONFIG_FILE = "remote-agent.json";
const STORE_FILE = "remote-access.json";
const IDENTITY_FILE = "remote-agent-identity.pem";
const ftx1 = () => findRadio("yaesu-ftx-1");

// Starts a v2 agent and always cleans it up, even if the test fails. A key-up without `window` and `press` is sent as a
// new press of WINDOW, and `env.press` is its number.
async function setup(t, options) {
  const env = await startV2(options);
  t.after(() => env.cleanup());
  env.press = 0;
  const { cmd } = env;
  const keyUp = body => ["tune", "cw"].includes(body?.cmd) || (body?.cmd === "ptt" && body.value === true);
  env.cmd = (body, ...rest) => cmd(keyUp(body) && !("window" in body) && !("press" in body)
    ? { ...body, window: WINDOW, press: ++env.press } : body, ...rest);
  env.beat = (client = env.a, window = WINDOW, press = Math.max(1, env.press)) => env.call("POST", "/api/heartbeat", { token: client.token, body: { window, press } });
  return env;
}

function temp(t) {
  const dir = tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const readFolder = dir => Object.fromEntries(fs.readdirSync(dir).sort().map(name => [name, fs.readFileSync(path.join(dir, name), "utf8")]));
const editJson = (dir, name, change) => {
  const file = path.join(dir, name);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  change(data);
  fs.writeFileSync(file, JSON.stringify(data));
};

// Refuses to start with this code, changes no file, connects to nothing and says nothing secret.
function refusesToStart(t, dir, code, options = {}) {
  const before = readFolder(dir);
  const fail = () => assert.fail("must not connect to the radio");
  let agent;
  t.after(() => agent?.close());
  assert.throws(() => {
    agent = createRemoteAgent({ configDir: dir, interfaces: () => loopback(), socketFactory: fail, ...options });
  }, error => {
    assert.equal(error.code, code, `${error.code}: ${error.message}`);
    assert.ok(!error.message.includes(LEGACY_TOKEN) && !/PRIVATE KEY|127\.0\.0\.1/.test(error.message));
    return true;
  });
  assert.deepEqual(readFolder(dir), before);
}

function fakeAudio({ rx = true, tx = true } = {}) {
  const subscribers = new Set();
  const audio = {
    rx, tx, subscribers, written: [],
    subscribe(entry) { subscribers.add(entry); return () => subscribers.delete(entry); },
    txWrite(packet) { audio.written.push(packet); return true; },
    txBegin() {}, txRelease() {}, close() {},
    packet() { for (const entry of [...subscribers]) entry.onPacket(Buffer.from([7, 7, 7])); }
  };
  return audio;
}

const closesWithin = (promise, what, ms = 5000) => {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} is still open`)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
};
const closesBoth = (events, ws) => Promise.all([closesWithin(events.closed, "events"), closesWithin(ws.waitClose(5000), "audio")]);

// ---- Starting (F8) ----

const BROKEN_INSTALLS = {
  "config-only": ["ACCESS_MISSING", dir => { fs.rmSync(path.join(dir, STORE_FILE)); }],
  "store-only": ["ACCESS_STORE_UNEXPECTED", dir => { fs.rmSync(path.join(dir, CONFIG_FILE)); fs.rmSync(path.join(dir, IDENTITY_FILE)); }],
  "no-config": ["ACCESS_STORE_UNEXPECTED", dir => { fs.rmSync(path.join(dir, CONFIG_FILE)); }],
  "damaged-config": ["CONFIG_DAMAGED", dir => { fs.writeFileSync(path.join(dir, CONFIG_FILE), `{"token":"${LEGACY_TOKEN}`); }],
  "null-config": ["ACCESS_STORE_UNEXPECTED", dir => { fs.writeFileSync(path.join(dir, CONFIG_FILE), "null"); }],
  "array-config": ["ACCESS_STORE_UNEXPECTED", dir => { fs.writeFileSync(path.join(dir, CONFIG_FILE), "[]"); }],
  "missing-mode": ["ACCESS_STORE_UNEXPECTED", dir => { editJson(dir, CONFIG_FILE, config => { delete config.accessMode; }); }],
  "legacy-with-store": ["ACCESS_STORE_UNEXPECTED", dir => { editJson(dir, CONFIG_FILE, config => { config.accessMode = "legacy"; }); }],
  "no-identity": ["IDENTITY_MISSING", dir => { fs.rmSync(path.join(dir, IDENTITY_FILE)); }],
  "damaged-identity": ["IDENTITY_DAMAGED", dir => { fs.writeFileSync(path.join(dir, IDENTITY_FILE), "x"); }],
  "damaged-store": ["ACCESS_DAMAGED", dir => { fs.writeFileSync(path.join(dir, STORE_FILE), `{"${LEGACY_TOKEN}`); }],
  "inactive-store": ["ACCESS_DAMAGED", dir => { editJson(dir, STORE_FILE, data => { data.active = false; }); }],
  "unknown-mode": ["ACCESS_MODE_INVALID", dir => { editJson(dir, CONFIG_FILE, config => { config.accessMode = "v3"; }); }]
};

for (const [name, [code, damage]] of Object.entries(BROKEN_INSTALLS)) {
  test(`half an installation never starts: ${name}`, t => {
    const dir = install({ dir: temp(t), config: { token: LEGACY_TOKEN } });
    damage(dir);
    refusesToStart(t, dir, code);
  });
}

test("only the exact mode names are accepted, and lanInterface must be text in both modes", t => {
  for (const accessMode of ["V2", "v2 ", "", "LEGACY", null, true, 2, ["v2"], {}]) {
    const dir = temp(t);
    fs.writeFileSync(path.join(dir, CONFIG_FILE), JSON.stringify({ accessMode, lanInterface: LAN_NAME }));
    refusesToStart(t, dir, "ACCESS_MODE_INVALID");
  }
  for (const accessMode of ["v2", "legacy", undefined]) {
    for (const lanInterface of [null, 1, {}, [LAN_NAME]]) {
      const dir = temp(t);
      fs.writeFileSync(path.join(dir, CONFIG_FILE), JSON.stringify({ accessMode, lanInterface }));
      refusesToStart(t, dir, "LAN_INTERFACE_INVALID");
    }
  }
});

test("loadAccess returns the store and the identity in v2, and null in legacy mode, without writing", t => {
  const dir = install({ dir: temp(t) });
  const before = readFolder(dir);
  const access = loadAccess(dir, JSON.parse(before[CONFIG_FILE]), { ips: ["127.0.0.1"] });
  assert.match(access.store.data().agentId, /^agt_/);
  assert.match(access.identity.spki, /^[0-9A-F]{2}:/);
  const empty = temp(t);
  for (const config of [{}, { accessMode: "legacy" }, { accessMode: "legacy", lanInterface: "eth0" }]) assert.equal(loadAccess(empty, config), null);
  assert.deepEqual(readFolder(empty), {});
  assert.deepEqual(readFolder(dir), before);
});

test("legacy mode accepts a lone identity file and ignores txGate and interfaces", async t => {
  const dir = temp(t);
  ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  const agent = createRemoteAgent({ configDir: dir, txGate: () => "closed", interfaces: () => assert.fail("not used in legacy mode") });
  t.after(() => agent.close());
  assert.deepEqual([agent.auth, agent.store, agent.spki, agent.config.accessMode], [null, null, null, "legacy"]);
  assert.ok(agent.token.length >= 32);
});

test("v2 refuses every setting that would open another way in", t => {
  const relay = { url: "https://relay.example.org", station: "my-shack", secret: LEGACY_TOKEN };
  const cases = [
    ["RELAY_NOT_ALLOWED", { relay }], ["RELAY_NOT_ALLOWED", { relay: { station: "my-shack" } }], ["RELAY_NOT_ALLOWED", { relay: {} }],
    ["RELAY_NOT_ALLOWED", {}, { relay }], ["RELAY_NOT_ALLOWED", {}, { relay: {} }], ["RELAY_NOT_ALLOWED", {}, { relay: "x" }],
    ["TLS_REQUIRED", { tls: false }], ["TLS_REQUIRED", { tls: null }], ["TLS_REQUIRED", { tls: 0 }],
    ["LISTEN_LIVE_NOT_ALLOWED", { listenLive: { enabled: true } }], ["LISTEN_LIVE_NOT_ALLOWED", {}, { listenLive: { enabled: true } }],
    ...["0.0.0.0", "::", "localhost", "127.0.0.2", "::1", "::ffff:127.0.0.1", "10.0.0.1", ""].map(host => ["HOST_NOT_ALLOWED", { host }])
  ];
  for (const [code, options, config] of cases) refusesToStart(t, install({ dir: temp(t), config }), code, options);
  // 127.0.0.1 is only the address of the LAN in tests. With a real LAN address, it is refused like the others.
  const lan = { [LAN_NAME]: [{ address: "192.168.1.10", family: "IPv4", internal: false, cidr: "192.168.1.10/24" }] };
  refusesToStart(t, install({ dir: temp(t) }), "HOST_NOT_ALLOWED", { host: "127.0.0.1", interfaces: () => lan });
});

test("v2 accepts the values that mean the same as its own", async t => {
  const env = await setup(t, { host: "127.0.0.1", tls: true, listenLive: { enabled: false }, config: { relay: null, listenLive: { enabled: false } } });
  assert.equal((await env.call("GET", "/api/state")).status, 200);
});

test("v2 refuses to start without one valid LAN address, and loopback needs the test option", t => {
  const lan = (...cidrs) => () => ({ [LAN_NAME]: cidrs.flatMap(cidr => loopback(cidr)[LAN_NAME].map(item => ({ ...item, internal: false }))) });
  for (const [code, interfaces] of [
    ["LAN_INTERFACE_UNKNOWN", () => ({})], ["LAN_ADDRESS_NOT_UNIQUE", lan()],
    ["LAN_ADDRESS_NOT_UNIQUE", lan("192.168.1.2/24", "192.168.1.3/24")], ["LAN_ADDRESS_NOT_ALLOWED", lan("8.8.8.8/24")],
    ["LAN_ADDRESS_NOT_ALLOWED", lan("100.64.0.1/10")], ["LAN_ADDRESS_NOT_ALLOWED", lan("192.168.1.2/31")],
    ["LAN_ADDRESS_NOT_ALLOWED", lan("192.168.1.2/32")]
  ]) refusesToStart(t, install({ dir: temp(t) }), code, { interfaces });
  const dir = install({ dir: temp(t) });
  editJson(dir, CONFIG_FILE, config => { delete config.lanInterface; });
  refusesToStart(t, dir, "LAN_INTERFACE_MISSING");
  // Without the option, the interfaces are the PC's own ones, and this name does not exist there.
  refusesToStart(t, install({ dir: temp(t) }), "LAN_INTERFACE_UNKNOWN", { interfaces: undefined });
  // Even if the system reports this name with a loopback address, only the test option accepts it.
  const real = os.networkInterfaces;
  os.networkInterfaces = () => loopback();
  try {
    refusesToStart(t, install({ dir: temp(t) }), "LAN_ADDRESS_NOT_ALLOWED", { interfaces: undefined });
  } finally {
    os.networkInterfaces = real;
  }
});

test("v2 serves exactly one station with its radio", t => {
  refusesToStart(t, install({ dir: temp(t), radioId: "another" }), "STATION_NOT_UNIQUE");
  const dir = install({ dir: temp(t) });
  refusesToStart(t, dir, "STATION_NOT_UNIQUE", { radioId: "another" });
  editJson(dir, STORE_FILE, data => { data.stations.push({ ...data.stations[0], id: "sta_00000000000000aa" }); });
  refusesToStart(t, dir, "STATION_NOT_UNIQUE");
  // The station is checked before the identity, whose certificate could have to be renewed.
  fs.rmSync(path.join(dir, IDENTITY_FILE));
  refusesToStart(t, dir, "STATION_NOT_UNIQUE");
});

test("v2 never creates, keeps or returns a legacy token", async t => {
  for (const config of [{}, { token: LEGACY_TOKEN }]) {
    const dir = install({ config });
    const before = fs.readFileSync(path.join(dir, CONFIG_FILE), "utf8");
    const env = await setup(t, { dir });
    assert.deepEqual([env.agent.token, env.agent.config.token, env.agent.guests, env.agent.relayLinks()], ["", "", null, null]);
    assert.equal(env.agent.tls, true);
    assert.equal(fs.readFileSync(path.join(dir, CONFIG_FILE), "utf8"), before);
    assert.ok(!fs.existsSync(path.join(dir, "remote-agent-tls.pem")));
    assert.ok(!env.logs.join("\n").includes(LEGACY_TOKEN));
  }
});

test("a failed start closes everything and never connects to the radio", async t => {
  const taken = net.createServer();
  await new Promise(resolve => taken.listen(0, "127.0.0.1", resolve));
  t.after(() => taken.close());
  const dir = install({ dir: temp(t) });
  const fail = () => assert.fail("must not connect to the radio");
  for (const [options, code] of [
    [{ port: taken.address().port }, "LISTEN_FAILED"],
    // The address changes after createRemoteAgent() and before start().
    [{ port: 0, interfaces: (() => { let reads = 0; return () => loopback((reads += 1) === 1 ? "127.0.0.1/8" : "127.0.0.1/16"); })() }, "LAN_CHANGED"]
  ]) {
    const agent = createRemoteAgent({ configDir: dir, interfaces: () => loopback(), socketFactory: fail, ...options });
    await assert.rejects(agent.start(), { code });
    assert.equal(agent.server.listening, false);
    assert.throws(() => agent.auth.createInvite({ operatorId: "x" }), { code: "AUTH_CLOSED" });
    assert.equal(agent.client.running, false);
  }
});

test("the command line refuses v2 conflicts and prints no tokens or links", async t => {
  // Takes the place of rigctld, so a real radio is never contacted even if one of these starts by mistake.
  const radio = net.createServer(() => assert.fail("must not connect to the radio"));
  await new Promise(resolve => radio.listen(0, "127.0.0.1", resolve));
  t.after(() => radio.close());
  const safe = ["--port", "0", "--rigctld-host", "127.0.0.1", "--rigctld-port", String(radio.address().port)];
  const dir = install({ dir: temp(t), config: { token: LEGACY_TOKEN, txEnabled: true } });
  const before = readFolder(dir);
  for (const [args, env, text] of [
    [[], {}, /interfaz de red elegida no existe/], [["--listen", "127.0.0.1"], {}, /interfaz de red elegida no existe/],
    [["--no-tls"], {}, /TLS/], [["--relay", "https://relay.example.org"], {}, /relé/], [["--station-secret", LEGACY_TOKEN], {}, /relé/],
    [["--allow-tx"], {}, /interfaz de red elegida no existe/], [["--tx-gate", "x"], {}, /Argumento no valido/]
  ]) {
    const result = childProcess.spawnSync(process.execPath, ["--require", guardFile, path.join(__dirname, "..", "remote-agent.cjs"), "--config-dir", dir, ...safe, ...args],
      { encoding: "utf8", env: { ...process.env, REMOTE_LISTEN: "", ...env }, timeout: 20_000 });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, text);
    assert.equal(result.stdout, "");
    assert.ok(!result.stderr.includes(LEGACY_TOKEN));
  }
  // spawnSync blocks this process, so any connection would be reported now.
  await sleep(50);
  assert.deepEqual(readFolder(dir), before);
});

test("an explicit listen address is known, so v2 can refuse it, and the legacy default does not change", () => {
  assert.equal(remoteAgent.parseArgs([], {}).listen, "127.0.0.1");
  assert.equal(remoteAgent.parseArgs([], {}).listenExplicit, undefined);
  assert.equal(remoteAgent.parseArgs(["--listen", "127.0.0.1"], {}).listenExplicit, true);
  assert.equal(remoteAgent.parseArgs([], { REMOTE_LISTEN: "0.0.0.0" }).listenExplicit, true);
});

test("the v2 startup messages have no links or tokens and say that TX is off", async t => {
  const env = await setup(t, { txEnabled: true, config: { token: LEGACY_TOKEN } });
  const lines = remoteAgent.v2StartupLines(env.agent, env.agent.server.address()).join("\n");
  assert.match(lines, /TX no disponible en este modo/);
  assert.ok(lines.includes(env.agent.spki));
  assert.doesNotMatch(lines, /token|pair|https?:\/\/|ACTIVADA/i);
  assert.ok(!lines.includes(LEGACY_TOKEN));
});

// Safe even if the guard were missing: nothing here really listens or connects.
test("the test network guard refuses other addresses and the usual radio ports", () => {
  for (const args of [[0], [0, "0.0.0.0"], [0, "::"], [0, "192.168.1.10"], [{ port: 0 }], [{ port: 0, host: "0.0.0.0" }], [{ path: "x" }]]) {
    assert.match(String(listenRefusal(args)), /listening|only TCP/, JSON.stringify(args));
  }
  for (const args of [[0, "127.0.0.1"], [{ port: 0, host: "127.0.0.1" }], [{ port: 0, host: "::1" }]]) assert.equal(listenRefusal(args), null);
  for (const args of [
    [{ port: 4532, host: "127.0.0.1" }], [{ port: 4533 }], [4532, "localhost"], [[{ port: 4532, host: "127.0.0.1" }, () => {}]],
    [{ port: 80, host: "192.168.1.10" }], [80, "example.org"]
  ]) assert.match(String(connectRefusal(args)), /connecting/, JSON.stringify(args));
  for (const args of [[{ port: 8788, host: "127.0.0.1" }], [[{ port: 8788, host: "127.0.0.1" }, () => {}]]]) assert.equal(connectRefusal(args), null);
  // The methods that every server and socket use are the guarded ones, here and in the processes the tests start.
  assert.deepEqual([net.Server.prototype.listen.name, net.Socket.prototype.connect.name], ["guardedListen", "guardedConnect"]);
  const child = childProcess.spawnSync(process.execPath, ["--require", guardFile, "-e",
    "const net = require('node:net'); console.log(net.Server.prototype.listen.name, net.Socket.prototype.connect.name)"], { encoding: "utf8" });
  assert.equal(child.stdout.trim(), "guardedListen guardedConnect");
});

// ---- Network (F7) ----

const rawClient = (port, options = {}) => new Promise(resolve => {
  const client = { data: Buffer.alloc(0) };
  const socket = net.connect({ port, host: "127.0.0.1", ...options });
  client.closed = new Promise(done => socket.on("close", done));
  socket.on("data", chunk => { client.data = Buffer.concat([client.data, chunk]); });
  socket.on("error", () => resolve({ ...client, socket }));
  socket.on("connect", () => resolve(Object.assign(client, { socket })));
});

test("v2 uses the stable identity with TLS 1.2 or later on the chosen address only", async t => {
  const env = await setup(t);
  assert.equal(env.agent.server.address().address, "127.0.0.1");
  assert.equal(env.agent.spki, ensureStable(env.configDir, { ips: ["127.0.0.1"] }).spki);
  // connect() in the helper compares the pin, so this request only works if the key is the stable one.
  assert.equal((await env.call("GET", "/api/state")).status, 200);
  for (const version of ["TLSv1.2", "TLSv1.3"]) {
    const socket = await env.connect({ minVersion: version, maxVersion: version });
    assert.equal(socket.getProtocol(), version);
  }
  await assert.rejects(env.connect({ minVersion: "TLSv1", maxVersion: "TLSv1.1", ciphers: "DEFAULT@SECLEVEL=0" }));
  const plain = await rawClient(env.port);
  plain.socket.write("GET /api/state HTTP/1.1\r\nHost: x\r\n\r\n");
  await plain.closed;
  assert.ok(!plain.data.includes("HTTP/"));
});

test("connections from another subnet are closed before TLS reads anything", { skip: process.platform === "darwin" && "127.0.1.5 is not configured on macOS" }, async t => {
  const env = await setup(t, { interfaces: () => loopback("127.0.0.1/24") });
  const seen = [];
  for (const event of ["connection", "secureConnection", "tlsClientError", "request"]) env.agent.server.on(event, () => seen.push(event));
  const outside = await rawClient(env.port, { localAddress: "127.0.1.5" });
  outside.socket.write("hello");
  await closesWithin(outside.closed, "the connection");
  assert.equal(outside.data.length, 0);
  assert.equal(outside.socket.bytesRead, 0);
  assert.deepEqual(seen, []);
  // The same bytes from inside do reach TLS.
  const inside = await rawClient(env.port);
  inside.socket.write("hello, this is not a TLS handshake");
  await closesWithin(inside.closed, "the connection");
  assert.deepEqual(seen, ["connection", "tlsClientError"]);
  assert.equal((await env.call("GET", "/api/state")).status, 200);
});

test("slow peers are disconnected, but event streams and audio are not", async t => {
  const env = await setup(t, { netTimeoutMs: 150, audioService: fakeAudio() });
  const events = await env.openEvents();
  const ws = await env.openAudio();
  const silent = await rawClient(env.port);
  const noRequest = await env.connect();
  noRequest.resume();
  const halfRequest = await env.connect();
  halfRequest.resume();
  halfRequest.write("POST /api/v2/session HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 10\r\n\r\n{");
  await closesWithin(silent.closed, "a peer without a handshake");
  for (const socket of [noRequest, halfRequest]) {
    await closesWithin(new Promise(resolve => { if (socket.destroyed) resolve(); else socket.on("close", resolve); }), "a slow request");
  }
  assert.equal((await env.freq()).status, 200);
  await waitFor(() => events.text.includes("7100000"));
  assert.equal(ws.closed, false);
  assert.equal(events.request.destroyed, false);
});

test("requests with too many or too long headers are refused", async t => {
  const env = await setup(t);
  for (const headers of [`X: ${"a".repeat(20_000)}\r\n`, "a:b\r\n".repeat(3000)]) {
    const socket = await env.connect();
    let text = "";
    socket.on("data", chunk => { text += chunk; });
    const closed = new Promise(resolve => socket.on("close", resolve));
    socket.write(`GET /api/state HTTP/1.1\r\nHost: x\r\n${headers}\r\n`);
    await closesWithin(closed, "the connection");
    assert.match(text, /^HTTP\/1\.1 431 /);
  }
});

const LAN_CHANGES = {
  "another address": () => loopback("127.0.0.2/8"),
  "another prefix": () => loopback("127.0.0.1/16"),
  "two addresses": () => ({ [LAN_NAME]: [...loopback()[LAN_NAME], ...loopback("127.0.0.2/8")[LAN_NAME]] }),
  "no interface": () => ({ other: loopback()[LAN_NAME] }),
  "an error": () => { throw new Error(`cannot read ${LEGACY_TOKEN}`); }
};

for (const [name, change] of Object.entries(LAN_CHANGES)) {
  test(`if the LAN changes (${name}), PTT is released, everything closes and nothing listens again`, async t => {
    let current = () => loopback();
    const env = await setup(t, { interfaces: () => current(), lanCheckMs: 10, txEnabled: true, txGate: () => null, permission: { transmit: true }, audioService: fakeAudio() });
    const events = await env.openEvents();
    const ws = await env.openAudio();
    const idle = await env.connect();
    const idleClosed = new Promise(resolve => idle.on("close", resolve));
    idle.resume();
    assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
    // Without a reply from the radio, everything must still close.
    const hold = env.rig.hold(/^T 0$/);
    current = change;
    await closesBoth(events, ws);
    await closesWithin(idleClosed, "an idle connection");
    await hold.seen;
    assert.equal(env.agent.server.listening, false);
    hold.release();
    await waitFor(() => env.rig.ptt === 0);
    assert.equal(env.agent.snapshot("").operator, null);
    // It must not listen again, even if the same address comes back.
    current = () => loopback();
    await sleep(60);
    assert.equal(env.agent.server.listening, false);
    await assert.rejects(env.connect());
    const text = env.logs.join("\n");
    assert.match(text, /red elegida ha cambiado/);
    assert.ok(!text.includes(LEGACY_TOKEN) && !text.includes(env.a.token));
  });
}

// ---- Identity (F4) ----

test("old owner and guest tokens give no access in v2", async t => {
  const legacyDir = temp(t);
  const legacy = createRemoteAgent({ configDir: legacyDir });
  t.after(() => legacy.close());
  const { token: guest } = legacy.guests.invite({ label: "Guest", permissions: { main: { transmit: true } } });
  const dir = install({ config: { token: LEGACY_TOKEN } });
  fs.copyFileSync(path.join(legacyDir, "remote-guests.json"), path.join(dir, "remote-guests.json"));
  const env = await setup(t, { dir });
  for (const token of [LEGACY_TOKEN, guest, legacy.token]) {
    assert.equal((await env.call("GET", "/api/state", { token })).status, 401);
    assert.equal((await env.call("GET", `/api/events?token=${token}`, { token: "" })).status, 401);
  }
});

test("identity comes from the session, not from X-Client-Id or cid", async t => {
  const env = await setup(t);
  const b = env.addClient();
  assert.equal((await env.freq(env.a, { headers: { "X-Client-Id": "same" } })).status, 200);
  assert.equal((await env.freq(b, { headers: { "X-Client-Id": "same" } })).status, 409);
  assert.equal((await env.freq(b, { headers: { "X-Client-Id": env.a.id, "X-Forwarded-For": "127.0.0.1" } })).status, 409);
  assert.equal((await env.call("POST", `/api/cmd?cid=${env.a.id}`, { token: b.token, body: { cmd: "freq", value: 7_100_000 } })).status, 409);
  assert.equal((await env.call("GET", "/api/state", { token: b.token, headers: { "X-Client-Id": env.a.id } })).json.operator, "other");
});

test("two windows of one client share one control", async t => {
  const env = await setup(t);
  assert.equal((await env.freq(env.a, { headers: { "X-Client-Id": "w1" } })).status, 200);
  assert.equal((await env.freq(env.a, { headers: { "X-Client-Id": "w2" } })).status, 200);
  const second = { ...env.a, token: env.login(env.a) };
  assert.equal((await env.freq(second)).status, 200, "a second session of the same client");
  assert.equal((await env.call("GET", "/api/state", { token: second.token })).json.operator, "me");
});

test("only the Authorization header and, for events, one token parameter carry the session", async t => {
  const env = await setup(t);
  const { token } = env.a;
  for (const [method, url, headers] of [
    ["GET", "/api/state", {}], ["GET", `/api/state?token=${token}`, {}], ["GET", "/api/state", { Cookie: `token=${token}` }],
    ["GET", "/api/state", { Authorization: token }], ["GET", "/api/state", { Authorization: `Basic ${token}` }],
    ["GET", "/api/state", { Authorization: `bearer  ${token}` }], ["GET", "/api/state", { Authorization: `Bearer ${token} x` }],
    ["GET", "/api/state", { "X-Client-Id": env.a.id }], ["POST", `/api/cmd?token=${token}`, {}],
    ["GET", `/api/events?token=${token}&token=${token}`, {}], ["GET", "/api/events?token=", {}],
    // A wrong header is never replaced by the parameter.
    ["GET", `/api/events?token=${token}`, { Authorization: "Bearer wrong" }]
  ]) {
    const reply = await env.call(method, url, { token: "", headers });
    assert.equal(reply.status, 401, `${method} ${url} ${Object.keys(headers)}`);
    assert.equal(reply.headers["www-authenticate"], "Bearer");
  }
  const events = await env.openEvents(env.a, { query: true });
  assert.equal(events.status, 200);
  await waitFor(() => events.text.includes("data: {"));
});

// ---- Routes (F2) ----

// Expected access for every route of handleApi. "session" routes are also open without permissions, but only for stops
// in the case of /api/cmd, /api/rotor and /api/devices/cmd. Every other route and method must be refused.
const ROUTES = {
  "GET /api/state": "listen", "GET /api/events": "listen", "GET /api/config": "listen", "GET /api/me": "listen",
  "GET /api/radios": "listen", "POST /api/heartbeat": "listen",
  "POST /api/cmd": "session", "POST /api/rotor": "session", "POST /api/devices/cmd": "session",
  "GET /api/v2/stations": "session", "POST /api/v2/control/release": "session",
  "POST /api/v2/enroll/start": "public", "POST /api/v2/enroll/status": "public",
  "POST /api/v2/session/challenge": "public", "POST /api/v2/session": "public",
  ...Object.fromEntries([
    "GET /api/listen/state", "GET /api/guests", "POST /api/guests", "POST /api/guests/revoke", "GET /api/txlog", "GET /api/txlog.csv",
    "POST /api/power", "GET /api/update", "GET /api/qso", "POST /api/qso", "POST /api/qso/import", "GET /api/qso.adif",
    "GET /api/qrz/lookup", "POST /api/lotw/upload", "GET /api/cw/memories", "POST /api/cw/memories", "GET /api/dxcluster",
    "GET /api/ftx", "POST /api/ftx", "GET /api/rotor", "GET /api/devices", "GET /api/settings", "GET /api/settings/value",
    "POST /api/settings", "GET /api/audio"
  ].map(route => [route, "denied"]))
};
const METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"];

// The agent's source is the list of routes. Every quoted "METHOD /api/..." must be in the table, and so must the path of
// every other "/api/..." text in the code. A new route fails here however it is compared, unless its path is built in
// pieces. The v2 routes are also compared with the exported table that the agent itself uses to decide.
test("every route in the agent's source is in the table", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-agent.cjs"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const routes = new Set([...source.matchAll(/["'`](GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS) (\/api\/[\w./-]+)/g)].map(match => `${match[1]} ${match[2]}`));
  assert.ok(routes.size > 35, "the search must still find the routes");
  assert.deepEqual([...routes].filter(route => !Object.hasOwn(ROUTES, route)), []);
  const known = new Set(Object.keys(ROUTES).map(route => route.split(" ")[1]));
  const paths = [...source.matchAll(/\/api\/[\w./-]+/g)].map(match => match[0]);
  assert.deepEqual([...new Set(paths)].filter(item => !known.has(item)), []);
  const open = Object.entries(ROUTES).filter(([, access]) => access !== "denied");
  assert.deepEqual({ ...V2_ROUTES }, Object.fromEntries(open));
  assert.ok(Object.isFrozen(V2_ROUTES));
});

test("every route and method follows the table for each permission", async t => {
  const env = await setup(t, { permission: { listen: true, control: false } });
  const clients = {
    none: { token: "" }, session: env.addClient(null), listen: env.a, control: env.addClient({ listen: true, control: true }),
    controlWithoutListen: env.addClient({ listen: false, control: true, transmit: true })
  };
  const paths = [...new Set(Object.keys(ROUTES).map(route => route.split(" ")[1])), "/api/unknown", "/api/", "/api/v2", "/api/state/"];
  const bodies = { "/api/cmd": { cmd: "freq", value: 7_100_000 }, "/api/rotor": { operation: "park" }, "/api/devices/cmd": { id: "x", command: "read" } };
  const needsControl = Object.keys(bodies);
  bodies["/api/heartbeat"] = { window: WINDOW, press: 1 };
  let checked = 0;
  for (const url of paths) {
    for (const method of METHODS) {
      const access = ROUTES[`${method} ${url}`] ?? "denied";
      // The four public routes are tested separately, because they share one limit per address.
      if (access === "public") continue;
      for (const [who, client] of Object.entries(clients)) {
        const label = `${who} ${method} ${url}`;
        if (label.endsWith("GET /api/events") && ["listen", "control"].includes(who)) {
          const events = await env.openEvents(client);
          assert.equal(events.status, 200, label);
          events.request.destroy();
          continue;
        }
        const body = method === "POST" && access !== "denied" && url !== "/api/v2/control/release" ? bodies[url] ?? {} : undefined;
        const reply = await env.call(method, url, { token: client.token, body });
        let expected = 403;
        if (who === "none") expected = 401;
        else if (needsControl.includes(url) && access !== "denied") expected = url === "/api/cmd" && who === "control" ? 200 : 403;
        else if (access === "session") expected = 200;
        else if (access === "listen" && ["listen", "control"].includes(who)) expected = url === "/api/heartbeat" && who === "listen" ? [200, 409] : 200;
        assert.ok([expected].flat().includes(reply.status), `${label}: ${reply.status}`);
        assert.equal(reply.headers["cache-control"], "no-store", label);
        if (reply.status === 403 && method !== "HEAD") assert.deepEqual(reply.json, { error: "Sin permiso." }, label);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 900);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("static files need no session, only accept GET and HEAD and hold no secrets", async t => {
  const env = await setup(t, { config: { token: LEGACY_TOKEN } });
  for (const url of ["/", "/remote.html", "/remote-ui.js", "/remote.css"]) {
    const reply = await env.call("GET", url, { token: "" });
    assert.equal(reply.status, 200, url);
    assert.match(reply.headers["content-security-policy"], /default-src 'self'/);
    assert.equal(reply.headers["x-content-type-options"], "nosniff");
    assert.ok(!reply.text.includes(LEGACY_TOKEN) && !reply.text.includes(env.spki) && !reply.text.includes(env.agentId));
    assert.equal((await env.call("HEAD", url, { token: "" })).status, 200);
    assert.equal((await env.call("POST", url, { token: "" })).status, 404);
  }
  for (const url of ["/remote-lan.cjs", "/remote-agent.cjs", `/${STORE_FILE}`, `/${IDENTITY_FILE}`, "/../remote-agent.json"]) {
    assert.equal((await env.call("GET", url, { token: "" })).status, 404, url);
  }
});

test("pages from other sites get no CORS permission", async t => {
  const env = await setup(t);
  const headers = { Origin: "https://evil.example", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization" };
  const replies = [
    await env.call("OPTIONS", "/api/cmd", { token: "", headers }), await env.call("GET", "/api/state", { headers }),
    await env.call("OPTIONS", "/api/v2/session", { token: "", headers }),
    // A page can send text/plain without asking first, so it is refused.
    await env.call("POST", "/api/v2/session/challenge", { token: "", raw: "{}", headers: { ...headers, "Content-Type": "text/plain" } })
  ];
  assert.deepEqual(replies.map(reply => reply.status), [401, 200, 401, 415]);
  for (const reply of replies) assert.deepEqual(Object.keys(reply.headers).filter(name => name.startsWith("access-control")), []);
});

// ---- What each reply shows (F2) ----

test("replies only show what a receive-only client may know", async t => {
  const env = await setup(t, {
    txEnabled: true, cwEnabled: true, permission: { transmit: true }, audioService: fakeAudio(),
    config: {
      token: LEGACY_TOKEN, callsign: "EA5OWN", qrz: { username: "qrzuser", password: "qrzpass" },
      accessories: { amplifier: { operateAllowed: true, host: "10.9.9.9", port: 1234 } }
    }
  });
  const b = env.addClient();
  await env.freq(b);
  const get = async (url, client = env.a) => (await env.call("GET", url, { token: client.token })).json;
  const state = await get("/api/state");
  assert.deepEqual([state.operator, state.txEnabled, state.cw.enabled, state.caps.tune], ["other", false, false, false]);
  assert.equal((await get("/api/state", b)).operator, "me");
  assert.deepEqual([state.caps.level.RFPOWER.set, state.caps.func.TUNER.set, state.caps.level.AF.set], [false, false, true]);
  assert.equal(state.accessories.amplifier.operateAllowed, false);
  assert.equal(state.accessories.tuner.supported, false);
  assert.deepEqual(state.relay, { configured: false, connected: false });
  // A new field must be reviewed before it is added to this list.
  assert.deepEqual(Object.keys(state).sort(), [
    "accessories", "caps", "connected", "cw", "freq", "funcs", "levels", "meters", "mode", "notice", "operator", "passband", "ptt",
    "relay", "smeter", "split", "tune", "tuneResult", "tx", "txAlert", "txEnabled", "txInhibit", "txSeconds", "vfo"
  ]);
  const replies = {
    config: await get("/api/config"), me: await get("/api/me"), radios: await get("/api/radios"), stations: await get("/api/v2/stations")
  };
  assert.deepEqual(replies, {
    config: { callsign: "", radioScope: "none", audio: { rx: true, tx: false } },
    me: { role: "client", label: "Test client 1", radio: "main", listen: true, control: true, transmit: false, bands: [], maxPowerW: null },
    radios: { radios: [{ id: "main", label: "main", connected: true, busy: true, transmitting: false }] },
    stations: {
      agentId: env.agentId, agentName: "Test agent",
      stations: [{ id: env.station.id, name: "Test shack", timeZone: "Europe/Madrid", radios: ["main"] }]
    }
  });
  const all = JSON.stringify([state, replies, (await env.freq(b)).json]);
  for (const secret of [LEGACY_TOKEN, "EA5OWN", "qrzuser", "10.9.9.9", "EA5T2", "Test client 2", b.id, b.operatorId, env.a.id, env.configDir, env.a.token]) {
    assert.ok(!all.includes(secret) && !all.includes(JSON.stringify(secret).slice(1, -1)), secret);
  }
});

test("stations only shows what the client can listen to on this agent", async t => {
  const dir = install();
  editJson(dir, STORE_FILE, data => {
    data.stations[0].radios.push("second-radio");
    data.stations.push({ id: "sta_00000000000000bb", name: "Hidden shack", timeZone: "UTC", radios: ["hidden-radio"] });
  });
  const env = await setup(t, { dir });
  const stations = async client => (await env.call("GET", "/api/v2/stations", { token: client.token })).json.stations;
  env.agent.store.setPermission(env.a.operatorId, env.station.id, { listen: true, radios: ["main", "second-radio"] });
  env.agent.store.setPermission(env.a.operatorId, "sta_00000000000000bb", { listen: true, radios: ["hidden-radio"] });
  assert.deepEqual((await stations(env.a)).map(item => [item.id, item.radios]), [[env.station.id, ["main"]]]);
  assert.deepEqual(await stations(env.addClient(null)), []);
  env.agent.store.setPermission(env.a.operatorId, env.station.id, { listen: true, radios: ["second-radio"] });
  assert.deepEqual(await stations(env.a), []);
  assert.equal((await env.call("GET", "/api/state")).status, 403, "the permission must include this agent's radio");
});

// ---- Public routes (F6) ----

const post = (env, name, body, options = {}) => env.call("POST", `/api/v2/${name}`, { token: "", body, ...options });
const random = size => crypto.randomBytes(size).toString("base64url");

function enrollRequest(env, invite, { code = invite.code } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const fields = {
    inviteId: invite.id, publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url"), clientNonce: random(32)
  };
  const message = enrollMessage({ agentId: env.agentId, spki: env.spki, ...fields });
  const body = {
    ...fields, label: "Enrolled over HTTP",
    proof: crypto.createHmac("sha256", Buffer.from(code, "base64url")).update(`client\n${message}`).digest("base64url"),
    signature: crypto.sign("sha256", Buffer.from(message), privateKey).toString("base64url")
  };
  return { body, message, privateKey };
}

test("a client enrols and logs in through the public routes", async t => {
  let clock = 1000;
  const env = await setup(t, { authNow: () => clock });
  const { operatorId } = env.a;
  const invite = env.agent.auth.createInvite({ operatorId });
  const { body, message, privateKey } = enrollRequest(env, invite);
  const started = await post(env, "enroll/start", body);
  assert.equal(started.status, 200);
  assert.deepEqual(Object.keys(started.json).sort(), ["number", "serverNonce", "serverProof"]);
  assert.equal(started.json.number, compareNumber(message, started.json.serverNonce));
  const text = statusMessage({ inviteId: invite.id, agentId: env.agentId, spki: env.spki, clientNonce: body.clientNonce, serverNonce: started.json.serverNonce });
  const status = async () => (await post(env, "enroll/status", {
    inviteId: invite.id, signature: crypto.sign("sha256", Buffer.from(text), privateKey).toString("base64url")
  })).json;
  assert.deepEqual(await status(), { state: "pending" });
  const { clientId } = env.agent.auth.confirmEnroll(invite.id, started.json.number);
  assert.deepEqual(await status(), { state: "active", clientId });

  const challenged = await post(env, "session/challenge", { clientId });
  assert.deepEqual([challenged.status, Object.keys(challenged.json).sort(), challenged.json.expiresInMs], [200, ["challenge", "expiresInMs"], 30_000]);
  const { challenge } = challenged.json;
  const login = { challenge, clientId, signature: env.sign({ id: clientId, privateKey }, challenge) };
  const opened = await post(env, "session", login);
  assert.deepEqual([opened.status, Object.keys(opened.json).sort(), opened.json.expiresInMs], [200, ["expiresInMs", "token"], 600_000]);
  for (const reply of [started, challenged, opened]) assert.equal(reply.headers["cache-control"], "no-store");
  assert.equal((await env.call("GET", "/api/state", { token: opened.json.token })).status, 200);
  assert.deepEqual([(await post(env, "session", login)).status], [403], "a challenge is used once");
  assert.ok(!env.logs.join("\n").includes(opened.json.token));
  // The time left is always a whole number that is never negative.
  const real = env.agent.auth.challenge;
  for (const [expiresAt, expected] of [[1500.9, 500], [1000, 0], [0, 0], [NaN, 0]]) {
    env.agent.auth.challenge = () => ({ challenge: "x", expiresAt });
    assert.equal((await post(env, "session/challenge", { clientId })).json.expiresInMs, expected);
  }
  env.agent.auth.challenge = real;
});

test("failed enrolments and logins never say why", async t => {
  const env = await setup(t);
  const { auth, store } = env.agent;
  const invite = () => auth.createInvite({ operatorId: env.a.operatorId });
  const used = invite();
  auth.startEnroll(enrollRequest(env, used).body);
  const refused = [
    await post(env, "enroll/start", enrollRequest(env, invite(), { code: random(16) }).body),
    await post(env, "enroll/start", enrollRequest(env, { id: "inv_0000000000000000", code: random(16) }).body),
    await post(env, "enroll/start", enrollRequest(env, used).body.inviteId ? enrollRequest(env, { ...used, code: random(16) }).body : {}),
    await post(env, "enroll/start", { ...enrollRequest(env, invite()).body, label: "" }),
    ...await Promise.all([used.id, "inv_0000000000000000", invite().id].map(inviteId => post(env, "enroll/status", { inviteId, signature: random(70) })))
  ];
  const revoked = env.addClient();
  store.revokeClient(revoked.id);
  for (const clientId of [env.a.id, revoked.id, "cl_0000000000000000"]) {
    const challenge = await post(env, "session/challenge", { clientId });
    assert.deepEqual([challenge.status, challenge.json.challenge.length], [200, 43]);
    refused.push(await post(env, "session", { challenge: challenge.json.challenge, clientId, signature: random(70) }));
  }
  for (const reply of refused) assert.deepEqual([reply.status, reply.text], [403, "{\"error\":\"Solicitud rechazada.\"}"]);
});

test("unexpected errors give a generic reply and never reach the logs", async t => {
  const env = await setup(t);
  const { auth } = env.agent;
  const secret = path.join(env.configDir, "secret");
  const fields = { inviteId: "x", publicKey: "x", clientNonce: "x", proof: "x", signature: "x", label: "x" };
  const errors = [
    Object.assign(new Error(secret, { cause: new Error(secret) }), { code: "ENROLL_NOT_SAVED" }),
    Object.assign(new Error(secret), { code: "EACCES" }), new TypeError(secret), secret, null
  ];
  for (const error of errors) {
    auth.startEnroll = () => { throw error; };
    auth.challenge = () => { throw error; };
    for (const reply of [await post(env, "enroll/start", fields), await post(env, "session/challenge", { clientId: "x" })]) {
      assert.deepEqual([reply.status, reply.text], [500, "{\"error\":\"Error interno.\"}"]);
    }
  }
  assert.ok(!env.logs.join("\n").includes("secret"));
});

test("errors reported by the login module are logged without details", async t => {
  const env = await setup(t);
  // The client and its sessions end, and a listener fails. The sweep reports that error through onError.
  env.agent.auth.onClientEnd(() => { throw new Error(LEGACY_TOKEN); });
  const getClient = env.agent.store.getClient;
  env.agent.store.getClient = () => null;
  await waitFor(() => env.logs.some(line => /autenticación/.test(line)));
  env.agent.store.getClient = getClient;
  assert.ok(!env.logs.join("\n").includes(LEGACY_TOKEN));
});

test("public routes only accept small JSON objects with exactly their text fields", async t => {
  const env = await setup(t);
  const send = raw => env.call("POST", "/api/v2/session/challenge", { token: "", raw });
  for (const [raw, status] of [
    ["{", 400], ["", 400], ["null", 400], ["[]", 400], ["\"x\"", 400], ["1", 400], ["true", 400], ["{}", 400], ["[{\"clientId\":\"x\"}]", 400],
    ["{\"clientId\":1}", 400], ["{\"clientId\":null}", 400], ["{\"clientId\":[\"x\"]}", 400], ["{\"clientId\":\"x\",\"extra\":\"y\"}", 400],
    ["{\"__proto__\":{\"clientId\":\"x\"}}", 400], [JSON.stringify({ clientId: "x".repeat(4096) }), 413], ["{\"clientId\":\"x\"}", 200]
  ]) assert.equal((await send(raw)).status, status, raw.slice(0, 50));
});

test("the four public routes share 30 requests per minute and address, whatever the headers say", async t => {
  let clock = 0;
  const env = await setup(t, { authNow: () => clock });
  const names = ["enroll/start", "enroll/status", "session/challenge", "session"];
  for (let i = 0; i < 30; i += 1) {
    assert.equal((await post(env, names[i % 4], {}, { headers: { "X-Forwarded-For": `10.0.0.${i}`, "X-Client-Id": `c${i}` } })).status, 400);
  }
  for (const name of names) {
    const reply = await post(env, name, {}, { headers: { "X-Forwarded-For": "10.9.9.9" } });
    assert.deepEqual([reply.status, reply.json], [429, { error: "Demasiadas peticiones." }]);
  }
  // It is counted before reading the body, so a body that never arrives does not delay the reply.
  const slow = await env.callSlowly("POST", "/api/v2/session", { token: "", body: {}, headers: { "Content-Type": "application/json", "Content-Length": 2 } });
  assert.equal((await slow.reply).status, 429);
  // A session that is already open is never affected by the limit, or by failed logins from the same address.
  for (let i = 0; i < 40; i += 1) assert.equal((await env.call("GET", "/api/state", { token: "wrong" })).status, 401);
  assert.equal((await env.call("GET", "/api/state")).status, 200);
  assert.equal((await env.freq()).status, 200);
  assert.equal((await env.cmd({ cmd: "ptt", value: false })).status, 200);
  clock = 60_000;
  assert.equal((await post(env, "session", {})).status, 400);
});

// ---- Live connections (F5) ----

// Records what the radio client is told, and whether someone still had control at that moment.
function watchStops(env) {
  const stops = [];
  const { setPtt } = env.agent.client;
  env.agent.client.setPtt = function (on, ...rest) {
    if (!on) stops.push(env.agent.snapshot("").operator);
    return setPtt.call(this, on, ...rest);
  };
  return stops;
}

test("revocation closes events and audio and releases control", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const { a, agent } = env;
  const b = env.addClient();
  let response;
  let socket;
  agent.server.on("request", (_, found) => { response = found; });
  agent.server.on("upgrade", (_, found) => { socket = found; });
  const events = await env.openEvents(a);
  const stream = response;
  const ws = await env.openAudio(a);
  await env.freq(a);
  const other = await env.openEvents(b);
  const stops = watchStops(env);
  agent.store.revokeClient(a.id);
  // All of this happens before revokeClient returns: first the stop, with control still held, and then the rest.
  assert.deepEqual(stops, ["other"]);
  assert.equal(agent.snapshot("").operator, null);
  assert.deepEqual([stream.destroyed, socket.writableEnded], [true, true]);
  await closesBoth(events, ws);
  assert.equal((await env.call("GET", "/api/state", { token: a.token })).status, 401);
  assert.equal((await env.freq(b)).status, 200);
  assert.equal(other.request.destroyed, false);
  assert.ok(env.rig.log.includes("T 0"));
});

test("revocation does not wait for the radio", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const events = await env.openEvents();
  const ws = await env.openAudio();
  await env.freq();
  const hold = env.rig.hold(/^T 0$/);
  env.agent.store.revokeOperator(env.a.operatorId);
  await closesBoth(events, ws);
  assert.equal(env.agent.snapshot("").operator, null);
  await hold.seen;
  hold.release();
});

test("revocation stops a tune or CW in progress", async t => {
  const open = { txEnabled: true, txGate: () => null, permission: { transmit: true } };
  for (const [options, body, active, stop] of [
    [{}, { cmd: "tune" }, state => state.tune !== null, "T 0"],
    [{ cwEnabled: true, radio: ftx1() }, { cmd: "cw", text: "CQ CQ CQ CQ CQ", wpm: 5 }, state => state.cw.active, "W KY00; 0"]
  ]) {
    const env = await setup(t, { ...open, ...options });
    assert.equal((await env.cmd(body)).status, 200);
    assert.equal(active(env.agent.snapshot("")), true);
    env.rig.log.length = 0;
    env.agent.store.revokeClient(env.a.id);
    await waitFor(() => env.rig.log.includes(stop) && !active(env.agent.snapshot("")));
    await waitFor(() => env.rig.log.includes("T 0"));
  }
});

test("renewing the session keeps connections open, and they close when the last one expires", async t => {
  let clock = 0;
  const env = await setup(t, { authNow: () => clock, audioService: fakeAudio() });
  let response;
  let socket;
  env.agent.server.on("request", (_, found) => { response = found; });
  env.agent.server.on("upgrade", (_, found) => { socket = found; });
  const events = await env.openEvents();
  const stream = response;
  const ws = await env.openAudio();
  clock = 599_999;
  const token = env.login(env.a);
  await env.freq({ ...env.a, token });
  clock = 600_001;
  env.agent.auth.sweep();
  assert.equal((await env.call("GET", "/api/state")).status, 401, "the first session has expired");
  const seen = events.text.length;
  await waitFor(() => events.text.length > seen);
  assert.deepEqual([ws.closed, env.agent.snapshot("").operator], [false, "other"]);
  clock = 1_199_999;
  const stops = watchStops(env);
  env.agent.auth.sweep();
  assert.deepEqual([stops, env.agent.snapshot("").operator], [["other"], null]);
  // Closed by the end of the session itself, before any timer runs.
  assert.deepEqual([stream.destroyed, socket.writableEnded], [true, true]);
  await closesBoth(events, ws);
});

test("losing listen closes events and audio, and losing control only releases control", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const b = env.addClient();
  const other = [await env.openEvents(b), await env.openAudio(b)];
  const events = await env.openEvents();
  const ws = await env.openAudio();
  const stops = watchStops(env);
  for (const permission of [{ control: false }, { control: true, radios: [] }, { listen: false }]) {
    env.setPermission(env.a, { control: true });
    assert.equal((await env.freq()).status, 200);
    stops.length = 0;
    env.setPermission(env.a, permission);
    // Immediately, without waiting for the timer that reviews every client.
    assert.deepEqual([stops, env.agent.snapshot("").operator], [["other"], null]);
    if (permission.control === false) {
      const seen = events.text.length;
      await waitFor(() => events.text.length > seen);
      assert.equal(ws.closed, false);
      assert.equal((await env.freq()).status, 403);
      assert.equal((await env.freq(b)).status, 200);
      assert.equal((await env.call("POST", "/api/v2/control/release", { token: b.token })).status, 200);
      continue;
    }
    await closesBoth(events, ws);
    assert.equal((await env.call("GET", "/api/state")).status, 403);
    break;
  }
  assert.deepEqual([other[0].request.destroyed, other[1].closed], [false, false]);
});

test("losing listen while holding control releases the radio first", async t => {
  const env = await setup(t);
  await env.freq();
  const stops = watchStops(env);
  env.setPermission(env.a, { listen: false, control: true, transmit: true });
  assert.deepEqual([stops, env.agent.snapshot("").operator], [["other"], null]);
});

for (const [name, breakAccess] of Object.entries({
  "permissions changed without a notification": store => { store.permissionOf = () => null; },
  "permissions cannot be read": store => { store.permissionOf = () => { throw new Error(LEGACY_TOKEN); }; },
  "clients cannot be read": store => { store.getClient = () => { throw new Error(LEGACY_TOKEN); }; }
})) {
  test(`a missed notification cannot keep access open: ${name}`, async t => {
    const audio = fakeAudio();
    const env = await setup(t, { audioService: audio, aliveMs: 5 });
    let response;
    env.agent.server.on("request", (_, found) => { response = found; });
    const events = await env.openEvents();
    const streamResponse = response;
    const ws = await env.openAudio();
    await env.freq();
    audio.packet();
    await ws.next(message => message.binary);
    const stops = watchStops(env);
    const written = [];
    streamResponse.write = text => written.push(text);
    ws.messages.length = 0;
    breakAccess(env.agent.store);
    // Checked when it is sent, before any timer runs.
    audio.packet();
    await closesBoth(events, ws);
    assert.deepEqual(ws.messages.filter(message => message.binary), []);
    assert.deepEqual(written, []);
    await waitFor(() => env.agent.snapshot("").operator === null);
    assert.equal(stops[0], "other");
    assert.ok(!env.logs.join("\n").includes(LEGACY_TOKEN));
  });
}

test("a listener that fails does not stop the agent from ending the client's access", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const events = await env.openEvents();
  const ws = await env.openAudio();
  await env.freq();
  env.agent.auth.onClientEnd(() => { throw new Error("broken"); });
  env.agent.client.setPtt = () => { throw new Error("broken"); };
  assert.throws(() => env.agent.store.revokeClient(env.a.id), /broken/);
  assert.equal(env.agent.snapshot("").operator, null);
  await closesBoth(events, ws);
  delete env.agent.client.setPtt;
});

test("a client's oldest stream or socket makes room for a new one, and there are limits for all clients", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const own = [];
  for (let i = 0; i < 4; i += 1) own.push(await env.openEvents());
  const fifth = await env.openEvents();
  await closesWithin(own[0].closed, "the oldest stream");
  assert.deepEqual([...own.slice(1), fifth].map(events => [events.status, events.request.destroyed]), Array(4).fill([200, false]));
  const clients = Array.from({ length: 8 }, () => env.addClient());
  for (const client of clients.slice(0, 7)) for (let i = 0; i < 4; i += 1) assert.equal((await env.openEvents(client)).status, 200);
  assert.equal((await env.openEvents(clients[7])).status, 429);

  const first = await env.openAudio();
  await env.openAudio();
  const third = await env.openAudio();
  assert.equal(await first.waitClose(), 4408);
  assert.equal(third.closed, false);
  for (const client of clients.slice(0, 3)) { await env.openAudio(client); await env.openAudio(client); }
  assert.equal((await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(clients[4]) })).status, 429);
});

test("a stream that stops reading is closed instead of storing data", async t => {
  const env = await setup(t);
  let response;
  env.agent.server.on("request", (_, found) => { response = found; });
  const events = await env.openEvents();
  Object.defineProperty(response, "writableLength", { value: 256 * 1024 + 1 });
  await env.freq();
  await closesWithin(events.closed, "the stream");
});

// ---- Access that ends in the middle of something (F4) ----

test("access that ends while the body is being read has no effect on the radio", async t => {
  const env = await setup(t);
  for (const [end, status, client] of [
    [item => env.agent.store.revokeClient(item.id), 401, env.addClient()],
    [item => env.setPermission(item, { control: false }), 403, env.addClient()],
    [item => env.setPermission(item, { listen: false }), 403, env.addClient()]
  ]) {
    const body = { cmd: "freq", value: 7_100_000 };
    const slow = await env.callSlowly("POST", "/api/cmd", {
      token: client.token, body, headers: { "Content-Type": "application/json", "Content-Length": JSON.stringify(body).length }
    });
    // The agent has authenticated this request once it has the headers, so it is now waiting for the body.
    const received = new Promise(resolve => env.agent.server.once("request", resolve));
    await received.catch(() => {});
    end(client);
    slow.finish();
    assert.equal((await slow.reply).status, status);
    assert.deepEqual(env.rig.log.filter(line => line.startsWith("F ")), []);
    assert.equal(env.agent.snapshot("").operator, null);
  }
});

test("access that ends during a radio command does not give control back", async t => {
  const env = await setup(t);
  const b = env.addClient();
  for (const end of [() => env.setPermission(env.a, { control: false, listen: false }), () => env.agent.store.revokeClient(env.a.id)]) {
    env.setPermission(env.a, { control: true });
    const hold = env.rig.hold(/^F 7100000$/);
    const reply = env.freq();
    await hold.seen;
    end();
    hold.release();
    const { status, json } = await reply;
    assert.ok([200, 401].includes(status));
    assert.equal(json.state, undefined, "the state is only for clients that can listen");
    assert.equal(env.agent.snapshot("").operator, null);
    assert.equal((await env.freq(b)).status, 200);
    assert.equal((await env.call("POST", "/api/v2/control/release", { token: b.token })).status, 200);
  }
});

test("access that ends while audio is being opened gets no audio", async t => {
  const audio = fakeAudio();
  const env = await setup(t, { audioService: audio });
  for (const end of [client => env.agent.store.revokeClient(client.id), client => env.setPermission(client, { listen: false })]) {
    const client = env.addClient();
    const ws = await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(client) });
    assert.equal(ws.status, 101);
    end(client);
    ws.sendJson({ type: "auth", window: WINDOW });
    assert.equal(await ws.waitClose(), 4401);
    assert.deepEqual([ws.messages, audio.subscribers.size], [[], 0]);
  }
});

// ---- The transmit gate (F1) ----

const OPEN = { txEnabled: true, txGate: () => null, permission: { control: true, transmit: true } };

test("v2 never transmits in phase 1", async t => {
  const env = await setup(t, { txEnabled: true, cwEnabled: true, config: { txEnabled: true, txGate: null }, permission: { control: true, transmit: true } });
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }, { cmd: "amp", value: "operate" }]) {
    const reply = await env.cmd(body);
    assert.deepEqual([reply.status, reply.json], [403, { error: TX_REFUSED }], body.cmd);
  }
  for (const body of [
    { cmd: "func", name: "TUNER", on: true }, { cmd: "func", name: "TUNER", on: false }, { cmd: "level", name: "RFPOWER", value: 1 },
    { cmd: "setting" }, { cmd: "power" }, { cmd: "raw", value: "TX1" }, { cmd: "__proto__" }, { cmd: ["ptt"], value: true }, {}
  ]) assert.equal((await env.cmd(body)).status, 403, JSON.stringify(body));
  for (const body of [{ cmd: "mode", value: "LSB" }, { cmd: "step", value: 100 }, { cmd: "split", value: false }, { cmd: "vfo", value: "A" },
    { cmd: "level", name: "AF", value: 0.3 }, { cmd: "func", name: "NB", on: true }]) {
    assert.equal((await env.cmd(body)).status, 200, JSON.stringify(body));
  }
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal((await env.cmd({ cmd: "ptt", value: false })).status, 200);
});

test("with the default gate, the radio client refuses every keying command and sends every stop", async t => {
  const radio = ftx1();
  const env = await setup(t, { txEnabled: true, radioId: radio.id, radio, radioCat: radio.cat, rawIdleMs: 50 });
  const { client } = env.agent;
  const keying = [
    () => client.setPtt(true), () => client.setPtt(true, { priority: true }), () => client.tune(), () => client.sendMorse("CQ"),
    () => client.sendKeyer("KM1TEST;"), () => client.sendKeyer("KY05;"), () => client.setFunc("TUNER", true), () => client.setLevel("RFPOWER", 1),
    ...["AC123", "AC103", "AC101", "PS0", "EX0101011"].map(line => () => client.sendRaw(line)),
    // A raw read sends the same string to the radio, so it can key it too.
    ...["AC123", "AC103", "EX010101"].map(line => () => client.sendRaw(line, { read: true })),
    ...["T 1", "T 3", "\\set_ptt 1", "+T 1", "T 0\nT 1", " T 1", "U VOX 1", "U TUNER 2", "W TX1; 0", "W TX1; ;", "W MX1; 0", "w TX1;", "G TUNE ", ""]
      .map(line => () => client.send(line))
  ];
  for (const command of keying) await assert.rejects(command(), { message: TX_REFUSED }, String(command));
  assert.deepEqual(keyingLines(env.rig), []);
  env.rig.log.length = 0;
  await Promise.all([
    client.setPtt(false), client.sendRaw("TX0"), client.sendRaw("AC120"), client.sendRaw("AC100"), client.sendKeyer("KY00;"), client.setFunc("TUNER", false)
  ]);
  for (const line of ["T 0", "W TX0; 0", "W AC120; 0", "W AC100; 0", "W KY00; 0", "U TUNER 0"]) assert.ok(env.rig.log.includes(line), line);
});

test("only null opens the gate, and stops never ask it", async t => {
  let gate = () => null;
  const env = await setup(t, { ...OPEN, txGate: () => gate() });
  for (const [name, closed] of Object.entries({
    throws: () => { throw new Error(LEGACY_TOKEN); }, undefined: () => undefined, false: () => false, zero: () => 0, empty: () => "",
    object: () => ({}), promise: () => Promise.resolve(null), true: () => true
  })) {
    gate = closed;
    const reply = await env.cmd({ cmd: "ptt", value: true });
    assert.deepEqual([reply.status, reply.json], [403, { error: TX_REFUSED }], name);
    await assert.rejects(env.agent.client.setPtt(true), { message: TX_REFUSED });
  }
  gate = () => "Closed for this test.";
  assert.deepEqual((await env.cmd({ cmd: "ptt", value: true })).json, { error: "Closed for this test." });
  assert.deepEqual(keyingLines(env.rig), []);
  gate = () => null;
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  gate = () => assert.fail("stops must not ask the gate");
  for (const body of [{ cmd: "cwstop" }, { cmd: "amp", value: "standby" }, { cmd: "ptt", value: false }]) assert.equal((await env.cmd(body)).status, 200);
  assert.equal(env.rig.ptt, 0);
  assert.equal((await env.call("POST", "/api/v2/control/release")).status, 200);
});

test("legacy mode has no gate, so it can still transmit", async t => {
  const { createServer } = net;
  const lines = [];
  const radio = createServer(socket => {
    socket.on("error", () => {});
    socket.on("data", chunk => {
      for (const line of String(chunk).split("\n").filter(Boolean)) { lines.push(line); socket.write("RPRT 0\n"); }
    });
  });
  await new Promise(resolve => radio.listen(0, "127.0.0.1", resolve));
  const agent = createRemoteAgent({ configDir: temp(t), port: 0, rigctldPort: radio.address().port, txGate: () => "closed" });
  t.after(async () => { await agent.close(); radio.close(); });
  await agent.start();
  await waitFor(() => agent.client.connected);
  await agent.client.setPtt(true);
  await agent.client.tune();
  assert.deepEqual(lines.filter(line => ["T 1", "G TUNE"].includes(line)), ["T 1", "G TUNE"]);
});

// How to reach each keying path, the line it sends, and how many times the gate is checked before that line: once per
// layer of protection. If a layer is removed, the radio is keyed too early and the test fails.
const tunerAccessory = { accessories: { tuner: { device: "hamlib-rig-tune", ratedPowerW: 10 } } };
const cwBody = { cmd: "cw", text: "CQ" };
const KEYING_PATHS = {
  ptt: { body: { cmd: "ptt", value: true }, line: /^T 1$/, checks: 5 },
  "Hamlib tune": { body: { cmd: "tune" }, line: /^G TUNE$/, checks: 5 },
  "raw CAT tune (ATAS)": { body: { cmd: "tune" }, line: /^W AC123; 0$/, checks: 6, cat: true, options: { tunerKind: "atas" } },
  "raw CAT tune (internal)": { body: { cmd: "tune" }, line: /^W AC103; 0$/, checks: 6, cat: true, options: { tunerKind: "internal" } },
  "accessory tuner over Hamlib": { body: { cmd: "tune" }, line: /^G TUNE$/, checks: 6, options: { config: tunerAccessory } },
  "accessory tuner over raw CAT": { body: { cmd: "tune" }, line: /^W AC103; 0$/, checks: 7, cat: true, options: { config: tunerAccessory } },
  "CW over Hamlib": { body: cwBody, line: /^b CQ$/, checks: 5, options: { cwEnabled: true, radio: findRadio("icom-ic-7300") } },
  "CW memory": { body: cwBody, line: /^W KM5CQ; 0$/, checks: 5, stop: "W KY00; 0", options: { cwEnabled: true, radio: ftx1() } }
};

async function startPath(t, { cat, options }, gate) {
  const radio = cat ? { radioCat: ftx1().cat, radioId: "yaesu-ftx-1", rawIdleMs: 30, tuneWatchMs: 30, tunePollMs: 5 } : {};
  const env = await setup(t, { ...OPEN, ...radio, ...options, txGate: gate });
  // The accessory tuner refuses to start until it knows the power.
  await waitFor(() => env.agent.snapshot("").levels.rfpower !== null);
  return env;
}

for (const [name, item] of Object.entries(KEYING_PATHS)) {
  test(`every check of this path can refuse it on its own: ${name}`, async t => {
    let left = 0;
    const env = await startPath(t, item, () => { left -= 1; return left >= 0 ? null : "closed"; });
    for (let passed = 0; passed < item.checks; passed += 1) {
      left = passed;
      const { status } = await env.cmd(item.body);
      assert.deepEqual([passed, status, keyingLines(env.rig)], [passed, 403, []]);
      await waitFor(() => env.agent.snapshot("").tune === null && !env.agent.snapshot("").ptt);
    }
    left = item.checks;
    await env.cmd(item.body);
    const keyed = keyingLines(env.rig);
    assert.ok(keyed.length === 1 && item.line.test(keyed[0]), JSON.stringify(keyed));
    // The gate closed after the key-down was sent, so a stop follows it.
    await waitFor(() => env.rig.log.lastIndexOf(item.stop ?? "T 0") > env.rig.log.indexOf(keyed[0]) && env.agent.snapshot("").tune === null);
    assert.equal(env.agent.snapshot("").ptt, false);
  });
}

for (const name of ["ptt", "Hamlib tune", "accessory tuner over Hamlib", "CW over Hamlib", "CW memory"]) {
  const { body, line, ...item } = KEYING_PATHS[name];
  for (const [how, cancel, status] of [
    ["the gate closes", env => { env.gate = "closed"; }, 403],
    ["another client stops it", env => env.cmd({ cmd: "ptt", value: false }, env.other), 409],
    ["another client stops CW", env => env.cmd({ cmd: "cwstop" }, env.other), 409],
    ["the client is revoked", env => { env.agent.store.revokeClient(env.a.id); }, 401],
    ["the client loses control", env => { env.setPermission(env.a, { control: false }); }, 409]
  ]) {
    test(`a key-down waiting in the queue is not sent if ${how}: ${name}`, async t => {
      let current = null;
      const env = await startPath(t, item, () => current?.gate ?? null);
      current = env;
      env.other = env.addClient(null);
      const hold = env.rig.hold(/^f$/);
      await hold.seen;
      const reply = env.cmd(body);
      const { queue } = env.agent.client;
      assert.ok(Array.isArray(queue));
      await waitFor(() => env.agent.client.queue.some(entry => line.test(entry.line)));
      const cancelled = cancel(env);
      // The stop goes ahead of the key-down, which is why the key-down must be cancelled.
      if (how !== "the gate closes") await waitFor(() => env.agent.client.queue.some(entry => entry.line === "T 0"));
      hold.release();
      assert.equal((await reply).status, status);
      await cancelled;
      assert.deepEqual(keyingLines(env.rig), []);
      assert.equal(env.rig.ptt, 0);
      assert.equal(env.agent.snapshot("").ptt, false);
    });
  }
}

test("a key-down waiting in the queue is not sent if its control expired and another client took it", async t => {
  let clock = 1_000_000;
  const env = await setup(t, { ...OPEN, now: () => clock });
  const b = env.addClient();
  const hold = env.rig.hold(/^f$/);
  await hold.seen;
  const reply = env.cmd({ cmd: "ptt", value: true });
  await waitFor(() => env.agent.client.queue.some(entry => entry.line === "T 1"));
  // No stop is sent here: the lease ends and another client takes control.
  clock += 30_001;
  const taken = env.freq(b);
  await waitFor(() => env.agent.snapshot(b.id).operator === "me");
  hold.release();
  assert.equal((await reply).status, 409);
  assert.equal((await taken).status, 200);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.ptt, 0);
});

test("a key-down that was already sent is stopped if its client's access ends before the radio replies", async t => {
  for (const [cancel, status] of [
    [env => { env.agent.store.revokeClient(env.a.id); }, 401], [env => env.cmd({ cmd: "ptt", value: false }, env.other), 409],
    [env => { env.gate = "closed"; }, 403]
  ]) {
    let current = null;
    const env = await setup(t, { ...OPEN, txGate: () => current?.gate ?? null });
    current = env;
    env.other = env.addClient(null);
    const hold = env.rig.hold(/^T 1$/);
    const reply = env.cmd({ cmd: "ptt", value: true });
    await hold.seen;
    const cancelled = cancel(env);
    if (status !== 403) await waitFor(() => env.agent.client.queue.some(entry => entry.line === "T 0"));
    hold.release();
    assert.equal((await reply).status, status);
    await cancelled;
    assert.equal(env.agent.snapshot("").ptt, false);
    await waitFor(() => env.rig.log.lastIndexOf("T 0") > env.rig.log.indexOf("T 1"));
    assert.equal(env.rig.ptt, 0);
  }
});

test("a key-down that fails is followed by a stop", async t => {
  const env = await setup(t, OPEN);
  const { setPtt } = env.agent.client;
  env.rig.log.length = 0;
  env.agent.client.setPtt = function (on, ...rest) { return on ? Promise.reject(new Error("no reply")) : setPtt.call(this, on, ...rest); };
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 502);
  assert.ok(env.rig.log.includes("T 0"));
});

test("the second step of a CW memory needs the gate too", async t => {
  let closed = false;
  const env = await startPath(t, KEYING_PATHS["CW memory"], () => (closed ? "closed" : null));
  const hold = env.rig.hold(/^W KM5CQ; 0$/);
  const reply = env.cmd(cwBody);
  await hold.seen;
  closed = true;
  hold.release();
  assert.equal((await reply).status, 403);
  assert.ok(!env.rig.log.includes("W KY05; 0") && env.rig.log.includes("W KY00; 0"));
});

test("a raw CAT tune checks again after reading the power", async t => {
  let current = null;
  const env = await startPath(t, KEYING_PATHS["raw CAT tune (ATAS)"], () => current?.gate ?? null);
  current = env;
  const hold = env.rig.hold(/^W PC; ;$/);
  const reply = env.cmd({ cmd: "tune" });
  await hold.seen;
  env.gate = "closed";
  hold.release();
  assert.equal((await reply).status, 403);
  assert.deepEqual([keyingLines(env.rig), env.agent.snapshot("").tune, env.agent.snapshot("").tuneResult], [[], null, null]);
});

test("even with the gate open, TX needs TX enabled, the transmit permission and its limits, and the tuner stays off", async t => {
  const bands = [{ name: "40m", minHz: 7_000_000, maxHz: 7_200_000 }];
  for (const [options, permission] of [
    [{}, { transmit: false }], [{ txEnabled: false }, { transmit: true }], [{}, { transmit: true, bands }], [{}, { transmit: true, maxPowerW: 5 }]
  ]) {
    const env = await setup(t, { ...OPEN, ...options, permission });
    for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }]) assert.equal((await env.cmd(body)).status, 403, JSON.stringify(permission));
    assert.equal((await env.cmd({ cmd: "func", name: "TUNER", on: true })).status, 403);
    assert.equal((await env.cmd({ cmd: "level", name: "RFPOWER", value: 0.1 })).status, 403);
    assert.deepEqual(keyingLines(env.rig), []);
  }
});

const CAPABLE_AMP = { amplifier: { device: "elecraft-kpa1500", operateAllowed: true } };

function fakeAmplifier() {
  const calls = [];
  return { calls, setOperate: async on => { calls.push(on); }, setBand: async () => {}, close: async () => {} };
}

test("the amplifier needs the gate to operate, and losing access puts it in standby", async t => {
  let left = Infinity;
  const amplifier = fakeAmplifier();
  const env = await setup(t, { ...OPEN, amplifier, config: { accessories: CAPABLE_AMP }, txGate: () => { left -= 1; return left >= 0 ? null : "closed"; } });
  await env.freq();
  // Checked by the route, the command and the accessories.
  for (let passed = 0; passed < 3; passed += 1) {
    left = passed;
    assert.equal((await env.cmd({ cmd: "amp", value: "operate" })).status, 403);
    assert.ok(!amplifier.calls.includes(true), `passed ${passed}`);
  }
  left = 3;
  assert.equal((await env.cmd({ cmd: "amp", value: "operate" })).status, 403, "the gate closed after it was sent");
  assert.deepEqual(amplifier.calls.slice(-2), [true, false]);
  left = Infinity;
  assert.equal((await env.cmd({ cmd: "amp", value: "operate" })).status, 200);
  env.agent.store.revokeClient(env.a.id);
  assert.equal(amplifier.calls.at(-1), false);
  // Band following and the automatic checks never put it back in operation.
  const b = env.addClient();
  const before = amplifier.calls.filter(Boolean).length;
  for (const value of [14_200_000, 7_100_000]) assert.equal((await env.freq(b, { value })).status, 200);
  assert.equal(amplifier.calls.filter(Boolean).length, before);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("accessories ask right before arming the amplifier or starting a tune, and never for a stop", async () => {
  const amplifier = fakeAmplifier();
  const starts = [];
  const tuner = { start: async () => { starts.push("start"); }, stop: async () => { starts.push("stop"); } };
  let closed = true;
  const accessories = createAccessories({
    amplifier, tuner, config: { ...CAPABLE_AMP, ...tunerAccessory.accessories },
    assertTx: () => { if (closed) throw new Error("closed"); }
  });
  await accessories.followBand(7_100_000);
  assert.equal((await accessories.operate()).reason, "refused");
  assert.equal((await accessories.startTune({ powerW: 1 })).ok, false);
  await accessories.standby("operator");
  await accessories.stopTune("operator");
  await accessories.emergencyStop();
  assert.ok(!amplifier.calls.includes(true) && !starts.includes("start") && starts.includes("stop") && amplifier.calls.includes(false));
  closed = false;
  assert.equal((await accessories.operate()).ok, true);
});

// Answers every SmartSDR command with success.
function fakeFlex() {
  const socket = new EventEmitter();
  Object.assign(socket, { lines: [], setEncoding() {}, destroy() {} });
  socket.write = text => {
    const [, sequence, line] = /^C(\d+)\|(.*)\n$/.exec(text);
    socket.lines.push(line);
    setImmediate(() => socket.emit("data", `R${sequence}|0|\n`));
  };
  return socket;
}

test("SmartSDR asks right before every command that keys the radio, also after its own waits", async t => {
  const isKeying = line => /^xmit 1|^transmit tune on|^atu start|operate=1/.test(line);
  const actions = {
    ptt: (session, guard) => session.pttStart(guard), tune: (session, guard) => session.tuneStart(5, guard),
    atu: (session, guard) => session.atuStart(5, guard)
  };
  const limited = allowed => { let left = allowed; return () => { left -= 1; if (left < 0) throw new Error("closed"); }; };
  for (const [name, action] of Object.entries({ ...actions, amplifier: session => session.amplifierOperate("0x42", true) })) {
    for (let allowed = 0; ; allowed += 1) {
      const socket = fakeFlex();
      const session = new SmartSdrSession({ socket, allowTx: true, allowAmplifierOperate: true, assertTx: limited(allowed) });
      t.after(() => session.close().catch(() => {}));
      const error = await action(session).then(() => null, found => found);
      if (!error) { assert.equal(allowed, ["tune", "atu"].includes(name) ? 2 : 1, name); break; }
      assert.deepEqual([error.message, socket.lines.filter(isKeying)], ["closed", []], name);
    }
  }
  for (const [name, action] of Object.entries(actions)) {
    const last = name === "ptt" ? 0 : 1;
    const socket = fakeFlex();
    const session = new SmartSdrSession({ socket, allowTx: true });
    t.after(() => session.close().catch(() => {}));
    await assert.rejects(action(session, limited(last)), /closed/);
    assert.deepEqual(socket.lines.filter(isKeying), []);
    assert.equal(await session.unkey(), true);
  }
});

test("the agent never enables TX in SmartSDR with the default gate", async t => {
  const smartsdr = { host: "127.0.0.1", port: 1, allowTx: true };
  const make = options => {
    const agent = createRemoteAgent({ configDir: install({ dir: temp(t) }), interfaces: () => loopback(), txEnabled: true, radioScope: "smartsdr", smartsdr, ...options });
    t.after(() => agent.close());
    return agent.client;
  };
  const client = make();
  assert.equal(client.options.allowTx, false);
  assert.throws(() => client.options.assertTx(), { message: TX_REFUSED });
  const socket = fakeFlex();
  client.session = new SmartSdrSession({ ...client.options, socket, allowTx: true });
  for (const action of [() => client.setPtt(true), () => client.tune()]) await assert.rejects(action(), { message: TX_REFUSED });
  await client.setPtt(false);
  assert.deepEqual(socket.lines, ["transmit tune off"]);
  client.session = null;
  const open = make({ txGate: () => null });
  assert.equal(open.options.allowTx, true);
  const openSocket = fakeFlex();
  open.session = new SmartSdrSession({ ...open.options, socket: openSocket });
  for (const action of [options => open.setPtt(true, options), options => open.tune(options)]) {
    await assert.rejects(action({ guard: () => { throw new Error("cancelled"); } }), /cancelled/);
  }
  assert.deepEqual(openSocket.lines, []);
  open.session = null;
});

// ---- Stops (F3) ----

const STOPS = [{ cmd: "ptt", value: false }, { cmd: "cwstop" }, { cmd: "amp", value: "standby" }];

test("any session can stop, without permissions or limits and without taking control", async t => {
  const amplifier = fakeAmplifier();
  // With this fixed clock, the limit per second never resets.
  const env = await setup(t, { ...OPEN, now: () => 1_000_000, amplifier, config: { accessories: CAPABLE_AMP } });
  const b = env.addClient(null);
  for (const body of STOPS) {
    const reply = await env.cmd(body, b);
    assert.deepEqual([reply.status, reply.json], [200, { ok: true }], "a client that cannot listen does not get the state");
    assert.equal(env.agent.snapshot("").operator, null);
  }
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  assert.equal((await env.cmd(STOPS[0], b)).status, 200);
  assert.deepEqual([env.rig.ptt, env.agent.snapshot(env.a.id).operator], [0, "me"], "it stops the other client but keeps its control");
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  assert.equal((await env.cmd(STOPS[1], b)).status, 200);
  assert.equal(env.rig.ptt, 0);
  let replies = [];
  for (let i = 0; i < 25; i += 1) replies.push((await env.freq()).status);
  assert.ok(replies.includes(429));
  replies = [];
  for (let i = 0; i < 12; i += 1) for (const body of STOPS) replies.push((await env.cmd(body, b)).status);
  assert.deepEqual([...new Set(replies)], [200]);
  // Nothing that can fail is needed to stop.
  env.agent.store.permissionOf = () => { throw new Error("broken"); };
  env.rig.log.length = 0;
  for (const body of STOPS) assert.deepEqual([(await env.cmd(body, b)).status, (await env.cmd(body, b)).json], [200, { ok: true }]);
  assert.ok(env.rig.log.includes("T 0") && amplifier.calls.at(-1) === false);
  for (const token of ["", "wrong", LEGACY_TOKEN]) assert.equal((await env.cmd(STOPS[0], { token })).status, 401);
});

test("a stop does not renew a control that has expired", async t => {
  let clock = 1_000_000;
  const env = await setup(t, { now: () => clock });
  await env.freq();
  clock += 30_001;
  for (const body of STOPS) assert.equal((await env.cmd(body)).status, 200);
  assert.equal(env.agent.snapshot("").operator, null);
});

test("rotor and device stops can only stop", async t => {
  const sent = [];
  const rotctld = net.createServer(socket => {
    socket.on("error", () => {});
    socket.on("data", chunk => { sent.push(String(chunk)); socket.end("stop:\nRPRT 0\n"); });
  });
  await new Promise(resolve => rotctld.listen(0, "127.0.0.1", resolve));
  t.after(() => rotctld.close());
  const serial = [];
  const env = await setup(t, {
    rotor: { port: rotctld.address().port, motionEnabled: true, park: { azimuth: 0, elevation: 0 } },
    serialFactory: () => ({ write: async text => { serial.push(text); }, read: async () => ";000" }),
    config: { devices: [{ id: "rot", kind: "rotor", protocol: "rotorez", enabled: true }] }
  });
  const b = env.addClient(null);
  const other = env.addClient();
  await env.freq(other);
  const id = "0123456789abcdef";
  for (const client of [env.a, other]) {
    for (const [url, bodies] of [
      ["/api/rotor", [
        { operation: "move", request_id: id, azimuth_deg: 10, elevation_deg: 0 }, { operation: "park", request_id: id },
        { operation: "renew", lease_id: "x" }, { operation: "stop", cancel_request_id: id }, { operation: "stop", azimuth_deg: 1 },
        { operation: ["stop"] }, { operation: "STOP" }, [{ operation: "stop" }], "stop", null, {}, { command: "stop" }
      ]],
      ["/api/devices/cmd", [
        { id: "rot", command: "move", heading: 10 }, { id: "rot", command: "read" }, { id: "rot", command: "stop", heading: 10 },
        { id: "rot", command: ["stop"] }, { id: ["rot"], command: "stop" }, { id: "__proto__", command: "stop", on: true },
        { id: "rot", command: "stop", outlet: "x", on: true, confirm: true }, [], null, { command: "stop" }, { id: "rot" }
      ]]
    ]) {
      for (const body of bodies) assert.equal((await env.call("POST", url, { token: client.token, body })).status, 403, JSON.stringify(body));
    }
  }
  assert.deepEqual([sent, serial], [[], []]);
  for (const [url, body] of [["/api/rotor", { operation: "stop" }], ["/api/devices/cmd", { id: "rot", command: "stop" }]]) {
    const reply = await env.call("POST", url, { token: b.token, body });
    assert.deepEqual([reply.status, reply.json], [200, { ok: true }]);
    const slow = await env.call("POST", url, { token: b.token, raw: "{" });
    assert.equal(slow.status, 403);
  }
  assert.deepEqual([sent, serial], [["+S\n"], [";"]]);
  assert.equal(env.agent.snapshot(other.id).operator, "me");
  // The error does not say which devices exist.
  assert.deepEqual((await env.call("POST", "/api/devices/cmd", { token: b.token, body: { id: "unknown", command: "stop" } })).json, { error: "Parada no confirmada." });
});

// ---- Control (F10) ----

test("PTT still needs a heartbeat every second", async t => {
  const env = await setup(t, OPEN);
  const b = env.addClient();
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  for (let i = 0; i < 6; i += 1) {
    await sleep(250);
    assert.equal((await env.beat()).status, 200);
    assert.equal((await env.beat(b)).status, 409);
  }
  assert.equal(env.rig.ptt, 1);
  const beat = setInterval(() => { env.beat(b).catch(() => {}); }, 200);
  const start = Date.now();
  try { await waitFor(() => env.rig.ptt === 0, 2500); } finally { clearInterval(beat); }
  assert.ok(Date.now() - start >= 700, "only the owner's heartbeats count, and they last one second");
});

test("a heartbeat never gives or renews control, even while transmitting", async t => {
  let clock = 1_000_000;
  const env = await setup(t, { ...OPEN, now: () => clock });
  const b = env.addClient();
  const beat = client => env.beat(client);
  assert.equal((await beat(env.a)).status, 200);
  assert.equal(env.agent.snapshot("").operator, null);
  await env.freq();
  clock += 29_000;
  await beat(env.a);
  clock += 1000;
  assert.equal(env.agent.snapshot("").operator, null);
  assert.equal((await env.freq(b)).status, 200);
  clock += 30_000;
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  for (let i = 0; i < 32; i += 1) { clock += 950; await beat(env.a); }
  await waitFor(() => env.rig.ptt === 0);
  assert.equal(env.agent.snapshot("").operator, null);
});

const release = (env, client = env.a) => env.call("POST", "/api/v2/control/release", { token: client.token });

test("release confirms reception with a new reading before it removes control", async t => {
  const env = await setup(t);
  const b = env.addClient();
  env.rig.log.length = 0;
  assert.equal((await release(env)).status, 200);
  assert.ok(!env.rig.log.includes("T 0"), "without control, it does not touch the radio");
  await env.freq();
  assert.equal((await release(env, b)).status, 200);
  assert.equal(env.agent.snapshot(env.a.id).operator, "me", "it never removes another client's control");
  const hold = env.rig.hold(/^T 0$/);
  const reply = release(env);
  await hold.seen;
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
  env.rig.log.length = 0;
  hold.release();
  assert.equal((await reply).status, 200);
  assert.ok(env.rig.log.includes("t"), "read after the stop");
  assert.equal(env.agent.snapshot("").operator, null);
  assert.equal((await env.freq(b)).status, 200);
});

test("release keeps control if it cannot confirm reception", async t => {
  const env = await setup(t, { meterReadMs: 20, rigTimeoutMs: 10_000 });
  const b = env.addClient();
  for (const reply of ["1", "3", "RPRT -1", "?", "", "-1", "USB", "0 1", "00", "14074000"]) {
    env.rig.pttReply = null;
    await waitFor(() => !env.agent.snapshot("").ptt);
    await env.freq();
    env.rig.pttReply = reply;
    const { status, json } = await release(env);
    assert.deepEqual([status, json.error], [503, "No se ha confirmado la recepción. Se mantiene el control."], JSON.stringify(reply));
    assert.equal(env.agent.snapshot(env.a.id).operator, "me", JSON.stringify(reply));
  }
  assert.equal((await env.freq(b)).status, 409);
  env.rig.pttReply = null;
  await waitFor(() => !env.agent.snapshot("").ptt);
  // The radio does not reply at all.
  const hold = env.rig.hold(/^T 0$/);
  const reply = release(env);
  await hold.seen;
  const silent = env.rig.hold(/^t$/);
  hold.release();
  await silent.seen;
  assert.equal((await reply).status, 503);
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
  silent.release();
  await waitFor(() => env.agent.client.oldestPendingMs() < 50);
  assert.equal((await release(env)).status, 200);
});

test("release keeps control if the radio disconnects", async t => {
  const env = await setup(t, { reconnectMs: 60_000 });
  await env.freq();
  env.rig.dropAll();
  await waitFor(() => !env.agent.client.connected);
  assert.equal((await release(env)).status, 503);
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
});

test("release reads the TX state with raw CAT on radios that use it", async t => {
  const env = await setup(t, { radioId: "yaesu-ftx-1", radioCat: ftx1().cat, rawIdleMs: 30 });
  for (const [raw, status] of [["TX1;", 503], ["TX2;", 503], ["?;", 503], ["XX0;", 503], ["TX0;", 200]]) {
    await env.freq();
    env.rig.raw.TX = raw;
    assert.equal((await release(env)).status, status, raw);
  }
});

test("two releases at once are safe, and never remove control that was taken again", async t => {
  let clock = 1_000_000;
  const env = await setup(t, { now: () => clock });
  await env.freq();
  assert.deepEqual((await Promise.all([release(env), release(env)])).map(reply => reply.status), [200, 200]);
  assert.equal(env.agent.snapshot("").operator, null);
  await env.freq();
  const hold = env.rig.hold(/^T 0$/);
  const replies = [release(env), release(env)];
  await hold.seen;
  // The control expires, and the same client takes it again before the radio replies to the stop.
  clock += 30_001;
  assert.equal(env.agent.snapshot("").operator, null);
  const again = env.freq();
  await waitFor(() => env.agent.snapshot(env.a.id).operator === "me");
  hold.release();
  assert.equal((await again).status, 200);
  assert.deepEqual((await Promise.all(replies)).map(reply => reply.status), [503, 503]);
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
});

test("release never removes another client's control, even if it changes hands meanwhile", async t => {
  let clock = 1_000_000;
  const env = await setup(t, { now: () => clock });
  const b = env.addClient();
  await env.freq();
  const hold = env.rig.hold(/^T 0$/);
  const reply = release(env);
  await hold.seen;
  clock += 30_001;
  const taken = env.freq(b);
  await waitFor(() => env.agent.snapshot(b.id).operator === "me");
  hold.release();
  await taken;
  assert.equal((await reply).status, 200, "the first client has no control any more");
  assert.equal(env.agent.snapshot(b.id).operator, "me");
});

test("release keeps control if something was keyed meanwhile, whatever the reading says", async t => {
  const env = await setup(t, OPEN);
  await env.freq();
  const hold = env.rig.hold(/^T 0$/);
  const reply = release(env);
  await hold.seen;
  env.rig.pttReply = "0";
  const keyed = env.cmd({ cmd: "ptt", value: true });
  await waitFor(() => env.agent.client.queue.some(entry => entry.line === "T 1"));
  hold.release();
  assert.equal((await reply).status, 503);
  assert.equal((await keyed).status, 200);
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
});

test("release takes no body, and a revocation during it wins", async t => {
  const env = await setup(t);
  await env.freq();
  for (const raw of ["{}", " ", "x".repeat(5000)]) {
    assert.equal((await env.call("POST", "/api/v2/control/release", { raw })).status, 400);
  }
  assert.equal(env.agent.snapshot(env.a.id).operator, "me");
  const hold = env.rig.hold(/^T 0$/);
  const reply = release(env);
  await hold.seen;
  env.agent.store.revokeClient(env.a.id);
  assert.equal(env.agent.snapshot("").operator, null);
  hold.release();
  assert.equal((await reply).status, 401);
  assert.equal((await env.freq(env.addClient())).status, 200);
});

// ---- Audio (F11) ----

test("audio needs exactly the v2 protocol and the session, before the upgrade", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const { token } = env.a;
  const auth = `auth.${token}`;
  const noListen = env.addClient(null);
  for (const value of [
    undefined, "", "radicodex-v2", auth, `radicodex-v2, ${auth}, ${auth}`, `radicodex-v2, radicodex-v2, ${auth}`, `${auth}, ${auth}`,
    "radicodex-v2, radicodex-v2", `radicodex-v2, ${auth}, other`, `radicodex-v1, ${auth}`, `RadiCodex-V2, ${auth}`, `radicodex-v2 ${auth}`,
    `radicodex-v2, ${token}`, `radicodex-v2, Auth.${token}`, "radicodex-v2, auth.", `radicodex-v2, auth.${LEGACY_TOKEN}`, `radicodex-v2, ${auth}x`,
    `radicodex-v2, ${auth},`, `radicodex-v2\r\nSec-WebSocket-Protocol: ${auth}`
  ]) {
    const headers = { Authorization: `Bearer ${token}`, ...(value === undefined ? {} : { "Sec-WebSocket-Protocol": value }) };
    const ws = await env.openSocket(headers, `/api/audio?token=${token}&cid=${env.a.id}`);
    assert.equal(ws.status, 401, String(value));
    assert.doesNotMatch(ws.head, /sec-websocket|auth\./i);
    assert.ok(!ws.head.includes(token));
  }
  assert.equal((await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(noListen) })).status, 403);
  assert.equal((await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(env.a) }, "/api/other")).status, 403);
  for (const value of [env.protocols(env.a), `${auth} ,radicodex-v2`]) {
    const ws = await env.openSocket({ "Sec-WebSocket-Protocol": value });
    assert.equal(ws.status, 101);
    assert.deepEqual(ws.head.match(/sec-websocket-protocol:.*/gi), ["Sec-WebSocket-Protocol: radicodex-v2"]);
    assert.ok(!ws.head.includes(token));
  }
  assert.ok(!env.logs.join("\n").includes(token));
});

test("the first audio message checks access again, even if a change was not notified", async t => {
  const audio = fakeAudio();
  const env = await setup(t, { audioService: audio });
  const ws = await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(env.a) });
  env.agent.store.permissionOf = () => null;
  ws.sendJson({ type: "auth", window: WINDOW });
  assert.equal(await ws.waitClose(), 4401);
  assert.deepEqual([ws.messages, audio.subscribers.size], [[], 0]);
});

test("the first audio message only has the window", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  for (const message of [
    { type: "auth" }, { type: "auth", window: WINDOW, token: env.a.token }, { type: "auth", window: WINDOW, cid: env.a.id },
    { type: "auth", window: WINDOW.toUpperCase() }, { type: "auth", window: WINDOW.slice(1) }, { type: "auth", window: `${WINDOW}0` },
    { type: "auth", window: `${WINDOW}\n` }, { type: "auth", window: [WINDOW] }, { type: "auth", window: 1 }, { type: "other", window: WINDOW },
    { type: "auth", token: env.a.token }, { type: "auth", listen: true }, [], null, "x"
  ]) {
    const ws = await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(env.a) });
    ws.sendJson(message);
    assert.equal(await ws.waitClose(), 4401, JSON.stringify(message));
    assert.deepEqual(ws.messages, []);
  }
  const binary = await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(env.a) });
  binary.send(Buffer.from([2, 0, 0, 0, 0, 1]));
  assert.equal(await binary.waitClose(), 4401);
});

test("v2 audio is receive only, even while transmitting", async t => {
  const audio = fakeAudio();
  const env = await setup(t, { ...OPEN, audioService: audio, heartbeatTimeoutMs: 60_000 });
  const ws = await env.openAudio();
  assert.equal(ws.hello.tx.allowed, false);
  assert.equal(ws.hello.rx.codec, "opus");
  audio.packet();
  assert.deepEqual((await ws.next(message => message.binary)).binary.subarray(5), Buffer.from([7, 7, 7]));
  await env.cmd({ cmd: "ptt", value: true });
  for (const type of [2, 3]) {
    ws.send(Buffer.from([type, 0, 0, 0, 1, 9, 9, 9, 9, 9]));
    if (type === 2) assert.equal(JSON.parse((await ws.next(message => message.text?.includes("tx_refused"))).text).reason, TX_REFUSED);
  }
  // The reply to this message shows that the frames before it have been handled.
  ws.sendFrame(9, "done");
  await waitFor(() => ws.pongs.length > 0);
  assert.deepEqual(audio.written, []);
});

test("the v2 audio service never gets an output device", async t => {
  const remoteAudio = require("../remote-audio.cjs");
  const real = remoteAudio.createAudio;
  const outputs = [];
  remoteAudio.createAudio = options => { outputs.push(options.output); return fakeAudio(); };
  t.after(() => { remoteAudio.createAudio = real; });
  await setup(t, { ...OPEN, audio: { input: "Mic", output: "Speakers" } });
  const legacy = createRemoteAgent({ configDir: temp(t), audio: { input: "Mic", output: "Speakers" } });
  t.after(() => legacy.close());
  assert.deepEqual(outputs, ["", "Speakers"]);
});

// ---- One window per press (Task 5) ----

const W1 = WINDOW;
const W2 = "fedcba9876543210fedcba9876543210";
const ptt = (env, client, value, window, press) => env.call("POST", "/api/cmd", { token: client.token, body: { cmd: "ptt", value, window, press } });
const heartbeat = (env, client, window, press) => env.call("POST", "/api/heartbeat", { token: client.token, body: { window, press } });
// Type 3: press and sequence (both uint32 big-endian), then the audio.
const txFrame = (press, seq = 1) => {
  const frame = Buffer.alloc(12, 9);
  frame[0] = 3;
  frame.writeUInt32BE(press, 1);
  frame.writeUInt32BE(seq, 5);
  return frame;
};
// Keeps calling `send` every 200 ms until the returned function is called.
const every200 = send => {
  const timer = setInterval(() => { Promise.resolve().then(send).catch(() => {}); }, 200);
  return () => clearInterval(timer);
};

test("the heartbeat of the window that pressed keeps PTT on for more than a second", async t => {
  const env = await setup(t, OPEN);
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  const stop = every200(() => heartbeat(env, env.a, W1, 1));
  try { await sleep(1800); assert.equal(env.rig.ptt, 1); } finally { stop(); }
  await waitFor(() => env.rig.ptt === 0, 1600);
});

test("another window's heartbeat and audio do not keep PTT on", async t => {
  const env = await setup(t, { ...OPEN, audioService: fakeAudio() });
  const ws = await env.openAudio(env.a, { window: W2 });
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  const stop = every200(() => { ws.send(txFrame(1)); return heartbeat(env, env.a, W2, 1); });
  try { await waitFor(() => env.rig.ptt === 0, 1600); } finally { stop(); }
});

test("old audio and heartbeats cannot hold a new press of the same window", async t => {
  const audio = fakeAudio();
  const env = await setup(t, { ...OPEN, audioService: audio });
  const ws = await env.openAudio(env.a, { window: W1 });
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  assert.equal((await ptt(env, env.a, false, W1, 1)).status, 200);
  assert.equal((await ptt(env, env.a, true, W1, 2)).status, 200);
  const stop = every200(() => { ws.send(txFrame(1)); return heartbeat(env, env.a, W1, 1); });
  try { await waitFor(() => env.rig.ptt === 0, 1600); } finally { stop(); }
  // A frame of the old type is refused too, and no TX audio is ever played in phase 1.
  ws.send(Buffer.from([2, 0, 0, 0, 1, 9, 9, 9]));
  assert.equal(JSON.parse((await ws.next(message => message.text?.includes("tx_refused"), 3000)).text).reason, TX_REFUSED);
  assert.deepEqual(audio.written, []);
});

test("any window of the client can release PTT, and that closes the window's press number", async t => {
  const env = await setup(t, OPEN);
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  assert.equal((await ptt(env, env.a, false, W2, 1)).status, 200);
  assert.equal(env.rig.ptt, 0);
  env.rig.log.length = 0;
  for (const [window, press] of [[W2, 1], [W1, 1]]) assert.equal((await ptt(env, env.a, true, window, press)).status, 409);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("another window cannot take over a press, and a late key-down after its release is refused", async t => {
  const env = await setup(t, OPEN);
  assert.equal((await ptt(env, env.a, true, W1, 3)).status, 200);
  env.rig.log.length = 0;
  for (const press of [3, 4]) assert.deepEqual((await ptt(env, env.a, true, W2, press)).json, { error: "Esta ventana no puede usar esa pulsación." });
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.ptt, 1);
  assert.equal((await ptt(env, env.a, false, W1, 3)).status, 200);
  // Released before it was sent: that press, and every older one, can no longer key the radio.
  assert.equal((await ptt(env, env.a, false, W1, 7)).status, 200);
  env.rig.log.length = 0;
  for (const press of [7, 6, 5]) assert.equal((await ptt(env, env.a, true, W1, press)).status, 409);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal((await ptt(env, env.a, true, W1, 8)).status, 200);
  assert.equal(env.rig.ptt, 1);
});

test("tune and CW reserve a press with the same rule", async t => {
  const env = await setup(t, { ...OPEN, cwEnabled: true, radio: ftx1() });
  const send = (body, window, press) => env.call("POST", "/api/cmd", { token: env.a.token, body: { ...body, window, press } });
  const cw = { cmd: "cw", text: "CQ CQ CQ CQ CQ", wpm: 5 };
  assert.equal((await send(cw, W1, 1)).status, 200);
  assert.equal(env.agent.snapshot("").cw.active, true);
  for (const [body, window, press] of [[cw, W2, 2], [{ cmd: "ptt", value: true }, W2, 2], [{ cmd: "tune" }, W2, 2]]) {
    assert.equal((await send(body, window, press)).status, 409, `${body.cmd} from another window`);
  }
  assert.equal((await env.cmd({ cmd: "cwstop" })).status, 200);
  await waitFor(() => !env.agent.snapshot("").cw.active);
  assert.equal((await send(cw, W1, 1)).status, 409, "a CW press is used once");
  assert.equal((await send({ cmd: "tune" }, W1, 1)).status, 409, "a tune cannot reuse it either");
  assert.equal((await send({ cmd: "tune" }, W1, 2)).status, 200);
  await waitFor(() => env.agent.snapshot("").tune !== null);
  // Another window's heartbeat does not keep the tune going.
  const stop = every200(() => heartbeat(env, env.a, W2, 2));
  try { await waitFor(() => env.agent.snapshot("").tune === null && env.rig.log.includes("T 0"), 1600); } finally { stop(); }
  assert.equal((await send({ cmd: "tune" }, W1, 2)).status, 409);
});

test("another client's stop releases PTT, but only the client can close its own press numbers", async t => {
  const env = await setup(t, OPEN);
  const b = env.addClient(null);
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  assert.equal((await ptt(env, b, false, W1, 5)).status, 200);
  assert.equal(env.rig.ptt, 0);
  assert.equal((await ptt(env, env.a, true, W1, 5)).status, 200);
  assert.equal(env.rig.ptt, 1);
  // Another client with control cannot hold this client's press either.
  env.setPermission(b, { transmit: true });
  const stop = every200(() => heartbeat(env, b, W1, 5));
  try { await waitFor(() => env.rig.ptt === 0, 1600); } finally { stop(); }
});

test("a key-up or heartbeat with a missing or invalid window or press is refused; a stop still stops", async t => {
  const env = await setup(t, { ...OPEN, cwEnabled: true, radio: ftx1() });
  const bad = [
    { press: 0 }, { press: 4294967296 }, { press: "1" }, { press: undefined }, { press: 1.5 }, { press: null },
    { window: W1.toUpperCase() }, { window: W1.slice(2) }, { window: undefined }, { window: 1 }
  ];
  env.rig.log.length = 0;
  for (const change of bad) {
    const key = { window: W1, press: 1, ...change };
    for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
      const reply = await env.call("POST", "/api/cmd", { body: { ...body, ...key } });
      assert.deepEqual([reply.status, reply.json], [400, { error: "Ventana o pulsación no válida." }], `${body.cmd} ${JSON.stringify(change)}`);
    }
    const beat = await env.call("POST", "/api/heartbeat", { body: key });
    assert.equal(beat.status, 400, `heartbeat ${JSON.stringify(change)}`);
  }
  for (const raw of [undefined, "{}", "[]", "x", JSON.stringify({ window: W1, press: 1, extra: 1 })]) {
    assert.equal((await env.call("POST", "/api/heartbeat", { raw, headers: { "Content-Type": "application/json" } })).status, 400, String(raw));
  }
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal((await ptt(env, env.a, true, W1, 4294967295)).status, 200);
  assert.equal((await ptt(env, env.a, false, W1, "1")).status, 200);
  assert.equal(env.rig.ptt, 0);
  assert.equal((await ptt(env, env.a, true, W2, 1)).status, 200);
  assert.equal((await env.cmd({ cmd: "ptt", value: false })).status, 200);
  assert.equal(env.rig.ptt, 0);
});

test("closing the audio of the window that holds PTT releases it", async t => {
  const env = await setup(t, { ...OPEN, audioService: fakeAudio(), heartbeatTimeoutMs: 60_000 });
  const ws = await env.openAudio(env.a, { window: W1 });
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  await sleep(300);
  assert.equal(env.rig.ptt, 1);
  ws.close();
  await waitFor(() => env.rig.ptt === 0, 1000);
});

test("the agent creates no heartbeat: events, audio and state reads do not keep PTT on", async t => {
  const env = await setup(t, { ...OPEN, audioService: fakeAudio() });
  const events = await env.openEvents();
  t.after(() => events.request.destroy());
  await env.openAudio(env.a, { window: W1 });
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  const stop = every200(() => env.call("GET", "/api/state"));
  try { await waitFor(() => env.rig.ptt === 0, 1600); } finally { stop(); }
});

test("a client's windows are forgotten when its last session ends", async t => {
  let clock = 0;
  const env = await setup(t, { ...OPEN, authNow: () => clock });
  assert.equal((await ptt(env, env.a, true, W1, 1)).status, 200);
  assert.equal((await ptt(env, env.a, false, W1, 1)).status, 200);
  clock = 300_000;
  const second = env.login(env.a);
  clock = 600_001;
  env.agent.auth.sweep();
  assert.equal((await ptt(env, { token: second }, true, W1, 1)).status, 409, "a session is still open");
  clock = 900_001;
  env.agent.auth.sweep();
  const token = env.login(env.a);
  assert.equal((await ptt(env, { token }, true, W1, 1)).status, 200);
});

// ---- Closing (F13) ----

test("close releases PTT first and then closes everything", async t => {
  const env = await setup(t, { ...OPEN, audioService: fakeAudio() });
  const events = await env.openEvents();
  const ws = await env.openAudio();
  const idle = await env.connect();
  idle.resume();
  const idleClosed = new Promise(resolve => idle.on("close", resolve));
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 200);
  const hold = env.rig.hold(/^T 0$/);
  const closed = env.agent.close();
  await hold.seen;
  assert.equal(env.agent.auth.hasSession(env.a.id), true, "the stop comes first");
  assert.equal((await env.call("GET", "/api/state")).status, 401, "no request is accepted meanwhile");
  hold.release();
  await closed;
  assert.equal(env.rig.ptt, 0);
  await closesBoth(events, ws);
  await closesWithin(idleClosed, "an idle connection");
  assert.throws(() => env.agent.auth.createInvite({ operatorId: env.a.operatorId }), { code: "AUTH_CLOSED" });
  assert.equal(env.agent.server.listening, false);
  const logged = env.logs.length;
  env.agent.store.revokeClient(env.a.id);
  assert.equal(env.logs.length, logged, "the agent no longer listens to the store");
});

// ---- Station supervisor (F9) ----

function makeStation(t, dir, options = {}) {
  const events = [];
  const child = () => Object.assign(new EventEmitter(), { stdout: null, stderr: null, pid: 1, kill() { this.emit("exit", 0, null); } });
  let agentOptions;
  const station = stationLib.createStation({
    configDir: dir, findBinary: name => name, sleep: async () => {},
    spawn: name => { events.push(`spawn ${name}`); return child(); },
    createAgent: found => {
      agentOptions = found;
      events.push("createAgent");
      return {
        token: "", spki: "AA:BB", tls: true, fingerprint: "", relayLinks: () => null, close: async () => { events.push("close"); },
        start: async () => { events.push("start"); }, notify() {},
        snapshot: () => ({ connected: true, ptt: true, freq: 7_100_000, tx: { swr: 1.5, source: "hamlib" }, relay: { configured: false, connected: false } })
      };
    },
    ...options
  });
  t.after(() => station.stop());
  return { station, events, agentOptions: () => agentOptions };
}

const stationConfig = extra => stationLib.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan", ...extra });

test("the station starts v2 without host, TLS or relay settings, and checks it before starting rigctld", async t => {
  const dir = install({ dir: temp(t), radioId: "yaesu-ftx-1" });
  const { station, events, agentOptions } = makeStation(t, dir, { txGate: () => null, interfaces: () => loopback() });
  await station.start(stationConfig());
  assert.deepEqual(events, ["createAgent", "spawn rigctld", "start"]);
  for (const name of ["host", "tls", "relay", "txGate", "interfaces"]) assert.ok(!Object.hasOwn(agentOptions(), name), name);
  assert.equal(typeof agentOptions().onRigctldHung, "function");
  const status = station.status();
  assert.deepEqual([status.running, status.rigctld.running, status.links], [true, true, { console: [], android: [], relay: null }]);
  assert.doesNotMatch(JSON.stringify(status), /token|pair\?/);
  assert.deepEqual([station.swrSample().swr, station.swrSample().ptt], [1.5, true]);
});

test("the station refuses settings that conflict with v2, and half an installation, before starting anything", async t => {
  const relay = { url: "https://relay.example.org", station: "my-shack", secret: LEGACY_TOKEN };
  for (const [config, code, damage] of [
    [stationConfig({ relay }), "RELAY_NOT_ALLOWED"], [stationConfig({ listen: "local" }), "HOST_NOT_ALLOWED"],
    [stationConfig(), "ACCESS_STORE_UNEXPECTED", "missing-mode"], [stationConfig(), "ACCESS_MODE_INVALID", "unknown-mode"],
    [stationConfig(), "CONFIG_DAMAGED", "damaged-config"]
  ]) {
    const dir = install({ dir: temp(t), radioId: "yaesu-ftx-1" });
    if (damage) BROKEN_INSTALLS[damage][1](dir);
    const before = readFolder(dir);
    const { station, events } = makeStation(t, dir);
    await assert.rejects(station.start(config), error => {
      assert.equal(error.code, code);
      if (code !== "CONFIG_DAMAGED") assert.equal(error.status, 409, "so the page shows this message");
      assert.ok(!error.message.includes(LEGACY_TOKEN));
      assert.equal(station.status().error, error.message);
      return true;
    });
    assert.deepEqual([events, readFolder(dir), station.running], [[], before, false]);
  }
});

test("if the real agent refuses to start in v2, the station starts nothing", async t => {
  const dir = install({ dir: temp(t), radioId: "yaesu-ftx-1" });
  // The radio must never be contacted, even if every check here were missing.
  const { station, events } = makeStation(t, dir, { createAgent: undefined, socketFactory: () => assert.fail("must not connect to the radio") });
  await assert.rejects(station.start(stationConfig()), { code: "LAN_INTERFACE_UNKNOWN", status: 409 });
  assert.deepEqual(events, []);
});

test("the station still starts the legacy agent as before", async t => {
  const { station, events, agentOptions } = makeStation(t, temp(t));
  await station.start(stationConfig());
  assert.deepEqual(events, ["spawn rigctld", "createAgent", "start"]);
  assert.deepEqual([agentOptions().host, agentOptions().tls, Object.hasOwn(agentOptions(), "relay")], ["0.0.0.0", true, true]);
});

test("in v2, the headless station never opens its setup page on the network", async t => {
  const dir = install({ dir: temp(t) });
  // Blocks every port, so nothing is opened even if the check is missing.
  const { listen } = net.Server.prototype;
  net.Server.prototype.listen = () => { throw new Error("a port was opened"); };
  try {
    await assert.rejects(stationLib.runHeadless(["--headless", "--config-dir", dir, "--setup-port", "0"]), { code: "SETUP_NOT_ALLOWED" });
  } finally {
    net.Server.prototype.listen = listen;
  }
  assert.ok(!fs.existsSync(path.join(dir, "remote-agent-tls.pem")));
});
