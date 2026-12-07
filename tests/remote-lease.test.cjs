"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { LEASE_TTL_MS, LEASE_RENEW_MS, createLeaseIssuer, createLeaseHolder } = require("../remote-lease.cjs");

function fakeClock() {
  let t = 1000;
  return { now: () => t, advance: (ms) => { t += ms; } };
}
const lease = (o = {}) => ({ type: "lease", radioId: "r1", clientId: "c1", controlGen: 3, seq: 1, ...o });

test("constants match the design", () => {
  assert.equal(LEASE_TTL_MS, 2000);
  assert.equal(LEASE_RENEW_MS, 500);
});

test("a lease lives 2 s without renewals", () => {
  const clock = fakeClock();
  const h = createLeaseHolder({ radioId: "r1", now: clock.now });
  assert.equal(h.valid(), null);
  assert.equal(h.accept(lease()), true);
  clock.advance(1999);
  assert.deepEqual(h.valid(), { clientId: "c1", controlGen: 3 });
  clock.advance(1);
  assert.equal(h.valid(), null);
});

test("replayed, reordered or foreign leases are ignored", () => {
  const clock = fakeClock();
  const h = createLeaseHolder({ radioId: "r1", now: clock.now });
  assert.equal(h.accept(lease({ seq: 5 })), true);
  assert.equal(h.accept(lease({ seq: 5 })), false);
  assert.equal(h.accept(lease({ seq: 4 })), false);
  assert.equal(h.accept(lease({ radioId: "r2", seq: 9 })), false);
  assert.equal(h.accept(null), false);
  assert.equal(h.accept(lease({ seq: "x" })), false);
  assert.deepEqual(h.valid(), { clientId: "c1", controlGen: 3 });
});

test("a lease with clientId null revokes", () => {
  const clock = fakeClock();
  const h = createLeaseHolder({ radioId: "r1", now: clock.now });
  h.accept(lease({ seq: 1 }));
  assert.equal(h.accept(lease({ seq: 2, clientId: null })), true);
  assert.equal(h.valid(), null);
});

function fakeIssuer(extra = {}) {
  const sent = [];
  const timers = [];
  const issuer = createLeaseIssuer({
    send: (m) => sent.push(m),
    setInterval: (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearInterval: (t) => { t.cleared = true; },
    ...extra,
  });
  return { issuer, sent, timers };
}

test("the issuer renews every 500 ms and revokes at once", (t) => {
  t.mock.method(Date, "now", () => 5_000_000);
  const { issuer, sent, timers } = fakeIssuer();
  issuer.grant("r1", { clientId: "c1", controlGen: 3 });
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 500);
  assert.equal(sent.length, 1);
  for (let i = 0; i < 3; i++) timers[0].fn();
  assert.equal(sent.length, 4);
  const base = sent[0].seq;
  assert.deepEqual(sent.map((m) => m.seq), [base, base + 1, base + 2, base + 3]);
  assert.deepEqual(sent[0], { type: "lease", radioId: "r1", clientId: "c1", controlGen: 3, seq: base });

  issuer.revoke("r1");
  const last = sent[sent.length - 1];
  assert.equal(last.clientId, null);
  assert.equal(last.seq, base + 4);
  assert.equal(timers[0].cleared, true);

  // Nothing is sent after the revoke, even if the cleared timer fires once more.
  const n = sent.length;
  timers[0].fn();
  assert.equal(sent.length, n);

  issuer.grant("r1", { clientId: "c2", controlGen: 4 });
  assert.equal(sent[sent.length - 1].seq, base + 5);
  issuer.stop();
  assert.equal(timers[timers.length - 1].cleared, true);
});

test("a restarted issuer starts ahead of an old holder", (t) => {
  let wall = 1_000_000;
  t.mock.method(Date, "now", () => wall);
  const old = fakeIssuer();
  old.issuer.grant("r1", { clientId: "c1", controlGen: 1 });
  for (let i = 0; i < 5; i++) old.timers[0].fn();
  const holder = createLeaseHolder({ radioId: "r1", now: () => 0 });
  for (const m of old.sent) assert.equal(holder.accept(m), true);
  wall += 60_000;
  const next = fakeIssuer();
  next.issuer.grant("r1", { clientId: "c2", controlGen: 1 });
  assert.equal(holder.accept(next.sent[0]), true);
  assert.deepEqual(holder.valid(), { clientId: "c2", controlGen: 1 });
});

test("a failing send stops that radio's timer without throwing", () => {
  let fail = false;
  const sent = [];
  const { issuer, timers } = fakeIssuer({ send: (m) => { if (fail) throw new Error("ipc closed"); sent.push(m); } });
  issuer.grant("r1", { clientId: "c1", controlGen: 1 });
  issuer.grant("r2", { clientId: "c2", controlGen: 1 });
  fail = true;
  assert.doesNotThrow(() => timers[0].fn());
  assert.equal(timers[0].cleared, true);
  assert.equal(timers[1].cleared, false);
  assert.doesNotThrow(() => issuer.revoke("r1"));
  assert.doesNotThrow(() => issuer.grant("r3", { clientId: "c3", controlGen: 1 }));
  issuer.stop();
});

test("the default holder clock is performance.now, immune to wall clock jumps", (t) => {
  let mono = 100;
  t.mock.method(performance, "now", () => mono);
  const h = createLeaseHolder({ radioId: "r1" });
  h.accept(lease());
  const realNow = Date.now();
  t.mock.method(Date, "now", () => realNow + 3600 * 1000);
  mono += 1999;
  assert.deepEqual(h.valid(), { clientId: "c1", controlGen: 3 });
  mono += 1;
  assert.equal(h.valid(), null);
});