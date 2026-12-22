"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const B = require("../ferrite-backup.js");
const F = require("../rt950-firmware-id.js");
const { createRadioSim, makeSpi } = require("./fixtures/ferrite-radio-sim.cjs");

function wireFor(transport) {
  let t = 0;
  return new B.Wire(transport, { now: () => t, sleep: ms => { t += Math.max(1, ms); return new Promise(r => setImmediate(r)); } });
}
const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0));

// A radio on stock firmware: CPS handshake only (PROGRAMBT9000U -> 06, F -> 16 B, M -> 12 B model, E ends); ignores the rest.
function cpsSim({ model = "RT-950      ", doubleAck = false } = {}) {
  let cb = () => {}, text = "", inSession = false;
  const st = { written: [], ended: false, writes: 0 };
  const emit = b => setImmediate(() => cb(Uint8Array.from(b)));
  return { st, transport: { onData(f) { cb = f; }, write(bytes) {
    st.written.push(Buffer.from(bytes).toString("latin1"));
    for (const c of bytes) {
      const ch = String.fromCharCode(c);
      if (inSession) {
        if (ch === "F") emit(Array.from({ length: 16 }, (_, i) => i));
        else if (ch === "M") emit(latin1(model));
        else if (ch === "E") { st.ended = true; inSession = false; }
        else if (ch === "W" || ch === "X") st.writes++;
        continue;
      }
      text = (text + ch).slice(-14);
      if (text === "PROGRAMBT9000U") { inSession = true; emit(doubleAck ? [6, 6] : [6]); }
    }
  } } };
}
// PocketFox's line console: answers `info` with its fw line and OK; anything else ERR.
function pocketFoxSim(version = "0.4.2") {
  let cb = () => {}, line = "";
  const emit = s => setImmediate(() => cb(latin1(s)));
  return { transport: { onData(f) { cb = f; }, write(bytes) {
    for (const c of bytes) {
      if (c === 13 || c === 10) { const l = line.trim(); line = ""; if (!l) continue;
        emit(l === "info" ? `fw PocketFox-RT950Pro ${version}\r\nutc 00:00:00 unset\r\nOK\r\n` : "ERR unknown command (help)\r\n"); }
      else if (c >= 32 && c < 127) line += String.fromCharCode(c);
    }
  } } };
}
const silent = () => ({ transport: { onData() {}, write() {} } });

test("parseFerriteHello: standard, XL flavour, unofficial and bench bits", () => {
  const v = latin1("v0.9.16");
  const base = [1, 240, 1, v.length, ...v, 1, 2, 3, 3, 1, 2, 3, 4];
  const std = F.parseFerriteHello(base);
  assert.deepEqual([std.version, std.kind, std.official, std.flavour, std.modelId], ["v0.9.16", "TX", true, "", 1]);
  const xl = F.parseFerriteHello([...base, 1, 2, ...latin1("xl")]);
  assert.equal(xl.flavour, "xl");
  const rx = [1, 240, 1, v.length, ...v, 0x40, 0, 3, 3, 1, 2, 3, 4];
  assert.deepEqual([F.parseFerriteHello(rx).kind, F.parseFerriteHello(rx).official], ["RX", false]);
  assert.equal(F.parseFerriteHello([1, 240, 1, v.length, ...v, 0x81]).bench, true);
  assert.equal(F.parseFerriteHello([1, 240, 1, 3, 0x41, 0x42, 0x43]), null, "not a version");
  assert.equal(F.parseFerriteHello([1, 2]), null);
});

test("Ferrite over the simulated cable: identified, version and kind, operations enabled", async () => {
  const sim = createRadioSim({ spi: makeSpi(), mode: "ferrite", version: "v0.9.16", build: 1 });
  const id = await F.identify(wireFor(sim.transport));
  assert.deepEqual([id.family, id.name, id.version, id.kind, id.confidence], ["ferrite", "Ferrite", "v0.9.16", "TX", "confirmado"]);
  assert.deepEqual(id.tried, ["ferrite"], "stops at the first answer");
  const ops = Object.fromEntries(F.operationsFor(id).map(o => [o.id, o]));
  assert.equal(ops["ferrite-copia-datos"].allowed, true);
  assert.equal(ops["ferrite-copia-completa"].allowed, true);
  assert.equal(ops["cps-escritura"].allowed, false);
  assert.equal(sim.state.writesToSpi, 0);
});

test("Ferrite XL and a newer version than the inventory", async () => {
  const sim = createRadioSim({ spi: makeSpi(), mode: "ferrite", version: "v0.9.17", helloTail: [1, 2, ...latin1("xl")] });
  const id = await F.identify(wireFor(sim.transport));
  assert.equal(id.name, "Ferrite XL");
  assert.deepEqual(id.candidates, ["ferrite-xl"]);
  assert.ok(id.warnings.some(w => /mas nueva/.test(w)));
});

test("unofficial Ferrite build (BricoHams Ferrite): Link allowed, firmware-writing backup blocked", async () => {
  const sim = createRadioSim({ spi: makeSpi(), mode: "ferrite", version: "v0.9.9", build: 0x40 });
  const id = await F.identify(wireFor(sim.transport), { declared: "bricohams-ferrite" });
  assert.equal(id.kind, "RX");
  assert.deepEqual(id.candidates, ["bricohams-ferrite"]);
  const ops = Object.fromEntries(F.operationsFor(id).map(o => [o.id, o]));
  assert.equal(ops["ferrite-copia-datos"].allowed, true);
  assert.equal(ops["ferrite-link"].allowed, true);
  assert.equal(ops["ferrite-copia-completa"].allowed, false);
  assert.match(ops["ferrite-copia-completa"].reason, /oficiales/);
});

test("Ferrite with another Link protocol or another radio model: nothing enabled", () => {
  const id = F.classify({ ferrite: F.parseFerriteHello([3, 240, 1, 6, ...latin1("v1.0.0"), 1, 0, 3, 3, 1, 2, 3, 4]) });
  assert.equal(id.family, "ferrite");
  assert.ok(F.operationsFor(id).every(o => !o.allowed));
  const other = F.classify({ ferrite: { ...F.parseFerriteHello([1, 240, 1, 6, ...latin1("v0.9.1"), 1, 0, 3, 3, 1, 2, 3, 4, 2]) } });
  assert.ok(other.warnings.some(w => /modelo 2/.test(w)));
  assert.ok(F.operationsFor(other).every(o => !o.allowed));
});

test("PocketFox console answers info; CPS never tried", async () => {
  const id = await F.identify(wireFor(pocketFoxSim("0.4.2").transport), { timing: { timeoutMs: 300 } });
  assert.deepEqual([id.family, id.version, id.confidence], ["pocketfox", "0.4.2", "confirmado"]);
  assert.deepEqual(id.tried, ["ferrite", "pocketfox"]);
  const ops = F.operationsFor(id);
  assert.deepEqual(ops.filter(o => o.allowed).map(o => o.id), ["pocketfox-info"]);
});

test("stock CPS answer: ambiguous OEM/Erkanz/Hertzz58; reads only until declared; session closed with E", async () => {
  const sim = cpsSim({ doubleAck: true });
  const id = await F.identify(wireFor(sim.transport), { timing: { timeoutMs: 300 } });
  assert.equal(id.confidence, "ambiguo");
  assert.deepEqual(id.candidates, ["oem", "erkanz", "hertzz58"]);
  assert.equal(sim.st.ended, true);
  assert.equal(sim.st.writes, 0);
  const ops = Object.fromEntries(F.operationsFor(id).map(o => [o.id, o]));
  assert.equal(ops["cps-lectura"].allowed, true);
  assert.match(ops["cps-lectura"].reason, /ambigua/);
  assert.equal(ops["cps-escritura"].allowed, false);

  const decl = F.classify({ cps: F.parseCps(new Uint8Array(16), latin1("RT-950      ")) }, { declared: "oem" });
  assert.equal(decl.confidence, "declarado-compatible");
  assert.equal(F.operationsFor(decl).find(o => o.id === "cps-escritura").allowed, true);
  const hz = F.classify({ cps: F.parseCps(new Uint8Array(16), latin1("RT-950      ")) }, { declared: "hertzz58" });
  assert.ok(F.operationsFor(hz).every(o => !o.allowed), "Hertzz58's memory map is not the OEM's: nothing");
  const nic = F.classify({ cps: F.parseCps(new Uint8Array(16), latin1("RT-950      ")) }, { declared: "nicfw950" });
  assert.equal(nic.confidence, "ambiguo");
  assert.ok(nic.warnings.some(w => /nicfw950/.test(w)));
});

test("another model on CPS, and a silent radio: nothing enabled; a bare declaration enables nothing", async () => {
  const other = await F.identify(wireFor(cpsSim({ model: "RT-880      " }).transport), { timing: { timeoutMs: 300 } });
  assert.equal(other.family, null);
  assert.ok(F.operationsFor(other).every(o => !o.allowed));
  const none = await F.identify(wireFor(silent().transport), { declared: "spark", timing: { timeoutMs: 200 } });
  assert.deepEqual([none.family, none.confidence], ["spark", "declarado"]);
  assert.deepEqual(none.tried, ["ferrite", "pocketfox", "cps"]);
  assert.ok(F.operationsFor(none).every(o => !o.allowed));
});

test("inventory: every family has source, license, detection; features only use known keys and statuses", () => {
  const ids = new Set();
  for (const f of F.FAMILIES) {
    assert.ok(!ids.has(f.id)); ids.add(f.id);
    for (const k of ["name", "version", "license", "source"]) assert.ok(f[k], `${f.id}.${k}`);
    assert.ok(f.detection && f.detection.evidence, f.id);
    for (const [k, v] of Object.entries(f.features)) {
      assert.ok(F.FEATURES.includes(k), `${f.id}: ${k}`);
      assert.ok(Object.values(F.STATUS).includes(v));
    }
  }
  for (const op of F.OPERATIONS) for (const fam of op.families) assert.ok(ids.has(fam), op.id);
});

test("docs list every family of the inventory", () => {
  const doc = fs.readFileSync(path.join(__dirname, "..", "docs", "rt950-pro", "FIRMWARES-ALTERNATIVOS.md"), "utf8");
  for (const f of F.FAMILIES) assert.ok(doc.includes(f.name), f.name);
  for (const op of F.OPERATIONS) assert.ok(doc.includes(op.id), op.id);
});
