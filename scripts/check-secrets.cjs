"use strict";
// Secret scanner for the repository and test logs. Output is name:line:kind only, never the value.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const ALLOWLIST_FILE = path.join(__dirname, "secrets-allowlist.json");
const SKIP_DIRS = new Set([".git", "node_modules", "third_party", "graphify-out", "dist", "build", "coverage", "tmp", ".playwright-mcp", "firmware-builds"]);
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".pdf", ".zip", ".gz", ".tgz", ".7z", ".bin", ".hex", ".exe", ".dll", ".so", ".woff", ".woff2", ".ttf", ".otf", ".mp3", ".wav", ".ogg", ".mp4", ".webm", ".apk", ".aab", ".jar", ".jks", ".keystore", ".g77", ".fpkg", ".wasm", ".sqlite", ".db"]);
// Containers of private keys are refused by name: their content is binary.
const KEY_FILE = /\.(?:pfx|p12|jks|keystore)$/i;
const MIN_REGISTERED_LENGTH = 4;
const INLINE_ALLOW = /secrets-scan:\s*allow\s+\S/;

const RULES = [
  { kind: "pem-private-key", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/ },
  { kind: "pair-link", re: /radicodex-remote:\/\/pair[^\s"'`<>]*#\S/ },
  { kind: "bearer-token", re: /\bBearer\s+[A-Za-z0-9._~+/=-]{21,}/ },
  { kind: "github-token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/ },
  { kind: "google-client-secret", re: /\bGOCSPX-[A-Za-z0-9_-]{20,}/ },
  { kind: "repeaterbook-token", re: /\brbuapp_[A-Za-z0-9]{16,}/ },
  { kind: "remer-marker", re: /\bREMER[-_ ]?DATA\b/i }
];

function loadAllowlist(file = ALLOWLIST_FILE) {
  if (!fs.existsSync(file)) return [];
  const list = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(list)) throw new Error("allowlist must be an array");
  return list;
}

function validateAllowlist(list) {
  for (const e of list) {
    if (!e || typeof e.reason !== "string" || !e.reason.trim()) throw new Error("allowlist entry without reason");
    if (typeof e.path !== "string") throw new Error("allowlist entry without path");
    if (e.line === undefined && typeof e.pattern !== "string") throw new Error("allowlist entry needs line or pattern");
  }
}

function allowed(allowlist, name, lineNo, text) {
  return allowlist.some((e) => e.path === name && ((e.line !== undefined && e.line === lineNo) || (typeof e.pattern === "string" && text.includes(e.pattern))));
}

function scanText(text, { name = "<text>", secrets = [], allowlist = [] } = {}) {
  validateAllowlist(allowlist);
  const registered = secrets.filter((s) => typeof s === "string" && s.length >= MIN_REGISTERED_LENGTH);
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    const lineNo = i + 1;
    if (INLINE_ALLOW.test(line) || allowed(allowlist, name, lineNo, line)) return;
    for (const rule of RULES) {
      if (rule.re.test(line)) out.push({ name, line: lineNo, kind: rule.kind });
    }
    if (registered.some((s) => line.includes(s))) out.push({ name, line: lineNo, kind: "registered-secret" });
  });
  return out;
}

function* walk(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return; }
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(p))) return;
    for (const n of fs.readdirSync(p)) yield* walk(path.join(p, n));
  } else if (st.isFile()) {
    yield p;
  }
}

function scanPaths(paths, { root = ROOT, secrets = [], allowlist } = {}) {
  const list = allowlist || loadAllowlist();
  const out = [];
  for (const start of paths) {
    for (const file of walk(path.resolve(start))) {
      if (KEY_FILE.test(file)) { out.push({ name: path.relative(root, file).split(path.sep).join("/"), line: 0, kind: "key-file" }); continue; }
      if (BINARY_EXT.has(path.extname(file).toLowerCase())) continue;
      const buf = fs.readFileSync(file);
      if (buf.includes(0)) continue;
      const name = path.relative(root, file).split(path.sep).join("/");
      out.push(...scanText(buf.toString("utf8"), { name, secrets, allowlist: list }));
    }
  }
  return out;
}

function main(argv) {
  const paths = argv.length ? argv : [ROOT];
  const findings = scanPaths(paths);
  for (const f of findings) console.error(`${f.name}:${f.line}:${f.kind}`);
  if (findings.length) {
    console.error(`check-secrets: ${findings.length} finding(s)`);
    return 1;
  }
  console.log("check-secrets: clean");
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { scanText, scanPaths, loadAllowlist };
