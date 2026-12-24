# Pruebas físicas CAT multirradio (RadiCodex by BricoHams)

Autores: Anatol Emilio Lopez Maitchovcow EA5KAO, Diego Roca EA5JEF y Pedro
Roca, fundadores y miembros directivos de Bricohams.
Información: <https://bricohams.org> y <https://bricohams.com>.

Checklist para probar con radios reales el CAT de la APK: la pantalla
**CAT Quansheng** (UV-K5 con firmware Bricohams) y la pantalla **Bricohams CAT
multirradio** (FT-817/818, FT-857/897, IC-705, FTX-1, (tr)uSDX y QRP Labs
QMX/QDX). Rellénala
mientras haces las pruebas. Una radio solo queda **certificada para su uso**
cuando todas sus filas obligatorias (marcadas con ★) están en `OK` y su fila
de la tabla final está firmada.

Los tests automáticos de la APK solo prueban los codificadores y
decodificadores contra los manuales de los fabricantes. Que esos tests pasen
**no es** una prueba en hardware: aquí solo cuenta lo comprobado con la radio.

## 1. Identificación de la entrega probada

| Campo | Valor |
| --- | --- |
| Versión APK (`versionName`) | |
| Commit (`git rev-parse HEAD`) | |
| SHA-256 del APK instalado | |
| Móvil (modelo y versión de Android) | |
| Cable / adaptador USB-OTG | |
| Interfaz de audio (si se usa) | |
| Fecha de inicio | |
| Operador (indicativo) | |

Valores de cada casilla de resultado: `OK`, `FALLO` (describe qué pasó en
Observaciones), `N/A` (la radio no tiene la función) o `NO PROBADO`. Nunca
conviertas un `NO PROBADO` en `OK`.

## 2. Seguridad antes de empezar

- Transmite siempre sobre **carga ficticia** o con la antena adecuada, en una
  frecuencia libre y con tu indicativo. La APK exige un indicativo válido
  antes de cualquier prueba de PTT o envío SSTV.
- Potencia mínima en todas las pruebas de PTT.
- Ten a mano un segundo receptor o SDR para comprobar las transmisiones.

## 3. Pruebas comunes (repetir con cada radio)

| # | Prueba | Cómo se comprueba |
| --- | --- | --- |
| C1 ★ | Detección USB | El puerto aparece en "Elegir dispositivo USB" (FTX-1: puerto 0 = Enhanced COM; IC-705: anota qué puerto responde). |
| C2 ★ | Conectar e identificar | Se muestra el modelo/ID correcto sin error. |
| C3 ★ | Leer frecuencia y modo (VFO A) | Coincide con la pantalla de la radio. |
| C4 ★ | Cambiar frecuencia VFO A | La radio cambia y la APK confirma la relectura. |
| C5 | Cambiar frecuencia VFO B | VFO B cambia; en IC-705/FTX-1 el VFO A no se mueve; en FT-8x7 se nota un salto breve de VFO. |
| C6 ★ | Cambiar modo (USB, LSB, CW, FM, AM) | Cada modo se refleja en la radio. |
| C7 ★ | PTT 3 s (carga ficticia) | La radio pasa a TX y vuelve a RX sola a los 3 s. |
| C8 | Split ON/OFF | El indicador de split de la radio cambia. |
| C9 | Leer memorias | Compara 3 canales (frecuencia, modo y nombre) y un canal vacío (no debe aparecer). |
| C10 | Tocar una memoria | La radio sintoniza esa frecuencia y modo. |
| C11 ★ | Desconectar el cable en mitad de la sesión | La APK avisa; la radio no queda en TX. |
| C12 ★ | Salir de la pantalla con PTT o seguimiento activo | PTT liberado y split desactivado. |
| C13 | Seguimiento de un pase real (Doppler) | RX corregido durante todo el pase; TX (subida) en VFO B con split; audio inteligible en el TCA. Anota satélite y hora. |
| C14 | SSTV TX | Imagen decodificada en el segundo receptor. Anota el modo. |
| C15 | SSTV RX | Imagen recibida y decodificada en la APK. |

## 4. Particularidades por radio

### Quansheng UV-K5 con firmware Bricohams (pantalla CAT Quansheng, regresión)

La pantalla original no cambia; comprueba que sigue funcionando igual.

| # | Prueba | Resultado | Firma | Observaciones |
| --- | --- | --- | --- | --- |
| Q1 ★ | Conectar, consultar y sintonizar (SAT RX) | | | |
| Q2 ★ | Seguimiento Doppler en un pase | | | |
| Q3 | SSTV TX con PTT armado (tecla 9) | | | |

### Yaesu FT-817 / FT-817ND / FT-818ND

Ajustes de la radio: menú CAT RATE igual al baudio de la APK (por defecto 4800);
el protocolo usa 8 bits, sin paridad y 2 bits de parada. Cable CAT con
adaptador USB-serie (CH340, CP210x, FTDI o PL2303). El protocolo de 5 bytes no
tiene orden para leer memorias, así que C9 y C10 son `N/A`. Es una radio
semidúplex: en satélite se corrige el RX y la subida se reprograma en el VFO B
como mucho cada 5 s.

| Prueba | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C11 | C12 | C13 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FT-817/817ND | | | | | | | | | | | | | |
| FT-818ND | | | | | | | | | | | | | |

Firmware/versión: ______  Firma: ______  Observaciones: ______

### Yaesu FT-857 / FT-857D y FT-897 / FT-897D

Mismo protocolo y ajustes que el FT-817 (menú CAT RATE, 2 bits de parada);
C9 y C10 son `N/A`.

| Prueba | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C11 | C12 | C13 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FT-857/857D | | | | | | | | | | | | | |
| FT-897/897D | | | | | | | | | | | | | |

Firmware/versión: ______  Firma: ______  Observaciones: ______

### Icom IC-705

Ajustes: dirección CI-V A4h (o la que indiques en la APK); prueba con
"CI-V USB Echo Back" en ON y en OFF y con "CI-V Transceive" en ON (al girar el
dial, la APK debe ignorar esas tramas). Por USB la radio crea dos puertos
serie; anota cuál responde al CAT.

| C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | C10 | C11 | C12 | C13 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | | | | |

| # | Prueba específica | Resultado |
| --- | --- | --- |
| I1 ★ | Echo Back ON y OFF: ambas funcionan | |
| I2 | Transceive ON: girar el dial no rompe la sesión | |
| I3 | Nombre de memoria leído completo (16 caracteres) | |
| I4 | Tarjeta "Medidor y transmisión": la barra S sigue a la señal y el estado pasa a "transmitiendo" con la prueba PTT | |
| I5 | Potencia de salida: el deslizador cambia la potencia de la banda activa y se confirma | |
| I6 | "Modo DATA activado" coincide con el indicador DATA de la radio | |
| I7 | Satélite con subida: VFO A = bajada y VFO B = subida con split, sin mover la pantalla; sin subida no se toca el VFO B | |

Firmware: ______  Puerto que responde: ______  Firma: ______

### Yaesu FTX-1

Ajustes: firmware MAIN 1.08 o posterior (sin ella el CAT no funciona); menú
CAT-1 RATE igual al baudio de la APK (por defecto 38400); puerto USB
**Enhanced COM (CAT-1)**. VFO A = lado MAIN y VFO B = lado SUB.

| C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | C10 | C11 | C12 | C13 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | | | | |

| # | Prueba específica | Resultado |
| --- | --- | --- |
| X1 ★ | ID leído = 0840 | |
| X2 | Etiqueta (tag) de memoria leída | |
| X3 | Split ON con TX en SUB durante un pase | |

Firmware MAIN: ______  Firma: ______

### (tr)uSDX

Ajustes: firmware 2.00t o posterior a 115200 baudios; las anteriores, a 38400 (la APK prueba la otra velocidad si no hay respuesta).
Solo HF de 80 a 10 m: C13 es `N/A`. Un solo VFO y sin memorias: C5, C8, C9 y
C10 son `N/A`. El audio SSTV va por el mismo cable USB (streaming CAT de
DL2MAN): no hace falta cable de audio.

| C1 | C2 | C3 | C4 | C6 | C7 | C11 | C12 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | |

| # | Prueba específica | Resultado |
| --- | --- | --- |
| T1 ★ | Al conectar no entra en TX (RTS bajo, DTR alto) | |
| T2 ★ | ID leído = 020 | |
| T3 | SSTV TX por streaming CAT decodificado en otro receptor | |
| T4 | SSTV RX por streaming CAT decodificado en la APK | |
| T5 ★ | Tras enviar SSTV la radio vuelve a RX y se desactiva el streaming | |

Firmware: ______  Firma: ______

### QRP Labs QMX / QMX+ y QDX / QDX-M

Puerto COM virtual por USB: la velocidad no importa. El QMX ofrece hasta tres
puertos serie; anota en C1 cuál responde. Solo HF: C13 es `N/A`. Sin memorias:
C9 y C10 son `N/A`. El QDX solo tiene USB y LSB; en C6, CW, FM y AM deben dar
error sin cambiar la radio. El QMX no tiene FM. Para SSTV, el audio va por la
tarjeta de sonido USB de la radio, si Android la elige; si no, por el audio del
móvil.

| C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C11 | C12 | C14 | C15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | |

| # | Prueba específica | Resultado |
| --- | --- | --- |
| Q1 ★ | Al conectar no entra en TX y no aparece el modo terminal (la APK nunca envía retorno de carro) | |
| Q2 ★ | QMX: el ID muestra la versión de firmware (`VN`). QDX: ID 020 | |
| Q3 ★ | PTT: la APK confirma TX y RX leyendo `TQ` | |
| Q4 | QDX: elegir USB deja la radio en USB (el QDX responde con el código 3, y la APK lo interpreta como USB) | |
| Q5 | Digitales: FT8 → frecuencia y USB en la radio | |

Modelo y firmware: ______  Firma: ______

## 5. Verificación previa desde el PC (protocolo, no APK)

El 01-11-2026 se enviaron desde un PC con Windows (pyserial) las mismas cadenas
que generan los codificadores de la APK. Esto valida el **protocolo** con la
radio real, no la APK en el móvil: las filas C1-C15 siguen pendientes.

| Radio | Puerto | Comprobado | Resultado |
| --- | --- | --- | --- |
| FTX-1 | CP2105 Enhanced COM (CAT-1), 38400, 1 y 2 bits de parada | `ID` = 0840; `FA`/`FB` leer y escribir; `MD0` leer y escribir; `ST` 1/0; `TX` leer; `MR`/`MT` canales 1-5 (frecuencia, modo FM y etiqueta) | OK, estado original restaurado |
| (tr)uSDX | CH340, **38400** (esta unidad tiene firmware anterior a 2.00t; a 115200 solo devuelve basura) | `ID` = 020; `FA` leer y escribir; `MD` leer y escribir. Al abrir el puerto envía una trama `IF` espontánea que la APK descarta | OK, estado original restaurado |

PTT sobre carga ficticia (01-11-2026, con permiso del operador):

| Radio | Comprobado | Resultado |
| --- | --- | --- |
| FTX-1 | `TX1;` → `TX;` responde `TX1`; `TX0;` → `TX0` | OK |
| (tr)uSDX | `TX0;` / `RX;` aceptados; su trama `IF` no indica TX. El operador vio la radio entrar en TX y volver a RX | OK (confirmación visual) |
| (tr)uSDX streaming | 3 s de tono a 1000 Hz con `UA2;TX0;US…;RX;UA0;` a 38400: el envío tardó 9 s (~3840 muestras/s frente a las 11520 necesarias). La radio vuelve a RX y responde después | A 38400 **no sirve** para SSTV; la APK solo usa el streaming a 115200 y si no, el audio del móvil por el jack de micro |

La APK prueba sola 38400 si el (tr)uSDX no responde a 115200, y al revés.

### (tr)uSDX actualizado a la beta R2.00x (01-11-2026)

Firmware personal de DL2MAN cargado por USB con avrdude (`-c arduino -p m328p
-b 115200`, Optiboot 7.0, firma 1E 95 0F, escritura verificada, fusibles sin
tocar). La actualización devuelve los ajustes a fábrica: hay que volver a poner
8.2 PA Bias max, 8.3 Ref Frequency, 8.6 Rshunt y 8.7 LPF Config (Classic).
Antes de cada actualización conviene guardar la EEPROM (`-U eeprom:r:copia.hex:i`).

| Prueba | Resultado |
| --- | --- |
| CAT a 115200: `ID` = 020, `FA` 7,074 MHz, `MD` 2 | OK |
| Streaming RX (`UA2;`): unos 8.200 bytes/s, por encima de las 7.825 muestras/s | OK |
| Streaming TX (carga ficticia): 3 s de tono enviados en 3,0 s, TX visto en la radio, vuelve a RX | OK. El CAT tarda ~1 s en responder tras el streaming; la APK espera ese segundo |

### FTX-1: escritura de memorias (02-11-2026)

Probado desde el PC con las mismas cadenas que genera la APK, por el puerto
CAT-2 (Standard COM, 4800 baudios):

| Prueba | Resultado |
| --- | --- |
| Canales 1-411 ocupados, 412 vacío (`MR` responde `?;`) | OK |
| `MW`, `MT` y `MZ` en el canal vacío 412: ISS, RX 145,800 FM, TX 437,800 en split; relectura `MR`/`MT`/`MZ` idéntica | OK (el canal 412 queda con ISS de prueba) |
| `MZ` simplex: la radio responde `0` + frecuencia de RX, y acepta escribirlo así | OK |

Hallazgo: tras una ráfaga larga de lecturas `MR` por el puerto **CAT-1**
(Enhanced COM, 38400) ese puerto dejó de responder, mientras CAT-2 seguía
funcionando. Apagar y encender la radio debería recuperarlo; pendiente de
confirmar.

### FTX-1 y RadiCodex 1.8.0 por la estación remota (24-12-2026)

FTX-1 Optima por USB, Hamlib 4.7.2; teléfono Samsung SM-G780G con Android 13 y
el APK 1.8.0 publicado. Desde el teléfono solo se registró una
transmisión, de alrededor de 1 s, a 5 W en 7.074,05 kHz. El primer preflight
con TX, a 5 W en 7.084 kHz, queda **sin validar**: ver la tabla.

| Prueba | Resultado |
| --- | --- |
| Lectura de frecuencia, modo, potencia y S-meter | OK. La potencia leída siguió el mando de la radio (11 → 16 → 5 W) |
| Recepción FT8 en 7,074 MHz | OK. 33 decodificaciones en 45 s |
| Alta del teléfono con QR | OK |
| Consola en el teléfono | OK. Radio conectada, 13 ms de latencia |
| Notificación con «Desconectar» | OK, presente. El botón no se ha pulsado |
| Pantalla apagada 20 s | Se mantienen el servicio y las conexiones. No se ha comprobado si el audio se oye |
| Reinicio de la estación con la consola abierta | OK. El teléfono se reconecta solo, en torno a un minuto. Queda en pantalla un aviso antiguo de «Otro operador tiene el control» |
| Audio RX en el teléfono, pantalla encendida | Llega: búfer de 172 ms y 0 cortes. Falta la confirmación de oído |
| Audio RX con la pantalla apagada | Sin resultado: el teléfono salió de la Wi-Fi durante la prueba, causa por aclarar |
| Preflight: RX, 20 menús leídos y uno escrito y restaurado | OK |
| Preflight: voz | OK. 3 s, 5 W, ROE 1,0, vuelta a RX en 0,45 s |
| Preflight: FT8 y FT4 | **No válido.** El programa cortó cada una a los 0,4 s y las dio por buenas. Corregido; hay que repetirlo |
| Segundo preflight: voz | OK. 3 s, 5 W, ROE 1,0 |
| Segundo preflight: FT8 | **Fallo.** La protección de la estación cortó por ROE alta a los 4,7 s, a 5 W en 7.084 kHz. La última ROE finita leída fue 1,34. Causa por revisar en la antena |
| Segundo preflight: FT4 | No se probó, por el fallo anterior |
| Tercer preflight (ATAS sintonizada en 7.084 kHz): voz | **Fallo.** 3 s, 5 W. RM6 dio 255 (fondo de escala) en al menos una lectura y ROE 1,0 en otras. Sin aclarar si es la antena o el medidor |
| Tercer preflight: FT8 y FT4 | No se probaron, por el fallo anterior |
| Cuarto preflight, solo voz (16:22, hora local) | **Fallo.** PO = 0 durante unos 2,5 s; después, una lectura con PO bruto 56, ROE 255 y ALC 138. El audio salía tarde |
| Causa del audio tardío (Windows) | El reproductor se arrancaba después de pulsar el PTT (unos 2 s). Ahora está preparado antes: 0,1–0,4 s medidos con silencio. **Falta repetir la voz y FT8/FT4 en la radio** |
| Preflight 5 (17:42): voz, FT8 y FT4 | Las tres transmitieron sin cortes (4, 15 y 7 s, a 5 W) y la radio volvió a RX, pero **no vale**: no se leyó ni potencia, ni ROE, ni ALC, y falló la lectura del menú |
| Causa de las medidas perdidas | Con una respuesta CAT sin leer, Hamlib 4.7.2 entrega todas las siguientes un puesto tarde y no se recupera solo. Reproducido en la FTX-1 (solo lectura). No se sabe qué dejó la primera respuesta sin leer |
| Corrección | La estación detecta la respuesta que no toca: en RX vacía la cola (2,2 s) y en TX repite la pregunta (0,15 s con dos de retraso). Comprobado en la radio en RX; en TX, solo simulado |
| Protección nueva | TX remota sin lectura de ROE durante 3 s: se corta. Un preflight sin ninguna lectura de ROE suspende. Repetido en el preflight 6 |
| Preflight 6 (18:30): RX, audio, 20 menús leídos y uno escrito y restaurado | OK |
| Preflight 6: voz | **Fallo.** PO bruto 56 y 47, ROE 255 y ALC 138 y 133. El aviso Hi-SWR **de la propia radio** estaba activo en las dos lecturas. Cortado a los 2 s; vuelta a RX en 0,45 s |
| Preflight 6: FT8 y FT4 | No se probaron, por el fallo anterior |
| Preflight 7 (18:32, ATAS sintonizada según el titular): voz | **Fallo.** PO bruto 24, ROE 255, ALC 33 y aviso Hi-SWR de la radio. Cortado en 1,4 s. Sin FT8 ni FT4 |
| Sintonía local de la ATAS-120 en balcón (19:39, 7.090 kHz, solo lectura CAT) | **No acopla.** 2 min de portadora; RM6 mínimo 140 (ROE 3,4 aprox.) y 255 al terminar |
| Voz local en LSB (19:44 y 19:45, 7.090 kHz) | **Sin medida.** PTT activo con PO 0: no llega audio. Con PO 0, RM6 = 0 no indica ROE baja |
| Portadora AM local (19:46, 7.089,3 kHz, 25 W) | **Fallo.** PO bruto 86, RM6 239-255 y aviso Hi-SWR durante 7 s. Preflight de TX bloqueado hasta corregir la antena |
| Sintonía local de la ATAS-120 en 20 m (19:49, 14.250 kHz, solo lectura CAT) | **Acopla.** RM6 final 42 (ROE 1,3 aprox.) con PO bruto 56. El fallo queda limitado a 40 m |
| Preflight 8 (19:55, 14.250 kHz, ATAS-120, límite 10 W): voz, FT8, FT4 | **Completo, sin fallos.** 5 W, ROE máx. 1,58, RX confirmada tras cada TX. ALC máx. 1,06 (voz) y 1,22 (FT8/FT4): nivel de audio alto, pendiente de ajustar. Sin decodificación externa |
| Antenas en la radio (solo lectura) | HF por ANT1, sintonizador de ANT1 = ATAS, «ANT2 OPERATION» = TRX-ANT1/RX-ANT2, sin split, TX por MAIN. S-meter 0 en 7.084 kHz |
| ROE sin potencia | Con PO 0 la radio da ROE 0: una ROE «baja» sin potencia no dice nada de la antena |
| ROE 255 | No es un error de lectura nuestro: lo confirma la radio con otro indicador. Apunta a la antena (ATAS) o su línea; falta repetir con la ATAS sintonizada o con carga ficticia |
| Desfase de respuestas CAT | Volvió a ocurrir solo en RX (`AC` recibió `RL000`). La estación se resincronizó y las lecturas siguientes fueron correctas |
| Voz de los dos primeros preflights | Sin confirmar: esa versión no contaba las lecturas de 255 |
| Pérdida de Wi-Fi y desconexión del USB | Pendiente |
| Preflight con transmisión | Pendiente |

### FTX-1: contraste CAT con otros proyectos (24-12-2026)

Se compararon nuestras órdenes con el manual 2508-C y con cat-ftx1, ftx1-remote,
ftx1ctl y Yaesu-FTX1-CAT-Control. FTX-1 Call y Win4Yaesu son programas cerrados:
solo se miró su lista de funciones. En la radio real se hizo **solo lectura**.

| Orden | Manual | Radio real | Estado |
| --- | --- | --- | --- |
| `EX020203` CW WEIGHT | 25–45 | `05` | Corregido: 00–20, desde 2,5 en pasos de 0,1 |
| `EX010322` DCS CODE | 2 cifras | `000` | Corregido: 3 cifras |
| `EX040107` AUTO POWER OFF | 1 cifra | `00` | Corregido: 2 cifras (sigue bloqueado) |
| `EX050108` MY POSITION | Existe | `?;` | Corregido: es `EX050201` |
| `EX030503` y `EX030504` MAX POWER | 005–010 | `100` | El tope real es mayor. Siguen bloqueados |
| `EX010318` y `EX010319` RPT SHIFT | Unidad contradictoria | `0012` y `0100` | Coincide con pasos de 50 kHz (600 kHz y 5 MHz) |
| `PR1` ecualizador de micrófono | 1/2 | `PR10` | 0 = OFF, 1 = ON |
| Canales 1–999, `AC10x`, `AC12x`, RM3–RM8, curva de ROE | – | – | Ya coincidían |

Los ajustes «CAT» son órdenes que Hamlib no cubre. Leerlos está probado en la radio;
**escribirlos, no**, y la consola lo avisa. El clarificador (`CF`) y el
desplazamiento de repetidor (`OS`) son de solo lectura: cambian la frecuencia de
transmisión sin que lo vea el control de límites de banda.

TX1Console, de SP3RL (<https://dx10console.pl/tx1console.html>), es otro programa
cerrado y de pago (solo Windows): sirve de lista de ideas, sin código que revisar. Según su página,
la radio necesita firmware MAIN 1.08 o posterior para responder a `ID;`, se puede
apagar por CAT (`PS0`) pero no encender, y su menú tiene 427 ajustes (el nuestro, 403
más 38 órdenes directas; la diferencia no se ha contrastado). No menciona
control remoto ni protección por ROE. Añade a la lista: mandos del espectro propio
de la radio (modo, ancho, velocidad, nivel, color), poner el reloj en UTC, cluster DX
y envío a QRZ, LoTW y eQSL.

Funciones de esos proyectos que faltan en la estación remota:

- Panorámica real de la radio, grabación del audio recibido y audio MAIN/SUB separado.
- Lista de memorias de la radio, salto a canal y escáner.
- Decodificador de CW, CQ automático y memorias de voz.
- PSK Reporter y envío a Wavelog, HRD o Log4OM.
- Clarificador, split rápido y desplazamiento de repetidor con control de banda.

## 6. Modos digitales y memorias (pendiente en el móvil)

| # | Prueba | Resultado |
| --- | --- | --- |
| D1 | Digitales: elegir FT8 y banda, Sintonizar → frecuencia y modo DATA/USB en la radio | |
| D2 | Reloj UTC y cuenta atrás del ciclo coinciden con una app FT8 (FT8CN) | |
| D3 | "Liberar puerto" y abrir FT8CN/JS8Call con la misma radio: decodifica y transmite | |
| M1 | FTX-1: "Nuevo canal" en un canal libre; aparece en la radio con nombre, modo y split | |
| M2 | FTX-1: editar un canal existente pide confirmación y lo sustituye | |
| M3 | Pase de satélite → "Guardar transpondedor en memoria": RX bajada, TX subida, nombre del satélite | |

## 7. Certificación de uso

Rellena una fila por radio cuando todas sus filas ★ estén en `OK`. Sin firma,
la radio sigue **sin certificar**.

| Radio | Firmware | APK (SHA-256) | Fecha | Operador | Resultado (APTO / NO APTO) |
| --- | --- | --- | --- | --- | --- |
| Quansheng UV-K5 Bricohams | | | | | |
| FT-817 / FT-817ND | | | | | |
| FT-818ND | | | | | |
| FT-857 / FT-857D | | | | | |
| FT-897 / FT-897D | | | | | |
| IC-705 | | | | | |
| FTX-1 | | | | | |
| (tr)uSDX | | | | | |
| QRP Labs QMX / QMX+ | | | | | |
| QRP Labs QDX / QDX-M | | | | | |

## 8. Documentación de los fabricantes usada

El código se ha escrito solo a partir de estos documentos, sin código de
otros autores:

- Yaesu, manuales de operación del FT-817ND, FT-818ND, FT-857D y FT-897D,
  capítulo "CAT Operation" (tabla de opcodes de 5 bytes).
- Icom, *IC-705 CI-V Reference Guide* (inglés, revisión 6).
- Yaesu, *FTX-1 Series CAT Operation Reference Manual* (ENG 2508-C).
- DL2MAN, "5 (tr)uSDX Details", apartado "(tr)uSDX supported CAT commands"
  (<https://dl2man.de/5-trusdx-details/>), subconjunto del CAT del Kenwood TS-480.
- QRP Labs, *QMX CAT programming manual, firmware 1.04_003*
  (<https://qrp-labs.com/images/qmx/manuals/cat_1_04_003.pdf>).
- QRP Labs, *QDX assembly, operation manual Rev 1.06*, apartado 6.8 "CAT
  command test" (<https://www.qrp-labs.com/images/qdx/manual_1_06.pdf>).
