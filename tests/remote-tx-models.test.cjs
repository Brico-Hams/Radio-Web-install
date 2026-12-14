"use strict";
// Simulated radios only. A central runs the radios of the capabilities file (one isolated station each, its Hamlib model
// configured) and the TX verdict reported to the client is checked per model: readable power, unknown power, no PTT.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");
const { loadCaps } = require("../remote-hamlib-caps.cjs");

const BANDS = [{ name: "40m", minHz: 7_000_000, maxHz: 7_300_000 }];
const caps = loadCaps();
const models = Object.entries(caps.radios).map(([id, entry]) => {
  const backend = caps.backends[String(entry.hamlibModel)];
  const noPtt = backend?.handlers?.set_ptt === false;
  const readable = (backend?.level?.get ?? []).includes("RFPOWER");
  return { id, hamlibModel: entry.hamlibModel, cls: noPtt ? "noPtt" : readable ? "readable" : "unknown" };
});
// The access store holds at most 32 stations: one station per radio, so the models run in chunks.
const CHUNK = 30;
const STALE_RX = "Recurso del grupo no disponible para transmitir.";
const chunks = Array.from({ length: Math.ceil(models.length / CHUNK) }, (_, at) => models.slice(at * CHUNK, (at + 1) * CHUNK));

// Operator maxPowerW is 10. `rfpower` undefined makes the simulated radio refuse the RFPOWER read, like a backend that cannot read it.
const SCENARIOS = {
  readable: [{ rated: 100, rfpower: 0.05, enabled: true }, { rated: 100, rfpower: 0.5, enabled: false, reason: /Potencia/ }],
  unknown: [{ rated: 5, rfpower: undefined, enabled: true }, { rated: 100, rfpower: undefined, enabled: false, reason: /Potencia desconocida/ }],
  noPtt: [{ rated: 5, rfpower: 0.05, enabled: false, reason: /no admite PTT/ }, { rated: 100, rfpower: undefined, enabled: false, reason: /no admite PTT/ }]
};

test("capabilities file has radios to check", () => assert.ok(models.length > 0));

chunks.forEach((chunk, at) => test(`TX verdict per model, models ${at * CHUNK + 1}-${at * CHUNK + chunk.length}`, { timeout: 180_000 }, async () => {
  const ids = chunk.map((_, index) => `m${index}`);
  const env = await startCentral({
    stations: ids.map(id => ({ id, radios: [id] })),
    models: Object.fromEntries(ids.map((id, index) => [id, chunk[index].hamlibModel])),
    resources: Object.fromEntries(ids.map(id => [id, { resources: [`r${id}`], isolated: true }])),
    permission: { transmit: true, bands: BANDS, maxPowerW: 10 }
  });
  try {
    const permits = [];
    for (const child of env.children) {
      const original = child.send.bind(child);
      child.send = (message, ...rest) => { if (message?.type === "tx-permit") permits.push(message); return original(message, ...rest); };
    }
    const stamp = new Date().toISOString();
    const verdict = async (id, { rated, rfpower }) => {
      env.central.store.setRadioTx(env.stationIds[id], id, { enabled: true, ratedPowerW: rated, confirmations: { tot: stamp, interlock: null, noForwarding: stamp } });
      if (rfpower === undefined) delete env.radio(id).levels.RFPOWER; else env.radio(id).levels.RFPOWER = rfpower;
      await waitFor(() => {
        const level = env.central.snapshotOf(id)?.levels?.rfpower;
        return rfpower === undefined ? !Number.isFinite(level) : Math.abs(level - rfpower) < 1e-6;
      }, 20_000);
      // Many agents share the event loop: the RX confirmation can be momentarily stale, which reads as "group resource".
      let state;
      await waitFor(async () => {
        const reply = await env.get(`/api/state?radio=${id}`, env.a);
        assert.equal(reply.status, 200, reply.text);
        state = reply.json;
        return state.txReason !== STALE_RX;
      }, 20_000);
      return state;
    };
    for (const step of [0, 1]) {
      const states = await Promise.all(chunk.map((model, index) => verdict(ids[index], SCENARIOS[model.cls][step])));
      chunk.forEach((model, index) => {
        const want = SCENARIOS[model.cls][step];
        const label = `${model.id} (${model.hamlibModel}, ${model.cls}, step ${step}): ${states[index].txReason}`;
        assert.equal(states[index].txEnabled, want.enabled, label);
        if (want.reason) assert.match(states[index].txReason, want.reason, label);
      });
    }
    assert.deepEqual(permits, []);
  } finally { await env.cleanup(); }
}));
