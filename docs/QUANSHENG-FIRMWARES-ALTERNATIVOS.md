# Firmwares Quansheng UV-K5, UV-K6 y UV-K1: catálogo, generaciones e identificación

Revisión: 2026-12-21. Integra el inventario del propietario del 21-12-2026 y lo contrasta, el mismo día, con los
repositorios públicos de cada proyecto (`git ls-remote` y clonado superficial de la rama por defecto). **Las funciones son
las que anuncia cada proyecto: BricoHams no las ha verificado en radio.** Este documento no añade binarios de terceros al
repositorio ni entradas a `precompiled/catalog.json` (firmado).

Código asociado: [`quansheng-firmware-id.js`](../quansheng-firmware-id.js) y sus pruebas
[`tests/quansheng-firmware-id.test.cjs`](../tests/quansheng-firmware-id.test.cjs).

## 1. Generaciones de hardware

| Generación | MCU | Flash | RAM | Cómo se confirma aquí |
|---|---|---:|---:|---|
| UV-K5 V1 (y UV-K6, UV-5R Plus con DP32G030) | DP32G030 | 64 KB | 8 KB | Declaración del propietario tras mirar el MCU en la placa |
| UV-K5 V2 | PY32F030 | 64 KB | 8 KB | Declaración del propietario tras mirar el MCU en la placa |
| UV-K5 V3 | PY32F071 | 128 KB | 16 KB | Bootloader `7.00.07` en el aviso DFU `0x0518` |
| UV-K1 | PY32F071 | 128 KB | 16 KB | Bootloader `7.02.02` o `7.03.xx` en el aviso DFU `0x0518` |

**Las imágenes de una plataforma nunca se ofrecen para otra.** V3 y UV-K1 comparten plataforma (PY32F071) para firmware
alternativo; el firmware OEM sí es distinto por modelo. Hay informes comunitarios de UV-K6 con PY32F030
([matriz comunitaria](community-firmware/firmware-matrix.md), C28/C29): el modelo comercial no basta, manda el MCU.

## 2. Qué se puede identificar por protocolo (solo lectura)

1. **Texto de versión del saludo CPS** (`0x0514` → `0x0515`, 16 bytes). Todos los derivados de DualTachyon copian ahí su
   `Version[]` (`app/uart.c`, `SendVersion`). El texto nombra una familia, **nunca el hardware**:
   `F4HWN v4.3` lo envían la edición V1 de armel, el port V2 de muzkr, las etiquetas `v4.3.x` del repositorio V3/K1 de
   armel y Joaquimorg con F4HWN activado. Fusion y Service envían el mismo texto (la edición no viaja en `0x0515`).
2. **Versión del bootloader** en modo DFU (`0x0518`). Solo los valores PY32F071 están documentados en este repositorio
   ([Atlas V3](ATLAS-UV-K5-V3.md), `quansheng-factory.js`). Cualquier otro valor (por ejemplo los `2.x` que cita la
   comunidad para V1) no confirma nada: se pide declarar el MCU.

Reglas que aplica `quansheng-firmware-id.js`:

- El bootloader manda. Si la declaración del propietario lo contradice, todo queda bloqueado.
- Si el texto de versión solo existe para otra plataforma que la declarada (por ejemplo `EGZUMER v0.22` con V3 declarada),
  también se bloquea.
- Sin bootloader reconocido ni declaración, **no se ofrece ninguna imagen**, aunque el firmware solo se publique para una
  plataforma.
- Una oferta no es una instalación: la escritura sigue exigiendo respaldo, confirmación y las comprobaciones de imagen del
  flasheador (vectores PY32, CRC, firma cuando proceda).
- El conector de la página Quansheng usa el saludo que ya enviaba: si la radio no tiene F4HWN v6+, el error indica qué
  firmware se ha detectado y si ese firmware no existe para PY32F071. No envía ninguna otra orden ni escribe nada.

## 3. Inventario verificado

«Inventario» es la versión del listado del propietario; «Última etiqueta» es lo publicado en el repositorio el 21-12-2026.
«Texto 0x0515» sale del código fuente (version.c, Makefile o CMakePresets.json) en el commit indicado.

| Firmware | Plataforma | Inventario | Última etiqueta | Commit revisado | Licencia | Texto 0x0515 | ¿Único? |
|---|---|---|---|---|---|---|---|
| Quansheng OEM | V1/V2/V3/K1 según versión | varias | — | archivo amnemonic `94a3600` | propietaria | `X.YY.ZZ` (hipótesis, sin captura propia) | Solo pista de modelo |
| DualTachyon | V1 | base 2.1.27 | (ramas de corrección) | `6f8afac` | Apache-2.0 | `OEFW-<hash>` | Sí |
| OneOfEleven | V1 | desarrollo | sin etiquetas | `5bdbf3f` | Apache-2.0 | `1o11-<hash>` | Sí |
| Egzumer | V1 | 0.22 | `v0.22` | `7607f0a` | Apache-2.0 | `EGZUMER v0.22` | Sí |
| Fagci mod | V1 | varias | `v1.2.1` | `34abc0f` | Apache-2.0 | `OSFW-<hash>` | Sí |
| Fagci R3B0RN | V1 | nightly | `v0.8.1-test5` | `d377fd1` | **sin archivo de licencia** | `R3b0rn` | Sí |
| F4HWN V1 (armel) | V1 | 4.3 | `v4.3` | `fbcf26d` | Apache-2.0 | `F4HWN v4.3` | No (V1/V2/V3) |
| F4HWN Muzkr | V2 | 4.3 | `v4.3` (rama `v2`) | `2d09f04` | Apache-2.0 | `F4HWN v4.3` | No (V1/V2/V3) |
| F4HWN Fusion / Service | V3/K1 | 7.0.0 | `v7.0.0` | `2e7f5a1` | Apache-2.0 | `F4HWN v7.0.0` | No (RxJa) |
| IJV (N/X/S 3.60) | V1 (N: EEPROM 24C64 original; S: 24M02 lenta; X: EEPROM > 64K, modificación física) | 3.60 | 3.60 (changelog 10-04-2025) | código cerrado | **freeware no comercial; prohíbe modificar** | desconocido (imágenes cifradas) | No detectable |
| LoseHu | V1 | varias | `0.13.3`, `DPL0.3` | `49222a9` | Apache-2.0 | `LOSEHU133…` (sufijos E/K/H) | Sí |
| KD8CEC | V1 | 0.3V / 0.51HF | `v0.3q`, `v_01HF` | `f17c0a5` | Apache-2.0 | ` CEC_0.3V` / ` CEC_0.51HF` | Sí |
| QuanshengDock (fw) | V1 | 0.32.21q | `0.32.21q` | `431deaa` | Apache-2.0 (app GPL-2.0) | `EGZUMER 0_32_21q` | Sí |
| NUNU (kamilsss655) | V1 | 20.5 | `v.20.5` | `5be5b19` | Apache-2.0 | `NUNU <etiqueta>` | Sí |
| Matoz MCFW | V1 | 1.35.0D | sin etiquetas | `f6489bb` | Apache-2.0 | `MCFW-<hash>` | Sí |
| Joaquimorg UV-KX | V1 | 1.0 | sin etiquetas | `a5aa43a` | Apache-2.0 | `F4HWN V4.3` o ` V1.0` | No |
| TA1JS APRS | V1 | desarrollo | `v1.3` | `845a910` | Apache-2.0 | `TA1JS v1.3` | Sí |
| VUURWERK | V1 (no V2 ni V3) | desarrollo | `v1.5.1` | `0b488bd` | GPL-3.0 con restricciones | `VUURWERK v1.5.1` | Sí |
| GOGUFW | V3/K1 | 3.6.3 | **`v5.1.0`** | `f543e81` | Apache-2.0 | `GOGUFW v5.1.0` | Sí |
| N7SIX ApeX | V3/K1 | 7.6.10D | **`v7.6.13`** | `40a554a` | Apache-2.0 | `N7SIX v7.6.12/13` | Sí |
| N7SIX DX1ARM | K1 | 7.6.1 | — | repositorio no localizado | sin comprobar | — | No detectable |
| TRAKT (Rust) | V3 | desarrollo | sin etiquetas (README 0.5.29) | `b0101d1` | permisiva tipo 0BSD/ISC | sin respuesta `0x0515` localizada | No detectable |
| ARDF (DeDuben7) | V1 / V2 / V3 (una imagen por plataforma) | desarrollo | `v1.3` | `52c12b6` | Apache-2.0 | V1: `SCOUT <versión>`; V2/V3: sin respuesta localizada | Parcial |
| UVK1 Japanese (RxJa) | V3/K1, solo RX | desarrollo | `rxja-v3.0.0` | `58d63b5` | Apache-2.0 | `F4HWN v7.0.0` | No (F4HWN v7) |
| Bad Apple (demo) | V3/K1 | demo | sin etiquetas | `dd6fad3` | Apache-2.0 | `F4HWN v5.6.0` | No |
| BricoHams Fusion/Labs | V3/K1 | propio | ver [BRICOHAMS-FIRMWARE](BRICOHAMS-FIRMWARE.md) | — | Apache-2.0 (base F4HWN) | `F4HWN v6.x` | No (marcador solo en la imagen de slot) |

### Diferencias con el inventario del propietario

- **GOGUFW**: el inventario cita 3.6.3; el repositorio publica hasta `v5.1.0`.
- **N7SIX ApeX**: el inventario cita 7.6.10D; existen `v7.6.11`, `v7.6.12` y `v7.6.13`.
- **TA1JS**: su README aclara que la TX **no es Bell 202 estándar** sino FFSK 1200/1800 Hz (Bell 202 es 1200/2200 Hz).
  Los decodificadores software lo copian; otras radios pueden no hacerlo.
- **F4HWN V7**: el README (`2e7f5a1`) lista Sonde M10, M20 y RS41; **MRZ no aparece**. Lista también Snake entre los juegos
  instalables y avisa de que las apps (incluidas APRS RX/TX/DIGI) son experimentales.
- **F4HWN v4.3 en V3/K1**: el repositorio V3/K1 de armel tiene etiquetas `v4.3`…`v4.3.2`; por eso el texto `F4HWN v4.3`
  no indica V1.
- **VUURWERK**: su LICENSE prohíbe extraer funciones propias a otro firmware sin licencia comercial. **No se reutiliza
  código de VUURWERK en BricoHams.**
- **Fagci R3B0RN**: sin archivo de licencia en la raíz: no es reutilizable hasta que el autor publique una.
- **IJV**: código cerrado. Su `FIRMWARE-LICENSE.txt` (paquete 3.60) solo permite uso personal no comercial y **prohíbe
  modificar, descompilar o hacer ingeniería inversa**: no puede ser base ni fuente de BricoHams. El paquete advierte que
  sus memorias no son compatibles con otros firmwares ni con `.img` de CHIRP de versiones anteriores (copiar y pegar canales).
  En 3.60 la reducción de ruido F+7 sustituye al VOX en las variantes sin «-vox».

## 4. Funciones anunciadas por proyecto

✅ documentado por el proyecto · 🧪 experimental o condicionado · — no confirmado. Nada de esta tabla está probado por
BricoHams en radio.

| Función | Egzumer | F4HWN V7 | IJV | LoseHu | CEC | TA1JS | Dock |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Analizador de espectro | ✅ | ✅ | — | ✅ | — | — | ✅ |
| Escaneo avanzado | ✅ | ✅ | ✅ | ✅ | — | — | — |
| APRS RX/TX | — | 🧪 (app) | — | — | — | ✅ (FFSK 1200/1800 en TX) | — |
| KISS TNC por USB | — | 🧪 (app) | — | — | — | — | — |
| Mensajería entre radios | — | 🧪 | — | ✅ | — | ✅ | — |
| Satélites y Doppler | — | — | — | ✅ | — | — | — |
| SSTV TX | — | 🧪 (app SSTV) | — | — | ✅ | — | — |
| POCSAG / AIS / EPIRB 406 RX | — | 🧪 (apps) | — | — | — | — | — |
| Radiosondas | — | 🧪 M10/M20/RS41 | — | — | — | — | — |
| CW | — | 🧪 (apps) | ✅ | — | ✅ | — | — |
| Caza del zorro | — | ✅ | — | — | — | — | — |
| SSB RX | 🧪 | 🧪 | ✅ | 🧪 | ✅ (con SI4732) | — | — |
| Control remoto | — | — | — | — | — | 🧪 (UART) | ✅ (protocolo propio) |
| Aplicaciones instalables | — | 🧪 (Fusion, hasta 64 en Flash externa) | — | 🧪 multiboot | — | — | — |
| Memorias ampliadas | — | ✅ (Multiconfig) | 🧪 (X/S, modificación física) | 🧪 | — | — | — |
| Compilador web | — | — | — | ✅ | — | — | — |

QuanshengDock usa un protocolo propio y su autor indica que no es compatible con CHIRP; **no es un CAT de Hamlib**. Para
RadiCodex Remote Station queda como objetivo, no como perfil implementado.

## 5. Firmware OEM

Versiones del inventario localizadas en el archivo comunitario `amnemonic/Quansheng_UV-K5_Firmware@94a3600` (último
commit 2026-01-29). SHA-256 de esos archivos como referencia; **no son hashes publicados por Quansheng** y los binarios
no se redistribuyen.

| Modelo (según nombre de archivo) | Versión | Archivo | Bytes | SHA-256 |
|---|---|---|---:|---|
| UV-K5 V1 | 2.01.35 | `k5_v2.01.35_publish.bin` | 58914 | `4c88428a0e785e8de1d5c6fae614812147a38f04a4725f2096875cca2060692e` |
| UV-K5 V1 | 2.01.39 | `k5_v2.01.39_publish.bin` | 59058 | `adcc43cc75c382e3ebb4c4d61c685b72d8eb09dc8404f0eb9a978750d6d286d4` |
| UV-K6 | 3.00.18 | `K6_ms_lpf32_v3.00.18_publish.bin` | 61334 | `7d91207c360d81d28bb64096652b1cd42387771caabf17b664fe38ecb2c7b871` |
| UV-K6 | 3.00.22 | `k6_v3.00.22_publish.bin` | 61386 | `74e45115407e9034187b8fa564aa11aadc9f6505f692309deb40fb3091db3176` |
| UV-5R Plus | 4.00.09 | `k5_v4.00.09_publish.bin` | 58774 | `4ea6138c64bd6beae93990bc9863cfac55033e1fa233af051df39b02c085157b` |
| UV-K5 V2 (PY32F030) | 1.01.07 | `k5_py030_v1.01.07.bin` | 56890 | `02b75dfda90600fd907aaed9fd042fcbaedf403b410e9670084901e4de3d8b5b` |
| UV-K5 V2 (PY32F030) | 1.02.01 | `k5_py030_v1.02.01_publish.bin` | 56734 | `e725fa752c908a3fe799c4776bacc04d404aeddcd5bd1c9a2e6dc53fb3258e1c` |
| UV-K5 V3 inglés (PY32F071) | 7.00.11 | `K5ENG-071_v7.00.11_publish.bin` | 71726 | `68016a3b01a316169a4ddb0de12efce3b443b86f143f5f99d53c0c5fb1defe49` |
| UV-K5 V3 chino (PY32F071) | 7.01.09 | `K5CHI-071 V.7.01.09.bin` | 75046 | `deb07a8ffec16357ab5ab76fe0be18c8476187ce1427ec46ac4ee6d5cc9fb137` |
| UV-K1 | 7.02.02 | no está en ese archivo | — | pendiente |

La página de descargas del fabricante (`en.qsfj.com`) se genera con JavaScript y no devuelve contenido legible sin
navegador: las versiones oficiales quedan **pendientes de contrastar**. Las imágenes de fábrica V3/K1 ya documentadas están en [Binarios de terceros](BINARIOS-TERCEROS.md).

### Paquete IJV 3.60 (referencia, no se redistribuye)

`firmware_IJV_V3.60.zip` (universirius.com, 5413284 bytes, SHA-256
`e5ce0406b622636cbcf42cabdac4bb499568278657a627261707b1c7dc921d68`):

| Imagen | Bytes | SHA-256 |
|---|---:|---|
| `firmware.N3.60.bin` | 60806 | `bd67051f1cb6715ea5d7b21da47c9a1db32961b538f4cf8022de96e93844b4f7` |
| `firmware.N3.60-vox.bin` | 61358 | `be7b895ef0a8600d0ddc08a0d58ceae5897ca9f05d600f0d5f936f3caab6d683` |
| `firmware.S3.60.bin` | 61430 | `f34e727a74abada7dcb0eadf315807bf0473fcd53c569d306bbbd20935aafd5c` |
| `firmware.S3.60-vox.bin` | 61438 | `7559dcc7e0ea2c1ea5e120b54e7a5f5b296e2682b7ef8b7f59e0821990ceb689` |
| `firmware.X3.60.bin` | 61398 | `24aff1ed701c3952aff7667c8ac3baecfda587744bc2ef328fe8d715d31f6980` |
| `firmware.X3.60-vox.bin` | 61438 | `faa8da8ca4a60a20b7b0e046e680bbeff7f7227d9e92b23ead75ae5ca454559d` |

## 6. Herramientas y referencias

| Recurso | URL | Nota |
|---|---|---|
| Wiki técnica | https://github.com/ludwich66/Quansheng_UV-K5_Wiki | |
| Colección de firmwares | https://github.com/mysugarape/quansheng-uv-k5-mod-collection | Sin revisar en esta versión |
| Multi-UVTools y su catálogo | https://github.com/spm81/Multi-UVTools | `firmware/firmware-links.json` no se importa: sin SHA-256 propio |
| Quansheng Toolkit | https://github.com/knoinok/quansheng_toolkit | Sin revisar |
| UVMOD | https://whosmatt.github.io/uvmod/ | Parches de firmware OEM V1 |
| Rustsheng | https://github.com/RD2W/rustsheng | Sin revisar |
| Flasheadores | https://egzumer.github.io/uvtools/ (V1), https://armel.github.io/uvtools2/ (V3/K1) | uvtools2 exige bootloader ≥ `7.00.07` |
| CHIRP | https://chirpmyradio.com/ | Cada firmware alternativo necesita su propio driver |
| AIOC | https://github.com/skuep/AIOC | Interfaz de audio para QuanshengDock |

## 7. Plan BricoHams y requisitos de aceptación

Propuesta del propietario: tres compilaciones independientes, una por plataforma, sin mezclar imágenes.

| Firmware propio | Base propuesta | Estado |
|---|---|---|
| BricoHams K5 Legacy (V1, DP32G030) | F4HWN 4.3 V1 | Objetivo |
| BricoHams K5 V2 (PY32F030) | Port Muzkr de F4HWN 4.3 | Objetivo |
| BricoHams Fusion V3/K1 (PY32F071) | F4HWN Fusion 7.0 (hoy BricoHams sigue sobre v6.x) | En desarrollo; migración a v7 pendiente |

**Requisitos de aceptación antes de publicar el siguiente firmware BricoHams** (incidencias en `Brico-Hams/Bricohams-Hub`,
no accesibles desde esta sesión; se anotan como referencia, sin modificarlas):

- [#19 Navegación hacia atrás](https://github.com/Brico-Hams/Bricohams-Hub/issues/19): identificar la variante afectada y
  comprobar EXIT/BACK en cada menú.
- [#17 Fast Retune](https://github.com/Brico-Hams/Bricohams-Hub/issues/17): sin cortes de audio ni reinicialización del
  receptor al cambiar de frecuencia; el parche exige validación física (ver [tiempos de retune](QUANSHENG-RETUNE-TIEMPOS.md)
  y [análisis IJV](IJV-ANALISIS-RETUNE.md)).
- Conservar las correcciones propias al rebasar sobre F4HWN o Egzumer.
- Añadir un marcador propio BricoHams al texto `0x0515` (hoy es `F4HWN v6.x`, indistinguible de F4HWN) para que la
  identificación sea inequívoca.

Repositorios locales del propietario (`C:\Users\anato\Documents\GitHub\`: `uv-k5-firmware-custom`,
`uv-k1-k5v3-firmware-custom`, `Quansheng-UV5R-Fusion-Firmware`, `bricohams-firmware`, `Radio-Web-install`): no se han
tocado desde esta revisión.

Prioridades funcionales del propietario (orden): EXIT/BACK, Fast Retune, APRS y chat, control remoto desde RadiCodex,
programación desde Radio-Web-Install, satélites con Doppler, radiosondas, SSTV, CW y Morse, AIS y POCSAG, caza del zorro,
apps en V3/K1, Snake y calculadoras, codeplugs de España, gestión de canales y copias, branding y multilingüe, protección de
calibración y recuperación del OEM, pruebas automatizadas y validación física.

## 8. Validación

| Prueba | Resultado | Commit / entorno |
|---|---|---|
| `tests/quansheng-firmware-id.test.cjs` (11 pruebas: textos de versión, bootloader, contradicciones, oferta por plataforma, conector con radio simulada) | PASS | rama `claude/project-thread-k56plf`, Node en la nube |
| Suites Quansheng y de sitio relacionadas (connectors, quansheng-live/factory/flash-*, multiboot-ui, site, web-mode, installers, secrets-scan: 218 pruebas) | PASS | idem |
| `npm run check` | PASS | idem |
| Lectura del texto `0x0515` en radios reales de cada familia | NOT RUN | sin radio en esta sesión |
| Bootloader V1/V2 por `0x0518` | NOT RUN | sin valores documentados ni radio |
| Incidencias #17 y #19 | BLOCKED | repositorio Bricohams-Hub no accesible desde la nube |
| Paquete IJV 3.60 de universirius (licencia, variantes, SHA-256) | PASS | consultado 2026-12-21 |
| Web del fabricante (página dinámica) y ZL1DL (Cloudflare 403) | BLOCKED | sin navegador en la nube |
| Artículo de HamsKey sobre el código CEC | NOT RUN | la URL devuelve la portada; el repositorio `phdlee/uvk5cec` sí confirma código Apache-2.0 |
| RadiCodex Android | NOT RUN | la identificación Android no se ha tocado |

No se ha flasheado, escrito ni transmitido con ninguna radio.
