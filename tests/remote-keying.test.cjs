"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createKeying, validWindow, validPress, MAX_PRESS } = require("../remote-keying.cjs");

const W1 = "0123456789abcdef0123456789abcdef";
const W2 = "fedcba9876543210fedcba9876543210";
const win = n => n.toString(16).padStart(32, "0");

test("another window cannot hold or take over a press", () => {
  const k = createKeying();
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W2, press: 1 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), false);
  assert.equal(k.start({ clientId: "b", windowId: W1, press: 2 }), false);
});

test("a late key-down after its release is refused, and presses only go up", () => {
  const k = createKeying();
  k.release({ clientId: "a", windowId: W1, press: 7 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 7 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 6 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 8 }), true);
  k.release({ clientId: "a", windowId: W1, press: 8 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 8 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 9 }), true);
});

test("an older press of the same window does not own a newer one", () => {
  const k = createKeying();
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  k.release({ clientId: "a", windowId: W1, press: 1 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 2 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), false);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 2 }), true);
});

test("any window of the client can release its press; another client cannot", () => {
  const k = createKeying();
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  k.release({ clientId: "b", windowId: W1, press: 1 });
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), true);
  k.release({ clientId: "a", windowId: W2, press: 1 });
  assert.equal(k.current(), null);
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), false, "the release closed press 1 of W2 too");
});

test("invalid windows and presses are refused", () => {
  const k = createKeying();
  for (const press of [0, MAX_PRESS + 1, "1", undefined, 1.5, -1, null]) {
    assert.equal(k.start({ clientId: "a", windowId: W1, press }), false, String(press));
    assert.equal(validPress(press), false);
  }
  for (const windowId of ["", "0123", W1.toUpperCase(), `${W1}0`, undefined, 7]) {
    assert.equal(k.start({ clientId: "a", windowId, press: 1 }), false, String(windowId));
    assert.equal(validWindow(windowId), false);
  }
  assert.equal(k.start({ clientId: "", windowId: W1, press: 1 }), false);
  assert.equal(k.start(null), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: MAX_PRESS }), true);
});

test("32 windows per client: new ones are refused but the old ones are not forgotten", () => {
  const k = createKeying();
  for (let i = 1; i <= 32; i++) {
    assert.equal(k.start({ clientId: "a", windowId: win(i), press: 5 }), true);
    k.release({ clientId: "a", windowId: win(i), press: 5 });
  }
  assert.equal(k.start({ clientId: "a", windowId: win(33), press: 1 }), false);
  assert.equal(k.start({ clientId: "a", windowId: win(1), press: 5 }), false, "window 1 still remembers press 5");
  assert.equal(k.start({ clientId: "a", windowId: win(1), press: 6 }), true);
  assert.equal(k.start({ clientId: "b", windowId: win(33), press: 1 }), false, "busy with a's press");
});

test("clear drops the active press; forget drops a client's windows", () => {
  const k = createKeying();
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 3 }), true);
  k.clear();
  assert.equal(k.current(), null);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 3 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 4 }), true);
  k.forget("a");
  assert.equal(k.current(), null);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true, "a new session starts from scratch");
});

test("an idle station closes a press left active by an operation that ended on its own", () => {
  const k = createKeying();
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.start({ clientId: "b", windowId: W1, press: 1 }), false, "busy: still refused");
  assert.equal(k.start({ clientId: "b", windowId: W1, press: 1 }, { idle: true }), true);
  assert.deepEqual(k.current(), { clientId: "b", windowId: W1, press: 1 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }, { idle: true }), false, "the stale press stays closed");
});
