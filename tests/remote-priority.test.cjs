"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor, sleep, WINDOW } = require("./helpers/remote-2a.cjs");
const { onLocalTx } = require("../remote-priority.cjs");

const LIMIT = { timeout: 90_000 };
const withEnv = (options, body) => async () => {
  const env = await startCentral(options);
  try { await body(env); } finally { await env.cleanup(); }
};
const SHARED_TX = { ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true };
const pttOffLines = rig => rig.log.filter(line => /^T 0/.test(line));

test("onLocalTx blocks the whole group and stops only agent-keyed peers", () => {
  const result = onLocalTx("a", { groups: [["a", "b", "c"], ["d"]], agentTx: new Set(["b", "d"]) });
  assert.deepEqual(result.block, ["a", "b", "c"]);
  assert.deepEqual(result.stop, ["b"]);
  assert.match(result.log, /persona/);
  assert.deepEqual(onLocalTx("x", { groups: [], agentTx: ["x"] }).stop, []);
});

test("local TX is never cut and blocks remote TX of the group", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.claim(env.a, "s1r2")).status, 200);
  assert.equal((await env.claim(env.b, "s1r1")).status, 200);
  const c = env.addClient();
  assert.equal((await env.claim(c, "s2r1")).status, 200);
  const base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  const reply = await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.b, { radio: "s1r1" });
  assert.equal(reply.status, 403);
  assert.match(reply.json.error, /persona/);
  assert.equal(keyingLines(env.rigs.s1r1).length, 0);
  assert.equal(env.rigs.s1r2.ptt, 1);
  // The group member of another station is blocked too, and a stop never reaches the in-person radio.
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, c, { radio: "s2r1" })).status, 403);
  const stop = await env.cmd({ cmd: "ptt", value: false }, env.a, { radio: "s1r2" });
  assert.equal(stop.status, 200);
  assert.equal(stop.json.inPerson, true);
  await sleep(300);
  assert.equal(env.rigs.s1r2.ptt, 1);
  assert.equal(pttOffLines(env.rigs.s1r2).length, base);
}));

// Puts s1r2 in in-person TX while `holder` controls it; returns the T 0 baseline.
async function inPersonWithHolder(env, holder) {
  assert.equal((await env.claim(holder, "s1r2")).status, 200);
  const base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  return base;
}
const stillInPerson = async (env, base) => {
  await sleep(700);
  assert.equal(env.rigs.s1r2.ptt, 1);
  assert.equal(pttOffLines(env.rigs.s1r2).length, base);
};

test("cwstop and control release never cut in-person TX and say so", LIMIT, withEnv(SHARED_TX, async env => {
  const base = await inPersonWithHolder(env, env.a);
  const cwstop = await env.cmd({ cmd: "cwstop" }, env.a, { radio: "s1r2" });
  assert.equal(cwstop.status, 200);
  assert.equal(cwstop.json.inPerson, true);
  await stillInPerson(env, base);
  const release = await env.release(env.a, "s1r2");
  assert.equal(release.status, 200);
  assert.equal(release.json.inPerson, true);
  await stillInPerson(env, base);
}));

test("dropping the client, idle expiry and admin withdrawal never cut in-person TX", LIMIT, withEnv({ ...SHARED_TX, controlIdleMs: 1500 }, async env => {
  // Idle expiry (no event stream).
  let base = await inPersonWithHolder(env, env.a);
  await waitFor(() => env.central.control.holder("s1r2") === null || !env.central.control.holder("s1r2"), 10_000);
  await stillInPerson(env, base);
  env.rigs.s1r2.ptt = 0;
  await waitFor(() => env.central.stateOf("s1r2") === "rx", 5000);
  // Permission loss drops the client.
  await waitFor(async () => (await env.claim(env.b, "s1r2")).status === 200, 20_000);
  base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  const events = await env.openEvents(env.b, "s1r2");
  assert.equal(events.status, 200);
  for (const station of THREE_RADIOS_TWO_STATIONS.stations) {
    env.central.store.setPermission(env.b.operatorId, env.stationIds[station.id], { radios: station.radios, listen: true, control: false });
  }
  await waitFor(() => !env.central.control.holder("s1r2"), 10_000);
  await stillInPerson(env, base);
  // Administrator withdrawal.
  env.rigs.s1r2.ptt = 0;
  await waitFor(() => env.central.stateOf("s1r2") === "rx", 5000);
  await waitFor(async () => (await env.claim(env.a, "s1r2")).status === 200, 20_000);
  base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  await env.central.admin.withdraw("s1r2");
  await stillInPerson(env, base);
  // The revoked lease (and the time it would take to expire) never cuts it either.
  await sleep(2500);
  await stillInPerson(env, base);
}));

test("the central shutting down (IPC loss) never cuts in-person TX", LIMIT, withEnv(SHARED_TX, async env => {
  const base = await inPersonWithHolder(env, env.a);
  await env.central.close();
  await sleep(1500);
  assert.equal(env.rigs.s1r2.ptt, 1);
  assert.equal(pttOffLines(env.rigs.s1r2).length, base);
}));

test("a key-up race on an in-person radio is refused and a later stop does not cut it", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.claim(env.a, "s1r2")).status, 200);
  const base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.a, { radio: "s1r2" })).status, 403);
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 2 }, env.a, { radio: "s1r2" })).status, 403);
  const stop = await env.cmd({ cmd: "ptt", value: false }, env.a, { radio: "s1r2" });
  assert.equal(stop.json.inPerson, true);
  await stillInPerson(env, base);
}));

test("a control claim is refused in the group during in-person TX", LIMIT, withEnv(SHARED_TX, async env => {
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 409);
  assert.equal((await env.claim(env.b, "s2r1")).status, 409);
}));

test("the hold survives a group member going offline", LIMIT, withEnv({ ...SHARED_TX, testOptions: { confirmDelayMs: 2500 } }, async env => {
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  env.rigs.s1r2.ptt = 0;
  await waitFor(() => env.central.stateOf("s1r2") === "rx", 5000);
  const index = env.forks.findIndex(args => args[args.indexOf("--radio-id") + 1] === "s1r1");
  [...env.children][index].kill("SIGKILL");
  await waitFor(() => env.central.stateOf("s1r1") === "offline", 10_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 409);
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.b, { radio: "s2r1" })).status, 403);
  await waitFor(async () => { const reply = await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 2 }, env.b, { radio: "s2r1" }); return !/persona/.test(reply.json?.error ?? ""); }, 20_000);
}));

test("a claim and release with no TX leaves the remote-activity flag unset for a restarted child", LIMIT, withEnv({ ...SHARED_TX, supervisor: { backoffMinMs: 200, backoffMaxMs: 200 } }, async env => {
  const idOf = args => args[args.indexOf("--radio-id") + 1];
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.release(env.a, "s1r1")).status, 200);
  const index = env.forks.findIndex(args => idOf(args) === "s1r1");
  [...env.children][index].kill("SIGKILL");
  await waitFor(() => env.forks.filter(args => idOf(args) === "s1r1").length >= 2, 15_000);
  for (const args of env.forks.filter(args => idOf(args) === "s1r1")) assert.ok(!args.includes("--remote-activity"));
}));

test("the agent stops its own TX on another radio of the group", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal(env.rigs.s1r1.ptt, 1);
  const base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.rigs.s1r1.ptt === 0, 8000);
  assert.equal(env.rigs.s1r2.ptt, 1);
  assert.equal(pttOffLines(env.rigs.s1r2).length, base);
}));

test("local TX on an isolated radio does not block another group", LIMIT, withEnv({
  ...SHARED_TX, resources: { s1r1: { resources: ["a"], isolated: true }, s1r2: { resources: ["b"], isolated: true }, s2r1: { resources: ["c"], isolated: true } }
}, async env => {
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  assert.equal((await env.ptt(env.b, "s2r1")).status, 200);
  assert.equal(env.rigs.s1r2.ptt, 1);
}));

test("after local TX the group stays blocked until RX is confirmed", LIMIT, withEnv({ ...SHARED_TX, testOptions: { confirmDelayMs: 2500, confirmDelayCount: 1 } }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const base = pttOffLines(env.rigs.s1r2).length;
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.central.stateOf("s1r2") === "tx", 5000);
  env.rigs.s1r2.ptt = 0;
  await waitFor(() => env.central.stateOf("s1r2") === "rx", 5000);
  // The confirmation orders are held for 2.5 s by the simulated agents: the group is still blocked.
  const early = await env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.a, { radio: "s1r1" });
  assert.equal(early.status, 403);
  assert.match(early.json.error, /persona/);
  assert.equal(keyingLines(env.rigs.s1r1).length, 0);
  // A control change is not handed over before the confirmation either.
  assert.equal((await env.claim(env.b, "s2r1")).status, 409);
  let status = 0;
  await waitFor(async () => { status = (await env.ptt(env.a, "s1r1")).status; return status === 200; }, 20_000);
  assert.equal(status, 200);
  assert.equal(pttOffLines(env.rigs.s1r2).length, base);
}));
