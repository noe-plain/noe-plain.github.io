# F03 · IDML-Textfluss am 28. Dezember 2026

Ausgangspunkt war `a184b52` mit erfolgreichem [Studio-Lauf](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52183669119) und [Pages-Deployment](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52183667868). Acht ausgelieferte Dateien waren bytegleich. GitHub meldete keine offenen Issues.

Das [Textmodell](../static/idml-text-model.js) berechnet den Abstand zur vorigen Grundlinie und zieht die separat exportierten Absatzabstände ab. Der [Paketschreiber](../static/idml-package.js) bindet die gemessenen Absätze an das native Format «MKW Text». InDesign hatte die lokale Einstellung zur Silbentrennung im zweiten Absatz übergangen. Das gemeinsame Format aktiviert den Adobe Ein-Zeilen-Setzer mit deaktivierter Silbentrennung. Der Text kann bei einer Änderung neu umbrechen.

## Veröffentlichung

Der [Code](https://github.com/noe-plain/noe-plain.github.io/commit/1e1da740b466b22fd62dddd18815069b0e3cbc06) liegt auf main. [Chromium, Firefox, Windows-ZIP und Studio](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52267416629) sowie [GitHub Pages](https://github.com/noe-plain/noe-plain.github.io/actions/runs/52269635183) waren erfolgreich. Der Live-Download enthält bytegenau dieselbe IDML wie der native Test. Acht ausgelieferte Studio-Dateien wurden abgeglichen.

## Native Prüfung

Die Designer-Probe in Replica LL Bold enthielt vier Absätze, davon einen leeren. Der zweite Absatz lief automatisch über drei Zeilen. InDesign 21.6.0.57 öffnete die aus dem Studio-ZIP extrahierte IDML. Alle sechs Grundlinien stimmten auf 0,001 pt mit dem Studio überein. «Orchester» stand vollständig auf der vierten Zeile. Die fünfte Zeile war leer. Kein Übersatz.

Die Grundlinien lagen bei 114,246 / 155,775 / 181,425 / 207,075 / 235,479 / 274,987 pt. Der Titel «Konzert» wurde zu «Musikfest» geändert. Nach dem erneuten Öffnen der gespeicherten INDD blieben Titel, Schrift, Absatzformat, Zeilen und Grundlinien erhalten. Nach dem Verbreitern des Rahmens um 150 pt floss der zweite Absatz von drei auf zwei Zeilen um. Der Text und alle vier Absätze blieben erhalten.

- IDML SHA-256 `ce30dcc5df9f26fa77784905543d80800e9817b6654bcbd88a396d73b17691c0`
- INDD SHA-256 `838295edd6efe0c41d58bb5e9f246443ed54e0c04770452c30ae20968b6169f0`
- Build, Formatprüfung, 331 Modell-/Pakettests und fünf Chromium-Prüfungen bestanden. Die Prüfungen decken die Textflussprobe, FD, Designer, MKW/PDF-Isolation und PSD ab. [Modelltest](../tests/idml-text-model.test.js) · [Browserprüfung](../tests/studio-idml-expanded.cjs)

| Persona | Prüfung | Status |
|---|---|---|
| Neue Nutzerin | Download über den Speicherdialog | Gelöst |
| Erfahrener Designer | Titel im nativen Textrahmen bearbeitet und wieder geöffnet | Gelöst |
| Senior UX-Experte | Originaltext und vollständige MKW im ZIP | Gelöst |
| UI-Expertin | Umbrüche, Absatzabstände und Leerzeile stimmen in der Probe | Gelöst |
| QA-Entwicklerin | Gemischte Schnitte und komplexe FD-Titel erfordern weitere native Prüfung | Offen |
| Fehlersucher | Inkonsistente Zeilenfolgen und ungültige Grundlinien abgefangen | Gelöst |

PSD bleibt verfügbar. Die Abnahme gilt für die beschriebene Textprobe.
