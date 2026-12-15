# Browser-Satzprobe

Nur synthetische Daten. Kein Editor und keine Produktionsfreigabe. Der lokal ausgelieferte Typst.ts-Compiler (0.7.0) läuft in einem dedizierten Worker. Ein Blob wird für Vorschau und Download verwendet. Der Test blockiert alle nichtlokalen Anfragen und vergleicht den Blob mit dem tatsächlich heruntergeladenen PDF. Das beweist keinen Offline-Neustart ohne lokalen Server.

```sh
npm ci
npm run build
# Playwright 1.58.2 bereitstellen (z. B. NODE_PATH zum Studio-node_modules).
BROWSER_PATH=/pfad/zu/chromium npm test
BROWSER=firefox BROWSER_PATH=/pfad/zu/firefox npm test
python3 verify-browser.py chromium.pdf firefox.pdf
```

DejaVu-Schriften auf Linux installieren oder das Verzeichnis mit `DEJAVU_FONT_DIR` angeben. Die kopierten Prüfschriften und das etwa 28 MB grosse Compiler-WASM werden nicht eingecheckt. Für die spätere Auslieferung: erst bei Bedarf laden, komprimiert ausliefern, lokal zwischenspeichern und Kaltstart auf Zielgeräten prüfen.

**Chromium (Linux):** 103'352 Bytes, 6 A4-Seiten, 64 Budgetzeilen vollständig über drei Seiten mit wiederholtem Tabellenkopf, durchsuchbarer Text, eingebettete DejaVu-Schriften und klickbarer Link. Einmal kalt ca. 368 ms Initialisierung + 360 ms Satz; direkt danach 8 ms Satz. Einzelmessung lokal, ohne Netz- oder Mobilbenchmark. Der native Satztest mit einer anderen Fliesstextschrift (Libertinus) hatte fünf Seiten. Das ist kein unmittelbarer Qualitäts- oder Laufzeitvergleich.

**Abwägung:** Der [Vivliostyle Viewer](https://docs.vivliostyle.org/en/viewer/) setzt HTML/CSS-Seiten; seine [PDF-Ausgabe](https://docs.vivliostyle.org/publications/cli-en/en/cli/special-output-settings/) nutzt die Browserausgabe. Typst liefert im Worker direkt PDF-Bytes, sodass Vorschau und Download dasselbe Dokument verwenden können. Der Vorteil gilt für diesen Datenfluss, nicht als Beweis besserer Satzqualität. Risiken offen: Schweizer Silbentrennung, harte und weiche Umbrüche in Grenzfällen, Markenschriften und Rechte, Offline-Neustart, Zielgeräte und grosse Dossiers.
