import { tableTextCell } from "./editor-table-cell.mjs";
import {
  budgetHeaders,
  budgetHeaderLimit,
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

export function budgetFields(target, block, {
  current, patch, error,
  setDraftIssue = () => {},
  getDraftIssue = () => undefined,
}) {
  const el = (tag, content) => {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const action = (caption, fn, label = caption) => {
    const node = el("button", caption);
    node.type = "button";
    node.setAttribute("aria-label", label);
    if (caption !== label) node.title = label;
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
  function apply(changes, focus = false, discardFieldId) {
    if (focus) {
      const pending = [...group.querySelectorAll("[data-invalid-draft]")]
        .find((input) => input.id !== discardFieldId);
      if (pending) {
        pending.focus();
        return false;
      }
    }
    const removedDraft = discardFieldId && getDraftIssue(discardFieldId);
    if (removedDraft) setDraftIssue(discardFieldId, null);
    const updated = patch(
      { finance: { ...current().finance, ...changes } },
      focus,
    );
    if (updated && !focus) refresh();
    if (!updated && removedDraft) setDraftIssue(discardFieldId, removedDraft);
    return updated;
  }
  function field(id, name, value, commit, money = false, inTable = false) {
    const label = el("label", name),
      input = el(!money && inTable ? "textarea" : "input");
    label.htmlFor = input.id = id;
    if (inTable) label.className = "visually-hidden";
    input.value = input.dataset.savedValue = value;
    input.maxLength = money ? 25 : 250;
    if (money) input.inputMode = "decimal";
    const container = el("div");
    const editor = !money && inTable ? tableTextCell(input) : null;
    container.append(label, editor?.wrapper ?? input);
    const inline = money ? el("small") : null;
    function writeIssue(issue) {
      if (!inline) return;
      const invalid = Boolean(issue);
      inline.hidden = !invalid;
      inline.textContent = issue?.hint ?? "";
      input.toggleAttribute("data-invalid-draft", invalid);
      if (invalid) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (inline) {
      inline.id = id + "-error";
      inline.className = "budget-field-error";
      inline.setAttribute("aria-live", "polite");
      input.setAttribute("aria-describedby", inline.id);
      container.append(inline);
      const existing = getDraftIssue(id);
      if (existing) input.value = existing.draftValue;
      writeIssue(existing);
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !input.hasAttribute("data-invalid-draft")) return;
        event.stopPropagation();
        input.value = value;
        writeIssue(null);
        setDraftIssue(id, null);
      });
    }
    function syncInvalid(error) {
      const issue = {
        severity: "error",
        code: "invalid-budget-amount",
        message: name + ": Ungültiger Betrag.",
        hint: error.message,
        blockId: block.id,
        fieldId: id,
        draftValue: input.value,
      };
      writeIssue(issue);
      setDraftIssue(id, issue);
    }
    input.addEventListener("change", () => {
      if (money) {
        let next;
        try {
          next = parseCHF(input.value);
        } catch (error) {
          syncInvalid(error);
          return;
        }
        if (!commit(next)) return;
        value = formatCHF(next, false);
        writeIssue(null);
        setDraftIssue(id, null);
        input.value = input.dataset.savedValue = value;
      } else if (commit(input.value)) {
        value = input.dataset.savedValue = input.value;
      } else input.value = value;
      editor?.sync();
    });
    return container;
  }
  const headerEditors = [[], []];
  for (const [key, name] of groups) {
    const set = el("fieldset"),
      local = block.id + "-" + key;
    set.append(el("legend", name));
    const scroll = el("div");
    scroll.className = "editor-table budget-table";
    const table = el("table");
    table.setAttribute("aria-label", name);
    const head = table.createTHead().insertRow();
    budgetHeaders(block.finance).forEach((value, column) => {
      const cell = el("th"), input = el("textarea");
      cell.scope = "col";
      input.id = local + "-header-" + column;
      input.className = "budget-heading-input";
      input.setAttribute("aria-label", (column === 0 ? "Erster" : "Zweiter") + " Budget-Spaltentitel – " + name);
      input.maxLength = budgetHeaderLimit;
      input.value = input.dataset.savedValue = value;
      const editor = tableTextCell(input);
      headerEditors[column].push({ input, sync: editor.sync });
      input.addEventListener("change", () => {
        const headers = budgetHeaders(current().finance);
        headers[column] = input.value;
        if (apply({ headers })) {
          const next = budgetHeaders(current().finance)[column];
          for (const {input: peer, sync} of headerEditors[column]) {
            peer.value = peer.dataset.savedValue = next;
            sync();
          }
        } else { input.value = input.dataset.savedValue; editor.sync(); }
      });
      cell.append(editor.wrapper);
      head.append(cell);
    });
    const controls = el("th");
    controls.scope = "col";
    controls.setAttribute("aria-label", "Aktionen");
    head.append(controls);
    const body = table.createTBody();
    const rows = block.finance[key];
    rows.forEach((row, i) => {
      const line = body.insertRow();
      const edit = (changes) =>
        apply({
          [key]: current().finance[key].map((item, j) =>
            i === j ? { ...item, ...changes } : item,
          ),
        });
      line.insertCell().append(
        field(
          local + "-pos-" + i,
          "Position " + (i + 1) + " – " + name,
          row.label,
          (label) => edit({ label }),
          false,
          true,
        ),
      );
      line.insertCell().append(
        field(
          local + "-amount-" + i,
          "Betrag CHF " + (i + 1) + " – " + name,
          formatCHF(row.cents, false),
          (cents) => edit({ cents }),
          true,
          true,
        ),
      );
      line.insertCell().append(
        action(
          "×",
          () =>
            apply(
              { [key]: current().finance[key].filter((_, j) => i !== j) },
              local + "-add",
              local + "-amount-" + i,
            ),
          "Position " + (i + 1) + " – " + name + " entfernen",
        ),
      );
    });
    scroll.append(table);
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
        const imported = parseBudgetPaste(entry.value, budgetHeaders(current().finance));
        const list = current().finance[key];
        apply({ [key]: [...list, ...imported] }, local + "-pos-" + list.length);
      } catch (err) {
        error(err.message + " Es wurde nichts übernommen.");
      }
    });
    paste.append(headline, label, entry, submit);
    set.append(scroll, add, paste);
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
