import {
  blockTypes,
  changeBlock,
  newDossier,
  readDossier,
} from "./dossier-model.mjs";
import { decodeDossier, encodeDossier } from "./dossier-file.mjs";
import { loadDraft, saveDraft } from "./dossier-drafts.mjs";

const $ = (id) => document.getElementById(id);
const controls = Object.fromEntries(
  [
    "start",
    "workspace",
    "title",
    "new",
    "open",
    "save",
    "file",
    "blocks",
    "outline",
    "block-type",
    "add",
    "undo",
    "redo",
    "status",
    "new-dialog",
  ].map((id) => [id, $(id)]),
);
const names = {
  cover: "Titelseite",
  paragraph: "Absatz",
  heading: "Überschrift",
  bullets: "Aufzählung",
  numbers: "Nummerierte Liste",
  quote: "Zitat",
  image: "Bild",
  imageText: "Bild mit Text",
  table: "Tabelle",
  pageBreak: "Seitenumbruch",
  summary: "Kurzbeschrieb",
  project: "Projekt",
  portrait: "Porträt",
  budget: "Budget",
  request: "Anliegen",
  contact: "Kontakt",
  partners: "Partner",
};
const fields = {
  title: "Titel",
  subtitle: "Untertitel",
  date: "Datum",
  name: "Name",
  role: "Funktion",
  credit: "Bildnachweis",
  caption: "Bildlegende",
  alt: "Alternativtext",
  attribution: "Quelle",
};

let project,
  assets = new Map(),
  revision = null,
  state = 0,
  persisted = 0,
  busy = false;
let ready = false,
  canAutosave = true,
  pending = Promise.resolve();
const undo = [],
  redo = [];

function status(text, error = false) {
  controls.status.textContent = text;
  controls.status.toggleAttribute("data-error", error);
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, action, label = text) {
  const node = element("button", text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.addEventListener("click", action);
  return node;
}
function syncButtons() {
  controls.workspace.inert = busy;
  controls.save.disabled = !project || busy || !ready;
  controls.open.disabled = controls.new.disabled = busy || !ready;
  controls.undo.disabled = !undo.length || busy;
  controls.redo.disabled = !redo.length || busy;
}
function scheduleSave() {
  const expectedState = ++state;
  if (!canAutosave) return;
  status("Entwurf wird gespeichert …");
  pending = pending.then(async () => {
    if (!canAutosave || expectedState !== state) return;
    const model = project;
    const media = assets;
    try {
      ({ revision } = await saveDraft(revision, model, media));
      persisted = expectedState;
      if (expectedState === state)
        status("Entwurf in diesem Browser gespeichert.");
    } catch (error) {
      canAutosave = false;
      status(
        error.name === "DraftConflict"
          ? "Ein anderer Tab hat den Entwurf geändert. Lade dein Projekt als Datei herunter, damit deine Änderungen erhalten bleiben."
          : "Der Browser konnte den Entwurf nicht speichern. Lade dein Projekt als Datei herunter.",
        true,
      );
    }
  });
}
function mutate(next, { redraw = true, focus } = {}) {
  if (!project || busy) return;
  undo.push(project);
  if (undo.length > 40) undo.shift();
  redo.length = 0;
  project = next;
  if (redraw) render(focus);
  else {
    renderOutline();
    syncButtons();
  }
  scheduleSave();
}
function edit(operation, options) {
  try {
    mutate(changeBlock(project, operation), options);
  } catch (error) {
    status(error.message, true);
  }
}
function step(from, to) {
  if (busy || !from.length) return;
  to.push(project);
  project = from.pop();
  render();
  scheduleSave();
}
function addField(parent, block, key, name, value, multi = false) {
  const label = element("label", name),
    input = element(multi ? "textarea" : "input");
  input.id = block.id + "-" + key;
  label.htmlFor = input.id;
  input.value = value;
  input.dataset.savedValue = value;
  if (multi) {
    input.rows = 3;
    input.maxLength = 24000;
  } else input.maxLength = 1000;
  input.addEventListener("change", () => {
    let value = input.value;
    if (key === "runs") {
      const runs = value
        .split("\n")
        .flatMap((line, n) => [
          ...(n ? [{ break: "paragraph" }] : []),
          ...(line ? [{ text: line }] : []),
        ]);
      value = runs;
    }
    edit(
      { kind: "update", id: block.id, patch: { [key]: value } },
      { redraw: false },
    );
    const saved = project.blocks.find((item) => item.id === block.id)?.[key];
    input.dataset.savedValue =
      key === "runs" ? runText(saved ?? []) : (saved ?? "");
  });
  const group = element("div");
  group.append(label, input);
  parent.append(group);
}
function runText(runs) {
  return runs.map((run) => (run.break ? "\n" : run.text)).join("");
}
function blockHeading(block) {
  return (
    block.title ||
    block.name ||
    runText(block.runs ?? [])
      .trim()
      .split("\n")[0] ||
    ""
  ).slice(0, 90);
}
function renderOutline() {
  controls.outline.replaceChildren();
  for (const block of project?.blocks ?? []) {
    const li = element("li");
    const name = blockHeading(block);
    const link = element(
      "a",
      name ? names[block.type] + " – " + name : names[block.type],
    );
    link.href = "#block-" + block.id;
    li.append(link);
    controls.outline.append(li);
  }
}
function render(focus) {
  controls.start.hidden = Boolean(project);
  controls.workspace.hidden = !project;
  syncButtons();
  if (!project) return;
  controls.title.value = project.title;
  controls.title.dataset.savedValue = project.title;
  controls.blocks.replaceChildren();
  project.blocks.forEach((block, index) => {
    const li = element("li");
    li.id = "block-" + block.id;
    li.tabIndex = -1;
    const head = element("div", undefined, "block-head"),
      actions = element("div", undefined, "actions");
    const caption = names[block.type];
    const move = (delta) =>
      edit(
        { kind: "move", id: block.id, index: index + delta },
        { focus: block.id },
      );
    const up = button("↑", () => move(-1), caption + " nach oben verschieben");
    const down = button(
      "↓",
      () => move(1),
      caption + " nach unten verschieben",
    );
    up.disabled = index === 0;
    down.disabled = index === project.blocks.length - 1;
    actions.append(
      up,
      down,
      button(
        "Entfernen",
        () =>
          edit(
            { kind: "delete", id: block.id },
            {
              focus:
                project.blocks[index + 1]?.id ??
                project.blocks[index - 1]?.id ??
                "add",
            },
          ),
        caption + " entfernen",
      ),
    );
    head.append(element("h3", index + 1 + ". " + caption), actions);
    li.append(head);
    const body = element("div", undefined, "fields");
    for (const [key, label] of Object.entries(fields))
      if (typeof block[key] === "string")
        addField(body, block, key, label, block[key]);
    if (block.runs) {
      if (
        block.runs.some(
          (r) => r.bold || r.italic || r.href || r.break === "soft",
        )
      ) {
        body.append(
          element("p", runText(block.runs)),
          element(
            "p",
            "Formatierter Text bleibt im Projekt erhalten. Er kann hier noch nicht geändert werden.",
            "hint",
          ),
        );
      } else {
        addField(body, block, "runs", "Text", runText(block.runs), true);
      }
    }
    if (
      block.items ||
      block.columns ||
      block.logos ||
      Object.hasOwn(block, "image")
    )
      body.append(
        element(
          "p",
          "Dieser Abschnitt bleibt im Projekt erhalten. Die Spezialfelder sind hier noch nicht bearbeitbar.",
          "hint",
        ),
      );
    if (block.type === "pageBreak")
      body.append(
        element(
          "p",
          "Der nächste Abschnitt beginnt auf einer neuen Seite.",
          "hint",
        ),
      );
    li.append(body);
    controls.blocks.append(li);
  });
  renderOutline();
  if (focus) $(focus === "add" ? "add" : "block-" + focus)?.focus();
}
function replace(model, media = new Map()) {
  project = model;
  assets = media;
  undo.length = redo.length = 0;
  render();
  controls.title.focus();
  scheduleSave();
}
for (const type of blockTypes) {
  const option = element("option", names[type]);
  option.value = type;
  controls["block-type"].append(option);
}
controls["block-type"].value = "paragraph";
controls.add.addEventListener("click", () => {
  const id = crypto.randomUUID();
  try {
    mutate(
      changeBlock(
        project,
        { kind: "add", block: { type: controls["block-type"].value } },
        () => id,
      ),
      { focus: id },
    );
  } catch (error) {
    status(error.message, true);
  }
});
controls.title.addEventListener("change", () => {
  try {
    mutate(readDossier({ ...project, title: controls.title.value }), {
      redraw: false,
    });
    controls.title.dataset.savedValue = project.title;
  } catch (error) {
    status(error.message, true);
  }
});
controls.undo.addEventListener("click", () => step(undo, redo));
controls.redo.addEventListener("click", () => step(redo, undo));
controls.new.addEventListener("click", () => {
  if (project) {
    controls["new-dialog"].returnValue = "";
    controls["new-dialog"].showModal();
  } else controls.start.querySelector("button").focus();
});
controls["new-dialog"].addEventListener("close", () => {
  if (controls["new-dialog"].returnValue !== "confirm") return;
  controls.workspace.hidden = true;
  controls.start.hidden = false;
  controls.start.querySelector("button").focus();
});
controls.start.addEventListener("click", (event) => {
  const recipe = event.target.closest("[data-recipe]")?.dataset.recipe;
  if (recipe && ready && !busy) replace(newDossier(recipe));
});
controls.open.addEventListener("click", () => controls.file.click());
controls.file.addEventListener("change", async () => {
  const file = controls.file.files[0];
  controls.file.value = "";
  if (!file || busy) return;
  if (
    project &&
    !window.confirm(
      "Die geöffnete Datei ersetzt den aktuellen Browserentwurf. Möchtest du fortfahren?",
    )
  )
    return;
  busy = true;
  syncButtons();
  try {
    const next = await decodeDossier(file);
    await pending;
    busy = false;
    replace(next.model, next.assets);
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    syncButtons();
  }
});
controls.save.addEventListener("click", async () => {
  busy = true;
  syncButtons();
  try {
    const snapshot = state,
      name = project.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-");
    const file = await encodeDossier(project, assets);
    const href = URL.createObjectURL(file),
      link = element("a");
    link.href = href;
    link.download = (name || "Dossier") + ".dossier";
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 15000);
    persisted = Math.max(persisted, snapshot);
    status("Projektdatei heruntergeladen.");
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    syncButtons();
  }
});
addEventListener("beforeunload", (event) => {
  const active = document.activeElement;
  if (
    persisted < state ||
    (controls.workspace.contains(active) &&
      active.value !== undefined &&
      active.dataset.savedValue !== undefined &&
      active.value !== active.dataset.savedValue)
  ) {
    event.preventDefault();
    event.returnValue = true;
  }
});
syncButtons();
try {
  const draft = await loadDraft();
  if (draft) {
    ({ model: project, assets, revision } = draft);
    status("Letzter Entwurf aus diesem Browser geöffnet.");
  }
} catch {
  canAutosave = false;
  status(
    "Der Browserentwurf konnte nicht geöffnet werden. Du kannst mit einer Projektdatei weiterarbeiten.",
    true,
  );
} finally {
  ready = true;
  render();
}
