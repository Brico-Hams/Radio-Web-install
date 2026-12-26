"use strict";
// Elecraft K4 ME menu: generator from the reference's ME list, read-only settings, "ME<id>.<value>;" replies.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseK4Menu, check } = require("../scripts/build-elecraft-k4-menu.cjs");
const radioSettings = require("../radio-settings.cjs");

const LIST = ["ME (Menu Parameter)", "Menu Entry    ID", "AF Limiter (AGC off)  0039", "AGC  Attack    0011", "MO (Menu Open)", "Other 0001"].join("\r\n");

test("K4 generator reads the ME list up to MO and refuses stray lines or duplicates", () => {
  const items = check(parseK4Menu(LIST));
  assert.deepEqual(items.map(item => [item.p1, item.name, item.readOnly]), [["0039", "AF Limiter (AGC off)", true], ["0011", "AGC Attack", true]]);
  assert.throws(() => parseK4Menu("Menu Entry ID\nno id here\nMO (Menu Open)"), /unexpected line/);
  assert.throws(() => check([...items, items[0]]), /duplicate/);
  assert.throws(() => check([{ p1: "0255", name: "Exit" }]), /bad ME id/);
});

test("K4 menu: ME<id>; reads, same-shape ME<id>.<value> writes on the settings path only, locked groups closed", () => {
  const family = radioSettings.familyOf("elecraft-k4");
  assert.equal(family, "k4-menu");
  const settings = radioSettings.familySettings(family);
  assert.equal(settings.length, 89);
  assert.ok(settings.every(setting => /^ME\d{4};$/.test(setting.read) && /^ME\d{4}\.<value>;$/.test(setting.write)));
  assert.ok(settings.filter(setting => setting.writable).every(setting => setting.freeform && setting.unverified));
  for (const label of ["IP Address", "Wattmeter Cal", "Per-Band Power", "Serial RS232: Baud Rate", "TX Inhibit Mode", "KPA4 PA Option"]) {
    assert.ok(!settings.find(setting => setting.label === label).writable, label);
  }
  const { readLine, raw, write } = radioSettings.exMenuMatchers(family);
  assert.ok(write.test("ME0039.0001") && !write.test("ME0039.0;01") && !write.test("ME00390001"));
  assert.ok(readLine.test("W ME0039; ;") && raw.test("ME0039"));
  for (const line of ["ME0039.0001", "ME0039./", "ME0039.+", "MO0039", "W EX0039; ;"]) assert.ok(!raw.test(line) && !readLine.test(line), line);
  const setting = settings.find(entry => entry.id === "me-0039");
  assert.equal(radioSettings.parseReply(setting, "ME0039.0001;"), "0001");
  assert.equal(radioSettings.parseReply(setting, "?;"), null);
  assert.throws(() => radioSettings.parseReply(setting, "ME0011.0001;"), /Unexpected/);
});
