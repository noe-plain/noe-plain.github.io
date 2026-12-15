import assert from "node:assert/strict";
import { test } from "node:test";
import { newDossier } from "./dossier-model.mjs";
import { projectFilename, copyProject } from "./dossier-save.mjs";

test("filename does not repeat extensions or introduce paths", () => {
  assert.equal(projectFilename(" ../Frühjahr.dossier.dossier "), "-Frühjahr.dossier");
  assert.equal(projectFilename("CON"), "Dossier CON.dossier");
  assert.equal(projectFilename(" ... "), "Dossier.dossier");
  assert.equal(projectFilename("P:\\Probe\u202e.txt"), "P--Probe-.txt.dossier");
});
test("duplicate keeps its blocks and settings but receives an independent identity", () => {
  const original = newDossier("short");
  original.title = "Frühjahr";
  const copy = copyProject(original, "Frühjahr.dossier");
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.title, "Frühjahr – Kopie");
  assert.equal(original.title, "Frühjahr");
  assert.deepEqual(copy.blocks, original.blocks);
  assert.deepEqual(copy.settings, original.settings);
  assert.equal(copyProject(original, "Herbst").title, "Herbst");
});
