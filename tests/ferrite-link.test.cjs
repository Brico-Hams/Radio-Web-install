"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../ferrite-link.js");

function makeRadio({ channels = {}, contacts = [], ackWrites = true, corruptReadback = false, failIndex = -1, pin = null, now = () => 0 } = {}) {
  // Follows the firmware (0.9.x): answers carry type | 0x80, and 10 s after the last frame the port is the terminal's until a 0x00.
  const state = { heard: -Infinity, authorised: !pin, frames: [], slot: { freq: 14552000, mode: 0, channel: 3 }, clock: { utc: 0, source: 0 }, channels, contacts: contacts.slice(), writes: [] };
  let cb = null;
  const reply = (type, seq, body) => cb(L.encodeFrame(type | 0x80, seq, Uint8Array.from(body)));
  const used = (idx, first) => {
    const count = idx.length ? Math.max(...idx) + 1 : 0, bytes = new Uint8Array(Math.ceil(Math.max(0, Math.min(count - first, 1880)) / 8));
    for (const i of idx) if (i >= first && i < first + 1880) bytes[(i - first) >> 3] |= 1 << (i & 7);
    return [0, count & 255, count >> 8, first & 255, first >> 8, ...bytes];
  };
  const transport = {
    onFrame(f) { cb = f; },
    async send(frame) {
      if (frame[0] === 0) frame = frame.subarray(1);
      else if (now() - state.heard >= 10000) return; // typed into the terminal: no answer
      state.heard = now();
      const { type, seq, payload: p } = L.decodeFrame(frame);
      state.frames.push([type, ...p]);
      const u16 = o => p[o] | (p[o + 1] << 8);
      if (type === L.OP.HELLO) { const fw = Array.from("v0.9.18", c => c.charCodeAt(0)); reply(type, seq, [0, 1, 240, state.authorised ? 1 : 0, fw.length, ...fw, 1, 6, 3, 3, 1, 0, 0, 0]); }
      else if (type === L.OP.AUTH) { state.authorised = String.fromCharCode(...p) === pin; reply(type, seq, [state.authorised ? 0 : 5]); }
      else if (!state.authorised) reply(type, seq, [5]);
      else if (type === L.OP.SLOT || type === L.OP.TUNE) {
        const s = state.slot;
        if (type === L.OP.TUNE) s.channel = u16(2);
        else if (p.length > 1) { // fields in mask order, no spare bytes (else BadArg)
          let o = 2; const m = p[1];
          if (m & 32) s.channel = 0xffff;
          if (m & 1) { s.freq = u16(o) + u16(o + 2) * 65536; o += 4; }
          if (m & 2) s.mode = p[o++];
          if (o !== p.length) { reply(type, seq, [3]); return; }
        }
        reply(type, seq, [0, p[0], 1, s.channel & 255, s.channel >> 8, s.freq & 255, (s.freq >> 8) & 255, (s.freq >> 16) & 255, s.freq >>> 24, s.mode, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      }
      else if (type === L.OP.USED) {
        if (p[0] === L.WHAT.CONTACT) reply(type, seq, used(state.contacts.map((_, i) => i), u16(1)));
        else reply(type, seq, used(Object.keys(state.channels).map(Number), u16(1)));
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
  assert.deepEqual(id, { protocol: 1, authorised: true, firmware: "v0.9.18", model: 1 });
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
  await assert.rejects(new L.LinkClient(r.transport).writeVerified(L.WHAT.CHANNEL, 0, chan("A", 145000000)), /no confirmó/);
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

test("the PIN is asked for over Bluetooth and nothing else is read before it", async () => {
  const { transport } = makeRadio({ pin: "4321", channels: { 0: chan("ONE", 145000000) } });
  const c = new L.LinkClient(transport);
  assert.equal((await c.hello()).authorised, false);
  await assert.rejects(c.readAll(L.WHAT.CHANNEL), /falta el PIN/);
  await assert.rejects(c.authenticate("12a4"), /4 a 6/);
  await assert.rejects(c.authenticate("1111"), /falta el PIN/);
  assert.equal((await c.authenticate("4321")).authorised, true);
  assert.equal((await c.readAll(L.WHAT.CHANNEL)).length, 1);
});

test("an order after a long pause still reaches the link", async () => {
  let t = 0;
  const { transport } = makeRadio({ now: () => t });
  const c = new L.LinkClient(transport, { now: () => t, timeoutMs: 20 });
  await c.hello();
  t = 60000;
  assert.equal((await c.readSlot(0)).rxHz, 145520000);
});

test("all 4000 channel positions are listed, in more than one answer", async () => {
  const { transport, state } = makeRadio({ channels: { 0: chan("A", 145000000), 1900: chan("B", 146000000), 3999: chan("C", 433000000) } });
  const recs = await new L.LinkClient(transport).readAll(L.WHAT.CHANNEL);
  assert.deepEqual(recs.map(r => r.index), [0, 1900, 3999]);
  assert.equal(state.frames.filter(f => f[0] === L.OP.USED).length, 3);
});

test("control tunes a VFO or a channel, checks the answer and never sends a wrong field", async () => {
  const { transport, state } = makeRadio();
  const c = new L.LinkClient(transport);
  assert.deepEqual([(await c.readSlot(1)).slot, (await c.readSlot(1)).channel], [1, 3]);
  const s = await c.tuneSlot(0, { rxHz: 433500000, mode: "NFM" });
  assert.deepEqual([s.rxHz, s.mode, s.channel], [433500000, "NFM", null]);
  assert.deepEqual(state.frames.at(-1), [0x16, 0, 1 | 2 | 32 | 64, ...[43350000 & 255, (43350000 >> 8) & 255, (43350000 >> 16) & 255, 43350000 >>> 24], 1]);
  assert.equal((await c.tuneChannel(0, 12)).channel, 12);
  await assert.rejects(c.tuneSlot(0, { rxHz: 433500005, mode: "FM" }), /rango/);
  await assert.rejects(c.tuneSlot(0, { rxHz: 433500000, mode: "USB" }), /Modo/);
});

test("browser timers are called without a receiver", async () => {
  const real = globalThis.setTimeout; // browsers throw "Illegal invocation" when setTimeout runs as a method of another object
  globalThis.setTimeout = function (...a) { if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation"); return real(...a); };
  try { assert.equal((await new L.LinkClient(makeRadio().transport).hello()).protocol, 1); } finally { globalThis.setTimeout = real; }
});

test("requests time out instead of hanging", async () => {
  const t = { onFrame() {}, send: async () => {} };
  await assert.rejects(new L.LinkClient(t, { timeoutMs: 20 }).hello(), /Sin respuesta/);
});

test("one lost answer while reading is asked again; a write never is", async () => {
  const { transport, state } = makeRadio({ channels: { 0: chan("ONE", 145000000), 7: chan("SEVEN", 433000000) } });
  let deliver, lose = null;
  const flaky = { onFrame: f => { deliver = f; transport.onFrame(frame => { if (L.decodeFrame(frame).type === lose) { lose = null; return; } deliver(frame); }); }, send: f => transport.send(f) };
  const c = new L.LinkClient(flaky, { timeoutMs: 30 });
  await c.hello();
  for (const op of [L.OP.USED, L.OP.READ_MANY]) {
    lose = op | 0x80;
    assert.deepEqual((await c.readAll(L.WHAT.CHANNEL)).map(r => r.index), [0, 7]);
    assert.equal(lose, null);
  }
  lose = L.OP.WRITE_MANY | 0x80;
  await assert.rejects(c.writeVerified(L.WHAT.CHANNEL, 0, chan("NEW", 145000000)));
  assert.equal(state.writes.length, 1);
  state.frames.length = 0;
  const silent = new L.LinkClient({ onFrame() {}, async send() { state.frames.push(1); } }, { timeoutMs: 20 });
  await assert.rejects(silent.readAll(L.WHAT.CHANNEL), { code: "timeout" });
  assert.equal(state.frames.length, 2, "a silent radio is not asked for ever");
});
