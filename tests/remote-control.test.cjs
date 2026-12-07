"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createControlTable, RADIO_STATES } = require("../remote-control.cjs");

const rx = { stateOf: () => "rx" };
const mk = () => createControlTable({ now: () => 0 });

test("radio state names are exported", () => {
  assert.deepEqual([...RADIO_STATES].sort(),
    ["blocked", "maintenance", "offline", "rx", "rx-only", "tx", "unknown"]);
});

test("one control per radio and one radio per client", () => {
  const t = mk();
  assert.equal(t.claim("c1", "r1", rx).ok, true);
  assert.equal(t.claim("c2", "r1", rx).reason, "busy");
  assert.equal(t.claim("c1", "r2", rx).reason, "other-radio");
  assert.equal(t.claim("c2", "r2", rx).ok, true);
  assert.equal(t.holder("r1").clientId, "c1");
  assert.equal(t.radioOf("c2"), "r2");
  assert.equal(t.holder("r3"), null);
  assert.equal(t.radioOf("c3"), null);
});

test("re-claiming the own radio is idempotent and keeps controlGen", () => {
  const t = mk();
  const a = t.claim("c1", "r1", rx);
  assert.deepEqual(t.claim("c1", "r1", rx), a);
});

test("controlGen increases on every new claim", () => {
  const t = mk();
  const a = t.claim("c1", "r1", rx);
  t.drop("r1", "admin");
  const b = t.claim("c1", "r1", rx);
  assert.ok(b.controlGen > a.controlGen);
});

test("rx-only radios can be controlled", () => {
  const t = mk();
  assert.equal(t.claim("c1", "r1", { stateOf: () => "rx-only" }).ok, true);
});

test("unknown, blocked, offline, tx and maintenance radios cannot be controlled", () => {
  const t = mk();
  for (const s of ["unknown", "blocked", "offline", "tx", "maintenance", "weird", undefined]) {
    assert.equal(t.claim("c1", "r1", { stateOf: () => s }).reason, "not-controllable", String(s));
  }
  assert.equal(t.radioOf("c1"), null);
});

test("switching radios needs confirmed RX on the first", () => {
  const t = mk();
  const { controlGen } = t.claim("c1", "r1", rx); t.beginSwitch("c1", { controlGen }); t.finishRelease("c1", { confirmed: false, controlGen });
  assert.equal(t.claim("c1", "r2", rx).reason, "other-radio");
  assert.equal(t.claim("c2", "r1", rx).reason, "busy");
  assert.equal(t.holder("r1").clientId, "c1");
  assert.equal(t.isBlocked("r1"), true);
});

test("confirmed release frees the radio and the client", () => {
  const t = mk();
  const { controlGen } = t.claim("c1", "r1", rx); t.beginSwitch("c1", { controlGen }); t.finishRelease("c1", { confirmed: true, controlGen });
  assert.equal(t.holder("r1"), null);
  assert.equal(t.claim("c1", "r2", rx).ok, true);
  assert.equal(t.claim("c2", "r1", rx).ok, true);
});

test("a blocked radio stays uncontrollable after drop until cleared", () => {
  const t = mk();
  const { controlGen } = t.claim("c1", "r1", rx); t.finishRelease("c1", { confirmed: false, controlGen });
  t.drop("r1", "admin");
  assert.equal(t.holder("r1"), null);
  assert.equal(t.claim("c2", "r1", rx).reason, "not-controllable");
  t.clearBlocked("r1");
  assert.equal(t.claim("c2", "r1", rx).ok, true);
});

test("drop frees the client and notifies listeners", () => {
  const t = mk();
  const ev = [];
  t.onChange((e) => ev.push(e));
  t.claim("c1", "r1", rx);
  t.drop("r1", "disconnect");
  assert.equal(t.radioOf("c1"), null);
  assert.equal(ev.length, 2);
  assert.equal(ev[1].type, "drop");
  assert.equal(ev[1].reason, "disconnect");
  t.drop("r1", "again");
  assert.equal(ev.length, 2);
});

test("a throwing listener does not break the table", () => {
  const t = mk();
  t.onChange(() => { throw new Error("x"); });
  assert.equal(t.claim("c1", "r1", rx).ok, true);
});

test("a confirmed release clears the blocked mark and announces it", () => {
  const t = mk();
  const ev = [];
  t.onChange((e) => ev.push(e.type));
  const { controlGen } = t.claim("c1", "r1", rx);
  t.beginSwitch("c1", { controlGen });
  t.finishRelease("c1", { confirmed: false, controlGen });
  assert.equal(t.isBlocked("r1"), true);
  t.finishRelease("c1", { confirmed: true, controlGen });
  assert.equal(t.isBlocked("r1"), false);
  assert.deepEqual(ev, ["claim", "blocked", "unblocked", "release"]);
  assert.equal(t.claim("c2", "r1", rx).ok, true);
});

test("a stale generation cannot begin a switch or finish a release", () => {
  const t = mk();
  const old = t.claim("c1", "r1", rx);
  t.drop("r1", "admin");
  const fresh = t.claim("c1", "r1", rx);
  assert.ok(fresh.controlGen > old.controlGen);
  t.beginSwitch("c1", { controlGen: old.controlGen });
  assert.equal(t.claim("c1", "r1", rx).ok, true);
  t.finishRelease("c1", { confirmed: true, controlGen: old.controlGen });
  t.finishRelease("c1", { confirmed: false, controlGen: old.controlGen });
  assert.equal(t.holder("r1").controlGen, fresh.controlGen);
  assert.equal(t.isBlocked("r1"), false);
});

test("a claim while switching is refused", () => {
  const t = mk();
  const { controlGen } = t.claim("c1", "r1", rx);
  t.beginSwitch("c1", { controlGen });
  assert.deepEqual(t.claim("c1", "r1", rx), { ok: false, reason: "switching" });
  t.finishRelease("c1", { confirmed: false, controlGen });
  assert.equal(t.claim("c1", "r1", rx).reason, "not-controllable");
});

test("finishRelease for a client without control is a no-op", () => {
  const t = mk();
  assert.doesNotThrow(() => { t.beginSwitch("zz"); t.finishRelease("zz", { confirmed: true }); });
});
