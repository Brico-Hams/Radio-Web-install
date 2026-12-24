"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createTurns, OFFER_MS, ABSENT_MS } = require("../remote-turns.cjs");
const { startCentral, THREE_RADIOS_TWO_STATIONS } = require("./helpers/remote-2a.cjs");

const A = { clientId: "a", operatorId: "opA" };
const B = { clientId: "b", operatorId: "opB" };
const C = { clientId: "c", operatorId: "opC" };
const MIN = 60_000;

function setup(stored = []) {
  const env = { wall: 1_800_000_000_000, mono: 0, state: { free: false, receiving: true }, saved: null, log: [] };
  env.turns = createTurns({ load: () => stored, save: next => { env.saved = structuredClone(next); }, log: entry => env.log.push(entry),
    radioState: () => env.state, wall: () => env.wall, mono: () => env.mono });
  return env;
}

test("the queue offers the radio in order and only when it is free and receiving", () => {
  const env = setup();
  assert.equal(env.turns.join("r", B).ok, true);
  assert.equal(env.turns.join("r", C).ok, true);
  assert.equal(env.turns.view("r", B).offerMs, null);
  env.state = { free: true, receiving: false };
  assert.equal(env.turns.view("r", B).offerMs, null, "no offer while reception is not confirmed");
  env.state.receiving = true;
  assert.equal(env.turns.view("r", B).offerMs, OFFER_MS);
  assert.equal(env.turns.view("r", C).position, 2);
  assert.equal(env.turns.refusal("r", A), "turn");
  assert.equal(env.turns.refusal("r", C), "turn");
  assert.equal(env.turns.refusal("r", B), null);
  env.turns.taken("r", "b");
  env.state.free = false;
  assert.equal(env.turns.view("r", C).position, 1);
  assert.deepEqual(env.log.map(entry => entry.action), ["turn-join", "turn-join", "turn-offered"]);
});

test("an unused offer passes to the next, and an absent client loses its place", () => {
  const env = setup();
  env.turns.join("r", B); env.turns.join("r", C);
  env.state = { free: true, receiving: true };
  env.turns.view("r", B);
  for (let step = 0; step < 3; step++) { env.mono += OFFER_MS / 3; env.turns.seen("b"); env.turns.seen("c"); }
  assert.equal(env.turns.refusal("r", C), null);
  assert.equal(env.turns.view("r", B).position, 0);
  env.mono += ABSENT_MS;
  assert.equal(env.turns.refusal("r", A), null, "nobody is waiting any more");
});

test("a free radio needs no turn", () => {
  const env = setup();
  env.state.free = true;
  assert.deepEqual(env.turns.join("r", A), { ok: false, reason: "free" });
});

test("reservations: limits, overlap, owner only, privacy and persistence", () => {
  const env = setup();
  const start = env.wall + 30 * MIN;
  const bad = [[start, start + MIN], [start, start + 5 * 60 * MIN], [env.wall - 5 * MIN, start], [env.wall + 15 * 86_400_000, env.wall + 15 * 86_400_000 + 30 * MIN], [start + 0.5, start + 30 * MIN], ["x", null]];
  for (const [from, to] of bad) assert.equal(env.turns.reserve("r", { ...A, start: from, end: to }).reason, "time");
  const made = env.turns.reserve("r", { ...A, start, end: start + 30 * MIN });
  assert.equal(made.ok, true);
  assert.equal(env.saved.length, 1);
  assert.equal(env.turns.reserve("r", { ...B, start: start + 10 * MIN, end: start + 40 * MIN }).reason, "overlap");
  assert.equal(env.turns.reserve("r2", { ...B, start, end: start + 30 * MIN }).ok, true);
  assert.deepEqual(env.turns.view("r", B).reservations, [{ start, end: start + 30 * MIN, mine: false }]);
  assert.equal(env.turns.refusal("r", B), null, "not started yet");
  env.wall = start + MIN;
  assert.equal(env.turns.refusal("r", B), "reserved");
  assert.equal(env.turns.refusal("r", A), null);
  assert.equal(env.turns.cancel("r", { id: made.id, ...B }).reason, "unknown");
  const again = setup(env.saved);
  again.wall = env.wall;
  assert.equal(again.turns.refusal("r", B), "reserved", "survives a restart");
  assert.equal(env.turns.cancel("r", { id: made.id }).ok, true, "the administrator may remove it");
  for (let index = 1; index <= 5; index++) assert.equal(env.turns.reserve("r", { ...A, start: start + index * 60 * MIN, end: start + index * 60 * MIN + 30 * MIN }).ok, true);
  assert.equal(env.turns.reserve("r", { ...A, start: start + 9 * 60 * MIN, end: start + 9 * 60 * MIN + 30 * MIN }).reason, "limit");
});

test("a failed save changes nothing, and damaged stored entries are ignored", () => {
  const turns = createTurns({ load: () => [null, { id: 1 }], save: () => { throw new Error("disk"); }, radioState: () => ({ free: true, receiving: true }) });
  const start = Date.now() + MIN;
  assert.throws(() => turns.reserve("r", { ...A, start, end: start + 30 * MIN }), /disk/);
  assert.deepEqual(turns.list(), []);
});

test("central: turn after a confirmed release, reservation gate, no holder is cut", { timeout: 90_000 }, async () => {
  const env = await startCentral(THREE_RADIOS_TWO_STATIONS);
  try {
    const post = (client, body) => env.call("POST", "/api/v2/turns", { token: client.token, body });
    const mine = async (client, radio) => (await env.get("/api/v2/turns", client)).json.radios.find(item => item.id === radio);
    assert.equal((await env.call("GET", "/api/v2/turns", {})).status, 401);
    assert.equal((await post(env.b, { action: "join", radio: "s1r1" })).status, 409, "free radio");
    assert.equal((await env.claim(env.a, "s1r1")).status, 200);
    assert.equal((await post(env.b, { action: "join", radio: "s1r1" })).status, 200);
    assert.equal((await mine(env.b, "s1r1")).holder, "other");
    assert.equal((await env.claim(env.b, "s1r1")).status, 409);
    assert.equal((await env.release(env.a, "s1r1")).status, 200);
    assert.ok((await mine(env.b, "s1r1")).offerMs > 0);
    const early = await env.claim(env.a, "s1r1");
    assert.equal(early.status, 409);
    assert.match(early.json.error, /turno/);
    assert.equal((await env.claim(env.b, "s1r1")).status, 200);
    assert.equal((await mine(env.b, "s1r1")).position, 0);
    const start = Date.now();
    const made = await post(env.a, { action: "reserve", radio: "s1r1", start, end: start + 30 * MIN });
    assert.equal(made.status, 200, made.text);
    assert.equal((await env.claim(env.b, "s1r1")).status, 200, "the holder keeps the control");
    assert.equal((await env.release(env.b, "s1r1")).status, 200);
    const refused = await env.claim(env.b, "s1r1");
    assert.equal(refused.status, 409);
    assert.match(refused.json.error, /reservad/);
    assert.equal((await post(env.b, { action: "cancel", radio: "s1r1", id: made.json.id })).status, 404);
    assert.equal((await post(env.a, { action: "cancel", radio: "s1r1", id: made.json.id })).status, 200);
    assert.equal((await env.claim(env.b, "s1r1")).status, 200);
    for (const body of [{}, { action: "join" }, { action: "join", radio: "s1r1", extra: 1 }, { action: "nope", radio: "s1r1" }, null]) assert.equal((await post(env.a, body)).status, 400);
    assert.equal((await post(env.a, { action: "join", radio: "nope" })).status, 404);
  } finally { await env.cleanup(); }
});
