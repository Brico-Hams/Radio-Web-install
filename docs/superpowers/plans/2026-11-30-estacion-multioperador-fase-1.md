# Estación multioperador, fase 1: identidades y altas. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sustituir, solo en el modo nuevo, la clave común por una identidad para cada cliente. Las altas se hacen con un
enlace y un código. Cada cliente puede guardar varios agentes y estaciones.

**Architecture:** un almacén local guarda operadores, clientes y permisos. Cada cliente firma un desafío con su clave
P-256 y recibe una sesión de 10 minutos. El agente usa esa sesión para saber qué cliente hace cada petición. El servidor
local de escritorio y Android guardan las claves; la página web solo recibe credenciales temporales.

**Tech Stack:** Node >= 22 (`node:crypto`, `node:https`, `node:test`), JavaScript sin dependencias, Kotlin y Android
Keystore (minSdk 26). No se añaden dependencias.

**Spec:** [`docs/superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md`](../specs/2026-11-30-estacion-remota-multioperador-design.md)

## Global Constraints

- El modo actual no cambia hasta que el administrador active el nuevo en el PC. Todas las pruebas actuales siguen pasando.
- **En la fase 1, el modo nuevo rechaza siempre PTT, sintonía, CW y cualquier otra TX.** Ni `txEnabled`, ni `--allow-tx`,
  ni un permiso lo cambian. Las órdenes de parada se aceptan siempre. La fase 2a añadirá las comprobaciones necesarias.
- `HEARTBEAT_TIMEOUT_MS = 1000` no cambia. No se elimina ni se suaviza ninguna protección.
- Sesión: **10 minutos**, solo en memoria. Desafío: un uso, 30 segundos. Código: 128 bits, **un uso, 5 minutos, 5
  fallos**. Número de comparación: **6 cifras**.
- La huella es el SHA-256 de la clave pública (SPKI DER), en mayúsculas y separada por dos puntos. Se comprueba antes de
  enviar datos. Nunca se acepta otra automáticamente.
- Nunca se guardan en registros, errores, pruebas ni capturas: claves, códigos, sesiones, PIN, contraseñas o enlaces.
- En el modo nuevo no hay relay, `--no-tls`, escucha pública sin alta (`listenLive`) ni escucha en `0.0.0.0`.
- `X-Client-Id` y `cid` no identifican a nadie en el modo nuevo.
- Código, comentarios y commits en inglés. Textos para el usuario en los idiomas actuales, con la marca BricoHams.
- Las pruebas usan radios simuladas y carpetas temporales. **No se usan radios, Tor ni Internet, y no se hace push.**

### Qué queda para otras fases

- **Fase 2a:** varios equipos, recursos, recepción confirmada, TX y conservar el control mientras el cliente esté
  conectado. En la fase 1 se mantiene el límite de control de 30 segundos.
- **Fase 2b:** turnos, cuadro de mandos y gestión a distancia por los responsables. En la fase 1 solo hay administrador.
- **Fase 3:** mostrar y leer el QR. La fase 1 ya usa el mismo enlace `v=2`. **Fase 4:** Tor.
- **Cambiar la clave del agente:** no hay opción en la fase 1. Si se pierde o se daña, el agente no arranca. Para
  cambiarla hará falta una tarea posterior, con la firma de la clave anterior que exige el diseño.

## Review Focus

1. Se duplica una pestaña: cada copia debe ser otra ventana y no puede mantener el PTT de la original (tarea 5).
2. «Activar PTT» llega después de soltar esa misma pulsación: se rechaza (tarea 5).
3. Falta o está dañado uno de los archivos del modo nuevo: el agente no arranca ni vuelve al modo antiguo (tareas 2 y 6).
4. Se anula un cliente mientras escucha o recibe estado: se cierran el audio y los eventos, no solo las peticiones
   nuevas (tarea 4).
5. Cambia la IP del agente y otro equipo usa la antigua: el cliente no le envía nada. Después de corregir la dirección,
   vuelve a conectarse con la misma huella (tareas 7 y 8).

## Estructura de archivos

| Archivo | Función |
|---|---|
| `remote-tls.cjs` (cambia) | Clave estable del agente y su huella |
| `remote-access.cjs` (nuevo) | Operadores, clientes, estaciones y permisos guardados |
| `remote-auth.cjs` (nuevo) | Mensajes que se firman, altas, desafíos y sesiones |
| `remote-keying.cjs` (nuevo) | A qué ventana y pulsación pertenece el PTT |
| `remote-lan.cjs` (nuevo) | Interfaz elegida y equipos de su misma subred |
| `remote-admin.cjs`, `remote-admin.html`, `remote-admin-ui.js` (nuevos) | PIN y administración local |
| `remote-access-backup.cjs` (nuevo) | Copias cifradas, activación y restauración |
| `remote-client.cjs`, `remote-client-keys.cjs`, `remote-client.html`, `remote-client-ui.js` (nuevos) | Cliente de escritorio |
| `remote-agent.cjs`, `remote-station.cjs`, `remote-ws.cjs`, `remote-ui.js`, `server.cjs` (cambian) | Conexión con lo anterior |
| `RemoteShackV2.kt` (nuevo), `RemoteShack.kt`, `RemoteShackActivity.kt` (cambian) | Cliente Android |
| `tests/fixtures/remote-auth-v2.json` (nuevo) | Los mismos ejemplos para probar Node y Android |

Cada tarea añade sus archivos nuevos a `test` y `check` de `package.json` y, cuando se instalen, a
`scripts/build-installers.sh`, `tests/installers.test.cjs` y las listas de `server.cjs`. Antes de cada commit se ejecutan
**las pruebas de la tarea, `npm test` y `npm run check`**. Todas deben pasar, y el número de pruebas debe aumentar.

Las funciones de ayuda de los ejemplos (`login`, `enroll`, `freq`, `openAudio`, etc.) se escriben en cada archivo de
pruebas y solo usan las interfaces públicas. Para el modo nuevo, la tarea 4 crea `tests/helpers/remote-v2.cjs` con
`startV2()` y una copia del `fakeRigctld` de `tests/remote-agent.test.cjs`. Las tareas posteriores lo reutilizan. No se
cambian las copias de las pruebas actuales. Las pruebas pasan sus propias interfaces a `selectLan` con la opción
`interfaces`, que **no se puede usar desde la línea de comandos ni la configuración**. Solo con esa opción se admite
`127.0.0.1` como red de prueba.

---

### Task 1: Clave estable del agente

**Files:** Modify `remote-tls.cjs`; Test `tests/remote-tls.test.cjs`

**Interfaces — Produces:**
- `spkiPin(certPem: string): string`
- `ensureStable(dir, { now, ips, create = false }): { key, cert, spki, file, renewed }`. Archivo:
  `remote-agent-identity.pem`. `ensure()` no cambia.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("stable identity keeps its key when the address or the date changes", () => {
  const a = tls.ensureStable(dir, { now: T0, ips: ["192.168.1.10"], create: true });
  const b = tls.ensureStable(dir, { now: T0, ips: ["192.168.1.99"] });
  const c = tls.ensureStable(dir, { now: T0 + 3640 * DAY, ips: ["192.168.1.99"] });
  assert.deepEqual([b.renewed, c.renewed], [true, true]);
  assert.deepEqual([b.spki, c.spki], [a.spki, a.spki]);
  assert.notEqual(tls.fingerprint(b.cert), tls.fingerprint(a.cert));
  assert.match(a.spki, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});
test("a missing or damaged stable identity is never replaced", () => {
  assert.throws(() => tls.ensureStable(emptyDir, {}), { code: "IDENTITY_MISSING" });
  fs.writeFileSync(path.join(dir, "remote-agent-identity.pem"), "damaged");
  assert.throws(() => tls.ensureStable(dir, { create: true }), { code: "IDENTITY_DAMAGED" });
  assert.equal(fs.readFileSync(path.join(dir, "remote-agent-identity.pem"), "utf8"), "damaged");
});
```

- [ ] **Step 2:** `node --test tests/remote-tls.test.cjs` → FAIL: `ensureStable is not a function`.
- [ ] **Step 3:** implementar las dos funciones. `create` solo crea el archivo **si no existe**. Si el certificado ya no
  sirve, se crea otro con `buildCertificate` y la misma clave. Se escribe en un archivo temporal de la misma carpeta con
  permisos `0600`, se ejecuta `fsync` y después se renombra. Si la clave está dañada, siempre se devuelve un error.
- [ ] **Step 4:** repetir la prueba → PASS. Ejecutar todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): keep a stable agent key across certificate renewals`.

### Task 2: Almacén de accesos

**Files:** Create `remote-access.cjs`, `tests/remote-access.test.cjs`

**Interfaces — Produces:** `createAccessStore({ dir, now, randomBytes })` abre `remote-access.json`;
`initAccessStore({ dir, agentName, station: { name, timeZone, radioId } })` lo crea si no existe. El almacén ofrece:
- `data(): { version: 2, active: true, agentId, agentName, stations, operators, clients, audit }`
- `addOperator({ callsign, name? }): Operator`, `revokeOperator(id)`, `deleteOperator(id)`
- `setPermission(operatorId, stationId, { listen, reserve, control, transmit, bands, maxPowerW, radios })`
- `addClient({ operatorId, publicKey, label }): Client`, `findClientByKey(publicKey)`, `revokeClient(id)`,
  `confirmClient(id)`, `suspendAllClients()`
- `permissionOf(clientId, stationId, radioId): Permission | null`. Devuelve `null` si el cliente no está `active`, el
  operador está anulado o el equipo no está permitido. `radios` indica los equipos permitidos. Si está vacío, no se
  permite ninguno.
- `record(event, { operatorId?, clientId?, stationId? })`. `onChange(listener)` avisa de los clientes afectados.

Identificadores: `agt_`, `sta_`, `op_` o `cl_` y 16 caracteres hexadecimales. Estados de un cliente: `active`,
`suspended` o `revoked`. `publicKey` es el SPKI DER en base64url. Solo se aceptan claves P-256. Los indicativos usan la
misma validación que `loadConfig`. Para las bandas se usa `normalizeBands`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("everything is denied until it is granted", () => {
  const c = store.addClient({ operatorId: op.id, publicKey: KEY_A, label: "PC" });
  assert.equal(store.permissionOf(c.id, sta, "main"), null);
  store.setPermission(op.id, sta, { listen: true, radios: ["main"] });
  const p = store.permissionOf(c.id, sta, "main");
  assert.deepEqual([p.listen, p.reserve, p.control, p.transmit], [true, false, false, false]);
  assert.equal(store.permissionOf(c.id, sta, "other"), null);
});
test("revoking one client keeps the operator's other clients", () => {
  store.revokeClient(a.id);
  assert.equal(store.permissionOf(a.id, sta, "main"), null);
  assert.ok(store.permissionOf(b.id, sta, "main"));
  store.revokeOperator(op.id);
  assert.equal(store.permissionOf(b.id, sta, "main"), null);
  assert.throws(() => store.confirmClient(a.id), { code: "CLIENT_REVOKED" });
});
test("a key belongs to one client", () => {
  assert.throws(() => store.addClient({ operatorId: other.id, publicKey: KEY_A, label: "x" }), { code: "KEY_IN_USE" });
});
test("missing or damaged data is an error, never an empty store", () => {
  assert.throws(() => createAccessStore({ dir: emptyDir }), { code: "ACCESS_MISSING" });
  fs.writeFileSync(file, "{");
  assert.throws(() => createAccessStore({ dir }), { code: "ACCESS_DAMAGED" });
  assert.throws(() => initAccessStore(initOptions), { code: "ACCESS_EXISTS" });
});
test("a failed write changes neither memory nor disk", () => {
  const before = fs.readFileSync(file, "utf8");
  failNextRename();
  assert.throws(() => store.addOperator({ callsign: "EA5ZZZ" }));
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.equal(store.data().operators.some(o => o.callsign === "EA5ZZZ"), false);
});
```

  Añadir pruebas para estos casos: claves RSA y P-384 rechazadas; `data()` devuelve una copia; al borrar un operador, se
  anulan sus clientes y su indicativo desaparece del archivo y del registro; `record` rechaza otros campos; el registro
  se conserva 12 meses de forma predeterminada; los datos se conservan al volver a abrir el almacén.
- [ ] **Step 2:** `node --test tests/remote-access.test.cjs` → FAIL: no existe el módulo.
- [ ] **Step 3:** implementar el almacén. Cada cambio se prepara en una copia. Después de guardarla como en la tarea 1,
  se actualiza la memoria y se llama a los `listener`. Al leer el archivo, se valida todo su contenido. `failNextRename`
  sustituye `fsImpl.renameSync`, que se puede pasar como opción.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): add the operator and client access store`.

### Task 3: Altas, desafíos y sesiones

**Files:** Create `remote-auth.cjs`, `tests/remote-auth.test.cjs`, `tests/fixtures/remote-auth-v2.json`

**Interfaces — Consumes:** almacén de la tarea 2; `spki` de la tarea 1. **Produces:**
- `enrollMessage({ agentId, spki, inviteId, publicKey, clientNonce }): string`
- `sessionMessage({ challenge, clientId, agentId, spki }): string`
- `statusMessage({ inviteId, agentId, spki, clientNonce, serverNonce }): string`
- `compareNumber(enrollMessage, serverNonce): string`
- `createAuth({ store, spki, now, randomBytes })`, con:
  - `createInvite({ operatorId }): { id, code, expiresAt }`. Los permisos del operador se asignan antes. La invitación
    no los cambia.
  - `startEnroll({ inviteId, publicKey, clientNonce, proof, signature, label }): { serverNonce, serverProof, number }`
  - `pending(): [{ inviteId, operatorId, label, number, existingClient }]`, `confirmEnroll(inviteId, number)`,
    `rejectEnroll(inviteId)`
  - `enrollStatus({ inviteId, signature }): { state: "pending" | "active" | "rejected" | "expired", clientId? }`
  - `challenge(clientId): { challenge, expiresAt }`
  - `openSession({ challenge, clientId, signature }): { token, expiresAt }`
  - `authenticate(token): { clientId, operatorId } | null`, `hasSession(clientId): boolean`
  - `onClientEnd(listener: (clientId, reason: "revoked" | "expired") => void)`, `sweep()`, `close()`

Los mensajes usan UTF-8 y separan los campos con `\n`, sin salto final. La primera línea es `radicodex-enroll-v2`,
`radicodex-session-v2` o `radicodex-enroll-status-v2`. Después van los campos **en el orden de cada firma anterior**. Los
`nonce` y desafíos tienen 32 bytes; el código, 16; y todos usan base64url sin `=`. Las firmas son ECDSA P-256 con SHA-256
en formato DER, también en base64url.

- `proof = HMAC-SHA256(código, "client\n" + enrollMessage)`
- `serverProof = HMAC-SHA256(código, "server\n" + enrollMessage + "\n" + serverNonce)`
- `compareNumber`: los primeros 4 bytes de `SHA-256("number\n" + enrollMessage + "\n" + serverNonce)` como entero sin
  signo big-endian, módulo 1 000 000 y con ceros a la izquierda hasta 6 cifras.

La clave del HMAC son los 16 bytes decodificados. **El código no se envía nunca.** El cliente comprueba `serverProof`
antes de mostrar el número. El código y las comparaciones de HMAC se comprueban en tiempo constante. La sesión usa el
prefijo `s_` y 32 bytes aleatorios. En memoria solo se guarda su SHA-256.

- [ ] **Step 1:** crear el archivo de ejemplos con una clave **exclusiva para pruebas**, marcada
  `"testOnly": true`, y valores fijos. Debe contener los tres mensajes, las dos pruebas HMAC, el número y una firma
  DER válida. Los valores se calculan con un script independiente de `remote-auth.cjs`, por ejemplo con Python
  (`hashlib` y `hmac`) y OpenSSL. La clave privada no se guarda en el archivo; solo se guardan la pública y la firma.
- [ ] **Step 2: Escribir las pruebas que fallan**

```js
test("messages, proofs and number match the fixed examples", () => {
  assert.equal(auth.enrollMessage(v.input), v.enrollMessage);
  assert.equal(auth.compareNumber(v.enrollMessage, v.serverNonce), v.number);
  assert.match(v.number, /^\d{6}$/);
});
test("a client is active only after the number is confirmed", () => {
  const started = enroll(auth, invite, keyA);
  assert.equal(store.findClientByKey(keyA.spki), null);
  assert.throws(() => auth.confirmEnroll(invite.id, wrong(started.number)), { code: "NUMBER_MISMATCH" });
  assert.equal(status(auth, invite, keyA).state, "rejected");
  assert.equal(store.findClientByKey(keyA.spki), null);
});
test("an invitation stops after five failures", () => {
  for (let i = 0; i < 5; i += 1) assert.throws(() => enroll(auth, invite, keyA, { badCode: true }), { code: "INVITE_INVALID" });
  assert.throws(() => enroll(auth, invite, keyA), { code: "INVITE_INVALID" });
});
test("a challenge works once and only for its client, agent and key", () => {
  assert.throws(() => login(auth, a, { signWith: keyB }), { code: "LOGIN_REFUSED" });
  assert.throws(() => login(auth, a, { agentId: "agt_0000000000000000" }), { code: "LOGIN_REFUSED" });
  assert.throws(() => login(auth, a, { spki: OTHER_SPKI }), { code: "LOGIN_REFUSED" });
  const request = signed(auth, a);
  auth.openSession(request);
  assert.throws(() => auth.openSession(request), { code: "LOGIN_REFUSED" });
});
test("sessions end after 10 minutes and at once on revocation", () => {
  const ended = [];
  auth.onClientEnd((id, reason) => ended.push([id, reason]));
  const s = login(auth, a);
  clock += 599_999; assert.equal(auth.authenticate(s.token).clientId, a.id);
  clock += 1; assert.equal(auth.authenticate(s.token), null);
  auth.sweep(); assert.deepEqual(ended, [[a.id, "expired"]]);
  const again = login(auth, a);
  store.revokeClient(a.id);
  assert.equal(auth.authenticate(again.token), null);
  assert.deepEqual(ended.at(-1), [a.id, "revoked"]);
});
```

  Añadir pruebas para estos casos:
  - El código no se puede usar después de 5 minutos ni por segunda vez. La confirmación también caduca con él.
  - Un fallo no revela si la invitación existe, y las firmas o claves no válidas cuentan como fallo.
  - Si se renueva una sesión, al caducar la anterior no se llama a `onClientEnd`.
  - Un cliente suspendido o anulado no puede iniciar sesión.
  - La clave de otro operador se rechaza. Una clave existente del mismo operador conserva su `clientId` y se puede
    reactivar si está `suspended`, **pero no si está `revoked`**.
  - Como máximo, hay 20 invitaciones y 3 desafíos por cliente. Un `clientId` desconocido recibe un desafío falso, que
    no ocupa memoria. Hay un límite total de 30 solicitudes por minuto y dirección.
- [ ] **Step 3:** `node --test tests/remote-auth.test.cjs` → FAIL: no existe el módulo.
- [ ] **Step 4:** implementar el módulo. Los tiempos usan un reloj monotónico inyectado. `confirmEnroll` guarda el cliente
  y gasta la invitación; si falla al guardar, no se activa. `sweep()` se ejecuta cada segundo.
- [ ] **Step 5:** PASS y todas las comprobaciones.
- [ ] **Step 6:** commit `feat(remote): add client enrolment and signed sessions`.

### Task 4: Modo nuevo en el agente

**Files:** Create `remote-lan.cjs`, `tests/remote-lan.test.cjs`, `tests/remote-agent-v2.test.cjs`,
`tests/helpers/remote-v2.cjs`; Modify
`remote-agent.cjs` (configuración, `identify`, `clientIdOf`, `claimControl`, `txRefusal`, `handleApi`, audio e inicio),
`remote-station.cjs` (inicio del agente), `remote-ws.cjs`

**Interfaces — Consumes:** tareas 1 a 3. **Produces:**
- `config.accessMode: "legacy" | "v2"` (`"legacy"` por defecto) y `config.lanInterface: string`, en
  `remote-agent.json`. Cualquier otro valor de `accessMode` es un error.
- `loadAccess(configDir, config): { store, identity } | null` en `remote-agent.cjs`
- `selectLan(interfaces, name): { address, cidr }`, `inSubnet(remoteAddress, cidr): boolean` en `remote-lan.cjs`
- El resultado de `createRemoteAgent()` añade `auth`, `store` y `spki`, o `null` en el modo antiguo.
- En las pruebas se puede pasar `txGate: () => string | null`. **No existe en la línea de comandos ni en la
  configuración.** En el modo nuevo, por defecto devuelve `"TX no disponible en este modo."`
- `acceptUpgrade(..., { protocol })` en `remote-ws.cjs`

| Ruta sin sesión (`POST`) | Cuerpo |
|---|---|
| `/api/v2/enroll/start` | Los datos de `startEnroll` |
| `/api/v2/enroll/status` | Los datos de `enrollStatus` |
| `/api/v2/session/challenge` | `{ clientId }` |
| `/api/v2/session` | Los datos de `openSession` |

`GET /api/v2/stations` necesita una sesión y devuelve `{ agentId, agentName, stations: [{ id, name, timeZone, radios }] }`.
Solo incluye las estaciones y equipos que el cliente puede escuchar.

**Permisos en el modo nuevo.** Todas las demás rutas se rechazan con un error 403:

| Permiso | Rutas |
|---|---|
| `listen` | `GET /api/state`, `/api/events`, `/api/config`, `/api/me`, `/api/radios`, recibir audio y `POST /api/heartbeat`. Este último no concede ni renueva el control |
| `control` | `POST /api/cmd` con `freq`, `mode`, `step`, `vfo`, `split`, o `level` y `func` si `guestCommandRefusal` los permite a un invitado que solo escucha |
| Cualquier sesión | `GET /api/v2/stations`, `POST /api/v2/control/release` (sin cuerpo) y órdenes de parada: `ptt: false`, `cwstop`, `amp: standby`, `POST /api/rotor` y `/api/devices/cmd` con `stop` |

Los archivos de la consola (`STATIC_FILES`) no necesitan sesión.

`POST /api/v2/control/release` llama a `pttOff`, confirma la recepción con `readTxOff()` y después quita el control.
Responde 200 si lo libera o si ese cliente no lo tenía. Si no puede confirmar la recepción, responde 503 y **mantiene el
control**. No puede quitar el control a otro cliente.

- [ ] **Step 1: Escribir las pruebas que fallan.** `startV2()` usa `fakeRigctld`, una clave estable y un cliente dado de
  alta:

```js
test("old owner and guest tokens give no access in v2", async () => {
  for (const token of [legacyOwner, legacyGuest]) assert.equal((await call("GET", "/api/state", { token })).status, 401);
});
test("identity comes from the session, not from X-Client-Id or cid", async () => {
  assert.equal((await freq(a, { headers: { "X-Client-Id": "same" } })).status, 200);
  assert.equal((await freq(b, { headers: { "X-Client-Id": "same" } })).status, 409);
});
test("two windows of one client share one control", async () => {
  assert.equal((await freq(a, { window: "w1" })).status, 200);
  assert.equal((await freq(a, { window: "w2" })).status, 200);
});
test("revocation closes events and audio and releases control", async () => {
  const events = await openEvents(a); const ws = await openAudio(a);
  await freq(a);
  agent.store.revokeClient(a.id);
  await Promise.all([closed(events), closed(ws)]);
  assert.equal((await call("GET", "/api/state", { token: a.token })).status, 401);
  assert.equal((await freq(b)).status, 200);
});
test("v2 never transmits in phase 1", async () => {
  const { agent, call, rig } = await startV2({ txEnabled: true, permission: { control: true, transmit: true } });
  for (const body of [{ cmd: "ptt", value: true }, { cmd: "tune" }, { cmd: "cw", text: "CQ" }]) {
    assert.equal((await call("POST", "/api/cmd", { body })).status, 403, body.cmd);
  }
  assert.deepEqual(keyingLines(rig), []);
  assert.equal((await call("POST", "/api/cmd", { body: { cmd: "ptt", value: false } })).status, 200);
});
test("half an installation never starts", async () => {
  for (const broken of ["config-only", "store-only", "no-identity", "damaged-store", "unknown-mode"]) {
    assert.throws(() => createRemoteAgent(brokenInstall(broken)), undefined, broken);
  }
});
test("only the chosen LAN subnet is accepted", () => {
  assert.equal(inSubnet("192.168.1.77", "192.168.1.10/24"), true);
  assert.equal(inSubnet("::ffff:192.168.1.77", "192.168.1.10/24"), true);
  for (const ip of ["192.168.2.1", "100.64.0.5", "8.8.8.8", "fe80::1", ""]) assert.equal(inSubnet(ip, "192.168.1.10/24"), false, ip);
});
```

  Añadir pruebas para estos casos:
  - `control/release` cumple las cuatro reglas anteriores, también si `readTxOff()` falla o no responde.
  - Una prueba de tabla comprueba **todas las rutas de `handleApi`** con los permisos `listen` y `control`. Si se añade
    una ruta y no se incluye en la tabla, falla.
  - Todas las formas de transmitir usan `txGate`, incluida la sintonía de Hamlib y la que inician los accesorios.
  - El relay, `listenLive`, `tls: false` y `0.0.0.0` impiden el inicio en el modo nuevo.
  - `selectLan` rechaza interfaces inexistentes, varias IPv4 en la misma interfaz, direcciones que no sean RFC1918,
    `100.64.0.0/10`, `/31` y `/32`.
  - Si la dirección elegida cambia o desaparece mientras el agente funciona, se libera el PTT, se cierran las conexiones
    y deja de escuchar. No se usa otra interfaz automáticamente. Hace falta reiniciar.
  - Las conexiones de otra subred se cierran antes de TLS. Un dispositivo de la LAN puede reenviar conexiones sin que
    el agente lo detecte; el límite se explica en la tarea 9.
  - Al caducar la última sesión, se cierran las conexiones y se libera el control. Si se había renovado, siguen abiertas.
  - El audio solo admite el protocolo `radicodex-v2` y una credencial `auth.<token>`. La respuesta solo devuelve
    `radicodex-v2`. La sesión no se acepta en el primer mensaje ni se devuelve al cliente.
  - En el modo antiguo, las pruebas de PTT, invitados, relay, audio y escucha pública siguen pasando sin cambios.
- [ ] **Step 2:** `node --test tests/remote-lan.test.cjs tests/remote-agent-v2.test.cjs` → FAIL porque falta el modo nuevo.
- [ ] **Step 3:** implementar. En el modo nuevo, `remote-station.cjs` no indica `host`, `tls` ni relay, y el agente
  escucha en la dirección de `selectLan`. El modo antiguo sigue usando `0.0.0.0` o `127.0.0.1`. Reglas de `loadAccess`: en `v2` deben existir la configuración, el almacén y la clave.
  En `legacy` no puede existir `remote-access.json`. Cualquier otra combinación es un error. `identify` solo usa
  `auth.authenticate` en el modo nuevo. `clientIdOf` devuelve el `clientId` de la sesión. `txRefusal()` llama primero a
  `txGate`. `onClientEnd` hace lo siguiente: **libera el PTT si ese cliente tenía el control**, cierra sus conexiones y
  después retira el control.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): authenticate v2 clients in the agent, receive only`.

### Task 5: PTT de una sola ventana

**Files:** Create `remote-keying.cjs`, `tests/remote-keying.test.cjs`; Modify `remote-agent.cjs`, `remote-ui.js`,
`remote-audio-core.js`, `tests/remote-agent-v2.test.cjs`, `tests/remote-ui-audio.test.cjs`

**Interfaces — Consumes:** `clientId` de la sesión (tarea 4). **Produces:**
- `createKeying()`, con:
  - `start({ clientId, windowId, press }): boolean`
  - `owns({ clientId, windowId, press }): boolean`
  - `release({ clientId, windowId, press }): void`, `clear(): void`, `forget(clientId): void`
- `windowId`: 16 bytes en hexadecimal. `press`: entero de 1 a 4294967295, siempre mayor en cada ventana.
- En el modo nuevo, `ptt: true`, `tune`, `cw` y `/api/heartbeat` llevan `{ window, press }`.
- Audio de TX del modo nuevo: tipo `3`, `press` (uint32 big-endian), secuencia (uint32 big-endian) y audio. El tipo `2`
  se rechaza. El mensaje de inicio del audio es `{ type: "auth", window }`, sin clave.

Cada operación de TX, también la sintonía y el CW, reserva una pulsación. `release` acepta cualquier ventana y **también
cierra la pulsación indicada, aunque todavía no haya empezado**. La orden de parada nunca depende del resultado.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("another window cannot hold or take over a press", () => {
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 1 }), true);
  assert.equal(k.owns({ clientId: "a", windowId: W2, press: 1 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W2, press: 1 }), false);
});
test("a late key-down after its release is refused", () => {
  k.release({ clientId: "a", windowId: W1, press: 7 });
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 7 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 6 }), false);
  assert.equal(k.start({ clientId: "a", windowId: W1, press: 8 }), true);
});
// Agent tests inject txGate: () => null and a simulated radio.
test("another window's heartbeat and audio do not keep PTT on", async () => {
  await ptt(a, true, W1, 1);
  const beat = setInterval(() => { heartbeat(a, W2, 1); audioFrame(a, W2, 1); }, 200);
  await waitFor(() => rig.ptt === 0, 1600);
  clearInterval(beat);
});
test("old audio cannot hold a new press of the same window", async () => {
  await ptt(a, true, W1, 1); await ptt(a, false, W1, 1); await ptt(a, true, W1, 2);
  const old = setInterval(() => audioFrame(a, W1, 1), 200);
  await waitFor(() => rig.ptt === 0, 1600);
  clearInterval(old);
});
test("any window of the client can release PTT", async () => {
  await ptt(a, true, W1, 1);
  assert.equal((await ptt(a, false, W2, 1)).status, 200);
  assert.equal(rig.ptt, 0);
});
```

  Añadir pruebas para estos casos: la señal correcta mantiene el PTT más de 1 segundo; la sintonía y el CW usan la misma
  regla; otro cliente no puede liberar el PTT; se rechazan los valores `0`, `4294967296`, `"1"` y los que faltan; al
  cerrar el audio de la ventana que mantiene el PTT, se libera; y el servidor no crea señales. En la página,
  **`windowId` se crea en memoria cada vez que se carga, nunca se guarda** y cambia al duplicar la pestaña. `press`
  aumenta con cada pulsación, también con VOX. Al soltar, se envía el número de esa pulsación, y las señales no siguen.
- [ ] **Step 2:** `node --test tests/remote-keying.test.cjs tests/remote-agent-v2.test.cjs tests/remote-ui-audio.test.cjs`
  → FAIL.
- [ ] **Step 3:** implementar. `createKeying` guarda el último número usado o cerrado de cada `clientId` y `windowId`.
  Admite 32 ventanas por cliente; si no caben más, rechaza las nuevas, **pero no olvida las anteriores**. `forget` se
  ejecuta al terminar la última sesión. `pttOff` llama a `clear()` al empezar. El modo antiguo usa las reglas de antes.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): bind each v2 key press to one window`.

### Task 6: Administración, activación y copias

**Files:** Create `remote-admin.cjs`, `remote-admin.html`, `remote-admin-ui.js`, `remote-access-backup.cjs`,
`tests/remote-admin.test.cjs`, `tests/remote-access-backup.test.cjs`; Modify `remote-station.cjs`, `remote-agent.cjs`
(`parseArgs`, `main`), `server.cjs`, `remoto.html`, `remoto-ui.js`

**Interfaces — Consumes:** tareas 1 a 4. **Produces:**
- `createAdminServer({ configDir, controller, port, now })`. **Se ejecuta en el mismo proceso que el agente**, porque
  las invitaciones solo están en memoria. Usa el `controller` de `createController()` y el `auth` del agente activo. Solo
  escucha en `127.0.0.1`, en el puerto `agentPort + 1`. Si está ocupado, no es válido o es el 4532 o el 4533, muestra un
  error y no prueba otro.
- **Cómo se abre:** en el modo nuevo se inicia con la estación. En el antiguo, solo se abre con la opción `--admin` de
  `remote-station.cjs` o con un botón de `remoto.html`. El botón usa `POST /api/remote/admin/start`, que solo existe en
  el servidor local y comprueba `Host` y `Origin`. No existe en el servidor de configuración de la red local. Si no hay
  pantalla, se usa un túnel SSH. `remote-agent.cjs` sin la estación no ofrece administración.
- `setPin(dir, pin)`, `verifyPin(dir, pin): boolean`. Archivo: `remote-admin.json`. El PIN tiene de 8 a 64 caracteres.
  Se protege con scrypt (`N=2^17, r=8, p=1`, sal de 16 bytes, `maxmem` de 256 MiB).
- `createBackup({ dir, password }): Buffer`, `readBackup(buffer, password): object`
- `activate({ dir, password, agentName, callsign, stationName, timeZone, lanInterface, radioId }): { backupFile }`
- `restore({ dir, file, password })`, `leaveV2({ dir, file, password })`
- Opciones de línea de comandos: `--restore-access ARCHIVO` y `--leave-access ARCHIVO`. La contraseña se pide en la
  consola, sin mostrarla. **No se aceptan contraseñas como argumentos ni en variables.**

Las copias usan AES-256-GCM y scrypt con los parámetros anteriores. Cada una tiene otra sal y otro IV de 12 bytes. El
encabezado se incluye como datos autenticados. La contraseña tiene 12 caracteres como mínimo. **No incluyen las claves
privadas ni el PIN.** Extensión: `.radicodex-backup`. Nunca se sobrescribe una copia.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("the admin server only listens on loopback and checks Host and Origin", async () => {
  assert.equal(server.address().address, "127.0.0.1");
  assert.equal((await post("/api/admin/login", { host: "evil.example" })).status, 403);
  assert.equal((await post("/api/admin/login", { origin: "http://evil.example" })).status, 403);
  assert.equal((await post("/api/admin/login", { origin: undefined })).status, 403);
});
test("activation turns TX off and cuts the old access", () => {
  activate(options);
  assert.equal(readConfig().txEnabled, false);
  assert.equal(readConfig().accessMode, "v2");
  assert.equal(createAccessStore({ dir }).data().clients.length, 0);
});
test("a stopped activation never falls back to the old mode", () => {
  for (const step of ["backup", "identity", "config", "store"]) {
    const dir = legacyInstall();
    assert.throws(() => activate({ ...options, dir, failAfter: step }));
    if (step === "backup" || step === "identity") assert.doesNotThrow(() => createRemoteAgent({ configDir: dir }));
    if (step === "config") assert.throws(() => createRemoteAgent({ configDir: dir }));
    if (step === "store") assert.equal(createAccessStore({ dir }).data().active, true);
  }
});
test("a restored old backup cannot bring back a revoked client", () => {
  const old = createBackup({ dir, password });
  store.revokeClient(a.id);
  restore({ dir, file: save(old), password });
  const restored = createAccessStore({ dir });
  assert.ok(restored.data().clients.every(c => c.status !== "active"));
  assert.throws(() => restored.confirmClient(a.id), { code: "CLIENT_REVOKED" });
  assert.equal(readConfig().txEnabled, false);
});
test("a changed backup or wrong password changes nothing", () => {
  const before = snapshotDir(dir);
  for (const bad of [flipByte(file), truncated(file)]) assert.throws(() => restore({ dir, file: bad, password }));
  assert.throws(() => restore({ dir, file, password: "another password" }), { code: "BACKUP_INVALID" });
  assert.deepEqual(snapshotDir(dir), before);
});
```

  Añadir pruebas para estos casos:
  - Después de 5 PIN incorrectos, hay que esperar 15 minutos. Este límite se guarda y sigue tras reiniciar. La sesión de
    administración dura 10 minutos, usa una cookie `HttpOnly; SameSite=Strict` y otra clave contra CSRF. La cookie y la
    clave no se aceptan como sesiones de cliente.
  - El primer PIN solo se puede crear en `127.0.0.1` y si no existe otro. Para cambiarlo, hace falta el actual.
  - La administración **no tiene rutas para controlar equipos**. Puede crear operadores, permisos e invitaciones,
    comparar y confirmar el número, y anular o volver a activar clientes suspendidos. También hace copias.
  - El enlace `radicodex-remote://pair?v=2&host=IP&port=PUERTO#spki=HUELLA&agent=ID&invite=ID&code=CÓDIGO` solo se
    muestra en la respuesta que lo crea, con `Cache-Control: no-store`. La página avisa de que es secreto.
  - En el modo antiguo, la página no se abre sin `--admin` o el botón. El servidor de configuración de la red local
    responde 404 en la ruta del botón. Una invitación creada en la página funciona en el agente en marcha.
  - Las copias no contienen el PIN, las claves privadas ni texto sin cifrar.
  - Si hay un agente en marcha, no se puede restaurar una copia. Se usa `remote-agent.lock` con su PID. Si está
    activo, no se borra; si no lo está, se sustituye. El modo antiguo no usa este archivo.
  - `leaveV2` comprueba antes la copia del modo antiguo, guarda los archivos del nuevo con la extensión `.disabled`,
    crea **otra clave del propietario, no recupera invitados y deja la TX apagada**. Nunca sobrescribe archivos.
  - Al restaurar, una clave marcada como anulada en los datos actuales también queda anulada, aunque no esté en la copia.
  - Cada texto está traducido a los idiomas de `ui-translations.js`. La página se puede usar con teclado y lector de
    pantalla. `station.links()` no devuelve claves antiguas en el modo nuevo.
- [ ] **Step 2:** `node --test tests/remote-admin.test.cjs tests/remote-access-backup.test.cjs` → FAIL: no existen los
  módulos.
- [ ] **Step 3:** implementar. La página de administración detiene el agente con
  `controller.stop()` antes de llamar a `activate` y no lo inicia después: el administrador lo hace en la página. `activate`
  exige que el agente esté parado y que no existan archivos del modo nuevo. Sigue
  este orden: copia, clave, configuración (`accessMode: "v2"` y `txEnabled: false`) y almacén. La restauración prepara
  y comprueba todos los archivos antes de cambiar ninguno. Para cambiarlos, crea `remote-access.restore`; mientras
  exista, el agente no arranca. Si se interrumpe, hay que repetir la restauración.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): add local administration, activation and encrypted backups`.

### Task 7: Cliente de escritorio

**Files:** Create `remote-client.cjs`, `remote-client-keys.cjs`, `remote-client.html`, `remote-client-ui.js`,
`tests/remote-client.test.cjs`, `tests/remote-client-keys.test.cjs`; Modify `server.cjs`, `remote-ui.js`,
`tests/remote-ui-buttons.test.cjs`

**Interfaces — Consumes:** rutas de la tarea 4, mensajes de la 3 y ventana y pulsación de la 5. **Produces:**
- `createKeyStore({ dir, platform, spawn })`, con `create(agentId): { publicKey }`, `sign(agentId, message): string` y
  `remove(agentId)`
- `connectPinned({ host, port, spki }): Promise<tls.TLSSocket>`
- `createRemoteClient({ dir, keys, connect, now })`, con `parseLink(text)`, `enroll(link)`,
  `enrollState(agentId)`, `list()`, `updateAddress(agentId, { host, port })`, `remove(agentId)` y
  `proxy(request, response)` / `proxyUpgrade(request, socket, head)`
- En el navegador: `/remote-client.html` (estaciones guardadas) y `/remote-client/<agentId>/` (consola)

`createServer` crea una **clave local** aleatoria cada vez que se inicia. Se obtiene con
`POST /api/remote-client/key`, que exige `Host: 127.0.0.1:<puerto>` y un `Origin` igual. La consola la usa como
`#token=...&v=2`. **El servidor local la sustituye por la sesión del agente en `Authorization`, en `token` de los eventos
y en el protocolo del audio. Nunca la envía al agente ni entrega la sesión del agente al navegador.**

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test("nothing is sent before the agent key is checked", async () => {
  const impostor = await tlsServer(otherIdentity);
  await assert.rejects(connectPinned({ ...impostor.address, spki: agent.spki }), { code: "PIN_MISMATCH" });
  assert.equal(impostor.bytesReceived, 0);
});
test("a new address keeps the identity, and a different key is refused", async () => {
  client.updateAddress(id, movedAgent.address);
  assert.equal((await client.open(id)).agentId, id);
  client.updateAddress(id, impostor.address);
  await assert.rejects(client.open(id), { code: "PIN_MISMATCH" });
  assert.equal(impostor.bytesReceived, 0);
});
test("several agents and stations are kept with different keys", async () => {
  await enrollWith(agentOne); await enrollWith(agentTwo);
  assert.deepEqual(client.list().map(x => x.agentId), [agentOne.id, agentTwo.id]);
  assert.notEqual(publicKeyOf(agentOne.id), publicKeyOf(agentTwo.id));
  client.remove(agentOne.id);
  assert.deepEqual(client.list().map(x => x.agentId), [agentTwo.id]);
});
test("the browser and the agent never see each other's secrets", async () => {
  const page = await openConsoleThroughProxy(id);
  assert.equal(page.allBytes.includes(sessionToken), false);
  assert.equal(agentSaw(localKey), false);
});
test("the local API refuses another Host or Origin, or no local key", async () => {
  for (const bad of [{ host: "evil.example" }, { origin: "http://evil.example" }, { key: "" }]) {
    assert.equal((await local("GET", `/remote-client/${id}/api/state`, bad)).status, 403);
  }
});
```

  Añadir pruebas para estos casos:
  - `serverProof` incorrecto: cancela el alta y no muestra el número. Cerrar la app durante el alta no guarda una
    estación activa.
  - `parseLink` solo admite `v=2`, direcciones RFC1918 o `.local` y los campos indicados. Rechaza campos repetidos o
    desconocidos, usuario y contraseña, relay y nombres `ts.net`. Los errores no incluyen el enlace.
  - Las respuestas no pueden cambiar cookies ni redirigir a otra dirección. El proxy solo admite las rutas del agente.
    Rechaza `..`, `%2e` y URL completas. No reenvía cookies.
  - La sesión se renueva 2 minutos antes de caducar. Si falla, no se reintenta en bucle. Varias peticiones a la vez
    solo inician una renovación.
  - **El proxy no crea ni repite `ptt`, señales ni audio.** Si se corta la conexión con el navegador, corta la del agente.
  - **El límite de un equipo por cliente también se aplica entre agentes.** Antes de enviar una orden de control a otro
    agente, el cliente debe haber liberado el anterior. Si no puede confirmarlo, rechaza la orden.
  - Windows: la clave se pasa por la entrada estándar a `powershell.exe` para protegerla con DPAPI (`CurrentUser`).
    Nunca se pone en los argumentos. Si falla DPAPI, **no se guarda sin cifrar**. Una prueba real cifra y descifra
    una clave temporal. Linux y macOS: archivo con permisos `0600` en una carpeta con permisos `0700`. Otros permisos se rechazan.
  - Una estación dañada se muestra como error y no borra las demás. La lista se guarda como en la tarea 1.
  - La lista se puede usar con teclado y lector de pantalla, y sus textos están traducidos. Explica cómo se protege la
    clave en cada sistema y que, en el modo nuevo, la TX no está disponible.
- [ ] **Step 2:** `node --test tests/remote-client-keys.test.cjs tests/remote-client.test.cjs tests/remote-ui-buttons.test.cjs`
  → FAIL: no existen los módulos.
- [ ] **Step 3:** implementar. `connectPinned` usa `rejectUnauthorized: false`, pero **solo devuelve la conexión
  después de comparar en `secureConnect`** la clave de `getPeerX509Certificate()`. Si no coincide, la destruye. Todas las
  conexiones HTTP, de eventos y de audio usan esta función y no se reutilizan. Para liberar el equipo anterior, se usa
  `POST /api/v2/control/release` (tarea 4). Cualquier respuesta distinta de 200 bloquea el cambio.
- [ ] **Step 4:** PASS y todas las comprobaciones.
- [ ] **Step 5:** commit `feat(remote): add the multi-station desktop client`.

### Task 8: Android

**Files:** Create `android/app/src/main/java/org/bricohams/radio/RemoteShackV2.kt`,
`android/app/src/test/java/org/bricohams/radio/RemoteShackV2Test.kt`; Modify `RemoteShack.kt`,
`RemoteShackActivity.kt`, `RemoteShackTest.kt`, `values*/strings.xml`, `remote-ui.js`

**Interfaces — Consumes:** rutas de la tarea 4 y ejemplos de la 3. **Produces:**
- `data class RemoteAgentV2(agentId, name, host, port, spki, clientId?): RemoteTarget`
- `RemoteLinkV2.parse(text): RemoteLinkV2?`
- `RemoteAuthV2.enrollMessage(...)`, `.sessionMessage(...)`, `.statusMessage(...)`, `.compareNumber(...)` y
  `.spkiPin(cert): String`
- `interface DeviceKeys { fun create(agentId: String): ByteArray; fun sign(agentId: String, data: ByteArray): ByteArray; fun remove(agentId: String) }`,
  con `AndroidKeystoreKeys` (alias `radicodex-remote-<agentId>`, P-256, solo firma, no exportable)
- `RemoteShackStore.all(context): List<RemoteTarget>`, `.put(context, target)`, `.remove(context, target)`. La clave de
  una estación antigua se sigue leyendo de las mismas preferencias.
- En la página: `window.radicodexSession(token)`. La usa Android para iniciar y renovar la sesión; **no se añade una
  interfaz de JavaScript a Android**.

- [ ] **Step 1: Escribir las pruebas que fallan**

```kotlin
@Test fun messagesAndNumberMatchTheSharedExamples() {
    assertEquals(v.enrollMessage, RemoteAuthV2.enrollMessage(v.input))
    assertEquals(v.number, RemoteAuthV2.compareNumber(v.enrollMessage, v.serverNonce))
}
@Test fun savingAnotherStationKeepsTheOldOnes() {
    RemoteShackStore.save(context, legacyDirect)
    RemoteShackStore.put(context, agentOne); RemoteShackStore.put(context, agentTwo)
    assertEquals(listOf(legacyDirect, agentOne, agentTwo), RemoteShackStore.all(context))
    RemoteShackStore.remove(context, agentOne)
    assertEquals(listOf(legacyDirect, agentTwo), RemoteShackStore.all(context))
}
@Test fun renewedCertificateWithTheSameKeyIsAccepted() {
    assertNotEquals(RemoteShack.fingerprintOf(certA1), RemoteShack.fingerprintOf(certA2))
    assertEquals(RemoteAuthV2.spkiPin(certA1), RemoteAuthV2.spkiPin(certA2))
    assertNotEquals(RemoteAuthV2.spkiPin(certA1), RemoteAuthV2.spkiPin(certB))
}
@Test fun v2LinksRefuseVpnNamesAddressesAndRelay() {
    for (host in listOf("100.64.0.5", "shack.ts.net", "8.8.8.8", "relay.example.org")) assertNull(RemoteLinkV2.parse(link(host)))
}
@Test fun sessionIsNeverGivenToAnotherOriginOrKey() {
    assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, "https://192.168.1.99:8443/", certA1))
    assertFalse(RemoteAuthV2.mayReceiveSession(agentOne, agentOneUrl, certB))
    assertTrue(RemoteAuthV2.mayReceiveSession(agentOne, agentOneUrl, certA1))
}
```

  Añadir pruebas para estos casos:
  - Los enlaces antiguos y las estaciones que ya están guardadas, directas o por relay, funcionan igual. Una entrada
    dañada no borra las demás. Al editar la dirección, se conservan la clave y la huella.
  - Ningún `toString()`, mensaje o archivo contiene el código, la sesión o el enlace. El código solo se guarda en
    memoria y no se conserva si se cierra la app durante el alta.
  - Si falla `serverProof`, se cancela el alta y se borra su clave. Al quitar una estación, también se borra la suya.
  - El certificado cambia entre la conexión de Android y la página: no se entrega la sesión. Si cambia el destino
    mientras se renueva, la respuesta se descarta. La URL no contiene la sesión del modo nuevo.
  - La lista se puede usar con TalkBack, los botones miden al menos 48 dp y los textos están en todos los `values*`.
  - Antes de enviar órdenes de control a otro agente, se libera el anterior como en la tarea 7. Si no se puede
    confirmar, se rechaza el cambio. Al pausar la app, se envía `radicodex-release`, como ahora.
- [ ] **Step 2:** ejecutar

```powershell
bash android/gradlew -p android --offline --no-daemon :app:testGithubDebugUnitTest --tests "*RemoteShack*"
```

  Resultado esperado: FAIL, porque no existe `RemoteAuthV2`.
- [ ] **Step 3:** implementar. La conexión nativa usa `HttpsURLConnection` con un `X509TrustManager` **solo para esa
  conexión**. Comprueba la huella antes de enviar la petición. No sigue redirecciones y espera 10 segundos como máximo.
  La red no se usa en el hilo principal. `onReceivedSslError` compara SPKI en el modo nuevo y el certificado en el
  antiguo. La sesión solo se entrega con `evaluateJavascript`, después de `onPageFinished` y si
  `mayReceiveSession(target, view.url, view.certificate)` es `true`. Se codifica con `JSONObject.quote`.
- [ ] **Step 4:** PASS. Después, ejecutar las tareas de Gradle de `.github/workflows/android.yml` con `--offline`. Si
  falta alguna dependencia en este PC, **se marca como NOT RUN y no se descarga**.
- [ ] **Step 5:** repetir en Android Keystore la firma y el borrado de claves. Para hacerlo en el móvil del propietario,
  hay que pedir permiso. Si no se hace, se marca como **NOT RUN**.
- [ ] **Step 6:** commit `feat(android): keep several stations with keystore identities`.

### Task 9: Prueba completa y documentación

**Files:** Create `tests/remote-v2-e2e.test.cjs`; Modify `docs/` de la estación remota, los textos de origen de la ayuda
y `docs/THIRD-PARTY-REUSE.md` (solo si cambia algo)

**Interfaces — Consumes:** todas las tareas anteriores. **Produces:** pruebas de las condiciones de la fase 1.

- [ ] **Step 1:** escribir pruebas completas con **agentes y clientes reales en procesos separados**, radios simuladas y
  TLS. Cada proceso de prueba se inicia con un archivo auxiliar que usa la opción `interfaces` de la tarea 4. Comprobar:
  1. Activación, dos operadores, tres clientes y dos agentes: cada cliente solo ve las estaciones que tiene permitidas.
  2. **Anular un cliente corta todos sus accesos en menos de 1 segundo.** Los otros siguen funcionando.
  3. **Dos ventanas son un cliente, pero una no mantiene el PTT de la otra.** Esta prueba usa el `txGate` interno y una
     radio simulada, porque la TX sigue apagada en el uso normal.
  4. **Al cambiar la IP, el cliente corrige la dirección y reconoce el agente.** Un impostor en la IP antigua no recibe
     ningún dato del cliente después de TLS.
  5. Si se fuerza el cierre del agente durante cada escritura, el archivo contiene los datos anteriores o los nuevos,
     completos. Si se cierra el cliente de escritorio con el PTT simulado activo, se libera en 1,6 segundos como máximo.
  6. En los registros, la salida y los archivos no aparece ningún código, PIN, contraseña, sesión, clave local ni clave
     privada usados en la prueba. Las claves protegidas se comprueban por separado.
- [ ] **Step 2:** quitar cada protección, una por una, en una **copia temporal** y confirmar que falla alguna prueba.
  Como mínimo, incluir: huella, prueba del código, firma, un solo uso, caducidad, número, permiso, subred, `txGate`,
  ventana, número de pulsación, cierre al anular, CSRF, bloqueo del PIN, marca de restauración y TX apagada. Guardar los
  resultados en `C:\HamRadio\_copilot_runs\r5-station\`. Nunca se quita una protección en la rama de trabajo.
- [ ] **Step 3:** actualizar la ayuda en todos los idiomas. Debe explicar el modo receptor, la activación, las copias, la
  restauración, cómo volver al modo antiguo, la protección de claves en cada sistema y la pérdida de acceso de los
  clientes actuales. También debe advertir de que **el agente no detecta reenvíos desde otro dispositivo de la LAN**.
  `build-help.cjs` cambia los finales de línea de otras páginas: solo se guardan las que cambian de texto.
- [ ] **Step 4:** ejecutar `npm test`, `npm run check` y las pruebas de Android. Escribir PASS, FAIL, BLOCKED o NOT RUN
  con su resultado. Una prueba simulada no se indica como prueba con una radio real.
- [ ] **Step 5:** commit `test(remote): cover phase 1 end to end and document it`.
- [ ] **Step 6:** pedir una revisión independiente de toda la rama y presentar el resultado al propietario. **Para
  hacer push, usar el móvil, el FTX-1 u otra radio, o empezar la fase 2a, hace falta otro permiso.**
