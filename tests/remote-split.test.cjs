"use strict";
// Listening on one frequency and transmitting on another: split, satellite mode (IC-9700) and the maker's own dual receive orders.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), net = require("node:net"), http = require("node:http");
const { createRemoteAgent } = require("../remote-agent.cjs");
const { findRadio, loadCatalog } = require("../remote-catalog.cjs");
const { isReceiveLine, parseCaps } = require("../rigctld-client.cjs");
const waitFor = async check => { for (let i = 0; i < 200; i += 1) { if (await check()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail("timed out"); };
const CAPS = ["Model name: IC-9700", "Mfg name: Icom", "Can set VFO:\tY", "Can set Split VFO:\tY", "Can set Split Freq:\tY", "Targetable features: FREQ MODE", "VFO list: VFOA VFOB SubA SubB MainA MainB Sub Main MEM", "VFO Ops: CPY XCHG FROM_VFO", "Get functions: ANF SATMODE", "Set functions: ANF SATMODE"];
const RANGES = [{ startHz: 144000000, endHz: 146000000 }, { startHz: 430000000, endHz: 440000000 }];

async function setup({ caps = CAPS, ranges = RANGES, radio = null, options = {} } = {}) {
  const rig = { log: [], rx: 145900000, tx: 435100000, sat: 0, split: 0, known: false, ptt: 0, fr: "FR0" };
  const answer = line => {
    if (line === "f") return `${rig.rx}\n`;
    if (line === "m") return "USB\n2400\n";
    if (line === "t") return `${rig.ptt}\n`;
    if (line === "v") return rig.vfo ? `${rig.vfo}\n` : "RPRT -11\n";
    if (line === "s") return `${rig.split}\nVFOB\n`;
    if (line === "i") return `${rig.known ? rig.tx : 0}\n`;
    if (line === "\\get_vfo_info VFOB") return `${rig.tx}\nUSB\n2400\n0\n0\n`;
    if (line === "u SATMODE") return `${rig.sat}\n`;
    if (line === "\\dump_caps") return `${caps.join("\n")}\nRPRT 0\n`;
    if (line === "W FR; ;") return `${rig.fr};\0`;
    if (/^W .*; 0$/.test(line)) { rig.fr = line.slice(2, -3); return "\0"; }
    if (/^[lu] /.test(line)) return "0\n";
    if (/^U SATMODE/.test(line)) rig.sat = Number(line.at(-1));
    // Hamlib 4.7.2: in satellite mode this order only tells it which side transmits.
    if (/^S /.test(line)) { rig.known = line[2] === "1"; if (!rig.sat) rig.split = Number(line[2]); }
    if (/^F /.test(line)) rig.rx = Number(line.slice(2));
    if (/^I /.test(line)) rig.tx = Number(line.slice(2));
    if (/^T /.test(line)) rig.ptt = Number(line.at(-1));
    return "RPRT 0\n";
  };
  const sockets = new Set();
  const server = net.createServer(socket => { sockets.add(socket); socket.on("error", () => {}); let b = ""; socket.on("data", c => { b += c; let i; while ((i = b.indexOf("\n")) >= 0) { const line = b.slice(0, i); b = b.slice(i + 1); rig.log.push(line); socket.write(answer(line)); } }); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const agent = createRemoteAgent({ configDir: fs.mkdtempSync(path.join(os.tmpdir(), "split-")), port: 0, rigctldPort: server.address().port, reconnectMs: 50, pollMs: 20, txEnabled: true, txRanges: ranges, radio, ...options });
  const { port } = await agent.start();
  const call = (method, url, body) => new Promise((resolve, reject) => { const r = http.request({ host: "127.0.0.1", port, method, path: url, headers: { Authorization: `Bearer ${agent.token}`, "X-Client-Id": "a", "Content-Type": "application/json" } }, s => { let t = ""; s.on("data", c => { t += c; }); s.on("end", () => resolve({ status: s.statusCode, json: JSON.parse(t) })); }); r.on("error", reject); r.end(body && JSON.stringify(body)); });
  const state = async () => (await call("GET", "/api/state")).json;
  await waitFor(async () => { const now = await state(); return now.caps?.detected && now.freq; });
  return { rig, state, cmd: body => call("POST", "/api/cmd", body), end: async () => { await (agent.close || agent.stop).call(agent); for (const s of sockets) s.destroy(); await new Promise(r => server.close(r)); } };
}
test("the other VFO is read without moving the radio", async () => {
  const { rig, state, end } = await setup();
  rig.vfo = "VFOA";
  try {
    await waitFor(async () => (await state()).otherFreq === 435100000);
    assert.equal(rig.log.some(line => /^V /.test(line)), false);
  } finally { await end(); }
});

test("the amplifier follows the transmit frequency when split, satellite or the radio itself changes it", async () => {
  const { rig, state, cmd, end } = await setup({ options: { accessories: { amplifier: { enabled: true } } } });
  try {
    const amp = async () => (await state()).accessories?.amplifier;
    await waitFor(async () => (await amp())?.band === "2m");
    await cmd({ cmd: "func", name: "SATMODE", on: true });
    await waitFor(async () => (await amp()).band === "70cm");
    await cmd({ cmd: "func", name: "SATMODE", on: false });
    await waitFor(async () => (await amp()).band === "2m");
    rig.rx = 435000000;
    await waitFor(async () => (await amp()).band === "70cm");
  } finally { await end(); }
});

const ptt = value => ({ cmd: "ptt", value });

test("satellite mode: receives on one band, transmits on another, and the ranges judge the transmit side", async () => {
  const { rig, state, cmd, end } = await setup();
  try {
    assert.equal((await cmd({ cmd: "txfreq", value: 435200000 })).status, 409, "needs SPLIT or SAT");
    assert.equal((await cmd({ cmd: "func", name: "SATMODE", on: true })).status, 200);
    await waitFor(async () => (await state()).txFreq === 435100000);
    assert.equal((await state()).split, true);
    // The receive side may be anywhere, such as the output of a converter.
    await cmd({ cmd: "freq", value: 739600000 });
    await waitFor(async () => { const now = await state(); return now.freq === 739600000 && now.txFreq === 435100000; });
    // A change must be read back from the radio before it may transmit.
    await waitFor(async () => (await cmd(ptt(true))).status === 200);
    await new Promise(r => setTimeout(r, 150));
    assert.equal(rig.ptt, 1, "not cut because of the receive frequency");
    assert.equal((await cmd({ cmd: "txfreq", value: 435200000 })).status, 409, "not while transmitting");
    await cmd(ptt(false));
    assert.equal((await cmd({ cmd: "txfreq", value: 450000000 })).status, 200);
    await waitFor(async () => (await state()).txFreq === 450000000);
    const refused = await cmd(ptt(true));
    assert.deepEqual([refused.status, refused.json.code], [409, "tx-out-of-band"]);
    assert.equal(rig.log.filter(line => line === "T 1").length, 1);
  } finally { await end(); }
});

test("split: the transmit frequency is read and set; unknown means no TX", async () => {
  const { rig, state, cmd, end } = await setup({ ranges: [{ startHz: 14000000, endHz: 14350000 }] });
  try {
    rig.rx = 14195000; rig.tx = 14205000;
    await cmd({ cmd: "split", value: true });
    await waitFor(async () => (await state()).txFreq === 14205000);
    assert.equal((await cmd(ptt(true))).status, 200);
    await cmd(ptt(false));
    // Judged to both sides of the carrier, because the transmit side's mode is not read.
    rig.tx = 14003000;
    await waitFor(async () => (await state()).txFreq === 14003000);
    assert.equal((await cmd(ptt(true))).json.code, "tx-out-of-band");
    rig.known = false;
    await waitFor(async () => (await state()).txFreq === null);
    assert.equal((await cmd(ptt(true))).json.code, "tx-range-unknown");
    await cmd({ cmd: "split", value: false });
    await waitFor(async () => (await state()).split === false);
    assert.equal("txFreq" in await state(), false);
  } finally { await end(); }
});

test("a radio that would have to change VFO to read the transmit side is never asked", async () => {
  const { rig, state, cmd, end } = await setup({ caps: CAPS.filter(line => !/Targetable|functions/.test(line)), ranges: [{ startHz: 144000000, endHz: 146000000 }] });
  try {
    await cmd({ cmd: "split", value: true });
    await new Promise(r => setTimeout(r, 200));
    assert.equal((await state()).txFreq, null);
    assert.ok(!rig.log.includes("i"));
    assert.equal((await cmd({ cmd: "txfreq", value: 145000000 })).status, 501);
    assert.equal((await cmd(ptt(true))).json.code, "tx-range-unknown");
  } finally { await end(); }
});

test("VFO orders: only the listed ones and only when the radio has them", async () => {
  const { rig, cmd, end } = await setup();
  try {
    for (const value of ["CPY", "XCHG"]) assert.equal((await cmd({ cmd: "vfoop", value })).status, 200);
    assert.deepEqual(rig.log.filter(line => line.startsWith("G ")), ["G CPY", "G XCHG"]);
    assert.equal((await cmd({ cmd: "vfoop", value: "TUNE" })).status, 400);
  } finally { await end(); }
  const other = await setup({ caps: CAPS.map(line => line.replace("CPY XCHG ", "").replace("Can set VFO:\tY", "Can set VFO:\tN").replace("Can set Split VFO:\tY", "Can set Split VFO:\tN")) });
  try {
    for (const body of [{ cmd: "vfoop", value: "CPY" }, { cmd: "vfo", value: "B" }, { cmd: "split", value: true }]) assert.equal((await other.cmd(body)).status, 501, body.cmd);
    assert.ok(!other.rig.log.some(line => /^[GVS] /.test(line)));
  } finally { await other.end(); }
});

test("dual receive with the maker's own orders, read back", async () => {
  const radio = findRadio("yaesu-ftdx5000");
  const { rig, state, cmd, end } = await setup({ caps: CAPS.filter(line => !/functions/.test(line)), radio });
  try {
    await waitFor(async () => (await state()).funcs.dual === false);
    assert.equal((await cmd({ cmd: "func", name: "DUAL_WATCH", on: true })).status, 200);
    assert.equal(rig.fr, "FR2");
    assert.equal((await state()).funcs.dual, true);
    assert.ok(!rig.log.some(line => /DUAL_WATCH/.test(line)), "Hamlib is not asked for what it lacks");
  } finally { await end(); }
  for (const id of ["yaesu-ftdx101d", "yaesu-ftdx101mp", "yaesu-ftdx5000", "yaesu-ft-2000", "kenwood-ts-990s"]) {
    const { dualCat } = findRadio(id);
    assert.ok(dualCat, id);
    for (const line of [`W ${dualCat.on}; 0`, `W ${dualCat.off}; 0`, `W ${dualCat.read}; ;`]) assert.equal(isReceiveLine(line, null, dualCat), true, line);
    assert.equal(isReceiveLine("W FT3; 0", null, dualCat), false);
  }
  assert.equal(findRadio("yaesu-ftdx9000").dualCat, undefined, "FR2 means another thing on the Contest version");
  assert.ok(loadCatalog().radios.length > 60);
});

test("capabilities: VFO names, split and VFO orders", () => {
  const main = parseCaps(["VFO list: Sub Main MEM", "Can set VFO: Y", "Can set Split VFO: Y", "Can set Split Freq: E", "Targetable features: FREQ", "VFO Ops: CPY UP TUNE"]);
  assert.deepEqual([main.vfo, main.split, main.vfoOps, main.tune], [{ sides: true, set: true }, { set: true, setFreq: true, freq: true, both: false }, ["CPY"], true]);
  assert.equal(parseCaps(CAPS).vfo.sides, false, "the IC-9700 also has A and B");
  assert.equal(isReceiveLine("G TUNE"), false);
  assert.equal(isReceiveLine("I 435000000"), true);
});
