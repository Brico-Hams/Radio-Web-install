"use strict";
// QMX / QMX+ in the station agent, against a simulated radio. The same agent test runs twice: behind a simulated rigctld, and
// behind the real one (Hamlib model 2057) when it is installed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const qmx = require("../remote-qmx.cjs");
const wspr = require("../remote-wspr.cjs");
const ftxTx = require("../remote-ftx-tx.cjs");
const cwDecode = require("../remote-cw-decode.js");
const ui = require("../remote-qmx-ui.js");
const { isReceiveLine } = require("../rigctld-client.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { createRemoteAgent, validateCommand } = require("../remote-agent.cjs");
const { tempDir, waitFor, sleep, WINDOW } = require("./helpers/remote-v2.cjs");

const pad = (value, size) => String(value).padStart(size, "0");

// The radio: answers of the QRP Labs CAT manual, firmware 1_04_004. `log` keeps every command it got.
function fakeRadio() {
  const radio = { fa: 14_074_000, md: 6, tx: 0, rit: 0, rt: 0, sp: 0, swr: "110", sm: "-79", ts480: false, pending: 0, keyedAt: [], swOnce: null, tb: ["CQ EA"], log: [] };
  radio.answer = command => {
    radio.log.push(command);
    const key = command.slice(0, 2), value = command.slice(2);
    switch (key) {
      case "FA": if (value) { radio.fa = Number(value); return null; } return `FA${pad(radio.fa, 11)};`;
      case "FB": return value ? null : `FB${pad(radio.fa, 11)};`;
      case "FR": case "FT": return value ? null : `${key}0;`;
      case "MD": if (value) { radio.md = Number(value); return null; } return `MD${radio.md};`;
      case "SP": if (value) { radio.sp = Number(value); return null; } return `SP${radio.sp};`;
      case "ID": return "ID020;";
      case "VN": return "VN1_04_004QMX+;";
      case "PS": return value ? null : "PS1;";
      case "TQ": if (value) { radio.tx = Number(value); return null; } return `TQ${radio.tx};`;
      case "TX": radio.tx = 1; radio.keyedAt.push({ fa: radio.fa, guard: radio.log.findLast(line => /^QB/.test(line)) }); return null;
      case "RX": radio.tx = 0; return null;
      case "IF": return `IF${pad(radio.fa, 11)}     ${radio.rit < 0 ? "-" : "+"}${pad(Math.abs(radio.rit), 4)}${radio.rt}0000${radio.tx}${radio.md}000000 ;`;
      case "SM": return `SM${radio.sm};`;
      case "KY": return value ? null : radio.ts480 ? "KY0;" : "KY2;";
      case "PC": return `PC${radio.tx ? 45 : 0};`;
      case "SW": if (radio.swOnce && radio.tx) { const reply = radio.swOnce; radio.swOnce = null; return reply; } return radio.tx ? `SW${radio.swr};` : "SW;";
      case "AG": return value.length > 1 ? null : "AG0200;";
      case "RG": return value ? null : "RG054;";
      case "FW": return "FW3200;";
      case "LC": return "LC A 14.074.000 DI  12:34 S7      ;";
      case "TB": { const text = radio.tb.shift() ?? ""; return `TB${radio.pending}${pad(text.length, 2)}${text};`; }
      case "SA": return "SA12;";
      case "SR": return `SR${radio.locked ? 1 : 0};`;
      case "GP": return "GP+40.416775-003.703790+20261225113000;";
      case "TM": return value ? null : "TM113000;";
      case "RT": if (value) { radio.rt = Number(value); return null; } return `RT${radio.rt};`;
      case "RC": radio.rit = 0; return null;
      case "RU": radio.rit = Number(value); return null;
      case "RD": radio.rit = -Number(value); return null;
      case "TA": case "QB": case "QC": case "KS": case "AI": return null;
      default: return "?;";
    }
  };
  return radio;
}

const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

function lineServer(separator, onLine) {
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on("error", () => {});
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString("latin1");
      let index;
      while ((index = buffer.indexOf(separator)) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        const reply = onLine(line);
        if (reply !== null) socket.write(reply, "latin1");
      }
    });
  });
  const close = () => new Promise(resolve => { for (const socket of sockets) socket.destroy(); server.close(() => resolve()); });
  return { server, close };
}

// What Hamlib 4.7.2 answered for model 2057 when it was tried against the simulated radio.
async function simulatedRigctld(radio) {
  const { server, close } = lineServer("\n", line => {
    const [command, value] = line.split(" ");
    switch (command) {
      case "f": return `${radio.fa}\n`;
      case "F": radio.fa = Number(value); return "RPRT 0\n";
      case "t": return `${radio.tx}\n`;
      case "T": radio.answer(value === "1" ? "TX" : "RX"); return "RPRT 0\n";
      case "v": return "VFOA\n";
      case "\\dump_caps": return "Caps dump for model:\t2057\nModel name:\t\tQMX\nMfg name:\t\tQRPLabs\nRPRT 0\n";
      case "W": {
        const hex = line.includes("\\0x");
        // Without the hex form Hamlib cuts the command at its first space and refuses the rest.
        if (!hex && line.split(" ").length !== 3) return "RPRT -1\n";
        const text = hex ? line.slice(2, line.lastIndexOf(" ")).replace(/\\0x([0-9a-f]{2})/g, (_, code) => String.fromCharCode(parseInt(code, 16))) : value;
        const reply = radio.answer(text.replace(/;$/, ""));
        return line.endsWith(" 0") ? (hex ? "\n" : "\0") : `${reply ?? ""}\0`;
      }
      default: return "RPRT -11\n";
    }
  });
  return { port: await listen(server), close };
}

const RIGCTLD = ["rigctld", "C:/Program Files/hamlib-w64-4.7.2/bin/rigctld.exe"].find(name => spawnSync(name, ["--version"], { timeout: 5000 }).status === 0);

async function realRigctld(radio) {
  const cat = lineServer(";", command => radio.answer(command));
  const catPort = await listen(cat.server);
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(RIGCTLD, ["-m", "2057", "-r", `127.0.0.1:${catPort}`, "-T", "127.0.0.1", "-t", String(port)], { stdio: "ignore" });
  return { port, close: async () => { child.kill(); await cat.close(); } };
}

const FULL = { listen: true, control: true, transmit: true, bands: [], maxPowerW: null };

async function withAgent(startRig, radio, body, extra = {}) {
  const rig = await startRig(radio);
  const dir = tempDir();
  const ipc = new EventEmitter();
  const sent = [];
  const logs = [];
  ipc.send = message => { sent.push(message); return true; };
  const profile = findRadio("qrplabs-qmx");
  const agent = createRemoteAgent({
    role: "radio", radioId: "main", configDir: dir, rigctldPort: rig.port, ipc, reconnectMs: 100, pollMs: 40, meterMs: 100,
    radio: profile, radioCat: profile.cat, heartbeatTimeoutMs: 600_000, cwEnabled: true, log: text => logs.push(text), ...extra
  });
  let seq = Date.now();
  let calls = 0;
  const deliver = message => ipc.emit("message", message);
  const grant = () => {
    seq += 1;
    deliver({ type: "lease", radioId: "main", clientId: "c1", controlGen: 1, seq });
    deliver({ type: "tx-permit", radioId: "main", verdict: null, from: "central" });
  };
  const timer = setInterval(grant, 300);
  const call = async (route, bodyOf, permission = FULL) => {
    const id = `call-${++calls}`;
    deliver({ type: "call", id, route, clientId: "c1", permission, body: bodyOf });
    let reply;
    await waitFor(() => (reply = sent.find(message => message.type === "reply" && message.id === id)), 8000);
    return reply;
  };
  const command = value => call("POST /api/cmd", value);
  let press = 100; // above the presses the CW checks use in the same window
  const key = () => command({ cmd: "ptt", value: true, window: WINDOW, press: ++press });
  try {
    await agent.start();
    await waitFor(() => sent.some(message => message.type === "state" && message.state === "rx"), 10_000);
    grant();
    await waitFor(async () => { const { body: state } = await call("GET /api/state"); return state.mode === "PKTUSB" && state.firmware !== null; }, 8000);
    await body({ call, command, key, deliver, logs, state: async () => (await call("GET /api/state")).body });
  } finally {
    clearInterval(timer);
    await agent.close();
    await rig.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const RIGS = [["simulated rigctld", simulatedRigctld, false], ["real rigctld", realRigctld, RIGCTLD ? false : "Hamlib is not installed"]];

for (const [name, startRig, skip] of RIGS) {
  test(`QMX through the ${name}: mode, meters, panel, RIT, clock and CW`, { timeout: 60_000, skip }, async () => {
    const radio = fakeRadio();
    await withAgent(startRig, radio, async ({ call, command, key, state }) => {
      const first = await state();
      assert.equal(first.panel, "qmx");
      assert.equal(first.firmware, "1_04_004QMX+");
      assert.equal(first.smeter, -6);
      await waitFor(async () => (await state()).levels.af === 0.5, 8000);
      assert.deepEqual((await state()).caps.level.RFPOWER, undefined);

      const panel = (await call("GET /api/qmx")).body;
      assert.equal(panel.lcd.length, 32);
      assert.equal(panel.decoded, "CQ EA");
      assert.equal(panel.agcDb, 12);
      assert.equal(panel.swrLocked, false);
      assert.equal(panel.gps.locator, "IN80dk");
      assert.equal(panel.clock.time, "11:30:00");

      radio.log.length = 0;
      const shifted = await command({ cmd: "rit", value: -250 });
      assert.equal(shifted.status, 200, JSON.stringify(shifted.body));
      assert.deepEqual([radio.rit, radio.rt], [-250, 1]);
      assert.ok(radio.log.indexOf("RC") < radio.log.indexOf("RD250"));
      assert.deepEqual((await call("GET /api/qmx")).body.rit, { hz: -250, on: true });
      assert.equal((await command({ cmd: "rit", value: 0 })).status, 200);
      assert.deepEqual([radio.rit, radio.rt], [0, 0]);
      assert.equal((await command({ cmd: "clock" })).status, 200);
      assert.ok(radio.log.some(line => /^TM\d{6}$/.test(line)));

      // CW is refused outside CW; in CW the text goes whole, with its speed first and RX as the stop.
      assert.equal((await command({ cmd: "cw", text: "CQ DE EA5XXX", wpm: 22, slot: 1, window: WINDOW, press: 90 })).status, 409);
      assert.equal((await command({ cmd: "mode", value: "CW" })).status, 200);
      assert.equal(radio.md, 3);
      await waitFor(async () => (await state()).mode === "CW");
      radio.log.length = 0;
      const sent = await command({ cmd: "cw", text: "cq de ea5xxx", wpm: 22, slot: 1, window: WINDOW, press: 91 });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      const keyer = radio.log.filter(line => /^K[SY]./.test(line));
      assert.deepEqual(keyer, ["KS022", "KY CQ DE EA5XXX"]);
      assert.equal((await command({ cmd: "cwstop" })).status, 200);
      assert.ok(radio.log.lastIndexOf("RX") > radio.log.indexOf("KY CQ DE EA5XXX"));

      // With the radio's "KY TS480" setting on: fixed 24 characters, and its own characters for BT and AR.
      radio.ts480 = true;
      radio.log.length = 0;
      assert.equal((await command({ cmd: "cw", text: "CQ CQ DE EA5XXX = PSE K +", wpm: 22, slot: 1, window: WINDOW, press: 92 })).status, 200);
      assert.deepEqual(radio.log.filter(line => /^KY./.test(line)), ["KY CQ CQ DE EA5XXX [ PSE K ", `KY _${" ".repeat(23)}`]);
      assert.equal((await command({ cmd: "cwstop" })).status, 200);

      // In normal mode KY0 means "sending": the text of somebody else is never mixed with ours.
      Object.assign(radio, { pending: 5 });
      assert.equal((await command({ cmd: "cw", text: "CQ", wpm: 22, slot: 1, window: WINDOW, press: 93 })).status, 409);
      radio.pending = 0;

      // Newer firmware counts the S-meter from S0 (-127 dBm): 054 is S9.
      radio.sm = "054";
      await waitFor(async () => (await state()).smeter === 0);

      // Key-down arms the radio's own 5 s CAT timeout first; back in receive it is switched off again.
      await command({ cmd: "mode", value: "USB" });
      await waitFor(async () => (await state()).mode === "USB");
      radio.log.length = 0;
      const keyed = await key();
      assert.equal(keyed.status, 200, JSON.stringify(keyed.body));
      assert.ok(radio.log.indexOf("QB1") >= 0 && radio.log.indexOf("QB1") < radio.log.indexOf("TX"));
      await waitFor(async () => (await state()).tx?.swr === 1.1, 4000);
      assert.equal((await state()).tx.po, 4.5);
      assert.equal((await command({ cmd: "rit", value: 10 })).status, 409);
      assert.equal((await command({ cmd: "ptt", value: false })).status, 200);
      assert.equal(radio.tx, 0);
      await waitFor(() => radio.log.lastIndexOf("QB0") > radio.log.lastIndexOf("RX"), 4000);
      assert.equal((await call("GET /api/qmx", undefined, { ...FULL, listen: false })).status, 403);
    });
  });

  test(`QMX through the ${name}: high SWR cuts the transmission`, { timeout: 60_000, skip }, async () => {
    const radio = Object.assign(fakeRadio(), { swr: "450" });
    await withAgent(startRig, radio, async ({ key, state }) => {
      assert.equal((await key()).status, 200);
      await waitFor(() => radio.tx === 0, 8000);
      assert.equal((await state()).txAlert, "swr");
    });
  });

  test(`QMX through the ${name}: FT8 tones made by the radio`, { timeout: 60_000, skip }, async () => {
    const radio = fakeRadio();
    await withAgent(startRig, radio, async ({ key, deliver }) => {
      const message = "CQ EA5XXX IM98";
      const { tones } = ftxTx.toneSchedule("FT8", message, 1500);
      assert.equal((await key()).status, 200);
      radio.log.length = 0;
      deliver({ type: "tx-ftx", radioId: "main", mode: "FT8", message, slot: "even", audioHz: 1500 });
      await waitFor(() => radio.tx === 0, 15_000);
      const played = radio.log.filter(line => /^TA\d{3}/.test(line)).map(line => Number(line.slice(2)));
      // Four times faster than real, a tone may be skipped by a busy PC, but every one sent is right and in order.
      assert.ok(played.length > 60, String(played.length));
      let at = 0;
      for (const hz of played) { while (at < tones.length && Math.abs(tones[at].hz - hz) > 0.006) at += 1; assert.ok(at < tones.length, `tone ${hz}`); at += 1; }
      const off = radio.log.indexOf("TA0");
      assert.ok(off > 0 && off < radio.log.indexOf("RX"));
    }, { ftxTimeScale: 4 });
  });
}

test("QMX key-down: the radio's own timeout is always on and a retune on its way is never keyed", { timeout: 60_000 }, async () => {
  const radio = fakeRadio();
  await withAgent(simulatedRigctld, radio, async ({ key, command, call }) => {
    for (let round = 0; round < 25; round += 1) {
      assert.equal((await key()).status, 200);
      assert.equal((await command({ cmd: "ptt", value: false })).status, 200);
      await sleep(200 + round % 5 * 11); // under the limit of commands per second, at changing points of the poll
    }
    assert.equal(radio.keyedAt.length, 25);
    assert.deepEqual([...new Set(radio.keyedAt.map(entry => entry.guard))], ["QB1"]);
    radio.keyedAt.length = 0;
    const [keyed] = await Promise.all([key(), command({ cmd: "freq", value: 13_900_000 })]);
    assert.notEqual(keyed.status, 200);
    assert.deepEqual(radio.keyedAt, []);
    // Hamlib has no levels for this radio, so none is offered as a front-panel setting that could not be read.
    assert.deepEqual((await call("GET /api/settings", {})).body.settings.filter(item => item.id.startsWith("hl:")), []);
  }, { txRanges: [{ startHz: 14_000_000, endHz: 14_350_000 }] });
});

test("a QMX locked by its own SWR protection is never keyed, and the lock is not cleared from here", { timeout: 60_000 }, async () => {
  const radio = Object.assign(fakeRadio(), { locked: true });
  await withAgent(simulatedRigctld, radio, async ({ key }) => {
    const refused = await key();
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /bloqueado por ROE/);
    assert.deepEqual(radio.keyedAt, []);
    assert.deepEqual(radio.log.filter(line => /^SR./.test(line)), []);
    radio.locked = false;
    assert.equal((await key()).status, 200);
  });
});

test("one refused SWR read does not end the SWR protection of the QMX", { timeout: 60_000 }, async () => {
  const radio = Object.assign(fakeRadio(), { swr: "450", swOnce: "?;" });
  await withAgent(simulatedRigctld, radio, async ({ key, state }) => {
    assert.equal((await key()).status, 200);
    await waitFor(() => radio.tx === 0, 8000);
    assert.equal(radio.swOnce, null);
    assert.equal((await state()).txAlert, "swr");
  });
});

test("menu answers of the QMX are not taken for misaligned replies", async () => {
  const client = new qmx.QmxClient({ port: 1, rawMatchers: [/^M[ML]/, qmx.RAW_MATCHER] });
  let drains = 0;
  client.drain = async () => { drains += 1; return true; };
  const answers = { "MM0?": "MM0|0|Audio;", "MM0|0": "MM54;", ML3: "MLa|b;", MD: "MD6;" };
  client.send = async line => answers[line.slice(2, line.indexOf(";"))];
  for (const [cmd, reply] of Object.entries(answers)) assert.equal(await client.sendRaw(cmd, { read: true }), reply);
  assert.equal(drains, 0);
  answers.MD = "MM54;";
  await client.sendRaw("MD", { read: true });
  assert.ok(drains > 0);
});

test("cutting a tone transmission stops the tones, and FT4 needs an audio output", { timeout: 60_000 }, async () => {
  const radio = fakeRadio();
  await withAgent(simulatedRigctld, radio, async ({ key, command, deliver, logs }) => {
    assert.equal((await key()).status, 200);
    deliver({ type: "tx-ftx", radioId: "main", mode: "WSPR", message: "EA5XXX IM98 37", slot: "even", audioHz: 1500 });
    await waitFor(() => radio.log.some(line => /^TA1\d/.test(line)), 5000);
    assert.equal((await command({ cmd: "ptt", value: false })).status, 200);
    assert.equal(radio.tx, 0);
    const count = () => radio.log.filter(line => /^TA[1-9]/.test(line)).length;
    const before = count();
    await sleep(1500);
    assert.equal(count(), before);
    assert.equal((await key()).status, 200);
    deliver({ type: "tx-ftx", radioId: "main", mode: "FT4", message: "CQ EA5XXX IM98", slot: "even", audioHz: 1500 });
    await waitFor(() => radio.tx === 0, 5000);
    assert.ok(logs.some(text => text.includes("sin salida de audio")));
  });
});

test("FT4 reaches the QMX above the 80 % level its digital mode needs, and other modes keep the normal level", { timeout: 60_000 }, async () => {
  const radio = fakeRadio();
  const sent = [];
  const audio = { platform: "linux", input: "", output: "qmx", createPcmSink: () => ({ write: data => sent.push(Buffer.from(data)), end() {} }) };
  const peak = () => { const all = Buffer.concat(sent.splice(0)); let max = 0; for (let i = 0; i < all.length; i += 2) max = Math.max(max, Math.abs(all.readInt16LE(i))); return max / 32767; };
  await withAgent(simulatedRigctld, radio, async ({ key, command, state, deliver }) => {
    const send = async () => {
      assert.equal((await key()).status, 200);
      deliver({ type: "tx-ftx", radioId: "main", mode: "FT4", message: "CQ EA5XXX IM98", slot: "even", audioHz: 2900 });
      await waitFor(() => sent.length === 2, 5000);
      assert.equal((await command({ cmd: "ptt", value: false })).status, 200);
      return peak();
    };
    const digital = await send();
    assert.ok(digital > 0.9 && digital < 0.99, String(digital));
    await command({ cmd: "mode", value: "USB" });
    await waitFor(async () => (await state()).mode === "USB");
    const usb = await send();
    assert.ok(usb > 0.45 && usb < 0.55, String(usb));
  }, { audio });
});

test("only the listed command shapes reach the radio, and only receive ones skip the transmit gate", () => {
  for (const raw of ["MD6", "TA1502.34", "TA0", "RX", "TM123456", "RU250", "QB1", "LC", "GP"]) assert.match(raw, qmx.RAW_MATCHER);
  for (const raw of ["KYA", "TX", "TQ1", "MD8", "MD4", "SR0", "PS0", "UI", "KY A", "MU", "Q91", "TA99999", "QC0", "MD6;TX"]) assert.doesNotMatch(raw, qmx.RAW_MATCHER);
  assert.match("W MD6; 0", qmx.RECEIVE_LINE);
  for (const line of ["W TA1502.34; 0", "W TX; 0", "W KS020; 0", "T 1", "W MD6; 0\nT 1"]) {
    assert.doesNotMatch(line, qmx.RECEIVE_LINE);
    assert.equal(isReceiveLine(line, findRadio("qrplabs-qmx").cat), false);
  }
});

test("QMX parsers and command builders", () => {
  assert.deepEqual(qmx.ritCommands(0), ["RC", "RT0"]);
  assert.deepEqual(qmx.ritCommands(120), ["RC", "RU120", "RT1"]);
  assert.throws(() => qmx.ritCommands(10_000));
  assert.equal(qmx.clockCommand(Date.UTC(2026, 11, 25, 23, 59, 59, 600)), "TM000000");
  assert.equal(qmx.parseGps("+00.000000+000.000000+20261225113000"), null);
  assert.equal(qmx.parseGps(null), null);
  assert.equal(qmx.locator(90, 180), "RR99xx");
  assert.deepEqual(["1_04_004QMX", "1_02_006QMX+", "1_02_005QMX", null].map(qmx.hasWatchdog), [true, true, false, false]);
  assert.equal(validateCommand({ cmd: "rit", value: 1.5 }, {}).error, "RIT no válido.");
  assert.equal(ui.ritText({ hz: 50, on: true }), "+50 Hz");
});

test("WSPR: reference symbols, request rules, even-minute slot and waveform", () => {
  // The output of this encoder was also read back by WSJT-X 3 wsprd when it was ported (EA5XXX-style calls, 6 dB noise).
  assert.equal(wspr.wsprTones("K1ABC FN42 37").join(""), "330020001020131222100323133220200032012322002232110233210221321222033030301210212032132003323032203020201023021112330231212221332000010320132222202332323320031222");
  const good = { mode: "WSPR", message: "ea5xxx im98 37", slot: "even", audioHz: 1500 };
  assert.equal(ftxTx.parseRequest(good).message, "EA5XXX IM98 37");
  for (const bad of [{ message: "CQ EA5XXX IM98" }, { message: "EA5XXX IM98 36" }, { message: "EA5XXX/P IM98 37" }, { audioHz: 1399 }, { audioHz: 1601 }]) {
    assert.throws(() => ftxTx.parseRequest({ ...good, ...bad }), { status: 400 });
  }
  const base = 1_900_000_080_000 - (1_900_000_080_000 % 120_000);
  for (const slot of ["even", "odd"]) assert.equal(ftxTx.nextSlotStart(base + 1000, "WSPR", slot), base + 120_000);
  const out = ftxTx.renderPcm("WSPR", "EA5XXX IM98 37", 1500);
  assert.equal(out.lead, 24_000);
  assert.ok(ftxTx.maxKeyedMs("WSPR") < 113_000 && out.durationMs <= ftxTx.maxKeyedMs("WSPR"));
  assert.equal(ftxTx.toneSchedule("FT4", "CQ EA5XXX IM98", 1500), null);
});

test("CW decoder reads clean and noisy text at several speeds", () => {
  const codes = Object.fromEntries(Object.entries(cwDecode.MORSE).map(([code, char]) => [char, code]));
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (const [wpm, hz] of [[15, 600], [20, 700], [28, 820]]) {
    const unit = Math.round((1.2 / wpm) * 48_000);
    const keyed = new Array(48_000).fill(0);
    const add = (units, on) => { for (let i = 0; i < units * unit; i += 1) keyed.push(on); };
    for (const char of "CQ CQ DE EA5XXX EA5XXX K ") {
      if (char === " ") { add(4, 0); continue; }
      for (const element of codes[char]) { add(element === "-" ? 3 : 1, 1); add(1, 0); }
      add(2, 0);
    }
    add(20, 0);
    let envelope = 0;
    const pcm = Float32Array.from(keyed, (on, i) => { envelope += (on - envelope) * 0.01; return envelope * 0.3 * Math.sin((2 * Math.PI * hz * i) / 48_000) + random() * 0.05; });
    const decoder = cwDecode.createCwDecoder();
    for (let i = 0; i < pcm.length; i += 960) decoder.push(pcm.subarray(i, i + 960));
    assert.match(decoder.text(), /DE EA5XXX EA5XXX K/, `${wpm} WPM`);
    assert.ok(Math.abs(decoder.status().wpm - wpm) <= 2);
  }
});

test("console, offline shell and packages carry the QMX files", () => {
  const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  for (const name of ["remote-qmx-ui.js", "remote-cw-decode.js"]) {
    for (const file of ["remote.html", "remote-sw.js", "remote-agent.cjs", "scripts/stage-app.sh"]) assert.ok(read(file).includes(name), `${name} in ${file}`);
  }
  for (const name of ["remote-qmx.cjs", "remote-wspr.cjs"]) assert.ok(read("scripts/stage-app.sh").includes(name), name);
  for (const file of ["", ".en", ".fr", ".de"]) assert.match(read(`ACKNOWLEDGEMENTS${file}.md`), /qmx-manager\.com/);
});
