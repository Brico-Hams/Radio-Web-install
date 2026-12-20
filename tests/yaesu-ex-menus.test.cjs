"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseMenuChart, parseFlatMenu, parseSplitColumn, check } = require("../scripts/build-yaesu-ex-menus.cjs");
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

// Older newCAT manuals: one row per line, 3-digit numbers (FT-991/A) or 4 digits = group + item (FT-891).
const FLAT = `EX MENU
P1 Function P2 Digits
001 AGC FAST DELAY 20 ~ 4000 msec (P2= 0020 ~ 4000, 20 msec/step) 4
002 BEACON INTERVAL OFF / 1 ~ 690 sec (P2 = 000 ~ 690, 000: OFF) 3
003 RPT SHIFT 28MHz 0 ~ 1000 kHz (P2 = 0000 ~ 1000, 10 kHz/step) 4
FT-991 CAT Operation Reference Book
8
CAT (Computer Aided Transceiver) Operation
P1 Function P2 Digits
004 RADIO ID - - - - - - - - - - -
005 EQ2 FREQ
00: OFF 01: 700 Hz 02: 800 Hz
03: 900 Hz
2
006 CW HCUT FREQ 00: OFF 01: 700 Hz ~ 67: 4000 Hz (50 Hz steps) 2
FA FREQUENCY VFO-A
`;

test("the flat generator reads one-line rows, wrapped rows, page breaks and the RADIO ID row", () => {
  const items = check(parseFlatMenu(FLAT));
  const by = number => items.find(item => item.p1 === number);
  assert.equal(items.length, 6);
  assert.deepEqual([by("001").name, by("001").digits, by("001").kind], ["AGC FAST DELAY", 4, "number"]);
  assert.equal(by("002").name, "BEACON INTERVAL");
  assert.equal(by("003").name, "RPT SHIFT 28MHz");
  assert.deepEqual([by("004").readOnly, by("004").digits], [true, null]);
  assert.deepEqual([by("005").digits, by("005").options.length], [2, 4]);
  assert.equal(by("006").kind, "text", "a labelled range is not a list of choices");
  assert.throws(() => check(parseFlatMenu(FLAT.replace("003 RPT", "007 RPT"))), /gap/);
  assert.throws(() => parseFlatMenu(FLAT.replace("03: 900 Hz\n2\n", "03: 900 Hz\n")), /digit count/);
  assert.throws(() => check([]), /no EX menu items/);
  assert.equal(check(parseFlatMenu("P1 Function P2 Digits\n0101 A 0 ~ 9 1\n0102 B 0 ~ 9 1\n0201 C 0 ~ 9 1\nFA FREQUENCY X\n")).length, 3);
});

// FTDX1200 layout: "P2DIGITS" header, "Table N" labels and another command (EN ENCODE) printed beside the chart.
const SPLIT = `P1 : 001-004 (MENU Number)
P1 FUNCTION P2DIGITS
001 AGC SLOPE 0: NORMAL 1: SLOPE 1
002 RTTY SHIFT 1: 170 Hz 1: 200 Hz 2: 425 Hz 1
Table 2
EN ENCODE
Set 1 2 3 4 5 6 7 8 9 10
P1 0: RTTY
FTDX1200 CAT Operation Manual
8
CAT (Computer Aided Transceiver) Operation
P1 FUNCTION P2 DIGITS
003 SCOPE FIX 5.0MHz 5.250 MHz ~ 5.499 MHz (P2 = 05250 ~ 05499) 5
004 VOX GAIN 000 ~ 100 3
FA FREQUENCY VFO-A
Set 1 2 3 4 5 6 7 8 9 10
`;

test("the flat generator skips a command printed beside a split chart and stops after the last menu number", () => {
  const items = check(parseFlatMenu(SPLIT));
  assert.deepEqual(items.map(item => item.p1), ["001", "002", "003", "004"]);
  assert.equal(items[1].kind, "text", "a value listed twice in the manual cannot be decoded");
  assert.deepEqual([items[2].name, items[2].kind, items[2].digits], ["SCOPE FIX 5.0MHz", "number", 5]);
  // Without the declared last number a command inside the chart still ends it.
  assert.equal(parseFlatMenu(SPLIT.replace("P1 : 001-004 (MENU Number)\n", "")).length, 2);
});

// FT-950 / FTDX3000 layout: no digit column; FT-2000 / FTDX5000 quirks: wrapped option lines out of order, band words.
const NO_DIGITS = `P1 : 001-004 (MENU Number)
P1 FUNCTION P2
001 SUB (VFO-B) BAND IF SHIFT 0: OFF 1: ON
002 28 MHz REPEATER SHIFT 0000 ~ 1000 kHz (10 kHz/step)
06: 500 Hz 07: 800 Hz
003 SCOPE FIX 1.8MHz 1.800MHz ~ 1.999MHz
004 RPT SHIFT(28MHz) 0000~0100 ~ 1000 kHz
FS FAST STEP
`;

test("a chart without digit count gives read-only items; stray wrapped lines are reported, never attributed", () => {
  assert.throws(() => parseFlatMenu(NO_DIGITS), /unexpected line/, "strict by default");
  const stray = [];
  const items = check(parseFlatMenu(NO_DIGITS, { onStray: line => stray.push(line) }));
  assert.deepEqual(items.map(item => item.name), ["SUB (VFO-B) BAND IF SHIFT", "28 MHz REPEATER SHIFT", "SCOPE FIX 1.8MHz", "RPT SHIFT(28MHz)"]);
  assert.ok(items.every(item => item.readOnly && item.digits === null));
  assert.deepEqual(stray, ["06: 500 Hz 07: 800 Hz"]);
  assert.deepEqual(items[0].options, [["0", "OFF"], ["1", "ON"]]);
  // With the onStray hook a row that never gets its digit count is kept read-only instead of failing.
  const digitless = parseFlatMenu("P1 : 001-002 (MENU Number)\nP1 FUNCTION P2 BYTE\n001 BIAS LEVEL FT-2000 NON FUNCTION\n002 VOX GAIN 000 ~ 100 3\n", { onStray: () => {} });
  assert.deepEqual(digitless.map(item => [item.digits, Boolean(item.readOnly)]), [[null, true], [3, false]]);
});

test("EX replies are read for 6, 4 and 3 digit menu numbers", () => {
  const setting = read => ({ read });
  assert.equal(radioSettings.parseReply(setting("EX010101;"), "EX010101+05;"), "+05");
  assert.equal(radioSettings.parseReply(setting("EX001;"), "EX0010020;"), "0020");
  assert.equal(radioSettings.parseReply(setting("EX0403;"), "EX040330;"), "30");
  assert.equal(radioSettings.parseReply(setting("EX001;"), "?;"), null);
  assert.throws(() => radioSettings.parseReply(setting("EX001;"), "EX0020020;"), /Unexpected/);
});

test("every shipped EX menu is complete and has no gaps", () => {
  for (const [file, count] of [["ft-710", 296], ["ftdx10", 197], ["ftdx101", 193], ["ft-991a", 153], ["ft-991", 151], ["ft-891", 159], ["ftdx1200", 196], ["ft-2000", 149], ["ftdx5000", 176], ["ft-950", 118], ["ftdx3000", 196], ["ft-450d", 64], ["ftdx9000", 176]]) {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "yaesu-ex-menus", `${file}.json`), "utf8"));
    assert.equal(data.format, "radicodex-yaesu-ex-menu");
    assert.equal(check(data.items).length, count, file);
  }
});

// Generated maps write rx/tx items with a sourced range that fits the digit count, or else same-shape values; every write is flagged unverified.
const generatedWriteRules = (settings, family) => {
  for (const setting of settings.filter(entry => entry.writable && entry.id.startsWith("ex-"))) {
    assert.ok(["rx", "tx"].includes(setting.class) && setting.unverified, `${family} ${setting.id}`);
    if (!setting.freeform) assert.ok(setting.options ? setting.options.every(option => option.value.length === setting.digits) : String(Math.max(-setting.min, setting.max)).length <= setting.digits, `${family} ${setting.id} digits`);
    assert.ok(!/MAX POWER|TX INHIBIT|EMERGENCY|\bMOX\b|VOX SELECT|TUNER|TIME OUT/.test(setting.label), `${family} ${setting.label}`);
  }
  assert.ok(settings.filter(entry => entry.type === "text" || entry.type === "raw").every(entry => !entry.writable || (entry.freeform && entry.unverified)), family);
  assert.ok(settings.filter(entry => entry.class === "never" || entry.class === "power").every(entry => !entry.writable), family);
};

test("generated menus have a class on every item and write only rx/tx items, by sourced range or same shape", () => {
  for (const [radio, family] of [["yaesu-ft-710", "ft710-menu"], ["yaesu-ftdx10", "ftdx10-menu"], ["yaesu-ftdx101mp", "ftdx101-menu"], ["yaesu-ftdx101d", "ftdx101-menu"]]) {
    assert.equal(radioSettings.familyOf(radio), family);
    assert.ok(radioSettings.isExMenuFamily(family));
    const settings = radioSettings.familySettings(family);
    assert.ok(settings.length > 190);
    assert.ok(settings.every(setting => setting.writable || setting.readOnlyReason), family);
    assert.ok(settings.every(setting => ["rx", "tx", "power", "never"].includes(setting.class)), family);
    generatedWriteRules(settings, family);
    assert.ok(settings.some(setting => setting.writable), family);
    const menu = settings.filter(setting => setting.id.startsWith("ex-"));
    assert.ok(menu.every(setting => /^EX\d{6};$/.test(setting.read) && radioSettings.EX_RAW_MATCHER.test(setting.read.slice(0, -1))));
    // Keying and power-limit items stay "never" whatever later rule changes do to the read-only flag.
    assert.ok(menu.filter(setting => /MAX POWER|TX INHIBIT|EMERGENCY/.test(setting.label)).every(setting => setting.class === "never"), family);
  }
  assert.ok(!radioSettings.isExMenuFamily("qmx-mm"));
  for (const [radio, family, digits] of [["yaesu-ft-991a", "ft991a-menu", 3], ["yaesu-ft-991", "ft991-menu", 3], ["yaesu-ft-891", "ft891-menu", 4], ["yaesu-ftdx1200", "ftdx1200-menu", 3], ["yaesu-ft-2000", "ft2000-menu", 3], ["yaesu-ftdx5000", "ftdx5000-menu", 3], ["yaesu-ft-950", "ft950-menu", 3], ["yaesu-ftdx3000", "ftdx3000-menu", 3], ["yaesu-ft-450d", "ft450d-menu", 3], ["yaesu-ftdx9000", "ftdx9000-menu", 3]]) {
    assert.equal(radioSettings.familyOf(radio), family);
    assert.equal(radioSettings.exMenuKeyDigits(family), digits);
    const settings = radioSettings.familySettings(family);
    assert.ok(settings.every(setting => (setting.writable || setting.readOnlyReason) && ["rx", "tx", "power", "never"].includes(setting.class)), family);
    generatedWriteRules(settings, family);
    assert.ok(settings.filter(setting => setting.id.startsWith("ex-")).every(setting => new RegExp(`^EX\\d{${digits}};$`).test(setting.read)), family);
  }
  // FT-950 and FTDX3000 charts give no digit counts: their items are written only as same-shape values.
  for (const family of ["ft950-menu", "ftdx3000-menu"]) assert.ok(radioSettings.familySettings(family).filter(setting => setting.id.startsWith("ex-") && setting.writable).every(setting => setting.freeform), family);
  assert.ok(["ft991a-menu", "ft450d-menu"].every(family => radioSettings.familySettings(family).filter(setting => /^(Not Used|RADIO ID)$/.test(setting.label)).every(setting => !setting.writable)));
  const ft2000 = radioSettings.familySettings("ft2000-menu");
  for (const id of ["ex-143", "ex-144", "ex-147"]) assert.equal(ft2000.find(setting => setting.id === id).writable, false, `${id} differs by model variant`);
  // RTTY SHIFT lists value 1 twice in several manuals: no shipped list may hold a value twice.
  for (const family of ["ft710-menu", "ftdx10-menu", "ftdx101-menu", "ft991a-menu", "ft991-menu", "ft891-menu", "ftdx1200-menu", "ft2000-menu", "ftdx5000-menu", "ft950-menu", "ftdx3000-menu", "ft450d-menu", "ftdx9000-menu"]) {
    for (const setting of radioSettings.familySettings(family).filter(entry => entry.options)) {
      assert.equal(new Set(setting.options.map(option => option.value)).size, setting.options.length, `${family} ${setting.id}`);
    }
  }
  // FTDX9000: 170/173 list different watts for the D/Contest and MP variants; 021/022 pack seven on/off bytes.
  const ftdx9000 = radioSettings.familySettings("ftdx9000-menu");
  // Raw-only rows: the variant-dependent power items and LEVEL INDICATOR stay locked; MY SCREEN and RTTY MARK are
  // written only as same-shape values, read back and restored on a mismatch.
  for (const [id, lock] of [["ex-022", "calibration-reset"], ["ex-170", "tx-region"], ["ex-173", "keying"]]) assert.deepEqual([ftdx9000.find(setting => setting.id === id).writable, ftdx9000.find(setting => setting.id === id).lock], [false, lock], id);
  for (const id of ["ex-021", "ex-075"]) assert.ok(ftdx9000.find(setting => setting.id === id).freeform, id);
  assert.equal(ftdx9000.find(setting => setting.id === "ex-170").label, "MAXIMUM OUTPUT POWER LIMIT");
  assert.equal(ftdx9000.find(setting => setting.id === "ex-176").class, "never");
  assert.equal(ftdx9000.find(setting => setting.id === "ex-043").write, "EX043<value>;");
  const ft450d = radioSettings.familySettings("ft450d-menu");
  for (const [id, lock] of [["ex-048", "power"], ["ex-062", "keying"]]) assert.deepEqual([ft450d.find(setting => setting.id === id).writable, ft450d.find(setting => setting.id === id).lock], [false, lock], id);
  // CW PITCH and CW DELAY group their values ("00 - 02: 400 Hz"): written only as same-shape values.
  for (const id of ["ex-020", "ex-016"]) assert.ok(ft450d.find(setting => setting.id === id).freeform, id);
  assert.equal(ft450d.find(setting => setting.id === "ex-029").write, "EX029<value>;");
  assert.equal(radioSettings.exMenuKeyDigits("ftx1-menu"), 6);
  // On a 3-digit radio "EX0010" is item 001 set to 0: only the bare read of the exact length gets through.
  const flat = radioSettings.exMenuMatchers("ft991a-menu");
  assert.ok(flat.raw.test("EX001") && flat.readLine.test("W EX001; ;"));
  assert.ok(flat.raw.test("EX0010") && flat.raw.test("EX169-05"), "a write has the exact menu number and a value");
  for (const line of ["EX01", "EX0010000000", "EX001a"]) assert.ok(!flat.raw.test(line), line);
  assert.ok(!flat.readLine.test("W EX0010; ;") && !flat.readLine.test("W EX001; 0"));
  assert.ok(radioSettings.exMenuMatchers("ft891-menu").raw.test("EX0403") && !radioSettings.exMenuMatchers("ft891-menu").readLine.test("W EX04031; ;"));
  assert.equal(radioSettings.exMenuMatchers("ftx1-menu").raw, radioSettings.EX_RAW_MATCHER);
  assert.equal(radioSettings.exMenuMatchers("qmx-mm"), null);
  assert.equal(radioSettings.exMenuKeyDigits("qmx-mm"), null);
  assert.ok(radioSettings.familySettings("ftx1-menu").some(setting => setting.writable), "the FTX-1 map stays writable");
});

test("a 3-digit menu write is backed up, sent once with the exact key and read back; a wrong answer is restored", async () => {
  const setting = radioSettings.familySettings("ftdx1200-menu").find(entry => entry.id === "ex-010");
  assert.deepEqual([setting.writable, setting.class, setting.min, setting.max, setting.digits], [true, "rx", 0, 15, 2]);
  const run = async answer => {
    let value = "05";
    const sent = [];
    const service = radioSettings.createSettingsService({
      settings: [setting], minIntervalMs: 0, isTransmitting: () => false,
      send: async (command, opts) => {
        sent.push(command);
        if (opts.read) return `EX010${value};`;
        value = answer(command.slice(5));
        return null;
      }
    });
    return { result: await service.write("ex-010", 9, { role: radioSettings.OPERATOR_ROLE }), sent, value: () => value };
  };
  const ok = await run(written => written);
  assert.equal(ok.result.status, 200);
  assert.deepEqual(ok.sent, ["EX010", "EX01009", "EX010"]);
  const bad = await run(written => (written === "09" ? "11" : written)); // the radio stored something else
  assert.equal(bad.result.status, 502);
  assert.equal(bad.result.body.restored, true);
  assert.equal(bad.value(), "05");
  assert.equal((await radioSettings.createSettingsService({ settings: [setting], send: async () => "EX01005;", isTransmitting: () => true, minIntervalMs: 0 })
    .write("ex-010", 9, { role: radioSettings.OPERATOR_ROLE })).status, 409, "never while transmitting");
});

test("FT-450D split P2 column: cells taken in row order, digit count from the value width", () => {
  const pad = text => text.padEnd(30);
  const text = [
    "                                       TABLE 2",
    "P1 FUNCTION                   P2",
    "001 EXT MNU",
    pad("002 BEEP TONE") + "0: OFF       1: ON",
    pad("003 CW PITCH") + "0: 440 Hz 1: 880 Hz",
    pad("004 RF POWER SET") + "00 - 02: 400 Hz 03 - 04: 500 Hz",
    "",
    pad("") + "005 ~ 100",
    "Page 7      FT-450D CAT OPERATION REFERENCE BOOK"
  ].join("\n");
  const items = parseSplitColumn(text);
  assert.deepEqual(items.map(item => [item.p1, item.kind, item.digits]), [["001", "enum", 1], ["002", "enum", 1], ["003", "text", null], ["004", "number", 3]]);
  assert.deepEqual(items[0].options, [["0", "OFF"], ["1", "ON"]]);
  assert.throws(() => parseSplitColumn(text.replace(pad("") + "005 ~ 100", "")), /4 rows but 3 P2 cells/);
});

test("unclassified menu items write under the TX permission; keying, power, link and calibration stay closed", () => {
  const find = (family, label) => radioSettings.familySettings(family).find(setting => setting.label === label);
  for (const [family, label] of [["ft991a-menu", "MEM GROUP"], ["ts990-menu", "External Display"], ["ft450d-menu", "LOCK MODE"], ["ftx1-menu", "GPS"]]) {
    const setting = find(family, label);
    assert.deepEqual([setting.class, setting.writable], ["tx", true], `${family} ${label}`);
    assert.equal(radioSettings.settingsRefusal({ holder: true, permission: { listen: true, control: true, transmit: false }, txEnabled: true, cls: setting.class }), "Sin permiso de transmisión.");
  }
  for (const [family, label] of [
    ["ftx1-menu", "QRP MODE"], ["ftdx5000-menu", "EXT AMP TUNING PWR"], ["ft2000-menu", "RF PWR KNOB FUNCTION"],
    ["ftdx1200-menu", "TX GNRL VOX SELECT"], ["ftdx5000-menu", "EXT AMP TX-GND"], ["ft891-menu", "ATAS SETTING"], ["ftdx1200-menu", "KEYER BEACON TIME"],
    ["ts890-menu", "TX Hold After Antenna Tuning"], ["ft450d-menu", "CATRATE"], ["ft710-menu", "SCU-LAN10"], ["ftdx1200-menu", "GENERAL CAT RTS"],
    ["ft991a-menu", "GPS/232C SELECT"], ["ftdx5000-menu", "FREQ ADJ"], ["ts990-menu", "Standby State Low Power Consumption"], ["ts890-menu", "Automatic Power Off"]
  ]) assert.equal(find(family, label).writable, false, `${family} ${label}`);
});

test("FT-450 uses its own manual's TABLE 2, the same 64 entries as the FT-450D, and emergency items are TX-region locks", () => {
  assert.equal(radioSettings.familyOf("yaesu-ft-450"), "ft450-menu");
  const ft450 = radioSettings.familySettings("ft450-menu");
  const ft450d = radioSettings.familySettings("ft450d-menu");
  assert.equal(ft450.length, 64);
  assert.deepEqual(ft450.map(setting => [setting.id, setting.label, setting.writable]), ft450d.map(setting => [setting.id, setting.label, setting.writable]));
  // The Alaska emergency channel transmits outside the bands: only a tx-region unlock opens it, never a keying one.
  for (const [family, id] of [["ft450-menu", "ex-031"], ["ft450d-menu", "ex-031"], ["ft2000-menu", "ex-149"], ["ftdx9000-menu", "ex-176"], ["ft950-menu", "ex-118"]]) {
    assert.equal(radioSettings.familySettings(family).find(setting => setting.id === id).lock, "tx-region", `${family} ${id}`);
    assert.equal(radioSettings.familySettings(family, undefined, { unlocks: ["keying", "power"] }).find(setting => setting.id === id).writable, false, `${family} ${id}`);
  }
});
