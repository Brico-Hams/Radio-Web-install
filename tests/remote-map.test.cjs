"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const Map2 = require("../remote-map.js");
const at = place => [Math.round(place.lat * 10) / 10, Math.round(place.lon * 10) / 10];

test("who sends a message, and with which locator", () => {
  const cases = [
    ["CQ DL1ABC JO31", "DL1ABC", null, "JO31", true], ["CQ DX DL1ABC JO31", "DL1ABC", null, "JO31", true], ["CQ POTA K1ABC FN42", "K1ABC", null, "FN42", true], ["CQ 9A1A JN85", "9A1A", null, "JN85", true],
    ["EA5XXX DL1ABC JO31", "DL1ABC", "EA5XXX", "JO31", false], ["EA5XXX DL1ABC RR73", "DL1ABC", "EA5XXX", null, false], ["EA5XXX DL1ABC R-10", "DL1ABC", "EA5XXX", null, false], ["<...> DL1ABC -10", "DL1ABC", null, null, false]
  ];
  for (const [text, from, to, grid, cq] of cases) assert.deepEqual(Map2.parse(text), { from, to, grid, cq }, text);
  assert.deepEqual(Map2.parse("DL1ABC JO31 37", "wspr"), { from: "DL1ABC", to: null, grid: "JO31", cq: false });
  for (const text of ["", "TNX 73 GL", "EA5XXX", "0123456789ABCDEF01"]) assert.equal(Map2.parse(text), null, text);
});

test("the place comes from the locator, or roughly from the callsign", () => {
  assert.deepEqual(at(Map2.gridPlace("JO31")), [51.5, 7]);
  assert.deepEqual(at(Map2.gridPlace("FN31pr")), [31.7 + 10, -72.7]);
  for (const bad of ["", "ZZ99", "JO3", null]) assert.equal(Map2.gridPlace(bad), null);
  for (const [call, lat, lon] of [["EA5XXX", 40, -4], ["EA8/DL1ABC", 28.3, -15.8], ["DL1ABC/P", 51, 10], ["KL7AA", 64, -150], ["K1ABC", 43, -71], ["GM3XX", 56.5, -4], ["LX1NO", 49.8, 6.1], ["L20ABC", -35, -63], ["JA8AA", 43, 142], ["R1AA", 60, 31]]) {
    assert.deepEqual(at(Map2.callPlace(call)), [lat, lon], call);
  }
  assert.equal(Map2.callPlace("EA5XXX/MM"), null, "a ship may be anywhere");
});

test("each decode counts once, a locator is kept, and old stations leave the map", () => {
  let now = Date.parse("2026-12-26T12:00:00Z");
  const book = Map2.createBook({ now: () => now });
  const row = (seconds, message, snr = -10) => ({ utc: new Date(now - seconds * 1000).toISOString(), message, snr });
  const rows = [row(1, "EA5XXX DL1ABC -12", -8), row(16, "CQ DL1ABC JO31"), row(20, "CQ K1ABC")];
  assert.deepEqual(book.heard(rows, "ft8").sort(), ["DL1ABC", "DL1ABC", "K1ABC"]);
  assert.deepEqual(book.heard(rows, "ft8"), [], "the same list again lights nothing");
  const { grid, exact, snr, cq } = book.get("DL1ABC");
  assert.deepEqual([grid, exact, snr, cq, book.get("K1ABC").exact], ["JO31", true, -8, false, false]);
  assert.equal(book.log("dl1abc", "").logged, true);
  assert.equal(book.get("DL1ABC").grid, "JO31");
  book.known(["K1ABC"]);
  assert.equal(book.get("K1ABC").logged, true);
  now += Map2.KEEP_MS + 60_000;
  assert.deepEqual(book.list(), []);
});

test("the path crosses the date line without a stripe over the map", () => {
  const path2 = Map2.route({ lat: 36, lon: 138 }, { lat: 37, lon: -120 });
  assert.equal(path2.match(/M/g).length, 2);
  assert.equal(Map2.route({ lat: 1, lon: 1 }, { lat: 1, lon: 1 }), "");
  assert.ok(Map2.landPath(fs.readFileSync(path.join(__dirname, "..", "data", "world-land-110m.txt"), "utf8")).length > 40_000);
});

test("the map never transmits: it only writes the message for the operator to send", () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "remote-map.js"), "utf8"), /api\(|ptt|\.click\(/i);
});

test("the rotor map: headings, distances, a tap read back, and the land on the rim", () => {
  const home = Map2.gridPlace("IM98"), world = Map2.around(home);
  const newYork = world.heading({ lat: 40.7, lon: -74 }), tokyo = world.heading({ lat: 35.7, lon: 139.7 });
  assert.ok(Math.abs(newYork.azimuth - 296) < 3 && Math.abs(newYork.km - 6050) < 150, JSON.stringify(newYork));
  assert.ok(tokyo.azimuth > 20 && tokyo.azimuth < 40, JSON.stringify(tokyo));
  const [x, y] = world.point({ lat: 40.7, lon: -74 });
  const tap = world.back(x, y);
  assert.ok(Math.abs(tap.azimuth - newYork.azimuth) < 1e-6 && Math.abs(tap.km - newYork.km) < 1e-6);
  assert.ok(world.point({ lat: 90, lon: 0 })[1] < 0, "north is up");
  const rim = lines => lines.filter(line => line.includes("A180 180"));
  assert.equal(rim(world.land("-10,30 10,30 10,50 -10,50", 180)).length, 0);
  assert.equal(rim(world.land("170,-50 180,-50 180,-30 170,-30", 180)).length, 1, "the opposite point of Spain is in New Zealand");
});
