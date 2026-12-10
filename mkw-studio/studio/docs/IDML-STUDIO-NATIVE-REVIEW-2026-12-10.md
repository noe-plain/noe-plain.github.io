# F03 · Native Teilabnahme des tatsächlichen Studio-Exports · 10. Dezember 2026

## Eindeutiger Prüfstand

- Aktueller Produktionsstand zu Beginn: `c657751b113a6ba081a9a6e3fe0620cc92289f55`, auf main am 10. Dezember 08:39 Europe/Zurich veröffentlicht; [CI 48497518716](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48497518716) erfolgreich. HTML, JS und CSS stimmten bytegenau mit diesem Stand überein.
- Danach separat eingetroffen: FD-Bildimport `dbdcb97`, [grüner Prüfzweig 48500414744](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48500414744); FD-Vorlagenentwurf `6e3d444`, [grüner Prüfzweig 48503519666](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48503519666). Main `dbdcb97` inzwischen tatsächlich veröffentlicht: [CI 48527591056](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48527591056), [Pages 48527586774](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48527586774) bestanden; HTML/JS/CSS bytegleich. Der Vorlagenentwurf bleibt zum letzten Abgleich auf seinem Prüfzweig. Keine anderen Änderungen übernommen oder veröffentlicht.
- Geprüfter IDML-Kandidat (bewusst getrennt, kein Merge): [`b2ecd0a748177a1c082ea88eeebc2d796ef02c0f`](https://github.com/noe-plain/noe-plain.github.io/commit/b2ecd0a748177a1c082ea88eeebc2d796ef02c0f), [CI 47365498987](https://github.com/noe-plain/noe-plain.github.io/actions/runs/47365498987) erfolgreich. Dieses Ergebnis gilt nicht automatisch für einen späteren Merge oder sämtliche Studio-Projekte.

## Reproduktion und tatsächliche Ergebnisse

Aus einer getrennten Archivkopie dieses exakten Kandidaten: `npm ci --offline --no-audit --no-fund`, danach `MKW_TEST_OUTPUT=<eigener Testordner> node tests/run-browser.mjs studio-idml idml-package indesign-source-fixtures`. **3/3 Chromium-Suiten bestanden**. Der erste Test erzeugt ein eigenes synthetisches Studio-Sujet und lädt es wirklich als MKW und IDML herunter. Er prüft zudem den Export aller Reihen und nur der zweiten Reihe, Story-/Bildreferenzen, Dateiformat und unverändertes Artwork/History. Die drei Quellrezepte im letzten Test werden als MKW validiert und wieder geöffnet, aber nicht als IDML exportiert.

| Ausgabe | SHA-256, eigene Testdatei | Native Abnahme |
| --- | --- | --- |
| Nachklang-Studio.idml | 9607e51db1704f69d274729136ea95453091d4e31e5edae1575eb91cda490fe2 | geöffnet, bearbeitet und als neue INDD gesichert; Wiederöffnung offen |
| Nachklang-Studio-Alle.idml | 0dbd9a7eb50278818b09affdcb9ee6df656d2f053a5f90fd315c3e5ca62cf2ae | Paket/2 Seiten im Browsertest; nicht nativ geöffnet |
| Nachklang-Studio-R02.idml | dd089c75746024a0b017398729366e98e9bab6c7c019b5aea567c7f0950962ff | Paket/1 Seite im Browsertest; nicht nativ geöffnet |

In der installierten **Adobe InDesign 2026, 21.6.0.57**, Interaktionsmodus INTERACT_WITH_ALL, zunächst 0 offene Dokumente, wurde die erste Datei per InDesign-eigenem JavaScript geöffnet. Die native Dokumentstruktur enthielt exakt 1 Einzelseite/1 Druckbogen, 600 × 750 pt (800 × 1000 px), 4 Textrahmen, 2 Grafiken mit Status LINK_EMBEDDED. Das Öffnen gelang; kein meldungsblockierender Importfehler wurde beobachtet. Ein sichtbarer Reparaturdialog wurde nicht separat protokolliert.

| Text | Tatsächliche Schrift | Punktgrösse | Rahmen in pt (oben, links, unten, rechts) | Überlauf |
| --- | --- | ---: | --- | --- |
| KAMMERMUSIK / KONZERTSTUDIE | Arial Regular | 15 | 54,79.5,80.25,529.5 | nein |
| Nachklang | Arial Regular | 81 | 84.75,39.75,204.75,557.25 | nein |
| LICHT · RAUM · RESONANZ | Arial Regular | 18 | 644.25,45,676.5,547.5 | nein |
| MKW-STUDIO / IDML-TESTSUJET | Arial Regular | 12.75 | 696.75,45,720.75,555 | nein |

Die Bildfläche ist `225,45,588.75,555` pt. InDesign verschob das eingebettete Bild von `210.45,14.362,603.3,603.637` nach `212.45,17.362,605.3,606.637` pt; der Rahmen blieb unverändert. Der native Text «Nachklang» wurde in «Nachhall» geändert. Eine neue INDD (1'134'592 Bytes) wurde im Testordner gesichert. Eine spätere native Abfrage derselben offenen INDD bestätigte die Textänderung, vier Texte, eine Seite und `modified=false`.

**Visueller Vergleich:** Ein echtes InDesign-PNG (96 ppi, 800 × 1000 px) und die Studio-Referenz aus dem gemeinsamen Renderer wurden visuell nebeneinander kontrolliert. Hierarchie, Bildausschnitt und Hintergrund stimmen im Aufbau; Titel steht in InDesign ungefähr 5 px höher, Bild-Neuberechnung/Farbkanäle weichen leicht ab. Gemessene rohe dekodierte RGB-Kanäle (keine Farbprofilkonvertierung): mittlere absolute Abweichung gesamte Seite 3,946/255, Bildausschnitt 3,322/255, Titelregion 11,590/255, leerer Hintergrund 0,333/255. Keine Pixelgleichheit oder vollständige Farb-/Typografietreue behauptet.

**Blockade:** Der AppleEvent-Aufruf zum Schliessen/Wiederöffnen lief in eine Zeitüberschreitung (-1712). InDesign antwortete später auf die reine Dokumentabfrage; der gesonderte Versuch, exakt die eigene ungesichert unveränderte Test-INDD zu schliessen, endete mit ungültiger Verbindung (-609), InDesign war danach nicht mehr aktiv. Ein separater Wiederöffnungsversuch einer bytegleichen Kopie endete erneut mit -1712. Kein erzwungenes Beenden, keine vorhandene Nutzerdatei verändert. Ursache nicht als IDML-Parserfehler diagnostiziert; die Wiederöffnung, die beiden anderen Designer-Dateien und reale FD-/komplexe Projekte sind **nicht** nativ abgenommen. Weitere native Versuche erst bei verfügbarer stabiler InDesign-Sitzung; nur eigene Testdateien.

## Sechs Persona-Perspektiven

| Persona | Feedback / tatsächlicher Nachweis | Status |
| --- | --- | --- |
| Neue Nutzerin | Einseiten-IDML öffnet in InDesign mit erkennbarer Gestaltung; Umfang und Rasteranteile müssen klar bleiben. | teilweise gelöst |
| Erfahrener Designer | Vier native Texte; Bildinhalt verschiebbar, Rahmen bleibt; Titelbaseline weicht leicht ab; Wiederöffnung und komplexe Formate offen. | teilweise gelöst |
| Senior UX-Experte | Bestehender MKW-/PSD-Weg auf Main bleibt verfügbar; getrennte Test-/Freigabestufe, kein heimlicher Austausch. | gelöst für Übergangsphase |
| UI-Expertin | Studio-/InDesign-Vorschaubilder visuell verglichen; ähnliche Hierarchie, keine Zusage pixelgleicher Schrift. | teilweise gelöst |
| QA-Entwicklerin | Drei Chromium-Suiten, echte native Datei und versionierter/hashbarer Nachweis; Mehrseiten-/FD-/Wiederöffnungsprüfung fehlt. | offen |
| Destruktiver Fehlersucher | App-Zeitüberschreitung und Verbindungsabbruch ehrlich protokolliert; Originale/Produktionszweig geschützt. | offen |

Expertenprüfung, keine Nutzerstudie. **F03/F04 nicht abschliessen, PSD nicht ablösen.** Nächstes messbares Ziel ist das Wiederöffnen der gesicherten eigenen INDD in einer stabilen nativen Sitzung, dann nativ Mehrseiten-/Reihenauswahl und repräsentative FD-/Rasterfälle prüfen, bevor eine separate Freigabe des inzwischen gegenüber main älteren Kandidaten erwogen werden kann.


## Nutzerpräzisierung nach der Teilabnahme

Native Bearbeitbarkeit hat ausdrücklich Vorrang. Der folgende getrennte Kandidat [`725dd10`](https://github.com/noe-plain/noe-plain.github.io/commit/725dd1035c88798fce1d3132ed0f933c5485adb8) erzeugt drei einfache Rechtecke im Testdesign als eigenständige IDML-Formen mit Pfad und Prozessfarbe, statt sie ins Seitenbild zu integrieren. Der Text-/Bild-Nachweis bleibt erhalten. Eine gerundete Form wird bewusst weiterhin gerastert; die Statusmeldung nennt die Anzahl separat ausgegebener Formen. 276 Modelltests, Build und je zwei Chromium-/Firefox-Suiten grün; vollständiger [GitHub-Lauf 48529728315](https://github.com/noe-plain/noe-plain.github.io/actions/runs/48529728315) mit Chromium, Firefox, Windows und Studio-Gate erfolgreich. Das ist zunächst ein Paket-/Browsernachweis, keine neue native Abnahme. Der Testzweig basiert bewusst auf dem bisherigen separat geprüften Exportkandidaten, nicht auf einer Veröffentlichung alter Studio-Änderungen. Vor der Freigabe auf den dann aktuellen Hauptzweig integrieren und erneut prüfen.
