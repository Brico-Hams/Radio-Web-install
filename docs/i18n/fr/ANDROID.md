# RadiCodex by BricoHams

Version 1.1.0 (versionCode 18) : l'APK s'appelle RadiCodex by BricoHams (identifiant `org.bricohams.radicodex`). La 1.0.2 (versionCode 17) est la version précédente publiée.

Guide pas à pas : [Tutoriels de RadiCodex by BricoHams](TUTORIALES-ANDROID.md).

## Profil et écran d'accueil

Au premier lancement, l'assistant **Profil** s'ouvre ; ensuite, modifiez-le avec **Modifier le profil** sur l'accueil. L'ordre est toujours :

1. **Radio** : la radio à laquelle vous vous connectez (une seule active). Seules les radios déjà prises en charge par l'application sont proposées.
2. **Indicatif** : validé une seule fois et réutilisé par le chat APRS (le SSID APRS est facultatif), FT8 et les modes numériques, le carnet de trafic, les réglages APRS du RT-950, SSTV/CW et les annonces de la radio.
3. **Contrôle CAT** : type de connexion (USB série, USB CDC, Bluetooth LE ou réseau, selon la radio), vitesse et autres paramètres avec les valeurs par défaut de chaque radio, et le bouton **Tester la connexion**, qui utilise l'identification déjà existante pour cette radio.

L'accueil affiche d'abord **Satellites**, **FT8 / modes numériques** et **Carnet de trafic (log)**, puis les outils de votre radio (canaux, modèles, chat APRS, audio en direct, rotor, diagnostic...). Les outils que votre radio ne peut pas utiliser sont désactivés avec une explication pour TalkBack ; aucune fonction n'est supprimée.

## Périmètre de l’APK

L’écran principal propose **Langue du système**, **Español**, **English (US)**,
**Français** et **Deutsch**. Le choix est enregistré localement et s’applique à tous les
écrans, y compris les canaux USB, CAT, satellites et SSTV. Les indicatifs, noms de canaux
et fichiers utilisateur ne sont pas traduits ; la marque reste Bricohams.

La [validation intégrale V3/Android](VALIDACION-INTEGRAL-V3-ANDROID.md) distingue
les tests sur l’hôte des essais sur téléphone/radio et inclut la matrice des contacts,
les canaux par slot et CAT. L’audit est en cours, il n’est pas certifié.

Application native Kotlin pour Android 8.0/API 26 ou version ultérieure, sans serveur
ni compte. À l’ouverture de Satellites, les TLE et les fréquences sont actualisés
automatiquement par HTTPS si le catalogue manque ou a au moins 24 h ; cela se désactive
dans Réglages. Votre position n’est envoyée ni à CelesTrak ni à SatNOGS. Il s’agit d’une
implémentation indépendante : elle n’inclut aucun code ni ressource de Look4sat, Robot36
ou HAMRS. La version `0.9.0-beta` ne remplace pas l’ensemble de leurs fonctionnalités.

Cette révision conserve les fonctions de la 0.8.0 et prépare de nouvelles APK avec
versionCode 13. La compilation, lint et les tests Android de cette intégration exigent
JDK 17 et SDK 35 ; ils n’ont pas été exécutés avec succès dans l’environnement local
avec Java 8. La CI doit les vérifier avant de distribuer l’APK.
Lors de la publication ultérieure du tag v0.5.2, Android Beta joindra l’APK debug et
l’APK instrumentée 0.9.0-beta avec SHA256SUMS-android à la release créée par le flux
des installateurs. Rien n’est publié depuis l’environnement local.

| Fonction | État |
| --- | --- |
| Contacts du journal de trafic | Carnets par activité (Général, POTA, SOTA) avec saisie rapide : indicatif, fréquence/bande, mode et RST, UTC automatique ; recherche, modification et suppression avec confirmation ; SQLite local |
| Échange de contacts | ADIF ASCII par carnet (BAND, STATION_CALLSIGN, MY_POTA_REF/MY_SOTA_REF), importation avec aperçu dans le carnet actuel, JSON UTF-8 et restauration d’une sauvegarde JSON |
| LoTW | Exportation ADIF pour TQSL sur ordinateur ; aucune signature ni télétransmission depuis Android |
| ARDF | Sessions persistantes, balises 1-10, historique, compteurs, intervalles par balise et somme filtrée de segments GPS ; minuteur des renards, niveau en direct (FTX-1, IC-705, FT-817/818/857/897, TH-D75 et QMX ; par USB ou Bluetooth), triangulation et parcours à pied facultatif |
| GPS | Après autorisation : position ponctuelle du téléphone, avec précision et heure de la position, pour les observations ; GPS continu seulement pendant l’enregistrement d’un parcours ARDF avec l’onglet visible |
| Exportation ARDF | JSON avec sessions, observations, contacts et coordonnées lorsqu’elles existent ; chasses de triangulation en CSV, JSON, GPX (avec le parcours) et KML ; statistiques du Quansheng en CSV |
| Morse à partir de texte | Points/traits ; espaces entre lettres et `/` entre les mots |
| Morse à partir d’un fichier audio | WAV PCM de 8 à 32 bits ou float, mono ou stéréo, expérimental ; tonalité et vitesse automatiques ou fixées à la main |
| Microphone | Capture au premier plan : Morse jusqu’à 60 s et SSTV en 15 modes, une image ou plusieurs à la suite jusqu’à l’arrêt ; niveau et spectre en direct |
| USB/CAT RX | CDC ACM et adaptateurs USB-série reconnus à un seul port, identification F4HWN v6+, interrogation, réglage temporaire confirmé et STOP ; expérimental |
| CAT TX (PTT) | Envoi SSTV (modes qui tiennent en 110 s) avec PTT via lease armée sur la radio (touche 9), indicatif obligatoire, limite de 120 s, rejet en cas de TX lock et de bande interdite ; expérimental |
| Satellites | Écran Bricohams dans le style de Look4sat : TLE de CelesTrak (ou de SatNOGS ou AMSAT en cas d’échec) et fréquences de SatNOGS avec actualisation automatique facultative (ou TLE importé), passages des satellites choisis (24 h par défaut ; extensible jusqu’à 7 jours après la date du TLE) avec compte à rebours, radar polaire, carte mondiale hors ligne avec empreintes et traces, Doppler RX par CAT, enregistrement du passage en WAV et recherche d’images SSTV dans l’enregistrement |
| SSTV | 15 modes (Robot, Martin, Scottie, Wraase SC2-180 et PD) : fichiers WAV/FLAC/MP3, microphone, CAT pendant l’accord et envoi par haut-parleur ou PTT d’une image enregistrée, de l’appareil photo ou partagée, avec du texte dessus ; expérimental |
| Écriture des canaux, sous-tons et puissance | Éditeur de canaux FM F4HWN v6-v8 par USB avec sauvegarde complète et relecture ; canaux isolés et CSV du RT-950 Pro par Bluetooth |

L’interface utilise le PNG original Bricohams et un accent orange sur fond sombre.
L’icône conserve la marque originale au lieu d’inventer une variante ; lint
signale sa silhouette non conventionnelle de lanceur. La palette du site web n’a
pas encore été modifiée : sa migration finale reste à faire.

## Installation et données

Les APK de débogage sont signées avec la clé debug de l’outil Android. L’APK de
publication `RadiCodex-1.1.0.apk` n’est signée avec la clé de publication de
RadiCodex que si la release GitHub l’inclut ; vérifiez le SHA-256 publié avec
elle. Elle n’est pas distribuée par Google Play. Les fonctions marquées comme
expérimentales n’ont toujours pas été validées avec une vraie radio.
Android demandera l’autorisation d’installer depuis l’application qui ouvre l’APK.
Aucun pilote n’est installé et la radio n’est pas modifiée.
Les commandes CAT RX facultatives modifient temporairement la fréquence de réception,
pas la programmation persistante de la radio.

Les données sont enregistrées dans une base SQLite privée à l’application. Il n’y a
ni télémétrie, ni service de localisation en arrière-plan, ni envoi automatique de données.
La permission INTERNET sert à télécharger par HTTPS les TLE (CelesTrak, SatNOGS ou AMSAT)
et les fréquences de SatNOGS, à votre demande ou automatiquement si vous ne le désactivez
pas, et aux fonctions réseau que vous choisissez : mises à jour de l’application, rotor,
station distante, chat APRS par réseau, Fox Hunt et pont TCP. La sauvegarde automatique et
le transfert des données système sont désactivés dans le manifeste/les règles d’extraction.
**Exportez avant de désinstaller :** la désinstallation efface les données locales.
Lors d’une mise à jour depuis une version sans carnets (schéma SQLite 1), l’application
copie d’abord la base intacte dans `bricohams-v1-backup.db`, dans son dossier privé,
puis migre en une seule transaction : les contacts existants passent dans le carnet
Général. Si la migration échoue, la base reste en version 1 sans modification.
La restauration JSON démarre depuis Accueil et ne supprime jamais les données existantes.

Les exportations utilisent le sélecteur de fichiers Android ; aucun accès général
au stockage n’est nécessaire. L’exception : les images SSTV reçues, qui sous Android 10
ou version ultérieure s’enregistrent seules dans la galerie si vous ne décochez pas la case.
Le fournisseur choisi peut être distant : choisir
un service cloud implique de partager le contenu avec ce fournisseur. Le JSON contient
des données personnelles et des emplacements ; vérifiez sa destination et ne le publiez pas.
Aucun certificat LoTW n’est demandé ni stocké.

## Journal de trafic

Les contacts sont regroupés en carnets par activité, à la manière d’un carnet de terrain :
un carnet Général (toujours présent) et ceux que vous créez avec un modèle Général, POTA
ou SOTA. C’est une implémentation propre ; elle n’utilise ni code ni ressources de HAMRS
et ne prétend pas à la parité avec cette application.

1. Ouvrez Carnet. Le carnet actuel s’affiche en haut ; Changer de carnet en choisit un autre.
2. Pour une activation, créez un carnet à la fin de la section : nom,
   modèle, référence (POTA `EA-0123`, SOTA `EA4/MD-001` ; vide pour Général)
   et votre indicatif de station, obligatoire en POTA/SOTA. Il devient le carnet sélectionné.
3. Saisie rapide : indicatif, fréquence en MHz, mode et RST. Au changement de mode,
   un RST non modifié passe à 59 (phonie) ou 599 (CW/RTTY). Laissez UTC vide pour
   utiliser l’heure actuelle à l’appui sur Enregistrer, en secondes. Après l’enregistrement,
   l’indicatif et les notes sont effacés ; la fréquence et le mode sont conservés pour le QSO suivant.
4. La liste affiche les 50 derniers contacts du carnet avec leur bande ADIF ; l’exportation
   inclut tout le carnet. Modifier ouvre le contact avec son ID d’origine ; l’enregistrement
   ne crée pas de doublon. La suppression nécessite une confirmation et est irréversible.
5. Exportez ce carnet en ADIF pour l’échange/TQSL/POTA/SOTA ou le JSON complet
   pour conserver tout le texte. En POTA, le nom proposé est
   `INDICATIVO@PARQUE-AAAAMMDD.adi`.

Doublons : à l’enregistrement, si le carnet contient déjà le même indicatif sur la même
bande ADIF (ou la même fréquence hors bandes) et dans le même mode, un avertissement
s’affiche avant toute écriture. En POTA/SOTA, il n’y a doublon que dans le même jour UTC ;
en Général, dans tout le carnet. Ne pas enregistrer abandonne cet enregistrement et conserve
le formulaire ; Enregistrer quand même l’ajoute (par exemple, pour répéter un contact
douteux). L’indicatif est comparé exactement : `EA2XYZ` et `EA2XYZ/P` sont distincts.
L’importation ADIF n’utilise pas cette règle, mais celle des champs identiques décrite plus bas.

Il n’y a ni cartes, ni recherche d’indicatifs en ligne, ni envoi vers POTA/SOTA :
le fichier s’envoie à la main. Les carnets ne peuvent être ni renommés ni supprimés ;
leurs contacts, si.

La date est interprétée comme un instant ISO ; ADIF la convertit en UTC. Les fréquences
acceptées par le formulaire, de 0.1 à 1300 MHz, n’autorisent pas à émettre.
Les modes d’une entrée n’affirment pas que la radio les prend en charge.
Les formulaires non enregistrés sont abandonnés lors d’un changement de section.
La rotation conserve les champs de la section actuelle grâce à l’état Android.

ADIF inclut CALL, QSO_DATE, TIME_ON, BAND, FREQ, MODE, RST_SENT, RST_RCVD et COMMENT ;
dans les carnets avec indicatif de station, STATION_CALLSIGN, et en POTA ou SOTA,
MY_POTA_REF ou MY_SOTA_REF. BAND est déduit de FREQ avec la table ADIF 3.1.4
et omis hors bandes (par exemple 149 MHz).
L’exportation ASCII refuse les notes comportant des accents, des sauts de ligne ou d’autres
caractères non admis : elle ne les supprime ni ne les remplace silencieusement.
Le JSON conserve l’UTF-8. L’exportation ne certifie pas qu’un contact sera accepté par LoTW ;
la signature, l’envoi, la réponse du service et la confirmation sont des étapes distinctes.

### Rechercher des contacts

Dans Carnet, saisissez, dans le carnet actuel, une partie de l’indicatif, des notes, du mode,
de la fréquence ou de l’UTC, puis appuyez sur Rechercher des contacts. La comparaison ignore
la casse ; elle ne supprime pas les accents et n’interprète ni plages ni expressions régulières.
Le nombre total correspondant et les 50 correspondances les plus récentes s’affichent. Afficher
tous les contacts supprime le filtre. La recherche appliquée survit à la rotation ; appuyer sur
Rechercher recrée le formulaire et abandonne les modifications non enregistrées. L’exportation
ADIF inclut toujours tout le carnet, et pas seulement les correspondances.

### Importer un ADIF avec aperçu

Dans Carnet, appuyez sur Importer ADIF dans ce carnet (aperçu) ; les contacts sont ajoutés
au carnet sélectionné. Le sélecteur accepte tout fichier,
mais le contenu est validé comme ADIF texte ASCII, jusqu’à 16 MiB et 50000 contacts.
Chaque en-tête ou enregistrement est limité à 512 champs.
ADX/XML, UTF-8 et les autres formats binaires ne sont pas pris en charge. La lecture respecte
la longueur déclarée : un texte comme `<EOR>` dans COMMENT ne termine pas l’enregistrement.
Un en-tête avec EOH ou des enregistrements sans en-tête sont acceptés, ainsi que les étiquettes
insensibles à la casse et les suffixes de type ADIF. Chaque enregistrement doit se terminer par EOR.

Champs requis : CALL, QSO_DATE (YYYYMMDD), TIME_ON (HHMM ou HHMMSS),
FREQ en MHz, MODE, RST_SENT et RST_RCVD. COMMENT est facultatif. Les mêmes limites
que pour la saisie manuelle des contacts s’appliquent ; les modes comme FT8
ne sont pas convertis silencieusement en d’autres modes. Une heure HHMM est représentée
avec les secondes 00. Le format ne conserve pas les fractions de seconde à l’exportation.
La fréquence n’est pas déduite de BAND et les rapports manquants ne sont pas inventés.
Un BAND qui coïncide avec celui déduit de FREQ est considéré comme conservé ; s’il contredit
FREQ, il est signalé comme champ non conservé. MY_POTA_REF, MY_SOTA_REF et STATION_CALLSIGN
sont signalés comme non conservés : choisissez d’abord le bon carnet.

L’aperçu indique le nombre de contacts et les **champs non conservés**,
par exemple BAND, SUBMODE, GRIDSQUARE ou les données de confirmation LoTW. Les
métadonnées d’en-tête ne sont pas intégrées aux contacts. Conservez le fichier original :
cette importation ne remplace pas sans perte n’importe quel ADIF.
Annuler n’enregistre rien. Un fichier mal formé ou un enregistrement invalide annule
l’ensemble avant de proposer l’importation. Les étiquettes dupliquées, les dates impossibles
et les longueurs tronquées sont explicitement signalées comme erreurs.

Après validation, tout est ajouté dans une transaction SQLite. En cas d’échec d’une insertion,
la transaction est annulée. Les enregistrements dont les champs conservés sont identiques
à ceux d’un autre enregistrement existant ou du même fichier sont ignorés : carnet, indicatif,
instant UTC, fréquence numérique normalisée, mode, les deux rapports et les notes. Si l’un de ces
champs diffère, un nouveau contact est ajouté ; aucun contact n’est remplacé en fonction de
l’indicatif/de l’heure. De nouveaux ID internes sont générés ; les ID externes ADIF ne sont pas
utilisés. Réimporter le même contenu ne duplique pas les contacts identiques. Les champs non
conservés ne participent pas à la comparaison. Exportez d’abord une copie JSON et vérifiez les
compteurs du résultat.

Gardez l’écran ouvert jusqu’à la validation de l’aperçu. Faire pivoter/fermer l’écran avant
la validation abandonne l’aperçu sans rien enregistrer. Une importation déjà validée
peut se terminer en arrière-plan même si cet écran est fermé ; consultez le carnet
avant de la répéter. Aucun service d’importation persistant n’existe.

### Restaurer une sauvegarde JSON

Depuis Accueil, appuyez sur Importer une sauvegarde JSON Bricohams et sélectionnez une sauvegarde
version 2 (avec carnets) ou version 1 (antérieure ; ses contacts vont dans le carnet Général)
exportée par cette application. L’exportation actuelle est en version 2. Le fichier est limité
à 16 MiB et à 50000 enregistrements par table. L’UTF-8, le format, les champs, les ID,
les contacts, les dates, les coordonnées et les références entre sessions/observations sont validés.
Les fichiers ADIF et les JSON d’autres applications ne sont pas importés.

L’importation est transactionnelle : toute erreur annule toutes ses modifications.
Les nouveaux ID sont ajoutés ; les enregistrements identiques sont conservés sans duplication.
Un ID existant avec un contenu différent annule l’importation sans l’écraser. Les sessions
distinctes ne sont pas fusionnées par nom. La réponse indique le nombre de nouveaux
enregistrements ajoutés. Il ne s’agit pas d’une restauration destructive ni d’un remplacement
complet de la base.

## ARDF et GPS

1. Créez une session ou sélectionnez-en une existante.
2. Indiquez la balise 1-10 et les notes.
3. Si vous le souhaitez, appuyez sur Obtenir la position et acceptez l’avis de confidentialité
   ainsi que l’autorisation Android de localisation précise. Sans autorisation, vous pouvez continuer sans GPS.
4. Lorsque le GPS est activé, attendez une position récente ; une acquisition est demandée pendant
   un maximum de 180 secondes. Aucune position historique du fournisseur n’est utilisée.
5. Enregistrez l’observation. Seule une position acquise depuis 30 secondes au plus est acceptée,
   selon l’horloge monotone ; sa précision et son heure UTC GPS sont enregistrées séparément
   de l’heure d’enregistrement de l’observation.

Enregistrer sans position récente crée explicitement une observation SANS coordonnées et le signale.
Aucune position n’est fabriquée. Quitter l’écran, masquer/fermer l’activité ou terminer la demande
annule les mises à jour. Les positions signalées comme simulées par Android sont écartées.
Chaque position acquise ne sert qu’à une observation au maximum ; demandez-en une autre
pour obtenir une nouvelle mesure.

La coordonnée est celle du téléphone, pas de l’émetteur. Les compteurs correspondent à des
observations manuelles ; les balises trouvées ne sont pas classées automatiquement.

Le même onglet comprend :

- Minuteur des renards : nombre, secondes par renard et Synchroniser. Il vibre avant chaque
  changement, sans son, et propose le renard à l’antenne.
- Niveau du signal en direct de la dernière radio connectée dans l’écran CAT, par USB ou
  Bluetooth, non étalonné. **Choisir la radio dans l’écran CAT** la change. Si un FTX-1 est
  branché en USB, il est lu avant une radio Bluetooth, ou si la dernière radio est
  introuvable. FTX-1,
  IC-705, FT-817/818/857/897 et QMX donnent des unités S ; le TH-D75 donne des barres de
  0 à 5, qui ne sont pas converties en unités S. Dans la famille FT-817, au-dessus de S9
  la radio ne donne que des pas de 10 dB et cette valeur n’est pas copiée comme dBm. Le
  (tr)uSDX et le QDX ne documentent pas cette lecture : elle se saisit à la main. Les
  nouvelles commandes (FT-817, TH-D75 et QMX) ne sont **pas validées sur des radios
  réelles** depuis l’application.
- Triangulation avec relèvements (il en faut au moins deux), dessin local des observateurs et
  des relèvements, ouverture de l’estimation dans une application de cartes et export CSV, JSON,
  GPX et KML. Le dessin ne comporte pas de cartographie.
- Parcours à pied : utilise le GPS en continu seulement si vous le lancez et tant que l’onglet
  est visible. Il reste sur le téléphone jusqu’à ce que vous exportiez le GPX de la chasse.
- Lecture par USB des statistiques ARDF de la RAM d’un Quansheng avec firmware BricoHams et
  export CSV.

### Statistiques et historique ARDF

Dans la session sélectionnée, appuyez sur Statistiques et observations de la session.
Le panneau lit la base SQLite persistante et affiche :

- Le nombre d’observations et celles qui comportent des coordonnées.
- L’intervalle entre la première et la dernière observation, et non le temps d’activité ni
  la durée écoulée depuis la création de la session. Zéro ou une observation donne 0 s.
- Pour chaque balise : le nombre, les premiers/derniers instants UTC, le nombre avec coordonnées
  et l’intervalle moyen entre les enregistrements. Avec une seule observation, aucune moyenne n’est disponible.
- Les 100 dernières observations avec notes, UTC et coordonnées/précision/heure de position acquise,
  ou SANS coordonnées. L’exportation JSON les inclut toutes.

La somme des segments GPS utilise la formule de Haversine sur une sphère de rayon 6371008.8 m,
uniquement entre observations consécutives du téléphone. Les deux observations doivent déclarer
une précision <=50 m et une position acquise entre 0 et 30 s avant l’enregistrement.
Les heures d’enregistrement et d’acquisition doivent être croissantes, séparées d’au plus
120 s. Une observation sans GPS, imprécise, ancienne ou future rompt la séquence : elle n’est
pas ignorée pour relier les points de part et d’autre. Les positions répétées ou les horaires
identiques ne produisent pas de segment. Le nombre de segments est indiqué.

**Ce n’est ni le parcours complet**, ni une distance réellement parcourue, ni la distance jusqu’à
une balise, ni une vitesse, ni un score de course. Il n’y a pas de filtre de bruit GPS :
la dérive peut augmenter la somme même en l’absence de mouvement. Les interruptions peuvent
la réduire. Les segments ne sont pas interpolés et le fait d’observer une balise ne signifie
pas qu’elle a été trouvée. Les données importées conservent leur UTC ; les changements d’horloge
et la précision du fournisseur influent sur les résultats. Les statistiques sont recalculées
sans modifier les données ni le format JSON.

## USB CDC et CAT RX expérimental

Depuis Accueil, ouvrez CAT RX USB expérimental et choisissez explicitement un périphérique
par VID, PID, contrôleur et nom. Le téléphone doit prendre en charge l’USB host/OTG.
Sont pris en charge **CDC ACM standard**, avec une interface de contrôle et une interface de données bulk,
ainsi que les adaptateurs reconnus CH34x, CP210x, FTDI ou Prolific à un seul port. Les périphériques
composites ambigus/à plusieurs ports sont refusés ; aucun port n’est choisi au hasard.
L’application demande l’autorisation USB Android avant d’ouvrir le périphérique.
Si le système recrée l’écran à l’octroi de l’autorisation, sélectionnez-le de nouveau.
La connexion n’est pas automatique au branchement d’un câble.

Les pilotes USB-série proviennent de **usb-serial-for-android 3.9.0**,
dont la licence MIT est incluse dans les assets et la livraison. Seule sa table
de périphériques reconnus est utilisée ; aucun VID/PID inconnu n’est forcé vers un pilote.
La dépendance est figée et JitPack est limité à ce module.
Aucun accès root ni pilote externe n’est nécessaire sur le téléphone.
Un câble fonctionnant comme COM sous Windows n’est pas forcément compatible
avec Android. De même, tous les ports USB-C Quansheng ne transmettent pas de données.
L’implémentation ne certifie pas encore le câble physique UV-K5 V3 ; OpenGD77
et AnyTone n’utilisent pas ce protocole CAT.

L’image Bricohams Satelites avec CAT RX v1, basée sur F4HWN v6+, est requise.
Le F4HWN d’origine n’intègre pas ce module au motif qu’il reconnaît sa version.
Aucun firmware n’est installé depuis cet écran :

1. Démarrez SAT RX sur la radio et activez CAT physiquement avec F+8
   (touche 8 sur l’ancien firmware).
2. Sélectionnez le bon périphérique et accordez l’autorisation Android.
3. L’application configure CDC à 38400, 8N1, s’identifie avec
   `0x0514/0x0515` et interroge `0x7B00/0x7B01`.
4. Interrogez l’état ou saisissez des MHz par pas exacts de 10 Hz :
   136-174 ou 400-470 MHz. Une réponse mise en file d’attente ne signifie pas que
   le réglage a été appliqué ; une vérification est effectuée jusqu’à confirmation,
   pendant dix tentatives au maximum.
5. Chaque SET est valable pendant un lease de **3000 ms** dans le firmware. Le panneau
   manuel ne renouvelle pas automatiquement le lease. Le suivi des passages décrit
   ci-dessous ne le renouvelle que pendant une session démarrée explicitement.
6. STOP demande la fréquence nominale. Lorsque l’écran est masqué, les SET non envoyés
   sont annulés, un STOP est tenté si un état distant/une opération est en attente,
   puis les interfaces/la connexion sont libérées. Une déconnexion USB invalide la session.
   Pour reprendre, il faut se reconnecter ; un réglage antérieur n’est pas rétabli.

L’état correspond à la dernière réponse du firmware, pas à une mesure RF. QUERY ne
renouvelle pas le lease. En cas de déconnexion du câble, la livraison de STOP n’est pas
garantie : l’erreur est signalée et le lease ne restaure la fréquence nominale que si
la boucle de la radio continue de fonctionner. Vérifiez la fréquence sur la radio.
Le CRC, le XOR et la vérification de séquence détectent les erreurs de protocole,
mais ne constituent ni chiffrement ni authentification. CAT RX n’effectue pas de TX/PTT
(CAT TX est distinct) et ne touche ni au firmware, ni à l’EEPROM, ni à l’étalonnage.
L’édition des canaux est distincte et se fait dans l’éditeur de canaux.

Les opérations USB sont sérialisées hors du thread d’interface ; les octets restants
des paquets bulk sont conservés et les transferts partiels sont vérifiés.
Aucun service d’arrière-plan n’est utilisé. Ces fonctions disposent de tests
avec USB simulé ; les essais OTG et RF avec un téléphone/une radio réels restent à faire.

## Canaux du Baofeng DM-32UV par USB (Beta)

Écran « Canaux DM-32UV ». Uniquement pour le DM-32UV avec le firmware BricoHams basé sur
RadioFoundry, avec le câble de programmation (OTG, `115200` bauds). Ne fonctionne pas avec
le firmware d’origine. Le code de l’application a lu une radio réelle depuis un PC, et la
copie est identique octet par octet à celle de l’outil de référence ; l’écriture n’a été
testée que sur une radio simulée, et l’essai du téléphone avec une radio réelle reste à
faire.

1. Choisir le câble et connecter. Le câble CH340 a le même identifiant USB que celui du
   Quansheng : c’est donc vous qui le choisissez. L’application vérifie le protocole, la
   Flash de 16 Mo et la page d’étalonnage d’usine. Si le firmware annonce le type
   générique 6, elle ne peut pas distinguer un DM-32UV d’un DM-1801 Pro avec le même
   firmware : elle vous demande de vérifier le modèle.
2. Copie complète de la zone CPS : configuration, canaux, zones, contacts, base d’ID DMR
   et annonces vocales. Elle est enregistrée dans l’application avec SHA-256 et peut être
   exportée en ZIP. Elle n’inclut pas l’étalonnage, qui n’est jamais écrit. La copie peut
   contenir des clés : gardez-la en lieu privé.
3. Chercher un canal par numéro, nom ou fréquence et modifier nom, RX, TX, FM ou DMR,
   puissance, largeur de bande, autorisation de TX et tonalités CTCSS/DCS. La puissance
   est l’échelle 1-10 de la radio, pas des watts. Contact, code couleur, slot et le reste
   sont conservés mais pas affichés. On n’ajoute ni ne supprime de canaux. Les canaux
   d’autres modes (P25, NXDN, M17…) sont en lecture seule.
4. Écrire : exige la copie de cette connexion, montre les changements et demande
   confirmation. L’application vérifie que la radio n’a pas changé, n’écrit que les
   secteurs de 4 Ko différents et relit chacun. Elle s’arrête à la première différence et
   propose de restaurer la copie. Elle ne redémarre pas la radio et n’émet pas.

Si une écriture est interrompue (câble débranché, application fermée), l’écran le signale
jusqu’à la restauration : connectez, faites la copie complète et l’application propose la
copie précédente.

L’étalonnage d’usine (`0x1000`-`0xC8FFF`) et sa copie (`0x710000`) sont protégés : si un
changement les touchait, toute l’écriture est refusée.

## Éditeur de canaux Quansheng par USB (Beta)

Correction locale de l’audit : le CRC physique est demandé sur 512 secteurs de
4096 octets, et non au moyen d’une commande de 2 MiB dépassant la limite `0x073E`. Sont
vérifiés l’adresse, la longueur, l’état et le CRC de chaque secteur, y compris le dernier.
Cette correction nécessite de reconstruire et d’installer l’APK ; elle ne modifie pas
à elle seule une version déjà téléchargée. Consultez le
[rapport de validation](VALIDACION-INTEGRAL-V3-ANDROID.md).

Écran « Modifier les canaux Quansheng par USB (Bêta) ». C’est le port Android de l’éditeur
web : mêmes commandes F4HWN v6, v7 et v8, même sauvegarde et même écriture avec relecture.
Il modifie, ajoute, copie et supprime des canaux FM. Les autres versions sont refusées dès
la connexion. Les enregistrements de canal sont identiques dans les tags v6.1.0, v7.0.0 et
v8.0.0 du firmware ; la v7 n’a pas été essayée sur une vraie radio.

1. Choisissez le câble (OTG avec CDC ou adaptateur USB-série reconnu) et connectez-le.
   La radio est identifiée avec `0x0514`. F4HWN v6.0 reste en lecture seule.
2. Sauvegarde complète : étalonnage de 512 octets, Flash externe de 2 MiB par blocs de
   128 octets avec `0x0738`, CRC-32 vérifié par la radio avec `0x073E` et firmware Main
   validé par son en-tête `FMB1` et son CRC. L’opération dure 10-20 minutes à 38400 bauds ;
   l’écran reste allumé. La sauvegarde est stockée dans l’espace privé de l’application
   avec `SHA256SUMS`. Labs v6.1+ est requis. Un bloc dont la réponse se perd est répété
   jusqu’à 3 fois.
3. Lire les canaux : configuration logique de 41344 octets (`0x051B`).
4. Choisissez un canal et modifiez le nom, RX, TX, la tonalité RX et TX (OFF, CTCSS en Hz comme
   `88.5` ou DCS comme `D023N` / `D023I`), la puissance (USER, LOW1-LOW5, MID, HIGH),
   la bande étroite et le verrouillage TX. Fréquences de 136-174 et 400-470 MHz dans la
   même bande, comme sur le web. Les autres bits du canal sont conservés.
5. Appliquez à la copie locale : la radio n’est pas encore écrite. Vous pouvez aussi ajouter
   un modèle de pays ou un CSV de CHIRP dans des mémoires libres (jamais sur un canal
   existant ; les modèles arrivent avec la TX verrouillée) et restaurer des canaux isolés
   d’une sauvegarde faite avec cette version.
6. Écriture : confirmez, vérifiez de nouveau la sauvegarde par SHA-256 et contrôlez que
   la radio est toujours identique à sa lecture. Les canaux concernés sont masqués,
   les blocs de 8 octets sont écrits (`0x051D`), réaffichés, puis la configuration complète
   est relue. Si la relecture diffère, cela est signalé et le résultat n’est pas déclaré valide.
   VFO, paramètres, étalonnage et banques sont protégés.

Déconnecter, quitter l’écran ou toute erreur de la radio ferme la session : reconnectez-vous
et effectuez une nouvelle sauvegarde avant toute écriture. Le sélecteur de fichiers de cet
écran ne la ferme pas. Une sauvegarde peut être enregistrée hors de l’application dans un ZIP
puis récupérée avec ses sommes vérifiées : elle contient l’étalonnage de cette radio et ne
permet pas à elle seule d’écrire. L’opération n’est pas transactionnelle face à une coupure
d’alimentation. Redémarrez la radio après l’écriture.

## Satellites SGP4 et suivi des passages

Depuis Accueil, ouvrez Satellites SGP4 et passages. L’écran suit le déroulement de Look4sat
avec un design et un code propres (sans réutiliser son code ni ses ressources) et les couleurs
et le logo Bricohams : en-tête avec compte à rebours jusqu’au prochain AOS ou LOS et quatre
onglets, **Passages**, **Carte**, **Catalogue** et **Réglages**.

Le moteur est **satellite.js 6.0.1** (MIT), en distribution UMD, exécuté avec
**Rhino 1.7.15** (MPL 2.0). Les licences, avis et liens vers le code source sont inclus.
Le fichier du moteur a pour SHA-256
`91fdd46e9523c6b232d24ff69fd5e9cade8471d20624a154df7d9c91dc212639`.
Un seul contexte Rhino sert tous les satellites ; il n’évalue que du code fixe des assets,
jamais du contenu téléchargé, et le moteur n’a pas d’accès Java.

1. **Données.** Dans Réglages, **Actualiser TLE et fréquences** télécharge par HTTPS
   le groupe amateur de CelesTrak (jusqu’à 256 KiB) et les émetteurs de SatNOGS DB
   (jusqu’à 16 MiB ; CC BY-SA 4.0). Si CelesTrak échoue, les TLE sont demandés à SatNOGS
   puis à AMSAT. À l’ouverture ou au retour sur l’écran, l’actualisation est automatique si
   le catalogue manque ou a au moins 24 h. Après un échec, un nouvel essai automatique attend
   15 min ; le bouton permet de réessayer immédiatement, sans téléchargements en double.
   L’actualisation automatique se désactive dans Réglages ; il n’y a pas de service périodique
   en arrière-plan. Les serveurs reçoivent la requête HTTPS habituelle (adresse IP comprise),
   jamais votre position enregistrée ni les canaux. Les émetteurs vivants et actifs des
   satellites du catalogue sont conservés. Ceux dont la descente est hors de 136-174 et
   400-470 MHz sont seulement affichés ; ils ne sont proposés à aucune radio. Si SatNOGS
   échoue, les nouveaux TLE sont enregistrés avec les fréquences précédentes et un
   avertissement s’affiche. **Importer un fichier TLE** reste disponible hors ligne. Les deux
   sont stockés dans des fichiers privés de l’application avec écriture atomique. La longueur
   69, le checksum et le NORAD sont vérifiés ; Alpha-5 et les NORAD répétés sont refusés.
   Les TLE expirent après sept jours.
2. **Observateur.** Latitude et longitude en degrés et hauteur sur WGS84 en
   **km** (-0.5 à 9). **Obtenir la position du téléphone** demande la permission de
   localisation et cherche jusqu’à 180 s avec GPS et réseau ; **Utiliser la dernière position
   enregistrée** récupère la précédente. Vérifiez l’ancienneté et la précision, puis appuyez sur
   **Enregistrer et calculer les passages**. Élévation minimale de 0 à 60 degrés. **Heures à
   calculer** : de 1 à 240, 24 par défaut. Une case affiche les heures des passages en UTC
   au lieu de l’heure du téléphone.
3. **Catalogue.** Liste avec recherche par nom ou NORAD, cases et raccourcis
   **Tous**, **Avec RX** (ceux dont la descente est dans les bandes de la radio) et
   **Aucun**. Après le premier téléchargement, ceux qui ont une descente RX sont choisis
   (jusqu’à 20 du catalogue s’il n’y a pas de fréquences). La sélection enregistrée,
   y compris **Aucun**, est conservée à l’actualisation ou à la réouverture. **Filtrer par
   mode** ne laisse dans la liste et dans les passages que les satellites ayant une descente
   dans les modes choisis.
4. **Passages.** Les heures choisies dans Réglages sont calculées, jour par jour et au plus
   jusqu’à sept jours après l’époque de chaque TLE, et la liste se remplit satellite par
   satellite. Chaque carte montre le NORAD, le nom, l’élévation maximale, le jour et les heures
   d’AOS et de LOS dans le fuseau du téléphone ou en UTC, l’azimut d’entrée et de sortie, les
   modes de SatNOGS, le compte à rebours et une barre de progression pendant le passage.
   L’échantillonnage est de 5 s, avec des croisements affinés à 500 ms ; bien au-dessous de
   l’horizon le pas augmente, borné pour que l’élévation ne puisse pas franchir le seuil en un
   seul pas (sous l’horizon l’élévation change de moins de 0.3 degré/s même à 200 km), et par
   multiples de 5 s pour conserver la grille du web. AOS et LOS se rapportent au seuil
   d’élévation choisi.
5. **Détail du passage.** En touchant une carte ou l’en-tête : radar polaire
   (nord en haut, horizon au bord, zénith au centre ; vert AOS, rouge LOS, orange la position
   actuelle interpolée entre 60 échantillons SGP4), azimut, élévation, distance et Doppler
   approximatif en direct, instants avec leur fuseau et liste de descentes SatNOGS à choisir,
   ou une fréquence saisie à la main.
   **Connecter CAT : Doppler, SSTV et enregistrement** ouvre CAT avec ce passage et cette descente.
6. **Carte.** Carte mondiale hors ligne (côtes Natural Earth 1:110m, domaine
   public), visible dès le premier lancement sans permission GPS ni observateur.
   Les satellites apparaissent une fois des TLE valides obtenus ; sans réseau, le catalogue
   enregistré est utilisé tant que ses TLE sont valables. Sans observateur, aucune position
   fictive n’est dessinée et aucun passage n’est calculé. Les erreurs TLE sont affichées.
   Elle montre les satellites choisis, leur empreinte de couverture (là où ils sont
   au-dessus de 0 degré), votre position et la trace du satellite sélectionné sur 45 min
   avant et après. Touchez un satellite pour le sélectionner. Actualisation toutes les 5 s
   tant qu’elle est visible.

La position, le choix des satellites et la dernière descente choisie par satellite sont
enregistrés dans des préférences privées ; les exportations JSON de terrain ne les incluent
pas. Le CAT du Quansheng corrige la descente ; la montée seulement si vous en saisissez une et
si la radio a CAT RX v2 avec la TX armée. Le CAT multi-radio corrige aussi la montée publiée par
SatNOGS et permet de se déplacer dans la bande d’un transpondeur linéaire pendant le suivi, avec
la montée calculée (aussi s’il est inverseur). Au départ, il règle le mode et la tonalité de
montée sur les radios dont le protocole le permet, indique ce qu’il faut régler à la main et
rétablit à la fin ce qu’il a changé. **Non validé sur de vraies radios.**

### Graphique du passage et mode Viser

En touchant un passage (ou **Graphique du passage et visée** dans CAT), son graphique polaire s'ouvre : le centre est le zénith (90°), le bord l'horizon (0°), avec des anneaux à 0°, 30° et 60° et les repères N, E, S, O. Toute la trajectoire de l'AOS à la LOS est tracée (un point toutes les 10 s) avec des marques AOS, LOS et élévation maximale ; la partie déjà parcourue est en gris et le reste en orange (en pointillés tant que le passage n'a pas commencé). La position actuelle du satellite est mise à jour chaque seconde. L'en-tête montre le compte à rebours jusqu'à l'AOS ou la LOS, Az et El actuels, altitude et distance, puis chaque émetteur avec sa descente et sa montée corrigées du Doppler pour votre position (manuelle ou GPS) et son mode.

Touchez **Viser** pour utiliser les capteurs du téléphone : le graphique tourne pour que le haut de l'écran soit la direction vers laquelle pointe la tranche supérieure du téléphone (à la verticale ou à plat), un réticule marque cette direction et une flèche mène au satellite avec un texte comme « Tournez de 23° vers la droite · Montez de 12° ». À moins de 5° d'écart en azimut et en élévation, « Sur la cible » s'affiche. Le cap est relatif au nord vrai (déclinaison magnétique de votre position, altitude et date). Si la précision du capteur est faible, « Calibrer la boussole (bougez le téléphone en huit) » s'affiche ; éloignez le téléphone des métaux et des aimants. Sans capteurs d'orientation, le graphique reste nord en haut et la raison est indiquée. Les capteurs ne fonctionnent que lorsque l'écran est visible et en mode Viser, et l'écran reste allumé ; en quittant, ils s'éteignent. La précision reste à valider sur de vrais téléphones.

### Doppler RX du passage sélectionné

**Connecter CAT : Doppler, SSTV et enregistrement**, sous le radar, ouvre CAT avec un instantané
du TLE, de l’observateur, de la liaison descendante et de la fenêtre. Aucune connexion USB ni
commande n’est lancée par cette seule action. Connectez le périphérique, passez en SAT RX et
activez CAT avec F+8 (8 sur l’ancien firmware) sur la radio. Appuyez sur **Démarrer le Doppler
du passage sélectionné** uniquement lorsque vous êtes dans la fenêtre. Aucun démarrage n’est
programmé en arrière-plan.

L’orbite est propagée à l’instant présent et la vitesse radiale est calculée
par différence de distance centrée sur une seconde. La correction reçue est
`f_rx = f_nominal * (1 - velocidad_radial / 299792.458 km/s)`, arrondie à
10 Hz. L’élévation doit être non négative, le TLE valide et la fréquence RX dans la bande.
Des SET temporaires sont envoyés, jamais de PTT, de canaux ni d’EEPROM. Si vous saisissez une
montée facultative, une radio avec CAT RX v2 et la TX armée reçoit aussi cette fréquence
corrigée ; avec un autre firmware ou sans armement, seule la réception est corrigée.

Après chaque confirmation, une attente de 750 ms précède la mise à jour suivante,
même si l’arrondi ne change pas la fréquence ; cela renouvelle le lease de 3 s.
Aucune seconde opération USB simultanée n’est mise en file d’attente. Le suivi s’arrête
à la fin du passage, à l’expiration du TLE, à l’horizon, en cas de déconnexion/erreur,
de réponse non appliquée, d’intervalle/de confirmation de 2 s ou plus, d’horloge répétée/à rebours
ou de saut UTC par rapport à l’horloge monotone supérieur à 500 ms. Les commandes
manuelles sont verrouillées pendant le suivi ; la commande d’arrêt reste utilisable.

Arrêter, masquer l’écran ou déconnecter annule les futurs SET, tente un STOP et ferme l’USB.
Un retour ne reprend pas le suivi : il faut se reconnecter et démarrer une nouvelle session.
En cas d’échec de STOP, une notification est affichée, sans affirmer que la fréquence est rétablie.
Le lease n’est utile que tant que la boucle du firmware continue de fonctionner. L’écran
présente les calculs et la dernière confirmation, pas une mesure RF ni une position réelle
vérifiée. La validation de l’ensemble téléphone/câble/firmware/radio sur le terrain reste à faire.

**Deux radios.** Avec **Utiliser une autre radio pour la montée**, la radio principale ne
reçoit que la descente et la seconde que la montée, sur son VFO A et sans split. Chacune
peut passer par USB ou Bluetooth, et l’application ne laisse pas choisir le même appareil
pour les deux. Pendant que la radio de montée émet, sa fréquence n’est pas changée si la
radio indique son état TX (IC-705 et FTX-1) ; la descente reste corrigée. Si l’une échoue,
le suivi se termine sur les deux et le message dit laquelle. L’application n’actionne le
PTT d’aucune : vous émettez depuis la radio. **Non validé sur des radios réelles.**

### Enregistrer le passage et rechercher SSTV

Dans l’écran CAT d’un passage, **Enregistrer le passage complet (WAV jusqu’à LOS)** enregistre
le microphone (reliez le haut-parleur de la radio) tout en suivant le Doppler. L’audio est
capturé à 48 kHz et enregistré décimé 3:1 (moyenne de trois échantillons) en
**WAV 16 kHz mono** dans le stockage privé de l’application, environ 1.9 MB par minute.
L’arrêt a lieu à LOS, après deux heures, avec **Arrêter l’enregistrement du passage** ou en
quittant l’écran ; l’en-tête WAV reste valide même en cas d’erreur.
Incompatible avec la réception SSTV en direct simultanée.

Dans Satellites, Réglages, **Enregistrements de passages** liste chaque WAV avec sa durée et sa
taille. **SSTV** parcourt l’enregistrement par fenêtres de 60 s toutes les 23 s pour les images
courtes et de 350 s toutes les 60 s pour les longues, dans les 15 modes. Si une image apparaît
dans plusieurs fenêtres, la copie avec le plus de lignes est conservée. Les images PNG sont
enregistrées à côté du WAV. **Exporter** copie le WAV où vous le souhaitez, **Enregistrer l’image
PNG** copie une image et **Supprimer** efface le WAV et ses PNG après confirmation. La qualité du
signal n’est pas mesurée.

### Rotor AZ/EL Bricohams

Dans le détail d'un passage, **Rotor AZ/EL : préparer et suivre ce passage** ouvre le
contrôle du rotor de [antenaSatCommrotor](https://github.com/Brico-Hams/antenaSatCommrotor)
via son Wi-Fi (`192.168.4.1`, seule destination HTTP sans TLS autorisée) ou via
BLE chiffré par PIN. Le téléphone envoie l'heure UTC, la position, les TLE et la
calibration nord/niveau avec sa boussole ; l'app signale les franchissements de butée de câble,
les passages trop rapides ou zénithaux, amène l'antenne à l'AOS et arme le suivi
automatique pendant que CAT corrige le Doppler. Guide complet dans [ROTOR.md](ROTOR.md) ;
patch du firmware et version économique dans
[hardware/rotor](../../../hardware/rotor/README.md). Non testé avec un rotor physique.

## Morse WAV expérimental

Le sélecteur accepte des fichiers audio, mais le lecteur Morse exige un fichier RIFF/WAVE PCM de
8, 16, 24 ou 32 bits ou float, mono ou stéréo, de 8-96 kHz, durant 0.1-60 secondes et limité à
8 MiB. En stéréo, il utilise le canal au signal le plus fort. Il refuse FLAC, MP3, les données
tronquées et les longueurs incohérentes.

Laissez vides la tonalité et la vitesse pour les détecter. Si vous les connaissez, fixez la
tonalité entre 300 et 1200 Hz (elle est cherchée à +-100 Hz) et la vitesse entre 5 et 45 mots
par minute (un écart de 25 % est admis). Le résultat indique la tonalité et la vitesse utilisées.
Ce n’est ni une reconnaissance vocale ni une mesure de confiance statistique.
La sortie affiche le texte, les points/traits et un avertissement d’incertitude ;
`?` signale les codes non reconnus, pas toutes les erreurs possibles.

Des enregistrements faibles, le bruit, l’évanouissement, le décalage de tonalité, une synchronisation
irrégulière ou des valeurs mal fixées peuvent produire un texte faux, même si `?` n’apparaît pas.
Comparez le résultat avec l’audio. Gardez l’écran ouvert pendant le calcul : un changement
de configuration ou la fermeture de l’activité peut supprimer le résultat en cours.
L’importateur WAV ne capture pas le microphone et n’émet pas.

## SSTV depuis un fichier audio

Depuis Accueil, ouvrez SSTV depuis un audio et appuyez sur Décoder un audio SSTV (WAV, FLAC, MP3).
Sont acceptés les RIFF/WAVE PCM de 8, 16, 24 ou 32 bits ou float, mono ou stéréo, de 8000 à
96000 Hz ; FLAC, MP3 et d’autres formats sont lus avec les codecs du téléphone. La
limite est de 310 s et 32 MiB. En stéréo, le canal au signal le plus fort est utilisé.

Modes : Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180 et
PD50/90/120/160/180/240/290. Le mode est reconnu par l’en-tête VIS avec parité ou, s’il manque
ou est abîmé, par le synchronisme de ligne. Il peut aussi être fixé à la main : les en-têtes
d’autres modes sont alors ignorés. La première image du fichier est décodée.

L’implémentation est propre : elle démodule la fréquence instantanée, corrige jusqu’à
+-100 Hz de décalage de tonalité et la dérive d’horloge, et marque les lignes perdues.
Robot et PD utilisent les niveaux vidéo de l’ITU-R BT.601 (luminance 16-235 et
différences de couleur 16-240), comme d’autres programmes SSTV ; Martin, Scottie et Wraase
utilisent du RGB pleine gamme. Référence technique consultée :
[Robot36 d’Ahmet Inan, révision fixe](https://github.com/xdsopl/robot36/tree/5860ded4716170b562c3e915c7eebb879742dcd4),
publiée sous licence CC0. Aucun code C ni aucune image de ce projet n’est inclus.
Il ne s’agit ni d’une recompilation ni d’une copie de l’application Android Robot36.
Détecter l’en-tête ou les lignes ne prouve pas que tous les pixels sont corrects.

Sous Android 10 ou version ultérieure, les images terminées s’enregistrent seules dans la
galerie (`Pictures/RadiCodex`), sauf si vous décochez la case, et Partager l’image les envoie
depuis là. Sur les versions antérieures, utilisez Enregistrer l’image PNG, qui ouvre le
sélecteur Android. La galerie ou le fournisseur choisi peuvent se synchroniser avec un cloud :
tenez-en compte si le contenu est privé.

Cet écran n’utilise ni microphone, ni audio USB, ni PTT et ne change pas la fréquence de
la radio. Le comportement avec des enregistrements RF et des chemins audio physiques reste
à valider ; les tests synthétiques ne remplacent pas cette validation.

## SSTV Robot36 par CAT : réception réglée et envoi avec PTT

Dans l’écran CAT, sous la connexion USB, trois actions SSTV sont disponibles.

**Recevoir.** Démarrez le Doppler du passage ou réglez manuellement la fréquence, branchez
le haut-parleur de la radio à l’entrée audio du téléphone, puis appuyez sur *Enregistrer SSTV
(CAT continue l’accord)*. Les 15 modes sont reconnus. L’enregistrement utilise la même capture
que l’écran microphone et n’interrompt pas le suivi CAT, qui fonctionne dans un autre thread.
Appuyez sur *Arrêter l’enregistrement et décoder* lorsque l’image est terminée. Quand une image
est disponible, *Enregistrer l’image reçue (PNG)* ouvre le sélecteur de documents ; dans cet
écran, la connexion CAT se ferme pendant que vous choisissez la destination.

**Envoyer.** L’image Bricohams Satelites avec CAT TX v1 est requise (commande
`0x7B02`, voir `BRICOHAMS-FIRMWARE.md`). Étapes :

1. Saisissez l’indicatif. **Il est obligatoire** : sans indicatif valide, le sélecteur ne s’ouvre pas,
   et celui-ci est imprimé en bas à gauche, avec un contour noir et sans masquer la photo.
2. Branchez la sortie audio du téléphone à l’entrée microphone de la radio.
   Le port USB-C de la radio est réservé à CAT ; le téléphone doit disposer d’une prise jack 3,5 mm
   ou d’un hub OTG avec audio.
3. Sur la radio en SAT RX, appuyez sur la touche 9 : `CAT TX ARMED`.
4. Choisissez le mode (Robot36/72, Martin M2, Scottie S2 ou PD50/90), appuyez sur *Envoyer SSTV
   par PTT CAT*, choisissez l’image, ou appuyez sur *Prendre une photo à
   envoyer* (redressée et recadrée au centre) et confirmez la boîte de
   dialogue avec la fréquence, l’indicatif et la durée, qui dépend du mode.

L’application interroge la PTT et n’émet pas si la radio n’est pas armée, si la limite est atteinte
ou si l’émission est refusée par la radio. Elle active la PTT, attend la confirmation de la radio
et ne reproduit l’audio qu’ensuite, en renouvelant le lease toutes les 400 ms. Si un renouvellement
échoue (touche pressée sur la radio, limite atteinte, verrouillage) ou si l’écran passe en arrière-plan,
l’audio est coupé, la PTT est relâchée et l’opération est vérifiée par une nouvelle lecture.
Si cette relecture échoue, la radio relâche automatiquement la PTT après 1,5 s.
L’audio est limité à 110 s, en deçà de la coupure de la radio à 120 s.

L’émission utilise la fréquence TX du VFO de la radio, sans correction Doppler montante,
et n’est pas autorisée pendant le suivi d’un passage. Une licence et une fréquence autorisée
pour la SSTV sont nécessaires. **Aucune validation sur radio ni en RF.**

## Capture microphone Morse et SSTV

Depuis Accueil, ouvrez Morse et SSTV en direct. Sélectionnez le mode ; en Morse, la tonalité
et la vitesse sont détectées seules, ou vous pouvez les fixer entre 300 et 1200 Hz et entre
5 et 45 mots par minute. SSTV ignore ces deux champs. La permission `RECORD_AUDIO` n’est demandée
qu’après avoir appuyé sur Démarrer la capture audio. **Accorder l’autorisation ne démarre pas
l’enregistrement** : vous devez appuyer de nouveau sur Démarrer. Un refus n’empêche ni l’importation
WAV ni l’utilisation des autres fonctions. Aucune capture ne démarre à l’ouverture de l’application.

L’entrée est AudioRecord/MIC du système, PCM mono 16 bits à 48 kHz.
Android sélectionne le périphérique d’entrée ; il n’y a pas de sélection de chemin audio,
de contrôle du volume de la radio ni de garantie de compatibilité avec un adaptateur audio USB.
Le câble CAT ne transporte pas nécessairement l’audio. Si le matériel ne prend pas en charge
ce format, si l’ouverture échoue ou si l’entrée disparaît, une erreur s’affiche et la ressource
est libérée ; aucun audio n’est inventé. Testez d’abord avec un signal connu et vérifiez le niveau,
la saturation et le chemin audio.

En SSTV, l’image apparaît au fur et à mesure et la capture se termine seule avec la dernière
ligne ; elle attend jusqu’à 30 minutes. Si vous avez commencé tard, elle récupère à partir du
moment où l’écoute a commencé. Avec *SSTV : recevoir une image après l’autre jusqu’à l’arrêt*,
il n’y a pas de limite d’attente : chaque image terminée s’ajoute à la liste et la capture
continue jusqu’à ce que vous l’arrêtiez. La barre de niveau et la cascade (300-2700 Hz, avec des
repères à 1200, 1500 et 2300 Hz) indiquent si l’audio arrive, s’il est faible ou s’il sature.
Le mode peut être fixé. Morse se termine à **60 secondes**. L’audio n’est conservé qu’en mémoire ;
aucun WAV de ce qui est reçu n’est écrit ni envoyé sur le réseau.

Les images s’enregistrent dans la galerie ou en PNG comme dans l’écran des fichiers ; Morse
affiche le texte, les points/traits et un avertissement expérimental.

Pour envoyer, choisissez une image : elle s’affiche redressée selon son EXIF, recadrée au centre
et avec l’indicatif ; vous pouvez la tourner de 90 degrés et ajouter un texte. De là, elle est
lue par le haut-parleur, toujours après confirmation, ou le signal est enregistré en WAV mono
16 kHz sans rien émettre.

Vous pouvez aussi prendre la photo avec l’application appareil photo du téléphone (*Prendre
une photo à envoyer* ; elle demande l’autorisation de l’appareil photo, et la photo va dans
un fichier privé supprimé après lecture) ou partager une image depuis une autre application
avec *Envoyer en SSTV* : elle est seulement chargée et affichée, jamais envoyée toute seule.

Le texte facultatif (jusqu’à 120 caractères, sur plusieurs lignes) se place en haut, au
centre ou en bas, en trois tailles et en blanc, jaune, cyan ou noir, avec un contour
contrasté. S’il ne tient pas, il est réduit ; il ne cache jamais l’indicatif. *Voir l’image
avec ces réglages* la montre avant l’envoi. Le texte et la photo sont aussi dans les écrans
CAT Quansheng et CAT multi-radio. L’application retient le mode, le texte, la position, la
taille et la couleur, mais pas l’image. Non testé sur un téléphone réel.

Annuler et supprimer l’audio, quitter, verrouiller le téléphone, ouvrir une autre activité ou faire
pivoter l’écran arrête la capture dès que l’application perd le premier plan, libère le microphone
et supprime le résultat en attente. **La capture ne reprend pas** au retour. L’aperçu d’image
ne survit pas à la rotation. Il n’existe ni service ni enregistrement en arrière-plan, et recevoir
n’active jamais le PTT. Un résultat synthétique correct ne valide ni la réception RF réelle ni le
chemin du microphone d’un téléphone.

## Guide par module et radios CAT (1.1.0)

Résumé de chaque module de RadiCodex 1.1.0 : utilité, étapes de base et tableau des radios avec CAT par USB OTG. **Ne transmettez jamais sans antenne ou charge fictive** : aucune étape de ce guide ne l'exige et les tests de diagnostic ne font que recevoir.

### Radios et CAT par OTG

| Radio | Identifiant USB | Bauds | Comment activer le CAT |
| --- | --- | --- | --- |
| Quansheng UV-K5 avec BH Satellite | `0x36B7` | `38400` | Firmware v0.5.7 : en SAT RX appuyez sur F+8 (CAT distant) ; il agit sur le VFO et revient à votre fréquence. Ancien firmware : SAT RX et touche 8. |
| Yaesu FTX-1 | `0x10C4:0xEA70` | `38400` | Port Enhanced COM (CAT-1) avec le même CAT-1 RATE sur la radio ; firmware MAIN 1.08 ou ultérieur. |
| (tr)uSDX | `0x1A86:0x7523` | `115200` | Firmware 2.00t ou ultérieur ; avec un plus ancien l'app essaie `38400`. |
| QRP Labs QMX+ | `0x0483:0xA34C` | `38400` | Port COM USB virtuel ; la vitesse n'a pas d'importance. Sans antenne : ne transmettez pas avec elle. |

Les autres radios du menu CAT multi-radio (FT-817/818, FT-857/897, IC-705, QDX) sont décrites dans les tutoriels. Une radio qui ne répond pas n'est pas forcée : vérifiez le câble, le port et les bauds.

#### CAT multi-radio par Bluetooth

Dans **Connexion**, choisissez USB ou Bluetooth ; l’application s’en souvient. Le Bluetooth classique (port série SPP) est prévu pour l’IC-705 et le TH-D75 avec leur propre Bluetooth, et pour les FT-817/818/857/897 avec un adaptateur série Bluetooth.

- Associez d’abord la radio ou l’adaptateur dans les réglages du téléphone : l’application n’affiche que les appareils déjà associés. Sous Android 12 ou ultérieur, elle demande l’autorisation des appareils à proximité.
- La vitesse de l’adaptateur se règle sur l’adaptateur lui-même et doit correspondre à celle du CAT de la radio.
- **Annuler la connexion** interrompt une tentative trop longue.
- Si la liaison est perdue, l’application fait comme si l’USB était débranché : elle termine le suivi, ferme la connexion et le signale. Pour revenir, appuyez sur **Connecter**.
- **L’application n’émet pas par Bluetooth** : ni l’essai de PTT ni SSTV. Si la liaison tombait en TX, l’ordre de relâcher le PTT n’arriverait pas à la radio. Utilisez le PTT de la radio ou connectez par USB.

Non validé avec des radios ou adaptateurs Bluetooth réels.

### Modules : utilité et étapes

| Module | Utilité | Étapes |
| --- | --- | --- |
| Journal de trafic | Consigner les contacts General, POTA et SOTA avec ADIF et JSON. | Créez le journal, ajoutez des contacts, cherchez, importez l'ADIF avec aperçu ou exportez. |
| ARDF | Sessions de radiogoniométrie avec GPS, minuteur des renards, niveau en direct, triangulation et parcours. | Démarrez la session, synchronisez le minuteur, notez observations et relèvements, consultez les statistiques et exportez. |
| Morse | Texte vers Morse et audio WAV expérimental. | Saisissez points et traits ou importez un WAV et vérifiez le résultat. |
| SSTV | Images SSTV depuis un fichier, le micro ou CAT. | Recevez ou importez (le mode est reconnu seul ou fixé) et enregistrez ou partagez l'image ; pour l'émission utilisez votre indicatif et une charge fictive. |
| CAT Quansheng | Accord distant en réception de l'UV-K5. | Connectez par OTG, choisissez l'appareil, activez le CAT sur la radio (tableau), accordez et appuyez sur STOP à la fin. |
| CAT multi-radio | Contrôle des FTX-1, (tr)uSDX, QMX+ et autres radios. | Choisissez modèle, USB ou Bluetooth et bauds, connectez, lisez ou changez fréquence et mode ; PTT seulement par USB avec charge fictive confirmée et jamais avec la QMX+. |
| Modes numériques | FT8, FT4 et FT2 avec décodeur propre (OSD et décodage a priori). | Choisissez mode et bande, écoutez l'audio USB ou un WAV et vérifiez les décodages. |
| Récepteur en direct | Morse et SSTV avec le micro. | Accordez la permission, capturez et décodez ; surveillez le niveau. |
| Satellites | Passages SGP4 de 1 à 240 heures, Doppler et carte. | Mettez à jour les TLE, fixez votre position, filtrez par mode si vous voulez, choisissez un passage et suivez le Doppler. |
| Éditeur de canaux Quansheng | Lire, modifier, ajouter, copier et supprimer des canaux de l'UV-K5 (F4HWN v6, v7 et v8), avec modèles, CSV et sauvegardes ZIP. | Faites la sauvegarde complète, lisez, modifiez, écrivez et vérifiez la relecture. |
| Canaux DM-32UV | Copie complète et modification des canaux du DM-32UV avec firmware BricoHams (RadioFoundry). | Choisissez le câble, faites la copie complète, cherchez un canal, modifiez, écrivez et vérifiez la relecture. |
| RT-950 Pro en Bluetooth | Sauvegarde complète, canaux isolés, CSV, zones et APRS de la RT-950 Pro. | Lisez la sauvegarde complète, choisissez une zone, modifiez un canal ou importez un CSV dans des emplacements libres et confirmez ; l'app relit ce qu'elle a écrit. La sauvegarde peut être enregistrée dans un ZIP puis récupérée. |
| Ferrite Link | Canaux, contacts, horloge et APRS d'une RT-950 avec firmware Ferrite par Bluetooth LE. Affiche la batterie de la radio en pourcentage et en volts. | Appuyez sur Rechercher la radio, connectez, saisissez le PIN et regardez l'état : la batterie est actualisée chaque minute et un avis s'affiche si elle est faible. |
| OpenGD77 | Écran et horloge UTC d'une radio OpenGD77. | Connectez, choisissez l'appareil et utilisez Écran, Horloge ou Ping. |
| Diagnostic et Pont | Tester radios et modules sans émettre. | Appuyez sur Chercher puis Tester ou Tout tester. |
| Mises à jour | Mettre l'app à jour (build GitHub uniquement). | Cherchez, examinez et confirmez l'installation. |

Les TLE sont téléchargés depuis CelesTrak puis, en cas d'échec, depuis SatNOGS puis AMSAT ; vous pouvez aussi les importer hors ligne.

### Diagnostic et Pont

Depuis l'accueil ouvrez Pont USB / Diagnostic. Il détecte les radios branchées en OTG (Quansheng, FTX-1, (tr)uSDX et QMX+) et vérifie l'ouverture USB, l'identification, la lecture de fréquence, le réglage d'une fréquence de test en réception, sa relecture et la restauration de l'originale. Il n'émet pas et n'écrit pas les mémoires.

- Appuyez sur Rechercher les appareils USB puis Tester sur une radio, ou **Tout tester** pour toutes les radios et tous les modules.
- Sur la Quansheng le test des modules lit lien, canaux, calibration, slots, presets, ARDF et passages ; la radio doit être en SAT RX avec le CAT activé.
- Partagez ou enregistrez le rapport à la fin.
- Le pont TCP est optionnel : il relaie le CAT de la radio choisie vers un PC par le réseau local sans authentification. Activez-le seulement sur un réseau de confiance et coupez-le ensuite ; il ne fonctionne que écran ouvert.

### Position GPS

Dans Satellites, Obtenir la position du téléphone demande la permission de localisation, précise ou approximative. Il cherche jusqu'à 180 s avec GPS, réseau et fusionné, affiche les satellites vus et utilisés et affine la précision avant que vous vérifiiez et enregistriez. Avec la permission approximative la précision est de plusieurs km, suffisante pour les passages. Si aucune position n'arrive, sortez, vérifiez la localisation du téléphone, utilisez la dernière position enregistrée ou saisissez les coordonnées. La position reste sur le téléphone.

### GrapheneOS

L'application n'utilise aucun service Google et ne contient aucun code natif : elle n'a pas besoin de Google Play. Vérifié sur un émulateur Android 16 sans services Google, capteurs coupés et sans JIT dans la vue web ; pas encore essayé sur un Pixel sous GrapheneOS.

- **USB :** par défaut, GrapheneOS bloque les nouvelles connexions USB quand le téléphone est verrouillé. Déverrouillez-le, puis branchez le câble. Le réglage se trouve dans Paramètres > Sécurité > Protection contre les exploits > Port USB-C.
- **Capteurs :** sans l'autorisation Capteurs, la boussole ne donne aucune donnée ; Pointer, le rotor et l'ARDF ne peuvent pas orienter le téléphone.
- **Réseau :** sans l'autorisation Réseau, la station distante, les TLE et les mises à jour ne fonctionnent pas. CAT, canaux et SSTV continuent de fonctionner.
- **Position :** par défaut, seul le GPS est disponible et la première position peut prendre plus de temps. Vous pouvez aussi saisir le locator.
- **Fichiers :** l'application utilise le sélecteur du système et ne demande pas d'autorisation de stockage.

### Mises à jour (OTA)

Build GitHub uniquement ; le build F-Droid n'a pas de mise à jour intégrée. Accueil et Mises à jour cherche les nouvelles versions à la main ou chaque jour, par défaut sur les réseaux non facturés. Avant l'installateur Android on vérifie signature du manifeste, SHA-256, taille, paquet et certificat ; Android demande toujours votre confirmation et il n'y a pas d'installation silencieuse. Après la mise à jour l'app affiche les nouveautés et prévient aussi quand le firmware d'une radio connectée change.

## Compilation

Prérequis : JDK 17, Android SDK 35, Build Tools 35.0.0 et accès aux dépôts officiels
de dépendances lors de la première compilation. Aucun SDK, JDK, certificat ou clé debug
n’est inclus dans le dépôt.

```powershell
$env:JAVA_HOME = 'C:\ruta\jdk-17'
$env:ANDROID_HOME = 'C:\ruta\android-sdk'
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
```

Le wrapper utilise Gradle 9.9.4 avec SHA-256 officiel figé. AGP 9.5.3 et Kotlin
2.5.0 sont figés. L’application utilise les vues Android et SQLite de la
plateforme, sans Compose, Room ni backend : cela réduit les dépendances d’exécution
et permet de vérifier en priorité le stockage et les permissions réels.
Les bibliothèques d’exécution sont usb-serial-for-android 3.9.0 et ses
annotations AndroidX, Rhino 1.7.15 et satellite.js 6.0.1 intégré comme asset.
JUnit, Robolectric et AndroidX Test
sont réservés aux tests.
Leurs licences ne remplacent pas celles d’Android, Gradle ou du projet.

Sorties :

- `android/app/build/outputs/apk/debug/app-debug.apk`.
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- Rapports dans `android/app/build/reports/`.

Pour fournir un ensemble vérifié sous Windows, avec les mêmes prérequis :

```powershell
.\scripts\build-android.ps1 -OutputDirectory 'C:\ruta\entregas\Android-0.9.0-beta'
```

La destination doit être nouvelle. Le script exécute les tests/lint, vérifie les signatures
APK et inclut l’application, l’APK instrumentée, le guide, les licences, `build-info.json`
et `SHA256SUMS`. Le manifeste indique la révision, l’état dirty, les sources par
hachage, les capacités et les fonctions indisponibles. Il précise toujours qu’il s’agit
d’une signature debug et que les essais physiques restent à faire ; une compilation ne devient
pas pour autant une version stable.

Avec un téléphone/émulateur de test connecté et autorisé par ADB :

```powershell
.\android\gradlew.bat -p android :app:connectedDebugAndroidTest
```

Utilisez un appareil de test. Chaque test instrumenté de persistance redirige
`bricohams.db` vers une base privée `instrumentation-<UUID>.db` ;
il n’ouvre ni n’efface le journal de trafic réel et ne supprime que sa propre base.
L’APK de test n’est pas l’application à utiliser au quotidien.

## Validation effectuée et à faire

La validation historique initiale comprenait 84 tests sur l’hôte ; le résumé de cent tests
qui suit correspond à la base upstream 0.8.0 et ne certifie pas que cette intégration et ses
nouveaux tests aient été exécutés avec Java 8.

Cent tests sur l’hôte : sept sur les modèles/ADIF, quatre sur l’importation ADIF, trois sur
l’audio, douze sur le stockage/l’interface, huit sur le protocole CAT, deux sur l’écran CAT,
cinq sur le codec de canaux, cinq sur la mémoire/la sauvegarde/l’écriture Quansheng et huit sur
l’USB CDC/série simulé, quatre sur le cœur Robot36 (dont l’aller-retour de l’encodeur),
deux sur l’écran SSTV, quatre sur l’envoi SSTV par PTT CAT avec radio simulée,
quatre sur SGP4/TLE et le moteur partagé, quatre sur le suivi, deux sur l’écran des satellites,
trois sur la liste et le radar des passages, deux sur le téléchargement et le catalogue,
deux sur la carte, deux sur l’enregistrement des passages,
cinq sur la capture PCM, six sur l’écran microphone et six sur les statistiques ARDF.
Ils vérifient SQLite après fermeture/réouverture, mise à jour/suppression,
exportation JSON, coordonnées nulles/valides, démarrage des écrans,
enregistrement et recréation de l’activité, ordre UTC avec fractions et restauration
JSON idempotente avec rollback en cas de conflit/de données invalides. L’audio synthétique est comparé à
8/16/44.1/48 kHz et 5/15/30/45 ppm, y compris le silence et une tonalité incorrecte.
Il ne s’agit pas de mesures d’erreur sur des enregistrements réels.
ARDF vérifie 222.39016 m lors du franchissement de la ligne de changement de date à l’équateur
(tolérance de 0.01 m), l’ordre UTC, les moyennes par balise, l’isolation des sessions après
fermeture/réouverture de SQLite et l’affichage de l’historique.
Les interruptions, la précision, les positions acquises anciennes/futures/répétées,
les enregistrements simultanés et les ID dupliqués sont testés. Il ne s’agit pas de mesures GPS sur le terrain.
La capture vérifie exactement 2880000 échantillons pour la limite de 60 s,
l’arrêt manuel sans ajout de silence, l’annulation avant l’ouverture et pendant une lecture
bloquante, les erreurs explicites et la libération. L’écran vérifie l’autorisation sans démarrage
automatique, le décodage de Morse connu et Robot36 320x240 à partir d’une entrée simulée,
la reprise après échec, le minuteur et l’annulation à la sortie sans reprise.
Il ne s’agit pas de tests d’AudioRecord sur du matériel réel.

CAT vérifie le CRC avec un vecteur connu, les trames de toutes les longueurs,
le CRC `FFFF` des réponses upstream, l’identification, le bruit/délai d’attente, la séquence
et son dépassement, les bandes, l’annulation de SET et la distinction entre mise en file d’attente/application.
CDC vérifie les permissions, la sélection non ambiguë, la configuration, les écritures partielles,
la lecture d’un paquet en plusieurs appels, les erreurs et la fermeture.
Les adaptateurs série vérifient la sélection des contrôleurs par VID/PID,
le rejet des périphériques inconnus/à plusieurs ports, les paramètres 38400 8N1, la lecture fragmentée,
la propagation des erreurs sans répéter SET et la fermeture en cas d’échec de configuration.
Le test intégré parcourt l’écran, l’identification, SET RX et STOP avant
la fermeture au masquage de l’activité, à l’aide d’un appareil simulé.
Canaux : lecture des tonalités, de la puissance et des flags ; modification ne changeant que
les octets du canal ; aller-retour des 50 CTCSS et 104 DCS ; refus sans toucher à la copie.
Une radio F4HWN simulée vérifie la sauvegarde complète (CRC de la radio,
Main, étalonnage), le SHA-256 sur disque, l’ordre d’écriture web, la relecture et
les blocages en cas de paramètres, de radio modifiée, de v6.0, de CRC ou de bloc refusé.
L’audit ultérieur ajoute des contrôles des 512 secteurs CRC,
des métadonnées de réponse incorrectes, de la lecture physique sans identification ou avec
des plages dépassant un entier, ainsi que l’annulation de la sauvegarde/de l’écriture.
La session de l’éditeur est liée au premier plan et à sa génération : quitter,
déconnecter ou invalider la session empêche l’échange USB suivant et
abandonne les anciennes tâches qui n’ont pas encore commencé. Une commande déjà envoyée
peut avoir été appliquée ; l’annulation n’effectue pas de rollback et ne rend pas une écriture atomique.
Conservez la sauvegarde et répétez l’identification,
la lecture et la vérification avant toute nouvelle écriture. Les tests de l’écran
vérifient les erreurs sans USB et la suppression des copies de modification en quittant,
sans reprise automatique. Après une erreur, le transport est fermé et
une nouvelle connexion est nécessaire ; appuyer de nouveau sur Sauvegarder ne suffit pas.
Les résultats actuels, distincts de main
publié et des tests physiques, figurent dans la
[matrice de validation](VALIDACION-INTEGRAL-V3-ANDROID.md).
ADIF vérifie l’aller-retour, les étiquettes dans les commentaires, l’en-tête facultatif,
les heures à la minute, les champs non conservés, les enregistrements tronqués/invalides et l’ASCII.
SQLite vérifie les doublons et le rollback avec une véritable erreur d’insertion injectée,
la migration depuis une base version 1 avec sauvegarde préalable, une migration échouée qui
laisse la version 1 intacte, les contacts séparés par carnet, les clés étrangères et les
sauvegardes JSON version 1 et 2. Les carnets vérifient les références POTA/SOTA, BAND et les
champs d’activation en ADIF ; la saisie rapide vérifie l’UTC automatique, le RST par mode, la
fréquence conservée, le carnet après rotation et l’avertissement de doublon avec Ne pas
enregistrer et Enregistrer quand même. La règle des doublons est vérifiée par indicatif, bande,
mode, jour UTC et carnet.
L’interface teste la recherche après rotation et l’aperçu avec annulation/validation.
SSTV vérifie la géométrie 320x240, le début temporel, les niveaux de gris à
8/16/48 kHz et les barres RGB/CMY à 8 kHz : erreur maximale de 12 niveaux par canal
aux points intérieurs en gris et de 15 pour les points couleur testés.
Les VIS différents, parités incorrectes, silences, pertes de lignes
et fréquences/durées d’échantillonnage non prises en charge sont refusés. L’interface exporte un PNG,
qui est rouvert et vérifié en 320x240 ; aucune exportation n’est proposée après un échec.
Aucun taux d’erreur ni aucune qualité n’ont été mesurés sur des enregistrements réels.
SGP4 compare un TLE de test fixe avec le web : époque, azimut/élévation
(tolérance 0.00001 degré), distance (1 m), AOS/LOS (500 ms), maximum et
Doppler par pas de 10 Hz. La somme de contrôle, l’ancienneté, les bandes,
la fenêtre, le renouvellement sans changement de fréquence, l’annulation, les discontinuités
d’horloge, les réponses tardives/en attente et les erreurs USB sont vérifiés.
Le test combiné applique le Doppler calculé à une radio CAT simulée et rétablit la fréquence nominale avec STOP.
Le radar vérifie la projection polaire (nord, est, zénith et sous l’horizon),
l’interpolation d’azimut au passage du nord, la trajectoire échantillonnée face à SGP4
(0.5 degré entre échantillons) et les comptes à rebours des cartes.
Le moteur partagé vérifie deux observateurs dans un même contexte Rhino,
la position subsatellite (altitude et latitude de l’ISS) et que les passages coïncident
toujours avec le web après le pas adaptatif. Le téléchargement vérifie la coupe des noms
de CelesTrak, le filtrage de SatNOGS (vivant, actif, dans la bande, NORAD du catalogue),
un JSON abîmé, HTTPS uniquement et l’aller-retour des fichiers privés.
La carte vérifie la projection, l’empreinte de l’ISS (20.4 degrés d’arc à 420 km),
la coupure à l’antiméridien et le contour inclus.
L’enregistrement utilise une source PCM simulée : il s’arrête à LOS, décime 3:1, laisse un
en-tête WAV valide et trouve une image Robot36 insérée à 50 s dans un enregistrement
de 125 s ; les fenêtres et un WAV étranger sont aussi vérifiés.
L’interface télécharge un catalogue simulé, calcule les passages, ouvre le détail avec
radar et descentes SatNOGS, transmet le plan à CAT, refuse une descente hors bande,
affiche la carte, filtre et désélectionne des satellites, valide l’observateur et supprime
un enregistrement et ses PNG après confirmation. CAT refuse un passage expiré sans SET, en
fermant l’USB. Les tests n’ont rien téléchargé depuis les vrais serveurs et l’enregistrement
n’a pas été essayé avec un AudioRecord réel.

L’APK et l’APK instrumentée compilent. Lint se termine sans erreur ;
il conserve les avertissements concernant les versions plus récentes des dépendances de test,
la forme de l’icône originale, la typographie, les pluriels et les mots écrits sans accent. Ils ne sont ni supprimés ni considérés comme des défauts fonctionnels.

Aucun téléphone Android ni émulateur n’était connecté pendant cette validation.
Les tests instrumentés sont compilés, **mais n’ont pas été exécutés**.
L’installation, l’ergonomie et les autorisations sur téléphone, le GPS réel,
les chemins audio réels et toutes les fonctions signalées comme non implémentées restent à valider.