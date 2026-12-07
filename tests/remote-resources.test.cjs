"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { groupsOf, createGroupTx } = require("../remote-resources.cjs");
const { createAccessStore, initAccessStore } = require("../remote-access.cjs");

const r = (radioId, resources = null, isolated = false) => ({ radioId, resources, isolated });
const sorted = groups => groups.map(group => [...group].sort()).sort((a, b) => a[0].localeCompare(b[0]));
const st = (state = "rx", extra = {}) => ({ state, rxConfirmedAt: 1, ...extra });
const states = (overrides = {}) => {
  const map = new Map([["a", st()], ["b", st()], ["c", st()]]);
  for (const [id, state] of Object.entries(overrides)) map.get(id).state = state;
  return map;
};
const allRx = states();
const makeTx = (radios = [r("a"), r("b"), r("c")], extra = {}) => createGroupTx({ groupsOf: () => groupsOf(radios), now: () => 100, ...extra });

test("by default every radio is in one group", () => {
  assert.deepEqual(groupsOf([r("a"), r("b"), r("c")]), [["a", "b", "c"]]);
});

test("shared resources join groups transitively and missing data stays common", () => {
  const g = groupsOf([r("a", ["ant1"]), r("b", ["ant1", "amp"]), r("c", ["amp"]), r("d", null), r("e", ["ant9"], true)]);
  assert.deepEqual(sorted(g), [["a", "b", "c", "d"], ["e"]]);
});

test("only admin-confirmed complete lists split groups", () => {
  assert.deepEqual(sorted(groupsOf([r("a", ["x"], true), r("b", ["y"], true)])), [["a"], ["b"]]);
  assert.deepEqual(sorted(groupsOf([r("a", ["x"]), r("b", ["y"])])), [["a", "b"]]);
  assert.deepEqual(sorted(groupsOf([r("a", null, true), r("b", ["y"])])), [["a", "b"]]);
  assert.deepEqual(sorted(groupsOf([r("a", [], true), r("b", [], true)])), [["a"], ["b"]]);
});

test("isolated radios sharing a resource still form one group", () => {
  assert.deepEqual(sorted(groupsOf([r("a", ["x"], true), r("b", ["x"], true), r("c", ["z"], true)])), [["a", "b"], ["c"]]);
});

test("never two TX in a group", () => {
  const tx = makeTx();
  assert.equal(tx.tryBegin("a", allRx).ok, true);
  assert.equal(tx.tryBegin("b", allRx).ok, false);
  tx.end("a");
  assert.equal(tx.tryBegin("b", allRx).ok, true);
});

test("radios in different groups may transmit at the same time", () => {
  const tx = makeTx([r("a", ["x"], true), r("b", ["y"], true)]);
  const map = new Map([["a", st()], ["b", st()]]);
  assert.equal(tx.tryBegin("a", map).ok, true);
  assert.equal(tx.tryBegin("b", map).ok, true);
});

test("an offline, unknown, rx-only or maintenance radio blocks its group", () => {
  for (const s of ["offline", "unknown", "rx-only", "maintenance", "blocked", "tx"]) {
    assert.equal(makeTx().tryBegin("a", states({ b: s })).ok, false, s);
  }
  const tx = makeTx();
  tx.markDisconnected("b");
  assert.equal(tx.tryBegin("a", states({ b: "offline" })).ok, true);
});

test("a mark never exempts a radio that is not offline, and it is cleared automatically", () => {
  for (const s of ["tx", "rx-only", "maintenance", "unknown", "blocked"]) {
    const tx = makeTx();
    tx.markDisconnected("b");
    assert.equal(tx.tryBegin("a", states({ b: s })).ok, false, s);
    assert.equal(tx.isMarked("b"), false, s);
  }
  const tx = makeTx();
  tx.markDisconnected("b");
  const map = states();
  map.delete("b");
  assert.equal(tx.tryBegin("a", map).ok, true);
  assert.equal(tx.isMarked("b"), true);
});

test("a state entry cannot carry its own disconnection mark", () => {
  const map = states({ b: "offline" });
  map.get("b").disconnectedMark = true;
  assert.equal(makeTx().tryBegin("a", map).ok, false);
});

test("rxConfirmedAt must be a finite number that is not stale", () => {
  const tx = makeTx([r("a"), r("b")], { maxRxAgeMs: 50 });
  const fresh = () => st("rx", { rxConfirmedAt: 90 });
  for (const at of [Number.NaN, Infinity, "1", 40, 101, undefined]) {
    const map = new Map([["a", fresh()], ["b", st("rx", { rxConfirmedAt: at })]]);
    assert.equal(tx.check("a", map).ok, false, String(at));
  }
  assert.equal(tx.check("a", new Map([["a", fresh()], ["b", st("rx", { rxConfirmedAt: 60 })]])).ok, true);
  assert.equal(makeTx().check("a", new Map([["a", st("rx", { rxConfirmedAt: -9901 })], ["b", st()], ["c", st()]])).ok, false);
});

test("check() never reserves, endAll() releases everything", () => {
  const tx = makeTx();
  assert.equal(tx.check("a", allRx).ok, true);
  assert.equal(tx.check("a", allRx).ok, true);
  assert.equal(tx.tryBegin("a", allRx).ok, true);
  assert.equal(tx.check("b", allRx).reason, "GROUP_BUSY");
  tx.endAll();
  assert.equal(tx.tryBegin("b", allRx).ok, true);
});

test("groupsOf deduplicates radio ids", () => {
  assert.deepEqual(sorted(groupsOf([r("a"), r("a"), r("b", ["x"], true)])), [["a"], ["b"]]);
});

test("a radio without confirmed reception blocks its group", () => {
  const map = states();
  map.get("b").rxConfirmedAt = null;
  assert.equal(makeTx().tryBegin("a", map).ok, false);
  map.get("b").rxConfirmedAt = 1;
  map.delete("b");
  assert.equal(makeTx().tryBegin("a", map).ok, false);
});

test("the requesting radio itself must be in confirmed rx", () => {
  assert.equal(makeTx().tryBegin("a", states({ a: "rx-only" })).ok, false);
  assert.equal(makeTx().tryBegin("zzz", allRx).ok, false);
});

test("the physical-disconnection mark is cleared on reappearing, on config change and on restart", () => {
  const map = states({ b: "offline" });
  let tx = makeTx();
  tx.markDisconnected("b");
  assert.equal(tx.tryBegin("a", map).ok, true);
  tx.end("a");
  tx.radioAppeared("b");
  assert.equal(tx.tryBegin("a", map).ok, false);
  tx.markDisconnected("b");
  tx.end("a");
  tx.radioConfigChanged("b");
  assert.equal(tx.tryBegin("a", map).ok, false);
  tx.markDisconnected("b");
  tx = makeTx();
  assert.equal(tx.tryBegin("a", map).ok, false);
});

test("interleaved tryBegin calls in the same tick give only one reservation", async () => {
  const tx = makeTx();
  const results = await Promise.all(["a", "b", "c"].map(id => Promise.resolve().then(() => tx.tryBegin(id, allRx))));
  assert.equal(results.filter(result => result.ok).length, 1);
});

test("the store keeps per-radio resources, validates them and survives a reload and a backup copy", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "res-"));
  try {
    initAccessStore({ dir, agentName: "Agent", station: { name: "Station", timeZone: "UTC", radioId: "rig1" } });
    const store = createAccessStore({ dir });
    const stationId = store.data().stations[0].id;
    assert.deepEqual(store.radioResources(stationId, "rig1"), { radioId: "rig1", resources: null, isolated: false });
    store.setRadioResources(stationId, "rig1", { resources: ["ant-1", "amp"], isolated: true });
    assert.deepEqual(createAccessStore({ dir }).radioResources(stationId, "rig1"), { radioId: "rig1", resources: ["ant-1", "amp"], isolated: true });
    const bad = [
      { resources: null, isolated: true }, { resources: ["A B"], isolated: false }, { resources: ["a", "a"], isolated: false },
      { resources: Array.from({ length: 17 }, (_, i) => `r${i}`), isolated: false }, { resources: [], isolated: "yes" },
      { resources: ["x"], isolated: true, extra: 1 }
    ];
    for (const value of bad) assert.throws(() => store.setRadioResources(stationId, "rig1", value), { code: "VALUE_INVALID" });
    assert.throws(() => store.setRadioResources(stationId, "nope", { resources: [], isolated: false }), { code: "VALUE_INVALID" });
    assert.throws(() => store.setRadioResources("sta_0000000000000000", "rig1", { resources: [], isolated: false }), { code: "STATION_NOT_FOUND" });
    assert.deepEqual(store.radioResources(stationId, "rig1").resources, ["ant-1", "amp"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
