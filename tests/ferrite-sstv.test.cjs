"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../ferrite-link.js");
const B = require("../ferrite-backup.js");
const S = require("../ferrite-sstv.js");

/** A cable radio with a flash that behaves like the chip: erase to 0xFF, program only clears bits. */
function radio({ version = "v0.9.18", busyEvery = 0, dropAt = 0, badAt = -1 } = {}) {
  const flash = new Uint8Array(0x210000).fill(0x5a), writes = [];
  let cb, n = 0;
  const split = new L.FrameSplitter();
  const u32 = (p, o) => (p[o] | (p[o + 1] << 8) | (p[o + 2] << 16) | (p[o + 3] << 24)) >>> 0;
  const handle = ({ type, payload: p }) => {
    if (type === 1) return [0, 1, 240, 1, version.length, ...Buffer.from(version), 1, 6, 3, 3, 0, 0, 0, 0];
    if (++n === dropAt) return null;
    if (busyEvery && n % busyEvery === 0) return [7];
    const a = u32(p, 1);
    if (type === 0x62) {
      if (a < 0x15d000 || a >= 0x15d000 + 2 * 41 * 4096) throw new Error("write outside the pictures to send: " + a.toString(16));
      writes.push([p[0], a]);
      if (p[0] === 0) { if (a % 4096) return [3]; flash.fill(0xff, a, a + 4096); return [0]; }
      const d = p.subarray(5);
      if (!d.length || d.length > 64 || (a & 255) + d.length > 256) return [3];
      d.forEach((v, i) => { flash[a + i] &= v; });
      if (a === badAt) flash[a] ^= 1;
      return [0];
    }
    if (p[0] === 0) return [0, ...flash.subarray(a, a + p[5])];
    const c = B.crc32(0, flash.subarray(a, a + u32(p, 5)));
    return [0, c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
  };
  const transport = { onData(f) { cb = f; }, async write(x) {
    for (const fr of split.push(x)) { if (!fr.length) continue; let f; try { f = L.decodeFrame(fr); } catch { continue; } const r = handle(f); if (r) cb(L.encodeFrame(f.type | 0x80, f.seq, Uint8Array.from(r))); }
  } };
  const wire = new B.Wire(transport, { sleep: () => Promise.resolve() });
  return { flash, writes, session: new B.LinkSession(wire, { timeoutMs: 20 }) };
}
const picture = () => { const rgba = new Uint8ClampedArray(S.WIDTH * S.LINES * 4); for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 7 + (i >> 9)) & 255; return S.toRgb565(rgba); };

test("RGB565 rows are little-endian and the size is fixed", () => {
  const rgba = new Uint8ClampedArray(S.WIDTH * S.LINES * 4); rgba.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  assert.deepEqual(Array.from(S.toRgb565(rgba).subarray(0, 6)), [0x00, 0xf8, 0xe0, 0x07, 0x1f, 0x00]);
  assert.throws(() => S.toRgb565(new Uint8Array(4)), /320 x 256/);
});

test("a picture is stored whole, header last, in the chosen slot only", async () => {
  const r = radio({ busyEvery: 97 }), pixels = picture();
  await S.upload(r.session, { slot: 1, pixels, name: "Balcón EA5" });
  const base = S.slotAddr(1);
  assert.ok(Buffer.from(r.flash.subarray(base + 4096, base + 4096 + pixels.length)).equals(Buffer.from(pixels)));
  assert.deepEqual(Array.from(r.flash.subarray(base, base + 12)), [83, 83, 84, 86, 1, 2, 0, 0xfe, 64, 1, 0, 1]);
  assert.equal(Buffer.from(r.flash.subarray(base + 20, base + 30)).toString(), "Balcon EA5");
  assert.deepEqual(r.writes.at(-1), [1, base]);
  assert.deepEqual(r.writes[0], [0, base]);
  assert.ok(r.flash.subarray(S.slotAddr(0), base).every(v => v === 0x5a), "the other slot is untouched");
});

test("a lost answer is asked again; a bad copy never gets its header", async () => {
  const lost = radio({ dropAt: 60 });
  await S.upload(lost.session, { slot: 0, pixels: picture() });
  const bad = radio({ badAt: S.slotAddr(0) + 4096 + 64 });
  await assert.rejects(S.upload(bad.session, { slot: 0, pixels: picture() }), /no coincide/);
  assert.ok(bad.flash.subarray(S.slotAddr(0), S.slotAddr(0) + 64).every(v => v === 0xff));
});

test("radios without known picture slots are never written", async () => {
  for (const [version, slot] of [["v0.9.5", 0], ["v0.9.10", 1], ["v0.9.18", 2], ["dev", 0]]) {
    const r = radio({ version });
    await assert.rejects(S.upload(r.session, { slot, pixels: picture() }), /hueco/);
    assert.equal(r.writes.length, 0);
  }
  assert.equal(S.sendSlots({ version: "v0.9.18", model: 2, layout: { own: 3, found: 3 } }), 0);
  assert.equal(S.sendSlots({ version: "v0.9.18", model: 1, layout: { own: 3, found: 2 } }), 0);
});
