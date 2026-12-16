#!/bin/sh
set -eu

# RadiCodex for macOS: copies the app and its Node.js runtime to /usr/local/libexec/radicodex.
if [ "$(id -u)" -ne 0 ]; then
  printf '%s\n' "Ejecuta este instalador con sudo: sudo ./install.sh" >&2
  exit 1
fi
if [ ! -f ./app/server.cjs ] || [ ! -x ./runtime/node/bin/node ]; then
  printf '%s\n' "No se encuentra ./app/server.cjs. Extrae primero el paquete descargado." >&2
  exit 1
fi
install_root=/usr/local/libexec/radicodex
mkdir -p "$install_root" /usr/local/bin
rm -rf "$install_root/app" "$install_root/runtime"
cp -R ./app ./runtime "$install_root/"
install -m 755 ./radicodex /usr/local/bin/radicodex
printf '%s\n' "Instalado. Ejecuta radicodex como usuario normal."
