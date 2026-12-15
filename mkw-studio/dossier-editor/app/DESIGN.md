# Dossier-Satz: ein verbindliches A4-Raster

Die drei nicht öffentlichen Referenzdossiers wurden auf Raster, Titelseiten,
Laufzeilen, Tabellen und Hintergrundform verglichen. Testinhalte sind
synthetisch; Referenzseiten, Logos, persönliche Daten und Hausschriften
werden nicht verteilt.

- Ein ausgefülltes erstes Titelblatt bekommt eine eigene, nicht nummerierte
  A4-Seite. Ein optionales Bild übernimmt den gewählten Ausschnitt. Ein leeres
  Titelblatt erzeugt keine Leerseite. Texte stehen als suchbarer Satz im PDF,
  nicht als Teil eines Bildes.
- Die Innenseiten haben ein konstantes Raster, drei Überschriftenstufen,
  lesbare Akzentfarbe und einen hellen 90-Grad-Winkel. Er ist ein natives
  PDF-Polygon im Hintergrund, keine Bilddatei.
- Wortmarke und Hausschriften fehlen noch: Der Testaufbau verwendet den Namen
  als Text, DejaVu Sans/Serif als offene Ersatzschriften und eine grüne
  Testpalette. Keine originalgetreue Markenabnahme.
- Farbwerte, Seitenränder, Typografie, Satzabstände und Masse von Bild- und
  Tabellenflächen stehen zentral in `pdf-engine/theme.typ`. Der PDF-Worker
  lädt diese Datei vom selben Ursprung. Der Offline-Build nimmt dieselbe
  Datei in sein geprüftes Cache-Paket auf.

Grundlagen: [Typst-Seitenlayout](https://typst.app/docs/reference/layout/page/)
und [Typst-Formen](https://typst.app/docs/reference/visualize/polygon/).
Die Prüfung im Editor deckt einen echten druckbaren Titel, die
Seitennavigation, 64 aufgeteilte Budgetpositionen, PDF-Vektorausgabe
ohne Rasterbilder, sowie denselben Export nach Offline-Neustart ab.
