"use strict";

const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const http = require("node:http");
const { once } = require("node:events");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { promisify } = require("node:util");

const browser = process.env.RADICODEX_DOM_BROWSER;
const root = path.join(__dirname, "..");

// Runs inside Chromium with the original console markup, CSS, JS and canvas.
function exerciseSpectrum() {
  const firstFrame = { startHz: 10489676000, endHz: 10489724000, levels: [-90, -42] };
  let frame = firstFrame;
  const commands = [];
  const stationRequests = [];
  const foxRequests = [];
  const cwChanges = [];
  const errors = [];
  window.addEventListener("error", event => errors.push(event.message));
  window.addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
  window.EventSource = class extends EventTarget { close() {} };
  if (!location.pathname.startsWith("/remote-client/")) sessionStorage.setItem("radicodex.remote.token", "dom-test-only");
  window.fetch = async (input, options) => {
    const url = new URL(input, location.href);
    let data = {};
    if (url.pathname === "/api/remote-client/key" && options.method === "POST") data = { key: "k".repeat(43) };
    if (url.pathname.endsWith("/api/v2/stations")) data = { stations: [{ name: "Prueba", radios: ["qmx", "ftx1"] }] };
    if (url.pathname.endsWith("/api/config")) data = { radioScope: "sdr", rfSpectrum: "sdrangel", audio: { rx: false }, foxsdr: location.hash !== "#v=2" };
    if (url.pathname.endsWith("/api/foxsdr/status")) {
      foxRequests.push(url.searchParams.get("radio"));
      if (foxRequests.length === 2) return Response.json({}, { status: 503 });
      data = { running: true, faulted: false, frequencyHz: 7101000, mode: "USB", signalDb: -55 };
    }
    if (url.pathname.endsWith("/api/cw/memories")) {
      const memories = Array(8).fill("CQ");
      if (options.method === "POST") {
        const change = JSON.parse(options.body);
        cwChanges.push(change);
        memories[change.slot - 1] = change.text;
      }
      data = { memories, callsign: "EA5TEST", slotUpdates: true };
    }
    if (url.pathname.endsWith("/api/spectrum")) {
      stationRequests.push(url.searchParams.get("radio"));
      data = { frame };
    }
    if (url.pathname.endsWith("/api/cmd")) commands.push(options?.body);
    return new Response(JSON.stringify(data));
  };
  const el = id => document.getElementById(id);
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const until = async (condition, message) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(message);
  };
  const clickAt = (canvas, fraction) => {
    canvas.scrollIntoView();
    const rect = canvas.getBoundingClientRect();
    check(rect.width > 0, "gráfica sin superficie visible");
    const event = new MouseEvent("click", { bubbles: true, clientX: Math.round(rect.left + rect.width * fraction) });
    canvas.dispatchEvent(event);
    return (event.clientX - rect.left) / rect.width;
  };
  const frequencyAt = fraction => Math.round(firstFrame.startHz + 48000 * fraction);
  const markerText = hz => `${(hz / 1e6).toFixed(6)} MHz`;

  window.addEventListener("DOMContentLoaded", async () => {
    try {
      if (location.hash === "#v=2") check(window.radicodexSession("dom_test_session_001"), "sesión Android rechazada");
      const marker = el("scope-rf-marker");
      const line = el("scope-line");
      const fall = el("scope-fall");
      await until(() => !el("scope").hidden && !marker.hidden, "la gráfica RF no llegó a mostrarse");
      if (location.hash === "#v=2") {
        check(el("foxsdr-panel").hidden, "FoxSDR aparece sin estar configurado");
      } else {
        el("tab-settings").click();
        el("foxsdr-panel").open = true;
        const refreshFox = el("foxsdr-refresh");
        refreshFox.click();
        check(refreshFox.disabled && el("foxsdr-status").textContent === "Consultando FoxSDR…", "falta indicar la carga de FoxSDR");
        await until(() => !el("foxsdr-values").hidden, "faltan los datos de FoxSDR");
        check(el("foxsdr-values").textContent === "7101000 Hz · USB · -55 dB", "telemetría FoxSDR incorrecta");
        refreshFox.click();
        await until(() => !refreshFox.disabled, "FoxSDR no permite reintentar");
        check(el("foxsdr-values").hidden && el("foxsdr-status").textContent === "FoxSDR no disponible.", "FoxSDR conserva datos obsoletos");
        refreshFox.click();
        await until(() => !el("foxsdr-values").hidden, "FoxSDR no recuperó la telemetría");
        check(foxRequests.length === 3 && foxRequests.every(id => id === "qmx"), "se consultó FoxSDR de otra radio");
        el("tab-band").click();
      }
      const template = el("cw-memories").querySelector("input");
      check(template && !template.readOnly, "memoria CW no editable");
      template.value = "CQ DE {MYCALL}";
      template.dispatchEvent(new Event("change"));
      await until(() => cwChanges.length && !template.readOnly, "la memoria CW no se guardó");
      check(cwChanges[0].slot === 1 && cwChanges[0].text === "CQ DE {MYCALL}", "la consola no guardó la posición editada");
      if (location.hash === "#v=2" || location.pathname.startsWith("/remote-client/")) {
        check(!el("console-radio-picker").hidden && el("console-radio").value === "qmx", "selector de radio sin activar");
      }
      check(line.getAttribute("aria-label") === "Espectro de radiofrecuencia", "nombre accesible RF incorrecto");
      const markerHz = frequencyAt(clickAt(line, 0.5));
      check(marker.textContent.includes(markerText(markerHz)), "frecuencia central incorrecta");
      const markerX = Math.round(((markerHz - firstFrame.startHz) / 48000) * (line.width - 1));
      const context = line.getContext("2d");
      await until(() => context.getImageData(markerX, 10, 1, 1).data.slice(0, 3).every(value => value >= 120),
        "falta la línea blanca del marcador en el lienzo");
      el("scope-pause").click();
      check(el("scope-pause").getAttribute("aria-pressed") === "true", "pausa sin estado accesible");
      clickAt(fall, 0.75);
      check(marker.textContent.includes(markerText(markerHz)), "la gráfica pausada movió el marcador");
      el("scope-pause").click();
      const waterfallHz = frequencyAt(clickAt(fall, 0.75));
      check(marker.textContent.includes(markerText(waterfallHz)), "frecuencia de la cascada incorrecta");
      el("scope-peak").click();
      check(el("scope-peak").getAttribute("aria-pressed") === "true", "retención de picos desactivada");
      el("scope-smooth").click();
      check(el("scope-smooth").getAttribute("aria-pressed") === "true", "suavizado desactivado");
      frame = null;
      await until(() => el("scope").hidden && marker.hidden, "la gráfica quedó visible sin fuente");
      frame = firstFrame;
      await until(() => !marker.hidden, "la gráfica no volvió tras recuperar la fuente");
      check(marker.textContent.includes("Selecciona un punto"), "el marcador anterior reapareció");
      check(stationRequests.length > 0 && stationRequests.every(id => id === "qmx"), "se consultó otra radio");
      check(commands.length === 0, "el marcador envió un comando CAT");
      check(errors.length === 0, errors.join("\n"));
      document.body.dataset.domTest = "passed";
    } catch (error) {
      document.body.dataset.domTest = "failed";
      document.body.dataset.domError = error.message + " " + errors.join(" ");
    }
  });
}

function exerciseAdmin() {
  const el = id => document.getElementById(id);
  const saved = [];
  let cancelledInvite;
  const publication = { running: true, url: "https://192.168.1.25:8788/", spki: "AA:BB" };
  const routes = {
    "/api/admin/state": { pinSet: true, loggedIn: true, v2: true, csrf: "test", publication: { running: false, canStart: true } },
    "/api/admin/access": { operators: [], clients: [], stations: [{ id: "station", name: "Prueba", radios: ["qmx"] }] },
    "/api/admin/radio-config": {
      profiles: [{ id: "qmx", maker: "QRP Labs", family: "QMX", model: "QMX+", usb: true, bridge: true, baud: 115200 }],
      bauds: [115200], connections: [{ id: "qmx", profile: "qmx", path: "COM7", baud: 115200 }]
    },
    "/api/admin/sdrangel": { available: true, owner: true, supported: true, installed: false, version: "8.4.0", sizeMb: 424, phase: null, failure: null, service: "off", radio: null, follow: true, spectrumPort: null, receiver: null, devices: [{ name: "RTL-SDR", ready: false }], radios: ["main"], foxsdr: false },
    "/api/admin/foxsdr": { available: true, owner: true, supported: true, installed: false, version: "0.99.122", sizeMb: 50, phase: null, failure: null, service: "off", radio: null, port: null, receiver: null, radios: ["main"] },
    "/api/admin/users": { owner: true, users: [{ login: "ea5test", enabled: true, lastAt: null, identities: [{ provider: "google", label: "ea5test@example.com", linkedAt: null }] }] },
    "/api/admin/enrollments": { pending: [] },
    "/api/admin/live": {
      running: true, https: true, relay: { configured: false, connected: false },
      radios: [{ id: "qmx", state: "tx", transmitting: true, blocked: false, freq: 14074000, mode: "USB", smeter: null, powerW: 5, swr: 3.4, swrInfinite: false,
        alc: null, setPowerW: 5, ratedPowerW: 5, swrTrip: false, tuning: false, inUse: true, operator: "EA5TEST", preflightStep: null, txEnabled: true }]
    },
    "/api/admin/radios/tx": { radios: [] },
    "/api/admin/reservations": { reservations: [] },
    "/api/admin/relay": { configured: false, address: null, connected: false },
    "/api/admin/preflight?radioId=qmx": { status: { state: "legacy", modes: [] }, state: { running: false, supported: ["voice"] }, reports: [] },
    "/api/admin/radio-audio-devices": { inputs: ["USB Audio CODEC"] }
  };
  window.fetch = async (route, options) => {
    if (route === "/api/admin/invites") return Response.json({
      inviteId: "test-invite", link: "radicodex-test-invite", qr: "data:image/svg+xml,%3Csvg%2F%3E", spki: "AA:BB"
    });
    if (route === "/api/admin/enrollments/reject") {
      cancelledInvite = JSON.parse(options.body).inviteId;
      return Response.json({});
    }
    if (route === "/api/admin/station/https/start") {
      routes["/api/admin/state"].publication = publication;
      return Response.json(publication);
    }
    if (route === "/api/admin/station/https/check") return Response.json({
      ...publication, protocol: "TLSv1.3", expiresAt: "2030-01-01T00:00:00.000Z"
    });
    if (route === "/api/admin/radio-probe-local") {
      const { port } = JSON.parse(options.body);
      if (port !== 4534 || options.headers["X-CSRF-Token"] !== "test") throw new Error("Sondeo CAT incorrecto");
      return Response.json({ frequencyHz: 14074000, mode: "USB", passband: 2400, ptt: false });
    }
    if (options.method === "POST") {
      saved.push(JSON.parse(options.body));
      return Response.json({ restartRequired: true });
    }
    return Response.json(routes[route]);
  };
  const until = async (condition, message) => {
    for (let attempt = 0; attempt < 90; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(message);
  };
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      await until(() => el("radios").querySelector("button"), "No aparece la radio");
      const foxUrl = el("foxsdr-url");
      const foxLink = el("foxsdr-open");
      foxUrl.value = "http://127.0.0.1:8080/";
      foxUrl.dispatchEvent(new Event("input"));
      if (foxLink.hidden || foxLink.href !== foxUrl.value) throw new Error("No aparece FoxSDR local");
      foxUrl.value = "javascript:void(0)";
      foxUrl.dispatchEvent(new Event("input"));
      if (!foxLink.hidden || foxLink.hasAttribute("href")) throw new Error("Se acepta una URL FoxSDR incorrecta");
      const rig = el("live-radios");
      await until(() => rig.textContent.includes("14.074") && rig.textContent.includes("En transmisión"), "No aparece el estado en directo");
      if (!rig.textContent.includes("3,4") || !rig.textContent.includes("EA5TEST") || !rig.querySelector(".rig-meter.alarm")) throw new Error("No se ven la ROE ni el operador");
      const show = async view => {
        location.hash = `#view-${view}`;
        await until(() => !el(`view-${view}`).hidden && el("view-status").hidden, `No se abre ${view}`);
        if (document.documentElement.scrollWidth > innerWidth) throw new Error(`Hay desplazamiento horizontal en ${view}`);
      };
      for (const view of ["settings", "access", "operators"]) await show(view);
      el("invite-go").click();
      await until(() => el("invite-link").textContent === "radicodex-test-invite", "No aparece la invitacion");
      if (!el("invite-go").disabled) throw new Error("Se permite duplicar la invitacion");
      el("invite-cancel").click();
      await until(() => document.activeElement === el("invite-go"), "No vuelve el foco al generador");
      if (cancelledInvite !== "test-invite" || el("invite-link").textContent || el("invite-go").disabled) {
        throw new Error("La invitacion no se cancelo correctamente");
      }
      el("web-client-toggle").click();
      if (el("web-client-frame").hidden || el("web-client-frame").getAttribute("src") !== "/remote-client.html") {
        throw new Error("No se abrió el cliente web");
      }
      el("web-client-toggle").click();
      if (!el("web-client-frame").hidden || el("web-client-frame").hasAttribute("src")) throw new Error("No se cerró el cliente web");
      if (el("https-start").hidden || !el("https-check").hidden) throw new Error("Estado HTTPS inicial incorrecto");
      el("https-start").click();
      await until(() => el("https-url").value === publication.url && !el("https-check").hidden, "No se muestra la URL HTTPS");
      el("https-check").click();
      await until(() => el("https-state").textContent.includes("TLSv1.3"), "No se muestra el resultado HTTPS");
      await show("radios");
      el("radios").querySelector("button").click();
      el("tab-test").click();
      if (el("panel-test").hidden || !el("panel-connection").hidden || !el("pf-mode-voice-qmx")) throw new Error("No se abre la prueba de la radio");
      el("tab-connection").click();
      if (el("radio-port").value !== "COM7" || !el("radio-lan-fields").hidden) throw new Error("USB no se restauró");
      await until(() => el("radios").textContent.includes("En transmisión"), "No aparece el estado de la radio en la lista");
      el("radio-detect-audio").click();
      await until(() => el("radio-audio-devices").options.length === 1, "No aparecen las entradas de audio");
      el("radio-audio").value = el("radio-audio-devices").options[0].value;
      el("radio-transport").value = "bridge";
      el("radio-transport").dispatchEvent(new Event("change"));
      if (!el("radio-usb-fields").hidden || el("radio-lan-fields").hidden) throw new Error("LAN no oculta USB");
      el("radio-rigplane").click();
      if (el("radio-host").value !== "127.0.0.1" || el("radio-lan-port").value !== "4534") throw new Error("Preset RigPlane incorrecto");
      el("radio-probe").click();
      await until(() => el("radio-probe-result").textContent.includes("USB · PTT inactivo"), "No aparece el resultado de RigPlane");
      el("radio-host").value = "192.168.1.25";
      el("radio-lan-port").value = "4532";
      el("radio-editor").requestSubmit();
      await until(() => el("admin-status").textContent.includes("Radio guardada"), "No se confirma el guardado");
      const request = saved[0];
      if (saved.length !== 1 || request.endpoint !== "192.168.1.25:4532" || request.transport !== "bridge" ||
          request.audioInput !== "USB Audio CODEC" || "baud" in request) throw new Error("Conexión enviada incorrecta");
      if (document.documentElement.scrollWidth > innerWidth) throw new Error("Hay desplazamiento horizontal");
      document.body.dataset.domTest = "passed";
    } catch (error) {
      document.body.dataset.domTest = "failed";
      document.body.dataset.domError = error.message;
    }
  });
}

function exercisePortal() {
  const agentId = "agt_1234567890abcdef";
  let radioRequests = 0;
  window.fetch = async input => {
    if (input === "api/remote-client/key") return Response.json({ key: "k".repeat(43) });
    if (input === "api/remote-client/stations") return Response.json({ stations: [{ agentId, state: "active" }] });
    if (input.endsWith("/api/v2/stations")) {
      if (++radioRequests === 1) return Response.json({ code: "CONNECT_FAILED" }, { status: 502 });
      return Response.json({ stations: [{ name: "Prueba", radios: ["qmx"] }] });
    }
    return new Response(null, { status: 404 });
  };
  const until = async predicate => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const value = predicate();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error("No se cargó la consola embebida");
  };
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      const list = document.getElementById("stations");
      const radios = await until(() => list.querySelector("button"));
      radios.focus();
      radios.click();
      await until(() => document.getElementById("client-status").textContent.includes("No se puede conectar"));
      if (radios.getAttribute("aria-expanded") !== "false" || document.activeElement !== radios) throw new Error("Se perdió el foco después del fallo");
      radios.click();
      const radio = await until(() => [...list.querySelectorAll("button")].find(node => node.textContent.includes("qmx")));
      if (radios.getAttribute("aria-expanded") !== "true" || list.textContent.includes("Cerrar puente I/Q")) throw new Error("Estado de radios incorrecto");
      radio.click();
      const frame = document.getElementById("client-console-frame");
      const url = new URL(frame.src);
      if (url.pathname !== `/remote-client/${agentId}/` || url.search !== "?radio=qmx" || url.hash) throw new Error("URL de consola incorrecta");
      await until(() => frame.contentDocument?.getElementById("ptt"));
      let released = false;
      frame.contentWindow.addEventListener("radicodex-release", () => { released = true; });
      document.getElementById("client-console-close").click();
      if (!released || frame.hasAttribute("src") || !document.getElementById("client-console").hidden ||
          document.activeElement !== radio) throw new Error("La consola no se cerró correctamente");
      radios.click();
      if (radios.getAttribute("aria-expanded") !== "false" || radioRequests !== 2 ||
          document.documentElement.scrollWidth > innerWidth) throw new Error("La lista no se cierra sin recargar o desborda la pantalla");
      document.body.dataset.domTest = "passed";
    } catch (error) {
      document.body.dataset.domTest = "failed";
      document.body.dataset.domError = error.message;
    }
  });
}

for (const [name, page, pathname, hash, narrow, exercise] of [
  ["consola RF web", "remote.html", "/remote.html", "", false, exerciseSpectrum],
  ["consola RF escritorio", "remote.html", "/remote-client/agt_1234567890abcdef/", "", false, exerciseSpectrum],
  ["consola RF Android", "remote.html", "/remote.html", "#v=2", true, exerciseSpectrum],
  ["configuración del agente", "remote-admin.html", "/remote-admin.html", "", true, exerciseAdmin],
  ["portal con consola embebida", "remote-client.html", "/remote-client.html", "", true, exercisePortal]
]) {
  test(`DOM de ${name}`, { skip: !browser && "Define RADICODEX_DOM_BROWSER con la ruta de Chrome o Edge", timeout: 35000 }, async () => {
    const original = await fs.readFile(path.join(root, page), "utf8");
    const assets = new Set([...original.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g)].map(([, name]) => name));
    const fixture = original.replace("<head>", `<head><script>(${exercise})();</script>`);
    const embedded = page === "remote-client.html" ? await fs.readFile(path.join(root, "remote.html")) : null;
    const server = http.createServer(async (request, response) => {
      const route = new URL(request.url, "http://localhost").pathname;
      if (embedded && route === "/remote-client/agt_1234567890abcdef/") {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'self'" }).end(embedded);
        return;
      }
      if (route === pathname) {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(fixture);
        return;
      }
      const asset = route.slice(pathname.lastIndexOf("/") + 1);
      if (!assets.has(asset)) { response.writeHead(404).end(); return; }
      try {
        const content = await fs.readFile(path.join(root, asset));
        response.writeHead(200, { "Content-Type": asset.endsWith(".js") ? "text/javascript" : "text/css" }).end(content);
      } catch {
        response.writeHead(500).end();
      }
    });
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), "radicodex-dom-"));
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const target = new URL(pathname, `http://127.0.0.1:${server.address().port}`);
      target.searchParams.set("radio", "qmx");
      target.hash = hash;
      const { stdout } = await promisify(execFile)(browser, [
        "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
        `--user-data-dir=${path.join(temp, "profile")}`, narrow ? "--window-size=500,850" : "--window-size=1280,900",
        "--virtual-time-budget=7000", "--dump-dom", target.href
      ], { timeout: 28000, maxBuffer: 2 * 1024 * 1024 });
      assert.match(stdout.match(/<body[^>]*>/)?.[0] || stdout.slice(0, 200), /data-dom-test="passed"/);
    } finally {
      server.close();
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}
