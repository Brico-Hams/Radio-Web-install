#!/bin/sh
set -eu

# RadiCodex Station for macOS: installs the app and a LaunchDaemon that starts at boot (no login needed) as the
# user who ran sudo, so the station keeps that user's USB serial access. launchd restarts it after an OTA update.
if [ "$(id -u)" -ne 0 ] || [ -z "${SUDO_USER:-}" ] || [ "$SUDO_USER" = root ]; then
  printf '%s\n' "Ejecuta este instalador con sudo desde tu usuario: sudo ./install-station.sh" >&2
  exit 1
fi
if [ ! -f ./app/remote-station.cjs ] || [ ! -x ./runtime/node/bin/node ]; then
  printf '%s\n' "No se encuentra ./app/remote-station.cjs. Extrae primero el paquete descargado." >&2
  exit 1
fi
install_root=/usr/local/libexec/radicodex
state=/usr/local/var/radicodex
plist=/Library/LaunchDaemons/org.bricohams.radicodex-station.plist
mkdir -p "$install_root" /usr/local/bin "$state"
rm -rf "$install_root/app" "$install_root/runtime"
cp -R ./app ./runtime "$install_root/"
install -m 755 ./radicodex-station /usr/local/bin/radicodex-station
chown -R "$SUDO_USER" "$state"
chmod 700 "$state"
sed -e "s|__USER__|$SUDO_USER|g" -e "s|__STATE__|$state|g" ./org.bricohams.radicodex-station.plist > "$plist"
chown root:wheel "$plist"
chmod 644 "$plist"
launchctl bootout system "$plist" >/dev/null 2>&1 || true
launchctl bootstrap system "$plist"
printf 'RadiCodex Station en marcha. PIN y direccion de configuracion: %s/station.log\n' "$state"
