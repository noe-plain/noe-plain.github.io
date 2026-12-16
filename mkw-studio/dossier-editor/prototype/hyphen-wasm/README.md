# Schweizer Trennung – reproduzierbare lokale Satzprobe

Dieser Ordner enthält nur die eigene C-Brücke, den Build und den Loader.
Wörterbuch, libhyphen-Quellen, Compiler und erzeugtes WASM sind nicht Teil
dieses Checkouts. Der Standard-Build des Editors enthält weder das WASM
noch das Wörterbuch.

## Lokale Reproduktion

1. Lege `hyphen.c`, `hyphen.h`, `hnjalloc.c` und `hnjalloc.h` aus
   [hunspell/hyphen c281a3334362f78a1a6a85561807a63856afa1ae](https://github.com/hunspell/hyphen/tree/c281a3334362f78a1a6a85561807a63856afa1ae)
   in einen eigenen Quellordner. Der Build prüft jede Eingabedatei.
2. Nutze für diese Reproduktion Zig Linux x64
   `0.12.0-dev.1286+cc394431a`. Das historische Testartefakt stammte
   aus `@oven/zig-linux-x64@0.12.0-dev.1286` mit SHA-512
   `8vT8FO4smHeurOHFdJ7zyUvOifxkTtii2Y7+lEkkSKBEHozsHUKSnElSV8q7hNl3pH5Rl4u/rw9eWsF+ejGNLg==`.
   Nicht als Produktions-Compiler vorgesehen.
3. Stelle die unveränderte
   [Schweizer Wörterbuchdatei](https://github.com/LibreOffice/dictionaries/blob/79195b017e6d70151337856c59e7d13d311d6630/de/hyph_de_CH.dic)
   bereit. SHA-256: `825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443`.

```sh
# Aus dem Verzeichnis dossier-editor; getrennte lokale Kopie, kein Deployment.
ZIG=/pfad/zu/zig bash prototype/hyphen-wasm/build-local.sh /pfad/zu/quellen /tmp/dech.wasm
DOSSIER_SWISS_WASM=/tmp/dech.wasm DOSSIER_SWISS_DICTIONARY=/pfad/zu/hyph_de_CH.dic \
  node prototype/wasm/prepare-app.mjs
TEST_SWISS_PDF=1 node app/editor-pdf.browser.cjs

# Danach Testmaterial wieder aus dem lokalen Runtime-Ordner entfernen:
node prototype/wasm/prepare-app.mjs
```

Der Browser lädt die geprüften Testdateien nur vom Ursprung der App und
erst beim PDF-Satz. Die Originalwörter bleiben im Projekt unverändert.
Der PDF-Test prüft den sichtbaren Umbruch, manuelle Ausnahmen und den
Rückfall bei fehlender Wörterbuchdatei. Kein Dienst von Dritten ist zur
Laufzeit nötig.

## Was für eine Verteilung noch fehlt

- **Wörterbuch.** Der [gepinnten README](https://github.com/LibreOffice/dictionaries/blob/79195b017e6d70151337856c59e7d13d311d6630/de/README_hyph_de.txt)
  und dem Dateiheader zufolge haben die ursprünglichen TeX-Muster
  (`dehyphn.tex`, Revision 31) eine LPPL-Herkunft; für die
  OpenOffice-Anpassungen wird LGPL Version 2 oder später genannt.
  Eine pauschale Lizenzangabe für das Gesamtartefakt ersetzt die beiden
  Herkunftsschichten nicht. Für unsere Verteilung: genaue ursprüngliche
  Revision, damals anwendbare LPPL-Fassung und ursprüngliche Notices
  zusammenführen; Konvertierung und spätere Ergänzungen belegen; nötige
  Quellen und Hinweise gemeinsam mit der Auslieferung bereitstellen.
  Die [aktuelle LPPL 1.3c](https://www.latex-project.org/lppl/lppl-1-3c/)
  belegt nicht, dass genau diese Fassung für Revision 31 gewählt werden kann.
- **WASM.** Das [gepinnte COPYING](https://github.com/hunspell/hyphen/blob/c281a3334362f78a1a6a85561807a63856afa1ae/COPYING)
  des Projekts nennt GPL/LGPL/MPL. Die jeweiligen Dateiheader sind
  zusätzlich massgebend. Für einen getrennten WASM-Baustein ist LGPL 2.1 als
  Kandidat zu prüfen: Originalnotices, Lizenztexte, korrespondierende
  Quellen und Build-Anleitung; eine Möglichkeit für den Austausch bzw.
  erneutes Linken vorsehen. Der geprüfte Hash des lokalen Builds ersetzt
  keine solche Auslieferungsoption. Keine Auswahl einer Lizenz für fremden
  Quelltext allein aus dem Top-Level-`COPYING`.
- **Alternativen.** [CTAN hyph-utf8](https://ctan.org/pkg/hyph-utf8)
  ist eine Sammlung verschiedener Konvertierungen, keine pauschale Lizenz
  oder Zusage für Schweizer Satz. Allgemeine deutsche Trennung ohne
  Schweizer Korpus- und Komposita-Tests ist für dieses Projekt kein Ersatz.
  Manuelle Ausnahmen bleiben bis zu einer geklärten Paketierung verfügbar.

Diese Notiz hält die technisch und durch Quellen geprüften Teile fest,
ist aber keine Lizenzfreigabe. Kein Browser-Download dieser Testdateien
über den öffentlichen Build oder dessen Offline-Paket.
