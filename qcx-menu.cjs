"use strict";
// QCX / QCX+ configuration menu over CAT (QRP Labs "QCX operating manual", firmware 1.08/1.09, section "QM: QCX+ Menu").
// The menu is discovered from the radio: "QMm?ss;" gives the title, value and (list items) the "#"-list of values;
// "QMm.ss;" gives the value alone; "QMm.ssv;" sets it, v being the index in the list. A QDX does not know QM and
// answers "?;": its menu stays empty.
const radioSettings = require("./radio-settings.cjs");
const { QMX_NEVER, QMX_KEYING } = require("./qmx-menu.cjs");

const SOURCE = "QCX operating manual fw 1.08/1.09, QM command (discovered from the radio)";
// Reads: QMm?ss (verbose) and QMm.ss (value). Sets: QMm.ss<list index>. Nothing else crosses the raw path.
const QM_RAW_MATCHER = /^QM\d(?:\?\d\d|\.\d\d(?:\d{1,2})?)$/;
const QM_READ_LINE = /^W QM\d[?.]\d\d; ;$/;
const MAX_QUERIES = 400;
// Main menus by number in the manual (fw 1.08/1.09): 2 Messages (stored CW, interval, repeats), 6 Beacon, 8 Alignment and
// 9 Test equipment send or calibrate by themselves: never written remotely. 5 Decoder is receive only.
const NEVER_MENUS = new Set([2, 6, 8, 9]);
const RX_MENUS = new Set([5]);

const strip = reply => String(reply ?? "").replace(/[\0\r\n]/g, "").trim();
const unanswered = text => text === null || text === "" || text === "?;" || text === "?";

const QM_CODEC = {
  readCommand: setting => setting.read,
  writeCommand(setting, value) {
    const index = (setting.options || []).findIndex(option => option.value === value);
    if (index < 0) throw new Error("Value not in the radio's list.");
    return setting.write.replace("<value>", String(index));
  },
  parse(setting, reply) {
    const text = strip(reply);
    if (unanswered(text)) return null;
    const match = /^QM(\d)\.(\d{1,2}) \.(.*?);?$/.exec(text);
    if (!match || `${match[1]}.${match[2].padStart(2, "0")}` !== setting.read.slice(2)) throw new Error("Unexpected QM reply.");
    return match[3];
  },
  checkAck: null
};

function classOf(menu, title, rules) {
  if (NEVER_MENUS.has(menu) || QMX_NEVER.test(title) || radioSettings.classifyExclusion(title, rules)) return { cls: "never", excluded: true };
  if (QMX_KEYING.test(title)) return { cls: "never", excluded: false };
  if (RX_MENUS.has(menu)) return { cls: "rx", excluded: false };
  return { cls: radioSettings.classifyLabel(title, rules, { fallback: "tx" }), excluded: false };
}

// Verbose reply "QMm.s t.v[.l]": the value is known from the short query, so the title is what comes before ".v"
// (titles may hold periods, "Dbl. click"), and a list follows only when it names that value.
function splitVerbose(body, value) {
  if (body.endsWith(`.${value}`)) return { title: body.slice(0, -value.length - 1), list: null };
  for (let at = body.lastIndexOf(`.${value}.`); at >= 0; at = body.lastIndexOf(`.${value}.`, at - 1)) {
    const list = body.slice(at + value.length + 2).split("#");
    if (list.includes(value)) return { title: body.slice(0, at), list };
    if (at === 0) break;
  }
  return null;
}

function makeSetting(menu, sub, title, list, rules) {
  const key = `${menu}.${String(sub).padStart(2, "0")}`;
  const { cls, excluded } = classOf(menu, title, rules);
  const base = {
    id: `qm-${key}`, label: title, group: `QCX menu ${menu}`, read: `QM${key}`, write: `QM${key}<value>`, codec: QM_CODEC,
    class: cls, source: SOURCE, risk: "low", writable: false, readOnlyReason: null
  };
  if (!list) return { ...base, type: "string", readOnlyReason: "The radio reports no list or range for this item." };
  const setting = { ...base, type: "enum", options: list.map(value => ({ value, label: value })) };
  if (list.length > 100) return { ...setting, readOnlyReason: "List too long to index." };
  if (excluded) return { ...setting, readOnlyReason: "Messages, beacon, alignment or test item: not changed remotely." };
  if (cls === "never") return { ...setting, readOnlyReason: "Not changed remotely." };
  if (cls === "power") return { ...setting, readOnlyReason: "RF power is not written from the settings panel." };
  return { ...setting, writable: true };
}

// `query(command)` resolves with the raw reply, or null when refused.
async function discoverQcxMenu(query, { rules = radioSettings.loadRules(), maxQueries = MAX_QUERIES } = {}) {
  let queries = 0;
  const ask = async command => {
    if (++queries > maxQueries) throw new Error("QCX menu discovery: too many queries.");
    const text = strip(await query(command));
    return unanswered(text) ? null : text;
  };
  const found = [];
  for (let menu = 1; menu <= 9; menu++) {
    let sub = 1;
    for (; sub <= 40; sub++) {
      const ss = String(sub).padStart(2, "0");
      const verbose = await ask(`QM${menu}?${ss}`);
      if (!verbose) break;
      const short = await ask(`QM${menu}.${ss}`);
      const head = `QM${menu}.${sub} `;
      const value = short && /^QM\d\.\d{1,2} \.(.*?);?$/.exec(short)?.[1];
      if (!verbose.startsWith(head) || value === undefined || value === null) continue;
      const parts = splitVerbose(verbose.slice(head.length).replace(/;$/, ""), value);
      if (parts) found.push(makeSetting(menu, sub, parts.title, parts.list, rules));
    }
    if (sub === 1) break; // menus are numbered without gaps
  }
  return found;
}

module.exports = { discoverQcxMenu, QM_CODEC, QM_RAW_MATCHER, QM_READ_LINE };
