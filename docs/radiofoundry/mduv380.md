# TYT MD-UV380

## Resumen

- **Estado según board.toml / radios.json:** "supported" (release "stable"). Texto de la fuente: construido sobre el código de la familia UV380, con las teclas, pantalla, tablas de potencia y GPS del MD-UV380; "run on radios by community testers" (probado por testers de la comunidad).
- **También vendido como:** TYT MD-UV390, Retevis RT3S, TYT MD-UV390 Plus 10 W. El MD-UV390 es la misma radio en caja IP67; el RT3S es un MD-UV380 con otra carcasa y su propia curva de potenciómetro de volumen; los modelos "G" llevan GPS.
- **Placa:** familia de la DM-1701 (código compartido en `boards/uv380_family`); la documentación solo lista las diferencias respecto a la DM-1701.
- **Qué funciona:** la fuente no da una lista de funciones verificadas en aire. La matriz de funciones marca todo lo comprobable de esta radio como "not recorded" (sin registro de bring-up) y no hay ningún "pass".
- **Qué está abierto:** casi todo lo de la tabla de incógnitas (pantalla, 10 W, teclas, codificador, batería, GPS, potencia, entrada al bootloader, voz DMR en aire). Ver "Pendiente o sin confirmar".
- **Contradicción de estado en las fuentes:** board.toml, radios.json, 23-radios (tabla) y mduv380-bringup (Status) dicen que corre en radios de testers; hardware-mduv380.md, codec-mduv380.md, 23-radios (sección MD-UV380: "nothing has run on a radio yet") y la sección "Chinese image" de mduv380-bringup dicen que nada se ha ejecutado en una radio. Se registra en pendientes.

## Hardware

| Elemento | Dato | Nivel de evidencia |
|---|---|---|
| MCU | STM32F405VG (hardware-mduv380 cita STM32F405VGT6); Cortex-M4F, 1 MB flash, 192 KB SRAM incluidos 64 KB CCM | radios.md: "unverified" para partes de la placa; MCU dado en board.mk |
| Reloj | HSE de 8 MHz, PLL M 8, N 288, P 4, Q 6; SYSCLK 72 MHz, APB2 72 MHz, APB1 36 MHz; 5 estados de espera en flash | "images" (leído de las imágenes TYT 19.26) |
| Cristal HSE | Cristal (bypass desactivado en las imágenes); el puerto prueba cristal primero y cae a bypass | "images"; incógnita 1 abierta |
| Módem DMR | HR_C6000 | board.mk |
| Chip RF | Un AT1846S para ambas bandas, I2C3, dirección 7 bits 0x2E (SCL PA8, SDA PC9); solo FM | board.mk, hardware-mduv380 |
| Pantalla | LCD en color 1.77", 160 × 128, bus 8080 de 8 bits (FSMC); las 128 filas visibles, sin desplazamiento | board.toml / hardware-mduv380 §4 |
| Controlador de pantalla | radios.md dice "HX8302A (unverified)"; hardware-mduv380 lo describe como de la familia de la DM-1701 (tipo ST7735) y board.mk usa el driver st7735 | ver pendientes |
| Tipos de panel | 4 tipos (0 a 3) leídos del registro de seguridad 3, byte 0x1D (bits 0-1) | "images" |
| Flash de datos | SPI NOR de 16 MB (25Q128FV en radios.md, "unverified"); SPI1, modo 0, 4500000 Hz, CS PD7 | board.toml [flash.stub]; radios.md |
| GPS | Opcional (modelos G): módulo JumpStar JS-H210, NMEA en USART1 RX (PA10), alimentación PA9 (alto = encendido), 9600 baudios en el cable, solo recepción | "images" / "unverified" |
| Audio | Mux de audio RX en PD9, amplificador PB9, silencio de altavoz PB8, potencia de micrófono PA13 | "images" |
| Entrada | Teclado de 3 filas sobre las líneas de datos del LCD, codificador de canal en cuadratura, potenciómetro de volumen con interruptor, USB OTG_FS | hardware-mduv380 |
| Bandas | 136-174 / 400-480 MHz | board.toml [hardware] |
| Potencia | "1 / 2 / 5 W (Plus: 10 W)" según board.toml; 23-radios da nueve niveles: 50 mW, 250 mW, 500 mW, 750 mW, 1 W, 2 W, 3 W, 4 W, 5 W; en el Plus 10 W los cuatro superiores son 2, 3, 5 y 10 W | ver pendientes |
| Potencia medida | UHF 1.4 / 2.6 / 5.1 W, VHF 1.1 / 2.1 / 4.3 W (una radio) | "unverified" |
| Batería | Li-ion de 2 celdas; bajo < 6.2 V, crítico < 6.0 V; escala raw / 40.3 por 0.1 V | escala "unverified" (sin comprobar en radio) |
| Reloj RTC | Cristal de 32.768 kHz como en la familia UV380; sin alimentación de respaldo conocida; board.toml `rtc = "unknown"` | sin confirmar |
| FCC | POD-MDUV380 (concedido 2018-10-19) y POD-MDUV390 | "unverified" |

Fuente: boards/mduv380/board.toml [hardware]; boards/mduv380/board.mk; docs/spec/hardware-mduv380.md §§2, 4, 6, 7, 9, 13; docs/spec/radios.md (sección TYT MD-UV380); docs/user/23-radios.md (sección MD-UV380).

Variantes (hardware-mduv380.md §13):

| Radio | Diferencia |
|---|---|
| MD-UV380 | placa base de 5 W |
| MD-UV390 | la misma radio en caja IP67 |
| Retevis RT3S | MD-UV380 con otra marca; curva de volumen propia |
| Modelos G | GPS JS-H210 en USART1 / PA9 |
| MD-UV390 Plus 10 W | PC6 / PD8 intercambiados, tablas de potencia de 10 W; el byte 0x1C del registro de seguridad 3 = 0xF4 se ha informado como marcador (sin confirmar; también aparece en una radio de 5 W); la disposición de la placa difiere algo ("unverified") |
| MD-2017 | trackball y dos AT1846S; no cubierta aquí |

Fuente: docs/spec/hardware-mduv380.md §13.

## Mapa de memoria

| Memoria | Rango | Uso | Evidencia |
|---|---|---|---|
| Flash de programa (STM32F405VG, 1 MB) sectores 0-2 | 0x08000000..0x0800BFFF (48 KB) | bootloader del fabricante; nunca se borra ni escribe (mapa heredado de la DM-1701) | radios.md: "unverified"; hardware-dm1701 §1.4 |
| Flash de programa, sectores 3-9 | desde 0x0800C000 hasta 0x080BFFFF (720 KB en una pieza) | aplicación RadioFoundry (APP_BASE 0x0800C000) | board.mk, memory.ld |
| Flash de programa, resto tras la aplicación | reservado | reservados para el códec de voz del usuario; la aplicación nunca se enlaza ahí | memory.ld, config.mk |
| RAM principal | 0x20000000, 128K - 4 | el bootloader rechaza SP = tope de RAM | memory.ld |
| CCM RAM | 0x10000000, 64K | solo CPU | memory.ld |
| SRAM de respaldo | 0x40024000, 4 KB | sin uso; con batería solo si hay VBAT ("unverified en esta placa", dato de la DM-1701) | hardware-dm1701 §1.5 |
| Flash de datos SPI | 16 MB (spi_size 0x1000000) | ajustes, codeplug (formato open-firmware), base de IDs; mapa detallado heredado de hardware-dm1701 §13.2 | board.toml; hardware-dm1701 |
| Codeplug según radios.json | base 0, fin 14680064, TFTP sí; nombres "MD-UV380", "MD-UV380 10W", "mduv380" | | radios.json |
| Calibración de fábrica (flash SPI, registros de seguridad 1 y 2) | 256 B cada uno, en 0x1000 y 0x2000 (dirección de registro) | región protegida | hardware-mduv380 §8 |
| Copia de trabajo de calibración | 0x010000, 512 B (serie DM-1701) | las imágenes TYT no la leen; solo la usa el CPS de firmware abierto | hardware-mduv380 §8; hardware-dm1701 §13.2 |
| Registro de seguridad 3 | 256 B | flags de fábrica (potencia, tipo de panel, límites de banda) | hardware-mduv380 §11 |

Regiones protegidas (ninguna herramienta las borra ni escribe; inicio y fin como offsets en esa memoria, fin exclusivo):

| mem | start | end | what |
|---|---|---|---|
| secreg | 0x0 | 0x200 | calibración de fábrica en los registros de seguridad 1 y 2 |
| secreg | 0x200 | 0x300 | flags de fábrica en el registro de seguridad 3: clase de potencia, tipo de panel, límites de banda |

Fuente: boards/mduv380/board.toml [[flash.protect]]; data/radios.json (decimal 0/512/768, coherente con el hex). Mapa: boards/mduv380/memory.ld; boards/mduv380/board.mk; docs/spec/hardware-dm1701.md §§1.4, 1.5, 13.2 (la propia documentación de la MD-UV380 dice que todo lo no mencionado es como la DM-1701); docs/spec/hardware-mduv380.md §§8, 11.

## Pines

Mapa de pines de la familia UV380 (`boards/uv380_family/pins.h`); `boards/mduv380/pins.h` solo lo incluye. El Plus 10 W (POWER=10w) intercambia PC6 y PD8.

| Función | Pin | Nota |
|---|---|---|
| Volumen (ADC1_IN0) | PA0 | |
| Batería (ADC1_IN1) | PA1 | |
| Nivel de micrófono (ADC1_IN3) | PA3 | |
| DAC APC (referencia PA) | PA4 | DAC_OUT1 |
| Alimentación RX UHF 5 V | PA2 | |
| Alimentación RX VHF 5 V | PA5 | |
| Alimentación TX (PA_EN1) | PC5 | |
| Activar bucle APC (PA_EN2) | PC4 | |
| Selector de banda PA | PC6 (5 W) / PD8 (10 W) | bajo VHF, alto UHF |
| Retroiluminación LCD | PD8 (5 W) / PC6 (10 W) | activo alto |
| Latch de alimentación | PA7 | |
| Alimentación de micrófono | PA13 | es SWDIO; necesita connect-under-reset para SWD |
| Alimentación GPS | PA9 | alto = encendido |
| GPS RX | PA10 | USART1 RX (AF7) |
| Silencio altavoz | PB8 | alto = silenciado |
| Amplificador | PB9 | alto = encendido |
| Mux audio RX | PD9 | alto = salida de línea del HR_C6000 al amplificador |
| LED verde / rojo | PE0 / PE1 | |
| PWM CTCSS | PC7 | sin uso, reposa alto (drenador abierto) |
| PWM pitido | PC8 | sin uso, reposa bajo |
| AT1846S I2C3 SCL / SDA | PA8 / PC9 | AF4 drenador abierto; dirección 0x2E |
| HR_C6000 CS / CLK / MOSI / MISO | PE2 / PE3 / PE4 / PE5 | |
| HR_C6000 PWD | PE6 | alto = apagado |
| HR_C6000 VCS (SPI2 voz) | PB12 | |
| HR_C6000 TS_INT / SYS_INT / RFTX_INT | PC0 / PC1 / PC2 | |
| Flash SPI SCK / MISO / MOSI / CS | PB3 / PB4 / PB5 / PD7 | SPI1 (AF5) |
| LCD CS / RST | PD6 / PD13 | |
| LCD comando / datos (FSMC) | 0x60000000 / 0x60040000 | las líneas D0..D7 son también columnas del teclado |
| Filas del teclado 0 / 1 / 2 | PA6 / PD2 / PD3 | |
| PTT / PTT externo | PE11 / PE12 | activo bajo |
| Codificador A / B | PE14 / PB11 | B es EXTI11, ambos flancos |
| AT1846S GPIO0 / GPIO6 | PB1 / PB2 | "unverified"; no usados por RadioFoundry |

Fuente: boards/uv380_family/pins.h; boards/mduv380/pins.h; docs/spec/hardware-mduv380.md §§3, 5, 9.

## Instalación y recuperación

| Elemento | Dato |
|---|---|
| Teclas de modo actualización (bootloader) | PTT y SK1 (la tecla lateral justo encima de PTT) al encender con el mando de volumen; la pantalla queda oscura; soltar las teclas |
| Evidencia | hardware-mduv380 §11: "(unverified)"; board.toml avisa de que el dibujo pone SK1 debajo de PTT mientras los pasos dicen "encima" (issue #203) |
| Dispositivo USB del bootloader | VID 0x0483, PID 0xDF11; cadena de producto "Digital Radio in USB mode"; cadena de fabricante "AnyRoad Technology" |
| Protocolo | DFU del bootloader TYT/AnyRoad, igual que el de la DM-1701; imagen cifrada con XOR con la clave propia del MD-UV380 (la misma para MD-UV390 y MD-2017) |
| Id del bootloader | no confirmado en las fuentes (las cadenas del bootloader no se han leído en una radio) |
| Backend / familia de flasheo | anyroad-dfu / usb-dfu, enlace USB; `keep_codec = true` |
| Controlador en Windows (Zadig) | "Digital Radio in USB mode" (0483:DF11); se asume igual que la DM-1701 |
| Imágenes | dos: 5 W (MD-UV380, MD-UV390, RT3S) y 10 W (MD-UV390 Plus), con `--option POWER=10w`; elegir por la etiqueta de la radio o su caja; una elección errónea no se detecta y maneja pines equivocados |
| Aviso en diagnóstico | "This firmware may be for another version of this radio" si un byte de la flash sugiere la otra versión; ese byte falla en algunas radios de 5 W |
| Nombre de placa | `mduv380` (reporta MD-UV380 o "MD-UV380 10W") |
| Backup requerido | copia del codeplug con el CPS original y luego toda la flash SPI y la flash interna con el stub (`rfoundry backup`); board.toml: backup stock "none", rfoundry "full"; la calibración de fábrica solo se lee |
| Stub STM32F4 | id 5, `tested = false` (protocolo 4 no ejecutado en una radio) |
| Volver a stock | no hay instrucciones específicas para esta radio en las fuentes; solo consta que una radio devuelta a firmware de fábrica mantiene bytes del formato RadioFoundry (ver Codeplug) |
| Firmware stock | descarga indicada: página de Passion Radio (board.toml `stock_download`); se necesita un archivo de firmware TYT o Retevis propio del usuario |

Versiones de firmware stock listadas en board.toml / radios.json (41 entradas): V/D (sin GPS) y P/S (con GPS) de las versiones 18.03, 18.11, 18.16, 19.06, 19.26, 19.33, 19.62, 19.74; variantes "10W" de 19.74; y líneas AES (119.33, 219.43, 219.60, 219.62, 219.71, 219.74, algunas "10W"). Lista exacta: V19.26 CSV, D19.26 REC, P19.26 CSV-GPS, S19.26 GPS-REC, V18.11 CSV, D18.11 REC, P18.11 CSV-GPS, S18.11 GPS-REC, P18.16 CSV-GPS, S18.16 GPS-REC, V18.03 CSV, D18.03 REC, P18.03 CSV-GPS, S18.03 GPS-REC, V19.06 CSV, P19.06 CSV-GPS, P19.33 CSV-GPS, D19.62 REC, V19.74 CSV, D19.74 REC, P19.74 CSV-GPS, S19.74 GPS-REC, 10W V19.74 CSV, 10W D19.74 REC, 10W P19.74 CSV-GPS, 10W S19.74 GPS-REC, V119.33 CSV AES 256, 10W D219.43 REC AES 255, V219.60 CSV AES 255, P219.60 CSV-GPS AES 255, 10W S219.43 GPS-REC AES 255, S219.62 GPS-REC AES 255, 10W D219.71 REC AES 255, V219.74 CSV AES 255, D219.74 REC AES 255, P219.74 CSV-GPS AES 255, S219.74 GPS-REC AES 255, 10W V219.74 CSV AES 255, 10W D219.74 REC AES 255, 10W P219.74 CSV-GPS AES 255, 10W S219.74 GPS-REC AES 255.

Significado de prefijos (hardware-mduv380 §11): V = CSV (lista de contactos grande, sin GPS), D = REC (grabación, sin GPS), P = CSV-GPS, S = GPS-REC. Líneas: 019.xx sin AES, 119.xx AES con 16 grupos, 219.xx AES con 255 grupos.

Códec de voz DMR: necesita un códec que el usuario obtiene de su propio firmware stock TYT o Retevis. 23-radios indica como archivos aceptables las versiones 18.11, 18.16, 19.06, 19.26, 19.74, 219.60 o 219.74 (la lista de board.toml es más amplia; ver pendientes). La documentación dice que el códec se comporta igual en todas las compilaciones, así que cualquiera sirve en cualquier radio de la familia. Primera prueba DMR recomendada: archivo 19.26 (bringup). RadioFoundry no distribuye el códec.

Orden de prueba en banco (mduv380-bringup): 0 copia de seguridad y compilación (`make BOARD=mduv380`, o `POWER=10w`); 1 arranque y USB; 2 pantalla; 3 teclas, codificador, batería, volumen, flash SPI (JEDEC 0xEF4018), calibración; 4 AT1846S y HR_C6000; 5 recepción FM; 6 transmisión FM en carga ficticia; 7 recepción DMR; 8 transmisión DMR; 9 GPS.

Fuente: boards/mduv380/board.toml [flash], [flash.bootloader], [flash.dfu], [flash.stub]; data/radios.json (flash, backup); docs/spec/hardware-mduv380.md §§11, 12; docs/user/23-radios.md (Installing on the MD-UV380); docs/testing/mduv380-bringup.md §0 y etapas; docs/spec/codec-mduv380.md (cabecera, "Stock files", solo nombres de versión).

## Calibración y datos que no se deben tocar

- **No tocar:** los registros de seguridad de la flash SPI: registros 1 y 2 (calibración de fábrica, offsets 0x0..0x200) y registro 3 (flags de fábrica: clase de potencia, tipo de panel, límites de banda, offsets 0x200..0x300). RadioFoundry solo los lee. Marcados como `flash.protect` en board.toml.
- Las imágenes TYT leen solo los registros de fábrica; los bytes 0x02 y 0x03 de la tabla de calibración son los umbrales de nivel de batería. La radio se niega a transmitir sin una calibración de fábrica válida (23-radios).
- El registro 3 incluye bytes usados para el tipo de panel (0x1D) y el posible marcador de 10 W (0x1C); no escribirlos.
- Copia de trabajo de calibración en la flash SPI en 0x010000 (512 B, formato de la DM-1701), servida por el CPS de firmware abierto; no la leen las imágenes TYT.
- Hacer copia de seguridad completa (flash SPI y flash interna) antes de instalar, para conservar la calibración.

Fuente: boards/mduv380/board.toml [[flash.protect]]; docs/spec/hardware-mduv380.md §§6, 8, 11; docs/user/23-radios.md; docs/testing/mduv380-bringup.md §0.

## Codeplug y migración

- RadioFoundry mantiene el codeplug en la flash SPI con el formato del CPS de firmware abierto (no el formato stock). radios.json: codeplug base 0, fin 14680064, TFTP sí.
- El CPS de firmware abierto reporta tipo de radio 6 (`[cps] radio_types = [6]`); `tools/cps_client.py` ya lo asocia con "MD-UV380". El driver "openuv380" de qdmr es el de la familia STM32.
- Formato stock de la familia UV380 (codeplug de dos regiones, 3000 canales): regiones 0x002000-0x03FFFF y 0x110000-0x19FFFF (direcciones de la flash SPI; claves dmrconf `uv390`, `md2017`). El mapa de RadioFoundry se solapa con tablas stock hasta que el usuario escribe un codeplug propio y una base de IDs; la conversión debe partir de una copia tomada antes de instalar (por ejemplo el backup del instalador).
- Un archivo `.rdt` de la familia UV380 (852533 bytes) se reconoce por tamaño y el editor lo informa como no soportado.
- Una radio devuelta al firmware stock tras RadioFoundry conserva los registros de RadioFoundry fuera del codeplug stock; el editor lo decide por los bytes.
- No existe en las fuentes una página de migración específica para MD-UV380 (ni "moving from stock"), ni la tabla "Programming" de 23-radios tiene fila para MD-UV380 (solo DM-1701, MD-380, DM-32UV, DB25-D PRO, DM-1801 Pro). El caso afín de la DM-1701 está en 23-radios ("Codeplug files from the original firmware").
- Límites de conversión de codeplug para esta radio: no confirmado en las fuentes.

Fuente: boards/mduv380/board.toml [cps]; data/radios.json (codeplug); docs/spec/hardware-mduv380.md §10; docs/spec/codeplug-stock-tyt.md §§1-2; docs/user/23-radios.md (Programming).

## Funciones

La matriz "Checked on each radio" (feature-matrix.md; generada de los registros de bring-up; "pass" = ejecución registrada que pasó los tests requeridos; "not recorded" = sin registro, tratar como no verificado; "off" = desactivada por defecto; "✕" = el hardware no puede) no tiene ningún "pass" para MD-UV380.

| Función | Estado | Nivel de evidencia |
|---|---|---|
| Estado general de la radio | "supported" / "run on radios by community testers" | texto de board.toml; contradicho por hardware-mduv380 ("nothing has run on a radio") |
| FM (`fm`, `subtone`, `ref_trim`, `battery_save`) | construido; sin registro | "not recorded" |
| Voz DMR (`dmr_voice`) | necesita códec suministrado por el usuario desde su firmware stock; sin registro | "not recorded"; códec verificado solo en emulador de host ("measured"), nada en aire |
| Datos DMR, SMS, roaming, escaneo, doble escucha | construido; sin registro | "not recorded"; doble escucha: "Not checked on air" (23-radios) |
| GPS (`gps`) | solo modelos G; sin registro | "not recorded"; incógnita 8 abierta |
| APRS (`aprs`, `aprs_rx`) | construido; sin registro | "not recorded" |
| Hotspot, split duplex, SFR | construido; sin registro | "not recorded" |
| USB / red USB (`usb`, `usb_network`) | construido; sin registro | "not recorded" |
| CPS de firmware abierto (`cps_openfw`), debuglink | sin registro | "not recorded" |
| Volumen desde el PC | sí, como en la DM-1701 (mismo camino de audio) | "Not checked on a radio" |
| Chino (`lang_zh`, `lang_default_zh`) | desactivado por defecto; extra de CI `chinese` compila | "off"; solo comprobación de compilación; "Untested on a radio" |
| iGate APRS, PPP, voice_capture, backlight_test, font_aa, audio_probe | desactivados por defecto | "off" |
| Receptor de aviación (`am_rx`), FM de difusión (`bcast_fm`) | no disponibles: el AT1846S es solo FM | "✕" (BOARD_UNSUPPORTED) |
| Vibración (`vibrate`) | no disponible: sin motor | "✕" |
| Fuentes grandes (`font_xl`, `font_big`) | no disponibles: panel de 160x128 | "✕" |
| Almacenamiento NAND (`nand_storage`) | no disponible: flash SPI NOR de 16 MB | "✕" |
| Traza de fallos (`fault_trace`) | no disponible: necesita UART de host | "✕" |
| Detección de versión 10 W | solo avisa en imagen de 5 W; no puede distinguir 5 W de 10 W | "unverified"; marcador sin confirmar |
| Distinguir MD-UV380, RT3S y MD-UV390 | no hay byte de modelo conocido | sin confirmar |

Fuente: docs/feature-matrix.md ("Checked on each radio", columna MD-UV380); boards/mduv380/config.mk; boards/mduv380/board.toml; docs/user/23-radios.md; docs/testing/mduv380-bringup.md; docs/spec/hardware-mduv380.md §§10, 14.

Teclas (23-radios): OK = menú verde, Back = rojo, Up/Down = flechas frontales, SK1 = Monitor, SK2 = A/B, PTT, mando de canal. Sin P1, P2, SK3 ni tecla superior/naranja: sin tecla de nivel de potencia, zonas ni emergencia. En el menú: zona con OK y 4; potencia con * y 1. Despertar de alarma/reposo: SK2 + PTT. La asignación de SK1/SK2 de arriba a abajo sigue a la DM-1701 y la imagen no lo afirma ("images", inferido).

## Pendiente o sin confirmar

- Estado contradictorio: "supported"/"run on radios by community testers" (board.toml, radios.json, 23-radios tabla, bringup Status) frente a "nothing has run on a radio" (hardware-mduv380, codec-mduv380, 23-radios sección MD-UV380, bringup "Chinese image").
- Lista de versiones stock: board.toml/radios.json listan 41; 23-radios solo menciona 18.11, 18.16, 19.06, 19.26, 19.74, 219.60 o 219.74.
- Marcador de 10 W (registro de seguridad 3, byte 0x1C = 0xF4): hardware-dm1701 (§9 y §13.2) lo trata como identificador del Plus 10 W ("seen, not used") mientras hardware-mduv380 lo da como sin confirmar y presente en al menos una radio de 5 W (#773).
- Posición de SK1: el dibujo la pone bajo PTT y los pasos dicen "encima" (board.toml, issue #203); hardware-mduv380 marca la entrada al bootloader como "unverified".
- Controlador de pantalla: radios.md "HX8302A (unverified)" frente a hardware-mduv380 (familia ST7735, como la DM-1701) y driver st7735 en board.mk.
- Potencia: board.toml "1 / 2 / 5 W (Plus: 10 W)" frente a los nueve niveles de 23-radios (50 mW a 5 W); potencias medidas "unverified".
- Lectura del teclado: hardware-mduv380 §5 dice activo bajo; hardware-dm1701 §10.1 describe filas altas/columnas con pull-down.
- Orden SK1/SK2, direcciones del codificador, divisor de batería 40.3, rangos del potenciómetro, curva de volumen, ganancia AF DMR del AT1846S (0x44 = 0x07EF), fracciones y factores k de potencia: todos abiertos (incógnitas 4-7, 9, 10).
- Tipos de panel: MADCTL/RGB-BGR y orientación del tipo 2 sin verificar.
- Bootloader: cadenas, comprobación de GPIO y regla de SP no leídas en una radio MD-UV380 ni RT3S; sin id de bootloader. Stub: `tested = false`.
- GPS: PA10/PA9, 9600 baudios, comportamiento de PA9 en radios sin GPS; chips de GPS y existencia del footprint "unverified".
- Códec en aire: solo verificado en emulador de host; voz DMR no probada en radio.
- VID/PID de la aplicación (no están en las imágenes), PB1/PB2, PWM del pitido en PC8: abiertos.
- Sin tabla de pines propia de la radio (solo la de la familia), sin página de migración propia, sin instrucciones de vuelta a stock, fila MD-UV380 ausente en la tabla de límites conocidos de feature-matrix.
- Reloj RTC: "unknown"; sin alimentación de respaldo conocida.
- Nada de esto ha sido probado por Brico-Hams.

## Fuentes

- boards/mduv380/board.toml
- boards/mduv380/board.mk
- boards/mduv380/config.mk
- boards/mduv380/pins.h
- boards/mduv380/memory.ld
- boards/uv380_family/pins.h
- data/radios.json (entrada "mduv380" y "planned")
- docs/spec/hardware-mduv380.md
- docs/spec/codec-mduv380.md (solo estado y nombres de versión)
- docs/testing/mduv380-bringup.md
- docs/feature-matrix.md
- docs/user/23-radios.md
- docs/spec/radios.md
- docs/spec/hardware-dm1701.md (§§1.4, 1.5, 13.2, secciones citadas por hardware-mduv380)
- docs/spec/codeplug-stock-tyt.md
- docs/spec/open-firmware-cps.md

Basado en documentación de RadioFoundry (MIT), Copyright (c) 2026 The RadioFoundry Authors, commit f28373b. No probado por Brico-Hams salvo que se indique.
