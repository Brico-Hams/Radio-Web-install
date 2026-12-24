"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { turnText, reservationTimes } = require("../remote-dashboard.js");
const { PROXY_ROUTES } = require("../remote-client.cjs");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("turn text and reservation times", () => {
  assert.match(turnText({ offerMs: 0, position: 1 }), /tu turno/);
  assert.match(turnText({ offerMs: null, position: 2 }), /cola/);
  assert.equal(turnText({ offerMs: null, position: 0 }), "");
  const times = reservationTimes("2026-12-24T10:00", "60");
  assert.equal(times.start, new Date("2026-12-24T10:00").getTime());
  assert.equal(times.end - times.start, 3_600_000);
  for (const [start, minutes] of [["", "60"], ["x", "60"], ["2026-12-24T10:00", ""], ["2026-12-24T10:00", "1.5"], ["2026-12-24T10:00", "-5"]]) assert.equal(reservationTimes(start, minutes), null);
});

test("the board is served, packaged, proxied and cannot send a radio command", () => {
  const code = read("remote-dashboard.js");
  assert.doesNotMatch(code, /api\/cmd|ptt|control\/claim/i);
  assert.match(read("remote.html"), /<script src="remote-dashboard\.js" defer>/);
  assert.match(read("remote-agent.cjs"), /"\/remote-dashboard\.js"/);
  assert.match(read("remote-sw.js"), /"remote-dashboard\.js"/);
  const stage = read("scripts/stage-app.sh");
  for (const file of ["remote-dashboard.js", "remote-turns.cjs", "remote-mdns.cjs"]) assert.ok(stage.includes(file), file);
  for (const route of ["GET /api/v2/turns", "POST /api/v2/turns"]) assert.ok(PROXY_ROUTES.has(route), route);
});
