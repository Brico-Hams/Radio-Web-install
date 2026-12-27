"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const qmx = require("../qmx-menu.cjs");
const settings = require("../radio-settings.cjs");
const { isSettingsLine } = require("../rigctld-client.cjs");

// Fake QMX menu, shaped like the manual's examples (MM discovery replies "MM<type>|<param>|<name>;").
const TREE = [
  { name: "Audio", type: 0, children: [
    { name: "AGC settings", type: 0, children: [
      { name: "AGC mode", type: 5, param: 1, value: "FAST" },
      { name: "Threshold S", type: 4, param: 0, value: "4" }
    ] },
    { name: "Volume", type: 3, param: 2, value: "40" }
  ] },
  { name: "CW", type: 0, children: [
    { name: "CW Keyer", type: 0, children: [{ name: "Keyer mode", type: 5, param: 3, value: "IAMBIC A" }, { name: "Keyer speed", type: 3, param: 2, value: "20" }] },
    { name: "PTT delay", type: 3, param: 3, value: "50" }
  ] },
  { name: "System config", type: 0, children: [
    { name: "Reference freq", type: 3, param: 9, value: "25000000" },
    { name: "Callsign", type: 2, param: 10, value: "EA5KAO" },
    { name: "Diagnostics", type: 1, param: 0 },
    { name: "RX outside band", type: 5, param: 1, value: "OFF" },
    { name: "Advanced config!", type: 0, children: [{ name: "CAUTION! Danger! Proceed anyway?", type: 0, children: [{ name: "Mod. high in RX", type: 5, param: 1, value: "OFF" }] }] }
  ] },
  { name: "Band config.[2]", type: 0, children: [{ name: "RF gain (db)", type: 3, param: 2, value: "54" }] }
];
const LISTS = { 1: "FAST|SLOW|OFF", 3: "Straight|IAMBIC A|IAMBIC B|Ultimatic" };

function fakeQmx() {
  const values = new Map();
  const index = (nodes, prefix) => nodes.forEach((node, i) => {
    const path = prefix === "" ? String(i) : `${prefix}|${i}`;
    node.path = path;
    if (node.children) index(node.children, path);
    else if (node.value !== undefined) values.set(path, node.value);
  });
  index(TREE, "");
  const nodeAt = path => path.split("|").reduce((nodes, part, i, all) => {
    const node = nodes?.[Number(part)];
    return i === all.length - 1 ? node : node?.children;
  }, TREE);
  const sent = [];
  return {
    sent, values,
    async query(command) {
      sent.push(command);
      assert.ok(qmx.MM_RAW_MATCHER.test(command), `${command} must match the MM matcher`);
      if (command.startsWith("ML")) return LISTS[command.slice(2)] ? `ML${LISTS[command.slice(2)]};` : null;
      const discovery = /^MM(.+)\?$/.exec(command);
      if (discovery) {
        const node = nodeAt(discovery[1]);
        return node ? `MM${node.type}|${node.param ?? 0}|${node.name};` : null;
      }
      const cell = /^MM(.+?)(?:\[(\d+)\])?$/.exec(command);
      return values.has(cell[1]) ? `MM${values.get(cell[1])};` : null;
    }
  };
}

test("discovers the whole QMX menu and skips applications", async () => {
  const radio = fakeQmx();
  const items = await qmx.discoverQmxMenu(command => radio.query(command));
  const labels = items.map(item => item.label);
  assert.ok(labels.includes("AGC mode") && labels.includes("Keyer speed") && labels.includes("Callsign"));
  assert.ok(!labels.includes("Diagnostics"), "applications are never listed");
  assert.equal(items.filter(item => item.label.startsWith("RF gain")).length, 2, "one item per band column");
  assert.deepEqual(items.find(item => item.label === "AGC mode").options.map(option => option.value), ["FAST", "SLOW", "OFF"]);
  assert.equal(radio.sent.filter(command => command === "ML1").length, 1, "list values are asked once");
});

test("QMX classes: receive items write, keying and calibration never do", async () => {
  const items = await qmx.discoverQmxMenu(command => fakeQmx().query(command));
  const byLabel = label => items.find(item => item.label === label);
  assert.equal(byLabel("AGC mode").class, "rx");
  assert.equal(byLabel("AGC mode").writable, true);
  assert.equal(byLabel("Volume").class, "rx");
  assert.equal(byLabel("Keyer speed").class, "tx");
  assert.equal(byLabel("PTT delay").class, "never");
  assert.equal(byLabel("PTT delay").writable, false);
  assert.equal(byLabel("Reference freq").writable, false);
  assert.equal(byLabel("Callsign").writable, false, "text is never written");
  assert.equal(byLabel("RX outside band").writable, false, "System config is read-only remotely");
  assert.equal(byLabel("Mod. high in RX").class, "never", "advanced/danger items are never written");
  assert.equal(byLabel("Keyer mode").writable, true, "values with spaces go to rigctld as bytes");
  for (const item of items.filter(entry => entry.label.startsWith("RF gain"))) assert.equal(item.writable, false);
});

test("QMX setting round-trips through the settings service with backup and read-back", async () => {
  const radio = fakeQmx();
  const items = await qmx.discoverQmxMenu(command => radio.query(command));
  const agc = items.find(item => item.label === "AGC mode");
  const service = settings.createSettingsService({
    settings: items, minIntervalMs: 0, isTransmitting: () => false,
    async send(command, { read }) {
      if (read) return radio.query(command);
      assert.ok(isSettingsLine(command, command), `${command} must be a settings line`);
      const match = /^MM([^=]+)=(.*)$/.exec(command);
      radio.values.set(match[1], match[2]);
      return null;
    }
  });
  assert.doesNotThrow(() => structuredClone(service.list()), "the list crosses the agent IPC");
  assert.ok(service.list().every(item => !("codec" in item)));
  const result = await service.write(agc.id, "SLOW", { role: settings.OPERATOR_ROLE });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.backup, "FAST");
  assert.equal(radio.values.get(agc.read.slice(2)), "SLOW");
  const refused = await service.write(items.find(item => item.label === "PTT delay").id, "10", { role: settings.OPERATOR_ROLE });
  assert.equal(refused.status, 403);
});

test("MM command shapes: reads exempt from the TX gate, writes only in exact form", () => {
  assert.ok(qmx.MM_READ_LINE.test("W MM0|0|1?; ;"));
  assert.ok(qmx.MM_READ_LINE.test("W MM3|0[2]; ;"));
  assert.ok(!qmx.MM_READ_LINE.test("W MM0|0=5; ;"), "a set is not a read");
  assert.ok(!qmx.MM_READ_LINE.test("W TX1; ;"));
  assert.ok(isSettingsLine("MM0|0|1=5", "MM0|0|1=5"));
  assert.ok(!isSettingsLine("MM0|0|1=5;TX1", "MM0|0|1=5;TX1"), "no chained commands");
  assert.ok(isSettingsLine("MM0|0|1=IAMBIC A", "MM0|0|1=IAMBIC A"));
  for (const bad of ["MM0|0|1=IAMBIC;TX1", "MM0|0|1=A\\0x3bTX1"]) {
    assert.ok(!isSettingsLine(bad, bad), bad);
    assert.ok(!qmx.MM_RAW_MATCHER.test(bad), bad);
  }
  assert.ok(!qmx.MM_RAW_MATCHER.test("MMAUDIO|AGC SETTINGS"), "names are never sent, only index paths");
});

test("discovery stops at the query cap", async () => {
  await assert.rejects(qmx.discoverQmxMenu(command => fakeQmx().query(command), { maxQueries: 3 }), /too many queries/);
});

test("the QMX profile maps to the discovered-menu family", () => {
  assert.equal(settings.familyOf("qrplabs-qmx"), "qmx-mm");
  assert.deepEqual(settings.familySettings("qmx-mm"), [], "items come from the radio, not the catalog");
  const row = settings.supportMatrix(settings.loadCatalogRadios()).find(radio => radio.id === "qrplabs-qmx");
  assert.equal(row.status, "menu read from the radio");
});
