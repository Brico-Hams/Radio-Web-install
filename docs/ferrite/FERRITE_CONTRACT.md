# Contrato común Ferrite (clientes Android / web / RadiCodex)

Estado: borrador v0.1 · 2026-11-28 · rama `copilot/t3-android-clients` · alineado con `docs/PACKAGE_FORMAT.md` de la rama `copilot/t2-ferrite-framework` (commit 5cc0583).
Lo marcado **[GAP]** es una diferencia real entre el firmware actual y lo que exigen los paquetes FPKG; no está resuelta.

## 1. Versiones
| Concepto | Valor actual | Fuente |
|---|---|---|
| Protocolo Link | `PROTOCOL = 1` en todas las 0.9.x; el cliente pide la 1 | `crates/ferrite-app/src/link.rs`, `FerriteProtocol.java` |
| MAX_PAYLOAD | 240 bytes | HELLO |
| FPKG formato | v1 (magic `FPKG`) | PACKAGE_FORMAT.md |
| ABI SDK de la radio | `SDK_ABI = 1` (un solo número) | `overlays.rs` |
| Plantilla de copia | `vendor/model/firmware-family/version/protocol` en minúsculas, espacios → `-` | `SnapshotCodec` |
| Esquema de copia local | `schema = 1` (rechaza esquemas más nuevos) | `SnapshotCodec` |

**[GAP-1]** FPKG distingue `abi` (coincidencia exacta) y `min_api` (≤ API de la radio); el firmware sólo expone `SDK_ABI`. Hasta que exista un `api_level` separado, un cliente no puede decidir `ApiTooNew`.
**[GAP-4]** El firmware habla Link v1 aunque la especificación pública diga v3. HELLO no anuncia capacidades de canales, `SLOT` ni satélites: están en todas las radios.

## 2. Identidad y modelo
Para validar un paquete el cliente necesita de la radio: `model`, `hw_rev`, `sdk_abi`, `api_level`, permisos concedidos, `max_state`, `max_payload`, versión de firmware. Hoy HELLO/INFO devuelven protocolo, MAX_PAYLOAD, autorizado, texto de versión, build, capacidades, layout y `lists_gen`, pero **no** modelo estructurado, revisión hw, ABI/API ni permisos.
**[GAP-2]** Propuesta: ampliar INFO con `model`, `hw_rev`, `sdk_abi`, `api_level`, máscara de permisos, `max_state`, `max_payload`.
Regla del cliente: sin identidad completa, la instalación **falla cerrada** (`IdentityUnknown`) y no se escribe nada.

## 3. Lectura/escritura paginada
- `USED (0x15)`: bitmap de índices usados (`count u16`, `start u16`, bits LSB-first).
- `READ_MANY (0x17)`: `next u16` + registros `index u16, len u8, bytes`. Se pagina hasta que el siguiente índice no avanza; el cliente valida longitud y rechaza respuestas truncadas.
- `WRITE_MANY (0x18)`: registros en el mismo formato; contactos con índice `0xFFFF` = alta/actualización por indicativo.
- Canal: 40/41 bytes (zona = u16 en `raw[2..4]`, rx en unidades de 10 Hz u32 en `raw[4..8]`, nombre ASCII en `raw[8..24]`). Contacto APRS: 23 bytes, indicativo[10] + nombre[12] + flags (siempre 0).
- Los bytes nativos son la fuente de verdad: las copias los guardan en hex y los campos derivados sólo se comprueban al cargar. La importación (`SnapshotImporter`) calcula un plan de escrituras sin escribir y bloquea si hay plantilla distinta, copia incompleta, duplicados con datos distintos o radio desconocida.
**[GAP-5]** La semántica de `bitmapCount` para canales es ambigua (uso total vs. página); el cliente decide completitud por el recuento de registros leídos.

## 4. Errores
Primer byte de respuesta = estado; ≠ 0 es error y no se interpretan datos. Los clientes muestran el código, no reintentan escrituras a ciegas y nunca marcan éxito sin verificación (§7). Errores de instalación de paquete: mismos nombres que `PackageError` de t2 (`BadMagic`, `BadSignature`, `UnknownKey`, `WrongModel`, `WrongRevision`, `AbiMismatch`, `ApiTooNew`, `PermissionNotGranted(bit)`, `Downgrade`, `BelowFloor`, `TooLarge`, `TrailingBytes`, …) más `IdentityUnknown`, propio del cliente.

## 5. Autenticación
HELLO informa de si la sesión está autorizada; si no, `AUTH (0x04)` con PIN. El PIN nunca se registra ni se guarda en copias. Los paquetes se firman con Ed25519 (clave de confianza por `key_id`); el cliente usa reglas estrictas como `verify_strict` de ed25519-dalek (rechaza S ≥ L y puntos de orden pequeño). Su verificador propio (BigInteger, RFC 8032; Android sólo trae Ed25519 desde API 33) puede ser algo más estricto con codificaciones no canónicas: sería un rechazo extra, nunca una aceptación extra.

## 6. Transportes
- BLE GATT: servicio `FFE0`, característica `FFE1`; tramas COBS + CRC16; fragmentos de 20 bytes.
- USB: mismo enlace de tramas; sin implementación Android USB → **BLOCKED (hardware)**.
- Reloj: `CLOCK (0x63)` fija UTC; el cliente sólo acepta 2020–2100.

## 7. Verificar tras escribir
Toda escritura se confirma releyendo el registro y comparando bytes; sólo entonces se actualiza el estado local. Para paquetes: `PackageInstaller` valida dos veces (la segunda con estado instalado y suelo anti-rollback), llama al `PackageWriter` sólo tras validar y registra la versión instalada únicamente si el escritor confirma.
**[GAP-3]** El firmware no tiene mensaje de instalación ni cargador dinámico (los overlays están enlazados estáticamente), por eso `PackageWriter` no tiene implementación real: **BLOCKED (firmware/hardware)**.

## 8. Fox Hunt (cliente móvil)
Contrato: `SERVER_API.md` de la rama `copilot/t5-foxhunt` (FHE1). El móvil se registra como **nodo propio** (id aleatorio de 12 hex, clave aleatoria de 32 bytes); no usa la clave de ninguna baliza. Las líneas FHE1 del cliente coinciden byte a byte con las de `foxcore.cpp` (vectores dorados en `FoxHuntTest`).
- **[GAP-6]** FHE1 v1 no lleva posición; el móvil la guarda como metadato local sin firmar y no la envía (el servidor rechaza campos que difieran de la línea). Propuesta: FHE2 con lat/lon firmados.
- **[GAP-7]** El contrato dice que cualquier no-200 es «reintentar», pero un 400 nunca puede prosperar: el cliente reintenta con backoff y aparca el evento tras 5 rechazos para no bloquear la cola.
- **[GAP-8]** El alta del nodo en el registro del backend es externa → BLOCKED.
- **[GAP-9]** La etiqueta firmada NDEF (`fh1:<gameId>:<tagId>:<mac8>`) está especificada pero no implementada; por UID, una etiqueta se puede clonar.
- Calidad GPS: la baliza usa satélites/HDOP; Android no los da, así que el móvil usa precisión horizontal (Good ≤ 20 m, ≤ 2 s, proveedor GNSS; Degraded ≤ 50 m, ≤ 10 s).
- Sin fix: el evento se encola igualmente con `timeSource = none`, `utc = 0` y marca «hora sin verificar». Hora del teléfono sólo cuenta (como `net`, orientativa) si el ajuste automático está activo.
- Cambio de partida: la lista de etiquetas se sustituye, los eventos pendientes conservan su `gameId` y se sincronizan, y la secuencia no se reinicia.

## 9. Compatibilidad entre clientes
Un único formato de copia (`schema 1`) y un único conjunto de vectores de paquete (`ferrite-package-vectors.json`, generado con el crate de t2; ver nota en el informe de r2-radicodex: `r2-ferrite-apps\vectors` no existía) para Android, web y RadiCodex.
