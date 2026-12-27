# Anleitungen zu RadiCodex by BricoHams

Schritt-für-Schritt-Anleitung zur einzigen RadiCodex-by-BricoHams-APK (`org.bricohams.radicodex`, native Kotlin-App). Jede Anleitung nennt das Ziel, was du brauchst, die Schritte mit den genauen Bildschirmtexten, das erwartete Ergebnis und die üblichen Fehler. Der vollständige technische Umfang und die Einschränkungen stehen in [RadiCodex by BricoHams](ANDROID.md). Als experimentell gekennzeichnete Funktionen sind nicht mit einem echten Funkgerät validiert: Teste sie zuerst mit einer Kunstantenne oder nur im Empfang.

## Bevor du anfängst

### Installation und Voraussetzungen

**Ziel:** die APK installiert und lauffähig haben.

**Du brauchst:** ein Handy mit Android 8.0 (API 26) oder neuer. Die App braucht weder Server noch Konto.

1. Lade die APK herunter und prüfe ihren veröffentlichten SHA-256 (siehe [RadiCodex by BricoHams](ANDROID.md)).
2. Öffne die Datei im Dateimanager oder im Browser. Android fragt, ob die Installation aus dieser App erlaubt werden soll: Erlaube sie nur für diesen Schritt.
3. Die APK wird nicht über Google Play verteilt. Debug-APKs nutzen den Debug-Schlüssel; die Release-APK `RadiCodex-1.1.0.apk` ist nur dann mit dem Release-Schlüssel signiert, wenn die Release sie enthält (prüfe ihren SHA-256).
4. Öffne RadiCodex. Du siehst den Hinweis „Lokale Daten. Daten vor dem Deinstallieren exportieren."

**Erwartetes Ergebnis:** der Startbildschirm mit Bereichen wie „Station", „Funkgerät und CAT", „Satelliten", „Digitale Betriebsarten", „Kanäle und Vorlagen", „Logbuch" und „Werkzeuge".

**Häufige Fehler:**

- Android blockiert die Installation: Die Erlaubnis, aus der App zu installieren, die die APK öffnet, fehlt.
- Das Deinstallieren der App löscht die lokalen Daten (private SQLite): Nutze vorher „Alle Daten als JSON exportieren".

### Berechtigungen und wofür sie angefordert werden

RadiCodex sammelt und sendet keine Daten. Das sind die Berechtigungen des Manifests und ihr Zweck:

| Berechtigung | Wofür sie verwendet wird |
| --- | --- |
| Standort (genau und ungefähr) | Eine einmalige Position für die ARDF-Beobachtungen, die Triangulation, das Profil und „Telefonposition abrufen" bei Satelliten. Durchgehendes GPS nur, während du mit „Strecke aufzeichnen" eine Strecke aufzeichnest und der ARDF-Reiter sichtbar ist. Keine Verfolgung im Hintergrund |
| Mikrofon | Nur wenn du eine Aufnahme startest: „Audioaufnahme starten", die Aufnahme in CAT, die digitalen Betriebsarten oder die Sprache der Remote-Station. Die Erlaubnis startet keine Aufnahme |
| Internet und Netzwerkstatus | HTTPS-Download von TLEs (CelesTrak und bei Ausfall SatNOGS oder AMSAT) und Frequenzen (SatNOGS), WLAN-Verbindung zum Rotor (192.168.4.1) und die Netzwerkfunktionen, die du wählst: Updates, Remote-Station, APRS-Chat, Fox Hunt und TCP-Bridge |
| Bluetooth (Suchen und Verbinden) | AZ/EL-Rotor, RT-950 Pro und Ferrite Link sowie weitere Bluetooth-Geräte |
| Vibration | Hinweis des Fuchs-Timers vor jedem Wechsel |
| USB-Host | Funkgeräte über OTG-Kabel. Android fragt für jedes Gerät nach und verbindet nie von selbst beim Anstecken |

Mikrofon, GPS, USB-Host, BLE und Kompass sind für die Installation nicht erforderlich: Ohne sie sind nur die zugehörigen Funktionen deaktiviert.

### Sprache wählen

1. Öffne auf dem Startbildschirm „RadiCodex-Sprache".
2. Wähle „Systemsprache", Español, English (US), Français oder Deutsch.

**Erwartetes Ergebnis:** Die Sprache wird auf dem Handy gespeichert und für alle Bildschirme übernommen. Rufzeichen, Kanalnamen und Benutzerdateien werden nicht übersetzt.

## Anleitungen

### 1. Logbuch

**Ziel:** Kontakte erfassen, suchen und Daten sicher verschieben.

**Du brauchst:** nur das Handy. Funktioniert offline.

**Einen Kontakt hinzufügen**

1. Öffne den Reiter „Logbuch". Für ein POTA- oder SOTA-Logbuch lege unter „Logbücher" eines an: Fülle den Logbuchnamen, „Park- oder Gipfelreferenz (leer bei Allgemein)" (Beispiele EA-0123 und EA4/MD-001) und „Mein Stationsrufzeichen" aus und drücke „Logbuch erstellen".
2. Gib „Rufzeichen" ein (3 bis 20 Zeichen: Buchstaben, Ziffern und /).
3. Lass „ISO-UTC (leer = aktuelle Zeit beim Speichern)" leer oder gib das Datum ein.
4. Fülle „Frequenz MHz", die Betriebsart, „Rapport gesendet", „Rapport empfangen" und „Notizen" aus.
5. Drücke „Neuen Kontakt speichern".

**Erwartetes Ergebnis:** Der Kontakt ist auf dem Handy gespeichert; Rufzeichen und Notizen werden geleert, Frequenz und Betriebsart bleiben erhalten. Gibt es dasselbe Rufzeichen, Band und dieselbe Betriebsart schon, erscheint eine Warnung mit „Nicht speichern" oder „Trotzdem speichern". Zum Bearbeiten tippst du den Kontakt an und nutzt „Kontaktänderungen speichern", „Bearbeitung abbrechen" oder „Diesen Kontakt löschen" (mit Bestätigung).

**Suchen**

1. Tippe in „Dieses Logbuch durchsuchen: Rufzeichen, Notizen, Modus oder Frequenz".
2. Drücke „Kontakte suchen"; um wieder alles zu sehen, „Alle Kontakte anzeigen".

Es werden die 50 neuesten Treffer angezeigt; Exporte enthalten das ganze Logbuch.

**ADIF mit Vorschau importieren**

1. Drücke „ADIF in dieses Logbuch importieren (Vorschau)" und wähle die Datei.
2. Prüfe die Vorschau: Sie listet die „NICHT übernommenen Felder" und überspringt identische Kontakte. Nichts wird gespeichert, bevor du bestätigst.
3. Bestätige, um in einer einzigen Transaktion zu importieren.

Akzeptiert wird nur ASCII-ADIF bis 16 MiB und 50000 Kontakte. Mache vorher eine JSON-Sicherung.

**JSON-Sicherung und Wiederherstellung**

1. Sichern: „Alle Daten als JSON exportieren" (Startbildschirm) oder „Vollständiges JSON exportieren (mit Akzenten)" (Logbuch).
2. Wiederherstellen: „Bricohams-JSON-Sicherung importieren", Dialog „Lokale Sicherung importieren", „JSON wählen". Es wird nie überschrieben: Bei einem ID-Konflikt wird der gesamte Import abgebrochen.

**Export für LoTW**

1. Drücke „Dieses Logbuch als ADIF exportieren (ASCII)".
2. Signiere und lade die Datei mit TQSL auf einem Computer hoch: Diese APK lädt nicht zu LoTW hoch.

**Häufige Fehler:**

- Rufzeichen abgelehnt: Es muss Buchstaben, Ziffern und / enthalten.
- POTA- oder SOTA-Referenz im falschen Format (EA-0123, EA4/MD-001).
- ADIF mit UTF-8 oder Steuerzeichen: nicht akzeptiert; behalte das Original.

### 2. ARDF und GPS

**Ziel:** Sender-Beobachtungen mit der Handyposition festhalten, den Sendezeiten der Füchse folgen, den Pegel messen und Peilungen kreuzen.

**Du brauchst:** Standortberechtigung und freien Himmel für das GPS (optional: Speichern ohne Koordinaten ist möglich).

1. Tippe im Reiter „ARDF" bei „Name der neuen Sitzung" einen Namen ein und drücke „ARDF-Sitzung erstellen" (oder „Sitzung wählen").
2. Gib „Sender (1-10)" und „Beobachtungsnotizen" ein.
3. Drücke „GPS-Position einmal abrufen (180 s)" und bestätige den Dialog „Position für ARDF". Warte auf die Position.
4. Drücke „Manuelle Beobachtung speichern".
5. Drücke „Statistik und Beobachtungen der Sitzung" zum Prüfen und „Sitzungen und Kontakte als JSON exportieren" zum Sichern.

**Erwartetes Ergebnis:** Die Beobachtung wird mit der Handyposition (nicht der des Senders) gespeichert, wenn eine aktuelle Position vorliegt; sonst ohne Koordinaten. Jede Position gilt nur für eine Beobachtung, simulierte Positionen werden verworfen. Die Statistik summiert GPS-Segmente mit Genauigkeit von 50 m oder besser, Alter von höchstens 30 s und Abstand von höchstens 120 s; sie ist keine vollständige Strecke.

**Fuchs-Timer**

1. Gib unter „Fuchs-Timer" die „Anzahl der Füchse (1-10)" und „Sekunden pro Fuchs (5-999)" ein.
2. Drücke „Synchronisieren: Fuchs 1 beginnt" genau dann, wenn Fuchs 1 zu senden beginnt. Du siehst den sendenden Fuchs und seine Restzeit.
3. Das Handy vibriert 10 s vor jedem Wechsel (bei kurzen Sendezeiten weniger), ohne Ton. Das Senderfeld füllt sich mit dem sendenden Fuchs, solange du es nicht von Hand ausfüllst.
4. Drücke am Ende „Timer stoppen".

**Signalpegel live**

1. Verbinde im CAT-Bildschirm einmal per USB oder Bluetooth ein Funkgerät, das einen Pegel liefert: FTX-1, IC-705, FT-817/818/857/897, TH-D75 (Balken von 0 bis 5) oder QMX. Bei (tr)uSDX, QDX und anderen Funkgeräten trägst du den Pegel von Hand ein.
2. Drücke „Pegel vom Funkgerät lesen". Du siehst den Pegel, ob er steigt oder fällt, und Maximum und Minimum der letzten Minute. Es ist kein kalibriertes Messgerät.
3. „Pegel des Funkgeräts übernehmen" kopiert ihn in die Triangulationsbeobachtung. „Lesen stoppen" beendet das Lesen.

**Triangulation**

1. Gib „Name der Suche" ein und drücke „Suche anlegen".
2. Gib deine Position mit „Handy-GPS verwenden", von Hand oder mit dem Locator an.
3. Gib die Peilung zum Signal ein oder nutze „Kompass: ausrichten und Peilung übernehmen" und drücke „Beobachtung speichern".
4. Wiederhole das an einem anderen Ort: Nötig sind mindestens 2 Peilungen, die nicht fast parallel sind. Die Zeichnung zeigt Beobachter, Peilungen und die geschätzte Position, ohne Kartendaten.
5. „Schätzung in einer Karte öffnen" nutzt die Karten-App des Handys.
6. Exportiere mit „Suche als CSV exportieren", „Suche als JSON exportieren", „GPX exportieren (Beobachter und Schätzung)" oder „KML exportieren (Peilungen und Schätzung)". Die Dateien enthalten Positionen: Überlege, mit wem du sie teilst.

**Gelaufene Strecke**

1. Drücke bei geöffneter Suche „Strecke aufzeichnen" und erteile den genauen Standort.
2. Lass den ARDF-Reiter sichtbar: Die Aufzeichnung pausiert, wenn du den Bildschirm ausblendest, und endet, wenn du den Reiter wechselst. Im Hintergrund wird nie aufgezeichnet.
3. Drücke „Aufzeichnung stoppen". Die Strecke bleibt auf dem Handy und ist in „GPX exportieren (Beobachter, Schätzung und Strecke)" enthalten. „Strecke löschen" entfernt sie.

**Statistik des Quansheng**

1. Verbinde per USB einen Quansheng mit der BricoHams-ARDF-Firmware und drücke unter „ARDF-Statistik des Quansheng" „Statistik vom Funkgerät lesen".
2. Drücke „CSV speichern". Das Funkgerät verliert diese Daten beim Ausschalten; die App schreibt nichts hinein.

**Häufige Fehler:**

- „Keine aktuelle Position nach 180 s": Suche freien Himmel oder aktiviere das GPS.
- GPS deaktiviert oder keine Berechtigung: Die Beobachtung wird ohne Koordinaten gespeichert.
- „Mindestens 2 Peilungen sind nötig.": Füge eine Beobachtung von einem anderen Ort hinzu.

### 3. USB-CAT-RX (F4HWN, experimentell)

**Ziel:** den Empfang einer Quansheng mit dem Bricohams-SAT-RX-v1-Image (Basis F4HWN v6+) abstimmen.

**Du brauchst:** ein USB-OTG-Datenkabel (CDC ACM oder ein Einzelport-Adapter CH34x, CP210x, FTDI oder Prolific). In diesem Bildschirm läuft CAT nur über USB; für Funkgeräte mit Bluetooth nutze „Multi-Funk-CAT".

1. Aktiviere am Funkgerät SAT RX und drücke F+8 (bei der alten Firmware Taste 8, `CAT READY RX`).
2. Öffne in der App „Quansheng UV-K5 CAT" (Bildschirm „USB / CAT-Funkgerät") und drücke „USB-Gerät wählen".
3. Bestätige die USB-Berechtigung von Android.
4. Drücke „CAT RX abfragen", um den Zustand zu bestätigen.
5. Gib „RX-Frequenz MHz (bis zu 5 Dezimalstellen)" ein (10-Hz-Schritte, VHF 136-174 oder UHF 400-470) und drücke „RX abstimmen (wird bis STOP erneuert)".
6. Zum Beenden „STOP: zurück zum nominalen RX" und „USB trennen".

**Erwartetes Ergebnis:** Die App erneuert die Abstimmung alle 1,2 s; hört sie damit auf, kehrt das Funkgerät nach 3 s zum nominalen RX zurück. Die Tasten 4, 5 und 6 am Funkgerät führen zurück in den manuellen Modus.

**Doppler für einen Überflug:** Wähle bei Satelliten einen Überflug, verbinde CAT und drücke „Doppler für den gewählten Überflug starten" (nur innerhalb des Überflugfensters); „Verfolgung stoppen und USB trennen" beendet ihn.

**Häufige Fehler:**

- Kein Gerät: Prüfe OTG-Adapter, Kabel und Firmware; ein beliebiges Gerät wird nie verwendet.
- USB-Berechtigung abgelehnt oder abgelaufen: Wähle das Gerät erneut.
- USB getrennt: Wähle das Gerät erneut, bevor du CAT nutzt.

### 4. Quansheng-Kanaleditor (Beta)

**Ziel:** FM-Kanäle auf F4HWN v6, v7 und v8 bearbeiten, hinzufügen, kopieren und löschen. Andere Versionen werden beim Verbinden abgelehnt.

**Du brauchst:** ein USB-OTG-Kabel, Labs-Firmware v6.1 oder neuer (F4HWN v6.0 ist nur lesbar) und 10 bis 20 Minuten für die Sicherung.

1. Öffne „Quansheng-Kanäle" und drücke „1. USB-Gerät wählen und verbinden".
2. Drücke „2. Vollständige Sicherung (Flash 2 MiB, 10-20 min)". Die Sicherung wird im privaten Speicher der App mit SHA256SUMS gespeichert und geprüft. „Sicherung außerhalb der App speichern" erstellt ein ZIP und „Gespeicherte Sicherung einlesen" holt es zurück. Es enthält die Kalibrierung dieses Funkgeräts: Bewahre es privat auf und nutze es nicht für ein anderes.
3. Drücke „3. Kanäle aus dem Funkgerät lesen".
4. Drücke „4. Kanal wählen" und bearbeite Name (1-10 ASCII), RX (MHz), TX (MHz), RX-Ton und TX-Ton (OFF, CTCSS in Hz wie 88.5, oder DCS wie D023N / D023I), Leistung (USER, LOW1-LOW5, MID, HIGH), Schmalband (12,5 kHz) und „TX auf diesem Kanal sperren".
5. Drücke „5. Änderungen auf die lokale Kopie anwenden". Ebenfalls nur in der lokalen Kopie kannst du:
   - „Als neuen Kanal hinzufügen" oder „Gewählten Kanal kopieren" in einen freien Speicher (1-1024), oder „Gewählten Kanal löschen".
   - „Ländervorlage hinzufügen": Die Kanäle kommen mit gesperrtem TX in freie Speicher.
   - „Kanäle aus CSV importieren" (CHIRP-Format) in freie Speicher und „Kanäle als CSV exportieren" (ohne die Leistung).
   - „Kanäle aus einer Sicherung wiederherstellen", um einzelne Kanäle einer früheren Sicherung zu wählen.
6. Drücke „6. Ins Funkgerät schreiben und zurücklesen" und bestätige den Dialog „Kanäle ins Funkgerät schreiben".
7. Starte das Funkgerät danach neu.

**Erwartetes Ergebnis:** „Schreiben durch Rücklesen bestätigt". Das Schreiben ist nicht gegen Stromausfall gesichert: Trenne das Funkgerät nicht und schalte es nicht aus.

**Häufige Fehler:**

- „Schreiben gesperrt": Die vollständige, geprüfte Sicherung dieser Sitzung fehlt.
- Ein Fehler des Funkgeräts, die Trennung oder das Verlassen des Bildschirms macht die Sitzung ungültig: neu verbinden und die Sicherung wiederholen. Der Dateiauswahldialog und eine ungültige Datei beenden sie nicht.
- Nicht genug freie Speicher: Wähle einen anderen Startspeicher oder lösche Kanäle.
- RX und TX müssen im selben Band liegen (136-174 oder 400-470 MHz).
- Prüfe, dass Frequenzen, Töne und Leistung für dich zulässig sind.

### 5. OpenGD77 über USB

**Ziel:** den Bildschirm eines OpenGD77-Funkgeräts sehen und seine Uhr auf UTC stellen.

**Du brauchst:** ein OpenGD77-Funkgerät und ein OTG-Datenkabel.

1. Öffne „OpenGD77" und drücke „USB-Gerät wählen"; bestätige die Berechtigung.
2. Die App zeigt Modell, Firmware und „USB-Funktionen" mit „Unterstützt" oder „Nicht unterstützt".
3. Drücke „Bildschirm erfassen", um den Bildschirm des Funkgeräts zu sehen.
4. Drücke „UTC-Uhr synchronisieren" und öffne das Satellitenmenü des Funkgeräts erneut, um die Überflüge neu zu berechnen.
5. Nutze „Verbindung prüfen" zum Testen und „USB trennen" zum Beenden.

**Erwartetes Ergebnis:** „Bildschirm erfasst.", „Uhr gesendet" oder „Verbindung in Ordnung.". OpenGD77 hat kein Abstimm-CAT über USB: keine Frequenz, Betriebsart, Kanal, PTT oder Doppler vom Handy, und der Flash wird nie beschrieben.

**Häufige Fehler:**

- „Kein USB-CDC-Funkgerät verbunden": Verwende ein OTG-Datenkabel.
- Unbekannte Kennung: Die App nimmt kein Modell an.

### 6. CAT Multi-Radio

**Ziel:** Frequenz, Betriebsart, Speicher, Satelliten und digitale Betriebsarten eines Funkgeräts über USB steuern.

**Du brauchst:** ein USB-OTG-Kabel oder die Schnittstelle des Funkgeräts oder bereits gekoppeltes klassisches Bluetooth (IC-705, TH-D75 oder FT-817/818/857/897 mit seriellem Bluetooth-Adapter; per Bluetooth sendet die App nicht). Modelle in der Liste „Gerätemodell": Yaesu FT-817/FT-817ND, FT-818ND, FT-857/FT-857D, FT-897/FT-897D (4800 Baud), Icom IC-705 (115200, CI-V-Adresse standardmäßig A4), Yaesu FTX-1 (38400, MAIN-Firmware 1.08 oder neuer, Port Enhanced COM CAT-1), (tr)uSDX (115200 mit Firmware 2.00t oder neuer; 38400 als Rückfall), QRP Labs QMX / QMX+ (38400), QRP Labs QDX / QDX-M und Kenwood TH-D75 (virtueller USB-Port). Die physischen Tests stehen aus: Diese Geräte sind nicht zertifiziert.

**Verbinden und abstimmen**

1. Öffne „Multi-Funk-CAT" („Bricohams CAT Multi-Radio").
2. Wähle unter „Funkgerät" das „Gerätemodell" und unter „Verbindung" USB oder Bluetooth. Prüfe bei USB die „Baudrate", beim IC-705 auch die „CI-V-Adresse (hex)". Drücke „Gerät wählen" und „Verbinden".
3. Gib unter „Frequenz und Betriebsart" die „Frequenz (MHz)" ein und drücke „VFO A setzen" oder „VFO B setzen".
4. Wähle „Betriebsart" (LSB, USB, CW, CW_R, AM, FM, FM_N, WFM, RTTY, RTTY_R, DATA_L, DATA_U, DATA_FM, DV) und drücke „Betriebsart setzen"; „Lesen" aktualisiert die Anzeige.
5. „PTT-Test 3 s" öffnet den Dialog „PTT-Test": Er verlangt ein Rufzeichen, sendet 3 s und braucht eine passende Antenne oder Kunstantenne.

**Speicher**

1. Gib unter „Speicher" „Von Kanal" und „Bis Kanal" an (höchstens 100 pro Lesevorgang; Grenzen IC-705 0..99, FTX-1 1..999, TH-D75 0..999) und drücke „Speicher lesen".
2. IC-705, FTX-1 und TH-D75 können Speicher lesen. Die übrigen nicht.
3. Das Antippen einer Zeile bietet „Abstimmen" (wirkt auf VFO A) und, bei FTX-1 und TH-D75, „Bearbeiten". Beim TH-D75 werden nur RX-Frequenz und Name vorhandener Kanäle geändert.
4. Speicher schreiben (nur FTX-1): „Neuer Kanal" oder „Bearbeiten" öffnet „Speicherkanal" mit Kanal, RX-Frequenz (MHz), Betriebsart, „Name (max. 12 Zeichen)" und „Split-TX-Frequenz (MHz, leer = Simplex)". Drücke „Speichern"; enthält der Kanal schon Daten, musst du das Ersetzen bestätigen. Bei „Neuer Kanal" sucht die App im Funkgerät einen leeren Kanal (mit „Stopp" kannst du sie anhalten) und prüft ihn vor dem Schreiben.

**Erwartetes Ergebnis:** „Kanal N gespeichert und geprüft." nach dem Zurücklesen.

**Satellit und im Speicher ablegen**

1. Drücke bei einem Überflug in Satelliten „In CAT Multi-Radio öffnen", oder gib „Downlink (MHz)", „Uplink (MHz, optional)" und „Doppler-Schritt (Hz)" ein (1 bis 5000, Standard 100).
2. Drücke „Verfolgung starten"; „Verfolgung stoppen" beendet sie. Mit Uplink wird Split verwendet; die FT-817-Familie programmiert den Uplink auf VFO B höchstens alle 5 s neu.
   - Zu Beginn setzt es die Betriebsart für Downlink und Uplink bei Funkgeräten, die das erlauben (FT-817-Familie, IC-705, FTX-1 und TH-D75). „Uplink-CTCSS-Ton (Hz, leer = nicht ändern)" wird nur an IC-705 und FTX-1 gesendet. Was die App nicht setzen kann, nennt sie dir, damit du es von Hand einstellst. Am Ende stellt sie wieder her, was sie geändert hat, sofern das Funkgerät das Lesen erlaubt.
   - Bei einem linearen Transponder ändert „Im Durchlassbereich bewegen (Downlink-kHz; der Uplink wird berechnet)" den Downlink während der Verfolgung und berechnet den Uplink.
3. Nur FTX-1: „Transponder im Speicher ablegen" öffnet den Editor mit Downlink, Uplink und Satellitenname (höchstens 12 Zeichen) in einem leeren Kanal des Funkgeräts.

**Icom IC-705: Einstellung am Funkgerät und Funktionen**

Einstellung im Set-Modus des Funkgeräts (CI-V-Handbuch des IC-705, Rev. 6, S. 2 „Preparing": Adresse, Übertragungsgeschwindigkeit und Transceive-Funktion müssen vor der Steuerung festgelegt werden; die Namen der Einstellungen „CI-V Transceive" und „CI-V USB Echo Back" stehen in der Befehlstabelle, S. 8):

- Kabel: USB an die seitliche microUSB-Buchse. Mit dem auf einem PC installierten Icom-Treiber erscheinen „IC-705 Serial Port A (CI-V)" und „IC-705 Serial Port B" (S. 2); wähle in der APK den Port, der auf CAT antwortet (normalerweise A, „Port 0"). Nutze ein kurzes Kabel: Das Handbuch warnt, dass ein langes Kabel die Erkennung verhindern kann (S. 2).
- CI-V-Adresse: standardmäßig A4 (S. 2); änderst du sie am Funkgerät, gib dieselbe unter „CI-V-Adresse (hex)" ein.
- Geschwindigkeit: in der APK standardmäßig 115200 Baud; sie muss mit der CI-V-Geschwindigkeit des Funkgeräts übereinstimmen (das Handbuch legt den Wert nicht fest, S. 2).
- „CI-V USB Echo Back": Die APK ignoriert das Echo und funktioniert mit ON und OFF. „CI-V Transceive": Telegramme, die das Funkgerät beim Drehen des Abstimmknopfs sendet, werden ignoriert.
- Beim Verbinden liest die APK die Kennung des Funkgeräts (Befehl 19 00, S. 5) und zeigt sie neben der Adresse an.

Bei verbundenem Funkgerät erscheint die Karte „Anzeige und Senden" (nur bei Funkgeräten, die das unterstützen: IC-705 und FTX-1; die genannten Befehle sind die des IC-705):

- S-Signal: Balken 0 bis 255 (0 = S0, 120 = S9, 241 = S9+60 dB; S. 4, Befehl 15 02). Er wird beim Verbinden, beim Drücken von „Lesen" und während einer Satellitenverfolgung jede Sekunde aktualisiert.
- Sendestatus: „Status: Empfang" oder „Status: Senden" (S. 14, Befehl 1C 00). Er wird nur gelesen; das PTT bleibt auf „PTT-Test 3 s" und SSTV beschränkt.
- Ausgangsleistung: Schieberegler 0 bis 255, angezeigt in % (S. 4, Befehl 14 0A, Leistung des gewählten Bands). Sie wird durch Zurücklesen bestätigt.
- „DATA-Modus ein" (nur IC-705): schaltet DATA mit Filter FIL1 ein oder aus (S. 22, Befehl 1A 06).

Satellit mit dem IC-705: Das Handbuch beschreibt keinen Satellitenmodus im Funkgerät, daher wird Split verwendet (S. 3, Befehl 0F): VFO A = Downlink mit Doppler und VFO B = Uplink mit Doppler, geschrieben in den nicht gewählten VFO (S. 27, Befehl 25 01), ohne die Anzeige zu verändern. Der Uplink wird nur berechnet und gesendet, wenn du „Uplink (MHz, optional)" ausfüllst; die APK schaltet nie von sich aus auf Senden. Änderungen werden nur gesendet, wenn sie den „Doppler-Schritt (Hz)" überschreiten.

**Karte „Digitale Betriebsarten"**

1. Wähle „Digitale Betriebsart", „Band und Frequenz" und „Periode".
2. Drücke „Abstimmen": Das setzt VFO A auf die Dial-Frequenz und die Datenbetriebsart (DATA_U bei FT-817/818/857/897 und FTX-1; USB bei IC-705 und (tr)uSDX; beim IC-705 schalte DATA ON am Funkgerät ein).
3. Die UTC-Uhrzeile zeigt den nächsten geraden oder ungeraden Slot. Erscheint „Automatische Zeit ist aus: FT8 braucht die Uhr auf ±1 s genau.", aktiviere die automatische Zeit von Android.
4. Für ein externes Modem (FT8CN, JS8Call oder eine andere App) drücke „Port für eine Digital-App freigeben" und wähle in dieser App dasselbe Funkgerät.

Von der App angebotene Standard-Dial-Frequenzen (MHz; es werden nur die im Bereich des Funkgeräts angezeigt; es sind Frequenzen der Community: prüfe sie lokal):

| Betriebsart | Perioden (s) | Dial-Frequenzen |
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

Digitale Betriebsarten und Speicher sind als noch nicht auf einem echten Handy validiert aufgeführt.

**Häufige Fehler:**

- „Dieses Gerät kann keine Speicher lesen": Dieses Funkgerät unterstützt das Lesen nicht.
- Frequenz außerhalb des Bereichs des Funkgeräts: Die Meldung nennt den unterstützten Bereich.
- Die Verbindung wird beim Verlassen des Bildschirms oder Abziehen des USB geschlossen: neu verbinden.
- IC-705: Es stellt zwei serielle Ports bereit; wähle den richtigen („Port N").

### 7. Satelliten

**Ziel:** Überflüge offline berechnen (SGP4), auf Karte und Radar verfolgen und mit Doppler empfangen.

**Du brauchst:** die Beobachterposition und, um den Katalog zu aktualisieren, eine Internetverbindung. Danach funktioniert es offline, solange die TLEs höchstens 7 Tage alt sind.

1. Öffne „Satelliten" („Bricohams Satelites"). Fehlt der Katalog oder ist er 24 h oder älter, aktualisiert er sich selbst (HTTPS mit CelesTrak und SatNOGS, bei Ausfall AMSAT; dein Standort wird nicht gesendet). Von Hand geht es mit „TLE und Frequenzen aktualisieren" oder „TLE-Datei importieren" im Reiter „Einstellungen", wo sich auch die automatische Aktualisierung abschalten lässt.
2. Gib in „Einstellungen" Breite, Länge, Höhe (km, WGS84-Ellipsoid) und Mindestelevation (0-60) ein, oder drücke „Telefonposition abrufen", dann „Speichern und Überflüge berechnen". „Zu berechnende Stunden" nimmt 1 bis 240 an (standardmäßig 24); jeder Satellit wird höchstens bis 7 Tage nach dem Datum seines TLE berechnet. „Überflugzeiten in UTC anzeigen (sonst in der Zeit des Telefons)" ändert die Zeiten der Liste.
3. Wähle in „Katalog" mit „Nach Name oder NORAD suchen", „Alle", „Mit RX" oder „Keine". „Nach Betriebsart filtern" lässt nur die Satelliten mit den markierten Betriebsarten übrig.
4. In „Überflüge" siehst du die Überflüge des gewählten Zeitraums mit dem Countdown zu AOS und LOS; sind es viele, nutze „Weitere Überflüge anzeigen". Öffne einen Überflug, um das Polarradar (grün AOS, rot LOS, orange aktuelle Position) und die Liste der Downlinks („Downlink für CAT RX", „Andere Frequenz (MHz)") zu sehen.
5. In „Karte" erscheinen Satelliten, Footprint und eine Spur von ±45 min, alle 5 s aktualisiert; tippe einen Satelliten an, um ihn zu wählen.
6. Zum Empfangen: „CAT verbinden: Doppler, SSTV und Aufnahme" (Quansheng, siehe Anleitung 3) oder „In CAT Multi-Radio öffnen" (Anleitung 6).
7. Einen Überflug aufnehmen: Drücke im verbundenen CAT „Ganzen Überflug aufnehmen (WAV bis LOS)" und „Überflugaufnahme stoppen"; das WAV ist 16 kHz mono und endet bei LOS, nach 2 h oder beim Verlassen des Bildschirms.
8. SSTV suchen: Öffne in „Einstellungen" „Überflugaufnahmen" und drücke „SSTV" (es sucht Bilder in den 15 SSTV-Modi, auch lange); es gibt auch „Exportieren" und „Löschen" mit Bestätigung.

**Erwartetes Ergebnis:** Überflüge mit AOS, Maximum und LOS. Bei der Quansheng korrigiert der Doppler den Empfang, den Uplink nur, wenn du einen eingibst und das Funkgerät CAT RX v2 mit aktiviertem TX hat. Das Multi-Radio-CAT korrigiert auch den Uplink.

**Häufige Fehler:**

- Keine Überflüge: Der Beobachter wurde in „Einstellungen" nicht gespeichert.
- Abgelaufene TLEs (älter als 7 Tage): Aktualisiere den Katalog.
- Nach einem fehlgeschlagenen Download wartet die automatische Aktualisierung 15 Minuten.

Zu Bändern und einer Einführung in den Empfang siehe [Einführung in den Satellitenempfang](INICIACION-SATELITE.md).

#### Live-Verfolgung mit Kompass

Beim Öffnen eines Überflugs (oder Antippen der Countdown-Karte des nächsten) erscheint „Live-Verfolgung“: Countdown bis AOS oder LOS, Name, aktuelle Az und El, Höhe und Entfernung, jede Sekunde aktualisiert, solange der Bildschirm sichtbar ist.

1. Das Polarradar zeigt die gesamte Bahn (grün AOS, rot LOS), die aktuelle Position als Punkt und Elevationsringe bei 0°, 30°, 60° und 90°.
2. Mit „Kompass“ dreht sich das Radar so, dass oben auf dem Bildschirm liegt, wohin das Handy zeigt (Kurs in Grad neben der festen Marke oben); mit „Nord oben“ bleibt es fest mit Nord oben. Ohne Kompass gibt es nur „Nord oben“.
3. Halte das Handy flach mit der Oberseite zur Antenne: „Hierhin zeigen“ sagt, um wie viele Grad du nach links oder rechts drehen und auf welche Elevation du anheben musst.
4. Erscheint der Hinweis auf einen ungenauen Kompass, bewege das Handy in Achterform und halte es von Metall fern.
5. Darunter stehen die Sender (Modus, Downlink, Uplink, Modulation und invertiert) mit Live-Doppler.

### 8. AZ/EL-Rotor

**Ziel:** einen Rotor auf den gewählten Überflug ausrichten.

**Du brauchst:** den Bricohams-Rotor über WLAN (192.168.4.1) oder „sicheres Bluetooth" (6-stellige PIN, BLE), das per USB am Rotor gesetzte Token mit 24 bis 128 ASCII-Zeichen und den physischen Not-Aus in Reichweite. Es gibt keinen Test mit einem echten Rotor.

1. Drücke im Detail eines Überflugs „AZ/EL-Rotor: diesen Überflug vorbereiten und verfolgen".
2. Wähle WLAN oder Bluetooth, gib Token oder PIN ein und drücke „Verbinden".
3. Drücke „Referenzfahrt (Endschalter suchen)".
4. Drücke „Nord und Waage mit dem Handy kalibrieren": Mit dem Handy flach auf dem Boom und der Oberseite zu den Elementen nutze „Kompasskurs übernehmen" oder gib „Rechtweisender Azimut der Antenne (0-359,9°)" ein, markiere „Ich bestätige, dass der Mast waagerecht ist" und drücke „Kalibrieren".
5. Drücke „Zeit und Standort des Handys senden" (die Firmware 0.3.0-prototype unterstützt das; die API-1-Firmware nutzt GNSS-Zeit).
6. Drücke „Überflug vorbereiten: TLE laden und auf AOS richten" und lies die Warnung zum Kabelschnitt.
7. Drücke „Ab AOS automatisch verfolgen"; „Automatische Verfolgung abbrechen" stoppt sie.

**Erwartetes Ergebnis:** Der Rotor richtet sich auf AOS aus und folgt dem Überflug bei eingeschaltetem Bildschirm.

**Häufige Fehler:**

- 409: Ein anderer Client steuert den Rotor.
- BLE-Verbindung in Bewegung verloren: Der Rotor geht in einen Fehler; nutze „Fehler löschen (neue Referenzfahrt nötig)".
- Der Rotor stoppt am Kabelanschlag, über 89° oder wenn der Satellit schneller ist als der Motor.
- „Motoren STOPPEN" hält die Bewegung jederzeit an. Details stehen in der Rotor-Anleitung im Repository (docs/ROTOR.md, nur auf Spanisch).
- Zum Zielen mit dem Telefon zeigen die Überflugdetails, wie weit du drehen und neigen musst. Ziele mit der Oberkante oder halte es wie eine Kamera hoch. „Schüssel ausrichten (QO-100 / geostationär)" macht dasselbe für einen festen Satelliten. Halte das Telefon von Metall fern und kalibriere den Kompass bei Aufforderung.

### 9. Live-Audioempfang

**Ziel:** Audio mit dem Mikrofon aufnehmen und als Morse oder SSTV dekodieren sowie ein SSTV-Bild über den Lautsprecher senden.

**Du brauchst:** die Mikrofonberechtigung und das Audio des Funkgeräts nahe am Mikrofon.

1. Öffne „Morse und SSTV live".
2. Wähle Morse oder SSTV. Bei Morse werden Ton und Geschwindigkeit automatisch erkannt; fülle die Felder nur aus, um sie festzulegen. Bei SSTV ist „SSTV-Modus beim Empfang" automatisch oder der von dir gewählte, und „SSTV: ein Bild nach dem anderen empfangen, bis ich stoppe" schaltet den Dauerempfang ein.
3. Drücke „Audioaufnahme starten". Fragt Android nach der Berechtigung, erteile sie und drücke erneut: Die Berechtigung startet keine Aufnahme. Pegelanzeige und Wasserfall zeigen, ob Audio ankommt.
4. Drücke „Stoppen und dekodieren" (oder „Abbrechen und Audio verwerfen").

**Erwartetes Ergebnis:** Text oder Bild erscheinen schon während des Empfangs. Bei SSTV wartet die Aufnahme bis zu 30 Minuten und endet mit dem Bild von selbst; beim Dauerempfang läuft sie weiter, bis du sie stoppst, und die Bilder kommen in eine Liste. Bei Morse dauert sie bis zu 60 s. Das Audio bleibt nur im Speicher. Das Verlassen des Bildschirms bricht die Aufnahme ab.

**Speichern und teilen:** Ab Android 10 werden fertige Bilder automatisch in `Pictures/RadiCodex` gespeichert, wenn „Fertige Bilder automatisch in der Galerie speichern (Pictures/RadiCodex)" markiert bleibt. Die Galerie kann sie in eine Cloud hochladen: Wähle das Kästchen ab, wenn du das nicht willst. „Bild teilen" verschickt das Bild und „PNG-Bild speichern" legt es am gewählten Ort ab.

**SSTV mit dem Lautsprecher senden:** Wähle „SSTV-Betriebsart zum Senden" und drücke „Bild zum Senden wählen" oder „Foto zum Senden aufnehmen". Du kannst „Zu sendendes Bild um 90° drehen" nutzen und einen kurzen Text hinzufügen. Drücke „Bild über den Lautsprecher senden", halte den Telefonlautsprecher ans Mikrofon des Funkgeräts, drücke dessen PTT und dann „Abspielen". Das Rufzeichen des Profils ist nötig und wird auf das Bild gedruckt. Ist ein RT-950 Pro mit Ferrite über Bluetooth verbunden, sendet es mit „Ferrite-PTT" auf seinem aktiven Slot und wird am Ende losgelassen. „Signal als WAV speichern" erstellt eine Datei mit 16 kHz mono, ohne etwas zu senden.

**Akku des RT-950 mit Ferrite:** Drücke in „Ferrite Link (RT-950)" „Funkgerät suchen", verbinde und gib die PIN ein. Der Status zeigt den Akku des Funkgeräts in Prozent und Volt, zum Beispiel „Akku des Funkgeräts: 80 % (7.90 V)". Er wird jede Minute aktualisiert und warnt bei Bedarf mit „Laden: Akku schwach.".

**Häufige Fehler:**

- Beginnst du mitten in einem SSTV-Bild, wird der Rest ab dieser Stelle empfangen.
- Keine Mikrofonberechtigung: Die WAV-Importer kannst du weiter nutzen.

### 10. Morse

**Ziel:** Morse-Text oder eine WAV-Datei in Text umwandeln.

1. Tippe im Reiter „Morse" Punkte und Striche ein (Leerzeichen zwischen Buchstaben, `/` zwischen Wörtern, `?` für einen unbekannten Code) und drücke „Morse-Text auswerten".
2. Für eine Datei (experimentell): Drücke „Morse-WAV importieren und dekodieren". Lass Ton (300-1200 Hz) und Geschwindigkeit (5-45 Wörter/Minute) leer, um sie zu erkennen, oder gib ganze Zahlen ein, um sie festzulegen.

**Erwartetes Ergebnis:** der dekodierte Text. Die WAV darf PCM mit 8, 16, 24 oder 32 Bit oder Float sein, mono oder stereo, 8 bis 96 kHz, 0,1 bis 60 s und bis 8 MiB. Bei Stereo wird der Kanal mit dem stärkeren Signal verwendet. Schwache Signale oder ungleichmäßiges Tasten können Fehler verursachen: Prüfe das Ergebnis.

**Häufige Fehler:**

- Ton oder Geschwindigkeit außerhalb des Bereichs oder keine ganzen Zahlen.
- FLAC-, MP3- oder andere Datei: Bei Morse wird nur WAV angenommen.

### 11. SSTV Robot36 (WAV, Mikrofon und Senden)

**Ziel:** SSTV-Bilder dekodieren und optional eines per CAT-PTT senden (experimentell).

**Eine Audiodatei dekodieren**

1. Öffne „SSTV aus Audio" und drücke „SSTV-Audio dekodieren (WAV, FLAC, MP3)".
2. Wähle eine WAV (PCM mit 8, 16, 24 oder 32 Bit oder Float, mono oder stereo, 8000-96000 Hz), eine FLAC oder eine MP3, bis 310 s und 32 MiB (Modi Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180, PD50/90/120/160/180/240/290). FLAC und MP3 hängen von den Codecs des Handys ab. Der Modus wird automatisch erkannt oder von Hand festgelegt.
3. Ab Android 10 wird das fertige Bild automatisch in `Pictures/RadiCodex` gespeichert, wenn du das Kästchen nicht abwählst; die Galerie kann es in eine Cloud hochladen. „Bild teilen" verschickt es.
4. Unter Android 8 oder 9 oder mit abgewähltem Kästchen drücke „PNG-Bild speichern", bevor du den Bildschirm verlässt oder drehst: Sonst geht das Bild verloren.

**Mit dem Mikrofon empfangen:** nutze Anleitung 9 mit SSTV, oder im CAT-RX-Bildschirm „SSTV aufnehmen (CAT stimmt weiter ab)" und „Aufnahme stoppen und dekodieren". Nutze in CAT „Empfangenes Bild speichern (PNG)": Dieser Bildschirm speichert es nicht automatisch.

**Mit CAT TX und PTT senden (experimentell, ohne HF-Validierung)**

1. Du brauchst eine Lizenz, eine für SSTV zugelassene Frequenz und ein Audiokabel vom Handy zum Mikrofoneingang des Funkgeräts.
2. Aktiviere am Funkgerät in SAT RX das PTT mit Taste 9 (`CAT TX ARMED`).
3. Gib im CAT-Bildschirm „Rufzeichen (erforderlich)" ein: Es wird ins Bild gedruckt.
4. Wähle die Betriebsart unter „SSTV-Modus (nur solche, die in das 110-s-Sendelimit passen)" (TX: Robot36/72, Martin M2, Scottie S2, PD50/90).
5. Drücke „SSTV über CAT-PTT senden" und wähle das Bild, oder drücke „Foto zum Senden aufnehmen", und bestätige „Senden" im Dialog „SSTV senden".
6. Zum Stoppen „TX abbrechen / stoppen (löst PTT)" oder eine beliebige Taste am Funkgerät.

**Erwartetes Ergebnis:** Bild gesendet, PTT gelöst und vom Funkgerät bestätigt; die App misst kein HF. CAT Multi-Radio hat außerdem „Bild senden", „TX stoppen", „SSTV empfangen" und „Empfang stoppen".

**Häufige Fehler:**

- Ablehnung wegen TX-Sperre, Band, Akku oder Modulation des Funkgeräts.
- Ohne Aktivierung mit Taste 9 oder ohne Rufzeichen wird nichts gesendet.
- Während der Überflugverfolgung wird nichts gesendet.

### 12. Eigene digitale Modi

**Ziel:** `FT8`, `FT4` und `FT2` mit dem RadiCodex-Decoder empfangen und erzeugen, ohne weitere Apps.

1. Tippe auf „FT8 und digitale Betriebsarten“ im Hauptbildschirm oder auf „Eigener Decoder und TX“ in der Karte der digitalen Modi im CAT.
2. Wähle den Modus: `FT8` (Slot von 15 s), `FT4` (7,5 s) oder `FT2` (3,75 s, Kandidat). Du siehst die UTC-Uhr und den Slot.
3. Zum Empfangen tippe auf „Hören“ (Mikrofon oder USB-Audioeingang von Android) oder „WAV dekodieren“. Der Empfang funktioniert in allen drei Modi; der von `FT2` ist der des Legacy-Kandidaten.
4. Zum Senden gib dein Rufzeichen und eine Nachricht mit diesem Rufzeichen ein und tippe auf „WAV speichern“ oder „Im nächsten Slot senden“. Die App schaltet kein PTT: Nutze das PTT des Bedieners oder VOX. „TX stoppen“ beendet sofort.

**Erwartetes Ergebnis:** Die Liste zeigt UTC, SNR, DT, Hz und Nachricht; die Aussendung läuft einmal, 0,5 s nach Slot-Beginn.

**Häufige Fehler:**

- Ungültige Nachricht, kein Rufzeichen oder Ton außerhalb von 100-5000 Hz.
- Ohne Mikrofonberechtigung ist kein Empfang möglich.
- `FT2` ist ein Legacy-Kandidat, nur gegen einen externen Empfänger validiert.

## Häufige Probleme

- Kein USB-Gerät erscheint: Nutze ein OTG-Datenkabel (nicht nur zum Laden) und prüfe, ob das Funkgerät im richtigen CAT-Modus ist.
- Android erteilt die USB-Berechtigung nicht: Wähle das Gerät erneut; die Berechtigung läuft ab oder gilt pro Gerät.
- Die App kehrt zum nominalen RX zurück: Die Abstimmung wurde nicht rechtzeitig erneuert (3 s ohne Erneuerung).
- Es erscheinen keine Überflüge: Speichere den Beobachter und aktualisiere die TLEs.
- Ich habe nach der Neuinstallation meine Daten verloren: Das Deinstallieren löscht die lokale Datenbank; exportiere vorher das JSON.
- Italienisch erscheint nicht in der App: Die App bietet nur Español, English (US), Français und Deutsch an; die Anleitung gibt es auf Italienisch.
- Allgemeine Konfigurationshilfe: [Konfigurationshilfe](AYUDA-CONFIGURACION.md). OpenGD77: [OpenGD77-Hilfe](AYUDA-OPENGD77.md).

## Sicherheit beim Senden

- Sende nur mit Lizenz, auf einer Frequenz, die du nutzen darfst, mit Kunstantenne oder passender Antenne und bei Tests mit minimaler Leistung.
- Ein Rufzeichen ist für SSTV über CAT und für den PTT-Test erforderlich; es muss Buchstaben, Ziffern und / enthalten.
- PTT-Grenzen: Das Funkgerät schaltet nach 120 s ab und die App begrenzt das Audio auf 110 s; der „PTT-Test 3 s" dauert 3 s; die App erneuert das PTT alle 400 ms und das Funkgerät löst es nach 1,5 s, falls die App ausfällt.
- Jede Taste am Funkgerät bricht die Aussendung ab; während der Überflugverfolgung wird nichts gesendet.
- Sende nicht zu inaktiven Satelliten oder in Segmenten, die nicht deine sind; die Einhaltung der Vorschriften liegt bei dir.
- Die Sendefunktionen sind experimentell und haben keine HF-Validierung.

## Demonstrationsvideo

Video mit den wichtigsten Bildschirmen (die Anleitungen sind ausführlicher): [bricohams-android-demo.mp4](../../media/bricohams-android-demo.mp4).

Kapitel in der Reihenfolge der Anleitungen:

1. Start und Sprache.
2. Logbuch.
3. ARDF und GPS.
4. Morse.
5. Satelliten.
6. CAT Multi-Radio.
7. Funkgeräte per USB: CAT RX F4HWN, OpenGD77 und Quansheng-Kanaleditor.
8. Audio und SSTV Robot36.
9. Digitale Betriebsarten FT8, FT4 und FT2.
