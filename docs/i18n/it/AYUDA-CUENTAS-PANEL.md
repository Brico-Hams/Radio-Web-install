# Accedere al pannello con Google, Microsoft o SAML

Questa guida spiega come registrare la stazione presso Google o Microsoft e accedere al pannello di amministrazione con il tuo account. Puoi attivare più provider insieme. Gli operatori radio non ne hanno bisogno: continuano ad accedere con il loro dispositivo registrato. Il pannello non è tradotto in italiano, quindi i nomi dei suoi pulsanti sono in spagnolo.

## Indirizzi necessari

Gli esempi usano la porta `8789`, quella abituale. Se il tuo pannello ne usa un'altra, copia gli indirizzi che mostra in **Ajustes → Entrar con Google, Microsoft o SAML**.

| A cosa serve | Indirizzo |
| --- | --- |
| Aprire il pannello | `http://localhost:8789/` |
| Registrare l'applicazione presso Google | <https://console.cloud.google.com/auth/overview> |
| Registrare l'applicazione presso Microsoft | <https://entra.microsoft.com/> |
| URI di reindirizzamento per Microsoft | `http://localhost:8789/api/admin/oidc/callback` |
| URL di risposta (ACS) per SAML | `http://localhost:8789/api/admin/saml/acs` |
| ID entità per SAML | `http://localhost:8789/saml` |

Apri sempre il pannello con `localhost`, sul PC della stazione. Con `127.0.0.1` l'accesso con account esterni non funziona.

## Prima di iniziare

1. Apri `http://localhost:8789/` e accedi con il PIN.

Non serve creare prima l'amministratore: viene creato quando colleghi l'account. Se ne hai già uno in **Ajustes → Usuarios**, puoi collegare l'account a quello.

L'account Google o Microsoft viene collegato a quell'amministratore e ha gli stessi permessi.

## Google

1. Apri <https://console.cloud.google.com/auth/overview> con il tuo account e scegli o crea un progetto.
2. La prima volta, premi **Get started**. Scrivi un nome per l'applicazione, per esempio `RadiCodex`, e scegli la tua email di assistenza.
3. In **Audience** scegli **External**. Scrivi la tua email di contatto, accetta la policy sui dati e premi **Create**.
4. Apri <https://console.cloud.google.com/auth/clients> e premi **Create client**.
5. Come tipo di applicazione scegli **Desktop app**, assegnale un nome e premi **Create**. Google non chiede alcun URI di reindirizzamento per questo tipo.
6. Copia il **Client ID** e il **Client secret** prima di chiudere la finestra. Google mostra il segreto completo solo in quel momento.
7. Nel pannello, apri **Ajustes → Entrar con Google, Microsoft o SAML → Google (OAuth 2.0)**. Incolla i due valori e premi **Guardar Google**.
8. Continua con [Collegare l'account e provare](#collegare-laccount-e-provare).

RadiCodex chiede a Google solo i permessi `openid` ed `email`. L'email serve a mostrare in **Usuarios** quale account è collegato. Secondo Google, con quei permessi non occorre aggiungere utenti di test. Se il tuo account viene comunque bloccato, aggiungilo in <https://console.cloud.google.com/auth/audience>, in **Test users → Add users**.

Google elimina i client inutilizzati per sei mesi. In tal caso creane un altro e salvalo nel pannello: i collegamenti si conservano.

Riferimenti: [Creare e gestire i client](https://support.google.com/cloud/answer/15549257) · [Configurare il consenso](https://developers.google.com/workspace/guides/configure-oauth-consent)

## Microsoft

Per gli account personali, come Outlook.com o Hotmail. Per gli account aziendali o di club usa [SAML 2.0](#saml-20).

Microsoft richiede che l'applicazione si trovi in una directory di Entra. Se il tuo account personale non ne ha una, devi prima creare un account Azure gratuito su <https://azure.microsoft.com/free/>. Quella registrazione di solito chiede un telefono e una carta. Se non vuoi fornirli, usa Google.

1. Apri <https://entra.microsoft.com/> e accedi con il tuo account.
2. Vai in **Entra ID → Registrazioni app** e premi **Nuova registrazione**.
3. Scrivi un nome, per esempio `RadiCodex`. Nei tipi di account scegli **Solo account personali**.
4. Lascia vuoto l'URI di reindirizzamento e premi **Registra**.
5. Nella pagina **Panoramica**, copia l'**ID applicazione (client)**.
6. Apri **Autenticazione**, premi **Aggiungi URI di reindirizzamento** e scegli **Applicazioni per dispositivi mobili e desktop**.
7. Nell'URI personalizzato incolla `http://localhost:8789/api/admin/oidc/callback` e premi **Configura**. Non scegliere **Web**: quel tipo richiede un segreto che RadiCodex non usa.
8. Nel pannello, apri **Ajustes → Entrar con Google, Microsoft o SAML → Microsoft (OAuth 2.0)**. Incolla l'ID e premi **Guardar Microsoft**. Non occorre creare alcun segreto.
9. Continua con [Collegare l'account e provare](#collegare-laccount-e-provare).

Riferimenti: [Registrare un'applicazione](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) · [Aggiungere un URI di reindirizzamento](https://learn.microsoft.com/entra/identity-platform/how-to-add-redirect-uri)

## Collegare l'account e provare

1. Nel pannello, dopo l'accesso con il PIN, scendi a **2. Vincula la cuenta** e scrivi un nome per l'amministratore, per esempio il tuo nominativo in minuscolo (`ea5xyz`). Se la lasci vuota, si chiama `propietario`.
2. Premi **Vincular Google** o **Vincular Microsoft** e scegli il tuo account. Hai cinque minuti.
3. Al ritorno, il pannello mostra **Identidad federada vinculada.**
4. Premi **Salir** e poi **Entrar con Google** o **Entrar con Microsoft**. Devi tornare al pannello con la sessione aperta.

Il pulsante **Entrar con Google** o **Entrar con Microsoft** appare nella pagina di accesso quando c'è già un account collegato.

Ripeti questi passaggi per ogni provider. Un account non collegato non può accedere. Per ritirare l'accesso a una persona, accedi con il PIN e revoca il suo amministratore locale.

## Vedere e gestire gli utenti

In **Ajustes → Usuarios** vedi ogni amministratore, il suo stato, l'ultimo accesso e gli account Google, Microsoft o SAML collegati.

- **Desvincular** impedisce di accedere con quell'account esterno. L'amministratore continua a esistere.
- **Revocar** impedisce qualsiasi accesso. **Reactivar** restituisce l'accesso con gli stessi account e la stessa password.
- **Vincular otra cuenta** aggiunge allo stesso amministratore un account di un altro provider.

Scollegare o revocare chiude le sessioni aperte di quell'amministratore. Solo il PIN permette queste modifiche: chi accede con il proprio account vede soltanto i suoi. Gli operatori radio si gestiscono a parte, in **Operadores**.

## SAML 2.0

Per account aziendali o di club, come Microsoft Entra, Okta o Keycloak. Google Workspace non accetta tramite SAML un indirizzo `http://localhost`: per quegli account usa Google.

1. Presso il tuo provider, crea un'applicazione SAML con l'URL di risposta `http://localhost:8789/api/admin/saml/acs` e l'ID entità `http://localhost:8789/saml`. Il provider deve accettare un URL di risposta `http://localhost`.
2. Fai firmare l'asserzione (non solo la risposta) con RSA e SHA-256, senza cifrarla.
3. Come identificatore utente (NameID) scegline uno che non cambi mai e non venga riutilizzato. Gli identificatori temporanei (`transient`) vengono rifiutati.
4. Nel pannello, apri **SAML 2.0 (cuentas de empresa o club)**. Incolla l'**URL di accesso**, l'**ID entità del provider** e il **certificato di firma**, e premi **Guardar SAML**. Il pannello mostra l'impronta SHA-256 e la scadenza del certificato per confrontarle.
5. Collega l'account come nella sezione precedente, con **Vincular SAML**.

Se cambi l'ID entità del provider SAML o l'ID applicazione di Microsoft, o rimuovi un provider, i suoi collegamenti vengono cancellati e vanno ricreati. Il rinnovo del certificato li conserva.

## Se qualcosa non funziona

| Cosa vedi | Cosa fare |
| --- | --- |
| Google mostra `redirect_uri_mismatch` | Il client non è di tipo **Desktop app**. Creane un altro di quel tipo e salvalo nel pannello. |
| Microsoft mostra `AADSTS50011` o segnala che l'URI di reindirizzamento non è valido | Confronta l'URI registrato con quello del pannello, lettera per lettera, e controlla che sia in **Applicazioni per dispositivi mobili e desktop**. |
| Microsoft dice che l'applicazione non supporta gli account personali | Registrala di nuovo con **Solo account personali**. |
| Il pannello dice **No se pudo completar el acceso federado.** | La pagina spiega la causa sotto. Se dice che l'account non è collegato, accedi con il PIN e segui [Collegare l'account e provare](#collegare-laccount-e-provare). |
| Il pannello chiede di aprire `localhost` | Apri `http://localhost:8789/` invece di `127.0.0.1`. |
| Non appare **2. Vincula la cuenta** o manca un pulsante | Accedi con il PIN e salva prima quel provider. |
| Hai perso il segreto di Google | Nel client, premi **Add Secret**, salva il nuovo nel pannello ed elimina il vecchio in Google. |

Non inviare il segreto di Google per email o chat. Il pannello lo salva cifrato e non lo mostra più.
