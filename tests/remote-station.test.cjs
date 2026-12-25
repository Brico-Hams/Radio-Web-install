const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const net = require("node:net");
const { stationURL } = require("../station-ui.js");
const station = require("../remote-station.cjs");
const { loadCatalog } = require("../remote-catalog.cjs");

const catalog = loadCatalog();

test("Windows lists COM names without claiming model identity when PnP is unavailable", async () => {
  const calls = [];
  const ports = await station.detectPorts({ platform: "win32", catalog, run: async (_command, args) => {
    calls.push(args.at(-1));
    if (calls.length === 1) throw new Error("Access denied");
    return "COM7\r\nCOM20\r\nCOM7\r\ninvalid\r\n";
  } });
  assert.equal(calls.length, 2);
  assert.deepEqual(ports.map(({ port, vid, pid, radios }) => ({ port, vid, pid, radios })), [
    { port: "COM7", vid: null, pid: null, radios: [] }, { port: "COM20", vid: null, pid: null, radios: [] }
  ]);
});

test("local CAT probe accepts rigctld replies and never writes to the radio", async t => {
  const commands = [];
  let pttReply = "0";
  const bridge = net.createServer(socket => {
    socket.setEncoding("utf8");
    socket.on("data", data => {
      const command = data.trim();
      commands.push(command);
      socket.write(({ f: "14074000", m: "USB\n2400", t: pttReply })[command] + "\n");
    });
  });
  await new Promise(resolve => bridge.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => bridge.close(resolve)));
  const controller = station.createController({ catalog, station: { running: false } });
  const { port } = bridge.address();
  await assert.rejects(controller.probeLocalCat(80), { status: 400 });
  assert.deepEqual(await controller.probeLocalCat(port), { frequencyHz: 14074000, mode: "USB", passband: 2400, ptt: false });
  pttReply = "unknown";
  await assert.rejects(controller.probeLocalCat(port), { status: 409 });
  assert.deepEqual(commands, ["f", "m", "t", "f", "m", "t"]);
});

// Part 1: Python remote station portal page (station.html / station-ui.js).

test("station entry validates HTTPS without exposing tokens or accepting paths", () => {
  assert.equal(stationURL("https://station.example.org:8787/"), "https://station.example.org:8787/");
  for (const value of ["http://127.0.0.1:8787", "https://user:token@station", "https://station/api",
    "https://station?token=secret", "https://station#secret", " https://station", "//station"]) {
    assert.throws(() => stationURL(value));
  }
});

test("station entry makes no network/storage calls and invalidates a stale prepared link", () => {
  const nodes = Object.fromEntries(["connect", "host", "status", "open"].map(name => [name, {
    hidden: true, textContent: "", listeners: {},
    addEventListener(event, listener) { this.listeners[event] = listener; },
    removeAttribute(name) { delete this[name]; }
  }]));
  const context = {
    URL,
    document: { getElementById(id) { return nodes[id.replace("station-", "")]; } },
    fetch() { assert.fail("No fetch from the portal"); },
    localStorage: { setItem() { assert.fail("No station data persisted"); } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../station-ui.js"), "utf8"), context);
  context.RadioWorkspace.mountStationUI();
  nodes.host.value = "https://station.example.org:8787";
  nodes.connect.listeners.submit({ preventDefault() {} });
  assert.equal(nodes.open.href, "https://station.example.org:8787/");
  assert.equal(nodes.open.hidden, false);
  nodes.host.listeners.input();
  assert.equal(nodes.open.hidden, true);
  assert.equal(nodes.open.href, undefined);
  nodes.host.value = "https://user:secret@station.example.org";
  nodes.connect.listeners.submit({ preventDefault() {} });
  assert.equal(nodes.open.hidden, true);
  assert.equal(nodes.open.href, undefined);
  assert.match(nodes.status.textContent, /sin credenciales/);
});

test("station pages are served without exposing firmware APIs or opening cross-origin microphone access", async t => {
  const { createServer } = require("../server.cjs");
  const { once } = require("node:events");
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const file of ["station.html", "station-ui.js"]) {
    const response = await fetch(`${base}/${file}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("permissions-policy"), /microphone=\(\)/);
    assert.equal((await fetch(`${base}/${file}`, { method: "POST" })).status, 405);
  }
  const portal = await fetch(`${base}/remote-client.html`);
  assert.match(portal.headers.get("content-security-policy"), /frame-src 'self'/);
  assert.match(portal.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const console = await fetch(`${base}/remote-client/agt_1234567890abcdef/?radio=qmx`);
  assert.equal(console.status, 200);
  assert.match(console.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  assert.match(await console.text(), /remote-ui\.js/);
  const asset = await fetch(`${base}/remote-client/agt_1234567890abcdef/remote-ui.js`);
  assert.match(asset.headers.get("content-security-policy"), /frame-ancestors 'none'/);
});

// Part 2: rigctld remote shack supervisor (remote-station.cjs).
const WINDOWS_PNP = JSON.stringify([
  { Name: "Silicon Labs Dual CP210x USB to UART Bridge: Enhanced COM Port (COM7)", PNPDeviceID: "USB\\VID_10C4&PID_EA70&MI_00\\8&2A1B3C4D&0&0000" },
  { Name: "Silicon Labs Dual CP210x USB to UART Bridge: Standard COM Port (COM8)", PNPDeviceID: "USB\\VID_10C4&PID_EA70&MI_01\\8&2A1B3C4D&0&0001" },
  { Name: "USB Serial Device (COM12)", PNPDeviceID: "USB\\VID_26AA&PID_0030\\5&1234ABCD&0&1" },
  { Name: "Communications Port (COM1)", PNPDeviceID: "ACPI\\PNP0501\\0" }
]);

const BY_ID_LISTING = `total 0
lrwxrwxrwx 1 root root 13 Jan  5 10:00 usb-Silicon_Labs_CP2105_Dual_USB_to_UART_Bridge_Controller_0123-if00-port0 -> ../../ttyUSB0
lrwxrwxrwx 1 root root 13 Jan  5 10:00 usb-Silicon_Labs_CP2105_Dual_USB_to_UART_Bridge_Controller_0123-if01-port0 -> ../../ttyUSB1
lrwxrwxrwx 1 root root 13 Jan  5 10:00 usb-QRP_Labs_QMX_0001-if00 -> ../../ttyACM0
lrwxrwxrwx 1 root root 13 Jan  5 10:00 usb-weird;name-if00 -> ../../ttyUSB9`;

test("valida nombres de puerto y direcciones de red", () => {
  for (const ok of ["COM3", "COM127", "/dev/ttyUSB0", "/dev/ttyACM12", "/dev/serial/by-id/usb-QRP_Labs_QMX_0001-if00"]) assert.ok(station.isValidPort(ok), ok);
  for (const bad of ["COM1234", "COM", "com3", "/dev/ttyS0", "/dev/ttyUSB0; rm -rf /", "../dev/ttyUSB0", "/dev/serial/by-id/../../sda", "-r", "", null, 3]) assert.ok(!station.isValidPort(bad), String(bad));
  assert.ok(station.isValidNetAddress("192.168.1.20:4533"));
  assert.ok(!station.isValidNetAddress("host:0") && !station.isValidNetAddress("host") && !station.isValidNetAddress("a b:1"));
});

test("interpreta la salida PnP de Windows con COM y VID/PID", () => {
  const ports = station.parseWindowsPnp(WINDOWS_PNP);
  assert.deepEqual(ports.map(port => [port.port, port.vid, port.pid, port.iface]), [["COM7", "10C4", "EA70", 0], ["COM8", "10C4", "EA70", 1], ["COM12", "26AA", "0030", null], ["COM1", null, null, null]]);
  assert.deepEqual(station.parseWindowsPnp(""), []);
  assert.deepEqual(station.parseWindowsPnp("no es json"), []);
  assert.equal(station.parseWindowsPnp(JSON.stringify({ Name: "USB Serial (COM4)", PNPDeviceID: "USB\\VID_0483&PID_A34C\\1" }))[0].port, "COM4");
});

test("interpreta /dev/serial/by-id y descarta nombres peligrosos", () => {
  const links = station.parseByIdListing(BY_ID_LISTING);
  assert.deepEqual(links.map(link => [link.tty, link.iface]), [["ttyUSB0", 0], ["ttyUSB1", 1], ["ttyACM0", 0]]);
  assert.ok(links[0].byId.startsWith("/dev/serial/by-id/usb-Silicon_Labs_CP2105"));
  assert.ok(links.every(link => station.isValidPort(link.byId)));
});

test("lee idVendor/idProduct de sysfs sin abrir puertos y marca la interfaz HRI como no CAT", () => {
  const files = { "/sys/devices/usb1/1-1/idVendor": "10c4\n", "/sys/devices/usb1/1-1/idProduct": "ea70\n" };
  const fsImpl = {
    realpathSync: file => {
      if (file === "/sys/class/tty/ttyUSB0/device") return "/sys/devices/usb1/1-1/1-1:1.0/ttyUSB0";
      throw new Error("ENOENT");
    },
    readFileSync: file => { if (file in files) return files[file]; throw new Error("ENOENT"); },
    readdirSync: dir => (dir === "/dev/serial/by-id" ? ["usb-CP2105-if00-port0"] : dir === "/sys/class/tty" ? ["ttyUSB0", "tty0"] : []),
    readlinkSync: () => "../../ttyUSB0"
  };
  assert.deepEqual(station.readSysfsIds("ttyUSB0", fsImpl), { vid: "10C4", pid: "EA70" });
  const ports = station.annotatePorts(station.listLinuxPorts(fsImpl), catalog);
  assert.equal(ports.length, 1);
  assert.ok(ports[0].radios.includes("yaesu-ftx-1"));
  const hri = station.annotatePorts([{ port: "COM9", vid: "26AA", pid: "0030", name: "x", iface: null }], catalog)[0];
  assert.ok(hri.nonCat);
  assert.deepEqual(hri.radios, []);
  assert.equal(station.annotatePorts(station.parseWindowsPnp(WINDOWS_PNP), catalog)[0].preferred, true);
});

test("localiza rigctld en PATH, en Hamlib de Windows y en /usr/bin", () => {
  const exists = set => ({
    statSync: file => { if (set.includes(file)) return { isFile: () => true }; throw new Error("ENOENT"); },
    readdirSync: () => ["hamlib-w64-4.7.2", "Other"]
  });
  assert.equal(station.findHamlibBinary("rigctld", { platform: "linux", env: { PATH: "/opt/x:/usr/local/bin" }, fsImpl: exists(["/usr/local/bin/rigctld"]) }), "/usr/local/bin/rigctld");
  assert.equal(station.findHamlibBinary("rigctld", { platform: "linux", env: { PATH: "" }, fsImpl: exists(["/usr/bin/rigctld"]) }), "/usr/bin/rigctld");
  const win = station.findHamlibBinary("rotctld", { platform: "win32", env: { PATH: "C:\\Windows", ProgramFiles: "C:\\Program Files" }, fsImpl: exists(["C:\\Program Files\\hamlib-w64-4.7.2\\bin\\rotctld.exe"]) });
  assert.equal(win, "C:\\Program Files\\hamlib-w64-4.7.2\\bin\\rotctld.exe");
  assert.equal(station.findHamlibBinary("rigctld", { platform: "linux", env: { PATH: "" }, fsImpl: exists([]) }), null);
  assert.throws(() => station.findHamlibBinary("bash"));
});

test("validateConfig acepta una configuracion correcta y rechaza el resto", () => {
  const ok = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", baud: 38400, listen: "lan", relay: { url: "https://relay.example.org", station: "mi-shack", secret: "abc" } }, catalog);
  assert.equal(ok.link, "usb");
  assert.equal(ok.relay.secret, "abc");
  const bad = [
    {}, { radio: "no-existe", port: "COM7" }, { radio: "yaesu-ftx-1" }, { radio: "yaesu-ftx-1", port: "COM7; calc" },
    { radio: "yaesu-ftx-1", port: "COM7", extra: 1 }, { radio: "yaesu-ftx-1", port: "COM7", baud: "38400" },
    { radio: "yaesu-ftx-1", port: "COM7", listen: "wan" }, { radio: "yaesu-ftx-1", port: "COM7", relay: { url: "http://relay.example.org", station: "mi-shack" } },
    { radio: "yaesu-ftx-1", port: "COM7", relay: { url: "https://relay.example.org", station: "A" } },
    { radio: "yaesu-ftx-1", port: "COM7", rotor: { id: "hygain-dcu-1", port: "/etc/passwd" } },
    { radio: "yaesu-ftx-1", port: "COM7", agentPort: 4532 }, { radio: "yaesu-ftx-1", link: "lan", netAddress: "h:1" }
  ];
  for (const input of bad) assert.throws(() => station.validateConfig(input, catalog), /./, JSON.stringify(input));
  assert.equal(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", tunerKind: "atas" }, catalog).tunerKind, "atas");
  assert.equal(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", tunerKind: "internal" }, catalog).tunerKind, "internal");
  for (const tunerKind of ["manual", "", 1, null]) assert.throws(() => station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", tunerKind }, catalog), /Sintonizador/);
  assert.throws(() => station.validateConfig(JSON.parse('{"radio":"yaesu-ftx-1","port":"COM7","__proto__":{"x":1}}'), catalog));
});

test("buildPlan arma rigctld -m/-r/-s/-t 4532 y rotctld -t 4533 con arrays de argumentos", () => {
  const find = name => `/usr/bin/${name}`;
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "/dev/ttyUSB0", rotor: { id: "hygain-dcu-1", port: "/dev/ttyUSB1" } }, catalog);
  const plan = station.buildPlan(config, { catalog, find });
  assert.equal(plan.rig.command, "/usr/bin/rigctld");
  assert.deepEqual(plan.rig.args.slice(0, 6), ["-m", "1051", "-r", "/dev/ttyUSB0", "-s", "38400"]);
  assert.deepEqual(plan.rig.args.slice(-2), ["-t", "4532"]);
  assert.deepEqual(plan.rotor.args.slice(0, 2), ["-m", "403"]);
  assert.deepEqual(plan.rotor.args.slice(-2), ["-t", "4533"]);
  const qmx = station.buildPlan(station.validateConfig({ radio: "qrplabs-qmx", port: "COM5" }, catalog), { catalog, find });
  assert.ok(qmx.rig.args.includes("--set-conf=dtr_state=OFF,rts_state=OFF"));
  // The FTX-1 can key on DTR or RTS, and Hamlib leaves both "Unset": they must be told to stay off.
  const ftx1 = station.buildPlan(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7" }, catalog), { catalog, find: () => "rigctld" });
  assert.ok(ftx1.rig.args.includes("--set-conf=dtr_state=OFF,rts_state=OFF"));
  assert.equal(station.buildPlan(station.validateConfig({ radio: "dl2man-trusdx", port: "COM5" }, catalog), { catalog, find }).openDelayMs, 1500);
  assert.throws(() => station.buildPlan(config, { catalog, find: () => null }), /rigctld/);
});

test("Icom por LAN usa wfview directamente sin lanzar rigctld", () => {
  const config = station.validateConfig({ radio: "icom-ic-9700", link: "lan", netAddress: "192.168.1.50:4533" }, catalog);
  const plan = station.buildPlan(config, { catalog, find: () => { throw new Error("no debe buscar rigctld"); } });
  assert.equal(plan.rig, null);
  assert.deepEqual(plan.agent, { rigctldHost: "192.168.1.50", rigctldPort: 4533 });
});

function fakeSpawn() {
  const calls = [];
  const spawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.pid = 1000 + calls.length;
    child.killed = [];
    child.kill = signal => { child.killed.push(signal); setImmediate(() => child.emit("exit", null, signal || "SIGTERM")); };
    calls.push({ command, args, options, child });
    return child;
  };
  return { spawn, calls };
}

function fakeAgent() {
  const agents = [];
  const createAgent = options => {
    const agent = {
      options, closed: false, token: "tok", tls: Boolean(options.tls), fingerprint: "ab:cd",
      start: async () => {}, close: async () => { agent.closed = true; },
      snapshot: () => ({ connected: true, relay: { configured: false, connected: false } }), relayLinks: () => null
    };
    agents.push(agent);
    return agent;
  };
  return { createAgent, agents };
}

function fakeCentral() {
  const centrals = [];
  const createCentral = options => {
    const central = {
      options, closed: false, start: async () => {}, close: async () => { central.closed = true; },
      snapshotOf: () => ({ connected: true }), stateOf: () => "rx"
    };
    centrals.push(central);
    return central;
  };
  return { createCentral, centrals };
}

const makeStation = (extra = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "station-"));
  const { spawn, calls } = fakeSpawn();
  const sup = station.createStation({ spawn, findBinary: name => `/usr/bin/${name}`, sleep: async () => {}, configDir: dir, catalog, backoffMinMs: 5, backoffMaxMs: 20, ...extra });
  return { sup, calls, dir };
};

test("first station setup provisions a self-signed identity and config edits keep its pin", () => {
  const { sup, dir } = makeStation();
  const remoteTls = require("../remote-tls.cjs");
  const { X509Certificate } = require("node:crypto");
  try {
    const controller = station.createController({ configDir: dir, catalog, station: sup });
    controller.saveConfig({ radio: "yaesu-ftx-1", port: "COM7" });
    const identity = remoteTls.ensureStable(dir);
    const certificate = new X509Certificate(identity.cert);
    assert.equal(certificate.issuer, certificate.subject);
    assert.ok(certificate.verify(certificate.publicKey));
    controller.saveConfig({ radio: "yaesu-ftx-1", port: "COM8" });
    assert.equal(remoteTls.ensureStable(dir).spki, identity.spki);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("createController passes onStopRequest to the admin server; the desktop controller gets none", async () => {
  const net = require("node:net");
  const bindable = port => new Promise(resolve => { const probe = net.createServer().once("error", () => resolve(false)).listen(port, "127.0.0.1", () => probe.close(() => resolve(true))); });
  // The admin panel listens on agentPort + 1, so both ports must be free (parallel suites grab ports too).
  const freePort = async () => {
    for (;;) {
      const port = await new Promise(resolve => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
      if (port < 65535 && await bindable(port + 1)) return port;
    }
  };
  const get = async (port, route) => (await fetch(`http://127.0.0.1:${port}${route}`)).json();
  for (const withCallback of [true, false]) {
    const { sup, dir } = makeStation();
    const agentPort = (await freePort()) - 1; // The administration server listens on agentPort + 1.
    const stopRequest = () => {};
    const controller = station.createController({ configDir: dir, catalog, station: sup, ...(withCallback ? { onStopRequest: stopRequest } : {}) });
    controller.saveConfig({ radio: "yaesu-ftx-1", port: "COM7", agentPort });
    try {
      const { url } = await controller.adminStart();
      assert.equal((await get(agentPort + 1, "/api/admin/state")).canStopStation, withCallback);
      assert.ok(url.endsWith(`:${agentPort + 1}/`));
    } finally {
      await controller.adminStop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("el supervisor lanza hamlib sin shell, arranca el agente y lo detiene limpiamente", async () => {
  const { createAgent, agents } = fakeAgent();
  const { sup, calls, dir } = makeStation({ createAgent });
  await sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", rotor: { id: "hygain-dcu-1", port: "COM8" } }, catalog));
  assert.deepEqual(calls.map(call => call.command), ["/usr/bin/rigctld", "/usr/bin/rotctld"]);
  for (const call of calls) { assert.ok(Array.isArray(call.args)); assert.equal(call.options.shell, false); }
  assert.equal(agents[0].options.rigctldPort, 4532);
  assert.equal(agents[0].options.host, "127.0.0.1");
  const status = sup.status();
  assert.equal(status.running, true);
  assert.equal(status.rigctld.running, true);
  await assert.rejects(() => sup.start({}), /ya esta en marcha/);
  await sup.stop();
  assert.equal(agents[0].closed, true);
  assert.ok(calls.every(call => call.child.killed.length >= 1));
  assert.equal(sup.status().running, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("si rigctld termina se reinicia con espera y al detener no vuelve", async () => {
  const { createAgent } = fakeAgent();
  const { sup, calls, dir } = makeStation({ createAgent });
  await sup.start(station.validateConfig({ radio: "icom-ic-7300", port: "/dev/ttyUSB0" }, catalog));
  calls[0].child.emit("exit", 1, null);
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(calls.length, 2);
  await sup.stop();
  const total = calls.length;
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(calls.length, total);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("si el agente falla al arrancar se limpian los procesos y se informa el error", async () => {
  const createAgent = () => ({ start: async () => { throw new Error("puerto ocupado"); }, close: async () => {} });
  const { sup, calls, dir } = makeStation({ createAgent });
  await assert.rejects(() => sup.start(station.validateConfig({ radio: "icom-ic-7300", port: "COM3" }, catalog)), /puerto ocupado/);
  assert.equal(sup.status().running, false);
  assert.equal(sup.status().error, "puerto ocupado");
  assert.ok(calls[0].child.killed.length >= 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("la configuracion se guarda con permisos 0600 y sin exponer el secreto", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "station-"));
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", relay: { url: "https://relay.example.org", station: "mi-shack", secret: "s3cret" } }, catalog);
  station.writeStationConfig(dir, config);
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "remote-station.json")).mode & 0o777, 0o600);
  assert.equal(station.loadStationConfig(dir, catalog).relay.secret, "s3cret");
  const redacted = station.redactConfig(config);
  assert.equal(JSON.stringify(redacted).includes("s3cret"), false);
  assert.equal(redacted.relay.hasSecret, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("el PIN de configuracion se bloquea tras cinco fallos y los argumentos headless se validan", () => {
  let now = 0;
  const authorize = station.pinAuthorizer("12345678", () => now);
  assert.equal(authorize({ headers: { "x-setup-pin": "12345678" } }), null);
  for (let i = 0; i < 5; i += 1) assert.equal(authorize({ headers: { "x-setup-pin": "00000000" } }).status, 401);
  assert.equal(authorize({ headers: { "x-setup-pin": "12345678" } }).status, 429);
  now = 61_000;
  assert.equal(authorize({ headers: { "x-setup-pin": "12345678" } }), null);
  assert.match(station.generatePin(), /^\d{8}$/);
  assert.equal(station.parseHeadlessArgs(["--headless"]).setupPort, 8073);
  assert.throws(() => station.parseHeadlessArgs(["--headless", "--evil"]));
});

test("modo multioperador (v2): el supervisor arranca el central sin host, TLS ni rele, rechaza ajustes incompatibles y los enlaces no llevan claves", async () => {
  const { createAgent, agents } = fakeAgent();
  const { createCentral, centrals } = fakeCentral();
  const { sup, calls, dir } = makeStation({ createAgent, createCentral, readAccessMode: () => "v2" });
  await assert.rejects(() => sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7" }, catalog)), /red local/);
  await assert.rejects(() => sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan",
    relay: { url: "https://relay.example", station: "est1", secret: "s".repeat(32) } }, catalog)), /rele/);
  assert.equal(calls.length, 0);
  assert.equal(centrals.length, 0);
  await sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan" }, catalog));
  assert.equal(agents.length, 0, "the single agent is not used in v2");
  const options = centrals[0].options;
  for (const key of ["host", "tls", "relay", "fork", "txPermit"]) assert.equal(Object.hasOwn(options, key), false, key);
  assert.deepEqual(options.radios.map(radio => radio.id), ["yaesu-ftx-1"]);
  centrals[0].spki = "spki-fingerprint";
  centrals[0].server = { address: () => ({ address: "192.168.1.20", port: 8443 }) };
  const links = sup.status().links;
  assert.deepEqual(links, { console: ["https://192.168.1.20:8443/"], android: [], relay: null });
  assert.equal(JSON.stringify(links).includes("tok"), false);
  assert.deepEqual(sup.status().rigctld, { mode: "managed", running: true });
  await sup.stop();
  assert.equal(centrals[0].closed, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("modo actual (legacy): el supervisor sigue pasando host, TLS y rele como antes", async () => {
  const { createAgent, agents } = fakeAgent();
  const { sup, dir } = makeStation({ createAgent, readAccessMode: () => "legacy" });
  await sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan" }, catalog));
  assert.equal(agents[0].options.host, "0.0.0.0");
  assert.equal(agents[0].options.tls, true);
  assert.equal(Object.hasOwn(agents[0].options, "relay"), true);
  await sup.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("v2 buildPlan uses the free ports it is given and never 4532/4533", () => {
  const find = name => `/usr/bin/${name}`;
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "/dev/ttyUSB0", rotor: { id: "hygain-dcu-1", port: "/dev/ttyUSB1" } }, catalog);
  const plan = station.buildPlan(config, { catalog, find, v2: true, rigPort: 41001, rotorPort: 41002 });
  assert.deepEqual(plan.rig.args.slice(-4), ["-T", "127.0.0.1", "-t", "41001"]);
  assert.deepEqual(plan.rotor.args.slice(-4), ["-T", "127.0.0.1", "-t", "41002"]);
  assert.deepEqual(plan.agent, { rigctldHost: "127.0.0.1", rigctldPort: 41001 });
  assert.equal(plan.rotorPort, 41002);
  assert.deepEqual(plan.radios, [{ id: "main", model: 1051, path: "/dev/ttyUSB0", baud: 38400, setConf: "dtr_state=OFF,rts_state=OFF" }]);
  assert.throws(() => station.buildPlan(config, { catalog, find, v2: true }), /puerto/i);
  assert.equal(station.buildPlan(config, { catalog, find }).rig.args.at(-1), "4532");
});

test("v2 config accepts a radios list and rejects bad or duplicated entries", () => {
  const radios = [{ id: "r1", model: 1051, path: "COM7", baud: 38400, setConf: "dtr_state=OFF" }, { id: "r2", model: 3073, path: "COM8" }];
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", radios }, catalog);
  assert.deepEqual(config.radios, [{ id: "r1", model: 1051, path: "COM7", baud: 38400, setConf: "dtr_state=OFF" }, { id: "r2", model: 3073, path: "COM8" }]);
  assert.equal(Object.hasOwn(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7" }, catalog), "radios"), false);
  const plan = station.buildPlan(config, { catalog, find: name => name, v2: true, rigPort: 41001 });
  assert.deepEqual(plan.radios.map(radio => radio.id), ["r1", "r2"]);
  const base = { radio: "yaesu-ftx-1", port: "COM7" };
  for (const bad of [[], "r1", [{ id: "r1", model: 1, path: "COM7" }, { id: "r1", model: 1, path: "COM8" }], [{ id: "a b", model: 1, path: "COM7" }],
    [{ id: "r1", model: "1051", path: "COM7" }], [{ id: "r1", model: 1, path: "COM7; calc" }], [{ id: "r1", model: 1, path: "COM7", extra: 1 }],
    [{ id: "r1", model: 1, path: "COM7", setConf: "a;b" }], [{ id: "r1", model: 1, path: "COM7", baud: 5 }]]) {
    assert.throws(() => station.validateConfig({ ...base, radios: bad }, catalog), /./, JSON.stringify(bad));
  }
});

test("v2 config accepts an external rigctld radio and rejects it mixed with serial fields", () => {
  const base = { radio: "yaesu-ftx-1", port: "COM7" };
  const entry = { id: "md9600", external: "12.32.206.151:4532", audioInput: "usrp:13.32.206.151:32001:12.32.206.151" };
  assert.deepEqual(station.validateConfig({ ...base, radios: [entry] }, catalog).radios, [entry]);
  for (const extra of [{ model: 1 }, { path: "COM7" }, { baud: 38400 }, { setConf: "dtr_state=OFF" }]) {
    assert.throws(() => station.validateConfig({ ...base, radios: [{ ...entry, ...extra }] }, catalog), /rigctld externo no lleva modelo, puerto, velocidad ni ajustes/, JSON.stringify(extra));
  }
  assert.throws(() => station.validateConfig({ ...base, radios: [{ id: "x" }] }, catalog), /./);
  assert.throws(() => station.validateConfig({ ...base, radios: [{ id: "x", external: "8.8.8.8:4532" }] }, catalog), /./);
});

test("v2 station starts the central on free ports and only supervises the rotor's rotctld, legacy radios list is refused", async () => {
  const { createAgent } = fakeAgent();
  const { createCentral, centrals } = fakeCentral();
  const picks = [];
  let next = 41000;
  const pickFreePort = async options => { picks.push(options); next += 1; return next; };
  const { sup, calls, dir } = makeStation({ createAgent, createCentral, readAccessMode: () => "v2", pickFreePort });
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan", rotor: { id: "hygain-dcu-1", port: "COM8" } }, catalog);
  await sup.start(config);
  // Each radio's child starts its own rigctld: the station only spawns rotctld.
  assert.deepEqual(calls.map(call => call.args.at(-1)), ["41002"]);
  assert.equal(centrals[0].options.rotor.port, 41002);
  assert.equal(centrals[0].options.port, config.agentPort);
  assert.deepEqual(centrals[0].options.supervisor.reservedPorts, [config.agentPort, config.agentPort + 1, 41002]);
  assert.ok(picks[0].reserved.includes(config.agentPort) && picks[0].reserved.includes(config.agentPort + 1));
  assert.deepEqual(picks[1].taken, [41001]);
  await sup.stop();
  const legacy = makeStation({ createAgent, readAccessMode: () => "legacy" });
  await assert.rejects(() => legacy.sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", radios: [{ id: "r1", model: 1, path: "COM7" }] }, catalog)), /multioperador/);
  assert.equal(legacy.calls.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(legacy.dir, { recursive: true, force: true });
});

test("v2 refuses radios that no station of remote-access.json lists", async () => {
  const { createAgent } = fakeAgent();
  const { createCentral, centrals } = fakeCentral();
  const { sup, calls, dir } = makeStation({ createAgent, createCentral, readAccessMode: () => "v2" });
  fs.writeFileSync(path.join(dir, "remote-access.json"), JSON.stringify({ stations: [{ id: "s1", radios: ["qrplabs-qmx"] }] }));
  const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan", radios: [{ id: "qrplabs-qmx", model: 1051, path: "COM7" }, { id: "trusdx", model: 3073, path: "COM8" }] }, catalog);
  await assert.rejects(() => sup.start(config), error => error.status === 409 && /trusdx/.test(error.message) && !/qrplabs-qmx/.test(error.message.split(".")[0]));
  assert.equal(centrals.length, 0);
  assert.equal(calls.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("v2 Icom over LAN starts the central with one external radio and spawns no rigctld", async () => {
  const { createAgent, agents } = fakeAgent();
  const { createCentral, centrals } = fakeCentral();
  const { sup, calls, dir } = makeStation({ createAgent, createCentral, readAccessMode: () => "v2" });
  await sup.start(station.validateConfig({ radio: "icom-ic-9700", link: "lan", netAddress: "127.0.0.1:4533", listen: "lan" }, catalog));
  assert.equal(calls.length, 0);
  assert.equal(agents.length, 0);
  assert.deepEqual(centrals[0].options.radios, [{ id: "icom-ic-9700", external: "127.0.0.1:4533", profile: "icom-ic-9700" }]);
  assert.deepEqual(sup.status().rigctld, { mode: "external", running: true, host: "127.0.0.1", port: 4533 });
  await sup.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("v2 radios[].audioInput is validated and reaches the central radios", () => {
  const base = { radio: "yaesu-ftx-1", port: "COM7" };
  const config = station.validateConfig({ ...base, radios: [{ id: "r1", model: 1051, path: "COM7", audioInput: "  USB Audio CODEC " }] }, catalog);
  assert.equal(config.radios[0].audioInput, "USB Audio CODEC");
  const plan = station.buildPlan(config, { catalog, find: name => name, v2: true, rigPort: 41001 });
  assert.equal(plan.radios[0].audioInput, "USB Audio CODEC");
  for (const bad of ['a"b', "a'b", "a\nb", "x".repeat(129), 5]) {
    assert.throws(() => station.validateConfig({ ...base, radios: [{ id: "r1", model: 1051, path: "COM7", audioInput: bad }] }, catalog), /dispositivo de audio/, JSON.stringify(bad));
  }
  const single = station.validateConfig({ ...base, audio: { input: "USB Audio CODEC" } }, catalog);
  assert.equal(single.audio.input, "USB Audio CODEC");
});

test("v2 single radio hands its audio devices to the central radio", async () => {
  const { createAgent } = fakeAgent();
  const { createCentral, centrals } = fakeCentral();
  const { sup, dir } = makeStation({ createAgent, createCentral, readAccessMode: () => "v2" });
  await sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan", audio: { input: "USB Audio CODEC", output: "USB Speakers" } }, catalog));
  assert.equal(centrals[0].options.radios[0].audioInput, "USB Audio CODEC");
  // Without the profile it offers no CW.
  assert.equal(centrals[0].options.radios[0].profile, "yaesu-ftx-1");
  // Without the output the central offers no voice, FT8 or FT4 transmission.
  assert.equal(centrals[0].options.radios[0].audioOutput, "USB Speakers");
  await sup.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("v2 buildPlan gives an Icom over LAN an external radio and keeps refusing FlexRadio", () => {
  const find = () => { throw new Error("must not look for rigctld"); };
  const icom = station.validateConfig({ radio: "icom-ic-9700", link: "lan", netAddress: "192.168.1.30:4533" }, catalog);
  const plan = station.buildPlan(icom, { catalog, find, v2: true, rigPort: 41001 });
  assert.equal(plan.rig, null);
  assert.deepEqual(plan.radios, [{ id: "main", external: "192.168.1.30:4533" }]);
  const flex = station.validateConfig({ radio: "flex-flex-6600", link: "lan", netAddress: "192.168.1.60:4992" }, catalog);
  assert.throws(() => station.buildPlan(flex, { catalog, find: () => "/usr/bin/rigctld", v2: true, rigPort: 41001 }), error => /FlexRadio/.test(error.message) && error.status === 409);
});

test("running remote-station.cjs as the main module exports everything before starting", () => {
  // The headless start requires remote-central.cjs, which requires this file back: exports must exist by then.
  const source = fs.readFileSync(path.join(__dirname, "..", "remote-station.cjs"), "utf8");
  assert.ok(source.lastIndexOf("module.exports = {") < source.indexOf("if (require.main === module)"));
});
test("administrator saves serial and bridged radios and edits an existing registration", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-radio-config-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const controller = station.createController({ configDir: dir, station: { running: true }, catalog });
  station.writeStationConfig(dir, station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", listen: "lan" }, catalog));
  // Existing systems may have recorded the ID only.
  fs.writeFileSync(path.join(dir, "remote-access.json"), JSON.stringify({ stations: [{ radios: ["yaesu-ftx-1", "md9600"] }] }));

  const qmx = { radioId: "qmx", profile: "qrplabs-qmx", transport: "usb", endpoint: "COM5" };
  let registrations = 0;
  const register = () => { registrations++; };
  assert.throws(() => controller.configureAdminRadio({ ...qmx, endpoint: "COM7" }, register), /ya usa/);
  assert.throws(() => controller.configureAdminRadio({ ...qmx, baud: 12345 }, register), /Velocidad/);
  assert.throws(() => controller.configureAdminRadio({ ...qmx, endpoint: "COM5 && whoami" }, register), /Puerto serie/);
  assert.equal(registrations, 0);
  controller.configureAdminRadio(qmx, register);
  assert.equal(registrations, 1);
  controller.configureAdminRadio({
    radioId: "md9600", profile: "hl2-hermes-lite-2", transport: "bridge",
    endpoint: "192.168.3.8:4532", audioInput: "USB Audio CODEC"
  }, () => {});
  const config = station.loadStationConfig(dir, catalog);
  assert.equal(config.listen, "lan");
  assert.deepEqual(config.radios.map(radio => radio.id), ["yaesu-ftx-1", "qmx", "md9600"]);
  assert.deepEqual(config.radios[1], {
    id: "qmx", profile: "qrplabs-qmx", model: 2057, path: "COM5", baud: 38400, setConf: "dtr_state=OFF,rts_state=OFF"
  });
  assert.equal(config.radios[2].external, "192.168.3.8:4532");
  assert.equal(config.radios[2].audioInput, "USB Audio CODEC");
  assert.deepEqual(controller.adminRadioConfig().connections, config.radios);
  assert.deepEqual(controller.configureAdminRadio({ ...qmx, endpoint: "COM6" }, () => {}), { changed: true });
  assert.deepEqual(controller.configureAdminRadio({ ...qmx, endpoint: "COM6" }, () => {}), { changed: false }, "the same connection again");
  assert.equal(station.loadStationConfig(dir, catalog).radios[1].path, "COM6");
  assert.throws(() => controller.configureAdminRadio({ ...qmx, endpoint: "COM9" }, () => {
    throw Error("cannot register");
  }), /cannot register/);
  assert.equal(station.loadStationConfig(dir, catalog).radios[1].path, "COM6");
});

test("administrator edits keep the audio output chosen in the setup page", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-radio-output-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const controller = station.createController({ configDir: dir, station: { running: true }, catalog });
  station.writeStationConfig(dir, station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", audio: { input: "USB Mic", output: "USB Speakers" } }, catalog));
  // The administration page has no output field, so its request never carries one.
  controller.configureAdminRadio({ radioId: "yaesu-ftx-1", profile: "yaesu-ftx-1", transport: "usb", endpoint: "COM8", audioInput: "USB Mic" }, () => {});
  const [radio] = station.loadStationConfig(dir, catalog).radios;
  assert.equal(radio.path, "COM8");
  assert.equal(radio.audioOutput, "USB Speakers");
});

test("status answers while the agent is still starting", async () => {
  let release;
  const { createAgent } = fakeAgent();
  const slow = options => { const agent = createAgent(options); const start = agent.start.bind(agent); agent.start = () => new Promise(resolve => { release = resolve; }).then(start); return agent; };
  const { sup, dir } = makeStation({ createAgent: slow });
  const started = sup.start(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7" }, catalog));
  while (!release) await new Promise(resolve => setImmediate(resolve));
  assert.equal(sup.status().starting, true);
  release();
  await started;
  assert.equal(sup.status().agent.running, true);
  await sup.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("TH-D75 uses installed WSJT-X rigctld while other radios keep standard Hamlib", () => {
  const options = { platform: "win32", env: { PATH: "C:\\Hamlib\\bin", RADICODEX_WSJTX_BIN: "D:\\WSJT-X\\bin" },
    fsImpl: {
      readdirSync: () => [],
      statSync: file => ({ isFile: () => ["D:\\WSJT-X\\bin\\rigctld-wsjtx.exe", "C:\\Hamlib\\bin\\rigctld.exe"].includes(file) })
    } };
  assert.equal(station.findHamlibBinary("rigctld", { ...options, model: 2059 }), "D:\\WSJT-X\\bin\\rigctld-wsjtx.exe");
  assert.equal(station.findHamlibBinary("rigctld", { ...options, model: 1020 }), "C:\\Hamlib\\bin\\rigctld.exe");
});

test("the WSJT-X rigctld search never uses a hard-coded directory, only RADICODEX_WSJTX_BIN or %ProgramFiles%", () => {
  const seen = [];
  const fsImpl = { readdirSync: () => [], statSync: file => { seen.push(file); return { isFile: () => file === "E:\\PF\\wsjtx\\bin\\rigctld-wsjtx.exe" }; } };
  assert.equal(station.findHamlibBinary("rigctld", { platform: "win32", env: { ProgramFiles: "E:\\PF" }, fsImpl, model: 2059 }), "E:\\PF\\wsjtx\\bin\\rigctld-wsjtx.exe");
  seen.length = 0;
  assert.equal(station.findHamlibBinary("rigctld", { platform: "win32", env: {}, fsImpl, model: 2059 }), null);
  assert.ok(seen.every(file => !/HamRadio/i.test(file)), seen.join(","));
});

test("WSJT-X rigctld is a fallback for installed radios without standalone Hamlib", () => {
  const options = { platform: "win32", env: { RADICODEX_WSJTX_BIN: "D:\\WSJT-X\\bin" },
    fsImpl: {
      readdirSync: () => [],
      statSync: file => ({ isFile: () => file === "D:\\WSJT-X\\bin\\rigctld-wsjtx.exe" })
    } };
  for (const model of [1051, 2040, 2055, 2057]) {
    assert.equal(station.findHamlibBinary("rigctld", { ...options, model }), "D:\\WSJT-X\\bin\\rigctld-wsjtx.exe");
  }
  assert.equal(station.findHamlibBinary("rotctld", options), null);
});

test("every inventory profile has a valid configuration or an explicit unsupported transport", () => {
  const { adminProfiles, findStationRadio } = require("../remote-hamlib-inventory.cjs");
  const profiles = adminProfiles(catalog);
  assert.ok(profiles.length >= 300);
  assert.equal(new Set(profiles.map(item => item.id)).size, profiles.length);
  for (const profile of profiles) {
    const radio = findStationRadio(profile.id, catalog);
    const base = { radio: "yaesu-ftx-1", port: "COM7" };
    const external = { ...base, radios: [{ id: "radio1", profile: radio.id, external: "192.168.3.8:4532" }] };
    if (profile.bridge) assert.equal(station.validateConfig(external, catalog).radios[0].profile, profile.id);
    else assert.throws(() => station.validateConfig(external, catalog), /Perfil de radio/);
    if (profile.usb) {
      const serial = { id: "radio1", model: radio.hamlibModel, profile: profile.id, path: "COM12" };
      const config = station.validateConfig({ radio: profile.id, link: "usb", port: "COM12", radios: [serial] }, catalog);
      const plan = station.buildPlan(config, { catalog, v2: true, rigPort: 48123, find: () => "rigctld" });
      assert.deepEqual(plan.radios, [serial]);
    }
  }
});

test("legacy rotor ids resolve to their profile and rotctld args are built from a profile", () => {
  const find = name => `/usr/bin/${name}`;
  for (const [legacy, profile, model, baud] of [["hygain-dcu-1", "hamlib-403-dcu-1-dcu-1x", 403, 4800], ["greenheron-rt-21", "hamlib-405-rt-21", 405, 4800], ["hygain-dcu2-dcu3-yrc1", "hamlib-406-dcu2-dcu3-yrc-1", 406, 9600]]) {
    const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", rotor: { id: legacy, port: "COM8" } }, catalog);
    assert.equal(config.rotor.id, legacy);
    const plan = station.buildPlan(config, { catalog, find });
    assert.deepEqual(plan.rotor.args.slice(0, 6), ["-m", String(model), "-r", "COM8", "-s", String(baud)]);
    const direct = station.buildPlan(station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", rotor: { id: profile, port: "COM8" } }, catalog), { catalog, find });
    assert.deepEqual(direct.rotor.args, plan.rotor.args);
  }
  const { findRotorProfile } = require("../remote-catalog.cjs");
  assert.deepEqual(station.rotctldArgs({ profile: findRotorProfile("hamlib-405-rt-21"), path: "COM8", port: 4540 }), ["-m", "405", "-r", "COM8", "-s", "4800", "-T", "127.0.0.1", "-t", "4540"]);
});

test("a rotor profile with only documented evidence never enables motion", () => {
  for (const id of ["hygain-dcu-1", "owner-yaesu-g450-ars-usb"]) {
    const config = station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", rotor: { id, port: "COM8", motion: true } }, catalog);
    assert.equal(config.rotor.motion, false, id);
    assert.equal(station.rotorAgentConfig({ id, port: "COM8", motion: true }, catalog).motionEnabled, false, id);
  }
  assert.throws(() => station.validateConfig({ radio: "yaesu-ftx-1", port: "COM7", rotor: { id: "hamlib-3-pstrotator", port: "COM8" } }, catalog), /puerto serie/);
});
