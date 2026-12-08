"use strict";
// Phase 2a task 8: accessories and rotors in the central. Denied by default; while a radio of the group transmits no plug
// and no shared rotor changes; only a client holding control of a radio of the group moves the rotor; stops always work.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor } = require("./helpers/remote-2a.cjs");

const LIMIT = { timeout: 90_000 };
const SPLIT = {
  s1r1: { resources: ["ant-a"], isolated: true },
  s1r2: { resources: ["ant-a"], isolated: true },
  s2r1: { resources: ["ant-b"], isolated: true }
};
const withEnv = (options, body) => async () => {
  const rotor = fakeRotor();
  const devices = fakeDevices();
  const env = await startCentral({ rotorService: rotor, stationDevices: devices, ...options });
  env.rotor = rotor;
  env.devices = devices;
  try { await body(env); } finally { await env.cleanup(); }
};
function fakeRotor() {
  const calls = [];
  return { calls, async operate(body, clientId) { calls.push({ body, clientId }); return { ok: true, operation: body.operation }; }, release() {}, async snapshot() { return {}; } };
}
function fakeDevices() {
  const calls = [];
  const state = { hold: null };
  return {
    calls, state,
    async command(id, body) { calls.push({ id, body }); if (state.hold && body.command !== "stop") await state.hold; return { ok: true, id }; },
    async status() { return { devices: [] }; }, async safeAll() {}
  };
}
const rotor = (env, client, body, radio) => env.call("POST", `/api/rotor?radio=${radio}`, { token: client.token, body });
const device = (env, client, body, radio) => env.call("POST", `/api/devices/cmd?radio=${radio}`, { token: client.token, body });
const MOVE = { operation: "goto", azimuth_deg: 120, elevation_deg: 0, request_id: "req-1" };
const PLUG = { id: "plug1", command: "on" };

test("accessories and rotors are denied by default, and only the stops answer", LIMIT, async () => {
  const env = await startCentral(THREE_RADIOS_TWO_STATIONS);
  try {
    assert.equal((await env.claim(env.a, "s1r1")).status, 200);
    assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 403);
    assert.equal((await device(env, env.a, PLUG, "s1r1")).status, 403);
    assert.equal((await rotor(env, env.a, { operation: "stop" }, "s1r1")).status, 503);
    assert.equal((await device(env, env.a, { id: "plug1", command: "stop" }, "s1r1")).status, 503);
  } finally { await env.cleanup(); }
});

test("GET /api/rotor answers 503 rotor_not_configured when the central has no rotor", LIMIT, async () => {
  const env = await startCentral(THREE_RADIOS_TWO_STATIONS);
  try {
    const reply = await env.get("/api/rotor?radio=s1r1", env.a);
    assert.equal(reply.status, 503);
    assert.equal(reply.json.error, "rotor_not_configured");
  } finally { await env.cleanup(); }
});

test("only a client holding control of a radio of the group moves its rotor or changes a plug", LIMIT, withEnv({ resources: SPLIT }, async env => {
  const listener = env.addClient({ control: false });
  assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 403, "no control held yet");
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 200);
  assert.equal((await rotor(env, env.a, MOVE, "s1r2")).status, 200, "another radio of the same group");
  assert.equal((await device(env, env.a, PLUG, "s1r2")).status, 200);
  // b controls a radio of another group, a listener controls none.
  assert.equal((await rotor(env, env.b, MOVE, "s1r1")).status, 403);
  assert.equal((await device(env, env.b, PLUG, "s1r1")).status, 403);
  assert.equal((await rotor(env, listener, MOVE, "s1r1")).status, 403);
  assert.equal((await device(env, listener, PLUG, "s1r1")).status, 403);
  assert.equal((await rotor(env, env.b, MOVE, "s2r1")).status, 200);
  assert.deepEqual(env.rotor.calls.map(call => call.clientId), [env.a.id, env.a.id, env.b.id]);
  assert.equal(env.devices.calls.length, 1);
  assert.equal((await env.get("/api/state?radio=s1r1", listener)).status, 200);
}));

test("rotor and device bodies must be exact objects", LIMIT, withEnv({ resources: SPLIT }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.call("POST", "/api/rotor?radio=s1r1", { token: env.a.token, body: [MOVE] })).status, 403);
  assert.equal((await device(env, env.a, { id: "../x", command: "on" }, "s1r1")).status, 403);
  assert.equal((await device(env, env.a, { command: "on" }, "s1r1")).status, 403);
  assert.equal(env.rotor.calls.length + env.devices.calls.length, 0);
}));

test("while a radio of the group transmits nothing moves or changes, but every stop is accepted", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true }, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  // The default group shares everything, so the other station's radio is in the same group.
  for (const [client, radio] of [[env.a, "s1r1"], [env.b, "s2r1"]]) {
    assert.equal((await rotor(env, client, MOVE, radio)).status, 409, `rotor ${radio}`);
    assert.equal((await device(env, client, PLUG, radio)).status, 409, `plug ${radio}`);
  }
  assert.equal(env.rotor.calls.length + env.devices.calls.length, 0);
  assert.equal((await rotor(env, env.b, { operation: "stop" }, "s2r1")).status, 200);
  assert.equal((await device(env, env.b, { id: "plug1", command: "stop" }, "s2r1")).status, 200);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  assert.equal((await rotor(env, env.b, MOVE, "s2r1")).status, 200);
  assert.equal((await device(env, env.b, PLUG, "s2r1")).status, 200);
}));

test("a radio of another group may transmit while a rotor moves, and a rotor move is not a TX", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true, resources: SPLIT }, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  assert.equal((await rotor(env, env.b, MOVE, "s2r1")).status, 200);
  assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 409);
  assert.deepEqual(keyingLines(env.radio("s2r1")), []);
  await env.ptt(env.a, "s1r1", false);
}));

test("no radio of the group can start to transmit while a plug change is in flight", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true }, async env => {
  let release;
  env.devices.state.hold = new Promise(resolve => { release = resolve; });
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  const change = device(env, env.a, PLUG, "s1r1");
  await waitFor(() => env.devices.calls.length === 1, 5000);
  const refused = await env.ptt(env.b, "s2r1");
  assert.notEqual(refused.status, 200);
  assert.deepEqual(keyingLines(env.radio("s2r1")), []);
  release();
  assert.equal((await change).status, 200);
  assert.equal((await env.ptt(env.b, "s2r1")).status, 200);
  await env.ptt(env.b, "s2r1", false);
}));

test("losing control takes the rotor away from the client", LIMIT, withEnv({ resources: SPLIT }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 200);
  assert.equal((await env.release(env.a, "s1r1")).status, 200);
  assert.equal((await rotor(env, env.a, MOVE, "s1r1")).status, 403);
}));
