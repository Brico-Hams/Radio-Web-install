"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../ferrite-aprs.js");

test("text and addressee validation follow the RT-950 limits", () => {
  assert.equal(A.validateText("a".repeat(67)).length, 67);
  for (const bad of ["", "a".repeat(68), "caf\u00e9", "a|b", "a~b", "a{b", "tab\t"]) assert.throws(() => A.validateText(bad), A.AprsError);
  assert.equal(A.normalizeAddressee(" ea4xyz-9 "), "EA4XYZ-9");
  for (const bad of ["", "EA4XYZ-1234", "EA 4", "ea/4"]) assert.throws(() => A.normalizeAddressee(bad));
});

test("radio payload and internal preview are different formats", () => {
  const payload = A.buildSendPayload("ea4xyz", "Hola");
  assert.deepEqual(Array.from(payload), [6, ...Buffer.from("EA4XYZ"), 4, ...Buffer.from("Hola")]);
  assert.equal(Buffer.from(payload).includes("{"), false);
  assert.equal(A.previewInfoField("ea4xyz", "Hola", 12), ":EA4XYZ   :Hola{12");
  assert.throws(() => A.previewInfoField("EA4XYZ", "Hola", 100000));
  assert.deepEqual(A.parseInfoField(":EA4XYZ   :Hola{12"), { to: "EA4XYZ", kind: "message", text: "Hola", id: "12" });
  assert.deepEqual(A.parseInfoField(":EA4XYZ   :ack12"), { to: "EA4XYZ", kind: "ack", id: "12" });
  assert.deepEqual(A.parseInfoField(":EA4XYZ   :rej7"), { to: "EA4XYZ", kind: "rej", id: "7" });
  assert.equal(A.parseInfoField("!4903.50N/07201.75W-"), null);
});

test("long text is split on word boundaries into valid chunks", () => {
  const parts = A.splitText("palabra ".repeat(30));
  assert.ok(parts.length > 1);
  for (const p of parts) assert.doesNotThrow(() => A.validateText(p));
  assert.equal(parts.join(" "), "palabra ".repeat(30).trim());
  assert.equal(A.splitText("x".repeat(150))[0].length, 67);
});

test("chat retries with backoff, gives up after the try limit and allows manual retry", async () => {
  let t = 1000;
  const book = new A.ChatBook({ now: () => t, maxTries: 3, baseDelayMs: 100 });
  const item = book.queue("ea4xyz", "hola");
  let calls = 0, fail = true;
  const transport = { send: async () => { calls++; if (fail) throw new Error("link down"); } };
  await book.pump(transport);
  assert.deepEqual([calls, item.state, item.tries, item.lastError], [1, "queued", 1, "link down"]);
  await book.pump(transport);
  assert.equal(calls, 1, "not due yet");
  t += 100; await book.pump(transport);
  t += 150; await book.pump(transport);
  assert.equal(calls, 2);
  t += 100; await book.pump(transport);
  assert.deepEqual([calls, item.state], [3, "failed"]);
  t += 10000; await book.pump(transport);
  assert.equal(calls, 3);
  fail = false;
  assert.equal(book.retry(item.id), true);
  await book.pump(transport);
  assert.equal(item.state, "sent");
  assert.equal(book.applyRadioState("EA4XYZ", "hola", 3), true);
  assert.equal(item.state, "acked");
  assert.equal(book.retry(item.id), false);
});

test("radio tray states map to message states and history is bounded and validated", () => {
  const book = new A.ChatBook({ maxHistory: 3 });
  const m = book.queue("EA4XYZ", "uno"); m.state = "sent";
  assert.equal(book.applyRadioState("EA4XYZ", "uno", 6), true);
  assert.equal(m.state, "rejected");
  for (let i = 0; i < 5; i++) book.receive("EA4ABC", "r" + i);
  assert.equal(book.items.length, 3);
  assert.deepEqual(book.peers(), ["EA4ABC"]);
  const copy = A.ChatBook.fromJSON(JSON.parse(JSON.stringify(book)));
  assert.equal(copy.conversation("ea4abc").length, 3);
  assert.throws(() => A.ChatBook.fromJSON({ schema: 2, items: [] }));
  assert.throws(() => A.ChatBook.fromJSON({ schema: 1, items: [{ dir: "out", state: "bogus", peer: "A", text: "x" }] }));
});

test("MSGS tray records parse and truncated data is refused", () => {
  const who = Buffer.from("EA4XYZ"), text = Buffer.from("hi");
  const rec = Uint8Array.from([0, 3, 1, 5, 0, 0, 0, who.length, ...who, text.length, ...text]);
  assert.deepEqual(A.parseTray(rec), [{ incoming: false, state: "confirmed", tries: 1, ageS: 5, who: "EA4XYZ", text: "hi" }]);
  assert.throws(() => A.parseTray(rec.subarray(0, rec.length - 1)), /truncada/);
});

test("a message the radio keeps for APRS mode says so until it is confirmed", async () => {
  const book = new A.ChatBook();
  const item = book.queue("EA5XXX", "73");
  await book.pump({ send: async () => Uint8Array.of(0) });
  assert.equal(item.state, "sent");
  assert.match(item.lastError, /modo APRS/);
  book.applyRadioState("EA5XXX", "73", 2);
  assert.match(item.lastError, /modo APRS/);
  book.applyRadioState("EA5XXX", "73", 4);
  assert.equal(item.lastError, "");
  book.applyRadioState("EA5XXX", "73", 3);
  assert.deepEqual([item.state, item.lastError], ["acked", ""]);
  const now = book.queue("EA5XXX", "ok");
  await book.pump({ send: async () => Uint8Array.of(1) });
  assert.equal(now.lastError, "");
  book.applyRadioState("EA5XXX", "ok", 7);
  assert.deepEqual([now.state, now.lastError], ["failed", "Cancelado en la radio."]);
});
