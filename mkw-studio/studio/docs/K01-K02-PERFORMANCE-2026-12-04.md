# K01/K02: Ressourcen und grosse Projekte · 4. Dezember 2026

Basis: produktiver Studio-Stand `fee6aa6b322d04f06c302b9ba090a045983905ff`, statisch via lokalem HTTP. Die geprüfte Optimierung ändert weder MKW-Format noch Rendering, Erkennung oder Export.

## K01 · Ressourcen

- Die Referenzsuche fand für `MKWBrowser.saved()` ausser seiner Definition und Rückgabe keine Aufrufe. `database` war in `browser.js` eine unbenutzte Variable. Beide entfernt. Der produktive Start nutzt unverändert `MKWBrowser.init()` und die Browser-Projektablage.
- Der Start lädt vier JS-/CSS-Ressourcen: Editor-CSS (337’304 Byte), ag-psd (279’907), Paper (208’492) und Editor-JS (1’207’360). Das sind unkomprimierte Dateigrössen, keine Netzwerktransferwerte. Die PDF-Bibliothek ist nicht darunter.
- Der Ressourcenprobe zufolge laden weder der erste Editor noch der Wechsel Designer ↔ FD nochmals UI-Skripte oder -Styles. Jeweils genau eine Editorinstanz, kein vorab geladenes Wiki. Die noch aktiv verwendete PSD-Bibliothek wurde nicht entfernt oder umgestellt.

## K02 · Gezielter Eingriff

Der statische `/api/import`-Adapter lieferte ein bereits fertiges PNG als Data-URL, serialisierte diese aber nur für das lokale `Response.json()` nochmals als JSON. Der Adapter liefert jetzt genau denselben Nutzwert über `.json()` ohne den künstlichen Antwortkörper. Raster- und freigegebener SVG-Import nutzen denselben kleinen Adapter. Bestehende HTTP-Antworten des Python-Servers und andere API-Routen bleiben unverändert.

`static-image-import` prüft 3 Folgen à 12 synthetischen PNG-Importen, gültiges SVG, ungültiges Raster, Decode-Pixel/Alpha sowie Format und Metadaten. Gleiche Chromium-Version und Fixture: PNG-Ausgabe in beiden Ständen **1’446’695 Byte**, identischer SHA-256 `58d37ace369bda9d9c7411390f8f2d5cfdb4e1f953e0af86a51c03867ba7fd86`. Pro gültigem Rasterimport wird die JSON-Verarbeitung von rund 1,93 MB Base64-Text vermieden (bei 50 vergleichbaren Bildern rund 96 MB Base64-Text); der Bild-Decode und die verlustfreie PNG-Normalisierung bleiben bestehen. Laufzeiten sind informativ, keine plattformübergreifende Zusicherung. Personenerkennung und grosse Originalfotos sind getrennte Lastfälle.

Die native Chromium-Speicherprüfung am Ausgangsstand öffnete 50 Bilder verlustfrei erneut, prüfte Schreibfehler und Kompaktierung. Eine Textänderung schrieb 26’391 von 28’343’044 Dateibytes (rund 0,09 %), in diesem Lauf 919 ms inklusive Browsersicherung; unveränderte Dateien blieben unangetastet. Der MKW-Speicherpfad wurde darum nicht umgebaut.

Der Browser-Lasttest am Ausgangsstand deckte bis zu 10 Reihen, 200 Slides, 401 Ebenen und 50 synthetische Fotos (plus Logo) ab. Sichtbarer Rasterpuffer maximal 899’512 Pixel im Testfenster; null Paints für fünf reine Änderungen ausserhalb des sichtbaren Bereichs und jeweils ein Paint für 100 gebündelte Verschiebungen. Die Offscreen-Aktualisierung im grössten Projekt brauchte dennoch ca. 49–130 ms; dies enthält Browser-Scheduling und übrige UI-Arbeit, nicht Bildrendering. Daraus folgt noch kein belegter neuer Render-Flaschenhals. Keine Speicher- oder Cachegrenzen auf Verdacht erhöht.

### Wiederholen

```sh
npm run build
npm test
CHROME_PATH=/pfad/zu/chromium node tests/run-browser.mjs \
  static-image-import svg-image-import large-project-frames native-incremental-save \
  row-performance interactive-performance asset-cache
```

Im unveränderten Basisstand kann dieselbe Importprobe mit `MKW_MEASURE_LEGACY_IMPORT=1` ausgeführt werden, wenn die Testdatei dorthin übernommen wird. Das erwartet die damals vorhandenen Antwortkörper anstatt null Antwortkörper.
