# F03 · FD-Typografie am 2. Januar 2027

Ausgangspunkt war `455bea1`. [Studio-Prüfungen](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52270230773) und [Pages](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52270228345) waren erfolgreich. Acht Live-Dateien stimmten bytegenau mit dem Hauptzweig überein. GitHub meldete keine offenen Issues.

Das [Textmodell](../static/idml-text-model.js) übernimmt die gemessenen Zeilenanfänge. Die [Objektzuordnung](../static/studio-idml-objects.mjs) erweitert den Rahmen bei Bedarf in den verfügbaren linken Rand. Die rechte Kante bleibt fest. Der [Paketschreiber](../static/idml-package.js) schreibt den Einzug für die erste und die folgenden Zeilen als native Absatzwerte und prüft die Rahmenbreite. Der Text bleibt ein zusammenhängender Textrahmen. Bei einem gedrehten Rahmen oder fehlendem Platz am linken Rand gilt die bisherige Positionierung. Ab der zweiten Zeile eines Absatzes teilt InDesign den linken Einzug.

## Veröffentlichung

Der [Code](https://github.com/noe-plain/noe-plain.github.io/commit/5215be7fcb45f837ee814e56ad7824db50573c8d) liegt auf main. [Chromium, Firefox, Windows-ZIP und Studio](https://github.com/noe-plain/noe-plain.github.io/actions/runs/53312539175) und [GitHub Pages](https://github.com/noe-plain/noe-plain.github.io/actions/runs/53314062025) waren erfolgreich. Die acht Live-Dateien stimmen mit dem Commit überein. Die FD-IDML aus dem Live-Download ist bytegleich mit dem in InDesign geprüften Paket.

## Native Prüfung

InDesign 2026 (21.6.0.57) öffnete den Browserexport der FD-Vorlage mit 810 × 1440 pt und 810 × 810 pt. Je Seite drei Absätze, vier Zeilen, kein Übersatz. «Konzert im» und «grossen Saal» stehen jeweils auf einer eigenen Zeile. Geprüft wurden Replica LL Light mit Laufweite 30, Replica LL Bold mit Versalien und Unterstreichung sowie Harriet v2 Text Regular mit Durchstreichung und 1,5 pt Grundlinienversatz. Die acht Grundlinien stimmen einschliesslich des Versatzes bis auf 0,001 pt mit dem Studio überein.

Die PNG-Ausgabe bei 96 ppi zeigte im Hochformat vor der Korrektur die ersten beiden sichtbaren Schriftkanten bei x = 106 und 110 px. Danach beginnen alle vier Zeilen bei x = 100 px wie im Studio. Die Zeichenbreite unterscheidet sich in der Probe um bis zu zwei Pixel. Die Unterstreichung sitzt in InDesign tiefer. Die Gestaltungsprobe ist eine Einzelabnahme.

Der Untertitel der ersten Seite wurde in InDesign von «Abends» zu «Heute» geändert. Nach dem Schliessen und erneuten Öffnen der INDD blieben die Änderung, die Schriftattribute und der Umbruch erhalten. Die zweite Seite zeigte weiterhin «Abends».

- IDML SHA-256 `1507509106111a5d3684a0a20a0cb52ec329ea3f57e4e215a6ea881992a55116`
- INDD SHA-256 `227f6a57e462cef79c3a1319a9dd332cbd36bc34df9ca8f97c51528ec268bf01`
- Build, Formatprüfung, 332 Modell-/Pakettests und fünf gezielte Chromium-Prüfungen bestanden. Die erweiterte FD-Prüfung bestand zusätzlich. [Modelltest](../tests/idml-text-model.test.js) · [Browserprüfung](../tests/studio-idml-expanded.cjs)

| Persona | Prüfung | Status |
|---|---|---|
| Neue Nutzerin | Export der FD-Vorlage über den Speicherdialog | Gelöst |
| Erfahrener Designer | Native Schriftschnitte und Bearbeitung nach Wiederöffnung | Gelöst |
| Senior UX-Experte | Die Änderung betrifft nur die gewählte Seite. MKW im ZIP | Gelöst |
| UI-Expertin | Optischer linker Rand stimmt. Unterstreichung liegt tiefer | Offen |
| QA-Entwicklerin | Beide Formate und der zweizeilige Titel bestanden | Gelöst |
| Fehlersucher | Rahmen am Seitenrand und ungültige Einzüge berücksichtigt | Gelöst |

PSD bleibt verfügbar. Die weitere Abnahme betrifft Formatfamilien und zusätzliche Verlaufstypen.
