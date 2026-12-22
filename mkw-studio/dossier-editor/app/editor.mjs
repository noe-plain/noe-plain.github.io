import { bindShell } from "./editor-shell.mjs";
import { bindOutline, outlineBlockTitle } from "./editor-outline.mjs";
import { bindImageDrop } from "./editor-image-drop.mjs";
import { bindProjectUI, coverTitleForProject, readContactDefault, readProjectDefaults, saveContactDefault, renameProject, setCoverTitleInheritance, writeProjectDefaults } from "./editor-project-ui.mjs";
import { arrangeIcon, bindArrange, moveIndex } from "./editor-arrange.mjs";
import { bindPrintSettings } from "./editor-design.mjs";
import { flowFields, focusFlow } from "./editor-flow.mjs";
import { bindPaste } from "./editor-paste.mjs";
import { bindFind } from "./editor-find.mjs";
import { bindOffline } from "./editor-offline.mjs";
import { logoFields } from "./editor-logos.mjs";
import { bindPreflight } from "./editor-preflight.mjs";
import { copyProject, projectFilename } from "./dossier-save.mjs";
import { formatExceptions, parseExceptions } from "./dossier-hyphen.mjs";
import { imageFields } from "./editor-media.mjs";
import { importRaster } from "./dossier-media.mjs";
import { bindPdf } from "./editor-pdf.mjs";
import { localFontFamily } from "./dossier-fonts.mjs";
import { runText } from "./dossier-rich.mjs";
import { structuredFields } from "./editor-blocks.mjs";
import {
  appendBlocks,
  assertProjectTextSize,
  blockTypes,
  createDossierBlock,
  dossierToolNames,
  ensureFirstCover,
  blockInsertionSlot,
  bodyStart,
  changeBlock,
  readDossier,
} from "./dossier-model.mjs";
import { decodeDossier, encodeDossier } from "./dossier-file.mjs";
import { loadDraft, saveDraft } from "./dossier-drafts.mjs";

import { bindInspector, applyStandard, studioAppearance, standardTitles } from "./editor-inspector.mjs";
import { bindTemplates } from "./editor-templates.mjs";
import { collectionFields } from "./editor-collections.mjs";

const $ = (id) => document.getElementById(id);
studioAppearance();
bindOffline($("offline-prepare"), $("offline-status"));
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
  summary: "Projektkurzbeschrieb",
  project: "Textabschnitt",
  contents: "Inhaltsverzeichnis",
  gallery: "Bildergalerie",
  portrait: "Porträt",
  budget: "Budget",
  request: "Antrag",
  contact: "Ihr Kontakt",
  partners: "Partner",
};
const fields = {
  title: "Titel",
  subtitle: "Untertitel",
  recipient: "Adressat",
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
const editedFields = new Set();
const draftIssues = new Map();
let outline, arrange, imageDrop, fileUI, inspector;
const shell = bindShell({
  workspace: controls.workspace, header: document.querySelector(".studio-work-actions"),
  leftToggle: $("toggle-outline"), rightToggle: $("toggle-output"),
  exportAction: $("export-action"), viewEditor: $("show-editor"), viewPdf: $("show-pdf"),
  preflight: $("preflight-panel"),
});
function syncPdfSuspension() {
  const pending = draftIssues.size > 0 || Boolean(uncommittedField());
  pdf.setSuspended(pending);
  $("pdf-draft-note").hidden = !pending;
}
function setDraftIssue(fieldId, issue) {
  if (issue) draftIssues.set(fieldId, issue); else draftIssues.delete(fieldId);
  syncPdfSuspension();
  queueMicrotask(syncPdfSuspension);
  refreshPreflight();
}
document.addEventListener("pointerdown", (event) => {
  for (const menu of controls.blocks.querySelectorAll(".block-menu[open]"))
    if (!menu.contains(event.target)) menu.open = false;
});
const currentMedia = (model = project) =>
  new Map(model.assets.map(({ hash }) => [hash, assets.get(hash)]));
const pdf = bindPdf({
  panel: $("pdf-panel"),
  edit: id => { if (!busy && project) { shell.showField(); outline.focusBlock(id); } },
  followSwitch: $("pdf-follow"),
  writingJump: $("pdf-writing-jump"),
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
  onLayoutChange: () => { refreshPreflight(); syncPdfJumps(); outline?.refreshPages(); },
  onFontsChange: (studio, fonts) => {
    if (fonts) return;
    $("pdf-font-status").textContent = studio === "active"
      ? "Schriftsatz: Replica LL (Studio)"
      : studio === "partial" ? "Replica LL aktiv. Für Kursivtext wird eine Ersatzschrift verwendet."
      : studio === "unavailable" ? "Studio-Schriften nicht verfügbar. Dieses PDF nutzt Ersatzschriften."
        : "Schriftsatz: Ersatzschriften";
  },
});

// Map the A4 preview back to Typst's actual block anchors, including continuations.
const sheet = $("pdf-canvas");
sheet.title = "Zum Abschnitt im Dossier";
sheet.addEventListener("click", event => {
  if (busy || !project || !sheet.dataset.page) return;
  const page = Number(sheet.dataset.page);
  const rect = sheet.getBoundingClientRect();
  const y = (event.clientY - rect.top) * (297 * 72 / 25.4) / rect.height;
  let previous, first;
  for (const block of project.blocks) {
    const pos = pdf.getPosition(block.id);
    if (!pos || pos.page > page) continue;
    if (pos.page === page && !first) first = block.id;
    if (pos.page < page || pos.y <= y + 4) previous = block.id;
  }
  const id = previous ?? first;
  if (id) { shell.showField(); outline.focusBlock(id); }
});

$("preview-jump").addEventListener("click", () => {
  shell.showPane("pdf");
  const summary = $("pdf-summary");
  summary.focus({ preventScroll: true });
  summary.scrollIntoView({ block: "start" });
});

// Follow the writing position in the real PDF without altering the source text.
let followTimer;
function followEditorField(event) {
  const field = event.target;
  const card = field.closest?.("[data-block-id]");
  if (!card || !field.matches("input, textarea, select")) return;
  const id = card.dataset.blockId;
  if (card.dataset.blockType === "pageBreak") return;
  clearTimeout(followTimer);
  const apply = () => {
    const current = () => field.isConnected && document.activeElement === field;
    if (!current()) return;
    const block = project?.blocks[Number(card.dataset.blockIndex)];
    const value = field.hasAttribute("data-preview-caret") && block?.runs
      ? runText(block.runs) : "";
    // While a new draft is still being typed, wait for its matching PDF.
    if (value && field.value !== value) return;
    pdf.follow({
      id, value,
      cursor: field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd,
      current,
      available: () => field.isConnected && (!value || field.value === value),
    });
  };
  if (event.type === "select") apply();
  else followTimer = setTimeout(apply, 115);
}
for (const event of ["focusin", "click", "select", "keyup", "change"])
  controls.blocks.addEventListener(event, followEditorField);

const fontsDialog = $("fonts-dialog");
const fontsForm = $("fonts-form");
let fontRequest = 0;
$("fonts-open").addEventListener("click", () => fontsDialog.showModal());
$("fonts-cancel").addEventListener("click", () => fontsDialog.close());
fontsDialog.addEventListener("close", () => {
  fontRequest++;
  fontsForm.reset();
  $("fonts-error").hidden = true;
  $("fonts-apply").disabled = false;
});
function setPdfFonts(fonts) {
  pdf.setFonts(fonts);
  const heading = fonts.heading?.family ?? "Ersatzschrift";
  const body = fonts.body?.family ?? "Ersatzschrift";
  $("pdf-font-status").textContent = fonts.heading || fonts.body
    ? "Schriftsatz: " + heading + " – " + body + " (nur dieser Tab)"
    : "Schriftsatz: Ersatzschriften";
  fontsDialog.close();
}
$("fonts-remove").addEventListener("click", () => setPdfFonts({}));
fontsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!$("fonts-permission").checked) return;
  const version = ++fontRequest;
  $("fonts-apply").disabled = true;
  $("fonts-error").hidden = true;
  try {
    const [heading, body] = await Promise.all(["fonts-heading","fonts-body"].map(
      (id) => localFontFamily([...$(id).files]),
    ));
    if (!heading && !body) throw new Error("Wähle mindestens eine freigegebene Schriftdatei.");
    if (version === fontRequest && fontsDialog.open) setPdfFonts({ heading, body });
  } catch (error) {
    if (version !== fontRequest || !fontsDialog.open) return;
    $("fonts-error").textContent = error.message;
    $("fonts-error").hidden = false;
  } finally {
    if (version === fontRequest) $("fonts-apply").disabled = false;
  }
});
const refreshPreflight = bindPreflight({
  panel: $("preflight-panel"),
  summary: $("preflight-summary"),
  list: $("preflight-list"),
  counts: $("preflight-counts"),
  layoutStatus: $("preflight-layout-status"),
  current: () => project,
  hasAsset: (hash) => assets.has(hash),
  layout: () => pdf.layoutReport(),
  draftIssues: () => [...draftIssues.values()],
  locate: (id, code, fieldId) => {
    shell.showField();
    if (fieldId && $(fieldId)) {
      $(fieldId).focus();
      $(fieldId).scrollIntoView({block:"nearest"});
      return;
    }
    const field = { "hard-blank": "-break-mode", "no-image": "-picture-file", "missing-asset": "-picture-file", "no-credit": "-credit", "no-alt": "-alt", "logo-alt": "-logo-alt-0", "missing-logo": "-logo-file", "image-ppi": "-picture-file", "logo-ppi": "-logo-file" }[code];
    if (code === "credits-hidden") { $("document-settings").click(); $("design-credits").focus(); return; }
    const block = id ? $("block-" + id) : undefined;
    if (code === "flow-split" && focusFlow(id)) return;
    if (code === "no-alt" && block?.dataset.blockType === "gallery") {
      const index = project.blocks[Number(block.dataset.blockIndex)].photos.findIndex(photo => !photo.alt.trim());
      if (index >= 0) { $(id + "-photo-alt-" + index).focus(); return; }
    }
    const target = id
      ? ((field ? $(id + field) : undefined) ?? block)
      : code === "empty" ? document.querySelector(".block-dock button") : controls.title;
    const visible = target?.getClientRects().length ? target : block;
    visible?.focus();
    visible?.scrollIntoView({ block: "nearest" });
  },
});

const issueBadge = document.querySelector("[data-preflight-badge]");
const headerBadge = $("header-issue-count");
new MutationObserver(() => {
  headerBadge.hidden = issueBadge.hidden;
  headerBadge.textContent = issueBadge.textContent;
  headerBadge.dataset.level = issueBadge.dataset.level ?? "";
}).observe(issueBadge, { attributes: true, childList: true, subtree: true });

let messageRevision = 0;
function status(text, error = false) {
  messageRevision++;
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
  imageDrop?.sync();
  fileUI?.sync();
  controls.workspace.inert = busy;
  controls.start.inert = busy || !ready;
  $("template-save").disabled = $("project-options").disabled = controls.save.disabled = !project || busy || !ready;
  controls.open.disabled = controls.new.disabled = busy || !ready;
  $("find-open").disabled = $("paste-open").disabled = !project || busy;
  controls.undo.disabled = !undo.length || busy;
  controls.redo.disabled = !redo.length || busy;
}
function scheduleSave() {
  const expectedState = ++state;
  syncUnloadProtection();
  pdf.onChange(project);
  queueMicrotask(syncPdfSuspension);
  if (controls.blocks.contains(document.activeElement)) followEditorField({ target: document.activeElement });
  if (!canAutosave) return;
  status("Entwurf wird gespeichert …");
  const savingNotice = messageRevision;
  pending = pending.then(async () => {
    if (!canAutosave || expectedState !== state) return;
    const model = project;
    const media = currentMedia(model);
    try {
      ({ revision } = await saveDraft(revision, model, media));
      persisted = expectedState;
      syncUnloadProtection();
      // Keep newer import errors and user confirmations visible when a write finishes.
      if (expectedState === state && messageRevision === savingNotice)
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
  if (draftIssues.size) { uncommittedField()?.focus(); return; }
  to.push(project);
  project = from.pop();
  render();
  scheduleSave();
}
const foldWord = (word) => word.normalize("NFC").toLocaleLowerCase("de-CH");
const wordProtection = {
  isProtected(word) {
    const item = project?.settings.hyphenation.exceptions.find((entry) => foldWord(entry.word) === foldWord(word));
    return Boolean(item && !item.boundaries.length);
  },
  set(word, protect) {
    if (!project || busy) return false;
    const hyphenation = project.settings.hyphenation;
    const before = hyphenation.exceptions;
    const key = foldWord(word);
    if (wordProtection.isProtected(word) === protect) return false;
    const exceptions = before.filter((item) => foldWord(item.word) !== key);
    if (protect) exceptions.push({ word, boundaries: [] });
    try {
      const next = readDossier({
        ...project, settings: { ...project.settings, hyphenation: { ...hyphenation, exceptions } },
      });
      assertProjectTextSize(next);
      mutate(next, { redraw: false });
      return true;
    } catch (error) {
      status(error.message, true);
      return false;
    }
  },
};
function addField(parent, block, key, name, value) {
  const label = element("label", name),
    input = element("input");
  input.id = block.id + "-" + key;
  label.htmlFor = input.id;
  input.value = input.dataset.savedValue = value;
  input.maxLength = 1000;
  const sectionTitle = block.type === "project" && key === "title";
  if (sectionTitle) input.setAttribute("list", "standard-titles");
  input.addEventListener("change", () => {
    if (sectionTitle) {
      const current = project.blocks.find(item => item.id === block.id);
      const next = applyStandard({ ...current, title: input.value });
      if (next.runs !== current.runs) {
        edit({ kind: "update", id: block.id, patch: { title: input.value, runs: next.runs } },
          { focus: block.id + "-runs" });
        return;
      }
    }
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
function syncPdfJumps() {
  for (const action of controls.blocks.querySelectorAll("[data-pdf-jump]")) {
    const block = project?.blocks[Number(action.closest("[data-block-index]").dataset.blockIndex)];
    if (block?.id !== action.dataset.pdfJump) {
      action.hidden = true;
      continue;
    }
    action.hidden = !pdf.getPosition(block.id);
    action.setAttribute("aria-label", (blockHeading(block) || names[block.type]) + " im PDF zeigen");
  }
}
function renderOutline() {
  if (project) controls.blocks.style.setProperty("--document-accent", project.settings.print.accent);
  refreshPreflight();
  outline?.render(project?.blocks ?? [], project?.id);
}
function jumpToPdf(id, focusPreview = true) {
  if (focusPreview) shell.showPane("pdf");
  pdf.jumpTo(id, { focus: focusPreview, manual: focusPreview, scroll: focusPreview });
}
function chooseInsertion(slot, trigger) {
  if (!canArrange()) return;
  shell.revealPicker(trigger);
  arrange.openAt(slot, trigger);
}
function mediaPatch(blockId, patch, focus, imported) {
  let model = project;
  if (imported && !model.assets.some(({ hash }) => hash === imported.meta.hash)) {
    const bytes = model.assets.reduce((sum, meta) => sum + meta.bytes, imported.meta.bytes);
    if (bytes > 122 * 1024 ** 2) throw new Error("Die Bilder in diesem Dossier sind zu umfangreich.");
    model = readDossier({ ...model, assets: [...model.assets, imported.meta] });
  }
  const next = changeBlock(model, { kind: "update", id: blockId, patch });
  if (imported && !assets.has(imported.meta.hash))
    assets.set(imported.meta.hash, imported.blob);
  mutate(next, { focus });
}
function previewUrl(blob) {
  const url = URL.createObjectURL(blob);
  previewUrls.push(url);
  return url;
}
async function importMedia(file, blockId, commit) {
  const storage = assets;
  const imported = await importRaster(file);
  if (!busy && assets === storage && project.blocks.some(({ id }) => id === blockId))
    commit(imported);
}
function render(focus) {
  cancelArrange();
  controls.start.hidden = Boolean(project);
  controls.workspace.hidden = !project;
  syncButtons();
  if (!project) return;
  controls.title.value = project.title;
  controls.title.dataset.savedValue = project.title;
  controls.blocks.replaceChildren();
  controls.blocks.toggleAttribute("data-empty", project.blocks.length === 0);
  syncUnloadProtection();
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  project.blocks.forEach((block, index) => {
    const li = element("li");
    li.id = "block-" + block.id;
    li.tabIndex = -1;
    li.dataset.blockId = block.id;
    li.dataset.blockIndex = index;
    li.dataset.blockType = block.type;
    li.setAttribute("aria-labelledby", li.id + "-heading");
    const head = element("div", undefined, "block-head"),
      actions = element("div", undefined, "actions");
    const caption = ["project", "table", "summary", "request", "contact", "budget"].includes(block.type) && block.title.trim()
      ? outlineBlockTitle(block, names[block.type]) : names[block.type];
    const move = (delta) =>
      moveBlock(block.id, index + delta + Number(delta > 0));
    const up = button("↑", () => move(-1), caption + " nach oben verschieben");
    const down = button(
      "↓",
      () => move(1),
      caption + " nach unten verschieben",
    );
    const firstBody = bodyStart(project.blocks);
    up.disabled = index <= firstBody;
    down.disabled = index < firstBody || index === project.blocks.length - 1;
    actions.append(
      up,
      down,
      button(
        "Duplizieren",
        () => {
          if (busy) return;
          const pending = uncommittedField();
          if (pending) {
            status("Korrigiere zuerst die ungültige Eingabe.", true);
            pending.focus();
            return;
          }
          const copyID = crypto.randomUUID();
          try {
            const next = changeBlock(project, { kind: "duplicate", id: block.id }, () => copyID);
            assertProjectTextSize(next);
            mutate(next, { focus: copyID });
          } catch (error) {
            status(error.message, true);
          }
        },
        caption + " duplizieren",
      ),
      button(
        "Entfernen",
        () =>
          canArrange() && edit(
            { kind: "delete", id: block.id },
            {
              focus:
                project.blocks[index + 1]?.id ??
                project.blocks[index - 1]?.id ??
                "element-tools",
            },
          ),
        caption + " entfernen",
      ),
    );
    const title = element("h3", index + 1 + ". " + caption);
    title.id = li.id + "-heading";
    const grip = element("span", undefined, "block-grip");
    if (index >= firstBody) {
      grip.dataset.blockGrip = "";
      grip.title = "Block verschieben";
      grip.append(arrangeIcon("grip"));
    } else {
      grip.classList.add("is-fixed");
      grip.title = "Titelseite bleibt vorn";
      grip.append(arrangeIcon("pin"));
    }
    grip.setAttribute("aria-hidden", "true");
    const sectionIcon = element("span", undefined, "block-icon");
    sectionIcon.append(arrangeIcon(block.type));
    if (index >= firstBody) {
      const menu = element("details", undefined, "block-menu");
      const opener = element("summary", "⋯");
      opener.setAttribute("aria-label", "Aktionen für " + caption);
      const contents = element("div", undefined, "block-menu-actions");
      up.textContent = "Nach oben";
      down.textContent = "Nach unten";
      Array.from(actions.children).forEach((item, i) => {
        item.dataset.action = ["up", "down", "duplicate", "remove"][i];
      });
      contents.append(...actions.children);
      menu.append(opener, contents);
      contents.addEventListener("click", () => { menu.open = false; });
      menu.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && menu.open) {
          event.preventDefault();
          menu.open = false;
          opener.focus();
        }
      });
      actions.append(menu);
    } else actions.replaceChildren();
    if (block.type !== "pageBreak") {
      const jump = button("Im PDF", () => jumpToPdf(block.id));
      jump.dataset.pdfJump = block.id;
      jump.title = "Im PDF zeigen";
      jump.replaceChildren(arrangeIcon("preview"));
      actions.prepend(jump);
    }
    actions.classList.add("block-controls");
    head.append(grip, sectionIcon, title, actions);
    li.append(head);
    const body = element("div", undefined, "fields");
    for (const [key, label] of Object.entries(fields))
      if (typeof block[key] === "string")
        addField(body, block, key, label, block[key]);
    if (index === 0 && block.type === "cover") {
      const titleField = body.querySelector("[id$='-title']");
      const inheritance = element("input");
      inheritance.type = "checkbox";
      inheritance.checked = !block.title.trim();
      const label = element("label", undefined, "cover-title-mode");
      label.append(inheritance, "Projektnamen verwenden");
      body.prepend(label);
      if (titleField) {
        const initial = () => { titleField.placeholder = project.title || "Projektname"; };
        initial();
        titleField.addEventListener("change", () => {
          inheritance.checked = !titleField.value.trim();
          initial();
        });
        inheritance.addEventListener("change", () => {
          if (!canArrange()) { inheritance.checked = !inheritance.checked; return; }
          mutate(setCoverTitleInheritance(project, inheritance.checked), { focus: block.id + "-title" });
        });
      }
    }
    structuredFields(body, block, {
      wordProtection, setDraftIssue, getDraftIssue: (key) => draftIssues.get(key),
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
      rememberContact: (runs) => {
        if (!canArrange()) return;
        if (!saveContactDefault(runs)) status("Die Kontaktvorgabe konnte auf diesem Gerät nicht gespeichert werden.", true);
        else status(runText(runs).trim() ? "Kontaktperson als Vorgabe gespeichert." : "Kontaktvorgabe entfernt.");
      },
    });
    if (block.photos || block.type === "contents") {
      collectionFields(body, block, {
        assets, previewUrl,
        add: files => imageDrop.addGallery(block, files),
        current: () => project.blocks.find(item => item.id === block.id),
        update: (patch, focus) => edit({ kind: "update", id: block.id, patch }, { redraw: !!focus, focus }),
      });
    }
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
        mediaPatch(block.id, { image: placement }, focus, imported);
      };
      imageFields(body, block, {
        fullPage: project.blocks[0]?.id === block.id && block.type === "cover",
        assets,
        library: project.assets,
        attach: (file) => importMedia(file, block.id, (imported) =>
          select(imported.meta.hash, block.id + "-picture-file", imported)),
        place: (hash, focus) => select(hash, focus),
        change: (image) =>
          edit(
            { kind: "update", id: block.id, patch: { image } },
            { redraw: false },
          ),
        error: (message) => status(message, true),
        previewUrl,
      });
    }
    if (block.logos) {
      const activeLogos = () => project.blocks.find(({ id }) => id === block.id).logos;
      const addLogo = (hash, focus, imported) => {
        const logos = activeLogos();
        if (logos.some(({ asset }) => asset === hash))
          throw new Error("Dieses Logo ist hier schon enthalten.");
        mediaPatch(block.id, { logos: [...logos, { asset: hash, alt: "" }] }, focus, imported);
      };
      logoFields(body, block, {
        assets, library: project.assets, previewUrl,
        attach: (file) => importMedia(file, block.id, (imported) =>
          addLogo(imported.meta.hash, block.id + "-logo-file", imported)),
        place: (hash, focus) => addLogo(hash, focus),
        update: (index, alt) => edit({
          kind: "update", id: block.id,
          patch: { logos: activeLogos().map((logo, i) => i === index ? { ...logo, alt } : logo) },
        }, { redraw: false }),
        remove: (index) => edit({
          kind: "update", id: block.id,
          patch: { logos: activeLogos().filter((_, i) => i !== index) },
        }, { focus: block.id + "-logo-file" }),
        error: (message) => status(message, true),
      });
    }
    flowFields(body, block, {
      current: () => project.blocks.find(({ id }) => id === block.id),
      patch: (patch) => edit({ kind: "update", id: block.id, patch }, { redraw: false }),
    });
    li.append(body);
    if (index < project.blocks.length - 1) {
      const insertion = button("+", () => chooseInsertion(index + 1, insertion), "Nach «" + caption + "» einfügen");
      insertion.className = "insert-slot";
      insertion.id = "insert-after-" + block.id;
      insertion.setAttribute("aria-pressed", "false");
      li.append(insertion);
    }
    controls.blocks.append(li);
  });
  renderOutline();
  syncPdfJumps();
  if (focus === "element-tools") document.querySelector(".block-dock button").focus();
  else if (focus) { if ($(focus)) $(focus).focus(); else outline.focusBlock(focus); }
}
function replace(model, media = new Map()) {
  draftIssues.clear();
  pdf.setSuspended(false);
  $("pdf-draft-note").hidden = true;
  shell.showPane("editor");
  project = ensureFirstCover(model);
  assets = media;
  undo.length = redo.length = 0;
  shell.dismissPicker();
  render();
  controls.title.focus();
  scheduleSave();
}
function canArrange() {
  if (!project || busy) return false;
  const invalid = uncommittedField();
  if (!invalid) return true;
  status("Korrigiere zuerst die ungültige Eingabe.", true);
  invalid.focus();
  return false;
}
function addBlock(type, slot = project?.blocks.length) {
  if (!canArrange() || !(blockTypes.includes(type) || Object.hasOwn(dossierToolNames, type))) return;
  const block = applyStandard(createDossierBlock(type));
  if (block.type === "contact") block.runs = readContactDefault();
  if (type === "cover" && bodyStart(project.blocks)) {
    $(project.blocks[0].id + "-title")?.focus();
    return;
  }
  const id = crypto.randomUUID();
  try {
    slot = blockInsertionSlot(project.blocks, block.type, slot);
    const next = changeBlock(project, {
      kind: "add",
      ...(slot > 0 ? { id: project.blocks[slot - 1].id } : { atStart: true }),
      block,
    }, () => id);
    assertProjectTextSize(next);
    shell.afterInsertion();
    mutate(next, { focus: id });
  } catch (error) {
    status(error.message, true);
  }
}
function moveBlock(id, slot) {
  if (!canArrange()) return;
  const source = project.blocks.findIndex((block) => block.id === id),
    start = bodyStart(project.blocks);
  if (source < start) return;
  const index = moveIndex(project.blocks.length, source, Math.max(start, slot));
  if (index === null) return;
  edit({ kind: "move", id, index }, { focus: id });
}
// Desktop files use native drop; element reordering uses pointer events.
imageDrop = bindImageDrop({
  editor: controls.blocks.closest(".editor-content"), list:controls.blocks,
  model: () => project, media: () => assets, canArrange, mutate, status,
  undo: () => step(undo, redo),
});
outline = bindOutline({
  list: controls.outline, blocks: controls.blocks, names,
  pageFor: (id) => pdf.getPosition(id)?.page,
  jump: jumpToPdf,
  onActiveChange: id => {
    arrange?.refreshContext();
    inspector?.(project?.blocks.find(block => block.id === id));
  },
});
controls.outline.addEventListener("click", (event) => {
  const entry = event.target.closest(".outline-edit");
  if (entry) {
    shell.afterInsertion();
    shell.showPane("editor");
    const id = entry.closest("[data-outline-id]")?.dataset.outlineId;
    if (id && pdf.getPosition(id)) jumpToPdf(id, false);
  }
}, true);
arrange = bindArrange({
  tools: $("element-tools"), list: controls.blocks, names: { ...names, ...dossierToolNames },
  identity: () => busy ? null : project?.id,
  placement: (operation, slot) => operation.type
    ? blockInsertionSlot(project.blocks, createDossierBlock(operation.type).type, slot)
    : Math.max(bodyStart(project.blocks), slot),
  add: addBlock, move: moveBlock,
  picker: $("element-picker"), search: $("element-search"), context: $("element-context"), append: $("element-append"), endTrigger: $("insert-end"),
  getContext: () => ({activeId:outline.activeId(), blocks:project?.blocks ?? []}),
});
const cancelArrange = arrange.clear;
$("insert-end").addEventListener("click", () => chooseInsertion(project?.blocks.length, $("insert-end")));
for (const [id, icon] of Object.entries({
  undo: "undo", redo: "redo", "find-open": "find",
  "document-settings": "settings", "fonts-open": "title",
  "preview-jump": "preview", "paste-open": "paste",
})) {
  const control = $(id), label = control.textContent.trim();
  control.setAttribute("aria-label", label);
  control.title = label;
  control.classList.add("workspace-action");
  control.replaceChildren(arrangeIcon(icon));
}
controls.title.addEventListener("change", () => {
  try {
    mutate(renameProject(project, controls.title.value), {
      redraw: false,
    });
    controls.title.dataset.savedValue = project.title;
    const coverName = $(project.blocks[0]?.id + "-title");
    if (coverName) coverName.placeholder = coverTitleForProject(project, project.blocks[0]);
  } catch (error) {
    status(error.message, true);
  }
});
const documentDialog = $("document-dialog");
const printControls = bindPrintSettings();
let defaultsDialog = false;
function openSettings(defaults = false) {
  defaultsDialog = defaults;
  const settings = defaults ? readProjectDefaults() : project?.settings;
  if (!settings) return;
  $("document-title").textContent = defaults ? "Einstellungen für neue Dossiers" : "Dokumenteinstellungen";
  printControls.fill(settings.print);
  const { enabled, headings, exceptions } = settings.hyphenation;
  $("hyphen-enabled").checked = enabled;
  $("hyphen-headings").checked = headings;
  $("hyphen-exceptions").value = formatExceptions(exceptions);
  $("hyphen-exceptions").removeAttribute("aria-invalid");
  $("hyphen-error").textContent = "";
  documentDialog.showModal();
}
$("document-settings").addEventListener("click", () => openSettings());
$("document-cancel").addEventListener("click", () => documentDialog.close());
$("document-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const print = printControls.read();
  if (!print) return;
  try {
    const before = defaultsDialog ? readProjectDefaults() : project.settings;
    const next = {
      print,
      hyphenation: {
        ...before.hyphenation,
        enabled: $("hyphen-enabled").checked,
        headings: $("hyphen-headings").checked,
        exceptions: parseExceptions($("hyphen-exceptions").value),
      },
    };
    if (JSON.stringify(before) !== JSON.stringify(next)) {
      if (defaultsDialog) {
        if (!writeProjectDefaults(undefined, next)) throw Error("Einstellungen konnten in diesem Browser nicht gespeichert werden.");
      } else mutate(readDossier({ ...project, settings: next }), { redraw:false });
    }
    documentDialog.close();
  } catch (error) {
    $("hyphen-error").textContent = error.message;
    $("hyphen-exceptions").setAttribute("aria-invalid", "true");
    $("hyphen-exceptions").focus();
  }
});
bindFind({ current: () => project, names, fields, commit: mutate, pendingField: uncommittedField });
bindPaste({
  names,
  apply: (blocks) => {
    if (!project || busy || uncommittedField())
      throw new Error("Korrigiere zuerst die ungültige Eingabe im Dossier.");
    const next = appendBlocks(project, blocks);
    const id = next.blocks[project.blocks.length].id;
    mutate(next, { focus: id });
    return id;
  },
  focus: (id) => $("block-" + id)?.focus(),
});
controls.undo.addEventListener("click", () => step(undo, redo));
controls.redo.addEventListener("click", () => step(redo, undo));
controls.new.addEventListener("click", () => {
  if (project) {
    controls["new-dialog"].returnValue = "";
    $("replace-warning").hidden = persisted === state && !uncommittedField();
    controls["new-dialog"].showModal();
  } else controls.start.querySelector("[data-recipe]").focus();
});
controls["new-dialog"].addEventListener("close", () => {
  if (controls["new-dialog"].returnValue !== "confirm") return;
  controls.workspace.hidden = true;
  controls.start.hidden = false;
  controls.start.querySelector("[data-recipe]").focus();
});
standardTitles();
inspector = bindInspector({ shell, arrange, outline, names, status, canArrange,
  current: () => project?.blocks.find(block => block.id === outline.activeId()),
});
$("start-open").onclick = () => controls.open.click();
bindTemplates({
  status, canArrange, current: () => project,
  snapshot: () => encodeDossier(project, currentMedia()),
  open: async file => {
    if (busy || !ready || controls.start.hidden) return;
    busy = true;
    syncButtons();
    try {
      const { model, assets } = await decodeDossier(file);
      await pending;
      const contact = readContactDefault();
      const blocks = model.blocks.map(block => block.type === "contact" && contact.length
        ? { ...block, runs: contact } : block);
      replace(readDossier({ ...model, blocks, id: crypto.randomUUID() }), assets);
    } finally { busy = false; syncButtons(); }
  },
});
fileUI = bindProjectUI({
  controls, current: () => project, canEnter: () => ready && !busy,
  replace: model => replace(readDossier({ ...model, blocks: model.blocks.map(applyStandard) })),
  download: downloadProject, openDefaults: () => openSettings(true),
});
controls.open.addEventListener("click", () => controls.file.click());
controls.file.addEventListener("change", async () => {
  const file = controls.file.files[0];
  controls.file.value = "";
  if (!file || busy) return;
  if (
    project &&
    !window.confirm(
      persisted < state || uncommittedField()
        ? "Der aktuelle Entwurf enthält nicht gesicherte Änderungen. Trotzdem eine andere Datei öffnen?"
        : "Die geöffnete Datei ersetzt den aktuellen Browserentwurf. Möchtest du fortfahren?",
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
    // A valid input file is already a durable copy of this exact state.
    persisted = state;
    syncUnloadProtection();
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    syncButtons();
  }
});
const fileOptions = $("file-options-dialog");
const filename = $("project-filename");
$("project-options").addEventListener("click", () => {
  filename.value = projectFilename(project.title).slice(0, -".dossier".length);
  fileOptions.showModal();
  filename.select();
});
$("file-options-cancel").addEventListener("click", () => fileOptions.close());
$("file-options-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const duplicate = event.submitter?.value === "copy";
  const fileTitle = filename.value;
  fileOptions.close();
  void downloadProject(fileTitle, duplicate);
});
controls.save.addEventListener("click", () => downloadProject(project.title));

async function downloadProject(fileTitle, duplicate = false) {
  if (!project || busy) return;
  const field = uncommittedField();
  if (field) {
    field.focus();
    status("Prüfe zuerst die markierte Eingabe. Sie ist noch nicht gespeichert.", true);
    return;
  }
  busy = true;
  syncButtons();
  try {
    const model = duplicate ? copyProject(project, fileTitle) : project;
    const file = await encodeDossier(model, currentMedia());
    const href = URL.createObjectURL(file),
      link = element("a");
    link.href = href;
    link.download = projectFilename(duplicate ? model.title : fileTitle);
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 15000);
    // A download request is not proof that the browser finished writing a file.
    status(duplicate
      ? "Download der Kopie gestartet. Dein aktueller Entwurf bleibt offen."
      : "Download der Projektdatei gestartet.");
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    syncButtons();
  }
}
function uncommittedField() {
  let first;
  for (const field of editedFields) {
    if (!field.isConnected || field.value === field.dataset.savedValue)
      editedFields.delete(field);
    else first ??= field;
  }
  return first;
}
function warnBeforeUnload(event) {
  if (persisted < state || uncommittedField()) {
    event.preventDefault();
    event.returnValue = true;
  }
}
let unloadProtection = false;
function syncUnloadProtection() {
  const needed = persisted < state || Boolean(uncommittedField());
  if (needed === unloadProtection) return;
  unloadProtection = needed;
  if (needed) addEventListener("beforeunload", warnBeforeUnload);
  else removeEventListener("beforeunload", warnBeforeUnload);
}
for (const event of ["input", "change"])
  controls.workspace.addEventListener(event, ({ target }) => {
    if (target.dataset.savedValue === undefined) return;
    editedFields.add(target);
    syncPdfSuspension();
    queueMicrotask(syncUnloadProtection);
  });
syncButtons();
let upgradedCover = false;
try {
  const draft = await loadDraft();
  if (draft) {
    ({ assets, revision } = draft);
    project = ensureFirstCover(draft.model);
    upgradedCover = project !== draft.model;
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
  if (upgradedCover) scheduleSave();
  else if (project) pdf.onChange(project);
}
