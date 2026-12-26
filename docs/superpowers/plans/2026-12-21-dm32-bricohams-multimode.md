# DM-32UV BricoHams multimodo (RAD-11) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build BricoHams DM-32UV images with every digital mode Open25-DM32 offers plus BricoHams apps (SSTV, extra Tools apps, new PSK31), each selectable at build time, published without D-STAR.

**Architecture:** The BricoHams overlay (today only inside a zip) moves into `firmware/dm32/overlay/`. A pure options resolver maps a profile plus `--with/--without` to Open25's `tools/build_current.py` arguments and `CONFIG_BRICO_*` make variables. The build script, repinned to the current Open25 commit, prepares the tree, applies the overlay, runs host tests and packages each profile.

**Tech Stack:** Python 3.10+ (build tooling), C for the C-SKY CK803S target (RadioFoundry/Open25 tree), native gcc for host tests, Node `node:test` for the repository suite. Builds run in WSL `kali-linux` with `~/toolchains/csky-elf/bin/csky-elf-`.

**Spec:** `docs/superpowers/specs/2026-12-21-dm32-bricohams-multimode-design.md`

## Global Constraints

- Open25-DM32 pin: `06a701c11f300efd5cdb9fe87b53331ec153027f` (https://github.com/donttellmeimcute/DM32-nxdn-p25); its RadioFoundry `PIN` must equal `e89121e97a314f0ddd0475f848713ba10710d7db`, else stop.
- Licenses: overlay files keep their SPDX headers (build tooling GPL-3.0-or-later, app sources as in the zip); packages carry GPL-3.0 (Open25), MIT (RadioFoundry), ISC (D-STAR AMBE tables, only in local D-STAR builds), LGPL-2.1 (Codec 2).
- D-STAR: never in a publishable image. Only `--local-dstar`, whose output name ends `-local-dstar` and whose `build-info.txt` says `Publishable: no`.
- Never pass `--extended-tx`, `--extended-fm` or `--bench-tx-1p25m` to Open25; the resolver rejects them.
- Never include the AMBE+2 codec in a package; `--stock` stays a local-only option and its output is never committed.
- No flashing, no serial port, no transmission by the implementer. Everything published is `beta`, not tested on a radio.
- Repository files are CRLF; Open25/RadioFoundry tree files are written with `newline="\n"`.
- Commits local only; push only on the owner's explicit confirmation.

## Review Focus

- A satellite build silently losing M17/D-STAR: Open25 disables both when `satellite` is on (RAM). Expected: the resolver refuses `satelite` + `--with m17`/`dstar` with a clear message (Task 2 test).
- A local D-STAR image mistaken for a published one. Expected: distinct file name and `Publishable: no` (Task 2 and Task 6 tests).
- Upstream patch drift at the new pin breaking the overlay's exact-string replacements. Expected: the installer stops with "Unexpected RadioFoundry file", never a half-patched tree (Task 3 verification builds from a fresh tree).
- PSK31 on a channel where TX is not allowed. Expected: TX refused with a message, RX still works (Task 5 host test on the gate function).
- PSK31 demodulator fed silence or noise only. Expected: no characters, no crash (Task 4 test).

## File Structure

| Path | Responsibility |
| --- | --- |
| `firmware/dm32/overlay/` | Overlay moved from the zip: `tools/`, `radiofoundry/`, `branding/`, `codeplugs/`, `README.md` |
| `firmware/dm32/overlay/tools/build_options.py` (new) | Pure resolver: profile + options → `BuildPlan` |
| `firmware/dm32/overlay/tools/build_dm32_open25.py` | Repinned build and packaging, uses `build_options` |
| `firmware/dm32/overlay/radiofoundry/brico_psk31.{c,h}` (new) | Portable PSK31: Varicode, BPSK31 modulator and demodulator, 8 kHz PCM |
| `firmware/dm32/overlay/radiofoundry/ui_brico_psk31.c` (new) | Tools → PSK31 screen: RX text, saved messages TX |
| `firmware/dm32/overlay/tools/install_radiofoundry_psk31.py` (new) | Applies the PSK31 app to a prepared tree |
| `firmware/dm32/overlay/tests/` (new) | `test_build_options.py`, `test_psk31.c`, `Makefile` |
| `tests/dm32-overlay.test.cjs` (new) | Repository suite: runs the Python tests, checks packages |
| `firmware/dm32/<profile>-<date>/` (new) | Built packages |

---

### Task 1: Move the overlay into the repository

**Files:**
- Create: `firmware/dm32/overlay/**` (extracted from `firmware/dm32/satellite-20261208/BricoHams-DM32UV-satellite-source.zip`, prefix `BricoHams-DM32UV-satellite-source/` dropped)
- Create: `tests/dm32-overlay.test.cjs`
- Modify: `package.json` (`scripts.test`: append `tests/dm32-overlay.test.cjs`)

**Interfaces:**
- Produces: overlay tree at `firmware/dm32/overlay/`; test file later tasks extend.

- [ ] **Step 1: Write the failing test** `tests/dm32-overlay.test.cjs`, test "overlay matches the published satellite source": every zip entry's bytes equal the file under `firmware/dm32/overlay/` (read the zip with Node's `zlib.inflateRawSync` on central-directory entries, or spawn `python -I -m zipfile -l`; pick the one with no new dependency).
- [ ] **Step 2: Run it** — `node --test tests/dm32-overlay.test.cjs` → FAIL (missing directory).
- [ ] **Step 3: Extract** with `python -I -c "import zipfile..."` into the overlay path; no edits.
- [ ] **Step 4: Run it** → PASS.
- [ ] **Step 5: Commit** `feat(dm32): keep the BricoHams overlay as source in the repository`.

### Task 2: Options resolver

**Files:**
- Create: `firmware/dm32/overlay/tools/build_options.py`, `firmware/dm32/overlay/tests/test_build_options.py`
- Modify: `tests/dm32-overlay.test.cjs` (runs `python3 -I -m unittest` there; `python` on Windows)

**Interfaces:**
- Produces: `resolve(profile: str, with_: list[str], without: list[str], local_dstar: bool) -> BuildPlan`;
  `BuildPlan` dataclass fields `name: str`, `open25_args: list[str]`, `make_vars: list[str]`, `publishable: bool`, `modes: dict[str, bool]`, `apps: dict[str, bool]`; `PROFILES = ("completo", "satelite", "minimo")`; raises `ValueError` with a Spanish message on any refused combination.

- [ ] **Step 1: Write the failing tests** (`unittest`):
  - `completo`: `open25_args` contains `--variant full`, `--no-dstar`; modes DMR, P25, NXDN, YSF, M17, APRS true, DSTAR false; apps `sstv`, `psk31` true, `tools_extra` false; `make_vars` contains `CONFIG_BRICO_SSTV=y`, `CONFIG_BRICO_PSK31=y`, `CONFIG_BRICO_SNAKE=n`; `publishable` true; `name == "completo"`.
  - `satelite`: args contain `--with satellite` and `--no-dstar`; M17 false; `resolve("satelite", ["m17"], [], False)` raises `ValueError`.
  - `minimo`: args contain `--without nxdn`, `--without p25`, `--without ysf`, `--no-m17`; APRS true.
  - `local_dstar=True` on `completo`: no `--no-dstar`, DSTAR true, `publishable` false, `name == "completo-local-dstar"`; on `satelite` raises.
  - `with_=["tools_extra"]` turns `CONFIG_BRICO_SNAKE=y`; unknown option raises.
  - Each of `extended-tx`, `extended-fm`, `bench-tx-1p25m` in `with_` raises.
- [ ] **Step 2: Run** `python -I -m unittest discover -s firmware/dm32/overlay/tests` → FAIL (module missing).
- [ ] **Step 3: Implement `resolve`** as data tables (profile → base modes/apps), then apply `with_`/`without`, then the Open25 couplings (satellite ⇒ no M17/D-STAR; no P25 ⇒ no D-STAR; no P25+NXDN+YSF ⇒ no M17) as refusals, not silent changes.
- [ ] **Step 4: Run** the unittest and `node --test tests/dm32-overlay.test.cjs` → PASS.
- [ ] **Step 5: Commit** `feat(dm32): build options resolver with published and local profiles`.

### Task 3: Repin and rewire the build

**Files:**
- Modify: `firmware/dm32/overlay/tools/build_dm32_open25.py`

**Interfaces:**
- Consumes: `resolve()` / `BuildPlan` (Task 2).
- Produces: CLI `build_dm32_open25.py --profile {completo,satelite,minimo} [--with X]... [--without X]... [--local-dstar] [--stock FILE] [--cross PREFIX] [--jobs N] [--workspace DIR]`; package dir `<job>/package/` with `BricoHams-DM32UV-<plan.name>.bin`, `build-info.txt`, `SHA256SUMS`, licenses, codeplugs.

- [ ] **Step 1:** Set `FORK_REV` to the pin; keep the `BASE_REV` check against Open25's `PIN`.
- [ ] **Step 2:** `prepare_brico(path, dstar=True, data_rx=False)` forwards both arguments to Open25's `prepare` (its signature at the pin), then brand, apps (only when `CONFIG_BRICO_SNAKE=y` or always — keep today's always-install, the make var gates it), SSTV, and PSK31 once Task 5 exists.
- [ ] **Step 3:** `build_brico` appends `plan.make_vars` and the mode `CONFIG_*` today's script appends, minus any the plan turns off; `sys.argv` uses `plan.open25_args`.
- [ ] **Step 4:** `package()` writes `build-info.txt` from `plan` (one line per mode and app, `Publishable: yes|no`, both commits, `PSK: PSK31 RX/TX` when on) and copies the LGPL-2.1 Codec 2 and ISC texts from the prepared tree when those modes are on.
- [ ] **Step 5: Verify** in WSL from a fresh workspace: `wsl -d kali-linux -- python3 firmware/dm32/overlay/tools/build_dm32_open25.py --profile minimo` (path via `/mnt/c/...`). Expected: Open25 host tests pass, `BricoHams-DM32UV-minimo.bin` non-empty, `build-info.txt` lists D-STAR no. If an overlay replacement fails at the new pin, fix the overlay's expected strings against the new tree and record a `Ruling:`.
- [ ] **Step 6: Commit** `feat(dm32): repin to Open25 06a701c1 and build from resolved options`.

### Task 4: PSK31 core

**Files:**
- Create: `firmware/dm32/overlay/radiofoundry/brico_psk31.h`, `brico_psk31.c`, `firmware/dm32/overlay/tests/test_psk31.c`, `firmware/dm32/overlay/tests/Makefile` (target `test`: native `cc -std=c11 -Wall -Wextra -Werror -lm`)

**Interfaces:**
- Produces (C, fixed-point friendly, no heap):
  - `size_t psk31_varicode_encode(const char *text, uint8_t *bits, size_t max_bits)` — bits, with the `00` separator after each character.
  - `void psk31_rx_init(psk31_rx_t *rx, uint16_t carrier_hz)`; `size_t psk31_rx_feed(psk31_rx_t *rx, const int16_t *pcm, size_t n, char *out, size_t max_out)` — 8 kHz PCM in, decoded characters out.
  - `void psk31_tx_init(psk31_tx_t *tx, uint16_t carrier_hz, const uint8_t *bits, size_t nbits)`; `size_t psk31_tx_render(psk31_tx_t *tx, int16_t *pcm, size_t max)` — returns 0 when done; starts with 32 phase reversals (idle) and ends with a 1-second unmodulated carrier, cosine-shaped reversals.
  - Constants: `PSK31_RATE_HZ 8000`, `PSK31_BAUD_X100 3125`, default carrier `1000`.

- [ ] **Step 1: Write the failing tests** in `test_psk31.c`:
  - Varicode table spot checks: `'e'` → `11`, `' '` → `1`, `'E'` → `1110111` (standard PSK31 Varicode).
  - Round trip: render `"CQ CQ DE EA5KAO K"` → feed back → output contains exactly that text.
  - Round trip with white noise at SNR 10 dB (fixed-seed LCG) → same text.
  - Carrier 1500 Hz with RX at 1500 → same text.
  - Silence and pure noise only (2 s) → zero characters.
- [ ] **Step 2: Run** `wsl -d kali-linux -- make -C /mnt/c/.../firmware/dm32/overlay/tests test` → FAIL (undefined symbols).
- [ ] **Step 3: Implement.** Demodulator: mix to baseband, low-pass, symbol timing from the 31.25 Hz envelope, decide on phase difference between symbols; no AFC beyond ±10 Hz (out of scope).
- [ ] **Step 4: Run** → all PASS.
- [ ] **Step 5:** Add the `make test` call to `tests/dm32-overlay.test.cjs`, skipped with `t.skip("no cc")` when `cc` is absent.
- [ ] **Step 6: Commit** `feat(dm32): PSK31 Varicode, modulator and demodulator with host tests`.

### Task 5: PSK31 app in the radio UI

**Files:**
- Create: `firmware/dm32/overlay/radiofoundry/ui_brico_psk31.c`, `firmware/dm32/overlay/tools/install_radiofoundry_psk31.py`
- Modify: `firmware/dm32/overlay/tools/build_dm32_open25.py` (call the installer), `firmware/dm32/overlay/tests/test_psk31.c` (gate test)

**Interfaces:**
- Consumes: `brico_psk31.h` (Task 4). In the tree: RX audio through the HR_C7000 FM receive tap (`platform/hrc7000/fm_rx_audio.h`, add a reader `HRC_FM_RX_BRICO_PSK31` next to `HRC_FM_RX_APRS`); TX PCM through the board's `hal_audio_t` speaker/prompt path, which feeds the modulator in FM TX (`platform/hrc7000/audio_pcm.h`, modem-hrc7000.md 8.4). Verify both against the pinned tree first; if the TX path cannot carry arbitrary PCM, ship RX only and record `Ruling: PSK31 TX dropped — <reason> — owner told`.
- Produces: `bool brico_psk31_tx_allowed(const channel_t *ch)` (pure, host-testable) wrapping the core's existing TX-permission check for the current channel; Tools menu entry "PSK31" behind `CONFIG_BRICO_PSK31`.

- [ ] **Step 1: Write the failing host test** for the gate: an RX-only channel and a channel outside the TX band limits → `false`; an allowed FM simplex channel → `true` (stub `channel_t` with the fields the core check reads).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the gate (call the core's check, never re-derive band limits), the screen (scrolling RX text; up to 4 saved messages from the existing settings store; `PTT` or OK sends the selected one only when the gate allows, else a "TX no permitida" notice) and the installer (exact-string replacements like `install_radiofoundry_apps.py`, stop on mismatch).
- [ ] **Step 4: Run** host tests → PASS; WSL build `--profile completo` → bin produced, Open25 host tests pass.
- [ ] **Step 5: Commit** `feat(dm32): PSK31 app in Tools with RX and gated TX`.

### Task 6: Build, reproduce and package the profiles

**Files:**
- Create: `firmware/dm32/completo-<YYYYMMDD>/`, `firmware/dm32/satelite-<YYYYMMDD>/`, `firmware/dm32/minimo-<YYYYMMDD>/` (each: `.bin`, `build-info.txt`, `SHA256SUMS`, licenses, codeplugs, source zip of `firmware/dm32/overlay`)
- Modify: `tests/dm32-overlay.test.cjs`

- [ ] **Step 1: Write the failing test** "published DM-32 packages": every `firmware/dm32/*/build-info.txt` except the old `satellite-20261208` has `Publishable: yes` and `D-STAR: no`, every file listed in its `SHA256SUMS` matches, no file name contains `codec` or `local-dstar`.
- [ ] **Step 2: Run** → FAIL (no packages).
- [ ] **Step 3: Build each profile twice** in WSL from fresh workspaces; the two `.bin` SHA-256 must match (set `SOURCE_DATE_EPOCH` from the Open25 commit time if they differ, and record it as a `Ruling:`). Copy the packages in.
- [ ] **Step 4: Build `completo --local-dstar` once** to prove it compiles; do not copy it into the repository.
- [ ] **Step 5: Run** the test and `node scripts/check-secrets.cjs` → PASS, clean.
- [ ] **Step 6: Commit** `feat(dm32): BricoHams multimode images (completo, satelite, minimo), beta`.

### Task 7: Documentation and register

**Files:**
- Modify: `docs/DM32UV-FIRMWARE.md` and `docs/i18n/{de,en,fr,it}/DM32UV-FIRMWARE.md` (new section: profiles, modes table, PSK31, D-STAR local-only and why, beta, owner flashes), regenerate `ayuda-dm32uv*.html` with `node scripts/build-help.cjs` (stage only real changes: `git diff --ignore-cr-at-eol --numstat`), `docs/estado/REGISTRO-TAREAS.md` (RAD-11 → `en revisión`, with test commands and results), `CHANGELOG.md` `[Unreleased]`.
- Test: existing `tests/help-docs.test.cjs` must pass.

- [ ] **Step 1:** Update the docs and changelog.
- [ ] **Step 2: Run** the full suite (`node --test --test-timeout=60000 <package.json files>`) and `check-secrets` → 0 failures, clean.
- [ ] **Step 3: Commit** `docs(dm32): multimode profiles, PSK31 and the D-STAR local build`.

## Rulings made while planning

- Ruling: the `completo` profile has no satellite tracking — Open25 turns off M17 and D-STAR when its satellite module is on (RAM), so satellite stays its own profile — cost if wrong: owner wanted both in one image; would need RAM work upstream.
