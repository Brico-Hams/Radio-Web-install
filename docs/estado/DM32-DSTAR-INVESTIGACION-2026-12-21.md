# DM-32UV: ¿se puede añadir D-STAR? (investigación, 2026-12-21)

Pregunta del propietario: añadir D-STAR, YSF, M17, PSK y NXDN, y las aplicaciones BricoHams, como opciones del firmware
RadioFoundry para el DM-32UV (RAD-11). Esta nota cubre solo D-STAR. Nada se ha probado en una radio.

Fuentes: repositorio RadioFoundry/RadioFoundry (MIT), leído el 2026-12-21: `docs/spec/codec-dm32.md`,
`docs/spec/modem-hrc7000.md` (10.2-10.4), `docs/spec/hardware-dm32.md`, `core/hotspot/mmdvm.c`; mbelib
(szechyjs/mbelib, licencia ISC con aviso de patentes).

## Qué necesita D-STAR

| Pieza | D-STAR | Qué tiene el DM-32UV |
| --- | --- | --- |
| Modulación | GMSK binaria, 4800 bit/s | El modem HR_C7000 transmite y recibe 4FSK a 4800 símbolos/s con su propio filtro (coseno alzado). RadioFoundry ya lo usa en crudo para P25, NXDN y YSF, con desviación ajustable de 100 a 6000 Hz (modem-hrc7000.md 10.3) |
| Vocoder | AMBE 3600x2400 (el AMBE antiguo de D-STAR) | Solo AMBE+2 de media tasa (tramas de 49 bits), copiado del firmware de fábrica de cada radio (codec-dm32.md). No es el de D-STAR |
| Hotspot | Modo D-Star de MMDVM | El hotspot de RadioFoundry solo acepta DMR y POCSAG; D-Star, YSF, P25, NXDN y M17 los rechaza (`mmdvm.c`) |

## Conclusiones

1. **Modem: probablemente viable, sin verificar.** La tasa de símbolos coincide (4800). Usando solo los dos símbolos
   exteriores del 4FSK se obtiene FSK binaria, pero con forma de coseno alzado en vez de gaussiana (RadioFoundry ya
   marca esas formas como aproximadas). Hay que medir en banco si una radio Icom o un MMDVM la decodifican.
2. **Voz en transmisión: no.** No hay codificador AMBE de D-STAR libre, y el codec del chip no tiene ese modo.
   Licenciar uno de DVSI queda fuera de este proyecto.
3. **Voz en recepción: técnicamente sí con mbelib**, que decodifica AMBE 3600x2400. Su licencia es ISC, pero avisa de
   que el código compilado puede estar cubierto por patentes y pide comprobarlo antes de compilarlo o usarlo.
   No se ha comprobado el estado de esas patentes en España ni en la UE.
4. **Datos sin vocoder: sí.** Cabecera con indicativos, datos lentos (texto, D-PRS) y tramas de voz pasadas sin
   decodificar a un hotspot MMDVM (la radio como módem RF de D-STAR) no necesitan ningún vocoder.
5. **M17 se beneficia del mismo trabajo:** también es 4FSK a 4800 símbolos/s, y su voz (Codec2) es libre.

## Corrección (2026-12-21, misma tarde)

La conclusión 2 era incorrecta. El fork Open25-DM32 (donttellmeimcute/DM32-nxdn-p25, GPL-3.0-or-later, base de
nuestra imagen satélite) ya implementa D-STAR DV simplex con voz en recepción y transmisión, sin el codec del chip:
un AMBE de primera generación en coma fija propio (licencia ISC), cuyo decodificador usa las tablas de mbelib y
cuyo codificador está escrito aparte (`src/dstar/`, `docs/dstar-experimental.md`). Según ese proyecto, 9V1BF probó
la interoperabilidad con un IC-705; la escucha con un ID-92AD sigue pendiente. También trae M17 (Codec 2, LGPL-2.1).
El aviso de patentes de mbelib sigue aplicando a ese código. El propietario eligió la opción B: D-STAR solo en
compilaciones locales, fuera de las imágenes publicadas.

## Opciones para el propietario

| Opción | Qué incluye | Riesgo |
| --- | --- | --- |
| A | D-STAR de datos (indicativos, texto, D-PRS) y modo D-Star del hotspot MMDVM, sin voz en la radio | Bajo: solo falta verificar el modem en banco |
| B | A + voz en recepción con mbelib, como opción desactivada por defecto que cada usuario compila en local (igual que el codec AMBE+2) y que no va en los binarios publicados | Patentes sin comprobar |
| C | Voz D-STAR completa (transmitir) | No viable sin un codificador AMBE licenciado |

Recomendación: A en la imagen publicada; B solo si el propietario lo decide tras revisar las patentes.

## Decisi�n del propietario (2026-12-22)

El c�digo fuente de D-STAR se queda publicado en el repositorio (viene en el parche de M17Forge) y se activa en las
compilaciones locales de prueba: `build_dm32_base.py --base radiofoundry-m17 --local-dstar`. Las im�genes publicadas
siguen sin D-STAR.
