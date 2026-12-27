"use strict";
// A simulated RT-950 Pro on the programming cable for tests/ferrite-backup.test.cjs: Ferrite's link (HELLO, DATA_READ,
// REBOOT; calibration and the update area refused as link.rs does), the stock bootloader (probe, hello, model, count,
// 1 KB blocks, end) and the reader image's console with fdump. Written from the protocol descriptions only; it is a
// test double, not evidence about a real radio.
const L = require("../../ferrite-link.js");
const B = require("../../ferrite-backup.js");

const CAL = [0xF000, 0x10000];
const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
const hex = (v, d) => (v >>> 0).toString(16).toUpperCase().padStart(d, "0");

function createRadioSim({ spi, uid = "3F2A91C07D44012389ABCDEF", version = "v0.9.7", build = 1, marker = null, faults = {}, mode = "ferrite", helloTail = [] } = {}) {
  const st = { mode, spi, version, flashed: [], log: [], corruptOnce: new Set(faults.corruptBlocks || []), stopAt: new Set(faults.stopAtBlocks || []), dropBootReply: new Set(faults.dropBootReplies || []),
    writesToSpi: 0, rebootRefused: !!faults.rebootRefused, readerBroken: !!faults.readerBroken };
  let cb = () => {};
  const emit = bytes => setImmediate(() => cb(bytes instanceof Uint8Array ? bytes : latin1(bytes)));
  let rx = [];

  // ---- Ferrite link
  const split = new L.FrameSplitter();
  function ferrite(chunk) {
    for (const f of split.push(chunk)) {
      if (f.length <= 1) continue; // the claim's 0x00
      let fr; try { fr = L.decodeFrame(f); } catch { continue; }
      const ans = body => emit(L.encodeFrame(fr.type | 0x80, fr.seq, Uint8Array.from(body)));
      const p = fr.payload;
      if (fr.type === 0x01) { const v = latin1(st.version); ans([0, 1, 240, 1, v.length, ...v, build, 2, 3, 3, 1, 2, 3, 4, ...helloTail]); }
      else if (fr.type === 0x61) {
        const addr = p.length >= 5 ? (p[1] | (p[2] << 8) | (p[3] << 16) | (p[4] << 24)) >>> 0 : 0;
        if (p[0] === 0 && p.length === 6) {
          const n = p[5], end = addr + n;
          if (!n || n > 232) return ans([3]);
          if (end > 0x300000 || !(end <= CAL[0] || addr >= CAL[1])) return ans([4]);
          ans([0, ...st.spi.subarray(addr, end)]);
        } else if (p[0] === 1 && p.length === 9) {
          const len = (p[5] | (p[6] << 8) | (p[7] << 16) | (p[8] << 24)) >>> 0, end = addr + len;
          if (!len || end > 0x300000 || !(end <= CAL[0] || addr >= CAL[1])) return ans([4]);
          const c = B.crc32(0, st.spi.subarray(addr, end));
          ans([0, c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24]);
        } else ans([3]);
      } else if (fr.type === 0x21) {
        if (st.rebootRefused) return ans([7]);
        ans([0]); st.log.push("reboot"); setImmediate(() => { st.mode = "boot"; boot.reset(); });
      } else ans([2]);
    }
  }

  // ---- stock bootloader
  const boot = { buf: [], blocks: [], count: 0, reset() { this.buf = []; this.blocks = []; this.count = 0; } };
  const bootReply = (cmd, result) => {
    const f = [0xAA, cmd, 0, result, 0, 0];
    const c = B.crc16x(Uint8Array.from(f.slice(1, 6)));
    emit(Uint8Array.from([...f, c >> 8, c & 255, 0x55]));
  };
  function bootloader(chunk) {
    const b = boot.buf; b.push(...chunk);
    for (;;) {
      const i = b.indexOf(0xAA);
      if (i < 0) { b.length = 0; return; }
      if (i) b.splice(0, i);
      if (b.length < 6) return;
      const len = (b[4] << 8) | b[5];
      if (b.length < 6 + len + 3) return;
      const f = b.splice(0, 6 + len + 3);
      const body = Uint8Array.from(f.slice(1, 6 + len));
      if (f[f.length - 1] !== 0x55 || B.crc16x(body) !== ((f[6 + len] << 8) | f[7 + len])) { bootReply(f[1], 0xE1); continue; }
      const cmd = f[1], seq = (f[2] << 8) | f[3], data = Uint8Array.from(f.slice(6, 6 + len));
      if (cmd === 0x42) bootReply(cmd, 0x06);
      else if (cmd === 0x0A) bootReply(cmd, 0x06);
      else if (cmd === 0x02) bootReply(cmd, String.fromCharCode(...data.subarray(0, 12)) === "RT-950      " ? 0x06 : 0xE6);
      else if (cmd === 0x04) { boot.count = (data[0] << 8) | data[1]; bootReply(cmd, 0x06); }
      else if (cmd === 0x03) {
        if (seq > boot.blocks.length) { bootReply(cmd, 0xE2); continue; }
        boot.blocks[seq] = data;
        const key = `${st.flashed.length}:${seq}`;
        if (st.dropBootReply.has(key)) { st.dropBootReply.delete(key); continue; }
        bootReply(cmd, 0x06);
      } else if (cmd === 0x45) {
        bootReply(cmd, 0x06);
        const img = new Uint8Array(boot.blocks.length * 1024);
        boot.blocks.forEach((blk, k) => img.set(blk, k * 1024));
        st.flashed.push(img);
        const text = Buffer.from(img).toString("latin1");
        st.log.push("flashed:" + (text.includes("fdump <addr> <len>") ? "reader" : text.includes("Ferrite terminal") ? "ferrite" : "other"));
        setImmediate(() => {
          if (text.includes("fdump <addr> <len>")) { st.mode = st.readerBroken ? "dead" : "reader"; rx = []; }
          else if (text.includes("Ferrite terminal")) st.mode = "ferrite";
          else st.mode = "dead";
        });
      } else bootReply(cmd, 0xE5);
    }
  }

  // ---- reader console + fdump
  const fd = { state: "idle", frames: [], k: 0, sync: "" };
  const frame = (type, addr, data) => {
    const h = Uint8Array.from([0x46, 0x44, type, 0, addr & 255, (addr >>> 8) & 255, (addr >>> 16) & 255, addr >>> 24, data.length & 255, data.length >> 8]);
    const c = B.crc32(B.crc32(0, h), data);
    const out = new Uint8Array(h.length + data.length + 4);
    out.set(h); out.set(data, 10); out.set([c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24], 10 + data.length);
    return out;
  };
  const sendFrame = () => {
    let f = fd.frames[fd.k];
    if (st.corruptOnce.has(fd.k)) { st.corruptOnce.delete(fd.k); f = f.slice(); f[20] ^= 0xFF; }
    emit(f);
  };
  function reader(chunk) {
    if (fd.state === "sync") {
      fd.sync += String.fromCharCode(...chunk);
      if (fd.sync.includes("FDS1")) { fd.state = "send"; emit("FDOK"); setImmediate(sendFrame); }
      return;
    }
    if (fd.state === "send") {
      for (const b of chunk) {
        if (b === 0x06) {
          fd.k++;
          if (fd.k >= fd.frames.length) { fd.state = "idle"; emit(`\r\nfdump end crc32 ${hex(fd.crc, 8)}, ${fd.len} bytes in ${fd.frames.length - 1} blocks, 0 resends, 1 ms\r\n> `); return; }
          if (st.stopAt.delete(fd.k)) { fd.state = "idle"; emit("\r\nfdump stopped at 000000: no acknowledgement; back to 115200 baud\r\n> "); return; }
          sendFrame();
        } else if (b === 0x15) sendFrame();
        else if (b === 0x18) { fd.state = "idle"; emit("\r\nfdump stopped at 000000: cancelled by the host; back to 115200 baud\r\n> "); return; }
      }
      return;
    }
    for (const b of chunk) {
      if (b === 0x0d) { const line = String.fromCharCode(...rx).trim(); rx = []; emit("\r\n"); command(line); }
      else if (b >= 0x20 && b < 0x7f) { rx.push(b); emit(Uint8Array.of(b)); }
    }
  }
  function command(line) {
    const w = line.split(/\s+/);
    const num = s => (s && /^(0x[0-9a-f]+|\d+)$/i.test(s) ? Number(s) : NaN);
    if (w[0] === "help" || w[0] === "?") emit("sys | flash | flashcrc   (SPI flash, read only)\r\nfdump <addr> <len> [baud]   (SPI flash, read only)\r\nmdump <addr> <len>\r\nreader | reboot | off\r\n> ");
    else if (w[0] === "sys") emit(`Ferrite reader v0.1.0  clock 120 MHz  mcu idcode 70050344  flash 1024 KB  uid ${uid}\r\n> `);
    else if (w[0] === "flash") emit(`flash id EF${st.spi.length === 4 << 20 ? "4016" : "4015"} (Winbond, ${st.spi.length / 1024} KB) status 00 uid A0010203040506FF  cal sector sum 00001234\r\n> `);
    else if (w[0] === "flashcrc") emit(`flash crc32 ${hex(B.crc32(0, st.spi), 8)} over ${st.spi.length / 1024} KB, 5 s (read + CRC 1024 KB/s)\r\n> `);
    else if (w[0] === "mdump") {
      if (!marker) emit("?  (help)\r\n> ");
      else { const sum = marker.reduce((a, b) => a + b, 0) & 255; emit(`80F0000:${Buffer.from(marker).toString("hex").toUpperCase()}*${hex(sum, 2)}\r\ndump: end\r\n> `); }
    } else if (w[0] === "fdump") {
      const addr = num(w[1]), len = num(w[2]), baud = w[3] ? Number(w[3]) : 500000;
      if (!(addr >= 0) || !(len > 0) || addr + len > st.spi.length) return emit(`fdump: outside the ${st.spi.length / 1024} KB chip\r\n> `);
      emit(`fdump ${hex(addr, 6)} ${hex(len, 0)} ${baud} ready, clock 120 MHz\r\n`);
      fd.frames = []; fd.k = 0; fd.sync = ""; fd.len = len; fd.crc = B.crc32(0, st.spi.subarray(addr, addr + len));
      for (let a = 0; a < len; a += 4096) fd.frames.push(frame(0x42, addr + a, st.spi.subarray(addr + a, addr + Math.min(len, a + 4096))));
      const end = new Uint8Array(16), dv = new DataView(end.buffer);
      dv.setUint32(0, addr, true); dv.setUint32(4, len, true); dv.setUint32(8, fd.crc, true);
      fd.frames.push(frame(0x45, addr, end));
      fd.state = "sync";
    } else if (w[0] === "reboot") { emit("rebooting\r\n"); setImmediate(() => { st.mode = "boot"; boot.reset(); }); }
    else if (w[0] === "") emit("> ");
    else emit("?  (help)\r\n> ");
  }

  return {
    state: st,
    transport: {
      onData(f) { cb = f; },
      async write(bytes) {
        const chunk = Uint8Array.from(bytes);
        if (st.mode === "ferrite") ferrite(chunk);
        else if (st.mode === "boot") bootloader(chunk);
        else if (st.mode === "reader") reader(chunk);
      }
    }
  };
}

/** A radio-shaped SPI image: calibration present, data elsewhere, the rest erased. */
function makeSpi(size = 2 << 20, { pendingUpdate = false, blankCal = false } = {}) {
  const spi = new Uint8Array(size).fill(0xff);
  for (let i = 0; i < 0xF000; i++) spi[i] = (i * 7 + 3) & 255;
  if (!blankCal) for (let i = 0xF000; i < 0x10000; i++) spi[i] = (i * 13 + 1) & 255;
  for (let i = 0x10000; i < 0x30000; i++) spi[i] = (i >> 3) & 255;
  if (pendingUpdate && size > 0x300001) { spi[0x300000] = 0xA5; spi[0x300001] = 0x5A; }
  return spi;
}

/** A .btf-shaped image with the RT-950 model tag and a text mark (zero key: the text stays readable, as Ferrite's images). */
function makeBtf(mark, size = 6 * 1024) {
  const b = new Uint8Array(size).fill(0xff);
  b.set(latin1("RT-950      "), 0x3E0);
  b.set(latin1("RT-950      "), 0xBE0); // image 0x7E0: the tag the bootloader checks at power-on
  b.fill(0, 0x400, 0x410); // Ferrite's all-zero key
  b.set(latin1(mark), 0x900);
  return b;
}

module.exports = { createRadioSim, makeSpi, makeBtf };
