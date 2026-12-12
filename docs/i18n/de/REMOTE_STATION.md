# Integrierte Remote-Station

Die ursprüngliche Entwicklung BricoHam Remote Station wird als
`remote-station/` in **Bricohams Radio Workspace / RadiCodex** übernommen.
Der eigene Code, seine Tests, Dokumente und mobilen Projekte bleiben vollständig erhalten,
ohne Caches, lokale SDKs, Geheimnisse oder Build-Binärdateien.
Die Root-Lizenz GPL-3.0-or-later und die MIT-Hinweise der Komponente bleiben bestehen;
die Lizenzen von Abhängigkeiten und Drittanbieter-Ressourcen werden nicht geändert.

## Wann welche Remote-Implementierung verwenden

Das Projekt enthält zwei unabhängige Remote-Stationen:

| Name in der Oberfläche | Code | Verwenden, wenn |
| --- | --- | --- |
| **Remote-Station (Python-Host/Agent)** | `remote-station/`, `station.html` | Du einen koordinierenden HTTPS-Host, Python-Headless-Agenten und Web-/Android-/iOS-Clients brauchst. Der Android-Client verbindet sich nur. |
| **Remote shack (rigctld, Desktop)** | `remote-agent.cjs`, `remote-station.cjs`, `remote-relay.cjs`, `remoto.html` (README: «Remote shack») | Du ein Funkgerät über Hamlib `rigctld` aus der Desktop-App/vom Raspberry Pi steuern willst, mit eigenem Relay, Opus-Audio und FTX-1-Tuner. |

Sie teilen weder Ports noch Konfiguration (die zweite verwendet `~/.radicodex/`). Die
Funkgerätekataloge und die CAT-Analyse des FTX-1 sind absichtlich doppelt vorhanden: Sie wurden
nicht vereinheitlicht, weil die Formate voneinander abweichen. Die TX-Schutzfunktionen (TX
standardmäßig deaktiviert, Schutz vor hohem SWR, Zeitlimits für
ATAS/Abstimmung, Notstopp und PTT-Wächter) bleiben in beiden erhalten.

## Integration und Grenzen

- Die Webnavigation verlinkt **Remote-Station (Python-Host/Agent)** nur einmal.
  Sie bereitet eine validierte HTTPS-URL vor
  und öffnet den vom Host ausgelieferten Client; sie erfasst oder sendet keine Tokens. Der Eintrag
  **Remote shack (rigctld, Desktop)** erscheint nur auf dem Desktop.
- RadiCodex Android enthält einen internen HTTPS-Bildschirm: ohne native
  JavaScript-Brücken, Dateizugriff oder gemischte Inhalte. Er fixiert den ausgewählten Ursprung,
  weist ungültige Zertifikate zurück und fragt ausschließlich nach der Berechtigung für das Mikrofon.
  Beim Wechsel in den Hintergrund zerstört er die Seite/Sitzung, ohne automatische Wiederverbindung.
- Der dedizierte Android-Client und das iPhone/iPad-Projekt verbleiben in
  `remote-station/apps/web-console/`, mit offizieller BricoHams-Marke, -Farben, -Typografie und
  -Ressourcen. iOS erfordert einen Mac/Xcode zum Kompilieren und Signieren.
- Der koordinierende Host und die Headless-Agenten werden getrennt ausgeführt.
  Der [unabhängige Android-USB-Agent](../../../remote-station/docs/agente-android-usb.md)
  hat ein eigenes APK, eine ausgehende WSS-Verbindung und schreibgeschütztes FTX-1-CAT, mit
  expliziter Auswahl und Diagnose ES/EN/FR/PT. Seine physische OTG-Abnahme,
  Audio, PTT, CW, Digitalbetriebsarten und Zubehör stehen weiterhin aus; er wird nicht mit
  dem Client verwechselt, und diese Funktionen werden nicht als implementiert dargestellt.
  Der lokale Node-Firmware-Server **wird nicht im Internet veröffentlicht** und
  nicht zu einem Remote-Proxy gemacht. Kopien/Codeplugs oder Anbieter werden nicht offengelegt.
- Die bestehenden USB-Konnektoren, Speicher-, Firmware- und nativen Funktionen werden nicht
  geändert. Die CAT-Profile der Station sind unabhängig und Opt-in.
- Protokollbezeichner, `BRICOHAM_*`-Variablen, Python-Pakete
  und Application-IDs bleiben erhalten, um bestehende Konfigurationen/Clients nicht zu brechen.
  Es werden die Aliase `bricohams-station-host` und `bricohams-station-agent` hinzugefügt.

## Kompilieren und ausführen

Im Root-Verzeichnis, Node 22 und Python 3.12 oder höher:

```powershell
npm ci
npm --prefix remote-station/apps/web-console ci
npm run build:station-branding
py -3.12 -m venv remote-station\.venv
remote-station\.venv\Scripts\python.exe -m pip install .\remote-station
npm run build:station
```

Die Host- und Agent-Pakete werden in `remote-station/dist/` erzeugt (lokaler Ordner, von git ignoriert: Die Artefakte sind nicht versioniert).
Unter POSIX verwende `python3` und `remote-station/.venv/bin/python`.
Der [Leitfaden für sicheres Deployment](../../../remote-station/docs/despliegue-seguro.md)
beschreibt TLS/CA/Hostname, optionales mTLS und nach Rolle/Verbindung getrennte Geheimnisse.
Die [mehrsprachige Hilfe](../../../remote-station/docs/help/README.md) ist
im HTTPS-Client und in den dedizierten Clients integriert.

Die Verbindungs-URL enthält keine Tokens, Pfade oder Parameter. Sie muss auf den
HTTPS-Host zeigen, der die kompilierte Konsole ausliefert, nicht auf den Port des Agenten.
Für RadiCodex WebView ist eine für Android vertrauenswürdige Zertifikatskette erforderlich;
ein TLS-Fehler wird nie übergangen. Der dedizierte Capacitor-Client erfordert
die im Host dokumentierten exakten Ursprünge.

## Validierung und HF-Sicherheit

CAT, Audio, PTT, Rotoren, Leistung und ATU behalten ihre Interlocks und dokumentierten Zustände.
PTT erfordert Opt-in und unabhängige Limits; der Verlust des Clients
aktiviert den Watchdog, garantiert aber keinen physischen Stopp. Prüfe RX am Funkgerät.
Es wird weder eine USB-/HF-/Mobil-Abnahme noch vollständige Kompatibilität erklärt, nur weil
ein Profil vorhanden ist. Aktives Remote-CW, aktives WSJT-X, nativer FTX-1-Scope und der
Android-Headless-OTG-Agent stehen weiterhin aus; sie werden nicht als reale Funktionen simuliert.
## Stationszubehör

Die Ebene für [Stationszubehör](../../../remote-station/docs/accesorios-estacion.md) überwacht
externe Tuner und Endstufen im Node-Shack und im Python-Agenten
(`GET/POST /api/v1/accessories`). Die Endstufe startet in STANDBY und kehrt bei
Trennung, hohem SWR, Fehler, verlorener Lease, Bandwechsel oder Notstopp nach STANDBY zurück.
Die Abstimmung startet nur auf ausdrückliche Anforderung, mit höchstens 10 W und zeitlich begrenzt.
Geräte ohne Protokollquelle (zum Beispiel PGXL) erscheinen als `pendiente de fuente`.

## Diagnose

Alle Komponenten verfügen über ein minimiertes technisches Protokoll und Optionen zum Senden
mit Einwilligung. Siehe [Diagnose und Datenschutz](DIAGNOSTICS.md) für den
geschlossenen Vertrag, den HTTPS-Empfänger, Rollen, Aufbewahrung und Unterschiede zwischen den Clients.

### Gemeinsame native Android-Bibliothek

`android/station-core` enthält das minimierte Protokoll und den HTTPS-Validator, die zuvor
an RadiCodex gekoppelt waren. Es bewahrt das öffentliche Kotlin-Paket, um bestehende Aufrufe
und Bildschirme nicht zu verändern; es erhält Komponente/Version explizit, validiert beide
gegen den Vertrag und weist Identitätsänderungen innerhalb derselben Anwendung zurück.
Gespeicherte Berichte einer anderen Komponente oder Version werden nicht als eigene neu umhüllt.
Der generierte Vertrag wird als Asset der Bibliothek in jedes verbrauchende APK übernommen.
Das Senden bleibt standardmäßig deaktiviert, und die Zugangsdaten verbleiben nur im Speicher.
Es ist noch kein ausführbarer Android-OTG-Agent: USB, Dienst und Verbindung zum Host
stehen weiterhin aus. Das RadiCodex-APK behält seine Identität und seinen bestehenden HTTPS-Client.
Die Tests der Bibliothek und der Verbindung/Diagnose von RadiCodex bestehen, ebenso beide
Lints und der APK-Build. Verifiziert werden die 53 generierten Ressourcen, die Debug-Signatur v2 und der JSON-Vertrag
im aktualisierten APK. Die auf diese Extraktion beschränkte Sicherheitsprüfung
findet keine bestätigten Schwachstellen; sie zertifiziert nicht das gesamte Produkt.

## Upstream-Quellen und erste USB-Prüfung des FTX-1

Es wurden öffentliche GitLab-Quellen und Links zu gepflegtem Hamlib geprüft, ohne Zugriff
auf privates/kostenpflichtiges Patreon und ohne heruntergeladenen Code auszuführen. Patreon lieferte keinen
überprüfbaren Inhalt; die GitLab-Suche ist eingegrenzt, kein vollständiges Inventar.
Die [Yaesu-Bugs](../../../remote-station/docs/hardware/yaesu-cat.md),
[Xiegu-Risiken](../../../remote-station/docs/hardware/xiegu-candidates.md) und
[OpenGD77-Einschränkungen](../../../remote-station/docs/hardware/opengd77-usb.md)
dokumentieren Belege, Lizenzen, Kandidaten und Grenzen, ohne Code/Tabellen zu kopieren.
Der FTX-1 verlangt nun ID0840 vor und nach Änderungen von Frequenz/Betriebsart/Leistung;
ein falsches Modell oder eine verlorene Identität verhindern die Bestätigung der Einstellung, ohne Wiederholung.
Es bestehen **230 Python-Tests**, Ruff und die Verifikation der 53 generierten Ressourcen.

Die [reale USB-Prüfung](../../../remote-station/docs/hardware/ftx1-spa1.md) löste
den fehlenden Treiber mit einem offiziellen signierten Paket und verifizierte 15 Abfragen über die
Enhanced-Schnittstelle mit 38400/8N1, ohne Setter und ohne TX. IF liefert P10=3, das in
2508-C nicht dokumentiert ist: Es wird zurückgewiesen, und PTT bleibt gesperrt, wenn kein sicherer
Zustand geprüft werden kann. Es wird weder RF-, Audio-, Wiederverbindungs-, Firmware-Abnahme noch ein vollständiges Produkt erklärt.
Aktualisiertes Wheel und ZIPAPP wurden außerhalb des Quellbaums verifiziert: Sie weisen eine
ID eines anderen Modells ohne Setter zurück und lesen ID0840 am realen USB-Gerät. Das gemeinsame
Bundle bleibt in Wheel und dediziertem APK identisch; die vier SHA256-Werte stimmen überein.
Die auf die FTX-1-Identitätsprüfung beschränkte Sicherheitsprüfung fand keine
bestätigten Schwachstellen; sie ist keine globale Zertifizierung.

## Operativer Desktop

Der gemeinsame Web-/Android-/iPhone-/iPad-Client zeigt die Steuerelemente des Agenten
vor den Katalogen und Protokollreferenzen an. Die Links CAT/PTT/Rotor/Leistung/
Logbuch scrollen die Seite; sie senden keine Befehle und ändern keine Berechtigungen oder Sitzungen.
Die Karte des Koordinators autorisiert kein TX, und die Demonstration bleibt gekennzeichnet.
Die Komponenten behalten ihre Keys, Handler und Schließmechanismen.

Die [vergleichende UX-Studie](../../RADIO_UX_RESEARCH.md) dokumentiert öffentliche Quellen,
ursprüngliche Entscheidungen und Grenzen. Sie ist keine Kopie kommerzieller Produkte,
kein Nutzerranking und keine visuelle/Hardware-Abnahme. Die Hauptsteuerelemente
haben mindestens 44 px; Touch- und visuelle Prüfungen stehen noch aus.
Dieser Schritt schließt das Redesign aller nativen Bildschirme des Workspace nicht ab.
Das Portal gliedert Funkgerät/Agent, Host und Betrieb in drei Schritte, ohne Netzwerk und ohne
Speicherung von Zugangsdaten. In RadiCodex klappt sich die Konfiguration während
der Verbindung ein, ohne die WebView neu zu erstellen; Trennen und Status bleiben sichtbar.
Beim Trennen oder Wechsel in den Hintergrund kehrt die Konfiguration zurück, ohne Wiederverbindung.

## Verifikation dieser Integration

- Node-Ziel: **483 erfolgreiche Tests**, einschließlich Installer, Übersetzungen,
  Diagnoseverträgen, lokalem Ursprung und realer HTTPS-Zustellung.
- Python-Host/Agent: **212 erfolgreiche Tests** und Ruff ohne Fehler.
- Gemeinsamer Client: **61 erfolgreiche Tests**, Lint und TypeScript/Vite-Build.
- RadiCodex: sechs gezielte Tests zu Verbindung/Diagnose, APK-Build und Lint.
- Dedizierter Android-Client: APK kompiliert und Lint; Android-/iOS-Projekte
  mit demselben kompilierten Client synchronisiert.
- Beide APKs sind **debug**, mit verifizierter APK-Signatur v2: keine Produktionssignatur.
- Außerhalb des Quellbaums installiertes Wheel: Diagnosemodul, CLI und verpackte Konsole
  verifiziert. Headless-ZIPAPP mit `--help` ausgeführt.
- Auf die Diagnose beschränkte Sicherheitsprüfung: keine bestätigten
  Schwachstellen. Sie ist keine Zertifizierung des übrigen Produkts.
- Visuelle Validierung mit dem integrierten Browser durch CDP-Timeout blockiert.
  Das Verhalten des Workspace-Panels wird durch DOM-Tests geprüft,
  ohne ihnen eine visuelle Prüfung zuzuschreiben.

Späteres CAT-Inkrement: FTX-1 übernimmt die Lesevorgänge KS/KP/KR/BI, abgeglichen mit
dem Primärhandbuch, ohne Keying und ohne Schreiben von Speichern. Bestanden: 23 gezielte
Python-Tests und zehn Client-Tests zu Verbindung, Navigation und neu generierten Profilen;
Ruff, Lint/Build und Verifikation der 53 generierten Ressourcen korrekt.
Wheel und ZIPAPP führen die verpackten Decoder aus; gemeinsames Bundle identisch
in Wheel, APK und Android-/iOS-Assets, per SHA256 geprüft.

Die Pakete befinden sich in `remote-station/dist/`: Unterverzeichnisse `agent/`
und `host/`, dazu die beiden Debug-APKs. `SHA256SUMS` erlaubt die Integritätsprüfung.
Die physische USB-/RF-Abnahme, Tests auf Mobilgeräten, iOS-Kompilierung/-Signierung
und ausdrücklich ausstehende Funktionen werden von diesen Ergebnissen nicht abgedeckt.

## Erweiterung Yaesu, OpenGD77 und neue Kandidaten

- Sieben Yaesu des Katalogs haben dokumentierte schreibgeschützte CW-Abfragen.
  FT-710, FT-991A, FTDX10, FTDX101D/MP und FTDX3000 enthalten Opt-in-Einstellungen für
  Frequenz, Betriebsart und Leistungssollwert je Modell. Korrekte ID, RX, nicht
  belegter Tuner, lokales Limit, Deduplizierung und Readback werden ohne Aktivierung von TX verifiziert.
  FTDX101MP erlaubt bis zu 200 W Sollwert; die anderen sechs erben dieses Limit nicht.
  FT-991A und FTDX3000 erfinden kein MD1: sekundäre Betriebsart null und Steuerung deaktiviert.
  [Handbücher, Seiten und Einschränkungen](../../../remote-station/docs/hardware/yaesu-cat.md).
- 13 experimentelle Profile zur
  [OpenGD77-USB-CPS-Identifikation](../../../remote-station/docs/hardware/opengd77-usb.md)
  werden in den Headless-Agenten und die gemeinsame Konsole integriert. Nur INFO, ohne Betreten/Verlassen von
  CPS, ohne Speicher zu schreiben, ohne zu senden und ohne RF-CAT abzuleiten. Unbekannte Firmware/Modelle
  werden zurückgewiesen; alte Builds ohne R9 werden nicht als kompatibel dargestellt.
  Die ursprüngliche lokale Programmierung/Anzeige des Workspace bleibt erhalten.
- [Untersuchte Xiegu und Lab599](../../../remote-station/docs/hardware/xiegu-candidates.md)
  werden als Kandidaten ohne Transport hinzugefügt: Adressen, Framing und ausstehende
  Antwortdetails werden nicht von Icom, Kenwood oder Hamlib erraten.
  Der Katalog enthält 68 Kandidaten, nicht 68 zertifizierte Funkgeräte.
- [FlexRadio SmartSDR](../../../remote-station/docs/FLEX-SMARTSDR-API.md): Client
  `smartsdr_protocol.py` / `smartsdr-core.cjs` (Discovery, TCP-4992-Sitzung,
  VITA-49-Messwerte, abgesichertes TX, standardmäßig aus). VITA-49-Panadapter und
  Wasserfall: Quelle ausstehend.
- Abschlussverifikation: **223 Python-Tests**, **66 des Clients** und **44 gezielte
  Node-Tests** erfolgreich; Ruff, Lint und Build korrekt. Ein vorübergehender Abbruch
  WinError 10053 eines Rotor-Tests wurde isoliert wiederholt, und die
  anschließende vollständige Suite bestand, ohne den Controller oder die HTTP-Limits zu ändern.
- Aktualisiertes ZIPAPP und Wheel wurden außerhalb des Quellbaums ausgeführt; die beiden Debug-
  APKs verifizieren die Signatur v2. SHA256SUMS stimmt mit den vier Paketen überein. Das aktuelle
  Bundle stimmt byteweise zwischen Wheel, dediziertem APK und Android-/iOS-Assets überein.
  RadiCodex behält sein APK: Es lädt die aktuelle Oberfläche vom HTTPS-Host
  und enthält keine neue CAT-Engine in der WebView.
- Die Veröffentlichung bleibt blockiert: HTTPS hat keine Zugangsdaten, und SSH weist die
  publickey-Authentifizierung zurück. Der offizielle Schlüssel von github.com wurde in einer
  isolierten Datei verifiziert, ohne SSH-Profile zu ändern oder die Host-Prüfung zu deaktivieren.

Diese Inkremente schließen weder aktives CW, aktives WSJT-X/CAT-Broker, unabhängigen Android-
USB-OTG-Agent, iOS-/Produktionssignierung noch plattformübergreifende physische Abnahme ab.

## Sprachen der operativen Steuerelemente

Frequenz/Betriebsart und Leistung/Tuner verwenden die ES/EN/FR/PT-Auswahl des gemeinsamen
Clients, einschließlich Fehlern und Sicherheitshinweisen. Ein Sprachwechsel bewahrt
Messwerte, bearbeitete Werte, Limits und Berechtigungen; er mountet keine Steuerelemente neu und sendet keine
CAT-Anfragen. Die verlinkten technischen Referenzen behalten ihre Originalsprache.

Verifikation: **72 Client-Tests**, Lint und TypeScript/Vite korrekt;
sechs neue Fälle prüfen Sprachwechsel mit SUB ohne Betriebsart und das 200-W-Limit
des FTDX101MP, ohne Einschränkungen zu verändern. Wheel außerhalb des Quellbaums neu installiert
und dediziertes APK neu kompiliert, mit verifiziertem Lint und Debug-Signatur v2.
Das Bundle stimmt per SHA256 in Wheel, APK und Android-/iOS-Assets überein; SHA256SUMS
wird für die beiden betroffenen Pakete aktualisiert. ZIPAPP und RadiCodex-APK ändern sich nicht.
Es wird weder iOS-Kompilierung noch physische Abnahme noch Produktionssignierung zugeschrieben.

## Begrenzte WSJT-X-Befehle

Der Agent und der Host enthalten ein authentifiziertes POST für Replay und Halt Tx,
ausschließlich mit lokalem `--enable-wsjtx-safe-commands`. Die gemeinsame Konsole
Web/Android/iPhone/iPad bietet beide Aktionen in ES/EN/FR/PT an. Es gibt keinen TX-Start,
kein Reply, keinen Free Text und kein Configure; der CAT-Broker und der vollständige Digitalbetrieb
stehen weiterhin aus. Siehe [Aktivierung und UDP-Limits](../../../remote-station/docs/agente-cat-wsjtx.md).

Die [Stationsgeräte](../../../remote-station/docs/dispositivos-estacion.md)
(Digital-Loggers- und Waveshare-Modbus-Relais, DCU-1/Rotor-EZ/RT-21-Rotoren)
werden mit Bestätigung geschaltet, schalten Funkgerät/PA nie während des Sendens
und erlauben jederzeit Stopp. Signalwege und Geräte ohne öffentliches Protokoll: "pendiente de fuente".

Der erste Loopback-Ursprung von Heartbeat/Status bleibt bis zum Neustart des
Agenten fixiert. Abweichender Ursprung, abgelaufene/geschlossene Instanz, nicht
zulässige Felder und wiederholte IDs werden zurückgewiesen; Replay hat ein Limit von einer Anfrage pro Sekunde.
Dies authentifiziert den WSJT-X-Prozess nicht. Die Zustellung deklariert stets
`sent_unconfirmed` und bestätigt keinen RF-Stopp; die UI verlangt nach einem Fehler
eine neue Abfrage, ohne Wiederholungen. Physische Schutzmaßnahmen beibehalten und RX prüfen.

Verifikation: **228 Python-Tests** und **74 des Clients** korrekt,
einschließlich POST über zwei validierte TLS-Verbindungen, CORS und Zurückweisung einer Antwort,
die einen RF-Stopp bestätigen will. Ruff, Lint, TypeScript/Vite und 53 generierte
Ressourcen korrekt. Ein Timeout der Workspace-Diagnose bei der
gleichzeitigen Ausführung wurde isoliert und danach in der vollständigen Suite mit zwei
Workern wiederholt; beide bestanden, ohne diesen Test oder seine Limits zu ändern.

Wheel und ZIPAPP außerhalb des Quellbaums ausgeführt; dediziertes APK mit Build,
Lint und Debug-Signatur v2 korrekt. Bundle identisch in Wheel/APK/Android-/iOS-Assets
und SHA256SUMS aktualisiert. Auf dieses Inkrement und seine Authentifizierungs-/TLS-Helfer
beschränkte Sicherheitsprüfung: keine bestätigten Schwachstellen.
Sie zertifiziert weder das gesamte Produkt noch WSJT-X im realen Betrieb noch Hardware.

## Menüeinstellungen aus der Ferne

Das gemeinsame Modell (`radio-settings.cjs`, `data/radio-settings-catalog.json`) listet pro Funkgerät
jede Einstellung mit ID, Typ, Bereich, Lese-/Schreibbefehl und Quelle. Der Node-Agent stellt
`GET /api/settings`, `GET /api/settings/value?id=` und `POST /api/settings` bereit; nur das FTX-1 hat
eine belegte EX-Menükarte (`ftx1-menu.js`). Jeder Schreibvorgang erfordert die Operator-Rolle, liest den aktuellen
Wert als Sicherung, prüft den Bereich, schreibt, liest zurück und vergleicht und stellt bei Abweichung die Sicherung wieder her.
Er wird während TX abgelehnt, nur ein Schreibvorgang gleichzeitig, ratenbegrenzt und protokolliert.
Kalibrierung, Reset, Region/TX-Grenzen, CAT-Geschwindigkeit/Stoppbits/Timeout und USB-Ports werden nie geschrieben.
Alles ohne Quelle erscheint als „pendiente de fuente“ und schreibgeschützt; reine Codeplug-Geräte
verweisen auf den Desktop-Editor. Niemals ohne angepasste Last oder Antenne senden.

Der Python-Agent (`remote-station/bricoham_station_agent/menu_settings.py`) stellt dasselbe Modell für das
FTX-1 über `POST /api/v1/radio-settings` bereit (`menu_list`, `menu_read`, `menu_write`); Schreiben erfordert
`menu_write_enabled: true` in `--radio-settings-config` (standardmäßig aus) und das React-Panel zeigt es an.
Einträge „MAX POWER“, REGION/TX-GRENZEN, KALIBRIERUNG, Reset, CAT, USB/TUN-LIN, AUTO POWER OFF und
TX-Timer sind schreibgeschützt; eine Antwort `?;` bedeutet „nicht verfügbar“, kein Wert. Die realen
Prüfstand-Antworten (`EX0104133;`, `EX030503100;`, `EX050109;` -> `?;`) sind Testfixtures.
IC-705: Die Android-App (Bildschirm Funkgerät, USB-CI-V, Schaltfläche „Radioeinstellungen (CI-V)“) liest und ändert die
`1A 05 <sub>`-Einstellungen des IC-705-CI-V-Handbuchs Rev. 6 (gedruckte S. 2 und 5-8; das Handbuch ist lokal und wird
nie versioniert) mit demselben sicheren Schreiben (`RigSettings.kt`, Tabelle gegen `data/radio-settings-catalog.json`
geprüft). TX-Timeout, PTT-Sperre, Tuner-PTT-Start, SEND-/Tastausgänge, maximale TX-Leistung, Bandgrenzen-Piepton,
Auto-Power-OFF, CI-V/USB-Verbindungseinträge und REF adjust sind nur lesbar; die zusammengesetzten Einträge 0001
und 0046 sind pendiente de fuente. Die Node- und Python-Agenten listen das IC-705-Modell nur lesbar, da dort keine
belegte rohe CI-V-Route existiert. Die Android-Webkonsolen nutzen den Einstellungen-Tab des Node-Agenten.
## Erweiterter Fernbetrieb

Der Node-Agent (`remote-agent.cjs` + `remote-ops.cjs`) ergänzt Gäste mit eigenem Token
und Berechtigungen pro Funkgerät (Bänder und Maximalleistung im Agenten erzwungen), ein TX-Protokoll mit
CSV-Export, Fern-Ausschalten nur mit Quelle (FTX-1 `PS0`, mit Bestätigung),
optionales öffentliches Mithören (standardmäßig aus), signierte Update-Hinweise
(keine Installation ohne Zustimmung) und eine installierbare PWA. Niemals ohne angepasste Last oder Antenne senden.

## Sprachen, ohne aktive Steuerelemente zu unterbrechen

PTT, Rotor, RX-Audio und das CAT/WSJT-X-Panel teilen sich ES/EN/FR/PT, einschließlich
Sicherheitshinweisen und lokalen Frame-Fehlern. Die Callbacks für Stopp und
Erneuerung behalten bei einem Sprachwechsel ihre Identität; durch diesen Wechsel wird weder die Lease neu gestartet,
noch START/MOVE/STOP gesendet, noch die Audiografik neu erstellt.
Die technischen Antworten des Agenten und externe Fehler behalten ihr Format/ihre Sprache.

**89 Client-Tests**, Lint und TypeScript/Vite korrekt. Die neuen Fälle
prüfen aktives PTT/Rotor mit Erneuerung und nachfolgendem Stopp, das Ausbleiben neuer
Befehle beim Sprachwechsel, die Erhaltung von AudioContext/Knoten/Anfrage,
übersetzbare Frame-Fehler ohne erneutes Öffnen des Audios und die erhaltene CAT-Auswahl.
Das vorbereitete TX-Mikrofon bewahrt beim Sprachwechsel ebenfalls Instanz und Sitzung;
Fokusverlust schließt es weiterhin und fordert RX an.
Die erste Prüfung erkannte eine verzögerte visuelle Übersetzung im Helper; Übersetzung
und Rendering wurden getrennt und der Callback stabilisiert, bevor die vollständige Suite validiert wurde.
Wheel außerhalb des Quellbaums neu installiert und dediziertes APK neu kompiliert, mit geprüftem Lint
und Debug-Signatur v2. Dasselbe Bundle erscheint in Wheel/APK/Android/iOS,
und SHA256SUMS stimmt mit den vier Paketen überein. ZIPAPP und RadiCodex-APK ändern sich nicht.
Es wird weder physische/mobile Abnahme noch iOS-Kompilierung/-Signierung zugeschrieben.

<!-- remote-parity:start -->
## Funktionsparität der Fernsteuerung je Funkgerät

Die Matrix `data/remote-feature-parity.json` führt jedes Funkgerät des Remote-Katalogs und jedes Android-Profil gegen die Basisfunktionen auf. Eine mit ✔ oder ◐ markierte Funktion nennt vorhandene Quelldateien; ✖ bedeutet „pendiente de fuente“ (keine Quelle) und die Konsolen zeigen sie deaktiviert mit Begründung. Die Software sendet nie ohne ausdrückliche Bedienhandlung, mit Zeitlimit, Notaus und Abschaltung bei hohem SWR; niemals ohne angepasste Last oder Antenne senden.

✔ verfügbar · ◐ teilweise · ✖ pendiente de fuente (keine Quelle) · – nicht zutreffend

| Funkgerät | Anbindung | Freq./Modus | VFO/Split | PTT | S-Meter | TX-Messwerte | Tune | RX-Audio | TX-Audio | Wasserfall | Rotor | Tuner/PA | Einstellungen |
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
| `android-kiss-tnc` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
<!-- remote-parity:end -->

## Normalisierte Messwerte und Abstimmprüfung

`remote-meters.cjs` + `data/remote-meter-model.json` sind das einzige Messwertmodell
(S, PO, SWR, ALC, COMP, ID, VDD) für den Node-Shack, die React-Konsole (`meterModel.ts`),
Android (`MeterModel.kt`) und Python (`ftx1_cat.py`). FTX-1-Skalen stammen aus dem CAT-Handbuch 2508-C
(RM/SM) und bg7nzl-ftx1ctl; es sind unkalibrierte Schätzungen. PO wird nur mit dem Feldkopf skaliert
(`PC1`); mit dem SPA-1 (`PC2`) bleibt es „pendiente de fuente“. Für die Temperatur gibt es keine Quelle.

Die Abstimmung (internes AC 20 s, ATAS 45 s) nutzt einen Zustandsautomaten: Bedienerwunsch, Bestätigung per Rücklesen,
zeitbegrenztes Warten, End-SWR und per Rücklesen geprüftes TX0. Das Ergebnis (Erfolg/Fehler/Zeitüberschreitung/nicht verifiziert) wird
in der Konsole angezeigt. Bei ATAS lautet das Ergebnis `unverified` (Grund `no-tune-evidence`, Text „Abstimmung nicht verifiziert“), wenn das Funkgerät nicht angezeigt hat, dass der Tuner arbeitete (`evidence(false)`), und das SWR nicht hoch ist; nie ein Erfolg. Wird TX0 nicht
durch Rücklesen bestätigt, wird das Ergebnis zum Fehler (`tx-stuck`). `bricoham_remote_station/tune_check.py` ist
der Python-Spiegel von `TuneCheck`; heute übt nur sein Test (`test_tune_check.py`) ihn aus. Sie wird abgelehnt, wenn die konfigurierte Leistung 10 W überschreitet (`TUNE_POWER_MAX_W`): der Bediener
muss sie senken; sie wird nie automatisch gesenkt. Auch Hamlib G TUNE ist zeitbegrenzt.
Niemals ohne angepasste Last oder angeschlossene Antenne senden.
Die Tests dieser Erweiterung wurden in dieser Umgebung nicht ausgeführt.

## TX-Sicherheit des Remote shack (Node)

Die Schicht ist in [ARCHITECTURE.md](ARCHITECTURE.md#remote-station-und-tx-sicherheit) und
[MAPA-TECNICO-PROYECTO.md](../../MAPA-TECNICO-PROYECTO.md#mapa-de-módulos-diagrama-de-dependencias) dokumentiert.
Die Software sendet nie von selbst; PTT off hat Vorrang vor jeder anderen Aktion.

- **TX standardmäßig aus** (`txEnabled`): Der Agent lehnt PTT, Abstimmung und CW ab (HTTP 403,
  `tx-disabled`), bevor er sie an das Funkgerät sendet. TX lässt sich nur am Stationsrechner einschalten, mit
  `"txEnabled": true` in `remote-agent.json` oder mit `--allow-tx`; kein Client kann das ändern. PTT auszuschalten ist
  immer erlaubt. Bei einer vorhandenen Installation bleibt TX aus, bis der Eigentümer sie einschaltet. PTT und VOX am
  Funkgerät selbst sind davon nicht betroffen. Der Python-Agent ist unabhängig und hat eigene Einstellungen.
- **Außerhalb des Bands** (`remote-txsafety.cjs`, `txRanges` in `~/.radicodex/remote-agent.json`, eine Liste von
  `{ startHz, endHz }`): Das belegte Spektrum (`occupiedSpan`, Bandbreite des Funkgeräts oder je nach
  Modus eine Standardbreite) muss innerhalb eines Bereichs liegen. Ohne konfigurierte Bereiche greift es nicht ein (`not-configured`). Unbekannte Frequenz oder unbekannter
  Modus lehnen ein neues Umschalten auf TX ab (HTTP 409, `tx-range-unknown`/`tx-out-of-band`); das Verlassen des
  Bands unterbricht eine Aussendung des Agenten. Beim Abstimmen wird der vom Funkgerät gemeldete Modus nicht bewertet.
  Der Python-Agent hat sein Gegenstück in `bricoham_station_agent/txsafety.py` (`tx_ranges`, von `ptt.py` genutzt).
- **Verwaistes TX**: `OrphanWatch` gibt eine Aussendung des Agenten ohne Lease-Inhaber nach zwei
  aufeinanderfolgenden Beobachtungen frei, zusätzlich zu Heartbeat (1 s) sowie TX- und Abstimmlimits.
- **VOX** (`remote-vox.js`): wird nur durch eine ausdrückliche Aktion in der Sitzung scharf, nutzt denselben
  PTT-, Heartbeat- und Lease-Pfad wie die Taste und wird bei Ablehnung, Abbruch, Verlust von Kontrolle oder Verbindung, Sperre oder
  verborgener Seite entschärft. Er wird nicht gespeichert. Schwelle und Verzögerung sind begrenzt (0,02-0,5 und 250-2000 ms).
- **Sprachprozessor** (`remote-speech-proc.js`, `txProcessing.ts` in der React-Konsole): standardmäßig
  aus, begrenzte Einstellungen und feste Obergrenze von −1 dBFS; Einstellungen werden nur als lokale Präferenz gespeichert.
- **Verstärker** (`station-amplifier-drivers.cjs`, Spiegel `amplifier_drivers.py`): KPA, Expert, ACOM und
  Gemini aus Quellen implementiert und nicht auf Hardware getestet. Sie senden nie und schalten das Gerät nie aus; jeder
  Wechsel auf STANDBY wird zurückgelesen und, falls unbestätigt, bleibt OPERATE gesperrt.
- **Schließen des Agenten**: `close()` wartet (Limit `stopStepMs * 5 + 500` ms) auf einen laufenden Stopp und wiederholt
  einmal die vollständige Stoppsequenz, bevor `rigctld` freigegeben wird.

Softwareschutz ersetzt keine physischen Verriegelungen. Prüfe RX immer am Funkgerät.

## Remote-Wasserfall des Empfangssignals

`spectrum-core.js` (Oberfläche des Node Remote Shack, damit auch die Android-WebView) und `spectrum.ts` (React-Webkonsole, damit auch der Android-Remote-Station-Client) berechnen eine FFT des RX-Audios, das bereits über den authentifizierten Kanal `/api/audio` oder `/api/v1/audio` ankommt; es wird kein zweiter Audio-Zuhörer geöffnet und es entsteht kein neuer Netzwerkverkehr. Sie zeichnen höchstens 25 Zeilen/s auf einem festen 640-px-Canvas, mit dB-Skala, Farbpalette, Pause und einstellbarem Bereich. Das native Scope des Funkgeräts wird nur genutzt, wo eine Quelle existiert: `drivers/icom_scope.py` und `SpectrumCore.createScopeAssembler` implementieren den Frame `27 00` nach `third_party/ftx1/rigplane-rigplane-core/docs/api/scope.md` (MIT, zitiert die CI-V-Handbücher von IC-705/7300/7610/9700), und `SerialCat.scope_stream` (Python-Agent) liest ihn live nur bei IC-705, IC-7300, IC-7300MK2, IC-7610, IC-905 und IC-9700 (die sechs mit `27 00`/`27 10`/`27 11` in den rigplane-Profilen; CI-V-Handbuch IC-705 S. 27-28; nur Hauptempfänger): Er aktiviert das Scope mit `27 10 01` und die Ausgabe mit `27 11 01`, setzt `27 00` mit höchstens 10 Frames/s und 30 s wieder zusammen und schaltet sie immer mit `27 11 00` ab (Befehle aus `commands/scope.py`, `scope_data_output`; nur Empfang, nie PTT) und liefert ihn über `GET /api/v1/cat/scope?seconds=&fps=` (NDJSON, authentifiziert). Der Node-Agent spricht mit rigctld, das keine unaufgeforderten Frames liefert: Dort bleibt „Quelle ausstehend“ und der Audio-Wasserfall wird genutzt. Ein Klick auf den Wasserfall stimmt nur in USB/LSB/PKTUSB/PKTLSB über den bestehenden Frequenzpfad ab (HF = Dial ± Ton); es gibt keinen neuen TX-Pfad. Nicht ohne Antenne oder angepasste Last senden.

| Funkgerät | Verbindung · Quelle | Natives Scope über CAT | Audio-Wasserfall | Klick zum Abstimmen |
| --- | --- | --- | --- | --- |
| Icom IC-705 | usb/lan/wifi · catalog + `icom_civ.py` + `Profile.kt` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7100 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7200 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7300 | usb · catalog + `icom_civ.py` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7300MK2 | usb · catalog + `icom_civ.py` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7410 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7600 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7610 | usb/lan · catalog + `icom_civ.py` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7700 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7760 | usb/lan · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7800 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7850 | usb/lan · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-7851 | usb/lan · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-905 | usb/lan/wifi · catalog + `icom_civ.py` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-9100 | usb · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-9700 | usb/lan · catalog + `icom_civ.py` | ok (Python-Agent); Node Quelle ausstehend | ok (mit Audio) | SSB |
| Icom IC-R8600 | usb/lan · catalog + `icom_civ.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-6400 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-6400M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-6600 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-6600M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-6700 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-8400 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-8400M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-8600 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio FLEX-8600M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio AURORA-510 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio AURORA-510M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio AURORA-520 | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| FlexRadio AURORA-520M | lan/wifi · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Kenwood TS-590S | usb · catalog + `kenwood_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Kenwood TS-590SG | usb · catalog + `kenwood_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Kenwood TS-890S | usb · catalog + `kenwood_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Kenwood TS-990S | usb · catalog + `kenwood_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-710 | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-991A | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX10 | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX101D | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX101MP | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX3000 | usb · catalog + `yaesu_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-891 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-991 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-450 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-450D | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-950 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FT-2000 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX1200 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX5000 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTDX9000 | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| Yaesu FTX-1 | usb · catalog + `ftx1_cat.py` + `Profile.kt` | Quelle ausstehend (`SS` sind Einstellungen, keine Samples) | ok (mit Audio) | SSB |
| Elecraft K3 | driver `elecraft_k3s_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Elecraft KX3 | driver `elecraft_k3s_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Elecraft KX2 | driver `elecraft_k3s_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Elecraft K3S | usb · catalog + `elecraft_k3s_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| Elecraft K4 | usb/lan/wifi · catalog + `elecraft_k4_cat.py` | Quelle ausstehend (dB/Bin über Ethernet, Protokoll nicht veröffentlicht) | ok (mit Audio) | SSB |
| QRP Labs QMX | usb · catalog + `qmx_cat.py` + `Profile.kt` | Quelle ausstehend | ok (mit Audio) | SSB |
| QRP Labs QMX+ | usb · catalog + `qmx_cat.py` | Quelle ausstehend | ok (mit Audio) | SSB |
| QRP Labs QCX | usb · catalog | Quelle ausstehend | ok (mit Audio) | SSB |
| QRP Labs QDX | usb · catalog + `Profile.kt` | Quelle ausstehend | ok (mit Audio) | SSB |
| (tr)uSDX | usb · catalog + `trusdx_cat.py` + `Profile.kt` | Quelle ausstehend | ok (mit Audio) | SSB |
| Hermes Lite 2 | lan · catalog + `hermes_lite_protocol.py` | Quelle ausstehend (IQ, kein Audio) | ok (mit Audio) | SSB |
| OpenGD77 GD-77 | usb · `opengd77_usb.py` + `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 GD-77S | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 DM-1801 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 RD-5R | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 DM-1801A | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 MD-9600 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 MD-UV380 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 MD-380 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 DM-1701 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 MD-2017 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 DM-32 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| OpenGD77 UV008 | usb · `opengd77_usb.py` | Quelle ausstehend | kein Audiopfad | nein |
| Yaesu FT-817 | usb · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Yaesu FT-818 | usb · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Yaesu FT-857 | usb · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Yaesu FT-897 | usb · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Kenwood TH-D75 | usb · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Quansheng UV-K5 (BricoHams Satellite) | usb · `Profile.kt` | Quelle ausstehend (`firmware/bricohams/spectrum.c` exportiert keine Samples über UART) | kein Audiopfad | nein |
| Radtel RT-950 Pro | ble · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| Radtel RT-S10 | ble · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| AnyTone D878 | keine Verbindung · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
| KISS TNC | Netzwerk · `Profile.kt` | Quelle ausstehend | kein Audiopfad | nein |
## Mehrbenutzer-Modus v2 (Phase 1, nur Empfang)

Im Modus v2 können mehrere Operatoren, jeder mit eigenen Clients (Browser, Desktop oder Android), eine oder mehrere
Stationen hören. **In Phase 1 ist TX immer aus**, auch wenn TX-Rechte vergeben oder eine Option eingeschaltet wird: Der
Agent lehnt sie ab („TX no disponible en este modo.“). Stopps (PTT, Rotor, Zubehör) werden immer von jeder gültigen
Sitzung angenommen.

- **Aktivierung.** Erfolgt am Stations-PC auf der lokalen Verwaltungsseite mit einer Administrator-PIN. Dabei wird eine
  Sicherung gespeichert, die Station mit dem aktuellen Gerät angelegt und TX bleibt aus.
- **Bisherige Clients verlieren den Zugang.** Das Besitzer-Token und die Gastlinks des alten Modus funktionieren nicht
  mehr. Jeder Client meldet sich mit einem Einmal-Link neu an (er läuft nach 5 Minuten ab), und der Administrator prüft
  am PC, dass die 6-stellige Nummer mit der des Clients übereinstimmt.
- **Sicherungen.** Sie sind mit einem Passwort verschlüsselt. Standardmäßig enthalten sie den privaten Schlüssel des
  Agenten nicht.
- **Wiederherstellung.** Nur am PC und bei gestopptem Agenten. Alle Clients bleiben gesperrt, bis der Administrator sie
  bestätigt, TX bleibt aus, und eine alte Sicherung gibt einem widerrufenen Client keinen Zugang zurück.
- **Zurück zum alten Modus.** Am PC die bei der Aktivierung von v2 erstellte Sicherung wiederherstellen, mit TX aus.
  Es wird ein neues Besitzer-Token erstellt (das alte ist nicht in der Sicherung), und Gäste kommen nicht zurück: Sie
  müssen neu eingeladen werden.
- **Schlüsselschutz.** Jeder Client hat pro Agent einen Schlüssel, der das Gerät nie verlässt: unter Windows mit DPAPI
  geschützt; unter Linux und macOS in einer Datei, die nur der Benutzer lesen kann (0600); unter Android im Android
  Keystore (nicht exportierbar). Beim Entfernen einer Station wird ihr Schlüssel gelöscht.
- **Adressänderung.** Der Client erkennt den Agenten an seinem Schlüssel, nicht an der IP. Ändert sich die Adresse, wird
  sie im Client korrigiert und die Anmeldung bleibt erhalten. Ein Gerät mit anderem Schlüssel an der alten Adresse
  erhält keine Daten.
- **Warnung.** Der Agent nimmt nur Verbindungen aus dem Subnetz des gewählten LAN an, **erkennt aber keine Weiterleitung
  von einem anderen Gerät in diesem LAN** (zum Beispiel ein Router oder ein PC, der Ports aus dem Internet weiterleitet).
  Den Port des Agenten nicht außerhalb des LAN freigeben.

## Multioperator-Modus v2: mehrere Geräte (Phase 2a, TX kann weiterhin nicht aktiviert werden)

Ab Phase 2a kann eine v2-Station **mehrere Geräte** haben und der PC kann **mehrere Stationen** bedienen. Ein
zentraler Prozess bedient die Clients, und jedes Gerät läuft in seinem eigenen internen Prozess, mit seinem eigenen
`rigctld` auf einem freien Port von `127.0.0.1`. **TX kann weiterhin nicht aktiviert werden:** die Zentrale lehnt sie im
Normalbetrieb immer ab, auch wenn der Operator Senderecht hat. Stopps (PTT, CW, Rotor, Zubehör) werden immer akzeptiert.

- **Geräte.** Sie werden in `remote-station.json` mit `radios: [{ id, model, path, baud, setConf }]` deklariert. Ohne
  diese Liste wird das mit `main` konfigurierte Radio verwendet. Icoms über LAN laufen über ein externes `rigctld`
  (z. B. das von wfview) unter der `netAddress`: die Station verbindet sich damit und startet oder schließt es nicht.
  **FlexRadio (SmartSDR) wird im Multioperator-Modus nicht unterstützt.**
- **Zustände jedes Geräts.** `unknown` beim Start, `rx` erst nach Bestätigung des Empfangs mit zwei frischen PTT-Lesungen,
  `rx-only`, wenn das PTT nicht zuverlässig gelesen werden kann, `tx`, `offline`, wenn sein Prozess oder sein `rigctld`
  nicht antwortet, und `blocked`, wenn ein Stopp nicht bestätigt werden konnte. Ein `blocked`-Gerät wird nur vom
  Administrator entsperrt, und nur nach bestätigtem Empfang.
- **Steuerung.** Jedes Gerät hat höchstens einen Operator mit der Steuerung, und jeder Client steuert höchstens ein
  Gerät. Die Steuerung bleibt erhalten, solange der Client verbunden bleibt, auch wenn er nur zuhört; ohne irgendeine
  Verbindung für 30 s wird sie entzogen. Beim Freigeben wird zuerst der Empfang bestätigt.
- **Ressourcengruppen.** Geräte, die Antenne, Verstärker, Tuner, Netzteil oder eine andere Ressource teilen, bilden eine
  Gruppe, und in einer Gruppe sendet nie mehr als eines gleichzeitig. Wenn nicht bekannt ist, was ein Gerät teilt, kommt
  es in die gemeinsame Gruppe. Nur der Administrator kann ein Gerät als isoliert deklarieren. Ein `offline`, `unknown`,
  `rx-only` oder `blocked` Gerät blockiert die TX der gesamten Gruppe.
- **Vor-Ort-Bedienung.** Wenn jemand an der eigenen Funkstation sendet, stoppt das System ihn **nie**: die ferne TX der
  gesamten Gruppe wird blockiert, jede ferne TX auf einem anderen Gerät der Gruppe wird gestoppt, und danach wartet die
  Gruppe darauf, dass jedes Gerät den Empfang bestätigt. Die Geräteschutzfunktionen (hohes SWR, hängendes `rigctld`)
  greifen immer.
- **Was der Administrator macht** (lokale Seite, nur auf dem Stations-PC, mit dem PIN): die Steuerung eines Geräts
  entziehen (nach vorherigem Lösen von PTT), ein Gerät nach bestätigtem Empfang entsperren, ein Gerät als „physisch
  getrennt“ markieren oder abwählen (nur im Speicher) und die Ressourcen jedes Geräts festlegen. Nichts davon aktiviert
  die TX.
- **Erster PIN.** Zum Erstellen wird ein Einmalcode benötigt, der auf der Konsole des PCs und in der Datei
  `admin-setup-code.txt` im Konfigurationsordner erscheint (nur dein Benutzer kann ihn lesen). Fünf falsche Codes
  machen ihn ungültig und es wird ein neuer erzeugt.
- **Audio.** Jeder Client erhält immer nur ein Audio, vom gewählten Gerät und nur wenn er Hörberechtigung hat.
- **Clients.** Öffne auf dem Desktop **Radios** bei der gekoppelten Station und wähle eines der zugewiesenen Geräte.
  Diese Auswahl wurde mit dem emulierten Desktop-Client geprüft. Android erfordert eine eigene Überprüfung.
- **Zuweisung.** Wähle unter **Administration → Operatoren** pro Station und Gerät zwischen **Kein Zugriff**, **Hören**
  und **RX-Steuerung** und speichere. Der lokale Administrator verwaltet die Rollen mit seiner PIN. Jeder Operator
  wendet dieselbe Richtlinie auf alle seine Clients an. Hinzugefügte Geräte erfordern eine ausdrückliche Zuweisung.
  Bestehende Berechtigungen bleiben erhalten. Der Agent filtert die Geräte, bevor er sie anzeigt, und prüft die Rolle,
  bevor er CAT-Befehle ausführt.
  Siehe die [QA-Matrix und den Status der Anfragen](../../QA-RADICODEX-2026-12-09.md).

### CAT-Brücke für G106 und Quansheng

Für das G106 und die UV-K5/UV-K1 mit CAT v1/v2 führst du die Brücke auf demselben Computer wie den Agenten aus. Installiere die Node-Abhängigkeit mit `npm install --no-save --package-lock=false serialport`, falls sie in deiner Kopie fehlt.

```powershell
node scripts/native-rigctld.cjs xiegu-g106 COM5 4542
node scripts/native-rigctld.cjs quansheng-uv-k5 COM6 4543 --usb-cdc
```

Führe jeden Befehl in einer eigenen Konsole aus, wenn du beide Geräte gleichzeitig nutzen möchtest. Verwende `--usb-cdc` mit dem USB-CDC-Port des Quansheng. Lass diese Option bei einem herkömmlichen seriellen Adapter weg.

Wähle unter Administration → Radios das Gerät und dann **LAN / rigctld-Brücke**. Gib `127.0.0.1:4542` für das G106 oder `127.0.0.1:4543` für das Quansheng ein. Speichere die Konfiguration und starte den Agenten neu. Die Brücke unterstützt das Abstimmen im Empfang, die PTT-Abfrage und beim G106 die Betriebsartwahl. Die Fern-PTT bleibt deaktiviert. Die Variante G106C muss noch physisch geprüft werden.

Das Profil QMX/QMX+ fragt beim Verbinden die Firmware-Kennung mit dem CAT-Lesebefehl `VN` ab. Antwortet das Gerät, erscheint die Kennung in der Konsole neben dem Modell. Die Abfrage ist im [CAT-Handbuch von QRP Labs](https://www.qrp-labs.com/images/qmx/manuals/cat_1_03_000.pdf) aufgeführt.

Prüfe für das TH-D75, ob `rigctl -l` das Modell 2059 auflistet. Hamlib 4.7.2 enthält es nicht. Builds des Hamlib-4.7-Zweigs, die den Treiber bereits enthalten, listen es auf.

### Hamlib-CAT-Inventar

Filtere unter **Administration → Radios** nach Hersteller und Familie und wähle das Modell. Verwende bei seriellen Geräten **Ports erkennen**, um den COM-Port zu wählen, oder gib seinen Pfad ein. Stelle die CAT-Geschwindigkeit passend zum Gerät ein. Gib für LAN die IPv4-Adresse und den TCP-Port einer rigctld-kompatiblen Brücke an. Die native IP eines Geräts erfordert eine Brücke, die sein Protokoll spricht.

Aus Hamlib importierte Einträge zeigen die vom Binärprogramm deklarierten Fähigkeiten. Simulatoren, Geräte mit Transporten, die einen zusätzlichen Adapter erfordern, und Modelle ohne bestätigtes CAT-Lesen erscheinen im Inventar mit deaktivierter Anlage. Die Sendeberechtigung wird getrennt verwaltet.

Das mitgelieferte Inventar wird mit den folgenden Befehlen aus dem Projektstamm erzeugt. Ersetze den Pfad zum Binärprogramm entsprechend deiner Installation. Die Prüfung listet Modelle auf und fragt ihre Fähigkeiten ab, ohne den CAT-Port zu öffnen.

```powershell
node scripts/audit-wsjtx-radios.cjs 'C:\HamRadio\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Private Kopplung über Tor

Anforderung an die Fernstation. Der Agent muss einen Onion-v3-Dienst mit X25519-Clientautorisierung erstellen und überwachen und eine QR-Einladung für diese Adresse erzeugen. Der Android-Client muss die Einladung importieren und sich über Tor verbinden. Die Einladung muss ablaufen, und die Autorisierung muss pro Client widerrufbar sein.

Der Zustellungstest muss von einem Client außerhalb des LAN durchgeführt werden. Der Tor-QR darf nur angezeigt werden, wenn der Onion-Dienst bereit ist. Die aktuelle LAN-Einladung gehört zu einem anderen Ablauf und erfüllt diesen Test nicht.

## Stabilität der Sprachübertragung

Die Konsole verwendet beim Wiedereinsetzen der Wiedergabe und beim Verwerfen verspäteter Audiodaten 2-ms-Überblendungen. Sie begrenzt die Warteschlange des Mikrofon-Encoders und fügt bei einem überlasteten WebSocket keine weiteren Pakete hinzu. Der Digitaldecoder erhält die PCM-Daten vor den Überblendungen.

Opus über WebSocket ist verfügbar. Die Mumble-Integration steht noch aus. Verwende für einen Vergleich dasselbe Funkgerät, denselben USB-Eingang und dieselbe Verstärkung. Erfasse Aussetzer, verworfene Audiodaten und Latenz über LAN und Tor.
