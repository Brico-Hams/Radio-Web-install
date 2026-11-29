"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const C = require("../bricohams-test-catalog.js");

const h = c => c.repeat(64);
function sample() {
  return {
    format: "bricohams-test-catalog", version: 1,
    firmwares: [
      { id: "fw-cand", radios: ["UV-K1"], state: "CANDIDATA - NO FLASHEAR", flashable: false, signed: false, apps_mode: "overlay", app_firmware_id: "p1", files: [{ path: "a/fw.bin", sha256: h("a"), role: "firmware" }] },
      { id: "fw-ready", radios: ["UV-K1"], state: "READY", flashable: true, signed: true, apps_mode: "overlay", app_firmware_id: "p1", files: [{ path: "a/ready.bin", sha256: h("b"), role: "firmware" }] },
      { id: "fw-none", radios: ["UV-K1"], state: "READY", flashable: true, signed: true, apps_mode: "none", files: [{ path: "a/none.bin", sha256: h("c"), role: "firmware" }] }
    ],
    apps: [
      { id: "rx@p1", class: "rx-only", tx_capable: false, radios: ["UV-K1"], firmware_ids: ["fw-cand", "fw-ready"], path: "a/rx.app", sha256: h("d") },
      { id: "tx@p1", class: "tx-capable", tx_capable: true, radios: ["UV-K1"], firmware_ids: ["fw-ready"], path: "a/tx.app", sha256: h("e") }
    ]
  };
}

test("validation rejects duplicates, unsafe paths, restricted apps and unsigned flashable entries", () => {
  assert.ok(C.validateTestCatalog(sample()));
  for (const mutate of [
    c => c.apps.push({ ...c.apps[0] }),
    c => c.firmwares.push({ ...c.firmwares[0], id: "x" }),
    c => { c.firmwares[0].files[0].path = "../x.bin"; },
    c => { c.firmwares[0].files[0].path = "C:/x.bin"; },
    c => { c.firmwares[0].files[0].path = "a\\x.bin"; },
    c => { c.apps[0].class = "restricted"; c.apps[0].tx_capable = false; },
    c => { c.firmwares[1].signed = false; },
    c => { c.apps[0].firmware_ids = ["nope"]; },
    c => { c.apps[1].tx_capable = false; }
  ]) {
    const c = sample();
    mutate(c);
    assert.throws(() => C.validateTestCatalog(c));
  }
});

test("a version string alone never identifies a firmware; unknown pairs are refused", () => {
  const c = sample();
  assert.equal(C.identifyFirmware(c, { radio: "UV-K1", version: "v6.1.0" }), null);
  assert.equal(C.identifyFirmware(c, { radio: "UV-K5-V3", sha256: h("b") }), null);
  assert.equal(C.identifyFirmware(c, { radio: "UV-K1", sha256: h("b") }).id, "fw-ready");
  assert.equal(C.appsFor(c, { radio: "UV-K1", sha256: h("9") }).ok, false);
  assert.equal(C.canInstallApp(c, { radio: "UV-K1", sha256: h("9") }, "rx@p1").allowed, false);
});

test("CANDIDATA firmware offers no installable apps and flashing is always refused", () => {
  const c = sample();
  const r = C.appsFor(c, { radio: "UV-K1", firmwareId: "fw-cand" });
  assert.equal(r.ok, false);
  assert.equal(r.apps.length, 0);
  assert.match(r.warning, /TEST BUILD/);
  assert.equal(C.canInstallApp(c, { radio: "UV-K1", firmwareId: "fw-cand" }, "rx@p1").allowed, false);
  assert.equal(C.canFlash(c, "fw-ready").allowed, false);
});

test("TX-capable apps are hidden until explicit opt-in; incompatible and loader-less firmware refused", () => {
  const c = sample();
  const d = { radio: "UV-K1", firmwareId: "fw-ready" };
  const hidden = C.appsFor(c, d);
  assert.deepEqual(hidden.apps.map(a => a.id), ["rx@p1"]);
  assert.equal(hidden.hiddenTx, 1);
  assert.equal(C.canInstallApp(c, d, "tx@p1").allowed, false);
  assert.equal(C.canInstallApp(c, d, "tx@p1", { allowTx: true }).allowed, true);
  assert.equal(C.canInstallApp(c, { radio: "UV-K1", firmwareId: "fw-none" }, "rx@p1").allowed, false);
  assert.equal(C.canInstallApp(c, d, "missing").allowed, false);
});

test("real release catalogue (when present) is valid, fully non-flashable and lists no installable app", () => {
  const file = process.env.BH_CATALOG || "C:/HamRadio/_releases/2026-11-28/catalogo.json";
  if (!fs.existsSync(file)) return;
  const c = C.validateTestCatalog(JSON.parse(fs.readFileSync(file, "utf8")));
  assert.ok(c.firmwares.length > 0 && c.firmwares.every(f => f.flashable === false && f.signed === false));
  const det = c.firmwares.find(f => f.apps_mode === "overlay");
  const r = C.appsFor(c, { radio: det.radios[0], sha256: det.files[0].sha256 });
  assert.equal(r.ok, false);
  assert.equal(C.downloadEntries(c).length, c.firmwares.filter(f => f.files.length).length);
});
