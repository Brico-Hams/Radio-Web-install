#!/usr/bin/env node
"use strict";
// Builds data/elecraft-k4-menu.json from the "ME (Menu Parameter)" list of the K4 Programmer's Reference, extracted
// with `pdftotext -raw` (the manual stays local, outside git). Only menu IDs and names are kept: value types and
// ranges come from MEDF on the radio, whose answer format the reference does not document, so the map is read-only.
// Usage: node scripts/build-elecraft-k4-menu.cjs <raw.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

function parseK4Menu(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n").map(line => line.trim());
  const start = lines.findIndex(line => /^Menu Entry\s+ID$/.test(line));
  if (start === -1) throw new Error("ME menu list not found");
  const items = [];
  for (const line of lines.slice(start + 1)) {
    if (/^MO \(Menu Open\)$/.test(line)) break;
    const row = /^(\S.*?)\s+(\d{4})$/.exec(line);
    if (!row) throw new Error(`unexpected line in the ME list: "${line.slice(0, 40)}"`);
    // Same item shape as the EX maps (radio-settings reads "<prefix><p1p2p3>;"); every K4 item is read-only text.
    items.push({ p1: row[2], p2: "", p3: "", group: "MENU", name: row[1].replace(/\s+/g, " "), digits: null, kind: "text", readOnly: true });
  }
  return items;
}

function check(items) {
  if (!items.length) throw new Error("no ME menu items found");
  const seen = new Set();
  for (const item of items) {
    if (!/^\d{4}$/.test(item.p1) || item.p1 === "0255") throw new Error(`bad ME id ${item.p1}`);
    if (seen.has(item.p1)) throw new Error(`duplicate ME${item.p1}`);
    seen.add(item.p1);
    if (!item.name) throw new Error(`no name for ME${item.p1}`);
  }
  return items;
}

if (require.main === module) {
  const [file, source] = process.argv.slice(2);
  if (!file || !source) throw new Error("usage: build-elecraft-k4-menu.cjs <raw.txt> <source>");
  const items = check(parseK4Menu(fs.readFileSync(file, "utf8")));
  const out = path.join(__dirname, "..", "data", "elecraft-k4-menu.json");
  const head = JSON.stringify({ format: "radicodex-elecraft-k4-menu", version: 1, prefix: "ME", valueSeparator: ".", source }).slice(0, -1);
  fs.writeFileSync(out, `${head},"items":[\n${items.map(item => JSON.stringify(item)).join(",\n")}\n]}\n`);
  console.log(`elecraft-k4: ${items.length} items`);
}

module.exports = { parseK4Menu, check };
