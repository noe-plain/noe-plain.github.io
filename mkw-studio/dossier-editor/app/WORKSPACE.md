# Dossier-Arbeitsbereich

Links stehen die Dossier-Bausteine. Ein Klick hängt den Baustein an, Ziehen fügt ihn an der markierten Position ein. An den Griffpunkten eines Blocks lässt sich die Reihenfolge mit Maus oder Finger ändern. Auf Touchscreens ist das Symbol in der Werkzeugleiste der Griff zum Einfügen. Die beschrifteten Pfeiltasten am Block bieten dieselbe Funktion ohne Ziehen. Position und Inhalt bleiben im gespeicherten Entwurf und in der Projektdatei erhalten.

Auf schmalen Bildschirmen klappt «Elemente» auf; die PDF-Vorschau bleibt über das Dokument-Symbol erreichbar. Symbole haben kurze Tooltips und zugängliche Bezeichnungen. Die Titelseite bleibt an erster Stelle. Die neue Anordnung ändert keine PDF-Regeln, Vorlage oder Dokumentfarben.

`editor-arrange.mjs` verwaltet die Zeigerinteraktion und markiert die Drop-Position. Nur beim Ablegen wird der bestehende Undo-/Speicherpfad des Editors einmal aufgerufen. Der Service-Worker-Stand enthält das neue Modul. Die Browserprüfung deckt Einfügen ans Ende, an den Anfang und in ein leeres Dokument, Verschieben, Undo/Redo, lokalen Entwurf und schmale Ansichten ab.
