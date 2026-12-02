# Lokale Signaturdaten und feste Designer-Reihen

Stand: 2. Dezember 2026, Ausgang `b15565d`. Zwei Nutzeraufträge werden gemeinsam geprüft: lokale persönliche Signaturdaten mit echter Löschung und neuem Instagram-Standard sowie der ungewollte Reihenwechsel übergrosser Designer-Objekte. Die bestehende Signaturgestaltung und die gemeinsam verwendeten Editor-/Dateimodelle bleiben erhalten.

## Signaturengenerator

Die persönlichen Felder verwenden weiterhin ausschliesslich den vorhandenen `localStorage`-Eintrag `mkw-signature-person-v3`. Bestehende gespeicherte Angaben werden übernommen. Frische Browser und erfolgreich gelöschte Profile beginnen mit leeren persönlichen Feldern; fremde Kontaktdaten sind nicht mehr vorbelegt. Die Anwendung hat weder einen Speicherserver noch Tracking- oder Analyseaufrufe.

Die Speicheranzeige bestätigt nur erfolgreiche Schreibvorgänge. Bei verweigertem Speicherzugriff wird ausdrücklich angezeigt, dass Angaben nur auf der geöffneten Seite vorhanden sind. Die gut sichtbare Aktion «Gespeicherte Daten löschen» verwendet `removeItem`, statt wie bisher Vorgaben neu zu speichern. Sie leert auch die persönlichen Felder, schreibt beim Rendern/Neuladen nichts zurück und löscht keine anderen Studio-Einstellungen. Eine fehlgeschlagene Löschung meldet den Fehler; sie täuscht keine erfolgreiche Entfernung vor. Andere offene Signatur-Tabs leeren ihre persönlichen Felder nach dem Löschereignis ebenfalls. Identische Speichertexte werden nicht bei jedem Tastendruck erneut als Live-Meldung gesetzt.

Die bisherige HTML-Escaping-Funktion und die HTTPS-Prüfung für Adressen bleiben erhalten. Eine seitenbezogene Content Security Policy erlaubt eigene Skripte, verhindert Inline- und fremde Skripte sowie Hintergrundverbindungen und setzt eine Referrer-Regel ohne Weitergabe der Seitenadresse. Persönliche Texte fliessen nicht in Ressourcenadressen ein. Die Vorschau lädt auch eingegebene externe Banner-/Logoadressen nicht automatisch nach, sondern verwendet die lokalen Bilder. Der kurze Hinweis unter den Bildadressen macht diesen Unterschied sichtbar. Die Adressen bleiben im fertigen HTML erhalten; das Laden durch Outlook oder beim Öffnen der exportierten Datei ist eine separate, bewusst verwendete Funktion.

Diese Schutzmassnahmen begrenzen die Skripte dieser Seite. Sie machen `localStorage` nicht zu verschlüsseltem oder pro URL-Pfad abgeschottetem Speicher: Bereits erlaubter Code derselben Origin kann technisch darauf zugreifen. Die statische Anwendung kann diese Grenze nicht durch Escaping allein beseitigen. Grundlage: [localStorage und Origin](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage), [CSP script-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src), [Sandbox-Iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#sandbox).

Der Instagram-Standard ist genau die vorgegebene Adresse `https://instagram.com`. Sie steht im Eingabefeld und der Vorschau und wird in HTML sowie reinem Text kopiert. Auch bei verweigerter moderner Clipboard-API setzt der Kopierbutton beide Formate über einen nativen, vollständig lokalen Ausweichweg. Ein vorübergehendes Textfeld und der Kopierhandler werden danach sofort entfernt; Fokus und manuelle Auswahl bleiben erhalten. Die abgeschirmte Vorschau bekommt keine Skriptausführung. Selbst eingegebene andere Social-Adressen bleiben zulässig. Tabellen, Arial, 420-px-Breite, Bildskalierung, Signaturfarben und die übrigen Funktionen bleiben erhalten. Drei bestehende vollständige Original-HTML-Verträge mit ausdrücklich gesetzten Eingaben sind weiterhin bytegleich.

## Designer

Bisher wurde die Zugehörigkeit beim Erstellen und Bewegen aus der umschliessenden Geometrie neu bestimmt. Bei rückwärts aufgezogenen Winkeln oder übergrossen Formen konnte deren linke obere Ecke bereits in der vorherigen Reihe liegen. Das Objekt wurde dadurch dieser Reihe zugeordnet und dort dargestellt.

`carousel-policy.js` trennt jetzt die Seite unter einem Mauspunkt und die bestehende Objekt-Zugehörigkeit. Erstellen merkt sich die Reihe am ursprünglichen Startpunkt, bevor Einrasten oder umschliessende Rechtecke berechnet werden. Formvorschau und fertiges Objekt verwenden dieselbe Zuordnung; neue Pfade übernehmen ihren ersten Punkt. Normales Verschieben, numerische Positionierung, Grössenänderung und Pfeiltasten behalten eine gültige vorhandene Zuordnung. Für einen bewussten Wechsel ohne Ziehen steht bei «Position & Grösse» die native Auswahl «Reihe» bereit. Sie erhält den Abstand zum Reihenursprung und dieselbe Objekt-ID; der Kandidat wird vor der Übernahme validiert. Gesperrte Elemente und die ausgenommenen Kompatibilitätsfälle bekommen keinen Transferweg. Es gibt keine nachträgliche Migration gespeicherter Designs.

Der Nutzer hat den bewussten Wechsel direkt auf der Arbeitsfläche bestätigt: Erst beim Loslassen innerhalb einer anderen Reihe wird die Auswahl dieser Reihe zugeordnet. Blosse Überlappung, Vergrössern, ein Ablegen im Zwischenraum und Bewegungen innerhalb derselben verbundenen Reihe lösen keinen Wechsel aus. Eine temporäre Zielmarkierung mit Text und kontrastreicher Begrenzung zeigt die Absicht vor dem Loslassen. Sie wird nicht exportiert und verschwindet nach Abschluss. Escape und Pointer-Abbruch nehmen den begonnenen Vorgang samt Position, temporärer Alt-Kopie, Auswahl und Undo-/Redo-Stand exakt zurück. Die Änderung verwendet das vorhandene Undo/Redo und die bestehenden `pageId`- und Gruppendaten. FD-Kampagnen und explizite alte Seitenfragmente erhalten keinen zusätzlichen automatischen Transferweg.

## Prüfung aus fünf Perspektiven

| Persona | Entscheidung / Akzeptanzkriterium | Geprüfter Stand |
| --- | --- | --- |
| Neue Nutzerin | Eindeutige Speicher-/Löschmeldung; kein vorbelegtes fremdes Profil. Ein begonnener Winkel erscheint in derselben Reihe. | Lokaler Browserablauf mit Neuladen und echten Mausgesten. |
| Erfahrener Nutzer | Angaben wiederverwenden, ohne sie erneut einzutippen. Gewollter Reihenwechsel auf der Arbeitsfläche, bestehende Verknüpfungen und Originaldateien erhalten. | Speicher-Rundlauf, direkte Ablage, Undo/Redo und MKW-Rundlauf. |
| Senior UX/UI-Designerin | Vorhandene Flächen/Klassen/Typografie behalten; Löschaktion neben dem persönlichen Bereich. Klare temporäre Ablagemarkierung statt überraschendem Sprung. | Schmale Ansichten, Hell/Dunkel und Signatur-/Darkmode-Zielansicht angesehen. |
| Barrierefreiheitsexperte | Native benannte Löschaktion, Status auch als Text, keine ständigen identischen Live-Ansagen. Numerische Positionierung ohne versteckten Reihenwechsel, dazu eine fokussierbare native Reihen-Auswahl. | Tastatur-/Formularprüfungen und Axe; keine zusätzliche echte Screenreader-/Geräteabnahme. |
| Entwicklerin und QA-Testerin | Keine neue Bibliothek, kein zweites Dokumentmodell, keine Löschung fremder Browserdaten. Ursache zentral statt pro Objektwerkzeug korrigieren. | Zwei neue reine Modellfälle, gemeinsamer Zuordnungshelfer, Datenschutz- und Reihen-Regressionsfälle. |

## Tatsächliche Prüfungen

- 256 Modell-/Dateitests, Formatprüfung und reproduzierbarer Build bestanden.
- Zehn lokale Chromium-Suiten: `row-object-ownership`, `signature-tool`, `shape-preview`, `continuous-row`, `text-frame-controls`, `campaign-preview`, `page-transfer`, `path-continuation`, `designer-stability`, `designer-artboards` bestanden.
- Letzte Zielmarkierung und manuelle Kopierformate danach gezielt erneut geprüft. Der Winkel-Exportvergleich nutzt die tatsächlich über den Farbpicker gesetzte Füllung. Die vorherige Reihe bleibt bytegleich, während sich die Zielreihe sichtbar ändert.
- Persönliche Speicherung/Neuladen, echte Löschung, zweiter Tab, gesperrtes Schreiben/Löschen, beschädigtes gespeichertes JSON, HTML-Eingaben, CSP-Blockaden und null externe Anfragen geprüft. Die Tests laufen ausschliesslich auf lokalen Testservern; keine persönlichen Testeingaben an die öffentliche Seite.
- Die originale Signatur bleibt anhand dreier vollständiger HTML-Verträge erhalten. Tatsächliche Chromium-Zwischenablage und der native HTML-/Text-Ausweichweg bei verweigerter API, Bildimport/-fehler, sichere externe Bildreferenzen im Export, Fokus, Axe, responsive Ansichten und der Studio-Einstieg sind geprüft.
- Ein eigener Reihenfall prüft rückwärtses Aufziehen über zwei Reihen, Formvorschau, Export, normales Verschieben, explizite Ablage, Zahlenfelder, native Reihen-Auswahl mit Fokus, Abbruch einschliesslich Alt-Kopie, Undo/Redo und MKW. Die vorhandenen Pfad-, Seiten-, Reihen-, FD- und Dateiabläufe bleiben zusätzlich abgedeckt.

Die gezielte Firefox-Abnahme ist unten dokumentiert. Eine echte Outlook- und physische Touch-/Screenreader-Abnahme bleibt offen.


## Gezielte Firefox-Abnahme

Der [Firefox-Lauf 46847658599](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46847658599) ist für die beiden vollständigen Kernfälle erfolgreich. Dazu gehören das tatsächliche native Kopierereignis, beide Datenformate, CSP/keine externen Anfragen, Zweitab-Löschung und die vollständig zurückgenommene Reihenbewegung. Die stärkere lokale Abnahme der acht angrenzenden Abläufe und der anschliessende Firefox-Gesamtnachlauf dieser zehn Suiten werden vor der Produktionsfreigabe separat erfasst. Vorherige Zwischenfehler betrafen künstliche Clipboard-Events bzw. den nicht aktivierten zweiten Test-Tab und wurden nicht als Erfolg gewertet.


## Endgültiger Stand vor dem Produktionspush

Der [Firefox-Lauf 46852546319](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46852546319) ist erfolgreich. Alle zehn betroffenen Suiten liefen auf dem abschliessenden Stand `b5b331c`, einschliesslich nativer Reihenauswahl, abgesichertem Abbruch und lokalem Clipboard-Ausweichweg. Dieselben zehn Suiten bestanden abschliessend in lokalem Chromium. 256 Modelltests und beide Formatprüfungen sind grün. Nach dem sauberen Übernehmen und erneutem Build wurden alle 18 geänderten Produkt-/Testdateien bytegenau mit diesem Prüfstand verglichen. Die vorübergehenden Preflight-Workflows und deren Branch-Ausnahmen werden nicht veröffentlicht; nur die neue reguläre Browser-Suite wird in den bestehenden Workflow aufgenommen.


## Veröffentlichungsabschluss

Produktstand `450ec1b` ist auf `main` veröffentlicht. Der vollständige [GitHub-Gesamtlauf 46884589893](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46884589893) ist erfolgreich: Chromium, Firefox, Windows-ZIP und gemeinsames Abschluss-Gate. Die [Pages-Veröffentlichung 46884588292](https://github.com/noe-plain/noe-plain.github.io/actions/runs/46884588292) ist ebenfalls erfolgreich.

Die öffentlich ausgelieferten sechs Dateien (Signatur-HTML, -JavaScript, -CSS sowie Studio-HTML und beide Editor-Bundles) wurden ausschliesslich lesend abgerufen und bytegenau mit dem geprüften Stand verglichen. Es wurden keine persönlichen Formulareingaben an die öffentliche Seite übertragen. Die oben genannten Grenzen für Outlook, physische Geräte und echte Screenreader bleiben bestehen. Der nachfolgende Dokumentationsnachtrag ändert keine Produktdateien. B02 bleibt als nächster offener Produktpunkt im Masterplan bestehen; keine Altdatei- oder Backup-Bedienung wurde in diesem Abschluss entfernt.
