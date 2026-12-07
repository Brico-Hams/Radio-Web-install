"use strict";
const fs = require("node:fs");
const path = require("node:path");
const R = require("../radio-core.js");
require("../planning-core.js");
require("../channel-templates.js");

const REPEATERS = "https://hearham.com/api/repeaters/v1";
const BOUNDARIES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson";
const PERMISSION = "https://hearham.com/repeaters";
const AIRPORTS = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const AIRPORT_FREQUENCIES = "https://davidmegginson.github.io/ourairports-data/airport-frequencies.csv";
// Airports and satellite passes exist only for the first seven countries; every loader treats them as optional elsewhere.
const AIRPORT_COUNTRIES = Object.freeze(["ES", "GB", "US", "DE", "FR", "HU", "IT"]);
function insideRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i], [previousX, previousY] = ring[j];
    if ((y > point[1]) !== (previousY > point[1]) &&
      point[0] < (previousX - x) * (point[1] - y) / (previousY - y) + x) inside = !inside;
  }
  return inside;
}
function geometryContains(point, geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(rings => insideRing(point, rings[0]) && !rings.slice(1).some(ring => insideRing(point, ring)));
}
function prepareRegions(features) {
  const countries = new Set(R.TEMPLATE_COUNTRIES.map(country => country.code));
  return features.filter(feature => countries.has(feature.properties.iso_a2)).flatMap(feature => {
    const p = feature.properties;
    // Features without an ISO 3166-2 id of their own country or without a centre cannot be validated; they are skipped, never guessed.
    if (!["Polygon", "MultiPolygon"].includes(feature.geometry?.type) || typeof p.iso_3166_2 !== "string" ||
      !p.iso_3166_2.startsWith(`${p.iso_a2}-`) || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return [];
    const coordinates = feature.geometry.coordinates.flat(feature.geometry.type === "Polygon" ? 1 : 2);
    return [{ id: p.iso_3166_2, name: p.name || p.name_en || p.iso_3166_2, country: p.iso_a2, latitude: p.latitude, longitude: p.longitude,
      geometry: feature.geometry, bbox: coordinates.reduce((box, [x, y]) =>
        [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)],
      [Infinity, Infinity, -Infinity, -Infinity]) }];
  }).filter((region, index, all) => all.findIndex(other => other.id === region.id) === index);
}
function buildTemplates(rows, features, now = Date.now()) {
  R.assert(Array.isArray(rows) && rows.length > 0 && rows.length <= 100000 && Array.isArray(features),
    "Respuesta de catalogo no valida.");
  const regions = prepareRegions(features);
  const output = R.TEMPLATE_COUNTRIES.map(country => ({
    format: "bricohams-country-template", version: 1, country: country.code, name: country.name,
    fetchedAt: new Date(now).toISOString(), source: REPEATERS,
    attribution: "HearHam.com; Natural Earth administrative boundaries (public domain).",
    permission: PERMISSION, boundaries: BOUNDARIES,
    coverage: "Available operational FM entries from HearHam; not a complete national register. Region assignment uses approximate coordinates and Natural Earth boundaries.",
    regions: regions.filter(region => region.country === country.code).map(({ geometry, bbox, country: code, ...region }) => region),
    channels: [], rejected: 0
  }));
  const seen = new Set();
  for (const row of rows) {
    if (row.mode !== "FM" || Number(row.operational) !== 1 || !Number.isFinite(row.latitude) ||
      !Number.isFinite(row.longitude) || Math.abs(row.latitude) > 90 || Math.abs(row.longitude) > 180) continue;
    const point = [row.longitude, row.latitude];
    const region = regions.find(entry => point[0] >= entry.bbox[0] && point[0] <= entry.bbox[2] &&
      point[1] >= entry.bbox[1] && point[1] <= entry.bbox[3] && geometryContains(point, entry.geometry));
    if (!region) continue;
    const file = output.find(entry => entry.country === region.country);
    const rx = row.frequency / 1e6, tx = (row.frequency + row.offset) / 1e6;
    if (!Number.isInteger(row.id) || !Number.isInteger(row.frequency) || row.frequency % 10 !== 0 ||
      !Number.isInteger(row.offset) || row.offset % 10 !== 0 ||
      !Number.isFinite(rx) || !Number.isFinite(tx) || (rx < 350) !== (tx < 350) ||
      typeof row.callsign !== "string" || !row.callsign.trim() ||
      ![rx, tx].every(value => value >= 136 && value <= 174 || value >= 400 && value <= 470) ||
      seen.has(row.id)) { file.rejected++; continue; }
    seen.add(row.id);
    file.channels.push({
      key: `hearham:${row.id}`, name: R.asciiName(row.callsign), callsign: row.callsign,
      rx: rx.toFixed(5), tx: tx.toFixed(5), mode: 0, rxOnly: true,
      country: file.country, region: region.name, regionId: region.id, city: String(row.city || "").slice(0, 120),
      zone: `${file.country} ${region.name}`, latitude: row.latitude, longitude: row.longitude,
      tone: String(row.encode || ""), source: `https://hearham.com/repeaters/${row.id}`,
      notes: "RX only; nominal TX and published tone are reference information, not enabled. Verify local activity, restrictions and licence."
    });
  }
  for (const file of output) {
    file.regions.sort((a, b) => a.name.localeCompare(b.name, "en"));
    file.channels.sort((a, b) => a.regionId.localeCompare(b.regionId) || a.name.localeCompare(b.name));
    // Countries without regions or repeaters are reported by coverageReport and never written.
    if (file.channels.length) R.validateCountryTemplate(file, file.country);
  }
  return output;
}
// Splits the generated files into the ones to write and the coverage.json entries. A country with no usable
// repeaters (or no regions to place them in) gets no template: its status is "pendiente de fuente".
function coverageReport(files, now = Date.now()) {
  const countries = [], writable = [];
  for (const file of files) {
    const base = { code: file.country, name: file.name };
    if (!file.regions.length) countries.push({ ...base, status: "pendiente de fuente", reason: "Natural Earth no define regiones de primer nivel para este pais." });
    else if (!file.channels.length) countries.push({ ...base, status: "pendiente de fuente", reason: "HearHam no publica repetidores FM operativos utilizables para este pais." });
    else {
      writable.push(file);
      countries.push({ ...base, status: "ok", channels: file.channels.length, regions: file.regions.length, rejected: file.rejected,
        source: file.source, fetchedAt: file.fetchedAt });
    }
  }
  return { writable, coverage: { format: "bricohams-template-coverage", version: 1, generatedAt: new Date(now).toISOString(), countries } };
}
// RFC 4180 reader for the OurAirports CSV files (quoted fields, doubled quotes, embedded newlines).
function parseCSV(text) {
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && value === "") quoted = true;
    else if (c === ",") { row.push(value); value = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value); value = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else value += c;
  }
  if (value !== "" || row.length) { row.push(value); rows.push(row); }
  R.assert(!quoted && rows.length > 1, "CSV de OurAirports no valido.");
  const header = rows[0].map(name => name.replace(/^\uFEFF/, ""));
  return rows.slice(1).map(cells => Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ""])));
}
// Only the published carrier is kept: it must sit on the 25 kHz / 8.33 kHz carrier grid (n * 120 is an integer)
// so a three-decimal 8.33 channel designator such as 118.005 is never silently turned into a carrier.
function airbandFrequency(text) {
  if (!/^\d{3}\.\d{1,5}$/.test(text)) return null;
  const mhz = Number(text);
  if (mhz < 118 || mhz > 136.975) return { reason: "outsideAirband" };
  if (Math.abs(mhz * 120 - Math.round(mhz * 120)) >= 0.00061) return { reason: "offGridOrDesignator" };
  return { rx: mhz.toFixed(5) };
}
function buildAirportTemplates(airportRows, frequencyRows, features, now = Date.now()) {
  R.assert(Array.isArray(airportRows) && Array.isArray(frequencyRows) && airportRows.length > 0 &&
    frequencyRows.length > 0 && Array.isArray(features), "Respuesta de OurAirports no valida.");
  const regions = prepareRegions(features);
  const output = R.TEMPLATE_COUNTRIES.filter(country => AIRPORT_COUNTRIES.includes(country.code)).map(country => ({
    format: "bricohams-airport-template", version: 1, country: country.code, name: country.name,
    fetchedAt: new Date(now).toISOString(), source: AIRPORT_FREQUENCIES, airportsSource: AIRPORTS,
    attribution: "OurAirports (public domain); Natural Earth administrative boundaries (public domain).",
    license: "Public Domain", band: "AM RX 118-136.975 MHz",
    coverage: "Published OurAirports airport frequencies inside 118-136.975 MHz that sit on the 25 kHz / 8.33 kHz carrier grid; not a complete or current aeronautical register and not for navigation. Region assignment uses the OurAirports region when it is in the catalogue, otherwise Natural Earth boundaries.",
    airports: {}, frequencies: [],
    rejected: { total: 0, closedAirport: 0, invalidFrequency: 0, outsideAirband: 0, offGridOrDesignator: 0, noRegion: 0, duplicate: 0 }
  }));
  const byCountry = new Map(output.map(file => [file.country, file]));
  const regionIds = new Set(regions.map(region => region.id));
  const airports = new Map();
  for (const row of airportRows) if (row.id && row.ident) airports.set(row.id, row);
  const seen = new Set();
  for (const row of frequencyRows) {
    const airport = airports.get(row.airport_ref);
    const file = byCountry.get(airport?.iso_country);
    if (!file) continue;
    const reject = reason => { file.rejected[reason]++; file.rejected.total++; };
    if (airport.type === "closed") { reject("closedAirport"); continue; }
    const frequency = airbandFrequency(row.frequency_mhz);
    if (!frequency) { reject("invalidFrequency"); continue; }
    if (frequency.reason) { reject(frequency.reason); continue; }
    if (!/^\d+$/.test(row.id) || seen.has(row.id)) { reject("duplicate"); continue; }
    if (!file.airports[airport.ident]) {
      const latitude = Number(airport.latitude_deg), longitude = Number(airport.longitude_deg);
      let regionId = regionIds.has(airport.iso_region) && airport.iso_region.startsWith(`${file.country}-`) ? airport.iso_region : "";
      if (!regionId && Number.isFinite(latitude) && Number.isFinite(longitude) && airport.latitude_deg !== "" && airport.longitude_deg !== "") {
        const point = [longitude, latitude];
        regionId = regions.find(entry => entry.country === file.country && point[0] >= entry.bbox[0] && point[0] <= entry.bbox[2] &&
          point[1] >= entry.bbox[1] && point[1] <= entry.bbox[3] && geometryContains(point, entry.geometry))?.id || "";
      }
      file.airports[airport.ident] = { id: Number(airport.id), name: airport.name, municipality: airport.municipality, regionId,
        latitude: Number(airport.latitude_deg), longitude: Number(airport.longitude_deg) };
    }
    if (!file.airports[airport.ident].regionId) { reject("noRegion"); continue; }
    seen.add(row.id);
    file.frequencies.push({ id: Number(row.id), ident: airport.ident, type: row.type.slice(0, 12), description: row.description.slice(0, 80), rx: frequency.rx });
  }
  for (const file of output) {
    const used = new Set(file.frequencies.map(entry => entry.ident));
    file.airports = Object.fromEntries(Object.entries(file.airports).filter(([ident]) => used.has(ident)).sort(([a], [b]) => a.localeCompare(b, "en")));
    file.frequencies.sort((a, b) => a.ident.localeCompare(b.ident, "en") || a.rx.localeCompare(b.rx) || a.id - b.id);
    R.validateAirportTemplate(file, file.country);
  }
  return output;
}
async function fetchBytes(url, limit) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000), headers: { "User-Agent": "BricohamsRadioWorkspace (+https://github.com/Brico-Hams/Radio-Web-install)" } });
  R.assert(response.ok, `Proveedor HTTP ${response.status}: ${url}`);
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); throw new Error(`Catalogo demasiado grande: ${url}`); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}
// A country that gains a repeater template after its airport-only file was imported (for example Guernsey, whose Natural
// Earth regions differ from the OurAirports ones) must keep every airport inside a catalogue region of that template.
// Airports outside it are re-bound to the nearest template region and keep the original id in sourceRegionId; the
// airport-only regions[] follow, so the file stays valid with or without the country template.
function rebindAirportFile(airportFile, template) {
  const known = new Map(template.regions.map(region => [region.id, region]));
  const file = { ...airportFile, airports: {} };
  let changed = 0;
  for (const [ident, airport] of Object.entries(airportFile.airports)) {
    const entry = { ...airport };
    if (!known.has(entry.regionId)) {
      const target = nearestRegion(template.regions, entry.latitude, entry.longitude);
      R.assert(target, `Plantilla ${template.country} sin regiones para sus aeropuertos.`);
      if (!entry.sourceRegionId) entry.sourceRegionId = entry.regionId;
      entry.regionId = target.id;
      changed++;
    }
    file.airports[ident] = entry;
  }
  if (!changed) return null;
  if (Array.isArray(airportFile.regions)) {
    const used = new Set(Object.values(file.airports).map(airport => airport.regionId));
    const regions = new Map(airportFile.regions.filter(region => used.has(region.id)).map(region => [region.id, region]));
    for (const id of used) if (!regions.has(id)) {
      const { id: regionId, name, latitude, longitude } = known.get(id);
      regions.set(id, { id: regionId, name, latitude, longitude });
    }
    file.regions = [...regions.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  }
  R.validateAirportTemplate(file, file.country);
  return file;
}
function nearestRegion(regions, latitude, longitude) {
  const rad = Math.PI / 180;
  let best = null, bestDistance = Infinity;
  for (const region of regions) {
    if (!Number.isFinite(region.latitude) || !Number.isFinite(region.longitude)) continue;
    const dLat = (region.latitude - latitude) * rad, dLon = (region.longitude - longitude) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(latitude * rad) * Math.cos(region.latitude * rad) * Math.sin(dLon / 2) ** 2;
    if (h < bestDistance) { best = region; bestDistance = h; }
  }
  return best;
}
async function fetchJSON(url, limit) { return JSON.parse(await fetchBytes(url, limit)); }
async function main() {
  const airportsOnly = process.argv.includes("--airports-only");
  const directory = path.join(__dirname, "..", "data", "channel-templates");
  fs.mkdirSync(directory, { recursive: true });
  // Android bundles this file; the JavaScript table in channel-templates.js stays the single source.
  fs.writeFileSync(path.join(directory, "profiles.json"), JSON.stringify({ format: "bricohams-template-profiles", version: 1, profiles: R.TEMPLATE_PROFILES }, null, 2) + "\n");
  const [boundaries, airports, frequencies, rows] = await Promise.all([fetchJSON(BOUNDARIES, 160 * 1024 * 1024),
    fetchBytes(AIRPORTS, 64 * 1024 * 1024), fetchBytes(AIRPORT_FREQUENCIES, 32 * 1024 * 1024),
    airportsOnly ? null : fetchJSON(REPEATERS, 32 * 1024 * 1024)]);
  if (rows) {
    const { writable, coverage } = coverageReport(buildTemplates(rows, boundaries.features));
    for (const file of writable) {
      fs.writeFileSync(path.join(directory, `${file.country}.json`), JSON.stringify(file) + "\n");
      console.log(`${file.country}: ${file.channels.length} FM; ${file.regions.length} regions; ${file.rejected} excluded`);
      const airportPath = path.join(directory, `${file.country}-airports.json`);
      if (!AIRPORT_COUNTRIES.includes(file.country) && fs.existsSync(airportPath)) {
        const rebound = rebindAirportFile(JSON.parse(fs.readFileSync(airportPath, "utf8")), file);
        if (rebound) {
          fs.writeFileSync(airportPath, JSON.stringify(rebound) + "\n");
          console.log(`${file.country}: airports re-bound to the regions of the repeater template`);
        }
      }
    }
    for (const entry of coverage.countries.filter(item => item.status !== "ok")) {
      // A stale template of a country that lost its source must not stay next to a "pendiente de fuente" status.
      fs.rmSync(path.join(directory, `${entry.code}.json`), { force: true });
      console.log(`${entry.code}: ${entry.status} (${entry.reason})`);
    }
    fs.writeFileSync(path.join(directory, "coverage.json"), JSON.stringify(coverage, null, 2) + "\n");
  }
  for (const file of buildAirportTemplates(parseCSV(airports), parseCSV(frequencies), boundaries.features)) {
    fs.writeFileSync(path.join(directory, `${file.country}-airports.json`), JSON.stringify(file) + "\n");
    console.log(`${file.country}: ${file.frequencies.length} AM airport frequencies; ${Object.keys(file.airports).length} airports; ${file.rejected.total} excluded`);
  }
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { buildTemplates, coverageReport, buildAirportTemplates, rebindAirportFile, parseCSV, airbandFrequency, geometryContains, fetchJSON, AIRPORT_COUNTRIES };
