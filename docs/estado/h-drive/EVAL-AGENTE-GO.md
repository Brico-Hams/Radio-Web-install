# Evaluación: agente Go del otro equipo (fase 2a, Tor y QR)

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

**Fecha:** 2026-12-07. **Origen:** `H:\radicodex-agent` (copia de solo lectura; no se ejecutó nada de H:\).
**Método:** revisión independiente con GitHub Copilot CLI, supervisada y contrastada por Claude contra el diseño
[`2026-11-30-estacion-remota-multioperador-design.md`](../../superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md).
Las líneas marcadas con ≈ son aproximadas. Nadie ejecutó las pruebas de este proyecto.

## Implementa realmente

| Feature | Estado | Evidencia |
|---|---|---|
| Lease PTT con watchdog y tope de TX | **real**, pero sobre HTTP y no sobre IPC | `pkg/server/ptt.go` `keyOn` ~L76, `watch` ~L205, `releaseLocked` ~L176. Watchdog 100 ms–2 s (por defecto 1 s) y `MaxTransmit` ≤60 s en `pkg/hal/transmit.go` ~L9-14 |
| Renovación de autorización | parcial | El cliente hace POST a `/ptt/keepalive`. Está definido por política, no son los 2 s / 500 ms del diseño |
| Liberación al perder el lease | real | Watchdog `releaseLocked("watchdog")`, `close()` en el cierre y `emergencyOff` |
| TX-off confirmado | real | `rigctld.go:330-347` envía `T 0` y relee con `t`, o devuelve `ErrPTTNotConfirmed`. Hay 2 intentos y el estado queda `faulted` hasta reiniciar |
| Confirmación de RX antes de liberar | ausente | Solo se verifica PTT=0 |
| Tor v3 | parcial | `pkg/tor/tor.go` solo valida la dirección (checksum SHA3) y lee `hostname`. `Torrc()` genera un fragmento y nadie lo llama |
| Lanzamiento y control de `tor` | ausente | `cfg.Tor` (`config.go` ~L29) no se usa en `main.go`. El README (L20) admite que "Tor service startup" no está implementado |
| Client auth X25519 | ausente | No hay `HiddenServiceAuthorizedClients` ni `.auth` en todo el código |
| Emparejamiento QR | parcial | `pkg/pairing/pairing.go` solo construye y valida el payload y renderiza el PNG. `main.go` no lo cablea: no hay endpoint ni CLI |
| QR de un solo uso, replay, revocación | parcial/ausente | `qr_single_use` y `qr_timeout_minutes` están en `config.go` ~L239-246 pero no se aplican. `access.Revoke` existe |
| `pkg/lan` y `pkg/discovery` | **ausente** | Los paquetes no existen. Solo hay `mdns.enabled` / `hostname` en la config, sin código de red |
| Binding | real | `main.go` ~L33 exige IP loopback |
| `pkg/hal` | parcial | Hay un `simulated` y un `rigctld` solo para el DM-32UV (`main.go` ~L148-159). No hay driver serie |
| Audio | stub | `pkg/audio/audio.go:4` solo tiene una fuente de tono simulada |
| Documentación "Production Ready" | no respaldada | `docs/SECURITY.md:5` y `PROTOCOL.md:5` lo afirman, pero faltan mDNS, TLS, OTA, la UI de admin y el audio |

## Hallazgos

| Sev. | file:line | Problema |
|---|---|---|
| **BLOCKER** | `pkg/tor/tor.go` `Torrc` (~L110-125) + `pkg/server/server.go` `Handler` | `Torrc` publica el puerto de la API completa como onion. El mismo router sirve `/api/radios/*/ptt`, y no se distingue el transporte (loopback directo o Tor). Con un token con `CanTransmit` se puede activar el PTT por Tor, lo que el diseño PROHÍBE. Falta un listener solo-RX para Tor, o rechazar el PTT según el origen |
| **BLOCKER** | `ptt.go` `handlePTT`, `keepalive` | El lease depende de la latencia de HTTP. Por Tor un watchdog de 1 s se dispararía de forma intermitente. No hay un canal de control separado (IPC al proceso central, 2 s / 500 ms). Choca con el diseño |
| **BLOCKER** | `pkg/pairing/pairing.go` `Payload.Token` | El token bearer en claro va dentro del QR. Su caducidad llega a 366 días (`access.go` `MaxTokenLifetime`) y no hay registro de uso único ni vínculo con el dispositivo. Quien fotografíe el QR obtiene acceso (y TX, si el token lo permite). `qr_single_use` es decorativo |
| MAJOR | `tor.go`, `config.go` | Sin client auth X25519, el onion es accesible a cualquiera que conozca la dirección. La única defensa es el bearer |
| MAJOR | `config.go` `hardwareInterlockConfirmed` | La protección física de TX es un booleano que el propio operador declara. No se comprueba nada |
| MAJOR | `access.go` `Authenticate` | Las credenciales estáticas heredan `transmitGrant=true` automáticamente. El token no está ligado al dispositivo ni al transporte. No hay límite de fallos de autenticación, solo un rate limit del PTT ya autenticado (`ptt.go` ~L270) |
| MAJOR | `ptt.go` `keyOn` | Mantiene `c.mu` durante E/S al radio, que puede durar hasta ~9 s. Bloquea `whileIdle` y `emergencyOff`, con riesgo de latencia en la parada. Un token revocado sigue transmitiendo hasta que el watchdog vence (≤2 s) |
| MAJOR | Docs / `main.go` | Hay `admin_port`/`admin_bind`, `mdns` y `tor.enabled` configurables sin implementación. Los 100+ documentos i18n y las fases con etiquetas "production" son afirmaciones no verificadas |
| MINOR | `pairing.go` `Validate` | `lanAddress` solo se valida como `host:port` (acepta 0.0.0.0 o IP públicas). El fingerprint TLS va en el QR, pero no existe ningún listener TLS |
| MINOR | `pairing.go` `QRPNG` | La conversión usa `qr.VersionNumber`. Los logs no escriben el token directamente (se auditaron `operator` y `lease`), pero no hay redacción general |
| MINOR | `server.go` | Se añaden las cabeceras `nosniff` y `no-store`, bien. No hay límite de conexiones ni `ReadTimeout`, solo `ReadHeaderTimeout` |
| Positivo | `ptt.go`, `transmit.go`, `rigctld.go` | `decodeStrict` rechaza campos desconocidos. El PTT está filtrado por banda, modo, potencia y estación (`guardKeyOn`). Una lista blanca de comandos rigctld (`allowedCommands`, `transmitCommands`) impide órdenes no listadas. El modo RX-only es el predeterminado (política nil → `ErrTransmitBlocked` sin contactar con el radio). No hay secretos fijos en el código |

**Sin hallazgos de:** inyección, path traversal o deserialización insegura. `ReadHostname` hace `Lstat` y limita el tamaño, y `quote` de `torrc` filtra caracteres de control. La criptografía se usa bien: tokens de 32 bytes con `crypto/rand`, solo se guarda el hash SHA-256 y la comparación es en tiempo constante.

**Tests:** existen y comprueban comportamiento real, con un radio simulado y rigctld falso. `TestPTTWatchdogAndMaxTransmit`, `TestPTTOffNotConfirmedFaultsRadio`, `TestPTTRevokedTokenReleasedByWatchdog` y `TestPTTGatesDenyWithoutKeying` son sólidos. Los tests de `tor` y `pairing` solo cubren validación de formato y el viaje de ida y vuelta del QR. No hay tests de integración con Tor, ni de uso único o replay, ni de LAN o mDNS, porque esos módulos no existen. No ejecuté nada, así que no puedo confirmar que pasen.

## Portable a main
- La máquina de estados del lease PTT: `keyOn`/`keepalive`/`release`, la liberación verificada con 2 intentos y el estado `faulted` que bloquea hasta reiniciar. Es una buena referencia de diseño para el agente por dispositivo.
- La verificación de dirección onion v3 (SHA3-256 con checksum) y la lectura de `hostname`, como idea o código pequeño.
- La política de TX validada al arrancar: watchdog acotado, tope de duración, potencia máxima, bandas y modos permitidos, y claves YAML desconocidas rechazadas.
- La lista blanca de comandos del driver rigctld.
- `emergencyStop` por estación con un tiempo límite en paralelo.
- Los casos de test de watchdog, fault y revocación, como especificación.
- El almacén de tokens: solo hash, escritura atómica 0600 y límites. Main ya tiene su propio modelo, así que sirve como comparación.

## Rechazar
- Exponer la API de PTT, con `Torrc`, por el onion. Tor debe ser solo para escuchar, tablón y reservas.
- El token bearer dentro del QR, y la caducidad de hasta 366 días. Se necesita un código de un solo uso con TTL corto, canjeado en el servidor y ligado al dispositivo.
- El keepalive HTTP con watchdog de 1 s en lugar de autorizaciones de 2 s renovadas cada 500 ms por IPC.
- `hardwareInterlockConfirmed` como protección física.
- Las afirmaciones "Production Ready", los docs i18n, el audio simulado y las referencias a mDNS, TLS y OTA sin código.
- Adoptar el agente Go entero: el diseño es Node con agentes por dispositivo vía IPC, y esto sería una segunda arquitectura.

**VERDICT: SOLO-IDEAS**

