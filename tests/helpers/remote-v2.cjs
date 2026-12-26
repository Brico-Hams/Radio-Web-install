"use strict";
// Starts a v2 agent on 127.0.0.1 (through the test-only `interfaces` option) next to a simulated radio, in a temporary
// folder, with enrolled clients. Every connection checks the agent's public key before sending any application data.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { createRemoteAgent } = require("../../remote-agent.cjs");
const { initAccessStore } = require("../../remote-access.cjs");
const { sessionMessage } = require("../../remote-auth.cjs");
const { ensureStable, spkiPin } = require("../../remote-tls.cjs");
const { connectWs } = require("../ws-client.cjs");
const { scaled } = require("./time-scale.cjs");

const LAN_NAME = "test-lan";
const WINDOW = "0123456789abcdef0123456789abcdef";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, timeout = 5000) {
  const end = Date.now() + scaled(timeout);
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(5);
  }
  assert.fail("waitFor timed out");
}

const loopback = (cidr = "127.0.0.1/8") => ({
  [LAN_NAME]: [{ address: cidr.split("/")[0], family: "IPv4", internal: true, cidr }]
});

const CAPS_LINES = [
  "Caps dump for model:\t1",
  "Model name:\t\tFTX-1",
  "Mfg name:\t\tYaesu",
  "Get level: AF(0..1/0.01) RF(0..1/0.01) SQL(0..1/0.01) RFPOWER(0..1/0.01) PREAMP(10,20) ATT(12) AGC(0..5/1) STRENGTH(-54..60/1)",
  "Set level: AF(0..1/0.01) RF(0..1/0.01) RFPOWER(0..1/0.01) PREAMP(10,20) ATT(12) AGC(0..5/1)",
  "Get functions: FAGC NB COMP VOX TUNER",
  "Set functions: FAGC NB NR TUNER",
  "VFO Ops:\t\tCPY XCHG TUNE"
];

// Copy of the one in tests/remote-agent.test.cjs, plus raw CAT (`W`) and `hold`, which pauses the reply to a line.
async function fakeRigctld() {
  const rig = {
    freq: 14074000, mode: "USB", passband: 2400, ptt: 0, failFreq: false, log: [], sockets: new Set(),
    levels: { AF: 0.5, RF: 1, RFPOWER: 0.4, PREAMP: 0, ATT: 0, AGC: 2 }, funcs: { NB: 0, NR: 0, TUNER: 0 }, noCaps: false,
    vfoName: "VFOA", connections: 0, holds: [], pttReply: null, stuckPtt: false, delays: { t: 0, TX: 0 }, errors: { t: null }, nth: [],
    raw: {
      AC: "AC100;", PC: "PC2010;", TX: "TX0;", VS: "VS0;", FT: "FT0;", ST: "ST0;", RI0: "RI00000000;", RM3: "RM3000000;", RM4: "RM4000000;", RM5: "RM5000000;",
      RM6: "RM6000000;", RM7: "RM7000000;", RM8: "RM8201000;"
    }
  };
  // Delays the reply to the nth line (1-based, counted from now) that matches `pattern` by `ms`.
  rig.holdNth = (pattern, n, ms) => { rig.nth.push({ pattern, n, ms, seen: 0 }); };
  // Resolves `seen` when a matching line arrives; its reply waits for release().
  rig.hold = pattern => {
    const hold = { pattern };
    hold.seen = new Promise(resolve => { hold.arrive = resolve; });
    hold.gate = new Promise(resolve => { hold.release = resolve; });
    rig.holds.push(hold);
    return hold;
  };
  function answer(line) {
    const raw = /^W ([\w.]+); (;|0)$/.exec(line);
    if (raw && raw[2] === "0" && rig.onWrite) rig.onWrite(raw[1]);
    if (raw) return raw[2] === "0" ? "\0" : `${rig.raw[raw[1]] ?? "?;"}\0`;
    const [command, ...args] = line.split(" ");
    if (command === "f") return `${rig.freq}\n`;
    if (command === "m") return `${rig.mode}\n${rig.passband}\n`;
    if (command === "t") return rig.errors.t !== null ? `RPRT ${rig.errors.t}\n` : `${rig.pttReply ?? rig.ptt}\n`;
    if (command === "l") return Object.hasOwn(rig.levels, args[0]) ? `${rig.levels[args[0]]}\n` : "RPRT -11\n";
    if (command === "u") return Object.hasOwn(rig.funcs, args[0]) ? `${rig.funcs[args[0]]}\n` : "RPRT -11\n";
    if (command === "\\dump_caps") return rig.noCaps ? "RPRT -11\n" : `${CAPS_LINES.join("\n")}\nRPRT 0\n`;
    if (command === "v") return `${rig.vfoName}\n`;
    if (command === "s") return `0\n${rig.vfoName}\n`;
    if (command === "L") rig.levels[args[0]] = Number(args[1]);
    else if (command === "U") rig.funcs[args[0]] = Number(args[1]);
    else if (command === "V") rig.vfoName = args[0];
    else if (command === "F") { if (rig.failFreq) return "RPRT -1\n"; rig.freq = Number(args[0]); }
    else if (command === "M") { rig.mode = args[0]; rig.passband = Number(args[1]); }
    else if (command === "T") { if (!(rig.stuckPtt && args[0] === "0")) rig.ptt = Number(args[0]); }
    return "RPRT 0\n";
  }
  const server = net.createServer(socket => {
    rig.connections += 1;
    rig.sockets.add(socket);
    socket.on("close", () => rig.sockets.delete(socket));
    socket.on("error", () => {});
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString();
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        rig.log.push(line);
        const found = rig.holds.findIndex(hold => hold.pattern.test(line));
        let delay = line === "t" ? rig.delays.t : line === "W TX; ;" ? rig.delays.TX : 0;
        for (const entry of rig.nth) {
          if (!entry.pattern.test(line)) continue;
          entry.seen += 1;
          if (entry.seen === entry.n) delay += entry.ms;
        }
        const write = () => { if (!socket.destroyed) socket.write(answer(line)); };
        if (found < 0) { if (delay > 0) setTimeout(write, delay); else write(); continue; }
        const [hold] = rig.holds.splice(found, 1);
        hold.arrive();
        hold.gate.then(write);
      }
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  rig.port = server.address().port;
  rig.dropAll = () => { for (const socket of rig.sockets) socket.destroy(); };
  rig.close = () => new Promise(resolve => {
    for (const hold of rig.holds) hold.release();
    rig.dropAll();
    server.close(() => resolve());
  });
  return rig;
}

// Written independently of the agent: every other line could key the radio, so it counts as keying.
const RECEIVE_LINE = new RegExp([
  "[fmtvs]", "\\\\dump_caps", "[lu] \\w+", "[FV] \\w+", "M \\w+ \\d+", "S [01] \\w+", "L (?:AF|RF|PREAMP|ATT|AGC) [\\d.]+",
  "U (?:NB|NR|DUAL_WATCH) [01]", "U TUNER 0", "T 0", "W (?:TX|PC|RI0|AC|RM\\d|FB|MD1|AG1|SQ1|VS|FT|ST); ;", "W (?:TX0|AC100|AC120|KY00); 0"
].map(part => `^${part}$`).join("|"));
const keyingLines = rig => rig.log.filter(line => !RECEIVE_LINE.test(line));

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-v2-"));

// A complete v2 installation. `config` changes or adds settings in remote-agent.json.
function install({ dir = tempDir(), radioId = "main", config = {} } = {}) {
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: LAN_NAME, ...config }));
  ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  initAccessStore({ dir, agentName: "Test agent", station: { name: "Test shack", timeZone: "Europe/Madrid", radioId } });
  return dir;
}

// `permission: null` leaves the first client's operator without permissions. Other options go to createRemoteAgent.
async function startV2({ permission = {}, config, dir, rig: givenRig, ...options } = {}) {
  const radioId = options.radioId ?? "main";
  const rig = givenRig ?? await fakeRigctld();
  const configDir = dir ?? install({ radioId, config });
  const logs = [];
  let agent;
  let port;
  let agentId;
  let station;
  try {
    agent = createRemoteAgent({
      configDir, port: 0, rigctldPort: rig.port, reconnectMs: 50, pollMs: 20, interfaces: () => loopback(),
      // Permissions with transmit carry maxPowerW, and the agent then needs the rig maximum to convert RFPOWER.
      log: text => logs.push(text), rigMaxPowerW: 100, ...options
    });
    assert.ok(agent.store, "the agent did not start in v2 mode");
    ({ port } = await agent.start());
    ({ agentId, stations: [station] } = agent.store.data());
  } catch (error) {
    await agent?.close();
    await rig.close();
    fs.rmSync(configDir, { recursive: true, force: true, maxRetries: 5 });
    throw error;
  }
  const env = { agent, rig, port, configDir, logs, agentId, station, spki: agent.spki };
  const sockets = new Set();

  // Resolves after checking the pin, before any application data is sent.
  env.connect = (socketOptions = {}) => new Promise((resolve, reject) => {
    const socket = tls.connect({ port, host: "127.0.0.1", rejectUnauthorized: false, ...socketOptions }, () => {
      const pin = spkiPin(socket.getPeerX509Certificate().toString());
      if (pin !== agent.spki) { socket.destroy(); reject(new Error("wrong pin")); return; }
      resolve(socket);
    });
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", reject);
  });

  env.request = async (method, url, { token = env.a?.token, headers = {}, raw, body } = {}) => {
    const payload = raw ?? (body === undefined ? undefined : JSON.stringify(body));
    const socket = await env.connect();
    return http.request({
      createConnection: () => socket, method, path: url,
      headers: {
        Host: "agent.test", Connection: "close",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload === undefined ? {} : { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }),
        ...headers
      }
    });
  };

  const readReply = request => new Promise((resolve, reject) => {
    request.on("error", reject);
    request.on("response", response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString();
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: response.statusCode, headers: response.headers, text, json });
      });
    });
  });

  env.call = async (method, url, options = {}) => {
    const request = await env.request(method, url, options);
    const reply = readReply(request);
    request.end(options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body)));
    return reply;
  };
  // Sends the headers only, so the agent waits for the body until finish() is called.
  env.callSlowly = async (method, url, options) => {
    const request = await env.request(method, url, options);
    const reply = readReply(request);
    reply.catch(() => {});
    request.flushHeaders();
    return { reply, finish: () => request.end(JSON.stringify(options.body)) };
  };
  env.cmd = (body, client = env.a, options = {}) => env.call("POST", "/api/cmd", { token: client.token, body, ...options });
  env.freq = (client = env.a, { headers = {}, value = 7_100_000 } = {}) => env.cmd({ cmd: "freq", value }, client, { headers });

  // A permission with transmit needs maxPowerW; the maximum keeps tests that predate the rule unlimited.
  env.setPermission = (client, permission) => agent.store.setPermission(client.operatorId, station.id, {
    radios: [radioId], listen: true, control: true, ...(permission?.transmit === true ? { maxPowerW: 10_000 } : {}), ...permission
  });

  env.sign = (client, challenge) => crypto.sign("sha256", Buffer.from(sessionMessage({
    challenge, clientId: client.id, agentId, spki: agent.spki
  })), client.privateKey).toString("base64url");

  // Logs in without HTTP, so it does not use up the limit per address.
  env.login = client => {
    const { challenge } = agent.auth.challenge(client.id);
    return agent.auth.openSession({ challenge, clientId: client.id, signature: env.sign(client, challenge) }).token;
  };

  let added = 0;
  env.addClient = (permissionOfClient = {}, operatorId) => {
    added += 1;
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const operator = operatorId ?? agent.store.addOperator({ callsign: `EA5T${added}` }).id;
    const client = {
      ...agent.store.addClient({
        operatorId: operator, label: `Test client ${added}`,
        publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url")
      }),
      privateKey
    };
    if (permissionOfClient && !operatorId) env.setPermission(client, permissionOfClient);
    client.token = env.login(client);
    return client;
  };

  env.openEvents = async (client = env.a, { query = false, token = client.token } = {}) => {
    const request = await env.request("GET", query ? `/api/events?token=${token}` : "/api/events", { token: query ? "" : token });
    const events = { text: "", status: 0, request };
    const closed = new Promise(resolve => request.on("close", resolve));
    events.closed = closed;
    await new Promise((resolve, reject) => {
      request.on("error", reject);
      request.on("response", response => {
        events.status = response.statusCode;
        response.on("error", () => {});
        response.on("data", chunk => { events.text += chunk; });
        resolve();
      });
      request.end();
    });
    return events;
  };

  env.protocols = client => `radicodex-v2, auth.${client.token}`;
  env.openSocket = async (headers, url = "/api/audio") => connectWs(port, url, { headers, socket: await env.connect() });
  env.openAudio = async (client = env.a, { window = WINDOW } = {}) => {
    const ws = await env.openSocket({ "Sec-WebSocket-Protocol": env.protocols(client) });
    assert.equal(ws.status, 101);
    ws.sendJson({ type: "auth", window });
    ws.hello = JSON.parse((await ws.next(message => message.text?.includes("hello"))).text);
    return ws;
  };

  env.cleanup = async () => {
    try {
      for (const socket of sockets) socket.destroy();
      for (const hold of rig.holds) hold.release();
      await agent.close();
    } finally {
      await rig.close();
      fs.rmSync(configDir, { recursive: true, force: true, maxRetries: 5 });
    }
  };

  try {
    env.a = env.addClient(permission);
    await waitFor(() => agent.snapshot("").freq === rig.freq && agent.snapshot("").caps.detected);
    // A transmit permission now carries a watt limit, so keying needs the RFPOWER level to be known.
    if (permission?.transmit === true && agent.snapshot("").caps.level?.RFPOWER?.get) {
      await waitFor(() => Number.isFinite(agent.snapshot("").levels.rfpower));
    }
  } catch (error) {
    await env.cleanup();
    throw error;
  }
  return env;
}

module.exports = { startV2, install, fakeRigctld, keyingLines, loopback, tempDir, waitFor, sleep, LAN_NAME, WINDOW };
