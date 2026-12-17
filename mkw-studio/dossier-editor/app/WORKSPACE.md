# Dossier-Arbeitsbereich

Über das Plus öffnest du alle Bausteine. Die Symbole darunter führen zu Text, Bildern, Tabellen und Dossierbausteinen. Klicke für das Einfügen nach dem gewählten Abschnitt oder ziehe den Baustein an die gewünschte Stelle. Die Pluszeichen zwischen Abschnitten legen den Einfügeort fest. Über den Griff oder das Aktionsmenü änderst du die Reihenfolge.

In schmalen Fenstern liegt die Werkzeugleiste unten. Über «Bearbeiten» und «PDF» wechselst du die Ansicht. Die Titelseite bleibt an erster Stelle.

`editor-arrange.mjs` verwaltet die Zeigerinteraktion und markiert die Drop-Position. Nur beim Ablegen wird der bestehende Undo-/Speicherpfad des Editors einmal aufgerufen. Der Service-Worker-Stand enthält das neue Modul. Die Browserprüfung deckt Einfügen ans Ende, an den Anfang und in ein leeres Dokument, Verschieben, Undo/Redo, lokalen Entwurf und schmale Ansichten ab.

## Aufbau und Druckvorlage

Bearbeitung und PDF-Vorschau teilen sich den Platz gleichmässig. Rechts liegen die Bausteinaktionen und die Gliederung. Den Griff dazwischen kannst du ziehen, mit den Pfeiltasten verschieben oder mit einem Doppelklick zurücksetzen. Im Footer findest du die Übersicht, die Prüfung und den PDF-Export. «PDF exportieren» öffnet Qualität, Dateigrösse, Schriftsatz, Download und Ansicht im PDF-Reader.

Tabellen verwenden editierbare Kopf- und Inhaltszellen ohne zweite Kartenumrandung. Die Körperspalten der Management Summary können auch ohne gedruckte Kopfzeile verwendet werden. Neue vollständige Dossiers verwenden die wiederkehrenden Abschnitte der Vorlagen; gespeicherte Dossiers behalten ihre ursprünglichen Blöcke. Bilder können direkt auf Bildblöcke oder als neue Blöcke eingefügt werden. Ein Drop mit mehreren Bildern lässt sich gemeinsam rückgängig machen.

Die A4-Vorlage verwendet gemessene Proportionen aus den Referenzdossiers; Originalbilder und Originaltexte sind nicht Teil des Tools. Portraits verwenden einen quadratischen Ausschnitt innerhalb einer Kreisform und wechseln die Seiten. Der Titelseitenwinkel und die Logos ändern weder das zugeschnittene Grundbild noch dessen editierbare Fokuskoordinaten.

Jedes im Editor geöffnete Projekt hat eine feste Titelseite. Fehlt sie in einer älteren Datei, ergänzt sie der Editor beim Öffnen, ohne vorhandene Inhalte zu entfernen. Eine noch leere Titelseite erscheint mit dem Dossiertitel oder «Ohne Titel». Die PDF-Ansicht folgt dem Cursor über Seiten hinweg; sie nutzt den Text des aktuellen PDF-Stands, ohne den Eingabefokus zu ändern.

### Textsatz

Der PDF-Viewer zeigt die tatsächlich gesetzten Zeilen und folgt standardmässig der Schreibstelle. Die Bausteine enthalten keine zweite Textansicht. Automatische Trennstriche und Zeilenumbrüche der PDF-Engine verändern die Textquelle nicht. Zeilen- und Absatzumbrüche lassen sich über die Werkzeugleiste oder mit Umschalt+Enter bzw. Enter setzen. Der Wortschutz ist für das gesamte Dossier wirksam und wird mit der Projektdatei gespeichert; bei Bedarf lässt er sich am selben Wort wieder entfernen.

### Arbeitsmodus und Navigation

Die angedockte Übersicht ist 390 px breit. In kleineren Fenstern öffnet sie sich über dem Dokument. Escape schliesst die Ausgabe. Ein Klick in der PDF-Vorschau springt zum nächstgelegenen vorhergehenden Abschnitt des zuletzt gesetzten Dokuments.

Die Übersicht führt zu einem Abschnitt und zeigt dessen verfügbare PDF-Seite. «+» zwischen Abschnitten öffnet die Suche nach einem Baustein genau an dieser Position; «Am Ende einfügen» ist bewusst separat. Manuelles PDF-Blättern pausiert die Cursornachführung, «Zur Schreibstelle» nimmt sie wieder auf. Die Markierung ist Teil der Oberfläche und gelangt nicht in den Export.

Dateiaktionen sind gebündelt. Die Einstellungen auf der Vorlagenauswahl gelten als Standard für neue Projekte, nicht rückwirkend für gespeicherte Dossiers. Ein eigener Titel auf der Titelseite bleibt beim Umbenennen des Projekts erhalten. Geschlossene Dokumentprüfung zeigt Fehler und Warnungen. Ungültige CHF-Entwürfe lassen sich im betroffenen Feld korrigieren oder mit Escape verwerfen; PDF-Ausgabe bleibt bis dahin gesperrt. Beim Ziehen benennt der Editor das Ziel und bietet direkt danach Rückgängig an.

### Kurzer Release-Check

Öffne ein leeres und ein vorhandenes Dossier. Prüfe, dass die Titelseite zuerst steht, und setze den Cursor in einem langen Absatz an eine Stelle auf einer späteren PDF-Seite und prüfe, dass die Vorschau dorthin folgt. Beim PDF-Download muss derselbe Umbruch sichtbar bleiben. Prüfe abschliessend in einem Bildblock den Austausch per Datei-Drop und in der Management Summary eine Änderung an der Tabelle.

### Seitenleisten und Bausteine
Die beiden Öffner im Arbeitsbereich bleiben auch bei geschlossenen Seitenleisten sichtbar. In breiten Ansichten lassen sich beide Leisten öffnen; bei weniger Platz teilen sie sich den Platz. Die Felder der Bausteine bleiben sichtbar, einschliesslich Seitenfluss. Nur Zusatzwerkzeuge wie das Aktionsmenü sind optional aufklappbar.
Gliederung und Bausteinliste sind getrennte Bereiche mit jeweils einer Scrollfläche. Bei wenig Höhe scrollt die Suche mit den Bausteinen.

Die beiden Budgetspalten haben für Einnahmen und Ausgaben gemeinsame, direkt im Tabellenkopf bearbeitbare Titel. Die bisherigen Titel «Position» und «Betrag CHF» bleiben Standard, auch für alte Dateien.

Textzellen brechen automatisch um; Enter erzeugt auch im finalen PDF einen gezielten Zeilenumbruch. CHF-Beträge bleiben einzeilig.

**Ihr Kontakt:** Die Büroadresse links ist fest. Die Kontaktperson rechts lässt sich pro Dossier bearbeiten. «Als Vorgabe speichern» übernimmt die Angaben für neue Kontaktblöcke in diesem Browser, ohne bestehende Dossiers zu ändern. Zum Löschen der Vorgabe das Feld leeren und erneut speichern.

**Titelseite:** Die Bildmaske übernimmt die Form des Winkels auf den Innenseiten, um 3 mm nach unten versetzt. Darin wird das Hintergrundbild mit unverändertem Ausschnitt horizontal gespiegelt. Der weisse Aussenschein entspricht dem Designer. Zwischen Titel und Untertitel liegen beim Fotocover 14 pt Abstand. Der Titel hat einen Grundlinienabstand von 100 % der Schriftgrösse.

### Wiederkehrende Sponsoring-Dossiers

- Unter Datei → Als Vorlage speichern sicherst du Text, Bilder und Dokumenteinstellungen in diesem Browser. Unter Datei → Neu öffnest du eine unabhängige Kopie. Sichere wichtige Inhalte zusätzlich als .dossier-Datei.
- Ein gespeicherter Kontakt wird für neue Dossiers und Vorlagenkopien eingesetzt. Bei einer bestehenden Datei bleibt der eingetragene Kontakt erhalten.
- Bei Kurzbeschrieb und Antrag gilt der Standardtext für den Bausteintyp. Bei Textabschnitten gilt er für den gleichnamigen Abschnitt. Bereits eingetragene Texte bleiben erhalten.
- Das Inhaltsverzeichnis sammelt gesetzte Überschriften im PDF automatisch. Ändere bei Bedarf Titel, tiefste Ebene und Seitenzahlanzeige. Die PDF-Seiten zählen ab der Titelseite.
- Eine Bildergalerie nimmt bis zu 20 Bilder auf. Wähle zwei oder drei Spalten, ändere die Reihenfolge mit den Pfeilen und ergänze pro Bild einen Alternativtext. Legende und Bildnachweis gelten für die gesamte Galerie.
- Markiere Fliesstext, um ihn fett, kursiv oder in der unter Dokumenteinstellungen gewählten Akzentfarbe hervorzuheben. Überschriften behalten die für ihren Hintergrund vorgesehene Farbe.
