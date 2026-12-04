MKW Toolübersicht
=================

Die Übersicht ist unter /mkw-studio/ auf GitHub Pages erreichbar.
Diese Ordner und Dateien bleiben zusammen:

  index.html
  tools.js
  main.js
  appearance.js
  style.css
  assets/
  studio/
  webp-konverter/
  signaturgenerator/

Die Übersicht verlinkt drei verfügbare Werkzeuge: MKW Studio,
WebP-Konverter und Signaturengenerator. Der WebP-Konverter öffnet
mit einer kurzen Dateiauswahl; Umwandlung und Download bleiben lokal. Der pausierte PDF-Editor
hat keine Karte. Der PDF-Export im MKW Studio ist davon unabhängig.

Die Karten werden aus tools.js erzeugt. Name, Beschreibung, Icon,
relativer Pfad, Verfügbarkeit und Funktionen werden dort gepflegt.
Für zuverlässige lokale Tests den Projektordner über einen lokalen
Webserver öffnen, statt die HTML-Datei direkt vom Dateisystem zu starten.
