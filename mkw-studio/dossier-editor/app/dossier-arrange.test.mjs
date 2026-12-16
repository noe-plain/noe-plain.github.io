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
  const before = newDossier("short", id);
  const after = changeBlock(before, { kind: "add", atStart: true, block: { type: "heading" } }, id);
  assert.equal(after.blocks[0].type, "heading");
  assert.deepEqual(after.blocks.slice(1), before.blocks);
});
