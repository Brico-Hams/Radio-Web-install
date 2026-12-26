"use strict";
// Live map of the digital modes: every station decoded lights up where it is, and so do the one being called and the ones logged.
// The place comes from the locator the station sends; without one, from its callsign prefix, which only gives the country or area.
// Nothing leaves the browser and nothing here transmits.
(function (root) {
  const KEEP_MS = 30 * 60_000; // A station not heard again leaves the map after this.
  const LIGHT_MS = 6000;
  const FRESH_MS = 60_000; // Older rows of the list are shown without lighting up.
  const LABELS = 8;
  const MAX = 300;
  const HOME_KEY = "bricohams.remote.map.home";
  const CALL = /^(?:[A-Z0-9]{1,4}\/)?[A-Z0-9]{0,2}[A-Z][A-Z0-9]?\d{1,4}[A-Z]{1,4}(?:\/[A-Z0-9]{1,4})?$/;
  const GRID = /^[A-R]{2}\d{2}(?:[A-X]{2})?$/i;
  // Callsign series (ITU Radio Regulations, appendix 42) and a central point of each country or call area: "series series:lat,lon".
  // Decimal places are the reader's, not the station's: the point is only a rough place.
  const SERIES = `
K1 N1 W1 AA1-AK1:43,-71|K2 N2 W2 AA2-AK2:42,-75|K3 N3 W3 AA3-AK3:40,-77|K4 N4 W4 AA4-AK4:34,-83|K5 N5 W5 AA5-AK5:33,-97|K6 N6 W6 AA6-AK6:37,-120|K7 N7 W7 AA7-AK7:43,-114|K8 N8 W8 AA8-AK8:40,-83|K9 N9 W9 AA9-AK9:41,-89|K0 N0 W0 AA0-AK0:41,-97
K N W AA-AK:39,-96|AL KL NL WL:64,-150|KH6 NH6 WH6 AH6 KH7 NH7 WH7 AH7:21,-157|KP4 NP4 WP4 KP3 NP3 WP3:18.2,-66.5|KP2 NP2 WP2:18,-65|KH2 NH2 WH2 AH2:13.5,144.8
VE VA-VC VD VF VG VX CF-CK CY CZ XJ-XO:50,-97|VE1 VA1:45,-64|VE2 VA2:47,-72|VE3 VA3:44,-79.5|VE5 VA5:51,-106|VE6 VA6:52,-114|VE7 VA7:50,-122|VE9:46,-66|VO:48,-55|VY:62,-125
XA-XI 4A-4C 6D-6J:23,-102|TG TD:15.5,-90.3|YS HU:13.7,-88.9|HR HQ:14.8,-86.5|YN HT H6 H7:12.9,-85|TI TE:10,-84|HP HO 3E 3F H3 H8 H9:8.5,-80|CO CM CL T4:22,-79|HI:18.9,-70.5|HH 4V:19,-72.5|6Y:18.1,-77.3|C6:24.5,-76|VP9:32.3,-64.8|ZF:19.3,-81.3|8P:13.2,-59.6|9Y 9Z:10.5,-61.3|J3:12.1,-61.7|J6:13.9,-61|J7:15.4,-61.3|J8:13.2,-61.2|V2:17.1,-61.8|V3:17.2,-88.7|V4:17.3,-62.7|FG:16.2,-61.5|FM:14.6,-61|FP:46.8,-56.2
P4:12.5,-70|PJ:12.2,-69|YV-YY 4M:8,-66|HJ HK 5J 5K:4.5,-73|HC HD:-1.5,-78.5|OA-OC 4T:-9.5,-75|CP:-17,-65|CA-CE XQ XR 3G:-33.5,-71|LO-LW L2-L9 AY AZ:-35,-63|CV-CX:-33,-56|ZP:-23.3,-58|PP-PY ZV-ZZ:-15,-50|PY2 PP2 PU2:-22.5,-48|PY3 PU3:-30,-53|8R:5,-59|PZ:4,-56|FY:4,-53|VP8:-51.7,-59
EA-EH AM-AO:40,-4|EA6-EH6:39.6,2.9|EA8-EH8 AM8-AO8:28.3,-15.8|EA9-EH9:35.6,-4|C3:42.5,1.5|CQ-CU:39.7,-8|CT3 CQ3 CR3 CS3 CT9 CQ9 CR9:32.7,-17|CU:38.5,-28|F TM:46.8,2.4|TK:42,9|G M 2E:52.5,-1.5|GM MM 2M:56.5,-4|GW MW 2W:52.3,-3.8|GI MI 2I:54.7,-6.7|GD MD 2D:54.2,-4.5|GJ MJ:49.2,-2.1|GU MU:49.5,-2.6|EI EJ:53.2,-8|I:42.8,12.5|IS IM:40,9|IT9:37.5,14.2|HB HE:46.8,8.2|HB0:47.15,9.55|DA-DR:51,10|OE:47.6,14|ON-OT:50.6,4.6|PA-PI:52.2,5.5|LX:49.8,6.1|OU-OW OZ 5P 5Q:56,10|OY:62,-7|OX XP:64,-51|LA-LN:61,9|JW:78,16|SA-SM 7S 8S:61,15|OF-OJ:63,26|ES:58.7,25.5|YL:57,25|LY:55.3,23.8|SN-SR 3Z HF:52,19|OK OL:49.8,15.3|OM:48.7,19.5|HA HG:47.2,19.4|S5:46.1,14.8|9A:45.3,16|E7:44.2,17.8|YT YU:44,20.8|4O:42.7,19.3|Z3:41.6,21.7|ZA:41,20|Z6:42.6,21|YO-YR:45.9,25|LZ:42.7,25.4|SV-SZ J4:39,22.5|SV5 J45:36.2,28|SV9 J49:35.2,25|5B C4 P3 H2:35,33|TA-TC YM:39,34|UR-UZ EM-EO:49,31|EU-EW:53.5,28|ER:47.2,28.6|9H:35.9,14.4|T7:43.9,12.5|3A:43.7,7.4|ZB:36.1,-5.3|TF:64.9,-18.6
R UA-UI:56,40|R1 UA1:60,31|R4 UA4:54,49|R6 UA6 R7:46,41|R8 R9 UA8 UA9 RA8 RA9 RK9 RU9 RV9 RW9 RX9 RZ9:56,65|R0 UA0 RA0 RK0 RU0 RV0 RW0 RX0 RZ0:55,105|R2F UA2F RA2F:54.7,20.5
4J 4K:40.3,47.7|4L:42,43.5|EK:40.3,45|UN-UQ:48,67|UJ-UM:41.5,64|EX:41.5,74.5|EY:38.5,71|EZ:39,59.5|4X 4Z:31.5,35|E4:32,35.2|OD:33.9,35.8|JY:31,36.5|YK:35,38.5|YI:33,43.7|EP EQ:32.5,54|A4:21,57|A6:24,54.3|A7:25.3,51.2|A9:26,50.6|9K:29.3,47.7|HZ 7Z 8Z:24,45|7O:15.5,47.5|AP-AS:30,70|AT-AW VT-VW 8T-8Y:22,79|4P-4S:7.5,80.7|S2 S3:24,90|9N:28.2,84|A5:27.5,90.4|8Q:3.5,73|HS E2:15,101|XV 3W:16,107|XU:12.5,105|XW:18,103|XY XZ:21,96|9M 9W:4,102|9M6 9M8 9W6 9W8:4,115|9V S6:1.4,103.8|YB-YH 7A-7I 8A-8I:-4,113|DU-DZ 4D-4I:13,122|HL DS DT D7-D9 6K-6N:36.5,128|VR:22.3,114.2|XX9:22.2,113.5|JT-JV:47,104|B:35,108|BU-BX BM-BQ:23.7,121|JA-JS 7J-7N 8J-8N:36,138|JA8 JE8 JF8 JH8 JI8 JR8 7K8:43,142|JA6 JE6 JF6 JH6 JI6 JR6:33,131
CN 5C-5G:32,-6|7R 7T-7Y:34,3|3V TS:34,9.5|5A:28,17|SU:27,30|ST:15,30|ET:9,39.5|5Y 5Z:0.3,38|5H 5I:-6.3,35|5X:1.3,32.3|9I 9J:-14,28|Z2:-19,29.8|ZR-ZU:-29,25|V5:-22,17|A2:-22,24|C8 C9:-18,35.5|D2 D3:-12,18|9O-9T:-3,23|TJ:5.5,12.5|TR:-1,11.7|TN:-1,15.5|5N 5O:9,8|9G:7.8,-1|TU:7.5,-5.5|6V 6W:14.5,-14.5|C5:13.4,-15.4|5T:20,-10.5|D4:15.1,-23.6|EL:6.5,-9.4|9L:8.5,-11.8|TZ:17,-4|XT:12.3,-1.7|TY:9.5,2.3|5V:8.5,1|5U:17,9|5R 5S:-19,46.7|3B8:-20.3,57.5|3B9:-19.7,63.4|FR:-21,55.5|FH:-12.8,45.1|ZD7:-16,-5.7|ZD8:-7.9,-14.4|S7:-4.6,55.5|3DA:-26.5,31.5|7P:-29.6,28.2|7Q:-13.5,34|9X:-2,30|9U:-3.4,29.9
VH-VN AX:-26,134|VK1 AX1:-35.3,149|VK2 AX2:-33,150|VK3 AX3:-37,145|VK4 AX4:-23,148|VK5 AX5:-33,137|VK6 AX6:-30,119|VK7 AX7:-42,147|VK8 AX8:-19,133|ZL ZM:-41,174|P2:-6.5,145|H4:-9,160|YJ:-16,167|3D2:-18,178|5W:-13.8,-172|A3:-21,-175|E5:-21.2,-159.8|FK:-21.5,165.5|FO:-17.6,-149.4|T8:7.4,134.5|V6:7,158|V7:7.1,171|T3:1.4,173|V8:4.5,114.7`;

  // "EA8-EH8": the second character runs from one end to the other; what follows it stays.
  function expand(token) {
    const range = /^([A-Z0-9]{2})(\d*)-([A-Z0-9]{2})(\d*)$/.exec(token);
    if (!range) return [token];
    const out = [];
    for (let code = range[1].charCodeAt(1); code <= range[3].charCodeAt(1); code += 1) out.push(range[1][0] + String.fromCharCode(code) + range[2]);
    return out;
  }
  const PLACES = new Map();
  for (const entry of SERIES.trim().split(/[|\n]/)) {
    const [tokens, point] = entry.split(":");
    const [lat, lon] = point.split(",").map(Number);
    for (const token of tokens.split(" ").flatMap(expand)) PLACES.set(token, { lat, lon });
  }

  function gridPlace(grid) {
    if (!GRID.test(grid || "")) return null;
    const g = grid.toUpperCase(), at = i => g.charCodeAt(i) - (/\d/.test(g[i]) ? 48 : 65);
    const lon = at(0) * 20 - 180 + at(2) * 2, lat = at(1) * 10 - 90 + at(3);
    return g.length === 6 ? { lat: lat + (at(5) + 0.5) / 24, lon: lon + (at(4) + 0.5) / 12 } : { lat: lat + 0.5, lon: lon + 1 };
  }

  // EA8/DL1ABC and DL1ABC/EA8 work from EA8; /P, /M, /QRP or a lone digit say nothing about the country.
  function callPlace(call) {
    const parts = String(call || "").toUpperCase().split("/");
    const main = parts.reduce((a, b) => (b.length > a.length ? b : a), "");
    const other = parts.find(part => part !== main && part.length > 1 && !["QRP", "MM", "AM", "PM"].includes(part));
    if (parts.some(part => part === "MM" || part === "AM")) return null; // at sea or in the air
    for (const text of [other, main]) for (let n = Math.min(text?.length ?? 0, 4); n > 0; n -= 1) if (PLACES.has(text.slice(0, n))) return PLACES.get(text.slice(0, n));
    return null;
  }

  // Who sends a decoded message and with which locator. RR73 looks like a locator and is not one.
  function parse(message, mode = "ft8") {
    const words = String(message || "").toUpperCase().replace(/[<>]/g, "").trim().split(/\s+/);
    const grid = word => (GRID.test(word || "") && word !== "RR73" ? word : null);
    const isCall = word => CALL.test(word || "");
    if (["wspr", "fst4w"].includes(mode)) return isCall(words[0]) ? { from: words[0], to: null, grid: grid(words[1]), cq: false } : null;
    if (["CQ", "QRZ", "DE"].includes(words[0])) {
      const at = isCall(words[1]) && !(words[1].length <= 4 && isCall(words[2])) ? 1 : 2;
      return isCall(words[at]) ? { from: words[at], to: null, grid: grid(words[at + 1]), cq: true } : null;
    }
    return (isCall(words[0]) || words[0] === "...") && isCall(words[1]) ? { from: words[1], to: isCall(words[0]) ? words[0] : null, grid: grid(words[2]) ?? grid(words[3]), cq: false } : null;
  }

  // Stations on the map. A locator once heard is kept: most messages of a contact do not repeat it.
  function createBook({ now = Date.now } = {}) {
    const stations = new Map();
    const logged = new Set();
    const touch = (call, change) => {
      const old = stations.get(call);
      const grid = change.grid ?? old?.grid ?? null;
      const place = gridPlace(grid) ?? callPlace(call);
      if (!place) return null;
      const item = { snr: null, cq: false, at: now(), ...old, ...change, call, grid, ...place, exact: Boolean(gridPlace(grid)), logged: logged.has(call) };
      stations.delete(call);
      stations.set(call, item); // newest last
      if (stations.size > MAX) stations.delete(stations.keys().next().value);
      return item;
    };
    const heardAt = new Map();
    return {
      // Rows of the decoder list, newest first; each one counts once.
      heard(rows, mode) {
        const fresh = [];
        for (const row of [...rows].reverse()) {
          const time = Date.parse(row.utc);
          const found = parse(row.message, mode);
          if (!found || !Number.isFinite(time) || now() - time > KEEP_MS || (heardAt.get(found.from) ?? 0) >= time) continue;
          heardAt.set(found.from, time);
          const item = touch(found.from, { ...(found.grid ? { grid: found.grid } : {}), snr: Number.isFinite(row.snr) ? row.snr : null, cq: found.cq, at: time });
          if (item) fresh.push(item.call);
        }
        return fresh;
      },
      add: (call, change = {}) => (CALL.test(call) ? touch(call, { at: now(), ...change }) : null),
      log(call, grid) {
        const name = String(call || "").trim().toUpperCase();
        logged.add(name);
        return CALL.test(name) ? touch(name, { at: now(), ...(GRID.test(grid || "") ? { grid: grid.toUpperCase() } : {}) }) : null;
      },
      known(calls) { for (const call of calls) { logged.add(call); const item = stations.get(call); if (item) item.logged = true; } },
      list() {
        for (const [call, item] of stations) if (now() - item.at > KEEP_MS) stations.delete(call);
        for (const [call, time] of heardAt) if (now() - time > KEEP_MS) heardAt.delete(call);
        return [...stations.values()];
      },
      get: call => stations.get(call) ?? null
    };
  }

  const xy = ({ lat, lon }) => [(lon + 180) * 2, (90 - lat) * 2];
  function landPath(text) {
    return text.split("\n").filter(line => line.trim() && !line.startsWith("#"))
      .map(line => `M${line.trim().split(" ").map(pair => { const [lon, lat] = pair.split(",").map(Number); return xy({ lat, lon }).map(n => n.toFixed(1)).join(" "); }).join("L")}Z`).join("");
  }

  // Great circle from one place to another, cut where it leaves the map by one side.
  function route(a, b, steps = 48) {
    const rad = Math.PI / 180;
    const vector = p => [Math.cos(p.lat * rad) * Math.cos(p.lon * rad), Math.cos(p.lat * rad) * Math.sin(p.lon * rad), Math.sin(p.lat * rad)];
    const u = vector(a), v = vector(b);
    const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
    if (angle < 1e-6 || Math.PI - angle < 1e-6) return "";
    let path = "", last = null;
    for (let i = 0; i <= steps; i += 1) {
      const s = Math.sin((1 - i / steps) * angle) / Math.sin(angle), t = Math.sin((i / steps) * angle) / Math.sin(angle);
      const [x, y, z] = [0, 1, 2].map(n => s * u[n] + t * v[n]);
      const point = xy({ lat: Math.atan2(z, Math.hypot(x, y)) / rad, lon: Math.atan2(y, x) / rad });
      path += `${last === null || Math.abs(point[0] - last) > 360 ? "M" : "L"}${point.map(n => n.toFixed(1)).join(" ")}`;
      last = point[0];
    }
    return path;
  }

  // World seen from one place (azimuthal equidistant): straight up is north, the angle is the antenna heading and the
  // distance from the centre is the distance on the ground. The rim, at radius 1, is the opposite point of the Earth.
  const HALF_TURN_KM = 20_015;
  function around(home) {
    const rad = Math.PI / 180, sin0 = Math.sin(home.lat * rad), cos0 = Math.cos(home.lat * rad);
    const heading = place => {
      const lat = place.lat * rad, turn = (place.lon - home.lon) * rad;
      const far = Math.acos(Math.max(-1, Math.min(1, sin0 * Math.sin(lat) + cos0 * Math.cos(lat) * Math.cos(turn)))) / Math.PI;
      const angle = Math.atan2(Math.sin(turn) * Math.cos(lat), cos0 * Math.sin(lat) - sin0 * Math.cos(lat) * Math.cos(turn)) / rad;
      return { azimuth: (angle + 360) % 360, far, km: far * HALF_TURN_KM };
    };
    const point = place => { const { azimuth, far } = heading(place); return [far * Math.sin(azimuth * rad), -far * Math.cos(azimuth * rad)]; };
    const back = (x, y) => ({ azimuth: (Math.atan2(x, -y) / rad + 360) % 360, km: Math.hypot(x, y) * HALF_TURN_KM });
    const opposite = { lat: -home.lat, lon: home.lon > 0 ? home.lon - 180 : home.lon + 180 };
    // Land that holds the opposite point goes all along the rim: it is drawn as the rim minus its outline (even-odd fill).
    const holds = ring => ring.reduce((inside, [lon, lat], i) => {
      const [lon2, lat2] = ring[(i || ring.length) - 1];
      return (lat > opposite.lat) !== (lat2 > opposite.lat) && opposite.lon < (lon2 - lon) * (opposite.lat - lat) / (lat2 - lat) + lon ? !inside : inside;
    }, false);
    const land = (text, r) => text.split("\n").filter(line => line.trim() && !line.startsWith("#")).map(line => {
      const ring = line.trim().split(" ").map(pair => pair.split(",").map(Number));
      // Near the opposite point a short edge sweeps a wide angle: each edge is halved until its drawing is short.
      const edge = (a, b, depth) => {
        const [x, y] = point({ lon: a[0], lat: a[1] }), [x2, y2] = point({ lon: b[0], lat: b[1] });
        if (depth === 0 || Math.hypot(x2 - x, y2 - y) < 0.04) return [`${(x * r).toFixed(1)} ${(y * r).toFixed(1)}`];
        const half = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return [...edge(a, half, depth - 1), ...edge(half, b, depth - 1)];
      };
      const points = ring.flatMap((place, i) => edge(place, ring[(i + 1) % ring.length], 9));
      return `${holds(ring) ? `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0Z` : ""}M${points.join("L")}Z`;
    });
    return { heading, point, back, land };
  }

  function mount({ doc, storage, onLog, onPick = () => {}, onTune = () => {} }) {
    const $ = id => doc.getElementById(id);
    if (!$("ftx-map")) return null;
    const NS = "http://www.w3.org/2000/svg";
    const book = createBook();
    const home = $("map-home");
    const lit = new Map(); // call -> { until, kind }
    let spots = new Map(), picked = null, dx = null, calling = null, timer = null;
    const place = () => gridPlace(home.value.trim());
    try { home.value = storage.getItem(HOME_KEY) || ""; } catch { /* storage may be denied */ }
    fetch("world-land-110m.txt").then(reply => (reply.ok ? reply.text() : Promise.reject(new Error("land")))).then(text => $("map-land").setAttribute("d", landPath(text)))
      .catch(() => { $("map-note").textContent = "No se pudo cargar el contorno de los continentes; las estaciones se ven igual."; });

    const node = (name, attributes) => {
      const element = doc.createElementNS(NS, name);
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
      return element;
    };

    function render() {
      const now = Date.now(), mine = place(), focused = doc.activeElement?.dataset?.call;
      const items = book.list();
      const lines = [], points = [];
      // Dots and letters keep a readable size when the map is drawn small.
      $("ftx-map").style.setProperty("--k", String(Math.max(1, Math.min(2, 720 / ($("map-svg").clientWidth || 720)))));
      const named = new Set(items.filter(item => lit.get(item.call)?.until > now).slice(-LABELS).map(item => item.call));
      let next = Infinity;
      for (const item of items) {
        const light = lit.get(item.call);
        const on = light && light.until > now;
        if (light && !on) lit.delete(item.call);
        if (on) next = Math.min(next, light.until - now);
        const kind = item.call === calling ? "calling" : item.logged ? "logged" : item.cq ? "cq" : "heard";
        const [x, y] = xy(item);
        if (mine && (on || item.call === picked || item.call === calling)) lines.push(node("path", { d: route(mine, item), class: `map-route ${kind}` }));
        const group = node("g", { class: `map-station ${kind}${on ? " lit" : ""}${item.exact ? "" : " rough"}${item.call === picked ? " picked" : ""}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, tabindex: "0", role: "button", "aria-label": item.call, "data-call": item.call });
        if (on) group.append(node("circle", { r: 11, class: "map-halo" }));
        group.append(node("circle", { r: 7, class: "map-hit" }), node("circle", { r: 3.2, class: "map-dot" }));
        if (named.has(item.call) || item.call === picked || item.call === calling) { const label = node("text", { x: x > 640 ? -7 : 7, y: -6, "text-anchor": x > 640 ? "end" : "start" }); label.textContent = item.call; group.append(label); }
        points.push(group);
      }
      if ($("map-spots").checked) for (const spot of spots.values()) {
        const [x, y] = xy(spot);
        const group = node("g", { class: `map-station spot${spot.call === picked ? " picked" : ""}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, tabindex: "0", role: "button", "aria-label": `${spot.call} ${(spot.freqHz / 1000).toFixed(1)} kHz`, "data-call": spot.call });
        group.append(node("circle", { r: 7, class: "map-hit" }), node("path", { class: "map-dot", d: "M0-4.5L4 3H-4Z" }));
        if (spot.call === picked) { const label = node("text", { x: x > 640 ? -7 : 7, y: -6, "text-anchor": x > 640 ? "end" : "start" }); label.textContent = spot.call; group.append(label); }
        points.unshift(group); // under the stations heard
      }
      if (mine) { const [x, y] = xy(mine); points.push(node("path", { class: "map-home", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, d: "M0-7L7 0L0 7L-7 0Z" })); }
      $("map-routes").replaceChildren(...lines);
      $("map-stations").replaceChildren(...points);
      if (focused) [...$("map-stations").children].find(element => element.dataset.call === focused)?.focus();
      $("map-count").textContent = String(items.length);
      const spot = picked && spots.get(picked);
      const item = picked && (book.get(picked) ?? spot);
      $("map-picked").hidden = !item;
      $("map-tune").hidden = !spot;
      if (item) {
        $("map-picked-text").textContent = item === spot ? [spot.call, `${(spot.freqHz / 1000).toFixed(1)} kHz`, spot.comment, spot.time].filter(Boolean).join(" · ") : [item.call, item.grid, item.snr === null ? null : `${item.snr} dB`, `${new Date(item.at).toISOString().slice(11, 16)} UTC`].filter(Boolean).join(" · ");
        $("map-rough").hidden = item.exact;
      }
      clearTimeout(timer);
      timer = setTimeout(render, Math.min(next + 50, 60_000));
    }

    const light = call => { lit.set(call, { until: Date.now() + LIGHT_MS }); };
    const pick = target => { const call = target.closest?.("[data-call]")?.dataset.call; if (call) { picked = call; render(); const item = book.get(call); if (item) onPick(item); } };
    $("map-stations").addEventListener("click", event => pick(event.target));
    $("map-stations").addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(event.target); } });
    $("map-log").addEventListener("click", () => { const item = book.get(picked) ?? spots.get(picked); if (item) onLog(item); });
    $("map-tune").addEventListener("click", () => { const spot = spots.get(picked); if (spot) onTune(spot.freqHz); });
    $("map-spots").addEventListener("change", render);
    home.addEventListener("change", () => { try { storage.setItem(HOME_KEY, home.value.trim().toUpperCase()); } catch { /* storage may be denied */ } render(); });
    render();

    return {
      book,
      heard(rows, mode) { const fresh = book.heard(rows, mode); if (fresh.length) { fresh.filter(call => Date.now() - book.get(call).at < FRESH_MS).forEach(light); render(); } },
      heardCall(call) { const item = book.add(call); if (item) { light(call); render(); } },
      // A message this operator has just scheduled: a CQ lights their own place, an answer the station it goes to.
      sent(message, mode) {
        const found = parse(message, mode);
        if (!found) return;
        if (found.grid && !home.value) { home.value = found.grid; home.dispatchEvent(new Event("change")); }
        calling = found.to;
        if (calling && book.add(calling)) light(calling);
        $("ftx-map").classList.toggle("cq", found.cq);
        clearTimeout(dx);
        dx = setTimeout(() => { calling = null; $("ftx-map").classList.remove("cq"); render(); }, 20_000);
        render();
      },
      logged(call, grid) { const item = book.log(call, grid); if (item) { light(item.call); picked = item.call; render(); } },
      grid: () => home.value.trim(),
      // Spots of the DX cluster, newest first: one per callsign.
      spots(list, status) {
        spots = new Map();
        for (const spot of list) { const place = !spots.has(spot.call) && callPlace(spot.call); if (place) spots.set(spot.call, { ...spot, ...place }); }
        $("map-cluster").textContent = status;
        render();
      },
      known(calls) { book.known(calls); render(); }
    };
  }

  const api = { parse, gridPlace, callPlace, createBook, route, landPath, around, mount, KEEP_MS, HOME_KEY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RemoteMap = api;
})(typeof self !== "undefined" ? self : globalThis);
