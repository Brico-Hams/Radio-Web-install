"use strict";
// Kenwood TS-890S / TS-990S EX menus: generator from the `pdftotext -table` text, settings, matchers and codec.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseKenwoodTable, check } = require("../scripts/build-kenwood-ex-menus.cjs");
const radioSettings = require("../radio-settings.cjs");

// Column layout as pdftotext -table prints it: "000" starts at column 52.
const pad = (text, width) => text.padEnd(width);
const row = (number, name, cells) => cells.reduce((line, [x, label]) => pad(line, 52 + x) + label, pad(`${number}  ${name}`, 52));
const TABLE = [
  "EX Command  Parameter Lists",
  "                                    Menu",
  "P1  P2  P3  Function                                P5",
  pad("", 52) + "000        001        002        003",
  row("0   00  00", "Color Display Pattern", [[0, "Type 1"], [11, "Type 2"], [22, "Type 3"]]),
  "",
  row("0   00  01", "Color Display Pattern (Sub", [[0, "Type 1"], [11, "Type 2"], [22, "Type 3"], [33, "Same as"]]),
  "            screen)",
  pad("", 85) + "Main",
  row("0   00  02", "Font Style", [[0, "Font 1"], [11, "Font 2"]]),
  row("0   00  03", "Meter Response Speed", [[11, "1"], [22, "2"]]),
  row("0   00  04", "Step Size", [[0, "10  [kHz]"], [11, "20 [kHz]"]]),
  row("0   00  05", "PF A: Key Assignment", [[0, "Refer to the  list"]]),
  row("1   --  06", "Scan Hold", [[0, "Off"], [11, "On"]]),
  row("--  --  --", "Touchscreen Calibration", [[11, "Does  not  correspond  to  a  command"]]),
  "                                                       - 26 -",
  "PF  Key Assignment Lists",
  row("0   09  09", "Not in the chart", [[0, "Off"], [11, "On"]])
].join("\n");

test("Kenwood generator keeps a choice list only when every label is clean and in its column", () => {
  const items = check(parseKenwoodTable(TABLE));
  const by = key => items.find(item => `${item.p1}${item.p2}${item.p3}` === key);
  assert.deepEqual(items.map(item => `${item.p1}${item.p2}${item.p3}`), ["00000", "00001", "00002", "00003", "00004", "00005", "10006"]);
  assert.deepEqual(by("00000").options, [["000", "Type 1"], ["001", "Type 2"], ["002", "Type 3"]]);
  assert.equal(by("00001").options, undefined, "a wrapped cell (Same as / Main) leaves the row read-only");
  assert.equal(by("00001").name, "Color Display Pattern (Sub screen)", "a wrapped name continues below its row");
  assert.deepEqual(by("00002").options, [["000", "Font 1"], ["001", "Font 2"]], "the name wrap does not touch the next row's values");
  assert.equal(by("00003").readOnly, true, "labels not in their column: the index is not certain");
  assert.deepEqual(by("00004").options.map(option => option[1]), ["10 [kHz]", "20 [kHz]"]);
  assert.equal(by("00005").kind, "text");
  assert.deepEqual([by("10006").p2, by("10006").group], ["00", "ADVANCED MENU"]);
  assert.throws(() => parseKenwoodTable("no table"), /not found/);
  assert.throws(() => check([{ p1: "0", p2: "00", p3: "00", name: "A" }, { p1: "0", p2: "00", p3: "00", name: "B" }]), /duplicate/);
});

test("TS-890S and TS-990S maps: 5-digit reads, space-separated writes, only safe classes writable", () => {
  for (const [radio, family, count] of [["kenwood-ts-890s", "ts890-menu", 153], ["kenwood-ts-990s", "ts990-menu", 183]]) {
    assert.equal(radioSettings.familyOf(radio), family);
    assert.equal(radioSettings.exMenuKeyDigits(family), 5);
    const settings = radioSettings.familySettings(family);
    assert.equal(settings.length, count);
    assert.ok(settings.every(setting => /^EX\d{5};$/.test(setting.read) && /^EX\d{5} <value>;$/.test(setting.write)), family);
    const writable = settings.filter(setting => setting.writable);
    assert.ok(writable.length >= 20, family);
    assert.ok(writable.every(setting => ["rx", "tx"].includes(setting.class) && setting.unverified && setting.options.every(option => /^\d{3}$/.test(option.value))), family);
    for (const label of ["TX Inhibit", "Transmit Power Step Size", "Paddle (Microphone Up/Down Keys)", "Interrupt Keying", "Automatic Power Off"]) {
      assert.ok(settings.filter(setting => setting.label.startsWith(label)).every(setting => !setting.writable), `${family} ${label}`);
    }
    const { raw, readLine } = radioSettings.exMenuMatchers(family);
    assert.ok(raw.test("EX00404") && raw.test("EX00404 001") && readLine.test("W EX00404; ;"));
    for (const line of ["EX004049", "EX00404001", "EX00404 01", "EX0040"]) assert.ok(!raw.test(line), line);
  }
  const setting = radioSettings.familySettings("ts890-menu").find(entry => entry.id === "ex-00404");
  assert.equal(radioSettings.parseReply(setting, "EX00404 001;"), "001");
  assert.throws(() => radioSettings.parseReply(setting, "EX00405 001;"), /Unexpected/);
});

test("a Kenwood write is the exact space-separated line, read back and restored on a mismatch", async () => {
  const setting = radioSettings.familySettings("ts890-menu").find(entry => entry.id === "ex-00404");
  let value = "000";
  const sent = [];
  const service = radioSettings.createSettingsService({
    settings: [setting], minIntervalMs: 0, isTransmitting: () => false,
    send: async (command, opts) => { sent.push(command); if (opts.read) return `EX00404 ${value};`; value = command.slice(-3); return null; }
  });
  const ok = await service.write("ex-00404", "001", { role: radioSettings.OPERATOR_ROLE });
  assert.equal(ok.status, 200);
  assert.deepEqual(sent, ["EX00404", "EX00404 001", "EX00404"]);
  assert.equal((await service.write("ex-00404", "009", { role: radioSettings.OPERATOR_ROLE })).status, 400, "only listed choices");
});
