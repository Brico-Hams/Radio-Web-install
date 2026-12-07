# Vigilante de PTT/TX: comportamiento real (2026-12-07)

Estado: documento de revisión (paquete DOC-04 de `docs/estado/REGISTRO-TAREAS.md`).
Describe lo que hace el código **hoy** en `main`. Las citas son `archivo:línea`.
Si algo no tiene prueba o evidencia, dice «sin evidencia».
No se ha probado nada en radio real para este documento.

Fuentes vinculantes:
`docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md`,
`docs/superpowers/2026-11-30-traspaso-fase-1.md` y
`docs/estado/INVENTARIO-2026-12-07.md`.

## 1. Resumen

- El corte de PTT lo hace **el agente** (`remote-agent.cjs`). No la interfaz.
- La interfaz web y Android solo suelta el PTT lo antes posible. Es una primera línea, no la garantía.
- Si falta el latido durante 1 s, el agente corta (`remote-agent.cjs:51`, `:1448`).
- En la fase 2a, además, el proceso central renueva cada 500 ms una autorización de 2 s por equipo; sin una válida el agente suelta el PTT (sección 7).
- En modo v2 la TX está cerrada por una puerta; el vigilante existe, pero la puerta impide transmitir (`remote-agent.cjs:446`).

## 2. Dónde se hace cumplir el corte

| Capa | Qué hace | Evidencia |
|---|---|---|
| Agente (`remote-agent.cjs`) | Vigila cada 100 ms y corta PTT, sintonía y CW | `remote-agent.cjs:1436-1457`, temporizador en `:2662` |
| Cliente rigctld (`rigctld-client.cjs`) | La secuencia de parada tiene prioridad en la cola | `rigctld-client.cjs:507` |
| Supervisor (`remote-station.cjs`) | Si rigctld se cuelga, parada de emergencia o reinicio | `remote-station.cjs:516` |
| Interfaz web | Envía latidos cada 250 ms durante el PTT y suelta al perder foco | `remote-ui.js:788-790`, `:832-837` |
| Android | Al pausar la actividad lanza `radicodex-release`; el comentario dice que el latido de 1 s del agente es la red de seguridad | `RemoteShackActivity.kt:593-598` |

Conclusión: si la interfaz se cuelga, el agente corta igual.
Si el agente se cuelga, **no hay corte independiente** (sin evidencia de corte físico; el diseño §16.2 lo deja como decisión del propietario).

## 3. Constantes (todas en `remote-agent.cjs` salvo que se indique)

| Constante | Valor | Línea | Para qué |
|---|---|---|---|
| `HEARTBEAT_TIMEOUT_MS` | 1000 ms | `:51` | Silencio máximo de latido antes de cortar. Regla vinculante: no se cambia. |
| Opción `heartbeatTimeoutMs` | 1000 ms por defecto (`HEARTBEAT_TIMEOUT_MS`); las pruebas lo suben a 60 000 | `:450`; `tests/remote-agent.test.cjs:780`, `:796`, `:812` (60 000); `:178` (prueba con el valor por defecto) | Solo para pruebas |
| `CMD_RATE_LIMIT` | 20 órdenes/s | `:50`, `commandAllowed` ~`:1819` | Las paradas no se cuentan |
| `CONTROL_IDLE_MS` | 30 000 ms | `:53`, `ownerActive` `:638` | Inactividad tras la cual otro puede tomar el control (modo heredado) |
| `txLimitSeconds` | 180 s | `:227` | Límite de TX continua |
| `SWR_TRIP_MS` | 1000 ms | `:60` | ROE alta sostenida corta la TX |
| `TUNE_MAX_SECONDS` | ATAS 45 s (tope 60); sintonizador interno 20 s (tope 30) | `:61`, `:235` | Duración máxima de sintonía |
| `TUNE_POLL_MS`, `TUNE_HI_SWR_MS`, `TUNE_SWR_MS` | 300 / 2000 / 3000 ms | sin línea verificada | Sondeo y umbrales de ROE en sintonía |
| `HANG_MS` / `HANG_RETRY_MS` | 2000 / 500 ms | sin línea verificada | rigctld colgado con TX activa |
| `hangCooldownMs` | 30 000 ms | `:468` | Espera entre reinicios por cuelgue |
| `stopStepMs` | 1000 ms | `:470` | Tiempo por paso de la secuencia de parada |
| `cwMaxSeconds` | 60 s | `:713` | Tope de CW |
| `wsPingMs` | 10 000 ms (se falla a 3× de silencio) | sin línea verificada | Sockets de audio |
| `AUDIO_AUTH_MS` / `AUDIO_MAX_CLIENTS` / `AUDIO_TX_RATE` | 5000 ms / 8 / 60 | sin línea verificada | Audio |
| Temporizador `watchTx` | cada 100 ms | `:2662` | Vigilante |
| Estado SSE | cada 250 ms | `:2664` | Solo informa |
| Evento `alive` | cada 2000 ms | `:2667` | Solo informa |
| `V2_LAN_CHECK_MS` | 3000 ms | definida en `:77`; usada en `start()` `:2645` | Comprobación de la red LAN |
| `STOP_IDLE_MS` | 100 ms | `rigctld-client.cjs` (sin línea verificada) | Cola de parada |
| Tiempo de espera / reconexión rigctld | 5000 / 3000 ms | `rigctld-client.cjs` (sin línea verificada) | Conexión a rigctld |
| `CONTROL_EXPIRY_MS` | 35 000 ms | `remote-client.cjs` (cliente de escritorio) | Caducidad de control en el cliente; ver B1 en el inventario |

Los valores marcados «sin línea verificada» se leyeron en la investigación, pero no se re-comprobaron al escribir este documento.

## 4. Puertos de rigctld y rotctld

| Puerto | Uso | Evidencia |
|---|---|---|
| 4532 | rigctld (control de radio). Valor por defecto del agente. | `remote-agent.cjs:226`, `remote-station.cjs:15` |
| 4533 | rotctld (rotor) | `remote-station.cjs:16` |

- El supervisor los arranca con `-T 127.0.0.1` (`remote-station.cjs:303`, `:310`). Solo escuchan en loopback.
- El panel de administración rechaza esos dos puertos para sí mismo (`remote-admin.cjs:22`, `:149`).
- El diseño quiere que el supervisor elija un puerto libre. **Hoy es fijo** (ver sección 7).

## 5. Eventos que cortan el PTT

Modo: **H** = heredado, **2** = v2. «Prueba» es el test que lo demuestra.

| Evento | Código | Prueba | Modo |
|---|---|---|---|
| Sin latido durante 1 s | `remote-agent.cjs:1448`, `:1452` («sin latido») | `tests/remote-agent.test.cjs:178`; `tests/remote-tx.test.cjs:666` (sintonía); `tests/remote-txsafety.test.cjs:351`; `tests/remote-agent-v2-keying-review.test.cjs:44` | H y 2 |
| TX huérfana (agente no la inició y se ve PTT) en 2 ticks seguidos | `remote-agent.cjs:1449`; `remote-txsafety.cjs:33-41` | `tests/remote-txsafety.test.cjs:23-44`, `:276` | H y 2 |
| TX del panel frontal | **Nunca se corta** | `tests/remote-txsafety.test.cjs:29`, `:337` | H y 2 |
| Invitado revocado o caducado | `:1453`, `:2059` | `tests/remote-agent.test.cjs:971` | H |
| Límite de TX de 180 s | `:1454` («limite de TX») | `tests/remote-agent.test.cjs:196` | H y 2 |
| Tope de sintonía | `:1455` | `tests/remote-tx.test.cjs:597`, `:615`, `:633` | H y 2 |
| ROE alta en sintonizador interno | `:1456` | `tests/remote-tx.test.cjs:653` | H y 2 |
| ROE alta sostenida > 1 s | `:1196-1205` | `tests/remote-tx.test.cjs:225`, `:246` | H y 2 |
| Pérdida de control durante CW | `:1445` | `tests/remote-agent.test.cjs:877` | H y 2 |
| Frecuencia fuera de banda o desconocida | `checkTxRange` `:1010-1017` | `tests/remote-txsafety.test.cjs:235`, `:262` | H y 2 |
| rigctld colgado 2 s con TX | `checkHung` `:1461-1480` | `tests/remote-tx.test.cjs:337`, `:349`, `:797` | H y 2 |
| rigctld se desconecta y vuelve | `:1067` (solo marca estado interno), `:1058` (envía parada al reconectar) | `tests/remote-agent.test.cjs:206` | H y 2 |
| Se cierra el socket de audio del dueño | `:2417-2421` | `tests/remote-agent.test.cjs:778`, `:794` (dueño), `:810` (otro); v2: `tests/remote-agent-v2-keying-review.test.cjs:84` | H y 2 |
| Cierre del agente | `close()` `:2682-2710`: PTT primero, luego `settleStopBeforeClose` `:805` | `tests/remote-agent.test.cjs:221`; `tests/remote-txsafety.test.cjs:292`, `:309`, `:327` | H y 2 |
| Pulsación tardía tras parada o pérdida de control | `ticketRefusal` `:968-974` | `tests/remote-agent-v2.test.cjs:753`; `tests/remote-agent-v2-keying-review.test.cjs:63`, `:132`, `:140`; `tests/remote-keying.test.cjs:19` | 2 |
| Cliente termina (revocado, sesión caducada, desconectado) | `endClient` `:1621-1626` (PTT, luego control, luego flujos) | `tests/remote-agent-v2-keying-review.test.cjs:76`; `tests/remote-agent-v2-review.test.cjs:41`, `:83`; `tests/remote-v2-e2e.test.cjs:88` | 2 |
| Permiso retirado | `reviewClient` `:1629`, `reviewLive` `:1635` | `tests/remote-agent-v2-review.test.cjs:52` | 2 |
| Cambio de red LAN | `checkLan` `:2628-2638` (`releaseTx("red cambiada")`) | `tests/remote-agent-v2.test.cjs:342` | 2 |
| Cliente muerto con SIGKILL | cadena anterior | `tests/remote-v2-e2e.test.cjs:221-279` (corta en menos de 1,6 s) | 2 |
| Error al transmitir (`pttOff("error al transmitir")`) | `:1812` | **sin evidencia de prueba directa** | H y 2 |
| Reinicio del agente | Al reconectar a rigctld se envía una parada | `:1058` y `tests/remote-agent.test.cjs:206`; reinicio completo del proceso: sin evidencia de prueba propia | H y 2 |
| Cambio de operador | En modo heredado solo se cambia de dueño si el anterior lleva ≥ 30 s inactivo; no corta PTT por sí mismo | `:1572`; `tests/remote-agent.test.cjs:253`, `:269` | H |

Notas:

- El latido solo mantiene viva la pulsación que lo posee en v2 (`:1903-1910`, `remote-keying.cjs`; `tests/remote-agent-v2.test.cjs:771`, `:782`, `:794`, `:805`).
- En v2 el latido **no** renueva el control (`:1905-1906`, condición `:1907-1908`). En modo heredado sí, solo con PTT, sintonía o CW activos (`:2173`).
- Las paradas (`ptt:false`, `cwstop`, `amp:standby`) las acepta cualquier sesión válida, incluso sin permisos (`tests/remote-agent-v2-review.test.cjs:16`, `:31`).
- `/api/v2/control/release` solo libera el control si `readTxOff()` da verdadero; si no, responde 503 (`:1649`; `tests/remote-agent-v2-review.test.cjs:59`, `:74`).

## 6. Secuencia de parada

`stopSequence` (`rigctld-client.cjs:507`) envía, con prioridad en la cola: parada del sintonizador, `txOff` crudo y `T 0`.
Las paradas pasan antes que cualquier otro trabajo pendiente.

## 7. Fase 2a: implementado con equipos simulados (rama `feat/phase-2a`)

La TX sigue cerrada en el uso normal: el permiso de TX solo se abre en las pruebas (`tests/helpers`).

| Elemento del diseño | Estado | Evidencia |
|---|---|---|
| Autorizaciones de 2 s renovadas cada 500 ms desde el proceso central, con reloj monotónico; sin una válida el agente interno suelta el PTT | implementado (simulado) | `remote-lease.cjs`; `tests/remote-lease.test.cjs`, `tests/remote-2a-e2e.test.cjs` |
| SEG-01 (permiso de TX), SEG-02 (autorizaciones y corte en todos los casos), SEG-03 (prioridad presencial) | implementado (simulado) | `remote-txpermit.cjs`, `remote-priority.cjs`; `tests/remote-txpermit.test.cjs`, `tests/remote-priority.test.cjs`, `tests/remote-v2-txgate-open.test.cjs` |
| «Recepción confirmada»: dos lecturas reales seguidas, cada una < 1 s, en 5 s | implementado (simulado) | `remote-rxconfirm.cjs`; `tests/remote-rxconfirm.test.cjs` |
| Puerto libre de rigctld elegido por el supervisor | implementado | `remote-central.cjs` (`pickFreePort`); `tests/remote-central.test.cjs` |
| Salto de reloj > 60 s | sin efecto sobre las autorizaciones (reloj monotónico); los avisos por salto quedan para la fase 2b | plan de la fase 2a, «Fase 2b» |
| Uso en persona: nunca se corta; las protecciones del equipo (ROE alta, `rigctld` colgado) sí cortan | implementado (simulado) | `remote-agent.cjs` (`inPersonTx`, `pttOff`); `tests/remote-priority.test.cjs` |
| Protección física independiente (§16.2) | el permiso la exige; falta el hardware y la decisión del propietario | `remote-txpermit.cjs` |
| Antes de abrir la TX (fase 2b) | **pendiente**: guardar en disco la actividad remota y el bloqueo de cada equipo para que sobrevivan a un reinicio del central; soltar el PTT fuera de proceso antes del SIGKILL del agente colgado | `remote-central.cjs` ~`:319`, ~`:406` |
| Cambio de operador por turno (fase 2b) | **planificado, no implementado** | Traspaso |
| Prueba con radios reales | **NOT RUN**: necesita permiso del propietario | — |

El límite de 1 s **se mantiene**. Valen los dos a la vez (diseño §7).

## 8. Contradicción de los 250 ms y regla que gana

- El mandato pedía un latido de 250 ms y umbrales distintos para LAN y Onion.
- La regla vinculante (traspaso, «Reglas que no se pueden cambiar», y el diseño) dice: `HEARTBEAT_TIMEOUT_MS = 1000` no cambia. Las autorizaciones de 2 s/500 ms son solo de la fase 2a.
- No hay umbral Onion: la TX por Tor está excluida por diseño (ver `docs/seguridad/AMENAZAS.md`).
- Los 250 ms existen, pero solo como **período de envío** de la interfaz (`remote-ui.js:788-790`) y del SSE de estado (`remote-agent.cjs:2664`).
- **Gana el diseño y el traspaso: 1000 ms.**
- Medido en una FTX-1: corte entre 0,96 y 1,12 s (`docs/PRUEBAS-Y-RESULTADOS.md` §3.2, según el inventario S6). No repetido aquí.

## 9. Nota: agente Python

`remote-station/` tiene otros valores: `ptt.py:20` `LEASE_SECONDS = 2.0`, `ptt.py:22` `WATCHDOG_INTERVAL = 0.05`, `rotor.py:13` `LEASE_SECONDS = 3.0` (en `remote-station/bricoham_station_agent/`).
Pruebas: `remote-station/tests/test_ptt.py:234`, `remote-station/tests/test_tx_inhibit.py:175`.
Está fuera del alcance de la fase 1 (diseño §11). No debe confundirse con el agente Node.

## 10. Límites y riesgo residual

- Si el proceso del agente muere, el PTT depende de la radio o del hardware (sin evidencia de protección).
- `client.on("disconnect")` solo marca el estado interno; la parada real se envía al reconectar (`remote-agent.cjs:1067`, `:1058`).
- La TX que no inició el agente (panel frontal) no se corta. Coincide con el diseño y es un riesgo residual.
- En modo heredado, `pttOff` no confirma el estado real de la radio.
- No hay prueba directa del corte por «error al transmitir».
- Pruebas con radio real de TX: sin evidencia en esta rama (ver inventario).
