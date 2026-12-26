# Mit Google, Microsoft oder SAML im Panel anmelden

Diese Anleitung erklärt, wie du die Station bei Google oder Microsoft registrierst und dich mit deinem Konto im Verwaltungspanel anmeldest. Du kannst mehrere Anbieter gleichzeitig aktivieren. Funker brauchen sie nicht: Sie melden sich weiterhin mit ihrem registrierten Gerät an.

## Adressen, die du brauchst

Die Beispiele verwenden den üblichen Port `8789`. Nutzt dein Panel einen anderen, kopiere die Adressen, die es unter **Einstellungen → Mit Google, Microsoft oder SAML anmelden** anzeigt.

| Wofür | Adresse |
| --- | --- |
| Panel öffnen | `http://localhost:8789/` |
| Anwendung bei Google registrieren | <https://console.cloud.google.com/auth/overview> |
| Anwendung bei Microsoft registrieren | <https://entra.microsoft.com/> |
| Umleitungs-URI für Microsoft | `http://localhost:8789/api/admin/oidc/callback` |
| Antwort-URL (ACS) für SAML | `http://localhost:8789/api/admin/saml/acs` |
| Entitäts-ID für SAML | `http://localhost:8789/saml` |

Öffne das Panel immer mit `localhost` und auf dem PC der Station. Mit `127.0.0.1` funktioniert die Anmeldung mit externen Konten nicht.

## Bevor du beginnst

1. Öffne `http://localhost:8789/` und melde dich mit der PIN an.

Du musst den Administrator nicht vorher erstellen: Er wird beim Verknüpfen des Kontos erstellt. Hast du bereits einen unter **Einstellungen → Benutzer**, kannst du das Konto mit diesem verknüpfen.

Das Google- oder Microsoft-Konto wird mit diesem Administrator verknüpft und hat dieselben Rechte.

## Google

1. Öffne <https://console.cloud.google.com/auth/overview> mit deinem Konto und wähle ein Projekt aus oder erstelle eines.
2. Drücke beim ersten Mal **Get started**. Gib einen Namen für die Anwendung ein, zum Beispiel `RadiCodex`, und wähle deine Support-E-Mail.
3. Wähle unter **Audience** die Option **External**. Gib deine Kontakt-E-Mail ein, akzeptiere die Datenrichtlinie und drücke **Create**.
4. Öffne <https://console.cloud.google.com/auth/clients> und drücke **Create client**.
5. Wähle als Anwendungstyp **Desktop app**, vergib einen Namen und drücke **Create**. Google verlangt für diesen Typ keine Umleitungs-URI.
6. Kopiere die **Client ID** und das **Client secret**, bevor du das Fenster schließt. Google zeigt das vollständige Geheimnis nur in diesem Moment.
7. Öffne im Panel **Einstellungen → Mit Google, Microsoft oder SAML anmelden → Google (OAuth 2.0)**. Füge beide Werte ein und drücke **Google speichern**.
8. Weiter mit [Konto verknüpfen und testen](#konto-verknüpfen-und-testen).

RadiCodex fordert bei Google nur die Berechtigungen `openid` und `email` an. Die E-Mail-Adresse zeigt unter **Benutzer**, welches Konto verknüpft ist. Laut Google sind dafür keine Testnutzer nötig. Wird dein Konto trotzdem blockiert, füge es unter <https://console.cloud.google.com/auth/audience> bei **Test users → Add users** hinzu.

Google löscht Clients, die sechs Monate lang nicht verwendet werden. Erstelle dann einen neuen und speichere ihn im Panel: Die Verknüpfungen bleiben erhalten.

Referenzen: [Clients erstellen und verwalten](https://support.google.com/cloud/answer/15549257) · [Einwilligung konfigurieren](https://developers.google.com/workspace/guides/configure-oauth-consent)

## Microsoft

Für persönliche Konten wie Outlook.com oder Hotmail. Verwende für Firmen- oder Clubkonten [SAML 2.0](#saml-20).

Microsoft verlangt, dass die Anwendung in einem Entra-Verzeichnis liegt. Hat dein persönliches Konto keines, musst du zuerst unter <https://azure.microsoft.com/free/> ein kostenloses Azure-Konto erstellen. Dabei werden meist eine Telefonnummer und eine Karte verlangt. Möchtest du das nicht, verwende Google.

1. Öffne <https://entra.microsoft.com/> und melde dich mit deinem Konto an.
2. Gehe zu **Entra ID → App-Registrierungen** und drücke **Neue Registrierung**.
3. Gib einen Namen ein, zum Beispiel `RadiCodex`. Wähle bei den Kontotypen **Nur persönliche Konten**.
4. Lass die Umleitungs-URI leer und drücke **Registrieren**.
5. Kopiere auf der Seite **Übersicht** die **Anwendungs-ID (Client)**.
6. Öffne **Authentifizierung**, drücke **Umleitungs-URI hinzufügen** und wähle **Mobil- und Desktopanwendungen**.
7. Füge als benutzerdefinierten URI `http://localhost:8789/api/admin/oidc/callback` ein und drücke **Konfigurieren**. Wähle nicht **Web**: Dieser Typ verlangt ein Geheimnis, das RadiCodex nicht verwendet.
8. Öffne im Panel **Einstellungen → Mit Google, Microsoft oder SAML anmelden → Microsoft (OAuth 2.0)**. Füge die ID ein und drücke **Microsoft speichern**. Du brauchst kein Geheimnis zu erstellen.
9. Weiter mit [Konto verknüpfen und testen](#konto-verknüpfen-und-testen).

Referenzen: [Anwendung registrieren](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) · [Umleitungs-URI hinzufügen](https://learn.microsoft.com/entra/identity-platform/how-to-add-redirect-uri)

## Konto verknüpfen und testen

1. Gehe im Panel, mit der PIN angemeldet, zu **2. Konto verknüpfen** und gib einen Namen für den Administrator ein, zum Beispiel dein Rufzeichen in Kleinbuchstaben (`ea5xyz`). Lässt du das Feld leer, heißt er `propietario`.
2. Drücke **Google verknüpfen** oder **Microsoft verknüpfen** und wähle dein Konto. Du hast fünf Minuten Zeit.
3. Nach der Rückkehr zeigt das Panel **Föderierte Identität verknüpft.**
4. Drücke **Abmelden** und danach **Mit Google anmelden** oder **Mit Microsoft anmelden**. Du solltest angemeldet zum Panel zurückkehren.

Die Schaltfläche **Mit Google anmelden** oder **Mit Microsoft anmelden** erscheint auf der Anmeldeseite, sobald ein Konto verknüpft ist.

Wiederhole diese Schritte für jeden Anbieter. Ein nicht verknüpftes Konto kann sich nicht anmelden. Um einer Person den Zugriff zu entziehen, melde dich mit der PIN an und widerrufe ihren lokalen Administrator.

## Benutzer ansehen und verwalten

Unter **Einstellungen → Benutzer** siehst du jeden Administrator, seinen Status, seine letzte Anmeldung und die verknüpften Google-, Microsoft- oder SAML-Konten.

- **Trennen** verhindert die Anmeldung mit diesem externen Konto. Der Administrator bleibt bestehen.
- **Widerrufen** verhindert jede Anmeldung. **Reaktivieren** gibt den Zugang mit denselben Konten und demselben Passwort zurück.
- **Weiteres Konto verknüpfen** fügt demselben Administrator ein Konto eines anderen Anbieters hinzu.

Trennen oder Widerrufen schließt die offenen Sitzungen dieses Administrators. Nur mit der PIN sind diese Änderungen möglich: Wer sich mit seinem Konto anmeldet, sieht nur die eigenen. Funkoperatoren werden getrennt unter **Operatoren** verwaltet.

## SAML 2.0

Für Firmen- oder Clubkonten wie Microsoft Entra, Okta oder Keycloak. Google Workspace akzeptiert über SAML keine Adresse mit `http://localhost`: Verwende für diese Konten Google.

1. Erstelle bei deinem Anbieter eine SAML-Anwendung mit der Antwort-URL `http://localhost:8789/api/admin/saml/acs` und der Entitäts-ID `http://localhost:8789/saml`. Der Anbieter muss eine Antwort-URL mit `http://localhost` zulassen.
2. Lass die Assertion (nicht nur die Antwort) mit RSA und SHA-256 signieren, ohne sie zu verschlüsseln.
3. Wähle als Benutzerkennung (NameID) eine, die sich nie ändert und nie wiederverwendet wird. Temporäre Kennungen (`transient`) werden abgelehnt.
4. Öffne im Panel **SAML 2.0 (Firmen- oder Clubkonten)**. Füge die **Anmelde-URL**, die **Entitäts-ID des Anbieters** und das **Signaturzertifikat** ein und drücke **SAML speichern**. Das Panel zeigt den SHA-256-Fingerabdruck und das Ablaufdatum des Zertifikats zum Vergleich.
5. Verknüpfe das Konto wie im vorherigen Abschnitt mit **SAML verknüpfen**.

Wenn du die Entitäts-ID des SAML-Anbieters oder die Microsoft-Anwendungs-ID änderst oder einen Anbieter entfernst, werden seine Verknüpfungen gelöscht und müssen neu angelegt werden. Beim Erneuern des Zertifikats bleiben sie erhalten.

## Wenn etwas nicht klappt

| Was du siehst | Was zu tun ist |
| --- | --- |
| Google zeigt `redirect_uri_mismatch` | Der Client ist nicht vom Typ **Desktop app**. Erstelle einen neuen dieses Typs und speichere ihn im Panel. |
| Microsoft zeigt `AADSTS50011` oder meldet eine ungültige Umleitungs-URI | Vergleiche die registrierte URI Zeichen für Zeichen mit der im Panel und prüfe, dass sie unter **Mobil- und Desktopanwendungen** steht. |
| Microsoft meldet, dass die Anwendung keine persönlichen Konten unterstützt | Registriere sie erneut mit **Nur persönliche Konten**. |
| Das Panel meldet **Die föderierte Anmeldung konnte nicht abgeschlossen werden.** | Die Seite erklärt darunter die Ursache. Steht dort, dass das Konto nicht verknüpft ist, melde dich mit der PIN an und folge [Konto verknüpfen und testen](#konto-verknüpfen-und-testen). |
| Das Panel verlangt, `localhost` zu öffnen | Öffne `http://localhost:8789/` statt `127.0.0.1`. |
| **2. Konto verknüpfen** oder eine Schaltfläche fehlt | Melde dich mit der PIN an und speichere zuerst diesen Anbieter. |
| Du hast das Google-Geheimnis verloren | Drücke im Client **Add Secret**, speichere das neue im Panel und lösche das alte bei Google. |

Sende das Google-Geheimnis nicht per E-Mail oder Chat. Das Panel speichert es verschlüsselt und zeigt es nicht erneut an.
