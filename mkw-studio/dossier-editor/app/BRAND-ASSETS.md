# Markenmaterial für den Dossier-Editor

Das Layout der Testversion nutzt die aus den Beispielen abgeleitete
Dokumentstruktur, Farbflächen und Raster. Die Schriften sind die frei
verteilbaren DejaVu-Testschriften. Das Textlabel ist kein freigegebenes
Logo. Damit ist das Corporate Design noch **nicht abgenommen**.

- **Replica LL:** [Lineto unterscheidet Desktop- und Webnutzung](https://lineto.com/information/help/licence-user-rights/basic-licencing).
  Das konkrete Bestell-/Lizenzdokument ist entscheidend; die
  [SUL kann allgemeine Bedingungen ändern](https://lineto.com/information/legal/legal).
- **Harriet Text:** [Okay Type unterscheidet Desktop und Web](https://okaytype.com/license).
  Die öffentlichen Standardbedingungen begrenzen PDF-Einbettung und das
  Rendern auf Webseiten. Eine vorhandene Desktopdatei oder ein bereits
  eingebetteter Font in einem Referenzdossier beweist keine Freigabe für
  den browserbasierten Dossier-Editor.
- **Möglicher Weg:** Falls beide Vereinbarungen genau diese Verwendung
  zulassen, lokale Font-Auswahl ohne Upload und ohne Weitergabe in der
  `.dossier`-Datei; Einbettung in die Ausgabe ausschliesslich im erlaubten
  Umfang. Kein Download der Schriftdateien vom öffentlichen Hub. Ein
  lokaler Dateidialog allein löst die Lizenzfrage nicht. Das freigegebene
  Logo bräuchte einen eindeutig erlaubten Ursprung; keine Extraktion aus
  den privaten Referenzdossiers und keine ungeprüfte Wiederverwendung aus
  einem anderen Tool.
- **Abnahme danach:** Autorisierte Schriftdateien und Logo einsetzen;
  automatische Seitenaufteilung, Laufweite, Zeilenrhythmus, Blocksatz und
  PDF-Einbettung mit dem tatsächlichen Markensatz prüfen. Ergebnisse mit
  DejaVu gelten nur für den Teststand.

## Lokale Satzprobe im Browser

Unter «Schriften fürs PDF» lassen sich zugelassene einzelne OTF-/TTF-Dateien
für Überschriften und Fliesstext auswählen, je bis zu vier Schnitte einer
Familie. Kein Zugriff auf installierte Schriften ohne Dateiauswahl, kein Upload,
keine Speicherung im Browser-Entwurf oder im Projektpaket. Beim Entfernen
wird die alte PDF-Vorschau verworfen und der Worker neu angelegt. Die
Schriftwahl gilt nur im betreffenden Tab. Die Arbeitsoberfläche behält ihre
Bedienungsschrift. Die PDF-Satzengine versucht zuerst die gewählte Familie,
dann die mitgelieferte Ersatzschrift.

Der [OpenType-Einbettungsindikator](https://learn.microsoft.com/en-us/typography/opentype/spec/os2#fstype)
ist ein technischer Zusatzcheck, **kein Lizenznachweis**. Nur eindeutige Flags,
die zu unterteilten PDF-Schriften passen, werden angenommen; «kein Subsetting»,
Bitmap-only, eingeschränkte oder mehrdeutige Flags werden abgelehnt. Die
[Reihenfolge der Familien](https://typst.app/docs/reference/text/text/#parameters-font)
ist ausdrücklich gesetzt. `TEST_LOCAL_FONTS=1 node editor-pdf.browser.cjs`
nutzt frei lizenzierte Liberation-Testschriften und prüft die eingebetteten
Teilschriften per `pdffonts`, die unveränderte bearbeitbare Projektdatei, den
Reset und dass kein Fremdrequest/Upload erfolgt. Das Ergebnis ist **keine
Abnahme von Replica LL oder Harriet Text V2** und keine Freigabe, Fontdateien
zu verteilen. Dateiauswahl auf einem zugelassenen Arbeitsgerät erst nach
geklärter browserbasierter Nutzung und PDF-Einbettung.

### Bestehende Schriftanbindung des Studios

Der hierfür konfigurierte Build (`DOSSIER_STUDIO_FONTS=1`) verwendet beim
ersten PDF dieselben vorhandenen, gleichursprünglichen OTF-Dateien wie das
Studio. Keine neuen Kopien, keine Schriftdateien im Dossier oder im
Dossier-Repository. Replica LL Regular/Bold für die Titelhierarchie,
Harriet v2 Text Regular für Fliesstext und die vorhandenen Harriet Text
Bold/Bold Italic für Hervorhebungen; die Schriftfamilien unterscheiden sich
in den eingebauten Metadaten und werden nicht umbenannt. Fällt die Quelle
aus (z. B. offline ohne die OTF-Dateien), wird der PDF-Export mit Ersatzschriften
fortgesetzt und die Abweichung angezeigt. Nur aktivieren, wenn der
bestehende lizenzierte Studio-Bestand auch für diesen internen Einsatz
und die PDF-Einbettung freigegeben ist.

`DOSSIER_STUDIO_FONTS=1 node ../prototype/wasm/prepare-app.mjs`, danach
`TEST_STUDIO_FONTS=1 node editor-pdf.browser.cjs` prüft die tatsächlichen
Replica-/Harriet-Teilschriften im PDF und eine nicht erreichbare Schriftquelle.
