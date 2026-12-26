"use strict";
// Child process for tests/remote-v2-e2e.test.cjs: one v2 agent with its own simulated radio, on 127.0.0.1.
// The parent drives it over IPC, like the owner on the admin page. Nothing secret is printed.
const { createRemoteAgent } = require("../../remote-agent.cjs");
const admin = require("../../remote-admin.cjs");
const { install, fakeRigctld, loopback } = require("./remote-v2.cjs");

let agent = null;
let rig = null;
let port = 0;
const logs = [];

const commands = {
  // `txTest` opens the internal TX gate for a simulated radio, only to test PTT windows and the watchdog.
  async start({ dir, listen = 0, txTest = false } = {}) {
    rig = rig ?? await fakeRigctld();
    const configDir = dir ?? install();
    agent = createRemoteAgent({
      configDir, port: listen, rigctldPort: rig.port, reconnectMs: 50, pollMs: 20, interfaces: () => loopback(),
      log: text => { logs.push(text); process.stdout.write(`${text}\n`); },
      ...(txTest ? { txEnabled: true, txGate: () => null, rigMaxPowerW: 100 } : {})
    });
    ({ port } = await agent.start());
    const data = agent.store.data();
    return { port, agentId: data.agentId, spki: agent.spki, stationId: data.stations[0].id, dir: configDir };
  },
  operator: ({ callsign }) => agent.store.addOperator({ callsign }).id,
  permit: ({ operatorId, transmit = false }) => {
    agent.store.setPermission(operatorId, agent.store.data().stations[0].id, { radios: ["main"], listen: true, control: true, ...(transmit ? { transmit, maxPowerW: 10_000 } : {}) });
    return true;
  },
  invite: ({ operatorId }) => {
    const invite = agent.auth.createInvite({ operatorId });
    const { agentId } = agent.store.data();
    return `radicodex-remote://pair?v=2&host=127.0.0.1&port=${port}#spki=${agent.spki}&agent=${agentId}&invite=${invite.id}&code=${invite.code}`;
  },
  pending: () => agent.auth.pending(),
  confirm: ({ inviteId, number }) => { agent.auth.confirmEnroll(inviteId, number); return true; },
  clients: () => agent.store.data().clients.map(({ id, operatorId, label, status }) => ({ id, operatorId, label, status })),
  revoke: ({ clientId }) => { agent.store.revokeClient(clientId); return true; },
  rigPtt: () => rig.ptt,
  // Keeps writing the access file until the process is killed.
  churn: ({ operatorId }) => {
    const stationId = agent.store.data().stations[0].id;
    let n = 0;
    const step = () => {
      n += 1;
      agent.store.setPermission(operatorId, stationId, { radios: ["main"], listen: true, control: n % 2 === 0 });
      setImmediate(step);
    };
    setImmediate(step);
    return true;
  },
  // Keeps writing the admin file (PIN failures, then a good PIN) until the process is killed.
  churnAdmin: async ({ dir, pin }) => {
    try { await admin.setPin(dir, pin); } catch (error) { if (error?.code !== "PIN_EXISTS") throw error; }
    let n = 0;
    const step = () => {
      n += 1;
      admin.verifyPin(dir, n % 2 === 0 ? pin : `${pin}-wrong`, Date.now).then(() => setImmediate(step), () => setImmediate(step));
    };
    setImmediate(step);
    return true;
  },
  stop: async () => { await agent?.close(); agent = null; return true; },
  exit: async () => { await agent?.close(); await rig?.close(); setImmediate(() => process.exit(0)); return true; }
};

process.on("message", async ({ id, cmd, args }) => {
  try {
    process.send({ id, ok: true, value: await commands[cmd](args) });
  } catch (error) {
    process.send({ id, ok: false, value: { code: error.code ?? "ERROR", message: error.message } });
  }
});
