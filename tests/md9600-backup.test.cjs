const test = require("node:test");
const assert = require("node:assert/strict");
const { R, FakeMd9600, fakeSmall, SMALL, quick, smallOptions } = require("./md9600-fake-radio.cjs");

const B = () => R.MD9600Backup;
const ALLOWED = [/^C[057]$/, /^R(1|5|9|10)$/];

function tally(device) {
  const counts = {};
  for (const request of device.requests) {
    const key = request[0] === 0x43 ? `C${request[1]}` : `R${request[1]}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}
function assertReadOnly(device, result) {
  for (const request of device.requests) {
    const key = request[0] === 0x43 ? `C${request[1]}` : request[0] === 0x52 ? `R${request[1]}` : `OP${request[0]}`;
    assert(ALLOWED.some(pattern => pattern.test(key)), `peticion fuera de la lista permitida: ${key}`);
    assert.notEqual(request[1], 6 * (request[0] === 0x43), "nunca C 6 (guardar/reiniciar)");
  }
  if (result) assert.deepEqual(result.requestCounts, tally(device), "el contador interno coincide con lo que vio la radio");
}
const rangeOf = (result, name) => result.manifest.ranges.find(item => item.name === name);

test("copia completa a tamano real: 16 MiB SPI + 1 MiB MCU + calibracion, verificada y re-leida", { timeout: 300000 }, async () => {
  const device = new FakeMd9600();
  const result = await B().runBackup(device, quick({ timeoutMs: 2000 }));
  assert.equal(result.status, "COPIA COMPLETA", result.reasons.join(" | "));
  assert.equal(rangeOf(result, "spi-nor").size, 0x1000000);
  assert.equal(rangeOf(result, "mcu-flash").size, 0x100000);
  assert.equal(rangeOf(result, "calibration-factory").size, 512);
  assert.equal(result.manifest.identity.flashChipBytes, 0x1000000);
  assert.equal(result.manifest.identity.model, "MD-9600");
  assert(result.receipt && B().isIssuedReceipt(result.receipt));
  assert(Object.isFrozen(result.receipt));
  assert.equal(result.calibrationFile.bytes.length, 512);
  assert.equal(result.calibrationFile.sha256, rangeOf(result, "calibration-factory").sha256);
  assert(result.manifest.notIncluded.length >= 4, "lista explicita de lo no incluido");
  assert(result.manifest.testBuild.includes("not validated on hardware"));
  // spi-nor is read twice, calibration twice, ROM twice
  assert.equal(device.requests.filter(request => request[0] === 0x52 && request[1] === 5).length, 2 * 0x100000 / 512);
  assertReadOnly(device, result);
  // The saved file is re-read from its bytes.
  const again = await B().verifyBackupZip(result.zip);
  assert.equal(again.ok, true, again.problems.join("|"));
  assert.equal(again.status, "COPIA COMPLETA");
});

test("copia completa a tamano reducido: ZIP con manifiesto, hashes y archivos", async () => {
  const device = fakeSmall();
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "COPIA COMPLETA", result.reasons.join(" | "));
  const check = await B().verifyBackupZip(result.zip);
  assert.equal(check.ok, true);
  for (const item of result.manifest.ranges.filter(entry => entry.status === "verified")) {
    const file = { "radio-info": "radio-info.bin", "spi-nor": "spi-nor.bin", "calibration-factory": "calibration-factory.bin", "mcu-flash": "mcu-flash.bin" }[item.name];
    assert.equal(await R.sha256(check.files.get(file)), item.sha256, item.name);
  }
  assert(check.files.has("calibration-working.bin"));
  assert.equal(check.manifest.appVersion, "test");
  assert.equal(check.manifest.identity.firmware, "OpenGD77 test");
  assertReadOnly(device, result);
});

test("modelo equivocado: FALLIDA y no se lee nada mas", async () => {
  const device = fakeSmall({ radioType: 6 });
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "FALLIDA");
  assert.equal(result.zip, null);
  assert.match(result.reasons.join(" "), /no MD-9600/);
  const counts = tally(device);
  assert.equal(counts.R1, undefined);
  assert.equal(counts.R5, undefined);
  assert.equal(counts.R10, undefined);
  assertReadOnly(device, result);
});

test("chip desconocido o de otro tamano: FALLIDA sin adivinar", async () => {
  const unknown = await B().runBackup(fakeSmall({ flashId: 0xef99 }), smallOptions());
  assert.equal(unknown.status, "FALLIDA");
  assert.match(unknown.reasons.join(" "), /desconocido/);
  const other = await B().runBackup(new FakeMd9600({ flashId: 0x4017, chipBytes: 0x800000 }), quick());
  assert.equal(other.status, "FALLIDA");
  assert.match(other.reasons.join(" "), /8 MiB/);
});

test("lectura corta: SPI no verificado -> COPIA PARCIAL", async () => {
  const device = fakeSmall({ shortReadAt: { area: 1, address: 0x4000 } });
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "COPIA PARCIAL");
  assert.equal(rangeOf(result, "spi-nor").status, "failed");
  assert.equal(rangeOf(result, "spi-nor").code, "SHORT_READ");
  assert.equal(result.receipt, null);
  assertReadOnly(device, result);
});

test("sin respuesta (timeout) en el SPI: COPIA PARCIAL y la conexion sigue usable", async () => {
  const device = fakeSmall({ silentAreaAt: { area: 1, address: 0x8000 } });
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "COPIA PARCIAL");
  assert.equal(rangeOf(result, "spi-nor").code, "TIMEOUT");
  assert.equal(rangeOf(result, "mcu-flash").status, "verified", "tras el fallo se resincroniza y continua");
  assert.equal(result.receipt, null);
});

test("segunda lectura corrupta: se detecta y no es completa", async () => {
  const spi = await B().runBackup(fakeSmall({ corruptSecondRead: { area: 1, address: 0x2000 } }), smallOptions());
  assert.equal(spi.status, "COPIA PARCIAL");
  assert.equal(rangeOf(spi, "spi-nor").code, "MISMATCH");
  const cal = await B().runBackup(fakeSmall({ corruptSecondRead: { area: 10, address: 64 } }), smallOptions());
  assert.equal(rangeOf(cal, "calibration-factory").code, "MISMATCH");
  assert.equal(cal.status, "COPIA PARCIAL");
  assert.equal(cal.calibrationFile, null);
  const rom = await B().runBackup(fakeSmall({ corruptSecondRead: { area: 5, address: 0x1000 } }), smallOptions());
  assert.equal(rangeOf(rom, "mcu-flash").code, "MISMATCH");
  assert.equal(rom.status, "COPIA PARCIAL");
});

test("desconexion a mitad: FALLIDA, sin ZIP ni recibo", async () => {
  const device = fakeSmall({ disconnectAfter: 300 });
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "FALLIDA");
  assert.equal(result.zip, null);
  assert.equal(result.receipt, null);
  assert.equal(result.files.length, 0);
});

test("calibracion en blanco o repetida: COPIA PARCIAL, sin archivo de calibracion", async () => {
  const device = fakeSmall({ blankCalibration: true });
  const result = await B().runBackup(device, smallOptions());
  assert.equal(result.status, "COPIA PARCIAL");
  assert.equal(rangeOf(result, "calibration-factory").code, "BAD_CALIBRATION");
  assert.equal(result.calibrationFile, null);
  assert.equal(result.receipt, null);
  assert.match(B().checkCalibration(new Uint8Array(512).fill(0)), /vacia/);
  const repeated = new Uint8Array(512);
  for (let i = 0; i < 512; i++) repeated[i] = i % 32;
  assert.match(B().checkCalibration(repeated), /repetidos/);
  assert.equal(B().checkCalibration(Uint8Array.from({ length: 512 }, (_, i) => (i * 7 + (i >> 5)) & 255)), "");
});

test("calibracion no soportada (area 10 rechazada o muda): COPIA PARCIAL con motivo", async () => {
  const refused = await B().runBackup(fakeSmall({ refuseArea: 10 }), smallOptions());
  assert.equal(refused.status, "COPIA PARCIAL");
  assert.equal(rangeOf(refused, "calibration-factory").status, "refused");
  assert.equal(refused.receipt, null);
  const silent = await B().runBackup(fakeSmall({ silentArea: 10 }), smallOptions());
  assert.equal(silent.status, "COPIA PARCIAL");
  assert.equal(rangeOf(silent, "calibration-factory").code, "TIMEOUT");
  assert.equal(rangeOf(silent, "spi-nor").status, "verified", "el resto se sigue leyendo tras resincronizar");
});

test("SPI en blanco o espejada (direcciones repetidas): no verificada", async () => {
  const mirrored = await B().runBackup(fakeSmall({ mirrorSpi: true }), smallOptions());
  assert.equal(mirrored.status, "COPIA PARCIAL");
  assert.equal(rangeOf(mirrored, "spi-nor").code, "REPEATED");
  const blank = await B().runBackup(fakeSmall({ blankArea: 1 }), smallOptions());
  assert.equal(rangeOf(blank, "spi-nor").code, "BLANK");
  assert.equal(blank.status, "COPIA PARCIAL");
});

test("flash MCU rechazada explicitamente o leida con error: COPIA PARCIAL, sin recibo", async () => {
  const refused = await B().runBackup(fakeSmall({ refuseArea: 5 }), smallOptions());
  assert.equal(refused.status, "COPIA PARCIAL");
  assert.equal(refused.receipt, null);
  assert(refused.manifest.notIncluded.some(item => /Flash MCU/.test(item.what)));
  const blank = await B().runBackup(fakeSmall({ blankArea: 5 }), smallOptions());
  assert.equal(blank.status, "COPIA PARCIAL");
  assert.equal(rangeOf(blank, "mcu-flash").code, "BLANK");
});

test("cancelar a mitad: no es completa", async () => {
  let reads = 0;
  const result = await B().runBackup(fakeSmall(), smallOptions({ isCancelled: () => ++reads > 50 }));
  assert.notEqual(result.status, "COPIA COMPLETA");
  assert.equal(result.receipt, null);
});

test("archivo guardado danado: se detecta (byte cambiado, truncado, estado falsificado, extra)", async () => {
  const result = await B().runBackup(fakeSmall(), smallOptions());
  assert.equal(result.status, "COPIA COMPLETA");
  const flipped = result.zip.slice();
  const where = Buffer.from(flipped).indexOf(Buffer.from("OpenGD77 test"));
  flipped[where] ^= 1;
  assert.equal((await B().verifyBackupZip(flipped)).ok, false);
  const truncated = result.zip.slice(0, result.zip.length - 40);
  const damaged = await B().verifyBackupZip(truncated);
  assert.equal(damaged.ok, false);
  assert.equal(damaged.status, "FALLIDA");
  assert.equal((await B().verifyBackupZip(new Uint8Array(10))).ok, false);
  // Declared status forged: re-pack with a manifest that claims COMPLETA while a range is failed.
  const partial = await B().runBackup(fakeSmall({ blankCalibration: true }), smallOptions());
  const parts = [...(await B().verifyBackupZip(partial.zip)).files.entries()];
  const forged = parts.map(([name, bytes]) => {
    if (name !== "manifest.json") return { name, bytes };
    const manifest = JSON.parse(new TextDecoder().decode(bytes));
    manifest.status = "COPIA COMPLETA";
    return { name, bytes: new TextEncoder().encode(JSON.stringify(manifest)) };
  });
  const verdict = await B().verifyBackupZip(R.gd77StoreZip(forged, new Date()));
  assert.equal(verdict.ok, false);
  assert.match(verdict.problems.join(" "), /distinto del recalculado/);
  // A file that the manifest does not declare is rejected.
  const extra = R.gd77StoreZip([...[...(await B().verifyBackupZip(result.zip)).files.entries()].map(([name, bytes]) => ({ name, bytes })), { name: "intruso.bin", bytes: Uint8Array.of(1, 2, 3) }], new Date());
  assert.equal((await B().verifyBackupZip(extra)).ok, false);
});

test("lista de permitidos: escritura, borrado, reinicio, PTT y otras areas se bloquean", () => {
  const { assertAllowed } = B();
  const read = (area, address, length) => {
    const out = new Uint8Array(8);
    out[0] = 0x52; out[1] = area;
    new DataView(out.buffer).setUint32(2, address, false);
    new DataView(out.buffer).setUint16(6, length, false);
    return out;
  };
  assert.equal(assertAllowed(read(1, 0, 512)), "R1");
  assert.equal(assertAllowed(read(10, 0, 32)), "R10");
  assert.equal(assertAllowed(Uint8Array.of(0x43, 0)), "C0");
  const blocked = [
    Uint8Array.of(0x57, 1, 0, 0, 0, 0, 0, 4, 1, 2, 3, 4), // W write
    Uint8Array.of(0x58, 1, 0), // X write
    Uint8Array.of(0x44, 1), // D
    Uint8Array.of(0xe0, 1), // PTT-like
    Uint8Array.of(0x43, 6), Uint8Array.of(0x43, 2), Uint8Array.of(0x43, 6, 1), Uint8Array.of(0x43),
    read(2, 0x10000, 512), read(6, 0, 16), read(9, 4, 46), read(10, 0, 1024), read(1, 0, 2000), read(1, 0x3000000, 16),
    new Uint8Array(0), Uint8Array.of(0x52, 1, 0)
  ];
  for (const request of blocked) assert.throws(() => assertAllowed(request), error => error.code === "OPCODE_BLOCKED", Buffer.from(request).toString("hex"));
  assert.throws(() => assertAllowed(read(5, 0xffff0, 512), { romBytes: 0x100000 }), error => error.code === "OPCODE_BLOCKED");
});

test("el enlace de solo lectura rechaza una orden de escritura aunque la pida el codigo", async () => {
  const device = fakeSmall();
  const link = new (B().ReadOnlyLink)(device, { timeoutMs: 20, settleMs: 1 });
  await assert.rejects(link.send(Uint8Array.of(0x57, 1, 0, 0, 0, 0, 0, 1, 9)), error => error.code === "OPCODE_BLOCKED");
  await assert.rejects(link.send(Uint8Array.of(0x43, 6)), error => error.code === "OPCODE_BLOCKED");
  assert.equal(device.requests.length, 0, "nada llego a la radio");
});

test("identify() devuelve la huella de calibracion en vivo y solo usa lecturas", async () => {
  const device = fakeSmall();
  const id = await B().identify(device, smallOptions());
  assert.equal(id.model, "MD-9600");
  assert.equal(id.calibrationSha256, await R.sha256(device.calibration()));
  assertReadOnly(device);
});

test("el flujo generico de MD-9600 ya no lee la ROM con direccion absoluta ni se declara completo", async () => {
  class Legacy extends R.BufferedTransport {
    constructor() { super(); this.opened = true; this.requests = []; }
    async open() { this.opened = true; }
    async close() { this.opened = false; }
    async write(data) {
      this.requests.push(data.slice());
      if (data[0] === 0x43) { this.push(Uint8Array.of(0x2d)); return; }
      const length = new DataView(data.buffer, data.byteOffset).getUint16(6, false);
      const reply = new Uint8Array(3 + length);
      reply[0] = 0x52;
      new DataView(reply.buffer).setUint16(1, length, false);
      if (data[1] === 9) { new DataView(reply.buffer).setUint32(3, 3, true); new DataView(reply.buffer).setUint32(7, 5, true); }
      this.push(reply);
    }
  }
  const device = new Legacy();
  const connector = new R.GD77Connector("STM32", device);
  await connector.connect();
  const saved = [];
  const outcome = await connector.backup(async (name) => { saved.push(name); });
  assert.equal(outcome.complete, false);
  assert.match(outcome.scope, /MD-9600/);
  assert(!device.requests.some(request => request[0] === 0x52 && request[1] === 5), "sin lectura de ROM en el flujo generico");
  assert(!saved.includes("mcu-rom"));
});
