"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor, sleep, WINDOW } = require("./helpers/remote-2a.cjs");
const { createCentral, productionOptions } = require("../remote-central.cjs");
const { V2_ROUTES, CENTRAL_ROUTES } = require("../remote-v2-routes.cjs");

const LIMIT = { timeout: 90_000 };
const withEnv = (options, body) => async () => {
  const env = await startCentral(options);
  try { await body(env); } finally { await env.cleanup(); }
};
const SHARED_TX = { ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true };

test("FoxSDR status relays only receiver fields for the configured radio", LIMIT, async t => {
  const http = require("node:http");
  const { once } = require("node:events");
  let upstreamOffline = false;
  const fox = http.createServer((request, response) => {
    assert.equal(request.url, "/api/status");
    if (upstreamOffline) {
      response.writeHead(503).end();
      return;
    }
    response.end(JSON.stringify({ running: true, faulted: false, centerHz: 7100000,
      vfoOffsetHz: 1000, mode: "USB", signalDb: -55, txActive: true }));
  });
  fox.listen(0, "127.0.0.1");
  await once(fox, "listening");
  t.after(() => new Promise(resolve => fox.close(resolve)));
  const config = { RADICODEX_FOXSDR_PORT: String(fox.address().port), RADICODEX_FOXSDR_RADIO: "s1r1" };
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
    process.env[key] = value;
  }
  await withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
    const url = "/api/foxsdr/status?radio=s1r1";
    assert.equal((await env.call("GET", url, {})).status, 401);
    assert.equal((await env.get("/api/foxsdr/status?radio=s1r2", env.a)).status, 404);
    assert.equal((await env.get("/api/config?radio=s1r1", env.a)).json.foxsdr, true);
    assert.equal((await env.get("/api/config?radio=s1r2", env.a)).json.foxsdr, undefined);
    const reply = await env.get(url, env.a);
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.json, { running: true, faulted: false, frequencyHz: 7101000, mode: "USB", signalDb: -55 });
    upstreamOffline = true;
    assert.equal((await env.get(url, env.a)).status, 503);
  })();
});

test("3 radios in 2 stations: one control per radio and one radio per client", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  assert.equal((await env.claim(env.a, "s2r1")).status, 409);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
}));

test("GET /api/config reports RX audio only for a radio with an audio input", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, audioInputs: { s1r1: "USB Audio CODEC" } }, async env => {
  assert.deepEqual((await env.get("/api/config?radio=s1r1", env.a)).json.audio, { rx: true, tx: false });
  assert.deepEqual((await env.get("/api/config?radio=s1r2", env.a)).json.audio, { rx: false, tx: false });
}));

test("a route the central does not offer is 404 not_offered for an enrolled client", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const reply = await env.call("GET", "/api/nothing-here", { token: env.a.token });
  assert.equal(reply.status, 404);
  assert.equal(reply.json.error, "not_offered");
}));

test("without ?radio= the single configured radio answers even if more are registered", LIMIT, async () => {
  const one = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, configured: ["s1r1"] });
  try { assert.equal((await one.get("/api/state", one.a)).status, 200); } finally { await one.cleanup(); }
  const both = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, configured: ["s1r1", "s1r2"] });
  try { assert.equal((await both.get("/api/state", both.a)).status, 400); } finally { await both.cleanup(); }
});

test("a client with two sessions still controls one radio", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const second = { ...env.a, token: env.login(env.a) };
  assert.notEqual(second.token, env.a.token);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(second, "s2r1")).status, 409);
  assert.equal((await env.claim(second, "s1r2")).status, 409);
}));

test("GET /api/v2/stations lists every station and radio with its state", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const reply = await env.stations(env.a);
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.json.stations.flatMap(station => station.radios).sort(), ["s1r1", "s1r2", "s2r1"]);
  assert.ok(reply.json.stations.every(station => station.radioStates.every(radio => radio.state === "rx")));
  assert.equal((await env.call("GET", "/api/v2/stations", {})).status, 401);
}));

test("a radio id that does not exist is 404 and a missing one is 400 with several radios", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  assert.equal((await env.claim(env.a, "nope")).status, 404);
  assert.equal((await env.claim(env.a, undefined)).status, 400);
}));

test("never two TX in a group, also with interleaved requests and a stale RX confirmation", LIMIT, withEnv({ ...SHARED_TX, testOptions: { confirmDelayMs: 300 } }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
  // Both keying requests must refresh the RX confirmation (older than 4 s) and so await before reserving the group.
  await sleep(4600);
  const keyUp = (client, radio) => env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, client, { radio });
  const [x, y] = await Promise.all([keyUp(env.a, "s1r1"), keyUp(env.b, "s2r1")]);
  assert.equal([x, y].filter(reply => reply.status === 200).length, 1, JSON.stringify([x.json, y.json]));
  const keyed = ["s1r1", "s2r1"].filter(id => keyingLines(env.radio(id)).length > 0);
  assert.equal(keyed.length, 1);
}));

test("a rotor move that starts during a stale-RX keying request makes the key-up refuse", LIMIT, withEnv({
  ...SHARED_TX, testOptions: { confirmDelayMs: 800 },
  rotorService: { operate: async () => { await sleep(1500); return { ok: true }; }, snapshot: () => ({}) }
}, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  await sleep(4600);
  const key = env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 1 }, env.a, { radio: "s1r1" });
  await sleep(100);
  const move = env.call("POST", "/api/rotor?radio=s1r1", { token: env.a.token, body: { operation: "goto" } });
  const [keyReply, moveReply] = await Promise.all([key, move]);
  assert.equal(moveReply.status, 200, JSON.stringify(moveReply.json));
  assert.equal(keyReply.status, 409, JSON.stringify(keyReply.json));
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.deepEqual(keyingLines(env.radio(id)), [], id);
}));

test("a stop is accepted from the other client and ends the reservation", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.notEqual((await env.ptt(env.b, "s2r1")).status, 200);
  assert.equal((await env.ptt(env.b, "s2r1", false)).status, 200);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
}));

test("an offline radio blocks TX of its group", LIMIT, withEnv({ ...SHARED_TX }, async env => {
  await env.radio("s1r2").close();
  await waitFor(() => env.central.stateOf("s1r2") !== "rx", 15_000);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403);
  assert.equal(reply.json.error, "Recurso del grupo no disponible para transmitir.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("a hung radio agent blocks TX of its group", LIMIT, withEnv({ ...SHARED_TX, hung: ["s1r2"] }, async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "offline", 15_000);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403);
  assert.equal(reply.json.error, "Recurso del grupo no disponible para transmitir.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("an isolated radio is not blocked by an offline radio of another group", LIMIT, withEnv({
  ...SHARED_TX, resources: { s1r1: { resources: ["a"], isolated: true }, s1r2: { resources: ["b"], isolated: true }, s2r1: { resources: ["c"], isolated: true } }
}, async env => {
  await env.radio("s1r2").close();
  await waitFor(() => env.central.stateOf("s1r2") !== "rx", 15_000);
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  await env.ptt(env.a, "s1r1", false);
}));

test("phase 1 single-radio clients keep working without ?radio", LIMIT, withEnv({ stations: [{ id: "s1", radios: ["only"] }] }, async env => {
  const state = await env.get("/api/state", env.a);
  assert.equal(state.status, 200);
  assert.equal((await env.cmd({ cmd: "freq", value: 7_100_000 }, env.a)).status, 200);
  assert.equal((await env.get("/api/me", env.a)).json.radio, "only");
}));

test("the production central refuses injected fork, txPermit and TX options", () => {
  for (const key of ["fork", "txPermit", "testTxPermit", "txEnabled", "txGate"]) {
    assert.throws(() => productionOptions([], { [key]: () => ({}) }), /transmisi/);
  }
  assert.throws(() => productionOptions(["--tx-gate", "1"]), /no admitido/i);
  assert.throws(() => productionOptions(["--allow-tx", "1"]), /no admitido/i);
  assert.throws(() => createCentral({ configDir: "x", fork: "nope" }), /fork/);
  assert.throws(() => createCentral({ configDir: "x", txPermit: {} }), /txPermit/);
});

test("in normal use no request can ever key a radio", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, permission: { control: true, transmit: true } }, async env => {
  const bodies = [
    { cmd: "ptt", value: true, window: WINDOW, press: 1 }, { cmd: "tune" }, { cmd: "cw", text: "CQ" },
    { cmd: "amp", value: "operate" }, { cmd: "func", name: "TUNER", on: true }
  ];
  // Without a claim, as the holder, and from a second client.
  for (const claimed of [false, true]) {
    if (claimed) assert.equal((await env.claim(env.a, "s1r1")).status, 200);
    for (const client of [env.a, env.b]) {
      // The first request of `a` takes the control, so `b` is always refused for it; `a` reaches the closed TX gate.
      const holds = client === env.a;
      for (const body of bodies) {
        const reply = await env.cmd(body, client, { radio: "s1r1" });
        assert.notEqual(reply.status, 200, JSON.stringify(body));
        if (["ptt", "tune", "cw"].includes(body.cmd)) {
          assert.equal(reply.status, holds ? 403 : 409, `${JSON.stringify(body)} ${JSON.stringify(reply.json)}`);
          assert.match(reply.json.error, holds ? /TX no activada/ : /Otro operador tiene el control/);
        }
      }
    }
  }
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.deepEqual(keyingLines(env.radio(id)), []);
}));

// No client sends heartbeats here: the child's own 1 s heartbeat cut-off would release the PTT before the release under test.
test("a release whose RX confirmation fails leaves the radio blocked and key-ups are refused until the administrator unlocks it", LIMIT, withEnv({ ...SHARED_TX, testOptions: { heartbeatTimeoutMs: 60_000 } }, async env => {
  const rig = env.radio("s1r1");
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  rig.stuckPtt = true;
  assert.equal((await env.release(env.a, "s1r1")).status, 503);
  await waitFor(() => env.central.control.isBlocked("s1r1"), 10_000);
  assert.equal(env.central.stateOf("s1r1"), "blocked");
  const keyed = keyingLines(rig).length;
  const keyUp = (client, radio) => env.cmd({ cmd: "ptt", value: true, window: WINDOW, press: 7 }, client, { radio });
  assert.notEqual((await keyUp(env.a, "s1r1")).status, 200);
  assert.notEqual((await keyUp(env.b, "s1r2")).status, 200);
  assert.equal(keyingLines(rig).length, keyed);
  assert.deepEqual(keyingLines(env.radio("s1r2")), []);
  rig.stuckPtt = false;
  rig.ptt = 0;
  assert.equal(await env.central.unlock("s1r1"), true);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  // Under load the first key-up right after the unlock can still be refused; it must succeed within the wait.
  let last = null;
  await waitFor(async () => (last = await env.ptt(env.a, "s1r1")).status === 200, 30_000).catch(() => {});
  assert.equal(last?.status, 200, JSON.stringify(last?.json));
}));

test("while a stop is pending the control is still held and the radio cannot be claimed", LIMIT, withEnv({ ...SHARED_TX, testOptions: { stopHold: true } }, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  env.central.store.revokeClient(env.a.id);
  await waitFor(() => (env.stopsHeld.s1r1 ?? 0) > 0, 30_000);
  assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  assert.ok(env.radio("s1r1").ptt);
  env.releaseStops();
  await waitFor(() => env.central.control.holder("s1r1") === null, 30_000);
  assert.ok(!env.radio("s1r1").ptt);
}));

test("a radio the client cannot listen to is 404 like an unknown one, except stops", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const deaf = env.addClient({ listen: false, control: false });
  assert.equal((await env.get("/api/state?radio=s1r1", deaf)).status, 404);
  assert.equal((await env.get("/api/state?radio=nope", deaf)).status, 404);
  assert.equal((await env.claim(deaf, "s1r1")).status, 404);
  assert.equal((await env.cmd({ cmd: "freq", value: 7_100_000 }, deaf, { radio: "s1r1" })).status, 404);
  assert.equal((await env.cmd({ cmd: "cwstop" }, deaf, { radio: "s1r1" })).status, 200);
  assert.equal((await env.cmd({ cmd: "ptt", value: false }, deaf, { radio: "s1r1" })).status, 200);
}));

test("an external rigctld radio reaches rx without a spawned rigctld and obeys the same gate", LIMIT, withEnv({ ...SHARED_TX, external: ["s1r1"] }, async env => {
  assert.equal(env.central.stateOf("s1r1"), "rx");
  const args = env.forks.find(list => list.includes("s1r1"));
  assert.ok(args.includes("--rigctld-external") && !args.includes("--rigctld-port"));
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(keyingLines(env.radio("s1r1")).length > 0);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
}));

test("an unreachable external rigctld is offline and its group cannot transmit", LIMIT, withEnv({ ...SHARED_TX, deadExternal: ["s1r2"], external: ["s1r2"] }, async env => {
  await waitFor(() => env.central.stateOf("s1r2") === "offline", 15_000);
  const reply = await env.ptt(env.a, "s1r1");
  assert.equal(reply.status, 403);
  assert.equal(reply.json.error, "Recurso del grupo no disponible para transmitir.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
}));

test("control is kept while the client listens and withdrawn without a connection", LIMIT, withEnv({ ...THREE_RADIOS_TWO_STATIONS, controlIdleMs: 600 }, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const events = await env.openEvents(env.a, "s1r1");
  assert.equal(events.status, 200);
  await sleep(1500);
  assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id);
  events.request.destroy();
  await events.closed;
  await waitFor(() => env.central.control.holder("s1r1") === null, 10_000);
  assert.equal((await env.claim(env.b, "s1r1")).status, 200);
}));

test("revoking a client releases the PTT before the control is dropped", LIMIT, withEnv(SHARED_TX, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(keyingLines(env.radio("s1r1")).length > 0);
  env.central.store.revokeClient(env.a.id);
  await waitFor(() => env.central.control.holder("s1r1") === null, 10_000);
  assert.ok(!env.radio("s1r1").ptt);
}));

test("a blocked radio is unlocked only by the administrator after RX is confirmed", LIMIT, withEnv(SHARED_TX, async env => {
  const rig = env.radio("s1r1");
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  rig.stuckPtt = true;
  const release = await env.release(env.a, "s1r1");
  assert.equal(release.status, 503);
  await waitFor(() => env.central.control.isBlocked("s1r1"), 10_000);
  // Nobody can claim it, not even the previous holder, and the group stays closed to TX.
  assert.equal((await env.claim(env.a, "s1r1")).status, 409);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  const blockedKey = await env.ptt(env.b, "s1r2");
  assert.equal(blockedKey.status, 409);
  assert.match(blockedKey.json.error, /bloqueado/);
  // The administrator cannot unlock while reception cannot be confirmed.
  assert.equal(await env.central.unlock("s1r1"), false);
  assert.equal(env.central.control.isBlocked("s1r1"), true);
  // Only after the radio really receives does the unlock work.
  rig.stuckPtt = false;
  rig.ptt = 0;
  assert.equal(await env.central.unlock("s1r1"), true);
  assert.equal(env.central.control.isBlocked("s1r1"), false);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 10_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
}));

test("killing the central releases every PTT within 2 s and the radios restart unknown", LIMIT, withEnv({ ...SHARED_TX, supervisor: { backoffMinMs: 60_000 } }, async env => {
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  assert.ok(env.radio("s1r1").ptt);
  const started = Date.now();
  // The children see the loss of the IPC channel and nothing else.
  for (const child of env.children) child.disconnect();
  await waitFor(() => !env.radio("s1r1").ptt, 2000);
  assert.ok(Date.now() - started < 2000);
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.ok(!env.radio(id).ptt, id);
  await Promise.all([...env.children].map(child => (child.exitCode !== null || child.signalCode !== null ? null : new Promise(resolve => child.once("exit", resolve)))));
  await env.central.close();
  await env.restart();
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.equal(env.central.stateOf(id), "unknown", id);
  env.a.token = env.login(env.a);
  assert.equal((await env.claim(env.a, "s1r1")).status, 409);
  await waitFor(() => env.central.stateOf("s1r1") === "rx", 15_000);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
}));

test("route tables: the central adds claim, rotor status and receive decoding routes", () => {
  assert.deepEqual(Object.keys(CENTRAL_ROUTES).filter(route => !(route in V2_ROUTES)), ["GET /api/rotor", "POST /api/v2/control/claim", "GET /api/spectrum", "GET /api/ftx", "POST /api/ftx", "POST /api/ftx/tx", "GET /api/qso", "POST /api/qso", "POST /api/qso/import", "GET /api/qso.adif", "GET /api/dxcluster", "GET /api/cw/memories", "POST /api/cw/memories", "GET /api/foxsdr/status", "GET /api/qmx", "GET /api/settings", "GET /api/settings/value", "POST /api/settings", "GET /api/v2/turns", "POST /api/v2/turns"]);
});

test("POST /api/ftx needs the control of the radio, not only the permission", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  const refused = await env.call("POST", "/api/ftx?radio=s1r1", { token: env.b.token, body: { enabled: true } });
  assert.equal(refused.status, 409, refused.text);
  assert.equal(refused.json.error, "Otro operador tiene el control.");
  const none = await env.call("POST", "/api/ftx?radio=s1r2", { token: env.b.token, body: { enabled: true } });
  assert.equal(none.status, 409, "nobody holds s1r2 either");
  assert.equal(none.json.error, "Toma antes el control del equipo.");
  const second = await env.cmd({ cmd: "freq", value: 7100000 }, env.a, { radio: "s2r1" });
  assert.equal(second.status, 409, second.text);
  assert.equal(second.json.error, "Ya controlas otro equipo.");
  assert.notEqual((await env.call("POST", "/api/ftx?radio=s1r1", { token: env.a.token, body: { enabled: true } })).status, 409);
  const state = await env.get("/api/ftx?radio=s1r2", env.b);
  assert.equal(state.json.enabled, false);
}));

test("only one ADIF import per operator runs at a time", LIMIT, withEnv(THREE_RADIOS_TWO_STATIONS, async env => {
  const adif = "<CALL:6>EA1ABC<QSO_DATE:8>20261209<TIME_ON:6>120000<FREQ:6>7.0475<MODE:4>MFSK<SUBMODE:3>FT4<RST_SENT:3>-10<RST_RCVD:3>-12<EOR>";
  const text = JSON.stringify({ adif });
  const slow = await env.request("POST", "/api/qso/import?radio=s1r1", { token: env.a.token, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) } });
  const slowReply = new Promise((resolve, reject) => { slow.on("response", response => { response.resume(); response.on("end", () => resolve(response.statusCode)); }); slow.on("error", reject); });
  slow.write(text.slice(0, 10));
  await sleep(300);
  const concurrent = await env.call("POST", "/api/qso/import?radio=s1r1", { token: env.a.token, body: { adif } });
  assert.equal(concurrent.status, 429, concurrent.text);
  assert.equal(typeof concurrent.json.error, "string");
  slow.end(text.slice(10));
  assert.equal(await slowReply, 200);
  assert.equal((await env.call("POST", "/api/qso/import?radio=s1r1", { token: env.a.token, body: { adif } })).status, 200);
}));

test("FoxSDR and SDRangel are never enabled together, and only for a radio of this station", LIMIT, async t => {
  const fs = require("node:fs");
  const helpers = require("./helpers/remote-v2.cjs");
  const dir = helpers.tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(require("node:path").join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: helpers.LAN_NAME }));
  require("../remote-tls.cjs").ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  require("../remote-access.cjs").initAccessStore({ dir, agentName: "Test agent", station: { name: "s1", timeZone: "Europe/Madrid", radioId: "r1" } });
  const build = () => createCentral({ configDir: dir, port: 0, interfaces: () => helpers.loopback(), radios: [{ id: "r1", external: "127.0.0.1:1" }],
    supervisor: { backoffMinMs: 60_000, backoffMaxMs: 60_000, releasePtt: async () => true } });
  const file = name => require("node:path").join(dir, name);
  fs.writeFileSync(file("foxsdr-service.json"), JSON.stringify({ executable: process.execPath, port: 18080, radio: "r1" }));
  let central = build();
  assert.throws(() => central.admin.sdrangel.enable("other", true), { code: "SDRANGEL_RADIO" });
  assert.throws(() => central.admin.sdrangel.enable("r1", true), { code: "SDRANGEL_FOXSDR" });
  await central.close();
  fs.rmSync(file("foxsdr-service.json"));
  const executable = require("node:path").join(dir, "sdrangel.exe");
  fs.writeFileSync(file("sdrangel-service.json"), JSON.stringify({ executable, port: 18091, spectrumPort: 18092, radio: "r1", follow: true }));
  central = build();
  assert.throws(() => central.admin.foxsdr.enable("r1"), { code: "FOXSDR_SDRANGEL" });
  await central.close();
});

test("foxsdrHosted never starts FoxSDR even with a service file", LIMIT, async t => {
  const fs = require("node:fs");
  const dir = require("./helpers/remote-v2.cjs").tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const executable = process.execPath;
  fs.writeFileSync(require("node:path").join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: require("./helpers/remote-v2.cjs").LAN_NAME }));
  require("../remote-tls.cjs").ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  require("../remote-access.cjs").initAccessStore({ dir, agentName: "Test agent", station: { name: "s1", timeZone: "Europe/Madrid", radioId: "r1" } });
  fs.writeFileSync(require("node:path").join(dir, "foxsdr-service.json"), JSON.stringify({ executable, port: 18080, radio: "r1" }));
  for (const [hosted, expected] of [[true, 0], [false, 1]]) {
    let starts = 0;
    const central = createCentral({ configDir: dir, port: 0, interfaces: () => require("./helpers/remote-v2.cjs").loopback(), foxsdrHosted: hosted,
      foxsdrStart: () => { starts += 1; return { close: async () => {} }; }, radios: [{ id: "r1", external: "127.0.0.1:1" }],
      supervisor: { backoffMinMs: 60_000, backoffMaxMs: 60_000, releasePtt: async () => true } });
    try { await central.start(); assert.equal(starts, expected, `hosted=${hosted}`); } finally { await central.close(); }
  }
});
