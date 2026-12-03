# B02 · Direkte Bildgrösse · 3. Dezember 2026

Ausgang: `aa10821`. Der bisherige FD-Backup-Inspector besitzt eine direkte numerische Bildgrösse; der gemeinsame Editor bot Bildausschnitt-Griffe und Presets, aber keine direkte Zahl. Die gemeinsame Darstellung bleibt erhalten.

- `static/photo-transform-model.js`: `scalePercent` und `scaleFromPercent` verwenden die Füll-Ausgangsgrösse als 100 %, nicht die Originalpixelgrösse. 0,1–10’000 % können ausdrücklich eingegeben werden. Wiedereingabe des dargestellten Werts bewahrt auch die intern höhere Genauigkeit. Kein neues gespeichertes Feld.
- `static/carousel-sidebar.js`: gemeinsames numerisches Feld für native Bilder und bildgefüllte Winkel, ausschliesslich der Bildinhalt wird skaliert. Vorhandene Material-3-Felder, Eingabevalidierung, Vorschau, Verlauf und Speicherlogik. Fehlendes Bild, Farbwinkel und gesperrte Ebenen bleiben geschützt. Rahmen, Bilddrehung, Spiegelung und Mittelpunkt bleiben unverändert.
- `tests/photo-transform.test.js`, `tests/browser.cjs`: reine Grenz- und Präzisionsprüfung; reale Eingabe mit Dezimalwert, keine Verlaufs-/Revisionsänderung bei gleicher/ungültiger Eingabe, unabhängige übrige Ebenen, Undo/Redo, Sperre in engem/dunklem Inspector, MKW-/Preset-Regressionsprüfung für FD und Designer.

| Persona | Feedback / Prüfung | Status |
| :--- | :--- | :--- |
| Neue Nutzerin | Prozentfeld bei den Bildinhaltsaktionen; Rahmen und Inhalt unterscheidbar. | Gelöst |
| Erfahrener Designer | Direkte präzise Eingabe, unveränderte Ausschnittgriffe/Presets; alter 100%-Bezug. | Gelöst |
| Senior UX-Experte | Gleiche Bedienung in beiden Modi; invalides Feld ändert kein Dokument; keine zusätzlichen Dialoge. | Gelöst |
| UI-Expertin | Bestehende M3-Felder und validierungsbezogene Hinweise, Titel und helle/dunkle Varianten. | Gelöst |
| QA-Entwicklerin | Reines Modell, keine neue Persistenz; gezielte echte Chromium-/Firefox-Fälle. | Gelöst |
| Fehlersucher | Identische, null, zu grosse, nicht endliche Werte und gesperrte Ebenen; Undo/Redo. | Gelöst |

Analytische Persona-Prüfung, keine Nutzerstudie. Keine vertrauliche Originaldatei verändert.

## Prüfstand

Formatierung, Build, 260 Modell-/Pakettests bestanden. Reale Chromium- und Firefox-Testfälle `campaign-preview` und `carousel-photo-effects` prüfen beide Editor-Modi sowie Bildwinkel, Vorschau und vorhandene gemeinsame Dateiwege. Der Zwischenlauf 47078203503 bestand Firefox und Windows; Chromium meldete zwei historische Erwartungen, dass kein numerisches Bildgrössenfeld sichtbar sein soll. Der PSD-/Darstellungsfall verlangt nun ausdrücklich genau ein Feld mit 100 % bei Bild und Bildwinkel; die unveränderte Prüfung der Spiegelungsbuttons und Exporte bleibt bestehen. Im Folgelauf 47082133297 meldete Chromium im unabhängigen Text-/Winkel-Inspector einen Kontrastbefund ohne Elementdetails; der Test wartet jetzt auf tatsächlich abgeschlossene Themenübergänge und meldet bei weiteren Befunden die konkreten Elemente und Gründe. Der lokal erneut bestandene Kontrasttest behält alle Regeln. Im Lauf 47085635304 wurden Chromium und Windows grün; Firefox hing beim Warten auf Animations-Promises in verborgener UI. Dieser Warteweg entfällt: der Audit nutzt jetzt die vorhandene Reduced-Motion-Einstellung und den tatsächlichen dunklen Themenzustand; die vollständige Kontrastprüfung und Node-Diagnose bleiben erhalten. Endstand `6b084d8`: [GitHub-Gesamtlauf 47089477183](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47089477183), Chromium, Firefox, Windows und Studio-Gate erfolgreich. [Pages 47093670124](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47093670124) erfolgreich, HTML/JS/CSS bytegleich. Die beiden echten Live-Suiten campaign-preview und carousel-photo-effects bestanden (2/2). Die PSD-/Darstellungsprüfung ist mit unveränderten Export-Assertions bestanden.

B02 ist weiterhin nicht vollständig abgenommen. Nächster konkreter Schritt: Abgleich der Verwaltung eigener Projektlogos und anderer verbliebener Altbedienungen; dann Kompatibilitätsoberfläche und nachweislich ungenutzte Dateien entfernen. Alte Dateien, PSD und sonstige gemeinsame Bearbeitungs-/Exportfunktionen bleiben erhalten.
