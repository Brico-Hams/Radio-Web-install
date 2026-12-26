"use strict";

const { execFileSync } = require("node:child_process");
const { loadCatalog } = require("../remote-catalog.cjs");

const fields = ["Port type", "PTT type", "Can get Frequency", "Can set Frequency",
  "Can get Mode", "Can set Mode", "Can get PTT", "Can set PTT"];
const csv = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';

function run(rigctl, ...args) {
  return execFileSync(rigctl, args, { encoding: "utf8", windowsHide: true, timeout: 5000,
    stdio: ["ignore", "pipe", "pipe"] });
}

function audit(rigctl, catalog) {
  const version = run(rigctl, "-V").trim();
  const nativeProfiles = new Map([
    ["xiegu-g106", "Puente local G106; G106C pendiente"],
    ["quansheng-uv-k5", "Puente local CAT v1/v2"]
  ]);
  const listed = new Set();
  const rows = [];
  for (const line of run(rigctl, "-l").split(/\r?\n/)) {
    const row = /^\s*(\d+)\s+(.*?)\s{2,}(.*?)\s+(\S+)\s+(\S+)\s+(RIG_MODEL_\S+)\s*$/.exec(line);
    if (!row) {
      if (/^\s*\d+\s/.test(line)) throw new Error("Fila Hamlib sin interpretar: " + line);
      continue;
    }
    const [, number, manufacturer, model, backend, status, macro] = row;
    const id = Number(number);
    listed.add(id);
    const matching = catalog.radios.filter(radio => radio.hamlibModel === id).map(radio => radio.id).join(";");
    let capabilities = fields.map(() => "");
    let classification;
    try {
      const dump = run(rigctl, "-m", number, "-u");
      const values = new Map(dump.split(/\r?\n/).flatMap(line => {
        const match = /^([^:]+):\s*(.*)$/.exec(line);
        return match ? [[match[1].trim(), match[2].trim()]] : [];
      }));
      capabilities = fields.map(field => values.get(field) ?? "");
      const [transport, , getFreq, setFreq, getMode, setMode] = capabilities;
      if (id === 6) classification = "Solo pruebas; excluido por WSJT-X";
      else if (id === 1) classification = "WSJT-X None; sin equipo CAT";
      else if (matching) classification = "Perfil RadiCodex existente";
      else if (/^(RS-232|Serial)$/i.test(transport) && getFreq === "Y" && setFreq === "Y" &&
               getMode === "Y" && setMode === "Y") {
        classification = status === "Stable" ? "Candidato serie prioritario" : "Candidato serie experimental";
      } else if (getFreq === "Y" && setFreq === "Y") classification = "Revisar transporte y capacidades";
      else classification = "Control CAT parcial o no aplicable";
    } catch {
      classification = "No se pudo leer dump_caps";
    }
    rows.push([id, manufacturer, model, backend, status, macro, matching, classification, ...capabilities, version]);
  }
  if (rows.length === 0) throw new Error("rigctl no devolvio modelos interpretables.");
  for (const radio of catalog.radios) {
    if (listed.has(radio.hamlibModel)) continue;
    const classification = nativeProfiles.get(radio.id) ??
      (radio.hamlibModel === null ? "Sin backend Hamlib asignado" : "Backend ausente en este binario");
    rows.push([radio.hamlibModel, radio.maker, radio.model, "", radio.status, "", radio.id, classification,
      ...fields.map(() => ""), version]);
  }
  return [["ID", "Fabricante", "Modelo", "Version backend", "Estado", "Macro", "Perfil RadiCodex",
    "Evaluacion", ...fields, "Binario auditado"], ...rows].map(row => row.map(csv).join(",")).join("\n") + "\n";
}

if (require.main === module) {
  try { process.stdout.write(audit(process.argv[2] || "rigctl", loadCatalog())); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { audit };
