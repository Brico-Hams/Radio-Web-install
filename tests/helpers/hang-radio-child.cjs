"use strict";
// TEST-ONLY child: reports one receiving state and then ignores every IPC message without exiting (a hung agent).
const say = message => { try { process.send(message); } catch { /* channel closed */ } };
say({ type: "ready", pttReadable: true });
say({ type: "state", radioId: "hung", state: "rx", ptt: false, agentTx: false, rxConfirmedAt: Date.now(), snapshot: { freq: 7_100_000, connected: true } });
setInterval(() => {}, 1000);
process.on("disconnect", () => process.exit(0));
