"use strict";
// v2 key presses (phase 1 task 5). Each TX operation (PTT, tune, CW) reserves one press of one window of one client.
// Only that exact press keeps the radio keyed: another window, an older press or another client cannot hold it.
// A press that was released, even before it started, can never start later. Phase 1 still never transmits: this only
// decides which press owns the PTT once the transmit gate allows it.
const WINDOW_FORMAT = /^[0-9a-f]{32}$/;
const MAX_PRESS = 0xffffffff;
const MAX_WINDOWS = 32;

const validWindow = windowId => typeof windowId === "string" && WINDOW_FORMAT.test(windowId);
const validPress = press => Number.isInteger(press) && press >= 1 && press <= MAX_PRESS;
const validKey = key => Boolean(key) && typeof key.clientId === "string" && key.clientId.length > 0 &&
  validWindow(key.windowId) && validPress(key.press);

function createKeying({ maxWindows = MAX_WINDOWS } = {}) {
  // clientId -> Map(windowId -> last press used or closed). Full clients refuse new windows but keep the old ones.
  const clients = new Map();
  let active = null;

  function windowsOf(clientId, create) {
    let windows = clients.get(clientId);
    if (!windows && create) clients.set(clientId, windows = new Map());
    return windows || null;
  }

  // `idle` says the station is not transmitting at all. A press still marked active then belongs to an operation that
  // ended on its own (CW done, tune finished): it is closed so it cannot lock out every later press.
  function start(key, { idle = false } = {}) {
    if (!validKey(key)) return false;
    if (active && idle) active = null;
    if (active) return false;
    const windows = windowsOf(key.clientId, true);
    const last = windows.get(key.windowId);
    if (last === undefined && windows.size >= maxWindows) return false;
    if (last !== undefined && key.press <= last) return false;
    windows.set(key.windowId, key.press);
    active = { clientId: key.clientId, windowId: key.windowId, press: key.press };
    return true;
  }

  function owns(key) {
    return validKey(key) && active !== null && active.clientId === key.clientId &&
      active.windowId === key.windowId && active.press === key.press;
  }

  // Any window of the owning client may release its press. The press named is also closed in the window named, so a
  // key-down still on its way is refused when it arrives. A release from another window marks the press in that other
  // window, not in the one that held it; that is harmless, because the stop that calls it always ends with pttOff.
  function release(key) {
    if (!validKey(key)) return;
    const windows = windowsOf(key.clientId, false);
    const last = windows?.get(key.windowId);
    if (last !== undefined) { if (key.press > last) windows.set(key.windowId, key.press); }
    else if (windows ? windows.size < maxWindows : true) windowsOf(key.clientId, true).set(key.windowId, key.press);
    if (active && active.clientId === key.clientId && active.press === key.press) active = null;
  }

  function clear() { active = null; }

  function forget(clientId) {
    clients.delete(clientId);
    if (active?.clientId === clientId) active = null;
  }

  const current = () => (active ? { ...active } : null);
  return { start, owns, release, clear, forget, current };
}

module.exports = { createKeying, validWindow, validPress, MAX_PRESS, MAX_WINDOWS };
