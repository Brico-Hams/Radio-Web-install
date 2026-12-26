"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const settings = require("../radio-settings.cjs");
const { RigctldClient } = require("../rigctld-client.cjs");

test("PC1 accepts 1..10 W and refuses 0.5 and 11", () => {
  const ctx = { pc: true, head: 1 };
  assert.equal(settings.powerCommand(ctx, 1), "PC1001");
  assert.equal(settings.powerCommand(ctx, 10), "PC1010");
  assert.throws(() => settings.powerCommand(ctx, 0.5), RangeError);
  assert.throws(() => settings.powerCommand(ctx, 11), RangeError);
});

test("PC2 accepts 5..100 W and refuses 4 and 0", () => {
  const ctx = { pc: true, head: 2 };
  assert.equal(settings.powerCommand(ctx, 5), "PC2005");
  assert.equal(settings.powerCommand(ctx, 100), "PC2100");
  assert.throws(() => settings.powerCommand(ctx, 4), RangeError);
  assert.throws(() => settings.powerCommand(ctx, 0), RangeError);
});

test("non-integer watts and an unknown head are refused", () => {
  assert.throws(() => settings.powerCommand({ pc: true, head: 2 }, 10.5), /Whole watts/);
  assert.throws(() => settings.powerCommand({ pc: true, head: null }, 10), /head unknown/);
  assert.throws(() => settings.powerCommand({ pc: false, ratedW: null }, 10), /Rated power unknown/);
});

test("Hamlib radio maps 10 W of 100 W to L RFPOWER 0.1", () => {
  assert.equal(settings.powerCommand({ pc: false, ratedW: 100 }, 10), "L RFPOWER 0.1");
  assert.equal(settings.powerCommand({ pc: false, ratedW: 5 }, 5), "L RFPOWER 1");
  assert.throws(() => settings.powerCommand({ pc: false, ratedW: 5 }, 6), RangeError);
});

function pcService(radio, ctx = { pc: true, head: 2 }) {
  const item = settings.powerSetting(() => ctx);
  return settings.createSettingsService({
    settings: [item], minIntervalMs: 0, isTransmitting: () => false,
    async send(command, { read, power }) {
      radio.sent.push(command);
      if (read) { assert.equal(command, "PC"); return `PC2${String(radio.watts).padStart(3, "0")};`; }
      assert.equal(power, true, "power writes use the power path");
      if (!radio.ignore) radio.watts = Number(command.slice(3));
      return null;
    }
  });
}

test("a PC power write keeps a backup and reads back", async () => {
  const radio = { watts: 10, sent: [] };
  const result = await pcService(radio).write("power-w", "5", { role: settings.OPERATOR_ROLE });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.backup, "10");
  assert.equal(radio.watts, 5);
  assert.deepEqual(radio.sent, ["PC", "PC2005", "PC"]);
});

test("read-back mismatch restores the previous PC", async () => {
  const radio = { watts: 10, sent: [], ignore: false };
  const service = pcService(radio);
  // The radio keeps its old value: read-back differs, so the service writes the backup again.
  radio.ignore = true;
  const result = await service.write("power-w", "20", { role: settings.OPERATOR_ROLE });
  assert.equal(result.status, 502);
  assert.ok(radio.sent.includes("PC2010"), "the previous value is written back");
});

test("the power item is read-only until its range is known, and is class power", () => {
  assert.equal(settings.powerSetting(() => ({ pc: true, head: null })).writable, false);
  assert.equal(settings.powerSetting(() => ({ pc: false, ratedW: null })).writable, false);
  const item = settings.powerSetting(() => ({ pc: true, head: 1 }));
  assert.equal(item.class, "power");
  assert.deepEqual([item.min, item.max, item.writable], [1, 10, true]);
});

test("the power path takes only the exact PC / L RFPOWER line and only in RX", async () => {
  let tx = false;
  const client = new RigctldClient({ host: "127.0.0.1", port: 1, isTransmitting: () => tx });
  client.send = async line => line;
  assert.equal(await client.sendPower("PC2005", { approved: "PC2005" }), "W PC2005; 0");
  assert.equal(await client.sendPower("L RFPOWER 0.1", { approved: "L RFPOWER 0.1" }), "L RFPOWER 0.1");
  await assert.rejects(client.sendPower("PC2005;TX1", { approved: "PC2005;TX1" }));
  await assert.rejects(client.sendPower("PC2005", { approved: "PC2010" }));
  await assert.rejects(client.sendPower("TX1", { approved: "TX1" }));
  tx = true;
  await assert.rejects(client.sendPower("PC2005", { approved: "PC2005" }));
  // The general settings path still refuses power lines.
  tx = false;
  await assert.rejects(client.sendSetting("PC2005", { approved: "PC2005" }));
});
