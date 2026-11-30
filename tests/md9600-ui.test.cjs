const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("opengd77.html loads the MD-9600 scripts in a safe order with no inline script", () => {
  const html = read("opengd77.html");
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
  for (const src of html.match(/src="md9600-[^"]+\.js"/g)) assert.ok(fs.existsSync(path.join(__dirname, "..", src.slice(5, -1))), src);
  const at = name => html.indexOf(`src="${name}"`);
  assert(at("md9600-translations.js") > at("ui-translations.js") && at("md9600-translations.js") < at("ui-i18n.js"));
  assert(at("md9600-backup.js") > at("gd77-connector.js"));
  assert(at("md9600-gate.js") > at("md9600-backup.js"));
  assert(at("md9600-ui.js") > at("app.js"));
  const server = read("server.cjs");
  for (const name of ["md9600-backup.js", "md9600-gate.js", "md9600-ui.js", "md9600-translations.js"]) assert.match(server, new RegExp(`"${name}"`), name);
});

test("the panel placeholder exists only for the OpenGD77 page and the UI offers no install button", () => {
  const app = read("app.js");
  assert.match(app, /page === "opengd77" \? `<section class="panel" id="md9600-panel"/);
  const ui = read("md9600-ui.js");
  assert.match(ui, /CANDIDATA - NO FLASHEAR/);
  assert.match(ui, /RADIOAFICIÓN · HAZLO TÚ MISMO/);
  assert.match(ui, /https:\/\/bricohams\.org/);
  assert.doesNotMatch(ui, /(^|[^a-z])(flash|install|instalar)[A-Za-z]*\(/);
  assert.doesNotMatch(ui, /\.write\(|\.transferOut|dfu/i);
  assert.doesNotMatch(ui, /skipBackup|advanced\s*:|unchecked/);
});

test("translations cover es/en/fr/de without empty or duplicated entries and keep placeholders", () => {
  const entries = require("../md9600-translations.js");
  const seen = new Set();
  for (const entry of entries) {
    assert.equal(entry.length, 4);
    assert(entry.every(text => typeof text === "string" && text.length > 0), entry[0]);
    assert(!seen.has(entry[0]), `duplicate ${entry[0]}`);
    seen.add(entry[0]);
    const slots = text => (text.match(/\{\d\}/g) || []).sort().join();
    for (const text of entry.slice(1)) assert.equal(slots(text), slots(entry[0]), entry[0]);
  }
  // Every static label used by the panel is translated.
  const ui = read("md9600-ui.js");
  for (const label of ["Iniciar copia verificada (solo lectura)", "Comprobar condiciones (no instala nada)", "Confirmacion escrita", "Cancelar"]) {
    assert(ui.includes(label) && seen.has(label), label);
  }
});
