import { preflight } from "./dossier-preflight.mjs";

const names = { error: "Fehler", warning: "Warnung", hint: "Hinweis" };

export function bindPreflight({ panel, summary, list, counts, layoutStatus, current, hasAsset, locate, layout = () => null }) {
  let timer;
  function render() {
    const model = current();
    if (!model || !panel.open) return;
    const measured = layout();
    layoutStatus.textContent = measured === null
      ? "Öffne die PDF-Vorschau, um Bildauflösung und Seitenfluss im gewählten PDF-Profil zu prüfen."
      : "Bildauflösung und Seitenfluss sind anhand der aktuellen PDF-Vorschau geprüft.";
    const countsBySeverity = { error: 0, warning: 0, hint: 0 };
    const focusedKey = list.contains(document.activeElement)
      ? document.activeElement.dataset.issue
      : undefined;
    const entries = new Map();
    list.replaceChildren(...preflight(model, hasAsset, measured).map((issue) => {
      countsBySeverity[issue.severity]++;
      const li = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = names[issue.severity];
      label.className = "preflight-level";
      label.dataset.level = issue.severity;
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = issue.message;
      action.dataset.issue = (issue.blockId ?? "") + ":" + issue.code;
      action.addEventListener("click", () => locate(issue.blockId, issue.code));
      li.append(label, action);
      entries.set(action.dataset.issue, action);
      return li;
    }));
    const groups = [
      ["error", "Fehler", "Fehler"],
      ["warning", "Warnung", "Warnungen"],
      ["hint", "Hinweis", "Hinweise"],
    ];
    const total = groups.filter(([key]) => countsBySeverity[key]).map(
      ([key, one, many]) => countsBySeverity[key] + " " + (countsBySeverity[key] === 1 ? one : many),
    ).join(", ");
    const message = total || "Bei diesen Prüfungen sind keine Probleme aufgefallen.";
    if (counts.textContent !== message) counts.textContent = message;
    if (focusedKey) (entries.get(focusedKey) ?? summary).focus();
  }
  function refresh() {
    clearTimeout(timer);
    if (panel.open) timer = setTimeout(render, 100);
  }
  panel.addEventListener("toggle", refresh);
  return refresh;
}
