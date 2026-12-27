"use strict";
// The real page logic of ferrite.html against a fake page and a fake Bluetooth radio.
const test = require("node:test");
const assert = require("node:assert/strict");
for (const name of ["hash", "fpkg", "link", "aprs", "remote", "foxhunt", "ui"]) require(`../ferrite-${name}.js`);
const R = globalThis.RadioWorkspace, L = R.FerriteLink;

const elements = {};
const make = () => ({
  handlers: {}, value: "", textContent: "", disabled: false, tBodies: [{ replaceChildren() {} }], children: [],
  addEventListener(name, handler) { this.handlers[name] = handler; }, replaceChildren(...items) { this.children = items; }, append() {}, click() {}
});
const el = id => elements[id] ??= make();
const click = id => el(id).handlers.click();
const settle = () => new Promise(resolve => setTimeout(resolve, 300));
const chat = () => el("fx-aprs-list").children.map(item => item.textContent);

const radio = { state: [0, 1, 0, 0x10, 89, 0x9a, 0x1f, 1, 0], authorised: 1, tray: [], channel: null, sent: [], notify: null, drop: null };
const record = (name, fill) => { const raw = new Uint8Array(40).fill(fill); raw[2] = 1; raw[3] = 0; new DataView(raw.buffer).setUint32(4, 14550000, true); raw.fill(0, 8, 24); raw.set(Buffer.from(name), 8); return raw; };
function answer(type, payload) {
  if (type === L.OP.HELLO) return [0, 1, 240, radio.authorised, 7, ...Buffer.from("v0.9.18"), 1, 6, 3, 3, 1, 0, 0, 0];
  if (!radio.authorised) return [5];
  if (type === L.OP.STATE) return radio.state;
  if (type === L.OP.MSGS) return [0, 1, 0, ...radio.tray];
  if (type === L.OP.MSG_SEND) return [0, 1];
  if (type === L.OP.USED) return [0, 5, 0, 0, 0, 1 << 4];
  if (type === L.OP.READ_MANY) return [0, 5, 0, 4, 0, 40, ...radio.channel];
  radio.channel = payload.slice(4);
  return [0, 1];
}
const splitter = new L.FrameSplitter();
const characteristic = {
  addEventListener(name, handler) { radio.notify = handler; }, async startNotifications() {},
  async writeValueWithoutResponse(bytes) {
    for (const frame of splitter.push(bytes)) {
      if (frame.length < 2) continue;
      const { type, seq, payload } = L.decodeFrame(frame);
      radio.sent.push(type);
      const reply = L.encodeFrame(type | 0x80, seq, Uint8Array.from(answer(type, payload)));
      radio.notify({ target: { value: new DataView(reply.buffer, reply.byteOffset, reply.byteLength) } });
    }
  }
};
const device = { gatt: { connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }) }), disconnect() {} }, addEventListener(name, handler) { radio.drop = handler; } };

test("the page sends only what was pressed now, shows what arrives and never mixes two radios", async t => {
  const saved = new Map(), prompts = [];
  let tick;
  const fakes = {
    document: { getElementById: el, createElement: make }, fetch: async () => ({ ok: false }), confirm: text => prompts.push(text) > 0,
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
    navigator: { bluetooth: { requestDevice: async () => device } }, setInterval: handler => { tick = handler; return 0; }
  };
  for (const [key, value] of Object.entries(fakes)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  saved.set("bricohams.ferrite.chat", JSON.stringify({ schema: 1, nextId: 2, items: [{ id: 1, peer: "EA4XYZ", dir: "out", text: "ayer", state: "queued", tries: 0, createdMs: 0, nextTryMs: 0, lastError: "" }] }));

  radio.authorised = 0;
  R.mountFerriteUI();
  assert.match(chat()[0], /failed: no enviado en la sesion anterior/);
  await click("fx-connect");
  assert.equal(el("fx-aprs-send").disabled, true);
  el("fx-aprs-to").value = "EA4XYZ"; el("fx-aprs-text").value = "hoy";
  tick(); await settle();
  assert.equal(radio.sent.includes(L.OP.MSG_SEND), false, "nothing goes out before the PIN");

  radio.authorised = 1;
  await click("fx-connect");
  await settle();
  assert.equal(el("fx-battery").textContent, "89 % (8.09 V)");
  assert.equal(el("fx-battery-row").hidden, false);
  assert.equal(el("fx-battery-low").hidden, true);
  const pressed = click("fx-aprs-send");
  tick(); await pressed; await settle();
  assert.equal(radio.sent.filter(type => type === L.OP.MSG_SEND).length, 1, "one press, one transmission");

  radio.tray = [[1, 0, 0, 5, 0, 0, 0, 6, ...Buffer.from("EA4ABC"), 5, ...Buffer.from("Hola!")]].flat();
  await click("fx-aprs-poll"); await click("fx-aprs-poll");
  assert.equal(chat().filter(line => line.startsWith("<- EA4ABC: Hola!")).length, 1);

  radio.channel = record("RADIO-A", 0xaa);
  await click("fx-read-channels");
  el("fx-ch-index").value = "5"; el("fx-ch-name").value = "NUEVO"; el("fx-ch-rx").value = "145.5";
  await click("fx-ch-write");
  assert.match(prompts.at(-1), /^Canal 5: RADIO-A/);
  radio.drop(); radio.channel = record("RADIO-B", 0xbb);
  assert.equal(el("fx-battery").textContent, "", "no battery of a radio that left");
  assert.equal(el("fx-battery-row").hidden, true);
  radio.state = [2]; // an older firmware does not know the request
  await click("fx-connect"); await click("fx-ch-write"); await settle();
  assert.equal(el("fx-battery").textContent, "");
  assert.match(el("fx-link-status").textContent, /Lee y elige un canal existente/);
  assert.equal(radio.channel[30], 0xbb, "radio A's record never reaches radio B");
});
