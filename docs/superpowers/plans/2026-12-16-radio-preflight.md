# Preflight por radio: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que el titular pase, desde el panel local, un preflight de RX y de cada modo de TX por radio, por el camino de los operadores remotos. Los informes quedan en la estación, el titular valida la radio, y una radio nueva o cambiada no se ofrece en remoto hasta validarla.

**Architecture:**
- La lógica pura (pasos, límites, evaluación e informe) va en `remote-preflight.cjs`.
- Los archivos (informes, validación y radios `legacy`) van en `remote-preflight-store.cjs`.
- El central añade una sesión interna `preflight:<radioId>`, que pasa por `keyRadio`/FT8/CW igual que un cliente, y el bloqueo por radio y por modo.
- El panel de administración añade sus rutas y su tarjeta.

**Tech Stack:** Node 22 CommonJS, `node:test`, ffmpeg (ya es dependencia del audio), el arnés `tests/helpers/remote-2a.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-16-radio-preflight-design.md`

## Global Constraints
- **Nada sale de la estación:** sin red, sin GitHub y sin relé. Solo hay exportación por descarga desde 127.0.0.1.
- **TX:**
  - la potencia se lee y nunca se escribe;
  - ningún camino de TX nuevo: todo pasa por `keyRadio`/`ftxKey`, con `txPermit`, la puerta de grupo, la inhibición, el TOT, el registro `tx-start`/`tx-end` y `confirmRx`.
- **Arranque:** solo con la TX de la radio activada y las marcas `ownerPresent: true` y `dummyLoad: true` en esa ejecución.
- **Límites de la prueba:**
  - ROE por defecto 2,0, en el rango [1,5, 3,0];
  - topes de TX: voz 5 s, CW 10 s, FT8/FT4 `ftxTx.maxKeyedMs(mode)`;
  - RX confirmada ≤ 2 s tras soltar.
- **Contenido de las pruebas:** voz con un tono de 1 kHz durante 3 s por el enlace Opus; CW `TEST` a 20 ppm, memoria 1; FT8/FT4 con el texto `TEST`, la ventana siguiente y `audioHz` 1500.
- **Archivos:** 20 informes por radio en `<configDir>/preflight/<radioId>/<ISO con : → ->.json`. La validación va en `<configDir>/preflight/<radioId>/validation.json` y las radios `legacy` en `<configDir>/preflight/legacy.json`.
- **Huella:** sha256 del JSON canónico (claves ordenadas) de:
  - la entrada de la radio del supervisor (la salida de `validateRadios` para esa radio);
  - `{ resources, isolated }` del almacén;
  - `ratedPowerW` de `store.radioTx`.
- **Estados por radio:** `validated` | `legacy` | `pending` | `stale`. Solo `validated` y `legacy` se ofrecen en remoto.
- **Modos:** `voice` (`cmd ptt` con o sin voz), `cw` (`cmd cw`), `ft8`, `ft4` (`/api/ftx/tx`).
  - Con `validated`, solo pasan los modos `ok` del informe validado.
  - Con `legacy`, pasan todos.
- **Código:** en inglés; los textos al usuario, en español. Los archivos se crean con LF, sin dependencias nuevas.

## Review Focus
1. Pulsar **Parar**, o cerrar la sesión de administración, en mitad de una TX suelta el PTT y deja el informe `cancelled` (prueba en la tarea 4).
2. Que otro operador tenga el control al arrancar hace que el preflight se niegue sin tocar la radio (tarea 4).
3. Una configuración que cambia después de validar pasa la radio a `stale` y bloquea el control remoto (tarea 3).
4. Si `validation.json` o un informe no se pueden leer (corruptos), la radio queda `pending` y nunca `validated` (tarea 2).
5. Una potencia leída por encima del límite de la prueba corta en la primera muestra y marca el modo como `fail` (tarea 1).

---

### Task 1: Lógica pura del preflight

**Files:**
- Create: `remote-preflight.cjs`
- Test: `tests/remote-preflight.test.cjs`

**Interfaces:**
- Produces:
  - `MODES = ["voice","cw","ft8","ft4"]`.
  - `LIMITS = { swrDefault: 2.0, swrMin: 1.5, swrMax: 3.0, voiceMs: 5000, cwMs: 10000, rxConfirmMs: 2000, history: 20 }`.
  - `validateRun(body, { bandsOf, supported }) -> run | throws PreflightError(code)`:
    - `body` tiene exactamente `{ radioId, freqHz, powerLimitW, swrLimit, modes, ownerPresent, dummyLoad }`;
    - `bandsOf(freqHz)` devuelve el nombre de la banda o null;
    - `supported` es el subconjunto de `MODES` que la radio admite.
  - `evaluateTxSamples(samples, { powerLimitW, swrLimit }) -> { status: "ok"|"fail", reason, maxPowerW, maxSwr, maxAlc }`, donde `samples` es `[{ powerW, swr, alc }]` y cada valor puede ser null.
  - `runPreflight(io, run, { signal }) -> report` (ver el formato abajo).
  - `toMarkdown(report) -> string`.
  - `fingerprint(parts) -> hex`.
  - `class PreflightError extends Error { code }`.
- `io` es lo que inyecta la tarea 4. Todas sus funciones son async salvo `now`:
  - `identify()` → `{ model, firmware|null }`;
  - `readRx()` → `{ freqHz, mode, smeter|null }`;
  - `setFreq(hz)`; `setMode(mode)`;
  - `rxAudio(ms)` → `{ configured, packets }`;
  - `menuCount()` → número o null;
  - `transmit(mode, { onSample })` → `{ keyed, released, rxConfirmedMs }`. Lanza una transmisión y llama a `onSample({ powerW, swr, alc })` al menos cada 500 ms mientras dura. Devolver `false` desde `onSample` corta la transmisión;
  - `restore({ freqHz, mode })`; `release()`;
  - `now()`.
- `report`:
  - `{ id, radioId, startedAt, endedAt, version, profile, model, firmware, run, outcome: "complete"|"failed"|"cancelled"|"interrupted", steps: [{ id, status: "ok"|"fail"|"n/a"|"unsupported"|"skipped", values, reason }] }`;
  - ids de paso: `identify`, `rx-freq`, `rx-audio`, `menu`, `tx-voice`, `tx-cw`, `tx-ft8`, `tx-ft4`, `restore`.

- [ ] **Step 1: Write the failing tests**

```js
test("validateRun refuses without the owner's marks or outside the bands", () => {
  const ctx = { bandsOf: hz => (hz >= 7e6 && hz <= 7.3e6 ? "40m" : null), supported: ["voice", "ft8"] };
  const good = { radioId: "r1", freqHz: 7074000, powerLimitW: 10, swrLimit: 2, modes: ["voice", "ft8"], ownerPresent: true, dummyLoad: true };
  assert.equal(pf.validateRun(good, ctx).swrLimit, 2);
  for (const bad of [{ ownerPresent: false }, { dummyLoad: false }, { freqHz: 14074000 }, { swrLimit: 3.5 }, { modes: ["cw"] }, { modes: [] }, { extra: 1 }])
    assert.throws(() => pf.validateRun({ ...good, ...bad }, ctx), pf.PreflightError);
});
test("evaluateTxSamples fails on the first sample over a limit", () => {
  assert.equal(pf.evaluateTxSamples([{ powerW: 9, swr: 1.4, alc: 0.2 }], { powerLimitW: 10, swrLimit: 2 }).status, "ok");
  assert.match(pf.evaluateTxSamples([{ powerW: 12, swr: 1.2, alc: null }], { powerLimitW: 10, swrLimit: 2 }).reason, /potencia/i);
  assert.match(pf.evaluateTxSamples([{ powerW: 5, swr: 2.4, alc: null }], { powerLimitW: 10, swrLimit: 2 }).reason, /ROE/);
  assert.equal(pf.evaluateTxSamples([{ powerW: null, swr: null, alc: null }], { powerLimitW: 10, swrLimit: 2 }).status, "ok", "no meters is not a failure");
});
test("runPreflight: all modes pass, restores and releases", async () => { /* fake io: every step ok; expect outcome complete, steps in order, restore called with the first readRx values, release called once */ });
test("runPreflight: a TX failure stops the remaining TX steps", async () => { /* voice onSample powerW 15 > 10: tx-voice fail, tx-ft8 skipped, onSample returned false, outcome failed, restore+release still called */ });
test("runPreflight: abort while keyed gives cancelled and still restores", async () => { /* AbortController aborted inside transmit; outcome cancelled */ });
test("runPreflight: RX not confirmed within 2 s fails the mode", async () => { /* transmit returns rxConfirmedMs 2500 */ });
test("toMarkdown names every step and the outcome", () => { /* contains "tx-voice" and "complete" */ });
```

Escribe los tres cuerpos `/* … */` con un `fakeIo(overrides)` que registre las llamadas. Las aserciones son las de cada comentario.

- [ ] **Step 2:** `node --test tests/remote-preflight.test.cjs`. Expected: FAIL (`Cannot find module`).
- [ ] **Step 3: Implementa `remote-preflight.cjs`.**
  - `runPreflight` sigue los pasos en el orden de la spec.
  - Un `fail` en `tx-*` marca `skipped` los `tx-*` que quedan.
  - `restore` y `release` se ejecutan siempre, en un `finally`.
  - Una excepción de `io` da `interrupted`; un `signal.aborted` da `cancelled`.
  - `rx-audio` queda `n/a` si `configured` es false.
  - `menu` queda `n/a` si `menuCount()` devuelve null.
- [ ] **Step 4:** `node --test tests/remote-preflight.test.cjs`. Expected: PASS.
- [ ] **Step 5:** commit con `feat(remote): preflight planner and report`.

### Task 2: Almacén de informes y validación

**Files:**
- Create: `remote-preflight-store.cjs`
- Test: `tests/remote-preflight-store.test.cjs`

**Interfaces:**
- Consumes: el formato `report` de la tarea 1.
- Produces: `createPreflightStore({ dir, now = Date.now })`, que devuelve:
  - `save(report)`: escribe y poda a 20;
  - `list(radioId)`: `[{ id, startedAt, outcome }]`, de nuevo a viejo;
  - `get(radioId, id)`: el informe o null;
  - `validate(radioId, id, print)`: lanza `PreflightError("NOT_VALIDATABLE")` si el informe no es `complete` o tiene algún `fail`;
  - `status(radioId, print)`: `{ state, modes }`;
  - `markLegacyOnce(radioIds)`: solo la primera vez que no existe `legacy.json`;
  - `dropLegacy(radioId)`.
- Reglas:
  - `status`:
    - `validated` si `validation.print === print`;
    - `stale` si existe la validación pero la huella es otra;
    - `legacy` si la radio está en `legacy.json` y `legacy.json[radioId] === print`;
    - en cualquier otro caso, `pending`.
  - `markLegacyOnce` guarda `{ [radioId]: print }`. Una `legacy` cuya huella cambia pasa a `pending`.
  - `modes`: en `validated`, los `tx-*` en `ok` del informe validado; en `legacy`, `MODES` completo; en el resto, `[]`.
  - Escritura atómica: archivo temporal y `rename`, con modo 0o600 y la carpeta 0o700.
  - El `radioId` debe cumplir `^[a-z0-9][a-z0-9-]{0,31}$`; el id del informe, `^[0-9TZ-]{20,30}$`. Cualquier otro valor lanza error.
  - Un JSON ilegible equivale a «no existe».

- [ ] **Step 1: Write the failing tests:**
  - `save keeps the 20 newest`;
  - `validate refuses failed or cancelled reports`;
  - `status: validated, stale after a print change, legacy only with the same print, pending otherwise`;
  - `markLegacyOnce writes only the first time`;
  - `corrupt validation.json reads as pending`;
  - `path traversal ids are refused` (`"../x"`, `"a/b"`).
  Usa una carpeta temporal de `fs.mkdtempSync`.
- [ ] **Step 2:** ejecútalos. Expected: FAIL.
- [ ] **Step 3: Implementa `remote-preflight-store.cjs`.**
- [ ] **Step 4:** ejecútalos. Expected: PASS.
- [ ] **Step 5:** commit con `feat(remote): preflight report store and validation`.

### Task 3: Bloqueo en el central (radio y modo)

**Files:**
- Modify: `remote-central.cjs`:
  - `createCentral`: crea `preflightStore` en `<configDir>/preflight` y llama a `markLegacyOnce` con las huellas actuales al arrancar;
  - `claimFor`;
  - `keyRadioNow` (modo `voice`/`cw`);
  - `case "POST /api/ftx/tx"` (modos `ft8`/`ft4`);
  - `viewFor` (estado).
- Test: `tests/remote-central-preflight.test.cjs`, con `startCentral` de `tests/helpers/remote-2a.cjs`.

**Interfaces:**
- Consumes: `createPreflightStore`, `fingerprint`.
- Produces:
  - `printOf(radioId) -> hex`: la huella de la spec;
  - `preflightGate(clientId, radioId, mode|null) -> null | reason`:
    - null para la sesión interna `preflight:<radioId>`;
    - `"Pendiente de preflight del titular."` si el estado no es `validated`/`legacy`;
    - `"Modo no validado en el preflight."` si `mode` no está en `modes`.
  - En `viewFor`: `preflight: { state, modes }`.
- Dónde se aplica:
  - `claimFor` devuelve `{ ok: false, reason: "preflight" }` cuando `preflightGate(clientId, radioId, null)` no es null; la ruta contesta 403 con ese texto;
  - `keyRadioNow` comprueba el modo antes de reservar: `cmd ptt`/`value: true` es `voice` y `cmd cw` es `cw`;
  - la ruta FT8 comprueba `parsed.mode`;
  - `tune` y `amp` no cambian.

- [ ] **Step 1: Write the failing tests:**
  - `a radio configured before the update is legacy: claims and PTT work as today`: el `configDir` existe sin `legacy.json` y se arranca el central;
  - `a radio added after legacy.json exists is pending: claim refused 403 "Pendiente de preflight del titular."`;
  - `validated radio: voice allowed, cw refused 403 "Modo no validado en el preflight."`: siembra un informe `complete` con `tx-voice` ok y `tx-cw` unsupported, y valida con la huella actual;
  - `changing the radio's resources after validation makes it stale and refuses the claim`;
  - `listening is never blocked`: `GET /api/state` devuelve 200 con `preflight.state === "pending"`.
- [ ] **Step 2:** ejecútalos. Expected: FAIL.
- [ ] **Step 3: Implementa** según las Interfaces.
- [ ] **Step 4:** ejecuta los tests nuevos más `tests/remote-central-tx.test.cjs` y `tests/remote-central-routes.test.cjs`. Expected: PASS. El arnés crea un `configDir` nuevo por prueba, así que sus radios deben quedar `legacy` y no romper nada. Comprueba que es así.
- [ ] **Step 5:** commit con `feat(remote): preflight gate per radio and mode`.

### Task 4: Ejecución del preflight en el central

**Files:**
- Modify: `remote-central.cjs`:
  - `permissionOf`: devuelve el permiso de la ejecución para `preflight:<radioId>`;
  - `streamCount` y `clientBeatAt`: la sesión interna cuenta 1 stream mientras corre y el ejecutor renueva el latido cada 1 s;
  - `admin.preflight`.
- Create: `remote-preflight-tone.cjs`. Ejecuta `ffmpeg -f lavfi -i sine=frequency=1000:sample_rate=48000:duration=3 -c:a libopus -b:a 24k -frame_duration 20 -application voip -f ogg -` y separa los paquetes con `OggPacketParser` de `remote-audio.cjs`, saltando OpusHead y OpusTags. Usa el ffmpeg que resuelve `remote-audio.cjs`. Exporta `opusTone() -> Promise<Buffer[]>`.
- Test: `tests/remote-central-preflight.test.cjs` (se amplía); `tests/remote-preflight-tone.test.cjs` se salta si no hay ffmpeg, igual que las pruebas de audio que ya existen.

**Interfaces:**
- Consumes: `runPreflight`, `validateRun`, `preflightStore`, `keyRadio`, `ftxSessions`/`ftxKey`, `forwardUplink`, `stopRadio`, `callRadio({type:"confirm-rx"})`, `claimFor`, `dropClient`.
- Produces `central.admin.preflight`:
  - `start(body) -> { ok, id } | { ok:false, code }`. Codes: `TX_NOT_ENABLED`, `BUSY` (otro titular del control o TX en curso), `RUNNING`, `RUN_INVALID`;
  - `stop(radioId) -> boolean`;
  - `state(radioId) -> { running, step, reportId|null }`;
  - `list(radioId)`; `get(radioId,id)`;
  - `validate(radioId,id)`: usa `printOf`;
  - `status(radioId)`.
- **`io` de la tarea 1 sobre el central** (`clientId = "preflight:" + radioId`, `who = { operatorId: "owner-preflight" }`, entrada `"local"`):
  - `transmit("voice")`: `keyRadio(... { cmd:"ptt", value:true, voice:true, window, press:1 }, null, live, { digital: { entry: "local" } })`. Los paquetes de `opusTone()` entran por `forwardUplink` cada 20 ms, con latidos por `callRadio(... "POST /api/heartbeat")` igual que en `ftxTick`. Después, `ptt false`.
  - `transmit("cw")`: `keyRadio(... { cmd:"cw", text:"TEST", wpm:20, slot:1, window, press:1 })`. Espera a que el estado vuelva a `rx` o a 10 s; al llegar a 10 s, ejecuta `stopRadio`.
  - `transmit("ft8"|"ft4")`: crea la sesión en `ftxSessions`, como la ruta, con `{ mode, message:"TEST", slot:"even", audioHz:1500 }` y llama a `ftxKey`.
  - Muestras: `info.get(radioId).snapshot.meters` (`po`, `swr`, `alc`; los que falten van a null) cada 500 ms.
  - `rxConfirmedMs`: el tiempo entre soltar y la respuesta 200 de `confirm-rx`.
  - `rxAudio(ms)`: cuenta los paquetes que llegan a `relayAudio(radioId, …)` durante `ms`. `configured` vale `audioInputOf(cfg)` no vacío. Se desvía de la spec: «hay audio» en vez de RMS, porque el central no recibe RMS.
  - `menuCount()`: `callRadio(radioId, { type:"call", route:"GET /api/settings", … })` y el número de ítems con `value != null`. Si falla, null.
  - `release()`: `dropClient(clientId, "preflight")`.
- `stop` y el cierre de la sesión de administración abortan la `signal`. Un `closing` del central también la aborta, con resultado `interrupted`.

- [ ] **Step 1: Write the failing tests** (radio simulada del arnés, `enableTx(env, 10)`):
  - `preflight refuses when TX is off (TX_NOT_ENABLED) and when another client holds control (BUSY)`;
  - `full run on a simulated radio: voice and ft8 key and release, report complete, tx-start/tx-end logged with operatorId owner-preflight`: si el arnés no tiene audio de TX, `voice` y `ft8` deben dar `unsupported`. Ajusta la aserción a lo que declare el arnés;
  - `stop during TX releases PTT and the report is cancelled`;
  - `power above the run limit fails tx-voice and skips the rest`: el simulador devuelve `po` por encima;
  - `validate then status is validated with the ok modes`.
- [ ] **Step 2:** ejecútalos. Expected: FAIL.
- [ ] **Step 3: Implementa** según las Interfaces.
- [ ] **Step 4:** ejecuta los tests nuevos más `remote-central-tx`, `remote-central-audio` y `remote-ftx`. Expected: PASS.
- [ ] **Step 5:** commit con `feat(remote): run the preflight through the remote TX path`.

### Task 5: Panel de administración, exportación y documentación

**Files:**
- Modify: `remote-admin.cjs`: rutas nuevas, todas con `auth: true`:
  - `GET /api/admin/preflight?radioId=`: `{ status, state, reports }`;
  - `POST /api/admin/preflight/start`: el cuerpo es el de `validateRun`;
  - `POST /api/admin/preflight/stop` con `{ radioId }`;
  - `POST /api/admin/preflight/validate` con `{ radioId, reportId }`;
  - `GET /api/admin/preflight/export?radioId=&reportId=&format=json|md`: con `Content-Disposition: attachment`.
  Además, el cierre de sesión llama a `preflight.stop` en todas las radios.
- Modify: `remote-admin.html` y `remote-admin-ui.js`. Una tarjeta «Preflight» por radio muestra:
  - el estado (`Validada` / `Sin preflight (aviso)` / `Pendiente` / `Configuración cambiada`);
  - un formulario: frecuencia en kHz, límite en W, ROE, casillas de modo (las no admitidas, deshabilitadas con su motivo) y las dos casillas de declaración, sin marcar por defecto;
  - los botones Iniciar y Parar, el progreso por paso y la lista de informes con Validar (solo en los validables), JSON y Markdown.
- Modify:
  - `docs/REMOTE_STATION.md`: una sección «Preflight por radio»;
  - `CHANGELOG.md` en [Unreleased];
  - `docs/estado/INFORME-TX-REMOTA-2026-12-15.md`;
  - `package.json`: los tres tests nuevos;
  - `scripts/stage-app.sh`: `remote-preflight.cjs`, `remote-preflight-store.cjs` y `remote-preflight-tone.cjs`.
- Test: amplía `tests/remote-central-admin.test.cjs`:
  - `preflight routes need the admin session`;
  - `export md is an attachment and holds no PIN or key fields`;
  - `logout stops a running preflight`.

- [ ] **Step 1:** escribe los tests de rutas. **Step 2:** FAIL. **Step 3:** implementa las rutas y la interfaz. **Step 4:** PASS.
- [ ] **Step 5:** comprueba la interfaz en el navegador del panel con la estación simulada: carga la tarjeta, los formularios se validan y la exportación descarga el archivo. No hagas TX real.
- [ ] **Step 6:** ejecuta la suite completa, `npm run check` y `node scripts/check-secrets.cjs`. Commit con `feat(remote): preflight card, export and docs`.

### Fuera del plan (lo hace el titular, presente)
- La primera ejecución real en la FTX-1 a ≤10 W con carga ficticia, y en la QMX+ si quiere. El agente no la lanza solo.
