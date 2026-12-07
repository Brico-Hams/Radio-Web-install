# Evaluación: cliente Android Compose del otro equipo (fase 2a, Tor y QR)

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

**Fecha:** 2026-12-07. **Origen:** `H:\android` (copia de solo lectura; no se ejecutó nada de H:\).
**Método:** revisión independiente con GitHub Copilot CLI, supervisada y contrastada por Claude contra el diseño
[`2026-11-30-estacion-remota-multioperador-design.md`](../../superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md).
Las líneas marcadas con ≈ son aproximadas. Nadie ejecutó las pruebas de este proyecto.

## Implementa realmente

Sin ejecutar nada. No he revisado `QrDecoder`, OTA ni `*.gradle.kts`. Los números de línea de los archivos que solo pude leer completos (sin numerar) son aproximados (≈).

| Feature | Estado | Evidencia |
|---|---|---|
| Lease de control de 2 s renovado cada 500 ms (fase 2a) | **ausente**. Hay un lease REST de otro modelo: expiración de unos 30 s ("agente expira a los 30 s"), latido = 1/3 del tiempo restante, entre 1 y 10 s | `TuningController.kt:98-99,130-140` |
| Latido y keepalive de TX | parcial. `tx-keepalive` cada min(250 ms, watchdog/3), mínimo 25 ms; watchdog 50 ms–600 s controlado por el agente | `PttController.kt:270`, `AudioProtocol.kt` (`MIN/MAX_WATCHDOG_MS`) |
| Corte de PTT al soltar, perder lease, cerrarse el socket, `error`, `tx-stopped` o paso a segundo plano | real, con tests | `PttController.kt:79-160`, `MainActivity.kt:178-200`, `PttControllerTest.kt` |
| TX-off confirmado / RX confirmado antes de soltar | ausente. Solo se envía `tx-stop` sin esperar confirmación. Tampoco hay recepción confirmada ni protección física | `PttController.kt` (`endLocked`) |
| Tor onion v3 | parcial. Solo valida la dirección (checksum SHA3) y usa el SOCKS 127.0.0.1:9050 de Orbot | `OnionAddress.kt:10`, `Transport.kt:30,56-62`, `ConnectionManager.kt:89-99` |
| Autenticación de cliente X25519 | ausente. El acceso por onion es solo la dirección más un bearer token | `Transport.kt` |
| Lanzar o controlar Tor | ausente. Solo comprueba que el puerto SOCKS acepte conexiones (`LoopbackSocksChecker`) | `ConnectionManager.kt:~44-56` |
| QR de emparejamiento | parcial. El QR es un JSON `bricohams-agent` v1 con el token en claro; se lee desde una imagen, sin cámara | `PairingPayload.kt:92-160` |
| Caducidad del QR | parcial. Solo la comprueba el cliente, al importar y al conectar | `PairingPayload.kt:~125`, `ConnectionManager.kt:~71` |
| Un solo uso, revocación, anti-replay, 128 bits, comparación de huella, 5 fallos | ausente. Es un bearer estático; la revocación depende de que el agente responda 401 | `PairingPayload.kt`, `ConnectionManager.kt:~101` |
| Almacén cifrado del token | real. AES-256-GCM con clave Keystore (StrongBox si existe) y token en blob | `TokenCipher.kt:68`, `PairingStore.kt:22-30` |
| Descubrimiento LAN mDNS | real, solo cliente. Navega `_radicodex._tcp` con TXT `id`, `fp`, `version`; el cliente no anuncia nada propio | `LanDiscovery.kt` |
| LAN con pin TLS SHA-256 del certificado | real. Sin pin no se usa LAN | `Transport.kt:~55-85`, `ConnectionManager.kt:~77` |
| Tests | reales (29 JVM) en la máquina de estados de PTT, el parser del QR y AES-GCM. No hay tests de `ConnectionManager`, `Transport`, `TuningController`, `LanDiscovery` ni `PairingStore` | `app/src/test`, `PRUEBAS_REALES.md` |

## Hallazgos

| Sev | Archivo:línea | Problema |
|---|---|---|
| **BLOCKER** | `MainActivity.kt:~330-345,435-443`, `PttController.kt:88-110,166` | La TX no está bloqueada por Tor. La app conecta por Onion. `canTransmit` viene de `/api/me`, y el PTT depende solo de `transmitConfigured`, `canTransmit` y el lease. Ningún código mira `Transport.Onion`. El README anuncia PTT sin excluir Tor. Esto contradice el diseño §3, §9 y §16.1. El rechazo queda solo en manos del agente. |
| **BLOCKER** | `PttController.kt:88-125`, `TuningController.kt:103-122` | El lease no tiene la semántica de la fase 2a. El lease es de unos 30 s y el keepalive no tiene tope de duración. El cliente pierde el lease solo tras el vencimiento (`expiresAt`) cuando el latido falla por `IOException` (`:119`). Mientras tanto sigue emitiendo TX. No hay límite de tiempo de TX. |
| **BLOCKER** | `Transport.kt:56-62` | El transporte Onion no tiene pin ni verificación de identidad. Usa el trust del sistema para HTTPS al puerto 443 de un `.onion`. Un `.onion` no tiene certificado de CA, así que no puede funcionar de forma segura. Cualquiera que tenga la dirección y el token entra. Falta la auth de cliente X25519. |
| MAJOR | `PairingPayload.kt:~112-128` | El token bearer va en claro en el QR, es de larga duración y no tiene un solo uso ni confirmación. La imagen del QR queda en la galería y en el selector del sistema. El diseño exige un código de 128 bits, un solo uso, 5 fallos, huella distinta y secreto en fragmento. |
| MAJOR | `PairingPayload.kt:~120-128`, `PairingStore.kt:28` | El campo `tlsCertSha256` es opcional y la ruta Onion no lo usa. Sin pin queda un `.onion` solo con token. La caducidad solo se comprueba en el cliente. |
| MAJOR | `TuningController.kt:119-121`, `PttController.kt` | Con `IOException` en el latido, el estado sigue en `Held`. El PTT no se corta por pérdida de red, solo por el vencimiento. La única red de seguridad es el watchdog del agente. |
| MAJOR | `PttController.kt` (`endLocked`) | El `tx-stop` se envía sin esperar confirmación. Con el socket cerrado (`sendText` devuelve false) el cliente no puede garantizar el corte. El diseño exige TX-off confirmado. |
| MAJOR | `MainActivity.kt:~178` | Con `canTransmit` se hace `getOrDefault(false)` en caso de error, lo que es correcto (cierra seguro). Pero el cliente decide su propia habilitación: el diseño dice que el agente no debe fiarse del cliente. |
| MINOR | `LanDiscovery.kt` | Los TXT de mDNS no están autenticados. El cliente solo los usa para elegir candidatos y se apoya en el pin. Lo que filtra: `id` y `fp` en la LAN, que son metadatos poco sensibles. |
| MINOR | `Transport.kt:43` | `retryOnConnectionFailure(true)`, sin `callTimeout`. No afecta a la seguridad. |
| MINOR | `AndroidManifest.xml` | `REQUEST_INSTALL_PACKAGES` aumenta la superficie por el OTA. Actividad exportada solo el launcher. `usesCleartextTraffic=false`, `allowBackup=false`: bien. |
| MINOR | `README.md`, `REVISION_COPILOT_2026-12-03.md` | Los documentos no afirman fase 2a ni Tor completo, pero el título del encargo sí lo hace. En realidad solo hay SOCKS a Orbot. `PRUEBAS_REALES.md`: nada probado en móvil ni en radio. |

No encontré claves ni secretos escritos en el código, ni binding a `0.0.0.0` (es cliente), ni path traversal, ni deserialización insegura (`Json.parseToJsonElement` con límites de tamaño y regex estrictas). La criptografía del token es correcta (IV aleatorio de GCM, clave no exportable).

## Portable a main

- **`PttController`** (máquina de estados): sin micrófono hasta `tx-started`, `generation` para descartar callbacks viejos, tx-stop ante cualquier error, ritmo de tramas en tiempo real, cola máxima 19 200 B, cierre seguro ante mensajes `tx-*` desconocidos. Es portable como idea, con tests.
- **`AudioProtocol.parse` estricto**: booleano y entero estrictos, fail-closed.
- **`PairingParser`**: límite de tamaño, regex de ids, validación del onion v3 (checksum SHA3), `SecretToken` sin `toString`. Útil para la fase 3 si se ajusta al formato del diseño (v=2, fragmento).
- **Pin TLS** (`PinnedCertificateTrustManager` y `HostnameVerifier`): `Transport.kt:~75-105`. Sin fallback a CA del sistema.
- **`AesGcmBlobCipher` y `TokenCipher`**: Keystore con StrongBox y blob versionado.
- **Estados de conexión explícitos** (`ConnectionState`): el inventario pide esto en C1/N4.
- **Máquina del planner**: un 401 detiene la búsqueda en todas las rutas.

## Rechazar

- Que la TX dependa del transporte sin bloqueo en el cliente: hay que añadir el bloqueo de Tor en la app **y** en el agente (diseño §9).
- El modelo de lease REST de 30 s con latidos de 1 a 10 s: no es la autorización de 2 s/500 ms de la fase 2a.
- El QR con token bearer estático, sin un solo uso ni 128 bits ni confirmación: no es el diseño de fase 3.
- La ruta Onion actual (SOCKS Orbot, HTTPS por 443 sin pin ni X25519): no sirve como Tor del diseño.
- Código tal cual en main: usa Compose, es un cliente distinto del Android de main (Vistas y WebView), y `RemoteShackV2` ya cubre la identidad por Keystore. Tampoco hay revisión de OTA ni de la firma de release.

**VERDICT: SOLO-IDEAS**

