import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, defaultAccent, printPalette, readPrintSettings } from "./dossier-design.mjs";
import { newDossier, readDossier } from "./dossier-model.mjs";
import { pdfData } from "./dossier-pdf.mjs";
import { preflight } from "./dossier-preflight.mjs";

test("conservative contrast considers printed tints, is not rounded before checking and rejects unsafe inputs", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#000000", "#000000"), 1);
  assert.ok(contrastRatio("#767676", "#ffffff") >= 4.5);
  assert.equal(printPalette("#767676").allowed, false);
  assert.equal(printPalette("#ffe551").allowed, false);
  assert.equal(printPalette("#26466b").allowed, true);
  assert.equal(printPalette("#792e43").allowed, true);
  assert.throws(() => readPrintSettings({ accent: "xabcdef" }), /Hex/);
  assert.throws(() => readPrintSettings({ accent: "#abcdef" }), /zu hell/);
  assert.throws(() => readPrintSettings({ pageNumbers: "false" }), /Ja-\/Nein/);
  assert.deepEqual(readPrintSettings({ accent: " 792E43 ", showCredits: false }),
    { accent: "#792e43", pageNumbers: true, showCredits: false });
});

test("legacy colours and labels stay unchanged, hidden credit is preserved and only output flag changes", () => {
  const original = newDossier("blank");
  assert.deepEqual(original.settings.print, { accent: defaultAccent, pageNumbers: true, showCredits: true });
  assert.deepEqual(printPalette(defaultAccent).palette, {
    accent: "#28523a", angle: "#edf2ed", panel: "#f0f5f0", border: "#d3ddd3",
  });
  const next = readDossier({
    ...original, title:"Projekt", settings:{ print: { accent: "#792e43", pageNumbers: false, showCredits: false } },
    blocks:[{ type:"cover", id:"cover", recipient:"Förderstelle", credit:"Name" }],
  });
  const doc = pdfData(next);
  assert.equal(doc.blocks[0].recipient, "Förderstelle");
  assert.equal(doc.blocks[0].credit, "Name");
  assert.equal(doc.print.pageNumbers, false);
  assert.equal(doc.print.showCredits, false);
  assert.deepEqual(preflight(next, () => true).map(({code}) => code), ["credits-hidden"]);
});
