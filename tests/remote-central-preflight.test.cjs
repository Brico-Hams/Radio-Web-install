"use strict";
// Simulated radios only: the preflight gate and run on the central. Nothing here touches real hardware.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { startCentral, waitFor, sleep } = require("./helpers/remote-2a.cjs");
const { createPreflightStore } = require("../remote-preflight-store.cjs");

const LIMIT = { timeout: 90_000 };
const ONE_RADIO = Object.freeze({ stations: [{ id: "s1", radios: ["s1r1"] }] });
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];
const CAN_TX = { transmit: true, bands: BANDS, maxPowerW: 100 };
const PENDING = "Pendiente de preflight del titular.";
const withEnv = (options, body) => async () => {
  const env = await startCentral({ ...ONE_RADIO, ...options });
  try { await body(env); } finally { await env.cleanup(); }
};
const enableTx = (env, ratedPowerW = 100) => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
};
const storeOf = env => createPreflightStore({ dir: path.join(env.dir, "preflight") });
// The central keeps a radio's preflight status for 1 s.
const STATUS_CACHE_MS = 1100;
// As if the radio had been added after the first start with the preflight.
const makePending = async env => { storeOf(env).dropLegacy("s1r1"); await sleep(STATUS_CACHE_MS); };
const seedReport = (env, steps) => {
  const report = { id: "2026-12-16T10-00-00Z", radioId: "s1r1", startedAt: "x", endedAt: "y", version: "0", run: {}, outcome: "complete", steps };
  storeOf(env).save(report);
  return report.id;
};

test("a radio configured before the update is legacy: claims and PTT work as today", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  assert.equal(env.central.admin.preflight.status("s1r1").state, "legacy");
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  await env.ptt(env.a, "s1r1", false);
}));

test("a radio added after the first start is pending: claim refused 403", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  await makePending(env);
  assert.equal(env.central.admin.preflight.status("s1r1").state, "pending");
  const claim = await env.claim(env.a, "s1r1");
  assert.equal(claim.status, 403);
  assert.equal(claim.json.error, PENDING);
  const ptt = await env.ptt(env.a, "s1r1");
  assert.equal(ptt.status, 403);
  assert.equal(env.rigs.s1r1.ptt, 0);
}));

test("listening is never blocked and the state reports the preflight", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  await makePending(env);
  const state = await env.get("/api/state", env.a);
  assert.equal(state.status, 200, JSON.stringify(state.json));
  assert.equal(state.json.preflight?.state, "pending", JSON.stringify(state.json).slice(0, 300));
  assert.equal(state.json.txReason, PENDING);
}));

test("validated radio: voice allowed, cw refused for an unsupported mode", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  enableTx(env);
  await makePending(env);
  const id = seedReport(env, [{ id: "tx-voice", status: "ok" }, { id: "tx-cw", status: "unsupported" }]);
  assert.throws(() => env.central.admin.preflight.validate("s1r1", "2026-12-16T09-00-00Z"), error => error.code === "NOT_VALIDATABLE");
  assert.deepEqual(env.central.admin.preflight.validate("s1r1", id), { state: "validated", modes: ["voice"] });
  const cw = await env.cmd({ cmd: "cw", text: "TEST" }, env.a, { radio: "s1r1" });
  assert.equal(cw.status, 403, JSON.stringify(cw.json));
  assert.equal(cw.json.error, "Modo no validado en el preflight.");
  const ptt = await env.ptt(env.a, "s1r1");
  assert.equal(ptt.status, 200, JSON.stringify(ptt.json));
  await waitFor(() => env.rigs.s1r1.ptt === 1);
  await env.ptt(env.a, "s1r1", false);
}));

test("changing the radio's resources after validation makes it stale and refuses the claim", LIMIT, withEnv({ permission: CAN_TX }, async env => {
  await makePending(env);
  env.central.admin.preflight.validate("s1r1", seedReport(env, [{ id: "tx-voice", status: "ok" }]));
  assert.equal(env.central.admin.setResources("s1r1", { resources: ["ant-a"], isolated: false }).ok, true);
  await sleep(STATUS_CACHE_MS);
  assert.equal(env.central.admin.preflight.status("s1r1").state, "stale");
  const claim = await env.claim(env.a, "s1r1");
  assert.equal(claim.status, 403);
  assert.equal(claim.json.error, PENDING);
}));

// ---- the run (Task 4) ----
const ftxClockFake = () => {
  let now = Date.UTC(2026, 11, 16, 10, 0, 3);
  const timers = [];
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const timer = { fn, at: now + ms }; timers.push(timer); return timer; },
    clearTimeout: timer => { const at = timers.indexOf(timer); if (at >= 0) timers.splice(at, 1); },
    advance(ms) { now += ms; for (const timer of timers.filter(item => item.at <= now)) { timers.splice(timers.indexOf(timer), 1); timer.fn(); } }
  };
};
const withRun = (options, body) => async () => {
  const clock = ftxClockFake();
  const env = await startCentral({
    ...ONE_RADIO, permission: CAN_TX, audioOutputs: { s1r1: "Fake out" }, ...options,
    centralOptions: { ftxClock: clock, ftxTimeScale: options.ftxCentralScale ?? 200 }, testOptions: { fakeTxSink: true, ftxTimeScale: 200, ...options.testOptions }
  });
  const ticker = setInterval(() => clock.advance(1000), 50);
  try {
    await waitFor(() => env.central.stateOf("s1r1") === "rx", 30_000);
    await body(env, clock);
  } finally { clearInterval(ticker); await env.cleanup(); }
};
const RUN = { radioId: "s1r1", freqHz: 7_074_000, powerLimitW: 10, swrLimit: 2, modes: ["voice", "ft8"], callsign: "EA5KAO", ownerPresent: true, dummyLoad: true };
// The simulated radio is set to 40 % of a 100 W rig maximum (40 W): this run allows it.
const RUN_40W = { ...RUN, powerLimitW: 50 };
const finished = async env => {
  await waitFor(() => !env.central.admin.preflight.state("s1r1").running, 60_000);
  const id = env.central.admin.preflight.state("s1r1").reportId;
  assert.ok(id, "a report is saved");
  return env.central.admin.preflight.get("s1r1", id);
};
const txEvents = env => env.central.store.data().audit.filter(entry => /^(?:preflight-)?tx-(?:start|end)$/.test(entry.event));

test("preflight refuses when TX is off and when another client holds control", LIMIT, withRun({}, async env => {
  assert.equal(env.central.admin.preflight.start(RUN).code, "TX_NOT_ENABLED");
  enableTx(env, 10);
  assert.equal(env.central.admin.preflight.start({ ...RUN, dummyLoad: false }).code, "RUN_INVALID");
  assert.equal(env.central.admin.preflight.start({ ...RUN, freqHz: 7_250_000 }).code, "RUN_INVALID", "outside the IARU band plan");
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal(env.central.admin.preflight.start(RUN).code, "BUSY");
  assert.equal(env.rigs.s1r1.ptt, 0);
}));

test("full run on a simulated radio: voice and ft8 key and release, report complete, logged as the owner's preflight", LIMIT, withRun({}, async env => {
  enableTx(env, 100);
  env.rigs.s1r1.freq = 7_100_000;
  assert.deepEqual(env.central.admin.preflight.start(RUN_40W), { ok: true });
  assert.equal(env.central.admin.preflight.start(RUN_40W).code, "RUNNING");
  const report = await finished(env);
  assert.equal(report.outcome, "complete", JSON.stringify(report.steps));
  assert.deepEqual(report.steps.filter(step => step.id.startsWith("tx-")).map(step => [step.id, step.status]), [["tx-voice", "ok"], ["tx-ft8", "ok"]]);
  assert.equal(env.rigs.s1r1.ptt, 0);
  await waitFor(() => env.rigs.s1r1.freq === 7_100_000, 5000);
  await waitFor(() => txEvents(env).length === 4, 10_000).catch(() => assert.fail(JSON.stringify({ audit: env.central.store.data().audit.map(entry => entry.event), logs: env.logs.filter(line => /transmis|preflight|anotar/i.test(line)) })));
  const events = txEvents(env);
  assert.equal(events.filter(entry => entry.event === "preflight-tx-start").length, 2, JSON.stringify(events));
  assert.ok(events.every(entry => entry.event.startsWith("preflight-") && entry.operatorId === undefined && entry.radioId === "s1r1"), JSON.stringify(events));
  assert.equal(env.central.control.holder("s1r1"), null, "the control is given back");
  assert.deepEqual(env.central.admin.preflight.validate("s1r1", report.id), { state: "validated", modes: ["voice", "ft8"] });
}));

test("cw right after voice is keyed: the next test waits for the station to see RX again", LIMIT, withRun({ profiles: { s1r1: "yaesu-ftx-1" }, testOptions: { cwEnabled: true } }, async env => {
  enableTx(env, 100);
  const rig = env.rigs.s1r1;
  const mirror = setInterval(() => { rig.raw.TX = rig.ptt ? "TX1;" : "TX0;"; }, 20);
  let over = null;
  rig.onWrite = line => {
    if (/^KY(?!00)/.test(line)) { rig.ptt = 1; clearTimeout(over); over = setTimeout(() => { rig.ptt = 0; }, 1500); }
    else if (/^(?:KY00|TX0)/.test(line)) rig.ptt = 0;
  };
  try {
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["voice", "cw"], callsign: "" }), { ok: true });
    const report = await finished(env);
    assert.deepEqual(report.steps.filter(step => step.id.startsWith("tx-")).map(step => [step.id, step.status, step.reason]), [["tx-voice", "ok", null], ["tx-cw", "ok", null]]);
    assert.equal(rig.ptt, 0);
  } finally { clearInterval(mirror); clearTimeout(over); }
}));

test("a run started before the radio told its mode still puts that mode back", LIMIT, withRun({ profiles: { s1r1: "qrplabs-qmx" }, audioOutputs: {}, testOptions: { cwEnabled: true, ftxTimeScale: 5, rigMaxPowerW: 5 }, ftxCentralScale: 5 }, async env => {
  enableTx(env, 5);
  const rig = env.rigs.s1r1;
  const modes = [];
  let over = null;
  Object.assign(rig.raw, { VN: "VN1_04_010QMX;", MD: "MD8;", FW: "FW2500;", SP: "SP0;", SM: "SM010;", KY: "KY2;", PC: "PC45;", SW: "SW110;" });
  rig.onWrite = line => {
    if (/^MD/.test(line)) { rig.raw.MD = `${line};`; modes.push(line); }
    else if (/^KS/.test(line)) { rig.ptt = 1; clearTimeout(over); over = setTimeout(() => { rig.ptt = 0; }, 1500); }
    else if (line === "RX") rig.ptt = 0;
  };
  try {
    await waitFor(() => env.central.admin.preflight.state("s1r1").supported.includes("cw"), 10_000);
    await sleep(1500);
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN, modes: ["cw"] }), { ok: true });
    setTimeout(() => { rig.raw.MD = "MD2;"; }, 300);
    const report = await finished(env);
    assert.equal(report.steps.find(step => step.id === "restore").status, "ok");
    assert.equal(modes.at(-1), "MD2");
  } finally { clearTimeout(over); }
}));

test("QMX without a sound card: cw and ft8 pass in one run, each in its own mode, and the first mode comes back", LIMIT, withRun({ profiles: { s1r1: "qrplabs-qmx" }, audioOutputs: {}, testOptions: { cwEnabled: true, ftxTimeScale: 5, rigMaxPowerW: 5 }, ftxCentralScale: 5 }, async env => {
  enableTx(env, 5);
  const rig = env.rigs.s1r1;
  Object.assign(rig.raw, { VN: "VN1_04_010QMX;", MD: "MD2;", FW: "FW2500;", SP: "SP0;", SM: "SM010;", KY: "KY2;", PC: "PC45;", SW: "SW110;" });
  const modes = [];
  let tones = 0, over = null;
  rig.onWrite = line => {
    if (/^MD/.test(line)) { rig.raw.MD = `${line};`; modes.push(line); }
    else if (/^KS/.test(line)) { rig.ptt = 1; clearTimeout(over); over = setTimeout(() => { rig.ptt = 0; }, 1500); }
    else if (line === "RX") rig.ptt = 0;
    else if (/^TA\d{3,4}\./.test(line) && rig.ptt) tones += 1;
  };
  try {
    await waitFor(() => env.central.admin.preflight.state("s1r1").supported.includes("ft8"), 10_000);
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN, modes: ["cw", "ft8"] }), { ok: true });
    const report = await finished(env);
    assert.deepEqual(report.steps.filter(step => step.id.startsWith("tx-")).map(step => [step.id, step.status, step.reason]), [["tx-cw", "ok", null], ["tx-ft8", "ok", null]]);
    assert.deepEqual(report.steps.filter(step => step.id === "restore").map(step => [step.status, step.reason]), [["ok", null]]);
    assert.deepEqual(modes, ["MD3", "MD6", "MD2"]);
    assert.ok(tones > 50, String(tones));
    assert.equal(rig.ptt, 0);
    // The set power is unknown, so the rated 5 W count: a run limited to 3 W is never keyed.
    const before = tones;
    modes.length = 0;
    let keyed = false;
    const watch = rig.onWrite;
    rig.onWrite = line => { keyed ||= /^(?:TX|KY\d? ?\S)/.test(line); watch(line); };
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN, powerLimitW: 3, modes: ["ft8"] }), { ok: true });
    await waitFor(() => env.central.admin.preflight.state("s1r1").running, 5000);
    const refused = await finished(env);
    assert.equal(refused.steps.find(step => step.id === "tx-ft8").status, "fail");
    assert.equal(keyed, false);
    assert.equal(tones, before);
  } finally { clearTimeout(over); }
}));

// Time scale 5: an FT8 transmission stays keyed for about 2.6 s, long enough for the central to see TX late.
const SLOW_FT8 = { testOptions: { ftxTimeScale: 5 }, ftxCentralScale: 5 };
test("ft8 stays keyed until the whole message is sent, not cut at the key-down", LIMIT, withRun(SLOW_FT8, async env => {
  enableTx(env, 100);
  let keyed = 0;
  const meter = setInterval(() => { if (env.rigs.s1r1.ptt) keyed += 20; }, 20);
  try {
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["ft8"] }), { ok: true });
    const report = await finished(env);
    const step = report.steps.find(entry => entry.id === "tx-ft8");
    assert.equal(step.status, "ok", JSON.stringify(step));
    assert.ok(keyed > 1200, `keyed for about ${keyed} ms`);
    assert.equal(env.logs.some(line => /FT8\/FT4 cancelada/.test(line)), false);
  } finally { clearInterval(meter); }
}));

test("ft8 that the radio drops early is a failure, not an ok", LIMIT, withRun(SLOW_FT8, async env => {
  enableTx(env, 100);
  let since = null;
  const drop = setInterval(() => {
    if (!env.rigs.s1r1.ptt) return;
    since ??= Date.now();
    if (Date.now() - since > 700) env.rigs.s1r1.ptt = 0;
  }, 20);
  try {
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["ft8"] }), { ok: true });
    const report = await finished(env);
    const step = report.steps.find(entry => entry.id === "tx-ft8");
    assert.deepEqual([step.status, step.reason], ["fail", "La transmisión terminó antes de tiempo."], JSON.stringify(step));
    assert.equal(report.outcome, "failed");
  } finally { clearInterval(drop); }
}));

const withSwr = raw => async env => {
  enableTx(env, 100);
  const rig = env.rigs.s1r1;
  Object.assign(rig.raw, { RM6: `RM6${raw}000;` });
  const mirror = setInterval(() => { rig.raw.TX = rig.ptt ? "TX1;" : "TX0;"; }, 20);
  try {
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["ft8"], swrLimit: raw === "255" ? 2 : 3 }), { ok: true });
    const report = await finished(env);
    return report.steps.find(entry => entry.id === "tx-ft8");
  } finally { clearInterval(mirror); }
};

test("a full-scale SWR reading fails the test instead of counting as no meter", LIMIT, withRun({ ...SLOW_FT8, profiles: { s1r1: "yaesu-ftx-1" } }, async env => {
  const step = await withSwr("255")(env);
  assert.deepEqual([step.status, step.reason], ["fail", "ROE fuera de escala (infinita)."], JSON.stringify(step));
}));

test("a transmission cut by the agent's SWR protection says so", LIMIT, withRun({ ...SLOW_FT8, profiles: { s1r1: "yaesu-ftx-1" } }, async env => {
  const step = await withSwr("110")(env);
  assert.deepEqual([step.status, step.reason], ["fail", "La protección de la estación cortó la transmisión por ROE alta."], JSON.stringify(step));
  assert.ok(env.logs.some(line => /ROE alta: lectura 110/.test(line)), "the raw reading is logged");
  assert.ok(env.logs.some(line => /Medidores TX \(ms:PO\/ROE\/ALC\): \d+:\d+\/110\/\d+!?( |$)/.test(line)), "every reading of that transmission is logged with its power");
}));

test("cw is offered only when the station has remote CW switched on", LIMIT, withRun({ profiles: { s1r1: "yaesu-ftx-1" } }, async env => {
  enableTx(env, 100);
  assert.deepEqual(env.central.admin.preflight.state("s1r1").supported, ["voice", "ft8", "ft4"]);
  assert.equal(env.central.admin.preflight.start({ ...RUN_40W, modes: ["cw"], callsign: "" }).code, "RUN_INVALID");
}));

test("the menu step reads real values: an Elecraft K3S answers its 15 MN/MP entries", LIMIT, withRun({ profiles: { s1r1: "elecraft-k3s" } }, async env => {
  Object.assign(env.rigs.s1r1.raw, { MN: "MN255;", MP: "MP005;" });
  enableTx(env, 100);
  assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["voice"], callsign: "" }), { ok: true });
  const report = await finished(env);
  const menu = report.steps.find(step => step.id === "menu");
  assert.deepEqual(menu, { id: "menu", status: "ok", values: { listed: 15, read: 15, unavailable: 0, failed: 0 }, reason: null }, JSON.stringify(report.steps));
  assert.equal(env.rigs.s1r1.log.filter(line => line === "W MN255; 0").length, 15, "every read leaves the menu");
}));

test("stop during TX releases PTT and the report is cancelled", LIMIT, withRun({}, async env => {
  enableTx(env, 100);
  assert.equal(env.central.admin.preflight.start(RUN_40W).ok, true);
  await waitFor(() => env.rigs.s1r1.ptt === 1, 20_000);
  assert.equal(env.central.admin.preflight.stop("s1r1"), true);
  const report = await finished(env);
  assert.equal(report.outcome, "cancelled");
  assert.equal(env.rigs.s1r1.ptt, 0);
  assert.equal(report.steps.some(step => step.id === "tx-ft8"), false, "nothing keys after the stop");
}));

test("power above the run limit refuses the key-down, fails tx-voice and skips the rest", LIMIT, withRun({}, async env => {
  enableTx(env, 100);
  assert.equal(env.central.admin.preflight.start(RUN).ok, true);
  const report = await finished(env);
  const voice = report.steps.find(step => step.id === "tx-voice");
  assert.equal(voice.status, "fail");
  assert.match(voice.reason, /TX rechazada/);
  assert.equal(report.steps.find(step => step.id === "tx-ft8").status, "skipped");
  assert.equal(report.outcome, "failed");
  assert.equal(env.rigs.s1r1.ptt, 0);
  assert.throws(() => env.central.admin.preflight.validate("s1r1", report.id), error => error.code === "NOT_VALIDATABLE");
}));

test("the menu-write step changes one FTX-1 menu entry by its step and puts it back; menu writes open only after validating it", LIMIT, withRun({ profiles: { s1r1: "yaesu-ftx-1" }, permission: { ...CAN_TX, control: true, listen: true } }, async env => {
  const rig = env.rigs.s1r1;
  rig.raw.EX010104 = "EX0101040300;";
  rig.onWrite = line => { const match = /^(EX\d{6})\d+$/.exec(line); if (match) rig.raw[match[1]] = `${line};`; };
  enableTx(env, 100);
  const before = await env.call("POST", "/api/settings?radio=s1r1", { token: env.a.token, body: { id: "ex-010104", value: 320 } });
  assert.equal(before.status, 403, JSON.stringify(before.json));
  assert.match(before.json.error, /preflight/);
  assert.equal(rig.raw.EX010104, "EX0101040300;", "nothing written before the preflight");

  assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["voice"], callsign: "" }), { ok: true });
  const report = await finished(env);
  const step = report.steps.find(entry => entry.id === "menu-write");
  assert.equal(step?.status, "ok", JSON.stringify(report.steps));
  assert.equal(step.values.restored, true);
  assert.deepEqual([step.values.id, step.values.from, step.values.to], ["ex-010104", "0300", "320"]);
  assert.equal(rig.raw.EX010104, "EX0101040300;", "the old value is back");
  assert.equal(env.central.admin.preflight.validate("s1r1", report.id).state, "validated");
  await sleep(STATUS_CACHE_MS);

  const after = await env.call("POST", "/api/settings?radio=s1r1", { token: env.a.token, body: { id: step.values.id, value: Number(step.values.to) } });
  assert.equal(after.status, 200, JSON.stringify(after.json));
  assert.equal(rig.raw.EX010104, "EX0101040320;");
}));

test("a transmission whose SWR meter cannot be read is cut and never passes", LIMIT, withRun({ ...SLOW_FT8, testOptions: { ftxTimeScale: 2 }, ftxCentralScale: 2, profiles: { s1r1: "yaesu-ftx-1" } }, async env => {
  enableTx(env, 100);
  const rig = env.rigs.s1r1;
  Object.assign(rig.raw, { RM4: "", RM5: "", RM6: "" });
  const mirror = setInterval(() => { rig.raw.TX = rig.ptt ? "TX1;" : "TX0;"; }, 20);
  try {
    assert.deepEqual(env.central.admin.preflight.start({ ...RUN_40W, modes: ["ft8"] }), { ok: true });
    const report = await finished(env);
    const step = report.steps.find(entry => entry.id === "tx-ft8");
    assert.deepEqual([step.status, step.reason], ["fail", "No se pudo leer la ROE durante la transmisión: la protección iba a ciegas."], JSON.stringify(step));
    assert.ok(env.logs.some(line => /PTT off: sin lectura de ROE/.test(line)), env.logs.slice(-6).join(" | "));
    assert.equal(rig.ptt, 0);
  } finally { clearInterval(mirror); }
}));
