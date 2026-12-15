import { formatExceptions, parseExceptions } from "./dossier-hyphen.mjs";
import { emptyFinance } from "./dossier-budget.mjs";
import { imageFields } from "./editor-media.mjs";
import { importRaster } from "./dossier-media.mjs";
import { bindPdf } from "./editor-pdf.mjs";
import { runText } from "./dossier-rich.mjs";
import { structuredFields } from "./editor-blocks.mjs";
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
  redo = [],
  previewUrls = [];
const currentMedia = (model = project) =>
  new Map(model.assets.map(({ hash }) => [hash, assets.get(hash)]));
const pdf = bindPdf({
  details: $("pdf-panel"),
  openPdf: $("pdf-open"),
  viewerControls: {
    root: $("pdf-viewer"),
    surface: $("pdf-paper"),
    canvas: $("pdf-canvas"),
    previous: $("pdf-prev"),
    next: $("pdf-next"),
    pages: $("pdf-pages"),
    zoom: $("pdf-zoom"),
    status: $("pdf-viewer-status"),
  },
  profile: $("pdf-profile"),
  download: $("pdf-download"),
  retry: $("pdf-retry"),
  message: $("pdf-status"),
  current: () => project,
  media: () => currentMedia(),
});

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
  pdf.onChange(project);
  if (!canAutosave) return;
  status("Entwurf wird gespeichert …");
  pending = pending.then(async () => {
    if (!canAutosave || expectedState !== state) return;
    const model = project;
    const media = currentMedia(model);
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
  pruneMedia();
  if (redraw) render(focus);
  else {
    renderOutline();
    syncButtons();
  }
  scheduleSave();
}
function pruneMedia() {
  const retained = new Set(
    [project, ...undo, ...redo].flatMap((model) =>
      model.assets.map(({ hash }) => hash),
    ),
  );
  for (const hash of assets.keys())
    if (!retained.has(hash)) assets.delete(hash);
}
function edit(operation, options) {
  try {
    mutate(changeBlock(project, operation), options);
    return true;
  } catch (error) {
    status(error.message, true);
    return false;
  }
}
function step(from, to) {
  if (busy || !from.length) return;
  to.push(project);
  project = from.pop();
  render();
  scheduleSave();
}
function addField(parent, block, key, name, value) {
  const label = element("label", name),
    input = element("input");
  input.id = block.id + "-" + key;
  label.htmlFor = input.id;
  input.value = input.dataset.savedValue = value;
  input.maxLength = 1000;
  input.addEventListener("change", () => {
    if (
      edit(
        { kind: "update", id: block.id, patch: { [key]: input.value } },
        { redraw: false },
      )
    )
      input.dataset.savedValue = input.value;
  });
  const group = element("div");
  group.append(label, input);
  parent.append(group);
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
function hasPrintHeading(block) {
  if (block.type === "cover") return Boolean(block.title.trim());
  if (block.type === "heading") return Boolean(runText(block.runs ?? []).trim());
  if (block.type === "portrait") return Boolean(block.name.trim() || block.role.trim());
  if (block.type === "budget")
    return Boolean(block.finance
      ? block.finance.requested !== null || block.finance.income.length || block.finance.expenses.length
      : block.rows.length);
  if (block.type === "table") return Boolean(block.title?.trim() && block.rows.length);
  return ["summary", "project", "request", "contact", "partners"].includes(block.type)
    && Boolean(block.title.trim() || runText(block.runs ?? []).trim());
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
    if (hasPrintHeading(block)) {
      li.append(button("Im PDF", () => pdf.jumpTo(block.id), name
        ? name + " im PDF zeigen"
        : names[block.type] + " im PDF zeigen"));
    }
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
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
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
    structuredFields(body, block, {
      current: () => project.blocks.find((item) => item.id === block.id),
      patch: (patch, redraw = false) =>
        edit(
          { kind: "update", id: block.id, patch },
          {
            redraw: Boolean(redraw),
            focus: typeof redraw === "string" ? redraw : block.id,
          },
        ),
      error: (message) => status(message, true),
    });
    if (Object.hasOwn(block, "image")) {
      const select = (hash, focus, imported) => {
        const current = project.blocks.find(({ id }) => id === block.id);
        const placement = hash
          ? {
              asset: hash,
              focus: current.image?.focus ?? { x: 0.5, y: 0.5 },
              format: current.image?.format ?? "auto",
            }
          : null;
        let model = project;
        if (imported && !model.assets.some((meta) => meta.hash === hash)) {
          const bytes = model.assets.reduce(
            (sum, meta) => sum + meta.bytes,
            imported.meta.bytes,
          );
          if (bytes > 122 * 1024 ** 2)
            throw new Error(
              "Die Bilder in diesem Dossier sind zu umfangreich.",
            );
          model = readDossier({
            ...model,
            assets: [...model.assets, imported.meta],
          });
        }
        const next = changeBlock(model, {
          kind: "update",
          id: block.id,
          patch: { image: placement },
        });
        if (imported && !assets.has(hash)) assets.set(hash, imported.blob);
        mutate(next, { focus });
      };
      imageFields(body, block, {
        assets,
        library: project.assets,
        attach: async (file) => {
          const storage = assets;
          const imported = await importRaster(file);
          if (
            busy ||
            assets !== storage ||
            !project.blocks.some(({ id }) => id === block.id)
          )
            return;
          select(imported.meta.hash, block.id + "-picture-file", imported);
        },
        place: (hash, focus) => select(hash, focus),
        change: (image) =>
          edit(
            { kind: "update", id: block.id, patch: { image } },
            { redraw: false },
          ),
        error: (message) => status(message, true),
        previewUrl: (blob) => {
          const url = URL.createObjectURL(blob);
          previewUrls.push(url);
          return url;
        },
      });
    }
    if (block.logos)
      body.append(
        element(
          "p",
          "Logos bleiben im Projekt erhalten. Sie können hier noch nicht geändert werden.",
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
  if (focus) ($(focus) ?? $("block-" + focus))?.focus();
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
        {
          kind: "add",
          block: {
            type: controls["block-type"].value,
            ...(controls["block-type"].value === "budget"
              ? { finance: emptyFinance() }
              : {}),
          },
        },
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
const documentDialog = $("document-dialog");
$("document-settings").addEventListener("click", () => {
  const { enabled, headings, exceptions } = project.settings.hyphenation;
  $("hyphen-enabled").checked = enabled;
  $("hyphen-headings").checked = headings;
  $("hyphen-exceptions").value = formatExceptions(exceptions);
  $("hyphen-exceptions").removeAttribute("aria-invalid");
  $("hyphen-error").textContent = "";
  documentDialog.showModal();
});
$("document-cancel").addEventListener("click", () => documentDialog.close());
$("document-form").addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const before = project.settings.hyphenation;
    const next = {
      ...before,
      enabled: $("hyphen-enabled").checked,
      headings: $("hyphen-headings").checked,
      exceptions: parseExceptions($("hyphen-exceptions").value),
    };
    if (JSON.stringify(before) !== JSON.stringify(next)) {
      mutate(readDossier({ ...project, settings: { ...project.settings, hyphenation: next } }), { redraw: false });
    }
    documentDialog.close();
  } catch (error) {
    $("hyphen-error").textContent = error.message;
    $("hyphen-exceptions").setAttribute("aria-invalid", "true");
    $("hyphen-exceptions").focus();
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
  if (recipe && ready && !busy) {
    const fresh = newDossier(recipe);
    replace(
      readDossier({
        ...fresh,
        blocks: fresh.blocks.map((b) =>
          b.type === "budget"
            ? { id: b.id, type: b.type, finance: emptyFinance() }
            : b,
        ),
      }),
    );
  }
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
    const file = await encodeDossier(project, currentMedia());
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
