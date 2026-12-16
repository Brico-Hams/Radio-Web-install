#!/usr/bin/env node
"use strict";
// Builds data/yaesu-ex-menus/<model>.json from the "Table 2 (MENU Chart)" of a Yaesu newCAT CAT manual, extracted
// with `pdftotext -raw` (the manuals stay local, outside git). Only menu numbers, labels, ranges and digit counts are
// kept. Usage: node scripts/build-yaesu-ex-menus.cjs <model-id> <raw.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

const P1_GROUP = /SETTING$/;
// Commands of the CAT table that follow the menu chart: the chart ends at the first one.
const CHART_END = /^(?:FA|FB|FN|FR|FS|FT|GT|ID|IF|IS|KM|KP|KR|KS|KY|LK|LM|MA|MB|MC|MD|MG|ML|MR|MS|MT|MW|MX|MZ|NA|NB|NL|NR|OI|OS|PA|PB|PC|PL|PR|PS|QI|QR|QS|RA|RC|RD|RF|RG|RI|RL|RM|RS|RT|RU|SC|SD|SF|SH|SM|SQ|SS|ST|SV|TS|TX|UL|UP|VD|VF|VG|VM|VR|VS|VX|XT|ZI)\s+[A-Z]/;

// The label ends at the first word that is a value: a number, a range sign, "N:", a unit or lower-case text.
// Labels may start with digits when letters follow (50M MAX POWER, 232C RATE).
const isValueWord = word => /^[-+~(]/.test(word) || /^\d+(?:[.,]\d+)?$/.test(word) || /:/.test(word) || /[a-z]/.test(word);

function parseMenuChart(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const items = [];
  let p1 = null; let p1Name = ""; let p2 = null; let p2Name = "";
  // P2 pages listed with no rows of their own share the rows of the next page (PRESET1..PRESET5 in the FT-710).
  let sharing = [];
  let rowsInPage = 0;
  let pending = null; // a number line waiting for its "(GROUP)" line
  let open = null; // an item whose digit count is on a later line
  const finish = digits => {
    open.digits = digits;
    for (const [code, name] of [...sharing, [p2, p2Name]]) items.push({ ...open, p2: code, group: `${p1Name} / ${name}` });
    rowsInPage++;
    open = null;
  };
  let inChart = false;
  for (const line of lines) {
    if (/^Table 2 \(MENU Chart\)$/.test(line)) { inChart = true; pending = null; continue; }
    // Page footer: the page number comes right before the running header.
    if (/^CAT \(Computer Aided Transceiver\) Operation$/.test(line)) { pending = null; continue; }
    if (!inChart || !line || /^P1 P2 P3 Function/.test(line) || /^\d+$/.test(line) && Number(line) > 99) continue;
    if (CHART_END.test(line) && items.length) break;
    if (/^\d{2}$/.test(line) && !open) { pending = line; continue; }
    const group = /^\(([A-Z0-9][^)]*)\)$/.exec(line);
    if (group && pending) {
      if (P1_GROUP.test(group[1])) { p1 = pending; p1Name = group[1]; p2 = null; p2Name = ""; sharing = []; }
      else {
        sharing = p2 !== null && rowsInPage === 0 && !open ? [...sharing, [p2, p2Name]] : [];
        p2 = pending; p2Name = group[1];
      }
      rowsInPage = 0;
      pending = null;
      continue;
    }
    if (open && /^[1-9]$/.test(line)) { finish(Number(line)); continue; }
    // A number on its own line followed by a label on the next lines (wrapped or spaced out letter by letter).
    if (pending && p1 && p2 && /^(?:[A-Z] )*[A-Z][A-Z0-9 .\/-]*$/.test(line)) {
      const name = /^(?:[A-Z] )+[A-Z]$/.test(line) ? line.replace(/ /g, "") : line;
      open = { p1, p2, p3: pending, group: `${p1Name} / ${p2Name}`, name, desc: "", wrapping: true };
      pending = null;
      continue;
    }
    if (pending) throw new Error(`unused menu number ${pending} before "${line.slice(0, 30)}"`);
    if (open?.wrapping && /^[A-Z][A-Z0-9 .\/-]*$/.test(line)) { open.name = `${open.name} ${line}`; continue; }
    if (open?.wrapping) {
      delete open.wrapping;
      const words = line.split(" ");
      const last = words.length > 1 && /^(?:[1-9]|1[0-2])$/.test(words[words.length - 1]) ? Number(words.pop()) : null;
      open.desc = words.join(" ");
      if (last !== null) finish(last);
      continue;
    }
    const item = /^(\d{2}) ([A-Z0-9].*)$/.exec(line);
    if (item && p1 && p2 && !/^\S*:/.test(item[2]) && !isValueWord(item[2].split(" ")[0])) {
      // A merged table cell: items with no range of their own (MIC P2..MIC DOWN) share the previous item's cell.
      if (open) {
        const last = items[items.length - 1 - sharing.length];
        if (open.desc || !last || last.name.split(" ")[0] !== open.name.split(" ")[0]) throw new Error(`no digit count for ${open.name}`);
        open.desc = last.desc;
        finish(last.digits);
      }
      const words = item[2].split(" ");
      let cut = words.findIndex(isValueWord);
      if (cut === -1) cut = words.length;
      const tail = words.slice(cut);
      const last = tail.length > 1 && /^(?:[1-9]|1[0-2])$/.test(tail[tail.length - 1]) ? Number(tail.pop()) : null;
      open = { p1, p2, p3: item[1], group: `${p1Name} / ${p2Name}`, name: words.slice(0, cut).join(" "), desc: tail.join(" ") };
      if (last !== null) finish(last);
      continue;
    }
    if (open) open.desc = `${open.desc} ${line}`.trim();
  }
  if (open) throw new Error(`no digit count for ${open.name}`);
  return items.map(classify);
}

// Older newCAT manuals (FT-991/FT-991A, FT-891) list one row per line under "P1 Function P2 Digits": "EX<P1><P2>;" with
// a 3-digit P1, or 4 digits (menu group + item) in the FT-891. Wrapped rows end with the digit count on its own line.
const FLAT_HEADER = /^P1 Function P2 ?Digits$/i; // "P2DIGITS" in the FTDX1200
const FLAT_FOOTER = /CAT Operation (?:Reference Book|Manual)$/i;
const NAME_UNIT = /^\d+(?:\.\d+)?MHz$/; // RPT SHIFT 28MHz: a band in the label, not a value

function flatRow(number, rest) {
  const words = rest.split(" ");
  // "OFF / 1 ~ 690 sec" and "OFF/1 - 690 sec" start a value even though OFF is upper case.
  let cut = words.findIndex((word, i) => i > 0 && /^OFF(?:\/|$)/.test(word) && (word !== "OFF" || words[i + 1]?.startsWith("/")) ||
    isValueWord(word) && !(i > 0 && NAME_UNIT.test(word) && i + 1 < words.length));
  if (cut === -1) cut = words.length;
  return { p1: number, p2: "", p3: "", group: "EX MENU", name: words.slice(0, cut).join(" "), desc: words.slice(cut).join(" ") };
}

function parseFlatMenu(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const items = [];
  let inTable = false;
  let afterFooter = false;
  let open = null;
  let last = null; // "P1 : 001-196 (MENU Number)": the chart may be split around other commands until this item
  let aside = false; // a command printed beside the chart, up to the page footer (EN ENCODE in the FTDX1200)
  for (const line of lines) {
    const range = /P1 :? ?\d{3,4} ?- ?(\d{3,4}) \(MENU Number\)$/.exec(line);
    if (range && !inTable) last = Number(range[1]);
    if (FLAT_HEADER.test(line)) { inTable = true; continue; }
    if (!inTable || !line) continue;
    if (FLAT_FOOTER.test(line)) { afterFooter = true; aside = false; continue; }
    if (aside || /^Table \d+$/.test(line)) continue;
    if (afterFooter && /^\d+$/.test(line)) { afterFooter = false; continue; }
    afterFooter = false;
    if (/^CAT \(Computer Aided Transceiver\) Operation$/.test(line)) continue;
    if ((CHART_END.test(line) || /^EN [A-Z]/.test(line)) && items.length) {
      if (last && Number(items.at(-1).p1) < last && !open) { aside = true; continue; }
      break;
    }
    if (open && /^\d{1,2}$/.test(line)) { items.push({ ...open, digits: Number(line) }); open = null; continue; }
    const row = /^(\d{3,4}) ([A-Z0-9].*)$/.exec(line);
    if (row) {
      if (open) throw new Error(`no digit count for ${open.name}`);
      // A row of dashes (RADIO ID) is shown by the radio but has no settable value.
      if (/(?: -){3,}$/.test(row[2])) { items.push({ ...flatRow(row[1], row[2].replace(/(?: -)+$/, "")), digits: null, readOnly: true }); continue; }
      const done = /^(.*) (\d{1,2})$/.exec(row[2]);
      if (done) items.push({ ...flatRow(row[1], done[1]), digits: Number(done[2]) });
      else open = flatRow(row[1], row[2]);
      continue;
    }
    if (open) { open.desc = `${open.desc} ${line}`.trim(); continue; }
    throw new Error(`unexpected line in the EX table: "${line.slice(0, 40)}"`);
  }
  if (open) throw new Error(`no digit count for ${open.name}`);
  return items.map(classify);
}

// Same item kinds as ftx1-menu.js: options ("0: OFF 1: ON"), signed, number or text.
function classify(item) {
  const options = [...item.desc.matchAll(/(?:^|\s)(\d{1,3}): (.+?)(?=\s+\d{1,3}: |$)/g)].map(match => [match[1], match[2].trim()]);
  // "01: 700 Hz ~ 67: 4000 Hz" is a range whose ends are labelled, not a list of choices.
  const range = options.some(([, label]) => /\s[~-]$/.test(label));
  // A value listed twice (RTTY SHIFT "1: 170 Hz 1: 200 Hz" in the FTDX1200 manual) cannot be decoded: kept as text.
  const unique = new Set(options.map(([value]) => value)).size === options.length;
  if (options.length >= 2 && !range && unique && options.every(([value]) => value.length === options[0][0].length)) return { ...item, kind: "enum", options };
  if (/^-\d+ [-~] -00 \(or \+00\) [-~] \+\d+/.test(item.desc) || /P[24]\s*=\s*-\d+/.test(item.desc)) return { ...item, kind: "signed" };
  if (/P[24]\s*=\s*\d+\s*[-~]\s*\d+/.test(item.desc) || /^\d+ [-~] \d+(?: \w+)?$/.test(item.desc)) return { ...item, kind: "number" };
  return { ...item, kind: "text" };
}

function check(items) {
  if (!items.length) throw new Error("no EX menu items found");
  const seen = new Set();
  for (const item of items) {
    const key = item.p1 + item.p2 + item.p3;
    if (seen.has(key)) throw new Error(`duplicate EX${key}`);
    seen.add(key);
    if (!item.name || !(Number.isInteger(item.digits) || item.readOnly && item.digits === null)) throw new Error(`incomplete EX${key}`);
  }
  if (items.every(item => item.p2 === "")) {
    // Flat menus: 3-digit numbers run 001, 002, ...; 4-digit ones run 01, 02, ... inside each 2-digit group.
    const pages = new Map();
    for (const item of items) {
      const page = item.p1.length === 4 ? item.p1.slice(0, 2) : "";
      pages.set(page, [...(pages.get(page) || []), Number(item.p1.length === 4 ? item.p1.slice(2) : item.p1)]);
    }
    for (const [page, numbers] of pages) numbers.forEach((n, i) => { if (n !== i + 1) throw new Error(`gap in EX${page}: ${numbers.join(",")}`); });
    return items;
  }
  // Within one P1/P2 page the P3 numbers run 01, 02, ... with no gap.
  const pages = new Map();
  for (const item of items) pages.set(item.p1 + item.p2, [...(pages.get(item.p1 + item.p2) || []), Number(item.p3)]);
  for (const [page, numbers] of pages) numbers.forEach((n, i) => { if (n !== i + 1) throw new Error(`gap in EX${page}: ${numbers.join(",")}`); });
  return items;
}

if (require.main === module) {
  const [model, file, source] = process.argv.slice(2);
  if (!/^[a-z0-9-]+$/.test(model || "") || !file || !source) throw new Error("usage: build-yaesu-ex-menus.cjs <model-id> <raw.txt> <source>");
  const text = fs.readFileSync(file, "utf8");
  const items = check(/^Table 2 \(MENU Chart\)$/m.test(text) ? parseMenuChart(text) : parseFlatMenu(text));
  const out = path.join(__dirname, "..", "data", "yaesu-ex-menus", `${model}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const head = JSON.stringify({ format: "radicodex-yaesu-ex-menu", version: 1, model, source }).slice(0, -1);
  fs.writeFileSync(out, `${head},"items":[\n${items.map(item => JSON.stringify(item)).join(",\n")}\n]}\n`);
  console.log(`${model}: ${items.length} items`);
}

module.exports = { parseMenuChart, parseFlatMenu, check };
