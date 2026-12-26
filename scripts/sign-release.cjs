#!/usr/bin/env node
// Signs a release folder for desktop/station OTA (ota-updater.cjs) with the RadiCodex OTA key:
//   node scripts/sign-release.cjs --dir dist/installers   (env RADICODEX_OTA_PRIVATE_KEY holding the PEM, or --key-file <pem>)
// Writes <file>.sig for every file, SHA256SUMS (sorted, LF) and SHA256SUMS.sig, in the format firmware-signature.js verifies.
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { insideRepo } = require("./sign-firmware.cjs");

function signRelease(dir, privateKey) {
  const names = fs.readdirSync(dir).filter(name => !name.endsWith(".sig") && name !== "SHA256SUMS" && fs.statSync(path.join(dir, name)).isFile()).sort();
  if (names.length === 0) throw new Error(`Nothing to sign in ${dir}`);
  const lines = names.map(name => {
    const bytes = fs.readFileSync(path.join(dir, name));
    fs.writeFileSync(path.join(dir, `${name}.sig`), crypto.sign(null, bytes, privateKey).toString("base64") + "\n");
    return `${crypto.createHash("sha256").update(bytes).digest("hex")}  ${name}`;
  });
  const sums = Buffer.from(lines.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(dir, "SHA256SUMS"), sums);
  fs.writeFileSync(path.join(dir, "SHA256SUMS.sig"), crypto.sign(null, sums, privateKey).toString("base64") + "\n");
  return names;
}

function main(argv, env = process.env) {
  const at = flag => { const index = argv.indexOf(flag); return index >= 0 ? argv[index + 1] : undefined; };
  const dir = at("--dir");
  if (!dir) throw new Error("Usage: sign-release.cjs --dir <folder> [--key-file <pem>]");
  const keyFile = at("--key-file");
  if (keyFile && insideRepo(keyFile)) throw new Error("The private key must live outside the repository");
  const pem = keyFile ? fs.readFileSync(keyFile, "utf8") : env.RADICODEX_OTA_PRIVATE_KEY;
  if (!pem) throw new Error("Provide the OTA key with --key-file <pem> or RADICODEX_OTA_PRIVATE_KEY");
  const key = crypto.createPrivateKey(pem.replace(/\\n/g, "\n"));
  if (key.asymmetricKeyType !== "ed25519") throw new Error("The key must be Ed25519");
  const names = signRelease(dir, key);
  console.log(`${dir}: ${names.length} file(s) signed; signer ${crypto.createPublicKey(key).export({ type: "spki", format: "der" }).subarray(-32).toString("hex")}`);
}

module.exports = { signRelease };
if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exit(1); }
}
