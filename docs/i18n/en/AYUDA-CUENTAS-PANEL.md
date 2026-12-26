# Signing in to the panel with Google, Microsoft or SAML

This guide explains how to register the station with Google or Microsoft and sign in to the administration panel with your account. You can enable several providers at once. Radio operators do not need it: they keep signing in with their enrolled device.

## Addresses you will need

The examples use port `8789`, the usual one. If your panel uses another port, copy the addresses it shows under **Settings → Sign in with Google, Microsoft or SAML**.

| What for | Address |
| --- | --- |
| Open the panel | `http://localhost:8789/` |
| Register the application with Google | <https://console.cloud.google.com/auth/overview> |
| Register the application with Microsoft | <https://entra.microsoft.com/> |
| Redirect URI for Microsoft | `http://localhost:8789/api/admin/oidc/callback` |
| Reply URL (ACS) for SAML | `http://localhost:8789/api/admin/saml/acs` |
| Entity ID for SAML | `http://localhost:8789/saml` |

Always open the panel with `localhost`, on the station's own PC. With `127.0.0.1`, sign-in with external accounts does not work.

## Before you start

1. Open `http://localhost:8789/` and sign in with the PIN.

You do not need to create the administrator first: it is created when you link the account. If you already have one under **Settings → Users**, you can link the account to it.

The Google or Microsoft account is linked to that administrator and has the same permissions.

## Google

1. Open <https://console.cloud.google.com/auth/overview> with your account and choose or create a project.
2. The first time, press **Get started**. Enter a name for the application, for example `RadiCodex`, and choose your support email.
3. Under **Audience** choose **External**. Enter your contact email, accept the data policy and press **Create**.
4. Open <https://console.cloud.google.com/auth/clients> and press **Create client**.
5. As the application type choose **Desktop app**, give it a name and press **Create**. Google does not ask for a redirect URI for this type.
6. Copy the **Client ID** and the **Client secret** before closing the window. Google shows the full secret only at that moment.
7. In the panel, open **Settings → Sign in with Google, Microsoft or SAML → Google (OAuth 2.0)**. Paste both values and press **Save Google**.
8. Continue with [Link the account and test](#link-the-account-and-test).

RadiCodex only asks Google for the `openid` and `email` permissions. The email address is used to show in **Users** which account is linked. According to Google, those permissions do not require adding test users. If it still blocks your account, add it at <https://console.cloud.google.com/auth/audience>, under **Test users → Add users**.

Google deletes clients that go six months without being used. If that happens, create another one and save it in the panel: the links are kept.

References: [Create and manage clients](https://support.google.com/cloud/answer/15549257) · [Configure consent](https://developers.google.com/workspace/guides/configure-oauth-consent)

## Microsoft

For personal accounts, such as Outlook.com or Hotmail. For company or club accounts use [SAML 2.0](#saml-20).

Microsoft requires the application to be inside an Entra directory. If your personal account has none, you first have to create a free Azure account at <https://azure.microsoft.com/free/>. That sign-up usually asks for a phone number and a card. If you do not want to give them, use Google.

1. Open <https://entra.microsoft.com/> and sign in with your account.
2. Go to **Entra ID → App registrations** and press **New registration**.
3. Enter a name, for example `RadiCodex`. Under the supported account types choose **Personal accounts only**.
4. Leave the redirect URI empty and press **Register**.
5. On the **Overview** page, copy the **Application (client) ID**.
6. Open **Authentication**, press **Add Redirect URI** and choose **Mobile and desktop applications**.
7. In the custom URI paste `http://localhost:8789/api/admin/oidc/callback` and press **Configure**. Do not choose **Web**: that type requires a secret, which RadiCodex does not use.
8. In the panel, open **Settings → Sign in with Google, Microsoft or SAML → Microsoft (OAuth 2.0)**. Paste the ID and press **Save Microsoft**. You do not need to create any secret.
9. Continue with [Link the account and test](#link-the-account-and-test).

References: [Register an application](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) · [Add a redirect URI](https://learn.microsoft.com/entra/identity-platform/how-to-add-redirect-uri)

## Link the account and test

1. In the panel, signed in with the PIN, go down to **2. Link the account** and enter a name for the administrator, for example your call sign in lowercase (`ea5xyz`). If you leave it empty, it is called `propietario`.
2. Press **Link Google** or **Link Microsoft** and choose your account. You have five minutes.
3. When you return, the panel shows **Federated identity linked.**
4. Press **Sign out** and then **Sign in with Google** or **Sign in with Microsoft**. You should return to the panel already signed in.

The **Sign in with Google** or **Sign in with Microsoft** button appears on the sign-in page once an account is linked.

Repeat these steps for each provider. An account that is not linked cannot sign in. To remove a person's access, sign in with the PIN and revoke their local administrator.

## See and manage users

Under **Settings → Users** you see each administrator, their status, their last sign-in and the Google, Microsoft or SAML accounts linked to them.

- **Unlink** stops that external account from signing in. The administrator still exists.
- **Revoke** stops them from signing in at all. **Restore** gives back access with the same accounts and password.
- **Link another account** adds an account from another provider to the same administrator.

Unlinking or revoking closes that administrator's open sessions. Only the PIN allows these changes: someone signed in with their account sees only their own. Radio operators are managed separately, under **Operators**.

## SAML 2.0

For company or club accounts, such as Microsoft Entra, Okta or Keycloak. Google Workspace does not accept an `http://localhost` address through SAML: for those accounts use Google.

1. At your provider, create a SAML application with the reply URL `http://localhost:8789/api/admin/saml/acs` and the entity ID `http://localhost:8789/saml`. The provider has to accept an `http://localhost` reply URL.
2. Make it sign the assertion (not only the response) with RSA and SHA-256, without encrypting it.
3. As the user identifier (NameID) choose one that never changes and is never reused. Temporary identifiers (`transient`) are rejected.
4. In the panel, open **SAML 2.0 (company or club accounts)**. Paste the **Sign-in URL**, the **Provider entity ID** and the **Signing certificate**, and press **Save SAML**. The panel shows the certificate's SHA-256 fingerprint and expiry date so you can compare them.
5. Link the account as in the previous section, with **Link SAML**.

If you change the SAML provider's entity ID or the Microsoft application ID, or remove a provider, its links are deleted and have to be created again. Renewing the certificate keeps them.

## If something fails

| What you see | What to do |
| --- | --- |
| Google shows `redirect_uri_mismatch` | The client is not of type **Desktop app**. Create another one of that type and save it in the panel. |
| Microsoft shows `AADSTS50011` or says the redirect URI is not valid | Compare the registered URI with the one in the panel, letter by letter, and check that it is under **Mobile and desktop applications**. |
| Microsoft says the application does not support personal accounts | Register it again with **Personal accounts only**. |
| The panel says **Federated sign-in could not be completed.** | The page explains the cause below it. If it says the account is not linked, sign in with the PIN and follow [Link the account and test](#link-the-account-and-test). |
| The panel asks you to open `localhost` | Open `http://localhost:8789/` instead of `127.0.0.1`. |
| **2. Link the account** or one of its buttons is missing | Sign in with the PIN and save that provider first. |
| You lost the Google secret | In the client, press **Add Secret**, save the new one in the panel and delete the old one at Google. |

Do not send the Google secret by email or chat. The panel stores it encrypted and does not show it again.
