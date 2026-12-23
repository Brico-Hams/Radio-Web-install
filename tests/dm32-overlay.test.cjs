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
const CHANGED = new Set(["README.md", "codeplugs/BricoHams-DM32-Espana.yaml", "tools/build_dm32_open25.py", "tools/brand_radiofoundry.py", "tools/install_radiofoundry_sstv.py", "tools/install_radiofoundry_snake.py", "tools/install_radiofoundry_apps.py",
  "radiofoundry/brico_sstv.h", "radiofoundry/brico_sstv_capture.c", "radiofoundry/ui_brico_sstv.c", "radiofoundry/ui_snake.c", "radiofoundry/ui_brico_extra.c"]);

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

// Repeaters are there to be worked; the air band and PMR446 (not for this radio) stay receive only.
test("Spain codeplug: TX on 2 m and 70 cm only", () => {
  const text = fs.readFileSync(path.join(OVERLAY, "codeplugs/BricoHams-DM32-Espana.yaml"), "utf8");
  assert.equal(text, fs.readFileSync(path.join(ROOT, "data/dm32/BricoHams-DM32-Espana.yaml"), "utf8"));
  const channels = [...text.matchAll(/^  - (?:fm|dmr): (\{"id": "ch.*\})\r?$/gm)].map(m => JSON.parse(m[1]));
  assert.equal(channels.length, 363);
  for (const c of channels) {
    const tx = parseFloat(c.txFrequency);
    assert.equal(c.rxOnly, !((tx >= 144 && tx <= 146) || (tx >= 430 && tx <= 440)), c.name);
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

// Every DM-32 package published since RAD-11 (all but the 2026-12-08 satellite one): beta, no D-STAR, no AMBE codec,
// its SHA256SUMS true, the overlay's source alongside
test("published DM-32 packages", () => {
  const crypto = require("node:crypto");
  const dirs = fs.readdirSync(path.join(ROOT, "firmware/dm32"), { withFileTypes: true })
    .filter(d => d.isDirectory() && /-\d{8}$/.test(d.name) && d.name !== "satellite-20261208").map(d => d.name);
  assert.ok(dirs.length >= 1, "a RAD-11 package");
  for (const dir of dirs) {
    const at = path.join(ROOT, "firmware/dm32", dir);
    const info = fs.readFileSync(path.join(at, "build-info.txt"), "utf8");
    for (const line of ["Publishable: yes", "D-STAR: no", "Status: beta, not tested on a radio", "OOK remote: no"])
      assert.ok(info.includes(line), `${dir}: ${line}`);
    const files = fs.readdirSync(at);
    assert.ok(!files.some(f => /codec|local-dstar|ambe/i.test(f)), `${dir}: ${files}`);
    assert.ok(files.some(f => /^BricoHams-DM32UV-.*\.bin$/.test(f)) && files.some(f => /-source\.zip$/.test(f) && zipEntries(path.join(at, f)).size > 10), dir);
    const sums = fs.readFileSync(path.join(at, "SHA256SUMS"), "utf8").trim().split("\n");
    assert.ok(sums.length >= 3, dir);
    for (const line of sums) {
      const [hash, name] = line.trim().split(/\s+/);
      const data = fs.readFileSync(path.join(at, name));
      assert.equal(crypto.createHash("sha256").update(data).digest("hex"), hash, `${dir}/${name}`);
    }
  }
});
