"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { confirmRx } = require("../remote-rxconfirm.cjs");
const { createRemoteAgent } = require("../remote-agent.cjs");
const { RigctldClient } = require("../rigctld-client.cjs");
const { startV2, fakeRigctld, sleep, waitFor } = require("./helpers/remote-v2.cjs");

// Legacy (non-v2) agent: its PTT reads take the non-access path.
async function startLegacy(rig, extra = {}) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-rxconfirm-"));
  const agent = createRemoteAgent({ configDir, port: 0, rigctldPort: rig.port, reconnectMs: 50, pollMs: 40, txEnabled: true, ...extra });
  const address = await agent.start();
  const call = (method, url, body) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const request = http.request({
      host: "127.0.0.1", port: address.port, method, path: url,
      headers: { Authorization: `Bearer ${agent.token}`, "X-Client-Id": "tester", ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}) }
    }, response => {
      let text = "";
      response.on("data", chunk => { text += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, json: JSON.parse(text) }));
    });
    request.on("error", reject);
    request.end(payload);
  });
  await waitFor(async () => (await call("GET", "/api/state")).json.freq === rig.freq);
  const beat = setInterval(() => { call("POST", "/api/heartbeat", {}).catch(() => {}); }, 250);
  return {
    call, state: async () => (await call("GET", "/api/state")).json,
    cleanup: async () => { clearInterval(beat); await agent.close(); fs.rmSync(configDir, { recursive: true, force: true }); }
  };
}

const reads = values => { const queue = [...values]; return async () => (queue.length ? queue.shift() : null); };
const slowReads = steps => {
  const queue = [...steps];
  return async () => {
    if (!queue.length) return null;
    const [value, ms] = queue.shift();
    if (ms) await sleep(ms);
    return value;
  };
};
async function setup(t, o) { const env = await startV2(o); t.after(() => env.cleanup()); return env; }
const release = env => env.call("POST", "/api/v2/control/release", { token: env.a.token });

test("two fresh RX reads in time confirm", async () => {
  assert.deepEqual(await confirmRx(reads([true, true])), { ok: true });
});

test("one read is not enough and a TX read restarts the count", async () => {
  assert.deepEqual(await confirmRx(reads([true, false, true, true])), { ok: true });
  assert.equal((await confirmRx(reads([true]), { windowMs: 50 })).ok, false);
});

test("an unreadable read restarts the count", async () => {
  assert.deepEqual(await confirmRx(reads([true, null, true, true])), { ok: true });
});

test("a read slower than 1 s does not count", async () => {
  const r = await confirmRx(slowReads([[true, 0], [true, 1200]]), { windowMs: 1500 });
  assert.equal(r.ok, false);
});

test("both reads must land within 5 s", async () => {
  assert.equal((await confirmRx(slowReads(Array(12).fill([null, 400])))).reason, "window");
});

test("configuration can never loosen the 1 s read limit or the 5 s window", async () => {
  let t = 0;
  const now = () => t;
  const slowTrue = async () => { t += 1500; return true; };
  const slow = await confirmRx(slowTrue, { now, readTimeoutMs: 60_000, windowMs: 60_000, pauseMs: 0 });
  assert.equal(slow.ok, false);
  t = 0;
  const lateRx = async () => { t += 1000; return t > 7000 ? true : null; };
  const late = await confirmRx(lateRx, { now, readTimeoutMs: 1000, windowMs: 60_000, pauseMs: 0 });
  assert.equal(late.ok, false);
  assert.equal(late.reason, "window");
  assert.ok(t <= 6000, `stopped at ${t} ms`);
});

test("a late reply of an earlier fresh read is never accepted by a later fresh read", async t => {
  const rig = await fakeRigctld();
  const client = new RigctldClient({ port: rig.port, reconnectMs: 50, rawAllow: ["TX"] });
  t.after(async () => { client.stop?.(); await rig.close(); });
  client.start();
  await waitFor(() => client.connected);
  rig.raw.TX = "TX1;";
  rig.delays.TX = 700;
  await assert.rejects(client.sendRaw("TX", { read: true, timeoutMs: 150, abandon: true, fresh: true }), error => error.code === "timeout");
  rig.raw.TX = "TX0;";
  rig.delays.TX = 0;
  await waitFor(() => client.connected);
  assert.equal(await client.sendRaw("TX", { read: true, timeoutMs: 500, abandon: true, fresh: true }), "TX0;");
  await sleep(900);
  assert.equal(await client.sendRaw("TX", { read: true, timeoutMs: 500, abandon: true, fresh: true }), "TX0;");
});

test("a final read truncated by the window keeps the earlier 'unreadable' reason", async () => {
  let t = 0;
  let calls = 0;
  const readOnce = () => {
    calls += 1;
    if (calls <= 5) { t += 900; return null; }
    t += 300;
    return new Promise(() => {});
  };
  const r = await confirmRx(readOnce, { now: () => t, readTimeoutMs: 1000, windowMs: 5000, pauseMs: 0 });
  assert.deepEqual(r, { ok: false, reason: "window", last: "unreadable" });
});

test("a read slower than readTimeoutMs still reports last 'slow'", async () => {
  let t = 0;
  const readOnce = async () => { t += 1500; return null; };
  const r = await confirmRx(readOnce, { now: () => t, readTimeoutMs: 1000, windowMs: 5000, pauseMs: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.last, "slow");
});

test("a throwing read counts as unreadable", async () => {
  const r = await confirmRx(async () => { throw new Error("boom"); }, { windowMs: 100 });
  assert.equal(r.ok, false);
});

test("release confirms RX with two fresh Hamlib reads", async t => {
  const env = await setup(t, {});
  assert.equal((await env.freq(env.a)).status, 200);
  env.rig.log.length = 0;
  assert.equal((await release(env)).status, 200);
  assert.ok(env.rig.log.filter(line => line === "t").length >= 2, "two reads of the real state");
});

test("Hamlib strict read: late 't' replies keep control", async t => {
  const env = await setup(t, {});
  assert.equal((await env.freq(env.a)).status, 200);
  for (let n = 2; n <= 8; n += 1) env.rig.holdNth(/^t$/, n, 1200);
  const res = await release(env);
  assert.equal(res.status, 503);
  assert.match(res.json.error, /No se ha confirmado la recepción/);
});

test("a Hamlib error on 't' never confirms RX", async t => {
  const env = await setup(t, {});
  assert.equal((await env.freq(env.a)).status, 200);
  env.rig.errors.t = -11;
  assert.equal((await release(env)).status, 503);
});

test("the cached PTT and a garbage 't' reply never confirm RX", async t => {
  const env = await setup(t, {});
  assert.equal((await env.freq(env.a)).status, 200);
  env.rig.pttReply = "garbage";
  assert.equal((await release(env)).status, 503);
});

test("CAT read: a late second TX; reply keeps control and its stale reply is never counted", async t => {
  const { findRadio } = require("../remote-catalog.cjs");
  const ftx = findRadio("yaesu-ftx-1");
  const env = await setup(t, { radioId: ftx.id, radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  env.rig.delays.TX = 0;
  assert.equal((await env.freq(env.a)).status, 200);
  for (let n = 2; n <= 8; n += 1) env.rig.holdNth(/^W TX; ;$/, n, 1200);
  const res = await release(env);
  assert.equal(res.status, 503);
  assert.match(res.json.error, /No se ha confirmado la recepción/);
  env.rig.nth.length = 0;
  await waitFor(async () => (await release(env)).status === 200, 20000);
});

test("CAT read recovers after a lost late reply (ghost overflow resyncs)", async t => {
  const { findRadio } = require("../remote-catalog.cjs");
  const ftx = findRadio("yaesu-ftx-1");
  const env = await setup(t, { radioId: ftx.id, radio: ftx, radioCat: ftx.cat, radioScope: ftx.scope });
  env.rig.delays.TX = 0;
  assert.equal((await env.freq(env.a)).status, 200);
  env.rig.delays.TX = 1500;
  assert.equal((await release(env)).status, 503);
  assert.equal((await release(env)).status, 503);
  env.rig.delays.TX = 0;
  await waitFor(async () => (await release(env)).status === 200, 20000);
});

async function tuneRun(extra, setup) {
  const rig = await fakeRigctld();
  const agent = await startLegacy(rig, { tuneWatchMs: 5000, tuneStatusMs: 50, tuneMaxSeconds: 1, ...extra });
  setup?.(rig);
  return { rig, ...agent, cleanup: async () => { await agent.cleanup(); await rig.close(); } };
}

test("a tune whose radio stays keyed reports txOff false and never succeeds", async t => {
  const env = await tuneRun({}, rig => { rig.pttReply = "1"; });
  t.after(() => env.cleanup());
  assert.equal((await env.call("POST", "/api/cmd", { cmd: "tune" })).status, 200);
  await waitFor(async () => (await env.state()).tuneResult, 20000);
  const { tuneResult } = await env.state();
  assert.equal(tuneResult.txOff, false);
  assert.notEqual(tuneResult.outcome, "success");
});

test("a garbage 't' reply never confirms the end of a Hamlib tune", async t => {
  const env = await tuneRun({}, rig => { rig.pttReply = "1"; });
  t.after(() => env.cleanup());
  assert.equal((await env.call("POST", "/api/cmd", { cmd: "tune" })).status, 200);
  await waitFor(async () => (await env.state()).tune);
  await sleep(300);
  env.rig.pttReply = "garbage";
  await waitFor(async () => (await env.state()).tuneResult, 20000);
  const { tuneResult } = await env.state();
  assert.equal(tuneResult.txOff, false);
  assert.notEqual(tuneResult.outcome, "success");
});

test("one RX read is not enough to end a Hamlib tune as success", async t => {
  const env = await tuneRun({ tuneMaxSeconds: 30 }, rig => {
    let singleRx = false;
    let served = false;
    rig.armSingleRx = () => { singleRx = true; };
    Object.defineProperty(rig, "pttReply", {
      get() {
        if (singleRx && !served) { served = true; return "0"; }
        return "1";
      }
    });
  });
  t.after(() => env.cleanup());
  assert.equal((await env.call("POST", "/api/cmd", { cmd: "tune" })).status, 200);
  await waitFor(async () => (await env.state()).tune);
  await sleep(300);
  env.rig.armSingleRx();
  await sleep(1000);
  const state = await env.state();
  assert.equal(state.tuneResult, null);
  assert.ok(state.tune, "the tune is still running");
});