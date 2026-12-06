# Matriz de conexión remota por radio

Fecha: 2026-12-06. Fuentes: `data/remote-station-catalog.json` (versión 1, Hamlib 4.7.2) y
`data/remote-feature-parity.json` (versión 1). Generada a partir de esos dos archivos; si cambian, hay que
generarla de nuevo.

## Cómo leerla

- **Catálogo**: `probada` = verificada con la radio real; `esperada` = perfil completo de Hamlib sin prueba física;
  `beta` = backend de Hamlib en pruebas. Hoy: 1 probada, 42 esperadas, 23 beta.
- **Columnas de función** (`sí`, `parcial`, `pendiente`, `n/a`): lo que el código implementa y prueban los tests del
  repositorio con simuladores. No acreditan una prueba con la radio.
- **PTT (código)** indica si el agente antiguo (v1) sabe conmutar la radio. **En la fase 1 multioperador v2 la TX está
  apagada para todas las radios**, aunque esta columna diga `sí` y aunque se den permisos de TX.
- **Evidencia física (v2)**: prueba real del modo remoto v2 solo RX con esa radio. Una simulación no cuenta.

## Arquitectura de la conexión

La radio se conecta al PC de la estación (USB, o LAN/Wi-Fi según el modelo). El agente RadiCodex habla con ella por
`rigctld` (Hamlib) o por CAT directo en los perfiles que lo usan. Los clientes (navegador, escritorio, Android) solo
hablan con el agente por HTTPS con pin de clave y nunca llegan a `rigctld` (puertos 4532/4533 bloqueados en las rutas
protegidas). Por eso la compatibilidad remota de cada radio es la de su perfil de agente: no depende del cliente.

| Cliente | Modo v2 (fase 1) | Estado |
| --- | --- | --- |
| Navegador en la LAN | Solo RX, sesión firmada | Tests PASS (simulación) |
| Escritorio multiestación (tarea 7) | Solo RX, claves DPAPI / 0600 | Tests PASS; DPAPI en CI de Windows |
| Android multiestación (tarea 8) | Solo RX, claves de Android Keystore | Lógica PASS en JVM; Robolectric y APK en CI; móvil real NOT RUN |

## Radios

| Fabricante | Modelo | Enlaces | Hamlib | Familia | Catálogo | Frec./modo | S-meter | Audio RX | Cascada | PTT (código) | Evidencia física (v2) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DL2MAN | (tr)uSDX | USB | 2055 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Elecraft | K3S | USB | 2043 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Elecraft | K4 | USB, LAN, Wi-Fi | 2047 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | AURORA-510 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | AURORA-510M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | AURORA-520 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | AURORA-520M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-6400 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-6400M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-6600 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-6600M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-6700 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-8400 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-8400M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-8600 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| FlexRadio | FLEX-8600M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Hermes Lite 2 | Hermes Lite 2 | LAN | 2040 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-705 | USB, LAN, Wi-Fi | 3085 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7100 | USB | 3070 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7200 | USB | 3061 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7300 | USB | 3073 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7300MK2 | USB | 3094 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7410 | USB | 3067 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7600 | USB | 3063 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7610 | USB, LAN | 3078 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7700 | USB | 3062 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7760 | USB, LAN | 3092 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7800 | USB | 3056 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-7850 / IC-7851 | USB, LAN | 3075 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-905 | USB, LAN, Wi-Fi | 3090 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-9100 | USB | 3068 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-9700 | USB, LAN | 3081 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Icom | IC-R8600 | USB, LAN | 3079 | hamlib-rx | esperada | sí | sí | sí | sí | n/a | NOT RUN (solo simulación genérica de rigctld) |
| Kenwood | TH-D75 | USB | None | thd75 | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Kenwood | TS-590S | USB | 2031 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Kenwood | TS-590SG | USB | 2037 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Kenwood | TS-890S | USB | 2041 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Kenwood | TS-990S | USB | 2039 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| QRP Labs | QCX / QDX | USB | 2052 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| QRP Labs | QMX / QMX+ | USB | 2057 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Quansheng | UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | USB | None | quansheng-cat | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Xiegu | G106 / G106C | USB | None | xiegu-civ | beta | pendiente | pendiente | sí | sí | pendiente | NOT RUN (solo simulación genérica de rigctld) |
| Xiegu | G90 / G90S | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | NOT RUN (solo simulación genérica de rigctld) |
| Xiegu | X5105 | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | NOT RUN (solo simulación genérica de rigctld) |
| Xiegu | X6100 | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | NOT RUN (solo simulación genérica de rigctld) |
| Xiegu | X6200 | USB | 3091 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-2000 | USB | 1029 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-450 | USB | 1027 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-450D | USB | 1046 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-710 | USB | 1049 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-817 / FT-817ND | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-818ND | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-857 / FT-857D | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-891 | USB | 1036 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-897 / FT-897D | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-950 | USB | 1028 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-991 | USB | 1035 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FT-991A | USB | 1035 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX10 | USB | 1042 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX101D | USB | 1040 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX101MP | USB | 1044 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX1200 | USB | 1034 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX3000 | USB | 1037 | hamlib-tx | esperada | sí | sí | sí | sí | sí | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX5000 | USB | 1032 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTDX9000 | USB | 1030 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | NOT RUN (solo simulación genérica de rigctld) |
| Yaesu | FTX-1 | USB | 1051 | ftx1 | probada | sí | sí | sí | sí | sí | CAT RX real PASS 2026-12-05 (rama de fase 1 `08b53129`: frecuencia, modo, VFO y S-meter, TX apagada; ver RS-13e). Audio RX NOT RUN |

## Radios por LAN o Wi-Fi

- **Elecraft K4** (USB, LAN, Wi-Fi): Por USB o por red en el puerto 9200 (-r host:9200).
- **FlexRadio AURORA-510** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-510M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-520** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-520M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6400** (LAN, Wi-Fi): Slice A de SmartSDR por red directa (host:puerto del CAT de SmartSDR). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6400M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6600** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6600M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6700** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8400** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8400M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8600** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8600M** (LAN, Wi-Fi): Slice A de SmartSDR por red directa. Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **Hermes Lite 2 Hermes Lite 2** (LAN): CAT OpenHPSDR de piHPSDR: piHPSDR debe estar en marcha en la estacion y el agente se conecta a su puerto CAT. El espectro lo calculamos nosotros a partir de su IQ.
- **Icom IC-705** (USB, LAN, Wi-Fi): USB por CI-V (CP210x). Por Wi-Fi o LAN Hamlib no tiene protocolo Icom de red: usa wfview en el ordenador de la estacion con su servidor compatible con rigctld y apunta el agente a el.
- **Icom IC-7610** (USB, LAN): USB por CI-V. Por LAN usa wfview en el ordenador de la estacion con su servidor compatible con rigctld y apunta el agente a el.
- **Icom IC-7760** (USB, LAN): Soporte Alpha en Hamlib 4.7.2: experimental. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-7850 / IC-7851** (USB, LAN): Mismo modelo Hamlib para ambos. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-905** (USB, LAN, Wi-Fi): Por LAN o Wi-Fi usa wfview con su servidor compatible con rigctld.
- **Icom IC-9700** (USB, LAN): USB por CI-V. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-R8600** (USB, LAN): Solo receptor. Por LAN usa wfview con su servidor compatible con rigctld.

## Rotores

| Fabricante | Modelo | Hamlib | Fase 1 v2 | Evidencia física |
| --- | --- | --- | --- | --- |
| Hy-Gain | DCU-1 / DCU-1X | 403 | solo parada en v2 | NOT RUN |
| Green Heron | RT-21 | 405 | solo parada en v2 | NOT RUN |
| Hy-Gain | DCU2 / DCU3 / YRC-1 | 406 | solo parada en v2 | NOT RUN |

## Resumen

- Con radio real solo está probado el **Yaesu FTX-1**: lectura CAT en la rama de fase 1 con TX apagada (banco del
  2026-12-05, RS-13e de `docs/VALIDACION-PRIMERA-VERSION.md`). Su audio RX remoto sigue NOT RUN. El resto es
  `NOT RUN`: cubierto únicamente por la simulación genérica de `rigctld` de los tests.
- Ninguna radio transmite en la fase 1. Las pruebas de TX se harán con el operador presente, siguiendo el guion.
- Antes de marcar otra radio como `probada` hay que repetir el banco RX (frecuencia, modo, S-meter, audio RX, parada)
  con esa radio y anotar firmware, cable y sistema operativo.
