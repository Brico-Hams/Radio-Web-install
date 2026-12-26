"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const qcx = require("../qcx-menu.cjs");
const settings = require("../radio-settings.cjs");
const { isSettingsLine, KEYING_DENY } = require("../rigctld-client.cjs");

// Fake QCX+, replies shaped like the operating manual (fw 1.08/1.09, "QM" section): verbose "QMm.s t.v[.l]",
// short "QMm.s .v", set "QMm.ssv" with v the list index. Titles may hold periods ("Dbl. click").
const MENU = {
  1: [{ title: "Preset 1", value: "7030000" }],
  2: [{ title: "Interval", value: "0" }, { title: "Message 1", value: "CQ CQ DE EA5KAO" }],
  3: [{ title: "VFO mode", value: "A", list: ["A", "B", "Split"] }, { title: "RIT rate", value: "10", list: ["1", "10", "100"] }],
  4: [{ title: "Keyer mode", value: "IAMBIC A", list: ["Straight", "IAMBIC A", "IAMBIC B", "Ultimatic"] },
    { title: "Semi QSK", value: "ON", list: ["OFF", "ON"] }, { title: "Keyer speed", value: "20" }],
  5: [{ title: "Noise blnk.", value: "ON", list: ["OFF", "ON"] }],
  6: [{ title: "Mode", value: "OFF", list: ["OFF", "CW", "WSPR"] }],
  7: [{ title: "Dbl. click", value: "VFO A/B", list: ["Disable", "VFO A/B", "Message 1"] }, { title: "AGC", value: "ON", list: ["OFF", "ON"] }],
  8: [{ title: "Ref frq", value: "27004000" }, { title: "Peak BPF", value: "0", list: ["0", "1"] }],
  9: [{ title: "RF Power", value: "0", list: ["0", "1"] }]
};

function fakeQcx() {
  const sent = [];
  const at = (m, s) => MENU[m]?.[s - 1];
  return {
    sent,
    async query(command) {
      sent.push(command);
      assert.ok(qcx.QM_RAW_MATCHER.test(command), `${command} must match the QM matcher`);
      let match = /^QM(\d)\?(\d\d)$/.exec(command);
      if (match) {
        const item = at(Number(match[1]), Number(match[2]));
        return item ? `QM${match[1]}.${Number(match[2])} ${item.title}.${item.value}${item.list ? `.${item.list.join("#")}` : ""};` : "?;";
      }
      match = /^QM(\d)\.(\d\d)$/.exec(command);
      const item = match && at(Number(match[1]), Number(match[2]));
      return item ? `QM${match[1]}.${Number(match[2])} .${item.value};` : "?;";
    },
    set(command) {
      const match = /^QM(\d)\.(\d\d)(\d{1,2})$/.exec(command);
      const item = at(Number(match[1]), Number(match[2]));
      item.value = item.list[Number(match[3])];
    }
  };
}

test("discovers every QCX menu item and splits titles that hold periods", async () => {
  const items = await qcx.discoverQcxMenu(command => fakeQcx().query(command));
  assert.equal(items.length, 15);
  const click = items.find(item => item.id === "qm-7.01");
  assert.equal(click.label, "Dbl. click");
  assert.deepEqual(click.options.map(option => option.value), ["Disable", "VFO A/B", "Message 1"]);
  assert.equal(items.find(item => item.id === "qm-5.01").label, "Noise blnk.");
  assert.equal(items.find(item => item.id === "qm-1.01").read, "QM1.01");
});

test("QCX classes: list items of the operating menus write; beacon, messages, keying and alignment never do", async () => {
  const items = await qcx.discoverQcxMenu(command => fakeQcx().query(command));
  const byId = id => items.find(item => item.id === id);
  for (const id of ["qm-3.01", "qm-4.01", "qm-5.01", "qm-7.01", "qm-7.02"]) assert.equal(byId(id).writable, true, id);
  assert.equal(byId("qm-5.01").class, "rx");
  assert.equal(byId("qm-4.01").class, "tx");
  for (const id of ["qm-2.01", "qm-2.02", "qm-4.02", "qm-6.01", "qm-8.01", "qm-8.02", "qm-9.01"]) {
    assert.equal(byId(id).writable, false, id);
    assert.equal(byId(id).class, "never", id);
  }
  assert.equal(byId("qm-4.03").writable, false, "numbers: the radio reports no range");
  assert.equal(byId("qm-3.02").writable, false, "the shared link rule closes every \"RATE\" label, RIT rate included");
  assert.equal(byId("qm-1.01").writable, false);
});

test("QCX setting round-trips by list index through the settings service", async () => {
  const radio = fakeQcx();
  const items = await qcx.discoverQcxMenu(command => radio.query(command));
  const service = settings.createSettingsService({
    settings: items, minIntervalMs: 0, isTransmitting: () => false,
    async send(command, { read }) {
      if (read) return radio.query(command);
      assert.ok(isSettingsLine(command, command), `${command} must be a settings line`);
      radio.set(command);
      return null;
    }
  });
  assert.doesNotThrow(() => structuredClone(service.list()));
  const result = await service.write("qm-4.01", "Ultimatic", { role: settings.OPERATOR_ROLE });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.backup, "IAMBIC A");
  assert.equal(MENU[4][0].value, "Ultimatic");
  assert.equal((await service.write("qm-4.01", "Bogus", { role: settings.OPERATOR_ROLE })).status, 400);
  assert.equal((await service.write("qm-6.01", "CW", { role: settings.OPERATOR_ROLE })).status, 403, "beacon stays closed");
});

test("QM command shapes: reads exempt from the TX gate, writes only as an index", () => {
  assert.ok(qcx.QM_READ_LINE.test("W QM4?01; ;"));
  assert.ok(qcx.QM_READ_LINE.test("W QM4.01; ;"));
  assert.ok(!qcx.QM_READ_LINE.test("W QM4.010; ;"), "a set is not a read");
  assert.ok(isSettingsLine("QM4.012", "QM4.012"));
  assert.ok(!isSettingsLine("QM4.01IAMBIC", "QM4.01IAMBIC"), "only list indexes are written");
  assert.ok(!isSettingsLine("QM4.012;TX1", "QM4.012;TX1"));
  assert.ok(!KEYING_DENY.test("QM4.012"));
});

test("discovery stops at the query cap", async () => {
  await assert.rejects(qcx.discoverQcxMenu(command => fakeQcx().query(command), { maxQueries: 3 }), /too many queries/);
});

test("the QCX/QDX profile maps to the discovered QM family; a QDX (no QM) gives an empty menu", async () => {
  assert.equal(settings.familyOf("qrplabs-qcx-qdx"), "qcx-qm");
  assert.deepEqual(settings.familySettings("qcx-qm"), []);
  assert.deepEqual(await qcx.discoverQcxMenu(async () => "?;"), []);
  const row = settings.supportMatrix(settings.loadCatalogRadios()).find(entry => entry.id === "qrplabs-qcx-qdx");
  assert.equal(row.status, "menu read from the radio");
});
