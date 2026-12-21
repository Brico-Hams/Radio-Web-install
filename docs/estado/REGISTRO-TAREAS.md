# Registro de tareas (fuente única de verdad)

Fecha de creación: 2026-12-07. Propuesta derivada de `docs/estado/INVENTARIO-2026-12-07.md`. Documentos vinculantes (gana el diseño): `docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md`, `docs/superpowers/plans/2026-11-30-estacion-multioperador-fase-1.md` y `docs/superpowers/2026-11-30-traspaso-fase-1.md`.

Reglas generales de todos los paquetes:

- No hay TX remota hasta cumplir el diseño §7 y §16.2. Ningún paquete la activa por defecto.
- Ningún paquete usa radios reales, puertos serie ni transmite sin permiso expreso del propietario; las columnas «Permiso / hardware» lo marcan.
- Sin secretos, claves, tokens ni datos de REMER en código, pruebas, logs, capturas o documentos.
- Ningún archivo pertenece a dos paquetes. Si un paquete necesita cambiar un archivo ajeno, lo pide por el apartado «Bloqueos» y espera a que su dueño lo haga o lo ceda.
- Estado inicial de todos: **pendiente**. Estados válidos: `pendiente`, `reclamado`, `en curso`, `en revisión`, `bloqueado`, `hecho`.

## 1. Cómo reclamar y registrar un paquete

1. **Reclamar.** Un paquete tiene un solo dueño a la vez. El agente comprueba que el estado es `pendiente` y que todas sus dependencias están en `hecho`; después edita **solo la fila de su paquete** en la sección 3 (estado `reclamado`, dueño = nombre del agente o persona, fecha) en un commit propio `registro: reclamar <ID>`. Si dos agentes reclaman a la vez, vale el primer commit que llegue a la rama de integración; el otro elige otro paquete.
2. **Rama y trabajo.** Una rama `trabajo/<ID>` por paquete, basada en `main` actualizada. Solo se tocan los archivos de la columna «Archivos propios». Cada commit lleva el ID en el mensaje (`<ID>: …`) y el trailer `Co-authored-by` que corresponda.
3. **Estado en curso.** Al empezar a escribir, estado `en curso`. Si algo impide avanzar, estado `bloqueado` y una línea en la sección 4 con ID, fecha, causa y qué desbloquea.
4. **Pruebas.** Antes de `en revisión`, el dueño anota en la sección 3 el comando de pruebas ejecutado, el entorno (sistema, versión de Node/Gradle) y el resultado (n.º de pruebas, fallos, omitidas). Lo que no se pudo ejecutar se escribe como «no ejecutado» con el motivo; nunca se omite.
5. **Revisión.** Los paquetes con «Revisión independiente = sí» (seguridad, red, PTT) exigen un revisor distinto del dueño, que anota en la sección 4 su veredicto y los hallazgos. Los hallazgos se cierran con commits `<ID>: revisión …` antes de pasar a `hecho`.
6. **Cierre.** Estado `hecho` solo con: criterios de aceptación cumplidos, pruebas anotadas, revisión (si aplica) aprobada, rama fusionada por PR. Se anota el número de PR y el commit de fusión.
7. **Soltar.** Para abandonar un paquete se vuelve a `pendiente`, se borra el dueño y se deja una línea en la sección 4 explicando el estado de la rama.
8. **Pruebas con hardware.** Se anotan en el banco de pruebas (INT-04) con fecha, equipo, versión y resultado; no se resumen como «probado» sin esa línea.

## 2. Orden de ejecución

1. **Ola 0 (previa, sin código nuevo):** INT-03 (fusionar o descartar PR #14, #18, #23), INT-09 (inventariar H:\ cuando haya acceso; precede a INT-05…INT-08), DOC-06 (decisiones del propietario pendientes: puerto 8080, mDNS, Docker, modo heredado).
2. **Ola 1, fase 2a (primero, según el diseño §12):** AG-01, AG-02, SEG-01, SEG-02, SEG-03, SEG-07, AG-03, INT-02.
3. **Ola 2, fase 2b:** AG-08, WEB-06.
4. **Ola 3, fase 3:** AND-03, AG-05 (asistente y QR del lado agente), WEB-01.
5. **Ola 4, fase 4:** SEG-05, AND-05, AG-06 (solo tras permiso).
6. **Continuos (sin fase):** AG-04, AG-07, WEB-02 … WEB-05, AND-01, AND-02, AND-04, RAD-01 … RAD-10, SEG-04, SEG-06, INT-01, INT-04, DOC-01 … DOC-07.

## 3. Paquetes de trabajo

Columnas: **ID**, **Título**, **Fase**, **Archivos propios**, **Depende de**, **Criterios de aceptación**, **Entregables**, **Rev.** (revisión independiente), **Estado**, **Permiso / hardware**. Las rutas de Android son relativas a `android/app/src/main/java/org/bricohams/radio/`. «(nuevo)» = archivo a crear.

### 3.1 Agente de estación (8)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| AG-01 | Proceso central y supervisor con puerto libre para rigctld/rotctld | 2a | `remote-station.cjs`, `remote-central.cjs` (nuevo) | — | El supervisor elige puertos libres en 127.0.0.1 y los comunica al agente de cada equipo; no deja procesos hijos ni puertos tras parar o reiniciar; aislado de 4532/4533 fijos | Código y `tests/remote-central.test.cjs` (nuevo); equipos simulados | sí | hecho (simulado, `feat/phase-2a`) | No |
| AG-02 | Grupos de recursos y recepción confirmada | 2a | `remote-resources.cjs` (nuevo), `remote-rxconfirm.cjs` (nuevo) | — | Nunca dos TX en un grupo; un equipo sin lectura de recepción confirmada no recibe órdenes de TX (diseño §7); con 3 equipos en 2 estaciones, un control por equipo y cliente | Módulos y `tests/remote-resources.test.cjs` (nuevo) | sí | hecho (simulado, `feat/phase-2a`) | No (simulado) |
| AG-03 | Integración del agente por equipo con central, recursos y permiso de TX | 2a | `remote-agent.cjs` | AG-01, AG-02, SEG-01, SEG-02, SEG-03 | `txGate` abre solo con el permiso completo; cada protección F1 se comprueba con TX abierta (pendiente de la tarea 4); parada de CW por perfil de radio; documentadas las respuestas de parada | Cambios en el agente; `tests/remote-agent-v2*.test.cjs` ampliadas (los archivos de prueba de v2 pertenecen a este paquete) | sí | hecho (simulado, `feat/phase-2a`) | Hardware solo para validar fuera de simulador |
| AG-04 | Instalación y ciclo de vida por plataforma | continuo | `installers/**`, `scripts/build-installers.sh`, `installers/docker/` (nuevo) | AG-03 | Instalar, arrancar, parar, reiniciar, actualizar y diagnosticar en Linux x64/ARM64, Windows y macOS; sin procesos ni puertos huérfanos; Docker solo si el propietario lo aprueba | Instaladores, unidad systemd, pruebas de humo en CI | no | pendiente | Docker, macOS: permiso del propietario |
| AG-05 | Interfaz local de administración y primer arranque del agente | 3 | `remote-admin.cjs`, `remote-admin.html`, `remote-admin-ui.js` | WEB-02 | H7 cerrado (el primer PIN no lo puede crear cualquier proceso local); administración sigue solo en 127.0.0.1; estado del servicio y ayuda de conexión; puerto según decisión del propietario | Código y `tests/remote-admin.test.cjs` ampliada | sí | pendiente | Decisión sobre el puerto 8080 |
| AG-06 | Descubrimiento opcional por mDNS (`radicodex.local`) | 4 | `remote-mdns.cjs` (nuevo) | AG-03, SEG-04 | Desactivado por defecto; anuncia lo mínimo, sin nombres de operador ni de estación; solo en la interfaz elegida | Módulo, prueba y nota de privacidad | sí | pendiente | Permiso del propietario |
| AG-07 | Configuración, copias y recuperación seguras | continuo | `remote-files.cjs`, `remote-tls.cjs`, `remote-access.cjs`, `remote-access-backup.cjs` | — | Cierra H8, restauración que revalida `transmit:true`, borrado seguro de temporales, rotación de clave del agente con reenganche explícito de clientes, R12 documentado | Código y pruebas ampliadas | sí | pendiente | No |
| AG-08 | Turnos y reservas | 2b | `remote-turns.cjs` (nuevo) | AG-03 | Un turno nunca entrega el control sin recepción confirmada; los turnos de control solo en LAN (§16.1); registro de acciones | Módulo y `tests/remote-turns.test.cjs` (nuevo) | sí | pendiente | No |

### 3.2 Web y escritorio (6)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| WEB-01 | Cliente de escritorio v2: pendientes T7 | 3 | `remote-client.cjs`, `remote-client-keys.cjs`, `remote-client.html`, `remote-client-ui.js` | — | T7-5 (control tras reinicio), T7-6 (DPAPI sin bloquear), T9-2 (tiempo límite por petición); alta con enlace/QR | Código y pruebas ampliadas | sí | pendiente | DPAPI: máquina Windows |
| WEB-02 | Asistente de primer arranque (detección, puerto, protocolo, baudios, CI-V/CAT, audio, rotor, prueba de solo lectura) | continuo | `station-ui.js`, `station.html`, `remoto.html`, `remoto-ui.js` | — | Recorrido completo sin escribir en la radio; usa solo detección sin abrir puertos hasta que el usuario acepta; errores con texto útil | Asistente y `tests/` de interfaz | no | pendiente | Radio para validar |
| WEB-03 | Edición, importación, exportación y validación; solo lectura frente a escritura; copia previa | continuo | `codeplug-editor.js`, `backup-store.js`, `radio-settings.cjs` | — | Cada control indica si el protocolo permite escribir; toda escritura exige copia previa; sin controles sin función | Código y pruebas | no | pendiente | Radios reales para escritura |
| WEB-04 | Consola remota: estado, VFO, S-metro, audio, cascada, rotor y PTT | continuo | `remote-ui.js`, `remote-controls.js`, `remote-tune-ui.js`, `remote-rotor-ui.js`, `remote.html` | SEG-02 | Muestra el estado de conexión y el estado de PTT real; sin controles sin función; PTT suelto al perder el foco o el enlace | Código y pruebas de botones | sí | pendiente | No |
| WEB-05 | Diagnósticos exportables, registros saneados y accesibilidad | continuo | `diagnostics-core.mjs`, `diagnostics-node.cjs`, `diagnostic-contract.mjs` | SEG-07 | El diagnóstico no incluye claves, tokens, enlaces de alta ni datos de REMER; navegación por teclado y etiquetas | Código y `tests/diagnostics.test.cjs` ampliada | no | pendiente | No |
| WEB-06 | Cuadro de mandos de la estación | 2b | `remote-dashboard.html`, `remote-dashboard.js` (nuevos) | AG-08 | Estado por equipo, operador y turno; solo lectura por Tor (§16.1) | Interfaz y pruebas | no | pendiente | No |

### 3.3 Android (5)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| AND-01 | Servicio en primer plano con estado y desconexión; notificaciones de pérdida | continuo | `RemoteShackService.kt` (nuevo), `AndroidManifest.xml` | AND-02 | Notificación permanente con estado y botón de desconectar; aviso al perder la conexión; nunca vuelve a habilitar el PTT tras la pérdida | Código y pruebas JVM | sí | pendiente | Teléfono real |
| AND-02 | Reconexión explícita y pendientes T8-1, T8-2, B1 | continuo | `RemoteShackActivity.kt`, `RemoteShack.kt`, `RemoteShackV2.kt`, `AndroidKeystoreKeys.kt` | — | Estados de reconexión visibles; titular del control persistente; nombre de estación editable; B1 distingue inalcanzable de 503 | Código y `RemoteShackV2Test` ampliada | sí | pendiente | Keystore en teléfono real |
| AND-03 | Alta por QR sin exponer claves | 3 | `QrPairing.kt` (nuevo), `android/app/build.gradle.kts` | AND-02 | Lectura de QR con permiso de cámara bajo petición; ningún token ni clave en logs ni capturas | Código y pruebas | sí | pendiente | Teléfono real |
| AND-04 | Pantalla principal de radio y cascada eficiente | continuo | `RemoteStationActivity.kt`, `LiveAudio.kt` | WEB-04 | Muestra frecuencia, banda, modo, VFO, S-metro, audio y estado de operador/PTT; cascada con coste medido | Código y QA | no | pendiente | Teléfono real |
| AND-05 | Tor en Android con ciclo de vida y reconexión | 4 | `TorClient.kt` (nuevo) | SEG-05, AND-01 | Solo escucha y reservas (§16.1); reconexión solo por acción del usuario | Código | sí | pendiente | Permiso del propietario |

### 3.4 Protocolos de radio (10)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| RAD-01 | IC-9700 y familia Icom (lectura CI-V, dirección configurable) | continuo | `icom-ui.js`, `rigctld-client.cjs`, `tests/icom.test.cjs` | — | Lectura de frecuencia, modo, VFO y estado; investigar el *split* incorrecto visto en el simulador (PR #14) | Código, prueba y entrada en la matriz | no | pendiente | IC-9700 real |
| RAD-02 | Yaesu FT-857 y FTM-510 | continuo | `RigProtocols.kt`, `RigCat.kt`, `SerialRadio.kt`, `RigActivity.kt`, `tests/rig-cat.test.cjs` | — | FT-857 con resultados reales entregados a DOC-05 para `docs/PRUEBAS-CAT-MULTIRADIO.md`; FTM-510: decidir si es posible (sin evidencia hoy) | Código y resultados | no | pendiente | FT-857 y FTM-510 reales |
| RAD-03 | (tr)uSDX y QMR+ | continuo | `remote-station/**/trusdx_cat.py`, `remote-station/**/qmx_cat.py`, `tests/remote-native-cat.test.cjs` | — | (tr)uSDX con límites documentados; QMR+ identificado o descartado | Código y resultados | no | pendiente | Radios reales |
| RAD-04 | Radtel RT-950 Pro / RT90 y Ferrite | continuo | `ferrite-*.js`, `md9600-*.js`, `tests/ferrite-*.test.cjs`, `tests/md9600-*.test.cjs`, `docs/ferrite/` | INT-03 | Copia de datos de solo lectura fusionada (PR #18); copia completa con aviso de firmware; RT90 con prueba real | Código, pruebas, guía | sí | pendiente | RT-950 Pro, RT90 |
| RAD-05 | Quansheng UV-K5 V3 y UV-K1 | continuo | `quansheng-*.js`, `QuanshengReadOnly.kt`, `QuanshengChannels.kt`, `QuanshengMemory.kt`, `tests/quansheng-*.test.cjs` | — | Lectura y copia con verificación; resultados reales entregados a DOC-05 | Código y resultados | no | pendiente | Radios reales |
| RAD-06 | DM-32 con OpenGD77 y radios DMR propias | continuo | `remote-station/**/opengd77_usb.py`, `tests/gd77-stm32-backup.test.cjs`, `docs/DM32UV-FIRMWARE.md` | — | Copia de seguridad con prueba real; radios propias: definir interfaz antes de implementar | Código y guía | no | pendiente | Radios reales y firmware |
| RAD-07 | Audio Opus con FEC y FFT de SDR | continuo | `remote-audio.cjs`, `remote-audio-core.js`, `spectrum-core.js`, `smartsdr-core.cjs` | — | FEC activado y probado con pérdida simulada; FFT solo con fuente real; productor y consumidor acuerdan el formato (LZ4 solo si existe) | Código y pruebas | no | pendiente | SDR real |
| RAD-08 | Rotores y accesorios (rotctld, DCU-1, GS-232, relés) | continuo | `remote-rotor.cjs`, `station-devices.cjs`, `station-accessories.cjs`, `station-amplifier-drivers.cjs` | SEG-01 | Movimiento desactivado por defecto; permisos de invitado en `/api/rotor`; MQTT/Modbus solo con hardware real | Código y pruebas | sí | pendiente | Rotores y relés reales; permiso para `/api/rotor` heredado |
| RAD-09 | Modos digitales y registro (FT8/FT4/WSPR, ADIF, LoTW, Club Log, DX Cluster) | continuo | `remote-ftx.cjs`, `remote-log.cjs`, `remote-qsl.cjs`, `remote-dxcluster.cjs`, `remote-cw.cjs` | — | Solo en local; servicios externos con credenciales y consentimiento; borrado de tokens; pruebas para `remote-log.cjs` | Código y pruebas | sí | pendiente | Credenciales del usuario |
| RAD-10 | Estación QO-100 con IC-9700 (CI-V 0xA2) | continuo | `data/qo100-profile.json` (nuevo), `docs/QO100.md` (nuevo) | RAD-01, RAD-08, SEG-01 | Perfil con TX bloqueado por defecto; telemetría solo con interfaz real; plan de dos parábolas | Perfil y guía | sí | pendiente | Decisión del propietario; IC-9700 y equipo de QO-100 |
| RAD-11 | DM-32UV: firmware RadioFoundry digital completo (C4FM/YSF, DMR Tier II/III, P25, NXDN, APRS) con la capa de personalización BricoHams | continuo | `firmware/dm32/**`, `docs/DM32UV-FIRMWARE.md` | RAD-06 | Build reproducible desde el código fuente de RadioFoundry (MIT, https://radiofoundry.org/, https://github.com/radiofoundry/radiofoundry) con marca, plantilla España y perfil BricoHams; SHA256SUMS y licencias junto al binario; queda en beta hasta probarla en una radio. Hecho: base `radiofoundry-m17` (RadioFoundry `edec25e2` + M17 y dPMR de M17Forge + SSTV y PSK31 RX), `python -I -m unittest discover -s firmware/dm32/overlay/tests` y `make -C firmware/dm32/overlay/tests test` pasan, tests de host de RadioFoundry pasan salvo 5 de simulador sin zlib, `stack-check` pasa | Firmware y guía | sí | en revisión | Radio real; el propietario flashea |

### 3.5 Seguridad y PTT (7)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| SEG-01 | Permiso de TX (condiciones del §7) y protecciones F1 | 2a | `remote-keying.cjs`, `remote-txpermit.cjs` (nuevo) | — | Condiciones del §7 completas, incluida la protección física del §16.2; sin permiso nunca hay TX | Módulos y `tests/remote-keying.test.cjs`, `tests/remote-txpermit.test.cjs` (nuevo) | sí | hecho (simulado, `feat/phase-2a`) | Hardware de protección |
| SEG-02 | Autorizaciones de 2 s renovadas cada 500 ms; corte en todos los casos | 2a | `remote-lease.cjs` (nuevo), `tests/remote-txsafety.test.cjs` | SEG-01 | La TX se corta con pérdida de latido o renovación, desconexión, cierre, error de CAT, error del agente, cambio de operador y reinicio; el valor `HEARTBEAT_TIMEOUT_MS` de 1000 no se cambia sin decisión | Módulo y pruebas (corte en el agente y en la ruta de hardware) | sí | hecho (simulado, `feat/phase-2a`) | Hardware para medir tiempos |
| SEG-03 | Prioridad presencial y bloqueo de grupo (§16.3) | 2a | `remote-priority.cjs` (nuevo) | AG-02 | No corta la TX de quien transmite en persona; bloquea la TX remota del grupo; detiene el otro equipo si transmite por orden del agente | Módulo y pruebas | sí | hecho (simulado, `feat/phase-2a`) | Hardware |
| SEG-04 | Endurecimiento de autenticación y red | continuo | `remote-auth.cjs`, `remote-lan.cjs` | — | Canal lateral de tiempo medido; `sweep()` eficiente con muchos clientes; nada administrativo en todas las interfaces | Código y pruebas | sí | pendiente | No |
| SEG-05 | Tor v3 con autenticación de cliente (X25519) | 4 | `remote-tor.cjs` (nuevo) | AG-03, SEG-04 | Solo escucha, cuadro y reservas; TX bloqueada; medición previa con tono | Módulo y estudio | sí | pendiente | Permiso del propietario; licencia |
| SEG-06 | Decisión sobre el modo heredado y su TX | continuo | `docs/seguridad/MODO-HEREDADO.md` (nuevo) | — | Documento con la propuesta de retirar o limitar `txEnabled` y `--listen` | Documento | sí | pendiente | Decisión del propietario |
| SEG-07 | Escáner de secretos y registros saneados | 2a | `scripts/check-secrets.cjs` (nuevo), `tests/secrets-scan.test.cjs` (nuevo) | — | Falla si hay claves, tokens o datos de REMER en repo, registros, capturas o fixtures | Script y prueba | sí | hecho (simulado, `feat/phase-2a`) | No |

### 3.6 Integración (10)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| INT-01 | CI y lista de pruebas | continuo | `.github/workflows/remote-station.yml`, `package.json` | — | Cada paquete añade su prueba al CI (R13); Node 22 en Windows y macOS | Flujo de CI | no | pendiente | No |
| INT-02 | Pruebas de extremo a extremo de la fase 2a con equipos simulados | 2a | `tests/remote-2a-e2e.test.cjs` (nuevo), `tests/remote-v2-e2e.test.cjs`, `tests/helpers/**` | AG-03 | Con 3 equipos en 2 estaciones: un control por equipo y cliente, nunca dos TX en un grupo; mutaciones | Pruebas | sí | hecho (simulado, `feat/phase-2a`) | No |
| INT-03 | Fusión o descarte de PR #14, #18 y #23 | previo | ninguno (proceso git del propietario) | — | Cada PR fusionada o cerrada; evidencia de hardware pasada a docs de main | Registro en la sección 4 | no | pendiente | Propietario |
| INT-04 | Guía de pruebas de banco y lista de RF aparte | continuo | `docs/pruebas/BANCO.md` (nuevo), `docs/pruebas/RF.md` (nuevo) | — | Separación de pruebas sin RF y con RF; las de RF solo con permiso y carga ficticia | Guías | no | pendiente | Propietario para RF |
| INT-09 | Inventariar H:\ con acceso de solo lectura (`H:\Git`, radicodex-core, docs, Radio-Web-install, informes de la raíz, auditorías 2026-12-04, entregas rechazadas) | previo | `docs/estado/h-drive/INVENTARIO-H.md` (nuevo) | — | Por proyecto: ruta, remoto sí/no, rama, archivos sin confirmar, fecha del último commit, pila, qué añade frente a `origin/main`, conflicto con el diseño, rechazo previo y su motivo citado, hueco que cubriría; lista de lo que no está en GitHub. Solo `git status --short`, `remote -v`, `log -1`, `branch --show-current`; nada se ejecuta ni se copia desde H:\ | Informe | sí | hecho (INVENTARIO §7, 2026-12-07) | Acceso de lectura a H:\ (denegado en el inventario del 2026-12-07) |
| INT-05 | Evaluar/portar desde H:\radicodex-agent (Go) frente al agente Node aprobado | continuo | `docs/estado/h-drive/EVAL-AGENTE-GO.md` (nuevo) | INT-09 | Informe de qué aporta (mDNS, UI local, Docker, plataformas) frente a `remote-agent.cjs`; choque con el diseño (agente Node) y con la decisión de lenguaje; solo se porta una idea o prueba tras revisión independiente y permiso del propietario | Informe y, si se aprueba, paquetes AG-* nuevos | sí | pendiente | Decisión del propietario |
| INT-06 | Evaluar/portar desde H:\android | continuo | `docs/estado/h-drive/EVAL-ANDROID.md` (nuevo) | INT-09 | Comparar con QR, servicio en primer plano, notificaciones y Tor (AND-01, AND-03, AND-05); verificar que ninguna ruta transmite por Tor ni deja claves en logs | Informe | sí | pendiente | Teléfono real para validar |
| INT-07 | Evaluar/portar desde H:\BricoHams-QO100-Station y H:\bricohams-sdr | continuo | `docs/estado/h-drive/EVAL-QO100-SDR.md` (nuevo) | INT-09 | Comparar con RAD-07 y RAD-10; TX bloqueada por defecto; telemetría solo con interfaz real; contrastar con el motivo de rechazo de `qo100-remote-station` y `sdr_agent` | Informe | sí | pendiente | Equipo QO-100 y SDR reales |
| INT-08 | Evaluar/portar desde H:\Radtel-950-PRO-Firmware, informes UV-K5 V3 y DM32V y H:\radicodex-core | continuo | `docs/estado/h-drive/EVAL-FIRMWARE-RADIOS.md` (nuevo) | INT-09 | Comparar con RAD-04, RAD-05, RAD-06; los firmware en C rechazados no se integran sin informe de revisión; la evidencia de banco se cita sin datos secretos | Informe | sí | pendiente | Radios reales; permiso del propietario para firmware |
| INT-10 | Agente de estación en Rust (prototipo de `agent-rust/`) | post-v1 | `agent-rust/**` (solo en la rama `archive/rust-agent-wip`) | — | Fuera del ciclo v1: no se compila, no se prueba y no se fusiona en `main`; se reevalúa tras publicar la v1.0.0 | Rama archivada | sí | diferido (post-v1, 2026-12-12) | Decisión del propietario |

### 3.7 Revisión y documentación (7)

| ID | Título | Fase | Archivos propios | Depende de | Criterios de aceptación | Entregables | Rev. | Estado | Permiso / hardware |
|---|---|---|---|---|---|---|---|---|---|
| DOC-01 | Revisión independiente de seguridad, red y PTT | continuo | `docs/estado/revisiones/` (nuevo) | paquetes con «Rev. = sí» | Un informe por paquete con veredicto y hallazgos | Informes | — | pendiente | No |
| DOC-02 | Arquitectura, instalación por plataforma y solución de problemas | continuo | `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/TROUBLESHOOTING.md` (nuevo) | AG-04 | Una guía por plataforma verificada | Documentos | no | pendiente | No |
| DOC-03 | Manual multioperador y alta de Android | continuo | `docs/MULTIOPERADOR.md` (nuevo), `docs/ANDROID.md` | AG-08, AND-03 | Manual de turnos, permisos y alta | Documentos | no | pendiente | No |
| DOC-04 | Modelo de amenazas, vigilante y red/Tor | continuo | `docs/seguridad/AMENAZAS.md` (nuevo), `docs/seguridad/VIGILANTE.md` (nuevo) | SEG-02 | Valores reales del vigilante y contradicciones del mandato resueltas | Documentos | sí | en revisión (2026-12-07) | No |
| DOC-05 | Matriz de compatibilidad y documentación de estación | continuo | `docs/COMPATIBILIDAD-RADIOS.md`, `docs/REMOTE_STATION.md`, `docs/PRUEBAS-CAT-MULTIRADIO.md` | RAD-01 … RAD-10 | Cada estado respaldado por una prueba o un registro | Documentos | no | pendiente | No |
| DOC-06 | Registro de decisiones y cambios | previo | `docs/DECISIONS.md`, `CHANGELOG.md` (nuevo) | — | Decisiones del propietario registradas (puerto 8080, mDNS, Docker, modo heredado, QO-100) | Documentos | no | parcial: CHANGELOG hecho; decisiones del propietario pendientes | Propietario |
| DOC-07 | Recuperación, copias y actualización | continuo | `docs/RECUPERACION.md` (nuevo) | AG-07 | Guía de pérdida de dispositivo, restauración y actualización | Documento | no | pendiente | No |

Todo paquete «evaluar/portar desde H:\…» (INT-05 a INT-09) **requiere revisión independiente antes de cualquier integración**; H:\ es de solo lectura y nada se copia desde allí a este árbol.

Total: 52 paquetes (agente 8, web/escritorio 6, Android 5, protocolos de radio 10, seguridad/PTT 7, integración 9, revisión/documentación 7). Revisión independiente obligatoria en los paquetes de seguridad, red y PTT.

## 4. Bitácora de bloqueos, revisiones y decisiones

| Fecha | ID | Tipo (bloqueo / revisión / decisión / nota) | Detalle | Responsable |
|---|---|---|---|---|
| 2026-12-07 | — | nota | Creación del registro. Nada reclamado | — |
| 2026-12-08 | — | nota | Fase 2a en el PR #34 (borrador), CI correcto. Corregidos los finales de línea, los temporizadores con Node 22 y la escritura de archivos en Windows con Node 22. `npm test`: 1667 pruebas correctas en Windows y Linux | — |
