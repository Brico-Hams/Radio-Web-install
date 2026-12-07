"use strict";
// Child process for tests/remote-v2-e2e.test.cjs: one desktop client (keys in 0600 files) with its local proxy.
const crypto = require("node:crypto");
const http = require("node:http");
const path = require("node:path");
const { createRemoteClient } = require("../../remote-client.cjs");
const { createKeyStore } = require("../../remote-client-keys.cjs");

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
    request.on("response", response => { response.resume(); response.on("end", () => resolve({ status: response.statusCode })); });
    request.on("error", error => resolve({ status: 0, code: error.code }));
    request.end(JSON.stringify(body));
  }),
  // Heartbeats of one window, as the console sends them while a press is held.
  beat: ({ agentId, body }) => {
    clearInterval(beating);
    beating = setInterval(() => {
      const request = local("POST", `/remote-client/${agentId}/api/heartbeat`);
      request.on("response", response => response.resume());
      request.on("error", () => {});
      request.end(JSON.stringify(body));
    }, 250);
    return true;
  },
  stream: ({ agentId }) => streams.get(agentId) ?? null,
  exit: () => { server?.close(); setImmediate(() => process.exit(0)); return true; }
};

process.on("message", async ({ id, cmd, args }) => {
  try {
    process.send({ id, ok: true, value: await commands[cmd](args ?? {}) });
  } catch (error) {
    process.send({ id, ok: false, value: { code: error.code ?? "ERROR", message: error.message } });
  }
});
