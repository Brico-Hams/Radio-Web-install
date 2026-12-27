"use strict";
// Operator console copy and the revoked-client path of remote-ui.js, run against stubs (no browser, no station).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const catalog = require("../ui-translations.js");

const OLD_TX_TEXT = "En el modo multioperador la transmisión no está disponible: solo se puede escuchar y controlar la radio.";
const TX_TEXT = "La transmisión solo está disponible si el titular de la estación la ha activado en esa radio y te ha dado permiso de transmitir.";
const REVOKED_TEXT = "Este equipo ha sido retirado por el titular de la estación. Para volver a conectarte pide una invitación nueva y vuelve a darte de alta.";

test("the saved-stations page no longer says transmitting is impossible, and the new text is translated", () => {
  const html = read("remote-client.html");
  assert.ok(html.includes(TX_TEXT));
  assert.ok(!html.includes(OLD_TX_TEXT));
  assert.equal(catalog.find(row => row[0] === OLD_TX_TEXT), undefined);
  const row = catalog.find(item => item[0] === TX_TEXT);
  assert.ok(row && row.length === 4 && row.slice(1).every(value => value.trim()));
});

test("the multi-operator help no longer claims TX is impossible, and keeps the section anchor", () => {
  for (const name of ["ayuda-estacion-remota.html", "ayuda-estacion-remota.en.html", "ayuda-estacion-remota.fr.html", "ayuda-estacion-remota.de.html", "ayuda-estacion-remota.it.html"]) {
    const html = read(name);
    assert.doesNotMatch(html, /TX está siempre apagada|TX is always off|TX est toujours coupée|TX immer aus|TX è sempre spenta/, name);
    assert.match(html, /id="modo-multioperador-v2-fase-1-solo-recepcion"/, name);
  }
});

test("a revoked client gets the instructions in the card and in the translations, never the raw code", () => {
  const ui = read("remote-client-ui.js");
  assert.ok(ui.includes(`CLIENT_REVOKED: "${REVOKED_TEXT}"`));
  const row = catalog.find(item => item[0] === REVOKED_TEXT);
  assert.ok(row && row.length === 4 && row.slice(1).every(value => value.trim()));
});

// The real api() / markRevoked() of the console.
function consoleHarness(reply) {
  const source = read("remote-ui.js");
  const body = source.slice(source.indexOf("async function api("), source.indexOf("const command = body"));
  const notices = [];
  const view = { events: { closed: false, close() { this.closed = true; } }, revoked: false };
  const stubs = {
    fetch: async () => reply, radioRoute: route => route, token: "t", clientId: "c", view,
    notify: text => notices.push(text), stopSecond: () => {}, linkLost: () => notices.push("link-lost")
  };
  const names = Object.keys(stubs);
  const parts = new Function(...names, `${body}\nreturn { api, markRevoked, REVOKED_TEXT };`)(...names.map(name => stubs[name]));
  return { ...parts, notices, view };
}

test("the console shows the revoked text once, closes the event stream and stops its polls", async () => {
  const reply = { ok: false, status: 502, json: async () => ({ error: "The client is revoked", code: "CLIENT_REVOKED" }) };
  const h = consoleHarness(reply);
  await assert.rejects(h.api("api/state"), error => error.message === REVOKED_TEXT && error.code === "CLIENT_REVOKED");
  await assert.rejects(h.api("api/state"), { message: REVOKED_TEXT });
  assert.equal(h.view.revoked, true);
  assert.equal(h.view.events.closed, true, "no event stream reconnect");
  assert.deepEqual(h.notices, ["link-lost", REVOKED_TEXT], "announced once");
  const source = read("remote-ui.js");
  assert.match(source.slice(source.indexOf("async function measureLatency")), /view\.revoked/);
  assert.match(source.slice(source.indexOf("function watchLink")), /!view\.revoked/);
});

test("other errors keep their own message and do not mark the client revoked", async () => {
  const h = consoleHarness({ ok: false, status: 502, json: async () => ({ error: "Could not connect to the agent", code: "CONNECT_FAILED" }) });
  await assert.rejects(h.api("api/state"), { message: "Could not connect to the agent" });
  assert.equal(h.view.revoked, false);
  assert.deepEqual(h.notices, []);
});

test("the 'another operator has the control' notice goes away once nobody else holds the radio", () => {
  const ui = read("remote-ui.js");
  const body = /function notify\(message\) \{[\s\S]*?\n  \}\n[\s\S]*?function clearHeldNotice[\s\S]*?\n  \}/.exec(ui.replaceAll("\r\n", "\n"));
  assert.ok(body, "notify and clearHeldNotice are together");
  const node = { hidden: true, textContent: "", classList: { add() {}, remove() {}, toggle() {} }, dataset: {} };
  const { notify, clearHeldNotice } = new Function("$", "view", "document", `${body[0]}; return { notify, clearHeldNotice };`)(() => node, {}, {});
  const HELD = "Otro operador tiene el control.";
  notify(HELD);
  clearHeldNotice({ operator: "other" }, true); assert.equal(node.hidden, false);
  clearHeldNotice({ operator: null }, false); assert.equal(node.hidden, false, "only live states count");
  clearHeldNotice({ operator: null }, true); assert.equal(node.hidden, true);
  notify("ROE alta."); clearHeldNotice({ operator: "me" }, true); assert.equal(node.hidden, false, "other notices stay");
  assert.match(ui, /clearHeldNotice\(state, live\);\s+noteTxWithdrawn\(state\)/);
});

test("every refusal of a control claim is translated", () => {
  for (const text of ["Ya controlas otro equipo.", "El equipo no se puede controlar ahora.", "Toma antes el control del equipo."]) {
    const row = catalog.find(item => item[0] === text);
    assert.ok(row && row.length === 4 && row.slice(1).every(value => value.trim()), text);
  }
});

test("a file made by the console is offered to the Android app until its link is dropped", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-ui.js"), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("  const offered = new Map();");
  const code = source.slice(start, source.indexOf("\n  }\n", start) + 5);
  const timers = [];
  const clicks = [];
  const window = {};
  const saveFile = new Function("window", "document", "URL", "Blob", "setTimeout", `${code}\nreturn saveFile;`)(window,
    { createElement: () => ({ click() { clicks.push([this.download, this.href]); } }) },
    { createObjectURL: () => "blob:https://station/1", revokeObjectURL() {} }, Blob, callback => timers.push(callback));
  saveFile("radicodex.adi", "<EOR>", "text/plain");
  assert.deepEqual(clicks, [["radicodex.adi", "blob:https://station/1"]]);
  assert.deepEqual(window.radicodexDownload("blob:https://station/1"), { name: "radicodex.adi", text: "<EOR>" });
  assert.equal(window.radicodexDownload("blob:https://station/2"), null);
  timers.forEach(callback => callback());
  assert.equal(window.radicodexDownload("blob:https://station/1"), null);
  assert.equal(source.split("URL.createObjectURL(").length, 2, "every saved file goes through saveFile");
});
