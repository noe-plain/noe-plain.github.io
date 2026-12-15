# MKW-Dossier-Editor – Bestandsaufnahme und Plan

Stand: 15. Dezember 2026. Separater Entwicklungszweig, kein Link auf der Live-Startseite. Der Satzversuch enthält ausschliesslich fiktive Inhalte. Er ist kein MKW-Gestaltungsentwurf.

## Phase A: Was wir übernehmen

Drei private, visuell geprüfte Dossier-PDFs (A4, 6 / 8 / 9 Seiten) zeigen dieselbe Grundstruktur: Titelbild mit MKW-Logo; Innenseiten mit ruhigem Textraster, Logo, grossflächigem hellem Winkel, akzentuierten Zwischenüberschriften und Seitenzahlen. Typische Inhaltsmuster: Kurzüberblick oder Management Summary, Projektbeschrieb, Zielgruppen und Wirkung, Porträts, Kosten- und Finanzierungsplan, Antrag und Kontakt. Inhalt, Reihenfolge und Seitenzahl variieren. Der Export soll diese Muster als kombinierbare Module abbilden, keine fixen Seiten für jedes Kapitel erzeugen. Die gelieferten Referenzdateien sind flach, ohne zuverlässig extrahierbare Schrift oder Absätze; genaue Punktgrössen/Ränder müssen visuell oder an den Designquellen bestätigt werden. Keine Referenzdateien oder persönlichen Inhalte in Tests oder öffentlichen Assets.

Die gemeinsame Startseite ist `mkw-studio/index.html`; der Kartenkatalog ist `tools.js`. Bestehende Hub-Header, Material-Theme-Tokens, Symbol- und Logo-Assets wiederverwenden. Farbe des Tool-Themes vom Corporate Design im PDF trennen. Eigener Pfad `mkw-studio/dossier-editor/`, eigener Speicherbereich, eigener Build-Einstieg und Testfilter. Kein Eingriff in Diashow/Presentation; Studio-Speicher und Canvas-PDF nicht als Satzengine übernehmen. Letzterer rastert das sichtbare Layout; der Dossier-Export muss sichtbaren, markierbaren Text setzen.

## Phase B: Was wir vergleichen

| Option | Stärken | Grenze / Einsatz |
|---|---|---|
| Typst / Typst.ts WASM | Optimierter Absatzumbruch, PDF, flexible Tabellen, lokale Fontdateien und manuelle Umbrüche | Favorit für den Prototyp, noch keine Architekturfreigabe. Schweizer Muster, Tabellengrenzfälle und Browser-WASM prüfen. |
| Vivliostyle / Paged.js | CSS Paged Media, schnelle HTML-Iteration | Vergleichsvorschau. Im Browser PDF normalerweise über Druckfluss; CLI braucht zusätzlichen Headless-Browser; Lizenz und Qualität des Satzes prüfen. |
| Prince und LaTeX | Professioneller Vergleich für Zeilen- und Seitenumbrüche | Referenz für Satzqualität. Native Laufzeit und bei Prince kommerzielle Lizenz erschweren statischen Offline-Betrieb. |
| Browser-Blocksatz / PDF-Bibliotheken | Kleine Werkzeuge für einfachere Ausgabe oder PDF-Nachbearbeitung | Ohne eigene Satzlogik kein stabiler Mehrseiteneditor; nicht als Hauptlösung wählen. |

Quellen: [Typst-Absatzsatz](https://typst.app/docs/reference/model/par/), [Tabellen](https://typst.app/docs/guides/tables/), [Seitenumbrüche](https://typst.app/docs/reference/layout/pagebreak/), [Typst.ts](https://github.com/Myriad-Dreamin/typst.ts), [Paged.js](https://pagedjs.org/en/about/), [Vivliostyle](https://docs.vivliostyle.org/en/viewer/), [Prince](https://www.princexml.com/doc/cookbook/).

Wichtige Abgrenzung: Typst wählt die automatische Trennung anhand der Sprache; `lang: "de", region: "CH"` allein wählt kein Schweizer Trennmuster. Kandidat ist getrennte, lizenzgeprüfte de-CH-Musterverarbeitung, mit expliziten Trennausnahmen, geschützten Leerzeichen und manuellen Trennstellen. Die moderne Schreibweise gegen eine redaktionell geprüfte Liste testen; ein einfaches Ersetzen von ß oder ein globaler Bindestrich-Filter reicht nicht. Ein Maximum aufeinanderfolgender Trennungen als offene Anforderung behandeln, nicht mit einem blossen Strafwert gleichsetzen.

## Arbeitspakete, jeweils mit Freigabekriterium

1. **Referenz & CD:** Regeln für A4, Raster, Kopf- und Fusszeilen, Logo, Winkel, Akzent, Schriften und Titelbilder aus den Referenzen erfassen. Konkrete Markenwerte vor der Freigabe überprüfen. Replica LL und Harriet Text V2 nur dort verwenden, wo Webverteilung und PDF-Einbettung erlaubt sind. Bis dahin offene Testfonts; keine Schriftdateien in einer Dossier-Datei.
2. **Satz-Machbarkeit:** Synthetisches A4-Dossier in nativem Typst und danach in selbst gehostetem Browser-WASM kompilieren. Browser: ohne CDN, Compiler im Worker, Chromium und Firefox offline. Mit Paged.js oder Vivliostyle denselben kleinen Referenzfall vergleichen. Tests für moderne Schweizer Trennung, echte Zeilenwechsel, harte/weiche Seitenumbrüche, Titel mit Folgeabsatz, Absatzkontrolle, lange Zellen und Tabellenzeilen über eine volle Seite. Gate: kein stiller Verlust und nachvollziehbar bessere Satzqualität.
3. **Dokumentenmodell:** Versioniertes, typisiertes Blockmodell und klarer Exportadapter. Inhalte als Daten serialisieren, nie als rohe Typst-, HTML- oder JavaScript-Syntax ausführen. Abbruch bei unbekannten Blöcken oder mit lokalem Hinweis statt stiller Konvertierung. Tests: Reihenfolge, Undo-Grenzen, Teilabsätze und mehrere Gestaltungsprofile.
4. **Vertikaler Schnitt:** Von «Neues Dossier» zu drei kombinierbaren Modulen (Titelseite, Text, Kontakt), Vorschau und PDF. Vorschau rendert exakt die Bytes, die heruntergeladen werden. Revisionsmarke verhindert Export einer alten Vorschau. UI in stabiler, zugänglicher Reihenfolge: Struktur, Inhalt, Vorschau. Gate: vollständiger kurzer Ablauf ohne Einführung.
5. **Module, Medien, Budget:** Bilder/Fokus/Bildnachweis, Porträts, Management Summary, Tabellen, CHF-Budget und optionale Infoblöcke. Tabellenköpfe wiederholen, Summen centgenau, fehlende oder zu kleine Bilder melden. Keine Originalreferenzdaten in Fixtures.
6. **Dateien:** Versioniertes ZIP mit Manifest, Dokument und deduplizierten Medien; robuste Limits für Einträge, Grössen und Pfade. Lokale Autosicherung per IndexedDB, herunterladbare Projektdatei, Wiederherstellung und klarer Speicherstatus. Tests für beschädigte Dateien, fehlende Medien, alte Versionen, mehrere Tabs und Speichergrenzen.
7. **Export & Prüfung:** Digitale Ausgabe vs. hohe Qualität (Bildverarbeitung und Grösse, keine verdeckte Text-Rasterung). Prüfungen für Überlauf, leere Seiten, fehlende Angaben und überdimensionierte Tabellen. Beleg für A4, selektierbaren Text, eingebettete freigegebene Fonts, Links, Seitennummern und identische Vorschau-/Download-Bytes. PDF/X oder PDF/UA nur bei tatsächlich validiertem Profil.
8. **Prüfung & Integration:** Tests mit Personen ohne Gestaltungswissen, Tastatur, Zoom, Offline, 15-Seiten-Projekten und Fehlerfällen. Erst dann Hub-Karte und Noscript-Link, Regressionen für bestehende Tools und getrennte GitHub-Prüfungen vor Live. KI, DOCX und Mehrbenutzerbetrieb bleiben ausserhalb von V1; keine automatische Übermittlung von Dossierinhalten.

## Abgesprochene UX-Verbesserungen

- **Zwei Einstiege, dasselbe Dokumentmodell.** «Kurzdossier» startet mit Titel, Projektüberblick, Bedarf/Antrag und Kontakt. «Vollständiges Dossier» ergänzt Ziele, Programm/Umsetzung, Team/Porträts und Budget. Die Reihenfolge ist ein Startpunkt, keine Pflicht. Leere optionale Blöcke bleiben im Editor erkennbar und werden im PDF nicht ausgegeben. Keine Mustertexte automatisch ins produktive Dossier übernehmen.
- **Konkrete Hinweise statt zusätzlicher Satzregler.** Die Dokumentprüfung verlinkt zur betroffenen Stelle, nennt die Ursache und schlägt eine nächste Handlung vor. Beispiel für eine nicht zuverlässig darstellbare überlange Tabellenzeile: «Diese Zeile ist zu lang. Kürze den Text oder teile ihn auf zwei Zeilen auf.» Keine automatische Verkleinerung des Schriftgrads. Harte Layoutfehler blockieren den PDF-Export, Empfehlungen tun das nicht.
- **Praxistest vor V1.** Zwei Personen aus Sponsoring oder Geschäftsleitung bekommen ohne Einführung dieselben fiktiven fertigen Texte/Bilder und erstellen je ein kurzes und ein längeres PDF. Gegen den heutigen Ablauf vergleichen: Zeit vom bereitliegenden Inhalt bis zum versandfertigen PDF, Anzahl nötiger Gestaltungseingriffe, Stellen mit Rückfragen und ein PDF-Check. Rollen und Einladungen vor dem Test mit Noé koordinieren; die Verwendung echter Unterlagen ist für diese Prüfung nicht nötig.

## Ausgeführter erster Versuch

`npm ci && node compile.mjs && python3 verify.py` (Node und Poppler). Native Typst-Bindung 0.7.0, keine Browser-Behauptung. Erzeugt fünf A4-Seiten mit 64 Budgetpositionen über zwei Seiten, wiederholten Tabellenköpfen, langen Zelltexten, Zeilen-/Seitenumbrüchen, durchsuchbaren eingebetteten Testschriften und einem geprüften Link. Die Seiten wurden zusätzlich gerendert und visuell geprüft. Grenzen noch offen: Schweizer Muster, echte Markenfonts, Offline-WASM, Vorschauidentität und extrem lange Tabellenzeilen über ganze Seiten.
