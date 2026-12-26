"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createPreflightStore } = require("../remote-preflight-store.cjs");
const { PreflightError, MODES } = require("../remote-preflight.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "preflight-"));
const report = (n, overrides = {}) => ({
  id: `2026-12-16T10-00-${String(n).padStart(2, "0")}Z`, radioId: "r1", startedAt: "x", endedAt: "y", version: "0", run: {}, outcome: "complete",
  steps: [{ id: "tx-voice", status: "ok" }, { id: "tx-cw", status: "unsupported" }, { id: "tx-ft8", status: "ok" }], ...overrides
});

test("save keeps the 20 newest", () => {
  const store = createPreflightStore({ dir: tmp() });
  for (let n = 0; n < 25; n++) store.save(report(n));
  const list = store.list("r1");
  assert.equal(list.length, 20);
  assert.equal(list[0].id, report(24).id, "newest first");
  assert.equal(store.get("r1", report(0).id), null, "the oldest are pruned");
  assert.equal(store.get("r1", report(24).id).outcome, "complete");
});

test("validate refuses failed or cancelled reports", () => {
  const store = createPreflightStore({ dir: tmp() });
  store.save(report(1, { outcome: "cancelled" }));
  store.save(report(2, { outcome: "complete", steps: [{ id: "tx-voice", status: "fail" }] }));
  assert.throws(() => store.validate("r1", report(1).id, "p"), error => error instanceof PreflightError && error.code === "NOT_VALIDATABLE");
  assert.throws(() => store.validate("r1", report(2).id, "p"), error => error.code === "NOT_VALIDATABLE");
  assert.throws(() => store.validate("r1", report(9).id, "p"), error => error.code === "NOT_VALIDATABLE");
});

test("status: validated, stale after a print change, legacy only with the same print, pending otherwise", () => {
  const store = createPreflightStore({ dir: tmp() });
  assert.deepEqual(store.status("r1", "p1"), { state: "pending", modes: [] });
  store.markLegacyOnce({ r1: "p1" });
  assert.deepEqual(store.status("r1", "p1"), { state: "legacy", modes: [...MODES] });
  assert.equal(store.status("r1", "p2").state, "pending", "a legacy radio whose config changed is pending");
  store.save(report(1));
  store.validate("r1", report(1).id, "p1");
  assert.deepEqual(store.status("r1", "p1"), { state: "validated", modes: ["voice", "ft8"] });
  assert.equal(store.status("r1", "p2").state, "stale");
  assert.equal(store.status("r2", "p1").state, "pending");
});

test("markLegacyOnce writes only the first time; dropLegacy removes one radio", () => {
  const dir = tmp();
  const store = createPreflightStore({ dir });
  store.markLegacyOnce({ r1: "p1" });
  store.markLegacyOnce({ r1: "p1", r2: "p2" });
  assert.equal(store.status("r2", "p2").state, "pending", "radios added after the first start are never legacy");
  store.dropLegacy("r1");
  assert.equal(createPreflightStore({ dir }).status("r1", "p1").state, "pending");
});

test("corrupt files read as missing", () => {
  const dir = tmp();
  const store = createPreflightStore({ dir });
  store.save(report(1));
  store.validate("r1", report(1).id, "p1");
  fs.writeFileSync(path.join(dir, "r1", "validation.json"), "{not json");
  assert.equal(store.status("r1", "p1").state, "pending");
  fs.writeFileSync(path.join(dir, "r1", `${report(1).id}.json`), "garbage");
  assert.equal(store.get("r1", report(1).id), null);
  fs.writeFileSync(path.join(dir, "legacy.json"), "[");
  assert.equal(store.status("r1", "p1").state, "pending");
});

test("path traversal ids are refused", () => {
  const store = createPreflightStore({ dir: tmp() });
  for (const radioId of ["../x", "a/b", "", "a.b"]) assert.throws(() => store.list(radioId), /no válid/);
  assert.throws(() => store.get("r1", "../../etc"), /no válid/);
  assert.throws(() => store.save(report(1, { id: "../x" })), /no válid/);
});

test("menu writes are enabled only by a validated report whose menu-write step passed, for the same config", () => {
  const store = createPreflightStore({ dir: tmp() });
  assert.equal(store.menuWrite("r1", "p1"), false, "no preflight: off");
  store.markLegacyOnce({ r1: "p1" });
  assert.equal(store.menuWrite("r1", "p1"), false, "legacy radios do not get menu writes");
  store.save(report(1));
  store.validate("r1", report(1).id, "p1");
  assert.equal(store.menuWrite("r1", "p1"), false, "validated without the write step: off");
  store.save(report(2, { steps: [...report(2).steps, { id: "menu-write", status: "ok" }] }));
  store.validate("r1", report(2).id, "p1");
  assert.equal(store.menuWrite("r1", "p1"), true);
  assert.equal(store.menuWrite("r1", "p2"), false, "config changed: off again");
  store.save(report(3, { steps: [...report(3).steps, { id: "menu-write", status: "n/a" }] }));
  store.validate("r1", report(3).id, "p1");
  assert.equal(store.menuWrite("r1", "p1"), false, "a later validation without the write step turns it off");
});
