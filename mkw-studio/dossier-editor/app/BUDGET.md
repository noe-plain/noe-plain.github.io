# Budget im Dossier
Neue Budgetblöcke können Einnahmen und Ausgaben getrennt erfassen. Eine Position besteht aus Bezeichnung und nicht negativem CHF-Betrag. Geplante Fördermittel werden als separat beantragter Betrag dargestellt; sie werden nicht automatisch als sichere Einnahme verrechnet. Der Finanzierungsbedarf ist die positive Differenz aus Ausgaben und Einnahmen, mindestens CHF 0.00.

Die Datei speichert Rappen als Ganzzahlen, keine Summen als manuelle Felder. Anzeige und Export berechnen dieselben Werte aus den Positionen. Eine leere Entwurfszeile ist zulässig; eine teilweise ausgefüllte Position wird vor einem PDF-Export gemeldet. Alte Tabellenbudgets bleiben verlustfrei lesbar und exportierbar, aber werden nicht ungefragt umgedeutet.

Für einen Bereich lassen sich zwei einfache Spalten aus Excel oder einer anderen Tabellenkalkulation einfügen. Eine Kopfzeile «Position / Betrag CHF» wird erkannt. Ein falsch formatierter Betrag oder eine falsche Spaltenanzahl bricht das Einfügen ab, bevor sich das Budget ändert. Komplexe mehrzeilige Excel-Zellen und der direkte Import von .xlsx gehören nicht zu diesem Schritt.

Prüfung: `node --test dossier-budget.test.mjs`; die Chromium-Flows `editor.browser.cjs` und `editor-pdf.browser.cjs` prüfen Erfassung, Tabellenpaste, .dossier-Rundlauf, Schweizer Formate und die ausgewiesene Finanzierung im heruntergeladenen PDF.
