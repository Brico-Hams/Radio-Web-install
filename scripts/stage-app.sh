#!/usr/bin/env bash
# App staging shared by build-installers.sh (ZIP, deb, Arch, FreeBSD) and build-msix.ps1 (MSIX).
# Sourced: defines app_files and stage_app DEST (needs $root). Run directly: stage-app.sh DEST.

root=${root:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
app_files=(
  dm32-backup.html dm32-backup.mjs dm32-backup-ui.mjs data/dm32/BricoHams-DM32-Espana.yaml
  station.html station-ui.js diagnostic-contract.mjs diagnostics-core.mjs diagnostics-node.cjs diagnostics-ui.mjs
  LICENSE AUTHORS.md ACKNOWLEDGEMENTS.md SUPPORT.md SECURITY.md
  anytone.html anytone-core.js anytone-ui.js
  ferrite.html ferrite-hash.js ferrite-fpkg.js ferrite-link.js ferrite-aprs.js ferrite-remote.js ferrite-remote-net.js
  ferrite-foxhunt.js ferrite-ui.js ferrite-sstv.js ferrite-translations.js ferrite-catalog.json ferrite-backup.js ferrite-backup-ui.js rt950-firmware-id.js
  md9600-backup.js md9600-gate.js md9600-ui.js md9600-translations.js
  ftx1.html ftx1-menu.js ftx1-core.js ftx1-ui.js
  herramientas.html tools-core.js tools-ui.js tools.css
  icom.html icom-ui.js index.html opengd77.html quansheng.html ayuda.html ayuda.en.html ayuda.fr.html ayuda.de.html bricohams-logo.png styles.css satelites.html radios.html satellite-ui.js satellites.css antenna.html antenna-core.js antenna-ui.js antenna-worker.js antenna.css
  ayuda-firmwares.html ayuda-configuracion.html ayuda-quansheng.html help-docs.css
  ayuda-opciones-f4hwn.html ayuda-presets-f4hwn.html ayuda-ardf.html ayuda-manual-f4hwn.html
  ayuda-opengd77.html ayuda-opengd77-modelos.html ayuda-karina.html ayuda-bricohams.html
  ayuda-anytone.html ayuda-ftx1.html ayuda-icom.html ayuda-icom-internals.html ayuda-icom-parches.html ayuda-referencias.html ayuda-arquitectura.html ayuda-marca.html ayuda-ftx1-conocimiento.html
  ayuda-decisiones.html ayuda-despliegue.html
  ayuda-estacion-remota.html ayuda-cuentas-panel.html ayuda-radios-remotas.html ayuda-iso27001.html ayuda-diagnostico.html ayuda-rotor.html ayuda-aprs-chat-radios.html ayuda-karina-v3-k1.html ayuda-tk11.html
  remote-station.cjs remote-catalog.cjs remote-hamlib-inventory.cjs radio-settings.cjs remote-parity.cjs remote-hamlib-caps.cjs remote-meters.cjs remote-native-cat.cjs remote-rotor.cjs remote-agent.cjs remote-txsafety.cjs remote-rxconfirm.cjs remote-lease.cjs remote-control.cjs remote-turns.cjs remote-mdns.cjs remote-resources.cjs remote-txpermit.cjs remote-priority.cjs remote-radio-agent.cjs remote-central.cjs remote-v2-routes.cjs remote-tls.cjs remote-files.cjs remote-access.cjs remote-lan.cjs remote-keying.cjs remote-access-backup.cjs remote-admin.cjs remote-federation.cjs remote-secrets.cjs remote-qr-vendor.cjs remote-admin.html remote-admin-ui.js remote-client.cjs remote-client-keys.cjs remote-client.html remote-client-ui.js remote-auth.cjs rigctld-client.cjs smartsdr-core.cjs remote-relay.cjs remote-relay-link.cjs remote-ptt-release.cjs qmx-menu.cjs qcx-menu.cjs k3-menu.cjs package.json ota-updater.cjs remote-ws.cjs remote-audio.cjs station-accessories.cjs station-amplifier-drivers.cjs station-devices.cjs remote-ops.cjs firmware-signature.js remote-cw.cjs remote-log.cjs remote-qsl.cjs   remote-dxcluster.cjs remote-ftx.cjs remote-ftx-tx.cjs remote-wspr.cjs remote-wspr-decode.cjs remote-qmx.cjs remote-preflight.cjs remote-preflight-store.cjs remote-preflight-tone.cjs icom-civ-safety.cjs icom-civ-transport.cjs icom-civ-broker.cjs trusdx-broker.cjs remote-controls.js
      remote.html remote-signup.js remote-ui.js remote.css remote-audio-core.js remote-speech-proc.js remote-vox.js remote-digital.js spectrum-core.js ftx-core.js remote-rotor-ui.js remote-tune-ui.js remote-front.js remote-map.js remote-ftx-qso.js remote-dxcluster-ui.js remote-ftx-ui.js remote-qmx-ui.js remote-cw-decode.js remote-dashboard.js remote-audio-worklet.js remoto.html remoto-ui.js remoto.css remote-sw.js remote.webmanifest remoto.webmanifest
  ayuda-entrega.html ayuda-android.html ayuda-tutoriales-android.html ayuda-validacion-v3-android.html
  remote-foxsdr.cjs
  remote-sdrangel.cjs
  remote-sdr-radio.cjs
  remote-sdrangel-unix.cjs
  ayuda-egzumer.html ayuda-pack-dim0s.html ayuda-atlas-uv-k5-v3.html
  ayuda-dm32uv.html ayuda-enlaces-comunidad.html ayuda-binarios-terceros.html ayuda-ejemplos.html
  ayuda-iniciacion-satelite.html ayuda-antenas-satelite.html ayuda-antenas-hf.html
  app.js appearance.js ui-i18n.js ui-translations.js radio-core.js transports.js quansheng-firmware-id.js quansheng-connector.js tk11-connector.js tk11-ui.js quansheng-channels.js gd77-connector.js
  backup-store.js codeplug-editor.js radio-ui.js firmware-core.js firmware-catalog.js
  planning-core.js radioid-csv.js planning-ui.js runtime-mode.js server.cjs studio-pin.cjs studio.html studio.lock.json
  firmware-service.cjs data-service.cjs f4hwn-options.js custom-firmware-ui.js
  precompiled-catalog.js quansheng-factory.js quansheng-live.js quansheng-tools.js
  channel-templates.js channel-template-ui.js channel-template-worker.js
  ota.html ota.css ota.js radicodex-update.json firmware-signature.js bricohams-test-catalog.js
)

stage_app() {
  local destination=$1 file
  mkdir -p "$destination/data/dm32"
  for file in "${app_files[@]}"; do cp "$root/$file" "$destination/$file"; done
  # BricoHams identity, upstream credit and the unofficial-build notice travel with every package.
  cp "$root/installers/BRICOHAMS.txt" "$destination/BRICOHAMS.txt"
  cp "$root/branding/bricohams.ico" "$destination/bricohams.ico"
  # Translated help pages (en, de, it, fr) generated by build-help.cjs.
  cp "$root"/ayuda-*.en.html "$root"/ayuda-*.de.html "$root"/ayuda-*.it.html "$root"/ayuda-*.fr.html "$destination/"
  # Vendored Icom custom-firmware patcher (runtime files only), served under the same paths as server.cjs.
  mkdir -p "$destination/third_party/icom-custom-firmware/docs/js" "$destination/third_party/icom-custom-firmware/docs/patches"
  cp "$root/third_party/icom-custom-firmware/LICENSE" "$destination/third_party/icom-custom-firmware/"
  cp "$root"/third_party/icom-custom-firmware/docs/js/{worker,md5,codec,patch}.js "$destination/third_party/icom-custom-firmware/docs/js/"
  cp "$root"/third_party/icom-custom-firmware/docs/patches/*.json "$destination/third_party/icom-custom-firmware/docs/patches/"
  # Diagrams and photos of the UV-K5 V3 atlas, served as docs/atlas/* (same paths as server.cjs).
  mkdir -p "$destination/docs/atlas"
  cp "$root"/docs/atlas/*.jpg "$root"/docs/atlas/*.svg "$destination/docs/atlas/"
  # Printable F4HWN menu manual (PDF), served as docs/manuals/* (same path as server.cjs).
  mkdir -p "$destination/docs/manuals"
  cp "$root"/docs/manuals/*.pdf "$destination/docs/manuals/"
  mkdir -p "$destination/precompiled/apps"
  cp "$root"/precompiled/*.bin "$root"/precompiled/*.json "$root"/precompiled/*.txt "$destination/precompiled/"
  # Signatures travel with the images: the installer refuses unsigned firmware.
  cp "$root"/precompiled/*.sig "$root"/precompiled/SHA256SUMS "$destination/precompiled/"
  cp "$root"/precompiled/apps/*.app "$root"/precompiled/apps/*.json "$destination/precompiled/apps/"
  mkdir -p "$destination/precompiled/chirp"
  cp "$root"/precompiled/chirp/*.py "$root"/precompiled/chirp/*.json "$root"/precompiled/chirp/*.txt "$destination/precompiled/chirp/"
  mkdir -p "$destination/data/channel-templates"
  cp "$root"/data/channel-templates/*.json "$destination/data/channel-templates/"
  if [ -d "$root/templates/repeaters" ]; then
    mkdir -p "$destination/templates"
    cp -R "$root/templates/repeaters" "$destination/templates/repeaters"
  fi
  cp "$root/data/firmware-catalog-fallback.json" "$destination/data/firmware-catalog-fallback.json"
  cp "$root/data/world-land-110m.txt" "$destination/data/world-land-110m.txt"
  cp "$root/data/remote-station-catalog.json" "$destination/data/remote-station-catalog.json"
  cp "$root/data/local-hamlib-radios.json" "$destination/data/local-hamlib-radios.json"
  cp "$root/data/remote-feature-parity.json" "$destination/data/remote-feature-parity.json"
  cp "$root/data/remote-meter-model.json" "$destination/data/remote-meter-model.json"
  cp "$root/data/remote-hamlib-caps.json" "$destination/data/remote-hamlib-caps.json"
  cp "$root/data/digital-code-tables.json" "$destination/data/digital-code-tables.json"
  cp "$root/data/station-accessories-catalog.json" "$destination/data/station-accessories-catalog.json"
  cp "$root/data/radio-settings-catalog.json" "$destination/data/radio-settings-catalog.json"
  # CAT menu maps the settings families load (radio-settings.cjs, k3-menu.cjs); the agent reads them when it starts.
  mkdir -p "$destination/data/kenwood-ex-menus" "$destination/data/yaesu-ex-menus"
  cp "$root"/data/kenwood-ex-menus/*.json "$destination/data/kenwood-ex-menus/"
  cp "$root"/data/yaesu-ex-menus/*.json "$destination/data/yaesu-ex-menus/"
  mkdir -p "$destination/data/icom-civ-menus"
  cp "$root"/data/icom-civ-menus/*.json "$destination/data/icom-civ-menus/"
  cp "$root/data/icom-civ-profiles.json" "$destination/data/icom-civ-profiles.json"
  cp "$root/data/elecraft-k4-menu.json" "$root/data/elecraft-k3-menu.json" "$root/data/elecraft-kx3-menu.json" "$root/data/elecraft-kx2-menu.json" "$destination/data/"
  cp "$root/data/ftx-ldpc174.json" "$destination/data/ftx-ldpc174.json"
  mkdir -p "$destination/scripts"
  # Windows audio helper spawned by remote-audio.cjs.
  cp "$root/scripts/winaudio-out.ps1" "$root/scripts/native-rigctld.cjs" "$destination/scripts/"
  # Every runtime dependency in the lock file (satellite.js, serialport and the SAML library with their own), without the type packages.
  node - "$root" "$destination" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const [root, destination] = process.argv.slice(2);
const { packages } = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
for (const [name, entry] of Object.entries(packages)) {
  if (!/^node_modules\/(?:@[^/]+\/)?[^/]+$/.test(name) || entry.dev || entry.devOptional || /^node_modules\/(?:@types\/|undici-types$)/.test(name)) continue;
  fs.cpSync(path.join(root, name), path.join(destination, name), { recursive: true });
}
NODE
  # OTA compares release tags with this version (ota-updater.cjs): stamp the release version when building one.
  if [ -n "${RADICODEX_VERSION:-}" ]; then
    node -e 'const f=process.argv[1],p=JSON.parse(require("fs").readFileSync(f,"utf8"));p.version=process.argv[2];require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\n")' "$destination/package.json" "${RADICODEX_VERSION#v}"
  fi
  node - "$destination" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const destination = path.resolve(process.argv[2]);
const { ALLOWED_FILES } = require(path.join(destination, "server.cjs"));
for (const name of ALLOWED_FILES) {
  const file = name === "satellite.min.js" ? "node_modules/satellite.js/dist/satellite.min.js" : name;
  assert(fs.statSync(path.join(destination, file)).isFile(), `Missing installer asset: ${name}`);
}
// The panel's SAML sign-in must load with only the packaged dependencies.
require(require.resolve("@node-saml/node-saml", { paths: [destination] }));
// So must the serial library the (tr)uSDX sound and the Icom menus need.
require(require.resolve("serialport", { paths: [destination] }));
// Every radio settings family must load from the package: a missing menu map stops the agent at start-up.
const radioSettings = require(path.join(destination, "radio-settings.cjs"));
for (const family of Object.keys(radioSettings.loadRules().families)) {
  radioSettings.familySettings(family);
  radioSettings.exMenuMatchers(family);
}
for (const catalogPath of ["precompiled/catalog.json", "precompiled/apps/catalog.json"]) {
  const catalog = JSON.parse(fs.readFileSync(path.join(destination, catalogPath), "utf8"));
  for (const entry of catalog.entries) {
    const bytes = fs.readFileSync(path.join(destination, entry.path));
    assert.equal(bytes.length, entry.size, `Installer size mismatch: ${entry.path}`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256,
      `Installer SHA-256 mismatch: ${entry.path}`);
  }
}
NODE
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  stage_app "${1:?Uso: stage-app.sh DEST}"
fi
