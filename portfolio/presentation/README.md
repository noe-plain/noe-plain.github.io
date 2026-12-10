# Presentation

Eigenständiger Einstieg: `presentation.html`. Diashow und ihre Browserdaten
bleiben unverändert. Zum lokalen Testen Dateien über HTTP (localhost) öffnen,
z. B. mit `python -m http.server`.

- Eine gemeinsame Farbe, vier Folientypen und eine frei sortierbare Folge.
- Links/rechts schaltet innerhalb einer Diashow die Bilder; am Rand geht es
  zur Nachbarfolie. Hoch/runter wechselt direkt die Folie. P pausiert den
  automatischen Bildwechsel. F schaltet Vollbild, Escape schliesst die Ansicht.
- Eine Folie kann an einem Datum zu einer lokalen Uhrzeit automatisch
  eingeblendet werden. Ein manueller Schritt kann ihr zuvorkommen.
  Vergangene Uhrzeiten werden beim Öffnen nicht nachträglich ausgeführt.
- Die Seite muss für einen Zeitstart geöffnet bleiben. Ruhezustand und die
  Drosselung eines inaktiven Browserfensters können den Zeitpunkt verzögern.
- Der Entwurf und seine Bilder bleiben lokal in IndexedDB. Über «Speichern»
  entsteht eine portable .pre-Datei mit Folien, Bildern, Farbe und Startzeiten;
  «Öffnen» zeigt den Inhalt vor dem Ersetzen des Entwurfs. Kein Upload.

Logiktests: `node --test portfolio/presentation/*.test.mjs`.

## Zweiter Bildschirm

«Mit zweitem Bildschirm» öffnet die Publikumsausgabe als separates Fenster.
Dieses Fenster auf den Beamer oder zweiten Monitor ziehen und dort
«Vollbild öffnen» wählen (oder F drücken). Im Steuerfenster bleibt die
Bedienleiste sichtbar. Bei nur einem Bildschirm erscheint sie ab 50 px
Mausbewegung, durch Berühren der Fläche oder per Tastatur.

Jedes neue Foto wird auf maximal 3840 Pixel an der langen Kante verkleinert
und als WebP mit Qualität 0,90 vorbereitet; kleinere Bilder werden nicht
hochskaliert. Eine .pre-Datei ist ein ZIP mit einer Kopie jedes verwendeten
Bildes, auch wenn mehrere Folien auf dieses Bild verweisen.

Mit «Fokuspunkt setzen» wählst du das Motiv im unbeschnittenen Foto. Bei
vertikalem Beschnitt versucht «Fläche füllen», es im oberen Drittel zu
positionieren, bei horizontalem Beschnitt in der Mitte. Der Ausschnitt
bleibt dabei an den Bildrändern begrenzt. Die Einstellung je Foto und
Folie wird im Entwurf und in .pre-Dateien mitgespeichert.
