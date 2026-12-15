# Lokale PDF-Vorschau – technischer Zwischenstand

Die Vorschau im Editor und die Download-Schaltfläche verwenden **dieselbe PDF-Datei**. Die Engine läuft in einem separaten Web Worker und startet erst beim Aufklappen der Vorschau. Das A4-Layout liegt in `pdf-engine/layout.typ`. Projekttexte werden separat als validierte JSON-Daten übergeben und nie in Typst-Quellcode umgewandelt. Solange Bilder und Logos noch nicht unterstützt werden, lehnt die Vorschau entsprechende Projekte ausdrücklich ab. Die Projektdatei bleibt speicherbar.

## Lokaler Build und Test

1. Unter `prototype/wasm` zuerst `npm ci` und danach `node prepare-app.mjs` ausführen. Benötigt lokal die DejaVu-Schnitte (wie unter Debian) und ihre Lizenzdatei. Bei Bedarf `DEJAVU_FONT_DIR` und `DEJAVU_LICENSE` setzen. Generierte Assets unter `app/pdf-engine/runtime/` werden nicht eingecheckt.
2. Die App über einen lokalen HTTP-Server aus dem Verzeichnis `mkw-studio` öffnen, nicht als `file://`.
3. `node editor-pdf.browser.cjs` im Verzeichnis `app` prüft mit Playwright und Poppler den tatsächlichen PDF-Download. Optional `BROWSER_PATH` und `DOSSIER_PDF_TEST_FILE` setzen.

Der synthetische Chromium-Test ergibt vier A4-Seiten, 64 Budgetzeilen, wiederholte Spaltenköpfe, Seitenzahlen, markierbaren Text, eingebettete DejaVu-Schriften, einen aktiven HTTPS-Link, weichen Zeilenumbruch, Absatz und expliziten Seitenumbruch. Vorschau und Export sind bytegleich; die Testseite nutzt keine externe Netzwerkverbindung. Der Worker nutzt die bereits gepinnten Pakete aus dem Browser-Satztest.

## Noch nicht produktionsreif

Offen: Bild- und Logoausgabe für die unterstützten Bildtypen, Bildausschnitte und Credits, zwei begründete Exportprofile, Brand-Typografie und Verteilrechte, Schweizer Trennmuster plus Ausnahmen, Satzkontrolle und Browserabnahme ausserhalb Chromium. Der PDF-Viewer ist zurzeit der jeweilige Browser-Viewer; eigene Navigation, Zoom und barrierearme Alternative sind noch nicht implementiert. DejaVu dient als offene Testschrift. Die Build-Notices und die Einbindung des Worker-Artefakts in das Produktions-Hosting müssen vor der Veröffentlichung freigegeben und getestet werden.
