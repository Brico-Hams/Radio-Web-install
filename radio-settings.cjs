"use strict";
// Shared remote radio settings model and safe-write engine.
// Data comes only from cited sources: ftx1-menu.js (FTX-1 CAT manual, Table 3 EX menu), ftx1-core.js
// (EX read/write/verify), docs/FTX1-KNOWLEDGE.md (errata, exclusions) and data/radio-settings-catalog.json.
// Anything without a sourced command or range is exposed read-only as "pendiente de fuente".
const fs = require("node:fs");
const path = require("node:path");

const OPERATOR_ROLE = "operator";
const PENDING = "pendiente de fuente";
// Matches the exact EX read/write command shape (no ";"): EXppqqrr[value]. Used by RigctldClient.rawMatchers.
const EX_RAW_MATCHER = /^EX\d{6}(?:[+-]?\d{1,5})?$/;
// EX<menu number><value>; the menu number is 6 digits (FTX-1, FT-710, FTDX10/101), 3 (FT-991/A) or 4 (FT-891).
const EX_ANSWER = /^(?:EX|ME)(\d+?)([\x20-\x7e]*);$/;
const AUDIT_LIMIT = 500;

let cachedRules = null;
function loadRules() {
  if (!cachedRules) cachedRules = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "radio-settings-catalog.json"), "utf8"));
  return cachedRules;
}

const SETTING_CLASSES = ["rx", "tx", "power", "never"];
// Locked groups the station owner alone can open, in the station's local config ("menuUnlocks"); no API changes it.
// They are the catalog exclusions plus the power and keying classes. Every opened item is written under the TX permission.
const MENU_UNLOCKS = Object.freeze(["tx-region", "tx-safety", "link-serial", "auto-off", "calibration-reset", "power", "keying"]);
function normalizeMenuUnlocks(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error("menuUnlocks must be a list.");
  for (const id of list) if (!MENU_UNLOCKS.includes(id)) throw new Error(`Unknown menu unlock ${id}.`);
  return [...new Set(list)];
}
// A value the radio already holds sets the shape of a write without a sourced range: same length, digits stay digits.
// Printable ASCII without ";" (would end the CAT command) or "\" (rigctld reads "\0xNN" as raw bytes).
const FREEFORM_VALUE = /^[ -:<-[\]-~]{1,32}$/;
const sameShape = (current, next) => current.length === next.length && (!/^\d+$/.test(current) || /^\d+$/.test(next));
const lockedReason = (reason, lock) => `${reason} Locked: the station owner can open it with menuUnlocks: ["${lock}"] in the station config.`;
const FREEFORM = Object.freeze({ type: "raw", writable: true, unverified: true, freeform: true });

// Explicit remote class of a setting. Missing, invalid or excluded items are never writable remotely.
function settingClass(setting) {
  if (!setting || setting.exclusion || !SETTING_CLASSES.includes(setting.class)) return "never";
  return setting.class;
}

// Who may write a setting of each class, judged by the central before it reaches the agent. Returns the refusal or null.
function settingsRefusal({ holder, permission, txEnabled, cls, requestedW = null, currentW = null, limitW = null }) {
  if (!SETTING_CLASSES.includes(cls) || cls === "never") return "Este ajuste no se cambia en remoto.";
  if (permission?.listen !== true || permission.control !== true) return "Sin permiso de control.";
  if (holder !== true) return "Toma el control del equipo para cambiar ajustes.";
  if (cls === "rx") return null;
  if (permission.transmit !== true) return "Sin permiso de transmisión.";
  if (txEnabled !== true) return "La transmisión de este equipo está desactivada.";
  if (cls === "tx") return null;
  if (!Number.isFinite(requestedW) || requestedW < 0) return "Potencia no válida.";
  // Lowering the power is always allowed, even from above the limit.
  if (Number.isFinite(currentW) && requestedW <= currentW) return null;
  if (!Number.isFinite(limitW) || requestedW > limitW) return `Potencia por encima del límite permitido (${Number.isFinite(limitW) ? limitW : "?"} W).`;
  return null;
}

const FRONT_CLASS = Object.freeze({
  AF: "rx", RF: "rx", SQL: "rx", PREAMP: "rx", ATT: "rx", AGC: "rx", NR: "rx", NB: "rx", NOTCHF: "rx", ANF: "rx", MN: "rx", APF: "rx", IF: "rx",
  PBT_IN: "rx", PBT_OUT: "rx", CWPITCH: "tx", KEYSPD: "tx", MICGAIN: "tx", COMP: "tx", VOXGAIN: "tx", VOXDELAY: "tx", MONITOR_GAIN: "rx",
  RFPOWER: "power", VOX: "never", DUAL_WATCH: "rx", COMP_FUNC: "tx", TUNER: "never", MOX: "never"
});
// Hamlib levels that are plain 0..1 fractions; any other level needs a range from the caps or stays read-only.
const UNIT_LEVELS = new Set(["AF", "RF", "SQL", "NR", "NB", "APF", "MICGAIN", "COMP", "VOXGAIN", "MONITOR_GAIN", "RFPOWER"]);
const HAMLIB_NAME = /^[A-Z0-9_]{1,16}$/;

// Layer 1: controls the radio's Hamlib backend declares in dump_caps. Names outside FRONT_CLASS are listed read-only as "never".
function frontPanelSettings(caps) {
  const out = [];
  const add = (kind, name, entry) => {
    if (!HAMLIB_NAME.test(name) || !(entry?.get || entry?.set)) return;
    const level = kind === "level";
    const mapKey = !level && FRONT_CLASS[`${name}_FUNC`] ? `${name}_FUNC` : name;
    const cls = Object.hasOwn(FRONT_CLASS, mapKey) ? FRONT_CLASS[mapKey] : "never";
    const letter = level ? "L" : "U";
    const base = {
      id: `hl:${letter}:${name}`, label: name, group: "Front panel", kind, hamlib: true, class: cls, risk: "low",
      source: "Hamlib dump_caps", read: `${level ? "l" : "u"} ${name}`, write: `${letter} ${name} <value>`, writable: false, readOnlyReason: null
    };
    let typed;
    if (!level) typed = { type: "enum", options: [{ value: "0", label: "OFF" }, { value: "1", label: "ON" }] };
    else if (entry.values?.length) typed = { type: "enum", options: [0, ...entry.values].map(value => ({ value: String(value), label: String(value) })) };
    else if (Number.isFinite(entry.min) && Number.isFinite(entry.max)) typed = { type: "level", min: entry.min, max: entry.max, ...(entry.step ? { step: entry.step } : {}) };
    else if (UNIT_LEVELS.has(name)) typed = { type: "level", min: 0, max: 1 };
    const item = { ...base, ...(typed || { type: "level" }) };
    if (!entry.set) out.push({ ...item, readOnlyReason: "The radio's Hamlib backend cannot set this control." });
    else if (cls === "never") out.push({ ...item, readOnlyReason: Object.hasOwn(FRONT_CLASS, mapKey) ? "Not changed remotely." : "Unknown control: read-only remotely." });
    else if (name === "RFPOWER") out.push({ ...item, readOnlyReason: "RF power is set in watts with the RF power item." });
    else if (!typed) out.push({ ...item, pending: true, readOnlyReason: `${PENDING}: no range in the Hamlib caps.` });
    else out.push({ ...item, writable: true });
  };
  for (const [name, entry] of Object.entries(caps?.level || {})) add("level", name, entry);
  for (const [name, entry] of Object.entries(caps?.func || {})) add("func", name, entry);
  return out;
}

// Wire codec for Hamlib rigctld lines (`l NAME`, `U NAME 1`). Values are normalised so read-back compares as text.
const hamlibCodec = {
  readCommand: setting => setting.read,
  writeCommand: (setting, value) => setting.write.replace("<value>", value),
  parse(setting, reply) {
    const number = Number(String(Array.isArray(reply) ? reply[0] : reply).replace(/[\0\r\n]/g, "").trim());
    if (!Number.isFinite(number)) throw new Error("Unexpected Hamlib reply.");
    return setting.kind === "func" ? (number > 0 ? "1" : "0") : String(number);
  },
  checkAck: null
};

// RF power in whole watts. FTX-1 PC (docs/FTX1-KNOWLEDGE.md, PC row): head 1 = field head 1..10 W, head 2 = SPA-1/Optima 5..100 W.
// Other Hamlib radios: L RFPOWER as the fraction of the rated watts declared by the administrator, two decimals.
const PC_RANGE = Object.freeze({ 1: [1, 10], 2: [5, 100] });
function powerCommand({ pc = false, head = null, ratedW = null } = {}, watts) {
  if (!Number.isInteger(watts)) throw new RangeError("Whole watts only.");
  if (pc) {
    const range = PC_RANGE[head];
    if (!range) throw new RangeError("Power head unknown: the radio's PC reading is needed first.");
    if (watts < range[0] || watts > range[1]) throw new RangeError(`Value outside the range ${range[0]}..${range[1]} W.`);
    return `PC${head}${String(watts).padStart(3, "0")}`;
  }
  if (!Number.isFinite(ratedW) || ratedW <= 0) throw new RangeError("Rated power unknown: declare it in the admin.");
  if (watts < 0 || watts > ratedW) throw new RangeError(`Value outside the range 0..${ratedW} W.`);
  return `L RFPOWER ${Math.round((watts / ratedW) * 100) / 100}`;
}

// The one RF power item. `context()` gives { pc, head, ratedW } at the moment of each read or write.
function powerSetting(context) {
  const ctx = context();
  const range = ctx.pc ? PC_RANGE[ctx.head] : Number.isFinite(ctx.ratedW) && ctx.ratedW > 0 ? [0, ctx.ratedW] : null;
  const codec = {
    readCommand: () => (context().pc ? "PC" : "l RFPOWER"),
    writeCommand: (setting, value) => powerCommand(context(), Number(value)),
    parse(setting, reply) {
      const now = context();
      const text = String(Array.isArray(reply) ? reply[0] : reply).replace(/[\0\r\n]/g, "").trim();
      if (now.pc) {
        const frame = /^PC([12])(\d{3});?$/.exec(text);
        if (!frame) throw new Error("Unexpected PC reply.");
        return String(Number(frame[2]));
      }
      const fraction = Number(text);
      if (!Number.isFinite(fraction) || !(now.ratedW > 0)) throw new Error("Unexpected RFPOWER reply.");
      return String(Math.round(fraction * now.ratedW));
    },
    checkAck: null
  };
  const base = {
    id: "power-w", label: "RF power", group: "Front panel", class: "power", type: "number", unit: "W", step: 1, power: true, risk: "low",
    source: ctx.pc ? "FTX-1 CAT PC (docs/FTX1-KNOWLEDGE.md)" : "Hamlib RFPOWER x rated watts", read: ctx.pc ? "PC" : "l RFPOWER", write: "<value>",
    codec, writable: false, readOnlyReason: null
  };
  if (!range) return { ...base, readOnlyReason: ctx.pc ? "Power head not read yet." : "Rated power unknown: declare it in the admin." };
  return { ...base, min: range[0], max: range[1], writable: true };
}

function loadFtx1Menu() {
  globalThis.RadioWorkspace = globalThis.RadioWorkspace || {};
  return require("./ftx1-menu.js").FTX1_MENU;
}

function classifyExclusion(name, rules = loadRules(), key = "") {
  const forced = rules.excludedKeys && rules.excludedKeys[key];
  if (forced) return rules.exclusions.find(rule => rule.id === forced) || null;
  for (const rule of rules.exclusions) if (new RegExp(rule.match, "i").test(name)) return rule;
  return null;
}

// Range comes from the manual text only: explicit options, "P4 = a - b", or the signed "-N ... +M" form.
function parseRange(item) {
  if (item.options) return { options: item.options.map(([value, label]) => ({ value, label })) };
  const desc = String(item.desc || "");
  const step = /(\d+)\s*\w+\/step/.exec(desc);
  const unit = /\b(msec|min|sec|Hz|kHz|dB|%)\b/.exec(desc);
  const common = { ...(step ? { step: Number(step[1]) } : {}), ...(unit ? { unit: unit[1] } : {}) };
  if (item.kind === "signed") {
    const match = /^-(\d+) - -00 \(or \+00\) - \+(\d+)/.exec(desc) || /P2\s*=\s*-(\d+)\s*~\s*[+-]0+(?: or [+-]0+)?\s*~\s*\+(\d+)/.exec(desc) ||
      /^-(\d+)(?: \w+)? ~ \+00 \(or -00\) ~ \+(\d+)(?: \w+)?$/.exec(desc.trim());
    return match ? { min: -Number(match[1]), max: Number(match[2]), ...common } : null;
  }
  if (item.kind === "number") {
    // Yaesu newCAT manuals: the wire range is "P2 = a ~ b" when given, else a bare "a ~ b" with at most a unit.
    const match = /P4\s*=\s*(\d+)\s*-\s*(\d+)/.exec(desc) || /^(\d+)\s*-\s*(\d+)(?:\s+\w+)?$/.exec(desc.trim()) ||
      /P2\s*=\s*(\d+)\s*~\s*(\d+)\s*(?:[,)]|$)/.exec(desc) || (!/P2/.test(desc) && /^(\d+)\s*~\s*(\d+)(?:\s*[a-zA-Z%]+)?$/.exec(desc.trim()));
    if (!match || Number(match[1]) >= Number(match[2])) return null;
    return { min: Number(match[1]), max: Number(match[2]), ...common };
  }
  return null;
}

// Label-based class rules (catalog "classes"): exclusion -> keying -> power -> tx -> rx -> else never.
const compiledClasses = new WeakMap();
function classifyLabel(label, rules = loadRules(), { exclusion = false, fallback = "never" } = {}) {
  if (exclusion) return "never";
  let compiled = compiledClasses.get(rules);
  if (!compiled) {
    compiled = {};
    for (const name of ["keying", "power", "tx", "rx"]) {
      if (!Array.isArray(rules.classes && rules.classes[name])) throw new Error(`catalog "classes.${name}" is missing`);
      compiled[name] = rules.classes[name].map(source => new RegExp(source, "i"));
    }
    compiledClasses.set(rules, compiled);
  }
  const text = String(label || "");
  const hit = list => list.some(rx => rx.test(text));
  if (hit(compiled.keying)) return "never";
  if (hit(compiled.power)) return "power";
  if (hit(compiled.tx)) return "tx";
  if (hit(compiled.rx)) return "rx";
  return fallback;
}

function isPendingName(name, rules) {
  return rules.pendingNames.some(entry => name === entry || name.startsWith(`${entry} `));
}

function ftx1Settings(rules = loadRules()) {
  return exMenuSettings(loadFtx1Menu(), rules, { source: "ftx1-menu.js; docs/FTX1-KNOWLEDGE.md", verified: true });
}

// Yaesu newCAT EX menus generated from each radio's CAT manual (scripts/build-yaesu-ex-menus.cjs).
const exMenus = new Map();
function loadExMenu(file) {
  if (!exMenus.has(file)) {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8"));
    // Kenwood maps (TS-890S/TS-990S) answer and set "EX<P1P2P3> <P5>": their file names the space as valueSeparator.
    // Elecraft K4 maps read "ME<id>;" and answer "ME<id>.<value>;" (read-only: no write ranges in the reference).
    // TS-590S/SG maps answer "EX<P1P2P3P4><P5>;" with P5 glued and of variable length: accepted read-only only.
    const known = data.format === "radicodex-yaesu-ex-menu" || (data.format === "radicodex-kenwood-ex-menu" && data.valueSeparator === " ")
      || (data.format === "radicodex-kenwood-ex-menu" && data.valueSeparator === "" && data.items.every(item => item.readOnly))
      || (data.format === "radicodex-elecraft-k4-menu" && data.prefix === "ME" && data.valueSeparator === "." && data.items.every(item => item.readOnly));
    if (!known || data.version !== 1 || !Array.isArray(data.items)) throw new Error(`EX menu ${file} not recognized`);
    exMenus.set(file, data);
  }
  return exMenus.get(file);
}

// One EX menu map to settings. `verified: false` (maps generated from a CAT manual, no bench check yet) writes only
// rx/tx items whose sourced range fits the digit count; every write is still backed up, read back and restored.
function exMenuSettings(menu, rules, { source, verified, separator = "", prefix = "EX" }) {
  return menu.map(item => {
    const key = `${prefix}${item.p1}${item.p2}${item.p3}`;
    const base = {
      id: `${prefix.toLowerCase()}-${item.p1}${item.p2}${item.p3}`, label: item.name, group: item.group, type: item.options ? "enum" : item.kind,
      digits: item.digits, read: `${key};`, write: `${key}${separator}<value>;`, source, risk: "low", writable: false, readOnlyReason: null,
      ...(verified && rules.ftx1Classes && rules.ftx1Classes[key] ? { class: ftx1Class(rules.ftx1Classes[key], item.name, rules, key) }
        : verified ? {} : { class: classifyLabel(item.name, rules, { exclusion: Boolean(classifyExclusion(item.name, rules, key)), fallback: menuFallback(rules) }) })
    };
    const range = parseRange(item);
    if (range) Object.assign(base, range);
    // How the item is written once open: its sourced range, or else a value shaped like the one the radio holds.
    const typed = range && item.kind !== "text" && !item.readOnly && (verified || fitsDigits({ ...base, ...range }))
      && !(verified && (isPendingName(item.name, rules) || rules.pendingKeys.includes(key)));
    const open = typed ? { writable: true, ...(verified ? {} : { unverified: true }) } : { ...FREEFORM, digits: null };
    // Rows the radio shows but cannot set (unused numbers, the RADIO ID dashes).
    if (/^(?:Not Used|RADIO ID)$/i.test(item.name)) return { ...base, readOnlyReason: "No settable value." };
    const excluded = classifyExclusion(item.name, rules, key);
    if (excluded) return { ...base, ...open, writable: false, risk: excluded.scope, exclusion: excluded.id, lock: excluded.id, readOnlyReason: lockedReason(excluded.reason, excluded.id) };
    // Output power goes through the power control and its limit unless the owner opens the power group.
    if (base.class === "power") return { ...base, ...open, writable: false, lock: "power", readOnlyReason: lockedReason("Power is changed only with the power control.", "power") };
    if ((!verified || base.class) && !["rx", "tx"].includes(base.class)) return { ...base, ...open, writable: false, lock: "keying", readOnlyReason: lockedReason("Keying, VOX, break-in or tuner item.", "keying") };
    return { ...base, ...open };
  });
}

// The owner's unlocks, applied last: an opened item keeps its write shape and needs the TX permission.
function applyMenuUnlocks(settings, unlocks) {
  if (!unlocks.length) return settings;
  return settings.map(setting => {
    if (!setting.lock || !unlocks.includes(setting.lock)) return setting;
    const { exclusion, readOnlyReason, ...rest } = setting;
    return { ...rest, class: "tx", writable: true, unverified: true, unlocked: setting.lock, readOnlyReason: null };
  });
}

// FTX-1 curated "never" items open like every other menu unless their label is keying, power or an exclusion.
function ftx1Class(curated, name, rules, key) {
  if (curated !== "never") return curated;
  return classifyLabel(name, rules, { exclusion: Boolean(classifyExclusion(name, rules, key)), fallback: menuFallback(rules) });
}

// CAT menu items whose label no class names: written under the TX permission (control + transmit + TX enabled),
// never under RX only. Keying, power and exclusions are matched first and stay closed.
const menuFallback = rules => (rules.unclassifiedClass === "tx" ? "tx" : "never");

// The wire value of every allowed input has exactly `digits` characters (sign included for signed items).
function fitsDigits(setting) {
  if (!Number.isInteger(setting.digits)) return false;
  if (setting.options) return setting.options.every(option => /^\d+$/.test(option.value) && option.value.length === setting.digits);
  if (setting.kind === "signed" || setting.type === "signed") return String(Math.max(-setting.min, setting.max)).length <= setting.digits - 1;
  return String(setting.max).length <= setting.digits;
}

// v2 stations name the FTX-1 "ftx-1"; the catalog rules use the maker-prefixed id.
const RADIO_ID_ALIASES = Object.freeze({ "ftx-1": "yaesu-ftx-1" });

function familyOf(radioId, rules = loadRules()) {
  const id = RADIO_ID_ALIASES[radioId] || radioId;
  for (const rule of rules.rules) if (new RegExp(rule.match).test(id)) return rule.family;
  return "none";
}

// Families whose settings are a menu map, read with "EX<p1p2p3>;" (Yaesu, Kenwood) or "ME<id>;" (Elecraft K4).
const isExMenuFamily = (family, rules = loadRules()) => family === "ftx1-menu" || Boolean(rules.families[family]?.exMenu);

// Digits of the menu number in "EX<number>;" for an EX family (null otherwise). The agent only lets reads of exactly
// this length through: on a 3-digit radio (FT-991A) "EX0010" would already be a write of item 001.
function exMenuKeyDigits(family, rules = loadRules()) {
  if (family === "ftx1-menu") return 6;
  const file = rules.families[family]?.exMenu;
  if (!file) return null;
  const lengths = new Set(loadExMenu(file).items.map(item => `${item.p1}${item.p2}${item.p3}`.length));
  if (lengths.size !== 1) throw new Error(`EX menu ${file} mixes menu number lengths`);
  return [...lengths][0];
}

// What the agent lets through for an EX family: the gate-free read line (exact menu-number length only: on a 3-digit
// radio "EX0010" is a write) and the raw command shape. Writes still need the settings path and the TX gate.
function exMenuMatchers(family, rules = loadRules()) {
  const digits = isExMenuFamily(family, rules) ? exMenuKeyDigits(family, rules) : null;
  if (!digits) return null;
  const file = rules.families[family]?.exMenu;
  const menu = file ? loadExMenu(file) : {};
  // Settings-service writes (sendSetting only): the menu number of this radio, then a typed or same-shape value.
  const free = "[ -:<-[\\]-~]";
  // K4 "ME" and the TS-590S/SG maps have no sourced write form: the raw route takes reads only.
  if (menu.prefix === "ME") return { readLine: new RegExp(`^W ME\\d{${digits}}; ;$`), raw: new RegExp(`^ME\\d{${digits}}$`), write: new RegExp(`^ME\\d{${digits}}\\.${free}{1,32}$`) };
  // Kenwood TS-890S/TS-990S: the value follows a space; "EX<n>9" (P4 = 9) would reset the item to its default.
  const write = new RegExp(`^EX\\d{${digits}}${menu.valueSeparator === " " ? " " : ""}${free}{1,32}$`);
  if (menu.items?.every(item => item.readOnly)) return { readLine: new RegExp(`^W EX\\d{${digits}}; ;$`), raw: new RegExp(`^EX\\d{${digits}}$`), write };
  const kenwood = menu.valueSeparator === " ";
  const raw = digits === 6 ? EX_RAW_MATCHER : kenwood ? new RegExp(`^EX\\d{${digits}}(?: \\d{3})?$`) : new RegExp(`^EX\\d{${digits}}(?:[+-]?\\d{1,5})?$`);
  return { readLine: new RegExp(`^W EX\\d{${digits}}; ;$`), raw, write };
}

function parseOpts(text) {
  return text.split("|").map(part => {
    const at = part.indexOf("=");
    return { value: part.slice(0, at), label: part.slice(at + 1) };
  });
}

// FTX-1 direct CAT controls Hamlib does not cover ("cat" of the ftx1-menu family): key, value digits and the zeros that follow.
// Replies checked on a real FTX-1; writes are marked unverified until each one has been tried there.
function ftx1CatSettings(rules = loadRules()) {
  const { cat, tables } = rules.families["ftx1-menu"];
  return cat.map(({ key, label, class: cls, digits, suffix = "", opts, table, min, max, type, level, readOnly }) => {
    const options = opts ? parseOpts(opts) : table && tables[table].map((name, index) => ({ value: String(index).padStart(digits, "0"), label: name }));
    return {
      id: `cat-${key}`, label, group: "CAT", cat: true, read: `${key};`, write: `${key}<value>${suffix};`, suffix, digits, risk: "low",
      source: "FTX-1 CAT Operation Reference Manual 2508-C; docs/FTX1-KNOWLEDGE.md", ...(cls ? { class: cls } : { class: "never" }),
      ...(level ? FREEFORM : options ? { type: "enum", options } : { type: type || "number", min, max }),
      ...(readOnly ? { writable: false, readOnlyReason: readOnly } : { writable: true, unverified: true, readOnlyReason: null })
    };
  });
}

// The only direct CAT reads and writes the agent lets through for these controls.
function ftx1CatMatchers(rules = loadRules()) {
  const { cat } = rules.families["ftx1-menu"];
  const keys = cat.map(item => item.key).join("|");
  const writes = cat.filter(item => !item.readOnly).map(item => `${item.key}${item.level ? "[+-]\\d\\d\\.[05]" : `[\\dA]{${item.digits}}`}${item.suffix || ""}`).join("|");
  return { readLine: new RegExp(`^W (?:${keys}); ;$`), read: new RegExp(`^(?:${keys})$`), write: new RegExp(`^(?:${writes})$`) };
}

// IC-705 1A 05 table (CI-V Reference Guide printed pp.5-8). Values travel as BCD digit strings: 2 digits for one byte, 4 for two.
function civSettings(def, rules) {
  return def.civSettings.map(entry => {
    const base = {
      id: `ic705-1a05-${entry.sub}`, label: entry.label, group: entry.group, civ: true, read: `1A05${entry.sub}`, write: `1A05${entry.sub}<value>`,
      source: `IC-705 CI-V Reference Guide rev. 6,       printed p.${entry.page}`, risk: "low", writable: false, readOnlyReason: null,
            ...(entry.class ? { class: entry.class } : {})
    };
    if (entry.kind === "composite") return { ...base, type: "composite", pending: true, readOnlyReason: `${PENDING}: ${entry.pending}.` };
    const typed = entry.kind === "enum" || entry.kind === "bool"
      ? { type: "enum", digits: 2, options: entry.kind === "bool" ? parseOpts("00=OFF|01=ON") : parseOpts(entry.opts) }
      : { type: "number", digits: entry.kind === "level" ? 4 : 2, min: entry.min, max: entry.max };
    const merged = { ...base, ...typed };
    const excluded = entry.exclusion && rules.exclusions.find(rule => rule.id === entry.exclusion);
    if (excluded) return { ...merged, risk: excluded.scope, exclusion: excluded.id, lock: excluded.id, readOnlyReason: lockedReason(excluded.reason, excluded.id) };
    return { ...merged, writable: true };
  });
}

// Icom 1A 05 maps built from the CI-V command tables (scripts/build-icom-civ-menus.cjs): sub-command, value width and range
// or options only. Locks come from the label, like the EX menus. No agent path sends CI-V yet, so they are shown, not written.
const civMenus = new Map();
function loadCivMenu(file) {
  if (!civMenus.has(file)) {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8"));
    if (data.format !== "radicodex-icom-civ-menu" || !Array.isArray(data.items)) throw new Error(`Unknown CI-V menu format in ${file}`);
    civMenus.set(file, data);
  }
  return civMenus.get(file);
}

function icomCivSettings(def, rules) {
  const menu = loadCivMenu(def.civMenu);
  const labelOf = item => (item.group === "Menu" ? item.label : `${item.group} > ${item.label}`);
  const counts = new Map();
  for (const item of menu.items) counts.set(labelOf(item), (counts.get(labelOf(item)) || 0) + 1);
  return menu.items.map(item => {
    // Rows the table names alike (one per band) keep their sub-command in the label.
    const label = counts.get(labelOf(item)) > 1 ? `${labelOf(item)} [1A 05 ${item.sub}]` : labelOf(item);
    const base = {
      id: `${menu.model}-1a05-${item.sub}`, label, group: item.group,
      civ: true, read: `1A05${item.sub}`, write: `1A05${item.sub}<value>`, source: menu.source, risk: "low", writable: true, readOnlyReason: null
    };
    if (item.kind === "composite") return { ...base, type: "composite", pending: true, writable: false, readOnlyReason: `${PENDING}: multi-field value, see the CI-V reference.` };
    const typed = item.kind === "enum"
      ? { type: "enum", digits: item.digits, options: item.options.map(([value, label]) => ({ value, label })) }
      : { type: "number", digits: item.digits, min: item.min, max: item.max };
    // An option that sets a TX limit or inhibit ("Band Edge Beep: ON (User) & TX Limit") makes the item a TX-region one.
    const txLimit = typed.options && typed.options.some(option => /TX LIMIT|TX INHIBIT/i.test(option.label));
    const region = txLimit && rules.exclusions.find(rule => rule.id === "tx-region");
    if (region) return { ...base, ...typed, class: "never", writable: false, risk: region.scope, exclusion: region.id, lock: region.id, readOnlyReason: lockedReason(region.reason, region.id) };
    return elecraftLock({ ...base, ...typed }, rules);
  });
}

// Elecraft MP values (and Icom 1A 05 items): locks come from the label like the EX menus.
function elecraftLock(setting, rules) {
  const excluded = classifyExclusion(setting.label, rules);
  const cls = classifyLabel(setting.label, rules, { exclusion: Boolean(excluded), fallback: menuFallback(rules) });
  if (excluded) return { ...setting, class: cls, writable: false, risk: excluded.scope, exclusion: excluded.id, lock: excluded.id, readOnlyReason: lockedReason(excluded.reason, excluded.id) };
  if (cls === "power") return { ...setting, class: cls, writable: false, lock: "power", readOnlyReason: lockedReason("Power is changed only with the power control.", "power") };
  if (cls === "never") return { ...setting, class: cls, writable: false, lock: "keying", readOnlyReason: lockedReason("Keying, VOX, break-in or tuner item.", "keying") };
  return { ...setting, class: cls };
}

// Class never (keying, power limits, unknown) is never written remotely, whatever the source map says.
const neverWritable = setting => (setting.class === "never" && setting.writable
  ? { ...setting, writable: false, readOnlyReason: "Not changed remotely." }
  : setting);

function familySettings(family, rules = loadRules(), { unlocks = [] } = {}) {
  return applyMenuUnlocks(familySettingsRaw(family, rules).map(neverWritable), normalizeMenuUnlocks(unlocks));
}

function familySettingsRaw(family, rules) {
  if (family === "ftx1-menu") return [...ftx1Settings(rules), ...ftx1CatSettings(rules)];
  const def = rules.families[family];
  if (!def) return [];
  if (def.exMenu) {
    const menu = loadExMenu(def.exMenu);
    return [...exMenuSettings(menu.items, rules, { source: menu.source, verified: false, separator: menu.valueSeparator || "", prefix: menu.prefix || "EX" }), ...(def.extends ? familySettingsRaw(def.extends, rules) : [])];
  }
  if (def.civSettings) return civSettings(def, rules);
  if (def.civMenu) return icomCivSettings(def, rules);
  // Lazy: k3-menu.cjs is a leaf, but loading it only for this family keeps other radios free of its data.
  if (def.k3Menu) return require("./k3-menu.cjs").k3Settings(def.k3Menu === true ? "k3" : def.k3Menu).map(setting => elecraftLock(setting, rules));
  return (def.settings || []).map(entry => ({
    risk: "low", source: def.source, writable: false, readOnlyReason: entry.readOnlyReason || `${PENDING}: write command or range not in the repo sources.`,
    pending: !entry.readOnlyReason, ...entry
  }));
}

function allRadios(catalogRadios, rules = loadRules()) {
  return [
    ...catalogRadios.map(radio => ({ id: radio.id, maker: radio.maker, model: radio.model, link: (radio.links || []).join("/") })),
    ...rules.extraRadios.map(radio => ({ id: radio.id, maker: radio.maker, model: radio.model, editor: radio.editor, family: radio.family }))
  ];
}

function describeRadio(radio, rules = loadRules()) {
  const family = radio.family || familyOf(radio.id, rules);
  const def = rules.families[family];
  const settings = familySettings(family, rules);
  const writable = settings.filter(setting => setting.writable).length;
  const excluded = settings.filter(setting => setting.exclusion).length;
  const pending = settings.filter(setting => setting.pending).length;
  let status = "pendiente de fuente";
  if (def.mode === "codeplug-local") status = "codeplug local only";
  else if (def.discovered) status = "menu read from the radio";
  else if (writable > 0) status = pending || excluded ? "partial" : "ok";
  else if (settings.length > 0) status = "partial";
  return {
    id: radio.id, maker: radio.maker, model: radio.model, family, mode: def.mode, link: radio.link ? `${radio.link}; ${def.link}` : def.link,
    readable: def.mode === "none" || def.mode === "codeplug-local" ? 0 : settings.length, writable, count: settings.length,
    excluded, pending, editor: radio.editor || null, live: def.live || [], source: def.source, status
  };
}

function supportMatrix(catalogRadios, rules = loadRules()) {
  return allRadios(catalogRadios, rules).map(radio => describeRadio(radio, rules));
}

function loadCatalogRadios() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "data", "remote-station-catalog.json"), "utf8")).radios;
}

function pad(value, length) { return String(Math.abs(value)).padStart(length, "0"); }

// Turns an operator-supplied value into the exact wire string, or throws RangeError with a reason.
function encodeValue(setting, input) {
  let text = typeof input === "number" ? null : String(input);
  if (setting.freeform) {
    text = String(input);
    if (!FREEFORM_VALUE.test(text)) throw new RangeError("Printable value without ';' or '\\' required (up to 32 characters).");
    return text;
  }
  if (setting.type === "enum") {
    text = text ?? String(input);
    if (!setting.options.some(option => option.value === text)) throw new RangeError("Value outside the sourced options.");
    return text;
  }
  if (setting.type === "level") {
    const level = typeof input === "number" ? input : Number(text);
    if (!Number.isFinite(level) || (typeof input === "string" && !/^[+-]?\d+(?:\.\d+)?$/.test(text))) throw new RangeError("Numeric value required.");
    if (level < setting.min || level > setting.max) throw new RangeError(`Value outside the range ${setting.min}..${setting.max}.`);
    return String(level);
  }
  const signed = setting.type === "signed";
  const number = typeof input === "number" ? input : Number(text);
  if (!Number.isInteger(number) || (typeof input === "string" && !/^[+-]?\d+$/.test(text))) throw new RangeError("Integer value required.");
  if (number < setting.min || number > setting.max) throw new RangeError(`Value outside the sourced range ${setting.min}..${setting.max}.`);
  if (setting.step && (number - setting.min) % setting.step !== 0) throw new RangeError(`Value must follow the ${setting.step} step.`);
  if (signed) return `${number < 0 ? "-" : "+"}${pad(number, setting.digits - 1)}`;
  return pad(number, setting.digits);
}

// Returns the value string, or null when the radio answers "?;" (item not available, documented for EX050109).
function parseReply(setting, reply) {
  const text = String(reply).replace(/[\0\r\n]/g, "").trim();
  if (text === "?;" || text === "?") return null;
  if (setting.cat) {
    const head = setting.read.slice(0, -1);
    if (text.length !== head.length + setting.digits + setting.suffix.length + 1 || !text.startsWith(head) || !text.endsWith(`${setting.suffix};`)) throw new Error("Unexpected CAT reply.");
    return text.slice(head.length, head.length + setting.digits);
  }
  const prefix = setting.read.slice(0, 2);
  const key = setting.read.slice(2, -1);
  if (!EX_ANSWER.test(text) || !/^\d+$/.test(key) || !text.startsWith(`${prefix}${key}`)) throw new Error("Unexpected EX reply.");
  const value = text.slice(2 + key.length, -1);
  // Kenwood: "EX00008 001;" (P4 is always a space in the answer); K4: "ME0039.0001;".
  const separator = setting.write && setting.write.charAt(setting.read.length - 1);
  return separator === " " || separator === "." ? value.replace(/^[ .]/, "") : value;
}

const EX_CODEC = {
  readCommand: setting => setting.read.replace(/;$/, ""),
  writeCommand: (setting, value) => setting.write.replace("<value>", value).replace(/;$/, ""),
  parse: parseReply,
  checkAck: null
};

// CI-V codec (IC-705 CI-V Reference Guide printed p.2): FE FE <to> <from> <cmd> <sub> [data] FD, OK = FB, NG = FA.
// Commands and replies travel as hex strings; a reply may hold our echo, broadcasts and the radio frame.
function civCodec({ address = 0xA4, controller = 0xE0 } = {}) {
  const hex = value => value.toString(16).toUpperCase().padStart(2, "0");
  const frame = body => `FEFE${hex(address)}${hex(controller)}${body}FD`;
  const framesFrom = reply => {
    const bytes = String(reply || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase().match(/../g) || [];
    const frames = [];
    let current = null;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === "FE" && bytes[i + 1] === "FE") { current = []; i++; continue; }
      if (bytes[i] === "FD") { if (current && current.length >= 3) frames.push(current); current = null; continue; }
      if (current) current.push(bytes[i]);
    }
    return frames.filter(item => item[0] === hex(controller) && item[1] === hex(address));
  };
  return {
    readCommand: setting => frame(setting.read),
    writeCommand: (setting, value) => frame(`${setting.read}${value}`),
    parse(setting, reply) {
      const frames = framesFrom(reply);
      if (frames.some(item => item[2] === "FA")) throw new Error("Radio answered NG (FA).");
      const answer = frames.find(item => item.slice(2, 2 + setting.read.length / 2).join("") === setting.read);
      if (!answer) throw new Error("Unexpected CI-V reply.");
      const value = answer.slice(2 + setting.read.length / 2).join("");
      if (value.length !== setting.digits || !/^\d+$/.test(value)) throw new Error("Unexpected CI-V reply.");
      return value;
    },
    checkAck(reply) {
      const frames = framesFrom(reply);
      if (frames.some(item => item[2] === "FA")) throw new Error("Radio answered NG (FA).");
      if (!frames.some(item => item[2] === "FB")) throw new Error("No OK (FB) from the radio.");
    }
  };
}

// Safe write protocol: operator only, refuse while transmitting, one write at a time, rate limited,
// backup read -> validate -> write -> read back -> restore on mismatch, everything audited.
function createSettingsService(options) {
  // `options.settings` may be a function: the front-panel list depends on caps detected after start-up.
  const currentSettings = () => (typeof options.settings === "function" ? options.settings() : options.settings);
  const findSetting = id => currentSettings().find(setting => setting.id === id);
  const defaultCodec = options.codec || EX_CODEC;
  const menuUnlocks = normalizeMenuUnlocks(options.menuUnlocks);
  const codecOf = setting => (setting.hamlib ? hamlibCodec : setting.codec || defaultCodec);
  const now = options.now || Date.now;
  const log = options.log || (() => {});
  const minIntervalMs = options.minIntervalMs ?? 1000;
  const audit = [];
  let busy = false;
  let lastWriteAt = -Infinity;

  const record = (event, detail) => {
    const entry = { at: now(), event, ...detail };
    audit.push(entry);
    if (audit.length > AUDIT_LIMIT) audit.shift();
    log(`settings ${JSON.stringify(entry)}`);
  };
  const fail = (status, error, extra = {}) => ({ status, body: { ok: false, error, ...extra } });
  // A codec with its own read runs a command sequence (Elecraft K3: select the menu entry, read it, leave the menu).
  const readValue = async setting => {
    const codec = codecOf(setting);
    if (codec.read) return codec.read(setting, options.send, options.timeoutMs);
    return codec.parse(setting, await options.send(codec.readCommand(setting), { read: true, timeoutMs: options.timeoutMs }));
  };
  const writeValue = async (setting, value) => {
    const codec = codecOf(setting);
    if (codec.write) return codec.write(setting, value, options.send, options.timeoutMs);
    const reply = await options.send(codec.writeCommand(setting, value), { read: false, ack: Boolean(codec.checkAck), power: setting.power === true, timeoutMs: options.timeoutMs });
    if (codec.checkAck) codec.checkAck(reply);
  };

  return {
    audit: () => audit.slice(),
    // The codec stays inside the service: lists cross the IPC, which cannot clone functions.
    list: () => currentSettings().map(({ codec, ...setting }) => setting),
    async read(id) {
      const setting = findSetting(id);
      if (!setting) return fail(404, "Unknown setting.");
      try {
        const value = await readValue(setting);
        return { status: 200, body: { ok: true, id, value, available: value !== null } };
      }
      catch (error) { return fail(502, `Read failed: ${error.message}`); }
    },
    async write(id, input, { role } = {}) {
      if (role !== OPERATOR_ROLE) { record("denied", { id, reason: "role" }); return fail(403, "Operator role required."); }
      const setting = findSetting(id);
      if (!setting) return fail(404, "Unknown setting.");
      // Defence in depth: a hard-excluded item is refused even if a catalog bug marked it writable.
      // An opened item must match the unlocks this service was started with, whatever the list says.
      const unlocked = Boolean(setting.unlocked) && menuUnlocks.includes(setting.unlocked);
      if (setting.unlocked && !unlocked) { record("refused", { id, reason: "not-unlocked" }); return fail(403, lockedReason("Locked item.", setting.unlocked), { id }); }
      if (!setting.writable || setting.class === "never" || setting.exclusion || (!unlocked && !setting.civ && !setting.hamlib && classifyExclusion(setting.label || "", loadRules(), setting.read ? setting.read.slice(0, 8) : ""))) { record("refused", { id, reason: "read-only" }); return fail(403, setting.readOnlyReason || "Read-only setting.", { id }); }
      if (busy) return fail(409, "Another settings write is in progress.");
      const time = now();
      if (time - lastWriteAt < minIntervalMs) return fail(429, "Settings writes are rate limited.");
      let value;
      try { value = encodeValue(setting, input); }
      catch (error) { record("rejected", { id, reason: error.message }); return fail(400, error.message); }
      const transmitting = options.isTransmitting ? options.isTransmitting() : null;
      if (transmitting !== false) { record("refused", { id, reason: "transmitting-or-unknown" }); return fail(409, "Settings are refused while transmitting or when TX state is unknown."); }
      busy = true;
      lastWriteAt = time;
      // CI-V broker: the whole transaction runs in an exclusive section that holds Hamlib's TX start frames.
      const run = options.exclusive || (fn => fn());
      try {
        return await run(() => transaction(id, setting, value));
      } catch (error) {
        if (error?.code !== "tx-requested") return fail(502, error.message, { id });
        record("abandoned", { id, target: value, reason: "tx-requested" });
        return fail(409, "A TX request ended the settings transaction; the radio was not restored blindly.", { id });
      } finally {
        busy = false;
      }
    }
  };

  async function transaction(id, setting, value) {
      // Asked inside the section, so nothing can key TX between this answer and the write.
      if (options.confirmRx) {
        let rx = false;
        try { rx = (await options.confirmRx()) === true; } catch { rx = false; }
        if (!rx) { record("refused", { id, reason: "rx-unconfirmed" }); return fail(409, "The radio did not confirm it is receiving: settings refused."); }
      }
      let backup = null;
      let written = false;
      try {
        backup = await readValue(setting);
        if (backup === null) throw new Error("Current value not available (radio answered ?;): write refused, no backup possible.");
        if (setting.freeform && !sameShape(backup, value)) {
          record("rejected", { id, reason: "shape", backup, target: value });
          return fail(400, `The value must have the same form as the current one (${backup.length} characters${/^\d+$/.test(backup) ? ", digits" : ""}).`, { id, backup });
        }
        record("backup", { id, backup, target: value });
        if (options.isTransmitting() !== false) throw new Error("TX started during the settings transaction.");
        written = true;
        await writeValue(setting, value);
        const observed = await readValue(setting);
        if (observed !== value) throw Object.assign(new Error(`Read-back mismatch (${observed}).`), { mismatch: true });
        record("written", { id, backup, value });
        return { status: 200, body: { ok: true, id, backup, value } };
      } catch (error) {
        if (error?.code === "tx-requested") throw error;
        let restored = false;
        if (written && backup !== null) {
          try { await writeValue(setting, backup); restored = (await readValue(setting)) === backup; } catch { restored = false; }
        }
        record("failed", { id, backup, target: value, error: error.message, restored });
        return fail(502, error.message, { id, backup, restored });
      }
  }
}

// Icom 1A 05 menus through the CI-V broker (icom-civ-broker.cjs). Only frames built from the radio's map are sent.
function brokerCivCodec(broker) {
  const { settingsBody, isSettingsBodyFor } = require("./icom-civ-safety.cjs");
  const transact = (setting, value) => {
    const body = settingsBody(setting, value);
    if (!isSettingsBodyFor(body, setting)) throw new Error("CI-V frame outside the map.");
    return broker.transact(body);
  };
  return {
    async read(setting) {
      const prefix = settingsBody(setting);
      const reply = await transact(setting);
      const digits = reply.subarray(prefix.length).toString("hex");
      if (!reply.subarray(0, prefix.length).equals(prefix) || digits.length !== setting.digits || !/^\d+$/.test(digits)) throw new Error("Unexpected CI-V reply.");
      return digits;
    },
    async write(setting, value) {
      const reply = await transact(setting, value);
      if (reply.length !== 1 || reply[0] !== 0xfb) throw new Error("Radio did not acknowledge (FB) the write.");
    }
  };
}

module.exports = {
  OPERATOR_ROLE, PENDING, MENU_UNLOCKS, normalizeMenuUnlocks, EX_RAW_MATCHER, exMenuKeyDigits, exMenuMatchers, loadRules, ftx1Settings, ftx1CatMatchers, familySettings, familyOf, parseRange, classifyExclusion, settingClass, settingsRefusal, SETTING_CLASSES, FRONT_CLASS, frontPanelSettings, hamlibCodec,
  classifyLabel, isExMenuFamily, powerCommand, powerSetting, PC_RANGE, supportMatrix, describeRadio, loadCatalogRadios, encodeValue, parseReply, civCodec, brokerCivCodec, EX_CODEC, createSettingsService
};
