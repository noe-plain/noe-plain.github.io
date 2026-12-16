import assert from "node:assert/strict";
import test from "node:test";
import { moveIndex, toolGroups } from "./editor-arrange.mjs";
import { blockTypes, changeBlock, newDossier } from "./dossier-model.mjs";

test("each supported block appears in exactly one toolbox group", () => {
  const names = toolGroups.flatMap(([, types]) => types);
  assert.deepEqual(names.sort(), [...blockTypes].sort());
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
