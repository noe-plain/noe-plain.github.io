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

«PDF-Zeilen» zeigt die tatsächlich gesetzten Zeilen der aktuellen Textseite. Ein Klick setzt den Cursor an diese Textstelle. Der PDF-Viewer bleibt die massgebliche Ansicht für Schrift, Abstände und Seitengrösse. Automatische Trennstriche und Zeilenumbrüche der PDF-Engine verändern die Textquelle nicht. Zeilen- und Absatzumbrüche lassen sich über die Werkzeugleiste oder mit Umschalt+Enter bzw. Enter setzen. Der Wortschutz ist für das gesamte Dossier wirksam und wird mit der Projektdatei gespeichert; bei Bedarf lässt er sich am selben Wort wieder entfernen.

### Kurzer Release-Check

Öffne ein leeres und ein vorhandenes Dossier. Prüfe, dass die Titelseite zuerst steht, und springe bei einem langen Absatz über «PDF-Zeilen» in die Mitte einer späteren Seite. Beim PDF-Download muss derselbe Umbruch sichtbar bleiben. Prüfe abschliessend in einem Bildblock den Austausch per Datei-Drop und in der Management Summary eine Änderung an der Tabelle.
