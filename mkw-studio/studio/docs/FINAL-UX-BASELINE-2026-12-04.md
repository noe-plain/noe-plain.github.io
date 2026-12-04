# Abschluss-Baseline · MKW-Studio · 4. Dezember 2026

Prüfgegenstand: veröffentlichter Commit [fee6aa6](https://github.com/noe-plain/noe-plain.github.io/commit/fee6aa6b322d04f06c302b9ba090a045983905ff), exakter Baum `504e3e5a903c18d050840f247713fea333b35853`. Der lokale Arbeitsstand wurde gegen die Baum-ID geprüft. Der [vollständige Vorab-Lauf](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47376870895) zählt 280 Modell-/Dateitests, Chromium 148/148, Firefox 133/133 und MKW-ZIP unter Windows. GitHub [Pages](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47382731022) war erfolgreich; Standard-URL, HTML und verlinkte JS-/CSS-Dateien wurden bytegleich bestätigt. Der [nachgelagerte Lauf auf main](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47382732227) war auf demselben Commit Firefox/Windows grün, Chromium 147/148: der einzige Fehler ist der unten beschriebene Wiki-Anker. Beide Resultate gelten gleichzeitig; das frühere Grün hebt den späteren Befund nicht auf.

**Lesart:** «Grün» bezeichnet die benannten automatisierten Wege in mindestens einem erfolgreichen exakten Lauf. «Teil» und «Offen» markieren zusätzliche Prüfgrenzen. Keine pauschale Freigabe oder Aussage über nicht geprüfte Originaldateien, menschliche Nutzer:innen oder vollständige Bearbeitbarkeit in Adobe-Programmen. Wo kein anderer Zusatz steht, liefen die benannten Browser-Suiten in beiden Browsern des grünen Vorab-Laufs.

| ID | Stand | Stärkster Nachweis auf diesem Stand oder Prüfgrenze |
|---|---|---|
| D01 | Grün | `material-start`, `material-bars`, `material-inspectors`, `material-setup`, `material-cards`, `material-consistency`, `floating-labels`, `dialog-layout`, `project-dialogs` und `export-panel`. Kein Inventar jedes Steuerelements auf jedem Gerät. |
| D02 | Teil | `audit-interactions`, `material-controls`, `material-fields`, `pages-panel` und `workspace-compatibility`: Namen, Browser-Axe, Tastatur/Fokus, Löschabbruch und Fehlermeldungen. A11Y01 mit VoiceOver/NVDA ausdrücklich erst nach Schlusskorrekturen. |
| D03 | Grün | `material-paint-wiki`, `paint-sampler`, `material-workflow`, `workspace-entry`: gemeinsame Werkzeuge, Fläche/Kontur, Modi, Fokus und schmale Anordnung. Die historischen Post-Fixtures sind kein dritter freigegebener Modus. |
| D04 | Grün | `row-format`, `row-folders`, `row-context`, `row-object-ownership`: Reihen, einheitliche Masse, Schutzzonen und sichere Ebenenzuordnung; `continuous-row` für reihenübergreifende Darstellung unter den D30-Rastergrenzen. |
| D05 | Grün | `row-workflow`, `page-transfer`, `spread-layout`, `spread-layout-files`: Hinzufügen, Sortieren, Duplizieren, Löschen, Abbruch, MKW und andere Reihen getrennt. |
| D06 | Grün | `inspector-width`, `inspector-split`, `designer-layout`, `ui-spacing`: Grössenbegrenzung, Tastatur, Persistenz und sichtbare Raumaufteilung. |
| D07 | Teil | `backup-retirement`, `backup-migration`, `backup-safe-copy`, `campaign-migration`, `campaign-hidden-texts` und `campaign-conversion-guard`: geprüfte Altdateien werden als bearbeitbare Kopien vorbereitet, ungültige werden abgewiesen. Keine erneute Abnahme privater Originale. |
| D08 | Grün | `campaign-cards`, `fd-card-texts`, `material-cards` und `campaign-preview`: Kartenbedienung, Metadaten/Dateinamen, Zoom sowie erreichbare Zusatzaktionen. |
| D09 | Grün | `text-workflow`, `text-soft-breaks`, `text-selection-panel`, `text-panel-ux`, `inline-fidelity`: direkter Text, weiche Umbrüche, Scope und Vorschau. |
| D10 | Grün | `designer-copy-safety`, `text-editing`, `advanced-typography`, `inline-fidelity`: Kopierpfade, Zustände, Textformatierung und Wiederherstellung. Keine Zusage beliebiger Formatimporte aus Fremdanwendungen. |
| D11 | Grün | `paragraph-size-flow`, `post-text-size-scope`: Grössenänderung im markierten Absatz, Folgelayout, unveränderte andere Absätze und Historie. |
| D12 | Grün | `text-justification`, `text-hyphenation`, `family-text-colour`, `text-leading-validation`, `advanced-typography`: Blocksatz, Silbentrennung, Scope und Familienfarbe; keine native Adobe-Layoutgleichheit. |
| D13 | Grün | `angle-axis`, `angle-fill`, `post-angle`, `legacy-photo-transform`, `shape-preview`, `carousel-photo-effects`: Geometrie, Crop/Masken, Transformation und Sichtbarkeitsprüfung. |
| D14 | Grün | `path-continuation`, `shape-preview`, `row-folders`, `post-safezones` und zusätzlich Chromium `paint-paths`, `path-bounds`, `paint-position`: Geometrie, Auswahl, Undo, Masken und Ebenen. |
| D15 | Grün | `sponsor-auto`, `campaign-family-migration`, `sponsors-help` im grünen Vorab-Lauf: Gruppen, Kontrast, Logo-/Leistenrendering, MKW/PNG/PSD. Nachgelagerter Wiki-Anker-Befund betrifft die Hilfe, nicht die Sponsor-Ausgabe. |
| D16 | Grün | `project-dialogs`, `project-open`, `project-retention`, `project-storage`, `mkw-zip-linked`, `native-incremental-save`: Wiederherstellung, fünf Plätze, tabübergreifender Konflikt, 50 Bilder, Abbruch/Rollback und Asset-Lebenszyklus. |
| D17 | Grün mit Messgrenze | `native-incremental-save`, `mkw-zip-format`, `mkw-zip-linked` sowie Windows ZIP. Lokale Chromium-Stichprobe mit 50 synthetischen Bildern: 26’391 statt 28’343’044 geschriebene Bytes, 833 ms inklusive Browsersicherung; keine allgemeine Zeitprognose. |
| D18 | Grün | `setup-file`, `settings-redesign`, `colour-combinations`, `post-safezones`; zusätzlich Chromium `user-fonts`: Setup und Font-Übergabe getrennt von Projektdaten, Fehler/Rollback. |
| D19 | Grün mit Messgrenze | `zoom-ui`, `interactive-performance`, `row-performance`, `modifier-scroll`, zusätzlich Chromium `asset-cache`: Zoom/Pan/Pinch und stabiler sichtbarer Bereich. Kein Leistungsversprechen für schwächere reale Geräte. |
| D20 | Grün | `carousel-export-images`, `carousel-pdf`, `export-panel`, `export-colour`, `five-person-check`: echte Farben-/Format-/Datums-/Dateifälle. Browser leiten keine Druckvorstufenfreigabe ab. |
| D21 | Grün | `row-export`, `export-preview-space` und `mkw-zip-ui`: Vorschau und gewählte Reihe, tatsächlicher ZIP-Export mit vollständigem MKW und erneutes Öffnen. |
| D22 | Teil, Bestand bleibt | `psd-editability`, `psd-post-editability`, `row-psd`, `spread-layout-files`: Struktur, Ebenen, Slices und Rasterreferenz. [Historische native Photoshop-Abnahme](RELEASE-2026-10-28.md) gilt nur für deren eingeschränkten Umfang; kein neuer Photoshop-Funktionsausbau vorgesehen. PSD bleibt live bis Freigabe des IDML-Ersatzes. |
| D23 | Grün | `template-guidance`, `template-library`, `template-placeholders`, `template-text`, `approved-templates`: Bearbeitung/Abbruch im Browser und Projekt-/Asset-Rundlauf. |
| D24 | Grün mit Quellgrenze | `approved-templates` zusätzlich lokal: Katalog 4, drei Vorlagen durch Galerie und Befüllen in den Designer, 6 Bildplätze/Ausschnitte im Slider, 40-px-Abstand, Winkel unter Bildern, Schriftrollen und MKW. Keine neue Originaldatei-Freigabe aus InDesign. |
| D25 | Historisch grün, Ersatz offen | `idml-package` und `indesign-source-fixtures` am Live-Stand: technische Basis und Quellen. Leere Einseite und einfacher Textrahmen historisch nativ abgenommen. Kein fertiger IDML-Inhaltsexport auf Main, aktuelle native Abnahme separat. |
| D26 | Offen: Anker | `wiki-training`, `wiki-illustrations`, `wiki-navigation-shortcuts`: Suche, Tastatur, lazy Wiki. Der Main-Nachlauf deckte einen kurzzeitig falschen aktiven Kapitelhinweis beim Sprung zur Typografie auf (siehe unten). |
| D27 | Teil, separater S02-Schritt | Auf diesem exakten Baum führt `mkw-studio/tools.js` zum verfügbaren WebP-Konverter mit «Redesign geplant»; eine PDF-Werkzeugkarte gibt es nicht. Keine Vorwegnahme der getrennten Hub-/WebP-Abnahme und keine Behauptung eines separaten PDF-Werkzeugs. |
| D28 | Teil: beide Läufe dokumentiert | Vollständiger grüner Vorab-CI-Lauf und erfolgreiche Pages-Auslieferung; der spätere 147/148-Chromium-Befund wird nicht übergangen. |
| D35 | Grün mit Messgrenze | `ui-resource-probe` auf exaktem Baum: Chromium 158.0.8127.0 und Firefox 146.0.1, je 6 frische Kontexte (3 pro Modus); beim Eintritt/Wechsel keine zusätzlichen UI-Script-/CSS-Anfragen, identische Funktionsreferenzen, ein Editor, Wiki nicht geladen. Kein Safari-/Grossfoto-/Geräte- oder Zeitgewinnnachweis. |

## Befund aus dem Main-Nachlauf

**Wiki: Aktives Kapitel erscheint beim Sprung kurz falsch (D26/D28).** Reproduktion: Wiki öffnen, «Rahmenpunkte» suchen, im Ergebnis im Designer-Kapitel auf «Wörter und Absätze formatieren» klicken. Das Ziel «Typografie» im Kapitel «Texte» wird geöffnet und die Suche gelöscht. Der Scroll-Indikator meldet jedoch vor dem Einrasten kurz wieder «Im Designer gestalten». In der lokalen Chromium-Aufzeichnung blieb das Ziel beim Klick zunächst ca. 9535 CSS-Pixel unter dem sichtbaren Rand; die Kapitelzustände waren `Texte → Designer → Texte → Designer → Texte`. Ursache ist das Zusammenwirken aus Aufdecken, weichem Ankerscroll und sofortigem Scroll-Spy. Ein gezielter unmittelbarer Sprung nur beim Aufdecken eines versteckten bzw. gefalteten Ziels hielt den Zustand in allen 48 erfassten Folgeframes bei «Texte». Das ist eine getrennte Korrekturprüfung, noch kein Live-Befund «erledigt». Kein Datenverlust. Priorität: vor finalem Wiki-UX-Abschluss.

## Von innen nach aussen · einen Konzertpost gestalten

Weg: Start → Designvorlagen → «Konzertauftakt» → Konzerttitel und Foto einsetzen → Designer → MKW sichern → Bildexport. Synthetische Daten, keine Originalfotos. Gelesen und geprüft wurde die jeweils echte DOM-Hierarchie; die fünf Rollen sind Blickwinkel desselben fachlichen Reviews.

| Ebene | Beobachtung |
|---|---|
| Element | Mehrzeiliges Titelfeld `#template-text-auftakt-5` heisst für die Bedienung «Text: Übertitel und Titel – Slide 1». Zeilen und Formatrollen bleiben unterscheidbar; der Bildplatz hat ein eigenes Uploadfeld. |
| Direktes Parent | Das Titelfeld steht im `span.studio-floating-field` mit zugeordnetem Label, darüber folgt `.template-text-field`. Der Name bleibt beim Befüllen erkennbar statt mit dem Platzhalter zu verschwinden. |
| Gruppe | `section.template-layer → .template-group-fields → section.template-content-group` bündelt verwandte Felder. Der bestätigte Katalogtest behält die vier Titel-/Textgrössen (64/110/110/36) und Harriet Regular im Untertitel. |
| Panel | `#templateLayers → .template-content-fields → form#templateFill` ordnet Eingaben und Vorschau. Bei der geprüften Vorlage bleibt genau ein benötigter Bildplatz; der sichtbare Fortschritt bezeichnet ihn als vollständig. Im Speicherdialog bleiben MKW und Übergabeformate getrennt. |
| Gesamtablauf | Der integrierte Vorlagenlauf erzeugte eine Designer-Seite und prüfte Rückkehr aus MKW ohne Layoutänderung. Die Export-Suiten ergänzen echten Download, Pixelabmessungen und Auswahlscope. Die Startwege für FD und Designer sind nicht mit dem alten FD-Backup zu verwechseln. |

| Persona | Stärken im geprüften Weg | Nächste offene Prüfung |
|---|---|---|
| Neue Nutzerin ohne Gestaltungswissen | Vorlage und benötigter Bildplatz reduzieren Vorwissen; Name und Fortschritt bleiben verfügbar. | Direktlinks im Wiki nach der Ankerkorrektur erneut nachvollziehen. |
| Erfahrener Nutzer mit Zeitdruck | Ein Titelblock statt vier Einzelfelder; vorhandene Satzrollen und MKW-Rundlauf erhalten. | Keine repräsentative Messung realer grosser Projekte oder importierter Vorlagen. |
| Senior UX/UI-Designerin | Feld → Gruppe → Vorschau folgt derselben Aufgabe; «Dateiname» ist nicht mit Projektmetadaten vermischt. | Kapitelanzeige beim Suchsprung stabilisieren, ohne weitere Navigationsebene. |
| Barrierefreiheitsexperte | Feldname unabhängig von Farbe; automatisierte Browser-Fokus- und Benennungsprüfungen. | VoiceOver/NVDA nach den Schlusskorrekturen; Tastaturwiedergabe ist kein Ersatz dafür. |
| Entwicklerin und QA-Testerin | Reproduzierbarer Katalog-/Dateirundlauf und nachvollziehbarer später CI-Fehler. | Bearbeitungstreue echter nächster IDML-Kandidaten getrennt nativ abnehmen; PSD bleibt. |
