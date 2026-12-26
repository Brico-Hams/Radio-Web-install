"use strict";
// MSIX entry point (runtime\node.exe runs this file): starts the local server once, hidden, and opens the browser.
// Same behaviour as installers/windows/Start.ps1. The package folder is read-only; the server only reads from it.
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const PORT = 8787;
const URL = `http://127.0.0.1:${PORT}`;
const appDir = path.join(__dirname, "app");
// Server output goes to a log: from the Start menu the launcher's console closes at once and nothing else would show why it failed.
const logFile = path.join(os.homedir(), ".radicodex", "launcher.log");

const listening = () => new Promise(resolve => {
  const socket = net.connect(PORT, "127.0.0.1");
  socket.once("connect", () => { socket.destroy(); resolve(true); });
  socket.once("error", () => resolve(false));
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  if (!(await listening())) {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const log = fs.openSync(logFile, "w");
    spawn(process.execPath, [path.join(appDir, "server.cjs")], { cwd: appDir, detached: true, windowsHide: true, stdio: ["ignore", log, log] }).unref();
    fs.closeSync(log);
    let up = false;
    for (let attempt = 0; attempt < 40 && !up; attempt++) { await wait(250); up = await listening(); }
    if (!up) { console.error(`No se pudo iniciar el servidor local en el puerto ${PORT}. Detalles: ${logFile}`); process.exitCode = 1; return; }
  }
  spawn("explorer.exe", [URL], { detached: true, stdio: "ignore" }).unref();
})();
