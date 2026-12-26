#!/usr/bin/env node
"use strict";
// Builds data/elecraft-{k3,kx3,kx2}-menu.json from Tables 5, 6 and 6A (MN values) of the K3S/K3/KX3/KX2 Programmer's Reference (the PDF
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

// Tables 5 (K3), 6 (KX3) and 6A (KX2) of the Programmer's Reference. A number with no name is unused on that radio.
// "*" means "removed" in Table 5 but "new KX2 entry" in Table 6A.
const TABLES = {
  k3: { title: /^Table 5 K3 MN values/, file: "elecraft-k3-menu.json", removedMark: true },
  kx3: { title: /^Table 6 KX3 MN values/, file: "elecraft-kx3-menu.json", removedMark: false },
  kx2: { title: /^Table 6A KX2 MN values/, file: "elecraft-kx2-menu.json", removedMark: false }
};

function parseElecraftMenu(pdf, model = "k3") {
  const table = TABLES[model];
  if (!table) throw new Error(`Unknown Elecraft menu table ${model}`);
  const page = pageRuns(pdf).map(lines).find(text => text.some(line => table.title.test(line)));
  if (!page) throw new Error(`${model} MN table not found`);
  const begin = page.findIndex(line => table.title.test(line));
  const header = page.findIndex((line, index) => index > begin && /^Entry nnn/.test(line));
  const finish = page.findIndex((line, index) => index > header && /Exit Menu\s*255/.test(line));
  if (header < 0 || finish < 0) throw new Error(`${model} MN table bounds not found`);
  const seen = new Set();
  const items = [];
  for (const line of page.slice(header + 1, finish + 1)) {
    let last = 0;
    for (const match of line.matchAll(/(?:^|\s)(\d{3})(?=\s|$)/g)) {
      const raw = line.slice(last, match.index);
      last = match.index + match[0].length;
      const nnn = match[1];
      if (nnn === "255") continue;
      if (seen.has(nnn)) throw new Error(`${model}: entry ${nnn} twice`);
      seen.add(nnn);
      const name = raw.replace(/\u00e0|\*/g, "").replace(/\s+/g, " ").trim();
      if (name) items.push({ mn: nnn, name, mp: raw.includes("\u00e0"), removed: table.removedMark && raw.includes("*") });
    }
  }
  const numbers = [...seen].map(Number).sort((a, b) => a - b);
  numbers.forEach((n, index) => { if (n !== index) throw new Error(`${model}: entry ${String(index).padStart(3, "0")} missing`); });
  return items.sort((a, b) => Number(a.mn) - Number(b.mn));
}

const parseK3Menu = pdf => parseElecraftMenu(pdf, "k3");

if (require.main === module) {
  const [file, source] = process.argv.slice(2);
  if (!file || !source) throw new Error("usage: build-elecraft-k3-menu.cjs <reference.pdf> <source>");
  const pdf = fs.readFileSync(file);
  const labels = { k3: "Table 5 (K3 MN values)", kx3: "Table 6 (KX3 MN values)", kx2: "Table 6A (KX2 MN values)" };
  for (const [model, table] of Object.entries(TABLES)) {
    const items = parseElecraftMenu(pdf, model);
    const out = path.join(__dirname, "..", "data", table.file);
    const body = items.map(item => JSON.stringify(item)).join(",\n");
    const format = model === "k3" ? "radicodex-elecraft-k3-menu" : `radicodex-elecraft-${model}-menu`;
    const label = model === "k3" ? source : source.replace(/Table 5 \(K3 MN values\)/, labels[model]);
    fs.writeFileSync(out, `{"format":"${format}","version":1,"source":${JSON.stringify(label)},"items":[\n${body}\n]}\n`);
    console.log(`${model}: ${items.length} entries, ${items.filter(item => item.mp).length} readable with MP -> ${path.relative(process.cwd(), out)}`);
  }
}

module.exports = { parseK3Menu, parseElecraftMenu, pageRuns, lines };
