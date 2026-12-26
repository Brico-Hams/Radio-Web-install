"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), net = require("node:net"), http = require("node:http");
const { createRemoteAgent } = require("../remote-agent.cjs");
const { findRadio } = require("../remote-catalog.cjs");
const { isReceiveLine, parseCaps } = require("../rigctld-client.cjs");
const waitFor = async check => { for (let i = 0; i < 200; i += 1) { if (await check()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail("timed out"); };
async function setup({ dual = true, side = true, extra = {} } = {}) {
  const rig = { log: [], on: 0, stuck: false, ptt: 0, raw: { AC: "AC100;", PC: "PC2010;", TX: "TX0;", RI0: "RI00000000;", FB: "FB145500000;", MD1: "MD14;", RM2: "RM2120000;", AG1: "AG1064;", SQ1: "SQ1010;", VS: "VS0;", FT: "FT0;", ST: "ST0;" } };
  if (!side) for (const key of ["VS", "FT", "ST"]) delete rig.raw[key];
  const caps = ["Model name: FTX-1", "Mfg name: Yaesu", "Get level: AF(0..1/0.01)", "Set level: AF(0..1/0.01)", `Get functions: NB${dual ? " DUAL_WATCH" : ""}`, `Set functions: NB${dual ? " DUAL_WATCH" : ""}`, "VFO Ops: TUNE"];
  const answer = line => {
    const raw = /^W ([\w.]+); (;|0)$/.exec(line);
    if (raw) return raw[2] === "0" ? "\0" : `${rig.raw[raw[1]] ?? "?;"}\0`;
    if (line === "f") return "14074000\n"; if (line === "m") return "USB\n2400\n"; if (line === "t") return `${rig.ptt}\n`;
    if (line === "v") return "Main\n"; if (line === "s") return "0\nMain\n"; if (line === "\\dump_caps") return `${caps.join("\n")}\nRPRT 0\n`;
    if (line === "u DUAL_WATCH") return `${rig.on}\n`; if (/^u /.test(line)) return "0\n"; if (/^l AF/.test(line)) return "0.5\n"; if (/^l /.test(line)) return "-20\n";
    if (/^U DUAL_WATCH/.test(line) && !rig.stuck) rig.on = Number(line.at(-1));
    if (/^T /.test(line)) rig.ptt = Number(line.at(-1));
    return "RPRT 0\n";
  };
  const sockets = new Set();
  const server = net.createServer(socket => { sockets.add(socket); socket.on("error", () => {}); let b = ""; socket.on("data", c => { b += c; let i; while ((i = b.indexOf("\n")) >= 0) { const line = b.slice(0, i); b = b.slice(i + 1); rig.log.push(line); socket.write(answer(line)); } }); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const agent = createRemoteAgent({ configDir: fs.mkdtempSync(path.join(os.tmpdir(), "dual-")), port: 0, rigctldPort: server.address().port, reconnectMs: 50, pollMs: 20, txEnabled: true, radio: findRadio("yaesu-ftx-1"), radioCat: findRadio("yaesu-ftx-1").cat, ...extra });
  const { port } = await agent.start();
  const call = (method, url, body) => new Promise((resolve, reject) => { const r = http.request({ host: "127.0.0.1", port, method, path: url, headers: { Authorization: `Bearer ${agent.token}`, "X-Client-Id": "a", "Content-Type": "application/json" } }, s => { let t = ""; s.on("data", c => { t += c; }); s.on("end", () => resolve({ status: s.statusCode, json: JSON.parse(t) })); }); r.on("error", reject); r.end(body && JSON.stringify(body)); });
  return { rig, sockets, call, state: async () => (await call("GET", "/api/state")).json, end: async () => { await (agent.close || agent.stop).call(agent); for (const s of sockets) s.destroy(); await new Promise(r => server.close(r)); } };
}
test("dual receive: on, the SUB values, off", async () => {
  const { rig, call, state, end } = await setup();
  try {
    await waitFor(async () => (await state()).funcs.dual === false);
    assert.equal("sub" in await state(), false);
    const on = await call("POST", "/api/cmd", { cmd: "func", name: "DUAL_WATCH", on: true });
    assert.equal(on.status, 200, JSON.stringify(on.json));
    await waitFor(async () => (await state()).sub).catch(e => { console.log(rig.log.slice(-40)); throw e; });
    const { sub } = await state();
    assert.deepEqual({ freq: sub.freq, mode: sub.mode, af: sub.af, squelch: sub.squelch }, { freq: 145500000, mode: "FM", af: 64, squelch: 10 });
    assert.equal(sub.smeter.key, "smeter-sub"); assert.equal(sub.smeter.raw, 120);
    await call("POST", "/api/cmd", { cmd: "func", name: "DUAL_WATCH", on: false });
    assert.equal("sub" in await state(), false);
    rig.stuck = true;
    assert.equal((await call("POST", "/api/cmd", { cmd: "func", name: "DUAL_WATCH", on: true })).status, 409);
  } finally { await end(); }
});
test("a radio without DUAL_WATCH refuses it", async () => {
  const { rig, call, state, end } = await setup({ dual: false });
  try {
    await waitFor(async () => (await state()).caps.detected);
    assert.equal((await call("POST", "/api/cmd", { cmd: "func", name: "DUAL_WATCH", on: true })).status, 501);
    assert.ok(!rig.log.some(line => /DUAL_WATCH/.test(line)));
  } finally { await end(); }
});
for (const [name, raw] of [["SUB transmitter without a known frequency", { FT: "FT1;", FB: "?;" }], ["ST split", { ST: "ST1;" }]]) test(`${name} chosen on the radio blocks TX with configured ranges`, async () => {
  const { rig, call, state, end } = await setup({ extra: { txRanges: [{ startHz: 14000000, endHz: 14350000 }] } });
  try {
    Object.assign(rig.raw, raw);
    await waitFor(async () => (await state()).split === true);
    const reply = await call("POST", "/api/cmd", { cmd: "ptt", value: true });
    assert.equal(reply.status, 409, JSON.stringify(reply.json));
    assert.equal(reply.json.code, "tx-range-unknown");
    assert.ok(!rig.log.includes("T 1"));
    // Hamlib only clears its own split flag, so switching split off here must not open TX.
    await call("POST", "/api/cmd", { cmd: "split", value: false });
    assert.equal((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).json.code, "tx-range-unknown");
    assert.ok(!rig.log.includes("T 1"));
  } finally { await end(); }
});
test("a SUB transmitter is judged by the SUB frequency", async () => {
  const { rig, call, state, end } = await setup({ extra: { txRanges: [{ startHz: 14000000, endHz: 14350000 }] } });
  try {
    rig.raw.FT = "FT1;";
    await waitFor(async () => (await state()).txFreq === 145500000);
    assert.equal((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).json.code, "tx-out-of-band");
    assert.ok(!rig.log.includes("T 1"));
    rig.raw.FB = "FB014200000;";
    await waitFor(async () => (await state()).txFreq === 14200000);
    assert.equal((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).status, 200);
    await call("POST", "/api/cmd", { cmd: "ptt", value: false });
  } finally { await end(); }
});
test("after a reconnection there is no TX until the transmit side is read again", async () => {
  const { rig, sockets, call, state, end } = await setup({ extra: { pollMs: 150, txRanges: [{ startHz: 14000000, endHz: 14350000 }] } });
  try {
    rig.raw.ST = "ST1;";
    await waitFor(async () => (await state()).split === true);
    // Right after a side read: the scheduled one is then three polls away.
    const reads = () => rig.log.filter(line => line === "W ST; ;").length;
    const before = reads();
    await waitFor(() => reads() > before);
    for (const s of sockets) s.destroy();
    await waitFor(async () => (await state()).freq === null);
    const replies = [];
    // Ask as fast as possible while the first readings come back.
    await waitFor(async () => { replies.push((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).status); return (await state()).split === true; });
    assert.ok(replies.every(status => status !== 200), replies.join());
    assert.ok(!rig.log.includes("T 1"));
    rig.raw.ST = "ST0;";
    await waitFor(async () => (await state()).split === false);
    assert.equal((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).status, 200, "a radio in simplex transmits again");
    await call("POST", "/api/cmd", { cmd: "ptt", value: false });
  } finally { await end(); }
});
test("a radio that does not answer the side reads is asked rarely and keeps its previous behaviour", async () => {
  const { rig, call, state, end } = await setup({ side: false, extra: { txRanges: [{ startHz: 14000000, endHz: 14350000 }] } });
  try {
    const polls = () => rig.log.filter(line => line === "f").length;
    await waitFor(() => polls() > 30);
    assert.equal(rig.log.filter(line => line === "W VS; ;").length, 2);
    assert.equal((await state()).split, false);
    assert.equal((await call("POST", "/api/cmd", { cmd: "ptt", value: true })).status, 200);
    await call("POST", "/api/cmd", { cmd: "ptt", value: false });
  } finally { await end(); }
});
test("only the exact lines are receive lines", () => {
  const { cat } = findRadio("yaesu-ftx-1");
  for (const line of ["U DUAL_WATCH 1", "W FB; ;", "W MD1; ;", "W FT; ;", "W ST; ;"]) assert.equal(isReceiveLine(line, cat), true, line);
  for (const line of ["W FT1; 0", "W ST1; 0", "W FT; 0", "U DUAL_WATCH 2"]) assert.equal(isReceiveLine(line, cat), false, line);
  assert.deepEqual(parseCaps(["Get functions: DUAL_WATCH", "Set functions: DUAL_WATCH"]).func.DUAL_WATCH, { get: true, set: true });
});

// The console's own functions over stand-in elements; ids and initial `hidden` come from the real page.
function dualConsole() {
  const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8").replace(/\r\n/g, "\n");
  const html = read("remote.html"), ui = read("remote-ui.js");
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) {
      const tag = new RegExp(`<[a-z]+ [^>]*id="${id}"[^>]*>`).exec(html);
      assert.ok(tag, `missing #${id}`);
      const listeners = {};
      elements.set(id, { hidden: / hidden[ >]/.test(tag[0]), disabled: / disabled[ >]/.test(tag[0]), value: "0", textContent: "", style: {}, attrs: {}, classList: { toggle() {} }, addEventListener: (type, fn) => { listeners[type] = fn; }, fire: (type, event) => listeners[type]?.(event), getAttribute(name) { return name === "aria-pressed" ? String(Boolean(this.pressed)) : this.attrs[name]; } });
    }
    return elements.get(id);
  };
  const cut = (start, end) => { const from = ui.indexOf(start); assert.ok(from > 0, start); return ui.slice(from, ui.indexOf(end, from) + end.length); };
  const body = [cut("  const RX_FILTERS", "\n"), cut("  const VFO_OPS", "\n"), cut("  const SUB_CONTROLS", "\n"), cut("  function renderVfo(", "\n  }\n"), cut("  function renderDual(", "\n  }\n"), cut("  function bindLevels(", "\n  }\n")].join("\n");
  const view = { state: null, sliderHold: {}, sliderTimers: {} };
  const sent = [], posted = [], notices = [];
  const stubs = {
    $, view, run: command => sent.push(command), notify: text => notices.push(text), document: { querySelectorAll: () => [] }, LEVEL_KEYS: {}, AGC_CYCLE: [],
    api: async (url, options) => { posted.push([url, options.method, options.body]); },
    setText: (el, text) => { el.textContent = text; }, setAttr: (el, name, value) => { el.attrs[name] = value; },
    setPressed: (el, on) => { el.pressed = on; }, formatHz: hz => String(hz), parseFrequency: text => (Number(text) ? Number(text) * 1e6 : null), refreshControls() {}
  };
  const names = Object.keys(stubs);
  const api = new Function(...names, `${body}\nreturn { renderVfo, renderDual, bindLevels };`)(...names.map(name => stubs[name]));
  api.bindLevels();
  return { $, sent, posted, render: (state, free = true) => { view.state = state; api.renderVfo(state, free); api.renderDual(state, free); } };
}
const dualCaps = { func: { DUAL_WATCH: { get: true, set: true } } };
test("console: the dual receive button follows the capability and sends the exact command", () => {
  const { $, sent, render } = dualConsole();
  assert.equal($("dual").hidden, true, "hidden before any state");
  render({ caps: { func: { NB: { get: true, set: true } } }, funcs: { dual: null } });
  assert.equal($("dual").hidden, true);
  render({ caps: dualCaps, funcs: { dual: false } });
  assert.deepEqual([$("dual").hidden, $("btn-dual").disabled, $("btn-dual").pressed, $("dual-sub").hidden], [false, false, false, true]);
  $("btn-dual").fire("click");
  render({ caps: dualCaps, funcs: { dual: true } });
  assert.equal($("btn-dual").pressed, true);
  $("btn-dual").fire("click");
  assert.deepEqual(sent, [{ cmd: "func", name: "DUAL_WATCH", on: true }, { cmd: "func", name: "DUAL_WATCH", on: false }]);
  render({ caps: dualCaps, funcs: { dual: true }, ptt: true });
  assert.equal($("btn-dual").disabled, true, "not while transmitting");
  render({ caps: dualCaps, funcs: { dual: true } }, false);
  assert.equal($("btn-dual").disabled, true, "not without control");
});
test("console: SUB values are shown and each slider writes its own setting once", async () => {
  const { $, posted, render } = dualConsole();
  const sub = { freq: 145500000, mode: "FM", smeter: { text: "S9", fraction: 0.47 }, af: 64, squelch: 10 };
  render({ caps: dualCaps, funcs: { dual: true }, sub });
  assert.deepEqual([$("dual-sub").hidden, $("sub-freq").textContent, $("sub-mode").textContent, $("sub-smeter").textContent, $("sub-meter").attrs["aria-valuenow"], $("sub-af").value], [false, "145500000 Hz", "FM", "S9", "47", "64"]);
  $("sub-af").value = "100"; $("sub-af").fire("input"); $("sub-af").fire("change");
  $("sub-squelch").value = "20"; $("sub-squelch").fire("change");
  assert.deepEqual(posted, [["api/settings", "POST", '{"id":"cat-AG1","value":100}'], ["api/settings", "POST", '{"id":"cat-SQ1","value":20}']]);
  render({ caps: dualCaps, funcs: { dual: true }, sub: { ...sub, af: null } });
  assert.equal($("sub-af").disabled, true, "an unread value cannot be changed");
});
test("console: every new text is translated", () => {
  const rows = require("../ui-translations.js");
  for (const text of ["Doble escucha", "Receptor SUB", "Señal del receptor SUB", "Volumen SUB", "Silenciador SUB", "El audio remoto es un solo canal: según la radio, SUB puede oírse mezclado con MAIN o no oírse.", "La radio no ha cambiado la doble escucha."]) {
    assert.equal(rows.filter(row => row[0] === text).length, 1, text);
  }
});
test("console: quick access shows what the radio has and sends the exact orders", async () => {
  const { $, sent, render } = dualConsole();
  const caps = { func: { SATMODE: { get: true, set: true } }, vfo: { set: true, sides: false }, split: { set: true, setFreq: true, freq: true }, vfoOps: ["CPY"] };
  render({ caps, funcs: { sat: false }, vfo: "VFOA", split: false });
  assert.deepEqual(["btn-vfo-a", "btn-split", "btn-sat", "btn-vfo-copy", "btn-vfo-swap", "split-tx"].map(id => $(id).hidden), [false, false, false, false, true, true]);
  for (const id of ["btn-vfo-b", "btn-split", "btn-sat", "btn-vfo-copy"]) $(id).fire("click");
  assert.deepEqual(sent, [{ cmd: "vfo", value: "B" }, { cmd: "split", value: true }, { cmd: "func", name: "SATMODE", on: true }, { cmd: "vfoop", value: "CPY" }]);
  render({ caps, funcs: { sat: true }, split: true, txFreq: 435100000 });
  assert.deepEqual([$("split-tx").hidden, $("tx-freq").textContent, $("btn-sat").pressed, $("btn-split").pressed], [false, "435100000 Hz", true, false]);
  $("tx-freq-new").value = "435.2";
  await $("split-tx").fire("submit", { preventDefault() {} });
  assert.deepEqual(sent.at(-1), { cmd: "txfreq", value: 435200000 });
  render({ caps, funcs: { sat: true }, split: true, ptt: true });
  assert.ok(["btn-vfo-a", "btn-split", "btn-sat", "btn-vfo-copy", "btn-tx-freq"].every(id => $(id).disabled), "nothing moves while transmitting");
  render({ caps: { func: {}, vfo: { set: false }, split: { set: false } }, funcs: {} });
  assert.ok(["btn-vfo-a", "btn-vfo-b", "btn-split", "btn-sat"].every(id => $(id).hidden));
});
test("console: every new quick access text is translated", () => {
  const lines = fs.readFileSync(path.join(__dirname, "..", "ui-translations.js"), "utf8").split(/\r?\n/);
  const html = fs.readFileSync(path.join(__dirname, "..", "remote.html"), "utf8").replace(/\r\n/g, "\n");
  const block = html.slice(html.indexOf('id="quick-title"'), html.indexOf('</details>', html.indexOf('id="second"')));
  const texts = [...block.matchAll(/aria-label="([^"]+)"/g)].map(m => m[1]).concat([...block.matchAll(/<(?:p|span|label|summary|h3)[^>]*>([^<]{4,})</g)].map(m => m[1].trim()));
  const known = text => lines.some(line => line.split("|").filter(Boolean).length === 4 && line.startsWith(`${text}|`)) || lines.some(line => line.includes(`["${text}",`));
  assert.deepEqual(texts.filter(text => !known(text)), []);
});

test("the modes of each radio come from its driver, and the FTX-1 only gets the ones it has", () => {
  const { parseCaps, isReceiveLine } = require("../rigctld-client.cjs");
  const { validateCommand } = require("../remote-agent.cjs");
  const { occupiedSpan } = require("../remote-txsafety.cjs");
  assert.deepEqual(parseCaps(["Mfg name: Icom", "Mode list: AM CW USB LSB RTTY FM CWR RTTYR D-STAR"]).modes, ["LSB", "USB", "CW", "CWR", "AM", "FM", "RTTY", "RTTYR", "D-STAR"]);
  assert.deepEqual(parseCaps(["Model name: FTX-1", "Mfg name: Yaesu", "Mode list: AM USB RTTYR FM-D P25 D-STAR NXDN-N PSK"]).modes, ["USB", "AM", "RTTYR", "FM-D", "PSK"]);
  for (const mode of ["D-STAR", "NXDN-VN", "P25", "USB"]) assert.ok(isReceiveLine(`M ${mode} 0`) && !validateCommand({ cmd: "mode", value: mode }).error, mode);
  assert.ok(!isReceiveLine("M D-STAR 0\nT 1") && validateCommand({ cmd: "mode", value: "T 1" }).error);
  assert.deepEqual(occupiedSpan(145_670_000, "D-STAR", 0), { low: 145_663_750, high: 145_676_250 });
});
