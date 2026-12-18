import { canAdjustFlow } from "./dossier-model.mjs";

export function focusFlow(id) {
  const check = document.getElementById(id + "-keepTogether");
  if (!check) return false;
  check.closest("details").open = true;
  check.focus();
  return true;
}

export function flowFields(target, block, { current, patch }) {
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  if (block.type === "pageBreak") {
    const select = el("select");
    select.id = block.id + "-break-mode";
    select.setAttribute("aria-label", "Art des Seitenumbruchs");
    select.className = "page-break-mode";
    select.append(
      new Option("Weicher Umbruch", "soft"),
      new Option("Erzwungener Umbruch", "hard"),
    );
    select.value = block.mode;
    select.options[0].title = "Keine zusätzliche Leerseite";
    select.options[1].title = "Kann eine Leerseite erzeugen";
    select.addEventListener("change", () => {
      if (!patch({ mode: select.value })) select.value = current().mode;
    });
    target.append(select);
    return;
  }
  if (!canAdjustFlow(block.type)) return;
  const settings = el("fieldset");
  settings.className = "block-flow";
  const disclosure = el("details");
  disclosure.className = "flow-options";
  const summary = el("summary", "Seitenfluss");
  const selected = el("span");
  summary.append(selected);
  settings.setAttribute("aria-label", "Seitenfluss");
  const refresh = () => {
    const count = settings.querySelectorAll("input:checked").length;
    selected.textContent = count ? " · " + count + " aktiv" : "";
  };
  for (const [key, caption] of [
    ["keepTogether", "Abschnitt auf einer Seite halten, wenn er passt"],
    ["keepWithNext", "Beim nächsten Abschnitt halten"],
  ]) {
    const input = el("input");
    input.id = block.id + "-" + key;
    input.type = "checkbox";
    input.checked = block.flow[key];
    const label = el("label");
    label.htmlFor = input.id;
    label.append(input, " ", caption);
    input.addEventListener("change", () => {
      if (!patch({ flow: { ...current().flow, [key]: input.checked } }))
        input.checked = current().flow[key];
      refresh();
    });
    settings.append(label);
  }
  refresh();
  disclosure.append(summary, settings);
  target.append(disclosure);
}
