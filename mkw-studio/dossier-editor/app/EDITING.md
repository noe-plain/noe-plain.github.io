# Blöcke und Textbearbeitung

- **Duplizieren** setzt die Kopie direkt unter den Originalblock und fokussiert sie. Text und Ausrichtung bleiben unabhängig bearbeitbar. Medien werden weiterhin über denselben Hash referenziert.
- **Suchen und ersetzen** durchsucht bearbeitbaren Text im ganzen Dossier oder einem Abschnitt. Reine Navigation verändert nichts. «Zum Text» fokussiert das Eingabefeld und markiert die Fundstelle.
- Die Suche behandelt Sonderzeichen wörtlich, standardmässig ohne Unterscheidung von Gross- und Kleinschreibung. Die ersten 25 Treffer werden gezeigt. Oberhalb von 10'000 Treffern muss die Suche eingegrenzt werden, bevor «Alle ersetzen» verfügbar ist.
- Ersetzen innerhalb eines formatierten Abschnitts behält dessen Stil und Linkziel. Treffer, die zwei formatierte Läufe verbinden, sind sichtbar, werden bei «Alle ersetzen» aber ausgelassen. Umbrüche, Linkziele, Medien sowie errechnete und numerische Budgetbeträge ändern sich nicht.
- Sammelersatz braucht eine Bestätigung. Jede bestätigte Änderung ist ein Rückgängig-Schritt. Wenn ein Feld danach die Modellgrenze überschreiten würde, bleiben alle Felder unverändert.

## Einfügen aus anderen Programmen

- Im Textfeld übernimmt Einfügen Fett, Kursiv, erlaubte Web-/E-Mail-Links und Absatz-/Zeilenumbrüche. Listen stehen dort als Text mit Listenzeichen. Aus einer echten Überschrift wird im Textfeld normaler Text.
- «Abschnitte aus Zwischenablage» zeigt eine Vorschau und hängt danach in einem Schritt eigenständige Überschriften (H1–H3), Absätze, Aufzählungen, nummerierte Listen und Zitate an. Verschachtelte Listen werden abgeflacht. Tabellen verwenden den verfügbaren Text statt fremder Tabellenformatierung. Word-spezifische Pseudolisten oder Absatzstile ohne semantische Auszeichnung werden nicht als native Blöcke erkannt. Keine `.docx`-Datei öffnen.
- HTML wird ausschliesslich im Inhalt eines nicht angehängten Templates gelesen. Nur explizit erlaubte Textstruktur und Formatmerkmale gehen ins Dossiermodell. Keine eingefügten DOM-Knoten, Schriftfamilien, Schriftgrössen, Farben, Medien oder Webanfragen.
- Grenzen vor der Übernahme: 24'000 Textzeichen, 480'000 Zeichen HTML, maximal 6'000 besuchte Knoten und 48 Ebenen. Bei nicht unterstützter Struktur oder zu grossem Markup wird verfügbarer Klartext verwendet. Kein Abschneiden grosser Einfügungen ohne Warnung.
- Quellen für den Browsermechanismus: [Clipboard API and Events](https://www.w3.org/TR/clipboard-apis/), [HTML – Template element](https://html.spec.whatwg.org/multipage/scripting.html#the-template-element).
