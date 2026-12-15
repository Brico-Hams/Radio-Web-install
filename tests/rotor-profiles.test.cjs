const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadRotorProfiles, validateRotorProfile, findRotorProfile, rotorMotionAllowed, findRotor } = require("../remote-catalog.cjs");

const { profiles } = loadRotorProfiles();
const listText = fs.readFileSync(path.join(__dirname, "..", "docs", "rotors", "hamlib-4.7.2-rotctld-list.txt"), "utf8");
const listed = listText.split(/\r?\n/).slice(1).filter(Boolean).map(line => {
  const [, num, status] = line.match(/^\s*(\d+)\s.*\s(Stable|Untested|Beta|Alpha)\s+ROT_MODEL_/);
  return { num: Number(num), status };
});
const EXCLUDED = new Set([1, 2]);

test("every Hamlib rotctld model has exactly one generic profile with its hamlibModel", () => {
  assert.ok(listed.length > 50);
  for (const { num, status } of listed) {
    const generic = profiles.filter(profile => profile.id.startsWith(`hamlib-${num}-`));
    if (EXCLUDED.has(num)) { assert.equal(generic.length, 0, `modelo ${num}`); continue; }
    assert.equal(generic.length, 1, `modelo ${num}`);
    assert.equal(generic[0].hamlibModel, num);
    assert.equal(generic[0].hamlibStatus, status);
    assert.equal(generic[0].evidence, "documented");
  }
  for (const profile of profiles.filter(item => item.id.startsWith("hamlib-"))) assert.ok(listed.some(item => item.num === profile.hamlibModel), profile.id);
  assert.equal(profiles.filter(item => item.kind === "software").map(item => item.hamlibModel).sort((a, b) => a - b).join(), "3,4");
  for (const profile of profiles.filter(item => item.kind === "software")) assert.equal(profile.serial, null);
});

test("no profile without sensor allows goto or park", () => {
  for (const profile of profiles.filter(item => item.sensor === "none")) assert.ok(!profile.capabilities.goto && !profile.capabilities.park, profile.id);
  const base = { ...findRotorProfile("hamlib-601-gs-232a") };
  assert.throws(() => validateRotorProfile({ ...base, sensor: "none" }, "x"), /sensor none/);
  assert.doesNotThrow(() => validateRotorProfile({ ...base, sensor: "none", capabilities: { goto: false, stop: true, park: false, position: false } }, "x"));
});

test("evidence is one of documented|bench|validated and validated needs a benchRecord", () => {
  for (const profile of profiles) {
    assert.ok(["documented", "bench", "validated"].includes(profile.evidence), profile.id);
    if (profile.evidence === "validated") assert.ok(profile.benchRecord, profile.id);
  }
  const base = findRotorProfile("hamlib-601-gs-232a");
  assert.throws(() => validateRotorProfile({ ...base, evidence: "validated" }, "x"), /benchRecord/);
  assert.doesNotThrow(() => validateRotorProfile({ ...base, evidence: "validated", benchRecord: "docs/bench/gs232a.md" }, "x"));
  assert.throws(() => validateRotorProfile({ ...base, evidence: "tested" }, "x"), /evidence/);
});

test("owner rotors default to motion disabled and keep unknowns explicit", () => {
  const owners = profiles.filter(item => item.kind === "owner");
  assert.deepEqual(owners.map(item => item.model).sort(), ["G-250", "G-450", "HAM IV", "KR-500A"]);
  for (const profile of owners) {
    assert.equal(profile.motionDefault, false, profile.id);
    assert.equal(rotorMotionAllowed(profile), false, profile.id);
    assert.equal(profile.evidence, "documented", profile.id);
    assert.equal(profile.sensor, "pot", profile.id);
    assert.equal(profile.drive, "unknown", profile.id);
    assert.ok(profile.pending.length >= 2, profile.id);
    assert.deepEqual(profile.ranges, { azMin: null, azMax: null, elMin: null, elMax: null, overlapDeg: null }, profile.id);
  }
  const g450 = owners.find(item => item.model === "G-450");
  assert.equal(g450.variantConfirmed, false);
  assert.equal(owners.find(item => item.model === "KR-500A").axes, "el");
  assert.equal(rotorMotionAllowed({ evidence: "bench" }), true);
});

test("controller profiles from the spec exist and every profile is valid with a unique id", () => {
  const ids = new Set(profiles.map(item => item.id));
  assert.equal(ids.size, profiles.length);
  for (const id of ["ctl-k3ng-gs232a", "ctl-k3ng-gs232b", "ctl-k3ng-easycomm", "ctl-ea4tx-ars-usb", "ctl-ea4tx-ars-usb-ae", "ctl-yaesu-gs232a", "ctl-yaesu-gs232b", "ctl-df9gr-erc",
    "ctl-alfaspid-rot1prog", "ctl-alfaspid-rot2prog", "ctl-prosistel-d", "ctl-greenheron-rt-21", "ctl-hygain-dcu-1", "ctl-hygain-dcu-2-3", "ctl-m2-orion", "ctl-idiom-rotor-ez", "diy-f4diw-esp32"]) {
    assert.ok(ids.has(id), id);
  }
  assert.equal(findRotorProfile("diy-f4diw-esp32").protocol, "easycomm2");
  assert.equal(findRotorProfile("diy-f4diw-esp32").kind, "diy");
  for (const profile of profiles) validateRotorProfile(profile, profile.id);
});

test("legacy rotor ids still resolve to a profile", () => {
  assert.equal(findRotor("hygain-dcu-1").hamlibModel, 403);
  assert.equal(findRotor("greenheron-rt-21").protocol, "rt21");
  assert.equal(findRotor("hygain-dcu2-dcu3-yrc1").serial.baud, 9600);
  assert.equal(findRotor("no-existe"), null);
});
