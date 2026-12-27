(function (root) {
  "use strict";
  // Ferrite RT-950 Pro: complete backup from Web Install, written from the public protocol descriptions in FerriteFW/ferrite
  // (crates/ferrite-core/src/reader.rs, link.rs, tools/flash.py, tools/btf.py, tools/ffw.py; PolyForm Noncommercial 1.0.0,
  // "Required Notice: Copyright 2026 Alex Harvey (https://ferritefw.dev)"). No Ferrite code or binary is bundled here.
  //
  // Why three paths (see docs/ferrite/RESPALDO-COMPLETO.md):
  //  - Ferrite running answers DATA_READ (LINK-59) for 0x000000-0x2FFFFF but always refuses calibration (0x00F000-0x00FFFF)
  //    and the update area (0x300000 up). That copy writes nothing to the radio, but it cannot restore calibration.
  //  - The whole chip, calibration included, is only readable by Ferrite's "reader" image (`fdump`), which reads and never
  //    writes the SPI flash. Getting it running means flashing it into the MCU through the stock bootloader in Ferrite's
  //    place, then reinstalling Ferrite's MCU image (the SPI data is untouched). That path WRITES FIRMWARE: it needs the
  //    signed release files and an explicit confirmation, and it is only exercised against the simulator in tests.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const req = name => (typeof module !== "undefined" ? require("./" + name + ".js") : R[{ "ferrite-link": "FerriteLink", "ferrite-hash": "FerriteHash", "ferrite-fpkg": "FerriteFpkg" }[name]]);

  // ---- constants (Ferrite layout 3 and the reader protocol)
  const CAL = Object.freeze({ start: 0x00F000, end: 0x010000 });
  const UPDATE_AREA = 0x300000;
  const DATA_END = UPDATE_AREA;
  const SECTOR = 0x1000;
  const CHIP_SIZES = Object.freeze([2 << 20, 4 << 20, 8 << 20]);
  const MARKER_ADDR = 0x080F0000, MARKER_LEN = 16;
  const READ_MAX = 232;
  const LINK = Object.freeze({ HELLO: 0x01, REBOOT: 0x21, DATA_READ: 0x61, ANSWER: 0x80, EVENT: 0x51 });
  const LINK_STATUS = ["ok", "trama erronea", "tipo desconocido", "argumento erroneo", "rechazado", "no autorizado (PIN)",
    "pendiente en la radio", "ocupado", "no encontrado", "invalido", "cancelado"];
  const FD = Object.freeze({ HDR: 10, BLOCK: 4096, ACK: 0x06, NAK: 0x15, CAN: 0x18, B: 0x42, E: 0x45 });
  const BOOT = Object.freeze({ HELLO: 0x0A, MODEL: 0x02, COUNT: 0x04, DATA: 0x03, END: 0x45, PROBE: 0x42, ACK: 0x06, BLOCK: 1024,
    MODEL_OFF: 0x3E0, MODEL_OFF_BOOT_BTF: 0xBE0, KEY_OFF: 0x400, MODEL_TAG: "RT-950      ", MAX: 0xFD000 + 0x400 });
  const BOOT_RESULTS = { 0x06: "ok", 0xE1: "trama o longitud erronea", 0xE2: "bloque fuera de orden", 0xE3: "fallo al escribir la Flash",
    0xE5: "orden no valida ahora", 0xE6: "modelo rechazado" };
  const READER_MARK = "fdump <addr> <len>";
  const FERRITE_MARK = "Ferrite terminal";
  /** Ferrite's release key (FerriteFW/ferrite minisign.pub, key ID 5B2C47F45817851B), the one Ferrite Console carries. */
  const FERRITE_RELEASE_PUBKEY = "RWQbhRdY9EcsW+Has6GdiIJMPCVPZltho1Lv4lkOpBYls0fxgxZ6Tvai";
  const CONFIRM_READER = "CARGAR LECTOR Y REINSTALAR FERRITE";
  const CONFIRM_REINSTALL = "REINSTALAR FERRITE";
  const CONFIRM_OTHER = "REINSTALAR OTRA VERSION";
  const CONFIRM_TX = "HABILITAR TRANSMISION";
  const MAX_ENTRY = 16 * 1024 * 1024; // largest ZIP entry read, declared or inflated
  const MAX_TOTAL = 40 * 1024 * 1024; // all entries of one ZIP together (declared)
  const MAX_ENTRIES = 32;

  class BackupError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
  const fail = (code, msg) => { throw new BackupError(code, msg); };
  const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  const asText = (b, from = 0, to = b.length) => { let s = ""; for (let i = from; i < to; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, Math.min(to, i + 8192))); return s; };
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  const hex8 = v => (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
  const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const p32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const sha256Hex = b => req("ferrite-hash").toHex(req("ferrite-hash").sha256(b));
  const contains = (bytes, ascii) => asText(bytes).includes(ascii);

  // ---- CRC-32 (zlib / ISO-HDLC), continued: crc32(crc32(0, a), b) == crc32(0, a ++ b)
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  function crc32(crc, data) {
    let c = ~crc >>> 0;
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  }
  // CRC-16/XMODEM, big-endian on the wire (the stock bootloader's frames)
  function crc16x(data) {
    let c = 0;
    for (const x of data) { c ^= x << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
    return c;
  }

  // ---- ZIP (stored entries written; stored or, with an inflater, deflated entries read)
  function createZip(entries) {
    const parts = [], central = [];
    let offset = 0;
    for (const { name, data } of entries) {
      const n = latin1(name), crc = crc32(0, data);
      const local = new Uint8Array(30 + n.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true); lv.setUint16(26, n.length, true); local.set(n, 30);
      const cd = new Uint8Array(46 + n.length), cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true); cv.setUint16(14, 0x21, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, offset, true); cd.set(n, 46);
      parts.push(local, data); central.push(cd); offset += local.length + data.length;
    }
    const cdSize = central.reduce((a, c) => a + c.length, 0);
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + cdSize + 22);
    let o = 0;
    for (const p of [...parts, ...central, end]) { out.set(p, o); o += p.length; }
    return out;
  }
  async function readZip(bytes, inflate = null) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) fail("bad_zip", "No es un ZIP (falta el registro final).");
    const count = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    if (count > MAX_ENTRIES) fail("zip_too_big", `ZIP con mas de ${MAX_ENTRIES} entradas rechazado.`);
    const out = new Map();
    let total = 0;
    for (let k = 0; k < count; k++) {
      if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) fail("bad_zip", "Directorio ZIP danado.");
      const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lo = dv.getUint32(p + 42, true), name = asText(b, p + 46, p + 46 + nlen);
      if (usize > MAX_ENTRY || csize > MAX_ENTRY) fail("zip_too_big", `Entrada de mas de 16 MiB rechazada: ${name}.`);
      total += usize;
      if (total > MAX_TOTAL) fail("zip_too_big", "ZIP de mas de 40 MiB descomprimido rechazado.");
      if (lo + 30 > b.length || dv.getUint32(lo, true) !== 0x04034b50) fail("bad_zip", `Cabecera local danada: ${name}.`);
      const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      if (start + csize > b.length) fail("bad_zip", `Entrada truncada: ${name}.`);
      let data = b.slice(start, start + csize);
      if (method === 8) {
        if (!inflate) fail("bad_zip", `Entrada comprimida sin descompresor: ${name}.`);
        data = await inflate(data);
        if (data.length > MAX_ENTRY) fail("zip_too_big", `Entrada de mas de 16 MiB rechazada: ${name}.`);
      } else if (method !== 0) fail("bad_zip", `Metodo ZIP ${method} no admitido: ${name}.`);
      if (data.length !== usize || crc32(0, data) !== crc) fail("bad_zip", `CRC o tamano incorrecto: ${name}.`);
      if (out.has(name)) fail("bad_zip", `Entrada repetida: ${name}.`);
      out.set(name, data);
      p += 46 + nlen + xlen + clen;
    }
    return out;
  }
  /** The browser's raw-DEFLATE inflater, when it has one (DecompressionStream). */
  const browserInflate = typeof DecompressionStream === "function" ? async data => {
    const rd = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks = []; let n = 0;
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      n += value.length;
      if (n > MAX_ENTRY) { try { await rd.cancel(); } catch { /* already stopped */ } fail("zip_too_big", "Entrada de mas de 16 MiB rechazada al descomprimir."); }
      chunks.push(value);
    }
    const out = new Uint8Array(n); let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  } : null;

  // ---- BLAKE2b-512 (RFC 7693), for minisign's prehashed "ED" signatures
  const B2_IV = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
  const B2_SIGMA = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3], [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
    [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8], [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13], [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
    [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11], [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10], [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
    [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0]];
  const M64 = (1n << 64n) - 1n;
  const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & M64;
  function blake2b512(data) {
    const h = B2_IV.slice(); h[0] ^= 0x01010040n; // digest 64, no key, fanout 1, depth 1
    const block = new Uint8Array(128);
    let t = 0n;
    const compress = last => {
      const m = new Array(16);
      for (let i = 0; i < 16; i++) { let w = 0n; for (let j = 7; j >= 0; j--) w = (w << 8n) | BigInt(block[i * 8 + j]); m[i] = w; }
      const v = [...h, ...B2_IV];
      v[12] ^= t & M64; v[13] ^= t >> 64n; if (last) v[14] ^= M64;
      const G = (a, b, c, d, x, y) => {
        v[a] = (v[a] + v[b] + x) & M64; v[d] = rotr(v[d] ^ v[a], 32n); v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 24n);
        v[a] = (v[a] + v[b] + y) & M64; v[d] = rotr(v[d] ^ v[a], 16n); v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 63n);
      };
      for (let r = 0; r < 12; r++) {
        const s = B2_SIGMA[r % 10];
        G(0, 4, 8, 12, m[s[0]], m[s[1]]); G(1, 5, 9, 13, m[s[2]], m[s[3]]); G(2, 6, 10, 14, m[s[4]], m[s[5]]); G(3, 7, 11, 15, m[s[6]], m[s[7]]);
        G(0, 5, 10, 15, m[s[8]], m[s[9]]); G(1, 6, 11, 12, m[s[10]], m[s[11]]); G(2, 7, 8, 13, m[s[12]], m[s[13]]); G(3, 4, 9, 14, m[s[14]], m[s[15]]);
      }
      for (let i = 0; i < 8; i++) h[i] ^= v[i] ^ v[i + 8];
    };
    let i = 0;
    while (data.length - i > 128) { block.set(data.subarray(i, i + 128)); t += 128n; compress(false); i += 128; }
    block.fill(0); block.set(data.subarray(i)); t += BigInt(data.length - i); compress(true);
    const out = new Uint8Array(64);
    for (let k = 0; k < 8; k++) for (let j = 0; j < 8; j++) out[k * 8 + j] = Number((h[k] >> BigInt(8 * j)) & 0xffn);
    return out;
  }

  // ---- minisign (Ed25519, prehashed "ED" or legacy "Ed"), as tools/ffw.py's minisign_verify
  const b64 = s => { const t = String(s).trim(); if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return null; const bin = typeof atob === "function" ? atob(t) : Buffer.from(t, "base64").toString("latin1"); return latin1(bin); };
  function readPubkey(text) {
    const lines = String(text).trim().split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("untrusted comment:"));
    const raw = lines.length ? b64(lines[lines.length - 1]) : null;
    if (!raw || raw.length !== 42 || raw[0] !== 0x45 || raw[1] !== 0x64) fail("bad_key", "No es una clave publica minisign.");
    return { keyId: raw.slice(2, 10), pk: raw.slice(10) };
  }
  /** Problems with a minisign signature over `data` (empty array: good). */
  function minisignVerify(pubkeyText, data, sigText) {
    const { keyId, pk } = readPubkey(pubkeyText);
    const lines = (typeof sigText === "string" ? sigText : asText(sigText)).split(/\r?\n/);
    if (lines.length < 4 || !lines[0].startsWith("untrusted comment:") || !lines[2].startsWith("trusted comment: ")) return ["La firma no es minisign."];
    const raw = b64(lines[1]), glob = b64(lines[3]);
    if (!raw || !glob || raw.length !== 74 || glob.length !== 64) return ["La firma no es minisign."];
    const alg = asText(raw, 0, 2), kid = raw.slice(2, 10), sig = raw.slice(10);
    if (hex(kid) !== hex(keyId)) return [`Firmado con la clave ${hex(kid.slice().reverse()).toUpperCase()}, no con ${hex(keyId.slice().reverse()).toUpperCase()}.`];
    let msg;
    if (alg === "ED") msg = blake2b512(data); else if (alg === "Ed") msg = data; else return ["Algoritmo de firma desconocido."];
    const verify = req("ferrite-fpkg").verifyStrict;
    if (!verify(pk, msg, sig)) return ["La firma no corresponde al archivo: archivo cambiado o danado."];
    const tc = latin1(unescape(encodeURIComponent(lines[2].slice("trusted comment: ".length))));
    const both = new Uint8Array(sig.length + tc.length); both.set(sig); both.set(tc, sig.length);
    if (!verify(pk, both, glob)) return ["El comentario de confianza de la firma fue modificado."];
    return [];
  }

  // ---- images the stock bootloader takes (.btf) and Ferrite's update file (.ffw)
  /** What a .btf is: the reader, Ferrite, or something else; never flashed when its model tag isn't the RT-950's. */
  function classifyBtf(btf) {
    const b = btf instanceof Uint8Array ? btf : new Uint8Array(btf);
    if (b.length < 0x800 || b.length > BOOT.MAX) return { ok: false, kind: "unknown", reason: "Tamano impropio de un .btf del RT-950 Pro." };
    if (asText(b, BOOT.MODEL_OFF, BOOT.MODEL_OFF + 12) !== BOOT.MODEL_TAG) return { ok: false, kind: "unknown", reason: "La etiqueta de modelo no es la del RT-950 (0x3E0)." };
    // btf.check_image: the tag the bootloader checks at every power-on (image 0x7E0, file 0xBE0) and Ferrite's all-zero key
    if (asText(b, BOOT.MODEL_OFF_BOOT_BTF, BOOT.MODEL_OFF_BOOT_BTF + 12) !== BOOT.MODEL_TAG) return { ok: false, kind: "unknown", reason: "Falta la etiqueta RT-950 de arranque (0x7E0 de la imagen): la radio mostraria «Firmware Error!»." };
    if (b.subarray(BOOT.KEY_OFF, BOOT.KEY_OFF + 16).some(x => x !== 0)) return { ok: false, kind: "unknown", reason: "La clave del .btf no es la clave cero de las imagenes Ferrite." };
    if (contains(b, "Ferrite restorer")) return { ok: false, kind: "restorer", reason: "Es el restaurador de stock de Ferrite, no el lector: no se usa aqui." };
    const reader = contains(b, READER_MARK) && contains(b, "Ferrite reader"), ferrite = contains(b, FERRITE_MARK);
    return { ok: reader !== ferrite, kind: reader ? "reader" : ferrite ? "ferrite" : "unknown", size: b.length, sha256: sha256Hex(b),
      blocks: Math.ceil(b.length / BOOT.BLOCK), reason: reader || ferrite ? "" : "No parece ni el lector Ferrite ni Ferrite (marcas no encontradas)." };
  }
  /** The reader image checked before anything is written: its minisign signature by the release key, its model, its marks. */
  function checkReader(btf, sigText, { pubkey = FERRITE_RELEASE_PUBKEY, allowUnsigned = false } = {}) {
    const c = classifyBtf(btf), problems = [];
    if (!c.ok || c.kind !== "reader") problems.push(c.reason || "No es la imagen lectora de Ferrite.");
    if (sigText) problems.push(...minisignVerify(pubkey, btf, sigText));
    else if (!allowUnsigned) problems.push("Falta la firma .minisig del lector (ferrite-reader.btf.minisig).");
    return { ok: !problems.length, problems, info: c, signed: !!sigText && !problems.length };
  }
  /** A .ffw opened and checked as tools/ffw.py check does for the MCU image: signature over manifest.json, model, hash. */
  async function checkFfw(ffw, { pubkey = FERRITE_RELEASE_PUBKEY, allowUnsigned = false, inflate = browserInflate } = {}) {
    const z = await readZip(ffw, inflate);
    const mbytes = z.get("manifest.json"), sig = z.get("manifest.minisig"), problems = [];
    if (!mbytes) fail("bad_ffw", "No es un .ffw de Ferrite: falta manifest.json.");
    let m; try { m = JSON.parse(asText(mbytes)); } catch { fail("bad_ffw", "manifest.json no es JSON."); }
    if (m.format !== "ferrite-update-1") problems.push(`Formato ${m.format}: se esperaba ferrite-update-1.`);
    if (sig) problems.push(...minisignVerify(pubkey, mbytes, sig));
    else if (!allowUnsigned) problems.push("El .ffw no esta firmado: solo se instala una version publicada.");
    if (m.model !== "RT-950") problems.push(`Modelo ${m.model}, no RT-950.`);
    const fw = (m.files || []).find(f => f.file === "firmware.btf" && f.target === "mcu");
    const btf = z.get("firmware.btf");
    if (!fw || !btf) problems.push("El .ffw no trae firmware.btf.");
    else if (btf.length !== fw.size || sha256Hex(btf) !== fw.sha256) problems.push("firmware.btf no coincide con el manifiesto.");
    const c = btf ? classifyBtf(btf) : null;
    if (c && (!c.ok || c.kind !== "ferrite")) problems.push(c.reason || "firmware.btf no es una imagen Ferrite.");
    return { ok: !problems.length, problems, manifest: m, btf, info: c, signed: !!sig && !problems.length };
  }

  // ---- a byte wire over a transport { write(bytes) -> Promise, onData(cb) }
  class Wire {
    constructor(transport, { sleep, now } = {}) {
      this.t = transport; this.buf = []; this.last = 0;
      this.sleep = sleep || (ms => new Promise(r => setTimeout(r, ms)));
      this.now = now || (() => Date.now());
      transport.onData(chunk => { for (const b of chunk) this.buf.push(b); this.last = this.now(); });
    }
    write(x) { return this.t.write(typeof x === "string" ? latin1(x) : x); }
    clear() { this.buf.length = 0; }
    text() { return asText(Uint8Array.from(this.buf)); }
    async waitText(re, ms) {
      const end = this.now() + ms;
      for (;;) { const m = re.exec(this.text()); if (m) return m; if (this.now() >= end) return null; await this.sleep(5); }
    }
    async take(n, ms) {
      const end = this.now() + ms;
      while (this.buf.length < n) { if (this.now() >= end) return null; await this.sleep(2); }
      return Uint8Array.from(this.buf.splice(0, n));
    }
    async quiet(qms, maxMs) {
      const end = this.now() + maxMs;
      while (this.now() - this.last < qms) { if (this.now() >= end) return false; await this.sleep(5); }
      return true;
    }
  }

  // ---- the reader image's console and fdump (reader.rs)
  const RE = Object.freeze({
    prompt: /(?:^|\n)> $/,
    help: /fdump <addr> <len>/,
    sys: / uid ([0-9A-F]{24})[\r\n]/,
    flash: /flash id ([0-9A-F]{6}) \(([^,]+), (\d+) KB\)[^\r\n]*[\r\n]/,
    marker: /80F0000:([0-9A-F]{32})\*([0-9A-F]{2})(?=[\s\S]*?dump: end)|\?  \(help\)|mdump: [^\r\n]*[\r\n]/,
    flashcrc: /flash crc32 ([0-9A-F]{8}) over (\d+) KB[^\r\n]*[\r\n]/,
    ready: /fdump(?:: [^\r\n]*|[ ][0-9A-F]{6} [0-9A-F]+ \d+ ready[^\r\n]*)[\r\n]|\?  \(help\)/,
    result: /fdump (?:end crc32 ([0-9A-F]{8})|stopped at [^\r\n]*)[\r\n]/
  });
  class ReaderClient {
    constructor(wire, { lineMs = 3000, crcMs = 180000, ackMs = 2000 } = {}) { this.w = wire; this.lineMs = lineMs; this.crcMs = crcMs; this.ackMs = ackMs; }
    async cmd(line, re, ms = this.lineMs) {
      this.w.clear();
      await this.w.write(line + "\r");
      return this.w.waitText(re, ms);
    }
    /** True when the reader image (not Ferrite, not stock) answers on the cable. */
    async probe() { return !!(await this.cmd("help", RE.help)); }
    async sys() { const m = await this.cmd("sys", RE.sys); if (!m) fail("reader_sys", "El lector no dio el ID de la radio (sys)."); return m[1]; }
    async flash() {
      const m = await this.cmd("flash", RE.flash);
      if (!m) fail("reader_flash", "El lector no identifico la Flash SPI.");
      const kb = Number(m[3]);
      return { id: m[1], vendor: m[2], kb, bytes: kb * 1024, chip: `${m[2]} ${m[1]}, ${kb} KB` };
    }
    /** Stock's marker sector's 16 bytes (BACKUP-12), or null when this reader has no mdump. Sum checked. */
    async marker() {
      const m = await this.cmd(`mdump 0x${MARKER_ADDR.toString(16).toUpperCase()} ${MARKER_LEN}`, RE.marker);
      if (!m || !m[1]) return null;
      const bytes = Uint8Array.from(m[1].match(/../g).map(x => parseInt(x, 16)));
      if ((bytes.reduce((a, b) => a + b, 0) & 255) !== parseInt(m[2], 16)) fail("reader_marker", "Linea mdump con suma incorrecta.");
      return bytes;
    }
    async flashcrc() {
      const m = await this.cmd("flashcrc", RE.flashcrc, this.crcMs);
      if (!m) fail("reader_crc", "El lector no respondio a flashcrc.");
      return { crc: parseInt(m[1], 16) >>> 0, bytes: Number(m[2]) * 1024 };
    }
    /** `fdump addr len 115200`: blocks of 4 KB, each CRC-32 checked, ACK/NAK, the end frame's CRC over all the data. */
    async fdump(addr, len, { onProgress = () => {}, baud = 115200 } = {}) {
      const w = this.w;
      const m = await this.cmd(`fdump 0x${addr.toString(16).toUpperCase()} 0x${len.toString(16).toUpperCase()} ${baud}`, RE.ready, 5000);
      if (!m) fail("fdump_silent", "El lector no respondio a fdump.");
      if (!m[0].startsWith("fdump ")) fail("fdump_refused", "El lector rechazo fdump: " + m[0].trim());
      w.clear();
      const syncEnd = w.now() + 2500;
      let synced = false;
      while (!synced && w.now() < syncEnd) {
        await w.write("FDS1");
        if (await w.waitText(/FDOK/, 100)) synced = true;
      }
      if (!synced) fail("fdump_sync", "Sin FDOK del lector.");
      const t = w.text(), at = t.indexOf("FDOK");
      w.buf.splice(0, at + 4);
      const out = new Uint8Array(len);
      let done = 0, crc = 0, naks = 0, resends = null;
      const giveUp = (code, msg) => { throw Object.assign(new BackupError(code, msg), { partial: out.subarray(0, done), naks }); };
      const nak = async (why, head = new Uint8Array(0)) => {
        await w.quiet(30, 2000);
        const gone = /fdump stopped at [^\r\n]*/.exec(asText(head) + w.text()); // the reader's console is back: no frame will come
        if (gone) giveUp("fdump_stopped", "El lector detuvo la lectura: " + gone[0]);
        if (++naks > 40) giveUp("fdump_naks", "Demasiados reenvios: " + why);
        w.clear(); await w.write(Uint8Array.of(FD.NAK));
      };
      for (;;) {
        const hdr = await w.take(FD.HDR, this.ackMs + 500);
        if (!hdr) { await nak("sin trama"); continue; }
        if (hdr[0] !== 0x46 || hdr[1] !== 0x44 || (hdr[2] !== FD.B && hdr[2] !== FD.E)) { await nak("cabecera", hdr); continue; }
        const fAddr = le32(hdr, 4), fLen = hdr[8] | (hdr[9] << 8);
        if (fLen > FD.BLOCK) { await nak("longitud"); continue; }
        const body = await w.take(fLen + 4, this.ackMs + 500);
        if (!body) { await nak("trama corta"); continue; }
        const data = body.subarray(0, fLen);
        if (crc32(crc32(0, hdr), data) !== le32(body, fLen)) { await nak("CRC de trama"); continue; }
        if (hdr[2] === FD.E) {
          const [s, l, c, r] = [0, 4, 8, 12].map(o => le32(data, o));
          if (fLen !== 16 || s !== addr || l !== len) fail("fdump_end", "Trama final con rango distinto.");
          if (done !== len) fail("fdump_short", `Trama final antes de tiempo (${done}/${len}).`);
          if (c !== crc) fail("fdump_crc", `CRC total distinto: radio ${hex8(c)}, leido ${hex8(crc)}.`);
          resends = r;
          await w.write(Uint8Array.of(FD.ACK));
          break;
        }
        const expect = addr + done;
        if (fAddr < expect && fAddr + fLen <= expect) { await w.write(Uint8Array.of(FD.ACK)); continue; } // a resent copy
        if (fAddr !== expect || done + fLen > len) fail("fdump_order", `Bloque fuera de orden en 0x${fAddr.toString(16)}.`);
        out.set(data, done); crc = crc32(crc, data); done += fLen;
        await w.write(Uint8Array.of(FD.ACK));
        onProgress(done, len);
      }
      const res = await w.waitText(RE.result, 5000);
      if (res && !res[1]) fail("fdump_stopped", "El lector detuvo la lectura: " + res[0].trim());
      if (res && (parseInt(res[1], 16) >>> 0) !== crc) fail("fdump_crc", "La linea final del lector no coincide con el CRC leido.");
      return { data: out, crc, resends, naks, resultLine: !!res };
    }
    async reboot() { this.w.clear(); await this.w.write("reboot\r"); }
  }

  /** Problems that make a whole-chip image unusable as Ferrite's backup (tools/flash.py check_backup), plus warnings. */
  function checkChipImage(spi, flashBytes = spi.length) {
    const errors = [], warnings = [];
    if (!CHIP_SIZES.includes(spi.length)) errors.push(`${spi.length} bytes: una copia completa mide 2, 4 u 8 MB.`);
    if (flashBytes && spi.length !== flashBytes) errors.push("El tamano leido no coincide con el que declara la Flash.");
    const cal = spi.subarray(CAL.start, CAL.end);
    if (cal.length < SECTOR || cal.every(x => x === 0xff) || cal.every(x => x === 0)) errors.push("Sector de calibracion (0xF000) vacio: no es copia de una radio funcionando.");
    if (spi.length > UPDATE_AREA + 1) {
      const h = (spi[UPDATE_AREA] << 8) | spi[UPDATE_AREA + 1];
      if (h === 0x5aa5 || h === 0xa55a) warnings.push("Hay una actualizacion pendiente en 0x300000: flash.py y Ferrite Console no instalan Ferrite sobre esta copia.");
    }
    return { errors, warnings, calibrationCrc32: hex8(crc32(0, cal)) };
  }

  /** The .fbin (Ferrite Console decision 407): a zip of manifest.json and spi.bin, as tools/flash.py read_backup opens it. */
  function buildFbin({ spi, uid, chip, marker = null, savedIso = new Date().toISOString(), tool = "BricoHams Radio Web Install", ferrite = null }) {
    const manifest = {
      format: "ferrite-backup", version: 1, radio_id: uid, saved: savedIso, console: tool, chip,
      spi: { file: "spi.bin", bytes: spi.length, sha256: sha256Hex(spi), crc32: hex8(crc32(0, spi)) },
      marker: marker ? hex(marker) : null, icons: null, ssb: null
    };
    // The build the radio ran before the reader went in (SOLO-RX or TX), so a later reinstall need not trust localStorage alone.
    if (ferrite) manifest.ferrite = { kind: ferrite.kind, version: ferrite.version };
    const zip = createZip([{ name: "manifest.json", data: latin1(JSON.stringify(manifest, null, 1) + "\n") }, { name: "spi.bin", data: spi }]);
    return { zip, manifest };
  }
  /** A .fbin opened and every part checked against its manifest (Console's openFbin, flash.py's read_backup). */
  async function openFbin(bytes, inflate = browserInflate) {
    const z = await readZip(bytes, inflate);
    const mf = z.get("manifest.json"), spi = z.get("spi.bin");
    if (!mf || !spi) fail("bad_fbin", "No es una copia Ferrite (.fbin): falta manifest.json o spi.bin.");
    const manifest = JSON.parse(asText(mf));
    if (manifest.format !== "ferrite-backup") fail("bad_fbin", "No es una copia Ferrite (.fbin).");
    if (sha256Hex(spi) !== manifest.spi?.sha256) fail("bad_fbin", "spi.bin no coincide con su manifiesto (archivo danado).");
    const icons = z.get("icons.bin") || null;
    if (icons && (!manifest.icons || sha256Hex(icons) !== manifest.icons.sha256)) fail("bad_fbin", "icons.bin no coincide con su manifiesto.");
    const marker = /^[0-9a-f]{32}$/.test(manifest.marker || "") ? Uint8Array.from(manifest.marker.match(/../g).map(x => parseInt(x, 16))) : null;
    return { spi, manifest, marker, icons, check: checkChipImage(spi) };
  }

  /** The whole chip through a running reader: identity, marker, the radio's CRC, fdump, every check, then the radio's CRC
   *  again (an independent re-read of the chip), and the .fbin rebuilt and reopened before it is offered. */
  async function readerBackup(wire, { onStep = () => {}, onProgress = () => {}, reread = true, reader = new ReaderClient(wire), ferrite = null } = {}) {
    onStep("probe");
    if (!(await reader.probe())) fail("not_reader", "La radio no responde como lector Ferrite (help sin fdump).");
    const uid = await reader.sys();
    const flash = await reader.flash();
    if (!CHIP_SIZES.includes(flash.bytes)) fail("chip_size", `Flash de ${flash.kb} KB: no es un RT-950 Pro conocido.`);
    const marker = await reader.marker();
    onStep("flashcrc");
    const before = await reader.flashcrc();
    if (before.bytes !== flash.bytes) fail("chip_size", "flashcrc cubre un tamano distinto del de la Flash.");
    onStep("fdump");
    // The reader ends a dump after 10 unanswered sends of a block (a busy computer is enough): go on from the last
    // checked block. The CRC of the whole chip below still decides.
    const dump = { data: new Uint8Array(flash.bytes), crc: 0, resends: 0, naks: 0 };
    let done = 0, resumes = 0;
    while (done < flash.bytes) {
      try {
        const part = await reader.fdump(done, flash.bytes - done, { onProgress: d => onProgress(done + d, flash.bytes) });
        dump.data.set(part.data, done); done += part.data.length; dump.resends += part.resends; dump.naks += part.naks;
      } catch (error) {
        if (!error.partial?.length || ++resumes > 20) throw error;
        dump.data.set(error.partial, done); done += error.partial.length; dump.naks += error.naks;
        const end = wire.now() + 30000;
        while (!(await reader.probe())) if (wire.now() >= end) throw error;
      }
    }
    dump.crc = crc32(0, dump.data);
    if (dump.crc !== before.crc) fail("crc_mismatch", `Lo leido (${hex8(dump.crc)}) no coincide con el CRC de la radio (${hex8(before.crc)}).`);
    let after = null;
    if (reread) {
      onStep("reread");
      after = await reader.flashcrc();
      if (after.crc !== before.crc) fail("crc_changed", "La Flash cambio durante la copia (CRC distinto en la relectura).");
    }
    const check = checkChipImage(dump.data, flash.bytes);
    if (check.errors.length) fail("bad_image", check.errors.join(" "));
    const { zip, manifest } = buildFbin({ spi: dump.data, uid, chip: flash.chip, marker, ferrite });
    const reopened = await openFbin(zip, null);
    if (reopened.manifest.spi.sha256 !== manifest.spi.sha256) fail("fbin_verify", "El .fbin no se pudo verificar al reabrirlo.");
    onStep("done");
    return { fbin: zip, manifest, uid, flash, marker, radioCrc: hex8(before.crc), rereadCrc: after ? hex8(after.crc) : null,
      resends: dump.resends, naks: dump.naks, resumes, warnings: check.warnings, calibrationCrc32: check.calibrationCrc32, complete: true };
  }

  // ---- Ferrite Link on the cable (COBS frames; answers carry type | 0x80)
  class LinkSession {
    constructor(wire, { timeoutMs = 2000 } = {}) { this.w = wire; this.seq = 0; this.timeoutMs = timeoutMs; this.split = new (req("ferrite-link").FrameSplitter)(); this.frames = []; }
    /** TERM-2: Ctrl-C closes the radio's terminal if it holds the cable, then a 0x00 gives the cable to the link. */
    async claim() { await this.w.write(Uint8Array.of(0x03)); await this.w.sleep(300); this.w.clear(); await this.w.write(Uint8Array.of(0x00)); }
    async request(type, payload = new Uint8Array(0)) {
      const L = req("ferrite-link");
      const seq = this.seq = (this.seq + 1) & 255;
      this.w.clear(); this.frames = [];
      await this.w.write(L.encodeFrame(type, seq, payload));
      const end = this.w.now() + this.timeoutMs;
      for (;;) {
        if (this.w.buf.length) for (const f of this.split.push(this.w.buf.splice(0))) this.frames.push(f);
        while (this.frames.length) {
          let f; try { f = L.decodeFrame(this.frames.shift()); } catch { continue; }
          if (f.seq === seq && f.type === (type | LINK.ANSWER)) {
            if (!f.payload.length) fail("link_short", "Respuesta vacia.");
            return { status: f.payload[0], data: f.payload.subarray(1) };
          }
        }
        if (this.w.now() >= end) fail("link_timeout", "Ferrite no responde por el cable (Puerto de cable en Auto o Link).");
        await this.w.sleep(3);
      }
    }
    async ok(type, payload) {
      const r = await this.request(type, payload);
      if (r.status !== 0) fail("link_status_" + r.status, `Ferrite respondio: ${LINK_STATUS[r.status] || r.status}.`);
      return r.data;
    }
    /** HELLO as Ferrite's link.rs answers it: protocol, MAX_PAYLOAD, authorised, version text, build byte, caps, layouts. */
    async hello() {
      const d = await this.ok(LINK.HELLO, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0, ...latin1("BricoHamsWebInstall")]));
      return parseHello(d);
    }
    async reboot() { const r = await this.request(LINK.REBOOT); if (r.status !== 0) fail("link_reboot", `Ferrite rechazo REBOOT: ${LINK_STATUS[r.status] || r.status}.`); }
  }
  function parseHello(d) {
    if (d.length < 4) fail("bad_hello", "HELLO incompleto.");
    if (d[0] !== 1) fail("bad_protocol", `Ferrite habla el protocolo Link ${d[0]}; este cliente habla el 1.`);
    const n = d[3], version = d.length >= 4 + n ? asText(d, 4, 4 + n) : "";
    const build = d[4 + n], caps = d[5 + n];
    const kinds = ["RX", "TX", "TX-dry", "TX-dry-on"];
    return { protocol: d[0], maxPayload: d[1], authorised: !!d[2], version, build: build === undefined ? null : build,
      kind: build === undefined ? "?" : kinds[build & 3], bench: !!(build & 0x80), unofficial: !!(build & 0x40), caps: caps ?? 0,
      model: d[12 + n] ?? 1, // only a radio that is not the RT-950 Pro (or a flavoured build) sends it
      layout: d.length >= 8 + n ? { own: d[6 + n], found: d[7 + n] } : null };
  }

  /** The data range copied through running Ferrite (DATA_READ), calibration excluded by the firmware; every 64 KB region
   *  re-read by the radio's own CRC-32 and compared. Writes nothing. Not a restore source for calibration. */
  async function linkDataBackup(session, { onProgress = () => {}, chunk = READ_MAX, region = 0x10000, busyRetries = 200, end = DATA_END } = {}) {
    const hello = await session.hello();
    const ranges = [[0, CAL.start], [CAL.end, end]];
    const data = new Uint8Array(end).fill(0xff);
    const total = ranges.reduce((a, [s, e]) => a + e - s, 0);
    let done = 0;
    const ask = async payload => {
      for (let i = 0, lost = 0; ; i++) {
        let r;
        // Reading changes nothing, so a lost answer is asked again, up to two times.
        try { r = await session.request(LINK.DATA_READ, payload); } catch (e) { if (e.code !== "link_timeout" || ++lost > 2) throw e; continue; }
        if (r.status === 7 && i < busyRetries) { await session.w.sleep(20); continue; }
        if (r.status === 8) fail("no_flash", "Ferrite no tiene Flash de datos aqui (no encontrado).");
        if (r.status !== 0) fail("link_status_" + r.status, `DATA_READ: ${LINK_STATUS[r.status] || r.status}.`);
        return r.data;
      }
    };
    for (const [s, e] of ranges) {
      for (let a = s; a < e;) {
        const n = Math.min(chunk, e - a);
        const got = await ask(Uint8Array.from([0, ...p32(a), n]));
        if (got.length !== n) fail("short_read", `DATA_READ devolvio ${got.length} de ${n} bytes en 0x${a.toString(16)}.`);
        data.set(got, a); a += n; done += n; onProgress(done, total);
      }
    }
    const regions = [];
    for (const [s, e] of ranges) for (let a = s; a < e; a = Math.min(e, a + region)) {
      const len = Math.min(e, a + region) - a;
      const radio = le32(await ask(Uint8Array.from([1, ...p32(a), ...p32(len)])), 0);
      const local = crc32(0, data.subarray(a, a + len));
      if (radio !== local) fail("crc_mismatch", `Relectura distinta en 0x${a.toString(16)}: radio ${hex8(radio)}, copia ${hex8(local)}.`);
      regions.push({ start: a, len, crc32: hex8(local) });
    }
    const manifest = {
      format: "bricohams-ferrite-data", version: 1, complete: false,
      scope: "Rango de datos de Ferrite por DATA_READ. SIN calibracion (0x00F000-0x00FFFF, rellena con 0xFF) ni area de actualizacion (0x300000+). No sirve para flash.py ni para restaurar la calibracion.",
      firmware: hello.version, build: hello.kind, layout: hello.layout, saved: new Date().toISOString(),
      excluded: [{ start: "0x00F000", end: "0x010000", reason: "calibracion: Ferrite la rechaza" }, { start: "0x300000", end: "fin", reason: "area de actualizacion" }],
      data: { file: "data.bin", bytes: data.length, sha256: sha256Hex(data), crc32: hex8(crc32(0, data)) }, regions
    };
    const zip = createZip([{ name: "manifest.json", data: latin1(JSON.stringify(manifest, null, 1) + "\n") }, { name: "data.bin", data }]);
    return { zip, manifest, hello };
  }

  // ---- the stock bootloader (flash.py): AA cmd seq(2) len(2) data CRC16-XMODEM(BE) 55; replies AA cmd 00 result 00 00 crc crc 55
  function bootFrame(cmd, seq = 0, data = new Uint8Array(0)) {
    const body = new Uint8Array(5 + data.length);
    body[0] = cmd; body[1] = seq >> 8; body[2] = seq & 255; body[3] = data.length >> 8; body[4] = data.length & 255; body.set(data, 5);
    const c = crc16x(body), out = new Uint8Array(body.length + 4);
    out[0] = 0xAA; out.set(body, 1); out[out.length - 3] = c >> 8; out[out.length - 2] = c & 255; out[out.length - 1] = 0x55;
    return out;
  }
  class BootFlasher {
    constructor(wire, { probeMs = 50, waitMs = 30000, replyMs = 2000, blockReplyMs = 3000, tries = 3 } = {}) { Object.assign(this, { w: wire, probeMs, waitMs, replyMs, blockReplyMs, tries }); }
    async reply(ms) {
      const end = this.w.now() + ms, b = this.w.buf;
      for (;;) {
        while (b.length >= 9) {
          const i = b.indexOf(0xAA);
          if (i < 0) { b.length = 0; break; }
          if (i) b.splice(0, i);
          if (b.length < 9) break;
          const f = b.slice(0, 9);
          if (f[8] === 0x55 && crc16x(f.slice(1, 6)) === ((f[6] << 8) | f[7])) { b.splice(0, 9); return { cmd: f[1], result: f[3] }; }
          b.splice(0, 1);
        }
        if (this.w.now() >= end) return null;
        await this.w.sleep(2);
      }
    }
    /** Floods probes until the bootloader answers (its ~200 ms window at power-on, or E5 once inside). */
    async enter() {
      const end = this.w.now() + this.waitMs;
      while (this.w.now() < end) {
        this.w.clear();
        await this.w.write(bootFrame(BOOT.PROBE));
        const r = await this.reply(this.probeMs);
        if (r && r.cmd === BOOT.PROBE) { await this.w.sleep(100); this.w.clear(); return true; }
      }
      return false;
    }
    async command(cmd, seq = 0, data, ms = this.replyMs) {
      for (let t = 0; t < this.tries; t++) {
        this.w.clear();
        await this.w.write(bootFrame(cmd, seq, data));
        const r = await this.reply(ms);
        if (!r || r.result === 0xE1) continue;
        return r.result;
      }
      return null;
    }
    /** Sends a .btf as Radtel's updater does (count = blocks - 1); stops at the first refused block. */
    async flash(btf, { onProgress = () => {} } = {}) {
      const blocks = [];
      for (let i = 0; i < btf.length; i += BOOT.BLOCK) { const b = new Uint8Array(BOOT.BLOCK); b.set(btf.subarray(i, i + BOOT.BLOCK)); blocks.push(b); }
      const n = Math.max(blocks.length - 1, 1);
      for (const [cmd, data] of [[BOOT.HELLO, new Uint8Array(0)], [BOOT.MODEL, btf.slice(BOOT.MODEL_OFF, BOOT.MODEL_OFF + 32)], [BOOT.COUNT, Uint8Array.of(n >> 8, n & 255)]]) {
        const r = await this.command(cmd, 0, data);
        if (r !== BOOT.ACK) fail("boot_cmd", `Bootloader, orden ${cmd.toString(16)}: ${r === null ? "sin respuesta" : BOOT_RESULTS[r] || r}.`);
      }
      for (let seq = 0; seq < blocks.length; seq++) {
        const r = await this.command(BOOT.DATA, seq, blocks[seq], this.blockReplyMs);
        if (r !== BOOT.ACK) fail("boot_block", `Bloque ${seq}: ${r === null ? "sin respuesta" : BOOT_RESULTS[r] || r}. La radio queda en el bootloader: repite la instalacion.`);
        onProgress(seq + 1, blocks.length);
      }
      const end = await this.command(BOOT.END);
      return { blocks: blocks.length, endAck: end === BOOT.ACK, warning: end === BOOT.ACK ? "" : "El bootloader no confirmo el final (END): comprueba que la radio arranca." };
    }
  }

  async function waitReader(wire, ms, reader = new ReaderClient(wire, { lineMs: 500 })) {
    const end = wire.now() + ms;
    while (wire.now() < end) { if (await reader.probe()) return true; await wire.sleep(250); }
    return false;
  }
  async function waitFerrite(wire, ms, opts = {}) {
    const end = wire.now() + ms;
    while (wire.now() < end) {
      try { const s = new LinkSession(wire, { timeoutMs: 1000 }); await s.claim(); return await s.hello(); }
      catch { await wire.sleep(opts.retryMs ?? 1000); }
    }
    return null;
  }

  /**
   * The complete backup of a radio running Ferrite, calibration included. WRITES FIRMWARE: the reader replaces Ferrite in
   * the MCU, then Ferrite's MCU image goes back. Order (Ferrite Console's BACKUP-9/BACKUP-2.1):
   *  1. every file checked (signatures, model, marks), the running Ferrite's version equal to the .ffw's, nothing written;
   *  2. the explicit confirmation; 3. REBOOT → bootloader → reader; 4. readerBackup; 5. `saveBackup(fbin)` must confirm the
   *  file is saved (and re-read) before anything else is written; 6. reader `reboot` → bootloader → Ferrite;
   *  7. Ferrite answers HELLO with the same version. A failure after step 3 reports where the radio is and how to recover.
   */
  async function fullBackupWithReader(wire, { readerBtf, readerSig, ffw, confirmation, saveBackup, onStep = () => {}, onProgress = () => {},
    allowUnsigned = false, allowNonRelease = false, onIdentity = () => {}, pubkey = FERRITE_RELEASE_PUBKEY, inflate = browserInflate, timing = {} } = {}) {
    onStep("check-files");
    const rd = checkReader(readerBtf, readerSig, { pubkey, allowUnsigned });
    if (!rd.ok) fail("reader_refused", "Lector rechazado: " + rd.problems.join(" "));
    const fw = await checkFfw(ffw, { pubkey, allowUnsigned, inflate });
    if (!fw.ok) fail("ffw_refused", ".ffw rechazado: " + fw.problems.join(" "));
    if (typeof saveBackup !== "function") fail("no_save", "Falta la funcion que guarda la copia antes de reinstalar.");
    onStep("hello");
    const link = new LinkSession(wire, { timeoutMs: timing.linkMs ?? 2000 });
    await link.claim();
    const before = await link.hello();
    const want = "v" + String(fw.manifest.version || "").replace(/^v/, "");
    if (before.version !== want) fail("version_mismatch", `La radio tiene Ferrite ${before.version} y el .ffw es ${want}: usa el .ffw de la version instalada.`);
    // The recorded kind is what the radio reports, never what the user picked; a mismatch is refused, an unreported kind is "unknown".
    const ffwKind = String(fw.manifest.kind || "").toLowerCase();
    const radioKind = reportedKind(before);
    if (radioKind !== "unknown" && ffwKind !== radioKind) fail("kind_mismatch", `La radio informa Ferrite ${radioKind === "rx" ? "SOLO-RX" : "TX"} y el .ffw es ${ffwKind.toUpperCase()}: usa el .ffw del mismo tipo.`);
    if (before.kind === "?" && ffwKind !== "rx") fail("kind_unknown", "La radio no informa su tipo (SOLO-RX o TX): no se reinstala un .ffw TX sin saberlo.");
    const build = buildProblem(before, fw.manifest, allowNonRelease);
    if (build) fail("build_mismatch", build);
    if (confirmation !== CONFIRM_READER) fail("not_confirmed", `Escribe exactamente «${CONFIRM_READER}» para autorizar la escritura de firmware.`);
    const state = { radio: "ferrite", before, uid: null, saved: false };
    const identity = { version: before.version, kind: before.kind, ffwSha256: sha256Hex(ffw), ffwVersion: fw.manifest.version, ffwKind: radioKind, at: new Date().toISOString() };
    await onIdentity(identity); // kept by the caller (localStorage) so a later «Reinstalar Ferrite» can insist on the same build
    const where = () => radioStateText(state.radio, state.saved);
    const warnings = [];
    try {
      onStep("reboot");
      await link.reboot();
      state.radio = "unknown";
      const boot = new BootFlasher(wire, timing.boot);
      if (!(await boot.enter())) fail("no_bootloader", "El bootloader no respondio (apaga y enciende la radio mientras espera).");
      state.radio = "boot";
      onStep("flash-reader");
      const r1 = await boot.flash(readerBtf, { onProgress: (i, n) => onProgress("reader", i, n) });
      if (r1.warning) warnings.push(r1.warning);
      state.radio = "unknown";
      if (!(await waitReader(wire, timing.readerWaitMs ?? 20000))) fail("no_reader", "El lector no arranco tras instalarlo.");
      state.radio = "reader";
      const backup = await readerBackup(wire, { onStep: s => onStep("backup-" + s), onProgress: (d, t) => onProgress("backup", d, t), reader: new ReaderClient(wire, timing.reader),
        ferrite: { kind: radioKind, version: before.version } });
      state.uid = backup.uid;
      await onIdentity({ ...identity, uid: backup.uid }); // B2: the record now names the radio (the reader's sys)
      onStep("save");
      const saved = await saveBackup(backup.fbin, backup);
      if (saved !== true) fail("not_saved", "La copia no se confirmo como guardada: no se reinstala nada hasta guardarla.");
      state.saved = true;
      onStep("reboot-reader");
      await new ReaderClient(wire).reboot();
      state.radio = "unknown";
      if (!(await boot.enter())) fail("no_bootloader", "El bootloader no respondio tras el lector.");
      state.radio = "boot";
      onStep("flash-ferrite");
      const r2 = await boot.flash(fw.btf, { onProgress: (i, n) => onProgress("ferrite", i, n) });
      if (r2.warning) warnings.push(r2.warning);
      state.radio = "unknown";
      onStep("hello-after");
      const after = await waitFerrite(wire, timing.ferriteWaitMs ?? 45000, { retryMs: timing.retryMs });
      if (!after) fail("no_ferrite", "Ferrite no respondio tras reinstalarlo.");
      state.radio = "ferrite";
      if (after.version !== before.version || after.kind !== before.kind) fail("version_after", `Ferrite responde ${after.version} ${after.kind}, se esperaba ${before.version} ${before.kind}.`);
      onStep("done");
      return { ...backup, warnings: [...backup.warnings, ...warnings], ferriteBefore: before, ferriteAfter: after, identity };
    } catch (e) {
      // Any error after the REBOOT (ours, a cancelled save dialog, a lost port) says where the radio is and what to do.
      // B4: browser errors (DOMException: a cancelled save dialog, a lost port) have a read-only message: wrap, never mutate.
      if (e && e.radioState) throw e;
      const err = new BackupError(e && e.code && typeof e.code === "string" ? e.code : (e && e.name) || "error", `${(e && e.message) || String(e)} ${where()}`);
      err.cause = e; err.radioState = state.radio; err.backupSaved = state.saved;
      throw err;
    }
  }

  /** Where the radio was left and what to do next, for any failure after Ferrite was rebooted. */
  function radioStateText(radio, saved = false) {
    return ({
      ferrite: "Ferrite sigue instalado.",
      boot: "La radio esta en el bootloader: reinstala Ferrite con «Reinstalar Ferrite».",
      reader: saved ? "La radio ejecuta el lector (sin Ferrite) y la copia esta guardada: reinstala Ferrite con «Reinstalar Ferrite»."
        : "La radio ejecuta el lector (sin Ferrite) y la copia NO esta guardada: repite «Leer con el lector ya cargado» y guarda el .fbin; despues «Reinstalar Ferrite».",
      unknown: "Estado incierto: apaga y enciende la radio y usa «Reinstalar Ferrite»; si responde el lector y no tienes la copia, primero «Leer con el lector ya cargado»."
    })[radio] || "";
  }
  /** A1: the .ffw's build kind must be the one running (Ferrite SOLO-RX never gets a TX image, nor the reverse); bench,
   *  unofficial and dry-TX test builds are refused unless explicitly allowed. "" when fine. */
  /** Kind the radio's HELLO reports: "rx", "tx" (TX or TX-dry-on) or "unknown" (not reported, or a dry/other build): only "tx" is TX. */
  function reportedKind(hello) {
    return hello && hello.kind === "RX" ? "rx" : hello && (hello.kind === "TX" || hello.kind === "TX-dry-on") ? "tx" : "unknown";
  }
  function buildProblem(hello, manifest, allowNonRelease = false) {
    const k = String(manifest.kind || "").toLowerCase();
    const want = k === "rx" ? ["RX"] : k === "tx" ? ["TX", "TX-dry-on"] : [];
    if (!want.length) return `El .ffw declara el tipo «${manifest.kind}»: solo se admiten rx (SOLO-RX) o tx.`;
    if (hello.kind !== "?" && !want.includes(hello.kind)) return `La radio ejecuta Ferrite ${hello.kind === "RX" ? "SOLO-RX" : hello.kind} y el .ffw es ${k.toUpperCase()}: usa el .ffw del mismo tipo.`;
    if (!allowNonRelease && (hello.bench || hello.unofficial || hello.kind === "TX-dry")) return "La radio ejecuta una compilacion de banco, no oficial o de TX simulado: no se reinstala desde una version publicada sin permiso explicito.";
    return "";
  }

  /** Recovery: the radio in the reader or the bootloader, Ferrite's MCU image put back from a signed .ffw. WRITES FIRMWARE. */
  async function reinstallFerrite(wire, { ffw, confirmation, expect = null, last = null, fbin = null, override = "", txConfirmation = "", onProgress = () => {}, allowUnsigned = false, pubkey = FERRITE_RELEASE_PUBKEY, inflate = browserInflate, timing = {} } = {}) {
    const fw = await checkFfw(ffw, { pubkey, allowUnsigned, inflate });
    if (!fw.ok) fail("ffw_refused", ".ffw rechazado: " + fw.problems.join(" "));
    if (confirmation !== CONFIRM_REINSTALL) fail("not_confirmed", `Escribe exactamente «${CONFIRM_REINSTALL}».`);
    // A3/B1/B2: the radio no longer runs Ferrite and can't be asked; the record kept before the reader went in decides, per
    // radio when the reader answers `sys`. An override may change the version, never the kind (SOLO-RX vs TX).
    // Without a UID (bootloader, failed sys) no record is ever picked automatically: the kind phrase is required.
    const v = String(fw.manifest.version || "").replace(/^v/, ""), k = String(fw.manifest.kind || "").toLowerCase();
    const reader = new ReaderClient(wire, { lineMs: 500 });
    const inReader = await reader.probe();
    const uid = inReader ? await reader.sys().catch(() => null) : null;
    let rec = uid ? (typeof expect === "function" ? await expect(uid) : expect) : null;
    // A user-supplied .fbin is unsigned: it is only quoted in the prompt, never a trustworthy record.
    let fbinText = "";
    if (fbin) {
      try {
        const fm = (await openFbin(fbin, inflate)).manifest;
        // Untrusted text: keep only short identifier characters so it can't carry instructions or markup.
        const clip = (x, re) => String(x || "?").replace(re, "").slice(0, 40) || "?";
        fbinText = ` El .fbin elegido dice (sin firmar, no se usa como registro): radio ${clip(fm.radio_id, /[^0-9A-Fa-f]/g)}, Ferrite ${clip(fm.ferrite && fm.ferrite.version, /[^\w.-]/g)} ${clip(fm.ferrite && fm.ferrite.kind, /[^\w-]/g).toUpperCase()}.`;
      } catch (e) { fbinText = ` El .fbin elegido no se pudo leer (${(e && e.message) || e}); se ignora.`; }
    }
    if (rec && !["rx", "tx"].includes(String(rec.ffwKind || "").toLowerCase())) rec = null; // kind "unknown": not a record
    const kindPhrase = `INSTALAR FERRITE ${k.toUpperCase()}`;
    const lastText = (last ? ` El ultimo registro del navegador es de la radio ${last.uid || "(sin UID)"}: Ferrite ${last.version || "?"} ${String(last.ffwKind || last.kind || "?").toUpperCase()}; no se usa automaticamente.` : "") + fbinText;
    if (rec) {
      const rk = String(rec.ffwKind || "").toLowerCase();
      if (rk !== k) fail("reinstall_kind", `La radio${uid ? " " + uid : ""} tenia Ferrite ${rk === "rx" ? "SOLO-RX" : rk.toUpperCase()} y este .ffw es ${k.toUpperCase()}: el tipo nunca se cambia desde aqui.`);
      if (String(rec.version || "").replace(/^v/, "") !== v && override !== CONFIRM_OTHER)
        fail("reinstall_mismatch", `La radio tenia Ferrite ${rec.version} y este .ffw es v${v}. Para instalar otra version del mismo tipo escribe «${CONFIRM_OTHER}».`);
    } else {
      if (override !== kindPhrase) fail("reinstall_unknown", `No hay registro de esta radio${uid ? " (" + uid + ")" : " (sin UID)"}. Si sabes que llevaba Ferrite ${k === "rx" ? "SOLO-RX" : k.toUpperCase()}, escribe «${kindPhrase}».${lastText}`);
      if (k === "tx" && txConfirmation !== CONFIRM_TX) fail("reinstall_tx_unconfirmed", `No consta que esta radio llevara Ferrite TX: esto habilita la transmisión. Si estas seguro, escribe tambien «${CONFIRM_TX}».${lastText}`);
    }
    if (inReader) await new ReaderClient(wire).reboot();
    const boot = new BootFlasher(wire, timing.boot);
    if (!(await boot.enter())) fail("no_bootloader", "El bootloader no respondio (apaga y enciende la radio mientras espera).");
    const r = await boot.flash(fw.btf, { onProgress });
    const after = await waitFerrite(wire, timing.ferriteWaitMs ?? 45000, { retryMs: timing.retryMs });
    if (!after) fail("no_ferrite", "Ferrite no respondio tras reinstalarlo." + (r.warning ? " " + r.warning : ""));
    const kinds = k === "rx" ? ["RX"] : ["TX", "TX-dry-on"];
    if (after.version !== "v" + v || !kinds.includes(after.kind)) fail("version_after", `Ferrite responde ${after.version} ${after.kind}, se esperaba v${v} ${k.toUpperCase()}.`);
    return { manifest: fw.manifest, ferrite: after, uid, warnings: r.warning ? [r.warning] : [] };
  }

  const api = { CAL, UPDATE_AREA, DATA_END, CHIP_SIZES, READ_MAX, LINK, FD, BOOT, READER_MARK, FERRITE_MARK, FERRITE_RELEASE_PUBKEY,
    CONFIRM_READER, CONFIRM_REINSTALL, CONFIRM_OTHER, CONFIRM_TX, MAX_ENTRY, MAX_TOTAL, MAX_ENTRIES, reportedKind, browserInflate, BackupError, buildProblem, radioStateText, crc32, crc16x, createZip, readZip, blake2b512, readPubkey, minisignVerify,
    classifyBtf, checkReader, checkFfw, Wire, ReaderClient, checkChipImage, buildFbin, openFbin, readerBackup, LinkSession, parseHello,
    linkDataBackup, bootFrame, BootFlasher, waitReader, waitFerrite, fullBackupWithReader, reinstallFerrite, sha256Hex };
  Object.assign(R, { FerriteBackup: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
