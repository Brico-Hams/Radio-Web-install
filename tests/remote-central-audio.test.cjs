"use strict";
// Phase 2a task 8: audio and events of the central process (design 5.5): one audio stream per client on each of two
// radios at most, frames of each radio relayed from its child over IPC, and every radio filtered by permission.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor, sleep } = require("./helpers/remote-2a.cjs");

const LIMIT = { timeout: 90_000 };
const AUDIO = { ...THREE_RADIOS_TWO_STATIONS, testOptions: { fakeAudio: true } };
const withEnv = (options, body) => async () => {
  const env = await startCentral(options);
  try { await body(env); } finally { await env.cleanup(); }
};
const frameText = message => message.binary.subarray(5).toString();
// Waits for an event to happen (a frame, a close); a loaded machine only makes it later, so the limit is generous.
const EVENT_WAIT_MS = 30_000;
const nextFrame = ws => ws.next(message => message.binary !== undefined, EVENT_WAIT_MS);
// A client that may listen to one radio of the first station only.
const limitedClient = env => {
  const client = env.addClient(null);
  env.central.store.setPermission(client.operatorId, env.stationIds.s1, { radios: ["s1r1"], listen: true, control: false });
  return client;
};

test("each radio's audio reaches the listeners of that radio, with the frame header of v2", LIMIT, withEnv(AUDIO, async env => {
  const first = await env.openAudio(env.a, "s1r1");
  const second = await env.openAudio(env.b, "s2r1");
  assert.equal(first.status, 101);
  assert.equal(first.hello.rx.codec, "opus");
  assert.equal(first.hello.tx.allowed, false);
  const one = await nextFrame(first);
  const two = await nextFrame(second);
  assert.equal(one.binary[0], 1);
  assert.match(frameText(one), /^s1r1:\d+$/);
  assert.match(frameText(two), /^s2r1:\d+$/);
  for (let index = 0; index < 5; index += 1) {
    assert.match(frameText(await nextFrame(first)), /^s1r1:/);
    assert.match(frameText(await nextFrame(second)), /^s2r1:/);
  }
}));

test("a client listens to two radios at most, once each: a new stream replaces the older of its radio", LIMIT, withEnv(AUDIO, async env => {
  const first = await env.openAudio(env.a, "s1r1");
  await nextFrame(first);
  const second = await env.openAudio(env.a, "s2r1");
  assert.match(frameText(await nextFrame(second)), /^s2r1:/);
  assert.match(frameText(await nextFrame(first)), /^s1r1:/, "the first radio is still heard");
  const again = await env.openAudio(env.a, "s2r1");
  assert.equal(await second.waitClose(EVENT_WAIT_MS), 4408);
  assert.equal(again.status, 101);
  assert.equal(first.closed, false);
  const third = await env.openAudio(env.a, "s1r2");
  assert.equal(await first.waitClose(EVENT_WAIT_MS), 4408, "a third radio replaces the oldest");
  assert.equal(third.status, 101);
  // Another client is not affected.
  const other = await env.openAudio(env.b, "s1r1");
  assert.match(frameText(await nextFrame(other)), /^s1r1:/);
  assert.equal(again.closed, false);
}));

test("audio and events of a radio need listen permission on that radio", LIMIT, withEnv(AUDIO, async env => {
  const limited = limitedClient(env);
  assert.equal((await env.openAudio(limited, "s1r2")).status, 404);
  assert.equal((await env.openAudio(limited, "s2r1")).status, 404);
  assert.equal((await env.openAudio(limited, "nope")).status, 404);
  assert.equal((await env.openAudio({ token: "x".repeat(40) }, "s1r1")).status, 401);
  assert.equal((await env.openEvents(limited, "s1r2")).status, 404);
  assert.equal((await env.openEvents(limited, "s2r1")).status, 404);
  const events = await env.openEvents(limited, "s1r1");
  assert.equal(events.status, 200);
  await waitFor(() => events.text.includes("data:"), 5000);
  const audio = await env.openAudio(limited, "s1r1");
  assert.equal(audio.status, 101);
  assert.match(frameText(await nextFrame(audio)), /^s1r1:/);
  const stations = await env.stations(limited);
  assert.deepEqual(stations.json.stations.flatMap(station => station.radios), ["s1r1"]);
}));

test("removing the listen permission or revoking the client closes its audio and events", LIMIT, withEnv(AUDIO, async env => {
  const limited = limitedClient(env);
  const events = await env.openEvents(limited, "s1r1");
  const audio = await env.openAudio(limited, "s1r1");
  await nextFrame(audio);
  env.central.store.setPermission(limited.operatorId, env.stationIds.s1, { radios: ["s1r1"], listen: false, control: false });
  await Promise.all([events.closed, audio.waitClose(5000)]);

  const revoked = env.addClient();
  const revokedAudio = await env.openAudio(revoked, "s1r1");
  const revokedEvents = await env.openEvents(revoked, "s1r1");
  await nextFrame(revokedAudio);
  env.central.store.revokeClient(revoked.id);
  await Promise.all([revokedEvents.closed, revokedAudio.waitClose(5000)]);
  assert.equal((await env.openAudio(revoked, "s1r1")).status, 401);
}));

test("audio only goes out: frames sent by a client are refused and never reach a radio", LIMIT, withEnv({ ...AUDIO, testTxPermit: true }, async env => {
  const ws = await env.openAudio(env.a, "s1r1");
  await nextFrame(ws);
  ws.send(Buffer.concat([Buffer.from([2, 0, 0, 0, 0]), Buffer.from("tx audio")]));
  const refused = JSON.parse((await ws.next(message => message.text?.includes("tx_refused"), 4000)).text);
  assert.equal(refused.type, "tx_refused");
  for (const id of ["s1r1", "s1r2", "s2r1"]) assert.deepEqual(keyingLines(env.radio(id)), []);
}));

test("audio needs the first message to be auth with a window, and a bad one closes the socket", LIMIT, withEnv(AUDIO, async env => {
  const { connectWs } = require("./ws-client.cjs");
  const socket = await env.connect();
  const ws = await connectWs(env.port, "/api/audio?radio=s1r1", { headers: { "Sec-WebSocket-Protocol": `radicodex-v2, auth.${env.a.token}` }, socket });
  assert.equal(ws.status, 101);
  ws.sendJson({ type: "auth", window: "short" });
  assert.equal(await ws.waitClose(4000), 4401);
}));

// ---- voice uplink: simulated radios and fake playback sinks only ----
const ONE_RADIO = { stations: [{ id: "s1", radios: ["s1r1"] }] };
const CAN_TX = { transmit: true, bands: [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }], maxPowerW: 100 };
const VOICE_ENV = { ...ONE_RADIO, permission: CAN_TX, audioOutputs: { s1r1: "Fake out" }, testOptions: { fakeTxSink: true } };
const enableTx = env => {
  const stamp = new Date().toISOString();
  env.central.store.setRadioTx(env.stationIds.s1, "s1r1", { enabled: true, ratedPowerW: 100, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
};
const uplink = (seq, text) => Buffer.concat([Buffer.from([1, 0, 0, 0, seq]), Buffer.from(text)]);
const refused = ws => ws.next(message => message.text?.includes("tx_refused"), 4000);

test("audio from a non-holder is dropped", LIMIT, withEnv(VOICE_ENV, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1", true, { voice: true })).status, 200);
  await waitFor(() => env.radio("s1r1").ptt === 1);
  const other = await env.openAudio(env.b, "s1r1");
  other.send(uplink(1, "intruder"));
  assert.equal(JSON.parse((await refused(other)).text).type, "tx_refused");
  const holder = await env.openAudio(env.a, "s1r1");
  holder.send(uplink(1, "mine"));
  await waitFor(() => env.sinkWrites.s1r1?.includes("mine"), EVENT_WAIT_MS);
  await sleep(300);
  assert.deepEqual(env.sinkWrites.s1r1, ["mine"]);
}));

test("audio after release is dropped", LIMIT, withEnv(VOICE_ENV, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1", true, { voice: true })).status, 200);
  const holder = await env.openAudio(env.a, "s1r1");
  holder.send(uplink(1, "before"));
  await waitFor(() => env.sinkWrites.s1r1?.includes("before"), EVENT_WAIT_MS);
  assert.equal((await env.ptt(env.a, "s1r1", false)).status, 200);
  holder.send(uplink(2, "after"));
  assert.equal(JSON.parse((await refused(holder)).text).type, "tx_refused");
  await sleep(300);
  assert.deepEqual(env.sinkWrites.s1r1, ["before"]);
}));

test("holder's frames reach the playback sink in order", LIMIT, withEnv(VOICE_ENV, async env => {
  enableTx(env);
  assert.equal((await env.ptt(env.a, "s1r1", true, { voice: true })).status, 200);
  const holder = await env.openAudio(env.a, "s1r1");
  assert.equal(holder.hello.tx.allowed, true);
  assert.equal(holder.hello.tx.codec, "opus");
  assert.equal(holder.hello.tx.voice, true);
  const expected = Array.from({ length: 12 }, (_, index) => `v${index}`);
  expected.forEach((text, index) => holder.send(uplink(index, text)));
  await waitFor(() => env.sinkWrites.s1r1?.length === expected.length, EVENT_WAIT_MS);
  assert.deepEqual(env.sinkWrites.s1r1, expected);
}));

test("radio without audioOutput refuses voice keying with a clear reason", LIMIT, withEnv({ ...VOICE_ENV, audioOutputs: {} }, async env => {
  enableTx(env);
  const reply = await env.ptt(env.a, "s1r1", true, { voice: true });
  assert.equal(reply.status, 403, JSON.stringify(reply.json));
  assert.equal(reply.json.error, "Esta radio no tiene salida de audio configurada para TX.");
  assert.deepEqual(keyingLines(env.radio("s1r1")), []);
  const ws = await env.openAudio(env.a, "s1r1");
  assert.equal(ws.hello.tx.allowed, true);
  assert.equal(ws.hello.tx.voice, false);
  assert.equal(ws.hello.tx.voiceReason, "Esta radio no tiene salida de audio configurada para TX.");
  // A plain PTT still keys, but its audio is never forwarded.
  assert.equal((await env.ptt(env.a, "s1r1")).status, 200);
  ws.send(uplink(1, "nope"));
  assert.equal(JSON.parse((await refused(ws)).text).type, "tx_refused");
  assert.equal(env.sinkWrites.s1r1, undefined);
}));
