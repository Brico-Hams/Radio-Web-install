# Caractéristiques par poste et par client

Bilan du 26 décembre 2026 : RadiCodex 0.13.1 et Android 1.8.2. Il complète la [parité des fonctions](REMOTE_STATION.md) avec les nouvelles commandes de la console.

## Comment cela a été vérifié

Pour chaque poste du catalogue, l'agent a démarré avec ce que déclare son pilote dans Hamlib 4.7.2 et un **poste simulé**. Chaque commande affichée par la console a été envoyée et il a été vérifié qu'elle est acceptée, que les lectures reviennent et qu'aucune commande de réception n'active la transmission. Résultat : 68 postes sans erreur et 3 non simulés.

**Ce n'est pas un test sur des postes réels.** Le pilote peut déclarer une fonction que votre unité ou son micrologiciel ne prennent pas en charge. Les résultats avec des équipements réels se trouvent dans [Pruebas y resultados](../../PRUEBAS-Y-RESULTADOS.md).

- « Fréquence TX » consiste à lire et à définir la fréquence d'émission en SPLIT.
- « VFO B » consiste à voir sa fréquence sans bouger le poste.
- Le cadran, les indicateurs, la cascade audio, les mémoires, les canaux, la carte, les messages numériques, le cluster et la carte du rotor ne dépendent pas du modèle.

## Par poste

| Radio | SPLIT | Fréquence TX | SAT | Double écoute | VFO B | Copier et échanger les VFO | Filtres et squelch |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Icom IC-705 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7100 | oui | oui | – | – | oui | oui | squelch, décalage, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7200 | oui | – | – | – | – | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7300MK2 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7410 | oui | – | – | – | – | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-7600 | oui | oui | – | oui | – | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7610 | oui | oui | – | oui | – | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7700 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7760 | oui | oui | – | – | – | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7800 | oui | oui | – | oui | – | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-7850 / IC-7851 | oui | oui | – | oui | – | oui | squelch, PBT, notch, NB, ANF, NR, APF, MN |
| Icom IC-905 | oui | oui | – | – | oui | A = B | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9100 | oui | – | oui | oui | – | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Icom IC-9700 | oui | oui | oui | oui | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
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
| Kenwood TS-590S | oui | oui | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-590SG | oui | oui | – | – | – | A = B | squelch, NB, NR |
| Kenwood TS-890S | oui | oui | – | – | oui | A = B | squelch, NB, NR |
| Kenwood TS-990S | oui | oui | – | oui | – | – | squelch, NB, ANF, NR |
| Yaesu FT-710 | oui | oui | – | – | oui | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991A | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX10 | oui | oui | – | – | oui | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101D | oui | oui | – | oui | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX101MP | oui | oui | – | oui | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX3000 | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-891 | oui | – | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-991 | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FT-450 | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, NR, MN |
| Yaesu FT-450D | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, NR, MN |
| Yaesu FT-950 | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, MN |
| Yaesu FT-2000 | oui | oui | – | oui | oui | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX1200 | oui | oui | – | – | – | oui | squelch, décalage, notch, NB, ANF, NR, MN |
| Yaesu FTDX5000 | oui | oui | – | oui | – | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Yaesu FTDX9000 | oui | oui | – | – | oui | oui | squelch, décalage, notch, NB, ANF, NR |
| Yaesu FTX-1 | oui | oui | – | oui | oui | oui | squelch, décalage, notch, NB, ANF, NR, APF, MN |
| Elecraft K3S | oui | oui | – | oui | oui | – | squelch, NB, APF |
| Elecraft KX3 | oui | oui | – | oui | oui | – | squelch, NB, APF |
| Elecraft KX2 | oui | oui | – | oui | oui | – | squelch, NB, APF |
| Elecraft K4 | oui | oui | – | oui | oui | – | squelch, NB, APF |
| QRP Labs QMX / QMX+ | oui | oui | – | – | – | – | – |
| QRP Labs QCX / QDX | oui | oui | – | – | – | A = B | squelch, NB, NR |
| DL2MAN (tr)uSDX | oui | oui | – | – | – | A = B | squelch, NB, NR |
| Hermes Lite 2 Hermes Lite 2 | oui | oui | – | – | – | – | squelch, NB, ANF, NR |
| Xiegu G90 / G90S | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6100 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X6200 | oui | oui | – | – | oui | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu X5105 | – | – | – | – | – | oui | squelch, PBT, notch, NB, ANF, NR, MN |
| Xiegu G106 / G106C | non simulée | | | | | | |
| Yaesu FT-817 / FT-817ND | oui | – | – | – | – | – | – |
| Yaesu FT-818ND | oui | – | – | – | – | – | – |
| Yaesu FT-857 / FT-857D | oui | – | – | – | – | – | – |
| Yaesu FT-897 | oui | – | – | – | – | – | – |
| Yaesu FT-897D | oui | – | – | – | – | – | – |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | – | – | – | – | – | – | squelch |
| Kenwood TH-D74A / TH-D74E | oui | oui | – | – | – | – | squelch |
| Kenwood TH-D75 | non simulée | | | | | | |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | non simulée | | | | | | |

Non simulés :

- **Xiegu G106 et Quansheng UV-K5 / UV-K1 :** utilisent un pont propre, pas Hamlib. Seulement la fréquence, le mode ou l'état ; pas de transmission à distance.
- **Kenwood TH-D75 :** Hamlib 4.7.2 ne l'inclut pas. Nécessite une compilation ultérieure.

## Modes de chaque radio

Ce sont les modes que déclare le pilote de chaque radio et que la console propose sous forme de boutons. Un mode déclaré ne garantit pas qu’il soit activé sur votre appareil. Pour le FTX-1, les modes que cette radio n’a pas ont été retirés. Son C4FM ne peut pas être choisi depuis la console : il reste à le tester avec la radio.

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
| Kenwood TH-D75 | ne peuvent pas être choisis depuis la station |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | ne peuvent pas être choisis depuis la station |

## Par client

| Función | Escritorio (Windows, Linux, macOS) | Navegador | Android |
| --- | :-: | :-: | :-: |
| Consola remota completa | sí | sí | sí |
| Panel de administración | en el equipo de la estación | en el equipo de la estación | – |
| Control local de radios | sí | USB, según navegador | sí |
| Ferrite: control por Bluetooth e imágenes SSTV | sí | sí | sí |
| Ferrite: satélites y Doppler | – | – | sí |
| Satélites FM al DM-32UV BricoHams | – | – | sí |
| Seguir y apuntar a satélites con el móvil | – | – | sí |
| Actualización firmada | sí | la web se actualiza sola | sí |

Les trois clients affichent la console envoyée par la station. **Pour voir les nouvelles commandes, il faut mettre à jour l'agent de la station**, et pas seulement le client.
