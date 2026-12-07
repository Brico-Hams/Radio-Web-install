# Estación multioperador, fase 2a: proceso central, un agente por equipo y recursos compartidos. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Estado: borrador para revisión del propietario (2026-12-07). Nada de este plan está implementado. Empezar a
implementarlo necesita el permiso del propietario** (traspaso de la fase 1, «Reglas que no se pueden cambiar»).

**Goal:** que un agente v2 maneje varios equipos de varias estaciones, con un control por equipo y un equipo por cliente,
recursos compartidos y recepción confirmada, probado solo con radios simuladas.

**Architecture:** un **proceso central** acepta todas las conexiones de clientes (TLS, sesiones, permisos y control).
Cada equipo tiene un **agente interno**: un proceso hijo creado con `child_process.fork`, que reutiliza
`createRemoteAgent` sin servidor propio y habla con el central solo por IPC. El central renueva cada 500 ms una
autorización que caduca a los 2 s. Sin ella, el agente interno suelta el PTT y rechaza el control. Los recursos
compartidos forman grupos, y la TX de un equipo exige recepción confirmada en todos los demás equipos de su grupo.

**Tech Stack:** Node >= 22 (`node:child_process` `fork` con `serialization: "advanced"`, `node:net`, `node:test`,
`performance.now()`), JavaScript sin dependencias. No se añaden dependencias.

**Spec:** [`docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md`](../specs/2026-11-30-estacion-remota-multioperador-design.md),
secciones 5, 7, 12 (fila 2a) y 16. Fase anterior: [`2026-11-30-estacion-multioperador-fase-1.md`](2026-11-30-estacion-multioperador-fase-1.md)
y [traspaso](../2026-11-30-traspaso-fase-1.md). Paquetes de [`REGISTRO-TAREAS.md`](../../estado/REGISTRO-TAREAS.md):
AG-01, AG-02, AG-03, SEG-01, SEG-02, SEG-03, SEG-07 e INT-02.

## Global Constraints

- **«Ninguna fase autoriza transmitir.»** En la fase 2a se construye y se prueba el permiso de TX, pero en el uso normal
  **sigue siendo imposible transmitir**. `txEnabled` (`remote-agent.cjs:229`) y `--allow-tx` siguen existiendo para el
  modo antiguo, pero en v2 no abren nada: la puerta es `txGate` (`remote-agent.cjs:446`), cerrada por defecto. Los campos
  nuevos `adminTxEnabled`, `physicalProtection` y `noForwardingConfirmed` (por equipo) son **constantes `false` en el
  central, sin ruta, opción ni archivo que los escriba**. Solo una entrada de pruebas en `tests/helpers/` los abre, con
  radios simuladas. `parseArgs` sigue rechazando `--tx-gate`. Activar la TX necesitará otro diseño y otro permiso
  (diseño §12).
- `HEARTBEAT_TIMEOUT_MS = 1000` no cambia. Se aplican los dos límites: 1 s sin señal del cliente **y** 2 s sin
  autorización del central (diseño §7).
- Autorización interna: caduca a los **2000 ms**, se renueva cada **500 ms**, medida con reloj monotónico
  (`performance.now()`), nunca con `Date.now()`.
- «Recepción confirmada»: **dos lecturas seguidas del estado real de la radio, después de la orden de parada, cada una en
  menos de 1000 ms y las dos en 5000 ms como máximo**. Que se acepte la orden, `setRigPtt(false)` o un valor guardado
  **no cuentan** (diseño §5.10).
- Un equipo sin lectura fiable de PTT es **solo recepción** y **bloquea la TX de su grupo** (diseño §5.10).
- **Por defecto, todos los equipos comparten un mismo recurso.** Solo el administrador, en el PC, puede indicar lo
  contrario. Si falta un dato, el equipo sigue en el grupo común (diseño §7).
- Un equipo apagado, sin conexión, en mantenimiento, bloqueado o en estado desconocido **bloquea la TX de todo el grupo**,
  salvo la marca «desconectado físicamente del recurso», que solo pone el administrador en el PC y se borra si el equipo
  vuelve a aparecer, si cambia su configuración o al reiniciar el agente.
- Toda TX que llegue por una entrada que no sea la de la red local elegida se rechaza. La entrada la decide el central
  por el socket que la recibió, nunca un dato del cliente (diseño §9; Tor llega en la fase 4).
- Cada `rigctld` y `rotctld` escucha solo en `127.0.0.1`, en un puerto libre elegido por el supervisor. El modo antiguo
  sigue usando 4532 y 4533.
- Las órdenes de parada se aceptan siempre, desde cualquier sesión válida, y nunca dependen del permiso de TX.
- El modo antiguo no cambia. Todas las pruebas actuales siguen pasando sin cambiar lo que esperan, salvo las que este plan
  nombra explícitamente.
- Claves, códigos, sesiones, PIN, contraseñas, enlaces y datos de REMER nunca aparecen en registros, errores, pruebas,
  mensajes IPC registrados ni capturas.
- Código, comentarios y commits en inglés. Textos para el usuario en los idiomas actuales, con la marca BricoHams.
- Las pruebas usan radios simuladas y carpetas temporales. **No se usan radios reales, Tor ni Internet, y no se hace push
  sin permiso.**

### Ideas tomadas del trabajo de H:\ (solo como casos de prueba)

Las evaluaciones están en [`docs/estado/h-drive/`](../../estado/h-drive/README.md). No se copia código. Se convierten en
pruebas de las tareas 1, 5 y 6: soltar el PTT y releer, y si no confirma, dejar el equipo `blocked` hasta que lo
desbloquee el administrador; comprobar la cancelación antes de cada paso del arranque de TX; un token revocado deja de
mantener la TX cuando caduca la autorización; lista blanca de líneas hacia `rigctld` (ya existe en `isReceiveLine`).

### Qué queda para otras fases

- **Fase 2b:** turnos, reservas, cuadro de mandos, responsables, avisos de inactividad (10 min + 1 min) y saltos de reloj
  de más de 60 s (diseño §6.12). Las autorizaciones de la fase 2a ya usan reloj monotónico, así que un salto de reloj no
  las alarga ni las acorta.
- **Fase 3:** QR. **Fase 4:** Tor.
- **Activar la TX en el uso normal:** otro diseño y otro permiso.

## Review Focus

1. **Muere el proceso central con un PTT simulado activo:** cada agente interno lo suelta en 2 s como máximo y queda
   bloqueado. Al volver el central, ningún equipo se puede controlar hasta confirmar la recepción (tareas 6 y 8).
2. **Dos clientes piden a la vez la TX en dos equipos del mismo grupo:** solo uno la consigue, también con las peticiones
   entrelazadas a mitad de la reserva (tareas 3 y 8).
3. **La segunda lectura de la recepción tarda 1,2 s o devuelve una respuesta atrasada de la primera:** no se confirma la
   recepción (tarea 1).
4. **Un cliente con dos sesiones intenta controlar dos equipos de estaciones distintas del mismo agente:** el segundo se
   rechaza, porque se cuenta por cliente, no por sesión (tarea 4).
5. **El agente interno de un equipo se cuelga sin cerrarse** (no responde a IPC): el central deja de renovar su
   autorización, lo trata como sin conexión y bloquea la TX de su grupo (tareas 7 y 8).

## Estructura de archivos

| Archivo | Función |
|---|---|
| `remote-rxconfirm.cjs` (nuevo) | Recepción confirmada con dos lecturas |
| `remote-lease.cjs` (nuevo) | Autorizaciones internas de 2 s renovadas cada 500 ms |
| `remote-resources.cjs` (nuevo) | Grupos de recursos y reserva de TX de un grupo |
| `remote-control.cjs` (nuevo) | Un control por equipo y un equipo por cliente |
| `remote-txpermit.cjs` (nuevo) | Las condiciones del permiso para transmitir (diseño §7 y §16.2) |
| `remote-priority.cjs` (nuevo) | Uso en persona y bloqueo del grupo (diseño §16.3) |
| `remote-radio-agent.cjs` (nuevo) | Entrada del proceso hijo de cada equipo y su protocolo IPC |
| `remote-central.cjs` (nuevo) | Supervisor de agentes internos, puertos libres y estado de cada equipo |
| `remote-v2-routes.cjs` (nuevo) | La tabla de rutas v2 (`V2_ROUTES`, `V2_PUBLIC_FIELDS`), sacada de `remote-agent.cjs` |
| `scripts/check-secrets.cjs` (nuevo) | Escáner de secretos para el repositorio y los registros de prueba |
| `remote-agent.cjs`, `remote-station.cjs`, `remote-admin.cjs`, `remote-access.cjs`, `remote-access-backup.cjs`, `rigctld-client.cjs` (cambian) | Integración |
| `tests/helpers/remote-v2.cjs`, `tests/helpers/remote-2a.cjs` (nuevo) | Radios simuladas y arranque de un central con varios equipos |

Cada tarea añade sus archivos nuevos a `test` y `check` de `package.json`, a `scripts/build-installers.sh`, a
`tests/installers.test.cjs` y a las listas de `server.cjs`. Antes de cada commit: **las pruebas de la tarea, `npm test` y
`npm run check`**. Todas deben pasar, y el número de pruebas debe aumentar. Cada prueba que hable con un proceso o un
socket lleva un límite de tiempo propio, para que una protección quitada haga fallar la prueba en vez de colgarla (T9-2).

---

### Task 1: Recepción confirmada

**Files:** Create `remote-rxconfirm.cjs`, `tests/remote-rxconfirm.test.cjs`; Modify `remote-agent.cjs` (`releaseControl`,
`endTune`, `hamlibTuneWatch`), `rigctld-client.cjs` (lectura sin reutilizar respuestas), `tests/helpers/remote-v2.cjs`

**Interfaces — Consumes:** `readTxOff()` (`remote-agent.cjs:850`). **Produces:**
- `confirmRx(readOnce, { now = () => performance.now(), readTimeoutMs = 1000, windowMs = 5000 }): Promise<{ ok: true } | { ok: false, reason: "tx" | "unreadable" | "slow" | "window" }>`
  en `remote-rxconfirm.cjs`. `readOnce(): Promise<true | false | null>` hace **una lectura nueva** a la radio
  (`true` = recepción).
- En `remote-agent.cjs`, `readTxOffConfirmed(): Promise<{ ok, reason }>` sustituye a `readTxOff()` en sus tres usos.
- `fakeRigctld()` del helper v2 añade `rig.delays.t`, `rig.delays.TX` (ms), `rig.errors.t` (código `RPRT`) y
  `rig.holdNth(pattern, n, ms)`, que retrasa `ms` la respuesta a la línea número `n` que case con `pattern`. Las
  pruebas cubren las dos fuentes de lectura: la CAT (`TX;`) y la de Hamlib (`t`).

Lee hasta conseguir dos `true` seguidos. Una lectura que tarda más de `readTimeoutMs` o devuelve `null` reinicia la
cuenta; un `false` también. Si se pasa de `windowMs` desde la primera lectura, termina con `ok: false`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("two fresh RX reads in time confirm", async () => {
  assert.deepEqual(await confirmRx(reads([true, true])), { ok: true });
});
test("one read is not enough and a TX read restarts the count", async () => {
  assert.deepEqual(await confirmRx(reads([true, false, true, true])), { ok: true });
  assert.equal((await confirmRx(reads([true]), { windowMs: 50 })).ok, false);
});
test("a read slower than 1 s does not count", async () => {
  const r = await confirmRx(slowReads([[true, 0], [true, 1200]]), { windowMs: 1500 });
  assert.equal(r.ok, false);
});
test("both reads must land within 5 s", async () => {
  assert.equal((await confirmRx(slowReads(Array(12).fill([null, 400])))).reason, "window");
});
// Agent level, simulated radio:
test("release keeps control with 503 when the second read is late", async () => {
  rig.delays.TX = 0; await freq(a);
  rig.holdNth(/TX;/, 2, 1200);
  const res = await call("POST", "/api/v2/control/release", { token: a.token });
  assert.equal(res.status, 503);
  assert.match(res.body.error, /No se ha confirmado la recepción/);
});
test("Hamlib strict read: a late second 't' reply keeps control", async () => {
  rig.holdNth(/^t$/, 2, 1200); /* no CAT txState */ assert.equal((await release(a)).status, 503);
});
test("a stale reply of the first read is never counted as the second", async () => { /* abandon + ghost TTL */ });
test("setRigPtt(false) and the cached rig.ptt never confirm RX", async () => { /* pttReply = "garbage" → 503 */ });
```

- [ ] **Step 2:** `node --test tests/remote-rxconfirm.test.cjs tests/remote-agent-v2-review.test.cjs` → FAIL.
- [ ] **Step 3:** implementar `confirmRx` y `readTxOffConfirmed`. Las respuestas atrasadas se descartan con el
  mecanismo actual (`abandon`, `GHOST_TTL_MS`); cada lectura lleva su propia petición. Las pruebas P3 y P3b siguen
  pasando con el mismo código 503 y el mismo texto.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): confirm RX with two fresh reads before releasing`.

### Task 2: Autorizaciones internas

**Files:** Create `remote-lease.cjs`, `tests/remote-lease.test.cjs`

**Interfaces — Produces:**
- `LEASE_TTL_MS = 2000`, `LEASE_RENEW_MS = 500`.
- `createLeaseIssuer({ send, now, setInterval })` (central): `grant(radioId, { clientId, controlGen })`,
  `revoke(radioId)`, `stop()`. Envía cada 500 ms `{ type: "lease", radioId, clientId, controlGen, seq }` con `seq`
  creciente por equipo. `revoke` envía `{ type: "lease", radioId, clientId: null, seq }` en el acto.
- `createLeaseHolder({ radioId, now })` (agente interno): `accept(msg): boolean`, `valid(): { clientId, controlGen } | null`.
  Rechaza otro `radioId` y un `seq` no mayor que el último. `valid()` devuelve `null` si han pasado 2000 ms desde el
  último `accept` válido, o si el último mensaje tenía `clientId: null`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("a lease lives 2 s without renewals", () => {
  const h = createLeaseHolder({ radioId: "r1", now: clock.now });
  h.accept({ type: "lease", radioId: "r1", clientId: "c1", controlGen: 3, seq: 1 });
  clock.advance(1999); assert.deepEqual(h.valid(), { clientId: "c1", controlGen: 3 });
  clock.advance(1); assert.equal(h.valid(), null);
});
test("replayed, reordered or foreign leases are ignored", () => {
  h.accept(lease({ seq: 5 })); assert.equal(h.accept(lease({ seq: 5 })), false);
  assert.equal(h.accept(lease({ seq: 4 })), false);
  assert.equal(h.accept(lease({ radioId: "r2", seq: 9 })), false);
});
test("the issuer renews every 500 ms and revokes at once", () => { /* fake timers: 4 sends in 2 s; revoke → null now */ });
test("wall clock jumps do not stretch a lease", () => { /* Date.now += 1h; holder still uses now() */ });
```

- [ ] **Step 2:** `node --test tests/remote-lease.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. Sin firma: el canal IPC solo lo abre el central con su hijo.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): add 2 s internal control leases renewed every 500 ms`.

### Task 3: Grupos de recursos

**Files:** Create `remote-resources.cjs`, `tests/remote-resources.test.cjs`; Modify `remote-access.cjs` (guardar los
recursos de cada equipo y la marca de aislamiento), `remote-access-backup.cjs` (las copias los incluyen)

**Interfaces — Produces:**
- Datos guardados por equipo: `{ radioId, resources: string[] | null, isolated: boolean }`. `resources: null` significa
  «falta el dato». Solo `remote-admin.cjs` (en el PC) los cambia.
- `groupsOf(radios): string[][]` en `remote-resources.cjs`. Une dos equipos si comparten un recurso, también a través de
  un tercero. **`resources: null` (falta el dato) significa «comparte con todos los equipos no aislados»**, así que une
  a todos ellos en un grupo. `isolated: true` significa «el administrador confirmó en el PC que esta lista está
  completa». **Sin `isolated: true`, la lista se considera incompleta** y el equipo va al grupo común, aunque tenga
  recursos. `isolated: true` con `resources: null` no es válido y se trata como grupo común. Solo `isolated: true` con
  una lista (aunque esté vacía) deja que el equipo forme grupo únicamente por sus recursos.
- `createGroupTx({ groupsOf: () => string[][] })`: `tryBegin(radioId, states): { ok: true } | { ok: false, reason }`,
  `end(radioId)`. `states` es un `Map<radioId, { state, rxConfirmedAt, disconnectedMark }>`. Reserva **todo el grupo en
  una sola operación síncrona**. Rechaza si otro equipo del grupo transmite o no está en `"rx"` confirmado, salvo
  `disconnectedMark`.
- Estados de un equipo: `"unknown" | "rx" | "tx" | "rx-only" | "blocked" | "offline" | "maintenance"`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("by default every radio is in one group", () => {
  assert.deepEqual(groupsOf([r("a"), r("b"), r("c")]), [["a", "b", "c"]]);
});
test("shared resources join groups transitively and missing data stays common", () => {
  const g = groupsOf([r("a", ["ant1"]), r("b", ["ant1", "amp"]), r("c", ["amp"]), r("d", null), r("e", ["ant9"], true)]);
  assert.deepEqual(sorted(g), [["a", "b", "c", "d"], ["e"]]);
});
test("only admin-confirmed complete lists split groups", () => {
  assert.deepEqual(sorted(groupsOf([r("a", ["x"], true), r("b", ["y"], true)])), [["a"], ["b"]]);
  assert.deepEqual(sorted(groupsOf([r("a", ["x"]), r("b", ["y"])])), [["a", "b"]]);
  assert.deepEqual(sorted(groupsOf([r("a", null, true), r("b", ["y"])])), [["a", "b"]]);
});
test("never two TX in a group", () => {
  assert.equal(tx.tryBegin("a", allRx).ok, true);
  assert.equal(tx.tryBegin("b", allRx).ok, false);
  tx.end("a"); assert.equal(tx.tryBegin("b", allRx).ok, true);
});
test("an offline, unknown, rx-only or maintenance radio blocks its group", () => {
  for (const s of ["offline", "unknown", "rx-only", "maintenance", "blocked"]) {
    assert.equal(tx.tryBegin("a", states({ b: s })).ok, false, s);
  }
  assert.equal(tx.tryBegin("a", states({ b: "offline", bMark: true })).ok, true);
});
```

  Añadir: la marca de desconexión se borra al reaparecer el equipo, al cambiar su configuración y al reiniciar (no se
  guarda); una copia restaurada no trae la marca; dos `tryBegin` entrelazados en el mismo tick solo dan uno.
- [ ] **Step 2:** `node --test tests/remote-resources.test.cjs tests/remote-access.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. `buildSignalPath` no se usa para crear los grupos (diseño §7).
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): model shared-resource groups and reserve TX per group`.

### Task 4: Tabla de control

**Files:** Create `remote-control.cjs`, `tests/remote-control.test.cjs`

**Interfaces — Produces:** `createControlTable({ now })` con:
- `claim(clientId, radioId, { stateOf }): { ok: true, controlGen } | { ok: false, reason: "busy" | "other-radio" | "not-controllable" }`.
  Un control por equipo; **un equipo por `clientId`** en todo el agente, sin mirar sesiones ni ventanas. Solo se puede
  controlar un equipo en `"rx"` o `"rx-only"`.
- `holder(radioId): { clientId, controlGen } | null`, `radioOf(clientId): string | null`.
- `beginSwitch(clientId)`: marca que el cliente deja su equipo. `finishRelease(clientId, { confirmed })`: si
  `confirmed`, quita el control; si no, el equipo pasa a `"blocked"` y se mantiene el control para que nadie lo tome.
- `drop(radioId, reason)`: retira el control (administrador, anulación, desconexión).
- `onChange(fn)`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("one control per radio and one radio per client", () => {
  assert.equal(t.claim("c1", "r1", rx).ok, true);
  assert.equal(t.claim("c2", "r1", rx).reason, "busy");
  assert.equal(t.claim("c1", "r2", rx).reason, "other-radio");
  assert.equal(t.claim("c2", "r2", rx).ok, true);
});
test("switching radios needs confirmed RX on the first", () => {
  t.claim("c1", "r1", rx); t.beginSwitch("c1"); t.finishRelease("c1", { confirmed: false });
  assert.equal(t.claim("c1", "r2", rx).reason, "other-radio");
});
test("unknown, blocked and offline radios cannot be controlled", () => { /* ... */ });
```

- [ ] **Step 2:** `node --test tests/remote-control.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. Todo síncrono: el central es un solo hilo, así que no hay carreras entre `claim`.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): enforce one control per radio and one radio per client`.

### Task 5: Permiso para transmitir

**Files:** Create `remote-txpermit.cjs`, `tests/remote-txpermit.test.cjs`

**Interfaces — Consumes:** tareas 3 y 4. **Produces:**
`txPermit(input): null | string` (texto del rechazo para el usuario). `input`:
`{ radio: { adminTxEnabled, physicalProtection: { txTimeLimitOrCutoff, groupInterlock }, noForwardingConfirmed }, groupShared, entry, client: { active, operatorId }, controlHolder, permission: { transmit, bands, maxPowerW }, request: { band, powerW }, groupTx: { ok, reason }, existingGuards: null | string }`.
Todo es **por equipo**. Comprueba, en este orden, las condiciones del diseño §7: TX activada por el administrador para
ese equipo; cliente activo con el control y `entry === "lan"`; permiso y límites del operador; reserva del grupo;
protecciones actuales (`existingGuards`, el resultado de `txRefusal` de hoy); protecciones físicas del §16.2 (límite de
tiempo propio o corte físico, y además bloqueo físico entre equipos si `groupShared`); y la confirmación del §9 de que no
hay reenvíos a la red local. Devuelve el primer rechazo. **En la fase 2a estos campos son reservados y siempre `false`
fuera de las pruebas.** No sustituyen a la protección física: solo registran que el administrador la comprobó en
persona, y su ruta de escritura pertenece al diseño futuro de la TX.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("every condition alone refuses TX", () => {
  for (const [field, bad] of CONDITIONS) assert.notEqual(txPermit({ ...ALL_OK, [field]: bad }), null, field);
  assert.equal(txPermit(ALL_OK), null);
});
test("TX over any entry other than the LAN is refused", () => {
  for (const entry of ["tor", "relay", "unknown", undefined]) assert.notEqual(txPermit({ ...ALL_OK, entry }), null);
});
test("a booking or a permission never widens band or power limits", () => { /* request.powerW > maxPowerW → refused */ });
test("nothing in production opens TX in v2", async () => {
  assert.throws(() => parseArgs(["--tx-gate"]));
  // adminTxEnabled etc. in the file must be ignored: they are not configuration fields.
  const env = await startV2({ txEnabled: true, allowTx: true, config: { adminTxEnabled: true, physicalProtection: true } });
  assert.equal((await env.cmd({ cmd: "ptt", value: true, window: W1, press: 1 })).status, 403);
  assert.deepEqual(keyingLines(env.rig), []);
});
```

- [ ] **Step 2:** `node --test tests/remote-txpermit.test.cjs` → FAIL.
- [ ] **Step 3:** implementar como función pura, sin estado.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): check every TX permit condition from the design`.

### Task 6: Agente interno de cada equipo

**Files:** Create `remote-radio-agent.cjs`, `tests/remote-radio-agent.test.cjs`,
`tests/helpers/remote-radio-agent-test-entry.cjs`; Modify `remote-agent.cjs`
(opción `role: "radio"`, `watchTx`, `ticketRefusal`, `keyRadio`, `txGate`), `tests/helpers/remote-v2.cjs`

**Interfaces — Consumes:** tareas 1, 2 y 5. **Produces:**
- `createRemoteAgent({ role: "radio", radioId, rigctldPort, ipc, ... })`: no abre ningún puerto ni crea `auth`; confía en
  la identidad que llega del central.
- Mensajes del central al hijo: `lease` (tarea 2), `{ type: "call", id, route, method, clientId, permission, body }`
  (incluye `POST /api/heartbeat` con `{ window, press }`, que el hijo valida igual que hoy), `{ type: "stop", id }`,
  `{ type: "confirm-rx", id }`, `{ type: "tx-permit", radioId, verdict }`.
- Mensajes del hijo al central: `{ type: "reply", id, status, body }`,
  `{ type: "state", radioId, state, ptt, agentTx: boolean, rxConfirmedAt: number | null, snapshot }`
  (`ptt && !agentTx` es TX en persona, tarea 9), `{ type: "audio", radioId, frame: Buffer }`,
  `{ type: "ready", radioId, pttReadable: boolean }`.
- **Audio de TX del cliente: fuera de la fase 2a.** El central rechaza el audio de TX, como en la fase 1.
- `remote-radio-agent.cjs`: entrada para `fork`. Lee `radioId`, `configDir` y la configuración de su radio de
  `process.argv`; lanza y cierra **su propio `rigctld`** en el puerto que le da el supervisor (diseño §7). Nunca lee
  claves ni el almacén de accesos. **Ignora cualquier opción de pruebas** y cualquier `tx-permit` abierto: en la fase 2a,
  solo la entrada de pruebas `tests/helpers/remote-radio-agent-test-entry.cjs` acepta un `tx-permit` con veredicto `null`.

Reglas del hijo:
1. Arranca en `"unknown"`: envía la parada (`runStop`), confirma la recepción (tarea 1) y solo entonces pasa a `"rx"`.
   Si no puede, queda `"blocked"`. Si la radio no ofrece lectura fiable, `"rx-only"`, y nunca escribe líneas de TX.
2. Sin autorización válida (`leaseHolder.valid() === null`) suelta, en el siguiente ciclo de `watchTx` (100 ms), **el
   PTT que inició el agente**, y rechaza todo lo que no sea parada o lectura. Un PTT que no inició el agente es TX en
   persona: no se corta (diseño §16.3) y se informa con `state`.
3. `txGate` del hijo devuelve el último `tx-permit` del central, y caduca con la autorización.
4. `process.on("disconnect")`: suelta el PTT del agente, envía la parada y deja de aceptar órdenes. Cierra su
   `rigctld` y sale cuando confirma la recepción o a los 5 s.
5. El límite de 1 s sin señal del cliente sigue en el hijo, sin cambios.

- [ ] **Step 1: Escribir las pruebas que fallan** (hijo arrancado en el mismo proceso con un `ipc` falso, y otra vez con
  `fork` real):

```js
test("a new radio agent starts unknown and only reaches rx after confirmed RX", async () => {
  const kid = await startRadio({ rig }); assert.equal(kid.firstState, "unknown");
  await waitFor(() => kid.state === "rx");
});
test("without a lease the radio agent releases PTT within 2.5 s", async () => {
  const kid = await startRadio({ rig, testTxOpen: true }); kid.lease("c1"); await kid.keyPtt("c1");
  kid.stopLeases(); await waitFor(() => rig.ptt === 0, 2500);
});
test("lease loss never cuts in-person TX", async () => {
  const kid = await startRadio({ rig }); rig.ptt = 1; kid.stopLeases(); await sleep(2500);
  assert.equal(rig.ptt, 1); assert.equal(kid.lastState.agentTx, false);
});
test("the production entry ignores test options and open tx-permits", async () => {
  const kid = await forkRadio({ rig, entry: "remote-radio-agent.cjs", testTxOpen: true });
  kid.send({ type: "tx-permit", radioId: kid.radioId, verdict: null }); await kid.keyPtt("c1");
  assert.deepEqual(keyingLines(rig), []);
});
test("the client's 1 s heartbeat limit still applies through the central", async () => { /* heartbeat via call */ });
test("a revoked client stops holding TX when its lease ends", async () => { /* idea from H:\ */ });
test("losing the IPC channel releases PTT and blocks", async () => {
  const kid = await forkRadio({ rig, testTxOpen: true }); kid.lease("c1"); await kid.keyPtt("c1");
  kid.process.disconnect(); await waitFor(() => rig.ptt === 0, 2500);
});
test("a radio without a reliable PTT read is rx-only and never writes TX lines", async () => {
  rig.pttReply = "garbage"; const kid = await startRadio({ rig });
  await waitFor(() => kid.state === "rx-only"); await kid.keyPtt("c1");
  assert.deepEqual(keyingLines(rig), []);
});
test("a failed stop leaves the radio blocked", async () => { /* idea from H:\: T 0 never confirmed */ });
test("a cancelled TX start always ends with PTT off", async () => { /* idea from H:\: cancel between steps */ });
```

- [ ] **Step 2:** `node --test tests/remote-radio-agent.test.cjs tests/remote-agent-v2*.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. El modo `role: "radio"` solo cambia la entrada y la salida: `handleV2Command`,
  `releaseControl`, `runStop` y `watchTx` son los mismos. `testTxOpen` solo lo entiende la entrada de pruebas de
  `tests/helpers/`, que el instalador no incluye; `tests/installers.test.cjs` comprueba que no se empaqueta.
- [ ] **Step 4:** PASS, y las pruebas v2 de la fase 1 siguen pasando sin cambios.
- [ ] **Step 5:** commit `feat(remote): run each radio in its own agent process over IPC`.

### Task 7: Supervisor y puertos libres

**Files:** Create `remote-central.cjs` (parte de supervisor), `tests/remote-central.test.cjs`; Modify
`remote-station.cjs` (`buildPlan`, `createStation`, `emergencyStop`), `tests/remote-station.test.cjs`

**Interfaces — Consumes:** tarea 6. **Produces:**
- `remote-station.json` en v2 acepta `radios: [{ id, model, path, baud, setConf }]`. Sin `radios`, se usa la radio actual
  con `id` `"main"`.
- `pickFreePort(): Promise<number>` (escucha en `127.0.0.1:0`, lee el puerto y cierra). Si `rigctld` no puede usarlo, se
  elige otro, hasta 5 intentos.
- `createSupervisor({ radios, fork, log })`: `start()`, `stop()`, `stateOf(radioId)`, `onState(fn)`,
  `send(radioId, msg)`. Por cada equipo elige el puerto y arranca un hijo de la tarea 6, que lanza su propio `rigctld`.
- Al arrancar, el supervisor busca y cierra los `rigctld` y los hijos que hayan quedado de un central anterior (por un
  archivo de PID en la carpeta de configuración). **No arranca un equipo hasta que su hijo anterior haya salido**, para
  que dos procesos no abran la misma radio.
- Un hijo que se cierra se vuelve a iniciar (con el retroceso de `createManaged`). Mientras tanto, el equipo está
  `"offline"`. Un hijo que no responde a IPC en 1500 ms también se trata como `"offline"` y se reinicia con SIGKILL.
- `emergencyStop` tiene un `lastRestartAt` por equipo.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("each radio gets its own free loopback port, never 4532 in v2", async () => {
  const s = await startSupervisor({ radios: ["r1", "r2", "r3"] });
  const ports = s.spawned.filter(x => x.command === "rigctld").map(x => portArg(x.args));
  assert.equal(new Set(ports).size, 3); for (const p of ports) assert.notEqual(p, 4532);
  for (const x of s.spawned) assert.ok(x.args.includes("127.0.0.1"));
});
test("a crashed radio agent goes offline, restarts unknown and others keep running", async () => { /* ... */ });
test("a hung radio agent is killed and marked offline within 1.5 s", async () => { /* child ignores IPC */ });
test("stopping the station leaves no child process or port behind", async () => { /* ... */ });
test("after SIGKILL of the central, the next central waits for old children and never opens a radio twice", async () => { /* ... */ });
test("legacy mode still uses 4532", () => { /* unchanged expectations */ });
```

  Las pruebas que hoy fijan 4532 (`tests/remote-station.test.cjs:157`, `:163`, `:224`) siguen igual para el modo antiguo.
  Se añaden sus equivalentes v2.
- [ ] **Step 2:** `node --test tests/remote-central.test.cjs tests/remote-station.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. Un puerto libre que coincida con el elegido para la administración o el cliente
  (`remote-admin.cjs:22`, `remote-client.cjs:73`) se descarta.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): supervise one agent and rigctld per radio on free ports`.

### Task 8: Proceso central

**Files:** Create `remote-v2-routes.cjs`, `tests/remote-central-routes.test.cjs`, `tests/helpers/remote-2a.cjs`; Modify
`remote-central.cjs`, `remote-agent.cjs` (la parte v2 de `handleV2`, `identifyClient`, `snapshot`, eventos y audio pasa
al central), `remote-admin.cjs` (desbloquear un equipo, marca de desconexión, recursos), `remote-station.cjs`

**Interfaces — Consumes:** tareas 2 a 7. **Produces:**
- El central escucha en la dirección de la red local elegida (como hoy el agente v2), con la misma TLS, sesiones,
  permisos y tabla de rutas. `V2_ROUTES` y `V2_PUBLIC_FIELDS` pasan a `remote-v2-routes.cjs`, y la prueba de tabla
  (`tests/remote-agent-v2.test.cjs:452`) los lee de ahí.
- Las rutas de un equipo aceptan `?radio=<id>`. Sin ese parámetro, solo si la estación tiene un equipo, se usa ese. Así
  los clientes de la fase 1 siguen funcionando.
- `GET /api/v2/stations` devuelve todas las estaciones y equipos que el cliente puede escuchar, con `state` de cada uno.
- `POST /api/v2/control/claim?radio=<id>` (nueva, permiso `control`): usa la tabla de la tarea 4 y emite la autorización
  (tarea 2). `POST /api/v2/control/release` confirma la recepción en el hijo antes de quitar el control.
- **El control se mantiene mientras el cliente siga conectado** (alguna sesión viva con un flujo de eventos abierto),
  aunque solo escuche. Si no tiene ninguna conexión durante 30 s, se retira (diseño §5.8). Sustituye en v2 a
  `CONTROL_IDLE_MS`.
- Antes de cada orden de TX, el central calcula `txPermit` (tarea 5) con la reserva del grupo (tarea 3) y envía el
  resultado al hijo como `tx-permit`. La entrada (`"lan"`) la pone el central según el socket.
- Un audio por cliente en todo el agente (diseño §5.5). Los eventos de cada equipo se filtran por permiso, como hoy.
- Accesorios y rotores: denegados por defecto; mientras un equipo del grupo transmite, no se cambia ningún enchufe ni
  recurso y no se mueve un rotor compartido; solo un cliente con el control de un equipo del grupo mueve su rotor; las
  paradas se aceptan siempre.
- Si un hijo se queda `"offline"`, el central deja de renovar su autorización y su grupo no puede transmitir.
- Página de administración (solo `127.0.0.1`, con el PIN): retirar el control de un equipo (soltando antes el PTT y
  registrándolo, diseño §5.7), desbloquear un equipo **después** de confirmar la recepción,
  poner o quitar la marca «desconectado físicamente», y fijar los recursos de cada equipo. Nada de esto activa la TX.
- **Inyección solo en pruebas:** `createCentral({ ... , fork, txPermit })`. En el uso normal, `remote-central.cjs`
  construye su `fork` (con `remote-radio-agent.cjs`) y usa `txPermit` con los campos reservados en `false`, **sin
  aceptar opciones que los cambien**: si recibe `fork` o `txPermit` desde `main()`, la línea de comandos o la
  configuración, no arranca. Solo `tests/helpers/remote-2a.cjs` llama a `createCentral` directamente con un `txPermit`
  de prueba y la entrada de pruebas del hijo. La opción de prueba se llama `testTxPermit` en el helper (antes
  `testTxOpen`).
- **Los clientes de escritorio y Android no usan todavía `?radio=` ni `/control/claim`**: siguen con un equipo por
  estación. Elegir equipo en los clientes queda para la fase 2b, con el cuadro de mandos.
- `tests/helpers/remote-2a.cjs`: `startCentral({ stations: [{ id, radios: [...] }], resources })` arranca un central real
  con un `fakeRigctld` por equipo y devuelve lo mismo que `startV2` más `rigs` y `radio(id)`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("3 radios in 2 stations: one control per radio and one radio per client", async () => {
  const env = await startCentral(THREE_RADIOS_TWO_STATIONS);
  assert.equal((await env.claim(env.a, "s1r1")).status, 200);
  assert.equal((await env.claim(env.b, "s1r1")).status, 409);
  assert.equal((await env.claim(env.a, "s2r1")).status, 409);
  assert.equal((await env.claim(env.b, "s2r1")).status, 200);
});
test("a client with two sessions still controls one radio", async () => { /* Review Focus 4 */ });
test("never two TX in a group, also with interleaved requests", async () => {
  const env = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, testTxPermit: true });
  const [x, y] = await Promise.all([env.ptt(env.a, "s1r1"), env.ptt(env.b, "s2r1")]);
  assert.equal([x, y].filter(r => r.status === 200).length, 1);
});
test("an offline radio blocks TX of its group", async () => { env.rigs.s1r2.close(); /* ptt on s1r1 → 403 */ });
test("killing the central releases every PTT within 2 s and radios restart unknown", async () => { /* Review Focus 1 */ });
test("a hung radio agent blocks TX of its group", async () => { /* Review Focus 5 */ });
test("phase 1 single-radio clients keep working without ?radio", async () => { /* ... */ });
test("the production central ignores injected fork and txPermit", async () => { /* main() / config → refuses to start */ });
test("in normal use no request can ever key a radio", async () => {
  const env = await startCentral({ ...THREE_RADIOS_TWO_STATIONS, permission: { control: true, transmit: true } });
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.equal((await env.cmd(body, env.a, { radio: "s1r1" })).status, 403);
  }
  for (const rig of Object.values(env.rigs)) assert.deepEqual(keyingLines(rig), []);
});
```

  Añadir: el control se mantiene mientras el cliente escucha y se retira a los 30 s sin conexión; anular un cliente
  libera el PTT antes de quitar el control; un equipo bloqueado solo lo desbloquea el administrador y solo tras confirmar
  la recepción; el rotor compartido no se mueve mientras otro equipo del grupo transmite, pero la parada sí.
- [ ] **Step 2:** `node --test tests/remote-central-routes.test.cjs tests/remote-agent-v2*.test.cjs tests/remote-v2-e2e.test.cjs` → FAIL.
- [ ] **Step 3:** implementar. El agente v2 de un solo equipo pasa a ser un central con un hijo: no quedan dos caminos v2.
- [ ] **Step 4:** PASS, y todas las pruebas de la fase 1 siguen pasando. Si alguna necesita cambiar lo que espera, se
  explica en el commit y en la revisión.
- [ ] **Step 5:** commit `feat(remote): add the central process for several radios and stations`.

### Task 9: Uso en persona

**Files:** Create `remote-priority.cjs`, `tests/remote-priority.test.cjs`; Modify `remote-central.cjs`

**Interfaces — Consumes:** tareas 3 y 8. **Produces:** `onLocalTx(radioId, { groups, agentTx }): { block: string[], stop: string[], log }`.
Cuando un hijo ve PTT activo que **no** inició el agente: no lo corta; bloquea la TX remota de todo su grupo; si otro
equipo del grupo transmite por orden del agente, lo detiene; registra y avisa (diseño §16.3). Si toca un cambio de
control, no se entrega hasta confirmar la recepción.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("local TX is never cut and blocks remote TX of the group", async () => {
  env.rigs.s1r2.ptt = 1;
  await waitFor(() => env.stateOf("s1r2") === "tx");
  assert.equal((await env.ptt(env.a, "s1r1")).status, 403);
  assert.equal(env.rigs.s1r2.ptt, 1);
});
test("the agent stops its own TX on another radio of the group", async () => { /* testTxPermit */ });
```

- [ ] **Step 2:** `node --test tests/remote-priority.test.cjs` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): give in-person TX priority and block the remote group`.

### Task 10: Pendientes de la fase 1 que afectan a la TX (no son requisitos del §12)

**Files:** Modify `remote-admin.cjs`, `remote-access-backup.cjs`, `remote-client.cjs`, `RemoteShackV2.kt` (o el archivo
de Android que guarde la espera), y sus pruebas

Cada punto viene del [traspaso](../2026-11-30-traspaso-fase-1.md):
1. **H7:** el primer PIN solo se crea con un código de un solo uso mostrado en la consola del PC.
2. **H8:** el bloqueo de configuración también detecta un agente del modo antiguo en marcha; activar o restaurar se
   rechaza mientras exista.
3. **Restaurar:** se vuelven a comprobar los permisos, y `transmit: true` de una copia se guarda como `false`.
4. **T7-5 y T8-1:** el cliente de escritorio y Android guardan en disco qué agente tiene su control, para soltarlo tras
   un reinicio antes de abrir otro.
5. **B1:** la espera de 35 s de Android se borra cada vez que se alcanza el agente y no se aplica ante un 503.
6. **CW:** la parada de CW usa el perfil de la radio (por ejemplo, `KY` en la FTX-1), probado con la radio simulada.
7. **TX con la puerta abierta:** una prueba abre la TX con permiso (radio simulada) y comprueba una por una todas las
   protecciones de la fase 1.

- [ ] **Step 1:** escribir una prueba que falle para cada punto.
- [ ] **Step 2:** ejecutarlas → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS, `npm test`, `npm run check` y las pruebas de Android.
- [ ] **Step 5:** commit `fix(remote): close phase 1 follow-ups before any TX path exists`.

### Task 11: Escáner de secretos (paquete SEG-07, pendiente de la fase 1)

**Files:** Create `scripts/check-secrets.cjs`, `tests/secrets-scan.test.cjs`; Modify `package.json` (`check`)

**Interfaces — Produces:** `scanText(text, { name }): Array<{ name, line, kind }>` y la orden
`node scripts/check-secrets.cjs [rutas...]` (sale con 1 si encuentra algo). Busca claves PEM privadas, cadenas
`radicodex-remote://pair` con fragmento, tokens `Bearer` de más de 20 caracteres, y los valores que las pruebas registran
como secretos (la E2E le pasa su lista). Los datos de REMER se detectan por las marcas que ya usa el proyecto.

- [ ] **Step 1:** pruebas con un texto limpio, uno con cada tipo de secreto y uno con un falso positivo conocido (una
  huella SPKI pública, que no es secreta).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS, y `npm run check` lo ejecuta sobre el repositorio.
- [ ] **Step 5:** commit `chore(security): scan the repo and test logs for secrets`.

### Task 12: Prueba completa, mutaciones y documentación

**Files:** Create `tests/remote-2a-e2e.test.cjs`; Modify `docs/REMOTE_STATION.md` y traducciones,
`docs/seguridad/VIGILANTE.md` (§7 deja de ser «planificado»), `docs/seguridad/AMENAZAS.md`,
`docs/estado/REGISTRO-TAREAS.md`, `docs/superpowers/2026-11-30-traspaso-fase-1.md` (estado de la fase 2a)

- [ ] **Step 1:** pruebas con procesos reales (central, tres hijos, dos clientes de escritorio) y radios simuladas:
  1. 3 equipos en 2 estaciones: un control por equipo y cliente; nunca dos TX en un grupo.
  2. Un equipo sin conexión bloquea la TX del grupo.
  3. Al matar con SIGKILL cada proceso (central, cada hijo, cada `rigctld`, cada cliente), se confirma la recepción o el
     equipo queda bloqueado. Ningún PTT simulado sigue activo más de 2 s.
  4. En los registros, la salida y los archivos no aparece ningún secreto (`scripts/check-secrets.cjs`).
- [ ] **Step 2:** quitar cada protección nueva, una por una, en una **copia temporal fuera de la rama**, y confirmar que
  falla alguna prueba: autorización de 2 s, número de secuencia, segunda lectura, límite de 1 s por lectura, ventana de
  5 s, grupo común por defecto, bloqueo por equipo sin conexión, un equipo por cliente, `entry === "lan"`, arranque en
  `"unknown"`, `disconnect` del IPC, bloqueo tras parada fallida y TX imposible en el uso normal.
- [ ] **Step 3:** actualizar la ayuda en todos los idiomas: varios equipos, estados, grupos de recursos y qué hace el
  administrador. Debe decir claramente que **la TX sigue sin poder activarse**.
- [ ] **Step 4:** ejecutar `npm test`, `npm run check` y las pruebas de Android. Escribir PASS, FAIL, BLOCKED o NOT RUN.
  Una prueba simulada no se presenta como prueba con una radio real.
- [ ] **Step 5:** commit `test(remote): cover phase 2a end to end and document it`.
- [ ] **Step 6:** revisión independiente de toda la rama (seguridad, red y PTT) y presentarla al propietario. **Para hacer
  push, usar radios reales o activar la TX hace falta otro permiso.**
