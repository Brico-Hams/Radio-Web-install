# Technische Kontrollen von ISO/IEC 27001

Prüfung vom 26. Dezember 2026 von RadiCodex 0.13.1 und Android 1.8.2 anhand der technischen Kontrollen des Anhangs A von ISO/IEC 27001:2022.

**Ein Programm wird nicht nach ISO/IEC 27001 zertifiziert.** Zertifiziert wird die Organisation mit ihrer Risikoanalyse, ihren Richtlinien und ihren Audits. Hier ist festgehalten, welche Kontrollen das Programm beisteuert und welche fehlen. Dies ist eine interne Überprüfung des Codes, kein unabhängiges Audit.

| Kontrolle | Status | Was sie tut und was fehlt | Nachweis |
| --- | --- | --- | --- |
| A.5.15, A.8.3 Zugriffskontrolle | Erfüllt | Standardmäßig verweigert; Berechtigungen pro Operator, Station und Funkgerät bei jeder Anfrage. | `remote-access.cjs`, `remote-central.cjs` |
| A.5.16 Identitäten | Teilweise | Eindeutige Kennungen. Die Administratoren des Panels teilen sich den mitgelieferten Funkclient; das Protokoll zeigt, wer die Konsole geöffnet hat. | `remote-admin.cjs` |
| A.5.17 Authentifizierungsinformationen | Teilweise | PIN und Passwörter mit scrypt. Ein lokales Administratorpasswort kann nicht geändert werden: Das Konto muss widerrufen und ein neues erstellt werden. | `remote-admin.cjs` |
| A.5.18, A.8.2 Berechtigungen und Privilegien | Erfüllt | Der Widerruf erfolgt sofort und schließt die Konsolen. Konten, Anbieter, Programme und DX-Cluster werden nur vom Inhaber geändert. | `tests/remote-central-admin.test.cjs` |
| A.5.21 Lieferkette | Teilweise | GitHub Actions nach Hash festgelegt und npm-Abhängigkeiten gesperrt. Gradle und F-Droid-Tools überprüfen nicht den Hash jeder Abhängigkeit. | `.github/workflows/` |
| A.5.34 Personenbezogene Daten | Teilweise | Keine Telemetrie und Protokolle ohne Geheimnisse. Beim Widerruf eines Operators bleiben sein Name und Rufzeichen erhalten; das Löschen erfolgt manuell. | `remote-access.cjs` |
| A.8.5 Sichere Authentifizierung | Erfüllt | Signierte Einmal-Challenges, kurze Sitzungen, Sperre bei Fehlern, OIDC mit PKCE und signiertes SAML. | `remote-auth.cjs`, `remote-federation.cjs` |
| A.8.8 Schwachstellen | Erfüllt | Dependabot und wöchentliches Audit. `npm audit` vom 26.12.2026: 0 Warnungen im Programm und in der Konsole. | `.github/dependabot.yml`, `dependency-audit.yml` |
| A.8.9 Konfiguration | Erfüllt | Strenge Validierung. Das Ändern der Verbindung eines Funkgeräts schaltet dessen TX ab. | `remote-central.cjs` |
| A.8.10 Löschung | Teilweise | Das Zugriffsaudit läuft nach 12 Monaten ab. Panel-Protokolle werden aufbewahrt, bis der Inhaber sie löscht. | `remote-access.cjs` |
| A.8.12 Datenleck | Erfüllt | Fehler ohne interne Werte und Suche nach Anmeldedaten im Repository. | `scripts/check-secrets.cjs` |
| A.8.13 Sicherungen | Teilweise | Verschlüsselte Kopie mit AES-256-GCM. Enthält keine Logbücher, und das Panel weist darauf hin. | `remote-access-backup.cjs` |
| A.8.15 Protokollierung | Erfüllt | Wer, was, wen betrifft es und mit welchem Ergebnis, in UTC. | `tests/remote-central-admin.test.cjs` |
| A.8.19 Programminstallation | Teilweise | Signierte Updates. Unter Linux und macOS erneuert das automatische Update Node.js nicht: Das Paket muss neu installiert werden. | `ota-updater.cjs` |
| A.8.20 bis A.8.22 Netze | Erfüllt | Das Panel hört nur auf dem eigenen Gerät. TLS mit festgelegtem Fingerabdruck im Mehrfachoperator-Modus. Der alte Modus bleibt die Standardeinstellung. | `MODO-HEREDADO.md` |
| A.8.24 Kryptografie | Erfüllt | TLS, P-256, AES-256-GCM und scrypt. Unter Android verbleiben drei Anmeldedaten alter Verbindungen im privaten Speicher der App ohne zusätzliche Verschlüsselung. | `remote-tls.cjs` |
| A.8.25 bis A.8.29 Entwicklung | Erfüllt | Automatische Tests vor der Veröffentlichung. Die Signierschlüssel stehen während der Tests nicht zur Verfügung. | `release-installers.yml`, `android.yml` |
| A.8.31, A.8.32 Umgebungen und Änderungen | Teilweise | Jede Änderung bleibt in Git. Die Veröffentlichung erfordert nicht die Genehmigung einer zweiten Person. | GitHub |

## In dieser Revision behoben

- Das DX-Cluster konnte auf denselben Computer zeigen und in die Funkgerätesteuerung schreiben. Dies wird nun abgelehnt, und nur der Inhaber konfiguriert es.
- Die Endstufe konnte bei Verwendung von SPLIT oder SAT auf einer anderen Band in OPERATE verbleiben.
- Nach einer Wiederverbindung konnte die Aussendung mit dem VFO A beurteilt werden, bevor SPLIT gelesen wurde.
- Das Protokoll zeigte nicht an, wen eine Berechtigungsänderung betraf.
- Geöffnete Konsolen blieben nach dem Widerruf oder Abmelden aktiv.
- Der Schlüssel zum Signieren von Updates war in Pull Requests verfügbar und der von Android während der Tests.
- Der gemeinsam genutzte Browser behielt das Rufzeichen des vorherigen Operators in digitalen Nachrichten.
- Es gab keine automatische Überwachung von Schwachstellen.

## Ausstehend

| Risiko | Stufe | In der Zwischenzeit |
| --- | --- | --- |
| Administratoren teilen sich den im Panel enthaltenen Funkclient | Mittel | Jedem Operator einen eigenen Zugang geben |
| Node.js erneuert sich unter Linux und macOS nicht von selbst | Mittel | Paket bei jeder Version neu installieren |
| Gradle und F-Droid-Tools überprüfen nicht den Hash jeder Abhängigkeit | Mittel | Hauptversionen festgelegt und Schlüssel außerhalb der Tests |
| Signaturen werden auf derselben GitHub-Maschine erstellt, die die Tests ausgeführt hat | Mittel | Gesperrte Abhängigkeiten und Schlüssel werden erst beim Signierschritt übergeben |
| Das Passwort eines lokalen Administrators kann nicht geändert werden | Niedrig | Widerrufen Sie das Konto und erstellen Sie ein neues |
| Löschung der Daten eines Operators | Niedrig | Löschen Sie den Ordner von `operator-logs` manuell |
| Zwei Adressen können die Verbindungen des Relais erschöpfen | Niedrig | Das LAN ist nicht betroffen |
| Alte Android-Anmeldedaten ohne zusätzliche Verschlüsselung | Niedrig | Den Mehrfachoperator-Zugang verwenden, der seinen Schlüssel im sicheren Speicher ablegt |
| Das Debug-APK wird zusammen mit den Installern veröffentlicht | Niedrig | Nur `RadiCodex-X.Y.Z.apk` installieren |

## Verantwortung der Organisation

Risikoanalyse, Anwendbarkeitserklärung, Richtlinien, Schulung, Anbieter, Kopien außerhalb des Geräts, Protokollprüfung, Systemzeit, Vorfallreaktion und Audits.
