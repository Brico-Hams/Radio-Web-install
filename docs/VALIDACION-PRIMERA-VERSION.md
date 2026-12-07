# Validación de la primera versión funcional

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

Revisión del 2026-12-05. Prioridad 1: RadiCodex Remote Station. Prioridad 2: firmware reciente y su flujo con Radio Web
Install y RadiCodex Android. Estados: `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`. La evidencia de una rama o versión no se
traslada a otra.

**Dictamen: NO LIBERABLE todavía.** Hay criterios obligatorios en `FAIL` (firmware no reproducible) y en `NOT RUN`
(banco físico). Detalle en «Bloqueos».

## Inventario

| Elemento | Valor |
|---|---|
| Repositorio | `Brico-Hams/Radio-Web-install` |
| Candidato evaluado | `main` @ `f003df1f` (2026-11-30) |
| Rama fase 1 multioperador v2 | `feat/multiop-phase1` @ `97a29a71` (10 commits sobre `main`, tareas 1-3 de 9) |
| `wip/multiop-task-4` | `0823232f`, sin terminar: no evaluada como candidata |
| Última release de escritorio | `v0.10.0` (`c6794f9d`, 2026-11-24), 9 artefactos + `SHA256SUMS` |
| Última release Android | `android-v1.6.0`, `RadiCodex-1.6.0.apk` SHA-256 `31f41e6604eaff9da5a110002a01a5951df8d17ffc5327935773415d54bce4cd` |
| Firmware en catálogo | 9 imágenes v6.1.0 en `precompiled/` (upstream `armel/uv-k1-k5v3-firmware-custom` @ `f556a96e`) |
| Entorno de pruebas | Linux x86_64, Node 22.23.5, Python 3.13.18, gcc 13.3, contenedor en la nube |
| Ramas remotas | 24; 6 ramas `feat/*` antiguas (2026-11-01/02) llevan más de 100 commits de diferencia con `main` |

`AGENTS.md` no existe en el repositorio. Documentos de referencia: `docs/ESTADO-ENTREGA.md`, `docs/RELEASE.md`,
`remote-station/README.md`, diseño y traspaso de la fase 1 en `docs/superpowers/` de `feat/multiop-phase1`.

## Matriz de aceptación

### 1. RadiCodex Remote Station

| ID | Criterio | Estado | Evidencia |
|---|---|---|---|
| RS-01 | Suite Node completa (`npm test`) en `main` | PASS | 1126 pruebas: 1125 correctas, 0 fallos, 1 omitida |
| RS-02 | Sintaxis (`npm run check`, `precheck`, `postcheck`) | PASS | Código de salida 0 |
| RS-03 | Estación Python: `unittest`/`pytest` | PASS | 426 pruebas y 549 subpruebas correctas |
| RS-04 | Estación Python: `build_help --check`, contrato diagnóstico, `build_agent`, `build_release` | PASS | 53 recursos verificados; rueda `bricoham_remote_station-0.1.0` construida |
| RS-05 | Consola web (`apps/web-console`): pruebas y lint | PASS | Vitest correcto; lint sin errores, 4 avisos `react(refs)` en `PttPanel.tsx` |
| RS-06 | `npm run build:station` y `build:station-branding` | PASS | Código de salida 0 |
| RS-07 | Fase 1 v2 (tareas 1-3) en Linux y Node 22 | PASS | `feat/multiop-phase1`: 1227 pruebas, 1226 correctas, 1 omitida (antes solo Windows/Node 24) |
| RS-08 | Fase 1 v2: modo nuevo exclusivamente RX en el agente | PASS (tareas 4-5) | PR #15 `08b53129`: tareas 4 y 5 con revisión independiente aprobada; 1335 pruebas, 1334 correctas, 1 omitida; CI 15/15. Tareas 6-9 pendientes (la 6 en curso) |
| RS-09 | Humo del paquete `radicodex-v0.10.0-amd64.deb` con rigctld simulado | PASS | Arranca en 127.0.0.1; `/api/state` 401 sin token y 200 con token; consola 200; lectura y cambio de frecuencia |
| RS-10 | Modo actual (v1): PTT del propietario | Observación | El agente v1 acepta `ptt:true` del propietario sin opt-in de TX. Es el diseño del modo actual, no del v2 solo RX |
| RS-11 | Protecciones rigctld 4532/4533 y watchdog | PASS (unitarias) | `remote-api`, `remote-station`, `remote-rotor`, `remote-txsafety` en RS-01 |
| RS-12 | Ruff en `remote-station` | Observación | 316 avisos; ruff no forma parte de CI |
| RS-13a | FTX-1 por CAT, solo lectura (COM7 CP2105 Enhanced, 38400 baudios, DTR/RTS bajados) | PASS | 2026-12-05, PC del operador: `ID0840`, FA/FB, MD0/MD1, IF, TX0, SM0; lectura repetida idéntica |
| RS-13b | Agente `main` f003df1 + rigctld 4.7.3~rc (`-m 1051`) con la FTX-1, solo RX | PASS | 401 sin token o con token erróneo, 200 con token; freq/modo/VFO correctos; cambio de RX a +1 kHz y vuelta confirmados por agente, rigctl y CAT; nunca PTT; «TX desactivada: solo recepción» |
| RS-13c | Texto del S-meter | FAIL → corregido en rama | Mostraba «-13 dB (S9)» para S7; ahora «S7 (S9-13 dB)» (PR #14) |
| RS-13d | Audio RX, medidores en TX, rotor | NOT RUN | No incluidos en este banco |
| RS-13e | Banco RX con la rama de fase 1 (`08b53129`), FTX-1 por COM7 | PASS | 2026-12-05 23:45 (hora local): Node 24.20, rigctld 4.7.3~rc `-m 1051`. Lecturas f=5214800, USB 3000, Main, t=0, S-meter -29 a -35 dB; agente en 127.0.0.1 con TX apagada: 401 sin token, estado correcto, `ptt:true` → 403 `tx-disabled` (probado contra radio simulada para no arriesgar la real); t=0 en la FTX-1 en todo momento. Sin TX ni cambios en la radio |
| RS-13f | Pruebas TX con carga ficticia | NOT RUN | No se transmite sin operador de control delante. Guion de 11 pruebas preparado para hacerlo con el propietario |
| RS-14 | Cliente Android remoto y agente Android USB con el agente | BLOCKED | `adb` no ve el teléfono por depuración inalámbrica (mDNS sin servicios); hace falta IP:puerto |

### 2. Firmware e integración

| ID | Criterio | Estado | Evidencia |
|---|---|---|---|
| FW-01 | Módulos host (`firmware/`): ARDF, espectro, satélite | PASS | CTest 11/11 |
| FW-02 | Plataforma host (`firmware/platform`) con UBSan | PASS | CTest 9/9 |
| FW-03 | Compilación ARM reproducible y coincidente con `precompiled/catalog.json` | **FAIL** | `v0.9.0` y `v0.10.0`: `satellite` no coincide (`fd856582…` frente a `1fb4a0f1…`). `main` (run 47552217622): las 9 imágenes difieren del catálogo |
| FW-04 | Firmware en la release `v0.10.0` | FAIL | La release no lleva ZIP de firmware porque falla FW-03; el último ZIP de firmware es `v0.8.0` |
| FW-05 | Firmas `.sig` y `SHA256SUMS.sig` del catálogo | BLOCKED | Requiere la clave privada del propietario tras regenerar el catálogo |
| FW-06 | Arranque, slot, relectura y recuperación en UV-K5 V3 / UV-K1 (PY32F071) | NOT RUN | Necesita banco y autorización de flasheo |
| WEB-01 | Integridad de la release `v0.10.0` | PASS | `sha256sum -c SHA256SUMS` y `SHA256SUMS-android`: todo OK |
| WEB-02 | Coherencia de la release `v0.10.0` | Corregido en rama | `radicodex-1.1.0-debug.apk` era un nombre fijo del workflow Android: el APK es la 1.6.0 (versionCode 23). Ahora el workflow y `build-android.ps1` usan el versionName real (`radicodex-1.6.0-debug.apk`, PR #14). `arch.tar.gz` solo contiene `PKGBUILD` (597 bytes), que es lo previsto para Arch |
| WEB-03 | Workflow diario de plantillas de país | FAIL → corregido en rama | Falla desde 2026-12-01 por Guernsey (`GG`). Corrección y prueba de regresión en PR #14 |
| AND-01 | Android: pruebas host, lint y APK | PASS (CI) | Workflow Android correcto en `973f2c66`; de ahí a `f003df1f` solo cambian documentos |
| BUILD-01 | Compilación completa del candidato (rama PR #14, `73c4d7cb`) | PASS | Instaladores `v0.10.1-rc1` locales (7 artefactos, `SHA256SUMS` OK, .deb arranca y exige token); firmware ARM run 47559727509 (9 imágenes, sin firmar, con `refresh_catalog`); Android run 47559729319 (APK release sin firmar y debug 1.6.0) |
| AND-02 | Android: pruebas host en este entorno | BLOCKED | Sin Android SDK; `dl.google.com` bloqueado por la red del entorno |
| AND-03 | Android en teléfono: OTG/CDC, CAT RX, CPS, satélites | BLOCKED | Teléfono no accesible por adb (ver RS-14) |
| BUILD-02 | Paquetes de la fase 1 (`v0.11.0-rc1`, `08b53129`) | PASS | Instaladores locales: Windows x64, .deb amd64/arm64/armhf, Arch, FreeBSD (`SHA256SUMS` OK; el .deb incluye `remote-keying.cjs`). macOS: agente Python y rueda del CI *Remote station* 47565213493. Android: run 47578132523 (release sin firmar y debug). Sin firmar ni publicar |
| HW-01 | Identificación de puertos en el PC del operador | PASS | COM7 CAT FTX-1; COM5 Standard FTX-1 (no se abre: RTS/DTR pueden activar PTT); COM6 26AA:0030 «YAESU HRI» = FTX-1; COM9 CH340 sin identificar; RT-950 Pro solo por BLE (anuncio `walkie-talkie`, servicio FFE0, sin conectar) |

## Bloqueos

1. **FW-03 (obligatorio).** El catálogo de firmware no corresponde al código de `main`: después de `v0.10.0` se añadieron
   `firmware-amateur-guard`, la etiqueta de edición en el arranque (`brandVersion`), objetivos v7 y cambios ARDF, y
   `precompiled/` no se regeneró. Solución según `docs/RELEASE.md`: ejecutar *Bricohams firmware* con
   `refresh_catalog`, revisar y confirmar `precompiled/`, firmar con la clave del propietario y volver a verificar sin
   `refresh_catalog`.
2. **RS-08.** La fase 1 multioperador v2 tiene hechas las tareas 4 y 5 (PR #15). Faltan la 6 (administración,
   activación y copias, en curso), la 7 (cliente de escritorio), la 8 (Android) y la 9 (prueba completa y documentos).
3. **Banco físico.** RS-13, RS-14, FW-06 y AND-03 requieren al operador.
4. **Entorno.** No accesibles desde este hilo: `H:\`, Ponytail, OmniRoute, Graphify, Copilot y ChatGPT. El equipo del
   usuario no está vinculado. Hosts bloqueados: `developer.arm.com`, `dl.google.com`, `hearham.com`,
   `davidmegginson.github.io`.

## Recuperación

- Escritorio: reinstalar el paquete anterior de la release `v0.9.0` (sumas verificables con su `SHA256SUMS`).
- Android: reinstalar `RadiCodex-1.5.0.apk` (release `android-v1.5.0`).
- Firmware: no sustituir Main; instalar en slot y conservar el respaldo verificado previo de calibración y configuración.

## Reproducir

```sh
npm ci && npm test && npm run check
cd remote-station && python -m pip install . pytest && python -m pytest -q tests
python scripts/build_help.py --check && python scripts/build_diagnostic_contract.py --check
npm --prefix apps/web-console ci && npm --prefix apps/web-console test && npm --prefix apps/web-console run lint
cmake -S firmware -B /tmp/fw -DBUILD_TESTING=ON && cmake --build /tmp/fw && ctest --test-dir /tmp/fw
cmake -S firmware/platform -B /tmp/fwp -DBUILD_TESTING=ON && cmake --build /tmp/fwp && ctest --test-dir /tmp/fwp
```
