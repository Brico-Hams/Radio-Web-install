# Baofeng DM-1801 Pro

## Resumen

- **Estado:** "supported" (radios.json y board.toml; release "stable"). Primer arranque de RadioFoundry en una radio el 2026-10-15 (hardware-dm1801pro.md). Una página de resumen (radios.md) aún dice que la radio no se ha probado en banco: ver "Pendiente o sin confirmar".
- **También vendida como:** "Baofeng DM-1801" (campo `also`). radios.md aclara que el DM-1801 actual no es el DM-1801 v1 (familia GD-77, MK22 + HR_C6000), y que el DR-1801 es otra cosa.
- **Qué funciona** (según la fuente, "work on air"): FM con CTCSS/DCS, voz DMR con el códec propio de la radio, datos y texto DMR, hotspot, repetición en frecuencia única (SFR), servicios de red PPP y cada mitad de dúplex dividido por separado.
- **Qué está abierto:** transmisión en VHF y VOX (radios.json). Además, según otras páginas: recepción de APRS, banda aérea y radiodifusión FM sin comprobar en la radio, y un par real de radios en dúplex dividido sin probar.
- Enlace con el PC: UART0 del cable de programación; no hay USB ni GPS.
- La voz DMR necesita un códec que aporta el usuario a partir del firmware de su propia radio (ver Instalación).

## Hardware

| Elemento | Valor |
| --- | --- |
| SoC | HR_C7000 (CPU C-SKY CK803S + módem DMR); reloj de núcleo 168 MHz según hardware-dm1801pro.md §5.1 |
| Chip RF | FD6818 (bus serie de 3 hilos por software, variante `fd6818_variant_b`) |
| Flash de programa | 1 MB, XIP en 0x03000000 |
| Flash de datos | 16 MB en SPI0 (GD25Q128 o Puya PY25Q128HA; una radio dio JEDEC 852018, "Puya") |
| Pantalla | monocroma 128x64, estilo ST7567/UC1701, bus serie por software; controlador exacto "unverified" |
| Audio | amplificador con enable PTA16; ruta de altavoz FM/DMR descrita en la fuente |
| GPS | no tiene (radios.json: sin receptor ni sitio; hardware-dm1801pro.md lo marca "unverified") |
| Otros | sintonizador de FM de radiodifusión clase RDA5807 (I2C); acelerómetro SC7A20 (compatible LIS3DH; WHO_AM_I 0x11, "measured"); motor de vibración PTB24 ("measured"); RTC del SoC con cristal de 32.768 kHz y pila de respaldo de 3 V (inspección del dueño, 2026-10-22); controlador SD en el firmware sin uso, sin ranura encontrada ("unverified") |
| Bandas (TX) | 136-174 / 400-470 MHz |
| Bandas (solo RX) | banda aérea AM 108-136 MHz y FM radiodifusión 65-108 MHz (radios.md, listado del fabricante; en RadioFoundry "built in" pero sin comprobar en la radio) |
| Potencia | "L / M / H" (radios.json/board.toml); 7 / 4 / 1 W en radios.md (listado del fabricante) |
| Batería | 7.4 V 2200 mAh (radios.md, listado); 103 cuentas por voltio medidas en una radio ("measured") |
| Teclado | matriz 5x4 más PTT, SOS (tecla superior), SK1 y SK2 directas; sin codificador |
| Reparto VHF/UHF | 200 MHz |

Fuente: docs/spec/hardware-dm1801pro.md §1, §2, §5.1, §5.2, §6.1, §7, §8, §9; boards/dm1801pro/board.toml [hardware]; docs/spec/radios.md "Baofeng DM-1801 Pro and DM-1801 (current)".

## Mapa de memoria

| Memoria | Rango | Contenido |
| --- | --- | --- |
| Flash de programa (1 MB, XIP) | 0x03000000..0x0300C000 | cargador de arranque de Baofeng, "never written" |
| Flash de programa | desde 0x0300C000 (`APP_BASE`) | aplicación; imagen de actualización de como máximo 0xF4000 bytes; el cargador rechaza tamaños sobre 0xF4002 |
| Flash de programa | resto hasta el final del 1 MB | zona reservada a la ranura de códec del usuario (dirección omitida; nunca se enlaza) |
| SRAM (288 KB) | desde 0x00010000 | región de RadioFoundry; el extremo superior lo ocupa la ventana del códec (direcciones omitidas); una ventana de SRAM del módem queda reservada |
| Flash de datos (16 MB, SPI0) | 0x001000-0x0C8FFF | configuración, contactos, mensajes rápidos, emergencia, cifrado: sectores lógicos etiquetados en su último byte |
| Flash de datos | 0x0C9000-0x149FFF | mapas de fuentes ("unverified") |
| Flash de datos | 0x150000-0x175FFF | tabla de entradas de 8 bytes ("unverified") |
| Flash de datos | 0x201000-0x264FFF | avisos de voz RIFF/WAVE 8 kHz 16 bits mono |
| Flash de datos | 0x635000-0xFFFFFF | grabaciones de llamadas ("unverified") |
| Flash de datos | 0x700000 (`CODEPLUG_OPENFW_EEPROM_BASE`) | imagen del codeplug compatible con CPS de RadioFoundry; todo lo anterior es "factory data" |
| Flash de datos | 0x71B000-0x71DFFF | tres sectores de 4 KB de instantáneas de satélite, si está activado |
| Flash de datos | 0x71E000-0x71FFFF | rango de prueba de escritura del stub (8 KB) |
| Flash de datos | 0x720000 (`CODEPLUG_OPENFW_FLASH_BASE`) | imagen de 1 MB de flash de firmware abierto |
| Regiones protegidas | data 0x1000 a 0xC9000 (fin exclusivo) | calibración de fábrica: página de 4 KB etiquetada 2 del área de codeplug original |

Fuente: boards/dm1801pro/memory.ld; boards/dm1801pro/board.mk; boards/dm1801pro/board.toml [flash.protect] y [flash.stub]; docs/spec/hardware-dm1801pro.md §2, §6.1, §6.2; data/radios.json (codeplug, flash.protect).

## Pines

Índice = índice GPIO (0-31 PTA, 32-63 PTB, 64-95 PTC). La columna Arranque es el nivel que la radio impone al encender, si la fuente lo da.

| Índice | Pin | Función | Arranque |
| --- | --- | --- | --- |
| 0x07 / 0x08 | PTA7 / PTA8 | reloj / datos del FD6818 | alto |
| 0x0F | PTA15 | luz de fondo, alto = encendida (también salida PWM0) | bajo (unverified) |
| 0x10 | PTA16 | amplificador de audio, alto = encendido | bajo (measured) |
| 0x11 | PTA17 | enganche de alimentación, 1 = seguir encendida | alto (unverified) |
| 0x12 | PTA18 | CS de la flash de datos, bajo = seleccionada | alto |
| 0x19 / 0x1A | PTA25 / PTA26 | SDA / SCL del sintonizador FM | bajo |
| 0x1C | PTA28 | selección ruta RX, lado VHF | bajo |
| 0x1D | PTA29 | enable del sintonizador FM, bajo = encendido (provisional en pins.h) | alto (unverified) |
| 0x1E | PTA30 | CS del FD6818, bajo = seleccionado | alto |
| 0x1F | PTA31 | selección ruta TX, lado VHF | bajo |
| 0x20 / 0x21 | PTB0 / PTB1 | LED verde / rojo | bajo (measured) |
| 0x22 / 0x37 | PTB2 / PTB23 | SCL / SDA del acelerómetro | no confirmado en las fuentes |
| 0x23-0x26 | PTB3-PTB6 | entradas del teclado, bajo = tecla cerrada | entrada |
| 0x27 | PTB7 | selección ruta TX, lado UHF | bajo |
| 0x28 | PTB8 | selección ruta RX, lado UHF | bajo |
| 0x29 | PTB9 | interruptor del mando de encendido; el nivel al arrancar significa "encendida" | entrada (measured) |
| 0x2A (índice 42) | PTB10 | entrada con interrupción, función desconocida | entrada (?) |
| 0x2B | PTB11 | PTT, bajo = pulsado; también línea serie PC-a-radio del cable | entrada (measured) |
| 0x2C | PTB12 | SOS (tecla superior), bajo = pulsado | entrada (measured) |
| 0x2E | PTB14 | audio: alto = micrófono al ADC del códec del HR_C7000 (FM y DMR); "provisional" en pins.h | bajo (measured) |
| 0x2F | PTB15 | alto = audio del FD6818 al amplificador; bajo = códec del HR_C7000; en pins.h: 0 = audio, 1 = silenciado | bajo (measured) |
| 0x30 | PTB16 | salida, función desconocida; no es el amplificador | bajo |
| 0x32-0x36 | PTB18-PTB22 | strobes del teclado, bajo de uno en uno | no confirmado en las fuentes |
| 0x38 | PTB24 | motor de vibración, alto = encendido | bajo (measured) |
| 0x3A | PTB26 | SK1 (tecla lateral superior), bajo = pulsada | entrada (measured) |
| 0x3B | PTB27 | SK2 (tecla lateral inferior), bajo = pulsada | entrada (measured) |
| 0x42 | PTC2 | reset de la pantalla | alto (unverified) |
| 0x43 | PTC3 | CS de la pantalla | alto |
| 0x44 | PTC4 | reloj de la pantalla (reposo alto) | reposo alto |
| 0x46 | PTC6 | datos/comando, bajo = comando | bajo |
| 0x48 | PTC8 | datos de la pantalla, MSB primero | bajo |

Teclas: matriz de 5 strobes x 4 entradas (20 teclas: Menu, Back, cruceta, VFO/MR, A/B, 0-9, `*`, `#`) más PTT, SK1, SK2 y SOS. No se encontró el pin de la linterna ni USB. El enchufe del cable de programación silencia el altavoz interno por hardware ("measured").

Fuente: boards/dm1801pro/pins.h; docs/spec/hardware-dm1801pro.md §3.1, §9.1.

## Instalación y recuperación

- **Modo de actualización:** mantener PTT (PTB11) y SK1 (PTB26, tecla lateral superior) bajos al encender ("measured"). Pasos de la fuente: apagar y conectar el cable de programación; mantener PTT y SK1; encender sin soltar; soltar. Lo que muestra la pantalla en ese modo no está registrado.
- **Identificador del cargador:** `BF1801-V1` (el cargador lo devuelve a la orden `M`). Serie a 115200 8N1 por el cable de programación; protocolo XMODEM/YMODEM del cargador.
- **Versiones de firmware original:** `stock_versions` vacío; no confirmado en las fuentes. Tampoco hay archivo de actualización del fabricante disponible para esta radio.
- **Copias de seguridad:** antes de tocar nada, copiar la flash de programa (1 MB) y la de datos (16 MB, `spi_size` 0x1000000); en radios.json y board.toml, backup: stock "full", rfoundry "full". El cargador de arranque nunca se escribe y RadioFoundry no escribe la flash de datos por debajo de 0x700000, pero la copia es la única vía de vuelta ante un error.
- **Herramientas:** `tools/serial_loader.py --model dm1801pro IMAGE` por el cable (borrado de ~12.6 s "measured", ~13 s en el bring-up); `rfoundry flash IMAGE --board dm1801pro` elige ruta (stub o cargador). Ninguna ruta de rfoundry ha flasheado todavía una radio entera; `serial_loader.py` y `stub/stubtool.py` sí (unos diez flasheos el 2026-10-15). El instalador web usa este mismo modo ("Use Factory Update Mode"); sin probar desde la web en una radio.
- **Códec (voz DMR):** el modo de actualización borra toda el área de aplicación, incluida la ranura del códec. La voz DMR necesita un códec aportado por el usuario a partir de su propia radio (una lectura de la flash de programa de esa misma radio, o una copia guardada por el navegador); no hay archivo de firmware del fabricante para esta radio ni versiones aceptadas indicadas. Sin ese códec, DMR funciona sin voz. Si se pasa por el stub, solo se escriben los sectores de la imagen y la ranura se conserva.
- **Volver al firmware original:** 23-radios.md dice que el cargador original se conserva y que el firmware original puede volver por la misma vía; hardware-dm1801pro.md dice que el archivo del fabricante no está disponible y que no se sabe si su actualizador acepta un archivo `BF1801-V1` hecho con RadioFoundry (?). No hay procedimiento confirmado.
- La transmisión se rechaza si RadioFoundry no puede leer la calibración de fábrica.

Fuente: boards/dm1801pro/board.toml [flash], [flash.bootloader]; docs/spec/hardware-dm1801pro.md §6.2, §6.5, §10; docs/testing/dm1801pro-bringup.md §0; docs/user/23-radios.md "Baofeng DM-1801 Pro"; docs/spec/dm32-migration.md §1; docs/spec/codec-dm1801pro.md (solo el requisito de aportar el códec).

## Calibración y datos que no se deben tocar

- **No tocar:** flash de datos desde 0x1000 hasta 0xC9000 (fin exclusivo): área del codeplug original, que contiene la calibración de fábrica. La calibración es la página de 4 KB etiquetada 2 (último byte 0x02); puede ser cualquier página del área. En la radio examinada es la física 0x7C000. Página 0xFFF = etiqueta lógica 0x02.
- Hay copias sin ajustar (etiqueta 0) en 0x2000, 0x3000, 0xB000 y 0xF000 que la radio no lee.
- Todo lo que está por debajo de 0x700000 en la flash de datos es "factory data" (board.mk); RadioFoundry solo escribe desde 0x700000.
- El cargador de arranque de la flash de programa (0x03000000..0x0300C000) no se escribe nunca.
- Contenido de la página (todo en little endian): límites de banda UHF/VHF, tensión de batería baja y escala de batería, centro de TX, puntos de modulación, accionamiento del PA por nivel (L/M/H, UHF y VHF), filas de squelch, bytes de CTCSS/DCS, puntos de RX/TX (UHF 400.00-470.00 MHz, VHF 136.00-174.00 MHz) y umbrales de VOX ("unverified"). Varios campos se leen al arrancar sin lector localizado (?).
- Sin la calibración leída, la radio no transmite.

Fuente: boards/dm1801pro/board.toml [[flash.protect]] y [flash.stub]; boards/dm1801pro/board.mk; docs/spec/hardware-dm1801pro.md §6.4; docs/user/23-radios.md.

## Codeplug y migración

| Dato | Valor |
| --- | --- |
| Base del codeplug (radios.json) | 7340032 (= 0x700000, igual que `CODEPLUG_OPENFW_EEPROM_BASE`) |
| Fin del codeplug (radios.json) | 15728640 (= 0xF00000) |
| Imagen de flash de firmware abierto | 0x720000 |
| `tftp` | false |
| Nombres reconocidos | "DM-1801 Pro", "DM-1801Pro", "dm1801pro" |

- La imagen compatible con CPS vive en +0x700000 de la flash de datos de 16 MB; por debajo está todo "factory data".
- La radio se programa por el cable de programación. qdmr: "Not listed" (23-radios.md).
- En la tabla de "Codeplug files from the original firmware" de 23-radios.md no hay fila para esta radio; no existe página de migración ni de codeplug/CPS original específica (no confirmado en las fuentes). dm32-migration.md solo menciona que `serial_loader.py --model dm1801pro` usa el mismo flujo con otro ID.
- Listado del fabricante: 4000 canales, 250 zonas, 800 contactos más 50.000 por CSV; CPS V1.60 (radios.md).

Fuente: data/radios.json (codeplug); boards/dm1801pro/board.mk; docs/user/23-radios.md "Programming"; docs/spec/radios.md; docs/spec/dm32-migration.md §1.

## Funciones

Evidencia: "pass (seed)" = registro previo del tablero (feature-matrix.md); "measured" = comprobado en una radio con RadioFoundry; "on air" = frase de estado de radios.json; "unverified" = sin confirmar.

| Función | Estado | Nivel de evidencia |
| --- | --- | --- |
| FM recepción (squelch, monitor) | funciona | "pass (seed)"; audio sobre estación meteorológica (hardware-dm1801pro.md §12) |
| FM CTCSS/DCS | funciona | "work on air"; `subtone` "pass (seed)" |
| FM transmisión UHF | funciona | "measured" (hardware §5.5) |
| FM transmisión VHF | sin comprobar | abierto; "not checked" |
| Referencia de frecuencia (ref_trim) | funciona | "pass (seed)"; "measured" en banco SDR 2026-10-30 |
| Ahorro de batería de RX | comprobado según hardware §12 | `battery_save` "not recorded" en la matriz |
| Voz DMR | funciona; requiere códec del usuario | "work on air"; `dmr_voice` "pass (seed)" |
| Datos y SMS DMR | funciona | "work on air"; `dmr_data_rx`, `dmr_sms` "pass (seed)" |
| Hotspot (MMDVM) | funciona | "work on air"; `hotspot` "pass (seed)" |
| Repetición en frecuencia única (SFR) | funciona | "work on air"; `sfr` "pass (seed)"; las pérdidas entrantes/errores de bits se documentan en sfr.md |
| Dúplex dividido (cada mitad) | funciona por separado | "pass (seed)"; un par real de radios sin probar (una prueba mixta con DM-32UV RX: 29 de 31 llamadas en la ranura correcta) |
| PPP / servicios de red | funciona | "pass (seed)" (`net_ppp`, `net_tcp`, `dmr_ip_gateway`) |
| Debug link | funciona | "pass (seed)" |
| APRS envío (FM y DMR) | funciona según 23-radios.md | `aprs` "not recorded"; FM decodificado en banco SDR |
| APRS recepción | sin comprobar | "not checked"; `aprs_rx` "not recorded" |
| VOX | sin comprobar | "not checked"; `vox` "not recorded" |
| Banda aérea AM y radiodifusión FM | construidas, sin comprobar en la radio | "not checked"; `am_rx`, `bcast_fm` "not recorded" |
| Vibración | funciona | "measured"; `vibrate` "not recorded" |
| Acelerómetro | responde, 1 g en reposo | "measured" (solo página de diagnóstico) |
| P25 / NXDN | construido, sin ejecutar en esta radio | "untested" ("fits say untested") |
| Chino (LANG_ZH) | no disponible | "unsupported": falta una fuente CJK adecuada |
| GPS | no disponible | "unsupported" ("no GPS receiver", dueño 2026-10-22) |
| USB y red USB | no disponible | "unsupported": sin puerto de datos USB |
| Sonda de audio (AUDIO_PROBE) | no escrita | "not_written" |
| Ganancia de micrófono FM/DMR | valores provisionales de la DM-32UV (11 dB) | no medidos |
| Niveles de potencia L / M / H | calibración de fábrica; niveles 0 y 1 son borradores (37 % y 65 % del bajo) | sin vatímetro; "unverified" |

Fuente: docs/feature-matrix.md (tabla "Checked on each radio" y "Known limits"); data/radios.json (support, unsupported, not_written); docs/spec/hardware-dm1801pro.md §5, §6.4, §8, §10, §12; docs/user/23-radios.md.

## Pendiente o sin confirmar

- Transmisión VHF en el aire, desviaciones de tono (CTCSS/DCS/1750 Hz) en VHF y ráfaga DMR en VHF.
- Niveles de potencia en el aire: en banco SDR, L y M a solo 0.4 dB y H 4.4 dB sobre M; necesita vatímetro.
- Desviación FM a 12.5 kHz y niveles de ganancia de micrófono FM.
- VOX (si la PCM del micrófono lleva voz en recepción FM).
- Recepción de APRS, banda aérea, radiodifusión FM, par real de dúplex dividido.
- Controlador de pantalla y contraste; función de PTB10 y PTB16; qué controla el registro 0x40 y otros campos de calibración sin lector.
- Si el actualizador del fabricante acepta un archivo `BF1801-V1` generado por RadioFoundry (?). Versiones del firmware original: no confirmadas.
- Pérdidas entrantes de SFR (MMDVM) y el banco SDR no confirma las repeticiones durante la llamada.
- Contradicciones entre fuentes:
  - radios.md dice "the radio is not yet run on a bench", con chips, flash, pantalla y ruta de actualización como "?" y "Needs: key map, update path and codec's location"; hardware-dm1801pro.md y board.toml dan todo eso y fijan el primer arranque el 2026-10-15.
  - Potencia: radios.json/board.toml "L / M / H"; radios.md "7 / 4 / 1 W" (listado del fabricante).
  - dm1801pro-bringup.md §9 dice que DMR se construye "without voice" y que se oye "silence" (códec no alojado); hardware-dm1801pro.md y radios.json dicen que la voz DMR funciona con el códec propio. codec-dm1801pro.md dice "Nothing here has run on a radio".
  - dm1801pro-bringup.md §8 dice que el motor de vibración es inferido; hardware §8 y pins.h lo marcan "measured"/"checked on the radio".
  - Dúplex dividido: radios.json y 23-radios.md dicen que cada mitad funciona en el aire; feature-matrix.md dice que la mitad receptora no está comprobada.
  - Rango del cargador: hardware §2 lo sitúa en flash 0x1000-0x4B00; memory.ld reserva 0x03000000..0x0300C000.
  - Batería: matriz "not recorded" frente a "checked" en hardware §12 (`rx_sleep`).
  - GPS: radios.json lo da por inexistente; hardware §1 lo marca "unverified".
- No existe página de migración, codeplug original ni CPS original para esta radio (no confirmado en las fuentes).

## Fuentes

- boards/dm1801pro/board.toml
- boards/dm1801pro/board.mk
- boards/dm1801pro/config.mk
- boards/dm1801pro/pins.h
- boards/dm1801pro/memory.ld
- data/radios.json
- docs/spec/hardware-dm1801pro.md
- docs/spec/codec-dm1801pro.md
- docs/testing/dm1801pro-bringup.md
- docs/feature-matrix.md
- docs/spec/radios.md
- docs/user/23-radios.md
- docs/spec/dm32-migration.md
- docs/spec/sfr.md
- docs/testing/on-air-coverage.md

Basado en documentación de RadioFoundry (MIT), Copyright (c) 2026 The RadioFoundry Authors, commit f28373b. No probado por Brico-Hams salvo que se indique.
