"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCatalog, devicesFor, validateAccessories, normalizeAccessories, legacyAccessories } = require("../station-accessories.cjs");

const catalog = loadCatalog();

test("catalog filters devices by fits", () => {
  const ftx1 = devicesFor(catalog, "tuner", "yaesu-ftx-1").map(device => device.id);
  assert.ok(ftx1.includes("yaesu-ftx1-atas"));
  assert.ok(ftx1.includes("ldg-autotuners"), "external tuners fit any radio");
  assert.ok(!ftx1.includes("icom-ic7300-internal-atu"));
  const qmx = devicesFor(catalog, "tuner", "qrplabs-qmx").map(device => device.id);
  assert.ok(!qmx.includes("yaesu-ftx1-atas") && !qmx.includes("yaesu-ftx1-internal-atu"));
  assert.ok(devicesFor(catalog, "amplifier", "yaesu-ftx-1").some(device => device.id === "yaesu-spa1"));
  assert.ok(!devicesFor(catalog, "amplifier", "qrplabs-qmx").some(device => device.id === "yaesu-spa1"));
});

test("validateAccessories keeps known fields and refuses a device that does not fit the radio", () => {
  const value = validateAccessories({ antenna: { kind: "dynamic" }, tuner: { device: "yaesu-ftx1-atas", ratedPowerW: 100 }, amplifier: { device: "gemini-dx1200-hf1k", operateAllowed: false, outputW: 1000 } }, catalog, "yaesu-ftx-1");
  assert.deepEqual(value.antenna, { kind: "dynamic" });
  assert.equal(value.tuner.device, "yaesu-ftx1-atas");
  assert.equal(value.amplifier.outputW, 1000);
  assert.throws(() => validateAccessories({ tuner: { device: "yaesu-ftx1-atas" } }, catalog, "qrplabs-qmx"), /no encaja|not fit/i);
  assert.throws(() => validateAccessories({ tuner: { device: "gemini-dx1200-hf1k" } }, catalog, "yaesu-ftx-1"), /tipo|kind/i);
  assert.throws(() => validateAccessories({ antenna: { kind: "magic" } }, catalog, "yaesu-ftx-1"));
  assert.throws(() => validateAccessories({ rotor: "x" }, catalog, "yaesu-ftx-1"));
  assert.throws(() => validateAccessories({ amplifier: { outputW: 0 } }, catalog, "yaesu-ftx-1"));
});

test("old tunerKind atas migrates to the ATAS tuner and a dynamic antenna", () => {
  const migrated = legacyAccessories({ tunerKind: "atas", accessories: { amplifier: { operateAllowed: false }, tuner: {} } });
  assert.equal(migrated.tuner.device, "yaesu-ftx1-atas");
  assert.deepEqual(migrated.antenna, { kind: "dynamic" });
  const plain = legacyAccessories({ accessories: { tuner: { device: "yaesu-ftx1-internal-atu", ratedPowerW: 10 } } });
  assert.equal(plain.tuner.device, "yaesu-ftx1-internal-atu");
  assert.deepEqual(plain.antenna, { kind: "fixed" });
});

test("normalizeAccessories is lenient: bad fields are dropped, operate stays off unless true", () => {
  const value = normalizeAccessories({ amplifier: { device: "BAD ID", operateAllowed: "yes", port: 99999 }, antenna: { kind: "x" } });
  assert.equal(value.amplifier.device, undefined);
  assert.equal(value.amplifier.operateAllowed, false);
  assert.equal(value.amplifier.port, undefined);
  assert.deepEqual(value.antenna, { kind: "fixed" });
});

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const station = require("../remote-station.cjs");
const { parseRadioArgs } = require("../remote-radio-agent.cjs");

test("each radio keeps its own accessories in the station file; a device that does not fit is refused", t => {
  const stationCatalog = require("../remote-catalog.cjs").loadCatalog();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-accessories-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const controller = station.createController({ configDir: dir, station: { running: true }, catalog: stationCatalog });
  const ftx1 = { radioId: "ftx-1", profile: "yaesu-ftx-1", transport: "usb", endpoint: "COM7" };
  const atas = { antenna: { kind: "dynamic" }, tuner: { device: "yaesu-ftx1-atas" } };
  controller.configureAdminRadio({ ...ftx1, accessories: atas }, () => {});
  assert.throws(() => controller.configureAdminRadio({ radioId: "qmx", profile: "qrplabs-qmx", transport: "usb", endpoint: "COM5", accessories: atas }, () => {}), /no encaja/);
  // An edit that does not mention the accessories keeps them.
  controller.configureAdminRadio({ ...ftx1, endpoint: "COM8" }, () => {});
  const saved = station.loadStationConfig(dir, stationCatalog).radios.find(radio => radio.id === "ftx-1");
  assert.equal(saved.path, "COM8");
  assert.equal(saved.accessories.tuner.device, "yaesu-ftx1-atas");
  assert.deepEqual(saved.accessories.antenna, { kind: "dynamic" });
});

test("the radio agent takes its accessories from the central's argument and refuses a broken one", () => {
  const base = ["--radio-id", "ftx-1", "--config-dir", os.tmpdir(), "--rigctld-port", "4600"];
  const parsed = parseRadioArgs([...base, "--accessories", JSON.stringify({ tuner: { device: "yaesu-ftx1-atas" } })]);
  assert.equal(parsed.accessories.tuner.device, "yaesu-ftx1-atas");
  assert.throws(() => parseRadioArgs([...base, "--accessories", "{not json"]), /accessories/);
  assert.throws(() => parseRadioArgs([...base, "--accessories", "[1]"]), /accessories/);
  assert.equal(parseRadioArgs(base).accessories, undefined);
});
