"use strict";
// One place to stretch test deadlines on a loaded machine: TEST_TIME_SCALE=3 triples every scaled wait (default 1).
// Only waits for an event to happen are scaled; bounds that guard a product timing are expressed with the code's own constants.
const parsed = Number(process.env.TEST_TIME_SCALE);
const TIME_SCALE = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
const scaled = ms => Math.round(ms * TIME_SCALE);

module.exports = { TIME_SCALE, scaled };
