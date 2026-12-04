# F03.1: mehrere Einzelseiten, kein Projekt-Export

Technischer Prototyp auf der nativ abgenommenen F01-Basis. Zwei unterschiedlich grosse Einzelseiten wurden inzwischen in InDesign 2026 abgenommen. Der bisherige leere Test und der geprüfte einzelne Textrahmen bleiben byteidentisch.

Der Mehrseiten-Test schreibt 2–8 unabhängige Einzelseiten auf getrennten Druckbögen. Jede Seite hat ihre eigene Grösse und einen eigenen kurzen Absatz in Arial Regular. Die Reihenfolge folgt dem Eingabearray; Verweise von Druckbogen, Rahmen und Story sind eindeutig. Es gibt keine Doppelseiten, Umbruchverkettung, Bilder, Effekte oder anders formatierte Texte. Kein Exportknopf.

Referenz: [Adobe IDML-Spezifikation, GeometricBounds und Seitenplatzierung](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf#page=156). Abgeleitet sind die seitenbezogenen Masse aus GeometricBounds; der Test der tatsächlichen Interpretation in InDesign folgt separat.

Native Abnahme für die bereitgestellte Testdatei: zwei Seiten in der Reihenfolge Hochformat (600 × 750 pt), Querformat (810 × 540 pt). Die Textzeile auf jeder Seite muss mit dem Textwerkzeug einzeln änderbar sein. Als INDD speichern, schliessen und wieder öffnen. Beide Änderungen, Reihenfolge und Format müssen erhalten bleiben. Importmeldungen oder vertauschte/überlappende Seiten ausdrücklich protokollieren.

### Korrektur nach dem ersten nativen Test

Der erste Mehrseitentest enthielt zwei deklarierte Druckbögen, InDesign zeigte jedoch davor eine zusätzliche leere Seite. Der einzige Paketwechsel in R2: `DocumentPreference/@PagesPerDocument` bleibt als Startwert auf `1`, auch wenn mehrere echte Seiten über die Druckbogenreferenzen geladen werden. Der Fall ist auch im [QGIS-IDML-Exportprojekt](https://github.com/vicquick/qgis-idml-parser) nativ beschrieben. Die nachfolgende native Abnahme hat die zusätzliche Leerseite ausgeschlossen.

### Native Abnahme des Sammeltests, 4. Dezember 2026

Eine Prüfgrafik (synthetisches RGB-PNG) ist auf Seite 2 vollständig eingebettet, mit getrenntem Rahmen und vergrössertem, verschobenem Bild. Das Sortiment bleibt bewusst klein: zwei freie Seitengrössen, Arial Regular 18 pt und Bold 26 pt, ein rechteckiges Bildfenster mit verschobenem Ausschnitt. Nicht geprüft sind verknüpfte Fotos, komplexe Formatvorlagen, Textumbrüche, beliebige Drehungen oder Vektoren. Das alte reine R2-Seitenpaket bleibt bytegleich. Beim Öffnen des reinen R2-Pakets zeigte InDesign 2026 zwei Seiten auf zwei Druckbögen, in der erwarteten Orientierung und ohne zusätzliche Leerseite. Als INDD speichern war möglich. Der gebündelte Sammeltest wurde danach in InDesign 2026 bestanden: Zwei Einzelseiten, der zweite Text grösser und fett, eingebettete Prüfgrafik sichtbar, keine fehlende Verknüpfung. Beide editierten Texte und der neue Bildausschnitt blieben nach dem Speichern als INDD und Wiederöffnen erhalten. SHA-256: `641dffa87da1607d879dda323d548ccbe378fc7ac3f244793eb239c793a49530`. Die Abnahme gilt für genau diese Testdatei.

1. Öffnet die Datei ohne Meldung mit genau zwei Seiten (Hochformat, dann Querformat)?
2. Sind beide Texte einzeln änderbar und ist die zweite Zeile sichtbar grösser/fett?
3. Ist auf Seite 2 die farbige Grafik im rechteckigen Rahmen sichtbar, ohne fehlende Verknüpfung? Lässt sich der Inhalt im Rahmen verschieben?
4. Als INDD speichern, schliessen und wieder öffnen: Texte, Bildausschnitt und beide Seiten bleiben erhalten.

Belege für das Bildformat: [Adobe IDML-Spezifikation, platzierte Bilder](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf#page=124); [IDMLlib-Implementierung nach nativem Referenzmaterial](https://github.com/dimelords/idmllib/blob/v3.9.0/pkg/spread/embeddedimage.go).


### Testexport aus dem Studio

Nur für die Vorschau (`index.html?idml=test`, nicht auf dem Produktionszweig). Im Designer unter **Projekt speichern → InDesign-Datei · IDML (Test)**. Eine bis 20 Einzelseiten mit je eigener Grösse, je Seitenkante 240–4000 px, insgesamt höchstens 40 Mio. Pixel. Das MKW bleibt die vollständig bearbeitbare Projektdatei.

Einfache einzeilige Arial-Texte und nicht gedrehte rechteckige Einzelbilder können als separate Elemente ausgegeben werden. Nicht unterstützte oder durch darüberliegende Rasterobjekte verdeckte Elemente bleiben als gemeinsam gerendertes Seitenbild erhalten, statt sie zu verlieren oder die Zeichenreihenfolge zu ändern. Für FD-Kampagnen ist dieser Test auf Seitenbilder beschränkt. Textsatz und Baseline können in InDesign gegenüber dem Browser leicht abweichen; andere Schriftfamilien, komplexe Typografie, Vektoren, Effekte und Druckprofile werden nicht als nativ editierbar versprochen.

Das Testsujet «Nachklang» wird im Designer angelegt und tatsächlich aus dem Speicherdialog sowohl als MKW als auch als IDML heruntergeladen. Die Browserprüfung kontrolliert den Download, vier separate Texte, zwei eingebettete Grafiken einschliesslich des bearbeitbaren Bildausschnitts und ein unverändertes Artwork. Der native Test des Studio-Exports ist von der vorangegangenen nativen Abnahme des synthetischen Sammeltests zu unterscheiden.

### Wechsel von PSD zu IDML (nur Testzweig)

Der Test-Speicherdialog bietet statt PSD jetzt InDesign-Dateien an. Exportiert wird das ganze Projekt oder bei einem Projekt mit Reihen die aktive Reihe. MKW bleibt das Format zum Weiterarbeiten im Studio. Einfache Texte und Bilder im Designer werden getrennt übernommen; andere Inhalte und FD-Kampagnen kommen als Seitenbilder an. Das ist noch kein gleichwertiger Ersatz für alle bisher nativ bearbeitbaren PSD-Ebenen. Keine Änderung an Main oder der Live-Seite.
