"use strict";
// "RX confirmed" = two consecutive fresh reads of the radio's real state, each under readTimeoutMs,
// all within windowMs of the first read. A stop order being accepted or a cached value never counts.

// Referenced on purpose: the RX confirmation is awaited and must not let the process exit half way.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// `readOnce()` performs one new read: true = receiving, false = transmitting, null = unreadable.
// `last` (extra) tells why the most recent read did not count, for diagnostics only.
async function confirmRx(readOnce, { now = () => performance.now(), readTimeoutMs = 1000, windowMs = 5000, pauseMs = 25 } = {}) {
  // Configuration can only make the confirmation stricter, never looser (design maximums).
  readTimeoutMs = Math.min(readTimeoutMs, 1000);
  windowMs = Math.min(windowMs, 5000);
  const start = now();
  let streak = 0;
  let last = "unreadable";
  while (now() - start < windowMs) {
    const remaining = windowMs - (now() - start);
    const began = now();
    let timer;
    const limit = Math.min(readTimeoutMs, remaining);
    let value;
    try {
      value = await Promise.race([
        Promise.resolve().then(readOnce).catch(() => null),
        new Promise(resolve => { timer = setTimeout(() => resolve(undefined), limit); })
      ]);
    } finally { clearTimeout(timer); }
    const took = now() - began;
    if (value === undefined || took > readTimeoutMs) {
      streak = 0;
      // A read cut short only by the end of the window says nothing about the radio: keep the earlier reason.
      if (took > readTimeoutMs || limit >= readTimeoutMs) last = "slow";
    }
    else if (value === true) {
      streak += 1;
      if (streak >= 2) return { ok: true };
      continue;
    } else { streak = 0; last = value === false ? "tx" : "unreadable"; }
    await sleep(pauseMs);
  }
  return { ok: false, reason: "window", last };
}

module.exports = { confirmRx };
