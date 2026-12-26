# Paquetes del agente y de RadiCodex por sistema operativo, con OTA

Aprobado por el propietario el 16-12 («todas aprobadas menos la de Android, que se mantiene unificada»).

## Qué y por qué
- Dos productos de escritorio para cada sistema operativo:
  - **RadiCodex** (cliente);
  - **RadiCodex Station** (solo el agente de estación remota, sin pantalla, como servicio).
- Ambos se actualizan solos (OTA) desde las publicaciones de GitHub.
- Android no cambia: sigue siendo una sola app, que ya tiene su propio OTA.

## Formatos
| Sistema | RadiCodex | RadiCodex Station |
|---|---|---|
| Windows x64 | MSIX (+ ZIP existente) | MSIX, arranque al iniciar sesión |
| Debian / Raspberry Pi (amd64, arm64, armhf) | .deb existente | .deb con servicio systemd activado |
| Arch | PKGBUILD existente | PKGBUILD con servicio systemd |
| FreeBSD amd64 | tar.gz + install.sh existente | tar.gz + install.sh + servicio rc.d |
| macOS (x64, arm64) | tar.gz + install.sh (nuevo) | tar.gz + install.sh + LaunchDaemon |

- Los dos productos llevan la misma app (`scripts/stage-app.sh`). Station cambia solo la entrada (`remote-station.cjs --headless`) y el servicio.
- **Decisión del implementador:** reutilizar la app entera es más sencillo y seguro que mantener una lista de archivos aparte.

## OTA
- **Qué se publica:** cada versión publica `radicodex-app.tar.gz`, la carpeta `app` con nombre fijo e independiente del sistema.
- **Firma:** la publicación lleva `SHA256SUMS`, `SHA256SUMS.sig` y un `.sig` por archivo, firmados con la **clave OTA** del proyecto (`RADICODEX_OTA_PRIVATE_KEY`, la misma que la de Android). Lo hace `scripts/sign-release.cjs`.
- **Clave en la app:** la pública es la de `ota.js`. Sin firma válida no se instala nada.
- **Linux, FreeBSD y macOS:**
  - El lanzador ejecuta `ota-launch.cjs`, que elige la carpeta de la app: la versión pendiente, la actual o la del paquete.
  - Las versiones descargadas van al directorio de estado: `/var/lib/radicodex/ota` en el servicio y `~/.radicodex/ota` en el cliente. El paquete instalado nunca se modifica.
  - **Station** comprueba cada 6 horas y 2 minutos después de arrancar. Cuando hay una versión firmada, la descarga y la descomprime. Solo reinicia el servicio si la radio no está en TX, y el gestor de servicios lo vuelve a levantar.
  - **El cliente** comprueba al arrancar y aplica la versión en el siguiente arranque.
  - **Confirmación y vuelta atrás:** una versión pendiente pasa a «actual» tras 60 s funcionando. Si falla 3 arranques seguidos, se marca como mala y se vuelve a la anterior.
  - Se guardan la versión actual y la anterior.
- **Windows:**
  - Un MSIX no puede modificarse a sí mismo, así que la OTA la hace Windows con un archivo `.appinstaller` que apunta a `releases/latest/download/…`.
  - Se instala abriendo el `.appinstaller`. Windows comprueba si hay versión nueva al abrir la app y cada 24 h.
  - Para distribuirlo hace falta un certificado de firma de código de confianza (pendiente del propietario). Sin él solo sirve el certificado de prueba local.
- **Qué no se actualiza por OTA:** el runtime de Node. Para cambiarlo hay que reinstalar el paquete. La OTA solo cambia la carpeta `app`.

## Límites conocidos
- **Station en Windows** arranca al iniciar sesión, no como servicio de Windows: `node.exe` no habla con el gestor de servicios y se evita añadir un envoltorio de terceros. Para una estación sin pantalla, usa inicio de sesión automático.
- **macOS:** sin una cuenta de desarrollador de Apple no hay paquete firmado y validado por Apple. El `node` oficial sí viene firmado y validado, y el resto son scripts y JavaScript.
- **CI:** los MSIX se construyen en `windows-latest`. Sin la clave OTA en los secretos de GitHub, la publicación sale sin firmar y la OTA la rechaza (estado «unsigned»).
