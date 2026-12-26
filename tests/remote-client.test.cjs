"use strict";
// Desktop client for v2 agents (phase 1, task 7): enrolment, pinned TLS, saved stations and the local proxy.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { createRemoteClient, connectPinned, parseLink, RENEW_BEFORE_MS, RETRY_AFTER_MS } = require("../remote-client.cjs");
const { createKeyStore } = require("../remote-client-keys.cjs");
const { generate, spkiPin } = require("../remote-tls.cjs");
const { pairLink } = require("../remote-admin.cjs");
const { enrollMessage, compareNumber } = require("../remote-auth.cjs");
const { createServer } = require("../server.cjs");
const { startV2, sleep } = require("./helpers/remote-v2.cjs");

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-client-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function newClient(t, options = {}) {
  const dir = options.dir ?? temp(t);
  const keys = createKeyStore({ dir: path.join(dir, "keys") });
  return { dir, keys, client: createRemoteClient({ dir, keys, allowLoopback: true, ...options, ...(options.keys ? {} : { keys }) }) };
}

// A TLS server with another identity; it counts every byte that reaches it after the handshake.
async function impostor(t, options = {}) {
  const identity = generate({ ips: ["127.0.0.1"], ...options });
  const sockets = new Set();
  const server = tls.createServer({ key: identity.key, cert: identity.cert }, socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("data", chunk => { server.bytesReceived += chunk.length; });
    socket.on("error", () => {});
  });
  server.bytesReceived = 0;
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => {
    for (const socket of sockets) socket.destroy();
    server.close(resolve);
  }));
  return { server, host: "127.0.0.1", port: server.address().port, spki: spkiPin(identity.cert) };
}

// A scripted agent over TLS: `routes["METHOD /path"](request, body, response)`; every request is recorded.
async function fakeAgent(t, routes) {
  const identity = generate({ ips: ["127.0.0.1"] });
  const seen = [];
  const sockets = new Set();
  const server = https.createServer({ key: identity.key, cert: identity.cert }, async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    seen.push({ route: `${request.method} ${request.url}`, headers: request.headers, body });
    const handler = routes[`${request.method} ${request.url.split("?")[0]}`];
    if (!handler) { response.writeHead(404); response.end(); return; }
    await handler(request, body, response);
  });
  server.on("secureConnection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => { for (const socket of sockets) socket.destroy(); server.close(resolve); }));
  return { server, seen, sockets, host: "127.0.0.1", port: server.address().port, spki: spkiPin(identity.cert) };
}

const json = (response, status, value, headers = {}) => {
  response.writeHead(status, { "Content-Type": "application/json", ...headers });
  response.end(JSON.stringify(value));
};

// Sessions for a fake agent: `expiresInMs` and a counter of logins.
function sessionRoutes(state = {}) {
  state.logins = 0;
  state.token = () => `session-${state.logins}-${"s".repeat(30)}`;
  return {
    "POST /api/v2/session/challenge": (request, body, response) => json(response, 200, { challenge: "c".repeat(43), expiresInMs: 30_000 }),
    "POST /api/v2/session": (request, body, response) => {
      if (state.failLogin) { json(response, state.failStatus ?? 503, { error: "no" }); return; }
      state.logins += 1;
      json(response, 200, { token: state.token(), expiresInMs: state.expiresInMs ?? 600_000 });
    }
  };
}

// A saved active station that points to a fake agent, written as the client writes it.
async function saveActive(client, keys, dir, agent, agentId = `agt_${crypto.randomBytes(8).toString("hex")}`) {
  await keys.create(agentId);
  fs.mkdirSync(path.join(dir, "stations"), { recursive: true });
  fs.writeFileSync(path.join(dir, "stations", `${agentId}.json`), JSON.stringify({
    version: 1, agentId, host: agent.host, port: agent.port, spki: agent.spki, state: "active", clientId: "cli_0123456789abcdef", addedAt: Date.now()
  }));
  return agentId;
}

// The local server of the desktop app, with this client.
async function localServer(t, client) {
  const server = createServer(undefined, undefined, undefined, null, null, client);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const port = server.address().port;
  const local = (method, route, { host = `127.0.0.1:${port}`, origin = method === "GET" ? undefined : `http://127.0.0.1:${port}`, key, body, headers = {}, signal } = {}) =>
    new Promise((resolve, reject) => {
      const text = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
      const all = { Host: host, ...headers };
      if (origin) all.Origin = origin;
      if (key !== undefined) all.Authorization = `Bearer ${key}`;
      if (text) { all["Content-Type"] = "application/json"; all["Content-Length"] = Buffer.byteLength(text); }
      const request = http.request({ host: "127.0.0.1", port, method, path: route, headers: all, signal }, response => {
        const chunks = [];
        response.on("data", chunk => chunks.push(chunk));
        response.on("end", () => {
          const data = Buffer.concat(chunks).toString("utf8");
          let parsed = null;
          try { parsed = JSON.parse(data); } catch { /* not JSON */ }
          resolve({ status: response.statusCode, headers: response.headers, text: data, json: parsed });
        });
        response.on("error", reject);
      });
      request.on("error", reject);
      request.end(text);
    });
  const key = (await local("POST", "/api/remote-client/key")).json.key;
  return { server, port, local, key };
}

function inviteLink(env) {
  const invite = env.agent.auth.createInvite({ operatorId: env.a.operatorId });
  return { invite, link: pairLink({ address: { address: "127.0.0.1", port: env.port }, spki: env.spki, agentId: env.agentId, invite }) };
}

async function enrolled(t, env, client) {
  const { invite, link } = inviteLink(env);
  const { agentId, number } = await client.enroll(link, { label: "Portatil" });
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.deepEqual(await client.enrollState(agentId), { state: "active" });
  return agentId;
}

// ---- pinned TLS ----

test("nothing is sent before the agent key is checked", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const fake = await impostor(t);
  await assert.rejects(connectPinned({ host: fake.host, port: fake.port, spki: env.spki }), { code: "PIN_MISMATCH" });
  await sleep(50);
  assert.equal(fake.server.bytesReceived, 0);
  const socket = await connectPinned({ host: "127.0.0.1", port: env.port, spki: env.spki });
  socket.destroy();
});

test("the pinned client refuses an expired certificate even when its key matches", async t => {
  const station = await impostor(t, { now: Date.now() - 11 * 365 * 86400_000 });
  await assert.rejects(connectPinned(station), { code: "CERT_INVALID" });
  assert.equal(station.server.bytesReceived, 0);
});

// ---- enrolment ----

test("a client enrols with the link, waits for the number and opens a session", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const { client, dir } = newClient(t);
  const { invite, link } = inviteLink(env);
  const { agentId, number } = await client.enroll(link, { label: "Portatil" });
  assert.equal(agentId, env.agentId);
  // The saved station never holds the invitation code.
  assert.ok(!fs.readFileSync(path.join(dir, "stations", `${agentId}.json`), "utf8").includes(invite.code));
  assert.deepEqual(env.agent.auth.pending().map(item => [item.number, item.label]), [[number, "Portatil"]]);
  assert.deepEqual(client.list(), [{ agentId, host: "127.0.0.1", port: env.port, state: "pending", number, spki: env.spki }]);
  assert.deepEqual(await client.enrollState(agentId), { state: "pending", number });
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.deepEqual(await client.enrollState(agentId), { state: "active" });
  assert.deepEqual(client.list(), [{ agentId, host: "127.0.0.1", port: env.port, state: "active", spki: env.spki }]);
  assert.deepEqual(await client.open(agentId), { agentId });
  await assert.rejects(client.enroll(inviteLink(env).link), { code: "ALREADY_ENROLLED" });
});

test("a wrong serverProof cancels the enrolment, shows no number and saves nothing", async t => {
  const agentId = "agt_0011223344556677";
  let proof = null;
  const agent = await fakeAgent(t, {
    // The right number, but a proof made without the invitation code.
    "POST /api/v2/enroll/start": (request, body, response) => {
      const fields = JSON.parse(body);
      const serverNonce = crypto.randomBytes(32).toString("base64url");
      const message = enrollMessage({ agentId, spki: agent.spki, inviteId: fields.inviteId, publicKey: fields.publicKey, clientNonce: fields.clientNonce });
      json(response, 200, { serverNonce, serverProof: proof ?? crypto.createHmac("sha256", Buffer.from("wrong")).update(message).digest("base64url"), number: compareNumber(message, serverNonce) });
    }
  });
  const { client, keys, dir } = newClient(t);
  const link = `radicodex-remote://pair?v=2&host=127.0.0.1&port=${agent.port}#spki=${agent.spki}&agent=${agentId}&invite=inv_0011223344556677&code=${"A".repeat(22)}`;
  await assert.rejects(client.enroll(link), error => error.code === "SERVER_PROOF_INVALID" && !/\d{6}/.test(error.message));
  proof = "á".repeat(43);
  await assert.rejects(client.enroll(link), { code: "SERVER_PROOF_INVALID" });
  assert.deepEqual(client.list(), []);
  assert.equal(keys.has(agentId), false);
  assert.equal(fs.existsSync(path.join(dir, "stations", `${agentId}.json`)), false);
});

test("closing the app during enrolment never leaves an active station", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const { client, keys, dir } = newClient(t);
  const { invite, link } = inviteLink(env);
  const { agentId, number } = await client.enroll(link);
  // "Closed": a new client on the same folder before the confirmation.
  const reopened = createRemoteClient({ dir, keys: createKeyStore({ dir: path.join(dir, "keys") }), allowLoopback: true });
  assert.equal(reopened.list()[0].state, "pending");
  await assert.rejects(reopened.open(agentId), { code: "STATION_NOT_ACTIVE" });
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.deepEqual(await reopened.enrollState(agentId), { state: "active" });
  assert.ok(keys.has(agentId));
});

test("parseLink takes only v=2, local addresses and the known fields, and never repeats the link", () => {
  const spki = Array(32).fill("AB").join(":");
  const good = `radicodex-remote://pair?v=2&host=192.168.1.20&port=4600#spki=${spki}&agent=agt_0123456789abcdef&invite=inv_0123456789abcdef&code=${"Q".repeat(22)}`;
  assert.deepEqual(parseLink(good), { host: "192.168.1.20", port: 4600, spki, agentId: "agt_0123456789abcdef", inviteId: "inv_0123456789abcdef", code: "Q".repeat(22) });
  assert.equal(parseLink(good.replace("192.168.1.20", "shack.local")).host, "shack.local");
  for (const host of ["10.0.0.5", "172.16.0.1", "172.31.255.254"]) assert.equal(parseLink(good.replace("192.168.1.20", host)).host, host);
  const bad = [
    good.replace("v=2", "v=1"), good.replace("192.168.1.20", "8.8.8.8"), good.replace("192.168.1.20", "172.32.0.1"),
    good.replace("192.168.1.20", "127.0.0.1"), good.replace("192.168.1.20", "shack.tail1234.ts.net"),
    good.replace("192.168.1.20", "example.com"), good.replace("pair?", "pair?relay=x&"), good.replace("&port=4600", "&port=4600&port=4601"),
    good.replace("radicodex-remote://", "radicodex-remote://user:pass@"), good.replace("#spki", "#extra=1&spki"),
    good.replace("&code=", "&code=x&code="), good.replace("port=4600", "port=4532"), good.replace("port=4600", "port=99999"),
    good.replace("https", "x").replace("radicodex-remote", "https"), `${good}#again`, good.replace(/&code=.*/, "")
  ];
  for (const text of bad) {
    assert.throws(() => parseLink(text), error => error.code === "LINK_INVALID" && !error.message.includes("Q".repeat(22)) && !error.message.includes("192.168"), text);
  }
  assert.equal(parseLink(good.replace("192.168.1.20", "127.0.0.1"), { allowLoopback: true }).host, "127.0.0.1");
});

test("parseLink reads the optional relay (hostname or IPv4, port default 443) and rejects anything else", () => {
  const spki = Array(32).fill("AB").join(":");
  const good = `radicodex-remote://pair?v=2&host=192.168.1.20&port=4600#spki=${spki}&agent=agt_0123456789abcdef&invite=inv_0123456789abcdef&code=${"Q".repeat(22)}`;
  assert.equal(parseLink(good).relay, undefined);
  const withRelay = value => parseLink(`${good}&relay=${value}`).relay;
  assert.equal(withRelay("relay.example.org"), "relay.example.org:443");
  assert.equal(withRelay("Relay.Example.org:8443"), "relay.example.org:8443");
  assert.equal(withRelay("203.0.113.9:65535"), "203.0.113.9:65535");
  assert.equal(parseLink(good.replace("#spki", "#relay=r.example.org&spki")).relay, "r.example.org:443");
  for (const bad of ["", "a:0", "a:65536", "a:08080", "a:1:2", "1.2.3", "999.1.1.1", "bad_host", "https%3A%2F%2Fr.example", "a/b", "-a.example", "x".repeat(254)]) {
    assert.throws(() => parseLink(`${good}&relay=${bad}`), error => error.code === "LINK_INVALID" && !error.message.includes("Q".repeat(22)), bad);
  }
  assert.throws(() => parseLink(`${good}&relay=a.example&relay=b.example`), { code: "LINK_INVALID" });
  assert.throws(() => parseLink(good.replace("&port=4600", "&port=4600&relay=a.example")), { code: "LINK_INVALID" });
  const text = pairLink({ address: { address: "192.168.1.20", port: 4600 }, spki, agentId: "agt_0123456789abcdef", invite: { id: "inv_0123456789abcdef", code: "Q".repeat(22) }, relay: "relay.example.org:8443" });
  assert.equal(parseLink(text).relay, "relay.example.org:8443");
  assert.ok(!pairLink({ address: { address: "192.168.1.20", port: 4600 }, spki, agentId: "agt_0123456789abcdef", invite: { id: "inv_0123456789abcdef", code: "Q".repeat(22) } }).includes("relay"));
});

// ---- saved stations ----

test("a new address keeps the identity, and a different key is refused", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const { client } = newClient(t);
  const id = await enrolled(t, env, client);
  const fake = await impostor(t);
  client.updateAddress(id, { host: "127.0.0.1", port: env.port });
  assert.equal((await client.open(id)).agentId, id);
  client.updateAddress(id, { host: fake.host, port: fake.port });
  await assert.rejects(client.open(id), { code: "PIN_MISMATCH" });
  await sleep(50);
  assert.equal(fake.server.bytesReceived, 0);
  assert.throws(() => client.updateAddress(id, { host: "8.8.8.8", port: 4600 }), { code: "ADDRESS_INVALID" });
  assert.throws(() => client.updateAddress(id, { host: "127.0.0.1", port: 4533 }), { code: "ADDRESS_INVALID" });
});

test("several agents and stations are kept with different keys", async t => {
  const one = await startV2({});
  t.after(() => one.cleanup());
  const two = await startV2({});
  t.after(() => two.cleanup());
  const { client, keys } = newClient(t);
  await enrolled(t, one, client);
  await enrolled(t, two, client);
  assert.deepEqual(client.list().map(item => item.agentId), [one.agentId, two.agentId]);
  assert.notEqual(await keys.publicKey(one.agentId), await keys.publicKey(two.agentId));
  await client.remove(one.agentId);
  assert.deepEqual(client.list().map(item => item.agentId), [two.agentId]);
  assert.equal(keys.has(one.agentId), false);
});

test("a damaged station is shown as an error and the others stay", async t => {
  const agent = await fakeAgent(t, sessionRoutes());
  const { client, keys, dir } = newClient(t);
  const good = await saveActive(client, keys, dir, agent);
  fs.writeFileSync(path.join(dir, "stations", "agt_ffffffffffffffff.json"), "{not json");
  const listed = client.list();
  assert.deepEqual(listed.map(item => [item.agentId, item.state]), [[good, "active"], ["agt_ffffffffffffffff", "damaged"]]);
  assert.deepEqual(await client.open(good), { agentId: good });
  assert.equal(fs.statSync(path.join(dir, "stations", `${good}.json`)).isFile(), true);
});

// ---- sessions ----

test("the session is renewed 2 minutes before it ends, once for parallel requests, and a failure is not retried in a loop", async t => {
  const state = {};
  const agent = await fakeAgent(t, sessionRoutes(state));
  let clock = 1_000_000;
  const { client, keys, dir } = newClient(t, { now: () => clock });
  const id = await saveActive(client, keys, dir, agent);
  const first = await client.session(id);
  assert.equal(state.logins, 1);
  clock += 600_000 - RENEW_BEFORE_MS - 1;
  assert.equal(await client.session(id), first);
  clock += 2;
  const parallel = await Promise.all([client.session(id), client.session(id), client.session(id)]);
  assert.equal(state.logins, 2);
  assert.ok(parallel.every(token => token === parallel[0] && token !== first));
  // A failed renewal: the session still valid is used, and no new attempt happens for a while.
  clock += 600_000 - RENEW_BEFORE_MS + 1;
  state.failLogin = true;
  const challenges = () => agent.seen.filter(item => item.route === "POST /api/v2/session/challenge").length;
  const before = challenges();
  assert.equal(await client.session(id), parallel[0]);
  assert.equal(await client.session(id), parallel[0]);
  assert.equal(challenges(), before + 1);
  // Once it has ended: one attempt, then none until the waiting time has passed.
  clock += RENEW_BEFORE_MS;
  await assert.rejects(client.session(id), { code: "SESSION_FAILED" });
  assert.equal(challenges(), before + 2);
  await assert.rejects(client.session(id), { code: "SESSION_FAILED" });
  await assert.rejects(client.session(id), { code: "SESSION_FAILED" });
  assert.equal(challenges(), before + 2, "no new attempt inside the waiting time");
  clock += RETRY_AFTER_MS;
  state.failLogin = false;
  assert.notEqual(await client.session(id), parallel[0]);
});

test("a login refused with 403 is reported as a revoked client and is not retried in a loop", async t => {
  const state = { failLogin: true, failStatus: 403 };
  const agent = await fakeAgent(t, sessionRoutes(state));
  let clock = 1_000_000;
  const { client, keys, dir } = newClient(t, { now: () => clock });
  const id = await saveActive(client, keys, dir, agent);
  const challenges = () => agent.seen.filter(item => item.route === "POST /api/v2/session/challenge").length;
  await assert.rejects(client.session(id), { code: "CLIENT_REVOKED" });
  assert.equal(challenges(), 1);
  await assert.rejects(client.session(id), { code: "CLIENT_REVOKED" });
  await assert.rejects(client.session(id), { code: "CLIENT_REVOKED" });
  assert.equal(challenges(), 1, "no new attempt inside the waiting time");
  clock += RETRY_AFTER_MS;
  state.failLogin = false;
  assert.ok(await client.session(id));
});

// ---- local server and proxy ----

test("the browser and the agent never see each other's secrets", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const written = [];
  // Records every byte the client sends to the agent.
  const connect = async options => {
    const socket = await connectPinned(options);
    const write = socket.write.bind(socket);
    socket.write = (chunk, ...rest) => { written.push(Buffer.from(chunk)); return write(chunk, ...rest); };
    return socket;
  };
  const { client } = newClient(t, { connect });
  const id = await enrolled(t, env, client);
  const { local, key } = await localServer(t, client);
  const replies = [];
  for (const route of ["/api/state", "/api/config", "/api/me"]) {
    const reply = await local("GET", `/remote-client/${id}${route}`, { key });
    assert.equal(reply.status, 200, route);
    replies.push(reply);
  }
  const sessionToken = await client.session(id);
  for (const reply of replies) {
    assert.ok(!reply.text.includes(sessionToken));
    assert.equal(reply.headers["set-cookie"], undefined);
  }
  assert.ok(written.length > 0);
  assert.ok(!Buffer.concat(written).includes(Buffer.from(key)), "the local key reached the agent");
  // The page of saved stations never gets the session either.
  assert.ok(!(await local("GET", "/api/remote-client/stations", { key })).text.includes(sessionToken));
});

test("the local API refuses another Host or Origin, or no local key", async t => {
  const agent = await fakeAgent(t, { ...sessionRoutes(), "GET /api/state": (request, body, response) => json(response, 200, { ok: true }) });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { local, key, port } = await localServer(t, client);
  assert.equal((await local("GET", `/remote-client/${id}/api/state`, { key })).status, 200);
  for (const bad of [{ host: "evil.example" }, { origin: "http://evil.example" }, { key: "" }, { key: "x".repeat(43) }, {}]) {
    const reply = await local("GET", `/remote-client/${id}/api/state`, { key, ...bad, ...(Object.keys(bad).length ? {} : { key: undefined }) });
    assert.equal(reply.status, 403, JSON.stringify(bad));
  }
  // The key itself is only given to this origin.
  assert.equal((await local("POST", "/api/remote-client/key", { origin: "http://evil.example" })).status, 403);
  assert.equal((await local("POST", "/api/remote-client/key", { origin: null })).status, 403);
  assert.equal((await local("GET", "/api/remote-client/stations", {})).status, 403);
  assert.equal((await local("POST", "/api/remote-client/enroll", { body: { link: "x" } })).status, 403);
  for (const body of [null, [], 42]) {
    assert.equal((await local("POST", "/api/remote-client/enroll", { key, body })).status, 400);
  }
  assert.equal((await local("GET", "/api/remote-client/stations", { key })).status, 200);
  assert.equal((await local("POST", `/remote-client/${id}/api/cmd`, { key, origin: null, body: { cmd: "freq", value: 7_100_000 } })).status, 403, "a POST needs an Origin");
  void port;
});

test("the proxy only takes agent routes, sends no cookies and never follows a redirect or passes cookies back", async t => {
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    "GET /api/state": (request, body, response) => json(response, 200, { ok: true }, { "Set-Cookie": "agent=1", "X-Other": "1" }),
    "GET /api/config": (request, body, response) => { response.writeHead(302, { Location: "http://evil.example/" }); response.end(); }
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { local, key } = await localServer(t, client);
  const state = await local("GET", `/remote-client/${id}/api/state`, { key, headers: { Cookie: "local=secret" } });
  assert.equal(state.status, 200);
  assert.equal(state.headers["set-cookie"], undefined);
  assert.equal(state.headers["x-other"], undefined);
  const forwarded = agent.seen.find(item => item.route === "GET /api/state");
  assert.equal(forwarded.headers.cookie, undefined);
  assert.match(forwarded.headers.authorization, /^Bearer session-/);
  const redirect = await local("GET", `/remote-client/${id}/api/config`, { key });
  assert.equal(redirect.status, 502);
  assert.equal(redirect.headers.location, undefined);
  for (const route of [`/remote-client/${id}/api/../api/state`, `/remote-client/${id}/api/%2e%2e/state`, `/remote-client/${id}/api/v2/session`,
    `/remote-client/${id}/api/v2/enroll/start`, `/remote-client/${id}/api/guests`, `/remote-client/agt_x/api/state`, `/remote-client/${id}//api/state`]) {
    assert.notEqual((await local("GET", route, { key })).status, 200, route);
  }
  const before = agent.seen.length;
  assert.notEqual((await local("GET", `http://evil.example/remote-client/${id}/api/state`, { key })).status, 200);
  assert.equal(agent.seen.length, before);
  // The console is served by this PC, not by the agent.
  const page = await local("GET", `/remote-client/${id}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers["content-type"], /text\/html/);
  assert.equal((await local("GET", `/remote-client/${id}/sw.js`)).status, 404);
  assert.ok(!agent.seen.some(item => item.route.startsWith("GET / ") || item.route === "GET /"));
});

test("the proxy forwards the FT8 send and the rotor read, and the FT8 send takes control first", async t => {
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/ftx/tx": (request, body, response) => json(response, 202, { ok: true }),
    "GET /api/rotor": (request, body, response) => json(response, 503, { error: "rotor_not_configured" })
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { local, key } = await localServer(t, client);
  const sent = await local("POST", `/remote-client/${id}/api/ftx/tx`, { key, body: { mode: "FT8", message: "CQ EA1ABC IN80", slot: "even", audioHz: 1500 } });
  assert.equal(sent.status, 202);
  const other = await fakeAgent(t, { ...sessionRoutes(), "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }) });
  const idOther = await saveActive(client, keys, dir, other);
  // The FT8 send took the radio on the first agent, which has not confirmed a release: a command to the other agent is refused.
  const refused = await local("POST", `/remote-client/${idOther}/api/cmd`, { key, body: { cmd: "freq", value: 7_100_000 } });
  assert.equal(refused.status, 409);
  const rotor = await local("GET", `/remote-client/${id}/api/rotor?command=position`, { key });
  assert.equal(rotor.status, 503);
  assert.equal(rotor.json.error, "rotor_not_configured");
});

test("the proxy forwards the Radio tab settings routes, keeps only a checked item id, and a settings write takes control like a command", async t => {
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    "GET /api/settings": (request, body, response) => json(response, 200, { settings: [] }),
    "GET /api/settings/value": (request, body, response) => json(response, 200, { ok: true, url: request.url }),
    "POST /api/settings": (request, body, response) => json(response, 403, { error: "Toma el control del equipo para cambiar ajustes." })
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { local, key } = await localServer(t, client);
  assert.equal((await local("GET", `/remote-client/${id}/api/settings?radio=ftx-1`, { key })).status, 200);
  const value = await local("GET", `/remote-client/${id}/api/settings/value?id=hl%3AL%3AAF&radio=ftx-1`, { key });
  assert.equal(value.status, 200);
  assert.match(value.json.url, /radio=ftx-1/);
  assert.match(value.json.url, /id=hl%3AL%3AAF/);
  assert.equal((await local("GET", `/remote-client/${id}/api/settings/value?id=bad%20id&radio=ftx-1`, { key })).status, 400);
  // QMX menu ids carry the index path: "|" and a band column "[n]".
  const qmxValue = await local("GET", `/remote-client/${id}/api/settings/value?id=${encodeURIComponent("mm-3|0[2]")}&radio=ftx-1`, { key });
  assert.equal(qmxValue.status, 200);
  assert.match(qmxValue.json.url, /id=mm-3%7C0%5B2%5D/);
  const write = await local("POST", `/remote-client/${id}/api/settings?radio=ftx-1`, { key, body: { id: "hl:L:AF", value: "0.5" } });
  assert.equal(write.status, 403);
  assert.equal(write.json.error, "Toma el control del equipo para cambiar ajustes.");
  // A control order: the first agent has not confirmed a release, so a command to another agent is refused.
  const other = await fakeAgent(t, { ...sessionRoutes(), "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }) });
  const idOther = await saveActive(client, keys, dir, other);
  assert.equal((await local("POST", `/remote-client/${idOther}/api/cmd`, { key, body: { cmd: "freq", value: 7_100_000 } })).status, 409);
});

test("an events stream through the proxy stays open for a minute with its keep-alives", { timeout: 120_000 }, async t => {
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    "GET /api/events": (request, body, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      const timer = setInterval(() => response.write("event: alive\ndata: 1\n\n"), 2000);
      request.socket.on("close", () => clearInterval(timer));
    }
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { port, key } = await localServer(t, client);
  let alive = 0;
  let closedAt = null;
  const started = Date.now();
  const request = http.get({ host: "127.0.0.1", port, path: `/remote-client/${id}/api/events?token=${key}`, headers: { Host: `127.0.0.1:${port}` } }, response => {
    response.on("data", chunk => { alive += chunk.toString().split("event: alive").length - 1; });
    response.on("close", () => { closedAt ??= Date.now() - started; });
  });
  request.on("error", () => { closedAt ??= Date.now() - started; });
  await sleep(61_000);
  request.destroy();
  assert.equal(closedAt, null, "closed after " + closedAt);
  assert.ok(alive >= 28, `keep-alives received: ${alive}`);
});

test("the proxy never creates or repeats a ptt, and a closed browser closes the agent's connection", async t => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    // The agent fails the order: the client must not send it again.
    "POST /api/cmd": (request, body, response) => { response.socket.destroy(); },
    "GET /api/events": async (request, body, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(": open\n\n");
      request.socket.on("close", () => release());
    }
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { local, key } = await localServer(t, client);
  const reply = await local("POST", `/remote-client/${id}/api/cmd`, { key, body: { cmd: "ptt", value: false } });
  assert.notEqual(reply.status, 200);
  await sleep(100);
  assert.equal(agent.seen.filter(item => item.route === "POST /api/cmd").length, 1);
  assert.ok(!agent.seen.some(item => item.route === "POST /api/cmd" && /"value":true/.test(item.body)));
  const abort = new AbortController();
  const events = local("GET", `/remote-client/${id}/api/events?token=${key}`, { signal: abort.signal }).catch(() => null);
  for (let i = 0; i < 50 && !agent.seen.some(item => item.route.startsWith("GET /api/events")); i += 1) await sleep(20);
  const forwarded = agent.seen.find(item => item.route.startsWith("GET /api/events"));
  assert.equal(forwarded.route, "GET /api/events", "the local key is not in the agent's URL");
  abort.abort();
  await events;
  await Promise.race([held, sleep(2000).then(() => assert.fail("the agent's connection stayed open"))]);
});

test("one radio per client also across agents: the previous agent must confirm the release", async t => {
  let releaseStatus = 503;
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }),
    "POST /api/v2/control/release": (request, body, response) => json(response, releaseStatus, {})
  });
  const b = await fakeAgent(t, { ...sessionRoutes(), "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }) });
  const { client, keys, dir } = newClient(t);
  const idA = await saveActive(client, keys, dir, a);
  const idB = await saveActive(client, keys, dir, b);
  const { local, key } = await localServer(t, client);
  const freq = { cmd: "freq", value: 7_100_000 };
  assert.equal((await local("POST", `/remote-client/${idA}/api/cmd`, { key, body: freq })).status, 200);
  const refused = await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq });
  assert.deepEqual([refused.status, refused.json.code], [409, "CONTROL_HELD"]);
  assert.equal(b.seen.filter(item => item.route === "POST /api/cmd").length, 0);
  // A stop is never held back.
  assert.equal((await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: { cmd: "ptt", value: false } })).status, 200);
  releaseStatus = 200;
  assert.equal((await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq })).status, 200);
  assert.equal(b.seen.filter(item => item.route === "POST /api/cmd" && item.body.includes("freq")).length, 1);
  const releases = a.seen.filter(item => item.route === "POST /api/v2/control/release");
  assert.equal(releases.length, 2);
  assert.ok(releases.every(item => item.body === ""));
});

test("audio goes through with the session as subprotocol, and the browser keeps the local key", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const written = [];
  const connect = async options => {
    const socket = await connectPinned(options);
    const write = socket.write.bind(socket);
    socket.write = (chunk, ...rest) => { written.push(Buffer.from(chunk)); return write(chunk, ...rest); };
    return socket;
  };
  const { client } = newClient(t, { connect });
  const id = await enrolled(t, env, client);
  const { port, key } = await localServer(t, client);
  const upgrade = protocols => new Promise((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1", port, path: `/remote-client/${id}/api/audio`,
      headers: {
        Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Connection: "Upgrade", Upgrade: "websocket",
        "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"), "Sec-WebSocket-Protocol": protocols
      }
    });
    request.on("upgrade", (response, socket) => { resolve({ status: 101, headers: response.headers, socket }); });
    request.on("response", response => { response.resume(); resolve({ status: response.statusCode }); });
    request.on("error", reject);
    request.end();
  });
  const refused = await upgrade(`radicodex-v2, auth.${"x".repeat(43)}`);
  assert.equal(refused.status, 403);
  const opened = await upgrade(`radicodex-v2, auth.${key}`);
  assert.equal(opened.status, 101);
  assert.equal(opened.headers["sec-websocket-protocol"], "radicodex-v2");
  const sessionToken = await client.session(id);
  assert.ok(Buffer.concat(written).includes(Buffer.from(`auth.${sessionToken}`)));
  assert.ok(!Buffer.concat(written).includes(Buffer.from(key)));
  opened.socket.destroy();
});

// Codex review on PR 16: an order to A that is slow to connect must not reach A after B has taken control.
test("a slow control order to one agent ends before another agent takes control", async t => {
  const order = [];
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => { order.push("A cmd"); json(response, 200, { ok: true }); },
    "POST /api/v2/control/release": (request, body, response) => { order.push("A release"); json(response, 200, { ok: true }); }
  });
  const b = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => { order.push("B cmd"); json(response, 200, { ok: true }); }
  });
  // The first connection to A after the sessions are open (the order) waits; later ones (the release) do not.
  let gateArmed = false;
  let letGo;
  const gate = new Promise(resolve => { letGo = resolve; });
  const connect = async options => {
    if (gateArmed && options.port === a.port) { gateArmed = false; await gate; }
    return connectPinned(options);
  };
  const { client, keys, dir } = newClient(t, { connect });
  const idA = await saveActive(client, keys, dir, a);
  const idB = await saveActive(client, keys, dir, b);
  const { local, key } = await localServer(t, client);
  await client.session(idA);
  await client.session(idB);
  gateArmed = true;
  const freq = { cmd: "freq", value: 7_100_000 };
  const toA = local("POST", `/remote-client/${idA}/api/cmd`, { key, body: freq });
  await new Promise(resolve => setTimeout(resolve, 100));
  const toB = local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq });
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(order, [], "B waits while A's order is still on its way");
  letGo();
  assert.equal((await toA).status, 200);
  assert.equal((await toB).status, 200);
  assert.deepEqual(order, ["A cmd", "A release", "B cmd"]);
  assert.equal(client.controlAgent(), idB);
});

// T7-5: the agent that holds the control is remembered on disk, so a restart still releases it before another opens.
test("after a restart the client releases the agent that held the control before another agent takes it", async t => {
  const order = [];
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => { order.push("A cmd"); json(response, 200, { ok: true }); },
    "POST /api/v2/control/release": (request, body, response) => { order.push("A release"); json(response, 200, { ok: true }); }
  });
  const b = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => { order.push("B cmd"); json(response, 200, { ok: true }); }
  });
  const first = newClient(t);
  const idA = await saveActive(first.client, first.keys, first.dir, a);
  const idB = await saveActive(first.client, first.keys, first.dir, b);
  const freq = { cmd: "freq", value: 7_100_000 };
  const one = await localServer(t, first.client);
  assert.equal((await one.local("POST", `/remote-client/${idA}/api/cmd`, { key: one.key, body: freq })).status, 200);
  const file = fs.readdirSync(first.dir).filter(name => /control/.test(name));
  assert.equal(file.length, 1, "the holder is saved in one file");
  assert.ok(!fs.readFileSync(path.join(first.dir, file[0]), "utf8").includes("session-"), "no session in the file");
  order.length = 0;
  const restarted = newClient(t, { dir: first.dir, keys: first.keys });
  assert.equal(restarted.client.controlAgent(), idA);
  const two = await localServer(t, restarted.client);
  assert.equal((await two.local("POST", `/remote-client/${idB}/api/cmd`, { key: two.key, body: freq })).status, 200);
  assert.deepEqual(order, ["A release", "B cmd"]);
  assert.equal(restarted.client.controlAgent(), idB);
  const again = newClient(t, { dir: first.dir, keys: first.keys });
  assert.equal(again.client.controlAgent(), idB, "the new holder is saved too");
});

test("after a restart an agent that cannot confirm its release still blocks the others, and a released one is forgotten", async t => {
  let releaseStatus = 503;
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }),
    "POST /api/v2/control/release": (request, body, response) => json(response, releaseStatus, {})
  });
  const b = await fakeAgent(t, { ...sessionRoutes(), "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }) });
  const first = newClient(t);
  const idA = await saveActive(first.client, first.keys, first.dir, a);
  const idB = await saveActive(first.client, first.keys, first.dir, b);
  const freq = { cmd: "freq", value: 7_100_000 };
  const one = await localServer(t, first.client);
  assert.equal((await one.local("POST", `/remote-client/${idA}/api/cmd`, { key: one.key, body: freq })).status, 200);
  const restarted = newClient(t, { dir: first.dir, keys: first.keys });
  const two = await localServer(t, restarted.client);
  const refused = await two.local("POST", `/remote-client/${idB}/api/cmd`, { key: two.key, body: freq });
  assert.deepEqual([refused.status, refused.json.code], [409, "CONTROL_HELD"]);
  assert.equal(restarted.client.controlAgent(), idA);
  releaseStatus = 200;
  assert.equal((await two.local("POST", `/remote-client/${idB}/api/cmd`, { key: two.key, body: freq })).status, 200);
  assert.equal(newClient(t, { dir: first.dir, keys: first.keys }).client.controlAgent(), idB);
  // A damaged file never crashes the client.
  const name = fs.readdirSync(first.dir).find(item => /control/.test(item));
  fs.writeFileSync(path.join(first.dir, name), "{ not json");
  assert.doesNotThrow(() => newClient(t, { dir: first.dir, keys: first.keys }));
});

// Codex review on PR 16: the page allowed names the agent refuses (over 40 characters); the client now cuts them.
test("a long device name is cut to the agent's 40 characters instead of failing the enrolment", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const { client } = newClient(t);
  const { invite, link } = inviteLink(env);
  const name = "\u{1F4FB}".repeat(30) + "x".repeat(34);
  const { agentId, number } = await client.enroll(link, { label: name });
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.deepEqual(await client.enrollState(agentId), { state: "active" });
  const saved = env.agent.store.data().clients.at(-1).label;
  assert.equal([...saved].length, 40);
  assert.equal(saved, [...name].slice(0, 40).join(""));
});

// Codex review on PR 16: a tab closed while the connection to the agent was opening must not leave a stream behind.
test("a browser that leaves while the agent connection opens sends nothing to the agent", async t => {
  const agent = await fakeAgent(t, {
    ...sessionRoutes(),
    "GET /api/events": (request, body, response) => { response.writeHead(200, { "Content-Type": "text/event-stream" }); response.write(": open\n\n"); }
  });
  let letGo;
  const gate = new Promise(resolve => { letGo = resolve; });
  let gated = false;
  const connect = async options => {
    if (gated) await gate;
    return connectPinned(options);
  };
  const { client, keys, dir } = newClient(t, { connect });
  const id = await saveActive(client, keys, dir, agent);
  const { local, key } = await localServer(t, client);
  await client.session(id);
  gated = true;
  const controller = new AbortController();
  const events = local("GET", `/remote-client/${id}/api/events`, { key, signal: controller.signal });
  events.catch(() => {});
  await new Promise(resolve => setTimeout(resolve, 100));
  controller.abort();
  await new Promise(resolve => setTimeout(resolve, 100));
  letGo();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(agent.seen.filter(item => item.route.startsWith("GET /api/events")).length, 0, "no stream was opened for a closed tab");
});

// Review T9-A: an agent that refuses the session on the audio socket (it restarted) makes the client open a new one.
test("a 401 on the audio upgrade drops the cached session, and the next request logs in again", async t => {
  const state = {};
  const agent = await fakeAgent(t, sessionRoutes(state));
  const upgrades = [];
  agent.server.on("upgrade", (request, socket) => {
    upgrades.push(request.headers["sec-websocket-protocol"]);
    socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
  });
  const { client, keys, dir } = newClient(t);
  const id = await saveActive(client, keys, dir, agent);
  const { port, key } = await localServer(t, client);
  const first = await client.session(id);
  assert.equal(state.logins, 1);
  const status = await new Promise((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1", port, path: `/remote-client/${id}/api/audio`,
      headers: {
        Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Connection: "Upgrade", Upgrade: "websocket",
        "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"),
        "Sec-WebSocket-Protocol": `radicodex-v2, auth.${key}`
      }
    });
    request.on("upgrade", (response, socket) => { socket.destroy(); resolve(101); });
    request.on("response", response => { response.resume(); resolve(response.statusCode); });
    request.on("error", reject);
    request.end();
  });
  assert.equal(status, 401, "the browser sees the refusal");
  assert.equal(upgrades.length, 1);
  assert.ok(upgrades[0].includes(`auth.${first}`));
  const second = await client.session(id);
  assert.notEqual(second, first, "the refused session is not used again");
  assert.equal(state.logins, 2);
});

// Review T7-1: in v2 the rotor and the accessories only take a stop, and a stop never waits for another agent.
test("rotor and accessory stops pass even when the previous agent cannot confirm its release", async t => {
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }),
    "POST /api/v2/control/release": (request, body, response) => json(response, 503, {})
  });
  const b = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/rotor": (request, body, response) => json(response, 200, { ok: true }),
    "POST /api/devices/cmd": (request, body, response) => json(response, 200, { ok: true })
  });
  const { client, keys, dir } = newClient(t);
  const idA = await saveActive(client, keys, dir, a);
  const idB = await saveActive(client, keys, dir, b);
  const { local, key } = await localServer(t, client);
  assert.equal((await local("POST", `/remote-client/${idA}/api/cmd`, { key, body: { cmd: "freq", value: 7_100_000 } })).status, 200);
  assert.equal((await local("POST", `/remote-client/${idB}/api/rotor`, { key, body: { operation: "stop" } })).status, 200);
  assert.equal((await local("POST", `/remote-client/${idB}/api/devices/cmd`, { key, body: { id: "amp1", command: "stop" } })).status, 200);
  assert.equal(a.seen.filter(item => item.route === "POST /api/v2/control/release").length, 0, "a stop does not ask for a release");
  // Anything else on those routes still needs the release.
  assert.equal((await local("POST", `/remote-client/${idB}/api/rotor`, { key, body: { operation: "move", azimuth: 90 } })).status, 409);
  // Each stop counts only on its own route.
  for (const [route, body] of [["/api/cmd", { operation: "stop" }], ["/api/cmd", { command: "stop" }], ["/api/rotor", { command: "stop" }], ["/api/devices/cmd", { operation: "stop" }]]) {
    assert.equal((await local("POST", `/remote-client/${idB}${route}`, { key, body })).status, 409, `${route} ${JSON.stringify(body)}`);
  }
  assert.equal(client.controlAgent(), idA);
});

// Review T7-2: only the agent's uniform refusal ends an enrolment; a limit or a server error leaves it waiting.
test("a server error of the real agent while polling keeps the enrolment pending", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  const { client } = newClient(t);
  const { invite, link } = inviteLink(env);
  const { agentId, number } = await client.enroll(link);
  const real = env.agent.auth.enrollStatus;
  // An internal error in the agent gives 500.
  env.agent.auth.enrollStatus = () => { throw new Error("x"); };
  assert.deepEqual(await client.enrollState(agentId), { state: "pending", number });
  env.agent.auth.enrollStatus = real;
  assert.equal(client.list()[0].state, "pending");
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.deepEqual(await client.enrollState(agentId), { state: "active" });
});

test("only the agent's 403 marks an enrolment as rejected", async t => {
  let status = 429;
  const agentId = "agt_1122334455667788";
  const agent = await fakeAgent(t, {
    "POST /api/v2/enroll/start": (request, body, response) => {
      const fields = JSON.parse(body);
      const serverNonce = crypto.randomBytes(32).toString("base64url");
      const message = enrollMessage({ agentId, spki: agent.spki, inviteId: fields.inviteId, publicKey: fields.publicKey, clientNonce: fields.clientNonce });
      const code = "B".repeat(22);
      json(response, 200, {
        serverNonce, number: compareNumber(message, serverNonce),
        serverProof: crypto.createHmac("sha256", Buffer.from(code, "base64url")).update(`server\n${message}\n${serverNonce}`).digest("base64url")
      });
    },
    "POST /api/v2/enroll/status": (request, body, response) => json(response, status, { error: "x" })
  });
  const { client } = newClient(t);
  const link = `radicodex-remote://pair?v=2&host=127.0.0.1&port=${agent.port}#spki=${agent.spki}&agent=${agentId}&invite=inv_1122334455667788&code=${"B".repeat(22)}`;
  const { number } = await client.enroll(link);
  for (const code of [429, 500, 502]) {
    status = code;
    assert.deepEqual(await client.enrollState(agentId), { state: "pending", number });
  }
  status = 403;
  assert.deepEqual(await client.enrollState(agentId), { state: "rejected" });
});

// Review T7-3: a damaged station never counts as released, and a removed one only after the agent drops the control.
test("a damaged or removed station in control does not count as released", async t => {
  let clock = 1_000_000;
  const a = await fakeAgent(t, {
    ...sessionRoutes(),
    "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }),
    "POST /api/v2/control/release": (request, body, response) => json(response, 503, {})
  });
  const b = await fakeAgent(t, { ...sessionRoutes(), "POST /api/cmd": (request, body, response) => json(response, 200, { ok: true }) });
  const { client, keys, dir } = newClient(t, { now: () => clock });
  const idA = await saveActive(client, keys, dir, a);
  const idB = await saveActive(client, keys, dir, b);
  const { local, key } = await localServer(t, client);
  const freq = { cmd: "freq", value: 7_100_000 };
  assert.equal((await local("POST", `/remote-client/${idA}/api/cmd`, { key, body: freq })).status, 200);
  const fileA = path.join(dir, "stations", `${idA}.json`);
  const saved = fs.readFileSync(fileA);
  fs.writeFileSync(fileA, "{damaged");
  assert.equal((await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq })).status, 409);
  fs.writeFileSync(fileA, saved);
  // Removed while the release fails: the control stays blocked until the agent has surely dropped it.
  await client.remove(idA);
  assert.equal((await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq })).status, 409);
  clock += 35_000;
  assert.equal((await local("POST", `/remote-client/${idB}/api/cmd`, { key, body: freq })).status, 200);
  assert.equal(b.seen.filter(item => item.route === "POST /api/cmd").length, 1);
});
