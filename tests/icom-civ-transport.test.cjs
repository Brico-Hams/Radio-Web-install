"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createFrameReader, openTransport } = require("../icom-civ-transport.cjs");

const hex = bytes => Buffer.from(bytes).toString("hex");

// Minimal stand-in for serialport's SerialPort: records options, set() calls and writes.
function fakeSerialPort(log) {
  return class FakePort extends EventEmitter {
    constructor(options) { super(); this.options = options; log.port = this; log.calls = []; log.writes = []; }
    open(cb) { log.calls.push("open"); setImmediate(cb); }
    set(lines, cb) { log.calls.push(["set", lines]); setImmediate(cb); }
    write(bytes, cb) { log.writes.push(hex(bytes)); setImmediate(cb); return true; }
    drain(cb) { setImmediate(cb); }
    close(cb) { log.calls.push("close"); setImmediate(() => { cb?.(); this.emit("close"); }); }
  };
}

test("reader resyncs after garbage and joins split frames", () => {
  const frames = [];
  const feed = createFrameReader(bytes => frames.push(hex(bytes)));
  feed(Buffer.from([0x00, 0xfe]));
  feed(Buffer.from([0xfe, 0x98, 0xe0, 0xfb]));
  feed(Buffer.from([0xfd]));
  assert.deepEqual(frames, ["fefe98e0fbfd"]);
});

test("reader drops an endless frame", () => {
  const frames = [];
  const feed = createFrameReader(bytes => frames.push(hex(bytes)));
  feed(Buffer.from([0xfe, 0xfe, ...new Array(70).fill(0x11)]));
  feed(Buffer.from([0xfe, 0xfe, 0xe0, 0x98, 0xfb, 0xfd]));
  assert.deepEqual(frames, ["fefee098fbfd"]);
});

test("reader emits two frames from one chunk", () => {
  const frames = [];
  const feed = createFrameReader(bytes => frames.push(hex(bytes)));
  feed(Buffer.from([0xfe, 0xfe, 0x00, 0x98, 0x00, 0xfd, 0xfe, 0xfe, 0xe0, 0x98, 0xfb, 0xfd]));
  assert.deepEqual(frames, ["fefe009800fd", "fefee098fbfd"]);
});

test("transport opens with DTR and RTS low and filters one echo", async () => {
  const log = {};
  const transport = await openTransport({ path: "COM9", baud: 19200, SerialPort: fakeSerialPort(log) });
  assert.equal(log.port.options.path, "COM9");
  assert.equal(log.port.options.baudRate, 19200);
  assert.equal(log.port.options.autoOpen, false);
  assert.equal(log.port.options.hupcl, false);
  assert.deepEqual(log.calls, ["open", ["set", { dtr: false, rts: false }]]);
  const got = [];
  transport.onFrame(bytes => got.push(hex(bytes)));
  const sent = Buffer.from([0xfe, 0xfe, 0x98, 0xe0, 0x03, 0xfd]);
  await transport.write(sent);
  assert.deepEqual(log.writes, [hex(sent)]);
  log.port.emit("data", sent);
  log.port.emit("data", Buffer.from([0xfe, 0xfe, 0xe0, 0x98, 0x03, 0x00, 0x40, 0x07, 0x14, 0x00, 0xfd]));
  log.port.emit("data", sent);
  assert.deepEqual(got, ["fefee098030040071400fd", hex(sent)]);
  let closed = false;
  transport.onClose(() => { closed = true; });
  await transport.close();
  assert.ok(closed);
});

test("transport honours dtr_state ON", async () => {
  const log = {};
  await openTransport({ path: "COM9", baud: 19200, dtr: true, SerialPort: fakeSerialPort(log) });
  assert.deepEqual(log.calls[1], ["set", { dtr: true, rts: false }]);
});

test("transport refuses a bad path or baud before opening", async () => {
  const log = {};
  await assert.rejects(openTransport({ path: "", baud: 19200, SerialPort: fakeSerialPort(log) }));
  await assert.rejects(openTransport({ path: "COM9", baud: 0, SerialPort: fakeSerialPort(log) }));
  assert.equal(log.port, undefined);
});
