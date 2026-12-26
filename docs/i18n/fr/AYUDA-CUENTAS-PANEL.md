# Se connecter au panneau avec Google, Microsoft ou SAML

Ce guide explique comment enregistrer la station chez Google ou Microsoft et te connecter au panneau d'administration avec ton compte. Tu peux activer plusieurs fournisseurs à la fois. Les opérateurs radio n'en ont pas besoin : ils continuent à se connecter avec leur appareil enregistré.

## Adresses nécessaires

Les exemples utilisent le port `8789`, le port habituel. Si ton panneau en utilise un autre, copie les adresses qu'il affiche dans **Réglages → Se connecter avec Google, Microsoft ou SAML**.

| Pour quoi | Adresse |
| --- | --- |
| Ouvrir le panneau | `http://localhost:8789/` |
| Enregistrer l'application chez Google | <https://console.cloud.google.com/auth/overview> |
| Enregistrer l'application chez Microsoft | <https://entra.microsoft.com/> |
| URI de redirection pour Microsoft | `http://localhost:8789/api/admin/oidc/callback` |
| URL de réponse (ACS) pour SAML | `http://localhost:8789/api/admin/saml/acs` |
| ID d'entité pour SAML | `http://localhost:8789/saml` |

Ouvre toujours le panneau avec `localhost`, sur le PC de la station. Avec `127.0.0.1`, la connexion avec des comptes externes ne fonctionne pas.

## Avant de commencer

1. Ouvre `http://localhost:8789/` et connecte-toi avec le PIN.

Il n'est pas nécessaire de créer l'administrateur avant : il est créé lors de l'association du compte. Si tu en as déjà un dans **Réglages → Utilisateurs**, tu peux lui associer le compte.

Le compte Google ou Microsoft est lié à cet administrateur et a les mêmes droits.

## Google

1. Ouvre <https://console.cloud.google.com/auth/overview> avec ton compte et choisis ou crée un projet.
2. La première fois, appuie sur **Get started**. Saisis un nom pour l'application, par exemple `RadiCodex`, et choisis ton adresse d'assistance.
3. Dans **Audience**, choisis **External**. Saisis ton adresse de contact, accepte la politique de données et appuie sur **Create**.
4. Ouvre <https://console.cloud.google.com/auth/clients> et appuie sur **Create client**.
5. Comme type d'application, choisis **Desktop app**, donne-lui un nom et appuie sur **Create**. Google ne demande aucune URI de redirection pour ce type.
6. Copie le **Client ID** et le **Client secret** avant de fermer la fenêtre. Google n'affiche le secret complet qu'à ce moment.
7. Dans le panneau, ouvre **Réglages → Se connecter avec Google, Microsoft ou SAML → Google (OAuth 2.0)**. Colle les deux valeurs et appuie sur **Enregistrer Google**.
8. Continue avec [Lier le compte et tester](#lier-le-compte-et-tester).

RadiCodex ne demande à Google que les autorisations `openid` et `email`. L'e-mail sert à montrer dans **Utilisateurs** quel compte est associé. Selon Google, elles n'obligent pas à ajouter des utilisateurs de test. Si ton compte est tout de même bloqué, ajoute-le sur <https://console.cloud.google.com/auth/audience>, dans **Test users → Add users**.

Google supprime les clients inutilisés pendant six mois. Dans ce cas, crées-en un autre et enregistre-le dans le panneau : les liens sont conservés.

Références : [Créer et gérer les clients](https://support.google.com/cloud/answer/15549257) · [Configurer le consentement](https://developers.google.com/workspace/guides/configure-oauth-consent)

## Microsoft

Pour les comptes personnels, comme Outlook.com ou Hotmail. Pour les comptes d'entreprise ou de club, utilise [SAML 2.0](#saml-20).

Microsoft exige que l'application se trouve dans un annuaire Entra. Si ton compte personnel n'en a pas, il faut d'abord créer un compte Azure gratuit sur <https://azure.microsoft.com/free/>. Cette inscription demande en général un téléphone et une carte. Si tu ne veux pas les donner, utilise Google.

1. Ouvre <https://entra.microsoft.com/> et connecte-toi avec ton compte.
2. Va dans **Entra ID → Inscriptions d'applications** et appuie sur **Nouvelle inscription**.
3. Saisis un nom, par exemple `RadiCodex`. Dans les types de comptes, choisis **Comptes personnels uniquement**.
4. Laisse l'URI de redirection vide et appuie sur **S'inscrire**.
5. Sur la page **Vue d'ensemble**, copie l'**ID d'application (client)**.
6. Ouvre **Authentification**, appuie sur **Ajouter un URI de redirection** et choisis **Applications mobiles et de bureau**.
7. Dans l'URI personnalisé, colle `http://localhost:8789/api/admin/oidc/callback` et appuie sur **Configurer**. Ne choisis pas **Web** : ce type exige un secret que RadiCodex n'utilise pas.
8. Dans le panneau, ouvre **Réglages → Se connecter avec Google, Microsoft ou SAML → Microsoft (OAuth 2.0)**. Colle l'ID et appuie sur **Enregistrer Microsoft**. Il n'y a aucun secret à créer.
9. Continue avec [Lier le compte et tester](#lier-le-compte-et-tester).

Références : [Inscrire une application](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) · [Ajouter un URI de redirection](https://learn.microsoft.com/entra/identity-platform/how-to-add-redirect-uri)

## Lier le compte et tester

1. Dans le panneau, connecté avec le PIN, descends jusqu'à **2. Liez le compte** et saisis un nom pour l'administrateur, par exemple ton indicatif en minuscules (`ea5xyz`). Si tu laisses la case vide, il s'appelle `propietario`.
2. Appuie sur **Associer Google** ou **Associer Microsoft** et choisis ton compte. Tu as cinq minutes.
3. Au retour, le panneau affiche **Identité fédérée liée.**
4. Appuie sur **Se déconnecter**, puis sur **Se connecter avec Google** ou **Se connecter avec Microsoft**. Tu dois revenir au panneau avec la session ouverte.

Le bouton **Se connecter avec Google** ou **Se connecter avec Microsoft** apparaît sur la page de connexion dès qu'un compte est associé.

Répète ces étapes pour chaque fournisseur. Un compte non lié ne peut pas se connecter. Pour retirer l'accès d'une personne, connecte-toi avec le PIN et révoque son administrateur local.

## Voir et gérer les utilisateurs

Dans **Réglages → Utilisateurs**, tu vois chaque administrateur, son état, sa dernière connexion et les comptes Google, Microsoft ou SAML qui lui sont associés.

- **Dissocier** empêche de se connecter avec ce compte externe. L'administrateur existe toujours.
- **Révoquer** empêche toute connexion. **Réactiver** rétablit l'accès avec les mêmes comptes et le même mot de passe.
- **Associer un autre compte** ajoute au même administrateur un compte d'un autre fournisseur.

Dissocier ou révoquer ferme les sessions ouvertes de cet administrateur. Seul le PIN permet ces changements : une personne connectée avec son compte ne voit que les siens. Les opérateurs radio se gèrent à part, dans **Opérateurs**.

## SAML 2.0

Pour les comptes d'entreprise ou de club, comme Microsoft Entra, Okta ou Keycloak. Google Workspace n'accepte pas par SAML une adresse `http://localhost` : pour ces comptes, utilise Google.

1. Chez ton fournisseur, crée une application SAML avec l'URL de réponse `http://localhost:8789/api/admin/saml/acs` et l'ID d'entité `http://localhost:8789/saml`. Le fournisseur doit accepter une URL de réponse `http://localhost`.
2. Fais signer l'assertion (pas seulement la réponse) avec RSA et SHA-256, sans la chiffrer.
3. Comme identifiant d'utilisateur (NameID), choisis-en un qui ne change jamais et n'est jamais réutilisé. Les identifiants temporaires (`transient`) sont refusés.
4. Dans le panneau, ouvre **SAML 2.0 (comptes d'entreprise ou de club)**. Colle l'**URL de connexion**, l'**ID d'entité du fournisseur** et le **certificat de signature**, puis appuie sur **Enregistrer SAML**. Le panneau affiche l'empreinte SHA-256 et l'expiration du certificat pour que tu les compares.
5. Lie le compte comme dans la section précédente, avec **Associer SAML**.

Si tu changes l'ID d'entité du fournisseur SAML ou l'ID d'application Microsoft, ou retires un fournisseur, ses liens sont supprimés et doivent être recréés. Le renouvellement du certificat les conserve.

## En cas de problème

| Ce que tu vois | Que faire |
| --- | --- |
| Google affiche `redirect_uri_mismatch` | Le client n'est pas de type **Desktop app**. Crées-en un autre de ce type et enregistre-le dans le panneau. |
| Microsoft affiche `AADSTS50011` ou signale un URI de redirection non valide | Compare l'URI enregistré avec celui du panneau, lettre par lettre, et vérifie qu'il est dans **Applications mobiles et de bureau**. |
| Microsoft dit que l'application n'accepte pas les comptes personnels | Inscris-la de nouveau avec **Comptes personnels uniquement**. |
| Le panneau affiche **L'accès fédéré n'a pas pu être terminé.** | La page explique la cause en dessous. Si elle dit que le compte n'est pas associé, connecte-toi avec le PIN et suis [Lier le compte et tester](#lier-le-compte-et-tester). |
| Le panneau demande d'ouvrir `localhost` | Ouvre `http://localhost:8789/` au lieu de `127.0.0.1`. |
| **2. Liez le compte** ou un bouton n'apparaît pas | Connecte-toi avec le PIN et enregistre d'abord ce fournisseur. |
| Tu as perdu le secret Google | Dans le client, appuie sur **Add Secret**, enregistre le nouveau dans le panneau et supprime l'ancien chez Google. |

N'envoie pas le secret Google par courriel ni par messagerie. Le panneau l'enregistre chiffré et ne le réaffiche pas.
