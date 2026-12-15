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

### Dokumenteinstellungen für das PDF

- Waldgrün ist das Standard-Satzthema. Nachtblau und Bordeaux sind geprüfte Vorschläge; eine eigene sechsstellige sRGB-Hexfarbe ist möglich. Die Akzentfarbe bestimmt Überschriften, Links, Linien, die abgetönte Winkelform und Tabellenakzente, nicht den normalen Fliesstext.
- Die niedrigste Kontrastrate zwischen Akzenttext und Weiss, Winkelfläche oder Tabellenkopf wird ungerundet gegen 4.5 : 1 geprüft. Das ist eine konservative Anwendung von [WCAG 2.2 – Mindestkontrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) auf diese Farbkombinationen, kein Nachweis umfassender PDF-Barrierefreiheit.
- Seitenzahlen und Bildnachweise sind standardmässig sichtbar; das Titelblatt bleibt unnummeriert. Ausblenden entfernt keine gespeicherten Bildnachweise und ändert die Bildlegenden nicht. Die Dokumentprüfung zeigt die abweichende Ausgabe an. «Adressat» ist ein optionales Feld der Titelseite, nicht des gesamten Briefs.
- Die Gestaltung wird beim Klick auf «Übernehmen» zusammen gespeichert und lässt sich in einem Schritt rückgängig machen. Abbrechen ändert weder den Entwurf noch seine PDFs. Vorhandene Projekte ohne neue Optionen behalten die ursprüngliche Gestaltung.
- Reale Ausgabeprüfung: `TEST_PRINT_SETTINGS=1 node editor-pdf.browser.cjs` rendert das tatsächliche PDF, prüft Akzentfarbe und Winkel über Pixelproben, markierbaren Adressaten, native Links, Seitenzahlen und Bildnachweise samt Projekt-Rundlauf.
