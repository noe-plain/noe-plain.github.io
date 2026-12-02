# FD-Backup-Ablösung: Neue Projekte und Altdatei-Prüfungen

Ausgang `1442e83` (Produktstand `450ec1b`). Teil von B02. Der sichere nächste Schritt ist, ausschliesslich die Neuerzeugung eines alten FD-Projekts aus der Startseite und dem Einrichtungsdialog zu entfernen. Bestehende MKW-Dateien und Browsersicherungen öffnen weiterhin im kompatiblen Editor. Die ausdrücklich bestätigte Umwandlung in eine eigene neue FD-Kopie bleibt erhalten. Diese Etappe ist nicht die vollständige Entfernung des bisherigen Editors.

## Entscheidungen aus fünf Personas

| Persona | Entscheidung | Akzeptanzkriterium | Nachweis |
| --- | --- | --- | --- |
| Neue Nutzerin | Gleichwertige FD-Kampagnen-/Designer-Karten, keine dritte Moduswahl für neue Projekte. Alte Dateien über «Projekt öffnen». | Zwei Startkarten und zwei Einrichtungsoptionen; Öffnen über dieselbe Datei-/Bibliotheksoberfläche. | Chromium: Start, Einrichtung, echte Altdatei. |
| Erfahrener Nutzer | Originaldatei, vorhandene Browsersicherung und bisherige Ausgabe sichern. Umwandeln weiterhin ausdrücklich in eine Kopie. | Gleiches Artwork und Format vor/nach Konvertierung sowie beim Wiederöffnen; Abbruch kehrt zum Quellprojekt zurück. | Chromium: zwei PNGs pixelgleich, MKW-ZIP-Rundlauf, abgebrochene Bestätigung, gespeicherte Quellprojekt-Daten unverändert. |
| Senior UX/UI-Designerin | Bestehende Material-Oberfläche weiterverwenden, alten Link und dritte segmentartige Auswahl entfernen. | Gleich grosse Hauptkarten, klare visuelle Hierarchie, schmale Fenster ohne horizontalen Overflow. | Chromium: 1440/390 px neue Regression, 320/360/1450 px Material-Start, bestehende Einrichtungsvarianten. |
| Barrierefreiheitsexperte | Nativer Projektöffner, Fokusführung, eindeutige Umwandlungsaktion. | Enter öffnet, Escape beendet und gibt Fokus zurück; vorhandene Kontrast-/Axe-Prüfungen bleiben erhalten. | Chromium: Tastatur, Start-/Dialog-Axe und schmale Ansichten. Kein realer Screenreader-Test. |
| Entwicklerin & QA | Reale, eingefrorene Altdateien statt Neuerzeugung über die Oberfläche; unveränderte Import-, Validierungs-, Speicher-, Konvertierungs- und Renderpfade. | Beide aktuellen Modi neu erstellbar. Legacy-Tests öffnen echte MKW; keine Testschalter im Produkt. | 256 Modelltests und zehn gezielte Chromium-Suiten, vollständige CI vor Produktionsfreigabe erforderlich. |

## Umsetzung

Start-UI besitzt direkt die aktuelle FD-Karte; doppelte dynamische Kartenerzeugung und Backup-Link entfallen. Neue Projektentwürfe haben nur die Modi `preview` (aktuelle FD-Kampagne) und `carousel` (Designer); die bisherigen gültigen Formatgrenzen bleiben gleich. Auch «Neues Projekt» im Editor erzeugt keine neue alte FD-Kampagne. Die Bibliothek kennzeichnet weiterhin vorhandene alte Projekte als Backup und bietet die Umwandlung an. Keine Konvertierung erfolgt ungefragt. Das Wiki erklärt den neuen Zugang zu alten Dateien und behält die bisherigen Anleitungen als Referenz.

Die alten Tests werden auf die eingefrorene JSON-MKW-Basis und die normale Dateien-Öffnung umgestellt; die bestehenden Umwandlungs-, Editor-, Export- und Dateiformatprüfungen bleiben bestehen. Tests für die heutige Einrichtung nutzen deren zwei reale Modusoptionen. Designer-Tests nutzen unmittelbar die Designer-Startkarte. Die eingefrorene gzip-Referenz mit zwei synthetischen Designs prüft ausserdem den kompletten UI-Weg aus der Bibliothek, Abbruch, separate Kopie, gleiche Pixel und Dateirundlauf. Neue Testdaten sind klein und enthalten keine realen Kontaktdaten oder Fotos.

## Prüfung vor Freigabe

- Lokaler Build, Formatprüfung und 256 Modelltests erfolgreich.
- Lokal Chromium: 10/10 ausgewählte Suiten: `backup-retirement`, `backup-migration`, `backup-safe-copy`, `campaign-conversion-guard`, `campaign-preview`, `project-setup`, `workspace-entry`, `material-start`, `templates`, `project-dialogs` bestanden.
- Sichtprüfung Startseite und umgewandelte Kampagne anhand echter Browseraufnahmen. Neue gzip-Datei mit zwei Formaten: beide Ausgaben pixelgleich, Originaldatei und ursprünglicher Browserdatensatz unverändert, MKW-ZIP-Wiederöffnung pixelgleich.
- Weitere 14 lokale Chromium-Suiten vollständig bestanden: `text-workflow`, `text-editing`, `footer-messages`, `project-open`, `project-storage`, `project-file-drop`, `project-retention`, `mkw-zip-linked`, `native-incremental-save`, `seven-perspectives`, `material-consistency`, `material-ui`, `material-fields`, `post-safezones`. Der bestehende Audit erfasst 42 Kontexte ohne automatische Axe-Verstösse.
- Frisch geöffnetes 360 × 1000-Fenster mit reduzierter Bewegung visuell geprüft; Dialoghöhe 955 px und Inhaltshöhe 955 px (Vorgänger 968/981 px). Die zwei Hauptkarten und die Hilfe-/Öffnungswege sind erreichbar. Eine unmittelbar nach Fenstergrössenänderung kompositorisch fehlerhafte Aufnahme wird nicht als tatsächlicher Layoutfehler gewertet; der frische Vergleich war korrekt.
- Ergänzende historische Skripte ausserhalb des regulären Workflows: `export-edge`, `release` erfolgreich; `carousel-workflow` nach Wiederholung erfolgreich (zunächst neu gerendertes Element während Scroll-Aktion). `carousel` und `pages` scheitern an derselben veralteten Erwartung wie im unveränderten Vorgänger. `interface` und `editor-updates` scheitern auch im Vorgänger, dort bereits früher an einem nicht abgeschlossenen Start-/Importablauf; die neue Fixture öffnet korrekt und erreicht die späteren alten Text-/UI-Erwartungen. Diese vier Fälle wurden nicht als bestandene Prüfungen gewertet, Assertions nicht entfernt. Reguläre Abnahmen decken die betreffenden aktuellen Arbeitswege separat ab.
- Vollständige [GitHub-Vorabnahme 46889875849](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46889875849) auf `3646486`: 142 Chromium- und 127 Firefox-Suiten, Windows ZIP und gemeinsames Gate erfolgreich. Beide Browser: Modelltests, Formatprüfung und reproduzierbarer Build grün. Produktionspush erst nach diesem Ergebnis.

## Grenzen und nächster Schritt

Der alte Editor wird jetzt nur noch über bestehende Projekte verwendet. Vollständige Entfernung seiner exklusiven Komponenten/Logik erst nach dokumentierter Abnahme der noch benötigten Kompatibilitätsfälle. Frühere repräsentative Projekte wurden bereits auf Pixeltreue geprüft (Masterplan B02). Diese neue synthetische Fixture ersetzt keine Prüfung sämtlicher möglicher Altprojekte, und eine Prüfbibliothek ersetzt keine echte Photoshop-, Screenreader- oder Geräteabnahme.
