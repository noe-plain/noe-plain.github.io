# Schweizer Trennprobe

Das LibreOffice-Wörterbuch hyph_de_CH.dic ist in Version 2017-01-12 für Deutsch (Schweiz) nach Reform 2006 bezeichnet. [Fixierter Upstream-Stand](https://github.com/LibreOffice/dictionaries/blob/79195b017e6d70151337856c59e7d13d311d6630/de/hyph_de_CH.dic), SHA-256 825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443. Die Kopfzeile nennt LPPL für die Grundmuster und LGPL-2-oder-später für die Adaption (Huggenberger, Naber, Zeiler). Die Datei wird hier nicht verteilt. Vor Einbinden eines Browser-Artefakts Lizenz und Hinweise von Libhyphen und Mustern dokumentieren.

Aus dem Ordner prototype/hyphen mit Linux libhyphen.so.0 und Poppler, nach npm ci im übergeordneten prototype-Ordner:

    python3 probe.py /pfad/zu/hyph_de_CH.dic > positions.json
    node pdf-probe.mjs positions.json

Ergebnis mit Typst 0.14.2: sichtbare Trennstriche an drei Wörterbuchstellen und einer expliziten Ausnahme bei deaktivierter eigener Typst-Trennung. Die PDF-Seiten wurden auch visuell gerendert; geschütztes Leerzeichen und geschützter Bindestrich blieben erhalten. Poppler gibt bedingte Trennstriche zum Teil als U+00AD aus, sogar innerhalb von Zeilen. Such- und Kopierverhalten ist deshalb gesondert zu prüfen. Der Versuch belegt weder browserseitige Worttrennung noch ein Limit auf aufeinanderfolgende getrennte Zeilen. Nichtstandard-Ersetzungen werden nicht still in einfache Striche umgewandelt. Eine V1 darf die automatische Schweizer Trennung erst verwenden, wenn sie als browserfähiges, lizenziertes Modul reproduzierbar geprüft ist.
