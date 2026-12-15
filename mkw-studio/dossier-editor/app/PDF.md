# Lokale PDF-Vorschau – technischer Zwischenstand

Die Vorschau im Editor und die Download-Schaltfläche verwenden **dieselbe PDF-Datei**. Die Engine läuft in einem separaten Web Worker und startet erst beim Aufklappen der Vorschau. Das A4-Layout liegt in `pdf-engine/layout.typ`. Projekttexte werden separat als validierte JSON-Daten übergeben und nie in Typst-Quellcode umgewandelt. Solange Bilder und Logos noch nicht unterstützt werden, lehnt die Vorschau entsprechende Projekte ausdrücklich ab. Die Projektdatei bleibt speicherbar.

## Lokaler Build und Test

1. Unter `prototype/wasm` zuerst `npm ci` und danach `node prepare-app.mjs` ausführen. Benötigt lokal die DejaVu-Schnitte (wie unter Debian) und ihre Lizenzdatei. Bei Bedarf `DEJAVU_FONT_DIR` und `DEJAVU_LICENSE` setzen. Generierte Assets unter `app/pdf-engine/runtime/` werden nicht eingecheckt.
2. Die App über einen lokalen HTTP-Server aus dem Verzeichnis `mkw-studio` öffnen, nicht als `file://`.
3. `node editor-pdf.browser.cjs` im Verzeichnis `app` prüft mit Playwright und Poppler den tatsächlichen PDF-Download. Optional `BROWSER_PATH` und `DOSSIER_PDF_TEST_FILE` setzen.

Der synthetische Chromium-Test ergibt vier A4-Seiten, 64 Budgetzeilen, wiederholte Spaltenköpfe, Seitenzahlen, markierbaren Text, eingebettete DejaVu-Schriften, einen aktiven HTTPS-Link, weichen Zeilenumbruch, Absatz und expliziten Seitenumbruch. Vorschau und Export sind bytegleich; die Testseite nutzt keine externe Netzwerkverbindung. Der Worker nutzt die bereits gepinnten Pakete aus dem Browser-Satztest.

## Noch nicht produktionsreif

Offen: Bild- und Logoausgabe für die unterstützten Bildtypen, Bildausschnitte und Credits, zwei begründete Exportprofile, Brand-Typografie und Verteilrechte, Schweizer Trennmuster plus Ausnahmen, Satzkontrolle und Browserabnahme ausserhalb Chromium. Der PDF-Viewer ist zurzeit der jeweilige Browser-Viewer; eigene Navigation, Zoom und barrierearme Alternative sind noch nicht implementiert. DejaVu dient als offene Testschrift. Die Build-Notices und die Einbindung des Worker-Artefakts in das Produktions-Hosting müssen vor der Veröffentlichung freigegeben und getestet werden.

## Rasterbilder auf dem Testzweig
- Bild-, Bild-mit-Text- und Porträtblöcke unterstützen Dateiauswahl, Einzelbild-Drop und Wiederverwendung aus dem Dossier.  
- SHA-256 dedupliziert die Originale. Dateiformat und Rastergrenzen werden vor dem Dekodieren geprüft. SVG und animiertes WebP werden nicht als neue Bilder angenommen. Ausschnitte verwenden Originalformat, 16:9, Quadrat oder 3:4 mit horizontaler und vertikaler Position.
- Der PDF-Satz übernimmt Rasterbilder samt Ausschnitt und Alternativtext aus lokalen, temporären Worker-Dateien. Legende und Nachweis bleiben Text. Die Exportkopie ist je nach Profil auf 1000 oder 3000 px lange Kante begrenzt; im Projekt bleibt das Original unangetastet.
- Der Chromium-Exporttest verwendet dasselbe synthetische WebP zweimal, prüft unterschiedliche Bildmasse per `pdfimages`, sichtbare Legende, Fokus im wieder geöffneten Projekt, unveränderte Originalbytes und genau einen Medieneintrag.
- Offen: Logo-Workflow, zwei Qualitätsprofile, Markengestaltung, Feinabstimmung und breite Browserabnahme. Noch keine Produktionsversion.

## Zwei Qualitätsprofile
- **Kleine Datei für E-Mail:** bis 1000 px lange Kante, kompakter JPEG für vollständig deckende Raster. Transparenz bleibt als PNG erhalten.
- **Hohe Bildqualität:** bis 3000 px lange Kante ohne Hochrechnung. PNG und WebP bleiben im PDF verlustfrei codierte Raster; JPEG wird mit höherer Qualität neu codiert. Dies ist kein PDF/X- oder CMYK-Druckprofil.
- Keine Änderung an Schrift, Text, Seitenformat, Absatzsatz oder Bildgrösse im Dokument. Vom aktiven Profil stammen dieselben Bytes in Vorschau und Download. Während einer Aktualisierung bleibt der vorherige Stand sichtbar und ist ausdrücklich als solcher gekennzeichnet; der Download ist erst für den neuen Stand verfügbar.
