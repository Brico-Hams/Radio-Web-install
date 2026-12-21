# BricoHams DM-32UV - satellite

Source and build scripts for the BricoHams changes in the 2026-12-08 satellite build.
The build script fetches the pinned Open25-DM32 source and its preparation script fetches RadioFoundry and applies the upstream patches.

- Open25-DM32: https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/d571b2344ee7bc42a7fa3ab65135a276ebde53d5
- RadioFoundry: https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db

On Linux, use the RadioFoundry C-SKY toolchain, Git, Make, and Python 3.10 or later. Run:

    python3 tools/build_dm32_open25.py --profile satellite --cross /path/to/csky-elf/bin/csky-elf-

The distributed image was built without the optional stock AMBE codec. See the included licenses and source headers.
