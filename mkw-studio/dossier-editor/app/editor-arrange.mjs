import { bodyStart } from "./dossier-model.mjs";
import { outlineBlockTitle } from "./editor-outline.mjs";

// Keep placement geometry and drag events outside the document model.
export function moveIndex(length, source, slot) {
  if (!Number.isInteger(source) || !Number.isInteger(slot) ||
      source < 0 || source >= length || slot < 0 || slot > length) return null;
  const index = slot - Number(slot > source);
  return index === source ? null : index;
}

export function elementSearchTerms(value) {
  return value.toLocaleLowerCase("de-CH").normalize("NFD")
    .replace(/\p{Mark}/gu, "").replace(/ß/g, "ss").trim().split(/\s+/).filter(Boolean);
}

export function insertionContext(blocks, activeId, explicit = null) {
  const start = bodyStart(blocks), end = blocks.length;
  if (explicit?.append) return { slot: end, append: true, block: null };
  if (explicit) {
    const after = blocks.findIndex(block => block.id === explicit.afterId);
    const before = blocks.findIndex(block => block.id === explicit.beforeId);
    const slot = Math.max(start, Math.min(end,
      after >= 0 ? after + 1 : before >= 0 ? before : explicit.slot));
    return { slot, append: false, block: slot ? blocks[slot - 1] : null };
  }
  const index = blocks.findIndex(block => block.id === activeId);
  return index < 0
    ? { slot: end, append: true, block: null }
    : { slot: Math.max(start, index + 1), append: false, block: blocks[index] };
}

export const toolGroups = [
  ["Text", ["paragraph", "heading", "quote", "project", "bullets", "numbers"]],
  ["Bilder", ["image", "imageText", "gallery", "portrait"]],
  ["Tabellen & Budget", ["table", "overview", "budget"]],
  ["Dossier", ["contents", "summary", "request", "contact", "partners", "pageBreak", "cover"]],
  ["Vorlagen für Textabschnitte", ["context", "motivation", "audience", "goals", "offer", "implementation", "sustainability", "responsibility"]],
];

const paths = {
  edit: '<path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>',
  up: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  down: '<path d="M12 4v16m-7-7 7 7 7-7"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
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
  pin: '<path d="m9 4 7 2-1 4 2 4-1 1-5-2-2 2-1-1 1-5-2-2zm3 10-3 7"/>',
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
const aliases = { gallery: "image", contents: "numbers", overview: "table", paragraph: "text", heading: "title", bullets: "list", pageBreak: "break" };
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

export function bindArrange({
  tools, list, names, add, move, identity, placement,
  picker, search, context, append, endTrigger,
  getContext = () => ({ blocks: [], activeId: null }),
}) {
  let drag = null, marker = null, frame = 0, suppressClick = null;
  let explicit = null, opener = null, selected = null;
  const groups = [];
  let category = "";
  function chooseCategory(label = "") {
    category = label;
    for (const button of document.querySelectorAll("[data-category]"))
      button.setAttribute("aria-pressed", String(picker.open && picker.closest("aside")?.getClientRects().length > 0 && button.dataset.category === category));
    filter();
  }
  const empty = document.createElement("p");
  empty.className = "tool-empty hint";
  empty.textContent = "Keine passenden Elemente.";
  empty.hidden = true;
  empty.setAttribute("role", "status");

  function filter() {
    const terms = elementSearchTerms(search?.value ?? "");
    let any = false;
    for (const { section, choices } of groups) {
      let visible = false;
      for (const { button, keywords } of choices) {
        button.hidden = (!terms.length && category && category !== section.dataset.group) ||
          !terms.every(term => keywords.includes(term));
        visible ||= !button.hidden;
      }
      section.hidden = !visible;
      any ||= visible;
    }
    empty.hidden = any;
  }

  function currentInsertion() {
    const { blocks = [], activeId } = getContext();
    if (explicit && explicit.documentId !== identity()) explicit = null;
    return insertionContext(blocks, activeId, explicit);
  }

  function refreshContext() {
    const { slot, append: atEnd, block } = currentInsertion();
    if (append) {
      const override = explicit?.append && opener === append;
      append.hidden = atEnd && !override;
      append.setAttribute("aria-pressed", String(Boolean(override)));
    }
    const control = explicit
      ? atEnd ? endTrigger : document.getElementById("insert-after-" + block?.id)
      : null;
    if (selected !== control) {
      selected?.setAttribute("aria-pressed", "false");
      control?.setAttribute("aria-pressed", "true");
      selected = control;
    }
    if (!context) return;
    const label = atEnd ? "Einfügen am Ende" : block
      ? "Einfügen nach «" + outlineBlockTitle(block, names[block.type] ?? block.type) + "»"
      : "Einfügen vor dem ersten Abschnitt";
    if (context.textContent !== label) context.textContent = label;
    context.dataset.insertionSlot = slot;
  }

  function openAt(slot, trigger = null) {
    const { blocks = [] } = getContext();
    if (!identity() || !Number.isInteger(slot)) return false;
    slot = Math.max(bodyStart(blocks), Math.min(blocks.length, slot));
    explicit = trigger === endTrigger
      ? { append: true, documentId: identity() }
      : { slot, beforeId: blocks[slot]?.id, afterId: blocks[slot - 1]?.id, documentId: identity() };
    opener = trigger;
    if (picker) { picker.open = true; chooseCategory(); }
    if (search) {
      search.value = "";
      filter();
      search.focus();
    } else {
      tools.querySelector("button:not([hidden])")?.focus();
    }
    refreshContext();
    return true;
  }

  search?.addEventListener("input", () => chooseCategory());
  picker?.addEventListener("toggle", () => {
    if (!picker.open) { explicit = opener = null; refreshContext(); }
    chooseCategory(picker.open ? category : "");
  });
  append?.addEventListener("click", () => {
    if (!identity()) return;
    explicit = explicit?.append && opener === append ? null : { append: true, documentId: identity() };
    opener = explicit ? append : null;
    refreshContext();
  });
  (picker ?? tools).addEventListener("keydown", event => {
    if (event.key === "Escape" && (explicit || search?.value)) {
      event.preventDefault();
      explicit = null;
      if (search) {
        search.value = "";
        filter();
      }
      refreshContext();
      if (opener?.isConnected) opener.focus();
      opener = null;
    } else if (event.key === "ArrowDown" && event.target === search) {
      const first = tools.querySelector("button:not([hidden])");
      if (!first) return;
      event.preventDefault();
      first.focus();
    } else if (event.key === "Enter" && event.target === search) {
      const hits = tools.querySelectorAll("button:not([hidden])");
      if (hits.length !== 1) return;
      event.preventDefault();
      hits[0].click();
    }
  });
  function unmark() {
    marker?.removeAttribute("data-drop-edge");
    marker = null;
    list.removeAttribute("data-drop-end");
  }
  function clear() {
    unmark();
    cancelAnimationFrame(frame);
    frame = 0;
    list.removeAttribute("data-arranging");
    if (!drag) return;
    const { grip, owner, pointer } = drag;
    drag = null;
    owner.removeAttribute("data-dragging");
    if (grip.hasPointerCapture(pointer)) grip.releasePointerCapture(pointer);
  }
  function rawTarget(x, y) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || !list.contains(hit)) return null;
    const card = hit.closest("[data-block-id]");
    if (!card || card.parentElement !== list) {
      let low = 0, high = list.children.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (list.children[middle].getBoundingClientRect().bottom < y)
          low = middle + 1;
        else high = middle;
      }
      const next = list.children[low];
      return next
        ? { card: next, edge: "before", slot: low }
        : { card: list.lastElementChild, edge: "after", slot: low };
    }
    const rect = card.getBoundingClientRect();
    const after = y >= rect.top + rect.height / 2;
    return { card, edge: after ? "after" : "before",
      slot: Number(card.dataset.blockIndex) + Number(after) };
  }
  function target(x, y) {
    const drop = rawTarget(x, y);
    if (!drop) return null;
    const slot = placement(drag.operation, drop.slot);
    if (slot === drop.slot) return drop;
    const next = list.children[slot];
    return next
      ? { card: next, edge: "before", slot }
      : { card: list.lastElementChild, edge: "after", slot };
  }
  function paint() {
    if (!drag?.active) return;
    const drop = target(drag.x, drag.y);
    if (drop?.card !== marker) unmark();
    marker = drop?.card ?? null;
    if (marker) marker.dataset.dropEdge = drop.edge;
    else list.toggleAttribute("data-drop-end", Boolean(drop));
  }
  function tick() {
    frame = 0;
    if (!drag?.active) return;
    const { x, y } = drag, rect = list.getBoundingClientRect();
    const delta = y < 88 ? -12 : y > innerHeight - 100 ? 12 : 0;
    if (delta && x >= rect.left && x <= rect.right) {
      const before = scrollY;
      window.scrollBy(0, delta);
      if (scrollY !== before) frame = requestAnimationFrame(tick);
    }
    paint();
  }
  function start(event, grip, owner, operation) {
    if (event.button !== 0 || !event.isPrimary || !identity()) return;
    clear();
    suppressClick = null;
    drag = { grip, owner, operation, pointer: event.pointerId, context: identity(),
      startX: event.clientX, startY: event.clientY, active: false };
    grip.setPointerCapture(event.pointerId);
  }
  function update(event) {
    if (event.pointerId !== drag?.pointer) return;
    if (drag.context !== identity()) return clear();
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 8) return;
      drag.active = true;
      drag.owner.setAttribute("data-dragging", "");
      list.setAttribute("data-arranging", "");
      if (drag.operation.type) suppressClick = drag.owner;
    }
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function finish(event) {
    if (event.pointerId !== drag?.pointer) return;
    const { operation } = drag;
    const drop = drag.active && drag.context === identity()
      ? target(event.clientX, event.clientY)
      : null;
    clear();
    if (!drop) return;
    if (operation.type) {
      explicit = opener = null;
      add(operation.type, drop.slot);
      refreshContext();
    }
    else move(operation.id, drop.slot);
  }
  for (const [label, types] of toolGroups) {
    const presets = label === "Vorlagen für Textabschnitte";
    const section = document.createElement("section");
    section.dataset.group = presets ? "Text" : label;
    const heading = document.createElement("h3");
    heading.textContent = label;
    const rows = document.createElement("div");
    rows.className = "tool-rows";
    const choices = [];
    groups.push({ section, choices });
    for (const type of types) {
      const tool = document.createElement("button");
      const icon = document.createElement("span");
      icon.className = "tool-drag-hit";
      icon.append(arrangeIcon(type));
      tool.type = "button";
      tool.dataset.blockTool = type;
      const label = names[type];
      tool.append(icon, document.createTextNode(label));
      const keywords = elementSearchTerms([type, label].join(" ")).join(" ");
      choices.push({ button: tool, keywords });
      tool.addEventListener("click", (event) => {
        if (suppressClick === tool && event.detail !== 0) {
          suppressClick = null;
          return;
        }
        const slot = currentInsertion().slot;
        explicit = null;
        opener = null;
        add(type, slot);
        refreshContext();
      });
      tool.addEventListener("pointerdown", (event) => {
        suppressClick = null;
        // On touchscreens the icon is the grip; the rest of the rail can scroll.
        if (event.pointerType === "touch" && !icon.contains(event.target)) return;
        start(event, tool, tool, { type });
      });
      rows.append(tool);
    }
    if (presets) {
      const disclosure = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = label;
      disclosure.append(summary, rows);
      section.append(disclosure);
      search?.addEventListener("input", () => { disclosure.open = !!search.value.trim(); });
    } else section.append(heading, rows);
    tools.append(section);
  }
  tools.append(empty);
  filter();
  refreshContext();
  list.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest?.("[data-block-grip]");
    if (!handle) return;
    const card = handle.closest("[data-block-id]");
    start(event, handle, card, { id: card.dataset.blockId });
  });
  document.addEventListener("pointermove", update);
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", (event) => {
    if (event.pointerId === drag?.pointer) clear();
  });
  document.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === drag?.pointer) clear();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drag) clear();
  });
  window.addEventListener("blur", clear);
  return { clear, openAt, refreshContext, browse(label, trigger) {
    explicit = null;
    opener = trigger;
    picker.open = true;
    search.value = "";
    chooseCategory(label);
    refreshContext();
    tools.scrollTop = picker.scrollTop = 0;
    const presets = tools.querySelector("details");
    if (presets) presets.open = false;
    // A touch on a category should not raise the on-screen keyboard.
    if (!matchMedia("(pointer: coarse)").matches) search.focus({ preventScroll: true });
  } };
}
