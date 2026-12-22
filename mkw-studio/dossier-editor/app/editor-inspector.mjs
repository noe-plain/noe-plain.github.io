import { focusFlow } from "./editor-flow.mjs";
import { arrangeIcon, toolGroups } from "./editor-arrange.mjs";
import { canAdjustFlow, readRichRuns } from "./dossier-model.mjs";

const byId = id => document.getElementById(id);
export function studioAppearance() {
  if (!globalThis.MKWUIColor) return;
  function sync() {
    const root = document.documentElement;
    let prefs = {}, theme = "light";
    try {
      theme = localStorage.getItem("mkw-studio-theme") === "dark" ? "dark" : "light";
      prefs = JSON.parse(localStorage.getItem("mkw-studio-preferences")) || {};
    } catch {}
    const colours = MKWUIColor.palette(prefs.primaryColour, theme, prefs.colourMode);
    for (const [token, role] of Object.entries({
      accent: "primary", "accent-hover": "primary-hover", "on-accent": "on-primary",
      ink: "on-surface", muted: "on-surface-variant", paper: "surface",
      wash: "primary-container", "on-wash": "on-primary-container", page: "surface-container",
      workspace: "surface-container-high", "surface-low": "surface-container-low",
      line: "outline-variant", outline: "outline",
    })) root.style.setProperty("--" + token, colours[role]);
    root.dataset.theme = root.style.colorScheme = theme;
  }
  sync();
  window.addEventListener("storage", sync);
}

function standardKey(block) {
  if (!["summary", "project", "request"].includes(block?.type)) return null;
  const title = block.type === "project" ? (block.title || "").trim().toLocaleLowerCase("de-CH") : "";
  return "mkw-dossier-section:" + block.type + ":" + title;
}
export function standardTitles() {
  const list = byId("standard-titles"), prefix = "mkw-dossier-section:project:";
  list.replaceChildren();
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix) || key === prefix) continue;
      const stored = JSON.parse(localStorage.getItem(key));
      const title = stored?.title || key.slice(prefix.length);
      list.append(new Option(title, title));
    }
  } catch { /* Local defaults are optional. */ }
}
function savedText(block) {
  const key = standardKey(block);
  if (!key) return null;
  try {
    const data = localStorage.getItem(key);
    if (!data) return null;
    const value = JSON.parse(data);
    return readRichRuns(value.runs ?? value);
  } catch { return null; }
}
export function applyStandard(block) {
  if (block.runs?.length) return block;
  const runs = savedText(block);
  return runs ? { ...block, runs } : block;
}

function divider() {
  const grip = byId("rail-grip"), rail = byId("left-rail");
  let ratio = 44, origin;
  function set(value) {
    ratio = Math.max(30, Math.min(75, Math.round(value)));
    rail.style.setProperty("--top-part", ratio + "fr");
    rail.style.setProperty("--bottom-part", (100 - ratio) + "fr");
    grip.setAttribute("aria-valuenow", String(ratio));
  }
  set(ratio);
  grip.onpointerdown = event => {
    if (event.button !== 0) return;
    grip.setPointerCapture(event.pointerId);
    origin = { y: event.clientY, ratio, height: byId("inspector").clientHeight + byId("outline").clientHeight };
  };
  grip.onpointermove = event => {
    if (origin && grip.hasPointerCapture(event.pointerId))
      set(origin.ratio + (event.clientY - origin.y) * 100 / origin.height);
  };
  grip.onpointercancel = () => { if (origin) set(origin.ratio); };
  grip.onlostpointercapture = () => { origin = null; };
  grip.ondblclick = () => set(44);
  grip.onkeydown = event => {
    const target = { ArrowUp: ratio - 5, ArrowDown: ratio + 5, Home: 30, End: 75 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    set(target);
  };
}

export function bindInspector({ shell, arrange, outline, names, status, current, canArrange }) {
  divider();
  const dock = document.querySelector(".block-dock"), picker = byId("element-picker");
  const panel = byId("active-controls");
  const button = (name, click) => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = name;
    node.onclick = click;
    return node;
  };
  const categories = ["", ...toolGroups.slice(0, 4).map(([label]) => label)];
  categories.forEach((category, i) => {
    const tool = button(category || "Alle Bausteine", () => {
      if (picker.open && tool.getAttribute("aria-pressed") === "true") {
        shell.dismissPicker(true);
        return;
      }
      shell.revealPicker(tool);
      arrange.browse(category, tool);
    });
    tool.setAttribute("aria-label", tool.textContent);
    tool.setAttribute("aria-controls", "element-picker");
    tool.setAttribute("aria-pressed", "false");
    tool.dataset.hint = tool.textContent;
    tool.dataset.category = category;
    if (i) tool.replaceChildren(arrangeIcon(["", "title", "image", "table", "cover"][i]));
    else tool.textContent = "+";
    dock.append(tool);
  });
  for (const card of document.querySelectorAll("[data-recipe]"))
    card.prepend(arrangeIcon({ short: "preview", full: "list", blank: "cover" }[card.dataset.recipe]));
  picker.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    shell.dismissPicker(true);
  });
  const blockName = block => block.title?.trim() || block.name?.trim() || names[block.type];
  let marked, key;
  function render(block) {
    const card = block && byId("block-" + block.id);
    const nextKey = standardKey(block);
    if (card && marked === card && nextKey === key) {
      const label = panel.querySelector(".inspector-title");
      label.title = label.textContent = blockName(block);
      return;
    }
    key = nextKey;
    if (marked) marked.removeAttribute("data-current");
    marked = card;
    marked?.setAttribute("data-current", "");
    panel.replaceChildren();
    if (!block) return;
    const title = document.createElement("h3");
    title.title = title.textContent = blockName(block);
    title.className = "inspector-title";
    const heading = document.createElement("div");
    heading.className = "inspector-heading";
    heading.append(arrangeIcon(block.type), title);
    const actions = document.createElement("div");
    actions.className = "inspector-primary";
    const edit = button("Bearbeiten", () => { shell.showField(); outline.focusBlock(block.id); });
    edit.prepend(arrangeIcon("edit"));
    actions.append(edit);
    if (canAdjustFlow(block.type)) {
      const flow = button("Seitenfluss", () => { shell.showField(); focusFlow(block.id); });
      flow.prepend(arrangeIcon("break"));
      actions.append(flow);
    }
    panel.append(heading, actions);
    const tools = document.createElement("div");
    tools.className = "inspector-tools";
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", "Baustein anordnen");
    for (const control of marked?.querySelectorAll(".block-menu-actions button") ?? []) {
      const proxy = button("", () => { shell.showField(); control.click(); });
      proxy.disabled = control.disabled;
      proxy.title = control.textContent;
      proxy.setAttribute("aria-label", control.textContent);
      proxy.append(arrangeIcon(control.dataset.action));
      proxy.className = control.dataset.action;
      tools.append(proxy);
    }
    if (tools.childElementCount) panel.append(tools);
    if (!standardKey(block)) return;
    const defaults = document.createElement("div");
    defaults.className = "inspector-defaults";
    panel.append(defaults);
    const saved = savedText(block);
    function remember(remove) {
      const next = current();
      if (!canArrange() || next?.id !== block.id) return;
      if (!remove && !next.runs.some(run => run.text?.trim())) return status("Schreibe zuerst den Standardtext.", true);
      try {
        if (remove) localStorage.removeItem(standardKey(next));
        else localStorage.setItem(standardKey(next), JSON.stringify({ title: next.title, runs: next.runs }));
        standardTitles();
        key = null;
        render(next);
        panel.querySelector(".inspector-defaults button")?.focus({ preventScroll: true });
        status(remove ? "Vorgabe gelöscht. Der Dossiertext bleibt erhalten." : "Standardtext für neue Abschnitte in diesem Browser gespeichert.");
      } catch { status("Standardtext konnte nicht lokal gespeichert werden.", true); }
    }
    const save = button(saved ? "Standardtext aktualisieren" : "Als Standardtext speichern", () => remember(false));
    save.prepend(arrangeIcon("bookmark"));
    defaults.append(save);
    if (saved) defaults.append(button("Vorgabe löschen", () => remember(true)));
  }
  return render;
}
