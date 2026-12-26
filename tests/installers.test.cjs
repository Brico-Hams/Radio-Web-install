const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const { createHash } = require("node:crypto");

const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

test("el empaquetado crea artefactos para Debian/Raspberry Pi, Arch, FreeBSD y Windows", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  for (const marker of [
    "build_deb amd64 x64",
    "build_deb arm64 arm64",
    "build_deb armhf armv7l",
    "arch-source.tar.gz",
    "sha256sum \"$output/radicodex-${version#v}-arch-source.tar.gz\"",
    "freebsd-amd64.tar.gz",
    "windows-x64.zip",
    "SHASUMS256.txt",
    "sha256sum"
  ]) assert.ok(build.includes(marker), marker);
  assert.match(read(".github/workflows/release-installers.yml"), /tags: \["v\*"\]/);
});

test("los lanzadores locales conservan Node 22+ y el servidor solo local", () => {
  assert.match(read("installers/unix/radicodex"), /process\.versions\.node/);
  // Node 24+ rejects process.exit(boolean): the version probe must exit with a number.
  for (const name of ["installers/unix/radicodex", "installers/freebsd/install.sh"]) {
    assert.doesNotMatch(read(name), /process\.exit\([^)]*< 22\)/, name);
  }
  assert.match(read("installers/unix/radicodex"), /127\.0\.0\.1:8787/);
  assert.match(read("installers/unix/radicodex"), /net\.connect\(8787,"127\.0\.0\.1"/);
  assert.doesNotMatch(read("installers/unix/radicodex"), /\/dev\/tcp/);
  assert.match(read("installers/freebsd/install.sh"), /pkg install -y node22/);
  assert.match(read("installers/windows/Start.ps1"), /http:\/\/127\.0\.0\.1:8787/);
  assert.match(read("installers/windows/Install.ps1"), /Programs\\RadiCodex/);
});

test("los paquetes nuevos reemplazan la instalacion con el nombre anterior", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  for (const field of ["Provides", "Replaces", "Conflicts"]) {
    assert.ok(build.includes(`${field}: bricohams-radio-workspace`), field);
  }
  assert.ok(build.includes("replaces=('bricohams-radio-workspace')"));
  const install = read("installers/windows/Install.ps1");
  assert.match(install, /Bricohams Radio Workspace\.lnk/);
  assert.match(install, /Programs\\Bricohams Radio Workspace/);
  assert.match(read("installers/freebsd/install.sh"), /rm -rf \/usr\/local\/libexec\/bricohams-radio-workspace/);
});
test("los instalables incluyen avisos legales, estado de entrega y licencia del runtime incluido", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  for (const marker of ["LICENSE AUTHORS.md ACKNOWLEDGEMENTS.md SUPPORT.md SECURITY.md",
    "ayuda-entrega.html", 'runtime/node/LICENSE"', 'windows_root/runtime/LICENSE"']) {
    assert(build.includes(marker), marker);
  }
});

test("los instalables incluyen el catalogo y todos los recursos web permitidos", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  const files = build.match(/app_files=\(([\s\S]*?)\n\)/)[1].trim().split(/\s+/);
  const { ALLOWED_FILES } = require("../server.cjs");
  for (const file of ALLOWED_FILES) {
    if (files.includes(file) || /^ayuda-.+\.(en|de|it|fr)\.html$/.test(file) ||
      /^docs\/atlas\/.+\.(jpg|svg)$/.test(file) || file === "satellite.min.js") continue;
    if (/^docs\/manuals\/.+\.pdf$/.test(file)) {
      assert(build.includes('"$root"/docs/manuals/*.pdf'));
      continue;
    }
    // The signed OTA manifest only exists for the Pages channel; installed copies never self-update the APK.
    if (file === "radicodex-update.json") continue;
    if (/^third_party\/icom-custom-firmware\//.test(file)) {
      assert(build.includes("third_party/icom-custom-firmware/docs/js/{worker,md5,codec,patch}.js"));
      assert(build.includes("third_party/icom-custom-firmware/docs/patches/*.json"));
      assert(build.includes("third_party/icom-custom-firmware/LICENSE"));
      continue;
    }
    if (file === "data/firmware-catalog-fallback.json") {
      assert(build.includes('cp "$root/data/firmware-catalog-fallback.json"'));
      continue;
    }
    if (file === "data/world-land-110m.txt") {
      assert(build.includes('cp "$root/data/world-land-110m.txt"'));
      continue;
    }
    if (/^data\/channel-templates\/.+\.json$/.test(file)) {
      assert(build.includes('"$root"/data/channel-templates/*.json'));
      continue;
    }
    if (/^templates\/repeaters\/.+$/.test(file)) {
      assert(build.includes('cp -R "$root/templates/repeaters"'));
      continue;
    }
    if (/^precompiled\/[^/]+\.(bin|json|txt)$/.test(file)) {
      assert(build.includes('"$root"/precompiled/*.bin "$root"/precompiled/*.json "$root"/precompiled/*.txt'));
    } else if (/^precompiled\/([^/]+\.sig|SHA256SUMS)$/.test(file)) {
      assert(build.includes('"$root"/precompiled/*.sig "$root"/precompiled/SHA256SUMS'));
    } else if (/^precompiled\/apps\/[^/]+\.(app|json)$/.test(file)) {
      assert(build.includes('"$root"/precompiled/apps/*.app "$root"/precompiled/apps/*.json'));
    } else if (/^precompiled\/chirp\/[^/]+\.(py|json|txt)$/.test(file)) {
      assert(build.includes('"$root"/precompiled/chirp/*.py "$root"/precompiled/chirp/*.json "$root"/precompiled/chirp/*.txt'));
    } else {
      assert.fail(`Recurso ausente del instalador: ${file}`);
    }
  }
});

test("el .deb incluye la estacion remota con el servicio systemd opcional y sin activarlo", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  const files = build.match(/app_files=\(([\s\S]*?)\n\)/)[1].trim().split(/\s+/);
  for (const file of ["remote-station.cjs", "remote-catalog.cjs", "remote-parity.cjs", "remote-agent.cjs", "remote-tls.cjs", "remote-files.cjs", "remote-access.cjs", "remote-lan.cjs", "remote-keying.cjs", "remote-rxconfirm.cjs", "remote-lease.cjs", "remote-control.cjs", "remote-resources.cjs", "remote-txpermit.cjs", "remote-priority.cjs", "remote-radio-agent.cjs", "remote-central.cjs", "remote-v2-routes.cjs", "remote-access-backup.cjs", "remote-admin.cjs", "remote-secrets.cjs", "remote-client.cjs", "remote-client-keys.cjs", "remote-client.html", "remote-client-ui.js", "remote-auth.cjs", "rigctld-client.cjs", "remote-ops.cjs", "remote-sw.js", "remote.webmanifest", "remoto.webmanifest", "remoto.html", "remoto-ui.js", "remoto.css"]) {
    assert.ok(files.includes(file), file);
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
  assert.ok(build.includes('cp "$root/data/remote-station-catalog.json"'));
  assert.ok(build.includes('"$root/installers/unix/radicodex-station" "$package_root/usr/bin/radicodex-station"'));
  assert.ok(build.includes('"$root/installers/linux/radicodex-station.service" "$package_root/lib/systemd/system/radicodex-station.service"'));
  assert.doesNotMatch(build, /systemctl\s+enable|WantedBy.*\n.*ln -s/);
  assert.doesNotMatch(read("installers/linux/radicodex-station.postinst"), /systemctl|deb-systemd/);
  const unit = read("installers/linux/radicodex-station.service");
  for (const line of ["User=radicodex", "Restart=always", "NoNewPrivileges=yes", "ProtectSystem=strict", "ReadWritePaths=/var/lib/radicodex", "ExecStart=/usr/bin/radicodex-station"]) {
    assert.ok(unit.includes(line), line);
  }
  assert.match(unit, /SupplementaryGroups=dialout plugdev/);
  assert.match(read("installers/unix/radicodex-station"), /remote-station\.cjs" --headless/);
});

test("Linux, FreeBSD y macOS comparten lanzadores (cliente y estacion) y Windows reemplaza la app al actualizar", () => {
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  assert.equal(build.match(/installers\/unix\/radicodex"/g).length, 4, "client: deb, Arch, FreeBSD, macOS");
  assert.equal(build.match(/installers\/unix\/radicodex-station"/g).length, 4, "station: deb, Arch, FreeBSD, macOS");
  for (const file of ["installers/macos/install.sh", "installers/macos/install-station.sh", "installers/freebsd/install-station.sh"]) {
    assert.ok(read(file).includes("/usr/local/libexec/radicodex"), file);
  }
  assert.ok(!fs.existsSync(path.join(root, "installers/freebsd/radicodex")));
  const launcher = read("installers/unix/radicodex");
  for (const dir of ["/opt/radicodex", "/usr/local/libexec/radicodex"]) {
    assert.ok(launcher.includes(dir), dir);
  }
  assert.ok(read("installers/freebsd/install.sh").includes("/usr/local/libexec/radicodex"));
  assert.match(read("installers/windows/Install.ps1"), /Remove-Item -Path \$appTarget -Recurse -Force/);
  const workflow = read(".github/workflows/release-installers.yml");
  for (const run of workflow.split(/\n\s+run: /).slice(1)) {
    assert.doesNotMatch(run.split(/\n\s+- /)[0], /\$\{\{\s*inputs\./, "inputs must reach run scripts through env");
  }
});

test("el workflow de firmware sube artefactos antes de verificar y no interpola inputs en scripts", () => {
  const workflow = read(".github/workflows/bricohams-firmware.yml");
  assert.match(workflow, /refresh_catalog:\s*\n\s+description:[^\n]*\n\s+type: boolean/);
  assert.ok(workflow.indexOf("actions/upload-artifact") < workflow.indexOf("name: Verify release firmware"));
  assert.match(workflow, /name: Verify release firmware[^\n]*\n\s+if: github\.event_name != 'workflow_dispatch' \|\| !inputs\.refresh_catalog/);
  assert.match(workflow, /13\.3\.rel1/);
  for (const run of workflow.split(/\n\s+run: /).slice(1)) {
    assert.doesNotMatch(run.split(/\n\s+- /)[0], /\$\{\{\s*inputs\./, "inputs must reach run scripts through env");
  }
});

test("la documentación da instrucciones por sistema y explica la generación por release", () => {
  const readme = read("README.md");
  const deployment = read("docs/DEPLOYMENT.md");
  for (const platform of ["Debian", "Raspberry Pi", "Arch Linux", "FreeBSD", "Windows 11"]) {
    assert.ok(readme.includes(platform), platform);
    assert.ok(deployment.includes(platform), platform);
  }
  assert.match(deployment, /crea y sube una etiqueta `v\*`/);
});

test("las guias locales cubren integridad, arquitectura, parada y persistencia", () => {
  const deployment = read("docs/DEPLOYMENT.md");
  for (const marker of [
    "Get-FileHash", "SHA256SUMS", "dpkg --print-architecture", "ARMv6",
    "makepkg -si", "su -c './install.sh'", "ExecutionPolicy Bypass",
    "Get-NetTCPConnection", "Stop-Process -Id <PID>", "sudo apt remove",
    "sudo pacman -R", "Desinstalar no elimina las copias del navegador"
  ]) assert.ok(deployment.includes(marker), marker);
  const help = read("ayuda.html");
  for (const platform of ["Windows 11", "Debian", "Ubuntu", "Raspberry Pi", "Arch Linux", "FreeBSD"]) {
    assert.ok(help.includes(platform), platform);
  }
  assert.match(help, /releases\/latest/);
  assert.doesNotMatch(help, /próximamente en paquetes/);
});

test("Studio se incluye fijado por commit y SHA-256, sin versionar su HTML con firmware", () => {
  const lock = JSON.parse(read("studio.lock.json"));
  assert.equal(lock.repository, "Brico-Hams/Bricohams-Studio");
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.match(lock.sha256, /^[0-9a-f]{64}$/);
  assert.ok(lock.scriptHashes.length > 0 && lock.scriptHashes.every(hash => /^sha256-[A-Za-z0-9+/]{43}=$/.test(hash)));
  assert.match(read(".gitignore"), /^studio\.html$/m);
  const build = (read("scripts/build-installers.sh") + read("scripts/stage-app.sh"));
  assert.ok(build.indexOf('node "$root/scripts/fetch-studio.cjs"') < build.indexOf("stage_app()"));
  for (const file of ["studio.html", "studio.lock.json", "studio-pin.cjs"]) assert.ok(build.includes(` ${file}`), file);
});

test("los hashes CSP de Studio cubren solo scripts ejecutables y rechazan scripts externos", () => {
  const { scriptHashes } = require("../studio-pin.cjs");
  const html = '<script type="application/x-bricohams-firmware">AAAA</script><script>run()</script><script type="text/plain">x</script>';
  const expected = `sha256-${createHash("sha256").update("run()").digest("base64")}`;
  assert.deepEqual(scriptHashes(html), [expected]);
  assert.throws(() => scriptHashes('<script src="https://evil.test/x.js"></script>'), /externos/);
  assert.throws(() => scriptHashes("<p>sin scripts</p>"), /sin scripts/);
});

test("el servidor local sirve Studio solo si coincide con el lock y con una CSP por hashes", async t => {
  const { createServer } = require("../server.cjs");
  const { sha256, scriptHashes } = require("../studio-pin.cjs");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "studio-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const html = Buffer.from("<!doctype html><title>Studio</title><script>document.title='ok'</script>");
  const file = path.join(dir, "studio.html");
  const lock = { commit: "0".repeat(40), bytes: html.length, sha256: sha256(html), scriptHashes: scriptHashes(html.toString()) };
  const server = createServer(undefined, undefined, { file, lock });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/studio.html`;
  assert.equal((await fetch(url)).status, 404);
  fs.writeFileSync(file, html);
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const csp = response.headers.get("content-security-policy");
  assert.ok(csp.includes(`script-src '${lock.scriptHashes[0]}';`), csp);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.equal(await response.text(), html.toString());
  fs.writeFileSync(file, Buffer.concat([html, Buffer.from("<script>steal()</script>")]));
  assert.equal((await fetch(url)).status, 500);
});

test("every local module or script a packaged file loads is packaged too", () => {
  const stage = read("scripts/stage-app.sh");
  const start = stage.indexOf("app_files=(");
  const packaged = new Set(stage.slice(start, stage.indexOf("\n)", start)).split(/\s+/));
  packaged.add("satellite.min.js"); // stage_app copies it from node_modules/satellite.js
  const reference = /require\(\s*["`]\.\/([\w.-]+)["`]\s*\)|<script[^>]*\ssrc="([\w.-]+\.m?js)"|from\s+"\.\/([\w.-]+)"|import\(\s*"\.\/([\w.-]+)"/g;
  const missing = [];
  for (const file of packaged) {
    if (!/\.(c?js|mjs|html)$/.test(file) || !fs.existsSync(path.join(root, file))) continue;
    for (const match of read(file).matchAll(reference)) {
      const name = match.slice(1).find(Boolean);
      if (!packaged.has(name)) missing.push(`${name} <- ${file}`);
    }
  }
  assert.deepEqual(missing, []);
});
