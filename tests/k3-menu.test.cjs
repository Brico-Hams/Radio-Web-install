"use strict";
// Elecraft K3/K3S menu reads (MN/MP, Programmer's Reference rev. G5 Table 5): read-only, and the radio's own menu is
// left as it was found.
const test = require("node:test");
const assert = require("node:assert/strict");
const k3 = require("../k3-menu.cjs");
const settings = require("../radio-settings.cjs");
const { KEYING_DENY, isSettingsLine } = require("../rigctld-client.cjs");

// A K3 that answers MN (current menu entry, 255 = none) and MP (8-bit value of the selected entry, "?;" for entries
// the reference does not mark for MP).
function fakeK3({ open = 255, values = { "003": 5, "117": 1 } } = {}) {
  const radio = { menu: open, sent: [] };
  radio.send = async (command, { read, menuSelect } = {}) => {
    radio.sent.push(command);
    if (command === "MN" && read) return `MN${String(radio.menu).padStart(3, "0")};`;
    if (/^MN\d{3}$/.test(command) && menuSelect) { radio.menu = Number(command.slice(2)); return null; }
    if (command === "MP" && read) { const key = String(radio.menu).padStart(3, "0"); return key in values ? `MP${String(values[key]).padStart(3, "0")};` : "?;"; }
    throw new Error(`unexpected ${command}`);
  };
  return radio;
}

test("K3 map: the 15 entries marked for MP, every one read-only with a reason", () => {
  const list = k3.k3Settings();
  assert.equal(list.length, 15);
  assert.deepEqual(list.slice(0, 3).map(item => [item.id, item.label]), [["mn-002", "LCD ADJ"], ["mn-003", "LCD BRT"], ["mn-004", "LED BRT"]]);
  assert.ok(list.every(item => item.writable === false && /range/.test(item.readOnlyReason)));
  assert.equal(settings.familyOf("elecraft-k3s"), "k3-menu");
  assert.deepEqual(settings.familySettings("k3-menu").map(item => item.id), list.map(item => item.id));
  const row = settings.supportMatrix(settings.loadCatalogRadios()).find(entry => entry.id === "elecraft-k3s");
  assert.equal(row.readable, 15);
  assert.equal(row.writable, 0);
});

test("a read selects the entry, reads MP and always leaves the menu", async () => {
  const radio = fakeK3();
  const service = settings.createSettingsService({ settings: k3.k3Settings(), send: radio.send, isTransmitting: () => false });
  const read = await service.read("mn-003");
  assert.deepEqual(read.body, { ok: true, id: "mn-003", value: "005", available: true });
  assert.deepEqual(radio.sent, ["MN", "MN003", "MP", "MN255"]);
  assert.equal(radio.menu, 255);
  radio.sent.length = 0;
  const missing = await service.read("mn-002");
  assert.equal(missing.body.available, false, "?; means not available");
  assert.equal(radio.sent.at(-1), "MN255");
  assert.equal((await service.write("mn-003", 4, { role: settings.OPERATOR_ROLE })).status, 403, "no writes");
});

test("a menu open at the radio is left alone: no selection, the read fails", async () => {
  const radio = fakeK3({ open: 10 });
  const service = settings.createSettingsService({ settings: k3.k3Settings(), send: radio.send, isTransmitting: () => false });
  const read = await service.read("mn-003");
  assert.equal(read.status, 502);
  assert.match(read.body.error, /menu is open/);
  assert.deepEqual(radio.sent, ["MN"]);
  assert.equal(radio.menu, 10);
});

test("an error after selecting still leaves the menu", async () => {
  const radio = fakeK3();
  const send = radio.send;
  radio.send = async (command, options) => { if (command === "MP") { radio.sent.push(command); throw new Error("timeout"); } return send(command, options); };
  const service = settings.createSettingsService({ settings: k3.k3Settings(), send: radio.send, isTransmitting: () => false });
  assert.equal((await service.read("mn-117")).status, 502);
  assert.equal(radio.sent.at(-1), "MN255");
  assert.equal(radio.menu, 255);
});

test("MN/MP command shapes: reads and menu selection only, never MP writes or keying", () => {
  for (const line of ["W MN; ;", "W MP; ;", "W MN003; 0", "W MN255; 0"]) assert.ok(k3.MN_READ_LINE.test(line), line);
  for (const line of ["W MP005; 0", "W MN003; ;", "W MN1234; 0", "W MN003;TX1; 0"]) assert.ok(!k3.MN_READ_LINE.test(line), line);
  for (const raw of ["MN", "MP", "MN003", "MN255"]) assert.ok(k3.MN_RAW_MATCHER.test(raw), raw);
  for (const raw of ["MP005", "MN03", "MQ00001", "MNTX"]) assert.ok(!k3.MN_RAW_MATCHER.test(raw), raw);
  assert.ok(!isSettingsLine("MP005", "MP005"), "MP sets are never a settings line");
  for (const raw of ["MN003", "MP", "MN255"]) assert.ok(!KEYING_DENY.test(raw), raw);
});

test("through the station: a K3S profile lists the 15 entries and reads one with MN/MP, outside the TX gate", { timeout: 90_000 }, async () => {
  const { startCentral, waitFor } = require("./helpers/remote-2a.cjs");
  const env = await startCentral({ profiles: { s1r1: "elecraft-k3s" } });
  try {
    const rig = env.rigs.s1r1;
    Object.assign(rig.raw, { MN: "MN255;", MP: "MP005;" });
    await waitFor(async () => (await env.get("/api/settings?radio=s1r1", env.a)).json?.settings?.some(item => item.id === "mn-003"), 20_000);
    const listed = (await env.get("/api/settings?radio=s1r1", env.a)).json.settings.filter(item => item.id.startsWith("mn-"));
    assert.equal(listed.length, 15);
    assert.ok(listed.every(item => item.writable === false));
    const read = await env.get("/api/settings/value?radio=s1r1&id=mn-003", env.a);
    assert.equal(read.status, 200, JSON.stringify(read.json));
    assert.equal(read.json.value, "005");
    const raw = rig.log.filter(line => /^W M[NP]/.test(line));
    assert.deepEqual(raw.slice(-4), ["W MN; ;", "W MN003; 0", "W MP; ;", "W MN255; 0"]);
    assert.equal(rig.ptt, 0);
  } finally { await env.cleanup(); }
});

// The manual stays out of git (third-party material): when it is on this machine, the committed map must match it.
const PDF = "C:/HamRadio/_copilot_runs/cat-refs/elecraft-k3s__K3S&K3&KX3&KX2_Pgmrs_Ref,_G5.pdf";
test("the committed K3 map matches Table 5 of the Programmer's Reference", { skip: !require("node:fs").existsSync(PDF) && "manual not on this machine" }, () => {
  const { parseK3Menu } = require("../scripts/build-elecraft-k3-menu.cjs");
  const items = parseK3Menu(require("node:fs").readFileSync(PDF));
  assert.deepEqual(items, require("../data/elecraft-k3-menu.json").items);
});
