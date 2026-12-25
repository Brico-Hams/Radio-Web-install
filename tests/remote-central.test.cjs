"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { EventEmitter } = require("node:events");
const central = require("../remote-central.cjs");
const { parseRadioArgs } = require("../remote-radio-agent.cjs");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await sleep(10); }
  return Boolean(await check());
};
const radioList = ids => ids.map((id, index) => ({ id, model: 1051, path: `COM${index + 7}`, baud: 38400 }));
const agentCmd = (dir, id = "r1") => `"C:\\Program Files\\nodejs\\node.exe" C:\\app\\remote-radio-agent.cjs --radio-id ${id} --config-dir "${dir}" --rigctld-port 41001`;
const rigctldCmd = port => `C:\\Hamlib\\bin\\rigctld.exe -m 1051 -r COM7 -s 38400 -T 127.0.0.1 -t ${port}`;
const CENTRAL_CMD = "node C:\\app\\server.cjs";

// Simulated children: nothing here forks a process, opens a port or touches a radio.
function harness(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "central-"));
  const forks = [];
  let nextPid = 5000;
  const fork = (file, args, options) => {
    const child = new EventEmitter();
    Object.assign(child, { pid: nextPid++, connected: true, sent: [], killed: [], file, args, options, stubborn: false, exitOnDisconnect: true, replyAfterMs: 0 });
    child.send = message => {
      child.sent.push(message);
      if (message?.type === "stop" && child.replyAfterMs !== null) setTimeout(() => child.say({ type: "reply", id: message.id, status: 200, body: { ok: true } }), child.replyAfterMs);
      return true;
    };
    child.disconnect = () => { child.connected = false; if (child.exitOnDisconnect) setImmediate(() => child.emit("exit", 0, null)); };
    child.kill = signal => { child.killed.push(signal); if (!child.stubborn || signal === "SIGKILL") setImmediate(() => child.emit("exit", null, signal)); return true; };
    child.say = message => child.emit("message", message);
    forks.push(child);
    return child;
  };
  let port = 41000;
  const sup = central.createSupervisor({
    radios: radioList(["r1"]), configDir: dir, fork, log: () => {}, pickFreePort: async () => ++port,
    backoffMinMs: 5, backoffMaxMs: 20, stopGraceMs: 60, stopExitMs: 60, leftoverGraceMs: 20, leftoverWaitMs: 400, releasePtt: async () => true, ...extra
  });
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  return { sup, forks, dir, cleanup, pidFile: path.join(dir, "remote-central.pids.json") };
}

const flag = (args, name) => args[args.indexOf(name) + 1];

test("each radio gets its own free loopback port, never 4532 in v2", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "central-"));
  const forks = [];
  const fork = (file, args, options) => {
    const child = Object.assign(new EventEmitter(), { pid: 6000 + forks.length, connected: true, args, options, file });
    child.send = () => true; child.disconnect = () => setImmediate(() => child.emit("exit", 0, null)); child.kill = () => setImmediate(() => child.emit("exit", null, "SIGKILL"));
    forks.push(child);
    return child;
  };
  const sup = central.createSupervisor({ radios: radioList(["r1", "r2", "r3"]), configDir: dir, fork, reservedPorts: [8073, 8074] });
  await sup.start();
  const ports = forks.map(child => Number(flag(child.args, "--rigctld-port")));
  assert.equal(new Set(ports).size, 3);
  for (const port of ports) assert.ok(port >= 1024 && ![4532, 4533, 8073, 8074].includes(port));
  for (const child of forks) {
    assert.equal(child.options.serialization, "advanced");
    assert.ok(child.args.every(arg => !arg.startsWith("--test")));
    const parsed = parseRadioArgs(child.args);
    assert.equal(parsed.configDir, dir);
    assert.deepEqual(parsed.rigctld, { model: 1051, device: parsed.rigctld.device, baud: 38400, setConf: null });
  }
  await sup.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("pickFreePort discards reserved and taken ports and gives up after 5 attempts", async () => {
  const offered = [4532, 8074, 9001, 9002];
  const probe = async () => offered.shift();
  assert.equal(await central.pickFreePort({ reserved: [8074], taken: [9001], probe }), 9002);
  let calls = 0;
  await assert.rejects(() => central.pickFreePort({ reserved: [4532], probe: async () => { calls += 1; return 4532; } }), /puerto libre/);
  assert.equal(calls, 5);
  const real = await central.pickFreePort();
  assert.ok(Number.isInteger(real) && real > 0 && real !== 4532 && real !== 4533);
});

test("a crashed radio agent goes offline, restarts unknown and others keep running", async () => {
  const h = harness({ radios: radioList(["r1", "r2"]) });
  const events = [];
  h.sup.onState((id, state) => events.push(`${id}:${state}`));
  await h.sup.start();
  assert.equal(h.sup.stateOf("r1"), "unknown");
  for (const child of h.forks) child.say({ type: "state", radioId: "x", state: "rx" });
  assert.equal(h.sup.stateOf("r2"), "rx");
  h.forks[0].emit("exit", 1, null);
  assert.equal(h.sup.stateOf("r1"), "offline");
  assert.equal(h.sup.stateOf("r2"), "rx");
  assert.ok(await until(() => h.forks.length === 3));
  assert.equal(flag(h.forks[2].args, "--radio-id"), "r1");
  assert.equal(h.sup.stateOf("r1"), "unknown");
  assert.deepEqual(events.filter(item => item.startsWith("r1")), ["r1:unknown", "r1:rx", "r1:offline", "r1:unknown"]);
  assert.equal(h.forks[1].killed.length, 0);
  await h.sup.stop();
  h.cleanup();
});

test("a crashed radio agent releases the PTT out of process before it restarts", async () => {
  const released = [];
  const h = harness({ releasePtt: async endpoint => { released.push({ ...endpoint, forks: h.forks.length }); return true; }, radios: [{ id: "r1", external: "127.0.0.1:4540" }] });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "tx" });
  h.forks[0].emit("exit", 1, null);
  assert.ok(await until(() => h.forks.length === 2));
  assert.deepEqual(released, [{ host: "127.0.0.1", port: 4540, forks: 1 }], "T 0 path ran once, before the restart");
  await h.sup.stop();
  h.cleanup();
});

test("a (tr)uSDX with its sound on the cable is released through its port once its agent is gone, never while idle", async () => {
  const radio = { id: "t1", profile: "dl2man-trusdx", model: 2055, path: "COM19", baud: 115200, audioInput: "cat:usb", audioOutput: "cat:usb" };
  const h = harness({ radios: [radio], releasePtt: async () => false, hungMs: 200, idleHungMs: 200 });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "tx", ptt: true, agentTx: true });
  h.forks[0].emit("exit", 1, null);
  assert.ok(await until(() => h.forks.length === 2));
  assert.equal(path.basename(h.forks[1].file), "trusdx-broker.cjs");
  assert.deepEqual(h.forks[1].args, ["--release", "COM19"]);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(h.forks.length, 2, "the agent waits until the port is free again");
  h.forks[1].emit("exit", 0, null);
  assert.ok(await until(() => h.forks.length === 3));
  assert.equal(flag(h.forks[2].args, "--radio-id"), "t1");
  h.forks[2].say({ type: "state", state: "tx", ptt: true, agentTx: true });
  assert.ok(await until(() => h.forks.length === 4, 1500), "hung while transmitting");
  assert.deepEqual(h.forks[2].killed, ["SIGKILL"]);
  assert.deepEqual(h.forks[3].args, ["--release", "COM19"]);
  h.forks[3].emit("exit", 1, null);
  assert.ok(await until(() => h.forks.length === 5));
  h.forks[4].say({ type: "state", state: "rx", ptt: false, agentTx: false });
  await new Promise(resolve => setTimeout(resolve, 5));
  h.forks[4].emit("exit", 1, null);
  assert.ok(await until(() => h.forks.length === 6));
  assert.equal(path.basename(h.forks[5].file), "remote-radio-agent.cjs", "idle: it may be in use in person");
  await h.sup.stop();
  h.cleanup();
});

test("a hung radio agent is killed and marked offline within 1.5 s", async () => {
  const h = harness({ backoffMinMs: 300, backoffMaxMs: 300 });
  await h.sup.start();
  h.forks[0].say({ type: "ready" });
  const began = Date.now();
  assert.ok(await until(() => h.sup.stateOf("r1") === "offline", 2500));
  assert.ok(Date.now() - began < 1900, `took ${Date.now() - began} ms`);
  assert.deepEqual(h.forks[0].killed, ["SIGKILL"]);
  assert.ok(await until(() => h.forks.length === 2));
  assert.equal(h.sup.stateOf("r1"), "unknown");
  await h.sup.stop();
  h.cleanup();
});

test("a child that never speaks is killed after the startup limit and a live one is not", async () => {
  const h = harness({ startupMs: 300, hungMs: 400 }); // margin so a loaded machine still sees the second child before its startup limit
  await h.sup.start();
  assert.ok(await until(() => h.forks[0].killed.includes("SIGKILL")));
  assert.ok(await until(() => h.forks.length === 2));
  const keepAlive = setInterval(() => h.forks[1].say({ type: "state", state: "rx" }), 50);
  await sleep(700);
  clearInterval(keepAlive);
  assert.equal(h.forks[1].killed.length, 0);
  assert.equal(h.sup.stateOf("r1"), "rx");
  await h.sup.stop();
  h.cleanup();
});

test("stopping the station leaves no child, no restart and no PID entry behind", async () => {
  const h = harness({ radios: radioList(["r1", "r2"]) });
  await h.sup.start();
  const stubborn = h.forks[1];
  stubborn.exitOnDisconnect = false;
  stubborn.stubborn = true;
  assert.equal(JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.length, 2);
  await h.sup.stop();
  assert.deepEqual(h.forks[0].sent, [{ type: "stop", id: "stop-r1" }]);
  assert.deepEqual(stubborn.killed, ["SIGKILL"]);
  assert.equal(JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.length, 0);
  assert.equal(h.sup.stateOf("r1"), "offline");
  await sleep(60);
  assert.equal(h.forks.length, 2);
  assert.equal(h.sup.send("r1", { type: "x" }), false);
  h.cleanup();
});

test("the PID file is written with owner-only access and lists only the live agent", async () => {
  const h = harness();
  await h.sup.start();
  const saved = JSON.parse(fs.readFileSync(h.pidFile, "utf8"));
  assert.deepEqual(saved.entries.map(entry => [entry.pid, entry.kind, entry.radioId]), [[5000, "agent", "r1"]]);
  if (process.platform !== "win32") assert.equal(fs.statSync(h.pidFile).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(h.dir).filter(name => name.endsWith(".tmp")), []);
  await h.sup.stop();
  h.cleanup();
});

function leftoverFixture(entries, extra = {}) {
  const alive = new Set(entries.map(entry => entry.pid));
  const killed = [];
  let h;
  const full = () => entries.map(entry => ({ configDir: h.dir, port: 41500, ...entry }));
  h = harness({
    isAlive: async pid => alive.has(pid),
    describeProcess: async pid => {
      const entry = full().find(item => item.pid === pid);
      if (!entry) return CENTRAL_CMD;
      return entry.kind === "rigctld" ? rigctldCmd(entry.port) : agentCmd(h.dir, entry.radioId);
    },
    killPid: (pid, signal) => { killed.push([pid, signal]); setTimeout(() => alive.delete(pid), 60); },
    ...extra
  });
  fs.writeFileSync(h.pidFile, JSON.stringify({ version: 1, entries: full() }));
  return { ...h, alive, killed };
}

test("after SIGKILL of the central, the next central waits for old children and never opens a radio twice", async () => {
  const h = leftoverFixture([{ pid: 111, kind: "agent", radioId: "r1" }]);
  const started = h.sup.start();
  await sleep(10);
  assert.equal(h.forks.length, 0);
  await started;
  assert.deepEqual(h.killed, [[111, "SIGKILL"]]);
  assert.equal(h.alive.has(111), false);
  assert.equal(h.forks.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.map(entry => entry.pid), [5000]);
  await h.sup.stop();
  h.cleanup();
});

test("a leftover PID that is not ours is dropped and never killed", async () => {
  const h = leftoverFixture([{ pid: 222, kind: "agent", radioId: "r1" }], { describeProcess: async () => "C:\\Windows\\notepad.exe notes.txt" });
  await h.sup.start();
  assert.deepEqual(h.killed, []);
  assert.equal(h.forks.length, 1);
  assert.ok(!JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.some(entry => entry.pid === 222));
  await h.sup.stop();
  h.cleanup();
});

test("a leftover PID that cannot be checked is never killed and its radio stays offline", async () => {
  const h = leftoverFixture([{ pid: 333, kind: "agent", radioId: "r1" }], { describeProcess: async () => null });
  await h.sup.start();
  await sleep(80);
  assert.deepEqual(h.killed, []);
  assert.equal(h.forks.length, 0);
  assert.equal(h.sup.stateOf("r1"), "offline");
  await h.sup.stop();
  h.cleanup();
});

test("a dead leftover PID or a corrupt PID file does not block the start", async () => {
  const dead = leftoverFixture([{ pid: 444, kind: "rigctld", radioId: "r1" }], { isAlive: async () => false });
  await dead.sup.start();
  assert.equal(dead.forks.length, 1);
  await dead.sup.stop();
  dead.cleanup();
  const corrupt = harness();
  fs.writeFileSync(corrupt.pidFile, "{not json");
  await corrupt.sup.start();
  assert.equal(corrupt.forks.length, 1);
  await corrupt.sup.stop();
  corrupt.cleanup();
});

test("send only relays what it is given and refuses an offline radio", async () => {
  const h = harness();
  await h.sup.start();
  const message = { type: "stop", id: 7 };
  assert.equal(h.sup.send("r1", message), true);
  assert.equal(h.sup.send("nope", message), false);
  assert.deepEqual(h.forks[0].sent, [message]);
  h.forks[0].emit("exit", 1, null);
  assert.equal(h.sup.send("r1", message), false);
  assert.ok(h.forks[0].sent.every(item => item.type !== "tx-permit"));
  await h.sup.stop();
  h.cleanup();
});

test("the default process check only trusts exactly what the supervisor spawned", () => {
  const dir = "C:\\Users\\x\\cfg";
  const agent = { kind: "agent", radioId: "r1", configDir: dir, port: 41001 };
  const rig = { kind: "rigctld", radioId: "r1", configDir: dir, port: 41001 };
  assert.equal(central.ownsProcess(agentCmd(dir), agent, "win32"), true);
  assert.equal(central.ownsProcess(agentCmd(dir.toUpperCase().replace("USERS", "Users")), agent, "win32"), true);
  assert.equal(central.ownsProcess(agentCmd("C:/Users/x/cfg/"), agent, "win32"), true);
  assert.equal(central.ownsProcess(agentCmd(dir.toUpperCase()), agent, "linux"), false);
  assert.equal(central.ownsProcess("/usr/bin/rigctld -m 1 -r /dev/ttyUSB0 -T 127.0.0.1 -t 41001", rig, "linux"), true);
  assert.equal(central.ownsProcess(rigctldCmd(41001), rig, "win32"), true);
  const negatives = [
    [agentCmd("C:\\Users\\x\\other"), agent],
    [agentCmd(dir, "r2"), agent],
    [`node C:\\app\\remote-radio-agent.cjs --radio-id r1`, agent],
    [`notepad.exe C:\\app\\remote-radio-agent.cjs ${dir}`, agent],
    [`vim remote-radio-agent.cjs --radio-id r1 --config-dir ${dir}`, { ...agent, kind: "rigctld" }],
    [rigctldCmd(4532), rig],
    [rigctldCmd(41002), rig],
    ["rigctld -m 1051 -r COM7 -t 41001", rig],
    ["rigctld -m 1051 -r COM7 -T 0.0.0.0 -t 41001", rig],
    ["vim rigctld-notes.txt -T 127.0.0.1 -t 41001", rig],
    [rigctldCmd(41001), agent],
    [agentCmd(dir), rig],
    ["notepad.exe", agent], ["node server.js", rig], ["", agent], [null, rig], [agentCmd(dir), null], [agentCmd(dir), { kind: "agent", radioId: "r1" }]
  ];
  for (const [text, entry] of negatives) assert.equal(central.ownsProcess(text, entry, "win32"), false, String(text));
});

test("setConf is forwarded to the radio child and an invalid one rejects the radio", async () => {
  const h = harness({ radios: [{ ...radioList(["r1"])[0], setConf: "dtr_state=OFF,rts_state=OFF" }] });
  await h.sup.start();
  assert.equal(flag(h.forks[0].args, "--rigctld-set-conf"), "dtr_state=OFF,rts_state=OFF");
  assert.equal(parseRadioArgs(h.forks[0].args).rigctld.setConf, "dtr_state=OFF,rts_state=OFF");
  await h.sup.stop();
  h.cleanup();
  const asObject = harness({ radios: [{ ...radioList(["r1"])[0], setConf: { dtr_state: "OFF", rts_state: "OFF" } }] });
  await asObject.sup.start();
  assert.equal(flag(asObject.forks[0].args, "--rigctld-set-conf"), "dtr_state=OFF,rts_state=OFF");
  await asObject.sup.stop();
  asObject.cleanup();
  const plain = harness();
  await plain.sup.start();
  assert.ok(!plain.forks[0].args.includes("--rigctld-set-conf"));
  await plain.sup.stop();
  plain.cleanup();
  for (const bad of ["a=b c", "x;y", "evil=1", "-T 0.0.0.0", "dtr_state=OFF;calc", "dtr_state", "dtr_state=OFF,dtr_state=ON", "", { dtr_state: "O FF" }, { rts_state: ["OFF"] }, 5]) {
    assert.throws(() => central.createSupervisor({ radios: [{ ...radioList(["r1"])[0], setConf: bad }], configDir: os.tmpdir() }), /setConf/, JSON.stringify(bad));
  }
});

test("audioInput is forwarded as --audio-input only when set and an unsafe one rejects the radio", async () => {
  const withAudio = harness({ radios: [{ ...radioList(["r1"])[0], audioInput: "USB Audio CODEC" }] });
  await withAudio.sup.start();
  assert.equal(flag(withAudio.forks[0].args, "--audio-input"), "USB Audio CODEC");
  assert.equal(parseRadioArgs(withAudio.forks[0].args).audioInput, "USB Audio CODEC");
  await withAudio.sup.stop();
  withAudio.cleanup();
  const plain = harness();
  await plain.sup.start();
  assert.ok(!plain.forks[0].args.includes("--audio-input"));
  await plain.sup.stop();
  plain.cleanup();
  for (const bad of ["", 'a"b', "a\nb", "x".repeat(129), 5]) {
    assert.throws(() => central.createSupervisor({ radios: [{ ...radioList(["r1"])[0], audioInput: bad }], configDir: os.tmpdir() }), /Radio r1: dispositivo de audio/, JSON.stringify(bad));
  }
  assert.doesNotThrow(() => central.createSupervisor({ radios: [{ id: "r1", external: "127.0.0.1:4532", audioInput: "Mic" }], configDir: os.tmpdir() }));
});

test("an orphaned rigctld is recorded, killed after verification and before the radio restarts", async () => {
  const alive = new Set([9001]);
  const killed = [];
  let h;
  h = harness({
    isAlive: async pid => alive.has(pid) || (pid >= 5000 && pid < 5100),
    describeProcess: async pid => (pid === 9001 ? rigctldCmd(41001) : pid >= 5000 ? agentCmd(h.dir) : CENTRAL_CMD),
    killPid: (pid, signal) => { killed.push({ pid, signal, forks: h.forks.length }); setTimeout(() => alive.delete(pid), 20); }
  });
  await h.sup.start();
  h.forks[0].say({ type: "rigctld", pid: 9001 });
  h.forks[0].say({ type: "rigctld", pid: "9; calc" });
  assert.deepEqual(JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.map(entry => [entry.pid, entry.kind, entry.radioId]), [[5000, "agent", "r1"], [9001, "rigctld", "r1"]]);
  h.forks[0].emit("exit", null, "SIGKILL");
  assert.ok(await until(() => h.forks.length === 2));
  assert.deepEqual(killed, [{ pid: 9001, signal: "SIGKILL", forks: 1 }]);
  assert.ok(!JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.some(entry => entry.pid === 9001));
  await h.sup.stop();
  h.cleanup();
});

test("a recorded rigctld PID that is not ours is dropped, and stop clears the rigctld of a stopped agent", async () => {
  const alive = new Set([9002, 9003]);
  const killed = [];
  const h = harness({
    isAlive: async pid => alive.has(pid),
    describeProcess: async pid => (pid === 9002 ? "C:\\Windows\\notepad.exe" : pid === 9003 ? rigctldCmd(41002) : CENTRAL_CMD),
    killPid: (pid, signal) => { killed.push([pid, signal]); alive.delete(pid); }
  });
  await h.sup.start();
  h.forks[0].say({ type: "rigctld", pid: 9002 });
  h.forks[0].emit("exit", 1, null);
  assert.ok(await until(() => h.forks.length === 2));
  assert.deepEqual(killed, []);
  h.forks[1].say({ type: "rigctld", pid: 9003 });
  await h.sup.stop();
  assert.deepEqual(killed, [[9003, "SIGKILL"]]);
  assert.equal(JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.length, 0);
  h.cleanup();
});

test("stop waits for the agent's reply, so a slow but answering agent is not killed", async () => {
  const h = harness({ stopGraceMs: 600, stopExitMs: 200 });
  await h.sup.start();
  h.forks[0].replyAfterMs = 400;
  await h.sup.stop();
  assert.deepEqual(h.forks[0].killed, []);
  assert.equal(h.forks[0].connected, false);
  h.cleanup();
});

test("stop kills an agent that never replies once the stop limit has passed", async () => {
  const h = harness({ stopGraceMs: 300 });
  await h.sup.start();
  h.forks[0].replyAfterMs = null;
  h.forks[0].exitOnDisconnect = false;
  const began = Date.now();
  await h.sup.stop();
  const took = Date.now() - began;
  assert.deepEqual(h.forks[0].killed, ["SIGKILL"]);
  assert.ok(took >= 280 && took < 1500, `took ${took} ms`);
  h.cleanup();
});

test("a hung-looking agent is not killed by the watchdog while it is stopping", async () => {
  const h = harness({ stopGraceMs: 400, hungMs: 60, startupMs: 60 });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "rx" });
  h.forks[0].replyAfterMs = 250;
  await h.sup.stop();
  assert.deepEqual(h.forks[0].killed, []);
  h.cleanup();
});

test("the production stop limit is 6 s, longer than the agent's 5 s stop and RX confirmation", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-central.cjs"), "utf8");
  assert.match(source, /stopGraceMs = 6000\b/);
});

test("the default process lookup parses Windows, Linux and macOS output without touching real processes", async () => {
  const calls = [];
  const agent = { kind: "agent", radioId: "r1", configDir: "C:\\cfg", port: 41001 };
  const rig = { kind: "rigctld", radioId: "r1", configDir: "C:\\cfg", port: 41001 };
  const win = central.createDescribeProcess({
    platform: "win32",
    exec: async (file, args) => { calls.push([file, args]); return '{"CommandLine":"\\"C:\\\\node.exe\\" C:\\\\app\\\\remote-radio-agent.cjs --radio-id r1 --config-dir C:\\\\cfg"}'; }
  });
  const text = await win(4321);
  assert.equal(central.ownsProcess(text, agent, "win32"), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], `${process.env.SystemRoot || "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`);
  assert.ok(Array.isArray(calls[0][1]) && calls[0][1].includes("-NoProfile"));
  assert.equal(calls[0][1].filter(arg => arg.includes("4321")).length, 1);
  assert.match(calls[0][1].join(" "), /Get-CimInstance Win32_Process -Filter "ProcessId=4321"/);
  for (const output of [null, "", "not json", '{"CommandLine":null}', "{}"]) {
    assert.equal(await central.createDescribeProcess({ platform: "win32", exec: async () => output })(4321), null);
  }
  const linuxFiles = [];
  const linux = central.createDescribeProcess({
    platform: "linux",
    readFile: file => { linuxFiles.push(file); return "/usr/bin/rigctld\x00-m\x001051\x00-r\x00/dev/ttyUSB0\x00-T\x00127.0.0.1\x00-t\x0041001\x00"; }
  });
  const linuxText = await linux(777);
  assert.equal(linuxText, "/usr/bin/rigctld -m 1051 -r /dev/ttyUSB0 -T 127.0.0.1 -t 41001");
  assert.deepEqual(linuxFiles, ["/proc/777/cmdline"]);
  assert.equal(central.ownsProcess(linuxText, rig, "linux"), true);
  assert.equal(await central.createDescribeProcess({ platform: "linux", readFile: () => { throw new Error("gone"); } })(777), null);
  const macCalls = [];
  const mac = central.createDescribeProcess({ platform: "darwin", exec: async (file, args) => { macCalls.push([file, args]); return "/opt/homebrew/bin/node /Users/x/app/remote-radio-agent.cjs --radio-id r1 --config-dir /Users/x/cfg"; } });
  assert.equal(central.ownsProcess(await mac(88), { ...agent, configDir: "/Users/x/cfg" }, "darwin"), true);
  assert.deepEqual(macCalls, [["ps", ["-p", "88", "-o", "command="]]]);
});

test("the process lookup only accepts a validated integer PID and never runs a command for anything else", async () => {
  let executed = 0;
  const describe = central.createDescribeProcess({ platform: "win32", exec: async () => { executed += 1; return "{}"; }, readFile: () => { executed += 1; return ""; } });
  for (const pid of ["123", "1; calc", "123 & calc", 1.5, -4, 0, 1, NaN, Infinity, null, undefined, {}, [4], 2 ** 60]) assert.equal(await describe(pid), null, String(pid));
  assert.equal(executed, 0);
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-central.cjs"), "utf8");
  assert.match(source, /childProcess\.execFile\(file, args, \{[^}]*shell: false/);
  assert.doesNotMatch(source, /childProcess\.exec\(|shell: true/);
});

test("a legacy rigctld, another config dir, another radio id or any other process is never killed from the PID file", async () => {
  const cases = [
    [{ pid: 701, kind: "rigctld", radioId: "r1", port: 41500 }, () => rigctldCmd(4532)],
    [{ pid: 702, kind: "rigctld", radioId: "r1", port: 41500 }, () => rigctldCmd(41999)],
    [{ pid: 703, kind: "agent", radioId: "r1" }, () => agentCmd(path.join(os.tmpdir(), "another-config-dir"))],
    [{ pid: 704, kind: "agent", radioId: "r1" }, dir => agentCmd(dir, "r2")],
    [{ pid: 705, kind: "agent", radioId: "r1" }, () => "C:\\Program Files\\Editor\\editor.exe C:\\app\\remote-radio-agent.cjs"],
    [{ pid: 706, kind: "rigctld", radioId: "r1", port: 41500 }, () => "vim rigctld.log -T 127.0.0.1 -t 41500"]
  ];
  for (const [entry, command] of cases) {
    const logs = [];
    let dirOf;
    const h = leftoverFixture([entry], { describeProcess: async pid => (pid === entry.pid ? command(dirOf) : CENTRAL_CMD), log: line => logs.push(line) });
    dirOf = h.dir;
    await h.sup.start();
    assert.deepEqual(h.killed, [], String(entry.pid));
    assert.equal(h.forks.length, 1, String(entry.pid));
    assert.ok(!JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.some(item => item.pid === entry.pid));
    assert.ok(logs.some(line => /no es el que se lanzó|no se toca/.test(line)), logs.join("|"));
    await h.sup.stop();
    h.cleanup();
  }
});

test("the process is checked again right before every kill", async () => {
  for (const kind of ["agent", "rigctld"]) {
    let h;
    let calls = 0;
    h = leftoverFixture([{ pid: 801, kind, radioId: "r1" }], {
      describeProcess: async pid => {
        if (pid !== 801) return CENTRAL_CMD;
        calls += 1;
        if (calls >= 2) return "C:\\Windows\\notepad.exe";
        return kind === "rigctld" ? rigctldCmd(41500) : agentCmd(h.dir);
      },
      leftoverGraceMs: 30
    });
    await h.sup.start();
    assert.ok(calls >= 2, kind);
    assert.deepEqual(h.killed, [], kind);
    assert.equal(h.forks.length, 1, kind);
    await h.sup.stop();
    h.cleanup();
  }
});

test("a second supervisor refuses while the first one is alive and touches nothing", async () => {
  const first = harness({ describeProcess: async () => CENTRAL_CMD });
  await first.sup.start();
  const lock = path.join(first.dir, "remote-central.lock");
  assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).pid, process.pid);
  const before = fs.readFileSync(first.pidFile, "utf8");
  const second = harness({ configDir: first.dir, describeProcess: async () => CENTRAL_CMD });
  await assert.rejects(second.sup.start(), /ya está en marcha/);
  assert.equal(second.forks.length, 0);
  assert.equal(fs.readFileSync(first.pidFile, "utf8"), before);
  await second.sup.stop();
  assert.ok(fs.existsSync(lock));
  await first.sup.stop();
  assert.equal(fs.existsSync(lock), false);
  first.cleanup();
  fs.rmSync(second.dir, { recursive: true, force: true });
});

test("a stale supervisor lock is replaced and the lock is removed on stop", async () => {
  for (const [pid, command] of [[2 ** 31 - 2, CENTRAL_CMD], [process.pid, "C:\\Windows\\notepad.exe"]]) {
    const h = harness({ describeProcess: async () => command, isAlive: async p => p === process.pid });
    fs.writeFileSync(path.join(h.dir, "remote-central.lock"), JSON.stringify({ pid, configDir: h.dir, commandLine: CENTRAL_CMD }));
    await h.sup.start();
    assert.equal(h.forks.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, "remote-central.lock"), "utf8")).pid, process.pid);
    await h.sup.stop();
    assert.equal(fs.existsSync(path.join(h.dir, "remote-central.lock")), false);
    h.cleanup();
  }
});

test("radios with an invalid port, model or baud rate are rejected up front", () => {
  const base = radioList(["r1"])[0];
  for (const bad of [{ path: "notepad.exe" }, { path: "COM7; calc" }, { path: "/etc/passwd" }, { model: 0 }, { model: -3 }, { model: 1.5 }, { model: "1051" }, { baud: 12345 }, { baud: "9600" }, { baud: -1 }]) {
    assert.throws(() => central.createSupervisor({ radios: [{ ...base, ...bad }], configDir: os.tmpdir() }), /Radio r1/, JSON.stringify(bad));
  }
  for (const good of [{ path: "/dev/ttyUSB0" }, { path: "/dev/serial/by-id/usb-Icom_IC-7300-if00" }, { baud: 115200 }, { baud: undefined }]) {
    assert.doesNotThrow(() => central.createSupervisor({ radios: [{ ...base, ...good }], configDir: os.tmpdir() }));
  }
});

test("external radios are validated like serial ones, never both, and never duplicated", () => {
  const make = radios => central.createSupervisor({ radios, configDir: os.tmpdir() });
  assert.doesNotThrow(() => make([{ id: "r1", external: "127.0.0.1:4532" }, { id: "r2", external: "192.168.1.20:4533" }]));
  assert.doesNotThrow(() => make([{ id: "r1", external: "localhost:4532" }, ...radioList(["r2"])]));
  for (const bad of ["bad host:4532", "[::1]:4532", "127.0.0.1:0", "127.0.0.1:70000", "127.0.0.1", "", 5, null, "8.8.8.8:4532", "wfview.local:4533"]) {
    assert.throws(() => make([{ id: "r1", external: bad }]), /Radio r1/, String(bad));
  }
  for (const mixed of [{ model: 1051 }, { path: "COM7" }, { baud: 19200 }, { setConf: "dtr_state=OFF" }]) {
    assert.throws(() => make([{ id: "r1", external: "127.0.0.1:4532", ...mixed }]), /Radio r1/, JSON.stringify(mixed));
  }
  assert.throws(() => make([{ id: "r1", external: "127.0.0.1:4532" }, { id: "r2", external: "127.0.0.1:4532" }]), /r2|r1/);
});

test("an external radio gets no port, no rigctld arguments, no PID entry and is never killed", async () => {
  const killed = [];
  let picked = 0;
  const h = harness({
    radios: [{ id: "r1", external: "127.0.0.1:4532" }, ...radioList(["r2"])],
    pickFreePort: async () => { picked += 1; return 41000 + picked; },
    isAlive: async pid => pid === 9100 || (pid >= 5000 && pid < 5100),
    describeProcess: async pid => (pid >= 5000 ? agentCmd(h.dir, "r1") : rigctldCmd(4532)),
    killPid: (pid, signal) => killed.push([pid, signal])
  });
  await h.sup.start();
  assert.equal(picked, 1);
  const [external, serial] = h.forks;
  assert.equal(flag(external.args, "--rigctld-external"), "127.0.0.1:4532");
  for (const name of ["--rigctld-port", "--rigctld-model", "--rigctld-device", "--rigctld-baud"]) assert.ok(!external.args.includes(name), name);
  assert.ok(serial.args.includes("--rigctld-port") && !serial.args.includes("--rigctld-external"));
  const parsed = parseRadioArgs(external.args);
  assert.equal(parsed.rigctld, null);
  assert.equal(parsed.rigctldPort, 4532);
  external.say({ type: "rigctld", pid: 9100 });
  external.emit("exit", null, "SIGKILL");
  assert.ok(await until(() => h.forks.length === 3));
  await h.sup.stop();
  assert.ok(!killed.some(([pid]) => pid === 9100));
  assert.ok(!JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries.some(entry => entry.kind === "rigctld" && entry.radioId === "r1"));
  h.cleanup();
});

test("the hung-child kill releases the PTT out of process first", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-central.cjs"), "utf8");
  assert.match(source, /The PTT is released out of process once per hang, then the agent is killed whatever the result\./);
});

// Real child processes, but only a fake that speaks IPC: no rigctld, no serial port, no radio.
function realFork(mode, env = {}) {
  return (file, args, options) => childProcess.fork(path.join(__dirname, "helpers", "fake-radio-child.cjs"), [], { ...options, env: { ...process.env, FAKE_MODE: mode, ...env } });
}
const exists = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("real child process: reports state, and stop leaves no process behind", async () => {
  const h = harness({ fork: realFork("ok"), pickFreePort: central.pickFreePort, stopGraceMs: 3000 });
  await h.sup.start();
  assert.ok(await until(() => h.sup.stateOf("r1") === "rx", 4000));
  const pid = JSON.parse(fs.readFileSync(h.pidFile, "utf8")).entries[0].pid;
  assert.ok(exists(pid));
  await h.sup.stop();
  assert.equal(exists(pid), false);
  h.cleanup();
});

test("real child process: a hung child is killed and a crashed one is restarted", async () => {
  const hung = harness({ fork: realFork("hang"), pickFreePort: central.pickFreePort, backoffMinMs: 5000, backoffMaxMs: 5000 });
  await hung.sup.start();
  const pid = JSON.parse(fs.readFileSync(hung.pidFile, "utf8")).entries[0].pid;
  assert.ok(await until(() => hung.sup.stateOf("r1") === "offline", 30_000));
  assert.ok(await until(() => !exists(pid), 30_000));
  await hung.sup.stop();
  hung.cleanup();
  const crash = harness({ fork: realFork("crash"), pickFreePort: central.pickFreePort });
  const seen = [];
  crash.sup.onState((id, state) => seen.push(state));
  await crash.sup.start();
  assert.ok(await until(() => seen.filter(state => state === "offline").length >= 2, 30_000));
  await crash.sup.stop();
  crash.cleanup();
});

test("agent release reasons reach the station log and lines that look like secrets do not", async () => {
  const lines = [];
  const h = harness({ log: line => lines.push(line) });
  await h.sup.start();
  h.forks[0].say({ type: "log", line: "tx-audio-timeout" });
  h.forks[0].say({ type: "log", line: "PTT off: sin latido" });
  h.forks[0].say({ type: "log", line: "Authorization: Bearer abc123" });
  h.forks[0].say({ type: "log", line: "invitation token=xyz" });
  h.forks[0].say({ type: "log", line: { token: "xyz" } });
  assert.deepEqual(lines, ["[agent r1] tx-audio-timeout", "[agent r1] PTT off: sin latido"]);
  await h.sup.stop();
  h.cleanup();
});

test("an idle agent in RX may stay silent for 3 s without being restarted", async () => {
  const h = harness();
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "rx", ptt: false, agentTx: false });
  await new Promise(resolve => setTimeout(resolve, 3000));
  assert.equal(h.sup.stateOf("r1"), "rx");
  assert.deepEqual(h.forks[0].killed, []);
  assert.equal(h.forks.length, 1);
  await h.sup.stop();
  h.cleanup();
});

test("any order sent to a child drops idleRx at once: silent after a ptt order, killed after hungMs with the PTT released", async () => {
  const released = [];
  const h = harness({ hungMs: 300, idleHungMs: 5000, backoffMinMs: 5000, backoffMaxMs: 5000, releasePtt: async () => { released.push(true); return true; }, radios: [{ id: "r1", external: "127.0.0.1:4540" }] });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "rx", ptt: false, agentTx: false });
  assert.ok(h.sup.send("r1", { type: "cmd", id: "c1", cmd: "ptt", value: true }));
  assert.ok(await until(() => h.forks[0].killed.length === 1, 2000));
  assert.deepEqual(h.forks[0].killed, ["SIGKILL"]);
  assert.equal(released.length, 1);
  await h.sup.stop();
  h.cleanup();
});

test("a stale idle-RX state arriving right after an order does not restore the idle allowance", async () => {
  const released = [];
  const h = harness({ hungMs: 300, idleHungMs: 5000, backoffMinMs: 5000, backoffMaxMs: 5000, releasePtt: async () => { released.push(true); return true; }, radios: [{ id: "r1", external: "127.0.0.1:4540" }] });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "rx", ptt: false, agentTx: false });
  assert.ok(h.sup.send("r1", { type: "cmd", id: "c1", cmd: "ptt", value: true }));
  h.forks[0].say({ type: "state", state: "rx", ptt: false, agentTx: false });
  assert.ok(await until(() => h.forks[0].killed.length === 1, 2000), "still judged with hungMs, not the idle limit");
  assert.equal(released.length, 1);
  await h.sup.stop();
  h.cleanup();
});

test("a keyed agent silent past hungMs is still killed, after the PTT release", async () => {
  const released = [];
  const h = harness({ hungMs: 300, idleHungMs: 5000, backoffMinMs: 5000, backoffMaxMs: 5000, releasePtt: async () => { released.push(true); return true; }, radios: [{ id: "r1", external: "127.0.0.1:4540" }] });
  await h.sup.start();
  h.forks[0].say({ type: "state", state: "tx", ptt: true, agentTx: true });
  assert.ok(await until(() => h.sup.stateOf("r1") === "offline", 2000));
  assert.ok(await until(() => h.forks[0].killed.length === 1, 2000));
  assert.deepEqual(h.forks[0].killed, ["SIGKILL"]);
  assert.equal(released.length, 1);
  await h.sup.stop();
  h.cleanup();
});
