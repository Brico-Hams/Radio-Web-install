"use strict";
// Renders the per-radio tables of docs/MATRIZ-CONEXION-REMOTA.md from the catalogue, the parity matrix and the settings maps.
// Usage: node scripts/connection-matrix.cjs        (rewrites the doc; tests/remote-parity.test.cjs checks it is current)
const fs = require("node:fs");
const path = require("node:path");
const { loadCatalog } = require("../remote-catalog.cjs");
const { loadParity, featureStates } = require("../remote-parity.cjs");
const radioSettings = require("../radio-settings.cjs");

const FILE = path.join(__dirname, "..", "docs", "MATRIZ-CONEXION-REMOTA.md");
const START = "<!-- connection-matrix:start -->";
const END = "<!-- connection-matrix:end -->";
const STATUS = { tested: "probada", expected: "esperada", beta: "beta" };
const SUPPORT = { ok: "sí", partial: "parcial", pendiente: "pendiente", na: "n/a" };
const LINK = { usb: "USB", lan: "LAN", wifi: "Wi-Fi" };
// Only what a dated record in this repository documents with the physical radio.
const PHYSICAL = {
  "yaesu-ftx-1": "CAT RX 2026-12-05 (RS-13e de `docs/VALIDACION-PRIMERA-VERSION.md`)",
  "qrplabs-qmx": "consola en RX y lectura de 541 ajustes (`docs/estado/INFORME-TX-REMOTA-2026-12-15.md`)",
  "dl2man-trusdx": "CAT desde PC 2026-11-01 (`docs/PRUEBAS-CAT-MULTIRADIO.md`)"
};

function render(catalog = loadCatalog(), parity = loadParity()) {
  const count = status => catalog.radios.filter(radio => radio.status === status).length;
  const hamlib = catalog.radios.filter(radio => radio.hamlibModel !== null).length;
  const lines = [START, "",
    `${catalog.radios.length} radios: ${count("tested")} probada, ${count("expected")} esperadas y ${count("beta")} beta. ${hamlib} usan Hamlib y ${catalog.radios.length - hamlib}, un puente CAT propio.`, "",
    "| Fabricante | Modelo | Enlaces | Hamlib | Catálogo | Frec./modo | S-meter | Audio RX | PTT (código) | Ajustes de menú | Radio simulada | Evidencia física |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const radio of [...catalog.radios].sort((a, b) => `${a.maker} ${a.model}`.localeCompare(`${b.maker} ${b.model}`, "es"))) {
    const state = featureStates(parity, radio.id);
    const settings = radioSettings.familySettings(radioSettings.familyOf(radio.id)).length;
    const simulated = radio.hamlibModel === null ? "puente propio (`remote-native-cat`)" : "Hamlib real (`radio-catalog-hamlib`)";
    lines.push(`| ${[radio.maker, radio.model, radio.links.map(link => LINK[link] || link).join(", "), radio.hamlibModel ?? "—", STATUS[radio.status],
      ...["freqMode", "smeter", "audioRx", "ptt"].map(feature => SUPPORT[state[feature].status]), settings || "—", simulated, PHYSICAL[radio.id] || "sin prueba"].join(" | ")} |`);
  }
  lines.push("", "### Notas por radio", "");
  for (const radio of catalog.radios) lines.push(`- **${radio.maker} ${radio.model}**: ${radio.notes_es}`);
  return [...lines, "", END].join("\n");
}

function update(text) {
  const from = text.indexOf(START); const to = text.indexOf(END);
  if (from < 0 || to < from) throw new Error(`${FILE}: faltan las marcas connection-matrix`);
  return text.slice(0, from) + render() + text.slice(to + END.length);
}

if (require.main === module) fs.writeFileSync(FILE, update(fs.readFileSync(FILE, "utf8").replace(/\r\n/g, "\n")));

module.exports = { FILE, update };
