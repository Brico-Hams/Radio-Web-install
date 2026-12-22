"use strict";
// Compiles the Arduino sketch of the rotor button bridge for the PC and exercises its fail-off rules. No board is used.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.join(__dirname, "..");
const host = path.join(__dirname, "fixtures", "arduino-host");
const sketch = path.join(root, "remote-station/hardware/rotor-interface/firmware/rotor_button_bridge/rotor_button_bridge.ino");
const compiler = spawnSync("g++", ["--version"], { windowsHide: true }).status === 0;

test("the rotor button bridge always fails off", { skip: compiler ? false : "g++ is not installed" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rotor-bridge-"));
  try {
    const binary = path.join(dir, process.platform === "win32" ? "bridge.exe" : "bridge");
    const build = spawnSync("g++", ["-std=c++17", "-Wall", "-Wextra", ...(process.platform === "win32" ? ["-static"] : []), `-DSKETCH="${sketch.replace(/\\/g, "/")}"`, "-I", host,
      path.join(host, "rotor-button-bridge.cpp"), "-o", binary], { encoding: "utf8", windowsHide: true });
    assert.equal(build.status, 0, build.stderr);
    const run = spawnSync(binary, { encoding: "utf8", timeout: 30000, windowsHide: true });
    assert.equal(run.status, 0, run.stdout + run.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
