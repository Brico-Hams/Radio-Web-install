#!/usr/bin/env node
"use strict";
// Builds data/kenwood-ex-menus/ts-590s.json and ts-590sg.json from the two "EX Command Parameter List" tables of the
// TS-590S/TS-590SG PC Control Command Reference Guide (ts_590_g_pc_command_e, B5A-0316-00), extracted with
// `pdftotext -table` (the manual stays local, outside git). Only menu numbers, names and the printed choices are kept.
// The TS-590 reads "EX<P1:3><P2:00><P3:0><P4:0>;" and answers the value glued to it with a variable length, so the
// maps are read-only: the reference does not say how wide each written value must be.
// Usage: node scripts/build-kenwood-ts590-menus.cjs <table.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

const TABLES = {
  "ts-590s": { start: /^EX Command Parameter List \(for TS-590S\)$/, end: /^EX Command Parameter List \(for\s+TS-590SG\)$/, last: 87 },
  "ts-590sg": { start: /^EX Command Parameter List \(for\s+TS-590SG\)$/, end: /^FA \/ FB\s/, last: 99 }
};
// Rows whose name wraps across the neighbouring row in the PDF layout, checked by hand against the printed table.
const FIXES = {
  "ts-590s": {
    "042": { name: "Frequency correction for changing SSB to CW mode" },
    "043": { name: "Break-in null configuration at time of keying speed configuration" },
    "060": { desc: "OFF | ON" }
  },
  "ts-590sg": {
    // The table prints "Display brightness" for 000 too, but its P5 is the read-only version text (brightness is 002).
    "000": { name: "Version information" },
    "021": { name: "Maximum number of Quick Memory channels" },
    "022": { name: "Temporary variable of the standard/ Extention memory frequency" },
    "027": { name: "Auto mode change", desc: "OFF | ON" },
    "028": { name: "Low Cut/ Low Cut and Width/ Shift change (SSB)", desc: "1 (HI/LO) | 2 (WIDTH/SHIFT)" },
    "029": { name: "Low Cut/ Low Cut and Width/ Shift change (SSB-DATA)", desc: "1 (HI/LO) | 2 (WIDTH/SHIFT)" },
    "048": { name: "Frequency correction for changing SSB to CW mode" },
    "049": { name: "Break-in null configuration at time of keying speed configuration" },
    "092": { name: "Front panel MULTI/CH key assignment (exclude CW mode)" },
    "093": { name: "Front panel MULTI/CH key assignment (CW mode)" }
  }
};
// Key and PF assignments share one note in the table: a 3-digit function number from the instruction manual.
const KEY_FUNCTION = /PF .*function|Key function|MULTI\/CH key assignment/;
const KEY_DESC = "000 ~ 255 (3-digit): function number from the instruction manual; 255 = OFF";
const SKIP = /^\s*(?:- \d+ -|PC Control command\s+reference guide|Menu\s+Function\s+Command\s+Parameter\s+\(P5\)|\(P1\)\s+0\s+1)/;

function parseTs590Table(text, model) {
  const table = TABLES[model];
  if (!table) throw new Error(`Unknown TS-590 table ${model}`);
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const begin = lines.findIndex(line => table.start.test(line.trim()));
  if (begin < 0) throw new Error(`${model}: table not found`);
  let nameEnd = null;
  const rows = [];
  let pending = [];
  for (const line of lines.slice(begin + 1)) {
    if (table.end.test(line.trim())) break;
    // The "0" choice column starts where a choice cell can begin: everything left of it is the function name.
    const header = /^\(P1\)(\s+)0\s/.exec(line);
    if (header) { nameEnd = header[0].length - 2; continue; }
    if (!line.trim() || SKIP.test(line) || nameEnd === null) continue;
    const row = /^(\d{3})\s{2,}/.exec(line);
    const name = line.slice(row ? row[0].length : 0, nameEnd).trim();
    const rest = line.slice(nameEnd).trim().replace(/\s{2,}/g, " | ");
    if (row) {
      // A wrapped name printed above its number line ("Front panel MULTI/CH key" / "092 assignment ...") belongs to it.
      const lead = /^[a-z(]/.test(name) && pending.length ? pending.join(" ") + " " : "";
      if (!lead && pending.length && rows.length) rows.at(-1).name += ` ${pending.join(" ")}`;
      pending = [];
      rows.push({ p1: row[1], name: (lead + name).trim(), choices: rest ? [rest] : [] });
    } else if (rows.length) {
      if (name) pending.push(name);
      if (rest) rows.at(-1).choices.push(rest);
    }
  }
  if (pending.length && rows.length) rows.at(-1).name += ` ${pending.join(" ")}`;
  rows.forEach((row, index) => { if (Number(row.p1) !== index) throw new Error(`${model}: menu ${String(index).padStart(3, "0")} missing`); });
  if (rows.length !== table.last + 1) throw new Error(`${model}: ${rows.length} menus, expected ${table.last + 1}`);
  return rows.map(row => {
    const fix = FIXES[model][row.p1] || {};
    const name = fix.name || row.name.replace(/\s+/g, " ");
    const desc = fix.desc || (KEY_FUNCTION.test(name) ? KEY_DESC : row.choices.join(" | ").replace(/\s+/g, " ") || null);
    return { p1: row.p1, p2: "00", p3: "00", group: "MENU", name, desc, digits: null, kind: "text", readOnly: true };
  });
}

if (require.main === module) {
  const [file, source] = process.argv.slice(2);
  if (!file || !source) throw new Error("usage: build-kenwood-ts590-menus.cjs <table.txt> <source>");
  const text = fs.readFileSync(file, "utf8");
  for (const model of Object.keys(TABLES)) {
    const items = parseTs590Table(text, model);
    const out = path.join(__dirname, "..", "data", "kenwood-ex-menus", `${model}.json`);
    const body = items.map(item => JSON.stringify(item)).join(",\n");
    fs.writeFileSync(out, `{"format":"radicodex-kenwood-ex-menu","version":1,"model":"${model}","source":${JSON.stringify(source)},"valueSeparator":"","items":[\n${body}\n]}\n`);
    console.log(`${model}: ${items.length} menus -> ${path.relative(process.cwd(), out)}`);
  }
}

module.exports = { parseTs590Table };
