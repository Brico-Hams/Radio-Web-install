"use strict";
// The owner's sign-in settings and the SAML answers a provider posts back, signed here by a provider made for the test.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { SignedXml } = require(require.resolve("xml-crypto", { paths: [path.dirname(require.resolve("@node-saml/node-saml"))] }));
const admin = require("../remote-admin.cjs");
const { createFederation, FEDERATION_FILE } = require("../remote-federation.cjs");

const PIN = "a-long-test-pin";
const SETUP_CODE = "test-setup-code-123456";
const ISSUER = "https://idp.example/entity";
const GUID_A = "10000000-0000-0000-0000-000000000000";
const LOGIN_URL = "https://idp.example/sso?app=1";

function certificate(privateKey, publicKey) {
  const der = (tag, ...parts) => {
    const body = Buffer.concat(parts);
    const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
    return Buffer.concat([Buffer.from([tag, ...size]), body]);
  };
  const algorithm = der(0x30, Buffer.from("06092a864886f70d01010b0500", "hex"));
  const name = der(0x30, der(0x31, der(0x30, Buffer.from("0603550403", "hex"), der(0x0c, Buffer.from("test idp")))));
  const time = text => der(0x17, Buffer.from(text));
  const body = der(0x30, der(0x02, Buffer.from([1])), algorithm, name, der(0x30, time("250101000000Z"), time("450101000000Z")), name,
    publicKey.export({ type: "spki", format: "der" }));
  const all = der(0x30, body, algorithm, der(0x03, Buffer.from([0]), crypto.sign("RSA-SHA256", body, privateKey)));
  return `-----BEGIN CERTIFICATE-----\n${all.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`;
}
const idp = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const CERT = certificate(idp.privateKey, idp.publicKey);

function answer({ requestId, acs, audience, issuer = ISSUER, user = "user-1", format = "persistent", key = idp.privateKey, sign = true, hash = "sha256", minutes = 0, edit = xml => xml }) {
  const at = offset => new Date(Date.now() + (minutes + offset) * 60_000).toISOString();
  const assertion = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_a${crypto.randomUUID()}" Version="2.0" IssueInstant="${at(0)}"><saml:Issuer>${issuer}</saml:Issuer>` +
    `<saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:2.0:nameid-format:${format}">${user}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">` +
    `<saml:SubjectConfirmationData InResponseTo="${requestId}" NotOnOrAfter="${at(5)}" Recipient="${acs}"/></saml:SubjectConfirmation></saml:Subject>` +
    `<saml:Conditions NotBefore="${at(-1)}" NotOnOrAfter="${at(5)}"><saml:AudienceRestriction><saml:Audience>${audience}</saml:Audience></saml:AudienceRestriction></saml:Conditions>` +
    `<saml:AuthnStatement AuthnInstant="${at(0)}"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement></saml:Assertion>`;
  let xml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_r${crypto.randomUUID()}" Version="2.0" IssueInstant="${at(0)}" Destination="${acs}" InResponseTo="${requestId}">` +
    `<saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${issuer}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${assertion}</samlp:Response>`;
  if (sign) {
    const signer = new SignedXml({
      privateKey: key.export({ type: "pkcs8", format: "pem" }), canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
      signatureAlgorithm: hash === "sha1" ? "http://www.w3.org/2000/09/xmldsig#rsa-sha1" : "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"
    });
    signer.addReference({
      xpath: "//*[local-name(.)='Assertion']", digestAlgorithm: hash === "sha1" ? "http://www.w3.org/2000/09/xmldsig#sha1" : "http://www.w3.org/2001/04/xmlenc#sha256",
      transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/2001/10/xml-exc-c14n#"]
    });
    signer.computeSignature(xml, { location: { reference: "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']", action: "after" } });
    xml = signer.getSignedXml();
  }
  return Buffer.from(edit(xml)).toString("base64");
}

async function start(t, oidcEnv = {}) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-federation-"));
  const port = await new Promise(resolve => { const probe = http.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
  const server = admin.createAdminServer({ configDir, controller: { status: () => ({ running: false }), stop: async () => {} }, port, setupCode: SETUP_CODE, oidcEnv });
  await server.start();
  t.after(async () => { await server.close(); fs.rmSync(configDir, { recursive: true, force: true }); });
  const host = `localhost:${port}`;
  const call = (method, route, { body, form, cookie, csrf, origin = `http://${host}`, at = host } = {}) => new Promise((resolve, reject) => {
    const text = form ? new URLSearchParams(form).toString() : body ? JSON.stringify(body) : "";
    const headers = { Host: at, "Content-Length": Buffer.byteLength(text), ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { "X-CSRF-Token": csrf } : {}) };
    const request = http.request({ host: "127.0.0.1", port, method, path: route, headers }, response => {
      let data = "";
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => { let json = null; try { json = JSON.parse(data); } catch { /* not JSON */ } resolve({ status: response.statusCode, headers: response.headers, json, text: data }); });
    });
    request.on("error", reject);
    request.end(text);
  });
  const setup = await call("POST", "/api/admin/pin/setup", { body: { pin: PIN, code: SETUP_CODE } });
  const owner = { cookie: setup.headers["set-cookie"][0].split(";")[0], csrf: setup.json.csrf };
  const save = body => call("POST", "/api/admin/federation", { ...owner, body });
  return { configDir, call, owner, save, host };
}

test("the owner saves, sees and removes a provider without ever getting the Google secret back", async t => {
  const env = await start(t);
  assert.equal((await env.call("GET", "/api/admin/federation")).status, 401);
  assert.equal((await env.call("POST", "/api/admin/federation", { cookie: env.owner.cookie, body: { provider: "google", clientId: "a", secret: "b" } })).status, 403);
  const saved = await env.save({ provider: "google", clientId: "id.apps.example", secret: "very-private-value" });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.google.secretSet, true);
  assert.ok(!saved.text.includes("very-private-value"));
  assert.deepEqual((await env.call("GET", "/api/admin/state", { cookie: env.owner.cookie })).json.oidcProviders, ["google"]);
  assert.deepEqual((await env.call("GET", "/api/admin/state")).json.oidcProviders, [], "no button to sign in before an account is linked");
  // An empty secret keeps the saved one, but never for another client.
  assert.equal((await env.save({ provider: "google", clientId: "id.apps.example", secret: "" })).status, 200);
  assert.equal((await env.save({ provider: "google", clientId: "other.apps.example", secret: "" })).json.code, "GOOGLE_INVALID");
  assert.ok(!fs.readFileSync(path.join(env.configDir, FEDERATION_FILE), "utf8").includes("very-private-value"));
  assert.equal((await env.save({ provider: "google" })).json.code, "GOOGLE_INVALID");
  assert.equal((await env.save({ provider: "microsoft", clientId: "not-a-guid" })).json.code, "MICROSOFT_INVALID");
  assert.equal((await env.save({ provider: "__proto__", clientId: "a" })).json.code, "FEDERATION_INVALID");
  assert.equal((await env.save({ provider: "google", remove: true })).json.google.source, null);
  assert.deepEqual((await env.call("GET", "/api/admin/state", { cookie: env.owner.cookie })).json.oidcProviders, []);
});

test("links last as long as the source of their identities", async t => {
  const { DatabaseSync } = require("node:sqlite");
  const env = await start(t, { RADICODEX_MICROSOFT_CLIENT_ID: GUID_A });
  await env.call("POST", "/api/admin/local/accounts", { ...env.owner, body: { login: "helper", password: "A private helper password" } });
  const database = run => { const db = new DatabaseSync(path.join(env.configDir, "remote-identities.sqlite")); try { return run(db); } finally { db.close(); } };
  const link = provider => database(db => db.prepare("INSERT INTO federated_admin (provider, subject, account_id) SELECT ?, 'subject', id FROM local_admin").run(provider));
  const links = provider => database(db => db.prepare("SELECT COUNT(*) AS n FROM federated_admin WHERE provider = ?").get(provider).n);
  link("microsoft");
  // The same application saved over the environment, and removed again: nothing changed for the linked account.
  assert.equal((await env.save({ provider: "microsoft", clientId: GUID_A })).status, 200);
  assert.equal((await env.save({ provider: "microsoft", remove: true })).json.microsoft.source, "env");
  assert.equal(links("microsoft"), 1);
  // Microsoft gives another application other subjects.
  await env.save({ provider: "microsoft", clientId: GUID_A.replace("1", "2") });
  assert.equal(links("microsoft"), 0);
  await env.save({ provider: "google", clientId: "one", secret: "secret" });
  link("google");
  await env.save({ provider: "google", clientId: "two", secret: "secret" });
  assert.equal(links("google"), 1);
  await env.save({ provider: "google", remove: true });
  assert.equal(links("google"), 0);
});

test("a Google entry whose key was lost shows its client and keeps its links until it is removed", async t => {
  const { DatabaseSync } = require("node:sqlite");
  const env = await start(t);
  await env.call("POST", "/api/admin/local/accounts", { ...env.owner, body: { login: "helper", password: "A private helper password" } });
  const database = run => { const db = new DatabaseSync(path.join(env.configDir, "remote-identities.sqlite")); try { return run(db); } finally { db.close(); } };
  const links = () => database(db => db.prepare("SELECT COUNT(*) AS n FROM federated_admin").get().n);
  const google = { provider: "google", clientId: "client", secret: "secret" };
  await env.save(google);
  database(db => db.prepare("INSERT INTO federated_admin (provider, subject, account_id) SELECT 'google', 'subject', id FROM local_admin").run());
  const lose = () => fs.rmSync(path.join(env.configDir, "relay.key"));
  lose();
  const { json } = await env.call("GET", "/api/admin/federation", env.owner);
  assert.deepEqual([json.google.locked, json.google.clientId], [true, "client"]);
  assert.equal((await env.save(google)).json.google.locked, false);
  assert.equal(links(), 1);
  lose();
  await env.save({ provider: "google", remove: true });
  assert.equal(links(), 0);
});

test("saving the relay does not undo a change made while the key is being opened", async t => {
  const env = await start(t);
  const { initAccessStore, createAccessStore } = require("../remote-access.cjs");
  initAccessStore({ dir: env.configDir, agentName: "Agent", station: { name: "Home", callsign: "EA1AAA", timeZone: "UTC", radioId: "main" } });
  const data = () => createAccessStore({ dir: env.configDir }).data();
  const relay = env.call("POST", "/api/admin/relay", { ...env.owner, body: { address: "relay.example.org:443", secret: "dummy-relay-secret-1234" } });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal((await env.call("POST", "/api/admin/radios/add", { ...env.owner, body: { stationId: data().stations[0].id, radioId: "second" } })).status, 200);
  assert.equal((await relay).status, 200);
  assert.deepEqual(data().stations[0].radios, ["main", "second"]);
});

test("a local administrator cannot read or change the sign-in settings", async t => {
  const env = await start(t);
  const account = { login: "helper", password: "A private helper password" };
  assert.equal((await env.call("POST", "/api/admin/local/accounts", { ...env.owner, body: account })).status, 201);
  const login = await env.call("POST", "/api/admin/local/login", { body: account });
  const helper = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  assert.equal((await env.call("GET", "/api/admin/federation", helper)).status, 403);
  assert.equal((await env.call("POST", "/api/admin/federation", { ...helper, body: { provider: "google", remove: true } })).status, 403);
});

test("SAML settings need https, an issuer and an RSA certificate, and a damaged file only disables the provider", async t => {
  const env = await start(t);
  const good = { provider: "saml", entryPoint: LOGIN_URL, idpIssuer: ISSUER, certificate: CERT };
  for (const [change, code] of [
    [{ entryPoint: "http://idp.example/sso" }, "SAML_URL_INVALID"], [{ entryPoint: "javascript:alert(1)" }, "SAML_URL_INVALID"],
    [{ idpIssuer: "" }, "SAML_ISSUER_INVALID"], [{ certificate: "nonsense" }, "SAML_CERTIFICATE_INVALID"], [{ extra: 1 }, "FEDERATION_INVALID"]
  ]) assert.equal((await env.save({ ...good, ...change })).json.code, code);
  const saved = await env.save({ ...good, certificate: CERT.replace(/-----[A-Z ]+-----/g, "") });
  assert.equal(saved.json.saml.fingerprint, new crypto.X509Certificate(CERT).fingerprint256);
  const file = path.join(env.configDir, FEDERATION_FILE);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...data, saml: { ...data.saml, certificate: "broken" } }));
  assert.deepEqual((await env.call("GET", "/api/admin/state")).json.oidcProviders, []);
  fs.writeFileSync(file, "{");
  assert.equal((await env.call("GET", "/api/admin/state")).status, 200);
  assert.deepEqual(Object.keys(createFederation({ configDir: env.configDir, port: 1, env: { RADICODEX_MICROSOFT_CLIENT_ID: "from-env" } }).settings()), ["microsoft"]);
});

test("SAML links and signs in only with a signed, fresh answer to this browser's own request", async t => {
  const env = await start(t);
  assert.equal((await env.save({ provider: "saml", entryPoint: LOGIN_URL, idpIssuer: ISSUER, certificate: CERT })).status, 200);
  assert.equal((await env.call("POST", "/api/admin/local/accounts", { ...env.owner, body: { login: "saml-admin", password: "A private federated password" } })).status, 201);
  const begin = async link => {
    const reply = await env.call("POST", "/api/admin/oidc/start", { ...(link ? env.owner : {}), body: { provider: "saml", ...(link ? { login: "saml-admin" } : {}) } });
    assert.equal(reply.status, 200);
    const url = new URL(reply.json.url);
    assert.equal(url.origin + url.pathname, "https://idp.example/sso");
    assert.equal(url.searchParams.get("app"), "1");
    const xml = zlib.inflateRawSync(Buffer.from(url.searchParams.get("SAMLRequest"), "base64")).toString();
    return {
      cookie: reply.headers["set-cookie"][0].split(";")[0], RelayState: url.searchParams.get("RelayState"),
      requestId: / ID="([^"]+)"/.exec(xml)[1], acs: `http://${env.host}/api/admin/saml/acs`, audience: `http://${env.host}/saml`
    };
  };
  // As a provider does it: a form posted from another site, without this site's cookies.
  const post = (flow, options = {}) => env.call("POST", "/api/admin/saml/acs", { origin: "https://idp.example", form: { RelayState: flow.RelayState, SAMLResponse: answer({ ...flow, ...options }) } });

  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  for (const [label, options] of Object.entries({
    unsigned: { sign: false }, "another key": { key: other }, "SHA-1": { hash: "sha1" }, "another request": { requestId: "_other" },
    "another audience": { audience: "https://other.example" }, "another issuer": { issuer: "https://evil.example" }, expired: { minutes: -30 },
    transient: { format: "transient" }, "changed after signing": { edit: xml => xml.replace(">user-1<", ">user-2<") },
    comment: { edit: xml => xml.replace(">user-1<", ">user<!-- -->-1<") }, DTD: { edit: xml => `<!DOCTYPE x>${xml}` },
    // Signature wrapping: a forged, unsigned assertion placed before the signed one.
    wrapped: { edit: xml => { const signed = /<saml:Assertion[\s\S]*<\/saml:Assertion>/.exec(xml)[0]; return xml.replace(signed, signed.replace(/<(\w+:)?Signature[\s\S]*<\/(\w+:)?Signature>/, "").replace(/ ID="[^"]+"/, ' ID="_forged"').replace(">user-1<", ">user-2<") + signed); } }
  })) {
    const flow = await begin(true);
    assert.equal((await post(flow, options)).status, 401, label);
    assert.equal((await post(flow)).status, 401, `${label}: the request is used up`);
  }

  const complete = async (link, options) => {
    const flow = await begin(link);
    const posted = await post(flow, options);
    assert.equal(posted.status, 303);
    assert.ok(!(posted.headers["set-cookie"] ?? []).some(value => value.startsWith("radicodex_admin=")));
    return { flow, finish: posted.headers.location };
  };
  // Without the cookie of the browser that asked, a valid answer opens nothing (login CSRF).
  const stolen = await complete(false);
  assert.equal((await env.call("GET", stolen.finish)).status, 401);
  const unlinked = await complete(false);
  assert.equal((await env.call("GET", unlinked.finish, { cookie: unlinked.flow.cookie })).status, 401);

  const linking = await complete(true);
  assert.equal((await env.call("GET", linking.finish, { cookie: linking.flow.cookie })).headers.location, "/?oidc=linked");
  assert.equal((await env.call("GET", linking.finish, { cookie: linking.flow.cookie })).status, 401);

  const signing = await complete(false);
  const signedIn = await env.call("GET", signing.finish, { cookie: signing.flow.cookie });
  assert.equal(signedIn.headers.location, "/?oidc=signed-in");
  const session = signedIn.headers["set-cookie"].find(value => value.startsWith("radicodex_admin=")).split(";")[0];
  assert.equal((await env.call("GET", "/api/admin/state", { cookie: session })).json.loggedIn, true);
  const stranger = await complete(false, { user: "user-2" });
  assert.equal((await env.call("GET", stranger.finish, { cookie: stranger.flow.cookie })).status, 401);

  // Answers built to be slow are refused at once: this process also runs the TX safety timers.
  const flood = async SAMLResponse => {
    const flow = await begin(false);
    const response = typeof SAMLResponse === "function" ? SAMLResponse(flow) : SAMLResponse;
    const started = performance.now();
    assert.equal((await env.call("POST", "/api/admin/saml/acs", { origin: "https://idp.example", form: { RelayState: flow.RelayState, SAMLResponse: response } })).status, 401);
    assert.ok(performance.now() - started < 1500);
  };
  await flood(`${" ".repeat(90_000)}!`);
  for (const filler of ["<a/>".repeat(8000), "<a/>".repeat(900), `<a ${Array.from({ length: 900 }, (_, i) => `b${i}="1"`).join(" ")}/>`]) {
    await flood(flow => answer({ ...flow, sign: false, edit: xml => xml.replace("</samlp:Response>", `${filler}</samlp:Response>`) }));
  }

  // Another issuer is another provider: the old link is gone, and a new one can be made.
  assert.equal((await env.save({ provider: "saml", entryPoint: LOGIN_URL, idpIssuer: "https://new.example", certificate: CERT })).status, 200);
  const moved = await complete(true, { issuer: "https://new.example" });
  assert.equal((await env.call("GET", moved.finish, { cookie: moved.flow.cookie })).headers.location, "/?oidc=linked");
});

test("el panel enlaza y sirve la guía de cuentas, sin enlaces muertos", async t => {
  const env = await start(t);
  const home = await env.call("GET", "/");
  assert.match(home.text, /href="ayuda-cuentas-panel\.html"/);
  for (const lang of ["", ".en", ".fr", ".de", ".it"]) {
    const guide = await env.call("GET", `/ayuda-cuentas-panel${lang}.html`);
    assert.equal(guide.status, 200);
    assert.match(guide.text, /http:\/\/localhost:8789\/api\/admin\/oidc\/callback/);
    assert.match(guide.text, /href="https:\/\/console\.cloud\.google\.com\/auth\/clients"/);
    const local = [...guide.text.matchAll(/(?:href|src)="([^"#:]+)(?:#[^"]*)?"/g)].map(match => match[1]);
    for (const file of new Set(local)) assert.equal((await env.call("GET", `/${file}`)).status, 200, file);
  }
  for (const file of ["/ayuda-no-existe.html", "/ayuda-..%2fremote-agent.html", "/index.html"]) {
    assert.equal((await env.call("GET", file)).status, 404, file);
  }
});
