# Stazione remota integrata

Lo sviluppo originale BricoHam Remote Station viene incorporato come
`remote-station/` in **Bricohams Radio Workspace / RadiCodex**.
Si conservano integralmente il codice proprio, i suoi test, i documenti e i progetti mobili,
senza cache, SDK locali, segreti né binari di compilazione.
Si conservano la licenza radice GPL-3.0-or-later e gli avvisi MIT del componente;
non si modificano le licenze delle dipendenze né delle risorse di terzi.

## Quando usare ciascuna implementazione remota

Il progetto contiene due stazioni remote indipendenti:

| Nome nell'interfaccia | Codice | Usare quando |
| --- | --- | --- |
| **Stazione remota (host/agente Python)** | `remote-station/`, `station.html` | Ti serve un host HTTPS coordinatore, agenti headless Python e client web/Android/iOS. Il client Android si limita a connettersi. |
| **Remote shack (rigctld, desktop)** | `remote-agent.cjs`, `remote-station.cjs`, `remote-relay.cjs`, `remoto.html` (README: «Remote shack») | Vuoi controllare una radio tramite Hamlib `rigctld` dall'app desktop/Raspberry Pi, con relay proprio, audio Opus e sintonizzatore FTX-1. |

Non condividono porte né configurazione (la seconda usa `~/.radicodex/`). I
cataloghi delle radio e l'analisi CAT FTX-1 sono duplicati di proposito: non sono
stati unificati perché i formati differiscono. Le protezioni TX (TX
disattivato per impostazione predefinita, protezione da ROS alto, limiti di tempo di
ATAS/sintonia, arresto di emergenza e sorveglianti PTT) si mantengono in entrambe.

## Integrazione e limiti

- La navigazione web collega **Stazione remota (host/agente Python)** una sola volta.
  Prepara un URL HTTPS validato
  e apre il client servito dall'host; non raccoglie né invia token. La voce
  **Remote shack (rigctld, desktop)** compare solo sul desktop.
- RadiCodex Android include una schermata HTTPS interna: senza ponti JavaScript
  nativi, accesso ai file né contenuto misto. Fissa l'origine selezionata,
  rifiuta i certificati non validi e richiede il permesso unicamente per il microfono.
  Quando passa in secondo piano distrugge la pagina/sessione, senza riconnessione automatica.
- Il client Android dedicato e il progetto iPhone/iPad restano in
  `remote-station/apps/web-console/`, con marchio, colori, tipografia e risorse
  ufficiali BricoHams. iOS richiede Mac/Xcode per compilare e firmare.
- L'host coordinatore e gli agenti headless vengono eseguiti separatamente.
  L'[agente Android USB indipendente](../../../remote-station/docs/agente-android-usb.md)
  ha un APK proprio, collegamento WSS in uscita e CAT FTX-1 di sola lettura, con
  selezione esplicita e diagnostica ES/EN/FR/PT. La sua accettazione OTG fisica,
  audio, PTT, CW, modi digitali e accessori restano in sospeso; non va confuso
  con il client né queste funzioni vengono presentate come implementate.
  Il server Node locale del firmware **non viene pubblicato su Internet** né
  trasformato in proxy remoto. Non vengono esposte copie/codeplug né provider.
- Non si modificano i connettori USB, la memoria, il firmware né le funzioni native
  esistenti. I profili CAT della stazione sono indipendenti e opt-in.
- Si mantengono gli identificatori di protocollo, le variabili `BRICOHAM_*`, i pacchetti
  Python e gli application ID per evitare di rompere configurazioni/client esistenti.
  Si aggiungono gli alias `bricohams-station-host` e `bricohams-station-agent`.

## Compilare ed eseguire

Nella radice, Node 22 e Python 3.12 o superiore:

```powershell
npm ci
npm --prefix remote-station/apps/web-console ci
npm run build:station-branding
py -3.12 -m venv remote-station\.venv
remote-station\.venv\Scripts\python.exe -m pip install .\remote-station
npm run build:station
```

I pacchetti di host e agente vengono generati in `remote-station/dist/` (cartella locale, ignorata da git: gli artefatti non sono versionati).
Su POSIX, usa `python3` e `remote-station/.venv/bin/python`.
La [guida al deployment sicuro](../../../remote-station/docs/despliegue-seguro.md)
descrive TLS/CA/hostname, mTLS opzionale e segreti separati per ruolo/collegamento.
La [guida multilingue](../../../remote-station/docs/help/README.md) è integrata
nel client HTTPS e nei client dedicati.

L'URL di connessione non contiene token, percorsi né parametri. Deve puntare
all'host HTTPS che serve la console compilata, non alla porta dell'agente.
Per RadiCodex WebView si esige una catena di certificati affidabile per
Android; un errore TLS non viene mai ignorato. Il client dedicato Capacitor richiede
le origini esatte documentate nell'host.

## Validazione e sicurezza RF

CAT, audio, PTT, rotori, potenza e ATU conservano i loro interlock e stati
documentati. Il PTT richiede opt-in e limiti indipendenti; perdere il client
attiva il watchdog, non garantisce un arresto fisico. Verifica l'RX sulla radio.
Non si dichiara accettazione USB/RF/mobile né compatibilità completa per il solo fatto di avere
un profilo. CW remoto attivo, WSJT-X attivo, scope nativo FTX-1 e agente
Android headless OTG restano in sospeso; non vengono simulati come funzioni reali.
## Accessori di stazione

Il livello di [accessori di stazione](../../../remote-station/docs/accesorios-estacion.md) supervisiona
accordatori e amplificatori esterni nel laboratorio Node e nell’agente Python
(`GET/POST /api/v1/accessories`). L’amplificatore parte in STANDBY e vi torna in caso di
disconnessione, ROS alto, guasto, lease perso, cambio di banda o arresto di emergenza.
La sintonia parte solo su richiesta esplicita, a 10 W o meno e con tempo limitato.
I dispositivi senza fonte di protocollo (ad esempio PGXL) risultano `pendiente de fuente`.

## Diagnostica

Tutti i componenti dispongono di un registro tecnico minimizzato e di opzioni di invio
con consenso. Consulta [diagnostica e privacy](DIAGNOSTICS.md) per il
contratto chiuso, il ricevitore HTTPS, i ruoli, la conservazione e le differenze tra i client.

### Libreria nativa condivisa Android

`android/station-core` contiene il registro minimizzato e il validatore HTTPS prima
accoppiati a RadiCodex. Conserva il pacchetto Kotlin pubblico per non alterare chiamate
né schermate esistenti; riceve componente/versione esplicitamente, convalida entrambi
rispetto al contratto e rifiuta i cambi di identità durante una stessa applicazione.
I rapporti memorizzati di un altro componente o versione non vengono reincapsulati come propri.
Il contratto generato viene incorporato come asset della libreria in ciascun APK consumatore.
L'invio resta disattivato per impostazione predefinita e le credenziali restano solo in memoria.
Non è ancora un agente Android OTG eseguibile: USB, servizio e collegamento all'host
restano in sospeso. L'APK RadiCodex conserva la sua identità e il suo client HTTPS esistente.
I test della libreria e di connessione/diagnostica RadiCodex passano, insieme a entrambi i
lint e alla build dell'APK. Si verificano le 53 risorse generate, la firma debug v2 e il contratto
JSON all'interno dell'APK aggiornato. La revisione di sicurezza limitata a questa estrazione
non trova vulnerabilità confermate; non certifica il prodotto completo.

## Fonti upstream e prima verifica USB FTX-1

Sono state esaminate fonti pubbliche GitLab e collegamenti a Hamlib mantenuto, senza accedere
a Patreon privato/a pagamento né eseguire codice scaricato. Patreon non ha fornito
contenuto verificabile; la ricerca su GitLab è circoscritta, non un inventario completo.
I [bug Yaesu](../../../remote-station/docs/hardware/yaesu-cat.md),
i [rischi Xiegu](../../../remote-station/docs/hardware/xiegu-candidates.md) e
le [restrizioni OpenGD77](../../../remote-station/docs/hardware/opengd77-usb.md)
documentano evidenze, licenze, candidati e limiti senza copiare codice/tabelle.
L'FTX-1 esige ora ID0840 prima e dopo le regolazioni di frequenza/modo/potenza;
un modello errato o un'identità persa impediscono di confermare la regolazione, senza nuovo tentativo.
Passano **230 test Python**, Ruff e la verifica delle 53 risorse generate.

La [verifica USB reale](../../../remote-station/docs/hardware/ftx1-spa1.md) ha risolto
il driver mancante con un pacchetto ufficiale firmato e ha verificato 15 interrogazioni tramite
l'interfaccia Enhanced a 38400/8N1, senza setter né TX. IF restituisce P10=3 non documentato
in 2508-C: viene rifiutato e il PTT resta bloccato quando non può verificare uno stato
sicuro. Non si dichiara accettazione RF, audio, riconnessione, firmware né prodotto completo.
Wheel e ZIPAPP aggiornati sono stati verificati fuori dall'albero dei sorgenti: rifiutano un
ID di un altro modello senza setter e leggono ID0840 sull'unità USB reale. Il bundle
condiviso resta identico in wheel e APK dedicato; i quattro SHA256 coincidono.
La revisione di sicurezza circoscritta alla guardia di identità FTX-1 non ha trovato
vulnerabilità confermate; non è una certificazione globale.

## Desktop operativo

Il client condiviso web/Android/iPhone/iPad presenta i controlli dell'agente
prima dei cataloghi e dei riferimenti dei protocolli. I collegamenti CAT/PTT/rotore/potenza/
logbook scorrono la pagina; non emettono comandi né modificano permessi o sessioni.
La scheda del coordinatore non autorizza il TX e la dimostrazione resta identificata.
I componenti conservano le loro key, i loro handler e i meccanismi di chiusura.

Lo [studio comparativo di UX](../../RADIO_UX_RESEARCH.md) documenta fonti pubbliche,
decisioni originali e limiti. Non è una copia di prodotti commerciali,
una classifica degli utenti né un'accettazione visiva/hardware. I controlli principali
hanno un minimo di 44 px; restano in sospeso verifiche tattili e visive.
Questo passaggio non conclude il ridisegno di tutte le schermate native del Workspace.
Il portale organizza radio/agente, host e operazione in tre passaggi, senza rete né
memorizzazione di credenziali. In RadiCodex, la configurazione si ripiega durante
la connessione senza ricreare la WebView; disconnessione e stato restano visibili.
Alla disconnessione o al passaggio in secondo piano ritorna la configurazione, senza riconnettere.

## Verifica di questa integrazione

- Destinazione Node: **483 test riusciti**, inclusi installer, traduzioni,
  contratti di diagnostica, origine locale e consegna HTTPS reale.
- Host/agente Python: **212 test riusciti** e Ruff senza errori.
- Client condiviso: **61 test riusciti**, lint e build TypeScript/Vite.
- RadiCodex: sei test mirati di connessione/diagnostica, build APK e lint.
- Client Android dedicato: APK compilato e lint; progetti Android/iOS
  sincronizzati con lo stesso client compilato.
- Entrambi gli APK sono **debug**, con firma APK v2 verificata: non firma di produzione.
- Wheel installato fuori dall'albero dei sorgenti: modulo di diagnostica, CLI e console
  incorporata verificati. ZIPAPP headless eseguito con `--help`.
- Revisione di sicurezza limitata alla diagnostica: nessuna vulnerabilità
  confermata. Non è una certificazione del resto del prodotto.
- Validazione visiva con il browser integrato bloccata da timeout CDP.
  Il comportamento del pannello Workspace si verifica tramite test DOM,
  senza attribuire loro una verifica visiva.

Incremento CAT successivo: FTX-1 incorpora le letture KS/KP/KR/BI confrontate con
il manuale primario, senza keying né scrittura di memorie. Passano 23 test Python
mirati e dieci del client su connessione, navigazione e profili rigenerati;
Ruff, lint/build e verifica delle 53 risorse generate corretti.
Wheel e ZIPAPP eseguono i decoder incorporati; bundle condiviso identico
in wheel, APK e asset Android/iOS, verificato tramite SHA256.

I pacchetti si trovano in `remote-station/dist/`: sottodirectory `agent/`
e `host/`, più i due APK debug. `SHA256SUMS` permette di verificare l'integrità.
L'accettazione fisica USB/RF, le prove su dispositivi mobili, la compilazione/firma
iOS e le funzioni espressamente in sospeso non sono coperte da questi risultati.

## Ampliamento Yaesu, OpenGD77 e nuovi candidati

- Sette Yaesu del catalogo hanno interrogazioni CW documentate di sola lettura.
  FT-710, FT-991A, FTDX10, FTDX101D/MP e FTDX3000 incorporano regolazioni opt-in di
  frequenza, modo e valore di potenza per modello. ID corretto, RX, accordatore
  non occupato, limite locale, deduplicazione e readback si verificano senza abilitare il TX.
  FTDX101MP ammette fino a 200 W di valore impostato; gli altri sei non ereditano quel limite.
  FT-991A e FTDX3000 non inventano MD1: modo secondario null e controllo disabilitato.
  [Manuali, pagine e restrizioni](../../../remote-station/docs/hardware/yaesu-cat.md).
- Si integrano 13 profili sperimentali di
  [identificazione OpenGD77 USB CPS](../../../remote-station/docs/hardware/opengd77-usb.md)
  nell'agente headless e nella console condivisa. Solo INFO, senza entrare/uscire da
  CPS, scrivere memoria, trasmettere né dedurre CAT RF. Si rifiutano firmware/modelli
  sconosciuti; le build vecchie senza R9 non vengono presentate come compatibili.
  La programmazione/schermata locale originale del Workspace si conserva.
- [Xiegu e Lab599 esaminati](../../../remote-station/docs/hardware/xiegu-candidates.md)
  si aggiungono come candidati senza trasporto: gli indirizzi, il framing e i dettagli
  di risposta in sospeso non si indovinano da Icom, Kenwood o Hamlib.
  Il catalogo contiene 68 candidati, non 68 radio certificate.
- [FlexRadio SmartSDR](../../../remote-station/docs/FLEX-SMARTSDR-API.md): client
  `smartsdr_protocol.py` / `smartsdr-core.cjs` (discovery, sessione TCP 4992,
  misuratori VITA-49, TX protetto e disattivato di default). Panadapter e
  waterfall VITA-49: fonte in sospeso.
- Verifica finale: **223 test Python**, **66 del client** e **44 Node
  mirati** riusciti; Ruff, lint e build corretti. Un'interruzione transitoria
  WinError 10053 di un test del rotore è stata ripetuta in isolamento e la suite completa
  successiva è passata, senza modificare il controller né i limiti HTTP.
- ZIPAPP e wheel aggiornati sono stati eseguiti fuori dall'albero dei sorgenti; i due APK
  debug verificano la firma v2. SHA256SUMS coincide con i quattro pacchetti. Il bundle
  attuale coincide byte per byte tra wheel, APK dedicato e asset Android/iOS.
  RadiCodex conserva il suo APK: carica l'interfaccia attuale dall'host HTTPS,
  non incorpora un nuovo motore CAT nella WebView.
- La pubblicazione resta bloccata: HTTPS non dispone di credenziali e SSH rifiuta
  l'autenticazione publickey. Si è verificata la chiave ufficiale di github.com in un file
  isolato, senza modificare i profili SSH né disattivare il controllo dell'host.

Questi incrementi non concludono CW attivo, WSJT-X attivo/broker CAT, agente Android
USB OTG indipendente, firma iOS/produzione né accettazione fisica multipiattaforma.

## Lingue dei controlli operativi

Frequenza/modo e potenza/accordatore usano il selettore ES/EN/FR/PT del client
condiviso, inclusi errori e avvisi di sicurezza. Cambiare lingua conserva
letture, valori modificati, limiti e permessi; non rimonta i controlli né emette
richieste CAT. I riferimenti tecnici collegati mantengono la loro lingua originale.

Verifica: **72 test del client**, lint e TypeScript/Vite corretti;
sei nuovi casi verificano i cambi di lingua con SUB senza modo e il limite
di 200 W dell'FTDX101MP, senza alterare le restrizioni. Wheel reinstallato fuori dall'albero
dei sorgenti e APK dedicato ricompilato con lint e firma debug v2 verificati.
Il bundle coincide per SHA256 in wheel, APK e asset Android/iOS; SHA256SUMS
viene aggiornato per i due pacchetti interessati. ZIPAPP e APK RadiCodex non cambiano.
Non si attribuisce compilazione iOS, accettazione fisica né firma di produzione.

## Comandi WSJT-X limitati

L'agente e l'host incorporano un POST autenticato per Replay e Halt Tx,
esclusivamente con `--enable-wsjtx-safe-commands` locale. La console condivisa
web/Android/iPhone/iPad offre entrambe le azioni in ES/EN/FR/PT. Non ci sono avvio TX,
Reply, Free Text né Configure; il broker CAT e l'operazione digitale completa
restano in sospeso. Consulta [attivazione e limiti UDP](../../../remote-station/docs/agente-cat-wsjtx.md).

I [dispositivi di stazione](../../../remote-station/docs/dispositivos-estacion.md)
(relè Digital Loggers e Waveshare Modbus, rotori DCU-1/Rotor-EZ/RT-21)
si comandano con conferma, non commutano radio/amplificatore in trasmissione
e l'arresto è sempre consentito. Percorsi di segnale e apparati senza protocollo pubblico: "pendiente de fuente".

La prima origine loopback Heartbeat/Status resta fissata fino al riavvio
dell'agente. Si rifiutano origine diversa, istanza scaduta/chiusa, campi non
ammessi e ID ripetuti; Replay ha un limite di una richiesta al secondo.
Questo non autentica il processo WSJT-X. La consegna dichiara sempre
`sent_unconfirmed` e non conferma l'arresto RF; la UI richiede una nuova interrogazione
dopo un errore, senza ritentativi. Mantenere le protezioni fisiche e verificare l'RX.

Verifica: **228 test Python** e **74 del client** corretti,
incluso POST tramite due collegamenti TLS validati, CORS e rifiuto di una risposta
che pretenda di confermare l'arresto RF. Ruff, lint, TypeScript/Vite e 53 risorse
generate corretti. Un timeout della diagnostica Workspace nell'esecuzione
concorrente è stato ripetuto in isolamento e poi nella suite completa con due
worker; entrambe sono passate senza modificare quel test né i suoi limiti.

Wheel e ZIPAPP eseguiti fuori dall'albero dei sorgenti; APK dedicato con build,
lint e firma debug v2 corretti. Bundle identico in wheel/APK/asset Android/iOS
e SHA256SUMS aggiornato. Revisione di sicurezza limitata a questo incremento
e ai suoi helper di autenticazione/TLS: nessuna vulnerabilità confermata.
Non certifica tutto il prodotto, WSJT-X in esecuzione reale né l'hardware.

## Impostazioni di menu da remoto

Il modello condiviso (`radio-settings.cjs`, `data/radio-settings-catalog.json`) elenca, per radio,
ogni impostazione con id, tipo, intervallo, comando di lettura/scrittura e fonte. L'agente Node espone
`GET /api/settings`, `GET /api/settings/value?id=` e `POST /api/settings`; solo l'FTX-1 ha
una mappa di menu EX con fonte (`ftx1-menu.js`). Ogni scrittura richiede il ruolo operatore, legge il valore
attuale come copia, convalida l'intervallo, scrive, rilegge e confronta, e ripristina la copia in caso di differenza.
È rifiutata durante la TX, una sola scrittura alla volta, con limite di frequenza e registro di audit.
Calibrazione, reset, regione/limiti TX, velocità/stop bit/timeout CAT e porte USB non vengono mai scritti.
Ciò che non ha fonte compare come «pendiente de fuente» in sola lettura; le radio solo codeplug
rimandano all'editor desktop. Non trasmettere mai senza carico o antenna adattata.

### Scrittura di tutti i menu e sblocchi del titolare

Tutti i menu supportati si possono scrivere. Se il manuale dà un intervallo, viene verificato;
altrimenti il valore deve avere la stessa forma di quello attuale della radio (stessa lunghezza, cifre
dove c'erano cifre, senza `;` né `\`). Ogni scrittura senza intervallo è segnata "non verificata su
questa radio": copia, scrittura, rilettura e ripristino se non coincide. Su Elecraft (K3/K3S/KX3/KX2)
la radio non verifica l'intervallo di `MP`: l'agente ammette solo 000-255 e non scrive mai se il menu
è aperto sulla radio.

Le impostazioni a rischio restano chiuse, per gruppi: `tx-region` (limiti e bande TX), `tx-safety`
(TOT, PTT, lineare, transverter, toni di prova), `link-serial` (velocità e porte CAT/USB/IP),
`auto-off` (spegnimento automatico), `calibration-reset` (taratura, reset, opzioni), `power`
(potenza) e `keying` (manipolazione, VOX, break-in, accordatore). Solo il titolare della stazione li
apre, modificando il proprio `remote-agent.json` locale, per esempio `"menuUnlocks": ["link-serial"]`;
nessuna API lo cambia. Un gruppo sbloccato è trattato come TX: richiede il permesso di trasmissione e
la scrittura mantiene copia e ripristino. I limiti TX dell'agente (intervalli, inibizione, TX-52,
emergenza) non cambiano con `menuUnlocks`.

Le Icom IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100,
IC-9700 e IC-R8600 hanno una mappa del menu `1A 05` in `data/icom-civ-menus/`, ricavata dalla tabella
dei comandi CI-V di ciascun manuale (`scripts/build-icom-civ-menus.cjs`; i manuali restano in locale). Le
righe con valore a più campi restano in sola lettura. Sono bloccate dagli stessi gruppi e in più: ritardo
TX (protegge l'amplificatore), CI-V/transceive/eco (`link-serial`), TX automatico GPS/dati DV e invio
delle memorie (`keying`), e ogni voce con un'opzione "TX Limit" (`tx-region`). L'IC-7200 non ha tabella.

**Gestore CI-V (USB).** Per scrivere questi menu l'agente v2 mette un gestore CI-V davanti a Hamlib: apre la
porta COM (DTR e RTS bassi salvo `dtr_state`/`rts_state=ON`) e Hamlib entra da
`rigctld -r 127.0.0.1:<port>`. Una sola coda, un comando alla volta sul cavo; la fine TX passa davanti a
tutto, e un inizio TX di Hamlib attende al massimo 1 s la fine di una scrittura di menu (altrimenti la
scrittura viene abbandonata senza ripristino alla cieca e registrata). Prima di scrivere la radio deve
rispondere a `1C 00` che è in RX; poi si rilegge e, se non coincide, si ripristina. Escono solo trame
`1A 05` della mappa. Si usa con Icom via USB con mappa, PTT via CAT (non `ptt_type=RTS/DTR`) e il modulo
`serialport` installato; altrimenti l'avvio non cambia, i menu restano in sola lettura e il registro dice il
motivo (`ptt-line`, `no-serialport`, `no-map`...). `civaddr=0x..` in `setConf` cambia l'indirizzo CI-V.
Ciò che fa Hamlib (frequenza, modo, PTT) conta come validato; le scritture `1A 05` restano "non verificate
su radio reale" fino a una prova con il titolare presente:
`RADICODEX_HIL_ICOM=COMn RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs`
(legge 3 impostazioni, ne cambia una e la riporta; non trasmette mai). Gli installer includono `serialport` (Windows, macOS e Linux; per FreeBSD non esiste e lì Hamlib apre ancora la porta).

L'agente Python (`remote-station/bricoham_station_agent/menu_settings.py`) espone lo stesso modello per il
FTX-1 tramite `POST /api/v1/radio-settings` (`menu_list`, `menu_read`, `menu_write`); la scrittura richiede
`menu_write_enabled: true` in `--radio-settings-config` (disattivato di default) e il pannello React lo mostra.
Le voci «MAX POWER», REGION/LIMITI TX, CALIBRAZIONE, reset, CAT, USB/TUN-LIN, AUTO POWER OFF e
TX timer sono in sola lettura; una risposta `?;` significa «non disponibile», non un valore. Le
risposte reali del banco (`EX0104133;`, `EX030503100;`, `EX050109;` -> `?;`) sono fixture di test.
IC-705: l'app Android (schermata Radio, CI-V USB, pulsante «Impostazioni della radio (CI-V)») legge e modifica le
impostazioni `1A 05 <sub>` della guida CI-V dell'IC-705 rev. 6 (pp. stampate 2 e 5-8; la guida è locale e mai
versionata) con la stessa scrittura sicura (`RigSettings.kt`, tabella verificata con `data/radio-settings-catalog.json`).
Timeout TX, blocco PTT, avvio PTT del tuner, uscite SEND/manipolazione, potenza TX massima, beep di fine banda,
spegnimento automatico, voci del collegamento CI-V/USB e REF adjust sono di sola lettura; le voci composite 0001 e
0046 sono pendiente de fuente. Gli agenti Node e Python elencano il modello dell'IC-705 in sola lettura perché
manca un percorso CI-V grezzo con fonte. Le console web di Android riusano la scheda Impostazioni dell'agente Node.
## Operazione remota estesa

L'agente Node (`remote-agent.cjs` + `remote-ops.cjs`) aggiunge ospiti con token proprio
e permessi per radio (bande e potenza massima applicate nell'agente), un registro TX con
esportazione CSV, spegnimento remoto solo dove c'è una fonte (FTX-1 `PS0`, con conferma),
ascolto pubblico opzionale (disattivato di default), notifiche di aggiornamento firmate
(nessuna installazione senza consenso) e una PWA installabile. Non trasmettere mai senza carico o antenna adattati.

## Lingue senza interrompere i controlli attivi

PTT, rotore, audio RX e il pannello CAT/WSJT-X condividono ES/EN/FR/PT, inclusi
avvisi di sicurezza ed errori locali di trama. I callback di arresto e
rinnovo mantengono la loro identità al cambio di lingua; non si riavvia la lease,
non si invia START/MOVE/STOP né si ricrea il grafico audio per quel cambio.
Le risposte tecniche dell'agente e gli errori esterni conservano il loro formato/lingua.

**89 test del client**, lint e TypeScript/Vite corretti. I nuovi casi
verificano PTT/rotore attivi con rinnovo e arresto successivo, assenza di
nuovi comandi al cambio di lingua, conservazione di AudioContext/nodo/richiesta,
errori di trama traducibili senza riaprire l'audio e selezione CAT conservata.
Anche il microfono TX preparato conserva istanza e sessione al cambio di
lingua; perdere il focus continua a chiuderlo e a richiedere RX.
La verifica iniziale ha rilevato una traduzione visiva differita nell'helper; si
sono separati traduzione e render e callback stabile prima di validare la suite completa.
Wheel reinstallato fuori dall'albero dei sorgenti e APK dedicato ricompilato con lint
e firma debug v2 verificati. Lo stesso bundle compare in wheel/APK/Android/iOS
e SHA256SUMS coincide con i quattro pacchetti. ZIPAPP e APK RadiCodex non cambiano.
Non si attribuisce accettazione fisica/mobile né compilazione/firma iOS.

## SDRangel nella stazione

Collega il ricevitore SDR al computer della stazione, accedi al pannello con il PIN e apri **Ajustes → SDRangel: receptor y espectro**. Scegli la radio e premi **Instalar y activar SDRangel**. Riconosce RTL-SDR, HackRF, Airspy e Airspy HF+. Un SDRplay richiede prima l'API di sdrplay.com.

| Sistema | Che cosa fa l'agente | Finestra |
|---|---|---|
| Windows | Scarica la versione ufficiale 8.4.0 (424 MB), ne verifica l'impronta SHA-256, la installa e aggiunge il driver WinUSB del ricevitore | Sì |
| Ubuntu 22.04, 24.04 e 26.04 con desktop (PC); Ubuntu 26.04 (ARM a 64 bit) | Scarica il pacchetto ufficiale 8.4.0, ne verifica l'impronta, lo installa e dà accesso al ricevitore | Sì |
| Debian testing, Kali e altri con `sdrangel` nel proprio repository | Installa il pacchetto del sistema e dà accesso al ricevitore | No |
| macOS 15 o successivo con processore Apple | Scarica l'applicazione ufficiale 8.4.0 (542 MB), ne verifica l'impronta e la copia nelle applicazioni del tuo utente. Non serve alcun driver | Sì |
| Altri Linux, Raspberry Pi OS stabile, FreeBSD e Mac Intel | Non installa nulla. Installa tu SDRangel e premi il pulsante: l'agente lo apre e lo configura | Dipende dal pacchetto |

Windows e Linux chiedono una volta il permesso di amministratore sullo schermo del computer. Un Linux senza schermo non può mostrarlo: installa `sdrangel` dal terminale e poi premi il pulsante. Il pacchetto `radicodex-station` dà già accesso ai ricevitori; scollega il ricevitore e ricollegalo dopo l'installazione.

Da quel momento SDRangel si apre e si chiude con la stazione. L'agente apre il ricevitore, segue la frequenza della radio e mostra lo spettro nella console degli operatori. L'API e lo spettro di SDRangel ascoltano solo su `127.0.0.1`.

SDRangel e FoxSDR non possono usare lo stesso ricevitore contemporaneamente. L'agente apre solo ricevitori: ciò che trasmetti dalla finestra di SDRangel è fuori dai limiti della stazione. Non collegare il ricevitore senza protezione all'antenna con cui trasmetti.

### Il ricevitore come un'altra radio

In **Radios**, premi **Añadir el receptor SDR**, riavvia l'agente e dai il permesso agli operatori in **Operadores**. Poi scegli `rtl-sdr` in **Ajustes → SDRangel** e attivalo; se SDRangel era già attivo per un'altra radio, disattivalo prima. Gli operatori cambiano frequenza e modo (LSB, USB, CW, AM, FM e FM broadcast) e ascoltano il ricevitore dalla console. Riceve soltanto: l'agente rifiuta ogni tentativo di trasmettere con esso.

SDRangel ha bisogno di un'uscita audio sul computer. L'agente non sceglie mai la scheda audio di una radio, perché quel suono non vada in onda, e nemmeno una scheda USB, perché potrebbe essere di una radio; se non ce n'è un'altra, il ricevitore funziona senza audio. Per non sentirlo sul computer, abbassa SDRangel nel mixer del volume.

## Accesso a FoxSDR

### FoxSDR gestito dall'agente RadiCodex

Su Windows, accedi al pannello con il PIN, apri **Ajustes → FoxSDR**, scegli la radio, accetta la licenza e premi **Instalar y activar FoxSDR**. L'agente scarica la versione ufficiale, ne verifica l'impronta SHA-256, la installa per il tuo utente, attiva la sua pagina web solo su `127.0.0.1` e la avvia. Da quel momento FoxSDR si apre e si chiude con la stazione. FoxSDR è gratuito solo per uso non commerciale e richiede un ricevitore SDR, collegato al PC o via rete.

Su Linux, o se preferisci farlo a mano, installa l'eseguibile ufficiale di FoxSDR e apri FoxSDR una volta con l'account dell'agente. In **EXTEND → Web access**, abilita HTTP su `127.0.0.1` e scegli la porta. Chiudi FoxSDR e registra l'eseguibile dalla cartella di RadiCodex:

```sh
node remote-foxsdr.cjs "<directorio-configuración-agente>" "<ruta-ejecutable-foxsdr>" 8080 "<id-radio>"
```

Sostituisci la porta con quella selezionata in FoxSDR. Il programma di installazione dell'integrazione salva `foxsdr-service.json` nella configurazione dell'agente. Al successivo avvio, l'agente centrale avvia FoxSDR se la radio appartiene alla stazione e ne arresta il processo alla chiusura. La console web LAN e Desktop interrogano il ricevitore in **Impostazioni → FoxSDR** tramite la loro sessione RadiCodex. Il pannello attuale mostra stato, frequenza, modo e segnale.

Questa modalità richiede una sessione grafica per l'eseguibile di FoxSDR. Su Windows, avvia l'agente dalla sessione dell'utente. Su Linux, la sessione che esegue l'agente deve avere accesso al server grafico e all'SDR. Il modulo registra un eseguibile installato separatamente. [Distribuzioni ufficiali di FoxSDR](https://github.com/wonderingStars/foxsdr/releases).

### Ospitare l'agente RadiCodex dentro FoxSDR

Il [modulo nativo RadiCodex](../../../integrations/foxsdr/README.md) viene caricato in FoxSDR e aggiunge un proprio pannello. L'agente centrale viene avviato e arrestato da FoxSDR. L'agente mantiene il proprio processo Node separato, collegato al modulo tramite una pipe di controllo che richiede la chiusura quando FoxSDR lo scarica.

### Pannello nativo di ricezione

1. Sul computer dell'agente centrale multioperatore, avvia FoxSDR e attiva **EXTEND → Web access** su `127.0.0.1`. Usa una porta dedicata.
2. Imposta `RADICODEX_FOXSDR_PORT` con quella porta e `RADICODEX_FOXSDR_RADIO` con l'identificatore della radio che deve abilitare la lettura. Riavvia l'agente con queste variabili nel suo ambiente.
3. In Desktop o nel client web dell'agente in LAN, abbina la stazione e apri quella radio. In **Impostazioni → FoxSDR → Interroga FoxSDR** vengono mostrati stato, frequenza, modo e livello. L'agente interroga l'endpoint locale e il client mantiene il trasporto autenticato di RadiCodex. Per la radio assegnata è richiesto il permesso di ascolto.

Il pannello usa il contratto `GET /api/status` di FoxSDR e mostra la telemetria di ricezione. Audio, spettro, sintonia e il confezionamento dell'eseguibile FoxSDR restano fuori da questa implementazione. [Codice sorgente dell'endpoint](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

In FoxSDR, attiva **EXTEND → Web access** e copia l'URL mostrato. Incollalo in **FoxSDR** nel pannello dell'agente o nel client desktop. Entrambi accettano HTTP per un servizio in loopback sul PC in cui si apre la pagina, oppure HTTPS per accedere da un altro computer. FoxSDR mantiene la propria sessione e presenta controlli, audio e spettro in un'altra scheda. [Manuale di FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/MANUAL.md).

In OpenWebRX+, imposta `foxsdrUrl` nel plugin RadiCodex per mostrare lo stesso accesso HTTPS. OpenWebRX+ mantiene la propria sorgente SDR. Condividere I/Q, sincronizzare la sintonia e applicare i permessi RadiCodex alle azioni interne di FoxSDR richiedono un'integrazione aggiuntiva.

### Requisiti per incorporare FoxSDR

L'interfaccia web di FoxSDR pubblica `X-Frame-Options: DENY` e `frame-ancestors 'none'` nel documento principale. Queste intestazioni impediscono di montare l'interfaccia originale in un pannello dell'agente, del desktop o di OpenWebRX+. FoxSDR usa inoltre un cookie di sessione `SameSite=Strict`, quindi un pannello ospitato su un altro sito deve verificare l'accesso oltre al caricamento del documento. [Server web di FoxSDR, revisione consultata](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

| Componente | Progetto dell'integrazione incorporata |
| --- | --- |
| Agente RadiCodex | Eseguire FoxSDR sul computer che ha l'SDR. Servire la sua interfaccia su un'origine HTTPS dedicata. Per incorporarla, usare una build di FoxSDR con elenco esplicito di origini padre e autorizzare solo quell'origine nel `frame-src` dell'agente. |
| RadiCodex Desktop | Usare una vista nativa isolata, con FoxSDR come documento principale di quella vista e una propria sessione. Il client attuale serve la sua interfaccia nel browser locale, quindi questa opzione richiede un contenitore desktop. Può usare il FoxSDR ospitato dall'agente anche da macOS. L'upstream documenta build di FoxSDR per Windows e Linux. |
| OpenWebRX+ | Montare un modulo del ricevitore che carichi il pannello di FoxSDR quando entrambi i servizi sono sullo stesso sito HTTPS, con origini diverse, e FoxSDR autorizza espressamente l'origine di OpenWebRX+. Provare l'accesso con il cookie reale. Il modulo di interfaccia e la sorgente I/Q di OpenWebRX+ sono componenti distinti. |

Per accettare il pannello integrato occorre provare accesso e uscita dentro il pannello, l'audio dopo l'interazione dell'utente, i permessi di sintonia, la riconnessione e il blocco quando il pannello viene caricato da un'origine estranea. Per il desktop occorre verificare questi flussi con l'applicazione pacchettizzata su Windows, Linux e macOS. [Compilazione di FoxSDR](https://github.com/wonderingStars/foxsdr/blob/main/docs/BUILDING.md).

Per Hermes‑Lite 2 con scheda N2ADR, la [guida all'accordatore LDG AT-1000 Pro II](../../../remote-station/docs/hardware/network-radio-protocols.md#acoplador-ldg-at-1000-pro-ii-con-hl2-io-board) descrive il cablaggio, il ponte Thetis proposto e la validazione dell'accordo remoto.

## (tr)uSDX: audio sullo stesso cavo USB

La (tr)uSDX non ha una scheda audio, ma dal firmware 2.00t può inviare e ricevere audio dalla porta CAT. **Provato con una (tr)uSDX reale e un carico fittizio: controllo, audio ricevuto, un tono di 12,6 secondi e l'arresto. Mancano un segnale reale con antenna, la voce e un FT8 decodificato da un'altra stazione.**

1. Nel pannello aggiungi la radio «DL2MAN (tr)uSDX» via USB, a 115200 baud.
2. Nell'ingresso audio RX dell'agente compare `cat:usb`. Lascialo così: vale per ricevere e per trasmettere.
3. Salva e riavvia l'agente. Serve ffmpeg, come con qualsiasi altra radio.

- **Un solo proprietario della porta.** L'agente apre la COM con DTR e RTS bassi e Hamlib passa da lì. Non aprire un altro programma sulla stessa porta.
- **Altoparlante.** Mentre qualcuno ascolta dalla stazione, l'altoparlante della radio è muto. Poi torna attivo.
- **Modi.** Voce, FT8 e FT4 escono con la radio in USB o LSB; non ha il modo DATA. La qualità è di 8 bit.
- **Fine della trasmissione.** L'agente ripete l'ordine di ricevere finché torna ad arrivare l'audio della radio, che lo invia solo in ricezione, anche se il cavo viene scollegato e ricollegato. **Se il cavo si stacca durante la trasmissione, la radio può continuare a trasmettere: spegnila.** Il suo CAT non documenta alcun limite di tempo.
- **Nessuna misura di ROS.** La radio non la fornisce via CAT, quindi l'agente non può interrompere con ROS alto. Prova con un carico fittizio o con un'antenna già accordata.
- **Se non c'è audio**, guarda il registro: `no-serialport` (manca il modulo `serialport`), `baud` (la velocità non è 115200) o `ptt-line` (il PTT è su RTS o DTR).

Le idee di questa sezione vengono da [truSDX-Linux](https://github.com/miltonics/truSDX-Linux) (MIT, SQ3SWF, PE1NNZ e collaboratori) e dalla [documentazione di DL2MAN](https://dl2man.de/5-trusdx-details/).

## QMX e QMX+: pannello proprio, toni e CW

Parte di questo codice viene da [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG, GPL-3.0). La lettura è verificata su una QMX vera con firmware 1_04_010 (frequenza, modo, S-meter, schermo, orologio e menu); **anche l'FT8 e l'FT4 sono stati trasmessi con questa radio (fino a 3,7 W su 14,200 MHz, su carico fittizio); voce e CW sono provate solo con una radio simulata**.

- **Modo e strumenti.** L'agente legge dalla radio stessa modo, S-meter, potenza, ROS, volume e guadagno RF, perché Hamlib non li dà per questa radio. La protezione ROS ora funziona con la QMX.
- **Pannello della QMX** (scheda Radio): schermo della radio, CW decodificato dalla radio, attenuazione dell'AGC, protezione ROS, RIT, posizione GPS e orologio. Applicare il RIT e mettere l'orologio in ora UTC richiedono il controllo. La protezione ROS è solo mostrata: si toglie sulla radio, dopo aver controllato l'antenna.
- **CW.** Il testo esce dal manipolatore della radio (`KS` e `KY`), con la radio in CW. Funziona con l'impostazione «KY TS480» attiva o no: l'agente la rileva e usa il formato giusto. La CW remota è disattivata: in **Transmisión**, spunta **Permitir CW remota** (Consenti CW remota) e premi **Activar TX**.
- **FT8 e WSPR senza cavo audio.** In modo DATA la QMX genera i toni via CAT. FT4 richiede un'uscita audio, perché i suoi toni sono troppo corti; la scheda audio della QMX sul PC non deve essere silenziata e deve stare al 100 %, perché sotto l'80 % la radio non dà potenza (una «E» lampeggia sullo schermo). Il preflight passa da solo a CW o DATA per ogni prova e alla fine torna al modo precedente. La QMX non comunica la potenza impostata, quindi la stazione conta quella nominale: il limite del preflight e quello dell'operatore devono essere uguali o superiori.
- **Interruzione di sicurezza.** In trasmissione l'agente attiva il limite CAT della radio: se il PC o l'USB non rispondono più, la QMX torna da sola in ricezione dopo 5 secondi. Serve il firmware 1_02_006 o successivo.
- **Voce via USB.** Nel menu della radio, **SSB → Input** deve essere su **Auto** o **USB**. Con «Ext. mic» la radio trasmette il microfono e ignora l'audio del PC.
- **Blocco per ROS.** Se la QMX misura un ROS sopra il suo limite, si blocca e non dà più potenza. Finché dura, la stazione non trasmette e lo segnala. Controlla l'antenna o il carico e togli il blocco sulla radio: spegnila e riaccendila, oppure entra nel suo menu ed esci.

Con qualsiasi radio:

- **WSPR** (scheda Digitali): scrivi nominativo, locator di 4 caratteri e potenza in dBm, per esempio `EA5XXX IM98 37`. Ogni pressione trasmette una sola volta, circa 110 secondi di seguito. Non c'è un beacon automatico. Vale la convalida FT8 del preflight.
- **Decodificatore CW** (scheda CW): legge nel browser il CW dell'audio ricevuto.
- **Copia delle impostazioni** (scheda Radio): salva in un file le impostazioni modificabili e le ripristina in seguito. Prima di scrivere mostra le modifiche e chiede conferma. Potenza e impostazioni di password o Wi-Fi non sono incluse.

<!-- remote-parity:start -->
## Parità delle funzioni remote per radio

La matrice `data/remote-feature-parity.json` elenca ogni radio del catalogo remoto e ogni profilo Android rispetto alle funzioni di base. Una funzione contrassegnata ✔ o ◐ cita file sorgente esistenti; ✖ significa «pendiente de fuente» (senza fonte) e le console la mostrano disattivata con il motivo. Il software non trasmette mai senza un'azione esplicita dell'operatore, con limite di tempo, arresto di emergenza e interruzione per ROS alto; non trasmettere mai senza carico adattato o antenna.

✔ disponibile · ◐ parziale · ✖ pendiente de fuente (senza fonte) · – non applicabile

| Radio | Collegamento | Freq./modo | VFO/split | PTT | S-meter | Misure TX | Tune | Audio RX | Audio TX | Waterfall | Rotore | Accord./ampl. | Impostazioni |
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

## Misure normalizzate e verifica dell'accordo

`remote-meters.cjs` + `data/remote-meter-model.json` sono il modello unico delle misure
(S, PO, SWR, ALC, COMP, ID, VDD) per lo shack Node, la console React (`meterModel.ts`),
Android (`MeterModel.kt`) e Python (`ftx1_cat.py`). Le scale FTX-1 sono citate dal manuale CAT 2508-C
(RM/SM) e da bg7nzl-ftx1ctl; sono stime non calibrate. PO è scalata solo con la testa da campo
(`PC1`); con l'SPA-1 (`PC2`) resta «pendiente de fuente». La temperatura non ha fonte.

L'accordo (AC interno 20 s, ATAS 45 s) usa una macchina a stati: richiesta dell'operatore, conferma per rilettura,
attesa con limite, SWR finale e TX0 verificato per rilettura. Il risultato (successo/errore/timeout/non verificato) è mostrato
nella console. Su ATAS, se la radio non ha indicato che il sintonizzatore lavorava (`evidence(false)`) e l'SWR non è alto, l'esito è `unverified` (motivo `no-tune-evidence`, testo «Sintonia non verificata»), mai un successo. Se TX0 non è confermato
per rilettura, l'esito diventa errore (`tx-stuck`). `bricoham_remote_station/tune_check.py` è
lo specchio Python di `TuneCheck`; oggi solo il suo test (`test_tune_check.py`) lo esercita. Viene rifiutato se la potenza configurata supera 10 W (`TUNE_POWER_MAX_W`): l'operatore
deve abbassarla; non viene mai abbassata automaticamente. Anche il G TUNE di Hamlib ha un limite.
Non trasmettere mai senza carico adattato o antenna collegata.
I test di questa estensione non sono stati eseguiti in questo ambiente.

## Sicurezza TX del Remote shack (Node)

Livello documentato in [ARCHITECTURE.md](ARCHITECTURE.md#stazione-remota-e-sicurezza-tx) e
[MAPA-TECNICO-PROYECTO.md](../../MAPA-TECNICO-PROYECTO.md#mapa-de-módulos-diagrama-de-dependencias).
Il software non trasmette mai da solo; PTT off ha la precedenza su qualsiasi altra azione.

- **TX disattivata per impostazione predefinita** (`txEnabled`): l'agente rifiuta PTT, accordo e CW (HTTP 403,
  `tx-disabled`) prima di inviarli alla radio. Si attiva solo sul computer della stazione, con `"txEnabled": true` in
  `remote-agent.json` o con `--allow-tx`; nessun client può cambiarla. Spegnere il PTT è sempre consentito. In
  un'installazione esistente, la TX resta disattivata finché il proprietario non la attiva. Non influisce sul PTT né
  sul VOX della radio stessa. L'agente Python è indipendente e ha le proprie impostazioni.
- **Fuori banda** (`remote-txsafety.cjs`, `txRanges` in `~/.radicodex/remote-agent.json`, un elenco di
  `{ startHz, endHz }`): lo spettro occupato (`occupiedSpan`, larghezza della radio o una predefinita secondo
  il modo) deve rientrare in un intervallo. Senza intervalli configurati non interviene (`not-configured`). Una frequenza o un
  modo sconosciuti rifiutano un nuovo passaggio in TX (HTTP 409, `tx-range-unknown`/`tx-out-of-band`); uscire dalla
  banda interrompe un'emissione dell'agente. Durante una sintonia il modo riportato dalla radio non viene valutato.
  L'agente Python ha l'equivalente in `bricoham_station_agent/txsafety.py` (`tx_ranges`, usato da `ptt.py`).
- **TX orfano**: `OrphanWatch` rilascia un'emissione dell'agente senza titolare del lease dopo due
  osservazioni consecutive, oltre all'heartbeat (1 s) e ai limiti di TX e sintonia.
- **VOX** (`remote-vox.js`): si arma solo con un'azione esplicita nella sessione, usa lo stesso percorso di
  PTT, heartbeat e lease del pulsante e si disarma in caso di rifiuto, caduta, perdita di controllo o di collegamento, blocco o
  pagina nascosta. Non viene salvato. Soglia e ritardo limitati (0,02-0,5 e 250-2000 ms).
- **Processore vocale** (`remote-speech-proc.js`, `txProcessing.ts` nella console React): disattivato per
  impostazione predefinita, impostazioni limitate e tetto fisso di −1 dBFS; le impostazioni si salvano solo come preferenza locale.
- **Amplificatori** (`station-amplifier-drivers.cjs`, specchio `amplifier_drivers.py`): KPA, Expert, ACOM e
  Gemini implementati da fonte e non provati su hardware. Non trasmettono né spengono mai l'apparato; ogni
  passaggio in STANDBY viene riletto e, se non confermato, OPERATE resta bloccato.
- **Chiusura dell'agente**: `close()` attende (tetto `stopStepMs * 5 + 500` ms) un arresto in corso e ripete
  una volta la sequenza di arresto completa prima di rilasciare `rigctld`.

Le protezioni software non sostituiscono gli interblocchi fisici. Verifica sempre la RX sulla radio.

## Cascata remota del segnale ricevuto

`spectrum-core.js` (interfaccia del Node remote shack, quindi la WebView Android) e `spectrum.ts` (console web React, quindi il client di stazione remota Android) calcolano una FFT dell'audio RX che arriva già dal canale autenticato `/api/audio` o `/api/v1/audio`; non si apre un secondo ascoltatore audio e non c'è nuovo traffico di rete. Disegnano al massimo 25 righe/s su un canvas fisso da 640 px, con scala dB, tavolozza, pausa e intervallo regolabile. Lo scope nativo della radio si usa solo dove esiste una fonte: `drivers/icom_scope.py` e `SpectrumCore.createScopeAssembler` implementano il frame `27 00` secondo `third_party/ftx1/rigplane-rigplane-core/docs/api/scope.md` (MIT, che cita le guide CI-V di IC-705/7300/7610/9700), e `SerialCat.scope_stream` (agente Python) lo legge live solo su IC-705, IC-7300, IC-7300MK2, IC-7610, IC-905 e IC-9700 (i sei con `27 00`/`27 10`/`27 11` nei profili rigplane; guida CI-V IC-705 pp. 27-28; solo ricevitore principale): attiva lo scope con `27 10 01` e l'uscita con `27 11 01`, riassembla `27 00` a 10 frame/s e 30 s al massimo e la disattiva sempre con `27 11 00` (comandi da `commands/scope.py`, `scope_data_output`; solo ricezione, mai PTT) e la serve su `GET /api/v1/cat/scope?seconds=&fps=` (NDJSON, autenticato). L'agente Node parla con rigctld, che non consegna frame non richiesti: resta «fonte in sospeso» e usa la cascata audio. Un clic sulla cascata sintonizza solo in USB/LSB/PKTUSB/PKTLSB tramite il percorso di frequenza esistente (RF = dial ± tono); non esiste alcun nuovo percorso TX. Non trasmettere senza antenna o carico adattato.

| Radio | Collegamento · fonte | Scope nativo via CAT | Cascata audio | Clic per sintonizzare |
| --- | --- | --- | --- | --- |
| Icom IC-705 | usb/lan/wifi · catalog + `icom_civ.py` + `Profile.kt` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7100 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7200 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7300 | usb · catalog + `icom_civ.py` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7300MK2 | usb · catalog + `icom_civ.py` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7410 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7600 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7610 | usb/lan · catalog + `icom_civ.py` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7700 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7760 | usb/lan · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7800 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7850 | usb/lan · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-7851 | usb/lan · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-905 | usb/lan/wifi · catalog + `icom_civ.py` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-9100 | usb · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| Icom IC-9700 | usb/lan · catalog + `icom_civ.py` | ok (agente Python); Node fonte in sospeso | ok (con audio) | SSB |
| Icom IC-R8600 | usb/lan · catalog + `icom_civ.py` | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-6400 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-6400M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-6600 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-6600M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-6700 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-8400 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-8400M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-8600 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio FLEX-8600M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio AURORA-510 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio AURORA-510M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio AURORA-520 | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| FlexRadio AURORA-520M | lan/wifi · catalog | fonte in sospeso | ok (con audio) | SSB |
| Kenwood TS-590S | usb · catalog + `kenwood_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Kenwood TS-590SG | usb · catalog + `kenwood_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Kenwood TS-890S | usb · catalog + `kenwood_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Kenwood TS-990S | usb · catalog + `kenwood_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-710 | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-991A | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX10 | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX101D | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX101MP | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX3000 | usb · catalog + `yaesu_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-891 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-991 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-450 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-450D | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-950 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FT-2000 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX1200 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX5000 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTDX9000 | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| Yaesu FTX-1 | usb · catalog + `ftx1_cat.py` + `Profile.kt` | fonte in sospeso (`SS` sono impostazioni, non campioni) | ok (con audio) | SSB |
| Elecraft K3 | driver `elecraft_k3s_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Elecraft KX3 | driver `elecraft_k3s_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Elecraft KX2 | driver `elecraft_k3s_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Elecraft K3S | usb · catalog + `elecraft_k3s_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| Elecraft K4 | usb/lan/wifi · catalog + `elecraft_k4_cat.py` | fonte in sospeso (dB/bin via Ethernet, protocollo non pubblicato) | ok (con audio) | SSB |
| QRP Labs QMX | usb · catalog + `qmx_cat.py` + `Profile.kt` | fonte in sospeso | ok (con audio) | SSB |
| QRP Labs QMX+ | usb · catalog + `qmx_cat.py` | fonte in sospeso | ok (con audio) | SSB |
| QRP Labs QCX | usb · catalog | fonte in sospeso | ok (con audio) | SSB |
| QRP Labs QDX | usb · catalog + `Profile.kt` | fonte in sospeso | ok (con audio) | SSB |
| (tr)uSDX | usb · catalog + `trusdx_cat.py` + `Profile.kt` | fonte in sospeso | ok (con audio) | SSB |
| Hermes Lite 2 | lan · catalog + `hermes_lite_protocol.py` | fonte in sospeso (IQ, non audio) | ok (con audio) | SSB |
| OpenGD77 GD-77 | usb · `opengd77_usb.py` + `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 GD-77S | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 DM-1801 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 RD-5R | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 DM-1801A | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 MD-9600 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 MD-UV380 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 MD-380 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 DM-1701 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 MD-2017 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 DM-32 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| OpenGD77 UV008 | usb · `opengd77_usb.py` | fonte in sospeso | nessun percorso audio | no |
| Yaesu FT-817 | usb · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Yaesu FT-818 | usb · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Yaesu FT-857 | usb · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Yaesu FT-897 | usb · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Kenwood TH-D75 | usb · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Quansheng UV-K5 (BricoHams Satellite) | usb · `Profile.kt` | fonte in sospeso (`firmware/bricohams/spectrum.c` non esporta campioni via UART) | nessun percorso audio | no |
| Radtel RT-950 Pro | ble · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| Radtel RT-S10 | ble · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| AnyTone D878 | nessuna connessione · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
| KISS TNC | rete · `Profile.kt` | fonte in sospeso | nessun percorso audio | no |
## Modalità multioperatore v2 (fase 1, solo ricezione)

La modalità v2 permette a più operatori, ciascuno con i propri client (browser, desktop o Android), di ascoltare una o
più stazioni. **La TX è spenta per impostazione predefinita**: funziona solo se il titolare della stazione l’ha attivata su quella radio e ha dato all’operatore il permesso di trasmettere; altrimenti l’agente la rifiuta («TX no disponible en este modo.»). Gli arresti (PTT, rotore, accessori) sono sempre accettati da
qualsiasi sessione valida.

- **Attivazione.** Si fa sul PC della stazione, nella pagina di amministrazione locale, con un PIN di amministratore.
  L’attivazione salva una copia, crea la stazione con l’apparato attuale e lascia la TX spenta.
- **I client attuali perdono l’accesso.** Il token del proprietario e i link ospite della modalità precedente smettono di
  funzionare. Ogni client si registra di nuovo con un link monouso (scade in 5 minuti) e l’amministratore verifica sul
  PC che il numero di 6 cifre coincida con quello del client.
- **Copie.** Sono cifrate con una password. Per impostazione predefinita non includono la chiave privata dell’agente.
- **Ripristino.** Solo sul PC e con l’agente fermo. Tutti i client restano sospesi finché l’amministratore non li
  conferma, la TX resta spenta e una copia vecchia non restituisce l’accesso a un client revocato.
- **Tornare alla modalità precedente.** Ripristinare sul PC la copia fatta all’attivazione della modalità v2, con la TX
  spenta. Viene creato un nuovo token del proprietario (quello vecchio non è nella copia) e gli ospiti non tornano:
  vanno invitati di nuovo.
- **Protezione delle chiavi.** Ogni client ha una chiave per agente che non lascia il dispositivo: su Windows protetta
  con DPAPI; su Linux e macOS in un file leggibile solo dall’utente (0600); su Android nell’Android Keystore (non
  esportabile). Rimuovere una stazione cancella la sua chiave.
- **Cambio di indirizzo.** Il client riconosce l’agente dalla sua chiave, non dall’IP. Se l’indirizzo cambia, lo si
  corregge nel client e la registrazione resta valida. Un dispositivo con un’altra chiave al vecchio indirizzo non
  riceve alcun dato.
- **Avviso.** L’agente accetta solo connessioni dalla sottorete della LAN scelta, ma **non rileva inoltri da un altro
  dispositivo della stessa LAN** (per esempio un router o un PC che inoltra porte da Internet). Non esporre la porta
  dell’agente fuori dalla LAN.

## Modo multioperatore v2: più apparati (fase 2a, la TX resta non attivabile)

> Nota: questa sezione descrive la fase 2a. La TX ora si può attivare per apparato dal pannello; vedi «Trasmissione remota (v2)».

Dalla fase 2a, una stazione v2 può avere **più apparati** e il PC può servire **più stazioni**. Un processo centrale gestisce i client e ogni apparato funziona in un proprio processo interno, con il proprio `rigctld` su una porta libera di `127.0.0.1`. **La TX resta non attivabile:** il centrale la rifiuta sempre nell’uso normale, anche se l’operatore ha il permesso di trasmettere. Le fermate (PTT, CW, rotore, accessori) sono sempre accettate.

- **Apparati.** Si dichiarano in `remote-station.json` con `radios: [{ id, model, path, baud, setConf }]`. Senza questo elenco si usa la radio configurata con id `main`. Le Icom via LAN funzionano tramite un `rigctld` esterno (ad esempio quello di wfview) all’indirizzo `netAddress`: la stazione si connette a esso e non lo avvia né lo chiude. **FlexRadio (SmartSDR) non è supportato in modalità multioperatore.**
- **Stati di ogni apparato.** `unknown` all’avvio, `rx` solo dopo aver confermato la ricezione con due letture fresche del PTT, `rx-only` se il PTT non può essere letto in modo affidabile, `tx`, `offline` se il suo processo o il suo `rigctld` non risponde, e `blocked` se una fermata non è stata confermata. Un apparato `blocked` viene sbloccato solo dall’amministratore, e solo dopo aver confermato la ricezione.
- **Controllo.** Ogni apparato ha al massimo un operatore con il controllo, e ogni client controlla al massimo un apparato. Il controllo si mantiene finché il client resta connesso, anche se ascolta soltanto; senza alcuna connessione per 30 s viene revocato. Al rilascio, prima si conferma la ricezione.
- **Gruppi di risorse.** Gli apparati che condividono antenna, amplificatore, accordatore, alimentatore o un’altra risorsa formano un gruppo, e in un gruppo non trasmettono mai due alla volta. Se non si sa cosa condivide un apparato, va nel gruppo comune. Solo l’amministratore può dichiarare un apparato isolato. Un apparato `offline`, `unknown`, `rx-only` o `blocked` blocca la TX di tutto il suo gruppo.
- **Uso in presenza.** Se qualcuno trasmette dalla radio fisica, il sistema **non lo interrompe mai**: si blocca la TX remota di tutto il suo gruppo, si interrompe qualsiasi TX remota su un altro apparato del gruppo e, al termine, il gruppo attende che ogni apparato confermi la ricezione. Le protezioni dell’apparato (ROE alta, `rigctld` bloccato) invece interrompono sempre.
- **Cosa fa l’amministratore** (pagina locale, solo sul PC della stazione, con il PIN): revocare il controllo di un apparato (rilasciando prima il PTT), sbloccare un apparato dopo aver confermato la ricezione, marcare o smarcare un apparato come «fisicamente disconnesso» (solo in memoria) e impostare le risorse di ogni apparato. Nulla di tutto questo attiva la TX.
- **Primo PIN.** Per crearlo serve un codice monouso che appare nella console del PC e nel file `admin-setup-code.txt` della cartella di configurazione (può leggerlo solo il tuo utente). Cinque codici errati lo invalidano e ne viene generato un altro.
- **Audio.** Ogni client riceve un solo audio alla volta, dall’apparato che sceglie e solo se ha il permesso di ascolto.
- **Client.** Dal desktop, apri **Radio** nella stazione abbinata e scegli una delle radio assegnate.
  Questa selezione è stata verificata con il client desktop emulato. Android richiede una verifica propria.
- **Assegnazione.** In **Amministrazione → Operatori**, scegli per stazione e radio tra **Nessun accesso**, **Ascolto** e
  **Controllo RX**, e salva. L’amministratore locale gestisce i ruoli con il suo PIN. Ogni operatore applica la stessa
  politica su tutti i suoi client. Le radio aggiunte richiedono un’assegnazione esplicita. I permessi esistenti vengono
  conservati. L’agente filtra le radio prima di mostrarle e verifica il ruolo prima di eseguire comandi CAT.
  Consulta la [matrice QA e lo stato delle richieste](../../QA-RADICODEX-2026-12-09.md).

### Ponte CAT per G106 e Quansheng

Per il G106 e gli UV-K5/UV-K1 con CAT v1/v2, esegui il ponte sullo stesso computer dell’agente. Installa la dipendenza di Node con `npm install --no-save --package-lock=false serialport` se manca nella tua copia.

```powershell
node scripts/native-rigctld.cjs xiegu-g106 COM5 4542
node scripts/native-rigctld.cjs quansheng-uv-k5 COM6 4543 --usb-cdc
```

Esegui ogni comando nella propria console se vuoi usare entrambi gli apparati contemporaneamente. Usa `--usb-cdc` con la porta USB CDC del Quansheng. Con un adattatore seriale convenzionale, ometti questa opzione.

In Amministrazione → Radio, scegli l’apparato e seleziona **LAN / ponte rigctld**. Inserisci `127.0.0.1:4542` per il G106 o `127.0.0.1:4543` per il Quansheng. Salva la configurazione e riavvia l’agente. Il ponte supporta la sintonia in ricezione, la lettura del PTT e, sul G106, la selezione del modo. Il PTT remoto resta disabilitato. La variante G106C è in attesa di verifica fisica.

Il profilo QMX/QMX+ interroga l’identificatore del firmware con il comando CAT di lettura `VN` alla connessione. Se l’apparato risponde, l’identificatore compare accanto al modello nella console. L’interrogazione è riportata nel [manuale CAT di QRP Labs](https://www.qrp-labs.com/images/qmx/manuals/cat_1_03_000.pdf).

Per il TH-D75, verifica che `rigctl -l` elenchi il modello 2059. Hamlib 4.7.2 non lo include. Le build del ramo Hamlib-4.7 che incorporano già il driver lo elencano.

### Inventario CAT di Hamlib

In **Amministrazione → Radio**, filtra per produttore e famiglia e scegli il modello. In seriale, usa **Rileva porte** per scegliere la COM o scrivi il suo percorso. Regola la velocità CAT in modo che corrisponda all’apparato. Per la LAN, indica l’IPv4 e la porta TCP di un ponte compatibile con rigctld. L’IP nativo di una radio richiede un ponte che parli il suo protocollo.

Le voci importate da Hamlib mostrano le capacità dichiarate dal binario. I simulatori, i dispositivi con trasporti che richiedono un adattatore aggiuntivo e i modelli senza lettura CAT confermata compaiono nell’inventario con l’inserimento disabilitato. Il permesso di trasmissione si gestisce separatamente.

L’inventario distribuito si genera con i seguenti comandi dalla radice del progetto. Sostituisci il percorso del binario in base alla tua installazione. L’audit elenca i modelli e interroga le loro capacità, senza aprire la porta CAT.

```powershell
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Abbinamento privato tramite Tor

Requisito della stazione remota. L’agente deve creare e supervisionare un servizio onion v3 con autorizzazione client X25519 e generare un invito QR per quell’indirizzo. Il client Android deve importare l’invito e connettersi tramite Tor. L’invito deve scadere e l’autorizzazione deve poter essere revocata per client.

La prova di consegna deve essere fatta da un client fuori dalla LAN. Il QR Tor va mostrato solo quando il servizio onion è pronto. L’invito LAN attuale appartiene a un flusso diverso e non soddisfa questa prova.

### Turni, prenotazioni e guide

La console include la scheda **Stazione e turni** (coda di attesa e prenotazioni per radio). Guide brevi, in spagnolo:
[condividere la stazione](../../MULTIOPERADOR.md), [copie, ripristino e rinnovo della chiave](../../RECUPERACION.md),
[risoluzione dei problemi](../../TROUBLESHOOTING.md), [prove senza RF](../../pruebas/BANCO.md) e [prove con RF](../../pruebas/RF.md).

## Trasmissione remota (v2)

Da questa versione il titolare può attivare la TX per apparato in una stazione v2 e gli operatori con permesso possono trasmettere dalla LAN o tramite il relay proprio. La TX resta spenta per impostazione predefinita e solo il titolare la apre, dal pannello del PC della stazione. Gli stop (PTT, rotore, accessori) sono sempre accettati. Le protezioni software non sostituiscono un limite di tempo né un taglio fisico nell'apparato stesso.

### Attivare la TX su un apparato (passo per passo)

1. Sul PC della stazione apri il pannello di amministrazione locale (`http://127.0.0.1:8789`) e accedi con il PIN di amministratore. La sessione scade dopo 10 minuti di inattività (si rinnova mentre usi il pannello) e, in totale, dopo 60 minuti; poi occorre accedere di nuovo.
2. In **Radios**, scegli l'apparato e apri la scheda **Transmisión** (Trasmissione). La pagina **Estado** mostra in diretta la frequenza, il modo, se trasmette, la potenza, il ROS e chi usa ogni radio.
3. Indica la **Potenza nominale (W)** (da 1 a 10000). È la potenza massima reale dell'apparato, non quella che vuoi consentire a ogni operatore.
4. Spunta le conferme che ti riguardano (vedi la tabella seguente). Non sono mai preselezionate: vanno spuntate a ogni attivazione.
5. Premi **Activar TX** (Attiva TX). La sezione passa a «TX attivata.» e mostra chi sta trasmettendo in ogni momento.
6. In **Amministrazione → Operatori** dai a ogni operatore il permesso di trasmettere (vedi «Permessi degli operatori» più sotto).

**Desactivar TX** (Disattiva TX) la spegne subito. La TX si spegne da sola, e va riconfermata, se cambia la configurazione dell'apparato (modello, porta, gruppo di risorse o accessori), se si ripristina una copia, se l'apparato viene eliminato o se il relay viene cambiato o rimosso (riguarda tutti gli apparati). Cambiare le risorse condivise di un apparato con **Guardar recursos** (Salva risorse) spegne la TX degli apparati il cui gruppo cambia. Le impostazioni TX sono salvate cifrate nell'archivio di accesso, mai in `remote-agent.json`, e nessuna opzione di file o riga di comando può aprirle.

### Conferme e cosa significa ciascuna

| Conferma | Quando è obbligatoria | Cosa dichiari |
| --- | --- | --- |
| Limite di tempo (TOT) | Sempre | L'apparato ha un proprio limite di tempo di TX o un taglio fisico indipendente dal PC. Se il PC o la rete cadono, l'apparato deve smettere di trasmettere da solo. |
| Blocco fisico (interlock) | Solo se l'apparato condivide antenna o amplificatore con un altro | Un blocco fisico impedisce a due apparati del gruppo di trasmettere insieme. Senza questa conferma il pannello rifiuta di attivare la TX di un apparato di un gruppo. |
| Nessun altro accesso remoto | Sempre | Non ci sono altri accessi remoti a quella rete oltre al relay di RadiCodex (**«nessun altro accesso remoto»**). Senza questa dichiarazione la TX non si attiva. |

Ogni conferma è salvata con la data e compare nel registro di audit. Sono dichiarazioni tue: RadiCodex non può verificarle.

### Limite di tempo (TOT) per apparato

Imposta il TOT in ogni apparato, nel suo menu, oppure installa un taglio fisico indipendente dal PC. È la protezione che interviene se il PC si blocca. Inoltre l'agente di ogni apparato interrompe qualsiasi emissione dopo 180 s per impostazione predefinita (`txLimitSeconds`) e rilascia il PTT se si perde il controllo. Imposta il TOT dell'apparato sotto il tempo massimo di trasmissione che vuoi consentire.

### Permessi degli operatori

In **Amministrazione → Operatori**, per stazione e apparato:

- Per trasmettere servono il permesso di trasmettere, le **bande** consentite (ad esempio `20m, 40m`) e la **potenza massima consentita (W)** (`maxPowerW`). Senza potenza massima il permesso non si può salvare.
- Dalla LAN basta quel permesso. Tramite il relay serve anche **Trasmettere da fuori (relay)** (`transmitRemote`), spento per impostazione predefinita.
- Se l'operatore perde il permesso o il titolare disattiva la TX dell'apparato, il comando TX successivo viene rifiutato.

### Potenza, voce e modi digitali

- **Potenza.** Sulla FTX-1 la potenza impostata viene letta con il comando CAT `PC` (tenendo conto dell'amplificatore SPA-1) e confrontata con il permesso dell'operatore e con la potenza nominale; viene anche annotata nel registro TX. **La potenza non viene mai cambiata a distanza.**
- **Voce.** L'operatore trasmette con il microfono della console e il PTT. Se il microfono si perde o per 1 s non arriva audio con il PTT premuto, il PTT viene rilasciato.
- **FT8 e FT4.** I toni sono generati nella stazione, con il suo orologio, non nel client.
- Ogni trasmissione resta nel registro delle operazioni: operatore, ingresso (`lan` o `relay`), apparato, banda, modo, inizio e fine. Anche le interruzioni (ad esempio per perdita di audio o di controllo) sono registrate con il motivo.

### Distribuire il relay proprio su un VPS

Il relay è un piccolo programma Node (`remote-relay.cjs`) per stazioni dietro CG-NAT o senza porte aperte. **Sposta solo byte**: non termina il TLS. Client e stazione eseguono il TLS della v2 da un capo all'altro con l'impronta fissata, quindi il relay non vede il traffico né può impersonare la stazione.

1. Su un VPS con Node.js copia il progetto e registra la stazione con l'identificatore del suo agente (`agt_…`, il valore `agent=` di un link di invito). Il comando stampa un segreto **una sola volta**; il relay conserva solo il suo hash:

   ```bash
   node remote-relay.cjs add-station agt_example
   node remote-relay.cjs list-stations
   node remote-relay.cjs remove-station agt_example
   ```

   I dati sono in `~/.radicodex/relay.json` per impostazione predefinita; cambiali con `--data relay.json`.
2. Avvia il relay dietro TLS. Con un certificato proprio:

   ```bash
   node remote-relay.cjs serve --port 8443 --listen 0.0.0.0 --cert fullchain.pem --key privkey.pem
   ```

   Oppure dietro un reverse proxy (Caddy o nginx) che termina già il TLS per `relay.example.org`; in tal caso il relay ascolta solo su `127.0.0.1`:

   ```bash
   node remote-relay.cjs serve --port 8443 --behind-proxy
   ```

   Eseguilo come servizio (ad esempio con systemd) e apri nel firewall solo la porta del proxy o del relay.
3. Nel pannello del PC, sezione **Relé** (Relay), scrivi l'indirizzo (`relay.example.org:443`) e il segreto della stazione e premi **Guardar relé** (Salva relay). Il segreto è salvato cifrato nell'archivio. Il pannello mostra «Relay connesso.» quando la stazione mantiene la sua connessione in uscita. Salvare o rimuovere il relay spegne la TX di tutti gli apparati: riattivala.

### Registrazione da fuori con il QR

- Con il relay configurato, il link di invito e il QR includono `relay=` oltre all'impronta e all'identificatore dell'agente. Non aggiungono alcun segreto: il codice monouso (5 minuti) e l'impronta continuano a proteggere la registrazione.
- Il client desktop e Android salvano l'indirizzo della LAN e quello del relay. Nel connettersi provano prima la LAN per 1,5 s e, se non vedono la stazione, usano il relay.
- **Se hai registrato il dispositivo prima di configurare il relay**, apri la stazione una volta dalla sua rete locale: il client impara allora l'indirizzo del relay. Lo stesso vale se cambi relay.
- **Senza relay non c'è connessione dall'esterno.** L'indirizzo della LAN vale solo nella rete della stazione.
- Puoi registrare un client da fuori casa con quel QR; l'amministratore conferma sul PC il numero di 6 cifre come sempre.
- La console Android usa un ponte locale dentro l'app stessa per raggiungere la stazione tramite il relay.

### Limite del browser

I browser (la pagina `remote-client.html` servita dalla stazione) **non usano il relay**: non possono fissare l'impronta della stazione attraverso di esso. Fuori casa entrano solo il client desktop e Android. Nella LAN il browser funziona come sempre.

### Prove da banco

Prova la TX solo con **carico fittizio**, con il titolare presente e per **2 s al massimo** per prova.

### Risoluzione dei problemi

- **Apparato bloccato.** Se non si è potuto confermare il rilascio del PTT, l'apparato passa a `blocked` e la sua TX, e quella del suo gruppo, non funziona. Verifica fisicamente che sia in ricezione e premi **Desbloquear** (Sblocca) nella sua sezione del pannello.
- **«La sessione è scaduta».** La sessione del pannello scade dopo 10 minuti di inattività e comunque dopo 60 minuti. Accedi di nuovo con il PIN.
- **«Questo dispositivo è stato ritirato dal titolare della stazione» («equipo retirado»).** Il titolare ha revocato quel client. Chiedi un nuovo invito e registra di nuovo il dispositivo.
- **«Nessun relay configurato» o «Relay configurato, senza connessione».** Verifica che il relay sia attivo, l'indirizzo, il segreto e che l'identificatore della stazione sia registrato con `add-station`.
- **Non riesco a trasmettere da fuori.** Verifica che l'operatore abbia **Trasmettere da fuori (relay)**, bande e potenza massima, e che la TX dell'apparato sia ancora attiva dopo ogni modifica.

## Stabilità dell’audio vocale

La console applica dissolvenze di 2 ms alla ripresa della riproduzione o dopo aver scartato l’audio in ritardo. Limita la coda del codificatore del microfono e smette di aggiungere pacchetti al WebSocket quando l’invio è congestionato. Il decoder digitale riceve il PCM prima delle dissolvenze.

Opus su WebSocket è il trasporto disponibile. L’integrazione di Mumble è in sospeso. Per confrontare i trasporti, usa la stessa radio, lo stesso ingresso USB e lo stesso guadagno. Registra le interruzioni, l’audio scartato e la latenza su LAN e Tor.

## Console web incorporata

In **Stazioni remote salvate**, premi **Radio** e seleziona una radio per aprire la console incorporata. Il portale usa la stessa pagina di controllo del client desktop. I controlli visibili dipendono dalla radio, dalle sue capacità e dai tuoi permessi. Puoi anche aprire la console in un'altra scheda. Questo flusso usa il server locale di RadiCodex e l'abbinamento esistente.

Il pannello dell'agente incorpora quel portale in **Client web → Mostra client web**. Il portale è servito dalla stessa porta locale del pannello e ha un proprio registro di stazioni nella directory di configurazione dell'agente. Incolla un invito in **Aggiungi una stazione**, conferma il numero in **Inviti** e seleziona una radio. Il client apre una sessione di operatore e verifica il certificato HTTPS dell'agente remoto tramite l'impronta registrata nel link.

In modalità multioperatore, i campi **CW → F1–F8** salvano modelli personali. La console recupera gli stessi modelli dalle radio e dai dispositivi associati a quell'operatore. Ogni modifica salva una sola posizione. L'agente usa il nominativo dell'operatore per `{MYCALL}`. Questi percorsi modificano testo e l'invio del CW resta soggetto alle funzioni e ai permessi della radio. Sulla FTX-1, il campo della velocità (WPM) cambia anche la velocità del manipolatore della radio all'invio.

**Doppio ascolto.** Il pulsante **Doble escucha** compare sotto l'S-meter solo se la radio supporta questa funzione. Sulla FTX-1, attivandolo si vedono frequenza, modo e segnale del ricevitore SUB e si regolano il suo volume e il suo squelch. In modalità multioperatore, queste due regolazioni richiedono che il titolare abbia superato il preflight dei menu. L'audio remoto è un solo canale: a seconda della radio, SUB può sentirsi mescolato a MAIN o non sentirsi. Se sulla FTX-1 si sceglie SUB come trasmettitore o si attiva lo split, la stazione non conosce la frequenza di emissione e rifiuta la TX quando sono configurati intervalli di emissione o bande dell'operatore.

### Frontale della radio

La console si presenta come il frontale di un apparato. Compaiono solo i comandi ammessi dalla radio collegata; l’elenco per modello è in [Funzioni per radio](CARACTERISTICAS-POR-RADIO.md).

![Frontale della console remota con una radio simulata: frequenza, strumento a doppio ago, spettro e cascata](../../atlas/remota-frontal.jpg)

Le catture di questa sezione usano una radio simulata. I comandi cambiano a seconda dell'apparato.

- **Banda e modo.** Due elenchi accanto alla manopola. Ogni banda ricorda la sua ultima frequenza. I modi sono quelli dichiarati dal driver della radio: LSB, USB, CW, AM, FM, WFM, RTTY, DATA e, se presenti, D-STAR, C4FM, PSK e altri.
- **Spettro e cascata.** Se la stazione riceve lo spettro radio da un SDR o dalla stessa radio, il pannello frontale mostra la sua scala delle frequenze e contrassegna in blu ciò che il filtro lascia passare. Gira la rotellina del mouse sulla cascata per sintonizzare.
- **Manopole.** Quella grande muove il VFO A con mouse, dito, rotellina o frecce. Quella del VFO B funziona con **SPLIT** o **SAT** e muove la frequenza di emissione. Ci sono comandi per volume, guadagno RF e squelch.
- **Accesso rapido.** VFO A, VFO B, SPLIT, SAT, A = B, A ⇄ B, preamplificatore, attenuatore, AGC, NB e NR.
- **Ricevere su una frequenza e trasmettere su un’altra.** Attiva **SPLIT** e imposta la frequenza di emissione. Sull’IC-9700, SPLIT vale dentro una banda; tra bande, come su QO-100, usa **SAT**: MAIN riceve e SUB trasmette. Gli intervalli di emissione e le bande dell’operatore si verificano con la frequenza di emissione. Se è sconosciuta, la stazione non trasmette.
- **Ascoltare su un’altra radio.** Ricevi con un’altra radio o un SDR della stazione e trasmetti con questa.
- **VFO B in attesa.** Appare quando Hamlib può leggerlo senza cambiare il VFO della radio.
- **Strumento ad aghi incrociati.** Potenza diretta, riflessa e ROS. La riflessa è calcolata dalla potenza e dal ROS dati dalla radio.
- **Cascata.** Usa lo spettro della radio, se c’è. Altrimenti attiva l’audio.
- **Filtri.** Larghezza, spostamento, PBT, notch, ANF, MN e APF, secondo la radio.
- **Memorie rapide e canali salvati.** Frequenza e modo restano in questo browser, fino a 200 canali con nome per radio.

![Console in trasmissione con una radio simulata: 62 W, 4,2 W riflessi e ROS 1,7](../../atlas/remota-tx.jpg)

![La stessa console su un telefono](../../atlas/remota-movil.jpg)

### Digitali: mappa e messaggi

![Mappa delle stazioni ricevute e messaggi del contatto preparati](../../atlas/remota-digitales.jpg)

La mappa illumina le stazioni decodificate negli ultimi 30 minuti in base al locator. Segna anche la stazione scelta, quelle che annoti e gli spot del cluster DX.

Tocca una stazione nell’elenco o sulla mappa. La console prepara i messaggi del contatto come WSJT-X: risposta con locator, rapporto, R con rapporto, RR73 e 73. Sceglie il successivo in base alla risposta ricevuta e lo slot opposto. **Premi tu trasmetti per ogni messaggio.** Non c’è risposta automatica né ripetizione. Il pulsante del log salva il contatto nel tuo libro.

**FT8, FT4, FT2 e WSPR.** Si scelgono con i rispettivi pulsanti. FT8 e WSPR possono uscire via CAT sulla QMX; FT4 e FT2 richiedono un'uscita audio. FT2 usa finestre di 3,75 secondi e la convalida FT4 del preflight. WSPR si riceve senza installare altro e prepara un solo messaggio: nominativo, locator e potenza in dBm. Correggi la potenza prima di trasmettere. FT2 e la ricezione WSPR sono stati provati con segnali simulati, non in aria.

### Cluster DX

![Sezione Cluster DX del pannello di amministrazione](../../atlas/remota-cluster.jpg)

Il titolare lo configura nel pannello, sezione **Cluster DX** delle impostazioni, con server, porta e nominativo. Il nominativo viaggia non cifrato, come in ogni programma di cluster. Gli operatori vedono gli spot nella scheda **DX** e sulla mappa, e si sintonizzano con un tocco. «Nuovo» o «lavorato» viene dal libro di ciascun operatore. La stazione non accetta questo stesso computer come server.

### Mappa del rotore

![Mappa del rotore centrata sulla stazione, con l’antenna puntata a 125 gradi](../../atlas/remota-rotor.jpg)

Scrivi il locator della stazione nella scheda del rotore. La mappa del mondo è centrata lì e l’ago mostra dove punta l’antenna. Tocca un punto per vederne rotta e distanza. Il rotore gira solo quando premi il pulsante di movimento.

## Pubblicare la stazione via HTTPS nella LAN

1. Configura la stazione per la rete locale e attiva la modalità multioperatore.
2. Dal computer dell'agente, apri il pannello di amministrazione e scegli **Red y acceso → Pubblicazione HTTPS → Pubblica nella rete locale**. Se la stazione è già attiva, il pannello mostra il suo URL e l'impronta SHA-256 della sua chiave.
3. Premi **Verifica connessione HTTPS**. Il pannello apre una connessione verso l'agente, controlla l'impronta e mostra la versione TLS e la data di scadenza del certificato servito.
4. Crea un invito in **Inviti**. L'operatore incolla il link in **Stazioni remote salvate → Aggiungi una stazione**, oppure importa il QR su Android. Conferma il suo numero di registrazione da **Inviti**.

L'URL corrisponde all'interfaccia LAN configurata. Il pannello amministrativo resta sul computer dell'agente. Il certificato autofirmato viene verificato tramite l'impronta inclusa nel link di abbinamento. Il controllo del pannello viene eseguito dal computer dell'agente e la connettività da un altro computer si verifica completando lì la registrazione.

## Accesso dal browser

Un operatore può registrarsi e accedere alla stazione v2 da un browser, senza l'app.

1. Apri `https://<estación>:8788/` nel browser. Nella LAN, accetta l'avviso del certificato autofirmato.
2. Incolla il link di invito che ti ha dato l'amministratore.
3. Scrivi un nome per il dispositivo e premi **Registrati**.
4. Confronta con l'amministratore il numero di 6 cifre **e** l'impronta della stazione mostrata dalla pagina. Devono coincidere entrambi.
5. Attendi che l'amministratore confermi la registrazione.

Nelle visite successive il browser accede da solo. **Dimentica questo browser** elimina la chiave salvata e richiede una nuova registrazione. L'amministratore revoca un browser come qualsiasi altro client.

Fuori casa, pubblica la stazione con un certificato reale. Un browser non può fissare il certificato come fa l'app, quindi accetta l'avviso solo in una rete affidabile.

## Preflight di ogni radio (titolare presente)

Prima di offrire una radio da remoto, il titolare la prova per intero dal pannello locale (`http://127.0.0.1:8789`), in **Radios**, scheda **Prueba completa** di ogni radio. La prova passa per lo stesso percorso degli operatori remoti (permesso, banda, potenza, PTT e conferma di RX), quindi convalida ciò che si userà dopo.

1. Attiva prima la TX della radio (sezione **Trasmissione**).
2. Collega un carico fittizio o un'antenna adatta e regola la potenza **sulla radio stessa**: il preflight legge soltanto la potenza, non la cambia mai.
3. Indica la frequenza (dentro una banda), il limite di potenza della prova (W), il ROS massimo (da 1,5 a 3; 2 di default) e i modi. FT8 e FT4 trasmettono «DE &lt;nominativo&gt;», quindi chiedono il tuo nominativo.
4. Spunta «Sono davanti alla stazione» e la dichiarazione del carico. Non sono mai spuntate in anticipo e si azzerano dopo ogni prova.
5. Premi **Avvia preflight**. In ordine verifica: identificazione, frequenza e modo di RX, audio di RX, lettura reale di al massimo 20 impostazioni del menu (se non se ne legge nessuna, quel passo fallisce ma le prove di TX continuano), una scrittura reale di un'impostazione di ricezione del menu (la cambia, la rilegge e rimette il valore precedente; se fallisce, le TX continuano) e ogni modo di TX (voce: tono di 1 kHz per 3 s, al massimo 5 s; CW: «TEST», al massimo 10 s; FT8/FT4: un periodo). Dopo ogni TX la radio deve tornare in RX entro 2 s. Se una TX supera il limite di potenza o di ROS, viene interrotta e le altre non si fanno. **Ferma**, o la chiusura o scadenza della sessione del pannello, interrompe subito la prova.
6. Con un rapporto **completo** e senza errori, premi **Convalida**. Solo i modi convalidati restano disponibili da remoto.

Stati della scheda:

| Stato | Significato |
|---|---|
| Convalidata | C'è un preflight convalidato e la configurazione non è cambiata. Sono permessi solo i modi superati. |
| Senza preflight (avviso) | Radio che esisteva già all'installazione di questa versione: resta disponibile, con un avviso, finché non la convalidi o ne cambi la configurazione. |
| In attesa | Radio nuova: non viene offerta da remoto finché non si convalida un preflight. |
| Configurazione cambiata | Sono cambiati la connessione, il modello o le risorse condivise: ripeti il preflight. Cambiare la potenza nominale non lo invalida. |

I rapporti (gli ultimi 20 per radio) restano solo su questo PC, in `preflight/` dentro la configurazione dell'agente. **JSON** e **Markdown** li scaricano nel tuo browser; nulla viene inviato fuori se non lo fai tu. Se spunti **Quiero compartir informes con BricoHams**, il pulsante **Compartir** di ogni rapporto scarica una copia senza il tuo nominativo e apre il tuo programma di posta con un riepilogo per support@bricohams.org: alleghi il file e decidi tu se inviarlo. Questi rapporti ci aiutano ad aggiungere al codice prove su radio reali.

La scrittura dei menu dall'accesso remoto si attiva per radio solo convalidando un preflight il cui passo di scrittura del menu è riuscito, e si richiude se la configurazione cambia o se convalidi un altro rapporto senza quel passo. Le radio senza preflight (avviso) non la hanno. I livelli del pannello (Hamlib) e la potenza seguono le proprie regole. Le trasmissioni del preflight sono registrate come `preflight-tx-start`/`preflight-tx-end`, senza operatore.

## Identità amministrative e audit

La configurazione iniziale dell'agente genera `remote-agent-identity.pem`, con una chiave privata P-256 e un certificato autofirmato. Quando si attiva la modalità multioperatore si riutilizza quell'identità. Rinnovare il certificato o cambiare l'IP conserva l'impronta della chiave pubblica. Un'installazione multioperatore che perde la propria identità deve recuperarla dalla copia protetta.

Il link e il QR di **Aggiungi stazione** includono l'impronta SHA-256 della chiave pubblica dell'agente. Desktop e Android salvano quell'impronta e autenticano con essa la connessione TLS. Il client crea inoltre una propria chiave di dispositivo durante la registrazione. Il codice dell'invito e il numero confermato dall'amministratore collegano quel dispositivo al suo operatore. Il client desktop rifiuta anche i certificati fuori validità.

La connessione cifrata copre la tratta tra l'agente e il client desktop o Android. La console incorporata del desktop usa un proxy locale sullo stesso computer. Il link contiene un codice di registrazione temporaneo e si condivide tramite un canale affidabile. La chiave privata dell'agente resta sul computer che l'ha generata.

Nel pannello locale, accedi con il PIN della stazione e apri **Ajustes → Usuarios**. Crea un account individuale con un nome utente in minuscolo e una password di almeno 15 caratteri. La persona può accedere con il proprio account e amministrare la stazione. Il PIN di recupero gestisce la creazione e la rimozione degli account locali. Revocare un account chiude le sue sessioni attive. La console degli operatori continua a usare la registrazione dei dispositivi e i permessi per radio esistenti.

L'agente salva gli account amministrativi in `remote-identities.sqlite` nella directory di configurazione. Le password sono salvate come hash scrypt con salt individuale. Il blocco dopo cinque errori dura 15 minuti e persiste dopo il riavvio. Il pannello richiede una versione di Node con `node:sqlite`. Su Windows protegge la directory con ACL dell'utente dell'agente e su Unix con permessi del proprietario. Il database delle identità richiede un backup protetto separato dai backup esistenti.

I file `audit/admin-AAAA-MM-DD.jsonl` registrano in UTC le scritture HTTP del pannello, il risultato e, quando noto, un identificatore dell'attore. Le creazioni e le revoche di account locali includono l'identificatore dell'account interessato. L'audit tiene fuori password, PIN, token e corpi delle richieste. Il pannello avvisa se la scrittura fallisce. Definisci la conservazione ed esporta i registri in un archivio ad accesso ristretto se ti serve un'evidenza protetta da modifiche da parte degli utenti del sistema.

Il pannello di amministrazione supporta Google e gli account Microsoft personali, come Outlook.com e Hotmail, tramite OpenID Connect. L'account federato eredita l'autorizzazione dell'amministratore locale a cui è collegato. Gli operatori radio continuano a usare la registrazione dei dispositivi e i permessi per radio. Per gli account aziendali o di club, come Microsoft Entra, Okta o Keycloak, usa SAML 2.0. Google Workspace richiede un URL di risposta `https` per SAML, quindi i suoi account accedono con Google (OAuth 2.0). L'accesso federato dai client remoti resta fuori da questo flusso.

Tutto si configura nel pannello, in **Ajustes → Entrar con Google, Microsoft o SAML**. Lo vede solo chi accede con il PIN della stazione. I dati si salvano in `remote-federation.json`, nella directory di configurazione. Il segreto di Google si salva cifrato e il pannello non lo mostra più.

I segreti di Google e del relay sono cifrati con AES-256-GCM. La chiave è in `relay.key`, nella stessa directory. In Windows, DPAPI protegge quella chiave per l'account che esegue la stazione: copiare la cartella su un altro PC o aprirla con un altro account non permette di leggere i segreti. In Linux e macOS è un file che solo il proprietario può leggere (0600): chi copia tutta la cartella può leggerli. Anche un programma eseguito con lo stesso account può leggerli. Se cambi PC o account di Windows, ferma la stazione, elimina `relay.key` e reinserisci i due segreti nel pannello. La chiave privata della stazione (`remote-agent-identity.pem`) e le credenziali scritte a mano in `remote-agent.json` non sono cifrate: proteggi quella cartella.

La guida [Accedere al pannello con Google, Microsoft o SAML](AYUDA-CUENTAS-PANEL.md) spiega passo per passo come registrare l'applicazione presso ogni provider, con tutti gli indirizzi, e come collegare l'account e provarlo.

### Configurare i provider con variabili d'ambiente

Puoi configurare Google e Microsoft anche con variabili d'ambiente, utili per un servizio. Se un provider è salvato nel pannello, valgono i dati salvati. Le variabili devono arrivare al processo dell'agente. In un'installazione di sviluppo, impostale nel terminale che lo avvierà. Gli esempi abilitano entrambi i provider. Ometti le variabili del provider che non usi.

**Windows, PowerShell**

```powershell
$env:RADICODEX_GOOGLE_CLIENT_ID = Read-Host "ID de Google"
$env:RADICODEX_GOOGLE_CLIENT_SECRET = Read-Host "Secreto de Google" -MaskInput
$env:RADICODEX_MICROSOFT_CLIENT_ID = Read-Host "ID de Microsoft"
node remote-station.cjs --headless --admin
```

**Linux e macOS, Bash**

```bash
read -r -p "ID de Google: " RADICODEX_GOOGLE_CLIENT_ID
read -r -s -p "Secreto de Google: " RADICODEX_GOOGLE_CLIENT_SECRET
printf '\n'
read -r -p "ID de Microsoft: " RADICODEX_MICROSOFT_CLIENT_ID
export RADICODEX_GOOGLE_CLIENT_ID RADICODEX_GOOGLE_CLIENT_SECRET RADICODEX_MICROSOFT_CLIENT_ID
node remote-station.cjs --headless --admin
```

Se il tuo avvio abituale include `--config-dir`, conserva quella directory per usare gli account della stazione esistente. Nelle installazioni come servizio, imposta l'ambiente nel gestore del servizio e riavvia il processo da lì.

Se usi le variabili, riavvia l'agente affinché le legga; ciò che salvi nel pannello vale subito. Poi [collega l'account e provalo](AYUDA-CUENTAS-PANEL.md#collegare-laccount-e-provare).

L'agente usa il codice di autorizzazione con PKCE S256, stato e nonce monouso, e valida firma, emittente, destinatario e validità dell'ID token. L'audit conserva l'esito del ritorno e gli identificatori interni dei collegamenti accettati. I token del provider vengono usati durante la validazione e scartati. Con SAML esige un'asserzione firmata con il certificato salvato, destinata a questa stazione, recente e in risposta a una richiesta dello stesso browser; ogni risposta vale una sola volta.

Questi controlli forniscono registri e gestione degli accessi per un sistema di gestione ISO/IEC 27001. La conformità richiede processi organizzativi, valutazione dei rischi ed evidenze operative. Lo stato di ogni controllo è in [Controlli tecnici ISO/IEC 27001](CONTROLES-ISO27001.md).
