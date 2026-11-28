"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../ferrite-foxhunt.js");

const key = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const golden = fs.readFileSync(path.join(__dirname, "fixtures", "foxhunt-golden.tsv"), "utf8").trim().split(/\r?\n/).map(l => l.split("\t"));
const events = {
  plain: { nodeId: "A1B2C3D4E5F6", seq: 1, uid: "04:A2:3B:1C", player: "EA4XYZ", fox: "F1", timeSrc: 1, utc: 1788000000, uptimeMs: 123456 },
  special_chars: { nodeId: "A1B2C3D4E5F6", seq: 2, uid: "04:A2:3B:1C", player: 'Ana, "EA5"|x;y', fox: "MOE", timeSrc: 1, utc: 1788000000, uptimeMs: 123456 },
  no_time: { nodeId: "A1B2C3D4E5F6", seq: 17, uid: "04:A2:3B:1C:55:66:77", player: "EA4XYZ", fox: "F1", timeSrc: 0, utc: 0, uptimeMs: 5 },
  net_time_utf8: { nodeId: "A1B2C3D4E5F6", seq: 4294967295, uid: "04:A2:3B:1C:55:66:77:88:99:AA", player: "Jos\u00e9", fox: "F2", timeSrc: 2, utc: 1788000100, uptimeMs: 4294967295 }
};

test("golden lines match the beacon firmware vectors in both directions", () => {
  assert.equal(golden.length, 4);
  for (const [name, line] of golden) {
    assert.equal(F.encodeLine(events[name], key), line, name);
    assert.deepEqual(F.decodeLine(line, key), events[name], name);
  }
});

test("decoder rejects tampering, non canonical text and bad fields", () => {
  const line = golden[0][1];
  assert.throws(() => F.decodeLine(line.replace("EA4XYZ", "EA4XYY"), key), /bad_signature/);
  assert.throws(() => F.decodeLine(line, Uint8Array.from(key, v => v + 1)), /bad_signature/);
  assert.throws(() => F.decodeLine(line.replace(",1,NFC", ",01,NFC"), key), /bad_number|bad_signature|not_canonical/);
  assert.throws(() => F.decodeLine(line + ",x", key), /bad_line/);
  assert.throws(() => F.decodeLine("FHE2" + line.slice(4), key), /bad_line/);
  for (const patch of [{ seq: 0 }, { seq: 4294967296 }, { uid: "04:A2" }, { uid: "04:a2:3b:1c" }, { player: "" }, { player: "x".repeat(25) }, { fox: "123456789" },
    { timeSrc: 3 }, { timeSrc: 0, utc: 5 }, { nodeId: "a1b2c3d4e5f6" }, { uptimeMs: -1 }])
    assert.throws(() => F.encodeLine({ ...events.plain, ...patch }, key), F.FoxError);
  assert.throws(() => F.encodeLine(events.plain, new Uint8Array(8)), /bad_key/);
  assert.equal(F.pctDecode(F.pctEncode("caf\u00e9 | ~%")), "caf\u00e9 | ~%");
  assert.throws(() => F.pctDecode("%ZZ"), /bad_encoding/);
});

test("JSON body carries the signed line and event id", () => {
  const b = F.toBody(events.plain, key);
  assert.deepEqual([b.v, b.eventId, b.kind, b.timeSource, b.sig, b.tag], [1, "A1B2C3D4E5F6:1", "NFC", "gps", "1ec10b8f902abb5ac5848ab149f28e2c", "04:A2:3B:1C"]);
  assert.equal(b.line, golden[0][1]);
});

test("seq allocator reserves blocks and never reuses a number after a restart", () => {
  let stored = 0, writes = 0;
  const store = { get: () => stored, set: n => { stored = n; writes++; } };
  const a = new F.SeqAllocator(store);
  assert.deepEqual([a.take(), a.take(), writes, stored], [1, 2, 1, 32]);
  for (let i = 0; i < 30; i++) a.take();
  assert.equal(writes, 1);
  assert.equal(a.take(), 33);
  assert.equal(writes, 2);
  assert.equal(new F.SeqAllocator(store).take(), 65);
});

function engineKit() {
  let t = 100000, stored = 0;
  const queue = new F.FoxQueue({ now: () => t });
  const node = { nodeId: "A1B2C3D4E5F6", key };
  const engine = new F.FoxEngine({ node, queue, seq: new F.SeqAllocator({ get: () => stored, set: n => { stored = n; } }), now: () => t, clockUtc: () => 1788000000, startMs: 90000 });
  return { engine, queue, advance: ms => { t += ms; } };
}

test("engine debounces per uid, keeps events across game switches and flags unverified time", () => {
  const { engine, queue, advance } = engineKit();
  assert.throws(() => engine.tag("04A23B1C"), /no_game|Define/);
  engine.setGame("EA4XYZ", "F1");
  const first = engine.tag("04:a2:3b:1c", { position: { lat: 1, lon: 2, acc: 15 } });
  assert.equal(first.body.seq, 1);
  assert.equal(first.body.timeSource, "net");
  assert.equal(first.position.acc, 15);
  assert.equal(Object.values(first.body).includes(first.position), false);
  assert.equal(engine.tag("04A23B1C"), null);
  assert.ok(engine.tag("04A23B1D"));
  advance(5000);
  engine.setGame("EA4XYZ", "F2");
  assert.equal(engine.tag("04A23B1C").body.seq, 3);
  assert.equal(queue.pending, 3);
  assert.throws(() => engine.tag("04A2"), /UID/);
  const noClock = new F.FoxEngine({ node: { nodeId: "A1B2C3D4E5F6", key }, queue, seq: new F.SeqAllocator({ get: () => 0, set() {} }), now: () => 1, clockUtc: () => null });
  noClock.setGame("P", "F");
  assert.equal(noClock.tag("04A23B1C").body.timeSource, "none");
});

const resp = (status, json) => ({ status, json: async () => json });

test("syncer acknowledges stored/duplicate, backs off on failures and parks after 5 rejections", async () => {
  const { engine, queue, advance } = engineKit();
  engine.setGame("P", "F1");
  engine.tag("04A23B1C"); advance(6000); engine.tag("04A23B1D");
  const calls = [];
  let mode = "offline";
  const fetchFn = async (url, init) => {
    calls.push([url, JSON.parse(init.body).eventId, init.credentials]);
    if (mode === "offline") throw new Error("net");
    if (mode === "dup") return resp(200, { status: "duplicate" });
    if (mode === "bad") return resp(400, {});
    return resp(200, { status: "stored" });
  };
  assert.throws(() => new F.FoxSyncer(queue, "http://fox.example", fetchFn), /HTTPS/);
  const sync = new F.FoxSyncer(queue, "https://fox.example/base", fetchFn);
  assert.deepEqual(await sync.pump(), { sent: 0, failed: 2, rejected: 0 });
  assert.equal(calls[0][0], "https://fox.example/api/foxhunt/events");
  assert.equal(calls[0][2], "omit");
  assert.equal(queue.due().length, 0);
  advance(5000);
  assert.equal(queue.due().length, 2);
  mode = "dup";
  assert.deepEqual(await sync.pump(), { sent: 2, failed: 0, rejected: 0 });
  assert.equal(queue.pending, 0);
  mode = "bad"; advance(10000);
  engine.tag("04A23B1E");
  for (let i = 0; i < 5; i++) { await sync.pump(); advance(400000); }
  assert.deepEqual([queue.pending, queue.parked], [0, 1]);
  const n = calls.length;
  await sync.pump();
  assert.equal(calls.length, n);
});

test("queue is idempotent, oldest first and refuses to drop events when full", () => {
  let t = 0;
  const q = new F.FoxQueue({ max: 2, now: () => t });
  const b = n => F.toBody({ ...events.plain, seq: n }, key);
  assert.equal(q.add(b(1)), true);
  assert.equal(q.add(b(1)), false);
  q.add(b(2));
  assert.throws(() => q.add(b(3)), e => e.code === "queue_full");
  assert.deepEqual(q.due().map(i => i.body.seq), [1, 2]);
  const item = q.items[0];
  q.fail(item, false);
  assert.equal(item.nextTryMs - t, 5000);
  for (let i = 2; i <= 8; i++) { t = item.nextTryMs; q.fail(item, false); }
  assert.equal(item.nextTryMs - t, 300000);
});

test("server URL policy: https only, no credentials", () => {
  assert.equal(F.checkServerUrl("https://a.example/x"), "https://a.example/api/foxhunt/events");
  assert.throws(() => F.checkServerUrl("https://u:p@a.example"));
  assert.throws(() => F.checkServerUrl("ftp://a.example"));
  assert.throws(() => F.checkServerUrl("nope"));
  assert.equal(F.checkServerUrl("http://127.0.0.1:8080", { allowLoopbackHttp: true }), "http://127.0.0.1:8080/api/foxhunt/events");
  assert.throws(() => F.checkServerUrl("http://a.example", { allowLoopbackHttp: true }));
  assert.equal(F.newNode().nodeId.length, 12);
});
