# Firefox-Prüfung des Bézier-Lernspiels

Prüfstand: 2. Dezember 2026, Produktionsbasis `56fbcc6`. Der priorisierte Masterplan-Punkt Q01 hat Vorrang vor weiteren Produktänderungen: Die letzte Veröffentlichung war erfolgreich, der gemeinsame Testlauf scheiterte an einer Firefox-Prüfung des Lernspiels. Die Anwendung, bestehende Designs, MKW-Dateien und Signaturausgaben werden durch diese Testkorrektur nicht geändert.

## Befund und Gegenprobe

[Pages 46455795413](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46455795413) veröffentlichte die Signaturintegration erfolgreich. Im [Prüflauf 46455796638](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46455796638) bestanden Chromium und Windows ZIP. Firefox scheiterte beim ersten ungültigen Mausschritt unmittelbar nach einem Touch-Tipp: Erwartet war die Rücknahme des neuen Punktes, tatsächlich kam kein neuer Zeichenschritt an.

Die [gezielte Ereignisaufzeichnung](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46835344826) zeigt Touch-`pointerdown`/`pointerup`, danach für die Maus ausschliesslich `mousedown`, `mouseup` und `click`. Die `pointerdown`-/`pointerup`-Ereignisse der Maus fehlen bereits vor den Ereignisbehandlern des Lernspiels. Das Ziel lag innerhalb der Zeichenfläche und ausserhalb der überlagerten Bedienelemente.

Die [unabhängige Gegenprobe](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46835700071) verwendet eine leere Seite mit einem einfachen `div`, ohne Studio-Code. Vier getrennte Kontexte prüfen ohne eigenen Eingriff, mit `preventDefault`, mit Capture und mit ausdrücklicher Capture-Freigabe. Alle vier zeigen denselben Ausfall nach `touchscreen.tap()`, auch nach einer weiteren Sekunde. Die vorübergehenden Diagnose-Annotations sind bewusst markiert und enthalten Beobachtungen, keine normalen Produktfehler. Ihr Diagnosecode bleibt auf dem Prüfzweig und gehört nicht zum Produktionsstand.

Das ist ein reproduzierter Befund mit dem hier festgehaltenen Playwright 1.58.2 und dessen Firefox 146 auf Linux. Daraus folgt keine Aussage, dass jede native Firefox-Version oder ein physisches Hybridgerät denselben Fehler hat. Die offizielle [Playwright-Touchscreen-Dokumentation](https://playwright.dev/docs/api/class-touchscreen) beschreibt eine Tap-Emulation; ihre Ereigniserzeugung ist keine reale Geräteprüfung. [Pointer Events](https://www.w3.org/TR/pointerevents3/#pointer-events) bleiben die gemeinsame Anwendungsschnittstelle für Maus, Touch und Stift.

## Dauerhafte Korrektur

`tests/bezier-game.cjs` verwendet für den vollständigen Maus-, Tastatur- und Zahlenablauf einen Desktop-Kontext. Ein eigener Touch-Kontext prüft echte emulierte Taps, einen ungültigen Punkt ausserhalb des Korridors, den exakt erhaltenen ersten Pfad, die vollständige erste Übung sowie Undo und Redo. Chromium behält zusätzlich den Wechsel zwischen Touch und Maus. Die native Hybridbedienung von Firefox wird damit ausdrücklich nicht als abgenommen ausgegeben.

Die anschliessende Firefox-Prüfung deckte zwei verwandte Testannahmen auf: Ein auf Bildschirmkoordinaten gesetzter Griff landete bei 429,86 statt genau 430 Modelleinheiten. Die ungültige Zahleneingabe muss den tatsächlichen vorherigen Wert wiederherstellen. Der Test speichert deshalb den vorhandenen Wert vor dem Fehler und vergleicht danach exakt gegen diesen Wert. Das prüft den Zustandserhalt ohne eine browserabhängige Rundungsannahme und ohne höhere Toleranz für eine unerlaubte Änderung. Ebenso wird die Pfeiltastenbewegung von der tatsächlichen Punktposition aus geprüft, statt nach einer Mauszeichnung exakt die theoretische Zielkoordinate vorauszusetzen. Die Anzeige rundet wie bisher auf zwei Nachkommastellen.

Keine Zeichenprüfung wird deaktiviert. Die neun geführten Aufgaben, der Korridor, Capture-Abbruch, verspätete fremde Capture-Signale, Kurvenregeln, automatische Aufgabenfolge und deren Abbruch, Fokus, Tastatur, Axe, Themes, schmale Fenster, Lazy Loading und das unveränderte Studio-Dokument bleiben Bestandteil der Prüfung.

## Prüfung aus fünf Perspektiven

| Persona | Entscheidung und Prüfkriterium | Status |
| --- | --- | --- |
| Neue Nutzerin | Kein zusätzlicher Knopf und keine zusätzliche Erklärung für einen Fehler der Testumgebung. Gültige Punkte bleiben nach einem Fehlversuch erhalten. | Maus- und Touch-Ablauf prüfen den erhaltenen Pfad. |
| Erfahrener Nutzer | Zeichnen, Rücknahme und Wiederherstellung bleiben deterministisch; keine doppelte Verarbeitung durch zusätzliche Maus-Handler. | Produktlogik unverändert, Undo/Redo in beiden Kontexten geprüft. |
| Senior UX/UI-Designerin | Bestehender Rahmen, Werkzeug-Pille, Material-Farbrollen und Aufgabenführung bleiben erhalten. | Keine Änderung an Markup, Styles oder Produktressourcen. |
| Barrierefreiheitsexperte | Tastatur und numerische Alternativen bleiben voll geprüft; Eingabearten werden jeweils tatsächlich ausgeführt. | Automatische Prüfung; physische Geräte und manuelle Screenreader-Abnahme bleiben A11Y01. |
| Entwicklerin und QA-Testerin | Erst unabhängige Gegenprobe, dann gezielte Testkorrektur; exakter Vorher-/Nachher-Vergleich statt falscher Sollkoordinate. | Diagnose nachvollziehbar, Produkt-Workaround vermieden. |

## Prüfungen

254 Modell-/Dateitests, Formatprüfung und reproduzierbarer Build bestanden. Die generierten HTML-/Editor-Bundles bleiben unverändert. Lokal bestanden die Suiten `bezier-game`, `wiki-navigation-shortcuts`, `wiki-training`, `signature-tool` und `workspace-entry`; das Lernspiel wurde nach Ergänzung der separaten Touch-Prüfung erneut ausgeführt.

Die lokale separate Firefox-Installation wurde vollständig entpackt, blieb aber beim Start der Browserprozesse blockiert. Ein lokaler Firefox-Erfolg wird nicht behauptet. Die tatsächliche Linux-Firefox-Prüfung und der anschliessende Gesamt-/Veröffentlichungsstand werden unten anhand der abgeschlossenen GitHub-Läufe ergänzt.

Die veröffentlichte Toolübersicht und Signaturintegration wurden über acht tatsächlich abgerufene öffentliche HTML-/JS-/CSS-Dateien geprüft; alle sind bytegleich mit `56fbcc6`. Die drei vollständigen Original-HTML-Verträge wurden im lokalen Browser geprüft. Ein zusätzlicher Live-Formulartest mit Beispielkontakten wurde von der automatischen Freigabe wegen einer möglichen Übertragung von Kontaktdaten abgelehnt und nicht ausgeführt. Der öffentliche Dateiabgleich verwendet keine Formulareingaben.

## Firefox-Abnahme vor dem Push

Der [gezielte Firefox-Lauf 46837012558](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46837012558) ist erfolgreich abgeschlossen. Er prüft den gesamten dauerhaften `bezier-game`-Test auf Linux mit sichtbarem Firefox, einschliesslich aller neun Aufgaben, Tastatur, numerischer Eingabe, Fokus/Axe und dem eigenen Touch-Kontext. Die gleichen finalen Testbytes bestanden erneut lokal in Chromium. Die Diagnose-Dateien und ihr vorübergehender Workflow werden nicht nach `main` übernommen.

Der folgende vollständige Produktionslauf und die Veröffentlichung bleiben eine eigene Endkontrolle; der gezielte Erfolg wird nicht mit einem bereits abgeschlossenen Gesamtlauf verwechselt.


## Vollständige Endkontrolle

`b15565d` ist veröffentlicht. Der [vollständige Produktionslauf 46838146167](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46838146167) ist erfolgreich: Chromium, Firefox, Windows ZIP und Studio-Gate bestanden. Auch [Pages 46838144096](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46838144096) ist erfolgreich. Damit ist die zuvor offene Q01-Endkontrolle dieses Stands abgeschlossen. Die danach beauftragten Datenschutz- und Reihenänderungen haben einen [eigenen Prüfnachweis](SIGNATURE-PRIVACY-ROW-REVIEW-2026-12-02.md).
