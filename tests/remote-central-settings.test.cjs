"use strict";
// Virtual panel task 4: settings go through the central, which judges the permit by the item's class; the agent checks again.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { settingsRefusal } = require("../radio-settings.cjs");
const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");

const LIMIT = { timeout: 90_000 };
const CAN = { listen: true, control: true, transmit: true };

test("settingsRefusal judges each class", () => {
  const base = { holder: true, permission: CAN, txEnabled: true };
  assert.equal(settingsRefusal({ ...base, cls: "rx", permission: { listen: true, control: true } }), null);
  assert.match(settingsRefusal({ ...base, cls: "rx", holder: false }), /control/);
  assert.match(settingsRefusal({ ...base, cls: "rx", permission: { listen: true } }), /control/);
  assert.match(settingsRefusal({ ...base, cls: "tx", permission: { listen: true, control: true } }), /transmisión/);
  assert.match(settingsRefusal({ ...base, cls: "tx", txEnabled: false }), /desactivada/);
  assert.equal(settingsRefusal({ ...base, cls: "tx" }), null);
  assert.match(settingsRefusal({ ...base, cls: "never" }), /no se cambia/);
  assert.match(settingsRefusal({ ...base, cls: "bogus" }), /no se cambia/);
  assert.match(settingsRefusal({ ...base, cls: "power", requestedW: 50, limitW: 10 }), /límite/);
  assert.equal(settingsRefusal({ ...base, cls: "power", requestedW: 10, limitW: 10 }), null);
  assert.equal(settingsRefusal({ ...base, cls: "power", requestedW: 40, currentW: 80, limitW: 10 }), null);
  assert.match(settingsRefusal({ ...base, cls: "power", requestedW: NaN, limitW: 10 }), /no válida/);
});

const write = (env, client, body) => env.call("POST", "/api/settings?radio=s1r1", { token: client.token, body });

test("settings list is proxied for listen permission; writes are refused without control, and every attempt is audited", LIMIT, async () => {
  const env = await startCentral();
  try {
    const listed = await env.get("/api/settings?radio=s1r1", env.a);
    assert.equal(listed.status, 200, JSON.stringify(listed.json));
    assert.ok(Array.isArray(listed.json.settings));
    // Another client holds the radio: refused before the agent writes anything.
    assert.equal((await env.claim(env.b, "s1r1")).status, 200);
    const anyId = listed.json.settings[0]?.id ?? "hl:L:AF";
    const refused = await write(env, env.a, { id: anyId, value: "0.5" });
    assert.ok([403, 409].includes(refused.status), JSON.stringify(refused.json));
    assert.equal((await write(env, env.a, { id: anyId })).status, 400);
    assert.equal((await write(env, env.a, { id: anyId, value: "1", extra: 1 })).status, 400);
    const dir = path.join(env.dir, "audit");
    await waitFor(() => fs.existsSync(dir) && fs.readdirSync(dir).some(name => /^settings-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name)), 5000);
    const lines = fs.readdirSync(dir).flatMap(name => fs.readFileSync(path.join(dir, name), "utf8").trim().split("\n")).map(JSON.parse);
    assert.ok(lines.some(line => line.result === "refused" && line.id === anyId && line.radioId === "s1r1"));
    assert.ok(lines.every(line => !/token|pin|secret/i.test(Object.keys(line).join(" "))));
  } finally { await env.cleanup(); }
});

test("a write takes a free radio's control; never items and writes while the radio transmits are refused with nothing written", LIMIT, async () => {
  const env = await startCentral({ permission: CAN });
  try {
    const ok = await write(env, env.a, { id: "hl:L:AF", value: "0.5" });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.ok(env.radio("s1r1").log.includes("L AF 0.5"));
    assert.equal(env.central.control.holder("s1r1")?.clientId, env.a.id);
    assert.equal((await write(env, env.b, { id: "hl:L:AF", value: "0.4" })).status, 409);
    assert.equal((await write(env, env.a, { id: "hl:U:TUNER", value: "1" })).status, 403);
    assert.equal((await write(env, env.a, { id: "hl:L:RFPOWER", value: "0.1" })).status, 403);
    assert.ok(!env.radio("s1r1").log.some(line => /^U TUNER|^L RFPOWER|^L AF 0\.4/.test(line)));
    // The radio reports PTT (operator keying at the station): the central refuses before the agent writes.
    env.radio("s1r1").ptt = 1;
    await waitFor(() => env.central.snapshotOf("s1r1")?.ptt === true || env.central.stateOf("s1r1") !== "rx", 10_000);
    const busy = await write(env, env.a, { id: "hl:L:AF", value: "0.3" });
    assert.ok([403, 409].includes(busy.status), JSON.stringify(busy.json));
    assert.ok(!env.radio("s1r1").log.includes("L AF 0.3"));
  } finally { await env.cleanup(); }
});

test("RF power is written in watts within the operator's limit; lowering is always allowed", LIMIT, async () => {
  const env = await startCentral({ testTxPermit: true, permission: { ...CAN, maxPowerW: 50 } });
  try {
    await waitFor(async () => (await env.get("/api/settings?radio=s1r1", env.a)).json?.settings?.some(item => item.id === "power-w" && item.writable), 10_000);
    const item = (await env.get("/api/settings?radio=s1r1", env.a)).json.settings.find(setting => setting.id === "power-w");
    assert.deepEqual([item.class, item.unit, item.min, item.max], ["power", "W", 0, 100]);
    // The simulated radio is at RFPOWER 0.4 of 100 W: 30 W lowers it.
    const lower = await write(env, env.a, { id: "power-w", value: "30" });
    assert.equal(lower.status, 200, JSON.stringify(lower.json));
    assert.equal(lower.json.backup, "40");
    assert.ok(env.radio("s1r1").log.includes("L RFPOWER 0.3"));
    const over = await write(env, env.a, { id: "power-w", value: "60" });
    assert.equal(over.status, 403, JSON.stringify(over.json));
    assert.ok(!env.radio("s1r1").log.includes("L RFPOWER 0.6"));
    await new Promise(resolve => setTimeout(resolve, 1100)); // one settings write per second
    const within = await write(env, env.a, { id: "power-w", value: "45" });
    assert.equal(within.status, 200, JSON.stringify(within.json));
    assert.ok(env.radio("s1r1").log.includes("L RFPOWER 0.45"));
    await new Promise(resolve => setTimeout(resolve, 1100));
    assert.equal((await write(env, env.a, { id: "power-w", value: "12.5" })).status, 400, "whole watts only");
  } finally { await env.cleanup(); }
});
