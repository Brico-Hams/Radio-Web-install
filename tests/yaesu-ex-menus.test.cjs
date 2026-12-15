"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseMenuChart, check } = require("../scripts/build-yaesu-ex-menus.cjs");
const radioSettings = require("../radio-settings.cjs");

// A made-up chart with the layouts pdftotext -raw gives: groups, merged cells, shared preset pages, wrapped and
// letter-spaced labels, labels that start with digits and page footers.
const CHART = `Table 2 (MENU Chart)
P1 P2 P3 Function P4 Digits
01
(RADIO SETTING)
01
(MODE SSB)
01 AF TREBLE GAIN -20 - -00 (or +00) - +10 (P4 = -20 - -00 or +00 - +10) 3
02 AGC FAST DELAY 20 - 4000 msec (P4= 0020 - 4000, 20 msec/step) 4
03 NAR WIDTH
00: 300 01: 400
02: 600 (Hz)
2
04 50M MAX POWER 5 - 100 (P4 = 005 - 100) 3
05 MIC P1
00:LOCK 01:QMB
2
06 MIC P2
07 MIC UP
08 SCU-LAN10 0: OFF 1: ON 1
12
CAT (Computer Aided Transceiver) Operation
Table 2 (MENU Chart)
09
M O U S E P O I N T E R
SPEED
00 ~ 20 2
02
(EXTENSION SETTING)
01
(PRESET1)
02
(PRESET2)
01 PRESET NAME Up to 12 characters 12
02 LCUT SLOPE 0: 6 dB/oct 1: 18 dB/oct 1
13
CAT (Computer Aided Transceiver) Operation
FA FREQUENCY VFO-A
`;

test("the generator reads groups, merged cells, shared preset pages and wrapped labels", () => {
  const items = check(parseMenuChart(CHART));
  const by = key => items.find(item => item.p1 + item.p2 + item.p3 === key);
  assert.deepEqual([by("010101").name, by("010101").kind, by("010101").digits], ["AF TREBLE GAIN", "signed", 3]);
  assert.equal(by("010102").kind, "number");
  assert.deepEqual(by("010103").options, [["00", "300"], ["01", "400"], ["02", "600 (Hz)"]]);
  assert.equal(by("010104").name, "50M MAX POWER");
  assert.equal(by("010106").desc, by("010105").desc, "MIC P2 shares MIC P1's cell");
  assert.equal(by("010107").digits, 2);
  assert.equal(by("010108").digits, 1);
  assert.deepEqual([by("010109").name, by("010109").desc, by("010109").digits], ["MOUSEPOINTER SPEED", "00 ~ 20", 2]);
  assert.equal(by("020101").name, "PRESET NAME", "PRESET1 shares PRESET2's rows");
  assert.equal(by("020202").name, "LCUT SLOPE");
  assert.equal(items.length, 13);
});

test("the generator refuses a chart it cannot read whole", () => {
  assert.throws(() => check(parseMenuChart(CHART.replace("02 AGC FAST", "03 AGC FAST").replace("03 NAR WIDTH", "04 NAR WIDTH"))), /gap|duplicate/);
  assert.throws(() => parseMenuChart(CHART.replace("02 LCUT SLOPE 0: 6 dB/oct 1: 18 dB/oct 1", "02 LCUT SLOPE 0: 6 dB/oct 1: 18 dB/oct")), /digit count/);
});

test("every shipped EX menu is complete and has no gaps", () => {
  for (const [file, count] of [["ft-710", 296], ["ftdx10", 197], ["ftdx101", 193]]) {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "yaesu-ex-menus", `${file}.json`), "utf8"));
    assert.equal(data.format, "radicodex-yaesu-ex-menu");
    assert.equal(check(data.items).length, count, file);
  }
});

test("FT-710, FTDX10 and FTDX101 menus are read-only with a class on every item until checked on the radio", () => {
  for (const [radio, family] of [["yaesu-ft-710", "ft710-menu"], ["yaesu-ftdx10", "ftdx10-menu"], ["yaesu-ftdx101mp", "ftdx101-menu"], ["yaesu-ftdx101d", "ftdx101-menu"]]) {
    assert.equal(radioSettings.familyOf(radio), family);
    assert.ok(radioSettings.isExMenuFamily(family));
    const settings = radioSettings.familySettings(family);
    assert.ok(settings.length > 190);
    assert.ok(settings.every(setting => !setting.writable && setting.readOnlyReason), family);
    assert.ok(settings.every(setting => ["rx", "tx", "power", "never"].includes(setting.class)), family);
    const menu = settings.filter(setting => setting.id.startsWith("ex-"));
    assert.ok(menu.every(setting => /^EX\d{6};$/.test(setting.read) && radioSettings.EX_RAW_MATCHER.test(setting.read.slice(0, -1))));
    // Keying and power-limit items stay "never" whatever later rule changes do to the read-only flag.
    assert.ok(menu.filter(setting => /MAX POWER|TX INHIBIT|EMERGENCY/.test(setting.label)).every(setting => setting.class === "never"), family);
  }
  assert.ok(!radioSettings.isExMenuFamily("qmx-mm"));
  assert.ok(radioSettings.familySettings("ftx1-menu").some(setting => setting.writable), "the FTX-1 map stays writable");
});
