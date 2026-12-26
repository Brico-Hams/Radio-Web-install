"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { scanText, scanPaths } = require("../scripts/check-secrets.cjs");

const SCRIPT = path.join(__dirname, "..", "scripts", "check-secrets.cjs");
const kinds = (r) => r.map((x) => x.kind);

test("clean text yields no findings", () => {
  assert.deepEqual(scanText("hello\nBearer short\nnothing here\n", { name: "a.txt" }), []);
});

test("private PEM key header is detected with name and line", () => {
  const text = "x\n-----BEGIN " + "PRIVATE KEY-----\nabc\n";
  assert.deepEqual(scanText(text, { name: "k.pem" }), [{ name: "k.pem", line: 2, kind: "pem-private-key" }]);
  assert.deepEqual(kinds(scanText("-----BEGIN EC " + "PRIVATE KEY-----", { name: "n" })), ["pem-private-key"]);
});

test("public PEM blocks are not flagged", () => {
  assert.deepEqual(scanText("-----BEGIN PUBLIC KEY-----\n-----BEGIN CERTIFICATE-----", { name: "n" }), []);
});

test("pair link with fragment is detected, without fragment it is not", () => {
  assert.deepEqual(kinds(scanText("radicodex-remote://pair?h=1#t=abcdef", { name: "n" })), ["pair-link"]);
  assert.deepEqual(scanText("radicodex-remote://pair?h=1", { name: "n" }), []);
});

test("Bearer tokens longer than 20 characters are detected", () => {
  assert.deepEqual(kinds(scanText("Authorization: Bearer " + "A".repeat(21), { name: "n" })), ["bearer-token"]);
  assert.deepEqual(scanText("Authorization: Bearer " + "A".repeat(20), { name: "n" }), []);
});

test("tokens of the services this project uses and key containers are detected", t => {
  for (const [value, kind] of [["ghp_" + "a1".repeat(18), "github-token"], ["GOCSPX-" + "a".repeat(28), "google-client-secret"], ["rbuapp_" + "a1".repeat(12), "repeaterbook-token"]]) {
    assert.deepEqual(kinds(scanText(`x = "${value}"`, { name: "n" })), [kind]);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keys-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "cert.pfx"), Buffer.from([0, 1, 2]));
  assert.deepEqual(scanPaths([dir], { root: dir }), [{ name: "cert.pfx", line: 0, kind: "key-file" }]);
});

test("registered secret values are detected and never echoed", () => {
  const secret = "s3cr3t-value-for-test";
  const r = scanText("log line " + secret, { name: "n", secrets: [secret, "ab"] });
  assert.deepEqual(r, [{ name: "n", line: 1, kind: "registered-secret" }]);
  assert.ok(!JSON.stringify(r).includes(secret));
  assert.deepEqual(scanText("log line ab", { name: "n", secrets: ["ab"] }), []);
});

test("data markers of the association are detected", () => {
  assert.deepEqual(kinds(scanText("REMER" + "-DATA: x", { name: "n" })), ["remer-marker"]);
  assert.deepEqual(scanText("the REMER association", { name: "n" }), []);
});

test("an SPKI fingerprint is not a secret", () => {
  const spki = "sha256/" + "Zm9vYmFy".repeat(5) + "AAAA=";
  const hex = "a".repeat(64);
  assert.deepEqual(scanText(`spki ${spki}\nfp ${hex}\n`, { name: "n" }), []);
});

test("inline allow marker needs a reason", () => {
  const link = "radicodex-remote://pair?h=1#t=EJEMPLO";
  assert.deepEqual(scanText(`${link} secrets-scan: allow example link`, { name: "n" }), []);
  assert.deepEqual(kinds(scanText(`${link} secrets-scan: allow`, { name: "n" })), ["pair-link"]);
});

test("allowlist entries require a reason and match by path and pattern", () => {
  const line = "radicodex-remote://pair?h=1#t=EJEMPLO";
  const ok = [{ path: "doc.md", pattern: "EJEMPLO", reason: "example" }];
  assert.deepEqual(scanText(line, { name: "doc.md", allowlist: ok }), []);
  assert.equal(scanText(line, { name: "other.md", allowlist: ok }).length, 1);
  assert.throws(() => scanText(line, { name: "doc.md", allowlist: [{ path: "doc.md", pattern: "x" }] }), /reason/);
  const byLine = [{ path: "doc.md", line: 2, reason: "example" }];
  assert.equal(scanText("\n" + line, { name: "doc.md", allowlist: byLine }).length, 0);
  assert.equal(scanText(line, { name: "doc.md", allowlist: byLine }).length, 1);
});

test("scanPaths skips excluded directories and binary files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secscan-"));
  try {
    const bad = "-----BEGIN " + "PRIVATE KEY-----\n";
    fs.mkdirSync(path.join(dir, "node_modules"));
    fs.writeFileSync(path.join(dir, "node_modules", "x.txt"), bad);
    fs.writeFileSync(path.join(dir, "bin.dat"), Buffer.concat([Buffer.from([0]), Buffer.from(bad)]));
    fs.writeFileSync(path.join(dir, "img.png"), bad);
    fs.writeFileSync(path.join(dir, "bad.txt"), bad);
    const r = scanPaths([dir], { root: dir, allowlist: [] });
    assert.deepEqual(r, [{ name: "bad.txt", line: 1, kind: "pem-private-key" }]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI exits 1 on findings, prints name:line:kind only, 0 when clean", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secscan-"));
  try {
    const f = path.join(dir, "a.txt");
    fs.writeFileSync(f, "Bearer " + "Q".repeat(30) + "\n");
    const bad = spawnSync(process.execPath, [SCRIPT, f], { encoding: "utf8", timeout: 20000 });
    assert.equal(bad.status, 1);
    assert.ok(!(bad.stdout + bad.stderr).includes("Q".repeat(30)));
    assert.match(bad.stdout + bad.stderr, /:1:bearer-token/);
    fs.writeFileSync(f, "clean\n");
    const good = spawnSync(process.execPath, [SCRIPT, f], { encoding: "utf8", timeout: 20000 });
    assert.equal(good.status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the repository itself is clean", () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", timeout: 120000, cwd: path.join(__dirname, "..") });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
