"use strict";
// Internal control leases: the central process grants a short-lived permission per radio to the internal
// agent. The IPC channel is opened only by the central with its own child, so messages are not signed.
const { performance } = require("node:perf_hooks");

const LEASE_TTL_MS = 2000;
const LEASE_RENEW_MS = 500;

function createLeaseIssuer({ send, setInterval: setIv = setInterval, clearInterval: clearIv = clearInterval } = {}) {
  const radios = new Map();
  function emit(radioId, st, clientId, controlGen) {
    st.seq += 1;
    const msg = clientId === null
      ? { type: "lease", radioId, clientId: null, seq: st.seq }
      : { type: "lease", radioId, clientId, controlGen, seq: st.seq };
    try { send(msg); } catch { stopTimer(st); }
  }
  function stopTimer(st) {
    if (st.timer) { clearIv(st.timer); st.timer = null; }
  }
  function grant(radioId, { clientId, controlGen }) {
    let st = radios.get(radioId);
    // Epoch start: a restarted issuer is always ahead of the sequence an old holder has seen.
    if (!st) { st = { seq: Date.now(), timer: null }; radios.set(radioId, st); }
    stopTimer(st);
    emit(radioId, st, clientId, controlGen);
    st.timer = setIv(() => { if (st.timer) emit(radioId, st, clientId, controlGen); }, LEASE_RENEW_MS);
    if (st.timer && typeof st.timer.unref === "function") st.timer.unref();
  }
  function revoke(radioId) {
    const st = radios.get(radioId);
    if (!st) return;
    stopTimer(st);
    emit(radioId, st, null, null);
  }
  function stop() {
    for (const st of radios.values()) stopTimer(st);
  }
  return { grant, revoke, stop };
}

function createLeaseHolder({ radioId, now = () => performance.now() }) {
  let lastSeq = 0;
  let current = null;
  let acceptedAt = 0;
  function accept(msg) {
    if (!msg || msg.type !== "lease" || msg.radioId !== radioId) return false;
    if (!Number.isSafeInteger(msg.seq) || msg.seq <= lastSeq) return false;
    if (msg.clientId !== null && (typeof msg.clientId !== "string" || !msg.clientId || !Number.isSafeInteger(msg.controlGen))) return false;
    lastSeq = msg.seq;
    acceptedAt = now();
    current = msg.clientId === null ? null : { clientId: msg.clientId, controlGen: msg.controlGen };
    return true;
  }
  function valid() {
    if (!current) return null;
    if (now() - acceptedAt >= LEASE_TTL_MS) return null;
    return { clientId: current.clientId, controlGen: current.controlGen };
  }
  return { accept, valid };
}

module.exports = { LEASE_TTL_MS, LEASE_RENEW_MS, createLeaseIssuer, createLeaseHolder };
