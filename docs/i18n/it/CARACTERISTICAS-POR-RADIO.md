# Caratteristiche per radio e per cliente

Revisione del 26 dicembre 2026: RadiCodex 0.13.1 e Android 1.8.2. Integra la [parità di funzioni](REMOTE_STATION.md) con i nuovi comandi della console.

## Come è stato verificato

Per ogni radio del catalogo, l'agente è stato avviato con quanto dichiarato dal suo driver in Hamlib 4.7.2 e una **radio simulata**. È stato inviato ogni comando mostrato dalla console e si è verificato che lo accetti, che le letture ritornino e che nessun comando di ricezione attivi la trasmissione. Risultato: 68 radio senza guasti e 3 non simulate.

**Non è un test su radio reali.** Il driver potrebbe dichiarare qualcosa che la tua unità o il suo firmware non fanno. I risultati con apparecchiature reali sono in [Pruebas y resultados](../../PRUEBAS-Y-RESULTADOS.md).

- «Frequenza TX» consiste nel leggere e impostare la frequenza di emissione in SPLIT.
- «VFO B» consiste nel visualizzare la sua frequenza senza muovere la radio.
- La manopola, gli strumenti, la cascata audio, le memorie, i canali, la mappa, i messaggi digitali, il cluster e la mappa del rotore non dipendono dal modello.

## Per radio

| Radio | SPLIT | Frequenza TX | SAT | Doppio ascolto | VFO B | Copia e cambia VFO | Filtri e squelch |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Icom IC-705 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7100 | sì | sì | – | – | sì | sì | squelch, spostamento, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7200 | sì | – | – | – | – | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300MK2 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7410 | sì | – | – | – | – | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7600 | sì | sì | – | sì | – | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7610 | sì | sì | – | sì | – | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7700 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7760 | sì | sì | – | – | – | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7800 | sì | sì | – | sì | – | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7850 / IC-7851 | sì | sì | – | sì | – | sì | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-905 | sì | sì | – | – | sì | A = B | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9100 | sì | – | sì | sì | – | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9700 | sì | sì | sì | sì | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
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
| Kenwood TS-590S | sì | sì | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-590SG | sì | sì | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-890S | sì | sì | – | – | sì | A = B | squelch, NB, NR |
| Kenwood TS-990S | sì | sì | – | sì | – | – | squelch, NB, ANF, NR |
| Yaesu FT-710 | sì | sì | – | – | sì | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991A | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX10 | sì | sì | – | – | sì | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101D | sì | sì | – | sì | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101MP | sì | sì | – | sì | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX3000 | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-891 | sì | – | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991 | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-450 | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, NR, MN |
| Yaesu FT-450D | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, NR, MN |
| Yaesu FT-950 | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, MN |
| Yaesu FT-2000 | sì | sì | – | sì | sì | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX1200 | sì | sì | – | – | – | sì | squelch, spostamento, notch, NB, ANF, NR, MN |
| Yaesu FTDX5000 | sì | sì | – | sì | – | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX9000 | sì | sì | – | – | sì | sì | squelch, spostamento, notch, NB, ANF, NR |
| Yaesu FTX-1 | sì | sì | – | sì | sì | sì | squelch, spostamento, notch, NB, ANF, NR, APF, MN |
| Elecraft K3S | sì | sì | – | sì | sì | – | squelch, NB, APF |
| Elecraft KX3 | sì | sì | – | sì | sì | – | squelch, NB, APF |
| Elecraft KX2 | sì | sì | – | sì | sì | – | squelch, NB, APF |
| Elecraft K4 | sì | sì | – | sì | sì | – | squelch, NB, APF |
| QRP Labs QMX / QMX+ | sì | sì | – | – | – | – | – |
| QRP Labs QCX / QDX | sì | sì | – | – | – | A = B | squelch, NB, NR |
| DL2MAN (tr)uSDX | sì | sì | – | – | – | A = B | squelch, NB, NR |
| Hermes Lite 2 Hermes Lite 2 | sì | sì | – | – | – | – | squelch, NB, ANF, NR |
| Xiegu G90 / G90S | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6100 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6200 | sì | sì | – | – | sì | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X5105 | – | – | – | – | – | sì | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu G106 / G106C | non simulata | | | | | | |
| Yaesu FT-817 / FT-817ND | sì | – | – | – | – | – | – |
| Yaesu FT-818ND | sì | – | – | – | – | – | – |
| Yaesu FT-857 / FT-857D | sì | – | – | – | – | – | – |
| Yaesu FT-897 | sì | – | – | – | – | – | – |
| Yaesu FT-897D | sì | – | – | – | – | – | – |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | – | – | – | – | – | – | squelch |
| Kenwood TH-D74A / TH-D74E | sì | sì | – | – | – | – | squelch |
| Kenwood TH-D75 | non simulata | | | | | | |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | non simulata | | | | | | |

Non simulate:

- **Xiegu G106 e Quansheng UV-K5 / UV-K1:** usano un proprio bridge, non Hamlib. Solo frequenza, modo o stato; senza trasmissione remota.
- **Kenwood TH-D75:** Hamlib 4.7.2 non la include. Richiede una compilazione successiva.

## Modi di ogni radio

Sono i modi dichiarati dal driver di ogni radio e quelli che la console offre come pulsanti. Un modo dichiarato non garantisce che sia attivo nel tuo apparato. Per la FTX-1 sono stati tolti i modi che quella radio non ha. Il suo C4FM non si può scegliere dalla console: resta da provare con la radio.

| Radio | Modi |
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
| Kenwood TH-D75 | non si possono scegliere dalla stazione |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | non si possono scegliere dalla stazione |

## Per cliente

| Funzione | Desktop (Windows, Linux, macOS) | Browser | Android |
| --- | :-: | :-: | :-: |
| Console remota completa | sì | sì | sì |
| Pannello di amministrazione | sul computer della stazione | sul computer della stazione | – |
| Controllo locale delle radio | sì | USB, a seconda del browser | sì |
| Ferrite: controllo via Bluetooth e immagini SSTV | sì | sì | sì |
| Ferrite: satelliti e Doppler | – | – | sì |
| Satelliti FM al DM-32UV BricoHams | – | – | sì |
| Seguire e puntare i satelliti con il cellulare | – | – | sì |
| Aggiornamento firmato | sì | il sito web si aggiorna da solo | sì |

I tre client mostrano la console inviata dalla stazione. **Per vedere i nuovi comandi bisogna aggiornare l'agente della stazione**, non solo il client.
