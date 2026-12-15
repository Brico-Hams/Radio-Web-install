"use strict";

// Outgoing link from the central to a relay: one control channel plus one data channel per client session.
// The data channels carry the client's own TLS untouched; they are handed to `onChannel` and never to a local port.

const http = require("node:http");
const https = require("node:https");
const net = require("node:net");

const UPGRADE = "radicodex-tunnel/1";
const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;

const isLoopback = host => host === "localhost" || (net.isIPv4(host) && host.startsWith("127."));

function createRelayLink({ address, secret, stationId, onChannel, log = () => {}, backoff = {} }) {
  const [host, port] = address.split(":");
  const plain = isLoopback(host);
  const transport = plain ? http : https;
  const min = backoff.min ?? 1000;
  const max = backoff.max ?? 30_000;
  let control = null;
  let attempt = 0;
  let retry = null;
  let closed = true;
  const requests = new Set();
  const channels = new Set();

  function open(pathname) {
    const request = transport.request({
      host, port: port ? Number(port) : plain ? 80 : 443, method: "GET", agent: false,
      path: `/tunnel/${stationId}${pathname}`,
      headers: { Authorization: `Bearer ${secret}`, Connection: "Upgrade", Upgrade: UPGRADE }
    });
    requests.add(request);
    request.on("close", () => requests.delete(request));
    return request;
  }

  // Data requests still waiting for the relay to upgrade them; a flood of OPEN lines cannot open unbounded requests.
  const MAX_PENDING_DATA = 64;
  let pendingData = 0;

  function openData(sessionId) {
    if (closed || !SESSION_ID.test(sessionId) || pendingData >= MAX_PENDING_DATA) return;
    pendingData += 1;
    let waiting = true;
    const settle = () => { if (waiting) { waiting = false; pendingData -= 1; } };
    const request = open(`/data/${sessionId}`);
    request.setTimeout(10_000, () => request.destroy());
    request.on("error", () => {});
    request.on("close", settle);
    request.on("response", reply => reply.resume());
    request.on("upgrade", (reply, socket, head) => {
      settle();
      request.setTimeout(0);
      socket.setTimeout(0);
      socket.setNoDelay(true);
      socket.on("error", () => {});
      channels.add(socket);
      socket.on("close", () => channels.delete(socket));
      if (head?.length) socket.unshift(head);
      onChannel(socket);
    });
    request.end();
  }

  function scheduleRetry() {
    if (closed || retry) return;
    const delay = Math.min(max, min * 2 ** attempt);
    attempt += 1;
    retry = setTimeout(() => { retry = null; connect(); }, delay * (0.8 + Math.random() * 0.4));
    retry.unref?.();
  }

  function connect() {
    if (closed) return;
    const request = open("");
    let up = false;
    request.setTimeout(15_000, () => request.destroy());
    request.on("error", error => { log(`rele: ${error.code || "error de red"}`); if (!up) scheduleRetry(); });
    request.on("response", reply => {
      reply.resume();
      log(reply.statusCode === 401 ? "rele: secreto o estacion no validos" : `rele: respuesta ${reply.statusCode}`);
    });
    request.on("close", () => { if (!up) scheduleRetry(); });
    request.on("upgrade", (reply, socket, head) => {
      up = true;
      request.setTimeout(0);
      socket.setTimeout(0);
      socket.setKeepAlive(true, 30_000);
      control?.destroy();
      control = socket;
      attempt = 0;
      log("rele conectado");
      let buffer = "";
      // The relay pings every 20 s; a silent link means a dead relay or NAT mapping.
      let idle = setTimeout(() => socket.destroy(), 60_000);
      idle.unref?.();
      const feed = chunk => {
        buffer += chunk.toString("latin1");
        if (buffer.length > 4096) { socket.destroy(); return; }
        let index;
        while ((index = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          clearTimeout(idle);
          idle = setTimeout(() => socket.destroy(), 60_000);
          idle.unref?.();
          if (line === "PING") socket.write("PONG\n");
          else if (line.startsWith("OPEN ")) openData(line.slice(5).trim());
        }
      };
      socket.on("data", feed);
      socket.on("error", () => {});
      socket.once("close", () => {
        clearTimeout(idle);
        if (control === socket) {
          control = null;
          log("rele desconectado");
          scheduleRetry();
        }
      });
      if (head?.length) feed(head);
    });
    request.end();
  }

  return {
    start() { if (!closed) return; closed = false; connect(); },
    connected: () => control !== null && !control.destroyed,
    close() {
      closed = true;
      clearTimeout(retry);
      retry = null;
      control?.destroy();
      control = null;
      for (const request of [...requests]) request.destroy();
      for (const socket of [...channels]) socket.destroy();
    }
  };
}

module.exports = { createRelayLink };
