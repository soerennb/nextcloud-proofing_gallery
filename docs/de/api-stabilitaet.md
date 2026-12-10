# API-Stabilität und Abkündigung

Ab Version 1.0 folgt Proofing Gallery für die hier aufgeführten Schnittstellen
der [semantischen Versionierung](https://semver.org/lang/de/). Eine inkompatible
Änderung an einer davon erfordert eine neue Hauptversion oder eine neue
API-Version und wird nach den unten beschriebenen Regeln angekündigt. Alles
andere ist intern und kann sich in jeder Version ändern.

## Stabile Schnittstellen

| Schnittstelle | Was zugesagt ist | Referenz |
| --- | --- | --- |
| Fotobox-Kiosk-API v1 | `/ocs/v2.php/apps/proofing_gallery/api/v1/kiosk/…`: Pfade, Methoden, Authentifizierung, Anfragefelder, Antwortfelder unter `ocs.data`, Statuscodes, `schemaVersion` sowie die Wiederholungsregeln für `eventId` und `photoId` | [Fotobox-Anbindung](fotobox-integration.md), [OpenAPI](../api/kiosk-v1.yaml) |
| Agenten-API v1 | `/ocs/v2.php/apps/proofing_gallery/api/v1/agent/…`: Pfade, Methoden, Antwortfelder unter `ocs.data`, Statuscodes, die Idempotenz-Anfrage-ID und die Revisionsprüfung bei Zustandsänderungen | [Administrationshandbuch](administrationshandbuch.md#agenten--und-automations-api) |
| Live-Push-Upload | `PUT /apps/proofing_gallery/live-push/upload?filename=…` mit `Authorization: Bearer <token>`, der rohe Anfrageinhalt sowie die Statuscodes 201, 401, 422, 423 mit `Retry-After` und 429 aus Nextclouds Ratenbegrenzung | [Administrationshandbuch](administrationshandbuch.md#live-push) |
| Kundenlinks | Öffentliche Galerielinks (`/s/<token>`), ihre Formen `?photo=<fileId>` und `?kioskPhoto=<photoId>` sowie Galerie-URLs auf eigenen Domains öffnen dieselbe Galerie oder dasselbe Foto, solange der Link gültig ist; gedruckte QR-Codes verlassen sich darauf | [Benutzerhandbuch](benutzerhandbuch.md) |
| Flow | Die Galerie-Entität, ihr Änderungsereignis und die Operationen `archive`, `restore`, `complete`, `publish` und `revoke`, damit gespeicherte Flow-Regeln weiter funktionieren | [Administrationshandbuch](administrationshandbuch.md#integration-in-den-nextcloud-kosmos) |
| Zugangsdaten | Live-Push-Tokens, Kiosk-App-Passwörter und bestehende öffentliche Links bleiben über Updates hinweg gültig, solange ihr Eigentümer sie nicht erneuert oder widerruft | — |

## Interne Schnittstellen

Folgendes gehört nicht zur Zusage und kann sich in jeder Version ändern:

- alle anderen Routen unter `/apps/proofing_gallery/`, auch die JSON-Endpunkte
  des Studios und der öffentlichen Galerien (`/apps/proofing_gallery/public/…`),
- die Routen der Dateien-Integration `/ocs/v2.php/apps/proofing_gallery/api/v1/files/…`,
  die nur die Dateien-Aktionen der App selbst aufrufen,
- PHP-Klassen, Dienste und Ereignisse, das Datenbankschema, Hintergrundaufträge,
  Metadatenschlüssel in Dateien, HTML-Struktur, CSS-Klassen und
  Übersetzungstexte,
- die lesbaren `message`-Texte von Fehlerantworten; Statuscodes und
  maschinenlesbare `code`-Werte sind stabil, soweit sie dokumentiert sind,
- das experimentelle Context-Agent-Modul unter `integrations/context_agent/`,
- Exportdateien wie CSV, Dateinamenlisten und Kontaktbögen: Neue Spalten
  können hinzukommen; bestehende Spalten behalten ihre Bedeutung, mehr wird
  nicht zugesagt.

## Kompatible Änderungen

Neben- und Fehlerbehebungsversionen dürfen stabile Schnittstellen erweitern.
Clients müssen damit umgehen können:

- neue Endpunkte, neue optionale Anfragefelder und neue Antwortfelder,
- neue Werte in Feldern, die als offene Liste dokumentiert sind, etwa
  Fähigkeiten (`capabilities`),
- neue maschinenlesbare Fehlercodes für neue Ablehnungsgründe; einen
  unbekannten Code anhand seines HTTP-Status behandeln,
- zusätzliche HTTP-Header und eine andere Reihenfolge der Felder in
  JSON-Objekten,
- Ablehnungen, die aus Nextcloud- oder Administrationsrichtlinien folgen, etwa
  ein verlangtes Freigabepasswort, ein maximales Ablaufdatum oder eine
  deaktivierte Funktion.

Unbekannte Antwortfelder ignorieren, statt die Antwort abzulehnen.

## Inkompatible Änderungen

Diese Änderungen sind inkompatibel und kommen nur mit einer neuen Hauptversion
oder einer neuen API-Version (`v2` neben `v1`):

- einen Endpunkt, Parameter oder ein Antwortfeld entfernen oder umbenennen,
- Typ oder Bedeutung eines Feldes ändern oder ein optionales Feld zur Pflicht
  machen,
- für eine dokumentierte Situation einen anderen Statuscode liefern,
- Wiederholungs- oder Idempotenzregeln ändern,
- neue Authentifizierung verlangen oder bestehende Zugangsdaten ungültig machen,
- das Format von Kundenlinks ändern oder eine Flow-Operation entfernen.

Sicherheitskorrekturen sind die Ausnahme: Jede Version darf Eingaben oder
Anfragen ablehnen, die bisher angenommen wurden, wenn das Annehmen unsicher war.
Das Änderungsprotokoll nennt eine solche Änderung in einem eigenen
Sicherheitshinweis.

Die unterstützten Nextcloud- und PHP-Versionen folgen dem Lebenszyklus von
Nextcloud. Eine Version nicht mehr zu unterstützen, die Nextcloud selbst nicht
mehr pflegt, ist keine inkompatible Änderung dieser App.

## Abkündigung

1. Eine abgekündigte Schnittstelle bleibt verfügbar und wird in dieser
   Dokumentation und im Änderungsprotokoll gekennzeichnet, zusammen mit ihrem
   Ersatz und der frühesten Version, die sie entfernen darf.
2. Abgekündigte HTTP-Endpunkte senden einen `Deprecation`-Header und, sobald
   ein Entfernungsdatum feststeht, einen `Sunset`-Header.
3. Entfernt wird erst in einer späteren Hauptversion und frühestens sechs Monate
   nach der ersten Version, die die Abkündigung angekündigt hat.
4. Eine neue API-Version läuft mindestens dieselben sechs Monate neben der
   vorherigen.

Versionen vor 1.0 geben diese Zusage nicht; ihr Änderungsprotokoll führt
inkompatible Änderungen als Upgrade-Hinweise auf.
