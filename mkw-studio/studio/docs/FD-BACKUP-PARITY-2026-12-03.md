# B02 · Abgleich der Altbedienung

Dieser Abgleich vergleicht die alte FD-Oberfläche aus `studio.js`, `post-inspector.js`, `post-safezone.js` und `post-angle.js` mit dem gemeinsamen Editor. Er ist kein Entscheid, den kompatiblen Editor abzuschalten.

| Bedienweg im Alt-Editor | Entsprechung im gemeinsamen Editor | Status |
| --- | --- | --- |
| Bild ersetzen, nach oben/unten verschieben und ganze Bildreihe entfernen | Bildkarte und Optionen | Vorhanden; neues Format und bestätigtes Entfernen an den aktuellen Projektstand gebunden. |
| Bild füllen/einpassen, zentrieren, Originalgrösse, Prozentwert, drehen/spiegeln und zurücksetzen | Bild-/Winkel-Inspector und direkte Aktionen | Vorhanden; Details im Bildausschnitt- und Skalierungsbericht. |
| Standard-/Projektlogos wählen, hinzufügen, entfernen und über Formate übertragen | Logo-Inspector, Projektlogo-Verwaltung und bestätigte Übertragung | Vorhanden auf dem Prüfzweig. |
| Copyright, Texte, Familienfarben und Bildwinkel verwenden | Bildkarte, native Ebenen und Übernahme ausgeblendeter Alttexte | Wesentliche Bearbeitung vorhanden; Altformate und Rasterabweichungen separat prüfen. |
| Einzelne Ausgabe einer Bildreihe entfernen oder nach links/rechts verschieben | Beschriftung der Ausgabe anwählen, dann «Ausgabe verwalten» | Neu. Die letzte Ausgabe bleibt erhalten. Entfernen schützt gesperrte Ebenen; Abbruch, Rückgängig und Aufbau der übrigen Ausgaben bleiben erhalten. |
| Bestehende Ausgabe umformatieren («Fläche ändern») | «Ausgabe verwalten» → «Fläche und Schutzzonen ändern» | Neu auf dem Prüfzweig. Schutzzonen einschliesslich Nachkommastellen bleiben editierbar. Ebenen behalten ihre lokalen Positionen und Masse; Inhalte können abgeschnitten werden oder freie Ränder erhalten. Bei neuen Abmessungen ist die Ausgabe eigenständig. |
| Identisches Format duplizieren | «Ausgabe verwalten» → «Ausgabe duplizieren» | Auf dem Prüfzweig. Die Kopie steht direkt neben dem Original. Abmessungen, Schutzzonen, Ebenen, Ordnersperren und sichtbare Gestaltung bleiben erhalten. Gleich grosse Ausgaben werden nummeriert. Die Kopie ist von Formatvorlagen unabhängig. Das Foto bleibt gemeinsamer Bestandteil der Bildreihe. |
| Layout proportional skalieren | Kein gleichwertiger FD-Weg nachgewiesen | Vor der Ablösung noch zu prüfen: Bildausschnitte, native Texte, Gruppen und Formatvorlagen. |
| Export | Gemeinsamer Export mit PNG/PDF/PSD und MKW-Projekt | Bereits breit geprüft, keine neue native Photoshop-/InDesign-Abnahme. Sponsoren bleiben nach Nutzerentscheid ausserhalb der Altprojekt-Abnahme. |

## Fünf Perspektiven

1. **Neue Nutzerin:** Befehle sind an der gewählten Ausgabe, nicht am ganzen Foto. Der Dialog benennt das konkrete Format.
2. **Erfahrener Nutzer:** Ausgabereihenfolge ändern, ohne Format oder die lokale Gestaltung neu aufzubauen.
3. **UX/UI:** Regeln für letzte Ausgabe und gesperrte Ebenen gelten unabhängig von der Darstellung.
4. **Barrierefreiheit:** Native Buttons, benannte Bestätigung und Escape. Kein manueller Screenreader- oder Hardwaretest.
5. **QA:** Ausgabe-IDs, lokale Ebenenwerte, Ordner/Sperren, visuelle PNG-Gleichheit und Dateirundlauf prüfen. Stand des Prüfzweigs nicht als Live-Freigabe behandeln.

Firefox zeigte beim Verschieben eine Differenz von rund 0,0000000000003 px. Beim Vergleich der Formatvorlagen wird reines Gleitkomma-Rauschen in der lokalen X/Y-Position ignoriert. Ändert sich eine Position tatsächlich, wird sie weiterhin als lokale Änderung erkannt.

Altdatei-Abnahme deckt die bereitgestellten Repository-Fixtures sowie synthetische Sonderfälle für Bruchteilschutzzonen, Familie, unsichtbare Texte und unabhängige Winkel ab. Diese ergänzen, ersetzen aber nicht die repräsentative Abnahme an echten Nutzungsdateien. Weiterhin gemeinsame Module für Dateiformat, Medien, Typografie, Export und Migration erhalten.
