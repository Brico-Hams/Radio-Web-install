#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
version=${1:?Uso: build-installers.sh VERSION NODE_VERSION [OUTPUT_DIR]}
node_version=${2:?Uso: build-installers.sh VERSION NODE_VERSION [OUTPUT_DIR]}
output=${3:-"$root/dist/installers"}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir -p "$output"
# Bricohams Quansheng Studio ships with every installer, downloaded at the commit and SHA-256 pinned in studio.lock.json.
node "$root/scripts/fetch-studio.cjs"
node "$root/scripts/build-help.cjs"
# Rate-limit fallback listing for the firmware catalog; a failed refresh keeps the committed snapshot.
node "$root/scripts/fetch-firmware-fallback.cjs"
app_files=(
  dm32-backup.html dm32-backup.mjs dm32-backup-ui.mjs data/dm32/BricoHams-DM32-Espana.yaml
  station.html station-ui.js diagnostic-contract.mjs diagnostics-core.mjs diagnostics-node.cjs diagnostics-ui.mjs
  LICENSE AUTHORS.md ACKNOWLEDGEMENTS.md SUPPORT.md SECURITY.md
  anytone.html anytone-core.js anytone-ui.js
  ferrite.html ferrite-hash.js ferrite-fpkg.js ferrite-link.js ferrite-aprs.js ferrite-remote.js ferrite-remote-net.js
  ferrite-foxhunt.js ferrite-ui.js ferrite-translations.js ferrite-catalog.json
  md9600-backup.js md9600-gate.js md9600-ui.js md9600-translations.js
  ftx1.html ftx1-menu.js ftx1-core.js ftx1-ui.js
  herramientas.html tools-core.js tools-ui.js tools.css
  icom.html icom-ui.js index.html opengd77.html quansheng.html ayuda.html ayuda.en.html ayuda.fr.html ayuda.de.html bricohams-logo.png styles.css satelites.html radios.html satellite-ui.js satellites.css antenna.html antenna-core.js antenna-ui.js antenna-worker.js antenna.css
  ayuda-firmwares.html ayuda-configuracion.html ayuda-quansheng.html help-docs.css
  ayuda-opciones-f4hwn.html ayuda-presets-f4hwn.html ayuda-ardf.html ayuda-manual-f4hwn.html
  ayuda-opengd77.html ayuda-opengd77-modelos.html ayuda-karina.html ayuda-bricohams.html
  ayuda-anytone.html ayuda-ftx1.html ayuda-icom.html ayuda-icom-internals.html ayuda-icom-parches.html ayuda-referencias.html ayuda-arquitectura.html ayuda-marca.html ayuda-ftx1-conocimiento.html
  ayuda-decisiones.html ayuda-despliegue.html
  ayuda-estacion-remota.html ayuda-diagnostico.html ayuda-rotor.html ayuda-aprs-chat-radios.html ayuda-karina-v3-k1.html ayuda-tk11.html
  remote-station.cjs remote-catalog.cjs remote-hamlib-inventory.cjs radio-settings.cjs remote-parity.cjs remote-hamlib-caps.cjs remote-meters.cjs remote-native-cat.cjs remote-rotor.cjs remote-agent.cjs remote-txsafety.cjs remote-rxconfirm.cjs remote-lease.cjs remote-control.cjs remote-resources.cjs remote-txpermit.cjs remote-priority.cjs remote-radio-agent.cjs remote-central.cjs remote-v2-routes.cjs remote-tls.cjs remote-files.cjs remote-access.cjs remote-lan.cjs remote-keying.cjs remote-access-backup.cjs remote-admin.cjs remote-qr-vendor.cjs remote-admin.html remote-admin-ui.js remote-client.cjs remote-client-keys.cjs remote-client.html remote-client-ui.js remote-auth.cjs rigctld-client.cjs smartsdr-core.cjs remote-relay.cjs remote-ws.cjs remote-audio.cjs station-accessories.cjs station-amplifier-drivers.cjs station-devices.cjs remote-ops.cjs firmware-signature.js remote-cw.cjs remote-log.cjs remote-qsl.cjs   remote-dxcluster.cjs remote-ftx.cjs remote-ftx-tx.cjs remote-controls.js
      remote.html remote-ui.js remote.css remote-audio-core.js remote-speech-proc.js remote-vox.js remote-digital.js spectrum-core.js ftx-core.js remote-rotor-ui.js remote-tune-ui.js remote-dxcluster-ui.js remote-ftx-ui.js  remote-audio-worklet.js remoto.html remoto-ui.js remoto.css remote-sw.js remote.webmanifest remoto.webmanifest
  ayuda-entrega.html ayuda-android.html ayuda-tutoriales-android.html ayuda-validacion-v3-android.html
  remote-foxsdr.cjs
  ayuda-egzumer.html ayuda-pack-dim0s.html ayuda-atlas-uv-k5-v3.html
  ayuda-dm32uv.html ayuda-enlaces-comunidad.html ayuda-binarios-terceros.html ayuda-ejemplos.html
  ayuda-iniciacion-satelite.html ayuda-antenas-satelite.html ayuda-antenas-hf.html
  app.js appearance.js ui-i18n.js ui-translations.js radio-core.js transports.js quansheng-connector.js tk11-connector.js tk11-ui.js quansheng-channels.js gd77-connector.js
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
  cp "$root/data/radio-settings-catalog.json" "$destination/data/radio-settings-catalog.json"  # Windows audio helper spawned by remote-audio.cjs.
  cp "$root/data/ftx-ldpc174.json" "$destination/data/ftx-ldpc174.json"
  mkdir -p "$destination/scripts"
  cp "$root/scripts/winaudio-out.ps1" "$root/scripts/native-rigctld.cjs" "$destination/scripts/"
  mkdir -p "$destination/node_modules"
  cp -R "$root/node_modules/satellite.js" "$destination/node_modules/satellite.js"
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

download_node() {
  local platform=$1 archive=$2 checksum_file="$work/SHASUMS256.txt" expected actual
  local base="node-v${node_version}-${platform}"
  curl --fail --silent --show-error --location "https://nodejs.org/dist/v${node_version}/${base}.${archive}" -o "$work/${base}.${archive}"
  curl --fail --silent --show-error --location "https://nodejs.org/dist/v${node_version}/SHASUMS256.txt" -o "$checksum_file"
  expected=$(awk -v file="${base}.${archive}" '$2 == file { print $1 }' "$checksum_file")
  if [ -z "$expected" ]; then echo "No hay checksum publicado para ${base}.${archive}" >&2; exit 1; fi
  actual=$(sha256sum "$work/${base}.${archive}" | awk '{print $1}')
  if [ "$actual" != "$expected" ]; then echo "Checksum incorrecto para ${base}.${archive}" >&2; exit 1; fi
}

build_deb() {
  local deb_arch=$1 node_arch=$2
  local package_root="$work/deb-$deb_arch"
  local node_archive="tar.xz"
  download_node "linux-${node_arch}" "$node_archive"
  mkdir -p "$package_root/opt/radicodex/app" "$package_root/opt/radicodex/runtime/node/bin"
  stage_app "$package_root/opt/radicodex/app"
  tar -xJf "$work/node-v${node_version}-linux-${node_arch}.tar.xz" -C "$work"
  install -m 755 "$work/node-v${node_version}-linux-${node_arch}/bin/node" "$package_root/opt/radicodex/runtime/node/bin/node"
  install -m 644 "$work/node-v${node_version}-linux-${node_arch}/LICENSE" "$package_root/opt/radicodex/runtime/node/LICENSE"
  install -D -m 755 "$root/installers/unix/radicodex" "$package_root/usr/bin/radicodex"
  install -D -m 644 "$root/installers/linux/radicodex.desktop" "$package_root/usr/share/applications/radicodex.desktop"
  # Optional headless station: the unit is shipped but never enabled by the package.
  install -D -m 755 "$root/installers/unix/radicodex-station" "$package_root/usr/bin/radicodex-station"
  install -D -m 644 "$root/installers/linux/radicodex-station.service" "$package_root/lib/systemd/system/radicodex-station.service"
  mkdir -p "$package_root/DEBIAN"
  install -m 755 "$root/installers/linux/radicodex-station.postinst" "$package_root/DEBIAN/postinst"
  cat > "$package_root/DEBIAN/control" <<EOF
Package: radicodex
Version: ${version#v}
Section: hamradio
Priority: optional
Architecture: $deb_arch
Depends: libc6 (>= 2.28), libstdc++6, libatomic1
Provides: bricohams-radio-workspace
Replaces: bricohams-radio-workspace
Conflicts: bricohams-radio-workspace
Maintainer: Bricohams
Homepage: https://bricohams.org
Description: RadiCodex by BricoHams, local radio programming workspace
 RadiCodex by BricoHams local application and Node.js runtime.
 RADIOAFICIÓN · HAZLO TÚ MISMO. Authors: Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina.
 Modified unofficial build; not endorsed by upstream projects (see BRICOHAMS.txt).
EOF
  dpkg-deb --root-owner-group --build "$package_root" "$output/radicodex-${version}-${deb_arch}.deb" >/dev/null
}

build_deb amd64 x64
build_deb arm64 arm64
build_deb armhf armv7l

source_root="$work/arch-source/app"
stage_app "$source_root"
install -D -m 755 "$root/installers/unix/radicodex" "$work/arch-source/radicodex"
install -D -m 644 "$root/installers/linux/radicodex.desktop" "$work/arch-source/radicodex.desktop"
tar -czf "$output/radicodex-${version#v}-arch-source.tar.gz" -C "$work/arch-source" .
arch_sha=$(sha256sum "$output/radicodex-${version#v}-arch-source.tar.gz" | awk '{print $1}')
mkdir -p "$work/arch-package"
cat > "$work/arch-package/PKGBUILD" <<EOF
pkgname=radicodex
pkgver=${version#v}
pkgrel=1
pkgdesc='RadiCodex by BricoHams, local radio programming workspace'
arch=('x86_64' 'aarch64')
url='https://github.com/Brico-Hams/Radio-Web-install'
license=('GPL-3.0-or-later')
depends=('nodejs')
provides=('bricohams-radio-workspace')
replaces=('bricohams-radio-workspace')
conflicts=('bricohams-radio-workspace')
source=("radicodex-\${pkgver}-arch-source.tar.gz::https://github.com/Brico-Hams/Radio-Web-install/releases/download/${version}/radicodex-\${pkgver}-arch-source.tar.gz")
sha256sums=('$arch_sha')

package() {
  install -d "\$pkgdir/opt/radicodex/app" "\$pkgdir/usr/bin"
  cp -R "\$srcdir/app/." "\$pkgdir/opt/radicodex/app/"
  install -m 755 "\$srcdir/radicodex" "\$pkgdir/usr/bin/radicodex"
  install -D -m 644 "\$srcdir/radicodex.desktop" "\$pkgdir/usr/share/applications/radicodex.desktop"
}
EOF
tar -czf "$output/radicodex-${version}-arch.tar.gz" -C "$work/arch-package" .

freebsd_root="$work/freebsd"
stage_app "$freebsd_root/app"
install -m 755 "$root/installers/freebsd/install.sh" "$freebsd_root/install.sh"
install -m 755 "$root/installers/unix/radicodex" "$freebsd_root/radicodex"
tar -czf "$output/radicodex-${version}-freebsd-amd64.tar.gz" -C "$freebsd_root" .

download_node "win-x64" "zip"
windows_root="$work/windows"
stage_app "$windows_root/app"
mkdir -p "$windows_root/runtime"
unzip -p "$work/node-v${node_version}-win-x64.zip" "node-v${node_version}-win-x64/node.exe" > "$windows_root/runtime/node.exe"
unzip -p "$work/node-v${node_version}-win-x64.zip" "node-v${node_version}-win-x64/LICENSE" > "$windows_root/runtime/LICENSE"
install -m 644 "$root/installers/windows/Install.ps1" "$windows_root/Install.ps1"
install -m 644 "$root/installers/windows/Start.ps1" "$windows_root/Start.ps1"
(
  cd "$windows_root"
  zip -qr "$output/radicodex-${version}-windows-x64.zip" .
)

(
  cd "$output"
  sha256sum radicodex-"${version}"-* radicodex-"${version#v}"-arch-source.tar.gz > SHA256SUMS
)
