# B02 · Abgleich der Altbedienung

Dieser Abgleich vergleicht die alte FD-Oberfläche aus `studio.js`, `post-inspector.js`, `post-safezone.js` und `post-angle.js` mit dem gemeinsamen Editor. Er dokumentiert auch den Übergang vom alten Editor zur automatischen Umwandlung.

| Bedienweg im Alt-Editor | Entsprechung im gemeinsamen Editor | Status |
| --- | --- | --- |
| Bild ersetzen, nach oben/unten verschieben und ganze Bildreihe entfernen | Bildkarte und Optionen | Vorhanden; neues Format und bestätigtes Entfernen an den aktuellen Projektstand gebunden. |
| Bild füllen/einpassen, zentrieren, Originalgrösse, Prozentwert, drehen/spiegeln und zurücksetzen | Bild-/Winkel-Inspector und direkte Aktionen | Vorhanden; Details im Bildausschnitt- und Skalierungsbericht. |
| Standard-/Projektlogos wählen, hinzufügen, entfernen und über Formate übertragen | Logo-Inspector, Projektlogo-Verwaltung und bestätigte Übertragung | Vorhanden auf dem Prüfzweig. |
| Copyright, Texte, Familienfarben und Bildwinkel verwenden | Bildkarte, native Ebenen und Übernahme ausgeblendeter Alttexte | Wesentliche Bearbeitung vorhanden; Altformate und Rasterabweichungen separat prüfen. |
| Einzelne Ausgabe einer Bildreihe entfernen oder nach links/rechts verschieben | Beschriftung der Ausgabe anwählen, dann «Ausgabe verwalten» | Neu. Die letzte Ausgabe bleibt erhalten. Entfernen schützt gesperrte Ebenen; Abbruch, Rückgängig und Aufbau der übrigen Ausgaben bleiben erhalten. |
| Bestehende Ausgabe umformatieren («Fläche ändern») | «Ausgabe verwalten» → «Fläche und Schutzzonen ändern» | Neu auf dem Prüfzweig. Schutzzonen einschliesslich Nachkommastellen bleiben editierbar. Ebenen behalten ihre lokalen Positionen und Masse; Inhalte können abgeschnitten werden oder freie Ränder erhalten. Bei neuen Abmessungen ist die Ausgabe eigenständig. |
| Identisches Format duplizieren | «Ausgabe verwalten» → «Ausgabe duplizieren» | Auf dem Prüfzweig. Die Kopie steht direkt neben dem Original. Abmessungen, Schutzzonen, Ebenen, Ordnersperren und sichtbare Gestaltung bleiben erhalten. Gleich grosse Ausgaben werden nummeriert. Die Kopie ist von Formatvorlagen unabhängig. Das Foto bleibt gemeinsamer Bestandteil der Bildreihe. |
| Layout proportional skalieren | «Ausgabe verwalten» → «Fläche und Schutzzonen ändern» → «Layout proportional skalieren» | Auf dem Prüfzweig. Ein Faktor passt das Layout mittig in das neue Format ein. Texte, Bildausschnitte, Formen und Effekte bleiben bearbeitbar; Schutzzonen werden vorgeschlagen und können angepasst werden. Gesperrte Ebenen schützen die Ausgabe. Sichtbare Sponsorenleisten unterstützen nur dasselbe Seitenverhältnis. |
| Export | Gemeinsamer Export mit PNG/PDF/PSD und MKW-Projekt | Bereits breit geprüft, keine neue native Photoshop-/InDesign-Abnahme. Sponsoren bleiben nach Nutzerentscheid ausserhalb der Altprojekt-Abnahme. |

## Fünf Perspektiven

1. **Neue Nutzerin:** Befehle sind an der gewählten Ausgabe, nicht am ganzen Foto. Der Dialog benennt das konkrete Format.
2. **Erfahrener Nutzer:** Ausgabereihenfolge ändern, ohne Format oder die lokale Gestaltung neu aufzubauen.
3. **UX/UI:** Regeln für letzte Ausgabe und gesperrte Ebenen gelten unabhängig von der Darstellung.
4. **Barrierefreiheit:** Native Buttons, benannte Bestätigung und Escape. Kein manueller Screenreader- oder Hardwaretest.
5. **QA:** Ausgabe-IDs, lokale Ebenenwerte, Ordner/Sperren, visuelle PNG-Gleichheit und Dateirundlauf prüfen. Stand des Prüfzweigs nicht als Live-Freigabe behandeln.

Firefox zeigte beim Verschieben eine Differenz von rund 0,0000000000003 px. Beim Vergleich der Formatvorlagen wird reines Gleitkomma-Rauschen in der lokalen X/Y-Position ignoriert. Ändert sich eine Position tatsächlich, wird sie weiterhin als lokale Änderung erkannt.

### Perspektiven auf die Layoutskalierung

- **Neu im Studio:** Die zwei Optionen sagen, ob die Inhalte mitskalieren. Ein neues Seitenverhältnis kann freie Ränder schaffen.
- **Erfahrene Gestaltung:** Ein gemeinsamer Faktor erhält die Proportionen. Schutzzonen lassen sich trotzdem einzeln korrigieren.
- **UX/UI:** Nur die ausgewählte Ausgabe löst sich von der Vorlage. Abbruch und Rückgängig bleiben verfügbar.
- **Barrierefreiheit:** Native Radio-Gruppe, erklärender Text, Inline-Fehler und Rückkehr zum auslösenden Button. Kein manueller Screenreader-Test.
- **QA:** Positionen, Bildausschnitte, Schriften, Sperren, unberührte Nachbarausgaben, PNG-Abmessungen und MKW-Rundlauf sind Gegenstand eigener Tests.

Altdatei-Abnahme deckt die bereitgestellten Repository-Fixtures sowie synthetische Sonderfälle für Bruchteilschutzzonen, Familie, unsichtbare Texte und unabhängige Winkel ab. Diese ergänzen, ersetzen aber nicht die repräsentative Abnahme an echten Nutzungsdateien. Weiterhin gemeinsame Module für Dateiformat, Medien, Typografie, Export und Migration erhalten.


## Ablösung des alten FD-Arbeitswegs

Die Abnahme anhand der auf dem ausgelieferten Stand getesteten Altdateien wurde akzeptiert. Zusätzliche Originaldateien wurden nicht geprüft. Der öffentliche Datei-, Ablage- und Bibliotheksweg öffnet nur die automatisch umgewandelte Kopie, nicht den alten Editor. Eine Datei wird dabei nicht aktualisiert oder verknüpft. Eine Quelle, die nur im Browser vorhanden ist, wird beim Anlegen der Kopie vor der unmittelbaren Verdrängung geschützt. Die normale Projektaufbewahrung gilt danach weiter.

| Perspektive | Kontrolle |
| --- | --- |
| Neu im Studio | «Projekt öffnen» genügt. Der neue Editor zeigt an, dass eine Kopie geöffnet wurde. |
| Erfahrene Gestaltung | Formate und PNG-Darstellung werden geprüft; die Kopie bleibt als MKW erneut öffnungs- und bearbeitbar. |
| UX/UI | Kein zweiter Umwandlungsbefehl, keine alte Anleitung oder alten Tastenkürzel; Designer und aktuelle FD-Kampagnen bleiben die zwei regulären Modi. |
| Barrierefreiheit | Datei-/Bibliotheksbedienung per Tastatur, Fehler und Kopierbestätigung als Status; bei blockierter Zwischenablage bleibt der Text manuell kopierbar. |
| QA | Projektwechsel oder Änderungen während der Vorbereitung brechen sicher ab; ungültige Ausgaben werden benannt, und Originaldaten werden nicht an den Prompt oder andere Dienste übertragen. |

Die alten Projektleser und die für Altdateitreue gemeinsam genutzte Zeichenlogik bleiben erhalten. Die Browserregression nutzt ausserdem die bisherige Darstellung intern als Vergleich, nicht als öffentlichen Rückfallmodus.
