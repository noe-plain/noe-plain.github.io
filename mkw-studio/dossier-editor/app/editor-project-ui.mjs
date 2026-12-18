import { ensureFirstCover, newDossier, readDossier, readRichRuns } from "./dossier-model.mjs";

const defaultsKey = "mkw-dossier-project-defaults-v1";
const maxDefaultsLength = 48_000;

function canonicalSettings(settings) {
  const model = newDossier("blank", () => "defaults-project");
  return readDossier({ ...model, settings }).settings;
}

export function readProjectDefaults(storage) {
  try {
    const value = (storage ?? globalThis.localStorage)?.getItem(defaultsKey);
    if (typeof value === "string" && value.length <= maxDefaultsLength)
      return canonicalSettings(JSON.parse(value));
  } catch {
    // Unavailable storage and older invalid values use the built-in defaults.
  }
  return canonicalSettings();
}

export function writeProjectDefaults(storage, settings) {
  const value = JSON.stringify(canonicalSettings(settings));
  if (value.length > maxDefaultsLength) return false;
  try {
    const target = storage ?? globalThis.localStorage;
    if (!target) return false;
    target.setItem(defaultsKey, value);
    return true;
  } catch {
    return false;
  }
}

const contactDefaultKey = "mkw-dossier-contact-default-v1";
const maxContactDefaultLength = 32_000;

export function readContactDefault(storage) {
  try {
    const value = (storage ?? globalThis.localStorage)?.getItem(contactDefaultKey);
    if (typeof value === "string" && value.length <= maxContactDefaultLength) return readRichRuns(JSON.parse(value));
  } catch { /* Invalid or inaccessible local data does not prevent editing. */ }
  return [];
}

export function saveContactDefault(runs, storage) {
  try {
    const checked = readRichRuns(runs);
    const value = JSON.stringify(checked.some((run) => run.text?.trim()) ? checked : []);
    const target = storage ?? globalThis.localStorage;
    if (!target || value.length > maxContactDefaultLength) return false;
    target.setItem(contactDefaultKey, value);
    return true;
  } catch { return false; }
}

export function projectFromRecipe(recipe, settings, makeID, contact = []) {
  const model = newDossier(recipe, makeID);
  const blocks = model.blocks.map((block) => block.type === "contact" && contact.length
    ? { ...block, runs: contact }
    : block);
  return readDossier({ ...model, blocks, ...(settings ? { settings } : {}) });
}

export function coverTitleForProject(project, cover) {
  return (cover?.title ?? "").trim() ? cover.title : (project.title ?? "");
}

export function renameProject(project, title) {
  return readDossier({ ...project, title });
}

export function setCoverTitleInheritance(project, inherit, makeID) {
  const model = ensureFirstCover(project, makeID);
  const [cover, ...body] = model.blocks;
  const title = inherit ? "" : (cover.title?.trim() ? cover.title : model.title);
  return readDossier({ ...model, blocks: [{ ...cover, title }, ...body] });
}

export function bindProjectUI({
  controls, canEnter, current, replace, download, confirmReplace = () => true,
  openDefaults, getDefaults = () => readProjectDefaults(), getContactDefault = () => readContactDefault(),
  document: doc = globalThis.document,
}) {
  const resume = doc.getElementById("resume-draft");
  const defaults = doc.getElementById("recipe-defaults");
  const beforeReplace = doc.getElementById("new-dialog-download");
  const menu = doc.getElementById("file-menu");
  let choosing = false;

  function sync() {
    if (resume) resume.hidden = !current();
    if (beforeReplace) beforeReplace.disabled = !current() || !canEnter();
  }

  controls.start.addEventListener("click", async (event) => {
    const recipe = event.target.closest("[data-recipe]")?.dataset.recipe;
    if (!recipe || !canEnter() || choosing) return;
    choosing = true;
    try {
      if (await confirmReplace() && canEnter())
        replace(projectFromRecipe(recipe, getDefaults(), undefined, getContactDefault()));
    } finally {
      choosing = false;
      sync();
    }
  });
  resume?.addEventListener("click", () => {
    if (!current() || !canEnter()) return;
    controls.workspace.hidden = false;
    controls.start.hidden = true;
    controls.title.focus();
  });
  defaults?.addEventListener("click", () => {
    if (canEnter()) openDefaults();
  });
  beforeReplace?.addEventListener("click", () => {
    const project = current();
    if (!project || !canEnter()) return;
    // Close the modal before validating the previous draft's editable fields.
    controls["new-dialog"].close("download");
    void download(project.title);
  });
  menu?.addEventListener("click", (event) => {
    const action = event.target.closest("button:not(:disabled)");
    if (!action) return;
    const returnFocus = menu.contains(doc.activeElement);
    menu.open = false;
    if (returnFocus) menu.querySelector("summary")?.focus();
  });
  if (menu) {
    const dismissOutside = event => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    };
    doc.addEventListener("pointerdown", dismissOutside);
    doc.addEventListener("focusin", dismissOutside);
  }
  menu?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    event.preventDefault();
    menu.open = false;
    menu.querySelector("summary")?.focus();
  });
  sync();
  return { sync };
}
