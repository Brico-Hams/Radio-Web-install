"use strict";
// Pure tests: nothing here listens, connects or touches a radio.
require("./helpers/net-guard.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createKeying } = require("../remote-keying.cjs");

const W1 = "0123456789abcdef0123456789abcdef";
const W2 = "fedcba9876543210fedcba9876543210";
const windowNo = n => n.toString(16).padStart(32, "0");

let k;
test.beforeEach(() => { k = createKeying(); });

test("another window cannot hold or take over a press", () => {
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W2, press: 1 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), false);
  assert.equal(k.start({ clientId: "b", windowId: W1, press: 2 }), false);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), true);
});

test("a late key-down after its release is refused", () => {
  k.release({ clientId: "a", windowId: W1, press: 7 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 7 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 6 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 8 }), true);
});

test("a press number is used once in its window, and a new press of that window replaces the old one", () => {
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 3 }), true);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 3 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 4 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 3 }), false);
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 4 }), true);
  k.clear();
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 4 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 4 }), false, "clearing never reopens a number");
  // Each window and client counts on its own.
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), true);
  k.clear();
  assert.equal(k.start({ clientId: "b", windowId: W1, press: 1 }), true);
});

test("any window of the client releases the press, and only the client's own numbers are closed", () => {
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  k.release({ clientId: "b", windowId: W1, press: 5 });
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), true, "another client's release changes nothing of this client");
  k.release({ clientId: "a", windowId: W2, press: 1 });
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 1 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), false, "the release also closed that window's number");
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 5 }), true, "client b closed nothing of client a");
});

test("only whole numbers from 1 to 4294967295 and 32 lowercase hex characters are accepted", () => {
  const bad = [
    { press: 0 }, { press: 4294967296 }, { press: "1" }, { press: undefined }, { press: 1.5 }, { press: -1 }, { press: NaN },
    { windowId: W1.toUpperCase() }, { windowId: W1.slice(1) }, { windowId: `${W1}0` }, { windowId: undefined }, { windowId: 1 },
    { clientId: "" }, { clientId: undefined }, { clientId: 5 }
  ];
  for (const change of bad) {
    const key = { clientId: "a", windowId: W1, press: 1, ...change };
    assert.equal(k.start(key), false, JSON.stringify(change));
    assert.equal(k.owns(key), false, JSON.stringify(change));
    assert.doesNotThrow(() => k.release(key));
  }
  assert.equal(k.start(undefined), false);
  assert.equal(k.owns(null), false);
  assert.doesNotThrow(() => k.release());
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 4294967295 }), true);
});

test("at most 32 windows per client; an older one is forgotten only after 10 idle minutes, never while active", () => {
  let clock = 0;
  k = createKeying({ now: () => clock });
  for (let n = 1; n <= 32; n += 1) {
    assert.equal(k.start({ clientId: "a", windowId: windowNo(n), press: 5 }), true);
    k.release({ clientId: "a", windowId: windowNo(n), press: 5 });
  }
  assert.equal(k.start({ clientId: "a", windowId: windowNo(33), press: 1 }), false, "full: new windows are refused");
  k.release({ clientId: "a", windowId: windowNo(33), press: 1 });
  assert.equal(k.start({ clientId: "b", windowId: windowNo(33), press: 1 }), true, "the limit is per client");
  k.clear();
  // The old windows are still remembered: their used numbers stay closed.
  for (let n = 1; n <= 32; n += 1) assert.equal(k.start({ clientId: "a", windowId: windowNo(n), press: 5 }), false);
  clock += 10 * 60_000 - 1;
  assert.equal(k.start({ clientId: "a", windowId: windowNo(33), press: 1 }), false, "not idle for 10 minutes yet");
  // Window 1 is used again, so it is not idle; window 2 becomes the one to forget.
  clock += 1;
  assert.equal(k.start({ clientId: "a", windowId: windowNo(1), press: 6 }), true);
  assert.equal(k.start({ clientId: "a", windowId: windowNo(1), press: 7 }), true);
  assert.equal(k.start({ clientId: "a", windowId: windowNo(33), press: 1 }), false, "another window is held");
  k.clear();
  assert.equal(k.start({ clientId: "a", windowId: windowNo(33), press: 1 }), true);
  k.clear();
  assert.equal(k.start({ clientId: "a", windowId: windowNo(1), press: 7 }), false, "the active window was not forgotten");
  assert.equal(k.start({ clientId: "a", windowId: windowNo(2), press: 1 }), true, "the forgotten window starts again");
});

test("an active window is never forgotten to make room", () => {
  let clock = 0;
  k = createKeying({ now: () => clock });
  for (let n = 2; n <= 32; n += 1) k.release({ clientId: "a", windowId: windowNo(n), press: 1 });
  assert.equal(k.start({ clientId: "a", windowId: windowNo(1), press: 1 }), true);
  clock += 3_600_000;
  // Every window is idle, but the one holding the press is not forgotten when a release needs room.
  k.release({ clientId: "a", windowId: windowNo(33), press: 1 });
  assert.equal(k.owns({ clientId: "a", windowId: windowNo(1), press: 1 }), false, "the release ended the press");
  assert.equal(k.start({ clientId: "a", windowId: windowNo(1), press: 1 }), false, "the window that was active keeps its numbers");
  assert.equal(k.start({ clientId: "a", windowId: windowNo(33), press: 1 }), false, "the new window was remembered");
  assert.equal(k.start({ clientId: "a", windowId: windowNo(2), press: 1 }), true, "the idle window was forgotten");
});

test("forget removes a client's windows and its press", () => {
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 3 }), true);
  k.forget("b");
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 3 }), true);
  k.forget("a");
  assert.equal(k.owns({ clientId: "a", windowId: W1, press: 3 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
});
