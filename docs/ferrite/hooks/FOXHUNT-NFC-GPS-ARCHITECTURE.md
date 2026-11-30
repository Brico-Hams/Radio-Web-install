# Caza del zorro: Ferrite, RadiCodex, NFC y partida web

## Objetivo

El radio ejecuta un modo FoxHunt de solo recepción para ayudar al participante a localizar las señales de las balizas. RadiCodex, en el teléfono Android, lee la etiqueta NFC instalada en cada baliza, asocia la lectura con la posición GPS y la partida, y sincroniza el registro con el servidor web de BricoHams.

El RT-950 Pro no sería el lector NFC. RadiCodex puede leer la etiqueta con el NFC del teléfono; además, el proyecto BricoHams `Fox_Hunt_Beacon` ya contempla lectores RC522 conectados a nodos ESP32. El GPS del jugador procede del teléfono. Ferrite aporta la búsqueda RF, el indicador de señal y, si el enlace Ferrite lo permite, datos de estado de la radio.

## Referencia de interfaz y comportamiento

Como referencia funcional se revisó el firmware personalizado para UV-K1/UV-K5 V3:

- Repositorio: <https://github.com/reald/uv-k1-k5v3-firmware-custom/releases>
- Documentación Fox Hunt: <https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/Fox-Hunt>
- Documentación Fox Hunt / Beacon: <https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/Fox-Hunt-and-Beacon>

La documentación actual describe FoxHunt como herramienta de recepción: señal en dBm y S-meter, pico, mínimo, tendencia, historial de señal, pitido tipo Geiger y ajustes de atenuación. Las instrucciones recomiendan variar la atenuación al acercarse y comparar niveles manteniendo el mismo ajuste. El proyecto también distingue FoxHunt de Beacon, que sí transmite. Para BricoHams se propone inicialmente solo FoxHunt; no se debe añadir una función transmisora de baliza a este flujo.

La referencia corre sobre UV-K1/UV-K5 V3 y otro chip/controlador. Sus pasos ATT/BYP y su código no se pueden trasladar directamente al RT-950 Pro.

## Proyecto BricoHams Fox_Hunt_Beacon

Repositorio: <https://github.com/Brico-Hams/Fox_Hunt_Beacon>.

Es el proyecto de balizas ESP32, no el firmware Ferrite ni RadiCodex. Ya incluye una ruta de competición con:

- Lector RC522 en el nodo ESP32 y lista local de UIDs permitidos.
- Nodo esclavo que genera un evento NFC con UID y `participant_name`.
- Reenvío LoRa al nodo maestro, con ACK/reintentos y supresión temporal de duplicados.
- Publicación MQTT del maestro en `<mqttTopic>/validated`; el evento incluye `player`, `tag`, `status`, `device`, `fox` y `timestamp`.
- Cola persistente en Preferences para reintentar publicaciones MQTT desde el maestro.

Límites actuales relevantes: `timestamp` es `millis()`/tiempo desde el arranque, no fecha UTC; la sincronización LoRa también distribuye uptime, y este flujo no incorpora GPS. El UID NFC puede copiarse; los paquetes LoRa no tienen cifrado ni autenticación, y MQTT se documenta sobre TCP sin TLS. La telemetría sirve para registrar una partida, pero no es prueba criptográfica ni un registro GPS verificado. La cola del tramo LoRa del esclavo es volátil y el evento puede perderse si se agotan los reintentos.

### Dos ubicaciones posibles para leer NFC

El firmware actual lee UIDs con el RC522 de cada nodo. El objetivo de RadiCodex descrito aquí permite que sea el teléfono quien lea una etiqueta colocada en la baliza. Son flujos distintos:

| Flujo | Lector NFC | Evento disponible | Uso |
| --- | --- | --- | --- |
| `Fox_Hunt_Beacon` actual | RC522 del nodo ESP32 | UID, participante configurado, nodo/fox y uptime local | Validación en un punto fijo, reenvío LoRa → MQTT |
| RadiCodex deseado | NFC del teléfono | Baliza/partida, GPS del jugador, precisión GPS y hora UTC del móvil | Check-in desde la app y registro en servidor |

No asumir que el UID de participante del flujo RC522 identifica la etiqueta de baliza que lee el teléfono. Si se usan ambos métodos en una partida, el backend debe correlacionarlos y deduplicar la puntuación.

### Integración con el servidor de partida

La ruta más directa para aprovechar el proyecto actual es que el backend consuma MQTT desde un puente autenticado, no que RadiCodex lleve credenciales del broker. Ese consumidor valida el nodo/evento y normaliza `fox` como baliza de la partida. RadiCodex manda por HTTPS el check-in complementario con GPS, precisión, hora UTC e identificadores de partida/baliza. El servidor une los flujos conforme a las reglas de competición.

Si el flujo principal es que el jugador lea la etiqueta NFC de la baliza desde el móvil, el RC522 queda como opción de control en nodos fijos. El manifiesto descargado por RadiCodex debe excluir coordenadas secretas de las balizas.

## Estado verificado en Ferrite / RT-950 Pro

En el checkout local `firmware-reference/Radtel-RT950-Ferrite` (revisión `b4d4979`):

- El driver BK4829 lee RSSI y lo convierte a dBm; Ferrite ya dibuja medidores, bandas S y niveles de señal.
- Existe una pantalla de *band scope* con barrido, selección del pico y escucha del marcador o de la señal más fuerte.
- El firmware escribe los umbrales SQL de RSSI/ruido. SQL decide cuándo abre el audio; bajarlo o usar monitor ayuda a oír señales débiles, pero no reduce la ganancia RF ni evita que una lectura RSSI fuerte llegue al tope.
- El camino de recepción del BK4829 usa valores de inicialización/ganancia existentes; no se encontró una interfaz Ferrite de usuario para seleccionar los pasos de atenuación ATT 0/6/15/27 o BYP de la referencia Quansheng.
- El driver SI4732 sí expone AGC para el receptor HF/FM broadcast, pero eso no demuestra que controle la ganancia del receptor VHF/UHF BK4829 que se usaría para la caza.

Por tanto, hay dos niveles de implementación:

1. **FoxHunt básico viable con las capacidades actuales:** frecuencia fijada, lectura RSSI, pico/mínimo, tendencia/historial, audio normal/silencio/pitido proporcional y apertura de SQL/monitor mientras la pantalla está activa. Al salir, restaurar exactamente el SQL y estado previos.
2. **Control de ganancia/atenuación:** investigar el BK4829 y el circuito real del RT-950 Pro. Si se confirma una ganancia RF/IF controlable y estable, añadir pasos calibrados y esperar estabilización de RSSI antes de reiniciar pico/mínimo. Si el equipo no ofrece ese control por software, usar un atenuador externo con antena direccional para la aproximación final. No presentar cambios de escala RSSI por software como atenuación RF.

La escala de dBm de Ferrite debe tratarse como lectura comparativa hasta validar calibración, linealidad y saturación en banco. SQL y atenuación son parámetros distintos y deben aparecer con nombres separados en la interfaz.

## Flujo de la partida

1. **Preparar en servidor:** el organizador crea partida, equipos, balizas, frecuencia/modo y reglas. Si los jugadores no deben verla, la ubicación objetivo queda solo en backend.
2. **Sincronizar:** RadiCodex descarga el manifiesto de partida y las etiquetas/balizas habilitadas. Los nodos `Fox_Hunt_Beacon` conservan su configuración RC522/LoRa/MQTT según el montaje actual.
3. **Buscar por RF:** el operador usa el RT-950 Pro en modo FoxHunt, identifica/afina la señal y encuentra el punto de control.
4. **Registrar el control:** se escanea la etiqueta de baliza desde RadiCodex o se lee el UID de participante mediante el RC522 del nodo. Si se emplean ambos, el backend correlaciona los eventos sin duplicar puntuación.
5. **Registrar GPS:** RadiCodex guarda posición del teléfono, precisión, hora UTC, equipo, partida, baliza y secuencia local. Las reglas definen el umbral de precisión.
6. **Sincronizar resultado:** RadiCodex envía check-ins al backend por HTTPS. El backend también consume MQTT del maestro si se usa el flujo RC522. La app mantiene cola offline cifrada y muestra pendiente, aceptado o rechazado.

El UID físico NFC no debe usarse como credencial secreta. Para una partida recreativa, un token aleatorio NDEF validado por servidor puede identificar la baliza; si hace falta resistencia a copia/clonación, se requiere una etiqueta con autenticación criptográfica y desafío-respuesta.

## Modelo mínimo de datos

```text
FoxHuntManifest
  gameId, manifestVersion, validFrom, validUntil
  visibleBeacon[]: beaconId, nfcToken, publicLabel, frequencyHz, mode, active

FoxHuntCheckIn
  eventId, source, gameId, manifestVersion, beaconId, teamId, userId
  tagToken, nodeId?, foxId?, scannedAtUtc, latitude, longitude, horizontalAccuracyM
  radioProfile, radioFrequencyHz?, radioRssiDbm?, clientSequence
```

For `source=rc522_node`, preserve the node's raw uptime separately as `nodeUptimeMs`; never map it to `scannedAtUtc`. For `source=phone`, use the phone's UTC wall clock and retain GPS accuracy. The backend may use its own receive time as an additional audit field.

`radioRssiDbm` y `radioFrequencyHz` son datos opcionales: solo se adjuntan si RadiCodex puede leerlos fiablemente por un enlace soportado. La lectura NFC y el GPS del teléfono no dependen de Ferrite BLE.

## Contrato pendiente del servidor

No se encontró en los repositorios revisados la API del servidor web de partidas de BricoHams. Antes de implementar llamadas HTTP hay que localizar su backend y acordar, como mínimo:

- autenticación de jugador/equipo;
- descarga/versionado del manifiesto de partida;
- validación de token y estado de baliza;
- endpoint de registro idempotente de control NFC/GPS;
- reglas de precisión GPS, ventana horaria y duplicados;
- política de retención y acceso a posiciones personales.

No asumir rutas, nombres de campos ni credenciales hasta inspeccionar el backend real. La aplicación debe funcionar con cola offline y no marcar como validado un control hasta recibir aceptación del servidor.

## Plan de integración

1. Añadir `FoxHuntScreen` a Ferrite reutilizando RSSI/medidor; asegurar recepción-only, sin PTT ni cambios implícitos de TX.
2. Implementar monitor/SQL temporal y restauración al salir; añadir RSSI actual/pico/mínimo/tendencia e indicación audible.
3. Medir el RT-950 Pro para determinar saturación, repetibilidad y si existe control real de ganancia BK4829. Solo entonces decidir pasos ATT/AGC.
4. Elegir el flujo NFC de cada partida: teléfono lee etiqueta de baliza, RC522 lee etiqueta del participante, o ambos con deduplicación backend.
5. Sincronizar catálogo de partida/balizas en RadiCodex y añadir check-in NFC/GPS con cola offline.
6. Integrar MQTT del maestro `Fox_Hunt_Beacon` mediante consumidor autenticado; completar UTC/GPS desde RadiCodex, porque el payload MQTT actual no los aporta.
7. Mantener correlación explícita entre `gameId`, `beaconId`, `foxId`, `nodeId` y token NFC; no acoplarlos al canal de radio.
8. Tratar BLE Ferrite como mejora opcional: seleccionar frecuencia o leer RSSI solo si el protocolo y la versión instalada lo soportan; la partida debe funcionar sin la radio conectada.

## Límites y licencias

El firmware Ferrite local está bajo PolyForm Noncommercial 1.0.0. El firmware UV-K1/UV-K5 V3 citado usa una plataforma y un chip diferentes; reutilizar conceptos de interfaz es distinto de copiar código. Antes de portar código hay que comprobar la licencia del repositorio y respetar sus avisos. Una distribución modificada de Ferrite debe usar otra identidad de producto y mantener los avisos de licencia de Ferrite.
