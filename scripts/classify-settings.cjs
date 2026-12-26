"use strict";
// One-off, re-runnable generator: writes an explicit "class" (rx | tx | power | never) onto every FTX-1 menu item
// (top-level "ftx1Classes", keyed by EX address) and every ic705-civ / ic7300-civ / yaesu-newcat-read setting in
// data/radio-settings-catalog.json. Rule order: exclusion -> keying -> power -> tx -> rx -> else never.
// Label patterns live in the catalog under "classes" (case-insensitive regex sources). Usage: node scripts/classify-settings.cjs [--check]
const fs = require("node:fs");
const path = require("node:path");
const radioSettings = require("../radio-settings.cjs");

const FILE = path.join(__dirname, "..", "data", "radio-settings-catalog.json");
const CIV_FAMILIES = ["ic705-civ", "ic7300-civ", "yaesu-newcat-read"];

// Rules live in radio-settings.cjs (classifyLabel) so discovered menus (QMX) classify the same way at runtime.
const classify = (item, rules) => radioSettings.classifyLabel(item.label, rules, { exclusion: Boolean(item.exclusion) });

function generate(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const rules = JSON.parse(text);
  const counts = {};
  const bump = (family, cls) => { counts[family] = counts[family] || { rx: 0, tx: 0, power: 0, never: 0 }; counts[family][cls]++; };

  const ftx1 = radioSettings.ftx1Settings({ ...rules, ftx1Classes: {} });
  const ftx1Lines = ftx1.map(item => {
    const cls = classify(item, rules);
    bump("ftx1-menu", cls);
    return `    "${item.read.slice(0, 8)}": "${cls}"`;
  });
  const ftx1Block = `  "ftx1Classes": {${eol}${ftx1Lines.join(`,${eol}`)}${eol}  },${eol}`;

  let next = text.replace(/ {2}"ftx1Classes": \{[\s\S]*?\r?\n {2}\},\r?\n/, "");
  next = next.replace(/( {2}"families": \{)/, `${ftx1Block}$1`);

  const byId = new Map();
  for (const family of CIV_FAMILIES) {
    for (const item of radioSettings.familySettings(family, { ...rules, ftx1Classes: {} })) byId.set(item.id, { family, item });
  }
  const stamp = (family, id, object) => {
    const found = byId.get(id);
    if (!found) throw new Error(`unknown setting ${id}`);
    const cls = classify(found.item, rules);
    bump(family, cls);
    return `${object.replace(/, "class": "[a-z]+"(?=\})/, "").replace(/\}$/, `, "class": "${cls}"}`)}`;
  };
  next = next.replace(/\{"sub": "([0-9A-Fa-f]+)"[^{}]*\}/g, (object, sub) => stamp("ic705-civ", `ic705-1a05-${sub}`, object));
  next = next.replace(/\{"id": "((?:ic7300|yaesu)\.[^"]+)"[^{}]*\}/g, (object, id) => stamp(id.startsWith("ic7300") ? "ic7300-civ" : "yaesu-newcat-read", id, object));
  return { text: next.replace(/\r?\n/g, eol), counts };
}

if (require.main === module) {
  const original = fs.readFileSync(FILE, "utf8");
  const { text, counts } = generate(original);
  JSON.parse(text);
  if (process.argv.includes("--check")) {
    if (text !== original) { console.error("catalog classes are out of date: run node scripts/classify-settings.cjs"); process.exit(1); }
  } else {
    fs.writeFileSync(FILE, text);
  }
  console.log(JSON.stringify(counts));
}

module.exports = { classify, generate };
