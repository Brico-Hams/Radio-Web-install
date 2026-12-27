# Acknowledgments and sources

[Español](ACKNOWLEDGEMENTS.md) · [English (US)](ACKNOWLEDGEMENTS.en.md) · [Français](ACKNOWLEDGEMENTS.fr.md) · [Deutsch](ACKNOWLEDGEMENTS.de.md)

Bricohams Radio Workspace is an **independent implementation for interoperability**. Documented or published formats and protocols were studied. The precompiled catalog distributes F4HWN v6.1.0 and Bricohams-derived images: it retains the upstream Apache-2.0 license and NOTICE, alongside GPL-3.0-or-later for Bricohams contributions. Hashes, provenance, and options are in `precompiled/catalog.json`; notices and both licenses accompany the binaries. There is no affiliation with or endorsement by the referenced projects. Trademarks belong to their owners.

## Protocol and format references

The native viewer/keyboard, restart, maintenance, DFU, app management, and RF filtering/export tools are independent implementations for interoperability. They neither load UV Studio scripts nor copy its interface. This does not transfer authorship of third-party firmware, apps, logos, or resources to Bricohams and does not constitute a legal guarantee. Original licenses and notices remain mandatory.

| Project | Reference use | License |
| --- | --- | --- |
| [OpenGD77 web CPS (grid.radio)](https://grid.radio/opengd77/) | CPS `C`/`R`/`W`/`X` protocol, modes, memory maps, driver guide | Third-party website |
| [OpenGD77](https://www.opengd77.com/) · [open-ham/OpenGD77](https://github.com/open-ham/OpenGD77) | Codeplug format and custom data block (type 3 satellites) | GPL-2.0 |
| [CHIRP-to-TK11-csv](https://github.com/nikantgr/CHIRP-to-TK11-csv) `convert_chirp_to_tk11.py` (© 2025 Nikos K. Kantarakias, SY1EBE) | TK-11 CSV import format (columns, values, tones) and CHIRP-to-TK-11 conversion; the logic of `chirpToTk11Rows` and `tk11RowsToCsv` in `tk11-connector.js` is a JavaScript port with changes (power taken from CHIRP, no locale variant) | GPL-3.0 |
| [F4HWN · armel/uv-k1-k5v3-firmware-custom](https://github.com/armel/uv-k1-k5v3-firmware-custom) and its [wiki](https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki) | UART, Multiboot, Multiconfig, slots, CRC | Apache-2.0 |
| [UV Studio](https://armel.github.io/uvstudio/) | Slot/backup workflow and LCD/RF Log interoperability reference; pinned revision `e7aa946f6de002559e1aaf3f91765db7fc2ed567`. The web viewer is independently implemented, not copied from the site's code | Third-party website |
| [egzumer/uv-k5-firmware-custom](https://github.com/egzumer/uv-k5-firmware-custom) | Predecessor of F4HWN firmware and its protocol | Apache-2.0 |
| [DualTachyon/uv-k5-firmware](https://github.com/DualTachyon/uv-k5-firmware) | Base Quansheng protocol | Apache-2.0 |
| [(tr)uSDX · DL2MAN](https://dl2man.de/) and [uSDX · PE1NNZ](https://github.com/threeme3/usdx) | **Co-authors of the APK's (tr)uSDX support**: Guido (PE1NNZ, uSDX concept, circuit and code) and Manuel (DL2MAN, (tr)uSDX, sandwich PCB and class-E LPF). CAT commands and audio streaming follow [“(tr)uSDX Details”](https://dl2man.de/5-trusdx-details/). None of their code is reused | Project and firmware of their authors |
| [truSDX-Linux · miltonics](https://github.com/miltonics/truSDX-Linux) (SQ3SWF, PE1NNZ) | Ideas for the (tr)uSDX sound over the CAT cable in the remote station: stop order and no CAT while transmitting. No code copied | MIT |
| Yaesu manuals (FT-817ND/818ND/857D/897D, FTX-1 CAT 2508-C) and Icom (IC-705 CI-V rev. 6) | The APK's multi-radio CAT, written from these documents | Manufacturer documentation |
| QRP Labs CAT manuals (QMX firmware 1.04_003, QDX rev 1.06) | The APK's QMX/QMX+ and QDX/QDX-M CAT, written from these documents | Manufacturer documentation |
| Hamlib (`rigs/kenwood/thd74.c`, `rigs/yaesu/ft817.c`), LA3QMA/TH-D74-Kenwood and ka7oei.com/ft817_meow.html | Consulted for the CAT S-meter format of the TH-D75 (`SM`) and FT-817/818/857/897 (`E7`) in the APK; protocol data only, no code copied | Public documentation and code of their authors |
| [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry) (© 2026 The RadioFoundry Authors) `tools/cps_client.py` and CPS specifications | DM-32UV channels in the APK: CPS protocol, channel format, sector write plan and protected areas; `Dm32Cps.kt` and `Dm32Codeplug.kt` are a Kotlin port with changes | MIT |
| [icom-custom-firmware · sq6emm](https://github.com/sq6emm/icom-custom-firmware) (Dawid SQ6EMM), [web page](https://sq6emm.github.io/icom-custom-firmware/) and [forum thread](https://mikrofale.cafe/showthread.php?tid=1296) | Icom IC-705/IC-9700 custom firmware for transverters, distributed only as patches. Included unchanged in `third_party/icom-custom-firmware/` (commit `3d30e461d7bcbd39b782c1823764f305639ee9a8`, licence in [LICENSE](third_party/icom-custom-firmware/LICENSE)) and the `icom.html` page uses its browser patcher. Bricohams has not tested it on a radio | MIT |
| [ic705-ic9700-ic905-bring-your-own-firmware · sq6emm](https://github.com/sq6emm/ic705-ic9700-ic905-bring-your-own-firmware) (Dawid SQ6EMM) | Reverse-engineering documentation of the Icom IC-705/IC-9700/IC-905 firmware (container format, flash layout, frequency ranges, undocumented CI-V) and Python tools. Included unchanged in `third_party/icom-byof/` (commit `a91231f64e8afbe34353994786e8276a3b54f1a9`, licence in [LICENSE](third_party/icom-byof/LICENSE)); summarized in `docs/ICOM-FIRMWARE-INTERNALS.md`. No Icom firmware is included | MIT |
| [FT8CN](https://github.com/N0BOY/FT8CN) (BG7YOZ) | Studied only to understand how it handles CAT, USB serial and audio on Android; no code or resources copied | MIT |
| [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG) | CAT control of the QMX/QMX+, digital tones with `TA`, WSPR encoder and CW decoder: `remote-qmx.cjs`, `remote-wspr.cjs` and `remote-cw-decode.js` are ports to JavaScript with changes; `remote-qmx-ui.js` follows its panel idea. Its server, its FT8 decoder and its fonts are not used | GPL-3.0 |
| [OscarWatch · magicbug/OscarWatch-Tracker](https://github.com/magicbug/OscarWatch-Tracker) (© 2026 Peter Goodhall, MM9SQL) | Feature ideas only: exporting passes to an `.ics` calendar, mutual passes with a DX station by locator, and a day/night terminator on the map. Reimplemented from scratch in Kotlin and JavaScript from RFC 5545 and standard astronomical formulas; no C# code, text or assets are copied or translated | AGPL-3.0-or-later |

### Yaesu FTX-1 (`third_party/ftx1/`)

Unmodified copies pinned to the listed commit, used as reference for `docs/FTX1-KNOWLEDGE.md` and to reimplement FTX-1 CAT commands. No code is copied. Details and licence status in [`third_party/ftx1/SOURCES.md`](third_party/ftx1/SOURCES.md).

| Project | Commit | Licence |
| --- | --- | --- |
| [evertonma/FTX-1CAT_PR2EM_Android](https://github.com/evertonma/FTX-1CAT_PR2EM_Android) | `80aa3a2` | PolyForm Noncommercial 1.0.0 |
| [Evgeny161rus/ftx1-region-tool](https://github.com/Evgeny161rus/ftx1-region-tool) | `ba3692e` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [Semyonic/ftx1-programmer](https://github.com/Semyonic/ftx1-programmer) | `304d486` | GPL-3.0 |
| [evertonma/FTX-1CAT_PR2EM](https://github.com/evertonma/FTX-1CAT_PR2EM) | `9f15f99` | PolyForm Noncommercial 1.0.0 |
| [hatandspecs/ftx1-tuner-sweep](https://github.com/hatandspecs/ftx1-tuner-sweep) | `473e05a` | MIT |
| [juanmmmmmmm/Look4Sat-FTX1](https://github.com/juanmmmmmmm/Look4Sat-FTX1) | `b4f93d0` | GPL-3.0 |
| [gnfrazier/ftxcat](https://github.com/gnfrazier/ftxcat) | `08dbd7d` | MIT |
| [git-jcw/FTX-1-WebUI](https://github.com/git-jcw/FTX-1-WebUI) | `0b89d46` | MIT |
| [iTracMan/FTX1WinController](https://github.com/iTracMan/FTX1WinController) | `9f5d8f7` | MIT |
| [pokibon3/FTX1Controller](https://github.com/pokibon3/FTX1Controller) | `adf730a` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [radiohyperactivity/ftx1-front-cover](https://github.com/radiohyperactivity/ftx1-front-cover) | `df6813b` | GPL-3.0 |
| [Reid-n0rc/FTX-1_Firmware](https://github.com/Reid-n0rc/FTX-1_Firmware) | `38f3ed9` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [ew1abz/yaesu-ftx-1-control](https://github.com/ew1abz/yaesu-ftx-1-control) | `273d6c3` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [Eugen68/Yaesu-FTX1-CAT-Control](https://github.com/Eugen68/Yaesu-FTX1-CAT-Control) | `ea922b9` | MIT |
| [fritzsche/yaesu-ftx1](https://github.com/fritzsche/yaesu-ftx1) | `a53baa3` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [byf3332/Yaesu-FTX1-Cat-Tunnel](https://github.com/byf3332/Yaesu-FTX1-Cat-Tunnel) | `7df422a` | WTFPL 2 |
| [ew1abz/yaesu-ftx-1-memory-manipulator](https://github.com/ew1abz/yaesu-ftx-1-memory-manipulator) | `bad68d5` | MIT |
| [sq9pd/Yaesu-FTX-1-mod](https://github.com/sq9pd/Yaesu-FTX-1-mod) | `ee71225` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [captobie/ftx1-remote](https://github.com/captobie/ftx1-remote) | `0fb8dd5` | MIT |
| [bg7nzl/ftx1ctl](https://github.com/bg7nzl/ftx1ctl) | `36ceffc` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |
| [rigplane/rigplane-core](https://github.com/rigplane/rigplane-core) | `71a5bff` | MIT |
| [rzochowski/cat-ftx1](https://github.com/rzochowski/cat-ftx1) | `e77b599` | No licence declared; MIT permission per the user (EA5KGV), 2026-11-17 |

## Dependencies

| Package | Use | License |
| --- | --- | --- |
| [satellite.js](https://github.com/shashwatak/satellite-js) 7.2.0 (web), 6.0.1 (Android) | SGP4/SDP4 propagation | MIT |
| [serialport](https://github.com/serialport/node-serialport) 13.0.0 | Serial port of the Icom radios and the (tr)uSDX in the remote station | MIT |

## Data sources

| Provider | Data | Terms |
| --- | --- | --- |
| [RadioID.net](https://radioid.net/) | DMR contacts | RadioID terms |
| [RepeaterBook](https://www.repeaterbook.com/) | Repeaters | Approved token required. “Data courtesy of RepeaterBook.com” |
| [SatNOGS DB](https://db.satnogs.org/) | Transmitters and TLE | CC BY-SA 4.0 |
| [CelesTrak](https://celestrak.org/) | TLE | CelesTrak terms |
| [opengd77.com](https://www.opengd77.com/downloads/) and [F4HWN GitHub Releases](https://github.com/armel/uv-k1-k5v3-firmware-custom/releases) | Official firmware | Each project's licenses |
| [armel/k1-teardown](https://github.com/armel/k1-teardown) (F4HWN) | Seven UV-K1 teardown photos in `docs/atlas/`, resized to 1600 px | Apache-2.0 |

## Documentation and tools

- Bricohams identity: [original Bricohams Studio logo](https://github.com/Brico-Hams/Bricohams-Studio/blob/767edd66028d10f859346190d0c8044bd8e5a2b2/assets/logo-bricohams.png), retained without redrawing or recoloring. Provenance and verification in the [branding guide](docs/i18n/en/BRANDING.md).
- [MDN: Web Serial API](https://developer.mozilla.org/docs/Web/API/Web_Serial_API) and [WebUSB API](https://developer.mozilla.org/docs/Web/API/WebUSB_API).
- Vallado, Crawford, Hujsak, and Kelso, *Revisiting Spacetrack Report #3* (2006): SGP4 test vector used in the tests.
- [Zadig](https://zadig.akeo.ie/) (WinUSB on Windows), [WCH CH341SER](https://www.wch-ic.com/downloads/CH341SER_EXE.html), [Silicon Labs CP210x](https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers), and [Prolific PL2303](https://www.prolific.com.tw/) — linked, not redistributed.

Thanks to the amateur radio community and these projects' authors for publishing their work.

# Precompiled Labs apps

The test catalog redistributes Armel F4HWN's SystemInfo, BroadcastFM, Cube3D, Tetris, Breakout, and Minesweeper from the v6.1.0 archive under Apache-2.0. Their original names, headers, license, and NOTICE are preserved. Manifests identify provenance and SHA-256; authorship is not attributed to Bricohams and functional hardware validation is not claimed.
