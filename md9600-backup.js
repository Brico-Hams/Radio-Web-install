(function (root) {
  "use strict";
  // Read-only backup engine for a TYT MD-9600 / Retevis RT90 running OpenGD77.
  // Pure protocol logic over a transport ({ write, readExact, clear, error }); no DOM, so Android can port it
  // one-to-one. The wire facts (request layout, areas, radio-info structure) follow the open-firmware CPS
  // interoperability notes in RadioFoundry docs/spec/open-firmware-cps.md (MIT, (c) The RadioFoundry Authors);
  // nothing is copied from that source tree. NOT VALIDATED ON HARDWARE.
  const R = root.RadioWorkspace;
  const STATUS = Object.freeze({ complete: "COPIA COMPLETA", partial: "COPIA PARCIAL", failed: "FALLIDA" });
  const SPEC = Object.freeze({
    model: "MD-9600",
    radioType: 5,
    infoLength: 46,
    infoFlashIdOffset: 40,
    // W25Q128-class part, JEDEC memory type/capacity 0x4018 (hardware-md9600.md 12.1).
    expectedFlashId: 0x4018,
    // STM32F405VG internal flash; area 5 takes an offset from 0x08000000 and has no bounds check, so read exactly this.
    mcuRomBytes: 0x100000,
    mcuRomBase: 0x08000000,
    calibration: Object.freeze({ area: 10, address: 0, length: 512, block: 32, workingAddress: 0x10000 }),
    spiBlock: 512,
    romBlock: 512,
    // Flash reads that start at or before 0x7590 and run past 0x75FF are overlaid with live VFO data; 32-byte blocks avoid it.
    safeWindow: Object.freeze([0x7000, 0x8000]),
    safeBlock: 32,
    // Least privilege: only reads of these areas and these CPS control commands may ever reach the radio.
    areas: Object.freeze({ 1: "spi-flash", 5: "mcu-rom", 9: "radio-info", 10: "security-registers" }),
    control: Object.freeze({ 0: "enter-cps", 5: "close-cps", 7: "restore-gps" }),
    maxReadLength: 1024
  });
  const CHIP_CODES = Object.freeze({ 0x14: 1, 0x15: 2, 0x16: 4, 0x17: 8, 0x18: 16, 0x19: 32 });
  const RANGE_NAMES = Object.freeze(["spi-nor", "calibration-factory", "mcu-flash"]);
  const hex = value => `0x${value.toString(16)}`;
  const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code }, extra);

  // Allowlist guard: every byte string that reaches the transport passes through here first.
  function assertAllowed(bytes, limits = {}) {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) throw fail("OPCODE_BLOCKED", "Peticion vacia o invalida: bloqueada.");
    if (bytes[0] === 0x43) {
      if (bytes.length !== 2 || !Object.hasOwn(SPEC.control, bytes[1])) {
        throw fail("OPCODE_BLOCKED", `Orden CPS 0x43 0x${bytes[1]?.toString(16)} no permitida en una copia de solo lectura.`);
      }
      return `C${bytes[1]}`;
    }
    if (bytes[0] === 0x52) {
      if (bytes.length !== 8) throw fail("OPCODE_BLOCKED", "Lectura mal formada: bloqueada.");
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const area = bytes[1];
      const address = view.getUint32(2, false);
      const length = view.getUint16(6, false);
      if (!Object.hasOwn(SPEC.areas, area)) throw fail("OPCODE_BLOCKED", `Area ${area} no permitida.`);
      if (length < 1 || length > SPEC.maxReadLength) throw fail("OPCODE_BLOCKED", "Longitud de lectura fuera de limites.");
      if (area === 9 && (address !== 0 || length !== SPEC.infoLength)) throw fail("OPCODE_BLOCKED", "RadioInfo: solo 46 bytes en la direccion 0.");
      if (area === 10 && address + length > SPEC.calibration.length) throw fail("OPCODE_BLOCKED", "Registros de seguridad: solo los primeros 512 bytes.");
      if (area === 5 && address + length > (limits.romBytes ?? SPEC.mcuRomBytes)) throw fail("OPCODE_BLOCKED", "ROM MCU: lectura fuera del tamano de la flash.");
      if (area === 1 && address + length > 0x2000000) throw fail("OPCODE_BLOCKED", "Flash SPI: direccion fuera de rango.");
      return `R${area}`;
    }
    throw fail("OPCODE_BLOCKED", `Opcode 0x${bytes[0].toString(16)} bloqueado: esta copia nunca escribe, borra, reinicia ni emite.`);
  }

  class ReadOnlyLink {
    constructor(transport, options = {}) {
      this.transport = transport;
      this.timeoutMs = options.timeoutMs ?? 4000;
      this.settleMs = options.settleMs ?? 150;
      this.limits = { romBytes: options.romBytes };
      this.counts = {};
    }
    async send(bytes) {
      const key = assertAllowed(bytes, this.limits);
      if (this.transport.error) throw fail("DISCONNECTED", `Conexion perdida: ${this.transport.error.message}`);
      this.counts[key] = (this.counts[key] || 0) + 1;
      await this.transport.write(bytes);
    }
    async resync() {
      if (this.transport.error) return;
      await new Promise(resolve => setTimeout(resolve, this.settleMs));
      try { this.transport.clear(); } catch { /* a pending read cannot be cleared; the next request reports it */ }
    }
    async control(sub) {
      await this.send(Uint8Array.of(0x43, sub));
      const answer = await this.take(1, "TIMEOUT");
      if (answer[0] !== 0x2d) throw fail("PROTOCOL", `Respuesta inesperada a la orden CPS ${sub}.`);
    }
    async take(length, code) {
      try {
        return await this.transport.readExact(length, this.timeoutMs, false);
      } catch (error) {
        if (this.transport.error) throw fail("DISCONNECTED", `Conexion perdida: ${this.transport.error.message}`, { cause: error });
        if (error.code === "READ_TIMEOUT") throw fail(code, error.message, { cause: error });
        throw error;
      }
    }
    async read(area, address, length) {
      const request = new Uint8Array(8);
      request[0] = 0x52;
      request[1] = area;
      const view = new DataView(request.buffer);
      view.setUint32(2, address, false);
      view.setUint16(6, length, false);
      try {
        await this.send(request);
        const first = await this.take(1, "TIMEOUT");
        if (first[0] === 0x2d) throw fail("REFUSED", `La radio rechazo la lectura del area ${area} en ${hex(address)}.`);
        if (first[0] !== 0x52) throw fail("PROTOCOL", `Cabecera de lectura incorrecta (0x${first[0].toString(16)}) en ${hex(address)}.`);
        const size = await this.take(2, "TIMEOUT");
        const reported = size[0] << 8 | size[1];
        if (reported !== length) throw fail("SHORT_READ", `Lectura corta en ${hex(address)}: la radio devolvio ${reported} de ${length} bytes.`);
        return await this.take(length, "SHORT_READ");
      } catch (error) {
        if (error.code !== "OPCODE_BLOCKED" && error.code !== "DISCONNECTED") await this.resync();
        throw error;
      }
    }
  }

  function parseRadioInfo(raw) {
    R.bytes(raw, SPEC.infoLength);
    const view = R.view(raw);
    const structVersion = view.getUint32(0, true);
    if (!(structVersion >= 1 && structVersion <= 4)) throw fail("BAD_INFO", `Estructura de identificacion desconocida (version ${structVersion}).`);
    const radioType = view.getUint32(4, true);
    const flashId = view.getUint32(SPEC.infoFlashIdOffset, true);
    return {
      structVersion, radioType, radioTypeName: R.gd77Models?.[radioType] || "desconocido",
      firmware: R.text(raw.subarray(8, 24)), build: R.text(raw.subarray(24, 40)),
      flashId, flashIdHex: hex(flashId), features: view.getUint16(44, true)
    };
  }
  // The chip size comes from the radio's own JEDEC capacity code; an unknown code is never guessed.
  function chipBytesFromId(flashId) {
    if ((flashId & 0xff00) !== 0x4000) return null;
    const megabytes = CHIP_CODES[flashId & 0xff];
    return megabytes ? megabytes * 0x100000 : null;
  }
  const isBlank = data => data.every(value => value === 0) || data.every(value => value === 255);
  function allBlocksIdentical(data, size) {
    if (data.length < size * 2) return false;
    const first = data.subarray(0, size);
    for (let offset = size; offset + size <= data.length; offset += size) {
      for (let i = 0; i < size; i++) if (data[offset + i] !== first[i]) return false;
    }
    return true;
  }
  // Address lines ignored by the radio show up as a mirrored image or as very few distinct non-blank sectors.
  function repeatedPattern(data, sector = 4096) {
    for (const divisor of [2, 4]) {
      const half = data.length / divisor;
      if (!Number.isInteger(half) || half < sector) continue;
      const lower = data.subarray(0, half);
      if (isBlank(lower)) continue;
      let differing = 0;
      const sectors = Math.floor(half / sector);
      const tolerated = Math.max(1, sectors >> 6);
      // The working-calibration overlay (0x10000) makes at most a few sectors differ even on a mirrored image.
      for (let s = 0; s < sectors && differing <= tolerated; s++) {
        const base = s * sector;
        for (let i = 0; i < sector; i++) if (data[base + i] !== data[half + base + i]) { differing++; break; }
      }
      if (differing <= tolerated) return `la mitad superior es copia de la inferior (1/${divisor}): direcciones repetidas`;
    }
    const seen = new Set();
    let nonBlank = 0;
    for (let offset = 0; offset + sector <= data.length; offset += sector) {
      const part = data.subarray(offset, offset + sector);
      if (isBlank(part)) continue;
      nonBlank++;
      seen.add(`${R.crc32(part)}:${part[0]}:${part[sector - 1]}:${part[sector >> 1]}`);
    }
    if (nonBlank > 64 && seen.size <= 2) return `${nonBlank} sectores con solo ${seen.size} contenidos distintos: respuesta repetida`;
    return "";
  }
  function checkCalibration(data) {
    if (data.length !== SPEC.calibration.length) return "tamano de calibracion incorrecto";
    if (isBlank(data)) return "calibracion vacia (todo 0xFF o todo 0x00)";
    if (allBlocksIdentical(data, SPEC.calibration.block)) return "calibracion con bloques repetidos: la radio ignora la direccion";
    return "";
  }
  function plan(total, block, area) {
    const out = [];
    const [lo, hi] = SPEC.safeWindow;
    let position = 0;
    while (position < total) {
      let size = Math.min(block, total - position);
      if (area === 1) {
        if (position >= lo && position < hi) size = Math.min(SPEC.safeBlock, hi - position);
        else if (position < lo && position + size > lo) size = lo - position;
      }
      out.push([position, size]);
      position += size;
    }
    return out;
  }

  class Backup {
    constructor(transport, options) {
      R.assert(options && typeof options.sessionId === "string" && options.sessionId, "Falta el identificador de sesion.");
      this.options = options;
      this.link = new ReadOnlyLink(transport, options);
      this.transport = transport;
      this.profile = {
        chipBytes: options.profile?.chipBytes, flashId: options.profile?.flashId ?? SPEC.expectedFlashId,
        romBytes: options.profile?.romBytes ?? SPEC.mcuRomBytes
      };
      this.link.limits.romBytes = this.profile.romBytes;
      this.ranges = [];
      this.warnings = [];
      this.cancelled = false;
    }
    progress(value, message) {
      this.options.onProgress?.({ value: Math.min(1, Math.max(0, value)), message });
    }
    checkCancel() {
      if (this.options.isCancelled?.()) { this.cancelled = true; throw fail("CANCELLED", "Cancelado por el usuario."); }
    }
    async readPass(area, total, block, label, base, weight, descending) {
      const out = new Uint8Array(total);
      const blocks = plan(total, block, area);
      if (descending) blocks.reverse();
      let done = 0;
      for (const [position, size] of blocks) {
        this.checkCancel();
        const data = await this.link.read(area, position, size);
        out.set(data, position);
        done += size;
        if ((done & 0x3fff) < size) this.progress(base + weight * done / total, label);
      }
      return out;
    }
    // Two full passes (the second in descending address order) must be identical: the protocol has no CRC.
    async readVerified(area, total, block, label, base, weight) {
      const first = await this.readPass(area, total, block, `${label} (lectura 1/2)`, base, weight / 2, false);
      const second = await this.readPass(area, total, block, `${label} (lectura 2/2)`, base + weight / 2, weight / 2, true);
      for (let i = 0; i < total; i++) {
        if (first[i] !== second[i]) throw fail("MISMATCH", `Las dos lecturas difieren cerca de ${hex(i)}.`);
      }
      return first;
    }
    record(name, info) {
      this.ranges.push({ name, ...info });
    }
    async identify() {
      const raw = await this.link.read(9, 0, SPEC.infoLength);
      const info = parseRadioInfo(raw);
      if (info.radioType !== SPEC.radioType) {
        throw fail("WRONG_MODEL", `La radio informa tipo ${info.radioType} (${info.radioTypeName}), no MD-9600 (tipo ${SPEC.radioType}). No se lee nada mas.`);
      }
      const chipBytes = chipBytesFromId(info.flashId);
      if (!chipBytes) throw fail("UNKNOWN_CHIP", `Codigo de chip SPI desconocido (${info.flashIdHex}): el tamano no se adivina.`);
      const expected = this.profile.chipBytes ?? chipBytesFromId(this.profile.flashId);
      if (chipBytes !== expected) {
        throw fail("UNEXPECTED_CHIP", `Chip SPI de ${chipBytes / 0x100000} MiB (${info.flashIdHex}); el MD-9600 lleva ${expected / 0x100000} MiB. No se continua.`);
      }
      if (!/^\d{14}$/.test(info.build)) this.warnings.push(`La fecha de compilacion informada no tiene el formato YYYYMMDDhhmmss: "${info.build}".`);
      return { raw, info, chipBytes };
    }
    async readCalibrationOnce() {
      // One read: the RT90 (OpenGD77 e779365) ignores the address in area 10, so smaller blocks all return the first bytes.
      return this.link.read(SPEC.calibration.area, SPEC.calibration.address, SPEC.calibration.length);
    }
    async readCalibration() {
      const first = await this.readCalibrationOnce();
      const problem = checkCalibration(first);
      if (problem) throw fail("BAD_CALIBRATION", `Calibracion de fabrica no valida: ${problem}.`);
      const second = await this.readCalibrationOnce();
      if (!R.equal(first, second)) throw fail("MISMATCH", "Las dos lecturas de la calibracion de fabrica difieren.");
      return first;
    }
  }

  function classify(ranges, identityOk, aborted) {
    const by = name => ranges.find(item => item.name === name);
    const verified = name => by(name)?.status === "verified";
    if (!identityOk || aborted === "disconnected") return STATUS.failed;
    if (!verified("spi-nor") && !verified("calibration-factory")) return STATUS.failed;
    // The MCU flash holds the installed OpenGD77, which the way back needs: a refused read is never a complete copy.
    const complete = verified("spi-nor") && verified("calibration-factory") && verified("mcu-flash") && !aborted;
    return complete ? STATUS.complete : STATUS.partial;
  }

  const NOT_INCLUDED = Object.freeze([
    { what: "Firmware TYT de fabrica (MCU)", reason: "OpenGD77 ya lo sustituyo; solo se puede recuperar del archivo oficial del propietario. Esta copia no lo sustituye." },
    { what: "Registro de seguridad 3 (opciones de hardware, 64 B)", reason: "El direccionamiento del registro 3 por el area 10 de OpenGD77 no esta documentado; se lee con el firmware TYT (bloques 01/03 por DFU) o con el CPS oficial." },
    { what: "UID del chip STM32, area OTP y tabla de regiones SPI", reason: "Solo las expone el firmware original por DFU; OpenGD77 no las ofrece." },
    { what: "Revision de placa (V1-V3 / V4 / V4A-V5)", reason: "Ninguna parte de la radio la informa; la confirma el propietario." },
    { what: "Bits de bloqueo y escritura de los registros de seguridad", reason: "Nunca se leen ni se escriben: la copia es estrictamente de lectura." },
    { what: "Contenido real de 0x10000-0x101FF y de los VFO en vivo dentro de la imagen SPI", reason: "La radio sirve la copia de calibracion de trabajo y los VFO desde RAM, no desde la flash en bruto." }
  ]);

  const BRAND_README = [
    "BricoHams Radio Workspace · RADIOAFICIÓN · HAZLO TÚ MISMO · https://bricohams.org",
    "Autores: Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina.",
    "Copia de solo lectura de una TYT MD-9600 / Retevis RT90 con OpenGD77. TEST BUILD - not validated on hardware.",
    "Compilacion modificada y no oficial; sin afiliacion ni respaldo de OpenGD77, TYT, Retevis ni RadioFoundry.",
    "Guarda este ZIP y calibration-factory.bin por separado. La calibracion de fabrica solo se restaura con el CPS oficial de TYT.",
    ""
  ].join("\n");

  async function describe(name, data, extra) {
    return { name, size: data.length, sha256: await R.sha256(data), ...extra };
  }

  const issued = new WeakSet();
  const isIssuedReceipt = value => issued.has(value);

  async function runBackup(transport, options) {
    R.assert(R.gd77StoreZip, "Falta gd77-connector.js (ZIP).");
    const startedAt = (options.now?.() ?? new Date());
    const backup = new Backup(transport, options);
    const files = [];
    let identity = null;
    let aborted = "";
    let identityOk = false;
    const abortReasons = [];
    try {
      backup.progress(0, "Entrando en modo CPS");
      await backup.link.control(0);
      const { raw, info, chipBytes } = await backup.identify();
      identityOk = true;
      identity = { ...info, model: SPEC.model, chipBytes, sizeSource: "codigo JEDEC informado por la radio" };
      files.push({ name: "radio-info.bin", bytes: raw });
      backup.record("radio-info", { area: 9, address: "0x0", size: raw.length, status: "verified", method: "una lectura (estructura fija de 46 bytes)", sha256: await R.sha256(raw) });
      const weights = { cal: 0.02, spi: 0.88, rom: 0.1 };
      let calibration = null;
      try {
        backup.progress(0.01, "Leyendo calibracion de fabrica");
        calibration = await backup.readCalibration();
        backup.record("calibration-factory", { area: 10, address: "0x0", size: calibration.length, status: "verified", method: "dos lecturas de 512 bytes desde 0, identicas; que el area 10 lea los registros de fabrica consta en la documentacion, no se ha comprobado por otra via", sha256: await R.sha256(calibration) });
        files.push({ name: "calibration-factory.bin", bytes: calibration });
      } catch (error) {
        if (error.code === "DISCONNECTED" || error.code === "CANCELLED" || error.code === "OPCODE_BLOCKED") throw error;
        backup.record("calibration-factory", { area: 10, address: "0x0", size: 0, status: error.code === "REFUSED" ? "refused" : "failed", code: error.code, reason: error.message });
      }
      let spi = null;
      try {
        spi = await backup.readVerified(1, chipBytes, SPEC.spiBlock, "Flash SPI NOR", weights.cal, weights.spi);
        if (isBlank(spi)) throw fail("BLANK", "La imagen SPI esta toda en 0xFF o 0x00.");
        const repeated = repeatedPattern(spi);
        if (repeated) throw fail("REPEATED", `Imagen SPI no valida: ${repeated}.`);
        backup.record("spi-nor", { area: 1, address: "0x0", size: spi.length, status: "verified", method: "dos lecturas completas de 512 bytes (la segunda en orden descendente), identicas; sin CRC en el protocolo", sha256: await R.sha256(spi) });
        files.push({ name: "spi-nor.bin", bytes: spi });
      } catch (error) {
        if (error.code === "DISCONNECTED" || error.code === "CANCELLED" || error.code === "OPCODE_BLOCKED") throw error;
        spi = null;
        backup.record("spi-nor", { area: 1, address: "0x0", size: 0, status: "failed", code: error.code, reason: error.message });
      }
      try {
        const rom = await backup.readVerified(5, backup.profile.romBytes, SPEC.romBlock, "Flash MCU", weights.cal + weights.spi, weights.rom);
        if (isBlank(rom)) throw fail("BLANK", "La flash MCU leida esta toda en 0xFF o 0x00 (posible proteccion de lectura).");
        const repeated = repeatedPattern(rom);
        if (repeated) throw fail("REPEATED", `Flash MCU no valida: ${repeated}.`);
        backup.record("mcu-flash", { area: 5, address: "0x0", base: hex(SPEC.mcuRomBase), size: rom.length, status: "verified", method: "dos lecturas completas, identicas", sha256: await R.sha256(rom) });
        files.push({ name: "mcu-flash.bin", bytes: rom });
      } catch (error) {
        if (error.code === "DISCONNECTED" || error.code === "CANCELLED" || error.code === "OPCODE_BLOCKED") throw error;
        backup.record("mcu-flash", { area: 5, address: "0x0", size: 0, status: error.code === "REFUSED" ? "refused" : "failed", code: error.code, reason: error.message });
      }
      if (spi && spi.length >= SPEC.calibration.workingAddress + SPEC.calibration.length) {
        const working = spi.slice(SPEC.calibration.workingAddress, SPEC.calibration.workingAddress + SPEC.calibration.length);
        if (checkCalibration(working)) backup.warnings.push(`La copia de calibracion de trabajo (0x10000) no es valida: ${checkCalibration(working)}; no se guarda aparte.`);
        else {
          files.push({ name: "calibration-working.bin", bytes: working });
          if (calibration && !R.equal(working, calibration)) backup.warnings.push("La calibracion de trabajo (0x10000) difiere de la de fabrica: puede haber sido modificada.");
        }
      }
    } catch (error) {
      if (error.code === "CANCELLED") { aborted = "cancelled"; abortReasons.push(error.message); }
      else if (error.code === "DISCONNECTED") { aborted = "disconnected"; abortReasons.push(error.message); }
      else if (!identityOk) abortReasons.push(error.message);
      else { aborted = "error"; abortReasons.push(error.message); }
      if (error.code === "OPCODE_BLOCKED") throw error;
    } finally {
      if (!transport.error) {
        for (const sub of [5, 7]) {
          try { await backup.link.control(sub); } catch (error) { backup.warnings.push(`No se pudo cerrar el modo CPS (orden ${sub}): ${error.message}`); }
        }
      }
    }
    for (const name of RANGE_NAMES) if (!backup.ranges.some(item => item.name === name)) {
      backup.ranges.push({ name, size: 0, status: "skipped", reason: abortReasons[0] || "no ejecutado" });
    }
    let status = classify(backup.ranges, identityOk, aborted);
    const reasons = [...abortReasons];
    for (const item of backup.ranges) if (item.status === "failed" || item.status === "skipped") reasons.push(`${item.name}: ${item.reason}`);
    const finishedAt = options.now?.() ?? new Date();
    const notIncluded = NOT_INCLUDED.map(item => ({ ...item }));
    const rom = backup.ranges.find(item => item.name === "mcu-flash");
    if (rom && rom.status !== "verified") notIncluded.push({ what: "Flash MCU (OpenGD77 instalado)", reason: rom.reason || "no leida" });
    // Nothing from a failed run is packaged as if it were a backup.
    if (status === STATUS.failed) {
      if (files.length) reasons.push("Los rangos leidos se descartan: una copia fallida no se empaqueta.");
      files.length = 0;
    }
    const fileEntries = await Promise.all(files.map(file => describe(file.name, file.bytes, {})));
    const manifest = {
      format: "bricohams-md9600-backup", version: 1, status, testBuild: "TEST BUILD - not validated on hardware",
      brand: { name: "BricoHams Radio Workspace", tagline: "RADIOAFICIÓN · HAZLO TÚ MISMO", url: "https://bricohams.org" },
      createdAt: startedAt.toISOString(), finishedAt: finishedAt.toISOString(), durationMs: finishedAt - startedAt,
      appVersion: options.appVersion || "dev", transport: options.transportKind || "desconocido", sessionId: options.sessionId,
      identity: identity ? {
        model: identity.model, radioType: identity.radioType, radioTypeName: identity.radioTypeName, structVersion: identity.structVersion,
        firmware: identity.firmware, build: identity.build, flashId: identity.flashIdHex, flashChipBytes: identity.chipBytes,
        flashFeatures: identity.features, sizeSource: identity.sizeSource
      } : null,
      readMethod: "Protocolo CPS de OpenGD77 por USB CDC: C0 (entrar), R area 9/10/1/5 (solo lectura), C5 y C7 (cerrar). Cada rango se lee dos veces (la segunda en orden descendente) y debe coincidir byte a byte; el protocolo no tiene CRC.",
      requestCounts: backup.link.counts,
      ranges: backup.ranges, files: fileEntries, notIncluded, warnings: backup.warnings, reasons
    };
    if (status === STATUS.failed) {
      backup.progress(1, status);
      return { status, reasons, manifest, zip: null, files: [], calibrationFile: null, verification: null, receipt: null, requestCounts: backup.link.counts, warnings: backup.warnings };
    }
    const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
    const zipEntries = [{ name: "manifest.json", bytes: manifestBytes }, ...files, { name: "LEEME-BRICOHAMS.txt", bytes: new TextEncoder().encode(BRAND_README) }];
    const zip = R.gd77StoreZip(zipEntries, finishedAt);
    const calibrationBytes = files.find(file => file.name === "calibration-factory.bin")?.bytes || null;
    let calibrationFile = null;
    if (calibrationBytes) {
      const sha = await R.sha256(calibrationBytes);
      calibrationFile = {
        name: `MD9600-calibration-factory-${sha.slice(0, 8)}.bin`, bytes: calibrationBytes.slice(), sha256: sha,
        sidecar: { name: `MD9600-calibration-factory-${sha.slice(0, 8)}.json`, text: JSON.stringify({ format: "bricohams-md9600-calibration", model: SPEC.model, size: calibrationBytes.length, sha256: sha, createdAt: startedAt.toISOString(), note: "TEST BUILD - not validated on hardware. BricoHams Radio Workspace · bricohams.org" }, null, 2) }
      };
    }
    // Re-read what was just produced, exactly as a saved file will be re-read later.
    const check = await verifyBackupZip(zip);
    let receipt = null;
    if (!check.ok) {
      reasons.push(`La copia generada no pasa su propia verificacion: ${check.problems.join("; ")}`);
      status = STATUS.failed;
    } else if (check.status !== status) {
      reasons.push("El estado recalculado no coincide con el declarado.");
      status = STATUS.failed;
    }
    if (status === STATUS.complete) {
      const spiRange = backup.ranges.find(item => item.name === "spi-nor");
      const calibrationRange = backup.ranges.find(item => item.name === "calibration-factory");
      receipt = Object.freeze({
        kind: "bricohams-md9600-backup-receipt", status, sessionId: options.sessionId,
        model: SPEC.model, radioType: SPEC.radioType, flashId: identity.flashId, chipBytes: identity.chipBytes,
        firmware: identity.firmware, build: identity.build,
        calibrationSha256: calibrationRange.sha256, spiSha256: spiRange.sha256, zipSha256: await R.sha256(zip), issuedAt: finishedAt.toISOString()
      });
      issued.add(receipt);
    }
    backup.progress(1, status);
    return { status, reasons, manifest: { ...manifest, status }, zip, files, calibrationFile, verification: check, receipt, requestCounts: backup.link.counts, warnings: backup.warnings };
  }

  // Identity of the radio on the wire right now: model, chip and the SHA-256 of its factory calibration (unique per unit).
  async function identify(transport, options) {
    const backup = new Backup(transport, { ...options, sessionId: options.sessionId || "identify" });
    try {
      await backup.link.control(0);
      const { info, chipBytes } = await backup.identify();
      let calibration = null;
      let calibrationProblem = "";
      try { calibration = await backup.readCalibration(); } catch (error) { calibrationProblem = error.message; }
      return Object.freeze({
        model: SPEC.model, radioType: info.radioType, flashId: info.flashId, chipBytes, firmware: info.firmware, build: info.build,
        calibrationSha256: calibration ? await R.sha256(calibration) : null, calibrationProblem, sessionId: options.sessionId || "", warnings: backup.warnings
      });
    } finally {
      if (!transport.error) for (const sub of [5, 7]) { try { await backup.link.control(sub); } catch { /* best effort */ } }
    }
  }

  function readStoredZip(zip) {
    R.bytes(zip);
    const problems = [];
    const files = new Map();
    if (zip.length < 22) return { files, problems: ["ZIP demasiado corto"] };
    const view = R.view(zip);
    let end = -1;
    for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) return { files, problems: ["ZIP sin directorio central"] };
    const count = view.getUint16(end + 10, true);
    let offset = view.getUint32(end + 16, true);
    for (let i = 0; i < count; i++) {
      if (offset + 46 > zip.length || view.getUint32(offset, true) !== 0x02014b50) { problems.push("directorio central dañado"); break; }
      const method = view.getUint16(offset + 10, true);
      const crc = view.getUint32(offset + 16, true);
      const size = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extra = view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
      const local = view.getUint32(offset + 42, true);
      const name = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
      offset += 46 + nameLength + extra;
      if (method !== 0) { problems.push(`${name}: metodo ${method} no soportado`); continue; }
      if (local + 30 > zip.length) { problems.push(`${name}: cabecera local fuera del archivo`); continue; }
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + size > zip.length) { problems.push(`${name}: datos truncados`); continue; }
      const data = zip.slice(start, start + size);
      if (R.crc32(data) !== crc) { problems.push(`${name}: CRC-32 incorrecto`); continue; }
      if (files.has(name)) { problems.push(`${name}: nombre duplicado`); continue; }
      files.set(name, data);
    }
    return { files, problems };
  }

  // Re-checks a saved backup ZIP from its bytes only. Never trusts the declared status: it is recomputed from the ranges.
  async function verifyBackupZip(zip) {
    const { files, problems } = readStoredZip(zip);
    let manifest = null;
    let status = null;
    if (files.has("manifest.json")) {
      try { manifest = JSON.parse(new TextDecoder().decode(files.get("manifest.json"))); } catch { problems.push("manifest.json no es JSON valido"); }
    } else problems.push("falta manifest.json");
    if (manifest) {
      if (manifest.format !== "bricohams-md9600-backup" || manifest.version !== 1) problems.push("formato de manifiesto desconocido");
      if (!Object.values(STATUS).includes(manifest.status)) problems.push("estado declarado desconocido");
      const identity = manifest.identity;
      if (!identity || identity.model !== SPEC.model || identity.radioType !== SPEC.radioType) problems.push("el manifiesto no identifica una MD-9600");
      const ranges = Array.isArray(manifest.ranges) ? manifest.ranges : [];
      const listed = new Set();
      for (const item of ranges) {
        if (item.status !== "verified") continue;
        const fileName = { "radio-info": "radio-info.bin", "spi-nor": "spi-nor.bin", "calibration-factory": "calibration-factory.bin", "mcu-flash": "mcu-flash.bin" }[item.name];
        const data = fileName && files.get(fileName);
        if (!data) { problems.push(`${item.name}: falta el archivo`); continue; }
        listed.add(fileName);
        if (data.length !== item.size || await R.sha256(data) !== item.sha256) problems.push(`${item.name}: tamano o SHA-256 distinto del manifiesto`);
        if (item.name === "calibration-factory" && checkCalibration(data)) problems.push(`calibration-factory: ${checkCalibration(data)}`);
        if (item.name === "spi-nor") {
          if (data.length !== identity?.flashChipBytes) problems.push("spi-nor: el tamano no coincide con el chip informado");
          if (isBlank(data)) problems.push("spi-nor: imagen en blanco");
          else if (repeatedPattern(data)) problems.push(`spi-nor: ${repeatedPattern(data)}`);
        }
        if (item.name === "mcu-flash" && (isBlank(data) || repeatedPattern(data))) problems.push("mcu-flash: contenido no valido");
      }
      for (const entry of manifest.files || []) {
        const data = files.get(entry.name);
        if (!data || data.length !== entry.size || await R.sha256(data) !== entry.sha256) problems.push(`${entry.name}: no coincide con el manifiesto`);
        else listed.add(entry.name);
      }
      for (const name of files.keys()) if (!["manifest.json", "LEEME-BRICOHAMS.txt"].includes(name) && !listed.has(name)) problems.push(`${name}: archivo no declarado en el manifiesto`);
      status = classify(ranges, Boolean(identity), "");
      if (manifest.status && manifest.status !== status) problems.push(`estado declarado (${manifest.status}) distinto del recalculado (${status})`);
    }
    return { ok: problems.length === 0, status: problems.length === 0 ? status : STATUS.failed, problems, manifest, files };
  }

  Object.assign(R, {
    MD9600Backup: Object.freeze({ STATUS, SPEC, ReadOnlyLink, assertAllowed, parseRadioInfo, chipBytesFromId, repeatedPattern, checkCalibration, plan, runBackup, identify, verifyBackupZip, readStoredZip, isIssuedReceipt })
  });
  if (typeof module !== "undefined") module.exports = R;
})(globalThis);
