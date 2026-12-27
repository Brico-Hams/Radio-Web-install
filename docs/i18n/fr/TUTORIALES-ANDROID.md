# Tutoriels de RadiCodex by BricoHams

Guide pas à pas de l'APK unique RadiCodex by BricoHams (`org.bricohams.radicodex`, application native Kotlin). Chaque tutoriel indique l'objectif, ce qu'il faut, les étapes avec les textes exacts de l'écran, le résultat attendu et les erreurs habituelles. La portée technique complète et les limites figurent dans [RadiCodex by BricoHams](ANDROID.md). Les fonctions marquées comme expérimentales n'ont pas été validées avec une vraie radio : essayez-les d'abord avec une charge fictive ou en réception seule.

## Avant de commencer

### Installation et prérequis

**Objectif :** avoir l'APK installée et fonctionnelle.

**Il vous faut :** un téléphone sous Android 8.0 (API 26) ou plus récent. L'application n'a besoin ni de serveur ni de compte.

1. Téléchargez l'APK et vérifiez son SHA-256 publié (voir [RadiCodex by BricoHams](ANDROID.md)).
2. Ouvrez le fichier depuis le gestionnaire de fichiers ou le navigateur. Android demandera d'autoriser l'installation depuis cette application : acceptez uniquement pour cette étape.
3. L'APK n'est pas distribuée par Google Play. Les APK de débogage utilisent la clé debug ; l'APK de publication `RadiCodex-1.1.0.apk` n'est signée avec la clé de publication que si la release l'inclut (vérifiez son SHA-256).
4. Ouvrez RadiCodex. Vous verrez le bandeau « Données locales. Exportez vos données avant de désinstaller. »

**Résultat attendu :** l'écran principal avec des sections comme « Station », « Radio et CAT », « Satellites », « Modes numériques », « Canaux et modèles », « Carnet de trafic » et « Outils ».

**Erreurs courantes :**

- Android bloque l'installation : il manque l'autorisation d'installer depuis l'application qui ouvre l'APK.
- Désinstaller l'application supprime les données locales (SQLite privée) : utilisez d'abord « Exporter toutes les données en JSON ».

### Permissions et raisons de leur demande

RadiCodex ne collecte ni n'envoie aucune donnée. Voici les permissions du manifeste et leur usage :

| Permission | À quoi elle sert |
| --- | --- |
| Localisation (précise et approximative) | Une position ponctuelle pour les observations ARDF, la triangulation, le profil et « Obtenir la position du téléphone » dans Satellites. GPS continu seulement pendant l'enregistrement d'un parcours avec « Enregistrer le parcours » et l'onglet ARDF visible. Aucun suivi en arrière-plan |
| Microphone | Uniquement quand vous lancez une capture : « Démarrer la capture audio », l'enregistrement dans CAT, les modes numériques ou la voix de la station distante. L'accorder ne lance pas l'enregistrement |
| Internet et état du réseau | Téléchargement HTTPS des TLE (CelesTrak et, en cas d'échec, SatNOGS ou AMSAT) et des fréquences (SatNOGS), liaison Wi-Fi avec le rotor (192.168.4.1) et fonctions réseau que vous choisissez : mises à jour, station distante, chat APRS, Fox Hunt et pont TCP |
| Bluetooth (recherche et connexion) | Rotor AZ/EL, RT-950 Pro et Ferrite Link, entre autres appareils Bluetooth |
| Vibration | Avis du minuteur des renards avant chaque changement |
| USB hôte | Radios par câble OTG. Android demande l'autorisation pour chaque appareil et ne se connecte jamais seul au branchement |

Le microphone, le GPS, l'USB hôte, le BLE et la boussole ne sont pas obligatoires pour installer l'application : sans eux, seules les fonctions correspondantes sont désactivées.

### Choisir la langue

1. Sur l'écran principal, ouvrez « Langue de RadiCodex ».
2. Choisissez « Langue du système », Español, English (US), Français ou Deutsch.

**Résultat attendu :** la langue est enregistrée sur le téléphone et appliquée à tous les écrans. Les indicatifs, les noms de canaux et les fichiers de l'utilisateur ne sont pas traduits.

## Tutoriels

### 1. Carnet de trafic

**Objectif :** enregistrer des contacts, les rechercher et déplacer les données en sécurité.

**Il vous faut :** seulement le téléphone. Fonctionne hors ligne.

**Ajouter un contact**

1. Ouvrez l'onglet « Carnet ». Pour un carnet POTA ou SOTA, créez-le dans « Carnets de trafic » : renseignez « Nom du carnet », « Référence de parc ou sommet (vide pour Général) » (exemples EA-0123 et EA4/MD-001), « Mon indicatif de station » et appuyez sur « Créer un carnet ».
2. Saisissez « Indicatif » (3 à 20 caractères : lettres, chiffres et /).
3. Laissez « UTC ISO (vide = heure actuelle à l’enregistrement) » vide ou saisissez la date.
4. Renseignez « Fréquence MHz », le mode, « Report envoyé », « Report reçu » et « Notes ».
5. Appuyez sur « Enregistrer le nouveau contact ».

**Résultat attendu :** le contact est enregistré sur le téléphone ; l'indicatif et les notes sont effacés, la fréquence et le mode sont conservés. Si le même indicatif, la même bande et le même mode existent déjà, un avertissement propose « Ne pas enregistrer » ou « Enregistrer quand même ». Pour modifier, touchez le contact et utilisez « Enregistrer les modifications du contact », « Annuler la modification » ou « Supprimer ce contact » (avec confirmation).

**Rechercher**

1. Saisissez dans « Rechercher dans ce carnet : indicatif, notes, mode ou fréquence ».
2. Appuyez sur « Rechercher des contacts » ; pour tout revoir, « Afficher tous les contacts ».

Les 50 résultats les plus récents sont affichés ; les exports incluent tout le carnet.

**Importer un ADIF avec aperçu**

1. Appuyez sur « Importer ADIF dans ce carnet (aperçu) » et choisissez le fichier.
2. Vérifiez l'aperçu : il liste les « Champs NON conservés » et ignore les contacts identiques. Rien n'est enregistré avant votre acceptation.
3. Acceptez pour importer en une seule transaction.

Seul l'ADIF ASCII jusqu'à 16 MiB et 50000 contacts est accepté. Faites d'abord une sauvegarde JSON.

**Sauvegarde et restauration JSON**

1. Pour sauvegarder : « Exporter toutes les données en JSON » (écran principal) ou « Exporter le JSON complet (avec accents) » (carnet).
2. Pour restaurer : « Importer une sauvegarde JSON Bricohams », boîte « Importer une sauvegarde locale », « Choisir le JSON ». Rien n'est jamais écrasé : si un identifiant est en conflit, toute l'importation est annulée.

**Exporter pour LoTW**

1. Appuyez sur « Exporter ce carnet en ADIF (ASCII) ».
2. Signez et envoyez le fichier avec TQSL sur un ordinateur : cette APK n'envoie pas vers LoTW.

**Erreurs courantes :**

- Indicatif refusé : il doit contenir lettres, chiffres et /.
- Référence POTA ou SOTA au mauvais format (EA-0123, EA4/MD-001).
- ADIF avec UTF-8 ou caractères de contrôle : refusé ; conservez l'original.

### 2. ARDF et GPS

**Objectif :** noter des observations de balises avec la position du téléphone, suivre les tours des renards, mesurer le niveau et croiser des relèvements.

**Il vous faut :** l'autorisation de localisation et un ciel dégagé pour le GPS (facultatif : on peut enregistrer sans coordonnées).

1. Dans l'onglet « ARDF », saisissez « Nom de la nouvelle session » et appuyez sur « Créer une session ARDF » (ou « Sélectionner la session »).
2. Indiquez « Balise (1-10) » et « Notes d'observation ».
3. Appuyez sur « Obtenir une position GPS une fois (180 s) » et acceptez la boîte « Position pour l'ARDF ». Attendez la position.
4. Appuyez sur « Enregistrer une observation manuelle ».
5. Appuyez sur « Statistiques et observations de la session » pour vérifier et sur « Exporter sessions et contacts en JSON » pour sauvegarder.

**Résultat attendu :** l'observation est enregistrée avec la position du téléphone (pas celle de la balise) s'il y a une position récente ; sinon elle est enregistrée sans coordonnées. Chaque position ne sert qu'à une observation et les positions simulées sont écartées. Les statistiques additionnent des segments GPS de précision 50 m ou mieux, d'âge 30 s ou moins et d'écart 120 s ou moins ; ce n'est pas un parcours complet.

**Minuteur des renards**

1. Dans « Minuteur des renards », saisissez « Nombre de renards (1-10) » et « Secondes par renard (5-999) ».
2. Appuyez sur « Synchroniser : le renard 1 commence » juste quand le renard 1 commence à émettre. Vous verrez le renard à l'antenne et le temps qu'il lui reste.
3. Le téléphone vibre 10 s avant chaque changement (moins si le tour est court), sans son. La case de balise se remplit seule avec le renard à l'antenne si vous ne la saisissez pas à la main.
4. Appuyez sur « Arrêter le minuteur » à la fin.

**Niveau du signal en direct**

1. Dans l'écran CAT, connectez une fois, par USB ou Bluetooth, une radio qui donne un niveau : FTX-1, IC-705, FT-817/818/857/897, TH-D75 (barres de 0 à 5) ou QMX. Avec le (tr)uSDX, le QDX et les autres radios, saisissez le niveau à la main.
2. Appuyez sur « Lire le niveau de la radio ». Vous verrez le niveau, s'il monte ou descend, ainsi que le maximum et le minimum de la dernière minute. Ce n'est pas un indicateur étalonné.
3. « Utiliser le niveau de la radio » le copie dans l'observation de triangulation. « Arrêter la lecture » y met fin.

**Triangulation**

1. Saisissez « Nom de la chasse » et appuyez sur « Créer la chasse ».
2. Indiquez votre position avec « Utiliser le GPS du téléphone », à la main ou avec le locator.
3. Saisissez le relèvement vers le signal, ou utilisez « Boussole : viser et capturer le relèvement », et appuyez sur « Enregistrer l'observation ».
4. Recommencez depuis un autre endroit : il faut au moins 2 relèvements qui ne soient pas presque parallèles. Le dessin montre les observateurs, les relèvements et la position estimée, sans cartographie.
5. « Ouvrir l'estimation dans une carte » utilise l'application de cartes du téléphone.
6. Exportez avec « Exporter la chasse en CSV », « Exporter la chasse en JSON », « Exporter en GPX (observateurs et estimation) » ou « Exporter en KML (relèvements et estimation) ». Les fichiers contiennent des positions : vérifiez avec qui vous les partagez.

**Parcours à pied**

1. Avec une chasse ouverte, appuyez sur « Enregistrer le parcours » et accordez la localisation précise.
2. Gardez l'onglet ARDF visible : l'enregistrement se met en pause si vous masquez l'écran et se termine si vous changez d'onglet. Il n'enregistre jamais en arrière-plan.
3. Appuyez sur « Arrêter l'enregistrement ». Le parcours reste sur le téléphone et figure dans « Exporter en GPX (observateurs, estimation et parcours) ». « Supprimer le parcours » l'efface.

**Statistiques du Quansheng**

1. Connectez par USB un Quansheng avec le firmware BricoHams ARDF et appuyez sur « Lire les statistiques de la radio » dans « Statistiques ARDF du Quansheng ».
2. Appuyez sur « Enregistrer le CSV ». La radio perd ces données à l'extinction ; l'application n'y écrit rien.

**Erreurs courantes :**

- « Aucune position récente après 180 s » : cherchez un ciel dégagé ou activez le GPS.
- GPS désactivé ou sans autorisation : l'observation est enregistrée sans coordonnées.
- « Au moins 2 relèvements sont nécessaires. » : ajoutez une observation depuis un autre endroit.

### 3. CAT RX USB (F4HWN, expérimental)

**Objectif :** accorder la réception d'une Quansheng avec l'image Bricohams SAT RX v1 (base F4HWN v6+).

**Il vous faut :** un câble USB OTG de données (CDC ACM ou adaptateur monoport CH34x, CP210x, FTDI ou Prolific). Dans cet écran, le CAT passe uniquement par USB ; pour les radios avec Bluetooth, utilisez CAT multi-radio.

1. Sur la radio, activez SAT RX et appuyez sur F+8 (sur l'ancien firmware, la touche 8, `CAT READY RX`).
2. Dans l'application, ouvrez « CAT Quansheng UV-K5 » (écran « Radio USB / CAT ») et appuyez sur « Choisir le périphérique USB ».
3. Acceptez l'autorisation USB d'Android.
4. Appuyez sur « Interroger CAT RX » pour confirmer l'état.
5. Saisissez « Fréquence RX MHz (jusqu'à 5 décimales) » (pas de 10 Hz, VHF 136-174 ou UHF 400-470) et appuyez sur « Accorder RX (renouvelé jusqu'à STOP) ».
6. Pour terminer, « STOP : revenir à la RX nominale » puis « Déconnecter l'USB ».

**Résultat attendu :** l'application renouvelle l'accord toutes les 1,2 s ; si elle cesse de le faire, la radio revient à la RX nominale après 3 s. Les touches 4, 5 et 6 de la radio reviennent au mode manuel.

**Doppler d'un passage :** depuis Satellites, choisissez un passage, connectez le CAT et appuyez sur « Démarrer le Doppler du passage sélectionné » (seulement dans la fenêtre du passage) ; « Arrêter le suivi et déconnecter l'USB » y met fin.

**Erreurs courantes :**

- Aucun appareil : vérifiez l'adaptateur OTG, le câble et le firmware ; aucun appareil quelconque n'est jamais utilisé.
- Autorisation USB refusée ou expirée : choisissez de nouveau l'appareil.
- USB déconnecté : choisissez de nouveau l'appareil avant d'utiliser le CAT.

### 4. Éditeur de canaux Quansheng (Bêta)

**Objectif :** modifier, ajouter, copier et supprimer des canaux FM sur F4HWN v6, v7 et v8. Les autres versions sont refusées à la connexion.

**Il vous faut :** un câble USB OTG, un firmware Labs v6.1 ou plus récent (F4HWN v6.0 est en lecture seule) et 10 à 20 minutes pour la sauvegarde.

1. Ouvrez « Canaux Quansheng » et appuyez sur « 1. Choisir le périphérique USB et connecter ».
2. Appuyez sur « 2. Sauvegarde complète (Flash 2 Mio, 10-20 min) ». La sauvegarde est enregistrée et vérifiée dans le stockage privé de l'application avec SHA256SUMS. « Enregistrer une sauvegarde hors de l'application » crée un ZIP et « Récupérer une sauvegarde enregistrée » le récupère. Elle contient l'étalonnage de cette radio : gardez-la en privé et ne l'utilisez pas sur une autre.
3. Appuyez sur « 3. Lire les canaux de la radio ».
4. Appuyez sur « 4. Choisir un canal » et modifiez Nom (1-10 ASCII), RX (MHz), TX (MHz), tonalité RX et tonalité TX (OFF, CTCSS en Hz comme 88.5, ou DCS comme D023N / D023I), Puissance (USER, LOW1-LOW5, MID, HIGH), Bande étroite (12,5 kHz) et « Verrouiller la TX sur ce canal ».
5. Appuyez sur « 5. Appliquer les modifications à la copie locale ». Vous pouvez aussi, toujours dans la copie locale :
   - « Ajouter comme nouveau canal » ou « Copier le canal choisi » dans une mémoire libre (1-1024), ou « Supprimer le canal choisi ».
   - « Ajouter un modèle de pays » : les canaux vont dans des mémoires libres avec la TX verrouillée.
   - « Importer des canaux depuis un CSV » (format CHIRP) dans des mémoires libres et « Exporter les canaux en CSV » (sans la puissance).
   - « Restaurer des canaux d'une sauvegarde » pour choisir des canaux isolés d'une copie antérieure.
6. Appuyez sur « 6. Écrire dans la radio et relire » et confirmez la boîte « Écrire les canaux dans la radio ».
7. Redémarrez la radio à la fin.

**Résultat attendu :** « Écriture vérifiée par relecture ». L'écriture ne résiste pas à une coupure d'alimentation : ne débranchez pas et n'éteignez pas la radio.

**Erreurs courantes :**

- « Écriture bloquée » : la sauvegarde complète vérifiée de cette session manque.
- Une erreur de la radio, une déconnexion ou la sortie de l'écran invalide la session : reconnectez et refaites la sauvegarde. Le sélecteur de fichiers et un fichier non valide ne la ferment pas.
- Pas assez de mémoires libres : choisissez une autre première mémoire ou supprimez des canaux.
- RX et TX doivent être dans la même bande (136-174 ou 400-470 MHz).
- Vérifiez que fréquences, tonalités et puissance sont légales pour vous.

### 5. OpenGD77 par USB

**Objectif :** voir l'écran d'une radio OpenGD77 et mettre son horloge à l'heure UTC.

**Il vous faut :** une radio OpenGD77 et un câble OTG de données.

1. Ouvrez « OpenGD77 » et appuyez sur « Choisir le périphérique USB » ; acceptez l'autorisation.
2. L'application affiche le modèle, le firmware et « Fonctions USB » avec « Pris en charge » ou « Non pris en charge ».
3. Appuyez sur « Capturer l'écran » pour voir l'écran de la radio.
4. Appuyez sur « Synchroniser l'horloge UTC » et rouvrez le menu Satellite de la radio pour recalculer les passages.
5. Utilisez « Vérifier la liaison » pour tester la connexion et « Déconnecter l'USB » à la fin.

**Résultat attendu :** « Écran capturé. », « Horloge envoyée » ou « Liaison correcte. ». OpenGD77 n'a pas de CAT d'accord par USB : pas de fréquence, de mode, de canal, de PTT ni de Doppler depuis le téléphone, et la Flash n'est jamais écrite.

**Erreurs courantes :**

- « Aucune radio USB CDC connectée » : utilisez un câble OTG de données.
- Identification inconnue : l'application ne suppose aucun modèle.

### 6. CAT multi-radio

**Objectif :** contrôler fréquence, mode, mémoires, satellites et modes numériques d'une radio par USB.

**Il vous faut :** un câble USB OTG ou l'interface de la radio, ou le Bluetooth classique déjà associé (IC-705, TH-D75, ou FT-817/818/857/897 avec un adaptateur série Bluetooth ; l'application n'émet pas par Bluetooth). Modèles de la liste « Modèle de radio » : Yaesu FT-817/FT-817ND, FT-818ND, FT-857/FT-857D, FT-897/FT-897D (4800 bauds), Icom IC-705 (115200, adresse CI-V A4 par défaut), Yaesu FTX-1 (38400, firmware MAIN 1.08 ou plus récent, port Enhanced COM CAT-1), (tr)uSDX (115200 avec firmware 2.00t ou plus récent ; 38400 en repli), QRP Labs QMX / QMX+ (38400), QRP Labs QDX / QDX-M et Kenwood TH-D75 (port USB virtuel). Les essais physiques sont en attente : ces radios ne sont pas certifiées.

**Connecter et accorder**

1. Ouvrez « CAT multi-radio » (« Bricohams CAT multi-radio »).
2. Sous « Radio », choisissez « Modèle de radio » et, sous « Connexion », USB ou Bluetooth. En USB, vérifiez « Vitesse (bauds) » ; sur l'IC-705, vérifiez aussi « Adresse CI-V (hex) ». Appuyez sur « Choisir un appareil » puis « Connecter ».
3. Sous « Fréquence et mode », saisissez « Fréquence (MHz) » et appuyez sur « Régler VFO A » ou « Régler VFO B ».
4. Choisissez « Mode » (LSB, USB, CW, CW_R, AM, FM, FM_N, WFM, RTTY, RTTY_R, DATA_L, DATA_U, DATA_FM, DV) et appuyez sur « Régler le mode » ; « Lire » actualise la lecture.
5. « Test PTT 3 s » ouvre la boîte « Test PTT » : elle exige un indicatif, émet 3 s et nécessite une antenne adaptée ou une charge fictive.

**Mémoires**

1. Sous « Mémoires », indiquez « Du canal » et « Au canal » (maximum 100 par lecture ; limites IC-705 0..99, FTX-1 1..999, TH-D75 0..999) et appuyez sur « Lire les mémoires ».
2. L'IC-705, le FTX-1 et le TH-D75 permettent de lire les mémoires. Les autres non.
3. Toucher une ligne propose « Accorder » (appliqué au VFO A) et, sur le FTX-1 et le TH-D75, « Modifier ». Sur le TH-D75, seuls la fréquence RX et le nom de canaux déjà existants peuvent être changés.
4. Écriture des mémoires (FTX-1 uniquement) : « Nouveau canal » ou « Modifier » ouvre « Canal mémoire » avec Canal, Fréquence RX (MHz), Mode, « Nom (12 caractères max.) » et « Fréquence TX en split (MHz, vide = simplex) ». Appuyez sur « Enregistrer » ; si le canal contient déjà des données, il faut confirmer le remplacement. Avec « Nouveau canal », l'application cherche un canal vide dans la radio (vous pouvez l'arrêter avec « Arrêter ») et le vérifie avant d'écrire.

**Résultat attendu :** « Canal N enregistré et vérifié. » après relecture.

**Satellite et enregistrement en mémoire**

1. Depuis un passage dans Satellites, appuyez sur « Ouvrir dans CAT multi-radio », ou saisissez « Descendante (MHz) », « Montante (MHz, facultatif) » et « Pas Doppler (Hz) » (1 à 5000, 100 par défaut).
2. Appuyez sur « Démarrer le suivi » ; « Arrêter le suivi » y met fin. Avec une montante, le split est utilisé ; la famille FT-817 reprogramme la montante sur le VFO B au plus toutes les 5 s.
   - Au départ, le mode de descente et de montée est réglé sur les radios qui le permettent (famille FT-817, IC-705, FTX-1 et TH-D75). « Tonalité CTCSS montante (Hz, vide = ne pas changer) » n'est envoyée qu'à l'IC-705 et au FTX-1. L'application indique ce qu'elle ne peut pas régler pour que vous le fassiez à la main. À la fin, elle rétablit ce qu'elle a changé, si la radio permet de le lire.
   - Sur un transpondeur linéaire, « Se déplacer dans la bande passante (kHz en descente ; la montée est calculée) » change la descente pendant le suivi et calcule la montée.
3. FTX-1 uniquement : « Enregistrer le transpondeur en mémoire » ouvre l'éditeur avec la descendante, la montante et le nom du satellite (12 caractères maximum) dans un canal vide de la radio.

**Icom IC-705 : réglage de la radio et fonctions**

Réglage dans le mode Set de la radio (guide CI-V de l'IC-705, rév. 6, p. 2 « Preparing » : il faut fixer l'adresse, la vitesse de communication et la fonction transceive avant de la contrôler ; les noms des réglages « CI-V Transceive » et « CI-V USB Echo Back » figurent dans le tableau des commandes, p. 8) :

- Câble : USB vers le connecteur microUSB latéral. Avec le pilote Icom installé sur un PC, « IC-705 Serial Port A (CI-V) » et « IC-705 Serial Port B » apparaissent (p. 2) ; dans l'APK, choisissez le port qui répond au CAT (normalement le A, « port 0 »). Utilisez un câble court : le guide avertit qu'un câble long peut empêcher la reconnaissance (p. 2).
- Adresse CI-V : A4 par défaut (p. 2) ; si vous la changez sur la radio, saisissez la même dans « Adresse CI-V (hex) ».
- Vitesse : 115200 bauds par défaut dans l'APK ; elle doit correspondre à la vitesse CI-V de la radio (le guide ne fixe pas la valeur, p. 2).
- « CI-V USB Echo Back » : l'APK ignore l'écho et fonctionne sur ON comme sur OFF. « CI-V Transceive » : les trames que la radio envoie en tournant le cadran sont ignorées.
- À la connexion, l'APK lit l'identifiant de la radio (commande 19 00, p. 5) et l'affiche à côté de l'adresse.

Une fois la radio connectée, la carte « Indicateur et émission » apparaît (seulement sur les radios qui la prennent en charge : IC-705 et FTX-1 ; les commandes citées sont celles de l'IC-705) :

- Signal S : barre de 0 à 255 (0 = S0, 120 = S9, 241 = S9+60 dB ; p. 4, commande 15 02). Elle est actualisée à la connexion, en appuyant sur « Lire » et chaque seconde pendant un suivi de satellite.
- État d'émission : « État : réception » ou « État : émission » (p. 14, commande 1C 00). Lecture seule ; le PTT reste limité au « Test PTT 3 s » et au SSTV.
- Puissance de sortie : curseur de 0 à 255 affiché en % (p. 4, commande 14 0A, puissance de la bande sélectionnée). Elle est confirmée par relecture.
- « Mode DATA activé » (IC-705 uniquement) : active ou désactive DATA avec le filtre FIL1 (p. 22, commande 1A 06).

Satellite avec l'IC-705 : le guide ne décrit pas de mode satellite sur la radio, le split est donc utilisé (p. 3, commande 0F) : VFO A = descendante avec Doppler et VFO B = montante avec Doppler, écrite dans le VFO non sélectionné (p. 27, commande 25 01) sans bouger l'affichage. La montante n'est calculée et envoyée que si vous remplissez « Montante (MHz, facultatif) » ; l'APK n'active jamais l'émission d'elle-même. Les changements ne sont envoyés que lorsqu'ils dépassent le « Pas Doppler (Hz) ».

**Carte « Modes numériques »**

1. Choisissez « Mode numérique », « Bande et fréquence » et « Période ».
2. Appuyez sur « Accorder » : cela règle le VFO A sur la fréquence de dial et le mode données (DATA_U sur FT-817/818/857/897 et FTX-1 ; USB sur IC-705 et (tr)uSDX ; sur l'IC-705, activez DATA ON sur la radio).
3. La ligne d'horloge UTC indique le prochain créneau pair ou impair. Si « L’heure automatique est désactivée : le FT8 exige une horloge à ±1 s. » apparaît, activez l'heure automatique d'Android.
4. Pour utiliser un modem externe (FT8CN, JS8Call ou une autre appli), appuyez sur « Libérer le port pour une appli numérique » et choisissez la même radio dans cette appli.

Fréquences de dial standard proposées par l'application (MHz ; seules celles comprises dans la plage de la radio sont affichées ; ce sont des fréquences d'usage communautaire : vérifiez-les localement) :

| Mode | Périodes (s) | Fréquences de dial |
| --- | --- | --- |
| FT8 | 15 | 1.840, 3.573, 5.357, 7.074, 10.136, 14.074, 18.100, 21.074, 24.915, 28.074, 50.313, 144.174 |
| FT4 | 7.5 | 3.575, 7.0475, 10.140, 14.080, 18.104, 21.140, 24.919, 28.180, 50.318, 144.170 |
| JS8 | 15, 30, 10, 6 | 1.842, 3.578, 7.078, 10.130, 14.078, 18.104, 21.078, 24.922, 28.078, 50.318, 144.178 |
| WSPR | 120 | 0.136, 0.4742, 1.8366, 3.5686, 5.2872, 7.0386, 10.1387, 14.0956, 18.1046, 21.0946, 24.9246, 28.1246, 50.293, 144.489 |
| Q65 | 15, 30, 60, 120, 300 | 50.275, 144.116 |
| JT65 | 60 | 1.838, 3.570, 7.076, 10.138, 14.076, 18.102, 21.076, 24.917, 28.076, 50.310 |
| JT9 | 60 | 1.839, 3.572, 7.078, 10.140, 14.078, 18.104, 21.078, 24.919, 28.078 |
| FST4 | 60, 120, 300, 900, 1800 | 0.136, 0.4742 |
| FST4W | 120, 300, 900, 1800 | 0.136, 0.4742 |

Les modes numériques et les mémoires sont indiqués comme en attente de validation sur un vrai téléphone.

**Erreurs courantes :**

- « Cette radio ne permet pas de lire les mémoires » : cette radio ne prend pas en charge la lecture.
- Fréquence hors de la plage de la radio : le message indique la plage prise en charge.
- La connexion se ferme quand vous quittez l'écran ou débranchez l'USB : reconnectez.
- IC-705 : il expose deux ports série ; choisissez le bon (« port N »).

### 7. Satellites

**Objectif :** calculer des passages hors ligne (SGP4), les suivre sur la carte et le radar et recevoir avec Doppler.

**Il vous faut :** la position de l'observateur et, pour mettre à jour le catalogue, une connexion Internet. Ensuite, cela fonctionne hors ligne tant que les TLE ont 7 jours au plus.

1. Ouvrez « Satellites » (« Bricohams Satelites »). Si le catalogue manque ou a 24 h ou plus, il se met à jour seul (HTTPS avec CelesTrak et SatNOGS, ou AMSAT en cas d'échec ; votre position n'est pas envoyée). Pour le faire à la main, utilisez « Actualiser TLE et fréquences » ou « Importer un fichier TLE » dans l'onglet « Réglages », où l'on peut aussi désactiver la mise à jour automatique.
2. Dans « Réglages », indiquez latitude, longitude, hauteur (km, ellipsoïde WGS84) et élévation minimale (0-60), ou appuyez sur « Obtenir la position du téléphone », puis « Enregistrer et calculer les passages ». « Heures à calculer » accepte de 1 à 240 (24 par défaut) ; chaque satellite est calculé au plus jusqu'à 7 jours après la date de son TLE. « Afficher les heures des passages en UTC (sinon, à l’heure du téléphone) » change les heures de la liste.
3. Dans « Catalogue », choisissez avec « Rechercher par nom ou NORAD », « Tous », « Avec RX » ou « Aucun ». « Filtrer par mode » ne laisse que les satellites avec les modes cochés.
4. Dans « Passages », vous verrez les passages de la période choisie avec le compte à rebours d'AOS et de LOS ; s'il y en a beaucoup, utilisez « Afficher plus de passages ». Ouvrez un passage pour voir le radar polaire (vert AOS, rouge LOS, orange position actuelle) et la liste des descendantes (« Descente pour CAT RX », « Autre fréquence (MHz) »).
5. Dans « Carte », les satellites, l'empreinte et une trace de ±45 min apparaissent, actualisés toutes les 5 s ; touchez un satellite pour le sélectionner.
6. Pour recevoir : « Connecter CAT : Doppler, SSTV et enregistrement » (Quansheng, voir tutoriel 3) ou « Ouvrir dans CAT multi-radio » (tutoriel 6).
7. Pour enregistrer un passage : sur le CAT connecté, appuyez sur « Enregistrer le passage complet (WAV jusqu’à LOS) » puis « Arrêter l’enregistrement du passage » ; le WAV est en 16 kHz mono et s'arrête à LOS, après 2 h ou quand vous quittez l'écran.
8. Pour chercher du SSTV : dans « Réglages », ouvrez « Enregistrements de passages » et appuyez sur « SSTV » (il cherche des images dans les 15 modes SSTV, y compris les longues) ; il y a aussi « Exporter » et « Supprimer » avec confirmation.

**Résultat attendu :** des passages avec AOS, maximum et LOS. Sur la Quansheng, le Doppler corrige la réception ; la montante seulement si vous en saisissez une et si la radio a CAT RX v2 avec la TX armée. Le CAT multi-radio corrige aussi la montante.

**Erreurs courantes :**

- Aucun passage : l'observateur n'a pas été enregistré dans « Réglages ».
- TLE expirés (plus de 7 jours) : mettez le catalogue à jour.
- Après un échec de téléchargement, la mise à jour automatique attend 15 minutes.

Pour les bandes et une initiation à la réception, voir [Initiation à la réception des satellites](INICIACION-SATELITE.md).

#### Suivi en direct avec boussole

L'ouverture d'un passage (ou un appui sur la carte du compte à rebours du suivant) affiche « Suivi en direct » : compte à rebours vers l'AOS ou le LOS, nom, Az et El actuels, altitude et distance, rafraîchis chaque seconde tant que l'écran est visible.

1. Le radar polaire montre toute la trajectoire (AOS vert, LOS rouge), la position actuelle sous forme de point et des anneaux d'élévation à 0°, 30°, 60° et 90°.
2. Avec « Boussole », le radar tourne pour que le haut de l'écran soit la direction visée par le téléphone (cap en degrés près du repère fixe en haut) ; avec « Nord en haut », il reste fixe, le nord en haut. Sans boussole, seul « Nord en haut » est proposé.
3. Tenez le téléphone à plat, son haut vers l'antenne : « Visez ici » indique de combien de degrés tourner à gauche ou à droite et jusqu'à quelle élévation monter.
4. Si l'avis de boussole imprécise apparaît, bougez le téléphone en huit et éloignez-le des métaux.
5. Dessous, les émetteurs (mode, descente, montée, modulation et inversé) sont listés avec le Doppler en direct.

### 8. Rotor AZ/EL

**Objectif :** pointer un rotor sur le passage sélectionné.

**Il vous faut :** le rotor Bricohams en Wi-Fi (192.168.4.1) ou en « Bluetooth sécurisé » (PIN à 6 chiffres, BLE), le jeton de 24 à 128 caractères ASCII configuré par USB sur le rotor, et l'arrêt d'urgence physique à portée de main. Aucun essai avec un rotor physique.

1. Dans le détail d'un passage, appuyez sur « Rotor AZ/EL : préparer et suivre ce passage ».
2. Choisissez Wi-Fi ou Bluetooth, saisissez le jeton ou le PIN et appuyez sur « Connecter ».
3. Appuyez sur « Prise d'origine (fins de course) ».
4. Appuyez sur « Calibrer nord et niveau avec le téléphone » : téléphone à plat sur le boom, le haut vers les éléments, utilisez « Utiliser le cap de la boussole » ou saisissez « Azimut vrai de l'antenne (0-359,9°) », cochez « Je confirme que le mât est de niveau » et appuyez sur « Calibrer ».
5. Appuyez sur « Envoyer l'heure et la position du téléphone » (le firmware 0.3.0-prototype le prend en charge ; le firmware API 1 utilise l'heure GNSS).
6. Appuyez sur « Préparer le passage : charger le TLE et viser l'AOS » et lisez l'avertissement sur la coupure du câble.
7. Appuyez sur « Suivre automatiquement dès l'AOS » ; « Annuler le suivi automatique » l'arrête.

**Résultat attendu :** le rotor vise l'AOS et suit le passage avec l'écran maintenu allumé.

**Erreurs courantes :**

- 409 : un autre client contrôle le rotor.
- Liaison BLE perdue en mouvement : le rotor passe en défaut ; utilisez « Effacer le défaut (nouvelle prise d'origine) ».
- Le rotor s'arrête à la butée de câble, au-dessus de 89° ou si le satellite va plus vite que le moteur.
- « ARRÊTER les moteurs » interrompt le mouvement à tout moment. Les détails figurent dans le guide du rotor du dépôt (docs/ROTOR.md, en espagnol uniquement).
- Pour viser avec le téléphone, le détail du passage indique de combien tourner et incliner. Visez avec le bord supérieur ou levez-le comme un appareil photo. « Pointage de la parabole (QO-100 / géostationnaire) » fait de même pour un satellite fixe. Éloignez le téléphone des métaux et calibrez la boussole si demandé.

### 9. Réception audio en direct

**Objectif :** capturer l'audio avec le microphone et le décoder en Morse ou en SSTV, et envoyer une image SSTV par le haut-parleur.

**Il vous faut :** l'autorisation du microphone et l'audio de la radio diffusé près du microphone.

1. Ouvrez « Morse et SSTV en direct ».
2. Choisissez Morse ou SSTV. En Morse, la tonalité et la vitesse sont détectées automatiquement ; ne remplissez leurs champs que pour les fixer. En SSTV, « Mode SSTV à recevoir » est automatique ou celui que vous choisissez, et « SSTV : recevoir une image après l’autre jusqu’à l’arrêt » active la réception continue.
3. Appuyez sur « Démarrer la capture audio ». Si Android demande l'autorisation, accordez-la et appuyez de nouveau : l'autorisation ne lance pas l'enregistrement. La barre de niveau et la cascade montrent si l'audio arrive.
4. Appuyez sur « Arrêter et décoder » (ou « Annuler et supprimer l'audio »).

**Résultat attendu :** le texte ou l'image s'affichent pendant la réception. En SSTV, la capture attend jusqu'à 30 minutes et se termine seule avec l'image ; avec la réception continue, elle se poursuit jusqu'à ce que vous l'arrêtiez et les images s'ajoutent à une liste. En Morse, elle dure jusqu'à 60 s. L'audio reste uniquement en mémoire. Quitter l'écran annule la capture.

**Enregistrer et partager :** sous Android 10 ou plus récent, les images terminées s'enregistrent seules dans `Pictures/RadiCodex` si vous laissez cochée « Enregistrer automatiquement les images terminées dans la galerie (Pictures/RadiCodex) ». La galerie peut les envoyer vers un cloud : décochez la case si vous ne le voulez pas. « Partager l’image » envoie l'image et « Enregistrer l'image PNG » l'enregistre où vous voulez.

**Envoyer du SSTV avec le haut-parleur :** choisissez « Mode SSTV à envoyer » et appuyez sur « Choisir l’image à envoyer » ou « Prendre une photo à envoyer ». Vous pouvez utiliser « Tourner de 90° l’image à envoyer » et ajouter un texte court. Appuyez sur « Envoyer l'image par le haut-parleur », placez le haut-parleur du téléphone près du micro de la radio, appuyez sur son PTT puis sur « Lire ». L'indicatif du profil est obligatoire et s'imprime sur l'image. Si vous avez une RT-950 Pro sous Ferrite connectée en Bluetooth, « PTT de Ferrite » la fait émettre sur son emplacement actif et la relâche à la fin. « Enregistrer le signal en WAV » crée un fichier mono 16 kHz sans rien émettre.

**Batterie de la RT-950 sous Ferrite :** dans « Ferrite Link (RT-950) », appuyez sur « Rechercher la radio », connectez et saisissez le PIN. L'état montre la batterie de la radio en pourcentage et en volts, par exemple « Batterie de la radio : 80 % (7.90 V) ». Il est actualisé chaque minute et avertit avec « À charger : batterie faible. » si nécessaire.

**Erreurs courantes :**

- Si vous commencez alors qu'une image SSTV est déjà en cours, la suite est récupérée à partir de ce point.
- Pas d'autorisation du microphone : vous pouvez toujours utiliser les importateurs WAV.

### 10. Morse

**Objectif :** transformer un texte Morse ou un fichier WAV en texte.

1. Dans l'onglet « Morse », saisissez points et traits (espace entre les lettres, `/` entre les mots, `?` pour un code inconnu) et appuyez sur « Interpréter le texte Morse ».
2. Pour un fichier (expérimental) : appuyez sur « Importer et décoder un WAV Morse ». Laissez vides la tonalité (300-1200 Hz) et la vitesse (5-45 mots/minute) pour les détecter, ou saisissez des nombres entiers pour les fixer.

**Résultat attendu :** le texte décodé. Le WAV peut être en PCM 8, 16, 24 ou 32 bits ou float, mono ou stéréo, de 8 à 96 kHz, de 0,1 à 60 s et jusqu'à 8 MiB. En stéréo, le canal au signal le plus fort est utilisé. Un signal faible ou une manipulation irrégulière peuvent causer des erreurs : vérifiez le résultat.

**Erreurs courantes :**

- Tonalité ou vitesse hors plage ou non entières.
- Fichier FLAC, MP3 ou d'un autre format : en Morse, seul le WAV est accepté.

### 11. SSTV Robot36 (WAV, microphone et émission)

**Objectif :** décoder des images SSTV et, facultativement, en émettre une avec le PTT CAT (expérimental).

**Décoder un fichier audio**

1. Ouvrez « SSTV depuis un audio » et appuyez sur « Décoder un audio SSTV (WAV, FLAC, MP3) ».
2. Choisissez un WAV (PCM 8, 16, 24 ou 32 bits ou float, mono ou stéréo, 8000-96000 Hz), un FLAC ou un MP3, jusqu'à 310 s et 32 MiB (modes Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180, PD50/90/120/160/180/240/290). FLAC et MP3 dépendent des codecs du téléphone. Le mode est reconnu seul ou fixé à la main.
3. Sous Android 10 ou plus récent, l'image terminée s'enregistre seule dans `Pictures/RadiCodex`, sauf si vous décochez la case ; la galerie peut l'envoyer vers un cloud. « Partager l’image » l'envoie.
4. Sous Android 8 ou 9, ou avec la case décochée, appuyez sur « Enregistrer l'image PNG » avant de quitter ou de faire pivoter l'écran : sinon elle est perdue.

**Recevoir avec le microphone :** utilisez le tutoriel 9 avec SSTV, ou sur l'écran CAT RX « Enregistrer SSTV (CAT continue l'accord) » puis « Arrêter l'enregistrement et décoder ». Dans CAT, utilisez « Enregistrer l’image reçue (PNG) » : cet écran ne l'enregistre pas seul.

**Émettre avec le CAT TX et le PTT (expérimental, sans validation RF)**

1. Il vous faut une licence, une fréquence autorisée pour le SSTV et un câble audio du téléphone vers l'entrée microphone de la radio.
2. Sur la radio, en SAT RX, armez le PTT avec la touche 9 (`CAT TX ARMED`).
3. Sur l'écran CAT, saisissez « Indicatif (obligatoire) » : il est imprimé sur l'image.
4. Choisissez le mode dans « Mode SSTV (uniquement ceux qui tiennent dans la limite de 110 s) » (TX : Robot36/72, Martin M2, Scottie S2, PD50/90).
5. Appuyez sur « Envoyer SSTV par PTT CAT » et choisissez l'image, ou appuyez sur « Prendre une photo à envoyer », puis confirmez « Transmettre » dans la boîte « Transmettre SSTV ».
6. Pour arrêter : « Annuler / arrêter TX (relâche PTT) » ou n'importe quelle touche de la radio.

**Résultat attendu :** image envoyée, PTT relâché et confirmé par la radio ; l'application ne mesure pas la RF. CAT multi-radio propose aussi « Envoyer une image », « Arrêter TX », « Recevoir SSTV » et « Arrêter la réception ».

**Erreurs courantes :**

- Refus à cause du verrouillage TX, de la bande, de la batterie ou de la modulation de la radio.
- Sans armement par la touche 9 ou sans indicatif, rien n'est émis.
- Rien n'est émis pendant le suivi d'un passage.

### 12. Modes numériques intégrés

**Objectif :** recevoir et générer `FT8`, `FT4` et `FT2` avec le décodeur RadiCodex, sans autre application.

1. Ouvrez « FT8 et modes numériques » sur l'écran principal, ou appuyez sur « Décodeur et TX intégrés » dans la carte des modes numériques du CAT.
2. Choisissez le mode : `FT8` (créneau de 15 s), `FT4` (7,5 s) ou `FT2` (3,75 s, candidat). Vous verrez l'horloge UTC et le créneau.
3. Pour recevoir, appuyez sur « Écouter » (micro ou entrée audio USB d'Android) ou « Décoder un WAV ». La réception fonctionne dans les trois modes ; celle de `FT2` est celle du candidat historique.
4. Pour émettre, saisissez votre indicatif et un message qui le contient, puis appuyez sur « Enregistrer le WAV » ou « Émettre au prochain créneau ». L'application n'actionne pas le PTT : utilisez le PTT de l'opérateur ou le VOX. « Arrêter TX » coupe aussitôt.

**Résultat attendu :** la liste affiche UTC, SNR, DT, Hz et message ; l'émission est jouée une fois, 0,5 s après le début du créneau.

**Erreurs courantes :**

- Message non valide, sans indicatif, ou ton hors de 100-5000 Hz.
- Sans autorisation du micro, l'écoute est impossible.
- `FT2` est un candidat historique, validé uniquement face à un récepteur externe.

## Problèmes fréquents

- Aucun appareil USB n'apparaît : utilisez un câble OTG de données (pas seulement de charge) et vérifiez que la radio est dans le bon mode CAT.
- Android n'accorde pas l'autorisation USB : choisissez de nouveau l'appareil ; l'autorisation expire ou est propre à chaque appareil.
- L'application revient à la RX nominale : l'accord n'a pas été renouvelé à temps (3 s sans renouvellement).
- Aucun passage n'apparaît : enregistrez l'observateur et mettez à jour les TLE.
- J'ai perdu mes données après une réinstallation : désinstaller supprime la base locale ; exportez le JSON avant.
- L'italien n'apparaît pas dans l'application : elle ne propose que Español, English (US), Français et Deutsch ; le guide existe en italien.
- Aide de configuration générale : [Aide de configuration](AYUDA-CONFIGURACION.md). OpenGD77 : [Aide OpenGD77](AYUDA-OPENGD77.md).

## Sécurité à l'émission

- N'émettez qu'avec une licence, sur une fréquence qui vous est autorisée, avec une charge fictive ou une antenne adaptée et la puissance minimale pendant les essais.
- Un indicatif est obligatoire pour le SSTV par CAT et pour le test PTT ; il doit contenir lettres, chiffres et /.
- Limites du PTT : la radio coupe à 120 s et l'application limite l'audio à 110 s ; le « Test PTT 3 s » dure 3 s ; l'application renouvelle le PTT toutes les 400 ms et la radio le relâche après 1,5 s si l'application tombe en panne.
- N'importe quelle touche de la radio interrompt l'émission ; rien n'est émis pendant le suivi d'un passage.
- N'émettez pas vers des satellites inactifs ni dans des segments qui ne sont pas les vôtres ; le respect de la réglementation est votre responsabilité.
- Les fonctions d'émission sont expérimentales et n'ont pas de validation RF.

## Vidéo de démonstration

Vidéo montrant les écrans principaux (les tutoriels sont plus détaillés) : [bricohams-android-demo.mp4](../../media/bricohams-android-demo.mp4).

Chapitres, dans l'ordre des tutoriels :

1. Démarrage et langue.
2. Carnet de trafic.
3. ARDF et GPS.
4. Morse.
5. Satellites.
6. CAT multi-radio.
7. Radios par USB : CAT RX F4HWN, OpenGD77 et éditeur de canaux Quansheng.
8. Audio et SSTV Robot36.
9. Modes numériques FT8, FT4 et FT2.
