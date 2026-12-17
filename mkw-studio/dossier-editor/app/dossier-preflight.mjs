import { budgetSummary, formatCHF } from "./dossier-budget.mjs";

export function preflight(project, hasAsset, layout = null, draftIssues = []) {
  // The caller owns validation, storage and the currently selected project.
  const issues = [...draftIssues];
  const invalidFields = new Set(draftIssues.map(({ fieldId }) => fieldId));
  const add = (severity, code, message, blockId, fieldId) =>
    issues.push({ severity, code, message, blockId, ...(fieldId ? { fieldId } : {}) });
  if (!project.title.trim() && !project.blocks.some(
    (b) => b.type === "cover" && b.title.trim(),
  )) {
    add("warning", "title", "Gib dem Dossier oder der Titelseite einen Titel.");
  }
  if (project.settings?.print?.showCredits === false && project.blocks.some((b) => b.credit?.trim()))
    add("hint", "credits-hidden", "Im PDF fehlen die ausgeblendeten Bildnachweise. Schalte sie für die Weitergabe bei Bedarf wieder ein.");
  if (!project.blocks.length)
    add("hint", "empty", "Füge einen Abschnitt hinzu.");
  for (const [i, b] of project.blocks.entries()) {
    const report = (severity, code, message) => add(severity, code, message, b.id);
    if (b.type === "pageBreak" && b.mode === "hard" &&
      project.blocks[i - 1]?.type === "pageBreak" && project.blocks[i - 1].mode === "hard")
      report("hint", "hard-blank", "Zwei erzwungene Umbrüche lassen eine Seite ohne Inhalt. Wähle «Weich», wenn das nicht beabsichtigt ist.");
    if (!b.image && ["image", "imageText"].includes(b.type))
      report("warning", "no-image", "Füge ein Bild hinzu oder entferne den leeren Bildplatz.");
    if (b.photos) {
      if (!b.photos.length) report("warning", "no-image", "Füge Bilder zur Galerie hinzu.");
      if (b.photos.some(photo => !hasAsset(photo.asset))) report("error", "missing-asset", "Ein Galeriebild fehlt.");
      if (b.photos.some(photo => !photo.alt.trim())) report("hint", "no-alt", "Ergänze die Alternativtexte der Galerie.");
      if (b.photos.length && !b.credit.trim()) report("warning", "no-credit", "Prüfe den Bildnachweis der Galerie.");
    }
    if (b.image) {
      if (!hasAsset(b.image.asset)) {
        report("error", "missing-asset", "Die Bilddatei fehlt. Wähle das Bild erneut aus.");
      } else {
        if (!b.credit?.trim())
          report("warning", "no-credit", "Prüfe, ob dieses Bild einen Bildnachweis braucht.");
        if (!b.alt?.trim())
          report("hint", "no-alt", "Beschreibe das Bild kurz als Alternativtext.");
      }
    }
    if (b.logos?.some((logo) => !hasAsset(logo.asset)))
      report("error", "missing-logo", "Eine Logodatei fehlt. Wähle das Logo erneut aus.");
    if (b.logos?.some((logo) => !logo.alt.trim()))
      report("hint", "logo-alt", "Ergänze bei Logos ohne Alternativtext den Namen des Partners.");
    if (b.type === "heading" && !b.runs.some((run) => run.text?.trim()))
      report("hint", "empty-heading", "Schreibe eine Überschrift oder entferne diesen Abschnitt.");
    if (b.type === "table" && !b.rows.some((row) => row.some((cell) => cell.trim())))
      report("hint", "empty-table", "Fülle die Tabelle aus oder entferne sie, wenn du sie nicht brauchst.");
    if (b.finance) {
      const budget = budgetSummary(b.finance);
      if (budget.incomplete) {
        for (const [key, group] of [["income", "Einnahmen"], ["expenses", "Ausgaben"]]) {
          b.finance[key].forEach(({ label, cents }, index) => {
            const hasLabel = Boolean(label.trim());
            if (hasLabel === (cents !== null)) return;
            const missing = hasLabel ? "Betrag" : "Position";
            const fieldId = b.id + "-" + key + "-" + (hasLabel ? "amount" : "pos") + "-" + index;
            if (!invalidFields.has(fieldId))
              add("error", "partial-budget", group + ", Zeile " + (index + 1) + ": " + missing + " fehlt.", b.id, fieldId);
          });
        }
      } else if (budget.requested !== null && budget.requested > budget.needed) {
        report("hint", "request-over-need", "Der Förderbetrag liegt über dem berechneten Finanzierungsbedarf von " + formatCHF(budget.needed) + ". Prüfe, ob das beabsichtigt ist.");
      }
    }
  }
  if (layout) {
    const split = new Set(layout.split);
    for (const block of project.blocks)
      if (split.has(block.id))
        add("warning", "flow-split", "«Auf einer Seite halten» ist für diesen Abschnitt im PDF nicht möglich. Teile ihn bei Bedarf in kürzere Abschnitte.", block.id);
  }
  const minimum = { mail: 150, high: 200 }[layout?.profile];
  if (minimum && Array.isArray(layout.rasters)) {
    const placements = new Map();
    for (const { id, role, ppi, sourcePpi } of layout.rasters) {
      if (!["image", "logo"].includes(role) || !Number.isFinite(ppi) || ppi <= 0 || ppi >= minimum) continue;
      const key = id + ":" + role;
      const other = placements.get(key);
      if (!other || ppi < other.ppi || (ppi === other.ppi && sourcePpi < other.sourcePpi))
        placements.set(key, { ppi, sourcePpi });
    }
    for (const block of project.blocks) {
      for (const [role, name, originalTip] of [
        ["image", "Das Bild", "Wähle einen weiteren Ausschnitt oder ein Original mit mehr Pixeln."],
        ["logo", "Mindestens ein Logo", "Verwende ein Logo mit mehr Pixeln."],
      ]) {
        const placement = placements.get(block.id + ":" + role);
        if (!placement) continue;
        const { ppi, sourcePpi } = placement;
        const wellResolved = Number.isFinite(sourcePpi) && sourcePpi >= minimum;
        const source = Number.isFinite(sourcePpi) && sourcePpi > 0
          ? " Der verwendete Originalausschnitt erreicht an dieser Stelle " + Math.floor(sourcePpi) + " ppi."
          : "";
        const remedy = wellResolved
          ? (layout.profile === "mail"
            ? " Die E-Mail-Qualität reduziert die Auflösung. Wähle für den Druck «Hohe Bildqualität»."
            : " Das PDF-Profil reduziert die Auflösung. Platziere das Motiv bei Bedarf kleiner.")
          : " " + originalTip;
        add("warning", role + "-ppi",
          name + " hat im aktuellen PDF " + Math.floor(ppi) + " ppi. Richtwert: " + minimum + " ppi." + source + remedy, block.id);
      }
    }
  }
  const order = ["error", "warning", "hint"];
  return issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
