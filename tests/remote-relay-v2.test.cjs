"use strict";
// Task 7: the relay as a v2 entry. Everything runs on 127.0.0.1 with ephemeral ports and simulated radios.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const admin = require("../remote-admin.cjs");
const { createRelay, addStation } = require("../remote-relay.cjs");
const { createRemoteClient } = require("../remote-client.cjs");
const { createKeyStore } = require("../remote-client-keys.cjs");
const { spkiPin } = require("../remote-tls.cjs");
const { startCentral, waitFor, sleep, WINDOW } = require("./helpers/remote-2a.cjs");

const LIMIT = { timeout: 90_000 };
const PIN = "correct horse battery";
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];
const ONE_RADIO = Object.freeze({ stations: [{ id: "s1", radios: ["s1r1"] }] });
const CAN_TX = { transmit: true, bands: BANDS, maxPowerW: 100 };

const enableTx = env => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
};

// Forwards bytes to `port` and keeps a copy of everything that crosses it.
async function recordingProxy(port) {
  const seen = [];
  const sockets = new Set();
  const server = net.createServer(client => {
    const upstream = net.connect(port, "127.0.0.1");
    sockets.add(client).add(upstream);
    client.on("data", chunk => { seen.push(chunk); upstream.write(chunk); });
    upstream.on("data", chunk => { seen.push(chunk); client.write(chunk); });
    for (const socket of [client, upstream]) { socket.on("error", () => {}); socket.on("close", () => { client.destroy(); upstream.destroy(); }); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { port: server.address().port, bytes: () => Buffer.concat(seen), close: () => { for (const socket of sockets) socket.destroy(); server.close(); } };
}

// A relay registered for the central's agent id and linked to it. `tap` puts a recording proxy in front of the relay.
async function withRelay(env, { tap = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-"));
  const dataFile = path.join(dir, "relay.json");
  const relay = createRelay({ dataFile, port: 0, listen: "127.0.0.1", maxConnectionsPerIp: 1000, maxSessions: 1000 });
  const { port: relayPort } = await relay.start();
  const agentId = env.central.store.data().agentId;
  const secret = addStation(dataFile, agentId);
  const proxy = tap ? await recordingProxy(relayPort) : null;
  const port = proxy ? proxy.port : relayPort;
  env.central.store.setRelay({ address: `127.0.0.1:${port}`, secret });
  env.central.admin.applyRelay();
  await waitFor(() => relay.connected(agentId), 10_000);
  // What a client does: ask the relay for the station, then speak pinned TLS with the station inside the tunnel.
  const connect = () => new Promise((resolve, reject) => {
    const raw = net.connect(port, "127.0.0.1");
    let head = Buffer.alloc(0);
    raw.on("error", reject);
    raw.on("data", function onData(chunk) {
      head = Buffer.concat([head, chunk]);
      if (head.indexOf("\r\n\r\n") < 0) return;
      raw.off("data", onData);
      if (!head.toString("latin1").startsWith("HTTP/1.1 101")) { raw.destroy(); reject(new Error(head.toString("latin1").split("\r\n")[0])); return; }
      const socket = tls.connect({ socket: raw, rejectUnauthorized: false }, () => {
        if (spkiPin(socket.getPeerX509Certificate().toString()) !== env.spki) { socket.destroy(); reject(new Error("wrong pin")); return; }
        resolve(socket);
      });
      socket.on("error", reject);
    });
    raw.write(`GET /connect/${agentId} HTTP/1.1\r\nHost: relay.test\r\nConnection: Upgrade\r\nUpgrade: radicodex-tunnel/1\r\n\r\n`);
  });
  env.connect = connect;
  return { relay, proxy, secret, port, agentId, connect, close: async () => { proxy?.close(); await relay.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

const withRelayEnv = (options, body, relayOptions) => async () => {
  const env = await startCentral({ ...ONE_RADIO, ...options });
  const link = await withRelay(env, relayOptions);
  try { await body(env, link); } finally { await link.close(); await env.cleanup(); }
};
const txEvents = env => env.central.store.data().audit.filter(entry => entry.event === "tx-start");

test("enrol and log in through a test relay", LIMIT, async () => {
  const env = await startCentral(ONE_RADIO);
  const link = await withRelay(env);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-client-"));
  try {
    const client = createRemoteClient({ dir, keys: createKeyStore({ dir: path.join(dir, "keys") }), allowLoopback: true, connect: link.connect });
    const operatorId = env.central.store.addOperator({ callsign: "EA5REL" }).id;
    const invite = env.central.auth.createInvite({ operatorId });
    const text = admin.pairLink({ address: { address: "127.0.0.1", port: env.port }, spki: env.spki, agentId: link.agentId, invite });
    const { agentId, number } = await client.enroll(text, { label: "Portatil" });
    env.central.auth.confirmEnroll(invite.id, number);
    assert.deepEqual(await client.enrollState(agentId), { state: "active" });
    assert.ok(await client.session(agentId));
  } finally { await link.close(); await env.cleanup(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the relay cannot read the traffic: only TLS crosses it", LIMIT, withRelayEnv({ permission: CAN_TX }, async (env, link) => {
  const marker = "MARKER-7f3a9c-must-stay-private";
  const reply = await env.call("POST", `/api/cmd?radio=s1r1&q=${marker}`, { token: env.a.token, headers: { "X-Marker": marker }, body: { cmd: "noop", note: marker } });
  assert.ok(reply.status >= 200 && reply.status < 500, `reply ${reply.status}`);
  const seen = link.proxy.bytes();
  assert.ok(seen.length > 500);
  assert.ok(!seen.includes(marker), "no plaintext marker on the relay");
  assert.ok(!seen.includes(env.a.token), "the session token is not visible to the relay");
  // The tunnel really carried a TLS handshake (ClientHello record) and the pinned key matched.
  assert.ok(seen.includes(Buffer.from([0x16, 0x03, 0x01])), "a TLS handshake record crossed the relay");
}, { tap: true }));

test("a request through the relay is logged with entry relay", LIMIT, withRelayEnv({ permission: { ...CAN_TX, transmitRemote: true } }, async (env, link) => {
  enableTx(env);
  const viaRelay = await env.ptt(env.a, "s1r1");
  assert.equal(viaRelay.status, 200, JSON.stringify(viaRelay.json));
  await waitFor(() => txEvents(env).length === 1);
  assert.equal(txEvents(env)[0].entry, "relay");
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 0);
  assert.equal(env.central.admin.relayConnected(), true);
}));

test("a relay client without transmitRemote cannot key, with it can", LIMIT, withRelayEnv({ permission: { ...CAN_TX, transmitRemote: false } }, async (env, link) => {
  enableTx(env);
  const refused = await env.ptt(env.a, "s1r1");
  assert.equal(refused.status, 403, JSON.stringify(refused.json));
  assert.equal(env.radio("s1r1").ptt, 0);
  assert.deepEqual(txEvents(env), []);
  env.central.store.setPermission(env.a.operatorId, env.stationIds.s1, { radios: ["s1r1"], listen: true, control: true, ...CAN_TX, transmitRemote: true });
  const allowed = await env.ptt(env.a, "s1r1");
  assert.equal(allowed.status, 200, JSON.stringify(allowed.json));
}));

test("dropping the relay releases the PTT", LIMIT, withRelayEnv({ permission: { ...CAN_TX, transmitRemote: true } }, async (env, link) => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const keyed = await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.a, { radio: "s1r1" });
  assert.equal(keyed.status, 200, JSON.stringify(keyed.json));
  await waitFor(() => env.radio("s1r1").ptt === 1);
  // Past the 1 s heartbeat limit, only the client's own heartbeats keep it keyed.
  for (let i = 0; i < 4; i += 1) {
    const beat = await env.call("POST", "/api/heartbeat?radio=s1r1", { token: env.a.token, body: { window: WINDOW, press: 1 } });
    assert.equal(beat.status, 200, JSON.stringify(beat.json));
    await sleep(400);
  }
  assert.equal(env.radio("s1r1").ptt, 1);
  await link.close();
  await waitFor(() => env.radio("s1r1").ptt === 0, 5000);
}));

const freePort = () => new Promise(resolve => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });

test("removing transmitRemote while keyed through the relay stops the transmission", LIMIT, withRelayEnv({ permission: { ...CAN_TX, transmitRemote: true } }, async (env, link) => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.a, { radio: "s1r1" })).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
  const beat = setInterval(() => { env.call("POST", "/api/heartbeat?radio=s1r1", { token: env.a.token, body: { window: WINDOW, press: 1 } }).catch(() => {}); }, 300);
  try {
    await sleep(1500);
    assert.equal(env.radio("s1r1").ptt, 1, "still keyed while the permit holds");
    env.central.store.setPermission(env.a.operatorId, env.stationIds.s1, { radios: ["s1r1"], listen: true, control: true, ...CAN_TX, transmitRemote: false });
    await waitFor(() => env.radio("s1r1").ptt === 0, 4000);
  } finally { clearInterval(beat); }
}));

test("flooding the public routes through the relay from one source does not lock out a registered relayed client", LIMIT, withRelayEnv({}, async (env, link) => {
  const challenge = clientId => env.call("POST", "/api/v2/session/challenge", { body: { clientId } });
  let limited = 0;
  for (let i = 0; i < 45; i += 1) { try { if ((await challenge(`unknown-${i}`)).status === 429) limited += 1; } catch (error) { if (/429/.test(error.message)) limited += 1; else throw error; } }
  assert.ok(limited > 0, "the anonymous relay bucket does limit the flood");
  const reply = await challenge(env.a.id);
  assert.equal(reply.status, 200, reply.text);
  assert.equal(typeof reply.json.challenge, "string");
}));

test("the relay link caps data requests that were not upgraded", LIMIT, async () => {
  const { createRelayLink } = require("../remote-relay-link.cjs");
  const dataRequests = [];
  let control = null;
  const server = http.createServer();
  server.on("upgrade", (request, socket) => {
    if (request.url.endsWith("/data/") || request.url.includes("/data/")) { dataRequests.push(request.url); return; }
    socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: radicodex-tunnel/1\r\n\r\n");
    control = socket;
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const link = createRelayLink({ address: `127.0.0.1:${server.address().port}`, secret: "s".repeat(32), stationId: "st1", onChannel: socket => socket.destroy() });
  link.start();
  try {
    await waitFor(() => control !== null, 5000);
    control.write(Array.from({ length: 200 }, (_, i) => `OPEN sess${i}\n`).join(""));
    await waitFor(() => dataRequests.length >= 64, 5000);
    await sleep(500);
    assert.equal(dataRequests.length, 64);
  } finally { link.close(); control?.destroy(); server.closeAllConnections?.(); server.close(); }
});

test("the LAN host is unreachable, so the client enrols and logs in through the relay", LIMIT, async () => {
  const env = await startCentral(ONE_RADIO);
  const link = await withRelay(env);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-client-"));
  try {
    const client = createRemoteClient({ dir, keys: createKeyStore({ dir: path.join(dir, "keys") }), allowLoopback: true });
    const operatorId = env.central.store.addOperator({ callsign: "EA5REL" }).id;
    const invite = env.central.auth.createInvite({ operatorId });
    const text = admin.pairLink({ address: { address: "127.0.0.1", port: await freePort() }, spki: env.spki, agentId: link.agentId, invite, relay: `127.0.0.1:${link.port}` });
    const { agentId, number } = await client.enroll(text, { label: "Portatil" });
    assert.equal(client.list()[0].relay, `127.0.0.1:${link.port}`);
    env.central.auth.confirmEnroll(invite.id, number);
    assert.deepEqual(await client.enrollState(agentId), { state: "active" });
    assert.ok(await client.session(agentId));
    assert.equal(client.list()[0].host, "127.0.0.1", "the relay never replaces the LAN host");
    assert.equal(client.list()[0].port === link.port, false);
  } finally { await link.close(); await env.cleanup(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a client enrolled at home learns the relay set up later, and outside it stops waiting for the LAN", LIMIT, async () => {
  const env = await startCentral(ONE_RADIO);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-late-"));
  let link = null;
  try {
    let outside = false, lanTries = 0, time = Date.now();
    const options = { dir, keys: createKeyStore({ dir: path.join(dir, "keys") }), allowLoopback: true, now: () => time };
    const { connectPinned } = require("../remote-client.cjs");
    const client = createRemoteClient({ ...options, connect: async args => {
      lanTries += 1;
      if (outside) { await sleep(300); throw Object.assign(new Error("no route"), { code: "CONNECT_FAILED" }); }
      return connectPinned({ ...args, port: env.port });
    } });
    const operatorId = env.central.store.addOperator({ callsign: "EA5REL" }).id;
    const invite = env.central.auth.createInvite({ operatorId });
    const text = admin.pairLink({ address: { address: "127.0.0.1", port: await freePort() }, spki: env.spki, agentId: env.central.store.data().agentId, invite });
    const { agentId, number } = await client.enroll(text, { label: "Portatil" });
    env.central.auth.confirmEnroll(invite.id, number);
    assert.deepEqual(await client.enrollState(agentId), { state: "active" });
    await client.session(agentId);
    assert.equal(client.list()[0].relay, undefined);
    link = await withRelay(env);
    time += 599_000; // the session is renewed at home, after the owner has set the relay up
    await client.session(agentId);
    assert.equal(client.list()[0].relay, `127.0.0.1:${link.port}`);
    outside = true;
    await client.open(agentId);
    lanTries = 0;
    const began = performance.now();
    for (let i = 0; i < 5; i += 1) await client.open(agentId);
    assert.equal(lanTries, 0);
    assert.ok(performance.now() - began < 1400, "no request waits for the LAN any more");
    time += 31_000;
    outside = false; // back home: found beside the request
    await client.open(agentId);
    await waitFor(async () => { const before = lanTries; await client.open(agentId); return lanTries > before; }, 5_000);
  } finally { await link?.close(); await env.cleanup(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("relay impersonation is refused: another spki fails before any number is shown", LIMIT, async () => {
  const env = await startCentral(ONE_RADIO);
  const other = await startCentral(ONE_RADIO);
  const link = await withRelay(env);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-client-"));
  try {
    assert.notEqual(env.spki, other.spki);
    const keys = createKeyStore({ dir: path.join(dir, "keys") });
    const client = createRemoteClient({ dir, keys, allowLoopback: true });
    const invite = env.central.auth.createInvite({ operatorId: env.central.store.addOperator({ callsign: "EA5REL" }).id });
    // The link pins the key of `other`, but the relay forwards to `env`.
    const text = admin.pairLink({ address: { address: "127.0.0.1", port: await freePort() }, spki: other.spki, agentId: link.agentId, invite, relay: `127.0.0.1:${link.port}` });
    await assert.rejects(client.enroll(text), error => error.code === "PIN_MISMATCH" && !/\d{6}/.test(error.message));
    assert.deepEqual(client.list(), []);
    assert.equal(keys.has(link.agentId), false);
    assert.deepEqual(env.central.auth.pending(), [], "no request reached the station");
  } finally { await link.close(); await other.cleanup(); await env.cleanup(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a relay that is not a tunnel, or sends bytes before the handshake, is refused", LIMIT, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-relay2-client-"));
  const servers = [];
  try {
    const { connectViaRelay } = require("../remote-client.cjs");
    for (const reply of ["HTTP/1.1 404 Not Found\r\n\r\n", "HTTP/1.1 101 Switching Protocols\r\nUpgrade: radicodex-tunnel/1\r\n\r\nEARLY"]) {
      const server = net.createServer(socket => { socket.on("error", () => {}); socket.once("data", () => socket.write(reply)); });
      servers.push(server);
      await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
      await assert.rejects(connectViaRelay({ relay: `127.0.0.1:${server.address().port}`, agentId: "agt_0123456789abcdef", spki: "00", allowLoopback: true, timeoutMs: 2000 }), { code: "CONNECT_FAILED" });
    }
  } finally { for (const server of servers) server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the invitation link carries the configured relay and the relay address stays out of the logs", LIMIT, async () => {
  const env = await startCentral(ONE_RADIO);
  const page = await startPage(env);
  try {
    const secret = "S".repeat(43);
    const operatorId = env.central.store.addOperator({ callsign: "EA5REL" }).id;
    const plain = await page.page("POST", "/api/admin/invites", { operatorId });
    assert.equal(plain.status, 200, JSON.stringify(plain.json));
    assert.ok(!plain.json.link.includes("relay="));
    assert.equal((await page.page("POST", "/api/admin/relay", { address: "Relay.Example.org:8443", secret })).status, 200);
    const reply = await page.page("POST", "/api/admin/invites", { operatorId });
    assert.equal(reply.status, 200, JSON.stringify(reply.json));
    assert.ok(reply.json.link.endsWith("&relay=relay.example.org:8443"));
    assert.equal(require("../remote-client.cjs").parseLink(reply.json.link, { allowLoopback: true }).relay, "relay.example.org:8443");
    assert.ok(!env.logs.join("\n").includes(reply.json.link.split("code=")[1].split("&")[0]), "the invitation code is never logged");
  } finally { await page.close(); await env.cleanup(); }
});

async function startPage(env) {
  await admin.setPin(env.dir, PIN);
  const access = () => ({ auth: env.central.auth, store: env.central.store, spki: env.central.spki, agentId: env.central.store.data().agentId, address: { address: "127.0.0.1", port: env.port }, central: env.central });
  const controller = { status: () => ({ running: true }), stop: async () => {}, access };
  let port = 0;
  await new Promise(resolve => { const probe = http.createServer().listen(0, "127.0.0.1", () => { port = probe.address().port; probe.close(resolve); }); });
  const server = admin.createAdminServer({ configDir: env.dir, controller, port });
  await server.start();
  const call = (method, route, { body, cookie, csrf } = {}) => new Promise((resolve, reject) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const headers = { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { "X-CSRF-Token": csrf } : {}) };
    if (text) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = Buffer.byteLength(text); }
    const request = http.request({ host: "127.0.0.1", port, method, path: route, headers }, response => {
      let data = "";
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => { let json = null; try { json = JSON.parse(data); } catch { /* not JSON */ } resolve({ status: response.statusCode, headers: response.headers, json, text: data }); });
    });
    request.on("error", reject);
    request.end(text);
  });
  const login = await call("POST", "/api/admin/login", { body: { pin: PIN } });
  const session = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  return { call, page: (method, route, body) => call(method, route, { body, ...session }), session, close: () => server.close() };
}

test("changing or removing the relay switches TX off; bad input and missing auth are refused", LIMIT, async () => {
  const env = await startCentral({ ...ONE_RADIO, permission: CAN_TX });
  const page = await startPage(env);
  try {
    const secret = "S".repeat(43);
    const tx = () => env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled;
    assert.equal((await page.call("POST", "/api/admin/relay", { body: { address: "127.0.0.1:9", secret } })).status, 401);
    assert.equal((await page.call("POST", "/api/admin/relay", { body: { address: "127.0.0.1:9", secret }, cookie: page.session.cookie })).status, 403, "CSRF");
    for (const bad of ["", "bad host!", "a:0", "a:65536", "a:1:2", "1.2.3", "999.1.1.1", "x".repeat(300), "a:08080"]) {
      const reply = await page.page("POST", "/api/admin/relay", { address: bad, secret });
      assert.equal(reply.status, 400, bad);
      assert.equal(reply.json.code, "RELAY_ADDRESS_INVALID", bad);
    }
    for (const bad of ["", "short", "a".repeat(129), "has space has space!"]) assert.equal((await page.page("POST", "/api/admin/relay", { address: "relay.example.org", secret: bad })).json.code, "RELAY_SECRET_INVALID");
    assert.equal((await page.page("POST", "/api/admin/relay", { address: "relay.example.org" })).status, 400);
    assert.equal(env.central.store.relay(), null);

    enableTx(env);
    assert.equal(tx(), true);
    const set = await page.page("POST", "/api/admin/relay", { address: "Relay.Example.org:8443", secret });
    assert.equal(set.status, 200, JSON.stringify(set.json));
    assert.equal(tx(), false, "TX is off after the relay is set");
    assert.ok(env.central.store.data().audit.some(entry => entry.event === "tx-disabled"));
    const shown = await page.page("GET", "/api/admin/relay");
    assert.deepEqual({ configured: shown.json.configured, address: shown.json.address }, { configured: true, address: "relay.example.org:8443" });
    assert.ok(!shown.text.includes(secret), "the secret is never returned");
    const stored = fs.readFileSync(path.join(env.dir, "remote-access.json"), "utf8");
    assert.ok(!stored.includes(secret), "the secret is not in the store file in clear");
    assert.ok(!env.logs.join("\n").includes(secret), "the secret is never logged");
    assert.equal(env.central.store.relayCredentials().secret, secret);

    enableTx(env);
    assert.equal((await page.page("POST", "/api/admin/relay", { address: "10.0.0.5", secret })).status, 200);
    assert.equal(tx(), false, "changing the relay switches TX off");

    enableTx(env);
    assert.equal((await page.page("POST", "/api/admin/relay/remove", { extra: 1 })).status, 400);
    assert.equal((await page.page("POST", "/api/admin/relay/remove", {})).status, 200);
    assert.equal(tx(), false, "removing the relay switches TX off");
    assert.equal(env.central.store.relay(), null);
    assert.equal(env.central.admin.relayConnected(), false);
  } finally { await page.close(); await env.cleanup(); }
});

