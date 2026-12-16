"use strict";
// MSIX template of the Windows desktop client: manifest placeholders and entry point, launcher syntax.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const dir = path.join(__dirname, "..", "installers", "windows", "msix");

test("MSIX manifest: node.exe runs launch.cjs found from its own path, full trust, filled by build-msix.ps1", () => {
  const manifest = fs.readFileSync(path.join(dir, "AppxManifest.xml"), "utf8");
  assert.match(manifest, /<Identity Name="BricoHams\.RadiCodex" Publisher="__PUBLISHER__" Version="__VERSION__" ProcessorArchitecture="x64" \/>/);
  assert.match(manifest, /Executable="runtime\\node\.exe" EntryPoint="Windows\.FullTrustApplication"/);
  // The working directory of a packaged app is not the package folder: no relative path to the launcher.
  assert.match(manifest, /uap10:Parameters="-e &quot;require\(require\('path'\)\.join\(require\('path'\)\.dirname\(process\.execPath\),'\.\.','launch\.cjs'\)\)&quot;"/);
  assert.match(manifest, /<rescap:Capability Name="runFullTrust" \/>/);
  for (const asset of ["StoreLogo", "Square150x150Logo", "Square44x44Logo"]) assert.ok(manifest.includes(`assets\\${asset}.png`), asset);
  const script = fs.readFileSync(path.join(__dirname, "..", "scripts", "build-msix.ps1"), "utf8");
  for (const needle of ["__VERSION__", "__PUBLISHER__", "launch.cjs", "Square44x44Logo.png", "stage-app.sh", "SHASUMS256.txt"]) assert.ok(script.includes(needle), needle);
});

test("MSIX launcher parses and serves the same loopback URL as Start.ps1", () => {
  execFileSync(process.execPath, ["--check", path.join(dir, "launch.cjs")]);
  const launcher = fs.readFileSync(path.join(dir, "launch.cjs"), "utf8");
  assert.match(launcher, /const PORT = 8787;/);
  assert.match(launcher, /http:\/\/127\.0\.0\.1:\$\{PORT\}/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "installers", "windows", "Start.ps1"), "utf8"), /http:\/\/127\.0\.0\.1:8787/);
});
