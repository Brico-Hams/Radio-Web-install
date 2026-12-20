"use strict";
// Hardware-in-the-loop: a real Icom on a real COM port, with the owner present. Never transmits (no 1C frame is sent).
// Run: RADICODEX_HIL_ICOM=COM7 RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const radioSettings = require("../radio-settings.cjs");
const { useCivBroker } = require("../remote-radio-agent.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { openTransport } = require("../icom-civ-transport.cjs");
const { createBroker } = require("../icom-civ-broker.cjs");

const port = process.env.RADICODEX_HIL_ICOM;
const radioId = process.env.RADICODEX_HIL_ICOM_RADIO;
const skip = port && radioId ? false : "set RADICODEX_HIL_ICOM and RADICODEX_HIL_ICOM_RADIO (owner present)";

test("HIL: read three rx items and write one away and back", { skip, timeout: 60_000 }, async () => {
  console.log("HIL: owner must be present");
  const entry = findRadio(radioId);
  const decision = useCivBroker({ entry, rigctld: { device: port, setConf: null }, serialPortAvailable: true });
  assert.ok(decision.address, `no broker for ${radioId}: ${decision.reason}`);
  const transport = await openTransport({ path: port, baud: entry.serial?.baud || 19200 });
  const broker = createBroker({ transport, address: decision.address, timeoutMs: 500 });
  try {
    const codec = radioSettings.brokerCivCodec(broker);
    const rx = radioSettings.familySettings(radioSettings.familyOf(radioId)).filter(setting => setting.civ && setting.class === "rx" && setting.writable);
    for (const setting of rx.slice(0, 3)) console.log(`HIL read ${setting.label}: ${await codec.read(setting)}`);
    const target = rx.find(setting => setting.type === "enum" && setting.options.length > 1);
    assert.ok(target, "no writable rx enum in this map");
    const before = await codec.read(target);
    const other = target.options.find(option => option.value !== before).value;
    await broker.settingsSection(async () => {
      await codec.write(target, other);
      assert.equal(await codec.read(target), other);
      await codec.write(target, before);
    });
    assert.equal(await codec.read(target), before, "value restored");
    console.log(`HIL write ${target.label}: ${before} -> ${other} -> ${before} ok`);
  } finally {
    await broker.close();
  }
});
