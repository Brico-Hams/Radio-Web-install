"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { fork } = require("node:child_process");
const { createRemoteAgent } = require("../remote-agent.cjs");
const { runRadioAgent, createLogLimiter } = require("../remote-radio-agent.cjs");
const { fakeRigctld, keyingLines, tempDir, waitFor, sleep, WINDOW } = require("./helpers/remote-v2.cjs");

const TEST_ENTRY = path.join(__dirname, "helpers", "remote-radio-agent-test-entry.cjs");
const PRODUCTION_ENTRY = path.join(__dirname, "..", "remote-radio-agent.cjs");
const FULL = { listen: true, control: true, transmit: true, bands: [], maxPowerW: null };
const LEASE_EVERY_MS = 500;

// A radio agent folder: only remote-agent.json, never an access store.
function radioDir() {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ rigMaxPowerW: 100 }));
  return dir;
}

// Wraps a transport ({ send(message) }, plus a way to hand over the child's messages) with the central's side of the protocol.
function central({ radioId = "main", testTxOpen = false, send }) {
  const kid = { radioId, state: null, firstState: null, lastState: null, messages: [], replies: new Map(), nextId: 1, seq: Date.now() };
  let timer = null;
  const grant = clientId => {
    kid.seq += 1;
    send(clientId === null ? { type: "lease", radioId, clientId: null, seq: kid.seq } : { type: "lease", radioId, clientId, controlGen: 1, seq: kid.seq });
    if (testTxOpen && clientId !== null) send({ type: "tx-permit", radioId, verdict: null });
  };
  kid.onMessage = message => {
    kid.messages.push(message);
    if (message.type === "state") {
      kid.firstState ??= message.state;
      kid.lastState = message;
      kid.state = message.state;
    } else if (message.type === "reply") kid.replies.get(message.id)?.(message);
  };
  kid.lease = clientId => {
    clearInterval(timer);
    grant(clientId);
    timer = setInterval(() => grant(clientId), LEASE_EVERY_MS);
  };
  kid.stopLeases = () => { clearInterval(timer); timer = null; };
  kid.revoke = () => { kid.stopLeases(); grant(null); };
  kid.request = (message, timeout = 4000) => new Promise((resolve, reject) => {
    const id = kid.nextId++;
    const guard = setTimeout(() => reject(new Error("no reply")), timeout);
    kid.replies.set(id, reply => { clearTimeout(guard); resolve(reply); });
    send({ ...message, id });
  });
  kid.call = (route, body, clientId = "c1", permission = FULL) => kid.request({ type: "call", route, method: route.split(" ")[0], clientId, permission, body });
  kid.cmd = (body, clientId, permission) => kid.call("POST /api/cmd", body, clientId, permission);
  kid.keyPtt = (clientId = "c1", press = 1) => kid.cmd({ cmd: "ptt", value: true, window: WINDOW, press }, clientId);
  kid.beat = (clientId = "c1", press = 1) => kid.call("POST /api/heartbeat", { window: WINDOW, press }, clientId);
  kid.cleanup = () => kid.stopLeases();
  return kid;
}

async function startRadio({ rig, testTxOpen = false, dir = radioDir(), ...options } = {}) {
  const ipc = new EventEmitter();
  const kid = central({ testTxOpen, send: message => ipc.emit("message", JSON.parse(JSON.stringify(message))) });
  ipc.send = message => { queueMicrotask(() => kid.onMessage(message)); return true; };
  kid.dir = dir;
  kid.agent = createRemoteAgent({
    role: "radio", radioId: "main", configDir: dir, rigctldPort: rig.port, ipc, reconnectMs: 50, pollMs: 20, meterMs: 100,
    ...(testTxOpen ? { txEnabled: true, allowOpenTxPermit: true } : {}), ...options
  });
  await kid.agent.start();
  kid.ipc = ipc;
  kid.close = async () => { kid.cleanup(); await kid.agent.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return kid;
}

// A real child process. `production` forks the production entry, which ignores every test option.
async function forkRadio({ rig, testTxOpen = false, production = false, external = false, dir = radioDir() } = {}) {
  const args = ["--radio-id", "main", "--config-dir", dir, ...(external ? ["--rigctld-external", `127.0.0.1:${rig.port}`] : ["--rigctld-port", String(rig.port)])];
  if (testTxOpen) args.push("--test-options", JSON.stringify({ testTxOpen: true, rigMaxPowerW: 100 }));
  const child = fork(production ? PRODUCTION_ENTRY : TEST_ENTRY, args, { stdio: ["ignore", "ignore", "ignore", "ipc"] });
  const kid = central({ testTxOpen, send: message => { if (child.connected) child.send(message); } });
  kid.process = child;
  kid.exited = new Promise(resolve => child.once("exit", resolve));
  child.on("message", message => kid.onMessage(message));
  child.on("error", () => {});
  kid.close = async () => {
    kid.cleanup();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await Promise.race([kid.exited, sleep(2000)]);
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return kid;
}

async function withKid(t, make, body) {
  const rig = await fakeRigctld();
  let kid;
  try {
    kid = await make(rig);
    await body(kid, rig);
  } finally {
    await kid?.close();
    await rig.close();
  }
}

const ready = kid => waitFor(() => kid.state === "rx", 4000);

test("a new radio agent starts unknown and only reaches rx after confirmed RX", { timeout: 15_000 }, async t => {
  await withKid(t, rig => startRadio({ rig }), async kid => {
    assert.equal(kid.firstState, "unknown");
    await ready(kid);
    assert.ok(kid.messages.some(message => message.type === "ready" && message.pttReadable === true));
    assert.equal(typeof kid.lastState.rxConfirmedAt, "number");
  });
});

test("the radio role opens no listener and never needs the access store", { timeout: 15_000 }, async t => {
  await withKid(t, rig => startRadio({ rig }), async kid => {
    await ready(kid);
    assert.equal(kid.agent.server.listening, false);
    assert.equal(kid.agent.auth, null);
    assert.equal(kid.agent.store, null);
    assert.deepEqual(fs.readdirSync(kid.dir).sort(), ["remote-agent.json"]);
  });
});

test("without a lease the radio agent releases PTT within 2.5 s", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    const first = await kid.keyPtt("c1");
    assert.equal(first.status, 200, JSON.stringify(first.body));
    await waitFor(() => rig.ptt === 1);
    await waitFor(() => kid.lastState.agentTx === true, 1000);
    kid.stopLeases();
    await waitFor(() => rig.ptt === 0, 2500);
  });
});

test("lease loss never cuts in-person TX", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig }), async (kid, rig) => {
    await ready(kid);
    const mark = rig.log.length;
    rig.ptt = 1;
    kid.stopLeases();
    await waitFor(() => kid.lastState.ptt === true, 2500);
    await sleep(2500);
    assert.equal(rig.ptt, 1);
    assert.equal(kid.lastState.agentTx, false);
    const stopsAfter = rig.log.slice(mark).filter(line => line === "T 0");
    assert.equal(stopsAfter.length, 0);
  });
});

test("the production entry ignores test options and open tx-permits", { timeout: 20_000 }, async t => {
  await withKid(t, rig => forkRadio({ rig, testTxOpen: true, production: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    kid.process.send({ type: "tx-permit", radioId: kid.radioId, verdict: null });
    const reply = await kid.keyPtt("c1");
    assert.notEqual(reply.status, 200);
    await sleep(300);
    assert.deepEqual(keyingLines(rig), []);
    assert.equal(rig.ptt, 0);
  });
});

test("an open tx-permit is ignored unless the agent was built for tests", { timeout: 15_000 }, async t => {
  await withKid(t, async rig => {
    const kid = await startRadio({ rig });
    return kid;
  }, async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    kid.ipc.emit("message", { type: "tx-permit", radioId: "main", verdict: null });
    assert.notEqual((await kid.keyPtt("c1")).status, 200);
    assert.deepEqual(keyingLines(rig), []);
  });
});

test("the client's 1 s heartbeat limit still applies through the central", { timeout: 25_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    assert.equal((await kid.keyPtt("c1", 1)).status, 200);
    await waitFor(() => rig.ptt === 1);
    const end = Date.now() + 1800;
    while (Date.now() < end) { await kid.beat("c1", 1); await sleep(150); }
    assert.equal(rig.ptt, 1);
    // A heartbeat of another press does not hold it; the 1 s limit then releases it.
    const other = setInterval(() => { kid.beat("c1", 2).catch(() => {}); }, 150);
    try { await waitFor(() => rig.ptt === 0, 2500); } finally { clearInterval(other); }
  });
});

test("a revoked client stops holding TX when its lease ends", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    assert.equal((await kid.keyPtt("c1")).status, 200);
    await waitFor(() => rig.ptt === 1);
    const beats = setInterval(() => { kid.beat("c1", 1).catch(() => {}); }, 150);
    try {
      kid.revoke();
      await waitFor(() => rig.ptt === 0, 2500);
    } finally { clearInterval(beats); }
    assert.notEqual((await kid.keyPtt("c1", 2)).status, 200);
  });
});

test("losing the IPC channel releases PTT and blocks", { timeout: 25_000 }, async t => {
  await withKid(t, rig => forkRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    assert.equal((await kid.keyPtt("c1")).status, 200);
    await waitFor(() => rig.ptt === 1);
    kid.stopLeases();
    const lostAt = Date.now();
    kid.process.disconnect();
    await waitFor(() => rig.ptt === 0, 2500);
    await Promise.race([kid.exited, sleep(6500)]);
    assert.notEqual(kid.process.exitCode, null);
    assert.ok(Date.now() - lostAt <= 5000 + 300, `exited ${Date.now() - lostAt} ms after the disconnect`);
  });
});

test("losing the IPC channel exits within the 5 s deadline even if the radio never answers", { timeout: 25_000 }, async t => {
  await withKid(t, rig => forkRadio({ rig }), async (kid, rig) => {
    await ready(kid);
    kid.stopLeases();
    rig.delays.t = 60_000;
    rig.delays.TX = 60_000;
    const lostAt = Date.now();
    kid.process.disconnect();
    await Promise.race([kid.exited, sleep(8000)]);
    assert.notEqual(kid.process.exitCode, null);
    assert.ok(Date.now() - lostAt <= 5000 + 300, `exited ${Date.now() - lostAt} ms after the disconnect`);
  });
});

test("the radio child builds its rigctld command line from validated fields only", () => {
  const calls = [];
  const spawnProcess = (command, args, options) => { calls.push({ command, args, options }); return { on() {}, kill() {} }; };
  const dir = radioDir();
  try {
    const base = ["--radio-id", "main", "--config-dir", dir, "--rigctld-port", "4600"];
    const ipc = () => Object.assign(new EventEmitter(), { send() {} });
    const run = extraArgs => runRadioAgent({ argv: [...base, ...extraArgs], ipc: ipc(), exit() {}, spawnProcess, findBinary: () => "C:\\hamlib\\rigctld.exe" });
    run(["--rigctld-model", "3073", "--rigctld-device", "COM5", "--rigctld-baud", "19200"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, "C:\\hamlib\\rigctld.exe");
    assert.deepEqual(calls[0].args, ["-m", "3073", "-r", "COM5", "-s", "19200", "-T", "127.0.0.1", "-t", "4600"]);
    assert.equal(calls[0].options.shell, false);
    run(["--rigctld-model", "3073", "--rigctld-device", "/dev/ttyUSB0"]);
    assert.deepEqual(calls[1].args.slice(-4), ["-T", "127.0.0.1", "-t", "4600"]);
    const refused = [
      ["--rigctld-command", "rigctld", "--rigctld-args", "[]"],
      ["--rigctld-model", "3073", "--rigctld-device", "COM5", "--set-conf=x", "1"],
      ["--rigctld-model", "3073", "--rigctld-device", "COM5; calc"],
      ["--rigctld-model", "3073", "--rigctld-device", "C:\\Windows\\evil.exe"],
      ["--rigctld-model", "3073", "--rigctld-device", "COM5", "--rigctld-baud", "fast"],
      ["--rigctld-model", "abc", "--rigctld-device", "COM5"],
      ["--rigctld-model", "3073"],
      ["--rigctld-model", "3073", "--rigctld-device", "COM5", "--rigctld-model", "1"],
      ["--extra"]
    ];
    for (const extraArgs of refused) assert.throws(() => run(extraArgs), undefined, JSON.stringify(extraArgs));
    assert.throws(() => runRadioAgent({ argv: [...base.slice(0, -1), "80", "--rigctld-model", "1", "--rigctld-device", "COM1"], ipc: ipc(), exit() {}, spawnProcess, findBinary: () => "x" }));
    assert.equal(calls.length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rigctld-set-conf reaches the rigctld command line only when it is on the allow-list", () => {
  const calls = [];
  const sent = [];
  const spawnProcess = (command, args) => { calls.push(args); return { pid: 7777, on() {}, kill() {} }; };
  const dir = radioDir();
  try {
    const base = ["--radio-id", "main", "--config-dir", dir, "--rigctld-port", "4600", "--rigctld-model", "1051", "--rigctld-device", "COM5"];
    const ipc = () => Object.assign(new EventEmitter(), { send: message => sent.push(message) });
    const run = extraArgs => runRadioAgent({ argv: [...base, ...extraArgs], ipc: ipc(), exit() {}, spawnProcess, findBinary: () => "C:\\hamlib\\rigctld.exe" });
    run(["--rigctld-set-conf", "dtr_state=OFF,rts_state=OFF"]);
    assert.deepEqual(calls[0], ["-m", "1051", "-r", "COM5", "--set-conf=dtr_state=OFF,rts_state=OFF", "-T", "127.0.0.1", "-t", "4600"]);
    assert.deepEqual(sent.filter(message => message.type === "rigctld"), [{ type: "rigctld", pid: 7777 }]);
    run([]);
    assert.ok(!calls[1].some(arg => arg.startsWith("--set-conf")));
    for (const bad of ["a=b c", "x;y", "evil=1", "-T 0.0.0.0", "dtr_state=OFF;calc", "dtr_state=", "dtr_state=OFF,", "dtr_state=OFF,dtr_state=ON", "dtr_state=" + "a".repeat(33), ""]) {
      assert.throws(() => run(["--rigctld-set-conf", bad]), undefined, bad);
    }
    assert.throws(() => runRadioAgent({ argv: ["--radio-id", "main", "--config-dir", dir, "--rigctld-port", "4600", "--rigctld-set-conf", "dtr_state=OFF"], ipc: ipc(), exit() {}, spawnProcess, findBinary: () => "x" }));
    assert.equal(calls.length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("--audio-input is parsed for own and external rigctld and refused when unsafe", () => {
  const { parseRadioArgs } = require("../remote-radio-agent.cjs");
  const own = ["--radio-id", "main", "--config-dir", "C:\\cfg", "--rigctld-port", "4600"];
  assert.equal(parseRadioArgs([...own, "--audio-input", "USB Audio CODEC"]).audioInput, "USB Audio CODEC");
  assert.equal(parseRadioArgs(["--radio-id", "main", "--config-dir", "C:\\cfg", "--rigctld-external", "127.0.0.1:4532", "--audio-input", "Mic"]).audioInput, "Mic");
  assert.equal(parseRadioArgs(own).audioInput, undefined);
  for (const bad of ["", 'a"b', "a\nb", "x".repeat(129)]) assert.throws(() => parseRadioArgs([...own, "--audio-input", bad]), /audio-input/, JSON.stringify(bad));
});

test("malformed IPC messages never stop the radio child and a stop still works afterwards", { timeout: 25_000 }, async t => {
  await withKid(t, rig => forkRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    const send = message => kid.process.send(message);
    for (const junk of [null, 7, "text", [], [1, 2], {}, { type: 5 }, { type: "nope", id: 1 }, { type: "call" }, { type: "stop", id: {} }, { type: "lease" }, { type: "tx-permit", verdict: 3 }]) send(junk);
    send({ type: "state", radioId: "other", filler: "x".repeat(2_000_000) });
    const badCalls = [
      { route: "GET /nope" }, { route: "POST /api/cmd; DELETE", clientId: "c1" }, { route: "GET /api/state", clientId: "x".repeat(129), permission: FULL },
      { route: "GET /api/state", clientId: "c1", permission: "full" }, { route: "GET /api/state", clientId: "c1", permission: [FULL] },
      { route: "GET /api/state", clientId: "", permission: FULL }, { route: "GET /api/state", clientId: 5, permission: FULL },
      { route: "GET /api/state", permission: null }
    ];
    for (const bad of badCalls) {
      const reply = await kid.request({ type: "call", method: "GET", ...bad });
      assert.equal(reply.status, 400, JSON.stringify(bad).slice(0, 80));
    }
    const hugeBands = await kid.call("GET /api/state", undefined, "c1", { ...FULL, bands: Array.from({ length: 100_000 }, () => ({ minHz: 1, maxHz: 2 })) });
    assert.equal(hugeBands.status, 200);
    const fractionalId = { type: "call", route: "GET /api/state", clientId: "c1", permission: FULL, id: 1.5 };
    send(fractionalId);
    assert.equal(kid.process.exitCode, null);
    assert.equal((await kid.request({ type: "stop" })).status, 200);
    assert.equal((await kid.call("GET /api/state")).status, 200);
  });
});

test("unknown reaches rx only after two fresh TX-off reads", { timeout: 20_000 }, async t => {
  const rig = await fakeRigctld();
  let kid;
  try {
    kid = await startRadio({ rig });
    await ready(kid);
    assert.ok(rig.log.filter(line => line === "t").length >= 2);
  } finally {
    await kid?.close();
    await rig.close();
  }
  // A radio that answers one read and then fails must not get to rx on that single read.
  const single = await fakeRigctld();
  Object.defineProperty(single.errors, "t", { get: () => (single.log.filter(line => line === "t").length <= 1 ? null : -11) });
  let other;
  try {
    other = await startRadio({ rig: single });
    await waitFor(() => other.state !== null && other.state !== "unknown", 9000);
    await sleep(500);
    assert.ok(!other.messages.some(message => message.type === "state" && message.state === "rx"));
    assert.notEqual(other.state, "rx");
  } finally {
    await other?.close();
    await single.close();
  }
});

test("state reports are sent on change or every 500 ms, not every watchdog cycle", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig }), async kid => {
    await ready(kid);
    await sleep(300);
    const before = kid.messages.filter(message => message.type === "state").length;
    await sleep(3000);
    const sent = kid.messages.filter(message => message.type === "state").length - before;
    assert.ok(sent <= 8, `${sent} state messages in 3 s`);
    assert.ok(sent >= 4, `only ${sent} state messages in 3 s: the central's 1.5 s watchdog needs a margin`);
  });
});

test("a lease for an old control generation does not authorise control", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.stopLeases();
    let seq = Date.now() + 1000;
    const lease = controlGen => kid.ipc.emit("message", { type: "lease", radioId: "main", clientId: "c1", controlGen, seq: seq++ });
    const permit = () => kid.ipc.emit("message", { type: "tx-permit", radioId: "main", verdict: null });
    lease(5);
    permit();
    assert.equal((await kid.keyPtt("c1", 1)).status, 200);
    await waitFor(() => rig.ptt === 1);
    assert.equal((await kid.request({ type: "stop" })).status, 200);
    await waitFor(() => rig.ptt === 0);
    lease(2);
    permit();
    assert.notEqual((await kid.keyPtt("c1", 2)).status, 200);
    assert.deepEqual(keyingLines(rig).filter(line => line === "T 1"), ["T 1"]);
    lease(5);
    permit();
    assert.equal((await kid.keyPtt("c1", 3)).status, 200);
  });
});

test("a radio without a reliable PTT read is rx-only and never writes TX lines", { timeout: 20_000 }, async t => {
  const rig = await fakeRigctld();
  rig.pttReply = "garbage";
  let kid;
  try {
    kid = await startRadio({ rig, testTxOpen: true });
    await waitFor(() => kid.state === "rx-only", 15_000);
    kid.lease("c1");
    assert.notEqual((await kid.keyPtt("c1")).status, 200);
    assert.deepEqual(keyingLines(rig), []);
  } finally {
    await kid?.close();
    await rig.close();
  }
});

test("a failed stop leaves the radio blocked", { timeout: 20_000 }, async t => {
  const rig = await fakeRigctld();
  rig.ptt = 1;
  rig.stuckPtt = true;
  let kid;
  try {
    kid = await startRadio({ rig, testTxOpen: true, remoteActivity: true });
    await waitFor(() => kid.state === "blocked", 8000);
    kid.lease("c1");
    assert.notEqual((await kid.keyPtt("c1")).status, 200);
    assert.deepEqual(keyingLines(rig), []);
    assert.notEqual(kid.state, "rx");
  } finally {
    await kid?.close();
    await rig.close();
  }
});

test("a cancelled TX start always ends with PTT off", { timeout: 20_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    const hold = rig.hold(/^T 1$/);
    const pending = kid.keyPtt("c1").catch(() => null);
    await hold.seen;
    // The lease ends while the key-down is still on its way.
    kid.revoke();
    await sleep(100);
    hold.release();
    await pending;
    await waitFor(() => rig.ptt === 0, 2500);
    await sleep(300);
    assert.equal(rig.ptt, 0);
  });
});

test("the stop order is always accepted, with or without a lease", { timeout: 15_000 }, async t => {
  await withKid(t, rig => startRadio({ rig }), async (kid, rig) => {
    await ready(kid);
    rig.log.length = 0;
    const reply = await kid.request({ type: "stop" });
    assert.equal(reply.status, 200);
    assert.ok(rig.log.includes("T 0"));
    assert.equal((await kid.request({ type: "confirm-rx" })).status, 200);
  });
});

test("calls from a client without the lease cannot control the radio", { timeout: 15_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    assert.notEqual((await kid.keyPtt("c2")).status, 200);
    assert.deepEqual(keyingLines(rig), []);
    assert.equal((await kid.call("GET /api/state", undefined, "c2")).status, 200);
    assert.equal((await kid.call("POST /api/rotor", {}, "c1")).status, 400);
  });
});

test("--rigctld-external accepts only a valid host and port and excludes every serial flag", () => {
  const { parseRadioArgs } = require("../remote-radio-agent.cjs");
  const base = ["--radio-id", "main", "--config-dir", "C:\\cfg"];
  const parse = extra => parseRadioArgs([...base, ...extra]);
  for (const good of ["127.0.0.1:4532", "localhost:4532", "192.168.1.50:65535", "10.0.0.7:1"]) {
    const parsed = parse(["--rigctld-external", good]);
    assert.equal(parsed.rigctld, null, good);
    assert.equal(`${parsed.rigctldHost}:${parsed.rigctldPort}`, good);
  }
  const bad = ["bad host:4532", "-bad:4532", "host_x:4532", "a;calc:4532", "[::1]:4532", "::1:4532", "fe80::1:4532", "127.0.0.1:0", "127.0.0.1:70000", "127.0.0.1:abc", "127.0.0.1", ":4532", "999.1.1.1:4532", `${"a".repeat(254)}:4532`, ""];
  for (const value of bad) assert.throws(() => parse(["--rigctld-external", value]), undefined, value);
  for (const mixed of [["--rigctld-port", "4600"], ["--rigctld-model", "1051"], ["--rigctld-device", "COM5"], ["--rigctld-baud", "19200"], ["--rigctld-set-conf", "dtr_state=OFF"]]) {
    assert.throws(() => parse(["--rigctld-external", "127.0.0.1:4532", ...mixed]), undefined, mixed.join(" "));
    assert.throws(() => parse([...mixed, "--rigctld-external", "127.0.0.1:4532"]), undefined, mixed.join(" "));
  }
  assert.equal(parse(["--rigctld-port", "4600", "--rigctld-model", "1051", "--rigctld-device", "COM5"]).rigctldHost, "127.0.0.1");
});

test("an external rigctld spawns nothing and reports no rigctld PID", () => {
  const calls = [];
  const sent = [];
  const spawnProcess = (...args) => { calls.push(args); return { on() {}, kill() {} }; };
  const dir = radioDir();
  try {
    const ipc = Object.assign(new EventEmitter(), { send: message => sent.push(message) });
    runRadioAgent({ argv: ["--radio-id", "main", "--config-dir", dir, "--rigctld-external", "127.0.0.1:1"], ipc, exit() {}, spawnProcess, findBinary: () => "C:\\hamlib\\rigctld.exe" });
    assert.equal(calls.length, 0);
    assert.ok(!sent.some(message => message.type === "rigctld"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the radio child connects to an external rigctld and reaches rx after two fresh reads", { timeout: 25_000 }, async t => {
  await withKid(t, rig => forkRadio({ rig, external: true }), async (kid, rig) => {
    await ready(kid);
    assert.equal(kid.state, "rx");
    assert.ok(!kid.messages.some(message => message.type === "rigctld"));
    assert.deepEqual(keyingLines(rig), []);
  });
});

test("a child with no remote TX history never sends the PTT stop over an in-person PTT, and confirms RX once it ends", { timeout: 25_000 }, async t => {
  const rig = await fakeRigctld();
  rig.ptt = 1;
  const kid = await startRadio({ rig });
  try {
    await waitFor(() => kid.lastState?.ptt === true, 3000);
    await sleep(1500);
    assert.equal(kid.state, "unknown");
    assert.ok(!kid.messages.some(message => message.type === "state" && message.state === "rx"));
    assert.equal(kid.lastState.agentTx, false);
    assert.ok(!rig.log.includes("T 0"));
    assert.deepEqual(keyingLines(rig), []);
    assert.equal(rig.ptt, 1);
    rig.ptt = 0;
    await ready(kid);
    assert.ok(!rig.log.includes("T 0"));
  } finally {
    await kid.close();
    await rig.close();
  }
});

test("a child told it had remote TX activity sends the stop at startup", { timeout: 20_000 }, async t => {
  const rig = await fakeRigctld();
  rig.ptt = 1;
  const kid = await startRadio({ rig, remoteActivity: true });
  try {
    await ready(kid);
    assert.ok(rig.log.includes("T 0"));
    assert.equal(rig.ptt, 0);
  } finally {
    await kid.close();
    await rig.close();
  }
});

test("--remote-activity reaches the child only as the exact value 1", () => {
  const { parseRadioArgs } = require("../remote-radio-agent.cjs");
  const base = ["--radio-id", "main", "--config-dir", "C:\\cfg", "--rigctld-port", "4600"];
  assert.equal(parseRadioArgs(base).remoteActivity, false);
  assert.equal(parseRadioArgs([...base, "--remote-activity", "1"]).remoteActivity, true);
  assert.throws(() => parseRadioArgs([...base, "--remote-activity", "yes"]));
});

test("a rigctld reconnect sends the stop when the agent itself had keyed, and never over in-person TX", { timeout: 30_000 }, async t => {
  await withKid(t, rig => startRadio({ rig, testTxOpen: true }), async (kid, rig) => {
    await ready(kid);
    kid.lease("c1");
    assert.equal((await kid.keyPtt("c1")).status, 200);
    await waitFor(() => rig.ptt === 1 && kid.lastState.agentTx === true, 2000);
    const mark = rig.log.length;
    const connections = rig.connections;
    kid.stopLeases();
    rig.dropAll();
    await waitFor(() => rig.connections > connections, 3000);
    await waitFor(() => rig.log.slice(mark).includes("T 0") && rig.ptt === 0, 3000);
    await ready(kid);
  });
  await withKid(t, rig => startRadio({ rig }), async (kid, rig) => {
    await ready(kid);
    rig.ptt = 1;
    await waitFor(() => kid.lastState.ptt === true, 2500);
    const mark = rig.log.length;
    const connections = rig.connections;
    rig.dropAll();
    await waitFor(() => rig.connections > connections, 3000);
    await sleep(1500);
    assert.ok(!rig.log.slice(mark).includes("T 0"));
    assert.deepEqual(keyingLines({ log: rig.log.slice(mark) }), []);
    assert.equal(rig.ptt, 1);
    assert.equal(kid.lastState.agentTx, false);
  });
});

test("a stop from the central during in-person TX does not put the amplifier in standby", { timeout: 20_000 }, async t => {
  const reason = kid => kid.lastState?.snapshot?.accessories?.amplifier?.standbyReason ?? null;
  await withKid(t, rig => startRadio({ rig }), async (kid, rig) => {
    await ready(kid);
    rig.ptt = 1;
    await waitFor(() => kid.lastState.ptt === true, 2500);
    const reply = await kid.request({ type: "stop" });
    assert.equal(reply.status, 200);
    assert.equal(reply.body.inPerson, true);
    await sleep(1500);
    assert.notEqual(reason(kid), "operator");
    rig.ptt = 0;
    await waitFor(() => kid.lastState.ptt === false, 2500);
    assert.equal((await kid.request({ type: "stop" })).status, 200);
    await waitFor(() => reason(kid) === "operator", 2500);
  });
});

test("an external rigctld accepts only 12.0.0.0/8 of the public space (RadioFoundry USB network)", () => {
  const { parseExternalEndpoint } = require("../remote-radio-agent.cjs");
  assert.deepEqual(parseExternalEndpoint("12.32.206.151:4532"), { host: "12.32.206.151", port: 4532 });
  for (const bad of ["8.8.8.8:4532", "13.1.2.3:4532", "012.32.206.151:4532"]) assert.equal(parseExternalEndpoint(bad), null, bad);
});

test("an external rigctld is accepted only on this machine or the local network", () => {
  const { parseExternalEndpoint, parseRadioArgs } = require("../remote-radio-agent.cjs");
  for (const good of ["127.0.0.1:4532", "localhost:4532", "192.168.1.20:4532", "10.1.2.3:1", "172.16.0.5:4532", "169.254.1.1:4532"]) {
    assert.ok(parseExternalEndpoint(good), good);
  }
  for (const bad of ["8.8.8.8:4532", "example.com:4532", "172.32.0.1:4532", "11.0.0.1:4532", "192.169.1.1:4532", "010.1.1.1:4532", "0127.0.0.1:4532"]) {
    assert.equal(parseExternalEndpoint(bad), null, bad);
    assert.throws(() => parseRadioArgs(["--radio-id", "main", "--config-dir", "C:\\cfg", "--rigctld-external", bad]), /localhost|red local|no válido/, bad);
  }
});

function limiter() {
  const sent = [];
  const clock = { t: 1_000_000 };
  return { sent, clock, log: createLogLimiter(text => sent.push(text), () => clock.t) };
}

test("log limiter: an identical line is sent once, then summarised when it changes", () => {
  const { sent, clock, log } = limiter();
  for (let index = 0; index < 50; index += 1) { log("rigctld: timeout"); clock.t += 100; }
  assert.deepEqual(sent, ["rigctld: timeout"]);
  log("rigctld: ok");
  assert.deepEqual(sent, ["rigctld: timeout", "(repetido 49 veces) rigctld: timeout", "rigctld: ok"]);
});

test("log limiter: a repeated line is summarised after 60 s", () => {
  const { sent, clock, log } = limiter();
  log("meter unavailable");
  log("meter unavailable");
  clock.t += 60_000;
  log("meter unavailable");
  assert.deepEqual(sent, ["meter unavailable", "(repetido 2 veces) meter unavailable"]);
});

test("log limiter: at most 5 lines per second, the dropped count goes with the next sent line", () => {
  const { sent, clock, log } = limiter();
  for (let index = 0; index < 20; index += 1) log(`line ${index}`);
  assert.equal(sent.length, 5);
  clock.t += 1000;
  log("after");
  assert.equal(sent.length, 6);
  assert.equal(sent[5], "(15 líneas omitidas) after");
});

test("log limiter: release reasons are never collapsed nor capped, and it never throws", () => {
  const { sent, log } = limiter();
  for (let index = 0; index < 20; index += 1) log(`noise ${index}`);
  const reasons = ["PTT off: canal interno perdido", "PTT off: canal interno perdido", "tx-audio-timeout", "rigctld no responde (900 ms) con TX activo: parada de emergencia", "close: final stop sequence failed"];
  for (const reason of reasons) log(reason);
  for (const reason of reasons) assert.ok(sent.some(line => line.endsWith(reason)), reason);
  assert.equal(sent.filter(line => line.endsWith("PTT off: canal interno perdido")).length, 2);
  const broken = createLogLimiter(() => { throw new Error("closed"); });
  assert.doesNotThrow(() => { broken("a"); broken(new Error("b")); broken(undefined); broken("PTT off: x"); });
});

test("receive is not confirmed while the (tr)uSDX broker says the radio has not obeyed", async t => {
  const rig = await fakeRigctld();
  t.after(() => rig.close());
  let onAir = true;
  const kid = await startRadio({ rig, audio: { cable: { onAir: () => onAir } } });
  t.after(() => kid.close());
  await sleep(200);
  let freed = 0;
  setTimeout(() => { onAir = false; freed = Date.now(); }, 400);
  assert.equal((await kid.request({ type: "confirm-rx" })).status, 200);
  assert.ok(freed > 0, "Hamlib already said RX");
});
