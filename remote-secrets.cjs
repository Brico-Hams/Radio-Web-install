"use strict";
// Secrets the station has to be able to read back (Google client secret, relay secret): sealed with AES-256-GCM under
// one random key per station. On Windows the key file is protected with DPAPI for the current user, so a copy of the
// folder opens nothing. Elsewhere it is a 0600 file, which protects only as much as that file does.
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");
const { dpapiScript, dpapiSpawn } = require("./remote-client-keys.cjs");

// The name predates its other uses: it is kept so that relays already set keep working.
const KEY_FILE = "relay.key";
const PREFIX = "dpapi:";
const argumentsFor = action => ["-NoProfile", "-NonInteractive", "-Command", dpapiScript(action)];
const optionsFor = input => ({ input: input.toString("base64"), encoding: "utf8", windowsHide: true, timeout: 15_000 });
const outputOf = result => {
  const text = typeof result?.stdout === "string" ? result.stdout.trim() : "";
  return !result?.error && result?.status === 0 && /^[A-Za-z0-9+/]+=*$/.test(text) ? Buffer.from(text, "base64") : null;
};

// Shared by every vault of this process: PowerShell takes about a second, and the TX safety timers cannot wait for it
// each time. An entry is valid only while the file still has the same bytes.
const opened = new Map();

function createVault({ dir, platform = process.platform, spawn = dpapiSpawn, spawnSync = childProcess.spawnSync, fsImpl = fs }) {
  const file = path.join(dir, KEY_FILE);
  const windows = platform === "win32";

  // Either the key (or null), or the DPAPI call that is still needed and what to do with its output.
  function next(create, retry) {
    let bytes = null;
    try { bytes = fsImpl.readFileSync(file); } catch (error) { if (error?.code !== "ENOENT" || !create) return { key: null }; }
    const held = bytes && opened.get(file);
    if (held?.bytes.equals(bytes) && (held.ok || !retry)) return held;
    const keep = (key, ok, stored) => { const entry = { bytes: stored, key, ok }; opened.set(file, entry); return entry; };

    if (bytes && bytes.length !== 32) {
      const blob = new RegExp(`^${PREFIX}([A-Za-z0-9+/]+=*)$`).exec(bytes.toString("latin1").trim())?.[1];
      if (!windows || !blob) return { key: null };
      return { action: "Unprotect", input: Buffer.from(blob, "base64"), finish: out => keep(out?.length === 32 ? out : null, out?.length === 32, bytes) };
    }
    const key = bytes ?? crypto.randomBytes(32);
    const store = data => {
      fsImpl.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try { writeAtomic(file, data, bytes ? fsImpl.renameSync : publishExclusive(fsImpl, platform), fsImpl); } catch (error) {
        if (error?.code === "EEXIST") return next(false, retry); // another process was first: its key is the one to use
        throw error;
      }
      return keep(key, true, data);
    };
    if (!windows) return bytes ? { key, ok: true } : store(key);
    return { action: "Protect", input: key, finish: out => {
      try { if (out) return store(Buffer.from(PREFIX + out.toString("base64"))); } catch (error) { if (!bytes) throw error; }
      if (!bytes) return { key: null };
      // A key from an earlier version keeps opening what it sealed, but nothing new is saved under it.
      process.emitWarning("RadiCodex: Windows could not protect the station's key file.", { code: "RADICODEX_SECRETS" });
      return keep(key, false, bytes);
    } };
  }

  function open(create) {
    let step = next(create, false);
    while (step.action) step = step.finish(outputOf(spawnSync("powershell.exe", argumentsFor(step.action), optionsFor(step.input))));
    return step;
  }

  return {
    // Opens or creates the key without blocking. To be awaited before saving a secret; it fails if the key is not protected.
    async ready() {
      let step = next(true, true);
      while (step.action) step = step.finish(outputOf(await spawn("powershell.exe", argumentsFor(step.action), optionsFor(step.input))));
      if (!step.key || !step.ok) throw Object.assign(new Error("The station's secrets cannot be protected"), { code: "SECRETS_UNAVAILABLE", status: 500 });
    },

    seal(purpose, secret) {
      const { key, ok } = open(true);
      if (!key || !ok) throw Object.assign(new Error("The station's secrets cannot be protected"), { code: "SECRETS_UNAVAILABLE", status: 500 });
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(purpose));
      const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
      return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
    },

    // The secret, or null when the seal or the key cannot be opened.
    unseal(purpose, sealed) {
      try {
        const [, iv, tag, body] = sealed.split(".");
        const decipher = crypto.createDecipheriv("aes-256-gcm", open(false).key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
        decipher.setAAD(Buffer.from(purpose));
        decipher.setAuthTag(Buffer.from(tag, "base64url"));
        return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
      } catch {
        return null;
      }
    }
  };
}

module.exports = { createVault, KEY_FILE };
