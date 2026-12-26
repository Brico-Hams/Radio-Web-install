"use strict";
// Phase 2a task 8: the admin page of the central (127.0.0.1, PIN): withdraw control, unlock after RX is confirmed, the
// physical-disconnect mark and the radios' resources. None of it opens TX.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const admin = require("../remote-admin.cjs");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor } = require("./helpers/remote-2a.cjs");

const PIN = "correct horse battery";
const LIMIT = { timeout: 90_000 };

async function startPage(env, { now } = {}) {
  await admin.setPin(env.dir, PIN);
  const access = () => ({ auth: env.central.auth, store: env.central.store, spki: env.central.spki, agentId: env.central.store.data().agentId, address: "127.0.0.1", central: env.central });
  const controller = { status: () => ({ running: true }), stop: async () => {}, access };
  let port = 0;
  await new Promise(resolve => { const probe = http.createServer().listen(0, "127.0.0.1", () => { port = probe.address().port; probe.close(resolve); }); });
  const server = admin.createAdminServer({ configDir: env.dir, controller, port, ...(now ? { now } : {}) });
  await server.start();
  const call = (method, route, { body, cookie, csrf } = {}) => new Promise((resolve, reject) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const headers = { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { "X-CSRF-Token": csrf } : {}) };
    if (text) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = Buffer.byteLength(text); }
    const request = http.request({ host: "127.0.0.1", port, method, path: route, headers }, response => {
      let data = "";
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => { let json = null; try { json = JSON.parse(data); } catch { /* not JSON */ } resolve({ status: response.statusCode, headers: response.headers, json, text: data }); });
    });
    request.on("error", reject);
    request.end(text);
  });
  const login = await call("POST", "/api/admin/login", { body: { pin: PIN } });
  const session = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  const page = (method, route, body) => call(method, route, { body, ...session });
  return { page, call, close: () => server.close() };
}

const withPage = (options, body) => async () => {
  const env = await startCentral(options);
  const page = await startPage(env);
  try { await body(env, page); } finally { await page.close(); await env.cleanup(); }
};
const SHARED_TX = { ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true };

test("the radio pages need the admin session and the CSRF key", LIMIT, withPage(THREE_RADIOS_TWO_STATIONS, async (env, page) => {
  assert.equal((await page.call("GET", "/api/admin/radios")).status, 401);
  assert.equal((await page.call("POST", "/api/admin/radios/withdraw", { body: { radioId: "s1r1" } })).status, 401);
  assert.equal((await page.call("POST", "/api/admin/radios/unlock", { body: { radioId: "s1r1" }, cookie: "radicodex_admin=x" })).status, 401);
  const listed = await page.page("GET", "/api/admin/radios");
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.json.radios.map(radio => radio.id), ["s1r1", "s1r2", "s2r1"]);
  assert.equal((await page.page("POST", "/api/admin/radios/withdraw", { radioId: "s1r1", extra: 1 })).status, 400);
}));

test("withdrawing control releases the PTT first, is logged, and does not open TX", LIMIT, withPage(SHARED_TX, async (env, page) => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(env.radio("s1r1").ptt);
  const reply = await page.page("POST", "/api/admin/radios/withdraw", { radioId: "s1r1" });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.withdrawn, true);
  assert.ok(!env.radio("s1r1").ptt, "PTT is off");
  assert.equal(env.central.control.holder("s1r1"), null);
  assert.ok(env.logs.some(text => text.includes("s1r1") && text.includes("admin")), "logged");
  // Nothing to withdraw now, and the radio keeps receiving.
  assert.equal((await page.page("POST", "/api/admin/radios/withdraw", { radioId: "s1r1" })).json.withdrawn, false);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  // The client may ask again, but the page never keyed anything by itself.
  const lines = keyingLines(env.radio("s1r2"));
  assert.deepEqual(lines, []);
}));

const enableStoreTx = env => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: stamp, noForwarding: stamp } });
};

// Withdrawing control is the admin's emergency action on a radio: TX stays off until it is confirmed again.
test("withdrawing control switches the radio's TX off in the store", LIMIT, withPage(SHARED_TX, async (env, page) => {
  enableStoreTx(env);
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, true);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  const reply = await page.page("POST", "/api/admin/radios/withdraw", { radioId: "s1r1" });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.withdrawn, true);
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, false);
  assert.ok(env.central.store.data().audit.some(entry => entry.event === "tx-disabled"));
  // With nobody to withdraw, TX is still switched off.
  enableStoreTx(env);
  assert.equal((await page.page("POST", "/api/admin/radios/withdraw", { radioId: "s1r1" })).json.withdrawn, false);
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, false);
  assert.equal((await page.page("POST", "/api/admin/radios/withdraw", { radioId: "unknown" })).status, 200, "an unknown radio is not an error");
}));

test("the TX list shows who is transmitting now, and nobody afterwards", LIMIT, withPage(SHARED_TX, async (env, page) => {
  const listed = async () => (await page.page("GET", "/api/admin/radios/tx")).json.radios;
  assert.deepEqual(await listed(), (await listed()).map(radio => ({ ...radio, transmitting: null })));
  assert.equal((await listed()).length, 3);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  const radio = (await listed()).find(item => item.radioId === "s1r1");
  assert.equal(radio.stationId, env.stationIds.s1);
  assert.deepEqual(Object.keys(radio.transmitting).sort(), ["entry", "operator", "radioId", "since"]);
  assert.equal(radio.transmitting.radioId, "s1r1");
  assert.equal(radio.transmitting.entry, "lan");
  assert.ok(Number.isFinite(Date.parse(radio.transmitting.since)));
  assert.equal((await listed()).filter(item => item.transmitting !== null).length, 1);
  await env.ptt(env.a, "s1r1", false);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  assert.equal((await listed()).filter(item => item.transmitting !== null).length, 0);
}));

test("a radio is unlocked only after RX is confirmed", LIMIT, withPage(SHARED_TX, async (env, page) => {
  const rig = env.radio("s1r1");
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  rig.stuckPtt = true;
  assert.equal((await env.release(env.a, "s1r1")).status, 503);
  await waitFor(() => env.central.control.isBlocked("s1r1"), 10_000);
  const blocked = (await page.page("GET", "/api/admin/radios")).json.radios.find(radio => radio.id === "s1r1");
  assert.equal(blocked.blocked, true);
  const refused = await page.page("POST", "/api/admin/radios/unlock", { radioId: "s1r1" });
  assert.equal(refused.status, 409);
  assert.equal(env.central.control.isBlocked("s1r1"), true);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  rig.stuckPtt = false;
  rig.ptt = 0;
  assert.equal((await page.page("POST", "/api/admin/radios/unlock", { radioId: "s1r1" })).status, 200);
  assert.equal(env.central.control.isBlocked("s1r1"), false);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
}));

test("the physical-disconnect mark exempts an offline radio only when TX is open, and never opens TX itself", LIMIT, async () => {
  const closed = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, hung: ["s1r2"] });
  const closedPage = await startPage(closed);
  try {
    assert.equal((await closedPage.page("POST", "/api/admin/radios/disconnected", { radioId: "s1r2", disconnected: true })).status, 200);
    assert.equal((await closedPage.page("GET", "/api/admin/radios")).json.radios.find(radio => radio.id === "s1r2").disconnected, true);
    const reply = await closed.ptt(closed.a, "s1r1");
    assert.equal(reply.status, 403, "the gate is closed in normal use");
    for (const id of ["s1r1", "s2r1"]) assert.deepEqual(keyingLines(closed.radio(id)), []);
    assert.equal((await closedPage.page("POST", "/api/admin/radios/disconnected", { radioId: "s1r2", disconnected: "yes" })).status, 400);
  } finally { await closedPage.close(); await closed.cleanup(); }

  const open = await startCentral({ ...SHARED_TX, hung: ["s1r2"] });
  const openPage = await startPage(open);
  try {
    await waitFor(() => open.central.stateOf("s1r2") === "offline", 15_000);
    assert.notEqual((await open.ptt(open.a, "s1r1")).status, 200, "an unmarked offline radio blocks the group");
    assert.equal((await openPage.page("POST", "/api/admin/radios/disconnected", { radioId: "s1r2", disconnected: true })).status, 200);
    assert.equal((await open.ptt(open.a, "s1r1")).status, 200, "the marked radio no longer blocks it");
    await open.ptt(open.a, "s1r1", false);
    assert.equal((await openPage.page("POST", "/api/admin/radios/disconnected", { radioId: "s1r2", disconnected: false })).status, 200);
    assert.notEqual((await open.ptt(open.a, "s1r1")).status, 200, "clearing the mark closes it again");
  } finally { await openPage.close(); await open.cleanup(); }
});

test("resources are set from the page, refused while the group transmits, and never open TX", LIMIT, withPage(SHARED_TX, async (env, page) => {
  const set = (radioId, resources, isolated) => page.page("POST", "/api/admin/radios/resources", { radioId, resources, isolated });
  assert.equal((await set("s2r1", ["ant-b"], true)).status, 200);
  const listed = (await page.page("GET", "/api/admin/radios")).json.radios;
  assert.deepEqual(listed.find(radio => radio.id === "s2r1").group, ["s2r1"]);
  assert.deepEqual(listed.find(radio => radio.id === "s2r1").resources, ["ant-b"]);
  assert.equal((await set("s2r1", ["bad resource!"], true)).status, 400);
  assert.equal((await set("nope", null, false)).status, 409);
  // While a radio of the group transmits, neither it nor a radio joining it can change.
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.equal((await set("s1r2", ["x"], true)).status, 409);
  assert.equal((await set("s1r1", ["x"], true)).status, 409);
  assert.equal((await set("s2r1", null, false)).status, 409, "joining the group of a transmitting radio");
  assert.equal((await set("s2r1", ["ant-b"], true)).status, 200, "an unrelated change is fine");
  await env.ptt(env.a, "s1r1", false);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  assert.equal((await set("s1r2", ["x"], true)).status, 200);
  // A resource change never keys a radio.
  assert.deepEqual(keyingLines(env.radio("s1r2")), []);
  assert.deepEqual(keyingLines(env.radio("s2r1")), []);
}));

test("changing resources from the page switches the TX of the radios whose group changed off", LIMIT, withPage(SHARED_TX, async (env, page) => {
  enableStoreTx(env);
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, true);
  const set = (radioId, resources, isolated) => page.page("POST", "/api/admin/radios/resources", { radioId, resources, isolated });
  assert.equal((await set("s1r1", ["ant-a"], true)).status, 200);
  assert.equal(env.central.store.radioTx(env.stationIds.s1, "s1r1").enabled, false);
  const listed = (await page.page("GET", "/api/admin/radios/tx")).json.radios.find(radio => radio.radioId === "s1r1");
  assert.deepEqual([listed.resources, listed.isolated, listed.blocked], [["ant-a"], true, false]);
  assert.equal((await set("s1r1", [], false)).status, 200);
  assert.equal((await set("s1r1", [], true)).status, 200, "isolated with no names is valid");
  assert.equal((await set("s1r1", null, true)).status, 400, "isolated needs a list");
}));

test("a blocked radio is flagged in the TX list until it is unlocked", LIMIT, withPage(SHARED_TX, async (env, page) => {
  const rig = env.radio("s1r1");
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  rig.stuckPtt = true;
  assert.equal((await env.release(env.a, "s1r1")).status, 503);
  await waitFor(() => env.central.control.isBlocked("s1r1"), 10_000);
  const blockedOf = async () => (await page.page("GET", "/api/admin/radios/tx")).json.radios.find(radio => radio.radioId === "s1r1").blocked;
  assert.equal(await blockedOf(), true);
  const refused = await page.page("POST", "/api/admin/radios/unlock", { radioId: "s1r1" });
  assert.deepEqual([refused.status, refused.json.code], [409, "RX_NOT_CONFIRMED"]);
  rig.stuckPtt = false;
  rig.ptt = 0;
  assert.equal((await page.page("POST", "/api/admin/radios/unlock", { radioId: "s1r1" })).status, 200);
  assert.equal(await blockedOf(), false);
}));

test("a client that loses TX or its band while keyed has the PTT released within one watchdog tick, keeping control", LIMIT, async () => {
  const env = await startCentral(SHARED_TX);
  try {
    const rig = env.radio("s1r1");
    const station = env.stationIds.s1;
    const grant = { radios: ["s1r1", "s1r2"], listen: true, control: true, transmit: true, bands: [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }], maxPowerW: 100 };
    const offLines = () => rig.log.filter(line => line === "T 0").length;
    for (const change of [{ transmit: false }, { bands: [{ name: "20m", minHz: 14_000_000, maxHz: 14_350_000 }] }]) {
      env.central.store.setPermission(env.a.operatorId, station, grant);
      assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
      assert.ok(rig.ptt);
      const before = offLines();
      const began = Date.now();
      env.central.store.setPermission(env.a.operatorId, station, { ...grant, ...change });
      await waitFor(() => !rig.ptt, 1500);
      assert.ok(Date.now() - began <= 1500);
      assert.ok(offLines() > before, "T 0 was sent");
      assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id, "control is kept");
      await env.ptt(env.a, "s1r1", false);
      await waitFor(() => env.central.stateOf("s1r1") === "rx", 30_000);
    }
  } finally { await env.cleanup(); }
});

// ---- preflight per radio (docs/superpowers/specs/2026-12-16-radio-preflight-design.md) ----
const ONE_RADIO = { stations: [{ id: "s1", radios: ["s1r1"] }], permission: { transmit: true, bands: [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }], maxPowerW: 100 } };
const PREFLIGHT_RUN = { radioId: "s1r1", freqHz: 7_074_000, powerLimitW: 50, swrLimit: 2, modes: ["voice"], callsign: "", ownerPresent: true, dummyLoad: true };

test("preflight routes need the admin session and refuse a run without TX or the owner's marks", LIMIT, withPage(ONE_RADIO, async (env, page) => {
  assert.equal((await page.call("GET", "/api/admin/preflight?radioId=s1r1")).status, 401);
  assert.equal((await page.call("POST", "/api/admin/preflight/start", { body: PREFLIGHT_RUN })).status, 401);
  const view = await page.page("GET", "/api/admin/preflight?radioId=s1r1");
  assert.equal(view.status, 200);
  assert.equal(view.json.status.state, "legacy");
  assert.equal(view.json.state.running, false);
  assert.deepEqual(view.json.reports, []);
  assert.equal((await page.page("GET", "/api/admin/preflight?radioId=nope")).status, 404);
  assert.equal((await page.page("POST", "/api/admin/preflight/start", PREFLIGHT_RUN)).json.code, "PREFLIGHT_TX_NOT_ENABLED");
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
  const unmarked = await page.page("POST", "/api/admin/preflight/start", { ...PREFLIGHT_RUN, dummyLoad: false });
  assert.equal(unmarked.status, 400);
  assert.equal(unmarked.json.code, "PREFLIGHT_RUN_INVALID");
  assert.match(unmarked.json.error, /declaraciones/);
  // 14.200 typed in the kHz field: the answer names the field and the unit.
  const inMHz = await page.page("POST", "/api/admin/preflight/start", { ...PREFLIGHT_RUN, freqHz: 14_200 });
  assert.equal(inMHz.status, 400);
  assert.match(inMHz.json.error, /Frecuencia .*kHz/);
  assert.equal(env.rigs.s1r1.ptt, 0);
}));

test("export md is an attachment and holds no secret fields; validate needs a clean report", LIMIT, withPage(ONE_RADIO, async (env, page) => {
  const { createPreflightStore } = require("../remote-preflight-store.cjs");
  const path = require("node:path");
  const report = { id: "2026-12-16T10-00-00Z", radioId: "s1r1", startedAt: "a", endedAt: "b", version: "0", model: "FTX-1", firmware: null,
    run: { freqHz: 7_074_000, band: "40m", powerLimitW: 10, swrLimit: 2, modes: ["voice"], callsign: "EA5KAO", ownerPresent: true, dummyLoad: true }, outcome: "failed",
    steps: [{ id: "tx-voice", status: "fail", values: { maxPowerW: 12 }, reason: "Potencia" }] };
  createPreflightStore({ dir: path.join(env.dir, "preflight") }).save(report);
  const md = await page.page("GET", `/api/admin/preflight/export?radioId=s1r1&reportId=${report.id}&format=md`);
  assert.equal(md.status, 200);
  assert.match(md.headers["content-disposition"], /^attachment; filename="preflight-s1r1-2026-12-16T10-00-00Z\.md"$/);
  assert.match(md.text, /tx-voice/);
  assert.doesNotMatch(md.text, /pin|token|clave|secret/i);
  // The copy for sharing with BricoHams leaves the callsign out.
  const shared = await page.page("GET", `/api/admin/preflight/export?radioId=s1r1&reportId=${report.id}&format=json&share=1`);
  assert.equal(shared.status, 200);
  assert.match(shared.headers["content-disposition"], /filename="preflight-s1r1-2026-12-16T10-00-00Z-share\.json"/);
  assert.doesNotMatch(shared.text, /EA5KAO|callsign/);
  assert.equal(JSON.parse(shared.text).model, "FTX-1");
  assert.match((await page.page("GET", `/api/admin/preflight/export?radioId=s1r1&reportId=${report.id}&format=json`)).text, /EA5KAO/, "the owner’s own copy keeps it");
  assert.equal((await page.page("GET", `/api/admin/preflight/export?radioId=s1r1&reportId=../x&format=md`)).status, 404);
  assert.equal((await page.page("GET", `/api/admin/preflight/export?radioId=s1r1&reportId=${report.id}&format=html`)).status, 400);
  const validate = await page.page("POST", "/api/admin/preflight/validate", { radioId: "s1r1", reportId: report.id });
  assert.equal(validate.status, 409);
  assert.equal(validate.json.code, "PREFLIGHT_NOT_VALIDATABLE");
}));

test("logout stops a running preflight", LIMIT, withPage({ ...ONE_RADIO, audioOutputs: { s1r1: "Fake out" }, testOptions: { fakeTxSink: true } }, async (env, page) => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 30_000);
  assert.equal((await page.page("POST", "/api/admin/preflight/start", PREFLIGHT_RUN)).status, 202);
  await waitFor(() => env.rigs.s1r1.ptt === 1, 20_000);
  assert.equal((await page.page("POST", "/api/admin/logout")).status, 200);
  await waitFor(() => !env.central.admin.preflight.state("s1r1").running, 20_000);
  assert.equal(env.rigs.s1r1.ptt, 0);
  const id = env.central.admin.preflight.state("s1r1").reportId;
  assert.equal(env.central.admin.preflight.get("s1r1", id).outcome, "cancelled");
}));

test("an admin session that expires stops a running preflight", LIMIT, async () => {
  const env = await startCentral({ ...ONE_RADIO, audioOutputs: { s1r1: "Fake out" }, testOptions: { fakeTxSink: true } });
  let shift = 0;
  const page = await startPage(env, { now: () => Date.now() + shift });
  try {
    const stamp = new Date().toISOString();
    env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
    await waitFor(() => env.central.stateOf("s1r1") === "rx", 30_000);
    assert.equal((await page.page("POST", "/api/admin/preflight/start", PREFLIGHT_RUN)).status, 202);
    await waitFor(() => env.rigs.s1r1.ptt === 1, 20_000);
    shift = 11 * 60_000; // past the 10-minute idle limit
    await waitFor(() => !env.central.admin.preflight.state("s1r1").running, 10_000);
    assert.equal(env.rigs.s1r1.ptt, 0);
    const id = env.central.admin.preflight.state("s1r1").reportId;
    assert.equal(env.central.admin.preflight.get("s1r1", id).outcome, "cancelled");
  } finally { await page.close(); await env.cleanup(); }
});

test("the live page shows each radio's frequency, state and transmission, only to the owner and without renewing the session", LIMIT, withPage(SHARED_TX, async (env, page) => {
  assert.equal((await page.call("GET", "/api/admin/live")).status, 401);
  const radio = async () => (await page.page("GET", "/api/admin/live")).json.radios.find(item => item.id === "s1r1");
  await waitFor(async () => (await radio()).state === "rx" && (await radio()).freq !== null);
  const idle = await radio();
  assert.equal(idle.freq, env.rigs.s1r1.freq);
  assert.deepEqual([idle.transmitting, idle.inUse, idle.txEnabled], [false, false, false]);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await waitFor(async () => (await radio()).transmitting);
  assert.equal((await radio()).inUse, true);
  const reply = await page.page("GET", "/api/admin/live");
  assert.deepEqual([reply.json.running, reply.json.relay], [true, { configured: false, connected: false }]);
  assert.equal(reply.headers["set-cookie"], undefined);
  assert.equal(/token|csrf|secret/i.test(reply.text), false);
}));

test("the panel log says which operator, station and permissions a change was about", LIMIT, withPage(THREE_RADIOS_TWO_STATIONS, async (env, page) => {
  const stationId = Object.values(env.stationIds)[0];
  const permission = { radios: ["s1r1"], listen: true, control: true, transmit: true, bands: [], maxPowerW: 25 };
  assert.equal((await page.page("POST", "/api/admin/permissions", { operatorId: env.a.operatorId, stationId, permission })).status, 200);
  const dir = path.join(env.dir, "audit");
  const lines = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.startsWith("admin-")).flatMap(name => fs.readFileSync(path.join(dir, name), "utf8").split("\n").slice(0, -1)).map(JSON.parse) : []);
  await waitFor(() => lines().some(line => line.action === "POST /api/admin/permissions"), 5000);
  const line = lines().find(item => item.action === "POST /api/admin/permissions");
  assert.equal(line.actor, "local-pin");
  for (const part of [`operatorId=${env.a.operatorId}`, `stationId=${stationId}`, "transmit=true", "maxPowerW=25"]) assert.ok(line.target.includes(part), part);
  assert.doesNotMatch(JSON.stringify(lines()), new RegExp(PIN));
}));

test("only the owner changes the DX cluster, and its state never needs more than a session", LIMIT, withPage(THREE_RADIOS_TWO_STATIONS, async (env, page) => {
  assert.equal((await page.call("GET", "/api/admin/dxcluster")).status, 401);
  assert.deepEqual((await page.page("GET", "/api/admin/dxcluster")).json, { available: true, owner: true, enabled: false, host: "", port: null, callsign: "", connected: false, spots: 0 });
  assert.equal((await page.page("POST", "/api/admin/dxcluster/enable", { host: "127.0.0.1", port: 4532, callsign: "T1A" })).status, 400);
  assert.equal((await page.page("POST", "/api/admin/dxcluster/enable", { host: "dx.example.net", port: 23, callsign: "EA5XXX", extra: 1 })).status, 400);
  assert.equal((await page.page("POST", "/api/admin/dxcluster/disable", {})).status, 200);
  await page.page("POST", "/api/admin/local/accounts", { login: "second", password: "another horse battery" });
  const login = await page.call("POST", "/api/admin/local/login", { body: { login: "second", password: "another horse battery" } });
  assert.equal(login.status, 200);
  const other = { cookie: login.headers["set-cookie"][0].split(";")[0], csrf: login.json.csrf };
  assert.equal((await page.call("GET", "/api/admin/dxcluster", other)).json.owner, false);
  assert.equal((await page.call("POST", "/api/admin/dxcluster/enable", { ...other, body: { host: "dx.example.net", port: 23, callsign: "EA5XXX" } })).json.code, "LOCAL_PIN_REQUIRED");
}));
