# Dossier-Arbeitsbereich

Links stehen die Dossier-Bausteine. Ein Klick hängt den Baustein an, Ziehen fügt ihn an der markierten Position ein. An den Griffpunkten eines Blocks lässt sich die Reihenfolge mit Maus oder Finger ändern. Auf Touchscreens ist das Symbol in der Werkzeugleiste der Griff zum Einfügen. Die beschrifteten Pfeiltasten am Block bieten dieselbe Funktion ohne Ziehen. Position und Inhalt bleiben im gespeicherten Entwurf und in der Projektdatei erhalten.

Auf schmalen Bildschirmen klappt «Elemente» auf; die PDF-Vorschau bleibt über das Dokument-Symbol erreichbar. Symbole haben kurze Tooltips und zugängliche Bezeichnungen. Die Titelseite bleibt an erster Stelle. Die neue Anordnung ändert keine PDF-Regeln, Vorlage oder Dokumentfarben.

`editor-arrange.mjs` verwaltet die Zeigerinteraktion und markiert die Drop-Position. Nur beim Ablegen wird der bestehende Undo-/Speicherpfad des Editors einmal aufgerufen. Der Service-Worker-Stand enthält das neue Modul. Die Browserprüfung deckt Einfügen ans Ende, an den Anfang und in ein leeres Dokument, Verschieben, Undo/Redo, lokalen Entwurf und schmale Ansichten ab.

## Aufbau und Druckvorlage

Im breiten Layout teilen sich Dokumentaufbau und PDF-Vorschau den Platz gleichmässig zwischen den beiden Seitenleisten. Bei weniger Platz schiebt das Raster die Ausgabefunktionen unter die Vorschau. Die Vorschau ist Teil der Arbeitsfläche, auch ohne den Sprung-Button. Neue Bearbeitungen werden gebündelt; währenddessen bleibt die vorherige PDF-Seite sichtbar. Der Sprung zum PDF sitzt am Block und erscheint, sobald die Engine eine Position für diesen Block geliefert hat.

Tabellen verwenden editierbare Kopf- und Inhaltszellen ohne zweite Kartenumrandung. Die Körperspalten der Management Summary können auch ohne gedruckte Kopfzeile verwendet werden. Neue vollständige Dossiers verwenden die wiederkehrenden Abschnitte der Vorlagen; gespeicherte Dossiers behalten ihre ursprünglichen Blöcke. Bilder können direkt auf Bildblöcke oder als neue Blöcke eingefügt werden. Ein Drop mit mehreren Bildern lässt sich gemeinsam rückgängig machen.

Die A4-Vorlage verwendet gemessene Proportionen aus den Referenzdossiers; Originalbilder und Originaltexte sind nicht Teil des Tools. Portraits verwenden einen quadratischen Ausschnitt innerhalb einer Kreisform und wechseln die Seiten. Der Titelseitenwinkel und die Logos ändern weder das zugeschnittene Grundbild noch dessen editierbare Fokuskoordinaten.

Jedes im Editor geöffnete Projekt hat eine feste Titelseite. Fehlt sie in einer älteren Datei, ergänzt sie der Editor beim Öffnen, ohne vorhandene Inhalte zu entfernen. Eine noch leere Titelseite erscheint mit dem Dossiertitel oder «Ohne Titel». Die PDF-Ansicht folgt dem Cursor über Seiten hinweg; sie nutzt den Text des aktuellen PDF-Stands, ohne den Eingabefokus zu ändern.

### Textsatz

Der PDF-Viewer zeigt die tatsächlich gesetzten Zeilen und folgt standardmässig der Schreibstelle. Die Bausteine enthalten keine zweite Textansicht. Automatische Trennstriche und Zeilenumbrüche der PDF-Engine verändern die Textquelle nicht. Zeilen- und Absatzumbrüche lassen sich über die Werkzeugleiste oder mit Umschalt+Enter bzw. Enter setzen. Der Wortschutz ist für das gesamte Dossier wirksam und wird mit der Projektdatei gespeichert; bei Bedarf lässt er sich am selben Wort wieder entfernen.

### Arbeitsmodus und Navigation

Desktop zeigt zwei gleich breite Arbeitsbereiche. Je nach Fensterbreite sind beide Seitenleisten, eine davon oder nur überlagerte Leisten sinnvoll; angedockte Leisten bleiben 390 px breit. Bei schmalen Fenstern wechseln «Bearbeiten» und «PDF» zwischen den Bereichen. Die Entscheidung hängt von der Fensterbreite ab, nicht vom Gerätetyp.

Die Übersicht führt zu einem Abschnitt und zeigt dessen verfügbare PDF-Seite. «+» zwischen Abschnitten öffnet die Suche nach einem Baustein genau an dieser Position; «Am Ende einfügen» ist bewusst separat. Manuelles PDF-Blättern pausiert die Cursornachführung, «Zur Schreibstelle» nimmt sie wieder auf. Die Markierung ist Teil der Oberfläche und gelangt nicht in den Export.

Dateiaktionen sind gebündelt. Die Einstellungen auf der Vorlagenauswahl gelten als Standard für neue Projekte, nicht rückwirkend für gespeicherte Dossiers. Ein eigener Titel auf der Titelseite bleibt beim Umbenennen des Projekts erhalten. Geschlossene Dokumentprüfung zeigt Fehler und Warnungen. Ungültige CHF-Entwürfe lassen sich im betroffenen Feld korrigieren oder mit Escape verwerfen; PDF-Ausgabe bleibt bis dahin gesperrt. Beim Ziehen benennt der Editor das Ziel und bietet direkt danach Rückgängig an.

### Kurzer Release-Check

Öffne ein leeres und ein vorhandenes Dossier. Prüfe, dass die Titelseite zuerst steht, und setze den Cursor in einem langen Absatz an eine Stelle auf einer späteren PDF-Seite und prüfe, dass die Vorschau dorthin folgt. Beim PDF-Download muss derselbe Umbruch sichtbar bleiben. Prüfe abschliessend in einem Bildblock den Austausch per Datei-Drop und in der Management Summary eine Änderung an der Tabelle.

### Seitenleisten und Bausteine
Die beiden Öffner im Arbeitsbereich bleiben auch bei geschlossenen Seitenleisten sichtbar. In breiten Ansichten lassen sich beide Leisten öffnen; bei weniger Platz teilen sie sich den Platz. Die Felder der Bausteine bleiben sichtbar, einschliesslich Seitenfluss. Nur Zusatzwerkzeuge wie das Aktionsmenü sind optional aufklappbar.
Übersicht und Bausteinliste rollen bei langer Auswahl separat; die Überschriften und die Such- und Einfügeaktionen bleiben ausserhalb der jeweiligen Scrollfläche.

Die beiden Budgetspalten haben für Einnahmen und Ausgaben gemeinsame, direkt im Tabellenkopf bearbeitbare Titel. Die bisherigen Titel «Position» und «Betrag CHF» bleiben Standard, auch für alte Dateien.

Textzellen brechen automatisch um; Enter erzeugt auch im finalen PDF einen gezielten Zeilenumbruch. CHF-Beträge bleiben einzeilig.

**Ihr Kontakt:** Die Büroadresse links ist fest. Die Kontaktperson rechts lässt sich pro Dossier bearbeiten. «Als Vorgabe speichern» übernimmt die Angaben für neue Kontaktblöcke in diesem Browser, ohne bestehende Dossiers zu ändern. Zum Löschen der Vorgabe das Feld leeren und erneut speichern.

**Titelseite:** Die Bildmaske übernimmt dieselben A4-Koordinaten wie der Winkel auf den Innenseiten. Darin wird das Hintergrundbild mit unverändertem Ausschnitt horizontal gespiegelt. Beide Diagonalen erhalten einen leichten Schein. Der Titel hat einen Grundlinienabstand von 100 % der Schriftgrösse.
