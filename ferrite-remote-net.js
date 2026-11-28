"use strict";
// Node (desktop) transport for the remote-station client: raw TCP JSON lines through the broker, optional SOCKS5 for
// .onion. Browsers cannot open raw TCP; the web UI needs a local gateway or this module inside the desktop shell.
const net = require("node:net");
const H = require("./ferrite-hash.js");
const X = require("./ferrite-remote.js");

const LINE_LIMIT = 64 * 1024;

class LineSocket {
  constructor(sock) {
    this.sock = sock; this.buf = ""; this.queue = []; this.waiters = []; this.closed = false;
    sock.setEncoding("utf8");
    sock.on("data", chunk => {
      this.buf += chunk;
      if (this.buf.length > LINE_LIMIT) return this.fail();
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
        let obj; try { obj = JSON.parse(line); } catch { return this.fail(); }
        if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return this.fail();
        this.deliver(obj);
      }
    });
    sock.on("close", () => { this.closed = true; this.deliver(null); });
    sock.on("error", () => { this.closed = true; this.deliver(null); });
  }
  fail() { this.sock.destroy(); }
  deliver(v) { const w = this.waiters.shift(); if (w) w(v); else this.queue.push(v); }
  next(ms) {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    if (this.closed) return Promise.resolve(null);
    return new Promise(resolve => {
      const t = setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) this.waiters.splice(i, 1); resolve(null); }, ms);
      const w = v => { clearTimeout(t); resolve(v); };
      this.waiters.push(w);
    });
  }
  write(obj) {
    const data = JSON.stringify(obj) + "\n";
    if (data.length > LINE_LIMIT) throw new X.RemoteError("frame_too_large", { authentic: false });
    return new Promise((resolve, reject) => this.sock.write(data, e => (e ? reject(new X.RemoteError("connection_lost", { authentic: false })) : resolve())));
  }
}

function socks5(proxyHost, proxyPort, host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(proxyPort, proxyHost);
    sock.setTimeout(timeoutMs, () => { sock.destroy(); reject(new X.RemoteError("connect_timeout", { authentic: false })); });
    sock.once("error", reject);
    let stage = 0;
    sock.on("data", function onData(d) {
      if (stage === 0) {
        if (d[0] !== 5 || d[1] !== 0) { sock.destroy(); return reject(new X.RemoteError("socks_refused", { authentic: false })); }
        const name = Buffer.from(host);
        sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), name, Buffer.from([port >> 8, port & 255])]));
        stage = 1;
      } else {
        sock.removeListener("data", onData);
        if (d[1] !== 0) { sock.destroy(); return reject(new X.RemoteError("socks_refused", { authentic: false })); }
        sock.setTimeout(0); sock.removeAllListeners("error");
        resolve(sock);
      }
    });
    sock.write(Buffer.from([5, 1, 0]));
  });
}

/** Connects to the broker (overlay addresses only) and returns a transport for RemoteSession. */
async function connectBroker({ host, port, stationId, brokerSecret, socks5Proxy = null, timeoutMs = 10000 }) {
  if (!X.isOverlayHost(host)) throw new X.RemoteError("address_not_overlay", { authentic: false });
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new X.RemoteError("bad_port", { authentic: false });
  if (!(brokerSecret instanceof Uint8Array) || brokerSecret.length < 16) throw new X.RemoteError("bad_key", { authentic: false });
  const sock = socks5Proxy ? await socks5(socks5Proxy.host, socks5Proxy.port, host, port, timeoutMs)
    : await new Promise((resolve, reject) => { const s = net.connect({ host, port, timeout: timeoutMs }, () => { s.setTimeout(0); resolve(s); }); s.once("error", () => reject(new X.RemoteError("connect_failed", { authentic: false }))); s.once("timeout", () => { s.destroy(); reject(new X.RemoteError("connect_timeout", { authentic: false })); }); });
  const line = new LineSocket(sock);
  try {
    const chal = await line.next(timeoutMs);
    if (!chal || chal.t !== "challenge" || typeof chal.n !== "string") throw new X.RemoteError("broker_no_challenge", { authentic: false });
    const mac = H.toHex(H.hmacSha256(brokerSecret, H.utf8(["attach", "client", stationId, chal.n].join("\u0000"))));
    await line.write({ t: "attach", role: "client", station: stationId, mac });
    const ack = await line.next(timeoutMs);
    if (!ack || ack.t !== "attached") throw new X.RemoteError("broker_refused", { authentic: false });
    if (!ack.station_up) throw new X.RemoteError("station_offline", { authentic: false });
  } catch (e) { sock.destroy(); throw e; }
  return {
    send: frame => line.write({ t: "fwd", d: frame }),
    async recv(ms) {
      const end = Date.now() + ms;
      for (;;) {
        const m = await line.next(Math.max(1, end - Date.now()));
        if (m === null) return null;
        if (m.t === "fwd" && m.d && typeof m.d === "object") return m.d;
        if (m.t === "station_down") return null;
        if (Date.now() >= end) return null;
      }
    },
    close() { sock.destroy(); }
  };
}

module.exports = { connectBroker, LineSocket };
