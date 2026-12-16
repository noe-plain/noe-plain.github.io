#import "theme.typ": design as base-design, sheet-angle, cover-content, display-heading, identity-label, running-number
#let doc = json("dossier.json")
#let local-fonts = doc.at("fonts", default: (:))
#let font-chain(role) = {
  let fallback = base-design.at(role).font
  if role in local-fonts { (local-fonts.at(role), fallback) } else { fallback }
}
#let design = (
  ..base-design,
  heading: (..base-design.heading, font: font-chain("heading")),
  body: (..base-design.body, font: font-chain("body")),
)
#let doc-heading(body, size, ink: design.colors.accent) = {
  display-heading(body, size, ink: ink, font: design.heading.font)
}
#let print = doc.at("print", default: (:))
#let color(key) = if "palette" in print { rgb(print.palette.at(key)) } else { design.colors.at(key) }
#let photo-cover = doc.at("cover", default: none)
#let cover-ink(value) = if value == "white" { white } else { rgb("#231f20") }
#let cover-at(rect, body) = place(top + left,
  dx: rect.x * design.page.width,
  dy: rect.y * design.page.height,
  block(width: rect.w * design.page.width, body),
)
#let cover-background(b, cover) = {
  let img = cover.image
  let inks = img.coverInks
  let layout = cover.layout
  let page-width = design.page.width
  let page-height = design.page.height
  let (px, py) = img.pixels
  let scale = calc.min(page-width.pt() / px, page-height.pt() / py)
  [#metadata((id: b.id, role: "image", ppi: 72 / scale))<dossier-raster-ppi>]
  place(top + left, image(img.path, width: page-width, height: page-height, fit: "cover", alt: b.alt))
  let brand = if inks.logo == "white" { "/brand-negative.svg" } else { "/brand-positive.svg" }
  cover-at(layout.logo, if doc.at("brandLogo", default: false) {
    image(brand, width: 100%, alt: design.folio.label)
  } else {
    set par(leading: 0.2em)
    text(font: design.heading.font, size: 10pt, weight: "bold", fill: cover-ink(inks.logo), [MUSIKKOLLEGIUM#linebreak()WINTERTHUR])
  })
  let footer-text = (
    b.at("caption", default: "").trim(),
    if print.at("showCredits", default: true) { b.credit.trim() } else { "" },
  ).filter(value => value != "")
  if footer-text.len() > 0 {
    cover-at(layout.credit, text(size: design.image.credit, fill: cover-ink(inks.credit), footer-text.join(" – ")))
  }
}
#let front = doc.blocks.first(default: (:))
#let separate-cover = photo-cover != none or cover-content(front)
#set document(title: doc.title)
#set page(
  paper: "a4",
  margin: design.page.margin,
  background: context {
    if photo-cover != none and counter(page).get().first() == 1 { cover-background(front, photo-cover) }
    else if not separate-cover or counter(page).get().first() != 1 {
      place(top + left, sheet-angle(color("angle")))
    }
  },
  header: context {
    if not separate-cover or counter(page).get().first() != 1 {
      align(right, if doc.at("brandLogo", default: false) {
        image("/brand-positive.svg", width: 60mm, alt: design.folio.label)
      } else { identity-label })
    }
  },
  footer: context {
    if separate-cover and counter(page).get().first() == 1 { if photo-cover == none { align(right, identity-label) } }
    else if print.at("pageNumbers", default: true) { align(center, running-number) }
  },
)
#set text(font: design.body.font, size: design.body.size, fill: design.colors.ink, lang: "de", region: "CH", hyphenate: false)
#set par(justify: true, linebreaks: "optimized", leading: design.body.leading, spacing: design.body.spacing)
#let ink = design.colors.ink
#let accent = color("accent")
#let styled-heading(it, sticky: true) = {
  let size = design.heading.sizes.at(calc.min(3, it.level) - 1)
  block(sticky: sticky, below: design.heading.after, doc-heading(it.body, size, ink: accent))
}
#show heading: styled-heading

#let rich(runs) = runs.map(r => {
  let br = r.at("break", default: none)
  if br == "soft" { linebreak() }
  else if br == "paragraph" { parbreak() }
  else {
    let body = text(r.text)
    let bold = r.at("bold", default: false)
    let italic = r.at("italic", default: false)
    let alternate = doc.at("studioHarriet", default: none)
    if alternate != none and (bold or italic) {
      // Studio ships the Regular from v2; emphasis uses its distinct Harriet
      // Text family. No Regular face from a different household is inferred.
      body = text(font: (alternate, base-design.body.font), weight: "bold",
        style: if italic { "italic" } else { "normal" }, body)
    } else {
      if bold { body = strong(body) }
      if italic { body = emph(body) }
    }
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

// Use the same frame and contain rule for rendering and placement diagnostics.
#let measured-image(id, role, img, width, height, alt) = {
  if "pixels" in img {
    let (px, py) = img.pixels
    let scale = calc.min(width.pt() / px, height.pt() / py)
    [#metadata((id: id, role: role, ppi: 72 / scale))<dossier-raster-ppi>]
  }
  image(img.path, width: width, height: height, fit: "contain", alt: alt)
}

#let placed-image(b) = {
  if "pdfImage" in b {
    let img = b.pdfImage
    let width = calc.min(if b.type == "portrait" { design.image.portrait } else { design.image.width }, design.image.height * img.ratio)
    block(breakable: false, {
      align(center, measured-image(b.id, "image", img, width, width / img.ratio, b.alt))
      if b.at("caption", default: "").trim() != "" { text(size: design.image.caption, b.caption); parbreak() }
      if print.at("showCredits", default: true) and b.credit.trim() != "" { text(size: design.image.credit, b.credit); parbreak() }
    })
  } else {
    if b.at("caption", default: "").trim() != "" { text(size: design.image.caption, b.caption); parbreak() }
    if print.at("showCredits", default: true) and b.credit.trim() != "" { text(size: design.image.credit, b.credit); parbreak() }
  }
}

#let block-content(b) = {
  let kind = b.type
  if kind == "cover" {
    let title = b.title.trim()
    if photo-cover != none and b.id == front.id {
      let rect = photo-cover.layout.title
      let fill = cover-ink(photo-cover.image.coverInks.title)
      let main-title = if title == "" { doc.title.trim() } else { title }
      let size = if main-title.len() > 120 { 21pt } else if main-title.len() > 80 { 27pt } else { design.cover.title }
      place(top + left,
        dx: rect.x * design.page.width - design.page.margin.left,
        dy: rect.y * design.page.height - design.page.margin.top,
        block(width: rect.w * design.page.width, {
          set par(leading: 0.26em, spacing: 0.46em, justify: false)
          [#doc-heading(upper(main-title), size, ink: fill)#label("dossier-" + b.id)]
          for (value, font-size) in (
            (b.subtitle, design.cover.subtitle),
            (b.at("recipient", default: ""), design.cover.recipient),
            (b.date, design.cover.date),
          ) {
            if value.trim() != "" { parbreak(); text(font: design.heading.font, size: font-size, fill: fill, value.trim()) }
          }
        })
      )
      // Reserve a real first page even when all lettering is placed absolutely.
      v(1pt)
    } else if cover-content(b) {
      block(below: design.cover.gap, {
        if title != "" {
          [#doc-heading(text(title), design.cover.title, ink: ink)#label("dossier-" + b.id)]
          parbreak()
        } else if separate-cover and front.id == b.id and doc.title.trim() != "" {
          [#doc-heading(text(doc.title), design.cover.title, ink: ink)#label("dossier-" + b.id)]
          parbreak()
        }
        line(length: design.cover.rule, stroke: (paint: accent, thickness: design.cover.rule-stroke))
        if b.subtitle.trim() != "" { parbreak(); text(size: design.cover.subtitle, b.subtitle) }
        let recipient = b.at("recipient", default: "").trim()
        if recipient != "" { parbreak(); text(size: design.cover.recipient, recipient) }
        if b.date.trim() != "" { parbreak(); text(size: design.cover.date, fill: accent, b.date) }
        if "pdfImage" in b { parbreak(); v(design.cover.gap); placed-image(b) }
      })
    }
  } else if kind == "heading" {
    let follow = b.at("flow", default: (:)).at("keepWithNext", default: true)
    show heading: it => styled-heading(it, sticky: follow)
    if b.runs.len() > 0 { section-heading(b, b.level, rich(b.runs)) }
  } else if kind == "paragraph" {
    if b.runs.len() > 0 { rich(b.runs); parbreak() }
  } else if kind == "quote" {
    if b.runs.len() > 0 {
      block(inset: (left: design.quote.inset), stroke: (left: design.quote.stroke + accent), emph(rich(b.runs)))
      if b.attribution.trim() != "" { text(fill: accent, size: design.image.caption, b.attribution); parbreak() }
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
            columns: (1fr, design.table.amount), align: (left, right), inset: design.table.inset,
            stroke: design.table.stroke + color("border"),
            fill: (x, y) => if y == 0 { color("panel") },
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
        inset: design.table.inset,
        stroke: design.table.stroke + color("border"),
        fill: (x, y) => if y == 0 { color("panel") },
        table.header(..b.columns.map(c => strong(text(c)))),
        ..b.rows.flatten().map(c => text(c)),
      )
    }
  } else if kind == "pageBreak" {
    pagebreak(weak: b.at("mode", default: "soft") != "hard")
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
      grid(columns: (1fr, 1fr, 1fr), column-gutter: design.logos.column-gap, row-gutter: design.logos.row-gap,
        ..b.pdfLogos.map(logo => align(center + horizon,
          measured-image(b.id, "logo", logo, design.logos.width, design.logos.height, logo.alt),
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

#if doc.title.trim() != "" and not separate-cover and not doc.blocks.any(b => b.type == "cover" and b.title.trim() != "") {
  heading(level: 1, text(doc.title))
}
#let body-width = design.page.width - design.page.margin.left - design.page.margin.right
#let body-height = design.page.height - design.page.margin.top - design.page.margin.bottom

#for b in doc.blocks {
  let flow = b.at("flow", default: (:))
  let together = flow.at("keepTogether", default: false)
  let with-next = flow.at("keepWithNext", default: false)
  let multi = b.type in ("table", "budget", "cover")
  if together and not multi {
    context {
      let content = block-content(b)
      let natural = measure(block(width: body-width, content))
      if natural.height <= body-height {
        block(breakable: false, sticky: with-next, content)
      } else {
        [#metadata(b.id)<dossier-flow-split>]
        block(sticky: with-next, content)
      }
    }
  } else if together and multi {
    // Imported flags must not turn a long table into an unbreakable box.
    [#metadata(b.id)<dossier-flow-split>]
    block-content(b)
  } else if with-next and not multi and b.type != "heading" { block(sticky: true, block-content(b)) }
  else { block-content(b) }
  if separate-cover and b.id == front.id { pagebreak(weak: true) }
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
  let split = query(<dossier-flow-split>).map(item => item.value)
  let rasters = query(<dossier-raster-ppi>).map(item => item.value)
  [#metadata((positions: positions, split: split, rasters: rasters))<dossier-page-map>]
}
