"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const B = require("../ferrite-backup.js");
const { createRadioSim, makeSpi, makeBtf } = require("./fixtures/ferrite-radio-sim.cjs");

// Virtual time: every sleep advances the clock, so timeouts run instantly and deterministically.
function wireFor(transport) {
  let t = 0;
  return new B.Wire(transport, { now: () => t, sleep: ms => { t += Math.max(1, ms); return new Promise(r => setImmediate(r)); } });
}
const sha = b => crypto.createHash("sha256").update(b).digest("hex");

// A throwaway minisign key (never Ferrite's): prehashed "ED" signatures as minisign -S writes them.
function minisignKey() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const pk = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url");
  const keyId = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const pub = `untrusted comment: test key\n${Buffer.concat([Buffer.from("Ed"), keyId, pk]).toString("base64")}\n`;
  const sign = (data, comment = "test build") => {
    const h = crypto.createHash("blake2b512").update(data).digest();
    const sig = crypto.sign(null, h, privateKey);
    const glob = crypto.sign(null, Buffer.concat([sig, Buffer.from(comment)]), privateKey);
    return `untrusted comment: signature\n${Buffer.concat([Buffer.from("ED"), keyId, sig]).toString("base64")}\ntrusted comment: ${comment}\n${glob.toString("base64")}\n`;
  };
  return { pub, sign };
}
function makeFfw(key, { version = "0.9.10", kind = "tx", model = "RT-950", btf = makeBtf("Ferrite terminal v0.9.10"), sign = true, tamper = false } = {}) {
  const manifest = Buffer.from(JSON.stringify({ format: "ferrite-update-1", build: "abcd", version, model, kind, layout: 3,
    files: [{ file: "firmware.btf", target: "mcu", size: btf.length, sha256: sha(btf), max: 0xFD400 }] }));
  const body = tamper ? btf.slice().fill(0, 0x1000, 0x1010) : btf;
  const entries = [{ name: "manifest.json", data: manifest }];
  if (sign) entries.push({ name: "manifest.minisig", data: Buffer.from(key.sign(manifest)) });
  entries.push({ name: "firmware.btf", data: body });
  return B.createZip(entries);
}

test("CRC-32 and BLAKE2b-512 match the reference implementations", () => {
  assert.equal(B.crc32(0, Buffer.from("123456789")), 0xCBF43926);
  assert.equal(B.crc32(B.crc32(0, Buffer.from("1234")), Buffer.from("56789")), 0xCBF43926);
  for (const n of [0, 1, 127, 128, 129, 1000]) {
    const d = crypto.randomBytes(n);
    assert.equal(Buffer.from(B.blake2b512(d)).toString("hex"), crypto.createHash("blake2b512").update(d).digest("hex"), `len ${n}`);
  }
});

test("minisign: good signature accepted; changed file, other key and changed trusted comment refused", () => {
  const k = minisignKey(), other = minisignKey(), data = Buffer.from("SHA256SUMS contents");
  const sig = k.sign(data);
  assert.deepEqual(B.minisignVerify(k.pub, data, sig), []);
  assert.match(B.minisignVerify(k.pub, Buffer.from("SHA256SUMS contentz"), sig)[0], /no corresponde/);
  assert.match(B.minisignVerify(other.pub, data, sig)[0], /no corresponde/); // same test key id, different key
  const lines = sig.split("\n"); lines[2] = "trusted comment: otro";
  assert.match(B.minisignVerify(k.pub, data, lines.join("\n"))[0], /comentario/);
  assert.equal(B.readPubkey(B.FERRITE_RELEASE_PUBKEY).keyId.length, 8);
});

test("ZIP: what createZip writes, readZip reads back; a flipped byte is caught", async () => {
  const z = B.createZip([{ name: "a.txt", data: Buffer.from("hola") }, { name: "b.bin", data: new Uint8Array(5000).fill(7) }]);
  const m = await B.readZip(z);
  assert.equal(Buffer.from(m.get("a.txt")).toString(), "hola");
  const bad = z.slice(); bad[35] ^= 1;
  await assert.rejects(B.readZip(bad), /CRC/);
});

test("reader backup over the simulated cable: .fbin with calibration, CRCs agree, resent frame handled", async () => {
  const spi = makeSpi(2 << 20);
  const marker = Uint8Array.from([0x35, 0x38, 0x56, 0x55, ...new Array(12).fill(0xff)]);
  const sim = createRadioSim({ spi, mode: "reader", marker, faults: { corruptBlocks: [3] } });
  const steps = [];
  const r = await B.readerBackup(wireFor(sim.transport), { onStep: s => steps.push(s) });
  assert.deepEqual(steps, ["probe", "flashcrc", "fdump", "reread", "done"]);
  assert.equal(r.uid, "3F2A91C07D44012389ABCDEF");
  assert.equal(r.manifest.format, "ferrite-backup");
  assert.equal(r.manifest.spi.sha256, sha(spi));
  assert.equal(r.manifest.marker, Buffer.from(marker).toString("hex"));
  assert.equal(r.radioCrc, r.rereadCrc);
  assert.ok(r.naks >= 1, "the corrupted frame was NAKed and resent");
  const back = await B.openFbin(r.fbin);
  assert.deepEqual(Buffer.from(back.spi), Buffer.from(spi));
  assert.deepEqual(back.check.errors, []);
  assert.equal(sim.state.writesToSpi, 0);
});

test("a dump the reader gives up on goes on from the last checked block; one that never advances is refused", async () => {
  const spi = makeSpi(2 << 20), progress = [];
  const sim = createRadioSim({ spi, mode: "reader", faults: { stopAtBlocks: [200, 90] } });
  const r = await B.readerBackup(wireFor(sim.transport), { onProgress: done => progress.push(done) });
  assert.equal(r.manifest.spi.sha256, sha(spi));
  assert.equal(r.resumes, 2);
  assert.deepEqual(progress, progress.slice().sort((a, b) => a - b));
  const stuck = createRadioSim({ spi, mode: "reader" });
  const wire = wireFor(stuck.transport), reader = new B.ReaderClient(wire);
  reader.fdump = async () => { throw Object.assign(new B.BackupError("fdump_naks", "nada"), { partial: new Uint8Array(0) }); };
  await assert.rejects(B.readerBackup(wire, { reader }), error => error.code === "fdump_naks");
});

test("reader backup refuses a radio that isn't the reader, and a blank calibration", async () => {
  const fer = createRadioSim({ spi: makeSpi(), mode: "ferrite" });
  await assert.rejects(B.readerBackup(wireFor(fer.transport), { reader: new B.ReaderClient(wireFor(fer.transport), { lineMs: 200 }) }), /lector/);
  const blank = createRadioSim({ spi: makeSpi(2 << 20, { blankCal: true }), mode: "reader" });
  await assert.rejects(B.readerBackup(wireFor(blank.transport)), /calibración/);
});

test("checkChipImage flags a pending update as flash.py does", () => {
  const c = B.checkChipImage(makeSpi(4 << 20, { pendingUpdate: true }));
  assert.deepEqual(c.errors, []);
  assert.match(c.warnings[0], /0x300000/);
  assert.match(B.checkChipImage(new Uint8Array(1000)).errors[0], /2, 4 u 8 MB/);
});

test("data copy through running Ferrite: no calibration, every region re-read by the radio's CRC", async () => {
  const spi = makeSpi(4 << 20);
  const sim = createRadioSim({ spi, mode: "ferrite" });
  const w = wireFor(sim.transport);
  const s = new B.LinkSession(w);
  await s.claim();
  const real = s.request.bind(s);
  let asked = 0;
  // One lost answer in the middle of the copy: that block is asked again.
  s.request = (type, ...rest) => type === B.LINK.DATA_READ && ++asked === 9 ? Promise.reject(Object.assign(new Error("silence"), { code: "link_timeout" })) : real(type, ...rest);
  const r = await B.linkDataBackup(s, { end: 0x30000 });
  assert.equal(r.manifest.complete, false);
  assert.equal(r.hello.version, "v0.9.7");
  assert.equal(r.hello.kind, "TX");
  const data = (await B.readZip(r.zip)).get("data.bin");
  assert.deepEqual(Buffer.from(data.subarray(0, 0xF000)), Buffer.from(spi.subarray(0, 0xF000)));
  assert.ok(data.subarray(0xF000, 0x10000).every(x => x === 0xff), "calibration is not in this copy");
  assert.deepEqual(Buffer.from(data.subarray(0x10000, 0x30000)), Buffer.from(spi.subarray(0x10000, 0x30000)));
  assert.equal(r.manifest.regions.length, 1 + 2);
  assert.equal(sim.state.flashed.length, 0);
});

test("classifyBtf and checkReader: model tag, marks, signature required", () => {
  const k = minisignKey();
  const reader = makeBtf("Ferrite reader v0.1.0 fdump <addr> <len>");
  assert.equal(B.classifyBtf(reader).kind, "reader");
  assert.equal(B.classifyBtf(makeBtf("Ferrite terminal")).kind, "ferrite");
  assert.equal(B.classifyBtf(makeBtf("Ferrite restorer: BACK13")).kind, "restorer");
  const wrongModel = reader.slice(); wrongModel[0x3E0] = 0x58;
  assert.equal(B.classifyBtf(wrongModel).ok, false);
  assert.equal(B.checkReader(reader, k.sign(reader), { pubkey: k.pub }).ok, true);
  assert.match(B.checkReader(reader, null, { pubkey: k.pub }).problems[0], /minisig/);
  assert.equal(B.checkReader(reader, k.sign(Buffer.from("x")), { pubkey: k.pub }).ok, false);
});

test("checkFfw: signed release accepted; unsigned, tampered or other model refused", async () => {
  const k = minisignKey();
  assert.equal((await B.checkFfw(makeFfw(k), { pubkey: k.pub })).ok, true);
  assert.match((await B.checkFfw(makeFfw(k, { sign: false }), { pubkey: k.pub })).problems.join(), /firmado/);
  assert.match((await B.checkFfw(makeFfw(k, { tamper: true }), { pubkey: k.pub })).problems.join(), /no coincide con el manifiesto/);
  assert.match((await B.checkFfw(makeFfw(k, { model: "UV-K5" }), { pubkey: k.pub })).problems.join(), /Modelo/);
});

function fullSetup(opts = {}) {
  const k = minisignKey();
  const readerBtf = makeBtf("Ferrite reader v0.1.0 fdump <addr> <len>");
  const spi = makeSpi(2 << 20);
  const sim = createRadioSim({ spi, version: "v0.9.10", ...opts.sim });
  const args = { readerBtf, readerSig: k.sign(readerBtf), ffw: makeFfw(k, opts.ffw), pubkey: k.pub, confirmation: B.CONFIRM_READER,
    timing: { boot: { waitMs: 3000 }, readerWaitMs: 3000, ferriteWaitMs: 5000, retryMs: 100 } };
  return { k, spi, sim, args };
}

test("full backup with the reader (simulator): reader in, .fbin saved, Ferrite back with the same version", async () => {
  const { spi, sim, args } = fullSetup({ sim: { faults: { dropBootReplies: ["0:2"] } } });
  let saved = null;
  const steps = [];
  const r = await B.fullBackupWithReader(wireFor(sim.transport), { ...args, onStep: s => steps.push(s), saveBackup: async f => { saved = f; return true; } });
  assert.deepEqual(sim.state.log, ["reboot", "flashed:reader", "flashed:ferrite"]);
  assert.equal(sim.state.mode, "ferrite");
  assert.equal(r.ferriteAfter.version, "v0.9.10");
  assert.equal((await B.openFbin(saved)).manifest.spi.sha256, sha(spi));
  assert.ok(steps.indexOf("save") < steps.indexOf("flash-ferrite"), "saved before Ferrite is written back");
  assert.equal(sim.state.writesToSpi, 0);
});

test("full backup: nothing is written without the exact confirmation, with a version mismatch or bad files", async () => {
  let s = fullSetup();
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, confirmation: "si", saveBackup: async () => true }), /Escribe exactamente/);
  assert.equal(s.sim.state.log.length, 0);
  s = fullSetup({ ffw: { version: "0.9.7" } });
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, saveBackup: async () => true }), /v0.9.10.*v0.9.7/);
  assert.equal(s.sim.state.log.length, 0);
  s = fullSetup();
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, readerSig: null, saveBackup: async () => true }), /Lector rechazado/);
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args }), /guarda la copia/);
  assert.equal(s.sim.state.log.length, 0);
});

test("full backup: an unsaved copy stops before Ferrite is reinstalled and says how to recover; reinstall works", async () => {
  const { sim, args } = fullSetup();
  const w = wireFor(sim.transport);
  let remembered = null;
  await assert.rejects(B.fullBackupWithReader(w, { ...args, onIdentity: id => { remembered = id; }, saveBackup: async () => false }), e => {
    assert.match(e.message, /no se reinstala nada/); assert.match(e.message, /Leer con el lector ya cargado/); assert.equal(e.radioState, "reader"); return true;
  });
  assert.equal(sim.state.mode, "reader");
  assert.deepEqual([remembered.version, remembered.kind, remembered.ffwKind], ["v0.9.10", "TX", "tx"]);
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: args.pubkey, confirmation: "ok", expect: remembered, timing: args.timing }), /REINSTALAR FERRITE/);
  const r = await B.reinstallFerrite(w, { ffw: args.ffw, pubkey: args.pubkey, confirmation: B.CONFIRM_REINSTALL, expect: remembered, timing: args.timing });
  assert.equal(r.ferrite.version, "v0.9.10");
  assert.equal(sim.state.mode, "ferrite");
});

test("full backup: a reader that never starts leaves a recovery message", async () => {
  const { sim, args } = fullSetup({ sim: { faults: { readerBroken: true } } });
  await assert.rejects(B.fullBackupWithReader(wireFor(sim.transport), { ...args, saveBackup: async () => true }), e => {
    assert.match(e.message, /lector no arrancó/); assert.match(e.message, /Reinstalar Ferrite/); return true;
  });
});

test("A1: SOLO-RX radio never gets a TX .ffw (nor the reverse); bench builds refused; nothing written", async () => {
  let s = fullSetup({ sim: { build: 0 } }); // RECEIVE build running, .ffw is tx
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, saveBackup: async () => true }), /SOLO-RX.*TX/);
  assert.equal(s.sim.state.log.length, 0);
  s = fullSetup({ sim: { build: 0x81 } }); // bench TX
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, saveBackup: async () => true }), /banco/);
  assert.equal(s.sim.state.log.length, 0);
  assert.equal(B.buildProblem({ kind: "RX" }, { kind: "rx" }), "");
  assert.match(B.buildProblem({ kind: "TX" }, { kind: "rx" }), /mismo tipo/);
});

test("A2: a cancelled save dialog or a lost port after the REBOOT still says where the radio is", async () => {
  const { sim, args } = fullSetup();
  const abort = Object.assign(new Error("The user aborted a request."), { name: "AbortError" });
  await assert.rejects(B.fullBackupWithReader(wireFor(sim.transport), { ...args, saveBackup: async () => { throw abort; } }), e => {
    assert.equal(e.radioState, "reader"); assert.equal(e.backupSaved, false); assert.match(e.message, /aborted.*Leer con el lector ya cargado/); return true;
  });
});

test("A3: reinstall refuses another version or kind than the radio had, unless explicitly overridden", async () => {
  const { k, sim, args } = fullSetup({ sim: { mode: "reader" } });
  const w = wireFor(sim.transport);
  const prev = { version: "v0.9.6", kind: "TX", ffwKind: "tx" };
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: prev, timing: args.timing }), /v0.9.6.*v0.9.10/);
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: { version: "v0.9.10", ffwKind: "rx" }, timing: args.timing }), /SOLO-RX/);
  assert.equal(sim.state.flashed.length, 0);
  const r = await B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: prev, override: B.CONFIRM_OTHER, timing: args.timing });
  assert.equal(r.ferrite.version, "v0.9.10");
});

test("B4: a DOMException (cancelled save dialog, lost port) is wrapped, keeping the radio state", async () => {
  const { sim, args } = fullSetup();
  const dom = new DOMException("The user aborted a request.", "AbortError");
  await assert.rejects(B.fullBackupWithReader(wireFor(sim.transport), { ...args, saveBackup: async () => { throw dom; } }), e => {
    assert.ok(e instanceof B.BackupError); assert.equal(e.cause, dom); assert.equal(e.radioState, "reader");
    assert.match(e.message, /aborted.*Leer con el lector ya cargado/); return true;
  });
});

test("B1: the override changes the version, never SOLO-RX vs TX; without a record the kind must be stated", async () => {
  const { k, sim, args } = fullSetup({ sim: { mode: "reader" } });
  const w = wireFor(sim.transport);
  const rx = { version: "v0.9.10", ffwKind: "rx" };
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: rx, override: B.CONFIRM_OTHER, timing: args.timing }), /nunca se cambia/);
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: null, override: B.CONFIRM_OTHER, timing: args.timing }), /INSTALAR FERRITE TX/);
  assert.equal(sim.state.flashed.length, 0);
  await assert.rejects(B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: null, override: "INSTALAR FERRITE TX", timing: args.timing }), /habilita la transmisión/);
  assert.equal(sim.state.flashed.length, 0);
  const r = await B.reinstallFerrite(w, { ffw: args.ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: null, override: "INSTALAR FERRITE TX", txConfirmation: B.CONFIRM_TX, timing: args.timing });
  assert.equal(r.ferrite.kind, "TX");
});

test("reinstall without a UID never picks a record; the last one is only shown; a TX record or the .fbin manifest is trustworthy", async () => {
  const last = { uid: "RADIO-B", version: "v0.9.10", ffwKind: "tx" };
  let s = fullSetup({ sim: { mode: "boot" } });
  const asked = [];
  const base = { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, timing: s.args.timing };
  await assert.rejects(B.reinstallFerrite(wireFor(s.sim.transport), { ...base, expect: u => { asked.push(u); return last; }, last }), /sin UID.*RADIO-B.*TX.*no se usa automáticamente/);
  assert.equal(s.sim.state.flashed.length, 0);
  // reader answering sys, TX record for that radio: trusted, no extra phrase
  s = fullSetup({ sim: { mode: "reader" } });
  const rec = { version: "v0.9.10", ffwKind: "tx" };
  await B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, timing: s.args.timing, expect: rec });
  // .fbin of that radio records the kind
  const full = fullSetup();
  let fbin = null;
  await B.fullBackupWithReader(wireFor(full.sim.transport), { ...full.args, saveBackup: async f => { fbin = f; return true; } });
  const m = (await B.openFbin(fbin)).manifest;
  assert.deepEqual([m.radio_id, m.ferrite.kind, m.ferrite.version], ["3F2A91C07D44012389ABCDEF", "tx", "v0.9.10"]);
  // an unsigned .fbin never replaces the phrases: it is only quoted
  s = fullSetup({ sim: { mode: "reader" } });
  await assert.rejects(B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, fbin, timing: s.args.timing }), /INSTALAR FERRITE TX.*3F2A91C07D44012389ABCDEF.*TX/);
  await assert.rejects(B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, fbin, override: "INSTALAR FERRITE TX", timing: s.args.timing }), /habilita la transmisión/);
  assert.equal(s.sim.state.flashed.length, 0);
  const r = await B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, fbin, override: "INSTALAR FERRITE TX", txConfirmation: B.CONFIRM_TX, timing: s.args.timing });
  assert.equal(r.ferrite.kind, "TX");
  // a corrupt .fbin falls back to the phrases instead of throwing
  s = fullSetup({ sim: { mode: "reader" } });
  await assert.rejects(B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL, fbin: new Uint8Array(50), timing: s.args.timing }), /INSTALAR FERRITE TX.*no se pudo leer/);
});

test("the recorded kind is what the radio reports; a different .ffw kind is refused; unreported is unknown", async () => {
  let s = fullSetup({ sim: { build: 0 } }); // radio SOLO-RX, user picked a TX .ffw
  await assert.rejects(B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, saveBackup: async () => true }), e => e.code === "kind_mismatch");
  assert.equal(s.sim.state.log.length, 0);
  s = fullSetup({ sim: { build: 0 }, ffw: { kind: "rx" } });
  let fbin = null;
  await B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, saveBackup: async f => { fbin = f; return true; } });
  assert.equal((await B.openFbin(fbin)).manifest.ferrite.kind, "rx");
  assert.equal(B.reportedKind({ kind: "?" }), "unknown");
  assert.equal(B.reportedKind({ kind: "TX-dry" }), "unknown");
  // a record of unknown kind is not a TX record: the phrases are still required
  const t = fullSetup({ sim: { mode: "reader" } });
  await assert.rejects(B.reinstallFerrite(wireFor(t.sim.transport), { ffw: t.args.ffw, pubkey: t.args.pubkey, confirmation: B.CONFIRM_REINSTALL, expect: { version: "v0.9.10", ffwKind: "unknown" }, timing: t.args.timing }), /INSTALAR FERRITE TX/);
  assert.equal(t.sim.state.flashed.length, 0);
});

test("zip entries over 16 MiB are refused, declared or inflated; entry-count and total caps", async () => {
  const zlib = require("node:zlib");
  await assert.rejects(B.readZip(B.createZip([{ name: "big", data: new Uint8Array(B.MAX_ENTRY + 1) }])), /16 MiB/);
  if (B.browserInflate) await assert.rejects(B.browserInflate(zlib.deflateRawSync(Buffer.alloc(B.MAX_ENTRY + 1))), /16 MiB/);
  assert.equal((await B.readZip(B.createZip([{ name: "ok", data: new Uint8Array(1000) }]))).get("ok").length, 1000);
  const many = Array.from({ length: B.MAX_ENTRIES + 1 }, (_, i) => ({ name: "f" + i, data: new Uint8Array(1) }));
  await assert.rejects(B.readZip(B.createZip(many)), /entradas/);
  const big = Array.from({ length: 3 }, (_, i) => ({ name: "b" + i, data: new Uint8Array(15 * 1024 * 1024) }));
  await assert.rejects(B.readZip(B.createZip(big)), /40 MiB/);
  const cli = require("../tools/ferrite-data-backup/cli.cjs");
  assert.throws(() => cli.nodeInflate(zlib.deflateRawSync(Buffer.alloc(B.MAX_ENTRY + 1))));
});

test("openSerial: CH340 only by default, any adapter only when asked; missing or failing setSignals closes the port and aborts", async () => {
  const { openSerial } = require("../ferrite-backup-ui.js");
  const mk = extra => {
    const calls = [];
    const port = { open: async () => { calls.push("open"); }, close: async () => { calls.push("close"); }, ...extra(calls),
      readable: { getReader: () => ({ read: () => new Promise(() => {}) }) }, writable: { getWriter: () => ({}) } };
    let opts = null;
    return { calls, nav: { serial: { requestPort: async o => { opts = o; return port; } } }, opts: () => opts };
  };
  let m = mk(calls => ({ setSignals: async s => { calls.push(["signals", s]); } }));
  await openSerial(m.nav);
  assert.deepEqual(m.opts().filters.map(f => f.usbVendorId), [0x1a86]);
  assert.deepEqual(m.calls, ["open", ["signals", { dataTerminalReady: false, requestToSend: false }]]);
  m = mk(() => ({ setSignals: async () => {} }));
  await openSerial(m.nav, { otherAdapter: true });
  assert.equal(m.opts().filters, undefined);
  m = mk(() => ({}));
  await assert.rejects(openSerial(m.nav), /DTR\/RTS/);
  assert.deepEqual(m.calls, ["open", "close"]);
  m = mk(() => ({ setSignals: async () => { throw new Error("boom"); } }));
  await assert.rejects(openSerial(m.nav), /boom/);
  assert.deepEqual(m.calls, ["open", "close"]);
});

test("CLI refuses to overwrite an existing backup unless --force, before touching the radio", async () => {
  const os = require("os"), fs = require("fs"), path = require("path");
  const cli = require("../tools/ferrite-data-backup/cli.cjs");
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fx-")), "datos.zip");
  fs.writeFileSync(out, "previous");
  const sim = () => createRadioSim({ spi: makeSpi(4 << 20), mode: "ferrite" });
  let wrote = 0;
  const probe = sim().transport;
  await assert.rejects(cli.run({ onData: probe.onData, write: b => { wrote++; return probe.write(b); } }, { out, end: 0x30000 }), /ya existe/);
  assert.equal(wrote, 0);
  assert.equal(fs.readFileSync(out, "utf8"), "previous");
  await cli.run(sim().transport, { out, end: 0x30000, force: true });
  assert.ok(fs.statSync(out).size > 1000);
  assert.equal(cli.args(["--port", "COM1", "--out", "x", "--force"]).force, true);
});

test("B2: records are per radio: the full backup reports the reader's UID and reinstall asks for that radio's record", async () => {
  let s = fullSetup();
  const ids = [];
  await B.fullBackupWithReader(wireFor(s.sim.transport), { ...s.args, onIdentity: id => ids.push(id), saveBackup: async () => true });
  assert.equal(ids[0].uid, undefined);
  assert.equal(ids[1].uid, "3F2A91C07D44012389ABCDEF");
  s = fullSetup({ sim: { mode: "reader" } });
  const asked = [];
  await assert.rejects(B.reinstallFerrite(wireFor(s.sim.transport), { ffw: s.args.ffw, pubkey: s.args.pubkey, confirmation: B.CONFIRM_REINSTALL,
    expect: uid => { asked.push(uid); return uid === "OTRA" ? ids[1] : null; }, timing: s.args.timing }), /3F2A91C07D44012389ABCDEF/);
  assert.deepEqual(asked, ["3F2A91C07D44012389ABCDEF"]);
});

test("B3: after reinstalling, the kind that answers HELLO is checked too", async () => {
  const k = minisignKey();
  const sim = createRadioSim({ spi: makeSpi(), mode: "reader", version: "v0.9.10", build: 1 }); // the simulated image answers TX
  const ffw = makeFfw(k, { kind: "rx" });
  await assert.rejects(B.reinstallFerrite(wireFor(sim.transport), { ffw, pubkey: k.pub, confirmation: B.CONFIRM_REINSTALL, expect: { version: "v0.9.10", ffwKind: "rx" },
    timing: { boot: { waitMs: 3000 }, ferriteWaitMs: 5000, retryMs: 100 } }), /TX, se esperaba v0.9.10 RX|TX.*RX/);
});

test("A4 and A5: other Link protocol refused; .btf needs the power-on tag and the zero key", () => {
  assert.throws(() => B.parseHello(Uint8Array.from([3, 240, 1, 2, 0x76, 0x31])), /protocolo Link 3/);
  const img = makeBtf("Ferrite terminal");
  const noBootTag = img.slice(); noBootTag[0xBE0] = 0x58;
  assert.match(B.classifyBtf(noBootTag).reason, /arranque/);
  const keyed = img.slice(); keyed[0x400] = 1;
  assert.match(B.classifyBtf(keyed).reason, /clave cero/);
});

test("bootloader frames as flash.py builds them", () => {
  // flash.py frame(0x42): AA 42 0000 0000 crc16-xmodem(42 00 00 00 00) 55
  const f = B.bootFrame(0x42);
  assert.deepEqual([...f.subarray(0, 6)], [0xAA, 0x42, 0, 0, 0, 0]);
  const c = B.crc16x(Uint8Array.of(0x42, 0, 0, 0, 0));
  assert.deepEqual([...f.subarray(6)], [c >> 8, c & 255, 0x55]);
});

test("ferrite.html wires the backup panel: every element the UI script uses exists, script order, no inline script", () => {
  const fs = require("node:fs"), path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "..", "ferrite.html"), "utf8");
  const ui = fs.readFileSync(path.join(__dirname, "..", "ferrite-backup-ui.js"), "utf8");
  const ids = new Set([...html.matchAll(/id="(fx-[a-z-]+)"/g)].map(m => m[1]));
  for (const m of ui.matchAll(/\$\("(fx-[a-z-]+)"\)/g)) assert.ok(ids.has(m[1]), "missing element " + m[1]);
  assert.ok(html.indexOf("ferrite-backup.js") < html.indexOf("ferrite-backup-ui.js"));
  assert.ok(html.indexOf("ferrite-backup-ui.js") < html.indexOf("ferrite-ui.js"));
  assert.match(html, new RegExp(B.CONFIRM_READER));
  assert.match(html, new RegExp(B.CONFIRM_REINSTALL));
});

test("CLI data copy (tools/ferrite-data-backup): read-only, saved and read back", async () => {
  const os = require("os"), fs = require("fs"), path = require("path");
  const cli = require("../tools/ferrite-data-backup/cli.cjs");
  const spi = makeSpi(4 << 20);
  const sim = createRadioSim({ spi, mode: "ferrite" });
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fx-")), "datos.zip");
  const rep = await cli.run(sim.transport, { out, end: 0x30000 });
  assert.equal(rep.manifest.complete, false);
  assert.equal(rep.hello.kind, "TX");
  assert.ok(fs.statSync(out).size > 0x30000 / 4);
  assert.equal(sim.state.mode, "ferrite");
  assert.equal(sim.state.flashed.length, 0);
  assert.throws(() => cli.args(["--out", "x"]), /--port/);
});
