# Abnahme der ersten Version

Die Perspektiven unten sind **Simulationen mit echten Browserabläufen**, keine
Tests mit tatsächlichen Nutzer:innen. Mit synthetischen Inhalten; die privaten
Referenzdossiers werden nicht als Fixtures verwendet.

| Perspektive | Ablauf und Beleg | Beobachtung / Folgerung |
| --- | --- | --- |
| Ohne Gestaltungserfahrung | `TEST_BEGINNER_PDF=1`: Kurzdossier wählen, fünf Felder füllen, PDF herunterladen, Projektdatei wieder öffnen. | Die Vorlage erspart leere Seiten und Layoutentscheidungen. PDF und Projekt sind zwei verschiedene Dateien. Der neue Einstieg erklärt den Unterschied und springt direkt zur Vorschau. |
| Ältere Person mit Computergrundkenntnissen | Dieselbe Probe bei 390, 820 und 1280 px; per Tab und Enter zu Vorschau, Fokus am richtigen Ziel, kein horizontaler Überlauf. | Schmale Ansichten müssen nicht mehr bis hinter alle Kapitel gescrollt werden, um den PDF-Einstieg zu finden. Weitere Tastaturfolgen, Screenreader, echte Touchbedienung und ältere Testpersonen separat prüfen. |
| Sponsoring unter Zeitdruck | Editor-Suite: Office-Zwischenablage, Strukturimport, Budget aus zwei Spalten, Dossier duplizieren, Text ändern, speichern und erneut öffnen. | Wiederverwendbare Struktur und mehrere Wege zur Eingabe. Die Office-Probe nutzt synthetisches HTML und echtes Browser-Einfügen; sie ersetzt keinen Test aus der nativen Word-App. |
| Geschäftsleitung ohne Technikroutine | PDF-Probe: Vorschau öffnen, durchblättern, E-Mail-Profil wählen, dieselben PDF-Bytes herunterladen. | Das kleinere Profil ist ausdrücklich für E-Mail beschriftet. Browserentwurf, Projektdatei und PDF dürfen nicht verwechselt werden; der Entwurf ist keine Sicherung. |
| Erfahrene Gestaltungsperson | PDF-Proben: Absatzfluss, gebundene Überschriften, Farben, Seitennummern, eingebettete Testschriften sowie effektive Bildauflösung. | Paginierung ist reproduzierbar. Hausfonts, feine Satzqualität in realen Dossiers und das Druckergebnis sind noch nicht abgenommen. |
| Senior UI/UX | Editor-Suite: Reihenfolge über Übersicht verfolgen, verschieben, löschen und rückgängig machen; Fokus am Ziel der Vorschau; Breitentests wie oben. | Die Hierarchie ist auch gestapelt erreichbar. Eine automatisierte Breitenprüfung ersetzt keine vollständige Accessibility- und Geräteprüfung. |
| Entwicklung / QA | Node-Tests, Browser-Speicherrundlauf, konkurrierende Entwürfe, Offline-Neustart und 45 echte A4-Seiten. | Chromium geprüft. Firefox scheitert in der Linux-Testumgebung bereits vor dem Öffnen einer Seite; selbst der direkte Headless-Aufruf liefert für eine statische Testseite keinen Screenshot. Daraus lässt sich nichts über die App-Kompatibilität ableiten. |

## Freigabepunkte aus dem Briefing

- Browser-/Geräteabnahme für die tatsächlichen Zielgeräte, nicht nur simulierte
  Fensterbreiten. Reale Nutzer:innen sollen je ein kurzes und ein langes
  Dossier ohne Einführung erstellen.
- Markenmaterial und Hausfonts nur mit zulässiger Distribution. Referenzsatz
  inkl. Wortabständen, Schriften, Komposita und Seitenrhythmus daran prüfen.
  Schweizer Trennung funktioniert im lokalen Build mit den geprüften Mustern;
  die reguläre Auslieferung samt Lizenzpflichten ist offen.
- Langer Text aus nativem Word; Varianten der Zwischenablage vergleichen.
- Technische Veröffentlichung, Einstieg über die Tool-Übersicht und
  Regressionstests der bestehenden Tools. Diese Punkte bleiben bis zur
  Abnahme offen; der Testzweig ist keine veröffentlichte V1.
