# Estación remota integrada

El desarrollo original BricoHam Remote Station se incorpora como
`remote-station/` a **Bricohams Radio Workspace / RadiCodex**.
Se conserva íntegro el código propio, sus tests, documentos y proyectos móviles,
sin caches, SDK locales, secretos ni binarios de compilación.
La licencia raíz GPL-3.0-or-later y los avisos MIT del componente se conservan;
no se cambian las licencias de dependencias ni de recursos de terceros.

## Cuándo usar cada implementación remota

El proyecto contiene dos estaciones remotas independientes:

| Nombre en la interfaz | Código | Usar cuando |
| --- | --- | --- |
| **Estación remota (host/agente Python)** | `remote-station/`, `station.html` | Necesitas host HTTPS coordinador, agentes headless Python y clientes web/Android/iOS. El cliente Android solo se conecta. |
| **Remote shack (rigctld, desktop)** | `remote-agent.cjs`, `remote-station.cjs`, `remote-relay.cjs`, `remoto.html` (README: «Remote shack») | Quieres controlar una radio por Hamlib `rigctld` desde la app de escritorio/Raspberry Pi, con relé propio, audio Opus y sintonizador FTX-1. |

No comparten puertos ni configuración (la segunda usa `~/.radicodex/`). Los
catálogos de radios y el análisis CAT FTX-1 están duplicados a propósito: no se
han unificado porque los formatos difieren. Las protecciones TX (TX
desactivado por defecto, protección de ROE alta, límites de tiempo de
ATAS/sintonía, parada de emergencia y vigilantes de PTT) se mantienen en ambas.

## Integración y límites

- La navegación web enlaza **Estación remota (host/agente Python)** una sola vez.
  Prepara una URL HTTPS validada
  y abre el cliente servido por el host; no recoge ni envía tokens. La entrada
  **Remote shack (rigctld, desktop)** aparece solo en el escritorio.
- RadiCodex Android incluye una pantalla HTTPS interna: sin puentes JavaScript
  nativos, acceso a ficheros ni contenido mixto. Fija el origen seleccionado,
  rechaza certificados inválidos y solicita permiso únicamente para micrófono.
  Al pasar a segundo plano destruye la página/sesión, sin reconexión automática.
- El cliente Android dedicado y el proyecto iPhone/iPad permanecen en
  `remote-station/apps/web-console/`, con marca, colores, tipografía y recursos
  oficiales BricoHams. iOS requiere Mac/Xcode para compilar y firmar.
- El host coordinador y los agentes headless se ejecutan por separado.
  El [agente Android USB independiente](../remote-station/docs/agente-android-usb.md)
  tiene APK propio, enlace WSS saliente y CAT FTX-1 de solo lectura, con
  selección explícita y diagnóstico ES/EN/FR/PT. Su aceptación OTG física,
  audio, PTT, CW, digitales y accesorios siguen pendientes; no se confunde
  con el cliente ni se presentan esas funciones como implementadas.
  El servidor Node local de firmware **no se publica en Internet** ni se
  convierte en proxy remoto. No se exponen copias/codeplugs ni proveedores.
- No se cambian los conectores USB, memoria, firmware ni funciones nativas
  existentes. Los perfiles CAT de estación son independientes y opt-in.
- Se mantienen identificadores de protocolo, variables `BRICOHAM_*`, paquetes
  Python y application IDs para evitar romper configuración/clientes existentes.
  Se añaden aliases `bricohams-station-host` y `bricohams-station-agent`.

## Compilar y ejecutar

En la raíz, Node 22 y Python 3.12 o superior:

```powershell
npm ci
npm --prefix remote-station/apps/web-console ci
npm run build:station-branding
py -3.12 -m venv remote-station\.venv
remote-station\.venv\Scripts\python.exe -m pip install .\remote-station
npm run build:station
```

Los paquetes de host y agente se generan en `remote-station/dist/` (carpeta local, ignorada por git: los artefactos no están versionados).
En POSIX, utiliza `python3` y `remote-station/.venv/bin/python`.
La [guía de despliegue seguro](../remote-station/docs/despliegue-seguro.md)
describe TLS/CA/hostname, mTLS opcional y secretos separados por rol/enlace.
La [ayuda multilingüe](../remote-station/docs/help/README.md) está integrada
en el cliente HTTPS y los clientes dedicados.

La URL de conexión no contiene tokens, rutas ni parámetros. Debe apuntar al
host HTTPS que sirve la consola compilada, no al puerto del agente.
Para RadiCodex WebView se exige una cadena de certificados confiable para
Android; nunca se omite un error TLS. El cliente dedicado Capacitor requiere
los orígenes exactos documentados en el host.

## Validación y seguridad RF

CAT, audio, PTT, rotores, potencia y ATU conservan sus interlocks y estados
documentados. PTT requiere opt-in y límites independientes; perder el cliente
activa el watchdog, no garantiza una parada física. Comprueba RX en la radio.
No se declara aceptación USB/RF/móvil ni compatibilidad completa por disponer
de un perfil. CW remoto activo, WSJT-X activo, scope nativo FTX-1 y agente
Android headless OTG siguen pendientes; no se simulan como funciones reales.
## Accesorios de estación

La capa de [accesorios de estación](../remote-station/docs/accesorios-estacion.md) supervisa
acopladores y amplificadores externos en el taller Node y en el agente Python
(`GET/POST /api/v1/accessories`). El amplificador arranca en STANDBY y vuelve a STANDBY al
desconectar, con ROE alta, fallo, pérdida de lease, cambio de banda o parada de emergencia.
La sintonía solo se inicia por orden explícita, con 10 W o menos y tiempo limitado.
Los dispositivos sin fuente de protocolo (por ejemplo PGXL) figuran como `pendiente de fuente`.

## Diagnostico

Todos los componentes disponen de registro tecnico minimizado y opciones de envio
con consentimiento. Consulta [diagnostico y privacidad](DIAGNOSTICS.md) para el
contrato cerrado, receptor HTTPS, roles, retencion y diferencias entre clientes.

### Biblioteca nativa compartida Android

`android/station-core` contiene el registro minimizado y el validador HTTPS antes
acoplados a RadiCodex. Conserva el paquete Kotlin publico para no alterar llamadas
ni pantallas existentes; recibe componente/version explicitamente, valida ambos
contra el contrato y rechaza cambios de identidad durante una misma aplicacion.
Los informes almacenados de otro componente o version no se reenvelopan como propios.
El contrato generado se incorpora como asset de la biblioteca a cada APK consumidor.
El envio sigue desactivado por defecto y las credenciales permanecen solo en memoria.
No es todavia un agente Android OTG ejecutable: USB, servicio y enlace al host
siguen pendientes. El APK RadiCodex conserva su identidad y cliente HTTPS existente.
Las pruebas de biblioteca y de conexion/diagnostico RadiCodex pasan, junto a ambos
lints y build APK. Se verifican los 53 recursos generados, firma debug v2 y contrato
JSON dentro del APK actualizado. La revision de seguridad limitada a esta extraccion
no encuentra vulnerabilidades confirmadas; no certifica el producto completo.

## Fuentes upstream y primera comprobacion USB FTX-1

Se revisaron fuentes publicas GitLab y enlaces a Hamlib mantenido, sin acceder
a Patreon privado/de pago ni ejecutar codigo descargado. Patreon no proporciono
contenido verificable; la busqueda GitLab es acotada, no un inventario completo.
Los [bugs Yaesu](../remote-station/docs/hardware/yaesu-cat.md),
[riesgos Xiegu](../remote-station/docs/hardware/xiegu-candidates.md) y
[restricciones OpenGD77](../remote-station/docs/hardware/opengd77-usb.md)
documentan evidencia, licencias, candidatos y limites sin copiar codigo/tablas.
FTX-1 exige ahora ID0840 antes y despues de ajustes de frecuencia/modo/potencia;
modelo incorrecto o identidad perdida impiden confirmar el ajuste, sin reintento.
Pasan **230 pruebas Python**, Ruff y verificacion de los 53 recursos generados.

La [comprobacion USB real](../remote-station/docs/hardware/ftx1-spa1.md) resolvio
driver ausente con un paquete oficial firmado y verifico 15 consultas por la
interfaz Enhanced a 38400/8N1, sin setters ni TX. IF devuelve P10=3 no documentado
en 2508-C: se rechaza y PTT sigue bloqueado cuando no puede comprobar estado
seguro. No se declara aceptacion RF, audio, reconexion, firmware ni producto completo.
Wheel y ZIPAPP actualizados se verificaron fuera del arbol fuente: rechazan un
ID de otro modelo sin setters y leen ID0840 en la unidad USB real. El bundle
compartido sigue identico en wheel y APK dedicado; los cuatro SHA256 coinciden.
La revision de seguridad acotada a la guarda de identidad FTX-1 no encontro
vulnerabilidades confirmadas; no es una certificacion global.

## Escritorio operativo

El cliente compartido web/Android/iPhone/iPad presenta los controles del agente
antes de catalogos y referencias de protocolos. Los enlaces CAT/PTT/rotor/potencia/
logbook desplazan la pagina; no emiten comandos ni cambian permisos o sesiones.
La tarjeta del coordinador no autoriza TX y la demostracion permanece identificada.
Los componentes conservan sus keys, handlers y mecanismos de cierre.

El [estudio comparativo de UX](RADIO_UX_RESEARCH.md) documenta fuentes publicas,
decisiones originales y limites. No es una copia de productos comerciales,
un ranking de usuarios ni una aceptacion visual/hardware. Los controles principales
tienen un minimo de 44 px; quedan pendientes comprobaciones tactiles y visuales.
Este paso no termina el rediseño de todas las pantallas nativas del Workspace.
El portal organiza radio/agente, host y operacion en tres pasos, sin red ni
almacenamiento de credenciales. En RadiCodex, la configuracion se pliega durante
la conexion sin recrear WebView; desconexion y estado permanecen visibles.
Al desconectar o pasar a segundo plano vuelve la configuracion, sin reconectar.

## Verificacion de esta integracion

- Destino Node: **483 pruebas correctas**, incluidos instaladores, traducciones,
  contratos de diagnostico, origen local y entrega HTTPS real.
- Host/agente Python: **212 pruebas correctas** y Ruff sin errores.
- Cliente compartido: **61 pruebas correctas**, lint y build TypeScript/Vite.
- RadiCodex: seis pruebas enfocadas de conexion/diagnostico, build APK y lint.
- Cliente Android dedicado: APK compilado y lint; proyectos Android/iOS
  sincronizados con el mismo cliente compilado.
- Ambos APK son **debug**, con firma APK v2 verificada: no firma de produccion.
- Wheel instalado fuera del arbol fuente: modulo de diagnostico, CLI y consola
  empaquetada verificados. ZIPAPP headless ejecutado con `--help`.
- Revision de seguridad limitada al diagnostico: sin vulnerabilidades
  confirmadas. No es una certificacion del resto del producto.
- Validacion visual con navegador integrado bloqueada por timeout CDP.
  El comportamiento del panel Workspace se comprueba mediante pruebas DOM,
  sin atribuirles una comprobacion visual.

Incremento CAT posterior: FTX-1 incorpora lecturas KS/KP/KR/BI cotejadas con
el manual primario, sin keying ni escritura de memorias. Pasan 23 pruebas Python
enfocadas y diez de cliente sobre conexion, navegacion y perfiles regenerados;
Ruff, lint/build y verificacion de los 53 recursos generados correctos.
Wheel y ZIPAPP ejecutan los decoders empaquetados; bundle compartido identico
en wheel, APK y assets Android/iOS, comprobado por SHA256.

Los paquetes se encuentran en `remote-station/dist/`: subdirectorios `agent/`
y `host/`, mas los dos APK debug. `SHA256SUMS` permite comprobar integridad.
La aceptacion fisica USB/RF, pruebas en dispositivos moviles, compilacion/firma
iOS y funciones expresamente pendientes no quedan cubiertas por estos resultados.

## Ampliacion Yaesu, OpenGD77 y nuevos candidatos

- Siete Yaesu del catalogo tienen consultas CW documentadas de solo lectura.
  FT-710, FT-991A, FTDX10, FTDX101D/MP y FTDX3000 incorporan ajustes opt-in de
  frecuencia, modo y consigna de potencia por modelo. ID correcto, RX, acoplador
  no ocupado, limite local, deduplicacion y readback se verifican sin habilitar TX.
  FTDX101MP admite hasta 200 W de consigna; los otros seis no heredan ese limite.
  FT-991A y FTDX3000 no inventan MD1: modo secundario null y control deshabilitado.
  [Manuales, paginas y restricciones](../remote-station/docs/hardware/yaesu-cat.md).
- Se integran 13 perfiles experimentales de
  [identificacion OpenGD77 USB CPS](../remote-station/docs/hardware/opengd77-usb.md)
  en el agente headless y la consola compartida. Solo INFO, sin entrar/salir de
  CPS, escribir memoria, transmitir ni inferir CAT RF. Se rechazan firmware/modelo
  desconocidos; las builds antiguas sin R9 no se presentan como compatibles.
  La programacion/pantalla local original del Workspace se conserva.
- [Xiegu y Lab599 investigados](../remote-station/docs/hardware/xiegu-candidates.md)
  se agregan como candidatos sin transporte: las direcciones, framing y detalles
  de respuesta pendientes no se adivinan desde Icom, Kenwood o Hamlib.
  El catalogo contiene 68 candidatos, no 68 radios certificadas.
- [FlexRadio SmartSDR](../remote-station/docs/FLEX-SMARTSDR-API.md): cliente
  `smartsdr_protocol.py` / `smartsdr-core.cjs` (descubrimiento, sesion TCP 4992,
  medidores VITA-49, TX guardado y desactivado por defecto). Panadapter y
  cascada VITA-49: pendiente de fuente.
- Verificacion final: **223 pruebas Python**, **66 del cliente** y **44 Node
  enfocadas** correctas; Ruff, lint y build correctos. Un aborto transitorio
  WinError 10053 de una prueba rotor se repitio aisladamente y la suite completa
  posterior paso, sin cambiar el controlador ni los limites HTTP.
- ZIPAPP y wheel actualizados se ejecutaron fuera del arbol fuente; los dos APK
  debug verifican firma v2. SHA256SUMS coincide con los cuatro paquetes. El bundle
  actual coincide byte a byte entre wheel, APK dedicado y assets Android/iOS.
  RadiCodex conserva su APK: carga la interfaz actual desde el host HTTPS,
  no incorpora un motor CAT nuevo en la WebView.
- La publicacion sigue bloqueada: HTTPS no dispone de credenciales y SSH rechaza
  autenticacion publickey. Se verifico la clave oficial de github.com en un archivo
  aislado, sin modificar perfiles SSH ni desactivar comprobacion de host.

Estos incrementos no finalizan CW activo, WSJT-X activo/broker CAT, agente Android
USB OTG independiente, firma iOS/produccion ni aceptacion fisica multiplataforma.

## Idiomas de los controles operativos

Frecuencia/modo y potencia/acoplador utilizan el selector ES/EN/FR/PT del cliente
compartido, incluidos errores y avisos de seguridad. Cambiar idioma conserva
lecturas, valores editados, limites y permisos; no remonta controles ni emite
peticiones CAT. Las referencias tecnicas enlazadas mantienen su idioma original.

Verificacion: **72 pruebas del cliente**, lint y TypeScript/Vite correctos;
seis casos nuevos comprueban cambios de idioma con SUB sin modo y el limite
200 W de FTDX101MP, sin alterar restricciones. Wheel reinstalado fuera del arbol
fuente y APK dedicado recompilado con lint y firma debug v2 verificados.
El bundle coincide por SHA256 en wheel, APK y assets Android/iOS; SHA256SUMS
se actualiza para los dos paquetes afectados. ZIPAPP y APK RadiCodex no cambian.
No se atribuye compilacion iOS, aceptacion fisica ni firma de produccion.

## Ordenes WSJT-X limitadas

El agente y el host incorporan POST autenticado para Replay y Halt Tx,
exclusivamente con `--enable-wsjtx-safe-commands` local. La consola compartida
web/Android/iPhone/iPad ofrece ambas acciones en ES/EN/FR/PT. No hay inicio TX,
Reply, Free Text ni Configure; el broker CAT y la operacion digital completa
siguen pendientes. Consulta [activacion y limites UDP](../remote-station/docs/agente-cat-wsjtx.md).

Los [dispositivos de estacion](../remote-station/docs/dispositivos-estacion.md)
(relés Digital Loggers y Waveshare Modbus, rotores DCU-1/Rotor-EZ/RT-21) se
manejan con confirmación, sin conmutar radio/PA al transmitir y con parada
siempre permitida. Rutas de señal y equipos sin protocolo público: "pendiente de fuente".

El primer origen loopback Heartbeat/Status queda fijado hasta reiniciar el
agente. Se rechazan origen distinto, instancia caducada/cerrada, campos no
admitidos y IDs repetidos; Replay tiene limite de una solicitud por segundo.
Esto no autentica el proceso WSJT-X. La entrega siempre declara
`sent_unconfirmed` y no confirma parada RF; la UI requiere nueva consulta
tras error, sin reintentos. Mantener protecciones fisicas y comprobar RX.

Verificacion: **228 pruebas Python** y **74 del cliente** correctas,
incluido POST por dos enlaces TLS validados, CORS y rechazo de una respuesta
que pretenda confirmar parada RF. Ruff, lint, TypeScript/Vite y 53 recursos
generados correctos. Un timeout de diagnostico Workspace en la ejecucion
concurrente se repitio aisladamente y despues en la suite completa con dos
workers; ambas pasaron sin cambiar ese test ni sus limites.

Wheel y ZIPAPP ejecutados fuera del arbol fuente; APK dedicado con build,
lint y firma debug v2 correctos. Bundle identico en wheel/APK/assets Android/iOS
y SHA256SUMS actualizado. Revision de seguridad limitada a este incremento
y sus helpers de autenticacion/TLS: sin vulnerabilidades confirmadas.
No certifica todo el producto, WSJT-X en ejecucion real ni hardware.

## Ajustes remotos de menu

El modelo compartido (`radio-settings.cjs`, `data/radio-settings-catalog.json`) lista por radio
cada ajuste con id, tipo, rango, comando de lectura/escritura y fuente. El agente Node expone
`GET /api/settings`, `GET /api/settings/value?id=` y `POST /api/settings`; solo el FTX-1 tiene
mapa de menu EX con fuente (`ftx1-menu.js`). Cada escritura exige rol operador, lee el valor
actual como copia, valida el rango, escribe, relee y compara, y restaura la copia si no coincide.
Se rechaza durante TX, con una sola escritura a la vez, limite de frecuencia y registro de auditoria.
Nunca se escriben calibracion, reset, region/limites TX, velocidad/parada/timeout CAT ni puertos USB.
Lo que no tiene fuente figura como "pendiente de fuente" y solo lectura; las radios solo con codeplug
remiten al editor de escritorio. No transmitas sin carga o antena adaptada.

### Escritura de todos los menus y desbloqueos del titular

Todos los menus soportados se pueden escribir. Si el manual da rango, se valida; si no lo da, el valor
debe tener la misma forma que el que la radio tiene ahora (misma longitud, digitos donde habia digitos,
sin `;` ni `\`). Toda escritura sin rango se marca "sin comprobar en esta radio": copia, escritura,
relectura y restauracion si no coincide. En Elecraft (K3/K3S/KX3/KX2) la radio no comprueba el rango
de `MP`: el agente solo admite 000-255 y nunca escribe si el menu esta abierto en la radio.

Siguen cerrados, por grupos, los ajustes de riesgo: `tx-region` (limites y bandas TX), `tx-safety`
(TOT, PTT, lineal, transverter, tonos de prueba), `link-serial` (velocidad y puertos CAT/USB/IP),
`auto-off` (apagado automatico), `calibration-reset` (calibracion, reset, opciones), `power`
(potencia) y `keying` (manipulacion, VOX, break-in, acoplador). Solo el titular de la estacion los
abre, editando su `remote-agent.json` local, por ejemplo `"menuUnlocks": ["link-serial"]`; no hay API
que lo cambie. Un grupo desbloqueado se trata como TX: exige permiso de transmision y la escritura
sigue con copia y restauracion. Los limites TX del agente (rangos, inhibicion, TX-52, emergencia) no
cambian con `menuUnlocks`.

Las Icom IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100,
IC-9700 e IC-R8600 tienen su mapa de menu `1A 05` en `data/icom-civ-menus/`, sacado de la tabla de
ordenes CI-V de cada manual (`scripts/build-icom-civ-menus.cjs`; los manuales se quedan en local). Las
filas con valor de varios campos quedan solo lectura. Se cierran con los mismos grupos y ademas: retardo
TX (protege el lineal), CI-V/transceive/eco (`link-serial`), TX automatico GPS/datos DV y envio de
memorias (`keying`), y todo item con una opcion "TX Limit" (`tx-region`). La IC-7200 no trae tabla.

**Gestor CI-V (USB).** Para escribir estos menus el agente v2 pone un gestor CI-V delante de Hamlib: el
gestor abre el COM (DTR y RTS bajos salvo `dtr_state`/`rts_state=ON`) y Hamlib entra por
`rigctld -r 127.0.0.1:<port>`. Una sola cola y una orden en el cable a la vez; el fin de TX se adelanta a
todo, y un inicio de TX de Hamlib espera como mucho 1 s a que termine la escritura de un menu (si no, la
escritura se abandona sin restaurar a ciegas y se anota). Antes de escribir, la radio debe contestar a
`1C 00` que esta en RX; despues se relee y, si no coincide, se restaura. Solo salen tramas `1A 05` del
mapa. Se usa con Icom por USB con mapa, PTT por CAT (no `ptt_type=RTS/DTR`) y el modulo `serialport`
instalado; si no, arranca como antes, los menus quedan en solo lectura y el registro dice el motivo
(`ptt-line`, `no-serialport`, `no-map`...). `civaddr=0x..` en `setConf` cambia la direccion CI-V.
Lo que hace Hamlib (frecuencia, modo, PTT) cuenta como validado; las escrituras `1A 05` siguen "sin
comprobar en radio real" hasta una prueba con el titular presente:
`RADICODEX_HIL_ICOM=COMn RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs`
(lee 3 ajustes y cambia uno y lo devuelve; nunca transmite). Los instaladores incluyen
`serialport` (Windows, macOS y Linux; en FreeBSD no hay versión y Hamlib sigue abriendo el puerto).

En el agente Python (`remote-station/bricoham_station_agent/menu_settings.py`) el FTX-1 expone el mismo
modelo con `POST /api/v1/radio-settings` (`menu_list`, `menu_read`, `menu_write`); la escritura exige
`menu_write_enabled: true` en `--radio-settings-config` (apagado por defecto) y el panel React lo muestra.
Los items "MAX POWER", REGION/LIMITES TX, CALIBRACION, reset, CAT, USB/TUN-LIN, AUTO POWER OFF y
TX timer son solo lectura; una respuesta `?;` significa "no disponible", no un valor. Las respuestas
reales del banco (`EX0104133;`, `EX030503100;`, `EX050109;` -> `?;`) son fixtures de prueba.
IC-705: la app Android (pantalla Radio, CI-V por USB, boton "Ajustes de la radio (CI-V)") lee y edita los ajustes
`1A 05 <sub>` de la guia CI-V de la IC-705 rev. 6 (paginas impresas 2 y 5-8; la guia es local y nunca se versiona)
con la misma escritura segura (`RigSettings.kt`, tabla comprobada contra `data/radio-settings-catalog.json`).
Temporizador de TX, bloqueo de PTT, PTT del acoplador, salidas SEND/manipulador, potencia maxima de TX, pitido de
borde de banda, apagado automatico, elementos del enlace CI-V/USB y REF adjust son solo lectura; los elementos
compuestos 0001 y 0046 son pendiente de fuente. Los agentes Node y Python listan el modelo de la IC-705 solo en
lectura porque alli no hay ruta CI-V cruda con fuente. Las consolas web de Android reutilizan la pestana Ajustes
del agente Node.
## Operación remota ampliada

El agente Node (`remote-agent.cjs` + `remote-ops.cjs`) añade invitados con token propio
y permisos por radio (bandas y potencia máxima aplicadas en el agente), historial TX con
exportación CSV, apagado remoto solo donde hay fuente (FTX-1 `PS0`, con confirmación),
escucha pública opcional (desactivada por defecto), aviso de actualizaciones firmadas
(nunca instala sin consentimiento) y PWA instalable. No transmita sin carga o antena adaptada.

## Idiomas sin interrumpir controles activos

PTT, rotor, audio RX y el panel CAT/WSJT-X comparten ES/EN/FR/PT, incluidos
avisos de seguridad y errores locales de trama. Los callbacks de parada y
renovacion mantienen su identidad al cambiar idioma; no se reinicia la lease,
se envia START/MOVE/STOP ni se recrea la grafica de audio por ese cambio.
Las respuestas tecnicas del agente y errores externos conservan su formato/idioma.

**89 pruebas del cliente**, lint y TypeScript/Vite correctos. Los nuevos casos
comprueban PTT/rotor activos con renovacion y parada posterior, ausencia de
comandos nuevos al cambiar idioma, conservacion de AudioContext/nodo/peticion,
errores de trama traducibles sin reabrir audio y seleccion CAT conservada.
El microfono TX preparado tambien conserva instancia y sesion al cambiar
idioma; perder foco sigue cerrandolo y solicitando RX.
La comprobacion inicial detecto traduccion visual diferida en el helper; se
separaron traduccion de render y callback estable antes de validar la suite completa.
Wheel reinstalado fuera del arbol fuente y APK dedicado recompilado con lint
y firma debug v2 comprobados. El mismo bundle aparece en wheel/APK/Android/iOS
y SHA256SUMS coincide con los cuatro paquetes. ZIPAPP y APK RadiCodex no cambian.
No se atribuye aceptacion fisica/movil ni compilacion/firma iOS.

## SDRangel dentro de la estación

Conecta el receptor SDR al equipo de la estación, entra en el panel con el PIN y abre **Ajustes → SDRangel: receptor y espectro**. Elige la radio y pulsa **Instalar y activar SDRangel**. Reconoce RTL-SDR, HackRF, Airspy y Airspy HF+. Un SDRplay necesita antes la API de sdrplay.com.

| Sistema | Qué hace el agente | Ventana |
|---|---|---|
| Windows | Descarga la versión oficial 8.4.0 (424 MB), comprueba su huella SHA-256, la instala y pone el controlador WinUSB del receptor | Sí |
| Ubuntu 22.04, 24.04 y 26.04 con escritorio (PC); Ubuntu 26.04 (ARM de 64 bits) | Descarga el paquete oficial 8.4.0, comprueba su huella, lo instala y da acceso al receptor | Sí |
| Debian de pruebas, Kali y otros con `sdrangel` en su repositorio | Instala el paquete del propio sistema y da acceso al receptor | No |
| macOS 15 o posterior con procesador Apple | Descarga la aplicación oficial 8.4.0 (542 MB), comprueba su huella y la copia en las aplicaciones de tu usuario. No necesita controlador | Sí |
| Otros Linux, Raspberry Pi OS estable, FreeBSD y Mac con Intel | No instala nada. Instala SDRangel tú y pulsa el botón: el agente lo abre y lo configura | Según el paquete |

Windows y Linux piden una vez el permiso de administrador en la pantalla del equipo. En un Linux sin pantalla no hay dónde aceptarlo: instala `sdrangel` desde su terminal y pulsa después el botón. El paquete `radicodex-station` ya da acceso a los receptores; desconecta el receptor y vuelve a conectarlo tras instalarlo.

Desde entonces SDRangel se abre y se cierra con la estación. El agente abre el receptor, sigue la frecuencia de la radio y muestra el espectro en la consola de los operadores. La API y el espectro de SDRangel escuchan solo en `127.0.0.1`.

SDRangel y FoxSDR no pueden usar el mismo receptor a la vez. El agente solo abre receptores: lo que transmitas desde la ventana de SDRangel queda fuera de los límites de la estación. No conectes el receptor sin protección a la antena con la que transmites.

### El receptor como una radio más

En **Radios**, pulsa **Añadir el receptor SDR**, reinicia el agente y da permiso a los operadores en **Operadores**. Después elige `rtl-sdr` en **Ajustes → SDRangel** y actívalo; si SDRangel ya estaba activado para otra radio, desactívalo antes. Los operadores cambian la frecuencia y el modo (LSB, USB, CW, AM, FM y FM de radiodifusión) y oyen el receptor desde la consola. Solo recibe: el agente rechaza cualquier intento de transmitir con él.

SDRangel necesita una salida de sonido en el equipo. El agente nunca elige la tarjeta de sonido de una radio, para que ese sonido no salga al aire, y tampoco usa ninguna tarjeta USB, porque podría ser de una; si no hay otra, el receptor funciona sin sonido. Para no oírlo en el equipo, baja SDRangel en el mezclador de volumen.

## Acceso a FoxSDR

### FoxSDR gestionado por el agente RadiCodex

En Windows, entra en el panel con el PIN, abre **Ajustes → FoxSDR**, elige la radio, acepta la licencia y pulsa **Instalar y activar FoxSDR**. El agente descarga la versión oficial, comprueba su huella SHA-256, la instala para tu usuario, activa su web solo en `127.0.0.1` y la arranca. Desde entonces FoxSDR se abre con la estación y se cierra con ella. FoxSDR es gratis solo para uso no comercial y necesita un receptor SDR, conectado al PC o por red.

En Linux, o si prefieres hacerlo a mano, instala el ejecutable oficial de FoxSDR y abre FoxSDR una vez con la cuenta del agente. En **EXTEND → Web access**, habilita HTTP en `127.0.0.1` y elige su puerto. Cierra FoxSDR y registra el ejecutable desde la carpeta de RadiCodex:

```sh
node remote-foxsdr.cjs "<directorio-configuración-agente>" "<ruta-ejecutable-foxsdr>" 8080 "<id-radio>"
```

Sustituye el puerto por el seleccionado en FoxSDR. El instalador de integración guarda `foxsdr-service.json` en la configuración del agente. En el siguiente arranque, el agente central inicia FoxSDR si la radio pertenece a la estación y detiene su proceso al cerrar. La consola web de LAN y Desktop consultan el receptor en **Ajustes → FoxSDR** mediante su sesión RadiCodex. El panel actual muestra estado, frecuencia, modo y señal.

Esta modalidad requiere una sesión gráfica para el ejecutable de FoxSDR. En Windows, inicia el agente desde la sesión del usuario. En Linux, la sesión que ejecuta el agente debe tener acceso al servidor gráfico y al SDR. El módulo registra un ejecutable instalado por separado. [Distribuciones oficiales de FoxSDR](https://github.com/wonderingStars/foxsdr/releases).

### Alojar el agente RadiCodex dentro de FoxSDR

El [módulo nativo RadiCodex](../integrations/foxsdr/README.md) se carga en FoxSDR y añade su propio panel. Desde FoxSDR se inicia y detiene el agente central. El agente mantiene su proceso Node separado, vinculado al módulo mediante una tubería de control que solicita el cierre al descargarse FoxSDR.

### Panel nativo de recepción

1. En el equipo del agente central multioperador, inicia FoxSDR y activa **EXTEND → Web access** en `127.0.0.1`. Usa un puerto dedicado.
2. Configura `RADICODEX_FOXSDR_PORT` con ese puerto y `RADICODEX_FOXSDR_RADIO` con el identificador de la radio que debe habilitar la lectura. Reinicia el agente con esas variables en su entorno.
3. En Desktop o en el cliente web del agente en la LAN, empareja la estación y abre esa radio. En **Ajustes → FoxSDR → Consultar FoxSDR** se muestran estado, frecuencia, modo y nivel. El agente consulta el endpoint local y el cliente conserva el transporte autenticado de RadiCodex. Se requiere permiso de escucha para la radio asignada.

El panel usa el contrato de `GET /api/status` de FoxSDR y muestra telemetría de recepción. Audio, espectro, sintonía y el empaquetado del ejecutable FoxSDR quedan fuera de esta implementación. [Código fuente del endpoint](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

En FoxSDR, activa **EXTEND → Web access** y copia la URL que muestra. Pégala en **FoxSDR** dentro del panel del agente o del cliente de escritorio. Ambos aceptan HTTP para un servicio en loopback del PC donde se abre la página, o HTTPS para acceder desde otro equipo. FoxSDR conserva su propia sesión y presenta sus controles, audio y espectro en otra pestaña. [Manual de FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/MANUAL.md).

En OpenWebRX+, configura `foxsdrUrl` en el plugin RadiCodex para mostrar el mismo acceso HTTPS. OpenWebRX+ conserva su propia fuente SDR. Compartir I/Q, sincronizar la sintonía y aplicar permisos RadiCodex a las acciones internas de FoxSDR requieren una integración adicional.

### Requisitos para incrustar FoxSDR

La interfaz web de FoxSDR publica `X-Frame-Options: DENY` y `frame-ancestors 'none'` en su documento principal. Estos encabezados impiden montar la interfaz original en un panel del agente, escritorio u OpenWebRX+. FoxSDR usa además una cookie de sesión `SameSite=Strict`, por lo que un panel alojado en otro sitio necesita verificar el inicio de sesión además de la carga del documento. [Servidor web de FoxSDR, revisión consultada](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

| Componente | Diseño de la integración embebida |
| --- | --- |
| Agente RadiCodex | Ejecutar FoxSDR en el equipo que tiene el SDR. Servir su interfaz en un origen HTTPS dedicado. Para incrustarla, usar una compilación de FoxSDR con lista explícita de orígenes padre y autorizar únicamente ese origen en el `frame-src` del agente. |
| RadiCodex Desktop | Usar una vista nativa aislada, con FoxSDR como documento principal de esa vista y su propia sesión. El cliente actual sirve su interfaz en el navegador local, así que esta opción requiere un contenedor de escritorio. Puede consumir el FoxSDR alojado en el agente también desde macOS. El upstream documenta compilaciones de FoxSDR para Windows y Linux. |
| OpenWebRX+ | Montar un módulo del receptor que cargue el panel de FoxSDR cuando ambos servicios estén en el mismo sitio HTTPS, con orígenes distintos, y FoxSDR autorice expresamente al origen de OpenWebRX+. Probar el acceso con la cookie real. El módulo de interfaz y la fuente I/Q de OpenWebRX+ son componentes distintos. |

Para aceptar el panel integrado hay que probar inicio y cierre de sesión dentro del panel, audio tras interacción del usuario, permisos de sintonía, reconexión y bloqueo cuando el panel se carga desde un origen ajeno. Para el escritorio se requiere comprobar estos flujos con la aplicación empaquetada en Windows, Linux y macOS. [Compilación de FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/BUILDING.md).

Para Hermes‑Lite 2 con placa N2ADR, la [guía del acoplador LDG AT-1000 Pro II](../remote-station/docs/hardware/network-radio-protocols.md#acoplador-ldg-at-1000-pro-ii-con-hl2-io-board) describe el cableado, el puente Thetis propuesto y la validación del ajuste remoto.

## (tr)uSDX: audio por el mismo cable USB

La (tr)uSDX no tiene tarjeta de sonido, pero desde el firmware 2.00t puede enviar y recibir audio por su puerto CAT. **Está probado con una (tr)uSDX real y una carga ficticia: control, sonido recibido, un tono de 12,6 segundos y la parada. Faltan una señal real con antena, la voz y un FT8 decodificado por otra estación.**

1. En el panel, añade la radio «DL2MAN (tr)uSDX» por USB, a 115200 baudios.
2. En «Entrada de audio RX del agente» aparece `cat:usb`. Déjalo así: vale para recibir y para transmitir.
3. Guarda y reinicia el agente. Hace falta ffmpeg, como con cualquier otra radio.

- **Un solo dueño del puerto.** El agente abre el COM con DTR y RTS bajos y Hamlib entra por él. No abras a la vez otro programa en ese puerto.
- **Altavoz.** Mientras alguien escucha por la estación, el altavoz de la radio queda en silencio. Vuelve al dejar de escuchar.
- **Modos.** Voz, FT8 y FT4 salen con la radio en USB o LSB; no tiene modo DATA. La calidad es de 8 bits.
- **Fin de transmisión.** El agente repite la orden de recibir hasta que vuelve a llegar el sonido de la radio, que solo lo envía cuando recibe, también si se desconecta el cable y se vuelve a conectar. **Si el cable se suelta mientras transmite, la radio puede seguir transmitiendo: apágala.** Su CAT no documenta ningún límite de tiempo.
- **Sin medida de ROE.** La radio no la da por CAT, así que el agente no puede cortar por ROE alta. Prueba con carga o con una antena ya ajustada.
- **Si no hay audio**, mira el registro: `no-serialport` (falta el módulo `serialport`), `baud` (la velocidad no es 115200) o `ptt-line` (el PTT está puesto en RTS o DTR).

Las ideas de este apartado vienen de [truSDX-Linux](https://github.com/miltonics/truSDX-Linux) (MIT, SQ3SWF, PE1NNZ y colaboradores) y de la [documentación de DL2MAN](https://dl2man.de/5-trusdx-details/).

## QMX y QMX+: panel propio, tonos y CW

Parte de este código viene de [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG, GPL-3.0). La lectura está comprobada en una QMX real con firmware 1_04_010 (frecuencia, modo, S-meter, pantalla, reloj y menús); **el FT8 y el FT4 también se han transmitido con esa radio (hasta 3,7 W en 14,200 MHz, con carga ficticia); la voz y la CW solo están probadas con una radio simulada**.

- **Modo y medidores.** El agente lee de la propia radio el modo, el S-meter, la potencia, la ROE, el volumen y la ganancia de RF, porque Hamlib no los da para esta radio. La protección por ROE ya funciona con la QMX.
- **Panel de la QMX** (pestaña Radio): pantalla de la radio, CW que ella decodifica, atenuación del AGC, protección por ROE, RIT, posición GPS y reloj. «Aplicar RIT» y «Poner el reloj en hora UTC» necesitan el control. La protección por ROE solo se muestra: se quita en la propia radio, después de revisar la antena.
- **CW.** El texto sale por el manipulador de la radio (`KS` y `KY`), con la radio en CW. Vale con el ajuste «KY TS480» activado o desactivado: el agente lo detecta y usa el formato que toca. La CW remota viene apagada: en **Transmisión**, marca **Permitir CW remota** y pulsa **Activar TX**.
- **FT8 y WSPR sin cable de audio.** En modo DATA la QMX genera los tonos por CAT. FT4 necesita una salida de audio, porque sus tonos son demasiado cortos; la tarjeta de sonido de la QMX debe estar en el PC sin silenciar y al 100 %, porque por debajo del 80 % la radio no da potencia (parpadea una «E» en su pantalla). El preflight cambia solo a CW o DATA para cada prueba y al terminar vuelve al modo anterior. La QMX no informa de la potencia ajustada, así que la estación cuenta la nominal: el límite del preflight y el del operador deben ser iguales o mayores.
- **Corte de seguridad.** Al transmitir, el agente activa el límite CAT de la radio: si el PC o el USB dejan de responder, la QMX vuelve sola a recepción a los 5 segundos. Hace falta el firmware 1_02_006 o posterior.
- **Voz por USB.** En el menú de la radio, **SSB → Input** debe estar en **Auto** o **USB**. En «Ext. mic» la radio transmite el micrófono e ignora el sonido del PC.
- **Bloqueo por ROE.** Si la QMX mide una ROE mayor que su límite, se bloquea y deja de dar potencia. Mientras dure, la estación no transmite y lo avisa. Revisa la antena o la carga y quita el bloqueo en la radio: apágala y enciéndela, o entra en su menú y sal.

Con cualquier radio:

- **WSPR** (pestaña Digitales): escribe indicativo, locator de 4 caracteres y potencia en dBm, por ejemplo `EA5XXX IM98 37`. Cada pulsación emite una vez, unos 110 segundos seguidos. No hay baliza automática. Usa la validación FT8 del preflight.
- **Decodificador CW** (pestaña CW): lee en el navegador el CW del audio recibido.
- **Copia de ajustes** (pestaña Radio): guarda en un archivo los ajustes que se pueden cambiar y los restaura después. Antes de escribir muestra los cambios y pide confirmación. No incluye la potencia ni los ajustes de contraseñas o wifi.

<!-- remote-parity:start -->
## Paridad de funciones remotas por radio

La matriz `data/remote-feature-parity.json` lista cada radio del catalogo remoto y cada perfil Android contra las funciones base. Una funcion marcada ✔ o ◐ cita archivos fuente existentes; ✖ es «pendiente de fuente» y las consolas la muestran deshabilitada con su motivo. Nunca se transmite sin accion explicita del operador, con limite de tiempo, parada de emergencia y corte por ROE alta; no transmitas sin carga adaptada o antena.

✔ disponible · ◐ parcial · ✖ pendiente de fuente · – no aplica

| Radio | Enlace | Frec./modo | VFO/split | PTT | S-metro | Medidores TX | Tune | Audio RX | Audio TX | Cascada | Rotor | Sint./amp. | Ajustes |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Icom IC-705 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7100 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7200 | usb | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300MK2 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7410 | usb | ✔ | ◐ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7600 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7610 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7700 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7760 | usb/lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7800 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7850 / IC-7851 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-905 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9100 | usb | ✔ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9700 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-R8600 | usb/lan | ✔ | ◐ | – | ✔ | – | – | ✔ | – | ✔ | ✔ | – | ✔ |
| FlexRadio FLEX-6400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6700 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-590S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-590SG | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-890S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-990S | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
| Kenwood TH-D74A / TH-D74E | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
| Kenwood TH-D75 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-710 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-991A | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX10 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101D | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101MP | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX3000 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-891 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-991 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-950 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-2000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX1200 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX5000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX9000 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTX-1 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-817 / FT-817ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-818ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-857 / FT-857D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K3S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft KX3 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft KX2 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K4 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QMX / QMX+ | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QCX / QDX | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| DL2MAN (tr)uSDX | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Hermes Lite 2 Hermes Lite 2 | lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G90 / G90S | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6100 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6200 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X5105 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G106 / G106C | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| `android-opengd77` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950-ferrite` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rts10` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-d878` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-dm32uv` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-kiss-tnc` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
<!-- remote-parity:end -->

## Medidores normalizados y comprobacion de sintonia

`remote-meters.cjs` + `data/remote-meter-model.json` son el modelo unico de medidores
(S, PO, ROE, ALC, COMP, ID, VDD) para el shack Node, la consola React (`meterModel.ts`),
Android (`MeterModel.kt`) y Python (`ftx1_cat.py`). Escalas FTX-1 citadas del manual CAT 2508-C
(RM/SM) y bg7nzl-ftx1ctl; son estimaciones sin calibrar. PO solo se escala con cabeza de campo
(`PC1`); con SPA-1 (`PC2`) queda "pendiente de fuente". La temperatura no tiene fuente.

La sintonia (AC interno 20 s, ATAS 45 s) usa una maquina de estados: peticion del operador,
confirmacion por lectura, espera con tope, ROE final y TX0 verificado por lectura. Resultado
(exito/fallo/tiempo/sin verificar) visible en la consola. En ATAS, si la radio no indico que el
sintonizador trabajara (`evidence(false)`) y la ROE no es alta, el resultado es `unverified`
(razon `no-tune-evidence`, texto «Sintonia sin verificar»), nunca un exito. Si TX0 no se confirma
por lectura el resultado pasa a fallo (`tx-stuck`). `bricoham_remote_station/tune_check.py` es
el espejo Python de `TuneCheck`; hoy solo lo ejercita su prueba (`test_tune_check.py`). Se rechaza si la potencia configurada supera 10 W
(`TUNE_POWER_MAX_W`): el operador debe bajarla; nunca se baja automaticamente. El G TUNE de
Hamlib tambien tiene tope. Nunca transmitas sin una carga adaptada o una antena conectada.
No se ejecutaron pruebas de esta ampliacion en este entorno.

## Seguridad de TX del Remote shack (Node)

Capa documentada en [ARCHITECTURE.md](ARCHITECTURE.md#estación-remota-y-seguridad-de-tx) y
[MAPA-TECNICO-PROYECTO.md](MAPA-TECNICO-PROYECTO.md#mapa-de-módulos-diagrama-de-dependencias).
El software nunca transmite por si mismo; PTT off tiene prioridad sobre cualquier otra accion.

- **TX desactivada por defecto** (`txEnabled`): el agente rechaza PTT, sintonía y CW (HTTP 403,
  `tx-disabled`) antes de enviarlos a la radio. Solo se activa en el propio equipo, con `"txEnabled": true` en
  `remote-agent.json` o con `--allow-tx`; ningún cliente puede cambiarlo. Apagar el PTT siempre está permitido.
  En una instalación anterior, la TX queda desactivada hasta que el propietario la active. No afecta al PTT
  físico ni a la VOX de la propia radio. El agente Python es independiente y tiene su propia configuración.
- **Fuera de banda** (`remote-txsafety.cjs`, `txRanges` en `~/.radicodex/remote-agent.json`, lista de
  `{ startHz, endHz }`): el espectro ocupado (`occupiedSpan`, ancho de la radio o uno por defecto segun
  el modo) debe quedar dentro de un rango. Sin rangos configurados no actua (`not-configured`). Frecuencia o
  modo desconocidos rechazan una nueva puesta en TX (HTTP 409, `tx-range-unknown`/`tx-out-of-band`); salir de
  banda corta una emision del agente. Durante una sintonia no se evalua el modo que informa la radio.
  El agente Python tiene su equivalente en `bricoham_station_agent/txsafety.py` (`tx_ranges`, usado por `ptt.py`).
- **TX huerfano**: `OrphanWatch` libera una emision del agente sin titular del lease tras dos
  observaciones consecutivas, ademas del latido (1 s) y los topes de TX y sintonia.
- **VOX** (`remote-vox.js`): se arma solo por una accion explicita en la sesion, usa el mismo camino de
  PTT, latido y lease que el boton y se desarma ante rechazo, corte, perdida de control o enlace, bloqueo o
  pagina oculta. No se guarda. Umbral y retardo acotados (0,02-0,5 y 250-2000 ms).
- **Procesador de voz** (`remote-speech-proc.js`, `txProcessing.ts` en la consola React): apagado por
  defecto, ajustes acotados y techo fijo de -1 dBFS; los ajustes se guardan solo como preferencia local.
- **Amplificadores** (`station-amplifier-drivers.cjs`, espejo `amplifier_drivers.py`): KPA, Expert, ACOM y
  Gemini implementados desde fuente y sin probar en hardware. Nunca transmiten ni apagan el equipo; cada
  paso a STANDBY se relee y, si no se confirma, OPERATE sigue bloqueado.
- **Cierre del agente**: `close()` espera (tope `stopStepMs * 5 + 500` ms) a una parada en vuelo y repite
  una vez la secuencia de parada completa antes de soltar `rigctld`.

Las guardas por software no sustituyen enclavamientos fisicos. Comprueba siempre RX en la radio.

## Cascada remota de la senal recibida

`spectrum-core.js` (UI del Node remote shack, y por tanto la WebView Android) y `spectrum.ts` (consola web React, y por tanto el cliente de estacion remota de Android) calculan una FFT del audio RX que ya llega por el canal autenticado `/api/audio` o `/api/v1/audio`; no se abre un segundo oyente de audio ni hay nuevo trafico de red. Se dibujan a 25 filas/s como maximo en un canvas fijo de 640 px, con escala dB, paleta, pausa y rango ajustable. La escala nativa de la radio solo se usa donde hay fuente: `drivers/icom_scope.py` y `SpectrumCore.createScopeAssembler` implementan la trama `27 00` segun `third_party/ftx1/rigplane-rigplane-core/docs/api/scope.md` (MIT, que cita las guias CI-V de IC-705/7300/7610/9700), y `SerialCat.scope_stream` (agente Python) lo lee en vivo solo en IC-705, IC-7300, IC-7300MK2, IC-7610, IC-905 e IC-9700 (los seis con `27 00`/`27 10`/`27 11` en los perfiles rigplane; guía CI-V IC-705 pp. 27-28; solo el receptor principal): activa el scope con `27 10 01` y la salida con `27 11 01`, reensambla `27 00` a 10 tramas/s y 30 s como maximo y siempre la apaga con `27 11 00` (comandos de `commands/scope.py`, `scope_data_output`; solo recepcion, nunca PTT) y la ofrece en `GET /api/v1/cat/scope?seconds=&fps=` (NDJSON, autenticado). El agente Node habla con rigctld, que no entrega tramas no solicitadas: ahi sigue "pendiente de fuente" y se usa la cascada de audio. Pulsar la cascada sintoniza solo en USB/LSB/PKTUSB/PKTLSB mediante el camino existente de frecuencia (RF = dial ± tono); no hay ningun camino TX nuevo. No transmitas sin antena o carga adaptada.

| Radio | Enlace · fuente | Escala nativa por CAT | Cascada de audio | Pulsar para sintonizar |
| --- | --- | --- | --- | --- |
| Icom IC-705 | usb/lan/wifi · catalog + `icom_civ.py` + `Profile.kt` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7100 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7200 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7300 | usb · catalog + `icom_civ.py` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7300MK2 | usb · catalog + `icom_civ.py` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7410 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7600 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7610 | usb/lan · catalog + `icom_civ.py` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7700 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7760 | usb/lan · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7800 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7850 | usb/lan · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-7851 | usb/lan · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-905 | usb/lan/wifi · catalog + `icom_civ.py` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-9100 | usb · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| Icom IC-9700 | usb/lan · catalog + `icom_civ.py` | ok (agente Python); Node pendiente de fuente | ok (con audio) | BLU |
| Icom IC-R8600 | usb/lan · catalog + `icom_civ.py` | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-6400 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-6400M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-6600 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-6600M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-6700 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-8400 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-8400M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-8600 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio FLEX-8600M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio AURORA-510 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio AURORA-510M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio AURORA-520 | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| FlexRadio AURORA-520M | lan/wifi · catalog | pendiente de fuente | ok (con audio) | BLU |
| Kenwood TS-590S | usb · catalog + `kenwood_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Kenwood TS-590SG | usb · catalog + `kenwood_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Kenwood TS-890S | usb · catalog + `kenwood_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Kenwood TS-990S | usb · catalog + `kenwood_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-710 | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-991A | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX10 | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX101D | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX101MP | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX3000 | usb · catalog + `yaesu_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-891 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-991 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-450 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-450D | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-950 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FT-2000 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX1200 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX5000 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTDX9000 | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| Yaesu FTX-1 | usb · catalog + `ftx1_cat.py` + `Profile.kt` | pendiente de fuente (`SS` son ajustes, no muestras) | ok (con audio) | BLU |
| Elecraft K3 | driver `elecraft_k3s_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Elecraft KX3 | driver `elecraft_k3s_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Elecraft KX2 | driver `elecraft_k3s_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Elecraft K3S | usb · catalog + `elecraft_k3s_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| Elecraft K4 | usb/lan/wifi · catalog + `elecraft_k4_cat.py` | pendiente de fuente (dB/bin por Ethernet sin protocolo publicado) | ok (con audio) | BLU |
| QRP Labs QMX | usb · catalog + `qmx_cat.py` + `Profile.kt` | pendiente de fuente | ok (con audio) | BLU |
| QRP Labs QMX+ | usb · catalog + `qmx_cat.py` | pendiente de fuente | ok (con audio) | BLU |
| QRP Labs QCX | usb · catalog | pendiente de fuente | ok (con audio) | BLU |
| QRP Labs QDX | usb · catalog + `Profile.kt` | pendiente de fuente | ok (con audio) | BLU |
| (tr)uSDX | usb · catalog + `trusdx_cat.py` + `Profile.kt` | pendiente de fuente | ok (con audio) | BLU |
| Hermes Lite 2 | lan · catalog + `hermes_lite_protocol.py` | pendiente de fuente (IQ, no audio) | ok (con audio) | BLU |
| OpenGD77 GD-77 | usb · `opengd77_usb.py` + `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 GD-77S | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 DM-1801 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 RD-5R | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 DM-1801A | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 MD-9600 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 MD-UV380 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 MD-380 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 DM-1701 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 MD-2017 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 DM-32 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| OpenGD77 UV008 | usb · `opengd77_usb.py` | pendiente de fuente | sin ruta de audio | no |
| Yaesu FT-817 | usb · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Yaesu FT-818 | usb · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Yaesu FT-857 | usb · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Yaesu FT-897 | usb · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Kenwood TH-D75 | usb · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Quansheng UV-K5 (BricoHams Satellite) | usb · `Profile.kt` | pendiente de fuente (`firmware/bricohams/spectrum.c` no exporta muestras por UART) | sin ruta de audio | no |
| Radtel RT-950 Pro | ble · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| Radtel RT-S10 | ble · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| AnyTone D878 | sin conexion · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
| KISS TNC | red · `Profile.kt` | pendiente de fuente | sin ruta de audio | no |
## Modo multioperador v2 (fase 1, solo recepción)

El modo v2 permite que varios operadores, cada uno con sus propios clientes (navegador, escritorio o Android), escuchen
una o varias estaciones. **La TX está apagada por defecto**: solo funciona si el titular de la estación la ha activado en esa radio y ha dado permiso de transmitir al operador; si no, el agente la rechaza («TX no disponible en este modo»). Las paradas (PTT, rotor, accesorios) se aceptan siempre desde
cualquier sesión válida.

- **Activación.** Se hace en el PC de la estación, en la página de administración local, con un PIN de administrador. Al
  activar se guarda una copia, se crea la estación con el equipo actual y la TX queda apagada.
- **Los clientes actuales pierden el acceso.** El token del propietario y los enlaces de invitado del modo antiguo dejan
  de funcionar. Cada cliente se da de alta otra vez con un enlace de un solo uso (caduca en 5 minutos) y el
  administrador comprueba en el PC que el número de 6 cifras coincide con el del cliente.
- **Copias.** Están cifradas con una contraseña. Por defecto no incluyen la clave privada del agente.
- **Restauración.** Solo en el PC y con el agente parado. Todos los clientes quedan suspendidos hasta que el
  administrador los confirme, la TX sigue apagada y una copia antigua no devuelve el acceso a un cliente anulado.
- **Volver al modo antiguo.** Se restaura en el PC la copia hecha al activar el modo v2, con la TX apagada. Se crea
  un token de propietario nuevo (el antiguo no está en la copia) y los invitados no vuelven: hay que invitarlos otra vez.
- **Protección de claves.** Cada cliente tiene una clave por agente que no sale del equipo: en Windows, protegida con
  DPAPI; en Linux y macOS, en un archivo que solo puede leer el usuario (0600); en Android, en Android Keystore (no
  exportable). Quitar una estación borra su clave.
- **Cambio de dirección.** El cliente reconoce el agente por su clave, no por la IP. Si cambia la dirección, se corrige
  en el cliente y se conserva el alta. Un equipo con otra clave en la dirección antigua no recibe ningún dato.
- **Aviso.** El agente solo acepta conexiones desde la subred de la LAN elegida, pero **no detecta reenvíos desde otro
  dispositivo de esa LAN** (por ejemplo, un router o un PC que reenvíe puertos desde Internet). No expongas el puerto
  del agente fuera de la LAN.

## Modo multioperador v2: varios equipos (fase 2a, la TX sigue sin poder activarse)

> Nota: este apartado describe la fase 2a. La TX ya puede activarse por radio desde el panel; consulta «Transmisión remota (v2)».

Desde la fase 2a, una estación v2 puede tener **varios equipos** y el PC puede servir **varias estaciones**. Un proceso
central atiende a los clientes y cada equipo funciona en su propio proceso interno, con su propio `rigctld` en un puerto
libre de `127.0.0.1`. **La TX sigue sin poder activarse:** el central la rechaza siempre en el uso normal, aunque el
operador tenga permiso de transmitir. Las paradas (PTT, CW, rotor, accesorios) se aceptan siempre.

- **Equipos.** Se declaran en `remote-station.json` con `radios: [{ id, model, path, baud, setConf }]`. Sin esa lista se
  usa la radio configurada con el id `main`. Las Icom por LAN funcionan a través de un `rigctld` externo (por ejemplo,
  el de wfview) en la dirección `netAddress`: la estación se conecta a él y no lo arranca ni lo cierra. **FlexRadio
  (SmartSDR) no se admite en el modo multioperador.**
- **Estados de cada equipo.** `unknown` al arrancar, `rx` solo después de confirmar la recepción con dos lecturas frescas
  del PTT, `rx-only` si el PTT no se puede leer de forma fiable, `tx`, `offline` si su proceso o su `rigctld` no
  responde, y `blocked` si una parada no se pudo confirmar. Un equipo `blocked` solo lo desbloquea el administrador, y
  solo después de confirmar la recepción.
- **Control.** Cada equipo tiene como mucho un operador con el control, y cada cliente controla como mucho un equipo. El
  control se mantiene mientras el cliente siga conectado, aunque solo escuche; sin ninguna conexión durante 30 s se
  retira. Al soltarlo, primero se confirma la recepción.
- **Grupos de recursos.** Los equipos que comparten antena, amplificador, acoplador, fuente u otro recurso forman un
  grupo, y en un grupo nunca transmiten dos a la vez. Si no se sabe qué comparte un equipo, va al grupo común. Solo el
  administrador puede declarar un equipo aislado. Un equipo `offline`, `unknown`, `rx-only` o `blocked` bloquea la TX de
  todo su grupo.
- **Uso en persona.** Si alguien transmite desde la propia radio, el sistema **nunca le corta**: se bloquea la TX remota
  de todo su grupo, se detiene cualquier TX remota en otro equipo del grupo y, al terminar, el grupo espera a que cada
  equipo confirme la recepción. Las protecciones del equipo (ROE alta, `rigctld` colgado) sí cortan siempre.
- **Qué hace el administrador** (página local, solo en el PC de la estación, con el PIN): retirar el control de un
  equipo (soltando antes el PTT), desbloquear un equipo tras confirmar la recepción, marcar o desmarcar un equipo como
  «desconectado físicamente» (solo en memoria) y fijar los recursos de cada equipo. Nada de esto activa la TX.
- **Primer PIN.** Para crearlo hace falta un código de un solo uso que aparece en la consola del PC y en el archivo
  `admin-setup-code.txt` de la carpeta de configuración (solo lo puede leer tu usuario). Cinco códigos incorrectos lo
  invalidan y se genera otro.
- **Audio.** Cada cliente recibe un único audio a la vez, del equipo que elija y solo si tiene permiso de escucha.
- **Clientes.** Desde el escritorio, abre **Radios** en la estación emparejada y elige una de las radios asignadas.
  Esta selección se comprobó con el cliente de escritorio emulado. Android requiere su propia verificación.
- **Asignación.** En **Administración → Operadores**, elige por estación y radio entre **Sin acceso**, **Escucha** y
  **Control RX**, y guarda. El administrador local gestiona los roles con su PIN. Cada operador aplica la misma política
  en todos sus clientes. Las radios añadidas requieren una asignación explícita. Los permisos existentes se conservan.
  El agente filtra las radios antes de mostrarlas y comprueba el rol antes de ejecutar órdenes CAT.
  Consulta la [matriz de QA y el estado de las solicitudes](QA-RADICODEX-2026-12-09.md).

### Puente CAT para G106 y Quansheng

Para el G106 y los UV-K5/UV-K1 con CAT v1/v2, ejecuta el puente en el mismo ordenador que el agente. Instala la dependencia de Node con `npm install --no-save --package-lock=false serialport` si falta en tu copia.

```powershell
node scripts/native-rigctld.cjs xiegu-g106 COM5 4542
node scripts/native-rigctld.cjs quansheng-uv-k5 COM6 4543 --usb-cdc
```

Ejecuta cada comando en su propia consola si quieres usar ambos equipos a la vez. Usa `--usb-cdc` con el puerto USB CDC del Quansheng. Con un adaptador serie convencional, omite esa opción.

En Administración → Radios, elige el equipo y selecciona **LAN / puente rigctld**. Introduce `127.0.0.1:4542` para el G106 o `127.0.0.1:4543` para el Quansheng. Guarda la configuración y reinicia el agente. El puente admite sintonía en recepción, consulta de PTT y, en el G106, selección de modo. El PTT remoto permanece deshabilitado. La variante G106C está pendiente de comprobación física.

El perfil QMX/QMX+ consulta el identificador de firmware con el comando CAT de lectura `VN` al conectar. Si el equipo responde, el identificador aparece junto al modelo en la consola. La consulta figura en el [manual CAT de QRP Labs](https://www.qrp-labs.com/images/qmx/manuals/cat_1_03_000.pdf).

Para el TH-D75, comprueba que `rigctl -l` enumera el modelo 2059. Hamlib 4.7.2 no lo incluye. Las compilaciones de la rama Hamlib-4.7 que ya incorporan el controlador sí lo enumeran.

### Inventario CAT de Hamlib

En **Administración → Radios**, filtra por fabricante y familia y elige el modelo. En serie, usa **Detectar puertos** para elegir el COM o escribe su ruta. Ajusta la velocidad CAT para que coincida con el equipo. Para LAN, indica la IPv4 y el puerto TCP de un puente compatible con rigctld. La IP nativa de una radio requiere un puente que hable su protocolo.

Las entradas importadas de Hamlib muestran las capacidades declaradas por el binario. Los simuladores, los dispositivos con transportes que requieren un adaptador adicional y los modelos sin lectura CAT confirmada aparecen en el inventario con el alta deshabilitada. El permiso de transmisión se gestiona por separado.

El inventario distribuido se genera con los siguientes comandos desde la raíz del proyecto. Sustituye la ruta al binario según tu instalación. La auditoría enumera modelos y consulta sus capacidades, sin abrir el puerto CAT.

```powershell
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Emparejamiento privado por Tor

Requisito de la estacion remota. El agente debe crear y supervisar un servicio onion v3 con autorizacion de cliente X25519 y generar una invitacion QR para esa direccion. El cliente Android debe importar la invitacion y conectarse por Tor. La invitacion debe caducar y la autorizacion debe poder revocarse por cliente.

La prueba de entrega debe hacerse desde un cliente fuera de la LAN. Solo se debe mostrar el QR Tor cuando el servicio onion este listo. La invitacion LAN actual pertenece a un flujo distinto y no satisface esta prueba.

### Turnos, reservas y guías

La consola incluye la tarjeta **Estación y turnos** (cola de espera y reservas por radio). Guías cortas:
[compartir la estación](MULTIOPERADOR.md), [copias, recuperación y renovación de la clave](RECUPERACION.md),
[solución de problemas](TROUBLESHOOTING.md), [pruebas de banco](pruebas/BANCO.md) y [pruebas con RF](pruebas/RF.md).

## Transmisión remota (v2)

Desde esta versión, el titular puede activar la TX por radio en una estación v2, y los operadores con permiso pueden transmitir desde la LAN o a través del relé propio. La TX sigue apagada por defecto y solo la abre el titular desde el panel del PC de la estación. Las paradas (PTT, rotor, accesorios) se aceptan siempre. Las guardas por software no sustituyen a un límite de tiempo ni a un corte físico en la propia radio.

### Activar la TX en una radio (paso a paso)

1. En el PC de la estación, abre el panel de administración local (`http://127.0.0.1:8789`) y entra con tu PIN de administrador. La sesión caduca a los 10 minutos sin actividad (se renueva al usar el panel) y, en total, a los 60 minutos; después hay que volver a entrar.
2. En **Radios**, elige la radio y abre la pestaña **Transmisión**. La página **Estado** muestra en directo la frecuencia, el modo, si transmite, la potencia, la ROE y quién usa cada radio.
3. Indica la **Potencia nominal (W)** (de 1 a 10000). Es la potencia máxima real de la radio, no la que quieras permitir a cada operador.
4. Marca las confirmaciones que te correspondan (ver la tabla siguiente). Nunca vienen marcadas: hay que marcarlas en cada activación.
5. Pulsa **Activar TX**. La sección pasa a «TX activada.» y muestra quién transmite en cada momento.
6. En **Administración → Operadores**, da a cada operador el permiso de transmitir (ver «Permisos de los operadores» más abajo).

**Desactivar TX** la apaga al instante. La TX se apaga sola, y hay que volver a confirmarla, si cambia la configuración de la radio (modelo, puerto, grupo de recursos o accesorios), si se restaura una copia, si la radio se borra o si se cambia o se quita el relé (esto afecta a todas las radios). Cambiar los recursos compartidos de una radio con **Guardar recursos** apaga la TX de las radios cuyo grupo cambia. Los ajustes de TX se guardan cifrados en el almacén de acceso, nunca en `remote-agent.json`, y ninguna opción de archivo o de línea de órdenes puede abrirlos.

### Confirmaciones y qué significa cada una

| Confirmación | Cuándo es obligatoria | Qué declaras |
| --- | --- | --- |
| Límite de tiempo (TOT) | Siempre | La radio tiene su propio límite de tiempo de TX o un corte físico independiente del PC. Si el PC o la red caen, la radio debe dejar de transmitir sola. |
| Bloqueo físico (interlock) | Solo si la radio comparte antena o amplificador con otra | Hay un bloqueo físico que impide que dos radios del grupo transmitan a la vez. Sin esta confirmación, el panel rechaza activar la TX de una radio de un grupo. |
| No más accesos remotos | Siempre | No hay más accesos remotos a esa red que el relé de RadiCodex (**«no más accesos remotos»**). Sin esta declaración no se activa la TX. |

Cada confirmación se guarda con la fecha y queda en el registro de auditoría. Son declaraciones tuyas: RadiCodex no puede comprobarlas.

### Límite de tiempo (TOT) por radio

Configura el TOT en cada radio, en su menú, o instala un corte físico independiente del PC. Es la protección que actúa si el PC se cuelga. Además, el agente de cada radio corta cualquier emisión a los 180 s por defecto (`txLimitSeconds`) y suelta el PTT si se pierde el control. Ajusta el TOT de la radio por debajo del tiempo máximo de transmisión que quieras permitir.

### Permisos de los operadores

En **Administración → Operadores**, por estación y radio:

- Para transmitir hace falta el permiso de transmitir, las **bandas** permitidas (por ejemplo, `20m, 40m`) y la **potencia máxima permitida (W)** (`maxPowerW`). Sin potencia máxima no se puede guardar el permiso.
- Desde la LAN basta con ese permiso. Por el relé hace falta además **Transmitir desde fuera (relé)** (`transmitRemote`), apagado por defecto.
- Si el operador pierde el permiso o el titular desactiva la TX de la radio, la siguiente orden de TX se rechaza.

### Potencia, voz y modos digitales

- **Potencia.** En la FTX-1 se lee la potencia ajustada con la orden CAT `PC` (teniendo en cuenta el amplificador SPA-1) y se compara con el permiso del operador y con la potencia nominal; también se anota en el registro de TX. **La potencia nunca se cambia a distancia.**
- **Voz.** El operador transmite con el micrófono de la consola y el PTT. Si se pierde el micrófono o deja de llegar audio durante 1 s con el PTT pulsado, se suelta el PTT.
- **FT8 y FT4.** Los tonos se generan en la estación, con su propio reloj, no en el cliente.
- Cada transmisión queda en el registro de operaciones: operador, entrada (`lan` o `relay`), radio, banda, modo, inicio y fin. Los cortes (por ejemplo, por pérdida de audio o de control) también constan con su motivo.

### Desplegar el relé propio en un VPS

El relé es un programa Node pequeño (`remote-relay.cjs`) para estaciones tras CG-NAT o sin puertos abiertos. **Solo mueve bytes**: no termina el TLS. El cliente y la estación hacen el TLS de la v2 de punta a punta con la huella fijada, de modo que el relé no ve el tráfico ni puede suplantar la estación.

1. En un VPS con Node.js, copia el proyecto y registra la estación con el identificador de su agente (`agt_…`, el valor `agent=` de un enlace de invitación). El comando imprime un secreto **una sola vez**; el relé solo guarda su hash:

   ```bash
   node remote-relay.cjs add-station agt_example
   node remote-relay.cjs list-stations
   node remote-relay.cjs remove-station agt_example
   ```

   Por defecto los datos están en `~/.radicodex/relay.json`; cámbialo con `--data relay.json`.
2. Arranca el relé detrás de TLS. Con certificado propio:

   ```bash
   node remote-relay.cjs serve --port 8443 --listen 0.0.0.0 --cert fullchain.pem --key privkey.pem
   ```

   O detrás de un proxy inverso (Caddy o nginx) que ya termina el TLS para `relay.example.org`; en ese caso el relé solo escucha en `127.0.0.1`:

   ```bash
   node remote-relay.cjs serve --port 8443 --behind-proxy
   ```

   Ejecútalo como servicio (por ejemplo, con systemd) y abre en el cortafuegos solo el puerto del proxy o del relé.
3. En el panel del PC, sección **Relé**, escribe la dirección (`relay.example.org:443`) y el secreto de la estación, y pulsa **Guardar relé**. El secreto se guarda cifrado en el almacén. El panel muestra «Relé conectado.» cuando la estación mantiene su conexión saliente. Guardar o quitar el relé apaga la TX de todas las radios: vuelve a activarla.

### Alta desde fuera con el QR

- Con el relé configurado, el enlace de invitación y el QR incluyen `relay=` además de la huella y el identificador del agente. No añaden ningún secreto: el código de un solo uso (5 minutos) y la huella siguen protegiendo el alta.
- El cliente de escritorio y Android guardan la dirección de la LAN y la del relé. Al conectar prueban primero la LAN durante 1,5 s y, si no ven la estación, usan el relé.
- **Si diste de alta el equipo antes de configurar el relé**, abre la estación una vez desde su red local: el cliente aprende entonces la dirección del relé. Lo mismo si cambias de relé.
- **Sin relé no hay conexión desde fuera.** La dirección de la LAN solo sirve en la red de la estación.
- Puedes dar de alta un cliente desde fuera de casa con ese QR; el administrador confirma el número de 6 cifras en el PC como siempre.
- La consola de Android usa un puente local dentro de la propia app para llegar a la estación por el relé.

### Limitación del navegador

Los navegadores (la página `remote-client.html` que sirve la estación) **no usan el relé**: no pueden fijar la huella de la estación a través de él. Fuera de casa solo entran el cliente de escritorio y Android. En la LAN, el navegador funciona como siempre.

### Pruebas de banco

Prueba la TX solo con **carga ficticia**, con el titular presente y durante **2 s como máximo** por prueba.

### Solución de problemas

- **Radio bloqueada.** Si el PTT no se pudo confirmar como soltado, la radio queda en `blocked` y su TX, y la de su grupo, no funciona. Comprueba físicamente que está en recepción y pulsa **Desbloquear** en su sección del panel.
- **«La sesión ha caducado».** La sesión del panel caduca a los 10 minutos sin actividad y siempre a los 60 minutos. Vuelve a entrar con tu PIN.
- **«Este equipo ha sido retirado por el titular de la estación».** El titular anuló ese cliente. Pide una invitación nueva y da de alta el equipo otra vez.
- **«No hay relé configurado» o «Relé configurado, sin conexión».** Revisa que el relé esté en marcha, la dirección, el secreto y que el identificador de la estación esté registrado con `add-station`.
- **No puedo transmitir desde fuera.** Comprueba que el operador tiene **Transmitir desde fuera (relé)**, bandas y potencia máxima, y que la TX de la radio sigue activada tras cualquier cambio.

## Estabilidad del audio de voz

La consola aplica rampas de 2 ms al reanudar la reproducción o al descartar audio atrasado. Limita la cola del codificador de micrófono y deja de añadir paquetes al WebSocket si el envío se atasca. La decodificación digital recibe el PCM antes de las rampas de reproducción.

Opus sobre WebSocket sigue siendo el transporte disponible. Mumble está pendiente. Para comparar transportes, mantén la misma radio, entrada USB y nivel, y registra los cortes, el audio descartado y la latencia en LAN y Tor.

## Consola web embebida

En **Estaciones remotas guardadas**, pulsa **Radios** y selecciona una radio para abrir la consola embebida. El portal usa la misma página de control que el cliente de escritorio. Los controles visibles dependen de la radio, de sus capacidades y de tus permisos. También puedes abrir la consola en otra pestaña. Este flujo usa el servidor local de RadiCodex y el emparejamiento existente.

El panel del agente incorpora ese portal en **Cliente web → Mostrar cliente web**. El portal se sirve desde el mismo puerto local del panel y tiene su propio registro de estaciones en el directorio de configuración del agente. Pega una invitación en **Añadir una estación**, confirma el número en **Invitaciones** y selecciona una radio. El cliente abre una sesión de operador y verifica el certificado HTTPS del agente remoto mediante la huella registrada en el enlace.

En modo multioperador, los campos **CW → F1–F8** guardan plantillas personales. La consola recupera las mismas plantillas desde las radios y dispositivos asociados a ese operador. Cada edición guarda una sola posición. El agente usa el indicativo del operador para `{MYCALL}`. Estas rutas editan texto y el envío de CW sigue sujeto a las funciones y permisos de la radio. En la FTX-1, el campo de velocidad (WPM) también cambia la velocidad del manipulador de la radio al enviar.

**Doble escucha.** El botón **Doble escucha** aparece bajo el S-meter solo si la radio admite esa función. En la FTX-1, al activarla se ven la frecuencia, el modo y la señal del receptor SUB, y se ajustan su volumen y su silenciador. En modo multioperador, esos dos ajustes necesitan que el titular haya superado el preflight de menús. El audio remoto es un solo canal: según la radio, SUB puede oírse mezclado con MAIN o no oírse. Si en la FTX-1 se elige SUB como transmisor o se activa el split, la estación no conoce la frecuencia de emisión y rechaza la TX cuando hay rangos de emisión o bandas de operador configurados.

### Frontal de la radio

La consola se presenta como el frontal de un equipo. Solo aparecen los mandos que admite la radio conectada; la lista por modelo está en [Características por radio](CARACTERISTICAS-POR-RADIO.md).

![Frontal de la consola remota con una radio simulada: frecuencia, medidor de doble aguja, espectro y cascada](atlas/remota-frontal.jpg)

Las capturas de esta sección usan una radio simulada. Los mandos cambian según el equipo.

- **Banda y modo.** Dos listas junto al dial. Cada banda recuerda su última frecuencia. Los modos son los que declara el controlador de la radio: LSB, USB, CW, AM, FM, WFM, RTTY, DATA y, si los tiene, D-STAR, C4FM, PSK y otros.
- **Espectro y cascada.** Si la estación recibe el espectro de radio de un SDR o de la propia radio, el frontal muestra su escala de frecuencias y marca en azul lo que deja pasar el filtro. Gira la rueda del ratón sobre la cascada para sintonizar.
- **Diales.** El dial grande mueve el VFO A con el ratón, el dedo, la rueda o las flechas del teclado. El dial del VFO B se activa con **SPLIT** o **SAT** y mueve la frecuencia de emisión. Hay mandos para el volumen, la ganancia de RF y el silenciador.
- **Acceso rápido.** VFO A, VFO B, SPLIT, SAT, A = B, A ⇄ B, preamplificador, atenuador, AGC, NB y NR.
- **Recibir en una frecuencia y transmitir en otra.** Activa **SPLIT** y fija la frecuencia de emisión. En la IC-9700, SPLIT sirve dentro de una banda; entre bandas, como en QO-100, usa **SAT**: recibe MAIN y transmite SUB. Los rangos de emisión y las bandas del operador se comprueban con la frecuencia de emisión. Si no se conoce, la estación no transmite.
- **Escuchar en otra radio.** Permite recibir con otra radio o un SDR de la estación y transmitir con esta.
- **VFO B en espera.** Se muestra cuando Hamlib puede leerlo sin mover la radio de VFO.
- **Medidor de agujas cruzadas.** Muestra potencia directa, potencia reflejada y ROE. La reflejada se calcula con la potencia y la ROE que da la radio.
- **Cascada.** Usa el espectro de la radio si lo ofrece. En las demás, pulsa **Activar audio**.
- **Filtros.** Ancho, desplazamiento, PBT, ranura, ANF, MN y APF, según la radio.
- **Memorias rápidas y canales guardados.** Guardan frecuencia y modo en este navegador, hasta 200 canales con nombre por radio.

![Consola transmitiendo con una radio simulada: 62 W, 4,2 W reflejados y ROE 1,7](atlas/remota-tx.jpg)

![La misma consola en un móvil](atlas/remota-movil.jpg)

### Digitales: mapa y mensajes

![Mapa de estaciones recibidas y mensajes del contacto preparados](atlas/remota-digitales.jpg)

En **Digitales**, el mapa ilumina las estaciones decodificadas en los últimos 30 minutos según su locator. También señala la estación elegida, las que anotas en el log y los avisos del cluster DX.

Toca una estación de la lista o del mapa. La consola prepara los mensajes del contacto como WSJT-X: respuesta con locator, informe, R con informe, RR73 y 73. Elige el siguiente según lo que ha contestado la otra estación y la ranura contraria a la suya. **Tú pulsas transmitir en cada mensaje.** No hay respuesta automática ni repetición. **Anotar en el log** guarda el contacto en tu libro.

**FT8, FT4, FT2 y WSPR.** Se eligen con sus botones. FT8 y WSPR pueden salir por CAT en la QMX; FT4 y FT2 necesitan una salida de audio. FT2 usa ventanas de 3,75 segundos y la validación FT4 del preflight. WSPR se recibe sin instalar nada más y prepara un solo mensaje: indicativo, locator y potencia en dBm. Corrige la potencia antes de transmitir. FT2 y la recepción de WSPR están probados con señales simuladas, no en el aire.

### Cluster DX

![Sección Cluster DX del panel de administración](atlas/remota-cluster.jpg)

El titular lo configura en el panel: **Ajustes → Cluster DX**, con servidor, puerto e indicativo. El indicativo viaja sin cifrar, como en cualquier programa de cluster. Los operadores ven los avisos en la pestaña **DX** y en el mapa, y sintonizan con un toque. «Nuevo» o «trabajado» sale del libro de cada operador. La estación no acepta este mismo equipo como servidor.

### Mapa del rotor

![Mapa del rotor centrado en la estación, con la antena apuntando a 125 grados](atlas/remota-rotor.jpg)

Escribe el locator de la estación en la pestaña del rotor. El mapa del mundo queda centrado en ella y la aguja muestra hacia dónde apunta la antena. Toca un punto para ver su rumbo y su distancia. El rotor gira solo al pulsar **Mover**.

## Publicar la estación por HTTPS en la LAN

1. Configura la estación para la red local y activa el modo multioperador.
2. Desde el ordenador del agente, abre el panel de administración y elige **Red y acceso → Publicación HTTPS → Publicar en la red local**. Si la estación ya está activa, el panel muestra su URL y la huella SHA-256 de su clave.
3. Pulsa **Verificar conexión HTTPS**. El panel abre una conexión al agente, comprueba la huella y muestra la versión TLS y la fecha de caducidad del certificado servido.
4. Crea una invitación en **Invitaciones**. El operador pega el enlace en **Estaciones remotas guardadas → Añadir una estación**, o importa el QR en Android. Confirma su número de alta desde **Invitaciones**.

La URL corresponde a la interfaz LAN configurada. El panel administrativo sigue en el ordenador del agente. El certificado autofirmado se comprueba mediante la huella incluida en el enlace de emparejamiento. La comprobación del panel se realiza desde el ordenador del agente y la conectividad desde otro equipo se verifica completando el alta allí.

## Acceso desde el navegador

Un operador puede darse de alta y entrar en la estación v2 desde un navegador, sin la app.

1. Abre `https://<estación>:8788/` en el navegador. En la LAN, acepta el aviso del certificado autofirmado.
2. Pega el enlace de invitación que te ha dado el administrador.
3. Escribe un nombre para el dispositivo y pulsa **Dar de alta**.
4. Compara con el administrador el número de 6 dígitos **y** la huella de la estación que muestra la página. Ambos deben coincidir.
5. Espera a que el administrador confirme el alta.

En las visitas siguientes el navegador entra solo. **Olvidar este navegador** borra la clave guardada y obliga a un alta nueva. El administrador revoca un navegador como cualquier otro cliente.

Fuera de casa, publica la estación con un certificado real. Un navegador no puede fijar el certificado como la app, así que acepta el aviso solo en una red de confianza.

## Preflight de cada radio (titular presente)

Antes de ofrecer una radio en remoto, su titular la prueba entera desde el panel local (`http://127.0.0.1:8789`), en **Radios**, pestaña **Prueba completa** de cada radio. La prueba pasa por el mismo camino que usan los operadores remotos (permiso, banda, potencia, PTT y confirmación de RX), así que valida lo que luego se usará.

1. Activa antes la TX de la radio (sección **Transmisión**).
2. Conecta una carga ficticia o una antena adecuada y ajusta la potencia **en la propia radio**: el preflight solo lee la potencia, nunca la cambia.
3. Indica la frecuencia (dentro de una banda), el límite de potencia de la prueba (W), la ROE máxima (1,5 a 3; 2 por defecto) y los modos. FT8 y FT4 transmiten «DE &lt;indicativo&gt;», así que piden tu indicativo.
4. Marca «Estoy delante de la estación» y la declaración de la carga. No vienen marcadas y se desmarcan tras cada prueba.
5. Pulsa **Iniciar preflight**. Se comprueban, por orden: identificación, frecuencia y modo de RX, audio de RX, lectura real de hasta 20 ajustes del menú (si no se lee ninguno, ese paso falla pero las TX siguen), una escritura real de un ajuste de recepción del menú (lo cambia, lo relee y deja el valor anterior; si falla, las TX siguen) y cada modo de TX (voz: tono de 1 kHz durante 3 s, como máximo 5 s; CW: «TEST», como máximo 10 s; FT8/FT4: un periodo). Tras cada TX se exige volver a RX en 2 s. Si una TX supera la potencia o la ROE límite, se corta y las demás no se hacen. **Parar**, o que la sesión del panel se cierre o caduque, corta la prueba al momento.
6. Con un informe **completo** y sin fallos, pulsa **Validar**. Solo los modos validados quedan disponibles en remoto.

Estados de la tarjeta:

| Estado | Qué significa |
|---|---|
| Validada | Hay un preflight validado y la configuración no ha cambiado. Solo se permiten los modos que pasaron. |
| Sin preflight (aviso) | Radio que ya existía al instalar esta versión: sigue disponible, con aviso, hasta que la valides o cambies su configuración. |
| Pendiente | Radio nueva: no se ofrece en remoto hasta validar un preflight. |
| Configuración cambiada | Cambió la conexión, el modelo o los recursos compartidos: vuelve a pasar el preflight. Cambiar la potencia nominal no invalida. |

Los informes (los 20 últimos por radio) se guardan solo en este PC, en `preflight/` dentro de la configuración del agente. **JSON** y **Markdown** los descargan a tu navegador; nada se envía fuera sin que tú lo hagas. Si marcas **Quiero compartir informes con BricoHams**, el botón **Compartir** de cada informe descarga una copia sin tu indicativo y abre tu programa de correo con un resumen para support@bricohams.org: adjuntas el archivo y decides si lo envías. Esos informes nos ayudan a añadir pruebas de radios reales al código.

La escritura de menús desde el acceso remoto se activa por radio solo al validar un preflight cuyo paso de escritura de menú haya pasado, y se vuelve a cerrar si la configuración cambia o si validas otro informe sin ese paso. Las radios sin preflight (aviso) no la tienen. Los niveles del panel (Hamlib) y la potencia siguen sus propias reglas. Las transmisiones del preflight se anotan en el registro como `preflight-tx-start`/`preflight-tx-end`, sin operador.

## Identidades administrativas y auditoría

La configuración inicial del agente genera `remote-agent-identity.pem`, con una clave privada P-256 y un certificado autofirmado. Al activar el modo multioperador se reutiliza esa identidad. Renovar el certificado o cambiar la IP conserva la huella de la clave pública. Una instalación multioperador que pierde su identidad debe recuperarla desde su copia protegida.

El enlace y el QR de **Agregar estación** incluyen la huella SHA-256 de la clave pública del agente. El escritorio y Android guardan esa huella y autentican la conexión TLS con ella. El cliente crea además su propia clave de dispositivo durante el alta. El código de la invitación y el número que confirma el administrador vinculan ese dispositivo a su operador. El cliente de escritorio rechaza también certificados fuera de vigencia.

La conexión cifrada cubre el tramo entre el agente y el cliente de escritorio o Android. La consola embebida de escritorio usa un proxy local en el mismo ordenador. El enlace contiene un código de alta temporal y se comparte por un canal de confianza. La clave privada del agente permanece en el equipo que la generó.

En el panel local, entra con el PIN de la estación y abre **Ajustes → Usuarios**. Crea una cuenta individual con un nombre de usuario en minúsculas y una contraseña de al menos 15 caracteres. La persona puede entrar con su cuenta y administrar la estación. El PIN de recuperación gestiona las altas y bajas de cuentas locales. Al revocar una cuenta se cierran sus sesiones activas. La consola de operadores sigue usando el alta de dispositivos y los permisos por radio existentes.

El agente guarda las cuentas administrativas en `remote-identities.sqlite` dentro del directorio de configuración. Las contraseñas se guardan como hashes scrypt con sal individual. El bloqueo tras cinco fallos dura 15 minutos y persiste tras reiniciar. El panel requiere una versión de Node con `node:sqlite`. En Windows protege el directorio con ACL del usuario del agente y en Unix con permisos del propietario. La base de datos de identidades requiere un respaldo protegido aparte de los respaldos existentes.

Los archivos `audit/admin-AAAA-MM-DD.jsonl` registran en UTC las escrituras HTTP del panel, el resultado y, cuando se conoce, un identificador de actor. Las altas y revocaciones de cuentas locales incluyen el identificador de la cuenta afectada. La auditoría mantiene fuera las contraseñas, los PIN, los tokens y los cuerpos de las solicitudes. El panel avisa si falla la escritura. Define la retención y exporta los registros a un almacenamiento con acceso restringido si necesitas evidencia protegida contra cambios por usuarios del sistema.

El panel de administración admite Google y cuentas personales de Microsoft, como Outlook.com y Hotmail, mediante OpenID Connect. La cuenta federada hereda la autorización del administrador local al que se vincula. Los operadores de radio siguen usando el alta de dispositivos y los permisos por radio. Para cuentas de empresa o de club, como Microsoft Entra, Okta o Keycloak, usa SAML 2.0. Google Workspace exige una URL de respuesta `https` para SAML, así que sus cuentas entran con Google (OAuth 2.0). El acceso federado desde los clientes remotos queda fuera de este flujo.

Todo se configura en el panel, en **Ajustes → Entrar con Google, Microsoft o SAML**. Solo lo ve quien entra con el PIN de la estación. Los datos se guardan en `remote-federation.json`, dentro del directorio de configuración. El secreto de Google se guarda cifrado y el panel no lo vuelve a mostrar.

Los secretos de Google y del relé se cifran con AES-256-GCM. La clave está en `relay.key`, en el mismo directorio. En Windows, DPAPI protege esa clave para la cuenta que ejecuta la estación: copiar la carpeta a otro PC o abrirla con otra cuenta no permite leer los secretos. En Linux y macOS es un archivo que solo puede leer su propietario (0600): quien copie toda la carpeta podrá leerlos. Un programa que se ejecute con la misma cuenta también puede leerlos. Si cambias de PC o de cuenta de Windows, detén la estación, borra `relay.key` y vuelve a escribir los dos secretos en el panel. La clave privada de la estación (`remote-agent-identity.pem`) y las credenciales que escribas a mano en `remote-agent.json` no se cifran: protege esa carpeta.

La guía [Entrar en el panel con Google, Microsoft o SAML](AYUDA-CUENTAS-PANEL.md) explica paso a paso cómo registrar la aplicación en cada proveedor, con todas las direcciones, y cómo vincular la cuenta y probarla.

### Configurar los proveedores con variables de entorno

También puedes configurar Google y Microsoft con variables de entorno, útiles en un servicio. Si un proveedor está guardado en el panel, manda lo guardado. Las variables deben llegar al proceso del agente. En una instalación de desarrollo, configúralas en la terminal que vaya a iniciarlo. Los ejemplos habilitan ambos proveedores. Omite las variables del proveedor que no utilices.

**Windows, PowerShell**

```powershell
$env:RADICODEX_GOOGLE_CLIENT_ID = Read-Host "ID de Google"
$env:RADICODEX_GOOGLE_CLIENT_SECRET = Read-Host "Secreto de Google" -MaskInput
$env:RADICODEX_MICROSOFT_CLIENT_ID = Read-Host "ID de Microsoft"
node remote-station.cjs --headless --admin
```

**Linux y macOS, Bash**

```bash
read -r -p "ID de Google: " RADICODEX_GOOGLE_CLIENT_ID
read -r -s -p "Secreto de Google: " RADICODEX_GOOGLE_CLIENT_SECRET
printf '\n'
read -r -p "ID de Microsoft: " RADICODEX_MICROSOFT_CLIENT_ID
export RADICODEX_GOOGLE_CLIENT_ID RADICODEX_GOOGLE_CLIENT_SECRET RADICODEX_MICROSOFT_CLIENT_ID
node remote-station.cjs --headless --admin
```

Si tu arranque habitual incluye `--config-dir`, conserva ese directorio para utilizar las cuentas de la estación existente. En instalaciones como servicio, configura el entorno en el gestor del servicio y reinicia el proceso desde allí.

Si usas variables, reinicia el agente para que las lea; lo guardado en el panel vale al momento. Después [vincula la cuenta y pruébala](AYUDA-CUENTAS-PANEL.md#vincular-la-cuenta-y-probar).

El agente usa código de autorización con PKCE S256, estado y nonce de un solo uso, y valida la firma, el emisor, la audiencia y la vigencia del ID token. La auditoría conserva el resultado del retorno y los identificadores internos de los vínculos aceptados. Los tokens del proveedor se usan durante la validación y se descartan. En SAML exige una aserción firmada con el certificado guardado, dirigida a esta estación, reciente y que responda a una petición de ese mismo navegador; cada respuesta sirve una sola vez.

Estos controles aportan registros y gestión de acceso para un sistema de gestión ISO/IEC 27001. La conformidad requiere procesos organizativos, evaluación de riesgos y evidencias operativas. El estado de cada control está en [Controles técnicos de ISO/IEC 27001](CONTROLES-ISO27001.md).
