"use strict";
// Shared-resource groups (phase 2a): radios that share an antenna, amplifier or any other resource can never transmit
// at the same time. Missing data always means "shares with everyone", and only the administrator can say otherwise.
// The physical-disconnection mark lives in memory only: it is never saved, so a restart or a restored backup drops it.

// A radio forms its own group only when the administrator confirmed (isolated) a complete list of resources.
// `radios` must be ALL the radios of the agent's station: a missing radio would be treated as unrelated to the rest.
function groupsOf(radios) {
  const seen = new Set();
  const list = (Array.isArray(radios) ? radios : []).filter(radio => {
    if (!radio || seen.has(radio.radioId)) return false;
    seen.add(radio.radioId);
    return true;
  });
  const ids = list.map(radio => radio.radioId);
  const parent = new Map(ids.map(id => [id, id]));
  const root = id => {
    let current = id;
    while (parent.get(current) !== current) current = parent.get(current);
    return current;
  };
  const join = (a, b) => {
    const rootA = root(a);
    const rootB = root(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };
  const isCommon = radio => radio.isolated !== true || !Array.isArray(radio.resources);
  const common = list.filter(isCommon);
  for (const radio of common) join(common[0].radioId, radio.radioId);
  const owner = new Map();
  for (const radio of list) {
    if (!Array.isArray(radio.resources)) continue;
    for (const resource of radio.resources) {
      if (owner.has(resource)) join(owner.get(resource), radio.radioId);
      else owner.set(resource, radio.radioId);
    }
  }
  const groups = new Map();
  for (const id of ids) {
    const key = root(id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  return [...groups.values()];
}

const DEFAULT_MAX_RX_AGE_MS = 10_000;

// `states` maps radioId -> { state, rxConfirmedAt } (rxConfirmedAt in performance.now() style). The only disconnection
// mark is the in-memory one set through markDisconnected.
function createGroupTx({ groupsOf: getGroups, now = () => performance.now(), maxRxAgeMs = DEFAULT_MAX_RX_AGE_MS }) {
  if (typeof getGroups !== "function") throw new TypeError("groupsOf is required");
  const active = new Map();
  const marks = new Set();
  const confirmedRx = entry => {
    if (entry?.state !== "rx" || !Number.isFinite(entry.rxConfirmedAt)) return false;
    const age = now() - entry.rxConfirmedAt;
    return Number.isFinite(age) && age >= 0 && age <= maxRxAgeMs;
  };

  return {
    // Does not reserve anything.
    check(radioId, states) {
      const group = getGroups().find(members => members.includes(radioId));
      if (!group) return { ok: false, reason: "RADIO_UNKNOWN" };
      if (active.has(radioId)) return { ok: false, reason: "ALREADY_TRANSMITTING" };
      if (group.some(id => active.has(id))) return { ok: false, reason: "GROUP_BUSY" };
      if (!confirmedRx(states?.get(radioId))) return { ok: false, reason: "RADIO_NOT_RX" };
      for (const id of group) {
        if (id === radioId) continue;
        const entry = states?.get(id);
        // A mark only exempts a radio that is offline or absent; in any other state it is dropped and rx is required.
        if (marks.has(id)) {
          if (!entry || entry.state === "offline") continue;
          marks.delete(id);
        }
        if (!confirmedRx(entry)) return { ok: false, reason: "GROUP_NOT_RX" };
      }
      return { ok: true };
    },

    // Check + reserve in one synchronous step, so two calls in the same tick cannot both succeed. Call it only after
    // txPermit passed; the caller MUST call end(radioId) on every exit path (error, release, disconnect, timeout).
    tryBegin(radioId, states) {
      const result = this.check(radioId, states);
      if (result.ok) active.set(radioId, { radioId, at: now() });
      return result;
    },

    end(radioId) {
      active.delete(radioId);
    },

    // For central shutdown or restart.
    endAll() {
      active.clear();
    },

    markDisconnected(radioId) {
      marks.add(radioId);
    },

    radioAppeared(radioId) {
      marks.delete(radioId);
    },

    radioConfigChanged(radioId) {
      marks.delete(radioId);
    },

    isMarked: radioId => marks.has(radioId)
  };
}

module.exports = { groupsOf, createGroupTx };
