"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor, sleep } = require("./helpers/remote-2a.cjs");
const { createCentral, productionOptions } = require("../remote-central.cjs");
const { V2_ROUTES, CENTRAL_ROUTES } = require("../remote-v2-routes.cjs");

const LIMIT = { timeout: 90_000 };
const withEnv = (options, body) => async () => {
  const env = await startCentral(options);
  try { await body(env); } finally { await env.cleanup(); }
};
const SHARED_TX = { ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true };

test("3 radios in 2 stations: one control per radio and one radio per client", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  assert.equal((await env.claim(env.a, "s2r1")).status, 409);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
}));

test("a client with two sessions still controls one radio", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const second = { ...env.a, token: env.login(env.a) };
  assert.notEqual(second.token, env.a.token);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(second, "s2r1")).status, 409);
  assert.equal((await env.claim(second, "s1r2")).status, 409);
}));

test("GET /api/v2/stations lists every station and radio with its state", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const reply = await env.stations(env.a);
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.json.stations.flatMap(station => station.radios).sort(), ["s1r1", "s1r2", "s2r1"]);
  assert.ok(reply.json.stations.every(station => station.radioStates.every(radio => radio.state === "rx")));
  assert.equal((await env.call("GET", "/api/v2/stations", {})).status, 401);
}));

test("a radio id that does not exist is 404 and a missing one is 400 with several radios", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  assert.equal((await env.claim(env.a, "nope")).status, 404);
  assert.equal((await env.claim(env.a, undefined)).status, 400);
}));

test("never two TX in a group, also with interleaved requests", LIMIT, withEnv(SHARED_TX, async env => {
  const [x, y] = await Promise.all([env.ptt(env.a, "s1r1"), env.ptt(env.b, "s2r1")]);
  assert.equal([x, y].filter(reply => reply.status === 200).length, 1, JSON.stringify([x.json, y.json]));
  const keyed = ["s1r1", "s2r1"].filter(id => keyingLines(env.radio(id)).length > 0);
  assert.equal(keyed.length, 1);
}));

test("a stop is accepted from the other client and ends the reservation", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.notEqual((await env.ptt(env.b, "s2r1")).status, 200);
  assert.equal((await env.ptt(env.b, "s2r1", false)).status, 200);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
}));

test("an offline radio blocks TX of its group", LIMIT, withEnv({ ...SHARED_TX }, async env => {
  await env.radio("s1r2").close();
  await waitFor(() => env.central.stateOf("s1r2") !== "rx", 15_000);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("a hung radio agent blocks TX of its group", LIMIT, withEnv({ ...SHARED_TX, hung: ["s1r2"] }, async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "offline", 15_000);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 403);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("an isolated radio is not blocked by an offline radio of another group", LIMIT, withEnv({
  ...SHARED_TX, resources: { s1r1: { resources: ["a"], isolated: true }, s1r2: { resources: ["b"], isolated: true }, s2r1: { resources: ["c"], isolated: true } }
}, async env => {
  await env.radio("s1r2").close();
  await waitFor(() => env.central.stateOf("s1r2") !== "rx", 15_000);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await env.ptt(env.a, "s1r1", false);
}));

test("phase 1 single-radio clients keep working without ?radio", LIMIT, withEnv({ stations: [{ id: "s1", radios: ["only"] }] }, async env => {
  const state = await env.get("/api/state", env.a);
  assert.equal(state.status, 200);
  assert.equal((await env.cmd({ cmd: "freq", value: 7_100_000 }, env.a)).status, 200);
  assert.equal((await env.get("/api/me", env.a)).json.radio, "only");
}));

test("the production central refuses injected fork, txPermit and TX options", () => {
  for (const key of ["fork", "txPermit", "testTxPermit", "txEnabled", "txGate"]) {
    assert.throws(() => productionOptions([], { [key]: () => ({}) }), /transmisi/);
  }
  assert.throws(() => productionOptions(["--tx-gate", "1"]), /no admitido/i);
  assert.throws(() => productionOptions(["--allow-tx", "1"]), /no admitido/i);
  assert.throws(() => createCentral({ configDir: "x", fork: "nope" }), /fork/);
  assert.throws(() => createCentral({ configDir: "x", txPermit: {} }), /txPermit/);
});

test("in normal use no request can ever key a radio", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, permission: { control: true, transmit: true } }, async env => {
  for (const body of [{ cmd: "ptt", value: true, window: "0123456789abcdef0123456789abcdef", press: 1 }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.equal((await env.cmd(body, env.a, { radio: "s1r1" })).status, 403, JSON.stringify(body));
  }
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.deepEqual(keyingLines(env.radio(id)), []);
}));

test("control is kept while the client listens and withdrawn without a connection", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, controlIdleMs: 600 }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const events = await env.openEvents(env.a, "s1r1");
  assert.equal(events.status, 200);
  await sleep(1500);
  assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id);
  events.request.destroy();
  await events.closed;
  await waitFor(() => env.central.control.holder("s1r1") === null, 10_000);
  assert.equal((await env.claim(env.b, "s1r1")).status, 200);
}));

test("revoking a client releases the PTT before the control is dropped", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(keyingLines(env.radio("s1r1")).length > 0);
  env.central.store.revokeClient(env.a.id);
  await waitFor(() => env.central.control.holder("s1r1") === null, 10_000);
  assert.ok(!env.radio("s1r1").ptt);
}));

test("a blocked radio is unlocked only by the administrator after RX is confirmed", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  env.radio("s1r1").stuckPtt = true;
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const release = await env.release(env.a, "s1r1");
  assert.equal(release.status, 200);
  assert.equal(env.central.control.isBlocked("s1r1"), false);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
}));

test("route tables: the central adds only the claim route", () => {
  assert.deepEqual(Object.keys(CENTRAL_ROUTES).filter(route => !(route in V2_ROUTES)), ["POST /api/v2/control/claim"]);
});
