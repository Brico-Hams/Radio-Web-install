# Inventario de RadiCodex frente al mandato del 2026-12-07

Documento de estado, solo lectura sobre el código. Sin datos secretos ni de REMER. Fuentes vinculantes (si discrepan, **gana el diseño**):

- `docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md` (en adelante «diseño», §1-§16).
- `docs/superpowers/plans/2026-11-30-estacion-multioperador-fase-1.md` («plan»).
- `docs/superpowers/2026-11-30-traspaso-fase-1.md` («traspaso», decisiones R1-R16 y F1-F13).

Leyenda de estado: **hecho**, **parcial**, **pendiente**, **excluido por diseño**. «sin evidencia» = no hay código, prueba ni documento en el repositorio que lo pruebe.

Abreviaturas de pruebas (archivos reales en `tests/`): `remote-agent-v2*` = `remote-agent-v2.test.cjs`, `remote-agent-v2-review.test.cjs`, `remote-agent-v2-keying-review.test.cjs`; `remote-agent*` añade `remote-agent.test.cjs`; `remote-station*` = `remote-station.test.cjs`; `remote-ui*` = `remote-ui-audio.test.cjs`, `remote-ui-buttons.test.cjs` (más `spectrum-core.test.cjs`); `remote-audio*` = `remote-audio.test.cjs`, `remote-txaudio.test.cjs`; `remote-rotor*` = `remote-rotor.test.cjs`, `remote-rotor-ui.test.cjs`; `diagnostics*` = `diagnostics.test.cjs`; `station-*` = `station-devices.test.cjs`, `remote-accessories.test.cjs`, `remote-amplifier-drivers.test.cjs`; `remote-*` (R/F) = las pruebas `remote-*.test.cjs` de cada módulo. `remote-log*`: **sin prueba propia identificada** para `remote-log.cjs`.

## 1. Estado del repositorio

| Elemento | Valor |
|---|---|
| Rama de trabajo | `docs/radicodex-inventory` |
| Commit de `origin/main` | `116e9b7d` («Merge pull request #16 from Brico-Hams/feat/multiop-phase1»); la rama está en el mismo commit |
| Fusiones relevantes en main | #15 (tarea 4, `f659d184`), #17 (tarea 6, `41fa6167`), #19 (tarea 7, `8daf5be9`), #20 (tarea 8, `e36f7b40`), #21 (tarea 9, `1224b348`), #22 (`558841f9`), #24 (`2b04c733`), #16 (fase 1 a main) |
| PR abiertas (confirmadas con `gh pr list`) | #23, #18, #14 |
| Documento de traspaso | Marca la tarea 5 como «Pendiente», pero sus commits (`348b73d5`, `9a12cc21`, `b6a9c2a5`, `669eca03`, `08b53129`) están en main (contenidos en las ramas `claude/multiop-task-4` … `-9` y en `origin/main`) |

### 1.1 PR abiertas y evidencia que solo existe en ramas (no en main)

| PR | Rama | Contenido | Evidencia / límite |
|---|---|---|---|
| #23 | `claude/qa-android-2026-12-06-7fb903` (7 commits, `73b5af26`) | Correcciones del QA de Android: `AnonymousDiagnostics.kt`, idioma, escaneo BLE, valores por defecto de la comprobación OTA; añade `docs/QA-ANDROID-2026-12-06.md` y `docs/qa-2026-12-06/*.jpg` | Samsung SM-G780G, Android 13, RadiCodex 1.6.0. Pasa: arranque, idiomas, tema oscuro, plantillas, diagnóstico, rotación, 3/3 pruebas conectadas. RT-950 por BLE conectó pero el apretón de manos de clonado agotó el tiempo. **No se ejecutó:** flasheo, TX/PTT, escritura en radio, pérdida real de red, TalkBack |
| #18 | `claude/project-thread-5txmjc` (7 commits, `ae1cae76`) | «Respaldo completo de la RT-950 Pro (Ferrite) desde Web Install»: `docs/ferrite/RESPALDO-COMPLETO.md`, `ferrite-backup.js`, `tests/ferrite-backup.test.cjs` | Copia de datos **solo lectura** en radio real: PASS (RT-950 Pro, Ferrite 0.9.10 TX, 2026-12-06). No incluye calibración. La opción «copia completa» carga un lector y reinstala Ferrite, es decir, **escribe firmware del MCU** |
| #14 | `claude/project-thread-sy6ucx` (10 commits, `3f8a28f0`) | «Validación primera versión: matriz de aceptación y corrección de plantillas»: `docs/MATRIZ-CONEXION-REMOTA.md`, `docs/VALIDACION-PRIMERA-VERSION.md` | Evidencia con el **simulador** de Hamlib 4.7.2: IC-9700 lectura correcta, pero el cambio de frecuencia muestra una lectura de *split* incorrecta (pendiente de verificar en radio); IC-R8600 lectura y cambio correctos en simulador, TX rechazada. Hardware real: **no ejecutado** |

### 1.2 Ramas remotas relacionadas con multioperador

| Rama | Estado |
|---|---|
| `origin/feat/multiop-phase1` | Integrada en main (PR #16) |
| `origin/claude/multiop-task-4`, `-6`, `-7`, `-8`, `-9` | Integradas en main (PR #15, #17, #19, #20, #21/#22/#24) |
| `origin/wip/multiop-task-4` | Trabajo en curso antiguo, marcado «no usar con una radio real»; no integrar |
| `origin/backup/multiop-phase1-local-20261206` | Copia de seguridad local; no integrar |
| Otras vistas | `claude/kind-bouman-d713da` (1 commit: prompts de diseño de rotor/interfaz), `copilot/r3-*`, `copilot/r5-*`, `docs/arquitectura-20261130`, `feat/radicodex-1.5` (0 commits por delante) |

## 2. Estado por fases (diseño §12)

### 2.1 Fase 1 (tareas 1-9 del plan)

| Tarea | Estado | PR | Archivos clave | Pruebas |
|---|---|---|---|---|
| 1. Clave estable y huella SPKI, escritura atómica | hecho | anterior a #15 | `remote-tls.cjs`, `remote-files.cjs` | `tests/remote-tls.test.cjs`, `tests/remote-files.test.cjs` |
| 2. Operadores, clientes y permisos | hecho | anterior a #15 | `remote-access.cjs` | `tests/remote-access.test.cjs` |
| 3. Altas, desafíos y sesiones | hecho | anterior a #15 | `remote-auth.cjs`, `remote-lan.cjs` | `tests/remote-auth.test.cjs`, `tests/remote-lan.test.cjs`, `tests/fixtures/remote-auth-v2.json` |
| 4. Agente en modo v2 (RX-only por puerta) | hecho con pendientes de revisión | #15 | `remote-agent.cjs` (`V2_ROUTES`, `checkV2Network`, `txGate`), `remote-station.cjs` | `tests/remote-agent-v2*.test.cjs`, `tests/helpers/remote-v2*.cjs` |
| 5. PTT de ventana única | hecho en main (el traspaso lo da por pendiente) | dentro de la línea #15/#16 | `remote-keying.cjs`, `remote-ui.js` | `tests/remote-keying.test.cjs`, `tests/remote-agent-v2-keying-review.test.cjs` |
| 6. Administración local y copia de accesos | hecho con pendientes | #17 | `remote-admin.cjs`, `remote-admin.html`, `remote-admin-ui.js`, `remote-access-backup.cjs` | `tests/remote-admin.test.cjs`, `tests/remote-access-backup.test.cjs` |
| 7. Cliente de escritorio v2 (solo escucha) | hecho con pendientes | #19 | `remote-client.cjs`, `remote-client-keys.cjs` (DPAPI en Windows), `remote-client.html`, `remote-client-ui.js` | `tests/remote-client.test.cjs`, `tests/remote-client-keys.test.cjs` (la de DPAPI solo corre en el job `client-keys-windows`) |
| 8. Android: identidades en Keystore | hecho con pendientes | #20 | `android/.../RemoteShackV2.kt`, `AndroidKeystoreKeys.kt`, `RemoteShack.kt`, `RemoteShackActivity.kt` | `RemoteShackTest`, `RemoteShackV2Test`, `PinnedHttpsV2Test` |
| 9. Pruebas de extremo a extremo y mutaciones | hecho | #21, #22, #24 | `tests/remote-v2-e2e.test.cjs`, 16 pruebas de mutación, ayuda v2 en `docs/REMOTE_STATION.md` (5 idiomas) | `tests/remote-v2-e2e.test.cjs` |

Resultados registrados (no repetidos en este inventario): tarea 4 en Linux Node 22, 1303 pruebas (1302 pasan, 1 omitida); tareas 1-3 en Windows Node 24, 1227; Android JVM 30/30 en local; QA Android 725/725 en `:app` githubDebug. **No ejecutado:** radios reales, Keystore en teléfono real, Conscrypt, DPAPI fuera de CI, Node 22 en Windows y macOS.

Pendientes heredados (a asignar en la fase 2a, ver `REGISTRO-TAREAS.md`):

- Tarea 4: prueba que abre TX con permiso y comprueba cada protección F1; parada de CW por perfil de radio (`W KY00; 0` en FTX-1); documentar las respuestas de parada.
- Tarea 6: H7 (mientras no hay PIN, cualquier proceso local puede crear el primero), H8 (`remote-agent.lock` solo detecta agentes v2), la ruta de permisos debe seguir rechazando `transmit`, `reserve` y `maxPowerW` (verificado en `remote-admin.cjs:273-275`), restaurar una copia debe revalidar `transmit:true`, parar agentes heredados antes de activar/restaurar por línea de órdenes, borrado seguro de temporales.
- Tarea 7: T7-5 (quién tiene el control solo se recuerda en memoria), T7-6 (`spawnSync` de DPAPI bloquea el servidor local hasta 30 s).
- Tarea 8: T8-1 (titular del control solo mientras existe la pantalla), T8-2 (nombre de estación v2 = dirección, no editable), B1 (espera de 35 s contada desde el primer fallo; `mayOpen` no distingue inalcanzable de 503).
- Tarea 9: T9-2 (algunas pruebas se cuelgan en vez de fallar: falta tiempo límite por petición).
- Menores: tarea 1 (error claro sin enlaces duros), tarea 2 (prueba de texto con fallo ~1/6000; caracteres invisibles), tarea 3 (nombre duplicado sin límite antes de `trim`, `sweep()` 11-13 ms/s con 1000 clientes, canal lateral de tiempo sin medir), registro de acciones limitado a 10 000 entradas (puede cubrir menos de 12 meses), R12 (en Windows un corte de luz puede perder el último cambio), `POST /api/rotor` del modo heredado no comprueba permisos de invitado (arreglarlo necesita permiso del propietario).

### 2.2 Fases 2a, 2b, 3 y 4

| Fase | Contenido (diseño §12) | Estado | Evidencia |
|---|---|---|---|
| 2a | Proceso central, un agente por equipo, control y recursos compartidos, equipos simulados; autorizaciones de 2 s renovadas cada 500 ms; puerto libre elegido por supervisor | **no iniciada** | No hay código de proceso central, grupos de recursos, recepción confirmada ni permiso de TX. `remote-station.cjs` usa 4532/4533 fijos. `txGate` v2 devuelve siempre `TX_UNAVAILABLE` |
| 2b | Turnos, reservas, cuadro de mandos, registro de acciones | **no iniciada** | Solo existe el registro de acciones del almacén de accesos (tope 10 000 entradas) |
| 3 | Alta con QR | **parcial** | Existe el enlace `radicodex-remote://pair?v=2` y el mismo protocolo de alta (`parseLink` en `remote-client.cjs`, `RemoteShackV2.kt`, filtro de intent). No hay generación ni lectura de QR (sin cámara en la app) |
| 4 | Tor (solo escucha, cuadro y reservas) | **no iniciada** | Sin código de Tor/onion/X25519 en el agente v2 ni en Android. `ferrite-remote-net.js` tiene un SOCKS5 opcional para `.onion` en el protocolo de estación de Ferrite (otra pila, sin relación con el agente v2) |

## 3. Trazabilidad de requisitos

Rutas relativas a la raíz. «Pruebas» = archivos en `tests/` salvo indicación. Los símbolos son los verificados en lectura.

### 3.A Agente de estación

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| A1 | Agente en Linux ARM64/x64, Windows, macOS, Docker | parcial | `scripts/build-installers.sh` (deb amd64/arm64/armhf, PKGBUILD, FreeBSD, zip Windows con `Install.ps1`), `installers/unix/radicodex-station`, `installers/linux/radicodex-station.service` | CI `.github/workflows/remote-station.yml` (agente Python en ubuntu, ubuntu-24.04-arm, windows, macOS; el Node solo tiene el job `client-keys-windows`) | `docs/DEPLOYMENT.md`, `docs/REMOTE_STATION.md` | Sin Docker/compose. Sin instalador de macOS verificado (el script unix podría servir: sin evidencia). Node >= 22 exigido |
| A2 | UI local en `http://localhost:8080`, primer arranque, estado y ayuda | parcial | Administración en 127.0.0.1 (`remote-admin.cjs`, PIN scrypt 8-64 caracteres, bloqueo 15 min tras 5 fallos); asistente `remote-station.cjs --headless` en puerto 8073 (`SETUP_PORT`, HTTPS, PIN de 8 dígitos, cierra al guardar); `server.cjs` en 127.0.0.1:8787 | `tests/remote-admin.test.cjs`, `tests/remote-station*.test.cjs` | `docs/REMOTE_STATION.md` | **El puerto 8080 no existe**. El asistente de 8073 escucha en 0.0.0.0 mientras dura el alta |
| A3 | Descubrimiento LAN `radicodex.local` / mDNS | pendiente | sin evidencia | sin evidencia | diseño §9: LAN por TLS con la interfaz elegida por el administrador | Además, mDNS puede filtrar información: requiere diseño de qué se anuncia |
| A4 | Acceso por LAN | hecho (modo v2) | `remote-lan.cjs` (`selectLan`: una IPv4 RFC1918; rechaza 100.64/10, /31, /32), `remote-agent.cjs` (`checkV2Network`, `checkLan`) | `tests/remote-lan.test.cjs`, `tests/remote-v2-e2e.test.cjs` | traspaso F7 | El modo heredado (por defecto) puede escuchar en 0.0.0.0 con `--listen` |
| A5 | Acceso Tor onion v3 | pendiente | sin evidencia | sin evidencia | diseño §9, §16.1 | Fase 4; solo escucha, cuadro y reservas |
| A6 | Configuración, sesiones y logs seguros y recuperables | parcial | `remote-files.cjs` (`writeAtomic`, R9), `remote-access-backup.cjs`, `remote-auth.cjs` (sesiones en memoria) | `tests/remote-files.test.cjs`, `tests/remote-access-backup.test.cjs` | traspaso R9, R11, R12 | R12 (sin `fsync` de carpeta en Windows); sin rotación de la clave del agente; el registro de acciones se trunca a 10 000 |
| A7 | Arrancar/parar/reiniciar/actualizar/diagnosticar sin procesos ni puertos huérfanos | parcial | `remote-station.cjs` (`createManaged`: reinicio con espera creciente, SIGKILL a los 2 s), `remote-agent.cjs` (`OrphanWatch`, `close()`), `remote-agent.lock` | `tests/remote-agent-v2*.test.cjs` | `installers/linux/radicodex-station.service` (NoNewPrivileges, ProtectSystem=strict) | H8 (el cerrojo solo detecta v2); actualización y diagnóstico del agente: sin evidencia (la actualización OTA es de la app Android) |

### 3.B Cliente web / escritorio y «Web Radio Install»

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| B1 | Asistente de primer arranque (detección, puerto, protocolo, baudios, dirección CI-V/CAT, audio, rotor, prueba de solo lectura) | parcial | `remote-station.cjs` (detección de puertos USB sin abrirlos), `remoto.html` / `remoto-ui.js`, `station-ui.js` | `tests/remote-station*.test.cjs` | `docs/REMOTE_STATION.md` | Ningún asistente único cubre todo el recorrido; prueba de solo lectura sin evidencia como paso guiado |
| B2 | Editar, importar, exportar y validar canales, memorias, contactos y ajustes; mostrar solo lectura frente a escritura | parcial | `codeplug-editor.js`, `radio-core.js`, `radio-settings.cjs`, `md9600-*`, `anytone-core.js`, `tk11-*.js`, `quansheng-*` | `tests/anytone.test.cjs`, `tests/tk11.test.cjs`, `tests/md9600-backup.test.cjs`, `tests/gd77-stm32-backup.test.cjs` | `docs/ARCHITECTURE.md`, `docs/COMPATIBILIDAD-RADIOS.md` | Cobertura desigual por radio; ver matriz |
| B3 | Copia de seguridad antes de escribir | parcial | `backup-store.js`; en Android, copia previa en la interfaz de RT-950 | `tests/` de cada familia | `docs/ARCHITECTURE.md` | No verificado de forma transversal; sin evidencia de que toda escritura la exija |
| B4 | Perfiles, permisos de operador, favoritos y presets | parcial | `remote-access.cjs` (operadores, clientes, permisos), `remote-admin.cjs` | `tests/remote-access.test.cjs`, `tests/remote-admin.test.cjs` | traspaso | Favoritos y presets del cliente remoto: sin evidencia propia |
| B5 | Estado de conexión, frecuencia/modo, VFO, S-metro, audio, cascada, rotor, PTT | parcial | `remote-ui.js`, `remote-audio-core.js`, `spectrum-core.js`, `remote-rotor-ui.js`, `remote-agent.cjs` (SSE de estado cada 250 ms) | `tests/remote-ui*.test.cjs` | `docs/REMOTE_STATION.md` | La cascada es solo de banda de paso del audio; sin FFT de SDR |
| B6 | Errores útiles, diagnósticos exportables, accesibilidad | parcial | `diagnostics-core.mjs`, `diagnostics-node.cjs`, `diagnostic-contract.mjs`; Android `AnonymousDiagnostics.kt` | `tests/diagnostics*.test.cjs` | `docs/DIAGNOSTICS.md` | TalkBack no verificado; diagnóstico del agente v2 saneado: sin evidencia |
| B7 | Ningún control sin función real | parcial | Controles bloqueados cuando falta fuente («pendiente de fuente»); `txGate` en v2 | `tests/remote-agent-v2*.test.cjs` | `docs/PRUEBAS-Y-RESULTADOS.md` | Sin auditoría sistemática de la interfaz |

### 3.C Cliente Android

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| C1 | LAN o Tor desde un servicio en primer plano con estado y botón de desconectar | pendiente | La app `:app` no tiene `Service` en primer plano, *wake lock* ni notificación; el módulo `:station-agent` sí (`AgentService.kt`, `connectedDevice`), pero es otro producto | — | `docs/ANDROID.md` | Sin Tor |
| C2 | Alta por QR sin exponer claves ni tokens en logs | parcial | `RemoteShackV2.kt`, filtro de intent `radicodex-remote://pair`; `RemoteShack.kt` enmascara tokens en `toString()`; sin `Log.*` en `RemoteShackActivity.kt` | `RemoteShackV2Test` | — | Sin lectura de QR (sin cámara) |
| C3 | Pantalla principal de radio (frecuencia, banda, modo, VFO, S-metro, audio, estado de operador/PTT) | parcial | `RemoteShackActivity.kt` (WebView con `remote-ui.js`); `RigActivity.kt` para CAT local por USB | `RigActivityTest` | `docs/ANDROID.md` | Es una vista web; indicadores nativos: sin evidencia |
| C4 | Cascada eficiente | parcial | `spectrum-core.js` (banda de paso) | — | — | Sin FFT de SDR, sin medición de consumo |
| C5 | Notificaciones de pérdida de conexión | pendiente | sin evidencia en `:app` | — | — | Depende de C1 |
| C6 | USB OTG solo para dispositivos soportados | hecho | `SerialRadio.kt` (`usb-serial-for-android` 3.9.0: CDC ACM, CH34x, CP210x, FTDI, Prolific), `RigProtocols.kt` | `RigActivityTest`, `IcomCivTest`, `QrpLabsTest`, `QuanshengAuditTest` | `docs/ANDROID.md` | Probado en teléfono solo FTX-1 (por PC) y QA parcial |
| C7 | Ciclo de vida de Tor con reconexión explícita | pendiente | sin evidencia | — | diseño §16.1 | Fase 4 |
| C8 | Reconexión explícita y no volver a habilitar el PTT tras pérdida de enlace | parcial | `RemoteShackActivity.kt` lanza `radicodex-release`/`pagehide` en pausa; `RemoteStationActivity` detiene la sesión en pausa y en error de carga/TLS; en v2 la TX está cerrada en el agente | `RemoteShackTest` | — | Sin estados de reconexión visibles; B1 (espera de 35 s) |
| C9 | Pila de interfaz | información | La app usa Vistas/XML y WebView, **no Jetpack Compose** (sin plugin ni dependencia); minSdk 26, targetSdk 35, Kotlin 2.0.21 | — | — | Ver contradicción 3 |

### 3.D Compatibilidad de radios (detalle en `docs/COMPATIBILIDAD-RADIOS.md`)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| R-1 | IC-9700 (CI-V 0xA2 en QO-100) | parcial | catálogo `data/remote-station-catalog.json` (Hamlib), `rigctld-client.cjs` | `tests/icom.test.cjs` (familia Icom) | `docs/REMOTE_STATION.md` (matriz «esperada») | Sin hardware; *split* incorrecto en simulador (PR #14); CI-V 0xA2 solo en el agente Python (`remote-station/bricoham_remote_station/drivers/icom_civ.py:58`, `remote-station/tests/test_icom_civ.py:48`, `docs/ICOM-FIRMWARE-INTERNALS.md:148`); Node: `remote-cw.cjs` solo conoce IC-705 (0xA4) |
| R-2 | Yaesu FT-857 | parcial | `RigProtocols.kt` (familia 5 bytes FT-817/857/897) | `tests/rig-cat.test.cjs` | `docs/PRUEBAS-CAT-MULTIRADIO.md:92-102` | Tabla de resultados vacía |
| R-3 | Yaesu FTM-510 | pendiente | sin evidencia | sin evidencia | sin evidencia | — |
| R-4 | (tr)uSDX | parcial | Android CAT; Python `trusdx_cat.py` | `tests/rig-cat.test.cjs` | `docs/PRUEBAS-CAT-MULTIRADIO.md:145-151,197-220` | Prueba real desde PC 2026-11-01; sin VFO B ni memorias |
| R-5 | QMR+ | pendiente | sin evidencia (no confundir con QMX/QDX/QCX, sí soportados) | sin evidencia | `docs/PRUEBAS-CAT-MULTIRADIO.md:153-179` (QMX) | — |
| R-6 | Radtel RT-950 Pro / RT90 / Ferrite | parcial | Android BLE RT-950 (copia previa a escribir), `md9600-*` (familia OpenGD77 de solo lectura), `ferrite-*.js` | `tests/md9600-backup.test.cjs`; en PR #18 `tests/ferrite-backup.test.cjs` | `docs/md9600/PROTOCOL.md` | PASS en radio real solo en PR #18 (no en main); control remoto «pendiente de fuente»; sin audio |
| R-7 | Quansheng UV-K1 / UV-K5 V3 | parcial | `QuanshengReadOnly.kt`, firmware BricoHams (`docs/BRICOHAMS-FIRMWARE.md`) | `tests/remote-native-cat.test.cjs`, `tests/quansheng-live.test.cjs`, `QuanshengAuditTest` | `docs/PRUEBAS-CAT-MULTIRADIO.md:66-90`, `docs/ATLAS-UV-K5-V3.md` | Resultados de la tabla vacíos |
| R-8 | DM-32 con OpenGD77 | parcial | Python `opengd77_usb.py` | `tests/gd77-stm32-backup.test.cjs` | `docs/DM32UV-FIRMWARE.md` («nada probado en una radio de Bricohams») | Sin audio ni CAT remoto |
| R-9 | Radios DMR propias | pendiente | solo referencias al firmware (`docs/BRICOHAMS-FIRMWARE.md`) | sin evidencia | — | Sin controlador de CAT ni de programación |
| R-10 | Separar CAT remoto, programación por USB y firmware | hecho | documentación y módulos separados | — | `docs/COMPATIBILIDAD-RADIOS.md` | Mantener la separación en la interfaz |

### 3.E Seguridad y multioperador (mandato 4)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| S1 | Sockets de prueba/desarrollo solo en loopback | hecho | `server.cjs` (127.0.0.1), `remote-admin.cjs` (127.0.0.1), `remote-client.cjs` (proxy local con comprobación de Host/Origin) | `tests/remote-client.test.cjs` | traspaso F12 | El asistente de 8073 no es loopback (ver A2) |
| S2 | rigctld aislado en 4532/4533, incluidos procesos hijos | parcial | `remote-station.cjs` (`RIGCTLD_PORT`, `ROTCTLD_PORT`, arranque con `-T 127.0.0.1 -t <puerto>`, `createManaged`) | `tests/remote-station*.test.cjs` | diseño §7 | Puertos **fijos**; el diseño pide puerto libre elegido por el supervisor (fase 2a); hijos: sin prueba de aislamiento |
| S3 | Identidad de operador, permisos y bloqueo exclusivo | parcial | `remote-access.cjs`, `remote-auth.cjs`, `remote-agent.cjs` (control con `CONTROL_IDLE_MS` 30 s) | `tests/remote-access.test.cjs`, `tests/remote-auth.test.cjs` | diseño §5, §8 | Sin turnos ni reservas (2b) |
| S4 | Parada de PTT desde cualquier cliente autorizado, con prioridad | hecho | `V2_ROUTES` (paradas con cualquier sesión válida), `pttOff` | `tests/remote-agent-v2*.test.cjs` | traspaso R4, F3 | Parada de CW por perfil de radio pendiente |
| S5 | Corte de PTT en desconexión, cierre de app, pérdida de latido, error CAT, error de agente, cambio de operador y reinicio | parcial | `watchTx` (sin latido, TX huérfano, límite de TX, invitado revocado, fuera de banda, tope de sintonía, SWR alto), `checkLan` (red cambiada), `checkHung`, `auth.onClientEnd`, `close()` | `tests/remote-keying.test.cjs`, `tests/remote-txsafety.test.cjs` | traspaso F5, F13 | «Cambio de operador» y «cierre de app» no tienen vía propia más allá de las anteriores (turnos: 2b) |
| S6 | Valores del vigilante | parcial | `HEARTBEAT_TIMEOUT_MS = 1000` (`remote-agent.cjs:51`), `setInterval(watchTx, 100)`, SSE 250 ms, evento `alive` 2000 ms, `HANG_MS` 2000, `SWR_TRIP_MS` 1000, límite de TX 180 s, sintonía 45 s (ATAS) / 20 s (interna) | `tests/remote-txsafety.test.cjs` | traspaso («HEARTBEAT_TIMEOUT_MS sigue en 1000») | Sin latido de 250 ms ni umbrales distintos LAN/Onion; autorizaciones de 2 s renovadas cada 500 ms: no implementadas (2a). Ver contradicción 1. Medido en FTX-1 (docs/PRUEBAS-Y-RESULTADOS.md §3.2): corte a 0,96-1,12 s |
| S7 | Corte aplicado en el agente y en la ruta de hardware, no solo en la interfaz | parcial | `pttOff`, `setRigPtt(false)`, parada de emergencia al detectar rigctld colgado | `tests/remote-txsafety.test.cjs` | diseño §16.2 | Sin corte físico independiente (decisión 2 del propietario: obligatorio antes de activar TX) |
| S8 | Una compilación RX-only no puede transmitir | parcial | En v2, `txGate` por defecto devuelve `TX_UNAVAILABLE`; `parseArgs` rechaza `--tx-gate` | `tests/remote-agent-v2*.test.cjs` | traspaso F1 | **No hay compilación RX-only**: el modo heredado (por defecto) sí transmite con `txEnabled` o `--allow-tx` |
| S9 | Sin secretos en repositorio, logs, QR ni capturas | parcial | Errores con textos fijos; clave privada de cliente nunca llega al navegador (diseño §8) | `tests/remote-v2-e2e.test.cjs` (busca secretos en salidas y sesiones) | diseño §10 | Sin escáner automático en CI; QR: no existe |

### 3.F Red (mandato 5)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| N1 | Tor v3 con autenticación de cliente (X25519) | pendiente | sin evidencia | sin evidencia | diseño §9 | Fase 4; medir primero con un tono |
| N2 | Alta por QR, alta/anulación de clientes, renovación de credenciales, recuperación de dispositivo perdido | parcial | `remote-access.cjs` (anular, R10), `remote-auth.cjs` (invitaciones, `rejectEnroll`, R16), `remote-access-backup.cjs` | `tests/remote-auth.test.cjs`, `tests/remote-access-backup.test.cjs` | diseño §8 | Sin QR; sin rotación de la clave del agente; «nunca se acepta una huella nueva» sin volver a dar de alta (diseño §8) |
| N3 | Autenticación, autorización, cifrado, protección contra repetición, límites y sesiones | hecho | `remote-auth.cjs` (ECDSA P-256 SHA-256, `CHALLENGE_MS` 30 s, `SESSION_MS` 600 s, `MAX_FAILURES` 5, `MAX_SESSIONS` 4, invitaciones 300 s, número de comparación de 6 dígitos, valores señuelo), `remote-tls.cjs` | `tests/remote-auth.test.cjs`, `tests/remote-v2-e2e.test.cjs` | F6 | Canal lateral de tiempo sin medir |
| N4 | Estados de reconexión explícitos | parcial | `remote-client.cjs` (401 borra la sesión, T9-1) | `tests/remote-client.test.cjs` | — | Sin máquina de estados visible en Android (C8) |
| N5 | Protocolo versionado y validación de mensajes | hecho | `v=2` en el enlace, límite de 4096 bytes, `V2_ROUTES` denegado por defecto | `tests/fixtures/remote-auth-v2.json` (contrato compartido Node/Android), `tests/remote-v2-e2e.test.cjs` | traspaso F2, F6 | — |
| N6 | Nada administrativo, de CAT ni de audio en todas las interfaces por defecto | parcial | v2: solo la IPv4 de `lanInterface` (F7); modo heredado: 127.0.0.1 por defecto | `tests/remote-lan.test.cjs` | traspaso F7 | Asistente 8073 en 0.0.0.0; modo heredado con `--listen` |

### 3.G Audio, SDR y accesorios (mandato 6)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| T1 | Funciones CAT por radio | parcial | `rigctld-client.cjs`, `remote-parity.cjs`, `smartsdr-core.cjs` | `tests/ftx1.test.cjs`, `tests/smartsdr-core.test.cjs`, `tests/icom.test.cjs` | `docs/REMOTE_STATION.md:497-550` | Ver matriz |
| T2 | Opus 20 ms con FEC | parcial | `remote-audio.cjs` (ffmpeg, Opus 48 kHz mono 24 kbps `voip`, `frame_duration` 20 ms, páginas Ogg de 20 ms; PCM 12 kHz para FT8) | `tests/remote-audio*.test.cjs` | — | **No se activa FEC**; sin código Opus en Android; el audio de TX se rechaza en v2 |
| T3 | FFT/cascada de SDR (LZ4 histórico) | pendiente | «pendiente de fuente» en `smartsdr-core.cjs:168` | — | — | LZ4: sin evidencia (ni productor ni consumidor) |
| T4 | Rotores: rotctld, DCU-1, GS-232 | parcial | `remote-rotor.cjs` (rotctld, *deadman* 3 s, tope de movimiento 30 s, movimiento desactivado salvo `motionEnabled`), `station-devices.cjs` (DCU-1/1X, Rotor-EZ, RT-21, GS-232A/B, Rot2Prog) | `tests/remote-rotor*.test.cjs` | `docs/ROTOR.md` | GS-232A/B sin hardware; DCU-1 no lee rumbo; `POST /api/rotor` heredado sin permisos de invitado |
| T5 | Relés/antenas/monitorización por USB, Modbus, MQTT con hardware real | parcial | `station-accessories.cjs`, `station-amplifier-drivers.cjs` (relés DLI y Waveshare Modbus en la documentación de Python) | `tests/station-*.test.cjs` | `docs/PRUEBAS-Y-RESULTADOS.md` | MQTT: sin evidencia; todo simulado o probado por protocolo |
| T6 | Sensores de potencia/temperatura solo con fuente real | hecho | listas «pendiente de fuente», OPERATE desactivado (`AccessoriesPanel.test.tsx` en Python/React) | `AccessoriesPanel.test.tsx` | `docs/PRUEBAS-Y-RESULTADOS.md:199` | — |

### 3.H Modos digitales y registro (mandato 7)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| D1 | FT8/FT4/WSPR/CW solo en local | parcial | `remote-ftx.cjs` (decodificador de FT8, solo RX, sin ruta de TX), `remote-cw.cjs` (CW por el manipulador de la radio, planificado) | `tests/remote-ftx.test.cjs` | `docs/REMOTE-CW-LOG.md` | FT4/WSPR: sin evidencia |
| D2 | Libro de guardia SQLite y ADIF | parcial | `remote-log.cjs` (ADIF, duplicados, progreso DXCC/WAS); SQLite solo en Python (`logbook.py`) | `tests/remote-log*.test.cjs` | `docs/REMOTE-CW-LOG.md` | El agente Node no usa SQLite |
| D3 | LoTW, Club Log y DX Cluster con credenciales y consentimiento | parcial | `remote-qsl.cjs` (QRZ con credenciales del operador; LoTW mediante TQSL local), `remote-dxcluster.cjs` (telnet de solo lectura, TCP sin cifrar, desactivado por defecto) | `tests/remote-qsl.test.cjs`, `tests/remote-dxcluster.test.cjs` | — | Club Log: sin evidencia; DX Cluster sin cifrado |
| D4 | Protección y borrado de tokens | parcial | credenciales en la configuración local con permisos 0600 | — | — | Sin flujo explícito de borrado: sin evidencia |

### 3.I Estación QO-100 (mandato 8)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| Q1 | Perfil IC-9700 (CI-V 0xA2) | pendiente | dirección 0xA2 solo en el agente Python (`icom_civ.py:58`); no existe perfil QO-100 | sin evidencia | sin evidencia (ni diseño ni traspaso tienen sección QO-100) | Necesita decisión del propietario y radio |
| Q2 | Plan de dos parábolas | pendiente | sin evidencia | — | — | — |
| Q3 | SDR/LNB/oscilador/convertidor/PA solo como telemetría con interfaz real | pendiente | sin evidencia (hay patrones «pendiente de fuente» reutilizables) | — | — | — |
| Q4 | Perfil de rotor | parcial | `remote-rotor.cjs`, `station-devices.cjs` | `tests/remote-rotor*.test.cjs` | `docs/ROTOR.md` | Sin perfil específico de QO-100 |
| Q5 | Separación RX/TX con TX bloqueado por defecto | parcial | v2: `txGate` cerrado | `tests/remote-agent-v2*.test.cjs` | diseño §7 | Sin perfil QO-100; modo heredado puede transmitir |

### 3.J Pruebas y documentación (mandato 9-10)

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| X1 | Pruebas automáticas y guía de banco con lista de RF aparte | parcial | — | ~1376 llamadas `test(...)` en `tests/*.test.cjs`; Python `remote-station/tests`; Android `@Test` | `docs/PRUEBAS-Y-RESULTADOS.md`, `docs/PRUEBAS-CAT-MULTIRADIO.md` | Guía de banco y lista de RF separadas: sin evidencia |
| X2 | Lista de documentación (arquitectura, instalación por plataforma, alta y Android, matriz, manual multioperador, modelo de amenazas, vigilante, recuperación/actualización, problemas, registro de decisiones y cambios, inventario) | parcial | — | — | Existen `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/REMOTE_STATION.md` (ayuda v2 en 5 idiomas), `docs/DECISIONS.md`, `docs/DIAGNOSTICS.md`, `remote-station/CHANGELOG.md` | Faltan: modelo de amenazas propio, manual multioperador, guía de recuperación/actualización, CHANGELOG raíz (no existe) |

### 3.K Objetivos del diseño, decisiones del propietario (§16) y R/F

| ID | Requisito | Estado | Código | Pruebas | Docs | Brecha / riesgo |
|---|---|---|---|---|---|---|
| P1 | §3: transmitir por Tor | excluido por diseño | — | — | diseño §3 («Fuera de alcance: transmitir por Tor, grabar audio…») y §16.1 («La TX por Tor sigue bloqueada») | No implementar |
| P2 | §3: grabar audio | excluido por diseño | — | — | diseño §3, §10 («no se graba ni se comparte el audio») | El registro de acciones no incluye audio |
| P3 | §3: reservas periódicas, pagos, comprobar licencias | excluido por diseño | — | — | diseño §3 | — |
| P4 | §16.1: con Tor solo escuchar, ver el cuadro y reservar/cancelar | pendiente | sin evidencia | — | diseño §16.1 | Fase 4 |
| P5 | §16.2: protección física antes de activar TX | pendiente | sin evidencia (`txGate` cerrado en v2) | — | diseño §16.2, §7 | Bloquea toda TX remota; necesita hardware |
| P6 | §16.3: prioridad de quien transmite en persona; el agente bloquea la TX remota del grupo | pendiente | sin evidencia | — | diseño §16.3 | Fase 2a |
| P7 | Permiso de TX con condiciones (§7: lectura de recepción confirmada, límites de banda y potencia, turno) | pendiente | sin evidencia | — | diseño §7 | Fase 2a |
| P8 | Recursos compartidos: nunca dos TX en un grupo | pendiente | sin evidencia | — | diseño §7, §12 (2a) | Fase 2a |
| P9 | Turnos y reservas, cuadro de mandos | pendiente | sin evidencia | — | diseño §6 | Fase 2b |
| P10 | Compatibilidad y migración; agente de Python fuera de la primera versión | parcial | modo heredado conservado por defecto (`accessMode` «legacy») | `tests/remote-agent*.test.cjs` | diseño §11 | Python sigue en el repositorio con funciones propias de TX (FTX-1 PTT opcional) |
| P11 | Privacidad: registro sin audio, claves ni códigos; sin datos de REMER | parcial | registro de acciones del almacén de accesos | `tests/remote-access.test.cjs` | diseño §10 | Sin escáner en CI |
| P12 | R1-R16 (decisiones de tarea 1-9: `onChange`, límite por dirección en rutas, reloj monotónico, parada con cualquier sesión, escritura atómica, anulación en cascada, `sweep` cada segundo, etc.) | hecho (R12 documentado como limitación) | `remote-auth.cjs`, `remote-access.cjs`, `remote-files.cjs`, `remote-agent.cjs` | `tests/remote-*.test.cjs` | traspaso | R12 (Windows) y R7 (máximo 32 ventanas) sin cobertura en hardware |
| P13 | F1-F13 (bloqueo de TX doble, permisos denegados por defecto, paradas, identidad por Bearer, conexiones abiertas, rutas sin sesión, red, arranque, estación, control, audio, web, cierre) | hecho con la prueba pendiente de la tarea 4 (TX abierta con permiso comprobando F1) | `remote-agent.cjs` | `tests/remote-agent-v2*.test.cjs`, `tests/remote-v2-e2e.test.cjs` | traspaso | Revisión de tarea 4 abierta |

## 4. Recuento de requisitos

Cuenta de las filas de la sección 3 con estado (excluida la fila informativa C9):

| Estado | Filas | IDs |
|---|---|---|
| hecho | 10 | A4, C6, R-10, S1, S4, N3, N5, T6, P12, P13 |
| parcial | 45 | el resto (A1, A2, A6, A7, B1-B7, C2-C4, C8, R-1, R-2, R-4, R-6, R-7, R-8, S2, S3, S5-S9, N2, N4, N6, T1, T2, T4, T5, D1-D4, Q4, Q5, X1, X2, P10, P11) |
| pendiente | 19 | A3, A5, C1, C5, C7, R-3, R-5, R-9, N1, T3, Q1, Q2, Q3, P4, P5, P6, P7, P8, P9 |
| excluido por diseño | 3 | P1, P2, P3 |
| **Total** | **77** | |

## 5. Contradicciones entre el mandato y los documentos vinculantes

| # | Mandato | Realidad / regla vinculante | Gana |
|---|---|---|---|
| 1 | Latido de 250 ms y umbrales distintos para LAN y Onion | `HEARTBEAT_TIMEOUT_MS = 1000` sin cambios (traspaso); el diseño añade autorizaciones de 2 s renovadas cada 500 ms (fase 2a, no implementado); vigilante cada 100 ms; `CONTROL_IDLE_MS` 30 s. El cliente web ya envía latidos de 250 ms durante el PTT (`remote-ui.js:788-790`), pero eso es el periodo de envío, no el umbral | Diseño y traspaso: 1 s. No hay umbral distinto por Onion porque la TX por Tor está excluida |
| 2 | Tor v3 con autenticación de cliente X25519 y TX remota | Fase 4; solo escucha, cuadro y reservas; TX por Tor bloqueada (diseño §3, §9, §16.1); medir antes con un tono | Diseño |
| 3 | Android con Jetpack Compose | La app usa Vistas/XML y WebView; no hay Compose | Realidad del código; no se pide migrar |
| 4 | `radicodex-agent` multiplataforma con Docker y UI en `http://localhost:8080` | Agente Node `remote-agent.cjs` (puerto 8788), asistente 8073 (0.0.0.0, HTTPS + PIN), `server.cjs` 8787 (127.0.0.1), administración en 127.0.0.1; no hay 8080 ni Docker; macOS solo por CI de Python | Código; el puerto 8080 requiere decisión del propietario |
| 5 | mDNS / `radicodex.local` opcional | No implementado; el diseño §9 usa la interfaz que elige el administrador, sin descubrimiento | Diseño |
| 6 | rigctld aislado en 4532/4533 | Puertos fijos hoy; el diseño §7 pide puerto libre elegido por el supervisor | Diseño |
| 7 | Alta por QR | Solo enlace y pegado; el QR es fase 3 | Diseño |
| 8 | «Una compilación RX-only no puede transmitir» | No existe esa compilación: v2 es RX-only por puerta; el modo heredado (por defecto) transmite con `txEnabled`/`--allow-tx` | Diseño §7, F1 |
| 9 | Opus 20 ms con FEC; LZ4 | Opus 20 ms sí, FEC no activado; LZ4 sin evidencia en ningún productor ni consumidor | Código |
| 10 | IC-9700 con CI-V 0xA2 y estación QO-100 | La dirección 0xA2 existe solo en el agente Python (fuera de la fase 1); no hay perfil QO-100 en Node ni Android; diseño y traspaso no tienen sección QO-100 | Decisión pendiente del propietario |
| 11 | Servicio en primer plano, notificaciones de pérdida de conexión, ciclo de Tor | Ausentes en `:app` (solo `:station-agent` tiene servicio en primer plano) | Código |
| 12 | (Interna) El traspaso marca la tarea 5 «Pendiente» | Sus commits están en main | Commits de main |
| 13 | (Interna) El diseño §11 deja fuera el agente de Python | `remote-station/` es grande y tiene funciones de TX propias (PTT de FTX-1 opcional, sesión exclusiva y vigilante) | Diseño: v1 no lo anuncia como compatible |
| 14 | Parar PTT con prioridad y cortar «al cambiar de operador / reiniciar» | Parada con cualquier sesión válida (R4, F3) ya existe; los turnos que cambian de operador son 2b | Diseño |
| 15 | Club Log, LoTW, DX Cluster y logbook SQLite | Club Log: sin evidencia; LoTW por TQSL local y QRZ con credenciales del operador; DX Cluster TCP sin cifrar y desactivado; SQLite solo en Python | Código |

## 7. Trabajo de otros equipos en H:\ (solo lectura)

Datos leídos por el orquestador el 2026-12-07 con `git -c safe.directory=*` y `GIT_OPTIONAL_LOCKS=0`, que no escriben en H:\. Nada se ejecutó, compiló ni copió desde H:\. Copilot no pudo leer H:\ en su entorno (permiso denegado).

| Proyecto | Remoto | Rama | Sin confirmar | Último commit | Pila | Qué aporta frente a `origin/main` | Conflicto con el diseño | Candidato a hueco (siempre con revisión independiente) |
|---|---|---|---|---|---|---|---|---|
| `H:\Git` (repo raíz) | **ninguno** | main | 370 | 2026-12-01 | Contenedor de repos | Nada propio; agrupa los de abajo | — | — |
| `H:\Git\radicodex-core` | **ninguno** | main | 119 | 2026-12-01 | Python y Docker; dice «Fase 1, 41/41 tests» e incluye una plantilla de driver IC-7300 | Núcleo alternativo y plantillas de driver | Sí: duplica el agente aprobado (Node) | Drivers Icom, solo como referencia |
| `H:\radicodex-agent` | **ninguno** | main | 81 | 2026-12-03 (commit «baseline, no verificado») | Go 1.21, Dockerfile, Makefile | Agente en Go con Docker, mDNS y puerto 8080, según su documentación. No compilado ni probado | **Sí**: el diseño aprueba el agente Node (§4); entregas parecidas se rechazaron antes | A1 (Docker) y A3 (mDNS), solo como ideas |
| `H:\android` | **ninguno** | main | 53 | 2026-12-03 | Kotlin con Jetpack Compose, OkHttp, CameraX y ZXing (QR) | Cliente con emparejamiento QR, descubrimiento LAN y OTA. La revisión de Copilot del 2026-12-03 halló actividades declaradas que no existen, errores de lint y versión 0.1.0 | Sí: es un cliente distinto del Android de este repo (Vistas y WebView) | C2 (QR) y C1 (estado): portar ideas, no código sin revisión |
| `H:\docs` | **ninguno** | main | 3 | 2026-12-03 | Markdown; `OTA_UPDATE_SPEC.md` con herramientas de firma y fixtures | Especificación OTA v1 y manuales ES/EN | Revisar frente al modelo de amenazas | Recuperación y actualización (OTA) |
| `H:\Git\sdr-lna-1090` | **ninguno** | master | 18 | Sin commits | C y CMake | Proyecto SDR/LNA de 1090 MHz | — | Fuera del alcance de RadiCodex |
| `H:\Git\BricoHams-QO100-Station` | GitHub | main | 79 | 2026-11-17 | — | Cambios locales sin subir; la rama `docs/station-diagrams` (fuera de H:\) ya los resume en parte | — | Q1-Q5 |
| `H:\Git\bricohams-sdr` | GitHub | main | 33 | 2026-11-29 | — | Cambios locales sin subir | `sdr_agent` se rechazó antes | X1, X2 |
| `H:\Git\Radio-Web-install` | GitHub | `feat/remote-station-integration` | 174 | 2026-11-22 | Node/JS | La rama remota ya está en main; los 174 cambios sin confirmar no están en GitHub | Revisar | B1-B3 |
| `H:\Git\Bricohams-Studio`, `coronado-100`, `antenaSatCommrotor`, `Fox_Hunt_Beacon`, `qfh-dual-band-impresa` | GitHub | main | 11 / 12 / 2 / 1 / 1 | Nov. 2026 | — | Pocos cambios locales sin subir | — | — |
| `H:\Git\Bricohams-Private`, `Ham-Clock`, `Mago-SpaceQuad`, `WSPDCustom`, `antena-discono`, `exam`, `trusdx-bricohams-rail` | GitHub | main | 0 | Nov. 2026 | — | Sin cambios locales pendientes | — | — |
| `H:\uv-k1-k5v3-firmware-custom`, `H:\uv-k5-firmware-custom` | Upstream de terceros (armel, egzumer) | main | 5 / 5 | — | C (firmware) | Copias del upstream con 5 cambios locales cada una | Firmware: requiere al propietario presente | R-8 (UV-K1/K5 V3), como referencia |
| Informes de la raíz (`UV_K5_V3_*`, `BRICOHAMS_PHASE2_FINAL_DELIVERY.md`, `PHASE_3_1_COMPLETE.md`, `INDEX_RADICODEX_3_1.md`, `TRACKING_REPORT.md`) y `BricoHams_DM32V_Validation` | — | — | — | 2026-12-03 | Markdown | Dicen «completo» sin verificarlo. La revisión de documentación del 2026-12-03 marcó como no contrastados los datos de hardware del DM-32 | — | Evidencia débil: no cuenta como prueba |

**Lo que está en H:\ y no en GitHub:**
- Los proyectos sin remoto: `radicodex-core`, `radicodex-agent`, `android`, `docs` y `sdr-lna-1090`.
- Los cambios sin confirmar de los repos con remoto. Los mayores: Radio-Web-install (174), QO100-Station (79) y bricohams-sdr (33).

Subirlos es decisión del propietario: varios contradicen el diseño aprobado y ninguno tiene pruebas verificadas.

**Entregas rechazadas antes:** `bh-remote`, `remote_station`, `auth-mesh`, `sdr_agent`, `qo100-remote-station`, los firmwares en C y el limitador de tasa. Los informes de H:\ revisados no dan los motivos, así que no se citan para no inventarlos. Paquetes relacionados: INT-05 a INT-09.


## 8. Riesgos, dependencias y permisos

| Riesgo / dependencia | Detalle | Necesita |
|---|---|---|
| Trabajo de H:\ sin remoto | Cinco proyectos y cientos de cambios solo en H:\ (§7) | Decisión del propietario |
| Sin TX remota hasta la fase 2a y el §16.2 | La puerta de TX de v2 está cerrada por diseño | Hardware (límite de TX propio o corte físico) y permiso del propietario |
| Fase 2a es base de 2b, 3 y 4 | Proceso central, recepción confirmada y permiso de TX | Decisiones de diseño ya aprobadas |
| Poca evidencia en hardware | Solo FTX-1 (remoto, `docs/PRUEBAS-Y-RESULTADOS.md` §3), (tr)uSDX (PC) y RT-950 Pro (PR #18, no en main) | Radios reales; ninguna prueba con RF sin supervisión del propietario |
| Android sin servicio en primer plano ni notificaciones | Riesgo de uso real sin aviso de pérdida | Diseño de seguridad y revisión independiente |
| Dos implementaciones del agente | Node (v1) y Python (fuera de v1) comparten documentación pero no puertos | Decisión del propietario sobre el destino de Python |
| Puerto 8080, mDNS, Docker, macOS | Piden cambios en la superficie de red | Permiso del propietario |
| Modo heredado transmite | Puede escuchar en 0.0.0.0 con `--listen` y transmite con `txEnabled` | Decisión de retirarlo o limitarlo |
| Fuga por mDNS y Tor | Información en anuncios o direcciones | Revisión independiente |
| DPAPI bloqueante (T7-6), H7, H8 | Ver §2.1 | Cambios de código fuera de este inventario |
| Ramas #14, #18, #23 sin fusionar | La evidencia de hardware y QA de esas ramas no está en main | Revisión y fusión por el propietario |
