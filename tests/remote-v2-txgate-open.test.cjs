"use strict";
// Phase 2a, task 10 item 7: with the test-only gate open (simulated radio only), every phase 1 protection still holds.
// Nothing in production opens the gate: only tests pass `txGate`.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startV2, keyingLines, waitFor, sleep, WINDOW } = require("./helpers/remote-v2.cjs");

const LIMIT = { timeout: 30_000 };
const W2 = "fedcba9876543210fedcba9876543210";
const on = (env, windowId, press, client = env.a) => env.cmd({ cmd: "ptt", value: true, window: windowId, press }, client);
const off = (env, windowId, press, client = env.a) => env.cmd({ cmd: "ptt", value: false, window: windowId, press }, client);
const beat = (env, body, client = env.a) => env.call("POST", "/api/heartbeat", { token: client.token, body });

async function open(t, options = {}) {
  const env = await startV2({ txEnabled: true, cwEnabled: true, txGate: () => null, permission: { transmit: true }, ...options });
  t.after(() => env.cleanup());
  return env;
}

function fakeAudio() {
  const subscribers = new Set();
  const audio = { rx: true, tx: true, written: [], subscribe(entry) { subscribers.add(entry); return () => subscribers.delete(entry); }, txWrite(packet) { audio.written.push(packet); return true; }, txBegin() {}, txRelease() {}, close() {} };
  return audio;
}

test("gate open: without the transmit permission nothing keys, and the permission is checked before the body is used", LIMIT, async t => {
  const env = await open(t, { permission: { transmit: false } });
  let press = 1;
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.equal((await env.cmd({ ...body, window: WINDOW, press: press++ })).status, 403, JSON.stringify(body));
  }
  const nobody = env.addClient(null);
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: press++ }, nobody)).status, 403);
  await sleep(100);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.ptt, 0);
});

test("gate open: a key-down needs a window and a press, and the one that holds the press is the only one that keeps PTT", LIMIT, async t => {
  const env = await open(t);
  assert.equal((await env.cmd({ cmd: "ptt", value: true })).status, 400);
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await on(env, W2, 1)).status, 409, "a second window of the same client");
  const other = setInterval(() => { beat(env, { window: W2, press: 1 }).catch(() => {}); beat(env, {}).catch(() => {}); }, 150);
  try { await waitFor(() => env.rig.ptt === 0, 3000); } finally { clearInterval(other); }
  assert.equal((await on(env, WINDOW, 1)).status, 409, "a released press cannot start again");
});

test("gate open: one second without the client's heartbeat releases the PTT (HEARTBEAT_TIMEOUT_MS stays 1000)", LIMIT, async t => {
  const env = await open(t);
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  const keyedAt = Date.now();
  await waitFor(() => env.rig.ptt === 0, 3000);
  assert.ok(Date.now() - keyedAt < 2500, "the release took too long");
});

test("gate open: another client cannot take the control, can stop, and the stop needs no permission", LIMIT, async t => {
  const env = await open(t);
  const b = env.addClient({ transmit: true });
  const nobody = env.addClient(null);
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await on(env, WINDOW, 2, b)).status, 409);
  assert.equal((await env.freq(b)).status, 409, "b does not have the control");
  assert.equal((await off(env, W2, 77, nobody)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
  assert.equal((await env.cmd({ cmd: "cwstop" }, nobody)).status, 200);
});

test("gate open: ending the client's access releases the PTT first", LIMIT, async t => {
  const env = await open(t);
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  env.agent.store.revokeClient(env.a.id);
  await waitFor(() => env.rig.ptt === 0, 3000);
  assert.equal((await on(env, WINDOW, 2)).status, 401, "the session is gone");
});

test("gate open: closing the gate again refuses every key-down and still accepts every stop", LIMIT, async t => {
  let gate = null;
  const env = await open(t, { txGate: () => gate });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  gate = "closed";
  assert.equal((await off(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
  let press = 2;
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.notEqual((await env.cmd({ ...body, window: WINDOW, press: press++ })).status, 200, JSON.stringify(body));
  }
  for (const body of [{ cmd: "ptt", value: false }, { cmd: "cwstop" }, { cmd: "amp", value: "standby" }]) {
    assert.equal((await env.cmd(body)).status, 200, JSON.stringify(body));
  }
  assert.equal(env.rig.ptt, 0);
  assert.ok(!env.rig.log.slice(env.rig.log.lastIndexOf("T 0")).includes("T 1"), "nothing keyed after the gate closed");
});

test("gate open: levels and functions keep the listener-only rules and never raise the power or start the tuner", LIMIT, async t => {
  const env = await open(t);
  for (const body of [{ cmd: "level", name: "RFPOWER", value: 1 }, { cmd: "func", name: "TUNER", on: true }]) {
    assert.notEqual((await env.cmd(body)).status, 200, JSON.stringify(body));
  }
  await sleep(100);
  assert.deepEqual(keyingLines(env.rig), []);
  assert.equal(env.rig.levels.RFPOWER, 0.4);
  assert.equal(env.rig.funcs.TUNER, 0);
});

test("gate open: audio from the client is never written to the transmitter", LIMIT, async t => {
  const audio = fakeAudio();
  const env = await open(t, { audioService: audio });
  const ws = await env.openAudio(env.a, { window: WINDOW });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  ws.sendFrame(2, Buffer.alloc(640, 1));
  await sleep(200);
  assert.equal(audio.written.length, 0);
  await off(env, WINDOW, 1);
  ws.close?.();
});
