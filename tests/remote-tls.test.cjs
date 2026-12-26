"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const tls = require("../remote-tls.cjs");

test("generated certificate is a valid self-signed X.509 for the shack", async () => {
  const { pem, key, cert } = tls.generate({ ips: ["192.168.1.50"] });
  const x509 = new crypto.X509Certificate(pem);
  assert.match(x509.subject, /CN=RadiCodex Remote Shack/);
  assert.match(x509.subjectAltName, /DNS:localhost/);
  assert.match(x509.subjectAltName, /IP Address:127\.0\.0\.1/);
  assert.match(x509.subjectAltName, /IP Address:192\.168\.1\.50/);
  assert.equal(x509.ca, false);
  assert.equal(x509.checkPrivateKey(crypto.createPrivateKey(key)), true);
  assert.equal(x509.verify(x509.publicKey), true);
  assert.equal(tls.fingerprint(pem), x509.fingerprint256);
  assert.match(tls.fingerprint(pem), /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.ok(Date.parse(x509.validTo) - Date.now() > 3000 * 86_400_000);

  const server = https.createServer({ key, cert }, (request, response) => response.end("ok"));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const body = await new Promise((resolve, reject) => {
      https.get({ host: "127.0.0.1", port: server.address().port, ca: pem, servername: "localhost" }, response => {
        let text = "";
        response.on("data", chunk => { text += chunk; });
        response.on("end", () => resolve(text));
      }).on("error", reject);
    });
    assert.equal(body, "ok");
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test("ensure reuses a valid stored identity and regenerates stale ones", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-tls-"));
  try {
    const first = tls.ensure(dir, { ips: ["10.0.0.2"] });
    assert.equal(first.regenerated, true);
    if (process.platform !== "win32") assert.equal(fs.statSync(first.file).mode & 0o777, 0o600);
    const second = tls.ensure(dir, { ips: ["10.0.0.2"] });
    assert.equal(second.regenerated, false);
    assert.equal(second.fingerprint, first.fingerprint);
    // A new LAN address, an expiring certificate or garbage all force a new identity.
    assert.equal(tls.ensure(dir, { ips: ["10.0.0.3"] }).regenerated, true);
    assert.equal(tls.ensure(dir, { ips: ["10.0.0.3"], now: Date.now() + 3640 * 86_400_000 }).regenerated, true);
    fs.writeFileSync(first.file, "garbage");
    assert.equal(tls.ensure(dir, { ips: ["10.0.0.3"] }).regenerated, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const DAY = 86_400_000;
const T0 = Date.parse("2026-01-01T00:00:00Z");
const IDENTITY = "remote-agent-identity.pem";
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-stable-"));
const leftovers = dir => fs.readdirSync(dir).filter(name => name !== IDENTITY);

test("stable identity keeps its key when the address or the date changes", () => {
  const dir = tmpDir();
  try {
    const a = tls.ensureStable(dir, { now: T0, ips: ["192.168.1.10"], create: true });
    const b = tls.ensureStable(dir, { now: T0, ips: ["192.168.1.99"] });
    const c = tls.ensureStable(dir, { now: T0 + 3640 * DAY, ips: ["192.168.1.99"] });
    assert.deepEqual([a.renewed, b.renewed, c.renewed], [false, true, true]);
    assert.deepEqual([b.spki, c.spki], [a.spki, a.spki]);
    assert.notEqual(tls.fingerprint(b.cert), tls.fingerprint(a.cert));
    assert.match(a.spki, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    assert.equal(tls.spkiPin(a.cert), a.spki);
    assert.equal(tls.ensureStable(dir, { now: T0 + 3640 * DAY, ips: ["192.168.1.99"] }).renewed, false);
    assert.deepEqual(leftovers(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing or damaged stable identity is never replaced", () => {
  const dir = tmpDir();
  const emptyDir = tmpDir();
  try {
    assert.throws(() => tls.ensureStable(emptyDir, {}), { code: "IDENTITY_MISSING" });
    assert.deepEqual(fs.readdirSync(emptyDir), []);
    fs.writeFileSync(path.join(dir, IDENTITY), "damaged");
    assert.throws(() => tls.ensureStable(dir, { create: true }), { code: "IDENTITY_DAMAGED" });
    assert.throws(() => tls.ensureStable(dir, {}), { code: "IDENTITY_DAMAGED" });
    assert.equal(fs.readFileSync(path.join(dir, IDENTITY), "utf8"), "damaged");
    assert.deepEqual(leftovers(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test("a stable identity with a foreign key, another curve or a mismatched certificate is damaged", () => {
  const dir = tmpDir();
  try {
    const file = path.join(dir, IDENTITY);
    const good = tls.generate({ ips: ["10.0.0.2"] });
    const other = tls.generate({ ips: ["10.0.0.2"] });
    const p384 = crypto.generateKeyPairSync("ec", { namedCurve: "secp384r1" }).privateKey.export({ type: "pkcs8", format: "pem" });
    const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
    for (const text of [`${good.key}${other.cert}`, `${p384}${good.cert}`, `${rsa}${good.cert}`, good.key, good.cert]) {
      fs.writeFileSync(file, text);
      assert.throws(() => tls.ensureStable(dir, { create: true, ips: ["10.0.0.2"] }), { code: "IDENTITY_DAMAGED" });
      assert.equal(fs.readFileSync(file, "utf8"), text);
    }
    // The error never leaks key material.
    fs.writeFileSync(file, `${good.key}${other.cert}`);
    assert.throws(() => tls.ensureStable(dir, {}), error => !error.message.includes("PRIVATE KEY"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a read error other than a missing file is not treated as a missing identity", () => {
  const dir = tmpDir();
  try {
    fs.mkdirSync(path.join(dir, IDENTITY));
    for (const create of [false, true]) {
      assert.throws(() => tls.ensureStable(dir, { create }), error => error.code !== "IDENTITY_MISSING" && error.code !== undefined);
    }
    assert.equal(fs.statSync(path.join(dir, IDENTITY)).isDirectory(), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("create never overwrites an existing identity, even when it appears during creation", () => {
  const dir = tmpDir();
  const racer = tmpDir();
  const realLink = fs.linkSync;
  const realCopy = fs.copyFileSync;
  try {
    const winner = tls.ensureStable(racer, { now: T0, ips: ["10.0.0.2"], create: true });
    const file = path.join(dir, IDENTITY);
    // Mock the call the current OS publishes with, so the same race is tested everywhere.
    fs.linkSync = (from, to) => {
      realCopy(path.join(racer, IDENTITY), to);
      return realLink(from, to);
    };
    fs.copyFileSync = (from, to, flags) => {
      realCopy(path.join(racer, IDENTITY), to);
      return realCopy(from, to, flags);
    };
    const raced = tls.ensureStable(dir, { now: T0, ips: ["10.0.0.2"], create: true });
    fs.linkSync = realLink;
    fs.copyFileSync = realCopy;
    assert.equal(raced.spki, winner.spki);
    assert.equal(raced.renewed, false);
    assert.equal(fs.readFileSync(file, "utf8"), fs.readFileSync(path.join(racer, IDENTITY), "utf8"));
    assert.deepEqual(leftovers(dir), []);
    const again = tls.ensureStable(dir, { now: T0, ips: ["10.0.0.2"], create: true });
    assert.equal(again.spki, winner.spki);
  } finally {
    fs.linkSync = realLink;
    fs.copyFileSync = realCopy;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(racer, { recursive: true, force: true });
  }
});

test("a failed renewal leaves the old identity intact and no temporary file", () => {
  const dir = tmpDir();
  const realRename = fs.renameSync;
  try {
    tls.ensureStable(dir, { now: T0, ips: ["10.0.0.2"], create: true });
    const before = fs.readFileSync(path.join(dir, IDENTITY), "utf8");
    fs.renameSync = () => { throw Object.assign(new Error("boom"), { code: "EIO" }); };
    assert.throws(() => tls.ensureStable(dir, { now: T0, ips: ["10.0.0.3"] }), { code: "EIO" });
    fs.renameSync = realRename;
    assert.equal(fs.readFileSync(path.join(dir, IDENTITY), "utf8"), before);
    assert.deepEqual(leftovers(dir), []);
  } finally {
    fs.renameSync = realRename;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
