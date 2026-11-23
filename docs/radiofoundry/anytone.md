# Anytone AT-D868UV / AT-D878UV / AT-D578UV

## Resumen

- **Estado:** "in-development" (valor asignado por el encargo: la familia no tiene directorio de placa ni entrada de radio en `radios.json`). Las fuentes la listan como "in_progress" (PR #291) en la sección "planned" de `radios.json`; ver "Pendiente o sin confirmar". La propia página de hardware dice que RadioFoundry no tiene placa Anytone: solo recoge hechos, lo que necesitaría un port y lo que falta.
- **También vendida como:** BTECH DMR-6X2, Alinco DJ-MD5, Radioddity GD-AT10G (misma entrada que AT-D868UV / AT-D878UV / AT-D878UVII Plus). BTECH DMR-6X2 PRO ("planned"; construida sobre la AT-D878UVII Plus). BridgeCom Maverick ("planned"; vendida como AT-D878UV mejorada). La 878 y la DMR-6X2 serían el mismo hardware ("unverified").
- **Modelos cubiertos:** AT-D868UV, AT-D878UV / UV PLUS / 878UVII PLUS, y el móvil AT-D578UV / PLUS / PRO (entrada separada "in_progress", PR #291).
- **Qué funciona:** no hay firmware RadioFoundry para esta familia; no hay nada probado en la radio. Solo hay hechos de hardware documentados, con niveles "datasheet" y "unverified".
- **Qué está abierto:** plataforma MCU GD32F30x (y AT32F43x para las 578 tardías), controlador del chip DMR SCT3258, controlador de NAND SPI, transporte paralelo 8080 para la pantalla, protocolo de actualización Anytone, mapas de pines de 878 y 578, y varias preguntas de la sección 6 de la página de hardware.
- Nota de uso de otras radios: la AT-D878UV aparece como radio de prueba (par en el aire) en los registros de bring-up de DM-32UV y MD-380, y como ejemplo medido en la guía de curva de retroiluminación; eso no equivale a un port Anytone.

## Hardware

| Elemento | AT-D868UV | AT-D878UV / UV PLUS, 878UVII PLUS | AT-D578UV / PLUS / PRO (móvil) |
|---|---|---|---|
| MCU | GD32F303VET6 (512 KB flash, 64 KB RAM) en V1 y V2 tempranas; GD32F303VGT6 (1 MB, 96 KB) en V2 tardías | GD32F303VGT6. 878UVII: "not found" | GD32F303VKT6 (3 MB flash, 96 KB RAM) hasta 2022-07-01; después Artery AT32F435/437 |
| Baseband DMR | Sicomm SCT3258 (CML Microcircuits lo vende como SCT3258TD) | SCT3258 | SCT3258 |
| Vocoder | dentro del SCT3258, sin chip DVSI aparte | igual | igual |
| Códec de audio | TI TLV320AIC3204, I2S al SCT3258 | igual | igual |
| Transceptor RF | AT1846S, TCXO de 26 MHz | AT1846S | 4× QA4818N (compatibles pin a pin con AT1846S): dos como osciladores locales VFO A/B y dos como receptores; doble recepción real |
| Flash externa | NAND SPI de 1 Gbit, Toshiba TC58CVG0S3HRAIG (V2) | 1 Gbit; 878UVII: 2 Gbit (el firmware del fabricante no arranca con 1 Gbit) | 2 Gbit TC58CVG1S3HRAIG |
| FM broadcast | RDA5802N | RDA5802N | RDA5802N |
| PA | 2× NXP AFT05MS006 | igual | 2× AFT05MP075N |
| Ampli de audio | HM8872 | HM8872 | 2× YD1517P, push-pull |
| GPS | en algunas unidades (otras páginas dicen que algunas no lo tienen); USART1, 9600 baud, NMEA | ATGM336H o T3RV1 (GPS + BDS) | ATGM336H |
| Bluetooth | ninguno | PLUS: módulo Beken BK3260; 878UVII: placa hija con Bluetooth y receptor FSK para APRS, firmware propio ("BHT_BOARD") | PLUS: la misma placa hija; módulo "BT01" |
| Pantalla | compatible ST7735S, 128×160, RGB565, bus paralelo 8080 de 8 bits | TFT color de 1,77", 160×128 ("unverified", por el tamaño); controlador no encontrado | no encontrada |
| Acelerómetro | NXP MMA8653FC (I2C 0x1D, WHO_AM_I 0x5A); el firmware lo sondea, puede no estar montado | no comprobado | no comprobado |
| Otros MCU | ninguno conocido | placa hija BT/APRS | placa BT/APRS y un MCU pequeño en el micrófono |

Fuente: docs/spec/hardware-anytone.md §1.

Datos adicionales:

- Arquitectura MCU: GD32F303 es la familia nombrada; la fuente no declara arquitectura de CPU (el bootloader/imagen se describe como "Cortex-M image"). Los demás detalles de arquitectura: no confirmado en las fuentes.
- El 868UV trae dos líneas de firmware, 1.xx y 2.xx (paquete "D868UVE-FW-1.40&2.40"); el paquete no dice a qué hardware corresponde cada una (probablemente la versión de placa, "unverified").
- Bandas y potencia de salida: no confirmado en las fuentes. Solo hay tablas de calibración por MHz para 400–480 MHz y 136–174 MHz (ver Calibración).
- Fuente: docs/spec/hardware-anytone.md §1, §4.4.

### Chip SCT3258 (nivel "datasheet" salvo indicación)

| Elemento | Dato |
|---|---|
| Encapsulado | QFN64; núcleo 1,2 V, E/S 2,5–3,3 V |
| Reloj | entrada de 12.288 MHz; PLL interno hasta 110.592 MHz |
| Puerto host (HPI) | bus paralelo asíncrono de 8 bits, temporización Intel o Motorola (PIO1 en reset: bajo = Intel); línea de handshake HOBIB; FIFO de 64 palabras |
| Audio | dos puertos serie: uno al códec (I2S, 16 bits estéreo, 24 kHz) y otro para un vocoder externo opcional |
| Firmware | en la flash propia del chip: aplicación y varias imágenes de vocoder, activadas por chip con archivos de "Activation" |
| Salida de slot | PIO3 puede dar una señal de slot de 60 ms (alto = slot 1) |

Fuente: docs/spec/hardware-anytone.md §2.1.

- Tras cada reset el chip necesita un bloque de arranque de Sicomm enviado por el MCU; RadioFoundry no puede distribuirlo, así que tendría que venir de la propia radio del usuario (no se detallan aquí procedimientos). Fuente: docs/spec/hardware-anytone.md §2.2.
- Modos DMR del chip: "easy mode" (capa 3; el firmware del fabricante lo usa para voz) y "layer 2 mode" (el MCU construye LC y datos; tramas cada 60 ms). Encaje con RadioFoundry: llamadas de voz, alias de talker y GPS embebido "Yes"; CSBK y datos "Likely" (por confirmar); privacidad básica y puente de voz hotspot "no" salvo que se pueda pasar la voz codificada en modo DMR (por confirmar en la radio). Fuente: docs/spec/hardware-anytone.md §2.3–§2.5.

## Mapa de memoria

- **Flash de programa del MCU:** tamaños por modelo en la tabla de Hardware (512 KB / 1 MB / 3 MB según MCU). Bootloader propio de Anytone en flash interna 0x08000000–0x08003FFF; la aplicación empieza en 0x08004000 (868/878) o 0x08006000 (578). Fuente: docs/spec/hardware-anytone.md §3, §6 punto 4.
- **RAM:** 64 KB (GD32F303VET6) o 96 KB (VGT6 / VKT6). Mapa de RAM: no confirmado en las fuentes.
- **Flash de datos (NAND SPI externa):** 1 Gbit (868, 878), 2 Gbit (878UVII, 578). Regiones conocidas:

| Región | Dirección | Contenido |
|---|---|---|
| Calibración primaria | 0x02F60000 | ~1,5 KB de bloques pequeños en offsets fijos |
| Calibración de respaldo | 0x02F80000 | se usa si la primaria falla su comprobación |
| Ajustes de la radio | 0x02501000 y 0x02521000 | registro de 34 bytes en pareja A/B |

Fuente: docs/spec/hardware-anytone.md §4.4.

- La imagen de actualización se deja en la flash externa y se instala en el siguiente arranque (§3). Mapa completo de la NAND: no confirmado en las fuentes. No hay `memory.ld` ni `board.toml` para esta familia.

## Pines

Solo hay mapa de pines del AT-D868UV (V2.40), y está marcado "not confirmed on a radio (unverified)". Los mapas de la 878 y la 578 no están registrados.

| Bus / función | Pines |
|---|---|
| Puerto host SCT3258 (HPI) | datos PD8–PD15; HCSN PD2, HWRN PD3, HRDN PD4 (activos en bajo); HOBIB PD5 (entrada, bajo = hay datos) |
| Control SCT3258 | RSTN PD6; strap PIO1 PC12; enables PA8, PC6 |
| LCD (8080, 8 bits) | datos PE7–PE14 (bit 0 en PE7); RS/DC PB10; CS PB12; WR PB13; RD PE15 (alto); RESET PB11 |
| Teclado | líneas de excitación PE7–PE14 (compartidas con el bus LCD); sentido con pull-up: PA10, PA14, PE1, PB1, PB2, PC5 |
| Selector de canal | PC8, PC9 (cuadratura, EXTI en ambos flancos) |
| AT1846S | SCLK PB3, SDIO PB4, SEN PB5 (activo en bajo); 3 hilos, dirección de 8 bits y datos de 16 |
| NAND SPI | CS PB8, CLK PB14, MOSI/IO0 PB15, MISO/IO1 PA15; modo 0, lectura de salida dual |
| I2C | SCL PB6, SDA PB7; dispositivos 0x10 (RDA5802) y 0x1D (MMA8653FC) |
| UART GPS | USART1: TX PA2, RX PA3, 9600 baud |
| USB | PA11, PA12 (USB FS device), CDC serie |
| PA4 | DAC canal 1 (12 bits): nivel de potencia TX |
| PA5 | DAC canal 2 (configurado, uso no visto) |
| PA6 / PB0 | PWM de 12 bits (TIMER2 canales 0 / 2); probablemente retroiluminación y una tensión de sintonía (no comprobado, "unverified") |
| PB9 | PWM (TIMER3 canal 3); probablemente salida de tono |
| PC0, PC1, PC2 | ADC canales 10, 11, 12 (tensión de batería y otros) |
| PD0 | entrada con interrupción, activa solo al transmitir; probablemente la señal de slot PIO3 |
| PA0 | entrada con pull-up leída al arrancar (tecla de encendido o despertar, "unverified") |
| PA7, PE0 | salidas con el generador de tonos y cambios RX/TX; PA7 probablemente habilita el ampli |
| PA1, PC3, PC4, PC13, PD1, PD7, PC7, PE2–PE6 | salidas de función no identificada |

Fuente: docs/spec/hardware-anytone.md §4.1, §4.3. Nota: la V1.40 usa los mismos buses y pines, con algunas entradas de tecla distintas y salidas extra PC10 y PC11 (no confirmado).

Ejemplo de retroiluminación (AT-D878UV, ejemplo de método de medida, no tabla de pines): TIMER7, salida complementaria del canal 1, reloj de timer 120 MHz, prescaler 3, recarga 4095, 7324 Hz. Fuente: docs/testing/backlight-curve.md.

## Instalación y recuperación

| Elemento | Dato |
|---|---|
| Enlace con el PC | USB nativo del MCU, puerto serie CDC; cable USB normal |
| Modo de actualización del MCU 868/878 | mantener PTT + PF3 (tecla superior) al encender; el LED rojo parpadea |
| Modo de actualización del MCU 578 | mantener MENU + EXIT al encender (o al apagar); parpadea el LED de estado; permanece en modo actualización hasta escribir una |
| Herramienta del fabricante | CPS → Tool → Firmware and Icon Update ("QX_Firmware_Update"): abre un `.spi`, muestra modelo y versión, 921600 baud |
| Archivos de actualización | tres por actualización: `.spi`, `.CDI`, `.CDD` (carga útil) |
| Tras actualizar | "MCU reboot": PTT + PF1 al encender (578: P2 + mando de canal), confirmar y poner fecha y hora; inicializa la radio y borra el codeplug |
| Cifrado / firma | ninguno en las imágenes examinadas (imagen Cortex-M plana); la opción "Encrypt" aparece atenuada en la herramienta |
| Bootloader | el propio de Anytone (flash interna 0x08000000–0x08003FFF); id del bootloader: no confirmado en las fuentes |
| SWD | pads "AF" junto al MCU; una conversión 868 → 878 documentada leyó y escribió la flash interna con ST-LINK, sin protección de lectura en esas radios ("unverified" en radios.md). Recuperación de una mala escritura: mantener NRST (pin 14 del MCU) en bajo. La aplicación del fabricante deshabilita SWJ al inicio, por lo que hay que conectar con NRST en bajo |
| Actualización del SCT3258 | "Boot Mode for Sct": # + tecla superior al encender; la herramienta de Sicomm habla por el puerto COM de la radio |
| ROM bootloader del MCU | no se sabe si BOOT0 es accesible en la placa |

Fuente: docs/spec/hardware-anytone.md §3.

- **Versiones de stock citadas** (paquetes del fabricante, Anytone / BridgeCom): D868UVE FW 1.40 y 2.40; D878UV PLUS y D878UVII PLUS 3.08N (2025-06-14); D578UV PLUS 2.08 (2024-06-19); AT-D578 PRO 1.21. Imágenes .CDD: D878UV 3.08n y D878UVII 3.08n; D578UV2 GD 2.08 y AT 2.08 (la 578 tiene imágenes GD y AT separadas y el CPS rechaza la equivocada). Fuente: docs/spec/hardware-anytone.md §3 y "Sources".
- **Requisitos de copia de seguridad:** no hay procedimiento propio. Las fuentes avisan de que la actualización del fabricante borra el codeplug; y de que la calibración está en la NAND (ver sección siguiente). Leer la calibración por USB antes de instalar RadioFoundry "no está confirmado".
- **Volver a stock:** no confirmado en las fuentes (no hay documento de bring-up, migración ni retorno a stock para esta familia).
- **Voz DMR y códec:** el vocoder corre dentro del SCT3258. No hay un códec de voz de usuario como en otras radios; sí se necesita un bloque de arranque de Sicomm que tendría que proceder de la propia radio del usuario. Versiones de stock aceptadas: no confirmado en las fuentes (no hay página de códec).

## Calibración y datos que no se deben tocar

- La calibración de la radio vive en la NAND SPI: copia primaria en 0x02F60000 y de respaldo en 0x02F80000. Incluye cuatro tablas de 81 bytes (un valor por MHz, 400–480 MHz) y cuatro de 39 bytes (136–174 MHz), una de cada por nivel de potencia TX; de ahí sale el valor del DAC de potencia.
- Un port debe leer esta calibración de la NAND de la propia radio y nunca sobrescribirla. Registro de ajustes (34 bytes) en 0x02501000 y 0x02521000.
- No hay `flash.protect` de `board.toml` para esta familia. Los valores por radio del AT1846S vienen de la radio del usuario y su calibración.

Fuente: docs/spec/hardware-anytone.md §4.4, §4.5, §5.

## Codeplug y migración

- No hay páginas de codeplug de stock, CPS de stock ni migración para Anytone en las fuentes; el formato de codeplug de Anytone: no confirmado.
- El CPS del fabricante se usa para actualizar firmware; la actualización "MCU reboot" borra el codeplug. Si el protocolo de programación del fabricante direcciona la NAND directamente (notas de herramientas públicas usan direcciones de 32 bits en ese rango), la calibración podría leerse por USB: "no confirmado".
- RadioFoundry usa qdmr como CPS (user/22-glossary.md), pero ninguna fuente afirma soporte de qdmr para Anytone.
- Privacidad básica "Anytone" (clave de 16 bits, 0 a 65535): existe como función del núcleo de RadioFoundry (clave solo en RAM por el enlace de depuración, y en Ajustes > Privacy), pero en esta baseband no podría aplicarse porque el MCU no ve los bits de voz (ver Funciones). La clave Anytone no admite datos: con ella la radio no envía mensajes de texto ni otros datos. Fuente: docs/user/09-dmr.md, docs/spec/dmr-data.md, docs/spec/hardware-anytone.md §2.4.

## Funciones

| Función | Estado | Nivel de evidencia |
|---|---|---|
| Firmware RadioFoundry en la radio | no hay placa; port "in_progress" (PR #291) | no confirmado en las fuentes (sin pruebas) |
| Modo de actualización USB CDC | documentado en el fabricante | "unverified" (radios.md) / descrito en hardware-anytone.md §3 |
| SWD sin protección de lectura | en unidades documentadas | "unverified" |
| Voz DMR (baseband SCT3258 con vocoder interno) | requiere bloque de arranque aportado por el usuario; no probado | "datasheet" / "unverified" |
| Llamadas de voz, alias de talker, GPS embebido | "Yes" (encaje en modo capa 2) | análisis; no probado |
| CSBK, cabeceras de datos, SMS/IP/LRRP/ARS | "Likely"; por confirmar | no confirmado |
| Privacidad básica (Motorola / Anytone) | no posible en la baseband salvo paso de voz codificada en DMR | "unverified" |
| Puente de voz hotspot / MMDVM | no, salvo paso de voz codificada en DMR | por confirmar |
| Doble recepción (AT-D578UV) | hardware con 2 receptores; sin soporte, no hay placa | "unverified" |
| Controlador AT1846S | ya existe en RadioFoundry; transporte de 3 hilos por GPIO nuevo | no probado en esta radio |
| Controlador de pantalla `st7735` | cubre el controlador; falta transporte 8080 | no probado en esta radio |
| Calibración (lector de solo lectura de la NAND) | trabajo nuevo | sin hacer |

Fuente: docs/spec/hardware-anytone.md §2.4, §5; docs/spec/radios.md; docs/user/23-radios.md. La matriz de funciones (feature-matrix.md) no tiene columna Anytone; sus niveles ("not recorded", "(seed)", "pass") no aplican a esta familia.

## Pendiente o sin confirmar

- Estado: radios.json "planned" dice "in_progress" (PR #291); hardware-anytone.md dice "facts only, RadioFoundry has no Anytone board". Se asignó "in-development".
- Contradicción: radios.md dice sobre cifrado/firma "not documented, images not examined (unverified)"; hardware-anytone.md §3 dice que las imágenes examinadas no tienen cifrado ni firma.
- Discrepancia de MCU: radios.md da GD32F303VGT6 para la familia y VET6 solo en 868 tempranas; hardware-anytone.md distingue VET6/VGT6 en 868 y VGT6 en 878 (878UVII "not found").
- Discrepancia de soporte: user/23-radios.md dice que no hay placa ni soporte de la 578, mientras radios.json la lista "in_progress" (PR #291). Además backlight-curve.md usa mediciones del AT-D878UV (panel "variant 1") y dm32-bringup.md cita la 878 solo como par en el aire.
- Pantalla de la 878: "unverified" en hardware-anytone.md frente a una "variant 1 panel" en backlight-curve.md; controlador no encontrado.
- Preguntas abiertas de hardware-anytone.md §6: versión de placa del 868UV, salidas no identificadas, mapas de pines 878/578/AT32F43x, formato .CDD (tráiler de la 878, comprobación de identidad), modos del bloque de arranque, paso de voz codificada en DMR, tipos de datos de `DIGC_DATA_FRAME`, lectura de calibración por USB, protección de lectura en producción actual, BOOT0, MCU de la 878UVII.
- No hay: tabla de pines de 878/578, bandas, potencia, id del bootloader, procedimiento de vuelta a stock, página de códec, documento de bring-up, migración, codeplug de stock.

## Fuentes

- docs/spec/hardware-anytone.md
- data/radios.json (sección "planned")
- docs/spec/radios.md
- docs/user/23-radios.md
- docs/feature-matrix.md (leyenda; sin columna Anytone)
- docs/user/09-dmr.md
- docs/spec/dmr-data.md
- docs/user/22-glossary.md
- docs/testing/backlight-curve.md
- docs/testing/dm32-bringup.md
- docs/testing/md380-bringup.md

Basado en documentación de RadioFoundry (MIT), Copyright (c) 2026 The RadioFoundry Authors, commit f28373b. No probado por Brico-Hams salvo que se indique.
