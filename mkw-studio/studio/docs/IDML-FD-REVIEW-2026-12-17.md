# FD-IDML · Native Objektprüfung vom 17. Dezember 2026

## Umfang und Änderungen

Ausgangspunkt war der veröffentlichte Studio-Stand `a3191ec`. Bei der mitgelieferten FD-Kampagnen-Vorlage brach der Objektexport am Transparenzverlauf «Textkontrast» ab. Die Endfassung exportiert den linearen, einfarbigen Verlauf als InDesign-Transparenzverlauf und erhält Mischmodus, Deckkraft und Stopps. Das Paket deklariert RGB-Schwarz ausdrücklich und verwendet bei diesen Verläufen den RGB-Mischfarbraum. Schriftfamilie und Schnitt sind pro Textlauf an native, wiederverwendete Zeichenformate gebunden.

- [Objektzuordnung](../static/studio-idml-objects.mjs)
- [IDML-Paket und Zeichenformate](../static/idml-package.js)
- [Browserprüfung der echten FD-Vorlage](../tests/studio-idml-expanded.cjs)
- [Paketvalidierung](../tests/idml-package.test.js)

## Belege

- Formatprüfung und 317 Modell-/Pakettests bestanden. Chromium bestand vier gezielte Browserprüfungen zu FD-IDML, Designer-Objektexport, Export-Isolation (inkl. MKW/PDF) und PSD.
- Chromium prüfte den echten Download aus dem Speicherdialog. Das ZIP enthält `Layout.idml` und `Projekt.mkw`. Beide ZIP-Dateien wurden unabhängig mit Python entpackt und auf CRC geprüft. Im IDML sind je Seite ein Textrahmen, zwei getrennt eingebettete Bilder (Foto und Logo) und die Verlaufseinstellungen vorhanden. Der Editor legt keine gerasterte FD-Seite in dieses Paket.
- InDesign 2026, Version 21.6.0.57, öffnete genau dieses vom Browser erzeugte IDML mit 810 × 1440 pt und 810 × 810 pt. Alle sechs Textzeilen verwenden Replica LL Bold in 52,5, 90 und 41,25 pt, jeweils ohne Übersatz. Auf jeder Seite stehen die Deckkraft-Stopps 0 % und 100 % bei 37 % Objektdeckkraft und «Multiplizieren». Die Paketöffnung ging ohne Reparaturmeldung im geprüften Öffnungsvorgang durch.
- Auf der Testkopie wurde «Konzert» zu «Musikfest» geändert und der erste Deckkraft-Stopp der ersten Seite auf 10 % gesetzt. Nach Speichern und erneutem Öffnen der eigenen INDD blieben der neue Titel in Replica LL Bold und der Deckkraftwert erhalten. Die zweite Seite blieb beim ursprünglichen Titel und Deckkraftwert. INDD SHA-256 `854a3ca236b36fa7b781d15e1e5d58f2d9234d853a70014f832d47376eaefd20`.
- Vergleich bei 96 ppi auf Seite 1. Neun RGB-Messpunkte auf einem konstanten Foto abseits der Texte und Logos weichen maximal um 1 pro Kanal ab. Die Oberkanten der drei sichtbaren Textzeilen liegen in der nativen Ausgabe 11, 20 und 9 px tiefer. Die Stichprobe deckt den Verlauf ab. Eine vollständige visuelle Layoutabnahme bleibt offen.
- SHA-256 der im nativen Test geöffneten Datei `90351fa2065d472084b0a077ac984223449ca7c4ba3f76a05d6a3435887d7ce9`. ZIP aus dem Chromium-Test `25c071cc559f723cf5ee49cb8f380336d15e3125da8b042d6909abef0009f157`.

## Veröffentlichung

Code `f747125` liegt auf main. Alle sechs Jobs des [vollständigen Prüflaufs](https://github.com/noe-plain/noe-plain.github.io/actions/runs/50010835525) und die [Pages-Bereitstellung](https://github.com/noe-plain/noe-plain.github.io/actions/runs/50013152836) waren erfolgreich. Auf der Live-Seite waren Startdokument, JS- und CSS-Bundle sowie vier IDML-Module bytegleich. Die FD-Browserprüfung bestand dort erneut. Die aus dem Live-ZIP entpackte IDML hat denselben SHA-256 wie die in InDesign geprüfte Datei. Der lokale Firefox-Start war auf diesem Mac blockiert, beide Firefox-Prüfungen auf GitHub liefen erfolgreich.

## Sechs Personas

| Persona | Feedback / Prüfung | Status |
| --- | --- | --- |
| Neue Nutzerin | Die mitgelieferte FD-Vorlage lässt sich im bestehenden Speicherdialog als Originalobjekte herunterladen. | Gelöst |
| Erfahrener Designer | Schriften und Grössen sind pro Zeile erhalten. Text und Verlauf lassen sich in InDesign ändern. | Gelöst |
| Senior UX-Experte | Beide Formate bleiben getrennte Seiten. Die vollständige MKW liegt dem Export bei. | Gelöst |
| UI-Expertin | Der Farbverlauf entspricht der Stichprobe. Die vertikale Textposition weicht noch ab. | Offen |
| QA-Entwicklerin | Paketstruktur, unterschiedliche Formate, zwei Bilder je Seite und verwendete Zeichenformate gezielt geprüft. | Gelöst |
| Destruktiver Fehlersucher | Ungültige Deckkraftwerte, doppelte Stopps und ungültige Achsen schlagen im Pakettest fehl. Andere nicht übertragbare Kombinationen behalten den bisherigen Fehlerweg. | Gelöst |

Der nächste Schritt prüft die Textposition im nativen Rundlauf. Mehrfarbige und radiale Transparenzverläufe sowie komplexere FD-Alt- und Familienlayouts stehen zur Abnahme aus. PSD bleibt im Studio verfügbar.

[Farbmischraum in InDesign](https://developer.adobe.com/indesign/uxp/dom/api/b/blending-space/) · [InDesign-Verlaufstransparenz](https://developer.adobe.com/indesign/uxp/omv/g/GradientFeatherSetting/).
