"use strict";
// Virtual panel spec decision 7: a rotor belongs to an antenna resource, not to one radio. Only a client holding a radio
// that uses that antenna moves it, never while any of those radios (or their groups) transmits; stops always work.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral } = require("./helpers/remote-2a.cjs");
const { validateConfig, rotorAgentConfig } = require("../remote-station.cjs");

const LIMIT = { timeout: 90_000 };
const SPLIT = {
  s1r1: { resources: ["ant-a"], isolated: true },
  s1r2: { resources: ["ant-a"], isolated: true },
  s2r1: { resources: ["ant-b"], isolated: true }
};
const MOVE = { operation: "goto", azimuth_deg: 120, elevation_deg: 0, request_id: "req-1" };
const fakeRotor = () => {
  const calls = [];
  return { calls, async operate(body, clientId) { calls.push({ body, clientId }); return { ok: true }; }, release() {}, async snapshot() { return {}; } };
};
const withEnv = (options, body) => async () => {
  const rotor = fakeRotor();
  const env = await startCentral({ rotorService: rotor, ...options });
  env.rotor = rotor;
  try { await body(env); } finally { await env.cleanup(); }
};
const move = (env, client, radio, body = MOVE) => env.call("POST", `/api/rotor?radio=${radio}`, { token: client.token, body });

test("a rotor on antenna ant-a moves only for holders of a radio using ant-a", LIMIT, withEnv({ resources: SPLIT, centralOptions: { rotorResource: "ant-a" } }, async env => {
  assert.equal((await env.claim(env.a, "s1r2")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  assert.equal((await move(env, env.a, "s1r2")).status, 200);
  assert.equal((await move(env, env.b, "s2r1")).status, 403, "ant-b does not carry the rotor");
  assert.equal((await move(env, env.b, "s1r1")).status, 403);
  assert.equal((await move(env, env.b, "s2r1", { operation: "stop" })).status, 200, "a stop always works");
  assert.deepEqual(env.rotor.calls.map(call => call.body.operation), ["goto", "stop"]);
}));

test("radios off the rotor's antenna do not see the rotor", LIMIT, withEnv({ resources: SPLIT, centralOptions: { rotorResource: "ant-a" } }, async env => {
  assert.equal((await env.get("/api/rotor?radio=s1r1", env.a)).status, 200);
  const other = await env.get("/api/rotor?radio=s2r1", env.a);
  assert.equal(other.status, 503);
  assert.equal(other.json.error, "rotor_not_configured");
}));

test("a rotor whose antenna no radio uses never moves", LIMIT, withEnv({ resources: SPLIT, centralOptions: { rotorResource: "ant-z" } }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await move(env, env.a, "s1r1")).status, 403);
  assert.equal(env.rotor.calls.length, 0);
}));

test("a legacy station rotor migrates to the only antenna resource in use", LIMIT, withEnv({
  resources: { s1r1: { resources: ["ant-a"], isolated: true }, s1r2: { resources: null, isolated: false } }
}, async env => {
  assert.equal((await env.claim(env.a, "s1r2")).status, 200);
  assert.equal((await move(env, env.a, "s1r2")).status, 403, "s1r2 does not use ant-a");
  assert.equal((await env.claim(env.b, "s1r1")).status, 200);
  assert.equal((await move(env, env.b, "s1r1")).status, 200);
}));

test("station config accepts a rotor antenna resource and hands it to the central", () => {
  const base = { radio: "yaesu-ftx-1", port: "COM3" };
  const config = validateConfig({ ...base, rotor: { id: "hygain-dcu-1", port: "COM7", resource: "ant-a" } });
  assert.equal(config.rotor.resource, "ant-a");
  assert.equal(rotorAgentConfig(config.rotor).resource, "ant-a");
  assert.equal(rotorAgentConfig({ id: "hygain-dcu-1", port: "COM7" }).resource, null);
  assert.throws(() => validateConfig({ ...base, rotor: { id: "hygain-dcu-1", port: "COM7", resource: "Ant A!" } }), /recurso/i);
});
