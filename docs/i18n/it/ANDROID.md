# RadiCodex by BricoHams

Versione 1.1.0 (versionCode 18): l'APK si chiama RadiCodex by BricoHams (identificatore `org.bricohams.radicodex`). La 1.0.2 (versionCode 17) è la versione precedente pubblicata.

Guida passo passo: [Tutorial di RadiCodex by BricoHams](TUTORIALES-ANDROID.md). L'app non ha un'interfaccia in italiano: i nomi dei pulsanti sono quelli inglesi (English (US)).

## Profilo e schermata iniziale

Al primo avvio si apre la procedura guidata **Profile**; in seguito si modifica con **Edit profile** nella schermata iniziale. L'ordine è sempre:

1. **Radio**: la radio a cui ti colleghi (una sola attiva). Compaiono solo le radio già supportate dall'app.
2. **Nominativo**: validato una sola volta e riutilizzato da chat APRS (l'SSID APRS è facoltativo), FT8 e modi digitali, registro di stazione, impostazioni APRS dell'RT-950, SSTV/CW e annunci della radio.
3. **Controllo CAT**: tipo di connessione (USB seriale, USB CDC, Bluetooth LE o rete, secondo la radio), velocità e altri parametri con i valori predefiniti di ciascuna radio, e il pulsante **Test connection**, che usa l'identificazione già esistente per quella radio.

La schermata iniziale mostra prima **Satellites**, **FT8 / digital modes** e **Station log (logbook)**, poi gli strumenti della tua radio (canali, modelli, chat APRS, audio dal vivo, rotore, diagnostica...). Quelli che la tua radio non può usare sono disattivati con una spiegazione per TalkBack; nessuna funzione viene rimossa.

## Ambito dell'APK

La schermata principale offre **System language**, **Español**, **English (US)**,
**Français** e **Deutsch**. La scelta viene salvata localmente e applicata a tutte le
schermate, inclusi canali USB, CAT, satelliti e SSTV. Nominativi, nomi dei canali e file
utente non vengono tradotti; il marchio rimane Bricohams.

La [validazione integrale V3/Android](VALIDACION-INTEGRAL-V3-ANDROID.md) distingue
le prove host dai test su telefono/radio e include la matrice dei contatti,
i canali per slot e CAT. L'audit è in corso, non certificato.

Applicazione nativa Kotlin per Android 8.0/API 26 o successivi, senza server
né account. Aprendo Satellites, TLE e frequenze vengono aggiornati automaticamente
via HTTPS se il catalogo manca o ha almeno 24 h; si può disattivare in Settings.
La tua posizione non viene inviata a CelesTrak né a SatNOGS. È un'implementazione
indipendente: non include codice o risorse di Look4sat, Robot36 o HAMRS.
La versione `0.9.0-beta` non sostituisce le loro funzionalità complete.

Questa revisione conserva le funzioni di 0.8.0 e prepara nuove APK con
versionCode 13. Compilazione, lint e test Android di questa integrazione
richiedono JDK 17 e SDK 35; non sono stati eseguiti con successo nell'ambiente
locale con Java 8. La CI deve verificarli prima di distribuire l'APK.
Quando in seguito verrà pubblicato il tag v0.5.2, Android Beta allegherà l'APK di
debug e l'APK strumentata 0.9.0-beta con SHA256SUMS-android alla release creata dal
flusso degli installer. Dall'ambiente locale non viene pubblicato nulla.

| Funzione | Stato |
| --- | --- |
| Contatti del log di stazione | Log per attività (Generale, POTA, SOTA) con inserimento rapido: nominativo, frequenza/banda, modo e RST, UTC automatico; cercare, modificare ed eliminare con conferma; SQLite locale |
| Scambio di contatti | ADIF ASCII per log (BAND, STATION_CALLSIGN, MY_POTA_REF/MY_SOTA_REF), importazione con anteprima nel log corrente, JSON UTF-8 e ripristino di copia JSON |
| LoTW | Esportazione ADIF per TQSL su computer; non ci sono firma né caricamento da Android |
| ARDF | Sessioni persistenti, beacon 1-10, cronologia, contatori, intervalli per beacon e somma filtrata di segmenti GPS; timer delle volpi, livello in diretta (FTX-1, IC-705, FT-817/818/857/897, TH-D75 e QMX; via USB o Bluetooth), triangolazione e percorso a piedi facoltativo |
| GPS | Previa autorizzazione: posizione puntuale del telefono, con precisione e ora della posizione, per le osservazioni; GPS continuo solo mentre registri un percorso ARDF con la scheda visibile |
| Esportazione ARDF | JSON con sessioni, osservazioni, contatti e coordinate quando disponibili; ricerche di triangolazione in CSV, JSON, GPX (con il percorso) e KML; statistiche del Quansheng in CSV |
| Morse da testo | Punti/trattini; spazi tra lettere e `/` tra parole |
| Morse da file audio | WAV PCM da 8 a 32 bit o float, mono o stereo, sperimentale; tono e velocità automatici o fissati a mano |
| Microfono | Acquisizione in primo piano: Morse fino a 60 s e SSTV in 15 modi, un'immagine o più di seguito fino all'arresto; livello e spettro dal vivo |
| USB/CAT RX | CDC ACM e adattatori USB-seriale riconosciuti a porta singola, identificazione F4HWN v6+, interrogazione, sintonia temporanea confermata e STOP; sperimentale |
| CAT TX (PTT) | Invio SSTV (modi che rientrano in 110 s) con PTT tramite lease armata sulla radio (tasto 9), nominativo obbligatorio, limite di 120 s, rifiuto per TX lock e bande; sperimentale |
| Satelliti | Schermata Bricohams nello stile di Look4sat: TLE di CelesTrak (o di SatNOGS o AMSAT in caso di errore) e frequenze di SatNOGS con aggiornamento automatico facoltativo (o TLE importato), passaggi dei satelliti scelti (24 h per impostazione predefinita; si può estendere, fino a 7 giorni dopo la data del TLE) con conto alla rovescia, radar polare, mappa mondiale offline con coperture e tracce, Doppler RX via CAT, registrazione del passaggio in WAV e ricerca di immagini SSTV nella registrazione |
| SSTV | 15 modi (Robot, Martin, Scottie, Wraase SC2-180 e PD): file WAV/FLAC/MP3, microfono, CAT in sintonia e invio tramite altoparlante o PTT di un'immagine salvata, della fotocamera o condivisa, con testo sopra; sperimentale |
| Scrittura di canali, subtoni e potenza | Editor di canali FM F4HWN v6-v8 via USB con backup completo e rilettura; singoli canali e CSV dell'RT-950 Pro via Bluetooth |

L'interfaccia usa il PNG originale Bricohams e l'accento arancione su sfondo
scuro. L'icona mantiene il marchio originale invece di inventare una variante;
lint segnala la forma non convenzionale dell'icona di avvio. La palette del web
non è ancora stata modificata: la migrazione definitiva è ancora in sospeso.

## Installazione e dati

Le APK di debug sono firmate con la chiave debug degli strumenti Android.
L'APK di rilascio `RadiCodex-1.1.0.apk` è firmata con la chiave di rilascio di
RadiCodex solo se la release GitHub la include; verifica lo SHA-256 pubblicato
insieme all'APK. Non viene distribuita tramite Google Play. Le funzioni indicate
come sperimentali non sono ancora validate con una radio reale.
Android chiederà di autorizzare l'installazione dall'applicazione che apre l'APK.
Non installa driver né modifica la radio.
Gli eventuali comandi CAT RX modificano temporaneamente la sintonia di ricezione,
non la programmazione persistente della radio.

I dati sono salvati in un database SQLite privato dell'applicazione. Non ci sono
telemetria, servizio di localizzazione in background né caricamento automatico di
dati. Il permesso INTERNET serve a scaricare via HTTPS i TLE (CelesTrak, SatNOGS o
AMSAT) e le frequenze di SatNOGS, quando lo chiedi o in modo automatico se non lo
disattivi, e per le funzioni di rete che scegli: aggiornamenti dell'app, rotore,
stazione remota, chat APRS via rete, Fox Hunt e bridge TCP. Il backup automatico e
il trasferimento dei dati di sistema sono disattivati nel manifest/nelle regole di
estrazione.
**Esporta prima di disinstallare:** la disinstallazione elimina i dati locali.
Aggiornando da una versione senza log separati (schema SQLite 1), l'applicazione
copia prima il database intatto in `bricohams-v1-backup.db` nella sua cartella
privata e poi migra in una transazione: i contatti esistenti passano al log
Generale. Se la migrazione fallisce, il database resta alla versione 1 senza modifiche.
Il ripristino JSON si avvia da Home e non elimina mai i dati esistenti.

Le esportazioni usano il selettore file di Android; non richiedono accesso
allo spazio di archiviazione generale. Fanno eccezione le immagini SSTV ricevute:
da Android 10 in poi si salvano da sole nella galleria se non togli la spunta alla
casella. Il provider scelto potrebbe essere remoto:
scegliere un cloud implica condividere il contenuto con quel provider. Il JSON
contiene dati personali e posizioni; controlla la destinazione e non pubblicarlo.
Non viene richiesto né memorizzato alcun certificato LoTW.

## Log di stazione

I contatti sono raggruppati in log per attività, come in un quaderno da campo: un
log Generale (sempre presente) e quelli che crei con il modello Generale, POTA o
SOTA. È un'implementazione propria; non usa codice né risorse di HAMRS e non
dichiara parità con quell'applicazione.

1. Apri Logbook. In alto compare il log corrente; Switch logbook ne sceglie un altro.
2. Per un'attivazione, in fondo alla sezione crea un log: nome, modello,
   riferimento (POTA `EA-0123`, SOTA `EA4/MD-001`; vuoto in Generale) e il tuo
   nominativo di stazione, obbligatorio in POTA/SOTA. Resta selezionato.
3. Inserimento rapido: nominativo, frequenza MHz, modo e RST. Cambiando modo, un
   RST non modificato passa a 59 (fonia) o 599 (CW/RTTY). Lascia vuoto UTC e viene
   usata l'ora corrente al salvataggio, in secondi. Dopo il salvataggio nominativo e
   note vengono svuotati e frequenza e modo restano per il QSO successivo.
4. L'elenco mostra gli ultimi 50 del log con la loro banda ADIF; l'esportazione
   include tutto il log. Edit apre il contatto con il suo ID originale; salvare non
   crea un duplicato. L'eliminazione richiede conferma e non può essere annullata.
5. Esporta l'ADIF di questo log per scambio/TQSL/POTA/SOTA o il JSON completo per
   conservare tutto il testo. In POTA il nome proposto è
   `INDICATIVO@PARQUE-AAAAMMDD.adi`.

Duplicati: al salvataggio, se il log contiene già lo stesso nominativo nella stessa
banda ADIF (o sulla stessa frequenza fuori dalle bande) e con lo stesso modo, compare
un avviso prima di scrivere qualsiasi cosa. In POTA/SOTA conta come duplicato solo
nello stesso giorno UTC; in Generale, in tutto il log. Do not save scarta quella
registrazione e conserva il modulo; Save anyway la aggiunge (per esempio, per
ripetere un contatto dubbio). Il nominativo viene confrontato in modo esatto:
`EA2XYZ` e `EA2XYZ/P` sono distinti. L'importazione ADIF non usa questa regola, ma
quella dei campi identici descritta sotto.

Non ci sono mappe, ricerca di nominativi in linea né caricamento su POTA/SOTA: il
file si carica a mano. I log non si possono rinominare né eliminare; i loro contatti sì.

La data è interpretata come istante ISO; ADIF la converte in UTC. Le
frequenze ammesse dal modulo, 0.1-1300 MHz, non autorizzano a trasmettere.
I modi di una voce non affermano che la radio li supporti.
I moduli non ancora salvati vengono scartati al cambio di sezione.
La rotazione conserva i campi della sezione corrente tramite lo stato Android.

ADIF include CALL, QSO_DATE, TIME_ON, BAND, FREQ, MODE, RST_SENT, RST_RCVD e
COMMENT; nei log con nominativo di stazione, STATION_CALLSIGN, e in POTA o SOTA,
MY_POTA_REF o MY_SOTA_REF. BAND si ricava da FREQ con la tabella ADIF 3.1.4 e viene
omesso fuori dalle bande (per esempio 149 MHz).
L'esportazione ASCII rifiuta note con accenti, interruzioni di riga o altri
caratteri non supportati: non li elimina né li sostituisce silenziosamente.
JSON conserva UTF-8. L'esportazione non certifica che LoTW accetti un contatto;
firma, caricamento, risposta del servizio e conferma sono passaggi distinti.

### Cercare contatti

Da Logbook inserisci, all'interno del log corrente, una parte del nominativo, delle
note, del modo, della frequenza o dell'UTC e premi Search contacts. Il confronto non distingue maiuscole e minuscole; non rimuove
gli accenti né interpreta intervalli/espressioni regolari. Vengono mostrati il totale
delle corrispondenze e le 50 corrispondenze più recenti. Show all contacts
rimuove il filtro. La ricerca applicata sopravvive alla rotazione; premere Search contacts
ricrea il modulo e scarta le modifiche non ancora salvate. L'esportazione ADIF
include sempre tutto il log, non solo le corrispondenze.

### Importare ADIF con anteprima

Da Logbook premi Import ADIF into this logbook (preview); i contatti si aggiungono
al log selezionato. Il selettore consente qualsiasi file,
ma vengono validati file di testo ADIF ASCII, fino a 16 MiB e 50000 contatti.
Ogni intestazione o record è limitato a 512 campi.
Non sono supportati ADX/XML, UTF-8 né altri formati binari. La lettura rispetta
la lunghezza dichiarata: il testo come `<EOR>` dentro COMMENT non termina il record.
Sono ammesse intestazioni con EOH o record senza intestazione, etichette
senza distinzione tra maiuscole e minuscole e suffissi di tipo ADIF. Ogni
record deve terminare con EOR.

Campi obbligatori: CALL, QSO_DATE (YYYYMMDD), TIME_ON (HHMM o HHMMSS),
FREQ in MHz, MODE, RST_SENT e RST_RCVD. COMMENT è facoltativo. Si applicano
gli stessi limiti dei contatti inseriti manualmente; modi come FT8
non vengono convertiti silenziosamente in altri. Un orario HHMM viene
rappresentato con i secondi 00. Il formato non conserva frazioni di secondo
in esportazione. La frequenza non viene dedotta da BAND e i rapporti mancanti
non vengono inventati. Un BAND che coincide con quello ricavato da FREQ è
considerato conservato; se contraddice FREQ viene segnalato come campo non
conservato. MY_POTA_REF, MY_SOTA_REF e STATION_CALLSIGN vengono segnalati come non
conservati: scegli prima il log adatto.

L'anteprima mostra il numero di contatti e i **campi non conservati**,
per esempio BAND, SUBMODE, GRIDSQUARE o dati di conferma LoTW. I metadati
dell'intestazione non vengono incorporati nei contatti. Conserva il file
originale: questa importazione non sostituisce senza perdita qualsiasi ADIF.
Annullare non salva nulla. Un file malformato o un record non valido annulla
tutto prima di proporre l'importazione. Etichette duplicate, date impossibili
e lunghezze troncate sono errori espliciti.

Dopo l'accettazione, tutto viene aggiunto in una transazione SQLite. Se un
inserimento fallisce, l'intero insieme viene annullato. I record i cui campi
conservati sono identici a un record esistente o dello stesso file vengono
omessi: log, nominativo, istante UTC, frequenza numerica normalizzata, modo,
entrambi i rapporti e note. Se uno qualsiasi differisce, viene aggiunto un
nuovo contatto; non si sovrascrive in base al nominativo/orario.
Gli ID interni vengono generati di nuovo; non si usano ID esterni ADIF.
Reimportare lo stesso contenuto non duplica i contatti identici. I campi
non conservati non partecipano al confronto. Esporta prima una copia JSON
e controlla i contatori del risultato.

Mantieni aperta la schermata fino all'accettazione dell'anteprima. Ruotare/chiudere
prima dell'accettazione scarta l'anteprima senza salvare. Un'importazione già
accettata può terminare in background anche se la schermata viene chiusa; consulta
il log prima di ripeterla. Non esiste un servizio di importazione persistente.

### Ripristinare una copia JSON

Da Home, premi Import Bricohams JSON backup e seleziona una copia versione 2 (con
i log) o versione 1 (precedente; i suoi contatti vanno nel log Generale) esportata
da questa applicazione. L'esportazione attuale è la versione 2. Il file ammette fino a 16 MiB
e 50000 record per tabella. Vengono validati UTF-8, formato, campi, ID,
contatti, date, coordinate e riferimenti tra sessioni/osservazioni.
Non importa ADIF né JSON di altre applicazioni.

L'importazione è una transazione: qualsiasi errore annulla tutte le
modifiche. I nuovi ID vengono aggiunti; i record identici vengono conservati
senza duplicarli. Un ID esistente con contenuto diverso annulla l'importazione,
senza sovrascriverlo. Sessioni diverse non vengono unite in base al nome.
La risposta mostra quanti nuovi record sono stati incorporati. Non è un
ripristino distruttivo né una sostituzione completa del database.

## ARDF e GPS

1. Crea una sessione o selezionane una esistente.
2. Indica il beacon 1-10 e le note.
3. Facoltativamente, premi Get GPS position once (180 s) e accetta l'avviso sulla privacy e
   il permesso Android per la posizione precisa. Senza permesso puoi continuare senza GPS.
4. Con il GPS attivato, attendi una posizione recente; viene richiesta per un
   massimo di 180 secondi. Non viene usata una posizione storica del provider.
5. Salva l'osservazione. La posizione viene accettata solo entro 30 secondi,
   usando un orologio monotono; la sua precisione e l'UTC GPS vengono salvati
   separatamente dall'ora di registrazione dell'osservazione.

Salvare senza una posizione recente crea esplicitamente un'osservazione SENZA
coordinate e lo notifica. Non inventa una posizione. Uscire dalla schermata,
nascondere/chiudere l'attività o terminare la richiesta annulla gli aggiornamenti.
Le posizioni contrassegnate come simulate da Android vengono scartate.
Ogni posizione viene usata al massimo per un'osservazione; richiedila di nuovo
se serve un'altra misura.

La coordinata appartiene al telefono, non al trasmettitore. I contatori sono
osservazioni manuali; i beacon individuati non vengono classificati automaticamente.

La stessa scheda comprende:

- Timer delle volpi: numero, secondi per volpe e sincronizzazione. Vibra prima di ogni
  cambio, senza suono, e propone la volpe in onda.
- Livello del segnale in diretta dell'ultima radio collegata nella schermata CAT, via USB o
  Bluetooth, non calibrato. **Choose radio in the CAT screen** la cambia. Se un FTX-1 è
  collegato via USB, viene letto prima di una radio Bluetooth, o se l'ultima radio non si
  trova. FTX-1, IC-705,
  FT-817/818/857/897 e QMX danno unità S; il TH-D75 dà barre da 0 a 5, che non vengono
  convertite in unità S. Nella famiglia FT-817, sopra S9 la radio dà solo passi di 10 dB e
  quel valore non si copia come dBm. La (tr)uSDX e il QDX non documentano questa lettura:
  si scrive a mano. I nuovi comandi (FT-817, TH-D75 e QMX) **non sono validati su radio
  reali** dall'app.
- Triangolazione con rilevamenti (ne servono almeno due), disegno locale di
  osservatori e rilevamenti, apertura della stima in un'app di mappe ed esportazione
  CSV, JSON, GPX e KML. Il disegno non contiene cartografia.
- Percorso a piedi: usa il GPS in modo continuo solo se lo avvii e con la scheda
  visibile. Resta sul telefono finché non esporti il GPX della ricerca.
- Lettura via USB delle statistiche ARDF nella RAM di un Quansheng con firmware
  BricoHams ed esportazione CSV.

### Statistiche e cronologia ARDF

Nella sessione selezionata premi Session statistics and observations.
Il pannello legge il database SQLite persistente e mostra:

- Numero di osservazioni e quante contengono coordinate.
- Intervallo tra la prima e l'ultima osservazione, non il tempo di attività né
  la durata dalla creazione della sessione. Zero o una osservazione producono 0 s.
- Per beacon: quantità, primo/ultimo UTC, quantità con coordinate e
  intervallo medio tra registrazioni. Con una sola osservazione non c'è media.
- Le ultime 100 osservazioni con note, UTC e coordinate/precisione/ora della
  posizione, oppure SENZA coordinate. L'esportazione JSON le include tutte.

La somma dei segmenti GPS usa Haversine su una sfera di raggio 6371008.8 m,
solo tra osservazioni consecutive del telefono. Entrambe devono avere
precisione dichiarata <=50 m e posizione da 0 a 30 s prima della registrazione.
Le ore di registrazione e posizione devono aumentare, con separazione massima
di 120 s. Un'osservazione senza GPS, imprecisa, vecchia o futura interrompe
la catena: non viene saltata per unire i punti ai due lati. Posizioni ripetute
o tempi uguali non generano segmenti. Viene indicato il numero di segmenti.

**Non è un percorso completo**, la distanza realmente percorsa, la distanza
da un beacon, la velocità o il punteggio di gara. Non esiste un filtro del rumore GPS:
la deriva può aumentare la somma anche senza movimento. Le lacune possono
ridurla. I tratti non vengono interpolati e non si deduce che un beacon
sia stato trovato osservandolo. I dati importati conservano il loro UTC;
le modifiche dell'orologio e la precisione del provider influiscono sui risultati.
Le statistiche vengono ricalcolate senza modificare i dati né il formato JSON.

## USB CDC e CAT RX sperimentale

Da Home, apri il CAT RX USB sperimentale (Quansheng UV-K5 CAT) e scegli esplicitamente un
dispositivo in base a VID, PID, driver e nome. Il telefono deve supportare USB host/OTG.
Sono supportati **CDC ACM standard** con un'interfaccia di controllo e una di
dati bulk, e adattatori riconosciuti CH34x, CP210x, FTDI o Prolific con
una sola porta. Le configurazioni composite ambigue/multipporta vengono rifiutate;
non viene indovinata una porta.
L'applicazione richiede il permesso USB Android prima di aprire il dispositivo.
Se il sistema ricrea la schermata al concedere il permesso, selezionalo di nuovo.
Non c'è connessione automatica quando si inserisce un cavo.

I driver USB-seriale provengono da **usb-serial-for-android 3.9.0**,
con licenza MIT inclusa negli asset e nella distribuzione. Viene usata solo la
relativa tabella dei dispositivi riconosciuti; un VID/PID sconosciuto non viene
forzato su un driver. La dipendenza è fissata e JitPack è limitato a quel modulo.
Non serve root né installare un driver esterno sul telefono.
Un cavo che funziona come COM in Windows non dimostra che sia compatibile
con Android. Inoltre, non tutte le porte USB-C di Quansheng espongono dati.
L'implementazione non certifica ancora il cavo della UV-K5 V3 fisica; OpenGD77
e AnyTone non usano questo protocollo CAT.

È necessaria l'immagine Bricohams Satelliti con CAT RX v1, basata su F4HWN v6+.
F4HWN originale non incorpora questo modulo, anche se la sua versione viene riconosciuta.
Questa schermata non installa firmware:

1. Avvia SAT RX sulla radio e abilita fisicamente CAT con F+8 (tasto 8 nel
   firmware vecchio).
2. Seleziona il dispositivo corretto e concedi il permesso Android.
3. L'applicazione configura CDC a 38400, 8N1, identifica tramite
   `0x0514/0x0515` e interroga `0x7B00/0x7B01`.
4. Interroga lo stato o inserisci i MHz in passi esatti di 10 Hz:
   136-174 o 400-470 MHz. Una risposta in coda non significa che sia stata applicata;
   si interroga fino alla conferma, per un massimo di dieci tentativi.
5. Ogni SET dura una lease di **3000 ms** nel firmware. Il pannello manuale
   non la rinnova automaticamente. L'inseguimento dei passaggi descritto
   sotto rinnova solo durante una sessione avviata esplicitamente.
6. STOP richiede la frequenza nominale. Nascondendo la schermata vengono annullati
   i SET non ancora inviati, si tenta STOP se c'è uno stato remoto/in sospeso
   e vengono rilasciati interfacce/connessione. La disconnessione USB invalida la sessione.
   Per tornare è necessario riconnettersi; una sintonia precedente non riprende.

Lo stato è l'ultima risposta del firmware, non una misura RF. QUERY non
rinnova la lease. Se il cavo si scollega, non è possibile garantire l'invio di STOP:
viene segnalato l'errore e la lease ripristina la frequenza nominale solo se
il loop della radio è ancora in esecuzione. Controlla la frequenza sulla radio.
CRC, XOR e controllo di sequenza rilevano errori di protocollo, ma non sono
cifratura né autenticazione. CAT RX non effettua TX/PTT (è CAT TX, separato) né modifica firmware,
EEPROM o calibrazione. La modifica dei canali è separata, nell'editor canali.

Le operazioni USB sono serializzate fuori dal thread dell'interfaccia, conservano
byte residui dei pacchetti bulk e verificano i trasferimenti parziali.
Non vengono usati servizi in background. Queste funzioni sono testate
con USB simulata; mancano test OTG e RF con telefono/radio reali.

## Canali del Baofeng DM-32UV via USB (Beta)

Schermata "DM-32UV channels". Solo per il DM-32UV con firmware BricoHams basato su
RadioFoundry, con il cavo di programmazione (OTG, `115200` baud). Non funziona con il
firmware originale. Il codice dell'app ha letto una radio reale da un PC e la copia è
risultata identica byte per byte a quella dello strumento di riferimento; la scrittura è
stata provata solo su una radio simulata, e manca la prova del telefono con una radio reale.

1. Scegliere il cavo e collegare. Il cavo CH340 ha lo stesso identificatore USB di quello
   della Quansheng, quindi lo scegli tu. L'app controlla il protocollo, la Flash da 16 MB e
   la pagina di calibrazione di fabbrica. Se il firmware indica il tipo generico 6, l'app
   non può distinguere un DM-32UV da un DM-1801 Pro con lo stesso firmware: ti chiede di
   controllare il modello.
2. Copia completa dell'area CPS: configurazione, canali, zone, contatti, database degli ID
   DMR e avvisi vocali. Si salva nell'app con SHA-256 e si può esportare in uno ZIP. Non
   include la calibrazione, che non viene mai scritta. La copia può contenere chiavi:
   conservala in privato.
3. Cercare un canale per numero, nome o frequenza e modificare nome, RX, TX, FM o DMR,
   potenza, larghezza di banda, permesso di TX e toni CTCSS/DCS. La potenza è la scala 1-10
   della radio, non watt. Contatto, color code, slot e il resto si conservano ma non si
   mostrano. Non si aggiungono né si cancellano canali. I canali di altri modi (P25, NXDN,
   M17…) sono in sola lettura.
4. Scrivere: richiede la copia di questa connessione, mostra le modifiche e chiede conferma.
   Controlla che la radio non sia cambiata, scrive solo i settori da 4 KB diversi e rilegge
   ciascuno. Si ferma alla prima differenza e propone di ripristinare la copia. Non riavvia
   la radio e non trasmette.

Se una scrittura si interrompe (cavo scollegato, app chiusa), la schermata lo segnala finché
non ripristini: collega, fai la copia completa e l'app propone quella precedente.

La calibrazione di fabbrica (`0x1000`-`0xC8FFF`) e la sua copia (`0x710000`) sono protette:
se una modifica le toccasse, tutta la scrittura viene rifiutata.

## Editor canali Quansheng via USB (Beta)

Correzione locale dell'audit: il CRC fisico viene richiesto su 512 settori da
4096 byte, non con un comando da 2 MiB che supera il limite `0x073E`. Vengono
verificati indirizzo, lunghezza, stato e CRC di ogni settore, compreso l'ultimo.
Per applicare la correzione è necessario ricostruire e installare l'APK; non modifica
da sola una versione già scaricata. Vedi il
[rapporto di validazione](VALIDACION-INTEGRAL-V3-ANDROID.md).

Schermata «Edit Quansheng channels over USB (Beta)». È il porting Android
dell'editor web: stessi comandi F4HWN v6, v7 e v8, stesso backup e stessa scrittura
con rilettura. Modifica, aggiunge, copia ed elimina canali FM. Le altre versioni
vengono rifiutate subito alla connessione. I record dei canali sono uguali nei tag
v6.1.0, v7.0.0 e v8.0.0 del firmware; v7 non è stato provato su una radio reale.

1. Scegli il cavo (OTG con CDC o adattatore USB-seriale riconosciuto) e connetti.
   La radio viene identificata con `0x0514`. F4HWN v6.0 è in sola lettura.
2. Backup completo: calibrazione di 512 byte, Flash esterna di 2 MiB in
   blocchi da 128 byte con `0x0738`, CRC-32 verificato dalla radio con `0x073E`
   e firmware Main validato dall'intestazione `FMB1` e dal CRC. Richiede
   10-20 minuti a 38400 baud; lo schermo resta acceso. Viene salvato
   nell'archiviazione privata dell'app con `SHA256SUMS`. Richiede Labs v6.1+.
   Un blocco la cui risposta va persa viene ripetuto fino a 3 volte.
3. Leggi i canali: configurazione logica di 41344 byte (`0x051B`).
4. Scegli un canale e modifica nome, RX, TX, tono RX e TX (OFF, CTCSS in Hz come
   `88.5` o DCS come `D023N` / `D023I`), potenza (USER, LOW1-LOW5, MID, HIGH),
   banda stretta e blocco TX. Frequenze 136-174 e 400-470 MHz nella stessa
   banda, come sul web. Gli altri bit del canale vengono conservati.
5. Applica alla copia locale: non scrive ancora sulla radio. Puoi anche aggiungere
   un modello di paese o un CSV di CHIRP in memorie libere (mai sopra un canale
   esistente; i modelli arrivano con la TX bloccata) e recuperare singoli canali da
   un backup fatto con questa versione.
6. Scrivi: conferma, verifica di nuovo il backup tramite SHA-256 e controlla
   che la radio sia ancora uguale a quando l'hai letta. Nasconde i canali interessati,
   scrive blocchi da 8 byte (`0x051D`), li mostra di nuovo e rilegge l'intera
   configurazione. Se la rilettura non corrisponde, viene segnalato e non viene
   considerata riuscita. VFO, impostazioni, calibrazione e banchi sono protetti.

Scollegare, uscire dalla schermata o un qualsiasi errore della radio chiude la
sessione: è necessario riconnettersi e fare un backup prima di scrivere. Il selettore
file della schermata stessa non la chiude. Un backup si può salvare fuori dall'app
in uno ZIP e riportare indietro con le somme verificate: contiene la calibrazione di
quella radio e da solo non permette di scrivere. Non è una transazione resistente
alle interruzioni di alimentazione. Riavvia la radio dopo la scrittura.

## Satelliti SGP4 e inseguimento dei passaggi

Da Home apri Satellites. La schermata segue il flusso di Look4sat con design e codice
propri (non riutilizza il suo codice né le sue risorse) e i colori e il logo di
Bricohams: intestazione con conto alla rovescia al prossimo AOS o LOS e quattro
schede, **Passes**, **Map**, **Catalog** e **Settings**.

Il motore è **satellite.js 6.0.1** (MIT), nella distribuzione UMD, eseguito tramite
**Rhino 1.7.15** (MPL 2.0). Licenze, avvisi e collegamenti al codice sorgente sono
inclusi. Il file del motore ha SHA-256
`91fdd46e9523c6b232d24ff69fd5e9cade8471d20624a154df7d9c91dc212639`.
Un solo contesto Rhino serve tutti i satelliti; viene eseguito solo codice fisso
degli asset, mai contenuto scaricato, e il motore non ha accesso a Java.

1. **Dati.** In Settings, **Update TLE and frequencies** scarica via HTTPS il gruppo
   amatoriale di CelesTrak (fino a 256 KiB) e i trasmettitori di SatNOGS DB (fino a
   16 MiB; CC BY-SA 4.0). Se CelesTrak fallisce, i TLE si chiedono a SatNOGS e poi ad
   AMSAT. All'apertura o al ritorno sulla schermata l'aggiornamento è automatico se il
   catalogo manca o ha almeno 24 h. Dopo un errore si attendono 15 min prima di un
   altro tentativo automatico; il pulsante permette di riprovare subito, senza
   download duplicati. L'aggiornamento automatico si disattiva in Settings; non c'è un
   servizio periodico in background. I server ricevono la normale richiesta HTTPS
   (incluso l'IP), mai la tua posizione salvata né i canali. Si conservano i
   trasmettitori vivi e attivi dei satelliti del catalogo. Quelli con il downlink fuori
   da 136-174 e 400-470 MHz vengono solo mostrati; non sono proposti a nessuna radio.
   Se SatNOGS fallisce, i nuovi TLE si salvano con le frequenze precedenti e compare un
   avviso. **Import TLE file** resta disponibile senza rete. Entrambi si salvano in
   file privati dell'app con scrittura atomica. Si verificano lunghezza 69, checksum e
   NORAD; Alpha-5 e NORAD duplicati non sono ammessi. I TLE scadono dopo sette giorni.
2. **Osservatore.** Latitudine e longitudine in gradi e quota su WGS84 in **km**
   (-0.5 a 9). **Get phone position** chiede il permesso di posizione e cerca fino a
   180 s con GPS e rete; **Use last saved position** recupera quella precedente.
   Controlla età e precisione e premi **Save and calculate passes**. Elevazione minima
   da 0 a 60 gradi. **Hours to calculate**: da 1 a 240, 24 per impostazione
   predefinita. Una casella mostra le ore dei passaggi in UTC invece che nell'ora del
   telefono.
3. **Catalogo.** Elenco con ricerca per nome o NORAD, caselle e scorciatoie **All**,
   **With RX** (quelli con un downlink nella banda della radio) e **None**. Dopo il
   primo download vengono scelti quelli con downlink RX (fino a 20 del catalogo se non
   ci sono frequenze). La selezione salvata, compreso **None**, si conserva
   aggiornando o riaprendo. **Filter by mode** lascia nell'elenco e nei passaggi solo i
   satelliti che hanno un downlink nei modi scelti.
4. **Passaggi.** Si calcolano le ore scelte in Settings, giorno per giorno e al massimo
   fino a sette giorni dopo l'epoca di ciascun TLE, e l'elenco si riempie satellite
   per satellite. Ogni scheda mostra NORAD, nome, elevazione massima, giorno e ore di
   AOS e LOS nel fuso del telefono o in UTC, azimut di entrata e uscita, modi di
   SatNOGS, conto alla rovescia e una barra di avanzamento durante il passaggio. Il
   campionamento è di 5 s, con attraversamenti raffinati a 500 ms; molto sotto
   l'orizzonte il passo cresce, limitato in modo che l'elevazione non possa
   attraversare la soglia dentro un salto (sotto l'orizzonte cambia meno di
   0.3 gradi/s anche a 200 km), e in multipli di 5 s per conservare la griglia del web.
   AOS e LOS si riferiscono alla soglia di elevazione scelta.
5. **Dettaglio del passaggio.** Toccando una scheda o l'intestazione: radar polare
   (nord in alto, orizzonte al bordo, zenit al centro; verde AOS, rosso LOS, arancione
   la posizione attuale interpolata tra 60 campioni SGP4), azimut, elevazione,
   distanza e Doppler approssimato dal vivo, istanti con il loro fuso ed elenco dei
   downlink di SatNOGS da scegliere, oppure una frequenza scritta a mano.
   **Connect CAT: Doppler, SSTV and recording** apre CAT con quel passaggio e downlink.
6. **Mappa.** Mappa mondiale offline (coste di Natural Earth 1:110m, pubblico dominio),
   visibile dal primo avvio senza permesso GPS né osservatore. I satelliti compaiono
   quando ci sono TLE validi; senza rete si usa il catalogo salvato finché i suoi TLE
   sono validi. Senza osservatore non si disegna una posizione inventata né si calcolano
   passaggi. Gli errori dei TLE vengono mostrati. Mostra i satelliti scelti, la loro
   copertura (dove stanno sopra 0 gradi), la tua posizione e la traccia del satellite
   selezionato da 45 min prima a 45 min dopo. Tocca un satellite per selezionarlo. Si
   aggiorna ogni 5 s finché è visibile.

La posizione, la scelta dei satelliti e l'ultimo downlink scelto per satellite si
salvano in preferenze private; le esportazioni JSON di campo non le includono. Il CAT
della Quansheng corregge il downlink; l'uplink solo se ne scrivi uno e la radio ha
CAT RX v2 con la TX armata. Il CAT multi-radio corregge anche l'uplink pubblicato da
SatNOGS e permette di muoversi nella banda di un transponder lineare durante
l'inseguimento, con l'uplink calcolato (anche se è invertente). All'inizio imposta il
modo e il subtono di uplink sulle radio il cui protocollo lo permette, indica ciò che
va impostato a mano e alla fine ripristina ciò che ha cambiato. **Non validato su radio reali.**

### Grafico del passaggio e modalità Punta

Toccando un passaggio (o **Pass chart and aiming** in CAT) si apre il suo grafico polare: il centro è lo zenit (90°), il bordo l'orizzonte (0°), con anelli a 0°, 30° e 60° e i segni N, E, S, O. Viene disegnata tutta la traiettoria da AOS a LOS (un punto ogni 10 s) con indicatori di AOS, LOS ed elevazione massima; la parte già percorsa è grigia e il resto arancione (tratteggiato finché il passaggio non è iniziato). La posizione attuale del satellite si aggiorna ogni secondo. In alto compaiono il conto alla rovescia verso AOS o LOS, Az ed El attuali, altitudine e distanza, e sotto ogni trasmettitore con discesa e salita corrette per il Doppler per la tua posizione (manuale o GPS) e il suo modo.

Tocca **Aim** per usare i sensori del telefono: il grafico ruota in modo che in alto ci sia la direzione verso cui indica il bordo superiore del telefono (in verticale o piatto), un mirino segna quella direzione e una freccia porta al satellite con un testo che dice di quanto girare e alzare (per esempio, 23° a destra e 12° in su). Entro 5° di errore in azimut ed elevazione compare «On target». La direzione è riferita al nord vero (declinazione magnetica per posizione, altitudine e data). Con bassa precisione del sensore compare «Calibrate compass (move the phone in a figure eight)»; tieni il telefono lontano da metalli e magneti. Senza sensori di orientamento resta il grafico con il nord in alto e ne viene spiegato il motivo. I sensori funzionano solo con la schermata visibile e in modalità Punta, e lo schermo resta acceso; uscendo si spengono. La precisione va ancora validata con telefoni reali.

### Doppler RX del passaggio selezionato

**Connect CAT: Doppler, SSTV and recording**, nel dettaglio del passaggio, apre CAT con
un'istantanea di TLE, osservatore, downlink e finestra. Non connette USB né invia
comandi autonomamente. Connetti il dispositivo, entra in SAT RX e abilita CAT con F+8
(8 nel firmware vecchio) sulla radio.
Premi **Start Doppler for the selected pass** solo durante la finestra.
Non è previsto l'avvio programmato in background.

L'orbita viene propagata all'istante corrente e la velocità radiale è calcolata
come differenza di distanza centrata su un secondo. La correzione ricevuta è
`f_rx = f_nominal * (1 - velocidad_radial / 299792.458 km/s)`, arrotondata a
10 Hz. Sono richiesti elevazione non negativa, TLE valido e frequenza RX in banda.
Vengono inviati SET temporanei, mai PTT, canali o EEPROM. Se scrivi un uplink
facoltativo, una radio con CAT RX v2 e la TX armata riceve anche quella frequenza
corretta; con un altro firmware o senza armare si corregge solo la ricezione.

Dopo ogni conferma si attendono 750 ms prima dell'aggiornamento successivo,
anche se l'arrotondamento non cambia la frequenza; in questo modo si rinnova la lease di 3 s.
Non vengono accodate due operazioni USB simultanee. Il processo si arresta a fine
passaggio, TLE scaduto, orizzonte, disconnessione/errore, risposta non applicata,
intervallo/conferma di 2 s o più, orologio ripetuto/arretrato o salto UTC rispetto
al monotono superiore a 500 ms. I comandi manuali sono bloccati durante l'inseguimento;
il comando di arresto resta utilizzabile.

Arrestare, nascondere la schermata o scollegare annulla i SET futuri, tenta
STOP e chiude USB. Al ritorno non riprende: occorre riconnettersi e avviare
una nuova sessione. Se STOP fallisce, viene notificato, senza dichiarare il ripristino.
La lease è utile solo finché il firmware continua a eseguire il proprio loop.
La schermata mostra calcoli e ultima conferma, non una misura RF né una posizione
reale verificata. Manca la validazione sul campo dell'insieme telefono/cavo/firmware/radio.

**Due radio.** Con **Use another radio for the uplink** la radio principale riceve solo la
discesa e la seconda solo la salita, nel suo VFO A e senza split. Ognuna può usare USB o
Bluetooth, e l'app non lascia scegliere lo stesso dispositivo per entrambe. Mentre la radio
di salita trasmette, la sua frequenza non cambia se la radio comunica il suo stato di TX
(IC-705 e FTX-1); la discesa continua a essere corretta. Se una fallisce, l'inseguimento
termina su entrambe e l'avviso dice quale. L'app non preme il PTT di nessuna: trasmetti tu
dalla radio. **Non validato su radio reali.**

### Registrare il passaggio e cercare SSTV

Nella schermata CAT di un passaggio, **Record full pass (WAV until LOS)** registra il
microfono (collega l'altoparlante della radio) mentre il Doppler continua. L'audio
viene acquisito a 48 kHz e salvato ridotto 3:1 (media di tre campioni) in **WAV
16 kHz mono** nell'archiviazione privata dell'app, circa 1.9 MB al minuto. Si ferma a
LOS, dopo due ore, con **Stop pass recording** o uscendo dalla schermata;
l'intestazione WAV resta valida anche in caso di errore. Non è compatibile con la
ricezione SSTV dal vivo nello stesso momento.

In Satellites, Settings, **Pass recordings** elenca ogni WAV con durata e dimensione.
**SSTV** esamina la registrazione in finestre di 60 s ogni 23 s per le immagini corte e
di 350 s ogni 60 s per quelle lunghe, nei 15 modi. Se un'immagine compare in più
finestre conserva la copia con più righe. Salva le immagini PNG accanto al WAV.
**Export** copia il WAV dove scegli, **Save PNG image** copia un'immagine e **Delete**
elimina il WAV e i suoi PNG dopo conferma. Non c'è una misura della qualità del segnale.

### Rotore AZ/EL Bricohams

Nel dettaglio di un passaggio, **AZ/EL rotor: prepare and track this pass** apre il
controllo del rotore di [antenaSatCommrotor](https://github.com/Brico-Hams/antenaSatCommrotor)
tramite il suo Wi-Fi (`192.168.4.1`, unica destinazione HTTP senza TLS consentita) o tramite
BLE cifrato con PIN. Il telefono invia ora UTC, posizione, TLE e calibrazione di
nord/livello con la bussola; l'app avvisa degli attraversamenti del fine corsa del cavo,
dei passaggi troppo rapidi o zenitali, porta l'antenna all'AOS e attiva l'inseguimento
automatico mentre CAT corregge il Doppler. Guida completa in [ROTOR.md](ROTOR.md);
patch del firmware e versione a basso costo in
[hardware/rotor](../../../hardware/rotor/README.md). Non provato con un rotore fisico.

## Morse WAV sperimentale

Il selettore accetta audio, ma il lettore di Morse richiede RIFF/WAVE PCM a 8, 16, 24
o 32 bit o float, mono o stereo, 8-96 kHz, 0.1-60 secondi e massimo 8 MiB. In stereo
usa il canale con più segnale. Rifiuta FLAC, MP3, dati troncati e lunghezze incoerenti.

Lascia vuoti il tono e la velocità per rilevarli. Se li conosci, fissa il tono tra 300
e 1200 Hz (si cerca a +-100 Hz) e la velocità tra 5 e 45 parole al minuto (è ammessa
una differenza del 25 %). Il risultato indica il tono e la velocità usati.
Non è riconoscimento vocale né una misura di confidenza statistica.
L'output mostra testo, punti/trattini e un avviso di incertezza;
`?` identifica codici non riconosciuti, non tutti i possibili errori.

Registrazioni deboli, rumore, fading, spostamento del tono, temporizzazione
irregolare o valori fissati male possono produrre testo errato anche se
non appare `?`. Confronta il risultato con l'audio. Mantieni la schermata aperta
durante il calcolo: un cambio di configurazione o la chiusura dell'attività
può scartare il risultato in corso. L'importatore WAV non acquisisce dal
microfono e non trasmette.

## SSTV da un file audio

Da Home apri SSTV from audio e premi Decode SSTV audio (WAV, FLAC, MP3). Accetta
RIFF/WAVE PCM a 8, 16, 24 o 32 bit o float, mono o stereo, da 8000 a 96000 Hz; FLAC,
MP3 e altri formati si leggono con i codec del telefono. Il limite è di 310 s e 32 MiB.
In stereo si usa il canale con più segnale.

Modi: Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180 e
PD50/90/120/160/180/240/290. Il modo si riconosce dall'intestazione VIS con parità o,
se manca o è danneggiata, dal sincronismo di riga. Si può anche fissare a mano: in quel
caso le intestazioni di altri modi vengono ignorate. Viene decodificata la prima
immagine del file.

L'implementazione è propria: demodula la frequenza istantanea, corregge fino a
+-100 Hz di scostamento del tono e la deriva dell'orologio, e segna le righe perse.
Robot e PD usano i livelli video di ITU-R BT.601 (luminanza 16-235 e differenze di
colore 16-240), come altri programmi SSTV; Martin, Scottie e Wraase usano RGB a
intervallo completo. Riferimento tecnico consultato:
[Robot36 di Ahmet Inan, revisione fissata](https://github.com/xdsopl/robot36/tree/5860ded4716170b562c3e915c7eebb879742dcd4),
pubblicato come CC0. Non sono inclusi codice C né immagini di quel progetto.
Non è una ricompilazione né una copia dell'app Android Robot36.
Rilevare l'intestazione o le righe non dimostra che tutti i pixel siano corretti.

Da Android 10 in poi le immagini terminate si salvano da sole nella galleria
(`Pictures/RadiCodex`), a meno che tu non tolga la spunta alla casella, e Share picture
le invia da lì. Nelle versioni precedenti usa Save PNG image, che apre il selettore di
Android. La galleria o il provider scelto possono sincronizzarsi con un cloud: tienine
conto se il contenuto è privato.

Questa schermata non usa microfono, audio USB né PTT e non cambia la frequenza della
radio. Il comportamento con registrazioni RF e percorsi audio fisici deve ancora essere
validato; le prove sintetiche non lo sostituiscono.

## SSTV Robot36 via CAT: ricezione in sintonia e invio con PTT

Nella schermata CAT, sotto la connessione USB, sono disponibili tre azioni SSTV.

**Ricevere.** Avvia il Doppler del passaggio o sintonizza manualmente, collega
l'altoparlante della radio all'ingresso audio del telefono e premi *Record SSTV
(CAT keeps tuning)*. Riconosce i 15 modi. La registrazione usa la stessa acquisizione
della schermata microfono e non ferma l'inseguimento CAT, eseguito in un altro thread.
Premi *Stop recording and decode* al termine dell'immagine. Quando c'è un'immagine,
*Save the received picture (PNG)* apre il selettore dei documenti; in questa schermata
la connessione CAT si chiude mentre scegli la destinazione.

**Inviare.** È necessaria l'immagine Bricohams Satelliti con CAT TX v1 (comando
`0x7B02`, vedi `BRICOHAMS-FIRMWARE.md`). Passaggi:

1. Inserisci il nominativo. **È obbligatorio**: senza un nominativo valido il
   selettore non si apre, e viene stampato in basso a sinistra, con bordo nero e senza
   coprire la foto.
2. Collega l'uscita audio del telefono all'ingresso microfono della radio.
   La porta USB-C della radio resta per CAT; il telefono richiede jack da 3,5 mm o un
   hub OTG con audio.
3. Sulla radio, in SAT RX, premi il tasto 9: `CAT TX ARMED`.
4. Scegli il modo (Robot36/72, Martin M2, Scottie S2 o PD50/90), premi *Send SSTV via
   CAT PTT*, scegli l'immagine oppure premi *Take a photo to send* (viene raddrizzata e ritagliata al centro) e conferma la
   finestra con frequenza, nominativo e durata, che dipende dal modo.

L'app interroga la PTT e non trasmette se la radio non è armata, ha raggiunto il
limite o rifiuta TX. Attiva la PTT, attende la conferma della radio e solo allora
riproduce l'audio, rinnovando la lease ogni 400 ms. Se un rinnovo fallisce (tasto
premuto sulla radio, limite, blocco) o la schermata passa in background, interrompe
l'audio, rilascia la PTT e lo conferma con una nuova lettura. Se la rilettura
fallisce, la radio rilascia la PTT da sola dopo 1,5 s. L'audio è limitato a
110 s, al di sotto del timeout di 120 s della radio.

Trasmette sulla frequenza TX del VFO della radio, senza correzione Doppler di
uplink, e non è consentito durante l'inseguimento di un passaggio. È necessaria
una licenza e una frequenza autorizzata per SSTV. **Non convalidato su radio né RF.**

## Acquisizione microfono Morse e SSTV

Da Home apri Live Morse and SSTV. Seleziona il modo; in Morse il tono e la velocità
si rilevano da soli, oppure puoi fissarli tra 300 e 1200 Hz e tra 5 e 45 WPM. SSTV
ignora questi due campi. Il permesso `RECORD_AUDIO` viene richiesto solo premendo
Start audio capture. **Concedere il permesso non registra**: devi premere di nuovo
avvia. Il rifiuto non impedisce di importare WAV o usare le altre funzioni.
All'apertura dell'applicazione non inizia alcuna acquisizione.

L'ingresso è AudioRecord/MIC del sistema, PCM mono a 16 bit e 48 kHz.
Android seleziona il dispositivo di ingresso; non c'è selettore dei percorsi,
controllo del volume della radio né garanzia di compatibilità con un adattatore
audio USB. Il cavo CAT non implica il trasporto dell'audio.
Se l'hardware non supporta quel formato, l'apertura fallisce o l'ingresso
scompare, viene mostrato un errore e la risorsa viene rilasciata; non viene
inventato audio. Prova prima un segnale noto e verifica livello, saturazione e percorso.

In SSTV l'immagine compare mentre arriva e l'acquisizione termina da sola con l'ultima
riga; attende fino a 30 minuti. Se hai iniziato tardi, recupera da dove hai cominciato
ad ascoltare. Con *SSTV: keep receiving one picture after another until I press stop*
non c'è limite di attesa: ogni immagine terminata si aggiunge all'elenco e
l'acquisizione continua finché non premi stop. La barra del livello e la cascata
(300-2700 Hz, con segni a 1200, 1500 e 2300 Hz) indicano se arriva audio, se è debole o
se satura. Il modo si può fissare. Morse termina dopo **60 secondi**. L'audio resta solo
in memoria; di ciò che si riceve non viene scritto un WAV né inviato nulla in rete.

Le immagini si salvano nella galleria o come PNG come nella schermata dei file; Morse
mostra testo, punti/trattini e un avviso sperimentale.

Per inviare, scegli un'immagine: viene mostrata raddrizzata secondo il suo EXIF,
ritagliata al centro e con il nominativo; si può ruotare di 90 gradi e aggiungere un
testo. Da lì si riproduce con l'altoparlante, sempre dopo conferma, oppure si salva il
segnale come WAV mono a 16 kHz senza trasmettere nulla.

Puoi anche scattare la foto con l'app fotocamera del telefono (*Take a photo to send*;
chiede il permesso della fotocamera, e la foto va in un file privato che si cancella dopo la
lettura) o condividere un'immagine da un'altra app con *Send by SSTV*: viene solo caricata e
mostrata, mai inviata da sola.

Il testo facoltativo (fino a 120 caratteri, su più righe) si mette in alto, al centro o in
basso, in tre dimensioni e in bianco, giallo, ciano o nero, con bordo di contrasto. Se non ci
sta, si riduce; non copre mai il nominativo. *Show the picture with these settings* la mostra
prima dell'invio. Il testo e la foto sono anche nelle schermate CAT Quansheng e CAT
multiradio. L'app ricorda modo, testo, posizione, dimensione e colore, ma non l'immagine. Non
provato su un telefono reale.

Annullare e scartare l'audio, uscire, bloccare il telefono, aprire un'altra
attività o ruotare interrompe l'acquisizione quando si perde il primo piano,
rilascia il microfono e scarta il risultato in sospeso. **Non riprende** al ritorno.
L'anteprima dell'immagine non sopravvive alla rotazione. Non esiste un servizio né una
registrazione in background, e ricevere non attiva mai il PTT. Un risultato sintetico
corretto non convalida la ricezione RF reale né il percorso microfono di un telefono.

## Guida per modulo e radio CAT (1.1.0)

Riepilogo di ogni modulo di RadiCodex 1.1.0: scopo, passi base e tabella delle radio con CAT via USB OTG. **Non trasmettere mai senza antenna o carico fittizio**: nessun passo di questa guida lo richiede e i test diagnostici solo ricevono.

### Radio e CAT via OTG

| Radio | Identificativo USB | Baud | Come attivare il CAT |
| --- | --- | --- | --- |
| Quansheng UV-K5 con BH Satellite | `0x36B7` | `38400` | Firmware v0.5.7: in SAT RX premi F+8 (CAT remoto); agisce sul VFO e torna alla tua frequenza. Firmware vecchio: SAT RX e tasto 8. |
| Yaesu FTX-1 | `0x10C4:0xEA70` | `38400` | Porta Enhanced COM (CAT-1) con lo stesso CAT-1 RATE sulla radio; firmware MAIN 1.08 o successivo. |
| (tr)uSDX | `0x1A86:0x7523` | `115200` | Firmware 2.00t o successivo; con uno precedente l'app prova `38400`. |
| QRP Labs QMX+ | `0x0483:0xA34C` | `38400` | Porta COM USB virtuale; la velocità non conta. Senza antenna: non trasmettere con essa. |

Le altre radio del menu CAT multiradio (FT-817/818, FT-857/897, IC-705, QDX) sono nei tutorial. Una radio che non risponde non viene forzata: controlla cavo, porta e baud.

#### CAT multiradio via Bluetooth

In **Connection** scegli USB o Bluetooth, e l'app lo ricorda. Il Bluetooth classico (porta seriale SPP) è pensato per l'IC-705 e il TH-D75 con il loro Bluetooth, e per FT-817/818/857/897 con un adattatore seriale Bluetooth.

- Associa prima la radio o l'adattatore nelle impostazioni del telefono: l'app mostra solo i dispositivi già associati. Da Android 12 chiede il permesso dei dispositivi nelle vicinanze.
- La velocità dell'adattatore si imposta nell'adattatore stesso e deve coincidere con quella del CAT della radio.
- **Cancel connection** interrompe un tentativo troppo lungo.
- Se il collegamento si perde, l'app fa come quando si scollega l'USB: termina l'inseguimento, chiude la connessione e lo dice. Per tornare, premi **Connect**.
- **Via Bluetooth l'app non trasmette**: né la prova del PTT né SSTV. Se il collegamento cadesse in TX, l'ordine di rilasciare il PTT non arriverebbe alla radio. Usa il PTT della radio o collega via USB.

Non validato con radio o adattatori Bluetooth reali.

### Moduli: scopo e passi

| Modulo | Scopo | Passi |
| --- | --- | --- |
| Registro | Registrare contatti General, POTA e SOTA con ADIF e JSON. | Crea il registro, aggiungi contatti, cerca, importa ADIF con anteprima o esporta. |
| ARDF | Sessioni di radiogoniometria con GPS, timer delle volpi, livello in diretta, triangolazione e percorso. | Avvia la sessione, sincronizza il timer, annota osservazioni e rilevamenti, controlla le statistiche ed esporta. |
| Morse | Testo in Morse e audio WAV sperimentale. | Scrivi punti e linee o importa un WAV e controlla il risultato. |
| SSTV | Immagini SSTV da un file, microfono o CAT. | Ricevi o importa (il modo si riconosce da solo o si fissa) e salva o condividi l'immagine; per la TX usa il tuo nominativo e un carico fittizio. |
| CAT Quansheng | Sintonia remota in ricezione dell'UV-K5. | Collega via OTG, scegli il dispositivo, attiva il CAT sulla radio (tabella), sintonizza e premi STOP alla fine. |
| CAT multiradio | Controllo di FTX-1, (tr)uSDX, QMX+ e altre radio. | Scegli modello, USB o Bluetooth e baud, collega, leggi o cambia frequenza e modo; PTT solo via USB con carico fittizio confermato e mai con la QMX+. |
| Modi digitali | FT8, FT4 e FT2 con decoder proprio (OSD e decodifica a priori). | Scegli modo e banda, ascolta l'audio USB o un WAV e controlla le decodifiche. |
| Ricevitore dal vivo | Morse e SSTV con il microfono. | Concedi il permesso, acquisisci e decodifica; controlla il livello. |
| Satelliti | Passaggi SGP4 da 1 a 240 ore, Doppler e mappa. | Aggiorna i TLE, imposta la posizione, filtra per modo se vuoi, scegli un passaggio e segui il Doppler. |
| Editor canali Quansheng | Leggere, modificare, aggiungere, copiare ed eliminare i canali dell'UV-K5 (F4HWN v6, v7 e v8), con modelli, CSV e backup ZIP. | Fai il backup completo, leggi, modifica, scrivi e verifica la rilettura. |
| Canali DM-32UV | Copia completa e modifica dei canali del DM-32UV con firmware BricoHams (RadioFoundry). | Scegli il cavo, fai la copia completa, cerca un canale, modifica, scrivi e controlla la rilettura. |
| RT-950 Pro via Bluetooth | Copia completa, singoli canali, CSV, zone e APRS dell'RT-950 Pro. | Leggi la copia completa, scegli una zona, modifica un canale o importa un CSV nei posti liberi e conferma; l'app rilegge ciò che ha scritto. La copia si può salvare in uno ZIP e riportare indietro. |
| Ferrite Link | Canali, contatti, orologio e APRS di una RT-950 con firmware Ferrite via Bluetooth LE. Mostra la batteria della radio in percentuale e volt. | Premi Scan for radio, collega, scrivi il PIN e guarda lo stato: la batteria si aggiorna ogni minuto e avvisa se è bassa. |
| OpenGD77 | Schermo e orologio UTC di una radio OpenGD77. | Collega, scegli il dispositivo e usa Schermo, Orologio o Ping. |
| Diagnostica e Bridge | Provare radio e moduli senza trasmettere. | Premi Scan USB devices e poi Test o Test all. |
| Aggiornamenti | Aggiornare l'app (solo build GitHub). | Cerca, controlla e conferma l'installazione. |

I TLE si scaricano da CelesTrak e, se fallisce, da SatNOGS e poi AMSAT; puoi anche importarli offline.

### Diagnostica e Bridge

Dalla Home apri Bridge / USB diagnostics. Rileva le radio collegate via OTG (Quansheng, FTX-1, (tr)uSDX e QMX+) e verifica apertura USB, identificazione, lettura della frequenza, impostazione di una frequenza di prova in ricezione, rilettura e ripristino dell'originale. Non trasmette né scrive memorie.

- Premi Scan USB devices e poi Test su una radio, oppure **Test all** per tutte le radio e i moduli.
- Sulla Quansheng il test dei moduli legge collegamento, canali, calibrazione, slot, preset, ARDF e passaggi; la radio deve essere in SAT RX con il CAT attivo.
- Condividi o salva il rapporto alla fine.
- Il bridge TCP è opzionale: inoltra il CAT della radio scelta a un PC sulla rete locale senza autenticazione. Attivalo solo su una rete fidata e spegnilo dopo; funziona solo con lo schermo aperto.

### Posizione GPS

In Satellites, Get phone position chiede il permesso di localizzazione, precisa o approssimata. Cerca fino a 180 s con GPS, rete e fused, mostra i satelliti visti e usati e affina la precisione prima che tu controlli e salvi. Con il permesso approssimato la precisione è di diversi km, sufficiente per i passaggi. Se non arriva la posizione, esci all'aperto, controlla la localizzazione del telefono, usa l'ultima posizione salvata o scrivi le coordinate. La posizione resta sul telefono.

### GrapheneOS

L'app non usa servizi Google e non contiene codice nativo, quindi non ha bisogno di Google Play. Verificata su un emulatore Android 16 senza servizi Google, con i sensori disattivati e senza JIT nella vista web; non ancora provata su un Pixel con GrapheneOS.

- **USB:** per impostazione predefinita GrapheneOS blocca le nuove connessioni USB a telefono bloccato. Sbloccalo e poi collega il cavo. L'opzione è in Impostazioni > Sicurezza > Protezione dagli exploit > Porta USB-C.
- **Sensori:** senza il permesso Sensori la bussola non fornisce dati e Punta, il rotore e l'ARDF non possono orientare il telefono.
- **Rete:** senza il permesso Rete non funzionano la stazione remota, i TLE e gli aggiornamenti. CAT, canali e SSTV continuano a funzionare.
- **Posizione:** per impostazione predefinita c'è solo il GPS e la prima posizione può richiedere più tempo. Puoi anche scrivere il locator.
- **File:** l'app usa il selettore di sistema e non chiede permessi di archiviazione.

### Aggiornamenti (OTA)

Solo nella build GitHub; la build F-Droid non ha l'aggiornatore. Updates, dalla Home, cerca nuove versioni a mano o ogni giorno, di default su reti non a consumo. Prima dell'installer Android si verificano firma del manifest, SHA-256, dimensione, pacchetto e certificato; Android chiede sempre la tua conferma e non ci sono installazioni silenziose. Dopo l'aggiornamento l'app mostra le novità e avvisa anche quando cambia il firmware di una radio collegata.

## Compilazione

Requisiti: JDK 17, Android SDK 35, Build Tools 35.0.0 e accesso ai
repository ufficiali delle dipendenze durante la prima compilazione.
Il repository non include SDK, JDK, certificati né chiavi debug.

```powershell
$env:JAVA_HOME = 'C:\ruta\jdk-17'
$env:ANDROID_HOME = 'C:\ruta\android-sdk'
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
```

Il wrapper usa Gradle 9.9.4 con SHA-256 ufficiale fissato. AGP 9.5.3 e Kotlin
2.5.0 sono fissati. L'applicazione usa le viste Android e SQLite della
piattaforma, senza Compose, Room né backend: riduce le dipendenze di runtime
e permette di verificare prima archiviazione e permessi reali.
Le librerie di runtime sono usb-serial-for-android 3.9.0 e le relative
annotazioni AndroidX, Rhino 1.7.15 e satellite.js 6.0.1 incorporato come asset.
JUnit, Robolectric e AndroidX Test
fanno parte solo dei test.
Le loro licenze non sostituiscono quelle di Android, Gradle o del progetto.

Output:

- `android/app/build/outputs/apk/debug/app-debug.apk`.
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- Report in `android/app/build/reports/`.

Per distribuire un insieme verificato su Windows, con gli stessi requisiti:

```powershell
.\scripts\build-android.ps1 -OutputDirectory 'C:\ruta\entregas\Android-0.9.0-beta'
```

La destinazione deve essere nuova. Lo script esegue test/lint, verifica le firme
APK e include applicazione, APK strumentata, guida, licenze, `build-info.json`
e `SHA256SUMS`. Il manifest identifica revisione, stato dirty, fonti tramite
hash, capacità e funzioni non disponibili. Dichiara sempre firma debug e test
fisico in sospeso; la compilazione non diventa una versione stabile.

Con telefono/emulatore di test connesso e autorizzato via ADB:

```powershell
.\android\gradlew.bat -p android :app:connectedDebugAndroidTest
```

Usa un dispositivo di test. Ogni test strumentato della persistenza
rimappa `bricohams.db` a un database privato `instrumentation-<UUID>.db`;
non apre né pulisce il log di stazione reale e rimuove solo il proprio database.
L'APK di test non è l'applicazione di uso quotidiano.

## Validazione effettuata e in sospeso

La validazione storica iniziale comprendeva 84 test host; il riepilogo di cento test
che segue corrisponde alla base upstream 0.8.0 e non certifica che questa integrazione
e i suoi nuovi test siano stati eseguiti con Java 8.

Cento test host: sette per modelli/ADIF, quattro per importazione
ADIF, tre per audio, dodici per archiviazione/interfaccia, otto per protocollo CAT, due per la schermata CAT,
cinque per il codec dei canali, cinque per memoria/backup/scrittura Quansheng e otto
per USB CDC/seriale simulato, quattro per il nucleo Robot36 (incluso andata e ritorno del codificatore), due per la schermata SSTV,
quattro per invio SSTV tramite PTT CAT con radio simulata,
quattro per SGP4/TLE e motore condiviso, quattro per l'inseguimento, due per la schermata satelliti,
tre per elenco e radar dei passaggi, due per download e catalogo, due per la mappa, due per la registrazione dei passaggi,
cinque per acquisizione PCM, sei per schermata microfono e sei per statistiche ARDF.
Verificano SQLite dopo chiusura/riapertura, aggiornamento/eliminazione,
esportazione JSON, coordinate nulle/valide, avvio schermate,
salvataggio e ricreazione attività, ordinamento UTC con frazioni e ripristino
JSON idempotente con rollback per conflitti/dati non validi. L'audio sintetico viene confrontato a
8/16/44.1/48 kHz e 5/15/30/45 ppm, incluso silenzio e tono errato.
Non sono misure di errore su registrazioni reali.
ARDF verifica 222.39016 m attraversando la linea del cambiamento di data all'equatore
(tolleranza 0.01 m), ordinamento UTC, medie separate per beacon, sessioni
isolate dopo chiusura/riapertura SQLite e visualizzazione della cronologia.
Vengono testati lacune, precisione, posizioni vecchie/future/ripetute,
registrazioni simultanee e ID duplicati. Non sono misure GPS sul campo.
L'acquisizione verifica esattamente 2880000 campioni per il limite di 60 s,
interruzione manuale senza riempimento, annullamento prima dell'apertura e durante lettura
bloccante, errori espliciti e rilascio. La schermata verifica permesso
senza avvio automatico, decodifica di Morse noto e Robot36 320x240 da
ingresso simulato, recupero dopo errore, timer e annullamento all'uscita
senza ripresa. Non sono test di AudioRecord su hardware reale.

CAT verifica CRC con vettore noto, frame di tutte le lunghezze,
CRC `FFFF` delle risposte upstream, identificazione, rumore/timeout, sequenza
e wrap, bande, annullamento SET e differenza tra accodato/applicato.
CDC verifica permessi, selezione non ambigua, configurazione, scritture
parziali, lettura di un pacchetto in più chiamate, errori e chiusura.
Gli adattatori seriali verificano selezione dei driver tramite VID/PID,
rifiuto di multipporta/sconosciuti, parametri 38400 8N1, lettura parziale,
propagazione degli errori senza ripetere SET e chiusura se la configurazione fallisce.
Il test integrato percorre schermata, identificazione, SET RX e STOP prima
della chiusura quando l'attività viene nascosta, usando un dispositivo simulato.
Canali: lettura di toni, potenza e flag; modifica che cambia solo i byte del canale;
tutti i 50 CTCSS e 104 DCS andata e ritorno; rifiuti senza modificare la
copia. Una radio F4HWN simulata verifica backup completo (CRC della radio,
Main, calibrazione), SHA-256 su disco, ordine di scrittura web, rilettura e
blocchi per impostazioni, radio modificata, v6.0, CRC e blocco rifiutato.
L'audit successivo aggiunge verifiche dei 512 settori CRC,
metadati della risposta errati, lettura fisica non identificata o con
intervalli che causano overflow di un intero, e annullamento di backup/scrittura.
La sessione dell'editor è legata al primo piano e alla sua generazione:
uscire, scollegarsi o invalidarla impedisce il successivo scambio USB e
scarta le attività obsolete non ancora iniziate. Un comando già inviato
potrebbe essere stato applicato; l'annullamento non esegue rollback né rende
atomica una scrittura. Conserva il backup e ripeti identificazione,
lettura e verifica prima di scrivere di nuovo. I test schermata verificano
errori senza USB e cancellazione delle copie di modifica all'uscita,
senza ripresa automatica. Dopo un errore il trasporto viene chiuso ed è
necessaria una nuova connessione, non basta premere di nuovo Backup.
I risultati correnti, separati da main
pubblicato e dai test fisici, sono nella
[matrice di validazione](VALIDACION-INTEGRAL-V3-ANDROID.md).
ADIF verifica andata/ritorno, etichette dentro commenti, intestazione facoltativa,
orari in minuti, campi non conservati, record troncati/non validi e ASCII.
SQLite verifica duplicati e rollback con un effettivo errore di inserimento iniettato,
migrazione da un database versione 1 con backup preventivo, migrazione fallita che
lascia intatta la versione 1, contatti separati per log, chiavi esterne e copie JSON
versione 1 e 2. Per i log si verificano riferimenti POTA/SOTA, BAND e i campi di
attivazione in ADIF; per l'inserimento rapido UTC automatico, RST per modo, frequenza
conservata, log dopo la rotazione e l'avviso di duplicato con Do not save e Save anyway.
La regola dei duplicati viene verificata per nominativo, banda, modo, giorno UTC e log.
L'interfaccia prova ricerca dopo rotazione e anteprima con annullamento/accettazione.
SSTV verifica geometria 320x240, temporizzazione iniziale, livelli di grigio a
8/16/48 kHz e barre RGB/CMY a 8 kHz: errore massimo di 12 livelli per canale
nei punti interni di grigio e 15 in quelli di colore verificati.
Vengono rifiutati VIS diverso, parità errata, silenzio, perdita di righe
e campionamenti/durate non supportati. L'interfaccia esporta un PNG che viene
riaperto e verificato come 320x240 e non propone l'esportazione dopo un errore.
Non sono state misurate tassi di errore né qualità su registrazioni reali.
SGP4 confronta un TLE di test fisso con il web: epoca, azimut/elevazione
(tolleranza 0.00001 gradi), distanza (1 m), AOS/LOS (500 ms), massimo e
Doppler a passi di 10 Hz. Vengono verificati checksum, anzianità, bande,
finestra, rinnovo senza cambio frequenza, annullamento, orologio discontinuo,
risposta tardiva/in sospeso ed errori USB. Il test combinato applica
il Doppler calcolato a una radio CAT simulata e ripristina la frequenza nominale con STOP.
Il radar verifica la proiezione polare (nord, est, zenit e sotto l'orizzonte),
l'interpolazione dell'azimut attraversando il nord, la traiettoria campionata contro
SGP4 (0.5 gradi tra i campioni) e i conti alla rovescia delle schede.
Il motore condiviso verifica due osservatori nello stesso contesto Rhino, la posizione
subsatellitare (altitudine e latitudine della ISS) e che i passaggi coincidano ancora
con il web dopo il passo adattivo. Il download verifica l'accorciamento dei nomi di
CelesTrak, il filtro di SatNOGS (vivo, attivo, in banda, NORAD del catalogo), JSON
danneggiato, solo HTTPS e l'andata e ritorno dei file privati. La mappa verifica
proiezione, copertura della ISS (20.4 gradi d'arco a 420 km), taglio
all'antimeridiano e il contorno incluso.
La registrazione usa una sorgente PCM simulata: si ferma a LOS, riduce 3:1, lascia
un'intestazione WAV valida e trova un'immagine Robot36 inserita a 50 s in una
registrazione di 125 s; si verificano anche le finestre e un WAV estraneo.
L'interfaccia scarica un catalogo simulato, calcola passaggi, apre il dettaglio con
radar e downlink di SatNOGS, passa il piano a CAT, rifiuta un downlink fuori banda,
mostra la mappa, filtra e deseleziona satelliti, valida l'osservatore ed elimina una
registrazione e i suoi PNG dopo conferma. CAT rifiuta un passaggio scaduto senza SET e
chiudendo USB. Nei test non si è scaricato dai server reali né si è provata la
registrazione con AudioRecord reale.

L'APK e l'APK strumentata vengono compilate. Lint termina senza errori;
restano avvisi su versioni più recenti di dipendenze di test, forma
dell'icona originale, tipografia, plurali e parole senza accento. Non vengono soppressi né considerati errori funzionali.

Non c'è un telefono Android connesso né un emulatore eseguito in questa validazione.
I test strumentati sono compilati, **non eseguiti**.
Restano in sospeso installazione, usabilità e permessi su telefono, GPS reale,
percorsi audio reali e tutte le funzioni indicate come non implementate.
