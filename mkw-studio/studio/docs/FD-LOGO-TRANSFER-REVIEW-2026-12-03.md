# FD-Kompatibilität: Logoübertragung · 3. Dezember 2026

Ausgang: `2d6a57f` (gemeinsame Bildausschnitt-Presets bereits live). B02 Schritt 3 des MASTERPLAN; kein neuer Backup-Einstieg, keine Entfernung alter Dateiöffnungs-/Bearbeitungswege. Die alte Aktion `allLogos` in `post-inspector.js` überträgt bisher das Logo samt proportionaler Position/Grösse über alle Ausgaben; normale Änderungen im gemeinsamen Editor sind dagegen zu Recht auf gleiche Abmessungen bzw. individuelle Eigenschaften begrenzt. Kein automatischer Wechsel dieser Standardregel.

## Umsetzung

- `static/campaign-model.js`: `logoTransferPlan` berechnet Änderungen der vorhandenen primären Logos je Ausgabe (Quelle, Sichtbarkeit, Drehung, zur Formatbreite proportionale Grösse und lokale Position). Gesperrte Logos und Ordner sowie fehlende und zusätzliche unabhängige Logos werden nicht überschrieben oder neu erzeugt. `applyLogoTransfer` passt die relevanten Eigenschaftsverknüpfungen an, damit gesperrte Formatfolger nicht indirekt verändert werden; übereinstimmende kopierte Eigenschaften folgen wieder ihrer Formatvorlage.
- `static/carousel-sidebar.js`, `static/campaign-ui.js`: Aktion im bestehenden Logo-Panel nur im gemeinsamen FD-Modus; gemeinsamer Material-3-Bestätigungsdialog mit genauer Wirkung, Anzahl und Ausnahmen. Abbrechen, wiederholte identische Übertragung und veralteter Dialog schreiben keinen Verlaufseintrag. Eine erfolgreiche Übertragung nutzt die bestehende geprüfte Projekttransaktion, Undo/Redo, Rendering und Autosave. Bestehende Logo-Effekte und andere Ebenen bleiben unverändert.
- Kein neues Dateiformat, Assetmodell, Exportpfad, Modus oder zusätzliche Abhängigkeit. Designer und FD-Backup behalten ihre bisherigen normalen Abläufe.

## Sechs Persona-Perspektiven

| Persona | Feedback / Prüfgegenstand | Status |
| :--- | :--- | :--- |
| Neue Nutzerin | Klar benannte Aktion im Logo-Panel, Bestätigung nennt Anzahl und Wirkung. | Gelöst |
| Erfahrener Designer | Bisheriger formatübergreifender Logo-Workflow mit proportionaler Geometrie, unveränderter Standardverknüpfung und Undo/Redo. | Gelöst |
| Senior UX-Experte | Bewusster Projektumfang, Abbruch ohne Mutation, No-op ohne neuen Verlauf. | Gelöst |
| UI-Expertin | Vorhandene Material-3-Button-/Dialogrollen, Fokus, Hell-/Dunkelansicht, schmale Seitenleiste. | Gelöst |
| QA-Entwicklerin | Reine Modellfälle für verschieden breite Formate, fehlende und zusätzliche Logos, lokale Overrides und Dateirundlauf. Browser-MKW-Test und bestehende Export-/Konvertierungstests. | Gelöst |
| Fehlersucher | Direkte/Ordnersperren und indirekte Formatverknüpfungen, Escape, Wiederholung und Undo/Redo; Validierung vor Übernahme. | Gelöst |

Dies ist eine analytische Persona-Prüfung mit automatisierten Tests, keine Nutzerstudie.

## Prüfstand

- `npm run format`, `npm run build`, `npm test`: 259 Modell-/Pakettests bestanden.
- Lokale Chromium-Prüfung: campaign-preview, campaign-migration, campaign-family-migration, material-inspectors, backup-retirement bestanden. Bestehende Konvertierungsfixtures prüfen unter anderem identische PNG-Pixel und echte PNG/PDF/PSD-Ausgaben. Keine neuen vertraulichen Altprojekte geöffnet oder verändert.
- Finale neue Logo-Aktion in Chromium und Firefox lokal bestanden; helle und dunkle Oberfläche visuell kontrolliert.
- Zwischenlauf 47070332548: Chromium wartete auf die Bestätigung des bereits geschlossenen Dialogs; Firefox prüfte den animiert gezeichneten Bézier-Krümmungskamm nach fixen 50 ms. Beide Tests warten jetzt auf den tatsächlichen Dialog-/DOM-Zustand. Keine Assertions entfernt und keine Laufzeitanpassung für diese beiden Testkorrekturen. Beide betroffenen Suiten lokal in Chromium und Firefox erneut bestanden.
- Endstand `aa10821` ist veröffentlicht. [GitHub-Gesamtlauf 47074785185](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47074785185): Chromium, Firefox, Windows und Studio-Gate bestanden. [Pages 47078290563](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47078290563) erfolgreich, HTML/JS/CSS bytegleich. `campaign-preview` tatsächlich live bestanden; mit dem nachfolgenden Bildgrössenstand erneut live geprüft.

## Weiter

Nächste B02-Etappe: numerische Bildskalierung (inzwischen abgeschlossen, siehe FD-IMAGE-SCALE-REVIEW) und Verwaltung eigener Logos im gemeinsamen Editor prüfen, weitere exklusive Altbedienungen und gemeinsame Dienste anhand ihrer Aufrufwege abgleichen; nur nach bestandener repräsentativer Altdatei-/Exportabnahme entfernen. FD-Backup bleibt für bestehende Projekte erreichbar. PSD bleibt verfügbar; IDML-Ausbau, weitere Editor-Funktionen und Vorlagen folgen ihrer dokumentierten Priorität.
