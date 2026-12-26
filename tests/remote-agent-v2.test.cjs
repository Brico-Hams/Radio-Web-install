"use strict";
// v2 mode of the agent. Every radio here is simulated and everything listens on 127.0.0.1.
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const tls = require("node:tls");
const remoteAgent = require("../remote-agent.cjs");
const { createRemoteAgent, loadAccess, V2_ROUTES } = remoteAgent;
const { enrollMessage, statusMessage, compareNumber } = require("../remote-auth.cjs");
const { ensureStable } = require("../remote-tls.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { SmartSdrSession } = require("../smartsdr-core.cjs");
const { isReceiveLine } = require("../rigctld-client.cjs");
const { createAccessories } = require("../station-accessories.cjs");
const stationLib = require("../remote-station.cjs");
const { startV2, install, keyingLines, loopback, tempDir, waitFor, sleep, LAN_NAME, WINDOW } = require("./helpers/remote-v2.cjs");

const TX_REFUSED = "TX no disponible en este modo.";
const LEGACY_TOKEN = "legacy-owner-token-that-must-never-work-0123";
const CONFIG_FILE = "remote-agent.json";
const STORE_FILE = "remote-access.json";
const IDENTITY_FILE = "remote-agent-identity.pem";
const ftx1 = () => findRadio("yaesu-ftx-1");

// Starts a v2 agent and always cleans it up, even if the test fails.
async function setup(t, options) {
  const env = await startV2(options);
  t.after(() => env.cleanup());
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
    const result = childProcess.spawnSync(process.execPath, [path.join(__dirname, "..", "remote-agent.cjs"), "--config-dir", dir, ...safe, ...args],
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
  assert.deepEqual([env.agent.server.maxHeadersCount > 0, env.agent.server.timeout], [true, 0]);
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
    assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 })).status, 200);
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
    "GET /api/spectrum",
    "GET /api/listen/state", "GET /api/guests", "POST /api/guests", "POST /api/guests/revoke", "GET /api/txlog", "GET /api/txlog.csv",
    "POST /api/power", "GET /api/update", "GET /api/qso", "POST /api/qso", "POST /api/qso/import", "GET /api/qso.adif",
    "GET /api/qrz/lookup", "POST /api/lotw/upload", "GET /api/cw/memories", "POST /api/cw/memories", "GET /api/dxcluster",
    "GET /api/ftx", "POST /api/ftx", "GET /api/rotor", "GET /api/devices", "GET /api/settings", "GET /api/settings/value",
    "POST /api/settings", "GET /api/audio", "GET /api/qmx"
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
    config: { callsign: "", radioScope: "none", audio: { rx: true, tx: false }, keying: "window" },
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

// Phase 1 RX-only guarantee: without a test-only txGate, nothing can key the radio, whatever txEnabled or the
// permissions say. Each check below fails if one protection is removed (see docs/superpowers traspaso, F1).
test("phase 1: by default the v2 agent never keys the radio, even with txEnabled and the transmit permission", async t => {
  const env = await setup(t, { txEnabled: true, permission: { transmit: true }, audioService: fakeAudio() });
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune", value: true }, { cmd: "cw", text: "TEST" },
    { cmd: "level", name: "RFPOWER", value: 0.5 }, { cmd: "func", name: "TUNER", on: true }]) {
    const reply = await env.cmd(body);
    assert.notEqual(reply.status, 200, JSON.stringify(body));
  }
  // Receive commands still work.
  assert.equal((await env.freq()).status, 200);
  await sleep(80);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.ptt, 0);
});

test("phase 1: the gate is checked again when a line is written, so even a direct write cannot key", async t => {
  const env = await setup(t, { txEnabled: true, permission: { transmit: true } });
  for (const line of ["T 1", "L RFPOWER 0.5", "U TUNER 1", "W TX1; 0", "W KY0TEST; 0", "G TUNE"]) {
    await assert.rejects(() => env.agent.client.send(line), undefined, line);
  }
  for (const line of ["T 1", "T 2", "L RFPOWER 0.5", "U TUNER 1", "W TX1; 0", "W KY0TEST; 0", "G TUNE", "F 7100000; T 1"]) assert.equal(isReceiveLine(line), false, line);
  await sleep(50);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.ptt, 0);
});

// Task 5: one window, one press. These tests open the test-only gate (txGate: () => null); phase 1 never does.
const W2 = "fedcba9876543210fedcba9876543210";
const pttOn = (env, windowId, press, client = env.a) => env.cmd({ cmd: "ptt", value: true, window: windowId, press }, client);
const pttOffBy = (env, windowId, press, client = env.a) => env.cmd({ cmd: "ptt", value: false, window: windowId, press }, client);
const beat = (env, windowId, press, client = env.a) => env.call("POST", "/api/heartbeat", { token: client.token, body: { window: windowId, press } });
const keyedSetup = t => setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });

test("task 5: the heartbeat of the press that holds PTT keeps it on for more than a second", async t => {
  const env = await keyedSetup(t);
  assert.equal((await pttOn(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  const end = Date.now() + 1800;
  while (Date.now() < end) { await beat(env, WINDOW, 1); await sleep(150); }
  assert.equal(env.rig.ptt, 1);
  assert.equal((await pttOffBy(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
});

test("task 5: another window's heartbeat, or an older press, does not keep PTT on", async t => {
  const env = await keyedSetup(t);
  assert.equal((await pttOn(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  const other = setInterval(() => { beat(env, W2, 1); beat(env, WINDOW, 0); beat(env, WINDOW, 2); }, 150);
  try { await waitFor(() => env.rig.ptt === 0, 2500); } finally { clearInterval(other); }
  // A released press cannot start again, an older one neither; a newer one can.
  assert.equal((await pttOn(env, WINDOW, 1)).status, 409);
  assert.equal((await pttOn(env, WINDOW, 2)).status, 200);
  assert.equal((await pttOffBy(env, WINDOW, 2)).status, 200);
});

test("task 5: any window of the client releases its press, and a late key-down of that press is refused", async t => {
  const env = await keyedSetup(t);
  assert.equal((await pttOn(env, WINDOW, 5)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await pttOffBy(env, W2, 5)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
  // Released before it ever started: W2 press 6 cannot key afterwards.
  assert.equal((await pttOffBy(env, W2, 6)).status, 200);
  assert.equal((await pttOn(env, W2, 6)).status, 409);
});

test("task 5: another client can always stop, but cannot hold or start the owner's press", async t => {
  const env = await keyedSetup(t);
  const b = env.addClient({ transmit: true });
  assert.equal((await pttOn(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await pttOn(env, WINDOW, 2, b)).status, 409);
  const other = setInterval(() => beat(env, WINDOW, 1, b), 150);
  try { await waitFor(() => env.rig.ptt === 0, 2500); } finally { clearInterval(other); }
  assert.equal((await pttOn(env, WINDOW, 3)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await pttOffBy(env, W2, 99, b)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
});

test("task 5: key-downs need a valid window and press; PTT, tune and CW follow the same rule", async t => {
  const env = await setup(t, { txEnabled: true, cwEnabled: true, txGate: () => null, permission: { transmit: true } });
  for (const press of [0, 4294967296, "1", undefined, 1.5]) {
    for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
      const reply = await env.cmd({ ...body, window: WINDOW, ...(press === undefined ? {} : { press }) });
      assert.equal(reply.status, 400, `${JSON.stringify(body)} press=${press}`);
    }
  }
  for (const windowId of [undefined, "abc", WINDOW.toUpperCase()]) {
    assert.equal((await env.cmd({ cmd: "ptt", value: true, press: 1, ...(windowId === undefined ? {} : { window: windowId }) })).status, 400);
  }
  await sleep(80);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("task 5: the server never creates presses, and legacy mode keeps rejecting window and press", async t => {
  const env = await keyedSetup(t);
  assert.equal(env.agent.snapshot("").ptt, false);
  const reply = await env.cmd({ cmd: "freq", value: 7_100_000, window: WINDOW, press: 1 });
  assert.equal(reply.status, 400, "only key-downs carry a press");
  assert.equal(remoteAgent.validateCommand({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, {}).error, "Cuerpo no valido.");
});

test("v2 agent with radioId \"ftx-1\" serves live menu reads", async t => {
  const ftx = ftx1();
  const env = await setup(t, { radioId: "ftx-1", radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  const list = env.agent.settings.list();
  const item = list.find(entry => entry.id.startsWith("ex-") && entry.writable);
  assert.ok(item, "the FTX-1 menu items are live, not the read-only model");
  const key = item.read.replace(";", "");
  env.rig.raw[key] = `${key}${"0".repeat(item.digits)};`;
  const read = await env.agent.settings.read(item.id);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(list.find(entry => entry.id === "hl:L:AF").class, "rx");
  const af = await env.agent.settings.read("hl:L:AF");
  assert.deepEqual([af.status, af.body.value], [200, "0.5"]);
  assert.equal((await env.agent.settings.read("hl:L:RFPOWER")).status, 200);
  assert.equal(env.agent.settings.list().find(entry => entry.id === "hl:L:RFPOWER").writable, false);
});

test("settings write goes through the narrow path: no TX gate, refused while transmitting, RF power refused", async t => {
  const ftx = ftx1();
  const env = await setup(t, { radioId: "ftx-1", radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  const operator = { role: require("../radio-settings.cjs").OPERATOR_ROLE };
  const written = await env.agent.settings.write("hl:L:AF", 0.3, operator);
  assert.equal(written.status, 200, JSON.stringify(written.body));
  assert.equal(env.rig.levels.AF, 0.3);
  assert.deepEqual(keyingLines(env.rig), []);
  await sleep(1100);
  assert.equal((await env.agent.settings.write("hl:L:RFPOWER", 0.2, operator)).status, 403);
  assert.equal(env.rig.levels.RFPOWER, 0.4);
  env.rig.ptt = 1;
  await waitFor(() => env.agent.snapshot("").ptt === true);
  const before = env.rig.log.length;
  assert.equal((await env.agent.settings.write("hl:L:AF", 0.6, operator)).status, 409);
  assert.equal(env.rig.log.slice(before).some(line => /^L AF/.test(line)), false);
});
