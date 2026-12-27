"use strict";
// Narrow settings path of the rigctld client: exact approved line, never keying, only while RX is confirmed.
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { RigctldClient, isSettingsLine, RECEIVE_LINE } = require("../rigctld-client.cjs");
const { EX_RAW_MATCHER } = require("../radio-settings.cjs");

async function fakeRig() {
  const rig = { log: [], sockets: new Set() };
  const server = net.createServer(socket => {
    rig.sockets.add(socket);
    socket.on("error", () => {});
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString();
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        rig.log.push(line);
        socket.write(line.startsWith("W ") ? "\0" : "RPRT 0\n");
      }
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  rig.port = server.address().port;
  rig.close = () => new Promise(resolve => { for (const socket of rig.sockets) socket.destroy(); server.close(() => resolve()); });
  return rig;
}

async function setup(t, { tx = false, matchers = [EX_RAW_MATCHER], catMatchers = [] } = {}) {
  const rig = await fakeRig();
  const state = { tx };
  const client = new RigctldClient({
    port: rig.port, reconnectMs: 50, rawMatchers: matchers, catMatchers, isTransmitting: () => state.tx,
    authorize: line => { if (!RECEIVE_LINE.test(line)) throw new Error("gate closed"); }
  });
  const connected = new Promise(resolve => client.once("connect", resolve));
  client.start();
  await connected;
  t.after(async () => { client.stop(); await rig.close(); });
  return { rig, client, state };
}

const refused = promise => assert.rejects(promise, /settings-path-refused/);

test("settings path accepts the approved EX write and hamlib level without the gate", async t => {
  const { rig, client } = await setup(t);
  await client.sendSetting("EX010101+1", { approved: "EX010101+1" });
  await client.sendSetting("L AF 0.3", { approved: "L AF 0.3" });
  await client.sendSetting("U NR 1", { approved: "U NR 1" });
  assert.deepEqual(rig.log, ["W EX010101+1; 0", "L AF 0.3", "U NR 1"]);
});

test("a Kenwood EX set (with a space) goes to rigctld as \\0x bytes; rigctld would split the plain form", async t => {
  const { rig, client } = await setup(t, { matchers: [/^EX\d{5}(?: \d{3})?$/] });
  await client.sendSetting("EX00404 001", { approved: "EX00404 001" });
  assert.deepEqual(rig.log, ["W \\0x45\\0x58\\0x30\\0x30\\0x34\\0x30\\0x34\\0x20\\0x30\\0x30\\0x31\\0x3b 0"]);
  // P4 = 9 resets the item to its default: the Kenwood matcher never lets it through.
  await refused(client.sendSetting("EX004049", { approved: "EX004049" }));
  // The shape alone admits a same-shape menu value; the radio's own write matcher is what refuses this one.
  await refused(client.sendSetting("EX00404 01;TX1", { approved: "EX00404 01;TX1" }));
  await refused(client.sendSetting("EX00404 01", { approved: "EX00404 01" }));
  assert.equal(rig.log.length, 1);
});

test("settings path refuses any line other than the approved one", async t => {
  const { rig, client } = await setup(t);
  await refused(client.sendSetting("EX010101+1", { approved: "EX010101+2" }));
  await refused(client.sendSetting("L AF 0.3", { approved: undefined }));
  await refused(client.sendSetting("F 7100000", { approved: "F 7100000" }));
  await refused(client.sendSetting("W PC050; 0", { approved: "W PC050; 0" }));
  // A 3-digit menu write has the settings shape, but only a client built with that radio's EX matcher sends it.
  assert.equal(isSettingsLine("EX01009", "EX01009"), true);
  await refused(client.sendSetting("EX01009", { approved: "EX01009" }));
  assert.deepEqual(rig.log, []);
});

test("settings path refuses TX1;, MX1;, VX1;, BI1;, U VOX 1, U TUNER 1 even if approved", async t => {
  const { rig, client } = await setup(t);
  for (const line of ["TX1;", "TX2;", "MX1;", "VX1;", "BI1;", "KY1;", "AC101;", "PC050;", "U VOX 1", "U MOX 1", "U TUNER 1", "U FBKIN 1", "T 1", "T 2", "G TUNE", "L RFPOWER 0.5", "W TX1; 0", "W MX1; 0"]) {
    assert.equal(isSettingsLine(line, line), false, line);
    await refused(client.sendSetting(line, { approved: line }));
  }
  assert.deepEqual(rig.log, []);
});

test("settings path refuses while TX or unknown, and when TX starts before the write", async t => {
  const { rig, client, state } = await setup(t, { tx: true });
  await refused(client.sendSetting("L AF 0.3", { approved: "L AF 0.3" }));
  state.tx = null;
  await refused(client.sendSetting("L AF 0.3", { approved: "L AF 0.3" }));
  state.tx = false;
  const queued = client.send("f");
  const write = client.sendSetting("L AF 0.3", { approved: "L AF 0.3" });
  state.tx = true;
  await queued;
  await refused(write);
  assert.equal(rig.log.includes("L AF 0.3"), false);
});

test("normal sends still go through authorize; RECEIVE_LINE holds receive orders only", async t => {
  const { client } = await setup(t);
  await assert.rejects(client.send("L MICGAIN 0.3"), /gate closed/);
  assert.equal(RECEIVE_LINE.source, "^(?:[fmtvsi]|\\\\dump_caps|[lu] [A-Z_]+|F \\d+|M [A-Z][A-Z0-9-]* \\d+|V [A-Za-z]+|S [01] [A-Za-z]+|I \\d+|G (?:CPY|XCHG)|T 0|\\\\get_vfo_info VFO[AB]|L (?:AF|RF|PREAMP|ATT|AGC|SQL|PBT_IN|PBT_OUT|NOTCHF|NOTCHF_RAW) \\d+(?:\\.\\d+)?|L IF -?\\d+|U (?:NB|NR|ANF|MN|APF|DUAL_WATCH|SATMODE) [01]|U TUNER 0|W KY00; 0|\\\\stop_morse)$");
});

test("direct CAT settings go out as raw CAT, only in the listed form and never while transmitting", async t => {
  const { write } = require("../radio-settings.cjs").ftx1CatMatchers();
  const { rig, client, state } = await setup(t, { catMatchers: [write] });
  await client.sendSetting("SS0550000", { approved: "SS0550000" });
  assert.ok(rig.log.includes("W SS0550000; 0"), JSON.stringify(rig.log));
  const before = rig.log.length;
  for (const line of ["OS01", "CF00010000", "TX1", "VX1", "BI1", "AC103", "PC2100", "RA0", "SS0550000;TX1"]) await refused(client.sendSetting(line, { approved: line }));
  await refused(client.sendSetting("RA01", { approved: "RA00" }));
  state.tx = true;
  await refused(client.sendSetting("RA01", { approved: "RA01" }));
  assert.equal(rig.log.length, before);
});

// Hamlib 4.7.2 with one unread reply, as seen on a real FTX-1 (2026-12-24): each raw read returns the previous reply, and only
// a read longer than the backlog clears it.
async function shiftedRigctld(late) {
  const pending = [...late];
  const log = [];
  const server = net.createServer(socket => socket.on("error", () => {}).on("data", chunk => {
    for (const line of chunk.toString().split("\n").filter(Boolean)) {
      log.push(line);
      const raw = /^W ([A-Z0-9]+); (;|\d+)$/.exec(line);
      if (!raw) { socket.write("7084000\n"); continue; }
      pending.push(`${raw[1]}000;`);
      if (raw[2] === ";") socket.write(`${pending.shift()}\0`); else pending.length = 0;
    }
  }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { log, port: server.address().port, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); }) };
}

async function shiftedClient(rig, transmitting) {
  const client = new RigctldClient({ port: rig.port, rawAllow: ["PC", "RM4", "RM6", "TX"], isTransmitting: () => transmitting });
  client.start();
  await new Promise(resolve => client.once("connect", resolve));
  return client;
}

test("late raw replies are drained in RX and never returned as the answer to another command", async () => {
  const rig = await shiftedRigctld(["AC100;", "SM0000;"]);
  const client = await shiftedClient(rig, false);
  const events = [];
  client.on("shifted", event => events.push(event));
  try {
    assert.equal(await client.sendRaw("RM6", { read: true }), "RM6000;");
    assert.deepEqual(rig.log, ["W RM6; ;", "W RM6; 100", "f", "W RM6; ;"]);
    assert.equal(await client.sendRaw("PC", { read: true }), "PC000;");
    assert.equal(rig.log.length, 5, "in step again: no more extra questions");
    assert.deepEqual(events, [{ cmd: "RM6", reply: "AC100;" }]);
  } finally { client.stop(); await rig.close(); }
});

test("while transmitting a late reply is answered by asking again, without the blocking drain", async () => {
  const rig = await shiftedRigctld(["AC100;", "SM0000;"]);
  const client = await shiftedClient(rig, true);
  try {
    for (const cmd of ["RM4", "RM6", "TX"]) assert.equal(await client.sendRaw(cmd, { read: true }), `${cmd}000;`);
    assert.equal(rig.log.some(line => line.endsWith(" 100")), false);
  } finally { client.stop(); await rig.close(); }
});
