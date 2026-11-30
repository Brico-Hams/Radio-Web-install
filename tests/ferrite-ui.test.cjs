"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const U = require("../ferrite-ui.js");
const F = require("../ferrite-fpkg.js");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("form helpers accept only exact RT-950 values", () => {
  assert.equal(U.parseMHz("145,500"), 145500000);
  assert.equal(U.parseMHz("0.1"), 100000);
  assert.equal(U.parseMHz("145.500005"), null);
  assert.equal(U.parseMHz("abc"), null);
  assert.equal(U.formatMHz(433500000), "433.50000");
  assert.equal(U.parseHexKey("zz".repeat(16)), null);
  assert.equal(U.parseHexKey("ab".repeat(8)), null);
  assert.equal(U.parseHexKey("ab".repeat(16)).length, 16);
  assert.equal(U.hexToUid("04:a2:3b:1c"), "04:A2:3B:1C");
});

test("blank identity form is treated as unknown so installs fail closed", () => {
  const id = U.identityFromForm({ model: "Radtel RT-950 Pro", hwRev: "", abi: "", api: "", granted: "0", maxState: "", maxPayload: "" });
  assert.ok(Number.isNaN(id.hwRev) && Number.isNaN(id.sdkAbi));
  assert.throws(() => new F.PackageInstaller(id, []).preflight(new Uint8Array(4)), /IdentityUnknown/);
});

test("ferrite page is wired into the app shell, i18n and CSP", () => {
  const html = read("ferrite.html");
  assert.match(html, /<body data-page="ferrite">/);
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
  for (const src of html.match(/src="[^"]+\.js"/g)) assert.ok(fs.existsSync(path.join(__dirname, "..", src.slice(5, -1))), src);
  assert.ok(html.indexOf("ferrite-translations.js") < html.indexOf("ui-i18n.js"));
  const app = read("app.js");
  assert.match(app, /ferrite\.html/);
  assert.match(app, /mountFerriteUI/);
  const ids = new Set([...html.matchAll(/id="(fx-[a-z-]+)"/g)].map(m => m[1]));
  const ui = read("ferrite-ui.js");
  for (const m of ui.matchAll(/\$\("(fx-[a-z-]+)"\)/g)) assert.ok(ids.has(m[1]), "missing element " + m[1]);
});

test("translations cover es/en/fr/de with no empty or duplicated entries", () => {
  const entries = require("../ferrite-translations.js");
  const seen = new Set();
  for (const e of entries) {
    assert.equal(e.length, 4);
    assert.ok(e.every(s => typeof s === "string" && s.length > 0), e[0]);
    assert.ok(!seen.has(e[0]), "duplicate " + e[0]);
    seen.add(e[0]);
  }
  assert.ok(F.parseCatalog(read("ferrite-catalog.json")).apps.length === 0);
});
