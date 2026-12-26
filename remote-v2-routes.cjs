"use strict";
// The v2 route table, shared by the single-radio agent and the central process. Every route that exists in v2 and who
// may use it; anything else is refused. In /api/cmd, /api/rotor and /api/devices/cmd, "session" only covers stops.
const V2_ROUTES = Object.freeze({
  "GET /api/state": "listen", "GET /api/events": "listen", "GET /api/config": "listen", "GET /api/me": "listen",
  "GET /api/radios": "listen", "POST /api/heartbeat": "listen",
  "POST /api/cmd": "session", "POST /api/rotor": "session", "POST /api/devices/cmd": "session",
  "GET /api/v2/stations": "session", "POST /api/v2/control/release": "session",
  "POST /api/v2/enroll/start": "public", "POST /api/v2/enroll/status": "public",
  "POST /api/v2/session/challenge": "public", "POST /api/v2/session": "public"
});

// The central also takes control claims. The single-radio agent never lists this route.
const CENTRAL_ROUTES = Object.freeze({ ...V2_ROUTES, "GET /api/rotor": "listen", "POST /api/v2/control/claim": "session", "GET /api/spectrum": "listen", "GET /api/ftx": "listen", "POST /api/ftx": "listen", "POST /api/ftx/tx": "listen",
  "GET /api/qso": "session", "POST /api/qso": "session", "POST /api/qso/import": "session", "GET /api/qso.adif": "session",
  "GET /api/dxcluster": "session", "GET /api/cw/memories": "session", "POST /api/cw/memories": "session", "GET /api/foxsdr/status": "listen",
  "GET /api/qmx": "listen", "GET /api/settings": "listen", "GET /api/settings/value": "listen", "POST /api/settings": "session",
  "GET /api/v2/turns": "session", "POST /api/v2/turns": "session" });

const V2_PUBLIC_FIELDS = Object.freeze({
  "POST /api/v2/enroll/start": ["inviteId", "publicKey", "clientNonce", "proof", "signature", "label"],
  "POST /api/v2/enroll/status": ["inviteId", "signature"],
  "POST /api/v2/session/challenge": ["clientId"],
  "POST /api/v2/session": ["challenge", "clientId", "signature"]
});

module.exports = { V2_ROUTES, CENTRAL_ROUTES, V2_PUBLIC_FIELDS };
