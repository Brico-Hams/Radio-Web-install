"use strict";
// Front panel of the remote console: geometry of the cross-needle power/SWR meter and of the turning knobs. Pure: no DOM.
(function (root) {
  const W = 320, H = 178, BASE = 230, LEFT = 40, RIGHT = 280, NEEDLE = 235; // The pivots are hidden under the foot of the meter.
  // Deflection 0-1 -> angle over the horizontal, in degrees. Both needles lie low at rest and cross as the power rises.
  const REST = 17, TRAVEL = 40;
  const REFLECTED_SHARE = 0.2; // The reflected scale ends at a fifth of the forward one, as on the usual cross-needle meters.
  const RANGES = Object.freeze([5, 10, 20, 50, 100, 200, 500, 1000, 2000]);

  // Needles move with the square root of the power, so the scale opens up at low power.
  const deflection = (watts, full) => Math.sqrt(Math.max(0, Math.min(1.04, watts / full)));

  // side "forward": pivots at the right and points to the left scale; "reflected" is its mirror image.
  function tip(side, share, radius = NEEDLE) {
    const angle = (REST + TRAVEL * share) * Math.PI / 180;
    const reach = radius * Math.cos(angle);
    return { x: side === "forward" ? RIGHT - reach : LEFT + reach, y: BASE - radius * Math.sin(angle) };
  }

  // Reflected share of the forward power for a standing wave ratio.
  const reflectedShare = swr => (swr === Infinity ? 1 : ((swr - 1) / (swr + 1)) ** 2);

  // Where the two needles cross, whatever the power, for a deflection of each.
  function crossing(forward, reflected) {
    const f = Math.tan((REST + TRAVEL * forward) * Math.PI / 180), r = Math.tan((REST + TRAVEL * reflected) * Math.PI / 180);
    const x = (f * RIGHT + r * LEFT) / (f + r);
    return { x, y: BASE - r * (x - LEFT) };
  }

  // Points of the constant-SWR line: every power the two scales can show together.
  function swrLine(swr, steps = 24) {
    const share = reflectedShare(swr) / REFLECTED_SHARE;
    const top = Math.min(1, 1 / share);
    return Array.from({ length: steps }, (_, i) => {
      const power = top * ((i + 1) / steps) ** 2;
      return crossing(Math.sqrt(power), Math.sqrt(power * share));
    });
  }

  const rangeFor = watts => RANGES.find(range => range >= watts) ?? RANGES[RANGES.length - 1];

  // Readings -> what the meter shows. Radios report forward power and SWR; the reflected power is worked out from both.
  // `share` (0-1 of full scale) is used when the radio gives no watts. Null deflections mean the needle stays at rest.
  function reading({ watts = null, share = null, swr = null, full = 100 } = {}) {
    const forward = Number.isFinite(watts) ? watts : Number.isFinite(share) ? share * full : null;
    if (forward === null) return { forward: 0, reflected: 0, reflectedWatts: null };
    const known = swr === Infinity || (Number.isFinite(swr) && swr >= 1);
    const back = known ? forward * reflectedShare(swr) : null;
    return {
      forward: deflection(forward, full), reflected: back === null ? 0 : deflection(back, full * REFLECTED_SHARE),
      reflectedWatts: Number.isFinite(watts) ? back : null
    };
  }

  // Turning a knob: angle between two pointer positions around its centre, in degrees, clockwise positive, shortest way.
  function turn(center, from, to) {
    const angle = point => Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
    return ((angle(to) - angle(from) + 540) % 360) - 180;
  }

  // Collects degrees into whole steps and keeps the rest for the next movement.
  function stepper(degreesPerStep) {
    let rest = 0;
    return {
      add(degrees) { rest += degrees; const steps = Math.trunc(rest / degreesPerStep); rest -= steps * degreesPerStep; return steps + 0; }, // + 0: never -0
      reset() { rest = 0; }
    };
  }

  // Outline of the receive filter over 0-4 kHz of audio, in a 400 x 60 box. `twin` are the two PBT offsets: what both let through is heard.
  function filterPath({ cw = false, width, shift = 0, twin = [0, 0], notch = null }) {
    const centre = (cw ? 700 : Math.max(1500, width / 2 + 100)) + shift;
    const x = hz => Math.max(0, Math.min(400, hz / 10));
    const low = x(centre - width / 2 + Math.max(...twin)), high = x(centre + width / 2 + Math.min(...twin));
    if (high <= low) return "M0 58H400";
    const slope = Math.min(8, (high - low) / 4);
    const n = Number.isFinite(notch) ? x(notch) : null;
    const cut = n !== null && n > low + slope + 5 && n < high - slope - 5 ? `H${n - 5}L${n} 54L${n + 5} 8` : "";
    return `M0 58H${Math.max(0, low - slope)}L${low + slope} 8${cut}H${high - slope}L${Math.min(400, high + slope)} 58H400`;
  }

  const api = { filterPath, W, H, BASE, LEFT, RIGHT, NEEDLE, REFLECTED_SHARE, RANGES, deflection, tip, reflectedShare, crossing, swrLine, rangeFor, reading, turn, stepper };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RemoteFront = api;
})(typeof self !== "undefined" ? self : globalThis);
