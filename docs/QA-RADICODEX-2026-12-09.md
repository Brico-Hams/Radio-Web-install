# RadiCodex · Registro de solicitudes y QA · 9 de diciembre de 2026

Rama de trabajo `fix/admin-radio-connection`. Las evidencias de catálogo, integración emulada y comprobación con equipos físicos corresponden a niveles de validación distintos. La puerta de publicación a `main` requiere una ejecución satisfactoria de la batería y una integración que conserve el historial remoto.

## Solicitudes del chat y criterios de cierre

| ID | Solicitud | Entrega y comprobación | Pendiente |
| --- | --- | --- | --- |
| 01 | Interfaz USB para QMR+/QMX+ | Perfil QRP Labs QMX/QMX+ y alta CAT por USB CDC, VID/PID 0483:A34C, selección de COM y velocidad | Confirmar identificación del equipo solicitado y probar el QMX+ conectado |
| 02 | Detectar hardware y firmware, y configurar y operar QRP Labs de forma remota | Enumeración de puertos, perfil CAT QMX/QMX+ y lectura de firmware `VN` verificada en emulación | Detectar modelo físico exacto, comprobar la consulta de firmware en hardware, implementar la configuración de menús y cubrir el resto de QRP Labs |
| 03 | Alta por COM o IP para Icom, Kenwood y Yaesu. Soporte para (tr)uSDX, Hermes-Lite 2 y SDR con RX/TX | Configuración por fabricante, familia, perfil y transporte. LAN admite un puente rigctld. Hermes-Lite 2 requiere el CAT de piHPSDR | Comprobar IP nativa y audio/SDR por modelo, completar RX/TX donde falte |
| 04 | Corregir el formulario que solo admitía el nombre | Selector de fabricante, familia, modelo y conexión, COM o ruta serie, velocidad, IP y puerto LAN | Verificación visual del formulario en el escritorio instalado |
| 05 | Obtener la lista de radios soportadas | Inventario importado en `data/local-hamlib-radios.json`. Capacidades de cada modelo en el CSV WSJT-X y la matriz de paridad | Clasificar la aceptación física por firmware, transporte y función |
| 06 | Integrar TH-D75, FT-817/817ND, FT-818ND, FT-857/857D, FT-897/897D, G90/G90S, X6100, X5105, G106/G106C y UV-K5/UV-K1 | Perfiles seleccionables. G106 y Quansheng mediante puente CAT local. TH-D75 requiere un Hamlib que enumere el modelo 2059 | Ensayar cada variante real y su versión de firmware |
| 07 | Evaluar WSJT-X y probar TX/PTT en cada radio | 316 entradas del binario local WSJT-X auditadas, incluidas las entradas virtuales. Integración emulada de control CAT y rechazo de PTT sin permiso | Aceptación TX/PTT por equipo real. Esta interfaz de permisos habilita roles RX |
| 08 | Verificar LAN sin licencias adicionales | La ruta del agente usa rigctld por TCP y el flujo de RadiCodex carece de activación comercial | Comprobar si cada fabricante exige software, licencia o adaptador para su LAN nativa |
| 09 | Ampliar librerías locales y probar todos los modelos con controles por fabricante, familia y puerto | Inventario local con 314 modelos importados de Hamlib, perfiles incorporados y controles que dependen de capacidades | Ensayar cada combinación física de radio, transporte, firmware y sistema operativo |
| 10 | Generar QR para conexión privada | QR local para invitación LAN, ligado al emparejamiento de estación | QR para Tor |
| 11 | Crear red privada Tor | Requisito y criterios documentados en la guía de estación | Servicio onion v3, autorización X25519 por cliente, invitación con caducidad, revocación y prueba fuera de la LAN |
| 12 | Integrar radios y emular conexión agente–cliente | Prueba del cliente y agente reales con HTTP en memoria, invitación, confirmación, sesión, inventario, CAT de tres radios, lectura VN del QMX, permisos, liberación y guardas PTT | TLS y WebSocket reales, LAN entre equipos y Android |
| 13 | Corregir audio TX metálico y entrecortado | Se corrige la pérdida inicial de 960 muestras a 48 kHz al abrir el flujo Ogg/Opus. La salida Windows acumula tres bloques de 20 ms y también arranca con flujos cortos. Se desactivan la supresión de ruido y la ganancia automática del micrófono para la ruta de voz | Medir voz de extremo a extremo y capturar audio a la salida de una radio real para verificar el síntoma |
| 14 | RBAC de estación y radio | PIN local de administración. Roles por operador, estación y radio. En el cliente solo se enumeran las radios asignadas. El agente comprueba comandos y escucha. Los permisos existentes se conservan | Administradores delegados con cuentas independientes y prueba de la interfaz instalada |
| 15 | QA de todos los módulos, entrega y push a main | Matriz de cobertura y evidencia reproducible más abajo | Pruebas que requieren sockets, radios, cliente Android y Tor. Integrar y publicar cuando la puerta de QA esté verde |

## Cobertura comprobada y límites

| Módulo | Evidencia automatizada | Alcance pendiente |
| --- | --- | --- |
| Catálogo y paridad | `remote-parity.test.cjs`, `remote-station.test.cjs`, inventarios de WSJT-X y Hamlib | Representa capacidades declaradas, no aceptación de todas las funciones por radio |
| Agente, supervisor y adaptadores | `remote-radio-profiles-emulated.test.cjs`, `remote-native-cat.test.cjs`, emulación IC-7000 COM, QMX/QMX+ y puente Quansheng | Equipos reales, puertos y desconexiones USB, LAN propia de fabricantes, SDR |
| Administración y acceso | `remote-access.test.cjs`, `remote-access-backup.test.cjs`, `remote-admin.test.cjs` | Matriz finita de nueve combinaciones de roles sobre dos radios, persistencia, segundo operador aislado y validación de datos. Queda aceptación visual y HTTP real |
| Cliente, sesión y descubrimiento | `remote-radio-profiles-emulated.test.cjs`, `remote-client.test.cjs`, `remote-auth.test.cjs`, `remote-lan.test.cjs`, `remote-tls.test.cjs` | El ensayo emulado comprueba la huella que recibe el transporte de prueba. Handshake, sockets reales y Tor requieren otro entorno |
| Control RX, PTT, recursos y paradas | Suites de control, lease, recursos, confirmación RX, rutas, prioridades y e2e 2a | En la emulación se comprueba que PTT recibe 403 y que ningún CAT emite `T 1`. Falta validar los cortes con radio real y completar las suites que abren sockets |
| Audio RX/TX y waterfall | Suites de audio, TX de voz, WebCodecs y espectro. FFmpeg con tono sintético y comprobación de la duración del Ogg remultiplexado. Compilación y listado de la salida waveOut de Windows | Jitter y pérdida de paquetes en red real, niveles y distorsión en USB, latencia, señal por RF y prueba de reproducción con un dispositivo real |
| Shack, rotor, antenas y accesorios | Suites de equipos de estación, rotor, amplificadores, sintonizador y control de dispositivos | Hardware, concurrencia con la operación física y pruebas HTTP bloqueadas |
| Digital, DX y logs | Suites FT8/FT4, CW, ADIF/QSL y DX Cluster | Servicios externos y señales/ciclo operativo completo |
| Web, desktop, instaladores, firmware, canales y antenas | Batería general `npm test` | El informe de ejecución distingue los fallos de sockets, dependencias o tiempo de los casos funcionales verificables |
| Android e iOS | Pruebas de recursos compartidos incluidas en la batería general | Validar selección de radio, audio, gestión de conexión y pérdida de red en dispositivos |
| Tor y QR | QR LAN y guía de aceptación del modo onion | Falta implementar y probar servicio onion, cliente Tor y credenciales revocables fuera de LAN |

## Hallazgos técnicos

- El guardado de roles añadía todas las radios de la estación a cada operador. Ahora la lista de escucha contiene exclusivamente radios autorizadas. Una lista opcional de control restringe el permiso por radio cuando un mismo operador tiene roles distintos. Los permisos históricos homogéneos mantienen su significado.
- El QMX/QMX+ informa su versión con `VN`, una consulta fija y de solo lectura admitida por el agente. El valor se presenta en la consola cuando la respuesta cumple el formato de firmware de QRP Labs.
- El proxy de escritorio eliminaba el parámetro `radio`. Ahora conserva exclusivamente ese parámetro, también al negociar el WebSocket de audio. La página de estaciones obtiene la lista filtrada por el agente y cada consola mantiene la selección en su URL.
- Al cambiar de estación, una petición de liberación sin identificador fallaba si había varias radios. Ahora el agente resuelve la radio bajo el control del cliente actual y mantiene la confirmación RX de la ruta de liberación.
- Si un equipo no implementaba la lectura de modo, el sondeo omitía las consultas que le seguían, entre ellas PTT. El sondeo conserva PTT y medidores aplicables aunque el modo no esté disponible. La UI solo debe ofrecer modos modificables en los perfiles que los admiten.
- FFmpeg descartaba el primer bloque Opus durante el sondeo con `-fflags nobuffer`. La prueba sintética pasa de 47 688 a 48 648 muestras PCM tras retirar esa opción del decodificador TX, una diferencia de 20 ms. Los ajustes del micrófono y del reproductor Windows tratan causas adicionales plausibles del síntoma, pendientes de medición física.

## Resultados de esta ejecución

- Se intentaron las 118 suites de npm test con un límite de 45 segundos por suite. Resultado inicial de 76 suites correctas, 21 con fallos y 21 interrumpidas al vencer el plazo. El [registro por suite](QA-RADICODEX-2026-12-09-suites.tsv) incluye las repeticiones.
- Se corrigieron las traducciones del formulario y se repitió la prueba de cobertura. Pasaron 24 pruebas de consola, paridad y emulación tras ajustar la regresión del G90 y del G106.
- Pasaron 122 de 123 pruebas en el conjunto de acceso, copias, catálogo, CAT, emulación, audio TX e instaladores. La prueba HTTP del empaquetado falló con `connect EACCES 127.0.0.1`. También pasaron el control estático y el escaneo de secretos.
- La ejecución general sin límite por suite quedó bloqueada. Un socket mínimo reprodujo `connect EACCES 127.0.0.1` fuera de RadiCodex. Otras suites devolvieron `CONNECT_FAILED`, timeout o cierre antes del handshake.
- `git ls-remote` no pudo resolver `github.com`. La referencia local de `origin/main` y la rama de trabajo ya tenían commits exclusivos antes de estos cambios. Falta integrar y publicar en `main` cuando pase el QA completo.
- El banco emulado permitió comprobar órdenes CAT, consulta de firmware y rechazo de PTT sin una radio física. La prueba de audio TX fue sintética y queda pendiente la medición por radio.

## Reproducción

```powershell
npm test
node --test tests/remote-access.test.cjs tests/remote-access-backup.test.cjs tests/remote-radio-profiles-emulated.test.cjs tests/remote-native-cat.test.cjs tests/remote-parity.test.cjs tests/remote-txaudio.test.cjs
powershell.exe -NoProfile -File scripts/winaudio-out.ps1 -List
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe'
git -c core.whitespace=cr-at-eol diff --check
```

Fuentes primarias para el seguimiento técnico [WSJT-X](https://github.com/WSJTX/wsjtx), [control de red Hamlib](https://github.com/Hamlib/Hamlib/wiki/Network-Device-Control) y [autorización cliente onion](https://community.torproject.org/onion-services/advanced/client-auth/).

## Seguimiento

- El agente publica la capacidad de cambiar el modo. Los puentes que carecen de lectura de modo dejan de recibir la consulta CAT correspondiente y continúan leyendo frecuencia y PTT.
- El salto de banda conserva el cambio de frecuencia en radios que no admiten selección de modo. La consola desactiva los botones de modo y filtro para esos perfiles.
- El estado de la API y el flujo de eventos incluyen el permiso efectivo de control RX. La consola desactiva los mandos de sintonía para el rol Escucha. La autorización del agente sigue comprobándose al ejecutar órdenes.

### Selector multirradio y pruebas digitales pendientes

La consola v2 obtiene las radios asignadas antes de consultar el estado CAT. En Android el selector se muestra en la consola integrada. Si la URL no indica equipo, se usa la primera radio autorizada. Un identificador explícito que ya no esté autorizado requiere una selección manual. Al cambiar de equipo, la consola libera el control anterior si lo tiene y conserva en Android el mecanismo de sesión en memoria.

El banco local cubre cuatro opciones de radio, el cambio de equipo, la liberación de control y el bloqueo de cambio con PTT solicitado. La estación en servicio y la configuración guardada de cuatro radios requieren una comprobación separada en el móvil físico.

El decodificador FT8 de recepción y el importador ADIF pasaron sus comprobaciones locales por separado. La carga remota de ADIF con aislamiento por operador sigue pendiente. El estado del decodificador se amplía en la sección FT4 y FT2 Legacy. Para aceptar el QMX+ queda comprobar Digi y la ruta USB de audio con el equipo físico.

### Digitales y espectro en el cliente v2

La consola de escritorio y la integrada en Android consultan el decodificador FT8 de la radio seleccionada. El rol Escucha puede ver las decodificaciones. El rol Control RX puede arrancar o detener el decodificador de esa radio cuando dispone de audio RX.

La cascada usa el audio recibido de la radio seleccionada. Se puede ajustar la escala de audio a la banda de paso o a un máximo de 1, 2 o 3 kHz. El control de audio del espectro indica si falta configurar una entrada RX. La implementación actual sigue midiendo audio de banda de paso. La cobertura posterior de RF, FT4 y FT2 figura en sus secciones. Queda la prueba de Digi/USB con un QMX+ físico.

### ADIF por operador y banco Digi/USB

La consola v2 permite listar, añadir, importar y exportar el libro ADIF. La sesión identifica al operador en el agente central. Los contactos se guardan en `operator-logs/<id-del-operador>/qso-log.json` dentro del directorio de configuración. Se comparten entre radios y clientes del mismo operador. La prueba emulada comprueba que otro operador no puede listar ni exportar esos contactos. La importación y exportación conservan SUBMODE para registros FT4 y FT2. El libro existente del agente no se migra automáticamente.

El banco físico queda pendiente. Primero se debe comprobar en recepción qué entrada presenta cada equipo, seleccionar el perfil CAT y confirmar una decodificación con audio recibido. En el FTX-1 se prueba DATA-U y el audio USB de la unidad frontal. En el QMX+ se prueba DiGi y su dispositivo de audio USB. En el (tr)uSDX se debe identificar si el equipo usa un puente de audio sobre serie y anotar su versión antes de configurar la entrada RX. Las pruebas locales no activaron PTT.

Fuentes de conexión [manual avanzado FTX-1](https://www.yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FTX-1_AM_ENG_2506-B.pdf) · [manual QMX](https://www.qrp-labs.com/images/qmx/manuals/operation_1_02_000a.pdf) · [puente W5PL para (tr)uSDX](https://github.com/jwheeler188/W5PL-truSDX-Driver/releases).

### Panadapter RF de SDRangel

Para el banco multirradio, habilita Spectrum Server en SDRangel con escucha en 127.0.0.1. Añade el puerto en el objeto de la radio correspondiente en la configuración de estación (por ejemplo `"sdrangelSpectrumPort": 8887`). La consola v2 obtiene la FFT de ese receptor a través del agente y presenta el eje de frecuencia RF. La ruta de espectro requiere permiso Escucha en esa radio. El banco emulado verifica el encaminamiento, los límites RF y la denegación tras retirar permisos.

La primera integración transporta FFT, no muestras I/Q. Quedan pendientes el cliente del protocolo SDR++ Server, el flujo I/Q, el control remoto del dispositivo SDRangel y el PTT desde el cliente SDR. El espectro nuevo usa el servidor WebSocket documentado por SDRangel [formato de la FFT](https://github.com/f4exb/sdrangel/blob/master/sdrgui/gui/spectrum.md).

### FT4 y FT2 Legacy en recepción remota

En la pestaña Digitales se puede escoger FT8, FT4 o FT2 Legacy. El agente usa ranuras UTC de 15, 7,5 o 3,75 segundos para la radio seleccionada. Cambiar de modo descarta las muestras y resultados del modo anterior. FT2 usa el perfil Legacy implementado en Android. En FT4 y FT2 se usa el decodificador base de una pasada. La validación reproduce una trama GFSK con ruido en el worker de recepción, comprueba el mensaje, la frecuencia y DT, y verifica el cambio de modo desde la API emulada. Queda probar señales de radio reales.

### Puentes I/Q para SDRangel y SDR++

En Administración, sección Radios, se puede configurar el puerto local I/Q RTL-TCP de SDRangel y el puerto de su espectro. Para SDR++ Server se activa la casilla de la radio y el agente se conecta al puerto 5259 del propio host. Los procesos de SDRangel y SDR++ Server se ejecutan por separado y deben estar ligados a loopback. RadiCodex autentica y reenvía el tráfico del receptor seleccionado.

En Estaciones remotas del cliente de escritorio, abre Radios y pulsa I/Q RTL-TCP o SDR++ Server. Introduce el host y puerto local mostrados en la fuente compatible del cliente SDR. El agente exige Escucha para RTL0 y Control RX para el flujo bidireccional de SDR++ y cierra las conexiones al revocar el permiso. RTL0 solo pasa la cabecera y las muestras hacia el cliente. El modo SDR++ transporta el protocolo nativo, con una conexión por backend.

El banco automatizado emula ambos orígenes, comprueba los puertos, la cabecera RTL0 fragmentada, el flujo de comandos SDR++ y el cierre por revocación. Falta validar la interoperabilidad con los dos programas instalados y con una radio física. El PTT sigue en la ruta CAT de RadiCodex y esta versión del puente no lo integra en los clientes SDR.

### QO-100 con SDRangel

En Administración, sección Radios, el campo Desplazamiento RF del espectro (Hz) suma un desplazamiento al eje del panadapter. Si SDRangel ya muestra la frecuencia de bajada, se deja vacío o a cero. Si entrega la frecuencia intermedia, se usa la diferencia `RF de bajada - IF del SDR` medida para la instalación. Una señal de referencia sirve para verificar la corrección. El campo solo cambia las etiquetas RF del panadapter. La sintonía CAT y el flujo I/Q conservan sus frecuencias originales. La revisión local emula una trama de IF centrada en 739,7 MHz y comprueba su representación a 10 489,7 MHz con el desplazamiento del banco.

### Revisión de integración

Se recuperó la validación de la cabecera RTL0 antes de entregar muestras al cliente. El puente de escritorio se cierra al eliminar la estación o cambiar su dirección. Las peticiones que exceden el límite reciben HTTP 413.

Las importaciones ADIF detectan duplicados mediante un índice y publican el nuevo libro en memoria después de guardarlo correctamente. La prueba simula un fallo de escritura y verifica que el operador puede reintentar sin registros fantasma ni saltos de ID.

Pasaron 106 pruebas locales, incluidas las regresiones de integración. También pasaron la comprobación estática del repositorio y la validación de sintaxis de los JavaScript modificados en la rama. El QA físico y la batería completa siguen pendientes.

### Integración de radios, escritorio y Android

| Equipo o plataforma | Resultado en este entorno |
| --- | --- |
| Yaesu FTX-1 | Backend Hamlib 1051 confirmado en el binario instalado. Alta serie, arranque del hijo, lectura de frecuencia y estado RX emulados. Falta validar USB y audio en el equipo. |
| (tr)uSDX | Backend Hamlib 2055 confirmado. Alta serie a partir del perfil, lectura CAT y entrada de audio emuladas. Falta probar el puente de audio y COM con el equipo físico. |
| QMX/QMX+ | Backend Hamlib 2057 confirmado. Lectura de firmware VN, decodificación y selección de entrada RX emuladas. Falta probar Digi y el audio USB real. |
| MD-9600 | Configuración y sesión por puente rigctld emuladas. Falta medir audio y CAT del montaje en servicio. |
| Hermes-Lite 2 | Backend Hamlib 2040 presente. Falta conectar piHPSDR, comprobar I/Q y validar el hardware. |
| Kenwood TH-D75 | Modelo 2059 comprobado en rigctl-wsjtx.exe. La instalación independiente de Hamlib 4.7.2 usa el binario de WSJT-X para este modelo. |
| Inventario | 329 perfiles y comprobación automatizada de las formas USB y LAN declaradas. Es una verificación del catálogo, no del hardware de todos los modelos. |
| Agente y escritorio | 176 pruebas en las suites seleccionadas. Banco ampliado de seis radios, autenticación, permisos, CAT, audio, FT4/FT2, ADIF e I/Q emulados. La prueba TLS con sockets reales terminó en CONNECT_FAILED y una prueba TCP independiente reprodujo el bloqueo de loopback. |
| Android | El selector WebView pasó en el banco emulado. Compilados los codecs Java de Android con JDK 21. Android y Node decodificaron las mismas tramas FT4 y FT2 Legacy. El Gradle aislado siguió bloqueado al conectar al daemon local. Sin APK nueva ni ejecución en un móvil durante esta prueba. |

Hamlib 4.7.2 y rotctld están instalados. FFmpeg 9.0.2 incluye libopus. Se verificó la resolución de satellite.js. El paquete opcional serialport para los puentes nativos no está instalado. La consulta al registro npm devolvió ENOTFOUND. No se detectaron COM ni binarios SDRangel/SDR++ en PATH. Los procesos y radios en servicio no se modificaron.

El descubrimiento de binarios conserva Hamlib independiente como primera opción salvo el caso TH-D75. En Windows, ahora aprovecha el rigctld instalado con WSJT-X como alternativa si no encuentra Hamlib independiente.

### Hardware detectado tras conectar las radios

Windows enumeró el FTX-1 en COM7 Enhanced, el puerto HRI en COM6, el QMX+ en COM26 y dos adaptadores CH340 en COM9 y COM20. La configuración de cuatro radios asigna COM20 al (tr)uSDX y un puente rigctld al MD-9600. Se validó la sintaxis de esta configuración con el agente. La configuración activa leída en station-test solo incluye el MD-9600.

Se intentaron, con DTR y RTS desactivados, las consultas CAT de lectura FA en el FTX-1, VN en el QMX+ e ID en el (tr)uSDX. Windows denegó abrir COM7, COM26 y COM20 en el entorno de ejecución. La prueba TCP de lectura de frecuencia al puente MD-9600 devolvió EACCES. PnP identifica los dispositivos de audio USB, pero FFmpeg DirectShow en esta sesión no anunció entradas de audio. Quedan pendientes las lecturas CAT reales y la captura física. No se reinició la estación ni se solicitó PTT.

### Repetición funcional del banco completo

Sobre e105d998 se intentaron las 118 suites de npm test, con un límite inicial de 35 segundos por archivo. El barrido registró 76 aprobadas, 18 fallidas y 24 que agotaron el plazo. Entre las aprobadas figuran la integración emulada agente–escritorio, el selector Android, CAT, permisos, FT4/FT2, ADIF y el espectro. Los fallos registrados corresponden a pruebas que necesitan sockets, con errores EACCES, fallo de handshake o espera de conexión. Los timeouts se contabilizan aparte porque no establecen por sí solos la causa.

Pasaron otras ocho comprobaciones seleccionadas del registro de rutas, interfaz, traducciones e inventario Hamlib. Al repetir el acceso físico, COM7, COM26 y COM20 seguían visibles pero Windows denegó abrirlos. No se emitieron órdenes CAT ni se activó el PTT desde esta sesión.

La repetición de cuatro suites con menos concurrencia produjo 182 pruebas aprobadas y cuatro fallos. Tres fallos reproducen el bloqueo TCP. El cuarto detectó secciones ausentes en las traducciones de la guía de estación. Se incorporó el commit de traducciones ya disponible y pasaron las tres comprobaciones seleccionadas de paridad documental, interfaz y rutas después del cambio.

### Verificación de FT2 con el audio del banco Decodium

La consola remota muestra FT2. Se mantuvo la trama de recepción existente tras verificar que decodifica el WAV de 12 kHz y 3,75 s del banco BricoHams/OpenWebRX+ para Decodium (ft2_261004_120015.wav, SHA-256 2583c7771dd411ad71266e311655ffe9cfc2cb5be97ad2a05c1a470be3938309). El worker del agente recuperó CQ EA5KAO IM98 a 1234 Hz. Pasaron 14 pruebas del decodificador e integración. Esta evidencia cubre el audio de referencia y el flujo de recepción. Falta comparar distintas versiones de WSJT-X Improved y Decodium con más capturas.

### Modos digitales en la consola

La consola Digitales recibe BPSK31, BPSK63, BPSK125 y RTTY desde el audio de la radio. El agente decodifica FT8, FT4 y FT2. Pasaron 14 pruebas del módulo de texto, incluidas las dos velocidades PSK añadidas con ruido y desplazamiento de portadora.

La matriz de referencia para ampliar cobertura incluye WSPR, FST4/FST4W, JT4/JT9/JT65, Q65 y MSK144 de WSJT-X, y QPSK, Olivia, Contestia, MFSK, DominoEX, THOR y MT63 del ecosistema fldigi. Además, deben evaluarse Packet/APRS, SSTV, FreeDV y sistemas digitales de voz y datos como integraciones separadas. Estos modos adicionales todavía no aparecen como decodificadores operativos en la consola.

Referencias [WSJT-X](https://wsjt.sourceforge.io/wsjtx-main_en.html) · [tabla de modos fldigi](https://www.w1hkj.org/FldigiHelp/mode_table_page.html).

### Recepción mediante los decodificadores de WSJT-X

La consola Digitales ofrece WSPR, FST4, FST4W, JT4A, JT9A, JT65A, Q65A y MSK144 cuando el agente encuentra los ejecutables correspondientes. Puede encontrarlos en RADICODEX_WSJTX_BIN o en PATH. En Windows también se prueba la instalación local de WSJT-X. Las ventanas iniciales son 60 s para FST4, JT4A, JT9A, JT65A y Q65A, 120 s para WSPR y FST4W, y 15 s para MSK144. El agente usa WAV privados de una ventana y arranca jt9 o wsprd con argumentos fijos, desde el worker de recepción.

Los programas instalados recuperaron los mensajes de las muestras FST4, FST4W y Q65 generadas por los simuladores de WSJT-X. Para WSPR, JT4A, JT9A, JT65A y MSK144 se verificó la ejecución con audio de silencio. Queda validar la decodificación con señales representativas de estos cinco modos. QPSK, Olivia, Contestia, MFSK, DominoEX, THOR y MT63 todavía requieren un motor de texto integrado en la consola.

Referencia [guía WSJT-X](https://wsjt.sourceforge.io/wsjtx-main_en.html) · [manual wsprd](https://manpages.ubuntu.com/manpages/tenacious/man1/wsprd.1.html).

## Revisión de audio, panel y clientes

| Flujo | Evidencia automatizada | Pendiente en estación |
| --- | --- | --- |
| Audio de voz | Las pruebas de la consola verifican la rampa al iniciar, recortar y recuperar la reproducción, y reproducen un retraso de 110 ms. El agente y el central descartan audio cuando se acumula la cola de escritura. | Comparación con grabación de RX y TX usando cada radio y dispositivo USB, en LAN y Tor. |
| Audio y PTT multioperador | Las suites verifican el aislamiento de escucha entre radios, el cierre al revocar permisos y el corte del PTT al terminar procesos en la estación emulada. | Prueba del PTT por radio física y ensayo de pérdida de red en los clientes instalados. |
| Panel y espectro | El recorrido DOM en Edge cubre la consola web, la ruta de escritorio, la entrega de sesión Android emulada y la configuración del agente. Incluye la prueba CAT local de RigPlane y los controles de espectro. | SDK y dispositivo Android, FlexRadio y RigPlane físicos, SDRangel y SDR++ con I/Q real. |
| Mumble | Continúa disponible Opus sobre WebSocket. El cambio actual mejora el manejo de audio atrasado en ese transporte. | Integrar el protocolo Mumble en agente y clientes y comparar voz por UDP en LAN y por TCP sobre Tor. |
| Detección USB en Windows | Al faltar acceso a CIM, el agente enumera los nombres COM mediante .NET. La prueba automatizada comprueba que la lista elimina duplicados y deja el VID, el PID y el modelo sin identificar. En este equipo se enumeraron COM5, COM6, COM7, COM9, COM20 y COM26. | Asociar cada puerto con su radio y comprobar CAT y audio sin interferir con la estación en funcionamiento. |

Para repetir el DOM, define `RADICODEX_DOM_BROWSER` con la ruta de Edge o Chrome y ejecuta `npm run test:remote-dom`. Para el resto de las suites de Node, usa `npm test`. La prueba DOM de Android emula el intercambio de sesión con la consola. La ejecución del APK en un teléfono es una comprobación separada.

La primera ejecución general de `npm test` terminó con fallos. El reintento secuencial de audio central, perfiles emulados y DOM pasó 12 pruebas. La prueba de caída de PTT durante el sondeo de medidores pasó al repetirla en aislamiento. También pasaron 16 pruebas de audio de consola, 16 de localización y 5 de extremo a extremo con dos agentes, varios clientes, revocación y reinicio. El reintento de Gradle con caché temporal llegó a la configuración de Android, pero se detuvo al no encontrar un SDK. La publicación continúa pendiente de una batería general satisfactoria y de las pruebas físicas.

El reintento general con tres procesos concurrentes registró 1.719 pruebas superadas, dos fallos y tres omitidas. Los dos fallos fueron la dependencia del ejecutable OpenSSL de Git para generar un certificado de prueba en Windows y la falta de la ruta de espectro SmartSDR directo en la lista de rutas que el agente v2 debe denegar. La suite de diagnóstico pasó al generar el certificado con el módulo TLS del repositorio. La prueba del inventario de rutas pasó al declarar explícitamente esa denegación. Queda repetir la batería general sobre los cambios finales.

## UX del portal embebido

En Edge se simuló la pérdida de conexión al consultar radios. El selector anuncia el error, conserva el foco y admite un nuevo intento. El recorrido comprueba el estado expandido, la apertura y el cierre de la consola, la devolución de foco y el ajuste del portal al ancho del navegador. Se probaron también el espectro y el editor de estación. Las pruebas usan el DOM y una estación emulada.
## Seguimiento de pendientes del 10 de diciembre de 2026

La regresión de cancelación del QR pasó en Edge junto con los otros cuatro recorridos DOM. Pasaron 64 pruebas de autenticación, 16 de traducción y 70 de administración, perfiles de radio emulados y estación. Para traducción e integración se usaron las dependencias instaladas en la copia principal del repositorio.

| Bloque | Estado |
| --- | --- |
| Alta privada por QR | El panel permite cancelar la invitación visible y retira el QR al confirmar, rechazar o caducar. La cancelación usa el endpoint del agente para invalidar el código. Queda el ensayo desde una red externa con Tor y autorización de cliente X25519. |
| Radios y audio físico | Queda identificar cada puerto, probar CAT y audio USB en FTX-1, truSDX y QMX+, comprobar el modo Digi, medir cortes y validar PTT por radio y retirada de permisos con los clientes instalados. |
| Digitales y ADIF | Queda el recorrido FT4/FT2 con audio físico y exportación ADIF por operador. QPSK, Olivia, Contestia, MFSK, DominoEX, THOR y MT63 requieren integración. |
| SDR y QO-100 | Queda verificar I/Q real de extremo a extremo con SDR++ Server y SDRangel, y comprobar el arbitraje del PTT entre clientes. |
| Audio Mumble | Queda integrar y probar el transporte entre agente y clientes. |
| Identidad y clientes | Quedan la autenticación real con Google y Microsoft, la instalación y prueba en Android físico y la prueba del escritorio empaquetado. |
| SonarQube | Queda ejecutar el análisis con un scanner y un servidor configurados, y verificar el quality gate. |

## Revalidación del 11 de diciembre de 2026

El escenario agente–cliente emulado completó la importación y exportación FT4/FT2, la detección de duplicados y la comprobación de que un segundo operador no puede listar ni exportar los contactos del primero. También pasó la selección de radio en la consola Android emulada. La prueba integral comparte el bucle de eventos de Windows con todos los agentes emulados. Se ampliaron los plazos del escenario y de su supervisor de pruebas. Los parámetros del supervisor de producción se conservan.

Tres pruebas del conector que agotaron el límite global de 30 segundos pasaron en una repetición dirigida sin ese límite.

## UX y QA de FoxSDR

| Flujo | Resultado |
| --- | --- |
| Consolas web y Desktop en Edge | El panel muestra carga, telemetría y error. La prueba simula una respuesta 503, comprueba que la muestra anterior se oculta y recupera frecuencia, modo y nivel al reintentar. Comprueba también el identificador de radio de cada petición. |
| Consola Android emulada | FoxSDR permanece oculto cuando el agente indica que la radio carece de esa fuente. |
| Agente central y proxy Desktop | La ruta rechaza solicitudes sin sesión, distingue la radio configurada y traduce un fallo del receptor a 503. El cliente conserva sus restricciones de proxy. |
| OpenWebRX+ | La suite local cubre el módulo FoxSDR y los recorridos previos del plugin. Usa un servidor emulado. |

Pasaron 34 comprobaciones de DOM, traducciones y empaquetado, 3 de rutas y proxy y 19 del plugin. Falta validar con FoxSDR y SDR físicos, una instancia desplegada de OpenWebRX+ y clientes Desktop empaquetados en cada sistema operativo.
