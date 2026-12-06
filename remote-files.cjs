"use strict";
// Atomic file writes shared by the remote station's private files.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function ignoreErrors(action) {
  try { action(); } catch { /* must not hide an earlier error or undo a published file */ }
}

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
    result = publish(tmp, file);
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

module.exports = { writeAtomic };
