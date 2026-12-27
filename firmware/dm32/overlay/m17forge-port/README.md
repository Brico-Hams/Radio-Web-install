# M17 and dPMR on RadioFoundry (BricoHams hand port)

`m17-dpmr-on-radiofoundry.patch` applies to RadioFoundry `63b0fd90e5dcc59b2541ca343aed04a27f808a2a` and adds M17
(Codec 2 3200) and dPMR from M17Forge v26.12.19 (`b4ebc3228ea414c1a87215f668e35ab8240c4029`).
`tools/build_dm32_base.py --base radiofoundry-m17` applies it, fetches Codec 2 at
`84337943241cd8fa42808a2179d53017128a0d8c` (https://github.com/pyopower/codec2-rforge), builds and packages.

## What the port keeps

- RadioFoundry's tree: its YSF (with Rooms), Recent list, settings layout, menus and the network-free DM-32 build.
- M17Forge's M17 engine, M17 voice (Codec 2) and dPMR. dPMR runs on RadioFoundry's NXDN engine (`air_voice`), as a
  rate choice of an NXDN channel: 9600, 4800, dPMR.
- Voice leveling (`core/dsp/rx_agc.c`, M17Forge `b083ffb7`, v26.12.23; off by default). Its choice has a byte of its own,
  `settings_t.rx_level`: M17Forge keeps it in `sound_flags` bits 1-3, and RadioFoundry uses bit 1 for the hand mic
  speaker. TETRA is not in this image.
- M17Forge's own YSF and WIRES-X stack is left out: RadioFoundry's YSF is the one in the image.
- D-STAR, OOK and POCSAG code is present but off (`CONFIG_DSTAR=n`, `CONFIG_OOK=n`, `CONFIG_POCSAG=n`). D-STAR is
  on only in local test builds (`--local-dstar`), never in a published image.
- The DM-32 network services (HTTP, web control, rigctl, APRS-IS, SNMP, SFR) are off so the image fits the flash.

## Data and compatibility

- `settings_t` grows from 412 to 436 bytes: M17's callsigns and CAN are appended after `aes_mi_res`, so an older
  record reads them as unset. The VFO's dPMR choice uses `vfo_ts` bit 6 (0 in an older record: NXDN).
- `radio_mode_t` keeps RadioFoundry's order (YSF stays where it was): stored channels keep their modes.
- The codeplug key for OOK moves to `0x1E10` because RadioFoundry uses `0x1E00` for Bluetooth.

## Licences

The combined image is GPL-3.0-or-later (M17Forge, `COPYING`). RadioFoundry's code stays MIT (`LICENSE`). Codec 2 is
LGPL-2.1 (`LICENSES/LGPL-2.1-only.txt`). The patch carries those files and the package copies them next to the image.

## Status

Built from a clean RadioFoundry checkout with the BricoHams layer (banner, apps, SSTV): flash 822 652 bytes (91.3 %),
RAM 91.2 %, stack check passed (every task fits beyond its 128-byte margin). The simulator targets of the host tests need `zlib.h`. M17Forge's host tests run in `make run`: `m17EngineTest` (44 checks), `m17CodeplugTest` (the M17
rows added to `tests/vectors/channel-modes.txt`) and `nxdnEngineTestDpmr`, RadioFoundry's NXDN engine test built with
dPMR and M17Forge's two dPMR cases (603 checks, soft modem break points as NXDN 4800's). D-STAR's three
(`dstarTest`, `dstarLateHeaderTest`, `dstarEngineTest`) run there too, whether or not the image has D-STAR. The fork's Codeplug Editor
(`site/`) is not part of the patch. Not tested on a radio.
