# Radioddity DB25-D PRO

## Resumen

- **Estado en RadioFoundry:** "supported" (release "stable") para la variante DBB (la PRO, dos BK4819). Las tandas antiguas D64, D66 y D6T (FD6818, 2021-2023) ejecutan la misma imagen con nivel "testing": "untested on this hardware".
- **También vendido como:** Kydera CDR-300UV. Las fuentes mencionan además el Retevis RT73 como el mismo equipo, "unverified"; es el punto abierto citado en radios.json ("Open: the Retevis RT73"). Otras denominaciones del codeplug: "DB25-D", "DB25-D PRO", "db25d".
- **Tipo:** móvil (mobile), alimentado a 13,8 V, sin batería.
- **Funciona en el equipo (según la fuente):** FM y voz DMR en ambos sentidos, hotspot, VFO DMR, servicios de red por PPP, programación por cable y almacenamiento de ajustes. Transmisión FM y DMR medida en banco SDR ("measured"). Recepción DMR decodificada en el equipo del propietario.
- **Abierto:** "DMR audio from the speaker", fix de GPS y ajustes conservados tras apagar, sin confirmar en la tabla de límites; tandas FD6818 sin probar; split duplex no construido; APRS RX/iGate, USRP, VOX, radio FM de difusión (RDA5802N) sin escribir; transmisión P25/NXDN en el aire sin confirmar. Detalle en "Pendiente o sin confirmar".
- **Voz DMR:** necesita un códec aportado por el usuario a partir de su propio firmware de fábrica; no se distribuye ningún códec.

## Hardware

| Elemento | Dato |
|---|---|
| SoC | Un HR_C7000, marcado "HR_C7000 D56323MP1" (foto FCC); núcleo C-SKY CK803S |
| Placas (PRO) | Control "CDR300UV-MCU-BT-AI-TDA-1.0", pantalla "C7DR300UV-TFT-51M-FD-2.0", RX "C7DR300UV-RX-BT-AD-3.0", TX "C7DR300UV-TX-RD35-BT-AD-3.5" |
| Radiofrecuencia (PRO, DBB) | Superheterodino, FI 51.550 MHz; dos Beken BK4819: uno principal (RX/TX) y otro como oscilador local (LO) a f + 51.550 MHz; TCXO compartido |
| Radiofrecuencia (tandas antiguas) | D64: FD6818 + LO 0x7813; D66: FD6818 + LO FD6818; D6T: FD6818 + LO AT1141 (sin probar en equipo) |
| Identificación de variante | Las letras tras "909E." en la cadena de versión (por ejemplo 909E.DBB.EARSAB.020); la flash de programa solo guarda un marcador, no la tanda |
| Memoria de programa | Flash de programa 2 MB, Boya (JEDEC ID 68 40 15), sectores de 4 KB, XIP |
| Datos | NAND SPI Kioxia TC58CVG1S3HRAIJ, 2 Gbit, páginas de 2 KB, bloques de 128 KB |
| RAM | SRAM de 288 KB (0x10000-0x57FFF) más SRAM del módem |
| Pantalla | TFT en color 1.77", 160 × 128, controlador clase ST7735S, bus serie de 4 hilos (bit-bang o SPI2 según un strap en ADC 2); 16 colores por pantalla en RadioFoundry |
| Audio | Amplificador NXP TDA8542AT (2 × 1.5 W BTL); módulo "AI" de reducción de ruido ("CC1157G") entre el C7000 y los caminos de micro y altavoz (foto FCC); resto del audio por el códec del C7000 |
| GPS | Módulo integrado, UART2 9600 8N1 solo recepción; puerto SMA; modelo no confirmado en las fuentes (hardware-db25d.md lo llama "green daughter board (CC1157G)") |
| Otros | RDA5802N (radio FM de difusión, montado, sin glue escrito); RTC en I2C2 con respaldo por pila de botón (foto); Bluetooth: ninguno en el DB25-D según la página del producto |
| Bandas | 136-174 / 400-480 MHz |
| Potencia | "up to 25 W" (radios.json); "20 W or 5 W" (radios.md); 5 niveles en RadioFoundry (L--, L-, L, M, H), L y H de la calibración de fábrica; "nominal 20 W" (guía de usuario); la concesión FCC indica 19.7 W conducidos |
| Alimentación | 13.8 V fija, sin batería ni lectura de tensión |
| Reloj CPU | RadioFoundry reprograma la PLL a 168 MHz CPU / 84 MHz APB (opción DB25D_FULL_CLOCK=1, por defecto); el cargador la deja a 72 / 36 MHz |

Fuente: boards/db25d/board.toml [hardware]; boards/db25d/board.mk; data/radios.json (entrada db25d); docs/spec/hardware-db25d.md §1, §2, §2.1, §4.1, §5, §6; docs/spec/radios.md (sección Radioddity DB25-D / DB25-D PRO); docs/user/23-radios.md.

## Mapa de memoria

| Región | Rango / tamaño | Nota |
|---|---|---|
| Flash de programa (XIP) | base 0x03000000, 2 MB | Boya, sectores 4 KB |
| Cargador IAP del fabricante | 0x03000000-0x0300BFFF (48 KB, 36 KB usados) | Nunca se escribe |
| Primer stage de RadioFoundry | 0x0300C000-0x0300D000 (4 KB, BOOT_SIZE 0x1000) | APP_BASE 0x0300C000 |
| Aplicación RadioFoundry | desde 0x0300D000 | Imagen cruda sin cabecera, checksum ni cifrado |
| Hueco reservado para el códec del usuario | no se detalla aquí | Se fusiona en la máquina del usuario; la imagen sin DMR no lo usa |
| Calibración (copia en flash de programa) | 0x031FE000, sector de 4 KB (offset 0x1FE000-0x1FF000) | Protegida |
| SRAM | 0x10000-0x57FFF (288 KB) | La aplicación del fabricante usa 0x10000-0x525E0 |
| RAM de RadioFoundry (build DMR) | 216,576 B bajo la ventana reservada del códec | Cifra de config.mk; ver gaps por cifras distintas |
| RAM principal / RAM_LO (feature-matrix) | 165,424 B principal sobre la ventana + 52,912 B RAM_LO | Cifras de feature-matrix.md |
| RAM del stub universal | 0x30000-0x37978 (imagen 7,004 B, pila 4 KB) | Misma en todas las rutas |
| NAND (datos) | 2 Gbit: (2048+64) B × 64 páginas × 2048 bloques | Calibración en el bloque 20 (0x280000) |
| Datos de RadioFoundry en NAND | bloques físicos 1920-1951 (32 bloques, 4 MB) vía drivers/flash/nand_sectors | Mapa lógico abajo |

Mapa lógico de almacenamiento de RadioFoundry (608 sectores, 2.375 MB):

| Elemento | Dirección lógica | Tamaño |
|---|---|---|
| Codeplug open-firmware, parte EEPROM | 0x000000 | 64 KB |
| Anillo de ajustes | 0x011000 | 32 KB |
| Diario de sectores | 0x019000 | 4 KB |
| Codeplug open-firmware, parte flash | 0x020000 | 1 MB |
| Codeplug nativo | 0x120000 | 1 MB |
| Staging | 0x220000 | 256 KB |
| Calibración | ninguna (se lee del bloque 20 y de la flash de programa) | |

Regiones protegidas (flash.protect; ninguna herramienta las borra ni escribe; start/end como offsets en esa memoria, end exclusivo):

| Memoria | Inicio | Fin | Qué |
|---|---|---|---|
| progmem | 0x1FE000 | 0x1FF000 | Calibración de fábrica, copia en flash de programa |
| nand | 0x0 | 0x20000 | Tabla de bloques malos del firmware de fábrica (bloque físico 0); ubicación "inferred" del driver NAND común |
| nand | 0x280000 | 0x2E0000 | Calibración de fábrica, copia NAND (lógica 0x280000): bloques 20-22; remapeada por la tabla de bloques malos ("inferred") |
| nand | 0xF9C0000 | 0x10000000 | Reserva del firmware de fábrica: los 10 mejores bloques buenos; bloques 1998-2047 con hasta 40 malos |

Áreas NAND del firmware de fábrica (0x40000, 0x110000, 0x3C0000, 0x1100000, 0x2980000): "codeplug and databases, unverified".

Fuente: boards/db25d/memory.ld; boards/db25d/board.mk; boards/db25d/board.toml [[flash.protect]] y [flash.stub]; data/radios.json (flash.protect, codeplug); docs/spec/hardware-db25d.md §2, §6, §6.5, §6.6, §7, §9; docs/feature-matrix.md (sección DB25-D PRO).

## Pines

Índice GPIO: 0-31 banco A (PTA), 32-63 banco B (PTB), 64-95 banco C (PTC). Niveles "high = on" salvo que se indique.

| Señal | Índice | Pad | Nota |
|---|---|---|---|
| PIN_MIC_RXD | 0x09 | PTA9 | UART1 RXD; el PTT del micro la baja; también PC link |
| PIN_SPK_MIC | 0x0F | PTA15 | altavoz del micro, low = on; debe quedar alto para la luz LCD |
| (backlight LCD) | 0x10 | PTA16 | PWM1 |
| PIN_PARK_A17 | 0x11 | PTA17 | sin uso, alto |
| PIN_NAND_CS | 0x12 | PTA18 | CS NAND, low = seleccionado |
| PIN_BCAST_AUDIO | 0x13 | PTA19 | habilita audio FM difusión |
| PIN_RX_SUPPLY | 0x17 | PTA23 | alto en RX, bajo en TX |
| PIN_SPK_BODY | 0x18 | PTA24 | altavoz del cuerpo, low = on |
| PIN_UHF_RX | 0x19 | PTA25 | camino RX UHF |
| PIN_UHF_TX | 0x1A | PTA26 | selección PA UHF |
| PIN_TX_SUPPLY_A | 0x1B | PTA27 | bajo en RX, sube 200 us dentro de TX |
| PIN_LED_GREEN | 0x20 | PTB0 | LED verde |
| PIN_LED_RED | 0x21 | PTB1 | LED rojo |
| PIN_TX_SUPPLY_B | 0x22 | PTB2 | alimentación TX (otra banda) |
| PIN_VHF_TX | 0x23 | PTB3 | selección PA VHF |
| PIN_VHF_RX | 0x24 | PTB4 | camino RX VHF |
| PIN_ENC_A | 0x25 | PTB5 | codificador rotatorio A |
| PIN_ENC_B | 0x28 | PTB8 | codificador rotatorio B |
| PIN_KEY_SENSE0.. | 0x29-0x2B | PTB9-PTB11 | líneas de lectura de la matriz, low = cerrado |
| PIN_POWER_KEY | 0x2C | PTB12 | tecla de encendido, low = pulsada |
| PIN_POWER_LATCH | 0x2D | PTB13 | 1 = mantener encendido |
| PIN_MIC_PATH | 0x2E | PTB14 | 1 = micro al camino analógico (INF) |
| PIN_SPK_SOURCE | 0x2F | PTB15 | 0 = audio activo, 1 = silenciado (INF) |
| PIN_RF_CLK | 0x30 | PTB16 | reloj serie BK4819 (ambos chips) |
| PIN_GPS_POWER | 0x31 | PTB17 | alto = GPS encendido (GPS_POWER_ON_LEVEL true, "confirmed on the radio") |
| PIN_KEY_DRIVE0 / DRIVE1.. | 0x32 / 0x34-0x37 | PTB18, PTB20-PTB23 | 5 líneas de excitación (KEY_DRIVES 5); 0x33 es de la opción Bluetooth; 3 de lectura (KEY_SENSES 3) |
| PIN_RF_DATA | 0x38 | PTB24 | datos BK4819, bidireccional |
| PIN_RF_SEN_MAIN | 0x39 | PTB25 | habilitación del BK4819 principal, low = seleccionado |
| PIN_RF_CSS | 0x3B | PTB27 | de GPIO0 del chip principal; FD6818: resultado de comparación de subaudio, high = oído |
| PIN_LCD_RESET | 0x42 | PTC2 | low = reset |
| PIN_LCD_CS | 0x43 | PTC3 | |
| PIN_LCD_SCL | 0x44 | PTC4 | |
| PIN_LCD_DC | 0x46 | PTC6 | low = comando |
| PIN_LCD_SDA | 0x47 | PTC7 | datos en bit-bang (en SPI2 los datos van por PTC8) |
| PIN_PTT2 | 0x4B | PTC11 | PTT del micro de mano, low = pulsado |
| PIN_AUDIO_SWITCH | 0x52 | PTC18 | fuente del altavoz: 1 = AF del BK4819 principal, 0 = línea de salida del módem (INF) |
| PIN_RX_FRONT_END | 0x53 | PTC19 | activo en ambos caminos RX |
| PIN_RF_SEN_LO | 0x54 | PTC20 | habilitación del BK4819 LO, low = seleccionado |

Otros: UART1 (0x14040000) en PTA9/PTA10 a 115200 8N1 es el enlace PC y la salida de depuración; GPS en UART2 (PTA11 RXD); I2C por bit-bang del RDA5802N en PTA7 (SCL) y PTA8 (SDA), dirección 0x11; ADC 2 strap de pantalla, ADC 6 RSSI. La fuente señala que el mapa de matriz de teclas se midió pulsando cada tecla en el equipo.

Fuente: boards/db25d/pins.h; docs/spec/hardware-db25d.md §3.1-§3.4.

## Instalación y recuperación

| Elemento | Dato |
|---|---|
| Modo de actualización de fábrica | Con el equipo apagado y el cable conectado: mantener **P1** y pulsar el botón de **encendido**; el LED rojo se enciende y la pantalla queda en blanco (con luz) |
| Enlace | Cable de programación en el jack lateral K1 (UART1, 115200); USB-serie (Prolific PL2303 original; FTDI aceptado desde el firmware 909E.D4.EARSAB.018) |
| Familia de actualización | "serial-iap" (backend "c7000-stub", stub id 3, `tested = false`) |
| Id del cargador | El cargador del fabricante se anuncia con la cadena "Read_2M_V1.08B" (fecha Jun 30 2023); no identifica la tanda |
| Versiones de fábrica conocidas | 909E.DBB.EARSAB.018 y 909E.DBB.EARSAB.020 (stock_versions); compilaciones 018 conocidas de 2025-01-21, 2024-09-23, 2024-05-09, 2023-07-06 y 2022-11-23, y 017 de 2022-10-21 (las anteriores a 2024-05-09 no deben cargarse en una PRO) |
| Mínimo para una PRO | El firmware de 2024-05-09 es el primero que conoce el BK4819; nunca cargar firmware más antiguo en una PRO |
| Copia de seguridad | backup stock "full", rfoundry "full", spi_size 0; el programa web lee los 2 MB de memoria de programa (alrededor de un minuto) y, desde la NAND, todo el contenido a través del stub |
| Instalación con firmware de fábrica | El programador web usa la consola de diagnóstico USMART del firmware original (unos 4 minutos, sin teclas y sin escribir en memoria del equipo), hace copia, instala y reinicia. Con otras versiones o si no arranca: modo de actualización de fábrica |
| Con RadioFoundry | Entrada al stub desde RadioFoundry por el enlace de depuración (sin teclas ni ciclo de encendido), escribe solo los sectores cambiados |
| RadioFoundry que no responde | "Recover at Power-On": el primer stage responde unos 0.5 s en cada encendido |
| Pantalla blanca con LED rojo fijo en cada encendido sin P1 | El equipo está en modo de actualización porque la aplicación falta o está incompleta; se reinstala por la vía IAP, sin P1 |
| Volver al firmware de fábrica | Escribir el fichero de firmware del fabricante mediante el modo de actualización de fábrica (indicado para las variantes D64, D66 y D6T); el cargador del fabricante nunca se escribe |
| Nota de riesgo | El firmware de fábrica acepta actualizaciones de su propio cargador; una transferencia defectuosa puede borrarlo |

Fuente: boards/db25d/board.toml [flash], [flash.bootloader], [flash.stub], [hardware.variants]; data/radios.json (flash, backup, variants); docs/spec/hardware-db25d.md §1, §7, §7.1; docs/user/23-radios.md (Installing the DB25-D PRO).

## Calibración y datos que no se deben tocar

- La calibración de fábrica es una página de 2 KB que empieza por la marca "TUNE" en la NAND 0x280000 (bloque 20), más una copia en flash de programa en 0x031FE000. El firmware de fábrica repara una copia con la otra al arrancar; no hay checksum.
- RadioFoundry lee ambas copias y nunca las escribe; si falta la calibración, la transmisión se rechaza.
- No tocar las regiones protegidas del apartado "Mapa de memoria": copia de calibración en flash (0x1FE000-0x1FF000), tabla de bloques malos de la NAND (0x0-0x20000), bloques de calibración NAND (0x280000-0x2E0000) y reserva del fabricante (0xF9C0000 hasta el final).
- Los datos de calibración incluyen tablas por punto de frecuencia (ocho por banda) para ajuste de la parte frontal RX, potencia PA, modulación, tiempos TX y silenciador; el nivel alto/bajo de potencia es "unverified".
- RadioFoundry guarda sus ajustes en NAND solo en los bloques 1920-1951 y no programa ni borra fuera de ese rango; si encuentra datos ajenos ("nst foreign"), no toca nada y trabaja sin ajustes guardados.
- Los canales y contactos de la NAND no entran en la copia del programador web: se salvan con el software del fabricante o con `tools/cps_client.py`.

Fuente: boards/db25d/board.toml [[flash.protect]], [flash.stub]; docs/spec/hardware-db25d.md §6, §6.1-§6.6; docs/user/23-radios.md.

## Codeplug y migración

- El codeplug se lee y escribe por el cable (jack lateral K1, 115200 baudios, sin puerto USB en el equipo). Direcciones al estilo DM-1701 (parte EEPROM en 0, parte flash en 0x20000, sin `--offset`); el equipo informa del tipo 6 (`radio_types = [6]`); el controlador MD-UV380 de qdmr "should work" ("not tried").
- radios.json: codeplug base 0, end 1179648, tftp true, nombres "DB25-D", "DB25-D PRO", "db25d".
- Herramienta: `tools/cps_client.py` con `info`, `read`, `write`, `verify`; lectura unos 20 s en la guía de usuario (la fuente técnica da lectura 63 s y escritura 76 s en el equipo del propietario). La escritura reemplaza sectores de 4 KB de forma atómica. Los ajustes propios y la calibración nunca los escribe la herramienta.
- Un equipo sin nada guardado muestra canales FM simplex integrados y la lectura devuelve bytes 0xFF; el comando `test-channels` de la guía de usuario genera canales de prueba.
- Migración desde el firmware de fábrica: no hay página de migración específica para este equipo en las fuentes. Los canales del firmware de fábrica viven en la NAND (áreas "codeplug and databases, unverified"); no se indica cómo importarlos.
- Un CPS de fábrica compartido con Retevis RT73 / Kydera CDR-300UV / Radioddity DB25-D y DB40-D apunta a un OEM común; la solicitud de qdmr está abierta desde 2021.

Fuente: boards/db25d/board.toml [cps]; data/radios.json (codeplug); docs/user/23-radios.md (Programming the DB25-D PRO over the cable); docs/spec/hardware-db25d.md §6.6, §9, §10; docs/spec/radios.md.

## Funciones

| Función | Estado | Nivel de evidencia |
|---|---|---|
| FM recepción | funciona | "pass (seed)" en feature-matrix; recepción en el equipo (hardware-db25d.md §9) |
| FM transmisión | funciona; rechaza sin calibración válida o fuera de bandas | "measured" en banco SDR |
| Subtono CTCSS/DCS | recepción desde el detector del chip; DCS comprobado en banco SDR | "measured"; feature-matrix: "not recorded" |
| Recorte de referencia (ref_trim) | disponible | "pass (seed)" |
| DMR recepción | funciona; llamada de banco decodificada con todas las tramas | "measured"; feature-matrix "pass (seed)" |
| DMR transmisión | funciona | "measured" (banco SDR, 2026-10-16) |
| Voz DMR | requiere códec aportado por el usuario desde su firmware de fábrica | audio por altavoz "not yet heard" en el equipo |
| VFO DMR | funciona (recepción y transmisión) | "pass (seed)"; comprobado en el equipo con enlace de depuración |
| Hotspot MMDVM (símplex) | funciona | comprobado en el equipo contra el banco SDR (13 casos pasan) |
| Hotspot split duplex | no escrito (HOTSPOT_SPLIT) | no construido |
| Repetidor de frecuencia única (SFR) | en la matriz de límites: "checked on the SDR bench (experimental)"; la prueba de repetición pasó 1 de 4 | "measured" en banco SDR; contradicción: ver gaps |
| Servicios de red por PPP (puerto UART1) | funciona (TCP, HTTP, rigctl, SNMP, enlace de depuración UDP) | probado en el equipo con pppd; mDNS, TFTP, APRS-IS, KISS y estación de control "not checked" |
| USRP | no escrito (NET_USRP) | el enlace a 115200 baudios no lo soporta |
| Programación por cable (open-firmware CPS) | funciona; lectura/escritura/verificación en un equipo | comprobado en el equipo del propietario; qdmr "not tried" |
| Almacenamiento de ajustes en NAND | montaje limpio y frecuencia del VFO sobrevive a un reinicio de chip | "measured"; la matriz de límites dice "settings kept across power off not confirmed" |
| GPS | módulo oído en el equipo (frases NMEA válidas); fix en exteriores no comprobado | "measured" (frases); fix "not confirmed" |
| Volumen (16 pasos, sin potenciómetro) | FM comprobado; DMR no comprobado en el equipo | pasos sin calibrar ("unverified") |
| Teclado frontal y codificador | posiciones de matriz comprobadas en el equipo | "measured" |
| Teclado del micro de mano (serie, PTA9) | decodificado: teclas 0-9, *, #, P4-P7 | "measured"; teclas 15-17 no vistas |
| APRS recepción / iGate | no escrito | sin audio PCM de FM |
| VOX | no escrito | falta `hal_power_t.mic_level` |
| Radio FM de difusión (RDA5802N) | no escrito | chip montado, sin glue |
| Recepción AM aérea | no soportada | sin recepción de banda aérea |
| Vibración | no soportada | sin motor |
| USB / red USB | no soportado | sin puerto de datos USB |
| Chino (LANG_ZH) y fuentes grandes (FONT_XL, FONT_BIG) | no soportados | pantalla de 160 × 128 |
| P25 / NXDN | recepción en banco SDR; transmisión sin confirmar en el aire | "unverified" para TX |
| Recepción ampliada fuera de las bandas nominales | desactivada por defecto | "not measured on the radio" |
| Doble escucha | "Pseudo, one receiver" | "Not checked on air" |
| Variantes D64 / D66 / D6T | misma imagen, nivel "testing" | "untested" en equipo |

Fuente: docs/feature-matrix.md (tabla "Checked on each radio" y límites); data/radios.json (support, unsupported, not_written, variants); boards/db25d/config.mk; docs/spec/hardware-db25d.md §4.5, §9; docs/user/23-radios.md.

## Pendiente o sin confirmar

- Documento de bring-up (docs/testing/db25d-bringup.md) y documento de códec (docs/spec/codec-db25d.md): no existen en las fuentes.
- Versión de firmware en Device Info de la PRO ("expect 909E.DBB..."), "Yes, menu only"; chip y tamaño de la flash de programa, y pads JTAG / UART0: abiertos en hardware-db25d.md §10, mientras §2 ya da 2 MB Boya.
- Potencia: radios.json "up to 25 W" frente a radios.md "20 W or 5 W" y guía "nominal 20 W" (FCC 19.7 W).
- Teclas: la guía de usuario dice que las posiciones son "provisional" y que las teclas del micro "aren't decoded yet"; hardware-db25d.md las da como medidas y decodificadas. La guía y radios.md hablan de una tecla Menu/OK; hardware-db25d.md dice que no hay tecla Menu/OK separada.
- SFR: la guía de usuario dice "no single frequency repeater"; config.mk y hardware-db25d.md lo dejan activado; la sección DB25-D PRO de feature-matrix lo lista en "Left off".
- radios.md describe el bring-up como "FM receive, nothing run on a radio yet"; hardware-db25d.md y radios.json describen un equipo con DMR y red funcionando.
- Pantalla: 1.77" (fuentes del fabricante); una reseña del RT73 dice 2" ("unverified").
- Tamaños de RAM: config.mk "216,576 B below the codec window"; feature-matrix 165,424 B principal + 52,912 B RAM_LO.
- Ventana del stub de ejecución en una compilación con DMR: board.mk/config.mk y hardware-db25d.md §7 difieren (no se reproducen las direcciones aquí).
- Versión 020: carga del stub desde el firmware de fábrica "not yet" ejecutada en equipo, aunque board.toml la lista en stock_versions.
- Guía de usuario: copia de seguridad "not proven" en firmware de fábrica anterior a la compilación 2025-01-21; board.toml/hardware: carga del stub medida con 018 (2025-01-21).
- Transmisión P25/NXDN en el aire sin confirmar; SFR en hotspot repitió la llamada solo 1 de 4 veces; mDNS, TFTP, APRS-IS, KISS y estación de control sin comprobar; audio DMR por el altavoz sin escuchar; GPS sin fix; caída ocasional (reinicio "warm") al transmitir ("a supply dip at TX on").
- Los pines PIN_MIC_PATH / PIN_SPK_SOURCE son "INF" (inferidos) por analogía con otras placas HR_C7000; la asignación de bandas de los pines de conmutación RF (UHF = PTB3 / PTB4) es "by analogy".
- Reloj RTC: "unknown" si un respaldo mantiene la hora sin alimentación.
- Preguntas abiertas hardware-db25d.md §10: copia de seguridad de la calibración con el CPS de fábrica, comprobación de modelo en el cargador IAP, protocolo de teclas del micro, rangos NAND del salto de bloques malos del fabricante, tandas FD6818 en equipo real.
- Migración desde firmware de fábrica: sin documento específico.

Fuente: todas las citadas en "Fuentes".

## Fuentes

- boards/db25d/board.toml
- boards/db25d/board.mk
- boards/db25d/config.mk
- boards/db25d/pins.h
- boards/db25d/memory.ld
- data/radios.json (entrada db25d y matriz "planned")
- docs/spec/hardware-db25d.md
- docs/feature-matrix.md
- docs/user/23-radios.md
- docs/spec/radios.md

Basado en documentación de RadioFoundry (MIT), Copyright (c) 2026 The RadioFoundry Authors, commit f28373b. No probado por Brico-Hams salvo que se indique.
