"use strict";
// TEST-ONLY child for tests/remote-2a-e2e.test.cjs: one simulated rigctld in its own process, so a test can kill it
// like a real one. It records every PTT change with a wall-clock time. It talks to the parent over IPC only.
const { fakeRigctld } = require("./remote-v2.cjs");

let rig = null;
let current = 0;
const history = [];

const commands = {
  async start({ freq = 7_100_000 } = {}) {
    rig = await fakeRigctld();
    rig.freq = freq;
    current = rig.ptt;
    Object.defineProperty(rig, "ptt", {
      enumerable: true,
      get: () => current,
      set: value => { if (value !== current) { current = value; history.push({ at: Date.now(), value }); } }
    });
    return { port: rig.port };
  },
  ptt: () => current,
  history: () => history.slice(),
  exit: async () => { await rig?.close(); setImmediate(() => process.exit(0)); return true; }
};

process.on("message", async ({ id, cmd, args }) => {
  try {
    process.send({ id, ok: true, value: await commands[cmd](args ?? {}) });
  } catch (error) {
    process.send({ id, ok: false, value: { code: error.code ?? "ERROR", message: error.message } });
  }
});
