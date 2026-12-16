#!/usr/bin/env node
"use strict";
// Builds data/yaesu-ex-menus/<model>.json from the "Table 2 (MENU Chart)" of a Yaesu newCAT CAT manual, extracted
// with `pdftotext -raw` (the manuals stay local, outside git). Only menu numbers, labels, ranges and digit counts are
// kept. Usage: node scripts/build-yaesu-ex-menus.cjs <model-id> <raw.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

const P1_GROUP = /SETTING$/;
// Misprints in the manuals, fixed by exact line. FT-2000: the high-range equalizer bandwidth is printed as a second
// "138"; the low/mid/high groups run BANDWIDTH, FREQUENCY, GAIN, BANDWIDTH, so it is 139.
// Rows shown as their raw value only, never written: values that differ by model variant (FT-2000 / FT-2000D,
// FTDX9000D-Contest / FTDX9000MP), that pack seven on/off bytes (FTDX9000 MY SCREEN, LEVEL INDICATOR), or whose
// numbering is doubtful (FTDX9000 RTTY MARK FREQUENCY "1: 1275 Hz 2: 2125 Hz" next to a misprinted row; FTDX5000: 0/1).
const RAW_ONLY_ROWS = { "ft-2000": ["143", "144", "147"], "ftdx9000": ["021", "022", "075", "170", "173"] };
const ERRATA = {
  "ft-2000": [["\n138 SPEECH PROCESSOR EQUAQLIZER BANDWIDTH 01 ~ 10 2\n", "\n139 SPEECH PROCESSOR EQUAQLIZER BANDWIDTH 01 ~ 10 2\n"]],
  // FTDX9000 (`pdftotext -raw`): the MP watts are printed on a line of their own that reads like a command ("FT DX"),
  // joined here to their row.
  "ftdx9000": [["\n170 MAXIMUM OUTPUT POWER LIMIT FT DX 9000D/Contest 0: 10 W 1: 50 W 2: 100 W 3: 200 W 1\nFT DX 9000MP 0: 50 W 1: 100 W 2: 200 W 3: 400 W\n", "\n170 MAXIMUM OUTPUT POWER LIMIT 9000D/Contest 0: 10 W 1: 50 W 2: 100 W 3: 200 W; 9000MP 0: 50 W 1: 100 W 2: 200 W 3: 400 W 1\n"],
    ["\n173 TUNER DRIVEING POWER FT DX 9000D/Contest 0: 10 W 1: 50 W 2: 100 W 3: 200 W 1\nFT DX 9000MP 0: 50 W 1: 100 W 2: 200 W 3: 400 W\n", "\n173 TUNER DRIVEING POWER 9000D/Contest 0: 10 W 1: 50 W 2: 100 W 3: 200 W; 9000MP 0: 50 W 1: 100 W 2: 200 W 3: 400 W 1\n"]]
};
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
const FLAT_HEADER = /^P1 Function P2(?: ?(Digits|BYTE))?$/i; // "P2DIGITS" in the FTDX1200, "P2 BYTE" in the FT-2000
// Without the digit column (FTDX3000/5000, FT-950) every row is one line and the item is read-only: a read needs no
// digit count, a write does.
const FLAT_FOOTER = /CAT Operation (?:Reference Book|Manual)$/i;
const NAME_UNIT = /^\d+(?:\.\d+)?MHz$/; // RPT SHIFT 28MHz: a band in the label, not a value

// "(VFO-B)", "(MID RANGE)", "(SSB)": an upper-case group in brackets is part of the name, not a value.
const nameGroup = (words, i) => {
  const end = words.findIndex((word, k) => k >= i && word.endsWith(")"));
  return end !== -1 && /^\([A-Z][A-Z0-9 -]*\)$/.test(words.slice(i, end + 1).join(" "));
};

function flatRow(number, rest) {
  // FTDX5000 spacing: "00~15", "OFF,01: 1500".
  const words = rest.replace(/\s*~\s*/g, " ~ ").replace(/,(?=\d{1,3}: )/g, ", ").split(" ");
  // Band words belong to the name: "28 MHz REPEATER SHIFT", "RPT SHIFT(28MHz)", "SCOPE FIX 1.8MHz" (not "1.800MHz ~").
  const bandWord = i => (NAME_UNIT.test(words[i]) && words[i + 1] !== "~" && i + 1 < words.length) ||
    /^[A-Z]+\(\d+(?:\.\d+)?MHz\)$/.test(words[i]) || (i === 1 && /^\d+(?:\.\d+)?$/.test(words[0]) && words[1] === "MHz");
  // "OFF / 1 ~ 690 sec" and "OFF/1 - 690 sec" start a value even though OFF is upper case.
  let cut = words.findIndex((word, i) => i > 0 && /^OFF(?:\/|$)/.test(word) && (word !== "OFF" || words[i + 1]?.startsWith("/")) ||
    i > 0 && isValueWord(word) && !bandWord(i) && !(word.startsWith("(") && nameGroup(words, i)));
  if (cut === -1) cut = words.length;
  return { p1: number, p2: "", p3: "", group: "EX MENU", name: words.slice(0, cut).join(" "), desc: words.slice(cut).join(" ") };
}

// `onStray(line)`: called for a line after a complete row that belongs to no row. The FT-2000 manual prints the end of
// long option lists that way, out of order; they cannot be attributed, so those items keep only their first-line options.
function parseFlatMenu(text, { onStray = null } = {}) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const items = [];
  let inTable = false;
  let afterFooter = false;
  let open = null;
  let last = null; // "P1 : 001-196 (MENU Number)": the chart may be split around other commands until this item
  let noDigits = false;
  let aside = false; // a command printed beside the chart, up to the page footer (EN ENCODE in the FTDX1200)
  // A row whose digit count never comes is an error, or with onStray a read-only item (FT-2000 BIAS LEVEL by model).
  const unfinished = () => {
    if (!onStray) throw new Error(`no digit count for ${open.name}`);
    onStray(`no digit count: ${open.p1} ${open.name}`);
    items.push({ ...open, digits: null, readOnly: true });
    open = null;
  };
  for (const line of lines) {
    const range = /P1 :? ?\d{3,4} ?- ?(\d{3,4}) \(MENU Number\)$/.exec(line);
    if (range && !inTable) last = Number(range[1]);
    const header = FLAT_HEADER.exec(line);
    if (header && !inTable) noDigits = !header[1];
    if (header) { inTable = true; aside = false; continue; } // the chart goes on after a command printed beside it
    if (!inTable || !line) continue;
    if (FLAT_FOOTER.test(line)) { afterFooter = true; aside = false; continue; }
    if (aside || /^Table \d+$/i.test(line)) continue;
    if (afterFooter && /^\d+$/.test(line)) { afterFooter = false; continue; }
    afterFooter = false;
    if (/^CAT \(Computer Aided Transceiver\) Operation$/i.test(line)) continue;
    if (last && items.length && !open && Number(items.at(-1).p1) >= last) break; // charts after the last item
    if ((CHART_END.test(line) || /^EN [A-Z]/.test(line)) && items.length) {
      if (last && Number(items.at(-1).p1) < last && !open) { aside = true; continue; }
      break;
    }
    if (open && /^\d{1,2}$/.test(line)) { items.push({ ...open, digits: Number(line) }); open = null; continue; }
    // "-TUNE DIAL": the manual's "µ-TUNE" loses its µ in the text extraction.
    const row = /^(\d{3,4}) ((?:u?[A-Z0-9]|-[A-Z]).*)$/.exec(line); // "uTUNE" is the manual's µTUNE
    if (row) {
      if (open) unfinished();
      // A row of dashes (RADIO ID) is shown by the radio but has no settable value.
      if (/(?: -){3,}$/.test(row[2])) { items.push({ ...flatRow(row[1], row[2].replace(/(?: -)+$/, "")), digits: null, readOnly: true }); continue; }
      if (noDigits) { items.push({ ...flatRow(row[1], row[2]), digits: null, readOnly: true }); continue; }
      const done = /^(.*) (\d{1,2})$/.exec(row[2]);
      if (done) items.push({ ...flatRow(row[1], done[1]), digits: Number(done[2]) });
      else open = flatRow(row[1], row[2]);
      continue;
    }
    if (open) { open.desc = `${open.desc} ${line}`.trim(); continue; }
    if (onStray && items.length) { onStray(line); continue; }
    throw new Error(`unexpected line in the EX table: "${line.slice(0, 40)}"`);
  }
  if (open) unfinished();
  return items.map(classify);
}

// FT-450D "TABLE 2" (`pdftotext -layout`): the P2 column is printed out of step with the rows (first beside every
// other row, then the rest below the table), but in row order. The P2 cells are taken in order and must number exactly
// as many as the rows. The manual gives no digit column: the digit count is the width of the zero-padded values
// ("0: OFF" 1, "00 ~ 12" 2); a cell with tables, dashes or mixed widths stays read-only text.
const SPLIT_HEADER = /^P1 FUNCTION\s+P2$/;
function parseSplitColumn(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => SPLIT_HEADER.test(line.trim()));
  if (start === -1) throw new Error("FT-450D TABLE 2 header not found");
  const column = lines[start].indexOf("P2");
  const rows = [];
  const cells = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*Page \d+\s/.test(line)) break;
    if (!line.trim()) continue;
    const row = /^(\d{3}) (\S.*)$/.exec(line.slice(0, column).trimEnd());
    if (row) rows.push({ p1: row[1], name: row[2].trim() });
    else if (line.slice(0, column).trim()) throw new Error(`unexpected line in TABLE 2: "${line.trim().slice(0, 40)}"`);
    const cell = line.slice(column).trim();
    if (cell) cells.push(cell.replace(/\s+/g, " "));
  }
  if (rows.length !== cells.length) throw new Error(`TABLE 2: ${rows.length} rows but ${cells.length} P2 cells`);
  return rows.map((row, i) => {
    const item = classify({ p1: row.p1, p2: "", p3: "", group: "EX MENU", name: row.name, desc: cells[i] });
    const widths = new Set(item.kind === "enum" ? item.options.map(([value]) => value.length)
      : [...cells[i].replace(/\([^)]*\)/g, "").matchAll(/[+-]?\d+/g)].map(match => match[0].length));
    // "00 - 02: 400 Hz 03 - 04: 500 Hz" (CW PITCH) groups values per label: not a list of choices.
    const grouped = /\d+ - \d+:/.test(cells[i]);
    if (/^Not Used$/i.test(row.name) || grouped || item.kind === "text" || widths.size !== 1) {
      const { options, ...rest } = item;
      return { ...rest, kind: "text", digits: null, readOnly: true };
    }
    return { ...item, digits: [...widths][0] };
  });
}

// Same item kinds as ftx1-menu.js: options ("0: OFF 1: ON"), signed, number or text.
function classify(item) {
  const options = [...item.desc.matchAll(/(?:^|\s)(\d{1,3}): (.+?)(?=\s+\d{1,3}: |$)/g)].map(match => [match[1], match[2].trim().replace(/,$/, "")]);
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
  let text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  for (const [wrong, right] of ERRATA[model] || []) {
    if (!text.includes(wrong)) throw new Error(`erratum not found in ${file}: ${wrong}`);
    text = text.replace(wrong, right);
  }
  const stray = [];
  const items = check(/^Table 2 \(MENU Chart\)$/m.test(text) ? parseMenuChart(text)
    : /^\s*P1 FUNCTION\s+P2\s*$/m.test(text) ? parseSplitColumn(text) : parseFlatMenu(text, { onStray: line => stray.push(line) }));
  for (const [i, item] of items.entries()) {
    if (!(RAW_ONLY_ROWS[model] || []).includes(item.p1)) continue;
    const { options, ...rest } = item;
    items[i] = { ...rest, kind: "text", readOnly: true };
  }
  if (stray.length) console.warn(`${model}: ${stray.length} wrapped option lines not attributed (items keep their first-line options)`);
  const out = path.join(__dirname, "..", "data", "yaesu-ex-menus", `${model}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const head = JSON.stringify({ format: "radicodex-yaesu-ex-menu", version: 1, model, source }).slice(0, -1);
  fs.writeFileSync(out, `${head},"items":[\n${items.map(item => JSON.stringify(item)).join(",\n")}\n]}\n`);
  console.log(`${model}: ${items.length} items`);
}

module.exports = { parseMenuChart, parseFlatMenu, parseSplitColumn, check };
