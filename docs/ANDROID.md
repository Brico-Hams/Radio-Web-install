# RadiCodex by BricoHams

Versión 1.1.0 (versionCode 18): la APK se llama RadiCodex by BricoHams (identificador `org.bricohams.radicodex`). La 1.0.2 (versionCode 17) es la versión anterior publicada.

Guia paso a paso: [Tutoriales de RadiCodex by BricoHams](TUTORIALES-ANDROID.md).

## Perfil y pantalla de inicio

El primer arranque abre el asistente **Perfil**; despues se edita con **Editar perfil** en Inicio. El orden es siempre:

1. **Radio**: la radio a la que te conectas (solo una activa). Solo aparecen las radios que la app ya soporta.
2. **Indicativo**: se valida una sola vez y se reutiliza en chat APRS (el SSID APRS es opcional), FT8 y modos digitales, libro de guardia, ajustes APRS del RT-950, SSTV/CW y anuncios de la radio.
3. **Control CAT**: tipo de conexion (USB serie, USB CDC, Bluetooth LE o red, segun la radio), velocidad y demas parametros con los valores por defecto de cada radio, y el boton **Probar conexion**, que usa la identificacion que ya existe para esa radio.

Inicio muestra primero **Satelites**, **FT8 / modos digitales** y **Libro de guardia (log)**, y debajo las herramientas de tu radio (canales, plantillas, chat APRS, audio en vivo, rotor, diagnostico...). Las que tu radio no puede usar aparecen desactivadas con la explicacion para TalkBack; ninguna funcion se elimina.

## Alcance de la APK

La pantalla principal permite elegir **Idioma del sistema**, **Español**, **English (US)**,
**Français** o **Deutsch**. La seleccion se guarda localmente y se aplica a todas las
pantallas, incluidos canales USB, CAT, satelites y SSTV. Cambiar el idioma no traduce
indicativos, nombres de canales ni archivos del usuario; la marca sigue siendo Bricohams.

La [validacion integral V3/Android](VALIDACION-INTEGRAL-V3-ANDROID.md) distingue
pruebas host de ensayos en telefono/radio e incluye la matriz de contactos,
canales por slot y CAT. La auditoria esta en curso, no certificada.

Aplicacion nativa Kotlin para Android 8.0/API 26 o posterior, sin servidor
ni cuentas. Al abrir Satelites actualiza automaticamente TLE y frecuencias
por HTTPS si no hay catalogo o tiene al menos 24 h; se puede desactivar en
Ajustes. No envia tu ubicacion a CelesTrak ni SatNOGS. Es una implementacion independiente: no
incluye codigo ni recursos de Look4sat, Robot36 o HAMRS.
La version `0.9.0-beta` no sustituye sus funciones completas.

Esta revision conserva las funciones de 0.8.0 y prepara APK nuevas con
versionCode 13. La compilacion, lint y pruebas Android de esta integracion
requieren JDK 17 y SDK 35; no se han ejecutado con exito en el entorno local
con Java 8. La CI debe verificarlas antes de distribuir la APK.
Al publicar mas adelante la etiqueta v0.5.2, Android Beta adjuntara la APK
debug y la APK instrumentada 0.9.0-beta con SHA256SUMS-android a la Release
creada por el flujo de instaladores. No se publica nada desde el entorno local.

| Funcion | Estado |
| --- | --- |
| Contactos del libro de guardia | Libros por actividad (General, POTA, SOTA) con entrada rapida: indicativo, frecuencia/banda, modo y RST, UTC automatico; buscar, editar y borrar con confirmacion; SQLite local |
| Intercambio de contactos | ADIF ASCII por libro (BAND, STATION_CALLSIGN, MY_POTA_REF/MY_SOTA_REF), importacion con vista previa al libro actual, JSON UTF-8 y restauracion de copia JSON |
| LoTW | Exportar ADIF para TQSL en ordenador; no hay firma ni subida desde Android |
| ARDF | Sesiones persistentes, balizas 1-10, historial, contadores, intervalos por baliza y suma filtrada de segmentos GPS; temporizador de zorros, nivel en directo (FTX-1, IC-705, FT-817/818/857/897, TH-D75 y QMX; por USB o Bluetooth), triangulacion y recorrido a pie opcional |
| GPS | Previa autorizacion: posicion puntual del telefono, con precision y hora de la fijacion, para las observaciones; GPS continuo solo mientras grabas un recorrido ARDF con la pestana a la vista |
| Exportacion ARDF | JSON con sesiones, observaciones, contactos y coordenadas cuando existen; busquedas de triangulacion en CSV, JSON, GPX (con el recorrido) y KML; estadisticas del Quansheng en CSV |
| Morse de texto | Puntos/rayas; espacios entre letras y `/` entre palabras |
| Morse desde archivo de audio | WAV PCM de 8 a 32 bits o float, mono o estereo, experimental; tono y velocidad automaticos o fijados a mano |
| Microfono | Captura en primer plano: Morse hasta 60 s y SSTV en 15 modos, una imagen o varias seguidas hasta detener; nivel y espectro en vivo |
| USB/CAT RX | CDC ACM y adaptadores USB-serie reconocidos de un puerto, identificacion F4HWN v6+, consulta, sintonia temporal confirmada y STOP; experimental |
| CAT TX (PTT) | Envio SSTV (modos que caben en 110 s) con PTT por lease armada en la radio (tecla 9), indicativo obligatorio, limite de 120 s, rechazo por TX lock y bandas; experimental |
| Satelites | Pantalla Bricohams al estilo Look4sat: TLE de CelesTrak (o de SatNOGS o AMSAT si falla) y frecuencias de SatNOGS con actualizacion automatica opcional (o TLE importado), pases de los satelites elegidos (24 h por defecto; se puede ampliar, hasta 7 dias despues de la fecha del TLE) con cuenta atras, radar polar, mapa mundial offline con huellas y trazas, Doppler RX por CAT, grabacion del pase a WAV y busqueda de imagenes SSTV en la grabacion |
| SSTV | 15 modos (Robot, Martin, Scottie, Wraase SC2-180 y PD): archivos WAV/FLAC/MP3, microfono, CAT sintonizando y envio por altavoz o PTT de una imagen guardada, de la camara o compartida, con texto encima; experimental |
| Escritura de canales, subtonos y potencia | Editor de canales FM F4HWN v6-v8 por USB con respaldo completo y relectura; canales sueltos y CSV del RT-950 Pro por Bluetooth |

La interfaz usa el PNG original Bricohams y acento naranja sobre fondo oscuro.
El icono mantiene la marca original en lugar de inventar una variante; lint
advierte de su silueta no convencional de lanzador. No se ha cambiado aun
la paleta de la web: su migracion final sigue pendiente.

## Instalacion y datos

Las APK de depuracion estan firmadas con la clave debug de la herramienta Android.
La APK de publicacion `RadiCodex-1.1.0.apk` solo se firma con la clave de
publicacion de RadiCodex si la release de GitHub la incluye; verifica el SHA-256
publicado con ella. No se distribuye por Google Play. Las funciones marcadas como
experimentales siguen sin validacion con radio real.
Android solicitara autorizar la instalacion desde la aplicacion que abra el APK.
No instala controladores ni modifica la radio.
Las ordenes CAT RX opcionales cambian temporalmente la sintonia de recepcion,
no la programacion persistente de la radio.

Los datos se guardan en una base SQLite privada de la aplicacion. No hay
telemetria, servicio de ubicacion en segundo plano ni subida automatica de datos.
El permiso INTERNET se usa para descargar por HTTPS los TLE (CelesTrak, SatNOGS o
AMSAT) y las frecuencias de SatNOGS, al pulsarlo o de forma automatica si no lo
desactivas, y para las funciones de red que elijas: actualizaciones de la app,
rotor, estacion remota, chat APRS por red, Fox Hunt y puente TCP. La copia automatica y transferencia de datos del sistema
estan desactivadas en el manifiesto/reglas de extraccion.
**Exporta antes de desinstalar:** desinstalar borra los datos locales.
Al actualizar desde una version sin libros (esquema SQLite 1), la aplicacion
copia primero la base intacta a `bricohams-v1-backup.db` en su carpeta privada
y despues migra en una transaccion: los contactos existentes pasan al libro
General. Si la migracion falla, la base queda en la version 1 sin cambios.
La restauracion JSON se inicia desde Inicio y nunca elimina datos existentes.

Las exportaciones usan el selector de archivos Android; no requieren acceso
general al almacenamiento. La excepcion son las imagenes SSTV recibidas, que en
Android 10 o posterior se guardan solas en la galeria si no desmarcas la casilla. El proveedor elegido puede ser remoto: escoger
una nube implica compartir el contenido con ese proveedor. El JSON contiene
datos personales y ubicaciones; revisa su destino y no lo publiques.
No se pide ni almacena un certificado LoTW.

## Libro de guardia

Los contactos se agrupan en libros por actividad, al estilo de un cuaderno
de campo: un libro General (siempre existe) y los que crees con plantilla
General, POTA o SOTA. Es una implementacion propia; no usa codigo ni
recursos de HAMRS y no declara paridad con esa aplicacion.

1. Abre Cuaderno. Arriba se muestra el libro actual; Cambiar de libro elige otro.
2. Para una activacion, al final de la seccion crea un libro: nombre,
   plantilla, referencia (POTA `EA-0123`, SOTA `EA4/MD-001`; vacia en General)
   y tu indicativo de estacion, obligatorio en POTA/SOTA. Queda seleccionado.
3. Entrada rapida: indicativo, frecuencia MHz, modo y RST. Al cambiar de modo,
   un RST sin tocar pasa a 59 (fonia) o 599 (CW/RTTY). Deja UTC vacio y se
   usa la hora actual al pulsar Guardar, en segundos. Tras guardar se vacian
   indicativo y notas y se conservan frecuencia y modo para el siguiente QSO.
4. La lista muestra los 50 ultimos del libro con su banda ADIF; exportar
   incluye todo el libro. Editar abre el contacto con su ID original; guardar
   no crea un duplicado. Eliminar requiere confirmacion y no puede deshacerse.
5. Exporta ADIF de este libro para intercambio/TQSL/POTA/SOTA o JSON completo
   para conservar todo el texto. En POTA el nombre propuesto es
   `INDICATIVO@PARQUE-AAAAMMDD.adi`.

Duplicados: al guardar, si el libro ya tiene el mismo indicativo en la misma
banda ADIF (o la misma frecuencia fuera de bandas) y el mismo modo, se avisa
antes de escribir nada. En POTA/SOTA solo cuenta como duplicado dentro del
mismo dia UTC; en General, en todo el libro. No guardar descarta ese registro
y conserva el formulario; Guardar igualmente lo agrega (por ejemplo, para
repetir un contacto dudoso). El indicativo se compara exacto: `EA2XYZ` y
`EA2XYZ/P` son distintos. La importacion ADIF no usa esta regla, sino la de
campos identicos descrita abajo.

No hay mapas, consulta de indicativos en linea ni subida a POTA/SOTA:
el archivo se sube a mano. No se pueden renombrar
ni borrar libros; sus contactos si.

La fecha se interpreta como instante ISO; ADIF la convierte a UTC. Las
frecuencias admitidas por el formulario, 0.1-1300 MHz, no son autorizacion
para transmitir. Los modos de una entrada no afirman que la radio los soporte.
Los formularios aun sin guardar se descartan al cambiar de seccion.
La rotacion conserva los campos de la seccion actual mediante el estado Android.

ADIF incluye CALL, QSO_DATE, TIME_ON, BAND, FREQ, MODE, RST_SENT, RST_RCVD y
COMMENT; en libros con indicativo de estacion, STATION_CALLSIGN, y en POTA o
SOTA, MY_POTA_REF o MY_SOTA_REF. BAND se deduce de FREQ con la tabla ADIF 3.1.4
y se omite fuera de bandas (por ejemplo 149 MHz).
La exportacion ASCII rechaza notas con acentos, saltos de linea u otros
caracteres no admitidos: no los elimina ni los sustituye silenciosamente.
JSON conserva UTF-8. La exportacion no certifica que LoTW acepte un contacto;
firma, subida, respuesta del servicio y confirmacion son pasos distintos.

### Buscar contactos

Desde Guardia introduce, dentro del libro actual, parte del indicativo, notas, modo, frecuencia o UTC
y pulsa Buscar contactos. La comparacion no distingue mayusculas; no elimina
acentos ni interpreta rangos/expresiones regulares. Se muestran el total
coincidente y las 50 coincidencias mas recientes. Mostrar todos los contactos
quita el filtro. La busqueda aplicada sobrevive a rotacion; pulsar Buscar
vuelve a crear el formulario y descarta cambios de edicion aun no guardados.
Exportar ADIF siempre incluye todo el libro, no solo las coincidencias.

### Importar ADIF con vista previa

Desde Guardia pulsa Importar ADIF a este libro (vista previa); los contactos
se agregan al libro seleccionado. El selector permite cualquier
archivo, pero se valida ADIF de texto ASCII, hasta 16 MiB y 50000 contactos.
Se limita cada cabecera o registro a 512 campos.
No admite ADX/XML, UTF-8 ni otros formatos binarios. La lectura respeta la
longitud declarada: texto como `<EOR>` dentro de COMMENT no acaba el registro.
Se admite cabecera con EOH o registros sin cabecera, etiquetas sin distinguir
mayusculas y sufijos de tipo ADIF. Cada registro debe terminar en EOR.

Campos requeridos: CALL, QSO_DATE (YYYYMMDD), TIME_ON (HHMM o HHMMSS),
FREQ en MHz, MODE, RST_SENT y RST_RCVD. COMMENT es opcional. Se aplican los
mismos limites de contactos que al introducirlos a mano; modos como FT8
no se convierten silenciosamente a otros. Una hora HHMM se representa con
segundos 00. El formato no conserva fracciones de segundo al exportar.
No se deduce frecuencia desde BAND ni se inventan informes ausentes. Un BAND
que coincide con el deducido de FREQ se considera conservado; si contradice
FREQ se avisa como campo no conservado. MY_POTA_REF, MY_SOTA_REF y
STATION_CALLSIGN se avisan como no conservados: elige antes el libro adecuado.

La vista previa muestra el numero de contactos y **campos no conservados**,
por ejemplo BAND, SUBMODE, GRIDSQUARE o datos de confirmacion LoTW. Los
metadatos de cabecera no se incorporan a los contactos. Conserva el archivo
original: esta importacion no es un reemplazo sin perdida de cualquier ADIF.
Cancelar no guarda nada. Un archivo mal formado o registro invalido cancela
todo antes de ofrecer la importacion. Etiquetas duplicadas, fechas imposibles
y longitudes truncadas son errores explicitos.

Al aceptar se agrega todo en una transaccion SQLite. Si falla una insercion,
se revierte el conjunto. Se omiten registros cuyos campos conservados sean
identicos a otro existente o del mismo archivo: libro, indicativo, instante
UTC, frecuencia numerica normalizada, modo, ambos informes y notas. Si alguno
difiere se agrega un nuevo contacto, nunca se sobrescribe por indicativo/hora.
Los IDs internos se generan de nuevo; no se usan IDs externos de ADIF.
Reimportar el mismo contenido no duplica los contactos identicos. Campos
no conservados no forman parte de la comparacion. Exporta antes una copia
JSON y revisa los contadores de resultado.

Manten abierta la pantalla hasta aceptar la vista previa. Rotar/cerrar antes
de aceptar descarta la vista previa sin guardar. Una importacion ya aceptada
puede terminar en segundo plano aunque se cierre esa pantalla; consulta
el libro antes de repetirla. No hay servicio de importacion persistente.

### Restaurar una copia JSON

Desde Inicio, pulsa Importar copia JSON Bricohams y selecciona una copia
version 2 (con libros) o version 1 (anterior; sus contactos van al libro
General) exportada por esta aplicacion. La exportacion actual es version 2. El archivo admite hasta 16 MiB
y 50000 registros por tabla. Se valida UTF-8, formato, campos, IDs,
contactos, fechas, coordenadas y referencias entre sesiones/observaciones.
No importa ADIF ni JSON de otras aplicaciones.

La importacion es una transaccion: cualquier error revierte todos sus
cambios. Los IDs nuevos se agregan; los registros identicos se conservan
sin duplicar. Un ID existente con contenido distinto cancela la importacion,
sin sobrescribirlo. No se fusionan sesiones distintas por nombre. La
respuesta muestra cuantos registros nuevos se incorporaron. No es una
restauracion destructiva ni una sustitucion completa de la base.

## ARDF y GPS

1. Crea una sesion o selecciona una existente.
2. Indica baliza 1-10 y notas.
3. Opcionalmente, pulsa Obtener posicion y acepta el aviso de privacidad y
   el permiso de ubicacion precisa Android. Sin permiso se puede seguir sin GPS.
4. Con GPS activado, espera una fijacion reciente; se solicita durante un
   maximo de 180 segundos. No se usa una posicion historica del proveedor.
5. Guarda la observacion. Solo acepta la fijacion durante 30 segundos,
   usando reloj monotono; guarda su precision y UTC de GPS por separado
   de la hora de registro de la observacion.

Guardar sin fijacion reciente crea explicitamente una observacion SIN
coordenadas y lo notifica. No fabrica una posicion. Salir de la pantalla,
ocultar/cerrar la actividad o finalizar la solicitud cancela las actualizaciones.
Se descartan posiciones marcadas como simuladas por Android.
Cada fijacion se usa como maximo para una observacion; vuelve a solicitarla
si necesitas otra medida.

La coordenada pertenece al telefono, no al emisor. Los contadores son
observaciones manuales; no hay clasificacion automatica de balizas encontradas.

La misma pestana incluye:

- Temporizador de zorros: numero, segundos por zorro y Sincronizar. Vibra antes
  de cada cambio, sin sonido, y propone el zorro en el aire.
- Nivel de senal en directo de la ultima radio conectada en la pantalla CAT, por
  USB o Bluetooth, sin calibrar. **Elegir radio en la pantalla CAT** la cambia. Si hay una
  FTX-1 conectada por USB, se lee esa antes que una radio Bluetooth o si no se encuentra la ultima.
  FTX-1, IC-705, FT-817/818/857/897 y QMX dan unidades S; la TH-D75 da barras de
  0 a 5, que no se convierten a unidades S. En la familia FT-817, por encima de S9
  la radio solo da saltos de 10 dB y ese valor no se copia como dBm. La (tr)uSDX y
  el QDX no documentan esta lectura: se escribe a mano. Los comandos nuevos (FT-817,
  TH-D75 y QMX) estan **sin validar en radios reales** desde la app.
- Triangulacion con rumbos (hacen falta al menos dos), dibujo local de observadores
  y rumbos, apertura de la estimacion en una aplicacion de mapas y exportacion
  CSV, JSON, GPX y KML. El dibujo no lleva cartografia.
- Recorrido a pie: usa el GPS de forma continua solo si lo activas y con la pestana
  a la vista. Queda en el telefono hasta que exportes el GPX de la busqueda.
- Lectura por USB de las estadisticas ARDF de la RAM de un Quansheng con firmware
  BricoHams y exportacion CSV.

### Estadisticas e historial ARDF

En la sesion seleccionada pulsa Estadisticas y observaciones de la sesion.
El panel lee la base SQLite persistente y muestra:

- Numero de observaciones y cuantas contienen coordenadas.
- Intervalo entre primera y ultima observacion, no tiempo de actividad ni
  duracion desde crear la sesion. Cero o una observacion producen 0 s.
- Por baliza: cantidad, primera/ultima UTC, cantidad con coordenadas e
  intervalo medio entre registros. Con una sola observacion no hay media.
- Las ultimas 100 observaciones con notas, UTC y coordenadas/precision/hora
  de fijacion, o SIN coordenadas. La exportacion JSON incluye todas.

La suma de segmentos GPS usa Haversine sobre esfera de radio 6371008.8 m,
solo entre observaciones consecutivas del telefono. Ambas deben tener
precision declarada <=50 m y fijacion entre 0 y 30 s anterior al registro.
Las horas de registro y fijacion deben aumentar, con separacion maxima
de 120 s. Una observacion sin GPS, imprecisa, antigua o futura rompe la
cadena: no se salta para unir puntos a ambos lados. Fijaciones repetidas
o tiempos iguales no generan segmentos. Se informa el numero de segmentos.

**No es recorrido completo**, distancia recorrida real, distancia a una
baliza, velocidad ni puntuacion de carrera. No hay filtro de ruido GPS:
la deriva puede aumentar la suma incluso sin movimiento. Los huecos
pueden reducirla. No se interpolan tramos y no se deduce que una baliza
este encontrada por observarla. Los datos importados conservan su UTC;
cambios del reloj y precision del proveedor afectan los resultados.
Las estadisticas se recalculan sin modificar datos ni el formato JSON.

## USB CDC y CAT RX experimental

Desde Inicio, abre CAT RX USB experimental y elige explicitamente un
dispositivo por VID, PID, controlador y nombre. Hace falta USB host/OTG en el
telefono. Se admite **CDC ACM estandar** con una interfaz de control y una de
datos bulk, y adaptadores reconocidos CH34x, CP210x, FTDI o Prolific con
un solo puerto. Los compuestos ambiguos/multipuerto se rechazan;
no se adivina un puerto.
La aplicacion pide permiso USB Android antes de abrir el dispositivo.
Si el sistema recrea la pantalla al conceder permiso, vuelve a elegirlo.
No hay conexion automatica al enchufar un cable.

Los controladores USB-serie provienen de **usb-serial-for-android 3.9.0**,
con licencia MIT incluida en los assets y la entrega. Solo se usa su tabla
de dispositivos reconocidos; no se fuerza un VID/PID desconocido a un
controlador. La dependencia esta fijada y JitPack se restringe a ese modulo.
No necesita root ni instalar un controlador externo en el telefono.
Un cable que funcione como COM en Windows no demuestra que sea compatible
con Android. Tampoco todos los puertos USB-C de Quansheng exponen datos.
La implementacion no certifica aun el cable de la UV-K5 V3 fisica; OpenGD77
y AnyTone no usan este protocolo CAT.

Requiere la imagen Bricohams Satelites con CAT RX v1, basada en F4HWN v6+.
F4HWN original no incorpora este modulo por reconocer su version.
No se instala firmware desde esta pantalla:

1. Arranca SAT RX en la radio y habilita CAT fisicamente con F+8 (tecla 8 en
   el firmware antiguo).
2. Selecciona el dispositivo correcto y concede permiso Android.
3. La aplicacion configura CDC a 38400, 8N1, identifica mediante
   `0x0514/0x0515` y consulta `0x7B00/0x7B01`.
4. Consulta el estado o introduce MHz en pasos exactos de 10 Hz:
   136-174 o 400-470 MHz. Una respuesta en cola no significa aplicada;
   se consulta hasta confirmar, con un maximo de diez intentos.
5. Cada SET dura un lease de **3000 ms** en firmware. No hay renovacion
   automatica en el panel manual. El seguimiento de pases descrito a
   continuacion renueva solo durante una sesion iniciada explicitamente.
6. STOP solicita la frecuencia nominal. Al ocultar la pantalla se cancelan
   SET aun no enviados, se intenta STOP si hay estado remoto/pendiente
   y se liberan interfaces/conexion. La desconexion USB invalida la sesion.
   Volver exige conectar de nuevo; no reanuda una sintonia anterior.

El estado es la ultima respuesta del firmware, no una medida RF. QUERY no
renueva el lease. Si el cable se desconecta no puede garantizarse entrega
de STOP: se informa del error y el lease restaura nominal solo si el bucle
de la radio sigue ejecutandose. Comprueba la frecuencia en la radio.
CRC, XOR y comprobacion de secuencia detectan fallos del protocolo, pero
no son cifrado ni autenticacion. CAT RX no hace TX/PTT (eso es CAT TX, aparte) ni toca firmware,
EEPROM o calibracion. La edicion de canales va aparte, en el editor de canales.

La operacion USB se serializa fuera del hilo de interfaz, conserva los
bytes sobrantes de paquetes bulk y verifica transferencias parciales.
No utiliza servicios en segundo plano. Estas funciones tienen pruebas
con USB simulado; faltan pruebas OTG y RF con telefono/radio reales.

## Canales del Baofeng DM-32UV por USB (Beta)

Pantalla «Canales DM-32UV». Solo para el DM-32UV con firmware BricoHams basado
en RadioFoundry, por el cable de programación (OTG, `115200` baudios). No
funciona con el firmware original. El código de la app ha leído una radio real
desde un PC, y la copia coincide byte a byte con la de la herramienta de
referencia; la escritura solo se ha probado con una radio simulada, y falta la
prueba del teléfono con una radio real.

1. Elegir el cable y conectar. El cable CH340 tiene el mismo identificador USB
   que el de la Quansheng, así que lo eliges tú. La app comprueba el protocolo,
   la Flash de 16 MB y la página de calibración de fábrica. Si el firmware da el
   tipo genérico 6, la app no puede distinguir un DM-32UV de un DM-1801 Pro con
   el mismo firmware: te pide que compruebes el modelo.
2. Copia completa de la zona CPS: configuración, canales, zonas, contactos, base
   de datos de ID DMR y avisos de voz. Se guarda en la app con SHA-256 y se
   puede exportar en un ZIP. No incluye la calibración, que nunca se escribe. La
   copia puede contener claves: guárdala en privado.
3. Buscar un canal por número, nombre o frecuencia y editar nombre, RX, TX, FM o
   DMR, potencia, ancho de banda, permiso de TX y tonos CTCSS/DCS. La potencia es
   la escala 1-10 de la radio, no vatios. Contacto, código de color, ranura y lo
   demás se conservan, pero no se muestran. No se añaden ni se borran canales.
   Los canales de otros modos (P25, NXDN, M17…) son de solo lectura.
4. Escribir: exige la copia de esta conexión, muestra los cambios y pide
   confirmación. Comprueba que la radio no ha cambiado, escribe solo los sectores
   de 4 KB distintos y relee cada uno. Se para en la primera diferencia y ofrece
   restaurar la copia. No reinicia la radio ni transmite.

Si una escritura se corta (cable desenchufado, app cerrada), la pantalla lo avisa
hasta que restaures: conecta, haz la copia completa y la app ofrece la anterior.

La calibración de fábrica (`0x1000`-`0xC8FFF`) y su copia (`0x710000`) están
protegidas: si un cambio las tocara, se rechaza toda la escritura.

## Editor de canales Quansheng por USB (Beta)

Correccion local de auditoria: el CRC fisico se solicita en 512 sectores de
4096 bytes, no en una orden de 2 MiB que excede el limite `0x073E`. Se
comprueban direccion, longitud, estado y CRC de cada sector, incluido el
ultimo. Esta correccion requiere reconstruir e instalar la APK; no modifica
por si misma una version ya descargada. Ver el
[informe de validacion](VALIDACION-INTEGRAL-V3-ANDROID.md).

Pantalla «Editar canales Quansheng por USB (Beta)». Es el port Android del
editor web: mismos comandos F4HWN v6, v7 y v8, mismo respaldo y misma escritura
con relectura. Edita, anade, copia y borra canales FM. Otras versiones se
rechazan nada mas conectar. Los registros de canal son iguales en las etiquetas
v6.1.0, v7.0.0 y v8.0.0 del firmware; v7 no se ha probado en una radio real.

1. Elegir el cable (OTG con CDC o adaptador USB-serie reconocido) y conectar.
   La radio se identifica con `0x0514`. F4HWN v6.0 queda en solo lectura.
2. Respaldo completo: calibracion de 512 bytes, Flash externa de 2 MiB en
   bloques de 128 bytes con `0x0738`, CRC-32 comprobado por la radio con
   `0x073E` y firmware Main validado por su cabecera `FMB1` y CRC. Tarda
   10-20 minutos a 38400 baudios; la pantalla se mantiene encendida. Se guarda
   en el almacenamiento privado de la app con `SHA256SUMS`. Exige Labs v6.1+.
   Un bloque cuya respuesta se pierde se repite hasta 3 veces.
3. Leer canales: configuracion logica de 41344 bytes (`0x051B`).
4. Elegir canal y editar nombre, RX, TX, tono RX y TX (OFF, CTCSS en Hz como
   `88.5` o DCS como `D023N` / `D023I`), potencia (USER, LOW1-LOW5, MID, HIGH),
   banda estrecha y bloqueo de TX. Frecuencias 136-174 y 400-470 MHz en la
   misma banda, como la web. Los demas bits del canal se conservan.
5. Aplicar a la copia local: no escribe la radio todavia. Tambien se puede
   anadir una plantilla de pais o un CSV de CHIRP en memorias libres (nunca
   sobre un canal existente; las plantillas van con la TX bloqueada) y recuperar
   canales sueltos de un respaldo hecho desde esta version.
6. Escribir: confirma, vuelve a verificar el respaldo por SHA-256 y comprueba
   que la radio sigue igual que al leerla. Oculta los canales afectados,
   escribe bloques de 8 bytes (`0x051D`), los vuelve a mostrar y relee toda la
   configuracion. Si la relectura no coincide, se informa y no se da por bueno.
   VFO, ajustes, calibracion y bancos estan protegidos.

Desconectar, salir de la pantalla o cualquier error de la radio cierra la sesion:
hay que volver a conectar y respaldar antes de escribir. El selector de archivos
de la propia pantalla no la cierra. Un respaldo se puede guardar fuera de la app
en un ZIP y traerlo de vuelta con sus sumas comprobadas: contiene la calibracion
de esa radio y no permite escribir por si solo. No es una transaccion
resistente a cortes de alimentacion. Reinicia la radio despues de escribir.

## Satelites SGP4 y seguimiento de pases

Desde Inicio abre Satelites SGP4 y pases. La pantalla sigue el flujo de
Look4sat con diseno y codigo propios (no reutiliza su codigo ni recursos) y
los colores y el logo de Bricohams: cabecera con cuenta atras al siguiente
AOS o LOS y cuatro pestanas, **Pases**, **Mapa**, **Catalogo** y **Ajustes**.

El motor es **satellite.js 6.0.1** (MIT), en su distribucion UMD,
ejecutada mediante **Rhino 1.7.15** (MPL 2.0). Las licencias, avisos
y enlaces al codigo fuente estan incluidos. El archivo del motor tiene SHA-256
`91fdd46e9523c6b232d24ff69fd5e9cade8471d20624a154df7d9c91dc212639`.
Un solo contexto Rhino sirve a todos los satelites; solo se evalua codigo
fijo de assets, nunca contenido descargado, y el motor no tiene acceso Java.

1. **Datos.** En Ajustes, **Actualizar TLE y frecuencias** descarga por HTTPS
   el grupo amateur de CelesTrak (hasta 256 KiB) y los transmisores de
   SatNOGS DB (hasta 16 MiB; CC BY-SA 4.0). Si CelesTrak falla, los TLE se piden
   a SatNOGS y despues a AMSAT. Al abrir o volver a la pantalla
   se actualiza automaticamente si falta el catalogo o tiene al menos 24 h.
   Tras un fallo se espera 15 min antes de otro intento automatico; el boton
   permite reintentar inmediatamente, sin descargas duplicadas. Puedes desactivar
   la actualizacion automatica en Ajustes; no hay servicio periodico en segundo plano.
   Los servidores reciben la peticion HTTPS habitual (incluida la IP), nunca
   tu ubicacion guardada ni los canales. Se conservan los transmisores vivos y
   activos de satelites del catalogo. Los que tienen la bajada fuera de 136-174
   y 400-470 MHz solo se muestran; no se ofrecen a ninguna radio. Si SatNOGS falla se guardan los TLE nuevos con las
   frecuencias anteriores y se avisa. **Importar archivo TLE** sigue
   disponible sin red. Ambos se guardan en archivos privados de la app con
   escritura atomica. Se verifican longitud 69, checksum y NORAD; no se
   admiten Alpha-5 ni NORAD repetidos. Los TLE caducan a los siete dias.
2. **Observador.** Latitud y longitud en grados y altura sobre WGS84 en
   **km** (-0.5 a 9). **Obtener posicion del telefono** pide permiso de
   ubicacion y busca hasta 180 s con GPS y red; **Usar ultima posicion guardada**
   recupera la anterior. Revisa antiguedad y precision y pulsa **Guardar y calcular pases**. Elevacion
   minima de 0 a 60 grados. **Horas a calcular**: de 1 a 240, 24 por defecto.
   Una casilla muestra las horas de los pases en UTC en vez de la hora del telefono.
3. **Catalogo.** Lista con busqueda por nombre o NORAD, casillas y atajos
   **Todos**, **Con RX** (los que tienen bajada en banda de la radio) y
   **Ninguno**. Tras la primera descarga se eligen los que tienen bajada RX
   (hasta 20 del catalogo si no hay frecuencias). La seleccion guardada,
   incluida **Ninguno**, se conserva al actualizar o reabrir. **Filtrar por
   modo** deja en la lista y en los pases solo los satelites que tienen
   alguna bajada en los modos elegidos.
4. **Pases.** Se calculan las horas elegidas en Ajustes, dia a dia y como mucho
   hasta siete dias despues de la epoca de cada TLE, y
   la lista se va llenando satelite a satelite. Cada tarjeta muestra NORAD,
   nombre, elevacion maxima, dia y horas de AOS y LOS en la zona del
   telefono o en UTC, azimut de entrada y salida, modos de SatNOGS, cuenta atras y una
   barra de progreso durante el pase. El muestreo es de 5 s, con cruces
   refinados a 500 ms; muy por debajo del horizonte el paso crece, acotado
   para que la elevacion no pueda cruzar el umbral dentro de un salto (bajo el
   horizonte la elevacion cambia menos de 0.3 grados/s incluso a 200 km), y
   en multiplos de 5 s para conservar la rejilla de la web. AOS y LOS se
   refieren al umbral de elevacion elegido.
5. **Detalle del pase.** Al tocar una tarjeta o la cabecera: radar polar
   (norte arriba, horizonte en el borde, cenit en el centro; verde AOS, rojo
   LOS, naranja la posicion actual interpolada entre 60 muestras SGP4),
   azimut, elevacion, distancia y Doppler aproximado en vivo, instantes con su zona y
   lista de bajadas de SatNOGS para elegir, o una frecuencia escrita a mano.
   **Conectar CAT: Doppler, SSTV y grabacion** abre CAT con ese pase y bajada.
6. **Mapa.** Mapa mundial offline (costas de Natural Earth 1:110m, dominio
   publico), visible desde el primer arranque sin permiso GPS ni observador.
   Los satelites aparecen tras obtener TLE validos; sin red se usa el catalogo
   guardado mientras sus TLE sigan vigentes. Sin observador no se dibuja un
   punto de ubicacion ficticio ni se calculan pases. Los errores TLE se muestran.
   Muestra los satelites elegidos, su huella de cobertura (donde estan
   sobre 0 grados), tu posicion y la traza de 45 min antes y despues del
   satelite seleccionado. Toca un satelite para seleccionarlo. Se actualiza
   cada 5 s mientras esta visible.

La posicion, la eleccion de satelites y la ultima bajada elegida por
satelite se guardan en preferencias privadas; exportaciones JSON de campo
no las incluyen. El CAT de la Quansheng corrige la bajada; la subida solo si
escribes una y la radio tiene CAT RX v2 con la TX armada. El CAT
multirradio corrige tambien la subida que publica SatNOGS y permite moverse
por la banda de un transpondedor lineal durante el seguimiento, con la subida
calculada (tambien si es inversor). Al empezar pone el modo y el subtono de
subida en las radios cuyo protocolo lo permite, indica lo que hay que poner a
mano y al terminar restaura lo que cambio. **Sin validar en radios reales.**

**Dos radios.** Con **Usar otra radio para la subida** la radio principal recibe
solo la bajada y la segunda solo la subida, en su VFO A y sin split. Cada una puede
ir por USB o Bluetooth, y la app no deja elegir el mismo dispositivo para las dos.
Mientras la radio de subida transmite no se le cambia la frecuencia si la radio
informa de su estado de TX (IC-705 y FTX-1); la bajada se sigue corrigiendo. Si
falla una, el seguimiento termina en las dos y el aviso dice cual ha sido. La app no
pulsa el PTT de ninguna: transmites tu desde la radio. **Sin validar en radios
reales.**

### Gráfico del pase y modo Apuntar

Al tocar un pase (o con **Ver gráfico del pase y apuntar** en CAT) se abre su gráfico polar: el centro es el cenit (90°) y el borde el horizonte (0°), con anillos a 0°, 30° y 60° y las marcas N, E, S, O. Se dibuja toda la trayectoria de AOS a LOS (una muestra cada 10 s) con marcas de AOS, LOS y elevación máxima; la parte ya recorrida va en gris y la que falta en naranja (discontinua si el pase aún no ha empezado). La posición actual del satélite se actualiza cada segundo. Arriba se ven la cuenta atrás a AOS o LOS, Az y El actuales, altitud y distancia, y debajo cada transmisor con su bajada y subida corregidas por Doppler para tu posición (manual o GPS) y su modo.

Pulsa **Apuntar** para usar los sensores del móvil: el gráfico gira para que arriba quede la dirección a la que apunta el borde superior del móvil (en vertical o plano), una mira marca esa dirección y una flecha lleva hacia el satélite con un texto como «Gira 23° a la derecha · Sube 12°». Con menos de 5° de error en azimut y elevación aparece «En el blanco». El rumbo es norte verdadero (declinación magnética de tu posición, altitud y fecha). Si la precisión del sensor es baja se muestra «Calibrar brújula (mueve el móvil en ocho)»; aleja el móvil de metales e imanes. Sin sensores de orientación se mantiene el gráfico con el norte arriba y se explica el motivo. Los sensores solo funcionan mientras la pantalla está visible y en modo Apuntar, y la pantalla permanece encendida; al salir se apagan. Falta validar la precisión con móviles reales.

### Doppler RX del pase seleccionado

**Conectar CAT: Doppler, SSTV y grabacion**, bajo el radar, abre CAT con una instantanea de TLE, observador,
downlink y ventana. No conecta USB ni envia ordenes por si solo.
Conecta el dispositivo, entra en SAT RX y habilita CAT con F+8 (8 en el
firmware antiguo) en la radio.
Pulsa **Iniciar Doppler del pase seleccionado** solo cuando estes dentro
de la ventana. No hay inicio programado en segundo plano.

Se propaga la orbita en el instante actual y se calcula velocidad radial
como diferencia de rango centrada en un segundo. La correccion recibida es
`f_rx = f_nominal * (1 - velocidad_radial / 299792.458 km/s)`, redondeada a
10 Hz. Se exige elevacion no negativa, TLE valido y frecuencia RX en banda.
Se envian SET temporales, nunca PTT, canales o EEPROM. Si escribes una subida
opcional, una radio con CAT RX v2 y la TX armada recibe tambien esa frecuencia
corregida; con otro firmware o sin armar solo se corrige la recepcion.

Tras cada confirmacion se espera 750 ms para la siguiente actualizacion,
aunque el redondeo no cambie la frecuencia; esto renueva el lease de 3 s.
No se encola una segunda operacion USB simultanea. Se detiene por fin de
pase, TLE caducado, horizonte, desconexion/error, respuesta sin aplicar,
intervalo/confirmacion de 2 s o mas, reloj repetido/hacia atras o salto
UTC respecto al monotono de mas de 500 ms. Los controles manuales quedan
bloqueados mientras se sigue el pase; la parada permanece utilizable.

Detener, ocultar la pantalla o desconectar cancela futuros SET, intenta
STOP y cierra USB. Volver no reanuda: hace falta reconectar e iniciar una
sesion nueva. Si falla STOP se notifica, sin afirmar restauracion. El lease
solo ayuda mientras el firmware siga ejecutando su bucle. La pantalla
muestra calculos y la ultima confirmacion, no una medida RF ni posicion real
verificada. Falta validar el conjunto telefono/cable/firmware/radio en campo.

### Grabar el pase y buscar SSTV

En la pantalla CAT de un pase, **Grabar pase completo (WAV hasta LOS)** graba
el microfono (conecta el altavoz de la radio) mientras sigue el Doppler. El
audio se captura a 48 kHz y se guarda diezmado 3:1 (media de tres muestras)
a **WAV 16 kHz mono** en el almacenamiento privado de la app, unos 1.9 MB por
minuto. Para en LOS, a las dos horas, con **Detener grabacion del pase** o al
salir de la pantalla; la cabecera WAV queda valida aunque haya un error.
No es compatible con la recepcion SSTV en directo a la vez.

En Satelites, Ajustes, **Grabaciones de pases** lista cada WAV con duracion y
tamano. **SSTV** recorre la grabacion en ventanas de 60 s cada 23 s para las
imagenes cortas y de 350 s cada 60 s para las largas, en los 15 modos. Si una
imagen sale en varias ventanas conserva la copia con mas lineas. Guarda las
imagenes PNG junto al WAV.
**Exportar** copia el WAV donde elijas, **Guardar imagen PNG** copia una imagen y **Borrar** elimina el WAV y sus PNG
tras confirmar. No hay medida de calidad de la senal.

### Rotor AZ/EL Bricohams

En el detalle de un pase, **Rotor AZ/EL: preparar y seguir este pase** abre el
control del rotor de [antenaSatCommrotor](https://github.com/Brico-Hams/antenaSatCommrotor)
por su Wi-Fi (`192.168.4.1`, unico destino HTTP sin TLS permitido) o por BLE
cifrado con PIN. El movil le envia hora UTC, ubicacion, TLE y calibracion de
norte/nivel con su brujula; la app avisa de cruces del tope de cable, pases
demasiado rapidos o cenitales, lleva la antena al AOS y arma el seguimiento
automatico mientras CAT corrige el Doppler. Guia completa en [ROTOR.md](ROTOR.md);
parche de firmware y version de bajo coste en
[hardware/rotor](../hardware/rotor/README.md). Sin prueba con rotor fisico.

## Morse WAV experimental

El selector admite audio, pero el lector de Morse exige RIFF/WAVE PCM de 8, 16,
24 o 32 bits o float, mono o estereo, 8-96 kHz, 0.1-60 segundos y maximo 8 MiB.
En estereo usa el canal con mas senal. Rechaza FLAC, MP3, datos truncados y
longitudes incoherentes.

Deja vacios el tono y la velocidad para detectarlos. Si los conoces, fija el tono
entre 300 y 1200 Hz (se busca a +-100 Hz) y la velocidad entre 5 y 45 palabras por
minuto (se admite un 25 % de diferencia). El resultado indica el tono y la
velocidad usados.
No es reconocimiento de voz ni una medida de confianza estadistica.
La salida muestra texto, puntos/rayas y advertencia de incertidumbre;
`?` identifica codigos no reconocidos, no todos los posibles errores.

Grabaciones debiles, ruido, desvanecimiento, desplazamiento del tono,
temporizacion irregular o valores fijados mal pueden producir texto
equivocado aunque no aparezca `?`. Contrasta el resultado con el audio.
Manten la pantalla abierta durante el calculo: un cambio de configuracion
o cierre de la actividad puede descartar el resultado en curso. No se
captura microfono desde el importador WAV ni se transmite.

## SSTV desde un archivo de audio

Desde Inicio abre SSTV desde audio y pulsa Decodificar audio SSTV. Admite
RIFF/WAVE PCM de 8, 16, 24 o 32 bits o float, mono o estereo, de 8000 a
96000 Hz; FLAC, MP3 y otros formatos se leen con los codecs del telefono. El
limite es de 310 s y 32 MiB. En estereo se usa el canal con mas senal.

Modos: Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180 y
PD50/90/120/160/180/240/290. El modo se reconoce por la cabecera VIS con
paridad o, si falta o esta danada, por el sincronismo de linea. Tambien se
puede fijar a mano: entonces se ignoran las cabeceras de otros modos. Se
decodifica la primera imagen del archivo.

La implementacion es propia: demodula la frecuencia instantanea, corrige hasta
+-100 Hz de desvio de tono y la deriva de reloj, y marca las lineas perdidas.
Robot y PD usan los niveles de video de ITU-R BT.601 (luminancia 16-235 y
diferencias de color 16-240), igual que otros programas de SSTV; Martin,
Scottie y Wraase usan RGB de rango completo. Referencia tecnica consultada:
[Robot36 de Ahmet Inan, revision fija](https://github.com/xdsopl/robot36/tree/5860ded4716170b562c3e915c7eebb879742dcd4),
publicado como CC0. No se incluyen codigo C ni imagenes de ese proyecto.
No es una recompilacion ni una copia de la aplicacion Android Robot36.
Detectar cabecera o lineas no demuestra que todos los pixeles sean correctos.

En Android 10 o posterior las imagenes terminadas se guardan solas en la
galeria (`Pictures/RadiCodex`), salvo que desmarques la casilla, y Compartir
imagen las envia desde ahi. En versiones anteriores usa Guardar imagen PNG,
que abre el selector de Android. La galeria o el proveedor elegido pueden
sincronizarse con una nube: tenlo en cuenta si el contenido es privado.

Esta pantalla no usa microfono, audio USB ni PTT y no cambia la frecuencia de
la radio. El comportamiento con grabaciones RF y rutas de audio fisicas sigue
pendiente de validacion; las pruebas sinteticas no la sustituyen.

## SSTV Robot36 por CAT: recepcion sintonizada y envio con PTT

En la pantalla CAT, debajo de la conexion USB, hay tres acciones SSTV.

**Recibir.** Inicia el Doppler del pase o sintoniza a mano, conecta el altavoz
de la radio a la entrada de audio del movil y pulsa *Grabar SSTV (CAT sigue
sintonizando)*. Reconoce los 15 modos. La grabacion usa la misma captura que la pantalla de
microfono y no detiene el seguimiento CAT, que corre en otro hilo. Pulsa
*Detener grabacion y decodificar* al acabar la imagen. Cuando hay una imagen,
*Guardar la imagen recibida (PNG)* abre el selector de documentos; en esta pantalla la conexion CAT
se cierra mientras eliges el destino.

**Enviar.** Requiere la imagen Bricohams Satelites con CAT TX v1 (comando
`0x7B02`, ver `BRICOHAMS-FIRMWARE.md`). Pasos:

1. Escribe el indicativo. **Es obligatorio**: sin uno valido no se abre el
   selector, y se imprime abajo a la izquierda, con borde negro y sin tapar la foto.
2. Conecta la salida de audio del movil a la entrada de microfono de la radio.
   El USB-C de la radio queda para CAT; el movil necesita jack de 3,5 mm o un
   hub OTG con audio.
3. En la radio, en SAT RX, pulsa la tecla 9: `CAT TX ARMED`.
4. Elige el modo (Robot36/72, Martin M2, Scottie S2 o PD50/90), pulsa *Enviar SSTV
   por PTT CAT* y elige la imagen, o pulsa *Hacer una foto para enviar* (se endereza y se recorta al centro) y confirma el
   dialogo con la frecuencia, el indicativo y la duracion, que depende del modo.

La app consulta la PTT y no emite si la radio no esta armada, alcanzo el
limite o rechaza TX. Activa la PTT, espera la confirmacion de la radio y solo
entonces reproduce el audio, renovando el lease cada 400 ms. Si una renovacion
falla (tecla pulsada en la radio, limite, bloqueo) o la pantalla pasa a segundo
plano, corta el audio, suelta la PTT y lo confirma con una relectura. Si la
relectura falla, la radio suelta la PTT sola a los 1,5 s. El audio se limita a
110 s, por debajo del corte de 120 s de la radio.

Emite en la frecuencia TX del VFO de la radio, sin correccion Doppler de
subida, y no se permite durante el seguimiento de un pase. Necesitas licencia
y una frecuencia autorizada para SSTV. **Sin validacion en radio ni RF.**

## Captura de microfono Morse y SSTV

Desde Inicio abre Morse y SSTV en vivo. Selecciona el modo; en Morse el
tono y la velocidad se detectan solos, o puedes fijarlos entre 300 y 1200 Hz y
entre 5 y 45 ppm. SSTV ignora esos dos campos. El permiso `RECORD_AUDIO` solo se
solicita al pulsar Iniciar captura de audio. **Conceder permiso no graba**:
debes pulsar iniciar de nuevo. Denegarlo no impide importar WAV ni usar
las demas funciones. No se inicia ninguna captura al abrir la aplicacion.

La entrada es AudioRecord/MIC del sistema, PCM mono 16 bits a 48 kHz.
Android selecciona el dispositivo de entrada; no hay selector de rutas,
control del volumen de la radio ni garantia de compatibilidad con un
adaptador de audio USB. El cable CAT no implica transporte de audio.
Si el hardware no admite ese formato, falla la apertura o desaparece la
entrada, se muestra un error y se libera el recurso; no se inventa audio.
Prueba primero una senal conocida y comprueba nivel, saturacion y ruta.

En SSTV la imagen aparece mientras llega y la captura termina sola con la
ultima linea; espera hasta 30 minutos. Si empezaste tarde, recupera desde donde
empezaste a escuchar. Con *Seguir recibiendo una imagen tras otra* no hay limite
de espera: cada imagen terminada se anade a la lista y la captura sigue hasta
que pulses detener. La barra de nivel y la cascada (300-2700 Hz, con marcas en
1200, 1500 y 2300 Hz) indican si llega audio, si es debil o si satura.
El modo se puede fijar. Morse termina a los **60 segundos**. El audio se
conserva solo en memoria; no se escribe un WAV de lo recibido ni se envia por red.

Las imagenes se guardan en la galeria o como PNG igual que en la pantalla de
archivos; Morse muestra texto, puntos/rayas y advertencia experimental.

Para enviar, elige una imagen: se muestra enderezada segun su EXIF, recortada
al centro y con el indicativo; se puede girar 90 grados. Tambien puedes hacer la
foto con la aplicacion de camara del telefono (*Hacer una foto para enviar*; pide el
permiso de camara, y la foto va a un archivo privado que se borra al leerla) o
compartir una imagen desde otra aplicacion con *Enviar por SSTV*: solo se carga y se
muestra, nunca se envia sola.

El texto opcional (hasta 120 caracteres, en varias lineas) se coloca arriba, en el
centro o abajo, en tres tamanos y en blanco, amarillo, cian o negro, con borde de
contraste. Si no cabe, se reduce; nunca tapa el indicativo. *Ver la imagen con estos
ajustes* la muestra antes de enviar. El texto y la foto de camara estan tambien en las
pantallas CAT Quansheng y CAT multirradio. La app recuerda el modo, el texto, la
posicion, el tamano y el color, pero no la imagen. Sin probar en un telefono real.

Desde ahi se reproduce por el altavoz, siempre tras confirmar, o se guarda la senal
como WAV mono de 16 kHz sin transmitir nada.

Cancelar y descartar audio, salir, bloquear el telefono, abrir otra
actividad o rotar detiene la captura al perder el primer plano, libera
el microfono y descarta el resultado pendiente. **No se reanuda** al volver.
La vista previa de imagen no sobrevive a rotacion. No existe servicio ni
grabacion en segundo plano, y recibir nunca activa el PTT. Un resultado sintetico correcto
no valida recepcion RF real ni la ruta de microfono de un telefono.

## Guía por módulo y radios CAT (1.1.0)

Resumen de cada módulo de RadiCodex 1.1.0: para qué sirve, los pasos básicos y la tabla de radios con CAT por USB OTG. **Nunca transmitas sin antena o carga artificial**: ningún paso de esta guía lo exige y las pruebas de diagnóstico solo reciben.

### Radios y CAT por OTG

| Radio | Identificador USB | Baudios | Cómo activar el CAT |
| --- | --- | --- | --- |
| Quansheng UV-K5 con BH Satellite | `0x36B7` | `38400` | Firmware v0.5.7: en SAT RX pulsa F+8 (CAT remoto); actúa sobre el VFO y vuelve a tu frecuencia. Firmware antiguo: SAT RX y tecla 8. |
| Yaesu FTX-1 | `0x10C4:0xEA70` | `38400` | Puerto Enhanced COM (CAT-1) con el mismo CAT-1 RATE en la radio; firmware MAIN 1.08 o posterior. |
| (tr)uSDX | `0x1A86:0x7523` | `115200` | Firmware 2.00t o posterior; con uno anterior la app prueba `38400`. |
| QRP Labs QMX+ | `0x0483:0xA34C` | `38400` | Puerto COM virtual USB; la velocidad no influye. Sin antena: no transmitas con ella. |

Las demás radios del menú CAT multirradio (FT-817/818, FT-857/897, IC-705, QDX) se describen en los tutoriales. Una radio que no responde no se fuerza: revisa cable, puerto y baudios.

#### CAT multirradio por Bluetooth

En **Conexión** se elige USB o Bluetooth, y la app lo recuerda. Por Bluetooth clásico (puerto serie SPP) está pensado para la IC-705 y la TH-D75 con su propio Bluetooth, y para FT-817/818/857/897 con un adaptador serie Bluetooth.

- Empareja antes la radio o el adaptador en los ajustes del teléfono: la app solo muestra los dispositivos ya emparejados. En Android 12 o posterior pide el permiso de dispositivos cercanos.
- La velocidad del adaptador se configura en el propio adaptador y debe coincidir con la del CAT de la radio.
- **Cancelar conexión** corta un intento que tarda.
- Si se pierde el enlace, la app hace lo mismo que al desenchufar el USB: termina el seguimiento, cierra la conexión y lo dice. Para volver, pulsa **Conectar**.
- **Por Bluetooth la app no transmite**: ni la prueba de PTT ni SSTV. Si el enlace se cortara en TX, la orden de quitar el PTT no llegaría a la radio. Usa el PTT de la radio o conecta por USB.

Sin validar con radios ni adaptadores Bluetooth reales.

### Módulos: finalidad y pasos

| Módulo | Para qué sirve | Pasos |
| --- | --- | --- |
| Libro de guardia | Registrar contactos General, POTA y SOTA con ADIF y JSON. | Crea el libro, añade contactos, busca, importa ADIF con vista previa o exporta. |
| ARDF | Sesiones de radiogoniometría con GPS, temporizador de zorros, nivel en directo, triangulación y recorrido. | Inicia la sesión, sincroniza el temporizador, anota observaciones y rumbos, revisa las estadísticas y exporta. |
| Morse | Texto a Morse y audio WAV experimental. | Escribe puntos y rayas o importa un WAV y revisa el resultado. |
| SSTV | Imágenes SSTV desde un archivo, micrófono o CAT. | Recibe o importa (el modo se reconoce solo o se fija) y guarda o comparte la imagen; para TX usa tu indicativo y carga artificial. |
| CAT Quansheng | Sintonía de recepción remota de la UV-K5. | Conecta por OTG, elige el dispositivo, activa el CAT en la radio (tabla), sintoniza y pulsa STOP al terminar. |
| CAT multirradio | Control de FTX-1, (tr)uSDX, QMX+ y otras radios. | Elige modelo, USB o Bluetooth y baudios, conecta, lee o cambia frecuencia y modo; PTT solo por USB con carga artificial confirmada y nunca con la QMX+. |
| Modos digitales | FT8, FT4 y FT2 con decodificador propio (OSD y decodificación a priori). | Elige modo y banda, escucha audio USB o un WAV y revisa las decodificaciones. |
| Receptor en vivo | Morse y SSTV con el micrófono. | Concede el permiso, captura y decodifica; vigila el nivel. |
| Satélites | Pases SGP4 de 1 a 240 horas, Doppler y mapa. | Actualiza los TLE, fija tu posición, filtra por modo si quieres, elige un pase y sigue el Doppler. |
| Editor de canales Quansheng | Leer, editar, añadir, copiar y borrar canales de la UV-K5 (F4HWN v6, v7 y v8), con plantillas, CSV y respaldos ZIP. | Haz el respaldo completo, lee, edita, escribe y comprueba la relectura. |
| Canales DM-32UV | Copia completa y edición de los canales del DM-32UV con firmware BricoHams (RadioFoundry). | Elige el cable, haz la copia completa, busca un canal, edita, escribe y comprueba la relectura. |
| RT-950 Pro por Bluetooth | Copia completa, canales sueltos, CSV, zonas y APRS de la RT-950 Pro. | Lee la copia completa, elige una zona, edita un canal o importa un CSV en huecos libres y confirma; la app relee lo escrito. La copia se puede guardar en un ZIP y traer de vuelta. |
| Ferrite Link | Canales, contactos, reloj y APRS de una RT-950 con firmware Ferrite por Bluetooth LE. Muestra la batería de la radio en porcentaje y voltios. | Pulsa Buscar radio, conecta, escribe el PIN y mira el estado: la batería se actualiza cada minuto y avisa si está baja. |
| OpenGD77 | Pantalla y reloj UTC de una radio OpenGD77. | Conecta, elige el dispositivo y usa Pantalla, Reloj o Ping. |
| Diagnóstico y Puente | Probar radios y módulos sin transmitir. | Pulsa Buscar y después Probar o Probar todo. |
| Actualizaciones | Actualizar la app (solo compilación GitHub). | Busca, revisa y confirma la instalación. |

Los TLE se descargan de CelesTrak y, si falla, de SatNOGS y después de AMSAT; también puedes importarlos sin conexión.

### Diagnóstico y Puente

Desde Inicio abre Puente / Diagnóstico USB. Detecta las radios conectadas por OTG (Quansheng, FTX-1, (tr)uSDX y QMX+) y comprueba abrir USB, identificar, leer la frecuencia, fijar una frecuencia de prueba en recepción, releerla y restaurar la original. No transmite ni escribe memorias.

- Pulsa Buscar dispositivos USB y después Probar en una radio, o **Probar todo** para todas las radios y módulos.
- En la Quansheng la prueba de módulos lee enlace, canales, calibración, slots, presets, ARDF y pases; la radio debe estar en SAT RX con CAT habilitado.
- Comparte o guarda el informe al terminar.
- El puente TCP es opcional: reenvía el CAT de la radio elegida al PC por la red local sin autenticación. Actívalo solo en una red de confianza y apágalo al terminar; solo funciona con la pantalla abierta.

### Ubicación GPS

En Satélites, Obtener posición del teléfono pide el permiso de ubicación, precisa o aproximada. Busca hasta 180 s con GPS, red y fusionado, muestra los satélites visibles y usados y afina la precisión antes de que revises y guardes. Con permiso aproximado la precisión es de varios km, suficiente para pases. Si no llega posición, sal al exterior, comprueba la ubicación del teléfono, usa la última posición guardada o escribe las coordenadas. La posición se queda en el teléfono.

### GrapheneOS

La app no usa servicios de Google ni lleva código nativo, así que no necesita Google Play. Comprobado en un emulador de Android 16 sin servicios de Google, con los sensores cortados y sin JIT en la vista web; aún no se ha probado en un Pixel con GrapheneOS.

- **USB:** GrapheneOS bloquea por defecto las conexiones USB nuevas con el móvil bloqueado. Desbloquéalo y conecta entonces el cable. El ajuste está en Ajustes > Seguridad > Protección contra exploits > Puerto USB-C.
- **Sensores:** si quitas el permiso de sensores, la brújula no entrega datos y Apuntar, el rotor y ARDF no pueden orientar el móvil.
- **Red:** sin el permiso de red no funcionan la estación remota, los TLE ni las actualizaciones. CAT, canales y SSTV siguen funcionando.
- **Ubicación:** por defecto solo hay GPS, y la primera posición puede tardar más. También puedes escribir el locator.
- **Archivos:** la app usa el selector del sistema y no pide permiso de almacenamiento.

### Actualizaciones (OTA)

Solo en la compilación de GitHub; la de F-Droid no incluye el actualizador. Inicio y Actualizaciones busca versiones nuevas a mano o cada día, por defecto en redes sin tarifa. Antes de abrir el instalador de Android se verifican firma del manifiesto, SHA-256, tamaño, paquete y certificado; Android siempre pide tu confirmación y no hay instalaciones silenciosas. Tras actualizar, la app muestra las novedades y avisa también cuando cambia el firmware de una radio conectada.

## Compilacion

Requisitos: JDK 17, Android SDK 35, Build Tools 35.0.0 y acceso a los
repositorios oficiales de dependencias durante la primera construccion.
No se incluyen SDK, JDK, certificados ni claves debug en el repositorio.

```powershell
$env:JAVA_HOME = 'C:\ruta\jdk-17'
$env:ANDROID_HOME = 'C:\ruta\android-sdk'
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
```

El wrapper usa Gradle 9.9.4 con SHA-256 oficial fijado. AGP 9.5.3 y Kotlin
2.5.0 estan fijados. La aplicacion utiliza vistas Android y SQLite de
plataforma, sin Compose, Room ni backend: reduce dependencias de ejecucion
y permite comprobar primero el almacenamiento y permisos reales.
Las bibliotecas de ejecucion son usb-serial-for-android 3.9.0 y sus
anotaciones AndroidX, Rhino 1.7.15 y satellite.js 6.0.1 embebido como asset.
JUnit, Robolectric y AndroidX Test
solo forman parte de pruebas.
Sus licencias no sustituyen las de Android, Gradle o el proyecto.

Salidas:

- `android/app/build/outputs/apk/debug/app-debug.apk`.
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- Informes en `android/app/build/reports/`.

Para entregar un conjunto verificado en Windows, con los mismos requisitos:

```powershell
.\scripts\build-android.ps1 -OutputDirectory 'C:\ruta\entregas\Android-0.9.0-beta'
```

El destino debe ser nuevo. El script ejecuta pruebas/lint, verifica las firmas
APK e incluye aplicacion, APK instrumentada, guia, licencias, `build-info.json`
y `SHA256SUMS`. El manifiesto identifica revision, estado dirty, fuentes por
hash, capacidades y funciones no disponibles. Siempre declara firma debug y
prueba fisica pendiente; no convierte una construccion en version estable.

Con un telefono/emulador de pruebas conectado y autorizado por ADB:

```powershell
.\android\gradlew.bat -p android :app:connectedDebugAndroidTest
```

Usa un dispositivo de pruebas. Cada prueba instrumentada de persistencia
remapea `bricohams.db` a una base privada `instrumentation-<UUID>.db`;
no abre ni limpia el libro de guardia real y solo elimina su propia base.
La APK de prueba no es la aplicacion de uso habitual.

## Validacion realizada y pendiente

La validacion historica inicial comprendia 84 pruebas host; el resumen de
cien pruebas siguiente corresponde a la base upstream 0.8.0, no certifica
que esta integracion y sus nuevas pruebas se hayan ejecutado con Java 8.

Cien pruebas host: siete de modelos/ADIF, cuatro de importacion
ADIF, tres de audio, doce de almacenamiento/interfaz, ocho de protocolo CAT, dos de pantalla CAT,
cinco del codec de canales, cinco de memoria/respaldo/escritura Quansheng y ocho
de USB CDC/serie simulado, cuatro de nucleo Robot36 (incluida ida y vuelta del codificador), dos de pantalla SSTV,
cuatro de envio SSTV por PTT CAT con radio simulada,
cuatro de SGP4/TLE y motor compartido, cuatro de seguimiento, dos de pantalla de satelites, tres de lista y radar de pases,
dos de descarga y catalogo, dos de mapa, dos de grabacion de pases,
cinco de captura PCM, seis de pantalla de microfono y seis de estadisticas ARDF.
Comprueban SQLite tras cerrar/reabrir, actualizacion/eliminacion,
exportacion JSON, coordenadas nulas/validas, arranque de pantallas,
guardado y recreacion de actividad, orden UTC con fracciones y restauracion
JSON idempotente con rollback ante conflictos/datos invalidos. El audio sintetico se contrasta a
8/16/44.1/48 kHz y 5/15/30/45 ppm, incluyendo silencio y tono incorrecto.
No son medidas de error con grabaciones reales.
ARDF contrasta 222.39016 m al cruzar la linea de fecha en el ecuador
(tolerancia 0.01 m), orden UTC, medias separadas por baliza, sesiones
aisladas tras cerrar/reabrir SQLite y visualizacion del historial.
Se prueban huecos, precision, fijaciones antiguas/futuras/repetidas,
registros simultaneos e IDs duplicados. No son medidas GPS de campo.
La captura comprueba exactamente 2880000 muestras para el limite de 60 s,
parada manual sin relleno, cancelacion antes de abrir y durante lectura
bloqueante, errores explicitos y liberacion. La pantalla verifica permiso
sin autoinicio, decodificacion de Morse conocido y Robot36 320x240 desde
entrada simulada, recuperacion tras fallo, temporizador y cancelacion al
salir sin reanudacion. No son pruebas de AudioRecord en hardware real.

CAT contrasta CRC con vector conocido, tramas de todas las longitudes,
CRC `FFFF` de respuestas upstream, identificacion, ruido/timeout, secuencia
y wrap, bandas, cancelacion de SET y diferencia entre en cola/aplicado.
CDC verifica permisos, seleccion no ambigua, configuracion, escrituras
parciales, lectura de un paquete en varias llamadas, fallos y cierre.
Los adaptadores serie comprueban seleccion de controladores por VID/PID,
rechazo de multipuerto/desconocidos, parametros 38400 8N1, lectura en partes,
propagacion de errores sin repetir SET y cierre si falla la configuracion.
La prueba integrada recorre pantalla, identificacion, SET RX y STOP antes
del cierre al ocultar la actividad, usando un dispositivo simulado.
Canales: lectura de tonos, potencia y flags; edicion que solo cambia los
bytes del canal; las 50 CTCSS y 104 DCS ida y vuelta; rechazos sin tocar la
copia. Una radio F4HWN simulada comprueba respaldo completo (CRC de la radio,
Main, calibracion), SHA-256 en disco, orden de escritura web, relectura y
bloqueos por ajustes, radio modificada, v6.0, CRC y bloque rechazado.
La auditoria posterior agrega comprobaciones de los 512 sectores CRC,
metadatos de respuesta incorrectos, lectura fisica sin identificar o con
rangos que desbordan un entero, y cancelacion de respaldo/escritura.
La sesion del editor queda vinculada al primer plano y a su generacion:
salir, desconectar o invalidarla impide el siguiente intercambio USB y
descarta tareas antiguas que aun no hayan empezado. Una orden ya enviada
puede haberse aplicado; la cancelacion no hace rollback ni convierte una
escritura en atomica. Conservar el respaldo y repetir identificacion,
lectura y verificacion antes de escribir de nuevo. Las pruebas de pantalla
comprueban errores sin USB y borrado de las copias de edicion al salir,
sin reanudacion automatica. Tras un error se cierra el transporte y se
requiere una conexion nueva, no solo volver a pulsar Respaldo.
Los resultados actuales, separados de main
publicado y de pruebas fisicas, estan en la
[matriz de validacion](VALIDACION-INTEGRAL-V3-ANDROID.md).
ADIF comprueba ida/vuelta, etiquetas dentro de comentarios, cabecera opcional,
horas en minutos, campos no conservados, registros truncados/invalidos y ASCII.
SQLite verifica duplicados y rollback con un fallo real de insercion inyectado,
migracion desde una base version 1 con respaldo previo, migracion fallida que
deja la version 1 intacta, contactos separados por libro, claves foraneas y
copias JSON version 1 y 2. Los libros comprueban referencias POTA/SOTA, BAND
y los campos de activacion en ADIF; la entrada rapida comprueba UTC
automatico, RST por modo, frecuencia conservada, libro tras rotacion y el
aviso de duplicado con No guardar y Guardar igualmente. La regla de duplicados
se contrasta por indicativo, banda, modo, dia UTC y libro.
La interfaz prueba busqueda tras rotacion y vista previa con cancelar/aceptar.
SSTV contrasta geometria 320x240, inicio temporal, niveles de gris a
8/16/48 kHz y barras RGB/CMY a 8 kHz: error maximo de 12 niveles por canal
en los puntos interiores de gris y 15 en los de color comprobados.
Se rechazan VIS distinto, paridad incorrecta, silencio, perdida de lineas
y muestreos/duraciones no admitidos. La interfaz exporta un PNG que se
vuelve a abrir y verificar como 320x240, y no ofrece exportacion tras un fallo.
No se han medido tasas de error ni calidad en grabaciones reales.
SGP4 contrasta un TLE de prueba fijo contra la web: epoca, azimut/elevacion
(tolerancia 0.00001 grados), rango (1 m), AOS/LOS (500 ms), maximo y
Doppler en pasos de 10 Hz. Se verifican checksum, antiguedad, bandas,
ventana, renovacion sin cambio de frecuencia, cancelacion, reloj discontinuo,
respuesta tardia/pendiente y errores USB. La prueba combinada aplica
el Doppler calculado a una radio CAT simulada y restaura nominal con STOP.
El radar contrasta la proyeccion polar (norte, este, cenit y bajo horizonte),
la interpolacion de azimut al cruzar el norte, la trayectoria muestreada
contra SGP4 (0.5 grados entre muestras) y las cuentas atras de las tarjetas.
El motor compartido contrasta dos observadores en un mismo contexto Rhino,
la posicion subsatelite (altitud y latitud de la ISS) y que los pases sigan
coincidiendo con la web tras el paso adaptativo. La descarga comprueba el
recorte de nombres de CelesTrak, el filtrado de SatNOGS (vivo, activo, en
banda, NORAD del catalogo), JSON roto, solo HTTPS y la ida y vuelta de los
archivos privados. El mapa contrasta proyeccion, huella de la ISS (20.4
grados de arco a 420 km), corte en el antimeridiano y el contorno incluido.
La grabacion usa una fuente PCM simulada: para en LOS, diezma 3:1, deja una
cabecera WAV valida y encuentra una imagen Robot36 insertada a los 50 s de
una grabacion de 125 s; tambien se comprueban las ventanas y un WAV ajeno.
La interfaz descarga un catalogo simulado, calcula pases, abre el detalle
con radar y bajadas de SatNOGS, transmite el plan a CAT, rechaza una bajada
fuera de banda, muestra el mapa, filtra y deselecciona satelites, valida el
observador y borra una grabacion y sus PNG tras confirmar. CAT rechaza un
pase vencido sin SET y cerrando USB. No se ha descargado de los servidores
reales en las pruebas ni se ha probado la grabacion con AudioRecord real.

Compilan la APK y la APK instrumentada. Lint termina sin errores;
conserva avisos de versiones mas nuevas de dependencias de prueba, forma
del icono original, tipografia, plurales y palabras escritas sin tilde. No se suprimen ni se consideran fallos funcionales.

No hay telefono Android conectado ni emulador ejecutado en esta validacion.
Las pruebas instrumentadas estan compiladas, **no ejecutadas**.
Siguen pendientes instalacion, usabilidad y permisos en telefono, GPS real,
rutas de audio reales y todas las funciones marcadas como no implementadas.
