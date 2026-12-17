import assert from "node:assert/strict";
import test from "node:test";
import { moveIndex, toolGroups } from "./editor-arrange.mjs";
import { blockTypes, changeBlock, newDossier, createDossierBlock, dossierToolNames, ensureFirstCover } from "./dossier-model.mjs";

test("each supported block appears in exactly one toolbox group", () => {
  const names = toolGroups.flatMap(([, types]) => types);
  assert.deepEqual(names.sort(), [...blockTypes, ...Object.keys(dossierToolNames)].sort());
});

test("drop slots use the final list index; adjacent no-ops are ignored", () => {
  assert.equal(moveIndex(4, 3, 0), 0);
  assert.equal(moveIndex(4, 0, 4), 3);
  assert.equal(moveIndex(4, 1, 3), 2);
  assert.equal(moveIndex(4, 1, 1), null);
  assert.equal(moveIndex(4, 1, 2), null);
  assert.equal(moveIndex(4, -1, 0), null);
  assert.equal(moveIndex(4, 0, 5), null);
});

test("toolbox insertion before the first block preserves existing identities", () => {
  let nextId = 0;
  const id = () => "block-" + ++nextId;
  const before = changeBlock(newDossier("blank", id), { kind: "add", block: { type: "paragraph" } }, id);
  const after = changeBlock(before, { kind: "add", atStart: true, block: { type: "heading" } }, id);
  assert.equal(after.blocks[0].type, "heading");
  assert.deepEqual(after.blocks.slice(1), before.blocks);
});

test("the full-bleed cover stays first while body blocks can move below it", () => {
  let seq = 0;
  const id = () => "cover-test-" + ++seq;
  const doc = newDossier("short", id);
  const [cover, summary, request] = doc.blocks;
  const inserted = changeBlock(doc, { kind: "add", atStart: true, block: { type: "heading" } }, id);
  assert.equal(inserted.blocks[0].id, cover.id);
  assert.equal(inserted.blocks[1].type, "heading");
  const moved = changeBlock(doc, { kind: "move", id: request.id, index: 0 });
  assert.deepEqual(moved.blocks.map(b => b.id).slice(0, 3), [cover.id, request.id, summary.id]);
  assert.deepEqual(changeBlock(doc, { kind: "move", id: cover.id, index: 2 }), doc);
  const addedCover = changeBlock(
    changeBlock(newDossier("blank", id), { kind: "add", block: { type: "paragraph" } }, id),
    { kind: "add", block: { type: "cover" } }, id);
  assert.deepEqual(addedCover.blocks.map(b => b.type), ["cover", "paragraph"]);
});

test("new full recipe contains editable native blocks, without migrating legacy projects", () => {
  let i = 0;
  const id = () => "recipe-" + ++i;
  const full = newDossier("full", id);
  assert.equal(full.blocks[1].title, "Management Summary");
  assert.equal(full.blocks[1].showHeader, false);
  assert.equal(full.blocks[2].title, "Ausgangslage");
  assert.equal(full.blocks.find(block => block.type === "budget").title, "Budget und Finanzierungsplan");
  assert.ok(full.blocks.find(block => block.type === "budget").finance);
  assert.equal(createDossierBlock("request").title, "Antrag");
  const legacy = changeBlock(newDossier("blank", id), {
    kind: "add", block: { type: "table", columns: ["A"], rows: [["B"]] },
  }, id);
  assert.equal(legacy.blocks[0].showHeader, true);
  assert.deepEqual(legacy.blocks[0].rows, [["B"]]);
});

test("PDF caret follows the authored text through PDF page boundaries", async () => {
  const { comparableText, scanTextPage } = await import("./editor-pdf-viewer.mjs");
  assert.equal(comparableText("Bühnen-\nﬂäche"), "buhnenflache");
  const source = comparableText("Klangspuren gehen weiter am nächsten Tag.");
  const first = scanTextPage(comparableText("Zwischentitel Klangspuren gehen"), source, 0, 25);
  assert.equal(first.count, comparableText("Klangspuren gehen").length);
  const next = scanTextPage(comparableText("weiter am nächsten Tag. 2"), source, first.count, 25);
  assert.equal(next.index, 25-first.count);
});

test("legacy editor projects gain a fixed cover once without changing their body", () => {
  let n = 0;
  const id = () => "import-" + ++n;
  const legacy = changeBlock(newDossier("blank", id), { kind: "add", block: { type: "paragraph", runs:[{text:"Bleibt erhalten"}] } }, id);
  const upgraded = ensureFirstCover(legacy, id);
  assert.equal(upgraded.blocks[0].type, "cover");
  assert.deepEqual(upgraded.blocks.slice(1), legacy.blocks);
  assert.equal(ensureFirstCover(upgraded, id), upgraded);
  for (const kind of ["delete", "duplicate"])
    assert.deepEqual(changeBlock(upgraded, { kind, id:upgraded.blocks[0].id }), upgraded);
});

test("palette indexing accepts plain and accented Swiss-German queries", async () => {
  const { elementSearchTerms } = await import("./editor-arrange.mjs");
  assert.deepEqual(elementSearchTerms("  ÜBERsicht SÜSSe   Texte "), ["ubersicht", "susse", "texte"]);
  assert.deepEqual(elementSearchTerms("Maße"), ["masse"]);
  assert.deepEqual(elementSearchTerms("   "), []);
});

test("context insertion follows the active block and keeps the first cover pinned", async () => {
  const { insertionContext } = await import("./editor-arrange.mjs");
  const [cover, intro, detail] = [
    { id: "cover", type: "cover" },
    { id: "intro", type: "summary" },
    { id: "detail", type: "paragraph" },
  ];
  const blocks = [cover, intro, detail];
  assert.deepEqual(insertionContext(blocks, "intro"), { slot: 2, append: false, block: intro });
  assert.deepEqual(insertionContext(blocks, "missing"), { slot: 3, append: true, block: null });
  assert.deepEqual(insertionContext(blocks, "intro", { append: true }), {
    slot: 3, append: true, block: null,
  });
  assert.deepEqual(insertionContext(blocks, null, { slot: 0, beforeId: "cover" }), {
    slot: 1, append: false, block: cover,
  });
  assert.deepEqual(insertionContext([cover, detail, intro], null, {
    slot: 2, afterId: "intro", beforeId: "detail",
  }), { slot: 3, append: false, block: intro });
  assert.deepEqual(insertionContext([cover, detail], null, {
    slot: 2, afterId: "intro", beforeId: "detail",
  }), { slot: 1, append: false, block: cover });
});
