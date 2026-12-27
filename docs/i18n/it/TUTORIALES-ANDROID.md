# Tutorial di RadiCodex by BricoHams

Guida passo passo all'unica APK RadiCodex by BricoHams (`org.bricohams.radicodex`, app nativa Kotlin). Ogni tutorial indica l'obiettivo, che cosa serve, i passaggi con i testi esatti dello schermo, il risultato atteso e gli errori più comuni. Ambito tecnico completo e limiti sono in [RadiCodex by BricoHams](ANDROID.md). Le funzioni indicate come sperimentali non sono state validate con una radio reale: provale prima con un carico fittizio o solo in ricezione. L'app non ha un'interfaccia in italiano (offre Español, English (US), Français e Deutsch): le etichette tra virgolette sono quelle inglesi (English (US)) della schermata.

## Prima di iniziare

### Installazione e requisiti

**Obiettivo:** avere l'APK installata e funzionante.

**Serve:** un telefono con Android 8.0 (API 26) o successivo. L'app non richiede né server né account.

1. Scarica l'APK e verifica lo SHA-256 pubblicato (vedi [RadiCodex by BricoHams](ANDROID.md)).
2. Apri il file dal gestore file o dal browser. Android chiederà di autorizzare l'installazione da quell'app: accetta solo per questo passaggio.
3. L'APK non viene distribuita tramite Google Play. Le APK di debug usano la chiave debug; l'APK di rilascio `RadiCodex-1.1.0.apk` è firmata con la chiave di rilascio solo se la release la include (verifica il suo SHA-256).
4. Apri RadiCodex. Vedrai l'avviso "Local data. Export your data before uninstalling."

**Risultato atteso:** la schermata principale con sezioni come "Station", "Radio and CAT", "Satellites", "Digital modes", "Channels and templates", "Logbook" e "Tools".

**Errori comuni:**

- Android blocca l'installazione: manca l'autorizzazione a installare dall'app che apre l'APK.
- Disinstallare l'app cancella i dati locali (SQLite privato): usa prima "Export all data as JSON".

### Permessi e perché vengono richiesti

RadiCodex non raccoglie né invia dati. Questi sono i permessi del manifest e il loro scopo:

| Permesso | A che cosa serve |
| --- | --- |
| Posizione (precisa e approssimativa) | Una posizione puntuale per le osservazioni ARDF, la triangolazione, il profilo e "Get phone position" nei Satelliti. GPS continuo solo mentre registri un percorso con "Record route" e la scheda ARDF è visibile. Nessun tracciamento in background |
| Microfono | Solo quando avvii un'acquisizione: "Start audio capture", la registrazione in CAT, i modi digitali o la voce della stazione remota. Concederlo non avvia la registrazione |
| Internet e stato della rete | Download HTTPS di TLE (CelesTrak e, in caso di errore, SatNOGS o AMSAT) e frequenze (SatNOGS), collegamento Wi-Fi al rotore (192.168.4.1) e le funzioni di rete che scegli: aggiornamenti, stazione remota, chat APRS, Fox Hunt e bridge TCP |
| Bluetooth (ricerca e connessione) | Rotore AZ/EL, RT-950 Pro e Ferrite Link, oltre ad altri apparecchi Bluetooth |
| Vibrazione | Avviso del timer delle volpi prima di ogni cambio |
| USB host | Radio tramite cavo OTG. Android chiede il permesso per ogni dispositivo e non si collega mai da solo al collegamento |

Microfono, GPS, USB host, BLE e bussola non sono obbligatori per installare l'app: senza di essi si disattivano solo le funzioni corrispondenti.

### Scegliere la lingua

1. Nella schermata principale apri "RadiCodex language".
2. Scegli "System language", Español, English (US), Français o Deutsch.

**Risultato atteso:** la lingua viene salvata sul telefono e applicata a tutte le schermate. Nominativi, nomi dei canali e file dell'utente non vengono tradotti.

## Tutorial

### 1. Log di stazione

**Obiettivo:** registrare contatti, cercarli e spostare i dati in sicurezza.

**Serve:** solo il telefono. Funziona offline.

**Aggiungere un contatto**

1. Apri la scheda "Logbook". Per un log POTA o SOTA, creane uno in "Logbooks": compila il nome del log, "Park or summit reference (blank for General)" (esempi EA-0123 e EA4/MD-001), "My station call" e premi "Create logbook".
2. Digita "Callsign" (da 3 a 20 caratteri: lettere, cifre e /).
3. Lascia vuoto "ISO UTC (blank = current time when saving)" oppure digita la data.
4. Compila "Frequency MHz", il modo, "Report sent", "Report received" e "Notes".
5. Premi "Save new contact".

**Risultato atteso:** il contatto viene salvato sul telefono; nominativo e note vengono svuotati, frequenza e modo restano. Se esistono già lo stesso nominativo, banda e modo, appare un avviso con "Do not save" o "Save anyway". Per modificare, tocca il contatto e usa "Save contact changes", "Cancel editing" o "Delete this contact" (con conferma).

**Cercare**

1. Digita in "Search this logbook: call, notes, mode or frequency".
2. Premi "Search contacts"; per rivedere tutto, "Show all contacts".

Vengono mostrati i 50 risultati più recenti; le esportazioni includono l'intero log.

**Importare ADIF con anteprima**

1. Premi "Import ADIF into this logbook (preview)" e scegli il file.
2. Controlla l'anteprima: elenca i "Fields NOT kept" e salta i contatti identici. Nulla viene salvato finché non accetti.
3. Accetta per importare in un'unica transazione.

Si accetta solo ADIF ASCII fino a 16 MiB e 50000 contatti. Fai prima una copia JSON.

**Copia JSON e ripristino**

1. Per salvare: "Export all data as JSON" (schermata principale) o "Export full JSON (with accents)" (log).
2. Per ripristinare: "Import Bricohams JSON backup", finestra "Import local backup", "Choose JSON". Non sovrascrive mai: se un ID è in conflitto, l'intera importazione viene annullata.

**Esportare per LoTW**

1. Premi "Export this logbook as ADIF (ASCII)".
2. Firma e carica il file con TQSL su un computer: questa APK non carica su LoTW.

**Errori comuni:**

- Nominativo rifiutato: deve contenere lettere, cifre e /.
- Riferimento POTA o SOTA nel formato sbagliato (EA-0123, EA4/MD-001).
- ADIF con UTF-8 o caratteri di controllo: non accettato; conserva l'originale.

### 2. ARDF e GPS

**Obiettivo:** annotare osservazioni di beacon con la posizione del telefono, seguire i turni delle volpi, misurare il livello e incrociare i rilevamenti.

**Serve:** permesso di posizione e cielo aperto per il GPS (facoltativo: si può salvare senza coordinate).

1. Nella scheda "ARDF" digita "New session name" e premi "Create ARDF session" (oppure "Select session").
2. Indica "Beacon (1-10)" e "Observation notes".
3. Premi "Get GPS position once (180 s)" e accetta la finestra "Position for ARDF". Attendi la posizione.
4. Premi "Save manual observation".
5. Premi "Session statistics and observations" per controllare e "Export sessions and contacts as JSON" per salvare.

**Risultato atteso:** l'osservazione viene salvata con la posizione del telefono (non quella del beacon) se c'è una posizione recente; altrimenti viene salvata senza coordinate. Ogni posizione serve per una sola osservazione e quelle simulate vengono scartate. Le statistiche sommano segmenti GPS con precisione di 50 m o migliore, età di 30 s o meno e distanza di 120 s o meno; non sono un percorso completo.

**Timer delle volpi**

1. In "Fox timer" scrivi "Number of foxes (1-10)" e "Seconds per fox (5-999)".
2. Premi "Sync: fox 1 starts now" proprio quando la volpe 1 inizia a trasmettere. Vedrai la volpe in onda e il tempo che le resta.
3. Il telefono vibra 10 s prima di ogni cambio (meno se il turno è breve), senza suono. La casella del beacon si riempie da sola con la volpe in onda se non la scrivi a mano.
4. Premi "Stop timer" alla fine.

**Livello del segnale in diretta**

1. Nella schermata CAT collega una volta, via USB o Bluetooth, una radio che dia il livello: FTX-1, IC-705, FT-817/818/857/897, TH-D75 (barre da 0 a 5) o QMX. Con (tr)uSDX, QDX e altre radio, scrivi il livello a mano.
2. Premi "Read level from the radio". Vedrai il livello, se sale o scende, e il massimo e il minimo dell'ultimo minuto. Non è uno strumento calibrato.
3. "Use the level from the radio" lo copia nell'osservazione di triangolazione. "Stop reading" termina.

**Triangolazione**

1. Scrivi "Hunt name" e premi "Create hunt".
2. Indica la tua posizione con "Use phone GPS", a mano o con il locator.
3. Scrivi il rilevamento verso il segnale, o usa "Compass: point and capture bearing", e premi "Save observation".
4. Ripeti da un altro posto: servono almeno 2 rilevamenti che non siano quasi paralleli. Il disegno mostra gli osservatori, i rilevamenti e la posizione stimata, senza cartografia.
5. "Open the estimate in a map" usa l'app di mappe del telefono.
6. Esporta con "Export hunt as CSV", "Export hunt as JSON", "Export GPX (observers and estimate)" o "Export KML (bearings and estimate)". I file contengono posizioni: valuta con chi li condividi.

**Percorso a piedi**

1. Con una ricerca aperta premi "Record route" e concedi la posizione precisa.
2. Lascia visibile la scheda ARDF: la registrazione va in pausa se nascondi la schermata e termina se cambi scheda. Non registra mai in background.
3. Premi "Stop recording". Il percorso resta sul telefono ed è incluso in "Export GPX (observers, estimate and route)". "Delete route" lo elimina.

**Statistiche del Quansheng**

1. Collega via USB un Quansheng con il firmware BricoHams ARDF e premi "Read statistics from the radio" in "Quansheng ARDF statistics".
2. Premi "Save CSV". La radio perde quei dati quando si spegne; l'app non vi scrive nulla.

**Errori comuni:**

- "No recent position after 180 s": cerca il cielo aperto o attiva il GPS.
- GPS disattivato o senza permesso: l'osservazione viene salvata senza coordinate.
- "At least 2 bearings are needed.": aggiungi un'osservazione da un altro posto.

### 3. USB CAT RX (F4HWN, sperimentale)

**Obiettivo:** sintonizzare la ricezione di una Quansheng con l'immagine Bricohams SAT RX v1 (base F4HWN v6+).

**Serve:** cavo USB OTG dati (CDC ACM o adattatore a porta singola CH34x, CP210x, FTDI o Prolific). In questa schermata il CAT funziona solo via USB; per le radio con Bluetooth usa il CAT multiradio.

1. Sulla radio attiva SAT RX e premi F+8 (nel firmware vecchio il tasto 8, `CAT READY RX`).
2. Nell'app apri "Quansheng UV-K5 CAT" (schermata "USB / CAT radio") e premi "Choose USB device".
3. Accetta il permesso USB di Android.
4. Premi "Query CAT RX" per confermare lo stato.
5. Digita "RX frequency MHz (up to 5 decimals)" (passi da 10 Hz, VHF 136-174 o UHF 400-470) e premi "Tune RX (renewed until STOP)".
6. Per terminare, "STOP: return to nominal RX" e "Disconnect USB".

**Risultato atteso:** l'app rinnova la sintonia ogni 1,2 s; se smette di farlo, la radio torna alla RX nominale dopo 3 s. I tasti 4, 5 e 6 della radio tornano alla modalità manuale.

**Doppler di un passaggio:** dai Satelliti scegli un passaggio, collega il CAT e premi "Start Doppler for the selected pass" (solo nella finestra del passaggio); "Stop tracking and disconnect USB" lo termina.

**Errori comuni:**

- Nessun dispositivo: controlla adattatore OTG, cavo e firmware; non viene mai usato un dispositivo qualsiasi.
- Permesso USB rifiutato o scaduto: scegli di nuovo il dispositivo.
- USB scollegato: scegli di nuovo il dispositivo prima di usare il CAT.

### 4. Editor di canali Quansheng (Beta)

**Obiettivo:** modificare, aggiungere, copiare ed eliminare canali FM su F4HWN v6, v7 e v8. Le altre versioni vengono rifiutate alla connessione.

**Serve:** cavo USB OTG, firmware Labs v6.1 o successivo (F4HWN v6.0 è in sola lettura) e da 10 a 20 minuti per la copia.

1. Apri "Quansheng channels" e premi "1. Choose USB device and connect".
2. Premi "2. Full backup (2 MiB Flash, 10-20 min)". La copia viene salvata e verificata nella memoria privata dell'app con SHA256SUMS. "Save a backup outside the app" crea uno ZIP e "Bring back a saved backup" lo recupera. Contiene la calibrazione di quella radio: conservalo in privato e non usarlo su un'altra.
3. Premi "3. Read channels from the radio".
4. Premi "4. Choose channel" e modifica Name (1-10 ASCII), RX (MHz), TX (MHz), tono RX e tono TX (OFF, CTCSS in Hz come 88.5, o DCS come D023N / D023I), Power (USER, LOW1-LOW5, MID, HIGH), Narrow band (12.5 kHz) e "Lock TX on this channel".
5. Premi "5. Apply changes to the local copy". Sempre nella copia locale puoi anche usare:
   - "Add as a new channel" o "Copy the chosen channel" in una memoria libera (1-1024), oppure "Delete the chosen channel".
   - "Add a country template": i canali vanno in memorie libere con la TX bloccata.
   - "Import channels from a CSV" (formato CHIRP) in memorie libere e "Export channels to CSV" (senza la potenza).
   - "Restore channels from a backup" per scegliere singoli canali da una copia precedente.
6. Premi "6. Write to the radio and read back" e conferma la finestra "Write channels to the radio".
7. Riavvia la radio al termine.

**Risultato atteso:** "Write verified by read-back". La scrittura non è protetta dai cali di alimentazione: non scollegare né spegnere la radio.

**Errori comuni:**

- "Write blocked": manca la copia completa verificata di questa sessione.
- Un errore della radio, lo scollegamento o l'uscita dalla schermata invalida la sessione: ricollega e ripeti la copia. Il selettore file e un file non valido non la chiudono.
- Non ci sono abbastanza memorie libere: scegli un'altra memoria iniziale o elimina canali.
- RX e TX devono stare nella stessa banda (136-174 o 400-470 MHz).
- Verifica che frequenze, toni e potenza siano legali per te.

### 5. OpenGD77 via USB

**Obiettivo:** vedere lo schermo di una radio OpenGD77 e impostare il suo orologio su UTC.

**Serve:** una radio OpenGD77 e un cavo OTG dati.

1. Apri "OpenGD77" e premi "Choose USB device"; accetta il permesso.
2. L'app mostra il modello, il firmware e "USB functions" con "Supported" o "Not supported".
3. Premi "Capture screen" per vedere lo schermo della radio.
4. Premi "Sync UTC clock" e riapri il menu Satellite della radio per ricalcolare i passaggi.
5. Usa "Check link" per provare il collegamento e "Disconnect USB" alla fine.

**Risultato atteso:** "Screen captured.", "Clock sent" o "Link OK.". OpenGD77 non ha un CAT di sintonia via USB: niente frequenza, modo, canale, PTT né Doppler dal telefono, e la Flash non viene mai scritta.

**Errori comuni:**

- "No USB CDC radio connected": usa un cavo OTG dati.
- Identificazione sconosciuta: l'app non presume alcun modello.

### 6. CAT multi-radio

**Obiettivo:** controllare frequenza, modo, memorie, satelliti e modi digitali di una radio via USB.

**Serve:** cavo USB OTG o l'interfaccia della radio, oppure Bluetooth classico già associato (IC-705, TH-D75, o FT-817/818/857/897 con adattatore seriale Bluetooth; via Bluetooth l'app non trasmette). Modelli dell'elenco "Radio model": Yaesu FT-817/FT-817ND, FT-818ND, FT-857/FT-857D, FT-897/FT-897D (4800 baud), Icom IC-705 (115200, indirizzo CI-V A4 per impostazione predefinita), Yaesu FTX-1 (38400, firmware MAIN 1.08 o successivo, porta Enhanced COM CAT-1), (tr)uSDX (115200 con firmware 2.00t o successivo; 38400 come ripiego), QRP Labs QMX / QMX+ (38400), QRP Labs QDX / QDX-M e Kenwood TH-D75 (porta USB virtuale). I test fisici sono in sospeso: queste radio non sono certificate.

**Collegare e sintonizzare**

1. Apri "Multi-radio CAT" ("Bricohams CAT multi-radio").
2. Sotto "Radio" scegli "Radio model" e, sotto "Connection", USB o Bluetooth. Via USB controlla "Baud rate"; sull'IC-705 controlla anche "CI-V address (hex)". Premi "Choose device" e "Connect".
3. Sotto "Frequency and mode" digita "Frequency (MHz)" e premi "Set VFO A" o "Set VFO B".
4. Scegli "Mode" (LSB, USB, CW, CW_R, AM, FM, FM_N, WFM, RTTY, RTTY_R, DATA_L, DATA_U, DATA_FM, DV) e premi "Set mode"; "Read" aggiorna la lettura.
5. "PTT test 3 s" apre la finestra "PTT test": richiede un nominativo, trasmette per 3 s e serve un'antenna adatta o un carico fittizio.

**Memorie**

1. Sotto "Memories" indica "From channel" e "To channel" (massimo 100 per lettura; limiti IC-705 0..99, FTX-1 1..999, TH-D75 0..999) e premi "Read memories".
2. IC-705, FTX-1 e TH-D75 permettono di leggere le memorie. Le altre no.
3. Toccando una riga si offre "Tune" (applica al VFO A) e, su FTX-1 e TH-D75, "Edit". Sulla TH-D75 si cambiano solo la frequenza RX e il nome di canali già esistenti.
4. Scrittura delle memorie (solo FTX-1): "New channel" o "Edit" apre "Memory channel" con Channel, RX frequency (MHz), Mode, "Name (max. 12 characters)" e "Split TX frequency (MHz, empty = simplex)". Premi "Save"; se il canale contiene già dati, devi confermare la sostituzione. Con "New channel" l'app cerca nella radio un canale vuoto (puoi fermarla con "Stop") e lo controlla prima di scrivere.

**Risultato atteso:** "Channel N saved and verified." dopo la rilettura.

**Satellite e salvataggio in memoria**

1. Da un passaggio nei Satelliti premi "Open in CAT multi-radio", oppure digita "Downlink (MHz)", "Uplink (MHz, optional)" e "Doppler step (Hz)" (da 1 a 5000, predefinito 100).
2. Premi "Start tracking"; "Stop tracking" lo termina. Con un uplink si usa lo split; la famiglia FT-817 riprogramma l'uplink sul VFO B al massimo ogni 5 s.
   - All'inizio imposta il modo di downlink e di uplink sulle radio che lo permettono (famiglia FT-817, IC-705, FTX-1 e TH-D75). "Uplink CTCSS tone (Hz, empty = leave it)" viene inviato solo a IC-705 e FTX-1. Ciò che non può impostare te lo indica, così lo fai a mano. Alla fine ripristina ciò che ha cambiato, se la radio permette di leggerlo.
   - Su un transponder lineare, "Move inside the passband (downlink kHz; the uplink is computed)" cambia il downlink durante l'inseguimento e calcola l'uplink.
3. Solo FTX-1: "Save transponder to memory" apre l'editor con downlink, uplink e nome del satellite (massimo 12 caratteri) in un canale vuoto della radio.

**Icom IC-705: impostazione della radio e funzioni**

Impostazione nel modo Set della radio (guida CI-V dell'IC-705, rev. 6, p. 2 "Preparing": prima di controllarla bisogna fissare indirizzo, velocità di comunicazione e funzione transceive; i nomi delle impostazioni "CI-V Transceive" e "CI-V USB Echo Back" si trovano nella tabella dei comandi, p. 8):

- Cavo: USB al connettore microUSB laterale. Con il driver Icom installato su un PC compaiono "IC-705 Serial Port A (CI-V)" e "IC-705 Serial Port B" (p. 2); nell'APK scegli la porta che risponde al CAT (di solito la A, "port 0"). Usa un cavo corto: la guida avverte che un cavo lungo può impedire il riconoscimento (p. 2).
- Indirizzo CI-V: A4 per impostazione predefinita (p. 2); se lo cambi sulla radio, scrivi lo stesso in "CI-V address (hex)".
- Velocità: 115200 baud per impostazione predefinita nell'APK; deve coincidere con la velocità CI-V della radio (la guida non fissa il valore, p. 2).
- "CI-V USB Echo Back": l'APK ignora l'eco e funziona con ON e con OFF. "CI-V Transceive": i frame che la radio invia girando la manopola vengono ignorati.
- Alla connessione, l'APK legge l'identificativo della radio (comando 19 00, p. 5) e lo mostra accanto all'indirizzo.

Con la radio collegata compare la scheda "Meter and transmit" (solo sulle radio che lo supportano: IC-705 e FTX-1; i comandi citati sono quelli dell'IC-705):

- Segnale S: barra da 0 a 255 (0 = S0, 120 = S9, 241 = S9+60 dB; p. 4, comando 15 02). Si aggiorna alla connessione, premendo "Read" e ogni secondo durante l'inseguimento di un satellite.
- Stato di trasmissione: "Status: receiving" o "Status: transmitting" (p. 14, comando 1C 00). Viene solo letto; il PTT resta limitato a "PTT test 3 s" e all'SSTV.
- Potenza di uscita: cursore da 0 a 255 mostrato in % (p. 4, comando 14 0A, potenza della banda selezionata). Si conferma con una rilettura.
- "DATA mode on" (solo IC-705): attiva o disattiva DATA con il filtro FIL1 (p. 22, comando 1A 06).

Satellite con l'IC-705: la guida non descrive un modo satellite nella radio, quindi si usa lo split (p. 3, comando 0F): VFO A = downlink con Doppler e VFO B = uplink con Doppler, scritto nel VFO non selezionato (p. 27, comando 25 01) senza muovere il display. L'uplink si calcola e si invia solo se compili "Uplink (MHz, optional)"; l'APK non attiva mai la trasmissione da sola. Le modifiche si inviano solo quando superano il "Doppler step (Hz)".

**Scheda "Digital modes"**

1. Scegli "Digital mode", "Band and frequency" e "Period".
2. Premi "Tune": imposta il VFO A sulla frequenza di dial e sul modo dati (DATA_U su FT-817/818/857/897 e FTX-1; USB su IC-705 e (tr)uSDX; sull'IC-705 attiva DATA ON sulla radio).
3. La riga dell'orologio UTC mostra il prossimo turno pari o dispari. Se compare "Automatic time is off: FT8 needs the clock within ±1 s.", attiva l'ora automatica di Android.
4. Per usare un modem esterno (FT8CN, JS8Call o un'altra app) premi "Release port for a digital app" e scegli la stessa radio in quell'app.

Frequenze di dial standard offerte dall'app (MHz; si mostrano solo quelle comprese nel campo della radio; sono frequenze d'uso comunitario: verificale localmente):

| Modo | Periodi (s) | Frequenze di dial |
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

I modi digitali e le memorie risultano in attesa di validazione su un telefono reale.

**Errori comuni:**

- "This radio cannot read memories": quella radio non supporta la lettura.
- Frequenza fuori dal campo della radio: il messaggio indica il campo supportato.
- La connessione si chiude uscendo dalla schermata o scollegando l'USB: ricollega.
- IC-705: espone due porte seriali; scegli quella giusta ("port N").

### 7. Satelliti

**Obiettivo:** calcolare passaggi offline (SGP4), seguirli su mappa e radar e ricevere con Doppler.

**Serve:** la posizione dell'osservatore e, per aggiornare il catalogo, una connessione Internet. Poi funziona offline finché i TLE hanno al massimo 7 giorni.

1. Apri "Satellites" ("Bricohams Satelites"). Se il catalogo manca o ha 24 h o più, si aggiorna da solo (HTTPS con CelesTrak e SatNOGS, o AMSAT in caso di errore; la tua posizione non viene inviata). A mano usa "Update TLE and frequencies" o "Import TLE file" nella scheda "Settings", dove si può anche disattivare l'aggiornamento automatico.
2. In "Settings" inserisci latitudine, longitudine, altezza (km, ellissoide WGS84) ed elevazione minima (0-60), oppure premi "Get phone position", poi "Save and calculate passes". "Hours to calculate" accetta da 1 a 240 (24 per impostazione predefinita); ogni satellite si calcola al massimo fino a 7 giorni dopo la data del suo TLE. "Show pass times in UTC (otherwise in the phone's time)" cambia le ore dell'elenco.
3. In "Catalog" scegli con "Search by name or NORAD", "All", "With RX" o "None". "Filter by mode" lascia solo i satelliti con i modi che selezioni.
4. In "Passes" vedrai i passaggi del periodo scelto con il conto alla rovescia di AOS e LOS; se sono molti, usa "Show more passes". Apri un passaggio per vedere il radar polare (verde AOS, rosso LOS, arancione posizione attuale) e l'elenco dei downlink ("Downlink for CAT RX", "Other frequency (MHz)").
5. In "Map" compaiono satelliti, impronta e una traccia di ±45 min, aggiornati ogni 5 s; tocca un satellite per selezionarlo.
6. Per ricevere: "Connect CAT: Doppler, SSTV and recording" (Quansheng, vedi tutorial 3) oppure "Open in CAT multi-radio" (tutorial 6).
7. Per registrare un passaggio: sul CAT collegato premi "Record full pass (WAV until LOS)" e "Stop pass recording"; il WAV è 16 kHz mono e si ferma a LOS, dopo 2 h o uscendo dalla schermata.
8. Per cercare SSTV: in "Settings" apri "Pass recordings" e premi "SSTV" (cerca immagini nei 15 modi SSTV, anche quelle lunghe); ci sono anche "Export" e "Delete" con conferma.

**Risultato atteso:** passaggi con AOS, massimo e LOS. Sulla Quansheng il Doppler corregge la ricezione; l'uplink solo se ne scrivi uno e la radio ha CAT RX v2 con la TX armata. Il CAT multi-radio corregge anche l'uplink.

**Errori comuni:**

- Nessun passaggio: l'osservatore non è stato salvato in "Settings".
- TLE scaduti (oltre 7 giorni): aggiorna il catalogo.
- Dopo un download fallito, l'aggiornamento automatico attende 15 minuti.

Per le bande e un'introduzione alla ricezione vedi [Introduzione alla ricezione dei satelliti](INICIACION-SATELITE.md).

#### Tracciamento dal vivo con bussola

Aprendo un passaggio (o toccando la scheda del conto alla rovescia del prossimo) compare "Live tracking": conto alla rovescia verso AOS o LOS, nome, Az ed El attuali, altitudine e distanza, aggiornati ogni secondo finché la schermata è visibile.

1. Il radar polare mostra l'intera traccia (AOS verde, LOS rosso), la posizione attuale come punto e anelli di elevazione a 0°, 30°, 60° e 90°.
2. Con "Compass" il radar ruota in modo che la parte alta dello schermo sia dove punta il telefono (direzione in gradi accanto al segno fisso in alto); con "North up" resta fisso con il nord in alto. Senza bussola c'è solo "North up".
3. Tieni il telefono in piano con la parte superiore verso l'antenna: "Point here" indica di quanti gradi girare a sinistra o a destra e a quale elevazione salire.
4. Se compare l'avviso di bussola imprecisa, muovi il telefono a forma di otto e tienilo lontano dai metalli.
5. Sotto sono elencati i trasmettitori (modo, downlink, uplink, modulazione e invertito) con il Doppler dal vivo.

### 8. Rotore AZ/EL

**Obiettivo:** puntare un rotore sul passaggio selezionato.

**Serve:** il rotore Bricohams via Wi-Fi (192.168.4.1) o "Secure Bluetooth" (PIN a 6 cifre, BLE), il token di 24-128 caratteri ASCII impostato via USB sul rotore e l'arresto di emergenza fisico a portata di mano. Non c'è alcuna prova con un rotore fisico.

1. Nel dettaglio di un passaggio premi "AZ/EL rotor: prepare and track this pass".
2. Scegli Wi-Fi o Bluetooth, inserisci il token o il PIN e premi "Connect".
3. Premi "Homing (find limit switches)".
4. Premi "Calibrate north and level with the phone": con il telefono piatto sul boom e la parte superiore verso gli elementi, usa "Use compass heading" oppure digita "Antenna true azimuth (0-359.9°)", seleziona "I confirm the mast is level" e premi "Calibrate".
5. Premi "Send phone time and location" (il firmware 0.3.0-prototype lo supporta; il firmware API 1 usa l'ora GNSS).
6. Premi "Prepare pass: load TLE and point at AOS" e leggi l'avviso sul taglio del cavo.
7. Premi "Track automatically from AOS"; "Cancel automatic tracking" lo ferma.

**Risultato atteso:** il rotore punta all'AOS e segue il passaggio con lo schermo tenuto acceso.

**Errori comuni:**

- 409: un altro client controlla il rotore.
- Collegamento BLE perso in movimento: il rotore va in guasto; usa "Clear fault (requires new homing)".
- Il rotore si ferma al fermo del cavo, sopra 89° o se il satellite è più veloce del motore.
- "STOP motors" ferma il movimento in qualsiasi momento. I dettagli sono nella guida del rotore nel repository (docs/ROTOR.md, solo in spagnolo).
- Per puntare con il telefono, il dettaglio del passaggio dice di quanto girare e alzare. Punta con il bordo superiore o tienilo come una fotocamera. "Dish pointing (QO-100 / geostationary)" fa lo stesso con un satellite fisso. Tieni il telefono lontano dai metalli e calibra la bussola se richiesto.

### 9. Ricezione audio dal vivo

**Obiettivo:** acquisire audio con il microfono e decodificarlo come Morse o SSTV, e inviare un'immagine SSTV con l'altoparlante.

**Serve:** il permesso del microfono e l'audio della radio riprodotto vicino al microfono.

1. Apri "Live Morse and SSTV".
2. Scegli Morse o SSTV. In Morse, tono e velocità vengono rilevati da soli; compila i campi solo per fissarli. In SSTV, "SSTV mode to receive" è automatico o quello che scegli, e "SSTV: keep receiving one picture after another until I press stop" attiva la ricezione continua.
3. Premi "Start audio capture". Se Android chiede il permesso, concedilo e premi di nuovo: il permesso non avvia la registrazione. La barra del livello e la cascata mostrano se arriva audio.
4. Premi "Stop and decode" (oppure "Cancel and discard audio").

**Risultato atteso:** vedi il testo o l'immagine mentre arrivano. In SSTV l'acquisizione attende fino a 30 minuti e termina da sola con l'immagine; con la ricezione continua prosegue finché non la fermi e le immagini si aggiungono a un elenco. In Morse dura fino a 60 s. L'audio resta solo in memoria. Uscire dalla schermata annulla l'acquisizione.

**Salvare e condividere:** da Android 10 in poi le immagini terminate si salvano da sole in `Pictures/RadiCodex` se lasci selezionata "Save finished pictures to the gallery automatically (Pictures/RadiCodex)". La galleria può caricarle su un cloud: togli la spunta se non lo vuoi. "Share picture" invia l'immagine e "Save PNG image" la salva dove scegli.

**Inviare SSTV con l'altoparlante:** scegli "SSTV mode to send" e premi "Choose picture to send" o "Take a photo to send". Puoi usare "Rotate the picture to send by 90°" e aggiungere un testo breve. Premi "Send picture through the speaker", avvicina l'altoparlante del telefono al microfono della radio, premi il suo PTT e poi "Play". Serve il nominativo del profilo, che viene stampato sull'immagine. Con una RT-950 Pro con Ferrite collegata via Bluetooth, "Ferrite PTT" la fa trasmettere sullo slot attivo e la rilascia alla fine. "Save the signal as WAV" crea un file a 16 kHz mono senza trasmettere nulla.

**Batteria della RT-950 con Ferrite:** in "Ferrite Link (RT-950)" premi "Scan for radio", collega e scrivi il PIN. Lo stato mostra la batteria della radio in percentuale e volt, per esempio "Radio battery: 80% (7.90 V)". Si aggiorna ogni minuto e avvisa con "Charge it: battery low." quando serve.

**Errori comuni:**

- Se inizi con un'immagine SSTV già in corso, si recupera il resto da quel punto.
- Nessun permesso del microfono: puoi comunque usare gli importatori WAV.

### 10. Morse

**Obiettivo:** trasformare un testo Morse o un file WAV in testo.

1. Nella scheda "Morse" digita punti e linee (spazio tra le lettere, `/` tra le parole, `?` per un codice sconosciuto) e premi "Interpret Morse text".
2. Per un file (sperimentale): premi "Import and decode Morse WAV". Lascia vuoti il tono (300-1200 Hz) e la velocità (5-45 parole/minuto) per rilevarli, o scrivi numeri interi per fissarli.

**Risultato atteso:** il testo decodificato. Il WAV può essere PCM a 8, 16, 24 o 32 bit o float, mono o stereo, da 8 a 96 kHz, da 0,1 a 60 s e fino a 8 MiB. In stereo si usa il canale con più segnale. Segnali deboli o manipolazione irregolare possono causare errori: verifica il risultato.

**Errori comuni:**

- Tono o velocità fuori intervallo o non interi.
- File FLAC, MP3 o di altro formato: in Morse si accetta solo WAV.

### 11. SSTV Robot36 (WAV, microfono e trasmissione)

**Obiettivo:** decodificare immagini SSTV e, facoltativamente, trasmetterne una con il PTT CAT (sperimentale).

**Decodificare un file audio**

1. Apri "SSTV from audio" e premi "Decode SSTV audio (WAV, FLAC, MP3)".
2. Scegli un WAV (PCM a 8, 16, 24 o 32 bit o float, mono o stereo, 8000-96000 Hz), un FLAC o un MP3, fino a 310 s e 32 MiB (modi Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180, PD50/90/120/160/180/240/290). FLAC e MP3 dipendono dai codec del telefono. Il modo si riconosce da solo o si fissa a mano.
3. Da Android 10 in poi l'immagine terminata si salva da sola in `Pictures/RadiCodex`, a meno che tu non tolga la spunta alla casella; la galleria può caricarla su un cloud. "Share picture" la invia.
4. Su Android 8 o 9, o senza la spunta, premi "Save PNG image" prima di uscire o ruotare lo schermo: altrimenti si perde.

**Ricevere con il microfono:** usa il tutorial 9 con SSTV, oppure nella schermata CAT RX "Record SSTV (CAT keeps tuning)" e "Stop recording and decode". In CAT usa "Save the received picture (PNG)": quella schermata non la salva da sola.

**Trasmettere con CAT TX e PTT (sperimentale, senza validazione RF)**

1. Servono una licenza, una frequenza autorizzata per l'SSTV e un cavo audio dal telefono all'ingresso microfono della radio.
2. Sulla radio, in SAT RX, arma il PTT con il tasto 9 (`CAT TX ARMED`).
3. Nella schermata CAT digita "Callsign (required)": viene stampato sull'immagine.
4. Scegli il modo in "SSTV mode (only those that fit the 110 s transmit limit)" (TX: Robot36/72, Martin M2, Scottie S2, PD50/90).
5. Premi "Send SSTV via CAT PTT" e scegli l'immagine, oppure premi "Take a photo to send", e conferma "Transmit" nella finestra "Transmit SSTV".
6. Per fermare: "Cancel / Stop TX (releases PTT)" o un tasto qualsiasi della radio.

**Risultato atteso:** immagine inviata con PTT rilasciato e confermato dalla radio; l'app non misura la RF. CAT multi-radio ha anche "Send image", "Stop TX", "Receive SSTV" e "Stop receiving".

**Errori comuni:**

- Rifiuto per TX lock, banda, batteria o modulazione della radio.
- Senza armamento con il tasto 9 o senza nominativo non si trasmette.
- Non si trasmette durante l'inseguimento di un passaggio.

### 12. Modi digitali propri

**Obiettivo:** ricevere e generare `FT8`, `FT4` e `FT2` con il decodificatore RadiCodex, senza altre app.

1. Premi "FT8 and digital modes" nella schermata principale, oppure "Built-in decoder and TX" nella scheda dei modi digitali del CAT.
2. Scegli il modo: `FT8` (turno di 15 s), `FT4` (7,5 s) o `FT2` (3,75 s, candidato). Vedrai l'orologio UTC e il turno.
3. Per ricevere premi "Listen" (microfono o ingresso audio USB di Android) o "Decode WAV". La ricezione funziona nei tre modi; quella di `FT2` è quella del candidato legacy.
4. Per trasmettere inserisci il tuo nominativo e un messaggio che lo contenga, poi premi "Save WAV" o "Transmit in the next slot". L'app non attiva il PTT: usa il PTT dell'operatore o il VOX. "Stop TX" interrompe subito.

**Risultato atteso:** l'elenco mostra UTC, SNR, DT, Hz e messaggio; la trasmissione suona una volta, 0,5 s dopo l'inizio del turno.

**Errori comuni:**

- Messaggio non valido, senza nominativo o con tono fuori da 100-5000 Hz.
- Senza permesso del microfono non si può ascoltare.
- `FT2` è un candidato legacy, validato solo con un ricevitore esterno.

## Problemi frequenti

- Non compare alcun dispositivo USB: usa un cavo OTG dati (non solo di ricarica) e controlla che la radio sia nel modo CAT giusto.
- Android non concede il permesso USB: scegli di nuovo il dispositivo; il permesso scade o vale per singolo dispositivo.
- L'app torna alla RX nominale: la sintonia non è stata rinnovata in tempo (3 s senza rinnovo).
- Non compaiono passaggi: salva l'osservatore e aggiorna i TLE.
- Ho perso i dati dopo la reinstallazione: disinstallare cancella il database locale; esporta prima il JSON.
- L'italiano non compare nell'app: l'app offre solo Español, English (US), Français e Deutsch; la guida esiste in italiano.
- Guida alla configurazione generale: [Guida alla configurazione](AYUDA-CONFIGURACION.md). OpenGD77: [Guida OpenGD77](AYUDA-OPENGD77.md).

## Sicurezza in trasmissione

- Trasmetti solo con una licenza, su una frequenza che sei autorizzato a usare, con un carico fittizio o un'antenna adatta e con la potenza minima durante le prove.
- Il nominativo è obbligatorio per l'SSTV via CAT e per il test PTT; deve contenere lettere, cifre e /.
- Limiti del PTT: la radio taglia a 120 s e l'app limita l'audio a 110 s; il "PTT test 3 s" dura 3 s; l'app rinnova il PTT ogni 400 ms e la radio lo rilascia dopo 1,5 s se l'app si blocca.
- Qualsiasi tasto della radio interrompe la trasmissione; durante l'inseguimento di un passaggio non si trasmette.
- Non trasmettere verso satelliti inattivi né in segmenti che non ti spettano; il rispetto della normativa è una tua responsabilità.
- Le funzioni di trasmissione sono sperimentali e senza validazione RF.

## Video dimostrativo

Video che mostra le schermate principali (i tutorial sono più dettagliati): [bricohams-android-demo.mp4](../../media/bricohams-android-demo.mp4).

Capitoli, nell'ordine dei tutorial:

1. Avvio e lingua.
2. Log di stazione.
3. ARDF e GPS.
4. Morse.
5. Satelliti.
6. CAT multi-radio.
7. Radio via USB: CAT RX F4HWN, OpenGD77 ed editor di canali Quansheng.
8. Audio e SSTV Robot36.
9. Modi digitali FT8, FT4 e FT2.
