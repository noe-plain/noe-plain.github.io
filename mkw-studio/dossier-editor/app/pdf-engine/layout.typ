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
  // The supplied dossiers use sans-serif copy as well as headings. Alternate
  // faces explicitly selected in the editor still take precedence.
  body: (..base-design.body, font: if "studioHarriet" in doc { font-chain("heading") } else { font-chain("body") }),
)
#let doc-heading(body, size, ink: design.colors.accent) = {
  display-heading(body, size, ink: ink, font: design.heading.font)
}
#let print = doc.at("print", default: (:))
#let color(key) = if "palette" in print { rgb(print.palette.at(key)) } else { design.colors.at(key) }
#let photo-cover = doc.at("cover", default: none)
#let anchored(id, body) = if id == none { body } else { [#body#label("dossier-" + id)] }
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
  let ppi(pixels) = {
    let (px, py) = pixels
    72 / calc.min(page-width.pt() / px, page-height.pt() / py)
  }
  [#metadata((id: b.id, role: "image", ppi: ppi(img.pixels), sourcePpi: ppi(img.sourcePixels)))<dossier-raster-ppi>]
  let photo = image(img.path, width: page-width, height: page-height, fit: "cover", alt: b.alt)
  place(top + left, if b.title.trim() == "" and doc.title.trim() == "" { anchored(b.id, photo) } else { photo })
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
    cover-at(layout.credit, text(font: design.heading.font, size: 12pt, weight: "bold", fill: cover-ink(inks.credit), footer-text.join(" – ")))
  }
}
#let front = doc.blocks.first(default: (:))
#let separate-cover = front.at("type", default: "") == "cover"
#set document(title: doc.title)
#set page(
  paper: "a4",
  margin: design.page.margin,
  background: context {
    if photo-cover != none and counter(page).get().first() == 1 { cover-background(front, photo-cover) }
    else if not separate-cover or counter(page).get().first() != 1 {
      let angle = if color("angle") == design.colors.angle { rgb("#ecf5ed") } else { color("angle") }
      place(top + left, sheet-angle(angle, doc.sheetAngleMm))
      place(top + left, dx: 133.5mm, dy: 11.7mm,
        if doc.at("brandLogo", default: false) {
          image("/brand-positive.svg", width: 64mm, alt: design.folio.label)
        } else { identity-label }
      )
    }
  },
  footer: context {
    if separate-cover and counter(page).get().first() == 1 { if photo-cover == none { align(right, identity-label) } }
    else if print.at("pageNumbers", default: true) { align(center, running-number) }
  },
)
#set text(font: design.body.font, size: design.body.size, fill: design.colors.ink, lang: "de", region: "CH", hyphenate: false)
#set par(justify: true, linebreaks: "optimized", leading: design.body.line-height - design.body.top-edge, spacing: design.body.spacing)
#let ink = design.colors.ink
#let accent = color("accent")
#let styled-heading(it, sticky: true) = {
  let size = design.heading.sizes.at(calc.min(3, it.level) - 1)
  let reference-color = accent == rgb("#28523a")
  let color-band = if reference-color { rgb("#a3d1ad") } else { accent }
  let label-ink = if reference-color { ink } else { white }
  block(sticky: sticky, below: design.heading.after, {
    set par(justify: false, leading: 0.27em)
    if it.level < 3 {
      highlight(fill: color-band, extent: 0.10em, doc-heading(upper(it.body), size, ink: label-ink))
    } else {
      doc-heading(it.body, size, ink: accent)
    }
  })
}
#show heading: styled-heading

#let rich(runs, anchor: none, heading-ink: false) = {
  let first = runs.position(r => r.at("text", default: "").trim() != "")
  runs.enumerate().map(((i, r)) => {
  let br = r.at("break", default: none)
  if br == "soft" { linebreak() }
  else if br == "paragraph" { parbreak() }
  else {
    let body = text(r.text)
    let bold = r.at("bold", default: false)
    let italic = r.at("italic", default: false)
    if bold { body = strong(body) }
    if not heading-ink and r.at("accent", default: false) { body = text(fill: accent, body) }
    if italic {
      // Replica LL supplied by the Studio has no italic face. Use the available
      // matching-style Harriet face only when the user explicitly requests italic.
      let fallback-italic = doc.at("studioHarriet", default: none)
      if fallback-italic != none {
        body = text(font: (fallback-italic, base-design.body.font), style: "italic",
          weight: "bold", body)
      } else { body = emph(body) }
    }
    if "href" in r { body = link(r.href, if heading-ink { underline(body) } else { text(fill: accent, underline(body)) }) }
    anchored(if i == first { anchor } else { none }, body)
  }
}).join()
}

#let section-heading(b, level, body) = [#heading(level: level, body)#label("dossier-" + b.id)]

#let has-contact(b) = b.title.trim() != "" or b.runs.any(r => r.at("text", default: "").trim() != "")
#let cover-title-copy(value, size, fill) = {
  // Fix the line box plus its gap to one em; glyphs are not resized.
  set text(font: design.heading.font, size: size, weight: "bold", fill: fill,
    top-edge: 0.82em, bottom-edge: "baseline")
  par(leading: 0.18 * size, spacing: 0pt, justify: false,
    value.split("\n").map(text).join(linebreak()))
}

#let contact-section(b) = {
  section-heading(b, 2, text(if b.title.trim() == "" { "Ihr Kontakt" } else { b.title.trim() }))
  v(4mm)
  set par(justify: false, spacing: 0.24em)
  let office = doc.contactOffice
  grid(columns: (62mm, 1fr), column-gutter: 18mm,
    [#office.lines.map(text).join(linebreak())#linebreak()#link(office.href, underline(strong(text(office.site))))],
    rich(b.runs),
  )
}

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
#let measured-image(id, role, img, width, height, alt, fit: "contain") = {
  if "pixels" in img {
    let ppi(pixels) = {
      let (px, py) = pixels
      let ratios = (width.pt() / px, height.pt() / py)
      let scale = if fit == "cover" { calc.max(..ratios) } else { calc.min(..ratios) }
      72 / scale
    }
    [#metadata((id: id, role: role, ppi: ppi(img.pixels), sourcePpi: ppi(img.sourcePixels)))<dossier-raster-ppi>]
  }
  image(img.path, width: width, height: height, fit: fit, alt: alt)
}

#let placed-image(b, anchor: none) = {
  if "pdfImage" in b {
    let img = b.pdfImage
    let width = calc.min(if b.type == "portrait" { design.image.portrait } else { design.image.width }, design.image.height * img.ratio)
    block(breakable: false, {
      align(center, anchored(anchor, measured-image(b.id, "image", img, width, width / img.ratio, b.alt)))
      if b.at("caption", default: "").trim() != "" { text(size: design.image.caption, b.caption); parbreak() }
      if print.at("showCredits", default: true) and b.credit.trim() != "" { text(size: design.image.credit, b.credit); parbreak() }
    })
  } else {
    let caption = b.at("caption", default: "").trim() != ""
    if caption { anchored(anchor, text(size: design.image.caption, b.caption)); parbreak() }
    if print.at("showCredits", default: true) and b.credit.trim() != "" {
      anchored(if caption { none } else { anchor }, text(size: design.image.credit, b.credit)); parbreak()
    }
  }
}

// The source dossiers place the portraits slightly outside the body measure.
// Keep the full text column beside the image and alternate the image side.
#let pictured-portraits = doc.blocks.filter(b => b.type == "portrait" and "pdfImage" in b).map(b => b.id)
#let portrait-content(b) = {
  let title = (b.name.trim(), b.role.trim()).filter(value => value != "").join(" – ")
  let has-copy = b.runs.any(r => r.at("text", default: "").trim() != "")
  let has-credit = print.at("showCredits", default: true) and b.credit.trim() != ""
  let title-style = strong(text(title))
  let copy = {
    if title != "" {
      anchored(b.id, title-style)
      if has-copy { linebreak() }
    }
    if has-copy { rich(b.runs, anchor: if title == "" { b.id } else { none }); parbreak() }
  }
  if "pdfImage" in b {
    let diameter = 46mm
    let inner = diameter - 2mm
    let ring = if accent == rgb("#28523a") { rgb("#a3d1ad") } else { accent }
    let image = block(breakable: false, {
      let frame = block(width: diameter, height: diameter, radius: 50%, clip: true, fill: ring,
        align(center + horizon,
          block(width: inner, height: inner, radius: 50%, clip: true, {
            measured-image(b.id, "image", b.pdfImage, inner, inner, b.alt, fit: "cover")
          })
        )
      )
      anchored(if title == "" and not has-copy { b.id } else { none }, frame)
      if has-credit {
        align(center, text(size: design.image.credit, b.credit))
      }
    })
    if title != "" or has-copy {
      let on-right = calc.rem(pictured-portraits.position(id => id == b.id), 2) == 1
      let spaces = if on-right { (left: -16mm, right: -27mm) } else { (left: -23mm, right: -20mm) }
      block(below: 9mm, pad(..spaces, {
        if on-right {
          grid(columns: (1fr, diameter), column-gutter: 7mm, align: top, copy, image)
        } else {
          grid(columns: (diameter, 1fr), column-gutter: 7mm, align: top, image, copy)
        }
      }))
    } else {
      align(left, image)
    }
  } else {
    copy
    if has-credit {
      anchored(if title == "" and not has-copy { b.id } else { none }, text(size: design.image.credit, b.credit))
      parbreak()
    }
  }
}

#let cell-text(value) = value.replace(regex("\r\n?"), "\n").split("\n").map(text).join(linebreak())

#let block-content(b) = {
  let kind = b.type
  // Baseline distance = fixed text box + leading, independent of the body font.
  set text(top-edge: design.body.top-edge, bottom-edge: "baseline") if kind != "cover" and kind != "heading"
  if kind == "cover" {
    let title = b.title.trim()
    if photo-cover != none and b.id == front.id {
      let rect = photo-cover.layout.title
      let fill = cover-ink(photo-cover.image.coverInks.title)
      let main-title = if title == "" { doc.title.trim() } else { title }
      let copy-width = rect.w * design.page.width
      let copy-height = rect.h * design.page.height
      let max-title = if main-title.len() <= 31 { design.cover.title } else if main-title.len() <= 64 { 53pt } else { 46pt }
      place(top + left,
        dx: rect.x * design.page.width - design.page.margin.left,
        dy: rect.y * design.page.height - design.page.margin.top,
        context {
          let whole-cover-copy(size) = block(width: copy-width, {
            set par(leading: 0.19em, spacing: 0em, justify: false)
            if main-title != "" {
              block([#cover-title-copy(upper(main-title), size, fill)#label("dossier-" + b.id)])
            }
            for (value, font-size, gap) in (
              (b.subtitle, design.cover.subtitle, 14pt),
              (b.at("recipient", default: ""), design.cover.recipient, 5pt),
              (b.date, design.cover.date, 5pt),
            ) {
              if value.trim() != "" {
                v(gap)
                text(font: design.heading.font, size: calc.min(font-size, 0.6 * size), fill: fill,
                  top-edge: "cap-height", bottom-edge: "descender",
                  value.trim().split("\n").map(text).join(linebreak()))
              }
            }
          })
          let words = upper(main-title).split(regex("\s+")).filter(w => w != "")
          let candidates = (max-title, 49pt, 44pt, 39pt, 34pt, 29pt, 24pt, 20pt, 16pt, 12pt, 9pt).filter(s => s <= max-title)
          let size = candidates.find(s =>
            words.all(word => measure(doc-heading(word, s, ink: fill)).width <= copy-width)
            and measure(whole-cover-copy(s)).height <= copy-height
          )
          whole-cover-copy(if size == none { 9pt } else { size })
        }
      )
      // Reserve a real first page even when all lettering is placed absolutely.
      v(1pt)
    } else if b.id == front.id or cover-content(b) {
      block(below: design.cover.gap, {
        if title != "" {
          [#context cover-title-copy(title, 35pt, ink)#label("dossier-" + b.id)]
          parbreak()
        } else if separate-cover and front.id == b.id {
          let fallback = if doc.title.trim() != "" { doc.title } else { "Ohne Titel" }
          [#context cover-title-copy(fallback, 35pt, ink)#label("dossier-" + b.id)]
          parbreak()
        }
        line(length: design.cover.rule, stroke: (paint: accent, thickness: design.cover.rule-stroke))
        if b.subtitle.trim() != "" { parbreak(); v(9pt); text(size: design.cover.subtitle, b.subtitle) }
        let recipient = b.at("recipient", default: "").trim()
        if recipient != "" { parbreak(); text(size: design.cover.recipient, recipient) }
        if b.date.trim() != "" { parbreak(); text(size: design.cover.date, fill: accent, b.date) }
        if "pdfImage" in b { parbreak(); v(design.cover.gap); placed-image(b) }
      })
    }
  } else if kind == "contents" {
    block(sticky: true, anchored(b.id, doc-heading(if b.title.trim() == "" { "Inhaltsverzeichnis" } else { b.title }, 16pt, ink: accent)))
    context {
      set par(justify: false)
      for item in query(heading).filter(h => h.level <= b.depth and h.outlined and h.has("label")) {
        let loc = item.location()
        let row = if b.numbers {
          grid(columns: (1fr, auto), column-gutter: 8pt, item.body, str(loc.page()))
        } else { item.body }
        block(width: 100%, inset: (left: (item.level - 1) * 4mm), link(loc, row))
      }
    }
  } else if kind == "gallery" {
    let photos = b.at("pdfPhotos", default: ())
    if photos.len() > 0 {
      let width = (design.page.width - design.page.margin.left - design.page.margin.right - (b.galleryColumns - 1) * 4mm) / b.galleryColumns
      grid(columns: b.galleryColumns, gutter: 4mm, ..photos.enumerate().map(((i, img)) =>
        anchored(if i == 0 { b.id } else { none }, measured-image(b.id, "image", img, width, width * 0.76, img.alt))
      ))
      if b.caption.trim() != "" { parbreak(); text(size: design.image.caption, b.caption) }
      if print.at("showCredits", default: true) and b.credit.trim() != "" { parbreak(); text(size: design.image.credit, b.credit) }
      parbreak()
    }
  } else if kind == "heading" {
    let follow = b.at("flow", default: (:)).at("keepWithNext", default: true)
    show heading: it => styled-heading(it, sticky: follow)
    if b.runs.len() > 0 { section-heading(b, b.level, rich(b.runs, heading-ink: true)) }
  } else if kind == "paragraph" {
    if b.runs.len() > 0 { rich(b.runs, anchor: b.id); parbreak() }
  } else if kind == "quote" {
    if b.runs.len() > 0 {
      block(inset: (left: design.quote.inset), stroke: (left: design.quote.stroke + accent), emph(rich(b.runs, anchor: b.id)))
      if b.attribution.trim() != "" { text(fill: accent, size: design.image.caption, b.attribution); parbreak() }
    }
  } else if kind == "bullets" or kind == "numbers" {
    let entries = b.items.filter(item => item.any(r => r.at("text", default: "").trim() != "")).enumerate()
      .map(((i, runs)) => rich(runs, anchor: if i == 0 { b.id } else { none }))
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
            table.header(..budget.headers.map(heading => strong(cell-text(heading)))),
            ..rows.flatten().map(cell-text),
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
      let show-header = b.at("showHeader", default: true)
      let heading-anchor = title == "" and kind == "table"
      let keys = not show-header and b.columns.len() == 2
      let flat = b.rows.flatten()
      let first-cell = flat.position(value => value.trim() != "")
      let first-heading = b.columns.position(value => value.trim() != "")
      let head = if show-header {
        (table.header(..b.columns.enumerate().map(((i, c)) =>
          anchored(if heading-anchor and i == first-heading { b.id } else { none }, strong(cell-text(c)))
        )),)
      } else { () }
      let cells = flat.enumerate().map(((i, value)) => {
        let cell = if keys and calc.rem(i, 2) == 0 { strong(cell-text(value)) } else { cell-text(value) }
        anchored(if heading-anchor and (not show-header or first-heading == none) and i == first-cell { b.id } else { none }, cell)
      })
      let rule = design.table.stroke + color("border")
      table(
        columns: if keys { (1fr, 1.7fr) } else { b.columns.map(c => 1fr) },
        align: (column, row) => if kind == "budget" and column > 0 { right } else { left },
        inset: if keys { (x: 3pt, y: 4pt) } else { design.table.inset },
        stroke: if keys { (bottom: rule) } else { rule },
        fill: (x, y) => if show-header and y == 0 { color("panel") },
        ..head, ..cells,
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
    if has-contact(b) { contact-section(b) }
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
    portrait-content(b)
  } else if kind == "imageText" or kind == "image" {
    let runs = b.at("runs", default: ())
    let has-copy = runs.any(r => r.at("text", default: "").trim() != "")
    if has-copy { rich(runs, anchor: b.id); parbreak() }
    placed-image(b, anchor: if has-copy { none } else { b.id })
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
  if b.type == "contact" and b.id == doc.blocks.last().id and has-contact(b) {
    context {
      let content = contact-section(b)
      let natural = measure(block(width: body-width, content))
      if natural.height < body-height / 2 {
        v(1fr)
        block(breakable: false, { content; v(9mm) })
      } else { content }
    }
  } else if together and not multi {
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
