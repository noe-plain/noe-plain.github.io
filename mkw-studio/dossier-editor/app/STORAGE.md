# .dossier – Dateiformat und lokale Entwürfe

Die Projektdatei ist ein ZIP ohne Kompression auf Archivebene (Fotos sind bereits
komprimiert). Darin liegen das versionierte UTF-8-Dokument project.json und
höchstens eine Binärdatei pro Mediensumme. Die Originalbilder bleiben im Projekt
unverändert. Der Leser nimmt nur diese Einträge an, prüft zentrale und lokale
Header, CRC und Bildhash, verwirft unbekannte Formate sowie zusätzliche Dateien
und extrahiert nichts auf die Platte. Die Grössenlimits sind 128 MiB insgesamt,
4 MiB JSON und 50 MiB pro Bild. SVG-Import wartet auf eine ausdrücklich geprüfte
Normalisierung. Es werden keine Schriften eingepackt.

Der Browser-Entwurf speichert das Dokument und seine nach SHA-256 deduplizierten
Originalbilder atomar in zwei IndexedDB-Tabellen, ohne Cloud oder Server-Upload.
Textänderungen schreiben nur das Dokument; unveränderte, bereits geprüfte Bilder
werden nicht erneut gehasht oder kopiert. Entwürfe aus Version 1 bleiben lesbar
und werden erst beim nächsten erfolgreichen Speichern atomar migriert. Eine Revisionsprüfung
verhindert das stille Überschreiben durch einen zweiten Tab. «Speichern» und
«Speichern unter» in der Oberfläche bleiben separate Dateifunktionen. Der
Browser-Entwurf ist kein Backup und schützt nicht vor gelöschten Browserdaten.

Tests vom Ordner app aus:

    node --test dossier-model.test.mjs dossier-file.test.mjs
    NODE_PATH=../../studio/node_modules BROWSER_PATH=/pfad/zu/chromium node dossier-drafts.browser.cjs

Der Chromium-Test lädt eine echte Projektdatei herunter und öffnet sie wieder,
schliesst und öffnet den Tab, liest den Entwurf erneut und prüft konkurrierende
Schreibzugriffe und «Entwurf löschen». Der Node-Test verifiziert Mediendeduplikation
und die Ablehnung beschädigter Einträge. Der Browsertest prüft zudem die Migration, unveränderte Mediendaten,
Fehler-Rollback und das Entfernen nicht mehr referenzierter Bilder.

«Projekt herunterladen» startet den Download mit dem Projekttitel.
Unter «Dateioptionen» ändert «Speichern unter» nur den Dateinamen. «Dossier
duplizieren» lädt eine eigenständige Projektdatei mit neuer Dokument-ID
herunter; erst beim Öffnen dieser Datei wechselst du in die Kopie. Ein
Download ersetzt keine bestehende Datei automatisch, und JavaScript erhält
keine Bestätigung, ob der Browser ihn tatsächlich abgeschlossen hat. Darum
bleibt bei nicht gesichertem Browserentwurf die Schliesswarnung aktiv, auch
nach dem Start eines Downloads. Cloud-Speicherung und Schreiben in eine
verknüpfte Datei sind nicht Teil dieses Speichermodus.
