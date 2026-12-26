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
# shellcheck source=stage-app.sh
source "$root/scripts/stage-app.sh"
# Stamped into every staged package.json: OTA (ota-updater.cjs) compares it with the release tags.
export RADICODEX_VERSION="$version"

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

# flavor "client": RadiCodex (desktop app, optional station unit left disabled).
# flavor "station": RadiCodex Station, agent only, service enabled and started; it conflicts with the client package,
# which already carries the same station service (the client user turns it on with systemctl).
build_deb() {
  local deb_arch=$1 node_arch=$2 flavor=$3
  local package_root="$work/deb-$flavor-$deb_arch"
  local node_archive="tar.xz"
  download_node "linux-${node_arch}" "$node_archive"
  mkdir -p "$package_root/opt/radicodex/app" "$package_root/opt/radicodex/runtime/node/bin"
  stage_app "$package_root/opt/radicodex/app"
  tar -xJf "$work/node-v${node_version}-linux-${node_arch}.tar.xz" -C "$work"
  install -m 755 "$work/node-v${node_version}-linux-${node_arch}/bin/node" "$package_root/opt/radicodex/runtime/node/bin/node"
  install -m 644 "$work/node-v${node_version}-linux-${node_arch}/LICENSE" "$package_root/opt/radicodex/runtime/node/LICENSE"
  install -D -m 755 "$root/installers/unix/radicodex-station" "$package_root/usr/bin/radicodex-station"
  install -D -m 644 "$root/installers/linux/radicodex-station.service" "$package_root/lib/systemd/system/radicodex-station.service"
  mkdir -p "$package_root/DEBIAN"
  if [ "$flavor" = station ]; then
    install -D -m 644 "$root/installers/linux/70-radicodex-sdr.rules" "$package_root/lib/udev/rules.d/70-radicodex-sdr.rules"
    install -D -m 644 "$root/installers/linux/radicodex-sdr.conf" "$package_root/lib/modprobe.d/radicodex-sdr.conf"
    install -m 755 "$root/installers/linux/radicodex-station-only.postinst" "$package_root/DEBIAN/postinst"
    install -m 755 "$root/installers/linux/radicodex-station-only.prerm" "$package_root/DEBIAN/prerm"
    cat > "$package_root/DEBIAN/control" <<EOF
Package: radicodex-station
Version: ${version#v}
Section: hamradio
Priority: optional
Architecture: $deb_arch
Depends: libc6 (>= 2.28), libstdc++6, libatomic1, adduser, tar
Conflicts: radicodex
Maintainer: Bricohams
Homepage: https://bricohams.org
Description: RadiCodex Station by BricoHams, remote station agent
 Headless remote station agent (rigctld supervisor and remote agent) as a systemd service,
 with signed over-the-air updates. RADIOAFICIÓN · HAZLO TÚ MISMO.
EOF
    dpkg-deb --root-owner-group --build "$package_root" "$output/radicodex-station-${version}-${deb_arch}.deb" >/dev/null
    return
  fi
  install -D -m 755 "$root/installers/unix/radicodex" "$package_root/usr/bin/radicodex"
  install -D -m 644 "$root/installers/linux/radicodex.desktop" "$package_root/usr/share/applications/radicodex.desktop"
  # Optional headless station: the unit is shipped but never enabled by the client package.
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

for flavor in client station; do
  build_deb amd64 x64 "$flavor"
  build_deb arm64 arm64 "$flavor"
  build_deb armhf armv7l "$flavor"
done

# OTA payload for Linux, FreeBSD and macOS: the app folder alone, under a fixed name so releases/latest finds it.
stage_app "$work/ota-app"
tar -czf "$output/radicodex-app.tar.gz" -C "$work/ota-app" .

source_root="$work/arch-source/app"
stage_app "$source_root"
install -D -m 755 "$root/installers/unix/radicodex" "$work/arch-source/radicodex"
install -D -m 644 "$root/installers/linux/radicodex.desktop" "$work/arch-source/radicodex.desktop"
install -D -m 755 "$root/installers/unix/radicodex-station" "$work/arch-source/radicodex-station"
install -D -m 644 "$root/installers/linux/radicodex-station.service" "$work/arch-source/radicodex-station.service"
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
mkdir -p "$work/arch-station"
sed -e 's/^pkgname=radicodex$/pkgname=radicodex-station/' \
    -e "s/^pkgdesc=.*/pkgdesc='RadiCodex Station by BricoHams, remote station agent (systemd service, signed OTA updates)'/" \
    -e "s/^depends=.*/depends=('nodejs' 'tar')\ninstall=radicodex-station.install/" \
    -e "s/^conflicts=.*/conflicts=('radicodex')/" -e '/^provides=/d' -e '/^replaces=/d' \
    -e '/^package() {/,$d' "$work/arch-package/PKGBUILD" > "$work/arch-station/PKGBUILD"
cat >> "$work/arch-station/PKGBUILD" <<'EOF'
package() {
  install -d "$pkgdir/opt/radicodex/app" "$pkgdir/var/lib/radicodex"
  cp -R "$srcdir/app/." "$pkgdir/opt/radicodex/app/"
  install -D -m 755 "$srcdir/radicodex-station" "$pkgdir/usr/bin/radicodex-station"
  install -D -m 644 "$srcdir/radicodex-station.service" "$pkgdir/usr/lib/systemd/system/radicodex-station.service"
}
EOF
cat > "$work/arch-station/radicodex-station.install" <<'EOF'
post_install() {
  getent passwd radicodex >/dev/null || useradd --system --home-dir /var/lib/radicodex --shell /usr/bin/nologin radicodex
  for group in uucp lock; do getent group "$group" >/dev/null && usermod -aG "$group" radicodex; done
  chown radicodex:radicodex /var/lib/radicodex
  echo "Activa la estacion con: systemctl --now enable radicodex-station  (PIN: journalctl -u radicodex-station)"
}
post_upgrade() { post_install; }
EOF
tar -czf "$output/radicodex-station-${version}-arch.tar.gz" -C "$work/arch-station" .

freebsd_root="$work/freebsd"
stage_app "$freebsd_root/app"
install -m 755 "$root/installers/freebsd/install.sh" "$freebsd_root/install.sh"
install -m 755 "$root/installers/unix/radicodex" "$freebsd_root/radicodex"
tar -czf "$output/radicodex-${version}-freebsd-amd64.tar.gz" -C "$freebsd_root" .
freebsd_station="$work/freebsd-station"
stage_app "$freebsd_station/app"
install -m 755 "$root/installers/freebsd/install-station.sh" "$freebsd_station/install-station.sh"
install -m 755 "$root/installers/unix/radicodex-station" "$freebsd_station/radicodex-station"
install -m 755 "$root/installers/freebsd/radicodex_station" "$freebsd_station/radicodex_station"
tar -czf "$output/radicodex-station-${version}-freebsd-amd64.tar.gz" -C "$freebsd_station" .

# macOS (Intel and Apple silicon): the official Node.js build is signed and notarized; the rest is scripts and JavaScript.
for mac_arch in x64 arm64; do
  download_node "darwin-${mac_arch}" "tar.gz"
  tar -xzf "$work/node-v${node_version}-darwin-${mac_arch}.tar.gz" -C "$work"
  for flavor in client station; do
    mac_root="$work/macos-$flavor-$mac_arch"
    stage_app "$mac_root/app"
    mkdir -p "$mac_root/runtime/node/bin"
    install -m 755 "$work/node-v${node_version}-darwin-${mac_arch}/bin/node" "$mac_root/runtime/node/bin/node"
    install -m 644 "$work/node-v${node_version}-darwin-${mac_arch}/LICENSE" "$mac_root/runtime/node/LICENSE"
    if [ "$flavor" = station ]; then
      install -m 755 "$root/installers/macos/install-station.sh" "$mac_root/install-station.sh"
      install -m 755 "$root/installers/unix/radicodex-station" "$mac_root/radicodex-station"
      install -m 644 "$root/installers/macos/org.bricohams.radicodex-station.plist" "$mac_root/org.bricohams.radicodex-station.plist"
      tar -czf "$output/radicodex-station-${version}-macos-${mac_arch}.tar.gz" -C "$mac_root" .
    else
      install -m 755 "$root/installers/macos/install.sh" "$mac_root/install.sh"
      install -m 755 "$root/installers/unix/radicodex" "$mac_root/radicodex"
      tar -czf "$output/radicodex-${version}-macos-${mac_arch}.tar.gz" -C "$mac_root" .
    fi
  done
done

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
  sha256sum radicodex-"${version}"-* radicodex-station-"${version}"-* radicodex-"${version#v}"-arch-source.tar.gz radicodex-app.tar.gz > SHA256SUMS
)
