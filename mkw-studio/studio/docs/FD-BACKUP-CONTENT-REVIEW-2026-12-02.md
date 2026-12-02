# FD-Backup-Ablösung: gespeicherte Logos und vorbereitete leere Projekte

Stand 2. Dezember 2026, Ausgang `ba903d7`. B02 Schritt 3. Die alte Neuerstellung ist bereits entfernt. Dieser Teilschritt schliesst zwei echte Kompatibilitätslücken, bevor weitere Alt-Editor-Bedienwege entfernt werden.

## Befunde und Entscheidungen

1. Die Umwandlung eines ausgeblendeten Logos setzte bislang Sichtbarkeit korrekt auf aus, erzeugte jedoch eine native Ebene mit weissem Standardlogo und Standardgrösse. Die ursprüngliche Auswahl blieb nur in den alten Boarddaten gespeichert. Beim späteren Einblenden erhielt man eine andere Vorlagengrafik. Bei fehlender Logo-ID verwendete der alte Editor zudem Schwarz, der neue Renderer Weiss. Die Umwandlung übernimmt nun auch verborgene Logoquellen, deren tatsächliches Seitenverhältnis sowie die vom Alt-Renderer verwendete Grösse und Position, einschliesslich der Schutzzonen. Fehlende Quellen erhalten den tatsächlichen alten schwarzen Ersatz. Sichtbarkeit und per-Format-Eigenschaften bleiben unabhängig. Der bisherige Renderpfad für den Schatten und den Beschnitt wird beim Einblenden der wiederhergestellten Ebene verwendet. Die Markierung `campaignLegacyLogo` gilt nur für neu umgewandelte verborgene Logos; frühere Konvertierungen werden nicht beim Laden umgestaltet. Die normalen neuen FD-Logo-Standards bleiben unverändert.
2. Leere alte Projekte wurden trotz fehlender Artworks abgewiesen. Sie können nun ausdrücklich als getrennte aktuelle FD-Kopie geöffnet werden. Projektangaben und vorhandene Ausgabeformate bleiben erhalten, bei einem historischen Projekt ohne Formatliste auch die alte Standardreihenfolge. Enthält es vorbereitete Texte oder ein Familienkonzert-Design, bleibt die absichtliche einmalige Übernahme im Projektzustand `campaign.legacySeed` gespeichert, auch über MKW-ZIP und Undo/Redo. Der erste erfolgreiche Bildimport benutzt die bestehenden Alt-Layout-/Familien- und Migrationsfunktionen; danach übernimmt der reguläre FD-Ablauf. Ausgeblendete Untertitel bleiben über die bereits vorhandene Textwiederherstellung verfügbar. Kein erneutes Erzeugen alter Inhalte nach dem Löschen aller Reihen. Enthält eine alte Datei tatsächlich Bilder, aber keine Ausgaben, wird die Umwandlung weiterhin mit verständlichem Hinweis abgewiesen, statt diese Bildquellen zu verschweigen.

## Fünf Personas

| Persona | Befund / Lösung | Überprüfbares Kriterium |
| --- | --- | --- |
| Neue Nutzerin | Auch leere vorbereitete Kampagnen lassen sich in den aktuellen Modus übernehmen; konkrete Aufforderung, Bilder hinzuzufügen. | Normale Dateiöffnung, Speicherdialog, bestätigte Kopie ohne Zeichenfläche, erster regulärer Bildimport. |
| Erfahrener Nutzer | Gespeicherte Logos nicht versehentlich durch Standards ersetzen; vorbereitete Titel und Formatreihenfolge behalten. | Originaldatensatz erhalten; drei Alt-Ausgaben vor/nach pixelgleich; nach Einblenden dieselben Pixel wie im alten Editor; zwei Ausgaben nach erstem Import pixelgleich. |
| Senior UX/UI-Designerin | Vorhandenes Ebenen-Auge und bestehendes Textpanel wiederverwenden, keine zusätzliche Sonderoberfläche. | Echte sichtbare Logo-Ebene und Kontrast im Screenshot; keine zusätzliche Bedienleiste. |
| Barrierefreiheitsexperte | Einblenden über vorhandenen benannten Button; keine versteckte Mausgeste nötig. | Fokus und Enter, Undo/Redo und normaler Dateiöffner überprüft. Keine echte Screenreader-Abnahme. |
| Entwicklerin & QA | Normale und migrierte Logoerstellung explizit unterscheiden, vorbereitete einmalige Übernahme validieren, gemeinsamen Zeichner benutzen. | Modellprüfung ungültiger Seed-Zustände, echte lokale JSON/gzip-/ZIP-Öffnung, tatsächliche PNG-Bytes dekodiert verglichen; keine neue Abhängigkeit oder zusätzliche Bildkopie für die Kompatibilität. |

## Aktuelle Grenzen

Die früheren Prüfungen des repräsentativen Altprojekts (14/14 PNG-Ausgaben) und der 18 weiteren Sujets bleiben historische Nachweise. Diese Etappe prüft zusätzliche synthetische Sonderfälle; sie behauptet keine vollständige Abnahme aller Altdateien. Die bestätigte separate Kopie und die ursprünglichen Datei- und Projektidentitäten bleiben das Sicherheitsprinzip. B02 bleibt offen, bis die verbliebenen tatsächlich benötigten alten Bearbeitungswege, insbesondere für nicht übernehmbare Grenzfälle, sicher ersetzt sind. Nicht ohne Ersatz alte Inspector-/Export-/Renderer-Dateien löschen. Alte bereits konvertierte Kopien werden nicht automatisch nachträglich verändert.

## Abnahme

- Build/Format und 257 Modelltests lokal erfolgreich. Neue Modellprüfung grenzt den gespeicherten vorbereiteten Zustand auf leere Kampagnen ein.
- Neue gezielte Chromium-Suite `backup-compatibility`: zwei verborgene Logoarten, fehlende Quelle, Vergleich tatsächlicher PNG-Pixel, MKW-ZIP-Wiederöffnung, Tastatur-Einblenden, Undo/Redo, unveränderte ursprüngliche Logo-ID/-daten und Projekt; vorbereitete leere Kampagne, fehlendes historisches Formatfeld, erster Bildimport mit Titel/Familie und verborgenem Untertitel, MKW-Rundlauf und Undo/Redo. Sichtprüfung der wiederhergestellten Logos auf der gemeinsamen Arbeitsfläche.
- Weitere gezielte Suiten und vollständige Firefox-/Chromium-Abnahme werden vor der Freigabe nachgetragen.
