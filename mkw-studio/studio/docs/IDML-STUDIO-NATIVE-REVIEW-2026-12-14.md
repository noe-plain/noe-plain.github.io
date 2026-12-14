# IDML-Texte, Rechtecke und Reihen in InDesign · 14. Dezember 2026

Geprüft wurde der [separate Exportkandidat `725dd10`](https://github.com/noe-plain/noe-plain.github.io/commit/725dd1035c88798fce1d3132ed0f933c5485adb8) in Adobe InDesign 2026, Version 21.6.0.57. Der [GitHub-Gesamtlauf des Kandidaten](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48529728315) und der [Nachweis vom 10. Dezember](https://github.com/noe-plain/noe-plain.github.io/blob/a7a20cdb9313e2905abd2659267d1aaac9a5c011/mkw-studio/studio/docs/IDML-STUDIO-NATIVE-REVIEW-2026-12-10.md) dokumentieren Paketprüfungen und den Einseiten-Export. Der Kandidat verwendet `static/studio-idml.js` für die Auswahl exportierbarer Objekte und `static/idml-package.js` für den Packaufbau.

## Tatsächlicher InDesign-Rundlauf

| Eigene Testdatei | SHA-256 | Ergebnis |
| --- | --- | --- |
| INDD-Kopie vom 10. Dezember | `9b1232a2384abca255f81513e739304dcd844da53be4a7897b9523776e0e5e7b` | InDesign öffnete die separat gesicherte Kopie. Eine Seite, vier Textrahmen und zwei eingebettete Bilder. «Nachhall» und der verschobene Bildausschnitt waren vorhanden. |
| IDML mit allen Designer-Reihen | `fc5fc92750e04ca49f63eaf58b12e60eca56b8c1167d0dcdbec3b228ca5b4472` | Zwei Seiten auf zwei Druckbögen, jeweils 600 × 750 pt. Fünf native Texte ohne Überlauf, drei eingebettete Grafiken, drei native Rechtecke auf Seite 1. |
| IDML nur für Reihe 02 | `cc68f5dd1b26f882fd9889aa1e1ea4cd1d1ef2f4200f9a67f279fb3874794e45` | Eine Seite mit dem Text «Nur zweite Reihe» und einem eingebetteten Raster für die gerundete Form. |
| Neue INDD und separat wieder geöffnete Kopie | `e357e22247c4c27499d7a6d2de899b5322d358e11bfecd914edcefa485623497` | «Nachhall» auf Seite 1, «Zweite Reihe OK» auf Seite 2 und die bearbeitete Vektorform blieben gespeichert. |

Der Akzent auf Seite 1 war ein Rechteck ohne Bildinhalt. In InDesign wurde seine Füllung von RGB 189/84/42 in RGB 21/46/58 geändert und die Form um 3 pt nach rechts und 2 pt nach unten verschoben. Die native Prüfung nach der Wiederöffnung bestätigte die Grenzen `63.5,48,67.25,69` pt und die neue Füllung. InDesign öffnete die erste Sicherungskopie trotz einer AppleEvent-Zeitüberschreitung. Die anschliessende Abfrage identifizierte die geöffnete Kopie anhand ihres Pfads und bestätigte die Änderung. Für den weiteren Rundlauf wurde der System-Dateiöffner verwendet. Geprüft wurden eigene Testkopien.

## FD-Export mit zwei Formaten

Ein eigenes FD-Projekt mit einer synthetischen Grafik und Text wurde im Studio über den Speicherdialog als IDML exportiert. SHA-256 `36f0c0e64b62e536a11c43c99a40bf1e4f00c19af21476c1fce6ab7b0134bd06`. InDesign öffnete zwei Seiten in der Exportreihenfolge mit 810 × 1440 pt und 810 × 810 pt. Jede Seite enthielt ein eingebettetes Ganzseitenbild. Es gab null native Textrahmen und null eigenständige Formen. Das bestätigt die beiden Ausgabeformate im vorgesehenen Raster-Fallback. Die native Bearbeitbarkeit von FD-Texten, Bildern und Logos bleibt offen.

## Hauptzweig und Veröffentlichung

Am Prüfzeitpunkt lieferte GitHub Pages HTML, JavaScript und CSS bytegenau gemäss Hauptzweig `ad071ab` aus. [Pages-Bereitstellung](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48779805435).

Der letzte Studio-verändernde Commit `bd1d28b` hatte einen [grünen Lauf auf dem Prüfzweig](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48545039379) und einen [roten Hauptzweig-Lauf](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48548531091). In diesem meldete `material-workflow` einen nicht sichtbaren Sicherungshinweis und `settings-redesign` eine Zeitüberschreitung beim Wiki-Anker. Beide Suiten wurden auf dem aktuellen Hauptzweig lokal wiederholt und bestanden in Chromium und Firefox, je 2/2. Die Ursachen des älteren CI-Ausfalls bleiben offen.

## Sechs Perspektiven

| Persona | Feedback oder Prüfung | Status |
| --- | --- | --- |
| Neue Nutzerin | Die ausgewählte zweite Reihe öffnet als eigenständige Seite mit dem erwarteten Inhalt. | Gelöst im Testfall |
| Erfahrener InDesign-Designer | Text, Formposition und Füllfarbe lassen sich bearbeiten und überstehen den INDD-Rundlauf. | Gelöst für einfache Objekte |
| Senior UX-Experte | «Alle Reihen» und «Reihe 02» erzeugen die erwarteten Seiten und Inhalte. | Gelöst im Testfall |
| UI-Expertin | Die beiden Seiten behalten ihre Grösse. Komplexe Typografie und visuelle Treue weiterer Formate bleiben zu prüfen. | Offen |
| QA-Entwicklerin | Paket, Reihenanzahl, Objektarten und Rundlauf sind mit konkreten Testdateien nachvollziehbar. | Gelöst im Testumfang |
| Destruktiver Fehlersucher | Nach der Zeitüberschreitung war die Kopie geöffnet. Der System-Dateiöffner lieferte den anschliessenden Rundlauf. | Gelöst für den erfassten Fehlerfall |

F03 hat einen nativen Designer-Nachweis für die vorhandenen einfachen Objekte. FD hat jetzt einen nativen Öffnungsnachweis für zwei gerasterte Formate. Der nächste Freigabeschritt ist die separate native Bearbeitung einfacher FD-Objekte und die gezielte Integration des Kandidaten auf den aktuellen Studio-Stand. F04 wartet auf die separate Live-Freigabe.
