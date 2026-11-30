# MD-9600 / RT90 read-only backup: protocol notes (for the Android port)

TEST BUILD - not validated on hardware. BricoHams Radio Workspace · RADIOAFICIÓN · HAZLO TÚ MISMO · https://bricohams.org
Authors: Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina. Modified, unofficial build: not affiliated with or endorsed by OpenGD77, TYT, Retevis or RadioFoundry.

Wire facts follow the open-firmware CPS interoperability notes of RadioFoundry (`docs/spec/open-firmware-cps.md`, `hardware-md9600.md`; MIT, (c) The RadioFoundry Authors, pinned commit 57ded09). No source code was copied. Every fact is unverified on a real radio.

## Layering (all DOM-free, portable to Kotlin one-to-one)

| Layer | File | Role |
|---|---|---|
| Transport | `transports.js` (`SerialTransport`, `USBTransport`) | Bytes in/out. On Android use a USB CDC-ACM serial port (OpenGD77 exposes CDC, VID 0x1FC9 PID 0x0094). |
| Guard | `ReadOnlyLink.send` / `assertAllowed` | Allowlist: only `C 0`, `C 5`, `C 7` and `R` on areas 1, 5, 9, 10 with per-area bounds. Anything else throws `OPCODE_BLOCKED` before reaching the transport. |
| Engine | `md9600-backup.js` | Identify, read each range twice, classify, build ZIP, re-read the ZIP. |
| Gate | `md9600-gate.js` | Install conditions. Has no installer; `canInstall` is always false. |

## Requests

- Read: `52 area addr32BE len16BE`. Reply: `52 len16BE data`, or a single `2D` on refusal.
- Control: `43 sub` -> `2D`. Used: `0` enter CPS, `5` close CPS, `7` restore GPS. Never sent: `6` (save/reboot), `W`, `X`, `D`, `0xE0`.
- Areas read: `9` radio info (46 B), `10` security registers (calibration, one 512 B read at 0: a real RT90 with OpenGD77 e779365 ignores the address), `1` SPI flash (512 B blocks; 32 B blocks across 0x7000-0x8000 to avoid the live VFO overlay), `5` MCU flash (offset from 0x08000000, exactly 1 MiB, 512 B blocks).
- Radio info (little endian): u32 struct version, u32 radio type (5 = MD-9600), 16 B firmware, 16 B build `YYYYMMDDhhmmss`, u32 JEDEC id at offset 40 (0x4018 = 16 MiB), u16 features.

## Verification rules

Each range is read twice (second pass in descending address order) and must match byte for byte; the protocol has no CRC. Failures: timeout, short reply, refusal, mismatch, blank (all 0x00/0xFF), mirrored or repeated sectors, blank/repeated calibration, wrong model, unknown or unexpected chip, disconnect.

Status: COPIA COMPLETA needs SPI NOR, factory calibration and MCU flash all verified (a refused MCU flash read gives COPIA PARCIAL); FALLIDA when identity fails, the link drops, or neither SPI NOR nor calibration verified; otherwise COPIA PARCIAL.

## Output

ZIP (stored): `manifest.json`, `radio-info.bin`, `spi-nor.bin`, `mcu-flash.bin`, `calibration-factory.bin`, `calibration-working.bin`, `LEEME-BRICOHAMS.txt`. The calibration is also saved on its own (`MD9600-calibration-factory-<sha8>.bin` + `.json`). The manifest lists every range with size, SHA-256 and method, the radio identity, app version, transport, time, and an explicit `notIncluded` list. `verifyBackupZip` recomputes the status from the ranges and ignores the declared one.

## Install gate

`evaluateInstallGate` requires: identified MD-9600 (live), confirmed board revision, a receipt issued by this code for a COPIA COMPLETA of the same session and radio (JSON-cloned or imported receipts never count), the saved calibration file, owner-verified recovery firmware (SHA-256 typed by the owner) plus CPS confirmation, a firmware hash equal to a registered CANDIDATA entry, and a typed confirmation bound to both hashes. Unknown options (advanced, skipBackup, force...) are rejected. The registry is empty, so the gate always refuses.
