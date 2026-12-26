"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { txPermit } = require("../remote-txpermit.cjs");
const { parseArgs } = require("../remote-agent.cjs");
const { startV2, keyingLines, WINDOW } = require("./helpers/remote-v2.cjs");

const ALL_OK = Object.freeze({
  radio: { adminTxEnabled: true, physicalProtection: { txTimeLimitOrCutoff: true, groupInterlock: true }, noForwardingConfirmed: true },
  groupShared: true,
  entry: "lan",
  client: { id: "cl1", active: true, operatorId: "op1" },
  controlHolder: "cl1",
  permission: { transmit: true, bands: ["20m", "40m"], maxPowerW: 50 },
  request: { band: "20m", powerW: 20 },
  groupTx: { ok: true, reason: null },
  existingGuards: null
});

const CONDITIONS = [
  ["radio", { ...ALL_OK.radio, adminTxEnabled: false }],
  ["radio", { ...ALL_OK.radio, adminTxEnabled: undefined }],
  ["radio", { ...ALL_OK.radio, noForwardingConfirmed: false }],
  ["radio", { ...ALL_OK.radio, physicalProtection: { txTimeLimitOrCutoff: false, groupInterlock: true } }],
  ["radio", { ...ALL_OK.radio, physicalProtection: { txTimeLimitOrCutoff: true, groupInterlock: false } }],
  ["radio", { ...ALL_OK.radio, physicalProtection: undefined }],
  ["radio", undefined],
  ["entry", "tor"],
  ["client", { id: "cl1", active: false, operatorId: "op1" }],
  ["controlHolder", "op1"],
  ["existingGuards", undefined],
  ["client", undefined],
  ["controlHolder", "op2"],
  ["controlHolder", null],
  ["permission", { ...ALL_OK.permission, transmit: false }],
  ["permission", undefined],
  ["request", { band: "10m", powerW: 20 }],
  ["request", { band: "20m", powerW: 51 }],
  ["request", { band: "20m", powerW: Number.NaN }],
  ["groupTx", { ok: false, reason: "busy" }],
  ["groupTx", undefined],
  ["existingGuards", "TX no disponible en este modo."],
  ["permission", { ...ALL_OK.permission, maxPowerW: undefined }],
  ["permission", { ...ALL_OK.permission, maxPowerW: Infinity }],
  ["permission", { ...ALL_OK.permission, bands: "20m" }],
  ["permission", { ...ALL_OK.permission, bands: ["20m", 5] }],
  ["request", { band: "20m", powerW: -1 }],
  ["request", { band: "20m", powerW: Infinity }],
  ["request", undefined],
  ["radio", { ...ALL_OK.radio, noForwardingConfirmed: undefined }],
  ["client", { active: true, operatorId: "op1" }],
  ["client", { id: "cl1", active: true }],
  ["client", { id: "", active: true, operatorId: "op1" }],
  ["client", { id: "cl1", active: true, operatorId: 7 }]
];

test("existingGuards text is never returned verbatim", () => {
  const reason = txPermit({ ...ALL_OK, existingGuards: "cl1/op1" });
  assert.equal(reason, "Una protección actual impide transmitir.");
  assert.doesNotMatch(reason, /op1|cl1/);
});

test("missing or hostile input never throws", () => {
  for (const input of [undefined, null, {}, { radio: { adminTxEnabled: true } }, { ...ALL_OK, permission: null, request: null }]) {
    assert.doesNotThrow(() => txPermit(input));
    assert.equal(typeof txPermit(input), "string");
  }
});

test("every condition alone refuses TX", () => {
  for (const [field, bad] of CONDITIONS) {
    const reason = txPermit({ ...ALL_OK, [field]: bad });
    assert.equal(typeof reason, "string", field);
    assert.ok(reason.length > 0 && reason.length < 200, field);
  }
  assert.equal(txPermit(ALL_OK), null);
});

test("TX over any entry other than the LAN is refused", () => {
  for (const entry of ["tor", "relay", "unknown", "", null, undefined]) assert.notEqual(txPermit({ ...ALL_OK, entry }), null);
});

test("txPermit entries: the relay needs transmitRemote, nothing else passes", () => {
  const REFUSAL = "La TX solo se admite desde la red local o el relé con permiso.";
  const withRemote = value => ({ ...ALL_OK, permission: { ...ALL_OK.permission, transmitRemote: value } });
  assert.equal(txPermit({ ...ALL_OK, entry: "lan" }), null);
  assert.equal(txPermit({ ...withRemote(false), entry: "lan" }), null);
  assert.equal(txPermit({ ...withRemote(true), entry: "relay" }), null);
  for (const value of [false, undefined, "true", 1, null]) assert.equal(txPermit({ ...withRemote(value), entry: "relay" }), REFUSAL);
  for (const entry of ["other", "tor", "", null, undefined, "LAN", "Relay"]) {
    assert.equal(txPermit({ ...withRemote(true), entry }), REFUSAL, String(entry));
  }
  // The relay entry still has to pass every other condition.
  assert.notEqual(txPermit({ ...withRemote(true), entry: "relay", request: { band: "20m", powerW: 51 } }), null);
  assert.notEqual(txPermit({ ...withRemote(true), entry: "relay", controlHolder: "x" }), null);
});

test("a booking or a permission never widens band or power limits", () => {
  assert.notEqual(txPermit({ ...ALL_OK, request: { band: "20m", powerW: 51 } }), null);
  assert.notEqual(txPermit({ ...ALL_OK, permission: { ...ALL_OK.permission, bands: [] } }), null);
  assert.notEqual(txPermit({ ...ALL_OK, groupTx: { ok: true, reason: null }, request: { band: "80m", powerW: 1 } }), null);
});

test("the group interlock is only required for shared groups", () => {
  const radio = { ...ALL_OK.radio, physicalProtection: { txTimeLimitOrCutoff: true, groupInterlock: false } };
  assert.equal(txPermit({ ...ALL_OK, radio, groupShared: false }), null);
  assert.notEqual(txPermit({ ...ALL_OK, radio, groupShared: true }), null);
  assert.notEqual(txPermit({ ...ALL_OK, radio, groupShared: undefined }), null);
});

test("the first failing condition is reported and the text carries no ids", () => {
  const first = txPermit({ ...ALL_OK, radio: { ...ALL_OK.radio, adminTxEnabled: false }, entry: "tor" });
  const second = txPermit({ ...ALL_OK, entry: "tor" });
  assert.notEqual(first, second);
  assert.doesNotMatch(String(txPermit({ ...ALL_OK, controlHolder: "op2" })), /op1|op2|cl1/);
  assert.doesNotThrow(() => txPermit(undefined));
  assert.notEqual(txPermit(undefined), null);
});

test("nothing in production opens TX in v2", async t => {
  assert.throws(() => parseArgs(["--tx-gate"]));
  // The reserved fields are not configuration: they must be ignored.
  const env = await startV2({ txEnabled: true, allowTx: true, config: { adminTxEnabled: true, physicalProtection: true, noForwardingConfirmed: true } });
  t.after(() => env.cleanup());
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 })).status, 403);
  assert.deepEqual(keyingLines(env.rig), []);
});
