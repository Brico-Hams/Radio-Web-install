"use strict";
// Desktop and station OTA for Linux, FreeBSD and macOS (Windows MSIX updates through its .appinstaller instead).
// A release carries radicodex-app.tar.gz (the app folder) signed with the RadiCodex OTA key (scripts/sign-release.cjs).
// Verified versions are unpacked under <stateDir>/versions/<tag>; the installed package is never modified. The launcher
// asks chooseApp() which folder to start: a pending version gets MAX_ATTEMPTS starts to stay up for HEALTHY_MS, otherwise it
// is marked bad and the previous one (or the packaged app) starts again.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ASSET = "radicodex-app.tar.gz";
const MAX_ATTEMPTS = 3;
const HEALTHY_MS = 60_000;
const TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

const parts = version => { const m = TAG.exec(version.startsWith("v") ? version : `v${version}`); return m ? m.slice(1).map(Number) : null; };
function newer(a, b) {
  const x = parts(a), y = parts(b);
  if (!x) return false;
  if (!y) return true;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
const appVersion = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version; } catch { return null; } };

function readState(stateDir) {
  const empty = { current: null, previous: null, pending: null, attempts: 0, bad: [] };
  try {
    const stored = JSON.parse(fs.readFileSync(path.join(stateDir, "state.json"), "utf8"));
    return { ...empty, ...stored, bad: Array.isArray(stored.bad) ? stored.bad.filter(tag => TAG.test(tag)) : [] };
  } catch { return empty; }
}
function writeState(stateDir, state) {
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, "state.json");
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}
const versionDir = (stateDir, tag) => path.join(stateDir, "versions", tag);
const usable = (stateDir, state, tag) => typeof tag === "string" && TAG.test(tag) && !state.bad.includes(tag) && appVersion(versionDir(stateDir, tag)) === tag.slice(1);

// Called once per start by the launcher. Returns the app folder to run.
function chooseApp(stateDir, packagedApp) {
  const state = readState(stateDir);
  const packaged = appVersion(packagedApp);
  const better = tag => usable(stateDir, state, tag) && newer(tag, packaged); // a newer reinstalled package wins over older OTA copies
  if (state.pending) {
    if (better(state.pending) && state.attempts < MAX_ATTEMPTS) {
      state.attempts += 1;
      writeState(stateDir, state);
      return versionDir(stateDir, state.pending);
    }
    if (!state.bad.includes(state.pending)) state.bad.push(state.pending);
    state.pending = null;
    state.attempts = 0;
    writeState(stateDir, state);
  }
  return better(state.current) ? versionDir(stateDir, state.current) : packagedApp;
}

// The running app stayed up: a pending version becomes current; only current and previous are kept on disk.
function markHealthy(stateDir, runningVersion) {
  const state = readState(stateDir);
  const tag = `v${runningVersion}`;
  if (state.pending !== tag) return false;
  if (state.current !== tag) state.previous = state.current;
  Object.assign(state, { current: tag, pending: null, attempts: 0 });
  writeState(stateDir, state);
  const keep = new Set([state.current, state.previous]);
  let names = [];
  try { names = fs.readdirSync(path.join(stateDir, "versions")); } catch { /* nothing unpacked yet */ }
  for (const name of names) if (!keep.has(name)) fs.rmSync(path.join(stateDir, "versions", name), { recursive: true, force: true });
  return true;
}

// Downloads and verifies the newest signed release and unpacks it as the pending version. Never touches a running app.
async function stageUpdate({ stateDir, currentVersion, fetchJson, fetchBytes, publicKeyHex, extract = extractTar }) {
  const state = readState(stateDir);
  if (state.pending) return { status: "pending", version: state.pending };
  const result = await require("./remote-ops.cjs").checkForUpdate({
    currentVersion, assetName: ASSET, fetchJson, fetchBytes,
    publicKeyHex: publicKeyHex ?? require("./ota.js").PUBLIC_KEY_HEX, saveDir: path.join(stateDir, "downloads")
  });
  if (result.status !== "downloaded") return result;
  const tag = result.version;
  try {
    if (!TAG.test(tag) || state.bad.includes(tag)) return { status: "rejected", version: tag };
    const target = versionDir(stateDir, tag);
    if (appVersion(target) !== tag.slice(1)) {
      const partial = `${target}.partial`;
      fs.rmSync(partial, { recursive: true, force: true });
      fs.mkdirSync(partial, { recursive: true, mode: 0o700 });
      extract(result.file, partial);
      for (const name of ["server.cjs", "remote-station.cjs", "ota-updater.cjs"]) {
        if (!fs.existsSync(path.join(partial, name))) throw new Error(`falta ${name} en la actualizacion`);
      }
      if (appVersion(partial) !== tag.slice(1)) throw new Error(`la version del paquete no es ${tag}`);
      fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(partial, target);
    }
    writeState(stateDir, { ...readState(stateDir), pending: tag, attempts: 0 });
    return { status: "staged", version: tag };
  } finally {
    fs.rmSync(result.file, { force: true });
  }
}

// GNU tar and bsdtar both refuse absolute and ".." member names. On Windows (tests only) GNU tar from Git would read "C:" as a host.
const TAR = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
function extractTar(file, destination) {
  execFileSync(TAR, ["-xzf", file, "-C", destination], { stdio: "ignore", timeout: 120_000 });
}

const UPDATE_HOSTS = ["api.github.com", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"];
async function fetchFrom(url, kind) {
  const reply = await fetch(url, { headers: { "User-Agent": "RadiCodex-OTA" }, signal: AbortSignal.timeout(120_000), redirect: "follow" });
  if (!UPDATE_HOSTS.includes(new URL(reply.url).hostname)) throw new Error("redireccion a un servidor no permitido");
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
  return kind === "json" ? reply.json() : reply.arrayBuffer();
}

// Runs inside the client server or the headless station when the launcher set RADICODEX_OTA_STATE.
// restart (station only) is called once a version is staged and isIdle() holds; the service manager starts it again.
function startOta({ stateDir, appDir, log, isIdle = () => true, restart = null, firstCheckMs = 120_000, everyMs = 6 * 3_600_000 }) {
  const currentVersion = appVersion(appDir);
  const timers = [];
  timers.push(setTimeout(() => { if (markHealthy(stateDir, currentVersion)) log(`OTA: version ${currentVersion} confirmada.`); }, HEALTHY_MS));
  let busy = false;
  const check = async () => {
    if (busy) return;
    busy = true;
    try {
      const result = await stageUpdate({ stateDir, currentVersion, fetchJson: url => fetchFrom(url, "json"), fetchBytes: url => fetchFrom(url, "bytes") });
      if (result.status === "unsigned") log(`OTA: ${result.version} no tiene una firma valida; no se instala.`);
      if (result.status !== "staged" && result.status !== "pending") return;
      if (!restart) { log(`OTA: ${result.version} lista; se aplicara en el proximo arranque.`); return; }
      while (!isIdle()) await new Promise(resolve => setTimeout(resolve, 30_000));
      log(`OTA: reiniciando para aplicar ${result.version}.`);
      restart();
    } catch (error) {
      log(`OTA: ${error.message}`);
    } finally { busy = false; }
  };
  timers.push(setTimeout(check, firstCheckMs), setInterval(check, everyMs));
  for (const timer of timers) timer.unref?.();
  return { check, stop: () => timers.forEach(clearTimeout) };
}

module.exports = { TAR, ASSET, MAX_ATTEMPTS, chooseApp, markHealthy, stageUpdate, startOta, readState, newer };

// Launcher helper: node ota-updater.cjs choose <stateDir> <packagedAppDir>  ->  prints the app folder to start.
if (require.main === module) {
  const [command, stateDir, packagedApp] = process.argv.slice(2);
  if (command !== "choose" || !stateDir || !packagedApp) { console.error("Uso: ota-updater.cjs choose <estado> <app>"); process.exit(2); }
  try { process.stdout.write(chooseApp(stateDir, packagedApp)); } catch { process.stdout.write(packagedApp); }
}
