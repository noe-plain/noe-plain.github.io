# B02 · Eigene Projektlogos in FD-Kampagnen

Unter «MKW Logo» lässt sich ein eigenes Logo hinzufügen, erneut auswählen oder unter «Eigene Projektlogos verwalten» entfernen. Importierte Projektlogos bleiben auch ohne Platzierung in der MKW-Datei verfügbar. Die geschützte Konvertierung übernimmt vorhandene Logoassets in die Kopie. Standard- und Sponsorlogos werden nicht über die Projektlogoverwaltung gelöscht.

Die Bestätigung benennt das Logo und kündigt bei Verwendung das Ausblenden an. Alle betroffenen Ebenen bleiben editierbar; sie erhalten das ausgeblendete MKW-Standardlogo. Andere Logos behalten ihre lokale Auswahl und Sichtbarkeit. Ist eine betroffene Ebene gesperrt oder wird das Asset in der Sponsorenleiste verwendet, bricht die Entfernung ohne Änderung ab. Rückgängig stellt Asset und Verwendungen gemeinsam wieder her.

## Fünf Perspektiven

- Einstieg: hinzufügen, auswählen und verwalten sind getrennt beschriftet.
- Zeitdruck: bereits importierte Logos lassen sich ohne erneute Dateiauswahl verwenden.
- UX/UI: projektweite Entfernung ist von der Auswahl einer einzelnen Ebene getrennt und wird bestätigt.
- Barrierefreiheit: native Auswahl, Disclosure, Buttons und Dialog; Abbruch per Escape im Chromium-Test. Kein manueller Screenreader- oder Touch-Test.
- QA: Dateirundlauf eines nicht platzierten Logos, Schutz vor Änderungen gesperrter Verwendungen und Undo/Redo geprüft.

## Prüfstand

262 Modell- und Dateitests bestanden, Build und Formatprüfung erfolgreich. Vier lokale Chromium-Suiten bestanden: Kampagnenvorschau (Upload, Wiederverwendung, MKW-ZIP-Rundlauf, Abbruch, Entfernen, Undo/Redo und unveränderte andere Logos), Altprojekt-Einstieg (unverändertes Original und PNG-Pixelvergleich), Kampagnenmigration und PSD-Regression. Keine native Photoshop-Abnahme und kein lokaler Firefox- oder Windows-Nachweis.

B02 bleibt offen. Als Nächstes die übrigen exklusiven Altbedienungen und Abhängigkeiten abgleichen, repräsentative Altprojekte abnehmen und erst dann den Backup-Modus bereinigen.
