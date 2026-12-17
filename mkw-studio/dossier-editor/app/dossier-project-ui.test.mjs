import assert from "node:assert/strict";
import test from "node:test";
import { bindProjectUI, coverTitleForProject, projectFromRecipe, readContactDefault, readProjectDefaults, saveContactDefault, renameProject, setCoverTitleInheritance, writeProjectDefaults } from "./editor-project-ui.mjs";

function ids() {
  let i = 0;
  return () => "test-" + ++i;
}
function storage() {
  let data;
  return {
    getItem: () => data,
    setItem: (_id, value) => { data = value; },
  };
}

test("new recipes use independent validated defaults without changing existing drafts", () => {
  const db = storage();
  const existing = projectFromRecipe("blank", undefined, ids());
  assert.equal(writeProjectDefaults(db, {
    print: { pageNumbers: false, showCredits: false },
    hyphenation: { minWord: 10, enabled: false, headings: true },
  }), true);
  const next = projectFromRecipe("short", readProjectDefaults(db), ids());
  assert.equal(next.settings.print.pageNumbers, false);
  assert.equal(next.settings.print.showCredits, false);
  assert.equal(next.settings.hyphenation.minWord, 10);
  assert.equal(next.settings.hyphenation.enabled, false);
  assert.equal(next.settings.hyphenation.headings, true);
  assert.equal(existing.settings.print.pageNumbers, true);
  assert.equal(existing.settings.hyphenation.minWord, 7);
  next.settings.hyphenation.minWord = 12;
  assert.equal(readProjectDefaults(db).hyphenation.minWord, 10);
});
test("corrupt, oversized and inaccessible preferences fall back safely", () => {
  const reference = readProjectDefaults({});
  for (const value of ["broken json", '{"print":{"showCredits":"no"}}', '{"hyphenation":{"minWord":100}}', " ".repeat(48_001)]) {
    assert.deepEqual(readProjectDefaults({ getItem: () => value }), reference);
  }
  const blocked = { getItem() { throw new Error("Blocked"); }, setItem() { throw new Error("Blocked"); } };
  assert.deepEqual(readProjectDefaults(blocked), reference);
  assert.equal(writeProjectDefaults(blocked, reference), false);
});
test("project names and opt-in cover overrides remain separate including legacy same-title covers", () => {
  for (const storedTitle of ["", "Künstlerischer Untertitel", "Alter Name"]) {
    const project = renameProject(projectFromRecipe("short", undefined, ids()), "Alter Name");
    project.blocks[0].title = storedTitle;
    const renamed = renameProject(project, "Neuer Projektname");
    assert.equal(renamed.blocks[0].title, storedTitle);
    assert.equal(coverTitleForProject(renamed, renamed.blocks[0]), storedTitle || "Neuer Projektname");
    const inherited = setCoverTitleInheritance(renamed, true);
    assert.equal(inherited.blocks[0].title, "");
    const custom = setCoverTitleInheritance(inherited, false);
    assert.equal(custom.blocks[0].title, "Neuer Projektname");
    assert.equal(coverTitleForProject(renameProject(custom, "Dritter Name"), custom.blocks[0]), "Neuer Projektname");
  }
});
test("start actions retain or explicitly replace the open draft", async () => {
  const start = new EventTarget(), resume = new EventTarget(), defaults = new EventTarget(), downloadButton = new EventTarget();
  let draft = { title: "Alter Entwurf" }, downloaded, closed, opened = 0, focused = 0, allowed = false;
  const doc = {
    getElementById(id) { return ({ "resume-draft": resume, "recipe-defaults": defaults, "new-dialog-download": downloadButton })[id] ?? null; },
  };
  const workspace = { hidden: true };
  const bindings = bindProjectUI({
    document: doc,
    controls: { start, workspace, title: { focus() { focused++; } }, "new-dialog": { close(value) { closed = value; } } },
    current: () => draft,
    replace: (next) => { draft = next; },
    download: (title) => { downloaded = title; },
    openDefaults: () => { opened++; },
    canEnter: () => true,
    confirmReplace: () => allowed,
    getDefaults: () => readProjectDefaults({}),
  });
  const recipe = () => {
    const click = new Event("click");
    Object.defineProperty(click, "target", { value: { closest: () => ({ dataset: { recipe: "short" } }) } });
    start.dispatchEvent(click);
  };
  recipe();
  await Promise.resolve();
  assert.equal(draft.title, "Alter Entwurf");
  defaults.dispatchEvent(new Event("click"));
  assert.equal(opened, 1);
  resume.dispatchEvent(new Event("click"));
  assert.equal(focused, 1);
  assert.equal(workspace.hidden, false);
  downloadButton.dispatchEvent(new Event("click"));
  assert.equal(closed, "download");
  assert.equal(downloaded, "Alter Entwurf");
  allowed = true;
  recipe();
  await Promise.resolve();
  assert.equal(draft.recipe, "short");
  draft = null;
  bindings.sync();
  assert.equal(resume.hidden, true);
  assert.equal(downloadButton.disabled, true);
});

test("contact defaults are saved locally, copied into new recipes and never rewrite existing documents", () => {
  const db = storage();
  const first = [{ text: "Name" }, { break: "soft" }, { text: "team@example.org", href: "mailto:team@example.org" }];
  assert.equal(saveContactDefault(first, db), true);
  const next = projectFromRecipe("short", undefined, ids(), readContactDefault(db));
  assert.deepEqual(next.blocks.at(-1).runs, first);
  assert.equal(saveContactDefault([{ text: "Andere Person" }], db), true);
  assert.deepEqual(next.blocks.at(-1).runs, first);
  assert.equal(projectFromRecipe("full", undefined, ids(), readContactDefault(db)).blocks.at(-1).runs[0].text, "Andere Person");
  assert.equal(saveContactDefault([{ text: "Unsafe", href: "javascript:unsafe" }], db), false);
  assert.equal(saveContactDefault([], db), true);
  assert.deepEqual(readContactDefault(db), []);
});
