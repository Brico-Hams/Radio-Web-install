"use strict";
// Atomic file writes shared by the remote station's private files.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function ignoreErrors(action) {
  try { action(); } catch { /* must not hide an earlier error or undo a published file */ }
}

const RETRY_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const RETRY_BUDGET_MS = 1000;

// On Windows, replacing a file can fail briefly while an antivirus or indexer holds the target; only those codes are
// retried (never EEXIST, which linkSync callers rely on), then the last error is thrown.
function publishWithRetry(publish, tmp, file) {
  let waited = 0;
  let delay = 10;
  for (;;) {
    try {
      return publish(tmp, file);
    } catch (error) {
      if (!RETRY_CODES.has(error?.code) || waited >= RETRY_BUDGET_MS) throw error;
      const step = Math.min(delay, RETRY_BUDGET_MS - waited);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, step);
      waited += step;
      delay *= 2;
    }
  }
}

const renameWithRetry = (fsImpl, tmp, file) => publishWithRetry((from, to) => fsImpl.renameSync(from, to), tmp, file);

// Writes next to the target (0600, fsync) and publishes it with `publish`. Then it tries to remove the temporary file
// and to sync the folder; both are best effort, so a temporary file may remain. Errors before or during publishing are
// always thrown, and nothing is thrown after it.
// Publish with renameSync to replace the target, or with linkSync to fail with EEXIST instead of overwriting it.
function writeAtomic(file, text, publish, fsImpl = fs) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  let result;
  try {
    const fd = fsImpl.openSync(tmp, "wx", 0o600);
    try {
      fsImpl.writeFileSync(fd, text);
      fsImpl.fsyncSync(fd);
    } catch (error) {
      ignoreErrors(() => fsImpl.closeSync(fd));
      throw error;
    }
    fsImpl.closeSync(fd);
    result = publishWithRetry(publish, tmp, file);
  } finally {
    ignoreErrors(() => fsImpl.rmSync(tmp, { force: true }));
  }
  ignoreErrors(() => {
    const folder = fsImpl.openSync(path.dirname(file), "r");
    try {
      fsImpl.fsyncSync(folder);
    } finally {
      fsImpl.closeSync(folder);
    }
  });
  return result;
}

// Publish that fails with EEXIST instead of overwriting; use it with writeAtomic for create-only files.
// Shortcut: on Windows the copy is not atomic, so a crash mid-copy can leave a truncated file that load rejects and that needs manual removal; upgrade when the bundled runtime is Node 24+.
function publishExclusive(fsImpl = fs, platform = process.platform) {
  if (platform !== "win32") return (tmp, file) => fsImpl.linkSync(tmp, file);
  return (tmp, file) => {
    fsImpl.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
    ignoreErrors(() => {
      const fd = fsImpl.openSync(file, "r+");
      try {
        fsImpl.fsyncSync(fd);
      } finally {
        fsImpl.closeSync(fd);
      }
    });
  };
}

module.exports = { writeAtomic, publishWithRetry, renameWithRetry, publishExclusive };
