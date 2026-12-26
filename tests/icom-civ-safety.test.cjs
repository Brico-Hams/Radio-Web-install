"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { frame, parseFrame, isTxStart, isTxEnd, settingsBody, isSettingsBodyFor } = require("../icom-civ-safety.cjs");

test("frame and parseFrame round-trip", () => {
  const bytes = frame(0x98, [0x1a, 0x05, 0x00, 0x26]);
  assert.deepEqual([...bytes], [0xfe, 0xfe, 0x98, 0xe0, 0x1a, 0x05, 0x00, 0x26, 0xfd]);
  assert.deepEqual(parseFrame(bytes), { to: 0x98, from: 0xe0, body: Buffer.from([0x1a, 0x05, 0x00, 0x26]) });
  assert.equal(parseFrame(Buffer.from([0xfe, 0xfd])), null);
  assert.equal(parseFrame(Buffer.from([0xfe, 0xfe, 0x98, 0xe0, 0x03])), null);
});

test("TX start and end", () => {
  assert.ok(isTxStart(Buffer.from([0x1c, 0x00, 0x01])) && isTxStart(Buffer.from([0x1c, 0x01, 0x02])));
  assert.ok(isTxStart(Buffer.from([0x1c, 0x00, 0x02])));
  assert.ok(isTxEnd(Buffer.from([0x1c, 0x00, 0x00])) && !isTxStart(Buffer.from([0x1c, 0x00, 0x00])));
  assert.ok(!isTxStart(Buffer.from([0x1c, 0x00])));
  assert.ok(!isTxEnd(Buffer.from([0x1c, 0x00])));
});

test("settingsBody encodes BCD and refuses anything outside the map", () => {
  const beep = { civ: true, read: "1A050026", digits: 4 };
  assert.deepEqual([...settingsBody(beep, "0050")], [0x1a, 0x05, 0x00, 0x26, 0x00, 0x50]);
  assert.deepEqual([...settingsBody(beep)], [0x1a, 0x05, 0x00, 0x26]);
  assert.deepEqual([...settingsBody({ civ: true, read: "1A050028", digits: 2 }, "02")], [0x1a, 0x05, 0x00, 0x28, 0x02]);
  assert.throws(() => settingsBody(beep, "050"));
  assert.throws(() => settingsBody(beep, "00A0"));
  assert.throws(() => settingsBody({ civ: true, read: "1C00", digits: 2 }, "01"));
  assert.throws(() => settingsBody({ read: "1A050026", digits: 4 }, "0050"));
  assert.ok(isSettingsBodyFor(settingsBody(beep, "0050"), beep));
  assert.ok(isSettingsBodyFor(settingsBody(beep), beep));
  assert.ok(!isSettingsBodyFor(Buffer.from([0x1a, 0x05, 0x00, 0x26, 0x00]), beep));
  assert.ok(!isSettingsBodyFor(Buffer.from([0x1c, 0x00, 0x01]), beep));
});
