# Matriz de conexión remota por radio

Fecha: 2026-12-22. Las tablas de radios salen de `data/remote-station-catalog.json` (Hamlib 4.7.2),
`data/remote-feature-parity.json` y los mapas de menús. Si cambian, ejecuta `node scripts/connection-matrix.cjs`;
`tests/remote-parity.test.cjs` falla si la página no está al día.

## Cómo leerla

- **Catálogo**: `probada` = verificada con la radio real; `esperada` = perfil completo de Hamlib sin prueba física;
  `beta` = perfil o backend en pruebas.
- **Columnas de función** (`sí`, `parcial`, `pendiente`, `n/a`): lo que el código implementa y prueban los tests del
  repositorio con simuladores. No acreditan una prueba con la radio.
- **PTT (código)** indica si el agente antiguo (v1) sabe conmutar la radio. **En la fase 1 multioperador v2 la TX está
  apagada para todas las radios**, aunque esta columna diga `sí` y aunque se den permisos de TX.
- **Radio simulada**: `tests/radio-catalog-hamlib.test.cjs` arranca el `rigctld` instalado con los argumentos reales de
  la estación, lo conecta a una radio simulada (`tests/helpers/cat-sims.cjs`) y comprueba con nuestro cliente que lee y
  cambia la frecuencia y el modo, que lee el PTT (salvo en el IC-R8600, que no transmite) y que nada pone la radio en
  transmisión. Demuestra que perfil, Hamlib y cliente encajan; **no acredita una radio física**. La prueba se omite si
  Hamlib no está instalado, como ocurre en el CI. La TH-D75 necesita el Hamlib de WSJT-X (4.7.3 o posterior).
- **Evidencia física**: solo lo que un registro fechado del repositorio documenta con esa radio. Por decisión del
  proyecto, los caminos que van por Hamlib se dan por validados aunque aquí ponga «sin prueba»; el código CAT propio no.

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

<!-- connection-matrix:start -->

71 radios: 1 probada, 44 esperadas y 26 beta. 69 usan Hamlib y 2, un puente CAT propio.

| Fabricante | Modelo | Enlaces | Hamlib | Catálogo | Frec./modo | S-meter | Audio RX | PTT (código) | Ajustes de menú | Radio simulada | Evidencia física |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DL2MAN | (tr)uSDX | USB | 2055 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | CAT desde PC 2026-11-01 (`docs/PRUEBAS-CAT-MULTIRADIO.md`) |
| Elecraft | K3S | USB | 2043 | esperada | sí | sí | sí | sí | 15 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Elecraft | K4 | USB, LAN, Wi-Fi | 2047 | esperada | sí | sí | sí | sí | 89 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Elecraft | KX2 | USB | 2044 | esperada | parcial | sí | sí | parcial | 40 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Elecraft | KX3 | USB | 2045 | esperada | parcial | sí | sí | parcial | 55 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | AURORA-510 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | AURORA-510M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | AURORA-520 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | AURORA-520M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-6400 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-6400M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-6600 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-6600M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-6700 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-8400 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-8400M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-8600 | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| FlexRadio | FLEX-8600M | LAN, Wi-Fi | 23005 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Hermes Lite 2 | Hermes Lite 2 | LAN | 2040 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-705 | USB, LAN, Wi-Fi | 3085 | esperada | sí | sí | sí | sí | 73 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7100 | USB | 3070 | esperada | sí | sí | sí | sí | 187 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7200 | USB | 3061 | esperada | sí | sí | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7300 | USB | 3073 | esperada | sí | sí | sí | sí | 1 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7300MK2 | USB | 3094 | beta | parcial | sí | sí | parcial | 105 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7410 | USB | 3067 | esperada | sí | sí | sí | sí | 75 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7600 | USB | 3063 | esperada | sí | sí | sí | sí | 154 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7610 | USB, LAN | 3078 | esperada | sí | sí | sí | sí | 125 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7700 | USB | 3062 | esperada | sí | sí | sí | sí | 184 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7760 | USB, LAN | 3092 | beta | parcial | sí | sí | parcial | 175 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7800 | USB | 3056 | esperada | sí | sí | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-7850 / IC-7851 | USB, LAN | 3075 | esperada | sí | sí | sí | sí | 260 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-905 | USB, LAN, Wi-Fi | 3090 | esperada | sí | sí | sí | sí | 262 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-9100 | USB | 3068 | esperada | sí | parcial | sí | sí | 144 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-9700 | USB, LAN | 3081 | esperada | sí | sí | sí | sí | 253 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Icom | IC-R8600 | USB, LAN | 3079 | esperada | sí | sí | sí | n/a | 146 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TH-D74A / TH-D74E | USB | 2042 | beta | parcial | parcial | sí | n/a | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TH-D75 | USB | 2059 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TH-D7A / TH-D7E (D7G variants unverified) | USB | 2017 | beta | parcial | parcial | sí | n/a | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TS-590S | USB | 2031 | esperada | sí | sí | sí | sí | 88 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TS-590SG | USB | 2037 | esperada | sí | sí | sí | sí | 100 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TS-890S | USB | 2041 | esperada | sí | sí | sí | sí | 153 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Kenwood | TS-990S | USB | 2039 | esperada | sí | sí | sí | sí | 183 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| QRP Labs | QCX / QDX | USB | 2052 | esperada | sí | sí | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| QRP Labs | QMX / QMX+ | USB | 2057 | esperada | sí | parcial | sí | sí | — | Hamlib real (`radio-catalog-hamlib`) | consola en RX y lectura de 541 ajustes (`docs/estado/INFORME-TX-REMOTA-2026-12-15.md`) |
| Quansheng | UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | USB | — | beta | parcial | pendiente | sí | n/a | — | puente propio (`remote-native-cat`) | sin prueba |
| Xiegu | G106 / G106C | USB | — | beta | parcial | pendiente | sí | n/a | — | puente propio (`remote-native-cat`) | sin prueba |
| Xiegu | G90 / G90S | USB | 3088 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Xiegu | X5105 | USB | 3089 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Xiegu | X6100 | USB | 3087 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Xiegu | X6200 | USB | 3091 | beta | parcial | parcial | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-2000 | USB | 1029 | beta | parcial | sí | sí | parcial | 155 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-450 | USB | 1027 | beta | parcial | sí | sí | parcial | 64 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-450D | USB | 1046 | beta | parcial | sí | sí | parcial | 64 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-710 | USB | 1049 | esperada | sí | sí | sí | sí | 302 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-817 / FT-817ND | USB | 1020 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-818ND | USB | 1041 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-857 / FT-857D | USB | 1022 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-891 | USB | 1036 | beta | parcial | sí | sí | parcial | 165 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-897 | USB | 1023 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-897D | USB | 1043 | beta | parcial | sí | sí | parcial | — | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-950 | USB | 1028 | beta | parcial | parcial | sí | parcial | 124 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-991 | USB | 1035 | beta | parcial | sí | sí | parcial | 157 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FT-991A | USB | 1035 | esperada | sí | sí | sí | sí | 159 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX10 | USB | 1042 | esperada | sí | sí | sí | sí | 203 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX101D | USB | 1040 | esperada | sí | sí | sí | sí | 199 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX101MP | USB | 1044 | esperada | sí | sí | sí | sí | 199 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX1200 | USB | 1034 | beta | parcial | sí | sí | parcial | 202 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX3000 | USB | 1037 | esperada | sí | sí | sí | sí | 202 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX5000 | USB | 1032 | beta | parcial | sí | sí | parcial | 182 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTDX9000 | USB | 1030 | beta | parcial | parcial | sí | parcial | 182 | Hamlib real (`radio-catalog-hamlib`) | sin prueba |
| Yaesu | FTX-1 | USB | 1051 | probada | sí | sí | sí | sí | 403 | Hamlib real (`radio-catalog-hamlib`) | CAT RX 2026-12-05 (RS-13e de `docs/VALIDACION-PRIMERA-VERSION.md`) |

### Notas por radio

- **Icom IC-705**: USB por CI-V (CP210x). Por Wi-Fi o LAN Hamlib no tiene protocolo Icom de red: usa wfview en el ordenador de la estacion con su servidor compatible con rigctld y apunta el agente a el.
- **Icom IC-7100**: USB por CI-V. Ajusta la velocidad CI-V del equipo a la indicada.
- **Icom IC-7200**: Sin FM. USB por CI-V mediante puente FTDI.
- **Icom IC-7300**: USB por CI-V (CP210x). Ajusta CI-V USB Baud Rate y CI-V USB Echo Back segun la guia de Hamlib.
- **Icom IC-7300MK2**: Soporte Beta en Hamlib 4.7.2: puede haber funciones incompletas.
- **Icom IC-7410**: USB por CI-V mediante puente FTDI.
- **Icom IC-7600**: USB por CI-V mediante puente FTDI.
- **Icom IC-7610**: USB por CI-V. Por LAN usa wfview en el ordenador de la estacion con su servidor compatible con rigctld y apunta el agente a el.
- **Icom IC-7700**: CI-V por puerto serie o adaptador USB.
- **Icom IC-7760**: Soporte Alpha en Hamlib 4.7.2: experimental. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-7800**: CI-V por puerto serie o adaptador USB.
- **Icom IC-7850 / IC-7851**: Mismo modelo Hamlib para ambos. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-905**: Por LAN o Wi-Fi usa wfview con su servidor compatible con rigctld.
- **Icom IC-9100**: 23 cm solo con la unidad opcional.
- **Icom IC-9700**: USB por CI-V. Por LAN usa wfview con su servidor compatible con rigctld.
- **Icom IC-R8600**: Solo receptor. Por LAN usa wfview con su servidor compatible con rigctld.
- **FlexRadio FLEX-6400**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6400M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6600**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6600M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-6700**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8400**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8400M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8600**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio FLEX-8600M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-510**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-510M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-520**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **FlexRadio AURORA-520M**: Slice A de SmartSDR por red directa: IP de la radio con el puerto 4992 (Hamlib usa siempre ese puerto y rechaza 127.0.0.1). Alternativa: modelo 2036 (F6K) a traves de SmartSDR CAT.
- **Kenwood TS-590S**: USB integrado (CP210x). Ajusta la velocidad del menu a la indicada.
- **Kenwood TS-590SG**: USB integrado (CP210x). Ajusta la velocidad del menu a la indicada.
- **Kenwood TS-890S**: USB integrado. Comprueba la velocidad del menu de comunicacion.
- **Kenwood TS-990S**: USB integrado. Comprueba la velocidad del menu de comunicacion.
- **Yaesu FT-710**: USB CP210x. Usa el puerto COM "Enhanced" si hay dos.
- **Yaesu FT-991A**: USB CP210x. Usa el puerto COM "Enhanced" para CAT.
- **Yaesu FTDX10**: USB CP210x doble. Usa el puerto COM "Enhanced" para CAT.
- **Yaesu FTDX101D**: USB CP210x doble. Usa el puerto COM "Enhanced" para CAT.
- **Yaesu FTDX101MP**: USB CP210x doble. Usa el puerto COM "Enhanced" para CAT.
- **Yaesu FTDX3000**: CAT por USB o puerto serie.
- **Yaesu FT-891**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FT-991**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS. Usa el mismo modelo Hamlib que el FT-991A.
- **Yaesu FT-450**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FT-450D**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FT-950**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FT-2000**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FTDX1200**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FTDX5000**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FTDX9000**: Sin probar con una radio real. Modelo y bandas segun Hamlib. Conexion fisica sin verificar: puede ser USB o puerto serie con adaptador, segun el modelo. Hamlib admite de 4800 a 38400 baudios y usa RTS/CTS: pon la misma velocidad en la radio. DTR se deja apagado al abrir. Antes de conectar, revisa en la radio los menus de PTT o manipulacion por DTR/RTS.
- **Yaesu FTX-1**: Verificado con hardware real: CAT en el puerto COM "Enhanced" del CP2105, 38400 8N1, VFO Main/Sub. ATT devuelve RPRT -9 y AGC responde en unos 2,6 s. El 26AA:0030 es la interfaz YAESU HRI y NO es CAT. Con ATAS-120 elige «ATAS» como sintonizador: AC123 inicia la sintonia y la consola la acota (20 s, ROE alta, perdida de latido) y la corta con AC120 + TX0. Sintonizador, medidores de TX (ALC/PO/ROE) y potencia usan CAT directo (AC10x, AC12x, RM4-6, RI0, PC) porque Hamlib no los resuelve bien: la potencia en vatios de Hamlib no es fiable y la curva de ROE directa aun no esta calibrada.
- **Elecraft K3S**: CAT por el cable USB-serie del K3S. La velocidad debe coincidir con el menu CONFIG:RS232.
- **Elecraft KX3**: CAT por el cable USB-serie (KXUSB) del KX3. La velocidad debe coincidir con el menu RS232.
- **Elecraft KX2**: CAT por el cable USB-serie (KXUSB) del KX2. La velocidad debe coincidir con el menu RS232.
- **Elecraft K4**: Por USB o por red en el puerto 9200 (-r host:9200).
- **QRP Labs QMX / QMX+**: USB CDC 0483:A34C a 38400 con DTR/RTS en bajo.
- **QRP Labs QCX / QDX**: El QDX trae USB; el QCX necesita un adaptador serie.
- **DL2MAN (tr)uSDX**: CH340 a 115200 8N1; el equipo necesita unos 1,5 s tras abrir el puerto antes del primer comando.
- **Hermes Lite 2 Hermes Lite 2**: CAT OpenHPSDR de piHPSDR: piHPSDR debe estar en marcha en la estacion y el agente se conecta a su puerto CAT. El espectro lo calculamos nosotros a partir de su IQ.
- **Xiegu G90 / G90S**: CAT CI-V a 19200 baud, 8N1. El perfil llama a la direccion CI-V 0x88 del G90 de serie (Hamlib 4.7.2 usaria 0xA4 y no habria respuesta); si la cambiaste en el menu, vuelve a ponerla en 0x88. Pendiente de prueba fisica.
- **Xiegu X6100**: USB-C DEV, CAT CI-V. Selecciona la misma velocidad que en el equipo. Pendiente de prueba fisica.
- **Xiegu X6200**: USB-C DEV (CH342). Modelo Hamlib 3091 solo como referencia de terceros: rangos TX de Hamlib no fiables (Hamlib#2288), baudios y direccion pendientes de fuente. Sin prueba fisica.
- **Xiegu X5105**: CI-V por puerto COMM, 8N1 hasta 19200 baud. Segun el manual X5105, hasta 5 W en SSB/CW/FM. Pendiente de prueba fisica.
- **Xiegu G106 / G106C**: CI-V a 19200 baud, 8N1, direccion 0x70 para G106. Puente local para frecuencia y modo; PTT remoto deshabilitado.
- **Yaesu FT-817 / FT-817ND**: Hamlib FT-817/817ND, CAT de cinco bytes. Ajusta la velocidad para que coincida con el menu CAT de la radio.
- **Yaesu FT-818ND**: Hamlib FT-818, aplicable a FT-818ND. Ajusta la velocidad para que coincida con el menu CAT de la radio.
- **Yaesu FT-857 / FT-857D**: Hamlib FT-857/857D, CAT de cinco bytes. Ajusta la velocidad para que coincida con el menu CAT de la radio.
- **Yaesu FT-897**: Hamlib FT-897, CAT de cinco bytes. El FT-897D tiene su propio perfil.
- **Yaesu FT-897D**: Hamlib FT-897D, CAT de cinco bytes. Ajusta la velocidad para que coincida con el menu CAT de la radio.
- **Kenwood TH-D7A / TH-D7E (D7G variants unverified)**: Puerto PC serie 9600 8N1 mediante cable PG-4W y adaptador USB-serie adecuado; seleccionar puerto PC, no GPS/TNC. TH-D7G y variantes E pendientes de prueba. Al cambiar de modo, Hamlib 4.7.2 devuelve un error de protocolo aunque la radio obedece (recorta la respuesta un byte). CAT operativo por Hamlib, sin TX remoto ni menu interno verificado.
- **Kenwood TH-D74A / TH-D74E**: Micro-USB con puerto COM virtual; modo PC CAT, no KISS/GPS. Hamlib 9600 8N1; control operativo beta, sin TX remoto ni menu interno verificado. Confirmar variante y firmware.
- **Kenwood TH-D75**: USB CDC, Hamlib TH-D75 a 9600 baud, 8N1. Requiere una compilacion con TH-D75, como la rama Hamlib-4.7 posterior al backport. La etiqueta 4.7.2 no lo incluye.
- **Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN)**: Puente local por COM a 38400 baud. Requiere firmware BricoHams Satellite o F4HWN con CAT v1/v2 activo; frecuencia y estado PTT. PTT remoto deshabilitado.

<!-- connection-matrix:end -->

## Rotores

| Fabricante | Modelo | Hamlib | Fase 1 v2 | Evidencia física |
| --- | --- | --- | --- | --- |
| Hy-Gain | DCU-1 / DCU-1X | 403 | solo parada en v2 | NOT RUN |
| Green Heron | RT-21 | 405 | solo parada en v2 | NOT RUN |
| Hy-Gain | DCU2 / DCU3 / YRC-1 | 406 | solo parada en v2 | NOT RUN |

## Límites conocidos de Hamlib 4.7.2

- **Xiegu G90**: Hamlib 4.7.2 llama a la dirección CI-V `0xA4`, pero la radio de serie usa `0x88` (corregido en la rama
  principal de Hamlib). El perfil fija `civaddr=0x88`.
- **FlexRadio y Aurora**: Hamlib usa siempre el puerto 4992 y rechaza `127.0.0.1`; hay que poner la IP de la radio.
- **Kenwood TH-D7A/E**: al cambiar de modo, la radio obedece pero Hamlib devuelve un error de protocolo.
- **Kenwood TH-D75**: el modelo 2059 no existe en 4.7.2. La estación usa el `rigctld` de WSJT-X si está instalado
  (`RADICODEX_WSJTX_BIN` indica su carpeta).

Antes de marcar otra radio como `probada` hay que repetir el banco RX (frecuencia, modo, S-meter, audio RX y parada) con
esa radio y anotar firmware, cable y sistema operativo.
