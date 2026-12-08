"use strict";
// Out-of-process PTT release: talks to a radio's rigctld directly so a hung agent can be killed without leaving the radio keyed.
const net = require("node:net");

const DEFAULT_TIMEOUT_MS = 500;

// Resolves true only when rigctld answers `RPRT 0` to `T 0` within timeoutMs; any error or timeout is false. Never throws.
function releasePttDirect({ host = "127.0.0.1", port, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise(resolve => {
    let socket = null;
    let timer = null;
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.destroy(); } catch { /* already closed */ }
      resolve(ok);
    };
    try {
      if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof host !== "string" || !host) { finish(false); return; }
      timer = setTimeout(() => finish(false), Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS);
      let buffer = "";
      socket = net.connect({ host, port });
      socket.setEncoding("utf8");
      socket.on("connect", () => { try { socket.write("T 0\n"); } catch { finish(false); } });
      socket.on("data", chunk => {
        buffer += chunk;
        const newline = buffer.indexOf("\n");
        if (newline >= 0) finish(buffer.slice(0, newline).trim() === "RPRT 0");
        else if (buffer.length > 256) finish(false);
      });
      socket.on("error", () => finish(false));
      socket.on("close", () => finish(false));
    } catch { finish(false); }
  });
}

module.exports = { releasePttDirect, DEFAULT_TIMEOUT_MS };
