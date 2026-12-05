# UX-Schlussprüfung · MKW-Studio · 5. Dezember 2026

Ausgangsstand: [54b5233](https://github.com/noe-plain/noe-plain.github.io/commit/54b5233f5acde5b48fa37be4fa9e268a71434d9d). Die vollständige [Ausgangsmatrix](FINAL-UX-BASELINE-2026-12-04.md) bleibt als historischer Nachweis erhalten. Hier werden bestätigte Befunde und neue Prüfergebnisse getrennt dokumentiert.

## Prüfreihenfolge

Je Route: Element → direktes HTML-Parent → Gruppe → Panel → Gesamtablauf. Fünf fachliche Blickwinkel: neue Nutzerin, erfahrener Nutzer, UX/UI, Barrierefreiheit und QA. Das ist keine Nutzerstudie. Ein exakter CI-Lauf deckt Regressionen ab, ersetzt aber weder die fachliche Prüfung noch echte Eingabegeräte oder Screenreader.

| Prüfpaket | Umfang |
| --- | --- |
| Einstieg und Vorlagen | D01, D03, D23–D24, D35: Startaktionen, Vorlagenwahl/Bildplätze, Fokus, Hell/Dunkel, Ressourcen beim Moduswechsel. |
| Reihen, Seiten, Ebenen | D04–D08, D14: Zuordnung, Umformatieren, Karte/Panel, unabhängige Reihen, Anordnung und Abbruch, Altprojekte mit freigegebenen Testdateien. |
| Gestalten und Ansichten | D09–D14, D18–D19: Text, Formatierung, Bild und Winkel, Verläufe, Werkzeuge, Tastatur, Zoom, Pan und Pinch. |
| Sponsoren und Zugänglichkeit | D02/D15: Geltungsbereich, Feldnamen, Kontrast, Fokus, Abbruch und Rückkehr, getrennte Ausgaben. |
| Dateien und Export | D16–D17, D20–D22, D25: MKW und Wiederöffnung, Bild-ZIP/PDF, Auswahlscope, bestehendes PSD und technische IDML-Basis. Der neue IDML-Export bleibt getrennt im Testzweig. |
| Hilfe, Übersicht und Freigabe | D26–D28: Suche, aktives Kapitel, Kürzel, Hub und WebP. Exakten Kandidaten in Chromium/Firefox/Windows freigeben und die veröffentlichte Version prüfen. |

## Erste Korrektur: Sponsorenleiste

- **Element / Parent:** Die Auswahl bleibt nativ und beschriftet. «Mindestdicke der Leiste (bei 1080 px)» benennt das bearbeitete Mass. Kontrollkästchen stehen neben ihren Texten. Auf der hellen und dunklen Oberfläche wird für beide Auswahlfelder die definierte Material-Oberflächenfarbe verwendet.
- **Gruppe / Panel:** Der sichtbare Geltungsbereich ist mit dem Dialog als Beschreibung verknüpft. Designer: nur die gewählte Seite. FD: alle Formate der gewählten Bildreihe. Die Sponsorgruppen bleiben ein separates Fieldset.
- **Gesamtablauf:** Seite 2 per Tastatur öffnen; Aktivierung, Kante und Transparenz erreichen. Transparenz deaktiviert die Balkenfarbe. Escape verwirft und gibt den Fokus ans auslösende Element zurück. Der Dateitest prüft die getrennten Bereiche in FD und Designer sowie MKW und den bestehenden PSD-Export.
- **Fünf Perspektiven:** Neue Nutzer:innen sehen, wohin Änderungen gehen; erfahrene Nutzer behalten den kurzen Weg; UX/UI profitiert von zusammenstehenden Steuerelementen und Beschriftungen; die Fokus- und Labelstruktur ist browserseitig geprüft; QA behält den Nachweis für unveränderte Nachbarseiten und Dateiausgaben.
- **Bestätigter Ausgangsbefund:** Chromium/Axe meldete im dunklen Dialog zwei Caption-Kontraste von 2,87:1 und zwei Auswahlkontraste von 4,34:1. Nach der Korrektur meldete derselbe Test in Chromium bei 1366 × 768 hell und 900 × 650 dunkel keine Verstösse in diesem Dialog. Das ist keine vollständige WCAG-Abnahme.

Die manuelle Abnahme mit VoiceOver/NVDA, physischem Touch/Stift und einer Person ohne Studio-Vorkenntnisse bleibt separat. Keine Original-Altdateien oder neue Vorlagen voraussetzen.

## Einstieg auf einem kurzen Desktopfenster

Bei 820 × 560 endete der sichtbare Startdialog bei y=544. «Designer» reichte von y=459 bis 689, «Mit Vorlage starten» und «Projekt öffnen» begannen bei y=705. Das Fenster wurde unterstützt, aber drei Wege waren erst nach dem Scrollen ganz sichtbar.

- **Element / Parent:** Karten behalten Titel, Erklärung und Klick-/Tastaturfunktion. «Hilfe & How-to» erhält eine 44 px hohe Klickfläche. Die programmgesteuert fokussierte Überschrift bleibt für die Orientierung fokussierbar, sieht aber nicht mehr wie ein Eingabefeld aus.
- **Gruppe / Panel:** Bei kurzer Desktop-Höhe bleiben die zwei Modi nebeneinander. Die zwei anderen Starts stehen direkt darunter. Die kompakte Variante gilt nur ohne eigenes Startbild.
- **Gesamtablauf:** Die Varianten 761 × 520 und 820 × 560 prüfen alle vier Einstiege und die Hilfe im sichtbaren Dialog. Nachbarprüfungen decken Tastaturführung, Auswahl, Öffnen/Bibliothek, Projektisolation, Browserhinweise und die Bildvariante ab.
- **Fünf Perspektiven:** Die neue Nutzerin kann beide Modi vergleichen; der erfahrene Nutzer findet Vorlage und Öffnen sofort; aus UX/UI-Sicht bleibt die Hierarchie klar; für Barrierefreiheit bleiben echte Schaltflächen und Namen bestehen; QA schützt die Schmal-/Breit-, Foto- und Projektzustände.

### Vorlagen und Export · beobachteter Arbeitsablauf

Bei 1366 × 850, 834 × 1194 und 820 × 560 in Chromium: Einstieg über «Mit Vorlage starten», Vorlage «Konzertauftakt» wählen, Testbild und Konzerttitel einsetzen, im Designer öffnen, Exportdialog aufrufen. Die Galerie zeigt Name/Seitenzahl noch vor geladenem Vorschaubild. Bildplatz und Text sind getrennt beschriftet. «Im Designer öffnen» bleibt im festen Fuss sichtbar. Bei 820 × 560 liegt die Vorschau beim Editieren oberhalb des sichtbaren Ausschnitts; zu vertiefen bleibt, wie man zur Vorschau und zurück gelangt, ohne die aktuelle Eingabestelle zu verlieren. Im Export sind Qualität, Format und Zielreihe sichtbar; die Warnung bietet einen Weg zur betroffenen Ebene. Das ersetzt noch keine vollständige visuelle Prüfung der Exportvarianten.

D35: Im aktuellen Sponsor-Kandidaten wurden sechs isolierte Chromium-Kontexte ausgeführt. Beim Hin- und Rückwechsel blieben UI-Funktionen identisch, es war je ein aktiver Editor, Arbeitsbereich und eine Seitenleiste vorhanden, und es wurden keine weiteren UI-Scripts oder -Styles angefragt. Wiki war vor explizitem Öffnen nicht geladen.

### Vorlagen · Eingabe und Vorschau zusammenhalten

- **Bestätigt:** «Winkel Slidepost» bei 820 × 560 und 761 × 520. Nach dem Bearbeiten des Konzerttitels lag die Vorschau mehr als 1400 px oberhalb des Arbeitsbereichs. Auch der aktive Titel wurde teilweise vom festen Fuss verdeckt. Reproduziert in Chromium aus der Vorlagen-Auswahl heraus; kein künstlich geladenes Panel.
- **Korrektur:** Auf unterstützten Fensterbreiten bleibt das Original-Vorschaubild neben den Feldern. In kurzen Fenstern wird der Bildbereich verkleinert und zentriert, ohne Bildinhalt abzuschneiden. Der feste Kopf und Fuss dürfen ein fokussiertes Feld nicht verdecken. Keine zweite Vorschau, kein Wechsel in einen weiteren Dialog. Der Hinweis zu Bildfeldern hängt nicht mehr von deren Position ab.
- **Fünf Perspektiven:** Neulinge sehen den Zusammenhang zwischen Inhalt und Beitrag, erfahrene Gestaltende können während der Änderung vergleichen, UX/UI behält eine klare Zweiteilung, der Tastaturfokus und seine Rückkehr bleiben sichtbar, QA prüft schmale und grosse Fenster sowie Vorlage, Pflichtfelder und Weitergabe an den Designer.

### Export · Auswahl, Qualität und Abschluss in kurzen Fenstern

- **Bestätigt:** Beim Export eines neu erstellten Designers mit drei Seiten war die Auswahlliste bei 761 × 520 nur 8 px und bei 820 × 560 nur 29 px hoch. Der Qualitätsregler lag ausserhalb des sichtbaren Bereichs. Der Fuss reservierte bereits im Leerlauf 161 px für Status, 0 %-Anzeige und zwei Aktionen.
- **Korrektur:** Kompakter Kopf und Fuss, kleinere Vorschaubilder und Kontrollkästchen am Kartenanfang. Die Fortschrittsanzeige erscheint erst beim Export. Die Dateigrössen, Meldungen und Download-Aktionen bleiben erreichbar. Bei 761 × 520 wächst die Auswahl von 8 auf 108 px; bei 820 × 560 von 29 auf 145 px. Der Qualitätsregler ist in beiden Fenstern beim Öffnen sichtbar. Breite und hohe Fenster behalten ihre bisherige Darstellung.
- **Fünf Perspektiven:** Die neue Nutzerin erkennt gleich, was ausgewählt ist; der erfahrene Designer ändert Qualität und Auswahl ohne Umweg; UX/UI gibt den Arbeitsbereichen Vorrang vor einem leeren Balken; QA und Barrierefreiheit prüfen Tastaturauswahl, null Auswahl, Fortschrittsanzeige und tatsächlichen ZIP-Download.

### Designer-Seiten · Aktionen am fokussierten Eintrag

- **Bestätigt:** Am dritten Seiteneintrag funktionieren die Pfeiltasten, aber Umschalt + F10 öffnete nicht das Menü, das per Rechtsklick verfügbar war. Die separate Slide-Aktionsgruppe liegt in kurzen Fenstern ausserhalb des gerade sichtbaren Teils der Seitenleiste. Escape meldete auch im Ruhezustand, eine Verschiebung sei abgebrochen worden.
- **Korrektur:** Umschalt + F10 und die Menütaste öffnen die gleichen Aktionen für die fokussierte Slide. Escape schliesst das Menü und bringt den Fokus zurück zu genau dieser Slide; nur eine tatsächlich gestartete Verschiebung erzeugt den Abbruchhinweis. Der Hinweis zur Tastatur steht bei der Seitenübersicht.
- **Fünf Perspektiven:** Der sichtbare Hinweis ist für Neulinge auffindbar; erfahrene Nutzer müssen beim Tastaturweg nicht zur Maus wechseln. UX/UI nutzt ein gemeinsames Menü. Für Tastaturbedienung bleibt nach dem Schliessen die Position erhalten. QA vergleicht Maus und Tastatur im kurzen und im grossen Fenster und prüft Auswahl, Anordnung, Umbenennen und Seitenübertrag getrennt.

### FD-Bildoptionen · Einstieg, Orientierung und Rückkehr

- **Bestätigt:** Nach dem Scrollen schloss Escape zwar die Bildoptionen, beim nächsten Öffnen blieb aber dieselbe Scrollposition erhalten. Bei 761 × 520 lag die Kopfzeile dadurch bis zu 413 px oberhalb des Fensters; beim Öffnen mit Enter blieb der Fokus ausserhalb der Optionen. Untersucht bei 1366 × 850, 820 × 560 und 761 × 520 in hell und dunkel, mit drei künstlichen Bildreihen und langen Dateinamen.
- **Korrektur:** Bewusstes Neuöffnen zeigt den Anfang der Optionen und setzt den Fokus auf «Bildoptionen schliessen». Überschrift und Schliessen bleiben beim Scrollen sichtbar. Escape bringt den Fokus zur richtigen Bildkarte zurück. Interne Aktualisierungen setzen die Liste nicht absichtlich zurück. Bildreihen, Formate und Projektinhalt bleiben unangetastet.
- **Fünf Perspektiven:** Neulinge sehen sofort, welche Bildreihe sie bearbeiten. Für wiederkehrende Aufgaben bleibt das Schliessen erreichbar. UX/UI hält die Orientierung im Panel; Tastaturbedienung bekommt einen klaren Einstieg und Rückweg. QA prüft Öffnen, Scrollen, Wiederöffnen und unveränderten Projektzustand.

### Farbfenster · Verlauf zuerst als Form und Farbwert verstehen

- **Bestätigt:** Über ein frisch gezeichnetes Rechteck den Flächenverlauf geöffnet. Bei 761 × 520 musste man mehr als ein sichtbares Farbfenster hinunterscrollen, um von «Verlauf» zu «Punkte» zu kommen. Danach lagen der Titel und die Schliessen-Schaltfläche rund 474 px oberhalb des sichtbaren Bereichs. Derselbe Umweg trat bei 820 × 560 auf.
- **Korrektur:** Auf «Verlauf» folgen die fünf Verlaufsformen und die passende Vorschau. Der darunter beschriftete Farbteil bearbeitet den aktiven Farbwert; bei einer einfarbigen Fläche bleibt der Farbteil an seiner gewohnten Stelle. In kurzen Fenstern ist weniger Leerraum. Die Kopfzeile und «Schliessen» bleiben sichtbar.
- **Fünf Perspektiven:** Einsteigerinnen sehen sofort die Verlaufsarten; geübte Gestaltende erreichen den Typ direkt nach dem Moduswechsel; UX/UI trennt Geometrie und Farbe; der Fokus folgt der tatsächlichen Reihenfolge; QA prüft Punkt- und Rasterbedienung, alte Verläufe, Pipette und Datei-/Exporttreue.

### Designer-Text · beim ersten Schreiben sichtbar und schneller zur Schrift

- **Bestätigt:** Auf einer neuen weissen Zeichenfläche wurde Text standardmässig weiss angelegt. Der Text war im Projekt vorhanden, beim Schreiben war aber nur der Rahmen erkennbar. Bei 820 × 560 sprang «Design» ausserdem an den Anfang des Textpanels statt zu den Schriftfeldern.
- **Korrektur:** Neu gezeichneter Designer-Text startet auf dem einfarbigen Seitenhintergrund mit der kontrastreicheren der beiden Farben Schwarz und Weiss. Das ändert weder bestehenden Text noch explizit gewählte Farben oder FD-Vorgaben. «Design» bringt den Fokus zu «Schrift & Farbe»; Schriftfamilie und Schriftgrösse sind auch in kurzen unterstützten Fenstern direkt erreichbar.
- **Fünf Perspektiven:** Neue Gestaltende sehen sofort, was sie geschrieben haben. Geübte erreichen Schriftfamilie und -grösse mit einem Sprung. UX/UI unterscheidet Inhalt und Gestaltung. Der Tastaturfokus landet an der sichtbaren Zielüberschrift. QA prüft helle und dunkle Zeichenflächen, unveränderte bestehende Texte und dass der reine Panelsprung nichts im Projekt oder Verlauf ändert.

### Wiki-Suche und Datei-Rundlauf aus einer frischen Arbeit

- **Bestätigt:** Aus einer neuen Gestaltung die Hilfe geöffnet und «Rückgängig» gesucht. Bei 820 × 560 waren nach der Eingabe nur Suchfeld, Kapitelnavigation und Anfang der Einleitung sichtbar; die Treffer lagen darunter. Kein Fehler beim Suchindex, sondern ein Problem der Platzierung.
- **Korrektur:** Sobald ein Suchbegriff aktiv ist, nehmen die Treffer den Platz der Einleitung ein. In schmalen Fenstern tritt die Kapitelnavigation zurück; nach Leeren der Suche erscheint sie zusammen mit dem Einstieg wieder. Das Suchfeld bleibt fokussiert. Escape leert zuerst das Suchfeld und schliesst danach die Hilfe wie bisher.
- **Fünf Perspektiven:** Einsteiger sehen die Treffer ohne Such-Scrollen; geübte Nutzer behalten Enter und Escape; UX/UI rückt die Aufgabe vor die Einführung; Fokus und Trefferstatus bleiben für die Tastatur verfügbar; QA prüft leere Suche, Treffer, keine Treffer und das unveränderte Projekt.
- **Unabhängiger Rundlauf:** Über den tatsächlichen Download-Button als MKW gesichert und aus einem neuen Kontext wieder geöffnet. Name, Text und Textfarbe stimmten bei 1366 × 850 und 820 × 560. Keine Änderung an Dateiformat oder Sicherungslogik aus diesem Befund.

Die vollständige Browser-Matrix hielt zwei Punkte zurück: Die Wiki-Suche braucht auch ohne sichtbare Einleitung eine Hauptüberschrift. Der PNG-Pixeltest setzt die bisher implizit weisse Testschrift jetzt ausdrücklich; er vergleicht weiter dieselben exakten Referenzpixel. Die kontrastabhängige Vorgabe bleibt separat durch tatsächliches Zeichnen und Schreiben auf heller und dunkler Fläche geprüft.

### Ebenen und Ordner · Tastaturfokus bleibt an der Aktion

- **Bestätigt:** In Designer und FD bei 820 × 560 einen Ordner erstellt und mit Leertaste gesperrt, aufgeklappt und ausgeblendet. Die Zustände wurden korrekt geändert, aber der Fokus sprang jedes Mal zurück an den Dokumentanfang. Dasselbe geschah am Schloss einer einzelnen Ebene.
- **Korrektur:** Beim Neuaufbau der Ebenenliste bleibt der Fokus am selben sichtbaren Bedienelement. Ein bewusst per Schaltfläche erstellter Ordner wird direkt in der Liste fokussiert. Die Reihen- und Modellauswahl sowie die Regeln für gesperrte Ebenen bleiben unverändert.
- **Fünf Perspektiven:** Ein neuer Ordner ist sofort auffindbar. Geübte können Aktionen wiederholen, ohne zur Maus zu greifen. UX/UI und Tastaturperspektive behalten die Orientierung. QA prüft Fokus und Zustände in beiden Editoren, Umbenennen und Rückgängig.

### Abschluss der Browser-Runde und Grenzen

- **Ebenen:** Rückgängig/Wiederholen hat die Sichtbarkeit eines Ordners im Prüflauf wiederhergestellt und anschliessend erneut umgeschaltet. Dieselbe Schaltfläche blieb in FD und Designer fokussiert, auch wenn der gesamte Editor neu aufgebaut wurde.
- **Regression:** Beim Farbfenster überprüfte der Browser-Test nach einer Fensteränderung zunächst nur die sofort wirksame vertikale Zentrierung. Er wartet jetzt auch auf die horizontale Neuverankerung und verlangt an beiden Seiten mindestens 11 px Abstand. Die unveränderte Platzierung neben der Werkzeugleiste wird weiterhin separat geprüft.
- **Gesamtweg:** Start, FD und Designer, Bild- und Textbearbeitung, Vorlagen, Seiten und Ebenen, Farbfenster, Speichern, Öffnen, Export und Wiki wurden im Browser geprüft. Die [Baseline](FINAL-UX-BASELINE-2026-12-04.md) enthält die Zuordnung D01–D28/D35; die Befunde dieses Berichts ergänzen sie. Grün in der Browser-Matrix ist keine native Abnahme.
- **Separat:** VoiceOver/NVDA, physische Eingabegeräte und der Durchlauf mit einer echten neuen Nutzerin bleiben offen. IDML ersetzt PSD erst nach der separaten InDesign-Abnahme und Freigabe.
