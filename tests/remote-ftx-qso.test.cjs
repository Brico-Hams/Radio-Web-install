"use strict";
// Prepared FT8/FT4 messages: the text of each step, which one follows what was heard, and the window to answer in.
const test = require("node:test");
const assert = require("node:assert/strict");
const { compose, next, windowFor } = require("../remote-ftx-qso.js");
const { encodeFtx } = require("../ftx-core.js");

test("the six standard messages of a contact", () => {
  assert.deepEqual(compose({ mine: "ea5xxx", grid: "im98ab", dx: "k1abc", report: -7 }).map(item => item.text),
    ["K1ABC EA5XXX IM98", "K1ABC EA5XXX -07", "K1ABC EA5XXX R-07", "K1ABC EA5XXX RR73", "K1ABC EA5XXX 73", "CQ EA5XXX IM98"]);
  assert.deepEqual(compose({ mine: "EA5XXX" }).map(item => item.text), ["CQ EA5XXX"]);
  assert.deepEqual(compose({ mine: "" }), []);
  assert.equal(compose({ mine: "EA5XXX", dx: "K1ABC", report: 5 })[1].text, "K1ABC EA5XXX +05");
});

test("each prepared message can be encoded", () => {
  for (const mode of ["FT8", "FT4"]) for (const { text } of compose({ mine: "EA5XXX", grid: "IM98", dx: "K1ABC", report: -7 })) assert.doesNotThrow(() => encodeFtx(mode, text, 1500), text);
});

test("the message that follows the one heard", () => {
  const step = text => next(text, "EA5XXX");
  assert.equal(step("CQ K1ABC FN42").id, "tx1");
  assert.equal(step("F5AAA K1ABC -05").id, "tx1", "it is working another station");
  assert.equal(step("EA5XXX K1ABC FN42").id, "tx2");
  assert.deepEqual(step("EA5XXX K1ABC -12"), { id: "tx3", received: "-12" });
  assert.deepEqual(step("EA5XXX K1ABC R-12"), { id: "tx4", received: "-12" });
  assert.equal(step("EA5XXX K1ABC RR73").id, "tx5");
  assert.equal(step("EA5XXX K1ABC 73").id, null);
});

test("the window after the station's own", () => {
  assert.equal(windowFor("2026-12-26T10:00:00Z", "ft8"), "odd");
  assert.equal(windowFor("2026-12-26T10:00:15Z", "ft8"), "even");
  assert.equal(windowFor("2026-12-26T10:00:07.500Z", "ft4"), "even");
  assert.equal(windowFor("2026-12-26T10:00:00Z", "jt65"), null);
});

test("FT2 has its own windows and WSPR a single message", () => {
  const { compose, windowFor } = require("../remote-ftx-qso.js");
  assert.equal(windowFor("2026-01-01T00:00:03.750Z", "ft2"), "even");
  assert.deepEqual(compose({ mine: "ea5xxx", grid: "IM98", dx: "K1ABC", mode: "wspr" }), [{ id: "wspr", text: "EA5XXX IM98 37" }]);
  assert.deepEqual(compose({ mine: "EA5XXX", grid: "", mode: "wspr" }), []);
});
