# Radio and client features

Review of December 26, 2026: RadiCodex 0.13.1 and Android 1.8.2. Complements the [feature parity](REMOTE_STATION.md) with the new console controls.

## How it was tested

For each radio in the catalog, the agent started with what its driver declares in Hamlib 4.7.2 and a **simulated radio**. Every command shown by the console was sent and verified to be accepted, that readings return, and that no receive command triggers transmission. Result: 68 radios without failures and 3 unsimulated.

**This is not a test on real radios.** The driver may declare something that your unit or its firmware does not support. Results with real equipment are in [Testing and results](../../PRUEBAS-Y-RESULTADOS.md).

- "TX frequency" is reading and setting the transmission frequency in SPLIT.
- "VFO B" is viewing its frequency without switching the radio.
- The dial, meters, audio waterfall, memories, channels, map, digital messages, cluster, and rotor map do not depend on the model.

## By radio

| Radio | SPLIT | TX frequency | SAT | Dual receive | VFO B | Copy and swap VFO | Filters and squelch |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Icom IC-705 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7100 | yes | yes | – | – | yes | yes | squelch, shift, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7200 | yes | – | – | – | – | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300MK2 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7410 | yes | – | – | – | – | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7600 | yes | yes | – | yes | – | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7610 | yes | yes | – | yes | – | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7700 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7760 | yes | yes | – | – | – | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7800 | yes | yes | – | yes | – | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7850 / IC-7851 | yes | yes | – | yes | – | yes | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-905 | yes | yes | – | – | yes | A = B | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9100 | yes | – | yes | yes | – | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9700 | yes | yes | yes | yes | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-R8600 | – | – | – | – | – | – | squelch, PBT, NB, ANF, NR, MN |
| FlexRadio FLEX-6400 | – | – | – | – | – | – | – |
| FlexRadio FLEX-6400M | – | – | – | – | – | – | – |
| FlexRadio FLEX-6600 | – | – | – | – | – | – | – |
| FlexRadio FLEX-6600M | – | – | – | – | – | – | – |
| FlexRadio FLEX-6700 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8400 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8400M | – | – | – | – | – | – | – |
| FlexRadio FLEX-8600 | – | – | – | – | – | – | – |
| FlexRadio FLEX-8600M | – | – | – | – | – | – | – |
| FlexRadio AURORA-510 | – | – | – | – | – | – | – |
| FlexRadio AURORA-510M | – | – | – | – | – | – | – |
| FlexRadio AURORA-520 | – | – | – | – | – | – | – |
| FlexRadio AURORA-520M | – | – | – | – | – | – | – |
| Kenwood TS-590S | yes | yes | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-590SG | yes | yes | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-890S | yes | yes | – | – | yes | A = B | squelch, NB, NR |
| Kenwood TS-990S | yes | yes | – | yes | – | – | squelch, NB, ANF, NR |
| Yaesu FT-710 | yes | yes | – | – | yes | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991A | yes | yes | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX10 | yes | yes | – | – | yes | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101D | yes | yes | – | yes | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101MP | yes | yes | – | yes | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX3000 | yes | yes | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-891 | yes | – | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991 | yes | yes | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-450 | yes | yes | – | – | – | yes | squelch, shift, notch, NB, NR, MN |
| Yaesu FT-450D | yes | yes | – | – | – | yes | squelch, shift, notch, NB, NR, MN |
| Yaesu FT-950 | yes | yes | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, MN |
| Yaesu FT-2000 | yes | yes | – | yes | yes | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX1200 | yes | yes | – | – | – | yes | squelch, shift, notch, NB, ANF, NR, MN |
| Yaesu FTDX5000 | yes | yes | – | yes | – | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX9000 | yes | yes | – | – | yes | yes | squelch, shift, notch, NB, ANF, NR |
| Yaesu FTX-1 | yes | yes | – | yes | yes | yes | squelch, shift, notch, NB, ANF, NR, APF, MN |
| Elecraft K3S | yes | yes | – | yes | yes | – | squelch, NB, APF |
| Elecraft KX3 | yes | yes | – | yes | yes | – | squelch, NB, APF |
| Elecraft KX2 | yes | yes | – | yes | yes | – | squelch, NB, APF |
| Elecraft K4 | yes | yes | – | yes | yes | – | squelch, NB, APF |
| QRP Labs QMX / QMX+ | yes | yes | – | – | – | – | – |
| QRP Labs QCX / QDX | yes | yes | – | – | – | A = B | squelch, NB, NR |
| DL2MAN (tr)uSDX | yes | yes | – | – | – | A = B | squelch, NB, NR |
| Hermes Lite 2 Hermes Lite 2 | yes | yes | – | – | – | – | squelch, NB, ANF, NR |
| Xiegu G90 / G90S | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6100 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6200 | yes | yes | – | – | yes | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X5105 | – | – | – | – | – | yes | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu G106 / G106C | not simulated | | | | | | |
| Yaesu FT-817 / FT-817ND | yes | – | – | – | – | – | – |
| Yaesu FT-818ND | yes | – | – | – | – | – | – |
| Yaesu FT-857 / FT-857D | yes | – | – | – | – | – | – |
| Yaesu FT-897 | yes | – | – | – | – | – | – |
| Yaesu FT-897D | yes | – | – | – | – | – | – |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | – | – | – | – | – | – | squelch |
| Kenwood TH-D74A / TH-D74E | yes | yes | – | – | – | – | squelch |
| Kenwood TH-D75 | not simulated | | | | | | |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | not simulated | | | | | | |

Not simulated:

- **Xiegu G106 and Quansheng UV-K5 / UV-K1:** use a custom bridge, not Hamlib. Frequency, mode, or status only; no remote transmission.
- **Kenwood TH-D75:** Hamlib 4.7.2 does not include it. Requires a later build.

## Modes of each radio

These are the modes declared by the driver of each radio, and the ones the console offers as buttons. A declared mode does not guarantee that your unit has it enabled. For the FTX-1, the modes that radio does not have were removed. Its C4FM cannot be chosen from the console: it still has to be tested with the radio.

| Radio | Modes |
| --- | --- |
| Icom IC-705 | LSB, USB, CW, CW-R, AM, FM, WFM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-7100 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-7200 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U |
| Icom IC-7300 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Icom IC-7300MK2 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Icom IC-7410 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Icom IC-7600 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7610 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7700 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7760 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7800 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-7850 / IC-7851 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Icom IC-905 | LSB, USB, CW, CW-R, AM, FM, WFM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, D-STAR |
| Icom IC-9100 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Icom IC-9700 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, D-STAR |
| Icom IC-R8600 | LSB, USB, CW, CW-R, AM, SAM, SAM-L, SAM-U, FM, WFM, RTTY, RTTY-R, D-STAR, P25, dPMR, NXDN, NXDN-N, DCR |
| FlexRadio FLEX-6400 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6400M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6600 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6600M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-6700 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8400 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8400M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8600 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio FLEX-8600M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-510 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-510M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-520 | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| FlexRadio AURORA-520M | LSB, USB, CW, AM, SAM, FM, FM-N, DATA-L, DATA-U |
| Kenwood TS-590S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Kenwood TS-590SG | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM |
| Kenwood TS-890S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-AM, PSK, PSK-R |
| Kenwood TS-990S | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, D1-L, D1-U, D2-L, D2-U, D3-L, D3-U |
| Yaesu FT-710 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FT-991A | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, C4FM |
| Yaesu FTDX10 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX101D | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX101MP | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, DATA-FM-N |
| Yaesu FTDX3000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-891 | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U |
| Yaesu FT-991 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, C4FM |
| Yaesu FT-450 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-450D | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-950 | LSB, USB, CW, CW-R, AM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FT-2000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX1200 | LSB, USB, CW, CW-R, AM, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX5000 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTDX9000 | LSB, USB, CW, CW-R, AM, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM |
| Yaesu FTX-1 | LSB, USB, CW, CW-R, AM, AM-N, FM, FM-N, RTTY, RTTY-R, DATA-L, DATA-U, DATA-FM, PSK |
| Elecraft K3S | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft KX3 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft KX2 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| Elecraft K4 | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R, DATA-L, DATA-U |
| QRP Labs QMX / QMX+ | CW, CW-R, DATA-L, DATA-U |
| QRP Labs QCX / QDX | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R |
| DL2MAN (tr)uSDX | LSB, USB, CW, CW-R, AM, FM, RTTY, RTTY-R |
| Hermes Lite 2 Hermes Lite 2 | LSB, USB, CW, AM, FM, RTTY |
| Xiegu G90 / G90S | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X6100 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X6200 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu X5105 | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM, DATA-L, DATA-U |
| Xiegu G106 / G106C | LSB, USB, CW, AM |
| Yaesu FT-817 / FT-817ND | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-L, DATA-U, DATA-FM, PSK, PSK-R |
| Yaesu FT-818ND | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-L, DATA-U, DATA-FM, PSK, PSK-R |
| Yaesu FT-857 / FT-857D | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Yaesu FT-897 | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Yaesu FT-897D | LSB, USB, CW, CW-R, AM, FM, RTTY, DATA-U |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | AM, FM |
| Kenwood TH-D74A / TH-D74E | LSB, USB, CW, CW-R, AM, FM, FM-N, WFM |
| Kenwood TH-D75 | cannot be chosen from the station |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | cannot be chosen from the station |

## By client

| Feature | Desktop (Windows, Linux, macOS) | Browser | Android |
| --- | :-: | :-: | :-: |
| Full remote console | yes | yes | yes |
| Administration panel | on the station computer | on the station computer | – |
| Local radio control | yes | USB, depending on browser | yes |
| Ferrite: Bluetooth control and SSTV images | yes | yes | yes |
| Ferrite: satellites and Doppler | – | – | yes |
| FM satellites to the DM-32UV BricoHams | – | – | yes |
| Track and point at satellites with the phone | – | – | yes |
| Signed update | yes | web updates automatically | yes |

All three clients display the console sent by the station. **To see the new controls, you must update the station agent**, not just the client.
