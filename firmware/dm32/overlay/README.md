# BricoHams DM-32UV

Source and build scripts for the BricoHams DM-32UV images: the startup banner, the Tools apps (Snake, Resistor,
Plasma, Cube3D), the SSTV and PSK31 receivers, and the Spain codeplug.

## Current image (2026-12-27, beta)

Official RadioFoundry with M17 and dPMR ported by hand from M17Forge (`m17forge-port/`, see its README):

- RadioFoundry: https://github.com/radiofoundry/radiofoundry/tree/63b0fd90e5dcc59b2541ca343aed04a27f808a2a
- M17Forge: https://github.com/pyopower/M17Forge (v26.12.19, `b4ebc322`; voice leveling from v26.12.23, `b083ffb7`)
- Codec 2: https://github.com/pyopower/codec2-rforge/tree/84337943241cd8fa42808a2179d53017128a0d8c

`radiofoundry/doppler-tracking.patch` fixes RadioFoundry's satellite tracking: the audio stays
open while it retunes, and another satellite brings its own frequencies and access tone.

On Linux or WSL with the RadioFoundry C-SKY toolchain, Git, Make, and Python 3.10 or later:

    python3 tools/build_dm32_base.py --base radiofoundry-m17

`--base radiofoundry` builds plain RadioFoundry and `--base m17forge` builds M17Forge itself, both with the BricoHams
layer. D-STAR is only in local builds (`--local-dstar`, with `radiofoundry-m17` or `m17forge`); no published image has it. Two builds of the same sources
give the same image. Host tests: `python3 -I -m unittest discover -s tests` and `make -C tests test`.

## 2026-12-08 satellite build

Built from Open25-DM32 (https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/d571b2344ee7bc42a7fa3ab65135a276ebde53d5)
on RadioFoundry `e89121e9`:

    python3 tools/build_dm32_open25.py --profile satellite --cross /path/to/csky-elf/bin/csky-elf-

No image includes the stock AMBE codec: the installer keeps the radio's own. See the included licenses and source
headers.
