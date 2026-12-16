// Keep placement geometry and drag events outside the document model.
export function moveIndex(length, source, slot) {
  if (!Number.isInteger(source) || !Number.isInteger(slot) ||
      source < 0 || source >= length || slot < 0 || slot > length) return null;
  const index = slot - Number(slot > source);
  return index === source ? null : index;
}

export const toolGroups = [
  ["Text & Struktur", ["paragraph", "heading", "bullets", "numbers", "quote", "pageBreak"]],
  ["Bild & Daten", ["image", "imageText", "table", "budget"]],
  ["Dossier-Bausteine", ["cover", "summary", "project", "portrait", "request", "contact", "partners"]],
];

const paths = {
  text: '<path d="M4 6h16M4 10h16M4 14h12M4 18h10"/>',
  title: '<path d="M4 6h16M12 6v13m-3 0h6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  numbers: '<path d="M9 6h11M9 12h11M9 18h11M4 5v3M3 12h2l-2 3h2M3 18h2v3H3"/>',
  quote: '<path d="M4 8h6v5H5l-1 3m10-8h6v5h-5l-1 3"/>',
  break: '<path d="M4 4h16M4 20h16M4 12h3m4 0h2m4 0h3"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1"/><path d="m4 17 5-4 3 2 4-5 4 5"/>',
  imageText: '<rect x="3" y="5" width="8" height="14" rx="1"/><path d="m4 16 3-4 3 4m4-9h7m-7 5h7m-7 5h5"/>',
  table: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 14h18M9 10v9m6-9v9"/>',
  budget: '<path d="M4 20h16M7 16v-4m5 4V8m5 8V4"/>',
  cover: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h5"/>',
  portrait: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 5 0 0 1 14 0v2"/>',
  contact: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m4 7 8 6 8-6"/>',
  partners: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 20v-2a5 4 0 0 1 10 0v2m2-6a5 4 0 0 1 6 4v2"/>',
  grip: '<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3"/>',
  undo: '<path d="m9 5-5 5 5 5M4 10h10a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3"/>',
  find: '<circle cx="10" cy="10" r="5"/><path d="m14 14 5 5"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m8 2v4m-6 2v4" stroke-width="3"/>',
  preview: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  paste: '<path d="M9 5H6v15h12V5h-3M9 5V3h6v2zM9 11h6m-6 4h6"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m2 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  duplicate: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1"/>',
  remove: '<path d="M4 7h16m-13 0 1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5"/>',
};
const aliases = { paragraph: "text", heading: "title", bullets: "list", pageBreak: "break" };
export function arrangeIcon(type) {
  // Only constant paths from this module enter HTML, never project data.
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24", width: "20", height: "20", fill: "none",
    stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round",
    "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false",
  })) svg.setAttribute(key, value);
  svg.innerHTML = paths[aliases[type] ?? type] ?? paths.text;
  return svg;
}

export function bindArrange({ tools, list, names, add, move, identity }) {
  let drag = null, marker = null;
  function clear() {
    marker?.removeAttribute("data-drop-edge");
    marker = null;
    list.removeAttribute("data-drop-end");
    list.removeAttribute("data-arranging");
    drag?.owner.removeAttribute("data-dragging");
    drag = null;
  }
  function start(event, owner, operation) {
    if (!event.dataTransfer || !identity()) return;
    clear();
    drag = { owner, operation, context: identity() };
    event.dataTransfer.effectAllowed = operation.type ? "copy" : "move";
    // Safari and Firefox require drag data. The actual payload is scoped
    // to this editor and kept in memory; external text is never interpreted.
    event.dataTransfer.setData("text/plain", "Dossier-Editor");
    owner.setAttribute("data-dragging", "");
    list.setAttribute("data-arranging", "");
  }
  for (const [label, types] of toolGroups) {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = label;
    const rows = document.createElement("div");
    rows.className = "tool-rows";
    for (const type of types) {
      const tool = document.createElement("button");
      tool.type = "button";
      tool.draggable = true;
      tool.dataset.blockTool = type;
      tool.append(arrangeIcon(type), document.createTextNode(names[type]));
      tool.addEventListener("click", () => add(type));
      tool.addEventListener("dragstart", (event) => start(event, tool, { type }));
      rows.append(tool);
    }
    section.append(heading, rows);
    tools.append(section);
  }
  list.addEventListener("dragstart", (event) => {
    const handle = event.target.closest?.("[data-block-grip]");
    if (!handle) return;
    const card = handle.closest("[data-block-id]");
    start(event, card, { id: card.dataset.blockId });
    event.dataTransfer?.setDragImage(card, 24, 20);
  });
  function target(event) {
    const card = event.target.closest?.("[data-block-id]");
    if (!card || card.parentElement !== list) {
      let low = 0, high = list.children.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (list.children[middle].getBoundingClientRect().bottom < event.clientY)
          low = middle + 1;
        else high = middle;
      }
      const next = list.children[low];
      return next
        ? { card: next, edge: "before", slot: low }
        : { card: list.lastElementChild, edge: "after", slot: low };
    }
    const rect = card.getBoundingClientRect();
    const after = event.clientY >= rect.top + rect.height / 2;
    return { card, edge: after ? "after" : "before",
      slot: Number(card.dataset.blockIndex) + Number(after) };
  }
  list.addEventListener("dragover", (event) => {
    if (!drag || drag.context !== identity()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.operation.type ? "copy" : "move";
    const { card, edge } = target(event);
    if (card !== marker) marker?.removeAttribute("data-drop-edge");
    marker = card;
    if (card) card.dataset.dropEdge = edge;
    else list.setAttribute("data-drop-end", "");
  });
  list.addEventListener("dragleave", (event) => {
    if (list.contains(event.relatedTarget)) return;
    marker?.removeAttribute("data-drop-edge");
    marker = null;
    list.removeAttribute("data-drop-end");
  });
  list.addEventListener("drop", (event) => {
    if (!drag || drag.context !== identity()) return;
    event.preventDefault();
    const { slot } = target(event), { operation } = drag;
    clear();
    if (operation.type) add(operation.type, slot);
    else move(operation.id, slot);
  });
  document.addEventListener("dragend", clear);
  return clear;
}
