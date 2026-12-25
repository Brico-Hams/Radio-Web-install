"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const pf = require("../remote-preflight.cjs");

const CTX = { bandsOf: hz => (hz >= 7e6 && hz <= 7.3e6 ? "40m" : null), supported: ["voice", "ft8"] };
const RUN = { radioId: "r1", freqHz: 7074000, powerLimitW: 10, swrLimit: 2, modes: ["voice", "ft8"], callsign: "ea5kao", ownerPresent: true, dummyLoad: true };

function fakeIo(overrides = {}) {
  const calls = [];
  let t = 0;
  const io = {
    calls,
    now: () => (t += 10),
    async identify() { calls.push("identify"); return { model: "FTX-1", firmware: "1.0" }; },
    async readRx() { calls.push("readRx"); return { freqHz: calls.includes("setFreq") ? RUN.freqHz : 14074000, mode: "USB", smeter: 3 }; },
    async setFreq(hz) { calls.push("setFreq"); },
    async setMode() { calls.push("setMode"); },
    async rxAudio() { calls.push("rxAudio"); return { configured: true, packets: 50 }; },
    async menuRead() { calls.push("menuRead"); return { listed: 12, read: 12, unavailable: 0, failed: 0 }; },
    async menuWrite() { calls.push("menuWrite"); return { listed: 1, id: "m1", label: "Beep", from: "00", to: "01", written: true, restored: true }; },
    async transmit(mode, { onSample }) {
      calls.push(`tx:${mode}`);
      onSample({ powerW: 8, swr: 1.3, alc: 0.1 });
      onSample({ powerW: 9, swr: 1.4, alc: 0.2 });
      return { keyed: true, released: true, rxConfirmedMs: 300 };
    },
    async restore(previous) { calls.push(["restore", previous]); },
    async release() { calls.push("release"); },
    ...overrides
  };
  return io;
}
const stepOf = (report, id) => report.steps.find(step => step.id === id);

test("validateRun refuses without the owner's marks or outside the bands", () => {
  assert.equal(pf.validateRun(RUN, CTX).swrLimit, 2);
  for (const bad of [{ ownerPresent: false }, { dummyLoad: false }, { freqHz: 14074000 }, { swrLimit: 3.5 }, { swrLimit: 1.2 }, { modes: ["cw"] }, { modes: [] },
    { modes: ["voice", "voice"] }, { powerLimitW: 0 }, { powerLimitW: 20_000 }, { extra: 1 }, { callsign: "" }, { callsign: "NOT A CALL" }, { callsign: null }])
    assert.throws(() => pf.validateRun({ ...RUN, ...bad }, CTX), pf.PreflightError, JSON.stringify(bad));
  assert.throws(() => pf.validateRun(null, CTX), pf.PreflightError);
  assert.equal(pf.validateRun(RUN, CTX).callsign, "EA5KAO");
  assert.equal(pf.validateRun({ ...RUN, modes: ["voice"], callsign: "" }, CTX).callsign, "", "voice alone needs no callsign");
});

test("evaluateTxSamples fails on the first sample over a limit", () => {
  const limits = { powerLimitW: 10, swrLimit: 2 };
  const ok = pf.evaluateTxSamples([{ powerW: 9, swr: 1.4, alc: 0.2 }], limits);
  assert.equal(ok.status, "ok");
  assert.equal(ok.maxPowerW, 9);
  assert.match(pf.evaluateTxSamples([{ powerW: 12, swr: 1.2, alc: null }], limits).reason, /potencia/i);
  assert.match(pf.evaluateTxSamples([{ powerW: 5, swr: 2.4, alc: null }], limits).reason, /ROE 2\.4 con 5 W/);
  assert.match(pf.evaluateTxSamples([{ powerW: null, swr: 2.4, alc: null }], limits).reason, /ROE 2\.4 por encima/);
  assert.equal(pf.evaluateTxSamples([{ powerW: null, swr: null, alc: null }], limits).status, "ok", "no meters is not a failure");
});

test("runPreflight: all modes pass, restores and releases", async () => {
  const io = fakeIo();
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX));
  assert.equal(report.outcome, "complete");
  assert.deepEqual(report.steps.map(step => step.id), ["identify", "rx-freq", "rx-audio", "menu", "menu-write", "tx-voice", "tx-ft8", "restore"]);
  assert.ok(report.steps.every(step => step.status === "ok"), JSON.stringify(report.steps));
  assert.deepEqual(io.calls.find(call => Array.isArray(call)), ["restore", { freqHz: 14074000, mode: "USB" }]);
  assert.equal(io.calls.filter(call => call === "release").length, 1);
  assert.equal(stepOf(report, "tx-voice").values.maxPowerW, 9);
});

test("runPreflight: a TX failure stops the remaining TX steps", async () => {
  let stopped = null;
  const io = fakeIo({
    async transmit(mode, { onSample }) {
      io.calls.push(`tx:${mode}`);
      stopped = onSample({ powerW: 15, swr: 1.2, alc: null });
      return { keyed: true, released: true, rxConfirmedMs: 200 };
    }
  });
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX));
  assert.equal(stopped, false, "onSample asks to stop");
  assert.equal(stepOf(report, "tx-voice").status, "fail");
  assert.equal(stepOf(report, "tx-ft8").status, "skipped");
  assert.ok(!io.calls.includes("tx:ft8"));
  assert.equal(report.outcome, "failed");
  assert.ok(io.calls.includes("release") && io.calls.some(call => Array.isArray(call)));
});

test("runPreflight: abort while keyed gives cancelled and still restores", async () => {
  const controller = new AbortController();
  const io = fakeIo({
    async transmit(mode) { io.calls.push(`tx:${mode}`); controller.abort(); return { keyed: true, released: true, rxConfirmedMs: 100 }; }
  });
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX), { signal: controller.signal });
  assert.equal(report.outcome, "cancelled");
  assert.ok(!io.calls.includes("tx:ft8"));
  assert.ok(io.calls.includes("release"));
});

test("runPreflight: an io error gives interrupted and still releases", async () => {
  const io = fakeIo({ async menuRead() { throw new Error("link lost"); } });
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX));
  assert.equal(report.outcome, "interrupted");
  assert.ok(io.calls.includes("release"));
});

test("runPreflight: the menu step reads real values; none readable fails it without stopping TX", async () => {
  const ok = await pf.runPreflight(fakeIo(), pf.validateRun(RUN, CTX));
  assert.deepEqual(stepOf(ok, "menu"), { id: "menu", status: "ok", values: { listed: 12, read: 12, unavailable: 0, failed: 0 }, reason: null });
  const broken = await pf.runPreflight(fakeIo({ async menuRead() { return { listed: 15, read: 0, unavailable: 0, failed: 15 }; } }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(broken, "menu").status, "fail");
  assert.match(stepOf(broken, "menu").reason, /menú/);
  assert.equal(stepOf(broken, "tx-voice").status, "ok", "a menu read failure does not stop the TX tests");
  assert.equal(broken.outcome, "failed");
  const empty = await pf.runPreflight(fakeIo({ async menuRead() { return { listed: 0, read: 0, unavailable: 0, failed: 0 }; } }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(empty, "menu").status, "n/a");
});

test("runPreflight: RX not confirmed within 2 s fails the mode", async () => {
  const io = fakeIo({ async transmit(mode, { onSample }) { onSample({ powerW: 5, swr: 1.1, alc: null }); return { keyed: true, released: true, rxConfirmedMs: 2500 }; } });
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX));
  assert.equal(stepOf(report, "tx-voice").status, "fail");
  assert.match(stepOf(report, "tx-voice").reason, /RX/);
});

test("runPreflight: no RX audio device and no menu are n/a, a radio that never keys fails", async () => {
  const io = fakeIo({
    async rxAudio() { return { configured: false, packets: 0 }; },
    async menuRead() { return null; },
    async transmit() { return { keyed: false, released: true, rxConfirmedMs: 100 }; }
  });
  const report = await pf.runPreflight(io, pf.validateRun(RUN, CTX));
  assert.equal(stepOf(report, "rx-audio").status, "n/a");
  assert.equal(stepOf(report, "menu").status, "n/a");
  assert.equal(stepOf(report, "tx-voice").status, "fail");
});

test("toMarkdown names every step and the outcome; fingerprint is order independent", async () => {
  const report = await pf.runPreflight(fakeIo(), pf.validateRun(RUN, CTX));
  const md = pf.toMarkdown(report);
  assert.match(md, /tx-voice/);
  assert.match(md, /complete/);
  assert.match(md, /Indicativo: EA5KAO/);
  assert.doesNotMatch(pf.toMarkdown({ ...report, run: { ...report.run, callsign: "" } }), /Indicativo/);
  assert.equal(pf.fingerprint({ a: 1, b: { c: 2, d: 3 } }), pf.fingerprint({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(pf.fingerprint({ a: 1 }), pf.fingerprint({ a: 2 }));
});

test("runPreflight: the menu-write step writes one setting, reads it back and restores it; failures do not stop TX", async () => {
  const done = { listed: 1, id: "ic-7610-1a05-0028", label: "Function > RF/SQL Control", from: "00", to: "01", written: true, restored: true };
  const ok = await pf.runPreflight(fakeIo({ async menuWrite() { return done; } }), pf.validateRun(RUN, CTX));
  assert.deepEqual(stepOf(ok, "menu-write"), { id: "menu-write", status: "ok", values: done, reason: null });
  assert.equal(ok.outcome, "complete");
  const none = await pf.runPreflight(fakeIo({ async menuWrite() { return null; } }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(none, "menu-write").status, "n/a");
  const old = await pf.runPreflight(fakeIo({ menuWrite: undefined }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(old, "menu-write").status, "n/a", "an io without menuWrite");
  const notRestored = await pf.runPreflight(fakeIo({ async menuWrite() { return { ...done, restored: false }; } }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(notRestored, "menu-write").status, "fail");
  assert.match(stepOf(notRestored, "menu-write").reason, /restaur/);
  assert.equal(stepOf(notRestored, "tx-voice").status, "ok");
  const refused = await pf.runPreflight(fakeIo({ async menuWrite() { return { ...done, written: false, restored: true, error: "Read-back mismatch" }; } }), pf.validateRun(RUN, CTX));
  assert.equal(stepOf(refused, "menu-write").status, "fail");
  assert.match(stepOf(refused, "menu-write").reason, /Read-back mismatch/);
  assert.match(pf.toMarkdown(ok), /menu-write \| ok/);
});

test("a radio that has an SWR meter must give at least one reading; without one the TX was not measured", () => {
  const limits = { powerLimitW: 10, swrLimit: 2 };
  const blind = pf.evaluateTxSamples([{ powerW: 5, swr: null, alc: null }], limits, { swrMeter: true, final: true });
  assert.deepEqual([blind.status, blind.reason], ["fail", "No se pudo leer la ROE durante la transmisión: la protección iba a ciegas."]);
  assert.equal(pf.evaluateTxSamples([], limits, { swrMeter: true, final: true }).status, "fail");
  assert.equal(pf.evaluateTxSamples([{ powerW: 5, swr: 1, alc: null }], limits, { swrMeter: true, final: true }).status, "ok");
  assert.equal(pf.evaluateTxSamples([{ powerW: 5, swr: null, alc: null }], limits, { swrMeter: false, final: true }).status, "ok");
});

test("a transmission whose meter stays at 0 W does not pass; without a meter it does, and CW has gaps", async () => {
  const run = async (mode, powerW) => {
    const io = fakeIo({ async transmit(_, { onSample }) { onSample({ powerW, swr: 1.1, alc: null }); return { keyed: true, released: true, rxConfirmedMs: 100 }; } });
    return (await pf.runPreflight(io, { ...RUN, modes: [mode] })).steps.find(step => step.id === `tx-${mode}`);
  };
  const silent = await run("voice", 0);
  assert.equal(silent.status, "fail");
  assert.equal(silent.values.trace, "0/1.1");
  assert.match(silent.reason, /0 W/);
  assert.equal((await run("voice", null)).status, "ok");
  assert.equal((await run("cw", 0)).status, "ok");
});
