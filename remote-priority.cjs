"use strict";
// In-person use has priority (design 16.3). When a radio is keyed by someone at the radio, the system never cuts it:
// it blocks remote TX for the whole resource group and stops any TX the agent itself started on another radio of the group.
// Pure function: the central applies the result.

const idsOf = value => {
  if (value instanceof Set) return new Set(value);
  if (value instanceof Map) return new Set([...value].filter(([, on]) => on === true).map(([id]) => id));
  if (Array.isArray(value)) return new Set(value);
  if (value && typeof value === "object") return new Set(Object.keys(value).filter(id => value[id] === true));
  return new Set();
};

// `groups` is the list of resource groups (arrays of radio ids); `agentTx` says which radios the agent is keying.
function onLocalTx(radioId, { groups = [], agentTx = [] } = {}) {
  const group = (Array.isArray(groups) ? groups : []).find(members => Array.isArray(members) && members.includes(radioId)) ?? [radioId];
  const keyed = idsOf(agentTx);
  return {
    block: [...group],
    // The in-person radio never gets a stop: it was not keyed by the agent.
    stop: group.filter(id => id !== radioId && keyed.has(id)),
    log: `Uso en persona en el equipo ${radioId}: transmisión remota bloqueada en su grupo.`
  };
}

module.exports = { onLocalTx };
