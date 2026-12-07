const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../radio-core.js");
require("../tools-core.js");

const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);

test("geoPointing matches the QO-100 reference values (25.9 E)", () => {
  const places = [
    ["Madrid", 40.4168, -3.7038, 138.75, 34.29, -30.33],
    ["Valencia", 39.4699, -0.3763, 142.14, 36.88, -28.45],
    ["Tenerife", 28.4636, -16.2518, 117.74, 33.43, -51.31],
    ["London", 51.5074, -0.1278, 148.02, 26.24, -19.41],
    ["Doha", 25.2854, 51.531, 228.35, 48.92, 42.64],
    // BATC/AMSAT-UK pointer, TLE 2026.340, IM98IB (real orbit, within tolerance of the nominal 25.9 E slot)
    ["BATC IM98IB", 38.0823, -1.2536, 140.3, 37.6, -30.1]
  ];
  for (const [name, lat, lon, az, el, skew] of places) {
    const r = R.geoPointing(lat, lon, 25.9);
    near(r.azimuth, az, 0.3, `${name} az`);
    near(r.elevation, el, 0.3, `${name} el`);
    near(r.skew, skew, 0.5, `${name} skew`);
    assert.equal(r.visible, true);
  }
});

test("geoPointing reports Buenos Aires as not visible", () => {
  const r = R.geoPointing(-34.6037, -58.3816, 25.9);
  near(r.elevation, -3.97, 0.3, "el");
  assert.equal(r.visible, false);
});

test("geoPointing validates input", () => {
  assert.throws(() => R.geoPointing(91, 0, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(-91, 0, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(40, 181, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(40, -181, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(NaN, 0, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(40, NaN, 25.9), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(40, 0, NaN), /no v[aá]lida/);
  assert.throws(() => R.geoPointing(40, 0, 200), /no v[aá]lida/);
});
