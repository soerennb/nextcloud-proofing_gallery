# Fotobox-Event durchführen

Diese Anleitung begleitet ein Fotobox-Event von der Vorbereitung bis zum
Aufräumen. Die [Fotobox-Anbindung](fotobox-integration.md) beschreibt die
Schnittstelle, die die Kiosk-Software aufruft; hier geht es darum, was die
Menschen tun, die das Event betreuen.

## Was du brauchst

- Ein Nextcloud-Konto für die Fotobox, am besten ein eigenes, das Galerien und
  öffentliche Links anlegen darf und einen beschreibbaren Ordner für Events hat.
- Ein **App-Passwort** für dieses Konto: In Nextcloud unter **Persönliche
  Einstellungen → Sicherheit → Geräte & Sitzungen** einen Namen wie „Fotobox“
  eingeben und **Neues App-Passwort erstellen** wählen. In der Kiosk-Software
  trägst du Kontoname und App-Passwort ein, nie das Anmeldepasswort des Kontos.
- Kiosk-Software, die die Fotobox-Schnittstelle spricht, ein per HTTPS
  erreichbares Nextcloud und eine korrekte externe Adresse in Nextcloud
  (`overwrite.cli.url` und Proxy-Einstellungen), denn die QR-Codes zeigen auf
  diese Adresse.
- Für Kameras, die direkt hochladen: Eine Administratorin oder ein Administrator
  schaltet **Uploads direkt aus der Kamera erlauben** unter **Administrationseinstellungen →
  Zusätzliche Einstellungen → Proofing Gallery → Limits und Freigaben** ein.

## Vor dem Event

1. Im Studio **Neue Galerie → Fotobox** wählen. Veranstaltungstitel,
   Zielordner und Design festlegen; unter **Zugangseinstellungen** bei Bedarf
   Galerie-Passwort oder Ablaufdatum setzen.
2. **Erstellen und veröffentlichen** wählen. Die Galerie ist sofort öffentlich
   und zeigt einen Wartebildschirm, bis das erste Foto ankommt.
3. **Konfiguration kopieren** oder **Konfiguration herunterladen** und in die
   Kiosk-Software laden. Die Datei enthält Galerie- und Upload-Adressen, aber
   keine Passwörter.
4. Ein Testfoto aus der Fotobox hochladen. Unter **Galerieeinstellungen →
   Teilen → Kiosk & Live Push** zeigt **Verbindung** dann **Bereit für
   Uploads**, und **Letzter Upload** wechselt von **Noch keine Fotos** auf die
   Zeit des Testfotos. Den QR-Code des Fotos mit dem Handy scannen und prüfen,
   dass er das Foto öffnet; das Testfoto danach in Nextcloud Dateien löschen.
5. Den QR-Code der Galerie aus demselben Bereich ausdrucken oder anzeigen, für
   Gäste, die alle Fotos durchsehen möchten.

Kiosk-Software, die Foto-Links vor dem Upload unterstützt, druckt den QR-Code
eines Fotos sofort, auch offline. Wer ihn zu früh scannt, sieht einen
Wartehinweis; das Foto öffnet sich von selbst, sobald es angekommen ist.

## Kamera-Uploads (Live Push)

Eine Kamera oder Tethering-Software, die HTTPS-`PUT`-Anfragen senden kann, lädt
direkt in die Galerie. Unter **Kiosk & Live Push → Kamera-Uploads** einen
**Kameranamen** und optional einen **Zielunterordner** eintragen und **Kamera-
Zugang erstellen** wählen. Das Zugriffstoken erscheint nur einmal: Mit
**Kamera-Einrichtung kopieren** übernehmen und in die Kamera-Software
eintragen. Das Token kann nur in diese Galerie hochladen; Auflisten,
Herunterladen und Löschen sind nicht möglich. Lege pro Kamera einen eigenen
Zugang an, dann lässt sich jede Kamera einzeln trennen. **Technische Details**
zeigt Upload-Adresse und Protokoll für alle, die die Kamera einrichten; das
[Administrationshandbuch](administrationshandbuch.md#live-push) beschreibt das
Protokoll vollständig.

## Während des Events

- Bildschirme mit der Galerie aktualisieren sich alle fünf Sekunden; neue Fotos
  erscheinen normalerweise innerhalb von zehn Sekunden. Solange die Fotobox live
  ist, öffnet die Kundenseite mit den neuesten Fotos und einem **Live**-Hinweis
  statt mit einem bildschirmfüllenden Titelbild.
- **Kiosk & Live Push** zeigt, wann die Fotobox zuletzt hochgeladen hat. Bleiben
  Uploads aus, zuerst Netzwerkverbindung und Upload-Warteschlange der Fotobox
  prüfen. Kiosk-Software mit Offline-Warteschlange behält die Fotos und sendet
  sie, sobald sie wieder online ist.
- Ein unerwünschtes Foto in Nextcloud Dateien löschen; es verschwindet bei der
  nächsten Aktualisierung aus der Galerie.
- Ist ein Kamera-Token in falsche Hände geraten, **Kamera trennen** oder ein
  **neues Zugriffstoken erstellen**; Uploads mit dem alten Token enden sofort.

## Nach dem Event

1. Nicht mehr benötigte Kameras trennen und das App-Passwort der Fotobox unter
   **Persönliche Einstellungen → Sicherheit** widerrufen, wenn das Konto nicht
   bald wieder gebraucht wird.
2. Die Galerie veröffentlicht lassen, solange Gäste ihre Fotos herunterladen
   sollen. Ein Ablaufdatum beendet den Zugang automatisch.
3. Danach die Galerie archivieren: Ihre öffentlichen Links funktionieren nicht
   mehr, die Dateien bleiben im Nextcloud-Ordner.
4. Wird die Galerie nicht mehr gebraucht, im Archiv **Endgültig löschen…**
   wählen, auf Wunsch samt Event-Ordner; siehe
   [Galerie endgültig löschen](benutzerhandbuch.md#galerie-endgültig-löschen).
   Für das nächste Event eine neue Galerie anlegen; die Kiosk-Software nutzt
   dann auch eine neue Event-ID.
