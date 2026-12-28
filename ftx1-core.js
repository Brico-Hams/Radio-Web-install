(function (root) {
  "use strict";
  const R = root.RadioWorkspace;
  const MODES = Object.freeze({ 1: "LSB", 2: "USB", 3: "CW-U", 4: "FM", 5: "AM", 6: "RTTY-L", 7: "CW-L", 8: "DATA-L",
    9: "RTTY-U", A: "DATA-FM", B: "FM-N", C: "DATA-U", D: "AM-N", E: "PSK", F: "DATA-FM-N", H: "C4FM-DN", I: "C4FM-VW" });
  // The manual marks these codes "-"; a real FTX-1 answers mode "0" for a memory, so reads keep them but writes refuse them.
  const UNDOCUMENTED_MODES = Object.freeze({ 0: "- (sin documentar)", G: "- (sin documentar)", J: "- (sin documentar)" });
  const modeLabel = code => MODES[code] || UNDOCUMENTED_MODES[code] || code;
  const TONE_MODES =Object.freeze({ 0: "OFF", 1: "CTCSS ENC/DEC", 2: "CTCSS ENC", 3: "DCS", 4: "PR FREQ", 5: "REV TONE" });
  const SHIFTS = Object.freeze({ 0: "Simplex", 1: "Plus shift", 2: "Minus shift" });
  const MIN_CHANNEL = 1;
  const MAX_CHANNEL = 999;
  const MIN_HZ = 30000;
  const MAX_HZ = 470000000;
  const MAX_CLAR = 9990;
  const ID_ANSWER = "ID0840;";
  const MEMORY_ANSWER = /^MR(\d{5})(\d{9})([+-])(\d{4})([01])([01])([0-9A-I])([0-5])([0-5])00([0-2]);$/;
  const TAG_ANSWER = /^MT(\d{5})([\x20-\x7e]{12});$/;
  const MENU_ANSWER = /^EX(\d{2})(\d{2})(\d{2})([\x20-\x7e]*);$/;
  const pad = (value, length) => String(value).padStart(length, "0");
  const menuKey = item => `${item.p1}${item.p2}${item.p3}`;
  const menuItems = () => R.FTX1_MENU || [];
  const itemByKey = key => menuItems().find(item => menuKey(item) === key);

  function checkChannel(channel) {
    R.assert(Number.isInteger(channel) && channel >= MIN_CHANNEL && channel <= MAX_CHANNEL, "Canal fuera de rango 1-999.");
    return channel;
  }
  function checkName(name) {
    R.assert(typeof name === "string" && /^[\x20-\x7e]{0,12}$/.test(name) && !name.includes(";"),
      "Nombre no válido: máximo 12 caracteres ASCII imprimibles, sin punto y coma.");
    return name.trimEnd();
  }
  function normalizeMemory(input, forWrite = true) {
    R.assert(input && typeof input === "object", "Memoria no válida.");
    const channel = checkChannel(input.channel);
    R.assert(Number.isInteger(input.frequencyHz) && input.frequencyHz >= MIN_HZ && input.frequencyHz <= MAX_HZ,
      "Frecuencia fuera de 30000 Hz - 470000000 Hz.");
    R.assert(input.clarDirection === "+" || input.clarDirection === "-", "Dirección de clarificador no válida.");
    R.assert(Number.isInteger(input.clarOffsetHz) && input.clarOffsetHz >= 0 && input.clarOffsetHz <= MAX_CLAR,
      "Offset de clarificador fuera de 0-9990 Hz.");
    R.assert(typeof input.rxClar === "boolean" && typeof input.txClar === "boolean", "Estado de clarificador no válido.");
    R.assert(typeof input.mode === "string" && (Object.hasOwn(MODES, input.mode) ||
      !forWrite && Object.hasOwn(UNDOCUMENTED_MODES, input.mode)),
    forWrite && Object.hasOwn(UNDOCUMENTED_MODES, input.mode)
      ? `Canal ${input.channel}: modo sin documentar en el manual; elige un modo antes de escribir.`
      : "Modo no admitido por el FTX-1.");
    const channelType = input.channelType === undefined ? "1" : input.channelType;
    R.assert(typeof channelType === "string" && /^[0-5]$/.test(channelType), "Tipo de canal no válido.");
    R.assert(typeof input.toneMode === "string" && Object.hasOwn(TONE_MODES, input.toneMode), "Modo de tono no válido.");
    R.assert(typeof input.shift === "string" && Object.hasOwn(SHIFTS, input.shift), "Desplazamiento no válido.");
    return { channel, frequencyHz: input.frequencyHz, clarDirection: input.clarDirection,
      clarOffsetHz: input.clarOffsetHz, rxClar: input.rxClar, txClar: input.txClar, mode: input.mode,
      channelType, toneMode: input.toneMode, shift: input.shift };
  }
  function parseMemory(answer) {
    if (answer === "?;") return null;
    const match = MEMORY_ANSWER.exec(String(answer));
    R.assert(match, "Respuesta MR no válida.");
    return normalizeMemory({ channel: Number(match[1]), frequencyHz: Number(match[2]), clarDirection: match[3],
      clarOffsetHz: Number(match[4]), rxClar: match[5] === "1", txClar: match[6] === "1", mode: match[7],
      channelType: match[8], toneMode: match[9], shift: match[10] }, false);
  }
  function memoryWriteCommand(memory) {
    const m = normalizeMemory(memory);
    return `MW${pad(m.channel, 5)}${pad(m.frequencyHz, 9)}${m.clarDirection}${pad(m.clarOffsetHz, 4)}` +
      `${m.rxClar ? 1 : 0}${m.txClar ? 1 : 0}${m.mode}${m.channelType}${m.toneMode}00${m.shift};`;
  }
  function parseTag(answer, channel) {
    if (answer === "?;") return "";
    const match = TAG_ANSWER.exec(String(answer));
    R.assert(match, "Respuesta MT no válida.");
    R.assert(Number(match[1]) === checkChannel(channel), "Respuesta MT de otro canal.");
    return match[2].trimEnd();
  }
  function tagWriteCommand(channel, name) {
    return `MT${pad(checkChannel(channel), 5)}${checkName(name).padEnd(12, " ")};`;
  }
  const memoryReadCommand = channel => `MR${pad(checkChannel(channel), 5)};`;
  const tagReadCommand = channel => `MT${pad(checkChannel(channel), 5)};`;

  const menuReadCommand = item => `EX${item.p1}${item.p2}${item.p3};`;
  function parseMenuAnswer(item, answer) {
    if (answer === "?;") return null;
    const match = MENU_ANSWER.exec(String(answer));
    R.assert(match && match[1] === item.p1 && match[2] === item.p2 && match[3] === item.p3, "Respuesta EX no válida.");
    return match[4];
  }
  // Shape check shared by reads, writes and backup restore; it does not forbid read-only items.
  // The length the radio answers wins over the manual: a real FTX-1 returns DCS CODE with 3 digits, not 2.
  function checkMenuValue(item, value, previous) {
    R.assert(typeof value === "string", "Valor de menú no válido.");
    const read = typeof previous === "string" && previous.length > 0 ? previous.length : null;
    const length = item.kind === "text" ? Math.max(item.digits ?? 0, read ?? 0) || null : read ?? item.digits;
    R.assert(length !== null && length > 0, "Longitud de valor de menú desconocida.");
    let result = value;
    if (item.kind === "text") {
      R.assert(/^[\x20-\x7e]*$/.test(value) && !value.includes(";"), "Texto de menú no válido (ASCII imprimible).");
      R.assert(value.length <= length, "Valor de menú con longitud incorrecta.");
      result = value.padEnd(length, " ");
    } else {
      R.assert(value.length === length, "Valor de menú con longitud incorrecta.");
      if (item.kind === "signed") R.assert(/^[+-]\d+$/.test(value), "Valor con signo de menú no válido.");
      else R.assert(/^\d+$/.test(value), "Valor numérico de menú no válido.");
    }
    if (item.options) R.assert(item.options.some(([option]) => option === result), "Valor de menú fuera de las opciones.");
    return result;
  }
  function validateMenuValue(item, value, previous) {
    R.assert(item && !item.readOnly, "Elemento de menú de solo lectura: no se escribe.");
    return checkMenuValue(item, value, previous);
  }
  function menuWriteCommand(item, value, previous) {
    return `EX${item.p1}${item.p2}${item.p3}${validateMenuValue(item, value, previous)};`;
  }

  // Remote control (FTX-1 CAT manual 2508-C). Receive-side controls only: nothing here keys the transmitter.
  const AGC_SET = Object.freeze({ 0: "OFF", 1: "FAST", 2: "MID", 3: "SLOW", 4: "AUTO" });
  const AGC_READ = Object.freeze({ 0: "OFF", 1: "FAST", 2: "MID", 3: "SLOW", 4: "AUTO-FAST", 5: "AUTO-MID", 6: "AUTO-SLOW" });
  const PREAMP_BANDS = Object.freeze({ 0: "HF/50", 1: "VHF", 2: "UHF" });
  const PREAMP_HF = Object.freeze({ 0: "IPO", 1: "AMP1", 2: "AMP2" });
  const POWER_RANGES = Object.freeze({ 1: { name: "FTX-1", min: 5, max: 10 }, 2: { name: "SPA-1", min: 5, max: 100 } });
  const METER_NAMES = Object.freeze({ 1: "smeterMain", 2: "smeterSub", 3: "comp", 4: "alc", 5: "po", 6: "swr", 7: "idd", 8: "vdd" });
  const LEVEL_CODES = Object.freeze(["AG", "RG", "SQ"]);
  const checkSide = side => {
    R.assert(side === 0 || side === 1, "Lado no válido: 0 = MAIN, 1 = SUB.");
    return side;
  };
  function checkInt(value, min, max, message) {
    R.assert(Number.isInteger(value) && value >= min && value <= max, message);
    return value;
  }
  const checkLevel = value => checkInt(value, 0, 255, "Nivel fuera de rango 0-255.");
  function answerOf(code, answer, pattern) {
    const match = new RegExp(`^${code}${pattern};$`).exec(String(answer));
    R.assert(match, `Respuesta ${code} no válida.`);
    return match;
  }
  function meterReadCommand(p1) {
    return `RM${checkInt(p1, 1, 8, "Medidor RM fuera de rango 1-8.")};`;
  }
  function parseMeter(answer, p1) {
    const match = answerOf("RM", answer, "([1-8])(\\d{3})(\\d{3})");
    R.assert(Number(match[1]) === checkInt(p1, 1, 8, "Medidor RM fuera de rango 1-8."), "Respuesta RM de otro medidor.");
    // The TX meters (3-8) answer MAIN then SUB and the side that is not transmitting reads 0, so the higher one counts
    // (reported by EA4IXR, Bitacora 26 valorRm, GPL-3.0; rigplane RM{type}{main}{sub}).
    return checkLevel(p1 >= 3 ? Math.max(Number(match[2]), Number(match[3])) : Number(match[2]));
  }
  // RM1/RM2 instead of SM0/SM1: a real FTX-1 answers SM1; as "SM0nnn;" or not at all (docs/FTX1-KNOWLEDGE.md, SM row).
  const smeterReadCommand = side => meterReadCommand(checkSide(side) + 1);
  const parseSmeter = (answer, side) => parseMeter(answer, checkSide(side) + 1);
  // FTX-1 CAT Operation Reference Manual 2508-C "TX" (p.25): read TX; answers TX0 = RX, TX1 = CAT TX, TX2 = radio TX (still transmitting).
  // Real bench answer (read only, RX): "TX0;". Only reads are built here: nothing in this file keys the transmitter.
  const txReadCommand = () => "TX;";
  function parseTxState(answer) {
    const match = answerOf("TX", answer, "([012])");
    return match[1] !== "0";
  }
  function checkLevelCode(code) {
    R.assert(LEVEL_CODES.includes(code), "Control de nivel no válido (AG, RG, SQ).");
    return code;
  }
  const levelReadCommand = (code, side) => `${checkLevelCode(code)}${checkSide(side)};`;
  const levelWriteCommand = (code, side, value) => `${checkLevelCode(code)}${checkSide(side)}${pad(checkLevel(value), 3)};`;
  function parseLevel(code, answer, side) {
    const match = answerOf(checkLevelCode(code), answer, "([01])(\\d{3})");
    R.assert(Number(match[1]) === checkSide(side), `Respuesta ${code} de otro lado.`);
    return checkLevel(Number(match[2]));
  }
  const checkWidth = index => checkInt(index, 0, 23, "Índice de ancho fuera de rango 00-23 (Tabla 5 del manual).");
  const widthReadCommand = side => `SH${checkSide(side)};`;
  const widthWriteCommand = (side, index) => `SH${checkSide(side)}0${pad(checkWidth(index), 2)};`;
  function parseWidth(answer, side) {
    const match = answerOf("SH", answer, "([01])0(\\d{2})");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta SH de otro lado.");
    return checkWidth(Number(match[2]));
  }
  const checkShift = hz => {
    checkInt(hz, -1200, 1200, "Desplazamiento IF fuera de -1200..+1200 Hz.");
    R.assert(hz % 20 === 0, "Desplazamiento IF: pasos de 20 Hz.");
    return hz;
  };
  const ifShiftReadCommand = side => `IS${checkSide(side)};`;
  const ifShiftWriteCommand = (side, hz) => `IS${checkSide(side)}0${checkShift(hz) < 0 ? "-" : "+"}${pad(Math.abs(hz), 4)};`;
  function parseIfShift(answer, side) {
    const match = answerOf("IS", answer, "([01])0([+-])(\\d{4})");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta IS de otro lado.");
    return checkShift(Number(match[3]) * (match[2] === "-" ? -1 : 1) || 0);
  }
  const agcReadCommand = side => `GT${checkSide(side)};`;
  function agcWriteCommand(side, mode) {
    return `GT${checkSide(side)}${checkInt(mode, 0, 4, "AGC fuera de rango 0-4.")};`;
  }
  function parseAgc(answer, side) {
    const match = answerOf("GT", answer, "([01])([0-6])");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta GT de otro lado.");
    return Number(match[2]);
  }
  const checkBand = band => checkInt(band, 0, 2, "Banda de pre-amplificador no válida: 0 HF/50, 1 VHF, 2 UHF.");
  const checkPreamp = (band, value) => checkInt(value, 0, checkBand(band) === 0 ? 2 : 1,
    band === 0 ? "Pre-amplificador HF/50: 0 IPO, 1 AMP1, 2 AMP2." : "Pre-amplificador VHF/UHF: 0 OFF, 1 ON.");
  const preampReadCommand = band => `PA${checkBand(band)};`;
  const preampWriteCommand = (band, value) => `PA${checkBand(band)}${checkPreamp(band, value)};`;
  function parsePreamp(answer, band) {
    const match = answerOf("PA", answer, "([0-2])([0-2])");
    R.assert(Number(match[1]) === checkBand(band), "Respuesta PA de otra banda.");
    return checkPreamp(band, Number(match[2]));
  }
  const attReadCommand = () => "RA0;";
  const attWriteCommand = on => {
    R.assert(typeof on === "boolean", "Atenuador no válido.");
    return `RA0${on ? 1 : 0};`;
  };
  const parseAtt = answer => answerOf("RA", answer, "0([01])")[1] === "1";
  const powerReadCommand = () => "PC;";
  function checkPower(head, watts) {
    const range = POWER_RANGES[head];
    R.assert(range, "Cabezal de potencia desconocido: 1 FTX-1, 2 SPA-1.");
    R.assert(Number.isInteger(watts) && watts >= range.min && watts <= range.max,
      `Potencia fuera de ${range.min}-${range.max} W para ${range.name}.`);
    return watts;
  }
  const powerWriteCommand = (head, watts) => `PC${head}${pad(checkPower(head, watts), 3)};`;
  function parsePower(answer) {
    const match = answerOf("PC", answer, "([12])(\\d{3})");
    const head = Number(match[1]);
    return { head, watts: checkPower(head, Number(match[2])), min: POWER_RANGES[head].min, max: POWER_RANGES[head].max };
  }

  // NL, RL, BC, BP, NA, CF, KS, LK, ST and MD follow the FTX-1 CAT manual 2508-C (and the matching commands in
  // third_party/ftx1: gnfrazier-ftxcat, git-jcw-FTX-1-WebUI, ew1abz-yaesu-ftx-1-control). None of them keys the transmitter.
  const checkFlag = on => {
    R.assert(typeof on === "boolean", "Valor ON/OFF no válido.");
    return on ? 1 : 0;
  };
  const SIDE_FLAG_CODES = Object.freeze(["BC", "NA"]);
  function checkFlagCode(code) {
    R.assert(SIDE_FLAG_CODES.includes(code), "Control ON/OFF no válido (BC, NA).");
    return code;
  }
  const sideFlagReadCommand = (code, side) => `${checkFlagCode(code)}${checkSide(side)};`;
  const sideFlagWriteCommand = (code, side, on) => `${checkFlagCode(code)}${checkSide(side)}${checkFlag(on)};`;
  function parseSideFlag(code, answer, side) {
    const match = answerOf(checkFlagCode(code), answer, "([01])([01])");
    R.assert(Number(match[1]) === checkSide(side), `Respuesta ${code} de otro lado.`);
    return match[2] === "1";
  }
  const checkNb = level => checkInt(level, 0, 10, "Nivel NB fuera de rango 0-10 (0 = OFF).");
  const nbReadCommand = side => `NL${checkSide(side)};`;
  const nbWriteCommand = (side, level) => `NL${checkSide(side)}${pad(checkNb(level), 3)};`;
  function parseNb(answer, side) {
    const match = answerOf("NL", answer, "([01])(\\d{3})");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta NL de otro lado.");
    return checkNb(Number(match[2]));
  }
  const checkDnr = level => checkInt(level, 0, 10, "Nivel DNR fuera de rango 0-10 (0 = OFF).");
  const dnrReadCommand = side => `RL${checkSide(side)};`;
  const dnrWriteCommand = (side, level) => `RL${checkSide(side)}${pad(checkDnr(level), 2)};`;
  function parseDnr(answer, side) {
    const match = answerOf("RL", answer, "([01])(\\d{2})");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta RL de otro lado.");
    return checkDnr(Number(match[2]));
  }
  const checkNotchHz = hz => {
    checkInt(hz, 10, 3200, "Frecuencia del notch fuera de 10-3200 Hz.");
    R.assert(hz % 10 === 0, "Frecuencia del notch: pasos de 10 Hz.");
    return hz;
  };
  const notchOnReadCommand = side => `BP${checkSide(side)}0;`;
  const notchOnWriteCommand = (side, on) => `BP${checkSide(side)}0${pad(checkFlag(on), 3)};`;
  const notchHzReadCommand = side => `BP${checkSide(side)}1;`;
  const notchHzWriteCommand = (side, hz) => `BP${checkSide(side)}1${pad(checkNotchHz(hz) / 10, 3)};`;
  // The radio answers a non-numeric value (BP01F35;) when the mode has no manual notch (FM): null = unavailable.
  function parseNotch(answer, side, p2) {
    const match = answerOf("BP", answer, "([01])([01])([0-9A-Za-z]{3})");
    R.assert(Number(match[1]) === checkSide(side) && Number(match[2]) === p2, "Respuesta BP de otro lado o ajuste.");
    if (!/^\d{3}$/.test(match[3])) return null;
    if (p2 === 1) return checkNotchHz(Number(match[3]) * 10);
    R.assert(match[3] === "000" || match[3] === "001", "Respuesta BP no válida.");
    return match[3] === "001";
  }
  const parseNotchOn = (answer, side) => parseNotch(answer, side, 0);
  const parseNotchHz = (answer, side) => parseNotch(answer, side, 1);
  // CF P1 0 0 rx tx 000 sets the clarifier on/off (the app drives RX clarifier and clears TX); CF P1 0 1 +/-nnnn its offset.
  const clarReadCommand = side => `CF${checkSide(side)}00;`;
  const clarWriteCommand = (side, on) => `CF${checkSide(side)}00${checkFlag(on)}0000;`;
  function parseClar(answer, side) {
    const match = answerOf("CF", answer, "([01])00([01])([01])000");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta CF de otro lado.");
    return { rx: match[2] === "1", tx: match[3] === "1" };
  }
  const checkClarHz = hz => checkInt(hz, -9999, 9999, "Offset del clarificador fuera de -9999..+9999 Hz.");
  const clarHzReadCommand = side => `CF${checkSide(side)}01;`;
  const clarHzWriteCommand = (side, hz) => `CF${checkSide(side)}01${checkClarHz(hz) < 0 ? "-" : "+"}${pad(Math.abs(hz), 4)};`;
  function parseClarHz(answer, side) {
    const match = answerOf("CF", answer, "([01])01([+-])(\\d{4})");
    R.assert(Number(match[1]) === checkSide(side), "Respuesta CF de otro lado.");
    return checkClarHz(Number(match[3]) * (match[2] === "-" ? -1 : 1) || 0);
  }
  const checkKeySpeed = wpm => checkInt(wpm, 4, 60, "Velocidad CW fuera de 4-60 WPM.");
  const keySpeedReadCommand = () => "KS;";
  const keySpeedWriteCommand = wpm => `KS${pad(checkKeySpeed(wpm), 3)};`;
  const parseKeySpeed = answer => checkKeySpeed(Number(answerOf("KS", answer, "(\\d{3})")[1]));
  const lockReadCommand = () => "LK;";
  const lockWriteCommand = on => `LK${checkFlag(on)};`;
  const parseLock = answer => answerOf("LK", answer, "([01])")[1] === "1";
  const splitReadCommand = () => "ST;";
  const splitWriteCommand = on => `ST${checkFlag(on)};`;
  const parseSplit = answer => answerOf("ST", answer, "([01])")[1] === "1";
  const checkMode = mode => {
    R.assert(Object.hasOwn(MODES, mode), "Modo no válido: solo los modos documentados del manual.");
    return mode;
  };
  // MD0 = MAIN; the answer may carry a mode the manual does not document, so parsing does not restrict the code.
  const modeReadCommand = () => "MD0;";
  const modeWriteCommand = mode => `MD0${checkMode(mode)};`;
  const parseMode = answer => answerOf("MD", answer, "0([0-9A-Z])")[1];

  const clone = value => JSON.parse(JSON.stringify(value));
  const FIELDS = ["frequencyHz", "mode", "toneMode", "shift", "clarDirection", "clarOffsetHz", "rxClar", "txClar"];
  function diffMemories(before, after) {
    const previous = new Map(before.map(slot => [slot.channel, slot]));
    const result = [];
    for (const slot of after) {
      const old = previous.get(slot.channel) || { channel: slot.channel, empty: true, memory: null, name: "" };
      const changes = [];
      if (old.empty !== slot.empty) changes.push({ field: "empty", from: old.empty, to: slot.empty });
      if (!slot.empty) {
        for (const field of FIELDS) {
          const from = old.empty ? null : old.memory[field];
          if (from !== slot.memory[field]) changes.push({ field, from, to: slot.memory[field] });
        }
        const from = old.empty ? null : old.name;
        if (from !== slot.name) changes.push({ field: "name", from, to: slot.name });
      }
      if (changes.length) result.push({ channel: slot.channel, changes });
    }
    return result.sort((a, b) => a.channel - b.channel);
  }
  function diffMenu(beforeMap, afterMap) {
    const result = [];
    for (const key of Object.keys(afterMap)) {
      const item = itemByKey(key);
      if (!item || item.readOnly || !Object.hasOwn(beforeMap, key)) continue;
      if (beforeMap[key] !== afterMap[key]) result.push({ key, item, from: beforeMap[key], to: afterMap[key] });
    }
    return result;
  }

  function backup(kind, data) {
    R.assert(kind === "memories" || kind === "menu", "Tipo de copia no válido.");
    return { format: "bricohams-ftx1-backup", version: 1, kind, radio: "FTX-1", createdAt: new Date().toISOString(),
      data: clone(data) };
  }
  function readBackup(input) {
    const json = typeof input === "string" ? JSON.parse(input) : input;
    R.assert(json && json.format === "bricohams-ftx1-backup" && json.version === 1 && json.radio === "FTX-1" &&
      (json.kind === "memories" || json.kind === "menu") && typeof json.createdAt === "string",
    "Copia no reconocida: formato, versión o tipo incorrectos.");
    if (json.kind === "memories") {
      R.assert(Array.isArray(json.data) && json.data.length <= MAX_CHANNEL, "Copia con datos no válidos.");
      const seen = new Set();
      const slots = json.data.map(slot => {
        R.assert(slot && typeof slot === "object" && typeof slot.empty === "boolean", "Copia con datos no válidos.");
        const channel = checkChannel(slot.channel);
        R.assert(!seen.has(channel), "Copia con canales repetidos.");
        seen.add(channel);
        if (slot.empty) return { channel, empty: true, memory: null, name: "" };
        const memory = normalizeMemory(slot.memory, false);
        R.assert(memory.channel === channel, "Copia con datos no válidos.");
        return { channel, empty: false, memory, name: checkName(slot.name) };
      });
      return { kind: "memories", createdAt: json.createdAt, data: slots.sort((a, b) => a.channel - b.channel) };
    }
    R.assert(json.data && typeof json.data === "object" && !Array.isArray(json.data), "Copia con datos no válidos.");
    const values = {};
    for (const [key, value] of Object.entries(json.data)) {
      const item = itemByKey(key);
      R.assert(item, "Copia con elementos de menú desconocidos.");
      values[key] = checkMenuValue(item, value, value);
    }
    return { kind: "menu", createdAt: json.createdAt, data: values };
  }

  const CHIRP_MODES = Object.freeze({ FM: "FM", "FM-N": "NFM", AM: "AM", "AM-N": "NAM", USB: "USB", LSB: "LSB",
    "CW-U": "CW", "CW-L": "CWR" });
  const chirpMode = label => CHIRP_MODES[label] || (label.startsWith("RTTY") ? "RTTY" : "DIG");
  function memoriesCSV(slots) {
    const cell = value => value === "+" || value === "-" ? `"${value}"` : R.csvCell(value);
    const rows = [["Location", "Name", "Frequency", "Duplex", "Offset", "Tone", "rToneFreq", "cToneFreq", "DtcsCode",
      "DtcsPolarity", "Mode", "TStep", "Skip", "Comment"]];
    for (const slot of slots) {
      if (slot.empty) continue;
      const m = slot.memory;
      const tone = m.toneMode === "2" ? "Tone" : m.toneMode === "1" ? "TSQL" : m.toneMode === "3" ? "DTCS" : "";
      rows.push([m.channel, slot.name, (m.frequencyHz / 1e6).toFixed(6), m.shift === "1" ? "+" : m.shift === "2" ? "-" : "",
        "0.000000", tone, "88.5", "88.5", "023", "NN", chirpMode(modeLabel(m.mode)), "5.00", "",
        `Modo FTX-1 ${modeLabel(m.mode)}; tono CAT ${TONE_MODES[m.toneMode]}. La frecuencia de tono y el ancho del desplazamiento no se leen por CAT.`]);
    }
    return rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
  }
  function importCSV(text, startChannel, slots) {
    R.assert(Number.isInteger(startChannel) && startChannel >= MIN_CHANNEL && startChannel <= MAX_CHANNEL,
      "Canal de inicio no válido (1-999).");
    const parsed = R.parseChannelCSV(text);
    R.assert(parsed.channels.length > 0, "El CSV no contiene canales válidos.");
    R.assert(startChannel + parsed.channels.length - 1 <= MAX_CHANNEL, "El CSV llegaría más allá del canal 999.");
    const result = clone(slots);
    parsed.channels.forEach((entry, index) => {
      const channel = startChannel + index;
      const rx = Math.round(Number(entry.rx) * 1e6);
      const tx = Math.round(Number(entry.tx) * 1e6);
      const slot = { channel, empty: false, name: checkName(R.asciiName(entry.name, 12).replace(/;/g, "-")),
        memory: normalizeMemory({ channel, frequencyHz: rx, clarDirection: "+", clarOffsetHz: 0, rxClar: false,
          txClar: false, mode: entry.narrow ? "B" : "4", channelType: "1", toneMode: "0",
          shift: tx > rx ? "1" : tx < rx ? "2" : "0" }) };
      const position = result.findIndex(item => item.channel === channel);
      if (position < 0) result.push(slot);
      else result[position] = slot;
    });
    result.sort((a, b) => a.channel - b.channel);
    return { slots: result, imported: parsed.channels.length, rejected: parsed.rejected };
  }
  function copySlot(slots, from, to) {
    checkChannel(from);
    checkChannel(to);
    R.assert(from !== to, "Origen y destino deben ser distintos.");
    const source = slots.find(slot => slot.channel === from);
    R.assert(source && !source.empty, "El canal origen está vacío.");
    const result = clone(slots);
    const copy = clone(source);
    copy.channel = to;
    copy.memory.channel = to;
    const position = result.findIndex(slot => slot.channel === to);
    if (position < 0) result.push(copy);
    else result[position] = copy;
    return result.sort((a, b) => a.channel - b.channel);
  }

  class Ftx1Cat {
    constructor(transport) {
      this.transport = transport;
      this.queue = Promise.resolve();
    }
    command(text, expectAnswer = true) {
      const run = async () => {
        R.assert(/^[\x20-\x7e]+;$/.test(text), "Comando CAT no válido.");
        // Reads are retried after a lost reply (the stale buffer is flushed first); writes are never repeated.
        for (let attempt = 0; attempt < (expectAnswer ? 3 : 1); attempt++) {
          if (!this.transport.pending) this.transport.clear();
          await this.transport.write(new TextEncoder().encode(text));
          if (!expectAnswer) return "";
          let answer = "";
          for (;;) {
            let byte;
            try { [byte] = await this.transport.readExact(1, 1000, false); }
            catch (error) {
              if (error.code === "READ_TIMEOUT") break;
              throw error;
            }
            answer += String.fromCharCode(byte);
            if (byte === 0x3b) return answer;
            if (answer.length >= 128) throw new Error("Respuesta de la radio demasiado larga.");
          }
        }
        throw new Error("La radio no responde.");
      };
      const result = this.queue.then(run);
      this.queue = result.catch(() => {});
      return result;
    }
    // FA/FB carry 9 digits in Hz on the FTX-1 (FA439300000;).
    async readFrequency(vfo = "A") {
      const reply = await this.command(`F${vfo};`);
      return R.parseRigFrequency(R.RIG_PROFILES.ftx1, reply, vfo);
    }
    async setFrequency(vfo, hz) {
      checkInt(hz, MIN_HZ, MAX_HZ, "Frecuencia fuera de 30000 Hz - 470000000 Hz.");
      await this.command(R.rigFrequencyCommand(R.RIG_PROFILES.ftx1, vfo, hz), false);
      R.assert(await this.readFrequency(vfo) === hz, "La radio no confirma la frecuencia solicitada.");
      return hz;
    }
    async readVfo() {
      return {
        a: await this.readFrequency("A"),
        b: await this.readFrequency("B"),
        mode: parseMode(await this.command(modeReadCommand())),
        split: parseSplit(await this.command(splitReadCommand()))
      };
    }
    async setMode(mode) {
      await this.command(modeWriteCommand(mode), false);
      R.assert(parseMode(await this.command(modeReadCommand())) === mode, "Verificación fallida en MD: la radio no coincide con lo escrito.");
      return mode;
    }
    async setSplit(on) {
      await this.command(splitWriteCommand(on), false);
      R.assert(parseSplit(await this.command(splitReadCommand())) === on, "Verificación fallida en ST: la radio no coincide con lo escrito.");
      return on;
    }
    async connect() {
      const id = await this.command("ID;");
      R.assert(id === ID_ANSWER, `No es un FTX-1: respuesta ID inesperada (${id}).`);
      await this.command("AI0;", false);
    }
    async readMemory(channel) {
      const memory = parseMemory(await this.command(memoryReadCommand(channel)));
      if (!memory) return { channel, empty: true, memory: null, name: "" };
      R.assert(memory.channel === channel, "Respuesta MR de otro canal.");
      return { channel, empty: false, memory, name: parseTag(await this.command(tagReadCommand(channel)), channel) };
    }
    async readMemories(from, to, onProgress = () => {}) {
      R.assert(Number.isInteger(from) && Number.isInteger(to) && from >= MIN_CHANNEL && to <= MAX_CHANNEL && from <= to,
        "Rango de canales no válido (1-999).");
      const slots = [];
      for (let channel = from; channel <= to; channel++) {
        slots.push(await this.readMemory(channel));
        onProgress(channel - from + 1, to - from + 1);
      }
      return slots;
    }
    async writeMemories(changedSlots, onProgress = () => {}, originals = []) {
      const previous = new Map(originals.map(slot => [slot.channel, slot]));
      const jobs = changedSlots.map(slot => {
        R.assert(slot && !slot.empty, `El canal ${slot?.channel} está vacío: no hay borrado documentado, no se puede escribir un canal vacío.`);
        const memory = normalizeMemory(slot.memory);
        const name = checkName(slot.name);
        const old = previous.get(memory.channel);
        return { memory, name, command: memoryWriteCommand(memory), tag: !old || old.empty || old.name !== name };
      });
      const verified = [];
      for (const [index, job] of jobs.entries()) {
        const channel = job.memory.channel;
        await this.command(job.command, false);
        if (job.tag) await this.command(tagWriteCommand(channel, job.name), false);
        const back = parseMemory(await this.command(memoryReadCommand(channel)));
        const same = back && FIELDS.every(field => field === "clarDirection"
          ? back.clarOffsetHz === 0 && job.memory.clarOffsetHz === 0 || back[field] === job.memory[field]
          : back[field] === job.memory[field]) && back.channelType === job.memory.channelType;
        const name = job.tag ? parseTag(await this.command(tagReadCommand(channel)), channel) : job.name;
        R.assert(same && name === job.name, `Verificación fallida en el canal ${channel}: la radio no coincide con lo escrito.`);
        verified.push({ channel, empty: false, memory: back, name });
        onProgress(index + 1, jobs.length);
      }
      return verified;
    }
    async readMenu(items, onProgress = () => {}) {
      const values = {};
      const unavailable = [];
      for (const [index, item] of items.entries()) {
        const value = parseMenuAnswer(item, await this.command(menuReadCommand(item)));
        let valid = value !== null;
        if (valid) {
          try { checkMenuValue(item, value, value); } catch { valid = false; }
        }
        if (valid) values[menuKey(item)] = value;
        else unavailable.push(menuKey(item));
        onProgress(index + 1, items.length);
      }
      return { values, unavailable };
    }
    async writeMenu(changes, onProgress = () => {}) {
      const jobs = changes.map(change => {
        const value = validateMenuValue(change.item, change.to ?? change.value, change.from);
        return { item: change.item, value, command: menuWriteCommand(change.item, value, change.from) };
      });
      const values = {};
      for (const [index, job] of jobs.entries()) {
        await this.command(job.command, false);
        const back = parseMenuAnswer(job.item, await this.command(menuReadCommand(job.item)));
        // Text items may come back without the trailing padding (an empty APRS CALLSIGN answers "EX060105;").
        const same = job.item.kind === "text" ? back?.trimEnd() === job.value.trimEnd() : back === job.value;
        R.assert(same, `Verificación fallida en el menú ${job.item.name}: la radio no coincide con lo escrito.`);
        values[menuKey(job.item)] = back;
        onProgress(index + 1, jobs.length);
      }
      return values;
    }
    async readMeters() {
      const meters = {};
      for (const [p1, name] of Object.entries(METER_NAMES)) meters[name] = parseMeter(await this.command(meterReadCommand(Number(p1))), Number(p1));
      return meters;
    }
    // Read-only: TX; first, then FA; and RM6; only while the radio itself reports TX (the operator keys it). meter is the raw
    // 0-255 RM6 value; AntennaCore.swrFromMeter("ftx1", meter) is the single FTX-1 SWR conversion.
    async readSwrSample() {
      const transmitting = parseTxState(await this.command(txReadCommand()));
      if (!transmitting) return { tx: false, freqHz: null, meter: null };
      const freqHz = await this.readFrequency("A");
      const meter = parseMeter(await this.command(meterReadCommand(6)), 6);
      return { tx: true, freqHz, meter };
    }
    async readControls(side) {
      checkSide(side);
      const read = async (command, parse) => parse(await this.command(command));
      // "?;" = the radio does not offer this control in the current mode: null, not an error.
      const readOptional = async (command, parse) => {
        const answer = await this.command(command);
        return answer === "?;" ? null : parse(answer);
      };
      const preamp = {};
      for (const band of [0, 1, 2]) preamp[band] = await read(preampReadCommand(band), answer => parsePreamp(answer, band));
      return {
        smeter: await read(smeterReadCommand(side), answer => parseSmeter(answer, side)),
        af: await read(levelReadCommand("AG", side), answer => parseLevel("AG", answer, side)),
        rf: await read(levelReadCommand("RG", side), answer => parseLevel("RG", answer, side)),
        sql: await read(levelReadCommand("SQ", side), answer => parseLevel("SQ", answer, side)),
        width: await read(widthReadCommand(side), answer => parseWidth(answer, side)),
        ifShift: await read(ifShiftReadCommand(side), answer => parseIfShift(answer, side)),
        agc: await read(agcReadCommand(side), answer => parseAgc(answer, side)),
        preamp,
        att: await read(attReadCommand(), parseAtt),
        power: await read(powerReadCommand(), parsePower),
        nb: await readOptional(nbReadCommand(side), answer => parseNb(answer, side)),
        dnr: await readOptional(dnrReadCommand(side), answer => parseDnr(answer, side)),
        anotch: await readOptional(sideFlagReadCommand("BC", side), answer => parseSideFlag("BC", answer, side)),
        notchOn: await readOptional(notchOnReadCommand(side), answer => parseNotchOn(answer, side)),
        notchHz: await readOptional(notchHzReadCommand(side), answer => parseNotchHz(answer, side)),
        narrow: await readOptional(sideFlagReadCommand("NA", side), answer => parseSideFlag("NA", answer, side)),
        clar: (await readOptional(clarReadCommand(side), answer => parseClar(answer, side)))?.rx ?? null,
        clarHz: await readOptional(clarHzReadCommand(side), answer => parseClarHz(answer, side)),
        keySpeed: await readOptional(keySpeedReadCommand(), parseKeySpeed),
        lock: await readOptional(lockReadCommand(), parseLock)
      };
    }
    // value: number (af, rf, sql, width, ifShift, agc, power, nb, dnr, notchHz, clarHz, keySpeed), boolean (att, anotch,
    // notchOn, narrow, clar, lock) or { band, value } (preamp).
    async setControl(name, side, value) {
      const verify = (back, expected, label) => R.assert(back === expected,
        `Verificación fallida en ${label}: la radio no coincide con lo escrito.`);
      if (name === "af" || name === "rf" || name === "sql") {
        const code = { af: "AG", rf: "RG", sql: "SQ" }[name];
        const command = levelWriteCommand(code, side, value);
        await this.command(command, false);
        verify(parseLevel(code, await this.command(levelReadCommand(code, side)), side), value, code);
      } else if (name === "width") {
        const command = widthWriteCommand(side, value);
        await this.command(command, false);
        verify(parseWidth(await this.command(widthReadCommand(side)), side), value, "SH");
      } else if (name === "ifShift") {
        const command = ifShiftWriteCommand(side, value);
        await this.command(command, false);
        verify(parseIfShift(await this.command(ifShiftReadCommand(side)), side), value, "IS");
      } else if (name === "agc") {
        const command = agcWriteCommand(side, value);
        await this.command(command, false);
        const back = parseAgc(await this.command(agcReadCommand(side)), side);
        // AUTO (4) is answered as AUTO-FAST/MID/SLOW (4-6).
        R.assert(value === 4 ? back >= 4 : back === value, "Verificación fallida en GT: la radio no coincide con lo escrito.");
        return back;
      } else if (name === "preamp") {
        R.assert(value && typeof value === "object", "Pre-amplificador no válido.");
        const command = preampWriteCommand(value.band, value.value);
        await this.command(command, false);
        verify(parsePreamp(await this.command(preampReadCommand(value.band)), value.band), value.value, "PA");
      } else if (name === "att") {
        const command = attWriteCommand(value);
        await this.command(command, false);
        verify(parseAtt(await this.command(attReadCommand())), value, "RA");
      } else if (name === "power") {
        const head = parsePower(await this.command(powerReadCommand())).head;
        const command = powerWriteCommand(head, value);
        await this.command(command, false);
        const back = parsePower(await this.command(powerReadCommand()));
        R.assert(back.head === head && back.watts === value, "Verificación fallida en PC: la radio no coincide con lo escrito.");
        return back.watts;
      } else if (name === "nb") {
        await this.command(nbWriteCommand(side, value), false);
        verify(parseNb(await this.command(nbReadCommand(side)), side), value, "NL");
      } else if (name === "dnr") {
        await this.command(dnrWriteCommand(side, value), false);
        verify(parseDnr(await this.command(dnrReadCommand(side)), side), value, "RL");
      } else if (name === "anotch" || name === "narrow") {
        const code = name === "anotch" ? "BC" : "NA";
        await this.command(sideFlagWriteCommand(code, side, value), false);
        verify(parseSideFlag(code, await this.command(sideFlagReadCommand(code, side)), side), value, code);
      } else if (name === "notchOn") {
        await this.command(notchOnWriteCommand(side, value), false);
        verify(parseNotchOn(await this.command(notchOnReadCommand(side)), side), value, "BP");
      } else if (name === "notchHz") {
        await this.command(notchHzWriteCommand(side, value), false);
        verify(parseNotchHz(await this.command(notchHzReadCommand(side)), side), value, "BP");
      } else if (name === "clar") {
        await this.command(clarWriteCommand(side, value), false);
        const back = parseClar(await this.command(clarReadCommand(side)), side);
        R.assert(back.rx === value && !back.tx, "Verificación fallida en CF: la radio no coincide con lo escrito.");
      } else if (name === "clarHz") {
        await this.command(clarHzWriteCommand(side, value), false);
        verify(parseClarHz(await this.command(clarHzReadCommand(side)), side), value, "CF");
      } else if (name === "keySpeed") {
        await this.command(keySpeedWriteCommand(value), false);
        verify(parseKeySpeed(await this.command(keySpeedReadCommand())), value, "KS");
      } else if (name === "lock") {
        await this.command(lockWriteCommand(value), false);
        verify(parseLock(await this.command(lockReadCommand())), value, "LK");
      } else R.assert(false, "Control no reconocido.");
      return value;
    }
  }

  Object.assign(R, { FTX1_MODES: MODES, FTX1_UNDOCUMENTED_MODES: UNDOCUMENTED_MODES, ftx1ModeLabel: modeLabel,FTX1_TONE_MODES: TONE_MODES, FTX1_SHIFTS: SHIFTS, ftx1MenuKey: menuKey,
    parseFtx1Memory: parseMemory, ftx1MemoryWriteCommand: memoryWriteCommand, parseFtx1Tag: parseTag,
    ftx1TagWriteCommand: tagWriteCommand, ftx1MenuReadCommand: menuReadCommand, parseFtx1MenuAnswer: parseMenuAnswer,
    validateFtx1MenuValue: validateMenuValue, ftx1MenuWriteCommand: menuWriteCommand,
    diffFtx1Memories: diffMemories, diffFtx1Menu: diffMenu, ftx1Backup: backup, readFtx1Backup: readBackup,
    ftx1MemoriesCSV: memoriesCSV, ftx1ImportCSV: importCSV, ftx1CopySlot: copySlot, Ftx1Cat,
    FTX1_AGC_SET: AGC_SET, FTX1_AGC_READ: AGC_READ, FTX1_PREAMP_BANDS: PREAMP_BANDS, FTX1_PREAMP_HF: PREAMP_HF,
    FTX1_POWER_RANGES: POWER_RANGES, FTX1_METERS: METER_NAMES,
    ftx1SmeterReadCommand: smeterReadCommand, parseFtx1Smeter: parseSmeter,
    ftx1MeterReadCommand: meterReadCommand, parseFtx1Meter: parseMeter, ftx1TxReadCommand: txReadCommand, parseFtx1TxState: parseTxState,
    ftx1LevelReadCommand: levelReadCommand, ftx1LevelWriteCommand: levelWriteCommand, parseFtx1Level: parseLevel,
    ftx1WidthReadCommand: widthReadCommand, ftx1WidthWriteCommand: widthWriteCommand, parseFtx1Width: parseWidth,
    ftx1IfShiftReadCommand: ifShiftReadCommand, ftx1IfShiftWriteCommand: ifShiftWriteCommand, parseFtx1IfShift: parseIfShift,
    ftx1AgcReadCommand: agcReadCommand, ftx1AgcWriteCommand: agcWriteCommand, parseFtx1Agc: parseAgc,
    ftx1PreampReadCommand: preampReadCommand, ftx1PreampWriteCommand: preampWriteCommand, parseFtx1Preamp: parsePreamp,
    ftx1AttReadCommand: attReadCommand, ftx1AttWriteCommand: attWriteCommand, parseFtx1Att: parseAtt,
    ftx1PowerReadCommand: powerReadCommand, ftx1PowerWriteCommand: powerWriteCommand, parseFtx1Power: parsePower,
    ftx1NbReadCommand: nbReadCommand, ftx1NbWriteCommand: nbWriteCommand, parseFtx1Nb: parseNb,
    ftx1DnrReadCommand: dnrReadCommand, ftx1DnrWriteCommand: dnrWriteCommand, parseFtx1Dnr: parseDnr,
    ftx1SideFlagReadCommand: sideFlagReadCommand, ftx1SideFlagWriteCommand: sideFlagWriteCommand, parseFtx1SideFlag: parseSideFlag,
    ftx1NotchOnReadCommand: notchOnReadCommand, ftx1NotchOnWriteCommand: notchOnWriteCommand, parseFtx1NotchOn: parseNotchOn,
    ftx1NotchHzReadCommand: notchHzReadCommand, ftx1NotchHzWriteCommand: notchHzWriteCommand, parseFtx1NotchHz: parseNotchHz,
    ftx1ClarReadCommand: clarReadCommand, ftx1ClarWriteCommand: clarWriteCommand, parseFtx1Clar: parseClar,
    ftx1ClarHzReadCommand: clarHzReadCommand, ftx1ClarHzWriteCommand: clarHzWriteCommand, parseFtx1ClarHz: parseClarHz,
    ftx1KeySpeedReadCommand: keySpeedReadCommand, ftx1KeySpeedWriteCommand: keySpeedWriteCommand, parseFtx1KeySpeed: parseKeySpeed,
    ftx1LockReadCommand: lockReadCommand, ftx1LockWriteCommand: lockWriteCommand, parseFtx1Lock: parseLock,
    ftx1SplitReadCommand: splitReadCommand, ftx1SplitWriteCommand: splitWriteCommand, parseFtx1Split: parseSplit,
    ftx1ModeReadCommand: modeReadCommand, ftx1ModeWriteCommand: modeWriteCommand, parseFtx1Mode: parseMode });
  if (typeof module !== "undefined") module.exports = R;
})(typeof globalThis !== "undefined" ? globalThis : this);
