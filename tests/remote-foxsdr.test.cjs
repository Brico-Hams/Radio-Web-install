"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { createService, prepareSettings, PACKAGE } = require("../remote-foxsdr.cjs");
const { tempDir } = require("./helpers/remote-v2.cjs");

const bytes = Buffer.from("fake installer");
const pack = { ...PACKAGE, size: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));

function setup(t, more = {}) {
  const dir = tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { LOCALAPPDATA: path.join(dir, "local"), APPDATA: path.join(dir, "roaming") };
  const app = path.join(env.LOCALAPPDATA, "Programs", "FoxSDR");
  const calls = [];
  const started = [];
  const run = async (file, args) => {
    calls.push([path.basename(file), args]);
    if (file === "tasklist") return more.tasks ?? '"node.exe","1"\r\n';
    if (file === "reg") { if (more.registry && args[1].startsWith("HKLM")) return `    InstallLocation    REG_SZ    ${more.registry}${path.sep}\r\n`; throw new Error("missing"); }
    if (file === "powershell") return (more.pids?.shift() ?? "") + "\r\n";
    if (file === "taskkill") return "";
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, "foxsdr-slint.exe"), "");
    return "";
  };
  const options = {
    configDir: dir, closePauseMs: 1, env, platform: "win32", pack, run, isFree: async port => port !== 8073,
    fetchImpl: async () => new Response(more.body ?? bytes),
    startProcess: config => { let alive = true; started.push(config); return { alive: () => alive, close: async () => { alive = false; } }; }
  };
  return { dir, env, app, calls, started, options, service: createService(options), settings: path.join(env.APPDATA, "foxsdr", "config.json") };
}

test("one request installs FoxSDR, opens its web on this machine only and starts it; the next agent mounts it alone", async t => {
  const env = setup(t);
  assert.equal((await env.service.state()).service, "off");
  await env.service.enable("ftx-1");
  const state = await env.service.state();
  assert.deepEqual([state.failure, state.phase, state.installed, state.service, state.radio, state.port], [null, null, true, "starting", "ftx-1", 8074]);
  const [, args] = env.calls.find(([name]) => name === "foxsdr-setup.exe");
  assert.ok(args.includes("/CURRENTUSER") && args.includes(`/DIR=${env.app}`));
  assert.deepEqual(read(env.settings), { schemaVersion: 1, telemetryEnabled: false, diagnosticsEnabled: false, webEnabled: true, webBindAddress: "127.0.0.1", webPort: 8074 });
  assert.equal(fs.existsSync(path.join(env.dir, "foxsdr-setup.exe")), false);
  await env.service.close();
  const next = createService(env.options);
  await next.mount();
  assert.equal(env.started.length, 2);
  await next.disable();
  assert.equal((await next.state()).service, "off");
  assert.equal(createService(env.options).config(), null);
});

test("an installer that is not the pinned file never runs", async t => {
  for (const body of ["fake installes", "short", "much longer than the pinned size"]) {
    const env = setup(t, { body });
    await env.service.enable("ftx-1");
    assert.equal((await env.service.state()).failure, "FOXSDR_DIGEST");
    assert.ok(!env.calls.some(([name]) => name === "foxsdr-setup.exe"));
    assert.deepEqual([env.started, env.service.config()], [[], null]);
    assert.equal(fs.existsSync(path.join(env.dir, "foxsdr-setup.exe")), false);
  }
});

test("the owner's FoxSDR settings survive, and an open FoxSDR is not changed behind its back", async t => {
  const env = setup(t);
  fs.mkdirSync(path.dirname(env.settings), { recursive: true });
  const put = value => fs.writeFileSync(env.settings, value);
  put(JSON.stringify({ schemaVersion: 1, centerHz: 98e6, telemetryEnabled: true }));
  await assert.rejects(prepareSettings(env.settings, { running: async () => true }), { code: "FOXSDR_RUNNING" });
  assert.equal(await prepareSettings(env.settings, { running: async () => false, isFree: async () => true }), 8073);
  assert.deepEqual(read(env.settings), { schemaVersion: 1, centerHz: 98e6, telemetryEnabled: true, webEnabled: true, webBindAddress: "127.0.0.1", webPort: 8073 });
  assert.equal(read(`${env.settings}.before-radicodex`).webEnabled, undefined);
  const own = JSON.stringify({ webEnabled: true, webBindAddress: "0.0.0.0", webPort: 9000 });
  put(own);
  assert.equal(await prepareSettings(env.settings, { running: async () => true }), 9000);
  assert.equal(fs.readFileSync(env.settings, "utf8"), own);
  fs.rmSync(env.settings);
  fs.writeFileSync(`${env.settings}.20261120-101500.bak`, own);
  await assert.rejects(prepareSettings(env.settings, { running: async () => false }), { code: "FOXSDR_SETTINGS" });
  assert.equal(fs.existsSync(env.settings), false);
  put("{broken");
  await assert.rejects(prepareSettings(env.settings, { running: async () => false }), { code: "FOXSDR_SETTINGS" });
  assert.equal(fs.readFileSync(env.settings, "utf8"), "{broken");
});

test("a FoxSDR that is already open is used as it is, and one with a password is named", async t => {
  const env = setup(t);
  let code = 200;
  const fox = http.createServer((request, response) => { response.statusCode = code; response.end(JSON.stringify({ running: true, faulted: false, mode: "NFM" })); });
  await new Promise(resolve => fox.listen(0, "127.0.0.1", resolve));
  t.after(() => fox.close());
  fs.writeFileSync(path.join(env.dir, "foxsdr-service.json"), JSON.stringify({ executable: process.execPath, port: fox.address().port, radio: "ftx-1" }));
  const service = createService(env.options);
  await service.mount();
  assert.equal(env.started.length, 0);
  assert.deepEqual([(await service.state()).service, (await service.state()).receiver.mode], ["on", "NFM"]);
  code = 401;
  assert.equal((await service.state()).service, "password");
});

test("Linux and a second request while one is running are refused", async t => {
  const env = setup(t);
  assert.throws(() => createService({ ...env.options, platform: "linux" }).enable("ftx-1"), { code: "FOXSDR_UNSUPPORTED" });
  const first = env.service.enable("ftx-1");
  assert.throws(() => env.service.enable("ftx-1"), { code: "FOXSDR_BUSY" });
  await assert.rejects(env.service.disable(), { code: "FOXSDR_BUSY" });
  await first;
});

test("a FoxSDR in a folder of the owner's choice is used, never replaced", async t => {
  const own = tempDir();
  t.after(() => fs.rmSync(own, { recursive: true, force: true }));
  fs.writeFileSync(path.join(own, "foxsdr-slint.exe"), "");
  const env = setup(t, { registry: own });
  assert.equal((await env.service.state()).installed, true);
  await env.service.enable("IC_7300");
  assert.equal(env.started[0].executable, path.join(own, "foxsdr-slint.exe"));
  assert.ok(!env.calls.some(([name]) => name === "foxsdr-setup.exe"));
});

test("a copy that is running but not installed stops the installer", async t => {
  const env = setup(t, { tasks: '"cascade.exe","7"' });
  await env.service.enable("ftx-1");
  assert.equal((await env.service.state()).failure, "FOXSDR_RUNNING");
  assert.ok(!env.calls.some(([name]) => name === "foxsdr-setup.exe"));
});

test("an open FoxSDR gets no second copy, and every one of its windows is closed", async t => {
  // Seen by mount; then the first-run assistant, the window it opens, and nothing.
  const env = setup(t, { pids: ["11", "11", "22", ""] });
  await env.service.enable("ftx-1");
  assert.deepEqual([env.started.length, (await env.service.state()).service], [0, "starting"]);
  await env.service.disable();
  assert.deepEqual(env.calls.filter(([name]) => name === "taskkill").map(([, args]) => args), [["/PID", "11"], ["/PID", "22"]]);
  assert.equal((await env.service.state()).service, "off");
  const stuck = setup(t, { pids: ["", ...Array(9).fill("33")] });
  await stuck.service.enable("ftx-1");
  await stuck.service.close();
  assert.deepEqual(stuck.calls.filter(([name]) => name === "taskkill").at(-1)[1], ["/PID", "33", "/F"]);
});
