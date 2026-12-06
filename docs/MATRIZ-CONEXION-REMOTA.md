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
- **Simulador Hamlib 4.7.2 (v2 RX)**: el agente v2 real, con `rigctld` 4.7.2 real, contra el simulador de protocolo
  de Hamlib (`simulators/`) en un pty, en la nube (2026-12-06). Comprueba que el agente lee la frecuencia, la cambia y
  rechaza la TX con el protocolo CAT de ese modelo. El modo y el S-meter solo se leen cuando el simulador los implementa.
  Es una simulación: no acredita la radio. Hamlib se compiló desde `hamlib-4.7.2.tar.gz` de la versión oficial en GitHub
  (SHA-256 `ae1fcf2dbc80ea0786ea8f047b09399c3f7737d1930442f61a031708ed33e88f`), solo para estas pruebas y fuera de Git;
  `rigctld` escuchó en puertos aleatorios de 127.0.0.1, nunca en 4532 ni 4533.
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

| Fabricante | Modelo | Enlaces | Hamlib | Familia | Catálogo | Frec./modo | S-meter | Audio RX | Cascada | PTT (código) | Simulador Hamlib 4.7.2 (v2 RX) | Evidencia física (v2) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DL2MAN | (tr)uSDX | USB | 2055 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Lectura PASS; TX rechazada. El cambio de frecuencia falla también con rigctl directo (error de protocolo del simulador) | NOT RUN |
| Elecraft | K3S | USB | 2043 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Elecraft | K4 | USB, LAN, Wi-Fi | 2047 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| FlexRadio | AURORA-510 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | AURORA-510M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | AURORA-520 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | AURORA-520M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-6400 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-6400M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-6600 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-6600M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-6700 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-8400 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-8400M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-8600 | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| FlexRadio | FLEX-8600M | LAN, Wi-Fi | 23005 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Sin simulador: SmartSDR (23005) va por red y Hamlib no trae simulador | NOT RUN |
| Hermes Lite 2 | Hermes Lite 2 | LAN | 2040 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | Sin simulador compatible (el Kenwood genérico es rechazado al abrir) | NOT RUN |
| Icom | IC-705 | USB, LAN, Wi-Fi | 3085 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7100 | USB | 3070 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7200 | USB | 3061 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7300 | USB | 3073 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7300MK2 | USB | 3094 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simic7300`) | NOT RUN |
| Icom | IC-7410 | USB | 3067 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simicgeneric`) | NOT RUN |
| Icom | IC-7600 | USB | 3063 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7610 | USB, LAN | 3078 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7700 | USB | 3062 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-7760 | USB, LAN | 3092 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | Simulador genérico no compatible con el backend (rigctld no responde) | NOT RUN |
| Icom | IC-7800 | USB | 3056 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simicgeneric`) | NOT RUN |
| Icom | IC-7850 / IC-7851 | USB, LAN | 3075 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-905 | USB, LAN, Wi-Fi | 3090 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-9100 | USB | 3068 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Icom | IC-9700 | USB, LAN | 3081 | hamlib-tx | esperada | sí | sí | sí | sí | sí | Lectura PASS; TX rechazada. Tras cambiar la frecuencia, la lectura da 1296,011 MHz: pasa igual con rigctl solo al pedir el split (`s`), así que es cosa de Hamlib 4.7.2 con el simulador, no del agente. Por verificar con la radio | NOT RUN |
| Icom | IC-R8600 | USB, LAN | 3079 | hamlib-rx | esperada | sí | sí | sí | sí | n/a | PASS: lectura, cambio de frecuencia y TX rechazada (3 de 3). El simulador tarda unos 8 s en abrir; el primer arnés esperaba solo 4 s por respuesta | NOT RUN |
| Kenwood | TH-D75 | USB | None | thd75 | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Kenwood | TS-590S | USB | 2031 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Kenwood | TS-590SG | USB | 2037 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simts590`) | NOT RUN |
| Kenwood | TS-890S | USB | 2041 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Kenwood | TS-990S | USB | 2039 | hamlib-tx | esperada | sí | sí | sí | sí | sí | Lectura PASS; TX rechazada. El simulador no responde a SM (S-meter); la espera corta la conexión y el cambio de frecuencia simultáneo da 502 | NOT RUN |
| QRP Labs | QCX / QDX | USB | 2052 | hamlib-tx | esperada | sí | sí | sí | sí | sí | Simulador de QRP Labs no compatible con el backend 4.7.2 (IF y VN) | NOT RUN |
| QRP Labs | QMX / QMX+ | USB | 2057 | hamlib-tx | esperada | sí | parcial | sí | sí | sí | Simulador de QRP Labs no compatible con el backend 4.7.2 (IF y VN) | NOT RUN |
| Quansheng | UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | USB | None | quansheng-cat | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Xiegu | G106 / G106C | USB | None | xiegu-civ | beta | pendiente | pendiente | sí | sí | pendiente | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Xiegu | G90 / G90S | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Xiegu | X5105 | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Xiegu | X6100 | USB | None | xiegu-civ | beta | parcial | parcial | sí | sí | pendiente | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Xiegu | X6200 | USB | 3091 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simxiegux6100`) | NOT RUN |
| Yaesu | FT-2000 | USB | 1029 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simyaesu`) | NOT RUN |
| Yaesu | FT-450 | USB | 1027 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FT-450D | USB | 1046 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simft450`) | NOT RUN |
| Yaesu | FT-710 | USB | 1049 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FT-817 / FT-817ND | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Yaesu | FT-818ND | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Yaesu | FT-857 / FT-857D | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Yaesu | FT-891 | USB | 1036 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simyaesu`) | NOT RUN |
| Yaesu | FT-897 / FT-897D | USB | None | android-fivebyte | beta | parcial | pendiente | sí | sí | parcial | n/a: CAT nativo del agente (pruebas propias del repositorio) | NOT RUN |
| Yaesu | FT-950 | USB | 1028 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simyaesu`) | NOT RUN |
| Yaesu | FT-991 | USB | 1035 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FT-991A | USB | 1035 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX10 | USB | 1042 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simftdx101`) | NOT RUN |
| Yaesu | FTDX101D | USB | 1040 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX101MP | USB | 1044 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX1200 | USB | 1034 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX3000 | USB | 1037 | hamlib-tx | esperada | sí | sí | sí | sí | sí | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX5000 | USB | 1032 | hamlib-beta | beta | parcial | sí | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada | NOT RUN |
| Yaesu | FTDX9000 | USB | 1030 | hamlib-beta | beta | parcial | parcial | sí | sí | parcial | PASS: lectura, cambio de frecuencia y TX rechazada (simulador de otro modelo: `simyaesu`) | NOT RUN |
| Yaesu | FTX-1 | USB | 1051 | ftx1 | probada | sí | sí | sí | sí | sí | Sin simulador: el de Yaesu responde con el ID del FT-991 y el backend lo rechaza | CAT RX real PASS 2026-12-05 (rama de fase 1 `08b53129`: frecuencia, modo, VFO y S-meter, TX apagada; ver RS-13e). Audio RX NOT RUN |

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
  `NOT RUN` con radio real.
- Con el simulador de protocolo de Hamlib 4.7.2, el agente v2 lee y cambia la frecuencia y rechaza la TX en **35**
  radios. En 3 más (IC-9700, TS-990S, (tr)uSDX) la lectura pasa y el cambio de frecuencia falla por limitaciones de
  Hamlib o del simulador, no del agente. Las 13 FlexRadio (SmartSDR por red), el FTX-1, el HL2, el IC-7760 y los QRP Labs
  no tienen simulador compatible. Las 10 con CAT nativo del agente se prueban con las pruebas propias del repositorio.
- Ninguna radio transmite en la fase 1. Las pruebas de TX se harán con el operador presente, siguiendo el guion.
- Antes de marcar otra radio como `probada` hay que repetir el banco RX (frecuencia, modo, S-meter, audio RX, parada)
  con esa radio y anotar firmware, cable y sistema operativo.
