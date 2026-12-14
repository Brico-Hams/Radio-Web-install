"use strict";
// TEST-ONLY child for tests/remote-2a-e2e.test.cjs: one real central with three radio children, in its own process.
// The rigctld of every radio is a simulated one in another process (its port comes from the parent). This is one of the
// few places that may pass `fork` and `txPermit` to createCentral, and it opens the TX gate only for simulated radios.
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createCentral } = require("../../remote-central.cjs");
const { initAccessStore } = require("../../remote-access.cjs");
const { ensureStable } = require("../../remote-tls.cjs");
const { loopback, LAN_NAME } = require("./remote-v2.cjs");

const TEST_ENTRY = path.join(__dirname, "remote-radio-agent-test-entry.cjs");
const STATIONS = Object.freeze([{ id: "s1", radios: ["s1r1", "s1r2"] }, { id: "s2", radios: ["s2r1"] }]);
const OPEN_FIELDS = Object.freeze({ adminTxEnabled: true, physicalProtection: { txTimeLimitOrCutoff: true, groupInterlock: true }, noForwardingConfirmed: true });
const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];

let central = null;
let port = 0;
const pids = {};
const exits = {};
const stationIds = {};

// Creates the access file with both stations on the first start; a restart reuses the folder as it is.
function prepare(dir) {
  const file = path.join(dir, "remote-access.json");
  if (fs.existsSync(file)) {
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    STATIONS.forEach((station, index) => { stationIds[station.id] = state.stations[index].id; });
    return;
  }
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: LAN_NAME }));
  ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  initAccessStore({ dir, agentName: "Test agent", station: { name: STATIONS[0].id, timeZone: "Europe/Madrid", radioId: STATIONS[0].radios[0] } });
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  STATIONS.forEach((station, index) => {
    const entry = index === 0 ? state.stations[0] : { id: `sta_${crypto.randomBytes(8).toString("hex")}`, name: station.id, timeZone: "Europe/Madrid" };
    entry.radios = [...station.radios];
    if (index > 0) state.stations.push(entry);
    stationIds[station.id] = entry.id;
  });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

const commands = {
  async start({ dir, rigPorts, backoffMs = 100 }) {
    prepare(dir);
    const radioIds = STATIONS.flatMap(station => station.radios);
    const fork = (agentPath, args) => {
      const radioId = args[args.indexOf("--radio-id") + 1];
      const rebuilt = [
        "--radio-id", radioId, "--config-dir", args[args.indexOf("--config-dir") + 1],
        "--rigctld-port", String(rigPorts[radioId]), ...(args.includes("--remote-activity") ? ["--remote-activity", "1"] : []),
        "--test-options", JSON.stringify({ testTxOpen: true, rigMaxPowerW: 100 })
      ];
      // Detached so the children survive the kill of this process on Windows too (libuv otherwise ends them with it), as
      // they do on Linux and macOS: the lost IPC channel is the thing under test.
      const child = childProcess.fork(TEST_ENTRY, rebuilt, { serialization: "advanced", execArgv: [], detached: true });
      pids[radioId] = child.pid;
      // Stamped before the central's own exit handler runs: when the central learns a child died is what starts its release.
      child.once("exit", () => { exits[radioId] = Date.now(); });
      return child;
    };
    central = createCentral({
      configDir: dir, port: 0, interfaces: () => loopback(), log: text => process.stdout.write(`${text}\n`), fork,
      radios: radioIds.map((id, index) => ({ id, model: 1, path: `COM${index + 1}` })),
      supervisor: { backoffMinMs: backoffMs, backoffMaxMs: backoffMs },
      txPermit: () => OPEN_FIELDS
    });
    ({ port } = await central.start());
    const data = central.store.data();
    return { port, agentId: data.agentId, spki: central.spki, stationIds, radioIds };
  },
  operator: ({ callsign }) => central.store.addOperator({ callsign }).id,
  permit: ({ operatorId }) => {
    for (const station of STATIONS) {
      central.store.setPermission(operatorId, stationIds[station.id], { radios: [...station.radios], listen: true, control: true, transmit: true, bands: BANDS, maxPowerW: 100 });
    }
    return true;
  },
  invite: ({ operatorId }) => {
    const invite = central.auth.createInvite({ operatorId });
    const { agentId } = central.store.data();
    return `${"radicodex-remote"}://${"pair"}?v=2&host=127.0.0.1&port=${port}#spki=${central.spki}&agent=${agentId}&invite=${invite.id}&code=${invite.code}`;
  },
  pending: () => central.auth.pending(),
  confirm: ({ inviteId, number }) => { central.auth.confirmEnroll(inviteId, number); return true; },
  states: () => Object.fromEntries(STATIONS.flatMap(station => station.radios).map(id => [id, central.stateOf(id)])),
  freqs: () => Object.fromEntries(STATIONS.flatMap(station => station.radios).map(id => [id, central.snapshotOf(id)?.freq ?? null])),
  pids: () => ({ ...pids }),
  exits: () => ({ ...exits }),
  exit: async () => { try { await central?.close(); } finally { setImmediate(() => process.exit(0)); } return true; }
};

process.on("message", async ({ id, cmd, args }) => {
  try {
    process.send({ id, ok: true, value: await commands[cmd](args ?? {}) });
  } catch (error) {
    process.send({ id, ok: false, value: { code: error.code ?? "ERROR", message: error.message } });
  }
});
