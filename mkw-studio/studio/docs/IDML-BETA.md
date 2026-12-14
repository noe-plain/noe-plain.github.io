# Studio – InDesign-Datei (Beta)

Im geöffneten Designer- oder FD-Projekt unter «Projekt speichern → Weitere Formate → InDesign-Datei – IDML (Beta)». Die Seitenauswahl gilt für PSD und IDML. MKW bleibt das bearbeitbare Studio-Original. PSD wird nicht ersetzt.

- Der Designer exportiert einfache Arial-Texte, Rechteckformen und kompatible rechteckige Bildrahmen als eigene InDesign-Elemente, sofern sie ohne Veränderung der Ebenenfolge abtrennbar sind.
- Winkel mit Foto, Ausschnitt, Drehung oder Effekten bleiben optisch im eingebetteten PNG-Seitenbild erhalten. Sie sind in InDesign nicht als eigener Winkel editierbar. Komplexe Inhalte, Seiten mit aktiver Sponsorenleiste und FD-Seiten fallen ebenfalls auf das Seitenbild zurück.
- Eine exportierte Studio-Slide ist eine InDesign-Seite auf einem eigenen Druckbogen, auch wenn mehrere Slides im Designer verbunden sind. Die Reihenfolge bleibt erhalten. Ein echter gemeinsamer Druckbogen und ein nativer Winkelrahmen sind nicht Teil der Beta.
- Unterstützt: 1 bis 20 Seiten pro Export, je 240 bis 4000 px pro Kante und maximal 40 Mio. Pixel insgesamt. Interne Paketgrenzen bleiben aktiv; bei umfangreichen Projekten «Aktive Reihe» wählen.
- [Native Prüfung des zugrunde liegenden Exporters](IDML-STUDIO-NATIVE-REVIEW-2026-12-14.md): tatsächliches Öffnen in InDesign 2026, Mehrseiten- und Reihenexport, Speichern und Wiederöffnen. Die zusätzliche Beta-Integration wird in Chromium und Firefox geprüft. Die Winkel-Gegenprobe vergleicht die eingebetteten PNG-Bytes zweier verbundener Designer-Slides direkt mit dem normalen Studio-Renderer; das ersetzt keinen neuen nativen InDesign-Test des Winkels.
