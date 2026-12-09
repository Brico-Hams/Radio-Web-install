"use strict";

const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

function readInventory(csv) {
  return csv.trimEnd().split(/\r?\n/).slice(1).map(line => {
    const row = Array.from(line.matchAll(/"((?:[^"]|"")*)"/g), match => match[1].replaceAll('""', '"'));
    const [number, maker, model, , status, macro, , evaluation, port, , getFrequency, setFrequency, getMode, setMode] = row;
    if (!/^RIG_MODEL_[A-Z0-9_]+$/i.test(macro ?? "")) return null;
    const id = Number(number);
    const measured = evaluation !== "No se pudo leer dump_caps";
    return { id, maker, model, status, macro, port: measured ? port : null,
      getFrequency: getFrequency === "Y", setFrequency: setFrequency === "Y",
      getMode: getMode === "Y", setMode: setMode === "Y" };
  }).filter(Boolean);
}

if (require.main === module) {
  const csv = fs.readFileSync(path.join(root, "docs", "WSJTX-3.0.2-RadiCodex.csv"), "utf8");
  const inventory = readInventory(csv);
  if (!inventory.length || new Set(inventory.map(radio => radio.id)).size !== inventory.length) throw Error("Inventario CAT invalido.");
  fs.writeFileSync(path.join(root, "data", "local-hamlib-radios.json"),
    '[\n' + inventory.map(radio => '  ' + JSON.stringify(radio)).join(',\n') + '\n]\n');
}

module.exports = { readInventory };
