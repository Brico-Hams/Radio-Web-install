"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const radioSettings = require("../radio-settings.cjs");
const { brokerCivCodec, createSettingsService, OPERATOR_ROLE } = radioSettings;
const { createBroker } = require("../icom-civ-broker.cjs");
const { createIcomSim } = require("./helpers/icom-sim.cjs");

const BEEP = "ic-7610-1a05-0026";
const RFSQL = "ic-7610-1a05-0028";
const TX_DELAY = "ic-7610-1a05-0029";
const operator = { role: OPERATOR_ROLE };

function setup({ txHoldMs, confirmRx } = {}) {
  const sim = createIcomSim({ address: 0x98, values: { "0026": "0100", "0028": "00", "0029": "00" } });
  const broker = createBroker({ transport: sim.transport, address: 0x98, timeoutMs: 100, ...(txHoldMs ? { txHoldMs } : {}) });
  const codec = brokerCivCodec(broker);
  const settings = radioSettings.familySettings("ic7610-civmenu").map(setting => ({ ...setting, codec }));
  const service = createSettingsService({
    settings,
    send: async () => { throw new Error("send must not be used by the CI-V broker codec"); },
    isTransmitting: () => false,
    confirmRx: confirmRx || (async () => (await broker.readPtt()) === false),
    exclusive: fn => broker.settingsSection(fn),
    minIntervalMs: 0
  });
  const writes = () => sim.log.filter(entry => entry.startsWith("1a05") && entry.length > 8);
  return { sim, broker, service, writes };
}

test("reads and writes a 4-digit BCD item with backup and read-back", async () => {
  const { sim, broker, service, writes } = setup();
  assert.deepEqual((await service.read(BEEP)).body, { ok: true, id: BEEP, value: "0100", available: true });
  const result = await service.write(BEEP, 50, operator);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body, { ok: true, id: BEEP, backup: "0100", value: "0050" });
  assert.equal(sim.values["0026"], "0050");
  assert.deepEqual(writes(), ["1a0500260050"]);
  assert.ok(sim.log.includes("1c00"), "PTT state asked before the write");
  await broker.close();
});

test("restores the old value when the read-back differs", async () => {
  const { sim, broker, service } = setup();
  sim.opts.keepOld = true;
  const result = await service.write(RFSQL, "01", operator);
  assert.equal(result.status, 502);
  assert.equal(result.body.backup, "00");
  assert.equal(result.body.restored, true);
  assert.equal(sim.values["0028"], "00");
  await broker.close();
});

test("refuses when the radio is in TX or PTT state is unknown", async () => {
  for (const state of ["tx", "silent"]) {
    const { sim, broker, service, writes } = setup();
    if (state === "tx") sim.ptt = true;
    else sim.opts.silent = true;
    const result = await service.write(BEEP, 60, operator);
    assert.equal(result.status, 409, state);
    assert.equal(service.audit().at(-1).reason, "rx-unconfirmed");
    assert.deepEqual(writes(), [], state);
    await broker.close();
  }
});

test("refuses a value outside the map and never sends it", async () => {
  const { broker, service, writes } = setup();
  assert.equal((await service.write(BEEP, 300, operator)).status, 400);
  assert.equal((await service.write(RFSQL, "03", operator)).status, 400);
  assert.deepEqual(writes(), []);
  await broker.close();
});

test("two operators at once: the second gets 409", async () => {
  const { sim, broker, service } = setup();
  sim.opts.delayMs = 10;
  const [first, second] = await Promise.all([service.write(BEEP, 60, operator), service.write(RFSQL, "01", operator)]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  await broker.close();
});

test("disconnect during write: unconfirmed, no retry, audited", async () => {
  const { sim, broker, service, writes } = setup();
  sim.opts.dropAfterWrite = true;
  const result = await service.write(BEEP, 60, operator);
  assert.equal(result.status, 502);
  assert.equal(result.body.restored, false);
  assert.deepEqual(writes(), ["1a0500260060"], "the write is not repeated");
  const last = service.audit().at(-1);
  assert.equal(last.event, "failed");
  assert.equal(last.restored, false);
  await broker.close();
});

test("TX request during the section abandons it", async () => {
  // confirmRx stands in for the moment Hamlib asks for TX: a TX start arrives while the section is open.
  let broker;
  const { sim, service, writes, broker: b } = setup({
    txHoldMs: 30,
    confirmRx: async () => {
      const port = broker.endpoint().port;
      const net = require("node:net");
      const socket = net.connect(port, "127.0.0.1");
      await new Promise(resolve => socket.once("connect", resolve));
      socket.write(Buffer.from([0xfe, 0xfe, 0x98, 0xe0, 0x1c, 0x00, 0x01, 0xfd]));
      await new Promise(resolve => setTimeout(resolve, 60));
      return true;
    }
  });
  broker = b;
  await broker.listen(0);
  const result = await service.write(BEEP, 60, operator);
  assert.equal(result.status, 409);
  assert.equal(service.audit().at(-1).event, "abandoned");
  assert.deepEqual(writes(), []);
  assert.equal(sim.ptt, true, "the held TX request was sent");
  await broker.close();
});

test("locked items stay locked", async () => {
  const { sim, broker, service } = setup();
  assert.equal((await service.write(TX_DELAY, "01", operator)).status, 403);
  assert.deepEqual(sim.log, []);
  await broker.close();
});
