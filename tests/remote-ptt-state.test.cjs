"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const central = require("../remote-central.cjs");
const { releasePttDirect } = require("../remote-ptt-release.cjs");
const { startCentral, waitFor, sleep } = require("./helpers/remote-2a.cjs");

const LIMIT = { timeout: 90_000 };

// A fake rigctld: records every received line in `events` and answers with `reply` (null = stays silent).
async function fakeRig({ reply = "RPRT 0\n", events = [] } = {}) {
  const rig = { reply, events, sockets: new Set() };
  rig.server = net.createServer(socket => {
    rig.sockets.add(socket);
    socket.on("error", () => {});
    socket.on("data", chunk => {
      for (const line of String(chunk).split("\n").filter(Boolean)) {
        events.push(line);
        if (rig.reply !== null) socket.write(rig.reply);
      }
    });
  });
  await new Promise(resolve => rig.server.listen(0, "127.0.0.1", resolve));
  rig.port = rig.server.address().port;
  rig.close = async () => { for (const socket of rig.sockets) socket.destroy(); await new Promise(resolve => rig.server.close(resolve)); };
  return rig;
}

test("releasePttDirect confirms only on RPRT 0", async () => {
  const ok = await fakeRig();
  assert.equal(await releasePttDirect({ port: ok.port }), true);
  assert.deepEqual(ok.events, ["T 0"]);
  await ok.close();
  const refused = await fakeRig({ reply: "RPRT -1\n" });
  assert.equal(await releasePttDirect({ port: refused.port }), false);
  await refused.close();
});

test("releasePttDirect is false with no listener and within the timeout for a silent server", async () => {
  const closed = await fakeRig();
  const { port } = closed;
  await closed.close();
  assert.equal(await releasePttDirect({ port }), false);
  const silent = await fakeRig({ reply: null });
  const started = Date.now();
  assert.equal(await releasePttDirect({ port: silent.port, timeoutMs: 150 }), false);
  assert.ok(Date.now() - started < 1000);
  await silent.close();
});

// Simulated children: nothing here forks a process; the rigctld is a local fake and it shares its event log with kill().
async function supervisorHarness({ reply = "RPRT 0\n", extra = {}, silentStop = false } = {}) {
  const events = [];
  const rig = await fakeRig({ reply, events });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "central-ptt-"));
  const forks = [];
  const unconfirmed = [];
  const fork = () => {
    const child = Object.assign(new EventEmitter(), { pid: 7000 + forks.length, connected: true });
    child.send = message => {
      if (message?.type === "stop" && !silentStop) setTimeout(() => child.emit("message", { type: "reply", id: message.id, status: 200, body: {} }), 0);
      return true;
    };
    child.disconnect = () => setImmediate(() => child.emit("exit", 0, null));
    child.kill = signal => { events.push(`kill ${signal}`); setImmediate(() => child.emit("exit", null, signal)); return true; };
    forks.push(child);
    return child;
  };
  const sup = central.createSupervisor({
    radios: [{ id: "r1", model: 1051, path: "COM7", baud: 38400 }], configDir: dir, fork, log: () => {}, pickFreePort: async () => rig.port,
    onPttUnconfirmed: radioId => unconfirmed.push(radioId), backoffMinMs: 60_000, backoffMaxMs: 60_000, stopGraceMs: 60, stopExitMs: 60,
    ...extra
  });
  const cleanup = async () => { await sup.stop(); await rig.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return { sup, rig, events, forks, unconfirmed, cleanup };
}

test("watchdog sends T 0 to the rigctld before SIGKILL of a hung agent, once", async () => {
  const h = await supervisorHarness({ extra: { hungMs: 80, startupMs: 80 } });
  try {
    await h.sup.start();
    await waitFor(() => h.events.includes("kill SIGKILL"), 5000);
    await sleep(150);
    assert.deepEqual(h.events, ["T 0", "kill SIGKILL"]);
    assert.deepEqual(h.unconfirmed, []);
  } finally { await h.cleanup(); }
});

test("an unconfirmed release before the watchdog kill reports the radio for blocking", async () => {
  const h = await supervisorHarness({ reply: "RPRT -1\n", extra: { hungMs: 80, startupMs: 80 } });
  try {
    await h.sup.start();
    await waitFor(() => h.events.includes("kill SIGKILL"), 5000);
    assert.deepEqual(h.events, ["T 0", "kill SIGKILL"]);
    assert.deepEqual(h.unconfirmed, ["r1"]);
  } finally { await h.cleanup(); }
});

test("stopRecord sends T 0 before SIGKILL when the stop goes unanswered", async () => {
  const h = await supervisorHarness({ silentStop: true });
  try {
    await h.sup.start();
    await h.sup.stop();
    assert.deepEqual(h.events, ["T 0", "kill SIGKILL"]);
  } finally { await h.cleanup(); }
});

const ONE_STATION = [{ id: "s1", radios: ["s1r1", "s1r2"] }];
const withState = body => async () => {
  const env = await startCentral({ stations: ONE_STATION });
  try { await body(env, path.join(env.dir, "remote-central-state.json")); } finally { await env.cleanup(); }
};
const readState = file => JSON.parse(fs.readFileSync(file, "utf8"));
const unlockWhenReady = async (env, id) => { await waitFor(async () => env.central.unlock(id), 15_000); };

test("blocked radios and remote activity survive a central restart; unknown ids are dropped", LIMIT, withState(async (env, file) => {
  env.central.control.restoreBlocked("s1r1");
  assert.deepEqual(readState(file), { version: 1, remoteActivity: [], blocked: ["s1r1"] });
  await env.central.close();
  fs.writeFileSync(file, JSON.stringify({ version: 1, remoteActivity: ["s1r2", "ghost"], blocked: ["s1r1", "ghost"] }));
  env.forks.length = 0;
  await env.restart();
  assert.equal(env.central.control.isBlocked("s1r1"), true);
  assert.equal(env.central.stateOf("s1r1"), "blocked");
  assert.equal(env.central.control.isBlocked("ghost"), false);
  const second = env.forks.find(args => args[args.indexOf("--radio-id") + 1] === "s1r2");
  assert.ok(second.includes("--remote-activity"));
  env.central.control.restoreBlocked("s1r2");
  const saved = readState(file);
  assert.deepEqual(saved.blocked.sort(), ["s1r1", "s1r2"]);
  assert.ok(!saved.remoteActivity.includes("ghost"));
}));

test("the administrator's unlock persists the removal", LIMIT, withState(async (env, file) => {
  env.central.control.restoreBlocked("s1r1");
  assert.deepEqual(readState(file).blocked, ["s1r1"]);
  await unlockWhenReady(env, "s1r1");
  assert.deepEqual(readState(file).blocked, []);
}));

test("a corrupt state file blocks every configured radio and is not overwritten until an unlock", LIMIT, withState(async (env, file) => {
  await env.central.close();
  fs.writeFileSync(file, "{ not json");
  await env.restart();
  for (const id of ["s1r1", "s1r2"]) assert.equal(env.central.control.isBlocked(id), true, id);
  assert.equal(fs.readFileSync(file, "utf8"), "{ not json");
  await unlockWhenReady(env, "s1r1");
  assert.deepEqual(readState(file), { version: 1, remoteActivity: [], blocked: ["s1r2"] });
  await env.central.close();
  fs.writeFileSync(file, JSON.stringify({ version: 2, remoteActivity: [], blocked: [] }));
  await env.restart();
  for (const id of ["s1r1", "s1r2"]) assert.equal(env.central.control.isBlocked(id), true, id);
}));
