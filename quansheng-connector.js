(function (root) {
  "use strict";
  const R = root.RadioWorkspace;
  const CAT_NOT_ARMED_TEXT = "Entra primero en SAT RX en la radio y pulsa 8 (debe verse CAT READY RX)";
  const CAT_REMOTE_TEXT = "Activa «CAT remoto» en la radio (en SAT RX pulsa F+8; debe verse el indicador CAT en pantalla)";
  const CAT_TX_REMOTE_TEXT = "Activa «CAT remoto» en la radio (en SAT RX pulsa F+8) para permitir PTT por CAT";
  const CAT_HOLDOFF_TEXT = ". Se pulsó una tecla en la radio: espera unos segundos";
  const FLASH_PROBE_TIMEOUT_MS = 2500;
  // Slot reads in Studio wait 3000 ms (index.html:2024) and NOR block writes 8000 ms (index.html:2124).
  const SLOT_WRITE_TIMEOUT_MS = 8000;
  const SLOT_INFO_RETRY_DELAY_MS = 180;
  // Chunk sizes tried in order when a 0x0738 reply keeps getting lost (Studio never reads blocks above 0x80, index.html:975).
  const FLASH_CHUNK_SIZES = Object.freeze([128, 64, 32]);
  const FLASH_UNSUPPORTED_TEXT = "Este firmware no admite la copia de Flash externa (0x0738). La copia de EEPROM y calibración sigue disponible. Instala una compilación Bricohams con 0x0738 para habilitarla.";
  const FLASH_UNSUPPORTED_SCOPE = "Solo lectura: este firmware no admite la copia de Flash externa (0x0738). Calibración y configuración guardadas; escritura bloqueada. Instala una compilación Bricohams con 0x0738 para habilitarla.";
  const FLASH_CHUNK_RETRIES = 3;
  const stripPeriods = text => String(text).replace(/[.\s]+$/, "");
  const isLostReply = error => error.code === "READ_TIMEOUT" || /^No se recibio respuesta/.test(error.message);
  const KEY = Uint8Array.of(0x16, 0x6c, 0x14, 0xe6, 0x2e, 0x91, 0x0d, 0x40, 0x21, 0x35, 0xd5, 0x40, 0x13, 0x03, 0xe9, 0x80);
  function crc16(data) {
    let crc = 0;
    for (const b of data) {
      crc ^= b << 8;
      for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
    return crc;
  }
  function packet(type, data) {
    const size = (data.length + 5) & ~1;
    const out = new Uint8Array(size + 8);
    const v = R.view(out);
    v.setUint16(0, 0xcdab, true);
    v.setUint16(2, size, true);
    v.setUint16(4, type, true);
    v.setUint16(6, data.length, true);
    out.set(data, 8);
    v.setUint16(4 + size, crc16(out.subarray(4, 4 + size)), true);
    for (let i = 0; i < size + 2; i++) out[4 + i] ^= KEY[i % 16];
    v.setUint16(6 + size, 0xbadc, true);
    return out;
  }
  function decodePacket(frame, lenientCrc = false) {
    R.assert(frame.length >= 12, "Trama UART demasiado corta.");
    const size = R.view(frame).getUint16(2, true);
    R.assert(frame.length === size + 8 && frame[0] === 0xab && frame[1] === 0xcd &&
      frame.at(-2) === 0xdc && frame.at(-1) === 0xba, "Trama UART corrupta.");
    const body = frame.slice(4, -2);
    for (let i = 0; i < body.length; i++) body[i] ^= KEY[i % 16];
    const length = R.view(body).getUint16(2, true);
    R.assert(length <= size - 4, "Longitud UART inválida.");
    // Host replies use 0xffff instead of a calculated CRC in this firmware.
    const crc = R.view(body).getUint16(size, true);
    const calculated = crc16(body.subarray(0, size));
    // Bootloader notices may carry a CRC that does not match; Studio counts it but keeps the frame (index.html:2152-2154).
    R.assert(lenientCrc || crc === 0xffff || crc === calculated,
      `CRC UART incorrecto (recibido 0x${crc.toString(16)}, calculado 0x${calculated.toString(16)}).`);
    return { type: R.view(body).getUint16(0, true), data: body.slice(4, 4 + length) };
  }
  function slotHeader(data) {
    R.bytes(data, 64);
    const v = R.view(data);
    return {
      magic: v.getUint32(0, true), version: v.getUint16(4, true), flags: v.getUint16(6, true),
      size: v.getUint32(8, true), crc: v.getUint32(12, true),
      name: R.text(data.subarray(16, 32)), firmware: R.text(data.subarray(32, 48))
    };
  }
  function baseFromFlash(flash) {
    R.bytes(flash, 0x200000);
    const header = slotHeader(flash.slice(0x20000, 0x20040));
    R.assert(header.magic === 0x31424d46 && header.version === 1 && (header.flags & 1), "Main no inicializado o cabecera no compatible. No hay copia de firmware base válida.");
    R.assert(header.size > 0 && header.size <= 0x1d800, "Tamaño de Main inválido.");
    const image = flash.slice(0x21000, 0x21000 + header.size);
    R.assert(R.crc32(image) === header.crc, "El CRC del firmware base Main no coincide.");
    return { header, image };
  }
  function inspectSlotImage(image, fileName = "") {
    R.bytes(image);
    R.assert(image.length >= 256 && image.length <= 0x1d800, "Imagen fuera del límite de 118 KiB.");
    R.assert(!fileName || (/\.bin$/i.test(fileName) && !/packed|sa818|beta|development|rolling/i.test(fileName)),
      "Variante local no admitida para slots: packed, SA818, beta o desarrollo.");
    const v = R.view(image);
    const stack = v.getUint32(0, true);
    const reset = v.getUint32(4, true);
    R.assert(stack >= 0x20000000 && stack <= 0x20004000 && (stack & 3) === 0 &&
      (reset & 1) === 1 && reset >= 0x08002801 && reset < 0x08002800 + image.length,
    "Vectores de aplicación PY32 no válidos. No uses firmware UV-K5 V1 en V3/UV-K1.");
    const content = new TextDecoder("ascii").decode(image);
    // Bricohams candidate builds of other upstream firmware carry a build-time marker (scripts/build-upstream-ardf.cjs).
    const candidate = content.match(/BHFW1:(scout-ardf|mili-admin-user):([0-9][0-9A-Za-z.+_-]{0,11})\0/);
    if (candidate) return { version: candidate[2], size: image.length, edition: candidate[1] };
    const version = content.match(/F4HWN[^\0\r\n]{0,12}?v(6\.\d+\.\d+)(?![-\w.])/i);
    R.assert(version && !/dev|rolling/i.test(version[0]),
      "Solo se admiten imágenes F4HWN estables v6.x reconocibles. No Karina V1, stock, v5 ni desarrollo.");
    return { version: version[1], size: image.length };
  }
  // F4HWN Labs overlay apps (App/apps/app_overlay.h): a .app file is the 64-byte FAP1 header,
  // the code (written at slot+0x1000) and optional read-only assets (written at slot+0x100).
  const APP = Object.freeze({ magic: 0x31504146, base: 0x102000, stride: 0x2000, codeOffset: 0x1000, assetOffset: 0x100, codeMax: 0x1000, assetMax: 0xf00 });
  const APP_STATUS = ["Válida", "Hueco fuera de rango", "Vacío", "ABI/API incompatible con este firmware", "Incompleta",
    "Tamaño inválido", "CRC inválido", "VMA incorrecta", "Autorización rechazada", "Falta una capacidad del firmware"];
  function inspectSpectrumPresets(input) {
    const bytes = R.bytes(input, 208);
    const view = R.view(bytes);
    R.assert(R.text(bytes.subarray(0, 4)) === "BHSP" && bytes[4] === 1 &&
      view.getUint32(204, true) === R.crc32(bytes.subarray(0, 204)), "Archivo BHSP v1 inválido o CRC incorrecto.");
    R.assert(bytes[5] >= 1 && bytes[5] <= 8 && bytes[6] < bytes[5] &&
      bytes.subarray(7, 12).every(value => value === 0), "Cabecera BHSP no compatible.");
    const entries = [];
    for (let index = 0; index < 8; index++) {
      const offset = 12 + index * 24;
      const record = bytes.subarray(offset, offset + 24);
      if (index >= bytes[5]) {
        R.assert(record.every(value => value === 0), "Registros BHSP no usados deben estar vacíos.");
        continue;
      }
      const nameBytes = record.subarray(0, 8);
      const end = nameBytes.indexOf(0);
      const name = end < 0 ? nameBytes : nameBytes.subarray(0, end);
      R.assert(name.length > 0 && name.every(value => value >= 32 && value <= 126) &&
        (end < 0 || nameBytes.subarray(end).every(value => value === 0)) &&
        record.subarray(21).every(value => value === 0), "Nombre/reservados BHSP inválidos.");
      const first10Hz = view.getUint32(offset + 8, true);
      const step10Hz = view.getUint32(offset + 12, true);
      const last10Hz = first10Hz + 127 * step10Hz;
      R.assert(view.getUint16(offset + 16, true) === 128 && view.getUint16(offset + 18, true) === 20 &&
        [125, 250, 625, 1250].includes(step10Hz) && [1, 2, 4, 8].includes(record[20]) &&
        ((first10Hz >= 13600000 && last10Hz <= 17400000) ||
        (first10Hz >= 40000000 && last10Hz <= 47000000)), "Preset BHSP no admitido por Espectro (banda, paso, 128 puntos, 20 ms o promedio).");
      entries.push({ name: R.text(name), first10Hz, step10Hz, samples: record[20] });
    }
    return { selected: bytes[6], entries };
  }
  // Bricohams pass table v1 (0x7B30/0x7B31): 32-byte records in the active config bank.
  const PASS = Object.freeze({ max: 64, entryBytes: 32, frameEntries: 4, maxDurationSeconds: 7200 });
  const PASS_STATUS = ["OK", "Reservado", "Longitud inválida", "Versión no admitida", "Operación no admitida",
    "Sesión no autorizada: reconecta", "Índice fuera de rango", "Pase rechazado por el firmware", "Verificación de Flash fallida"];
  const rxBand10Hz = value => (value >= 13600000 && value <= 17400000) || (value >= 40000000 && value <= 47000000);
  function passName(name) {
    const clean = String(name).replace(/\s*\(.*?\)\s*/g, " ").replace(/[^\x20-\x7e]/g, "").trim().toUpperCase().slice(0, 8).trim();
    R.assert(clean, "Pase sin nombre ASCII.");
    return clean;
  }
  function encodeSatellitePass(pass) {
    const aos = Math.floor(pass.start / 1000);
    const tca = Math.round(pass.maximum / 1000) - aos;
    const los = Math.ceil(pass.end / 1000) - aos;
    const downlink10Hz = pass.downlink ? Math.round(pass.downlink / 10) : 0;
    R.assert(Number.isInteger(pass.norad) && pass.norad > 0 && pass.norad < 0xffffffff &&
      Number.isFinite(aos) && aos > 0 && aos < 0xffffffff && los > 0 && los <= PASS.maxDurationSeconds &&
      tca >= 0 && tca <= los && Number.isFinite(pass.elevation) &&
      Number.isFinite(pass.azimuthStart) && Number.isFinite(pass.azimuthEnd) &&
      (downlink10Hz === 0 || rxBand10Hz(downlink10Hz)), `Pase no válido para la radio: ${pass.name}.`);
    const bytes = new Uint8Array(PASS.entryBytes);
    const view = R.view(bytes);
    view.setUint32(0, pass.norad, true);
    bytes.set([...passName(pass.name)].map(c => c.charCodeAt(0)), 4);
    view.setUint32(12, aos, true);
    view.setUint16(16, tca, true);
    view.setUint16(18, los, true);
    bytes[20] = Math.min(90, Math.max(0, Math.round(pass.elevation)));
    view.setUint16(22, ((Math.round(pass.azimuthStart) % 360) + 360) % 360, true);
    view.setUint16(24, ((Math.round(pass.azimuthEnd) % 360) + 360) % 360, true);
    view.setUint32(28, downlink10Hz, true);
    return bytes;
  }
  function decodeSatellitePass(bytes) {
    R.bytes(bytes, PASS.entryBytes);
    const view = R.view(bytes);
    const name = bytes.subarray(4, 12);
    const end = name.indexOf(0);
    const aos = view.getUint32(12, true);
    const pass = { norad: view.getUint32(0, true), name: R.text(name),
      start: aos * 1000, maximum: (aos + view.getUint16(16, true)) * 1000, end: (aos + view.getUint16(18, true)) * 1000,
      elevation: bytes[20], azimuthStart: view.getUint16(22, true), azimuthEnd: view.getUint16(24, true),
      downlink: view.getUint32(28, true) * 10 };
    R.assert(pass.norad > 0 && pass.norad < 0xffffffff && aos > 0 && aos < 0xffffffff &&
      pass.end > pass.start && pass.end - pass.start <= PASS.maxDurationSeconds * 1000 && pass.maximum <= pass.end &&
      pass.elevation <= 90 && pass.azimuthStart < 360 && pass.azimuthEnd < 360 && bytes[21] === 0 &&
      view.getUint16(26, true) === 0 && (pass.downlink === 0 || rxBand10Hz(pass.downlink / 10)) &&
      end !== 0 && name.subarray(0, end < 0 ? 8 : end).every(c => c >= 0x20 && c <= 0x7e) &&
      (end < 0 || name.subarray(end).every(c => c === 0)), "Registro de pase de la radio no válido.");
    return pass;
  }
  // Upcoming passes, soonest first, capped to what the radio stores.
  function selectSatellitePasses(passes, now = Date.now()) {
    R.assert(Array.isArray(passes), "Lista de pases no válida.");
    const upcoming = passes.filter(pass => pass.end > now).sort((a, b) => a.start - b.start).slice(0, PASS.max);
    R.assert(upcoming.length, "No hay pases futuros que cargar.");
    return upcoming;
  }
  function appHeader(data) {
    R.bytes(data, 64);
    const v = R.view(data);
    return {
      magic: v.getUint32(0, true), version: v.getUint16(4, true), abi: data[6], apiMin: data[7],
      codeSize: v.getUint32(8, true), codeCRC: v.getUint32(12, true), flags: v.getUint16(18, true),
      name: R.text(data.subarray(20, 36)), appVersion: R.text(data.subarray(36, 52)),
      linkVMA: v.getUint32(52, true), assetSize: v.getUint16(60, true), assetCRC: v.getUint16(62, true)
    };
  }
  function parseApp(bytes) {
    bytes = R.bytes(bytes);
    R.assert(bytes.length > 64, "Archivo .app demasiado corto.");
    const header = appHeader(bytes.subarray(0, 64));
    R.assert(header.magic === APP.magic && header.version === 1, "No es una app F4HWN (cabecera FAP1).");
    R.assert(header.flags & 1, "La app no está marcada como completa.");
    R.assert(header.codeSize > 0 && header.codeSize <= APP.codeMax, "Código de la app fuera del límite de 4 KiB.");
    R.assert(header.assetSize <= APP.assetMax && bytes.length === 64 + header.codeSize + header.assetSize,
      "El tamaño del archivo no coincide con la cabecera de la app.");
    const code = bytes.slice(64, 64 + header.codeSize);
    const assets = bytes.slice(64 + header.codeSize);
    R.assert(R.crc32(code) === header.codeCRC, "CRC del código de la app incorrecto: archivo dañado.");
    R.assert(!assets.length || (R.crc32(assets) & 0xffff) === header.assetCRC, "CRC de los assets de la app incorrecto: archivo dañado.");
    R.assert(/^[\x20-\x7e]+$/.test(header.name), "Nombre de app no válido.");
    return { header, headerBytes: bytes.slice(0, 64), code, assets };
  }
  class QuanshengConnector extends R.Connector {
    constructor(transport = new R.SerialTransport()) {
      super(transport);
      this.family = "quansheng";
      this.transport.quanshengUSBPadding = true;
      this.catSequence = 0;
      this.catUplinkSupported = undefined;
      this.flashReadSupport = null;
      this.flashResume = null;
      this.flashChunkTimeoutMs = 4000;
      this.flashRetryDelayMs = 150;
      this.slotRetryDelayMs = 80;
      this.slotInfoRetryDelayMs = SLOT_INFO_RETRY_DELAY_MS;
      this.lenientIncomingCrc = false;
    }
    async connect(model) {
      R.assert(["UV-K1", "UV-K5-V3"].includes(model), "Modelo Quansheng no compatible.");
      await this.transport.open(38400, [], { bufferSize: 65536 });
      this.connected = true;
      this.flashReadSupport = null;
      this.flashResume = null;
      return this.run("Identificación F4HWN", async () => {
        this.model = model;
        await this.identify();
        return this.info;
      });
    }
    async disconnect() {
      this.stopCatHold();
      this.stopCatTransmit();
      return super.disconnect();
    }
    // Single timer entry point so code loaded in timer-less sandboxes can still pause.
    pause(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }
    async exchange(type, data, expected = type + 1, timeout = 4000, recoverableTimeout = false) {
      await this.transport.write(packet(type, data));
      return this.receiveResponse(expected, timeout, recoverableTimeout);
    }
    async receiveResponse(expected, timeout = 4000, recoverableTimeout = false) {
      const deadline = Date.now() + timeout;
      const state = { rejected: null };
      try {
        return await this.scanResponse(expected, deadline, recoverableTimeout, state);
      } catch (error) {
        if (state.rejected && error.code === "READ_TIMEOUT" && !/Ultima trama descartada/.test(error.message)) {
          error.message += ` Última trama descartada: ${state.rejected.message}`;
        }
        throw error;
      }
    }
    async scanResponse(expected, deadline, recoverableTimeout, state) {
      let previous = 0;
      while (Date.now() < deadline) {
        const byte = (await this.transport.readExact(1, Math.max(1, deadline - Date.now()), !recoverableTimeout))[0];
        if (previous !== 0xab || byte !== 0xcd) { previous = byte; continue; }
        const length = await this.transport.readExact(2, Math.max(1, deadline - Date.now()), !recoverableTimeout);
        const size = R.view(length).getUint16(0, true);
        if (size < 4 || size > 512) {
          // False sync (0xAB 0xCD inside stale or unrelated bytes): rescan right after the 0xAB.
          state.rejected = new Error("Longitud de paquete F4HWN fuera de rango.");
          this.transport.unread(Uint8Array.of(0xcd, ...length));
          previous = 0;
          continue;
        }
        const rest = await this.transport.readExact(size + 4, Math.max(1, deadline - Date.now()), !recoverableTimeout);
        const frame = new Uint8Array(size + 8);
        frame.set([0xab, 0xcd, ...length]);
        frame.set(rest, 4);
        let response;
        try { response = decodePacket(frame, this.lenientIncomingCrc); }
        catch (error) {
          // A bad frame is never accepted, but it may be a false sync that swallowed the real reply: rescan after the 0xAB.
          state.rejected = error;
          this.transport.unread(frame.subarray(1));
          previous = 0;
          continue;
        }
        if (response.type === expected) return response.data;
        previous = 0;
      }
      const lost = new Error(`No se recibió respuesta 0x${expected.toString(16)}.${state.rejected ? ` Última trama descartada: ${state.rejected.message}` : ""}`);
      lost.code = "READ_TIMEOUT";
      throw lost;
    }
    async identify() {
      this.timestamp = Date.now() >>> 0;
      const data = new Uint8Array(4);
      R.view(data).setUint32(0, this.timestamp, true);
      const response = await this.exchange(0x0514, data);
      R.assert(response.length >= 16, "Respuesta de identificación incompleta.");
      const firmware = R.text(response.subarray(0, 16));
      // Read-only classification of the hello text (quansheng-firmware-id.js); it never proves the hardware generation.
      const firmwareId = R.QuanshengFirmwareId ? R.QuanshengFirmwareId.classifyVersionString(firmware) : null;
      this.firmwareId = firmwareId;
      const match = firmware.match(/F4HWN.*v(\d+)(?:\.(\d+))?/i);
      if (!(match && Number(match[1]) >= 6)) {
        const detail = firmwareId ? ` ${firmwareId.summary}` +
          (firmwareId.platforms.length && !firmwareId.platforms.includes("py32f071") ? " Ese firmware no existe para PY32F071 (UV-K5 V3/UV-K1): comprueba el MCU y el modelo elegido." : "") : "";
        R.assert(false, `Firmware no compatible: ${firmware}. Se requiere F4HWN v6+.${detail} No se ha escrito nada.`);
      }
      this.info = { family: this.family, model: this.model, firmware, hardwareConfirmed: false,
        legacyReadOnly: Number(match[1]) === 6 && Number(match[2] || 0) === 0,
        firmwareCandidates: firmwareId ? firmwareId.candidates : [] };
    }
    catError(code, message) {
      const error = new Error(message);
      error.code = code;
      error.catRecoverable = true; // The link is intact; the operator can fix it and retry without reconnecting.
      return error;
    }
    // CAT requests are serialized and never mark the link as lost for recoverable conditions
    // (radio not armed, lost reply, pending/unconfirmed tuning).
    catRun(label, action) {
      const job = (this.catQueue || Promise.resolve()).then(() => this.runCat(label, action));
      this.catQueue = job.catch(() => {});
      return job;
    }
    async runCat(label, action) {
      R.assert(this.connected && !this.transport.error, "Radio no conectada. Vuelve a conectar.");
      R.assert(!this.busy, "Hay otra operación en curso.");
      this.busy = true;
      try {
        return await action();
      } catch (error) {
        if (error.catRecoverable && !this.transport.error) {
          const wrapped = new Error(`${label}: ${error.message}`, { cause: error });
          wrapped.code = error.code;
          wrapped.catRecoverable = true;
          if (error.catInfo) wrapped.catInfo = error.catInfo; // Keep the capability hint for UI/wait loops.
          throw wrapped;
        }
        this.connected = false;
        throw new Error(`${label}: ${error.message}. Desconecta y vuelve a conectar antes de continuar.`, { cause: error });
      } finally {
        this.busy = false;
      }
    }
    async catExchange(operation, frequency10Hz = 0, uplink10Hz = null, retries = 2) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await this.catExchangeOnce(operation, frequency10Hz, uplink10Hz);
        } catch (error) {
          // Only lost/garbled replies are retried: CAT SET is idempotent for the same target.
          if (error.code !== "CAT_TIMEOUT" || attempt >= retries || this.transport.error) throw error;
        }
      }
    }
    async catFrame(requestId, replyId, operation, value = 0, uplink = null) {
      // Drop stale bytes so a late reply or a half frame cannot desynchronize the 0xABCD framing.
      if (!this.transport.pending) this.transport.clear();
      const sequence = this.catSequence = (this.catSequence + 1) & 0xffff;
      // CAT RX v2 (uplink !== null): 12-byte request [2, op, seq, downlink, uplink]; v1 keeps its 8 bytes.
      const v2 = uplink !== null;
      const request = new Uint8Array(v2 ? 12 : 8);
      request[0] = v2 ? 2 : 1;
      request[1] = operation;
      R.view(request).setUint16(2, sequence, true);
      R.view(request).setUint32(4, value, true);
      if (v2) R.view(request).setUint32(8, uplink, true);
      await this.transport.write(packet(requestId, request));
      const deadline = Date.now() + 1000;
      let response = null;
      let stale = false;
      while (!response) {
        let candidate;
        try {
          candidate = await this.receiveResponse(replyId, Math.max(1, deadline - Date.now()), true);
        } catch (error) {
          if (this.transport.error) throw error;
          if (stale) throw new Error("Respuesta CAT Bricohams inválida o fuera de secuencia.");
          throw this.catError("CAT_TIMEOUT", "La radio no responde a CAT (sin respuesta en 1 s).");
        }
        if ((candidate.length === 16 || candidate.length === 20) && R.view(candidate).getUint16(2, true) !== sequence) { stale = true; continue; }
        // Firmware without v2 answers a v2 request with a v1 reply (16 bytes, version 1): the caller falls back.
        const accepted = v2 ? (candidate.length === 20 && candidate[0] === 2) || (candidate.length === 16 && candidate[0] === 1) :
          candidate.length === 16 && candidate[0] === 1;
        R.assert(accepted, "Respuesta CAT Bricohams inválida o fuera de secuencia.");
        response = candidate;
      }
      return response;
    }
    // Firmware with capability bit 3 (RX) works on the normal VFO screen once "CAT remoto" is ON;
    // older firmware only accepts CAT after the user presses 8 in SAT RX.
    catNotArmedError(info) {
      if (!info || !info.outsideSat) return this.catError("CAT_NOT_ARMED", CAT_NOT_ARMED_TEXT + ".");
      const error = this.catError("CAT_NOT_ARMED", CAT_REMOTE_TEXT + (info.holdoff ? CAT_HOLDOFF_TEXT : "") + ".");
      error.catInfo = info;
      return error;
    }
    async catExchangeOnce(operation, frequency10Hz = 0, uplink10Hz = null) {
      const response = await this.catFrame(0x7b00, 0x7b01, operation, frequency10Hz, uplink10Hz);
      if (uplink10Hz !== null && response.length === 16) {
        // Old firmware (status 2/3 with a v1 reply): remember it and let the caller fall back to v1.
        this.catUplinkSupported = false;
        throw this.catError("CAT_V2_UNSUPPORTED", "El firmware no admite CAT RX v2 (uplink); se usa CAT RX v1 solo recepción.");
      }
      const statuses = ["OK", "En cola", "Longitud/campos inválidos", "Versión no admitida",
        "Operación no admitida", CAT_NOT_ARMED_TEXT, "Frecuencia fuera de banda RX o uplink fuera de banda TX"];
      const status = response[1];
      const v2 = response.length === 20;
      const capabilities = R.view(response).getUint32(4, true);
      const flags = R.view(response).getUint32(12, true);
      const outsideSat = capabilities === 15 || capabilities === 31;
      const info = { outsideSat, remoteEnabled: outsideSat && Boolean(flags & 8), holdoff: outsideSat && Boolean(flags & 16) };
      if (status === 5) throw this.catNotArmedError(info);
      R.assert(status === (operation === 0 ? 0 : 1),
        `CAT rechazado: ${statuses[status] || `estado desconocido ${status}`}.`);
      const appliedFrequency10Hz = R.view(response).getUint32(8, true);
      R.assert(v2 ? capabilities === 31 && flags <= 255 :
        (capabilities === 7 && flags <= 7) || (capabilities === 15 && flags <= 31),
      "Capacidades/estado CAT no reconocidos.");
      const active = Boolean(flags & 1);
      R.assert(active ? ((appliedFrequency10Hz >= 13600000 && appliedFrequency10Hz <= 17400000) ||
        (appliedFrequency10Hz >= 40000000 && appliedFrequency10Hz <= 47000000)) :
        appliedFrequency10Hz === 0 && (flags & 7) === 0, "Frecuencia/estado CAT incoherentes.");
      const state = { version: v2 ? 2 : 1, capabilities, active, remote: Boolean(flags & 2),
        pending: Boolean(flags & 4), appliedFrequency10Hz, leaseMilliseconds: 3000, ...info };
      if (v2) {
        const uplink = R.view(response).getUint32(16, true);
        R.assert(uplink === 0 || ((uplink >= 13600000 && uplink <= 17400000) || (uplink >= 40000000 && uplink <= 47000000)),
          "Uplink CAT incoherente.");
        this.catUplinkSupported = true;
        Object.assign(state, { uplinkSupported: true, uplinkActive: Boolean(flags & 32), uplink10Hz: uplink,
          txArmed: Boolean(flags & 64), keyed: Boolean(flags & 128), halfDuplex: true });
      }
      return state;
    }
    getCatStatus() {
      return this.catRun("Consultar CAT RX Bricohams Beta", () => this.catExchange(0));
    }
    // v2 probe: a v2 query. Result is cached; an old firmware answers with a v1 reply and v1 stays in use.
    async catProbeUplink() {
      if (this.catUplinkSupported !== undefined) return this.catUplinkSupported;
      try {
        return Boolean((await this.catExchange(0, 0, 0)).uplinkSupported);
      } catch (error) {
        if (error.code === "CAT_V2_UNSUPPORTED") return false;
        throw error;
      }
    }
    // uplink10Hz (optional) is the Doppler-corrected uplink. It is sent only with v2 firmware and only while the
    // radio itself reports TX armed (key 9); otherwise the call is RX-only v1/v2 and result.uplinkSent says why.
    setCatReceive(frequency10Hz, uplink10Hz = 0) {
      R.assert(Number.isInteger(frequency10Hz) &&
        ((frequency10Hz >= 13600000 && frequency10Hz <= 17400000) ||
        (frequency10Hz >= 40000000 && frequency10Hz <= 47000000)), "Frecuencia CAT RX fuera de banda o resolución de 10 Hz.");
      R.assert(uplink10Hz === 0 || (Number.isInteger(uplink10Hz) &&
        ((uplink10Hz >= 13600000 && uplink10Hz <= 17400000) || (uplink10Hz >= 40000000 && uplink10Hz <= 47000000))),
      "Uplink CAT fuera de banda TX o resolución de 10 Hz; no se transmite.");
      return this.catRun("Sintonizar CAT RX Bricohams Beta", () => this.catChange(1, frequency10Hz, uplink10Hz));
    }
    stopCatReceive() {
      return this.catRun("Detener CAT RX Bricohams Beta", () => this.catChange(2, 0));
    }
    async catChange(operation, frequency10Hz, uplink10Hz = 0) {
      let initial = await this.catExchange(0);
      if (operation === 2 && !initial.active) return initial;
      if (!initial.active) throw this.catNotArmedError(initial);
      // v2 is used for set/stop once detected (stop with v2 also drops the uplink); a v1-only radio never sees it.
      const useV2 = initial.outsideSat && (this.catUplinkSupported === true || (uplink10Hz > 0 && await this.catProbeUplink()));
      let txArmed = false;
      let sent = 0;
      if (useV2) {
        initial = await this.catExchange(0, 0, 0);
        txArmed = initial.txArmed;
        sent = operation === 1 && txArmed && !initial.keyed ? uplink10Hz : 0;
      }
      // While keyed the radio defers the retune; do not queue changes from here (no frequency change during TX).
      if (useV2 && initial.keyed && operation === 1) return { ...initial, uplinkSent: false, uplinkReason: "keyed" };
      await (useV2 ? this.catExchange(operation, frequency10Hz, sent) : this.catExchange(operation, frequency10Hz));
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 75));
        const state = await (useV2 ? this.catExchange(0, 0, 0) : this.catExchange(0));
        if (!state.active) throw this.catNotArmedError(state);
        if (state.pending) continue;
        // The echoed frequency is the only confirmation: a queued SET is not a tuned receiver.
        if (!(operation === 1 ? state.remote && state.appliedFrequency10Hz === frequency10Hz : !state.remote))
          throw this.catError("CAT_UNCONFIRMED", "El receptor no confirma el cambio CAT solicitado; se reintentará.");
        const reason = !uplink10Hz ? "none" : !useV2 ? "v1-firmware" : !txArmed ? "tx-not-armed" : "sent";
        return { ...state, uplinkSent: Boolean(sent) && operation === 1, uplinkReason: reason };
      }
      throw this.catError("CAT_PENDING", "El cambio CAT sigue pendiente; no se considera aplicado.");
    }
    // CAT TX v1 (0x7B02 -> 0x7B03): remote PTT with a 1.5 s lease, 120 s maximum, radio-side gates.
    async catTxExchange(operation) {
      const response = await this.catFrame(0x7b02, 0x7b03, operation);
      const status = response[1];
      const capabilities = R.view(response).getUint32(4, true);
      const flags = R.view(response).getUint32(8, true);
      const outsideSat = capabilities === 24;
      R.assert(capabilities === 8 || capabilities === 24, "Capacidades CAT TX no reconocidas.");
      const state = { status, outsideSat, armed: Boolean(flags & 1), keyed: Boolean(flags & 2), queued: Boolean(flags & 4),
        limit: Boolean(flags & 8), remoteEnabled: outsideSat && Boolean(flags & 16), holdoff: outsideSat && Boolean(flags & 32),
        deniedState: (flags >>> 8) & 0xff, keyedMilliseconds: R.view(response).getUint32(12, true), leaseMilliseconds: 1500 };
      if (status === 5) {
        const error = this.catError("CAT_TX_NOT_ARMED", outsideSat ? CAT_TX_REMOTE_TEXT + (state.holdoff ? CAT_HOLDOFF_TEXT : "") + "." :
          "Arma la transmisión CAT en la radio: SAT RX y tecla 9.");
        error.catInfo = state;
        throw error;
      }
      if (status === 7) throw this.catError("CAT_TX_DENIED", "La radio rechaza transmitir (bloqueo TX, banda o batería). Pulsa una tecla y reintenta.");
      if (status === 8) throw this.catError("CAT_TX_LIMIT", "Límite de 120 s de transmisión alcanzado; la radio se desarma.");
      R.assert(status === 0 || status === 1, `CAT TX rechazado: estado ${status}.`);
      return state;
    }
    async catTxRun(label, operation) {
      return this.catRun(label, async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await this.catTxExchange(operation);
          } catch (error) {
            // A lost reply is safe to retry: key-down with lease and unkey are idempotent.
            if (error.code !== "CAT_TIMEOUT" || attempt >= 2 || this.transport.error) throw error;
          }
        }
      });
    }
    getCatTxStatus() {
      return this.catTxRun("Consultar CAT TX Bricohams", 0);
    }
    setCatTransmit(on) {
      return this.catTxRun(on ? "Transmitir CAT Bricohams" : "Soltar PTT CAT Bricohams", on ? 1 : 2);
    }
    // Renews the PTT lease every 500 ms for at most maxMs (120 s radio cap); stop() always sends unkey.
    holdCatTransmit({ intervalMs = 500, maxMs = 120000, onState = () => {} } = {}) {
      this.stopCatTransmit();
      const hold = { stopped: false, timer: null, startedAt: Date.now() };
      const tick = async () => {
        if (hold.stopped) return;
        try {
          const state = await this.setCatTransmit(true);
          if (!hold.stopped) onState({ keyed: state.keyed, state });
        } catch (error) {
          if (!error.catRecoverable || error.code === "CAT_TX_DENIED" || error.code === "CAT_TX_LIMIT" || error.code === "CAT_TX_NOT_ARMED") {
            hold.stopped = true;
            onState({ fatal: !error.catRecoverable, ended: true, error });
            return;
          }
        }
        if (!hold.stopped && Date.now() - hold.startedAt >= maxMs) {
          hold.stop();
          onState({ ended: true, limit: true });
          return;
        }
        if (!hold.stopped) hold.timer = setTimeout(tick, intervalMs);
      };
      hold.stop = () => {
        const wasRunning = !hold.stopped;
        hold.stopped = true;
        clearTimeout(hold.timer);
        if (wasRunning && this.connected) this.setCatTransmit(false).catch(() => {});
      };
      this.catTxHold = hold;
      hold.timer = setTimeout(tick, 0);
      return hold;
    }
    stopCatTransmit() {
      if (this.catTxHold) this.catTxHold.stop();
      this.catTxHold = null;
    }
    // Polls until the operator enables CAT (menu "CAT remoto", or 8 in SAT RX on old firmware). Never disconnects:
    // "not armed" is a normal state and onWaiting receives the hint (info.outsideSat/holdoff).
    async waitCatArmed({ timeoutMs = 120000, intervalMs = 500, onWaiting = () => {}, shouldStop = () => false } = {}) {
      const deadline = Date.now() + timeoutMs;
      let hint = null;
      for (;;) {
        try {
          const state = await this.getCatStatus();
          if (state.active) return state;
          hint = state;
        } catch (error) {
          if (!error.catRecoverable) throw error;
          hint = error.catInfo || hint;
        }
        if (shouldStop()) throw this.catError("CAT_CANCELLED", "Espera CAT cancelada.");
        if (Date.now() >= deadline) throw this.catNotArmedError(hint && hint.outsideSat ? hint : null);
        onWaiting(hint);
        await new Promise(resolve => setTimeout(resolve, intervalMs));
      }
    }
    // Keeps tuning alive by renewing the 3 s lease about every second. Transient failures are retried on the
    // next tick; "not armed" keeps polling until armed; only a lost link or a protocol violation stops it.
    holdCatReceive(frequency10Hz, { intervalMs = 1000, onState = () => {} } = {}) {
      R.assert(Number.isInteger(frequency10Hz), "Frecuencia CAT no válida.");
      this.stopCatHold();
      const hold = { frequency10Hz, stopped: false, timer: null };
      const tick = async () => {
        if (hold.stopped) return;
        try {
          const state = await this.setCatReceive(hold.frequency10Hz);
          if (!hold.stopped) onState({ armed: true, state });
        } catch (error) {
          if (!error.catRecoverable) {
            hold.stopped = true;
            onState({ fatal: true, error });
            return;
          }
          if (!hold.stopped) onState({ armed: error.code !== "CAT_NOT_ARMED", waiting: error.code === "CAT_NOT_ARMED", error });
        }
        if (!hold.stopped) hold.timer = setTimeout(tick, intervalMs);
      };
      hold.update = value => { hold.frequency10Hz = value; };
      hold.stop = () => { hold.stopped = true; clearTimeout(hold.timer); };
      this.catHold = hold;
      hold.timer = setTimeout(tick, 0);
      return hold;
    }
    stopCatHold() {
      if (this.catHold) this.catHold.stop();
      this.catHold = null;
    }
    async spectrumPresetExchange(operation, token, chunk = new Uint8Array()) {
      const request = new Uint8Array(6 + chunk.length);
      request[0] = 1;
      request[1] = operation;
      R.view(request).setUint32(2, token, true);
      request.set(chunk, 6);
      const result = await this.exchange(0x7b10, request, 0x7b11, 1500);
      R.assert(result.length >= 6 && result[0] === 1 && R.view(result).getUint32(2, true) === token,
        "Respuesta de presets Bricohams inválida o de otra transferencia.");
      const errors = ["OK", "Reservado", "Solicitud inválida", "Pausa Espectro con 4, sin captura/multipreset ni bloqueo",
        "No hay presets válidos para exportar", "Transferencia caducada, interrumpida o fuera de orden",
        "Archivo BHSP corrupto", "Preset no admitido por esta imagen"];
      R.assert(result[1] === 0, `Presets rechazados: ${errors[result[1]] || `error ${result[1]}`}.`);
      R.assert(result.length === (operation <= 1 ? 110 : 6), "Longitud de respuesta de presets incorrecta.");
      return result.subarray(6);
    }
    presetTransferToken() {
      const token = new Uint32Array(1);
      do { root.crypto.getRandomValues(token); } while (token[0] === 0);
      return token[0];
    }
    async readSpectrumPresetsRaw() {
      const token = this.presetTransferToken();
      const first = await this.spectrumPresetExchange(0, token);
      const second = await this.spectrumPresetExchange(1, token);
      const bytes = new Uint8Array(208);
      bytes.set(first);
      bytes.set(second, 104);
      inspectSpectrumPresets(bytes);
      return bytes;
    }
    readArdfStatistics() {
      return this.run("Leer estadísticas ARDF Bricohams", async () => {
        const sequence = this.catSequence = (this.catSequence + 1) & 0xffff;
        const request = new Uint8Array(4);
        request[0] = 1;
        R.view(request).setUint16(2, sequence, true);
        const bytes = await this.exchange(0x7b20, request, 0x7b21, 1500);
        R.assert(bytes.length === 140 && bytes[0] === 1 && R.view(bytes).getUint16(4, true) === sequence,
          "Respuesta de estadísticas ARDF inválida o fuera de secuencia.");
        R.assert(bytes[1] === 0, bytes[1] === 3 ? "Entra al menos una vez en ARDF para iniciar una sesión." : `Estadísticas ARDF rechazadas: ${bytes[1]}.`);
        const view = R.view(bytes);
        const flags = bytes[2];
        const foxCount = bytes[3];
        const session = view.getUint32(8, true);
        const durationMilliseconds = view.getUint32(12, true);
        const elapsedMilliseconds = view.getUint32(16, true);
        R.assert(flags <= 15 && foxCount <= 10 && view.getUint16(6, true) === 0 && session > 0 &&
          durationMilliseconds >= 15000 && durationMilliseconds <= 120000 && durationMilliseconds % 15000 === 0 &&
          (!(flags & 2) || foxCount > 0), "Cabecera de estadísticas ARDF incoherente.");
        const observations = [];
        for (let index = 0; index < 10; index++) {
          const offset = 20 + index * 12;
          const count = view.getUint16(offset, true);
          const gainIndex = bytes[offset + 2];
          const valid = bytes[offset + 3];
          const firstMilliseconds = view.getUint32(offset + 4, true);
          const lastMilliseconds = view.getUint32(offset + 8, true);
          R.assert(count ? index < foxCount && valid === 1 && gainIndex <= 5 &&
            firstMilliseconds <= lastMilliseconds && lastMilliseconds <= elapsedMilliseconds :
            valid === 0 && gainIndex === 0 && firstMilliseconds === 0 && lastMilliseconds === 0,
          "Registro de observaciones ARDF incoherente.");
          if (count) observations.push({ fox: index + 1, count, gainIndex, firstMilliseconds, lastMilliseconds });
        }
        return { format: "bricohams-ardf-statistics", version: 1, session,
          connectionSession: this.session, receivedAt: new Date().toISOString(),
          active: Boolean(flags & 1), synchronized: Boolean(flags & 2), firmwareError: Boolean(flags & 4),
          countsSaturated: Boolean(flags & 8), foxCount, durationMilliseconds, elapsedMilliseconds, observations,
          warning: "Manual observations, not beacon detections or locations. Gain index is not dB. Relative radio times, not GPS/UTC. RAM only." };
      });
    }
    readSpectrumPresets() {
      return this.run("Exportar presets RAM Bricohams", () => this.readSpectrumPresetsRaw());
    }
    writeSpectrumPresets(input) {
      const bytes = R.bytes(input, 208).slice();
      inspectSpectrumPresets(bytes);
      return this.run("Importar presets RAM Bricohams", async () => {
        const token = this.presetTransferToken();
        await this.spectrumPresetExchange(2, token, bytes.subarray(0, 104));
        await this.spectrumPresetExchange(3, token, bytes.subarray(104));
        await this.spectrumPresetExchange(4, token);
        const checked = await this.readSpectrumPresetsRaw();
        R.assert(R.equal(checked, bytes), "Los presets RAM releídos no coinciden con el archivo. Importación no verificada.");
        return inspectSpectrumPresets(checked);
      });
    }
    // Only mutating operations carry the UTC clock: a read/info with a non-zero time would move the radio's pass clock.
    async passTableExchange(operation, index = 0, count = 0, entries = new Uint8Array(), syncClock = operation >= 1 && operation <= 3) {
      const request = new Uint8Array(12 + entries.length);
      const view = R.view(request);
      request[0] = 1;
      request[1] = operation;
      view.setUint32(2, this.timestamp, true);
      view.setUint32(6, syncClock ? Math.floor(Date.now() / 1000) : 0, true);
      request[10] = index;
      request[11] = count;
      request.set(entries, 12);
      const reply = await this.exchange(0x7b30, request, 0x7b31, operation === 1 ? 5000 : 2000);
      R.assert(reply.length >= 12 && reply[0] === 1 && reply[2] === operation && reply[10] === PASS.max &&
        reply[11] === PASS.entryBytes, "Respuesta de tabla de pases Bricohams inválida: usa la imagen Satélites con pases.");
      R.assert(reply[1] === 0, `Tabla de pases rechazada: ${PASS_STATUS[reply[1]] || `estado ${reply[1]}`}.`);
      R.assert(reply.length === 12 + (operation === 4 ? count * PASS.entryBytes : 0), "Longitud de respuesta de pases incorrecta.");
      return { count: reply[3], clock: R.view(reply).getUint32(4, true), entries: reply.subarray(12) };
    }
    async readSatellitePassesRaw() {
      const { count, clock } = await this.passTableExchange(0);
      R.assert(count <= PASS.max, "Número de pases de la radio fuera de rango.");
      const passes = [];
      for (let index = 0; index < count; index += PASS.frameEntries) {
        const size = Math.min(PASS.frameEntries, count - index);
        const { entries } = await this.passTableExchange(4, index, size);
        for (let item = 0; item < size; item++)
          passes.push(decodeSatellitePass(entries.subarray(item * PASS.entryBytes, (item + 1) * PASS.entryBytes)));
      }
      return { format: "bricohams-radio-passes", version: 1, radioClock: clock ? new Date(clock * 1000).toISOString() : null, passes };
    }
    readSatellitePasses() {
      return this.run("Leer pases SAT de la radio", () => this.readSatellitePassesRaw());
    }
    // Explicit clock sync (info operation with the host UTC time); plain reads never touch the clock.
    syncSatelliteClock() {
      return this.run("Sincronizar reloj SAT", async () => {
        const { clock } = await this.passTableExchange(0, 0, 0, new Uint8Array(), true);
        R.assert(clock > 0, "La radio no confirma el reloj de pases.");
        return { radioClock: new Date(clock * 1000).toISOString() };
      });
    }
    clearSatellitePasses() {
      return this.run("Borrar pases SAT de la radio", () => this.passTableExchange(1));
    }
    writeSatellitePasses(passes) {
      const selected = selectSatellitePasses(passes);
      const records = selected.map(encodeSatellitePass);
      return this.run("Cargar pases SAT en la radio", async () => {
        await this.passTableExchange(1);
        for (let index = 0; index < records.length; index += PASS.frameEntries) {
          const chunk = records.slice(index, index + PASS.frameEntries);
          const bytes = new Uint8Array(chunk.length * PASS.entryBytes);
          chunk.forEach((record, item) => bytes.set(record, item * PASS.entryBytes));
          await this.passTableExchange(2, index, chunk.length, bytes);
          this.progress((index + chunk.length) / records.length, "Escribiendo pases");
        }
        const committed = await this.passTableExchange(3, 0, records.length);
        R.assert(committed.count === records.length, "La radio no confirma el número de pases.");
        const checked = await this.readSatellitePassesRaw();
        R.assert(checked.passes.length === records.length &&
          checked.passes.every((pass, index) => R.equal(encodeSatellitePass(pass), records[index])),
        "Los pases releídos no coinciden con los enviados.");
        return checked;
      });
    }
    async readConfigurationRaw() {
      R.assert(/^F4HWN.*v[678]\./i.test(this.info?.firmware || ""), "La gestión de canales Beta solo admite F4HWN v6, v7 y v8.");
      const out = new Uint8Array(0xa180);
      for (let offset = 0; offset < out.length; offset += 128) {
        const length = Math.min(128, out.length - offset);
        const request = new Uint8Array(8);
        R.view(request).setUint16(0, offset, true);
        request[2] = length;
        R.view(request).setUint32(4, this.timestamp, true);
        const data = await this.exchange(0x051b, request);
        R.assert(data.length === length + 4 && R.view(data).getUint16(0, true) === offset &&
          data[2] === length, `Respuesta de configuración incorrecta en 0x${offset.toString(16)}.`);
        out.set(data.subarray(4), offset);
        this.progress((offset + length) / out.length, "Leyendo configuración Quansheng");
      }
      return out;
    }
    readConfiguration() {
      return this.run("Leer canales Quansheng", () => this.readConfigurationRaw());
    }
    async writeConfiguration(image, original, permit) {
      R.assertBackup(this, permit);
      image = R.bytes(image, 0xa180).slice();
      original = R.bytes(original, 0xa180).slice();
      await R.verifyBackup(this, permit);
      return this.run("Escribir canales Quansheng Beta", async () => {
        R.assert(R.equal(image.subarray(0x8800), original.subarray(0x8800)),
          "Solo se pueden modificar memorias, nombres y atributos; VFO y ajustes están protegidos.");
        R.assert(R.equal(await this.readConfigurationRaw(), original),
          "La configuración de la radio ha cambiado. Vuelve a leer antes de escribir.");
        const attributes = new Map();
        for (let channel = 0; channel < 1024; channel++) {
          const record = channel * 16;
          const name = 0x4000 + record;
          const attr = 0x8000 + channel * 2;
          if (R.equal(image.subarray(record, record + 16), original.subarray(record, record + 16)) &&
            R.equal(image.subarray(name, name + 16), original.subarray(name, name + 16)) &&
            R.equal(image.subarray(attr, attr + 2), original.subarray(attr, attr + 2))) continue;
          const block = attr & ~7;
          if (!attributes.has(block)) attributes.set(block, original.slice(block, block + 8));
          attributes.get(block)[attr - block] |= 7;
        }
        // Hide affected memories until their records and names are persisted.
        const writes = [];
        for (const [offset, bytes] of attributes) {
          if (!R.equal(bytes, original.subarray(offset, offset + 8))) writes.push({ offset, bytes });
        }
        for (let offset = 0; offset < 0x8000; offset += 8) {
          if (!R.equal(image.subarray(offset, offset + 8), original.subarray(offset, offset + 8))) {
            writes.push({ offset, bytes: image.slice(offset, offset + 8) });
          }
        }
        for (const [offset, bytes] of attributes) {
          if (!R.equal(bytes, image.subarray(offset, offset + 8))) writes.push({ offset, bytes: image.slice(offset, offset + 8) });
        }
        for (const [index, { offset, bytes }] of writes.entries()) {
          const request = new Uint8Array(16);
          R.view(request).setUint16(0, offset, true);
          request[2] = 8;
          R.view(request).setUint32(4, this.timestamp, true);
          request.set(bytes, 8);
          const response = await this.exchange(0x051d, request);
          R.assert(response.length === 2 && R.view(response).getUint16(0, true) === offset,
            `Escritura Quansheng rechazada en 0x${offset.toString(16)}.`);
          this.progress((index + 1) / writes.length, "Escribiendo memorias Quansheng Beta");
        }
        R.assert(R.equal(await this.readConfigurationRaw(), image),
          "La relectura Quansheng no coincide. Escritura parcial o rechazada; conserva el respaldo y no continúes.");
        return writes.length;
      });
    }
    async readCalibrationRaw() {
      const out = new Uint8Array(512);
      for (let offset = 0; offset < out.length; offset += 16) {
        const request = new Uint8Array(8);
        const v = R.view(request);
        v.setUint16(0, 0xb000 + offset, true);
        v.setUint16(2, 16, true);
        v.setUint32(4, this.timestamp, true);
        const data = await this.exchange(0x051b, request);
        R.assert(data.length === 20 && R.view(data).getUint16(0, true) === 0xb000 + offset && data[2] === 16, "Respuesta de calibración incorrecta.");
        out.set(data.subarray(4), offset);
        this.progress((offset + 16) / 512, "Leyendo calibración");
      }
      return out;
    }
    readCalibration() {
      return this.run("Leer calibración", () => this.readCalibrationRaw());
    }
    flashUnsupportedError(cause) {
      const error = new Error(FLASH_UNSUPPORTED_TEXT, cause ? { cause } : undefined);
      error.code = "FLASH_READ_UNSUPPORTED";
      return error;
    }
    // The first 0x0738 read of a session is the probe: a short, non-fatal timeout marks the firmware as
    // unsupported for the rest of the session so no later chunk waits for a full transport timeout.
    async readFlashBlockRaw(address, length) {
      R.assert(Number.isInteger(address) && address >= 0 && Number.isInteger(length) &&
        length > 0 && length <= 128 && address + length <= 0x200000, "Rango de lectura Flash inválido.");
      if (this.flashReadSupport === "unsupported") throw this.flashUnsupportedError();
      const probing = this.flashReadSupport === null;
      const request = new Uint8Array(10);
      const v = R.view(request);
      v.setUint32(0, address, true);
      v.setUint16(4, length, true);
      v.setUint32(6, this.timestamp, true);
      const retries = probing ? 0 : FLASH_CHUNK_RETRIES;
      for (let attempt = 0; ; attempt++) {
        let data;
        try { data = await this.exchange(0x0738, request, 0x0739, probing ? FLASH_PROBE_TIMEOUT_MS : this.flashChunkTimeoutMs, true); }
        catch (error) {
          if (probing && error.code === "READ_TIMEOUT" && !this.transport.error) {
            this.flashReadSupport = "unsupported";
            throw this.flashUnsupportedError(error);
          }
          if (!probing && !this.transport.error && isLostReply(error)) {
            if (attempt < retries) { await this.resyncFlashLink(attempt + 1); continue; }
            throw this.flashInterruptedError(address, retries, error);
          }
          const hint = probing
            ? "El firmware activo puede carecer de lectura física; leer canales con CHIRP no confirma esta capacidad. Comprueba una compilación compatible y la conexión USB."
            : "Comprueba la conexión USB.";
          throw new Error(`Lectura Flash 0x0738 en 0x${address.toString(16)} (${length} bytes): ${stripPeriods(error.message)}. ${hint} No se habilitará escritura.`, { cause: error });
        }
        // A late reply to an earlier request can arrive after a resync: ignore it and ask again.
        const stale = data.length !== length + 7 || R.view(data).getUint32(0, true) !== address ||
          R.view(data).getUint16(4, true) !== length;
        if (stale && attempt < retries) { await this.resyncFlashLink(attempt + 1); continue; }
        R.assert(!stale && data[6] === 0,
          `Lectura Flash 0x0738 rechazada en 0x${address.toString(16)}. Se requiere una compilación con lectura física de Flash externa.`);
        this.flashReadSupport = "supported";
        return data.slice(7);
      }
    }
    // Drains stale bytes and repeats the hello (same session timestamp) so the firmware answers the next request.
    async resyncFlashLink(attempt) {
      await new Promise(resolve => setTimeout(resolve, this.flashRetryDelayMs * attempt));
      try {
        this.transport.clear();
        const hello = new Uint8Array(4);
        R.view(hello).setUint32(0, this.timestamp, true);
        await this.exchange(0x0514, hello, 0x0515, 1500, true);
        this.transport.clear();
      } catch { /* best effort: the next chunk attempt reports a real link failure */ }
    }
    flashInterruptedError(address, retries, cause) {
      const error = new Error(`Lectura de Flash interrumpida en 0x${address.toString(16)} tras ${retries} reintentos (USB inestable). Reintenta la copia; la radio sigue conectada.`, { cause });
      error.code = "FLASH_READ_INTERRUPTED";
      error.address = address;
      error.recoverable = true;
      return error;
    }
    // Returns "supported" | "unsupported" without ever failing the session for a missing 0x0738.
    async probeFlashRead() {
      if (this.flashReadSupport) return this.flashReadSupport;
      if (this.info?.legacyReadOnly) return this.flashReadSupport = "unsupported";
      try { await this.readFlashBlockRaw(0, 128); }
      catch (error) {
        if (error.code === "FLASH_READ_UNSUPPORTED") return "unsupported";
        throw error;
      }
      return "supported";
    }
    async readFlashRaw(progress = () => {}) {
      this.progress(0, "Comprobando lectura física Flash y CRC con 128 bytes");
      const probe = await this.readFlashBlockRaw(0, 128);
      R.assert(await this.flashRangeCRCRaw(0, probe.length) === R.crc32(probe),
        "El CRC de la prueba de 128 bytes de Flash no coincide con la radio. No se habilitará escritura.");
      // An interrupted read keeps the verified chunks so "Reintentar copia" resumes at the failed address.
      const state = this.flashResume || (this.flashResume = { out: new Uint8Array(0x200000), address: 0, size: 128, good: 0 });
      const { out } = state;
      progress(state.address / out.length);
      while (state.address < out.length) {
        out.set(await this.readFlashChunk(state), state.address);
        state.address += 128;
        progress(state.address / out.length);
      }
      this.flashResume = null;
      return out;
    }
    // Reads one 128-byte block. When the reply to the full-size request keeps getting lost, the same block is
    // fetched in 64- and then 32-byte requests (one USB packet each); the size recovers after 64 clean blocks.
    async readFlashChunk(state) {
      const address = state.address;
      let failure;
      for (const size of FLASH_CHUNK_SIZES.filter(item => item <= state.size)) {
        try {
          const block = new Uint8Array(128);
          for (let offset = 0; offset < 128; offset += size) block.set(await this.readFlashBlockRaw(address + offset, size), offset);
          if (size !== state.size) { state.size = size; state.good = 0; }
          else if (size !== 128 && ++state.good >= 64) { state.size = 128; state.good = 0; }
          return block;
        } catch (error) {
          if (error.code !== "FLASH_READ_INTERRUPTED") throw error;
          failure = error;
          const next = FLASH_CHUNK_SIZES.find(item => item < size);
          if (next) this.progress(address / state.out.length, `Respuesta de Flash perdida: leyendo en bloques de ${next} bytes.`);
        }
      }
      throw failure;
    }
    async flashRangeCRCRaw(address, length) {
      R.assert(Number.isInteger(address) && Number.isInteger(length) && address >= 0 &&
        length > 0 && length <= 4096 && address + length <= 0x200000, "Rango CRC Flash inválido.");
      const request = new Uint8Array(12);
      const v = R.view(request);
      v.setUint32(0, address, true);
      v.setUint32(4, length, true);
      v.setUint32(8, this.timestamp, true);
      let response;
      try { response = await this.exchange(0x073e, request, 0x073f, 30000); }
      catch (error) {
        throw new Error(`CRC Flash 0x073e en 0x${address.toString(16)} (${length} bytes): ${stripPeriods(error.message)}. El firmware activo puede carecer de CRC de lectura física. Comprueba una compilación compatible y la conexión USB. No se habilitará escritura.`, { cause: error });
      }
      R.assert(response.length === 13 && R.view(response).getUint32(0, true) === address &&
        R.view(response).getUint32(4, true) === length && response[12] === 0,
      `CRC Flash 0x073e rechazado en 0x${address.toString(16)}. Se requiere una compilación con CRC de lectura física.`);
      return R.view(response).getUint32(8, true);
    }
    async verifyFlashRaw(flash) {
      flash = R.bytes(flash, 0x200000);
      for (let address = 0; address < flash.length; address += 4096) {
        const checksum = await this.flashRangeCRCRaw(address, 4096);
        R.assert(checksum === R.crc32(flash.subarray(address, address + 4096)),
          `El CRC de la Flash leída no coincide con la radio. Sector 0x${address.toString(16)}. No se habilitará escritura.`);
        this.progress((address + 4096) / flash.length, "Verificando CRC-32 de los 512 sectores Flash en la radio");
      }
      return R.crc32(flash);
    }
    async backup(emit) {
      return this.run("Respaldo automático", async () => {
        await this.identify();
        const calibration = await this.readCalibrationRaw();
        await emit("calibration", calibration, { address: 0xb000, contains: "Calibración específica de esta unidad" });
        if (this.info.legacyReadOnly) {
          const configuration = await this.readConfigurationRaw();
          await emit("configuration", configuration, { address: 0, contains: "Configuración lógica del banco activo; NO es una copia de toda la Flash" });
          return { complete: false, scope: "Solo lectura: F4HWN v6.0 no admite el respaldo Flash completo requerido. Calibración y configuración guardadas; escritura bloqueada. Se requiere una compilación compatible con lectura física de Flash externa y CRC." };
        }
        this.progress(0, "Flash externa 2 MiB: puede tardar 10-20 minutos a 38400 baudios. No desconectes.");
        let flash;
        try { flash = await this.readFlashRaw(value => this.progress(value, "Leyendo Flash externa completa (2 MiB)")); }
        catch (error) {
          if (error.code !== "FLASH_READ_UNSUPPORTED") throw error;
          const configuration = await this.readConfigurationRaw();
          await emit("configuration", configuration, { address: 0, contains: "Configuración lógica del banco activo; NO es una copia de toda la Flash" });
          return { complete: false, flashReadUnsupported: true, scope: FLASH_UNSUPPORTED_SCOPE };
        }
        const verifiedCRC32 = await this.verifyFlashRaw(flash);
        await emit("external-flash", flash, { address: 0, verifiedCRC32, contains: "Flash externa completa, configuraciones, Main, slots, apps y logs" });
        R.assert(R.equal(calibration, flash.subarray(0x10000, 0x10200)), "La calibración no coincide con la Flash física. Respaldo bloqueado.");
        const { image, header } = baseFromFlash(flash);
        await emit("base-firmware", image, { address: 0x08002800, contains: "Aplicación Main completa; NO incluye bootloader interno", header });
        return { complete: true, scope: "Calibración + Flash externa 2 MiB + aplicación Main validada por CRC. Bootloader interno no accesible." };
      });
    }
    async infoRaw(slot) {
      R.assert(Number.isInteger(slot) && slot >= 0 && slot <= 4, "Slot inválido.");
      // Read-only query: Studio retries it once after 180 ms before reporting a failure (index.html:2073-2090).
      let data;
      for (let attempt = 0; ; attempt++) {
        try { data = await this.exchange(0x0720, Uint8Array.of(slot), 0x0721, 3000, true); break; }
        catch (error) {
          if (attempt >= 1 || this.transport.error || !isLostReply(error)) throw error;
          await this.pause(this.slotInfoRetryDelayMs);
          this.transport.clear();
        }
      }
      R.assert(data.length === 66 && data[0] === slot, "Respuesta de slot incorrecta.");
      return { slot, status: data[1], ...slotHeader(data.slice(2)) };
    }
    listSlots() {
      return this.run("Consultar slots", async () => {
        const slots = [];
        for (let slot = 0; slot <= 4; slot++) slots.push(await this.infoRaw(slot));
        return slots;
      });
    }
    async validateRaw(slot) {
      const data = await this.exchange(0x0726, Uint8Array.of(slot), 0x0727, 25000);
      R.assert(data.length === 6 && data[4] === slot && data[5] === 0, `Slot ${slot}: verificación rechazada (estado ${data[5]}).`);
      return R.view(data).getUint32(0, true);
    }
    validateSlot(slot) {
      return this.run("Verificar CRC del slot", () => this.validateRaw(slot));
    }
    async slotMutation(type, slot, data) {
      const retryable = type === 0x0724 || type === 0x0734;
      for (let attempt = 0; ; attempt++) {
        try {
          const response = await this.exchange(type, data, type + 1,
            [0x0722, 0x0728, 0x0732].includes(type) ? 35000 : retryable ? SLOT_WRITE_TIMEOUT_MS : 5000, retryable);
          R.assert(response.length === 2 && response[0] === slot && response[1] === 0, `Operación de slot rechazada: ${response[1]}.`);
          return;
        } catch (error) {
          // Only identical NOR writes are idempotent; never retry erase/reset.
          if (!retryable || !isLostReply(error) || this.transport.error || attempt >= 4) throw error;
          this.progress(0, `Respuesta perdida: reintentando bloque idéntico (${attempt + 1}/4).`);
          // Studio waits 80 ms (index.html:2124); draining afterwards keeps a late ACK from answering the next block.
          await this.pause(this.slotRetryDelayMs);
          this.transport.clear();
        }
      }
    }
    authSlot(slot) {
      R.assert(Number.isInteger(slot) && slot >= 1 && slot <= 4, "Main está protegido: solo se pueden modificar slots 1-4.");
      const data = new Uint8Array(6);
      data[0] = slot;
      R.view(data).setUint32(2, this.timestamp, true);
      return data;
    }
    async eraseSlot(slot, permit) {
      R.assertBackup(this, permit);
      const data = this.authSlot(slot);
      await R.verifyBackup(this, permit);
      return this.run("Borrar firmware de slot", () => this.slotMutation(0x0722, slot, data));
    }
    async resetBank(slot, permit) {
      R.assertBackup(this, permit);
      const data = this.authSlot(slot);
      await R.verifyBackup(this, permit);
      return this.run("Restablecer banco de configuración", () => this.slotMutation(0x0728, slot, data));
    }
    async writeSlot(slot, image, name, permit) {
      R.assertSlotReplacement(this, permit);
      this.authSlot(slot);
      image = R.bytes(image).slice();
      const { version } = inspectSlotImage(image);
      R.assert(/^[\x20-\x7e]{1,15}$/.test(name), "Nombre de slot: 1-15 caracteres ASCII.");
      await R.verifySlotReplacement(this, permit, slot, image, name);
      return this.run("Instalar firmware en slot", () => this.writeSlotImage(slot, image, name, version));
    }
    // Body of writeSlot without run(), so the v7 package flow can chain the asset zone in one operation.
    async writeSlotImage(slot, image, name, version) {
      {
        const checksum = R.crc32(image);
        await this.slotMutation(0x0722, slot, this.authSlot(slot));
        const chunk = async (offset, source) => {
          const data = new Uint8Array(12 + source.length);
          data[0] = slot;
          const dv = R.view(data);
          dv.setUint32(2, offset, true);
          dv.setUint16(6, source.length, true);
          dv.setUint32(8, this.timestamp, true);
          data.set(source, 12);
          await this.slotMutation(0x0724, slot, data);
        };
        for (let position = 0; position < image.length; position += 128) {
          await chunk(0x1000 + position, image.subarray(position, position + 128));
          this.progress((position + Math.min(128, image.length - position)) / image.length, "Escribiendo imagen externa");
        }
        const header = new Uint8Array(64);
        const hv = R.view(header);
        hv.setUint32(0, 0x31424d46, true);
        hv.setUint16(4, 1, true);
        hv.setUint16(6, 1, true);
        hv.setUint32(8, image.length, true);
        hv.setUint32(12, checksum, true);
        header.set(new TextEncoder().encode(name), 16);
        header.set(new TextEncoder().encode(`v${version}`.slice(0, 15)), 32);
        await chunk(0, header);
        this.progress(1, "Verificando CRC en la radio");
        R.assert(await this.validateRaw(slot) === checksum, "CRC de la imagen escrita distinto al original.");
        // Studio also re-reads the slot header after the CRC check (index.html:2133-2134).
        const written = await this.infoRaw(slot);
        R.assert(written.status === 0 && written.magic === 0x31424d46 && written.size === image.length && written.crc === checksum,
          "CRC verificado, pero el slot no informa una cabecera válida. No arranques el slot sin comprobarlo.");
      }
    }
    // F4HWN v8 stores apps in a page pool with its own header version: the fixed-slot commands below would damage it.
    assertFixedAppSlots() {
      R.assert(!/F4HWN.*v(?:[89]|\d{2,})\./i.test(this.info?.firmware || ""),
        "F4HWN v8 guarda las apps en otro formato y no acepta las de v6/v7. Instala las apps de v8 con UV Studio.");
    }
    async appInfoRaw(slot) {
      this.assertFixedAppSlots();
      const data = await this.exchange(0x0730, Uint8Array.of(slot), 0x0731, 3000);
      R.assert(data.length === 66 && data[0] === slot, "Respuesta de hueco de app incorrecta.");
      return { slot, status: data[1], statusText: APP_STATUS[data[1]] || `Error ${data[1]}`, ...appHeader(data.slice(2)) };
    }
    listApps() {
      return this.run("Consultar apps", async () => {
        const apps = [];
        // Labs v6.0-6.2 has 16 app slots and v6.3 has 48: probe until the firmware says "out of range".
        for (let slot = 0; slot < 64; slot++) {
          let info;
          try { info = await this.appInfoRaw(slot); }
          catch (error) { R.assert(slot > 0, "Este firmware no admite apps: arranca la edición Labs."); throw error; }
          if (info.status === 1) break;
          apps.push(info);
        }
        return apps;
      });
    }
    authApp(slot) {
      this.assertFixedAppSlots();
      R.assert(Number.isInteger(slot) && slot >= 0 && slot < 64, "Hueco de app inválido.");
      const data = new Uint8Array(6);
      data[0] = slot;
      R.view(data).setUint32(2, this.timestamp, true);
      return data;
    }
    async readApp(slot) {
      this.authApp(slot);
      return this.run("Exportar app", async () => {
        const info = await this.appInfoRaw(slot);
        R.assert([0, 3, 9].includes(info.status), "La app no está completa o el hueco está vacío.");
        R.assert(info.codeSize > 0 && info.codeSize <= APP.codeMax && info.assetSize <= APP.assetMax,
          "Tamaño de app fuera de límites.");
        const result = new Uint8Array(64 + info.codeSize + info.assetSize);
        result.set(await this.readFlashBlockRaw(APP.base + slot * APP.stride, 64));
        let done = 64;
        for (const [offset, size] of [[APP.codeOffset, info.codeSize], [APP.assetOffset, info.assetSize]]) {
          for (let position = 0; position < size; position += 128) {
            const count = Math.min(128, size - position);
            result.set(await this.readFlashBlockRaw(APP.base + slot * APP.stride + offset + position, count), done);
            done += count;
          }
        }
        parseApp(result);
        return result;
      });
    }
    async moveApp(source, destination, permit, acknowledgement) {
      R.assertBackup(this, permit);
      this.authApp(source);
      this.authApp(destination);
      R.assert(source !== destination && acknowledgement === `MOVER APP ${source + 1} A ${destination + 1}`,
        "Confirma el movimiento entre dos huecos distintos.");
      await R.verifyBackup(this, permit);
      const apps = await this.listApps();
      R.assert(apps.some(app => app.slot === destination && app.status === 2),
        "El destino debe ser un hueco vacío; no se reemplaza otra app.");
      const bytes = await this.readApp(source);
      const installed = await this.installApp(destination, bytes, permit);
      R.assert(R.equal(await this.readApp(destination), bytes), "Destino distinto al origen; no se borra la app original.");
      await this.deleteApp(source, permit);
      const remaining = await this.listApps();
      R.assert(remaining.find(app => app.slot === source)?.status === 2,
        "El origen no aparece vacío; la copia de destino se conserva. Consulta las apps.");
      return installed;
    }
    async deleteAllApps(permit, acknowledgement) {
      R.assertBackup(this, permit);
      R.assert(acknowledgement === "BORRAR TODAS LAS APPS", "Confirma el borrado global de apps.");
      await R.verifyBackup(this, permit);
      const apps = await this.listApps();
      R.assert(apps.length > 0 && apps.every(app => app.status !== 1), "No hay inventario de apps válido.");
      let deleted = 0;
      for (const app of apps) {
        if (app.status === 2) continue;
        await this.deleteApp(app.slot, permit);
        deleted++;
        this.progress(deleted / apps.length, `Borrando apps: ${deleted}`);
      }
      R.assert((await this.listApps()).every(app => app.status === 2),
        "Quedan apps tras el borrado global. Conserva el respaldo y consulta los huecos.");
      return { deleted };
    }
    async deleteApp(slot, permit) {
      R.assertBackup(this, permit);
      const data = this.authApp(slot);
      await R.verifyBackup(this, permit);
      return this.run("Borrar app", () => this.slotMutation(0x0732, slot, data));
    }
    async installApp(slot, bytes, permit) {
      R.assertBackup(this, permit);
      const app = parseApp(bytes);
      this.authApp(slot);
      await R.verifyBackup(this, permit);
      return this.run(`Instalar app ${app.header.name}`, async () => {
        await this.slotMutation(0x0732, slot, this.authApp(slot));
        const total = app.code.length + app.assets.length;
        let done = 0;
        const write = async (offset, source) => {
          const data = new Uint8Array(12 + source.length);
          data[0] = slot;
          const dv = R.view(data);
          dv.setUint32(2, offset, true);
          dv.setUint16(6, source.length, true);
          dv.setUint32(8, this.timestamp, true);
          data.set(source, 12);
          await this.slotMutation(0x0734, slot, data);
          const saved = await this.readFlashBlockRaw(APP.base + slot * APP.stride + offset, source.length);
          R.assert(R.equal(saved, source), `La app escrita difiere del archivo en 0x${offset.toString(16)}.`);
        };
        for (const [part, base] of [[app.code, APP.codeOffset], [app.assets, APP.assetOffset]]) {
          for (let position = 0; position < part.length; position += 128) {
            const chunk = part.subarray(position, position + 128);
            await write(base + position, chunk);
            done += chunk.length;
            this.progress(done / total, "Escribiendo app");
          }
        }
        // Header last: it carries the "complete" flag, so an interrupted install never validates.
        await write(0, app.headerBytes);
        const data = await this.exchange(0x0736, Uint8Array.of(slot), 0x0737, 20000);
        R.assert(data.length === 2 && data[0] === slot, "Respuesta de verificación de app incorrecta.");
        R.assert([0, 3, 9].includes(data[1]), `La app no se verificó: ${APP_STATUS[data[1]] || data[1]}.`);
        return { ...app.header, status: data[1], statusText: APP_STATUS[data[1]] };
      });
    }
  }
  Object.assign(R, { QuanshengConnector, inspectSpectrumPresets, encodeSatellitePass, decodeSatellitePass,
    selectSatellitePasses, SATELLITE_PASS_TABLE: PASS, quanshengPacket: packet, decodeQuanshengPacket: decodePacket, quanshengBaseFromFlash: baseFromFlash, crc16, parseQuanshengApp: parseApp, QUANSHENG_APP_STATUS: APP_STATUS, inspectQuanshengSlotImage: inspectSlotImage,
    QUANSHENG_FLASH_UNSUPPORTED_TEXT: FLASH_UNSUPPORTED_TEXT });
  if (typeof module !== "undefined") module.exports = R;
})(globalThis);
