"use strict";
// Phase 1 end to end: real agents and real desktop clients, each in its own process, simulated radios, TLS on
// 127.0.0.1. Nothing here transmits: the agents run in v2 mode, where TX is always off.
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { install } = require("./helpers/remote-v2.cjs");
const { generate } = require("../remote-tls.cjs");

const AGENT = path.join(__dirname, "helpers", "remote-v2-agent-process.cjs");
const CLIENT = path.join(__dirname, "helpers", "remote-v2-client-process.cjs");

// A child process driven over IPC. Everything it prints is kept to look for secrets afterwards.
function spawn(file, output) {
  const child = childProcess.fork(file, [], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  child.stdout.on("data", chunk => output.push(chunk.toString()));
  child.stderr.on("data", chunk => output.push(chunk.toString()));
  let next = 0;
  const waiting = new Map();
  child.on("message", ({ id, ok, value }) => {
    const entry = waiting.get(id);
    waiting.delete(id);
    if (ok) entry.resolve(value); else entry.reject(Object.assign(new Error(value.message), { code: value.code }));
  });
  let exited = false;
  child.on("exit", () => { exited = true; for (const entry of waiting.values()) entry.reject(new Error("process exited")); waiting.clear(); });
  return {
    child,
    call(cmd, args) {
      next += 1;
      const id = next;
      return new Promise((resolve, reject) => {
        if (exited || child.killed) { reject(new Error("process exited")); return; }
        waiting.set(id, { resolve, reject });
        child.send({ id, cmd, args }, error => { if (error) { waiting.delete(id); reject(error); } });
      });
    }
  };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, timeout = 5000) {
  const until = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > until) throw new Error("timed out");
    await sleep(10);
  }
}

// A plain TCP relay: the address clients enrolled with. Closing it and putting an impostor there is the IP change.
function relay(target) {
  const sockets = new Set();
  const server = net.createServer(socket => {
    const upstream = net.connect(target, "127.0.0.1");
    for (const item of [socket, upstream]) { sockets.add(item); item.on("close", () => sockets.delete(item)); item.on("error", () => {}); }
    socket.pipe(upstream).pipe(socket);
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve({
    port: server.address().port,
    close: () => new Promise(done => { for (const item of sockets) item.destroy(); server.close(() => done()); })
  })));
}

// Another TLS key on the old address. It counts every application byte a client sends after the handshake.
function impostor(port) {
  const { key, cert } = generate({ ips: ["127.0.0.1"] });
  const state = { bytes: 0, connections: 0 };
  const server = tls.createServer({ key, cert }, socket => {
    socket.on("data", chunk => { state.bytes += chunk.length; });
    socket.on("error", () => {});
  });
  server.on("connection", () => { state.connections += 1; });
  server.on("tlsClientError", () => {});
  return new Promise(resolve => server.listen(port, "127.0.0.1", () => resolve({
    state,
    close: () => new Promise(done => server.close(() => done()))
  })));
}

test("phase 1 end to end: two agents, two operators, three clients, revocation and an address change", { timeout: 60_000 }, async t => {
  const output = [];
  const secrets = [];
  const dirs = [];
  const processes = [];
  const closers = [];
  t.after(async () => {
    for (const close of closers) await close().catch(() => {});
    for (const proc of processes) { try { await proc.call("exit"); } catch { /* already gone */ } }
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  // ---- 1. Activation: two agents, each already activated in v2 mode with its own station and radio ----
  const startAgent = async () => {
    const proc = spawn(AGENT, output);
    processes.push(proc);
    const dir = install();
    dirs.push(dir);
    return { proc, ...(await proc.call("start", { dir })) };
  };
  const a = await startAgent();
  const b = await startAgent();
  assert.notEqual(a.agentId, b.agentId);

  const opOneA = await a.proc.call("operator", { callsign: "EA5OP1" });
  const opTwoA = await a.proc.call("operator", { callsign: "EA5OP2" });
  const opOneB = await b.proc.call("operator", { callsign: "EA5OP1" });
  await a.proc.call("permit", { operatorId: opOneA });
  await b.proc.call("permit", { operatorId: opOneB });
  // The second operator is enrolled on A but has no permission there.

  // Client B is reached through a relay: its address will change later.
  const oldAddress = await relay(b.port);
  closers.push(oldAddress.close);

  const startClient = async label => {
    const proc = spawn(CLIENT, output);
    processes.push(proc);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-client-"));
    dirs.push(dir);
    await proc.call("start", { dir, label });
    return { proc, dir, label };
  };
  const one = await startClient("Client one");
  const two = await startClient("Client two");
  const three = await startClient("Client three");

  // The owner reads the number on the client and confirms it on the agent; the code never leaves the link.
  async function enrol(client, agent, operatorId, { port } = {}) {
    let link = await agent.proc.call("invite", { operatorId });
    if (port) link = link.replace(`&port=${agent.port}#`, `&port=${port}#`);
    secrets.push(/&code=([A-Za-z0-9_-]+)/.exec(link)[1]);
    const { number } = await client.proc.call("enroll", { link });
    const [pending] = (await agent.proc.call("pending")).filter(item => item.number === number);
    assert.ok(pending, "the agent shows the same number");
    await agent.proc.call("confirm", { inviteId: pending.inviteId, number });
    assert.deepEqual(await client.proc.call("enrollState", { agentId: agent.agentId }), { state: "active" });
  }
  await enrol(one, a, opOneA);
  await enrol(one, b, opOneB, { port: oldAddress.port });
  await enrol(two, a, opOneA);
  await enrol(three, a, opTwoA);

  const state = (client, agent) => client.proc.call("get", { agentId: agent.agentId, route: "/api/state" });
  assert.equal((await state(one, a)).status, 200);
  assert.equal((await state(one, b)).status, 200);
  assert.equal((await state(two, a)).status, 200);
  assert.equal((await state(three, a)).status, 403, "an operator without permission sees nothing");
  assert.equal((await state(two, b)).status, 404, "a client only reaches the stations it enrolled with");

  // ---- 2. Revoking a client cuts every access it has in less than one second; the others keep working ----
  assert.equal((await two.proc.call("events", { agentId: a.agentId })).status, 200);
  assert.equal((await one.proc.call("events", { agentId: a.agentId })).status, 200);
  await sleep(300);
  assert.equal((await two.proc.call("stream", { agentId: a.agentId })).closedAt, null, "the stream is open before the revocation");
  const clients = await a.proc.call("clients");
  const target = clients.find(client => client.label === "Client two");
  const revokedAt = Date.now();
  await a.proc.call("revoke", { clientId: target.id });
  const stream = await waitFor(async () => {
    const entry = await two.proc.call("stream", { agentId: a.agentId });
    return entry?.closedAt ? entry : null;
  }, 3000);
  // closedAt comes from another process: Date.now() can differ by a millisecond or two between processes on Windows.
  assert.ok(stream.closedAt >= revokedAt - 5 && stream.closedAt - revokedAt < 1000, `the stream closed after ${stream.closedAt - revokedAt} ms`);
  assert.notEqual((await state(two, a)).status, 200);
  assert.equal((await state(one, a)).status, 200);
  assert.equal((await one.proc.call("stream", { agentId: a.agentId })).closedAt, null, "the other client keeps its stream");

  // ---- 4. Address change: an impostor on the old address gets nothing; the corrected address works ----
  await oldAddress.close();
  closers.splice(closers.indexOf(oldAddress.close), 1);
  const fake = await impostor(oldAddress.port);
  closers.push(fake.close);
  const refused = await state(one, b);
  assert.equal(refused.status, 502);
  assert.ok(fake.state.connections >= 1, "the client did reach the impostor");
  assert.equal(fake.state.bytes, 0, "not one application byte reached the impostor");
  await one.proc.call("updateAddress", { agentId: b.agentId, host: "127.0.0.1", port: b.port });
  assert.equal((await state(one, b)).status, 200);
  assert.equal(fake.state.bytes, 0);

  // ---- 6. No code, local key, session or private key appears in output or in any file but the protected key files ----
  let sessions = 0;
  for (const client of [one, two, three]) {
    const values = await client.proc.call("secrets");
    sessions += values.length - 1;
    secrets.push(...values);
  }
  assert.ok(sessions >= 2, "the clients still enrolled have live sessions to look for");
  const keyFiles = [];
  for (const client of [one, two, three]) {
    const keysDir = path.join(client.dir, "keys");
    if (process.platform !== "win32") assert.equal(fs.statSync(keysDir).mode & 0o777, 0o700);
    for (const name of fs.readdirSync(keysDir)) {
      const file = path.join(keysDir, name);
      if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600, `${name} is private`);
      keyFiles.push(file);
      secrets.push(fs.readFileSync(file, "utf8").replace(/-----[A-Z ]+-----|\s/g, "").slice(0, 64));
    }
  }
  assert.ok(keyFiles.length >= 4);
  const files = [];
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) walk(file); else if (!keyFiles.includes(file)) files.push(file);
    }
  };
  for (const dir of dirs) walk(dir);
  const haystack = [output.join(""), ...files.map(file => fs.readFileSync(file, "latin1"))].join("\n");
  for (const secret of secrets) assert.ok(secret.length >= 16 && !haystack.includes(secret), "a secret leaked into a log or a file");
});

test("two windows of one client: one cannot hold the other's PTT, and a killed client releases it within 1.6 s", { timeout: 60_000 }, async t => {
  // The internal TX gate is opened only here, with a simulated radio: in normal use phase 1 never transmits.
  const output = [];
  const dirs = [];
  const processes = [];
  t.after(async () => {
    for (const proc of processes) { try { await proc.call("exit"); } catch { /* gone */ } proc.child.kill("SIGKILL"); }
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  });
  const agentProc = spawn(AGENT, output);
  processes.push(agentProc);
  const dir = install();
  dirs.push(dir);
  const agent = await agentProc.call("start", { dir, txTest: true });
  const operatorId = await agentProc.call("operator", { callsign: "EA5PTT" });
  await agentProc.call("permit", { operatorId, transmit: true });

  const clientProc = spawn(CLIENT, output);
  processes.push(clientProc);
  const clientDir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-client-"));
  dirs.push(clientDir);
  await clientProc.call("start", { dir: clientDir, label: "PTT client" });
  const link = await agentProc.call("invite", { operatorId });
  const { number } = await clientProc.call("enroll", { link });
  const [pending] = await agentProc.call("pending");
  await agentProc.call("confirm", { inviteId: pending.inviteId, number });
  assert.deepEqual(await clientProc.call("enrollState", { agentId: agent.agentId }), { state: "active" });

  const W1 = "11111111111111111111111111111111";
  const W2 = "22222222222222222222222222222222";
  const ptt = (window, value, press = 1) => clientProc.call("post", { agentId: agent.agentId, route: "/api/cmd", body: { cmd: "ptt", value, window, press } });
  assert.equal((await ptt(W1, true)).status, 200);
  await clientProc.call("beat", { agentId: agent.agentId, body: { window: W1, press: 1 } });
  await waitFor(async () => (await agentProc.call("rigPtt")) === 1);
  assert.equal((await ptt(W2, true)).status, 409, "the second window cannot start a press while the first holds PTT");
  await sleep(1300);
  assert.equal(await agentProc.call("rigPtt"), 1, "the first window's heartbeats keep its press");
  // Only the other window keeps beating: it does not keep the first window's PTT.
  await clientProc.call("beat", { agentId: agent.agentId, body: { window: W2, press: 1 } });
  const switchedAt = Date.now();
  await waitFor(async () => (await agentProc.call("rigPtt")) === 0, 3000);
  assert.ok(Date.now() - switchedAt <= 1600, "the press ended without its own window's heartbeats");

  // A stop is accepted from any window.
  assert.equal((await ptt(W1, true, 2)).status, 200);
  await clientProc.call("beat", { agentId: agent.agentId, body: { window: W1, press: 2 } });
  await waitFor(async () => (await agentProc.call("rigPtt")) === 1);
  assert.equal((await ptt(W2, false, 2)).status, 200);
  await waitFor(async () => (await agentProc.call("rigPtt")) === 0);

  // A desktop client that dies with PTT on: the agent's 1 s heartbeat watchdog releases it.
  assert.equal((await ptt(W1, true, 3)).status, 200);
  await clientProc.call("beat", { agentId: agent.agentId, body: { window: W1, press: 3 } });
  await waitFor(async () => (await agentProc.call("rigPtt")) === 1);
  clientProc.child.kill("SIGKILL");
  const killedAt = Date.now();
  await waitFor(async () => (await agentProc.call("rigPtt")) === 0, 3000);
  const released = Date.now() - killedAt;
  assert.ok(released <= 1600, `PTT released after ${released} ms`);
});

test("killing the agent while it writes leaves the old or the new access file, complete", { timeout: 60_000 }, async t => {
  const output = [];
  const dir = install();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (let round = 0; round < 5; round += 1) {
    const proc = spawn(AGENT, output);
    await proc.call("start", { dir });
    const operatorId = (await proc.call("operator", { callsign: `EA5W${round}` }));
    await proc.call("churn", { operatorId });
    await sleep(30 + Math.floor(Math.random() * 120));
    proc.child.kill("SIGKILL");
    await new Promise(resolve => proc.child.once("exit", resolve));
    const text = fs.readFileSync(path.join(dir, "remote-access.json"), "utf8");
    assert.doesNotThrow(() => JSON.parse(text), `round ${round}: the access file is complete`);
    // A file that loads is one the agent wrote whole: the next round starts from it.
  }
  const last = spawn(AGENT, output);
  t.after(async () => { try { await last.call("exit"); } catch { /* gone */ } });
  const started = await last.call("start", { dir });
  assert.ok(started.port > 0, "the agent starts again from the file left by the killed one");
});

test("killing the agent while it writes the admin file leaves it complete, with the PIN still valid", { timeout: 60_000 }, async t => {
  const admin = require("../remote-admin.cjs");
  const output = [];
  const dir = install();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pin = "correct horse 42";
  for (let round = 0; round < 5; round += 1) {
    const proc = spawn(AGENT, output);
    await proc.call("churnAdmin", { dir, pin });
    await sleep(60 + Math.floor(Math.random() * 200));
    proc.child.kill("SIGKILL");
    await new Promise(resolve => proc.child.once("exit", resolve));
    const text = fs.readFileSync(path.join(dir, admin.ADMIN_FILE), "utf8");
    assert.doesNotThrow(() => JSON.parse(text), `round ${round}: the admin file is complete`);
    assert.equal(await admin.verifyPin(dir, pin, Date.now), true, `round ${round}: the PIN still opens the page`);
  }
  assert.ok(!output.join("").includes(pin), "the PIN never reaches the output");
});

test("after the agent restarts, the desktop client drops the refused session and opens a new one", { timeout: 60_000 }, async t => {
  // Sessions live only in the agent's memory. The first request after a restart gets 401; the next one works.
  const output = [];
  const dir = install();
  const clientDir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-client-"));
  const agentProc = spawn(AGENT, output);
  const clientProc = spawn(CLIENT, output);
  t.after(async () => {
    for (const proc of [agentProc, clientProc]) { try { await proc.call("exit"); } catch { /* gone */ } proc.child.kill("SIGKILL"); }
    for (const item of [dir, clientDir]) fs.rmSync(item, { recursive: true, force: true });
  });
  const agent = await agentProc.call("start", { dir });
  const operatorId = await agentProc.call("operator", { callsign: "EA5RST" });
  await agentProc.call("permit", { operatorId });
  await clientProc.call("start", { dir: clientDir, label: "Restart client" });
  const { number } = await clientProc.call("enroll", { link: await agentProc.call("invite", { operatorId }) });
  const [pending] = await agentProc.call("pending");
  await agentProc.call("confirm", { inviteId: pending.inviteId, number });
  assert.deepEqual(await clientProc.call("enrollState", { agentId: agent.agentId }), { state: "active" });
  const state = () => clientProc.call("get", { agentId: agent.agentId, route: "/api/state" });
  assert.equal((await state()).status, 200);

  await agentProc.call("stop");
  await agentProc.call("start", { dir, listen: agent.port });
  assert.equal((await state()).status, 401, "the old session is refused by the restarted agent");
  assert.equal((await state()).status, 200, "the client opened a new session without a restart of its own");
});
