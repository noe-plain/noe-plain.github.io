import { canAdjustFlow } from "./dossier-model.mjs";

export function flowFields(target, block, { current, patch }) {
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  if (block.type === "pageBreak") {
    const label = el("label", "Art des Seitenumbruchs");
    const select = el("select");
    label.htmlFor = select.id = block.id + "-break-mode";
    const help = el("p");
    help.id = block.id + "-break-help";
    help.className = "hint";
    select.setAttribute("aria-describedby", help.id);
    select.append(
      new Option("Weich – keine zusätzliche Leerseite", "soft"),
      new Option("Erzwungen – Leerseite möglich", "hard"),
    );
    select.value = block.mode;
    const explain = () => {
      help.textContent = select.value === "hard"
        ? "Beginnt immer eine neue Seite. Zwei erzwungene Umbrüche hintereinander lassen eine Seite ohne Inhalt."
        : "Beginnt den nächsten Inhalt auf einer neuen Seite, ausser er steht dort bereits am Anfang.";
    };
    select.addEventListener("change", () => {
      if (!patch({ mode: select.value })) select.value = current().mode;
      explain();
    });
    explain();
    target.append(label, select, help);
    return;
  }
  if (!canAdjustFlow(block.type)) return;
  const settings = el("details");
  settings.className = "block-flow";
  settings.append(el("summary", "Seitenfluss"));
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
    });
    settings.append(label);
  }
  target.append(settings);
}
