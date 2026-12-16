# Lokale PDF-Vorschau – technischer Zwischenstand

Die Vorschau im Editor und die Download-Schaltfläche verwenden **dieselbe PDF-Datei**. Die Engine läuft in einem separaten Web Worker und startet erst beim Aufklappen der Vorschau. Das A4-Layout liegt in `pdf-engine/layout.typ`. Projekttexte werden separat als validierte JSON-Daten übergeben und nie in Typst-Quellcode umgewandelt. Rasterbilder werden wie unten beschrieben eingebunden. Kann das PDF oder ein Bild nicht verarbeitet werden, bleibt die Projektdatei speicherbar.

## Lokaler Build und Test

1. Unter `prototype/wasm` zuerst `npm ci` und danach `node prepare-app.mjs` ausführen. Benötigt lokal die DejaVu-Schnitte (wie unter Debian) und ihre Lizenzdatei. Bei Bedarf `DEJAVU_FONT_DIR` und `DEJAVU_LICENSE` setzen. Generierte Assets unter `app/pdf-engine/runtime/` werden nicht eingecheckt.
2. Die App über einen lokalen HTTP-Server aus dem Verzeichnis `mkw-studio` öffnen, nicht als `file://`.
3. `node editor-pdf.browser.cjs` im Verzeichnis `app` prüft mit Playwright und Poppler den tatsächlichen PDF-Download. Optional `BROWSER_PATH` und `DOSSIER_PDF_TEST_FILE` setzen.

Der synthetische Chromium-Test ergibt vier A4-Seiten, 64 Budgetzeilen, wiederholte Spaltenköpfe, Seitenzahlen, markierbaren Text, eingebettete DejaVu-Schriften, einen aktiven HTTPS-Link, weichen Zeilenumbruch, Absatz und expliziten Seitenumbruch. Vorschau und Export sind bytegleich; die Testseite nutzt keine externe Netzwerkverbindung. Der Worker nutzt die bereits gepinnten Pakete aus dem Browser-Satztest.

## Noch nicht produktionsreif

Offen: Logo-Workflow, Brand-Typografie und Verteilrechte, Schweizer Trennmuster plus Ausnahmen, Satzkontrolle und Browserabnahme ausserhalb Chromium. DejaVu dient als offene Testschrift. Die Build-Notices und die Einbindung des Worker-Artefakts in das Produktions-Hosting müssen vor der Veröffentlichung freigegeben und getestet werden.

## Rasterbilder auf dem Testzweig
- Bild-, Bild-mit-Text- und Porträtblöcke unterstützen Dateiauswahl, Einzelbild-Drop und Wiederverwendung aus dem Dossier.  
- SHA-256 dedupliziert die Originale. Dateiformat und Rastergrenzen werden vor dem Dekodieren geprüft. SVG und animiertes WebP werden nicht als neue Bilder angenommen. Ausschnitte verwenden Originalformat, 16:9, Quadrat oder 3:4 mit horizontaler und vertikaler Position.
- Der PDF-Satz übernimmt Rasterbilder samt Ausschnitt und Alternativtext aus lokalen, temporären Worker-Dateien. Legende und Nachweis bleiben Text. Die Exportkopie ist je nach Profil auf 1000 oder 3000 px lange Kante begrenzt; im Projekt bleibt das Original unangetastet.
- Der Chromium-Exporttest verwendet dasselbe synthetische WebP zweimal, prüft unterschiedliche Bildmasse per `pdfimages`, sichtbare Legende, Fokus im wieder geöffneten Projekt, unveränderte Originalbytes und genau einen Medieneintrag.
- Offen: Logo-Workflow, Markengestaltung, Feinabstimmung und breite Browserabnahme. Noch keine Produktionsversion.

## Zwei Qualitätsprofile
- **Kleine Datei für E-Mail:** bis 1000 px lange Kante, kompakter JPEG für vollständig deckende Raster. Transparenz bleibt als PNG erhalten.
- **Hohe Bildqualität:** bis 3000 px lange Kante ohne Hochrechnung. PNG und WebP bleiben im PDF verlustfrei codierte Raster; JPEG wird mit höherer Qualität neu codiert. Dies ist kein PDF/X- oder CMYK-Druckprofil.
- Keine Änderung an Schrift, Text, Seitenformat, Absatzsatz oder Bildgrösse im Dokument. Vom aktiven Profil stammen dieselben Bytes in Vorschau und Download. Während einer Aktualisierung bleibt der vorherige Stand sichtbar und ist ausdrücklich als solcher gekennzeichnet; der Download ist erst für den neuen Stand verfügbar.


## A4-Viewer

- Der Viewer verwendet [PDF.js 6.5.438](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438) aus dem fest gepinnten Paket und wird erst beim ersten fertigen PDF geladen. Build und Worker kommen lokal aus demselben Paket. Der kompatiblere Legacy-Build bringt beispielsweise für Chromium 145 die notwendige `Math.sumPrecise`-Ergänzung mit. Die Apache-2.0-Lizenz wird neben den generierten Assets abgelegt; Produktionsnotices bleiben separat vor der Veröffentlichung zu prüfen.
- [PDF.js Display API](https://mozilla.github.io/pdf.js/examples/) liest die vom Typst-Worker bereits erzeugten Bytes. Keine zweite Satzimplementierung, kein externer Viewer, keine Dokumentaktionen, keine Fremdschriften. Nur die aktuelle Seite wird gerendert. Schnelle Navigation bricht veraltete Renderaufträge ab; bei neuem Satz bleiben Seitenposition und Zoom im selben Dossier erhalten, soweit die Seite weiterhin existiert.
- Das Auswahlfeld listet die wirklichen Seiten im erzeugten PDF, dazu gibt es Zurück/Weiter und vier Zoomstufen. Die kleine Vorschau verwendet eine Canvas-Darstellung; zum Markieren, Suchen oder Folgen von PDF-Links dient «Im PDF-Reader öffnen». Der Download bleibt auch verfügbar, wenn der eingebettete Viewer nicht startet. Grafische Miniaturen und zugängliche Textschicht sind offen.


## Aus der Gliederung ins PDF springen

«Im PDF» öffnet die Vorschau am richtigen Kapitel mit gesetzter Überschrift. Beim Einpassen ist die ganze Seite sichtbar, bei Zoom wird zur Überschrift gescrollt. Der Worker fragt die tatsächlichen Seiten und Koordinaten per [Typst-Introspektion](https://typst.app/docs/reference/introspection/location/) im selben bereits paginierten `TypstWorld` ab, der die PDF-Datei ausgibt. Es wird kein zweites Layout erstellt. Interne IDs werden ausschliesslich zum Verknüpfen der Vorschau genutzt, nicht als sichtbarer PDF-Inhalt oder als zusätzliche Seite. Gleichnamige Überschriften werden über ihre Block-ID zugeordnet. Abschnitte ohne gesetzte Überschrift haben keinen solchen Sprung. Fehlt die Zuordnung unerwartet, bleibt das PDF trotzdem verfügbar.

Das aktuelle Typst-WASM emittiert in der Probe keine benannten PDF-Ziele aus lediglich unreferenzierten Überschriften (`pdfinfo -dests` leer). Darum wird keine neue PDF-Version, unverlässliche Titelsuche oder versteckte Ankerseite vorausgesetzt.

### Manuelle Trennausnahmen

«Dokumenteinstellungen → Trennung im PDF»: ein Wort pro Zeile, optionale
Trennstellen als Bindestriche (z. B. `Musik-vermittlung`). Die Regeln gelten
für ganze Wörter ohne Unterscheidung zwischen Gross- und Kleinschreibung.
Abschnittsüberschriften lassen sich separat einschliessen. Die Einstellungen
werden in der Projektdatei gespeichert, nicht die für den Satz eingefügten
optionalen Trennzeichen. Links und Wörter über mehrere Formatierungsabschnitte
werden nicht umgeschrieben. Das Setzprogramm kann an den markierten Stellen
trennen, wenn der Platz es erfordert; PDF-Reader können die optionalen
Trennzeichen beim Kopieren unterschiedlich behandeln.

Der reguläre Build arbeitet nur mit manuellen Ausnahmen. Der getrennte
lokale Testbuild kann die ursprünglichen Schweizer Trennmuster verwenden. Dazu
beim Aufruf von `prototype/wasm/prepare-app.mjs` die beiden Pfade
`DOSSIER_SWISS_WASM` und `DOSSIER_SWISS_DICTIONARY` setzen. Beide Dateien
werden vor dem Kopieren und beim Laden im PDF-Worker per SHA-256 geprüft.
Der Worker lädt sie erst beim PDF-Satz und bleibt am selben Ursprung. Wenn
eine Testkomponente fehlt oder ungültig ist, bleibt das PDF mit manuellen
Trennstellen benutzbar; die Statuszeile nennt den tatsächlichen Modus.

Fehlende Bindestriche in einer ausdrücklich eingetragenen Ausnahme sperren
die automatische Trennung des ganzen Wortes. Manuelle Trennstellen haben
Vorrang. Links, zusammengesetzte Schreibungen mit explizitem Bindestrich
und Wörter über mehrere Formatierungen bleiben unverändert. Der
lokale Testbuild berücksichtigt die gespeicherte Mindestwortlänge und
Randmindestlängen; eine Begrenzung aufeinanderfolgender Zeilentrennungen
ist nicht implementiert. Automatische generische deutsche Trennung bleibt
deaktiviert. Die Testdateien sind nicht Teil einer öffentlichen
Auslieferung; Hinweise und Bedingungen siehe `prototype/hyphen-wasm/README.md`.

### Titelbilder und Partnerlogos

Das Titelbild wird mit seinem Ausschnitt bereits auf der Titelseite gesetzt,
auch wenn kein Titel eingetragen wurde. Partnerlogos können aus der Datei
hinzugefügt oder aus vorhandenen Bildern wiederverwendet werden; die
Projektdatei speichert identische Originalbytes nur einmal. Im PDF stehen
Partnerlogos unbeschnitten und mit erhaltenem Seitenverhältnis in einem
dreispaltigen Raster; Transparenz wird nicht abgeflacht. Über die
Logoeingabe erfasste Partnernamen werden als PDF-Alternativtext übergeben.
Dieser Weg unterstützt geprüfte Rasterbilder, aber keine SVG-Dateien oder
automatisch eingebundene Markenassets.

## Seitenfluss und Umbrüche
- «Weich» beginnt beim nächsten Inhalt eine neue Seite, ohne eine zusätzliche leere Seite zu erzeugen. Bestehende Projekte ohne Auswahl werden als «Weich» geöffnet. Zwei aufeinanderfolgende erzwungene Umbrüche erzeugen eine Seite ohne Inhalt; die Dokumentprüfung zeigt dafür einen Hinweis.
- Unter «Seitenfluss» können normale Abschnitte zusammenbleiben oder an den folgenden Block gebunden werden. Überschriften sind standardmässig mit dem folgenden Abschnitt verbunden. Tabellen und Budgets behalten ihren automatischen Seitenfluss.
- Zusammenhalten wird bei Bedarf im Typst-Satz mit der nutzbaren A4-Fläche verglichen. Wenn der Block nicht passt, bleibt der PDF-Export möglich und der Text fliesst über mehrere Seiten. Die Dokumentprüfung zeigt nur die Prüfdaten der aktuellen Vorschau und verlinkt die Einstellung. Sie ist keine allgemeine Erkennung leerer Seiten, abgeschnittener Texte oder aller typografisch ungünstigen Umbrüche.
- `TEST_PAGINATION=1 node editor-pdf.browser.cjs` prüft die tatsächlich heruntergeladenen A4-Seiten sowie Vorschaugleichheit, weiche/harte und gespeicherte Umbrüche, Bindung einer Überschrift an den folgenden Inhalt, vollständigen Text über mehrere Seiten und den Warnsprung.
- Primärquellen: [Typst pagebreak](https://typst.app/docs/reference/layout/pagebreak/), [Typst block](https://typst.app/docs/reference/layout/block/), [Typst measure](https://typst.app/docs/reference/layout/measure/).

### Bildauflösung in der Dokumentprüfung

Die Warnung bezieht sich auf die tatsächlich eingebetteten Pixel nach Ausschnitt und
Profil-Downsampling, nicht auf eine DPI-Angabe in der Originaldatei. Der Typst-Satz
meldet die effektive Auflösung für die platzierte Fläche von Titelbildern,
normalen Bildern, Porträts und Partnerlogos aus derselben Kompilierung wie das PDF.
Für Logos zählt das Motiv innerhalb des Rahmens, nicht der Leerraum daneben.
Die Hinweisschwellen 150 ppi (E-Mail) und 200 ppi (hohe Qualität) sind Produkt-Richtwerte
zur Fehlersuche, keine Abnahme für Druck oder eine Messung der optischen Schärfe.
[Adobe zum effektiven PPI und 300 ppi als Druckrichtwert](https://helpx.adobe.com/uk/indesign/desktop/troubleshoot/file-and-output-issues/pixelated-graphics.html)
und [Typst zum Einpassen von Bildern](https://typst.app/docs/reference/visualize/image/#parameters-fit).

### Belastungsprobe für lange Dossiers

`TEST_LONG_PDF=1 node editor-pdf.browser.cjs` verwendet synthetische Texte
und vier erzeugte JPEGs mit je 7–9 MP. Der Test erzeugt 45 A4-Seiten durch
natürlichen Text- und Tabellenfluss: 16 Kapitel, 384 Absätze, 96 Tabellenzeilen,
80 Kostenpositionen und fünf Bildplatzierungen. Er prüft Textmarker,
wiederholte Tabellenköpfe, Finanzierungsbedarf, Bildgrössen, eingebettete
DejaVu-Testschriften, Linkziel, letzte Seite im eingebauten Viewer, identische
PDF-Bytes für Vorschau und Download sowie den erneuten Projektimport inklusive
bytegleicher Originalbilder. Netzaufrufe ausserhalb des Testservers schlagen fehl.

Beispielmessung in der Linux-Cloud (Headless Chromium 145.0.7632.6, 1280 × 800,
ein Durchlauf): Projekt 4,16 MB, Import bis der letzte Abschnitt sichtbar war
0,19 s. Hohe Qualität kalt: 3,47 MB / 1,98 s bis zum aktiven Downloadlink.
E-Mail-Profil direkt danach: 0,62 MB / 0,84 s. Das sind keine Geräte-Benchmarks,
und die zweite Messung nutzt die bereits geladene Satzengine. Die Laufzeiten
sind bewusst keine harten Testschwellen.

### Reformierte Trennmuster als veröffentlichungsfähige Alternative

[CTAN Dehyph-exptl 1.0](https://ctan.org/tex-archive/language/hyphenation/dehyph-exptl)
bezeichnet genau `dehyphn-x-2024-02-28.pat` als Muster für die reformierte
Orthografie 2006 in Deutschland, Österreich **und der Schweiz**. Nur die
unveränderte MIT-Datendatei und ihr `LICENSE.data`-Hinweis werden hierfür
genutzt, keine TeX-Loader oder Dokumentation. Die Lizenz und der Dateikopf
nennen dieselben Urheber. Der Build prüft beide Byte-Hashes, kopiert sie zum
PDF-Modul und nimmt beide in das Offline-Paket auf. Die bisherige
LibreOffice/WASM-Option bleibt ein separater lokaler Vergleich.

Der Worker liest nur den Musterblock und berechnet mögliche Trennstellen
über Gewichtungen. Manuelle Trenn- und Nichttrenn-Ausnahmen gehen vor.
Er verändert weder die Originalwörter im Projekt noch Links. Kein Dienst
wird beim Satz angerufen. `DOSSIER_REFORMED_PATTERNS_DIR=/pfad` bei
`prepare-app.mjs` und `TEST_SWISS_PDF=1 node editor-pdf.browser.cjs`
wählen und prüfen diese Variante. `node --test dossier-patterns.test.mjs`
prüft mit demselben Pfad auch typische Schweizer Komposita. Bei fehlenden
oder nicht verifizierbaren Daten bleibt der manuelle Modus sichtbar.
