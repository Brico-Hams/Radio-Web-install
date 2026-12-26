"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../radio-core.js");
require("../planning-core.js");
require("../channel-templates.js");

const root = path.join(__dirname, "..");
const dir = path.join(root, "data/channel-templates");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const availability = JSON.parse(fs.readFileSync(path.join(dir, "availability.json"), "utf8"));
const available = availability.countries.map(country => country.code);

test("availability lists every country that has a repeater or an airport file on disk, and nothing else", () => {
  const onDisk = new Set(fs.readdirSync(dir).map(name => /^([A-Z]{2})(-airports)?\.json$/.exec(name)).filter(Boolean).map(match => match[1]));
  assert.deepEqual([...available].sort(), [...onDisk].sort());
  assert(available.length >= 49, `expected at least 49 countries, got ${available.length}`);
  for (const country of availability.countries) assert(country.repeaters > 0 || country.airports > 0, country.code);
  assert(availability.unavailable.length > 0 && availability.unavailable.every(entry => !available.includes(entry.code) && entry.reason), "unavailable countries carry a reason");
});

test("every available country loads on the web side without a repeater template", () => {
  const known = new Set(R.TEMPLATE_COUNTRIES.map(country => country.code));
  const server = require("../server.cjs").ALLOWED_FILES;
  for (const country of availability.countries) {
    assert(known.has(country.code), `${country.code} missing from channel-templates.js COUNTRIES`);
    const countryPath = path.join(dir, `${country.code}.json`), airportsPath = path.join(dir, `${country.code}-airports.json`);
    const template = fs.existsSync(countryPath) ? R.validateCountryTemplate(JSON.parse(fs.readFileSync(countryPath, "utf8")), country.code) : null;
    const airports = fs.existsSync(airportsPath) ? R.validateAirportTemplate(JSON.parse(fs.readFileSync(airportsPath, "utf8")), country.code) : null;
    const resolved = R.resolveCountryTemplate(template, airports);
    assert(resolved.regions.length > 0, country.code);
    assert.equal(Boolean(resolved.airportsOnly), !template, country.code);
    if (template) assert(server.includes(`data/channel-templates/${country.code}.json`), country.code);
    if (airports) {
      assert(server.includes(`data/channel-templates/${country.code}-airports.json`), country.code);
      assert(R.airportChannels(airports).every(channel => channel.rxOnly && channel.txLocked && channel.mode === "AM"), country.code);
    }
  }
  assert(server.includes("data/channel-templates/availability.json"));
});

test("desktop installers and the project export bundle every country file", () => {
  assert.match((read("scripts/build-installers.sh") + read("scripts/stage-app.sh")), /cp "\$root"\/data\/channel-templates\/\*\.json "\$destination\/data\/channel-templates\/"/);
  const exporter = read("scripts/export-project.cjs");
  assert.match(exporter, /channel-templates/);
  assert(new RegExp("channel-templates\\\\/\\[A-Za-z-\\]\\+\\\\.json").test(exporter) || /channel-templates\//.test(exporter));
});

test("Android bundles every country file and knows every available country", () => {
  const gradle = read("android/app/build.gradle.kts");
  assert.match(gradle, /include\("\*\.json"\)/);
  const excluded = /exclude\(([^)]*)\)/.exec(gradle.slice(gradle.indexOf("data/channel-templates")))[1];
  assert.equal(excluded.replace(/\s/g, ""), '"*-passes.json","satellites.json"');
  const kotlin = read("android/app/src/main/java/org/bricohams/radio/ChannelTemplates.kt");
  for (const code of available) assert(new RegExp(`[(\\s]"${code}" to |Country\\("${code}"`).test(kotlin), `${code} missing from ChannelTemplates.kt countries`);
  assert.match(read("android/app/src/main/java/org/bricohams/radio/TemplateActivity.kt"), /availability\(readAssetOrNull\("availability\.json"\)\)/);
});
