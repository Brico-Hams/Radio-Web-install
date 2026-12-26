#!/usr/bin/env node
// Rebuilds satellite.min.js after updating satellite.js, which since 7.0 ships ES modules only:
//   npm ci && npm --prefix remote-station/apps/web-console ci && node scripts/build-satellite-bundle.cjs
// One file for the browser (global "satellite"), the web worker (importScripts) and Node (require). WebAssembly is left out.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.join(__dirname, "..");
const dir = path.join(root, "node_modules", "satellite.js");
const { version } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
const license = fs.readFileSync(path.join(dir, "LICENSE.md"), "utf8").replace(/\r/g, "").trim();
const index = fs.readFileSync(path.join(dir, "dist", "index.js"), "utf8").split("\n").filter(line => !line.includes("./wasm/")).join("\n");

(async () => {
  // rolldown comes with the web console's Vite.
  const { rolldown } = await import(require("node:url").pathToFileURL(createRequire(path.join(root, "remote-station/apps/web-console/package.json")).resolve("rolldown")));
  const entry = path.join(dir, "dist", "index.js");
  const bundle = await rolldown({ input: entry, plugins: [{ name: "no-wasm", load: id => path.resolve(id) === entry ? index : null }] });
  const { output } = await bundle.generate({ format: "umd", name: "satellite", minify: true });
  fs.writeFileSync(path.join(root, "satellite.min.js"), `/*! satellite.js ${version}\n${license}\n*/\n${output[0].code.trim()}\n`);
  console.log(`satellite.min.js ${version}: ${output[0].code.length} characters`);
})().catch(error => { console.error(error); process.exit(1); });
