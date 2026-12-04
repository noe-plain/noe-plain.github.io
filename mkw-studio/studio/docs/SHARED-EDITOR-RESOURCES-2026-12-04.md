# Gemeinsame Editor-Ressourcen · D35, 4. Dezember 2026

Basis: veröffentlichter Code `fee6aa6b322d04f06c302b9ba090a045983905ff` (Git-Tree
`504e3e5a903c18d050840f247713fea333b35853`). Der bestehende
[Browser-Probelauf](../tests/ui-resource-probe.cjs) wurde auf der exakten lokalen
Kopie mit Chromium 158.0.8127.0 und Firefox 146.0.1 unter Linux wiederholt.

| Ergebnis | Chromium | Firefox |
| --- | ---: | ---: |
| Frische Browserkontexte (drei je Einstiegsmodus) | 6 | 6 |
| Zusätzliche Script-/Stylesheet-Anfragen beim Einstieg | 0 | 0 |
| Zusätzliche Script-/Stylesheet-Anfragen beim Moduswechsel | 0 | 0 |
| Doppelt montierte Editoren, Seitenleisten oder Wiki-Iframes | 0 | 0 |

Am Start war noch kein Editor montiert. Nach Einstieg und Wechsel waren jeweils
eine Arbeitsfläche und eine Seitenleiste aktiv. Gemeinsame Funktionen behielten
ihre Identität. Die Start-Leerlaufphase änderte kein Dokument. Die FD-Probe
verwendet ein lokal importiertes synthetisches Foto (64 px) und schaltet die
optionale Personenerkennung im Test aus.

`node tests/run-browser.mjs ui-resource-probe` führt den bestehenden Ablauf aus;
`MKW_TEST_BROWSER=firefox` wählt Firefox. Kein behaupteter Geschwindigkeitsgewinn,
keine Messung an echten Grossprojekten, Safari oder Mobilgeräten. Für grössere
Dateien gilt die getrennte Prüfung K02.
