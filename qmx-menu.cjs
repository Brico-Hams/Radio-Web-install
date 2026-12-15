"use strict";
// QMX / QMX+ configuration menu over CAT (QRP Labs "QMX CAT programming manual", firmware 1_04_003,
// section "Menu manager commands MM and ML"). The menu is discovered from the radio itself, so nothing here
// depends on a firmware's menu layout. Paths use index numbers ("0|0|1") so every command stays short and fixed-shape.
const radioSettings = require("./radio-settings.cjs");

const SOURCE = "QMX CAT programming manual fw 1_04_003, MM/ML (discovered from the radio)";
// MM<path>? (discovery), MM<path> (get), MM<path>=<value> (set), ML<n> (list values). No spaces: rigctld splits on them.
const MM_PATH = String.raw`\d{1,2}(?:\|\d{1,2}){0,3}(?:\[\d{1,2}\])?`;
const MM_RAW_MATCHER = new RegExp(String.raw`^(?:MM${MM_PATH}(?:\?|=[!-:<-~]{1,16})?|ML\d{1,3})$`);
const MM_READ_LINE = new RegExp(String.raw`^W (?:MM${MM_PATH}\??|ML\d{1,3}); ;$`);
const TYPES = { 0: "submenu", 1: "application", 2: "string", 3: "number", 4: "byte", 5: "list", 6: "info", 7: "mask" };
// Hardware calibration and protection items: never written remotely, whatever the label rules say.
// "System config" holds the hardware set-up (advanced, experimental, CAT, GPS): the whole branch stays read-only.
const QMX_NEVER = /^SYSTEM CONFIG|ADVANCED|CAUTION|DANGER|EXPERIMENTAL|BIAS|REFERENCE|CALIB|PROTECT|PASSWORD|SI5351|TCXO|XTAL|FACTORY|RESET|BOOT|FIRMWARE/i;
const MAX_QUERIES = 1500;

const strip = reply => String(reply ?? "").replace(/[\0\r\n]/g, "").trim();

const MM_CODEC = {
  readCommand: setting => setting.read,
  writeCommand: (setting, value) => setting.write.replace("<value>", value),
  parse(setting, reply) {
    const text = strip(reply);
    if (text === "?;" || text === "?") return null;
    const match = /^MM([^;]*);?$/.exec(text);
    if (!match) throw new Error("Unexpected MM reply.");
    const value = match[1];
    return setting.type === "number" && /^[+-]?\d+$/.test(value) ? String(Number(value)) : value;
  },
  checkAck: null
};

// Class: hard exclusions, then keying words on the whole path, then the label rules on the item and on
// "parent item"; only the receive and CW top-level menus give a default. Everything else is never.
const QMX_KEYING = /PTT|VOX|TUNE|QSK|BREAK-?IN|TX ENABLE|TX INHIBIT|TIME-?OUT/i;
function classOf(names, rules) {
  const leaf = names[names.length - 1];
  const full = names.join(" | ");
  if (QMX_NEVER.test(full) || radioSettings.classifyExclusion(leaf, rules)) return { cls: "never", excluded: true };
  if (QMX_KEYING.test(full)) return { cls: "never", excluded: false };
  for (const label of [leaf, names.slice(-2).join(" ")]) {
    const cls = radioSettings.classifyLabel(label, rules);
    if (cls !== "never") return { cls, excluded: false };
  }
  if (/^(AUDIO|DISPLAY|RECEIVE|RX|DECOD)/i.test(names[0])) return { cls: "rx", excluded: false };
  if (/^CW/i.test(names[0])) return { cls: "tx", excluded: false };
  return { cls: "never", excluded: false };
}

function makeSetting({ path, names, type, param, options }, rules) {
  const { cls, excluded } = classOf(names, rules);
  const base = {
    id: `mm-${path}`, label: names[names.length - 1], group: names.slice(0, -1).join(" › ") || "QMX",
    read: `MM${path}`, write: `MM${path}=<value>`, mm: true, codec: MM_CODEC, class: cls, source: SOURCE, risk: "low",
    writable: false, readOnlyReason: null
  };
  if (type === "list") {
    const typed = { ...base, type: "enum", options: options.map(value => ({ value, label: value })) };
    if (!options.length) return { ...typed, type: "string", readOnlyReason: "List values not reported by the radio." };
    // shortcut: values with spaces or ";" cannot cross rigctld's W command; they stay read-only until a raw link exists.
    if (options.some(value => !/^[!-:<-~]{1,16}$/.test(value))) return { ...typed, readOnlyReason: "Some list values cannot be sent through rigctld (spaces)." };
    return finish(typed, cls, excluded);
  }
  if (type === "number") return finish({ ...base, type: "number", min: 0, max: 10 ** Math.min(param || 1, 9) - 1 }, cls, excluded);
  if (type === "byte") return finish({ ...base, type: "number", min: 0, max: 255 }, cls, excluded);
  return { ...base, type: "string", readOnlyReason: type === "mask" ? "Mask items are read-only remotely." : "Text items are not written remotely." };
}

function finish(setting, cls, excluded) {
  if (excluded) return { ...setting, class: "never", readOnlyReason: "Calibration, protection or reset item: not changed remotely." };
  if (cls === "never") return { ...setting, readOnlyReason: "Not changed remotely." };
  if (cls === "power") return { ...setting, readOnlyReason: "RF power is not written from the settings panel yet." };
  return { ...setting, writable: true };
}

// Walks the whole menu with MM<path>? and ML<n>. `query(command)` resolves with the raw reply, or null for "?;".
async function discoverQmxMenu(query, { rules = radioSettings.loadRules(), maxQueries = MAX_QUERIES } = {}) {
  let queries = 0;
  const ask = async command => {
    if (++queries > maxQueries) throw new Error("QMX menu discovery: too many queries.");
    const reply = await query(command);
    const text = reply === null ? null : strip(reply);
    return text === null || text === "?;" || text === "?" ? null : text;
  };
  const lists = new Map();
  const listValues = async kind => {
    if (!lists.has(kind)) {
      const reply = await ask(`ML${kind}`);
      const match = reply && /^ML(.*?);?$/.exec(reply);
      lists.set(kind, match && match[1] ? match[1].split("|") : []);
    }
    return lists.get(kind);
  };
  const found = [];
  async function walk(prefix, names, depth, grid = 0) {
    for (let index = 0; index < 64; index++) {
      const path = prefix === "" ? String(index) : `${prefix}|${index}`;
      const reply = await ask(`MM${path}?`);
      const match = reply && /^MM(\d)\|(\d+)\|([^;]*);?$/.exec(reply);
      if (!match) return;
      const type = TYPES[match[1]];
      const param = Number(match[2]);
      const columns = /\[(\d{1,2})\]$/.exec(match[3]);
      const name = match[3].replace(/\[\d+\]$/, "").trim();
      if (type === "submenu") {
        if (depth < 3) await walk(path, [...names, name], depth + 1, columns ? Number(columns[1]) : 0);
        continue;
      }
      if (type === "application" || type === "info") continue;
      const options = type === "list" ? await listValues(param) : [];
      if (grid) {
        // Grid pages (Band config.) are per-band tables: every cell is listed read-only.
        for (let column = 0; column < Math.min(grid, 16); column++) {
          const cell = makeSetting({ path: `${path}[${column}]`, names: [...names, `${name} [${column + 1}]`], type, param, options }, rules);
          found.push({ ...cell, writable: false, readOnlyReason: "Band table cells are read-only remotely." });
        }
      } else found.push(makeSetting({ path, names: [...names, name], type, param, options }, rules));
    }
  }
  await walk("", [], 0);
  return found;
}

module.exports = { discoverQmxMenu, MM_CODEC, MM_RAW_MATCHER, MM_READ_LINE, QMX_NEVER, QMX_KEYING };
