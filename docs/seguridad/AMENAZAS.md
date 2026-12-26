# Modelo de amenazas del sistema actual (2026-12-07)

Estado: documento de revisión (paquete DOC-04 de `docs/estado/REGISTRO-TAREAS.md`).
Cubre el acceso remoto a la estación (agente Node) tal como está en `main`.
Las citas son `archivo:línea` o un fichero de prueba. Si no hay evidencia: «sin evidencia».
Documento hermano: `docs/seguridad/VIGILANTE.md` (corte de PTT).
Fuentes: diseño `docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md` (en adelante «diseño»),
traspaso `docs/superpowers/2026-11-30-traspaso-fase-1.md`, `docs/estado/INVENTARIO-2026-12-07.md`.

## 1. TX por Tor: excluida por diseño

Citas literales del diseño:

- Línea 28: «**Fuera de alcance:** transmitir por Tor, grabar audio, reservas periódicas, pagos…».
- Línea 265: «**Con Tor no se puede transmitir.** El agente rechaza toda TX que llegue por Tor, aunque la TX esté activada y el operador tenga permiso. Usa una entrada interna exclusiva para Tor y no se fía de lo que indique el cliente.»
- Línea 330 (fase 4): «**Se rechaza toda TX por Tor**, incluso si otros controles fallan».
- Línea 382: «La TX por Tor sigue bloqueada.»

Estado en código: **no hay código de Tor** (fase 4 no iniciada). `ferrite-remote-net.js` tiene una opción SOCKS5 para `.onion` en otra pila, sin relación con el agente (sin prueba propia en este documento).
Antes de integrar Tor hay que medirlo con un tono, sin radio (diseño línea 277).

## 2. Activos

| Activo | Dónde está | Evidencia |
|---|---|---|
| Transmisor y PTT de la radio | agente + rigctld | `remote-agent.cjs` (ver VIGILANTE) |
| Claves de identidad del agente (TLS, P-256) | `remote-agent-identity.pem`, carpeta 0700, fichero 0600 | `remote-tls.cjs:150` (`STABLE_FILE_NAME`), `:172-189` (`ensureStable`), `:185` (`mkdirSync` 0700) |
| Almacén de accesos (operadores, clientes, permisos, auditoría) | `remote-access.cjs`, escritura atómica 0600 | `remote-files.cjs:19`, `remote-access.cjs:226` |
| Clave privada del cliente | DPAPI en Windows; PEM 0600 en carpeta 0700 en otros; Android Keystore | `remote-client-keys.cjs:3`, `:24-47`, `:60-70`; `RemoteShackActivity.kt` (Keystore, no probado en teléfono real) |
| PIN del administrador | scrypt N=2^17 | `remote-admin.cjs:15` |
| Token y secreto de relé (modo heredado) | fichero de configuración 0600 | `tests/remote-station.test.cjs:261` |
| Datos de operadores (indicativo, nombre) | almacén de accesos | `tests/remote-access.test.cjs:416` |
| Audio de recepción | flujo WebSocket | `remote-agent.cjs:2417` |

## 3. Actores

| Actor | Qué puede intentar |
|---|---|
| Propietario/administrador | Configura; es de confianza |
| Operador con cliente enrolado | Escuchar; en el futuro controlar (hoy sin TX) |
| Invitado (modo heredado) | Token revocable con permisos por radio |
| Intruso en la LAN | Escanear puertos, adivinar invitaciones, repetir mensajes |
| Proceso local malicioso | Abrir 127.0.0.1, leer ficheros |
| Atacante remoto por relé | Solo en modo heredado |
| Cliente robado o revocado | Seguir usando una sesión |
| Atacante vía navegador | CSRF, DNS rebinding contra el servidor local |

## 4. Fronteras de confianza

| Frontera | Situación hoy | Evidencia |
|---|---|---|
| Loopback (127.0.0.1) | Radio (rigctld/rotctld), panel de admin, servidor local y proxy del cliente | `remote-station.cjs:303`, `:310`; `remote-admin.cjs:382`; `server.cjs:401`; `remote-client.cjs:412` |
| LAN | Modo v2: solo la subred RFC1918 elegida, con TLS | `remote-lan.cjs:38`; `remote-agent.cjs:2258` |
| Relé remoto | Solo modo heredado; v2 lo rechaza | `remote-agent.cjs:210` (`checkV2Network`), `:2521` (`connectRelay`) |
| Tor | **Planificado (fase 4); sin código** | diseño líneas 262-268 |

## 5. Puntos de entrada

| Puerto | Bind | Qué es | Evidencia |
|---|---|---|---|
| 4532 | 127.0.0.1 | rigctld | `remote-station.cjs:15`, `:303` |
| 4533 | 127.0.0.1 | rotctld | `remote-station.cjs:16`, `:310` |
| 8788 (por defecto) | Heredado: `--listen`, por defecto 127.0.0.1; **`--listen 0.0.0.0` escucha en todas las interfaces**. Con `listen=lan` en el supervisor, 0.0.0.0 con TLS. v2: la dirección LAN de la interfaz elegida | `remote-agent.cjs:2657`, parseArgs `:2757` (`--listen` `:2762`), `:2889`, `:2906`; `remote-station.cjs:511`, `:500` |
| 8073 | **0.0.0.0**, HTTPS, PIN de un solo uso; se cierra tras guardar | `remote-station.cjs:18`, `:859` |
| 8787 | 127.0.0.1 | servidor web local | `server.cjs:401`; puerto según inventario |
| Puerto admin | 127.0.0.1; comprueba Host, Origin y remoteAddress; rechaza 4532/4533 | `remote-admin.cjs:343`, `:151`, `:149`, `:382` |
| Proxy del cliente | 127.0.0.1; solo rutas del agente | `remote-client.cjs:412`, `:34-39` |

Reglas de v2 (`checkV2Network`, `remote-agent.cjs:~210`): rechaza relé, `--no-tls`, `listenLive` y un `host` distinto de la dirección LAN. Prueba: `tests/remote-agent-v2.test.cjs:226`, `:251`.
`selectLan` rechaza 100.64/10, /31 y /32 (`remote-lan.cjs`; `tests/remote-lan.test.cjs:64`).

## 6. Autenticación y claves

| Tema | Detalle | Evidencia |
|---|---|---|
| Invitación | 5 min, un solo uso, 5 fallos la anulan, máx. 20 vivas y 100 en total | `remote-auth.cjs:7`, `:13`, `:14`, `:16`; `tests/remote-auth.test.cjs:323`, `:558`, `:777` |
| Confirmación | Número que confirma el administrador | `tests/remote-auth.test.cjs:208` |
| Reto de inicio de sesión | 30 s, un solo uso, firmado sobre cliente, agente y clave pública; máx. 3 | `remote-auth.cjs:10`, `:17`; `tests/remote-auth.test.cjs:821`, `:848`, `:860` |
| Sesión | 10 min, máx. 4 por cliente, solo en memoria; se guarda el SHA-256 | `remote-auth.cjs:11`, `:18`; `tests/remote-auth.test.cjs:921`, `:1003`, `:1034`, `:1050` |
| Comparación | `timingSafeEqual` y valores señuelo | `remote-auth.cjs:70`, `:134` |
| Clave de cliente | Solo P-256 SPKI | `remote-access.cjs:19-21`; `tests/remote-access.test.cjs:160` |
| Certificado del agente | Clave estable; renovación 30 días antes; TLS ≥ 1.2 en v2 | `remote-tls.cjs:12`, `:172-189` (`ensureStable`); `tests/remote-tls.test.cjs:67` |
| Modo heredado | Token ≥ 32 caracteres, `timingSafeEqual`; invitados | `remote-agent.cjs:312` (`tokenMatches`) |
| Cliente de escritorio | No entrega la clave al navegador; comprueba Host y Origin | `tests/remote-client.test.cjs:308`, `:339` |

Límites conocidos: DPAPI solo se prueba en el trabajo de CI `client-keys-windows` (no ejecutado en local); `spawnSync` de DPAPI puede bloquear hasta 30 s (T7-6); la clave Android no se probó en teléfono real.

## 7. Protección contra repetición

- Cada reto vale una vez, para su cliente, agente y clave (`tests/remote-auth.test.cjs:821`, `:832`).
- Un cuarto reto sustituye al más antiguo (`:860`).
- Los retos caducados se barren cada 1 s (`remote-auth.cjs:12`, `:215`; `tests/remote-auth.test.cjs:869`).
- El reloj es monótono, independiente del del almacén (`tests/remote-auth.test.cjs:1303`).
- Vectores fijos: `tests/fixtures/remote-auth-v2.json`; extremo a extremo: `tests/remote-v2-e2e.test.cjs`.
- Pulsaciones de PTT: una pulsación tardía se rechaza (`remote-agent.cjs:1800-1806`).

## 8. Límites de tasa

| Límite | Valor | Evidencia |
|---|---|---|
| Peticiones por dirección | 30/min, máx. 1024 direcciones | `remote-lan.cjs:58`; `tests/remote-lan.test.cjs:86-110` |
| Conexiones | 256 total, 64 por dirección | `remote-lan.cjs:81`; `tests/remote-lan.test.cjs:127-151` |
| Subred comprobada antes de TLS | sí | `tests/remote-agent-v2.test.cjs:295` |
| Órdenes por cliente | 20/s (paradas exentas) | `remote-agent.cjs:50` |
| Fallos de PIN de admin | 5 fallos, bloqueo de 15 min, sesión 10 min, máx. 4 | `remote-admin.cjs:114`; `tests/remote-admin.test.cjs:90` |
| Flujos v2 | 4 por cliente, 2 de audio por cliente, 32 en total | `remote-agent.cjs` constantes `V2_*` (sin línea verificada) |
| Cuerpo de petición | 4096 bytes (v2), 16 KB (admin) | `remote-agent.cjs` `BODY_LIMIT`; `remote-admin.cjs` `MAX_BODY` |
| Límites del almacén | 32 estaciones, 32 radios, 500 operadores, 1000 clientes, 10 000 entradas de auditoría | `remote-access.cjs:15`; `tests/remote-access.test.cjs:504` |

## 9. Registro y secretos

- Las claves, parámetros de URL y cabeceras de protocolo no van a los registros (regla F12 del traspaso).
- Errores inesperados dan respuesta genérica y no llegan al registro (`tests/remote-agent-v2.test.cjs:674`).
- Los errores y la auditoría no contienen secretos (`tests/remote-auth.test.cjs:1368`).
- Las copias de seguridad no llevan PIN, clave privada ni secreto de relé (`tests/remote-access-backup.test.cjs:98`).
- `tests/remote-v2-e2e.test.cjs` busca secretos en la salida.
- Los datos de REMER no van a Git ni a registros (regla del traspaso).
- `/api/events` acepta `token` en la URL (EventSource no puede poner cabeceras). Riesgo residual F4 (`remote-agent.cjs:1493-1497`; `tests/remote-agent-v2.test.cjs:407`).
- Auditoría: 12 meses por defecto (`tests/remote-access.test.cjs:481`), pero con tope de 10 000 entradas (`:504`). Pueden chocar.
- `remote-log` no tiene prueba propia (sin evidencia).

## 10. Puertas de solo recepción (RX)

| Puerta | Evidencia | Prueba |
|---|---|---|
| `txGate` de v2 devuelve `TX_UNAVAILABLE` por defecto | `remote-agent.cjs:446` | `tests/remote-agent-v2.test.cjs:739` |
| La puerta se vuelve a comprobar antes de cada escritura | `remote-agent.cjs:947`, `:963-985` | `tests/remote-agent-v2.test.cjs:753` |
| El audio de TX se rechaza siempre en v2 | `remote-agent.cjs:~2390` | sin evidencia de prueba directa |
| `txEnabled` solo sale del fichero local o de `--allow-tx` | `remote-agent.cjs:229`, `:990-995` | `tests/remote-agent-v2.test.cjs:739` |
| Los permisos `transmit`, `reserve`, `maxPowerW` se rechazan en el panel de admin | `remote-admin.cjs:273-275` | `tests/remote-admin.test.cjs:213` |
| `txInhibit`: rangos; frecuencia, modo o split desconocidos cierran | `remote-txsafety.cjs` | `tests/remote-txsafety.test.cjs:235`, `:262` |
| Activar v2 apaga la TX | `tests/remote-access-backup.test.cjs:60`, `tests/remote-admin.test.cjs:303` | ídem |

## 11. Modo heredado: escucha en 0.0.0.0 y TX

- Es el modo **por defecto** (v2 es opcional; hay que activarlo).
- Con `--listen 0.0.0.0` escucha en todas las interfaces (`remote-agent.cjs:2889`, `:2906`). `--no-tls` solo imprime un aviso (`:2893`).
- Con `txEnabled` en la configuración o `--allow-tx` puede transmitir (`:229`, `:2772`, `:2867`). En ese modo la puerta de TX está abierta (devuelve `null`).
- Admite relé, invitados y `listenLive`. Todo eso lo rechaza v2.
- `POST /api/rotor` en modo heredado no comprueba permisos de invitado (traspaso, «Modo actual»; paquete RAD-08).
- No existe una compilación solo-RX. La decisión sobre este modo está en el paquete SEG-06 ([propuesta](MODO-HEREDADO.md), sin decidir).

## 12. Tabla de amenazas

| Amenaza | Mitigación en código | Prueba | Riesgo residual | Paquete |
|---|---|---|---|---|
| Intruso en la LAN adivina una invitación | 5 fallos la anulan; 20 vivas; límite 30/min | `tests/remote-auth.test.cjs:323`, `:777`; `tests/remote-lan.test.cjs:86` | Ataque lento distribuido: sin evidencia | SEG-04 |
| Repetición de mensajes de inicio de sesión | Retos de un solo uso, 30 s | `tests/remote-auth.test.cjs:821`, `:848` | Canal sin TLS en modo heredado | SEG-04 |
| Enumeración de invitaciones o clientes por respuestas o tiempo | Señuelos y mismo error | `tests/remote-auth.test.cjs:421`, `:442`, `:488` | Canal de tiempo no medido | SEG-04 |
| Robo de la clave del cliente | DPAPI / 0600 / Keystore | `tests/remote-client-keys.test.cjs:41`, `:55`, `:76` | DPAPI no probado en local; T7-6 | WEB-01 |
| Sesión robada | 10 min, solo memoria, revocación inmediata | `tests/remote-auth.test.cjs:921`; `tests/remote-v2-e2e.test.cjs:88` | Token en URL de eventos (F4) | SEG-04 |
| Cliente revocado sigue transmitiendo | `endClient` corta PTT primero | `tests/remote-agent-v2-keying-review.test.cjs:76`; `tests/remote-agent-v2-review.test.cjs:41` | La TX está cerrada en v2 | SEG-02 |
| Pérdida de enlace con PTT activo | Vigilante de 1 s | `tests/remote-agent.test.cjs:178` | Sin corte físico independiente | SEG-02 |
| TX no autorizada por v2 | Puerta cerrada y revisada en cada escritura | `tests/remote-agent-v2.test.cjs:739`, `:753`; `tests/remote-v2-txgate-open.test.cjs`; `tests/remote-2a-e2e.test.cjs` | Fase 2a hecha solo con equipos simulados; el permiso de TX sigue cerrado en producción | SEG-01 |
| TX por Tor | Excluida por diseño; no hay código de Tor | sin evidencia (no hay código que probar) | Fase 4 futura | SEG-05 |
| Escucha en 0.0.0.0 sin TLS (modo heredado) | Solo aviso | sin evidencia de prueba del aviso | Exposición en LAN; con `--allow-tx` puede transmitir | SEG-06 |
| Rotor sin permisos de invitado (heredado) | Ninguna comprobación | sin evidencia | Invitado puede mover el rotor | RAD-08 |
| DNS rebinding o CSRF contra panel local | Host, Origin y remoteAddress; cookie SameSite=Strict y clave CSRF | `tests/remote-admin.test.cjs:57`, `:104`; `tests/remote-client.test.cjs:339` | PIN inicial creable por cualquier proceso local (H7) | SEG-04 |
| Fuerza bruta del PIN de admin | scrypt, bloqueo 15 min tras 5 | `tests/remote-admin.test.cjs:90`, `:260` | — | SEG-04 |
| Asistente de configuración en 0.0.0.0:8073 | HTTPS, PIN de un solo uso, 5 fallos | `tests/remote-station.test.cjs:273` | Visible en toda la LAN mientras está abierto | SEG-04 |
| Denegación de servicio por conexiones | Guardia de conexiones, límite por dirección | `tests/remote-lan.test.cjs:127`, `:137` | Sin medición de carga | SEG-04 |
| Secretos en registros | Reglas F12, errores genéricos | `tests/remote-agent-v2.test.cjs:674`; `tests/remote-v2-e2e.test.cjs` | Sin escáner de secretos en CI; `remote-log` sin prueba | SEG-07 |
| Corrupción del almacén por corte de luz | Escritura atómica | `tests/remote-v2-e2e.test.cjs:304` | Sin fsync de carpeta en Windows (R12) | SEG-04 |
| Dos agentes con la misma configuración | `remote-agent.lock` | `tests/remote-access-backup.test.cjs:268` | Solo detecta agentes v2 (H8) | AG-03 |
| rigctld colgado con TX | `checkHung`, reinicio por el supervisor | `tests/remote-tx.test.cjs:337`, `:797` | Puerto fijo, no libre | SEG-02 |
| Cambio de LAN con v2 activo | `checkLan` libera y cierra | `tests/remote-agent-v2.test.cjs:342` | — | SEG-04 |
| Descubrimiento (mDNS) | No existe | sin evidencia | Decisión del propietario | AG-06, DOC-06 |

## 13. Lagunas

- Pruebas de Android y de DPAPI no ejecutadas en esta revisión.
- Revisión del 2026-12-24: cerrados H7, H8, T7-5, T7-6, T8-1, T8-2 y B1.
- Canal de tiempo medido el 2026-12-24 en `openSession` (400 intentos por caso): 0,640 ms de mediana para un cliente real con firma falsa y 0,646 ms para uno inexistente. No distingue los dos casos.
- Todas las pruebas citadas se leyeron, no se ejecutaron en esta revisión.

## 14. Entradas nuevas de la 0.13.1 (2026-12-26)

- **Cluster DX.** Conexión TCP saliente sin cifrar al servidor que elige el titular. Solo se envía el indicativo, y después de que salude el servidor. No se admite este mismo equipo, ni por nombre ni por dirección. Líneas de 512 caracteres y 200 avisos como máximo; se muestran como texto. Un servidor falso puede enseñar avisos falsos, pero no manejar la radio. Pruebas: `tests/remote-dx-service.test.cjs`, `tests/remote-dxcluster.test.cjs`.
- **SPLIT, SAT y VFO B.** Los límites se aplican a la frecuencia de emisión; si no se conoce, no se transmite. Prueba: `tests/remote-split.test.cjs`.
- **Mapa y mensajes digitales.** Solo escriben en la pantalla. No hay respuesta ni repetición automática. Pruebas: `tests/remote-ftx-qso.test.cjs`, `tests/remote-ftx.test.cjs`.
- **Mapa del rotor.** Tocar el mapa solo rellena el rumbo. El rotor se mueve con su botón y sus permisos.
- **Canales y memorias.** Se quedan en el navegador, por radio. En un navegador compartido los ven todos sus usuarios.

Estado de los controles y riesgos pendientes: [Controles técnicos de ISO/IEC 27001](../CONTROLES-ISO27001.md).
