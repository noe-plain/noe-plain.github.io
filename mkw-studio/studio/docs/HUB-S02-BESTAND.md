# Toolübersicht und WebP · S02 / D27

## Toolübersicht

Unter `/mkw-studio/` sind drei Werkzeuge verfügbar:

| Karte | Ziel | Anzeige |
| --- | --- | --- |
| MKW Studio | `./studio/` | Verfügbar |
| WebP-Konverter | `./webp-konverter/` | Verfügbar |
| Signaturengenerator | `./signaturgenerator/` | Verfügbar |

PDF ist als eigenständiges Werkzeug pausiert und hat keine Karte. Das betrifft nicht den PDF-Export im MKW Studio. Die Karten und Zielpfade kommen aus `mkw-studio/tools.js`.

## WebP-Redesign · 4. Dezember

Der Konverter wurde auf Folgeauftrag in das laufende Paket aufgenommen. Der Einstieg zeigt nur Auswahl und Ablage. Nach dem Import führt «Zum Export» direkt zur Vorschau der Ausgabe. Konvertierung, Formatlogik und Bilddaten bleiben lokal; es kam keine Laufzeitbibliothek hinzu.

1. **Einstieg und Rückweg:** «WebP-Konverter» einheitlich nennen, unterstützte Eingaben und Ausgaben eindeutig erklären und einen sichtbaren Rückweg zur Toolübersicht anbieten.
2. **Einzelbild vor Stapel:** Auswahl/Ablegen → Vorschau → Download; Originalgrösse bleibt der schnelle Standard. Weitere Bildgrössen, Ausschnitt und Stapelausgabe bleiben auffindbar, drängen sich aber nicht vor.
3. **Ausgabe vorhersehbar machen:** Dateinamen, Pixelmasse, Format und Anzahl vor dem Download zeigen. WebP mit Transparenz, JPG mit weissem Hintergrund, Einzeldatei und ZIP-Stapel mit kleinen lokalen Testbildern und tatsächlichen Dateien prüfen.
4. **Robustheit:** Keine Bild-Uploads. Fehler ohne Verlust des Entwurfs melden; bereits geltende Grenzen für Dateimasse und Pixelzahl behalten. Keine zusätzliche Laufzeitbibliothek bloss für die neue Oberfläche.
5. **Abnahme:** Ein Einzelbild und zwei verschiedene Zielgrössen in Chromium und Firefox, per Tastatur und bei schmalem Fenster prüfen. Kontrast, Fokus und die Rückkehr aus dem Exportdialog prüfen; Screenreader-Abnahme separat benennen.

`tests/workspace-entry.cjs` prüft die drei Ziele unter dem tatsächlichen URL-Unterpfad, die Verfügbarkeit des WebP-Konverters, das Fehlen der PDF-Karte und die Übersicht in beiden Farbschemata sowie bei 320 px.

## Gegenprobe

`node tests/run-browser.mjs webp-redesign` wurde in Chromium und Firefox ausgeführt:
Start aus der Toolübersicht per Tastatur, schmale Ansicht (390 CSS-Pixel),
transparentes WebP in Originalgrösse (64 × 32), verständlicher Fehler ohne
Projektverlust, Rückfokus nach Escape und tatsächlicher JPG-ZIP-Download
(300 × 600 und 600 × 500). Der Test beobachtet keine externen Anfragen.
Keine manuelle Screenreader-Abnahme behauptet.
