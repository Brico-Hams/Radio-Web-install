# Modulo satelital (B1) — diseno

Paquete `org.bricohams.ferrite.sat` (Java puro, sin dependencias Android; testeable en host).

| Clase | Funcion |
|---|---|
| `Tle` | Parseo de TLE con validacion de checksum |
| `OrbitPropagator` / `KeplerJ2Propagator` | Interfaz + propagador Kepler+J2 **aproximado** (solo planificacion/tests; produccion debe usar SGP4) |
| `Observer` | Geometria WGS84 (az/el/rango/velocidad de rango) |
| `PassPredictor` | Pases (AOS/LOS/TCA) y Doppler `rxHz`/`txHz` (implementa `DopplerSource`) |
| `CatPort` | `acquire` / `tune` / `release`. Sin PTT por diseno |
| `PassSession` | Maquina de estados WAITING, TRACKING, DONE, MANUAL, SAFE_LOST, ACQUIRE_DENIED |

## Doppler
`rx = f_down * (1 - rr/c)`, `tx = f_up * (1 + rr/c)`; `rr` en km/s, positivo si se aleja.

## Prioridad CAT
- Antes del AOS (30 s) se llama `acquire()`; si el radio/usuario lo niega -> `ACQUIRE_DENIED`, no se escribe nada.
- Escrituras limitadas: intervalo minimo 750 ms, paso minimo 100 Hz, refresco ocioso 5 s.
- Salto > 2000 Hz entre escrituras -> `SAFE_LOST` (se asume dato corrupto).
- `onLinkLost()` (perdida BLE) o `manualOverride()` -> deja de escribir y hace `release()`. El radio conserva su ultima frecuencia; el control vuelve al usuario.

## Integracion
RadiCodex aporta su motor SGP4 (satellite.js) como `DopplerSource` y `FerriteCatAdapter` (comando SLOT con verificacion de lectura) envuelto como `CatPort`. Sin verificar contra firmware real (BLOCKED hardware).

## Tests
`SatellitePassTest` (11): TLE ISS fijo, observador 39.47N/-0.38E, hora fija; regresion vs sgp4 de Python (AOS 18:17:02Z / LOS 18:21:57Z, tolerancia 8 s).
