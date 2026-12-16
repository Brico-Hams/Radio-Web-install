#!/bin/sh
set -eu

# RadiCodex Station for FreeBSD: installs the app, a "radicodex" service account and the rc.d service, then starts it.
if [ "$(id -u)" -ne 0 ]; then
  printf '%s\n' "Ejecuta este instalador como root: su -c './install-station.sh'" >&2
  exit 1
fi
if [ ! -f ./app/remote-station.cjs ]; then
  printf '%s\n' "No se encuentra ./app/remote-station.cjs. Extrae primero el paquete descargado." >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)' >/dev/null 2>&1; then
  pkg install -y node22
fi

install_root=/usr/local/libexec/radicodex
install -d "$install_root/app"
cp -R ./app/. "$install_root/app/"
install -m 755 ./radicodex-station /usr/local/bin/radicodex-station
install -m 555 ./radicodex_station /usr/local/etc/rc.d/radicodex_station
if ! pw usershow radicodex >/dev/null 2>&1; then
  pw useradd radicodex -d /var/db/radicodex -s /usr/sbin/nologin -c "RadiCodex Station" -G dialer
fi
install -d -o radicodex -g radicodex -m 700 /var/db/radicodex
touch /var/log/radicodex-station.log && chown radicodex:radicodex /var/log/radicodex-station.log
sysrc radicodex_station_enable=YES >/dev/null
service radicodex_station restart
printf '%s\n' "RadiCodex Station en marcha. PIN y direccion de configuracion: /var/log/radicodex-station.log"
