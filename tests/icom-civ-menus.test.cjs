"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const radioSettings = require("../radio-settings.cjs");
const { parse, check } = require("../scripts/build-icom-civ-menus.cjs");

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "radio-settings-catalog.json"), "utf8"));
const families = Object.entries(catalog.families).filter(([, def]) => def.civMenu);
const MODELS = ["ic-7100", "ic-7300mk2", "ic-7410", "ic-7600", "ic-7610", "ic-7700", "ic-7760", "ic-7850-7851", "ic-905", "ic-9100", "ic-9700", "ic-r8600"];

test("every generated Icom 1A 05 map has a catalog family and a radio rule", () => {
  assert.deepEqual(families.map(([, def]) => path.basename(def.civMenu, ".json")).sort(), [...MODELS].sort());
  for (const model of MODELS) {
    const family = radioSettings.familyOf(`icom-${model}`);
    assert.equal(catalog.families[family].civMenu, `data/icom-civ-menus/${model}.json`, model);
  }
});

test("Icom maps are well formed and every setting id and label is unique", () => {
  for (const [family, def] of families) {
    const menu = JSON.parse(fs.readFileSync(path.join(__dirname, "..", def.civMenu), "utf8"));
    assert.equal(menu.format, "radicodex-icom-civ-menu");
    check(menu.items);
    const settings = radioSettings.familySettings(family);
    assert.ok(settings.length > 50, `${family}: ${settings.length} items`);
    assert.equal(new Set(settings.map(setting => setting.id)).size, settings.length, family);
    assert.equal(new Set(settings.map(setting => setting.label)).size, settings.length, family);
    for (const setting of settings) {
      assert.match(setting.read, /^1A05\d{4}$/);
      if (setting.type === "enum") assert.ok(setting.options.every(option => option.value.length === setting.digits), setting.id);
      if (setting.type === "number") assert.ok(String(setting.max).length <= setting.digits && setting.min < setting.max, setting.id);
    }
  }
});

test("Icom maps keep TX, keying, link and calibration items locked", () => {
  const risky = /TX DELAY|\bCI-V\b|TRANSCEIVE|ECHO BACK|GPS TX|AUTO TX|DV DATA TX|(KEYER|MEMORY) TRANSMISSION|TX INHIBIT|\bLIMIT\b|BAUD|\bLAN\b|\bUSB\b|POWER OFF|CALIB|RESET|ADJUST|TRANSVERTER|TUNER|PTT|BREAK-IN|TIME-?OUT TIMER/i;
  for (const [family] of families) {
    for (const setting of radioSettings.familySettings(family)) {
      if (risky.test(setting.label)) assert.equal(setting.writable, false, `${family}: ${setting.label}`);
      if (setting.type === "enum" && setting.options.some(option => /TX LIMIT/i.test(option.label))) assert.equal(setting.lock, "tx-region", setting.label);
    }
  }
  const band = radioSettings.familySettings("ic7610-civmenu").find(setting => setting.read === "1A050025");
  assert.equal(band.writable, false);
  assert.equal(band.lock, "tx-region");
});

test("Icom maps are not live on the node agent: no CI-V settings path", () => {
  for (const [family, def] of families) {
    assert.equal(radioSettings.isExMenuFamily(family), false, family);
    assert.equal(def.mode, "cat-civ");
    assert.equal(def.live, undefined, family);
  }
});

test("Icom values are written as BCD digit strings of the table width", () => {
  const beep = radioSettings.familySettings("ic7610-civmenu").find(setting => setting.read === "1A050026");
  assert.deepEqual([beep.type, beep.digits, beep.min, beep.max], ["number", 4, 50, 200]);
  assert.equal(radioSettings.encodeValue(beep, 50), "0050");
  assert.throws(() => radioSettings.encodeValue(beep, 201), RangeError);
  const rfsql = radioSettings.familySettings("ic7610-civmenu").find(setting => setting.label === "Function > RF/SQL Control");
  assert.equal(radioSettings.encodeValue(rfsql, "02"), "02");
  assert.throws(() => radioSettings.encodeValue(rfsql, "03"), RangeError);
});

test("the builder reads both table layouts and never guesses a row", () => {
  const text = [
    "Cmd. Sub cmd. Data Description",
    "1A* 05 SET > Function",
    "00 01 00 or 01 Sample Beep",
    "(00=OFF, 01=ON)",
    "00 02 00 00 ~ 02 55 Sample Level",
    "(00 00=Minimum ~ 02 55=Maximum)",
    "00 03 see p. 12 Sample Offset",
    "00 04 00 Send/read Sample Timer OFF",
    "01 Send/read 3 min. Sample Timer",
    "1B 00 see p. 9 Next command"
  ].join("\n");
  assert.deepEqual(parse(text), [
    { sub: "0001", group: "Function", label: "Sample Beep", kind: "enum", digits: 2, options: [["00", "OFF"], ["01", "ON"]] },
    { sub: "0002", group: "Function", label: "Sample Level", kind: "number", digits: 4, min: 0, max: 255 },
    { sub: "0003", group: "Function", label: "Sample Offset", kind: "composite" },
    { sub: "0004", group: "Function", label: "Sample Timer", kind: "enum", digits: 2, options: [["00", "OFF"], ["01", "3 min."]] }
  ]);
});
