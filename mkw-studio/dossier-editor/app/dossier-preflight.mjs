import { budgetSummary, formatCHF } from "./dossier-budget.mjs";

export function preflight(project, hasAsset) {
  // The caller owns validation, storage and the currently selected project.
  const issues = [];
  const add = (severity, code, message, blockId) =>
    issues.push({ severity, code, message, blockId });
  if (!project.title.trim() && !project.blocks.some(
    (b) => b.type === "cover" && b.title.trim(),
  )) {
    add("warning", "title", "Gib dem Dossier oder der Titelseite einen Titel.");
  }
  if (!project.blocks.length)
    add("hint", "empty", "Füge einen Abschnitt hinzu.");
  for (const b of project.blocks) {
    const report = (severity, code, message) => add(severity, code, message, b.id);
    if (!b.image && ["image", "imageText"].includes(b.type))
      report("warning", "no-image", "Füge ein Bild hinzu oder entferne den leeren Bildplatz.");
    if (b.image) {
      if (!hasAsset(b.image.asset)) {
        report("error", "missing-asset", "Die Bilddatei fehlt. Wähle das Bild erneut aus.");
      } else if (b.type === "cover") {
        report("warning", "cover-image", "Das Titelbild bleibt in der Projektdatei. Es erscheint noch nicht im PDF.");
      } else {
        if (!b.credit?.trim())
          report("warning", "no-credit", "Prüfe, ob dieses Bild einen Bildnachweis braucht.");
        if (!b.alt?.trim())
          report("hint", "no-alt", "Beschreibe das Bild kurz als Alternativtext.");
      }
    }
    if (b.logos?.length)
      report("error", "logos", "Der PDF-Export unterstützt diese Logos noch nicht. In der Projektdatei bleiben sie erhalten.");
    if (b.type === "heading" && !b.runs.some((run) => run.text?.trim()))
      report("hint", "empty-heading", "Schreibe eine Überschrift oder entferne diesen Abschnitt.");
    if (b.type === "table" && !b.rows.some((row) => row.some((cell) => cell.trim())))
      report("hint", "empty-table", "Fülle die Tabelle aus oder entferne sie, wenn du sie nicht brauchst.");
    if (b.finance) {
      const budget = budgetSummary(b.finance);
      if (budget.incomplete) {
        report("error", "partial-budget", "Ergänze bei begonnenen Budgetzeilen die Position oder den Betrag. Sonst kann kein PDF erstellt werden.");
      } else if (budget.requested !== null && budget.requested > budget.needed) {
        report("hint", "request-over-need", "Der Förderbetrag liegt über dem berechneten Finanzierungsbedarf von " + formatCHF(budget.needed) + ". Prüfe, ob das beabsichtigt ist.");
      }
    }
  }
  const order = ["error", "warning", "hint"];
  return issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
