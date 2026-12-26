# Contrôles techniques ISO/IEC 27001

Révision du 26 décembre 2026 de RadiCodex 0.13.1 et Android 1.8.2 face aux contrôles techniques de l'Annexe A de l'ISO/IEC 27001:2022.

**Un logiciel ne se certifie pas ISO/IEC 27001.** C'est l'organisation qui est certifiée, avec son analyse des risques, ses politiques et ses audits. Ce document indique quels contrôles sont assurés par le logiciel et lesquels manquent. Il s'agit d'une révision interne du code, non d'un audit indépendant.

| Contrôle | État | Ce qu'il fait et ce qui manque | Preuve |
| --- | --- | --- | --- |
| A.5.15, A.8.3 Contrôle d'accès | Conforme | Refus par défaut ; autorisations par opérateur, station et radio à chaque requête. | `remote-access.cjs`, `remote-central.cjs` |
| A.5.16 Identités | Partiel | Identifiants uniques. Les administrateurs du panneau partagent le client radio inclus ; le journal indique qui a ouvert la console. | `remote-admin.cjs` |
| A.5.17 Informations d'authentification | Partiel | PIN et mots de passe avec scrypt. Un mot de passe administrateur local ne peut pas être modifié : il faut révoquer le compte et en créer un autre. | `remote-admin.cjs` |
| A.5.18, A.8.2 Permissions et privilèges | Conforme | La révocation est immédiate et ferme les consoles. Les comptes, fournisseurs, logiciels et cluster DX ne sont modifiés que par le titulaire. | `tests/remote-central-admin.test.cjs` |
| A.5.21 Chaîne d'approvisionnement | Partiel | Actions GitHub épinglées par hachage et dépendances npm verrouillées. Gradle et les outils F-Droid ne vérifient pas le hachage de chaque dépendance. | `.github/workflows/` |
| A.5.34 Données personnelles | Partiel | Pas de télémétrie et journaux sans secrets. La révocation d'un opérateur conserve son nom et son indicatif ; la suppression est manuelle. | `remote-access.cjs` |
| A.8.5 Authentification sécurisée | Conforme | Défis signés à usage unique, sessions courtes, verrouillage en cas d'échecs, OIDC avec PKCE et SAML signé. | `remote-auth.cjs`, `remote-federation.cjs` |
| A.8.8 Vulnérabilités | Conforme | Dependabot et audit hebdomadaire. `npm audit` du 26-12-2026 : 0 avis dans le programme et dans la console. | `.github/dependabot.yml`, `dependency-audit.yml` |
| A.8.9 Configuration | Conforme | Validation stricte. Modifier la connexion d'une radio coupe sa TX. | `remote-central.cjs` |
| A.8.10 Suppression | Partiel | L'audit des accès expire au bout de 12 mois. Les journaux du panneau sont conservés jusqu'à ce que le titulaire les supprime. | `remote-access.cjs` |
| A.8.12 Fuite de données | Conforme | Erreurs sans valeurs internes et recherche d'identifiants dans le dépôt. | `scripts/check-secrets.cjs` |
| A.8.13 Sauvegardes | Partiel | Copie chiffrée avec AES-256-GCM. N'inclut pas les carnets de trafic, et le panneau le signale. | `remote-access-backup.cjs` |
| A.8.15 Journalisation | Conforme | Qui, quoi, sur qui et avec quel résultat, en UTC. | `tests/remote-central-admin.test.cjs` |
| A.8.19 Installation de programmes | Partiel | Mises à jour signées. Sur Linux et macOS, la mise à jour automatique ne renouvelle pas Node.js : il faut réinstaller le paquet. | `ota-updater.cjs` |
| A.8.20 à A.8.22 Réseaux | Conforme | Le panneau n'écoute que sur la propre machine. TLS avec empreinte épinglée en mode multi-opérateur. L'ancien mode reste le mode par défaut. | `MODO-HEREDADO.md` |
| A.8.24 Cryptographie | Conforme | TLS, P-256, AES-256-GCM et scrypt. Sur Android, trois identifiants de connexions anciennes restent dans le stockage privé de l'application sans chiffrement supplémentaire. | `remote-tls.cjs` |
| A.8.25 à A.8.29 Développement | Conforme | Tests automatiques avant la publication. Les clés de signature ne sont pas disponibles pendant les tests. | `release-installers.yml`, `android.yml` |
| A.8.31, A.8.32 Environnements et changements | Partiel | Chaque modification reste dans Git. La publication n'exige pas l'approbation d'une deuxième personne. | GitHub |

## Corrigé dans cette révision

- Le cluster DX pouvait pointer vers cette même machine et écrire dans la commande de la radio. C'est désormais rejeté, et seul le titulaire le configure.
- L'amplificateur pouvait rester en OPERATE sur une autre bande lors de l'utilisation de SPLIT ou SAT.
- Après une reconnexion, l'émission pouvait être évaluée avec le VFO A avant la lecture du SPLIT.
- Le journal n'indiquait pas qui était concerné par un changement de permissions.
- Les consoles ouvertes restaient actives après une révocation ou une déconnexion.
- La clé de signature des mises à jour était disponible dans les propositions de modification, et celle d'Android pendant les tests.
- Le navigateur partagé conservait l'indicatif de l'opérateur précédent dans les messages numériques.
- Il n'y avait pas de surveillance automatique des vulnérabilités.

## En suspens

| Risque | Niveau | En attendant |
| --- | --- | --- |
| Les administrateurs partagent le client radio inclus dans le panneau | Moyen | Donner à chaque opérateur son propre accès |
| Node.js ne se renouvelle pas tout seul sur Linux et macOS | Moyen | Réinstaller le paquet à chaque version |
| Gradle et les outils F-Droid ne vérifient pas le hachage de chaque dépendance | Moyen | Versions principales épinglées et clés hors des tests |
| Les signatures sont effectuées sur la même machine GitHub qui a exécuté les tests | Moyen | Dépendances verrouillées et clés remises uniquement lors de l'étape de signature |
| Impossible de modifier le mot de passe d'un administrateur local | Bas | Révoquer le compte et en créer un autre |
| Suppression des données d'un opérateur | Bas | Effacer à la main son dossier `operator-logs` |
| Deux adresses peuvent épuiser les connexions du relais | Bas | Le réseau local (LAN) n'est pas affecté |
| Anciens identifiants Android sans chiffrement supplémentaire | Bas | Utiliser l'accès multi-opérateur, qui enregistre sa clé dans le stockage sécurisé |
| L'APK de débogage est publié avec les programmes d'installation | Bas | N'installer que `RadiCodex-X.Y.Z.apk` |

## À la charge de l'organisation

Analyse des risques, déclaration d'applicabilité, politiques, formation, fournisseurs, sauvegardes hors de la machine, révision des journaux, heure du système, réponse aux incidents et audits.
