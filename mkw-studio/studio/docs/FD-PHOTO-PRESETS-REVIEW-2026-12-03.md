# B02 · Bildausschnitt-Aktionen im gemeinsamen Editor

## Bestandsabgleich

Der alte FD-Editor bietet im Bildausschnitt direkte Aktionen für Füllen, Einpassen, Originalgrösse, Zentrieren und Zurücksetzen. Im gemeinsamen Editor waren Bildbewegung, numerische Werte, Drehung, Spiegelung und Rahmen füllen vorhanden. Die vier weiteren direkten Aktionen fehlten. Das ist eine konkrete Bedienungslücke bei der Ablösung des alten Editors.

Die bestehenden Exporte und das native Ebenenmodell verwenden bereits dieselbe Bildtransformationsgeometrie. Der gemeinsame Eigenschaftenbereich bietet jetzt bei Bildern und Bildwinkeln alle fünf Aktionen an. Die reine Methode in `static/photo-transform-model.js` berechnet das Zentrieren und die Skalierung im Rahmenkoordinatensystem. Beim Einpassen berücksichtigt sie den gedrehten Bildumfang. Originalgrösse entspricht einem Dokumentpixel pro Bildpixel. Nur das Zurücksetzen entfernt bewusst Inhaltsdrehung und Spiegelung. Form, Position und Grösse des Rahmens, Maske und Bildreferenz werden durch die Aktionen nicht verändert.

Bei einer gesperrten Ebene sind die Aktionen deaktiviert. Wiederholungen identischer Werte erzeugen keinen neuen Verlaufsstand. Die Aktionsgruppe nutzt bestehende Buttons, Raster und Theme-Rollen. Die bisherige Füllaktion für die weiteren Bildfüllungen bleibt vorhanden.

| Persona | Prüfung | Status |
| --- | --- | --- |
| Neue Nutzerin | Einpassen und Zentrieren sind als direkte Aktionen erreichbar. | Gelöst |
| Erfahrener Designer | Originalgrösse, Drehung/Spiegelung und explizites Zurücksetzen entsprechen dem vorgesehenen Bildausschnitt-Workflow. | Gelöst |
| Senior UX-Experte | Die Aktionen wirken auf den ausgewählten Rahmen bzw. Winkel; andere Ebenen bleiben beim Test unverändert. | Gelöst |
| UI-Expertin | Gemeinsame kompakte Gruppe in heller/dunkler Oberfläche und schmalerem Fenster mit langem Ebenennamen geprüft. | Gelöst |
| QA-Entwicklerin | Reine Geometrie, native Ebene, Undo/Redo und MKW-Rundlauf in beiden aktuellen Modi geprüft. | Gelöst für diesen Teilschritt |
| Destruktiver Fehlersucher | Wiederholte Aktion ohne Verlaufseintrag, gesperrte Ebene und fehlende Quellen abgesichert. | Gelöst für diesen Teilschritt |

Die lokalen Prüfungen verwenden synthetische Bilddateien und die vorhandene alte MKW-Referenz. Sie ersetzen keine durchgängige Abnahme sämtlicher Kompatibilitätswege. Der alte Editor für bestehende Dateien bleibt erreichbar.

## Prüfungen

257 Modell-/Dateitests, Format/Build und gezielte lokale Chromium-Suiten mit Bild-, Winkel-, MKW-, PNG/PDF/PSD- und Vorschau-Regressionsfällen. In der normalen FD-Kampagne wurden zusätzlich Bild und Winkel mit Tastatur sowie Undo/Redo geprüft. Keine alten Bedienkomponenten entfernt. Die Produktionsfreigabe wird anhand der tatsächlichen Ergebnisse nachgetragen.


## Freigabe

Code-Endstand `c4a3704` veröffentlicht. Sechs gezielte Chromium-Suiten lokal, vollständiger Chromium/Firefox/Windows-Prüflauf und Pages erfolgreich. HTML, JS und CSS bytegleich. Zwei weitere Live-Prüfungen der neuen Aktionen in beiden Modi und der betroffenen Bild-/Exportwege bestanden. [GitHub-Prüflauf](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47065242412) · [GitHub Pages](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47067976871)
