"use strict";
// Virtual panel task 6: the console's Radio tab. Source checks, like the other console tests (no browser).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const catalog = require("../ui-translations.js");

const refreshBody = () => {
  const ui = read("remote-ui.js");
  const start = ui.indexOf("async function refreshSettings()");
  assert.ok(start > 0);
  return ui.slice(start).split(/\r?\n  }\r?\n/)[0];
};

test("the settings tab is called Radio and its new strings are translated", () => {
  const html = read("remote.html");
  assert.match(html, /aria-controls="panel-settings" tabindex="-1">Radio<\/button>/);
  for (const text of ["Recepción", "Transmisión", "Potencia", "Bloqueado", "Ajuste no aplicado.", "misma forma que el valor leído"]) {
    const flat = catalog.find(row => row[0] === text);
    assert.ok(flat ? flat.slice(1).every(value => value.trim()) : read("ui-translations.js").includes(`\n${text}|`), text);
  }
});

test("live refresh pauses while transmitting or tuning and only when the Radio tab is open", () => {
  const body = refreshBody();
  assert.match(body, /view\.state\?\.ptt \|\| view\.state\?\.tune\) return/);
  assert.match(body, /panel-settings"\)\.dataset\.active !== "true"/);
  assert.match(body, /view\.state\?\.ptt \|\| view\.state\?\.tune\) break/);
});

test("live refresh never touches the control being edited: it only writes the read-outs", () => {
  const body = refreshBody();
  assert.doesNotMatch(body, /\.value\s*=/);
  assert.match(body, /output\.textContent = /);
});

test("a refused write shows the central's reason instead of a generic text", () => {
  assert.match(read("remote-ui.js"), /notify\(error\.message \|\| "Ajuste no aplicado\."\)/);
});

test("the read button does not say just 'Leer' (German 'empty'), and fractional levels accept decimals", () => {
  const ui = read("remote-ui.js");
  assert.match(ui, /readButton\.textContent = "Leer valor";/);
  assert.ok(read("ui-translations.js").includes("\nLeer valor|Read value|"));
  assert.match(ui, /setting\.max - setting\.min <= 1 \? 0\.01 : 1/);
});
