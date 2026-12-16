"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ota = require("../ota-updater.cjs");

const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rc-ota-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const app = (dir, version) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ version }));
  for (const name of ["server.cjs", "remote-station.cjs", "ota-updater.cjs"]) fs.writeFileSync(path.join(dir, name), "");
  return dir;
};

test("a pending version gets three starts; then it is marked bad and the previous app starts again", t => {
  const state = temp(t);
  const packaged = app(path.join(state, "pkg"), "1.0.0");
  app(path.join(state, "versions", "v1.1.0"), "1.1.0");
  fs.writeFileSync(path.join(state, "state.json"), JSON.stringify({ pending: "v1.1.0", attempts: 0 }));
  for (let start = 1; start <= ota.MAX_ATTEMPTS; start += 1) assert.equal(ota.chooseApp(state, packaged), path.join(state, "versions", "v1.1.0"));
  assert.equal(ota.chooseApp(state, packaged), packaged);
  assert.deepEqual(ota.readState(state).bad, ["v1.1.0"]);
  assert.equal(ota.readState(state).pending, null);
});

test("a healthy pending version becomes current, older copies are pruned, a newer reinstalled package wins", t => {
  const state = temp(t);
  const packaged = app(path.join(state, "pkg"), "1.0.0");
  for (const v of ["1.1.0", "1.2.0", "0.9.0"]) app(path.join(state, "versions", `v${v}`), v);
  fs.writeFileSync(path.join(state, "state.json"), JSON.stringify({ current: "v1.1.0", pending: "v1.2.0", attempts: 1 }));
  assert.equal(ota.markHealthy(state, "1.1.0"), false, "only the pending version can be confirmed");
  assert.equal(ota.markHealthy(state, "1.2.0"), true);
  assert.deepEqual(fs.readdirSync(path.join(state, "versions")).sort(), ["v1.1.0", "v1.2.0"]);
  assert.equal(ota.chooseApp(state, packaged), path.join(state, "versions", "v1.2.0"));
  app(packaged, "2.0.0");
  assert.equal(ota.chooseApp(state, packaged), packaged);
});

function release(t, { version, tamper = false }) {
  const dir = temp(t);
  const src = app(path.join(dir, "src"), version);
  const tarball = path.join(dir, ota.ASSET);
  execFileSync(ota.TAR, ["-czf", tarball, "-C", src, "."]);
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const bytes = fs.readFileSync(tarball);
  const sums = `${crypto.createHash("sha256").update(bytes).digest("hex")}  ${ota.ASSET}\n`;
  const files = {
    [ota.ASSET]: tamper ? Buffer.concat([bytes, Buffer.from("x")]) : bytes,
    [`${ota.ASSET}.sig`]: crypto.sign(null, bytes, privateKey).toString("base64"),
    SHA256SUMS: sums, "SHA256SUMS.sig": crypto.sign(null, Buffer.from(sums), privateKey).toString("base64")
  };
  const url = name => `https://github.com/Brico-Hams/Radio-Web-install/releases/download/v${version}/${name}`;
  return {
    publicKeyHex: publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"),
    fetchJson: async () => ({ tag_name: `v${version}`, assets: Object.keys(files).map(name => ({ name, browser_download_url: url(name) })) }),
    fetchBytes: async address => { const data = files[decodeURIComponent(address.split("/").pop())]; return new Uint8Array(Buffer.from(data)).buffer; }
  };
}

test("a signed release is downloaded, verified and unpacked as the pending version", async t => {
  const state = temp(t);
  const signed = release(t, { version: "1.3.0" });
  const result = await ota.stageUpdate({ stateDir: state, currentVersion: "1.0.0", ...signed });
  assert.deepEqual(result, { status: "staged", version: "v1.3.0" });
  assert.equal(JSON.parse(fs.readFileSync(path.join(state, "versions", "v1.3.0", "package.json"), "utf8")).version, "1.3.0");
  assert.equal(ota.readState(state).pending, "v1.3.0");
  assert.deepEqual(fs.readdirSync(path.join(state, "downloads")), [], "the downloaded archive is removed");
});

test("a release whose bytes do not match the signature is never unpacked", async t => {
  const state = temp(t);
  await assert.rejects(ota.stageUpdate({ stateDir: state, currentVersion: "1.0.0", ...release(t, { version: "1.3.0", tamper: true }) }), /SHA-256/);
  assert.equal(fs.existsSync(path.join(state, "versions")), false);
  assert.equal(ota.readState(state).pending, null);
});

test("sign-release signs every release file in the format the OTA verifier accepts", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, ota.ASSET), "app bytes");
  fs.writeFileSync(path.join(dir, "radicodex-v1.0.0-amd64.deb"), "deb bytes");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  assert.deepEqual(require("../scripts/sign-release.cjs").signRelease(dir, privateKey), ["radicodex-app.tar.gz", "radicodex-v1.0.0-amd64.deb"]);
  const read = name => fs.readFileSync(path.join(dir, name), "utf8");
  const verdict = await require("../firmware-signature.js").verifyFirmware(ota.ASSET, new Uint8Array(fs.readFileSync(path.join(dir, ota.ASSET))),
    { sumsText: read("SHA256SUMS"), sumsSig: read("SHA256SUMS.sig"), fileSig: read(`${ota.ASSET}.sig`) },
    { publicKeyHex: publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex") });
  assert.equal(verdict.status, "verified");
});
