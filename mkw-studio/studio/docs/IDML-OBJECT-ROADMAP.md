# IDML – Abnahmeplan des Objekt-Exports

Ziel: InDesign 2026. Priorität: originalgetreue Darstellung, native Bearbeitbarkeit, Stabilität, Wartbarkeit, dann Tempo und Dateigrösse. Strukturell validierte Dateien sind keine Adobe-Abnahme.

## Arbeitspakete

1. **Bestand und Grenzen.** Alte Beta getrennt lassen. Die neue Pipeline erzeugt kein Bild eines Druckbogens oder einer Slide und meldet nicht abgebildete Elemente. 10 ausgewählte Slides insgesamt über mehrere Reihen erlaubt; die Auswahl wird bei 11 vollständig abgelehnt. Chromium/Firefox und ZIP/XML-Prüfung des vorherigen Testzweigs bestanden.
2. **Seiten und Koordinaten.** Format, Reihenfolge, ununterbrochene Reihen als Druckbogen, keine Neuanordnung, Überstand ohne Beschnitt. Unterschiedliche Seitengrössen im selben Dokument sind möglich; zusammenhängende gemischte Grössen brauchen einen eigenen Adobe-Referenzfall. Lücken bei der Auswahl dürfen nicht zusammengerückt werden. Test: 6 + 4 Seiten sowie ein einziges Objekt am Seitenstoss.
3. **Paket und Ressourcen.** Eingebettete Bilder, eingebettete hochauflösende PSDs und verlinkte Originale im Links-Ordner vergleichen. Der finale Download enthält IDML und bearbeitbare .mkw. Relinking erst als portabel bezeichnen, wenn ein entpacktes und verschobenes ZIP in InDesign ohne Warnungen öffnet. Bildduplikate, ursprüngliche Bildqualität und ICC-Profile prüfen.
4. **Formen und Bilder.** Rechtecke, Ellipsen, Konturen, offene und geschlossene Kurven, Formenoperationen, Winkel in allen Orientierungen, Fokus und getrennte Drehung von Rahmen und Bildinhalt. Bézierpfade nutzen bereits die gemeinsame Packager-Validierung für Deckkraft, Blend und Gruppen; kein Umbau nötig, wenn ein Regressionstest dieses Verhalten abdeckt.
5. **Typografie.** Stories, benannte Absatz-/Zeichenformate, gemischte Läufe, Fonts, Laufweite, Kerning, Zeilenumbruch, Übersatz, Baseline, InDesign- und Browser-Unterschiede. Keine Textrasterung. Mit vorhandenen und fehlenden Schriften testen.
6. **Farbe, Effekte und Komposition.** RGB-Farbmanagement, Farbfelder, Gradienten einschliesslich variable Alpha, Schatten, Leuchten, Smartfilter für Pixelbilder, Vektorobjekte und Text auch in Ordnern beibehalten. FD-Familien, transparente Sponsorenleisten und automatische Erkennung auf tatsächlichem Inhalt zuletzt integrieren.
7. **UI und Freigabe.** Aus dem Speichern-Dialog mit korrekter Auswahl, Fortschritt, Abbruch und nachvollziehbaren Warnungen. Browser-Abnahme inklusive ZIP/Struktur und normaler MKW-, PDF- und PSD-Exporte. Separate visuelle Abnahme in Adobe mit Testprojekten; Beta erst nach bestandener technischer Prüfung veröffentlichen.

Je Paket erst Studio-Ist und Adobe-Referenz vergleichen, Alternativen und Folgen für die Originaltreue dokumentieren, minimal umsetzen, prüfen und als kleinen Commit sichern.

## Kompatibilitätsmatrix des Neubaus

| Gestaltungselement | Status | Bearbeitbarkeit | Visuelle Übereinstimmung | Technisch geprüft | InDesign | Einschränkung |
|---|---|---|---|---|---|---|
| Seiten, Reihen, Seitenstoss | Prototyp | Native Seiten/Druckbögen | Offen | Paket + Browser | Nein | Gemischte Formate und Überstand nativ prüfen |
| Vektorformen, Konturen, Winkel | Teilweise | Native Pfade | Offen | Ausgewählte XML-Fälle | Nein | Komplexe Rahmen, Mischmodi und Winkelrotationen |
| Bilder, Fokus, Drehung | Teilweise | Bild und Rahmen getrennt | Offen | Paket + Browser | Nein | Portabler Links-Ordner, ICC, Originalauflösung |
| Text und Typografie | Teilweise | Native Story und Rahmen | Offen | Gemischte Grössen, Leerabsätze, Hoch-/Tiefstellung | Nein | Formate, Grundlinien, Laufweiten und Fonts |
| Deckkraft, Verlauf, Leuchten | Teilweise | Native Objekte und Parameter | Offen | Ausgewählte XML-Fälle | Nein | Variable Alpha, Mittelpunkte, Schatten |
| Fotos mit Grain/Blur | Prototyp | InDesign-Rahmen plus Photoshop-Smartfilter | Offen | PSD-Lesetest | Nein | Adobe-Rundlauf und Ordner-Effekte offen |
| Gruppen, Stapelung, Ebenen | Teilweise | Gruppen soweit übertragen | Offen | Einzelfälle | Nein | Verschachtelung und Mischmodi |
| Sponsoren, FD, Logos | Teilweise | Einzelne Objekte | Offen | Sponsorentitel, Fläche, Logos strukturell | Nein | Automatischer Kontrast, FD-Familien und Alttext |
| Speichern und Paket | Testfunktion | IDML getrennt | Nicht anwendbar | Echter Download über Dialog | Nein | Gemeinsames ZIP mit .mkw und Links offen |

Quellen: [Adobe: Mehrseitige Druckbögen und unterschiedliche Formate](https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-documents/create-multi-page-spreads.html), [Adobe: Polygon-Transparenz und Gruppenzugehörigkeit](https://developer.adobe.com/indesign/uxp/omv/p/Polygon/), [Adobe: Paketieren und Links aktualisieren](https://developer.adobe.com/indesign/uxp/omv/d/Document/). Adobe dokumentiert die native Paketfunktion, nicht die automatische Auflösung eines extern geschriebenen relativen Links.
