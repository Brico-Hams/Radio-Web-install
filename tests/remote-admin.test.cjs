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

// node:test runs t.after hooks first-in-first-out and skips the rest when one throws, so a
// folder removed before its server closed left the server open and the file never exited.
const cleanups = new WeakMap();
function onCleanup(t, fn) {
  let stack = cleanups.get(t);
  if (!stack) {
    stack = [];
    cleanups.set(t, stack);
    t.after(async () => {
      let failure;
      for (const step of stack.reverse()) { try { await step(); } catch (error) { failure ??= error; } }
      if (failure) throw failure;
    });
  }
  stack.push(fn);
}

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-admin-"));
  onCleanup(t, () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

async function startAdmin(t, { configDir, controller = { status: () => ({ running: false }), stop: async () => {} }, now, setupCode = SETUP_CODE, onSetupCode, onStopStation, oidcEnv, oidcFetch } = {}) {
  const owned = configDir === undefined;
  configDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-admin-"));
  let port = 0;
  // A free port first, then the server on it: createAdminServer never picks one by itself.
  await new Promise(resolve => { const probe = http.createServer().listen(0, "127.0.0.1", () => { port = probe.address().port; probe.close(resolve); }); });
  const server = admin.createAdminServer({ configDir, controller, port, now, setupCode: setupCode ?? undefined, onSetupCode, onStopStation, oidcEnv, oidcFetch });
  await server.start();
  onCleanup(t, async () => {
    await server.close();
    if (owned) fs.rmSync(configDir, { recursive: true, force: true, maxRetries: 5 });
  });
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
  assert.equal((await env.call("POST", "/api/admin/login", {
    body: { pin: PIN }, host: `localhost:${env.port}`, origin: `http://127.0.0.1:${env.port}`
  })).status, 403);
  assert.equal((await env.call("GET", "/api/admin/state", { host: `evil.example:${env.port}` })).status, 403);
});

test("radio audio discovery requires the local admin session and returns RX inputs only", async t => {
  const configDir = temp(t);
  fs.writeFileSync(path.join(configDir, "remote-agent.json"), JSON.stringify({ accessMode: "v2" }));
  let probes = 0;
  const env = await startAdmin(t, { configDir, controller: {
    status: () => ({ running: false }),
    devices: async () => { probes++; return { inputs: ["USB Audio CODEC"], outputs: ["Speakers"] }; }
  } });
  const route = "/api/admin/radio-audio-devices";
  assert.equal((await env.call("GET", route)).status, 401);
  assert.equal(probes, 0);
  assert.equal((await env.call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: SETUP_CODE } })).status, 200);
  const { cookie } = await env.login(PIN);
  const reply = await env.call("GET", route, { cookie });
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.json, { inputs: ["USB Audio CODEC"] });
  assert.equal(probes, 1);
});

test("local CAT probe is authenticated, uses CSRF, and accepts only a port", async t => {
  const configDir = temp(t);
  fs.writeFileSync(path.join(configDir, "remote-agent.json"), JSON.stringify({ accessMode: "v2" }));
  const calls = [];
  const env = await startAdmin(t, { configDir, controller: {
    status: () => ({ running: false }),
    probeLocalCat: async port => { calls.push(port); return { frequencyHz: 14074000, mode: "USB", ptt: false }; }
  } });
  const route = "/api/admin/radio-probe-local";
  assert.equal((await env.call("POST", route, { body: { port: 4534 } })).status, 401);
  await env.call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: SETUP_CODE } });
  const { cookie, csrf } = await env.login(PIN);
  assert.equal((await env.call("POST", route, { cookie, body: { port: 4534 } })).status, 403);
  assert.equal((await env.call("POST", route, { cookie, csrf, body: { host: "192.168.1.50", port: 4534 } })).status, 400);
  assert.deepEqual(calls, []);
  const reply = await env.call("POST", route, { cookie, csrf, body: { port: 4534 } });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.frequencyHz, 14074000);
  assert.deepEqual(calls, [4534]);
});

test("local administrators have named sessions, revocation and secret-free audit records", async t => {
  const env = await startAdmin(t);
  const body = { login: "operator-admin", password: "A private password for testing" };
  await env.call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: SETUP_CODE } });
  const { cookie, csrf } = await env.login(PIN);
  const create = await env.call("POST", "/api/admin/local/accounts", { cookie, csrf, body });
  assert.equal(create.status, 201);
  assert.equal((await env.call("POST", "/api/admin/local/login", { body: { ...body, password: "wrong but long enough" } })).status, 401);
  const login = await env.call("POST", "/api/admin/local/login", { body });
  assert.equal(login.status, 200);
  const named = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  assert.equal((await env.call("GET", "/api/admin/state", named)).json.manageLocalAccounts, false);
  assert.equal((await env.call("POST", "/api/admin/local/accounts", { ...named, body })).status, 403);
  assert.equal((await env.call("POST", "/api/admin/local/revoke", { cookie, csrf, body: { login: body.login } })).status, 200);
  assert.equal((await env.call("GET", "/api/admin/state", named)).json.loggedIn, false);
  assert.equal((await env.call("POST", "/api/admin/local/login", { body })).status, 401);
  await env.server.close();
  const auditDir = path.join(env.configDir, "audit");
  const audit = fs.readdirSync(auditDir).map(name => fs.readFileSync(path.join(auditDir, name), "utf8")).join("");
  const events = audit.trim().split("\n").map(JSON.parse);
  assert.ok(events.some(event => event.action === "POST /api/admin/local/login" && event.actor === create.json.id && event.status === 200));
  assert.ok(events.some(event => event.action === "POST /api/admin/local/login" && event.status === 401));
  assert.ok(events.some(event => event.action === "POST /api/admin/local/revoke" && event.actor === "local-pin" && event.target === create.json.id));
  for (const secret of [body.login, body.password, PIN, SETUP_CODE, csrf, named.cookie]) assert.ok(!audit.includes(secret));
});

test("Google and Microsoft OIDC link to an existing account and require signed, browser-bound callbacks", async t => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const tenant = "9188040d-6c67-4c5b-b112-36a304b66dad";
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  let authorization;
  let exchanges = 0;
  let fail = null;
  const env = await startAdmin(t, {
    oidcEnv: { RADICODEX_GOOGLE_CLIENT_ID: "google-test", RADICODEX_GOOGLE_CLIENT_SECRET: "test-secret", RADICODEX_MICROSOFT_CLIENT_ID: "microsoft-test" },
    oidcFetch: async (url, options) => {
      if (url.endsWith("/certs") || url.endsWith("/keys")) return Response.json({ keys: [jwk] });
      if (fail) return fail();
      exchanges++;
      const form = options.body;
      assert.equal(form.get("redirect_uri"), authorization.searchParams.get("redirect_uri"));
      assert.equal(crypto.createHash("sha256").update(form.get("code_verifier")).digest("base64url"), authorization.searchParams.get("code_challenge"));
      const microsoft = url.includes("microsoftonline");
      assert.equal(form.get("client_secret"), microsoft ? null : "test-secret");
      const issued = Math.floor(Date.now() / 1000);
      const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
      const data = encode({ alg: "RS256", kid: jwk.kid }) + "." + encode({
        iss: microsoft ? `https://login.microsoftonline.com/${tenant}/v2.0` : "https://accounts.google.com",
        aud: form.get("client_id"), nonce: form.get("code") === "bad-nonce" ? "wrong" : authorization.searchParams.get("nonce"),
        sub: "stable-provider-subject", email: form.get("code") === "odd-email" ? "<b>x" : "owner@example.com", tid: microsoft ? tenant : undefined, iat: issued, exp: issued + 300
      });
      return Response.json({ id_token: data + "." + crypto.sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url") });
    }
  });
  const host = `localhost:${env.port}`;
  const origin = `http://${host}`;
  const setup = await env.call("POST", "/api/admin/pin/setup", { host, origin, body: { pin: PIN, code: SETUP_CODE } });
  const owner = { cookie: setup.headers["set-cookie"][0].split(";")[0], csrf: setup.json.csrf };
  const username = "federated-admin";
  assert.equal((await env.call("POST", "/api/admin/local/accounts", {
    host, origin, ...owner, body: { login: username, password: "A private federated password" }
  })).status, 201);
  assert.equal((await env.call("POST", "/api/admin/oidc/start", {
    host, origin, cookie: owner.cookie, body: { provider: "google", login: username }
  })).status, 403);
  // What stopped a sign-in is explained, and linking under a new name creates that administrator only if it succeeds.
  const attempt = async (login, extra = "&code=good") => {
    const reply = await env.call("POST", "/api/admin/oidc/start", { host, origin, ...(login ? owner : {}), body: { provider: "google", ...(login ? { login } : {}) } });
    if (reply.status !== 200) return reply;
    authorization = new URL(reply.json.url);
    return env.call("GET", `/api/admin/oidc/callback?state=${authorization.searchParams.get("state")}${extra}`, { host, origin, cookie: reply.headers["set-cookie"][0].split(";")[0] });
  };
  const admins = () => { const db = new (require("node:sqlite").DatabaseSync)(path.join(env.configDir, "remote-identities.sqlite")); try { return db.prepare("SELECT login FROM local_admin ORDER BY login").all().map(row => row.login); } finally { db.close(); } };
  for (const login of [null, "yo", "a/b/c", "<b>x</b>"]) assert.equal((await env.call("POST", "/api/admin/oidc/start", { host, origin, ...owner, body: { provider: "google", login } })).json.code, "LINK_LOGIN_INVALID");
  assert.match((await attempt(null)).text, /todavía no está vinculada/);
  assert.match((await attempt("ea5xyz", "&error=access_denied")).text, /se canceló/);
  fail = () => Response.json({ error: "invalid_client" }, { status: 401 });
  const refused = await attempt("ea5xyz");
  assert.match(refused.text, /Revisa en Ajustes el ID y el secreto/);
  assert.ok(!refused.text.includes("invalid_client"));
  fail = () => { throw new TypeError("fetch failed"); };
  assert.match((await attempt("ea5xyz")).text, /No se pudo conectar/);
  fail = null;
  assert.deepEqual(admins(), [username]);
  assert.equal((await attempt(" EA5XYZ@example.com ")).headers.location, "/?oidc=linked");
  assert.deepEqual(admins(), ["ea5xyz", username]);
  assert.deepEqual((await env.call("GET", "/api/admin/state", { host })).json.oidcProviders, ["google"]);
  assert.equal((await attempt(null)).headers.location, "/?oidc=signed-in");
  assert.match((await attempt("another")).text, /ya tienen un vínculo/);
  assert.deepEqual(admins(), ["ea5xyz", username], "a refused link leaves no administrator behind");
  assert.equal((await env.call("POST", "/api/admin/local/revoke", { host, origin, ...owner, body: { login: "ea5xyz" } })).status, 200);
  assert.match((await attempt(null)).text, /todavía no está vinculada/);
  assert.equal((await attempt("ea5xyz")).json.code, "LINK_LOGIN_REVOKED");
  { const db = new (require("node:sqlite").DatabaseSync)(path.join(env.configDir, "remote-identities.sqlite")); db.exec("DELETE FROM federated_admin"); db.close(); }
  assert.equal((await attempt("Área Técnica")).headers.location, "/?oidc=linked");
  { const db = new (require("node:sqlite").DatabaseSync)(path.join(env.configDir, "remote-identities.sqlite")); db.exec("DELETE FROM federated_admin"); db.close(); }
  assert.equal((await env.call("POST", "/api/admin/oidc/start", { host, origin, ...owner, body: { provider: "google", login: " " } })).status, 200, "an empty box uses the default name");
  assert.deepEqual(admins(), ["area-tecnica", "ea5xyz", username]);
  { const db = new (require("node:sqlite").DatabaseSync)(path.join(env.configDir, "remote-identities.sqlite")); db.exec("DELETE FROM federated_admin"); db.close(); }
  const federatedCookies = [];
  for (const provider of ["google", "microsoft"]) {
    const begin = async link => {
      const reply = await env.call("POST", "/api/admin/oidc/start", {
        host, origin, ...(link ? owner : {}), body: { provider, ...(link ? { login: username } : {}) }
      });
      assert.equal(reply.status, 200);
      authorization = new URL(reply.json.url);
      assert.equal(authorization.searchParams.get("scope"), "openid email");
      const flowCookie = reply.headers["set-cookie"][0].split(";")[0];
      return { cookie: flowCookie, callback: "/api/admin/oidc/callback?state=" + authorization.searchParams.get("state") };
    };
    const rejected = await begin(false);
    assert.equal((await env.call("GET", rejected.callback + "&code=good", { host, origin })).status, 401);
    assert.equal((await env.call("GET", rejected.callback + "&code=good", { host, origin, cookie: rejected.cookie })).status, 401);
    const malformed = await begin(true);
    assert.equal((await env.call("GET", malformed.callback + "&code=bad-nonce", { host, origin, cookie: malformed.cookie })).status, 401);
    const link = await begin(true);
    assert.equal((await env.call("GET", link.callback + "&code=good", { host, origin, cookie: link.cookie })).headers.location, "/?oidc=linked");
    const before = exchanges;
    assert.equal((await env.call("GET", link.callback + "&code=good", { host, origin, cookie: link.cookie })).status, 401);
    assert.equal(exchanges, before);
    const login = await begin(false);
    const signedIn = await env.call("GET", login.callback + "&code=good", { host, origin, cookie: login.cookie });
    assert.equal(signedIn.headers.location, "/?oidc=signed-in");
    const cookie = signedIn.headers["set-cookie"].find(value => value.startsWith("radicodex_admin=")).split(";")[0];
    federatedCookies.push(cookie);
    assert.equal((await env.call("GET", "/api/admin/state", { host, origin, cookie })).json.loggedIn, true);
  }
  // The owner sees who is behind each administrator; an administrator sees only their own accounts and changes nothing.
  const users = async cookie => (await env.call("GET", "/api/admin/users", { host, origin, cookie })).json;
  const seen = await users(owner.cookie);
  assert.equal(seen.owner, true);
  assert.deepEqual(seen.users.map(user => user.login), ["area-tecnica", username, "ea5xyz"]);
  const mine = seen.users.find(user => user.login === username);
  assert.ok(mine.enabled && mine.lastAt > 0);
  assert.deepEqual(mine.identities.map(({ provider, label }) => [provider, label]), [["google", "owner@example.com"], ["microsoft", "owner@example.com"]]);
  assert.ok(!JSON.stringify(seen).includes("stable-provider-subject"));
  const own = await users(federatedCookies[0]);
  assert.deepEqual([own.owner, own.users.map(user => user.login)], [false, [username]]);
  assert.equal((await env.call("GET", "/api/admin/users", { host, origin })).status, 401);
  const ownCsrf = (await env.call("GET", "/api/admin/state", { host, origin, cookie: federatedCookies[0] })).json.csrf;
  const manage = (route, body, who = owner) => env.call("POST", `/api/admin/local/${route}`, { host, origin, ...who, body });
  for (const route of ["unlink", "restore", "revoke"]) {
    assert.equal((await manage(route, { login: username, provider: "google" }, { cookie: federatedCookies[0], csrf: ownCsrf })).status, 403);
  }
  // Unlinking closes the sessions and that account stops signing in; the other one still does.
  assert.equal((await manage("unlink", { login: username, provider: "google" })).status, 200);
  assert.equal((await manage("unlink", { login: username, provider: "google" })).json.code, "IDENTITY_MISSING");
  assert.equal((await env.call("GET", "/api/admin/state", { host, origin, cookie: federatedCookies[0] })).json.loggedIn, false);
  assert.match((await attempt(null)).text, /todavía no está vinculada/);
  // A provider that sends no usable address leaves the label empty until it does.
  assert.equal((await attempt(username, "&code=odd-email")).headers.location, "/?oidc=linked");
  const label = async () => (await users(owner.cookie)).users.find(user => user.login === username).identities[0].label;
  assert.equal(await label(), null);
  assert.equal((await attempt(null)).headers.location, "/?oidc=signed-in");
  assert.equal(await label(), "owner@example.com");
  assert.equal((await manage("revoke", { login: username })).status, 200);
  assert.match((await attempt(null)).text, /todavía no está vinculada/);
  assert.equal((await manage("restore", { login: username })).status, 200);
  assert.equal((await manage("restore", { login: "nobody" })).status, 404);
  assert.equal((await attempt(null)).headers.location, "/?oidc=signed-in");
  assert.equal((await manage("revoke", { login: username })).status, 200);
  for (const cookie of federatedCookies) {
    assert.equal((await env.call("GET", "/api/admin/state", { host, origin, cookie })).json.loggedIn, false);
  }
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
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const token = cookie.split("=")[1];
  for (const credential of [token, csrf]) assert.equal((await env.call("GET", "/api/state", { token: credential })).status, 401);
});

test("an invitation link appears only in the answer that creates it, and enrolment is confirmed by number", async t => {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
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
test("the agent serves the embedded operator client and keeps the local origin boundary", async t => {
  const env = await startAdmin(t);
  await admin.setPin(env.configDir, PIN);
  const { cookie } = await env.login(PIN);
  const root = await env.call("GET", "/");
  assert.match(root.headers["content-security-policy"], /frame-src 'self'/);
  assert.match(root.headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.equal(root.headers["x-frame-options"], "DENY");
  const host = `localhost:${env.port}`;
  const origin = `http://${host}`;
  const portal = await env.call("GET", "/remote-client.html", { host, origin, cookie });
  assert.equal(portal.status, 200);
  assert.match(portal.headers["content-security-policy"], /frame-ancestors 'self'/);
  assert.equal(portal.headers["x-frame-options"], undefined);
  const keyRoute = "/api/remote-client/key";
  assert.equal((await env.call("POST", keyRoute,   { host, origin: "https://example.net", cookie })).status, 403);
    const key = await env.call("POST", keyRoute, { host, origin, cookie });
  assert.match(key.json.key, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await env.call("GET", "/api/admin/access", { host, origin })).status, 401);
  assert.equal((await env.call("GET", "/api/firmware", { host, origin })).status, 404);
  const console = await env.call("GET", "/remote-client/agt_1234567890abcdef/", { host, origin, cookie });
  assert.equal(console.status, 200);
  assert.match(console.text, /remote-ui\.js/);
  assert.match(console.headers["content-security-policy"], /frame-ancestors 'self'/);
});

test("the embedded operator client and its key need an admin session even with a forged matching Origin", async t => {
  const env = await startAdmin(t);
  await admin.setPin(env.configDir, PIN);
  const host = `localhost:${env.port}`;
  const origin = `http://${host}`;
  for (const [method, route] of [["POST", "/api/remote-client/key"], ["GET", "/remote-client.html"], ["GET", "/remote-client-ui.js"], ["GET", "/remote-client/agt_1234567890abcdef/"]]) {
    const denied = await env.call(method, route, { host, origin });
    assert.equal(denied.status, 401, route);
    assert.equal(denied.json?.key, undefined);
  }
  const { cookie } = await env.login(PIN);
  assert.match((await env.call("POST", "/api/remote-client/key", { host, origin, cookie })).json.key, /^[A-Za-z0-9_-]{43}$/);
});

test("publishing HTTPS from the panel verifies the live certificate before pairing", async t => {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  let running = false;
  let starts = 0;
  const controller = {
    status: () => ({ running }),
    async start() { starts++; running = true; },
    access: () => running ? { address: env.agent.server.address(), spki: env.spki } : null
  };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const route = "/api/admin/station/https";
  assert.equal((await adm.call("GET", route)).status, 401);
  const { cookie, csrf } = await adm.login(PIN);
  assert.deepEqual((await adm.call("GET", route, { cookie })).json, { running: false, canStart: true });
  assert.equal((await adm.call("POST", route + "/start", { cookie })).status, 403);
  assert.equal((await adm.call("POST", route + "/check", { cookie, csrf })).status, 409);
  const started = await adm.call("POST", route + "/start", { cookie, csrf });
  assert.equal(started.status, 200);
  assert.equal(started.json.url, `https://127.0.0.1:${env.agent.server.address().port}/`);
  assert.equal(started.json.spki, env.spki);
  assert.equal((await adm.call("POST", route + "/start", { cookie, csrf })).status, 200);
  assert.equal(starts, 1);
  const report = await adm.call("POST", route + "/check", { cookie, csrf });
  assert.equal(report.status, 200);
  assert.match(report.json.protocol, /^TLSv1\.[23]$/);
  assert.ok(Date.parse(report.json.expiresAt) > Date.now());
  assert.equal(report.json.spki, env.spki);
});

test("an invitation made on the page enrols a device with the running agent, confirmed by number", async t => {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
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
  // The second one is a double click.
  for (let i = 0; i < 2; i++) assert.equal((await adm.call("POST", "/api/admin/enrollments/confirm", { body: { inviteId, number }, cookie, csrf })).status, 200);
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

// The page grants transmit, transmitRemote and maxPowerW; `reserve` is still refused, as is anything else the store rejects.
test("the permissions route grants transmit with maxPowerW and still refuses reserve", async t => {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address() }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const { cookie, csrf } = await adm.login(PIN);
  const operator = env.agent.store.addOperator({ callsign: "EA5TXX" }).id;
  const save = permission => adm.call("POST", "/api/admin/permissions", { body: { operatorId: operator, stationId: env.station.id, permission }, cookie, csrf });
  const stored = () => env.agent.store.data().operators.find(item => item.id === operator).permissions;
  const before = JSON.stringify(stored());
  for (const extra of [{ reserve: true }, { reserve: false }]) {
    const reply = await save({ listen: true, control: true, radios: ["main"], ...extra });
    assert.deepEqual([reply.status, reply.json.code], [400, "RESERVE_REFUSED"]);
  }
  assert.equal((await save({ listen: true, control: true, radios: ["main"], transmit: true, bands: ["40m"] })).status, 400, "transmit needs maxPowerW");
  assert.equal((await save({ listen: true, control: true, radios: ["main"], transmit: true, maxPowerW: 0, bands: ["40m"] })).status, 400);
  assert.equal((await save(null)).status, 400);
  assert.equal(JSON.stringify(stored()), before);
  const granted = await save({ listen: true, control: true, radios: ["main"], transmit: true, transmitRemote: true, maxPowerW: 5, bands: ["40m"] });
  assert.equal(granted.status, 200, granted.text);
  assert.deepEqual([stored()[0].transmit, stored()[0].transmitRemote, stored()[0].maxPowerW], [true, true, 5]);
  assert.equal((await save({ listen: true, control: true, radios: ["main"], transmit: true, maxPowerW: 5, bands: ["40m"] })).status, 200);
  assert.equal(stored()[0].transmitRemote, false, "transmitRemote is off unless granted");
});

// Phase 2b: the admin registers a new radio id; it has no permissions until the admin grants them.
test("the add-radio route needs a session and CSRF, rejects bad bodies and duplicates, and registers the radio", async t => {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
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

const TX_ROUTE = "/api/admin/radios/tx";

async function txPage(t, extra = {}, central = undefined) {
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address(), ...(central ? { central } : {}) }), ...extra };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const session = await adm.login(PIN);
  const send = (method, route, body) => adm.call(method, route, { body, cookie: session.cookie, csrf: session.csrf });
  return { env, adm, session, send, store: env.agent.store, stationId: env.station.id };
}

const allBoxes = { tot: true, interlock: true, noForwarding: true };

test("the TX route needs the admin session and CSRF, validates the body in Spanish, and enables TX with dated confirmations", async t => {
  const { env, adm, session, send, store, stationId } = await txPage(t);
  const body = { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: { tot: true, interlock: false, noForwarding: true } };
  assert.equal((await adm.call("POST", TX_ROUTE, { body, csrf: session.csrf })).status, 401, "no cookie");
  assert.equal((await adm.call("POST", TX_ROUTE, { body, cookie: session.cookie })).status, 403, "no CSRF key");
  assert.equal((await adm.call("GET", TX_ROUTE)).status, 401);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
  const refused = [
    [{ ...body, confirmations: { ...body.confirmations, tot: false } }, "TX_CONFIRMATIONS_MISSING"],
    [{ ...body, confirmations: { ...body.confirmations, noForwarding: false } }, "TX_CONFIRMATIONS_MISSING"],
    [{ ...body, ratedPowerW: undefined }, "TX_POWER_INVALID"],
    [{ ...body, ratedPowerW: 0 }, "TX_POWER_INVALID"],
    [{ ...body, ratedPowerW: 10_001 }, "TX_POWER_INVALID"],
    [{ ...body, ratedPowerW: "100" }, "TX_POWER_INVALID"],
    [{ ...body, confirmations: { tot: "yes", interlock: false, noForwarding: true } }, "TX_INVALID"],
    [{ ...body, confirmations: undefined }, "TX_INVALID"],
    [{ ...body, enabled: "yes" }, "TX_INVALID"],
    [{ ...body, extra: 1 }, "TX_INVALID"],
    [{ ...body, radioId: 5 }, "TX_INVALID"]
  ];
  for (const [bad, code] of refused) {
    const reply = await send("POST", TX_ROUTE, bad);
    assert.deepEqual([reply.status, reply.json.code], [400, code], JSON.stringify(bad));
    assert.match(reply.json.error, /[áéíóúñ¿.]|TX|potencia/i, "Spanish text");
    assert.doesNotMatch(reply.json.error, /^[A-Z_]+$/);
  }
  assert.equal((await send("POST", TX_ROUTE, { ...body, stationId: "sta_0000000000000000" })).status, 404);
  assert.equal((await send("POST", TX_ROUTE, { ...body, radioId: "nope" })).status, 404);
  assert.equal(store.radioTx(stationId, "main").enabled, false, "nothing was enabled by a refused request");

  const before = Date.now();
  const ok = await send("POST", TX_ROUTE, body);
  assert.deepEqual([ok.status, ok.json], [200, { ok: true }]);
  const tx = store.radioTx(stationId, "main");
  assert.equal(tx.enabled, true);
  assert.equal(tx.ratedPowerW, 100);
  assert.equal(tx.confirmations.interlock, null, "an unchecked box stays unconfirmed");
  for (const key of ["tot", "noForwarding"]) assert.ok(Date.parse(tx.confirmations[key]) >= before - 1000 && Date.parse(tx.confirmations[key]) <= Date.now() + 1000, key);
  assert.equal(env.agent.store.data().audit.some(entry => entry.event === "radio-tx"), true);
});

test("a radio with a known maximum output refuses a lower typed power; an unknown model accepts it", async t => {
  const known = { value: 100 };
  const { send, store, stationId } = await txPage(t, {}, { admin: { knownMaxPowerW: () => known.value } });
  const body = { stationId, radioId: "main", enabled: true, ratedPowerW: 10, confirmations: { tot: true, interlock: false, noForwarding: true } };
  const refused = await send("POST", TX_ROUTE, body);
  assert.deepEqual([refused.status, refused.json.code], [400, "TX_POWER_BELOW_MAX"]);
  assert.match(refused.json.error, /máxima/);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
  assert.equal((await send("POST", TX_ROUTE, { ...body, ratedPowerW: 100 })).status, 200);
  assert.equal((await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: false })).status, 200);
  known.value = null;
  assert.equal((await send("POST", TX_ROUTE, body)).status, 200, "unknown maximum keeps today's behaviour");
});

test("remote CW is a separate choice of each activation, only for a radio that can send it", async t => {
  const can = { value: true };
  const { send, store, stationId } = await txPage(t, {}, { admin: { cwSupported: () => can.value } });
  const body = { stationId, radioId: "main", enabled: true, ratedPowerW: 5, confirmations: { tot: true, interlock: false, noForwarding: true } };
  assert.equal((await send("POST", TX_ROUTE, { ...body, cw: "yes" })).json.code, "TX_INVALID");
  assert.equal((await send("POST", TX_ROUTE, { ...body, cw: true })).status, 200);
  assert.equal(store.radioTx(stationId, "main").cw, true);
  const listed = (await send("GET", TX_ROUTE)).json.radios[0];
  assert.deepEqual([listed.cwSupported, listed.tx.cw], [true, true]);
  // The panel leaves the choice out while it cannot show it (station stopped): what was saved stays.
  assert.equal((await send("POST", TX_ROUTE, { ...body, ratedPowerW: 6 })).status, 200);
  assert.deepEqual([store.radioTx(stationId, "main").ratedPowerW, store.radioTx(stationId, "main").cw], [6, true]);
  assert.equal((await send("POST", TX_ROUTE, { ...body, cw: false })).status, 200);
  assert.equal(Object.hasOwn(store.radioTx(stationId, "main"), "cw"), false);
  can.value = false;
  assert.equal((await send("POST", TX_ROUTE, { ...body, cw: true })).json.code, "TX_INVALID");
});

test("saving a connection without changes keeps TX on; a real change switches it off", async t => {
  const result = { value: { changed: false } };
  const { send, store, stationId } = await txPage(t, { configureAdminRadio: () => result.value });
  const save = () => send("POST", "/api/admin/radio-config", { stationId, radioId: "main", endpoint: "COM7" });
  const enable = () => send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: true, ratedPowerW: 5, confirmations: { tot: true, interlock: false, noForwarding: true } });
  await enable();
  assert.deepEqual((await save()).json, { ok: true, changed: false, restartRequired: false });
  assert.equal(store.radioTx(stationId, "main").enabled, true);
  for (const value of [{ changed: true }, undefined]) {
    await enable();
    result.value = value;
    assert.deepEqual((await save()).json, { ok: true, changed: true, restartRequired: true });
    assert.equal(store.radioTx(stationId, "main").enabled, false, "anything but a certain no-change");
  }
});

test("a grouped radio needs the interlock confirmation, and disabling switches TX off for the admin", async t => {
  const { send, store, stationId } = await txPage(t);
  assert.equal((await send("POST", "/api/admin/radios/add", { stationId, radioId: "second" })).status, 200);
  const body = { stationId, radioId: "main", enabled: true, ratedPowerW: 50, confirmations: { tot: true, interlock: false, noForwarding: true } };
  const refused = await send("POST", TX_ROUTE, body);
  assert.deepEqual([refused.status, refused.json.code], [400, "TX_INTERLOCK_REQUIRED"]);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
  assert.equal((await send("POST", TX_ROUTE, { ...body, confirmations: allBoxes })).status, 200);
  assert.equal(store.radioTx(stationId, "main").enabled, true);
  const off = await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: false });
  assert.deepEqual([off.status, off.json], [200, { ok: true }]);
  assert.deepEqual(store.radioTx(stationId, "main"), { enabled: false, ratedPowerW: null, confirmations: { tot: null, interlock: null, noForwarding: null } });
  assert.ok(store.data().audit.some(entry => entry.event === "tx-disabled"));
  assert.equal((await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: false, confirmations: allBoxes })).status, 400, "a disable request carries nothing else");
});

test("the TX list gives each radio's settings, with nobody transmitting when there is no central", async t => {
  const { adm, send, store, stationId } = await txPage(t);
  assert.equal((await adm.call("GET", TX_ROUTE)).status, 401);
  const idle = await send("GET", TX_ROUTE);
  assert.equal(idle.status, 200);
  assert.deepEqual(idle.json.radios, [{ stationId, radioId: "main", tx: store.radioTx(stationId, "main"), transmitting: null, blocked: false, cwSupported: false, resources: null, isolated: false }]);
  await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: { tot: true, interlock: true, noForwarding: true } });
  const enabled = (await send("GET", TX_ROUTE)).json.radios[0];
  assert.deepEqual([enabled.tx.enabled, enabled.tx.ratedPowerW], [true, 100]);
});

test("the TX list reports a blocked radio and its resources so the card can offer unlock and isolation", async t => {
  const central = { admin: { radios: () => [{ id: "main", blocked: true }], transmitting: () => null } };
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address(), central }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const session = await adm.login(PIN);
  env.agent.store.setRadioResources(env.station.id, "main", { resources: ["ant-1"], isolated: true });
  const radio = (await adm.call("GET", TX_ROUTE, { cookie: session.cookie, csrf: session.csrf })).json.radios[0];
  assert.deepEqual([radio.blocked, radio.resources, radio.isolated], [true, ["ant-1"], true]);
});

test("user actions slide the session up to an absolute maximum, background polls do not", async t => {
  let time = 5_000_000;
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir, now: () => time });
  const { cookie, csrf } = await env.login(PIN);
  const alive = async () => (await env.call("GET", "/api/admin/state", { cookie })).json.loggedIn;
  // A poll (GET of a data route) 9 minutes in leaves the original expiry, so the session ends at 10 minutes.
  time += 9 * 60_000;
  const poll = await env.call("GET", "/api/admin/radios", { cookie });
  assert.equal(poll.status, 409, "authenticated, no agent running");
  assert.equal(poll.headers["x-admin-session-expires"], undefined);
  assert.equal(poll.headers["set-cookie"], undefined);
  time += 61_000;
  assert.equal(await alive(), false, "the poll did not extend it");

  const second = await env.login(PIN);
  time += 9 * 60_000;
  const action = await env.call("POST", "/api/admin/operators", { cookie: second.cookie, csrf: second.csrf, body: { callsign: "EA5OPR" } });
  assert.ok(![401, 403].includes(action.status), "authenticated and CSRF-checked");
  assert.equal(action.headers["x-admin-session-expires"], String(admin.SESSION_MS / 1000));
  assert.match(action.headers["set-cookie"][0], new RegExp(`^radicodex_admin=${second.cookie.split("=")[1]}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${admin.SESSION_MS / 1000}$`));
  time += 9 * 60_000;
  assert.equal((await env.call("GET", "/api/admin/state", { cookie: second.cookie })).json.loggedIn, true, "the action renewed it");

  // Renewing by explicit refresh never goes beyond 60 minutes after login.
  const start = time - 18 * 60_000;
  for (let i = 0; i < 4; i++) { time += 8 * 60_000; assert.equal((await env.call("GET", "/api/admin/state", { cookie: second.cookie })).json.loggedIn, true); }
  time = start + 60 * 60_000 - 1000;
  const last = await env.call("GET", "/api/admin/state", { cookie: second.cookie });
  assert.equal(last.json.loggedIn, true);
  assert.equal(last.headers["x-admin-session-expires"], "1");
  time = start + 60 * 60_000 + 1;
  assert.equal((await env.call("GET", "/api/admin/state", { cookie: second.cookie })).json.loggedIn, false, "the PIN is needed again");
  assert.equal((await env.call("POST", "/api/admin/operators", { cookie: second.cookie, csrf: second.csrf, body: { callsign: "EA5OP2" } })).status, 401);
});

test("embedded-client requests slide the admin session, never past the absolute maximum", async t => {
  let time = 5_000_000;
  const configDir = temp(t);
  await admin.setPin(configDir, PIN);
  const env = await startAdmin(t, { configDir, now: () => time });
  const { cookie } = await env.login(PIN);
  const start = time;
  const host = "127.0.0.1:" + env.port;
  const alive = async () => (await env.call("GET", "/api/admin/state", { cookie })).json.loggedIn;
  // A heartbeat every 30 s through the embedded client keeps the session valid past 15 minutes.
  while (time < start + 15 * 60_000) {
    time += 30_000;
    const beat = await env.call("POST", "/remote-client/agt_1234567890abcdef/api/heartbeat", { cookie, host, origin: `http://${host}`, body: {} });
    assert.notEqual(beat.status, 401, "still logged in at " + (time - start));
  }
  assert.equal(await alive(), true);
  // ...and it ends at the absolute maximum regardless.
  while (time < start + 60 * 60_000 - 30_000) {
    time += 30_000;
    assert.notEqual((await env.call("POST", "/remote-client/agt_1234567890abcdef/api/heartbeat", { cookie, host, origin: `http://${host}`, body: {} })).status, 401);
  }
  time = start + 60 * 60_000 + 1;
  assert.equal((await env.call("POST", "/remote-client/agt_1234567890abcdef/api/heartbeat", { cookie, host, origin: `http://${host}`, body: {} })).status, 401);
});

test("remote transmission cannot be enabled on the SDR receiver", async t => {
  const { send, stationId } = await txPage(t, { adminRadioConfig: () => ({ profiles: [], connections: [{ id: "main", profile: "rtl-sdr" }] }) });
  const reply = await send("POST", "/api/admin/radios/tx", { stationId, radioId: "main", enabled: true, ratedPowerW: 1, confirmations: { tot: true, noForwarding: true } });
  assert.deepEqual([reply.status, reply.json.code], [409, "TX_RECEIVER"]);
});

test("only the owner's PIN session may install SDRangel, its driver, or close it", async t => {
  const calls = [];
  const sdrangel = { state: async () => ({ service: "off" }), enable: (...args) => { if (args[0] === "busy") throw Object.assign(new Error("x"), { code: "SDRANGEL_BUSY", status: 409 }); calls.push(["enable", ...args]); },
    installDriver: () => { calls.push(["driver"]); }, disable: async () => { calls.push(["disable"]); } };
  const { adm, session, send } = await txPage(t, {}, { admin: { sdrangel } });
  const route = "/api/admin/sdrangel";
  const good = { radio: "main", follow: true };
  assert.equal((await adm.call("GET", route)).status, 401);
  assert.equal((await adm.call("POST", `${route}/enable`, { body: good })).status, 401);
  assert.equal((await adm.call("POST", `${route}/enable`, { body: good, cookie: session.cookie })).status, 403, "no CSRF key");
  for (const bad of [{}, { radio: "main" }, { radio: 5, follow: true }, { radio: "main", follow: "yes" }, { ...good, extra: 1 }]) assert.equal((await send("POST", `${route}/enable`, bad)).status, 400);
  assert.equal((await send("POST", `${route}/driver`, { id: "x" })).status, 400);
  const account = { login: "operator-admin", password: "A private password for testing" };
  assert.equal((await send("POST", "/api/admin/local/accounts", account)).status, 201);
  const login = await adm.call("POST", "/api/admin/local/login", { body: account });
  const named = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  for (const [name, body] of [["enable", good], ["driver", {}], ["disable", {}]]) assert.equal((await adm.call("POST", `${route}/${name}`, { ...named, body })).status, 403);
  assert.deepEqual((await adm.call("GET", route, named)).json, { available: true, owner: false, service: "off" });
  assert.deepEqual(calls, []);
  assert.equal((await send("POST", `${route}/enable`, { ...good, radio: "busy" })).status, 409);
  assert.equal((await send("POST", `${route}/enable`, good)).status, 202);
  assert.equal((await send("POST", `${route}/driver`, {})).status, 202);
  assert.equal((await send("POST", `${route}/disable`, {})).status, 200);
  assert.deepEqual(calls, [["enable", "main", true], ["driver"], ["disable"]]);
});

test("the TX list reads who transmits from the central", async t => {
  const central = { admin: { radios: () => [], transmitting: radioId => (radioId === "main" ? { radioId: "main", operator: "EA5TST", entry: "relay", since: "2026-12-13T10:00:00.000Z" } : null) } };
  const env = await startV2({});
  onCleanup(t, () => env.cleanup());
  await admin.setPin(env.configDir, PIN);
  const controller = { status: () => ({ running: true }), stop: async () => {}, access: () => ({ auth: env.agent.auth, store: env.agent.store, spki: env.spki, agentId: env.agentId, address: env.agent.server.address(), central }) };
  const adm = await startAdmin(t, { configDir: env.configDir, controller });
  const session = await adm.login(PIN);
  const listed = await adm.call("GET", TX_ROUTE, { cookie: session.cookie, csrf: session.csrf });
  assert.deepEqual(listed.json.radios[0].transmitting, { radioId: "main", operator: "EA5TST", entry: "relay", since: "2026-12-13T10:00:00.000Z" });
});

test("changing a radio's configuration through the page switches its TX off", async t => {
  const configured = [];
  const { send, store, stationId } = await txPage(t, { configureAdminRadio: (body, commit) => { configured.push(body.radioId); commit(); } });
  await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: { tot: true, interlock: true, noForwarding: true } });
  assert.equal(store.radioTx(stationId, "main").enabled, true);
  const reply = await send("POST", "/api/admin/radio-config", { stationId, radioId: "main", endpoint: "COM7", baud: 38400 });
  assert.equal(reply.status, 200, reply.text);
  assert.deepEqual(configured, ["main"]);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
  assert.ok(store.data().audit.some(entry => entry.event === "tx-disabled"));
});

test("editing a radio's accessories switches its TX off", async t => {
  const configured = [];
  const { send, store, stationId } = await txPage(t, { configureAdminRadio: (body, commit) => { configured.push(body.accessories); commit(); } });
  await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: { tot: true, interlock: true, noForwarding: true } });
  const accessories = { antenna: { kind: "dynamic" }, tuner: { device: "yaesu-ftx1-atas" } };
  const reply = await send("POST", "/api/admin/radio-config", { stationId, radioId: "main", endpoint: "COM7", accessories });
  assert.equal(reply.status, 200, reply.text);
  assert.deepEqual(configured, [accessories]);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
});

test("a refused radio configuration leaves TX as it was", async t => {
  const { send, store, stationId } = await txPage(t, { configureAdminRadio: () => { throw Object.assign(new Error("bad"), { status: 400 }); } });
  await send("POST", TX_ROUTE, { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: { tot: true, interlock: true, noForwarding: true } });
  assert.equal((await send("POST", "/api/admin/radio-config", { stationId, radioId: "main", endpoint: "COM7" })).status, 400);
  assert.equal(store.radioTx(stationId, "main").enabled, true);
});

test("the TX route does not exist on the console server", async t => {
  const { env, store, stationId } = await txPage(t);
  const client = env.addClient({});
  const body = { stationId, radioId: "main", enabled: true, ratedPowerW: 100, confirmations: allBoxes };
  // Whatever the console answers for a route it does not have, this one gets the same answer and changes nothing.
  const missing = await env.call("POST", "/api/admin/radios/nothing", { token: client.token, body });
  assert.ok([403, 404].includes(missing.status), String(missing.status));
  for (const method of ["POST", "GET", "PUT"]) {
    const reply = await env.call(method, TX_ROUTE, { token: client.token, body: method === "GET" ? undefined : body });
    assert.equal(reply.status, method === "POST" ? missing.status : reply.status, method);
    assert.ok(reply.status === 403 || reply.status === 404, `${method} ${reply.status}`);
    assert.equal(reply.json?.ok, undefined, method);
  }
  assert.equal((await env.call("POST", TX_ROUTE, { token: null, body })).status === 200, false);
  assert.equal(store.radioTx(stationId, "main").enabled, false);
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-agent.cjs"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "remote-central.cjs"), "utf8");
  assert.doesNotMatch(source, /radios\/tx/);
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
  onCleanup(t, () => { crypto.scryptSync = real; });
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
  onCleanup(t, () => { crypto.scryptSync = real; });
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
  assert.equal((await env.call("POST", "/api/admin/station/https/start", { body: {}, cookie, csrf })).status, 409);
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
  onCleanup(t, () => new Promise(resolve => server.close(resolve)));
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
