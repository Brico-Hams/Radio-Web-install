"use strict";
// Simulated radios only: the central reads TX settings from the access store and nothing here touches real hardware.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, keyingLines, waitFor, WINDOW } = require("./helpers/remote-2a.cjs");
const { productionOptions } = require("../remote-central.cjs");

const LIMIT = { timeout: 90_000 };
const ONE_RADIO = Object.freeze({ stations: [{ id: "s1", radios: ["s1r1"] }] });
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];
const CAN_TX = { transmit: true, bands: BANDS, maxPowerW: 100 };
const withEnv = (options, body) => async () => {
  const env = await startCentral({ ...ONE_RADIO, ...options });
  try { await body(env); } finally { await env.cleanup(); }
};
const enableTx = (env, ratedPowerW = 100) => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
};
const txEvents = env => env.central.store.data().audit.filter(entry => entry.event === "tx-start" || entry.event === "tx-end");

test("closed by default", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  assert.equal(reply.json.error, "TX no activada por el administrador para este equipo.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.radio("s1r1").ptt, 0);
}));

test("enabled radio keys on the LAN and the operations log records it", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  await waitFor(() => env.radio("s1r1").ptt === 1);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  await waitFor(() => txEvents(env).length === 2);
  const [start, end] = txEvents(env);
  assert.deepEqual([start.event, end.event], ["tx-start", "tx-end"]);
  for (const entry of [start, end]) {
    assert.equal(entry.radioId, "s1r1");
    assert.equal(entry.operatorId, env.a.operatorId);
    assert.equal(entry.clientId, env.a.id);
    assert.equal(entry.entry, "lan");
    assert.equal(entry.band, "40m");
  }
  assert.equal(typeof start.mode, "string");
}));

test("power over the permission is refused", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 10 } }, async env => {
  enableTx(env, 100);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  assert.equal(reply.json.error, "Potencia fuera del permiso.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("switching TX off in the store stops a keyed radio and closes the agent", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
  env.central.store.disableRadioTx(env.stationIds.s1, "s1r1", "test");
  await waitFor(() => env.radio("s1r1").ptt === 0, 5000);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 403);
}));

test("restarted agent stays closed until a verdict", { timeout: 120_000 }, withEnv({ permission: CAN_TX, supervisor: { backoffMinMs: 100, backoffMaxMs: 100 } }, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 0);
  const before = env.forks.length;
  [...env.children].at(-1).kill("SIGKILL");
  await waitFor(() => env.forks.length === before + 1 && env.central.stateOf("s1r1") === "rx" && Number.isFinite(env.central.snapshotOf("s1r1")?.freq), 30_000);
  const child = [...env.children].at(-1);
  const mark = keyingLines(env.radio("s1r1")).length;

  // An open verdict that is not marked as the central's, and a direct keying order, must not key the radio.
  const replies = [];
  child.on("message", message => { if (message?.type === "reply") replies.push(message); });
  child.send({ type: "lease", radioId: "s1r1", clientId: env.a.id, controlGen: 1_000_000, seq: Date.now() * 1000 });
  child.send({ type: "tx-permit", radioId: "s1r1", verdict: null });
  child.send({ type: "call", id: "direct", route: "POST /api/cmd", clientId: env.a.id, permission: { listen: true, control: true, transmit: true, bands: BANDS, maxPowerW: 100 }, body: { cmd: "ptt", value: true, window: WINDOW, press: 90 } });
  await waitFor(() => replies.some(reply => reply.id === "direct"), 5000);
  assert.notEqual(replies.find(reply => reply.id === "direct").status, 200);
  assert.equal(keyingLines(env.radio("s1r1")).length, mark);
  assert.equal(env.radio("s1r1").ptt, 0);

  // The next real keying request carries the central's fresh verdict.
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
}));

test("hello reports tx.allowed", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  let ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, false);
  assert.equal(ws.hello.tx.reason, "TX no activada por el administrador para este equipo.");
  ws.close?.();

  enableTx(env);
  ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, true, JSON.stringify(ws.hello));
  assert.equal(ws.hello.tx.reason, undefined);
  // The hello reserves nothing: the radio is not keyed and the group is free for the next order.
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  ws.close?.();

  const other = await env.openAudio(env.b, "s1r1");
  assert.equal(other.hello.tx.allowed, false);
  assert.equal(other.hello.tx.reason, "Hace falta ser el cliente activo con el control.");
  other.close?.();
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
}));

test("TX settings survive a central restart", { timeout: 120_000 }, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  await env.central.close();
  await Promise.all([...env.children].map(child => (child.exitCode !== null || child.signalCode !== null ? null : new Promise(resolve => child.once("exit", resolve)))));
  await env.restart();
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, true);
  await waitFor(() => env.central.stateOf("s1r1") === "rx" && Number.isFinite(env.central.snapshotOf("s1r1")?.freq), 30_000);
  env.a.token = env.login(env.a);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  await waitFor(() => env.radio("s1r1").ptt === 1);
}));

test("production options still refuse TX keys", () => {
  for (const key of ["fork", "txPermit", "testTxPermit", "txEnabled", "txGate", "allowTx", "allowOpenTxPermit"]) {
    assert.throws(() => productionOptions([], { [key]: true }), /transmisi/, key);
  }
});
