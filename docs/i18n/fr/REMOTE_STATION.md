# Station distante intégrée

Le développement original BricoHam Remote Station est incorporé sous
`remote-station/` dans **Bricohams Radio Workspace / RadiCodex**.
Le code propre, ses tests, ses documents et ses projets mobiles sont conservés intégralement,
sans caches, SDK locaux, secrets ni binaires de compilation.
La licence racine GPL-3.0-or-later et les mentions MIT du composant sont conservées ;
les licences des dépendances et des ressources tierces ne sont pas modifiées.

## Quand utiliser chaque implémentation distante

Le projet contient deux stations distantes indépendantes :

| Nom dans l'interface | Code | À utiliser quand |
| --- | --- | --- |
| **Station distante (hôte/agent Python)** | `remote-station/`, `station.html` | Vous avez besoin d'un hôte HTTPS coordinateur, d'agents Python headless et de clients web/Android/iOS. Le client Android se contente de se connecter. |
| **Remote shack (rigctld, desktop)** | `remote-agent.cjs`, `remote-station.cjs`, `remote-relay.cjs`, `remoto.html` (README : «Remote shack») | Vous voulez piloter une radio via Hamlib `rigctld` depuis l'application de bureau/Raspberry Pi, avec relais propre, audio Opus et le coupleur FTX-1. |

Elles ne partagent ni ports ni configuration (la seconde utilise `~/.radicodex/`). Les
catalogues de radios et l'analyse CAT FTX-1 sont dupliqués volontairement : ils n'ont
pas été unifiés car les formats diffèrent. Les protections TX (TX
désactivé par défaut, protection contre un ROS élevé, limites de temps
d'ATAS/accord, arrêt d'urgence et chiens de garde PTT) sont maintenues dans les deux.

## Intégration et limites

- La navigation web ne renvoie qu'une seule fois vers **Station distante (hôte/agent Python)**.
  Elle prépare une URL HTTPS validée
  et ouvre le client servi par l'hôte ; elle ne collecte ni n'envoie de jetons. L'entrée
  **Remote shack (rigctld, desktop)** n'apparaît que sur le bureau.
- RadiCodex Android inclut un écran HTTPS interne : sans ponts JavaScript
  natifs, accès aux fichiers ni contenu mixte. Il fige l'origine sélectionnée,
  rejette les certificats invalides et ne demande l'autorisation que pour le microphone.
  En passant en arrière-plan, il détruit la page/session, sans reconnexion automatique.
- Le client Android dédié et le projet iPhone/iPad restent dans
  `remote-station/apps/web-console/`, avec la marque, les couleurs, la typographie et les ressources
  officielles BricoHams. iOS nécessite un Mac/Xcode pour compiler et signer.
- L'hôte coordinateur et les agents headless s'exécutent séparément.
  L'[agent Android USB indépendant](../../../remote-station/docs/agente-android-usb.md)
  a son propre APK, une liaison WSS sortante et un CAT FTX-1 en lecture seule, avec
  sélection explicite et diagnostic ES/EN/FR/PT. Son acceptation OTG physique,
  l'audio, le PTT, le CW, les modes numériques et les accessoires restent en attente ; il n'est pas confondu
  avec le client et ces fonctions ne sont pas présentées comme implémentées.
  Le serveur Node local de firmware **n'est pas publié sur Internet** et
  n'est pas transformé en proxy distant. Aucune copie/codeplug ni aucun fournisseur n'est exposé.
- Les connecteurs USB, la mémoire, le firmware et les fonctions natives
  existants ne sont pas modifiés. Les profils CAT de station sont indépendants et opt-in.
- Les identifiants de protocole, les variables `BRICOHAM_*`, les paquets
  Python et les application IDs sont conservés pour éviter de casser la configuration/les clients existants.
  Les alias `bricohams-station-host` et `bricohams-station-agent` sont ajoutés.

## Compiler et exécuter

À la racine, avec Node 22 et Python 3.12 ou supérieur :

```powershell
npm ci
npm --prefix remote-station/apps/web-console ci
npm run build:station-branding
py -3.12 -m venv remote-station\.venv
remote-station\.venv\Scripts\python.exe -m pip install .\remote-station
npm run build:station
```

Les paquets d'hôte et d'agent sont générés dans `remote-station/dist/` (dossier local, ignoré par git : les artefacts ne sont pas versionnés).
Sous POSIX, utilisez `python3` et `remote-station/.venv/bin/python`.
Le [guide de déploiement sécurisé](../../../remote-station/docs/despliegue-seguro.md)
décrit TLS/CA/hostname, le mTLS optionnel et des secrets séparés par rôle/liaison.
L'[aide multilingue](../../../remote-station/docs/help/README.md) est intégrée
au client HTTPS et aux clients dédiés.

L'URL de connexion ne contient ni jetons, ni chemins, ni paramètres. Elle doit pointer vers
l'hôte HTTPS qui sert la console compilée, pas vers le port de l'agent.
Pour RadiCodex WebView, une chaîne de certificats de confiance pour
Android est exigée ; une erreur TLS n'est jamais ignorée. Le client dédié Capacitor exige
les origines exactes documentées sur l'hôte.

## Validation et sécurité RF

CAT, audio, PTT, rotors, puissance et ATU conservent leurs interlocks et états
documentés. Le PTT exige un opt-in et des limites indépendantes ; la perte du client
active le watchdog, ce qui ne garantit pas un arrêt physique. Vérifiez le RX sur la radio.
Aucune acceptation USB/RF/mobile ni compatibilité complète n'est déclarée du seul fait de disposer
d'un profil. Le CW distant actif, le WSJT-X actif, le scope natif FTX-1 et l'agent
Android headless OTG restent en attente ; ils ne sont pas simulés comme des fonctions réelles.
## Accessoires de station

La couche d’[accessoires de station](../../../remote-station/docs/accesorios-estacion.md) supervise
les coupleurs et amplificateurs externes dans l’atelier Node et dans l’agent Python
(`GET/POST /api/v1/accessories`). L’amplificateur démarre en STANDBY et y revient en cas de
déconnexion, ROS élevé, défaut, bail perdu, changement de bande ou arrêt d’urgence.
L’accord ne démarre que sur demande explicite, à 10 W ou moins et pour une durée limitée.
Les appareils sans source de protocole (par exemple PGXL) figurent comme `pendiente de fuente`.

## Diagnostic

Tous les composants disposent d'un journal technique minimisé et d'options d'envoi
avec consentement. Consultez [diagnostic et confidentialité](DIAGNOSTICS.md) pour le
contrat fermé, le récepteur HTTPS, les rôles, la rétention et les différences entre clients.

### Bibliothèque native Android partagée

`android/station-core` contient le journal minimisé et le validateur HTTPS auparavant
couplés à RadiCodex. Elle conserve le paquet Kotlin public pour ne pas altérer les appels
ni les écrans existants ; elle reçoit explicitement le composant/la version, valide les deux
par rapport au contrat et rejette les changements d'identité au sein d'une même application.
Les rapports stockés d'un autre composant ou d'une autre version ne sont pas ré-enveloppés comme les siens.
Le contrat généré est incorporé comme asset de la bibliothèque dans chaque APK consommateur.
L'envoi reste désactivé par défaut et les identifiants restent uniquement en mémoire.
Ce n'est pas encore un agent Android OTG exécutable : USB, service et liaison avec l'hôte
restent en attente. L'APK RadiCodex conserve son identité et son client HTTPS existant.
Les tests de la bibliothèque et de connexion/diagnostic RadiCodex passent, ainsi que les deux
lints et la compilation de l'APK. Les 53 ressources générées, la signature debug v2 et le contrat
JSON dans l'APK mis à jour sont vérifiés. La revue de sécurité limitée à cette extraction
ne trouve aucune vulnérabilité confirmée ; elle ne certifie pas le produit complet.

## Sources upstream et première vérification USB FTX-1

Des sources publiques GitLab et des liens vers Hamlib maintenu ont été examinés, sans accéder
au Patreon privé/payant ni exécuter de code téléchargé. Patreon n'a fourni aucun
contenu vérifiable ; la recherche GitLab est délimitée, pas un inventaire complet.
Les [bugs Yaesu](../../../remote-station/docs/hardware/yaesu-cat.md),
[risques Xiegu](../../../remote-station/docs/hardware/xiegu-candidates.md) et
[restrictions OpenGD77](../../../remote-station/docs/hardware/opengd77-usb.md)
documentent les preuves, licences, candidats et limites sans copier de code/tables.
FTX-1 exige désormais ID0840 avant et après les réglages de fréquence/mode/puissance ;
un modèle incorrect ou une identité perdue empêchent de confirmer le réglage, sans nouvel essai.
**230 tests Python** passent, ainsi que Ruff et la vérification des 53 ressources générées.

La [vérification USB réelle](../../../remote-station/docs/hardware/ftx1-spa1.md) a résolu
un pilote absent avec un paquet officiel signé et vérifié 15 requêtes via
l'interface Enhanced à 38400/8N1, sans setters ni TX. IF renvoie P10=3, non documenté
dans 2508-C : il est rejeté et le PTT reste bloqué lorsqu'il ne peut pas vérifier un
état sûr. Aucune acceptation RF, audio, reconnexion, firmware ni produit complet n'est déclarée.
Le wheel et le ZIPAPP mis à jour ont été vérifiés hors de l'arborescence source : ils rejettent un
ID d'un autre modèle sans setters et lisent ID0840 sur l'unité USB réelle. Le bundle
partagé reste identique dans le wheel et l'APK dédié ; les quatre SHA256 coïncident.
La revue de sécurité délimitée à la garde d'identité FTX-1 n'a trouvé aucune
vulnérabilité confirmée ; ce n'est pas une certification globale.

## Bureau opérationnel

Le client partagé web/Android/iPhone/iPad présente les contrôles de l'agent
avant les catalogues et les références de protocoles. Les liens CAT/PTT/rotor/puissance/
logbook font défiler la page ; ils n'émettent pas de commandes et ne modifient ni les permissions ni les sessions.
La carte du coordinateur n'autorise pas le TX et la démonstration reste identifiée.
Les composants conservent leurs keys, handlers et mécanismes de fermeture.

L'[étude comparative d'UX](../../RADIO_UX_RESEARCH.md) documente les sources publiques,
les décisions originales et les limites. Ce n'est ni une copie de produits commerciaux,
ni un classement d'utilisateurs, ni une acceptation visuelle/matérielle. Les contrôles principaux
ont un minimum de 44 px ; les vérifications tactiles et visuelles restent en attente.
Cette étape ne termine pas la refonte de tous les écrans natifs du Workspace.
Le portail organise radio/agent, hôte et opération en trois étapes, sans réseau ni
stockage d'identifiants. Dans RadiCodex, la configuration se replie pendant
la connexion sans recréer la WebView ; la déconnexion et l'état restent visibles.
Lors de la déconnexion ou du passage en arrière-plan, la configuration revient, sans reconnexion.

## Vérification de cette intégration

- Cible Node : **483 tests réussis**, y compris installateurs, traductions,
  contrats de diagnostic, origine locale et livraison HTTPS réelle.
- Hôte/agent Python : **212 tests réussis** et Ruff sans erreurs.
- Client partagé : **61 tests réussis**, lint et compilation TypeScript/Vite.
- RadiCodex : six tests ciblés de connexion/diagnostic, compilation de l'APK et lint.
- Client Android dédié : APK compilé et lint ; projets Android/iOS
  synchronisés avec le même client compilé.
- Les deux APK sont **debug**, avec signature APK v2 vérifiée : pas de signature de production.
- Wheel installé hors de l'arborescence source : module de diagnostic, CLI et console
  empaquetée vérifiés. ZIPAPP headless exécuté avec `--help`.
- Revue de sécurité limitée au diagnostic : aucune vulnérabilité
  confirmée. Ce n'est pas une certification du reste du produit.
- Validation visuelle avec le navigateur intégré bloquée par un timeout CDP.
  Le comportement du panneau Workspace est vérifié par des tests DOM,
  sans leur attribuer de vérification visuelle.

Incrément CAT ultérieur : FTX-1 intègre des lectures KS/KP/KR/BI confrontées au
manuel primaire, sans keying ni écriture de mémoires. 23 tests Python ciblés
et dix tests client sur la connexion, la navigation et les profils régénérés passent ;
Ruff, lint/build et la vérification des 53 ressources générées sont corrects.
Le wheel et le ZIPAPP exécutent les décodeurs empaquetés ; bundle partagé identique
dans le wheel, l'APK et les assets Android/iOS, vérifié par SHA256.

Les paquets se trouvent dans `remote-station/dist/` : sous-répertoires `agent/`
et `host/`, plus les deux APK debug. `SHA256SUMS` permet de vérifier l'intégrité.
L'acceptation physique USB/RF, les tests sur appareils mobiles, la compilation/signature
iOS et les fonctions expressément en attente ne sont pas couvertes par ces résultats.

## Extension Yaesu, OpenGD77 et nouveaux candidats

- Sept Yaesu du catalogue ont des requêtes CW documentées en lecture seule.
  FT-710, FT-991A, FTDX10, FTDX101D/MP et FTDX3000 intègrent des réglages opt-in de
  fréquence, mode et consigne de puissance par modèle. ID correct, RX, coupleur
  non occupé, limite locale, déduplication et relecture sont vérifiés sans activer le TX.
  FTDX101MP admet jusqu'à 200 W de consigne ; les six autres n'héritent pas de cette limite.
  FT-991A et FTDX3000 n'inventent pas MD1 : mode secondaire null et contrôle désactivé.
  [Manuels, pages et restrictions](../../../remote-station/docs/hardware/yaesu-cat.md).
- 13 profils expérimentaux d'
  [identification OpenGD77 USB CPS](../../../remote-station/docs/hardware/opengd77-usb.md)
  sont intégrés à l'agent headless et à la console partagée. INFO uniquement, sans entrer dans/sortir de
  CPS, écrire en mémoire, transmettre ni déduire de CAT RF. Les firmwares/modèles
  inconnus sont rejetés ; les anciennes builds sans R9 ne sont pas présentées comme compatibles.
  La programmation/l'écran local d'origine du Workspace est conservé.
- [Xiegu et Lab599 étudiés](../../../remote-station/docs/hardware/xiegu-candidates.md)
  sont ajoutés comme candidats sans transport : les adresses, le framing et les détails
  de réponse en attente ne sont pas devinés à partir d'Icom, Kenwood ou Hamlib.
  Le catalogue contient 68 candidats, pas 68 radios certifiées.
- [FlexRadio SmartSDR](../../../remote-station/docs/FLEX-SMARTSDR-API.md) : client
  `smartsdr_protocol.py` / `smartsdr-core.cjs` (découverte, session TCP 4992,
  indicateurs VITA-49, TX protégé et désactivé par défaut). Panadapter et
  cascade VITA-49 : source en attente.
- Vérification finale : **223 tests Python**, **66 du client** et **44 Node
  ciblés** réussis ; Ruff, lint et build corrects. Un abandon transitoire
  WinError 10053 d'un test de rotor a été répété isolément et la suite complète
  suivante a réussi, sans modifier le contrôleur ni les limites HTTP.
- Le ZIPAPP et le wheel mis à jour ont été exécutés hors de l'arborescence source ; les deux APK
  debug vérifient la signature v2. SHA256SUMS coïncide avec les quatre paquets. Le bundle
  actuel coïncide octet par octet entre le wheel, l'APK dédié et les assets Android/iOS.
  RadiCodex conserve son APK : il charge l'interface actuelle depuis l'hôte HTTPS,
  sans incorporer de nouveau moteur CAT dans la WebView.
- La publication reste bloquée : HTTPS ne dispose pas d'identifiants et SSH rejette
  l'authentification publickey. La clé officielle de github.com a été vérifiée dans un fichier
  isolé, sans modifier les profils SSH ni désactiver la vérification de l'hôte.

Ces incréments ne terminent ni le CW actif, ni le WSJT-X actif/broker CAT, ni l'agent Android
USB OTG indépendant, ni la signature iOS/production, ni l'acceptation physique multiplateforme.

## Langues des contrôles opérationnels

Fréquence/mode et puissance/coupleur utilisent le sélecteur ES/EN/FR/PT du client
partagé, y compris les erreurs et avertissements de sécurité. Changer de langue conserve
les lectures, les valeurs modifiées, les limites et les permissions ; cela ne remonte pas les contrôles ni n'émet
de requêtes CAT. Les références techniques liées conservent leur langue d'origine.

Vérification : **72 tests du client**, lint et TypeScript/Vite corrects ;
six nouveaux cas vérifient les changements de langue avec SUB sans mode et la limite
200 W du FTDX101MP, sans altérer les restrictions. Wheel réinstallé hors de l'arborescence
source et APK dédié recompilé avec lint et signature debug v2 vérifiés.
Le bundle coïncide par SHA256 dans le wheel, l'APK et les assets Android/iOS ; SHA256SUMS
est mis à jour pour les deux paquets concernés. ZIPAPP et l'APK RadiCodex ne changent pas.
Aucune compilation iOS, acceptation physique ni signature de production n'est attribuée.

## Commandes WSJT-X limitées

L'agent et l'hôte intègrent un POST authentifié pour Replay et Halt Tx,
exclusivement avec `--enable-wsjtx-safe-commands` local. La console partagée
web/Android/iPhone/iPad propose les deux actions en ES/EN/FR/PT. Il n'y a ni démarrage TX,
ni Reply, Free Text ou Configure ; le broker CAT et l'opération numérique complète
restent en attente. Consultez [activation et limites UDP](../../../remote-station/docs/agente-cat-wsjtx.md).

Les [dispositifs de station](../../../remote-station/docs/dispositivos-estacion.md)
(relais Digital Loggers et Waveshare Modbus, rotors DCU-1/Rotor-EZ/RT-21)
se pilotent avec confirmation, sans commuter radio/ampli en émission,
et l'arrêt reste toujours permis. Chemins de signal et matériel sans protocole public : "pendiente de fuente".

La première origine loopback Heartbeat/Status est figée jusqu'au redémarrage de
l'agent. Une origine différente, une instance expirée/fermée, des champs non
admis et des IDs répétés sont rejetés ; Replay est limité à une requête par seconde.
Cela n'authentifie pas le processus WSJT-X. La livraison déclare toujours
`sent_unconfirmed` et ne confirme pas un arrêt RF ; l'UI exige une nouvelle requête
après une erreur, sans nouvel essai. Maintenez les protections physiques et vérifiez le RX.

Vérification : **228 tests Python** et **74 du client** réussis,
y compris un POST via deux liaisons TLS validées, CORS et le rejet d'une réponse
prétendant confirmer un arrêt RF. Ruff, lint, TypeScript/Vite et 53 ressources
générées corrects. Un timeout de diagnostic Workspace lors de l'exécution
concurrente a été répété isolément puis dans la suite complète avec deux
workers ; les deux ont réussi sans modifier ce test ni ses limites.

Wheel et ZIPAPP exécutés hors de l'arborescence source ; APK dédié avec build,
lint et signature debug v2 corrects. Bundle identique dans les assets wheel/APK/Android/iOS
et SHA256SUMS mis à jour. Revue de sécurité limitée à cet incrément
et à ses helpers d'authentification/TLS : aucune vulnérabilité confirmée.
Elle ne certifie ni tout le produit, ni WSJT-X en exécution réelle, ni le matériel.

## Réglages de menu à distance

Le modèle partagé (`radio-settings.cjs`, `data/radio-settings-catalog.json`) liste, par radio,
chaque réglage avec id, type, plage, commande de lecture/écriture et source. L'agent Node expose
`GET /api/settings`, `GET /api/settings/value?id=` et `POST /api/settings` ; seul le FTX-1 a
une carte de menu EX sourcée (`ftx1-menu.js`). Chaque écriture exige le rôle opérateur, lit la valeur
actuelle comme sauvegarde, valide la plage, écrit, relit et compare, et restaure la sauvegarde en cas d'écart.
Elle est refusée pendant l'émission, une seule écriture à la fois, limitée en fréquence et journalisée.
Calibration, reset, région/limites TX, vitesse/stop bits/timeout CAT et ports USB ne sont jamais écrits.
Ce qui n'a pas de source apparaît comme « pendiente de fuente » en lecture seule ; les radios à codeplug
seul renvoient à l'éditeur de bureau. N'émettez jamais sans charge ou antenne adaptée.

### Écriture de tous les menus et déverrouillages par le titulaire

Tous les menus pris en charge peuvent être écrits. Si le manuel donne une plage, elle est vérifiée ;
sinon la valeur doit avoir la même forme que celle de la radio (même longueur, chiffres là où il y
avait des chiffres, sans `;` ni `\`). Toute écriture sans plage est marquée « non vérifiée sur cette
radio » : sauvegarde, écriture, relecture et restauration en cas d'écart. Sur Elecraft
(K3/K3S/KX3/KX2) la radio ne vérifie pas la plage de `MP` : l'agent n'admet que 000-255 et n'écrit
jamais si le menu est ouvert sur la radio.

Les réglages à risque restent fermés, par groupe : `tx-region` (limites et bandes TX), `tx-safety`
(TOT, PTT, linéaire, transverter, tonalités de test), `link-serial` (vitesse et ports CAT/USB/IP),
`auto-off` (extinction automatique), `calibration-reset` (étalonnage, reset, options), `power`
(puissance) et `keying` (manipulation, VOX, break-in, coupleur). Seul le titulaire de la station les
ouvre, en éditant son `remote-agent.json` local, par exemple `"menuUnlocks": ["link-serial"]` ; aucune
API ne le modifie. Un groupe déverrouillé est traité comme TX : il exige l'autorisation d'émission et
l'écriture garde sauvegarde et restauration. Les limites TX de l'agent (plages, inhibition, TX-52,
urgence) ne changent pas avec `menuUnlocks`.

Les Icom IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100,
IC-9700 et IC-R8600 ont une carte de menu `1A 05` dans `data/icom-civ-menus/`, tirée de la table des
commandes CI-V de chaque manuel (`scripts/build-icom-civ-menus.cjs` ; les manuels restent en local). Les
lignes à valeur de plusieurs champs restent en lecture seule. Elles sont verrouillées par les mêmes groupes
et en plus : retard TX (protège l'amplificateur), CI-V/transceive/écho (`link-serial`), émission
automatique GPS/données DV et envoi de mémoires (`keying`), et tout réglage avec une option « TX Limit »
(`tx-region`). L'IC-7200 n'a pas de table.

**Gestionnaire CI-V (USB).** Pour écrire ces menus, l'agent v2 place un gestionnaire CI-V devant Hamlib : il
ouvre le port COM (DTR et RTS bas sauf `dtr_state`/`rts_state=ON`) et Hamlib passe par
`rigctld -r 127.0.0.1:<port>`. Une seule file, une commande à la fois ; la fin de TX passe devant tout, et
un début de TX de Hamlib attend au plus 1 s la fin d'une écriture de menu (sinon l'écriture est abandonnée
sans restauration à l'aveugle et journalisée). Avant d'écrire, la radio doit répondre à `1C 00` qu'elle est
en RX ; la valeur est relue puis restaurée si elle diffère. Seules les trames `1A 05` de la carte partent.
Utilisé pour les Icom en USB avec carte, PTT par CAT (pas `ptt_type=RTS/DTR`) et le module `serialport`
installé ; sinon le démarrage ne change pas, les menus restent en lecture seule et le journal donne la raison
(`ptt-line`, `no-serialport`, `no-map`...). `civaddr=0x..` dans `setConf` change l'adresse CI-V. Ce que
fait Hamlib (fréquence, mode, PTT) compte comme validé ; les écritures `1A 05` restent « non vérifiées sur
radio réelle » jusqu'à un essai en présence du titulaire :
`RADICODEX_HIL_ICOM=COMn RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs`
(lit 3 réglages, en change un puis le remet ; n'émet jamais). Les installeurs incluent `serialport` (Windows, macOS et Linux ; il n'existe pas pour FreeBSD, où Hamlib ouvre toujours le port).

L'agent Python (`remote-station/bricoham_station_agent/menu_settings.py`) expose le même modèle pour le
FTX-1 via `POST /api/v1/radio-settings` (`menu_list`, `menu_read`, `menu_write`) ; l'écriture exige
`menu_write_enabled: true` dans `--radio-settings-config` (désactivé par défaut) et le panneau React l'affiche.
Les éléments « MAX POWER », REGION/LIMITES TX, CALIBRATION, reset, CAT, USB/TUN-LIN, AUTO POWER OFF et
TX timer sont en lecture seule ; une réponse `?;` signifie « non disponible », pas une valeur. Les
réponses réelles du banc (`EX0104133;`, `EX030503100;`, `EX050109;` -> `?;`) sont des fixtures de test.
IC-705 : l'application Android (écran Radio, CI-V USB, bouton « Réglages de la radio (CI-V) ») lit et modifie les
réglages `1A 05 <sub>` du guide CI-V de l'IC-705 rév. 6 (pp. imprimées 2 et 5-8 ; le guide est local et jamais
versionné) avec la même écriture sûre (`RigSettings.kt`, table vérifiée contre `data/radio-settings-catalog.json`).
Temporisateur TX, verrouillage PTT, démarrage PTT du coupleur, sorties SEND/manipulation, puissance TX maximale,
bip de bord de bande, arrêt automatique, éléments de liaison CI-V/USB et REF adjust sont en lecture seule ; les
éléments composites 0001 et 0046 sont pendiente de fuente. Les agents Node et Python listent le modèle de
l'IC-705 en lecture seule faute de route CI-V brute sourcée. Les consoles web d'Android réutilisent l'onglet
Réglages de l'agent Node.
## Exploitation distante étendue

L'agent Node (`remote-agent.cjs` + `remote-ops.cjs`) ajoute des invités avec leur propre jeton
et des permissions par radio (bandes et puissance maximale appliquées dans l'agent), un journal TX avec
export CSV, l'extinction à distance uniquement là où elle est sourcée (FTX-1 `PS0`, avec confirmation),
l'écoute publique optionnelle (désactivée par défaut), des notifications de mise à jour signées
(sans installation sans consentement) et une PWA installable. Ne jamais émettre sans charge ou antenne adaptée.

## Langues sans interrompre les contrôles actifs

PTT, rotor, audio RX et le panneau CAT/WSJT-X partagent ES/EN/FR/PT, y compris les
avertissements de sécurité et les erreurs locales de trame. Les callbacks d'arrêt et
de renouvellement conservent leur identité lors du changement de langue ; le lease n'est pas redémarré,
START/MOVE/STOP n'est pas envoyé et le graphe audio n'est pas recréé pour ce changement.
Les réponses techniques de l'agent et les erreurs externes conservent leur format/langue.

**89 tests du client**, lint et TypeScript/Vite corrects. Les nouveaux cas
vérifient PTT/rotor actifs avec renouvellement et arrêt ultérieur, l'absence de
nouvelles commandes lors du changement de langue, la conservation d'AudioContext/nœud/requête,
des erreurs de trame traduisibles sans rouvrir l'audio et la sélection CAT conservée.
Le microphone TX préparé conserve aussi son instance et sa session lors du changement de
langue ; perdre le focus le ferme toujours et demande le RX.
La vérification initiale a détecté une traduction visuelle différée dans le helper ; la traduction
et le rendu ont été séparés et le callback rendu stable avant de valider la suite complète.
Wheel réinstallé hors de l'arborescence source et APK dédié recompilé avec lint
et signature debug v2 vérifiés. Le même bundle apparaît dans wheel/APK/Android/iOS
et SHA256SUMS coïncide avec les quatre paquets. ZIPAPP et l'APK RadiCodex ne changent pas.
Aucune acceptation physique/mobile ni compilation/signature iOS n'est attribuée.

## SDRangel dans la station

Branche le récepteur SDR sur l'ordinateur de la station, connecte-toi au panneau avec le PIN et ouvre **Réglages → SDRangel : récepteur et spectre**. Choisis la radio et appuie sur **Installer et activer SDRangel**. Il reconnaît RTL-SDR, HackRF, Airspy et Airspy HF+. Un SDRplay nécessite d'abord l'API de sdrplay.com.

| Système | Ce que fait l'agent | Fenêtre |
|---|---|---|
| Windows | Télécharge la version officielle 8.4.0 (424 Mo), vérifie son empreinte SHA-256, l'installe et ajoute le pilote WinUSB du récepteur | Oui |
| Ubuntu 22.04, 24.04 et 26.04 avec bureau (PC) ; Ubuntu 26.04 (ARM 64 bits) | Télécharge le paquet officiel 8.4.0, vérifie son empreinte, l'installe et donne accès au récepteur | Oui |
| Debian testing, Kali et autres avec `sdrangel` dans leur dépôt | Installe le paquet du système et donne accès au récepteur | Non |
| macOS 15 ou ultérieur avec processeur Apple | Télécharge l'application officielle 8.4.0 (542 Mo), vérifie son empreinte et la copie dans les applications de ton utilisateur. Aucun pilote n'est nécessaire | Oui |
| Autres Linux, Raspberry Pi OS stable, FreeBSD et Mac Intel | N'installe rien. Installe SDRangel toi-même et appuie sur le bouton : l'agent l'ouvre et le configure | Selon le paquet |

Windows et Linux demandent une fois l'autorisation d'administrateur sur l'écran de l'ordinateur. Un Linux sans écran ne peut pas l'afficher : installe `sdrangel` depuis son terminal, puis appuie sur le bouton. Le paquet `radicodex-station` donne déjà accès aux récepteurs ; débranche le récepteur et rebranche-le après l'installation.

Ensuite, SDRangel s'ouvre et se ferme avec la station. L'agent ouvre le récepteur, suit la fréquence de la radio et affiche le spectre dans la console des opérateurs. L'API et le spectre de SDRangel n'écoutent que sur `127.0.0.1`.

SDRangel et FoxSDR ne peuvent pas utiliser le même récepteur en même temps. L'agent n'ouvre que des récepteurs : ce que tu émets depuis la fenêtre de SDRangel échappe aux limites de la station. Ne connecte pas le récepteur sans protection à l'antenne d'émission.

### Le récepteur comme une radio de plus

Dans **Radios**, appuie sur **Ajouter le récepteur SDR**, redémarre l'agent et donne l'autorisation aux opérateurs dans **Opérateurs**. Choisis ensuite `rtl-sdr` dans **Réglages → SDRangel** et active-le ; si SDRangel était déjà activé pour une autre radio, désactive-le d'abord. Les opérateurs changent la fréquence et le mode (LSB, USB, CW, AM, FM et FM de radiodiffusion) et écoutent le récepteur depuis la console. Il ne fait que recevoir : l'agent refuse toute tentative d'émission avec lui.

SDRangel a besoin d'une sortie audio sur l'ordinateur. L'agent ne choisit jamais la carte son d'une radio, pour que ce son ne parte pas à l'antenne, ni aucune carte USB, car elle pourrait appartenir à une radio ; s'il n'y en a pas d'autre, le récepteur fonctionne sans son. Pour ne pas l'entendre sur l'ordinateur, baisse SDRangel dans le mélangeur de volume.

## Accès à FoxSDR

### FoxSDR géré par l'agent RadiCodex

Sous Windows, connecte-toi au panneau avec le PIN, ouvre **Réglages → FoxSDR**, choisis la radio, accepte la licence et appuie sur **Installer et activer FoxSDR**. L'agent télécharge la version officielle, vérifie son empreinte SHA-256, l'installe pour ton utilisateur, active sa page web uniquement sur `127.0.0.1` et la démarre. Ensuite, FoxSDR s'ouvre et se ferme avec la station. FoxSDR est gratuit uniquement pour un usage non commercial et nécessite un récepteur SDR, connecté au PC ou par le réseau.

Sous Linux, ou si tu préfères le faire à la main, installe l'exécutable officiel de FoxSDR et ouvre FoxSDR une fois avec le compte de l'agent. Dans **EXTEND → Web access**, active HTTP sur `127.0.0.1` et choisis son port. Ferme FoxSDR et enregistre l'exécutable depuis le dossier de RadiCodex :

```sh
node remote-foxsdr.cjs "<directorio-configuración-agente>" "<ruta-ejecutable-foxsdr>" 8080 "<id-radio>"
```

Remplace le port par celui sélectionné dans FoxSDR. L'installateur d'intégration enregistre `foxsdr-service.json` dans la configuration de l'agent. Au prochain démarrage, l'agent central lance FoxSDR si la radio appartient à la station et arrête son processus à la fermeture. La console web du réseau local et Desktop interrogent le récepteur dans **Réglages → FoxSDR** via leur session RadiCodex. Le panneau actuel affiche l'état, la fréquence, le mode et le signal.

Ce mode exige une session graphique pour l'exécutable de FoxSDR. Sous Windows, lance l'agent depuis la session de l'utilisateur. Sous Linux, la session qui exécute l'agent doit avoir accès au serveur graphique et au SDR. Le module enregistre un exécutable installé séparément. [Distributions officielles de FoxSDR](https://github.com/wonderingStars/foxsdr/releases).

### Héberger l'agent RadiCodex dans FoxSDR

Le [module natif RadiCodex](../../../integrations/foxsdr/README.md) se charge dans FoxSDR et ajoute son propre panneau. L'agent central est démarré et arrêté depuis FoxSDR. L'agent conserve son processus Node séparé, relié au module par un tube de contrôle qui demande l'arrêt lorsque FoxSDR le décharge.

### Panneau natif de réception

1. Sur l'ordinateur de l'agent central multi-opérateur, lance FoxSDR et active **EXTEND → Web access** sur `127.0.0.1`. Utilise un port dédié.
2. Définis `RADICODEX_FOXSDR_PORT` avec ce port et `RADICODEX_FOXSDR_RADIO` avec l'identifiant de la radio qui doit autoriser la lecture. Redémarre l'agent avec ces variables dans son environnement.
3. Dans Desktop ou dans le client web de l'agent sur le réseau local, appaire la station et ouvre cette radio. Dans **Réglages → FoxSDR → Interroger FoxSDR**, l'état, la fréquence, le mode et le niveau s'affichent. L'agent interroge le point d'accès local et le client conserve le transport authentifié de RadiCodex. L'autorisation d'écoute est requise pour la radio assignée.

Le panneau utilise le contrat `GET /api/status` de FoxSDR et affiche la télémétrie de réception. L'audio, le spectre, l'accord et le packaging de l'exécutable FoxSDR restent hors de cette implémentation. [Code source du point d'accès](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

Dans FoxSDR, active **EXTEND → Web access** et copie l'URL affichée. Colle-la dans **FoxSDR** dans le panneau de l'agent ou du client de bureau. Les deux acceptent HTTP pour un service en loopback sur le PC où la page est ouverte, ou HTTPS pour accéder depuis un autre ordinateur. FoxSDR conserve sa propre session et présente ses commandes, son audio et son spectre dans un autre onglet. [Manuel de FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/MANUAL.md).

Dans OpenWebRX+, configure `foxsdrUrl` dans le plugin RadiCodex pour afficher le même accès HTTPS. OpenWebRX+ conserve sa propre source SDR. Partager l'I/Q, synchroniser l'accord et appliquer les autorisations RadiCodex aux actions internes de FoxSDR exigent une intégration supplémentaire.

### Exigences pour intégrer FoxSDR

L'interface web de FoxSDR publie `X-Frame-Options: DENY` et `frame-ancestors 'none'` dans son document principal. Ces en-têtes empêchent de monter l'interface d'origine dans un panneau de l'agent, du bureau ou d'OpenWebRX+. FoxSDR utilise en outre un cookie de session `SameSite=Strict` ; un panneau hébergé sur un autre site doit donc vérifier la connexion en plus du chargement du document. [Serveur web de FoxSDR, révision consultée](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

| Composant | Conception de l'intégration embarquée |
| --- | --- |
| Agent RadiCodex | Exécuter FoxSDR sur l'ordinateur qui possède le SDR. Servir son interface sur une origine HTTPS dédiée. Pour l'intégrer, utiliser une compilation de FoxSDR avec une liste explicite d'origines parentes et n'autoriser que cette origine dans le `frame-src` de l'agent. |
| RadiCodex Desktop | Utiliser une vue native isolée, avec FoxSDR comme document principal de cette vue et sa propre session. Le client actuel sert son interface dans le navigateur local ; cette option exige donc un conteneur de bureau. Il peut aussi consommer le FoxSDR hébergé par l'agent depuis macOS. L'amont documente des compilations de FoxSDR pour Windows et Linux. |
| OpenWebRX+ | Monter un module du récepteur qui charge le panneau de FoxSDR lorsque les deux services sont sur le même site HTTPS, avec des origines distinctes, et que FoxSDR autorise expressément l'origine d'OpenWebRX+. Tester l'accès avec le cookie réel. Le module d'interface et la source I/Q d'OpenWebRX+ sont des composants distincts. |

Pour accepter le panneau intégré, il faut tester la connexion et la déconnexion dans le panneau, l'audio après interaction de l'utilisateur, les autorisations d'accord, la reconnexion et le blocage lorsque le panneau est chargé depuis une origine étrangère. Pour le bureau, il faut vérifier ces parcours avec l'application packagée sous Windows, Linux et macOS. [Compilation de FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/BUILDING.md).

Pour Hermes‑Lite 2 avec carte N2ADR, le [guide du coupleur LDG AT-1000 Pro II](../../../remote-station/docs/hardware/network-radio-protocols.md#acoplador-ldg-at-1000-pro-ii-con-hl2-io-board) décrit le câblage, le pont Thetis proposé et la validation de l'accord à distance.

## (tr)uSDX : audio par le même câble USB

La (tr)uSDX n'a pas de carte son, mais depuis le firmware 2.00t elle peut envoyer et recevoir l'audio par son port CAT. **Testé avec une vraie (tr)uSDX et une charge fictive : contrôle, son reçu, une tonalité de 12,6 secondes et l'arrêt. Restent à tester un vrai signal avec antenne, la voix et un FT8 décodé par une autre station.**

1. Dans le panneau, ajoutez la radio « DL2MAN (tr)uSDX » en USB, à 115200 bauds.
2. Dans « Entrée audio RX de l’agent » apparaît `cat:usb`. Laissez-le : il sert à la réception et à l'émission.
3. Enregistrez et redémarrez l'agent. ffmpeg est nécessaire, comme avec toute autre radio.

- **Un seul propriétaire du port.** L'agent ouvre le port COM avec DTR et RTS bas, et Hamlib passe par lui. N'ouvrez pas un autre programme sur ce port en même temps.
- **Haut-parleur.** Tant que quelqu'un écoute par la station, le haut-parleur de la radio est muet. Il revient ensuite.
- **Modes.** La voix, FT8 et FT4 sortent avec la radio en USB ou LSB ; elle n'a pas de mode DATA. La qualité est de 8 bits.
- **Fin d'émission.** L'agent répète l'ordre de réception jusqu'à ce que le son de la radio revienne, car elle ne l'envoie qu'en réception, même si le câble est débranché puis rebranché. **Si le câble se détache pendant l'émission, la radio peut continuer à émettre : éteignez-la.** Son CAT ne documente aucune limite de temps.
- **Pas de mesure de ROS.** La radio ne la donne pas par CAT : l'agent ne peut donc pas couper en cas de ROS élevé. Testez avec une charge fictive ou une antenne déjà accordée.
- **S'il n'y a pas d'audio**, regardez le journal : `no-serialport` (le module `serialport` manque), `baud` (la vitesse n'est pas 115200) ou `ptt-line` (le PTT est sur RTS ou DTR).

Les idées de cette section viennent de [truSDX-Linux](https://github.com/miltonics/truSDX-Linux) (MIT, SQ3SWF, PE1NNZ et contributeurs) et de la [documentation de DL2MAN](https://dl2man.de/5-trusdx-details/).

## QMX et QMX+ : panneau propre, tonalités et CW

Une partie de ce code vient de [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG, GPL-3.0). La lecture est vérifiée sur un vrai QMX avec le firmware 1_04_010 (fréquence, mode, S-mètre, écran, horloge et menus) ; **le FT8 et le FT4 ont aussi été émis avec cette radio (jusqu'à 3,7 W sur 14,200 MHz, sur charge fictive) ; la voix et la CW ne sont testées qu'avec une radio simulée**.

- **Mode et mesures.** L'agent lit sur la radio elle-même le mode, le S-mètre, la puissance, le ROS, le volume et le gain RF, car Hamlib ne les donne pas pour cette radio. La protection ROS fonctionne désormais avec le QMX.
- **Panneau du QMX** (onglet Radio) : l'écran de la radio, la CW qu'elle décode, l'atténuation de l'AGC, la protection ROS, le RIT, la position GPS et l'horloge. « Appliquer le RIT » et « Mettre l'horloge à l'heure UTC » demandent le contrôle. La protection ROS est seulement affichée : elle s'enlève sur la radio, après vérification de l'antenne.
- **CW.** Le texte passe par le manipulateur de la radio (`KS` et `KY`), radio en CW. Cela marche avec le réglage « KY TS480 » activé ou non : l'agent le détecte et utilise le bon format. La CW à distance est désactivée par défaut : dans **Transmisión**, cochez **Permitir CW remota** (Autoriser la CW à distance) et cliquez sur **Activar TX**.
- **FT8 et WSPR sans câble audio.** En mode DATA, le QMX produit les tonalités par CAT. Le FT4 a besoin d'une sortie audio, car ses tonalités sont trop courtes ; la carte son du QMX ne doit pas être coupée et doit être à 100 % sur le PC, car sous 80 % la radio ne donne aucune puissance (un « E » clignote à l'écran). Le preflight passe lui-même en CW ou en DATA pour chaque essai et revient au mode précédent à la fin. Le QMX n'indique pas la puissance réglée, la station compte donc la puissance nominale : la limite du preflight et celle de l'opérateur doivent être égales ou supérieures.
- **Coupure de sécurité.** En émission, l'agent active le délai CAT de la radio : si le PC ou l'USB ne répond plus, le QMX repasse seul en réception après 5 secondes. Il faut le firmware 1_02_006 ou plus récent.
- **Voix par USB.** Dans le menu de la radio, **SSB → Input** doit être sur **Auto** ou **USB**. Avec « Ext. mic », la radio émet le micro et ignore le son du PC.
- **Blocage ROS.** Si le QMX mesure un ROS supérieur à sa limite, il se bloque et ne donne plus de puissance. Tant que cela dure, la station n'émet pas et l'indique. Vérifie l'antenne ou la charge et lève le blocage sur la radio : éteins-la et rallume-la, ou entre dans son menu puis sors-en.

Avec toutes les radios :

- **WSPR** (onglet Numériques) : saisissez indicatif, locator de 4 caractères et puissance en dBm, par exemple `EA5XXX IM98 37`. Chaque appui émet une seule fois, environ 110 secondes d'affilée. Il n'y a pas de balise automatique. La validation FT8 du preflight s'applique.
- **Décodeur CW** (onglet CW) : lit dans le navigateur la CW de l'audio reçu.
- **Copie des réglages** (onglet Radio) : enregistre dans un fichier les réglages modifiables et les restaure ensuite. Avant d'écrire, elle montre les changements et demande confirmation. La puissance et les réglages de mots de passe ou de Wi-Fi ne sont pas inclus.

<!-- remote-parity:start -->
## Parité des fonctions distantes par radio

La matrice `data/remote-feature-parity.json` liste chaque radio du catalogue distant et chaque profil Android face aux fonctions de base. Une fonction marquée ✔ ou ◐ cite des fichiers source existants ; ✖ signifie « pendiente de fuente » (sans source) et les consoles l'affichent désactivée avec son motif. Le logiciel n'émet jamais sans action explicite de l'opérateur, avec limite de durée, arrêt d'urgence et coupure sur ROS élevé ; n'émettez jamais sans charge adaptée ou antenne.

✔ disponible · ◐ partiel · ✖ pendiente de fuente (sans source) · – non applicable

| Radio | Liaison | Fréq./mode | VFO/split | PTT | S-mètre | Mesures TX | Tune | Audio RX | Audio TX | Cascade | Rotor | Boîte/ampli | Réglages |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Icom IC-705 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7100 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7200 | usb | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300MK2 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7410 | usb | ✔ | ◐ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7600 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7610 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7700 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7760 | usb/lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7800 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7850 / IC-7851 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-905 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9100 | usb | ✔ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9700 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-R8600 | usb/lan | ✔ | ◐ | – | ✔ | – | – | ✔ | – | ✔ | ✔ | – | ✔ |
| FlexRadio FLEX-6400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6700 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-590S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-590SG | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-890S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-990S | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
| Kenwood TH-D74A / TH-D74E | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
| Kenwood TH-D75 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-710 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-991A | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX10 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101D | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101MP | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX3000 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-891 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-991 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-950 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-2000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX1200 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX5000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX9000 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTX-1 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-817 / FT-817ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-818ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-857 / FT-857D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K3S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft KX3 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft KX2 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K4 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QMX / QMX+ | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QCX / QDX | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| DL2MAN (tr)uSDX | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Hermes Lite 2 Hermes Lite 2 | lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G90 / G90S | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6100 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6200 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X5105 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G106 / G106C | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| `android-opengd77` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950-ferrite` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rts10` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-d878` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-dm32uv` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-kiss-tnc` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
<!-- remote-parity:end -->

## Mesures normalisées et contrôle d'accord

`remote-meters.cjs` + `data/remote-meter-model.json` sont le modèle unique de mesures
(S, PO, ROS, ALC, COMP, ID, VDD) pour le shack Node, la console React (`meterModel.ts`),
Android (`MeterModel.kt`) et Python (`ftx1_cat.py`). Les échelles FTX-1 sont citées du manuel CAT 2508-C
(RM/SM) et de bg7nzl-ftx1ctl ; ce sont des estimations non calibrées. PO n'est mis à l'échelle qu'avec la tête de terrain
(`PC1`) ; avec le SPA-1 (`PC2`) il reste « pendiente de fuente ». La température n'a pas de source.

L'accord (AC interne 20 s, ATAS 45 s) utilise une machine à états : demande de l'opérateur, confirmation par relecture,
attente plafonnée, ROS final et TX0 vérifié par relecture. Le résultat (succès/échec/délai/non vérifié) s'affiche
dans la console. Sur ATAS, si la radio n'a pas indiqué que le coupleur travaillait (`evidence(false)`) et que le ROS n'est pas élevé, le résultat est `unverified` (raison `no-tune-evidence`, texte « Accord non vérifié »), jamais un succès. Si TX0 n'est pas confirmé
par relecture, le résultat devient un échec (`tx-stuck`). `bricoham_remote_station/tune_check.py` est
le miroir Python de `TuneCheck` ; aujourd'hui seul son test (`test_tune_check.py`) l'exerce. Il est refusé si la puissance configurée dépasse 10 W (`TUNE_POWER_MAX_W`) : l'opérateur
doit la baisser ; elle n'est jamais baissée automatiquement. Le G TUNE d'Hamlib est aussi plafonné.
Ne transmettez jamais sans charge adaptée ni antenne connectée.
Les tests de cette extension n'ont pas été exécutés dans cet environnement.

## Sécurité TX du Remote shack (Node)

Couche documentée dans [ARCHITECTURE.md](ARCHITECTURE.md#station-distante-et-sécurité-tx) et
[MAPA-TECNICO-PROYECTO.md](../../MAPA-TECNICO-PROYECTO.md#mapa-de-módulos-diagrama-de-dependencias).
Le logiciel n'émet jamais de lui-même ; PTT off est prioritaire sur toute autre action.

- **TX désactivée par défaut** (`txEnabled`) : l'agent refuse le PTT, l'accord et la CW (HTTP 403,
  `tx-disabled`) avant de les envoyer à la radio. Elle ne s'active que sur l'ordinateur de la station, avec
  `"txEnabled": true` dans `remote-agent.json` ou avec `--allow-tx` ; aucun client ne peut la modifier. Couper le PTT
  est toujours permis. Sur une installation existante, la TX reste désactivée jusqu'à ce que le propriétaire l'active.
  Cela n'affecte ni le PTT ni le VOX de la radio elle-même. L'agent Python est indépendant et a ses propres réglages.
- **Hors bande** (`remote-txsafety.cjs`, `txRanges` dans `~/.radicodex/remote-agent.json`, une liste de
  `{ startHz, endHz }`) : le spectre occupé (`occupiedSpan`, largeur de la radio ou une largeur par défaut selon
  le mode) doit rester dans une plage. Sans plages configurées, il n'agit pas (`not-configured`). Une fréquence ou un
  mode inconnus refusent une nouvelle mise en TX (HTTP 409, `tx-range-unknown`/`tx-out-of-band`) ; sortir de la
  bande coupe une émission de l'agent. Pendant un accord, le mode annoncé par la radio n'est pas évalué.
  L'agent Python a son équivalent dans `bricoham_station_agent/txsafety.py` (`tx_ranges`, utilisé par `ptt.py`).
- **TX orphelin** : `OrphanWatch` relâche une émission de l'agent sans titulaire du lease après deux
  observations consécutives, en plus du heartbeat (1 s) et des limites de TX et d'accord.
- **VOX** (`remote-vox.js`) : armé uniquement par une action explicite dans la session, utilise le même chemin de
  PTT, heartbeat et lease que le bouton et se désarme en cas de refus, coupure, perte de contrôle ou de liaison, verrou ou
  page masquée. Il n'est pas enregistré. Seuil et délai bornés (0,02-0,5 et 250-2000 ms).
- **Processeur de voix** (`remote-speech-proc.js`, `txProcessing.ts` dans la console React) : désactivé par
  défaut, réglages bornés et plafond fixe de −1 dBFS ; les réglages ne sont enregistrés que comme préférence locale.
- **Amplificateurs** (`station-amplifier-drivers.cjs`, miroir `amplifier_drivers.py`) : KPA, Expert, ACOM et
  Gemini implémentés à partir de sources et non testés sur matériel. Ils n'émettent ni n'éteignent jamais l'équipement ; chaque
  passage en STANDBY est relu et, s'il n'est pas confirmé, OPERATE reste bloqué.
- **Fermeture de l'agent** : `close()` attend (plafond `stopStepMs * 5 + 500` ms) un arrêt en cours et répète
  une fois la séquence d'arrêt complète avant de relâcher `rigctld`.

Les gardes logicielles ne remplacent pas des verrouillages physiques. Vérifiez toujours la RX sur la radio.

## Cascade distante du signal reçu

`spectrum-core.js` (interface du Node remote shack, donc la WebView Android) et `spectrum.ts` (console web React, donc le client de station distante Android) calculent une FFT de l'audio RX qui arrive déjà par le canal authentifié `/api/audio` ou `/api/v1/audio` ; aucun second auditeur audio n'est ouvert et aucun nouveau trafic réseau n'existe. Ils dessinent au plus 25 lignes/s sur un canvas fixe de 640 px, avec échelle dB, palette, pause et plage réglable. L'échelle native de la radio n'est utilisée que là où une source existe : `drivers/icom_scope.py` et `SpectrumCore.createScopeAssembler` implémentent la trame `27 00` selon `third_party/ftx1/rigplane-rigplane-core/docs/api/scope.md` (MIT, qui cite les guides CI-V des IC-705/7300/7610/9700), et `SerialCat.scope_stream` (agent Python) le lit en direct uniquement sur IC-705, IC-7300, IC-7300MK2, IC-7610, IC-905 et IC-9700 (les six avec `27 00`/`27 10`/`27 11` dans les profils rigplane ; guide CI-V IC-705 pp. 27-28 ; récepteur principal seulement) : il active l'échelle avec `27 10 01` et la sortie avec `27 11 01`, réassemble `27 00` à 10 trames/s et 30 s au plus et la désactive toujours avec `27 11 00` (commandes de `commands/scope.py`, `scope_data_output` ; réception seule, jamais de PTT) et la sert sur `GET /api/v1/cat/scope?seconds=&fps=` (NDJSON, authentifié). L'agent Node parle à rigctld, qui ne livre aucune trame non sollicitée : il reste « en attente de source » et utilise la cascade audio. Un clic sur la cascade n'accorde qu'en USB/LSB/PKTUSB/PKTLSB via le chemin de fréquence existant (RF = cadran ± tonalité) ; aucun nouveau chemin TX n'existe. Ne transmettez pas sans antenne ni charge adaptée.

| Radio | Liaison · source | Échelle native par CAT | Cascade audio | Clic pour accorder |
| --- | --- | --- | --- | --- |
| Icom IC-705 | usb/lan/wifi · catalog + `icom_civ.py` + `Profile.kt` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-7100 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7200 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7300 | usb · catalog + `icom_civ.py` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-7300MK2 | usb · catalog + `icom_civ.py` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-7410 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7600 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7610 | usb/lan · catalog + `icom_civ.py` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-7700 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7760 | usb/lan · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7800 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Icom IC-7850 | usb/lan · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-7851 | usb/lan · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-905 | usb/lan/wifi · catalog + `icom_civ.py` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-9100 | usb · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| Icom IC-9700 | usb/lan · catalog + `icom_civ.py` | ok (agent Python) ; Node en attente de source | ok (avec audio) | BLU |
| Icom IC-R8600 | usb/lan · catalog + `icom_civ.py` | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-6400 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-6400M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-6600 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-6600M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-6700 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-8400 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-8400M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-8600 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio FLEX-8600M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio AURORA-510 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio AURORA-510M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio AURORA-520 | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| FlexRadio AURORA-520M | lan/wifi · catalog | en attente de source | ok (avec audio) | BLU |
| Kenwood TS-590S | usb · catalog + `kenwood_cat.py` | en attente de source | ok (avec audio) | BLU |
| Kenwood TS-590SG | usb · catalog + `kenwood_cat.py` | en attente de source | ok (avec audio) | BLU |
| Kenwood TS-890S | usb · catalog + `kenwood_cat.py` | en attente de source | ok (avec audio) | BLU |
| Kenwood TS-990S | usb · catalog + `kenwood_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-710 | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-991A | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX10 | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX101D | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX101MP | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX3000 | usb · catalog + `yaesu_cat.py` | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-891 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-991 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-450 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-450D | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-950 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FT-2000 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX1200 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX5000 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FTDX9000 | usb · catalog | en attente de source | ok (avec audio) | BLU |
| Yaesu FTX-1 | usb · catalog + `ftx1_cat.py` + `Profile.kt` | en attente de source (`SS` sont des réglages, pas des échantillons) | ok (avec audio) | BLU |
| Elecraft K3 | driver `elecraft_k3s_cat.py` | en attente de source | ok (avec audio) | BLU |
| Elecraft KX3 | driver `elecraft_k3s_cat.py` | en attente de source | ok (avec audio) | BLU |
| Elecraft KX2 | driver `elecraft_k3s_cat.py` | en attente de source | ok (avec audio) | BLU |
| Elecraft K3S | usb · catalog + `elecraft_k3s_cat.py` | en attente de source | ok (avec audio) | BLU |
| Elecraft K4 | usb/lan/wifi · catalog + `elecraft_k4_cat.py` | en attente de source (dB/bin par Ethernet, protocole non publié) | ok (avec audio) | BLU |
| QRP Labs QMX | usb · catalog + `qmx_cat.py` + `Profile.kt` | en attente de source | ok (avec audio) | BLU |
| QRP Labs QMX+ | usb · catalog + `qmx_cat.py` | en attente de source | ok (avec audio) | BLU |
| QRP Labs QCX | usb · catalog | en attente de source | ok (avec audio) | BLU |
| QRP Labs QDX | usb · catalog + `Profile.kt` | en attente de source | ok (avec audio) | BLU |
| (tr)uSDX | usb · catalog + `trusdx_cat.py` + `Profile.kt` | en attente de source | ok (avec audio) | BLU |
| Hermes Lite 2 | lan · catalog + `hermes_lite_protocol.py` | en attente de source (IQ, pas audio) | ok (avec audio) | BLU |
| OpenGD77 GD-77 | usb · `opengd77_usb.py` + `Profile.kt` | en attente de source | pas de chemin audio | non |
| OpenGD77 GD-77S | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 DM-1801 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 RD-5R | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 DM-1801A | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 MD-9600 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 MD-UV380 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 MD-380 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 DM-1701 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 MD-2017 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 DM-32 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| OpenGD77 UV008 | usb · `opengd77_usb.py` | en attente de source | pas de chemin audio | non |
| Yaesu FT-817 | usb · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Yaesu FT-818 | usb · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Yaesu FT-857 | usb · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Yaesu FT-897 | usb · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Kenwood TH-D75 | usb · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Quansheng UV-K5 (BricoHams Satellite) | usb · `Profile.kt` | en attente de source (`firmware/bricohams/spectrum.c` n'exporte aucun échantillon par UART) | pas de chemin audio | non |
| Radtel RT-950 Pro | ble · `Profile.kt` | en attente de source | pas de chemin audio | non |
| Radtel RT-S10 | ble · `Profile.kt` | en attente de source | pas de chemin audio | non |
| AnyTone D878 | sans connexion · `Profile.kt` | en attente de source | pas de chemin audio | non |
| KISS TNC | réseau · `Profile.kt` | en attente de source | pas de chemin audio | non |
## Mode multi-opérateur v2 (phase 1, réception seule)

Le mode v2 permet à plusieurs opérateurs, chacun avec ses propres clients (navigateur, ordinateur ou Android), d’écouter
une ou plusieurs stations. **La TX est coupée par défaut** : elle ne fonctionne que si le titulaire de la station l’a activée sur cette radio et a donné à l’opérateur l’autorisation d’émettre ; sinon l’agent la refuse (« TX no disponible en este modo. »). Les arrêts (PTT, rotor, accessoires) sont
toujours acceptés depuis n’importe quelle session valide.

- **Activation.** Elle se fait sur le PC de la station, dans la page d’administration locale, avec un PIN
  d’administrateur. L’activation enregistre une sauvegarde, crée la station avec l’équipement actuel et laisse la TX
  coupée.
- **Les clients actuels perdent l’accès.** Le jeton du propriétaire et les liens d’invité de l’ancien mode ne
  fonctionnent plus. Chaque client s’inscrit de nouveau avec un lien à usage unique (il expire en 5 minutes) et
  l’administrateur vérifie sur le PC que le numéro à 6 chiffres correspond à celui du client.
- **Sauvegardes.** Elles sont chiffrées avec un mot de passe. Par défaut, elles n’incluent pas la clé privée de l’agent.
- **Restauration.** Uniquement sur le PC et avec l’agent arrêté. Tous les clients restent suspendus jusqu’à ce que
  l’administrateur les confirme, la TX reste coupée et une ancienne sauvegarde ne rend pas l’accès à un client révoqué.
- **Revenir à l’ancien mode.** Restaurez sur le PC la sauvegarde faite lors de l’activation du mode v2, avec la TX
  coupée. Un nouveau jeton de propriétaire est créé (l’ancien n’est pas dans la sauvegarde) et les invités ne
  reviennent pas : il faut les inviter de nouveau.
- **Protection des clés.** Chaque client a une clé par agent qui ne quitte pas l’appareil : sous Windows, protégée par
  DPAPI ; sous Linux et macOS, dans un fichier lisible seulement par l’utilisateur (0600) ; sous Android, dans l’Android
  Keystore (non exportable). Retirer une station supprime sa clé.
- **Changement d’adresse.** Le client reconnaît l’agent par sa clé, pas par son IP. Si l’adresse change, corrigez-la
  dans le client et l’inscription est conservée. Un appareil avec une autre clé à l’ancienne adresse ne reçoit aucune
  donnée.
- **Avertissement.** L’agent n’accepte que les connexions du sous-réseau du LAN choisi, mais **il ne détecte pas les
  redirections depuis un autre appareil de ce LAN** (par exemple un routeur ou un PC qui redirige des ports depuis
  Internet). N’exposez pas le port de l’agent hors du LAN.

## Mode multiopérateur v2 : plusieurs équipements (phase 2a, la TX ne peut toujours pas être activée)

> Remarque : cette section décrit la phase 2a. La TX peut désormais être activée par équipement depuis le panneau ; voir « Émission à distance (v2) ».

Depuis la phase 2a, une station v2 peut avoir **plusieurs équipements** et le PC peut servir **plusieurs stations**. Un processus central gère les clients et chaque équipement fonctionne dans son propre processus interne, avec son propre `rigctld` sur un port libre de `127.0.0.1`. **La TX ne peut toujours pas être activée :** le central la refuse toujours en usage normal, même si l’opérateur est autorisé à émettre. Les arrêts (PTT, CW, rotor, accessoires) sont toujours acceptés.

- **Équipements.** Ils se déclarent dans `remote-station.json` avec `radios: [{ id, model, path, baud, setConf }]`. Sans cette liste, on utilise la radio configurée avec l’id `main`. Les Icom par LAN fonctionnent via un `rigctld` externe (par exemple, celui de wfview) à l’adresse `netAddress` : la station s’y connecte et ne le démarre ni ne le ferme. **FlexRadio (SmartSDR) n’est pas pris en charge en mode multiopérateur.**
- **États de chaque équipement.** `unknown` au démarrage, `rx` seulement après confirmation de la réception avec deux lectures fraîches du PTT, `rx-only` si le PTT ne peut pas être lu de façon fiable, `tx`, `offline` si son processus ou son `rigctld` ne répond pas, et `blocked` si un arrêt n’a pas pu être confirmé. Un équipement `blocked` ne peut être débloqué que par l’administrateur, et seulement après confirmation de la réception.
- **Contrôle.** Chaque équipement n’a qu’un seul opérateur au plus avec le contrôle, et chaque client ne contrôle qu’un seul équipement au plus. Le contrôle est conservé tant que le client reste connecté, même s’il écoute seulement ; sans aucune connexion pendant 30 s, il est retiré. Lorsqu’on le relâche, la réception est d’abord confirmée.
- **Groupes de ressources.** Les équipements qui partagent antenne, amplificateur, accordeur, alimentation ou autre ressource forment un groupe, et dans un groupe, deux ne transmettent jamais en même temps. Si l’on ne sait pas ce qu’un équipement partage, il va dans le groupe commun. Seul l’administrateur peut déclarer un équipement isolé. Un équipement `offline`, `unknown`, `rx-only` ou `blocked` bloque la TX de tout son groupe.
- **Utilisation en personne.** Si quelqu’un transmet depuis la radio elle-même, le système **ne coupe jamais** : la TX distante de tout son groupe est bloquée, toute TX distante sur un autre équipement du groupe est arrêtée et, à la fin, le groupe attend que chaque équipement confirme la réception. Les protections de l’équipement (ROE élevée, `rigctld` bloqué) coupent toujours.
- **Ce que fait l’administrateur** (page locale, seulement sur le PC de la station, avec le PIN) : retirer le contrôle d’un équipement (en relâchant d’abord le PTT), débloquer un équipement après confirmation de la réception, marquer ou démarrer un équipement comme « physiquement déconnecté » (en mémoire seulement) et fixer les ressources de chaque équipement. Rien de tout cela n’active la TX.
- **Premier PIN.** Pour le créer, il faut un code à usage unique qui apparaît dans la console du PC et dans le fichier `admin-setup-code.txt` du dossier de configuration (seul votre utilisateur peut le lire). Cinq codes incorrects l’invalident et un autre est généré.
- **Audio.** Chaque client ne reçoit qu’un seul audio à la fois, de l’équipement qu’il choisit et seulement s’il a l’autorisation d’écoute.
- **Clients.** Depuis le poste de travail, ouvrez **Radios** dans la station associée et choisissez l’une des radios attribuées.
  Cette sélection a été vérifiée avec le client de bureau émulé. Android nécessite sa propre vérification.
- **Attribution.** Dans **Administration → Opérateurs**, choisissez par station et par radio entre **Aucun accès**,
  **Écoute** et **Contrôle RX**, puis enregistrez. L’administrateur local gère les rôles avec son PIN. Chaque opérateur
  applique la même politique sur tous ses clients. Les radios ajoutées exigent une attribution explicite. Les permissions
  existantes sont conservées. L’agent filtre les radios avant de les afficher et vérifie le rôle avant d’exécuter des
  commandes CAT.
  Consultez la [matrice QA et l’état des demandes](../../QA-RADICODEX-2026-12-09.md).

### Pont CAT pour G106 et Quansheng

Pour le G106 et les UV-K5/UV-K1 avec CAT v1/v2, exécutez le pont sur le même ordinateur que l’agent. Installez la dépendance Node avec `npm install --no-save --package-lock=false serialport` si elle manque dans votre copie.

```powershell
node scripts/native-rigctld.cjs xiegu-g106 COM5 4542
node scripts/native-rigctld.cjs quansheng-uv-k5 COM6 4543 --usb-cdc
```

Exécutez chaque commande dans sa propre console si vous voulez utiliser les deux équipements en même temps. Utilisez `--usb-cdc` avec le port USB CDC du Quansheng. Avec un adaptateur série conventionnel, omettez cette option.

Dans Administration → Radios, choisissez l’équipement et sélectionnez **LAN / pont rigctld**. Saisissez `127.0.0.1:4542` pour le G106 ou `127.0.0.1:4543` pour le Quansheng. Enregistrez la configuration et redémarrez l’agent. Le pont prend en charge l’accord en réception, l’interrogation du PTT et, sur le G106, la sélection du mode. Le PTT distant reste désactivé. La variante G106C est en attente de vérification physique.

Le profil QMX/QMX+ interroge l’identifiant du firmware avec la commande CAT de lecture `VN` à la connexion. Si l’équipement répond, l’identifiant apparaît à côté du modèle dans la console. L’interrogation figure dans le [manuel CAT de QRP Labs](https://www.qrp-labs.com/images/qmx/manuals/cat_1_03_000.pdf).

Pour le TH-D75, vérifiez que `rigctl -l` énumère le modèle 2059. Hamlib 4.7.2 ne l’inclut pas. Les compilations de la branche Hamlib-4.7 qui intègrent déjà le pilote l’énumèrent.

### Inventaire CAT de Hamlib

Dans **Administration → Radios**, filtrez par fabricant et par famille et choisissez le modèle. En série, utilisez **Détecter les ports** pour choisir le COM ou saisissez son chemin. Ajustez la vitesse CAT pour qu’elle corresponde à l’équipement. Pour le LAN, indiquez l’IPv4 et le port TCP d’un pont compatible rigctld. L’IP native d’une radio nécessite un pont qui parle son protocole.

Les entrées importées de Hamlib affichent les capacités déclarées par le binaire. Les simulateurs, les appareils avec des transports qui nécessitent un adaptateur supplémentaire et les modèles sans lecture CAT confirmée apparaissent dans l’inventaire avec l’ajout désactivé. L’autorisation de transmission se gère séparément.

L’inventaire distribué est généré avec les commandes suivantes depuis la racine du projet. Remplacez le chemin du binaire selon votre installation. L’audit énumère les modèles et interroge leurs capacités, sans ouvrir le port CAT.

```powershell
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Appairage privé par Tor

Exigence de la station distante. L’agent doit créer et superviser un service onion v3 avec autorisation client X25519 et générer une invitation QR pour cette adresse. Le client Android doit importer l’invitation et se connecter par Tor. L’invitation doit expirer et l’autorisation doit pouvoir être révoquée par client.

Le test de livraison doit être fait depuis un client en dehors du LAN. Le QR Tor ne doit être affiché que lorsque le service onion est prêt. L’invitation LAN actuelle relève d’un flux différent et ne satisfait pas ce test.

### Tours, réservations et guides

La console comprend la carte **Station et tours** (file d’attente et réservations par radio). Guides courts, en espagnol :
[partager la station](../../MULTIOPERADOR.md), [copies, récupération et renouvellement de la clé](../../RECUPERACION.md),
[dépannage](../../TROUBLESHOOTING.md), [essais sans RF](../../pruebas/BANCO.md) et [essais avec RF](../../pruebas/RF.md).

## Émission à distance (v2)

Depuis cette version, le titulaire peut activer la TX par équipement sur une station v2, et les opérateurs autorisés peuvent émettre depuis le LAN ou via le relais propre. La TX reste désactivée par défaut et seul le titulaire l'ouvre, depuis le panneau du PC de la station. Les arrêts (PTT, rotor, accessoires) sont toujours acceptés. Les protections logicielles ne remplacent ni une limite de durée ni une coupure physique dans l'équipement lui-même.

### Activer la TX sur un équipement (pas à pas)

1. Sur le PC de la station, ouvrez le panneau d'administration local (`http://127.0.0.1:8789`) et connectez-vous avec votre PIN d'administrateur. La session expire après 10 minutes d'inactivité (elle se renouvelle tant que vous utilisez le panneau) et, au total, après 60 minutes ; il faut ensuite se reconnecter.
2. Dans **Radios**, choisissez l'équipement et ouvrez l'onglet **Émission**. La page **État** montre en direct la fréquence, le mode, si la radio émet, la puissance, le ROS et qui utilise chaque radio.
3. Indiquez la **Puissance nominale (W)** (de 1 à 10000). C'est la puissance maximale réelle de l'équipement, pas celle que vous voulez autoriser à chaque opérateur.
4. Cochez les confirmations qui vous concernent (voir le tableau ci-dessous). Elles ne sont jamais précochées : il faut les cocher à chaque activation.
5. Cliquez sur **Activar TX** (Activer la TX). La section passe à « TX activée. » et montre qui émet à chaque instant.
6. Dans **Administration → Opérateurs**, donnez à chaque opérateur la permission d'émettre (voir « Permissions des opérateurs » plus bas).

**Desactivar TX** (Désactiver la TX) l'éteint immédiatement. La TX s'éteint d'elle-même, et doit être reconfirmée, si la configuration de l'équipement change (modèle, port, groupe de ressources ou accessoires), si une sauvegarde est restaurée, si l'équipement est supprimé ou si le relais est modifié ou retiré (cela concerne tous les équipements). Modifier les ressources partagées d'un équipement avec **Guardar recursos** (Enregistrer les ressources) désactive la TX des équipements dont le groupe change. Les réglages de TX sont stockés chiffrés dans le magasin d'accès, jamais dans `remote-agent.json`, et aucune option de fichier ou de ligne de commande ne peut les ouvrir.

### Confirmations et signification de chacune

| Confirmation | Quand elle est obligatoire | Ce que vous déclarez |
| --- | --- | --- |
| Limite de durée (TOT) | Toujours | L'équipement a sa propre limite de durée d'émission ou une coupure physique indépendante du PC. Si le PC ou le réseau tombe, l'équipement doit cesser d'émettre seul. |
| Verrouillage physique (interlock) | Seulement si l'équipement partage une antenne ou un amplificateur avec un autre | Un verrouillage physique empêche deux équipements du groupe d'émettre en même temps. Sans cette confirmation, le panneau refuse d'activer la TX d'un équipement appartenant à un groupe. |
| Pas d'autres accès à distance | Toujours | Il n'existe pas d'autre accès à distance à ce réseau que le relais de RadiCodex (**« pas d'autres accès à distance »**). Sans cette déclaration, la TX n'est pas activée. |

Chaque confirmation est enregistrée avec sa date et figure dans le journal d'audit. Ce sont vos déclarations : RadiCodex ne peut pas les vérifier.

### Limite de durée (TOT) par équipement

Réglez le TOT dans chaque équipement, dans son menu, ou installez une coupure physique indépendante du PC. C'est la protection qui agit si le PC se bloque. En outre, l'agent de chaque équipement coupe toute émission à 180 s par défaut (`txLimitSeconds`) et relâche le PTT si le contrôle est perdu. Réglez le TOT de l'équipement en dessous de la durée maximale d'émission que vous voulez autoriser.

### Permissions des opérateurs

Dans **Administration → Opérateurs**, par station et équipement :

- Pour émettre, l'opérateur a besoin de la permission d'émettre, des **bandes** autorisées (par exemple `20m, 40m`) et de la **puissance maximale autorisée (W)** (`maxPowerW`). La permission ne peut pas être enregistrée sans puissance maximale.
- Depuis le LAN, cette permission suffit. Via le relais, il faut aussi **Émettre depuis l'extérieur (relais)** (`transmitRemote`), désactivé par défaut.
- Si l'opérateur perd la permission ou si le titulaire désactive la TX de l'équipement, la commande TX suivante est rejetée.

### Puissance, voix et modes numériques

- **Puissance.** Sur le FTX-1, la puissance réglée est lue avec la commande CAT `PC` (en tenant compte de l'amplificateur SPA-1) et comparée à la permission de l'opérateur et à la puissance nominale ; elle est aussi consignée dans le journal de TX. **La puissance n'est jamais modifiée à distance.**
- **Voix.** L'opérateur émet avec le microphone de la console et le PTT. Si le microphone est perdu, ou si aucun audio n'arrive pendant 1 s avec le PTT enfoncé, le PTT est relâché.
- **FT8 et FT4.** Les tons sont générés à la station, avec sa propre horloge, pas dans le client.
- Chaque émission est consignée dans le journal des opérations : opérateur, entrée (`lan` ou `relay`), équipement, bande, mode, début et fin. Les coupures (par exemple pour perte d'audio ou de contrôle) sont aussi consignées avec leur motif.

### Déployer son propre relais sur un VPS

Le relais est un petit programme Node (`remote-relay.cjs`) pour les stations derrière CG-NAT ou sans ports ouverts. **Il ne fait que transporter des octets** : il ne termine pas le TLS. Le client et la station réalisent le TLS de la v2 de bout en bout avec l'empreinte épinglée, de sorte que le relais ne voit pas le trafic et ne peut pas usurper la station.

1. Sur un VPS avec Node.js, copiez le projet et enregistrez la station avec l'identifiant de son agent (`agt_…`, la valeur `agent=` d'un lien d'invitation). La commande affiche un secret **une seule fois** ; le relais ne conserve que son hachage :

   ```bash
   node remote-relay.cjs add-station agt_example
   node remote-relay.cjs list-stations
   node remote-relay.cjs remove-station agt_example
   ```

   Les données sont par défaut dans `~/.radicodex/relay.json` ; changez-le avec `--data relay.json`.
2. Démarrez le relais derrière TLS. Avec votre propre certificat :

   ```bash
   node remote-relay.cjs serve --port 8443 --listen 0.0.0.0 --cert fullchain.pem --key privkey.pem
   ```

   Ou derrière un reverse proxy (Caddy ou nginx) qui termine déjà le TLS pour `relay.example.org` ; dans ce cas le relais n'écoute que sur `127.0.0.1` :

   ```bash
   node remote-relay.cjs serve --port 8443 --behind-proxy
   ```

   Exécutez-le comme service (par exemple avec systemd) et n'ouvrez dans le pare-feu que le port du proxy ou du relais.
3. Dans le panneau du PC, section **Relé** (Relais), saisissez l'adresse (`relay.example.org:443`) et le secret de la station, puis cliquez sur **Guardar relé** (Enregistrer le relais). Le secret est stocké chiffré dans le magasin. Le panneau affiche « Relais connecté. » lorsque la station maintient sa connexion sortante. Enregistrer ou retirer le relais désactive la TX de tous les équipements : réactivez-la.

### Inscription depuis l'extérieur avec le QR

- Avec le relais configuré, le lien d'invitation et le QR incluent `relay=` en plus de l'empreinte et de l'identifiant de l'agent. Ils n'ajoutent aucun secret : le code à usage unique (5 minutes) et l'empreinte continuent de protéger l'inscription.
- Le client de bureau et Android enregistrent l'adresse du LAN et celle du relais. À la connexion, ils essaient d'abord le LAN pendant 1,5 s puis, s'ils ne voient pas la station, utilisent le relais.
- **Si vous avez enregistré l’appareil avant de configurer le relais**, ouvrez la station une fois depuis son réseau local : le client apprend alors l’adresse du relais. Il en va de même si vous changez de relais.
- **Sans relais, pas de connexion depuis l’extérieur.** L’adresse du LAN ne sert que sur le réseau de la station.
- Vous pouvez inscrire un client depuis l'extérieur avec ce QR ; l'administrateur confirme sur le PC le numéro à 6 chiffres comme d'habitude.
- La console Android utilise un pont local, interne à l'application, pour joindre la station via le relais.

### Limite du navigateur

Les navigateurs (la page `remote-client.html` servie par la station) **n'utilisent pas le relais** : ils ne peuvent pas épingler l'empreinte de la station à travers lui. De l'extérieur, seuls le client de bureau et Android peuvent se connecter. Sur le LAN, le navigateur fonctionne comme d'habitude.

### Essais sur banc

Testez la TX uniquement sur **charge fictive**, en présence du titulaire et pendant **2 s au maximum** par essai.

### Dépannage

- **Équipement bloqué.** Si le relâchement du PTT n'a pas pu être confirmé, l'équipement passe à `blocked` et sa TX, ainsi que celle de son groupe, ne fonctionne pas. Vérifiez physiquement qu'il est en réception et cliquez sur **Desbloquear** (Débloquer) dans sa section du panneau.
- **« La session a expiré ».** La session du panneau expire après 10 minutes d'inactivité et, dans tous les cas, après 60 minutes. Reconnectez-vous avec votre PIN.
- **« Cet appareil a été retiré par le titulaire de la station » (« equipo retirado »).** Le titulaire a révoqué ce client. Demandez une nouvelle invitation et inscrivez à nouveau l'appareil.
- **« Aucun relais configuré » ou « Relais configuré, sans connexion ».** Vérifiez que le relais fonctionne, l'adresse, le secret et que l'identifiant de la station est enregistré avec `add-station`.
- **Je ne peux pas émettre depuis l'extérieur.** Vérifiez que l'opérateur a **Émettre depuis l'extérieur (relais)**, des bandes et une puissance maximale, et que la TX de l'équipement est toujours activée après toute modification.

## Stabilité de l’audio vocal

La console applique des fondus de 2 ms à la reprise de la lecture ou après suppression de l’audio en retard. Elle limite la file de l’encodeur du microphone et cesse d’ajouter des paquets au WebSocket si l’envoi est saturé. Le décodeur numérique reçoit le PCM avant les fondus.

Opus sur WebSocket est le transport disponible. L’intégration de Mumble reste à faire. Pour comparer les transports, utilise la même radio, la même entrée USB et le même gain. Relève les coupures, l’audio écarté et la latence sur le réseau local et via Tor.

## Console web intégrée

Dans **Stations distantes enregistrées**, appuie sur **Radios** et sélectionne une radio pour ouvrir la console intégrée. Le portail utilise la même page de contrôle que le client de bureau. Les commandes visibles dépendent de la radio, de ses capacités et de tes autorisations. Tu peux aussi ouvrir la console dans un autre onglet. Ce parcours utilise le serveur local de RadiCodex et l'appairage existant.

Le panneau de l'agent intègre ce portail dans **Client web → Afficher le client web**. Le portail est servi depuis le même port local que le panneau et possède son propre registre de stations dans le répertoire de configuration de l'agent. Colle une invitation dans **Ajouter une station**, confirme le numéro dans **Invitations** et sélectionne une radio. Le client ouvre une session d'opérateur et vérifie le certificat HTTPS de l'agent distant grâce à l'empreinte enregistrée dans le lien.

En mode multi-opérateur, les champs **CW → F1–F8** enregistrent des modèles personnels. La console récupère les mêmes modèles depuis les radios et appareils associés à cet opérateur. Chaque modification enregistre une seule position. L'agent utilise l'indicatif de l'opérateur pour `{MYCALL}`. Ces routes modifient du texte et l'envoi du CW reste soumis aux fonctions et aux autorisations de la radio. Sur la FTX-1, le champ de vitesse (WPM) change aussi la vitesse du manipulateur de la radio à l'envoi.

**Double réception.** Le bouton **Double veille** apparaît sous le S-mètre uniquement si la radio prend en charge cette fonction. Sur la FTX-1, son activation affiche la fréquence, le mode et le signal du récepteur SUB, et permet de régler son volume et son squelch. En mode multi-opérateur, ces deux réglages exigent que le titulaire ait réussi le preflight des menus. L'audio distant est un seul canal : selon la radio, SUB peut être mélangé à MAIN ou ne pas être audible. Si SUB est choisi comme émetteur ou si le split est activé sur la FTX-1, la station ne connaît pas la fréquence d'émission et refuse la TX lorsque des plages d'émission ou des bandes d'opérateur sont configurées.

### Façade de la radio

La console se présente comme la façade d’un transceiver. Seules les commandes acceptées par la radio connectée apparaissent ; la liste par modèle se trouve dans [Fonctions par radio](CARACTERISTICAS-POR-RADIO.md).

![Façade de la console distante avec une radio simulée : fréquence, indicateur à deux aiguilles, spectre et cascade](../../atlas/remota-frontal.jpg)

Les captures d'écran de cette section utilisent une radio simulée. Les commandes changent selon l'appareil.

- **Bande et mode.** Deux listes à côté du cadran. Chaque bande mémorise sa dernière fréquence. Les modes sont ceux que déclare le pilote de la radio : LSB, USB, CW, AM, FM, WFM, RTTY, DATA et, s’ils existent, D-STAR, C4FM, PSK et d’autres.
- **Spectre et cascade.** Si la station reçoit le spectre radio d'un SDR ou de la radio elle-même, le panneau avant affiche son échelle de fréquences et indique en bleu ce que laisse passer le filtre. Faites rouler la molette de la souris sur la cascade pour syntoniser.
- **Molettes.** La grande molette déplace le VFO A à la souris, au doigt, à la roulette ou avec les flèches. Celle du VFO B fonctionne avec **SPLIT** ou **SAT** et déplace la fréquence d’émission. Des boutons règlent le volume, le gain RF et le squelch.
- **Accès rapide.** VFO A, VFO B, SPLIT, SAT, A = B, A ⇄ B, préamplificateur, atténuateur, AGC, NB et NR.
- **Recevoir sur une fréquence et émettre sur une autre.** Activez **SPLIT** et fixez la fréquence d’émission. Sur l’IC-9700, SPLIT fonctionne dans une même bande ; entre bandes, comme sur QO-100, utilisez **SAT** : MAIN reçoit et SUB émet. Les plages d’émission et les bandes de l’opérateur sont vérifiées avec la fréquence d’émission. Si elle est inconnue, la station n’émet pas.
- **Écouter sur une autre radio.** Recevez avec une autre radio ou un SDR de la station et émettez avec celle-ci.
- **VFO B en attente.** Affiché quand Hamlib peut le lire sans changer le VFO de la radio.
- **Indicateur à aiguilles croisées.** Puissance directe, réfléchie et ROS. La réfléchie est calculée à partir de la puissance et du ROS fournis par la radio.
- **Cascade.** Elle utilise le spectre de la radio s’il existe. Sinon, activez l’audio.
- **Filtres.** Largeur, décalage, PBT, notch, ANF, MN et APF, selon la radio.
- **Mémoires rapides et canaux enregistrés.** Fréquence et mode restent dans ce navigateur, jusqu’à 200 canaux nommés par radio.

![Console en émission avec une radio simulée : 62 W, 4,2 W réfléchis et ROS 1,7](../../atlas/remota-tx.jpg)

![La même console sur un téléphone](../../atlas/remota-movil.jpg)

### Modes numériques : carte et messages

![Carte des stations reçues et messages de contact préparés](../../atlas/remota-digitales.jpg)

La carte éclaire les stations décodées pendant les 30 dernières minutes selon leur locator. Elle marque aussi la station choisie, celles que vous notez et les spots du cluster DX.

Touchez une station dans la liste ou sur la carte. La console prépare les messages du contact comme WSJT-X : réponse avec locator, rapport, R avec rapport, RR73 et 73. Elle choisit le suivant selon la réponse reçue, et le créneau opposé. **Vous appuyez sur émettre pour chaque message.** Il n’y a ni réponse automatique ni répétition. Le bouton du journal enregistre le contact dans votre propre carnet.

**FT8, FT4, FT2 et WSPR.** On les choisit avec leurs boutons. FT8 et WSPR peuvent sortir par CAT sur le QMX ; FT4 et FT2 ont besoin d’une sortie audio. FT2 utilise des fenêtres de 3,75 secondes et la validation FT4 du preflight. WSPR se reçoit sans rien installer d’autre et prépare un seul message : indicatif, locator et puissance en dBm. Corrigez la puissance avant d’émettre. FT2 et la réception WSPR ont été testés avec des signaux simulés, pas en conditions réelles.

### Cluster DX

![Section Cluster DX du panneau d’administration](../../atlas/remota-cluster.jpg)

Le titulaire le configure dans le panneau, section **Cluster DX** des réglages, avec serveur, port et indicatif. L’indicatif circule sans chiffrement, comme dans tout programme de cluster. Les opérateurs voient les spots dans l’onglet **DX** et sur la carte, et s’accordent d’une touche. « Nouveau » ou « contacté » vient du carnet de chaque opérateur. La station refuse ce même ordinateur comme serveur.

### Carte du rotor

![Carte du rotor centrée sur la station, antenne pointée à 125 degrés](../../atlas/remota-rotor.jpg)

Saisissez le locator de la station dans l’onglet du rotor. La carte du monde est centrée dessus et l’aiguille montre où pointe l’antenne. Touchez un lieu pour voir son azimut et sa distance. Le rotor ne tourne que lorsque vous appuyez sur le bouton de déplacement.

## Publier la station en HTTPS sur le réseau local

1. Configure la station pour le réseau local et active le mode multi-opérateur.
2. Depuis l'ordinateur de l'agent, ouvre le panneau d'administration et choisis **Réseau et accès → Publication HTTPS → Publier sur le réseau local**. Si la station est déjà active, le panneau affiche son URL et l'empreinte SHA-256 de sa clé.
3. Appuie sur **Vérifier la connexion HTTPS**. Le panneau ouvre une connexion vers l'agent, contrôle l'empreinte et affiche la version TLS et la date d'expiration du certificat servi.
4. Crée une invitation dans **Invitations**. L'opérateur colle le lien dans **Stations distantes enregistrées → Ajouter une station**, ou importe le QR sur Android. Confirme son numéro d'inscription depuis **Invitations**.

L'URL correspond à l'interface du réseau local configurée. Le panneau d'administration reste sur l'ordinateur de l'agent. Le certificat auto-signé est vérifié grâce à l'empreinte incluse dans le lien d'appairage. La vérification du panneau s'effectue depuis l'ordinateur de l'agent et la connectivité depuis un autre ordinateur se vérifie en y terminant l'inscription.

## Accès depuis le navigateur

Un opérateur peut s'inscrire et se connecter à la station v2 depuis un navigateur, sans l'application.

1. Ouvrez `https://<estación>:8788/` dans le navigateur. Sur le réseau local, acceptez l'avertissement du certificat autosigné.
2. Collez le lien d'invitation que l'administrateur vous a donné.
3. Saisissez un nom pour l'appareil et appuyez sur **S’inscrire**.
4. Comparez avec l'administrateur le nombre à 6 chiffres **et** l'empreinte de la station affichée par la page. Les deux doivent correspondre.
5. Attendez que l'administrateur confirme l'inscription.

Lors des visites suivantes, le navigateur se connecte seul. **Oublier ce navigateur** supprime la clé enregistrée et impose une nouvelle inscription. L'administrateur révoque un navigateur comme n'importe quel autre client.

En dehors de chez vous, publiez la station avec un vrai certificat. Un navigateur ne peut pas épingler le certificat comme le fait l'application ; n'acceptez donc l'avertissement que sur un réseau de confiance.

## Preflight de chaque radio (titulaire présent)

Avant de proposer une radio à distance, son titulaire la teste entièrement depuis le panneau local (`http://127.0.0.1:8789`), dans **Radios**, onglet **Test complet** de chaque radio. Le test passe par le même chemin que les opérateurs distants (permission, bande, puissance, PTT et confirmation de RX) : il valide donc ce qui servira ensuite.

1. Active d'abord la TX de la radio (section **Émission**).
2. Branche une charge fictive ou une antenne adaptée et règle la puissance **sur la radio elle-même** : le preflight lit seulement la puissance, il ne la change jamais.
3. Indique la fréquence (dans une bande), la limite de puissance du test (W), le ROS maximal (1,5 à 3 ; 2 par défaut) et les modes. FT8 et FT4 émettent « DE &lt;indicatif&gt; » et demandent donc ton indicatif.
4. Coche « Je suis devant la station » et la déclaration de la charge. Elles ne sont jamais pré-cochées et se décochent après chaque test.
5. Appuie sur **Lancer le preflight**. Dans l'ordre, il vérifie : identification, fréquence et mode de RX, audio de RX, lecture réelle de jusqu’à 20 réglages du menu (si aucun ne se lit, cette étape échoue mais les tests d’émission continuent), une écriture réelle d'un réglage de réception du menu (il le change, le relit et remet l'ancienne valeur ; en cas d'échec, les TX continuent) et chaque mode de TX (voix : tonalité de 1 kHz pendant 3 s, 5 s au plus ; CW : « TEST », 10 s au plus ; FT8/FT4 : une période). Après chaque TX, la radio doit revenir en RX en 2 s. Si une TX dépasse la limite de puissance ou de ROS, elle est coupée et les autres ne sont pas faites. **Arrêter**, ou la fin ou l’expiration de la session du panneau, coupe le test immédiatement.
6. Avec un rapport **complet** et sans échec, appuie sur **Valider**. Seuls les modes validés sont disponibles à distance.

États de la carte :

| État | Signification |
|---|---|
| Validée | Il existe un preflight validé et la configuration n'a pas changé. Seuls les modes réussis sont permis. |
| Sans preflight (avertissement) | Radio qui existait déjà à l'installation de cette version : elle reste disponible, avec un avertissement, jusqu'à ce que tu la valides ou changes sa configuration. |
| En attente | Radio nouvelle : elle n'est pas proposée à distance avant la validation d'un preflight. |
| Configuration modifiée | La connexion, le modèle ou les ressources partagées ont changé : refais le preflight. Changer la puissance nominale ne l'invalide pas. |

Les rapports (les 20 derniers par radio) restent uniquement sur ce PC, dans `preflight/` dans la configuration de l'agent. **JSON** et **Markdown** les téléchargent dans ton navigateur ; rien n'est envoyé à l'extérieur sans que tu le fasses. Si tu coches **Quiero compartir informes con BricoHams**, le bouton **Compartir** de chaque rapport télécharge une copie sans ton indicatif et ouvre ton logiciel de courrier avec un résumé pour support@bricohams.org : tu joins le fichier et tu décides de l'envoyer ou non. Ces rapports nous aident à ajouter au code des tests de radios réelles.

L'écriture des menus depuis l'accès distant s'active par radio seulement en validant un preflight dont l'étape d'écriture de menu a réussi ; elle se referme si la configuration change ou si tu valides un autre rapport sans cette étape. Les radios sans preflight (avertissement) ne l'ont pas. Les niveaux du panneau (Hamlib) et la puissance gardent leurs propres règles. Les émissions du preflight sont journalisées comme `preflight-tx-start`/`preflight-tx-end`, sans opérateur.

## Identités administratives et audit

La configuration initiale de l'agent génère `remote-agent-identity.pem`, avec une clé privée P-256 et un certificat auto-signé. L'activation du mode multi-opérateur réutilise cette identité. Renouveler le certificat ou changer l'IP conserve l'empreinte de la clé publique. Une installation multi-opérateur qui perd son identité doit la récupérer depuis sa sauvegarde protégée.

Le lien et le QR de **Ajouter une station** incluent l'empreinte SHA-256 de la clé publique de l'agent. Desktop et Android enregistrent cette empreinte et authentifient la connexion TLS avec elle. Le client crée aussi sa propre clé d'appareil lors de l'inscription. Le code de l'invitation et le numéro confirmé par l'administrateur lient cet appareil à son opérateur. Le client de bureau rejette également les certificats hors période de validité.

La connexion chiffrée couvre le tronçon entre l'agent et le client de bureau ou Android. La console intégrée du bureau utilise un proxy local sur le même ordinateur. Le lien contient un code d'inscription temporaire et se partage par un canal de confiance. La clé privée de l'agent reste sur l'ordinateur qui l'a générée.

Dans le panneau local, connecte-toi avec le PIN de la station et ouvre **Réglages → Utilisateurs**. Crée un compte individuel avec un nom d'utilisateur en minuscules et un mot de passe d'au moins 15 caractères. La personne peut se connecter avec son compte et administrer la station. Le PIN de récupération gère la création et la suppression des comptes locaux. Révoquer un compte ferme ses sessions actives. La console des opérateurs continue d'utiliser l'inscription des appareils et les autorisations par radio existantes.

L'agent enregistre les comptes administratifs dans `remote-identities.sqlite` au sein du répertoire de configuration. Les mots de passe sont stockés sous forme de hachages scrypt avec un sel individuel. Le blocage après cinq échecs dure 15 minutes et persiste après un redémarrage. Le panneau exige une version de Node avec `node:sqlite`. Sous Windows, il protège le répertoire avec des ACL de l'utilisateur de l'agent et sous Unix avec les permissions du propriétaire. La base de données d'identités exige une sauvegarde protégée distincte des sauvegardes existantes.

Les fichiers `audit/admin-AAAA-MM-DD.jsonl` consignent en UTC les écritures HTTP du panneau, le résultat et, lorsqu'il est connu, un identifiant d'acteur. Les créations et révocations de comptes locaux incluent l'identifiant du compte concerné. L'audit exclut les mots de passe, les PIN, les jetons et les corps de requêtes. Le panneau avertit si l'écriture échoue. Définis la conservation et exporte les journaux vers un stockage à accès restreint si tu as besoin de preuves protégées contre toute modification par les utilisateurs du système.

Le panneau d'administration prend en charge Google et les comptes Microsoft personnels, comme Outlook.com et Hotmail, via OpenID Connect. Le compte fédéré hérite de l'autorisation de l'administrateur local auquel il est lié. Les opérateurs radio continuent d'utiliser l'inscription des appareils et les autorisations par radio. Pour les comptes d'entreprise ou de club, comme Microsoft Entra, Okta ou Keycloak, utilise SAML 2.0. Google Workspace exige une URL de réponse `https` pour SAML, ses comptes se connectent donc avec Google (OAuth 2.0). L'accès fédéré depuis les clients distants est hors de ce parcours.

Tout se configure dans le panneau, dans **Réglages → Se connecter avec Google, Microsoft ou SAML**. Seule la personne connectée avec le PIN de la station le voit. Les données sont enregistrées dans `remote-federation.json`, dans le répertoire de configuration. Le secret Google est enregistré chiffré et le panneau ne le réaffiche pas.

Les secrets de Google et du relais sont chiffrés avec AES-256-GCM. La clé se trouve dans `relay.key`, dans le même répertoire. Sous Windows, DPAPI protège cette clé pour le compte qui exécute la station : copier le dossier sur un autre PC ou l'ouvrir avec un autre compte ne permet pas de lire les secrets. Sous Linux et macOS, c'est un fichier que seul son propriétaire peut lire (0600) : qui copie tout le dossier peut les lire. Un programme exécuté avec le même compte peut aussi les lire. Si tu changes de PC ou de compte Windows, arrête la station, supprime `relay.key` et saisis à nouveau les deux secrets dans le panneau. La clé privée de la station (`remote-agent-identity.pem`) et les identifiants saisis à la main dans `remote-agent.json` ne sont pas chiffrés : protège ce dossier.

Le guide [Se connecter au panneau avec Google, Microsoft ou SAML](AYUDA-CUENTAS-PANEL.md) explique pas à pas comment enregistrer l'application chez chaque fournisseur, avec toutes les adresses, puis comment lier le compte et le tester.

### Configurer les fournisseurs avec des variables d'environnement

Tu peux aussi configurer Google et Microsoft avec des variables d'environnement, utiles pour un service. Si un fournisseur est enregistré dans le panneau, ce sont ces données qui comptent. Les variables doivent parvenir au processus de l'agent. Dans une installation de développement, définis-les dans le terminal qui le lancera. Les exemples activent les deux fournisseurs. Omets les variables du fournisseur que tu n'utilises pas.

**Windows, PowerShell**

```powershell
$env:RADICODEX_GOOGLE_CLIENT_ID = Read-Host "ID de Google"
$env:RADICODEX_GOOGLE_CLIENT_SECRET = Read-Host "Secreto de Google" -MaskInput
$env:RADICODEX_MICROSOFT_CLIENT_ID = Read-Host "ID de Microsoft"
node remote-station.cjs --headless --admin
```

**Linux et macOS, Bash**

```bash
read -r -p "ID de Google: " RADICODEX_GOOGLE_CLIENT_ID
read -r -s -p "Secreto de Google: " RADICODEX_GOOGLE_CLIENT_SECRET
printf '\n'
read -r -p "ID de Microsoft: " RADICODEX_MICROSOFT_CLIENT_ID
export RADICODEX_GOOGLE_CLIENT_ID RADICODEX_GOOGLE_CLIENT_SECRET RADICODEX_MICROSOFT_CLIENT_ID
node remote-station.cjs --headless --admin
```

Si ton démarrage habituel inclut `--config-dir`, conserve ce répertoire pour utiliser les comptes de la station existante. Pour les installations en tant que service, définis l'environnement dans le gestionnaire de services et redémarre le processus depuis là.

Si tu utilises des variables, redémarre l'agent pour qu'il les lise ; ce qui est enregistré dans le panneau s'applique aussitôt. Ensuite, [lie le compte et teste-le](AYUDA-CUENTAS-PANEL.md#lier-le-compte-et-tester).

L'agent utilise le code d'autorisation avec PKCE S256, un état et un nonce à usage unique, et valide la signature, l'émetteur, l'audience et la validité du jeton d'ID. L'audit conserve le résultat du retour et les identifiants internes des liens acceptés. Les jetons du fournisseur sont utilisés pendant la validation puis écartés. En SAML, il exige une assertion signée avec le certificat enregistré, destinée à cette station, récente et répondant à une demande de ce même navigateur ; chaque réponse ne sert qu'une fois.

Ces contrôles fournissent des journaux et une gestion des accès pour un système de management ISO/IEC 27001. La conformité exige des processus organisationnels, une évaluation des risques et des preuves opérationnelles. L’état de chaque contrôle figure dans [Contrôles techniques ISO/IEC 27001](CONTROLES-ISO27001.md).
