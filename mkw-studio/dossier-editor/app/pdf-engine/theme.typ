// Central test theme inspired by the supplied dossiers.
// DejaVu is a test substitute, not the official MKW typography or wordmark.
#let design = (
  page: (width: 210mm, height: 297mm, margin: (left: 25mm, right: 25mm, top: 25mm, bottom: 24mm)),
  colors: (
    ink: rgb("#1c2820"), accent: rgb("#28523a"), muted: rgb("#4a5e50"),
    angle: rgb("#edf2ed"), border: rgb("#d3ddd3"), panel: rgb("#f0f5f0"),
  ),
  body: (font: "DejaVu Serif", size: 10.8pt, leading: 0.62em, spacing: 1em),
  heading: (font: "DejaVu Sans", sizes: (22pt, 14pt, 11pt), after: 7pt),
  cover: (title: 35pt, subtitle: 16pt, recipient: 11pt, date: 10pt, rule: 24mm, rule-stroke: 1.4pt, gap: 8pt),
  table: (stroke: 0.35pt, inset: 7pt, amount: 33mm),
  image: (width: 128mm, height: 88mm, portrait: 65mm, caption: 9pt, credit: 8pt),
  logos: (width: 43mm, height: 19mm, column-gap: 5mm, row-gap: 4mm),
  quote: (inset: 8pt, stroke: 1pt),
  folio: (size: 8pt, label: "Musikkollegium Winterthur"),
)
#let sheet-angle(color) = polygon(
  fill: color,
  (0mm, 96mm), (105mm, 201mm), (210mm, 96mm),
  (210mm, 126mm), (105mm, 231mm), (0mm, 126mm),
)
#let cover-content(block) = block.at("type", default: "") == "cover" and (
  block.title.trim() != "" or block.subtitle.trim() != "" or block.date.trim() != "" or block.at("recipient", default: "").trim() != "" or "pdfImage" in block
)
#let display-heading(body, size, ink: design.colors.accent, font: design.heading.font) = {
  text(font: font, weight: "bold", size: size, fill: ink, body)
}
#let identity-label = text(font: design.heading.font, size: design.folio.size,
  fill: design.colors.muted, design.folio.label)
#let running-number = context text(
  font: design.heading.font, size: design.folio.size, fill: design.colors.muted, counter(page).display("1"),
)
