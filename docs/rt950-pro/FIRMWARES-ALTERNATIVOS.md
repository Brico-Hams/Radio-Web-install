# Firmwares del RT-950 Pro: inventario, identificación y operaciones

Inventario del propietario a 21 de diciembre de 2026, contrastado con las fuentes públicas accesibles el mismo día. La tabla de características recoge lo **anunciado o documentado por cada proyecto**: no es una certificación de funcionamiento y nada de ella se ha probado en una radio por BricoHams salvo donde se indica.

Implementación: [`rt950-firmware-id.js`](../../rt950-firmware-id.js) (inventario, sondas de identificación de solo lectura y reglas de activación) y [`tests/rt950-firmware-id.test.cjs`](../../tests/rt950-firmware-id.test.cjs). En la web, botón **Identificar firmware** de `ferrite.html` (panel «Respaldo completo»).

No se incluye ningún binario de terceros en el repositorio. Ferrite y Ferrite Console tienen licencia PolyForm Noncommercial 1.0.0: no se copia su código, solo se habla su protocolo publicado.

## 1. Inventario

| Firmware | Versión localizada | Disponibilidad | Licencia | Fuente |
|---|---|---|---|---|
| Radtel OEM | 0.30 (13/11/2026); CPS 1.3.3 | Oficial | Propietaria | https://www.radtels.com/pages/software-download (apartado RT-950 PRO) |
| Ferrite | 0.9.16 (18/12/2026); `main` ya en 0.9.17 (f4a1e85) | Código público | PolyForm Noncommercial | https://github.com/FerriteFW/ferrite |
| Ferrite XL | 0.9.16 | Acceso anticipado | PolyForm Noncommercial | Misma fuente: sabor `xl` de Ferrite |
| BricoHams Ferrite | 0.9.9 | Experimental | Base Ferrite (PolyForm NC) | Local: `C:\HamRadio\BricoHam\20_terceros\firmware-reference\Radtel-RT950-Ferrite-BricoHams` |
| nicFW950 | 6.00.20b; 6.00.21d2 publicada 09/12 sin comprobar | Beta | No publicada | https://github.com/nicsure, https://www.patreon.com/nicsure |
| SPARK (RadioGrid) | R1 (Spark Studio 0.1.6) | Versión preliminar | No publicada | https://site.radiogrid.online/spark |
| BARA (KG5ZZB) | 2.2 o posterior | Disponible | No publicada | https://rf.jeyp.net/bara |
| PocketFox (SQ5FOX) | Beta (e679727, 12/12/2026) | Código público | GPL-3.0-only | https://github.com/lycanananas/PocketFox-RT950Pro |
| CEC Dock (KD8CEC) | Beta cerrada desde 15/12 | En desarrollo | No publicada (apps en RT950-AppStore) | https://github.com/phdlee/RT950-AppStore |
| Erkanz RT950PRO | 1.1 sobre OEM 0.29 | Código público | Sin licencia | https://github.com/erkanz/radtel-RT950PRO |
| Hertzz58 | Desarrollo (fef7056) | Código público | GPL-3.0 | https://github.com/Hertzz58/Radtel-RT950-Pro-Firmware |
| BricoHams Satellite/APRS | Desarrollo | Desarrollo | GPL-3.0 | https://github.com/Brico-Hams/rt950pro-satellite-mode-aprs |

Versiones oficiales Radtel localizadas: 0.12, 0.15, 0.18, 0.19, 0.20, 0.21, 0.22, 0.23, 0.24, 0.26, 0.27, 0.29 y 0.30.

Pendientes del inventario: Karina y Falcon sin fuente que acredite firmware propio del RT-950 Pro; RadioFoundry sin compatibilidad confirmada; descargas de BARA no accesibles en la búsqueda; repositorio BricoHams Satellite/APRS no accesible desde la sesión que escribió este documento (privado o sin permiso).

## 2. Características anunciadas

✅ documentado por el proyecto · 🧪 experimental o preliminar · — no confirmado. Fuente: inventario del propietario y páginas de cada proyecto.

| Característica | Ferrite | nicFW950 | SPARK | BARA | PocketFox | CEC |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| aprs | ✅ | ✅ | ✅ | ✅ | — | — |
| aprs-mensajeria | ✅ | 🧪 | ✅ | ✅ | — | — |
| gps | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| kiss | ✅ | ✅ | ✅ | ✅ | — | — |
| hf-rx | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ssb-rx | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| espectro | ✅ | ✅ | ✅ | ✅ | ✅ | 🧪 |
| waterfall | — | ✅ | ✅ | — | ✅ | — |
| sstv-rx | ✅ | — | ✅ | ✅ | — | — |
| sstv-tx | ✅ | — | ✅ | ✅ | — | — |
| ft8-rx | — | — | 🧪 | ✅ | ✅ | 🧪 |
| ft8-tx | — | — | — | — | ✅ | 🧪 |
| ft4-rx | — | — | — | ✅ | — | — |
| js8-rx | — | — | — | ✅ | — | — |
| acars | ✅ | 🧪 | 🧪 | — | — | — |
| pocsag | ✅ | — | 🧪 | — | — | — |
| radiosondas | — | — | ✅ | — | — | — |
| cw-manipulador | — | — | ✅ | — | — | 🧪 |
| cw-decodificador | — | — | — | 🧪 | — | — |
| crossband | ✅ | — | ✅ | ✅ | — | — |
| apps-instalables | — | — | 🧪 | — | — | ✅ |

Ferrite XL anuncia lo mismo que Ferrite. Erkanz: KISS USB/BLE y mensajería APRS sobre el OEM 0.29. Hertzz58: analizador y crossband en desarrollo, sin validación física de RF y GPS. BricoHams Ferrite y Satellite/APRS: ver el inventario del propietario; compilados y probados en PC, sin validar en radio.

## 3. Cómo se identifica cada firmware

Sondas por el cable de programación (115200 8N1, Web Serial con filtro CH340), en este orden y parando en la primera que responde. Ninguna escribe memoria, firmware ni ajustes, y ninguna transmite.

| Sonda | Qué envía | Qué reconoce | Evidencia |
|---|---|---|---|
| 1. HELLO Link de Ferrite | `0x03`, `0x00` y trama COBS `HELLO` | Ferrite, Ferrite XL (sabor `xl` tras el byte de modelo), compilación no oficial (bit 0x40), de banco (0x80), RX/TX, versión, modelo | Código `crates/ferrite-app/src/link.rs` f4a1e85; radio real 2026-12-06 (HELLO v0.9.10 TX) |
| 2. Consola de PocketFox | `\r\ninfo\r\n` | Línea `fw PocketFox-RT950Pro <versión>` | Código `src/console/cmd.c` e679727; sin captura real |
| 3. Handshake CPS de serie | `PROGRAMBT9000U`, `F`, `M`, y `E` para cerrar | Modelo `RT-950` (12 B): OEM, Erkanz o Hertzz58 | pe1hvh (medido por el autor, USB, OEM 0.29); Hertzz58 `src/app/cps.c` fef7056 |

| Firmware | Identificación | Resultado |
|---|---|---|
| Ferrite / Ferrite XL | HELLO | `confirmado` |
| BricoHams Ferrite | HELLO; se distingue solo como «no oficial» | `confirmado` como Ferrite; BricoHams solo si se declara y el HELLO es no oficial |
| PocketFox | `info` | `confirmado` |
| OEM, Erkanz, Hertzz58 | CPS (misma respuesta) | `ambiguo`; declarar OEM o Erkanz → `declarado-compatible` |
| nicFW950 | Consola ASCII BLE sin orden de versión documentada | Solo declarado |
| SPARK | CAT propio no publicado (cifrado por radio) | Solo declarado |
| BARA | Sin protocolo publicado | Solo declarado |
| CEC Dock | CAT tipo FT-817 y CEC Manager; sin orden de identificación publicada | Solo declarado |
| BricoHams Satellite/APRS | Repositorio no accesible | Pendiente |

Modos: las sondas cubren el firmware en marcha (modo normal). El cargador (bootloader) y la imagen lectora de Ferrite tienen su propio protocolo en `ferrite-backup.js` y no se sondean aquí.

## 4. Operaciones BricoHams y reglas de activación

| Operación | Nombre | Plataforma | Firmwares | Escribe | Evidencia |
|---|---|---|---|---|---|
| `ferrite-copia-datos` | Copia de datos por Link (sin calibración) | web | Ferrite | nada | Radio real PASS 2026-12-06 (Ferrite v0.9.10 TX, COM9, solo lectura) |
| `ferrite-link` | Link Ferrite: canales, APRS, remoto, foxhunt | web, android | Ferrite | memoria | Pruebas unitarias y simulador; radio real pendiente |
| `ferrite-paquetes` | Paquetes de apps Ferrite (FPKG) | web, android | Ferrite | memoria | Pruebas unitarias; radio real pendiente |
| `ferrite-copia-completa` | Copia completa con calibración (lector + reinstalar Ferrite) | web | Ferrite oficial | firmware | Simulador PASS; radio real NOT RUN |
| `pocketfox-info` | Estado de PocketFox (orden `info`) | web | PocketFox | nada | Simulador PASS; radio real NOT RUN |
| `cps-lectura` | Lectura CPS de canales y ajustes | android | OEM, Erkanz | nada | Radio real 2026-11-11 (RADTEL-RT950-PRO.md); versión OEM no registrada |
| `cps-escritura` | Escritura CPS por sectores 0x0000-0x6FFF | android | OEM, Erkanz | memoria | Radio real 2026-11-11 (RADTEL-RT950-PRO.md); versión OEM no registrada |

Reglas (`operationsFor`):

1. Radio desconocida, o firmware solo declarado sin ninguna respuesta: ninguna operación.
2. Lecturas: el firmware debe estar entre los candidatos detectados.
3. Escrituras: un único firmware, confirmado por la radio, o declarado por el usuario y compatible con la respuesta (OEM o Erkanz ante la respuesta CPS). Una declaración contraria a lo detectado se ignora y se avisa.
4. Ferrite: protocolo Link 1 y modelo RT-950 Pro (id 1); si no, todo bloqueado. Las operaciones que escriben firmware solo con compilaciones oficiales y sin órdenes de banco. BricoHams Ferrite (no oficial) puede usar el Link y la copia de datos, nunca la copia completa con reinstalación desde una publicación de Ferrite.
5. Hertzz58 declarado: ninguna operación CPS (su mapa de memoria no está validado frente al OEM).
6. Cada escritura sigue exigiendo el respaldo verificado y la confirmación de su propia pantalla.

## 5. Validación

| Prueba | Estado | Entorno |
|---|---|---|
| `node --test tests/rt950-firmware-id.test.cjs` (Ferrite, XL, no oficial, PocketFox, CPS, silencio, inventario, documento) | PASS | Simuladores en Node 22, contenedor en la nube |
| Identificación sobre radio real con Ferrite | NOT RUN (el HELLO ya se validó el 2026-12-06 con otra herramienta) | — |
| Identificación sobre radio real con OEM, Erkanz, PocketFox, nicFW, SPARK, BARA, CEC | NOT RUN | Sin firmware instalado ni autorización para flashear |
| Efecto de las sondas 1-2 sobre el OEM (bytes que no espera) | NOT RUN | Inferencia: el CPS de serie solo reacciona a `PROGRAMBT9000U` |
| RadiCodex Android: misma clasificación | NOT RUN | Pendiente de portar a Kotlin |

## 6. Contradicciones nuevas

- **Versión del protocolo Link**: la página https://ferritefw.dev/dev/link-protocol/ describe un HELLO de protocolo 3 con un segundo byte de capacidades; el código de `main` (f4a1e85, 0.9.17) envía protocolo 1 y un solo byte. El clasificador acepta cualquier número de protocolo para reconocer Ferrite, pero bloquea las operaciones si no es 1. Lo resolvería una captura de HELLO de 0.9.16 en radio real.
- **Consola de nicFW950**: [FIRMWARE-Y-FLASHEO.md](FIRMWARE-Y-FLASHEO.md) §7 la describe como binaria con 0xAA; el README de nicFW950_BTLE_Console (5bd0f22) la describe como ASCII con CRLF.

## 7. Antes de probar firmwares alternativos

Conservar por radio una copia individual de la flash SPI completa con calibración (`.fbin` de Ferrite, o copia NAND de nicsure en OEM), el firmware original y la versión instalada. Ver [RECUPERACION-Y-RIESGOS.md](RECUPERACION-Y-RIESGOS.md). Instalar o flashear cualquier firmware, y cualquier prueba de transmisión, requiere autorización explícita del propietario.
