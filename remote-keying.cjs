"use strict";
// v2: which window and press hold the transmission. Each press belongs to one window of one client. Another window can
// release it, but never hold it or take it over, and a press number is used at most once in its window.

const WINDOW_ID = /^[0-9a-f]{32}$/;
const MAX_PRESS = 0xffffffff;
const MAX_WINDOWS = 32;
const IDLE_MS = 10 * 60 * 1000;

const isKey = key => key !== null && typeof key === "object" && typeof key.clientId === "string" && key.clientId !== "" &&
  typeof key.windowId === "string" && WINDOW_ID.test(key.windowId) &&
  Number.isInteger(key.press) && key.press >= 1 && key.press <= MAX_PRESS;

function createKeying({ now = () => performance.now() } = {}) {
  // clientId -> windowId -> { last: highest number used or closed, seen: last activity }
  const clients = new Map();
  let active = null;
  const holds = (clientId, windowId) => active !== null && active.clientId === clientId && active.windowId === windowId;

  // The window's record, or null if the client already has 32 and none can be forgotten. Only a window that has been
  // idle for 10 minutes, and does not hold the press, is forgotten to make room.
  function windowOf(clientId, windowId) {
    const windows = clients.get(clientId) ?? new Map();
    const found = windows.get(windowId);
    if (found) return found;
    const time = now();
    if (windows.size >= MAX_WINDOWS) {
      const idle = [...windows].find(([id, item]) => !holds(clientId, id) && time - item.seen >= IDLE_MS);
      if (!idle) return null;
      windows.delete(idle[0]);
    }
    const record = { last: 0, seen: time };
    windows.set(windowId, record);
    clients.set(clientId, windows);
    return record;
  }

  return {
    start(key) {
      if (!isKey(key) || (active !== null && !holds(key.clientId, key.windowId))) return false;
      const record = windowOf(key.clientId, key.windowId);
      if (!record || key.press <= record.last) return false;
      record.last = key.press;
      record.seen = now();
      active = { clientId: key.clientId, windowId: key.windowId, press: key.press };
      return true;
    },

    owns(key) {
      if (!isKey(key) || !holds(key.clientId, key.windowId) || active.press !== key.press) return false;
      clients.get(key.clientId).get(key.windowId).seen = now();
      return true;
    },

    // Any window of the client releases its press. The number given is closed too, even if it has not started yet.
    release(key) {
      if (!isKey(key)) return;
      // Looked up first, so the window holding the press cannot be forgotten to make room.
      const record = windowOf(key.clientId, key.windowId);
      if (active?.clientId === key.clientId) active = null;
      if (!record) return;
      record.last = Math.max(record.last, key.press);
      record.seen = now();
    },

    clear() {
      active = null;
    },

    forget(clientId) {
      clients.delete(clientId);
      if (active?.clientId === clientId) active = null;
    }
  };
}

module.exports = { createKeying, isKey };
