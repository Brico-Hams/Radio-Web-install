"use strict";
// Phase 2a end to end: a real central, its three radio children, three simulated rigctld and two desktop clients,
// each in its own process, on 127.0.0.1. Radios are simulated: nothing here talks to a real radio, Tor or the Internet.
// The TX gate is opened only inside the test helper process, only for simulated radios.
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const admin = require("../remote-admin.cjs");
const { scanText } = require("../scripts/check-secrets.cjs");
const { tempDir } = require("./helpers/remote-v2.cjs");

const CENTRAL = path.join(__dirname, "helpers", "remote-2a-central-process.cjs");
const RIG = path.join(__dirname, "helpers", "remote-2a-rig-process.cjs");
const CLIENT = path.join(__dirname, "helpers", "remote-v2-client-process.cjs");
const WINDOW = "0123456789abcdef0123456789abcdef";
const RELEASE_LIMIT_MS = 2000;
// The rig process stamps its own clock and the parent stamps the kill: this covers the IPC round trip and the poll.
const CLOCK_SLACK_MS = 400;
const LIMIT = { timeout: 60_000 };
const PIN = "pin-Zq81-xx93-Lm20";
const RADIOS = ["s1r1", "s1r2", "s2r1"];
// Private keys that live by design in a protected file of the agent folder; they never go anywhere else.
const PROTECTED_FILES = new Set(["remote-agent-tls.pem", "remote-agent-identity.pem"]);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, timeout = 8000, what = "condition") {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(15);
  }
}

// A child driven over IPC. Everything it prints is kept to look for secrets afterwards. Each call has its own limit.
function spawn(file, output) {
  const child = childProcess.fork(file, [], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  child.stdout.on("data", chunk => output.push(chunk.toString()));
  child.stderr.on("data", chunk => output.push(chunk.toString()));
  let next = 0;
  const waiting = new Map();
  child.on("message", ({ id, ok, value }) => {
    const entry = waiting.get(id);
    if (!entry) return;
    waiting.delete(id);
    clearTimeout(entry.timer);
    if (ok) entry.resolve(value); else entry.reject(Object.assign(new Error(value.message), { code: value.code }));
  });
  let exited = false;
  child.on("exit", () => {
    exited = true;
    for (const entry of waiting.values()) { clearTimeout(entry.timer); entry.reject(new Error("process exited")); }
    waiting.clear();
  });
  return {
    child,
    get exited() { return exited; },
    call(cmd, args, limit = 15_000) {
      next += 1;
      const id = next;
      return new Promise((resolve, reject) => {
        if (exited) { reject(new Error("process exited")); return; }
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`no reply to ${cmd}`)); }, limit);
        waiting.set(id, { resolve, reject, timer });
        child.send({ id, cmd, args }, error => { if (error) { waiting.delete(id); clearTimeout(timer); reject(error); } });
      });
    },
    // Returns when the kill was ordered.
    kill() {
      const at = Date.now();
      child.kill("SIGKILL");
      return at;
    }
  };
}

// One complete installation: three simulated rigs, a central with three radio children and two enrolled clients.
async function boot(t, { backoffMs = 100 } = {}) {
  const env = { output: [], secrets: [], dirs: [], procs: [], rigs: {}, clients: {}, childPids: new Set() };
  t.after(async () => {
    for (const proc of env.procs) { try { await proc.call("exit", undefined, 3000); } catch { /* gone */ } proc.child.kill("SIGKILL"); }
    for (const pid of env.childPids) { try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ } }
    for (const dir of env.dirs) fs.rmSync(dir, { recursive: true, force: true });
  });
  const track = proc => { env.procs.push(proc); return proc; };

  env.states = () => env.central.call("states");
  env.waitStates = (check, timeout, what) => waitFor(async () => { try { return check(await env.states()); } catch { return false; } }, timeout, what);
  // A radio is ready when it is in rx and the central already has a frequency for it (the band check needs it).
  env.waitReady = timeout => waitFor(async () => {
    try {
      const [states, freqs] = [await env.states(), await env.central.call("freqs")];
      return RADIOS.every(id => states[id] === "rx" && Number.isFinite(freqs[id]));
    } catch { return false; }
  }, timeout, "every radio in rx with a frequency");
  env.post = (client, radio, body) => client.proc.call("radioPost", { agentId: env.info.agentId, route: `/api/cmd?radio=${radio}`, body, port: env.info.port, spki: env.info.spki });
  // What the console does: ask to key, then keep sending the heartbeats of the press.
  env.key = async (client, radio) => {
    client.press += 1;
    const reply = await env.post(client, radio, { cmd: "ptt", value: true, window: WINDOW, press: client.press });
    if (reply.status === 200) {
      await client.proc.call("radioBeat", { agentId: env.info.agentId, route: `/api/heartbeat?radio=${radio}`, body: { window: WINDOW, press: client.press }, port: env.info.port, spki: env.info.spki });
    }
    return reply;
  };
  env.unkey = (client, radio) => env.post(client, radio, { cmd: "ptt", value: false });
  env.ptt = radio => env.rigs[radio].call("ptt");
  env.history = radio => env.rigs[radio].call("history");
  env.keyedOn = radio => waitFor(async () => (await env.ptt(radio)) === 1, 8000, `simulated PTT on ${radio}`);
  // The time a simulated PTT went off after `since`, or null while it is still on.
  env.offAfter = async (radio, since) => (await env.history(radio)).find(entry => entry.value === 0 && entry.at >= since)?.at ?? null;
  env.notKeyed = async radios => { for (const radio of radios) assert.equal((await env.history(radio)).length, 0, `${radio} was never keyed`); };
  // The PTT-off stamp of `radio` after the kill must come within 2 s of it.
  // `from` is the event that starts the 2 s bound; it defaults to the kill itself.
  env.assertReleased = async (radio, killedAt, from = killedAt) => {
    const off = await waitFor(() => env.offAfter(radio, killedAt), RELEASE_LIMIT_MS + 13_000, `PTT off on ${radio}`).catch(async error => {
      throw new Error(`${error.message}; history ${JSON.stringify(await env.history(radio))}; kill ${killedAt}; alive ${[...env.childPids].map(pid => { try { process.kill(pid, 0); return pid; } catch { return 0; } })}`);
    });
    assert.ok(off - from <= RELEASE_LIMIT_MS + CLOCK_SLACK_MS, `PTT stayed on ${off - from} ms after the start of the bound`);
    assert.equal(await env.ptt(radio), 0);
  };
  env.remember = async () => { try { for (const pid of Object.values(await env.central.call("pids", undefined, 2000))) env.childPids.add(pid); } catch { /* central gone */ } };

  env.dir = tempDir();
  env.dirs.push(env.dir);
  await admin.setPin(env.dir, PIN);
  env.secrets.push(PIN);
  env.rigPorts = {};
  for (const id of RADIOS) {
    env.rigs[id] = track(spawn(RIG, env.output));
    ({ port: env.rigPorts[id] } = await env.rigs[id].call("start"));
  }
  env.startCentral = async () => {
    env.central = track(spawn(CENTRAL, env.output));
    env.info = await env.central.call("start", { dir: env.dir, rigPorts: env.rigPorts, backoffMs });
    await env.remember();
    return env.info;
  };
  await env.startCentral();

  const enrol = async (label, callsign) => {
    const operatorId = await env.central.call("operator", { callsign });
    await env.central.call("permit", { operatorId });
    const proc = track(spawn(CLIENT, env.output));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-client-"));
    env.dirs.push(dir);
    await proc.call("start", { dir, label });
    const link = await env.central.call("invite", { operatorId });
    env.secrets.push(/&code=([A-Za-z0-9_-]+)/.exec(link)[1]);
    const { number } = await proc.call("enroll", { link });
    const [pending] = (await env.central.call("pending")).filter(item => item.number === number);
    assert.ok(pending, "the central shows the same number");
    await env.central.call("confirm", { inviteId: pending.inviteId, number });
    assert.deepEqual(await proc.call("enrollState", { agentId: env.info.agentId }), { state: "active" });
    return { proc, dir, label, press: 0 };
  };
  env.clients.a = await enrol("Client A", "EA5AA");
  env.clients.b = await enrol("Client B", "EA5BB");
  await env.waitReady(20_000);
  return env;
}

// Looks for the registered secrets and for the generic secret shapes in everything the processes printed and wrote.
async function findSecrets(env) {
  const secrets = [...env.secrets];
  for (const client of Object.values(env.clients)) {
    if (!client.proc.exited) secrets.push(...await client.proc.call("secrets", undefined, 5000));
    const keysDir = path.join(client.dir, "keys");
    for (const name of fs.existsSync(keysDir) ? fs.readdirSync(keysDir) : []) {
      secrets.push(fs.readFileSync(path.join(keysDir, name), "utf8").replace(/-----[A-Z ]+-----|\s/g, "").slice(0, 64));
    }
  }
  assert.ok(secrets.length >= 6, "there are secrets to look for");
  const findings = [];
  const scan = (name, text) => findings.push(...scanText(text, { name, secrets, allowlist: [] }));
  scan("<process output>", env.output.join(""));
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) { if (name !== "keys") walk(file); continue; }
      if (PROTECTED_FILES.has(name)) continue;
      scan(path.relative(os.tmpdir(), file), fs.readFileSync(file, "latin1"));
    }
  };
  for (const dir of env.dirs) walk(dir);
  return findings.map(({ name, line, kind }) => `${name}:${line}:${kind}`);
}

test("three radios in two stations: one control per radio and client, never two TX in the group", LIMIT, async t => {
  const env = await boot(t);
  const { a, b } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  // The group is shared by default: no other radio can key while s1r1 does, nor can another client control one of them.
  assert.notEqual((await env.key(b, "s2r1")).status, 200);
  assert.notEqual((await env.key(b, "s1r2")).status, 200);
  // A client holds one radio at a time.
  assert.notEqual((await env.key(a, "s1r2")).status, 200);
  await sleep(300);
  assert.equal(await env.ptt("s1r1"), 1, "the first press keeps going");
  await env.notKeyed(["s1r2", "s2r1"]);
  assert.equal((await env.unkey(a, "s1r1")).status, 200);
  await waitFor(async () => (await env.ptt("s1r1")) === 0, 4000, "PTT off");
  assert.deepEqual((await env.history("s1r1")).map(entry => entry.value), [1, 0]);
  // Once it is free (the next state report frees the group), the other client can use another radio of the group.
  await waitFor(async () => (await env.key(b, "s2r1")).status === 200, 5000, "the group is free again");
  await env.keyedOn("s2r1");
  assert.equal(await env.ptt("s1r1"), 0);
  assert.equal((await env.unkey(b, "s2r1")).status, 200);
});

test("a radio that is offline blocks the TX of the whole group", LIMIT, async t => {
  const env = await boot(t, { backoffMs: 60_000 });
  const { a } = env.clients;
  process.kill((await env.central.call("pids")).s2r1, "SIGKILL");
  await env.waitStates(state => state.s2r1 !== "rx", 6000, "s2r1 no longer in rx");
  assert.notEqual((await env.key(a, "s1r1")).status, 200, "a radio of the group is down");
  assert.notEqual((await env.key(a, "s1r2")).status, 200);
  await env.notKeyed(RADIOS);
});

// Every kind of process is killed in turn while a simulated radio is keyed.
test("killing a desktop client with the PTT on: the radio releases within 2 s", LIMIT, async t => {
  const env = await boot(t);
  const { a } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  const killedAt = a.proc.kill();
  await env.assertReleased("s1r1", killedAt);
  await env.waitStates(state => ["rx", "blocked"].includes(state.s1r1), 8000, "rx or blocked");
  await env.notKeyed(["s1r2", "s2r1"]);
});

test("killing the radio's rigctld with the PTT on: the radio is never reported as receiving again", LIMIT, async t => {
  const env = await boot(t);
  const { a, b } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  env.rigs.s1r1.kill();
  // Nothing can read its PTT now: it cannot be shown as a confirmed reception, and the group cannot transmit.
  await env.waitStates(state => state.s1r1 !== "tx" && state.s1r1 !== "rx", 12_000, "s1r1 neither tx nor rx");
  assert.notEqual((await env.key(b, "s2r1")).status, 200);
  await sleep(500);
  assert.notEqual((await env.states()).s1r1, "rx", "a dead rigctld is not a confirmed reception");
  await env.notKeyed(["s1r2", "s2r1"]);
});

test("killing a radio child with the PTT on: it restarts unknown and the PTT is released within 2 s", LIMIT, async t => {
  const env = await boot(t);
  const { a } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  const pid = (await env.central.call("pids")).s1r1;
  const killedAt = Date.now();
  process.kill(pid, "SIGKILL");
  // The 2 s bound starts when the central learns the child is dead (its exit event), not at the kill: under load the OS
  // and the central's event loop may take longer than that to deliver the exit, and that is not the release path.
  const exitSeen = await waitFor(async () => (await env.central.call("exits")).s1r1 ?? null, 15_000, "the central seeing the child exit");
  assert.ok(exitSeen >= killedAt);
  await env.assertReleased("s1r1", killedAt, exitSeen);
  await env.waitStates(state => ["rx", "blocked"].includes(state.s1r1), 10_000, "rx confirmed or blocked");
  await env.notKeyed(["s1r2", "s2r1"]);
});

test("killing the central with the PTT on: every radio releases within 2 s, and none comes back transmitting", LIMIT, async t => {
  const env = await boot(t);
  const { a } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  const killedAt = env.central.kill();
  await env.assertReleased("s1r1", killedAt);
  await env.notKeyed(["s1r2", "s2r1"]);
  // The children notice the lost IPC channel and exit by themselves.
  await waitFor(() => [...env.childPids].every(pid => { try { process.kill(pid, 0); return false; } catch { return true; } }), 10_000, "old children gone");
  await env.startCentral();
  const first = await env.states();
  assert.ok(RADIOS.every(id => first[id] !== "tx"), "no radio comes back transmitting");
  await env.waitStates(state => RADIOS.every(id => state[id] === "rx"), 20_000, "reception confirmed on every radio");
  assert.equal(await env.ptt("s1r1"), 0);
  await env.notKeyed(["s1r2", "s2r1"]);
});

test("no secret, code, PIN or session appears in any output or file, after a full run with a kill", LIMIT, async t => {
  const env = await boot(t);
  const { a, b } = env.clients;
  assert.equal((await env.key(a, "s1r1")).status, 200);
  await env.keyedOn("s1r1");
  assert.notEqual((await env.key(b, "s2r1")).status, 200);
  const killedAt = env.central.kill();
  await env.assertReleased("s1r1", killedAt);
  await sleep(500);
  assert.deepEqual(await findSecrets(env), []);
});
