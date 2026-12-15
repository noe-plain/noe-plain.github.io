import {
  budgetLimit,
  budgetSummary,
  formatCHF,
  parseBudgetPaste,
  parseCHF,
} from "./dossier-budget.mjs";

const groups = [
  ["income", "Einnahmen"],
  ["expenses", "Ausgaben"],
];

export function budgetFields(target, block, { current, patch, error }) {
  const el = (tag, content) => {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const action = (caption, fn, label = caption) => {
    const node = el("button", caption);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.addEventListener("click", fn);
    return node;
  };
  const group = el("div");
  group.className = "budget-fields";
  const summary = el("dl");
  summary.className = "budget-summary";
  summary.setAttribute("aria-live", "polite");
  const warning = el(
    "p",
    "Unvollständige Positionen zählen noch nicht. Ergänze sie vor dem PDF-Export.",
  );
  warning.className = "hint";
  function refresh() {
    const value = budgetSummary(current().finance);
    summary.replaceChildren();
    for (const [key, label] of [
      ["income", "Total Einnahmen"],
      ["expenses", "Total Ausgaben"],
      ["needed", "Finanzierungsbedarf"],
    ])
      summary.append(el("dt", label), el("dd", formatCHF(value[key])));
    warning.hidden = !value.incomplete;
  }
  function apply(changes, focus = false) {
    const updated = patch(
      { finance: { ...current().finance, ...changes } },
      focus,
    );
    if (updated && !focus) refresh();
    return updated;
  }
  function field(id, name, value, commit, money = false) {
    const label = el("label", name),
      input = el("input");
    label.htmlFor = input.id = id;
    input.value = input.dataset.savedValue = value;
    input.maxLength = money ? 25 : 250;
    if (money) input.inputMode = "decimal";
    input.addEventListener("change", () => {
      const previous = value;
      try {
        const next = money ? parseCHF(input.value) : input.value;
        if (commit(next)) {
          value = money ? formatCHF(next, false) : next;
          input.value = input.dataset.savedValue = value;
        } else input.value = previous;
      } catch (err) {
        input.value = previous;
        error(err.message + " Der bisherige Wert bleibt erhalten.");
      }
    });
    const container = el("div");
    container.append(label, input);
    return container;
  }
  for (const [key, name] of groups) {
    const set = el("fieldset"),
      local = block.id + "-" + key;
    set.append(el("legend", name));
    const rows = block.finance[key];
    rows.forEach((row, i) => {
      const line = el("div");
      line.className = "budget-line";
      const edit = (changes) =>
        apply({
          [key]: current().finance[key].map((item, j) =>
            i === j ? { ...item, ...changes } : item,
          ),
        });
      line.append(
        field(
          local + "-pos-" + i,
          "Position " + (i + 1) + " – " + name,
          row.label,
          (label) => edit({ label }),
        ),
        field(
          local + "-amount-" + i,
          "Betrag CHF " + (i + 1) + " – " + name,
          formatCHF(row.cents, false),
          (cents) => edit({ cents }),
          true,
        ),
        action(
          "Entfernen",
          () =>
            apply(
              { [key]: current().finance[key].filter((_, j) => i !== j) },
              local + "-add",
            ),
          "Position " + (i + 1) + " – " + name + " entfernen",
        ),
      );
      set.append(line);
    });
    const add = action("Position hinzufügen", () => {
      const list = current().finance[key];
      apply(
        { [key]: [...list, { label: "", cents: null }] },
        local + "-pos-" + list.length,
      );
    });
    add.id = local + "-add";
    add.disabled = rows.length >= budgetLimit;
    const paste = el("details");
    const headline = el("summary", "Aus Excel einfügen");
    const label = el("label", "Position und Betrag aus zwei Spalten – " + name);
    const entry = el("textarea");
    label.htmlFor = entry.id = local + "-paste";
    entry.rows = 3;
    entry.maxLength = 150000;
    entry.placeholder = "Zwei kopierte Spalten hier einfügen";
    const submit = action("Positionen übernehmen", () => {
      try {
        const imported = parseBudgetPaste(entry.value);
        const list = current().finance[key];
        apply({ [key]: [...list, ...imported] }, local + "-pos-" + list.length);
      } catch (err) {
        error(err.message + " Es wurde nichts übernommen.");
      }
    });
    paste.append(headline, label, entry, submit);
    set.append(add, paste);
    group.append(set);
  }
  group.append(
    field(
      block.id + "-requested",
      "Beantragter Förderbetrag (CHF)",
      formatCHF(block.finance.requested, false),
      (requested) => apply({ requested }),
      true,
    ),
    summary,
    warning,
  );
  refresh();
  target.append(group);
}
