"use strict";
// Loaded first by tests that start agents, and with --require by the processes they start. Nothing may listen outside
// loopback, and nothing may connect to another host or to the usual rigctld and rotctld ports, where a real radio or
// rotor could be. A mistake in the code under test then fails the test instead of reaching the network or a radio.
const net = require("node:net");

const LOOPBACK = /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost)$/i;
const RADIO_PORTS = new Set([4532, 4533]);

// The same argument forms as listen() and connect(), including the internal [options, callback] array.
function target(args) {
  let [first, second] = args;
  if (Array.isArray(first)) [first, second] = first;
  return first !== null && typeof first === "object" ? first : { port: first, host: typeof second === "string" ? second : undefined };
}

// Each returns the reason for refusing, or null.
function listenRefusal(args) {
  const { host, path, handle, fd } = target(args);
  if (path !== undefined || handle !== undefined || fd !== undefined) return "only TCP on loopback is allowed";
  return LOOPBACK.test(String(host)) ? null : `listening on ${host ?? "every address"}`;
}

function connectRefusal(args) {
  const { host = "localhost", port, path } = target(args);
  if (path !== undefined) return null;
  if (!LOOPBACK.test(String(host))) return `connecting to ${host}`;
  return RADIO_PORTS.has(Number(port)) ? `connecting to port ${port}` : null;
}

const refuse = reason => { throw new Error(`test network guard: ${reason}`); };

const { listen } = net.Server.prototype;
net.Server.prototype.listen = function guardedListen(...args) {
  const reason = listenRefusal(args);
  if (reason) refuse(reason);
  return listen.apply(this, args);
};

const { connect } = net.Socket.prototype;
net.Socket.prototype.connect = function guardedConnect(...args) {
  const reason = connectRefusal(args);
  if (reason) refuse(reason);
  return connect.apply(this, args);
};

module.exports = { guardFile: __filename, listenRefusal, connectRefusal };
