import { applyTextEdits, findText } from "./dossier-find.mjs";

export function bindFind({ current, names, fields, commit, pendingField }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("find-dialog"), source = $("find-query"), replacement = $("find-replacement"),
    scope = $("find-scope"), exact = $("find-case"), results = $("find-results"),
    count = $("find-count"), summary = $("find-summary"), all = $("find-all"),
    error = $("find-error");
  let currentResult, timer, jump;

  function makeButton(label, run) {
    const button = document.createElement("button");
    button.textContent = label;
    button.type = "button";
    button.addEventListener("click", run);
    return button;
  }
  function refresh() {
    clearTimeout(timer);
    error.textContent = "";
    currentResult = findText(current(), { query: source.value, exact: exact.checked, scope: scope.value }, { names, fields });
    const { hits, limited } = currentResult;
    const protectedCount = hits.filter((hit) => !hit.replaceable).length;
    const size = (limited ? "Über " : "") + hits.length;
    const shown = hits.slice(0, 25);
    results.replaceChildren();
    summary.hidden = !shown.length;
    summary.textContent = "Erste " + shown.length + " Treffer";
    count.textContent = source.value
      ? size + " Treffer." +
        (protectedCount ? " " + protectedCount + " über Formatgrenzen oder Umbrüche bleiben beim Ersetzen unverändert." : "") +
        (limited ? " Bitte schränke die Suche weiter ein." : "")
      : "Gib einen Suchtext ein.";
    all.disabled = limited || hits.length === protectedCount;
    for (const hit of shown) {
      const row = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = hit.field.label;
      const preview = document.createElement("p"), mark = document.createElement("mark");
      mark.textContent = hit.old;
      preview.append(hit.before, mark, hit.after);
      const actions = document.createElement("div");
      actions.className = "actions";
      actions.append(makeButton("Zum Text", () => {
        jump = hit;
        dialog.close();
      }));
      if (hit.replaceable)
        actions.append(makeButton("Ersetzen", () => apply([hit])));
      row.append(label, preview, actions);
      results.append(row);
    }
  }
  function apply(hits) {
    $("find-confirm").hidden = true;
    try {
      if (pendingField()) throw new Error("Eine Eingabe ist noch ungültig. Korrigiere sie zuerst im Dossier.");
      const { model, count: edits } = applyTextEdits(current(), hits, replacement.value);
      if (edits) commit(model);
      refresh();
      if (edits)
        count.textContent = edits + (edits === 1 ? " Stelle ersetzt. " : " Stellen ersetzt. ") + count.textContent;
      else count.textContent = "Nichts geändert. " + count.textContent;
      source.focus();
    } catch (err) {
      error.textContent = err.message;
    }
  }
  function queue() {
    clearTimeout(timer);
    all.disabled = true;
    results.inert = true;
    timer = setTimeout(() => {
      results.inert = false;
      refresh();
    }, 130);
  }
  $("find-open").addEventListener("click", () => {
    const project = current();
    if (!project) return;
    scope.replaceChildren(new Option("Ganzes Dossier", ""), ...project.blocks.map((block, i) =>
      new Option((i + 1) + ". " + names[block.type] + (block.title ? " – " + block.title.slice(0, 55) : ""), block.id)));
    replacement.value = "";
    $("find-confirm").hidden = true;
    results.inert = false;
    jump = null;
    dialog.showModal();
    refresh();
    source.select();
  });
  for (const input of [source, scope, exact]) {
    input.addEventListener(input === source ? "input" : "change", () => {
      $("find-confirm").hidden = true;
      queue();
    });
  }
  replacement.addEventListener("input", () => { $("find-confirm").hidden = true; });
  all.addEventListener("click", () => {
    $("find-confirm").hidden = false;
    const n = currentResult.hits.filter((hit) => hit.replaceable && hit.old !== replacement.value).length;
    $("find-confirm-text").textContent = n
      ? n + (n === 1 ? " Stelle" : " Stellen") + (replacement.value ? " ersetzen?" : " ohne Ersatz entfernen?")
      : "Es gibt nichts zu ändern.";
    $("find-yes").disabled = !n;
    (n ? $("find-yes") : $("find-no")).focus();
  });
  $("find-yes").addEventListener("click", () => {
    $("find-confirm").hidden = true;
    if (!currentResult.limited) apply(currentResult.hits);
  });
  $("find-no").addEventListener("click", () => {
    $("find-confirm").hidden = true;
    all.focus();
  });
  $("find-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    if (!jump) return;
    const field = $(jump.field.id);
    if (field) {
      field.focus();
      field.setSelectionRange?.(jump.start, jump.end);
    }
    jump = null;
  });
}
