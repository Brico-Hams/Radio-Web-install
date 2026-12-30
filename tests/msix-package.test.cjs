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

test("RadiCodex Station MSIX: agent entry, starts at sign-in, updated by Windows through its .appinstaller", () => {
  const manifest = fs.readFileSync(path.join(dir, "AppxManifest.station.xml"), "utf8");
  assert.match(manifest, /<Identity Name="BricoHams\.RadiCodexStation" Publisher="__PUBLISHER__" Version="__VERSION__"/);
  assert.match(manifest, /'station-launch\.cjs'/);
  assert.match(manifest, /Category="windows\.startupTask"[\s\S]*<desktop:StartupTask TaskId="RadiCodexStation" Enabled="true"/);
  assert.match(fs.readFileSync(path.join(dir, "station-launch.cjs"), "utf8"), /require\("\.\/app\/remote-station\.cjs"\)\.runHeadless\(\["--headless"\]\)/);
  const script = fs.readFileSync(path.join(__dirname, "..", "scripts", "build-msix.ps1"), "utf8");
  for (const needle of ["AppxManifest.station.xml", "station-launch.cjs", "radicodex-station", "appinstaller/2018", "<OnLaunch HoursBetweenUpdateChecks=\"0\" />", "releases/latest/download/"]) {
    assert.ok(script.includes(needle), needle);
  }
});

test("the release carries the public signing certificate and every guide names its thumbprint", () => {
  const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  assert.match(read("scripts/build-msix.ps1"), /Export-Certificate -Cert \$cert -FilePath \(Join-Path \$Output "BricoHams\.cer"\) -Type CERT/);
  assert.match(read(".github/workflows/release-installers.yml"), /gh release upload "\$RELEASE_TAG" dist\/msix\/\* --clobber/);
  for (const guide of ["docs/DEPLOYMENT.md", ...["en", "fr", "de", "it"].map(lang => `docs/i18n/${lang}/DEPLOYMENT.md`)]) {
    const text = read(guide);
    assert.equal(text.split("5F32E97D9BF2A4F80642F52CDEAFE494457B78D4").length, 3, guide);
    assert.match(text, /Import-Certificate -FilePath \.\\BricoHams\.cer -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople/, guide);
  }
});

test("agent-only Linux package enables its service; the client package never does", () => {
  const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  assert.match(read("installers/linux/radicodex-station-only.postinst"), /systemctl enable radicodex-station\.service/);
  assert.match(read("installers/linux/radicodex-station-only.prerm"), /systemctl disable --now radicodex-station\.service/);
  assert.doesNotMatch(read("installers/linux/radicodex-station.postinst"), /systemctl/);
  const build = read("scripts/build-installers.sh");
  assert.match(build, /Package: radicodex-station\r?\n[\s\S]*Conflicts: radicodex\r?\n/);
  assert.match(build, /radicodex-app\.tar\.gz/);
  assert.match(read("installers/unix/radicodex-station"), /ota-updater\.cjs" choose/);
  assert.match(read("installers/unix/radicodex"), /ota-updater\.cjs" choose/);
});
