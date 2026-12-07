# Trabajo de otros equipos en H:\ frente a la fase 2a, Tor y QR

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

**Fecha:** 2026-12-07. Se revisó si el trabajo de otros equipos guardado en H:\ adelanta la fase 2a, Tor (fase 4) o el
alta con QR (fase 3) del [diseño aprobado](../../superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md).
H:\ se trató como datos de solo lectura: no se ejecutó ningún script ni se copió código al repositorio.

## Resultado

**Ninguno de los tres proyectos implementa la fase 2a, Tor ni el QR tal como pide el diseño.** Los tres tienen ideas y
pruebas útiles, pero ningún código se puede integrar tal cual. Veredicto de las tres revisiones: **SOLO-IDEAS**.

| Proyecto | Evaluación | Lo más sólido | Bloqueos frente al diseño |
|---|---|---|---|
| Agente Go (`H:\radicodex-agent`) | [EVAL-AGENTE-GO.md](EVAL-AGENTE-GO.md) | Vigilante del PTT, TX-off releído y estado `faulted`, lista blanca de órdenes rigctld | La API de PTT se publica por el onion; keepalive HTTP de 1 s en vez de 2 s/500 ms por IPC; token de acceso en el QR, hasta 366 días |
| Android Compose (`H:\android`) | [EVAL-ANDROID-H.md](EVAL-ANDROID-H.md) | `PttController` con pruebas, token AES-GCM en Keystore, TLS fijado | La app permite TX por Onion; autorización REST de ~30 s; onion sin pin ni X25519; token reutilizable en el QR |
| Núcleo TS (`H:\Git\radicodex-core`) | [EVAL-NUCLEO-TS.md](EVAL-NUCLEO-TS.md) | TX por WebSocket con PTT confirmado, vigilante, tope de duración, almacén de accesos 0600 | El onion llega al mismo puerto que la TX; autorización de 30 s; `heartbeat-verification.ts` no hace nada; control `Origin == Host` |

## Qué tiene `main` hoy

- **Fase 1 implementada** (PR 15 a 24, en `main` desde `fe34f1f6`), con los pendientes que lista el
  [traspaso](../../superpowers/2026-11-30-traspaso-fase-1.md) (H7, H8, T7-5, T8-1, B1, T9-2): enlace de alta `v=2` con código de un solo uso, una clave por agente (DPAPI en Windows, archivo
  0600 en Linux y macOS, Android Keystore), sesiones firmadas y liberación del control solo si `readTxOff()` confirma.
- **No tiene:** autorizaciones de 2 s renovadas cada 500 ms (`remote-lease.cjs` no existe), proceso central con un
  agente por equipo, grupos de recursos, recepción confirmada con dos lecturas, QR ni servicio Tor.

## Qué se aprovecha (como idea o caso de prueba, no como código)

- PTT-off confirmado que bloquea el equipo si no se confirma (Go `rigctld.go`, TS `audio-session.ts`).
- Secuencia de arranque de TX con cancelación comprobada antes de cada paso (TS).
- Validación de la dirección onion v3 con su suma de control (los tres).
- Máquina de estados `PttController` y lectura estricta del protocolo (Android).
- Lista blanca de órdenes rigctld (Go).
- Las pruebas de vigilante, fallo al soltar y revocación, como especificación para las fases 2a y 4.

## Qué se rechaza

- Cualquier TX por Tor, y que el agente no distinga por qué entrada llega cada petición.
- El token de acceso dentro del QR. El diseño pide un código de 128 bits de un solo uso, 5 minutos, 5 fallos, secreto
  en el fragmento y comparación de 6 cifras.
- Autorizaciones de 30 s o keepalive HTTP de 1 s en lugar de 2 s/500 ms por IPC.
- `hardwareInterlockConfirmed` como protección física: es un booleano que declara el propio operador.
- La documentación que anuncia «Production Ready» sin el código que lo respalde.
- Adoptar el agente Go o el núcleo TS enteros: serían una segunda arquitectura frente a la opción A del diseño.

## Observación en `main` (fuera del modo nuevo)

`ferrite-remote.js` es el cliente del protocolo de `bricohams-remote-station` (agente Python), no del modo multioperador.
`isOverlayHost()` (`ferrite-remote.js:39-47`) acepta `*.onion`. El rol `tx_operator` (`ferrite-remote.js:11`) tiene el
permiso `tx`, y `rig.ptt` (`ferrite-remote.js:18`) con `on: true` exige ese permiso (`ferrite-remote.js:87`). La interfaz (`ferrite-ui.js:208`) solo envía `rig.ptt` con `on: false`, pero
la biblioteca no bloquea la TX por onion. Queda para que el propietario decida si se aplica también ahí la regla del
diseño «con Tor no se puede transmitir».

## Siguiente paso

El plan de la [fase 2a](../../superpowers/plans/2026-12-07-estacion-multioperador-fase-2a.md) usa estas ideas como
casos de prueba. Implementarlo necesita el permiso del propietario. Solo usa radios simuladas.
