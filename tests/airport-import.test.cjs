"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../radio-core.js");
require("../planning-core.js");
require("../channel-templates.js");
const { convertAirportTemplate, nearestRegion, parseCsv } = require("../scripts/import-airport-templates.cjs");

const root = path.join(__dirname, "..");
const data = name => JSON.parse(fs.readFileSync(path.join(root, "data/channel-templates", `${name}.json`), "utf8"));
const IMPORTED = ["AT", "BE", "CH", "CY", "CZ", "DK", "EE", "HR", "IE", "ME", "MK", "MT", "NL", "NO", "PL", "PT", "RS", "SE", "SI"];

test("airport import re-binds unknown regions to the nearest catalogue region and counts rejected frequencies", () => {
  const template = { regions: [{ id: "XX-A", latitude: 0, longitude: 0 }, { id: "XX-B", latitude: 10, longitude: 10 }] };
  const source = { format: "bricohams-airport-template", version: 1, country: "XX", name: "X", fetchedAt: "2026-01-01T00:00:00.000Z",
    source: "s", airportsSource: "a", attribution: "t", license: "Public Domain", band: "b", coverage: "c",
    airports: { AAAA: { id: 1, name: "A", municipality: "m", regionId: "XX-B", latitude: 9, longitude: 9 },
      BBBB: { id: 2, name: "B", municipality: "m", regionId: "XX-ZZ", latitude: 1, longitude: 1 } },
    regions: { "XX-ZZ": "gone" }, frequencies: [{ id: 5, ident: "AAAA", type: "TWR", description: "", rx: "118.30000", icaoChannel: "118.300" }] };
  const out = convertAirportTemplate(source, template, [{ country: "XX", airport_ident: "AAAA", reason: "118.52 is neither a 25 kHz channel nor a valid 8.33 kHz channel name (offset 20 kHz)" }]);
  assert.equal(out.airports.AAAA.regionId, "XX-B");
  assert.equal(out.airports.AAAA.sourceRegionId, undefined);
  assert.equal(out.airports.BBBB.regionId, "XX-A");
  assert.equal(out.airports.BBBB.sourceRegionId, "XX-ZZ");
  assert.deepEqual(out.rejected, { total: 1, offGridOrDesignator: 1 });
  assert.equal(out.regions, undefined);
  assert.throws(() => convertAirportTemplate(source, template, [{ country: "XX", airport_ident: "A", reason: "other" }]));
  assert.equal(nearestRegion(template.regions, 8, 8).id, "XX-B");
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""",2\r\n'), [{ a: 'x, "y"', b: "2" }]);
});
const IMPORTED_AIRPORT_ONLY = ["AL", "AM", "AZ", "BA", "BG", "BY", "FI", "FO", "GE", "GG", "GI", "GR", "IM", "IS", "JE", "LT", "LU", "LV", "MD", "RO", "SK", "TR", "UA", "XK"];

test("airport-only countries load without a repeater template, with embedded regions and receive-only channels", () => {
  const coverage = new Map(data("coverage").countries.map(entry => [entry.code, entry]));
  // The daily refresh gives a country a template once its source publishes repeaters; without them it must have none.
  const airportOnly = IMPORTED_AIRPORT_ONLY.filter(code => coverage.get(code)?.status !== "ok");
  assert(airportOnly.length > 0);
  for (const code of airportOnly) {
    assert(!fs.existsSync(path.join(root, `data/channel-templates/${code}.json`)), `${code} must not ship a fake repeater template`);
    const airports = R.validateAirportTemplate(data(`${code}-airports`), code);
    const template = R.resolveCountryTemplate(null, airports);
    assert.equal(template.airportsOnly, true, code);
    assert.deepEqual(template.channels, [], code);
    const regions = new Set(template.regions.map(region => region.id));
    assert(Object.values(airports.airports).every(airport => regions.has(airport.regionId)), code);
    const channels = R.airportChannels(airports, new Map(template.regions.map(region => [region.id, region.name])));
    assert(channels.length > 0 && channels.every(channel => channel.rxOnly && channel.txLocked && channel.tx === channel.rx && channel.mode === "AM"), code);
  }
});

test("airports without a usable region fall into a no-region group instead of being dropped or invented", () => {
  const regions = R.noRegionId("GI");
  assert.equal(regions, "GI-NONE");
  const template = R.airportOnlyTemplate({ format: "bricohams-airport-template", version: 1, country: "GI", name: "X", fetchedAt: "2026-01-01T00:00:00.000Z",
    source: "s", airportsSource: "a", attribution: "t", license: "Public Domain", band: "b", coverage: "c",
    regions: [{ id: "GI-NONE", name: R.NO_REGION_NAME, latitude: 1, longitude: 2 }],
    airports: { AAAA: { id: 1, name: "A", municipality: "m", regionId: "GI-NONE", latitude: 1, longitude: 2 } },
    frequencies: [{ id: 5, ident: "AAAA", type: "TWR", description: "", rx: "118.30000" }] });
  assert.equal(template.regions[0].id, "GI-NONE");
  assert.deepEqual(template.channels, []);
});

test("imported European airport templates are RX-only airband data valid for RadiCodex", () => {
  for (const code of IMPORTED) {
    const file = R.validateAirportTemplate(data(`${code}-airports`), code);
    const template = R.validateCountryTemplate(data(code), code);
    const regions = new Set(template.regions.map(region => region.id));
    assert(file.frequencies.length > 0, code);
    assert(Object.values(file.airports).every(airport => regions.has(airport.regionId)), code);
    assert(file.frequencies.every(entry => Number(entry.rx) >= 118 && Number(entry.rx) <= 136.975), code);
    const channels = R.airportChannels(file, new Map(template.regions.map(region => [region.id, region.name])));
    assert(channels.length === file.frequencies.length && channels.every(channel => channel.rxOnly && channel.txLocked && channel.tx === channel.rx && channel.mode === "AM"), code);
  }
});
