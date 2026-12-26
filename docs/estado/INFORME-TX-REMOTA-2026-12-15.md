# Informe: TX remota v2 y relé (2026-12-15)

Rama `feat/remote-tx` (worktree `C:\HamRadio\_copilot_runs\remote-tx`). Todo en commits **locales**; nada subido a GitHub.

## Estado

| Parte | Estado | Commit |
|---|---|---|
| Micrófono perdido suelta el PTT; avisos de corte de TX | Hecho | 1f808e78 |
| Panel: errores en la tarjeta, Desbloquear, recursos/aislamiento, sesión 10→60 min, fin de la avalancha de 401 | Hecho | 23a9922b |
| Consola: texto de TX correcto, equipo retirado, avisos de micrófono, sin «Error del rotor.» sin rotor | Hecho | 531335f3 |
| FTX-1: potencia leída con la orden CAT `PC` (cabezal / SPA-1) para el permiso y el registro; vigilante robusto con carga | Hecho | 1f473756 |
| Relé propio como entrada v2 (Tarea 7) | Hecho | 6ab4f565 |
| Clientes por el relé; el QR lo lleva (Tarea 8) | Hecho | c4a3fd51 |
| Consola Android por el relé (puente local en la app) | Hecho | da024a33 |
| Documentación 5 idiomas + CHANGELOG (Tarea 9, paso 1) | Hecho | eb1b909f |
| Revisión de seguridad independiente + arreglos | Hecho | 2ac4e2b1 |
| Pruebas inestables con carga | Arregladas | e4d356d0, 24c28d72, aadc281f |
| Pruebas de banco (Tarea 9, paso 3) | **Pendiente: necesita al titular** | — |
| PR / push / etiqueta v1.0.0 | **Pendiente de tu decisión** | — |

## Verificación

- `npm test` completo: 1878 pasan, 0 fallan, 3 omitidas.
- Android `:app:testGithubDebugUnitTest`: 785 pruebas, 0 fallos; lint en verde.
- `check-secrets`: limpio en cada commit.

## Revisión de seguridad

Sin hallazgos críticos ni altos: todo camino de TX pasa por el permiso y falla cerrado.
Arreglados: potencia nominal por debajo del máximo del modelo (medio), límite de peticiones compartido por el relé (medio),
token del puente Android al pausar, carrera del vigilante, FT8/FT4 sin latido del cliente, permiso completo revisado cada 250 ms
en TX, canales pendientes del relé limitados.

**Queda para tu decisión (bajo):** cada pulsación de PTT se anota en la misma lista de auditoría (10 000 entradas) que los
eventos de seguridad; unas 5000 pulsaciones desplazan los registros antiguos de activaciones y altas.
Opción: registro de TX en un archivo propio rotativo.

## Lo que necesita al titular

1. **Pruebas de banco** con carga ficticia, ≤ 2 s, 14.200.700: repetir la 3 (voz), 4 (CW y sintonía), 5 (FT8) y QMX+/truSDX.
   La TX está desactivada en todas las radios: hay que activarla en el panel (las declaraciones son tuyas).
   La estación de prueba sigue con el código anterior: reiníciala para probar lo nuevo.
2. **Restaurar EA5KAO a 10 W** en el panel (quedó en 100 W; inofensivo mientras la TX esté desactivada).
3. **Cambiar el PIN del agente de prueba** (se pegó en la conversación).
4. Al terminar el banco: parar la estación y el vigilante de PTT, restaurar `remote-station.json` desde
   `remote-station.before-bench-tx.json` y comprobar que no queda ningún rigctld.
5. Decidir push de `feat/remote-tx` y el PR.

## Notas

- El catálogo añade `maxPowerW` solo para 9 modelos (IC-705 10 W; IC-7100, IC-7300, IC-7610, IC-9700, TS-590SG, FT-710,
  FT-991A y FT-891 100 W). Con un modelo desconocido se usa la potencia nominal que escribas: escribe el máximo real de la radio.
- Al regenerar la ayuda quedaron ~200 archivos `ayuda-*.html` y `F4HWN-PRESETS.md` marcados como modificados solo por finales
  de línea (sin cambios de contenido); no se han incluido en ningún commit.
- `android/local.properties` (ignorado por git) apunta al SDK local para poder compilar.

## Menús de radio en remoto (15-12, tarde)

Encargo del propietario: «Activar los menús de todas las radios soportadas».

- **Perfiles asignados** en `station-test/remote-station.json` (copia previa en `remote-station.json.bak-before-profiles`):
  `ftx-1` → Yaesu FTX-1, `qrplabs-qmx` → QMX, `trusdx` → (tr)uSDX. Con el perfil, el FTX-1 usa los comandos CAT del
  catálogo (también la sintonía ATAS por `AC`).
- **FTX-1:** menú EX activo en banco. Hay 414 ajustes, 161 editables (157 del menú EX y 4 del panel frontal), y las lecturas
  en vivo funcionan.
- **QMX / QMX+:** el menú se lee de la propia radio con `MM`/`ML` (manual CAT QMX fw 1_04_003).
  - En banco: 541 ajustes, 61 editables (recepción y manipulador). «System config», calibración, textos, máscaras y la
    tabla de bandas son de solo lectura.
  - Escritura real: «Mute at min. vol.» NO → YES → NO, con copia previa, relectura y auditoría.
  - Rechazos comprobados: un ajuste «never» y uno de TX con la TX del QMX desactivada.
- **(tr)uSDX:** su CAT (subconjunto TS-480) no tiene menú; solo el panel frontal de Hamlib.
- **MD9600:** radio de codeplug, no CAT, y sigue inalcanzable en la red.
- **Resto del catálogo** (Yaesu newCAT, Kenwood, Elecraft, Flex; Icom pendiente de aceptar las condiciones):
  - es la tarea 9 del plan;
  - hace falta un catálogo por familia sacado del manual CAT, y el texto de las tablas sale desordenado del PDF;
  - sin una radio de cada familia no se puede verificar la dirección de cada ajuste, así que siguen en solo lectura.
- Ninguna transmisión. Ningún push.

## Potencia, Android y accesorios (15-12, última parte)

- **Potencia RF (tarea 5, solo código y pruebas):**
  - ajuste «RF power» en vatios enteros;
  - FTX-1 con `PC<cabezal><www>`: cabezal de campo 1–10 W, SPA-1/Optima 5–100 W;
  - el resto de radios con `L RFPOWER` como fracción de la potencia nominal declarada;
  - el central y el agente rechazan subir por encima del límite del operador o de la nominal; bajar siempre se permite;
  - **no se ha probado en las radios reales** (regla: nunca cambiar potencia en remoto sin el propietario).
- **Android (Galaxy S20 FE, app `.debug`, depuración inalámbrica):**
  - alta por invitación con número de comprobación igual en móvil y agente;
  - consola conectada al QMX (fw 1_04_010, 7.074 MHz, RX, latencia 7–31 ms);
  - la pestaña Radio carga los 541 ajustes del QMX;
  - escritura real desde el móvil de «Mute at min. vol.» NO → YES → NO, auditada con el cliente del móvil;
  - corregido en la consola: valores duplicados («YES · YES») y contador sin etiqueta («541 · 61»).
- **Accesorios por radio (tarea 7):**
  - cada radio de `remote-station.json` lleva sus `accessories`:
    - antena `fixed`/`dynamic`;
    - sintonizador con potencia nominal;
    - amplificador con potencia de salida y enlace local;
  - el catálogo marca con `fits` los equipos propios de una radio (ATU y ATAS del FTX-1, SPA-1, ATU del IC-7300/IC-705); un equipo que no encaja se rechaza;
  - el central pasa los accesorios a cada agente de radio, y el antiguo `remote-agent.json` solo vale para la radio que nombra:
    - `tunerKind: atas` pasa a sintonizador ATAS con antena dinámica;
  - cambiar los accesorios desde el administrador desactiva la TX de esa radio hasta que el propietario la vuelva a activar.
  - el formulario de cada radio en la página de administración tiene ya la sección «Accesorios»: solo ofrece los equipos que encajan con el modelo y conserva los datos de enlace del amplificador (commit f08b387a).
  - **Hecho:** el rotor de la estación pertenece a un recurso de antena (`rotor.resource`); solo lo mueven quienes controlan un equipo de esa antena, y una estación antigua sin el campo usa el único recurso que tenga.
- **Tarea 9 (menús EX de Yaesu newCAT, solo lectura):**
  - FT-710 (296 ajustes), FTDX10 (197) y FTDX101MP/D (193), sacados de la tabla «MENU Chart» de cada manual CAT con `scripts/build-yaesu-ex-menus.cjs`;
  - el generador rechaza huecos, duplicados y filas sin número de dígitos; los manuales siguen fuera de git y el catálogo solo guarda números de menú, etiquetas, rangos y dígitos;
  - todos los ajustes son de solo lectura hasta comprobar el mapa en una radio de cada modelo; potencia máxima, TX INHIBIT y EMERGENCY quedan siempre en «never»;
  - el agente lee en vivo los menús EX de esas familias (solo lectura);
  - FT-991A (153), FT-991 (151) y FT-891 (159) añadidos el 16-12 desde la tabla «EX MENU» de una fila por línea; el agente solo deja pasar la lectura con la longitud exacta del número (3 o 4 cifras), porque en esas radios `EX0010` ya sería una escritura. El arreglo del generador también corrige rangos que salían como listas de 2–3 opciones falsas en FT-710/FTDX10/FTDX101.
  - FTDX1200 (196) añadido el 16-12: su tabla sí trae las cifras, aunque partida por otra orden; el generador la salta hasta el último número declarado. Un valor repetido en el manual (RTTY SHIFT «1: 170 Hz 1: 200 Hz» en FTDX1200, FT-991 y FT-991A) ya no se muestra como lista, sino como texto.
  - Escritura activada el 16-12 a petición del titular en los mapas sacados del manual (FT-710, FTDX10, FTDX101, FT-991A, FT-991, FT-891, FTDX1200): solo ajustes rx/tx con rango del manual que cabe en las cifras; potencia, manipulación, VOX/MOX, sintonizador, temporizador de TX y emergencia siguen sin cambiarse en remoto. Cada escritura exige operador y RX, guarda el valor anterior, relee y restaura si no coincide. El panel marca estos ajustes «sin comprobar en esta radio».
  - Añadidos el 16-12: FT-2000 (149) y FTDX5000 (176) con escritura rx/tx; FT-950 (118) y FTDX3000 (196) solo lectura, porque su manual no da el número de cifras. Las líneas de opciones partidas fuera de orden (FT-2000, FT-950) no se atribuyen: esos ajustes muestran solo las opciones de su primera línea. Erratas corregidas de forma explícita: FT-2000 «138» repetido es 139; FT-2000 143/144/147 cambian según la variante (FT-2000/FT-2000D) y quedan como solo lectura. RTTY SHIFT con el valor 1 repetido deja de ser lista también en FT-710/FTDX10/FTDX101.
  - Kenwood TS-890S (153) y TS-990S (183) añadidos el 16-12 desde las tablas «EX Command Parameter Lists» (`pdftotext -table`). P5 es el índice de la opción: `EX<P1P2P3> <P5>;`. Solo hay lista de opciones donde la tabla no deja dudas (etiquetas limpias, en su columna, sin celdas partidas): 54 y 41; el resto se lee pero no se escribe. Escribibles: 28 y 22 ajustes rx/tx (pantalla, pasos, exploración, filtros RX…); TX Inhibit, potencia, manipulación, sintonizador, PKS/PSQ y apagado automático siguen bloqueados. Comprobado con Hamlib 4.7.2: rigctld parte `W EX00404 001; 0` por el espacio y enviaría `EX00404` sin «;», así que las escrituras Kenwood van como bytes `\0xNN`; la prueba de extremo a extremo (rigctld real + radio simulada) escribe y relee `EX00404 001`. El reinicio a valor de fábrica (P4 = 9) nunca pasa.
  - Elecraft K4 añadido el 16-12, solo lectura: 89 ajustes de la lista «ME (Menu Parameter)» del Programmer's Reference rev. D12, leídos con `ME<id>;` (respuesta `ME<id>.<valor>;`). No se escribe nada: el manual no da tipos ni rangos (salen de `MEDF` en la radio, con un formato sin documentar), y el comparador solo deja pasar lecturas `ME<id>`.
  - K3/K3S/KX3/KX2 no se añaden: su menú se lee con `MN<nnn>;` + `MP;` + `MN255;`, que abre y cierra el menú en la pantalla de la radio, y el manual no da rangos. Haría falta una secuencia de varios pasos y una prueba en banco.
  - FT-450D añadido el 16-12 (64 ítems) desde la TABLE 2 en `pdftotext -layout`: la columna P2 sale desfasada de las filas pero en su orden, así que se asigna por orden y el generador exige tantas celdas como filas (cotejado a mano ítem por ítem). El manual no da columna de dígitos: se toman del ancho de los valores con ceros («0: OFF» 1, «005 ~ 100» 3). Escribibles: 6 rx/tx (BEEP TONE, DIAL STEP, MIC GAIN, METER PEAK HOLD, RTTY SHIFT, STBY BEEP); RF POWER SET, TUNER/ATAS y las tablas 3-6 siguen en solo lectura. El FT-450 (sin D) no se añade: su manual es otro.
  - FTDX9000 (176) añadido el 16-12 desde la «TABLE 1» de la referencia CAT EH010H121 (`pdftotext -raw`, una fila por línea), con 92 ajustes escribibles rx/tx. Se muestran pero no se escriben:
    - 170 MAXIMUM OUTPUT POWER LIMIT y 173 TUNER DRIVEING POWER, porque sus valores cambian entre la versión D/Contest y la MP;
    - 021 MY SCREEN y 022 LEVEL INDICATOR, porque son campos de 7 bytes;
    - 075 RTTY MARK FREQUENCY, porque su numeración (1/2) es dudosa: la fila anterior del mismo manual tiene una errata y el FTDX5000 usa 0/1.
  - QRP Labs y truSDX (16-12):
    - **QCX/QCX+:** menú leído de la propia radio con `QM` (manual de operación fw 1.08/1.09), en `qcx-menu.cjs`.
      - Solo se escriben elementos de lista, por índice (`QMm.ssv`). Los números no se escriben, porque la radio no da su rango.
      - Siempre cerrados: Mensajes (2), Baliza (6), Alineación (8), Equipo de prueba (9), Semi QSK, y todo lo que caiga en las reglas generales; «RATE» incluye RIT rate.
      - El QDX comparte el perfil `qrplabs-qcx-qdx`, no tiene `QM` (responde «?;») y su menú queda vacío.
    - **QDX:** sus órdenes Q0–QJ (manual fw 1_10) solo duran la sesión y casi ninguna trae rango, así que no se añaden.
    - **truSDX:** según la referencia de DL2MAN no tiene menú por CAT; solo frecuencia, modo, TX/RX y su flujo de audio. Por la misma razón, la escritura de AGC pendiente en el banco no se puede hacer por CAT.
    - Nada de esto se ha probado en una radio real; en el banco no hay QCX ni QDX.
  - Pendiente: TS-590S/SG (sin manual local). Ninguna radio del banco es de estas familias, así que esto no se ha probado en una radio real.
- **Tarea 8 (banco):**
  - hecho: lectura de menús del FTX-1, ajustes del QMX/QMX+ y escritura `rx` desde Android;
  - pendiente con el titular presente: potencia 10 W → 5 W → 10 W en el FTX-1 con lectura `PC`, rechazo por encima del límite, y escritura de un ajuste `rx` (AGC) en el FTX-1 y en el truSDX. La estación de pruebas está parada a petición del titular.

## 16-12: menús abiertos a escritura (petición del propietario)

- Los ajustes de menú cuya etiqueta no tiene clase ya no quedan en «never»: pasan a la clase `tx`, que exige control, permiso de transmisión y TX activada en el equipo. Las clases `rx` siguen igual. Escribibles en los menús CAT: de 768 a 1367 (FTX-1 203, FT-710 184, FTDX10 94, FTDX101 120, FT-991A 107, FT-991 107, FT-891 80, FTDX1200 155, FT-2000 80, FTDX5000 140, FT-450D 32, TS-890S 37, TS-990S 28).
- Siguen cerrados, por seguridad:
  - manipulación o TX automática (VOX SELECT/OPERATION, BK-IN, PTT, PKS/PSQ, TX-GND, ATAS, sintonizador, TX HOLD tras sintonizar, balizas);
  - potencia (cualquier ítem de potencia, incluido QRP MODE: la potencia solo cambia con su control y su límite);
  - límites de TX y región;
  - enlace (velocidad CAT, RTS, 232C, LAN, USB, apagado automático, standby);
  - calibración y reinicio (FREQ ADJ, referencia de frecuencia).
- Siguen en solo lectura por falta de formato:
  - ítems de texto;
  - ítems sin rango en el manual;
  - FT-950 y FTDX3000 (sin número de cifras);
  - K4 (sin tipos ni rangos);
  - filas Kenwood con tabla ambigua.
- Las reglas de exclusión ahora comparan sin distinguir mayúsculas (el TS-890/TS-990 escribe «Baud Rate», «Automatic Power Off»).
- La consola web pide confirmación antes de escribir un ajuste marcado «sin comprobar en esta radio». Cada escritura sigue con copia previa, relectura y restauración si no coincide, y se rechaza durante la TX.
- La app Android muestra la consola en un WebView: `WebConfirm` convierte esa confirmación en un diálogo nativo (Aceptar escribe; Cancelar, atrás o la actividad cerrada no escriben), en la consola remota y en la estación remota.
- Pendiente: nada de esto se ha probado en una radio real.

## 16-12: cliente de Windows en MSIX

- `scripts/build-msix.ps1` empaqueta el cliente de escritorio, es decir, el mismo contenido que el ZIP de Windows: la app montada por `scripts/stage-app.sh` (ahora compartido con `build-installers.sh`) y Node.js comprobado con `SHASUMS256.txt` de nodejs.org.
- Requisitos: Windows SDK (`makeappx`, `signtool`) y Git Bash.
- Uso: `pwsh scripts/build-msix.ps1 -Version v0.10.0 -NodeVersion 22.24.0 [-CertThumbprint <huella> | -DevCert]`.
- Funcionamiento: el menú Inicio abre `runtime\node.exe`, que ejecuta `launch.cjs`. El lanzador arranca el servidor local oculto en 127.0.0.1:8787 (si no estaba ya en marcha) y abre el navegador, igual que `Start.ps1`.
- Firma:
  - `-DevCert` crea (o reutiliza) un certificado de prueba «CN=BricoHams RadiCodex Dev» en el almacén del usuario y exporta su parte pública `.cer`.
  - Windows solo instala el MSIX si ese `.cer` está en «Personas de confianza» del equipo, lo que requiere administrador.
  - Para publicar hace falta un certificado de firma de código real; su sujeto pasa a ser el Publisher del paquete.
- Comprobado el 16-12 (Node 22.24.0, 41,7 MB): el paquete se desempaqueta con todos los archivos y lleva la firma de prueba. El lanzador, ejecutado desde `C:\Windows\System32` con los mismos parámetros que el manifiesto, levanta el servidor (HTTP 200).
- Instalado el 16-12 con `Add-AppxPackage` (tras confiar el `.cer` en «Personas de confianza») y abierto desde el menú Inicio: servidor en 127.0.0.1:8787, HTTP 200.
- El lanzador guarda la salida del servidor en `~/.radicodex/launcher.log`, y el servidor ahora incluye el error real cuando no arranca.
- Problema visto y resuelto en la prueba: un archivo de diagnóstico creado antes desde una consola de administrador (integridad alta y sin permiso del usuario) impedía arrancar con `EPERM`. Se corrigió ese archivo. El riesgo existe para cualquier usuario que haya ejecutado el servidor como administrador.
- CI: la publicación sigue generando solo el ZIP. El MSIX no se añade al flujo hasta tener un certificado de firma, porque un MSIX sin firmar no se instala.

## 16-12: agente integrado en el cliente instalado

- El cliente de escritorio ya permite activar el agente desde «Herramientas de estación → Remote shack» (`remoto.html`: guardar configuración e iniciar).
- Los instaladores (ZIP, deb, Arch, FreeBSD, MSIX) no incluían `qmx-menu.cjs` (que `remote-agent.cjs` carga al arrancar), `remote-relay-link.cjs` y `remote-ptt-release.cjs` (del agente multirradio), ni `remote-signup.js` (registro en la consola remota). Por eso el agente instalado no podía arrancar. Tampoco incluían `ferrite-backup*.js` ni `package.json`.
- Corregido. Una prueba nueva exige que todo módulo local que cargue un archivo empaquetado vaya también en el paquete.
- Comprobado en el MSIX instalado: los módulos del agente cargan, y «Remote shack» y `api/remote/status` responden HTTP 200. No se arrancó la estación porque abriría la radio y sus puertos.

## 16-12: RadiCodex y RadiCodex Station para cada sistema operativo, con OTA

Diseño aprobado: `docs/superpowers/specs/2026-12-16-desktop-agent-packages-ota-design.md`. Android sigue siendo una sola app.

| Sistema | RadiCodex | RadiCodex Station (solo agente) |
|---|---|---|
| Windows x64 | `radicodex-windows-x64.msix` + `radicodex.appinstaller` | `radicodex-station-windows-x64.msix` + `radicodex-station.appinstaller` (arranca al iniciar sesión) |
| Debian / Raspberry Pi | `radicodex-<v>-{amd64,arm64,armhf}.deb` | `radicodex-station-<v>-….deb` (servicio activado; incompatible con el paquete del cliente, que ya trae el servicio desactivado) |
| Arch | `radicodex-<v>-arch.tar.gz` | `radicodex-station-<v>-arch.tar.gz` |
| FreeBSD | `radicodex-<v>-freebsd-amd64.tar.gz` | `radicodex-station-<v>-freebsd-amd64.tar.gz` (rc.d con `daemon -r`) |
| macOS x64 / arm64 | `radicodex-<v>-macos-*.tar.gz` (nuevo) | `radicodex-station-<v>-macos-*.tar.gz` (LaunchDaemon, sin necesidad de iniciar sesión) |

**OTA**
- **Linux, FreeBSD y macOS:** `ota-updater.cjs` descarga `radicodex-app.tar.gz` de `releases/latest`.
  - Verifica `SHA256SUMS`, su firma y la firma del archivo con la clave OTA de `ota.js`.
  - Descomprime la versión en el directorio de estado; el paquete instalado no se toca.
  - El lanzador arranca la versión pendiente. Pasa a actual tras 60 s funcionando; si falla 3 arranques, se vuelve a la anterior.
  - Station reinicia el servicio solo cuando la radio no está en TX. El cliente aplica la versión en el siguiente arranque.
- **Windows:** la OTA la hace Windows mediante el `.appinstaller`, que comprueba al abrir la app y en segundo plano.
- **Publicación:** `scripts/sign-release.cjs` firma con el secreto `RADICODEX_OTA_PRIVATE_KEY`. Los MSIX se construyen en `windows-latest` y se firman con los secretos `MSIX_PFX` y `MSIX_PFX_PASSWORD`. Si falta algún secreto, el flujo avisa y no publica nada que no se pueda verificar.

**Comprobado el 16-12**
- Pruebas de `ota-updater` con un `tar` real:
  - elegir la versión, confirmarla y volver atrás;
  - instalar una versión firmada;
  - rechazar bytes que no coinciden con la firma;
  - formato de `sign-release`.
- Los dos MSIX se construyen con su `.appinstaller`.
- La entrada del MSIX de Station, desempaquetada y con un perfil vacío, arranca el modo de configuración (puerto 8073, PIN y huella TLS) sin tocar la radio.

**Sin comprobar**
- La instalación en Debian, FreeBSD y macOS reales (sí se comprobó en WSL, Kali: build completo de 19 artefactos con `SHA256SUMS` correcto; `.deb` de estación con `Conflicts: radicodex`, `postinst` y `prerm`; y el lanzador del `.deb` arrancando la versión OTA pendiente y volviendo a la instalada tras 3 arranques fallidos).
- Una actualización OTA de extremo a extremo con una publicación real firmada.
- La instalación del MSIX de Station en este PC: no se hizo para no arrancar el agente con la configuración real del FTX-1.

## Preflight de cada radio (16-12)

- **Qué hace:** el titular, delante de la estación y con carga, prueba cada radio desde la tarjeta **Preflight** del panel local: identificación, RX (frecuencia, modo y audio), lectura de menús y cada modo de TX (voz, CW, FT8, FT4) por el mismo camino que los operadores remotos. Valida el informe y solo los modos validados quedan en remoto.
- **Sin bloquear lo instalado:** las radios que ya existían al arrancar esta versión siguen disponibles con aviso hasta validarse o cambiar su configuración. Las radios nuevas esperan al preflight.
- **Límites:** la potencia solo se lee (nunca se cambia); la prueba se corta si supera el límite de potencia o de ROE; voz 5 s y CW 10 s como máximo; vuelta a RX en 2 s. Parar o cerrar la sesión del panel corta la prueba.
- **Datos:** los informes se quedan en el PC (20 por radio), con exportación JSON/Markdown al navegador del titular.

**Comprobado el 16-12** (radio simulada): ejecución completa de voz y FT8, parada a mitad de TX (PTT liberado, informe «cancelado»), corte por potencia, cierre de sesión que para la prueba, bloqueo por radio y modo, y estado «configuración cambiada».

**Sin comprobar:** el primer preflight real, en el FTX-1 a 10 W como máximo y con carga ficticia, con el titular presente.
