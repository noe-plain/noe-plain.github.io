# Sponsor QA asset

`sponsor-zkb.svg` is the original logo from https://www.zkb.ch/media/zkb/system/logo-zkb.svg . It is used only by import/render regression checks and the user-requested design examples. No sponsor association is configured by default. Other example marks are placeholders.

# InDesign-Quellprojekte (Planungsmeilenstein)

`indesign-projects.json` beschreibt drei deterministische Projekt-Rezepte für den künftigen Export: Designer-Typografie, zwei FD-Ausgabeformate mit transformiertem Bild und freie Seiten mit ausgeblendeten Objekten/Effekten. `tests/indesign-source-fixtures.cjs` erstellt daraus echte Studio-Projekte, validiert sie, speichert/liest MKW und stellt sie wieder her. Bildmaterial entsteht synthetisch im Test; Schriftdateien werden nicht dupliziert. Es sind keine IDML-Dateien und keine Belege für eine InDesign-Abnahme. Anforderungen und nächste Schritte: `docs/INDESIGN-EXPORT-ACCEPTANCE.md`.

# FD-Altdateien – Ablösung des Neuerstellungswegs

`fd-legacy-empty.mkw` (JSON, 554 Bytes) und `fd-legacy-artwork.mkw` (gzip, 1596 Bytes) wurden am 2. Dezember 2026 aus dem unveränderten Studio-Stand `1442e83` (Produktcode `450ec1b`) über den damaligen normalen Projektstart als FD-Backup erzeugt und mit dessen `MKWProjectFile.encode` serialisiert. Die zweite Datei enthält nur ein synthetisches 128 × 96 px Bild, zwei Ausgabeformate, Arial-Text, Copyright, einen ausgeblendeten Untertitel und einen Winkel mit gedrehtem/gespiegeltem Bild. Keine Kundendaten, privaten Fotos, zusätzlichen Schriftdateien oder Realdokumente.

Die leere Datei ist die Basis für `openLegacyFD` in `tests/browser.cjs`: Testname, Kürzel, künstliche Projekt-ID und bei Bedarf konkrete Testformate werden im Testprozess angepasst; das Ergebnis wird über das normale Datei-Eingabeelement in der Projektbibliothek geöffnet. Der Test erzeugt keinen versteckten Backup-Modus in der Anwendung. Der unveränderte gzip-Fall wird in `backup-retirement.cjs` als tatsächliche Datei geöffnet und über die Projektbibliothek konvertiert. Die beiden Original-Ausgaben werden pixelweise vor/nach Umwandlung und nach erneutem Öffnen der MKW-ZIP-Kopie verglichen.
