> **Sin verificar.** Esta tabla se reconstruyó tras la extracción y le falta al menos una fila del DM-1801 Pro. Úsala como lista de trabajo y confirma cada punto en la ficha de la radio y en su fuente.

# GAPS: datos que faltan o se contradicen en las fuentes de RadioFoundry (commit f28373b)

| radio | missing or contradictory fact | files involved |
|---|---|---|
| dm32 | Potencia: "1 / 5 W" (board.toml, radios.json) frente a "10/4/1 W" (radios.md) y "5 W VHF / 4 W UHF" (23-radios); niveles "not measured" | data/radios.json, boards/dm32/board.toml, docs/spec/radios.md, docs/user/23-radios.md |
| dm32 | Bandas: radios.json "136-174 / 400-480 MHz" frente a radios.md "TX 136–174 / 400–470, RX 400–480" | data/radios.json, docs/spec/radios.md |
| dm32 | RAM libre de RadioFoundry: 211,456 B y heap de 33 KB (config.mk, memory.ld, hardware-dm32.md) frente a 165,612 B (+27,868 RAM_LO) y heap de 40 KB (feature-matrix) | boards/dm32/config.mk, boards/dm32/memory.ld, docs/spec/hardware-dm32.md, docs/feature-matrix.md |
| dm32 | Flash de programa: hardware-dm32.md dice "GD25Q80 class, 1 MB"; radios.md dice "program flash size ?" y cita un fragmento de foro de 25Q16 (2 MB) | docs/spec/hardware-dm32.md, docs/spec/radios.md |
| dm32 | JEDEC de la flash de datos: hardware-dm32.md §16 dice que solo acepta 0x4018; §10 y board.toml aceptan C84018, 852018, EF4018 y 684018; Puya 852018 "unverified", Boya 684018 "measured" | docs/spec/hardware-dm32.md, boards/dm32/board.toml |
| dm32 | Mapa de la flash de datos con solapes: 0x180000-0x27EFFF frente a 0x278000-0x6DBFFF, y 0x6DC000-0xFFFFFF frente a los datos de RadioFoundry 0x700000-0xFFFFFF; el doc avisa de ello | docs/spec/hardware-dm32.md |
| dm32 | Estado de las herramientas de migración: "untested on a radio" (dm32-migration, bring-up) frente a instalación medida el 2026-10-26 y `stub_tested` true | docs/spec/dm32-migration.md, docs/testing/dm32-bringup.md, docs/spec/hardware-dm32.md, docs/user/23-radios.md, boards/dm32/board.toml |
| dm32 | Fix GPS exterior: abierto en feature-matrix, 23-radios y board.toml frente a un fix 3D "measured" el 2026-11-18 en el bring-up | docs/feature-matrix.md, docs/user/23-radios.md, boards/dm32/board.toml, docs/testing/dm32-bringup.md |
| dm32 | P25 y NXDN: "checked on air" (hardware-dm32 §17.3, notas de la matriz) frente a "not recorded" en la columna de la matriz | docs/spec/hardware-dm32.md, docs/feature-matrix.md |
| dm32 | Scan y dual watch: la matriz dice que no se comprueban en esta radio, mientras 23-radios y la lista config de radios.json los incluyen | docs/feature-matrix.md, docs/user/23-radios.md, data/radios.json |
| dm32 | Evidencia de las teclas del modo de actualización: "(unverified)" en hardware-dm32 §13.2 y radios.md, sin cualificador en board.toml, 23-radios y 19-moving | docs/spec/hardware-dm32.md, docs/spec/radios.md, boards/dm32/board.toml, docs/user/23-radios.md, docs/user/19-moving-from-stock-dm32.md |
| dm32 | Versiones originales: `stock_versions` lista "DM32.00.01.046", pero el doc del códec cita builds 01.01.046/01.02.046; radios.md dice firmware de fábrica 048/049 "(unverified)"; NRFB 050 no está en `stock_versions`; `flash.codec_version` es null; 23-radios solo cita 049 | boards/dm32/board.toml, data/radios.json, docs/spec/codec-dm32.md, docs/spec/radios.md, docs/user/23-radios.md |
| dm32 | `unsupported`: radios.json lista USB, USB_NETWORK y NAND_STORAGE; board.toml/config.mk `BOARD_UNSUPPORTED` solo NAND_STORAGE | data/radios.json, boards/dm32/config.mk, boards/dm32/board.toml |
| dm32 | AM de aviación y FM de radiodifusión: la matriz marca `am_rx`/`bcast_fm` "not recorded", la lista config de radios.json incluye AM_RX; el chip demodulador de AM es hipótesis "unverified" | docs/feature-matrix.md, data/radios.json, docs/spec/hardware-dm32.md |
| dm32 | LEDs: "pin map conflict" (§6.4) frente a "settled" (§16 punto 14); 0x20 verde y 0x21 rojo | docs/spec/hardware-dm32.md |
| dm32 | pins.h lista 0x4D como LCD DB6 y no mapea 0x4C/0x4E; hardware-dm32 §5 da DB5–DB7 en 0x4C–0x4E | boards/dm32/pins.h, docs/spec/hardware-dm32.md |
| dm32 | CPU CK803S "(unverified)" en radios.md frente a afirmación sin cualificador en hardware-dm32 §1; FD6818 y flash de datos 16 MB "(unverified)" en radios.md | docs/spec/radios.md, docs/spec/hardware-dm32.md |
| dm32 | Tiempo de borrado del cargador: 12,6 s medido, "hasta unos 15 s" en docs, 30 s de espera de la herramienta | docs/spec/hardware-dm32.md, docs/user/23-radios.md |
| dm32 | Motor de vibración: "reported online", pieza y pin no confirmados | boards/dm32/board.toml, docs/spec/hardware-dm32.md |
| dm32 | Base de la aplicación para el arranque ROM por serie: "unverified"; el protocolo de ROM no está documentado | docs/spec/hardware-dm32.md |
| dm32 | Función de los bits de polaridad DCS, canales >84, contactos >170 y zonas >28 del codeplug original sin leer; listas de escaneo y roaming no leídas | docs/spec/dm32-stock-codeplug.md |
| dm32 | Cabecera de licencia "Open25-DM32 Authors" en hardware-dm32.md frente a "The RadioFoundry Authors" en el resto | docs/spec/hardware-dm32.md |
| dm32 | `also` vacío en board.toml y radios.json: no hay nombres comerciales alternativos | boards/dm32/board.toml, data/radios.json |
| dm1701 | No existe docs/testing/dm1701-bringup.md; solo docs/testing/on-air-coverage.md cubre la DM-1701 | docs/testing/on-air-coverage.md |
| dm1701 | Contradicción de reloj: board.mk dice "8 MHz crystal"; hardware-dm1701.md §1.2 y §15.4 dicen HSE de 8 MHz en bypass, sin cristal | boards/dm1701/board.mk, docs/spec/hardware-dm1701.md |
| dm1701 | Contradicción de teclas laterales: §17 menciona una tecla "orange" superior; §20 (banco) dice que no hay tecla naranja y que son SK1, SK2 y SK3 | docs/spec/hardware-dm1701.md, docs/user/23-radios.md |
| dm1701 | Contradicción sobre la ubicación reservada al códec del usuario: la sección de gotchas (§18) describe una ubicación anterior; §1.4, memory.ld y board.toml otra | docs/spec/hardware-dm1701.md, boards/dm1701/memory.ld, boards/dm1701/board.toml |
| dm1701 | Potencia: radios.json y radios.md dicen "1 / 2 / 5 W"; 23-radios.md y §7.1 dan cinco niveles (100 mW a 5 W) en borrador, sin vatímetro | data/radios.json, docs/user/23-radios.md, docs/spec/hardware-dm1701.md |
| dm1701 | Banda UHF: radios.md registra un fragmento de búsqueda con 400-520 MHz frente a 400-480 MHz en la página de producto | docs/spec/radios.md |
| dm1701 | SFR autónomo: radios.json y 23-radios.md lo dan como abierto; la matriz marca `sfr` "pass (seed)" | data/radios.json, docs/user/23-radios.md, docs/feature-matrix.md |
| dm1701 | Dúplex dividido: la matriz da "pass (seed)"; 23-radios.md y on-air-coverage.md dicen que una pareja real no está probada | docs/feature-matrix.md, docs/user/23-radios.md, docs/testing/on-air-coverage.md |
| dm1701 | APRS: la matriz marca `aprs` y `aprs_rx` "not recorded"; 23-radios.md y hardware-dm1701.md §22 lo dan como verificado en aire | docs/feature-matrix.md, docs/user/23-radios.md, docs/spec/hardware-dm1701.md |
| dm1701 | Tamaños de imagen en feature-matrix.md son de la región antigua de 336 KB; la región actual es de 720 KB | docs/feature-matrix.md, boards/dm1701/memory.ld |
| dm1701 | Sin identificador de bootloader en cadena de versión; solo cadenas USB (0483:DF11, "AnyRoad Technology", serie "00000000010C") | boards/dm1701/board.toml, docs/spec/hardware-dm1701.md |
| dm1701 | radios.json deja nulos first_stage, stock_console, update_mode, read_rate y codec_version | data/radios.json |
| dm1701 | Sin página de migración ni de codeplug/CPS de fábrica específica de la DM-1701 (solo 23-radios.md, 02-installing.md y una mención en md380-migration.md) | docs/user/23-radios.md, docs/user/02-installing.md, docs/spec/md380-migration.md |
| dm1701 | board.toml no tiene tabla de pines propia; pins.h solo incluye el de la familia UV380 | boards/dm1701/pins.h, boards/uv380_family/pins.h |
| dm1701 | Stub STM32F4 con tested=false: protocolo 4 no ejecutado en una radio | boards/dm1701/board.toml, data/radios.json |
| dm1701 | RTC: sin batería de respaldo confirmada (VBAT "unverified"); reloj "unknown" | docs/spec/hardware-dm1701.md, boards/dm1701/board.toml, data/radios.json |
| dm1701 | Retevis RT84: tipo de LCD y clave DFU "as DM-1701 (unverified)"; sin pruebas propias en RT84 | docs/spec/hardware-dm1701.md |
| dm1701 | Posible APM32F407 en lugar del STM32F405: "unverified on a radio we have" | docs/spec/hardware-dm1701.md |
| dm1701 | GPS sin probar con módulo instalado ("Untested with a module on a DM-1701") | docs/spec/hardware-dm1701.md, docs/user/23-radios.md |
| dm1701 | Zona 0x011000-0x01AFFF de la SPI flash "never been checked on a used radio" | docs/spec/hardware-dm1701.md |
| dm1701 | Recepción más allá de las bandas nominales (134-136, 200-260, 480-520 MHz): solo dato de hoja de datos, "Not measured on the radio" | docs/spec/hardware-dm1701.md |
| dm1801pro | Contradicción: radios.md dice que "is not yet run on a bench" y deja chip RF, flash, controlador de pantalla y ruta de actualización como "?"; hardware-dm1801pro.md y board.toml los resuelven y fijan el primer arranque el 2026-10-15 | docs/spec/radios.md, docs/spec/hardware-dm1801pro.md, boards/dm1801pro/board.toml |
| dm1801pro | Potencia: radios.json y board.toml dan "L / M / H"; radios.md da "7 / 4 / 1 W" (listado del fabricante). Las fuentes no dicen a qué nivel corresponde cada vatio | data/radios.json, boards/dm1801pro/board.toml, docs/spec/radios.md |
| dm1801pro | Contradicción: el bring-up (§9, §11) dice que DMR se construye "without voice" y que se oye "Silence"; hardware-dm1801pro.md y radios.json dicen que la voz DMR funciona con el códec propio. codec-dm1801pro.md dice "Nothing here has run on a radio" | docs/testing/dm1801pro-bringup.md, docs/spec/hardware-dm1801pro.md, docs/spec/codec-dm1801pro.md, data/radios.json |
| dm1801pro | Contradicción: el bring-up §8 dice que el pin del motor de vibración es "inferred"; hardware §8/§3.1 y pins.h lo marcan "measured"/"checked on the radio". La matriz da `vibrate` "not recorded" | docs/testing/dm1801pro-bringup.md, docs/spec/hardware-dm1801pro.md, boards/dm1801pro/pins.h, docs/feature-matrix.md |
| dm1801pro | Dúplex dividido: radios.json y 23-radios.md dicen que cada mitad funciona "on air"; feature-matrix.md dice que la mitad receptora no está comprobada | data/radios.json, docs/user/23-radios.md, docs/feature-matrix.md |
| dm1801pro | Rango del cargador de arranque: hardware §2 dice flash 0x1000-0x4B00; memory.ld reserva 0x03000000..0x0300C000 | docs/spec/hardware-dm1801pro.md, boards/dm1801pro/memory.ld |
| dm1801pro | La matriz da `battery_save` "not recorded"; hardware §12 dice que el ahorro de batería de RX se comprobó en la radio | docs/feature-matrix.md, docs/spec/hardware-dm1801pro.md |
| dm1801pro | GPS: radios.json y config.mk dicen que no hay receptor GPS (dueño, 2026-10-22); hardware §1 lo marca "unverified" | data/radios.json, boards/dm1801pro/config.mk, docs/spec/hardware-dm1801pro.md |
| dm1801pro | Contradicción: 23-radios.md dice que el firmware original puede volver por el modo de actualización; hardware §6.2 dice que el archivo del fabricante no está disponible y que no se sabe si su actualizador acepta un archivo BF1801-V1 | docs/user/23-radios.md, docs/spec/hardware-dm1801pro.md |
| dm1801pro | Sin versiones de firmware original: `stock_versions` es [] en radios.json y board.toml | data/radios.json, boards/dm1801pro/board.toml |
| dm1801pro | Sin procedimiento confirmado para volver al firmware original | docs/user/23-radios.md, docs/spec/hardware-dm1801pro.md |
| dm1801pro | No se registra lo que muestra la radio en modo de actualización ("there is no sign") | boards/dm1801pro/board.toml |
| dm1801pro | Ninguna ruta de rfoundry ha flasheado una radio entera; el instalador web no se ha probado en una radio | docs/spec/hardware-dm1801pro.md, docs/user/23-radios.md, docs/testing/dm1801pro-bringup.md |
| dm1801pro | Sin página de migración, codeplug original ni CPS original para esta radio; qdmr "Not listed"; sin fila en la tabla "Codeplug files from the original firmware" | docs/user/23-radios.md, docs/spec/dm32-migration.md |
| dm1801pro | Mapa de RAM incompleto en el doc: el límite superior depende de la ventana del códec (direcciones omitidas por política) | boards/dm1801pro/memory.ld |
| dm1801pro | Controlador de pantalla ("Controller part unverified") y contraste sin identificar | docs/spec/hardware-dm1801pro.md |
| dm1801pro | Pines sin confirmar: PTB10 (entrada con interrupción, "?"), PTB16 (salida, función desconocida); PIN_BCAST_EN y PIN_MIC_PATH son "provisional" en pins.h | boards/dm1801pro/pins.h, docs/spec/hardware-dm1801pro.md |
| dm1801pro | Pines PTB2/PTB23 y strobes PTB18-PTB22: sin nivel de arranque indicado | docs/spec/hardware-dm1801pro.md |
| dm1801pro | Marcas del chip RF, del sintonizador FM, de la flash y del controlador de pantalla: radios.md dice "aren't identified yet"; hardware los nombra (RDA5807-class, GD25Q128/Puya, ST7567/UC1701) sin marcado leído | docs/spec/radios.md, docs/spec/hardware-dm1801pro.md |
| dm1801pro | Potencia en el aire sin vatímetro; niveles 0 y 1 son borradores (37 % y 65 % del bajo) | docs/spec/hardware-dm1801pro.md, docs/user/23-radios.md |
| dm1801pro | Ganancias de micrófono FM/DMR: valores provisionales de la DM-32UV (11 dB), sin medir | docs/spec/hardware-dm1801pro.md |
| dm1801pro | P25/NXDN: construidos, sin ejecutar en esta radio | docs/spec/hardware-dm1801pro.md |
| dm1801pro | Bring-up §9.1/§9.2 (Tier III): se listan pasos y resultados esperados, pero la fuente no dice cuáles se registraron en radio; matriz `dmr_trunk*` "not recorded" | docs/testing/dm1801pro-bringup.md, docs/feature-matrix.md |
| dm1801pro | Matriz: `aprs`, `aprs_rx`, `vox`, `am_rx`, `bcast_fm`, `cps_openfw` en "not recorded"; 23-radios.md dice que APRS enviar funciona | docs/feature-matrix.md, docs/user/23-radios.md |
| dm1801pro | Versiones de firmware aceptadas para el códec: no indicadas (no hay archivo del fabricante; el códec sale de una lectura de la flash de la radio del usuario) | boards/dm1801pro/board.toml, docs/spec/codec-dm1801pro.md, docs/user/23-radios.md |
| dm1801pro | Calibración: varios campos leídos al arrancar sin lector localizado (0x203-0x209) y qué controla el registro 0x40 sin determinar | docs/spec/hardware-dm1801pro.md |
| dm1801pro | La fuente no da una dirección máxima de flash de datos protegida distinta de 0xC9000; zona 0xC9000-0x6FFFFF no protegida por herramienta aunque board.mk la llama "factory data" | boards/dm1801pro/board.toml, boards/dm1801pro/board.mk, docs/spec/hardware-dm1801pro.md |
| db25d | No existe docs/testing/db25d-bringup.md (sin documento de bring-up) | docs/testing/db25d-bringup.md |
| db25d | No existe docs/spec/codec-db25d.md; el códec solo se describe en hardware-db25d.md §8 | docs/spec/codec-db25d.md, docs/spec/hardware-db25d.md |
| db25d | No existen páginas de migración desde firmware de fábrica ni de codeplug/CPS de fábrica para este equipo | docs/user/23-radios.md |
| db25d | Potencia: radios.json "up to 25 W" frente a radios.md "20 W or 5 W", guía "nominal 20 W" y FCC 19.7 W | data/radios.json, docs/spec/radios.md, docs/user/23-radios.md |
| db25d | Tamaño de la flash de programa: hardware-db25d.md §2 da 2 MB Boya; §10 y radios.md dicen parte/tamaño desconocidos ("larger than 1 MB", "part: ?"); feature-matrix cita 876 KB de espacio de código | docs/spec/hardware-db25d.md, docs/spec/radios.md, docs/feature-matrix.md |
| db25d | Teclado: guía de usuario dice posiciones "provisional" y teclas del micro "aren't decoded yet"; hardware-db25d.md §3.3-§3.4 las da como medidas y decodificadas | docs/user/23-radios.md, docs/spec/hardware-db25d.md |
| db25d | Tecla Menu/OK: guía de usuario y radios.md la citan; hardware-db25d.md §3.3 dice que no existe tecla Menu/OK separada | docs/user/23-radios.md, docs/spec/radios.md, docs/spec/hardware-db25d.md |
| db25d | SFR: guía de usuario "no single frequency repeater" y feature-matrix lo lista como "Left off"; config.mk y hardware-db25d.md lo dejan activado (CONFIG_SFR on) y medido en banco | docs/user/23-radios.md, docs/feature-matrix.md, boards/db25d/config.mk, docs/spec/hardware-db25d.md |
| db25d | radios.md dice "bring-up started ... nothing run on a radio yet" y "Still to do: TX, DMR..."; hardware-db25d.md §9 y radios.json indican FM/DMR TX/RX funcionando | docs/spec/radios.md, docs/spec/hardware-db25d.md, data/radios.json |
| db25d | Cifras de RAM distintas: config.mk "216,576 B below the codec window"; feature-matrix 165,424 B principal + 52,912 B RAM_LO | boards/db25d/config.mk, docs/feature-matrix.md |
| db25d | Rangos del stub con DMR distintos entre board.mk/config.mk y hardware-db25d.md §7 (direcciones omitidas por pertenecer a la ventana del códec) | boards/db25d/board.mk, boards/db25d/config.mk, docs/spec/hardware-db25d.md |
| db25d | Compilación 020: stock_versions y codec la aceptan, pero la carga del stub desde firmware de fábrica 020 "not yet" ejecutada | boards/db25d/board.toml, docs/spec/hardware-db25d.md |
| db25d | Guía de usuario: copia no probada con firmware de fábrica anterior a 2025-01-21; hardware §7.1 lista 2025-01-21 con carga medida y marca 2024-09-23/2024-05-09 como "Offered as a try", mientras board.toml dice codec stock_version "018 (2024-05-09 or later)" | docs/user/23-radios.md, docs/spec/hardware-db25d.md, boards/db25d/board.toml |
| db25d | Pantalla 1.77" (fabricante) frente a 2" de una reseña del RT73 ("unverified") | docs/spec/radios.md |
| db25d | Módulo GPS: modelo "?" en radios.md y "green daughter board (CC1157G)" en hardware-db25d.md, mismo código que el módulo de reducción de ruido AI en radios.md | docs/spec/radios.md, docs/spec/hardware-db25d.md |
| db25d | Duración de lectura del codeplug: guía "about 20 s"; hardware §9 lectura 63 s y escritura 76 s | docs/user/23-radios.md, docs/spec/hardware-db25d.md |
| db25d | Pines RF (UHF = PTB3/PTB4 "by analogy"), PIN_MIC_PATH y PIN_SPK_SOURCE marcados "INF"; sin confirmar | boards/db25d/pins.h, docs/spec/hardware-db25d.md |
| db25d | Id del cargador solo como cadena de banner "Read_2M_V1.08B" truncada, sin id formal de bootloader; RTC con respaldo "unknown" | docs/spec/hardware-db25d.md, boards/db25d/board.toml |
| db25d | Ajustes tras apagado: hardware §9 dice que la frecuencia sobrevivió a un reinicio de chip; feature-matrix dice "settings kept across power off not confirmed" | docs/spec/hardware-db25d.md, docs/feature-matrix.md |
| db25d | Mantenimiento de bloque de reserva NAND: board.toml cita §6.6 y hardware-db25d.md §6 cita §6.5/§6.6 (referencias distintas) | boards/db25d/board.toml, docs/spec/hardware-db25d.md |
| db25d | "stub tested" es false en board.toml/radios.json pero hardware §7 indica carga del stub medida en equipo con 018 | boards/db25d/board.toml, data/radios.json, docs/spec/hardware-db25d.md |
| md380 | DCS contradictorio: radios.json, 23-radios.md y feature-matrix dicen "DCS no comprobado"; hardware-md380 §6.4 dice RX funciona y TX sale invertido (2026-11-02) | data/radios.json, docs/user/23-radios.md, docs/feature-matrix.md, docs/spec/hardware-md380.md |
| md380 | Códec: radios.md dice "untested on a radio"; hardware-md380 §4.10 y bring-up dicen voz clara con D002.032 (2026-10-19); con D35.14/S35.14 "untested" | docs/spec/radios.md, docs/spec/hardware-md380.md, docs/testing/md380-bringup.md, docs/spec/codec-md380.md |
| md380 | Controlador de pantalla: radios.md "HX8302A (unverified)" y 23-radios "unconfirmed" vs detección GC9xxx/ST7735 (ID 00 91 02 medido) en hardware-md380 §7 | docs/spec/radios.md, docs/user/23-radios.md, docs/spec/hardware-md380.md |
| md380 | Interruptor de encendido: 23-radios "believed to switch the supply directly" vs hardware-md380 §10.1 (latch POW_C; el interruptor solo corta el sensado de batería, medido) | docs/user/23-radios.md, docs/spec/hardware-md380.md |
| md380 | Banda de respaldo de calibración UHF 400.0-470.0 MHz vs banda declarada 400-480 MHz | docs/spec/hardware-md380.md, data/radios.json, boards/md380/board.toml |
| md380 | config.mk habla de una región de 464 KB casi llena; memory.ld y feature-matrix dan 848 KB (sectores 3-10) | boards/md380/config.mk, boards/md380/memory.ld, docs/feature-matrix.md |
| md380 | LANG_ZH: radios.json y config.mk lo marcan unsupported; bring-up dice que ya no lo es (compila en ci, sin probar en radio) | data/radios.json, boards/md380/config.mk, docs/testing/md380-bringup.md, docs/feature-matrix.md |
| md380 | Id de perfil de códec: bring-up y hardware/codec docs usan identificadores distintos | docs/testing/md380-bringup.md, docs/spec/hardware-md380.md, docs/spec/codec-md380.md |
| md380 | Versiones de stock: radios.json lista 3 (D002.032, D35.14, S35.14); board.toml y codec-md380 admiten ~24 más; nombres distintos (D002.032 vs D2.32) | data/radios.json, boards/md380/board.toml, docs/spec/codec-md380.md, docs/user/18-moving-from-stock-md380.md |
| md380 | Migración: md380-migration.md dice todo lo que habla con el radio está sin probar; bring-up registra prueba del instalador web en radio UHF (2026-10-27) | docs/spec/md380-migration.md, docs/testing/md380-bringup.md |
| md380 | Zonas/listas del stock: 18-moving "up to 250 zonas" vs md380-migration "250 zonas de 16 canales"; capacidad de contactos de stock solo en migration | docs/user/18-moving-from-stock-md380.md, docs/spec/md380-migration.md |
| md380 | Tabla de pines: casi todo "(unverified)", esquema fuente con errores; PA0 vs LED TX sin resolver | boards/md380/pins.h, docs/spec/hardware-md380.md |
| md380 | Entrada al cargador (PTT + SK1) "unverified on a radio"; board.toml no da id de cargador más allá del USB 0483:DF11 | boards/md380/board.toml, docs/spec/hardware-md380.md |
| md380 | No hay valor de potencia medido en niveles intermedios (100 mW, 500 mW, 2.5 W); solo 1 W y 5 W de calibración | docs/spec/hardware-md380.md, docs/user/23-radios.md |
| md380 | Tipo de RTC "unknown"; cristal LSE asumido; sin respaldo de batería conocido | boards/md380/board.toml, docs/spec/hardware-md380.md |
| md380 | Evidencia de funciones en feature-matrix es mayormente "pass (seed)" o "not recorded"; no hay registros de pruebas fechados salvo textos de bring-up | docs/feature-matrix.md, docs/testing/md380-bringup.md |
| md380 | Stub STM32F4 "tested = false" | boards/md380/board.toml, data/radios.json |
| mduv380 | Contradicción de estado: board.toml, radios.json, 23-radios (tabla) y mduv380-bringup (Status) dicen "supported" / "run on radios by community testers"; hardware-mduv380 ("nothing in this file has been run"), codec-mduv380, 23-radios (sección MD-UV380) y mduv380-bringup (sección Chinese image) dicen que nada se ha ejecutado en una radio | boards/mduv380/board.toml, data/radios.json, docs/spec/hardware-mduv380.md, docs/spec/codec-mduv380.md, docs/testing/mduv380-bringup.md, docs/user/23-radios.md |
| mduv380 | La matriz de funciones marca todo lo de MD-UV380 como "not recorded" (ningún "pass"); además falta la fila MD-UV380 en la tabla de límites conocidos | docs/feature-matrix.md |
| mduv380 | Versiones stock: board.toml/radios.json listan 41 entradas; 23-radios solo acepta 18.11, 18.16, 19.06, 19.26, 19.74, 219.60 o 219.74 | boards/mduv380/board.toml, data/radios.json, docs/user/23-radios.md |
| mduv380 | Marcador de 10 W (byte 0x1C = 0xF4 del registro de seguridad 3): hardware-dm1701 lo da como identificador del Plus 10 W ("seen, not used"); hardware-mduv380 lo da como sin confirmar y visto en una radio de 5 W (#773) | docs/spec/hardware-dm1701.md, docs/spec/hardware-mduv380.md, docs/testing/mduv380-bringup.md |
| mduv380 | Teclas de bootloader: el dibujo pone SK1 bajo PTT y los pasos dicen la tecla "encima" (issue #203); hardware-mduv380 lo marca "unverified" | boards/mduv380/board.toml, docs/spec/hardware-mduv380.md |
| mduv380 | radios.json: update_mode es null y bootloader_hold es [] aunque flash.bootloader describe PTT + SK1; no hay id de bootloader | data/radios.json, docs/spec/hardware-mduv380.md |
| mduv380 | Controlador de pantalla: radios.md dice "HX8302A (unverified)"; hardware-mduv380 lo trata como familia ST7735 de la DM-1701 y board.mk usa el driver st7735 | docs/spec/radios.md, docs/spec/hardware-mduv380.md, boards/mduv380/board.mk |
| mduv380 | Potencia: board.toml/radios.json "1 / 2 / 5 W (Plus: 10 W)" frente a nueve niveles de 50 mW a 5 W en 23-radios; potencia medida "unverified" | boards/mduv380/board.toml, data/radios.json, docs/user/23-radios.md, docs/spec/hardware-mduv380.md |
| mduv380 | Teclado: hardware-mduv380 describe escaneo activo bajo y hardware-dm1701 §10.1 filas altas con columnas pull-down | docs/spec/hardware-mduv380.md, docs/spec/hardware-dm1701.md |
| mduv380 | No hay tabla de pines propia (solo la de la familia UV380 en uv380_family/pins.h) | boards/mduv380/pins.h, boards/uv380_family/pins.h |
| mduv380 | El mapa de la flash interna y de la flash SPI se hereda de hardware-dm1701 (radios.md marca el inicio de aplicación 0x0800C000 y bootloader de 48 KB como "unverified") | docs/spec/hardware-dm1701.md, docs/spec/radios.md, boards/mduv380/memory.ld |
| mduv380 | No hay página de migración desde firmware stock, ni vuelta a stock, ni fila MD-UV380 en las tablas de 23-radios; el `.rdt` UV380 se reporta como no soportado | docs/user/23-radios.md, docs/spec/codeplug-stock-tyt.md |
| mduv380 | Límites de conversión de codeplug (zonas, listas) para esta radio: no confirmados | docs/spec/codeplug-stock-tyt.md |
| mduv380 | Stub STM32F4: `tested = false`; protocolo 4 no ejecutado en una radio | boards/mduv380/board.toml, data/radios.json |
| mduv380 | Incógnitas abiertas: orden SK1/SK2, dirección del codificador, divisor de batería 40.3, rangos de volumen, tipo de panel (MADCTL/RGB-BGR, tipo 2), ganancia AF DMR del AT1846S, factores k de potencia, VID/PID de la aplicación, PB1/PB2, PWM PC8 | docs/spec/hardware-mduv380.md, docs/testing/mduv380-bringup.md |
| mduv380 | GPS (JS-H210, PA10/PA9, 9600 baudios) y existencia del footprint: "unverified"; sin fix verificado | docs/spec/hardware-mduv380.md, docs/spec/radios.md |
| mduv380 | Sin byte de modelo para distinguir MD-UV380, RT3S y MD-UV390, ni 5 W de 10 W de forma fiable | docs/spec/hardware-mduv380.md, docs/user/23-radios.md |
| mduv380 | RTC: board.toml/radios.json "unknown"; sin alimentación de respaldo conocida | boards/mduv380/board.toml, data/radios.json |
| mduv380 | El códec solo se verificó en emulador de host ("measured"); voz DMR en aire no probada | docs/spec/codec-mduv380.md, docs/spec/hardware-mduv380.md, docs/testing/mduv380-bringup.md |
| mduv380 | `cpu_arch` Cortex-M4F solo figura en radios.md ("unverified"); board.toml no da arquitectura | docs/spec/radios.md, boards/mduv380/board.toml |
| md9600 | Estado contradictorio: radios.json/board.toml "supported"/"stable"; user/23-radios.md "In testing"; hardware-md9600.md (2026-10-20) "nothing in this file has been checked on a radio" frente a bring-up (2026-11-02) con comprobaciones | data/radios.json, boards/md9600/board.toml, docs/user/23-radios.md, docs/spec/hardware-md9600.md, docs/testing/md9600-bringup.md |
| md9600 | 23-radios.md "What the MD-9600 lacks today" (sin TX, CTCSS/DCS, hotspot, APRS) contradice radios.json "support" y el bring-up | docs/user/23-radios.md, data/radios.json, docs/testing/md9600-bringup.md |
| md9600 | Bring-up: "Transmit stays off until the power levels are checked" frente a radios.json/board.toml: todos los niveles comprobados con vatímetro | docs/testing/md9600-bringup.md, data/radios.json, boards/md9600/board.toml |
| md9600 | Sectores de la aplicación: hardware §14.4 dice que el stub escribe 3-8; memory.ld y §19.2 dan 3-9 | docs/spec/hardware-md9600.md, boards/md9600/memory.ld |
| md9600 | §14.4 "every row is unverified" frente a board.toml flash.stub tested = true (escrituras comprobadas en V1-V3, 2026-11-05) | docs/spec/hardware-md9600.md, boards/md9600/board.toml, data/radios.json |
| md9600 | Contraste LCD: §7.2 electronic volume 0x12 (18) frente a bring-up "electronic volume 0x28" | docs/spec/hardware-md9600.md, docs/testing/md9600-bringup.md |
| md9600 | Marca de standby: §10.2 palabra 0 de SRAM de respaldo frente a §19.1 registro de respaldo RTC 18 | docs/spec/hardware-md9600.md |
| md9600 | AF_SW (PB6): §2.2 GPIO sin temporizador frente a §6.1 PWM desde TIM4 | docs/spec/hardware-md9600.md |
| md9600 | PC3 discriminador: §2.3/§3 dicen ADC2; §19.9 dice ADC3 | docs/spec/hardware-md9600.md |
| md9600 | pins.h dice que nada se ha comprobado en un equipo; hardware §19.4 marca PC7/PC8 "checked" y el bring-up confirma teclas, pantalla y flash | boards/md9600/pins.h, docs/spec/hardware-md9600.md, docs/testing/md9600-bringup.md |
| md9600 | Versiones 03.28, 03.29, 04.03: radios.json las incluye en "V1-V3" pero codec-md9600.md dice "older (board not known)"; 126.61 se lista como V5 "user-supplied" | data/radios.json, docs/spec/codec-md9600.md, docs/spec/hardware-md9600.md |
| md9600 | Pieza de flash SPI: la doc cita JEDEC 0x4018 (25Q128) pero board.toml [hil] dice que ningún equipo ha confirmado la pieza | boards/md9600/board.toml, docs/spec/hardware-md9600.md |
| md9600 | Listas "unsupported" distintas: radios.json incluye FONT_BIG (y no SFR); config.mk no lista FONT_BIG; SFR figura "unsupported" solo en board.toml [features] | data/radios.json, boards/md9600/config.mk, boards/md9600/board.toml |
| md9600 | Potencia: radios.json/board.toml "up to 50 W" frente a nominal 50 W VHF / 45 W UHF y a las etiquetas de fábrica 5/10/25/40 W, declaradas erróneas | data/radios.json, boards/md9600/board.toml, docs/spec/hardware-md9600.md, docs/user/23-radios.md |
| md9600 | No se declara arquitectura de CPU (solo "STM32F405VGT6") | docs/spec/hardware-md9600.md, boards/md9600/board.mk |
| md9600 | Sin identificador de cargador (solo la cadena DFU de layout y USB 0483:DF11) | boards/md9600/board.toml, docs/spec/hardware-md9600.md |
| md9600 | Sin lista flash.protect en board.toml ni radios.json (protect: []); las regiones protegidas salen solo de la prosa de hardware §1.3/§19.5 y sin direcciones para los registros de seguridad | boards/md9600/board.toml, data/radios.json, docs/spec/hardware-md9600.md |
| md9600 | Sin procedimiento explícito para volver al firmware original; board.toml backup.stock = "none" sin explicar | boards/md9600/board.toml, data/radios.json, docs/spec/hardware-md9600.md |
| md9600 | Sin página de migración ni de codeplug TYT específica para este equipo; el CPS de TYT no está soportado | docs/spec/hardware-md9600.md, docs/user/23-radios.md |
| md9600 | Bandas "(unverified)" en hardware; board.toml/radios.json no dan nivel de evidencia de bandas ni de potencia | docs/spec/hardware-md9600.md, boards/md9600/board.toml |
| md9600 | GPS: sin módulo en el equipo de pruebas, matriz `gps` "not recorded"; hardware §16 dice que modelos GPS "reported working" con la build V5, sin fuente | docs/testing/md9600-bringup.md, docs/feature-matrix.md, docs/spec/hardware-md9600.md |
| md9600 | feature-matrix no tiene fila "Known limits" para MD-9600 | docs/feature-matrix.md |
| rt10 | No existe docs/testing/rt10-bringup.md; el estado de puesta en marcha está solo en hardware-rt10.md §9 | docs/spec/hardware-rt10.md |
| rt10 | No existe docs/spec/codec-rt10.md; el códec solo se describe en hardware-rt10.md §8 | docs/spec/hardware-rt10.md |
| rt10 | No hay páginas de migración ni de codeplug/CPS de fábrica para el RT10 | docs/user/23-radios.md, docs/spec/radios.md |
| rt10 | Sin versiones de firmware original (`stock_versions` vacío); solo "V1.1.2" como nombre de compilación de la imagen leída | boards/rt10/board.toml, data/radios.json, docs/spec/hardware-rt10.md |
| rt10 | Sin identificador de bootloader (no hay cargador del fabricante); `update_mode`, `first_stage` y `codec_version` son null en radios.json | boards/rt10/board.toml, data/radios.json |
| rt10 | Potencia en vatios no indicada, solo "L / H"; escala de batería "?" | boards/rt10/board.toml, docs/spec/hardware-rt10.md |
| rt10 | Contradicción APRS: hardware-rt10.md §7.2 dice "Measured on air" y recepción no medida; §9 dice "written", sin medir desviación ni decodificación en el aire | docs/spec/hardware-rt10.md |
| rt10 | Contradicción altavoz: 23-radios dice que la voz DMR al altavoz "isn't checked yet"; hardware-rt10.md §9 dice "listened to" sin siseo en DMR | docs/user/23-radios.md, docs/spec/hardware-rt10.md |
| rt10 | radios.json lista USB y USB_NETWORK como no soportados; config.mk no los lista en BOARD_UNSUPPORTED | data/radios.json, boards/rt10/config.mk |
| rt10 | `protect` en decimal en radios.json (2088960/2097152) y en hexadecimal en board.toml (0x1FE000/0x200000): mismo valor, formato distinto | data/radios.json, boards/rt10/board.toml |
| rt10 | radios.json `codeplug` base 1114112, end 1835008 no indica qué región es; board.mk da dos bases (0x110000 y 0x130000) sin rango final | data/radios.json, boards/rt10/board.mk |
| rt10 | Stub de arranque con `tested = false`: la ruta de instalación no está probada según board.toml | boards/rt10/board.toml, data/radios.json |
| rt10 | Mapa de RAM incompleto en el doc: la reserva de SRAM del módem y la ventana del códec se omiten por política | boards/rt10/memory.ld |
| rt10 | Las filas de feature-matrix.md para el RT10 ("partial, needs re-run", etc.) no coinciden en grado con hardware-rt10.md §9 ("measured on air"); sin fecha ni registro enlazado | docs/feature-matrix.md, docs/spec/hardware-rt10.md |
| anytone | Estado: radios.json "planned" dice "in_progress" (PR #291) y hardware-anytone.md dice "RadioFoundry has no Anytone board"; se usó "in-development" | data/radios.json, docs/spec/hardware-anytone.md, docs/spec/radios.md |
| anytone | Contradicción: radios.md dice cifrado/firma "not documented, images not examined (unverified)"; hardware-anytone.md §3 dice que las imágenes examinadas no tienen cifrado ni firma | docs/spec/radios.md, docs/spec/hardware-anytone.md |
| anytone | Discrepancia MCU: radios.md da GD32F303VGT6 para la familia y VET6 solo en 868 tempranas; hardware-anytone.md distingue VET6 (V1 y V2 tempranas) / VGT6 (V2 tardías) en el 868 y VGT6 en la 878; MCU de la 878UVII "not found" | docs/spec/radios.md, docs/spec/hardware-anytone.md |
| anytone | Soporte de la 578: user/23-radios.md dice que no hay placa ni soporte; radios.json la lista "in_progress" (PR #291) | docs/user/23-radios.md, data/radios.json |
| anytone | backlight-curve.md contiene mediciones del AT-D878UV (panel "variant 1"), lo que contrasta con "no hay placa Anytone"; la pantalla de la 878 es "unverified" en hardware-anytone.md | docs/testing/backlight-curve.md, docs/spec/hardware-anytone.md |
| anytone | No hay mapa de pines de 878, 578 ni AT32F43x (§6 punto 3, 9); el del 868 es "unverified" | docs/spec/hardware-anytone.md |
| anytone | Bandas de frecuencia y potencia de salida no declaradas (solo tablas de calibración 136–174 y 400–480 MHz) | docs/spec/hardware-anytone.md, docs/spec/radios.md |
| anytone | No se declara arquitectura de CPU (solo "Cortex-M image") | docs/spec/hardware-anytone.md |
| anytone | No hay id del bootloader (solo rango de flash 0x08000000–0x08003FFF) | docs/spec/hardware-anytone.md |
| anytone | No hay procedimiento de vuelta a stock ni requisitos de copia de seguridad (solo que la actualización borra el codeplug) | docs/spec/hardware-anytone.md |
| anytone | No existen board.toml, memory.ld, boards/anytone, codec-anytone.md, anytone-bringup.md ni páginas de migración/codeplug/CPS de stock; no hay mapa de RAM ni flash.protect | docs/spec/hardware-anytone.md, docs/spec/radios.md |
| anytone | feature-matrix.md no tiene columna Anytone: no hay niveles de evidencia por función | docs/feature-matrix.md |
| anytone | Versiones de stock aceptadas para voz DMR no indicadas (no hay página de códec); el bloque de arranque Sicomm debe venir de la radio del usuario | docs/spec/hardware-anytone.md |
| anytone | radios.md dice "SWD with no read-out protection on documented units (unverified)"; §6 punto 8 dice que la protección en producción actual está abierta | docs/spec/radios.md, docs/spec/hardware-anytone.md |
| anytone | Numeración de §6 desordenada (10 antes de 8 y 9) en la fuente; afecta a las citas | docs/spec/hardware-anytone.md |
| gd88 | No hay `boards/gd88` (board.toml, pins.h, memory.ld, etc.): sin tabla de pines, mapa de flash/RAM ni regiones protegidas | boards/gd88 (ausente), docs/spec/hardware-gd88.md |
| gd88 | No existen codec-gd88.md, gd88-bringup.md ni página de migración/codeplug stock del GD-88 | docs/spec/hardware-gd88.md, docs/user/23-radios.md |
| gd88 | Sin ID de bootloader ni versiones de firmware stock (solo prefijo de B "B49C" citado vía notas de versión en radios.md) | docs/spec/hardware-gd88.md, docs/spec/radios.md |
| gd88 | Sin requisitos de copia de seguridad ni procedimiento de vuelta a stock | docs/spec/hardware-gd88.md |
| gd88 | Contradicción: hardware-gd88.md describe dos HR_C7000 (A y B); radios.md dice "No public source confirms two HR_C7000 chips" y radios.json/23-radios.md dicen "chip count not confirmed yet" | docs/spec/hardware-gd88.md, docs/spec/radios.md, data/radios.json, docs/user/23-radios.md |
| gd88 | Contradicción: hardware-gd88.md dice que RadioFoundry no tiene placa GD-88; debuglink.md, rx2-link.md y radio-features.md hablan de `board.rx2` del GD-88 y de RadioFoundry en ambos SoC | docs/spec/hardware-gd88.md, docs/spec/debuglink.md, docs/spec/rx2-link.md, docs/spec/radio-features.md |
| gd88 | Contradicción: radios.md "Radioddity updater over K-plug cable" vs hardware-gd88.md (cable USB-serie en jack K1, IAP por UART1 de A) | docs/spec/radios.md, docs/spec/hardware-gd88.md |
| gd88 | Estado: radios.json usa "in_progress" (PR #132); se registra como "in-development" | data/radios.json |
| gd88 | Chips RF no confirmados ("?"); fd6818 marcado "(GD-88 ?)" | docs/spec/radios.md |
| gd88 | Controlador de pantalla, tamaño de flash de programa y módulo GPS desconocidos ("?") | docs/spec/radios.md, docs/spec/hardware-gd88.md |
| gd88 | Nivel eléctrico del K1, cableado directo vs conmutador hacia B, chip convertidor del cable y destino de UART0 de A/B sin confirmar | docs/spec/hardware-gd88.md |
| gd88 | feature-matrix.md no tiene columna ni mención del GD-88: sin niveles de evidencia por función | docs/feature-matrix.md |
| gd88 | Sin direcciones de calibración/flags de fábrica ni regiones protegidas (solo se mencionan comandos de calibración de fábrica en B) | docs/spec/hardware-gd88.md |
