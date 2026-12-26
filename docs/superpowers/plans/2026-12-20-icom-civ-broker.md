# Icom CI-V Broker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the station agent write the Icom `1A 05` menus over USB through a CI-V broker that owns the COM port, with Hamlib connected behind it over local TCP.

**Architecture:** In the v2 radio child (`remote-radio-agent.cjs`) a broker opens the COM port and serves Hamlib on `127.0.0.1:<port>` (`rigctld -r 127.0.0.1:<port>`). One queue, one transaction in flight. The settings service reads and writes `1A 05` through the broker, inside an exclusive section that holds Hamlib's TX-start frames.

**Tech Stack:** Node.js CommonJS, `node:net`, `serialport` (optional, as in `scripts/native-rigctld.cjs`), `node --test`, Hamlib 4.x `rigctld` for the integration test.

**Spec:** `docs/superpowers/specs/2026-12-20-icom-civ-broker-design.md`

## Global Constraints

- Comments, code and commits in English; docs in the 5 languages (es, en, fr, de, it).
- Edit existing files with the split/join helper (`safe.cjs` in the scratchpad); never use `String.replace` with `$` in the replacement.
- Each new test file is added to `package.json` `scripts.test` (the list is explicit).
- Before each commit: `npm run check`, `node scripts/check-secrets.cjs`. Before the last commit: the full `npm test` (≈10 min, in the background, log to the scratchpad).
- Broker transaction timeout: **300 ms**. TX hold during a settings section: at most **1000 ms**, then the section is abandoned and the held frame is sent.
- TX end (`1C 00 00`) jumps the queue. A PTT release is never delayed beyond the transaction already on the wire.
- The settings path sends only `1A 05 <sub>[value]` frames that match a setting of the radio's map. No raw terminal.
- The broker is used only when all of these hold: Icom radio over USB, a CI-V map (`civMenu` or `civSettings`), `serialport` available, and `setConf` without `ptt_type` RTS/DTR. Otherwise startup is unchanged and the menus stay read-only.
- The port opens with DTR and RTS **low**, unless `setConf` sets `dtr_state=ON` or `rts_state=ON`.
- Never open a real COM port in tests. HIL runs only with `RADICODEX_HIL_ICOM` set, and never transmits.
- Local commits only; no push without the owner's explicit confirmation.

## Review Focus

1. A Hamlib frame arrives while a settings transaction is in flight. It must wait and then get its own reply, never the settings reply. Test in Task 3: `hamlib frame waits behind a settings transaction and gets its own reply`.
2. Garbage or a half frame comes from the radio (bytes before `FE FE`, a frame split across chunks). The reader must resync, not wedge. Test in Task 2: `reader resyncs after garbage and joins split frames`.
3. Hamlib disconnects mid-transaction. The broker keeps the port and accepts a new client. Test in Task 3: `hamlib reconnect after a drop mid-transaction`.
4. A non-default CI-V address in `setConf` (`civaddr=0x..`) must be used by both the broker and the settings frames. Test in Task 5: `civaddr in setConf overrides the profile address`.
5. A transceive broadcast (`to = 00`) during a settings transaction goes to Hamlib and does not end the transaction. Test in Task 3: `broadcast during a settings transaction reaches hamlib and is not taken as the reply`.

---

### Task 1: Frame rules (`icom-civ-safety.cjs`)

**Files:**
- Create: `icom-civ-safety.cjs`
- Test: `tests/icom-civ-safety.test.cjs`

**Interfaces:**
- Produces:
  - `CIV` = `{ PREAMBLE: 0xfe, EOM: 0xfd, CONTROLLER: 0xe0, BROADCAST: 0x00, ACK: 0xfb, NAK: 0xfa }`
  - `frame(to: number, body: Buffer|number[], from = 0xe0): Buffer`
  - `parseFrame(bytes: Buffer): { to, from, body: Buffer } | null`. Null unless it starts with `FE FE`, ends with `FD` and is at least 6 bytes long.
  - `isTxStart(body): boolean`. True for `1C 00 01`, `1C 00 02` and `1C 01 02` (tuner start keys TX).
  - `isTxEnd(body): boolean`. True for `1C 00 00`.
  - `settingsBody(setting, value?: string): Buffer`. Hex digits from `setting.read` (e.g. `1A050026`), plus `value` BCD digits two per byte. Throws unless `setting.civ === true`, `/^1A05\d{4}$/` matches `setting.read`, and the value has exactly `setting.digits` digits.
  - `isSettingsBodyFor(body, setting): boolean`. Re-checks a body against the setting before it is sent.

- [ ] **Step 1: Write the failing tests.**

```js
test("frame and parseFrame round-trip", () => {
  const bytes = frame(0x98, [0x1a, 0x05, 0x00, 0x26]);
  assert.deepEqual([...bytes], [0xfe, 0xfe, 0x98, 0xe0, 0x1a, 0x05, 0x00, 0x26, 0xfd]);
  assert.deepEqual(parseFrame(bytes), { to: 0x98, from: 0xe0, body: Buffer.from([0x1a, 0x05, 0x00, 0x26]) });
  assert.equal(parseFrame(Buffer.from([0xfe, 0xfd])), null);
});
test("TX start and end", () => {
  assert.ok(isTxStart(Buffer.from([0x1c, 0x00, 0x01])) && isTxStart(Buffer.from([0x1c, 0x01, 0x02])));
  assert.ok(isTxEnd(Buffer.from([0x1c, 0x00, 0x00])) && !isTxStart(Buffer.from([0x1c, 0x00, 0x00])));
  assert.ok(!isTxStart(Buffer.from([0x1c, 0x00])));               // PTT read
});
test("settingsBody encodes BCD and refuses anything outside the map", () => {
  const beep = { civ: true, read: "1A050026", digits: 4 };
  assert.deepEqual([...settingsBody(beep, "0050")], [0x1a, 0x05, 0x00, 0x26, 0x00, 0x50]);
  assert.deepEqual([...settingsBody(beep)], [0x1a, 0x05, 0x00, 0x26]);
  assert.throws(() => settingsBody(beep, "050"));
  assert.throws(() => settingsBody({ civ: true, read: "1C00", digits: 2 }, "01"));
  assert.throws(() => settingsBody({ read: "1A050026", digits: 4 }, "0050"));
  assert.ok(isSettingsBodyFor(settingsBody(beep, "0050"), beep));
  assert.ok(!isSettingsBodyFor(Buffer.from([0x1c, 0x00, 0x01]), beep));
});
```

- [ ] **Step 2: Run** `node --test tests/icom-civ-safety.test.cjs`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the exports above, as pure functions with no I/O.
- [ ] **Step 4: Run.** Expected: PASS. Add the file to `package.json` `scripts.test`.
- [ ] **Step 5: Commit:** `feat(civ): Icom CI-V frame rules for the broker`.

### Task 2: Transport (`icom-civ-transport.cjs`)

**Files:**
- Create: `icom-civ-transport.cjs`
- Test: `tests/icom-civ-transport.test.cjs`

**Interfaces:**
- Consumes: `parseFrame`, `CIV` (Task 1).
- Produces:
  - `createFrameReader(onFrame: (bytes: Buffer) => void): (chunk: Buffer) => void`. Drops bytes until `FE FE`, emits complete `FE FE … FD` frames, and resets after 64 bytes with no `FD`.
  - `openTransport({ path, baud, dtr = false, rts = false, SerialPort }): Promise<{ write(bytes): Promise<void>, onFrame(cb), onClose(cb), close(): Promise<void> }>`.
    - Opens with `{ path, baudRate: baud, autoOpen: false, hupcl: false }`, then calls `set({ dtr, rts })` before resolving.
    - Echo filter: a received frame byte-equal to the last written frame, within 100 ms of the write, is dropped once.

- [ ] **Step 1: Write the failing tests.**
  - `reader resyncs after garbage and joins split frames`: feed `[0x00, 0xfe]`, then `[0xfe, 0x98, 0xe0, 0xfb]`, then `[0xfd]`. Expect exactly one frame `FE FE 98 E0 FB FD`.
  - `reader drops an endless frame`: 70 bytes after `FE FE` with no `FD`, then a valid frame. Expect only the valid frame.
  - `transport opens with DTR and RTS low and filters one echo`: use a fake `SerialPort` class that records `set()` calls. Expect `set({ dtr: false, rts: false })` before the open promise resolves. Write frame X; the fake port emits X and then a reply R. Expect only R delivered.
  - `transport honours dtr_state ON`: with `dtr: true`, expect `set({ dtr: true, rts: false })`.
- [ ] **Step 2: Run** `node --test tests/icom-civ-transport.test.cjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** No radio logic. `SerialPort` is injected; the default is `require("serialport").SerialPort`, loaded lazily inside `openTransport`.
- [ ] **Step 4: Run.** Expected: PASS. Add the file to `package.json`.
- [ ] **Step 5: Commit:** `feat(civ): serial transport with frame reader and echo filter`.

### Task 3: Broker (`icom-civ-broker.cjs`)

**Files:**
- Create: `icom-civ-broker.cjs`
- Create: `tests/helpers/icom-sim.cjs`. A simulated radio with the same interface as `openTransport`'s result. It answers `03` (frequency), `1C 00` (PTT state), `1A 05 <sub>` reads and writes from a table, and `FA` for unknown frames. It has switches `{ silent, corrupt, delayMs, nak, dropAfterWrite, broadcastDuring }`.
- Test: `tests/icom-civ-broker.test.cjs`

**Interfaces:**
- Consumes: Task 1 and Task 2 (the transport shape).
- Produces: `createBroker({ transport, address, timeoutMs = 300, txHoldMs = 1000, log = () => {} })`, returning:
  - `listen(port = 0): Promise<number>`. Binds `127.0.0.1` only and accepts a single TCP client (Hamlib); a second client gets the socket closed.
  - `transact(body: Buffer): Promise<Buffer>`. Queued; resolves with the reply body (the first frame from the radio addressed to `E0`). Rejects with code `timeout`, `nak` (reply `FA`) or `closed`.
  - `settingsSection(fn: () => Promise<T>): Promise<T>`. While `fn` runs, TX-start frames from Hamlib are held. If one is held for more than `txHoldMs`, `fn`'s next `transact` rejects with code `tx-requested`, the section ends and the held frame is sent.
  - `readPtt(): Promise<boolean|null>`. Sends `1C 00` through the queue; returns true, false or null when the answer is unknown.
  - `close(): Promise<void>`.
  - Hamlib frames are forwarded whole and their reply goes back to Hamlib. Broadcast frames (`to = 00`) always go to Hamlib and never end a transaction. A TX-end frame from Hamlib goes to the head of the queue.

- [ ] **Step 1: Write the failing tests** (simulated radio and a TCP client standing in for Hamlib):
  - `hamlib frame round-trips through the broker`
  - `hamlib frame waits behind a settings transaction and gets its own reply`
  - `broadcast during a settings transaction reaches hamlib and is not taken as the reply`
  - `TX end jumps ahead of queued settings frames`: queue 3 settings reads, then Hamlib sends `1C 00 00`. Expect the radio to log `1C 00 00` second (right after the read already in flight).
  - `TX start is held during a settings section and released after it`
  - `held TX start abandons the section after txHoldMs`: use `txHoldMs: 50` and a section that keeps transacting. Expect a rejection with `tx-requested` and the TX frame sent.
  - `timeout, NAK and corrupt reply reject the transaction and free the queue`
  - `hamlib reconnect after a drop mid-transaction`
  - `second TCP client is refused`
  - `listens on loopback only`: `server.address().address === "127.0.0.1"`.
- [ ] **Step 2: Run** `node --test tests/icom-civ-broker.test.cjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** A FIFO array of `{ body, source: "hamlib"|"settings", resolve, reject }`, one item in flight at a time; reply routing follows the in-flight item.
- [ ] **Step 4: Run.** Expected: PASS. Add the file to `package.json`.
- [ ] **Step 5: Commit:** `feat(civ): single-owner CI-V broker with TX priority`.

### Task 4: Settings over the broker (`radio-settings.cjs`)

**Files:**
- Modify: `radio-settings.cjs`. In `createSettingsService` (around lines 560-660), add the new options and the codec.
- Test: `tests/icom-civ-settings.test.cjs`

**Interfaces:**
- Consumes: `createBroker` (Task 3), `settingsBody` and `isSettingsBodyFor` (Task 1), `tests/helpers/icom-sim.cjs`.
- Produces:
  - `brokerCivCodec(broker)`: a codec with `read(setting)` and `write(setting, value)` that goes through `broker.transact(settingsBody(...))`.
    - Read: checks the reply echoes the `1A 05 <sub>` prefix and returns exactly `setting.digits` BCD digits. Otherwise it throws `Unexpected CI-V reply.`
    - Write: requires `FB`.
    - The codec ignores `send` and is exported.
  - New options for `createSettingsService`:
    - `confirmRx?: () => Promise<boolean>`. Called right after the existing TX check. It resolves `true` only when the radio has just answered "not transmitting". Anything else (`false`, a throw) refuses with 409 and the audit reason `rx-unconfirmed`.
    - `exclusive?: (fn) => Promise`. Wraps backup through restore. An error with `code === "tx-requested"` is recorded as `abandoned`, the restore is not attempted, and the call returns 409.
  - Existing behaviour is unchanged when the options are absent.

- [ ] **Step 1: Write the failing tests.** Wire a real broker to the simulated radio and the `ic7610-civmenu` settings, with `codec` set per setting to `brokerCivCodec(broker)`.
  - `reads and writes a 4-digit BCD item with backup and read-back`: `Function > Beep Sound (MAIN)` (`1A050026`), from 0100 to 0050.
  - `restores the old value when the read-back differs`: the simulator keeps the old value.
  - `refuses when the radio is in TX or PTT state is unknown`: `readPtt` returns true or null, and the simulator logs no `1A 05` write.
  - `refuses a value outside the map and never sends it`
  - `two operators at once: the second gets 409`
  - `disconnect during write: unconfirmed, no retry, audited`: with `dropAfterWrite`, the audit has `written` but no `restored`, and the status is 502.
  - `TX request during the section abandons it`
  - `locked items stay locked`: `Function > TX Delay > HF` gives 403 and the simulator logs nothing.
- [ ] **Step 2: Run** `node --test tests/icom-civ-settings.test.cjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the codec and the two options with the smallest change to `createSettingsService`.
- [ ] **Step 4: Run** this test and `tests/radio-settings.test.cjs` and `tests/menu-unlocks.test.cjs`. Expected: all PASS. Add the new file to `package.json`.
- [ ] **Step 5: Commit:** `feat(settings): Icom 1A 05 reads and writes through the CI-V broker`.

### Task 5: Profiles and agent wiring

**Files:**
- Create: `data/icom-civ-profiles.json`: `{ format: "radicodex-icom-civ-profiles", version: 1, source, models: { "<radio id>": { address, family } } }`.
- Modify: `remote-radio-agent.cjs`:
  - `runRadioAgent` decides whether to use the broker, opens it, and starts rigctld with `-r 127.0.0.1:<brokerPort>` (no `-s`, keeping `--set-conf`).
  - `createRemoteAgent` receives `civBroker`.
- Modify: `remote-agent.cjs`, around lines 690-730:
  - With `options.civBroker`, the CI-V family is writable: `familySettings(settingsFamily, undefined, { unlocks: menuUnlocks })` with `codec: brokerCivCodec(broker)` on `civ` items.
  - `liveFor` accepts those ids.
  - `confirmRx: async () => (await broker.readPtt()) === false`. For the IC-R8600 (`noTx` in the catalog) it returns `true` without asking.
  - `exclusive: fn => broker.settingsSection(fn)`.
- Modify: `remote-station.cjs`. No change to `buildPlan`: the child owns the decision. Only the log text, if needed.
- Test: extend `tests/icom-civ-settings.test.cjs` and add `tests/icom-civ-agent.test.cjs`.

Addresses (Hamlib 4.7.2 `rigs/icom/*.c`, "default address"):

| Radio | Address |
|---|---|
| IC-7100 | `88` |
| IC-7300 | `94` |
| IC-7300MK2 | `B6` |
| IC-7410 | `80` |
| IC-7600 | `7A` |
| IC-7610 | `98` |
| IC-7700 | `74` |
| IC-7760 | `B2` |
| IC-7850/7851 | `8E` |
| IC-9100 | `7C` |
| IC-9700 | `A2` |
| IC-705 | `A4` |
| IC-905 | `AC` |
| IC-R8600 | `96` |

The IC-7200 (`76`) and the IC-7800 (`6A`) are listed with no family, so their menus stay read-only.

Validation status, per the owner (20-12): what Hamlib does for an Icom (frequency, mode, split, meters, PTT) counts as validated on real radios, because Hamlib is field-proven. The broker forwards it unchanged, and Task 6 proves it with real `rigctld`. The `1A 05` menu writes are not Hamlib code: they keep the "not checked on this radio" mark, and they keep the existing read-back and restore, until an owner-present HIL run.

- [ ] **Step 1: Write the failing tests.**
  - `useBroker decision`: export `useCivBroker({ entry, rigctld, SerialPortAvailable })` from `remote-radio-agent.cjs`. It returns `{ address }` or `null` with a reason. Cover:
    - Icom with a map: uses the broker.
    - Non-Icom: no broker.
    - `ptt_type=RTS` in setConf: null, reason `ptt-line`.
    - No serialport: null, reason `no-serialport`.
    - IC-7200: null, reason `no-map`.
  - `civaddr in setConf overrides the profile address`: `civaddr=0x9a` gives `{ address: 0x9a }`.
  - `rigctld goes through the broker`: with a fake `spawnProcess` and a fake transport, the args contain `-r 127.0.0.1:<port>` and no `-s`, and `--set-conf` is kept.
  - `agent exposes writable CI-V items only with a broker`: `createRemoteAgent` with and without `civBroker`. The `ic9700-civmenu` items are writable only with it, and locked items stay locked.
  - `every Icom profile address matches the table above, and every mapped family has a profile`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - When the broker is not used, log the reason in one line, e.g. `CI-V menus read-only: ptt-line`.
  - The broker closes in `stopRigctld` / `onExit`.
  - If the broker fails to open, fall back to the current path (Hamlib on the COM) and log it.
- [ ] **Step 4: Run** the new tests plus `tests/remote-radio-agent*.test.cjs` and `tests/remote-v2*.test.cjs` (whichever exist). Expected: PASS. Add the files to `package.json`.
- [ ] **Step 5: Commit:** `feat(remote): Icom radios use the CI-V broker; menus writable`.

### Task 6: Hamlib integration and HIL tests

**Files:**
- Create: `tests/icom-civ-hamlib.test.cjs`.
  - Finds `rigctld` with `findHamlibBinary`; skips if absent.
  - Starts the broker on the simulated IC-7610, then `rigctld -m 3078 -r 127.0.0.1:<port>`. Take the IC-7610 model number from `data/remote-station-catalog.json` (`hamlibModel`), not from memory.
  - Then runs `f`, `F 14074000`, and `t` over the rigctld TCP port, with a settings write in between.
  - Expect all answers correct, and the write's read-back to match.
- Create: `tests/icom-civ-hil.test.cjs`.
  - Skipped unless `RADICODEX_HIL_ICOM=<COM>` and `RADICODEX_HIL_ICOM_RADIO=<radio id>` are set.
  - Opens the real port through the broker, reads 3 class-`rx` items, and writes one (`Beep level` or the model's first writable `rx` enum) to another value and back.
  - Never touches `1C`. Prints `HIL: owner must be present`.
- Add both files to `package.json`. The Hamlib test is allowed to skip in CI.

- [ ] **Step 1: Write both tests.**
- [ ] **Step 2: Run** `node --test tests/icom-civ-hamlib.test.cjs`. Expected: PASS (or SKIP if Hamlib is missing). If Hamlib times out while frames are held, lower the hold or report the finding as a ruling before changing the spec values.
- [ ] **Step 3: Commit:** `test(civ): Hamlib through the broker and owner-only HIL`.

### Task 7: Docs, changelog, full suite

**Files:**
- Modify: `docs/REMOTE_STATION.md` and `docs/i18n/{en,fr,de,it}/REMOTE_STATION.md`. Replace the closing sentence of the Icom paragraph added in `f5e1e688` ("…se muestran pero no se escriben…") with how the broker works, when it is used, the reasons it is not, and the HIL step.
- Modify: `CHANGELOG.md`: an entry under `### Añadido`.
- Modify: `package.json` if `serialport` must be listed as an optional dependency. Check how `native-rigctld.cjs` is packaged first; do not add an install step.

- [ ] **Step 1: Edit** the docs and the changelog.
- [ ] **Step 2: Run** `npm run check` and `node scripts/check-secrets.cjs`. Expected: ok and `clean`.
- [ ] **Step 3: Run** the full `npm test` in the background. Expected: 0 failures.
- [ ] **Step 4: Commit:** `docs(remote): Icom CI-V broker`.
