"use strict";
// Phase 1 task 6: local administration server (PIN, session, CSRF, invitations, enrolment, activation).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const admin = require("../remote-admin.cjs");
const { enrollMessage, statusMessage } = require("../remote-auth.cjs");
const { createAccessStore } = require("../remote-access.cjs");
const { startV2 } = require("./helpers/remote-v2.cjs");

const PIN = "una clave de admin";
const SETUP_CODE = "codigo-unico-de-prueba";

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-admin-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function startAdmin(t, { configDir = temp(t), controller = { status: () => ({ running: false }), stop: async () => {} }, now, setupCode = SETUP_CODE, onSetupCode, onStopStation } = {}) {
  let port = 0;
  // A free port first, then the server on it: createAdminServer never picks one by itself.
  await new Promise(resolve => { const probe = http.createServer().listen(0, "127.0.0.1", () => { port = probe.address().port; probe.close(resolve); }); });
  const server = admin.createAdminServer({ configDir, controller, port, now, setupCode: setupCode ?? undefined, onSetupCode, onStopStation });
  await server.start();
  t.after(() => server.close());
  const call = (method, route, { body, host = `127.0.0.1:${port}`, origin = `http://127.0.0.1:${port}`, cookie, csrf } = {}) => new Promise((resolve, reject) => {
    const headers = { Host: host };
    if (origin !== null) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers["X-CSRF-Token"] = csrf;
    const text = body === undefined ? "" : JSON.stringify(body);
    if (text) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = Buffer.byteLength(text); }
    const request = http.request({ host: "127.0.0.1", port, method, path: route, headers }, response => {
      let data = "";
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => {
        let json = null;
        try { json = JSON.parse(data); } catch { /* not JSON */ }
        resolve({ status: response.statusCode, headers: response.headers, json, text: data });
      });
    });
    request.on("error", reject);
    request.end(text);
  });
  const login = async pin => {
    const response = await call("POST", "/api/admin/login", { body: { pin } });
    const cookie = response.headers["set-cookie"]?.[0]?.split(";")[0];
    return { ...response, cookie, csrf: response.json?.csrf };
  };
  return { server, port, configDir, call, login };
}

test("the admin server only listens on loopback and checks Host and Origin", async t => {
  const env = await startAdmin(t);
  assert.equal(env.server.server.address().address, "127.0.0.1");
  assert.equal((await env.call("POST", "/api/admin/login", { body: { pin: PIN }, host: "evil.example" })).status, 403);
  assert.equal((await env.call("POST", "/api/admin/login", { body: { pin: PIN }, origin: "http://evil.example" })).status, 403);
  assert.equal((await env.call("POST", "/api/admin/login", { body: { pin: PIN }, origin: null })).status, 403);
  assert.equal((await env.call("GET", "/api/admin/state", { host: `evil.example:${env.port}` })).status, 403);
});

test("the port is checked and never replaced by another one", async t => {
  for (const port of [0, 4532, 4533, 70000, 1.5]) {
    assert.throws(() => admin.createAdminServer({ configDir: temp(t), controller: {}, port }), { code: "PORT_INVALID" });
  }
  const env = await startAdmin(t);
  const second = admin.createAdminServer({ configDir: temp(t), controller: {}, port: env.port });
  await assert.rejects(second.start(), { code: "EADDRINUSE" });
});

test("the first PIN needs the one-time code shown on the PC console", async t => {
  const shown = [];
  const env = await startAdmin(t, { setupCode: null, onSetupCode: code => shown.push(code) });
  assert.equal(shown.length, 1, "the code is given to the console once");
  const [code] = shown;
  assert.match(code, /^[0-9a-f]{12}$/);
  const setup = body => env.call("POST", "/api/admin/pin/setup", { body });
  const state = await env.call("GET", "/api/admin/state");
  assert.equal(state.json.pinSet, false);
  assert.ok(!state.text.includes(code), "no answer shows the code");
  for (const body of [{ pin: PIN }, { pin: PIN, code: "" }, { pin: PIN, code: 123 }, { pin: PIN, code: "0".repeat(12) }, { pin: PIN, code: `${code}0` }]) {
    const refused = await setup(body);
    assert.equal(refused.status, 403);
    assert.ok(!refused.text.includes(code));
  }
  assert.equal(admin.ADMIN_FILE && fs.existsSync(path.join(env.configDir, admin.ADMIN_FILE)), false, "no PIN was created");
  assert.equal((await setup({ pin: PIN, code })).status, 403, "five wrong codes burned it");
  assert.equal(shown.length, 2, "a new code is shown on the console");
  assert.notEqual(shown[1], code);
  assert.equal((await setup({ pin: PIN, code: shown[1] })).status, 200);
  assert.equal((await setup({ pin: "otra clave larga", code: shown[1] })).status, 409, "a used code is useless");
  assert.equal(await admin.verifyPin(env.configDir, PIN), true);
});

test("the setup code is not asked for once a PIN exists, and a PIN set elsewhere ends the code", async t => {
  const configDir = temp(t);
  const shown = [];
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir, setupCode: null, onSetupCode: code => shown.push(code) });
  assert.deepEqual(shown, [], "no code is generated when a PIN already exists");
  assert.equal((await env.call("POST", "/api/admin/pin/setup", { body: { pin: "otra clave larga" } })).status, 409);
});

test("the setup code is also written to a private file that follows the code's life", async t => {
  const shown = [];
  const env = await startAdmin(t, { setupCode: null, onSetupCode: code => shown.push(code) });
  const file = path.join(env.configDir, "admin-setup-code.txt");
  const read = () => fs.readFileSync(file, "utf8");
  assert.ok(read().startsWith(`${shown[0]}\n`));
  assert.ok(read().split("\n")[1].length > 10, "a Spanish line explains the file");
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const state = await env.call("GET", "/api/admin/state");
  assert.equal(state.json.setupFile, file, "the path is shown, not the code");
  assert.ok(!state.text.includes(shown[0]));
  const html = await env.call("GET", "/");
  assert.ok(!html.text.includes(shown[0]));
  const setup = body => env.call("POST", "/api/admin/pin/setup", { body });
  for (let i = 0; i < 5; i += 1) assert.ok(!(await setup({ pin: PIN, code: "0".repeat(12) })).text.includes(shown[0]));
  assert.equal(shown.length, 2);
  assert.ok(read().startsWith(`${shown[1]}\n`), "the burnt code's file is replaced");
  assert.ok(!read().includes(shown[0]));
  const created = await setup({ pin: PIN, code: shown[1] });
  assert.equal(created.status, 200);
  assert.ok(!created.text.includes(shown[1]));
  assert.equal(fs.existsSync(file), false, "deleted once the PIN exists");
  assert.equal((await env.call("GET", "/api/admin/state")).json.setupFile, undefined);
});

test("the setup code file is deleted when the admin server closes", async t => {
  const env = await startAdmin(t, { setupCode: null });
  const file = path.join(env.configDir, "admin-setup-code.txt");
  assert.equal(fs.existsSync(file), true);
  await env.server.close();
  assert.equal(fs.existsSync(file), false);
});

test("the first PIN accepts a setup code pasted with surrounding whitespace", async t => {
  const env = await startAdmin(t);
  const setup = await env.call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: `  ${SETUP_CODE}\n` } });
  assert.equal(setup.status, 200);
});

test("the first PIN is created once; changing it needs the current one", async t => {
  const env = await startAdmin(t);
  assert.equal((await env.call("GET", "/api/admin/state")).json.pinSet, false);
  assert.equal((await env.call("POST", "/api/admin/pin/setup", { body: { pin: "short", code: SETUP_CODE } })).status, 400);
  const setup = await env.call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: SETUP_CODE } });
  assert.equal(setup.status, 200);
  assert.equal((await env.call("POST", "/api/admin/pin/setup", { body: { pin: "otra clave larga", code: SETUP_CODE } })).status, 409);
  const stored = fs.readFileSync(path.join(env.configDir, admin.ADMIN_FILE), "utf8");
  assert.ok(!stored.includes(PIN), "only a hash is stored");
  const { cookie, csrf } = await env.login(PIN);
  assert.equal((await env.call("POST", "/api/admin/pin/change", { body: { current: "mala clave larga", pin: "nueva clave larga" }, cookie, csrf })).status, 401);
  assert.equal((await env.call("POST", "/api/admin/pin/change", { body: { current: PIN, pin: "nueva clave larga" }, cookie, csrf })).status, 200);
  assert.equal(await admin.verifyPin(env.configDir, "nueva clave larga"), true);
});

test("five wrong PINs lock the login for 15 minutes, also after a restart", async t => {
  let time = 1_000_000;
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir, now: () => time });
  for (let i = 0; i < 4; i += 1) assert.equal((await env.login("mala clave larga")).status, 401);
  assert.equal((await env.login("mala clave larga")).status, 429, "the fifth one locks");
  assert.equal((await env.login(PIN)).status, 429, "locked even with the right PIN");
  const restarted = await startAdmin(t, { configDir, now: () => time });
  assert.equal((await restarted.login(PIN)).status, 429);
  time += admin.LOCK_MS;
  assert.equal((await restarted.login(PIN)).status, 200);
});

test("the session is a 10-minute HttpOnly SameSite=Strict cookie with a separate CSRF key", async t => {
  let time = 5_000_000;
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir, now: () => time });
  const { headers, cookie, csrf } = await env.login(PIN);
  assert.match(headers["set-cookie"][0], /HttpOnly; SameSite=Strict; Path=\//);
  assert.equal(headers["cache-control"], "no-store");
  assert.equal((await env.call("POST", "/api/admin/operators", { body: { callsign: "EA5OPR" }, cookie })).status, 403, "no CSRF key");
  assert.equal((await env.call("POST", "/api/admin/operators", { body: { callsign: "EA5OPR" }, csrf })).status, 401, "no cookie");
  time += admin.SESSION_MS;
  assert.equal((await env.call("GET", "/api/admin/state", { cookie })).json.loggedIn, false);
});

test("the admin cookie and CSRF key are not client sessions", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const token = cookie.split("=")[1];
  for (const credential of [token, csrf]) assert.equal((await env.call("GET", "/api/state", { token: credential })).status, 401);
});

test("an invitation link appears only in the answer that creates it, and enrolment is confirmed by number", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const operator = await adm.call("POST", "/api/admin/operators", { body: { callsign: "EA5NEW" }, cookie, csrf });
  assert.equal(operator.status, 200);
  const invite = await adm.call("POST", "/api/admin/invites", { body: { operatorId: operator.json.id }, cookie, csrf });
  assert.equal(invite.status, 200);
  assert.equal(invite.headers["cache-control"], "no-store");
  assert.match(invite.json.link, /^radicodex-remote:\/\/pair\?v=2&host=127\.0\.0\.1&port=\d+#spki=[^&]+&agent=agt_[0-9a-f]{16}&invite=inv_[0-9a-f]{16}&code=[A-Za-z0-9_-]{22}$/);
  const qr = require("../remote-qr-vendor.cjs")(0, "M");
  qr.addData(invite.json.link);
  qr.make();
  assert.equal(invite.json.qr, qr.createDataURL(4, 16));
  assert.equal(invite.headers["cache-control"], "no-store");
  const code = invite.json.link.split("code=")[1];
  for (const route of ["/api/admin/access", "/api/admin/enrollments", "/api/admin/state"]) {
    assert.ok(!(await adm.call("GET", route, { cookie })).text.includes(code), `${route} shows the code`);
  }
  assert.deepEqual((await adm.call("GET", "/api/admin/enrollments", { cookie })).json, { pending: [] });
  assert.equal((await adm.call("POST", "/api/admin/enrollments/confirm", { body: { inviteId: invite.json.inviteId, number: "000000" }, cookie, csrf })).status, 400);
});

// End to end: the link made on the page is enough for a new device to enrol with the running agent, the
// administrator confirms it by number on the page, and the device then opens a session that can only listen.
test("an invitation made on the page enrols a device with the running agent, confirmed by number", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const operator = await adm.call("POST", "/api/admin/operators", { body: { callsign: "EA5E2E" }, cookie, csrf });
  const post = (name, body) => env.call("POST", `/api/v2/${name}`, { token: "", body });
  // The device only knows what the link says.
  const enrol = async () => {
    const { link, inviteId } = (await adm.call("POST", "/api/admin/invites", { body: { operatorId: operator.json.id }, cookie, csrf })).json;
    const url = new URL(link);
    const secret = new URLSearchParams(url.hash.slice(1));
    assert.deepEqual([url.searchParams.get("port"), secret.get("spki"), secret.get("agent"), secret.get("invite")],
      [String(env.agent.server.address().port), env.spki, env.agentId, inviteId]);
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const fields = { inviteId, publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url"), clientNonce: crypto.randomBytes(32).toString("base64url") };
    const message = enrollMessage({ agentId: secret.get("agent"), spki: secret.get("spki"), ...fields });
    const started = await post("enroll/start", {
      ...fields, label: "Movil de prueba",
      proof: crypto.createHmac("sha256", Buffer.from(secret.get("code"), "base64url")).update(`client\n${message}`).digest("base64url"),
      signature: crypto.sign("sha256", Buffer.from(message), privateKey).toString("base64url")
    });
    assert.equal(started.status, 200, started.text);
    const text = statusMessage({ inviteId, agentId: env.agentId, spki: env.spki, clientNonce: fields.clientNonce, serverNonce: started.json.serverNonce });
    const status = async () => (await post("enroll/status", { inviteId, signature: crypto.sign("sha256", Buffer.from(text), privateKey).toString("base64url") })).json;
    return { inviteId, code: secret.get("code"), number: started.json.number, privateKey, status };
  };

  // A wrong number on the page cancels the enrolment: the device has to start again with a new invitation.
  const first = await enrol();
  const wrong = first.number === "000000" ? "111111" : "000000";
  assert.notEqual((await adm.call("POST", "/api/admin/enrollments/confirm", { body: { inviteId: first.inviteId, number: wrong }, cookie, csrf })).status, 200);
  assert.deepEqual((await adm.call("GET", "/api/admin/enrollments", { cookie })).json, { pending: [] });
  assert.notEqual((await first.status()).state, "active");

  // The page lists it with the same number the device shows.
  const { inviteId, code, number, privateKey, status: readStatus } = await enrol();
  const pending = (await adm.call("GET", "/api/admin/enrollments", { cookie })).json.pending;
  assert.deepEqual(pending.map(p => [p.inviteId, p.number, p.label]), [[inviteId, number, "Movil de prueba"]]);
  assert.equal((await adm.call("POST", "/api/admin/enrollments/confirm", { body: { inviteId, number }, cookie, csrf })).status, 200);
  const status = await readStatus();
  assert.equal(status.state, "active");
  const { challenge } = (await post("session/challenge", { clientId: status.clientId })).json;
  const opened = await post("session", { challenge, clientId: status.clientId, signature: env.sign({ id: status.clientId, privateKey }, challenge) });
  assert.equal(opened.status, 200);
  // A new operator has no permission until the administrator gives one on the page.
  assert.equal((await env.call("GET", "/api/state", { token: opened.json.token })).status, 403);
  const station = (await adm.call("GET", "/api/admin/access", { cookie })).json.stations[0];
  assert.equal((await adm.call("POST", "/api/admin/permissions", { body: { operatorId: operator.json.id, stationId: station.id, permission: { listen: true, control: false, radios: station.radios } }, cookie, csrf })).status, 200);
  const state = await env.call("GET", "/api/state", { token: opened.json.token });
  assert.equal(state.status, 200, state.text);
  // Receive only: the new operator cannot key the radio.
  assert.notEqual((await env.call("POST", "/api/ptt", { token: opened.json.token, body: { on: true } })).status, 200);
  const listed = (await adm.call("GET", "/api/admin/operators", { cookie })).json;
  assert.ok(JSON.stringify(listed).includes(status.clientId) || JSON.stringify((await adm.call("GET", "/api/admin/access", { cookie })).json).includes(status.clientId));
  for (const secretPart of [code, first.code, opened.json.token]) assert.ok(!env.logs.join("\n").includes(secretPart));
});

// Review H2: phase 1 is receive only, so the API refuses any permission to transmit, not only the page.
test("the permissions route refuses transmit, reserve and power in phase 1", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const before = JSON.stringify(env.agent.store.data());
  for (const extra of [{ transmit: true }, { transmit: false }, { reserve: true }, { maxPowerW: 5 }]) {
    const reply = await adm.call("POST", "/api/admin/permissions", { body: { operatorId: env.a.operatorId, stationId: env.station.id, permission: { listen: true, radios: ["main"], ...extra } }, cookie, csrf });
    assert.deepEqual([reply.status, reply.json.code], [400, "RECEIVE_ONLY"]);
  }
  assert.equal((await adm.call("POST", "/api/admin/permissions", { body: { operatorId: env.a.operatorId, stationId: env.station.id, permission: null }, cookie, csrf })).status, 400);
  assert.equal(JSON.stringify(env.agent.store.data()), before);
});

// Phase 2b: the admin registers a new radio id; it has no permissions until the admin grants them.
test("the add-radio route needs a session and CSRF, rejects bad bodies and duplicates, and registers the radio", async t => {
  const env = await startV2({});
  t.after(() => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const route = "/api/admin/radios/add";
  const body = { stationId: env.station.id, radioId: "md9600" };
  assert.equal((await adm.call("POST", route, { body, csrf })).status, 401, "no cookie");
  assert.equal((await adm.call("POST", route, { body, cookie })).status, 403, "no CSRF key");
  for (const bad of [{}, { stationId: env.station.id }, { ...body, extra: 1 }, { stationId: 5, radioId: "md9600" }, { stationId: env.station.id, radioId: "a b" }]) {
    assert.equal((await adm.call("POST", route, { body: bad, cookie, csrf })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await adm.call("POST", route, { body: { stationId: "sta_0000000000000000", radioId: "md9600" }, cookie, csrf })).status, 404);
  assert.deepEqual(env.agent.store.data().stations[0].radios, ["main"]);
  const added = await adm.call("POST", route, { body, cookie, csrf });
  assert.deepEqual([added.status, added.json], [200, { ok: true }]);
  const again = await adm.call("POST", route, { body, cookie, csrf });
  assert.deepEqual([again.status, again.json.code], [409, "RADIO_EXISTS"]);
  assert.deepEqual((await adm.call("GET", "/api/admin/access", { cookie })).json.stations[0].radios, ["main", "md9600"]);
  assert.equal(env.agent.store.permissionOf(env.a.id, env.station.id, "md9600"), null);
});

// Review H3: a reloaded page keeps working with the session it already has.
test("the state gives a valid session its CSRF key back, and nothing without a session", async t => {
  const adm = await startAdmin(t);
  await admin.setPin(adm.configDir, PIN);
  const { cookie, csrf } = await adm.login(PIN);
  const state = (await adm.call("GET", "/api/admin/state", { cookie })).json;
  assert.deepEqual([state.loggedIn, state.csrf], [true, csrf]);
  assert.equal((await adm.call("GET", "/api/admin/state")).json.csrf, undefined);
  assert.equal((await adm.call("GET", "/api/admin/state", { cookie: "radicodex_admin=forged" })).json.csrf, undefined);
  assert.equal((await adm.call("POST", "/api/admin/logout", { cookie, csrf: state.csrf })).status, 200);
  assert.equal((await adm.call("GET", "/api/admin/state", { cookie })).json.csrf, undefined);
});

// Review H5: what can be checked is checked before the station is stopped.
test("canStopStation follows the stop callback, and the stop route is closed without a session or CSRF", async t => {
  for (const [onStopStation, expected] of [[undefined, false], [() => {}, true]]) {
    const adm = await startAdmin(t, { onStopStation });
    await admin.setPin(adm.configDir, PIN);
    const { cookie, csrf } = await adm.login(PIN);
    assert.equal((await adm.call("GET", "/api/admin/state", { cookie })).json.canStopStation, expected);
    const body = { confirm: true };
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body })).status, 401);
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body, cookie })).status, 403);
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body: {}, cookie, csrf })).json.code, "STOP_INVALID");
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body: { confirm: "yes" }, cookie, csrf })).status, 400);
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body: { confirm: true, extra: 1 }, cookie, csrf })).status, 400);
    assert.equal((await adm.call("POST", "/api/admin/station/stop", { body: null, cookie, csrf })).status, 400);
  }
});

test("stopping the station answers 409 without a callback", async t => {
  const adm = await startAdmin(t);
  await admin.setPin(adm.configDir, PIN);
  const { cookie, csrf } = await adm.login(PIN);
  const stop = await adm.call("POST", "/api/admin/station/stop", { body: { confirm: true }, cookie, csrf });
  assert.deepEqual([stop.status, stop.json.code], [409, "STOP_UNAVAILABLE"]);
});

test("stopping the station answers 202 first and calls the callback once, after the response; its errors are swallowed", async t => {
  for (const failing of [false, true]) {
    const seen = [];
    let last = null;
    const adm = await startAdmin(t, { onStopStation: () => { seen.push(last.writableFinished); if (failing) throw new Error("boom"); } });
    adm.server.server.on("request", (request, response) => { last = response; });
    await admin.setPin(adm.configDir, PIN);
    const { cookie, csrf } = await adm.login(PIN);
    const stop = await adm.call("POST", "/api/admin/station/stop", { body: { confirm: true }, cookie, csrf });
    assert.deepEqual([stop.status, stop.json], [202, { stopping: true }]);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(seen, [true]);
    assert.equal((await adm.call("GET", "/api/admin/state", { cookie })).status, 200, "the server keeps answering");
  }
});

// Review H5: what can be checked is checked before the station is stopped.
test("a refused activation leaves the station running", async t => {
  const configDir = temp(t);
  fs.writeFileSync(path.join(configDir, "remote-agent.json"), JSON.stringify({ txEnabled: false }));
  const calls = [];
  const adm = await startAdmin(t, { configDir, controller: { status: () => ({ running: true }), stop: async () => { calls.push("stop"); } } });
  await admin.setPin(configDir, PIN);
  const { cookie, csrf } = await adm.login(PIN);
  const good = { password: "correct horse battery", agentName: "A", callsign: "EA5TST", stationName: "Casa", timeZone: "Europe/Madrid", lanInterface: "eth0" };
  for (const body of [{ ...good, password: "short" }, { ...good, callsign: "x" }, { ...good, lanInterface: "" }, { ...good, timeZone: "Europe/Madird" },
    { ...good, stationName: "" }, { ...good, agentName: "" }, { ...good, agentName: undefined }]) {
    assert.equal((await adm.call("POST", "/api/admin/activate", { body, cookie, csrf })).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.equal(JSON.parse(fs.readFileSync(path.join(configDir, "remote-agent.json"), "utf8")).accessMode, undefined, "nothing was activated");
});

// Review H6: the PIN hash runs off the event loop, and parallel attempts cannot share one failure count.
test("PIN checks do not hold the event loop, and parallel wrong PINs still lock the login", async t => {
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  // A timer cannot tell this reliably on a busy CI runner, so the synchronous scrypt is made to fail instead.
  const real = crypto.scryptSync;
  crypto.scryptSync = () => assert.fail("synchronous scrypt in the admin server");
  t.after(() => { crypto.scryptSync = real; });
  assert.equal(await admin.verifyPin(configDir, PIN), true);
  const results = await Promise.all(Array.from({ length: 5 }, () => admin.checkPin(configDir, "otra clave mala")));
  crypto.scryptSync = real;
  assert.equal(results.filter(result => result.lockedUntil > 0).length, 1);
  assert.equal((await admin.checkPin(configDir, PIN)).ok, false, "five parallel wrong PINs lock it");
});

// Second review of H6: a backup made from the page while the agent runs also keeps scrypt off the event loop.
test("a backup from the page does not use the synchronous scrypt", async t => {
  const configDir = temp(t);
  fs.writeFileSync(path.join(configDir, "remote-agent.json"), JSON.stringify({ txEnabled: false }));
  const adm = await startAdmin(t, { configDir });
  await admin.setPin(configDir, PIN);
  const { cookie, csrf } = await adm.login(PIN);
  const real = crypto.scryptSync;
  crypto.scryptSync = () => assert.fail("synchronous scrypt in the admin server");
  t.after(() => { crypto.scryptSync = real; });
  const reply = await adm.call("POST", "/api/admin/backup", { body: { password: "correct horse battery" }, cookie, csrf });
  crypto.scryptSync = real;
  assert.equal(reply.status, 200, reply.text);
  assert.ok(fs.existsSync(path.join(configDir, reply.json.file)));
});

test("administration has no route that controls a radio or a device", async t => {
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir });
  const { cookie, csrf } = await env.login(PIN);
  for (const route of ["/api/cmd", "/api/admin/cmd", "/api/rotor", "/api/devices/cmd", "/api/heartbeat", "/api/admin/ptt", "/api/remote/start"]) {
    assert.equal((await env.call("POST", route, { body: { cmd: "ptt", value: true }, cookie, csrf })).status, 404, route);
  }
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-admin.cjs"), "utf8");
  assert.doesNotMatch(source, /"POST \/api\/(?:cmd|rotor|devices|heartbeat)/);
  assert.doesNotMatch(source, /controller\.start\(/, "the page never starts the agent by itself");
});

test("activation from the page stops the agent first, does not start it, and leaves TX off", async t => {
  const configDir = temp(t);
  fs.writeFileSync(path.join(configDir, "remote-agent.json"), JSON.stringify({ token: "b".repeat(48), txEnabled: true }));
  await admin.setPin(configDir, PIN);
  const calls = [];
  const controller = { status: () => ({ running: true, config: { radio: "yaesu-ftx-1" } }), stop: async () => { calls.push("stop"); }, start: async () => { calls.push("start"); } };
  const env = await startAdmin(t, { configDir, controller });
  const { cookie, csrf } = await env.login(PIN);
  const body = { password: "copia de seguridad 1", agentName: "Agente", callsign: "EA5TST", stationName: "Casa", timeZone: "Europe/Madrid", lanInterface: "eth0" };
  const response = await env.call("POST", "/api/admin/activate", { body, cookie, csrf });
  assert.equal(response.status, 200, response.text);
  assert.deepEqual(calls, ["stop"]);
  const config = JSON.parse(fs.readFileSync(path.join(configDir, "remote-agent.json"), "utf8"));
  assert.equal(config.accessMode, "v2");
  assert.equal(config.txEnabled, false);
  assert.deepEqual(createAccessStore({ dir: configDir }).data().stations[0].radios, ["yaesu-ftx-1"]);
  assert.ok(response.json.backupFile.endsWith(".radicodex-backup"));
  assert.equal((await env.call("POST", "/api/admin/activate", { body, cookie, csrf })).status, 409);
});

// ---- how the page is opened ----
const { handleRemoteApi, parseHeadlessArgs } = require("../remote-station.cjs");
const { parseArgs, askHidden } = require("../remote-agent.cjs");

async function localApi(t, { allowAdmin, host = "127.0.0.1:8080", origin = "http://127.0.0.1:8080" }) {
  const calls = [];
  const controller = { adminStart: async () => { calls.push("admin"); return { url: "http://127.0.0.1:8789/" }; } };
  const server = http.createServer((request, response) => handleRemoteApi(controller, request, response, new URL(request.url, "http://127.0.0.1"), { allowAdmin }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const status = await new Promise((resolve, reject) => {
    const request = http.request({ host: "127.0.0.1", port: server.address().port, method: "POST", path: "/api/remote/admin/start", headers: { Host: host, Origin: origin, "Content-Type": "application/json" } }, response => { response.resume(); resolve(response.statusCode); });
    request.on("error", reject);
    request.end("{}");
  });
  return { status, calls };
}

test("the admin button route exists only on this PC's own server and checks Host and Origin", async t => {
  assert.deepEqual(await localApi(t, { allowAdmin: false }), { status: 404, calls: [] }, "the LAN setup server has no such route");
  assert.deepEqual(await localApi(t, { allowAdmin: true }), { status: 200, calls: ["admin"] });
  assert.equal((await localApi(t, { allowAdmin: true, host: "192.168.1.5:8080", origin: "http://192.168.1.5:8080" })).status, 403);
  assert.equal((await localApi(t, { allowAdmin: true, origin: "http://evil.example" })).status, 403);
});

test("the old mode opens administration only with --admin; passwords are never arguments", async () => {
  assert.equal(parseHeadlessArgs(["--headless"]).admin, false);
  assert.equal(parseHeadlessArgs(["--headless", "--admin"]).admin, true);
  assert.equal(parseArgs(["--restore-access", "copia.radicodex-backup"]).restoreAccess, "copia.radicodex-backup");
  assert.equal(parseArgs(["--leave-access", "antigua.radicodex-backup"]).leaveAccess, "antigua.radicodex-backup");
  for (const flag of ["--password", "--backup-password", "--pin"]) assert.throws(() => parseArgs([flag, "secret value 123"]));
  await assert.rejects(askHidden("x", { input: { isTTY: false }, output: { write() {} } }), /consola/);
});
