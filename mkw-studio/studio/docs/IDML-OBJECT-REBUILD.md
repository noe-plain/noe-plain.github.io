# IDML-Neuaufbau – Objektprojektion

Die neue Projektion liest das Designerdokument, bildet zuerst die InDesign-Druckbögen, und übersetzt danach jedes sichtbare Studio-Objekt separat. Sie ruft weder den bisherigen IDML-Renderer noch den Leinwand-/Seitenrenderer auf. Die vorhandene Paketbibliothek übernimmt ausschliesslich die validierte XML-/ZIP-Ausgabe. Bilder können zur PNG-Kompatibilität einzeln umkodiert werden, aber keine Slide, kein Druckbogen und keine Kombination aus Foto und Text wird als Bitmap gerendert.

## Stand des isolierten Prototyps

- Maximal zehn ausgewählte Slides insgesamt pro Export. Jede zusammenhängende Designer-Reihe wird ein Druckbogen in derselben Datei; Seitenanordnung bleibt deaktiviert.
- Eigenständiger Textrahmen mit Story und Zeichenstilen. Mehrere Schriftgrössen, echte Leerabsätze und Hoch-/Tiefstellung über Grundlinienversatz bleiben editierbar. InDesign kann Texte mit seinem Zeilenumbruch neu setzen.
- Separates eingebettetes Foto mit eigener Bildtransformation, Vektor-Fotorahmen und Ausschnitt. Bildinhalt und Rahmen behalten ihre unabhängigen Drehungen; auch Textrahmen bleiben bei Drehung editierbar. Rahmen und Überstand bleiben zusammen; beim Seitenstoss entsteht kein zweites Objekt.
- Sechspunkt-Winkel als Polygon mit nativem Leuchten. Solide Formen und Bézierpfade, lineare/radiale Verläufe mit konstanter Deckkraft, auch auf gedrehten und polygonalen Rahmen, normale/multiplizierte/negative multiplizierte Transparenz und kompatible Gruppen.
- Bildrauschen und Weichzeichnen auf Fotos und Bildwinkeln werden gemeinsam in einem eingebetteten PSD als getrennte Smartfilter gespeichert. Die PSD-Vorschau ist eine Annäherung; der Quellausschnitt, der Winkelpfad und die Objektdrehung bleiben ausserhalb des PSD und in InDesign bearbeitbar. Die Filter wurden aus dem PSD-Quellpaket zurückgelesen, nicht in Photoshop geöffnet.
- Sponsorentitel, Balken und Logos werden separat exportiert. Titel bleiben editierbarer Text, Balken Vektorflächen, Logos einzelne Bilder mit passendem Mischmodus. Transparente Leisten mit automatischem Kontrast über gestaltetem Inhalt werden noch klar abgelehnt; ein bekannter, einfarbiger Hintergrund genügt.
- Nicht abbildbare Elemente werden mit Namen gemeldet. Der Prototyp schreibt dann keine unvollständige Datei; bestehende Exporte und Projektdateien bleiben unverändert.

## Vor dem Umschalten des produktiven Buttons

Vollständigen Funktionsvergleich abschliessen. Offen sind u. a. Photoshop-Abgleich der Bild-Smartfilter, Ordner-Smartobjekte, variable Verlaufsopazität und Sonderverläufe, FD-Familien und Alttextlogik, weitere Textlayout-Effekte und User-Fonts. Verläufe mit verschobenem Mittelpunkt zwischen zwei Farbstopps werden bis zur Abnahme gemeldet, statt still auf 50 % zurückgesetzt. Bei einer Drehung bleiben Rahmenpunkte, Verlaufsachse und Stopps bearbeitbar; die Drehung ist in die Koordinaten übernommen. Keine Fähigkeit nur aufgrund der Existenz eines exportierten XML-Elements als InDesign-geprüft deklarieren.

Früherer Testzweig vor der Beta-Integration: Mit `?idml-preview=objects` erscheint unter «Speichern» der separate «IDML – Objekt-Export» mit Test-Label. Ohne diesen Parameter gibt es nur die bisherige Beta. Bei nicht unterstützten Ebenen lädt der Test-Export nichts herunter; MKW, PSD und Bild/PDF-Export bleiben verfügbar.

Regression: `node tests/run-browser.mjs idml-object-rebuild idml-isolation`. Die Testdatei kommt aus dem Speichern-Dialog über den IDML-Worker. Der Test liest das ZIP und die XML-Teile wieder ein: zwei Druckbögen, keine vollflächigen Raster-Slides, zwei Bildobjekte aus den zwei Bildrahmen, ein nativer Winkel mit sechs Punkten, gemischte Schriftgrössen in einer Story, Überstand, Stapelreihenfolge, kein mutierter Snapshot und expliziter Abbruch bei nicht übersetzbarem Effekt. Kein InDesign-Rundlauf in der Browserumgebung.

Referenzen: Adobe IDML File Format Specification, insbesondere »Spreads and Master Spreads« und »Stories«; Adobe-Hilfe »Create multi-page spreads in InDesign« (bis zu zehn Seiten pro Druckbogen).

Smartfilter-Referenzen: [Adobe Photoshop – Smartfilter anwenden](https://helpx.adobe.com/photoshop/desktop/effects-filters/smart-filters/apply-and-manage-smart-filters.html) und [Adobe Photoshop File Formats Specification](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/).


## Portables Paket – erster Schritt

Der Testdownload bündelt `Layout.idml` und `Projekt.mkw` im selben ZIP. «Nur ausgewählte Reihe» filtert IDML-Seiten, aber die MKW-Projektdatei enthält bewusst alle Reihen. Beides stammt aus derselben Projektaufnahme. Der bestehende Beta-Button bleibt unverändert. Die IDML enthält ihre Bilder direkt; das braucht keinen lokalen Dateipfad. Der übrige ZIP-Aufbau läuft im IDML-Worker. Paket und beide enthaltenen ZIPs werden unabhängig überprüft, danach liest Studio die enthaltene MKW-Datei mit ihrem normalen Decoder zurück.

Ein Links-Ordner ist in Adobes nativem «Verpacken» vorgesehen: InDesign selbst aktualisiert dann die Grafikverknüpfungen. Die IDML-Spezifikation zeigt externe Plattform-Datei-URIs. Beides belegt noch nicht, dass eine browsergenerierte relative URI nach dem Entpacken auf Mac und Windows automatisch gefunden wird. Deshalb für die erste Stufe eingebettete Medien beibehalten und echte externe Links erst mit einem verschobenen Paket in InDesign prüfen. Keine Aussage über den Adobe-Rundlauf.

Quellen: [Adobe: Dateien für Ausgabe verpacken](https://helpx.adobe.com/uk/indesign/desktop/print/preflight/package-files-for-output.html), [Adobe: IDML-Links](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf#page=124).

## Unterschiedliche Formate im selben Druckbogen (Prototyp)

Nebeneinanderliegende, oben ausgerichtete Slides einer Reihe behalten ihre eigene Breite und Höhe. Der nächste Druckbogen beginnt unter der höchsten Seite. Bild-, Text- und Formobjekte werden nicht an der Seitenkante aufgeteilt. Lücken in der Auswahl sowie getrennte Reihen werden nicht überbrückt. Der alte Beta-Export nutzt diesen Modus nicht.

[Adobes IDML-Spezifikation](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf#page=156) erlaubt verschieden grosse Seiten im selben Druckbogen und verwendet GeometricBounds für die Seitengrösse und ItemTransform für die Platzierung. Der Pakettest prüft beide Werte, den folgenden Druckbogen und genau einen unveränderten Objektpfad über dem Seitenstoss. InDesign 2026 muss beim praktischen Test noch bestätigen, dass Seiten und Überstand an derselben Stelle angezeigt werden.

## Öffentliche Beta im Speicherdialog

Der Eintrag «IDML – für Designer Apps exportieren» startet den Objekt-Export ohne URL-Parameter. Er liefert `*_IDML-Beta.zip` mit `Layout.idml` und dem unveränderten vollständigen `Projekt.mkw`. Die Beschriftung «IDML – bisheriger Export» bezeichnet die separat wählbare ältere Exportoption. Der neue Export wechselt bei nicht unterstützten Ebenen nicht automatisch zur älteren Option. Das Studio speichert reguläre MKW-Projekte weiterhin wie zuvor. Die Prüfung in Adobe InDesign/Photoshop erfolgt mit dem Beta-Ergebnis und ist keine Freigabebedingung für diesen Beta-Button.

### Transparente Sponsorenleisten – automatische Kontrastwahl

Bei «Automatisch» wird der tatsächlich belegte Teil einer transparenten Leiste in einen temporären, auf die Leiste begrenzten Canvas gemalt. Berechnung, Farbumschlag und Logovarianten verwenden dieselbe Leuchtdichtelogik wie die Studio-Vorschau. Die Pixelprobe landet nicht im IDML. Sponsorentitel bleiben Text, Logos eigene Bildobjekte; die Leiste bleibt transparent. Bei einer deckenden Leiste zählt weiterhin ihre eingestellte Farbe. Tests vergleichen alle vier Kanten mit der originalen Studio-Wiedergabe und prüfen die exportierte Logofarbe. Wird das temporäre Canvas wegen Browserbeschränkungen nicht lesbar, meldet der Export die betreffende Leiste, statt eine Farbe zu raten. Die Wahl ist für den Exportzeitpunkt gültig; eine spätere Änderung des Hintergrunds in InDesign passt die Logos nicht automatisch an.

### Versalien
Für vom Studio per Zeichenformat umgeschaltete Grossbuchstaben bleibt der
Originaltext in der Story. Der betroffene Bereich erhält IDML
`Capitalization="AllCaps"` (siehe [Adobe-Formatreferenz](https://community.adobe.com/havfw69955/attachments/havfw69955/indesign/632652/1/idml-specification.pdf#page=166)).
Gemischte Gross-/Kleinschreibung, Absatzstile und bestehende Hochstellung
bleiben separat. Wenn die Studio-Umwandlung die Zeichenanzahl ändert
(z. B. ß → SS), bleibt die Beta vorsichtig und meldet den Text, statt
veränderte Originalzeichen oder eine ungeprüfte Darstellung zu exportieren.
