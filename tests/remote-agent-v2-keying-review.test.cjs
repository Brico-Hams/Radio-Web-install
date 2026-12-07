"use strict";
// Independent review of phase 1 task 5 (PR 15, review 6205633490): probes Q1-Q9 and Q3b, plus K4 and K8.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = "..";
const { startV2, keyingLines, waitFor, sleep, WINDOW } = require(R + "/tests/helpers/remote-v2.cjs");
async function setup(t, o) { const env = await startV2(o); t.after(() => env.cleanup()); return env; }
const W2 = "fedcba9876543210fedcba9876543210";
const on = (env, w, p, c = env.a) => env.cmd({ cmd: "ptt", value: true, window: w, press: p }, c);
const off = (env, w, p, c = env.a) => env.cmd({ cmd: "ptt", value: false, window: w, press: p }, c);
const beat = (env, body, c = env.a) => env.call("POST", "/api/heartbeat", { token: c.token, body });
function fakeAudio() { const s = new Set(); return { rx: true, tx: true, written: [], subscribe(e) { s.add(e); return () => s.delete(e); }, txWrite() { return true; }, txBegin() {}, txRelease() {}, close() {} }; }

test("Q1 an invalid key-down (400) does not take control from others", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  const b = env.addClient({});
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW })).status, 400);
  assert.equal((await env.freq(b)).status, 200, "b blocked by a refused key-down");
});

test("Q2 a refused repeated press (409) does not take control either", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 3)).status, 200);
  assert.equal((await off(env, WINDOW, 3)).status, 200);
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: env.a.token })).status, 200);
  const b = env.addClient({});
  assert.equal((await on(env, WINDOW, 3)).status, 409);
  assert.equal((await env.freq(b)).status, 200, "b blocked by a refused press");
});

test("Q3 after a CW finishes on its own, a new press can key", async t => {
  const { findRadio } = require(R + "/remote-catalog.cjs");
  const ftx = findRadio("yaesu-ftx-1");
  const env = await setup(t, { txEnabled: true, cwEnabled: true, txGate: () => null, permission: { transmit: true }, radioId: ftx.id, radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  const r = await env.cmd({ cmd: "cw", text: "E", wpm: 60, window: WINDOW, press: 1 });
  assert.equal(r.status, 200, r.text);
  const stop = Date.now() + 4000;
  while (Date.now() < stop) { await beat(env, { window: WINDOW, press: 1 }); await sleep(200); }
  const n = await on(env, WINDOW, 2);
  assert.equal(n.status, 200, "stuck press after CW: " + n.text);
  await off(env, WINDOW, 2);
});

test("Q4 PTT dropped by heartbeat timeout frees the press for the next one", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  await waitFor(() => env.rig.ptt === 0, 3000);
  assert.equal((await on(env, WINDOW, 2)).status, 200);
  await off(env, WINDOW, 2);
});

test("Q5 latency probe body {} and empty body never keep PTT", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  const pending = new Set();
  const track = promise => { const p = promise.catch(() => {}); pending.add(p); p.finally(() => pending.delete(p)); };
  const iv = setInterval(() => { track(beat(env, {})); track(env.call("POST", "/api/heartbeat", { token: env.a.token })); track(beat(env, { window: WINDOW, press: "1" })); }, 120);
  try { await waitFor(() => env.rig.ptt === 0, 2500); } finally { clearInterval(iv); await Promise.all(pending); }
});

test("Q6 a stop from a session with no permission releases a held press and its late key-down", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  const nobody = env.addClient(null);
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await env.cmd({ cmd: "ptt", value: false }, nobody)).status, 200);
  await waitFor(() => env.rig.ptt === 0);
  assert.equal(env.agent.snapshot("").ptt, false);
  assert.equal((await on(env, WINDOW, 1)).status, 409);
  assert.equal((await on(env, WINDOW, 2)).status, 200);
  await off(env, WINDOW, 2);
});

test("Q7 end of session releases PTT and forgets windows", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 9)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  env.agent.store.revokeClient(env.a.id);
  await waitFor(() => env.rig.ptt === 0);
});

test("Q8 closing the audio of the window that holds PTT releases it (plan step 1)", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true }, audioService: fakeAudio() });
  const ws = await env.openAudio(env.a, { window: WINDOW });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  let beating = true;
  // The loop is awaited before the test ends, so no request outlives the agent.
  const loop = (async () => { while (beating) { await beat(env, { window: WINDOW, press: 1 }).catch(() => {}); await sleep(150); } })();
  ws.close?.(); ws.socket?.destroy?.();
  try { await waitFor(() => env.rig.ptt === 0, 1500); } finally { beating = false; await loop; }
});

test("Q9 phase 1 default: key-downs with valid window/press are still 403 and nothing keys", async t => {
  const env = await setup(t, { txEnabled: true, cwEnabled: true, permission: { transmit: true } });
  let p = 1;
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.equal((await env.cmd({ ...body, window: WINDOW, press: p++ })).status, 403);
  }
  assert.equal((await beat(env, { window: WINDOW, press: 1 })).status, 200);
  await sleep(200);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("Q3b after a Hamlib tune ends on its own, a new press can key", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true }, tuneMaxSeconds: 1 });
  const r = await env.cmd({ cmd: "tune", window: WINDOW, press: 1 });
  assert.equal(r.status, 200, r.text);
  await sleep(2500);
  assert.equal(env.agent.pressHolder(), null, "a tune that ended on its own kept its press");
  const n = await on(env, WINDOW, 2);
  assert.equal(n.status, 200, "stuck press after tune: " + n.text);
  await off(env, WINDOW, 2);
});

test("K4 a session that ends forgets its windows, so the next session starts clean", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 5)).status, 200);
  assert.equal((await off(env, WINDOW, 5)).status, 200);
  assert.equal((await on(env, WINDOW, 5)).status, 409, "same press, same session");
  env.agent.store.suspendAllClients();
  await waitFor(() => !env.agent.auth.hasSession(env.a.id));
  env.agent.store.confirmClient(env.a.id);
  env.a.token = env.login(env.a);
  assert.equal(env.agent.pressHolder(), null);
  assert.equal((await on(env, WINDOW, 1)).status, 200, "windows of the ended session were not forgotten");
  await off(env, WINDOW, 1);
});

test("K8 a key-down the agent refuses after reserving its press closes that press", async t => {
  const env = await setup(t, { txEnabled: true, cwEnabled: false, txGate: () => null, permission: { transmit: true } });
  const r = await env.cmd({ cmd: "cw", text: "CQ", window: WINDOW, press: 1 });
  assert.equal(r.status, 403, r.text);
  assert.equal(env.agent.pressHolder(), null, "a refused CW left its press active");
  assert.equal((await on(env, WINDOW, 1)).status, 409, "a closed press cannot start later");
});

test("A and B: the press of a finished CW is closed, and a refused press never holds control", async t => {
  const { findRadio } = require(R + "/remote-catalog.cjs");
  const ftx = findRadio("yaesu-ftx-1");
  const env = await setup(t, { txEnabled: true, cwEnabled: true, txGate: () => null, permission: { transmit: true }, radioId: ftx.id, radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  assert.equal((await env.cmd({ cmd: "cw", text: "E", wpm: 60, window: WINDOW, press: 1 })).status, 200);
  assert.deepEqual(env.agent.pressHolder(), { clientId: env.a.id, press: 1 });
  await waitFor(() => env.agent.pressHolder() === null, 4000);
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: env.a.token })).status, 200);
  const b = env.addClient({ transmit: true });
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: W2, press: 0 }, b)).status, 400);
  assert.equal((await env.freq()).status, 200, "a refused key-down from b took the control");
});

test("A: a Hamlib tune that the radio ends by itself closes its press while heartbeats still arrive", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  let beating = true;
  const loop = (async () => { while (beating) { await beat(env, { window: WINDOW, press: 1 }).catch(() => {}); await sleep(100); } })();
  try {
    const r = await env.cmd({ cmd: "tune", window: WINDOW, press: 1 });
    assert.equal(r.status, 200, r.text);
    env.rig.ptt = 1;
    await sleep(700);
    assert.deepEqual(env.agent.pressHolder(), { clientId: env.a.id, press: 1 });
    env.rig.ptt = 0;
    await waitFor(() => env.agent.pressHolder() === null, 3000);
  } finally { beating = false; await loop; }
});

test("Q10 while one window holds PTT, another window of the same client cannot start a press", async t => {
  const env = await setup(t, { txEnabled: true, txGate: () => null, permission: { transmit: true } });
  assert.equal((await on(env, WINDOW, 1)).status, 200);
  await waitFor(() => env.rig.ptt === 1);
  assert.equal((await on(env, W2, 1)).status, 409);
  assert.deepEqual(env.agent.pressHolder(), { clientId: env.a.id, press: 1 });
  await off(env, WINDOW, 1);
});
