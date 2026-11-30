# Prompt de rediseño para Bricohams Radio Workspace

Copia este documento como instrucción para el agente que vaya a implementar el rediseño.

## Objetivo

Rediseña la interfaz de escritorio y la APK nativa de Bricohams para que el operador pueda encontrar un pase, seguirlo y acceder a las herramientas compatibles con su radio. Conserva la identidad visual de Bricohams y la lógica de operación existente.

## Punto de partida

- **Escritorio.** Los instaladores y la web comparten interfaz. Empieza en `index.html`, `app.js`, `styles.css`, `appearance.js` y `runtime-mode.js`. Quansheng agrupa operaciones en vistas y OpenGD77 integra Satélites en el panel de planificación. Examina `planning-ui.js` y la vista satelital de Quansheng antes de decidir cómo reutilizar sus flujos. La navegación por modelo sigue siendo necesaria al conectar, leer o escribir una radio.
- **Android.** `MainActivity.kt` ofrece Inicio, Cuaderno, ARDF y Morse. Satélites se abre desde Inicio en `SatelliteActivity.kt`, que ya tiene Pases, Mapa, Satélites, Ajustes y un detalle con `PassRadarView`. Promueve ese acceso y reorganiza la presentación de las funciones existentes. Usa como referencia `android/UI_DESIGN.txt`, `Brand.kt` y los recursos de tema nativos.

## Referencias de interacción

Datos de alcance y valoración tomados de las fichas públicas consultadas. Usa la especialización de Look4Sat y OscarWatch como criterio de diseño, y el alcance de ISS Detector y Heavens-Above como señal complementaria.

| Referencia | Adopta este patrón | Fuente |
| --- | --- | --- |
| Look4Sat · 100 mil+ descargas · 3,8/5 | Lista cronológica, selección de satélites y acceso directo de cada pase al radar y a los datos de radio. | [Google Play](https://play.google.com/store/apps/details?hl=en&id=com.rtbishop.look4sat), [proyecto oficial](https://github.com/rt-bishop/Look4Sat) |
| OscarWatch Tracker · escritorio | Mantén el mismo satélite seleccionado en mapa, radar, cronología y frecuencias. Haz visible el estado de control de la radio y conserva las acciones avanzadas en su contexto. | [Documentación de OscarWatch](https://www.oscarwatch.org/docs) |
| ISS Detector · 5 millones+ · 4,8/5 | Señala enseguida el próximo pase y el tiempo restante. Si Bricohams ya admite avisos en ese flujo, haz que se configuren desde el pase. | [Google Play](https://play.google.com/store/apps/details?hl=en-US&id=com.runar.issdetector) |
| Heavens-Above · 1 millón+ · 3,9/5 | Combina la predicción legible del pase con el gráfico del cielo, la trayectoria terrestre y la información de subida y bajada. | [Google Play](https://play.google.com/store/apps/details?hl=en-US&id=com.heavens_above.viewer) |

Diseña componentes propios de Bricohams a partir de estos patrones. Para cualquier función de referencia ausente, registra qué falta y déjala fuera del alcance de este rediseño.

## Identidad visual obligatoria

- Aplica el [manual de marca](BRANDING.md). Conserva el nombre Bricohams Radio Workspace y el PNG original `bricohams-logo.png`, con su proporción y su placa blanca discreta en oscuro. Usa los recursos aprobados de la APK.
- Reutiliza el naranja `#F26B1D` y el grafito `#23272B`. Los botones primarios llevan grafito sobre naranja. Conserva los colores semánticos de superficies, textos, enlaces, foco y avisos en tema claro y oscuro. Acompaña cada estado de texto o icono identificable.
- Mantén Inter y Montserrat en web según la guía, con los respaldos locales existentes. En APK usa la tipografía, escala y controles de los componentes nativos de marca. Emplea cifras tabulares para cuenta atrás, azimut, elevación y frecuencias cuando la tipografía lo permita.

## Escritorio

1. Ordena la barra lateral por tarea: **Inicio**, **Satélites**, **Radios** y **Ayuda**. En Radios muestra los modelos y sus herramientas compatibles. Mantén la barra superior para el estado, la acción de conexión contextual y la apariencia. Reutiliza las rutas, anclas y enlaces directos que ya usa el proyecto.
2. En Inicio muestra primero el próximo pase disponible y un acceso a continuar con la radio seleccionada cuando exista. Si falta la ubicación, muestra la acción para configurarla. Si todavía no hay un modelo seleccionado, ofrece elegirlo.
3. En Satélites usa tres zonas en ventanas amplias: lista cronológica con filtros existentes a la izquierda, radar o mapa en el centro y datos del pase a la derecha. Con poco ancho, apila las zonas y permite alternar radar y mapa. Al seleccionar un pase, actualiza todas las zonas con la misma selección y conserva la lista al consultar los detalles.
4. Muestra hora y zona horaria, cuenta atrás, elevación máxima y estado del pase en la lista. En el detalle, prioriza radar, azimut, elevación y tiempos de inicio, máxima elevación y fin. Presenta RX/bajada y TX/subida con unidades, modo y estado de la corrección Doppler si el flujo dispone de ella. Abre las acciones CAT o de preparación de memorias solo en los contextos compatibles y conserva el pase al avanzar cuando el flujo lo permita.
5. En cada radio agrupa **Conexión y copias**, **Canales o codeplug**, **Firmware** y **Herramientas** según la capacidad real del modelo. Diferencia visualmente consulta, edición, preparación y escritura. Mantén las operaciones avanzadas agrupadas dentro de su sección.

## APK Android

1. Reorganiza la navegación inferior como **Inicio**, **Satélites**, **Radio** y **Cuaderno**. Inicio conserva el resumen de la estación y da prioridad al próximo pase o a configurar ubicación. Agrupa las herramientas por modelo en Radio y muestra ARDF y Morse dentro de una sección **Herramientas** accesible desde Inicio. Coloca perfil, gestión de archivos, información y actualizaciones en los menús correspondientes, respetando la disponibilidad de cada variante.
2. Abre Satélites en **Pases** con el próximo evento primero. Mantén **Mapa**, **Catálogo** y **Ajustes de satélites** accesibles dentro del módulo y conserva filtros, desplazamiento y selección al volver del detalle.
3. En el detalle del pase coloca arriba el nombre, estado y cuenta atrás. Continúa con el radar, azimut/elevación en directo y RX/TX claramente diferenciados. Expande los datos secundarios a petición. Si hay seguimiento o CAT activo, muestra su estado y la acción de detenerlo. Mantén la coherencia entre Atrás, la navegación principal y el ciclo de vida de las actividades, incluida la rotación.
4. Usa áreas táctiles de al menos 48 dp, etiquetas localizadas que admitan salto de línea, texto escalable, navegación compatible con TalkBack y estados legibles en claro y oscuro. Respeta los idiomas existentes y conserva el uso sin red que admiten los datos locales.

## Implementación y validación

1. Empieza con Graphify y un inventario breve de entradas, rutas y acciones por plataforma. Captura el estado actual de Inicio, Satélites, detalle de pase y Radio. Identifica qué estados y componentes puedes reutilizar y qué entradas cambian de lugar.
2. Aplica el rediseño con el HTML, CSS y JavaScript existentes en escritorio y las vistas Kotlin nativas en la APK. Mantén la CSP, el modo web/local, las atribuciones, la persistencia, los formatos de importación/exportación y el funcionamiento de los conectores. Conserva cálculos orbitales, Doppler, valores de radio y protocolos USB/CAT. Si falta un dato, identifícalo como no disponible. Si la caché orbital está desactualizada, comunica su antigüedad de acuerdo con los datos disponibles.
3. Conserva todas las comprobaciones vigentes por modelo y firmware, copias previas, confirmaciones de escritura y verificación posterior. Abrir un pase o mover la selección jamás debe iniciar una transmisión ni una escritura. Comprueba desconexiones y permisos denegados. En las pruebas visuales usa simulación o datos locales para las operaciones con hardware.
4. Verifica **Inicio → Satélites** en una acción y **lista → detalle** en una selección. Comprueba volver con filtros conservados, cuenta atrás en ambos temas, datos ausentes, permisos denegados y funcionamiento sin red con caché. Revisa escritorio a 1024 y 1440 px con teclado y zoom al 200 %, y Android a 360 dp con fuente grande, TalkBack y rotación. Comprueba acceso a ARDF, Morse, Cuaderno y a cada operación de radio existente.
5. Ejecuta `npm run check`, `npm test` y, desde la raíz en Windows, `android\gradlew.bat -p android :app:compileDebugKotlin :app:testDebugUnitTest :app:lintDebug --no-daemon`. Actualiza el grafo con `graphify update .` tras modificar código. Entrega una tabla con los flujos y sus verificaciones, capturas comparables de escritorio y APK, y una lista concreta de las comprobaciones que requieran hardware real o que no se hayan podido ejecutar.
