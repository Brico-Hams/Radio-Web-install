#!/usr/bin/env node
"use strict";
// Offline build of data/channel-templates/availability.json: the single list of countries the web page, the desktop
// app and the Android app offer. A country is available when it has a repeater template (coverage "ok") OR airport data.
// Airport-only countries have no repeater channels (never empty or invented ones); their regions come from the airport file.
const fs = require("fs");
const path = require("path");
const R = require("../radio-core.js");
require("../planning-core.js");
require("../channel-templates.js");

const DIRECTORY = path.join(__dirname, "..", "data", "channel-templates");

function buildAvailability(directory = DIRECTORY) {
  const read = name => {
    const file = path.join(directory, `${name}.json`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  };
  const coverage = read("coverage");
  const status = new Map((coverage?.countries || []).map(entry => [entry.code, entry.status]));
  const countries = [], unavailable = [];
  for (const country of R.TEMPLATE_COUNTRIES) {
    const template = read(country.code), airports = read(`${country.code}-airports`);
    const repeaters = Boolean(template) && (!status.size || status.get(country.code) === "ok");
    const airportCount = airports ? Object.keys(airports.airports).length : 0;
    if (!repeaters && !airportCount) { unavailable.push({ code: country.code, name: country.name, reason: "sin plantilla de repetidores ni datos de aeropuertos" }); continue; }
    const regions = repeaters ? R.validateCountryTemplate(template, country.code).regions : R.airportOnlyTemplate(airports).regions;
    countries.push({ code: country.code, name: country.name, pmr: country.pmr, repeaters: repeaters ? template.channels.length : 0,
      airports: airportCount, airportFrequencies: airports ? airports.frequencies.length : 0, regions: regions.length,
      noRegionGroup: regions.some(region => region.id === R.noRegionId(country.code)), source: repeaters ? (airportCount ? "repeaters+airports" : "repeaters") : "airports" });
  }
  return { format: "bricohams-template-availability", version: 1, rxOnly: true, countries, unavailable };
}

if (require.main === module) {
  const index = buildAvailability();
  fs.writeFileSync(path.join(DIRECTORY, "availability.json"), JSON.stringify(index, null, 2) + "\n");
  console.log(`${index.countries.length} countries available, ${index.unavailable.length} without data: ${index.unavailable.map(entry => entry.code).join(" ")}`);
}

module.exports = { buildAvailability };
