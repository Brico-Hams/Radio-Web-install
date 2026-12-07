"use strict";
// TEST-ONLY child for the supervisor tests. It speaks IPC only: it opens no port, no serial device and no rigctld.
// FAKE_MODE: "ok" (reports state), "hang" (says ready once, then ignores everything), "crash" (exits right after ready).
// FAKE_RIGCTLD_PID: announces this number as its rigctld PID (never a real process).
// FAKE_STOP_DELAY_MS: delay before answering a stop order; "never" ignores it.
const mode = process.env.FAKE_MODE || "ok";
const stopDelay = process.env.FAKE_STOP_DELAY_MS || "0";
const say = message => { try { process.send(message); } catch { /* channel closed */ } };

say({ type: "ready", pttReadable: true });
if (process.env.FAKE_RIGCTLD_PID) say({ type: "rigctld", pid: Number(process.env.FAKE_RIGCTLD_PID) });
if (mode === "crash") setTimeout(() => process.exit(1), 30);
else if (mode === "hang") setInterval(() => {}, 1000);
else {
  const report = () => say({ type: "state", radioId: "fake", state: "rx", ptt: false });
  report();
  setInterval(report, 100);
  process.on("message", message => {
    if (message?.type !== "stop" || stopDelay === "never") return;
    setTimeout(() => say({ type: "reply", id: message.id, status: 200, body: { ok: true } }), Number(stopDelay));
  });
  process.on("disconnect", () => process.exit(0));
}
