"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { writeAtomic, publishExclusive } = require("../remote-files.cjs");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "remote-files-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, file: path.join(dir, "target.json") };
}

function failing(codes) {
  const state = { attempts: 0 };
  const publish = (tmp, file) => {
    state.attempts += 1;
    const code = codes[Math.min(state.attempts - 1, codes.length - 1)];
    if (code) throw Object.assign(new Error(code), { code });
    fs.renameSync(tmp, file);
  };
  return { state, publish };
}

const leftovers = dir => fs.readdirSync(dir).filter(name => name.endsWith(".tmp"));

test("writeAtomic retries a publish that fails twice with EPERM", t => {
  const { dir, file } = fixture(t);
  const { state, publish } = failing(["EPERM", "EPERM", null]);
  writeAtomic(file, "ok", publish);
  assert.equal(state.attempts, 3);
  assert.equal(fs.readFileSync(file, "utf8"), "ok");
  assert.deepEqual(leftovers(dir), []);
});

test("writeAtomic gives up after bounded attempts on a permanent EBUSY", t => {
  const { dir, file } = fixture(t);
  const { state, publish } = failing(["EBUSY"]);
  const started = Date.now();
  assert.throws(() => writeAtomic(file, "ok", publish), { code: "EBUSY" });
  assert.ok(state.attempts > 1 && state.attempts < 20, `attempts ${state.attempts}`);
  assert.ok(Date.now() - started < 3000);
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(leftovers(dir), []);
});

for (const code of ["EEXIST", "ENOENT"]) {
  test(`writeAtomic throws ${code} immediately without retrying`, t => {
    const { dir, file } = fixture(t);
    const { state, publish } = failing([code]);
    assert.throws(() => writeAtomic(file, "ok", publish), { code });
    assert.equal(state.attempts, 1);
    assert.deepEqual(leftovers(dir), []);
  });
}

test("publishExclusive on win32 copies, and a second publish throws EEXIST", t => {
  const { dir, file } = fixture(t);
  const calls = [];
  const fsImpl = { ...fs, copyFileSync: (...args) => { calls.push(args[2]); return fs.copyFileSync(...args); } };
  writeAtomic(file, "first", publishExclusive(fsImpl, "win32"), fsImpl);
  assert.deepEqual(calls, [fs.constants.COPYFILE_EXCL]);
  assert.equal(fs.readFileSync(file, "utf8"), "first");
  assert.throws(() => writeAtomic(file, "second", publishExclusive(fsImpl, "win32"), fsImpl), { code: "EEXIST" });
  assert.equal(fs.readFileSync(file, "utf8"), "first");
  assert.deepEqual(leftovers(dir), []);
});

test("publishExclusive elsewhere uses linkSync and propagates EEXIST", t => {
  const { dir, file } = fixture(t);
  const calls = [];
  const fsImpl = {
    ...fs,
    linkSync: (from, to) => { calls.push(to); return fs.linkSync(from, to); },
    copyFileSync: () => { throw new Error("copy must not be used"); }
  };
  writeAtomic(file, "first", publishExclusive(fsImpl, "linux"), fsImpl);
  assert.deepEqual(calls, [file]);
  assert.throws(() => writeAtomic(file, "second", publishExclusive(fsImpl, "linux"), fsImpl), { code: "EEXIST" });
  assert.equal(calls.length, 2);
  assert.equal(fs.readFileSync(file, "utf8"), "first");
  assert.deepEqual(leftovers(dir), []);
});