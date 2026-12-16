#!/usr/bin/env node
"use strict";
// Builds data/elecraft-k3-menu.json from Table 5 (K3 MN values) of the K3S/K3/KX3/KX2 Programmer's Reference (the PDF
// stays local, outside git). pdftotext drops the mark that flags entries readable with MP: in the content stream it is
// the byte 0xE0 of the table font right after the entry name, so this script reads the page streams directly.
// The reference gives no value ranges for MP and the radio does not check them, so the map is read-only.
// Usage: node scripts/build-elecraft-k3-menu.cjs <reference.pdf> "<source document>"
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

// Positioned text runs ("x y cm BT ... /Font size Tf (...) Tj ET") of every Flate content stream, in page order.
function pageRuns(pdf) {
  const text = pdf.toString("latin1");
  const pages = [];
  const marker = /stream\r?\n/g;
  let match;
  while ((match = marker.exec(text))) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    if (end < 0 || !/FlateDecode/.test(text.slice(Math.max(0, match.index - 300), match.index))) continue;
    let body;
    try { body = zlib.inflateSync(pdf.subarray(start, end)).toString("latin1"); } catch { continue; }
    const runs = [];
    const op = /q\s+[\d.\s-]+?\s([\d.-]+)\s([\d.-]+)\s+cm\s+BT[\s\S]*?\/\w+\s+[\d.]+\s+Tf\s+([\s\S]*?)\s+T[jJ]\s+ET/g;
    let run;
    while ((run = op.exec(body))) runs.push({ x: Number(run[1]), y: Number(run[2]), t: [...run[3].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map(part => part[1]).join("") });
    if (runs.length) pages.push(runs);
  }
  return pages;
}

function lines(runs) {
  const rows = [];
  for (const run of [...runs].sort((a, b) => b.y - a.y)) {
    const row = rows.find(entry => Math.abs(entry.y - run.y) < 2.5);
    if (row) row.runs.push(run); else rows.push({ y: run.y, runs: [run] });
  }
  return rows.map(row => row.runs.sort((a, b) => a.x - b.x).map(run => run.t).join("").replace(/\s+/g, " ").trim());
}

function parseK3Menu(pdf) {
  const pages = pageRuns(pdf);
  const first = pages.findIndex(runs => runs.some(run => run.t === "ALARM") && runs.some(run => run.t === "000"));
  if (first < 0) throw new Error("Table 5 (K3 MN values) not found");
  const items = new Map();
  // Table 5 runs from ALARM to "Exit Menu 255" on one page (000-118; the next page is Table 6, KX3).
  const text = lines(pages[first]);
  const begin = text.findIndex(line => line.startsWith("ALARM"));
  const finish = text.findIndex((line, index) => index > begin && /Exit Menu\s*255/.test(line));
  if (begin < 0 || finish < 0) throw new Error("Table 5 bounds not found");
  for (const line of text.slice(begin, finish + 1)) {
    for (const [, raw, nnn] of line.matchAll(/(.+?)\s(\d{3})(?=\s|$)/g)) {
      if (nnn === "255" || items.has(nnn)) continue;
      const name = raw.replace(/\u00e0|\*/g, "").replace(/\s+/g, " ").trim();
      if (!name) continue;
      items.set(nnn, { mn: nnn, name, mp: raw.includes("\u00e0"), removed: raw.includes("*") });
    }
  }
  const list = [...items.values()].sort((a, b) => Number(a.mn) - Number(b.mn));
  for (let n = 0; n < list.length; n += 1) if (Number(list[n].mn) !== n) throw new Error(`Menu entry ${String(n).padStart(3, "0")} missing`);
  return list;
}

if (require.main === module) {
  const [file, source] = process.argv.slice(2);
  if (!file || !source) throw new Error("usage: build-elecraft-k3-menu.cjs <reference.pdf> <source>");
  const items = parseK3Menu(fs.readFileSync(file));
  const out = path.join(__dirname, "..", "data", "elecraft-k3-menu.json");
  const body = items.map(item => JSON.stringify(item)).join(",\n");
  fs.writeFileSync(out, `{"format":"radicodex-elecraft-k3-menu","version":1,"source":${JSON.stringify(source)},"items":[\n${body}\n]}\n`);
  console.log(`${items.length} entries, ${items.filter(item => item.mp).length} readable with MP -> ${path.relative(process.cwd(), out)}`);
}

module.exports = { parseK3Menu };
