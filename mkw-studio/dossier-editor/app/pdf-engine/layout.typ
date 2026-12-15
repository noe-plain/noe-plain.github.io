#let doc = json("dossier.json")
#set document(title: doc.title)
#set page(paper: "a4", margin: (x: 25mm, top: 25mm, bottom: 24mm), numbering: "1")
#set text(font: "DejaVu Serif", size: 10.8pt, lang: "de", region: "CH", hyphenate: false)
#set par(justify: true, linebreaks: "optimized", leading: 0.62em, spacing: 1em)
#let ink = rgb("#201c29")
#let accent = rgb("#51447a")
#show heading: set text(font: "DejaVu Sans", weight: "bold", fill: ink, hyphenate: false)
#show heading: set block(below: 8pt, sticky: true)

#let rich(runs) = runs.map(r => {
  let br = r.at("break", default: none)
  if br == "soft" { linebreak() }
  else if br == "paragraph" { parbreak() }
  else {
    let body = text(r.text)
    if r.at("bold", default: false) { body = strong(body) }
    if r.at("italic", default: false) { body = emph(body) }
    if "href" in r { body = link(r.href, text(fill: accent, underline(body))) }
    body
  }
}).join()

#let section-heading(b, level, body) = [#heading(level: level, body)#label("dossier-" + b.id)]

#let titled(b, fallback) = {
  let name = b.at("title", default: "").trim()
  let runs = b.at("runs", default: ())
  if name != "" or runs.len() > 0 {
    section-heading(b, 2, text(if name == "" { fallback } else { name }))
    rich(runs)
    parbreak()
  }
}

#let placed-image(b) = {
  if "pdfImage" in b {
    let img = b.pdfImage
    let width = calc.min(if b.type == "portrait" { 65mm } else { 128mm }, 88mm * img.ratio)
    block(breakable: false, {
      align(center, image(img.path, width: width, height: width / img.ratio, fit: "contain", alt: b.alt))
      if b.at("caption", default: "").trim() != "" { text(size: 9pt, b.caption); parbreak() }
      if b.credit.trim() != "" { text(size: 8pt, b.credit); parbreak() }
    })
  } else {
    if b.at("caption", default: "").trim() != "" { text(size: 9pt, b.caption); parbreak() }
    if b.credit.trim() != "" { text(size: 8pt, b.credit); parbreak() }
  }
}

#let block-content(b) = {
  let kind = b.type
  if kind == "cover" {
    let title = b.title.trim()
    if title != "" or b.subtitle.trim() != "" or b.date.trim() != "" or "pdfImage" in b {
      block(breakable: false, below: 20pt, {
        if title != "" { section-heading(b, 1, text(title)) }
        line(length: 24mm, stroke: (paint: accent, thickness: 1.4pt))
        if b.subtitle.trim() != "" { parbreak(); text(size: 13pt, b.subtitle) }
        if b.date.trim() != "" { parbreak(); text(fill: accent, b.date) }
        if "pdfImage" in b { parbreak(); v(8pt); placed-image(b) }
      })
    }
  } else if kind == "heading" {
    if b.runs.len() > 0 { section-heading(b, b.level, rich(b.runs)) }
  } else if kind == "paragraph" {
    if b.runs.len() > 0 { rich(b.runs); parbreak() }
  } else if kind == "quote" {
    if b.runs.len() > 0 {
      block(inset: (left: 8pt), stroke: (left: 1pt + accent), emph(rich(b.runs)))
      if b.attribution.trim() != "" { text(fill: accent, size: 9pt, b.attribution); parbreak() }
    }
  } else if kind == "bullets" or kind == "numbers" {
    let entries = b.items.filter(item => item.len() > 0).map(rich)
    if entries.len() > 0 {
      if kind == "bullets" { list(..entries) }
      else { enum(..entries) }
    }
  } else if kind == "budget" and "finance" in b {
    if b.pdfBudget != none {
      let budget = b.pdfBudget
      section-heading(b, 2, text(if b.title.trim() == "" { "Budget" } else { b.title }))
      for (caption, rows, total) in (
        ("Einnahmen", budget.income, budget.incomeTotal),
        ("Ausgaben", budget.expenses, budget.expenseTotal),
      ) {
        heading(level: 3, text(caption))
        if rows.len() > 0 {
          table(
            columns: (1fr, 33mm), align: (left, right), inset: 7pt,
            stroke: 0.35pt + rgb("#ccc6d3"),
            table.header(strong[Position], strong[Betrag CHF]),
            ..rows.flatten().map(c => text(c)),
          )
        }
        align(right, strong(text("Total " + caption + ": " + total)))
      }
      block(breakable: false, {
        strong(text("Finanzierungsbedarf: " + budget.financialNeed))
        if budget.requested != "" { linebreak(); text("Beantragter Förderbetrag: " + budget.requested) }
      })
    }
  } else if kind == "table" or kind == "budget" {
    if b.rows.len() > 0 {
      let title = b.at("title", default: "").trim()
      if title != "" or kind == "budget" {
        section-heading(b, 2, text(if title == "" { "Budget" } else { title }))
      }
      table(
        columns: b.columns.map(c => 1fr),
        align: (column, row) => if kind == "budget" and column > 0 { right } else { left },
        inset: 7pt,
        stroke: 0.35pt + rgb("#ccc6d3"),
        table.header(..b.columns.map(c => strong(text(c)))),
        ..b.rows.flatten().map(c => text(c)),
      )
    }
  } else if kind == "pageBreak" {
    pagebreak(weak: true)
  } else if kind == "summary" {
    titled(b, "Kurzbeschrieb")
  } else if kind == "project" {
    titled(b, "Projekt")
  } else if kind == "request" {
    titled(b, "Anliegen")
  } else if kind == "contact" {
    titled(b, "Kontakt")
  } else if kind == "partners" {
    if b.at("pdfLogos", default: ()).len() > 0 {
      let title = b.title.trim()
      section-heading(b, 2, text(if title == "" { "Partner" } else { title }))
      let runs = b.at("runs", default: ())
      if runs.len() > 0 { rich(runs); parbreak() }
      grid(columns: (1fr, 1fr, 1fr), column-gutter: 5mm, row-gutter: 4mm,
        ..b.pdfLogos.map(logo => align(center + horizon,
          image(logo.path, width: 43mm, height: 19mm, fit: "contain", alt: logo.alt),
        )),
      )
    } else { titled(b, "Partner") }
  } else if kind == "portrait" {
    if b.name.trim() != "" or b.role.trim() != "" {
      section-heading(b, 2, text(if b.name.trim() == "" { "Porträt" } else { b.name }))
      if b.role.trim() != "" { text(fill: accent, b.role); parbreak() }
    }
    placed-image(b)
    if b.runs.len() > 0 { rich(b.runs); parbreak() }
  } else if kind == "imageText" or kind == "image" {
    if b.at("runs", default: ()).len() > 0 { rich(b.runs); parbreak() }
    placed-image(b)
  }
}

#if doc.title.trim() != "" and not doc.blocks.any(b => b.type == "cover" and b.title.trim() != "") {
  heading(level: 1, text(doc.title))
}
#for b in doc.blocks {
  let flow = b.at("flow", default: (:))
  let together = flow.at("keepTogether", default: false)
  let with-next = flow.at("keepWithNext", default: false)
  if together or with-next {
    block(breakable: not together, sticky: with-next, block-content(b))
  } else { block-content(b) }
}

#context {
  let positions = doc.blocks.map(b => {
    let target = query(label("dossier-" + b.id)).first(default: none)
    if target == none { none }
    else {
      let loc = target.location()
      (id: b.id, page: loc.page(), y: loc.position().y.pt())
    }
  }).filter(p => p != none)
  [#metadata(positions)<dossier-page-map>]
}
