# RadiCodex by BricoHams

Version 1.1.0 (versionCode 18): Die APK heißt RadiCodex by BricoHams (Kennung `org.bricohams.radicodex`). Die 1.0.2 (versionCode 17) ist die vorherige veröffentlichte Version.

Schritt-für-Schritt-Anleitung: [Anleitungen zu RadiCodex by BricoHams](TUTORIALES-ANDROID.md).

## Profil und Startseite

Beim ersten Start öffnet sich der **Profil**-Assistent; später bearbeitest du es mit **Profil bearbeiten** auf der Startseite. Die Reihenfolge ist immer:

1. **Funkgerät**: das Gerät, mit dem du dich verbindest (nur eines aktiv). Es werden nur Funkgeräte angezeigt, die die App bereits unterstützt.
2. **Rufzeichen**: wird einmal geprüft und im APRS-Chat (die APRS-SSID ist optional), bei FT8 und digitalen Modi, im Logbuch, in den APRS-Einstellungen des RT-950, bei SSTV/CW und in Funkgerät-Ansagen wiederverwendet.
3. **CAT-Steuerung**: Verbindungsart (USB seriell, USB CDC, Bluetooth LE oder Netzwerk, je nach Gerät), Baudrate und weitere Parameter mit den Standardwerten des jeweiligen Geräts sowie die Schaltfläche **Verbindung testen**, die den bereits vorhandenen Identifikationsweg des Geräts nutzt.

Die Startseite zeigt zuerst **Satelliten**, **FT8 / digitale Modi** und **Stationslogbuch (Log)**, darunter die Werkzeuge für dein Funkgerät (Kanäle, Vorlagen, APRS-Chat, Live-Audio, Rotor, Diagnose...). Werkzeuge, die dein Funkgerät nicht nutzen kann, sind mit Erklärung für TalkBack deaktiviert; keine Funktion wird entfernt.

## Umfang der APK

Die Startseite bietet **Systemsprache**, **Español**, **English (US)**, **Français**
und **Deutsch**. Die Auswahl wird lokal gespeichert und gilt für alle Ansichten,
einschließlich USB-Kanäle, CAT, Satelliten und SSTV. Rufzeichen, Kanalnamen und
Benutzerdateien werden nicht übersetzt; die Marke bleibt Bricohams.

Die [integrierte Validierung V3/Android](VALIDACION-INTEGRAL-V3-ANDROID.md) unterscheidet
Host-Tests von Tests mit Telefon/Funkgerät und enthält die Matrix für Kontakte,
Kanäle je Slot und CAT. Das Audit läuft noch und ist nicht zertifiziert.

Native Kotlin-Anwendung für Android 8.0/API 26 oder höher, ohne Server
oder Konten. Beim Öffnen von Satelliten werden TLE und Frequenzen per HTTPS
automatisch aktualisiert, wenn der Katalog fehlt oder mindestens 24 h alt ist;
in Einstellungen lässt sich dies abschalten. Dein Standort wird nicht an
CelesTrak oder SatNOGS gesendet. Es handelt sich um eine unabhängige
Implementierung: Sie enthält weder Code noch Ressourcen von Look4sat, Robot36
oder HAMRS. Die Version `0.9.0-beta` ersetzt deren vollständigen Funktionsumfang nicht.

Diese Revision bewahrt die Funktionen von 0.8.0 und bereitet neue APKs mit
versionCode 13 vor. Build, Lint und Android-Tests dieser Integration benötigen
JDK 17 und SDK 35; in der lokalen Umgebung mit Java 8 wurden sie nicht
erfolgreich ausgeführt. Die CI muss sie vor der Verteilung der APK prüfen.
Beim späteren Veröffentlichen des Tags v0.5.2 hängt Android Beta die Debug-APK
und die instrumentierte APK 0.9.0-beta mit SHA256SUMS-android an die vom
Installer-Workflow erstellte Release an. Aus der lokalen Umgebung wird nichts
veröffentlicht.

| Funktion | Status |
| --- | --- |
| Kontakte im Logbuch | Logbücher je Aktivität (Allgemein, POTA, SOTA) mit Schnelleingabe: Rufzeichen, Frequenz/Band, Modus und RST, UTC automatisch; suchen, bearbeiten und nach Bestätigung löschen; lokale SQLite-Datenbank |
| Kontaktaustausch | ADIF ASCII je Logbuch (BAND, STATION_CALLSIGN, MY_POTA_REF/MY_SOTA_REF), Import mit Vorschau ins aktuelle Logbuch, JSON UTF-8 und Wiederherstellung einer JSON-Sicherung |
| LoTW | ADIF-Export für TQSL am Computer; keine Signatur und kein Upload von Android |
| ARDF | Dauerhafte Sitzungen, Peiler 1-10, Verlauf, Zähler, Intervalle je Peiler und gefilterte Summe der GPS-Segmente; Fuchs-Timer, Signalpegel live (FTX-1, IC-705, FT-817/818/857/897, TH-D75 und QMX; per USB oder Bluetooth), Triangulation und optionale gelaufene Strecke |
| GPS | Nach vorheriger Genehmigung: einzelne Telefonposition mit Genauigkeit und Zeitpunkt des Fixes für die Beobachtungen; durchgehendes GPS nur, während du bei sichtbarem Tab eine ARDF-Strecke aufzeichnest |
| ARDF-Export | JSON mit Sitzungen, Beobachtungen, Kontakten und Koordinaten, sofern vorhanden; Triangulationssuchen als CSV, JSON, GPX (mit der Strecke) und KML; Quansheng-Statistik als CSV |
| Morse aus Text | Punkte/Striche; Leerzeichen zwischen Buchstaben und `/` zwischen Wörtern |
| Morse aus Audiodatei | WAV PCM mit 8 bis 32 Bit oder Float, mono oder stereo, experimentell; Ton und Geschwindigkeit automatisch oder von Hand festgelegt |
| Mikrofon | Aufnahme im Vordergrund: Morse bis zu 60 s und SSTV in 15 Modi, ein Bild oder mehrere nacheinander bis zum Stoppen; Pegel und Spektrum live |
| USB/CAT RX | CDC ACM und erkannte USB-Seriell-Adapter mit einem Port, Identifikation F4HWN v6+, Abfrage, bestätigte temporäre Abstimmung und STOP; experimentell |
| CAT TX (PTT) | SSTV-Senden (Modi, die in 110 s passen) über eine am Funkgerät (Taste 9) aktivierte PTT-Lease, Rufzeichen erforderlich, Begrenzung auf 120 s, Ablehnung bei TX-Sperre und außerhalb der Bänder; experimentell |
| Satelliten | Bricohams-Ansicht im Stil von Look4sat: TLE von CelesTrak (bei Ausfall von SatNOGS oder AMSAT) und Frequenzen von SatNOGS mit optionaler automatischer Aktualisierung (oder importierte TLE), Überflüge der gewählten Satelliten (standardmäßig 24 h; erweiterbar, bis 7 Tage nach dem TLE-Datum) mit Countdown, Polarradar, Offline-Weltkarte mit Abdeckungen und Bahnspuren, Doppler-RX per CAT, Aufnahme des Überflugs als WAV und Suche nach SSTV-Bildern in der Aufnahme |
| SSTV | 15 Modi (Robot, Martin, Scottie, Wraase SC2-180 und PD): WAV-/FLAC-/MP3-Dateien, Mikrofon, CAT mit Abstimmung und Senden eines gespeicherten, aufgenommenen oder geteilten Bildes mit Text darüber per Lautsprecher oder PTT; experimentell |
| Kanäle, Subtöne und Leistung schreiben | Editor für FM-Kanäle von F4HWN v6-v8 per USB mit vollständiger Sicherung und erneutem Einlesen; einzelne Kanäle und CSV des RT-950 Pro per Bluetooth |

Die Oberfläche verwendet das originale Bricohams-PNG und einen orangefarbenen
Akzent auf dunklem Hintergrund. Das Symbol behält die Originalmarke bei,
statt eine Variante zu erfinden; lint weist auf seine unkonventionelle
Launcher-Silhouette hin. Die Farbpalette der Website wurde noch nicht geändert:
Die endgültige Migration steht noch aus.

## Installation und Daten

Debug-APKs sind mit dem Debug-Schlüssel des Android-Tools signiert. Die
Release-APK `RadiCodex-1.1.0.apk` ist nur dann mit dem RadiCodex-Release-Schlüssel
signiert, wenn die GitHub-Release sie enthält; überprüfe damit die
veröffentlichte SHA-256-Prüfsumme. Sie wird nicht über Google Play verteilt.
Als experimentell gekennzeichnete Funktionen sind weiterhin nicht mit einem
echten Funkgerät validiert. Android fragt nach der Berechtigung, die
Installation über die App zuzulassen, mit der du die APK öffnest. Es werden
keine Treiber installiert und keine Änderungen am Funkgerät vorgenommen.
Optionale CAT-RX-Befehle ändern vorübergehend die Empfangsfrequenz, nicht die
dauerhafte Programmierung des Funkgeräts.

Die Daten werden in einer privaten SQLite-Datenbank der App gespeichert. Es
gibt keine Telemetrie, keinen Hintergrund-Standortdienst und keinen
automatischen Daten-Upload. Die Berechtigung INTERNET dient dazu, TLE
(CelesTrak, SatNOGS oder AMSAT) und die Frequenzen von SatNOGS per HTTPS zu
laden, auf Knopfdruck oder automatisch, wenn du es nicht abschaltest, sowie für
die Netzwerkfunktionen, die du wählst: App-Updates, Rotor, Remote-Station,
APRS-Chat über das Netz, Fox Hunt und TCP-Bridge. Die automatische Sicherung und
System-Datenübertragung sind im Manifest/den Extraktionsregeln deaktiviert.
**Exportiere die Daten vor der Deinstallation:** Durch die Deinstallation werden
lokale Daten gelöscht. Beim Update von einer Version ohne Logbücher
(SQLite-Schema 1) kopiert die App zuerst die unveränderte Datenbank nach
`bricohams-v1-backup.db` in ihren privaten Ordner und migriert dann in einer
Transaktion: Vorhandene Kontakte kommen ins Logbuch Allgemein. Schlägt die
Migration fehl, bleibt die Datenbank unverändert in Version 1.
Die JSON-Wiederherstellung startet von der Startseite und löscht niemals
vorhandene Daten.

Für Exporte wird der Android-Dateiauswahldialog verwendet; ein allgemeiner
Speicherzugriff ist nicht erforderlich. Die Ausnahme sind empfangene SSTV-Bilder:
Ab Android 10 werden sie automatisch in der Galerie gespeichert, wenn du das
Kästchen nicht abwählst. Der ausgewählte Anbieter kann entfernt
sein: Wenn du eine Cloud auswählst, teilst du den Inhalt mit diesem Anbieter.
Das JSON enthält personenbezogene Daten und Standorte; prüfe das Ziel und
veröffentliche es nicht. Es wird kein LoTW-Zertifikat angefordert oder gespeichert.

## Logbuch

Kontakte sind nach Aktivität in Logbüchern gruppiert, wie in einem Feldheft:
ein Logbuch Allgemein (immer vorhanden) und die, die du mit der Vorlage
Allgemein, POTA oder SOTA anlegst. Es ist eine eigene Implementierung; sie nutzt
weder Code noch Ressourcen von HAMRS und beansprucht keine Gleichwertigkeit.

1. Öffne Logbuch. Oben steht das aktuelle Logbuch; Logbuch wechseln wählt ein anderes.
2. Für eine Aktivierung lege am Ende des Bereichs ein Logbuch an: Name,
   Vorlage, Referenz (POTA `EA-0123`, SOTA `EA4/MD-001`; bei Allgemein leer)
   und dein Stationsrufzeichen, bei POTA/SOTA erforderlich. Es wird danach ausgewählt.
3. Schnelleingabe: Rufzeichen, Frequenz in MHz, Modus und RST. Beim Wechsel des
   Modus wird ein unverändertes RST zu 59 (Sprache) oder 599 (CW/RTTY). Lass UTC
   leer, dann gilt die aktuelle Zeit beim Tippen auf Speichern, in Sekunden. Nach
   dem Speichern werden Rufzeichen und Notizen geleert; Frequenz und Modus
   bleiben für das nächste QSO erhalten.
4. Die Liste zeigt die letzten 50 Kontakte des Logbuchs mit ihrem ADIF-Band; der
   Export enthält das ganze Logbuch. Bearbeiten öffnet den Kontakt mit seiner
   ursprünglichen ID; beim Speichern entsteht kein Duplikat. Löschen erfordert
   eine Bestätigung und kann nicht rückgängig gemacht werden.
5. Exportiere ADIF dieses Logbuchs für Austausch/TQSL/POTA/SOTA oder das
   vollständige JSON, um den gesamten Text aufzubewahren. Bei POTA lautet der
   vorgeschlagene Name `INDICATIVO@PARQUE-AAAAMMDD.adi`.

Duplikate: Enthält das Logbuch beim Speichern schon dasselbe Rufzeichen im selben
ADIF-Band (oder auf derselben Frequenz außerhalb der Bänder) und mit demselben
Modus, erscheint eine Warnung, bevor etwas geschrieben wird. Bei POTA/SOTA zählt
es nur am selben UTC-Tag als Duplikat, bei Allgemein im ganzen Logbuch. Nicht
speichern verwirft diesen Eintrag und behält das Formular; Trotzdem speichern
fügt ihn hinzu (zum Beispiel, um einen unsicheren Kontakt zu wiederholen). Das
Rufzeichen wird exakt verglichen: `EA2XYZ` und `EA2XYZ/P` sind verschieden. Der
ADIF-Import nutzt nicht diese Regel, sondern die unten beschriebene Regel der
identischen Felder.

Es gibt keine Karten, keine Online-Rufzeichensuche und keinen Upload zu
POTA/SOTA: Die Datei lädst du von Hand hoch. Logbücher lassen sich nicht
umbenennen oder löschen, ihre Kontakte schon.

Das Datum wird als ISO-Zeitpunkt interpretiert; ADIF wandelt es in UTC um.
Die im Formular zulässigen Frequenzen von 0.1-1300 MHz sind keine
Sendeerlaubnis. Die Modi eines Eintrags behaupten nicht, dass das Funkgerät
sie unterstützt. Noch nicht gespeicherte Formulare werden beim Wechsel des
Bereichs verworfen. Die Rotation erhält die Felder des aktuellen Bereichs
über den Android-Status.

ADIF enthält CALL, QSO_DATE, TIME_ON, BAND, FREQ, MODE, RST_SENT, RST_RCVD und
COMMENT; in Logbüchern mit Stationsrufzeichen auch STATION_CALLSIGN und bei POTA
oder SOTA MY_POTA_REF oder MY_SOTA_REF. BAND wird mit der Tabelle ADIF 3.1.4 aus
FREQ abgeleitet und außerhalb der Bänder weggelassen (zum Beispiel 149 MHz).
Der ASCII-Export lehnt Notizen mit Akzenten, Zeilenumbrüchen oder anderen
unzulässigen Zeichen ab: Er entfernt oder ersetzt sie nicht stillschweigend.
JSON erhält UTF-8. Der Export bestätigt nicht, dass LoTW einen Kontakt annimmt;
Signatur, Upload, Antwort des Dienstes und Bestätigung sind getrennte Schritte.

### Kontakte suchen

Gib in Logbuch, innerhalb des aktuellen Logbuchs, einen Teil des Rufzeichens, der
Notizen, des Modus, der Frequenz oder der UTC-Zeit ein und tippe auf Kontakte suchen. Beim Vergleich wird die
Groß-/Kleinschreibung ignoriert; Akzente werden nicht entfernt und Bereiche/
reguläre Ausdrücke nicht interpretiert. Angezeigt werden die Anzahl der Treffer
und die letzten 50 passenden Kontakte. Alle Kontakte anzeigen entfernt den
Filter. Die angewandte Suche bleibt bei Rotation erhalten; durch Tippen auf
Suchen wird das Formular neu erstellt und noch nicht gespeicherte Änderungen
an der Bearbeitung werden verworfen. Der ADIF-Export enthält immer das ganze
Logbuch, nicht nur die Treffer.

### ADIF mit Vorschau importieren

Tippe in Logbuch auf ADIF in dieses Logbuch importieren (Vorschau); die Kontakte
kommen in das ausgewählte Logbuch. Der Dateiauswahldialog lässt
beliebige Dateien zu, geprüft wird jedoch ADIF-Text in ASCII mit höchstens
16 MiB und 50000 Kontakten. Pro Header oder Datensatz sind höchstens 512 Felder zulässig.
ADX/XML, UTF-8 und andere Binärformate werden nicht unterstützt. Das Lesen
berücksichtigt die deklarierte Länge: Text wie `<EOR>` in COMMENT beendet den
Datensatz nicht. Unterstützt werden Header mit EOH oder Datensätze ohne Header,
groß-/kleinschreibungsunabhängige Bezeichnungen und ADIF-Typsuffixe. Jeder
Datensatz muss mit EOR enden.

Erforderliche Felder: CALL, QSO_DATE (YYYYMMDD), TIME_ON (HHMM oder HHMMSS),
FREQ in MHz, MODE, RST_SENT und RST_RCVD. COMMENT ist optional. Es gelten
dieselben Kontaktgrenzen wie bei der manuellen Eingabe; Modi wie FT8 werden
nicht stillschweigend in andere Modi umgewandelt. Eine Zeitangabe HHMM erhält
die Sekunden 00. Beim Export bleiben Sekundenbruchteile nicht erhalten.
Die Frequenz wird nicht aus BAND abgeleitet und fehlende Reports werden nicht erfunden.
Ein BAND, das mit dem aus FREQ abgeleiteten übereinstimmt, gilt als übernommen;
widerspricht es FREQ, wird es als nicht übernommenes Feld gemeldet. MY_POTA_REF,
MY_SOTA_REF und STATION_CALLSIGN werden als nicht übernommen gemeldet: Wähle
vorher das passende Logbuch.

Die Vorschau zeigt die Anzahl der Kontakte und **nicht übernommene Felder**,
beispielsweise BAND, SUBMODE, GRIDSQUARE oder LoTW-Bestätigungsdaten.
Header-Metadaten werden nicht in die Kontakte übernommen. Bewahre die
Originaldatei auf: Dieser Import ist kein verlustfreier Ersatz für jedes ADIF.
Abbrechen speichert nichts. Eine fehlerhafte Datei oder ein ungültiger Datensatz
bricht den gesamten Vorgang ab, bevor der Import angeboten wird. Doppelte
Bezeichnungen, unmögliche Datumsangaben und abgeschnittene Längen sind explizite Fehler.

Nach Bestätigung wird alles in einer SQLite-Transaktion hinzugefügt. Schlägt
ein Einfügevorgang fehl, wird der gesamte Satz zurückgerollt. Datensätze,
deren übernommene Felder mit einem vorhandenen Kontakt oder einem Datensatz
derselben Datei übereinstimmen, werden übersprungen: Logbuch, Rufzeichen, UTC-Zeitpunkt,
numerisch normalisierte Frequenz, Modus, beide Reports und Notizen. Weicht
eines davon ab, wird ein neuer Kontakt angelegt; es wird niemals nach
Rufzeichen/Zeit überschrieben. Interne IDs werden neu generiert; externe
ADIF-IDs werden nicht verwendet. Ein erneuter Import desselben Inhalts erzeugt
keine identischen Duplikate. Nicht übernommene Felder fließen nicht in den
Vergleich ein. Exportiere zuvor eine JSON-Sicherung und prüfe die Ergebniszähler.

Lass den Bildschirm geöffnet, bis du die Vorschau bestätigst. Rotation/Schließen
vor der Bestätigung verwirft die Vorschau, ohne zu speichern. Ein bereits
bestätigter Import kann im Hintergrund abgeschlossen werden, auch wenn dieser
Bildschirm geschlossen wird; prüfe das Logbuch, bevor du ihn wiederholst.
Es gibt keinen dauerhaften Importdienst.

### JSON-Sicherung wiederherstellen

Tippe auf der Startseite auf Bricohams-JSON-Sicherung importieren und wähle
eine von dieser App exportierte Sicherung der Version 2 (mit Logbüchern) oder
der älteren Version 1 (ihre Kontakte kommen ins Logbuch Allgemein) aus. Der
aktuelle Export hat Version 2. Die Datei darf
bis zu 16 MiB und 50000 Datensätze je Tabelle enthalten. UTF-8, Format, Felder,
IDs, Kontakte, Datumsangaben, Koordinaten und Verweise zwischen Sitzungen und
Beobachtungen werden geprüft. ADIF oder JSON anderer Anwendungen wird nicht importiert.

Der Import erfolgt als Transaktion: Jeder Fehler setzt sämtliche Änderungen
zurück. Neue IDs werden hinzugefügt; identische Datensätze bleiben ohne
Duplikat erhalten. Eine vorhandene ID mit abweichendem Inhalt bricht den
Import ab, ohne sie zu überschreiben. Sitzungen werden nicht anhand des Namens
zusammengeführt. Die Rückmeldung zeigt die Anzahl neu hinzugefügter Datensätze.
Dies ist weder eine destruktive Wiederherstellung noch ein vollständiger
Ersatz der Datenbank.

## ARDF und GPS

1. Erstelle eine Sitzung oder wähle eine vorhandene aus.
2. Gib Peiler 1-10 und Notizen an.
3. Tippe optional auf Position abrufen und akzeptiere den Datenschutzhinweis
   sowie die Android-Berechtigung für den präzisen Standort. Ohne Berechtigung
   kannst du ohne GPS fortfahren.
4. Warte bei aktiviertem GPS auf einen aktuellen Fix; er wird höchstens
   180 Sekunden lang angefordert. Eine historische Position des Anbieters wird
   nicht verwendet.
5. Speichere die Beobachtung. Ein Fix wird nur bis zu 30 Sekunden akzeptiert,
   gemessen mit einer monotonen Uhr; seine Genauigkeit und GPS-UTC werden
   getrennt vom Erfassungszeitpunkt der Beobachtung gespeichert.

Speichern ohne aktuellen Fix erzeugt ausdrücklich eine Beobachtung OHNE
Koordinaten und weist darauf hin. Eine Position wird nicht erfunden. Beim
Verlassen des Bildschirms, Ausblenden/Schließen der Aktivität oder Beenden der
Anfrage werden Aktualisierungen abgebrochen. Von Android als simuliert
markierte Positionen werden verworfen. Jeder Fix kann höchstens für eine
Beobachtung verwendet werden; fordere einen neuen an, wenn du eine weitere
Messung brauchst.

Die Koordinate gehört zum Telefon, nicht zum Sender. Die Zähler beruhen auf
manuellen Beobachtungen; gefundene Sender werden nicht automatisch eingestuft.

Derselbe Tab enthält:

- Fuchs-Timer: Anzahl, Sekunden pro Fuchs und Synchronisieren. Er vibriert vor
  jedem Wechsel, ohne Ton, und schlägt den sendenden Fuchs vor.
- Signalpegel live vom zuletzt im CAT-Bildschirm verbundenen Funkgerät, per USB oder
  Bluetooth, nicht kalibriert. **Funkgerät im CAT-Bildschirm wählen** ändert es. Ist ein FTX-1
  per USB angeschlossen, wird es vor einem Bluetooth-Gerät gelesen oder wenn das letzte
  Gerät nicht gefunden wird. FTX-1,
  IC-705, FT-817/818/857/897 und QMX liefern S-Stufen; das TH-D75 liefert Balken von 0
  bis 5, die nicht in S-Stufen umgerechnet werden. Bei der FT-817-Familie gibt das Gerät
  über S9 nur 10-dB-Schritte aus, und dieser Wert wird nicht als dBm übernommen. (tr)uSDX
  und QDX dokumentieren diese Abfrage nicht: Wert von Hand eintragen. Die neuen Befehle
  (FT-817, TH-D75 und QMX) sind aus der App **nicht an echten Geräten geprüft**.
- Triangulation mit Peilungen (mindestens zwei sind nötig), lokale Zeichnung der
  Beobachter und Peilungen, Öffnen der Schätzung in einer Karten-App sowie Export
  als CSV, JSON, GPX und KML. Die Zeichnung enthält keine Kartendaten.
- Gelaufene Strecke: nutzt das GPS durchgehend, aber nur nach dem Start und solange
  der Tab sichtbar ist. Sie bleibt auf dem Telefon, bis du das GPX der Suche exportierst.
- Lesen der ARDF-Statistik aus dem RAM eines Quansheng mit BricoHams-Firmware per
  USB, mit CSV-Export.

### ARDF-Statistiken und Verlauf

Tippe in der ausgewählten Sitzung auf Sitzungsstatistiken und Beobachtungen.
Das Panel liest die dauerhafte SQLite-Datenbank und zeigt:

- Anzahl der Beobachtungen und wie viele Koordinaten enthalten.
- Intervall zwischen der ersten und letzten Beobachtung, nicht die Betriebszeit
  oder die Dauer seit dem Erstellen der Sitzung. Null oder eine Beobachtung
  ergibt 0 s.
- Je Peiler: Anzahl, erste/letzte UTC, Anzahl mit Koordinaten und mittleres
  Intervall zwischen Einträgen. Bei nur einer Beobachtung gibt es keinen Mittelwert.
- Die letzten 100 Beobachtungen mit Notizen, UTC und Koordinaten/Genauigkeit/
  Zeitpunkt des Fixes oder OHNE Koordinaten. Der JSON-Export enthält alle.

Die Summe der GPS-Segmente nutzt Haversine auf einer Kugel mit Radius
6371008.8 m, nur zwischen aufeinanderfolgenden Telefonbeobachtungen. Beide
müssen eine angegebene Genauigkeit von <=50 m und einen Fix haben, der 0 bis
30 s vor der Erfassung liegt. Erfassungszeit und Fixzeit müssen steigen; der
Abstand darf höchstens 120 s betragen. Eine Beobachtung ohne GPS, mit
ungenauer, alter oder zukünftiger Position unterbricht die Kette: Es werden
keine Punkte über sie hinweg verbunden. Wiederholte Fixes oder gleiche
Zeitpunkte erzeugen keine Segmente. Die Anzahl der Segmente wird angegeben.

**Dies ist keine vollständige Strecke**, tatsächlich zurückgelegte Entfernung,
Entfernung zu einem Peiler, Geschwindigkeit oder Rennwertung. Es gibt keine
GPS-Rauschfilterung: Drift kann die Summe auch ohne Bewegung erhöhen. Lücken
können sie verringern. Abschnitte werden nicht interpoliert und aus einer
Beobachtung wird nicht abgeleitet, dass ein Peiler gefunden wurde. Importierte
Daten behalten ihre UTC; Uhränderungen und die Genauigkeit des Anbieters
beeinflussen die Ergebnisse. Statistiken werden neu berechnet, ohne Daten oder
JSON-Format zu ändern.

## Experimentelles USB CDC und CAT RX

Öffne auf der Startseite Experimentelles CAT RX USB und wähle ausdrücklich ein
Gerät anhand von VID, PID, Treiber und Name aus. Das Telefon benötigt USB-Host/
OTG. Unterstützt werden **standardmäßiges CDC ACM** mit einer Steuer- und einer
Bulk-Datenschnittstelle sowie erkannte CH34x-, CP210x-, FTDI- oder Prolific-
Adapter mit einem Port. Mehrdeutige/Mehrport-Geräte werden abgelehnt; ein Port
wird nicht geraten. Vor dem Öffnen des Geräts fordert die App die Android-
USB-Berechtigung an. Wenn das System beim Erteilen der Berechtigung den
Bildschirm neu erstellt, wähle das Gerät erneut aus. Beim Einstecken eines
Kabels wird nicht automatisch verbunden.

Die USB-Seriell-Treiber stammen aus **usb-serial-for-android 3.9.0**;
die MIT-Lizenz ist den Assets und der Veröffentlichung beigefügt. Verwendet
wird ausschließlich dessen Tabelle erkannter Geräte; eine unbekannte VID/PID
wird keinem Treiber aufgezwungen. Die Abhängigkeit ist festgelegt und JitPack
auf dieses Modul beschränkt. Auf dem Telefon sind weder Root noch externe
Treiberinstallation nötig. Ein Kabel, das unter Windows als COM-Port
funktioniert, ist damit nicht automatisch Android-kompatibel. Auch stellen
nicht alle USB-C-Anschlüsse von Quansheng Daten bereit. Die Implementierung
zertifiziert das Kabel der physischen UV-K5 V3 noch nicht; OpenGD77 und AnyTone
verwenden dieses CAT-Protokoll nicht.

Erforderlich ist das Bricohams-Satelliten-Image mit CAT RX v1 auf Basis von
F4HWN v6+. Die Originalversion von F4HWN enthält dieses Modul nicht, auch wenn
ihre Version erkannt wird. Über diesen Bildschirm wird keine Firmware installiert:

1. Starte SAT RX am Funkgerät und aktiviere CAT physisch mit F+8 (Taste 8 bei
   der alten Firmware).
2. Wähle das richtige Gerät und erteile die Android-Berechtigung.
3. Die App konfiguriert CDC auf 38400, 8N1, identifiziert sich über
   `0x0514/0x0515` und fragt `0x7B00/0x7B01` ab.
4. Frage den Status ab oder gib MHz in exakten 10-Hz-Schritten ein:
   136-174 oder 400-470 MHz. Eine eingereihte Antwort bedeutet nicht, dass
   sie angewendet wurde; es wird bis zur Bestätigung, höchstens zehnmal, abgefragt.
5. Jedes SET gilt in der Firmware für eine Lease von **3000 ms**. Im manuellen
   Panel gibt es keine automatische Erneuerung. Das nachfolgend beschriebene
   Überflug-Tracking erneuert sie nur während einer ausdrücklich gestarteten Sitzung.
6. STOP fordert die Nennfrequenz an. Beim Ausblenden des Bildschirms werden
   noch nicht gesendete SET abgebrochen, bei entferntem/ausstehendem Status
   wird STOP versucht und Schnittstellen/Verbindung werden freigegeben. Das
   Trennen von USB macht die Sitzung ungültig. Eine erneute Verbindung ist
   erforderlich; eine vorherige Abstimmung wird nicht fortgesetzt.

Der Status ist die letzte Antwort der Firmware, keine HF-Messung. QUERY
verlängert die Lease nicht. Bei einer Kabeltrennung kann die Zustellung von
STOP nicht garantiert werden: Der Fehler wird gemeldet, und die Lease stellt
die Nennfrequenz nur wieder her, wenn die Schleife des Funkgeräts weiterläuft.
Prüfe die Frequenz am Funkgerät. CRC, XOR und Sequenzprüfung erkennen
Protokollfehler, sind aber weder Verschlüsselung noch Authentifizierung.
CAT RX führt weder TX/PTT aus (das ist separat CAT TX) noch verändert es
Firmware, EEPROM oder Kalibrierung. Die Kanalbearbeitung erfolgt separat im Kanaleditor.

USB-Vorgänge werden außerhalb des UI-Threads serialisiert; überschüssige Bytes
aus Bulk-Paketen bleiben erhalten und Teilschreibvorgänge werden geprüft.
Hintergrunddienste werden nicht verwendet. Diese Funktionen sind mit
simuliertem USB getestet; OTG- und HF-Tests mit realem Telefon/Funkgerät fehlen.

## Kanäle des Baofeng DM-32UV per USB (Beta)

Bildschirm „DM-32UV-Kanäle“. Nur für das DM-32UV mit BricoHams-Firmware auf Basis von
RadioFoundry, mit dem Programmierkabel (OTG, `115200` Baud). Mit der Originalfirmware
funktioniert es nicht. Der Code der App hat ein echtes Gerät von einem PC aus gelesen, und
die Kopie stimmte Byte für Byte mit der des Referenzwerkzeugs überein; das Schreiben wurde
nur an einem simulierten Gerät getestet, und der Test mit Telefon und echtem Gerät steht
noch aus.

1. Kabel wählen und verbinden. Das CH340-Kabel hat dieselbe USB-Kennung wie das der
   Quansheng, deshalb wählst du es selbst. Die App prüft das Protokoll, den 16-MB-Flash
   und die Werkskalibrierung. Meldet die Firmware den allgemeinen Typ 6, kann die App ein
   DM-32UV nicht von einem DM-1801 Pro mit derselben Firmware unterscheiden: Sie bittet
   dich, das Modell zu prüfen.
2. Vollständige Sicherung des CPS-Bereichs: Einstellungen, Kanäle, Zonen, Kontakte,
   DMR-ID-Datenbank und Sprachansagen. Sie wird mit SHA-256 in der App gespeichert und
   lässt sich als ZIP exportieren. Die Kalibrierung ist nicht enthalten und wird nie
   geschrieben. Die Sicherung kann Schlüssel enthalten: privat aufbewahren.
3. Kanal nach Nummer, Name oder Frequenz suchen und Name, RX, TX, FM oder DMR, Leistung,
   Bandbreite, Sendeerlaubnis und CTCSS-/DCS-Töne ändern. Die Leistung ist die Skala 1-10
   des Geräts, keine Watt. Kontakt, Color Code, Zeitschlitz und der Rest bleiben erhalten,
   werden aber nicht angezeigt. Kanäle werden weder hinzugefügt noch gelöscht. Kanäle
   anderer Betriebsarten (P25, NXDN, M17…) sind nur lesbar.
4. Schreiben: verlangt die Sicherung dieser Verbindung, zeigt die Änderungen und fragt
   nach. Die App prüft, dass sich das Gerät nicht verändert hat, schreibt nur die
   abweichenden 4-KB-Sektoren und liest jeden zurück. Bei der ersten Abweichung hält sie
   an und bietet an, die Sicherung wiederherzustellen. Sie startet das Gerät nicht neu
   und sendet nicht.

Wird ein Schreibvorgang unterbrochen (Kabel gezogen, App geschlossen), weist der
Bildschirm darauf hin, bis du wiederherstellst: verbinden, vollständige Sicherung
erstellen, dann bietet die App die frühere an.

Die Werkskalibrierung (`0x1000`-`0xC8FFF`) und ihre Kopie (`0x710000`) sind geschützt:
Würde eine Änderung sie berühren, wird der ganze Schreibvorgang abgelehnt.

## Quansheng-Kanaleditor per USB (Beta)

Lokale Auditkorrektur: Die physische CRC wird in 512 Sektoren zu je 4096 Byte
abgefragt, nicht in einem 2-MiB-Befehl, der die Grenze `0x073E` überschreitet.
Adresse, Länge, Status und CRC jedes Sektors, einschließlich des letzten,
werden geprüft. Für diese Korrektur muss die APK neu erstellt und installiert
werden; eine bereits heruntergeladene Version ändert sie nicht. Siehe den
[Validierungsbericht](VALIDACION-INTEGRAL-V3-ANDROID.md).

Bildschirm „Quansheng-Kanäle über USB bearbeiten (Beta)“. Es ist der Android-Port
des Webeditors: dieselben Befehle für F4HWN v6, v7 und v8, dieselbe Sicherung und
derselbe Schreibvorgang mit erneutem Einlesen. FM-Kanäle lassen sich bearbeiten,
hinzufügen, kopieren und löschen. Andere Versionen werden gleich beim Verbinden
abgelehnt. Die Kanaldatensätze sind in den Firmware-Tags v6.1.0, v7.0.0 und
v8.0.0 gleich; v7 wurde nicht an einem echten Funkgerät getestet.

1. Kabel auswählen (OTG mit CDC oder erkannter USB-Seriell-Adapter) und
   verbinden. Das Funkgerät wird über `0x0514` identifiziert. F4HWN v6.0 bleibt schreibgeschützt.
2. Vollständige Sicherung: 512 Byte Kalibrierung, 2 MiB externer Flash in
   128-Byte-Blöcken mit `0x0738`, vom Funkgerät geprüfte CRC-32 mit `0x073E`
   und Main-Firmware, validiert anhand Header `FMB1` und CRC. Bei 38400 Baud
   dauert es 10-20 Minuten; der Bildschirm bleibt eingeschaltet. Gespeichert
   wird im privaten Speicher der App mit `SHA256SUMS`. Labs v6.1+ erforderlich.
   Geht die Antwort auf einen Block verloren, wird er bis zu 3-mal wiederholt.
3. Kanäle lesen: logische Konfiguration von 41344 Byte (`0x051B`).
4. Kanal wählen und Name, RX, TX, RX- und TX-Ton bearbeiten (OFF, CTCSS in Hz
   wie `88.5` oder DCS wie `D023N` / `D023I`), Leistung (USER, LOW1-LOW5, MID, HIGH),
   Schmalband und TX-Sperre. Frequenzen 136-174 und 400-470 MHz innerhalb
   desselben Bands, wie im Web. Die übrigen Kanalbits bleiben erhalten.
5. Auf die lokale Kopie anwenden: Das Funkgerät wird noch nicht beschrieben. Du
   kannst auch eine Ländervorlage oder eine CHIRP-CSV in freie Speicher einfügen
   (nie über einen vorhandenen Kanal; Vorlagen kommen mit gesperrtem TX) und
   einzelne Kanäle aus einer Sicherung wiederherstellen, die mit dieser Version
   erstellt wurde.
6. Schreiben: bestätigen, die Sicherung erneut anhand SHA-256 prüfen und
   sicherstellen, dass das Funkgerät seit dem Einlesen unverändert ist.
   Betroffene Kanäle ausblenden, 8-Byte-Blöcke (`0x051D`) schreiben, wieder
   einblenden und die gesamte Konfiguration erneut einlesen. Bei Abweichung
   wird ein Fehler gemeldet und der Vorgang nicht als erfolgreich gewertet.
   VFO, Einstellungen, Kalibrierung und Bänke sind geschützt.

Durch Trennen, Verlassen des Bildschirms oder einen Fehler des Funkgeräts wird
die Sitzung beendet: Vor dem Schreiben erneut verbinden und sichern. Der
Dateiauswahldialog des Bildschirms beendet sie nicht. Eine Sicherung lässt sich
als ZIP außerhalb der App speichern und mit geprüften Prüfsummen zurückholen: Sie
enthält die Kalibrierung dieses Funkgeräts und erlaubt für sich allein kein
Schreiben. Der Vorgang ist nicht gegen Stromausfall abgesichert. Starte das
Funkgerät nach dem Schreiben neu.

## Satelliten-SGP4 und Überflug-Tracking

Öffne auf der Startseite Satelliten. Der Bildschirm folgt dem Ablauf von Look4sat
mit eigenem Design und Code (weder Code noch Ressourcen werden übernommen) und
den Farben und dem Logo von Bricohams: Kopfzeile mit Countdown zum nächsten AOS
oder LOS und vier Tabs, **Überflüge**, **Karte**, **Katalog** und **Einstellungen**.

Die Engine ist **satellite.js 6.0.1** (MIT) als UMD-Distribution, ausgeführt mit
**Rhino 1.7.15** (MPL 2.0). Lizenzen, Hinweise und Links zum Quellcode sind
enthalten. Die Datei der Engine hat den SHA-256
`91fdd46e9523c6b232d24ff69fd5e9cade8471d20624a154df7d9c91dc212639`.
Ein einziger Rhino-Kontext bedient alle Satelliten; ausgeführt wird nur fester
Code aus den Assets, nie heruntergeladener Inhalt, und die Engine hat keinen
Java-Zugriff.

1. **Daten.** In Einstellungen lädt **TLE und Frequenzen aktualisieren** per HTTPS
   die Amateurgruppe von CelesTrak (bis 256 KiB) und die Sender der SatNOGS DB
   (bis 16 MiB; CC BY-SA 4.0). Fällt CelesTrak aus, werden die TLE von SatNOGS und
   danach von AMSAT geholt. Beim Öffnen oder Zurückkehren wird automatisch
   aktualisiert, wenn der Katalog fehlt oder mindestens 24 h alt ist. Nach einem
   Fehler wird 15 min bis zum nächsten automatischen Versuch gewartet; die
   Schaltfläche erlaubt sofortige Wiederholung ohne doppelte Downloads. Die
   automatische Aktualisierung lässt sich in Einstellungen abschalten; es gibt
   keinen periodischen Hintergrunddienst. Die Server erhalten die übliche
   HTTPS-Anfrage (einschließlich IP), nie deinen gespeicherten Standort oder die
   Kanäle. Übernommen werden lebende, aktive Sender von Satelliten des Katalogs.
   Sender mit einem Downlink außerhalb von 136-174 und 400-470 MHz werden nur
   angezeigt und keinem Funkgerät angeboten. Fällt SatNOGS aus, werden die neuen
   TLE mit den bisherigen Frequenzen gespeichert und es erscheint ein Hinweis.
   **TLE-Datei importieren** bleibt ohne Netz verfügbar. Beides wird atomar in
   privaten Dateien der App gespeichert. Geprüft werden Länge 69, Prüfsumme und
   NORAD; Alpha-5 und doppelte NORAD werden nicht angenommen. TLE verfallen nach
   sieben Tagen.
2. **Beobachter.** Breite und Länge in Grad und Höhe über WGS84 in **km**
   (-0.5 bis 9). **Telefonposition abrufen** fragt nach der Standortberechtigung
   und sucht bis zu 180 s mit GPS und Netz; **Zuletzt gespeicherte Position
   verwenden** holt die vorherige zurück. Prüfe Alter und Genauigkeit und tippe
   auf **Speichern und Überflüge berechnen**. Mindestelevation von 0 bis 60 Grad.
   **Zu berechnende Stunden**: 1 bis 240, standardmäßig 24. Ein Kästchen zeigt die
   Überflugzeiten in UTC statt in der Zeit des Telefons.
3. **Katalog.** Liste mit Suche nach Name oder NORAD, Kontrollkästchen und den
   Schaltflächen **Alle**, **Mit RX** (Satelliten mit einem Downlink im Band des
   Funkgeräts) und **Keine**. Nach dem ersten Download werden die mit RX-Downlink
   ausgewählt (bis zu 20 des Katalogs, wenn keine Frequenzen vorliegen). Die
   gespeicherte Auswahl, einschließlich **Keine**, bleibt beim Aktualisieren oder
   erneuten Öffnen erhalten. **Nach Betriebsart filtern** lässt in der Liste und
   bei den Überflügen nur Satelliten übrig, die einen Downlink in den gewählten
   Betriebsarten haben.
4. **Überflüge.** Berechnet werden die in Einstellungen gewählten Stunden, Tag für
   Tag und höchstens bis sieben Tage nach der Epoche des jeweiligen TLE; die Liste
   füllt sich Satellit für Satellit. Jede Karte zeigt NORAD, Name, maximale
   Elevation, Tag und Uhrzeit von AOS und LOS in der Zeitzone des Telefons oder in
   UTC, Azimut beim Auf- und Untergang, Modi von SatNOGS, Countdown und während
   des Überflugs einen Fortschrittsbalken. Abgetastet wird alle 5 s, Übergänge
   werden auf 500 ms verfeinert; weit unter dem Horizont wächst der Schritt,
   begrenzt, damit die Elevation die Schwelle nicht innerhalb eines Sprungs
   überqueren kann (unter dem Horizont ändert sie sich selbst bei 200 km um
   weniger als 0.3 Grad/s), und in Vielfachen von 5 s, um das Raster der Website
   zu erhalten. AOS und LOS beziehen sich auf die gewählte Elevationsschwelle.
5. **Detail des Überflugs.** Beim Antippen einer Karte oder der Kopfzeile:
   Polarradar (Norden oben, Horizont am Rand, Zenit in der Mitte; grün AOS, rot
   LOS, orange die aktuelle Position, zwischen 60 SGP4-Punkten interpoliert),
   Azimut, Elevation, Entfernung und ungefährer Doppler live, Zeitpunkte mit ihrer
   Zeitzone und die Liste der SatNOGS-Downlinks zur Auswahl oder eine von Hand
   eingegebene Frequenz. **CAT verbinden: Doppler, SSTV und Aufnahme** öffnet CAT
   mit diesem Überflug und Downlink.
6. **Karte.** Offline-Weltkarte (Küsten von Natural Earth 1:110m, gemeinfrei),
   sichtbar ab dem ersten Start ohne GPS-Berechtigung oder Beobachter. Satelliten
   erscheinen, sobald gültige TLE vorliegen; ohne Netz wird der gespeicherte
   Katalog genutzt, solange seine TLE gültig sind. Ohne Beobachter wird weder ein
   erfundener Standort gezeichnet noch ein Überflug berechnet. TLE-Fehler werden
   angezeigt. Die Karte zeigt die gewählten Satelliten, ihre Abdeckung (wo sie
   über 0 Grad stehen), deine Position und die Bahnspur des ausgewählten Satelliten
   45 min davor und danach. Tippe einen Satelliten an, um ihn auszuwählen. Sie
   wird alle 5 s aktualisiert, solange sie sichtbar ist.

Position, Satellitenauswahl und der zuletzt gewählte Downlink je Satellit werden
in privaten Einstellungen gespeichert; JSON-Exporte aus dem Feld enthalten sie
nicht. Das CAT der Quansheng korrigiert den Downlink, den Uplink nur, wenn du
einen eingibst und das Funkgerät CAT RX v2 mit aktiviertem TX hat. Das
Multi-Radio-CAT korrigiert auch den von SatNOGS veröffentlichten Uplink und
erlaubt während der Verfolgung, sich im Band eines linearen Transponders zu
bewegen; der Uplink wird dabei berechnet (auch bei invertierenden). Zu Beginn
setzt es Betriebsart und Uplink-Subton bei Funkgeräten, deren Protokoll das
erlaubt, nennt, was von Hand einzustellen ist, und stellt am Ende wieder her, was
es geändert hat. **Nicht an echten Funkgeräten validiert.**

### Überflugdiagramm und Zielmodus

Tippst du einen Überflug an (oder **Überflugdiagramm und Zielen** in CAT), öffnet sich das Polardiagramm: Die Mitte ist der Zenit (90°), der Rand der Horizont (0°), mit Ringen bei 0°, 30° und 60° und den Marken N, O, S, W. Die ganze Bahn von AOS bis LOS wird gezeichnet (alle 10 s ein Punkt) mit Markern für AOS, LOS und maximale Elevation; der bereits geflogene Teil ist grau, der Rest orange (gestrichelt, solange der Überflug noch nicht begonnen hat). Die aktuelle Satellitenposition wird jede Sekunde aktualisiert. Oben stehen der Countdown bis AOS oder LOS, aktuelle Az und El, Höhe und Entfernung, darunter jeder Transponder mit Downlink und Uplink, Doppler-korrigiert für deine Position (manuell oder GPS), und sein Modus.

Mit **Zielen** nutzt du die Handysensoren: Das Diagramm dreht sich so, dass oben die Richtung liegt, in die die Oberkante des Handys zeigt (aufrecht oder flach); ein Fadenkreuz markiert diese Richtung und ein Pfeil führt zum Satelliten, mit Text wie „23° nach rechts drehen · 12° anheben“. Bei weniger als 5° Abweichung in Azimut und Elevation erscheint „Im Ziel“. Die Richtung bezieht sich auf geografisch Nord (magnetische Deklination für Position, Höhe und Datum). Bei geringer Sensorgenauigkeit erscheint „Kompass kalibrieren (Handy in Achterform bewegen)“; halte das Handy von Metall und Magneten fern. Ohne Orientierungssensoren bleibt das Diagramm mit Nord oben und der Grund wird angezeigt. Die Sensoren laufen nur bei sichtbarem Bildschirm im Zielmodus, der Bildschirm bleibt an; beim Verlassen werden sie abgeschaltet. Die Genauigkeit muss noch mit echten Handys geprüft werden.

### Doppler-RX des ausgewählten Überflugs

**CAT verbinden: Doppler, SSTV und Aufnahme** im Detail des Überflugs öffnet CAT
mit einer Momentaufnahme von TLE, Beobachter, Downlink und Zeitfenster. Dabei
wird weder USB verbunden noch ein Befehl gesendet. Verbinde das Gerät, rufe
SAT RX auf und aktiviere CAT am Funkgerät mit F+8 (8 bei der alten Firmware).
Tippe erst dann, wenn du dich im Zeitfenster befindest, auf **Doppler für den
gewählten Überflug starten**. Es gibt keinen geplanten Start im Hintergrund.

Die Umlaufbahn wird für den aktuellen Zeitpunkt propagiert; die radiale
Geschwindigkeit wird als zentrierte Bereichsdifferenz über eine Sekunde
berechnet. Die Empfangskorrektur lautet
`f_rx = f_nominal * (1 - velocidad_radial / 299792.458 km/s)`, gerundet
auf 10 Hz. Erforderlich sind eine Elevation von mindestens null, gültiger
TLE und eine RX-Frequenz im Band. Gesendet werden temporäre SET-Befehle,
niemals PTT, Kanäle oder EEPROM. Gibst du optional einen Uplink ein, erhält ein
Funkgerät mit CAT RX v2 und aktiviertem TX auch diese korrigierte Frequenz; mit
anderer Firmware oder ohne Aktivierung wird nur der Empfang korrigiert.

Nach jeder Bestätigung wird 750 ms bis zur nächsten Aktualisierung gewartet,
auch wenn die Rundung die Frequenz nicht ändert; dadurch wird die 3-s-Lease
erneuert. Es werden keine zwei USB-Vorgänge gleichzeitig eingereiht. Beendet
wird bei Überflugende, abgelaufenem TLE, Horizont, Trennung/Fehler, nicht
angewendeter Antwort, Intervall/Bestätigung von mindestens 2 s, wiederholter
oder rückwärts laufender Uhr oder einem UTC-Sprung gegenüber der monotonen
Uhr von mehr als 500 ms. Während des Trackings sind manuelle Bedienelemente
gesperrt; die Stoppfunktion bleibt verfügbar.

Beim Stoppen, Ausblenden des Bildschirms oder Trennen werden zukünftige SET
abgebrochen, STOP versucht und USB geschlossen. Bei Rückkehr wird nicht
fortgesetzt: Verbinde erneut und starte eine neue Sitzung. Schlägt STOP fehl,
wird dies gemeldet; eine Wiederherstellung wird nicht behauptet. Die Lease
hilft nur, solange die Firmware ihre Schleife weiter ausführt. Der Bildschirm
zeigt Berechnungen und die letzte Bestätigung, keine HF-Messung oder verifizierte
tatsächliche Position. Die Kombination aus Telefon/Kabel/Firmware/Funkgerät
muss noch im Feld validiert werden.

**Zwei Funkgeräte.** Mit **Anderes Funkgerät für den Uplink nutzen** empfängt das
Hauptgerät nur den Downlink, und das zweite bekommt nur den Uplink, auf VFO A und ohne
Split. Jedes kann per USB oder Bluetooth verbunden sein; dasselbe Gerät lässt sich nicht
für beide wählen. Während das Uplink-Gerät sendet, wird seine Frequenz nicht geändert,
sofern es seinen TX-Status meldet (IC-705 und FTX-1); der Downlink wird weiter korrigiert.
Fällt eines aus, endet die Nachführung bei beiden, und die Meldung nennt das betroffene
Gerät. Die App betätigt bei keinem die PTT: Du sendest am Gerät. **Nicht an echten Geräten
geprüft.**

### Überflug aufnehmen und SSTV suchen

Im CAT-Bildschirm eines Überflugs nimmt **Ganzen Überflug aufnehmen (WAV bis LOS)**
das Mikrofon auf (verbinde den Lautsprecher des Funkgeräts), während der Doppler
weiterläuft. Das Audio wird mit 48 kHz erfasst und 3:1 reduziert (Mittelwert aus
drei Samples) als **WAV 16 kHz mono** im privaten Speicher der App abgelegt, etwa
1.9 MB pro Minute. Die Aufnahme endet bei LOS, nach zwei Stunden, mit
**Überflugaufnahme stoppen** oder beim Verlassen des Bildschirms; der WAV-Header
bleibt auch bei einem Fehler gültig. Sie ist nicht gleichzeitig mit dem
Live-SSTV-Empfang möglich.

In Satelliten, Einstellungen, listet **Überflugaufnahmen** jede WAV mit Dauer und
Größe. **SSTV** durchsucht die Aufnahme in Fenstern von 60 s alle 23 s nach kurzen
Bildern und von 350 s alle 60 s nach langen, in allen 15 Modi. Erscheint ein Bild
in mehreren Fenstern, bleibt die Kopie mit den meisten Zeilen. Die PNG-Bilder
werden neben der WAV gespeichert. **Exportieren** kopiert die WAV an den gewählten
Ort, **PNG-Bild speichern** kopiert ein Bild und **Löschen** entfernt die WAV und
ihre PNG nach Bestätigung. Die Signalqualität wird nicht gemessen.

### Bricohams-AZ/EL-Rotor

Im Detail eines Überflugs öffnet **AZ/EL-Rotor: diesen Überflug vorbereiten und verfolgen**
die Rotorsteuerung von [antenaSatCommrotor](https://github.com/Brico-Hams/antenaSatCommrotor)
über dessen WLAN (`192.168.4.1`, einziges erlaubtes HTTP-Ziel ohne TLS) oder über
PIN-verschlüsseltes BLE. Das Telefon sendet UTC-Zeit, Standort, TLE und
Nord-/Neigungskalibrierung per Kompass; die App warnt vor Kabelanschlag-Querungen,
zu schnellen oder Zenit-Überflügen, fährt die Antenne zum AOS und aktiviert die
automatische Nachführung, während CAT den Doppler korrigiert. Vollständige Anleitung in [ROTOR.md](ROTOR.md);
Firmware-Patch und günstige Bauvariante in
[hardware/rotor](../../../hardware/rotor/README.md). Nicht mit einem echten Rotor getestet.

## Experimentelles Morse-WAV

Der Dateiauswahldialog lässt Audio zu, der Morse-Leser verlangt jedoch RIFF/WAVE
PCM mit 8, 16, 24 oder 32 Bit oder Float, mono oder stereo, 8-96 kHz,
0.1-60 Sekunden und maximal 8 MiB. Bei Stereo wird der Kanal mit dem stärkeren
Signal verwendet. FLAC, MP3, abgeschnittene Daten und widersprüchliche Längen
werden abgelehnt.

Lass Ton und Geschwindigkeit leer, um sie zu erkennen. Kennst du sie, lege den Ton
zwischen 300 und 1200 Hz fest (gesucht wird bei +-100 Hz) und die Geschwindigkeit
zwischen 5 und 45 Wörtern pro Minute (25 % Abweichung sind zulässig). Das Ergebnis
nennt den verwendeten Ton und die Geschwindigkeit. Es handelt sich weder um
Spracherkennung noch um ein statistisches Konfidenzmaß. Die Ausgabe zeigt Text,
Punkte/Striche und einen Unsicherheitshinweis; `?` kennzeichnet nicht erkannte
Codes, nicht alle möglichen Fehler.

Schwache Aufnahmen, Rauschen, Fading, Tonverschiebung, unregelmäßige Zeitgebung
oder falsch festgelegte Werte können zu falschem Text führen, auch wenn kein `?`
erscheint. Vergleiche das Ergebnis mit dem Audio. Lass den Bildschirm während
der Berechnung geöffnet: Eine Einstellungsänderung oder das Schließen der
Aktivität kann das laufende Ergebnis verwerfen. Über den WAV-Import wird kein
Mikrofon aufgenommen und es wird nichts gesendet.

## SSTV aus einer Audiodatei

Öffne auf der Startseite SSTV aus Audio und tippe auf SSTV-Audio dekodieren.
Unterstützt wird RIFF/WAVE PCM mit 8, 16, 24 oder 32 Bit oder Float, mono oder
stereo, von 8000 bis 96000 Hz; FLAC, MP3 und andere Formate werden mit den Codecs
des Telefons gelesen. Die Grenze liegt bei 310 s und 32 MiB. Bei Stereo wird der
Kanal mit dem stärkeren Signal verwendet.

Modi: Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180 und
PD50/90/120/160/180/240/290. Der Modus wird am VIS-Header mit Parität erkannt
oder, wenn dieser fehlt oder beschädigt ist, an der Zeilensynchronisierung. Du
kannst ihn auch von Hand festlegen: Dann werden Header anderer Modi ignoriert.
Dekodiert wird das erste Bild der Datei.

Die eigene Implementierung demoduliert die Momentanfrequenz, korrigiert bis zu
+-100 Hz Tonabweichung und die Taktdrift und markiert verlorene Zeilen. Robot und
PD verwenden die Videopegel nach ITU-R BT.601 (Luminanz 16-235 und Farbdifferenzen
16-240) wie andere SSTV-Programme; Martin, Scottie und Wraase verwenden RGB mit
vollem Wertebereich. Herangezogene technische Referenz:
[Robot36 von Ahmet Inan, fester Stand](https://github.com/xdsopl/robot36/tree/5860ded4716170b562c3e915c7eebb879742dcd4),
veröffentlicht unter CC0. C-Code und Bilder dieses Projekts sind nicht enthalten.
Es ist weder eine Neukompilierung noch eine Kopie der Android-App Robot36.
Das Erkennen von Header oder Zeilen beweist nicht, dass alle Pixel korrekt sind.

Ab Android 10 werden fertige Bilder automatisch in der Galerie gespeichert
(`Pictures/RadiCodex`), wenn du das Kästchen nicht abwählst; Bild teilen
verschickt sie von dort. In älteren Versionen nutze PNG-Bild speichern, das den
Android-Dateiauswahldialog öffnet. Die Galerie oder der gewählte Anbieter kann
sich mit einer Cloud synchronisieren: Bedenke das bei privaten Inhalten.

Dieser Bildschirm verwendet kein Mikrofon, USB-Audio oder PTT und ändert die
Frequenz des Funkgeräts nicht. Das Verhalten mit HF-Aufnahmen und physischen
Audioverbindungen muss noch validiert werden; synthetische Tests ersetzen das nicht.

## SSTV Robot36 per CAT: abgestimmter Empfang und Senden mit PTT

Im CAT-Bildschirm gibt es unter der USB-Verbindung drei SSTV-Aktionen.

**Empfang.** Starte Doppler für den Überflug oder stimme manuell ab, verbinde
den Lautsprecher des Funkgeräts mit dem Audioeingang des Mobiltelefons und
tippe auf *SSTV aufnehmen (CAT stimmt weiter ab)*. Alle 15 Modi werden erkannt.
Die Aufnahme verwendet dieselbe Erfassung wie der Mikrofonbildschirm und stoppt
das CAT-Tracking nicht; dieses läuft in einem anderen Thread. Tippe nach Ende des
Bildes auf *Aufnahme stoppen und dekodieren*. Liegt ein Bild vor, öffnet
*Empfangenes Bild speichern (PNG)* den Dateiauswahldialog; auf diesem Bildschirm
wird die CAT-Verbindung geschlossen, während du das Ziel wählst.

**Senden.** Erforderlich ist das Bricohams-Satelliten-Image mit CAT TX v1
(Befehl `0x7B02`, siehe `BRICOHAMS-FIRMWARE.md`). Schritte:

1. Gib das Rufzeichen ein. **Es ist erforderlich**: Ohne gültiges Rufzeichen
   wird der Dateiauswahldialog nicht geöffnet; es wird unten links mit schwarzem
   Rand gedruckt, ohne das Foto zu verdecken.
2. Verbinde den Audioausgang des Mobiltelefons mit dem Mikrofoneingang des
   Funkgeräts. USB-C am Funkgerät bleibt für CAT; das Mobiltelefon benötigt
   eine 3,5-mm-Buchse oder einen OTG-Hub mit Audio.
3. Drücke am Funkgerät in SAT RX Taste 9: `CAT TX ARMED`.
4. Wähle den Modus (Robot36/72, Martin M2, Scottie S2 oder PD50/90), tippe auf
   *SSTV über CAT-PTT senden*, wähle das Bild oder tippe auf *Foto zum Senden
   aufnehmen* (es wird aufgerichtet und mittig
   zugeschnitten) und bestätige den Dialog mit Frequenz, Rufzeichen und Dauer, die
   vom Modus abhängt.

Die App fragt den PTT-Status ab und sendet nicht, wenn das Funkgerät nicht
aktiviert ist, das Limit erreicht ist oder TX abgelehnt wird. Sie aktiviert
PTT, wartet auf Bestätigung des Funkgeräts und gibt erst dann Audio wieder;
die Lease wird alle 400 ms erneuert. Schlägt eine Erneuerung fehl (Taste am
Funkgerät gedrückt, Limit, Sperre) oder wechselt der Bildschirm in den
Hintergrund, wird das Audio abgeschnitten, PTT freigegeben und dies durch
erneutes Lesen bestätigt. Scheitert das erneute Lesen, gibt das Funkgerät
PTT nach 1,5 s selbst frei. Audio ist auf 110 s begrenzt, unterhalb der
120-s-Abschaltung des Funkgeräts.

Gesendet wird auf der TX-Frequenz des VFO im Funkgerät, ohne Doppler-Korrektur
für den Uplink; während des Trackings eines Überflugs ist das nicht möglich.
Du brauchst eine Lizenz und eine für SSTV zugelassene Frequenz. **Nicht am
Funkgerät oder per HF validiert.**

## Morse- und SSTV-Mikrofonaufnahme

Öffne auf der Startseite Morse und SSTV live. Wähle den Modus; bei Morse werden
Ton und Geschwindigkeit automatisch erkannt, oder du legst sie zwischen 300 und
1200 Hz und zwischen 5 und 45 WPM fest. SSTV ignoriert diese beiden Felder. Die
Berechtigung `RECORD_AUDIO` wird erst angefordert, wenn du auf
Audioaufnahme starten tippst. **Die Berechtigung zu erteilen startet keine
Aufnahme**: Du musst erneut auf Starten tippen. Eine Ablehnung verhindert
weder den WAV-Import noch die übrigen Funktionen. Beim Öffnen der App startet
keine Aufnahme.

Die Eingabe erfolgt über AudioRecord/MIC des Systems, PCM mono mit 16 Bit bei
48 kHz. Android wählt das Eingabegerät aus; es gibt keine Auswahl der
Audioverbindung, keine Lautstärkeregelung des Funkgeräts und keine Garantie
für Kompatibilität mit einem USB-Audioadapter. Das CAT-Kabel überträgt nicht
automatisch Audio. Unterstützt die Hardware dieses Format nicht, schlägt das
Öffnen fehl oder verschwindet die Eingabe, wird ein Fehler angezeigt und die
Ressource freigegeben. Audio wird nicht erfunden. Teste zunächst ein bekanntes
Signal und prüfe Pegel, Übersteuerung und Signalweg.

Bei SSTV erscheint das Bild, während es eintrifft, und die Aufnahme endet mit der
letzten Zeile von selbst; sie wartet bis zu 30 Minuten. Hast du zu spät begonnen,
wird das Bild ab dem Beginn des Mithörens empfangen. Mit *SSTV: ein Bild nach dem
anderen empfangen, bis ich stoppe* gibt es keine Wartegrenze: Jedes fertige Bild
kommt in die Liste und die Aufnahme läuft weiter, bis du stoppst. Pegelanzeige und
Wasserfall (300-2700 Hz, mit Marken bei 1200, 1500 und 2300 Hz) zeigen, ob Audio
ankommt, zu schwach ist oder übersteuert. Der Modus lässt sich festlegen. Morse
endet nach **60 Sekunden**. Das Audio bleibt nur im Speicher; vom Empfangenen wird
weder eine WAV-Datei geschrieben noch etwas über das Netzwerk gesendet.

Bilder werden wie im Bildschirm für Dateien in der Galerie oder als PNG
gespeichert; Morse zeigt Text, Punkte/Striche und einen experimentellen Hinweis.

Zum Senden wähle ein Bild: Es wird gemäß seinem EXIF aufgerichtet, mittig
zugeschnitten und mit dem Rufzeichen angezeigt; du kannst es um 90 Grad drehen und
einen Text hinzufügen. Von dort wird es, immer erst nach Bestätigung, über den
Lautsprecher abgespielt, oder das Signal wird als WAV mono mit 16 kHz gespeichert,
ohne etwas zu senden.

Du kannst das Foto auch mit der Kamera-App des Telefons aufnehmen (*Foto zum Senden
aufnehmen*; sie fragt nach der Kameraberechtigung, und das Foto landet in einer privaten
Datei, die nach dem Lesen gelöscht wird) oder ein Bild aus einer anderen App mit *Per SSTV
senden* teilen: Es wird nur geladen und angezeigt, nie von selbst gesendet.

Der optionale Text (bis zu 120 Zeichen, mehrzeilig) steht oben, in der Mitte oder unten, in
drei Größen und in Weiß, Gelb, Cyan oder Schwarz, mit kontrastierendem Rand. Passt er
nicht, wird er verkleinert; er verdeckt nie das Rufzeichen. *Bild mit diesen Einstellungen
anzeigen* zeigt es vor dem Senden. Text und Kamerafoto gibt es auch in den Bildschirmen
Quansheng-CAT und Multi-Radio-CAT. Die App merkt sich Modus, Text, Position, Größe und
Farbe, aber nicht das Bild. Nicht auf einem echten Telefon getestet.

Durch Abbrechen und Verwerfen des Audios, Verlassen, Sperren des Telefons,
Öffnen einer anderen Aktivität oder Rotation wird die Aufnahme beim Verlust
des Vordergrunds angehalten, das Mikrofon freigegeben und das ausstehende
Ergebnis verworfen. **Bei der Rückkehr wird nicht fortgesetzt.** Die Bildvorschau
bleibt bei Rotation nicht erhalten. Es gibt weder Dienst noch Aufnahme im
Hintergrund, und der Empfang aktiviert nie die PTT. Ein korrektes synthetisches
Ergebnis validiert weder den realen HF-Empfang noch den Mikrofonpfad eines Telefons.

## Leitfaden nach Modul und CAT-Funkgeräten (1.1.0)

Übersicht aller Module von RadiCodex 1.1.0: Zweck, Grundschritte und die Tabelle der Funkgeräte mit CAT über USB OTG. **Sende niemals ohne Antenne oder Kunstlast**: Kein Schritt dieses Leitfadens verlangt es und die Diagnosetests empfangen nur.

### Funkgeräte und CAT über OTG

| Funkgerät | USB-Kennung | Baud | CAT aktivieren |
| --- | --- | --- | --- |
| Quansheng UV-K5 mit BH Satellite | `0x36B7` | `38400` | Firmware v0.5.7: in SAT RX F+8 drücken (CAT remote); wirkt auf das VFO und kehrt zu deiner Frequenz zurück. Alte Firmware: SAT RX und Taste 8. |
| Yaesu FTX-1 | `0x10C4:0xEA70` | `38400` | Enhanced-COM-Port (CAT-1) mit gleicher CAT-1 RATE am Gerät; MAIN-Firmware 1.08 oder neuer. |
| (tr)uSDX | `0x1A86:0x7523` | `115200` | Firmware 2.00t oder neuer; bei älterer probiert die App `38400`. |
| QRP Labs QMX+ | `0x0483:0xA34C` | `38400` | Virtueller USB-COM-Port; die Geschwindigkeit spielt keine Rolle. Keine Antenne: nicht damit senden. |

Die übrigen Funkgeräte im Multi-Radio-CAT-Menü (FT-817/818, FT-857/897, IC-705, QDX) stehen in den Tutorials. Ein Gerät, das nicht antwortet, wird nicht erzwungen: Kabel, Port und Baudrate prüfen.

#### Multi-Radio-CAT per Bluetooth

Unter **Verbindung** wählst du USB oder Bluetooth, und die App merkt es sich. Klassisches Bluetooth (serieller SPP-Anschluss) ist für IC-705 und TH-D75 mit eigenem Bluetooth gedacht sowie für FT-817/818/857/897 mit einem seriellen Bluetooth-Adapter.

- Kopple zuerst das Gerät oder den Adapter in den Telefoneinstellungen: Die App zeigt nur bereits gekoppelte Geräte. Ab Android 12 fragt sie nach der Berechtigung für Geräte in der Nähe.
- Die Geschwindigkeit des Adapters wird am Adapter selbst eingestellt und muss zur CAT-Geschwindigkeit des Funkgeräts passen.
- **Verbindung abbrechen** beendet einen zu langen Versuch.
- Geht die Verbindung verloren, verhält sich die App wie beim Abziehen des USB-Kabels: Sie beendet die Nachführung, schließt die Verbindung und meldet es. Zum Fortsetzen auf **Verbinden** tippen.
- **Per Bluetooth sendet die App nicht**: weder PTT-Test noch SSTV. Bräche die Verbindung beim Senden ab, käme der Befehl zum Loslassen der PTT nicht am Gerät an. Nutze die PTT am Gerät oder verbinde per USB.

Nicht mit echten Bluetooth-Geräten oder -Adaptern geprüft.

### Module: Zweck und Schritte

| Modul | Zweck | Schritte |
| --- | --- | --- |
| Logbuch | General-, POTA- und SOTA-Kontakte mit ADIF und JSON erfassen. | Logbuch anlegen, Kontakte hinzufügen, suchen, ADIF mit Vorschau importieren oder exportieren. |
| ARDF | Fuchsjagd-Sitzungen mit GPS, Fuchs-Timer, Pegel live, Triangulation und Strecke. | Sitzung starten, Timer synchronisieren, Beobachtungen und Peilungen notieren, Statistik prüfen und exportieren. |
| Morse | Text zu Morse und experimentelles WAV-Audio. | Punkte und Striche eingeben oder ein WAV importieren und das Ergebnis prüfen. |
| SSTV | SSTV-Bilder aus einer Datei, per Mikrofon oder CAT. | Empfangen oder importieren (der Modus wird erkannt oder festgelegt) und das Bild speichern oder teilen; für TX dein Rufzeichen und eine Kunstlast verwenden. |
| Quansheng-CAT | Fernabstimmung des Empfangs der UV-K5. | Per OTG verbinden, Gerät wählen, CAT am Gerät aktivieren (Tabelle), abstimmen und am Ende STOP drücken. |
| Multi-Radio-CAT | Steuerung von FTX-1, (tr)uSDX, QMX+ und anderen Geräten. | Modell, USB oder Bluetooth und Baudrate wählen, verbinden, Frequenz und Modus lesen oder ändern; PTT nur per USB mit bestätigter Kunstlast und nie mit der QMX+. |
| Digitale Modi | FT8, FT4 und FT2 mit eigenem Decoder (OSD und A-priori-Dekodierung). | Modus und Band wählen, USB-Audio oder ein WAV hören und die Dekodierungen prüfen. |
| Live-Empfänger | Morse und SSTV mit dem Mikrofon. | Berechtigung erteilen, aufnehmen und dekodieren; auf den Pegel achten. |
| Satelliten | SGP4-Überflüge für 1 bis 240 Stunden, Doppler und Karte. | TLEs aktualisieren, Position festlegen, bei Bedarf nach Betriebsart filtern, Überflug wählen und dem Doppler folgen. |
| Quansheng-Kanaleditor | Kanäle der UV-K5 (F4HWN v6, v7 und v8) lesen, bearbeiten, hinzufügen, kopieren und löschen, mit Vorlagen, CSV und ZIP-Sicherungen. | Vollständige Sicherung anlegen, lesen, bearbeiten, schreiben und das Zurücklesen prüfen. |
| DM-32UV-Kanäle | Vollständige Sicherung und Bearbeitung der Kanäle des DM-32UV mit BricoHams-Firmware (RadioFoundry). | Kabel wählen, vollständige Sicherung erstellen, Kanal suchen, bearbeiten, schreiben und die Rücklesung prüfen. |
| RT-950 Pro per Bluetooth | Vollständige Sicherung, einzelne Kanäle, CSV, Zonen und APRS des RT-950 Pro. | Vollständige Sicherung lesen, Zone wählen, einen Kanal bearbeiten oder eine CSV in freie Plätze importieren und bestätigen; die App liest das Geschriebene zurück. Die Sicherung lässt sich als ZIP speichern und zurückholen. |
| Ferrite Link | Kanäle, Kontakte, Uhr und APRS eines RT-950 mit Ferrite-Firmware per Bluetooth LE. Zeigt den Akku des Funkgeräts in Prozent und Volt. | Funkgerät suchen drücken, verbinden, PIN eingeben und den Status ansehen: Der Akkustand wird jede Minute aktualisiert und warnt, wenn er niedrig ist. |
| OpenGD77 | Bildschirm und UTC-Uhr eines OpenGD77-Geräts. | Verbinden, Gerät wählen und Bildschirm, Uhr oder Ping nutzen. |
| Diagnose und Bridge | Funkgeräte und Module ohne Senden testen. | Suchen drücken und dann Testen oder Alles testen. |
| Updates | App aktualisieren (nur GitHub-Build). | Prüfen, ansehen und die Installation bestätigen. |

Die TLEs kommen von CelesTrak und bei Ausfall von SatNOGS und danach AMSAT; du kannst sie auch offline importieren.

### Diagnose und Bridge

Öffne auf der Startseite USB-Bridge / Diagnose. Sie erkennt per OTG angeschlossene Funkgeräte (Quansheng, FTX-1, (tr)uSDX und QMX+) und prüft USB öffnen, Identifizieren, Frequenz lesen, eine Test-Empfangsfrequenz setzen, zurücklesen und das Original wiederherstellen. Sie sendet nicht und schreibt keine Speicher.

- USB-Geräte suchen drücken und dann Testen bei einem Gerät, oder **Alles testen** für alle Geräte und Module.
- Bei der Quansheng liest der Modultest Verbindung, Kanäle, Kalibrierung, Slots, Presets, ARDF und Überflüge; das Gerät muss in SAT RX mit aktiviertem CAT sein.
- Bericht am Ende teilen oder speichern.
- Die TCP-Bridge ist optional: Sie leitet das CAT des gewählten Geräts ohne Authentifizierung über das lokale Netz an einen PC weiter. Nur in einem vertrauenswürdigen Netz aktivieren und danach ausschalten; sie funktioniert nur bei geöffnetem Bildschirm.

### GPS-Standort

In Satelliten fragt Telefonposition abrufen die Standortberechtigung ab, genau oder ungefähr. Es sucht bis zu 180 s mit GPS, Netz und Fused, zeigt gesehene und genutzte Satelliten und verfeinert die Genauigkeit, bevor du prüfst und speicherst. Mit ungefährer Berechtigung beträgt die Genauigkeit mehrere km, genug für Überflüge. Kommt keine Position, geh ins Freie, prüfe die Standorteinstellung, nutze die zuletzt gespeicherte Position oder gib die Koordinaten ein. Die Position bleibt auf dem Handy.

### GrapheneOS

Die App nutzt keine Google-Dienste und enthält keinen nativen Code, sie braucht also kein Google Play. Geprüft in einem Android-16-Emulator ohne Google-Dienste, mit abgeschalteten Sensoren und ohne JIT in der Webansicht; noch nicht auf einem Pixel mit GrapheneOS ausprobiert.

- **USB:** GrapheneOS sperrt neue USB-Verbindungen standardmäßig, solange das Telefon gesperrt ist. Erst entsperren, dann das Kabel anschließen. Die Einstellung liegt unter Einstellungen > Sicherheit > Exploit-Schutz > USB-C-Anschluss.
- **Sensoren:** Ohne die Sensoren-Berechtigung liefert der Kompass keine Daten; Zielen, Rotor und ARDF können das Telefon dann nicht ausrichten.
- **Netzwerk:** Ohne die Netzwerk-Berechtigung funktionieren Fernstation, TLE-Abruf und Updates nicht. CAT, Kanäle und SSTV funktionieren weiter.
- **Standort:** Standardmäßig gibt es nur GPS, die erste Position kann länger dauern. Der Locator lässt sich auch eintippen.
- **Dateien:** Die App nutzt die Systemauswahl und fragt keine Speicherberechtigung ab.

### Updates (OTA)

Nur im GitHub-Build; der F-Droid-Build hat keinen Updater. Start und Updates sucht manuell oder täglich nach neuen Versionen, standardmäßig in ungemessenen Netzen. Vor dem Android-Installer werden Manifest-Signatur, SHA-256, Größe, Paket und Zertifikat geprüft; Android fragt immer nach deiner Bestätigung, es gibt keine stillen Installationen. Nach dem Update zeigt die App die Neuigkeiten und warnt auch, wenn sich die Firmware eines verbundenen Geräts ändert.

## Kompilierung

Voraussetzungen: JDK 17, Android SDK 35, Build Tools 35.0.0 und Zugriff auf
die offiziellen Abhängigkeits-Repositories beim ersten Build. SDK, JDK,
Zertifikate und Debug-Schlüssel sind nicht im Repository enthalten.

```powershell
$env:JAVA_HOME = 'C:\ruta\jdk-17'
$env:ANDROID_HOME = 'C:\ruta\android-sdk'
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
```

Der Wrapper verwendet Gradle 9.9.4 mit festgelegtem offiziellem SHA-256. AGP
9.5.3 und Kotlin 2.5.0 sind festgelegt. Die App verwendet Android-Views und
SQLite der Plattform, ohne Compose, Room oder Backend: Dadurch sinken die
Laufzeitabhängigkeiten und realer Speicher sowie Berechtigungen lassen sich
zuerst prüfen. Die Laufzeitbibliotheken sind usb-serial-for-android 3.9.0 und
seine AndroidX-Annotationen, Rhino 1.7.15 sowie satellite.js 6.0.1 als
integriertes Asset. JUnit, Robolectric und AndroidX Test
werden nur für Tests verwendet.
Ihre Lizenzen ersetzen nicht die Lizenzen von Android, Gradle oder dem Projekt.

Ausgaben:

- `android/app/build/outputs/apk/debug/app-debug.apk`.
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- Berichte in `android/app/build/reports/`.

Um unter Windows ein geprüftes Paket mit denselben Voraussetzungen zu liefern:

```powershell
.\scripts\build-android.ps1 -OutputDirectory 'C:\ruta\entregas\Android-0.9.0-beta'
```

Das Zielverzeichnis muss neu sein. Das Skript führt Tests/lint aus, prüft die
APK-Signaturen und enthält App, instrumentierte APK, Anleitung, Lizenzen,
`build-info.json` und `SHA256SUMS`. Das Manifest weist Revision, Dirty-Status,
Quellen anhand ihrer Hashes, Fähigkeiten und nicht verfügbare Funktionen aus.
Es deklariert immer Debug-Signatur und ausstehenden physischen Test; ein Build
wird dadurch nicht zu einer stabilen Version.

Mit verbundenem, per ADB autorisiertem Testtelefon/-emulator:

```powershell
.\android\gradlew.bat -p android :app:connectedDebugAndroidTest
```

Verwende ein Testgerät. Jeder instrumentierte Persistenztest leitet
`bricohams.db` auf eine private Datenbank `instrumentation-<UUID>.db` um;
er öffnet oder löscht nicht das echte Logbuch und entfernt nur seine eigene
Datenbank. Die Test-APK ist nicht für den normalen Gebrauch bestimmt.

## Durchgeführte und ausstehende Validierung

Die ursprüngliche historische Validierung umfasste 84 Host-Tests; die folgende
Übersicht über hundert Tests gehört zur Upstream-Basis 0.8.0 und bestätigt nicht,
dass diese Integration und ihre neuen Tests mit Java 8 ausgeführt wurden.

Hundert Host-Tests: sieben zu Modellen/ADIF, vier zum ADIF-Import, drei zu Audio,
zwölf zu Speicherung/UI, acht zum CAT-Protokoll, zwei zum CAT-Bildschirm, fünf
zum Kanalcodec, fünf zu Quansheng-Speicher/Sicherung/Schreiben und acht zu
simuliertem USB CDC/seriell, vier zum Robot36-Kern (einschließlich Hin- und
Rückweg des Codierers), zwei zum SSTV-Bildschirm, vier zum SSTV-Senden per PTT CAT
mit simuliertem Funkgerät, vier zu SGP4/TLE und gemeinsamer Engine, vier zum
Tracking, zwei zum Satellitenbildschirm, drei zu Liste und Radar der Überflüge,
zwei zu Download und Katalog, zwei zur Karte, zwei zur Überflugaufnahme,
fünf zur PCM-Aufnahme, sechs zum Mikrofonbildschirm und sechs zu ARDF-Statistiken.
Geprüft werden SQLite nach Schließen/erneutem Öffnen, Aktualisierung/Löschen,
JSON-Export, fehlende/gültige Koordinaten, Bildschirmstart, Speichern und
Wiederherstellen der Aktivität, UTC-Sortierung mit Sekundenbruchteilen sowie
idempotente JSON-Wiederherstellung mit Rollback bei Konflikten/ungültigen
Daten. Synthetisches Audio wird bei 8/16/44.1/48 kHz und 5/15/30/45 ppm
einschließlich Stille und falschem Ton geprüft. Dies sind keine Fehlermessungen
mit realen Aufnahmen.
ARDF prüft 222.39016 m beim Überqueren der Datumsgrenze am Äquator
(Toleranz 0.01 m), UTC-Sortierung, getrennte Mittelwerte je Peiler, isolierte
Sitzungen nach Schließen/erneutem Öffnen von SQLite und Anzeige des Verlaufs.
Lücken, Genauigkeit, alte/zukünftige/wiederholte Fixes, gleichzeitige Einträge
und doppelte IDs werden getestet. Es sind keine GPS-Feldmessungen.
Die Aufnahme prüft exakt 2880000 Samples für die 60-s-Grenze, manuelles
Stoppen ohne Auffüllen, Abbruch vor dem Öffnen und während blockierendem Lesen,
explizite Fehler und Freigabe. Der Bildschirm prüft die Berechtigung ohne
Autostart, Decodierung bekannten Morse und Robot36 320x240 aus simulierter
Eingabe, Wiederherstellung nach Fehler, Timer und Abbruch beim Verlassen ohne
Fortsetzung. Dies sind keine AudioRecord-Tests auf realer Hardware.

CAT prüft CRC anhand eines bekannten Vektors, Frames aller Längen, CRC `FFFF`
von Upstream-Antworten, Identifikation, Rauschen/Timeout, Sequenz und Wrap,
Bänder, Abbruch von SET und den Unterschied zwischen eingereiht und angewendet.
CDC prüft Berechtigungen, eindeutige Auswahl, Konfiguration, Teilschreibvorgänge,
Lesen eines Pakets über mehrere Aufrufe, Fehler und Schließen. Die seriellen
Adapter prüfen Treiberauswahl anhand VID/PID, Ablehnung von Mehrport-/unbekannten
Geräten, Parameter 38400 8N1, teilweises Lesen, Fehlerweitergabe ohne
wiederholtes SET und Schließen bei Konfigurationsfehler. Der integrierte Test
führt mit einem simulierten Gerät durch Bildschirm, Identifikation, SET RX und
STOP vor dem Schließen beim Ausblenden der Aktivität.
Kanäle: Lesen von Tönen, Leistung und Flags; Bearbeitung, die nur Kanalbytes
ändert; Hin- und Rückweg aller 50 CTCSS und 104 DCS; Ablehnungen ohne Änderung
der Kopie. Ein simuliertes F4HWN-Funkgerät prüft vollständige Sicherung (CRC
des Funkgeräts, Main, Kalibrierung), SHA-256 auf Datenträger, Web-Schreibfolge,
erneutes Lesen und Sperren bei Einstellungen, geändertem Funkgerät, v6.0, CRC
und abgelehntem Block. Das spätere Audit ergänzt Prüfungen der 512 CRC-Sektoren,
fehlerhafte Antwortmetadaten, physisches Lesen ohne Identifikation oder mit
Bereichen, die einen Integer überlaufen lassen, sowie Abbruch von Sicherung/
Schreibvorgang.
Die Editor-Sitzung ist an Vordergrund und Generation gebunden: Verlassen,
Trennen oder Ungültigmachen verhindert den nächsten USB-Austausch und verwirft
alte Aufgaben, die noch nicht begonnen haben. Ein bereits gesendeter Befehl
kann angewendet worden sein; Abbruch führt keinen Rollback aus und macht einen
Schreibvorgang nicht atomar. Bewahre die Sicherung auf und wiederhole vor dem
nächsten Schreiben Identifikation, Lesen und Prüfung. Bildschirmtests prüfen
Fehler ohne USB und Löschen der Bearbeitungskopien beim Verlassen, ohne
automatische Wiederaufnahme. Nach einem Fehler wird der Transport geschlossen
und eine neue Verbindung ist nötig; erneutes Tippen auf Sicherung genügt nicht.
Aktuelle Ergebnisse, getrennt von veröffentlichtem main und physischen Tests,
stehen in der [Validierungsmatrix](VALIDACION-INTEGRAL-V3-ANDROID.md).
ADIF prüft Roundtrip, Bezeichnungen in Kommentaren, optionalen Header, Zeiten
in Minuten, nicht übernommene Felder, abgeschnittene/ungültige Datensätze und
ASCII. SQLite prüft Duplikate und Rollback mit einem eingespeisten echten
Einfügefehler, die Migration einer Datenbank der Version 1 mit vorheriger
Sicherung, eine fehlgeschlagene Migration, die Version 1 unverändert lässt, nach
Logbuch getrennte Kontakte, Fremdschlüssel und JSON-Sicherungen der Versionen 1
und 2. Bei den Logbüchern werden POTA/SOTA-Referenzen, BAND und die
Aktivierungsfelder in ADIF geprüft; bei der Schnelleingabe automatisches UTC, RST
je Modus, beibehaltene Frequenz, das Logbuch nach Rotation und die
Duplikatwarnung mit Nicht speichern und Trotzdem speichern. Die Duplikatregel
wird nach Rufzeichen, Band, Modus, UTC-Tag und Logbuch geprüft.
Die Oberfläche testet Suche nach Rotation und Vorschau mit Abbrechen/Bestätigen.
SSTV prüft Geometrie 320x240, zeitlichen Start, Graustufen bei 8/16/48 kHz
und RGB/CMY-Balken bei 8 kHz: maximaler Fehler von 12 Pegeln je Kanal an den
inneren Graupunkten und 15 an den geprüften Farbpunkten. Abweichender VIS,
falsche Parität, Stille, fehlende Zeilen und nicht unterstützte Abtastraten/
Dauern werden abgelehnt. Die Oberfläche exportiert ein PNG, das erneut geöffnet
und als 320x240 geprüft wird; nach einem Fehler wird kein Export angeboten.
Fehlerraten oder Qualität realer Aufnahmen wurden nicht gemessen.
SGP4 wird anhand eines festen Test-TLE mit dem Web verglichen: Epoche,
Azimut/Elevation (Toleranz 0.00001 Grad), Bereich (1 m), AOS/LOS (500 ms),
Maximum und Doppler in 10-Hz-Schritten. Prüfsumme, Alter, Bänder, Zeitfenster,
Erneuerung ohne Frequenzänderung, Abbruch, unregelmäßige Uhr, verspätete/
ausstehende Antwort und USB-Fehler werden geprüft. Der kombinierte Test
wendet den berechneten Doppler auf ein simuliertes CAT-Funkgerät an und stellt
mit STOP die Nennfrequenz wieder her.
Das Radar prüft die Polarprojektion (Norden, Osten, Zenit und unter dem Horizont),
die Interpolation des Azimuts beim Überqueren von Norden, die abgetastete Bahn
gegen SGP4 (0.5 Grad zwischen den Punkten) und die Countdowns der Karten.
Die gemeinsame Engine prüft zwei Beobachter im selben Rhino-Kontext, den
Subsatellitenpunkt (Höhe und Breite der ISS) und dass die Überflüge nach dem
adaptiven Schritt weiter mit der Website übereinstimmen. Beim Download werden das
Kürzen der CelesTrak-Namen, das Filtern von SatNOGS (lebend, aktiv, im Band,
NORAD des Katalogs), defektes JSON, nur HTTPS sowie Hin- und Rückweg der privaten
Dateien geprüft. Die Karte prüft Projektion, Abdeckung der ISS (20.4 Grad Bogen
bei 420 km), Schnitt am Antimeridian und die enthaltene Küstenlinie.
Die Aufnahme nutzt eine simulierte PCM-Quelle: Sie stoppt bei LOS, reduziert 3:1,
hinterlässt einen gültigen WAV-Header und findet ein Robot36-Bild, das bei 50 s in
eine Aufnahme von 125 s eingefügt wurde; auch die Fenster und eine fremde WAV
werden geprüft.
Die Oberfläche lädt einen simulierten Katalog, berechnet Überflüge, öffnet das
Detail mit Radar und SatNOGS-Downlinks, übergibt den Plan an CAT, lehnt einen
Downlink außerhalb des Bands ab, zeigt die Karte, filtert und wählt Satelliten ab,
validiert den Beobachter und löscht eine Aufnahme und ihre PNG nach Bestätigung.
CAT weist einen abgelaufenen Überflug ohne SET ab und schließt USB. In den Tests
wurde weder von den echten Servern geladen noch die Aufnahme mit einem echten
AudioRecord geprüft.

Die APK und die instrumentierte APK werden kompiliert. Lint wird ohne Fehler
abgeschlossen; Warnungen zu neueren Versionen von Testabhängigkeiten, zur Form
des Originalsymbols, zur Typografie, zu Pluralformen und zu Wörtern ohne
Akzent bleiben bestehen. Sie werden weder
unterdrückt noch als Funktionsfehler eingestuft.

Bei dieser Validierung war kein Android-Telefon verbunden und kein Emulator
wurde ausgeführt. Die instrumentierten Tests sind kompiliert, **nicht ausgeführt**.
Installation, Bedienbarkeit und Berechtigungen auf dem Telefon, echtes GPS,
reale Audioverbindungen und alle als nicht implementiert markierten Funktionen
bleiben ausstehend.