#!/usr/bin/env node
"use strict";
// Builds data/icom-civ-menus/<model>.json from the "1A 05" rows of an Icom CI-V command table, extracted with
// `pdftotext -raw` (the manuals stay local, outside git). Only sub-command numbers, labels, value ranges and option
// names are kept. Usage: node scripts/build-icom-civ-menus.cjs <model-id> <raw.txt> "<source document>"
const fs = require("node:fs");
const path = require("node:path");

const ROW = /^(?:1A\*?\s*05\*?\s+|05\s+)?(\d{2}) ?(\d{2})\s+(.*)$/;
const DATA = /^(\d{2}(?: ?\d{2})?)\s*(?:~|to)\s*(\d{2}(?: ?\d{2})?)\s+(.*)$|^(\d{2}) ?(?:or|\/) ?(\d{2})\s+(.*)$|^see p\.?\s*[\d-]+\s+(.*)$|^(\d{2})\s+(\D.*)$/;
// "1A 05 0001 ...", "1A* 05 SET > Function" (a section heading), "1A 05* 0006 ...", or "05 00 01 ..." inside the 1A rows.
const START = /^1A\*?\s*05\*?\s+(?:\d{2} ?\d{2}\s|SET\b)|^05\s+00 01\s/;
const SECTION = /^(?:1A\*?\s*05\*?\s+)?SET\s*>\s*(.+?)\s*>?$/;
// The next command row ("1A 06 ...", "1B 00 ...", "21 00 ..."): a value line such as "20 min" is not one.
const END = /^(?:1A\*?\s*0[6-9A-F]|1[B-F]|2[0-9A-F])\s+0\d(?: ?\d\d)?\s/;
// Page furniture between table rows.
const NOISE = /^(?:Remote control|Cmd\.|D?\s*Command table|\d+(?:-\d+)?|[A-Z]{2,}(?: [A-Z]{2,})*)$/;
const OPTION_LINE = /^(\d{2})\s+(\D.*)$/;

const digitsOf = text => text.replace(/\s/g, "");

// "(00=OFF, 01=ON)", "(00=-5, 10=+5)", "(0000=Minimum to 0255=Maximum)": value=name pairs.
function options(text) {
  return [...text.matchAll(/(?:^|[(,\s])(\d{1,4})=\s*(.+?)(?=,\s*\d{1,4}=|\s+to\s+\d{1,4}=|\)\s*$|\)\s*\(|$)/g)]
    .map(match => [match[1], match[2].replace(/\)+$/, "").trim()]);
}

// Value rows of one item ("Band edge beep OFF", "Band edge beep ON"): the words they share name the item.
function commonLabel(names) {
  const words = names.map(name => name.split(/\s+/));
  const shared = [];
  for (let i = 0; words.every(list => list[i] !== undefined && list[i] === words[0][i]); i++) shared.push(words[0][i]);
  if (shared.length >= 2) return shared.join(" ");
  // Or the words they end with: "Time-Out Timer (CI-V) OFF" / "3 min. Time-Out Timer (CI-V)" share none at the start.
  const tail = [];
  for (let i = 1; words.every(list => list.length - i >= 0 && list[list.length - i] === words[0][words[0].length - i]); i++) tail.unshift(words[0][words[0].length - i]);
  if (tail.length >= 2) return tail.join(" ");
  const head = words[0].slice(0, -1);
  return head.length >= 2 && words.slice(1).every(list => list.join(" ").includes(head.join(" "))) ? head.join(" ") : null;
}

function cleanLabel(text) {
  const label = text.replace(/\uFFFD(?=\d)/g, "±").replace(/\.$/, "").replace(/\b(?:Send\/read|Sets or reads)\s+(?:the\s+)?/gi, "").replace(/^SET\s*>\s*/, "").replace(/\s+/g, " ").trim();
  const parts = label.split(/\s*>\s*/);
  return parts.length > 1 ? { group: parts[0], label: parts.slice(1).join(" > ") } : { group: "Menu", label };
}

function parse(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const start = lines.findIndex(line => START.test(line));
  if (start < 0) throw new Error("no 1A 05 table found");
  const items = [];
  let open = null;
  let last = -1;
  let group = null;
  const close = () => {
    if (!open) return;
    // Options printed on the label line: "memory name display setting (00=OFF, 01=ON)".
    const inline = /\s*(\((?:\s*\d{1,4}\s*=|.*\b\d{1,4}\s*=).*)$/.exec(open.label);
    if (inline) { open.desc = `${inline[1]} ${open.desc}`; open.label = open.label.slice(0, inline.index); }
    // Single-digit option values ("0=OFF") are written with the item's width.
    const pad = ([value, name]) => [value.length < (open.width || 2) ? value.padStart(open.width || 2, "0") : value, name];
    const described = options(open.desc).map(pad);
    const values = new Map([...open.extra.map(pad), ...described]);
    // Value rows of one item ("Band edge beep OFF" / "Band edge beep ON") are named by the words they share.
    const shared = open.single && open.extra.length > 1 ? commonLabel(open.extra.map(([, name]) => name)) : null;
    const named = cleanLabel(open.single ? shared || open.extra[0][1] : open.label);
    const item = { sub: open.sub, ...named, ...(named.group === "Menu" && open.group ? { group: open.group } : {}) };
    // Text of another row in the label ("... 0040 0000 to 0255 ...") or page furniture: the row is dropped, never guessed.
    if (/\b\d{4}\s+\d{2,4}\s*(?:to|~)|=|Cmd\.|Command table|see p\./.test(item.label)) { open = null; return; }
    const enumOf = list => {
      const sorted = [...list].sort(([x], [y]) => Number(x) - Number(y));
      // Every value has the item's width, or the row is not trusted for writes.
      return sorted.length >= 2 && sorted.every(([value]) => value.length === open.width) ? { kind: "enum", digits: open.width, options: sorted } : { kind: "composite" };
    };
    const count = open.range ? Number(open.range[1]) - Number(open.range[0]) + 1 : 0;
    if (open.see || (open.single && !shared)) Object.assign(item, { kind: "composite" });
    else if (open.single) Object.assign(item, enumOf(open.extra.map(pad).map(([value, name]) => [value, name.replace(shared, "").replace(/\s+/g, " ").trim() || name])));
    else if (open.pair || (open.range && values.size === count)) Object.assign(item, enumOf(values.entries()));
    else if (open.range) {
      const [min, max] = open.range.map(Number);
      // Mixed widths ("00 ~ 1850") or a range that does not fit its digits stay read-only.
      const fits = open.range[0].length === open.range[1].length && min < max && String(max).length <= open.width;
      Object.assign(item, fits ? { kind: "number", digits: open.width, min, max } : { kind: "composite" });
    } else Object.assign(item, { kind: "composite" });
    items.push(item);
    open = null;
  };
  const body = lines.slice(start);
  for (let index = 0; index < body.length; index++) {
    let line = body[index];
    if (END.test(line)) break;
    // A range split over two lines: "1A 05 0028 0000 to" / "0255 ...".
    if (/(?:~|\bto)$/.test(line) && /^\d{2}(?: ?\d{2})?\b/.test(body[index + 1] || "")) line = `${line} ${body[++index]}`;
    const row = ROW.exec(line);
    const data = row && DATA.exec(row[3]);
    const number = row ? Number(row[1] + row[2]) : NaN;
    if (row && data && number > last && number < last + 40) {
      close();
      last = number;
      const [, from, to, rangeLabel, a, b, pairLabel, seeLabel, single, singleLabel] = data;
      open = { sub: row[1] + row[2], desc: "", extra: [], group };
      if (from) Object.assign(open, { range: [digitsOf(from), digitsOf(to)], width: digitsOf(from).length, label: rangeLabel });
      else if (a) Object.assign(open, { pair: true, width: 2, label: pairLabel });
      else if (seeLabel) Object.assign(open, { see: true, label: seeLabel });
      else Object.assign(open, { width: 2, single: true, label: singleLabel, extra: [[single, cleanLabel(singleLabel).label]] });
      continue;
    }
    const section = SECTION.exec(line);
    if (section) { group = section[1]; continue; }
    if (!open || NOISE.test(line)) continue;
    const extra = OPTION_LINE.exec(line);
    if (extra && !/[()=]/.test(line.slice(0, 3))) {
      // A value row of the same item: "02 SET > Function > Band Edge Beep (02=ON (User))" or "01 Band edge beep ON".
      const named = options(line);
      if (named.length) open.extra.push(...named);
      else open.extra.push([extra[1], cleanLabel(extra[2]).label]);
      continue;
    }
    // Before the "(...)" description, a line continues the label ("Send/read the Duplex offset fre-" "quency").
    if (/^\(/.test(line) || open.desc || open.see) open.desc += ` ${line}`;
    else open.label = /-$/.test(open.label) ? open.label.slice(0, -1) + line : `${open.label} ${line}`;
  }
  close();
  return items;
}

function check(items) {
  const seen = new Set();
  for (const item of items) {
    if (!/^\d{4}$/.test(item.sub) || seen.has(item.sub)) throw new Error(`bad or repeated sub ${item.sub}`);
    seen.add(item.sub);
    if (!item.label) throw new Error(`no label for ${item.sub}`);
    if (item.kind === "number" && !(item.min < item.max && String(item.max).length <= item.digits)) throw new Error(`bad range for ${item.sub}`);
    if (item.kind === "enum" && new Set(item.options.map(([value]) => value)).size !== item.options.length) throw new Error(`repeated option in ${item.sub}`);
  }
  return items;
}

if (require.main === module) {
  const [model, file, source] = process.argv.slice(2);
  if (!/^[a-z0-9-]+$/.test(model || "") || !file || !source) throw new Error("usage: build-icom-civ-menus.cjs <model-id> <raw.txt> <source>");
  const items = check(parse(fs.readFileSync(file, "utf8")));
  const out = path.join(__dirname, "..", "data", "icom-civ-menus", `${model}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify({ format: "radicodex-icom-civ-menu", version: 1, model, source, items }, null, 0).replace(/\},\{"sub"/g, "},\n{\"sub\"").replace('"items":[', '"items":[\n')}\n`);
  console.log(`${model}: ${items.length} items (${items.filter(item => item.kind === "composite").length} composite)`);
}

module.exports = { parse, check, options };
