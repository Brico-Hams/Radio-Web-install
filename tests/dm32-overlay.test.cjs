"use strict";
// RAD-11: the BricoHams DM-32UV overlay kept as source in firmware/dm32/overlay.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = path.join(__dirname, "..");
const OVERLAY = path.join(ROOT, "firmware/dm32/overlay");
const SOURCE_ZIP = path.join(ROOT, "firmware/dm32/satellite-20261208/BricoHams-DM32UV-satellite-source.zip");
const ZIP_PREFIX = "BricoHams-DM32UV-satellite-source/";
// Overlay files changed on purpose since the 2026-12-08 build (RAD-11); the rest stay byte for byte.
const CHANGED = new Set(["tools/build_dm32_open25.py", "tools/brand_radiofoundry.py", "tools/install_radiofoundry_sstv.py", "tools/install_radiofoundry_snake.py",
  "radiofoundry/brico_sstv.h", "radiofoundry/brico_sstv_capture.c", "radiofoundry/ui_brico_sstv.c"]);

// Entries of a plain zip (stored or deflated, no zip64), read from its central directory.
function zipEntries(file) {
  const buf = fs.readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, "zip end record");
  const count = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50, "central directory entry");
    const method = buf.readUInt16LE(at + 10);
    const packed = buf.readUInt32LE(at + 20);
    const size = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + packed);
    const data = method === 0 ? raw : zlib.inflateRawSync(raw);
    assert.equal(data.length, size, `${name} size`);
    entries.set(name, data);
  }
  return entries;
}

test("overlay matches the published satellite source", () => {
  const entries = zipEntries(SOURCE_ZIP);
  assert.ok(entries.size > 10);
  for (const [name, data] of entries) {
    assert.ok(name.startsWith(ZIP_PREFIX), name);
    const local = path.join(OVERLAY, name.slice(ZIP_PREFIX.length));
    assert.ok(fs.existsSync(local), `missing ${local}`);
    if (CHANGED.has(name.slice(ZIP_PREFIX.length))) continue;
    assert.ok(fs.readFileSync(local).equals(data), `differs: ${name}`);
  }
});

function python() {
  const { spawnSync } = require("node:child_process");
  for (const cmd of ["python3", "python"]) {
    const probe = spawnSync(cmd, ["-I", "-c", "import sys; print(sys.version_info >= (3, 10))"], { encoding: "utf8" });
    if (probe.status === 0 && probe.stdout.trim() === "True") return cmd;
  }
  return null;
}

test("overlay build-option tests pass", t => {
  const { spawnSync } = require("node:child_process");
  const cmd = python();
  if (!cmd) return t.skip("no Python 3.10+");
  const run = spawnSync(cmd, ["-I", "-m", "unittest", "discover", "-s", path.join(OVERLAY, "tests")], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /\nOK\s*$/);
});
