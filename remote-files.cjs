"use strict";
// Atomic file writes shared by the remote station's private files.
const crypto = require("node:crypto");
const fs = require("node:fs");

// Writes next to the target (0600, fsync) and publishes it with `publish`; the temporary file never survives.
// Publish with renameSync to replace the target, or with linkSync to fail with EEXIST instead of overwriting it.
function writeAtomic(file, text, publish, fsImpl = fs) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    const fd = fsImpl.openSync(tmp, "wx", 0o600);
    try {
      fsImpl.writeFileSync(fd, text);
      fsImpl.fsyncSync(fd);
    } finally {
      fsImpl.closeSync(fd);
    }
    return publish(tmp, file);
  } finally {
    fsImpl.rmSync(tmp, { force: true });
  }
}

module.exports = { writeAtomic };
