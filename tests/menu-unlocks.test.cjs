"use strict";
// Menu writes without a sourced range (same-shape values, read back and restored) and the station owner's
// menuUnlocks list, which alone opens the locked groups (TX limits, link, power...). No API can change it.
const test = require("node:test");
const assert = require("node:assert/strict");
const radioSettings = require("../radio-settings.cjs");
const rigctld = require("../rigctld-client.cjs");

const byLabel = (settings, pattern) => settings.find(item => pattern.test(item.label));

test("items without a sourced range are written as same-shape values; locked groups stay closed by default", () => {
  const sg = radioSettings.familySettings("ts590sg-menu");
  const beep = sg.find(item => item.id === "ex-0050000");
  assert.equal(beep.label, "Beep volume");
  assert.equal(beep.writable, true);
  assert.equal(beep.freeform, true);
  assert.equal(beep.unverified, true);
  // Keying items are locked too ("Keying weight ratio" matches the keying class).
  assert.equal(sg.find(item => item.id === "ex-0420000").lock, "keying");
  const com = byLabel(sg, /^COM port communication speed$/);
  assert.equal(com.writable, false);
  assert.equal(com.lock, "link-serial");
  assert.match(com.readOnlyReason, /menuUnlocks/);
  // Elecraft: no per-entry range in the reference, so the 8-bit 000..255 form, marked unverified.
  const k3 = radioSettings.familySettings("k3-menu").filter(item => !item.lock);
  assert.ok(k3.length > 0 && k3.every(item => item.writable && item.unverified && item.min === 0 && item.max === 255 && item.digits === 3));
});

test("the owner's menuUnlocks opens only the named groups, under the TX permission", () => {
  assert.deepEqual(radioSettings.MENU_UNLOCKS, ["tx-region", "tx-safety", "link-serial", "auto-off", "calibration-reset", "power", "keying"]);
  const open = radioSettings.familySettings("ts590sg-menu", undefined, { unlocks: ["link-serial"] });
  const com = byLabel(open, /^COM port communication speed$/);
  assert.equal(com.writable, true);
  assert.equal(com.unlocked, "link-serial");
  assert.equal(radioSettings.settingClass(com), "tx");
  // Other locked groups stay closed.
  const ft891 = radioSettings.familySettings("ft891-menu", undefined, { unlocks: ["link-serial"] });
  assert.ok(ft891.filter(item => item.lock === "power").every(item => !item.writable));
  const power = radioSettings.familySettings("ft891-menu", undefined, { unlocks: ["power"] }).filter(item => item.lock === "power");
  assert.ok(power.length > 0 && power.every(item => item.writable && item.unlocked === "power"));
  assert.throws(() => radioSettings.normalizeMenuUnlocks(["link-serial", "everything"]), /Unknown menu unlock/);
  assert.deepEqual(radioSettings.normalizeMenuUnlocks(undefined), []);
});

function service(settings, values, unlocks = []) {
  const sent = [];
  const svc = radioSettings.createSettingsService({
    settings, minIntervalMs: 0, isTransmitting: () => false, menuUnlocks: unlocks,
    async send(command, opts) {
      sent.push(command);
      if (opts.read) return values.get(command);
      const match = /^(EX\d{7})(.*)$/.exec(command);
      if (match) values.set(match[1], `${match[1]}${match[2]};`);
      return null;
    }
  });
  return { svc, sent };
}

test("a same-shape write is backed up, written and read back; other shapes and ';' are refused", async () => {
  const sg = radioSettings.familySettings("ts590sg-menu");
  const values = new Map([["EX0050000", "EX0050000013;"]]);
  const { svc, sent } = service(sg, values);
  const ok = await svc.write("ex-0050000", "015", { role: radioSettings.OPERATOR_ROLE });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(sent, ["EX0050000", "EX0050000015", "EX0050000"]);
  for (const bad of ["15", "0150", "AB1", "01;", "0\\1"]) {
    const refused = await svc.write("ex-0050000", bad, { role: radioSettings.OPERATOR_ROLE });
    assert.equal(refused.status, 400, bad);
  }
  assert.equal(values.get("EX0050000"), "EX0050000015;");
});

test("an unlocked item is refused when the service was not given that unlock (catalog bug guard)", async () => {
  const open = radioSettings.familySettings("ts590sg-menu", undefined, { unlocks: ["link-serial"] });
  const com = byLabel(open, /^COM port communication speed$/);
  const values = new Map([[com.read.slice(0, -1), `${com.read.slice(0, -1)}3;`]]);
  const without = service(open, values, []);
  assert.equal((await without.svc.write(com.id, "4", { role: radioSettings.OPERATOR_ROLE })).status, 403);
  const withUnlock = service(open, values, ["link-serial"]);
  assert.equal((await withUnlock.svc.write(com.id, "4", { role: radioSettings.OPERATOR_ROLE })).status, 200);
});

test("the CAT write filter takes same-shape menu values but never a second command or keying", () => {
  const ok = ["EX0420000015", "EX0010000HELLO 1", "ME0039.0001", "MP005"];
  for (const line of ok) assert.ok(rigctld.isSettingsLine(line, line), line);
  for (const line of ["EX0420000015;TX1", "EX0420000\u0007", "TX1", "MP0050", "ME0039.0001;KY HI"]) assert.ok(!rigctld.isSettingsLine(line, line), line);
});

test("through the station: same-shape writes go out, and the owner's remote-agent.json alone opens a locked group", { timeout: 120_000 }, async () => {
  const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");
  const CAN = { listen: true, control: true, transmit: true };
  for (const agentConfig of [{}, { menuUnlocks: ["link-serial"] }]) {
    const env = await startCentral({ profiles: { s1r1: "kenwood-ts-590sg" }, permission: CAN, testTxPermit: true, agentConfig });
    try {
      const rig = env.radio("s1r1");
      Object.assign(rig.raw, { EX0050000: "EX0050000013;", EX0670000: "EX06700003;" });
      rig.onWrite = line => { const match = /^(EX\d{7})(.+)$/.exec(line); if (match) rig.raw[match[1]] = `${match[1]}${match[2]};`; };
      await waitFor(async () => (await env.get("/api/settings?radio=s1r1", env.a)).json?.settings?.some(item => item.id === "ex-0050000" && item.writable), 20_000);
      // Remote menu writes open only after the owner validates a preflight whose menu-write step passed.
      const { createPreflightStore } = require("../remote-preflight-store.cjs");
      const report = { id: "2026-12-20T10-00-00Z", radioId: "s1r1", startedAt: "a", endedAt: "b", version: "0", run: {}, outcome: "complete", steps: [{ id: "menu-write", status: "ok" }, { id: "tx-voice", status: "ok" }] };
      createPreflightStore({ dir: require("node:path").join(env.dir, "preflight") }).save(report);
      env.central.admin.preflight.validate("s1r1", report.id);
      // Settings writes are rate limited to one a second.
      const write = async (id, value) => { await new Promise(resolve => setTimeout(resolve, 1100)); return env.call("POST", "/api/settings?radio=s1r1", { token: env.a.token, body: { id, value } }); };
      const beep = await write("ex-0050000", "015");
      assert.equal(beep.status, 200, JSON.stringify(beep.json));
      assert.ok(rig.log.includes("W EX0050000015; 0"));
      const shape = await write("ex-0050000", "15");
      assert.equal(shape.status, 400, JSON.stringify(shape.json));
      const com = await write("ex-0670000", "4");
      if (agentConfig.menuUnlocks) {
        assert.equal(com.status, 200, JSON.stringify(com.json));
        assert.ok(rig.log.includes("W EX06700004; 0"));
      } else {
        assert.equal(com.status, 403, JSON.stringify(com.json));
        assert.ok(!rig.log.some(line => line.startsWith("W EX0670000") && !line.endsWith("; ;")));
      }
      assert.equal(rig.ptt, 0);
    } finally { await env.cleanup(); }
  }
});
