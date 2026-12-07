# Evaluación: núcleo TypeScript del otro equipo (fase 2a, Tor y QR)

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

**Fecha:** 2026-12-07. **Origen:** `H:\Git\radicodex-core` (copia de solo lectura; no se ejecutó nada de H:\).
**Método:** revisión independiente con GitHub Copilot CLI, supervisada y contrastada por Claude contra el diseño
[`2026-11-30-estacion-remota-multioperador-design.md`](../../superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md).
Las líneas marcadas con ≈ son aproximadas. Nadie ejecutó las pruebas de este proyecto.

## Implementa realmente

| Feature | Estado | Evidencia |
|---|---|---|
| Lease de control por radio | **parcial** | `remote-agent.ts:178-181` (30 s por defecto, rango 100 ms–300 s); `:1352-1363` (renovación solo por POST `heartbeat`, sin renovación automática). El diseño pide 2 s renovados cada 500 ms. |
| Autorización renovada cada 500 ms | **parcial** | `audio-session.ts:342-348` (re-comprueba `authorize` cada 500 ms). Solo comprueba permiso `receive`, no un lease de 2 s. |
| TX por WebSocket con PTT | **real** | `audio-session.ts:440-498`: política, límites, lease, `setPTT(true)` y confirmación con `getPTT()`. |
| Corte PTT por pérdida de keepalive / duración máxima | **real** | `audio-session.ts:485-497` (watchdog de 100–2000 ms, comprobado cada ≤100 ms), `:484` (`maxTransmitMs`), `:241-242` (cierre del WS llama a `closeSession`). |
| PTT-off confirmado | **real** | `audio-session.ts:568-574`: si no confirma, queda en `faults` y bloquea hasta intervención local. |
| `heartbeat-verification.ts` | **stub** | Cabecera `:13` y `:12-14`: "not an active watchdog". Solo constantes y texto; el timeout de 1000 ms no se usa en el watchdog real. |
| Tor onion v3 | **parcial** | `onion.ts:33-52`: solo escribe un `torrc` (`HiddenServicePort 80 127.0.0.1:port`, `SocksPort 0`, `ControlPort 0`). |
| Lanzamiento y control de tor | **ausente** | `main.ts:74` ("writes torrc only"). No hay `spawn`, ni ControlPort, ni gestión del proceso. |
| Client auth X25519 | **ausente** | Cero coincidencias de `client.?auth` / `x25519` en `src`. Solo hay bearer token. |
| Validación de la dirección onion | **real** | `access-store.ts:161-176` (checksum sha3-256); `onion.ts:61-82` (lectura acotada). |
| Emparejamiento por QR | **parcial** | `pairing.ts:19-29` (JSON + PNG); `access-store.ts:357-368` (token de 32 bytes aleatorios, solo se guarda el sha256). |
| Un solo uso / anti-replay del QR | **ausente** | El token es un bearer reutilizable hasta `expiresAt`. No hay marca de "usado" ni nonce. |
| Revocación | **real** | `access-store.ts:380-385` y `remote-agent.ts:656`. |
| Expiración | **real**, sin tope | Se valida el formato (`access-store.ts:113`); el admin elige cualquier fecha futura. |
| Descubrimiento LAN / mDNS | **ausente** | No hay mDNS, bonjour ni ssdp. No hay fuga, pero tampoco descubrimiento. |
| Bind a loopback | **real** | `remote-agent.ts:381` (`listen(port,'127.0.0.1')`); la README y `public-listener-blocker.ts` dicen lo mismo, y el test `remote-agent.test.ts:158` lo cubre. |
| Persistencia del almacén de accesos | **real** | `access-store.ts:256-259` (tmp + rename, modo 0600). |

## Hallazgos

| Severidad | Archivo:línea | Problema |
|---|---|---|
| **BLOCKER** | `audio-session.ts:440-498`, `remote-agent.ts:381`, `onion.ts:42` | El onion reenvía a `127.0.0.1:agentPort`, el mismo listener que atiende el WS de TX. El agente no distingue el transporte. Un operador con `canTransmit` y política de radio activa puede transmitir **a través de Tor**. No encontré ninguna comprobación de origen del transporte, y el diseño lo PROHÍBE. |
| **BLOCKER** | `remote-agent.ts:178-181`, `:1352-1363` | El lease por defecto es de 30 s (hasta 300 s) y se renueva solo por POST. El diseño exige 2 s renovados cada 500 ms. La pérdida de lease durante TX se detecta, pero con una ventana de tolerancia 15 veces mayor que la del diseño. |
| **MAJOR** | `audio-session.ts:104-107` | El `watchdogMs` por TX puede ir de 100 a 2000 ms y `maxTransmitMs` hasta 60 s. Es configurable por radio, pero el diseño no lo acota a un valor fijo. |
| **MAJOR** | `audio-session.ts:342-348` | La renovación de 500 ms solo reautoriza `receive`. La autorización de TX se comprueba en el watchdog (`:491-496`) contra el lease de 30 s, no contra un lease corto. |
| **MAJOR** | `pairing.ts:19-29`, `remote-agent.ts:646-648` | El QR y el JSON `pairingPayload` contienen el token bearer en claro, y la respuesta de la API los devuelve junto con `...descriptor`. El `qrDataUrl` es un PNG en data-URL en memoria. No he comprobado si esa respuesta se loguea. No hay un solo uso, así que quien fotografíe o copie el QR tiene acceso hasta que caduque. |
| **MAJOR** | `access-store.ts:357-368` | El token de emparejamiento y el de sesión son el mismo bearer, y no hay anti-replay ni vinculación al dispositivo. Tampoco hay client auth X25519 de Tor, así que el servicio onion es accesible para cualquiera que conozca la dirección. |
| **MAJOR** | `remote-agent.ts:773-776` | El control de origen compara `Origin` con `Host`, ambos controlados por el atacante. Es vulnerable a DNS-rebinding y no valida un `Host` permitido (el onion lo anula todavía más). Mitiga que se exige bearer token. Las peticiones sin `Origin` pasan. |
| **MAJOR** | `heartbeat-verification.ts:1-100` | Presenta como "verificación de timing de seguridad" un módulo que no ejecuta nada (reconocido en `:13`). La README y los documentos de fase parecen vender más de lo que hay. |
| **MINOR** | `onion.ts:48-52` | Usa `flag:'wx'`, así que no sobrescribe un `torrc` existente (un cambio de puerto no se aplica y no avisa). `torPath` escapa bien las comillas. No vi path traversal. |
| **MINOR** | `audio-session.ts:342-348` | El token de auth del WS viaja en un mensaje JSON y no en cabecera, lo cual es aceptable. Hay timeout de autenticación (`authenticationTimer`). |
| **MINOR** | `README.md` / `docs` | Miles de líneas de documentación de "fases" (`TAREA_2_3_COMPLETADA.md`, `artifacts/phase2-4`) que no se corresponden con el código mínimo revisado. |
| **MINOR** | `remote-agent.ts:1365` | El POST `ptt` está explícitamente denegado ("Remote transmit is not enabled"). El único camino de PTT es el WS gated. |

No vi cripto mal usada ni claves hardcodeadas: `randomBytes(32)`, `timingSafeEqual` sobre sha256 y almacenamiento solo del digest. Tampoco vi `0.0.0.0` (existe un bloqueador), ni deserialización insegura (solo `JSON.parse` validado), ni inyección en el `torrc`.

**Tests.** Existen y afirman comportamiento real, no son stubs:
- `remote-audio.test.ts:164-327` cubre PTT con política, watchdog por pérdida de keepalive, duración máxima, cancelación durante el arranque, fallo de PTT-off, fallo cerrado del driver y rechazo de drivers RX-only.
- `remote-agent.test.ts:217-275` cubre exclusividad, expiración y release de leases, y `:250` cubre que no se pueda sintonizar ni transmitir durante TX.
- `pairing.test.ts:69-130` decodifica el PNG real y comprueba revocación.
- `onion-runtime.test.ts` verifica el `torrc`.

No hay test de que TX se rechace por Tor, de lease de 2 s, de un solo uso del QR ni de client auth, porque nada de eso está implementado.

## Portable a main
- El patrón de `stopTx` (`audio-session.ts:560-596`): `setPTT(false)` + lectura de `getPTT()` para confirmar, y bloqueo del radio (`faults`) hasta intervención local si no confirma.
- La secuencia de arranque de TX (`audio-session.ts:440-498`): lease → política/límites → estado del transmisor verificado → `setPTT(true)` → confirmación. Un `cancelled()` comprobado antes de cada paso hace que la cancelación temprana siempre emita PTT off.
- Watchdog de keepalive + timeout máximo + re-chequeo periódico de autorización durante TX.
- Validación de política (`audio-session.ts:102-132`): exige `hardwareInterlockConfirmed`, bandas, modos y potencia explícitas. Es defensa en profundidad compatible con la protección física del diseño.
- Validación de dirección onion v3 con checksum (`access-store.ts:161-176`) y lectura acotada del `hostname`.
- Almacén de accesos: tmp + rename, modo 0600, tokens solo como digest, límites de tamaño.
- Los tests de `remote-audio` y `remote-agent` como especificación de casos para el equivalente Node/Kotlin.

## Rechazar
- El diseño de TX por el mismo listener que atiende el onion, sin separación de transporte.
- Leases de 30 s renovables solo por POST (frente a 2 s / 500 ms).
- `heartbeat-verification.ts` como "verificación" (es documentación en código sin efecto).
- QR con bearer reutilizable y sin un solo uso, y sin client auth X25519 de Tor.
- El control de origen basado en `Origin == Host`.
- La documentación inflada de fases (README y `docs/`) como evidencia de estado.
- La dependencia de que el operador lance tor a mano (no hay ciclo de vida ni control de tor).

**VERDICT: SOLO-IDEAS**

El código es una base TypeScript fuerte para PTT/TX seguro (confirmación de PTT-off, watchdog, política, tests), pero no implementa lo que reclama en Tor ni en el QR. Tampoco cumple el diseño aprobado: no hay lease de 2 s, TX no está prohibido por Tor y no hay client auth. No se puede portar como código a un stack Node/Kotlin con otra arquitectura (agentes por dispositivo por IPC). Se aprovechan las ideas y los casos de test.

