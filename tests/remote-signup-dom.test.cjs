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
const fixture = require("./fixtures/remote-auth-v2.json");
const link = `radicodex-remote://pair?v=2&host=192.168.1.5&port=8443#spki=${fixture.input.spki}&agent=${fixture.input.agentId}&invite=${fixture.input.inviteId}&code=${fixture.code}`; // secrets-scan: allow test-only values

// Runs inside Chromium with the real console markup and scripts; only the network is stubbed.
function exerciseSignup(data, scenario) {
  const lib = () => window.RadicodexSignup;
  const el = id => document.getElementById(id);
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const until = async (condition, message) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(message);
  };
  const errors = [];
  window.addEventListener("error", event => errors.push(event.message));
  window.addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
  window.EventSource = class extends EventTarget { close() {} };
  let polls = 0;
  let expected = null;
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  window.fetch = async (input, options) => {
    const url = new URL(input, location.href);
    const route = url.pathname;
    if (route === "/api/v2/enroll/start") {
      const request = JSON.parse(options.body);
      const subtle = crypto.subtle;
      const message = lib().enrollMessage({ ...data.input, publicKey: request.publicKey, clientNonce: request.clientNonce });
      const serverNonce = lib().b64u(crypto.getRandomValues(new Uint8Array(16)));
      const { serverProof } = await lib().proofs(subtle, lib().fromB64u(data.code), message, serverNonce);
      expected = await lib().compareNumber(subtle, message, serverNonce);
      return reply({ serverNonce, serverProof, number: expected });
    }
    if (route === "/api/v2/enroll/status") return reply(++polls < 2 ? { state: "pending" } : { state: "active", clientId: "cli_test_0001" });
    if (route === "/api/v2/session/challenge") return reply({ challenge: "challenge_test_0000000001" });
    if (route === "/api/v2/session") {
      return scenario === "rejected" ? reply({ error: "Solicitud rechazada." }, 403) : reply({ token: "t".repeat(32), expiresInMs: 900000 });
    }
    if (route.endsWith("/api/v2/stations")) return reply({ stations: [{ name: "Prueba", radios: ["qmx"] }] });
    if (route.endsWith("/api/config")) return reply({ radioScope: "sdr", rfSpectrum: "none", audio: { rx: false } });
    return reply({});
  };
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      await until(() => !el("signup").hidden, "falta la pantalla de alta");
      check(!document.body.textContent.includes("Falta el token"), "aparece el error de token");
      check(el("notice").hidden, "aviso visible antes de empezar");
      if (scenario !== "form") {
        el("signup-link").value = data.link;
        el("signup-label").value = "Portátil";
        el("signup-form").requestSubmit();
        await until(() => /^\d{6}$/.test(el("signup-number").textContent), "no se muestra el número");
        check(el("signup-number").textContent === expected, "número incorrecto");
        check(el("signup-number").closest("[aria-live]"), "el número no está en una región en vivo");
        check(el("signup-link").value === "", "el enlace sigue en el formulario");
      }
      if (scenario === "enrol") {
        await until(() => !el("console-radio-picker").hidden && el("signup").hidden, "la consola no sustituye al formulario");
        check(el("console-radio").value === "qmx", "radio sin seleccionar");
        check(!sessionStorage.length || !Object.values(sessionStorage).some(value => value === "t".repeat(32)), "token guardado en sessionStorage");
      }
      if (scenario === "rejected") {
        await until(() => el("notice").textContent === "Solicitud rechazada." && !el("signup-forget").hidden, "falta el rechazo");
        check(el("signup-form").hidden, "el formulario aparece con la alta rechazada");
        el("signup-forget").click();
        await until(() => !el("signup-form").hidden && el("signup-forget").hidden, "no vuelve el formulario tras olvidar");
        check(el("notice").hidden, "el rechazo no se borra al olvidar");
      }
      check(errors.length === 0, errors.join("\n"));
      document.body.dataset.domTest = "passed";
    } catch (error) {
      document.body.dataset.domTest = "failed";
      document.body.dataset.domError = error.message + " " + errors.join(" ");
    }
  });
}

for (const [name, scenario] of [
  ["a page without a session shows the sign-up form, not the token error", "form"],
  ["after a stubbed enrol and login the console replaces the form", "enrol"],
  ["a 403 on login shows the rejection and the forget button", "rejected"]
]) {
  test(name, { skip: !browser && "Define RADICODEX_DOM_BROWSER con la ruta de Chrome o Edge", timeout: 35000 }, async () => {
    const original = await fs.readFile(path.join(root, "remote.html"), "utf8");
    const assets = new Set([...original.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g)].map(([, asset]) => asset));
    const data = { input: fixture.input, code: fixture.code, link };
    const page = original.replace("<head>", `<head><script>(${exerciseSignup})(${JSON.stringify(data)}, ${JSON.stringify(scenario)});</script>`);
    const server = http.createServer(async (request, response) => {
      const route = new URL(request.url, "http://localhost").pathname;
      if (route === "/remote.html") {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
        return;
      }
      const asset = route.slice(1);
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
      const target = new URL("/remote.html", `http://127.0.0.1:${server.address().port}`);
      const { stdout } = await promisify(execFile)(browser, [
        "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
        `--user-data-dir=${path.join(temp, "profile")}`, "--window-size=500,850",
        "--virtual-time-budget=9000", "--dump-dom", target.href
      ], { timeout: 28000, maxBuffer: 2 * 1024 * 1024 });
      const body = stdout.match(/<body[^>]*>/)?.[0] || stdout.slice(0, 200);
      assert.match(body, /data-dom-test="passed"/, stdout.match(/data-dom-error="([^"]*)"/)?.[1]);
    } finally {
      server.close();
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}
