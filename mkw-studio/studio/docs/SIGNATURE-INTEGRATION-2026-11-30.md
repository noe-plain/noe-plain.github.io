# Signaturengenerator im MKW Studio · 30. November 2026

## Auftrag und Umsetzung

Der lokal hinzugefügte `MKW-Signaturgenerator-v3.html` wurde als Grundlage gelesen und in einen eigenen statischen Toolbereich `mkw-studio/signaturgenerator/` übernommen. Die lokale Originaldatei und andere nicht eingecheckte Dateien im ursprünglichen Repository wurden nicht verändert. In der Toolübersicht ersetzt der verfügbare Signaturengenerator die bisherige geplante PDF-Karte; Studio und WebP-Konverter bleiben erhalten. Die PDF-Planung bleibt pausiert.

Die Oberfläche nutzt Studio-Schriften, Material-Farbrollen, gemeinsame Hauptfarbe/Farbkonzepte, Hell-/Dunkeldarstellung, abgerundete Flächen und native beschriftete Formulare. `mkw-studio/appearance.js` teilt die kleine Theme-Anbindung mit der Übersicht, ohne den Designeditor zu laden. Die Übersichtsseite lädt den Generator erst bei Navigation. Die Generatorseite hat keinen Backend-, Konto- oder Installationsbedarf.

Links stehen Konzertbanner, persönliche Angaben und erweiterte Bilder/Links. Rechts bleiben Signatur, Kopieren und HTML-Download zusammen. Ausführliche Outlook-Hinweise sind über Info erreichbar. Auf schmalen Fenstern stapeln sich die Flächen; die unveränderte 420-px-Signatur darf in ihrem eigenen Vorschaufenster horizontal scrollen, nicht die ganze Seite.

## Signatur unverändert

Die Tabellenstruktur, 420-px-Breite, Arial-Typografie, Bildgrössen, Abstände, Farben, Links, Grussformel, Logo, Beispielbanner sowie der bestehende proportionale Bildimport stammen aus dem Original. Die Oberfläche ist vom Signaturinhalt über eine weisse, eigenständige Vorschau im gleichursprünglichen Sandbox-Iframe getrennt. Editor-CSS und Studio-Darkmode können dadurch weder Schriften noch Signaturfarben überschreiben. Das Iframe führt keine eigenen Skripte aus und wechselt beim Anklicken von Vorschau-Links nicht zu einer fremden Seite.

Vor der Änderung wurden drei Originalausgaben mit dem Originalgenerator tatsächlich erzeugt und als SHA-256-Verträge in `tests/fixtures/signature-contract.json` festgehalten:

- unveränderte Ausgangssignatur;
- andere Person mit drei beschrifteten Telefonnummern;
- Sonderzeichen, leere optionale Angaben und eigene HTTPS-Bild-/Socialadressen.

Der portable Browsertest lädt die entsprechenden HTML-Dateien aus dem neuen Generator herunter und vergleicht deren vollständige Bytes über diese Hashes. Die Ausgaben stimmen exakt überein. Auch der Wechsel von Studio-Hauptfarbe/Farbkonzept wird gegen die unveränderte Ausgabe geprüft. Die Signaturvorschau bleibt in Hell und Dunkel weiss, 420 px breit und in Arial mit der ursprünglichen Textfarbe.

## Bedienung und Robustheit

Die ursprünglichen Funktionen bleiben vorhanden: Konzertbanner per Auswahl oder Drag-and-drop, Logoersatz, öffentliche HTTPS-Bildadressen, fünf Sociallinks, eine bis drei Telefonnummern, Zurücksetzen, automatische Browser-Speicherung der persönlichen Angaben, Rich-HTML-Kopie, Textalternative, manuelle Auswahl und HTML-Datei. Derselbe Speichername `mkw-signature-person-v3` wird weiterverwendet. Banner/Logo werden wie zuvor nur für die laufende Sitzung übernommen; es wird keine neue dauerhafte Mediensammlung angelegt.

Ungültige Angaben haben benannte Hinweise direkt am Feld und verhindern den Export, bis sie korrigiert sind. Ein fehlgeschlagener Bildimport behält das vorherige Bild. Laden hat `aria-busy` und eine reduzierte Bewegungsalternative. Ein verweigerter Clipboard-Zugriff führt weiterhin zur manuell kopierbaren Auswahl. Frühere Fehlermarkierung wird bei späterem Erfolg entfernt. Beim Themewechsel werden Zwischenanimationen kurz unterdrückt, um kontrastarme Mischzustände zu vermeiden. Das native Hilfedialogfenster unterstützt Escape und gibt den Fokus zurück.

## Fünf-Persona-Prüfung

| Persona | Umsetzung und Rückmeldung | Abnahme |
| --- | --- | --- |
| Neue Nutzerin | Konzert aktualisieren, Vorschau und eindeutige Kopieraktion; vollständige kurze Outlook-Hilfe über Info. | Konkreter Browserablauf, keine externe Testperson. |
| Erfahrener Nutzer | Gemerkte persönliche Angaben, direkte Bildwahl, drei Export-/Kopierwege ohne unnötige Bestätigung. | Wiederöffnen und alle Funktionen geprüft. |
| UX/UI-Designerin | Gemeinsame Studio-Schrift/Farbe und ruhige Flächen; Signatur bleibt ein separater weisser Inhalt. | Hell/Dunkel und schmale Fenster geprüft, Ansichten visuell kontrolliert. |
| Barrierefreiheitsexperte | Native Felder/Details, verknüpfte Fehlermeldungen, klare Namen, Fokus und Escape, grosse Aktionen und reduzierte Bewegung. | Tastatur und automatische Axe-Prüfungen; keine echte Screenreader-Abnahme. |
| Entwicklerin / QA | Original-Outputverträge, isolierte Vorschau, gemeinsame kleine Theme-Anbindung und eigener portabler Browserablauf. | Drei bytegleiche HTML-Fälle, Bild-/Fehler-/Clipboard-/Speicher- und Navigationsregressionen. |

## Tatsächliche Prüfungen und Grenzen

- 254 Modelltests, Formatierung, Build und Diff-Prüfung erfolgreich.
- Chromium: neuer `signature-tool`-Ablauf sowie bestehender vollständiger `workspace-entry`-Ablauf erfolgreich. Die letzte erweiterte Endprüfung umfasst zusätzlich eigene Studio-Farbe, echten Clipboard-HTML-Inhalt, verweigertes Clipboard und Original-Signaturaufnahmen.
- Signaturablauf auch in der expliziten Firefox-Matrix und im allgemeinen Browserlauf; neue Dateien im Sparse-Checkout ergänzt.
- Keine tatsächliche Einfügung in eine installierte Outlook-Version und keine versendete Testmail. Bereits im Original genannte Outlook-Einschränkungen bei eingebetteten Bildern bleiben in der Hilfe benannt. HTML-/Browserprüfung ersetzt keinen E-Mail-Client-Test.
- Lokal kein funktionsfähiger Playwright-Firefox vorhanden. Kein lokaler Firefox-Erfolg behauptet; GitHub-Ergebnis separat prüfen.


## Veröffentlichungsabgleich am 2. Dezember

[Pages 46455795413](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46455795413) zu `56fbcc6` ist erfolgreich. Im [Prüflauf 46455796638](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46455796638) bestanden Chromium und Windows; der Firefox-Fehler lag im separaten Bézier-Lernspiel. Die Gegenprobe und dessen Testkorrektur sind im [Firefox-Prüfbericht](FIREFOX-INPUT-REVIEW-2026-12-02.md) dokumentiert. Acht öffentliche Hub-/Signaturdateien wurden tatsächlich abgerufen und sind bytegleich mit dem geprüften Stand. Die lokale Signatur- und Einstiegssuite bestanden erneut; drei vollständige Original-HTML-Verträge bleiben unverändert. Der öffentliche Abgleich verwendet keine Kontaktdaten oder Formulareingaben. Eine echte Outlook-Abnahme bleibt unverändert offen.
