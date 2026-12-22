# Compatibilidad de radios (borrador)

Fecha: 2026-12-07. Borrador generado desde la lectura del repositorio (rama `docs/radicodex-inventory`, base `origin/main` `116e9b7d`). **Solo se afirma lo que prueban el código, las pruebas o la documentación del repositorio**; lo demás figura como «sin evidencia». Ningún dato de este documento procede de comunicarse con una radio.

> **Actualización 2026-12-22.** Este borrador describe el repositorio del 2026-12-07 y se conserva por la programación de
> canales y el firmware. Para el control remoto por CAT manda
> [MATRIZ-CONEXION-REMOTA.md](MATRIZ-CONEXION-REMOTA.md), generada desde el catálogo.

## 1. Cómo leer la matriz

- **Control remoto por CAT** (leer/cambiar frecuencia, modo, VFO): protocolos en `rigctld-client.cjs`, `smartsdr-core.cjs`, Hamlib (`data/remote-station-catalog.json`) y el CAT local de Android (`android/app/src/main/java/org/bricohams/radio/RigProtocols.kt`, `RigCat.kt`).
- **Programación de canales** (USB, cable o BLE): independiente del CAT; módulos como `codeplug-editor.js`, `md9600-*`, `anytone-core.js`, `tk11-*.js`, `quansheng-*`, `ferrite-*.js`.
- **Firmware**: solo documentos y herramientas concretas; ninguna guía de este repositorio equivale a «compatible con cualquier firmware».
- **Estado:**
  - **probado**: hay una prueba real con la radio registrada en el repositorio (con fecha y límites).
  - **parcial**: hay código y pruebas automáticas que cubren una parte, sin prueba real completa (o la prueba real solo existe en una rama sin fusionar).
  - **planificado**: aparece en catálogos o matrices como «esperada», sin prueba real ni código específico verificado.
  - **no compatible**: sin evidencia de ningún tipo en el repositorio (no equivale a «incompatible», significa que no se puede afirmar nada).
- Las matrices «esperada»/«beta» de `docs/REMOTE_STATION.md:497-550` son del **agente de Python** (fuera de la primera versión según el diseño §11) y de Hamlib; no son pruebas.
- Regla de seguridad que afecta a todas las filas: en el modo v2 del agente la TX remota está cerrada (`txGate` devuelve `TX_UNAVAILABLE`); el PTT por CAT solo se describe donde el código lo implementa y no equivale a TX remota autorizada.

## 2. Radios pedidos por el mandato (12 filas)

### 2.1 Control remoto por CAT, PTT y audio

| ID | Radio / variante | Interfaz física y protocolo | CAT lectura (frec./modo/VFO/estado/medidores) | CAT escritura (lo realmente soportado) | PTT | Audio / digital |
|---|---|---|---|---|---|---|
| M-01 | Icom IC-9700 (CI-V 0xA2 en la estación QO-100) | USB, CI-V vía Hamlib (catálogo «esperada», `data/remote-station-catalog.json`); el perfil local de Android cubre IC-705 (`IcomCivTest`) | Catálogo remoto: frecuencia y modo. En simulador de Hamlib 4.7.2 (PR #14, solo rama) la lectura funciona; medidores: sin evidencia | Frecuencia y modo en simulador (PR #14), con lectura de *split* incorrecta tras cambiar la frecuencia (pendiente de verificar en radio). Dirección 0xA2: solo en el agente Python (`remote-station/bricoham_remote_station/drivers/icom_civ.py:58`, `remote-station/tests/test_icom_civ.py:48`, `test_serial_cat.py:66`); Node sin 0xA2 | Sin evidencia | Sin evidencia |
| M-02 | Yaesu FT-857 / 857D | USB-CAT/serie; protocolo de 5 bytes compartido FT-817/857/897 (`RigProtocols.kt`), con CAT RATE y 2 bits de parada | Frecuencia y modo (sin evidencia de S-metro) | Frecuencia y modo; memorias C9/C10 no disponibles (`docs/PRUEBAS-CAT-MULTIRADIO.md:92-102`) | Sin evidencia | Sin evidencia |
| M-03 | Yaesu FTM-510 | sin evidencia | sin evidencia | sin evidencia | sin evidencia | sin evidencia |
| M-04 | (tr)uSDX | USB-serie, CAT tipo Kenwood (Android; Python `trusdx_cat.py`) | `ID` (020), `FA` y `MD` (prueba real desde PC, 2026-11-01); sin VFO B ni memorias | Frecuencia y modo | PTT confirmado visualmente en la prueba real del 2026-11-01 | SSTV a 38400 baudios demasiado lento; 115200 como límite (`docs/PRUEBAS-CAT-MULTIRADIO.md:145-151,197-220`) |
| M-05 | QMR+ | sin evidencia (no confundir con QMX/QDX/QCX, ver M-19) | sin evidencia | sin evidencia | sin evidencia | sin evidencia |
| M-06 | Radtel RT-950 Pro | BLE (Android) y serie/KISS; sin CAT remoto | Lectura de datos por BLE; control remoto «pendiente de fuente» (`docs/REMOTE_STATION.md`) | No hay CAT de escritura; la programación está en 2.2 | No hay | Sin audio remoto |
| M-07 | Radtel RT90 / RT-90 | sin interfaz propia identificada; aparece en la familia OpenGD77 (`docs/AYUDA-OPENGD77-MODELOS.md:84`: no hay ID distinto en la tabla de detección) | sin evidencia | sin evidencia | sin evidencia | sin evidencia |
| M-08 | Ferrite (firmware para RT-950 Pro) | CAT de Ferrite (`FerriteCatPort.kt` en Android, sin PTT); `ferrite-remote*.js` es el protocolo de estación de Ferrite (HMAC sin cifrado; solo por *overlay* o loopback) | Estado básico | Sin evidencia de escritura | Sin PTT en Android | Sin evidencia |
| M-09 | Quansheng UV-K5 V3 | USB-serie; CAT de satélite/lectura (`docs/PRUEBAS-CAT-MULTIRADIO.md:66-90`; `QuanshengReadOnly.kt`) | Solo lectura | No soportada | Sin evidencia | Sin audio |
| M-10 | Quansheng UV-K1 | USB-serie (PY32), firmware BricoHams derivado de F4HWN (`docs/BRICOHAMS-FIRMWARE.md:40-55,106-107`) | Solo lectura (`QuanshengReadOnly.kt`) | No soportada | Sin evidencia | Sin audio |
| M-11 | DM-32 (DM32UV) con OpenGD77 | USB (Python `opengd77_usb.py`) | Sin CAT remoto: la matriz remota dice «sin fuente de CAT» y «sin audio» | No hay | No hay | Sin audio |
| M-12 | Radios DMR propias | sin evidencia (solo referencias en `docs/BRICOHAMS-FIRMWARE.md`) | sin evidencia | sin evidencia | sin evidencia | sin evidencia |

### 2.2 Programación, firmware, pruebas, evidencia y estado

| ID | Programación de canales (USB/cable/BLE; separada del CAT) | Firmware | Pruebas en el repositorio | Evidencia de hardware en el repositorio | Limitaciones | Estado |
|---|---|---|---|---|---|---|
| M-01 | sin evidencia (el repositorio no tiene editor de memorias del IC-9700) | `icom-ui.js:1` ofrece la página de firmware personalizado de IC-705/IC-9700; no prueba flasheo | `tests/icom.test.cjs`, `tests/rig-cat.test.cjs` | Solo simulador (PR #14); hardware real: **no ejecutado** | CI-V 0xA2: solo en Python; perfil de QO-100: sin evidencia; *split* incorrecto en simulador | planificado |
| M-02 | Sin evidencia | Sin evidencia | `tests/rig-cat.test.cjs`, `RigActivityTest` | Tabla de resultados vacía (`docs/PRUEBAS-CAT-MULTIRADIO.md:92-102`) | Memorias C9/C10 no disponibles | parcial |
| M-03 | sin evidencia | sin evidencia | sin evidencia | sin evidencia | — | no compatible |
| M-04 | No hay | Firmware beta R2.00x cargado con avrdude (histórico, no es flasheo genérico) | `tests/rig-cat.test.cjs` | Prueba real desde PC el 2026-11-01 (`docs/PRUEBAS-CAT-MULTIRADIO.md:145-151,197-220`) | Sin VFO B ni memorias; SSTV limitado | probado |
| M-05 | sin evidencia | sin evidencia | sin evidencia | sin evidencia | — | no compatible |
| M-06 | Copia previa en la interfaz Android antes de escribir; sondeo BLE de solo lectura de RT-950 y RT-S10 (`strings_ui.xml:48-53`) | Ferrite (ver M-08) | Android `RigActivityTest`; en PR #18 `tests/ferrite-backup.test.cjs` | PR #18 (solo rama): copia de datos de solo lectura PASS en RT-950 Pro con Ferrite 0.9.10 (2026-12-06). QA del PR #23: BLE conectado, pero el apretón de manos de clonado agotó el tiempo | En main no hay prueba real; control remoto «pendiente de fuente» | parcial |
| M-07 | Copia de seguridad de solo lectura de la familia OpenGD77/MD9600 (`docs/md9600/PROTOCOL.md`); no se identifica el RT90 | Sin evidencia | `tests/md9600-backup.test.cjs`, `tests/md9600-gate.test.cjs`, `tests/md9600-ui.test.cjs` | Ninguna en main | No hay ID de detección propio del RT90 | planificado |
| M-08 | Copia de datos (PR #18); lectura de datos sin calibración | Instala/reinstala Ferrite (`ferrite-fpkg`); la opción «copia completa» **escribe firmware del MCU** (PR #18) | `tests/ferrite-fpkg.test.cjs`, `tests/ferrite-link.test.cjs`, `tests/ferrite-remote.test.cjs`, `tests/ferrite-remote-net.test.cjs`, `tests/ferrite-ui.test.cjs` | PR #18: radio real, copia solo lectura PASS | Flasheo: necesita permiso y copia previa | parcial |
| M-09 | `QuanshengChannels.kt`, `QuanshengMemory.kt`; `quansheng-factory`, `quansheng-flash-*` | Firmware BricoHams (derivado de F4HWN) y `docs/ATLAS-UV-K5-V3.md`, `docs/AYUDA-QUANSHENG.md` | `tests/quansheng-live.test.cjs`, `tests/quansheng-factory.test.cjs`, `tests/quansheng-flash-retry.test.cjs`, `tests/quansheng-flash-support.test.cjs`, `tests/remote-native-cat.test.cjs`, `QuanshengAuditTest` | Resultados de la tabla de `docs/PRUEBAS-CAT-MULTIRADIO.md:66-90` vacíos; `docs/VALIDACION-INTEGRAL-V3-ANDROID.md` declara «auditoría en curso, no es un certificado» | Sin CAT de escritura | parcial |
| M-10 | Igual que M-09 | Firmware PY32 BricoHams | Igual que M-09 | Sin evidencia específica del UV-K1 | — | parcial |
| M-11 | Copia y escritura vía OpenGD77 (`tests/gd77-stm32-backup.test.cjs`; `docs/AYUDA-OPENGD77*.md`); editor en `docs/ARCHITECTURE.md:59-60` | `docs/DM32UV-FIRMWARE.md` (RadioFoundry, MIT): «nada de esta guía se ha probado en una radio de Bricohams» | `tests/gd77-stm32-backup.test.cjs` | Ninguna en main | Sin audio ni CAT remoto | parcial |
| M-12 | sin evidencia | Directorio de firmware y `docs/BRICOHAMS-FIRMWARE.md` | sin evidencia | sin evidencia | — | no compatible |

## 3. Otras radios y familias que el repositorio soporta (16 filas)

| ID | Radio / familia | Interfaz y protocolo | CAT (lectura / escritura) | PTT | Audio / digital | Programación (separada) | Firmware | Pruebas | Evidencia de hardware | Limitaciones | Estado |
|---|---|---|---|---|---|---|---|---|---|---|---|
| M-13 | Yaesu FTX-1 | USB-serie, Hamlib 4.7.2 modelo 1051; `ftx1-core.js` | `FA`/`FB`, `MD`, `MR`/`MT` leídos y escritos; S-metro en el agente | PTT con latido, topes y SWR (prueba real; el modo v2 sigue cerrado) | FT8 en recepción: 9 decodificaciones reales en 8 ranuras (2026-11-23) | Sin evidencia | Sin evidencia | `tests/ftx1.test.cjs`, `tests/remote-ftx.test.cjs`, `tests/remote-txsafety.test.cjs` | `docs/PRUEBAS-Y-RESULTADOS.md` §3 (2026-11-23/24, con ATAS-120) y `docs/PRUEBAS-CAT-MULTIRADIO.md:127-139,197-205` | Solo esta combinación está probada en remoto; sintonía ATAS con fallos en HF; parada de CW por perfil pendiente | probado |
| M-14 | Icom IC-705 | USB, CI-V (perfil local Android) | Frecuencia y modo; escritura: sin más evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Página de firmware personalizado (`icom-ui.js`) | `tests/icom.test.cjs`, `tests/rig-cat.test.cjs`, `IcomCivTest` | Lista de comprobación física con resultados vacíos (`docs/PRUEBAS-CAT-MULTIRADIO.md:104-125`) | Sin resultados reales | parcial |
| M-15 | Icom IC-7300 / IC-7610 | Hamlib (catálogo «esperada») | Frecuencia y modo (catálogo) | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | `tests/icom.test.cjs` (familia) | Ninguna | Sin hardware | planificado |
| M-16 | Icom IC-R8600 | LAN con wfview (rigctld externo), `hamlib-rx`: solo recepción | Lectura y cambio de frecuencia en simulador (PR #14); TX rechazada | No (solo RX) | Sin evidencia | No aplica | No aplica | Sin prueba propia identificada en main | Solo simulador (PR #14) | Depende de wfview | planificado |
| M-17 | Otros Icom (IC-7100/7200/7410/7600/7700/7760/7800/7850/7851/905/9100) | Hamlib (catálogo) | Catálogo: «esperada»/«beta»; Python: drivers de IC-7100/7200 | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Sin prueba propia | Ninguna | Sin hardware | planificado |
| M-18 | Otros Yaesu (FT-710, FT-991/A, FTDX10/101/3000, FT-891/950/450) | Hamlib (catálogo) | «esperada»/«beta» | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Sin prueba propia | Ninguna | Sin hardware | planificado |
| M-19 | QMX / QMX+ / QDX / QCX (QRP Labs) | USB-serie; Python `qmx_cat.py`; Android `QrpLabsTest` | Documentado en `docs/PRUEBAS-CAT-MULTIRADIO.md:153-179` | Sin evidencia | Modos digitales del equipo | Sin evidencia | Sin evidencia | `QrpLabsTest` | Sin resultados reales confirmados | — | parcial |
| M-20 | Anytone (familia) | USB (`anytone-core.js`) | Sin CAT remoto (matriz: «sin conexión») | No | No | Programación de canales | Sin evidencia | `tests/anytone.test.cjs` | Ninguna | — | parcial |
| M-21 | TK-11 | USB (`tk11-*.js`) | Sin evidencia | No | No | Programación (`tk11-*.js`) | Sin evidencia | `tests/tk11.test.cjs` | Ninguna | — | parcial |
| M-22 | FlexRadio y Aurora (SmartSDR) | Red (`smartsdr-core.cjs`) | Estado de sesión; `getPtt()` devuelve el estado de la sesión (modo solo RX, diseño §5.10) | Sin | Espectro «pendiente de fuente» (`smartsdr-core.cjs:168`) | No aplica | No aplica | `tests/smartsdr-core.test.cjs` | Hardware **no ejecutado** | Matriz «esperada» | planificado |
| M-23 | Kenwood TS-590/890/990 | Hamlib (catálogo) | «esperada» | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Sin prueba propia | Ninguna | — | planificado |
| M-24 | Elecraft K3/K3S/K4/KX2/KX3 | Hamlib (catálogo) | «esperada» | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Sin prueba propia | Ninguna | — | planificado |
| M-25 | Hermes Lite 2 | Python (driver); Hamlib no aplica | Sin evidencia de pruebas | Sin evidencia | SDR | No aplica | Sin evidencia | Sin prueba propia | Ninguna | — | planificado |
| M-26 | MD-9600 (OpenGD77) | USB; copia de seguridad (`docs/md9600/PROTOCOL.md`) | Sin CAT | No | No | Copia de solo lectura | Sin evidencia | `tests/md9600-backup.test.cjs`, `tests/md9600-gate.test.cjs`, `tests/md9600-ui.test.cjs` | Ninguna en main | — | parcial |
| M-27 | Familia OpenGD77 (GD-77/77S, DM-1801/1701, RD-5R, MD-380, UV380/2017, UV008) | USB (`docs/AYUDA-OPENGD77-MODELOS.md`) | Sin CAT | No | No | Documentada por modelo; no se deduce de unos a otros | `docs/AYUDA-OPENGD77-MODELOS.md` | `tests/gd77-stm32-backup.test.cjs` (solo STM32) | Ninguna en main | La verificación documental del 2026-10-25 no es una prueba | planificado |
| M-28 | Kenwood TH-D75 | Catálogo del agente de Python | «esperada» | Sin evidencia | Sin evidencia | Sin evidencia | Sin evidencia | Sin prueba propia | Ninguna | — | planificado |

## 4. Rotores y accesorios

| Dispositivo | Interfaz | Estado en código | Pruebas | Evidencia de hardware |
|---|---|---|---|---|
| Rotor por `rotctld` | TCP a Hamlib | `remote-rotor.cjs`: hombre muerto de 3 s, tope de movimiento de 30 s, movimiento desactivado salvo `motionEnabled` | `tests/remote-rotor.test.cjs`, `tests/remote-rotor-ui.test.cjs` | sin evidencia |
| DCU-1 / DCU-1X, Rotor-EZ, RT-21, Yaesu GS-232A/B, SPID Rot2Prog | USB-serie | `station-devices.cjs`; GS-232A/B sin validar con hardware; DCU-1 no lee el rumbo | `tests/station-devices.test.cjs` | sin evidencia |
| Amplificadores (ACOM y otros), relés DLI y Waveshare por Modbus | Serie/Red | `station-amplifier-drivers.cjs`, `station-accessories.cjs` (modelos sin probar en hardware: `docs/PRUEBAS-Y-RESULTADOS.md:199`) | `tests/remote-amplifier-drivers.test.cjs`, `tests/remote-accessories.test.cjs` | sin evidencia |
| MQTT, sensores de temperatura y potencia | — | MQTT: sin evidencia; sensores solo con fuente real («pendiente de fuente») | — | sin evidencia |

## 5. Resumen por estado

| Estado | Filas | IDs |
|---|---|---|
| probado | 2 | M-04, M-13 |
| parcial | 11 | M-02, M-06, M-08, M-09, M-10, M-11, M-14, M-19, M-20, M-21, M-26 |
| planificado | 12 | M-01, M-07, M-15, M-16, M-17, M-18, M-22, M-23, M-24, M-25, M-27, M-28 |
| no compatible (sin evidencia) | 3 | M-03, M-05, M-12 |
| **Total** | **28** | 12 del mandato + 16 adicionales |

## 5bis. Firmware Quansheng por generación (2026-12-21)

Las filas M-09 (UV-K5 V3) y M-10 (UV-K1) cubren solo PY32F071. UV-K5 V1 (DP32G030) y UV-K5 V2 (PY32F030) no tienen
programación en esta web; sus firmwares alternativos e identificación están en
[QUANSHENG-FIRMWARES-ALTERNATIVOS.md](QUANSHENG-FIRMWARES-ALTERNATIVOS.md). `quansheng-firmware-id.js` identifica la
familia por el texto del saludo CPS y la generación solo por el bootloader PY32F071 o por declaración; nunca ofrece imágenes
de otra plataforma. Lectura en radio real: NOT RUN.

## 6. Pendiente de confirmar

- CI-V `0xA2`: presente solo en el agente Python (`icom_civ.py:58`); el perfil IC-9700 de QO-100 no existe en Node ni Android; confirmar con el propietario antes de añadir un perfil.
- Resultados reales de la RT-950 Pro y de Ferrite: solo existen en la rama de la PR #18; pasar a main tras la revisión.
- QMR+, FTM-510 y radios DMR propias: pedir al propietario la interfaz y el modelo exactos antes de planificar trabajo.
- Las tablas de resultados de `docs/PRUEBAS-CAT-MULTIRADIO.md` (UV-K5, FT-857, IC-705) están vacías: cualquier cambio de estado a «probado» requiere una prueba real con fecha, versión y límites.
