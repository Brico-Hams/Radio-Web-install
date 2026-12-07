# Respaldo completo desde Radio Web Install

Estado: borrador, 2026-12-06, rama `claude/project-thread-5txmjc`. Prueba con simulador: **no validado aún en radio real.**

## Por qué no basta con Ferrite en marcha (RT-950 Pro)

Lo revisé en el código de Ferrite, `FerriteFW/ferrite` commit `f181b5b` (2026-12-05), y en Ferrite Console, `FerriteFW/console` commit `e0549f3`. Los dos se publican con la licencia PolyForm Noncommercial 1.0.0, «Required Notice: Copyright 2026 Alex Harvey (https://ferritefw.dev)». Este PR no copia código ni binarios de Ferrite: la implementación es propia y sigue las descripciones del protocolo.

- `DATA_READ (0x61)`, LINK-59, lee la Flash SPI entre 0x000000 y 0x2FFFFF en bloques de 232 bytes, por cable o BLE. La función `link::data::allowed` **rechaza siempre** la calibración (0x00F000-0x00FFFF) y el área de actualización (0x300000 en adelante).
- El `.fbin` de Ferrite Console (decisión 407) es un ZIP con `manifest.json` (formato `ferrite-backup`, versión 1) y `spi.bin`, que contiene el chip completo. Opcionalmente añade `icons.bin`. Console lo obtiene con la **imagen lectora** (`reader/`, BACKUP-9): la carga por el bootloader de stock **en lugar de Ferrite**, lee la Flash con `fdump` y después reinstala Ferrite. El lector no puede escribir la SPI, porque su driver se compila sin la función de escritura (BACKUP-9.5). Lo que sí se escribe es la Flash del MCU.

Por eso Web Install ofrece tres operaciones, en `ferrite-backup.js` y el panel «Respaldo completo» de `ferrite.html`:

| Operación | ¿Escribe en la radio? | Qué guarda | ¿Sirve para flashear o restaurar la calibración? |
|---|---|---|---|
| Copia de datos (`linkDataBackup`) | No | 0x000000-0x2FFFFF sin calibración (rellena con 0xFF). Cada región de 64 KB se compara con el CRC-32 que calcula la propia radio | **No** |
| Lector ya cargado (`readerBackup`) | No | Chip completo, marcador 0x080F0000 y `.fbin` | Sí |
| Copia completa (`fullBackupWithReader`) | **Sí, firmware del MCU** (lector y luego Ferrite) | Igual que la anterior, más la reinstalación de Ferrite | Sí |
| Reinstalar Ferrite (`reinstallFerrite`) | **Sí, firmware del MCU** | (recuperación) | — |

### Salvaguardas de la copia completa

1. Antes de escribir nada se comprueba lo siguiente:
   - La firma minisign de `ferrite-reader.btf` con la clave de publicación de Ferrite (`5B2C47F45817851B`, `minisign.pub` del repositorio). Se usa Ed25519 con prehash BLAKE2b-512 y se verifica también el comentario de confianza.
   - La firma de `manifest.json` dentro del `.ffw`, y que el SHA-256 de `firmware.btf` coincide con el manifiesto.
   - La etiqueta de modelo `RT-950` en 0x3E0 y que cada imagen es lo que dice ser. El lector se reconoce por «fdump <addr> <len>» y «Ferrite reader», Ferrite por «Ferrite terminal», y el restaurador se rechaza.
   - Que la versión del `.ffw` coincide con la que la radio declara en `HELLO`, por ejemplo `v0.9.10`. Así las partes SPI ya instaladas siguen correspondiendo al firmware.
   - Que el tipo del `.ffw` (`kind`: `rx` = SOLO-RX, `tx`) coincide con el build que declara `HELLO`. Una radio SOLO-RX nunca recibe una imagen TX, ni al revés. Las compilaciones de banco, no oficiales o de TX simulado se rechazan.
   - Que `HELLO` habla el protocolo Link 1, y que cada `.btf` lleva la etiqueta `RT-950` también en 0x7E0 de la imagen (0xBE0 del archivo) y la clave cero de las imágenes Ferrite.
   - La versión y el tipo se guardan en el navegador (localStorage) antes de cargar el lector y, en cuanto el lector responde, quedan asociados al identificador del equipo (`sys` uid). «Reinstalar Ferrite» lee el uid de la radio conectada y solo acepta un `.ffw` con la versión y el tipo guardados para esa radio.
   - `REINSTALAR OTRA VERSION` permite cambiar la versión, pero **nunca** el tipo: SOLO-RX sigue siendo SOLO-RX y TX sigue siendo TX. Sin registro para esa radio hay que escribir `INSTALAR FERRITE TX` o `INSTALAR FERRITE RX`, según el `.ffw`.
   - Sin UID (la radio está en el bootloader o `sys` falló) **nunca** se elige un registro automáticamente: hay que escribir `INSTALAR FERRITE TX|RX`, y el mensaje muestra a qué radio y tipo pertenece el último registro del navegador.
   - Si el `.ffw` es TX y no hay un registro local fiable de que la radio fuera TX (el registro por UID del navegador), se exige además escribir `HABILITAR TRANSMISION`: esto habilita la transmisión. Un `.fbin` elegido por el usuario no está firmado: su `radio_id` y `ferrite.kind` solo se muestran como referencia en el mensaje y **nunca** sustituyen esa frase.
   - El tipo que se guarda en la copia y en el registro es el que informa la radio en `HELLO` (no el del `.ffw` elegido); si difieren se rechaza, y si la radio no informa tipo se guarda `unknown` (no cuenta como TX) y solo se admite un `.ffw` rx.
   - Idiomas: los textos fijos de ferrite.html tienen en/fr/de en `ferrite-translations.js`; los mensajes dinámicos de error y estado de la biblioteca siguen en español.
   - Los ZIP se leen con un límite de 16 MiB por entrada (declarada o descomprimida).
   - Web Serial solo ofrece puertos CH340 (0x1A86); otros adaptadores solo con la casilla «Usar otro adaptador», que avisa de que un cable CAT/PTT puede activar el transmisor. Se baja DTR/RTS con `setSignals` justo al abrir; si falta o falla, se cierra el puerto y se cancela. **Ventana inevitable:** Web Serial abre el puerto con DTR/RTS activos y solo después se pueden bajar, así que durante unos milisegundos las líneas están activas; en la CLI, `serialport` hace lo mismo (y se aborta si `port.set` devuelve error). Por eso no se debe usar un cable CAT/PTT. La CLI no sobrescribe un archivo existente salvo con `--force` y lo comprueba antes de leer de la radio.
   - Los ZIP también tienen un tope de 32 entradas y 40 MiB en total; el inflado de Node usa `maxOutputLength`.
   - Tras reinstalar, `HELLO` debe responder con la versión **y** el tipo esperados, tanto en la copia completa como en «Reinstalar Ferrite».
2. Hace falta la confirmación literal `CARGAR LECTOR Y REINSTALAR FERRITE`.
3. Secuencia: REBOOT por Link, bootloader (sondas 0x42), lector (bloques de 1 KB), `help`/`sys`/`flash`/`mdump`/`flashcrc`, `fdump` del chip entero a 115200 y `flashcrc` de nuevo.
   - Cada trama lleva su propio CRC-32 y se responde con ACK o NAK; las tramas reenviadas se toleran.
   - El CRC total debe coincidir en cuatro sitios: lo leído, la trama final, la línea `fdump end` y `flashcrc` antes y después (relectura).
4. Se aplican las comprobaciones de `tools/flash.py check_backup`: tamaño de 2, 4 u 8 MB; calibración no vacía; y aviso si hay una actualización pendiente (0xA55A en 0x300000).
5. El `.fbin` se reabre y se verifica. **Ferrite no se reinstala hasta que la copia queda guardada.**
   - Con la API File System Access, se escribe el archivo, se relee y se compara el SHA-256.
   - Sin esa API, el navegador descarga el archivo y el operador confirma que está en su disco.
6. Ferrite se reinstala desde `firmware.btf` del `.ffw` y debe responder a `HELLO` con la misma versión.
7. Si algo falla después del REBOOT, cualquier error (también cancelar el selector de guardado o perder el puerto) indica dónde quedó la radio (bootloader, lector o estado incierto) y si la copia se guardó. Con el lector cargado y sin copia guardada, propone primero «Leer con el lector ya cargado»; después, «Reinstalar Ferrite». La página resalta el botón que toca. El bootloader de stock siempre se puede volver a usar. Si el bootloader no confirma el final (END), se avisa.

### Compatibilidad del formato

- El `.fbin` usa ZIP sin compresión y tiene los mismos campos que el de Console: `radio_id` (UID de 24 hex), `chip`, `spi{bytes, sha256, crc32}`, `marker`; `icons` y `ssb` van a `null`.
- Comprobado con una reimplementación independiente en Python, solo con la biblioteca estándar, de `read_backup` y `check_backup` de `tools/flash.py`. Resultado PASS: 4 MiB, marcador y CRC-32 iguales al del manifiesto. Por política del entorno no ejecuté el `flash.py` descargado.
- El marcador 0x080F0000 se lee cuando Ferrite ya ocupaba el MCU: si la imagen Ferrite pasa de 948 KB, ya no es el de stock. `flash.py` ignora los marcadores que no son de stock, así que no hace daño.
- `icons.bin` no se lee. Solo importa para volver a stock con los iconos de menú de stock, y en una radio con Ferrite esa zona del MCU ya está sobrescrita.

### Hallazgos en el cliente Ferrite existente (`ferrite-link.js`), sin corregir en este PR

- El firmware responde con `tipo | 0x80`, pero `LinkClient` solo acepta el mismo tipo, así que con una radio real todas las peticiones expiran.
- La respuesta de `HELLO` es `protocolo, MAX_PAYLOAD, autorizado, longitud, texto "v0.9.7", build, caps, layouts, lists_gen`, mientras que `LinkClient.hello()` lee la longitud en el byte 2. Además, `checkProfile` exige que el texto empiece por «Ferrite», y el firmware envía «v0.9.7».
- Además, el cliente pide el protocolo 3 y el firmware habla el 1.
- `ferrite-backup.js` usa su propia sesión (`LinkSession`) con el formato real. Conviene corregir `ferrite-link.js` en otra tarea.

## Matriz de respaldo completo por radio

«Verificado aquí» significa que se probó en este hilo con simulador o con pruebas unitarias; en ningún caso con una radio real.

| Radio / firmware | Transporte | Respaldo completo con calibración | Escribe en la radio para respaldar | Verificado aquí | Radio real |
|---|---|---|---|---|---|
| Radtel RT-950 Pro / Ferrite 0.9.x TX | Cable CH340 (Web Serial) | Sí, con el lector (`.fbin`) | Sí, el firmware del MCU de forma temporal | Simulador: lector, bootloader, fdump, CRC, guardado y reinstalación; formato `.fbin` | NOT RUN (falta autorización y operador presente) |
| RT-950 Pro / Ferrite, solo datos | Cable (BLE pendiente) | **No** (sin calibración) | No | Simulador | **PASS** 2026-12-06 (ver abajo) |
| RT-950 Pro / Ferrite por BLE (FFE0) | Web Bluetooth | No: el lector solo habla por cable | — | — | — |
| Quansheng UV-K5/K1 (F4HWN/egzumer con lectura de Flash) | Web Serial | Sí: calibración, configuración, Main y Flash externa (`quansheng-connector.js`) | No | Existente antes de este PR; no revisado aquí | Según `docs/ESTADO-ENTREGA.md` |
| Quansheng legacy sin lectura de Flash (0x0738) | Web Serial | **No**: solo copia parcial (calibración y configuración) | No | Existente | — |
| OpenGD77 MK22 (GD-77/DM-1801) | WebUSB/Serial | Sí: calibración, codeplug y Flash (`gd77-connector.js`) | No | Existente | — |
| OpenGD77 STM32 | Web Serial | Sí, solo lectura (calibration-factory, spi-flash, mcu-rom); no autoriza escrituras | No | Existente (`tests/gd77-stm32-backup.test.cjs`) | — |
| TK11 | Web Serial | Memoria completa con manifiesto (`tk11-connector.js`) | No | Existente | — |
| TYT MD-9600 / Retevis RT90 (OpenGD77) | Web Serial | Solo lectura (`md9600-backup.js`) | No | Existente | No validado |
| DM-32/DM-32UV, AnyTone, RT-S10, QMR+, truSDX, radios CAT | — | Objetivo, sin implementar en Web Install | — | — | — |

### Prueba en radio real: copia de datos (2026-12-06)

Autorizada por el usuario, con la radio conectada. Solo lectura: `tools/ferrite-data-backup/cli.cjs` en el commit 860820a, en Windows 11 con Node y `serialport`, por COM9 (CH340). No se abrió ningún otro puerto. Envía únicamente el claim, `HELLO` y `DATA_READ`.

- `HELLO`: Ferrite v0.9.10 TX, protocolo 1, layout 3/3.
- 3.141.632 bytes leídos en 522 s, sin reintentos. Las 48 regiones coinciden con el CRC-32 que calcula la propia radio. El archivo se guardó y se releyó.
- `data.bin`: crc32 `78A57780`. La copia se queda en el PC del usuario y no se sube a Git.
- Resultado: **PASS**. No incluye la calibración, porque Ferrite en marcha no la entrega.

## Archivos de Ferrite necesarios

Comprobado el 2026-12-06 en la publicación v0.9.7 de GitHub: incluye `ferrite-0.9.7.ffw` (SHA-256 `93a525ae…344c1c`), `ferrite-reader.btf` (`0f4b2d2c…3eff711`) y `ferrite-reader.btf.minisig`, además de `SHA256SUMS` y `SHA256SUMS.minisig`. Verificación con los archivos reales (2026-12-06, commit bdccf99, nube, solo lectura, sin subirlos a Git): **PASS**.
- `checkReader(ferrite-reader.btf, .minisig)`: firma válida con la clave 5B2C47F45817851B, tipo lector, 37.888 bytes, SHA-256 igual al de `SHA256SUMS`. Con un byte cambiado se rechaza.
- `minisignVerify(SHA256SUMS, SHA256SUMS.minisig)`: válida.
- `checkFfw(ferrite-0.9.7.ffw)`: firma del manifiesto válida, `version 0.9.7`, `kind tx`, `model RT-950`, `firmware.btf` de 813.056 bytes reconocido como Ferrite.
- `buildProblem`: con este `.ffw` se rechaza una radio SOLO-RX y se acepta una TX.

La radio del operador lleva Ferrite **0.9.10** (2026-12-06). Archivos de la publicación v0.9.10 de GitHub, verificados igual: **PASS**.
- `ferrite-0.9.10.ffw`: SHA-256 `78ad3303a1eff73022861019893bdb56b7a9d7e91d125716991d5272de7017bb`; manifiesto firmado, `version 0.9.10`, `kind tx`, `model RT-950`; `firmware.btf` de 866.304 bytes.
- `ferrite-reader.btf`: SHA-256 `d2387214f93d48faa2c9c2b19ce93a087dd3f1fb491ec80302d9f9411e0ceef3`, 38.912 bytes, firma válida y presente en `SHA256SUMS`, cuya firma también es válida.
- Para la copia completa hay que usar estos dos archivos (y el `.minisig` del lector). Si el `.ffw` se bajó de ferritefw.dev, su SHA-256 debe ser el de arriba.

## Revisión independiente (2026-12-06, commit 1ecd58f)

Aprobable con cambios. A1 (RX/TX), A2 (estado tras cualquier error), A3 (versión y tipo previos al reinstalar), A4 (protocolo 1), A5 (etiqueta de arranque y clave cero), A6 (texto de recuperación), A7 (END sin ACK) y A8 (CRLF de `package.json`) están corregidos en el commit siguiente. A9 queda documentado y A10 comprobado (arriba). Informe: `revisiones/pr18-respaldo-revision.md` en los archivos del proyecto.

### Segunda ronda (commit bdccf99)

- B4: un error que no es propio (por ejemplo la `DOMException` de un diálogo de guardado cancelado o de un puerto perdido) ya no se modifica: se envuelve en un `BackupError` que conserva el mensaje, la causa y el estado de la radio.
- B1: la anulación cambia la versión, nunca el tipo SOLO-RX/TX; sin registro hay que declarar el tipo.
- B2: el registro se guarda por radio (uid del lector).
- B3: tras reinstalar se compara también el tipo.

## Pruebas

`tests/ferrite-backup.test.cjs` usa el simulador `tests/fixtures/ferrite-radio-sim.cjs`, que emula Link, bootloader y lector a partir de las descripciones del protocolo. Comprueba:

- CRC-32 y BLAKE2b contra las referencias.
- minisign: firma válida, archivo cambiado, otra clave y comentario modificado.
- ZIP de ida y vuelta.
- Copia con el lector, con una trama corrupta reenviada.
- Rechazo de una radio que no está en modo lector y de una calibración vacía.
- Copia de datos sin calibración.
- Rechazo de un `.ffw` sin firma, alterado o de otro modelo.
- Copia completa de extremo a extremo con una respuesta de bloque perdida.
- No se escribe nada sin confirmación, con versión distinta o con archivos sin firma.
- Una copia no guardada detiene el proceso antes de reinstalar, y la reinstalación de recuperación funciona.
- Un lector que no arranca deja un mensaje de recuperación.
- Hallazgos de la revisión: SOLO-RX frente a TX y compilación de banco; guardado cancelado; reinstalación de otra versión o tipo; protocolo distinto; etiqueta de arranque y clave.
- Segunda ronda: `DOMException` envuelta sin perder el estado; la anulación no cambia el tipo; registro por uid; tipo comprobado tras reinstalar.
- Los datos de prueba usan la versión 0.9.10, la que lleva la radio.

## Pendiente

- Prueba en radio real, en este orden:
  1. Copia de datos, que no escribe nada: **PASS** (2026-12-06).
  2. Copia completa, solo con autorización del operador presente.
- `fdumpz` y velocidades de 230400 para leer más rápido. Ahora se lee a 115200 y 4 MB tardan unos 6 minutos.
- Copia de datos por BLE, a unos 0,8 KB/s (más de una hora).
- Verificar la firma de `SHA256SUMS`.
- Traducciones en, fr, de e it del panel.
