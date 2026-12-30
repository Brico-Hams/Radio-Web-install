# Changelog

Todos los cambios notables de este proyecto se anotan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).
Las entradas se agrupan por fecha de fusión en `main`. Solo se anota lo que consta en las fusiones de Git.
Para el estado real y lo que falta, ver `docs/estado/INVENTARIO-2026-12-07.md`.

## [Sin publicar]

### Añadido

- Windows: la Release incluye `BricoHams.cer` y la guía de despliegue explica cómo instalar los paquetes MSIX, que Windows rechazaba con el error `0x800B010A` por no conocer el certificado

## [Android 1.8.6] - 2026-12-28

### Corregido

- Android, satélites: la posición del GPS cuenta en cuanto llega, sin pulsar «Guardar». Los pases terminados salen solos de la lista y esta se recalcula cada hora. La fuente de reserva SatNOGS vuelve a funcionar.
- Android, Ferrite: la lista de memorias se puede ver entera, de 100 en 100, sin usar el buscador.
- Android, APRS con Ferrite: la app dice si el modo APRS de la radio está parado (menú 0 5 3) antes de enviar, lee todos los mensajes guardados y los actualiza cada 30 segundos.
- Android, FT8/FT4/FT2: se puede elegir el micrófono del propio móvil aunque haya una radio por USB, y entonces la señal sale por su altavoz. La pantalla no se apaga al escuchar y se ve el nivel de audio.
- Android, SSTV: la pantalla de archivos lleva a la de recibir con el micrófono y enviar por el altavoz, que se abre ya en SSTV.
- Android, CAT: una respuesta perdida ya no corta el pase de satélite ni la conexión, y la pantalla no se apaga mientras la radio está conectada.
- Android, estación remota: el botón de inicio abre «Shack remoto». Si el agente no responde, se avisa al momento y se reintenta solo.

## [Android 1.8.5] - 2026-12-28

### Corregido

- Android: el diseñador de antenas vuelve a dibujarse (en la 1.8.4 salía en blanco).
- Android: si la radio se desenchufa mientras eliges una imagen, ya no figura como conectada.
- Android, GrapheneOS y otros sistemas sin Google: la app avisa si la brújula no da datos por falta del permiso de sensores, si no se ve el USB porque se conectó con el móvil bloqueado y si no hay ubicación por red. Probado en un emulador sin servicios de Google; pendiente en un teléfono real.
- Web, estación remota y escritorio: tildes en los textos en español.

### Añadido

- Android: CAT por Bluetooth, dos radios para satélites, más medidores ARDF, fotos de la cámara y texto en SSTV, y edición de canales del DM-32UV con copia y recuperación por radio (Beta: la escritura no se ha probado en una radio real).

## [0.13.3] - 2026-12-27 (Android 1.8.4)

### Corregido

- Android, SSTV: los colores de Robot y PD usan los niveles estándar, Scottie empieza con su pulso de sincronía, las fotos salen derechas y sin deformar, y el indicativo ya no tapa la imagen con una banda negra.
- Android, satélites por CAT: el modo split se activa en cada pase, no solo en el primero.
- Android, FTX-1: editar una memoria conserva el tipo de tono, el desplazamiento y el modo exacto. Un canal nuevo busca un hueco libre y nunca sustituye otro sin preguntar. Si el canal usa tono, avisa de comprobarlo en la radio, porque el CAT no da su frecuencia.
- Android, TH-D75: la pantalla de memorias solo ofrece lo que la radio guarda (frecuencia de recepción y nombre).
- Android, RT-950 Pro: si falla una escritura de canales, la copia buena y las zonas afectadas se recuerdan aunque cierres la aplicación, hasta que la restauración termine bien. Un intento que falla antes de escribir nada ya no pide restaurar.
- Android, satélites por CAT: si la radio deja de responder, el seguimiento termina en segundos y lo avisa, en lugar de quedarse esperando.
- Android, Quansheng: una respuesta perdida durante la copia se pide otra vez en lugar de cortarla.
- Android, Fox Hunt: la cola sin conexión se recupera aunque sea grande, y los reintentos funcionan tras reiniciar el teléfono.
- Android, ARDF: la brújula corrige la declinación con la posición del locator; sin posición, la pide.
- Android, estación remota: se pueden elegir y guardar archivos (ADIF y ajustes) y usar el micrófono; la sesión se conserva entre aperturas, también al reabrir la consola por el enlace exterior.
- Quansheng, módulos BH (v6.3, v7 y v8): el altavoz vuelve tras transmitir desde CAT, la doble escucha ya no mueve la radio mientras la guía el ordenador, el control de ganancia se recupera al salir de ARDF y de la caza del zorro, y la potencia corresponde a la banda de subida del satélite. El aviso «CAT NO UPLINK» se borra cuando deja de ser cierto. Sin probar en radio.
- DM-32UV: imagen del 27-12-2026 sobre RadioFoundry `63b0fd90`. El seguimiento de satélites ya no corta el audio en cada paso Doppler y cambia frecuencias y tono al cambiar de satélite. Snake obedece las teclas mantenidas y dos giros seguidos. PSK31 y SSTV avisan si el canal no es FM. Una compilación local con la misma base arranca y recibe en dos radios; la imagen publicada y la transmisión están sin probar.
- Satélites en la web y en Android: los transpondedores inversores (RS-44) emparejan bien subida y bajada.
- Android, RT-950 Pro con Ferrite: al acabar el pase la radio vuelve a su frecuencia, modo, tono, desplazamiento y canal, salvo que la hayas movido tú. Los pases salen también con elementos orbitales de más de cinco días.
- Android: la frecuencia Doppler en vivo es más exacta cerca del punto de máxima aproximación.
- Seguimiento CAT en la web: una respuesta sin confirmar ya no detiene el pase; se reintenta hasta tres veces.
- Catálogo de Quansheng: aparecen F4HWN v7 y v8, solo para descargar.
- CW remoto con Hamlib: la parada corta el mensaje en la radio y la velocidad elegida se aplica.
- Ferrite Link en la web y Android: una respuesta perdida al leer se pide otra vez en lugar de cortar la descarga.
- Copia completa de la RT-950 Pro con el lector de Ferrite: si la lectura se corta, continúa desde el último bloque comprobado en lugar de fallar. Probado con la radio.
- Instalador web: la página de la DM-32UV enlaza la imagen actual (antes, la del 8-12-2026) y se corrigen sus acentos. El panel de Quansheng enlaza los paquetes v8.
- Ferrite Link en la web: un mensaje APRS enviado se actualiza también cuando la radio no sabe su antigüedad.
- Android, RT-950 Pro: si se pierde la respuesta a un cambio de frecuencia durante un pase, la radio también vuelve a su sitio.

### Añadido

- Android, SSTV: quince modos. Los nuevos son Scottie DX, Wraase SC2-180 y PD50, PD160, PD240 y PD290. También recepción continua, modo fijo, nivel y cascada, guardado en la galería, compartir, texto propio, girar la foto y exportar la señal a WAV. Lee WAV estéreo, FLAC y MP3.
- Android, satélites: pases a más de 24 horas, hora UTC, filtro por modo, sintonía dentro del transpondedor lineal, y modo y tono de subida automáticos en las radios que lo permiten.
- Android, ARDF: temporizador de zorros, nivel de señal en vivo (FTX-1 e IC-705), mapa, exportación KML, ruta en GPX y estadísticas de zorros del Quansheng en CSV.
- Android, canales de Quansheng: compatible con F4HWN v7 y v8, también en la web. Añadir, copiar y borrar canales, plantillas por país, importar y exportar CSV de CHIRP y recuperar canales sueltos de una copia. Un canal nuevo empieza con la transmisión bloqueada.
- Android, canales de la RT-950 Pro: editar un canal suelto, CSV de CHIRP y copias en ZIP.
- RT-950 Pro con Ferrite: la web y Android muestran la batería de la radio en porcentaje y voltios, y avisan si está baja. Se actualiza cada minuto.
- Quansheng: primera prueba en una radio de los paquetes BricoHams v8.0.0 (UV-K5 V3): la memoria principal y los cuatro slots arrancan y reciben. Transmisión sin probar.
- `scripts/hw-channels.cjs install-slots`: copia completa del Quansheng, comprobada y guardada, y después carga de imágenes del catálogo en los slots 1 a 4.

## [0.13.2] - 2026-12-27 (Android 1.8.3)

### Corregido

- Android, Ferrite Link: con más de 100 canales o contactos aparece un buscador. Antes solo se mostraban los 200 primeros y el resto no se podía ver ni editar.
- Android, Ferrite Link: al editar un canal, la lista se actualiza con lo que ha guardado la radio.
- Ferrite Link en Android y en la web: si el modo APRS de la radio está apagado, el chat dice que el mensaje queda guardado hasta que lo actives. Antes Android decía que la radio lo había rechazado; si se repetía, podía salir dos veces.
- Android, Ferrite Link: el estado de cada mensaje APRS se lee con palabras («confirmado», «sin respuesta») en vez de un número.

### Cambiado

- Dependencias al día: herramientas de Android (Gradle 9.9.4, AGP 9.5.3, Kotlin 2.5.0), ZXing 3.6.0, Robolectric 4.18.1, Capacitor 9.2.1, Vite, Vitest, sharp y las acciones de GitHub.
- La web y la estación calculan los satélites con satellite.js 7.2.0. La app Android sigue con la 6.0.1.
- La consola móvil experimental pide ahora Android 8 o iOS 16 como mínimo, por Capacitor 9.

## [0.13.1] - 2026-12-26 (Android 1.8.2)

### Añadido

- Ferrite (RT-950 Pro): enviar imágenes SSTV a la radio por el cable de programación, y controlar frecuencia, modo y canal por Bluetooth, en la web y en Android. Probado en una RT-950 Pro con la 0.9.16: la imagen desde el PC y la lectura por Bluetooth desde Android.
- Android: enviar SSTV con el altavoz del móvil junto al micrófono de la radio. Con Ferrite conectada por Bluetooth, la app puede manejar también el PTT. El envío por el altavoz no está probado todavía en emisión.
- Android: apuntar la parábola a QO-100 con la brújula del móvil, que indica en vivo cuánto girar y subir. Antes la pantalla solo daba los grados.
- Android, RT-950 Pro con Ferrite: «Enviar satélites FM y actualizar TLE», por Bluetooth o con el cable. Los satélites que ya tiene la radio conservan nombre, frecuencias y tonos; los que faltan van a sitios libres.
- Android, DM-32UV con firmware BricoHams: «Enviar satélites FM al DM-32UV» por el cable de programación. Reemplaza la lista de la radio tras confirmarlo; si el envío falla, se conserva la anterior.
- FTX-1 en la estación remota: activar la doble escucha (MAIN y SUB a la vez) y ver si el SPLIT está puesto, a partir del código de Bitácora 26 de EA4IXR (GPL-3.0). Sin probar todavía en la radio.
- Consola de la estación remota con aspecto de frontal de radio: dial para el VFO A y el VFO B, mandos de volumen, ganancia de RF y silenciador, medidor digital de doble aguja (potencia, reflejada y ROE), cascada, filtros, memorias rápidas y hasta 200 canales guardados por radio. Botones de acceso rápido según lo que admite cada radio. Comprobado con radios simuladas, sin probar en radios reales.
- Frontal de la consola: banda y modo junto al dial, espectro con la escala de frecuencias y la marca del filtro, y rueda del ratón sobre la cascada para sintonizar.
- Guías nuevas en cinco idiomas, con capturas: características por radio y controles de ISO/IEC 27001.
- Recibir en una frecuencia y transmitir en otra: SPLIT con frecuencia de emisión propia y modo satélite (IC-9700, IC-9100), y escuchar con otra radio o un SDR de la estación. Los límites se aplican a la frecuencia de emisión.
- Digitales: mapa en directo de las estaciones recibidas y mensajes del contacto preparados como en WSJT-X. Cada transmisión la pulsa el operador.
- Cluster DX en la estación multioperador, configurado por el titular en el panel, con los avisos en la pestaña DX y en el mapa.
- Estación remota: los botones de modo son los que declara el controlador de cada radio (LSB, USB, CW, AM, FM, WFM, RTTY, DATA, D-STAR, C4FM, PSK…). Antes salían los mismos ocho para todas.
- Digitales: transmitir FT2 y recibir WSPR sin instalar WSJT-X, con botones para FT8, FT4, FT2 y WSPR. Probado con señales simuladas.
- Rotor: mapa del mundo centrado en la estación para elegir hacia dónde apuntar.
- Estación remota: botón de doble escucha en las radios cuyo controlador la admite. En la FTX-1 se ven también la frecuencia, el modo y la señal de SUB, con su volumen y su silenciador.

### Cambiado

- Consola de la estación remota: diseño más compacto, con una sola pantalla para la frecuencia, el medidor y la cascada, y adaptado al móvil. Corregidas las tildes que faltaban en sus textos.

### Seguridad

- Revisión de los controles técnicos de ISO/IEC 27001 (`docs/CONTROLES-ISO27001.md`). El programa ayuda a cumplir la norma, pero no certifica a nadie.
- El amplificador vuelve a espera si el SPLIT, el modo satélite o la propia radio cambian la banda de emisión. Antes podía seguir en OPERATE con la banda anterior.
- Tras perder la conexión con la radio, no se transmite hasta volver a leer si está en SPLIT.
- El registro del panel dice sobre qué operador, estación o radio fue cada cambio, qué permisos quedaron y quién abrió la consola.
- Cerrar la sesión del panel, revocar una cuenta o cambiar el PIN cierra también las consolas que tenía abiertas.
- Al salir del modo multioperador se apartan también las cuentas de administrador y sus proveedores.
- La actualización automática espera si transmite cualquier radio de la estación, no solo la primera.
- Las claves de firma ya no están al alcance de las pruebas ni de las propuestas de cambio; las dependencias se vigilan cada semana.

### Corregido

- Conectar desde fuera de la red: un equipo dado de alta antes de configurar el relé no llegaba a conocerlo y solo probaba la dirección local. Ahora lo aprende al abrir la estación una vez desde su red. Además, fuera de casa el escritorio esperaba 1,5 segundos en cada orden y Android no cambiaba al relé si la consola ya estaba abierta.
- Android: SSTV con el micrófono solo funcionaba si oía el principio exacto de la imagen. Ahora la reconoce empezada, la dibuja mientras llega, también al recibir con CAT, y para sola al terminar.
- Android: Morse necesitaba el tono y la velocidad exactos y no mostraba nada hasta parar. Ahora los detecta y escribe el texto en vivo, con signos de puntuación y la Ñ.
- Android: las indicaciones para apuntar al satélite estaban apagadas y ocultas en «Más». Ahora salen al abrir el pase y también funcionan con el móvil levantado como una cámara.
- Ferrite por Bluetooth: la web no llegaba a conectar porque descartaba todas las respuestas; Android perdía las órdenes tras 10 segundos de pausa y enviaba mal las de control. La web numera los canales desde 1, como la radio.
- Android: la app no ofrecía ninguna versión posterior a la 1.1.0, porque el aviso de actualización no se firmaba al publicar. Ahora se firma solo en cada versión y la web sirve siempre el último.
- Android, GPS: la búsqueda empieza al dar el permiso, mantiene la pantalla encendida, espera más a un GPS en frío y no se queda con una posición aproximada si puede afinar. La caza del zorro ya no se cierra al denegar la ubicación precisa.
- Android, Ferrite: seguir un pase ya no se corta al pulsar PTT ni al apagarse la pantalla, y pone el tono de subida del satélite. Al terminar devuelve el que tenía la radio.
- Android, Ferrite: el Doppler se calculaba con una órbita aproximada que podía desviarse más de un minuto. Ahora usa SGP4, como la lista de pases. La pantalla permite elegir un satélite FM de la lista, deja ya elegido el pase actual o el que se abrió y muestra las frecuencias que escribe en la radio. Comprobado en una RT-950 Pro con la 0.9.16 y con el simulador de Ferrite 0.9.18.
- Android: mientras se calculaban los pases, tocar uno no hacía nada. Los avisos de las pantallas de Ferrite quedaban fuera de la vista. Con un catálogo caducado, la lista vacía no ofrecía actualizarlo.
- FTX-1: si la radio transmitía por SUB, la estación leía la ROE, la potencia y el ALC de MAIN, que en ese caso es cero según los datos de Bitácora 26, y la protección por ROE alta de la estación no podía actuar. Ahora cuenta el lado que transmite. También se corrige la señal de SUB, que en la radio real daba error.
- Preflight: si empezaba antes de que la estación leyera el modo de la radio, al terminar no lo reponía y el informe decía que sí. Ahora espera a leerlo, reintenta la reposición y avisa si no pudo saberlo.
- Estación remota, FTX-1: si en la radio se elige split o transmitir por SUB, la estación lo detecta y no transmite cuando hay rangos de emisión o bandas por operador configurados.
- Estación remota, FTX-1: la telegrafía remota usa la velocidad indicada en la consola. Antes podía cortar el final del mensaje.

## [0.13.0] - 2026-12-25 (Android 1.8.1)

### Añadido

- Estación remota: acceso con cuenta (OAuth y SAML) configurable desde el panel, con sus secretos cifrados; CW remota con un permiso propio por radio; menús de la QRP Labs QMX/QMX+; sonido por USB del (tr)uSDX; receptores RTL-SDR con FoxSDR o SDRangel instalables desde el panel.
- DM-32UV: «Nivelar voz RX» en los ajustes de sonido iguala el volumen de los corresponsales en los modos digitales (apagado por defecto, sin escuchar todavía en una radio).

### Cambiado

- DM-32UV: base RadioFoundry del 25-12-2026 (`57ce7c3c`), paquete `firmware/dm32/radiofoundry-m17-20261225/`. Beta, sin probar en una radio.
- Quansheng (v6.3.0, v7.0.0 y v8.0.0) y el candidato Hertzz del RT-950 Pro siguen en la última versión de su origen, comprobado el 25-12-2026.

### Corregido

- Estación remota: guardar una conexión sin cambios ya no apaga la TX, y reactivar la TX con la estación parada ya no pierde el permiso de CW.
- QMX/QMX+: el nivel de sonido de FT4 era bajo y la radio no daba potencia.
- Estación remota en Linux y macOS: al parar el sonido quedaba un `ffmpeg` abierto si la entrada estaba en espera (tarjeta apagada, o el cable del (tr)uSDX en silencio), y el agente no terminaba de cerrarse. Ahora se cierra al momento.

## [0.12.0] - 2026-12-24 (Android 1.8.0)

### Añadido

- Estación remota: turnos y reservas, cuadro de la estación en la consola, lista de reservas en la administración y `radicodex.local` opcional en la red local (apagado por defecto).
- Android: con la estación abierta, notificación permanente con su estado y un botón para desconectar. Permite seguir escuchando con la pantalla apagada y avisa si se pierde la conexión; el PTT se suelta siempre y nunca se vuelve a pulsar solo. Alta escaneando el QR de la invitación.
- Android: cada estación guardada admite un nombre propio.
- Estación remota: `--new-identity` renueva la clave de la estación con el agente parado.
- Guías: compartir la estación, recuperación, solución de problemas, pruebas de banco y pruebas con RF.
- Quansheng UV-K5 V3 / UV-K1: paquetes v7.0.0 y v8.0.0 firmados en `firmware/quansheng-v7-v8/` (beta, sin arrancar en una radio). La web ya reconoce v8.

### Cambiado

- RT-950 Pro: el candidato de Hertzz pasa a la versión del 15-12-2026 (menús en turco y ruso), con la TX inhibida.
- La compilación de Quansheng da el mismo archivo desde cualquier copia de las fuentes.

### Corregido

- Consola remota: con varias radios y pantalla ancha, el selector de equipo y el panel CW ocupaban la fila de avisos y dejaban un hueco grande.
- Cliente de escritorio en Windows: proteger la clave ya no deja el programa sin responder mientras arranca PowerShell.
- DM-32UV: la radio se reiniciaba al soltar el PTT en M17 y, en compilaciones locales, en D-STAR: a sus tablas de radio les faltaba `tx_failed`. En D-STAR se ha comprobado en una radio que ya no reinicia; M17 lleva el mismo arreglo y falta probarlo en el aire. Las aplicaciones de Herramientas dibujan ya la pantalla completa. Beta firmada en `firmware/dm32/radiofoundry-m17-20261224/`, con las bases al dia (RadioFoundry `d138b46b`, M17Forge v26.12.19); sustituye a las del 21 y el 23-12-2026.

## [0.11.2] - 2026-12-22

### Añadido

- DM-32UV: imagen BricoHams multimodo en beta sobre RadioFoundry oficial (`edec25e2`), con M17 y dPMR portados a mano desde M17Forge, satélites, APRS, SSTV y un receptor PSK31 nuevo en Herramientas. Sin D-STAR ni códec AMBE. El paquete está en `firmware/dm32/radiofoundry-m17-20261221/` y no se ha probado en una radio.

### Corregido

- BH Satellite: EXIT en la lista de pases vuelve a `SAT RX` en vez de cerrar el modo satélite. Comprobado en un UV-K5 V3; la imagen del catálogo se sustituye por la corregida.
- Quansheng: el permiso de escritura ya no se pierde tras validar la copia de seguridad.
- CI: los flujos de la web y de los instaladores instalan `ffmpeg`, que necesitan las pruebas del preflight. Su ausencia impidió publicar los instaladores de v0.11.1.

## [0.11.1] - 2026-12-20

### Corregido

- Firmware: las publicaciones `v*` fallaban la comprobación SHA-256 del catálogo desde v0.9.0, porque el catálogo era anterior al último cambio de la receta de compilación. Las nueve imágenes se recompilan en CI y el catálogo vuelve a coincidir.

### Cambiado

- Firmware Bricohams sobre F4HWN v6.3.0 (antes v6.1.0): nueve imágenes recompiladas en CI (Arm GNU 13.3.rel1), publicadas como beta y sin prueba de arranque en radio. El controlador CHIRP pasa al oficial v6.3.0 (SHA-256 verificado), sin cambios y bajo GPL-2.0 o posterior. Las firmas `.sig` deben regenerarse con la clave del titular antes de publicar.

## [0.11.0] - 2026-12-20 (Android 1.7.0)

### Añadido

- Mapas de menú CI-V `1A 05` de 12 Icom (IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100, IC-9700, IC-R8600), sacados de la tabla de órdenes de cada manual. Se muestran en el catálogo con los mismos bloqueos que el resto; el agente los escribe a través del nuevo gestor CI-V (abajo).
- Gestor CI-V para Icom por USB (`icom-civ-broker.cjs`): dueño único del COM con Hamlib detrás por TCP local; una cola, fin de TX prioritario, inicio de TX retenido como máximo 1 s durante una escritura de menú, RX confirmado con `1C 00` antes de escribir y relectura con restauración. Necesita el módulo `serialport` (aún no va en los instaladores); sin él los menús siguen en solo lectura. Probado con Hamlib 4.7.2 real contra una IC-7610 simulada; la prueba en radio real (`tests/icom-civ-hil.test.cjs`) espera al titular.
- Preflight: nuevo paso de escritura real de un ajuste de recepción del menú (cambia, relee y restaura). La escritura de menús desde el acceso remoto se activa por radio solo al validar un preflight con ese paso aprobado. Compartir con BricoHams, opcional: con consentimiento, descarga el informe sin indicativo y abre el correo del titular hacia support@bricohams.org; nada se envía sin que el titular lo haga.
- Nuevos bloqueos para todos los menús: retardo TX en `tx-safety`; CI-V, transceive, eco y cualquier `BAUD` en `link-serial`; TX automático GPS/datos DV y envío de memorias en `keying`.
- Menús del Kenwood TS-590S (88 entradas) y TS-590SG (100) en la estación v2, sacados de las tablas EX del manual de órdenes PC: lectura en vivo; la escritura va por la regla de misma forma (el manual no fija el ancho del valor). Sin probar aún en una radio real.
- Escritura en todos los menús de radio de la estación v2. Sin rango en el manual, el valor debe tener la misma forma que el que tiene la radio, y se escribe con copia, relectura y restauración. Elecraft K3/K3S/KX3/KX2 escribe por `MP` (000-255). La consola muestra una casilla de texto para estos valores.
- Menú EX del Yaesu FT-450 en la estación v2: sale de la tabla 2 de su propio manual CAT y tiene las mismas 64 entradas que el FT-450D. Sin probar aún en radio real.
- Los menús `EMERGENCY` y `EMERGENCY CHANNEL` (FT-450/450D, FT-2000, FTDX9000, FT-950), que transmiten fuera de banda, pasan del bloqueo `keying` al de `tx-region`: un desbloqueo de manipulación ya no los abre.
- Capacidades Hamlib del Elecraft KX3 (modelo 2045) y KX2 (2044) en `data/remote-hamlib-caps.json`, sacadas de Hamlib 4.7.2 (en el K3S y el K4 coincide con lo ya registrado): la tabla de paridad deriva de ellas VFO/split, S-metro y medidores. Sin probar aún en radio real.
- `menuUnlocks` en el `remote-agent.json` local: solo el titular abre los grupos cerrados (`tx-region`, `tx-safety`, `link-serial`, `auto-off`, `calibration-reset`, `power`, `keying`). Un grupo abierto exige permiso de TX. No hay API que lo cambie.
- Más bloqueos de seguridad en el catálogo: límites de potencia y de banda, BIAS y ajustes de calibración, velocidad y puertos CAT/IP, apagado automático, DIGOUT, tonos de prueba y opciones del K4/KX3/K3.
- Elecraft KX3 y KX2 en el catálogo de la estación (Hamlib 2045 y 2044), con su menú en lectura en vivo: 55 entradas del KX3 y 40 del KX2 (tablas 6 y 6A del manual de programación). Solo lectura, como el K3S; algunos valores son campos de bits y se muestran tal como los da la radio.
- Menú del Elecraft K3/K3S en la estación v2: lectura en vivo de las 15 entradas que el manual marca para MP (cada lectura comprueba que nadie tenga el menú abierto en la radio y siempre sale de él). Solo lectura: Elecraft no documenta los rangos y la radio no los comprueba.
- El paso de menú del preflight lee valores reales (hasta 20 ajustes) en lugar de contarlos.
- Preflight de cada radio en la estación v2: el titular, presente y con carga, prueba la RX, los menús y cada modo de TX (voz, CW, FT8, FT4) por el camino remoto, valida el informe y solo los modos validados quedan en remoto. Las radios ya instaladas siguen con aviso; las nuevas esperan al preflight. Los informes quedan en el PC (exportación JSON/Markdown).
- Alta y acceso a la estación v2 desde un navegador.
- **TX remota real en estaciones v2.** El titular activa la TX por radio en el panel («Transmisión»): potencia nominal y tres declaraciones (TOT propio o corte físico, bloqueo físico si hay grupo, «no más accesos remotos»); cambiar relé, grupos o configuración de la radio la desactiva. Los operadores necesitan permiso de transmitir, bandas y potencia máxima, y «Transmitir desde fuera (relé)» para entradas no LAN.
- **Voz y modos digitales.** TX de voz desde el micrófono de la consola (si se pierde, se suelta el PTT) y FT8/FT4 generados en la estación. La potencia de la FTX-1 se lee con la orden CAT `PC` (con SPA-1) para el permiso y el registro de TX; nunca se cambia a distancia.
- **Relé propio** (`remote-relay.cjs`) como entrada v2 para estaciones tras CG-NAT: se despliega en un VPS con TLS, solo mueve bytes (TLS de punta a punta con huella fijada) y su secreto se guarda cifrado. Las invitaciones y el QR incluyen `relay=`. El cliente de escritorio y Android prueban la LAN 1,5 s y luego el relé; Android usa un puente local en la app. Los navegadores no usan el relé.
- **Menús de radio en la consola remota:** FTDX9000 (sacado de su manual CAT) y QCX/QCX+ (leído de la propia radio con `QM`; el QDX no tiene menú por CAT). Los ajustes de manipulación, baliza, mensajes y alineación no se cambian a distancia.
- **Panel de administración.** Recursos compartidos y radio aislada por radio, botón **Desbloquear** tras un PTT sin confirmar, errores en la tarjeta y sesión deslizante (10 min, máximo 60 min).

### Cambiado

- La consola informa con precisión del estado de TX y guía al cliente retirado a pedir una invitación nueva.

### Corregido

- El paquete de la estación incluye los mapas de menú de Kenwood, Yaesu y Elecraft: sin ellos, un agente instalado con esas radios no arrancaba. El empaquetado comprueba ahora que todas las familias de ajustes cargan.
- El preflight se detiene también cuando la sesión del panel caduca, no solo al cerrarla.
- Un micrófono perdido suelta el PTT; cada puesta en TX permitida deja un par `tx-start`/`tx-end` en el registro.

## [2026-12-12]

### Añadido

- **Estación remota multioperador, fase 2a** (PR 34). Un agente central supervisa varias radios en una o varias estaciones. Cada radio tiene su propio agente, con puertos libres en 127.0.0.1, grupos de recursos y recepción confirmada.
  La TX remota sigue cerrada por diseño: el central rechaza las opciones de TX y nunca abre la puerta de producción.
- **Requisitos de la fase 2b y MD-9600 por rigctld externo** (PR 35). Parada limpia de procesos hijos, liberación del PTT fuera de proceso antes de cerrar un agente colgado y elección de la radio cuando el cliente no la indica.
- **Perfiles de radio, permisos por radio y selector de radio** (PR 36). Alta por fabricante, familia, modelo y conexión (COM o IP). Roles Escucha y Control por radio y operador. Selector multirradio en la consola web, de escritorio y Android.
- **Modos digitales en recepción remota y ADIF por operador** (PR 38). FT8, FT4 y FT2 por radio en el agente; BPSK31/63/125 y RTTY en la consola; WSPR, FST4, FST4W, JT4, JT9, JT65, Q65 y MSK144 con los ejecutables de WSJT-X instalados.
  El libro ADIF se guarda aislado por operador y la importación y la exportación conservan SUBMODE.
- **SDR** (PR 39). Panadapter RF de SDRangel, puentes I/Q autenticados para SDRangel (RTL-TCP) y SDR++ Server, desplazamiento para QO-100 y retención de picos en el espectro.
- **Administración y cliente** (PR 40):
  - acceso de administrador con Google y cuentas personales de Microsoft (OpenID Connect), cuentas locales y registro de auditoría;
  - consola de operador embebida en el panel;
  - publicación de la estación por HTTPS en la LAN;
  - memorias de CW;
  - integración con FoxSDR.

### Seguridad

- Correcciones de la auditoría del 10 de diciembre (`docs/seguridad/AUDITORIA-RADICODEX-2026-12-10.md`):
  - el origen de cada escritura del panel debe coincidir con su Host;
  - la prueba de alta se compara por longitud de bytes;
  - los cuerpos JSON se decodifican una sola vez y deben ser un objeto;
  - el estado OIDC cuenta hasta canjear el código;
  - se comprueba la vigencia del certificado fijado.
- Correcciones de la revisión independiente del 12 de diciembre:
  - la consola embebida y su clave local exigen sesión de administrador;
  - el decodificador FT8 y el puente SDR++ exigen tener el control de la radio;
  - el PTT se suelta si se retira el permiso de TX o la banda durante una transmisión;
  - el PTT se suelta fuera de proceso cuando un agente de radio cae;
  - FoxSDR no arranca dos veces;
  - los decodificadores de WSJT-X ya no se buscan en un directorio fijo;
  - solo se admite una importación ADIF por operador a la vez.

### Cambiado

- El agente de estación en Rust queda aparcado fuera de la v1 (rama `archive/rust-agent-wip`, tarea INT-10 del registro).

### Pendiente antes de publicar

- Banco físico con TX en carga ficticia y con el propietario presente: FTX-1, (tr)uSDX, QMX+ y MD-9600.
- FT8, FT4 y FT2 con audio real, y emparejamiento y prueba de la app Android en un teléfono.
- Tor, Mumble y SonarQube con un servidor configurado.

## [2026-12-07]

### Añadido

- **Apuntar una parábola a QO-100 / satélite geoestacionario** (PR 25). Calcula azimut, elevación y giro del LNB (skew) sin red.
  Está en Satélites (Android, con dibujo) y en «Herramientas de radio» (escritorio). La longitud del satélite se puede editar.
  Incluye textos en es, en, fr, de e it y la sección en `docs/ANTENAS-SATELITE.md`.
  Pruebas: `tests/geo-pointing.test.cjs`, `GeoPointingTest.kt`.
- **Respaldo completo de la RT-950 Pro (Ferrite) desde Web Install** (PR 18). Copia de datos de solo lectura, lector ya cargado, copia completa y reinstalación de Ferrite.
  Hay también una herramienta de línea de órdenes. Guía: `docs/ferrite/RESPALDO-COMPLETO.md`.
  La copia de datos de solo lectura pasó en una radio real (RT-950 Pro, Ferrite 0.9.10 TX, 2026-12-06); consta en `docs/ferrite/RESPALDO-COMPLETO.md`, sección «Prueba en radio real», línea 82.
  No incluye la calibración. La opción «copia completa» y «reinstalar Ferrite» **escriben el firmware del MCU**.
- **Matriz de conexión remota por radio** y **matriz de aceptación de la primera versión** (PR 14):
  `docs/MATRIZ-CONEXION-REMOTA.md` y `docs/VALIDACION-PRIMERA-VERSION.md`. La evidencia de la matriz es de simulador Hamlib, no de radios reales.
- **Informe de QA de Android del 2026-12-06** (PR 23): `docs/QA-ANDROID-2026-12-06.md`, probado en un Samsung SM-G780G con Android 13 y RadiCodex 1.6.0.
- **Inventario del proyecto, registro de tareas y matriz de compatibilidad de radios** (PR 26):
  `docs/estado/INVENTARIO-2026-12-07.md`, `docs/estado/REGISTRO-TAREAS.md`, `docs/COMPATIBILIDAD-RADIOS.md`.

- **Arreglo de las pruebas de extremo a extremo en Windows y páginas de ayuda de satélite regeneradas** (PR 27): `tests/helpers/remote-v2-client-process.cjs` y las cinco `ayuda-antenas-satelite*.html` con la sección de QO-100.

### Cambiado

- El S-metro remoto se muestra en unidades S (S9, S9+dB) en lugar de «dB (S9)» (PR 14, `remote-meters.cjs`).
- Los APK de depuración de Android se nombran con el `versionName` real (PR 14, CI y `scripts/build-android.ps1`).
- La comprobación automática de actualizaciones de Android queda desactivada hasta que el usuario la active (PR 23).

### Corregido

- Plantillas de canales: los aeropuertos que solo estaban ligados a un aeropuerto se vuelven a asociar cuando un país gana una plantilla de repetidor (PR 14).
- Android: el idioma del sistema respeta la lista de idiomas del sistema (por ejemplo es-ES, en-US) (PR 23).
- Android: los diagnósticos anónimos ya no fallan al arrancar con versiones con sufijo como `1.7.0-beta` (PR 23).
- Android: las búsquedas BLE (RT-950, RT-S10, chat APRS, Ferrite Link) muestran «no se encontró radio» o «búsqueda terminada» al agotar el tiempo (PR 23).
- Android: errores de claves de confianza de Ferrite traducidos y tildes que faltaban en español (PR 23).
- Android: nombres de países de plantillas traducidos (PR 23).

### Pendiente o no verificado

- Los resultados de Android y de simulador no sustituyen una prueba con radio real, salvo la copia de datos de la RT-950 Pro citada arriba.
- Las decisiones del propietario (puerto 8080, mDNS, Docker, modo heredado, QO-100) siguen pendientes (paquete DOC-06 de `docs/estado/REGISTRO-TAREAS.md`).

## [2026-12-06 / 2026-12-07] Fase 1 del acceso remoto multioperador

Fusiones de los PR 15 a 24 (rama de integración `feat/multiop-phase1`, PR 16). Diseño: `docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md`.
La fase 1 es **solo recepción**: el modo nuevo (v2) no transmite.

### Añadido

- Identidades de operadores y clientes, con un almacén de accesos y registro de auditoría.
- Clave estable del agente y certificado TLS con huella.
- Varios clientes por operador; invitación con número de confirmación, retos de inicio de sesión de un solo uso y sesiones de 10 minutos.
- Modo v2 en LAN con puerta de TX cerrada por defecto.
- Panel de administración en el propio PC (solo loopback, con PIN).
- Cliente de escritorio que guarda la clave con DPAPI o con permisos 0600.
- Clave en Android Keystore (sin probar en teléfono real).
- Pruebas de extremo a extremo y 16 pruebas de mutación (`docs/superpowers/2026-11-30-traspaso-fase-1.md:249`).
- Ayuda del modo v2 en cinco idiomas.
- Liberación del PTT al terminar el cliente (revocación, caducidad, cambio de red, cierre).

### Pendiente

- Fases 2a (autorizaciones de 2 s, permiso de TX), 2b, 3 y 4 (Tor): no implementadas. Ver `docs/seguridad/VIGILANTE.md` y `docs/seguridad/AMENAZAS.md`.
