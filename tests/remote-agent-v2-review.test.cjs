"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
// Probe tests from the independent review of PR 15 (F3, F5, F10, F11 and the RX-only gate).
const { startV2, keyingLines, waitFor, sleep } = require("./helpers/remote-v2.cjs");
async function setup(t, o) { const env = await startV2(o); t.after(() => env.cleanup()); return env; }
function fakeAudio() {
  const subscribers = new Set();
  const audio = { rx: true, tx: true, subscribers, written: [], subscribe(e) { subscribers.add(e); return () => subscribers.delete(e); },
    txWrite(p) { audio.written.push(p); return true; }, txBegin() {}, txRelease() {}, close() {},
    packet() { for (const e of [...subscribers]) e.onPacket(Buffer.from([7, 7, 7])); } };
  return audio;
}
const closed = (p, what, ms = 4000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + " still open")), ms))]);

test("P1 stops work from a session with no permission at all, and send T 0", async t => {
  const env = await setup(t, {});
  const nobody = env.addClient(null);
  for (const body of [{ cmd: "ptt", value: false }, { cmd: "cwstop" }, { cmd: "amp", value: "standby" }]) {
    env.rig.log.length = 0;
    const r = await env.cmd(body, nobody);
    assert.equal(r.status, 200, JSON.stringify(body) + " " + r.text);
    assert.equal(r.json.state, undefined, "no state for a client that cannot listen");
    if (body.cmd !== "amp") await waitFor(() => env.rig.log.includes("T 0"));
  }
  assert.equal((await env.cmd({ cmd: "freq", value: 7100000 }, nobody)).status, 403);
  const rotor = await env.call("POST", "/api/rotor", { token: nobody.token, body: { operation: "stop" } });
  assert.notEqual(rotor.status, 401); assert.notEqual(rotor.status, 403);
});

test("P6 a stop from another session does not take control from the holder", async t => {
  const env = await setup(t, {});
  const b = env.addClient({ control: false });
  assert.equal((await env.freq(env.a)).status, 200);
  assert.equal((await env.cmd({ cmd: "ptt", value: false }, b)).status, 200);
  assert.equal((await env.freq(env.a, { value: 7_101_000 })).status, 200);
  const c = env.addClient({});
  assert.equal((await env.freq(c)).status, 409);
});

test("P2 revocation closes events and audio and releases control", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const b = env.addClient({});
  const events = await env.openEvents(env.a); const ws = await env.openAudio(env.a);
  assert.equal((await env.freq(env.a)).status, 200);
  env.agent.store.revokeClient(env.a.id);
  await Promise.all([closed(events.closed, "events"), closed(ws.waitClose(4000), "audio")]);
  assert.equal((await env.call("GET", "/api/state", { token: env.a.token })).status, 401);
  assert.equal((await env.freq(b)).status, 200);
});

test("P2b removing listen permission closes events and audio", async t => {
  const env = await setup(t, { audioService: fakeAudio() });
  const events = await env.openEvents(env.a); const ws = await env.openAudio(env.a);
  env.setPermission(env.a, { listen: false, control: false });
  await Promise.all([closed(events.closed, "events"), closed(ws.waitClose(4000), "audio")]);
});

test("P3 control/release: 200 frees control; 503 keeps it when RX is not confirmed; cannot release another's", async t => {
  const env = await setup(t, {});
  const b = env.addClient({});
  assert.equal((await env.freq(env.a)).status, 200);
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: b.token })).status, 200);
  assert.equal((await env.freq(b)).status, 409, "b must not have taken a's control");
  env.rig.pttReply = "garbage";
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: env.a.token })).status, 503);
  assert.equal((await env.freq(b)).status, 409, "control kept after 503");
  env.rig.pttReply = null;
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: env.a.token })).status, 200);
  assert.equal((await env.freq(b)).status, 200);
  assert.equal((await env.call("POST", "/api/v2/control/release", { token: env.a.token, body: { x: 1 } })).status, 400);
});

test("P3b control/release when readTxOff never answers gives 503", async t => {
  const env = await setup(t, {});
  assert.equal((await env.freq(env.a)).status, 200);
  // Confirmation needs two fresh reads, so every TX-state read is held (the radio never answers) during the request.
  const holds = Array.from({ length: 40 }, () => env.rig.hold(/^t$/));
  const r = await env.call("POST", "/api/v2/control/release", { token: env.a.token });
  for (const hold of holds) hold.release();
  assert.equal(r.status, 503);
});

test("P4 session expiry closes connections and releases control", async t => {
  let fake = 0; const real = performance.now();
  const env = await setup(t, { audioService: fakeAudio(), authNow: () => performance.now() - real + fake });
  const b = env.addClient({});
  const events = await env.openEvents(env.a); const ws = await env.openAudio(env.a);
  assert.equal((await env.freq(env.a)).status, 200);
  fake = 11 * 60_000;
  await Promise.all([closed(events.closed, "events"), closed(ws.waitClose(4000), "audio")]);
  b.token = env.login(b);
  assert.equal((await env.freq(b)).status, 200);
});

test("P5 every keying form is refused with txEnabled + transmit permission + cw", async t => {
  const env = await setup(t, { txEnabled: true, cwEnabled: true, permission: { transmit: true } });
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }, { cmd: "amp", value: "operate" },
    { cmd: "func", name: "TUNER", on: true }, { cmd: "level", name: "RFPOWER", value: 1 }]) {
    const r = await env.cmd(body);
    assert.ok([403, 501].includes(r.status), JSON.stringify(body) + " -> " + r.status + " " + r.text);
  }
  await sleep(200);
  assert.deepEqual(keyingLines(env.rig), []);
});

test("P7 audio TX frames are refused and never written; only exact protocols accepted", async t => {
  const audio = fakeAudio();
  const env = await setup(t, { audioService: audio });
  const ws = await env.openAudio(env.a);
  assert.equal(ws.hello.tx.allowed, false);
  ws.send(Buffer.from([2, 0, 0, 0, 1, 9, 9, 9]));
  await sleep(200);
  assert.deepEqual(audio.written, []);
  for (const proto of ["radicodex-v2", `auth.${env.a.token}`, `radicodex-v2, auth.${env.a.token}, x`, `radicodex-v1, auth.${env.a.token}`]) {
    const s = await env.openSocket({ "Sec-WebSocket-Protocol": proto });
    assert.notEqual(s.status, 101, proto);
  }
});
