"use strict";
// Control table: one controller per radio, one radio per client (agent-wide).
// Everything is synchronous; the agent is single-threaded so claims cannot race.

const RADIO_STATES = Object.freeze(["unknown", "rx", "tx", "rx-only", "blocked", "offline", "maintenance"]);
const CONTROLLABLE = new Set(["rx", "rx-only"]);

function createControlTable({ now } = {}) {
  const byRadio = new Map(); // radioId -> { clientId, controlGen, switching }
  const byClient = new Map(); // clientId -> radioId
  const blocked = new Set(); // radios whose RX could not be confirmed on release
  const listeners = [];
  let gen = 0;

  function emit(ev) {
    if (typeof now === "function") ev.at = now();
    for (const fn of listeners.slice()) {
      try { fn(ev); } catch { /* a listener must never break the table */ }
    }
  }

  function claim(clientId, radioId, { stateOf } = {}) {
    const own = byClient.get(clientId);
    if (own && own !== radioId) return { ok: false, reason: "other-radio" };
    const cur = byRadio.get(radioId);
    if (cur && cur.clientId !== clientId) return { ok: false, reason: "busy" };
    if (blocked.has(radioId)) return { ok: false, reason: "not-controllable" };
    const state = typeof stateOf === "function" ? stateOf(radioId) : undefined;
    if (!CONTROLLABLE.has(state)) return { ok: false, reason: "not-controllable" };
    if (cur && cur.switching) return { ok: false, reason: "switching" };
    if (cur) return { ok: true, controlGen: cur.controlGen };
    gen += 1;
    byRadio.set(radioId, { clientId, controlGen: gen, switching: false });
    byClient.set(clientId, radioId);
    emit({ type: "claim", radioId, clientId, controlGen: gen });
    return { ok: true, controlGen: gen };
  }

  function holder(radioId) {
    const h = byRadio.get(radioId);
    return h ? { clientId: h.clientId, controlGen: h.controlGen } : null;
  }

  function radioOf(clientId) {
    return byClient.get(clientId) || null;
  }

  function beginSwitch(clientId, { controlGen } = {}) {
    const h = byRadio.get(byClient.get(clientId));
    if (h && h.controlGen === controlGen) h.switching = true;
  }

  function finishRelease(clientId, { confirmed, controlGen } = {}) {
    const radioId = byClient.get(clientId);
    const h = radioId && byRadio.get(radioId);
    // A late confirmation of an older control must not touch the current one.
    if (!h || h.controlGen !== controlGen) return;
    h.switching = false;
    if (confirmed === true) {
      byRadio.delete(radioId);
      byClient.delete(clientId);
      clearBlocked(radioId);
      emit({ type: "release", radioId, clientId, controlGen: h.controlGen });
    } else {
      blocked.add(radioId);
      emit({ type: "blocked", radioId, clientId, controlGen: h.controlGen });
    }
  }

  function drop(radioId, reason) {
    const h = byRadio.get(radioId);
    if (!h) return;
    byRadio.delete(radioId);
    byClient.delete(h.clientId);
    emit({ type: "drop", radioId, clientId: h.clientId, controlGen: h.controlGen, reason });
  }

  const isBlocked = (radioId) => blocked.has(radioId);

  function clearBlocked(radioId) {
    if (blocked.delete(radioId)) emit({ type: "unblocked", radioId });
  }

  // Blocks a radio without a holder (restart restore, or a kill whose PTT release was not confirmed).
  function restoreBlocked(radioId) {
    if (blocked.has(radioId)) return;
    blocked.add(radioId);
    emit({ type: "blocked", radioId });
  }

  function onChange(fn) {
    if (typeof fn === "function") listeners.push(fn);
  }

  return { claim, holder, radioOf, beginSwitch, finishRelease, drop, isBlocked, clearBlocked, restoreBlocked, onChange };
}

module.exports = { createControlTable, RADIO_STATES };
