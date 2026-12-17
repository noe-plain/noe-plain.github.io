import { tableTextCell } from "./editor-table-cell.mjs";
import { budgetFields } from "./editor-budget.mjs";
import { richField } from "./editor-rich.mjs";
import { contactOffice } from "./dossier-model.mjs";

export function structuredFields(target, block, { current, patch, error, wordProtection, setDraftIssue, getDraftIssue, rememberContact }) {
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(text, handler, label = text) {
    const node = el("button", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.addEventListener("click", handler);
    return node;
  }
  function update(transform, redraw = true) {
    return patch(transform(current()), redraw);
  }
  function field(label, value, max, save, id, multiline = false) {
    const group = el("div"),
      tag = el("label", label),
      input = el(multiline ? "textarea" : "input");
    tag.htmlFor = input.id = id;
    input.maxLength = max;
    input.value = input.dataset.savedValue = value;
    const editor = multiline ? tableTextCell(input) : null;
    input.addEventListener("change", () => {
      if (save(input.value)) input.dataset.savedValue = input.value;
      else input.value = input.dataset.savedValue;
      editor?.sync();
    });
    group.append(tag, editor?.wrapper ?? input);
    return group;
  }
  if (block.runs) {
    const field = richField({
      label: block.type === "contact" ? "Kontaktperson" : "Text",
      id: block.id + "-runs",
      runs: block.runs,
      wordProtection,
      onCommit: (runs) => patch({ runs }, false),
      onError: error,
    });
    if (block.type === "contact") {
      const address = el("address");
      for (const line of contactOffice.lines) address.append(el("div", line));
      const site = el("a", contactOffice.site);
      site.href = contactOffice.href;
      address.append(site);
      const person = el("div"), columns = el("div", undefined, "contact-columns");
      const save = button("Als Vorgabe speichern", () => rememberContact(current().runs));
      save.className = "contact-default";
      person.append(field, save);
      columns.append(address, person);
      target.append(columns);
    } else target.append(field);
  }
  if (block.level !== undefined) {
    const label = el("label", "Ebene der Überschrift"),
      choice = el("select");
    label.htmlFor = choice.id = block.id + "-level";
    for (const [value, name] of [
      [1, "Kapitel"],
      [2, "Abschnitt"],
      [3, "Unterabschnitt"],
    ]) {
      const option = el("option", name);
      option.value = value;
      choice.append(option);
    }
    choice.value = block.level;
    choice.addEventListener("change", () =>
      patch({ level: Number(choice.value) }, false),
    );
    target.append(label, choice);
  }
  if (block.items) {
    const items = el(
      block.type === "numbers" ? "ol" : "ul",
      undefined,
      "editor-list",
    );
    block.items.forEach((runs, i) => {
      const row = el("li");
      row.append(
        richField({
          id: block.id + "-list-" + i,
          label: "Eintrag " + (i + 1),
          runs,
          onCommit: (value) =>
            update(
              ({ items }) => ({
                items: items.map((old, j) => (i === j ? value : old)),
              }),
              false,
            ),
          onError: error,
        }),
        button(
          "Entfernen",
          () =>
            update(({ items }) => ({
              items: items.filter((_, j) => i !== j),
            })),
          "Eintrag " + (i + 1) + " entfernen",
        ),
      );
      items.append(row);
    });
    if (block.items.length) target.append(items);
    const add = button("Eintrag hinzufügen", () =>
      update(
        ({ items }) => ({ items: [...items, []] }),
        block.id + "-list-" + block.items.length,
      ),
    );
    add.disabled = block.items.length >= 500;
    target.append(add);
  }
  if (block.finance) budgetFields(target, block, { current, patch, error, setDraftIssue, getDraftIssue });
  if (block.columns) {
    const wrapper = el("div", undefined, "editor-table");
    wrapper.setAttribute("role", "region");
    wrapper.setAttribute(
      "aria-label",
      block.type === "budget" ? "Budgettabelle" : "Tabelle",
    );
    wrapper.tabIndex = 0;
    const compactField = (...args) => {
      const group = field(...args.slice(0, 5), true);
      group.firstElementChild.className = "visually-hidden";
      if (args[5]) group.querySelector("textarea").placeholder = args[5];
      return group;
    };
    const remove = (handler, label) => {
      const action = button("×", handler, label);
      action.title = label;
      action.className = "table-remove";
      return action;
    };
    const table = el("table"),
      head = table.createTHead().insertRow();
    block.columns.forEach((title, i) => {
      const cell = el("th");
      cell.scope = "col";
      cell.append(
        compactField(
          "Spalte " + (i + 1),
          title,
          6000,
          (value) =>
            update(
              ({ columns }) => ({
                columns: columns.map((old, j) => (i === j ? value : old)),
              }),
              false,
            ),
          block.id + "-col-" + i,
          "Spalte " + (i + 1),
        ),
      );
      if (block.type !== "budget" && block.columns.length > 1) {
        cell.append(
          remove(
            () =>
              update(({ columns, rows }) => ({
                columns: columns.filter((_, j) => j !== i),
                rows: rows.map((row) => row.filter((_, j) => j !== i)),
              })),
            "Spalte " + (i + 1) + " entfernen",
          ),
        );
      }
      cell.className = "table-column";
      head.append(cell);
    });
    const actions = el("div", undefined, "table-actions");
    if (block.type !== "budget" && block.columns.length < 12) {
      actions.append(
        button("+ Spalte", () =>
          update(
            ({ columns, rows }) => ({
              columns: [...columns, ""],
              rows: rows.map((row) => [...row, ""]),
            }),
            block.id + "-col-" + block.columns.length,
          ), "Spalte hinzufügen",
        ),
      );
    }
    if (block.type === "table") {
      const show = el("input");
      show.type = "checkbox";
      show.checked = block.showHeader;
      const label = el("label", undefined, "table-header-toggle");
      label.append(show, " Kopfzeile im PDF");
      show.addEventListener("change", () => {
        if (!update(() => ({ showHeader: show.checked }), false))
          show.checked = current().showHeader;
      });
      actions.append(label);
    }
    const rowActions = el("th", undefined, "table-row-action");
    rowActions.scope = "col";
    rowActions.append(el("span", "Zeilenaktionen", "visually-hidden"));
    head.append(rowActions);
    const body = table.createTBody();
    block.rows.forEach((row, i) => {
      const tr = body.insertRow();
      row.forEach((value, j) => {
        tr.insertCell().append(
          compactField(
            "Zeile " + (i + 1) + ", Spalte " + (j + 1),
            value,
            6000,
            (next) =>
              update(
                ({ rows }) => ({
                  rows: rows.map((old, a) =>
                    a === i ? old.map((v, b) => (b === j ? next : v)) : old,
                  ),
                }),
                false,
              ),
            block.id + "-row-" + i + "-" + j,
          ),
        );
      });
      const control = tr.insertCell();
      control.className = "table-row-action";
      control.append(
        remove(
          () =>
            update(({ rows }) => ({
              rows: rows.filter((_, j) => i !== j),
            })),
          "Zeile " + (i + 1) + " entfernen",
        ),
      );
    });
    wrapper.append(table);
    const add = button("+ Zeile", () =>
      update(
        ({ columns, rows }) => ({ rows: [...rows, columns.map(() => "")] }),
        block.id + "-row-" + block.rows.length + "-0",
      ), "Zeile hinzufügen",
    );
    add.disabled = block.rows.length >= 2000;
    actions.prepend(add);
    target.append(wrapper, actions);
  }
}
