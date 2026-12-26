#!/usr/bin/env node
"use strict";
// Builds data/kenwood-ex-menus/<model>.json from the "EX Command Parameter Lists" of a Kenwood PC command reference
// (TS-890S, TS-990S), extracted with `pdftotext -table` (xpdf 4; the manuals stay local, outside git). P5 is the
// 3-digit index of the listed choice: "EX<P1><P2><P3> <P5>;". Only menu numbers, names and choice labels are kept.
// Usage: node scripts/build-kenwood-ex-menus.cjs <model-id> <table.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

const ROW = /^([01])\s+(\d{2}|--)\s+(\d{2}|-{1,2})\s{2,}/;
const PAGE_LINE = /^\s*(?:- \d+ -|PC\s+Control\s+command\s+reference\s+guide|Menu|Advanced\s+Menu|P5|EX Command\s+Parameter Lists|P2\s+is\s+any\s+value\.)\s*$|^\s*P1\s+P2\s+P3\s+Function/;
const TABLE_END = /^\s*PF\s+Key\s+Assignment\s+Lists/i;
// A choice label we trust: one word, "Type 2", or a number with an optional unit. Anything else (two-word labels,
// ranges, "007:" notes, characters lost in extraction) leaves the item read-only.
const LABEL_OK = /^(?:[A-Za-z][A-Za-z0-9.\/+-]*|[A-Z][a-z]+ \d{1,2}|[-+]?\d+(?:\.\d+)? ?(?:\[(?:Hz|kHz|MHz|ms|sec|min|dB|%|W)\])?)$/;

function cellsOf(text, offset) {
  const cells = [];
  for (const match of text.matchAll(/\S+(?: \S+)*/g)) {
    const cell = { x: offset + match.index, text: match[0] };
    // "15  [kHz]": a unit printed two spaces after its number belongs to the same cell.
    if (cell.text.startsWith("[") && cells.length) cells[cells.length - 1].text += ` ${cell.text}`;
    else cells.push(cell);
  }
  return cells;
}

function parseKenwoodTable(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex(line => /^EX Command\s+Parameter Lists$/.test(line.trim()));
  if (start === -1) throw new Error("EX Command Parameter Lists not found");
  const rows = [];
  const loose = [];
  let cols = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (TABLE_END.test(line)) break;
    if (!line.trim()) continue;
    if (/^\s+000\s+001\s+002/.test(line)) { cols = [...line.matchAll(/\d{3}/g)].map(match => match.index); continue; }
    if (PAGE_LINE.test(line) || !cols) continue;
    const boundary = cols[0] - 2; // values start at the "000" column; centred labels may start a little to its left
    const row = ROW.exec(line);
    if (!row) { loose.push({ at: i, name: line.slice(0, boundary).trim(), cells: cellsOf(line.slice(boundary), boundary) }); continue; }
    const value = line.slice(boundary).trim();
    if (/-/.test(row[3]) || /Does\s+not\s+correspond/.test(value)) { rows.push({ at: i, skip: true }); continue; }
    rows.push({
      at: i, p1: row[1], p2: row[2] === "--" ? "00" : row[2], p3: row[3], cols,
      name: line.slice(row[0].length, boundary).replace(/\s+/g, " ").trim(),
      // A name running into the value column cannot be split from its first label.
      ambiguous: /\S/.test(line[boundary - 1] || "") && /\S/.test(line[boundary] || ""),
      cells: cellsOf(line.slice(boundary), boundary)
    });
  }
  // Wrapped cells and names sit on lines of their own. A wrapped cell belongs to the neighbour row with a cell starting
  // in the same column when only one of them has one; otherwise both neighbours lose their choice list. A row with a
  // wrapped cell never keeps its list either (the label is longer than what we read). Names go to the nearer row.
  const startsAt = (row, x) => row && !row.skip && row.cells.some(cell => Math.abs(cell.x - x) <= 2);
  for (const line of loose) {
    const before = rows.filter(row => row.at < line.at).at(-1);
    const after = rows.find(row => row.at > line.at);
    for (const cell of line.cells) {
      const owners = [before, after].filter(row => startsAt(row, cell.x));
      for (const row of owners.length === 1 ? owners : [before, after]) if (row) row.ambiguous = true;
    }
    if (!line.name) continue;
    // A wrapped name continues below its row, unless the next row's own name is a tail ("Controls)", lower case).
    const tail = after && !after.skip && (/^[a-z]/.test(after.name) || /^[^(]*\)/.test(after.name));
    const target = tail ? after : before;
    if (!target || target.skip) continue;
    target.name = target === after ? `${line.name} ${target.name}` : `${target.name} ${line.name}`;
  }
  return rows.filter(row => !row.skip).map(toItem);
}

function toItem(row) {
  const labels = row.cells.map(cell => cell.text);
  const desc = labels.join(" | ");
  const base = { p1: row.p1, p2: row.p2, p3: row.p3, group: row.p1 === "1" ? "ADVANCED MENU" : "MENU", name: row.name, desc };
  const inColumns = row.cells.every((cell, k) => k < row.cols.length && cell.x >= row.cols[k] - 3 && (k + 1 >= row.cols.length || cell.x < row.cols[k + 1]));
  const clean = labels.length >= 2 && labels.every(label => LABEL_OK.test(label)) && new Set(labels).size === labels.length;
  if (row.ambiguous || !inColumns || !clean || /Reading command only/.test(desc)) return { ...base, digits: null, kind: "text", readOnly: true };
  return { ...base, digits: 3, kind: "enum", options: labels.map((label, k) => [String(k).padStart(3, "0"), label]) };
}

function check(items) {
  if (!items.length) throw new Error("no EX menu items found");
  const seen = new Set();
  for (const item of items) {
    const key = `${item.p1}${item.p2}${item.p3}`;
    if (!/^\d{5}$/.test(key)) throw new Error(`bad EX number ${key}`);
    if (seen.has(key)) throw new Error(`duplicate EX${key}`);
    seen.add(key);
    if (!item.name) throw new Error(`no name for EX${key}`);
    if (item.options && (item.digits !== 3 || item.readOnly)) throw new Error(`inconsistent EX${key}`);
  }
  return items;
}

if (require.main === module) {
  const [model, file, source] = process.argv.slice(2);
  if (!/^[a-z0-9-]+$/.test(model || "") || !file || !source) throw new Error("usage: build-kenwood-ex-menus.cjs <model-id> <table.txt> <source>");
  const items = check(parseKenwoodTable(fs.readFileSync(file, "utf8")));
  const out = path.join(__dirname, "..", "data", "kenwood-ex-menus", `${model}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const head = JSON.stringify({ format: "radicodex-kenwood-ex-menu", version: 1, model, source, valueSeparator: " " }).slice(0, -1);
  fs.writeFileSync(out, `${head},"items":[\n${items.map(item => JSON.stringify(item)).join(",\n")}\n]}\n`);
  console.log(`${model}: ${items.length} items, ${items.filter(item => item.options).length} with a choice list`);
}

module.exports = { parseKenwoodTable, check };
