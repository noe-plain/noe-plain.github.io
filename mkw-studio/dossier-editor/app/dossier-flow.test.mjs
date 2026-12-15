import { test } from "node:test";
import assert from "node:assert/strict";
import { canAdjustFlow, changeBlock, newDossier, readDossier } from "./dossier-model.mjs";
import { preflight } from "./dossier-preflight.mjs";

test("legacy breaks still read as soft; hard persists only when explicitly authored", () => {
  const before = readDossier({
    ...newDossier("blank"), title: "Sichtbarer Titel",
    blocks: [{id:"one", type:"pageBreak"}, {id:"two", type:"pageBreak", mode:"hard"}],
  });
  assert.equal(before.blocks[0].mode, "soft");
  assert.equal(before.blocks[1].mode, "hard");
  assert.equal(preflight(before, () => true).some((item) => item.code === "hard-blank"), false);
  const after = changeBlock(before, {kind:"update", id:"one", patch:{mode:"hard"}});
  assert.deepEqual(preflight(after, () => true).map(({code,blockId}) => [code,blockId]), [["hard-blank", "two"]]);
  assert.throws(() => changeBlock(before, {kind:"update", id:"one", patch:{mode:"bad"}}));
});

test("layout warning is attached only to measured existing block IDs", () => {
  const project = readDossier({
    ...newDossier("blank"), title: "Sichtbarer Titel",
    blocks: [{id:"one", type:"paragraph", runs:[{text:"Inhalt"}], flow:{keepTogether:true}}],
  });
  assert.deepEqual(preflight(project, () => true), []);
  assert.deepEqual(preflight(project, () => true, {split:["one", "unknown", "one"]}).map(({severity,blockId}) => [severity,blockId]), [["warning", "one"]]);
  assert.equal(canAdjustFlow("budget"), false);
  assert.equal(canAdjustFlow("heading"), true);
});
