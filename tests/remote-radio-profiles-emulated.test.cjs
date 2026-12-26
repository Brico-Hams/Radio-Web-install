"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const os = require("node:os");
const { EventEmitter } = require("node:events");
const { Duplex } = require("node:stream");
const { createCentral } = require("../remote-central.cjs");
const { initAccessStore } = require("../remote-access.cjs");
const { ensureStable } = require("../remote-tls.cjs");
const { createKeyStore } = require("../remote-client-keys.cjs");
const { createRemoteClient } = require("../remote-client.cjs");
const { pairLink } = require("../remote-admin.cjs");
const { createController, loadStationConfig } = require("../remote-station.cjs");
const { runRadioAgent } = require("../remote-radio-agent.cjs");

function socketPair() {
  const make = peer => new Duplex({
    read() {},
    write(chunk, encoding, done) { peer().push(Buffer.from(chunk)); done(); },
    final(done) { peer().push(null); done(); }
  });
  const a = make(() => b);
  const b = make(() => a);
  for (const socket of [a, b]) {
    socket.setTimeout = () => socket;
    socket.setNoDelay = () => socket;
    socket.remoteAddress = "127.0.0.1";
    socket.localPort = 8789;
    socket.on("error", () => {});
    socket.once("close", () => (socket === a ? b : a).destroy());
  }
  return [a, b];
}

function requestSocket(server) {
  const [client, incoming] = socketPair();
  server.emit("connection", incoming);
  return client;
}

async function until(predicate) {
  for (let i = 0; i < 80; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw Error("El estado de la radio emulada no llego a tiempo.");
}

// The full scenario starts several agents, pairs two clients and writes their logs to disk.
test("perfiles CAT y cliente emparejado controlan radios emuladas sin emitir", { timeout: 90000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-memory-"));
  const outputs = new Map(), children = [];
  let central;
  t.after(async () => {
    await central?.close();
    await Promise.all(children.map(radio => radio.close()));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(dir, "remote-agent.json"), JSON.stringify({ accessMode: "v2", lanInterface: "test" }));
  ensureStable(dir, { create: true, ips: ["127.0.0.1"] });
  initAccessStore({ dir, agentName: "Emulador RadiCodex", station: { name: "Banco", timeZone: "Europe/Madrid", radioId: "hf" } });
  const store = require("../remote-access.cjs").createAccessStore({ dir });
  const stationId = store.data().stations[0].id;
  const controller = createController({ configDir: dir });
  controller.configureAdminRadio({ radioId: "hf", profile: "hamlib-3060", transport: "usb", endpoint: "COM7" }, () => {});
  controller.configureAdminRadio({ radioId: "vhf", profile: "quansheng-uv-k5", transport: "bridge", endpoint: "127.0.0.1:4543" }, () => store.addRadio(stationId, "vhf"));
  controller.configureAdminRadio({ radioId: "qmx", profile: "qrplabs-qmx", transport: "usb", endpoint: "COM8", audioInput: "QMX USB", rtlIqPort: 12345, sdrangelSpectrumPort: 8887, sdrangelRfOffsetHz: 9750000000, sdrppServer: true }, () => store.addRadio(stationId, "qmx"));
  controller.configureAdminRadio({ radioId: "ftx1", profile: "yaesu-ftx-1", transport: "usb", endpoint: "COM9", audioInput: "FTX-1 USB" }, () => store.addRadio(stationId, "ftx1"));
  controller.configureAdminRadio({ radioId: "trusdx", profile: "dl2man-trusdx", transport: "usb", endpoint: "COM10", audioInput: "trusdx audio bridge" }, () => store.addRadio(stationId, "trusdx"));
  controller.configureAdminRadio({ radioId: "md9600", profile: "hamlib-3060", transport: "bridge", endpoint: "127.0.0.1:4544", audioInput: "MD9600 RX" }, () => store.addRadio(stationId, "md9600"));
  const radios = loadStationConfig(dir).radios;
  const launches = new Map();
  const iqConnections = [];
  let spectrum;
  function fork(_, args) {
    const parent = new EventEmitter(), child = new EventEmitter();
    child.send = msg => { queueMicrotask(() => parent.emit("message", msg)); return true; };
    parent.send = msg => { queueMicrotask(() => child.emit("message", msg)); return true; };
    const id = args[args.indexOf("--radio-id")+1];
    let freq = ({ hf: 7074000, ftx1: 14074000, trusdx: 7047500, md9600: 438800000 })[id] ?? 145500000;
    let mode = "USB";
    const seen = [];
    outputs.set(id, seen);
    function socketFactory() {
      const sock = new EventEmitter();
      sock.destroy = () => sock.emit("close");
      sock.write = (line, cb) => {
        line = line.trim();
        seen.push(line);
        let reply = "RPRT -11\n";
        if (line === "f") reply = freq + "\n";
        if (line === "t") reply = "0\n";
        if (id === "qmx" && line === "W VN; ;") reply = "VN1_03_000QMX;\0";
        if (line === "m" && id !== "vhf") reply = mode + "\n2400\n";
        if (line.startsWith("F ")) { freq = Number(line.slice(2)); reply = "RPRT 0\n"; }
        if (line.startsWith("M ") && id === "hf") { mode = line.split(" ")[1]; reply = "RPRT 0\n"; }
        if (line === "T 0") reply = "RPRT 0\n";
        queueMicrotask(() => { if (typeof cb === "function") cb(); sock.emit("data", reply); });
        return true;
      };
      queueMicrotask(() => sock.emit("connect"));
      return sock;
    }
    const radio = runRadioAgent({ argv:args, ipc:child, exit:()=>parent.emit("exit",0),
      findBinary:()=>"rigctld", spawnProcess:(_binary, launchArgs)=>{ launches.set(id, launchArgs); return { on(){}, kill(){} }; },
      extra:{socketFactory,pollMs:80,notify:false, ...(["qmx", "ftx1", "trusdx", "md9600"].includes(id) ? { audioService: { rx: true, subscribe: () => () => {} } } : {})} });
    parent.kill = () => { void radio.agent.close().finally(() => parent.emit("exit",0)); };
    children.push(radio.agent);
    queueMicrotask(() => radio.start().catch(error => parent.emit("error", error)));
    return parent;
  }
  central = createCentral({ configDir:dir, port:0, radios, fork,
    interfaces:()=>({test:[{family:"IPv4",address:"127.0.0.1",cidr:"127.0.0.1/24",internal:true}]}),
    iqConnect: address => {
      assert.equal(address.host, "127.0.0.1");
      const [upstream, receiver] = socketPair();
      iqConnections.push({ port: address.port, receiver });
      queueMicrotask(() => upstream.emit("connect"));
      return upstream;
    },
    spectrumConnect: url => {
      assert.equal(url, "ws://127.0.0.1:8887/");
      const socket = new EventTarget();
      socket.close = () => socket.dispatchEvent(new Event("close"));
      spectrum = socket;
      return socket;
    },
    // The emulated children share the runner's event loop and can be delayed by host load.
    supervisor:{pickFreePort:async()=>49001,releasePtt:async()=>true,hungMs:15000,startupMs:15000} });
  const address = await central.start();
  const agentHttp = http.createServer(central.server.listeners("request")[0]);
  const operator = central.store.addOperator({callsign:"EA5KAO"});
  central.store.setPermission(operator.id,stationId,{listen:true,control:true,radios:["hf","vhf","qmx","ftx1","trusdx","md9600"],controlRadios:["hf","qmx"]});
  const agentId = central.store.data().agentId;
  async function enroll(operatorId, name) {
    const invite = central.auth.createInvite({ operatorId });
    const clientDir = path.join(dir, name);
    const client = createRemoteClient({ dir: clientDir, keys: createKeyStore({ dir: path.join(clientDir, "keys") }),
      allowLoopback: true, connect: async options => {
        assert.equal(options.spki, central.spki);
        return requestSocket(agentHttp);
      } });
    const pending = await client.enroll(pairLink({ address, spki: central.spki, agentId, invite }));
    assert.equal(pending.agentId, agentId);
    central.auth.confirmEnroll(invite.id, pending.number);
    assert.equal((await client.enrollState(agentId)).state, "active");
    return client;
  }
  const client = await enroll(operator.id, "client");
  await until(()=>central.snapshotOf("hf")?.freq===7074000 && central.snapshotOf("vhf")?.freq===145500000);
  const proxy=http.createServer((req,res)=>client.proxy(req,res,{localKey:key=>key==="test"}));
  function call(route,body, via = proxy) {
    return new Promise((resolve,reject)=>{
      const headers={host:"127.0.0.1:8789",origin:"http://127.0.0.1:8789",authorization:"Bearer test"};
      const bytes=body === "" ? Buffer.alloc(0) : body ? Buffer.from(JSON.stringify(body)) : null;
      if(bytes){headers["Content-Type"]="application/json";headers["Content-Length"]=bytes.length;}
      const req=http.request({path:"/remote-client/"+agentId+route,method:body !== undefined ? "POST" : "GET",headers,
        createConnection:()=>requestSocket(via)}, res=>{
        let response="";res.on("data",chunk=>response+=chunk);
        res.on("end",()=>resolve({status:res.statusCode,body:route === "/api/qso.adif" ? response : JSON.parse(response)}));
      });
      req.on("error",reject);req.end(bytes);
    });
  }
  assert.equal((await call("/api/cmd?radio=hf", { data: "x".repeat(20000) })).status, 413);
  const first = await call("/api/state?radio=hf");
  assert.equal(first.status,200,JSON.stringify(first.body));
  assert.equal(first.body.controlAllowed,true);
  assert.equal(first.body.freq,7074000,JSON.stringify(first.body));
  assert.equal((await call("/api/cmd?radio=hf",{cmd:"freq",value:7100000})).status,200);
  assert.equal((await call("/api/cmd?radio=hf",{cmd:"mode",value:"LSB",passband:2400})).status,200);
  assert.equal((await call("/api/state?radio=hf")).body.mode,"LSB");
  assert.equal((await call("/api/cmd?radio=hf",{cmd:"ptt",value:true})).status,403);
  const vhfState = (await call("/api/state?radio=vhf")).body;
  assert.equal(vhfState.freq,145500000);
  assert.equal(vhfState.caps.setMode,false);
  assert.equal(vhfState.controlAllowed,false);
  assert.equal((await call("/api/config?radio=vhf")).body.audio.rx, false);
  const readonlyFtx = await call("/api/ftx?radio=vhf");
  assert.equal(readonlyFtx.status, 200);
  assert.equal(readonlyFtx.body.controlAllowed, false);
  assert.equal((await call("/api/ftx?radio=vhf", { enabled: true })).status, 403);
  assert.equal((await call("/api/ftx?radio=hf", { enabled: "yes" })).status, 400);
  assert.equal((await call("/api/ftx?radio=hf", { enabled: true })).status, 503);
  assert.equal((await call("/api/ftx?radio=hf", { enabled: false })).status, 200);
  assert.equal((await call("/api/cmd?radio=vhf", {cmd:"freq",value:146000000})).status,403);
  assert.equal((await call("/api/state?radio=hf&radio=vhf")).status,400);
  assert.equal((await call("/api/config?radio=qmx")).body.rfSpectrum, "sdrangel");
  assert.equal((await call("/api/spectrum?radio=qmx")).body.frame, null);
  const bins = new ArrayBuffer(44);
  const fft = new DataView(bins);
  fft.setBigInt64(0, 739700000n, true);
  fft.setUint32(24, 2, true);
  fft.setUint32(28, 48000, true);
  fft.setFloat32(36, -90, true);
  fft.setFloat32(40, -42, true);
  spectrum.dispatchEvent(new MessageEvent("message", { data: bins }));
  assert.deepEqual((await call("/api/spectrum?radio=qmx")).body.frame,
    { startHz: 10489676000, endHz: 10489724000, levels: [-90, -42] });
  const disconnectedSpectrum = spectrum;
  disconnectedSpectrum.close();
  assert.equal((await call("/api/spectrum?radio=qmx")).body.frame, null);
  disconnectedSpectrum.dispatchEvent(new MessageEvent("message", { data: bins }));
  assert.equal((await call("/api/spectrum?radio=qmx")).body.frame, null);
  spectrum.dispatchEvent(new MessageEvent("message", { data: bins }));
  assert.equal((await call("/api/spectrum?radio=qmx")).body.frame.startHz, 10489676000);
  assert.equal((await call("/api/spectrum?radio=vhf")).status, 404);
  const listed = (await call("/api/v2/stations")).body.stations[0];
  assert.deepEqual(listed.radioStates.find(radio => radio.id === "qmx").iq, ["rtl0", "sdrpp"]);
  const bridge = await client.startIqBridge(agentId, "qmx", "sdrpp");
  assert.equal(bridge.host, "127.0.0.1");
  assert.ok(bridge.port > 0);
  client.stopIqBridge();
  const iqToken = await client.session(agentId);
  function upgradeIq(mode) {
    const [remote, server] = socketPair();
    central.server.emit("upgrade", {
      url: "/api/iq?radio=qmx&mode=" + mode, method: "GET",
      headers: { authorization: "Bearer " + iqToken, upgrade: "radicodex-iq" }
    }, server, Buffer.alloc(0));
    return remote;
  }
  assert.equal((await call("/api/v2/control/release", "")).status,200);
  const notHolder = upgradeIq("sdrpp");
  await until(() => notHolder.destroyed);
  assert.equal(iqConnections.length, 0, "sdrpp is refused without holding control");
  assert.equal((await call("/api/cmd?radio=qmx", {cmd:"freq",value:central.snapshotOf("qmx").freq})).status,200);
  const rtl = upgradeIq("rtl0");
  const chunks = [];
  rtl.on("data", chunk => chunks.push(chunk));
  const header = Buffer.alloc(12);
  header.write("RTL0");
  iqConnections[0].receiver.write(header.subarray(0, 3));
  iqConnections[0].receiver.write(Buffer.concat([header.subarray(3), Buffer.from([1, 2, 3, 4])]));
  await until(() => Buffer.concat(chunks).includes(Buffer.from([1, 2, 3, 4])));
  assert.equal(iqConnections[0].port, 12345);
  rtl.destroy();
  await new Promise(resolve => setImmediate(resolve));
  const invalidRtl = upgradeIq("rtl0");
  const invalidData = [];
  invalidRtl.on("data", chunk => invalidData.push(chunk));
  iqConnections[1].receiver.write(Buffer.from("HTTPwrong-data"));
  await until(() => invalidRtl.destroyed);
  assert.doesNotMatch(Buffer.concat(invalidData).toString(), /HTTPwrong-data/);
  const sdr = upgradeIq("sdrpp");
  const received = [];
  iqConnections[2].receiver.on("data", chunk => received.push(chunk));
  sdr.write(Buffer.from([4, 3, 2, 1]));
  await until(() => received.length);
  assert.equal(iqConnections[2].port, 5259);
  assert.deepEqual(received[0], Buffer.from([4, 3, 2, 1]));
  const identified = await call("/api/state?radio=qmx");
  assert.equal((await call("/api/config?radio=qmx")).body.audio.rx, true);
  assert.equal((await call("/api/ftx?radio=qmx", { enabled: true, mode: "invalid" })).status, 400);
  const ft4 = await call("/api/ftx?radio=qmx", { enabled: true, mode: "ft4" });
  assert.equal(ft4.body.enabled, true);
  assert.equal(ft4.body.slotSeconds, 7.5);
  const ft2Mode = await call("/api/ftx?radio=qmx", { enabled: true, mode: "ft2" });
  assert.equal(ft2Mode.body.mode, "ft2");
  assert.equal(ft2Mode.body.slotSeconds, 3.75);
  assert.equal((await call("/api/ftx?radio=hf")).body.enabled, false);
  assert.equal((await call("/api/ftx?radio=qmx", { enabled: false })).body.enabled, false);
  assert.equal(identified.body.firmware, "1_03_000QMX", JSON.stringify(outputs.get("qmx")));
  for (const [id, freq, model] of [["ftx1", 14074000, "1051"], ["trusdx", 7047500, "2055"], ["md9600", 438800000, null]]) {
    await until(() => central.snapshotOf(id)?.freq === freq);
    assert.equal((await call("/api/state?radio=" + id)).body.freq, freq);
    assert.equal((await call("/api/config?radio=" + id)).body.audio.rx, true);
    assert.ok(outputs.get(id).includes("t"));
    if (model) assert.equal(launches.get(id)[launches.get(id).indexOf("-m") + 1], model);
    else assert.equal(launches.has(id), false);
  }
  assert.deepEqual((await call("/api/v2/stations")).body.stations[0].radios, ["hf", "vhf", "qmx", "ftx1", "trusdx", "md9600"]);
  assert.equal((await call("/api/v2/control/release", "")).status,200);
  await until(() => sdr.destroyed);
  assert.equal(sdr.destroyed, true, "sdrpp closes when control is released");
  central.store.setPermission(operator.id,stationId,{listen:true,control:true,radios:["hf"]});
  assert.equal((await call("/api/state?radio=vhf")).status,404);
  assert.equal((await call("/api/spectrum?radio=qmx")).status,404);
  await until(() => sdr.destroyed);
  assert.equal((await call("/api/ftx?radio=vhf")).status,404);
  assert.deepEqual((await call("/api/v2/stations")).body.stations[0].radios, ["hf"]);
  assert.equal(central.snapshotOf("vhf").mode,null);
  assert.ok(outputs.get("vhf").includes("t"));
  assert.ok(!outputs.get("vhf").includes("m"));
  assert.ok(outputs.get("hf").includes("F 7100000"));
  const other = central.store.addOperator({ callsign: "EA4XYZ" });
  const otherClient = await enroll(other.id, "other-client");
  const otherProxy = http.createServer((req,res)=>otherClient.proxy(req,res,{localKey:key=>key==="test"}));
  const cw = "/api/cw/memories";
  const initialCw = (await call(cw)).body;
  assert.equal(initialCw.slotUpdates, true);
  assert.equal((await call(cw, { slot: 1, text: "CQ DE {MYCALL}" })).body.memories[0], "CQ DE {MYCALL}");
  assert.equal((await call(cw, { slot: 2, text: "73" })).status, 200);
  assert.equal((await call(cw, { slot: 0, text: "invalid" })).status, 400);
  assert.deepEqual((await call(cw + "?radio=hf")).body.memories.slice(0, 2), ["CQ DE {MYCALL}", "73"]);
  assert.equal((await call(cw, undefined, otherProxy)).body.memories[0], initialCw.memories[0]);
  const adif = "<CALL:6>EA1ABC<QSO_DATE:8>20261209<TIME_ON:6>120000<FREQ:6>7.0475<MODE:4>MFSK<SUBMODE:3>FT4<RST_SENT:3>-10<RST_RCVD:3>-12<EOR>";
  const imported = await call("/api/qso/import", { adif });
  assert.equal(imported.status, 200, JSON.stringify(imported.body));
  assert.equal(imported.body.added, 1);
  const ft2 = adif.replace("FT4", "FT2");
  assert.equal((await call("/api/qso/import", { adif: ft2 })).body.added, 1);
  assert.equal((await call("/api/qso/import", { adif })).body.skipped, 1);
  assert.equal((await call("/api/qso?radio=vhf")).body.total, 2);
  assert.equal((await call("/api/qso", undefined, otherProxy)).body.total, 0);
  const exported = (await call("/api/qso.adif")).body;
  assert.match(exported, /<SUBMODE:3>FT4/);
  assert.match(exported, /<SUBMODE:3>FT2/);
  assert.doesNotMatch((await call("/api/qso.adif", undefined, otherProxy)).body, /EA1ABC/);
  assert.ok(![...outputs.values()].flat().includes("T 1"));
});

test("la consola Android selecciona una de cuatro radios sin exponer la sesión", async () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-ui.js"), "utf8");
  const start = source.indexOf("  let radioId =");
  const end = source.indexOf("  async function api(", start);
  const elements = new Map();
  const radios = ["md9600", "qmx", "ftx1", "g90"];
  let selectedUrl, replacedUrl, change, note, released = false;
  const selector = {
    options: [],
    append(group) { this.options.push(...group.children); },
    addEventListener(event, handler) { assert.equal(event, "change"); change = handler; }
  };
  elements.set("console-radio", selector);
  elements.set("console-radio-picker", { hidden: true });
  const view = {};
  const settingsCopy = { busy: false };
  const ctx = vm.createContext({
    URL, URLSearchParams, desktopProxy: false, sessionFromApp: true, view, settingsCopy,
    location: {
      search: "", href: "https://radicodex.local:8443/#v=2",
      assign(url) { selectedUrl = url; }
    },
    history: { replaceState(_state, _title, url) { replacedUrl = url; } },
    $: id => elements.get(id),
    api: async (route, options) => {
      if (route === "api/v2/control/release") {
        assert.equal(options.method, "POST");
        assert.equal(selectedUrl, undefined);
        released = true;
        return;
      }
      assert.equal(route, "api/v2/stations");
      return { stations: [{ name: "Shack", radios }] };
    },
    notify: text => { note = text; },
    document: {
      createElement: () => ({ children: [], append(option) { this.children.push(option); } })
    }
  });
  vm.runInContext(source.slice(start, end), ctx);
  assert.equal(await vm.runInContext("bindRadioSelector()", ctx), true);
  assert.deepEqual(selector.options.map(option => option.value), radios);
  assert.equal(replacedUrl, "https://radicodex.local:8443/?radio=md9600#v=2");
  assert.equal(vm.runInContext('radioRoute("api/audio")', ctx), "https://radicodex.local:8443/api/audio?radio=md9600");
  selector.value = "qmx";
  view.wantPtt = true;
  change();
  assert.equal(selectedUrl, undefined);
  assert.equal(selector.value, "md9600");
  assert.match(note, /antes de cambiar de radio/);
  view.wantPtt = false;
  settingsCopy.busy = true;
  selector.value = "qmx";
  change();
  assert.equal(selectedUrl, undefined);
  assert.equal(selector.value, "md9600");
  assert.match(note, /copia de ajustes/);
  settingsCopy.busy = false;
  view.state = { operator: "me" };
  selector.value = "qmx";
  await change();
  assert.equal(released, true);
  assert.equal(selectedUrl, "https://radicodex.local:8443/?radio=qmx#v=2");
});
