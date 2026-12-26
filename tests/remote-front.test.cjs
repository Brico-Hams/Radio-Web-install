"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Front = require("../remote-front.js");
const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} != ${b}`);

test("the needles cross on the line of the standing wave ratio, at any power", () => {
  for (const swr of [1.5, 2, 3]) for (const watts of [5, 30, 70]) {
    const { forward, reflected } = Front.reading({ watts, swr, full: 100 });
    if (reflected >= 1) continue;
    const point = Front.crossing(forward, reflected);
    const line = Front.swrLine(swr, 2000);
    assert.ok(Math.min(...line.map(p => Math.hypot(p.x - point.x, p.y - point.y))) < 0.5, `${swr} at ${watts} W`);
    // The crossing is on both needles.
    for (const [side, share, pivot] of [["forward", forward, Front.RIGHT], ["reflected", reflected, Front.LEFT]]) {
      const end = Front.tip(side, share);
      near((end.y - Front.BASE) * (point.x - pivot), (point.y - Front.BASE) * (end.x - pivot), 0.5);
    }
  }
});

test("reflected power from forward power and SWR", () => {
  near(Front.reflectedShare(1), 0); near(Front.reflectedShare(2), 1 / 9); near(Front.reflectedShare(3), 0.25); assert.equal(Front.reflectedShare(Infinity), 1);
  near(Front.reading({ watts: 90, swr: 2 }).reflectedWatts, 10);
  assert.deepEqual(Front.reading({}), { forward: 0, reflected: 0, reflectedWatts: null });
  assert.equal(Front.reading({ share: 0.25, swr: 2 }).reflectedWatts, null, "no watts are invented");
  near(Front.reading({ share: 0.25 }).forward, 0.5);
  assert.equal(Front.reading({ watts: 50, swr: null }).reflected, 0);
});

test("every needle and line stays inside the drawing", () => {
  for (const side of ["forward", "reflected"]) assert.ok(Front.tip(side, 0).y < Front.H, "the needle is seen at rest");
  const points = [0, 0.5, 1.04].flatMap(d => [Front.tip("forward", d), Front.tip("reflected", d)]).concat([1.5, 2, 3, Infinity].flatMap(s => Front.swrLine(s)));
  for (const p of points) assert.ok(p.x >= 0 && p.x <= Front.W && p.y >= 0 && p.y <= Front.BASE, JSON.stringify(p));
});

test("the scale fits the power", () => {
  assert.deepEqual([Front.rangeFor(4), Front.rangeFor(5.1), Front.rangeFor(60), Front.rangeFor(9999)], [5, 10, 100, 2000]);
});

test("a knob turns the short way round and keeps the part of a step", () => {
  const c = { x: 0, y: 0 };
  near(Front.turn(c, { x: 1, y: 0 }, { x: 0, y: 1 }), 90);
  near(Front.turn(c, { x: -1, y: 0.1 }, { x: -1, y: -0.1 }), 11.42, 0.01);
  const s = Front.stepper(10);
  assert.deepEqual([s.add(7), s.add(7), s.add(-24), s.add(-1)], [0, 1, -2, 0]);
});
