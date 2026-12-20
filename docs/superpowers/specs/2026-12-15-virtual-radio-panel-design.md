# Virtual radio panel and station accessories at registration — design

Date: 2026-12-15. Branch: `feat/remote-tx`. Status: approved by the owner 2026-12-15 (design and download of official CAT references, kept local).

## Intent

The owner (EA5KAO) wants a remote operator to work the radio "as if standing in front of it": every front-panel
control and menu option the radio offers, read and changed live from the v2 console (PC client and Android), with the
same safety model as remote TX. When a radio is registered in the admin panel the owner also declares what is around
it: the antenna (including a motorised/dynamic one such as the ATAS-120), tuner, amplifier and a rotor with its
interface. Motivation (owner's words, bench session 2026-12-15): "debe tener el comportamiento de como si estuvieras en
la propia radio de manera virtual".

## Goals

1. **Virtual front panel** in the console for the selected radio: live values and controls for the front-panel
   functions (ATT, IPO/preamp, DNF, AGC, NB, DNR/NR, MOX, VOX on/gain/delay, MIC GAIN, processor on/level, AMC level,
   monitor, ATU on/off and TUNE, antenna port, RF POWER, CW keyer/speed/pitch/break-in/delay), shown with the radio's
   own names and grouped like the radio's pages (FTX-1: SSB / CW / FM-C4FM pages, as in the owner's photos).
2. **Full menu tree** for every radio whose menu protocol is sourced, grouped as on the radio (FTX-1: RADIO SETTING,
   CW SETTING, OPERATION SETTING, DISPLAY SETTING, EXTENSION SETTING, APRS SETTING …), each with current value,
   range/options and edit control.
2b. **All supported radios, not only the FTX-1** (owner, 2026-12-15: "no solo para la FTX-1, para todas las radios
   soportadas"). The 67 radios of `data/remote-station-catalog.json` get the panel in two layers (see "Coverage").
3. **Live**: values refresh while the panel is open (on change by the remote operator, by someone at the radio, or by
   another client), without disturbing TX timing.
4. **RF POWER is changeable remotely, up to the operator's limit** (owner decision 2026-12-15): the central refuses any
   power setting whose resulting watts exceed `min(permission.maxPowerW, radio rated/known max)`.
5. **Registration of accessories** in the admin panel per radio: antenna (fixed or dynamic, e.g. ATAS-120 via FTX-1),
   tuner (internal ATU, external), amplifier (e.g. SPA-1), rotor model + interface + port, chosen from
   `data/station-accessories-catalog.json` and the existing rotor catalog. The console then shows only the matching
   controls (ATAS tune instead of ATU tune, amplifier OPERATE/STANDBY, rotor panel only when a rotor exists).
6. Works on LAN and through the relay, PC client and Android, every string in es/en/de/fr/it.

## Non-goals

- Raw CAT terminal or free-form command passthrough (rejected approach B).
- Mirroring the radio's screen (rejected approach C: the FTX-1 has no screen output).
- Invented commands: a menu item exists only if an official CAT/CI-V reference (or Hamlib's backend) documents it;
  a radio with no source yet shows its Hamlib layer and "menús pendientes de fuente".
- Firmware updates, memory-channel/codeplug editing (exists separately, local only).

## Anti-goals (would make it a failure even if it works)

- A remote write that changes MAX POWER, region, TX band limits, emergency frequency, TX inhibit, TX time-out timer or
  PTT/RPTT selection. These stay **never writable remotely**, enforced by the existing exclusion rules
  (`rules[].scope: "tx"`) in the agent *and* re-checked in the central.
- Any setting write during TX or with TX state unknown (existing rule in `createSettingsService`).
- A power change that lets an operator exceed his `maxPowerW`, including through a menu item that indirectly sets power
  (e.g. per-band power, SPA-1 head, AMC) or through switching the amplifier to OPERATE.
- Polling so heavy it delays PTT release, the TX watchdog or CAT read-back after key-up.

## Current state (found 2026-12-15)

- `radio-settings.cjs` + `data/radio-settings-catalog.json`: sourced FTX-1 menu (403 items, each with read/write CAT,
  type, range, risk, `writable`, `readOnlyReason`), exclusion rules, a settings service with operator-role check,
  "no write while TX/unknown", 1 s rate limit, backup → write → read-back → restore on mismatch, and an audit trail.
- `remote-agent.cjs` already serves `GET /api/settings`, `GET /api/settings/value`, `POST /api/settings`, and the
  console (`remote-ui.js` ~1760) has an "Ajustes" tab using them.
- **Gaps**: (a) in v2 neither `remote-client.cjs` `PROXY_ROUTES` nor `remote-central.cjs` route `/api/settings*`, so the
  tab does nothing remotely; (b) the agent enables live settings only when `options.radioId === "yaesu-ftx-1"`, but v2
  radio ids are station names (`ftx-1`); it must key on the catalog profile/model, not the station id; (c) the v2
  agent view forces RFPOWER and TUNER read-only, tune and CW off (being fixed separately for TX, bench batch tx24);
  (d) the console has only a small "Niveles" set (volume, RF gain, TX power, PREAMP, ATT, AGC, NB, NR, ATU, TUNE);
  (e) accessories exist in a catalog and a rotor exists at station level (`remote-station.cjs` `rotor`), but v2 radios
  in `radios[]` cannot declare antenna/tuner/amplifier/rotor and the admin panel cannot choose them.

## Approaches considered

- **A. Catalog-driven virtual panel (chosen by the owner).** Extend the existing settings catalog with a
  "front panel" layer per model (sourced CAT commands for the front controls the Hamlib caps do not cover), route
  settings through the central with permission classes, and add a console panel generated from the catalog. Cost: each
  radio model needs its catalog; only sourced items are offered.
- B. Raw CAT passthrough: fast, but bypasses every protection. Rejected.
- C. Screen mirroring: not possible on the FTX-1. Rejected.

## Design

### 0. Coverage: two layers for every supported radio

**Layer 1 — front panel from Hamlib (all 67 radios, day one).** The agent already asks rigctld for the radio's
capabilities. The panel is generated from what the backend reports as gettable/settable: levels (AF, RF, RFPOWER,
MICGAIN, COMP, VOXGAIN, VOXDELAY, ATT, PREAMP, AGC, NR, NB, KEYSPD, CWPITCH, BKINDL, MONITOR_GAIN, SQL, IF/PBT …),
functions (NB, NR, ANF, COMP, VOX, TUNER, MON, FBKIN/SBKIN, LOCK …), extended levels/functions/parms the backend
publishes (`get_ext_*` lists), antenna selection and VFO/split. Hamlib is the source for these; no model catalog is
needed. Radios whose backend reports little (e.g. QMX, truSDX: Kenwood TS-480 subset) show only what they support.

**Layer 2 — full menus per family from official references.** One catalog per family, each item citing the page of
the official document, kept in `data/radio-settings-catalog.json` (third-party manuals stay local and git-ignored, as
today):

| Family | Protocol | Radios (catalog ids) |
|---|---|---|
| Yaesu newCAT `EX` | `EXnnnnnn` menu read/write | FTX-1 (done, 403), FT-710, FT-991/991A, FTDX10, FTDX101D/MP, FTDX3000, FTDX1200, FTDX5000, FTDX9000, FT-891, FT-950, FT-2000, FT-450/450D |
| Yaesu legacy | EEPROM-free CAT subset only | FT-817/818/857/897/897D: layer 1 + sourced read-only items |
| Icom CI-V `1A 05` | menu by sub-number per model | IC-705 (partial, 73), IC-7300/MK2, IC-7100, IC-7200, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7800, IC-7850/7851, IC-905, IC-9100, IC-9700, IC-R8600 |
| Kenwood `EX`/`MN` | menu commands | TS-590S/SG, TS-890S, TS-990S |
| Elecraft `MN`/K4 | menu commands | K3S, K4 |
| Xiegu CI-V | documented individual controls only; no sourced general menu command | G90/G90S, X6100, X6200, X5105, G106/G106C |
| Kenwood TH-D75 | supported operational CAT only; PC menu protocol not sourced | TH-D75 |
| FlexRadio SmartSDR API | native radio/slice/transmit settings, not CAT menu | FLEX-6000/8000, Aurora |
| QRP Labs / truSDX | CAT subset + documented extras | QMX/QMX+, QCX/QDX, (tr)uSDX |
| Hermes-Lite 2, UV-K5 | layer 1 only; no generic CAT menu | HL2, UV-K5 |

**Owner clarification (2026-12-20):** the three available Xiegu references do not provide a generic CAT menu setter. No complete model-specific CAT menu reference is available for G106 or X5105. The common [Xiegu CI-V reference v1.0](https://xiegu.eu/wp-content/uploads/sites/4/2023/08/XIEGU-RADIO-CI-V-REFERENCE.pdf) does identify G106/G106C, and [G106 firmware 1.4 release notes](https://xiegu.eu/sdm_downloads/xiegu-g106-firmware-update-1-4/) document an individual speaker-selection command; neither establishes a general menu protocol. Do not extrapolate Icom `1A 05` to Xiegu.

For FT-817/818/857/897 (including variants), remote menu writes via direct EEPROM access are explicitly rejected by the owner. Audit Hamlib's implementation of each candidate front-panel setter before granting write access: a reported capability does not prove that the backend avoids EEPROM access (e.g. [Hamlib FT-857 ATT/PREAMP EEPROM change](https://sourceforge.net/p/hamlib/mailman/message/59394325/)). Leave EEPROM-dependent or unverified setters read-only pending verification; keep known EEPROM-free operating commands separate.

TH-D75: Kenwood provides [MCP-D75](https://www.kenwood.com/i/products/info/amateur/mcpd75_e.html) for local USB/Bluetooth programming; this is not a published remote CAT menu protocol. Keep existing documented operational controls separate from menu/codeplug editing. For FlexRadio, investigate [official FlexLib/SmartSDR API](https://www.flexradio.com/software/smartsdr-v4-x-api-flexlib/) as native typed settings, not a fictional CAT menu. For Hermes-Lite 2, the [project protocol](https://github.com/softerhardware/Hermes-Lite2/wiki/Protocol), [reference Python implementation](https://github.com/softerhardware/Hermes-Lite2/blob/master/software/hermeslite/hermeslite.py) and [piHPSDR](https://github.com/g0orx/pihpsdr) are native control candidates, not a CAT menu. Quansheng requires model/MCU/firmware-specific documented controls through the existing BricoHams/F4HWN bridge; no raw memory writes, speculative setters, or general menu claim. These are implementation acceptance criteria, not evidence of hardware validation.

Order of work: the owner's radios first (FTX-1, QMX+, truSDX), then the most common families (Icom CI-V, Yaesu
newCAT, Kenwood), then Elecraft, Flex, the rest. Each family ships with its classifier tests; a family without its
reference document stays at layer 1 until the document is obtained (downloading a manual needs the owner's OK).

### 1. Setting classes (single source of truth: the catalog)

Every item (front control or menu) gets exactly one class, computed by `radio-settings.cjs` from the catalog and rules:

| Class | Examples | Who may write | Extra checks |
|---|---|---|---|
| `rx` | ATT, IPO, DNF, AGC, NB, DNR, display, AF/RF gain, filters | operator holding control (`permission.control`) | none beyond control and not-TX |
| `tx` | MIC GAIN, processor, AMC, VOX, monitor, CW keyer/speed/BK-IN, antenna port, ATU on/off | holder with a TX permit for this radio (`txRefusalFor` == null, without keying) | not-TX; written values logged |
| `power` | RF POWER (front), per-mode/per-band power menus, amplifier OPERATE | holder with TX permit | resulting watts ≤ `min(maxPowerW, rated/known max)`; read-back in watts |
| `never` | MAX POWER, REGION, BAND LIMIT, TX BAND, EMERGENCY FREQ, TX INHIBIT, TX TIME OUT TIMER, RPTT SELECT (existing `tx-region`, `tx-safety` rules) | nobody remotely | shown read-only with reason |

Unknown or unclassifiable items default to `never` (fail closed). A catalog item whose effect on power is unknown is
`power` if its label matches the power rules, else `tx` if it is in a TX-related group, else `rx`; the classifier
lives in one place and is unit-tested against the full FTX-1 list.

### 2. Power writes

- FTX-1: power is written with the sourced `PC` command; the head (field head 0.5–10 W vs SPA-1 5–100 W) comes from
  the `PC` read (`P1`), so the requested watts are validated against the head's range and against the operator limit
  before writing, then read back with `PC;` and compared. A mismatch restores the previous value (existing
  backup/restore path).
- Other radios: Hamlib `RFPOWER` fraction × rated/known max watts must be ≤ limit; read back the level.
- The central's TX permit already re-checks power every 250 ms during TX (security fix 2ac4e2b1); with writes refused
  during TX, power can only change in RX.
- Amplifier OPERATE remotely: allowed only when the amplifier's output (catalog `maxPowerW` of the amplifier, or the
  amplifier's declared output) ≤ operator limit; otherwise refused. (SPA-1 on FTX-1 is a head, handled by `PC`.)

### 3. Transport and permissions

- Add `GET /api/settings`, `GET /api/settings/value`, `GET /api/settings/values` (batch, see §4) and `POST
  /api/settings` to `PROXY_ROUTES` (PC client) and the Android bridge allow-list, and route them in the central to the
  radio's agent, exactly like `/api/cmd`.
- The central decides the class check before forwarding (control holder; TX permit for `tx`/`power`; watts check for
  `power`; `never` refused) and forwards an explicit `class` and `limitW` with the request; the agent re-checks class
  and exclusions itself (defence in depth) and keeps its existing role, not-TX, rate-limit and backup/read-back rules.
- Every remote write is audited in the central (who, radio, item, old → new value) in a **separate rotating settings
  log**, not in the security audit list.
- A `GET /api/settings` response includes, per item, `class`, `writable` *for this client right now* and the reason
  when not, so the console never shows a control the client may not use.

### 4. Live values

- Panel open → the console asks for a batch read of the visible page (`/api/settings/values?ids=…`, at most one page,
  ~20–40 items). The agent reads them with low priority between its normal polls, never while TX/tune, and caches
  values with timestamps.
- Refresh: front-panel items every 2 s while the panel is visible; menu pages on open and after any write; a "Leer de
  nuevo" button. When TX starts, settings reads pause; they resume after the RX read-back.
- Changes made at the radio or by another client appear on the next refresh; the console marks values older than 10 s.
- The agent bounds settings traffic: one CAT settings read at a time, a minimum gap between reads, and it yields to PTT,
  stop and watchdog work (TX timing has priority).

### 5. Console UI

- New "Radio" panel (tab) with two areas: **Front panel** (large controls laid out like the radio's quick functions,
  with the radio's own labels: ATT OFF, IPO, DNF OFF, AGC SLOW, MOX, VOX, MIC GAIN 50, PROC LEVEL, RF POWER 10W …) and
  **Menus** (collapsible groups named as on the radio, search box, value + editor per item: toggle, select, slider or
  number with min/max).
- Disabled items show why (no control, no TX permit, over your power limit, "nunca a distancia").
- The existing "Niveles" controls stay for quick use; values are shared with the panel.
- Same files serve PC and Android (WebView); accessible labels and keyboard use as in the rest of the console.

### 6. Accessories at registration (admin panel)

- Per radio in `radios[]` (v2 station config) add optional `accessories`: `{ antenna: { kind: "fixed"|"dynamic",
  device?: <catalog id e.g. "ATAS-120 via FTX-1"> , port?: "ANT1"|"ANT2" }, tuner?: <catalog id>, amplifier?: <catalog
  id>, rotor?: { id, port, baud, … same fields as today's station rotor } }`, validated against the accessories and
  rotor catalogs; unknown ids refused.
- Admin panel radio card gets an "Accesorios" section with those selectors, fed by the catalogs and filtered by the
  radio model (e.g. ATAS-120 and SPA-1 only for the FTX-1; catalog entries declare which radios they fit, and each
  family's tuners/amplifiers/antenna-port commands come from the same sourced references as layer 2). Changing accessories switches that radio's TX off
  (`disableRadioTx("accessories-changed")`), like other radio config changes.
- The agent builds its accessory controller from these fields; the console shows the matching controls only: ATAS
  tune for a dynamic antenna, internal ATU for a fixed one, amplifier OPERATE/STANDBY only when an amplifier is
  declared, rotor panel only when a rotor is declared (fixes today's rotor notices on stations without a rotor).
- The existing station-level `rotor` keeps working and is migrated to the first radio's `accessories.rotor` on load.

## Constraints

- Never write radio power during the owner's bench tests unless the owner asks for that test; the product feature is
  tested with fake rigs.
- Only sourced CAT commands (catalog `source` field); no invented commands.
- No new runtime dependencies.
- All existing TX limits, locks, TOT, band checks, permits and emergency paths unchanged.
- Tests: unit tests for the classifier over the full FTX-1 list, central class checks (including power over limit,
  `never`, no permit, during TX), agent defence in depth, read-back/restore, batch read priority vs PTT, admin
  accessories validation and TX switch-off, console rendering of disabled reasons; Android bridge allow-list.

## Left to the builder

- Exact layout of the front panel per model and which catalog items form the "front panel" layer for the FTX-1
  (from the CAT manual commands already cited in `docs/FTX1-KNOWLEDGE.md`).
- Batch size, refresh constants within the bounds above.
- Internal data shapes not exposed in this document.

## Decisions after the builder check (2026-12-15)

Marked **[call]** = decided by Claude, open to the owner's correction while reviewing; **[owner]** = owner's decision.

1. **Keying controls are never settings writes [call].** MOX and TUNE/ATAS tune go through the existing keying and
   tune flows of the central (`/api/cmd` PTT, tune request), with TOT, watchdog, group check and the 250 ms permit.
   Radio-side self-keying (radio VOX ON, CW BK-IN/QSK, any "TX" menu that keys) is class `never` remotely: the remote
   audio must never key the radio outside the central. Remote VOX already exists in the console (central-side), and
   remote CW keys through the central's CW path. VOX gain/delay, MIC GAIN, processor, keyer speed/pitch stay `tx`.
2. **Permit for writes [call].** `power` writes are judged on the *requested* watts: control holder +
   `permission.transmit` + `transmitRemote` when relayed + admin TX enabled for the radio + requested watts ≤
   `min(permission.maxPowerW, effective rated max)`. Lowering power is always allowed for the holder. Current
   frequency/band is not checked for settings (keying still checks it). `tx` items need control holder +
   `permission.transmit` + admin TX enabled. `rx` items need control holder only.
3. **Scope and phasing [owner: all radios].** Layer 1 for every radio whose agent talks Hamlib; Flex uses its
   SmartSDR client objects for layer 1 (same classes); radios with no `hamlibModel` and no other live client
   (Xiegu G106, UV-K5) show "sin control remoto de ajustes". Layer 2 per family as each official reference is on disk;
   which documents to download is the open owner question below.
4. **rigctld transmit gate [call, flagged for the owner].** Settings writes do not open the TX gate. A new narrow path
   in `rigctld-client.cjs` accepts only the exact command produced by the catalog codec for an item the central has
   already authorised, while the radio is confirmed in RX; keying mnemonics (TX/MX/VX on/BI/KY/AC tune and the
   family's equivalents) are refused on that path by a per-family deny list with tests. `tx`/`power` items still
   require the radio's TX to be enabled by the admin. The existing receive-only list is unchanged.
5. **Classification [call].** Every catalog item carries an explicit `class` in the catalog, reviewed per family and
   pinned by tests over the full list; anything without an explicit class (new firmware items, unknown Hamlib ext
   names) is `never` until classified. Exclusion scopes `tx-region`, `tx-safety`, `link`, `maintenance`,
   `calibration-reset` map to `never`.
6. **Accessories [call].** The new per-radio `accessories` maps onto the agent's existing `config.accessories`
   (amplifier `{device, operateAllowed, host, port, model}`, tuner `{device, ratedPowerW}`) and `tunerKind`, with a
   load-time migration; no second shape. ATAS-120 stays a tuner device and also marks the antenna as dynamic. Catalog
   entries gain `fits: [radio catalog ids]`. The amplifier's output watts are declared by the owner in the panel
   (catalog value as default); while an external amplifier is in OPERATE, power checks and the TX permit use the
   amplifier's declared output, not the radio's.
7. **Rotor [call].** A rotor belongs to an antenna resource (the existing `radioResources`), not to one radio. Any
   radio using that antenna may drive it, one holder at a time, under the same group rules as `/api/rotor` today. The
   station-level `rotor` migrates to the antenna resource of the radios that use it.
8. **Where the class is decided [call].** The central classifies on its own with `radio-settings.cjs` and the item ids
   and caps each agent reports; it never trusts a class sent by the agent. The agent re-checks independently.
9. **FTX-1 `PC` values [call].** Integer watts. Field head 1–10 W, SPA-1 5–100 W (`PC2000;` answers `?;`); anything
   else is refused before writing; read-back mismatch restores. Bench confirmation with the owner present.

## Sources offered by the owner (2026-12-15)

| Repository | Licence | Use |
|---|---|---|
| jhaigit/d7ctl `PROTOCOL.md` | MIT | Source for a new **TH-D7 / TH-D7G** family (PC-port command list checked on a real TH-D7A, citing TA1DX/KG7IL, Hamlib `thd7.c`, CHIRP `kenwood_d7.py`). TH-D7/D7G added to the radio catalog. |
| cspencer49519/OpenD74 `cat_stock.h` | GPL-2.0 | Reference only (no code copied): list of the 53 stock CAT mnemonics of TH-D74 firmware V1.11, to cross-check the TH-D74/D75 family. |
| 3d0g/SatCAT | MIT | Frequency/Doppler control only; no settings. Not needed for the panel. |
| in3aqk/thd7gps, FesixGermany/NMEA_translator | none / GPL-3.0 | GPS NMEA input for the TH-D7, not CAT settings. Out of scope. |
