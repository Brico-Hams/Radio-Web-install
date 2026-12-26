"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { createBroker } = require("../icom-civ-broker.cjs");
const { createFrameReader } = require("../icom-civ-transport.cjs");
const { frame } = require("../icom-civ-safety.cjs");
const { createIcomSim } = require("./helpers/icom-sim.cjs");

const hex = bytes => Buffer.from(bytes).toString("hex");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// A failed assertion must not leave a socket open: it would keep the whole file from ending.
const cleanups = [];
test.afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

async function setup(simOptions = {}, brokerOptions = {}) {
  const sim = createIcomSim({ address: 0x98, values: { "0026": "0100", "0028": "00" }, ...simOptions });
  const broker = createBroker({ transport: sim.transport, address: 0x98, ...brokerOptions });
  cleanups.push(() => broker.close());
  const port = await broker.listen(0);
  return { sim, broker, port };
}

// A TCP client standing in for Hamlib: sends whole frames, collects the frames the broker returns.
async function hamlib(port) {
  const socket = net.connect(port, "127.0.0.1");
  await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
  cleanups.push(() => socket.destroy());
  const frames = [];
  const waiters = [];
  socket.on("data", createFrameReader(bytes => { frames.push(hex(bytes)); while (waiters.length) waiters.shift()(); }));
  socket.on("error", () => {});
  return {
    socket, frames,
    send: body => socket.write(frame(0x98, body)),
    async next(count = 1, timeoutMs = 1000) {
      const end = Date.now() + timeoutMs;
      while (frames.length < count && Date.now() < end) await Promise.race([new Promise(resolve => waiters.push(resolve)), wait(20)]);
      return frames.slice(0, count);
    }
  };
}

test("hamlib frame round-trips through the broker", async () => {
  const { sim, broker, port } = await setup();
  const client = await hamlib(port);
  client.send([0x03]);
  const [reply] = await client.next();
  assert.equal(reply, "fefee098030040071400fd");
  assert.deepEqual(sim.log, ["03"]);
  client.socket.destroy();
  await broker.close();
});

test("listens on loopback only", async () => {
  const { broker } = await setup();
  assert.equal(broker.endpoint().address, "127.0.0.1");
  await broker.close();
});

test("hamlib frame waits behind a settings transaction and gets its own reply", async () => {
  const { sim, broker, port } = await setup();
  sim.opts.delayMs = 40;
  const client = await hamlib(port);
  const settings = broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
  await wait(5);
  client.send([0x03]);
  assert.equal(hex(await settings), "1a0500260100");
  const [reply] = await client.next();
  assert.equal(reply, "fefee098030040071400fd");
  assert.deepEqual(sim.log, ["1a050026", "03"]);
  client.socket.destroy();
  await broker.close();
});

test("broadcast during a settings transaction reaches hamlib and is not taken as the reply", async () => {
  const { sim, broker, port } = await setup();
  const client = await hamlib(port);
  sim.opts.broadcastDuring = true;
  assert.equal(hex(await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x28]))), "1a05002800");
  const [broadcast] = await client.next();
  assert.equal(broadcast, "fefe0098000040071400fd");
  client.socket.destroy();
  await broker.close();
});

test("TX end jumps ahead of queued settings frames", async () => {
  const { sim, broker, port } = await setup({}, { timeoutMs: 5000 });
  const client = await hamlib(port);
  // Only the first reply is slow, so the TX end reaches the broker while that read is still in flight on a busy PC too.
  sim.opts.delayMs = 500;
  const reads = [0, 1, 2].map(() => broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26])));
  sim.opts.delayMs = 0;
  client.send([0x1c, 0x00, 0x00]);
  await Promise.all(reads);
  await client.next();
  assert.deepEqual(sim.log, ["1a050026", "1c0000", "1a050026", "1a050026"]);
  client.socket.destroy();
  await broker.close();
});

test("TX start is held during a settings section and released after it", async () => {
  const { sim, broker, port } = await setup();
  const client = await hamlib(port);
  await broker.settingsSection(async () => {
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
    client.send([0x1c, 0x00, 0x01]);
    await wait(50);
    assert.deepEqual(sim.log, ["1a050026"]);
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26, 0x00, 0x50]));
  });
  const [ack] = await client.next();
  assert.equal(ack, "fefee098fbfd");
  assert.deepEqual(sim.log, ["1a050026", "1a0500260050", "1c0001"]);
  client.socket.destroy();
  await broker.close();
});

test("held TX start abandons the section after txHoldMs", async () => {
  const { sim, broker, port } = await setup({}, { txHoldMs: 50 });
  const client = await hamlib(port);
  const section = broker.settingsSection(async () => {
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
    client.send([0x1c, 0x00, 0x01]);
    await wait(120);
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26, 0x00, 0x50]));
  });
  await assert.rejects(section, error => error.code === "tx-requested");
  await client.next();
  assert.deepEqual(sim.log, ["1a050026", "1c0001"]);
  assert.equal(sim.values["0026"], "0100");
  client.socket.destroy();
  await broker.close();
});

test("timeout, NAK and corrupt reply reject the transaction and free the queue", async () => {
  const { sim, broker } = await setup({}, { timeoutMs: 60 });
  sim.opts.silent = true;
  await assert.rejects(broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26])), error => error.code === "timeout");
  sim.opts.silent = false;
  sim.opts.nak = true;
  await assert.rejects(broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26])), error => error.code === "nak");
  sim.opts.nak = false;
  sim.opts.corrupt = true;
  await assert.rejects(broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26])), error => error.code === "timeout");
  sim.opts.corrupt = false;
  assert.equal(hex(await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]))), "1a0500260100");
  await broker.close();
});

test("readPtt answers true, false or null", async () => {
  const { sim, broker } = await setup({}, { timeoutMs: 60 });
  assert.equal(await broker.readPtt(), false);
  sim.ptt = true;
  assert.equal(await broker.readPtt(), true);
  sim.opts.silent = true;
  assert.equal(await broker.readPtt(), null);
  await broker.close();
});

test("hamlib reconnect after a drop mid-transaction", async () => {
  const { sim, broker, port } = await setup();
  sim.opts.delayMs = 40;
  const first = await hamlib(port);
  first.send([0x03]);
  await wait(5);
  first.socket.destroy();
  await wait(80);
  const second = await hamlib(port);
  second.send([0x03]);
  const [reply] = await second.next();
  assert.equal(reply, "fefee098030040071400fd");
  second.socket.destroy();
  await broker.close();
});

test("second TCP client is refused", async () => {
  const { broker, port } = await setup();
  const first = await hamlib(port);
  const second = net.connect(port, "127.0.0.1");
  second.on("error", () => {});
  await new Promise(resolve => second.once("close", resolve));
  first.send([0x03]);
  assert.equal((await first.next())[0], "fefee098030040071400fd");
  first.socket.destroy();
  await broker.close();
});

test("radio port closing rejects pending work with closed", async () => {
  const { sim, broker } = await setup();
  sim.opts.silent = true;
  const pending = broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
  sim.drop();
  await assert.rejects(pending, error => error.code === "closed");
  await assert.rejects(broker.transact(Buffer.from([0x03])), error => error.code === "closed");
  await broker.close();
});

test("TX start from a hamlib client that dropped is never sent", async () => {
  const { sim, broker, port } = await setup();
  const client = await hamlib(port);
  await broker.settingsSection(async () => {
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
    client.send([0x1c, 0x00, 0x01]);
    await wait(30);
    client.socket.destroy();
    await wait(30);
  });
  await wait(50);
  assert.deepEqual(sim.log, ["1a050026"]);
  assert.equal(sim.ptt, false);
  await broker.close();
});

test("a section that finished its work is not reported abandoned when the hold expires at the end", async () => {
  const { broker, port } = await setup({}, { txHoldMs: 20 });
  const client = await hamlib(port);
  const result = await broker.settingsSection(async () => {
    await broker.transact(Buffer.from([0x1a, 0x05, 0x00, 0x26]));
    client.send([0x1c, 0x00, 0x01]);
    await wait(60);
    return "done";
  });
  assert.equal(result, "done");
  await client.next();
  client.socket.destroy();
  await broker.close();
});
