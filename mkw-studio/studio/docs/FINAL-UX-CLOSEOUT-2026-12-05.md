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
