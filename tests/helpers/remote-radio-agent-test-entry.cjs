"use strict";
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
for (const key of ["rigMaxPowerW", "heartbeatTimeoutMs", "txLimitSeconds"]) if (test[key] !== undefined) extra[key] = test[key];

const flags = process.argv.slice(2).filter((_, index, all) => all[index - 1] !== "--test-options" && all[index] !== "--test-options");
const running = runRadioAgent({ argv: flags, ipc: process, exit: code => process.exit(code), extra });
running.start().catch(() => { running.stopRigctld(); process.exit(1); });
