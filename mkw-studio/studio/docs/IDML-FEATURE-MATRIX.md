# MKW-Studio → InDesign: Funktionsabgleich für die Beta

**Abnahme:** Testzweig. «Prototyp» bezeichnet eine im Generator umgesetzte Zuordnung; es ist kein Nachweis, dass sie im aktuellen InDesign richtig geöffnet, angezeigt, bearbeitet und erneut gespeichert wird. Studio-Originale bleiben `.mkw`. Eine ursprünglich pixelbasierte Fotodatei als getrenntes Bild in einem Rahmen ist keine gerasterte Seite. Der Ausdruck «editable» gilt hier pro Element, nicht für das ganze Dokument.

Abgeglichen mit der Werkzeugliste und den Bereichen [Designer, FD-Kampagnen, Typografie, Speichern und Export im Studio-Wiki](../hilfe/index.html), den Statustypen in [der Architektur](../ARCHITECTURE.md) und den Formatgrenzen unten. InDesign kann das Motiv übernehmen, aber nicht Studio-Interaktionen oder projektspezifische Automatisierung.

## Priorität: Layout und Text

| Funktion im Studio | Native oder nichtdestruktive Entsprechung | Status / gezielter Prüffall |
|---|---|---|
| Einzelseiten, Format, Reihenfolge, mehrere Formate | Native Seiten mit expliziten Punkten, unterschiedlichen Formaten; 1 Studio-px = 0,75 pt | Einfaches Mehrseiten-Paket nativ geöffnet. Formatgrenzen prüfen, keine leeren Zusatzseiten. |
| Zusammenhängende Designer-Reihen | Nicht umsortierender Insel-Druckbogen, bei gleich hohen und gleich breiten, aufeinanderfolgenden Seiten maximal 10 je Druckbogen; kein automatisches Zusammenfügen von FD-Formaten | Opt-in-Prototyp. Native Abnahme: erste Reihe mit zwei Seiten plus eine separate Seite; Seiten und Objekte liegen auf derselben Seite wie im Studio, Reihenfolge und Naht nach INDD-Rundlauf unverändert. |
| Unabhängige Artboards, freie Position | Einzelne Seiten oder Gruppen nach expliziter Reihenzugehörigkeit; keine Übernahme der Arbeitsflächenposition als Dokumentkoordinate | Gewollt keine optische Kopie unbeschränkter Arbeitsflächen. Fehlende Seiten einer Auswahl dürfen nicht zusammenrücken. |
| Grundlinie, Textkasten, Schriftgrösse | Nativer Textrahmen mit Story und Zeichenbereichen | Einfaches Arial nativ geprüft. Studio-Canvas und InDesign rechnen Fontmetriken nicht identisch; Übersatz und Grundlinie gegentesten. |
| Replica LL / Harriet / Schriftstile | Vorhandene installierte Fontfamilie plus Schnitt per IDML-Namen referenzieren; keine Schriften ohne Lizenz einbetten | Prototyp für die sechs MKW-Schnitte und Arial. Test mit installierten und fehlenden Schriften, kein heimliches Arial bei fehlender Schrift. |
| Über-, Haupt-, Untertitel, Schriftfarbe, Zeichenformate, Strich | Native Absätze und Zeichenbereiche; Farben und Stärke explizit, Strich nach Möglichkeit eigene Linie bzw. Absatzlinie | Prototyp für kompatible Textläufe und explizite Absätze, nicht für alle Text-Tricks. Optischer Randausgleich, manuelle Laufweitenkurven, automatische Umbrüche, Tabstopps, Silbentrennung und Blocksatz müssen zusätzlich verglichen werden. |
| Textposition vorne/mittig/unten, vertikale Mittigkeit und Unterlängen | `TextFramePreference`, Zeilenabstand, erste Grundlinie, vertikale Ausrichtung | Noch kein belastbarer Austausch für optische Ausrichtung. Kein falsches Auto-Layout versprechen. |
| Tastenkürzel, direkte Eingabe, Rechnen in Zahlenfeldern | InDesign-eigene Bedienung; exportiert werden die berechneten Koordinaten, nicht die Eingabeausdrücke | Ausserhalb des Dokumentexports; kein Renderproblem. |

## Formen, Bilder und Effekte

| Funktion im Studio | Native oder nichtdestruktive Entsprechung | Status / gezielter Prüffall |
|---|---|---|
| Rechteck und Flächenfarbe | Rechteck und RGB-Prozessfarbfeld | Einfaches Rechteck nativ bearbeitet. |
| Rundungen, Ellipse, Linien, Pfeile, Pfade und Bézier-Griffe | Rechteck-Ecken, Oval, GraphicLine, Polygon; Pfadanker mit linken/rechten Richtungsgriffen; markierte Strichkappen und Pfeilspitzen | Prototyp für kompatible Bézier-Konturen, Rechtecke, Ellipsen, Polygone sowie einfache offene Striche. Runde / harte Eckpunkte, Pfeilspitzen, Strichelung und Linienenden separat nativ prüfen. |
| Formen kombinieren, Löcher, Schnitt/Ausschluss, Griffbearbeitung | Zusammengesetzte native Pfade mit separaten Konturen und korrekter Windung | Geschlossene kompatible Konturen strukturell unterstützt; Winding, Schnittflächen, Löcher und Wiederöffnen noch nativ prüfen. Keine verlustbehaftete Vereinfachung. |
| Winkel: zwei Schenkel ergeben **eine Form** | Ein geschlossenes Polygon mit sechs Ankern, Foto separat darin; nicht zwei überlagerte Halbwinkel | Testzweig. Native Abnahme: einen Punkt verschieben, Foto allein verschieben, Füllung bearbeiten und INDD erneut öffnen. Abgeschnittene Winkelstücke je Seite bleiben eine eigene Frage. |
| Bild einpassen, füllen, skalieren, Position, Ausschnitt, Fokus | Vollständiges Foto zusammen mit separatem Rahmen und eigenem Bildtransform; Aufnahme des gewählten Fokus als konkrete Position | Rechteckige Fotos bereits eingebettet geöffnet. Affine Drehung/Spiegelung für geeignete Winkel im Prototyp. Live-Fokuspunkte/Personenerkennung sind Studio-Logik, keine Eigenschaft von IDML. |
| Bildausschnitt, benutzerdefinierte Rahmenpunkte, Winkel und Masken | Polygon-/Bézierrahmen hält unabhängiges Bild | Geradliniger Winkel im Prototyp. Freie komplexe Masken und virtuelle Randfragmente noch ohne vollständige native Abdeckung. |
| Personenerkennung, Sujet freistellen | Bereits freigestelltes Pixelbild mit Alpha im Rahmen; wenn expliziter Vektorpfad existiert, als Clipping Path | KI-Auswahl selbst geht nicht mit. Alpha darf keine ganze Seite rastern. |
| Flächen und Konturen, Pipette, Farbwerte, Farbpalette | Native Farbfelder, Füll- und Konturfarbe, Kantenstärke, Transparenz, Farbmanagement | Einfarbige Flächen teilweise. Farbgruppen, Hex-Vorschläge und Bildanalyse sind keine Ausgabeelemente. |
| Lineare und radiale Verläufe, Deckkraftverläufe | InDesign-Verlauf mit Farbstopps; Transparenz über Gradient Feather oder separate Effekte | Zuordnung geplant, Rundlauf offen. Richtung, Stopps und Transparenz getrennt testen. |
| Winkel-/konische Verläufe, Punktgitter, Rastermesh | InDesign hat keine gleichwertigen editierbaren Mesh-/Konisch-Werkzeuge; platzierte Illustrator-Datei kann eine separate editierbare Quelle sein | Offen. Kein komplett nativer InDesign-Verlauf behauptet. |
| Ordner, Ebenen, Reihenfolge, Gruppieren, Sichtbar/Gesperrt | InDesign Layers/Groups, Reihenfolge, Visibility/Locked, Gruppen-Transparenz | Ebenenreihenfolge wird beim Separieren berücksichtigt. Breite Übernahme von Ordnerstruktur und Eigenschaften ist offen. |
| Winkel-Leuchten | Nativer InDesign-Aussenschein am Polygon; Farbwert, Stärke und Radius als Effekt | Bei vollständig auf der Seite liegender Form im Prototyp. An einem Beschnitt würde ein zusätzlicher Schein am abgeschnittenen Schenkel entstehen; dort keine ungetestete Gleichheit behaupten. Radius ist eine Annäherung, visuelle und native Prüfung nötig. |
| Gauß-Weichzeichnung | PSD Smart Filter oder Illustrator-Effektdatei als nichtdestruktive Quelle, soweit das Motiv nicht direkt in InDesign äquivalent darstellbar ist | Noch offen. InDesign Feather macht Kanten weich, ist aber kein Gaußfilter über ein Foto. |
| Grain/Rauschen | Photoshop-PSD mit sichtbarem Smartobjekt und veränderbarem «Rauschen hinzufügen»-Smartfilter. InDesign platziert das PSD; geändert wird der Filter in Photoshop. | PSD-Schreibbibliothek kann den Filter anlegen, nicht Photoshop rendern. Eine Test-IDML enthält bytegenau ein PSD mit sichtbarem Smartobjekt und echtem Rauschfilter; das Öffnen/Ausbetten in InDesign und der Photoshop-InDesign-Rundlauf sind noch zu prüfen. Das ist noch kein aktiver Produktionspfad. Nicht mit dem bestehenden ausgeblendeten PSD-Editierlayer verwechseln. |
| Farbmischmodus, Deckkraft, Gruppen-Effekte | InDesign-Transparenzeffekt oder isolierte Gruppe mit dokumentiertem Mischmodus; prüfen, ob der Canvas-Ausdruck dem Druckfarbraum entspricht | Teilweise noch nicht übertragbar. Keine Gruppe zerlegen, wenn sich dadurch die Darstellung ändert. |
| SVGs, Logos, Icons | Platzierte SVG oder native Pfade, je nach Datei und InDesign-Version; sonst einzelnes Bildobjekt | Separate PNG-Logos für unterstützte Fälle; echte Vektorplatzierung und komplexe SVGs separat prüfen. Fotos nicht in Vektoren umwandeln. |

## Kampagnen, Sponsoren und Projektworkflow

| Funktion im Studio | Zuordnung / Abnahmekriterium | Status |
|---|---|---|
| FD-Formate 9:16 und 1:1, pro Bild nacheinander | Native Seitengrössen, Reihenfolge erhalten; keine automatische Zusammenfügung unterschiedlicher Formate | Mehrformatige FD-Datei nativ geöffnet, damals als Vollseitenbilder. Neue unabhängige Objekte nur im Testzweig. |
| FD: gemeinsame Eingabefelder, formatabhängige Texte und Bildposition, Safezones | Editierbare getrennte Rahmen pro Ausgabe mit aufgelöster Typografie und Geometrie. Safezones später als nichtdruckende Hilfslinien prüfen. | Kompatible FD-Objekte sollen separat bleiben. Legacy-Layout/Familienmodus/komplexe Stile separat prüfen; keine gekoppelte InDesign-Automatik behauptet. |
| FD: Kontrastverlauf und MKW-Logo | Eigene transparente Verlaufsebene oder native Farbe/Gradient Feather; Logo als eigenes Bildobjekt, Vektorquelle später. | Separate bewegliche Objekte für kompatible Fälle; nicht jede Effektvariante nativ. |
| FD: Bildnachweis | Nativer Text bei kompatibler Schrift/Rotation, ansonsten getrennter Rahmen; mit Format und Safezone prüfen. | Teilweise. Der Zeicheninhalt darf nicht unbemerkt verloren gehen. |
| Sponsoren: pro Reihe/Slide, an/aus, schwarze/weisse Darstellung, Overlay | Nur aktive Gruppen exportieren, eigene Fläche, Titel und Logos; die Tonwahl aus Studio für diese Seite festhalten. | Testzweig trennt kompatible Logos, Titel und Fläche. Bei bestimmten Mischmodi bleibt nur die Leiste ein Bild, nicht die ganze Seite. Vertikale native Titel und komplexe automatische Mischungen bleiben offen. |
| Familiengestaltung, Laufweiten, Sonderkontrast, Winkel und Logos | Native Zeichenstile pro Glyph nur dort, wo Darstellung und Bearbeitung robust bleiben | Familienmodus nicht pauschal als editierbar darstellen. Explizite Prüffälle für eingefärbte Buchstaben, Kontur und Vordergrund. |
| Bildkommentare, Review, Projektmetadaten | Gesonderte Metadaten oder InDesign-Notizen erst mit definiertem Datenschutz; keine internen Kommentare in sichtbares Motiv einbauen | Nicht Teil des IDML-Motivs. |
| Vorlagen, Startbild/Fokus, MKW-Setup und Schriftbibliothek | MKW-Dokument und Setup bleiben die bearbeitbaren Studio-Quellen. Projektgestaltungen können als IDML-Motiv exportiert werden | Startbild, Einstellungen, Browserdaten und Sponsorspeicher gehören nicht in IDML. |
| MKW-Sicherung, Autosave, Projektbibliothek, Wiederherstellung, Import | Eigenständige MKW-Workflow-Schiene; kein Rückimport von INDD oder IDML vorausgesetzt | PSD, MKW und bestehende Downloads unverändert; IDML ersetzt nichts in der Beta. |
| Instagram-/LinkedIn-Schnellexport, JPG/PNG/WebP/PDF, Vorschau | Eigenständige Formate; IDML ersetzt weder Export-Presets noch fertige Publikationsdateien | Sichtbare Beta zusätzlich im Speicherdialog und nur nach der Freigabe. |
| Wiki, Bedienhilfe, Bézier-Spiel, Drag-and-drop, Bedienoberfläche, Auswahl, Undo | Anwendungseigenschaften; InDesign hat eigene Werkzeuge und Verlaufslogik | Nicht Teil des Dateiaustauschs. |
| Diashow, Presentation, WebP-Konverter, Signaturgenerator | Separate Apps; kein IDML-Ziel | Ausserhalb dieser Studio-Exportabnahme. |

## Originalreferenzen

- [Adobe IDML Specification](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf) – native Geometrie, Inhalte, Swatches und Transparenz.
- [Adobe: mehrseitige Druckbögen](https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-documents/create-multi-page-spreads.html) – Island-Spreads und das Limit von zehn Seiten.
- [Adobe: Aussenschein als Effekt](https://developer.adobe.com/indesign/uxp/dom/api/o/outer-glow-setting/) – Farbe, Grösse, Deckkraft und Mischmodus.
- [Adobe: platzierte Photoshop-Dateien](https://helpx.adobe.com/photoshop/desktop/app-integrations/photoshop-file-behavior-in-indesign.html), [Smartfilter bearbeiten](https://helpx.adobe.com/photoshop/desktop/effects-filters/smart-filters/apply-and-manage-smart-filters.html), [Links ein- und ausbetten](https://helpx.adobe.com/indesign/desktop/add-graphics-and-media/manage-links/embed-unembed-images.html).

**Release-Gate:** Eine grüne Browser-/ZIP-/XML-Prüfung ist noch keine native Abnahme. Vor Main zuerst eine echte Datei mit Druckbogen, Winkel + Leuchten, Replica/Harriet, FD-Texten und Sponsorlogos in InDesign öffnen, Modifikationen durchführen, als INDD speichern und erneut öffnen. Die Beta soll mit nicht übertragbaren Fällen ehrlich umgehen und keine unbemerkte Vollseiten-Rasterung vornehmen.
