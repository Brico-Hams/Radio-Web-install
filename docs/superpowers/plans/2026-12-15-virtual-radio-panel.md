# Virtual Radio Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this project every task is executed by GitHub Copilot CLI (`~/.claude/bin/copilot.sh --write`); Claude reviews the diff, runs the full suite and commits (owner rule).

**Goal:** A remote operator holding control of a radio sees and changes its front-panel and menu settings live from the v2 console (PC and Android), within their TX permit and power limit, and the admin declares per-radio accessories (antenna fixed/dynamic, tuner, amplifier, rotor).

**Architecture:** `radio-settings.cjs` gains an explicit setting class (`rx | tx | power | never`) per item and a layer-1 front-panel catalog built from the agent's Hamlib caps. The central classifies each write on its own, checks the operator's permit by class (power judged on the requested watts) and forwards `{class, limitW}`; the agent re-checks and writes through a new narrow settings path in `rigctld-client.cjs` that never opens the TX gate. The console gets a "Radio" tab (Front panel + Menus).

**Tech Stack:** Node.js (CommonJS, `node:test`), vanilla JS console (`remote-ui.js`), Kotlin Android WebView shell (`RemoteShackV2.kt`), Hamlib rigctld.

**Spec:** `docs/superpowers/specs/2026-12-15-virtual-radio-panel-design.md` (sections 0–6 and "Decisions after the builder check").

## Global Constraints

- Keying never goes through settings: MOX/TUNE use the existing `/api/cmd` and tune flows; radio VOX ON, BK-IN/QSK and any keying menu are class `never` remotely.
- Unknown items (no explicit class, unknown Hamlib ext names) are `never`. Exclusion scopes `tx-region`, `tx-safety`, `link`, `maintenance`, `calibration-reset` are `never`.
- `rx`: control holder only. `tx`: holder + `permission.transmit` + admin TX enabled for the radio. `power`: as `tx` + requested watts ≤ `min(permission.maxPowerW, effective rated max)`; lowering power is always allowed for the holder. Band/frequency is not checked for settings.
- The central never trusts a class sent by the agent; the agent re-checks independently.
- Settings writes never open the TX gate; the existing `RECEIVE_LINE` list stays unchanged.
- No settings write while TX or TX state unknown; backup → write → read-back → restore stays as in `createSettingsService`.
- FTX-1 `PC`: integer watts; head 1 (field) 1–10 W, head 2 (SPA-1) 5–100 W; anything else refused before writing.
- Amplifier in OPERATE: permit and power checks use the owner-declared amplifier output.
- New UI strings in es/en/fr/de/it via `ui-translations.js`. Code and commits in English.
- Never weaken TX limits, band locks, RX-only flags, emergency paths, Dry TX or TX-52. No test skipped or disabled.
- Third-party manuals stay in `C:\HamRadio\_copilot_runs\cat-refs` (outside git); catalog entries cite document title and section, no copied text beyond command mnemonics/ranges.

## Review Focus

1. A write arrives while the radio just went into TX between the central check and the agent write → agent refuses (409), nothing written. Test in Task 4.
2. Operator's radio is already above their power limit and they request a lower value → allowed; requesting the same or higher above the limit → 403. Test in Task 4.
3. Two clients: the viewer (not control holder) sends a write → 403, no backup read. Test in Task 4.
4. A Hamlib ext level/func name not in the class map (new firmware) → listed read-only with class `never`, write 403. Test in Task 2.
5. Console refresh while the user is dragging a slider must not overwrite the value being edited, and refresh pauses during TX. Test in Task 6.

---

## Phase 1 — shippable alone (delivery)

### Task 1: Setting classes in the catalog

**Files:**
- Modify: `radio-settings.cjs`, `data/radio-settings-catalog.json`
- Create: `scripts/classify-settings.cjs` (one-off generator, kept for re-runs)
- Test: `tests/radio-settings.test.cjs`

**Interfaces:**
- Produces: `settingClass(setting) -> "rx"|"tx"|"power"|"never"` (reads `setting.class`; missing/invalid → `"never"`; any `exclusion` → `"never"`); every item returned by `familySettings()` carries `class`. Catalog gets top-level `"classes": { "keying": [labels…], "tx": [labels…], "power": [labels…] }` used only by the generator.

- [ ] **Step 1: Failing tests** — `every FTX-1 menu item has an explicit class`; `items with an exclusion are never`; `VOX on/off, BK-IN, QSK items are never`; `MIC GAIN, PROC LEVEL, VOX GAIN, VOX DELAY, KEYER SPEED are tx`; `settingClass({}) === "never"`; `ic705-civ writable items all have a class`.
- [ ] **Step 2: Run** `node --test tests/radio-settings.test.cjs` → FAIL (`settingClass` undefined).
- [ ] **Step 3: Implement** `settingClass` and the generator: rule order exclusion → keying list → power list → tx list → receive groups (display, AGC, NB/NR, filter, scope, audio out) → else `never`. Run the generator once, commit the resulting `class` fields in the catalog. Claude reviews the generated diff item by item for the keying/power lists.
- [ ] **Step 4: Run** the test file → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(settings): explicit rx/tx/power/never class per catalog item`.

### Task 2: Layer-1 front panel from Hamlib caps

**Files:**
- Modify: `radio-settings.cjs`, `remote-agent.cjs:660-680` (settings service setup), `remote-agent.cjs:2517-2540` (routes)
- Test: `tests/radio-settings.test.cjs`, `tests/remote-agent-v2.test.cjs`

**Interfaces:**
- Produces: `frontPanelSettings(caps) -> Setting[]` with ids `hl:L:<NAME>` / `hl:U:<NAME>`, `kind: "level"|"func"`, `range` from caps, `class` from `FRONT_CLASS` = `{ AF:"rx", RF:"rx", SQL:"rx", PREAMP:"rx", ATT:"rx", AGC:"rx", NR:"rx", NB:"rx", NOTCHF:"rx", ANF:"rx", APF:"rx", IF:"rx", PBT_IN:"rx", PBT_OUT:"rx", CWPITCH:"tx", KEYSPD:"tx", MICGAIN:"tx", COMP:"tx", VOXGAIN:"tx", VOXDELAY:"tx", MONITOR_GAIN:"rx", RFPOWER:"power", VOX:"never", COMP_FUNC:"tx", TUNER:"never", MOX:"never" }`; anything else `never`.
- Produces: `hamlibCodec` with `readCommand(s)` → `l NAME` / `u NAME`, `writeCommand(s,v)` → `L NAME v` / `U NAME v`, `parse(s, reply)`.
- Agent: settings list = `frontPanelSettings(caps)` + family menu items; the `options.radioId === "yaesu-ftx-1"` checks become `radioSettings.familyOf(options.radioId) === "ftx1-menu"` (fixes v2 id `ftx-1`).

- [ ] **Step 1: Failing tests** — `frontPanelSettings maps AF to rx with caps range`; `unknown ext level is never and not writable` (Review Focus 4); `v2 agent with radioId "ftx-1" serves live menu reads` (was 501).
- [ ] **Step 2: Run** both files → FAIL.
- [ ] **Step 3: Implement**; the service picks the codec per setting (`hl:` ids → `hamlibCodec`, others → existing EX/CI-V codec).
- [ ] **Step 4: Run** → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(settings): front panel settings from Hamlib caps; FTX-1 live menu on v2 id`.

### Task 3: Narrow settings path in rigctld-client

**Files:**
- Modify: `rigctld-client.cjs:32-48`, `remote-agent.cjs:667-676`
- Test: `tests/rigctld-client.test.cjs` (create if absent)

**Interfaces:**
- Produces: `isSettingsLine(line, approved) -> boolean` — true only when `line === approved` (the exact command the codec built for an authorised item) and `line` does not match `KEYING_DENY` = `/^(?:T [^0]|W (?:TX[12]|MX1|VX1|BI1|KY[1-9]|AC[0-9]{2}[1-9]|PS0)|U (?:VOX|MOX|TUNER) 1|L RFPOWER)/`.
- Produces: `client.sendSetting(line, opts)` — sends without `assertTx()` iff `isSettingsLine` and the agent's `isTransmitting() === false`; otherwise throws `Error("settings-path-refused")`. RF power goes through Task 5, not here.

- [ ] **Step 1: Failing tests** — `settings path accepts the approved EX write`; `refuses any line other than the approved one`; `refuses TX1;, MX1;, VX1;, BI1;, U VOX 1, U TUNER 1 even if approved`; `RECEIVE_LINE unchanged` (snapshot of the regex source).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; agent settings `send` for writes uses `sendSetting` instead of `assertTx()`.
- [ ] **Step 4: Run** → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(rigctld): narrow settings path that never opens the TX gate`.

### Task 4: Central routes and class checks

**Files:**
- Modify: `remote-central.cjs` (route switch ~1768–1830, new `settingsRefusal`), `remote-agent.cjs:2529-2540`
- Modify: `android/app/src/main/java/org/bricohams/radio/RemoteShackV2.kt` (route allow-list: `GET api/settings`, `GET api/settings/value`, `POST api/settings`)
- Test: `tests/remote-central-settings.test.cjs` (new), `android/app/src/test/.../RemoteShackV2Test.kt` (existing allow-list test)

**Interfaces:**
- Consumes: `settingClass`, `frontPanelSettings` (Tasks 1–2). The central gets the item list from the agent's `GET /api/settings` (ids + caps) and classifies with its own copy of `radio-settings.cjs`.
- Produces: `settingsRefusal({ holder, permission, txEnabled, cls, requestedW, currentW, limitW }) -> string|null`; central forwards `POST /api/settings` with body `{ id, value, class, limitW }`; agent refuses if its own `settingClass` differs or the value exceeds `limitW`.

- [ ] **Step 1: Failing tests** — `viewer write 403, agent not called` (Review Focus 3); `rx item allowed for holder without transmit`; `tx item refused without permission.transmit`; `tx item refused when admin TX disabled`; `power above limit refused, below allowed, lowering from above-limit allowed` (Review Focus 2); `agent re-check refuses class mismatch`; `write while TX → 409 from agent, nothing written` (Review Focus 1); `GET api/settings proxied for listen permission`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; `settings` routes join the existing per-radio proxy switch; writes counted in the `changing` map like rotor/devices so a write and a key cannot overlap; audit to `audit/settings-YYYY-MM-DD.jsonl` (rotating like the admin audit).
- [ ] **Step 4: Run** node tests and `./gradlew :app:testGithubDebugUnitTest` → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(remote): settings through the central with per-class permit checks`.

### Task 5: RF power writes

**Files:**
- Modify: `radio-settings.cjs`, `remote-agent.cjs` (RFPOWER view no longer read-only behind the central; writes only via settings)
- Test: `tests/radio-settings.test.cjs`, `tests/remote-central-settings.test.cjs`

**Interfaces:**
- Produces: `powerCommand(radio, watts, head) -> string` — FTX-1: `PC<head><www>;` with head 1 ∈ [1,10], head 2 ∈ [5,100], integer only, else throws; other Hamlib radios: `L RFPOWER <watts/ratedW rounded to 0.01>`. Read-back via `PC;` / `l RFPOWER`; mismatch → restore.
- Amplifier OPERATE: `limitW` compared against declared amp output (Task 7 field `accessories.amplifier.outputW`), refusing if over.

- [ ] **Step 1: Failing tests** — `PC1 accepts 1..10, refuses 0.5, 11`; `PC2 accepts 5..100, refuses 4, 0`; `non-integer refused`; `Hamlib radio maps 10 W of 100 W to L RFPOWER 0.1`; `read-back mismatch restores previous PC`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(settings): RF power writes within the operator's limit`.

### Task 6: Console "Radio" tab

**Files:**
- Modify: `remote-ui.js:1680-1800` (replace "Ajustes" with "Radio": sections Front panel / Menus), `remote.css`, `ui-translations.js`
- Test: `tests/remote-ui-settings.test.cjs` (new, jsdom like existing UI tests)

**Interfaces:**
- Consumes: `GET api/settings` (items with `class`, `writable`, `range`), `GET api/settings/value`, `POST api/settings`.
- Behaviour: controls disabled with the refusal reason when class needs a permit the client lacks; live values refreshed every 2 s in one batch, paused while TX, never overwriting the control the user is editing (focus/drag); menu search box; each write shows backup/value or the error.

- [ ] **Step 1: Failing tests** — `tx item disabled without permit shows reason`; `refresh skips the focused control` (Review Focus 5); `refresh pauses while tx`; `write error shows message and keeps old value`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(console): Radio tab with live front panel and menus`.

### Task 7: Per-radio accessories in the admin

**Files:**
- Modify: `remote-station.cjs` (config load/migrate), `remote-admin.cjs`, `remote-admin-ui.js`, `data/station-accessories-catalog.json` (`fits: [catalog ids]`, amplifier `outputW` default), `ui-translations.js`
- Test: `tests/remote-station-accessories.test.cjs` (new), `tests/remote-admin.test.cjs`

**Interfaces:**
- Produces: `radios[].accessories = { antenna: { kind: "fixed"|"dynamic" }, tuner: { device, ratedPowerW }, amplifier: { device, operateAllowed, host, port, model, outputW }, rotor: null }`; migration maps the agent's `config.accessories` and `tunerKind` (ATAS → tuner `atas-120` + antenna `dynamic`); station `rotor` moves to the antenna resource in `radioResources` used by those radios. Changing any accessory sets that radio's admin TX to disabled (owner re-enables).

- [ ] **Step 1: Failing tests** — `old tunerKind atas migrates to tuner atas-120 and dynamic antenna`; `station rotor migrates to the shared antenna resource`; `editing accessories disables the radio's TX`; `catalog filters devices by fits`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `npm test` → 0 fail.
- [ ] **Step 5: Commit** `feat(admin): per-radio accessories with migration`.


### Task 7b: Rotor profile catalog (owner request 2026-12-15)

**Files:**
- Create: `data/rotor-profiles-catalog.json`; Modify: `data/remote-station-catalog.json` (`rotors` keeps working, now generated from / pointing to profiles), `remote-station.cjs` (`findRotor` reads profiles), `remote-admin-ui.js` (rotor picker per antenna resource), `ui-translations.js`
- Test: `tests/rotor-profiles.test.cjs` (new), `tests/remote-station.test.cjs`
- Spec: `docs/rotors/FUENTES-ROTORES.md`; model list `docs/rotors/hamlib-4.7.2-rotctld-list.txt`

**Interfaces:**
- Produces: profile `{ id, maker, model, variant, axes: "az"|"el"|"azel", controller, interface, protocol: "gs232a"|"gs232b"|"easycomm1|2|3"|"dcu1"|"rt21"|"rotorez"|"spid-rot1prog"|"spid-rot2prog"|"prosistel"|…, hamlibModel, serial: { baud }, sensor: "pot"|"encoder"|"pulse"|"compass"|"none", ranges: { azMin, azMax, elMin, elMax, overlapDeg }, drive: "ac"|"dc"|"stepper"|"unknown", capabilities: { goto, stop, park, position }, evidence: "documented"|"bench"|"validated", sources: [..], notes_es }`.
- Rules: `sensor: "none"` → `capabilities.goto=false, park=false`; every Hamlib rotor model in the list gets one generic profile (evidence `documented`, status from Hamlib Stable/Untested); owner's rotors (G-250, G-450 variant unknown, HAM IV, KR-500A) get profiles with `motionEnabled` forced false until `evidence` is `bench` or better; no profile is `validated` without a bench record.

- [ ] Tests: `every Hamlib rotctld model has a profile with its hamlibModel`; `no profile without sensor allows goto`; `owner rotors default to motion disabled`; `legacy rotor ids still resolve`; `rotctld args built from a profile`.
- [ ] Implement, run, `npm test` 0 fail, commit `feat(rotors): rotor profile catalog with evidence levels`.

### Task 9: Layer-2 menu catalogs for every supported family

Per family, a catalog section in `data/radio-settings-catalog.json` built from the official reference text in `.local/cat-refs-text/` (local, git-excluded; never copy prose, only mnemonics, ranges, labels and the document/section cited), each item with explicit `class` (Task 1 rules), plus codec support in `radio-settings.cjs`. Families in this order: Yaesu newCAT `EX` (FT-710, FT-991/A, FTDX10, FTDX101, FT-891, FTDX3000/1200/5000/9000, FT-950, FT-2000, FT-450/D); Kenwood (TS-890S, TS-990S); Elecraft (K3S/K3/KX3/KX2, K4); QRP Labs (QMX/QMX+, QDX, QCX); (tr)uSDX; FlexRadio (CAT guide). Icom CI-V waits for the owner's acceptance of Icom's download terms; Kenwood TS-590/TH-D74/D75 and Xiegu wait for a reference. One Copilot task per family; tests: `every <family> item has class`, `keying/power-output items are never`, `codec round-trips a sample from the reference`.

### Task 8: Bench verification (Claude, owner's radios)

- [ ] FTX-1: read 10 menu items and front panel; write one `rx` item (AGC) and restore; power 10 W → 5 W → 10 W with `PC` read-back; check refused write above limit. QMX+/truSDX: front panel read + one `rx` write.
- [ ] Android (phone over wireless debugging): Radio tab loads, one `rx` write, screenshot.
- [ ] Record results in `docs/estado/INFORME-TX-REMOTA-2026-12-15.md`.

## Phase 2 — layer 2 families (after delivery)

One task per family, same TDD shape as Task 1 (catalog items with explicit class, codec, tests pinned to the official reference by document and section):
- Yaesu newCAT `EX` (FT-710, FT-991/A, FTDX10, FTDX101, FTDX3000/1200/5000/9000, FT-891, FT-950, FT-2000, FT-450/D) — references in `cat-refs`.
- Kenwood `EX`/`MN` (TS-890S, TS-990S); TS-590S/SG and TH-D74/D75 pending a reference; new TH-D7/D7G catalog entry from jhaigit/d7ctl `PROTOCOL.md` (MIT).
- Elecraft K3S/K3/KX3/KX2, K4 (programmer's references).
- QRP Labs QMX/QDX/QCX, (tr)uSDX (TS-480 subset).
- FlexRadio via SmartSDR objects (layer 1 + CAT guide).
- Icom CI-V: blocked until the owner accepts the Icom download terms on icomjapan.com.
- Xiegu: no manufacturer reference found; layer 1 only.
