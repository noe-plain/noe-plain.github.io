# IDML · Native Textgrundlinien vom 22. Dezember 2026

Ausgangspunkt war der veröffentlichte Stand `38ccde7`. Die Studio-Prüfungen und Pages-Bereitstellung waren erfolgreich. Die geprüften Live-Dateien stimmten mit diesem Commit überein. Im Masterplan war die vertikale Abweichung der FD-Titel auf dem InDesign-Objektexport offen.

## Korrektur

Studio setzt Zeilen anhand ihrer oberen Koordinate und der gemessenen Schriftgrundlinie. InDesign verwendet den Abstand zur Grundlinie der vorherigen Zeile. Die Umrechnung nutzt die vorhandenen Studio-Schriftmetriken. Der Text bleibt ein Rahmen mit originalen Absätzen und Zeichenformaten. Die native Rahmenoption `FixedHeight` übernimmt die erste Grundlinie. Die folgenden Zeilen erhalten den gemessenen Abstand als Zeilenabstand. Werte ausserhalb des gültigen Rahmenbereichs werden abgewiesen.

[Textmodell](../static/idml-text-model.js) · [Objektzuordnung](../static/studio-idml-objects.mjs) · [Paketwriter](../static/idml-package.js) · [FD-Browserprüfung](../tests/studio-idml-expanded.cjs).

## Native Abnahme

Die echte FD-Vorlage erzeugte zwei Formate. InDesign 2026 (21.6.0.57) öffnete den unveränderten Browserexport mit 810 × 1440 pt und 810 × 810 pt. Je Seite ein Textrahmen mit drei absatzweise bearbeitbaren Zeilen in Replica LL Bold (52,5/90/41,25 pt), zwei Bilder und ein editierbarer Kontrastverlauf. Kein Übersatz.

| Format / Grundlinie | Vorher (pt) | Studio-Soll / danach (pt) |
| --- | ---: | ---: |
| 9:16 · Übertitel | 946,840 | 938,531 |
| 9:16 · Titel | 1032,340 | 1018,090 |
| 9:16 · Untertitel | 1071,528 | 1065,000 |
| 1:1 · Übertitel | 616,840 | 608,531 |
| 1:1 · Titel | 702,340 | 688,090 |
| 1:1 · Untertitel | 741,528 | 735,000 |

Der aktuelle PNG-Vergleich bei 96 ppi auf Seite 1 ergab für die drei sichtbaren Textzeilen identische Oberkanten (1201, 1273 und 1381 px). Die erste Zeile unterscheidet sich an der Unterkante um einen Pixel. Neun RGB-Stichproben des Verlaufs weichen maximal um 1 pro Kanal ab. Die Messung belegt die geprüften Merkmale des Testmotivs. Eine vollständige Layoutabnahme aller Projekte steht aus.

«Konzert» wurde zu «Musikfest» geändert. Die gespeicherte INDD wurde geschlossen und erneut geöffnet. Titeländerung und Schrift blieben erhalten, kein Übersatz, zweite Seite weiterhin «Konzert». Die zusätzliche Designer-Probe öffnete mit drei Seiten, zwei Druckbögen und zwei Textrahmen ohne Übersatz, einschliesslich eines Textes mit leerem Absatz.

- IDML SHA-256 `cc589ec9073d9fddc998736915302d80eb160e38c4327486c9669229f8ab2d94`.
- Bearbeitete INDD SHA-256 `80ffc11be130cfadb0f0526a18b22ea99faad636ba583f2b9b8ac450f1e18960`.
- 319 Modell-/Pakettests, Formatierung und Build erfolgreich. Vier gezielte Chromium-Suiten für FD/Designer-IDML, Export-Isolation (MKW/PDF) und PSD erfolgreich.

[Adobe-Grundlinienoptionen](https://developer.adobe.com/indesign/uxp/dom/api/f/first-baseline/) · [Adobe-Zeilenabstand](https://helpx.adobe.com/indesign/desktop/format-and-style-text/character-formatting/adjust-line-spacing-with-leading.html).

## Veröffentlichung

Der Code `e59a41f` liegt auf main. Alle sechs Jobs des [vollständigen Prüflaufs](https://github.com/noe-plain/noe-plain.github.io/actions/runs/51031555405) und die [Pages-Bereitstellung](https://github.com/noe-plain/noe-plain.github.io/actions/runs/51034497396) waren erfolgreich. HTML, JS-/CSS-Bundle, IDML-Bedienmodul, Worker, Paketschreiber, Textmodell und Objektzuordnung sind live bytegleich. Der kombinierte Live-Browsertest erreichte beim zweiten Seitenaufruf zweimal einen Netzwerkfehler (ERR_SOCKET_NOT_CONNECTED). Der unveränderte FD-Prüffall lief anschliessend separat in einem frischen Browser erfolgreich. Die Live-IDML hat denselben SHA-256 wie die in InDesign geprüfte Datei.

## Sechs Personas

| Persona | Feedback / Prüfung | Status |
| --- | --- | --- |
| Neue Nutzerin | Die Vorlage lässt sich über den bestehenden Speicherdialog exportieren. | Gelöst |
| Erfahrener Designer | Ein zusammenhängender Textrahmen mit Schriften, Grössen und Text bleibt bearbeitbar. | Gelöst |
| Senior UX-Experte | Der Speicherdialog und die vollständige MKW im ZIP funktionieren wie bisher. | Gelöst |
| UI-Expertin | Alle sechs Grundlinien sind geprüft. Sichtbare Zeilenoberkanten in Seite 1 stimmen überein. | Gelöst |
| QA-Entwicklerin | Native Wiederöffnung, Paket- und Browserregressionen bestanden. Auto-Umbruch, Absatzabstände und leere Absätze erfordern eine eigene visuelle Abnahme. | Offen |
| Destruktiver Fehlersucher | Nichtfinite und ausserhalb des Rahmens liegende Grundlinien werden abgewiesen. Nicht passende Absatzstrukturen verwenden den bisherigen Satzweg. | Gelöst |

PSD bleibt bis zur repräsentativen Abnahme und Freigabe für F04 verfügbar.
