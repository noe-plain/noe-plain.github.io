#set document(title: "Synthetischer Satztest", author: "MKW – Test")
#set page(paper: "a4", margin: (x: 29mm, y: 25mm), numbering: "1")
#set text(font: "Libertinus Serif", size: 11pt, lang: "de", region: "CH")
#set par(justify: true, linebreaks: "optimized", leading: 0.6em)
#show heading: set text(font: "DejaVu Sans", weight: "bold")
#show heading: set block(below: 7pt, sticky: true)
#pagebreak(weak: true)
= Konzertprojekt – ein synthetisches Dossier
#rect(width: 100%, height: 90mm, fill: rgb("#dde6dc"), stroke: none)
#text(font: "DejaVu Sans", size: 16pt)[Fiktiver Bildplatzhalter]
#pagebreak()
= Projektüberblick
#block(width: 64mm)[
  Die Musikver­mitt­lung verbindet ein erfundenes Konzertprogramm mit einem Workshop.
  Die Pro­gramm­ver­ant­wort­li­chen planen eine ge­mein­sa­me Aufführung,
  ein Aus­wer­tungs­ge­spräch und eine kleine Abschlussrunde.
  #linebreak()
  Dieser Satz beginnt nach einem weichen Zeilenumbruch.
]

Dieser Absatz ist getrennt. Betrag: CHF 1’250.

#link("https://example.org/dossier")[Verweis auf das Beispielprogramm]
#pagebreak(weak: true)
= Budgetübersicht
#table(
  columns: (14mm, 1fr, 27mm),
  align: (left, left, right),
  table.header([Nr.], [Budgetposition], [CHF]),
  ..range(1, 65).map(i => (
    [#i],
    if i == 20 { [Budgetposition #i: #("Materialorganisation und Betreuung vor Ort. " * 18)] }
    else { [Budgetposition #i: Material und Vermittlung] },
    [1’250.00],
  )).flatten(),
)
#pagebreak()
= Kontaktpunkt
Fiktive Kontaktangaben für den Test.
