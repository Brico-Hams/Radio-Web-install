"use strict";
// Child process for tests/remote-v2-e2e.test.cjs: one desktop client (keys in 0600 files) with its local proxy.
const crypto = require("node:crypto");
const http = require("node:http");
const path = require("node:path");
const { createRemoteClient } = require("../../remote-client.cjs");
const { createKeyStore } = require("../../remote-client-keys.cjs");
const { spkiPin } = require("../../remote-tls.cjs");
const tls = require("node:tls");

let client = null;
let server = null;
let localPort = 0;
const localKey = crypto.randomBytes(32).toString("base64url");
const streams = new Map();

// A request that gets no answer fails after 10 s instead of holding the test until its own timeout.
function local(method, route, { stream = false } = {}) {
  const headers = { Host: `127.0.0.1:${localPort}`, Authorization: `Bearer ${localKey}` };
  if (method !== "GET") Object.assign(headers, { Origin: `http://127.0.0.1:${localPort}`, "Content-Type": "application/json" });
  const request = http.request({ host: "127.0.0.1", port: localPort, method, path: route, headers });
  if (!stream) request.setTimeout(10_000, () => request.destroy(new Error("no answer in 10 s")));
  return request;
}
let beating = null;

async function direct({ agentId, method, route, body, port, spki }) {
  const token = await client.session(agentId);
  const socket = await new Promise((resolve, reject) => {
    const connection = tls.connect({ port, host: "127.0.0.1", rejectUnauthorized: false }, () => {
      if (spkiPin(connection.getPeerX509Certificate().toString()) !== spki) { connection.destroy(); reject(new Error("wrong pin")); return; }
      resolve(connection);
    });
    connection.on("error", reject);
  });
  const text = body === undefined ? "" : JSON.stringify(body);
  return new Promise(resolve => {
    const request = http.request({
      method, path: route, createConnection: () => socket,
      headers: { Host: "agent.test", Connection: "close", Authorization: `Bearer ${token}`, ...(text ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) } : {}) }
    }, response => {
      let out = "";
      response.on("data", chunk => { out += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, text: out.slice(0, 300) }));
    });
    request.setTimeout(10_000, () => request.destroy());
    request.on("error", () => resolve({ status: 0, text: "" }));
    request.end(text);
  });
}

const commands = {
  async start({ dir, label }) {
    // Real DPAPI (one powershell.exe per key) is too slow for the timing assertions, and Windows has no Unix modes, so on
    // Windows the store runs in its win32 mode with an identity "DPAPI"; elsewhere the real 0600/0700 checks apply.
    const keys = process.platform === "win32"
      ? createKeyStore({ dir: path.join(dir, "keys"), platform: "win32", spawn: (cmd, args, options) => ({ status: 0, stdout: options.input }) })
      : createKeyStore({ dir: path.join(dir, "keys"), platform: "linux" });
    client = createRemoteClient({ dir, keys, allowLoopback: true, label });
    server = http.createServer((request, response) => client.proxy(request, response, { localKey: value => value === localKey }));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    localPort = server.address().port;
    return { localKeyLength: localKey.length };
  },
  enroll: async ({ link }) => client.enroll(link),
  enrollState: ({ agentId }) => client.enrollState(agentId),
  list: () => client.list(),
  // Test only: the local key and the live agent sessions, so the parent can check that none of them is ever printed or
  // written to a file. They travel only over this IPC channel.
  secrets: async () => {
    const values = [localKey];
    for (const station of client.list()) {
      if (station.state !== "active") continue;
      try { values.push(await client.session(station.agentId)); } catch { /* no session now */ }
    }
    return values;
  },
  updateAddress: ({ agentId, host, port }) => { client.updateAddress(agentId, { host, port }); return true; },
  open: async ({ agentId }) => {
    try { await client.open(agentId); return { ok: true }; } catch (error) { return { ok: false, code: error.code }; }
  },
  get: ({ agentId, route }) => new Promise(resolve => {
    const request = local("GET", `/remote-client/${agentId}${route}`);
    request.on("response", response => {
      let text = "";
      response.on("data", chunk => { text += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, keys: Object.keys(JSON.parse(text || "{}")) }));
    });
    request.on("error", error => resolve({ status: 0, code: error.code }));
    request.end();
  }),
  // Opens the event stream and reports when it starts and ends.
  events: ({ agentId }) => new Promise(resolve => {
    const request = local("GET", `/remote-client/${agentId}/api/events`, { stream: true });
    const entry = { open: false, closedAt: null };
    streams.set(agentId, entry);
    request.on("response", response => {
      entry.open = response.statusCode === 200;
      response.on("data", () => {});
      response.on("close", () => { entry.closedAt = Date.now(); });
      resolve({ status: response.statusCode });
    });
    request.on("error", () => { entry.closedAt = Date.now(); resolve({ status: 0 }); });
    request.end();
  }),
  post: ({ agentId, route, body }) => new Promise(resolve => {
    const request = local("POST", `/remote-client/${agentId}${route}`);
    request.on("response", response => {
      let text = "";
      response.on("data", chunk => { text += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, text: text.slice(0, 300) }));
    });
    request.on("error", error => resolve({ status: 0, code: error.code }));
    request.end(JSON.stringify(body));
  }),
  // Heartbeats of one window, as the console sends them while a press is held.
  beat: ({ agentId, body, query = "" }) => {
    clearInterval(beating);
    beating = setInterval(() => {
      const request = local("POST", `/remote-client/${agentId}/api/heartbeat${query}`);
      request.on("response", response => response.resume());
      request.on("error", () => {});
      request.end(JSON.stringify(body));
    }, 250);
    return true;
  },
  stream: ({ agentId }) => streams.get(agentId) ?? null,
  // Phase 2a: the desktop proxy does not carry `?radio=` yet, so a test that must address one radio of a central sends
  // its own request with this client's real session, on a connection that checks the central's public key first.
  radioPost: ({ agentId, route, body, port, spki }) => direct({ agentId, method: "POST", route, body, port, spki }),
  radioBeat: ({ agentId, route, body, port, spki }) => {
    clearInterval(beating);
    beating = setInterval(() => { direct({ agentId, method: "POST", route, body, port, spki }).catch(() => {}); }, 250);
    return true;
  },
  exit: () => { server?.close(); setImmediate(() => process.exit(0)); return true; }
};

process.on("message", async ({ id, cmd, args }) => {
  try {
    process.send({ id, ok: true, value: await commands[cmd](args ?? {}) });
  } catch (error) {
    process.send({ id, ok: false, value: { code: error.code ?? "ERROR", message: error.message } });
  }
});
