# Wiki: Kurvenlernen, Leseposition und Tastenkürzel · 29. November 2026

## Ausgangspunkt und Quellen

Die eigene Übung wurde mit der laufenden Oberfläche von [The Bézier Game](https://bezier.method.ac/) verglichen. Übernommen wird das Lernprinzip mit einer breiten erlaubten Spur und wiederholbaren Einzelschritten, kein Quellcode und keine fremde Grafik. Die Studio-Griffregeln bleiben massgeblich: insbesondere Control für die andere Grifflänge, Shift für Winkel und Alt für unabhängige Griffe. Das Referenzspiel hat teilweise andere Tasten.

Offizielle Gestaltungseinstiege: [Material 3 Navigation drawer](https://m3.material.io/components/navigation-drawer/overview) und [Motion](https://m3.material.io/styles/motion/overview/how-it-works). Die Webseiten verlangen JavaScript und liefern im Textzugriff keine vollständig auswertbare Spezifikation. Daher wird weder eine vollständige Material-Konformität noch eine dort vorgeschriebene konkrete Dauer behauptet. Eine einzige bewegte Kapitelmarkierung, 220 ms und das konkrete Suchlayout sind eigene, kontextbezogene Gestaltungsentscheidungen. Vorhandene Theme-Rollen und reduzierte Bewegung werden weiterverwendet.

Der vorherige [GitHub-Lauf 46134369031](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46134369031) war in Chromium und Windows erfolgreich; Firefox scheiterte in der ersten Lernspiel-Lektion nach Touch-/Maus-Eingaben. Die alte [Pages-Veröffentlichung 46134368828](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46134368828) war erfolgreich. Das ist ausdrücklich keine erfolgreiche Firefox-Abnahme des alten Stands.

## Befunde, Änderungen und Akzeptanz

| Priorität / Fundstelle | Problem und Auswirkung | Änderung | Prüfkriterium / lokales Ergebnis |
| --- | --- | --- | --- |
| P1 · `hilfe/bezier-model.js`, `bezier-game.js` | Nur die abschliessende Bewertung erklärt nicht unmittelbar, welcher Zeichenschritt misslungen ist. | Sichtbarer 40 Einheiten breiter Toleranzstreifen (auf Nutzerwunsch von ursprünglich 64 verkleinert). Prüfung nach abgeschlossener Eingabe: nur den unzulässigen Schritt zurücknehmen; klare Meldung, vorhandene Punkte und Redo bewahren. | Gültige Schritte bleiben; falscher neuer Punkt und falscher numerischer Griff werden zurückgenommen. Alle neun Lektionen bleiben lösbar. Bestanden. |
| P1 · neues `hilfe/bezier-corridor.js` | Ein Endpunkttest würde eine diagonale Abkürzung über eine Ecke fälschlich erlauben. | Adaptive Bézier-Unterteilung mit Kontrollhüllen-Schranke; ganze Teilsegmente gegen die Vereinigung runder Zielstreifen prüfen. Griffe sind keine sichtbare Kurve und dürfen ausserhalb liegen. | Diagonale mit gültigen Endpunkten wird verworfen; gültige Kurve mit Griff ausserhalb wird akzeptiert. Modelltests bestanden. |
| P1 · Pointer-Abbruchbehandlung in `bezier-game.js` | Vorher wurde jedes Capture-Verlust-/Abbruchsignal als aktueller Drag-Abbruch behandelt. Neu gezeichnete SVG-Zielpfade konnten selbst Pointer-Ziele sein. Das ist ein konkretes Robustheitsproblem; die genaue Ursache des vorherigen Firefox-Ausfalls ist lokal nicht abschliessend bewiesen. | Dekorative SVG-Gruppen nicht interaktiv; stabile SVG-Fläche empfängt Berührungen. Pointer-ID prüfen; verspäteten Capture-Verlust ignorieren, solange die aktuelle Capture noch besteht. Echter Abbruch stellt den vorherigen Zustand wieder her. | Regression mit fremder und verzögerter Capture-Meldung, anschliessender Bewegung sowie echtem Abbruch besteht in Chromium. Neue Firefox-CI muss die plattformspezifische Wirkung bestätigen. |
| P2 · `hilfe/hilfe.js`, `hilfe.css` | Navigationsmarkierung folgt Links, aber nicht dem Lesen durch Scrollen. | Ein `aria-current`, eine animierte Hintergrundmarkierung, framegebündelte Positionsprüfung. Bei Bedarf nur die Themenleiste nachführen; deren Tastaturfokus nicht wegscrollen. | Tatsächlicher Kapitelwechsel, Suche, alte Anker, mobile zweispaltige Navigation und reduzierte Bewegung geprüft. Bestanden. |
| P2 · `hilfe/index.html`, `hilfe.js`, `hilfe.css` | Kürzel fehlen, einzelne Modifikatoren wirken je Kontext unterschiedlich. | 127 quellgeprüfte Einträge in zehn Bereichen. Suche nach Taste, Werkzeug oder Aufgabe; Bereichsfilter und Zurücksetzen. Alle 14 Werkzeugbuchstaben ausdrücklich erfasst. Ohne JavaScript bleibt die ganze Liste lesbar. | Filter, Einzeltaste W, Strg-Alias, kein Treffer, Escape, Tastatur, Axe und 390/700/1500 px geprüft. Test gleicht Werkzeugtasten automatisch mit `carouselToolKeys` ab. Bestanden. |
| P2 · `static/carousel-bootstrap.js` | Shift mit eckigen Klammern erzeugt auf üblichen Layouts geschweifte Klammern; ganz nach vorne/hinten funktionierte damit nicht. | Beide Zeichenvarianten erkennen. Im Test tatsächliche Shift-Klammer-Tasten verwenden. | Ausgewählte Form landet vor/hinter den anderen Formen; separate Logo-Sonderreihenfolge bleibt erhalten. Bestanden. |

## Bestätigter UI-Nachtrag: keine zusätzlichen Spielbuttons

Die Übung verwendet keine zusätzlichen Zeichen-Aktionsbuttons. Zeichnen, Fortsetzen, Verbinden, Schliessen und Undo laufen über die gewohnten Werkzeuge, Punkte und Tasten. Auf den danach präzisierten Nutzerwunsch erhält der gemeinsame Rahmen genau drei Navigations-/Hilfebuttons: Zurück, Weiter/Überspringen und Info. Das Zeichenfeld füllt den äusseren Rahmen vollständig aus; es gibt keine innere Zeichenbox. Oben links stehen Aufgabennummer und Name, unten innerhalb des Rahmens die originale Werkzeug-Pille (V/P/C). Alle Bedienelemente überlagern diese Fläche. Ein grösserer SVG-Ausschnitt lässt oben und unten Raum für die Overlay-Bedienung; Punktkoordinaten werden über die tatsächliche SVG-Transformation umgerechnet. Der Info-Bereich bündelt Aufgabenbeschreibung, Zielpunkte, Kurvenenergie, Zeichen-/Tastenhilfe, numerische Punkt-/Griffbearbeitung und die direkte Übungsauswahl. Escape schliesst zuerst die Hilfe und gibt den Fokus an das Info-Symbol zurück; die Übung bleibt offen. Beim Zeichnen schliesst die Hilfe, ohne den Schritt zu verschlucken. Alle Werkzeuge und Hilfen sind weiter erreichbar.

Nach Erfolg bleibt die Rückmeldung 1,2 Sekunden sichtbar, dann folgt die nächste Aufgabe. Eine neue Eingabe, Rückgängig, manuelle Navigation oder Schliessen verwirft den ausstehenden Wechsel. Nach der letzten Aufgabe bleibt die Abschlussmeldung stehen; freies Üben wechselt nicht automatisch. Der 40 statt 64 Einheiten breite Toleranzbereich wird wirklich geometrisch geprüft. Die vorbereiteten Kurven wurden entsprechend näher an die Vorgabe gelegt; die Ausrichtungsaufgabe prüft zusätzlich die Griffrichtung.

Neue Lernaufgaben: ein Kreis mit vier gekoppelten Kurvenpunkten, eine eigene Autokontur mit fliessender Dachkurve, gerader Unterkante und kreisförmigen Radbögen, eine eigene Flugzeug-Seitenansicht mit Flügel, Leitwerk und rundem Bug. Neun geführte Aufgaben plus freies Üben, keine kopierten Spielgrafiken. Die Browserprüfung zeichnet alle Konturen tatsächlich über Pointer-Eingaben. SVG-Punkte behalten ihre zugängliche Button-Semantik; ausserhalb bleiben nur Start/Schliessen für den Lazy-Lifecycle.

Replica LL Regular/Bold, originale Icons aus dem vorhandenen versionierten lokalen Sprite und bestehende Theme-Rollen halten die Übung nahe am Studio. Die Werkzeugwahl verwendet native Radio-Inputs mit sichtbarem Fokus und ausreichend grossen Trefferflächen. Die Zeigen-/Zeichenhilfen sind bedarfsweise aufrufbar, statt die Fläche mit Erklärtext zu füllen.

### Kürzere Oberfläche, gezieltere Hilfe

Die Wiki-Suche ergänzt die bisherige Kapitelfilterung um höchstens sechs priorisierte Unterthemen mit Kapitelkontext und kurzen Originalausschnitten. Treffer führen zu den vollständigen, passenden Schritten; Enter öffnet den besten Treffer und fokussiert die Überschrift. Lokale Begriffsalternativen behandeln unter anderem Zuschneiden/Ausschnitt, Text-/Schriftgrösse, Safezone/Schutzzone und JPG/JPEG. Reine Füllwörter in einer Frage werden ignoriert. Bestehende Anker, Suche in geschlossenen Abschnitten, Rücksetzen und Offline-Betrieb bleiben. Es gibt keine externe Suche, keine erfundenen Antworten und keine Netzwerkabfrage pro Eingabe. Die zusätzliche Themenindexierung geschieht nur beim Öffnen des ohnehin lazy geladenen Wikis. Die umfassendere Kürzung aller Studio-Beschreibungen bleibt U47; notwendige Labels, Sicherheits- und Fehlermeldungen werden nicht pauschal entfernt.

## Fachliche Gegenprüfung des Katalogs

Abgleich mit den zuständigen Handlern für Projekt/Arbeitsfläche, Werkzeuge, Transformation, Pfadzeichnen, Kurven, Formkonstrukteur, Texte/Clipboard/Vorlagen, Seitenliste, Menüs, Einstellungen, Export-/Vorlagenvorschau, Kommentare, Panel- und Scrollgriffe, Farbwähler, Sponsoren und Backup. Fundstellen liegen unter `static/`, insbesondere `carousel-input.js`, `carousel-transform.js`, `carousel-path-drawing.js`, `carousel-bootstrap.js`, `pages-panel.js`, `paint-picker.js`, `text-clipboard.js`, `template-text-fields.js`, `workspace-ui.js` und `post-text-stack.js`.

Im Abschlussdurchgang wurden zwei vertauschte Richtungsbeschreibungen der Seitenliste korrigiert und acht weitere Modifikator-Abläufe ergänzt. Alt-Ziehen dupliziert im Auswahlwerkzeug tatsächlich Objekte; im Formkonstrukteur zieht Alt Bereiche ab. Die vorherige gegenteilige Entwurfsbeschreibung wurde vor Veröffentlichung entfernt. Nicht existierende allgemeine Objekt-Ausschneiden- oder Cmd/Ctrl-Y-Projektaktionen werden nicht behauptet. Control am Mac-Kurvengriff wird von Cmd unterschieden. Native Betriebssystem-/Browserkürzel werden nicht als neue Studio-Funktionen ausgegeben.

Die Bestandsprüfung belegt den aktuellen Katalog durch Codeabgleich, nicht durch einen einzelnen Tastaturtest für jeden der 127 Einträge. Der automatische Vollständigkeitsschutz betrifft die Werkzeugtasten; weitere kontextbezogene Änderungen benötigen weiterhin redaktionellen Abgleich.

## Fünf Personas – Abschlussprüfung

| Persona | Rückmeldung und Entscheidung | Status |
| --- | --- | --- |
| Neue Nutzerin | Breite sichtbare Spur, verständliche Legende und Meldung «letzter Schritt zurückgenommen» erklären die Wiederholung. Griffe dürfen sichtbar aus der Spur herausragen. Freies Üben bleibt frei. | Simulierte Prüfung und konkrete Browserabläufe bestanden; keine reale unerfahrene Testperson beteiligt. |
| Erfahrener Nutzer | Frühere Arbeit und Redo bleiben bei Fehlversuchen erhalten. Nachschlagen nach Taste oder Werkzeug statt langer unstrukturierter Tabelle; Kontext verhindert falsche Erwartungen. | Maus, Touch, Zahlen, Undo/Redo und Filter geprüft. |
| Senior UX/UI-Designerin | Eine Markierung statt unabhängiger Animationen pro Link. Tastenkarten haben gemeinsame Raster, umbrechende Tastenkombinationen und klare Aufgabenhierarchie. | Desktopansichten visuell kontrolliert; 390/700/1500 px technisch geprüft. |
| Barrierefreiheitsexperte | Sichtbarer Fokus, native Suche/Filter, Statusrückmeldung, semantische aktive Navigation und numerische Alternative. Rücknahme wird textlich erklärt. Animation entfällt bei reduzierter Bewegung. | Axe und Tastaturabläufe bestanden; echte Screenreader-Abnahme offen. |
| Entwicklerin & QA-Testerin | Reine begrenzte Geometrie und separates Übungsmodell, kein Projektaustausch und keine Autosave-Mutation. Ressourcen bleiben erst auf Anforderung geladen. | Modell-/Browserregressionen bestanden; Firefox lokal nicht startfähig, neue GitHub-Abnahme separat. |

## Tatsächlich ausgeführte Prüfungen und Grenzen

- 253 Modelltests erfolgreich, einschliesslich Ganzsegment-Korridor, atomarer Rücknahme, Redo, freiem Üben und Werkzeugkatalog.
- Formatierung und Build erfolgreich; versionierte Lazy-Abhängigkeiten umfassen jetzt vier Scripts.
- Chromium: `wiki-navigation-shortcuts`, `bezier-game`, `wiki-illustrations`, `export-preview-space`, `path-continuation`, `paint-paths`, `seven-perspectives` erfolgreich. Letzterer erfasst 42 bestehende UI-Kontexte ohne automatische Accessibility-Verstösse.
- Abschlussläufe mit endgültiger Kürzelliste und anschliessend buttonfreier Spielbedienung: `wiki-navigation-shortcuts`, `bezier-game`, `wiki-training`, `material-paint-wiki` und `sponsors-help` erfolgreich (teilweise vor dem rein spielbezogenen UI-Nachtrag; Wiki-/Spielkern danach erneut geprüft).
- Im Spiel geprüft: neun Lektionen, Touch zu Maus, Zahlen-/Tastaturänderungen, Shift/Control, Capture-Abbruch, Undo/Redo, zulässige/unerlaubte Geometrie, Themes, schmale Fenster, Lazy-Wiederverwendung und unverändertes Studio-Projekt.
- Vorheriger lokaler Playwright-Firefox startet wegen fehlender `libmozglue.dylib` nicht. Ein isolierter Versuch mit dem installierten Firefox und dessen eigener BiDi-Schnittstelle beendete sich ebenfalls vor der Verbindung. Keine Neuinstallation, kein Benutzerprofil verändert. Keine lokale Firefox-Abnahme behauptet.
- Die Kurvenprüfung erfolgt beim Loslassen/Abschluss der Eingabe. Während des Ziehens darf eine Zwischenform vorübergehend ausserhalb liegen, damit sich ein gültiger Kurvengriff formen lässt. Der Streifen bleibt sichtbar; der Schritt wird erst danach bestätigt oder zurückgenommen.
- Unterteilung und Punkt-/Historienlimits begrenzen Rechenarbeit; keine gemessene allgemeine Geschwindigkeitssteigerung behauptet. Eine numerische Lern-Toleranz ist kein mathematischer Gleichheitsbeweis beliebiger Kurven.


### Nachtrag: Aufgabenfolge und schmalerer Bereich

Der Browserablauf prüft automatisches Weitergehen mit Tastaturfokus auf der Zeichenfläche, Abbruch durch Rückgängig/manuelle Aufgabenwahl/Schliessen sowie die letzte Aufgabe und freies Üben. Ein zusätzlicher Modelltest belegt, dass seitliche Abweichungen, die im früheren breiteren Bereich lagen, jetzt zurückgenommen werden. Die Übungsoberfläche und Studio-Projekte bleiben getrennt. 253 Modelltests und die betroffenen Browser-Suiten werden vor Veröffentlichung ausgeführt; die konkreten Endergebnisse stehen im Arbeitsnachweis.


### Letzte gestalterische Abnahme

| Perspektive | Entscheidung / Prüfkriterium |
| --- | --- |
| Neue Nutzerin | Eine Zeichenfläche, klarer Aufgabenname, feste Pfeile und eine einzige Info-Stelle. Die Info bündelt Aufgabe, Ansichtshilfen und vollständige Schritte. |
| Erfahrener Nutzer | Automatische Aufgabenfolge, direktes Überspringen und Zurück; Zeichnen bleibt bei den Studio-Werkzeugen und Tastenkürzeln. |
| UX/UI | Vollflächige Zeichnung hinter Overlays, originale Icons/Schriften, keine doppelte Zeichenbox oder dauerhaften Hilfetexte. SVG-Transformation statt unzutreffender Rechteckkoordinaten. |
| Barrierefreiheit | Native Radios und benannte Pfeil-/Info-Buttons, grosse Trefferflächen, sichtbarer Fokus, Info-Escape zuerst mit Fokusrückgabe, Zahlenalternative und Textstatus. Keine ausschliesslich farbliche Fehlermeldung. |
| Entwicklung / QA | Neun echte Pointer-Lektionen, atomare Fehlversuche, Timer-Abbruch, begrenzte Geometrie und keine Projektdatenmutation. Wiki-Layoutregeln auf die eigentliche Navigationsleiste begrenzt, damit sie den Info-Bereich nicht verschieben. |

Der zuletzt vollständig ausgewertete Check zu `eb8e4c4` war in Chromium und Windows erfolgreich, Firefox scheiterte weiterhin beim unmittelbar auf Touch folgenden Maus-Fehlversuch im damaligen Lernspiel. Die aktuellen Pointertests warten auf die verarbeitete Zeichenaktualisierung und behalten dieselben strikten Geometrie-/Rücknahmeprüfungen bei. Das ist keine bestätigte Firefox-Reparatur; die neue CI muss sie separat beurteilen. Ein lokal funktionsfähiger Firefox-Testbrowser steht weiterhin nicht zur Verfügung.


### Visuelle Gegenprüfung der Motive am Original

Die laufende Originalseite wurde tatsächlich in einem Browser angesehen: erste Lernkontur, Auto nach Überspringen der Einführung und anschliessende Flugzeug-Seitenansicht. Eigene Motive überarbeitet, keine Originalpfade oder Spielgrafiken übernommen. Der Kreis verwendet die übliche Vier-Bögen-Annäherung (maximale Radiusabweichung im Test unter 0,04 Einheiten bei Radius 120). Die Autounterkante ist zwischen den Rädern jetzt geometrisch gerade; gezielt einseitige Griffe vermeiden das vorherige Wellenmuster. Der Flieger verwendet eine klarere Seitenansicht und einen glatten gerundeten Bug. Zusätzliche Modellprüfungen kontrollieren diese Eigenschaften.

Die Autoaufgabe wird mit den vorhandenen Studio-Regeln gelöst: Alt/Option für einseitige Griffe, C zum gezielten Einkürzen eines Ausgangsgriffs, P zum Weiterzeichnen. Die Info-Anleitung erläutert das. Bei überlappenden Punkt-/Grifftreffern entscheidet der tatsächliche Abstand statt der SVG-Zeichenreihenfolge; dadurch bleiben kurze Radgriffe bedienbar. Der Browserablauf zeichnet auch diese Schritte wirklich nach und setzt keine fertigen Pfade in den Übungszustand ein.

**Endabnahme dieses Nachtrags:** 253 Modelltests, Formatierung, Build und Diff-Prüfung erfolgreich. Chromium: `bezier-game`, `wiki-navigation-shortcuts`, `wiki-training`, `material-paint-wiki` erfolgreich; nach der letzten Konturverfeinerung wurde `bezier-game` erneut vollständig erfolgreich durchlaufen. Die Aufnahmen von Kreis, Auto, Flieger und gesamtem Rahmen wurden tatsächlich angesehen. Zusätzlicher Freiraum im SVG-Ausschnitt verhindert, dass die Werkzeug-Pille die Konturen überdeckt. Alle neun Aufgaben wurden mit Klick-/Ziehgesten, beim Auto auch mit den echten einseitigen Alt-Griffen, gelöst. Keine externe Anfänger-/Screenreader-Abnahme und kein lokaler Firefox-Pass behauptet.
