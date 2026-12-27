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
  const m = book.queue("EA4XYZ", "uno"); m.state = "sent"; m.tries = 1;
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

test("a sent message whose age the radio does not know still gets its state", () => {
  const book = new A.ChatBook();
  const m = book.queue("EA5XXX", "hola"); m.state = "sent"; m.tries = 1;
  assert.equal(book.applyRadioState("EA5XXX", "hola", 3, 0xffffffff), true);
  assert.equal(m.state, "acked");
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

test("one press puts a message on the air once, even with overlapping pumps or a lost answer", async () => {
  let sends = 0, release;
  const book = new A.ChatBook();
  book.queue("EA5XXX", "hola");
  const slow = { send: () => { sends++; return new Promise(r => { release = r; }); } };
  const both = [book.pump(slow), book.pump(slow)];
  await new Promise(r => setImmediate(r));
  release(Uint8Array.of(1));
  await Promise.all(both);
  assert.equal(sends, 1);
  let t = 1000, lost = 0;
  const other = new A.ChatBook({ now: () => t, baseDelayMs: 1 });
  const item = other.queue("EA5XXX", "hola");
  for (let i = 0; i < 4; i++) { await other.pump({ send: async () => { lost++; throw Object.assign(new Error("sin respuesta"), { code: "timeout" }); } }); t += 1e6; }
  assert.deepEqual([lost, item.state], [1, "sent"]);
  assert.match(item.lastError, /bandeja/);
});

test("the radio's old entry never confirms a newer message with the same text", async () => {
  let t = 1e9;
  const book = new A.ChatBook({ now: () => t });
  const ok = { send: async () => Uint8Array.of(1) };
  const first = book.queue("EA5XXX", "73"); await book.pump(ok);
  t += 600e3;
  const second = book.queue("EA5XXX", "73");
  assert.equal(book.applyRadioState("EA5XXX", "73", 3, 600), true);
  assert.deepEqual([first.state, second.state], ["acked", "queued"]);
  first.state = "sent"; await book.pump(ok); t += 5e3;
  for (let poll = 0; poll < 2; poll++) {
    book.applyRadioState("EA5XXX", "73", 2, 605);
    book.applyRadioState("EA5XXX", "73", 3, 5);
    assert.deepEqual([first.state, second.state], ["sent", "acked"], `poll ${poll}`);
  }
  assert.equal(A.ChatBook.fromJSON(JSON.parse(JSON.stringify(book))).items[1].sentMs, second.sentMs);
});

test("messages received by the radio enter the history once", () => {
  let t = 1e9;
  const book = new A.ChatBook({ now: () => t });
  assert.equal(book.receiveOnce("ea5xxx", "Hola", 30).createdMs, t - 30e3);
  t += 10e3;
  assert.equal(book.receiveOnce("EA5XXX", "Hola", 40), null);
  assert.ok(book.receiveOnce("EA5XXX", "Hola", 1), "the same text sent again is another message");
  assert.equal(book.receiveOnce("EA5XXX", "Hola", 0xffffffff), null, "unknown age: the text decides");
  assert.equal(book.receiveOnce("bad call!", "x", 1), null, "one bad sender would make the saved history unreadable");
  assert.equal(book.items.length, 2);
});
