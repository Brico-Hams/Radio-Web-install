"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../ferrite-link.js");

function makeRadio({ channels = {}, contacts = [], ackWrites = true, corruptReadback = false, failIndex = -1 } = {}) {
  const state = { clock: { utc: 0, source: 0 }, channels, contacts: contacts.slice(), writes: [] };
  let cb = null;
  const reply = (type, seq, body) => cb(L.encodeFrame(type, seq, Uint8Array.from(body)));
  const bitmap = idx => {
    const max = idx.length ? Math.max(...idx) : 0, bytes = new Uint8Array(Math.ceil((max + 1) / 8));
    for (const i of idx) bytes[i >> 3] |= 1 << (i & 7);
    return Array.from(bytes);
  };
  const transport = {
    onFrame(f) { cb = f; },
    async send(frame) {
      const { type, seq, payload: p } = L.decodeFrame(frame);
      const u16 = o => p[o] | (p[o + 1] << 8);
      if (type === L.OP.HELLO) { const fw = Array.from("Ferrite 0.3", c => c.charCodeAt(0)); reply(type, seq, [0, 3, 0, fw.length, ...fw]); }
      else if (type === L.OP.USED) {
        if (p[0] === L.WHAT.CONTACT) reply(type, seq, [0, state.contacts.length & 255, 0, 0, 0, ...bitmap(state.contacts.map((_, i) => i))]);
        else reply(type, seq, [0, Object.keys(state.channels).length, 0, 0, 0, ...bitmap(Object.keys(state.channels).map(Number))]);
      } else if (type === L.OP.READ_MANY) {
        const first = u16(1), count = u16(3), out = [];
        const table = p[0] === L.WHAT.CONTACT ? Object.fromEntries(state.contacts.map((c, i) => [i, c])) : state.channels;
        let next = first;
        for (let i = first; i < first + count; i++) {
          next = i + 1;
          if (!table[i]) continue;
          let rec = Array.from(table[i]);
          if (corruptReadback && p[0] === L.WHAT.CHANNEL) rec[30] ^= 1;
          out.push(i & 255, i >> 8, rec.length, ...rec);
        }
        reply(type, seq, [0, next & 255, next >> 8, ...out]);
      } else if (type === L.OP.WRITE_MANY) {
        const what = p[0], index = u16(1), len = p[3], rec = p.slice(4, 4 + len);
        state.writes.push([what, index]);
        if (index === failIndex) { reply(type, seq, [1]); return; }
        if (what === L.WHAT.CONTACT) {
          const call = String.fromCharCode(...rec.subarray(0, 10).filter(Boolean));
          const at = state.contacts.findIndex(c => String.fromCharCode(...c.subarray(0, 10).filter(Boolean)) === call);
          if (at >= 0) state.contacts[at] = rec; else state.contacts.push(rec);
        } else state.channels[index] = rec;
        reply(type, seq, [0, ackWrites ? 1 : 0]);
      } else if (type === L.OP.CLOCK) {
        if (p.length === 4) state.clock = { utc: (p[0] | (p[1] << 8) | (p[2] << 16) | (p[3] << 24)) >>> 0, source: 2 };
        reply(type, seq, [0, state.clock.utc & 255, (state.clock.utc >> 8) & 255, (state.clock.utc >> 16) & 255, state.clock.utc >>> 24, state.clock.source]);
      }
    }
  };
  return { transport, state };
}
function chan(name, rxHz, extra = 0x5a) {
  const r = new Uint8Array(40).fill(extra);
  r[2] = 1; r[3] = 0;
  const v = rxHz / 10; r[4] = v & 255; r[5] = (v >> 8) & 255; r[6] = (v >> 16) & 255; r[7] = (v >>> 24) & 255;
  r.fill(0, 8, 24);
  for (let i = 0; i < name.length; i++) r[8 + i] = name.charCodeAt(i);
  return r;
}

test("COBS and CRC framing round-trips and rejects corruption", () => {
  assert.equal(L.crc16(Buffer.from("123456789")), 0x29b1);
  for (const body of [[], [0], [0, 0], [1, 2, 3], Array(254).fill(7), Array(300).fill(0)]) {
    const enc = L.cobsEncode(Uint8Array.from(body));
    assert.ok(!enc.includes(0));
    assert.deepEqual(Array.from(L.cobsDecode(enc)), body);
  }
  const f = L.encodeFrame(0x17, 9, Uint8Array.from([0, 1, 0]));
  assert.equal(f[f.length - 1], 0);
  assert.deepEqual(Array.from(L.decodeFrame(f).payload), [0, 1, 0]);
  const bad = Uint8Array.from(f); bad[2] ^= 4;
  assert.throws(() => L.decodeFrame(bad), /CRC|COBS/);
  assert.throws(() => L.encodeFrame(1, 1, new Uint8Array(241)), /larga/);
  const sp = new L.FrameSplitter();
  assert.equal(sp.push(f.subarray(0, 3)).length, 0);
  assert.equal(sp.push(f.subarray(3)).length, 1);
});

test("channel edit preserves unknown bytes and enforces the RT-950 range", () => {
  const raw = chan("SIMPLEX", 145500000);
  const c = L.decodeChannel(5, raw);
  assert.deepEqual([c.rxHz, c.name, c.zone], [145500000, "SIMPLEX", 1]);
  const out = L.editChannel(raw, { name: "REPE 2M", rxHz: 145600000 });
  assert.equal(L.decodeChannel(5, out).rxHz, 145600000);
  assert.deepEqual(Array.from(out.subarray(24)), Array.from(raw.subarray(24)));
  assert.deepEqual(Array.from(out.subarray(0, 4)), Array.from(raw.subarray(0, 4)));
  for (const bad of [{ rxHz: 50000 }, { rxHz: 1300000010 }, { rxHz: 145500005 }, { name: "x".repeat(17) }, { name: "caf\u00e9" }]) assert.throws(() => L.editChannel(raw, bad));
});

test("contact codec enforces callsign, name and padding rules", () => {
  const rec = L.encodeContact(" ea4xyz-7 ", "Ana");
  assert.equal(rec.length, 23);
  assert.deepEqual(L.decodeContact(rec), { callsign: "EA4XYZ-7", name: "Ana" });
  for (const [c, n] of [["AB", ""], ["EA4/XYZ", ""], ["EA4XYZ", "x".repeat(13)], ["EA4XYZ", "\u00f1"]]) assert.throws(() => L.encodeContact(c, n));
  const flagged = Uint8Array.from(rec); flagged[22] = 1;
  assert.throws(() => L.decodeContact(flagged));
  const dirty = Uint8Array.from(rec); dirty[15] = 0x41;
  assert.throws(() => L.decodeContact(dirty));
});

test("client reads channels by pages, verifies writes and reports clock", async () => {
  const { transport, state } = makeRadio({ channels: { 0: chan("ONE", 145000000), 1: chan("TWO", 146000000), 7: chan("SEVEN", 433000000) } });
  const c = new L.LinkClient(transport);
  const id = await c.hello();
  assert.deepEqual(id, { protocol: 3, firmware: "Ferrite 0.3" });
  assert.ok(L.checkProfile(id).ok);
  assert.equal(L.checkProfile({ protocol: 1, firmware: "unknown" }).ok, false);
  const recs = await c.readAll(L.WHAT.CHANNEL);
  assert.deepEqual(recs.map(r => r.index), [0, 1, 7]);
  const edited = L.editChannel(recs[1].raw, { name: "TWO-B" });
  const res = await c.writeChannels([{ index: 1, raw: edited }, { index: 7, raw: L.editChannel(recs[2].raw, { rxHz: 433500000 }) }]);
  assert.deepEqual([res.ok, res.applied], [true, [1, 7]]);
  assert.equal(L.decodeChannel(1, state.channels[1]).name, "TWO-B");
  assert.deepEqual((await c.readClock()), { utc: 0, source: "none" });
  const set = await c.syncClockNow(1788000000123);
  assert.deepEqual(set, { utc: 1788000000, source: "link" });
  await assert.rejects(c.setClock(1000), /2020-2100/);
  await assert.rejects(c.setClock(4102444800), /2020-2100/);
});

test("verify-after-write catches unconfirmed, corrupted and partial writes", async () => {
  let r = makeRadio({ channels: { 0: chan("A", 145000000) }, ackWrites: false });
  await assert.rejects(new L.LinkClient(r.transport).writeVerified(L.WHAT.CHANNEL, 0, chan("A", 145000000)), /no confirmo/);
  r = makeRadio({ channels: { 0: chan("A", 145000000) }, corruptReadback: true });
  await assert.rejects(new L.LinkClient(r.transport).writeVerified(L.WHAT.CHANNEL, 0, chan("A", 145000000)), /no coincide/);
  r = makeRadio({ channels: { 0: chan("A", 145000000), 1: chan("B", 146000000), 2: chan("C", 147000000) }, failIndex: 1 });
  const res = await new L.LinkClient(r.transport).writeChannels([0, 1, 2].map(index => ({ index, raw: chan("N" + index, 145000000) })));
  assert.deepEqual([res.ok, res.applied, res.failed, res.pending], [false, [0], 1, [2]]);
  assert.deepEqual(r.state.writes.map(w => w[1]), [0, 1]);
});

test("contacts: upsert by callsign is confirmed by listing; incomplete downloads are refused", async () => {
  const r = makeRadio({ contacts: [L.encodeContact("EA4AAA", "Old")] });
  const c = new L.LinkClient(r.transport);
  assert.deepEqual(await c.saveContact("ea4bbb", "New"), { callsign: "EA4BBB", name: "New" });
  assert.equal(r.state.contacts.length, 2);
  await assert.rejects(c.saveContact("EA", ""), /Indicativo/);
  const snap = L.exportSnapshot({ identity: { protocol: 3, firmware: "Ferrite 0.3" }, channels: [L.decodeChannel(0, chan("A", 145000000))],
    contacts: [{ callsign: "EA4AAA", name: "Old" }], nowMs: 1788000000000 });
  assert.equal(snap.schema, 1);
  assert.equal(snap.capturedUtc, "2026-08-29T10:40:00.000Z");
  assert.match(snap.channels[0].native, /^[0-9a-f]+$/);
});

test("requests time out instead of hanging", async () => {
  const t = { onFrame() {}, send: async () => {} };
  await assert.rejects(new L.LinkClient(t, { timeoutMs: 20 }).hello(), /Sin respuesta/);
});
