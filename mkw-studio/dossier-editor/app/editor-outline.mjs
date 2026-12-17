import { runText } from "./dossier-rich.mjs";

export function outlineBlockTitle(block, typeName = "") {
  for (const value of [block.title, block.name, runText(block.runs ?? [])]) {
    const heading = value?.trim().split("\n", 1)[0]?.trim();
    if (heading) return [...heading].slice(0, 90).join("");
  }
  return typeName;
}

export function bindOutline({
  list, blocks, names, pageFor = () => null, jump, onActiveChange = () => {},
}) {
  let active = null, documentId, current = new Map();
  const rows = new Map();

  function mark(id, notify = true) {
    if (active === id) return;
    rows.get(active)?.edit.removeAttribute("aria-current");
    rows.get(active)?.edit.removeAttribute("data-active");
    active = id;
    rows.get(active)?.edit.setAttribute("aria-current", "location");
    rows.get(active)?.edit.setAttribute("data-active", "");
    if (notify) onActiveChange(active);
  }

  function focusBlock(id) {
    if (!current.has(id)) return false;
    const card = blocks.ownerDocument.getElementById("block-" + id);
    if (card?.parentElement !== blocks) return false;
    const body = card.querySelector(".fields");
    const usable = node => node && !node.matches(":disabled") &&
      !node.closest("[hidden],[inert],details:not([open])") && node.getClientRects().length;
    const upload = current.get(id).type === "image" && blocks.ownerDocument.getElementById(id + "-picture-file");
    const first = usable(upload) ? upload : body && Array.from(body.querySelectorAll([
      "input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio])",
      "textarea", "[contenteditable=true]", "select", "input[type=file]", "button",
    ].join(","))).find(usable);
    mark(id);
    card.scrollIntoView({ block: "nearest" });
    (first || card).focus({ preventScroll: true });
    return true;
  }

  function markCard({ target }) {
    const card = target.closest?.("[data-block-id]");
    if (card?.parentElement === blocks && current.has(card.dataset.blockId))
      mark(card.dataset.blockId);
  }
  blocks.addEventListener("focusin", markCard);
  blocks.addEventListener("click", markCard);

  function updatePage(row, block) {
    const number = block.type === "pageBreak" ? null : pageFor(block.id);
    const valid = Number.isSafeInteger(number) && number > 0 && Boolean(jump);
    row.preview.hidden = !valid;
    if (!valid) return;
    row.preview.textContent = "S. " + number;
    row.preview.setAttribute("aria-label", row.title.textContent + " im PDF auf Seite " + number + " zeigen");
  }

  function refreshPages() {
    for (const [id, row] of rows) updatePage(row, current.get(id));
  }

  function makeRow(id) {
    const row = list.ownerDocument.createElement("li"),
      edit = list.ownerDocument.createElement("button"),
      title = list.ownerDocument.createElement("span"),
      type = list.ownerDocument.createElement("small"),
      preview = list.ownerDocument.createElement("button");
    row.className = "outline-item";
    row.dataset.outlineId = id;
    edit.type = preview.type = "button";
    edit.className = "outline-edit";
    preview.className = "outline-preview";
    title.className = "outline-title";
    type.className = "outline-type";
    edit.append(title, type);
    row.append(edit, preview);
    edit.addEventListener("click", () => focusBlock(id));
    preview.addEventListener("click", () => {
      if (preview.hidden) return;
      mark(id);
      jump(id);
    });
    return { row, edit, title, type, preview };
  }

  function render(items, nextDocumentId = null) {
    const changedDocument = nextDocumentId !== documentId;
    documentId = nextDocumentId;
    current = new Map(items.map(block => [block.id, block]));
    if (changedDocument || !current.has(active)) mark(null, false);
    for (const [id, row] of rows) if (!current.has(id)) {
      row.row.remove();
      rows.delete(id);
    }

    // Preserve existing controls and their focus when only text or PDF pages change.
    let at = list.firstElementChild;
    for (const block of items) {
      const row = rows.get(block.id) ?? makeRow(block.id);
      rows.set(block.id, row);
      const type = names[block.type] ?? block.type;
      row.title.textContent = outlineBlockTitle(block, type);
      row.type.textContent = type;
      row.type.hidden = row.title.textContent === type;
      row.edit.toggleAttribute("data-active", active === block.id);
      if (row.row !== at) list.insertBefore(row.row, at);
      at = row.row.nextElementSibling;
    }
    refreshPages();
    onActiveChange(active);
  }
  return { render, activeId: () => active, focusBlock, refreshPages };
}
