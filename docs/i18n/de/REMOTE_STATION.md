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

### Schreiben aller Menüs und Freigaben durch den Inhaber

Alle unterstützten Menüs lassen sich schreiben. Nennt das Handbuch einen Bereich, wird er geprüft;
sonst muss der Wert dieselbe Form haben wie der aktuelle Wert im Funkgerät (gleiche Länge, Ziffern
bleiben Ziffern, kein `;` oder `\`). Jedes Schreiben ohne Bereich gilt als "an diesem Gerät nicht
geprüft": Sicherung, Schreiben, Rücklesen und Wiederherstellen bei Abweichung. Bei Elecraft
(K3/K3S/KX3/KX2) prüft das Gerät den `MP`-Bereich nicht: der Agent erlaubt nur 000-255 und schreibt
nie, solange das Menü am Gerät offen ist.

Riskante Einstellungen bleiben gruppenweise gesperrt: `tx-region` (TX-Grenzen und Bänder),
`tx-safety` (TOT, PTT, Endstufe, Transverter, Testtöne), `link-serial` (CAT/USB/IP-Geschwindigkeit
und Ports), `auto-off` (automatische Abschaltung), `calibration-reset` (Kalibrierung, Reset,
Optionen), `power` (Leistung) und `keying` (Tastung, VOX, Break-in, Tuner). Nur der Stationsinhaber
öffnet sie in der lokalen `remote-agent.json`, z. B. `"menuUnlocks": ["link-serial"]`; keine API
ändert das. Eine freigegebene Gruppe gilt als TX: sie braucht die Sendeberechtigung, Sicherung und
Wiederherstellung bleiben. Die TX-Grenzen des Agenten (Bereiche, Sperre, TX-52, Notfall) ändern sich
mit `menuUnlocks` nicht.

Die Icom IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100,
IC-9700 und IC-R8600 haben eine `1A 05`-Menükarte in `data/icom-civ-menus/`, aus der CI-V-Befehlstabelle
des jeweiligen Handbuchs (`scripts/build-icom-civ-menus.cjs`; die Handbücher bleiben lokal). Zeilen mit
mehrteiligem Wert bleiben nur lesbar. Gesperrt wird nach denselben Gruppen und zusätzlich: TX-Verzögerung
(schützt die Endstufe), CI-V/Transceive/Echo (`link-serial`), automatisches Senden von GPS/DV-Daten und
Speicher-Senden (`keying`) sowie jeder Eintrag mit einer Option „TX Limit" (`tx-region`). Das IC-7200
hat keine Tabelle.

**CI-V-Vermittler (USB).** Zum Schreiben dieser Menüs setzt der v2-Agent einen CI-V-Vermittler vor Hamlib: Er
öffnet den COM-Port (DTR und RTS low, außer `dtr_state`/`rts_state=ON`), und Hamlib verbindet sich über
`rigctld -r 127.0.0.1:<port>`. Eine Warteschlange, ein Befehl auf der Leitung; TX-Ende hat Vorrang, und ein
TX-Start von Hamlib wartet höchstens 1 s auf das Ende eines Menü-Schreibvorgangs (sonst wird er ohne blinde
Wiederherstellung abgebrochen und protokolliert). Vor dem Schreiben muss das Gerät auf `1C 00` „Empfang"
melden; danach wird zurückgelesen und bei Abweichung wiederhergestellt. Es gehen nur `1A 05`-Rahmen aus der
Karte hinaus. Genutzt für Icom über USB mit Karte, PTT über CAT (nicht `ptt_type=RTS/DTR`) und installiertem
Modul `serialport`; sonst startet alles wie bisher, die Menüs bleiben schreibgeschützt und das Protokoll
nennt den Grund (`ptt-line`, `no-serialport`, `no-map`...). `civaddr=0x..` in `setConf` ändert die CI-V-Adresse.
Was Hamlib erledigt (Frequenz, Modus, PTT), gilt als validiert; `1A 05`-Schreibvorgänge bleiben „nicht am
echten Gerät geprüft", bis ein Test im Beisein des Inhabers läuft:
`RADICODEX_HIL_ICOM=COMn RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs`
(liest 3 Einstellungen, ändert eine und stellt sie zurück; sendet nie). Die Installer enthalten `serialport` (Windows, macOS und Linux; für FreeBSD gibt es keine Fassung, dort öffnet weiter Hamlib den Port).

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

## SDRangel in der Station

Schließe den SDR-Empfänger an den Rechner der Station an, melde dich mit der PIN im Panel an und öffne **Einstellungen → SDRangel: Empfänger und Spektrum**. Wähle das Funkgerät und drücke **SDRangel installieren und aktivieren**. Erkannt werden RTL-SDR, HackRF, Airspy und Airspy HF+. Ein SDRplay braucht zuerst die API von sdrplay.com.

| System | Was der Agent macht | Fenster |
|---|---|---|
| Windows | Lädt die offizielle Version 8.4.0 (424 MB), prüft ihren SHA-256-Wert, installiert sie und richtet den WinUSB-Treiber des Empfängers ein | Ja |
| Ubuntu 22.04, 24.04 und 26.04 mit Desktop (PC); Ubuntu 26.04 (ARM, 64 Bit) | Lädt das offizielle Paket 8.4.0, prüft seinen Wert, installiert es und gibt den Empfänger frei | Ja |
| Debian Testing, Kali und andere mit `sdrangel` im eigenen Repository | Installiert das Paket des Systems und gibt den Empfänger frei | Nein |
| macOS 15 oder neuer mit Apple-Prozessor | Lädt die offizielle Anwendung 8.4.0 (542 MB), prüft ihren Wert und kopiert sie in die Programme deines Benutzers. Ein Treiber ist nicht nötig | Ja |
| Andere Linux-Systeme, stabiles Raspberry Pi OS, FreeBSD und Intel-Macs | Installiert nichts. Installiere SDRangel selbst und drücke die Taste: Der Agent öffnet es und richtet es ein | Je nach Paket |

Windows und Linux fragen einmal auf dem Bildschirm des Rechners nach Administratorrechten. Ein Linux ohne Bildschirm kann die Frage nicht zeigen: Installiere `sdrangel` über das Terminal und drücke danach die Taste. Das Paket `radicodex-station` gibt die Empfänger bereits frei; ziehe den Empfänger nach der Installation ab und stecke ihn wieder an.

Danach öffnet und schließt sich SDRangel mit der Station. Der Agent öffnet den Empfänger, folgt der Frequenz des Funkgeräts und zeigt das Spektrum in der Konsole der Operatoren. API und Spektrum von SDRangel sind nur auf `127.0.0.1` erreichbar.

SDRangel und FoxSDR können denselben Empfänger nicht gleichzeitig nutzen. Der Agent öffnet nur Empfänger: Was du aus dem SDRangel-Fenster sendest, unterliegt nicht den Grenzen der Station. Schließe den Empfänger nicht ungeschützt an die Sendeantenne an.

### Der Empfänger als weiteres Funkgerät

Drücke unter **Funkgeräte** auf **SDR-Empfänger hinzufügen**, starte den Agenten neu und gib den Operatoren unter **Operatoren** die Berechtigung. Wähle dann `rtl-sdr` unter **Einstellungen → SDRangel** und aktiviere es; war SDRangel schon für ein anderes Funkgerät aktiv, deaktiviere es vorher. Operatoren ändern Frequenz und Betriebsart (LSB, USB, CW, AM, FM und UKW-Rundfunk) und hören den Empfänger in der Konsole. Er empfängt nur: Der Agent lehnt jeden Sendeversuch damit ab.

SDRangel braucht einen Tonausgang am Rechner. Der Agent wählt nie die Soundkarte eines Funkgeräts, damit dieser Ton nicht gesendet wird, und auch keine USB-Karte, weil sie zu einem gehören könnte; gibt es keinen anderen, arbeitet der Empfänger ohne Ton. Um ihn am Rechner nicht zu hören, regle SDRangel im Lautstärkemixer herunter.

## Zugriff auf FoxSDR

### Vom RadiCodex-Agenten verwaltetes FoxSDR

Unter Windows meldest du dich mit der PIN im Panel an, öffnest **Einstellungen → FoxSDR**, wählst das Funkgerät, akzeptierst die Lizenz und drückst **FoxSDR installieren und aktivieren**. Der Agent lädt die offizielle Version, prüft ihren SHA-256-Wert, installiert sie für deinen Benutzer, aktiviert ihre Webseite nur auf `127.0.0.1` und startet sie. Danach öffnet und schließt sich FoxSDR mit der Station. FoxSDR ist nur für nichtkommerzielle Nutzung kostenlos und braucht einen SDR-Empfänger, am PC oder im Netzwerk.

Unter Linux oder von Hand: Installiere die offizielle FoxSDR-Programmdatei und öffne FoxSDR einmal mit dem Konto des Agenten. Aktiviere unter **EXTEND → Web access** HTTP auf `127.0.0.1` und wähle den Port. Schließe FoxSDR und registriere die Programmdatei aus dem RadiCodex-Ordner:

```sh
node remote-foxsdr.cjs "<directorio-configuración-agente>" "<ruta-ejecutable-foxsdr>" 8080 "<id-radio>"
```

Ersetze den Port durch den in FoxSDR gewählten. Das Integrationsprogramm speichert `foxsdr-service.json` in der Agentenkonfiguration. Beim nächsten Start startet der zentrale Agent FoxSDR, wenn das Funkgerät zur Station gehört, und beendet dessen Prozess beim Schließen. Die LAN-Webkonsole und Desktop fragen den Empfänger unter **Einstellungen → FoxSDR** über ihre RadiCodex-Sitzung ab. Das aktuelle Panel zeigt Status, Frequenz, Modus und Signal.

Dieser Modus erfordert eine grafische Sitzung für die FoxSDR-Programmdatei. Starte den Agenten unter Windows aus der Benutzersitzung. Unter Linux muss die Sitzung, die den Agenten ausführt, Zugriff auf den grafischen Server und den SDR haben. Das Modul registriert eine separat installierte Programmdatei. [Offizielle FoxSDR-Distributionen](https://github.com/wonderingStars/foxsdr/releases).

### RadiCodex-Agent innerhalb von FoxSDR hosten

Das [native RadiCodex-Modul](../../../integrations/foxsdr/README.md) wird in FoxSDR geladen und fügt ein eigenes Panel hinzu. Der zentrale Agent wird von FoxSDR aus gestartet und beendet. Der Agent behält seinen separaten Node-Prozess, der über eine Steuerleitung mit dem Modul verbunden ist und beim Entladen von FoxSDR das Beenden anfordert.

### Natives Empfangspanel

1. Starte auf dem Rechner des zentralen Multioperator-Agenten FoxSDR und aktiviere **EXTEND → Web access** auf `127.0.0.1`. Verwende einen dedizierten Port.
2. Setze `RADICODEX_FOXSDR_PORT` auf diesen Port und `RADICODEX_FOXSDR_RADIO` auf die Kennung des Funkgeräts, das die Abfrage freigeben soll. Starte den Agenten mit diesen Variablen in seiner Umgebung neu.
3. Koppele die Station in Desktop oder im Webclient des Agenten im LAN und öffne dieses Funkgerät. Unter **Einstellungen → FoxSDR → FoxSDR abfragen** werden Status, Frequenz, Modus und Pegel angezeigt. Der Agent fragt den lokalen Endpunkt ab, und der Client behält den authentifizierten RadiCodex-Transport bei. Für das zugewiesene Funkgerät ist die Hörberechtigung erforderlich.

Das Panel verwendet den Vertrag `GET /api/status` von FoxSDR und zeigt Empfangstelemetrie an. Audio, Spektrum, Abstimmung und das Paketieren der FoxSDR-Programmdatei sind nicht Teil dieser Implementierung. [Quellcode des Endpunkts](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

Aktiviere in FoxSDR **EXTEND → Web access** und kopiere die angezeigte URL. Füge sie unter **FoxSDR** im Panel des Agenten oder im Desktop-Client ein. Beide akzeptieren HTTP für einen Loopback-Dienst auf dem PC, auf dem die Seite geöffnet wird, oder HTTPS für den Zugriff von einem anderen Rechner. FoxSDR behält seine eigene Sitzung und zeigt Steuerelemente, Audio und Spektrum in einem anderen Tab. [FoxSDR-Handbuch](https://github.com/wonderingStars/foxsdr/blob/main/docs/MANUAL.md).

Konfiguriere in OpenWebRX+ `foxsdrUrl` im RadiCodex-Plugin, um denselben HTTPS-Zugriff anzuzeigen. OpenWebRX+ behält seine eigene SDR-Quelle. Das Teilen von I/Q, das Synchronisieren der Abstimmung und das Anwenden von RadiCodex-Berechtigungen auf interne Aktionen von FoxSDR erfordern eine zusätzliche Integration.

### Voraussetzungen zum Einbetten von FoxSDR

Die Weboberfläche von FoxSDR veröffentlicht `X-Frame-Options: DENY` und `frame-ancestors 'none'` in ihrem Hauptdokument. Diese Header verhindern, dass die Originaloberfläche in einem Panel des Agenten, des Desktops oder von OpenWebRX+ eingebunden wird. FoxSDR verwendet außerdem ein Sitzungs-Cookie `SameSite=Strict`, sodass ein auf einer anderen Website gehostetes Panel zusätzlich zum Laden des Dokuments die Anmeldung prüfen muss. [FoxSDR-Webserver, geprüfte Revision](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

| Komponente | Entwurf der eingebetteten Integration |
| --- | --- |
| RadiCodex-Agent | FoxSDR auf dem Rechner ausführen, an dem der SDR hängt. Seine Oberfläche auf einem dedizierten HTTPS-Origin bereitstellen. Zum Einbetten einen FoxSDR-Build mit expliziter Liste übergeordneter Origins verwenden und nur diesen Origin im `frame-src` des Agenten autorisieren. |
| RadiCodex Desktop | Eine isolierte native Ansicht verwenden, mit FoxSDR als Hauptdokument dieser Ansicht und eigener Sitzung. Der aktuelle Client stellt seine Oberfläche im lokalen Browser bereit, daher erfordert diese Option einen Desktop-Container. Er kann das vom Agenten gehostete FoxSDR auch unter macOS nutzen. Upstream dokumentiert FoxSDR-Builds für Windows und Linux. |
| OpenWebRX+ | Ein Empfängermodul einbinden, das das FoxSDR-Panel lädt, wenn beide Dienste auf derselben HTTPS-Website mit unterschiedlichen Origins liegen und FoxSDR den Origin von OpenWebRX+ ausdrücklich autorisiert. Den Zugriff mit dem echten Cookie testen. Das Oberflächenmodul und die I/Q-Quelle von OpenWebRX+ sind verschiedene Komponenten. |

Um das integrierte Panel abzunehmen, müssen An- und Abmeldung im Panel, Audio nach Benutzerinteraktion, Abstimmberechtigungen, Wiederverbindung und Blockierung beim Laden des Panels von einem fremden Origin getestet werden. Für den Desktop müssen diese Abläufe mit der paketierten Anwendung unter Windows, Linux und macOS geprüft werden. [FoxSDR-Build](https://github.com/wonderingStars/foxsdr/blob/main/docs/BUILDING.md).

Für Hermes‑Lite 2 mit N2ADR-Platine beschreibt die [Anleitung zum LDG AT-1000 Pro II Koppler](../../../remote-station/docs/hardware/network-radio-protocols.md#acoplador-ldg-at-1000-pro-ii-con-hl2-io-board) die Verkabelung, die vorgeschlagene Thetis-Brücke und die Validierung der Fernabstimmung.

## (tr)uSDX: Audio über dasselbe USB-Kabel

Das (tr)uSDX hat keine Soundkarte, kann aber seit Firmware 2.00t Audio über seinen CAT-Port senden und empfangen. **Getestet mit einem echten (tr)uSDX und einer Dummy Load: Steuerung, Empfangston, ein Ton von 12,6 Sekunden und das Beenden. Ein echtes Signal mit Antenne, Sprache und ein von einer anderen Station dekodiertes FT8 fehlen noch.**

1. Füge im Panel das Funkgerät „DL2MAN (tr)uSDX“ über USB mit 115200 Baud hinzu.
2. Bei „RX-Audioeingang des Agenten“ erscheint `cat:usb`. Lass es so: Es gilt für Empfang und Senden.
3. Speichere und starte den Agenten neu. ffmpeg ist nötig, wie bei jedem anderen Funkgerät.

- **Ein einziger Besitzer des Ports.** Der Agent öffnet den COM-Port mit DTR und RTS auf Low, Hamlib läuft darüber. Öffne kein anderes Programm gleichzeitig an diesem Port.
- **Lautsprecher.** Solange jemand über die Station hört, ist der Lautsprecher des Funkgeräts stumm. Danach ist er wieder an.
- **Betriebsarten.** Sprache, FT8 und FT4 gehen mit USB oder LSB hinaus; eine DATA-Betriebsart gibt es nicht. Die Qualität beträgt 8 Bit.
- **Sendeende.** Der Agent wiederholt den Empfangsbefehl, bis wieder Ton vom Funkgerät kommt, den es nur beim Empfangen sendet, auch wenn das Kabel getrennt und wieder verbunden wird. **Löst sich das Kabel beim Senden, sendet das Funkgerät möglicherweise weiter: Schalte es aus.** Sein CAT dokumentiert keine Zeitgrenze.
- **Keine SWR-Messung.** Das Funkgerät meldet sie nicht über CAT, der Agent kann bei hohem SWR also nicht abschalten. Teste mit einer Dummy-Load oder einer bereits angepassten Antenne.
- **Wenn kein Audio kommt**, sieh ins Protokoll: `no-serialport` (das Modul `serialport` fehlt), `baud` (die Geschwindigkeit ist nicht 115200) oder `ptt-line` (PTT liegt auf RTS oder DTR).

Die Ideen dieses Abschnitts stammen von [truSDX-Linux](https://github.com/miltonics/truSDX-Linux) (MIT, SQ3SWF, PE1NNZ und Mitwirkende) und aus der [Dokumentation von DL2MAN](https://dl2man.de/5-trusdx-details/).

## QMX und QMX+: eigenes Bedienfeld, Töne und CW

Ein Teil dieses Codes stammt aus [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG, GPL-3.0). Das Lesen ist an einem echten QMX mit Firmware 1_04_010 geprüft (Frequenz, Betriebsart, S-Meter, Anzeige, Uhr und Menüs); **FT8 und FT4 wurden mit diesem Gerät auch gesendet (bis 3,7 W auf 14,200 MHz, an einer Kunstantenne); Sprache und CW sind nur mit einem simulierten Funkgerät getestet**.

- **Betriebsart und Messwerte.** Der Agent liest Betriebsart, S-Meter, Leistung, SWR, Lautstärke und HF-Verstärkung direkt aus dem Funkgerät, weil Hamlib sie für dieses Gerät nicht liefert. Der SWR-Schutz funktioniert jetzt auch mit dem QMX.
- **QMX-Bedienfeld** (Reiter Funkgerät): Anzeige des Geräts, von ihm dekodiertes CW, AGC-Dämpfung, SWR-Schutz, RIT, GPS-Position und Uhr. „RIT anwenden“ und „Uhr auf UTC stellen“ brauchen die Kontrolle. Der SWR-Schutz wird nur angezeigt: Er wird am Gerät selbst aufgehoben, nachdem die Antenne geprüft wurde.
- **CW.** Der Text geht über den Keyer des Geräts (`KS` und `KY`), das Gerät steht dabei auf CW. Das klappt mit der Einstellung „KY TS480“ ein oder aus: Der Agent erkennt sie und nutzt das passende Format. Fern-CW ist standardmäßig aus: Hake unter **Transmisión** **Permitir CW remota** (Fern-CW erlauben) an und klicke auf **Activar TX**.
- **FT8 und WSPR ohne Audiokabel.** In DATA erzeugt der QMX die Töne über CAT. FT4 braucht einen Audioausgang, weil seine Töne zu kurz sind; die Soundkarte des QMX darf am PC nicht stummgeschaltet sein und muss auf 100 % stehen, denn unter 80 % gibt das Gerät keine Leistung ab (ein „E“ blinkt in der Anzeige). Der Preflight schaltet für jeden Test selbst auf CW oder DATA und kehrt am Ende zum vorherigen Modus zurück. Das QMX meldet die eingestellte Leistung nicht, deshalb zählt die Station die Nennleistung: Die Grenze des Preflights und die des Operators müssen gleich oder höher sein.
- **Sicherheitsabschaltung.** Beim Senden schaltet der Agent die CAT-Zeitüberwachung des Geräts ein: Antworten PC oder USB nicht mehr, geht der QMX nach 5 Sekunden von selbst auf Empfang. Nötig ist Firmware 1_02_006 oder neuer.
- **Sprache über USB.** Im Menü des Geräts muss **SSB → Input** auf **Auto** oder **USB** stehen. Bei „Ext. mic“ sendet das Gerät das Mikrofon und ignoriert den Ton vom PC.
- **SWR-Sperre.** Misst der QMX ein SWR über seinem Grenzwert, sperrt er sich und gibt keine Leistung ab. Solange das so ist, sendet die Station nicht und meldet es. Prüfe die Antenne oder die Kunstantenne und hebe die Sperre am Gerät auf: aus- und einschalten oder das Menü öffnen und wieder verlassen.

Mit jedem Funkgerät:

- **WSPR** (Reiter Digital): Rufzeichen, vierstelligen Locator und Leistung in dBm eingeben, zum Beispiel `EA5XXX IM98 37`. Jeder Tastendruck sendet einmal, rund 110 Sekunden ohne Pause. Eine automatische Bake gibt es nicht. Es gilt die FT8-Validierung des Preflights.
- **CW-Decoder** (Reiter CW): liest im Browser das CW aus dem empfangenen Audio.
- **Kopie der Einstellungen** (Reiter Funkgerät): speichert die änderbaren Einstellungen in einer Datei und stellt sie später wieder her. Vor dem Schreiben zeigt sie die Änderungen und fragt nach. Leistung sowie Passwort- und WLAN-Einstellungen sind nicht enthalten.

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

## Normalisierte Messwerte und Abstimmprüfung

`remote-meters.cjs` + `data/remote-meter-model.json` sind das einzige Messwertmodell
(S, PO, SWR, ALC, COMP, ID, VDD) für den Node-Shack, die React-Konsole (`meterModel.ts`),
Android (`MeterModel.kt`) und Python (`ftx1_cat.py`). FTX-1-Skalen stammen aus dem CAT-Handbuch 2508-C
(RM/SM) und bg7nzl-ftx1ctl; es sind unkalibrierte Schätzungen. PO wird nur mit dem Feldkopf skaliert
(`PC1`); mit dem SPA-1 (`PC2`) bleibt es „pendiente de fuente“. Für die Temperatur gibt es keine Quelle.

Die Abstimmung (internes AC 20 s, ATAS 45 s) nutzt einen Zustandsautomaten: Bedienerwunsch, Bestätigung per Rücklesen,
zeitbegrenztes Warten, End-SWR und per Rücklesen geprüftes TX0. Das Ergebnis (Erfolg/Fehler/Zeitüberschreitung/nicht verifiziert) wird
in der Konsole angezeigt. Bei ATAS lautet das Ergebnis, wenn das Funkgerät nicht angezeigt hat, dass der Tuner arbeitete (`evidence(false)`), und das SWR nicht hoch ist, `unverified` (Grund `no-tune-evidence`, Text „Abstimmung nicht verifiziert“); nie ein Erfolg. Wird TX0 nicht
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
Stationen hören. **TX ist standardmäßig aus**: Sie funktioniert nur, wenn der Stationsinhaber sie für dieses Funkgerät aktiviert und dem Operator die Sendeerlaubnis erteilt hat; sonst lehnt der Agent sie ab („TX no disponible en este modo.“). Stopps (PTT, Rotor, Zubehör) werden immer von jeder gültigen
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

> Hinweis: Dieser Abschnitt beschreibt Phase 2a. Die TX lässt sich inzwischen pro Gerät im Panel aktivieren; siehe «Fernsendebetrieb (v2)».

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
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Private Kopplung über Tor

Anforderung an die Fernstation. Der Agent muss einen Onion-v3-Dienst mit X25519-Clientautorisierung erstellen und überwachen und eine QR-Einladung für diese Adresse erzeugen. Der Android-Client muss die Einladung importieren und sich über Tor verbinden. Die Einladung muss ablaufen, und die Autorisierung muss pro Client widerrufbar sein.

Der Zustellungstest muss von einem Client außerhalb des LAN durchgeführt werden. Der Tor-QR darf nur angezeigt werden, wenn der Onion-Dienst bereit ist. Die aktuelle LAN-Einladung gehört zu einem anderen Ablauf und erfüllt diesen Test nicht.

### Warteschlange, Reservierungen und Anleitungen

Die Konsole enthält die Karte **Station und Reihenfolge** (Warteliste und Reservierungen je Funkgerät). Kurze Anleitungen auf Spanisch:
[Station teilen](../../MULTIOPERADOR.md), [Sicherungen, Wiederherstellung und Schlüsselerneuerung](../../RECUPERACION.md),
[Fehlersuche](../../TROUBLESHOOTING.md), [Tests ohne HF](../../pruebas/BANCO.md) und [Tests mit HF](../../pruebas/RF.md).

## Fernsendebetrieb (v2)

Ab dieser Version kann der Eigentümer das Senden (TX) pro Funkgerät an einer v2-Station freigeben, und Operatoren mit Berechtigung können über das LAN oder über das eigene Relay senden. TX bleibt standardmäßig aus und nur der Eigentümer gibt sie über das Panel am Stations-PC frei. Stopps (PTT, Rotor, Zubehör) werden immer akzeptiert. Softwareschutz ersetzt weder ein Zeitlimit noch eine physische Abschaltung im Funkgerät selbst.

### TX an einem Funkgerät aktivieren (Schritt für Schritt)

1. Öffne am Stations-PC das lokale Administrationspanel (`http://127.0.0.1:8789`) und melde dich mit deiner Administrator-PIN an. Die Sitzung läuft nach 10 Minuten Inaktivität ab (sie verlängert sich, solange du das Panel benutzt) und insgesamt nach 60 Minuten; danach musst du dich neu anmelden.
2. Wähle unter **Funkgeräte** das Funkgerät und öffne den Tab **Senden**. Die Seite **Status** zeigt live Frequenz, Modus, ob gesendet wird, Leistung, SWR und wer jedes Funkgerät benutzt.
3. Gib die **Nennleistung (W)** an (1 bis 10000). Das ist die tatsächliche Maximalleistung des Funkgeräts, nicht die Leistung, die du jedem Operator erlauben willst.
4. Hake die für dich zutreffenden Bestätigungen an (siehe Tabelle). Sie sind nie vorausgewählt: Du musst sie bei jeder Aktivierung neu anhaken.
5. Klicke auf **Activar TX** (TX aktivieren). Der Abschnitt zeigt «TX aktiviert.» und wer gerade sendet.
6. Gib unter **Verwaltung → Operatoren** jedem Operator die Sendeberechtigung (siehe «Berechtigungen der Operatoren» unten).

**Desactivar TX** (TX deaktivieren) schaltet sie sofort aus. Die TX schaltet sich von selbst aus und muss neu bestätigt werden, wenn sich die Konfiguration des Geräts ändert (Modell, Port, Ressourcengruppe oder Zubehör), wenn eine Sicherung wiederhergestellt wird, wenn das Gerät gelöscht wird oder wenn das Relay geändert oder entfernt wird (betrifft alle Geräte). Wenn du die gemeinsamen Ressourcen eines Geräts mit **Guardar recursos** (Ressourcen speichern) änderst, wird die TX der Geräte ausgeschaltet, deren Gruppe sich ändert. Die TX-Einstellungen liegen verschlüsselt im Zugriffsspeicher, nie in `remote-agent.json`, und keine Datei- oder Kommandozeilenoption kann sie öffnen.

### Bestätigungen und ihre Bedeutung

| Bestätigung | Wann Pflicht | Was du erklärst |
| --- | --- | --- |
| Zeitlimit (TOT) | Immer | Das Funkgerät hat ein eigenes TX-Zeitlimit oder eine vom PC unabhängige physische Abschaltung. Fallen PC oder Netz aus, muss das Gerät von selbst aufhören zu senden. |
| Physische Verriegelung (Interlock) | Nur wenn das Gerät Antenne oder Verstärker mit einem anderen teilt | Eine physische Verriegelung verhindert, dass zwei Geräte der Gruppe gleichzeitig senden. Ohne diese Bestätigung lehnt das Panel die TX-Aktivierung eines Geräts in einer Gruppe ab. |
| Keine weiteren Fernzugänge | Immer | Zu diesem Netz gibt es keinen anderen Fernzugang als das RadiCodex-Relay (**«keine weiteren Fernzugänge»**). Ohne diese Erklärung wird die TX nicht aktiviert. |

Jede Bestätigung wird mit Datum gespeichert und erscheint im Audit-Protokoll. Es sind deine Erklärungen: RadiCodex kann sie nicht prüfen.

### Zeitlimit (TOT) pro Funkgerät

Stelle das TOT in jedem Funkgerät in dessen Menü ein oder installiere eine vom PC unabhängige physische Abschaltung. Das ist der Schutz, der greift, wenn der PC hängt. Zusätzlich beendet der Agent jedes Geräts jede Aussendung standardmäßig nach 180 s (`txLimitSeconds`) und gibt die PTT frei, wenn die Steuerung verloren geht. Stelle das TOT des Geräts unter die maximale Sendedauer, die du erlauben willst.

### Berechtigungen der Operatoren

Unter **Verwaltung → Operatoren**, pro Station und Gerät:

- Zum Senden braucht der Operator die Sendeberechtigung, die erlaubten **Bänder** (zum Beispiel `20m, 40m`) und die **maximal erlaubte Leistung (W)** (`maxPowerW`). Ohne Maximalleistung lässt sich die Berechtigung nicht speichern.
- Im LAN genügt diese Berechtigung. Über das Relay wird zusätzlich **Von außerhalb senden (Relay)** (`transmitRemote`) benötigt; standardmäßig aus.
- Verliert der Operator die Berechtigung oder deaktiviert der Eigentümer die TX des Geräts, wird der nächste TX-Befehl abgelehnt.

### Leistung, Sprache und Digitalmodi

- **Leistung.** Beim FTX-1 wird die eingestellte Leistung mit dem CAT-Befehl `PC` gelesen (unter Berücksichtigung des Verstärkers SPA-1) und mit der Berechtigung des Operators und der Nennleistung verglichen; sie wird auch im TX-Protokoll vermerkt. **Die Leistung wird nie aus der Ferne geändert.**
- **Sprache.** Der Operator sendet mit dem Mikrofon der Konsole und der PTT. Geht das Mikrofon verloren oder kommt bei gedrückter PTT 1 s lang kein Audio an, wird die PTT freigegeben.
- **FT8 und FT4.** Die Töne werden an der Station mit deren eigener Uhr erzeugt, nicht im Client.
- Jede Aussendung steht im Betriebsprotokoll: Operator, Zugang (`lan` oder `relay`), Gerät, Band, Modus, Beginn und Ende. Auch Abbrüche (etwa bei Audio- oder Steuerungsverlust) werden mit Grund vermerkt.

### Eigenes Relay auf einem VPS bereitstellen

Das Relay ist ein kleines Node-Programm (`remote-relay.cjs`) für Stationen hinter CG-NAT oder ohne offene Ports. **Es bewegt nur Bytes**: Es beendet kein TLS. Client und Station führen das TLS der v2 Ende zu Ende mit festgelegtem Fingerabdruck aus, daher sieht das Relay den Verkehr nicht und kann die Station nicht vortäuschen.

1. Kopiere auf einem VPS mit Node.js das Projekt und registriere die Station mit der Kennung ihres Agenten (`agt_…`, der Wert `agent=` eines Einladungslinks). Der Befehl gibt ein Geheimnis **nur einmal** aus; das Relay speichert nur dessen Hash:

   ```bash
   node remote-relay.cjs add-station agt_example
   node remote-relay.cjs list-stations
   node remote-relay.cjs remove-station agt_example
   ```

   Die Daten liegen standardmäßig in `~/.radicodex/relay.json`; ändere das mit `--data relay.json`.
2. Starte das Relay hinter TLS. Mit eigenem Zertifikat:

   ```bash
   node remote-relay.cjs serve --port 8443 --listen 0.0.0.0 --cert fullchain.pem --key privkey.pem
   ```

   Oder hinter einem Reverse-Proxy (Caddy oder nginx), der das TLS für `relay.example.org` bereits beendet; dann lauscht das Relay nur auf `127.0.0.1`:

   ```bash
   node remote-relay.cjs serve --port 8443 --behind-proxy
   ```

   Betreibe es als Dienst (zum Beispiel mit systemd) und öffne in der Firewall nur den Port des Proxys oder des Relays.
3. Gib im PC-Panel im Abschnitt **Relé** (Relay) die Adresse (`relay.example.org:443`) und das Geheimnis der Station ein und klicke auf **Guardar relé** (Relay speichern). Das Geheimnis wird verschlüsselt im Speicher abgelegt. Das Panel zeigt «Relay verbunden.», wenn die Station ihre ausgehende Verbindung hält. Speichern oder Entfernen des Relays schaltet die TX aller Geräte aus: Aktiviere sie neu.

### Anmeldung von außerhalb mit dem QR-Code

- Ist das Relay konfiguriert, enthalten Einladungslink und QR-Code zusätzlich zu Fingerabdruck und Agentenkennung `relay=`. Sie enthalten kein neues Geheimnis: Der Einmalcode (5 Minuten) und der Fingerabdruck schützen die Anmeldung weiterhin.
- Desktop-Client und Android speichern die LAN-Adresse und die Relay-Adresse. Beim Verbinden versuchen sie zuerst 1,5 s lang das LAN und nutzen, wenn sie die Station nicht sehen, das Relay.
- **Wenn Sie das Gerät vor dem Einrichten des Relays angemeldet haben**, öffnen Sie die Station einmal in ihrem lokalen Netz: Der Client lernt dann die Relay-Adresse. Das gilt auch, wenn Sie das Relay wechseln.
- **Ohne Relay gibt es keine Verbindung von außen.** Die LAN-Adresse gilt nur im Netz der Station.
- Mit diesem QR-Code kannst du einen Client von unterwegs anmelden; der Administrator bestätigt wie gewohnt die 6-stellige Nummer am PC.
- Die Android-Konsole erreicht die Station über das Relay mit einer lokalen Brücke innerhalb der App.

### Einschränkung des Browsers

Browser (die von der Station ausgelieferte Seite `remote-client.html`) **nutzen das Relay nicht**: Sie können den Fingerabdruck der Station darüber nicht festlegen. Von außerhalb kommen nur der Desktop-Client und Android hinein. Im LAN funktioniert der Browser wie gewohnt.

### Bench-Tests

Teste TX nur mit **Dummy-Load**, in Anwesenheit des Eigentümers und höchstens **2 s** pro Test.

### Fehlerbehebung

- **Gesperrtes Funkgerät.** Konnte die PTT-Freigabe nicht bestätigt werden, wird das Gerät `blocked`, und seine TX sowie die seiner Gruppe funktioniert nicht. Prüfe physisch, dass es empfängt, und klicke in seinem Panelabschnitt auf **Desbloquear** (Entsperren).
- **«Die Sitzung ist abgelaufen».** Die Panel-Sitzung läuft nach 10 Minuten Inaktivität und auf jeden Fall nach 60 Minuten ab. Melde dich mit deiner PIN neu an.
- **«Dieses Gerät wurde vom Stationseigentümer entfernt» («equipo retirado»).** Der Eigentümer hat diesen Client widerrufen. Fordere eine neue Einladung an und melde das Gerät erneut an.
- **«Kein Relay konfiguriert» oder «Relay konfiguriert, nicht verbunden».** Prüfe, ob das Relay läuft, sowie Adresse, Geheimnis und ob die Stationskennung mit `add-station` registriert ist.
- **Ich kann von außerhalb nicht senden.** Prüfe, ob der Operator **Von außerhalb senden (Relay)**, Bänder und Maximalleistung hat und ob die TX des Geräts nach jeder Änderung noch aktiv ist.

## Stabilität der Sprachübertragung

Die Konsole verwendet beim Wiedereinsetzen der Wiedergabe und beim Verwerfen verspäteter Audiodaten 2-ms-Überblendungen. Sie begrenzt die Warteschlange des Mikrofon-Encoders und fügt bei einem überlasteten WebSocket keine weiteren Pakete hinzu. Der Digitaldecoder erhält die PCM-Daten vor den Überblendungen.

Opus über WebSocket ist verfügbar. Die Mumble-Integration steht noch aus. Verwende für einen Vergleich dasselbe Funkgerät, denselben USB-Eingang und dieselbe Verstärkung. Erfasse Aussetzer, verworfene Audiodaten und Latenz über LAN und Tor.

## Eingebettete Webkonsole

Drücke unter **Gespeicherte Remote-Stationen** auf **Radios** und wähle ein Funkgerät, um die eingebettete Konsole zu öffnen. Das Portal verwendet dieselbe Steuerseite wie der Desktop-Client. Die sichtbaren Steuerelemente hängen vom Funkgerät, seinen Fähigkeiten und deinen Berechtigungen ab. Du kannst die Konsole auch in einem anderen Tab öffnen. Dieser Ablauf nutzt den lokalen RadiCodex-Server und die bestehende Kopplung.

Das Panel des Agenten bindet dieses Portal unter **Webclient → Webclient anzeigen** ein. Das Portal wird über denselben lokalen Port wie das Panel bereitgestellt und hat ein eigenes Stationsverzeichnis im Konfigurationsverzeichnis des Agenten. Füge unter **Station hinzufügen** eine Einladung ein, bestätige die Nummer unter **Einladungen** und wähle ein Funkgerät. Der Client öffnet eine Operator-Sitzung und prüft das HTTPS-Zertifikat des entfernten Agenten anhand des im Link hinterlegten Fingerabdrucks.

Im Multioperator-Modus speichern die Felder **CW → F1–F8** persönliche Vorlagen. Die Konsole ruft dieselben Vorlagen von den Funkgeräten und Geräten ab, die diesem Operator zugeordnet sind. Jede Änderung speichert nur einen Platz. Der Agent verwendet das Rufzeichen des Operators für `{MYCALL}`. Diese Routen bearbeiten Text, und das Senden von CW unterliegt weiterhin den Funktionen und Berechtigungen des Funkgeräts. Beim FTX-1 ändert das Geschwindigkeitsfeld (WPM) beim Senden auch die Geschwindigkeit der Tastelektronik im Funkgerät.

**Doppelempfang.** Die Schaltfläche **Doppelempfang** erscheint nur dann unter dem S-Meter, wenn das Funkgerät diese Funktion unterstützt. Beim FTX-1 zeigt sie nach dem Einschalten Frequenz, Betriebsart und Signal des SUB-Empfängers und erlaubt das Einstellen von Lautstärke und Rauschsperre. Im Multioperator-Modus muss der Inhaber für diese beiden Einstellungen den Menü-Preflight bestanden haben. Das Fernaudio ist ein einziger Kanal: Je nach Funkgerät ist SUB mit MAIN gemischt oder gar nicht zu hören. Wird am FTX-1 SUB als Sender gewählt oder Split eingeschaltet, kennt die Station die Sendefrequenz nicht und verweigert TX, wenn Sendebereiche oder Operatorbänder konfiguriert sind.

### Gerätefront

Die Konsole sieht aus wie die Front eines Transceivers. Es erscheinen nur Bedienelemente, die das verbundene Funkgerät unterstützt; die Liste je Modell steht in [Funktionen je Funkgerät](CARACTERISTICAS-POR-RADIO.md).

![Front der Remote-Konsole mit simuliertem Funkgerät: Frequenz, Doppelzeigerinstrument, Spektrum und Wasserfall](../../atlas/remota-frontal.jpg)

Die Screenshots in diesem Abschnitt zeigen ein simuliertes Radio. Die Bedienelemente variieren je nach Gerät.

- **Band und Betriebsart.** Zwei Listen neben dem VFO-Dial. Jedes Band merkt sich seine letzte Frequenz. Angeboten werden die Betriebsarten, die der Treiber des Funkgeräts angibt: LSB, USB, CW, AM, FM, WFM, RTTY, DATA und, falls vorhanden, D-STAR, C4FM, PSK und andere.
- **Spektrum und Wasserfall.** Wenn die Station das Funkspektrum von einem SDR oder dem Radio selbst empfängt, zeigt die Benutzeroberfläche dessen Frequenzskala an und markiert den vom Filter durchgelassenen Bereich in Blau. Drehen Sie das Mausrad über dem Wasserfall, um abzustimmen.
- **Drehknöpfe.** Der große Knopf bewegt VFO A mit Maus, Finger, Mausrad oder Pfeiltasten. Der Knopf für VFO B arbeitet mit **SPLIT** oder **SAT** und bewegt die Sendefrequenz. Weitere Regler: Lautstärke, HF-Verstärkung und Rauschsperre.
- **Schnellzugriff.** VFO A, VFO B, SPLIT, SAT, A = B, A ⇄ B, Vorverstärker, Abschwächer, AGC, NB und NR.
- **Auf einer Frequenz empfangen, auf einer anderen senden.** Schalten Sie **SPLIT** ein und setzen Sie die Sendefrequenz. Beim IC-9700 gilt SPLIT innerhalb eines Bandes; zwischen Bändern, etwa bei QO-100, verwenden Sie **SAT**: MAIN empfängt, SUB sendet. Sendebereiche und Operatorbänder werden mit der Sendefrequenz geprüft. Ist sie unbekannt, sendet die Station nicht.
- **Auf einem anderen Funkgerät hören.** Empfang mit einem anderen Funkgerät oder SDR der Station, Senden mit diesem.
- **VFO B in Bereitschaft.** Wird angezeigt, wenn Hamlib ihn lesen kann, ohne den VFO umzuschalten.
- **Kreuzzeigerinstrument.** Vorlauf, Rücklauf und SWR. Der Rücklauf wird aus Leistung und SWR des Funkgeräts berechnet.
- **Wasserfall.** Nutzt das Spektrum des Funkgeräts, falls vorhanden. Sonst schalten Sie den Ton ein.
- **Filter.** Breite, Shift, PBT, Notch, ANF, MN und APF, je nach Funkgerät.
- **Schnellspeicher und gespeicherte Kanäle.** Frequenz und Betriebsart bleiben in diesem Browser, bis zu 200 benannte Kanäle je Funkgerät.

![Konsole beim Senden mit simuliertem Funkgerät: 62 W, 4,2 W Rücklauf und SWR 1,7](../../atlas/remota-tx.jpg)

![Dieselbe Konsole auf einem Smartphone](../../atlas/remota-movil.jpg)

### Digitale Betriebsarten: Karte und Meldungen

![Karte der empfangenen Stationen und vorbereitete Meldungen](../../atlas/remota-digitales.jpg)

Die Karte zeigt die in den letzten 30 Minuten dekodierten Stationen nach Locator. Sie markiert auch die gewählte Station, Ihre Logeinträge und die Spots des DX-Clusters.

Tippen Sie auf eine Station in der Liste oder auf der Karte. Die Konsole bereitet die Meldungen wie WSJT-X vor: Antwort mit Locator, Rapport, R mit Rapport, RR73 und 73. Sie wählt die nächste nach der Antwort der Gegenstation und den entgegengesetzten Zeitschlitz. **Sie drücken für jede Meldung selbst auf Senden.** Es gibt keine automatische Antwort oder Wiederholung. Die Log-Schaltfläche speichert den Kontakt in Ihrem eigenen Logbuch.

**FT8, FT4, FT2 und WSPR.** Sie werden mit ihren Tasten gewählt. FT8 und WSPR können beim QMX über CAT gesendet werden; FT4 und FT2 brauchen einen Audioausgang. FT2 nutzt Zeitfenster von 3,75 Sekunden und die FT4-Validierung des Preflights. WSPR wird ohne weitere Installation empfangen und bereitet eine einzige Nachricht vor: Rufzeichen, Locator und Leistung in dBm. Korrigieren Sie die Leistung vor dem Senden. FT2 und der WSPR-Empfang wurden mit simulierten Signalen getestet, nicht auf dem Band.

### DX-Cluster

![Abschnitt DX-Cluster im Verwaltungspanel](../../atlas/remota-cluster.jpg)

Der Inhaber richtet ihn im Panel ein, Abschnitt **DX-Cluster** der Einstellungen, mit Server, Port und Rufzeichen. Das Rufzeichen wird wie bei jedem Clusterprogramm unverschlüsselt übertragen. Operatoren sehen die Spots im Reiter **DX** und auf der Karte und stimmen mit einem Tipp ab. „Neu“ oder „gearbeitet“ stammt aus dem Logbuch des jeweiligen Operators. Die Station akzeptiert diesen Computer nicht als Server.

### Rotorkarte

![Rotorkarte mit der Station im Zentrum, Antenne auf 125 Grad](../../atlas/remota-rotor.jpg)

Geben Sie im Rotor-Reiter den Locator der Station ein. Die Weltkarte ist darauf zentriert, der Zeiger zeigt die Antennenrichtung. Tippen Sie auf einen Ort, um Richtung und Entfernung zu sehen. Der Rotor dreht erst, wenn Sie die Schaltfläche zum Bewegen drücken.

## Die Station per HTTPS im LAN veröffentlichen

1. Konfiguriere die Station für das lokale Netzwerk und aktiviere den Multioperator-Modus.
2. Öffne auf dem Rechner des Agenten das Administrationspanel und wähle **Netz und Zugang → HTTPS-Veröffentlichung → Im lokalen Netzwerk veröffentlichen**. Ist die Station bereits aktiv, zeigt das Panel ihre URL und den SHA-256-Fingerabdruck ihres Schlüssels.
3. Drücke **HTTPS-Verbindung prüfen**. Das Panel öffnet eine Verbindung zum Agenten, prüft den Fingerabdruck und zeigt die TLS-Version und das Ablaufdatum des ausgelieferten Zertifikats.
4. Erstelle unter **Einladungen** eine Einladung. Der Operator fügt den Link unter **Gespeicherte Remote-Stationen → Station hinzufügen** ein oder importiert den QR-Code unter Android. Bestätige seine Anmeldenummer unter **Einladungen**.

Die URL entspricht der konfigurierten LAN-Schnittstelle. Das Administrationspanel bleibt auf dem Rechner des Agenten. Das selbstsignierte Zertifikat wird anhand des im Kopplungslink enthaltenen Fingerabdrucks geprüft. Die Prüfung des Panels erfolgt vom Rechner des Agenten aus, und die Konnektivität von einem anderen Rechner wird überprüft, indem dort die Anmeldung abgeschlossen wird.

## Zugriff über den Browser

Ein Operator kann sich über einen Browser an der v2-Station anmelden und einsteigen, ohne die App.

1. Öffne `https://<estación>:8788/` im Browser. Akzeptiere im LAN die Warnung zum selbstsignierten Zertifikat.
2. Füge den Einladungslink ein, den dir der Administrator gegeben hat.
3. Gib einen Namen für das Gerät ein und klicke auf **Registrieren**.
4. Vergleiche mit dem Administrator die 6-stellige Zahl **und** den Fingerabdruck der Station, die die Seite anzeigt. Beide müssen übereinstimmen.
5. Warte, bis der Administrator die Anmeldung bestätigt.

Bei späteren Besuchen meldet sich der Browser selbst an. **Diesen Browser vergessen** löscht den gespeicherten Schlüssel und erzwingt eine neue Anmeldung. Der Administrator widerruft einen Browser wie jeden anderen Client.

Veröffentliche die Station außerhalb des Hauses mit einem echten Zertifikat. Ein Browser kann das Zertifikat nicht wie die App festlegen (Pinning); akzeptiere die Warnung daher nur in einem vertrauenswürdigen Netzwerk.

## Preflight jedes Funkgeräts (Inhaber anwesend)

Bevor ein Funkgerät remote angeboten wird, prüft sein Inhaber es vollständig im lokalen Panel (`http://127.0.0.1:8789`), unter **Funkgeräte** im Tab **Vollständiger Test** jedes Funkgeräts. Der Test läuft über denselben Weg wie die Remote-Operatoren (Berechtigung, Band, Leistung, PTT und RX-Bestätigung) und prüft so, was später genutzt wird.

1. Schalte zuerst TX für das Funkgerät ein (Abschnitt **Senden**).
2. Schließe eine Dummy-Load oder eine geeignete Antenne an und stelle die Leistung **am Funkgerät selbst** ein: Der Preflight liest die Leistung nur, er ändert sie nie.
3. Gib die Frequenz (innerhalb eines Bandes), die Leistungsgrenze des Tests (W), das maximale SWR (1,5 bis 3; Standard 2) und die Betriebsarten an. FT8 und FT4 senden „DE &lt;Rufzeichen&gt;“ und fragen deshalb nach deinem Rufzeichen.
4. Hake „Ich bin an der Station“ und die Erklärung zur Last an. Sie sind nie vorbelegt und werden nach jedem Test geleert.
5. Drücke **Preflight starten**. Der Reihe nach werden geprüft: Kennung, RX-Frequenz und -Betriebsart, RX-Audio, echtes Lesen von bis zu 20 Menüeinstellungen (lässt sich keine lesen, schlägt dieser Schritt fehl, die TX-Tests laufen aber weiter), ein echtes Schreiben einer Empfangs-Menüeinstellung (ändern, zurücklesen und den alten Wert wiederherstellen; schlägt es fehl, laufen die TX-Tests weiter) und jede TX-Betriebsart (Sprache: 1-kHz-Ton für 3 s, höchstens 5 s; CW: „TEST“, höchstens 10 s; FT8/FT4: ein Zeitfenster). Nach jedem TX muss das Gerät innerhalb von 2 s wieder auf RX sein. Überschreitet ein TX die Leistungs- oder SWR-Grenze, wird er abgebrochen und die übrigen entfallen. **Stopp** oder das Ende bzw. Ablaufen der Panel-Sitzung bricht den Test sofort ab.
6. Mit einem **vollständigen** Bericht ohne Fehler drückst du **Bestätigen**. Nur die bestätigten Betriebsarten stehen remote zur Verfügung.

Zustände der Karte:

| Zustand | Bedeutung |
|---|---|
| Bestätigt | Es gibt einen bestätigten Preflight und die Konfiguration hat sich nicht geändert. Nur die bestandenen Betriebsarten sind erlaubt. |
| Ohne Preflight (Warnung) | Ein Funkgerät, das bei der Installation dieser Version schon existierte: Es bleibt mit Warnung verfügbar, bis du es bestätigst oder seine Konfiguration änderst. |
| Ausstehend | Ein neues Funkgerät: Es wird remote erst nach einem bestätigten Preflight angeboten. |
| Konfiguration geändert | Verbindung, Modell oder gemeinsame Ressourcen haben sich geändert: Führe den Preflight erneut aus. Eine geänderte Nennleistung macht ihn nicht ungültig. |

Die Berichte (die letzten 20 je Funkgerät) bleiben nur auf diesem PC, in `preflight/` in der Konfiguration des Agenten. **JSON** und **Markdown** laden sie in deinen Browser herunter; nichts wird nach außen gesendet, außer du tust es selbst. Wenn du **Quiero compartir informes con BricoHams** ankreuzt, lädt die Schaltfläche **Compartir** jedes Berichts eine Kopie ohne dein Rufzeichen herunter und öffnet dein E-Mail-Programm mit einer Zusammenfassung für support@bricohams.org: Du hängst die Datei an und entscheidest, ob du sie sendest. Diese Berichte helfen uns, Tests mit echten Funkgeräten in den Code aufzunehmen.

Menü-Schreibzugriffe aus dem Fernzugang werden je Funkgerät nur durch einen bestätigten Preflight freigegeben, dessen Menü-Schreibschritt bestanden wurde; sie werden wieder gesperrt, wenn sich die Konfiguration ändert oder du einen anderen Bericht ohne diesen Schritt bestätigst. Funkgeräte ohne Preflight (Warnung) erhalten sie nicht. Panel-Pegel (Hamlib) und Leistung behalten ihre eigenen Regeln. Preflight-Sendungen werden als `preflight-tx-start`/`preflight-tx-end` ohne Operator protokolliert.

## Administrative Identitäten und Audit

Die Erstkonfiguration des Agenten erzeugt `remote-agent-identity.pem` mit einem privaten P-256-Schlüssel und einem selbstsignierten Zertifikat. Beim Aktivieren des Multioperator-Modus wird diese Identität wiederverwendet. Das Erneuern des Zertifikats oder das Ändern der IP behält den Fingerabdruck des öffentlichen Schlüssels bei. Eine Multioperator-Installation, die ihre Identität verliert, muss sie aus ihrer geschützten Sicherung wiederherstellen.

Der Link und der QR-Code von **Station hinzufügen** enthalten den SHA-256-Fingerabdruck des öffentlichen Schlüssels des Agenten. Desktop und Android speichern diesen Fingerabdruck und authentifizieren damit die TLS-Verbindung. Der Client erzeugt bei der Anmeldung außerdem seinen eigenen Geräteschlüssel. Der Einladungscode und die vom Administrator bestätigte Nummer binden dieses Gerät an seinen Operator. Der Desktop-Client lehnt zudem Zertifikate außerhalb ihrer Gültigkeit ab.

Die verschlüsselte Verbindung deckt die Strecke zwischen dem Agenten und dem Desktop- oder Android-Client ab. Die eingebettete Desktop-Konsole nutzt einen lokalen Proxy auf demselben Rechner. Der Link enthält einen temporären Anmeldecode und wird über einen vertrauenswürdigen Kanal geteilt. Der private Schlüssel des Agenten bleibt auf dem Rechner, der ihn erzeugt hat.

Melde dich im lokalen Panel mit der PIN der Station an und öffne **Einstellungen → Benutzer**. Lege ein individuelles Konto mit einem kleingeschriebenen Benutzernamen und einem Passwort von mindestens 15 Zeichen an. Die Person kann sich mit ihrem Konto anmelden und die Station verwalten. Die Wiederherstellungs-PIN verwaltet das Anlegen und Entfernen lokaler Konten. Beim Widerrufen eines Kontos werden dessen aktive Sitzungen beendet. Die Operator-Konsole nutzt weiterhin die bestehende Geräteanmeldung und die Berechtigungen je Funkgerät.

Der Agent speichert die administrativen Konten in `remote-identities.sqlite` im Konfigurationsverzeichnis. Passwörter werden als scrypt-Hashes mit individuellem Salt gespeichert. Die Sperre nach fünf Fehlversuchen dauert 15 Minuten und bleibt nach einem Neustart bestehen. Das Panel erfordert eine Node-Version mit `node:sqlite`. Unter Windows schützt es das Verzeichnis mit ACLs des Agentenbenutzers, unter Unix mit Besitzerrechten. Die Identitätsdatenbank erfordert eine geschützte Sicherung getrennt von den bestehenden Sicherungen.

Die Dateien `audit/admin-AAAA-MM-DD.jsonl` protokollieren in UTC die HTTP-Schreibzugriffe des Panels, das Ergebnis und, wenn bekannt, eine Akteurskennung. Das Anlegen und Widerrufen lokaler Konten enthält die Kennung des betroffenen Kontos. Das Audit hält Passwörter, PINs, Tokens und Anfragekörper heraus. Das Panel warnt, wenn das Schreiben fehlschlägt. Lege die Aufbewahrung fest und exportiere die Protokolle in einen zugriffsbeschränkten Speicher, wenn du Nachweise benötigst, die gegen Änderungen durch Systembenutzer geschützt sind.

Das Administrationspanel unterstützt Google und persönliche Microsoft-Konten wie Outlook.com und Hotmail über OpenID Connect. Das föderierte Konto erbt die Berechtigung des lokalen Administrators, mit dem es verknüpft ist. Funkoperatoren nutzen weiterhin die Geräteanmeldung und die Berechtigungen je Funkgerät. Für Firmen- oder Clubkonten, etwa Microsoft Entra, Okta oder Keycloak, nutze SAML 2.0. Google Workspace verlangt für SAML eine Antwort-URL mit `https`, daher melden sich diese Konten mit Google (OAuth 2.0) an. Der föderierte Zugriff von den Remote-Clients ist nicht Teil dieses Ablaufs.

Alles wird im Panel unter **Einstellungen → Mit Google, Microsoft oder SAML anmelden** eingerichtet. Das sieht nur, wer sich mit der PIN der Station anmeldet. Die Daten werden in `remote-federation.json` im Konfigurationsverzeichnis gespeichert. Der Google-Clientschlüssel wird verschlüsselt gespeichert und das Panel zeigt ihn nicht erneut an.

Die Geheimnisse von Google und Relay werden mit AES-256-GCM verschlüsselt. Der Schlüssel liegt in `relay.key` im selben Verzeichnis. Unter Windows schützt DPAPI diesen Schlüssel für das Konto, mit dem die Station läuft: Wer den Ordner auf einen anderen PC kopiert oder mit einem anderen Konto öffnet, kann die Geheimnisse nicht lesen. Unter Linux und macOS ist es eine Datei, die nur der Eigentümer lesen kann (0600): Wer den ganzen Ordner kopiert, kann sie lesen. Auch ein Programm unter demselben Konto kann sie lesen. Wenn du den PC oder das Windows-Konto wechselst, stoppe die Station, lösche `relay.key` und gib beide Geheimnisse im Panel erneut ein. Der private Schlüssel der Station (`remote-agent-identity.pem`) und von Hand in `remote-agent.json` eingetragene Zugangsdaten werden nicht verschlüsselt: Schütze diesen Ordner.

Die Anleitung [Mit Google, Microsoft oder SAML im Panel anmelden](AYUDA-CUENTAS-PANEL.md) erklärt Schritt für Schritt und mit allen Adressen, wie du die Anwendung bei jedem Anbieter registrierst, das Konto verknüpfst und testest.

### Anbieter über Umgebungsvariablen einrichten

Google und Microsoft lassen sich auch über Umgebungsvariablen einrichten, was für einen Dienst nützlich ist. Ist ein Anbieter im Panel gespeichert, gelten die gespeicherten Daten. Die Variablen müssen den Agentenprozess erreichen. Setze sie bei einer Entwicklungsinstallation in dem Terminal, das ihn starten wird. Die Beispiele aktivieren beide Anbieter. Lasse die Variablen des Anbieters weg, den du nicht verwendest.

**Windows, PowerShell**

```powershell
$env:RADICODEX_GOOGLE_CLIENT_ID = Read-Host "ID de Google"
$env:RADICODEX_GOOGLE_CLIENT_SECRET = Read-Host "Secreto de Google" -MaskInput
$env:RADICODEX_MICROSOFT_CLIENT_ID = Read-Host "ID de Microsoft"
node remote-station.cjs --headless --admin
```

**Linux und macOS, Bash**

```bash
read -r -p "ID de Google: " RADICODEX_GOOGLE_CLIENT_ID
read -r -s -p "Secreto de Google: " RADICODEX_GOOGLE_CLIENT_SECRET
printf '\n'
read -r -p "ID de Microsoft: " RADICODEX_MICROSOFT_CLIENT_ID
export RADICODEX_GOOGLE_CLIENT_ID RADICODEX_GOOGLE_CLIENT_SECRET RADICODEX_MICROSOFT_CLIENT_ID
node remote-station.cjs --headless --admin
```

Wenn dein üblicher Start `--config-dir` enthält, behalte dieses Verzeichnis bei, um die Konten der bestehenden Station zu nutzen. Konfiguriere bei Dienstinstallationen die Umgebung im Dienstmanager und starte den Prozess von dort neu.

Wenn du Variablen verwendest, starte den Agenten neu, damit er sie liest; im Panel Gespeichertes gilt sofort. Danach [verknüpfe das Konto und teste es](AYUDA-CUENTAS-PANEL.md#konto-verknüpfen-und-testen).

Der Agent verwendet den Autorisierungscode-Ablauf mit PKCE S256, einmalig verwendbarem State und Nonce und validiert Signatur, Aussteller, Zielgruppe und Gültigkeit des ID-Tokens. Das Audit bewahrt das Ergebnis der Rückkehr und die internen Kennungen der akzeptierten Verknüpfungen auf. Die Tokens des Anbieters werden während der Validierung verwendet und verworfen. Bei SAML verlangt er eine mit dem gespeicherten Zertifikat signierte, an diese Station gerichtete, aktuelle Assertion, die eine Anfrage desselben Browsers beantwortet; jede Antwort gilt nur einmal.

Diese Kontrollen liefern Protokolle und Zugriffsverwaltung für ein Managementsystem nach ISO/IEC 27001. Die Konformität erfordert organisatorische Prozesse, Risikobewertung und betriebliche Nachweise. Den Stand jeder Kontrolle zeigt [Technische Kontrollen nach ISO/IEC 27001](CONTROLES-ISO27001.md).
