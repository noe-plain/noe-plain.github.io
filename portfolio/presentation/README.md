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
