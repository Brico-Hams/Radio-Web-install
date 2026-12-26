"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createMdns, asksForUs, answer } = require("../remote-mdns.cjs");

const labels = name => Buffer.concat([...name.split(".").map(part => Buffer.concat([Buffer.from([part.length]), Buffer.from(part)])), Buffer.from([0])]);
const query = (name, { type = 1, flags = 0, cls = 1 } = {}) => Buffer.concat([Buffer.from([0, 0, flags >> 8, flags & 255, 0, 1, 0, 0, 0, 0, 0, 0]), labels(name), Buffer.from([0, type, cls >> 8, cls & 255])]);

test("only an IPv4 question for radicodex.local is answered", () => {
  assert.equal(asksForUs(query("radicodex.local")), true);
  assert.equal(asksForUs(query("RadiCodex.local", { cls: 0x8001 })), true);
  assert.equal(asksForUs(query("radicodex.local", { type: 28 })), false);
  assert.equal(asksForUs(query("other.local")), false);
  assert.equal(asksForUs(query("radicodex.local", { flags: 0x8400 })), false, "a response is not a question");
  const good = query("radicodex.local");
  for (let size = 0; size < good.length; size++) assert.equal(asksForUs(good.subarray(0, size)), false);
  assert.equal(asksForUs(Buffer.alloc(200, 0xff)), false);
});

test("the answer carries the name and the address and nothing else", () => {
  const packet = answer("192.168.1.20");
  assert.equal(packet.length, 12 + labels("radicodex.local").length + 14);
  assert.deepEqual([...packet.subarray(-4)], [192, 168, 1, 20]);
});

test("the responder uses the chosen interface, ignores other subnets, limits answers and says goodbye", async () => {
  const sent = [];
  const calls = [];
  const socket = Object.assign(new EventEmitter(), {
    bind: (port, done) => { calls.push(["bind", port]); done(); }, addMembership: (...args) => calls.push(["join", ...args]),
    setMulticastInterface: value => calls.push(["if", value]), setMulticastTTL: () => {}, unref: () => {}, close: () => calls.push(["close"]),
    send: (packet, port, host, done) => { sent.push({ packet, port, host }); done(); }
  });
  const mdns = createMdns({ address: "192.168.1.20", cidr: "192.168.1.20/24", createSocket: () => socket });
  mdns.start();
  assert.deepEqual(calls, [["bind", 5353], ["join", "224.0.0.251", "192.168.1.20"], ["if", "192.168.1.20"]]);
  socket.emit("message", query("radicodex.local"), { address: "10.0.0.9" });
  assert.equal(sent.length, 0);
  socket.emit("message", query("radicodex.local"), { address: "192.168.1.7" });
  socket.emit("message", query("radicodex.local"), { address: "192.168.1.7" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].host, "224.0.0.251");
  await mdns.close();
  assert.equal(sent.at(-1).packet.readUInt32BE(12 + 17 + 4), 0);
  await mdns.close();
  assert.equal(sent.length, 2);
});
