# DM-32UV BricoHams multimodo (RAD-11): diseño

Estado: borrador para aprobación del propietario. Fecha: 2026-12-21.

## Intención

Un firmware para el Baofeng DM-32UV con todos los modos digitales posibles y las aplicaciones de BricoHams, donde
cada modo y cada aplicación es opcional al compilar. Sustituye a la única imagen publicada hoy, la «satélite» del
2026-12-08, que está anclada a una versión antigua.

## Lo que ya existe

| Pieza | Dónde | Estado |
| --- | --- | --- |
| RadioFoundry (MIT) | github.com/RadioFoundry/RadioFoundry | Base: DMR, YSF, P25, NXDN, APRS, FM/AM |
| Open25-DM32 (GPL-3.0-or-later) | github.com/donttellmeimcute/DM32-nxdn-p25 | Parches sobre RadioFoundry: DMR, P25, NXDN 48/96, YSF, M17 (Codec 2), D-STAR DV con voz propia (ISC), dPMR RX. Compila por módulos: `tools/build_current.py --with/--without <módulo>` |
| Capa BricoHams | `firmware/dm32/satellite-20261208/BricoHams-DM32UV-satellite-source.zip` | Marca y logo, SSTV Robot 36 RX, juego Snake, perfil satélite, codeplug España; anclada a Open25 `d571b234` |
| Apps aparte | `radiofoundry-satellite-tracking`, `radiofoundry-codeplug-bricohams` (carpetas locales, sin git) | Herramientas de PC, no firmware |

## Decisiones del propietario

- Modos: D-STAR, YSF, M17, PSK, NXDN; las aplicaciones BricoHams, opcionales (2026-12-21).
- D-STAR: opción B. Solo en compilaciones locales, apagado por defecto y nunca en las imágenes publicadas, por el
  aviso de patentes que hereda el código AMBE de mbelib (`docs/estado/DM32-DSTAR-INVESTIGACION-2026-12-21.md`).

## Enfoques considerados

| Enfoque | Ventaja | Coste |
| --- | --- | --- |
| **1. Capa BricoHams sobre Open25-DM32 actual** (elegido) | Hereda M17, D-STAR, YSF, NXDN, P25 ya hechos y probados en banco por ese proyecto; nuestra capa sigue siendo pequeña | Licencia GPL-3.0 para todo el firmware; depender del ritmo de ese fork |
| 2. Capa sobre RadioFoundry puro | Licencia MIT | Habría que reescribir M17 y D-STAR, que ya existen |
| 3. Fork propio de Open25 | Control total | Mantener cientos de parches nosotros |

## Diseño

1. **Fuentes en el repositorio.** Las herramientas de la capa salen del zip y pasan a `firmware/dm32/overlay/`
   (scripts de instalación, archivos C de las apps, marca). El zip queda solo como copia de la build antigua.
2. **Ancla nueva.** `build_dm32_open25.py` se ancla al commit actual de Open25-DM32 y comprueba su `PIN` de
   RadioFoundry, como hoy.
3. **Opciones.** Un único punto de entrada:
   `build_dm32_open25.py --profile <perfil> [--with X] [--without X]`. Los modos pasan al `--with/--without` de
   Open25; las apps BricoHams son `CONFIG_BRICO_*`.

   | Opción | Por defecto en imágenes publicadas |
   | --- | --- |
   | DMR, P25, NXDN, YSF, M17, APRS, FM/AM | sí |
   | D-STAR | **no**; solo `--with dstar` en local |
   | `CONFIG_BRICO_SSTV` (SSTV RX), `CONFIG_BRICO_SATELLITE` (pases TLE), `CONFIG_BRICO_PSK31` (nuevo) | sí |
   | `CONFIG_BRICO_SNAKE` (juego) | no |
   | Marca BricoHams y codeplug España | sí |

4. **Perfiles.** `completo` (todo lo publicable), `satelite` (el de hoy, actualizado), `minimo` (FM, DMR y
   APRS, para comparar fallos).
5. **PSK31 (nuevo).** App sobre el audio FM: recibir en una pantalla de texto y transmitir mensajes guardados, con
   el mismo bloqueo de TX autorizado que el resto de modos. Varicode y el modem BPSK a 31,25 baudios en C, con pruebas
   en el ordenador (codificar → audio → decodificar, con ruido).
6. **Salida.** Por perfil: `.bin`, `SHA256SUMS`, `build-info.txt` (commits y opciones), zip de fuentes y licencias
   (GPL-3.0, MIT, ISC, LGPL-2.1 de Codec 2). Nunca el codec AMBE+2: cada usuario lo añade desde su radio.
7. **Integración.** El catálogo y la ayuda (`docs/DM32UV-FIRMWARE.md`, 5 idiomas) listan las imágenes nuevas como
   beta y sin probar en radio.

## Pruebas

- Pruebas de host de Open25 (las que trae su build) en cada compilación.
- Pruebas nuevas de PSK31 en el ordenador.
- Pruebas del repositorio: catálogo y ayuda.
- La compilación debe ser reproducible: dos builds iguales dan el mismo SHA-256.
- En radio: el propietario flashea y prueba; transmitir solo con el propietario presente.

## Fuera de alcance

- Distribuir el codec AMBE+2 o D-STAR en binarios publicados.
- Actualizaciones OTA (RadioFoundry aún no las tiene para esta radio).
- Flashear o transmitir sin el propietario.

## Lo que decide quien lo construya

El nombre de cada `CONFIG_BRICO_*`, la disposición de la pantalla PSK31 y el entorno Linux de compilación
(WSL o Docker con la toolchain C-SKY).
