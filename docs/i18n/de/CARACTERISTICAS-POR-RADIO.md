# Funkspezifikationen nach Funkgerät und Client

Stand vom 26. Dezember 2026: RadiCodex 0.13.1 und Android 1.8.2. Ergänzt die [Funktionsparität](REMOTE_STATION.md) mit den neuen Bedienelementen des Pults.

## Wie getestet wurde

Für jedes Funkgerät im Katalog hat der Agent mit den Angaben seines Treibers in Hamlib 4.7.2 und einem **simulierten Funkgerät** gestartet. Jedes vom Pult ausgehende Kommando wurde gesendet und überprüft, ob es akzeptiert wird, die Messwerte zurückkommen und kein Empfangskommando die Sendung aktiviert. Ergebnis: 68 fehlerfreie Funkgeräte und 3 nicht simulierte.

**Dies ist kein Test mit realen Funkgeräten.** Der Treiber unterstützt möglicherweise etwas, das Ihr Gerät oder dessen Firmware nicht kann. Die Ergebnisse mit echter Hardware finden Sie unter [Pruebas y resultados](../../PRUEBAS-Y-RESULTADOS.md).

- „TX-Frequenz“ bedeutet das Lesen und Einstellen der Sendefrequenz bei SPLIT.
- „VFO B“ bedeutet das Ablesen dessen Frequenz, ohne das Funkgerät zu verstellen.
- Das Abstimmrad, die Messinstrumente, das Audio-Wasserfalldiagramm, die Speicher, Kanäle, die Karte, digitalen Nachrichten, der Cluster und die Rotor-Karte sind modellunabhängig.

## Nach Funkgerät

| Funkgerät | SPLIT | TX-Frequenz | SAT | Dual Watch | VFO B | VFO kopieren und tauschen | Filter und Rauschsperre |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Icom IC-705 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7100 | ja | ja | – | – | ja | ja | Rauschsperre, Shift, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7200 | ja | – | – | – | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7300 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7300MK2 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7410 | ja | – | – | – | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-7600 | ja | ja | – | ja | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-7610 | ja | ja | – | ja | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-7700 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-7760 | ja | ja | – | – | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-7800 | ja | ja | – | ja | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-7850 / IC-7851 | ja | ja | – | ja | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, APF, MN |
| Icom IC-905 | ja | ja | – | – | ja | A = B | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-9100 | ja | – | ja | ja | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-9700 | ja | ja | ja | ja | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Icom IC-R8600 | – | – | – | – | – | – | Rauschsperre, PBT, NB, ANF, NR, MN |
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
| Kenwood TS-590S | ja | ja | – | – | – | A = B | Rauschsperre, NB, NR |
| Kenwood TS-590SG | ja | ja | – | – | – | A = B | Rauschsperre, NB, NR |
| Kenwood TS-890S | ja | ja | – | – | ja | A = B | Rauschsperre, NB, NR |
| Kenwood TS-990S | ja | ja | – | ja | – | – | Rauschsperre, NB, ANF, NR |
| Yaesu FT-710 | ja | ja | – | – | ja | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991A | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX10 | ja | ja | – | – | ja | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101D | ja | ja | – | ja | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101MP | ja | ja | – | ja | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX3000 | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FT-891 | ja | – | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991 | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FT-450 | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, NR, MN |
| Yaesu FT-450D | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, NR, MN |
| Yaesu FT-950 | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, MN |
| Yaesu FT-2000 | ja | ja | – | ja | ja | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX1200 | ja | ja | – | – | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, MN |
| Yaesu FTDX5000 | ja | ja | – | ja | – | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX9000 | ja | ja | – | – | ja | ja | Rauschsperre, Shift, Notch, NB, ANF, NR |
| Yaesu FTX-1 | ja | ja | – | ja | ja | ja | Rauschsperre, Shift, Notch, NB, ANF, NR, APF, MN |
| Elecraft K3S | ja | ja | – | ja | ja | – | Rauschsperre, NB, APF |
| Elecraft KX3 | ja | ja | – | ja | ja | – | Rauschsperre, NB, APF |
| Elecraft KX2 | ja | ja | – | ja | ja | – | Rauschsperre, NB, APF |
| Elecraft K4 | ja | ja | – | ja | ja | – | Rauschsperre, NB, APF |
| QRP Labs QMX / QMX+ | ja | ja | – | – | – | – | – |
| QRP Labs QCX / QDX | ja | ja | – | – | – | A = B | Rauschsperre, NB, NR |
| DL2MAN (tr)uSDX | ja | ja | – | – | – | A = B | Rauschsperre, NB, NR |
| Hermes Lite 2 Hermes Lite 2 | ja | ja | – | – | – | – | Rauschsperre, NB, ANF, NR |
| Xiegu G90 / G90S | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Xiegu X6100 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Xiegu X6200 | ja | ja | – | – | ja | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Xiegu X5105 | – | – | – | – | – | ja | Rauschsperre, PBT, Notch, NB, ANF, NR, MN |
| Xiegu G106 / G106C | nicht simuliert | | | | | | |
| Yaesu FT-817 / FT-817ND | ja | – | – | – | – | – | – |
| Yaesu FT-818ND | ja | – | – | – | – | – | – |
| Yaesu FT-857 / FT-857D | ja | – | – | – | – | – | – |
| Yaesu FT-897 | ja | – | – | – | – | – | – |
| Yaesu FT-897D | ja | – | – | – | – | – | – |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | – | – | – | – | – | – | Rauschsperre |
| Kenwood TH-D74A / TH-D74E | ja | ja | – | – | – | – | Rauschsperre |
| Kenwood TH-D75 | nicht simuliert | | | | | | |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | nicht simuliert | | | | | | |

Nicht simuliert:

- **Xiegu G106 und Quansheng UV-K5 / UV-K1:** Nutzen eine eigene Brücke, kein Hamlib. Nur Frequenz, Betriebsart oder Status; keine Fernsendung.
- **Kenwood TH-D75:** Wird von Hamlib 4.7.2 nicht unterstützt. Erfordert eine neuere Version.

## Betriebsarten jedes Funkgeräts

Dies sind die Betriebsarten, die der Treiber jedes Funkgeräts angibt und die die Konsole als Tasten anbietet. Eine angegebene Betriebsart garantiert nicht, dass sie in Ihrem Gerät aktiviert ist. Beim FTX-1 wurden die Betriebsarten entfernt, die das Gerät nicht hat. Sein C4FM lässt sich nicht von der Konsole aus wählen: Der Test mit dem Gerät steht noch aus.

| Funkgerät | Betriebsarten |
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
| Kenwood TH-D75 | nicht von der Station aus wählbar |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | nicht von der Station aus wählbar |

## Nach Client

| Funktion | Desktop (Windows, Linux, macOS) | Browser | Android |
| --- | :-: | :-: | :-: |
| Vollständiges Fernpult | ja | ja | ja |
| Administrationspanel | am Rechner der Station | am Rechner der Station | – |
| Lokale Funkgeräte-Steuerung | ja | USB, je nach Browser | ja |
| Ferrite: Bluetooth-Steuerung und SSTV-Bilder | ja | ja | ja |
| Ferrite: Satelliten und Doppler | – | – | ja |
| UKW-Satelliten zum BricoHams DM-32UV | – | – | ja |
| Satelliten mit dem Handy verfolgen und anpeilen | – | – | ja |
| Signiertes Update | ja | Webseite aktualisiert sich selbst | ja |

Alle drei Clients zeigen das von der Station gesendete Pult an. **Um die neuen Bedienelemente zu sehen, muss der Stations-Agent aktualisiert werden**, nicht nur der Client.
