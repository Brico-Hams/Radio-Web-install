"use strict";
// Test reports go over IPC only while the channel is open: a late one after the test closed it must not crash this agent.
const report = message => { if (process.connected) process.send(message, () => {}); };
// TEST-ONLY entry for `fork`. The installer never packs this file. It is the only place that may open the TX gate
// (allowOpenTxPermit, txEnabled) and it does so only with simulated radios. Options come from --test-options (JSON).
const { runRadioAgent } = require("../../remote-radio-agent.cjs");

const at = process.argv.indexOf("--test-options");
let test = {};
try { if (at >= 0) test = JSON.parse(process.argv[at + 1]); } catch { test = {}; }

const extra = { reconnectMs: 50, pollMs: 20 };
if (test.testTxOpen === true) {
  extra.allowOpenTxPermit = true;
  extra.txEnabled = true;
}
for (const key of ["rigMaxPowerW", "heartbeatTimeoutMs", "txLimitSeconds", "ftxTimeScale", "cwEnabled"]) if (test[key] !== undefined) extra[key] = test[key];

// Simulated receive audio: one packet every 40 ms, each carrying the radio id so a test can tell the radios apart.
function fakeAudio(radioId) {
  const subscribers = new Set();
  let count = 0;
  const timer = setInterval(() => { for (const entry of [...subscribers]) entry.onPacket(Buffer.from(`${radioId}:${count++}`)); }, 40);
  timer.unref?.();
  return { rx: true, tx: false, subscribe(entry) { subscribers.add(entry); return () => subscribers.delete(entry); }, close() { clearInterval(timer); } };
}
if (test.fakeAudio === true) extra.audioService = fakeAudio(process.argv[process.argv.indexOf("--radio-id") + 1]);

// Simulated playback: every packet that reaches the TX sink is reported to the test through IPC.
if (test.fakeTxSink === true) {
  const radioId = process.argv[process.argv.indexOf("--radio-id") + 1];
  extra.audio = {
    createSink: () => ({ write: frame => report({ type: "test-sink", radioId, frame: Buffer.from(frame) }), end() {} }),
    // The station's own FT8/FT4 PCM: only its size and whether the sink was ended early are reported.
    createPcmSink: () => ({ write: frame => report({ type: "test-pcm", radioId, bytes: frame.length }), end(options) { report({ type: "test-pcm-end", radioId, kill: options?.kill === true }); } })
  };
}

const flags = process.argv.slice(2).filter((_, index, all) => all[index - 1] !== "--test-options" && all[index] !== "--test-options");
// Test-only: delays the answer to the first `confirmDelayCount` confirm-rx orders, so a keying request keeps awaiting
// (with a stale confirmation) while other requests run.
let delayLeft = Number.isFinite(test.confirmDelayMs) && test.confirmDelayMs > 0 ? (test.confirmDelayCount ?? Infinity) : 0;
const stopDelayMs = Number.isFinite(test.stopDelayMs) && test.stopDelayMs > 0 ? test.stopDelayMs : 0;
// Test-only: `stopHold` keeps every "stop" order pending, announcing it with "test-stop-held", until the test sends "test-release-stop".
const stopHold = test.stopHold === true;
const heldStops = [];
let stopsReleased = false;
const wrapped = new Map();
const ipc = delayLeft > 0 || stopDelayMs > 0 || stopHold ? {
  get connected() { return process.connected; },
  send: (message, callback) => process.send(message, callback),
  on(event, listener) {
    if (event !== "message") { process.on(event, listener); return; }
    const delayed = message => {
      if (message?.type === "confirm-rx" && delayLeft > 0) { delayLeft -= 1; setTimeout(() => listener(message), test.confirmDelayMs); }
      else if (message?.type === "stop" && stopHold && !stopsReleased) {
        heldStops.push(() => listener(message));
        report({ type: "test-stop-held" });
      } else if (message?.type === "test-release-stop") {
        stopsReleased = true;
        for (const release of heldStops.splice(0)) release();
      } else if (message?.type === "stop" && stopDelayMs > 0) setTimeout(() => listener(message), stopDelayMs);
      else listener(message);
    };
    wrapped.set(listener, delayed);
    process.on("message", delayed);
  },
  off(event, listener) { process.off(event, event === "message" ? wrapped.get(listener) ?? listener : listener); }
} : process;
const running = runRadioAgent({ argv: flags, ipc, exit: code => process.exit(code), extra });
running.start().catch(() => { running.stopRigctld(); process.exit(1); });
