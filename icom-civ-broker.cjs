"use strict";
// Single owner of an Icom's CI-V port (docs/superpowers/specs/2026-12-20-icom-civ-broker-design.md).
// Hamlib connects over loopback TCP (rigctld -r 127.0.0.1:<port>) and its frames are forwarded whole; the settings path
// adds its own 1A 05 frames to the same queue. One transaction on the wire at a time; the first frame from the radio to
// the controller ends it. TX end from Hamlib jumps the queue; TX start is held while a settings section runs.
const net = require("node:net");
const { CIV, frame, parseFrame, isTxStart, isTxEnd } = require("./icom-civ-safety.cjs");
const { createFrameReader } = require("./icom-civ-transport.cjs");

const failure = (code, message) => Object.assign(new Error(message), { code });

function createBroker({ transport, address, timeoutMs = 300, txHoldMs = 1000, log = () => {} }) {
  if (!Number.isInteger(address) || address < 1 || address > 0xdf) throw new Error("Invalid CI-V address.");
  const queue = [];
  let inflight = null;
  let closed = false;
  let client = null;
  let server = null;
  const section = { active: false, held: [], timer: null, abort: false };

  const finish = (item, error, body) => {
    clearTimeout(item.timer);
    if (inflight === item) inflight = null;
    if (item.source === "settings") { if (error) item.reject(error); else item.resolve(body); }
    pump();
  };

  function pump() {
    if (inflight || closed || !queue.length) return;
    const item = queue.shift();
    inflight = item;
    item.timer = setTimeout(() => {
      if (item.source === "hamlib") log(`civ broker: no reply to Hamlib frame ${item.bytes.toString("hex")}`);
      finish(item, failure("timeout", "No CI-V reply from the radio."));
    }, timeoutMs);
    transport.write(item.bytes).catch(error => { if (inflight === item) finish(item, failure("closed", `Serial write failed: ${error.message}`)); });
  }

  const enqueue = (item, { front = false } = {}) => { if (front) queue.unshift(item); else queue.push(item); pump(); };

  const releaseHeld = () => {
    clearTimeout(section.timer);
    section.timer = null;
    for (const item of section.held.splice(0)) enqueue(item);
  };

  transport.onFrame(bytes => {
    const parsed = parseFrame(bytes);
    if (!parsed || parsed.from === CIV.CONTROLLER) return;
    // Transceive broadcasts and anything not for us go to Hamlib and never end a transaction.
    if (parsed.to !== CIV.CONTROLLER || parsed.from !== address || !inflight) { client?.write(bytes); return; }
    const item = inflight;
    if (item.source === "hamlib") { if (item.socket === client && !item.socket.destroyed) item.socket.write(bytes); finish(item); return; }
    if (parsed.body.length === 1 && parsed.body[0] === CIV.NAK) finish(item, failure("nak", "Radio answered NG (FA)."));
    else finish(item, null, parsed.body);
  });

  transport.onClose(() => {
    closed = true;
    const error = failure("closed", "CI-V port closed.");
    if (inflight) finish(inflight, error);
    for (const item of [...queue.splice(0), ...section.held.splice(0)]) if (item.source === "settings") item.reject(error);
    client?.destroy();
  });

  function onHamlibFrame(socket, bytes) {
    const parsed = parseFrame(bytes);
    if (!parsed || parsed.to !== address) return;
    const item = { bytes, source: "hamlib", socket };
    if (isTxEnd(parsed.body)) { enqueue(item, { front: true }); return; }
    if (isTxStart(parsed.body) && section.active) {
      section.held.push(item);
      if (!section.timer) section.timer = setTimeout(() => { section.abort = true; releaseHeld(); }, txHoldMs);
      return;
    }
    enqueue(item);
  }

  return {
    listen(port = 0) {
      server = net.createServer(socket => {
        socket.on("error", () => {});
        if (client || closed) { socket.destroy(); return; }
        client = socket;
        socket.on("data", createFrameReader(bytes => onHamlibFrame(socket, bytes)));
        socket.on("close", () => {
          if (client === socket) client = null;
          // A TX start from a controller that is gone must never key the radio later; its other frames are dropped too.
          const stale = item => item.source === "hamlib" && item.socket === socket && !isTxEnd(parseFrame(item.bytes).body);
          for (const list of [queue, section.held]) for (let i = list.length - 1; i >= 0; i--) if (stale(list[i])) list.splice(i, 1);
          if (!section.held.length) { clearTimeout(section.timer); section.timer = null; }
        });
      });
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address().port));
      });
    },
    endpoint: () => server?.address() || null,
    transact(body) {
      if (closed) return Promise.reject(failure("closed", "CI-V port closed."));
      if (section.active && section.abort) return Promise.reject(failure("tx-requested", "A TX request ended the settings section."));
      return new Promise((resolve, reject) => enqueue({ bytes: frame(address, body), source: "settings", resolve, reject }));
    },
    async settingsSection(fn) {
      if (section.active) throw failure("busy", "Another settings section is running.");
      Object.assign(section, { active: true, abort: false });
      try {
        // Only a transact after the hold expired fails; work already done stands.
        return await fn();
      } finally {
        section.active = false;
        releaseHeld();
      }
    },
    async readPtt() {
      try {
        const body = await this.transact(Buffer.from([0x1c, 0x00]));
        if (body.length === 3 && body[0] === 0x1c && body[1] === 0x00 && body[2] <= 2) return body[2] !== 0;
        return null;
      } catch { return null; }
    },
    async close() {
      // server.close waits for open connections: drop Hamlib first.
      const closing = server ? new Promise(resolve => server.close(() => resolve())) : null;
      client?.destroy();
      await closing;
      if (!closed) await transport.close().catch(() => {});
    }
  };
}

module.exports = { createBroker };
