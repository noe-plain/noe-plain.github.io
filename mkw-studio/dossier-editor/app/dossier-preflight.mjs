import { budgetSummary, formatCHF } from "./dossier-budget.mjs";

export function preflight(project, hasAsset, layout = null) {
  // The caller owns validation, storage and the currently selected project.
  const issues = [];
  const add = (severity, code, message, blockId) =>
    issues.push({ severity, code, message, blockId });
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
        report("error", "partial-budget", "Ergänze bei begonnenen Budgetzeilen die Position oder den Betrag. Sonst kann kein PDF erstellt werden.");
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
    for (const { id, role, ppi } of layout.rasters) {
      if (!["image", "logo"].includes(role) || !Number.isFinite(ppi) || ppi <= 0 || ppi >= minimum) continue;
      const key = id + ":" + role;
      placements.set(key, Math.min(placements.get(key) ?? Infinity, ppi));
    }
    for (const block of project.blocks) {
      for (const [role, name, remedy] of [
        ["image", "Das Bild", "Wähle einen weiteren Ausschnitt oder ein grösseres Original."],
        ["logo", "Mindestens ein Logo", "Verwende bei Bedarf eine höher aufgelöste Logo-Datei."],
      ]) {
        const ppi = placements.get(block.id + ":" + role);
        if (ppi === undefined) continue;
        add("warning", role + "-ppi",
          name + " hat im aktuellen PDF " + Math.floor(ppi) + " ppi. Richtwert für dieses Profil: " + minimum + " ppi. " + remedy, block.id);
      }
    }
  }
  const order = ["error", "warning", "hint"];
  return issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
