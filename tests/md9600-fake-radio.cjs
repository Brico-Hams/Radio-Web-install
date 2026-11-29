const R = require("../radio-core.js");
require("../transports.js");
require("../backup-store.js");
require("../gd77-connector.js");
require("../md9600-backup.js");
require("../md9600-gate.js");

const le = data => new DataView(data.buffer, data.byteOffset, data.byteLength);

function byteAt(seed, area, address) {
  let h = Math.imul((address ^ (area << 27) ^ seed) >>> 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  return (h ^ (h >>> 13)) & 255;
}

// Fake MD-9600 running OpenGD77, following the documented CPS protocol:
//   R area addr32BE len16BE -> 52 len16BE data (or a single 2D on refusal); C sub -> 2D.
class FakeMd9600 extends R.BufferedTransport {
  constructor(options = {}) {
    super();
    this.opened = true;
    this.seed = options.seed ?? 1;
    this.radioType = options.radioType ?? 5;
    this.flashId = options.flashId ?? 0x4018;
    this.chipBytes = options.chipBytes ?? 0x1000000;
    this.romBytes = options.romBytes ?? 0x100000;
    this.options = options;
    this.requests = [];
    this.readsAt = new Map();
  }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  calibration() {
    const out = new Uint8Array(512);
    for (let i = 0; i < 512; i++) out[i] = byteAt(this.seed + 77, 10, i);
    if (this.options.blankCalibration) out.fill(0xff);
    return out;
  }
  info() {
    const raw = new Uint8Array(46);
    le(raw).setUint32(0, 3, true);
    le(raw).setUint32(4, this.radioType, true);
    raw.set(new TextEncoder().encode("OpenGD77 test"), 8);
    raw.set(new TextEncoder().encode("20260101120000"), 24);
    le(raw).setUint32(40, this.flashId, true);
    return raw;
  }
  async write(data) {
    this.requests.push(data.slice());
    const count = this.requests.length;
    if (this.options.disconnectAfter && count > this.options.disconnectAfter) { this.fail(new Error("USB desconectado")); return; }
    if (data[0] === 0x43) { this.push(Uint8Array.of(0x2d)); return; }
    const area = data[1];
    const address = le(data).getUint32(2, false);
    const length = le(data).getUint16(6, false);
    const key = `${area}:${address}`;
    const times = (this.readsAt.get(key) || 0) + 1;
    this.readsAt.set(key, times);
    const o = this.options;
    if (o.silentArea === area || (o.silentAreaAt && o.silentAreaAt.area === area && o.silentAreaAt.address === address)) return;
    if (o.refuseArea === area) { this.push(Uint8Array.of(0x2d)); return; }
    let body;
    if (area === 9) body = this.info();
    // Measured on a real RT90 (OpenGD77 e779365): area 10 ignores the address and always answers from 0
    else if (area === 10) body = this.calibration().slice(0, length);
    else if (area === 1 || area === 5) {
      const limit = area === 1 ? this.chipBytes : this.romBytes;
      if (address + length > limit) { this.push(Uint8Array.of(0x2d)); return; }
      body = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        let at = address + i;
        if (area === 1 && o.mirrorSpi) at &= (this.chipBytes >> 1) - 1;
        body[i] = byteAt(this.seed, area, at);
      }
      if (area === 1) {
        const cal = this.calibration();
        for (let i = 0; i < length; i++) if (address + i >= 0x10000 && address + i < 0x10200) body[i] = cal[address + i - 0x10000];
      }
      if (o.blankArea === area) body.fill(0xff);
      if (o.corruptSecondRead && o.corruptSecondRead.area === area && o.corruptSecondRead.address === address && times === 2) body[3] ^= 0x40;
    } else { this.push(Uint8Array.of(0x2d)); return; }
    const reported = o.shortReadAt && o.shortReadAt.area === area && o.shortReadAt.address === address ? length - 1 : length;
    if (o.corruptSecondRead && o.corruptSecondRead.area === area && area === 10 && o.corruptSecondRead.address === address && times === 2) body[3] ^= 0x40;
    const reply = new Uint8Array(3 + body.length);
    reply[0] = 0x52;
    le(reply).setUint16(1, reported, false);
    reply.set(body, 3);
    this.push(reply);
  }
}

const SMALL = Object.freeze({ chipBytes: 0x100000, flashId: 0x4014, romBytes: 0x20000 });
const fakeSmall = (options = {}) => new FakeMd9600({ chipBytes: SMALL.chipBytes, flashId: SMALL.flashId, romBytes: SMALL.romBytes, ...options });
const quick = (extra = {}) => ({ sessionId: "sesion-1", timeoutMs: 30, settleMs: 1, appVersion: "test", transportKind: "fake", ...extra });
const smallOptions = (extra = {}) => quick({ profile: SMALL, ...extra });

module.exports = { R, FakeMd9600, fakeSmall, SMALL, quick, smallOptions, byteAt, le };
