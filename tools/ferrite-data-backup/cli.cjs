#!/usr/bin/env node
"use strict";
/**
 * Copia de datos de una RT-950 Pro con Ferrite por cable, desde la línea de órdenes. SOLO LECTURA.
 * Envía únicamente HELLO y DATA_READ (leer y CRC-32). Nunca REBOOT, bootloader ni escritura.
 * No incluye la calibración: Ferrite en marcha no la entrega (ver docs/ferrite/RESPALDO-COMPLETO.md).
 * Con --out no se sobrescribe un archivo existente (usa --force). DTR/RTS se bajan justo tras abrir (serialport no los fija al abrir).
 *
 *   npm install --no-save serialport
 *   node tools/ferrite-data-backup/cli.cjs --port COM9 --out copia-datos.zip [--end 0x300000] [--hello-only] [--force]
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const B = require("../../ferrite-backup.js");

function args(argv) {
  const o = { port: null, out: null, end: B.DATA_END, helloOnly: false, force: false, baud: 115200 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--port") o.port = argv[++i];
    else if (a === "--out") o.out = argv[++i];
    else if (a === "--end") o.end = Number(argv[++i]);
    else if (a === "--hello-only") o.helloOnly = true;
    else if (a === "--force") o.force = true;
    else throw new Error(`Opción desconocida: ${a}`);
  }
  if (!o.port) throw new Error("Falta --port (por ejemplo COM9).");
  if (!o.helloOnly && !o.out) throw new Error("Falta --out.");
  if (!(o.end > B.CAL.end && o.end <= B.DATA_END)) throw new Error("--end fuera de rango.");
  return o;
}

/** Raw-DEFLATE inflater for readZip, bounded so a hostile zip cannot exhaust memory. */
function nodeInflate(data) {
  return require("zlib").inflateRawSync(data, { maxOutputLength: B.MAX_ENTRY });
}

/** Ejecuta la copia sobre un transporte {onData, write}. Devuelve el informe; escribe el .zip si hay ruta. */
async function run(transport, { out = null, end = B.DATA_END, helloOnly = false, force = false, log = () => {} } = {}) {
  if (out && !force && fs.existsSync(out)) throw new Error(`${out} ya existe: no se sobrescribe (usa --force o elige otro nombre).`);
  const s = new B.LinkSession(new B.Wire(transport));
  await s.claim();
  const hello = await s.hello();
  log(`HELLO: Ferrite ${hello.version} ${hello.kind}${hello.bench ? " banco" : ""}${hello.unofficial ? " no oficial" : ""}, protocolo ${hello.protocol}, layout ${JSON.stringify(hello.layout)}`);
  if (helloOnly) return { hello };
  let last = -1;
  const t0 = Date.now();
  const r = await B.linkDataBackup(s, { end, onProgress: (d, t) => { const p = Math.floor((100 * d) / t); if (p !== last && p % 5 === 0) { last = p; log(`  ${p}% (${d}/${t})`); } } });
  if (out) {
    fs.writeFileSync(out, r.zip, { flag: force ? "w" : "wx" }); // never overwrite a previous backup unless --force
    const back = fs.readFileSync(out);
    const shaFile = crypto.createHash("sha256").update(back).digest("hex");
    const shaMem = crypto.createHash("sha256").update(Buffer.from(r.zip)).digest("hex");
    if (shaFile !== shaMem) throw new Error("El archivo guardado no coincide al releerlo.");
    const reopened = (await B.readZip(back, nodeInflate)).get("data.bin");
    if (B.sha256Hex(reopened) !== r.manifest.data.sha256) throw new Error("data.bin no coincide al reabrir el .zip.");
  }
  return { hello, manifest: r.manifest, seconds: Math.round((Date.now() - t0) / 1000), zipSha256: crypto.createHash("sha256").update(Buffer.from(r.zip)).digest("hex") };
}

async function main() {
  const o = args(process.argv.slice(2));
  const outPath = o.out ? path.resolve(o.out) : null;
  if (outPath && !o.force && fs.existsSync(outPath)) throw new Error(`${o.out} ya existe: no se sobrescribe (usa --force o elige otro nombre).`);
  let SerialPort;
  try { ({ SerialPort } = require("serialport")); } catch { throw new Error("Falta el paquete serialport: npm install --no-save serialport"); }
  const port = new SerialPort({ path: o.port, baudRate: o.baud, autoOpen: false, rtscts: false, hupcl: false });
  await new Promise((ok, ko) => port.open(e => (e ? ko(e) : ok())));
  // serialport has no DTR/RTS open option: the OS may assert them for an instant before this call lowers them. If it fails, abort.
  const setErr = await new Promise(ok => port.set({ dtr: false, rts: false }, e => ok(e || null)));
  if (setErr) { await new Promise(ok => port.close(() => ok())); throw new Error(`No se pudieron bajar DTR/RTS (${setErr.message || setErr}): puerto cerrado y operacion cancelada.`); }
  let cb = () => {};
  port.on("data", d => cb(d));
  const transport = { onData(f) { cb = f; }, write: b => new Promise((ok, ko) => port.write(Buffer.from(b), e => (e ? ko(e) : port.drain(ok)))) };
  try {
    const rep = await run(transport, { out: outPath, end: o.end, helloOnly: o.helloOnly, force: o.force, log: m => console.log(m) });
    if (rep.manifest) {
      console.log(`Copia de datos guardada y releída: ${o.out}`);
      console.log(`  data.bin ${rep.manifest.data.bytes} bytes, sha256 ${rep.manifest.data.sha256}, crc32 ${rep.manifest.data.crc32}`);
      console.log(`  ${rep.manifest.regions.length} regiones comprobadas con el CRC-32 de la radio; ${rep.seconds} s; zip sha256 ${rep.zipSha256}`);
      console.log("  SIN calibración (0xF000-0xFFFF) ni área de actualización: no sirve para restaurar la calibración.");
    }
  } finally { await new Promise(ok => port.close(() => ok())); }
}

module.exports = { run, args, nodeInflate };
if (require.main === module) main().catch(e => { console.error("ERROR: " + (e && e.message ? e.message : e)); process.exit(1); });
