import { preflight } from "./dossier-preflight.mjs";

const names = { error: "Fehler", warning: "Warnung", hint: "Hinweis" };

export function bindPreflight({ panel, summary, list, counts, layoutStatus, current, hasAsset, locate, layout = () => null, draftIssues = () => [] }) {
  let timer;
  const badge = summary.querySelector("[data-preflight-badge]");
  function render() {
    const model = current();
    if (!model) {
      if (badge) badge.hidden = true;
      return;
    }
    const measured = layout();
    const issues = preflight(model, hasAsset, measured, [...draftIssues()]);
    const countsBySeverity = { error: 0, warning: 0, hint: 0 };
    for (const { severity } of issues) countsBySeverity[severity]++;
    if (badge) {
      const { error, warning } = countsBySeverity;
      const text = [
        error ? error + " Fehler" : "",
        warning ? warning + (warning === 1 ? " Warnung" : " Warnungen") : "",
      ].filter(Boolean).join(" – ");
      badge.hidden = !text;
      if (badge.textContent !== text) badge.textContent = text;
      badge.dataset.level = error ? "error" : "warning";
    }
    if (!panel.open) return;
    layoutStatus.textContent = measured === null
      ? "Bildauflösung und Seitenfluss werden mit der nächsten gültigen PDF-Vorschau geprüft."
      : "Bildauflösung und Seitenfluss sind anhand der aktuellen PDF-Vorschau geprüft.";
    const focusedKey = list.contains(document.activeElement)
      ? document.activeElement.dataset.issue
      : undefined;
    const entries = new Map();
    list.replaceChildren(...issues.map((issue) => {
      const li = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = names[issue.severity];
      label.className = "preflight-level";
      label.dataset.level = issue.severity;
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = issue.message;
      action.dataset.issue = (issue.blockId ?? "") + ":" + issue.code + (issue.fieldId ? ":" + issue.fieldId : "");
      action.addEventListener("click", () => locate(issue.blockId, issue.code, issue.fieldId));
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
    timer = setTimeout(render, 100);
  }
  panel.addEventListener("toggle", refresh);
  return refresh;
}
