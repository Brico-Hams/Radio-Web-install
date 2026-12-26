"use strict";
// The admin page script run against a minimal fake DOM and fetch: errors next to the pressed button, the unlock and
// resources controls of a radio card, the session countdown and the TX poll stopping when the session is gone.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "remote-admin-ui.js"), "utf8");

class El {
  constructor(tag) {
    this.tag = tag;
    this.attrs = {};
    this.dataset = {};
    this.children = [];
    this.listeners = {};
    this.hidden = false;
    this.value = "";
    this.checked = false;
    this.options = [{}, {}, {}];
    this.selectedOptions = [];
    this._text = "";
    this.style = {};
    const classes = new Set();
    this.classList = { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: name => classes.has(name) };
  }
  get textContent() { return this._text + this.children.map(child => (typeof child === "string" ? child : child.textContent)).join(""); }
  set textContent(value) { this._text = String(value); this.children = []; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this._text = ""; this.children = nodes; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  removeAttribute(name) { delete this.attrs[name]; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  closest() { return new El("section"); }
  focus() {}
  scrollIntoView() {}
  querySelectorAll() { return []; }
  click() { return Promise.all((this.listeners.click ?? []).map(fn => fn())); }
  descendants() { return this.children.flatMap(child => (typeof child === "string" ? [] : [child, ...child.descendants()])); }
}

async function flush() { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); }

async function boot(handlers) {
  const ids = new Map();
  const all = [];
  const intervals = [];
  const calls = [];
  const clock = { t: 1_000_000 };
  const document = {
    hidden: false,
    getElementById: id => { if (!ids.has(id)) ids.set(id, new El("div")); return ids.get(id); },
    createElement: tag => { const node = new El(tag); all.push(node); return node; },
    querySelector: selector => {
      const [, name, value] = /^\[([\w-]+)="(.*)"\]$/.exec(selector);
      return all.find(node => node.attrs[name] === value) ?? null;
    },
    addEventListener: (type, fn) => { if (type === "DOMContentLoaded") document.start = fn; }
  };
  class FakeDate extends Date { static now() { return clock.t; } }
  const fetch = async (route, options = {}) => {
    const key = `${options.method ?? "GET"} ${route}`;
    calls.push({ key, body: options.body ? JSON.parse(options.body) : undefined });
    const [status, body, headers = {}] = await (handlers[key] ?? USERS_ROUTE[key])();
    return { ok: status < 400, status, json: async () => body, headers: { get: name => headers[name] ?? null } };
  };
  const context = vm.createContext({
    document, fetch, CSS: { escape: value => value }, Date: FakeDate, console,
    location: { search: "", hostname: "localhost" }, URLSearchParams, Intl,
    setInterval: (fn, delay) => { intervals.push({ fn, delay }); return intervals.length; }, clearInterval() {},
    setTimeout: () => 0, clearTimeout() {}
  });
  vm.runInContext(source, context);
  document.start();
  await flush();
  return { document, calls, clock, ids, all, intervals, byName: name => all.find(node => node.attrs["aria-label"] === name), interval: delay => intervals.find(item => item.delay === delay).fn };
}

const FOX = { available: true, owner: true, supported: true, installed: false, version: "0.99.122", sizeMb: 50, phase: null, failure: null, service: "off", radio: null, port: null, receiver: null, radios: ["main"] };
const ANGEL = { available: true, owner: true, supported: true, installed: false, version: "8.4.0", sizeMb: 424, phase: null, failure: null, service: "off", radio: null, follow: true, spectrumPort: null, receiver: null, devices: [{ name: "RTL-SDR", ready: false }], radios: ["main"], foxsdr: false };
const USERS_ROUTE = {
  "GET /api/admin/sdrangel": async () => [200, ANGEL],
  "GET /api/admin/foxsdr": async () => [200, FOX],
  "GET /api/admin/reservations": async () => [200, { reservations: [] }], "GET /api/admin/relay": async () => [200, { configured: false }],
  "GET /api/admin/users": async () => [200, { owner: true, users: [] }] };
const STATE = { pinSet: true, loggedIn: true, v2: true, csrf: "csrf" };
const ACCESS = { operators: [], clients: [], stations: [{ id: "sta_1", name: "S1", radios: ["main", "second"] }] };
function pageHandlers(radios, extra = {}) {
  return {
    "GET /api/admin/state": async () => [200, STATE],
    "GET /api/admin/access": async () => [200, ACCESS],
    "GET /api/admin/radio-config": async () => [200, { profiles: [], bauds: [], connections: [] }],
    "GET /api/admin/radios/tx": async () => [200, { radios }],
    "GET /api/admin/enrollments": async () => [200, { pending: [] }],
    ...extra
  };
}
const txEntry = (radioId, more = {}) => ({ stationId: "sta_1", radioId, tx: { enabled: false, ratedPowerW: null }, transmitting: null, blocked: false, resources: null, isolated: false, ...more });
const byText = (page, text) => page.all.find(node => node.tag === "button" && node.textContent === text);
const alertOf = (page, radioId) => page.all.find(node => node.attrs["data-radio-alert"] === radioId);

test("a failed TX activation shows its reason in the radio card as well as in the page status", async () => {
  const page = await boot(pageHandlers([txEntry("main"), txEntry("second")], {
    "POST /api/admin/radios/tx": async () => [400, { code: "TX_CONFIRMATIONS_MISSING", error: "x" }]
  }));
  const alert = alertOf(page, "main");
  assert.equal(alert.attrs.role, "alert");
  assert.equal(alert.hidden, true);
  const enable = page.all.filter(node => node.tag === "button" && node.textContent === "Activar TX")[0];
  await enable.click();
  await flush();
  assert.match(alert.textContent, /confirmaciones de límite de tiempo de TX y de accesos remotos/);
  assert.equal(alert.hidden, false);
  assert.equal(alertOf(page, "second").hidden, true, "the other card is untouched");
  assert.match(page.ids.get("admin-status").textContent, /confirmaciones/);
});

test("remote CW is offered only where the radio can send it, and travels with the activation", async () => {
  const page = await boot(pageHandlers([txEntry("main", { cwSupported: true }), txEntry("second")], {
    "POST /api/admin/radios/tx": async () => [200, { ok: true }]
  }));
  const boxes = page.all.filter(node => /^tx-cw-/.test(node.attrs.id ?? ""));
  assert.deepEqual(boxes.map(node => node.attrs.id), ["tx-cw-main"]);
  assert.equal(Boolean(boxes[0].checked), false);
  boxes[0].checked = true;
  const enable = page.all.filter(node => node.tag === "button" && node.textContent === "Activar TX");
  await enable[0].click();
  await flush();
  assert.equal(page.calls.findLast(call => call.key === "POST /api/admin/radios/tx").body.cw, true);
});

test("the unlock button shows only on a blocked radio, and an unconfirmed RX gives a clear message", async () => {
  const page = await boot(pageHandlers([txEntry("main", { blocked: true }), txEntry("second")], {
    "POST /api/admin/radios/unlock": async () => [409, { code: "RX_NOT_CONFIRMED", error: "x" }]
  }));
  const unlocks = page.all.filter(node => node.attrs["data-unlock"]);
  assert.deepEqual(unlocks.map(node => [node.attrs["data-unlock"], node.hidden]), [["main", false], ["second", true]]);
  await unlocks[0].click();
  await flush();
  assert.deepEqual(page.calls.find(call => call.key === "POST /api/admin/radios/unlock").body, { radioId: "main" });
  assert.match(alertOf(page, "main").textContent, /No se ha confirmado que la radio esté en recepción/);
  assert.equal(alertOf(page, "main").hidden, false);
});

test("the resources fields send the names and the isolated flag, and show the saved values", async () => {
  const page = await boot(pageHandlers([txEntry("main", { resources: ["ant-1", "amp-2"], isolated: true }), txEntry("second")], {
    "POST /api/admin/radios/resources": async () => [200, { ok: true }]
  }));
  const field = id => page.all.find(node => node.attrs.id === id);
  assert.equal(field("tx-resources-main").value, "ant-1, amp-2");
  assert.equal(field("tx-isolated-main").checked, true);
  assert.equal(page.all.some(node => node.tag === "label" && node.attrs.for === "tx-resources-main"), true, "labelled field");
  const saves = page.all.filter(node => node.tag === "button" && node.textContent === "Guardar recursos");
  field("tx-resources-main").value = " ant-1 , amp-2,, ";
  await saves[0].click();
  await flush();
  const posts = () => page.calls.filter(call => call.key === "POST /api/admin/radios/resources");
  assert.deepEqual(posts()[0].body, { radioId: "main", resources: ["ant-1", "amp-2"], isolated: true });
  await saves[1].click();
  await flush();
  assert.deepEqual(posts()[1].body, { radioId: "second", resources: null, isolated: false }, "no names and not isolated: shares with everyone");
});

test("the session warning appears under 2 minutes and a background poll never renews it", async () => {
  const page = await boot(pageHandlers([txEntry("main")], {
    "GET /api/admin/state": async () => [200, STATE, { "X-Admin-Session-Expires": "100" }]
  }));
  const box = page.document.getElementById("admin-session");
  page.interval(1000)();
  assert.equal(box.hidden, false);
  assert.match(page.ids.get("admin-session-left").textContent, /1 min 40 s/);
  page.clock.t += 50_000;
  page.interval(1000)();
  assert.match(page.ids.get("admin-session-left").textContent, /0 min 50 s/);
  const polls = page.calls.length;
  await page.interval(5000)();
  assert.equal(page.calls.length, polls + 1);
  assert.equal(page.calls.at(-1).key, "GET /api/admin/radios/tx");
  page.clock.t += 60_000;
  page.interval(1000)();
  assert.equal(box.hidden, true, "expired: the login view takes over");
});

test("the TX poll stops on an expired session and the login view is shown, until the next login", async () => {
  let expired = false;
  let loggedIn = true;
  const page = await boot(pageHandlers([], {
    "POST /api/admin/login": async () => [200, { csrf: "csrf" }],
    "GET /api/admin/state": async () => [200, { ...STATE, loggedIn }],
    "GET /api/admin/radios/tx": async () => (expired ? [401, { code: "ADMIN_SESSION" }] : [200, { radios: [txEntry("main")] }])
  }));
  const count = key => page.calls.filter(call => call.key === key).length;
  const poll = page.interval(5000);
  expired = true;
  loggedIn = false;
  const states = count("GET /api/admin/state");
  await poll();
  assert.equal(count("GET /api/admin/radios/tx"), 2, "initial load plus the one rejected poll");
  assert.equal(count("GET /api/admin/state"), states + 1, "the refresh path shows the login view");
  assert.equal(page.document.getElementById("admin-panel").hidden, true);
  // Even with the panel shown again, nothing polls until a login refreshes the page.
  page.document.getElementById("admin-panel").hidden = false;
  await poll();
  await poll();
  assert.equal(count("GET /api/admin/radios/tx"), 2, "no more 401s");
  loggedIn = true;
  expired = false;
  await page.document.getElementById("login-go").click();
  await flush();
  await poll();
  assert.equal(count("GET /api/admin/radios/tx"), 4, "a login refreshes the page (one load) and polling resumes");
});


test("the accessories offer only devices that fit the model and saving keeps the file-only amplifier link", async () => {
  const devices = [
    { id: "yaesu-ftx1-atas", kind: "tuner", maker: "Yaesu", model: "ATAS-120", fits: ["yaesu-ftx-1"], driver: "ftx1-atas" },
    { id: "ldg-autotuners", kind: "tuner", maker: "LDG", model: "autotuners", fits: null, driver: null },
    { id: "gemini-dx1200-hf1k", kind: "amplifier", maker: "Gemini", model: "DX1200", fits: null, driver: "gemini" }
  ];
  const connection = { id: "main", profile: "yaesu-ftx-1", model: 1051, path: "COM7",
    accessories: { antenna: { kind: "dynamic" }, tuner: { device: "yaesu-ftx1-atas" }, amplifier: { device: "gemini-dx1200-hf1k", operateAllowed: true, host: "10.0.0.9", port: 4001, outputW: 1000 } } };
  const profiles = [{ id: "yaesu-ftx-1", maker: "Yaesu", model: "FTX-1", usb: true }, { id: "qrplabs-qmx", maker: "QRP Labs", model: "QMX", usb: true }];
  const page = await boot(pageHandlers([txEntry("main"), txEntry("second")], {
    "GET /api/admin/radio-config": async () => [200, { profiles, bauds: [], connections: [connection], accessoryDevices: devices }],
    "POST /api/admin/radio-config": async () => [200, { ok: true, restartRequired: true }]
  }));
  await page.all.find(node => node.attrs["aria-label"] === "Configurar main").click();
  const optionIds = id => page.ids.get(id).children.map(option => option.attrs.value);
  assert.deepEqual(optionIds("radio-tuner"), ["", "yaesu-ftx1-atas", "ldg-autotuners"]);
  assert.equal(page.ids.get("radio-tuner").value, "yaesu-ftx1-atas");
  assert.equal(page.ids.get("radio-antenna").value, "dynamic");
  assert.equal(page.ids.get("radio-amplifier-watts").value, 1000);
  // Another model drops the FTX-1's own tuner from the list.
  page.ids.get("radio-profile").value = "qrplabs-qmx";
  await Promise.all(page.ids.get("radio-profile").listeners.change.map(fn => fn()));
  assert.deepEqual(optionIds("radio-tuner"), ["", "ldg-autotuners", "yaesu-ftx1-atas"], "the saved device stays listed, never dropped silently");
  page.ids.get("radio-profile").value = "yaesu-ftx-1";
  page.ids.get("radio-tuner").value = "";
  page.ids.get("radio-port").value = "COM7";
  page.ids.get("radio-transport").value = "usb";
  await Promise.all(page.ids.get("radio-editor").listeners.submit.map(fn => fn({ preventDefault() {} })));
  await flush();
  const body = page.calls.find(call => call.key === "POST /api/admin/radio-config").body;
  assert.deepEqual(body.accessories, {
    antenna: { kind: "dynamic" }, tuner: {},
    amplifier: { operateAllowed: true, host: "10.0.0.9", port: 4001, device: "gemini-dx1200-hf1k", outputW: 1000 }
  });
});

test("the end of a preflight replaces the running notice and highlights the report to validate", async () => {
  let running = false;
  const report = { id: "r1", startedAt: "2026-01-01T00:00:00.000Z", outcome: "complete" };
  const page = await boot(pageHandlers([txEntry("main")], {
    "GET /api/admin/preflight?radioId=main": async () => [200, { status: { state: "legacy", modes: [] }, state: { running, supported: ["voice"] }, reports: running ? [] : [report] }],
    "POST /api/admin/preflight/start": async () => { running = true; return [202, { ok: true }]; },
    "POST /api/admin/preflight/stop": async () => { running = false; return [200, { stopped: true }]; }
  }));
  for (const name of ["ownerPresent", "dummyLoad"]) page.all.find(node => node.attrs.id === `pf-${name}-main`).checked = true;
  await byText(page, "Iniciar preflight").click();
  await flush();
  assert.equal(page.ids.get("admin-status").textContent, "Preflight en marcha.");
  await byText(page, "Parar").click();
  await flush();
  assert.equal(page.ids.get("admin-status").textContent, "Preflight terminado sin fallos. Revisa el informe y pulsa Validar.");
  assert.ok(page.all.some(node => node.textContent === "Validar" && node.attrs.class === "primary"));
});

test("opening the test tab asks again which modes the radio can send", async () => {
  let supported = ["voice"];
  const page = await boot(pageHandlers([txEntry("main", { cwSupported: true })], {
    "GET /api/admin/radio-config": async () => [200, { profiles: [{ id: "qrplabs-qmx", maker: "QRP Labs", model: "QMX" }], bauds: [], connections: [{ id: "main", profile: "qrplabs-qmx", path: "COM9" }] }],
    "GET /api/admin/preflight?radioId=main": async () => [200, { status: { state: "legacy", modes: [] }, state: { running: false, supported }, reports: [] }]
  }));
  const box = () => page.all.findLast(node => node.attrs.id === "pf-mode-cw-main");
  await page.byName("Configurar main").click();
  assert.equal(box().disabled, true);
  supported = ["voice", "cw"];
  await page.document.getElementById("tab-test").click();
  await flush();
  assert.equal(box().disabled, false);
});

test("a preflight start without both declarations names the missing one and sends nothing", async () => {
  const page = await boot(pageHandlers([txEntry("main")], {
    "GET /api/admin/preflight?radioId=main": async () => [200, { status: { state: "legacy", modes: [] }, state: { running: false, supported: ["voice"] }, reports: [] }],
    "POST /api/admin/preflight/start": async () => [200, { started: true }]
  }));
  const box = name => page.all.find(node => node.attrs.id === `pf-${name}-main`);
  const start = byText(page, "Iniciar preflight");
  const starts = () => page.calls.filter(call => call.key === "POST /api/admin/preflight/start").length;
  await start.click();
  await flush();
  assert.match(page.ids.get("admin-status").textContent, /«Estoy delante de la estación»/);
  box("ownerPresent").checked = true;
  await start.click();
  await flush();
  assert.match(page.ids.get("admin-status").textContent, /«Hay una carga ficticia o una antena adecuada/);
  assert.equal(starts(), 0);
  box("dummyLoad").checked = true;
  await start.click();
  await flush();
  assert.equal(starts(), 1);
});

test("the live page shows a transmission with its SWR and clears every reading when the station stops answering", async () => {
  const radio = { id: "main", stationId: "sta_1", state: "tx", transmitting: true, blocked: false, freq: 7084000, mode: "PKTUSB", smeter: null, powerW: 4.7, swr: null,
    swrInfinite: true, alc: null, setPowerW: 5, ratedPowerW: 10, swrTrip: false, tuning: false, inUse: true, operator: "EA5TEST", preflightStep: null, txEnabled: true };
  let live = async () => [200, { running: true, https: true, relay: { configured: false, connected: false }, clients: 1, radios: [radio] }];
  const page = await boot(pageHandlers([txEntry("main"), txEntry("second")], {
    "GET /api/admin/radio-config": async () => [200, { profiles: [{ id: "yaesu-ftx-1", maker: "Yaesu", model: "FTX-1", usb: true }], bauds: [], connections: [{ id: "main", profile: "yaesu-ftx-1", path: "COM7" }] }],
    "GET /api/admin/preflight?radioId=main": async () => [200, { status: { state: "legacy", modes: [] }, state: { running: false, supported: [] }, reports: [] }],
    "GET /api/admin/preflight?radioId=second": async () => [200, { status: { state: "legacy", modes: [] }, state: { running: false, supported: [] }, reports: [] }],
    "GET /api/admin/reservations": async () => [200, { reservations: [] }],
    "GET /api/admin/relay": async () => [200, { configured: false }],
    "GET /api/admin/live": () => live()
  }));
  const fronts = page.ids.get("live-radios");
  for (const text of ["Yaesu FTX-1", "En transmisión", "7.084", "4,7 W", "Muy alta", "EA5TEST"]) assert.ok(fronts.textContent.includes(text), text);
  assert.ok(fronts.textContent.includes("Falta indicar el modelo y el puerto de esta radio."), "a radio without a connection says what is missing");
  live = async () => [500, {}];
  await page.byName("Configurar main").click();
  await flush();
  assert.ok(fronts.textContent.includes("Sin datos en directo."));
  assert.equal(fronts.textContent.includes("7.084"), false, "no old frequency is shown as a live one");
  assert.equal(page.ids.get("station-services").textContent, "Sin datos de la estación");
});

test("the users list shows who is behind each administrator and asks before unlinking", async () => {
  let linked = true;
  const view = () => ({ owner: true, users: [
    { login: "ea5test", enabled: true, lastAt: 5, identities: linked ? [{ provider: "google", label: "me@example.com", linkedAt: 5 }] : [] },
    { login: "old", enabled: false, lastAt: null, identities: [] }
  ] });
  const page = await boot(pageHandlers([], {
    "GET /api/admin/users": async () => [200, view()],
    "POST /api/admin/local/unlink": async () => { linked = false; return [200, { ok: true }]; }
  }));
  const list = page.ids.get("users-list");
  assert.match(list.textContent, /ea5test.*Google.*me@example\.com.*old.*Revocado.*Reactivar/s);
  const ask = page.byName("Desvincular Google de ea5test");
  await ask.click();
  const sent = () => page.calls.filter(call => call.key === "POST /api/admin/local/unlink");
  assert.equal(sent().length, 0, "the first press only asks");
  await list.descendants().find(node => node.textContent === "Sí, desvincular" && node.tag === "button").click();
  await flush();
  assert.deepEqual(sent().map(call => ({ ...call.body })), [{ login: "ea5test", provider: "google" }]);
  assert.doesNotMatch(list.textContent, /me@example/);
});

test("an administrator who signs in with their own account sees only it and no buttons", async () => {
  const page = await boot(pageHandlers([], {
    "GET /api/admin/users": async () => [200, { owner: false, users: [{ login: "ea5test", enabled: true, lastAt: 5, identities: [{ provider: "google", label: null, linkedAt: 5 }] }] }]
  }));
  const list = page.ids.get("users-list");
  assert.match(list.textContent, /El correo aparecerá/);
  assert.equal(list.descendants().filter(node => node.tag === "button").length, 0);
  assert.equal(page.ids.get("users-self").hidden, false);
});

test("a damaged identity store shows its error in Users and leaves the rest of the page working", async () => {
  const page = await boot(pageHandlers([txEntry("main")], { "GET /api/admin/users": async () => [400, { code: "ERR_SQLITE_ERROR", error: "x" }] }));
  assert.equal(page.ids.get("users-alert").hidden, false);
  assert.ok(page.ids.get("users-alert").textContent.length > 0);
  assert.equal(page.ids.get("admin-status").textContent, "");
});

test("SDRangel: one button installs it with the receiver driver, and the page follows it until it runs", async () => {
  let angel = ANGEL;
  const page = await boot(pageHandlers([], {
    "GET /api/admin/sdrangel": async () => [200, angel],
    "POST /api/admin/sdrangel/disable": async () => [200, { ok: true }],
    "POST /api/admin/sdrangel/enable": async () => { angel = { ...ANGEL, phase: "installing" }; return [202, { ok: true }]; }
  }));
  const id = name => page.ids.get(`sdrangel-${name}`);
  assert.deepEqual([id("setup").hidden, id("notice").hidden, id("driver").hidden], [false, false, false]);
  assert.equal(id("enable").textContent, "Instalar y activar SDRangel");
  assert.equal(id("devices").children[0].textContent, "Receptor RTL-SDR: falta su controlador.");
  page.document.getElementById("sdrangel-follow").checked = true;
  await id("enable").click();
  await flush();
  assert.deepEqual({ ...page.calls.find(call => call.key === "POST /api/admin/sdrangel/enable").body }, { radio: "main", follow: true });
  assert.match(id("state").textContent, /Acepta el permiso/);
  assert.deepEqual([id("setup").hidden, id("notice").hidden, id("disable").hidden], [true, true, true]);
  angel = { ...ANGEL, installed: true, service: "on", radio: "main", receiver: { name: "RTLSDR", running: true, frequencyHz: 14250000, spanHz: 2000000 } };
  await id("disable").click();
  await flush();
  assert.match(id("reading").textContent, /^RTLSDR · 14[.,]25 MHz · ± 1 MHz$/);
  assert.deepEqual([id("driver").hidden, id("start").hidden, id("disable").hidden], [false, true, false]);
});

test("a connected SDR receiver is added to the radios with one button and shows nothing to transmit", async () => {
  const profiles = [{ id: "rtl-sdr", maker: "RTL-SDR", model: "RTL-SDR (SDRangel)", bridge: true }];
  let connections = [], access = { ...ACCESS };
  const page = await boot(pageHandlers([], {
    "GET /api/admin/access": async () => [200, access],
    "GET /api/admin/radio-config": async () => [200, { profiles, bauds: [], connections }],
    "GET /api/admin/sdrangel": async () => [200, { ...ANGEL, radios: ["main", "rtl-sdr"], receiverRadio: connections.length ? "rtl-sdr" : null }],
    "POST /api/admin/sdrangel/driver": async () => [202, { ok: true }],
    "POST /api/admin/radio-config": async () => {
      connections = [{ id: "rtl-sdr", profile: "rtl-sdr", external: "127.0.0.1:8140" }];
      access = { ...ACCESS, stations: [{ id: "sta_1", name: "S1", radios: ["main", "rtl-sdr"] }] };
      return [200, { ok: true }];
    }
  }));
  const id = name => page.document.getElementById(name);
  id("radio-station").value = "sta_1";
  await id("sdrangel-driver").click();
  await flush();
  assert.equal(id("radio-add-sdr").hidden, false);
  await id("radio-add-sdr").click();
  await flush();
  assert.deepEqual({ ...page.calls.find(call => call.key === "POST /api/admin/radio-config").body }, { stationId: "sta_1", radioId: "rtl-sdr", profile: "rtl-sdr", transport: "bridge", endpoint: "127.0.0.1:8140" });
  assert.deepEqual(["radio-add-sdr", "radio-tabs", "radio-cat", "radio-sound", "radio-accessories", "sdrangel-follow-row"].map(name => id(name).hidden), [true, true, true, true, true, true]);
  assert.equal(id("sdrangel-radio").value, "rtl-sdr");
  assert.match(id("radio-profile-info").textContent, /solo recepción/);
});

test("without the PIN, SDRangel can be seen but not installed", async () => {
  const page = await boot(pageHandlers([], { "GET /api/admin/sdrangel": async () => [200, { ...ANGEL, owner: false }] }));
  assert.deepEqual(["owner", "setup", "driver", "start", "disable", "notice"].map(name => page.ids.get(`sdrangel-${name}`).hidden), [false, true, true, true, true, true]);
});

test("FoxSDR is installed only after the licence is accepted, and the page follows it until it runs", async () => {
  let fox = FOX;
  const page = await boot(pageHandlers([], {
    "GET /api/admin/foxsdr": async () => [200, fox],
    "POST /api/admin/foxsdr/enable": async () => { if (fox.service !== "on") fox = { ...FOX, phase: "downloading" }; return [202, { ok: true }]; }
  }));
  const id = name => page.ids.get(`foxsdr-${name}`);
  const sent = () => page.calls.filter(call => call.key === "POST /api/admin/foxsdr/enable");
  assert.equal(id("setup").hidden, false);
  await id("enable").click();
  assert.equal(sent().length, 0);
  assert.match(id("alert").textContent, /acepta la licencia/);
  id("license").checked = true;
  await id("enable").click();
  await flush();
  assert.deepEqual({ ...sent()[0].body }, { radio: "main", acceptLicense: true });
  assert.match(id("state").textContent, /Descargando/);
  assert.deepEqual([id("setup").hidden, id("alert").hidden], [true, true]);
  fox = { ...FOX, installed: true, service: "on", radio: "main", port: 8073, receiver: { running: true, faulted: false, frequencyHz: 7.1e6, mode: "LSB", signalDb: -61.6 } };
  await id("start").click();
  await flush();
  assert.equal(id("local").href, "http://127.0.0.1:8073/");
  assert.deepEqual([id("local").hidden, id("disable").hidden, id("start").hidden], [false, false, true]);
  assert.match(id("reading").textContent, /MHz · LSB · -62 dB/);
});
