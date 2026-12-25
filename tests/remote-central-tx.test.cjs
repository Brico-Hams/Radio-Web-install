"use strict";
// Simulated radios only: the central reads TX settings from the access store and nothing here touches real hardware.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, keyingLines, waitFor, sleep, WINDOW } = require("./helpers/remote-2a.cjs");
const { productionOptions } = require("../remote-central.cjs");
// The station refuses TX until it has read the RF power, which arrives after the frequency.
const radioReady = (env, id) => env.central.stateOf(id) === "rx" && Number.isFinite(env.central.snapshotOf(id)?.freq)
  && Number.isFinite(env.central.snapshotOf(id)?.levels?.rfpower);

const LIMIT = { timeout: 90_000 };
const ONE_RADIO = Object.freeze({ stations: [{ id: "s1", radios: ["s1r1"] }] });
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];
const CAN_TX = { transmit: true, bands: BANDS, maxPowerW: 100 };
const withEnv = (options, body) => async () => {
  const env = await startCentral({ ...ONE_RADIO, ...options });
  try { await body(env); } finally { await env.cleanup(); }
};
const enableTx = (env, ratedPowerW = 100, extra = {}) => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW, confirmations: { tot: stamp, interlock: null, noForwarding: stamp }, ...extra });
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

// Lets the real agent key the radio, then rewrites (status) or swallows (null) its reply to the ptt-on command.
const spoilPttReply = (env, status) => {
  for (const child of env.children) {
    const ids = new Set();
    const send = child.send.bind(child);
    child.send = (message, ...rest) => { if (message?.type === "call" && message.body?.cmd === "ptt" && message.body.value === true) ids.add(message.id); return send(message, ...rest); };
    const emit = child.emit.bind(child);
    child.emit = (name, message, ...rest) => {
      if (name === "message" && message?.type === "reply" && ids.has(message.id)) {
        if (status === null) return true;
        return emit(name, { ...message, status, body: { error: "late refusal" } }, ...rest);
      }
      return emit(name, message, ...rest);
    };
  }
};

test("a key-down the agent refuses after keying (409) still leaves one tx-start and one tx-end", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  spoilPttReply(env, 409);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 409, JSON.stringify(reply.json));
  await waitFor(() => env.radio("s1r1").ptt === 1);
  await waitFor(() => txEvents(env).length === 2);
  const [start, end] = txEvents(env);
  assert.equal(start.event, "tx-start");
  assert.equal(end.event, "tx-end");
  await sleep(300);
  assert.equal(txEvents(env).length, 2);
}));

test("a key-down the agent never answers (504) is stopped and still leaves one tx-start and one tx-end", { timeout: 120_000 }, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  spoilPttReply(env, null);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 504, JSON.stringify(reply.json));
  await waitFor(() => txEvents(env).length === 2, 15_000);
  const [start, end] = txEvents(env);
  assert.deepEqual([start.event, end.event], ["tx-start", "tx-end"]);
  assert.equal(env.radio("s1r1").ptt, 0);
}));

test("power over the permission is refused", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 10 } }, async env => {
  enableTx(env, 100);
  // The set power must have been read (40 W); before the first read the rated 100 W counts, with another message.
  await waitFor(() => Number.isFinite(env.central.snapshotOf("s1r1")?.levels?.rfpower), 5000);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  assert.equal(reply.json.error, "Potencia fuera del permiso.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

// A production-like agent has no rig maximum of its own: the administrator's rated power is the only one.
const NO_RIG_MAX = { testOptions: { rigMaxPowerW: undefined } };

test("keys through a production-like agent without its own rig maximum, using the administrator's rated power", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 10 }, ...NO_RIG_MAX }, async env => {
  enableTx(env, 10);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  await waitFor(() => env.radio("s1r1").ptt === 1);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 0);
}));

test("without its own rig maximum the operator's lower power limit still refuses at the central", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 3 }, ...NO_RIG_MAX }, async env => {
  enableTx(env, 10);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  // Before the first power read the rated power counts (unknown power); after it, the read value: both refuse.
  assert.match(reply.json.error, /^Potencia (fuera del permiso\.|desconocida: se cuenta la nominal \(\d+ W\), por encima del permiso \(\d+ W\)\.)$/);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

// The catalog knows the model's maximum output: an owner-typed rated power below it cannot make the same fraction look like fewer watts.
test("a catalog model's known maximum is the floor of the rated power: 10 W typed on a 100 W rig does not let a 10 W permit key", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 10 }, profiles: { s1r1: "icom-ic-7300" }, ...NO_RIG_MAX }, async env => {
  enableTx(env, 10);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  assert.match(reply.json.error, /^Potencia (fuera del permiso\.|desconocida: se cuenta la nominal \(\d+ W\), por encima del permiso \(\d+ W\)\.)$/);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.central.admin.knownMaxPowerW("s1r1"), 100);
}));

test("a model with no known maximum (no profile) keeps the typed rated power", LIMIT, withEnv({ permission: { ...CAN_TX, maxPowerW: 10 }, ...NO_RIG_MAX }, async env => {
  assert.equal(env.central.admin.knownMaxPowerW("s1r1"), null);
  enableTx(env, 10);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
}));

test("lowering the operator's maxPowerW while keyed stops the transmission within the 250 ms loop", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
  const beat = setInterval(() => { env.call("POST", "/api/heartbeat?radio=s1r1", { token: env.a.token, body: { window: WINDOW, press: 1 } }).catch(() => {}); }, 300);
  try {
    await sleep(1500);
    assert.equal(env.radio("s1r1").ptt, 1, "still keyed while the permit holds");
    env.central.store.setPermission(env.a.operatorId, env.stationIds.s1, { radios: ["s1r1"], listen: true, control: true, ...CAN_TX, maxPowerW: 10 });
    await waitFor(() => env.radio("s1r1").ptt === 0, 4000);
  } finally { clearInterval(beat); }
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
  await waitFor(() => env.forks.length === before + 1 && radioReady(env, "s1r1"), 30_000);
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

const firstEvent = async (env, client) => {
  const events = await env.openEvents(client, "s1r1");
  try {
    await waitFor(() => events.text.includes("\n\ndata: ") || events.text.includes("data: "), 5000);
    const line = events.text.split("\n").find(row => row.startsWith("data: "));
    return JSON.parse(line.slice(6));
  } finally { events.request.destroy(); }
};

test("client state reports txEnabled true when TX is enabled in the store and the operator may transmit on that band", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.status, 200, state.text);
  assert.equal(state.json.txEnabled, true, state.text);
  assert.equal(state.json.txReason, null);
  const streamed = await firstEvent(env, env.a);
  assert.equal(streamed.txEnabled, true);
  assert.equal(streamed.txReason, null);
}));

test("client state reports txEnabled false with a reason when the operator lacks transmit permission", LIMIT, withEnv({ permission: { transmit: false, bands: BANDS, maxPowerW: 100 } }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, false, state.text);
  assert.equal(typeof state.json.txReason, "string");
  assert.ok(state.json.txReason.length > 0);
  const streamed = await firstEvent(env, env.a);
  assert.equal(streamed.txEnabled, false);
  assert.equal(streamed.txReason, state.json.txReason);

  env.central.store.disableRadioTx(env.stationIds.s1, "s1r1", "test");
  const off = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(off.json.txEnabled, false);
  assert.equal(off.json.txReason, "TX no activada por el administrador para este equipo.");
}));

test("reporting txEnabled never sends a tx-permit to the agent nor reserves the group", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  const permits = [];
  for (const child of env.children) {
    const original = child.send.bind(child);
    child.send = (message, ...rest) => { if (message?.type === "tx-permit") permits.push(message); return original(message, ...rest); };
  }
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, true, state.text);
  await firstEvent(env, env.a);
  assert.deepEqual(permits, []);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.central.stateOf("s1r1"), "rx");
  // The group is still free: a real keying order is accepted.
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal(permits.length > 0, true);
}));

// A central-only clock: advancing its offset ages RX confirmations without touching the supervisor's clock.
const agingClock = () => {
  let offset = 0;
  return { monotonic: () => performance.now() + offset, age: ms => { offset += ms; } };
};
const watchConfirms = env => {
  const sent = [];
  for (const child of env.children) {
    const original = child.send.bind(child);
    child.send = (message, ...rest) => { if (message?.type === "confirm-rx") sent.push(message); return original(message, ...rest); };
  }
  return sent;
};

const stateClock = agingClock();
test("state reports stay txEnabled once the RX confirmation is old, and keying still re-reads the radio", LIMIT, withEnv({ permission: CAN_TX, centralOptions: { monotonic: stateClock.monotonic } }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  stateClock.age(60_000);
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, true, state.text);
  assert.equal(state.json.txReason, null);
  assert.equal((await firstEvent(env, env.a)).txEnabled, true);
  const confirms = watchConfirms(env);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(confirms.length > 0, "keying must refresh the old read before keying");
  await waitFor(() => env.radio("s1r1").ptt === 1);
}));

const sharedGroup = options => withEnv({ stations: [{ id: "s1", radios: ["s1r1", "s1r2"] }], permission: CAN_TX, ...options }, async env => {
  const stamp = new Date().toISOString();
  for (const id of ["s1r1", "s1r2"]) env.central.store.setRadioTx(env.stationIds.s1, id, { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: stamp, noForwarding: stamp } });
  await options.body(env);
});

const txClock = agingClock();
test("old RX confirmation does not hide a group member that is transmitting", LIMIT, sharedGroup({ centralOptions: { monotonic: txClock.monotonic }, body: async env => {
  await waitFor(() => radioReady(env, "s1r2"), 30_000);
  assert.equal((await env.ptt(env.b, "s1r2")).status, 200);
  await waitFor(() => env.central.stateOf("s1r2") === "tx");
  txClock.age(60_000);
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, false, state.text);
} }));

const offlineClock = agingClock();
test("old RX confirmation does not hide an unmarked offline group member", LIMIT, sharedGroup({ hung: ["s1r2"], centralOptions: { monotonic: offlineClock.monotonic }, body: async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "offline", 15_000);
  offlineClock.age(60_000);
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, false, state.text);
  assert.equal(state.json.txReason, "Recurso del grupo no disponible para transmitir.");
} }));

let keyPress = 9000;
const keyCmd = (env, body, client = env.a) => env.cmd({ ...body, window: WINDOW, press: ++keyPress }, client, { radio: "s1r1" });

test("tune and CW go through the TX permit: refused with TX disabled or without transmit permission, nothing keyed", LIMIT, withEnv({ permission: { ...CAN_TX, transmit: false }, testOptions: { cwEnabled: true } }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  for (const body of [{ cmd: "tune" }, { cmd: "cw", text: "CQ", wpm: 20, slot: 5 }]) {
    const closed = await keyCmd(env, body);
    assert.equal(closed.status, 403, JSON.stringify(closed.json));
    assert.equal(closed.json.error, "TX no activada por el administrador para este equipo.");
  }
  enableTx(env);
  for (const body of [{ cmd: "tune" }, { cmd: "cw", text: "CQ", wpm: 20, slot: 5 }]) {
    const noPermit = await keyCmd(env, body);
    assert.equal(noPermit.status, 403, JSON.stringify(noPermit.json));
  }
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.deepEqual(txEvents(env), []);
}));

test("tune and CW with TX enabled and a permit are keyed and logged like PTT", LIMIT, withEnv({ permission: CAN_TX, testOptions: { cwEnabled: true } }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  const snapshot = env.central.snapshotOf("s1r1");
  assert.equal(snapshot.caps.tune, true, "the published caps keep tune");
  assert.equal(snapshot.cw.enabled, true, "CW keeps the agent's own switch");
  assert.equal(snapshot.caps.level.RFPOWER.set, false, "power stays read only");
  const cw = await keyCmd(env, { cmd: "cw", text: "CQ", wpm: 20, slot: 5 });
  assert.notEqual(cw.status, 403, JSON.stringify(cw.json));
  await waitFor(() => txEvents(env).some(entry => entry.event === "tx-start"));
  await env.cmd({ cmd: "cwstop" }, env.a, { radio: "s1r1" });
  await env.ptt(env.a, "s1r1", false);
  await waitFor(() => txEvents(env).filter(entry => entry.event === "tx-end").length >= 1);
  const tune = await keyCmd(env, { cmd: "tune" });
  assert.notEqual(tune.status, 403, JSON.stringify(tune.json));
  assert.ok(txEvents(env).filter(entry => entry.event === "tx-start").length >= 1);
}));

test("the administrator's remote CW switch opens and closes CW in the running agent", LIMIT, withEnv({ profiles: { s1r1: "yaesu-ftx-1" }, permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  const cwOn = () => env.central.snapshotOf("s1r1").cw.enabled;
  const send = text => keyCmd(env, { cmd: "cw", text, wpm: 20, slot: 5 });
  assert.equal(cwOn(), false, "TX alone does not open CW");
  assert.equal((await send("CQ")).status, 403);
  await env.ptt(env.a, "s1r1", false);
  enableTx(env, 100, { cw: true });
  await waitFor(() => cwOn(), 10_000);
  const sent = await send("CQ CQ CQ CQ CQ CQ CQ CQ");
  assert.notEqual(sent.status, 403, JSON.stringify(sent.json));
  await waitFor(() => env.central.snapshotOf("s1r1").cw.active, 10_000);
  // Withdrawn in the middle of a message: the message stops too.
  enableTx(env);
  await waitFor(() => !cwOn() && !env.central.snapshotOf("s1r1").cw.active, 10_000);
  assert.ok(env.radio("s1r1").log.some(line => line.includes("KY00")), "the radio's keyer got its stop");
  assert.equal((await send("CQ")).status, 403);
}));

test("withdrawing CW from a radio that does not go back to RX sends every stop and never reports it in RX", LIMIT, withEnv({ profiles: { s1r1: "yaesu-ftx-1" }, permission: CAN_TX }, async env => {
  enableTx(env, 100, { cw: true });
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1") && env.central.snapshotOf("s1r1").cw.enabled, 30_000);
  assert.notEqual((await keyCmd(env, { cmd: "cw", text: "CQ CQ CQ CQ CQ CQ CQ CQ", wpm: 20, slot: 5 })).status, 403);
  await waitFor(() => env.central.snapshotOf("s1r1").cw.active, 10_000);
  const rig = env.radio("s1r1");
  const stuck = setInterval(() => { rig.ptt = 1; }, 5);
  try {
    enableTx(env);
    const state = () => env.central.admin.radios().find(radio => radio.id === "s1r1").state;
    await waitFor(() => !env.central.snapshotOf("s1r1").cw.enabled && ["tx", "blocked"].includes(state()), 10_000);
    for (const stop of ["W KY00;", "W TX0;", "T 0"]) assert.ok(rig.log.some(line => line.startsWith(stop)), stop);
    await sleep(1500);
    assert.notEqual(state(), "rx");
  } finally { clearInterval(stuck); rig.ptt = 0; }
}));

test("the remote CW switch is offered only for radios whose CW the station can stop", LIMIT, withEnv({ profiles: { s1r1: "icom-ic-705" }, permission: CAN_TX }, async env => {
  assert.equal(env.central.admin.cwSupported("s1r1"), false);
}));

const helloClock = agingClock();
test("audio hello allows an idle isolated radio whose RX confirmation is old, and a later tx message follows the verdict", LIMIT, withEnv({ permission: CAN_TX, centralOptions: { monotonic: helloClock.monotonic } }, async env => {
  enableTx(env);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  // Connected before taking control: refused until the client holds it, then told without reconnecting.
  const early = await env.openAudio(env.a, "s1r1");
  assert.equal(early.hello.tx.allowed, false);
  assert.equal(early.hello.tx.reason, "Hace falta ser el cliente activo con el control.");
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const granted = JSON.parse((await early.next(message => message.text?.includes('"type":"tx"'))).text);
  assert.equal(granted.tx.allowed, true, JSON.stringify(granted));
  early.close?.();

  helloClock.age(60_000);
  const ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, true, JSON.stringify(ws.hello));
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  // The owner switching TX off reaches the connected client too.
  env.central.store.disableRadioTx(env.stationIds.s1, "s1r1", "test");
  const off = JSON.parse((await ws.next(message => message.text?.includes('"type":"tx"'))).text);
  assert.equal(off.tx.allowed, false);
  assert.equal(off.tx.reason, "TX no activada por el administrador para este equipo.");
  ws.close?.();
}));

const helloGroupClock = agingClock();
test("audio hello still refuses when a group member is transmitting", LIMIT, sharedGroup({ centralOptions: { monotonic: helloGroupClock.monotonic }, body: async env => {
  await waitFor(() => radioReady(env, "s1r2"), 30_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.ptt(env.b, "s1r2")).status, 200);
  await waitFor(() => env.central.stateOf("s1r2") === "tx");
  helloGroupClock.age(60_000);
  const ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, false);
  assert.equal(ws.hello.tx.reason, "Recurso del grupo no disponible para transmitir.");
  ws.close?.();
} }));

const helloOfflineClock = agingClock();
test("audio hello still refuses when a group member's state is unknown", LIMIT, sharedGroup({ hung: ["s1r2"], centralOptions: { monotonic: helloOfflineClock.monotonic }, body: async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "offline", 15_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  helloOfflineClock.age(60_000);
  const ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, false);
  assert.equal(ws.hello.tx.reason, "Recurso del grupo no disponible para transmitir.");
  ws.close?.();
} }));

test("a blocked group member keeps txEnabled false", LIMIT, sharedGroup({ body: async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "rx", 30_000);
  env.central.control.restoreBlocked("s1r2");
  const state = await env.get("/api/state?radio=s1r1", env.a);
  assert.equal(state.json.txEnabled, false, state.text);
} }));

test("TX settings survive a central restart", { timeout: 120_000 }, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  await env.central.close();
  await Promise.all([...env.children].map(child => (child.exitCode !== null || child.signalCode !== null ? null : new Promise(resolve => child.once("exit", resolve)))));
  await env.restart();
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, true);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
  env.a.token = env.login(env.a);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  await waitFor(() => env.radio("s1r1").ptt === 1, 30_000);
}));

test("production options still refuse TX keys", () => {
  for (const key of ["fork", "txPermit", "testTxPermit", "txEnabled", "txGate", "allowTx", "allowOpenTxPermit"]) {
    assert.throws(() => productionOptions([], { [key]: true }), /transmisi/, key);
  }
});

// ---- FT8/FT4 transmission synthesised at the station: fake slot clock, fake playback sink, simulated radio ----
// 3 s into an even 15 s slot (a multiple of 30 s plus 3 s): the next even slot starts in 27 s, the next odd one in 12 s.
const SLOT_BASE = 1_900_000_020_000;
const NOW = SLOT_BASE + 3000;
const FTX_BODY = { mode: "FT8", message: "CQ EA5ABC IN80", slot: "even", audioHz: 1500 };
function fakeClock() {
  let now = NOW;
  const timers = [];
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const timer = { fn, at: now + ms }; timers.push(timer); return timer; },
    clearTimeout: timer => { const at = timers.indexOf(timer); if (at >= 0) timers.splice(at, 1); },
    pending: () => timers.length,
    advance(ms) {
      now += ms;
      for (const timer of timers.filter(item => item.at <= now)) { timers.splice(timers.indexOf(timer), 1); timer.fn(); }
    }
  };
}
const withFtx = (options, body) => async () => {
  const clock = fakeClock();
  const env = await startCentral({
    ...ONE_RADIO, permission: CAN_TX, audioOutputs: { s1r1: "Fake out" },
    ...options, centralOptions: { ...options?.centralOptions, ftxClock: clock }, testOptions: { fakeTxSink: true, ftxTimeScale: 200, ...options?.testOptions }
  });
  try { await body(env, clock); } finally { clearInterval(env.beatTimer); await env.cleanup(); }
};
// Takes control, keeps an event stream open and the client heartbeat going, as the console does.
const arm = async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const events = await env.openEvents(env.a, "s1r1");
  env.beatTimer = setInterval(() => { env.call("POST", "/api/heartbeat?radio=s1r1", { token: env.a.token }).catch(() => {}); }, 300);
  return events;
};
const sendFtx = (env, body = FTX_BODY, client = env.a) => env.call("POST", "/api/ftx/tx?radio=s1r1", { token: client.token, body });
const keyedCount = env => keyingLines(env.radio("s1r1")).filter(line => /^T 1/.test(line)).length;
// keyingLines hides the plain unkey, so count the unkeys that follow the first key in the raw log.
const unkeyedCount = env => {
  const log = env.radio("s1r1").log;
  const first = log.indexOf("T 1");
  return first < 0 ? 0 : log.slice(first).filter(line => line === "T 0").length;
};

test("FT8 send claims the control like a command, and is a control order for the proxy", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  // A stream and a heartbeat, but no control taken yet: the scheduled send is the operator's order.
  const events = await env.openEvents(env.a, "s1r1");
  env.beatTimer = setInterval(() => { env.call("POST", "/api/heartbeat?radio=s1r1", { token: env.a.token }).catch(() => {}); }, 300);
  assert.equal(env.central.control.holder("s1r1"), null);
  const reply = await sendFtx(env);
  assert.equal(reply.status, 202, reply.text);
  assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id);
  assert.equal(clock.pending(), 1);
  events.request.destroy();
}));

test("FT8 request with an invalid message is a 400 and arms nothing", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  const reply = await sendFtx(env, { ...FTX_BODY, message: "THIS IS NOT A VALID FT8 MESSAGE" });
  assert.equal(reply.status, 400, reply.text);
  assert.equal(reply.json.error, "Mensaje FT8 no válido");
  assert.equal((await sendFtx(env, { ...FTX_BODY, audioHz: 100 })).status, 400);
  assert.equal((await sendFtx(env, { ...FTX_BODY, slot: "later" })).status, 400);
  assert.equal((await sendFtx(env, { ...FTX_BODY, extra: 1 })).status, 400);
  assert.equal(clock.pending(), 0);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("valid FT8 request: one key/unkey pair at the next even slot, a 12.64 s waveform at most, and nothing repeats", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  const reply = await sendFtx(env);
  assert.equal(reply.status, 202, reply.text);
  assert.equal(reply.json.startsAt, new Date(SLOT_BASE + 30_000).toISOString());
  assert.equal(clock.pending(), 1);
  clock.advance(26_999);
  await sleep(400);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  clock.advance(1);
  await waitFor(() => keyedCount(env) === 1, 8000);
  await waitFor(() => unkeyedCount(env) >= 1 && env.radio("s1r1").ptt === 0, 8000);
  // Lead-in silence first, then exactly one waveform of 151680 samples (12.64 s) with its edge ramp inside.
  assert.deepEqual(env.pcmWrites.s1r1, [6000 * 2, 151_680 * 2]);
  assert.ok(env.pcmWrites.s1r1[1] / 2 / 12000 <= 12.64);
  clock.advance(120_000);
  await sleep(1200);
  assert.equal(keyedCount(env), 1);
  assert.equal(unkeyedCount(env), 1);
  assert.equal(env.pcmWrites.s1r1.length, 2);
  assert.equal(clock.pending(), 0);
}));

test("FT4 request waits for the next odd slot and its waveform is at most 5.04 s", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  // FT4 slots are 7.5 s: 3 s into slot 0 (even), the odd one starts at +4.5 s.
  const reply = await sendFtx(env, { ...FTX_BODY, mode: "FT4", slot: "odd" });
  assert.equal(reply.status, 202, reply.text);
  assert.equal(reply.json.startsAt, new Date(SLOT_BASE + 7500).toISOString());
  clock.advance(4499);
  await sleep(400);
  assert.equal(keyedCount(env), 0);
  clock.advance(1);
  await waitFor(() => keyedCount(env) === 1, 8000);
  await waitFor(() => env.radio("s1r1").ptt === 0 && unkeyedCount(env) === 1, 8000);
  assert.equal(env.pcmWrites.s1r1[1] / 2, 60_480);
  assert.ok(env.pcmWrites.s1r1[1] / 2 / 12000 <= 5.04 + 1e-9);
}));

test("FT8/FT4 transmission is refused like any TX: TX disabled, no transmit permission, band outside, no audio output", LIMIT, async () => {
  const cases = [
    ["TX disabled for the radio", {}, false, "TX no activada por el administrador para este equipo."],
    ["operator without transmit", { permission: {} }, true, null],
    ["band outside the permission", { permission: { ...CAN_TX, bands: [{ name: "20m", minHz: 14_000_000, maxHz: 14_350_000 }] } }, true, null],
    ["radio without audioOutput", { audioOutputs: {} }, true, "Esta radio no tiene salida de audio configurada para TX."]
  ];
  for (const [label, options, enabled, text] of cases) {
    await withFtx(options, async (env, clock) => {
      if (enabled) enableTx(env);
      await arm(env);
      const reply = await sendFtx(env);
      assert.equal(reply.status, 403, `${label}: ${reply.text}`);
      if (text) assert.equal(reply.json.error, text, label);
      assert.equal(clock.pending(), 0, label);
      assert.deepEqual(keyingLines(env.radio("s1r1")), [], label);
      assert.equal(env.pcmWrites.s1r1, undefined, label);
    })();
  }
});

test("a second request while one is pending is refused: no queue, one transmission", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  const second = await sendFtx(env, { ...FTX_BODY, message: "CQ EA5ABC IN81" });
  assert.equal(second.status, 409, second.text);
  assert.equal(clock.pending(), 1);
  clock.advance(27_000);
  await waitFor(() => keyedCount(env) === 1 && env.radio("s1r1").ptt === 0 && unkeyedCount(env) === 1, 8000);
  clock.advance(60_000);
  await sleep(800);
  assert.equal(keyedCount(env), 1);
  assert.equal(env.pcmWrites.s1r1.length, 2);
}));

test("a client that is not the holder, or has no event stream, cannot request a transmission", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await sendFtx(env)).status, 409);
  const events = await env.openEvents(env.a, "s1r1");
  assert.equal((await sendFtx(env, FTX_BODY, env.b)).status, 409);
  assert.equal((await env.call("POST", "/api/ftx/tx?radio=s1r1", { body: FTX_BODY })).status, 401);
  assert.equal(clock.pending(), 0);
  events.request.destroy();
}));

test("disconnecting the client before the slot cancels the pending transmission", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  const events = await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  events.request.destroy();
  await events.closed;
  await waitFor(() => clock.pending() === 0, 5000);
  clock.advance(60_000);
  await sleep(500);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.pcmWrites.s1r1, undefined);
}));

test("losing control before the slot cancels the pending transmission", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  assert.equal((await env.release(env.a, "s1r1")).status, 200);
  await waitFor(() => clock.pending() === 0, 5000);
  clock.advance(60_000);
  await sleep(500);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.pcmWrites.s1r1, undefined);
}));

test("a keyed transmission is kept alive by the central and is released at once when the client disconnects", LIMIT, withFtx({ testOptions: { ftxTimeScale: 0.01 } }, async (env, clock) => {
  enableTx(env);
  const events = await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  clock.advance(27_000);
  await waitFor(() => env.radio("s1r1").ptt === 1, 8000);
  // Past the agent's 1 s heartbeat limit: the central's own heartbeat keeps the key down while the operator is there.
  await sleep(2500);
  assert.equal(env.radio("s1r1").ptt, 1);
  events.request.destroy();
  await waitFor(() => env.radio("s1r1").ptt === 0, 5000);
  assert.equal(keyedCount(env), 1);
  assert.deepEqual(env.pcmEnds.s1r1.at(-1), true);
}));

test("a keyed transmission stops within about 2 s when the client stops heartbeating, with its event stream still open", LIMIT, withFtx({ testOptions: { ftxTimeScale: 0.01 } }, async (env, clock) => {
  enableTx(env);
  await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  clock.advance(27_000);
  await waitFor(() => env.radio("s1r1").ptt === 1, 8000);
  clearInterval(env.beatTimer);
  const lapsed = Date.now();
  await waitFor(() => env.radio("s1r1").ptt === 0, 5000);
  assert.ok(Date.now() - lapsed < 3500, `stopped after ${Date.now() - lapsed} ms`);
  assert.equal(keyedCount(env), 1);
}));

test("a pending transmission is never keyed when the client was not heartbeating", LIMIT, withFtx({}, async (env, clock) => {
  enableTx(env);
  await arm(env);
  assert.equal((await sendFtx(env)).status, 202);
  clearInterval(env.beatTimer);
  await sleep(2000);
  clock.advance(27_000);
  await sleep(600);
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  assert.equal(env.radio("s1r1").ptt, 0);
}));

// ---- release racing a key-down that is still on its way ----
const readyToKey = async env => {
  enableTx(env);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await waitFor(() => radioReady(env, "s1r1"), 30_000);
};
const keyLog = env => env.radio("s1r1").log.filter(line => line === "T 1" || line === "T 0");
const pairOnly = env => {
  const events = txEvents(env).map(entry => entry.event);
  assert.deepEqual(events, ["tx-start", "tx-end"]);
};

test("a release sent while the key-down waits behind a slow read never keys the radio", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  await readyToKey(env);
  const rig = env.radio("s1r1");
  const slow = rig.hold(/^[fmt]$/);
  await slow.seen;
  const on = env.ptt(env.a, "s1r1");
  await sleep(300);
  const off = await env.ptt(env.a, "s1r1", false);
  assert.equal(off.status, 200, JSON.stringify(off.json));
  slow.release();
  await on;
  await sleep(800);
  assert.ok(!rig.log.includes("T 1"), `radio keyed after the release: ${JSON.stringify(rig.log)}`);
  assert.equal(rig.ptt, 0);
  await waitFor(() => txEvents(env).length === 2);
  pairOnly(env);
}));

test("a release that reaches the central while the key-down awaits the RX re-read never keys the radio", LIMIT, withEnv({ permission: CAN_TX, centralOptions: { monotonic: stateClock.monotonic }, testOptions: { confirmDelayMs: 600 } }, async env => {
  await readyToKey(env);
  stateClock.age(60_000);
  const rig = env.radio("s1r1");
  const on = env.ptt(env.a, "s1r1");
  await sleep(200);
  const off = await env.ptt(env.a, "s1r1", false);
  assert.equal(off.status, 200, JSON.stringify(off.json));
  await on;
  await sleep(1200);
  assert.ok(!rig.log.includes("T 1"), `radio keyed after the release: ${JSON.stringify(rig.log)}`);
  assert.equal(rig.ptt, 0);
  assert.equal(env.central.stateOf("s1r1"), "rx");
  await sleep(300);
  assert.ok(txEvents(env).length === 0 || txEvents(env).length === 2, JSON.stringify(txEvents(env)));
}));

test("a key-down already written is followed by the un-key as the very next radio command", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  await readyToKey(env);
  const rig = env.radio("s1r1");
  const slowKey = rig.hold(/^T 1$/);
  const on = env.ptt(env.a, "s1r1");
  await slowKey.seen;
  // Meter and poll reads pile up behind the key-down; the un-key must still jump ahead of them.
  const reads = rig.log.length;
  const off = env.ptt(env.a, "s1r1", false);
  await sleep(300);
  slowKey.release();
  assert.equal((await off).status, 200);
  await on;
  await waitFor(() => rig.ptt === 0, 5000);
  const after = rig.log.slice(rig.log.indexOf("T 1") + 1);
  assert.equal(after[0], "T 0", JSON.stringify(rig.log.slice(reads - 1)));
  await waitFor(() => txEvents(env).length === 2);
  pairOnly(env);
}));

// The FTX-1 raw-CAT path publishes the PC watts: with an SPA-1 the Hamlib fraction saturates at 1.0, so the permit uses the watts.
const FTX1 = { profiles: { s1r1: "yaesu-ftx-1" } };
test("the agent's TX log records the watts the permit used when the PC read is unavailable (no rig maximum of its own)", LIMIT, withEnv({ permission: CAN_TX, ...FTX1, ...NO_RIG_MAX }, async env => {
  env.radio("s1r1").raw.PC = "garbage;";
  env.radio("s1r1").levels.RFPOWER = 0.1;
  enableTx(env, 100);
  await waitFor(() => env.radio("s1r1").log.includes("W PC; ;") && env.central.snapshotOf("s1r1")?.levels?.rfpower === 0.1, 10_000);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  const file = require("node:path").join(env.dir, "remote-txlog.jsonl");
  await waitFor(() => require("node:fs").existsSync(file) && require("node:fs").readFileSync(file, "utf8").trim() !== "");
  const entry = JSON.parse(require("node:fs").readFileSync(file, "utf8").trim().split("\n")[0]);
  assert.deepEqual([entry.powerW, entry.powerPct], [10, 0.1]);
}));

test("an idle, polled FTX-1 never looks stale to the console", LIMIT, withEnv({ permission: CAN_TX, ...FTX1, ...NO_RIG_MAX }, async env => {
  env.radio("s1r1").levels.RFPOWER = 0.1;
  env.radio("s1r1").raw.PC = null;
  enableTx(env, 100);
  await waitFor(() => env.radio("s1r1").log.includes("W PC; ;"), 10_000);
  const events = await env.openEvents(env.a, "s1r1");
  await sleep(12000);
  const frames = events.text.split("\n\n").filter(chunk => chunk.startsWith("data: ")).map(chunk => JSON.parse(chunk.slice(6)));
  assert.ok(frames.length > 0);
  const bad = frames.filter(frame => frame.connected !== true);
  assert.deepEqual(bad.map(frame => [frame.state, frame.connected]), []);
  events.request.destroy();
}));

const withPc = (pc, permission, expected, reason) => withEnv({ permission, ...FTX1, ...NO_RIG_MAX }, async env => {
  env.radio("s1r1").raw.PC = pc;
  env.radio("s1r1").levels.RFPOWER = 1;
  enableTx(env, 100);
  await waitFor(() => env.radio("s1r1").log.includes("W PC; ;"), 10_000);
  await sleep(700);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, expected, JSON.stringify(reply.json));
  if (reason) assert.equal(reply.json.error, reason);
  if (expected === 200) assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  assert.ok(!env.radio("s1r1").log.some(line => /^W PC\d/.test(line)));
});

test("SPA-1 set to 10 W (PC2010) passes a 10 W permit although the Hamlib fraction is 1.0", LIMIT, withPc("PC2010;", { ...CAN_TX, maxPowerW: 10 }, 200));
test("field head at 10 W (PC1010) passes a 10 W permit", LIMIT, withPc("PC1010;", { ...CAN_TX, maxPowerW: 10 }, 200));
test("SPA-1 set to 100 W (PC2100) is refused by a 10 W permit", LIMIT, withPc("PC2100;", { ...CAN_TX, maxPowerW: 10 }, 403, "Potencia fuera del permiso."));
test("an unreadable PC answer keeps the old fraction path: 100 W rated is refused by a 10 W permit", LIMIT, withPc("garbage;", { ...CAN_TX, maxPowerW: 10 }, 403, "Potencia fuera del permiso."));
