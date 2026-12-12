"use strict";
// Private keys of the desktop client (phase 1, task 7): one P-256 key per agent, never shared between agents.
// Windows: protected with DPAPI for the current user, through powershell.exe with the key on standard input, never in
// the arguments; if DPAPI fails the key is not saved. Linux and macOS: a 0600 file in a 0700 folder; other modes are
// refused rather than repaired.
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { writeAtomic, publishExclusive } = require("./remote-files.cjs");

const AGENT_ID = /^agt_[0-9a-f]{16}$/;
const MESSAGES = Object.freeze({
  AGENT_INVALID: "The agent identifier is not valid",
  KEY_EXISTS: "This agent already has a key",
  KEY_MISSING: "There is no key for this agent",
  KEY_PERMISSIONS: "The key folder or file can be read by other users",
  KEY_DAMAGED: "The stored key is damaged",
  DPAPI_FAILED: "Windows could not protect the key; it was not saved"
});
const keyError = code => Object.assign(new Error(MESSAGES[code]), { code });

// The script is fixed; only the key travels, as base64 on standard input.
const dpapiScript = action => [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Security",
  "$in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
  `$out = [Security.Cryptography.ProtectedData]::${action}($in, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)`,
  "[Console]::Out.Write([Convert]::ToBase64String($out))"
].join("; ");

const defaultSpawn = (command, args, options) => childProcess.spawnSync(command, args, options);

function createKeyStore({ dir, platform = process.platform, spawn = defaultSpawn }) {
  const windows = platform === "win32";
  const cache = new Map();
  const fileOf = agentId => {
    if (typeof agentId !== "string" || !AGENT_ID.test(agentId)) throw keyError("AGENT_INVALID");
    return path.join(dir, `${agentId}.${windows ? "dpapi" : "pem"}`);
  };

  function dpapi(action, bytes) {
    const result = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", dpapiScript(action)], {
      input: bytes.toString("base64"), encoding: "utf8", windowsHide: true, timeout: 30_000
    });
    const text = typeof result?.stdout === "string" ? result.stdout.trim() : "";
    if (result?.error || result?.status !== 0 || !/^[A-Za-z0-9+/]+=*$/.test(text)) throw keyError("DPAPI_FAILED");
    return Buffer.from(text, "base64");
  }

  // Unix only: the folder and the file must be private to this user.
  function checkPrivate(target, wanted) {
    const stat = fs.lstatSync(target);
    if (wanted === "dir" ? !stat.isDirectory() : !stat.isFile()) throw keyError("KEY_PERMISSIONS");
    if ((stat.mode & 0o077) !== 0) throw keyError("KEY_PERMISSIONS");
    if (typeof process.getuid === "function" && stat.uid !== process.getuid()) throw keyError("KEY_PERMISSIONS");
  }

  function folder() {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!windows) checkPrivate(dir, "dir");
  }

  function create(agentId) {
    const file = fileOf(agentId);
    folder();
    if (fs.existsSync(file)) throw keyError("KEY_EXISTS");
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const der = privateKey.export({ type: "pkcs8", format: "der" });
    const bytes = windows ? Buffer.from(dpapi("Protect", der).toString("base64")) : Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }));
    try {
      writeAtomic(file, bytes, publishExclusive());
    } catch (error) {
      if (error?.code === "EEXIST") throw keyError("KEY_EXISTS");
      throw error;
    }
    cache.set(agentId, privateKey);
    return { publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url") };
  }

  function load(agentId) {
    const file = fileOf(agentId);
    if (cache.has(agentId)) return cache.get(agentId);
    let bytes;
    try {
      if (!windows) { checkPrivate(dir, "dir"); checkPrivate(file, "file"); }
      bytes = fs.readFileSync(file);
    } catch (error) {
      if (error?.code === "ENOENT") throw keyError("KEY_MISSING");
      throw error;
    }
    let key;
    try {
      key = windows
        ? crypto.createPrivateKey({ key: dpapi("Unprotect", Buffer.from(bytes.toString("utf8").trim(), "base64")), format: "der", type: "pkcs8" })
        : crypto.createPrivateKey(bytes);
    } catch (error) {
      if (error?.code === "DPAPI_FAILED") throw error;
      throw keyError("KEY_DAMAGED");
    }
    if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw keyError("KEY_DAMAGED");
    cache.set(agentId, key);
    return key;
  }

  return {
    create,
    has: agentId => cache.has(agentId) || fs.existsSync(fileOf(agentId)),
    publicKey: agentId => crypto.createPublicKey(load(agentId)).export({ type: "spki", format: "der" }).toString("base64url"),
    sign: (agentId, message) => crypto.sign("sha256", Buffer.from(message), load(agentId)).toString("base64url"),
    remove(agentId) {
      const file = fileOf(agentId);
      cache.delete(agentId);
      fs.rmSync(file, { force: true });
    }
  };
}

module.exports = { createKeyStore, AGENT_ID, dpapiScript };
