# Estudio de UX para Bricohams Radio Workspace

## Alcance y evidencia

Comparacion cualitativa de documentacion publica, no copia de pantallas, codigo,
iconos o marcas. No se han operado transceptores fisicos ni probado cuentas
comerciales. Las observaciones describen funciones documentadas por cada proyecto;
no acreditan que BricoHams las implemente.

No existe evidencia suficiente para ordenar estos productos por usuarios activos.
Estrellas GitHub, antiguedad, descargas y afirmaciones comerciales no equivalen
a usuarios ni a calidad de UX. La popularidad de BricoHams es un objetivo, no
una promesa verificable mediante un cambio de interfaz.

## Comparativa documentada

| Referencia | Modelo de interaccion documentado | Aprendizaje aplicable | Limite para BricoHams |
|---|---|---|---|
| [wfview: ventana principal](https://wfview.org/wfview-user-manual/main-window/) | Frecuencia, modo, medidores y scope vinculados a datos de radio; controles adicionales desplegables; entrada numerica y teclado | Priorizar operacion sobre catalogos; distinguir estado observado y accion; revelar opciones avanzadas a demanda | No copiar el widget ni convertir scroll de pagina en cambios CAT; FTX-1 no exporta scope verificado |
| [wfview: manual](https://wfview.org/wfview-user-manual/) | Primer arranque, ajustes, atajos, audio, memorias, servidor headless y ayuda por tarea | Organizar ayuda alrededor de conectar, operar y resolver fallos | Un backend ajeno compatible no acredita una radio BricoHams |
| [OpenWebRX](https://www.openwebrx.de/) | Receptor SDR multiusuario desde navegador, orientado tambien a principiantes | Reducir barreras de entrada y ofrecer recorrido RX reconocible | Es receptor SDR; no demuestra PTT seguro ni el scope nativo FTX-1 |
| [CHIRP](https://chirpmyradio.com/projects/chirp/wiki/Home) | Programacion de memorias/modelos, fuentes de datos y guia de soporte | Edicion tabular y modelo explicito en herramientas locales; respaldo separado de operacion en vivo | Programar memorias no equivale a control remoto de estacion |
| [WSJT-X: guia](https://wsjtx.github.io/wsjtx/guide.html) | Instalacion, configuracion de transceptor, tutorial de primer QSO, mensajes, controles y logbook | Separar configuracion de operacion; explicar el estado de digitales y el paso siguiente | BricoHams tiene integracion UDP pasiva, no motor digital TX integrado |
| [WSJT-X: soporte](https://wsjtx.github.io/wsjtx/support.html) | Informes de bugs con version, sistema y pasos reproducibles | Combinar informe tecnico minimizado con descripcion voluntaria reproducible | No enviar QSO, audio, tokens o rutas para mejorar el diagnostico |
| [SmartSDR](https://www.flexradio.com/ssdr/) | Clientes por plataforma, panadapter con marcas de banda y funciones/licencias diferenciadas | Jerarquia coherente y disponibilidad explicita de funciones | Es ecosistema FlexRadio; no adoptar su API privada ni atribuir funciones a FTX-1 |
| [SmartSDR iOS: guia independiente](https://documents.roskosch.de/smartsdr-ios/) | Herramientas/modos separados, tactil con menos controles por fila en iPhone, demo identificada y ayuda contextual | Mismo vocabulario en telefono/tablet; adaptacion tactil sin perder estado; demo inequívoca | Su conexion de radio por Ethernet no sustituye la cadena USB de BricoHams |
| [Ham Radio Deluxe](https://www.hamradiodeluxe.com/features/) | Modulos integrados de radio, logbook, digitales, rotor y satelite; interoperacion WSJT-X | Un flujo de trabajo integrado con especializacion por tarea | No copiar modulos/recursos comerciales ni confundir interoperacion con motor integrado |
| [QLog](https://github.com/foldynl/QLog) | Layout personalizable, SQLite local, rig/rotor/CW por backend y ausencia declarada de tracking | Transparencia de backend y privacidad; logbook ligado a operacion, no a telemetria del usuario | La recomendacion desktop 1920x1080 no es un diseno movil aceptable |

GridTracker no se usa como evidencia de esta comparativa: las direcciones
consultadas no pudieron verificarse. La URL antigua de WSJT-X redirige al nuevo
sitio; se utiliza la documentacion que enlaza el sitio oficial actual.

## Diagnostico de la interfaz existente

1. Los catalogos de investigacion y protocolos aparecian antes de controles reales:
   un operador tenia que recorrer documentacion para encontrar frecuencia/PTT.
2. Estado del coordinador, demostracion y estado del agente son conceptos distintos.
   Un aviso heredado afirmaba que no habia PTT en la consola, aunque existe un
   panel protegido del agente; debe aclararse sin autorizar TX.
3. Los paneles de scope no disponible ocupaban area visual importante. No deben
   aparentar muestras, ocupar el centro operativo ni sustituirse por un SDR.
4. Controles de 42 px y metadatos de 10 px ofrecen margen de mejora para tactil.
5. Cambiar el aspecto no puede desmontar una sesion PTT/audio, generar comandos,
   relajar permisos ni introducir telemetria de comportamiento.

## Criterios del rediseño original

- **Radio primero:** estado y controles, despues capacidad/catalogos/diagnostico.
- **Acceso directo por tareas:** enlaces a CAT, PTT, rotor, potencia y logbook,
  sin nuevos atajos que puedan transmitir o alterar frecuencia accidentalmente.
- **Seguridad visible:** demo, hardware, consentimiento, RX no confirmado y
  funcion no disponible se indican con palabras, no solo colores.
- **Mismos componentes y lifecycle:** reordenar presentacion conserva keys,
  handlers, leases, permisos y cierre de audio existentes.
- **BricoHams oficial:** grafito/naranja, texto grafito sobre naranja, tipografia
  del manual de marca y logotipos suministrados sin modificar.
- **Tactil y legible:** objetivo de 44 px en controles principales; contenido
  sin desbordamiento horizontal a 320 px y con zoom de texto.
- **Ayuda accesible:** instalacion, operacion y solucion de problemas separadas;
  nuevos textos disponibles ES/EN/FR/PT.
- **Privacidad por defecto:** medir errores tecnicos, no personas ni sesiones
  identificables; cualquier estudio de uso posterior requiere consentimiento propio.

## Comprobacion y limites

La reordenacion exige pruebas de DOM para que los controles operativos precedan
al catalogo y los enlaces resuelvan. Las pruebas existentes de PTT/audio son
regresion obligatoria. Build/type-check y lint deben seguir correctos.

Objetivos visuales de 320/768/1280 px, zoom 200 %, tema claro/oscuro y tactil real
requieren comprobacion visual/dispositivo. El navegador integrado fallo por
timeout CDP: no se presenta una prueba DOM como una aceptacion visual.

La primera implementacion del escritorio operativo compartido no termina el
rediseño de todas las pantallas RadiCodex/Workspace, ni implementa CW/digitales
activos o funciones de hardware pendientes.

El portal incorpora el recorrido radio/agente, host HTTPS y operacion protegida.
RadiCodex pliega la configuracion de conexion para ceder espacio a la consola
sin reemplazar WebView; mantiene desconexion/estado visibles y restaura la
configuracion al cerrar o abandonar la sesion. Los limites TLS, origen y permisos
de microfono no cambian.

## Inventario funcional de wfview y comparación con RadiCodex

| Área de wfview | Funciones de referencia | Cobertura y trabajo pendiente en RadiCodex |
| --- | --- | --- |
| Conexión y puesta en marcha | USB/CAT, Ethernet y Wi-Fi OEM, perfiles por modelo, asistentes, gestión del puerto serie | USB y puente rigctld configurables. Falta transporte OEM nativo y verificar las variantes por radio. |
| Consola | Entrada de frecuencia, VFO, selector de banda, paso, modo, controles de recepción y transmisión, medidores | CAT, medidores y selector de radio integrados. Los controles avanzados quedan sujetos a capacidad y permisos por equipo. |
| Espectro | FFT de radio, cascada, traza de máximos, personalización, selección de frecuencia y rueda sobre la gráfica | Cascada de audio y RF de SDRangel, retención de picos y marcador de frecuencia RF por clic o toque en la consola compartida. El marcador usa la escala del agente con el desplazamiento del transverter. Pendientes espectro nativo por fabricante y sintonía RF vinculada a un transceptor identificado. |
| Repetidores y split | Desplazamiento, tonos y trabajo en frecuencias distintas | Hay split en los perfiles que lo ofrecen. Pendiente completar configuración de repetidor y tonos por modelo en la consola remota. |
| CW | Panel emisor, mensajes predefinidos y control del manipulador | Hay controles y memorias CW. La capacidad y el permiso remoto dependen del agente y del perfil. |
| Audio y DSP | Audio local y por red, compartir con otras aplicaciones, procesadores RX/TX | Audio remoto y cascada en la consola. Pendiente paridad de procesadores, rutas de audio virtual y audio OEM nativo. |
| Memorias | Editor de memorias de la radio | Hay herramientas de programación para equipos compatibles. Pendiente un editor remoto para los modelos de wfview con soporte de lectura y escritura verificado. |
| Interacción | Teclado, ratón, táctil, mandos RC-28/Shuttle/Stream Deck, personalización | Consola accesible desde navegador y Android. Pendientes mapeo de mandos USB, atajos configurables y personalización equivalente. |
| Integración externa | Emulación rigctld, puerto serie virtual, TCI, audio para terceros y APRS | Consumo de puentes rigctld y decodificación digital. Pendientes salida TCI, puerto serie virtual y prueba APRS sobre audio remoto. |
| Servidor y soporte | Operación remota, servidor sin interfaz, CLI, configuración persistente, diagnóstico y perfiles de radios editables | Agente sin interfaz, configuración, permisos y diagnóstico. Pendiente evaluar protocolo de servidor wfview y su editor de perfiles e importación interoperable. |
| Radios de referencia | IC-705/905/7300/MKII/7610/7760/7850/7851/9700/R8600, TS-590S/890S, FT-710, X6100/X6200 y equipos anteriores | El nombre en ambos catálogos no acredita la misma cobertura. Se requiere matriz por radio, firmware, USB y protocolo LAN, con pruebas CAT, audio, espectro y controles. |

Referencias [manual de wfview](https://wfview.org/wfview-user-manual/), [ventana principal](https://wfview.org/wfview-user-manual/main-window/) y [radios y prestaciones](https://wfview.org/wfview-user-manual/supported-radios-and-features/).

### Configuración del agente RadiCodex

En el panel local con PIN, **Radios** reúne equipo, conexión CAT y audio/SDR. El formulario permite reabrir una radio guardada, seleccionar USB o un puente rigctld según el perfil, detectar puertos serie y buscar entradas de audio RX del ordenador. La comprobación de CAT consulta el estado de las conexiones en ejecución. La configuración guardada se aplica al reiniciar el agente.

El panel también enlaza los permisos por radio, las invitaciones, los clientes registrados y las copias cifradas. La selección de audio disponible en esta interfaz corresponde a la entrada RX. La configuración LAN usa un puente rigctld compatible. Los protocolos OEM de red y la selección de audio TX por radio siguen pendientes en este editor.

Referencia de configuración [wfview Settings](https://wfview.org/wfview-user-manual/settings/).

### Puente RigPlane

El agente puede consumir el servidor rigctld de RigPlane para los modelos admitidos por ambos proyectos. En RadiCodex, selecciona el perfil de la radio y **LAN / puente rigctld → Usar RigPlane local**. El botón completa `127.0.0.1:4534`. **Probar CAT local** lee la frecuencia, el modo y el PTT del puente antes de guardar. La prueba usa exclusivamente loopback y comandos de lectura.

Ejemplo para comprobar inicialmente un IC-7610 con RigPlane 3.0 en modo de solo lectura. Sustituye la IP, el usuario y la ruta al archivo de contraseña por los de la estación.

```sh
rigplane --model IC-7610 --host 192.168.1.50 --user operador --pass-file ./rigplane-pass serve --listen 127.0.0.1 --port 4534 --read-only
```

RigPlane se ejecuta por separado. El puente añade CAT. El audio sigue la entrada RX configurada en RadiCodex. Guarda la radio y reinicia el agente para aplicar el enlace. Los clientes acceden por los mecanismos y permisos de RadiCodex.

Referencias [CLI de RigPlane](https://rigplane.dev/3.0/guide/cli/) y [protocolo rigctld de la copia local](../third_party/ftx1/rigplane-rigplane-core/docs/api/rigctld.md).

### Referencia AetherSDR

La consola compartida incorpora suavizado temporal opcional de la traza FFT, inspirado en FFT Smooth de AetherSDR. La cascada y la retención de picos reciben las muestras originales. El filtro se reinicia al cambiar la escala o la fuente.

El agente directo SmartSDR publica la FFT del panadapter activo mediante la API autenticada. La consola indica que la escala de amplitud es relativa. El agente usa el rango RF informado por la radio y descarta las tramas caducadas. Esta primera integración está disponible en modo directo. La supervisión multioperador conserva la fuente SDRangel existente.

Referencia [AetherSDR](https://github.com/aethersdr/AetherSDR).
