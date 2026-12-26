# Controlli tecnici di ISO/IEC 27001

Revisione del 26 dicembre 2026 di RadiCodex 0.13.1 e Android 1.8.2 rispetto ai controlli tecnici dell'Allegato A di ISO/IEC 27001:2022.

**Un programma non si certifica in ISO/IEC 27001.** Si certifica l'organizzazione, con la sua analisi dei rischi, le sue politiche e i suoi audit. Qui viene indicato quali controlli apporta il programma e quali mancano. Si tratta di una revisione interna del codice, non di un audit indipendente.

| Controllo | Stato | Cosa fa e cosa manca | Evidenza |
| --- | --- | --- | --- |
| A.5.15, A.8.3 Controllo degli accessi | Conforme | Negato per impostazione predefinita; permessi per operatore, stazione e radio in ogni richiesta. | `remote-access.cjs`, `remote-central.cjs` |
| A.5.16 Identità | Parziale | Identificatori unici. Gli amministratori del pannello condividono il client radio incluso; il registro indica chi ha aperto la console. | `remote-admin.cjs` |
| A.5.17 Informazioni di autenticazione | Parziale | PIN e password con scrypt. Una password di amministratore locale non può essere cambiata: bisogna revocare l'account e crearne un altro. | `remote-admin.cjs` |
| A.5.18, A.8.2 Permessi e privilegi | Conforme | La revoca è immediata e chiude le console. Account, fornitori, programmi e cluster DX possono essere modificati solo dal titolare. | `tests/remote-central-admin.test.cjs` |
| A.5.21 Catena di fornitura | Parziale | Azioni di GitHub fissate tramite hash e dipendenze npm bloccate. Gradle e gli strumenti di F-Droid non verificano l'hash di ogni dipendenza. | `.github/workflows/` |
| A.5.34 Dati personali | Parziale | Nessuna telemetria e registri senza segreti. La revoca di un operatore conserva il suo nome e nominativo; la cancellazione è manuale. | `remote-access.cjs` |
| A.8.5 Autenticazione sicura | Conforme | Challenge firmate monouso, sessioni brevi, blocco per errori, OIDC con PKCE e SAML firmato. | `remote-auth.cjs`, `remote-federation.cjs` |
| A.8.8 Vulnerabilità | Conforme | Dependabot e audit settimanale. `npm audit` del 26-12-2026: 0 avvisi nel programma e nella console. | `.github/dependabot.yml`, `dependency-audit.yml` |
| A.8.9 Configurazione | Conforme | Validazione stretta. La modifica della connessione di una radio spegne la sua TX. | `remote-central.cjs` |
| A.8.10 Cancellazione | Parziale | L'audit degli accessi scade a 12 mesi. I registri del pannello vengono conservati finché il titolare non li elimina. | `remote-access.cjs` |
| A.8.12 Fuga di dati | Conforme | Errori privi di valori interni e ricerca di credenziali nel repository. | `scripts/check-secrets.cjs` |
| A.8.13 Copie | Parziale | Copia cifrata con AES-256-GCM. Non include i logbook, e il pannello lo avvisa. | `remote-access-backup.cjs` |
| A.8.15 Registrazione | Conforme | Chi, cosa, su chi e con quale risultato, in UTC. | `tests/remote-central-admin.test.cjs` |
| A.8.19 Installazione di programmi | Parziale | Aggiornamenti firmati. Su Linux e macOS, l'aggiornamento automatico non rinnova Node.js: bisogna reinstallare il pacchetto. | `ota-updater.cjs` |
| A.8.20 a A.8.22 Reti | Conforme | Il pannello ascolta solo sul proprio computer. TLS con impronta fissata in modalità multioperatore. La vecchia modalità rimane quella predefinita. | `MODO-HEREDADO.md` |
| A.8.24 Crittografia | Conforme | TLS, P-256, AES-256-GCM e scrypt. Su Android, tre credenziali di vecchie connessioni rimangono nell'archivio privato dell'app senza cifratura aggiuntiva. | `remote-tls.cjs` |
| A.8.25 a A.8.29 Sviluppo | Conforme | Test automatici prima della pubblicazione. Le chiavi di firma non sono disponibili durante i test. | `release-installers.yml`, `android.yml` |
| A.8.31, A.8.32 Ambienti e modifiche | Parziale | Ogni modifica rimane in Git. La pubblicazione non richiede l'approvazione di una seconda persona. | GitHub |

## Corretto in questa revisione

- Il cluster DX poteva puntare a questo stesso computer e scrivere sul controllo della radio. Ora viene rifiutato, e solo il titolare lo configura.
- L'amplificatore poteva rimanere in OPERATE con un'altra banda quando si usava SPLIT o SAT.
- Dopo una riconnessione, la trasmissione poteva essere valutata con il VFO A prima di leggere lo SPLIT.
- Il registro non indicava chi fosse interessato da una modifica dei permessi.
- Le console aperte rimanevano attive dopo la revoca o la disconnessione.
- La chiave che firma gli aggiornamenti era disponibile nelle proposte di modifica, e quella di Android durante i test.
- Il browser condiviso conservava il nominativo dell'operatore precedente nei messaggi digitali.
- Non c'era un monitoraggio automatico delle vulnerabilità.

## In sospeso

| Rischio | Livello | Nel frattempo |
| --- | --- | --- |
| Gli amministratori condividono il client radio incluso nel pannello | Medio | Fornisci a ogni operatore il proprio accesso |
| Node.js non si rinnova automaticamente su Linux e macOS | Medio | Reinstalla il pacchetto a ogni versione |
| Gradle e gli strumenti di F-Droid non verificano l'hash di ogni dipendenza | Medio | Versioni principali fissate e chiavi escluse dai test |
| Le firme vengono eseguite sulla stessa macchina di GitHub che ha eseguito i test | Medio | Dipendenze bloccate e chiavi fornite solo al passaggio della firma |
| Non è possibile cambiare la password di un amministratore locale | Basso | Revoca l'account e creane un altro |
| Cancellazione dei dati di un operatore | Basso | Elimina a mano la sua cartella di `operator-logs` |
| Due indirizzi possono esaurire le connessioni del relè | Basso | La LAN non viene influenzata |
| Credenziali Android obsolete senza cifratura aggiuntiva | Basso | Usa l'accesso multioperatore, che salva la sua chiave nell'archivio sicuro |
| L'APK di debug viene pubblicato insieme ai programmi di installazione | Basso | Installa solo `RadiCodex-X.Y.Z.apk` |

## A carico dell'organizzazione

Analisi dei rischi, dichiarazione di applicabilità, politiche, formazione, fornitori, copie fuori dal computer, revisione dei registri, ora di sistema, risposta agli incidenti e audit.
