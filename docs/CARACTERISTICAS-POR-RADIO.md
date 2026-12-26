# Características por radio y por cliente

Repaso del 26 de diciembre de 2026: RadiCodex 0.13.1 y Android 1.8.2. Complementa la [paridad de funciones](REMOTE_STATION.md) con los mandos nuevos de la consola.

## Cómo se ha comprobado

Para cada radio del catálogo, el agente ha arrancado con lo que declara su controlador en Hamlib 4.7.2 y una **radio simulada**. Se ha enviado cada orden que muestra la consola y se ha comprobado que la acepta, que las lecturas vuelven y que ninguna orden de recepción activa la transmisión. Resultado: 68 radios sin fallos y 3 sin simular.

**No es una prueba en radios reales.** El controlador puede declarar algo que tu unidad o su firmware no hagan. Los resultados con equipos reales están en [Pruebas y resultados](PRUEBAS-Y-RESULTADOS.md).

- «Frecuencia TX» es leer y fijar la frecuencia de emisión en SPLIT.
- «VFO B» es ver su frecuencia sin mover la radio.
- El dial, los medidores, la cascada de audio, las memorias, los canales, el mapa, los mensajes digitales, el cluster y el mapa del rotor no dependen del modelo.

## Por radio

| Radio | SPLIT | Frecuencia TX | SAT | Doble escucha | VFO B | Copiar y cambiar VFO | Filtros y silenciador |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Icom IC-705 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7100 | sí | sí | – | – | sí | sí | silenciador, desplazar, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7200 | sí | – | – | – | – | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7300 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7300MK2 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7410 | sí | – | – | – | – | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-7600 | sí | sí | – | sí | – | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-7610 | sí | sí | – | sí | – | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-7700 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-7760 | sí | sí | – | – | – | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-7800 | sí | sí | – | sí | – | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-7850 / IC-7851 | sí | sí | – | sí | – | sí | silenciador, PBT, ranura, NB, ANF, NR, APF, MN |
| Icom IC-905 | sí | sí | – | – | sí | A = B | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-9100 | sí | – | sí | sí | – | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-9700 | sí | sí | sí | sí | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Icom IC-R8600 | – | – | – | – | – | – | silenciador, PBT, NB, ANF, NR, MN |
| FlexRadio FLEX-6400 | – | – | – | – | – | – | – |
| FlexRadio FLEX-6400M | – | – | – | – | – | – | – |
| FlexRadio FLEX-6600 | – | – | – | – | – | – | – |
| FlexRadio FLEX-6600M | – | – | – | – | – | – | – |
| FlexRadio FLEX-6700 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8400 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8400M | – | – | – | – | – | – | – |
| FlexRadio FLEX-8600 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8600M | – | – | – | – | – | – | – |
| FlexRadio AURORA-510 | – | – | – | – | – | – | – |
| FlexRadio AURORA-510M | – | – | – | – | – | – | – |
| FlexRadio AURORA-520 | – | – | – | – | – | – | – |
| FlexRadio AURORA-520M | – | – | – | – | – | – | – |
| Kenwood TS-590S | sí | sí | – | – | – | A = B | silenciador, NB, NR |
| Kenwood TS-590SG | sí | sí | – | – | – | A = B | silenciador, NB, NR |
| Kenwood TS-890S | sí | sí | – | – | sí | A = B | silenciador, NB, NR |
| Kenwood TS-990S | sí | sí | – | sí | – | – | silenciador, NB, ANF, NR |
| Yaesu FT-710 | sí | sí | – | – | sí | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FT-991A | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX10 | sí | sí | – | – | sí | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX101D | sí | sí | – | sí | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX101MP | sí | sí | – | sí | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX3000 | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FT-891 | sí | – | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FT-991 | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FT-450 | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, NR, MN |
| Yaesu FT-450D | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, NR, MN |
| Yaesu FT-950 | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, MN |
| Yaesu FT-2000 | sí | sí | – | sí | sí | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX1200 | sí | sí | – | – | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, MN |
| Yaesu FTDX5000 | sí | sí | – | sí | – | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Yaesu FTDX9000 | sí | sí | – | – | sí | sí | silenciador, desplazar, ranura, NB, ANF, NR |
| Yaesu FTX-1 | sí | sí | – | sí | sí | sí | silenciador, desplazar, ranura, NB, ANF, NR, APF, MN |
| Elecraft K3S | sí | sí | – | sí | sí | – | silenciador, NB, APF |
| Elecraft KX3 | sí | sí | – | sí | sí | – | silenciador, NB, APF |
| Elecraft KX2 | sí | sí | – | sí | sí | – | silenciador, NB, APF |
| Elecraft K4 | sí | sí | – | sí | sí | – | silenciador, NB, APF |
| QRP Labs QMX / QMX+ | sí | sí | – | – | – | – | – |
| QRP Labs QCX / QDX | sí | sí | – | – | – | A = B | silenciador, NB, NR |
| DL2MAN (tr)uSDX | sí | sí | – | – | – | A = B | silenciador, NB, NR |
| Hermes Lite 2 Hermes Lite 2 | sí | sí | – | – | – | – | silenciador, NB, ANF, NR |
| Xiegu G90 / G90S | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Xiegu X6100 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Xiegu X6200 | sí | sí | – | – | sí | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Xiegu X5105 | – | – | – | – | – | sí | silenciador, PBT, ranura, NB, ANF, NR, MN |
| Xiegu G106 / G106C | sin simular | | | | | | |
| Yaesu FT-817 / FT-817ND | sí | – | – | – | – | – | – |
| Yaesu FT-818ND | sí | – | – | – | – | – | – |
| Yaesu FT-857 / FT-857D | sí | – | – | – | – | – | – |
| Yaesu FT-897 | sí | – | – | – | – | – | – |
| Yaesu FT-897D | sí | – | – | – | – | – | – |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | – | – | – | – | – | – | silenciador |
| Kenwood TH-D74A / TH-D74E | sí | sí | – | – | – | – | silenciador |
| Kenwood TH-D75 | sin simular | | | | | | |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | sin simular | | | | | | |

Sin simular:

- **Xiegu G106 y Quansheng UV-K5 / UV-K1:** usan un puente propio, no Hamlib. Solo frecuencia, modo o estado; sin transmisión remota.
- **Kenwood TH-D75:** Hamlib 4.7.2 no la incluye. Necesita una compilación posterior.

## Modos de cada radio

Son los modos que declara el controlador de cada radio, y los que la consola ofrece como botones. Que el controlador declare un modo no garantiza que tu unidad lo tenga activado. En la FTX-1 se han quitado los que esa radio no tiene. Su C4FM no se puede elegir desde la consola: falta probarlo con la radio.

| Radio | Modos |
| --- | --- |
| Icom IC-705 | LSB, USB, CW, CW-R, AM, FM, WFM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-7100 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-7200 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U |
| Icom IC-7300 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Icom IC-7300MK2 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Icom IC-7410 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Icom IC-7600 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7610 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7700 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7760 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7800 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7850 / IC-7851 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-905 | LSB, USB, CW, CW-R, AM, FM, WFM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-9100 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Icom IC-9700 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, D-STAR |
| Icom IC-R8600 | LSB, USB, CW, CW-R, AM, SAM, SAM-L, SAM-U, FM, WFM, RTTY, RTTY-R, D-STAR, P25, dPMR, NXDN, NXDN-N, DCR |
| FlexRadio FLEX-6400 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6400M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6600 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6600M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6700 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8400 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8400M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8600 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8600M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-510 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-510M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-520 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-520M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| Kenwood TS-590S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Kenwood TS-590SG | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Kenwood TS-890S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Kenwood TS-990S | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, D1-L, D1-U, D2-L, D2-U, D3-L, D3-U |
| Yaesu FT-710 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FT-991A | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, C4FM |
| Yaesu FTDX10 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX101D | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX101MP | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX3000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-891 | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U |
| Yaesu FT-991 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, C4FM |
| Yaesu FT-450 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-450D | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-950 | LSB, USB, CW, CW-R, AM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-2000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX1200 | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX5000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX9000 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTX-1 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, PSK |
| Elecraft K3S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft KX3 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft KX2 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft K4 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| QRP Labs QMX / QMX+ | CW, CW-R, DATA-L, DATA-U |
| QRP Labs QCX / QDX | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R |
| DL2MAN (tr)uSDX | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R |
| Hermes Lite 2 Hermes Lite 2 | LSB, USB, CW, AM, FM, RTTY |
| Xiegu G90 / G90S | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X6100 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X6200 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X5105 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu G106 / G106C | LSB, USB, CW, AM |
| Yaesu FT-817 / FT-817ND | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-L, DATA-U, DATA-FM, PSK, PSK-R |
| Yaesu FT-818ND | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-L, DATA-U, DATA-FM, PSK, PSK-R |
| Yaesu FT-857 / FT-857D | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Yaesu FT-897 | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Yaesu FT-897D | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | AM, FM |
| Kenwood TH-D74A / TH-D74E | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM |
| Kenwood TH-D75 | no se pueden elegir desde la estación |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | no se pueden elegir desde la estación |

## Por cliente

| Función | Escritorio (Windows, Linux, macOS) | Navegador | Android |
| --- | :-: | :-: | :-: |
| Consola remota completa | sí | sí | sí |
| Panel de administración | en el equipo de la estación | en el equipo de la estación | – |
| Control local de radios | sí | USB, según navegador | sí |
| Ferrite: control por Bluetooth e imágenes SSTV | sí | sí | sí |
| Ferrite: satélites y Doppler | – | – | sí |
| Satélites FM al DM-32UV BricoHams | – | – | sí |
| Seguir y apuntar a satélites con el móvil | – | – | sí |
| Actualización firmada | sí | la web se actualiza sola | sí |

Los tres clientes muestran la consola que envía la estación. **Para ver los mandos nuevos hay que actualizar el agente de la estación**, no solo el cliente.
