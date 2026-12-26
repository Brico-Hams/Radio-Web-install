"use strict";
// TEST-ONLY. Starts a real central with one simulated radio (fakeRigctld) per radio. This is the only place that may
// pass `fork` and `txPermit` to createCentral and the only one that opens the TX gate, and only with simulated radios.
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const tls = require("node:tls");
const { createCentral } = require("../../remote-central.cjs");
const { initAccessStore } = require("../../remote-access.cjs");
const { sessionMessage } = require("../../remote-auth.cjs");
const { ensureStable, spkiPin } = require("../../remote-tls.cjs");
const { connectWs } = require("../ws-client.cjs");
const { fakeRigctld, keyingLines, loopback, tempDir, waitFor, sleep, LAN_NAME, WINDOW } = require("./remote-v2.cjs");

const TEST_ENTRY = path.join(__dirname, "remote-radio-agent-test-entry.cjs");
const HANG_ENTRY = path.join(__dirname, "hang-radio-child.cjs");
const THREE_RADIOS_TWO_STATIONS = Object.freeze({
  stations: [{ id: "s1", radios: ["s1r1", "s1r2"] }, { id: "s2", radios: ["s2r1"] }]
});
const OPEN_FIELDS = Object.freeze({ adminTxEnabled: true, physicalProtection: { txTimeLimitOrCutoff: true, groupInterlock: true }, noForwardingConfirmed: true });
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];

// `hung` lists radios whose agent stops answering after one state. `resources` maps radio id to {resources, isolated}.
// `external` lists radios that connect to an external rigctld (the simulated one); `deadExternal` ones whose external
// rigctld is unreachable.
async function startCentral({
  stations = THREE_RADIOS_TWO_STATIONS.stations, resources = {}, permission = {}, testTxPermit = false, hung = [],
  supervisor = {}, controlIdleMs, testOptions = {}, rotorService, stationDevices,   external = [], deadExternal = [], audioInputs = {},   audioOutputs = {}, configured = null, centralOptions = {}, models = {}, profiles = {}, receivers = [], agentConfig = {}
} = {}) {
  const dir = tempDir();
  const radioIds = stations.flatMap(station => station.radios);
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: LAN_NAME, ...agentConfig }));
  ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  initAccessStore({ dir, agentName: "Test agent", station: { name: stations[0].id, timeZone: "Europe/Madrid", radioId: stations[0].radios[0] } });
  const file = path.join(dir, "remote-access.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  const real = new Map();
  stations.forEach((station, index) => {
    const entry = index === 0 ? state.stations[0] : { id: `sta_${crypto.randomBytes(8).toString("hex")}`, name: station.id, timeZone: "Europe/Madrid" };
    entry.radios = [...station.radios];
    const given = Object.fromEntries(station.radios.filter(id => resources[id]).map(id => [id, resources[id]]));
    if (Object.keys(given).length) entry.radioResources = given;
    if (index > 0) state.stations.push(entry);
    real.set(station.id, entry.id);
  });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);

  const rigs = {};
  for (const id of radioIds) {
    rigs[id] = await fakeRigctld();
    rigs[id].freq = 7_100_000;
  }
  const children = new Set();
  const forks = [];
  const deadPort = async () => {
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    await new Promise(resolve => server.close(resolve));
    return port;
  };
  const endpoints = {};
  for (const id of external) endpoints[id] = `127.0.0.1:${rigs[id].port}`;
  for (const id of deadExternal) endpoints[id] = `127.0.0.1:${await deadPort()}`;
  // What each radio's fake playback sink received, as text, in order.
  const sinkWrites = {};
  // Byte sizes of the FT8/FT4 PCM chunks each fake sink got, and how each of its pipelines ended (true = killed).
  const pcmWrites = {};
  const pcmEnds = {};
  // Stop orders a child is holding (testOptions.stopHold), per radio.
  const stopsHeld = {};
  const fork = (agentPath, args) => {
    forks.push(args);
    const radioId = args[args.indexOf("--radio-id") + 1];
    if (hung.includes(radioId)) {
      const child = childProcess.fork(HANG_ENTRY, [], { serialization: "advanced", execArgv: [] });
      children.add(child);
      return child;
    }
    const rebuilt = [
      "--radio-id", radioId, "--config-dir", args[args.indexOf("--config-dir") + 1],
      ...(args.includes("--rigctld-external") ? ["--rigctld-external", args[args.indexOf("--rigctld-external") + 1]] : ["--rigctld-port", String(rigs[radioId].port)]),
      ...(args.includes("--remote-activity") ? ["--remote-activity", "1"] : []),
      ...(args.includes("--radio-model") ? ["--radio-model", args[args.indexOf("--radio-model") + 1]] : []),
      ...(args.includes("--audio-output") ? ["--audio-output", args[args.indexOf("--audio-output") + 1]] : []),
      "--test-options", JSON.stringify({ testTxOpen: testTxPermit, rigMaxPowerW: 100, ...testOptions })
    ];
    const child = childProcess.fork(TEST_ENTRY, rebuilt, { serialization: "advanced", execArgv: [] });
    child.on("message", message => {
      if (message?.type === "test-sink") (sinkWrites[radioId] ??= []).push(Buffer.from(message.frame).toString());
      else if (message?.type === "test-pcm") (pcmWrites[radioId] ??= []).push(message.bytes);
      else if (message?.type === "test-pcm-end") (pcmEnds[radioId] ??= []).push(message.kill);
      else if (message?.type === "test-stop-held") stopsHeld[radioId] = (stopsHeld[radioId] ?? 0) + 1;
    });
    children.add(child);
    return child;
  };

  const logs = [];
  const build = () => createCentral({
    configDir: dir, port: 0, interfaces: () => loopback(), log: text => logs.push(text), fork, controlIdleMs, rotorService, stationDevices,
    radios: radioIds.map((id, index) => ({ id, index })).filter(({ id }) => !configured || configured.includes(id)).map(({ id, index }) => ({ ...(endpoints[id] ? { id, external: endpoints[id], ...(receivers.includes(id) ? { profile: "rtl-sdr" } : {}) } : { id, model: models[id] ?? 1, path: `COM${index + 1}`, ...(profiles[id] ? { profile: profiles[id] } : {}) }), ...(audioInputs[id] ? { audioInput: audioInputs[id] } : {}), ...(audioOutputs[id] ? { audioOutput: audioOutputs[id] } : {}) })),
    supervisor: { backoffMinMs: 60_000, backoffMaxMs: 60_000, releasePtt: async () => true, ...supervisor },
    ...(testTxPermit ? { txPermit: () => OPEN_FIELDS } : {}), ...centralOptions
  });
  let central = build();
  const env = { central, rigs, dir, logs, children, forks, sinkWrites, pcmWrites, pcmEnds, stopsHeld, releaseStops: () => { for (const child of children) { try { child.send({ type: "test-release-stop" }); } catch { /* gone */ } } }, stationIds: Object.fromEntries(real), radio: id => rigs[id], spki: central.spki };
  const sockets = new Set();
  const cleanup = async () => {
    try {
      for (const socket of sockets) socket.destroy();
      for (const rig of Object.values(rigs)) for (const hold of rig.holds) hold.release();
      await central.close();
    } finally {
      for (const child of children) { try { child.kill("SIGKILL"); } catch { /* already gone */ } }
      for (const rig of Object.values(rigs)) await rig.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  };
  env.cleanup = cleanup;
  try {
    ({ port: env.port } = await central.start());
  } catch (error) {
    await cleanup();
    throw error;
  }
  const { agentId } = central.store.data();

  env.connect = () => new Promise((resolve, reject) => {
    const socket = tls.connect({ port: env.port, host: "127.0.0.1", rejectUnauthorized: false }, () => {
      if (spkiPin(socket.getPeerX509Certificate().toString()) !== env.spki) { socket.destroy(); reject(new Error("wrong pin")); return; }
      resolve(socket);
    });
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", reject);
  });
  env.request = async (method, url, { token, headers = {}, body } = {}) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const socket = await env.connect();
    return http.request({
      createConnection: () => socket, method, path: url,
      headers: {
        Host: "agent.test", Connection: "close", ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload === undefined ? {} : { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }), ...headers
      }
    });
  };
  env.call = async (method, url, options = {}) => {
    const request = await env.request(method, url, options);
    const reply = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { request.destroy(); reject(new Error(`no reply: ${method} ${url.split("?")[0]}`)); }, 15_000);
      request.on("error", error => { clearTimeout(timer); reject(error); });
      request.on("response", response => {
        const chunks = [];
        response.on("data", chunk => chunks.push(chunk));
        response.on("end", () => {
          clearTimeout(timer);
          const text = Buffer.concat(chunks).toString();
          let json = null;
          try { json = JSON.parse(text); } catch { /* not JSON */ }
          resolve({ status: response.statusCode, text, json });
        });
      });
    });
    request.end(options.body === undefined ? undefined : JSON.stringify(options.body));
    return reply;
  };
  const withRadio = (url, radio) => (radio ? `${url}?radio=${radio}` : url);
  env.claim = (client, radio) => env.call("POST", withRadio("/api/v2/control/claim", radio), { token: client.token });
  env.release = (client, radio) => env.call("POST", withRadio("/api/v2/control/release", radio), { token: client.token });
  env.stations = client => env.call("GET", "/api/v2/stations", { token: client.token });
  env.cmd = (body, client, { radio } = {}) => env.call("POST", withRadio("/api/cmd", radio), { token: client.token, body });
  env.get = (url, client) => env.call("GET", url, { token: client.token });
  let press = 0;
  // Takes control, then asks to key: what a real client does.
  env.ptt = async (client, radio, value = true, extra = {}) => {
    if (value) {
      const claimed = await env.claim(client, radio);
      if (claimed.status !== 200 && claimed.status !== 409) return claimed;
    }
    press += 1;
    return env.cmd(value ? { cmd: "ptt", value: true, window: WINDOW, press, ...extra } : { cmd: "ptt", value: false }, client, { radio });
  };
  // A new central over the same folder and the same simulated radios, as after a restart.
  env.restart = async () => {
    central = build();
    env.central = central;
    ({ port: env.port } = await central.start());
    env.spki = central.spki;
    return central;
  };
  env.openAudio = async (client, radio, { window = WINDOW } = {}) => {
    const socket = await env.connect();
    const ws = await connectWs(env.port, withRadio("/api/audio", radio), { headers: { "Sec-WebSocket-Protocol": `radicodex-v2, auth.${client.token}` }, socket });
    if (ws.status === 101) {
      ws.sendJson({ type: "auth", window });
      ws.hello = JSON.parse((await ws.next(message => message.text?.includes("hello"))).text);
    }
    return ws;
  };
  env.openEvents = async (client, radio) => {
    const request = await env.request("GET", withRadio("/api/events", radio), { token: client.token });
    const events = { text: "", status: 0, request };
    events.closed = new Promise(resolve => request.on("close", resolve));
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

  const sign = (client, challenge) => crypto.sign("sha256", Buffer.from(sessionMessage({ challenge, clientId: client.id, agentId, spki: env.spki })), client.privateKey).toString("base64url");
  env.login = client => {
    const { challenge } = central.auth.challenge(client.id);
    return central.auth.openSession({ challenge, clientId: client.id, signature: sign(client, challenge) }).token;
  };
  let added = 0;
  env.addClient = (grant = permission, operatorId) => {
    added += 1;
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const operator = operatorId ?? central.store.addOperator({ callsign: `EA5T${added}` }).id;
    const client = {
      ...central.store.addClient({
        operatorId: operator, label: `Test client ${added}`, publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url")
      }),
      privateKey
    };
    if (grant && !operatorId) {
      for (const station of stations) {
        central.store.setPermission(client.operatorId, env.stationIds[station.id], {
          radios: station.radios, listen: true, control: true, ...(testTxPermit ? { transmit: true, bands: BANDS, maxPowerW: 100 } : {}),
          ...(grant?.transmit === true ? { maxPowerW: 10_000 } : {}), ...grant
        });
      }
    }
    client.token = env.login(client);
    return client;
  };
  try {
    await waitFor(() => radioIds.every(id => hung.includes(id) || deadExternal.includes(id) || (configured && !configured.includes(id)) || (central.stateOf(id) === "rx" && Number.isFinite(central.snapshotOf(id)?.freq)
      // Keying checks the power level, which arrives with a later poll than the frequency: a slow runner raced it
      && (profiles[id] === "qrplabs-qmx" || Number.isFinite(central.snapshotOf(id)?.levels?.rfpower)))), 30_000);
    env.a = env.addClient();
    env.b = env.addClient();
  } catch (error) {
    await cleanup();
    throw error;
  }
  return env;
}

module.exports = { startCentral, THREE_RADIOS_TWO_STATIONS, keyingLines, waitFor, sleep, WINDOW, assert };
