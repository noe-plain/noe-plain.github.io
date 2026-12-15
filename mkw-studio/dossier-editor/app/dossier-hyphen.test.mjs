import { test } from "node:test";
import assert from "node:assert/strict";
import { formatExceptions, parseExceptions } from "./dossier-hyphen.mjs";
import { pdfData } from "./dossier-pdf.mjs";
import { newDossier } from "./dossier-model.mjs";

test("manual exception syntax is reversible and validated as a list", () => {
  const words = parseExceptions("Musik-ver-mittlung\nOrchester\nÖffent-lichkeit");
  assert.deepEqual(words[0], { word: "Musikvermittlung", boundaries: [5, 8] });
  assert.deepEqual(words[1].boundaries, []);
  assert.equal(formatExceptions(words), "Musik-ver-mittlung\nOrchester\nÖffent-lichkeit");
  assert.throws(() => parseExceptions("Musik-vermittlung\nMUSIKVERMITTLUNG"), /Zeile 2/);
  for (const invalid of ["-Wort", "Wort--teile", "Wort teil", "Wort2"])
    assert.throws(() => parseExceptions(invalid), /Zeile 1/);
});

test("exceptions affect PDF data only, not saved text or linked and split runs", () => {
  const model = newDossier("blank");
  const before = "«Musikvermittlung», Musikvermittlung@example.ch https://x.ch/Musikvermittlung";
  model.blocks = [
    { id: "heading-test", type: "heading", runs: [{ text: "Musikvermittlung" }] },
    { id: "paragraph-test", type: "paragraph", runs: [
      { text: before, italic: true },
      { break: "soft" },
      { text: "Musik", bold: true },
      { text: "vermittlung " },
      { text: "Musikvermittlung", href: "https://x.ch/" },
    ] },
  ];
  model.settings.hyphenation.exceptions = parseExceptions("Musik-vermittlung");
  const [heading, paragraph] = pdfData(model).blocks;
  assert.equal(heading.runs[0].text, "Musikvermittlung");
  assert.equal(paragraph.runs[0].text, before.replace("Musikvermittlung", "Musik\u00advermittlung"));
  assert.equal(paragraph.runs[0].italic, true);
  assert.equal(paragraph.runs[2].text + paragraph.runs[3].text, "Musikvermittlung ");
  assert.equal(paragraph.runs[4].text, "Musikvermittlung");
  assert.equal(model.blocks[1].runs[0].text, before);
  model.settings.hyphenation.headings = true;
  assert.equal(pdfData(model).blocks[0].runs[0].text, "Musik\u00advermittlung");
  model.settings.hyphenation.enabled = false;
  assert.equal(pdfData(model).blocks[1].runs[0].text, before);
});

test("automatic rule is used only for whole eligible words, behind manual rules", async () => {
  const { applyPdfExceptions } = await import("./dossier-hyphen.mjs");
  const project = newDossier("blank");
  const blocks = [{ type: "paragraph", runs: [{
    text: "Musikvermittlung Konzertveranstaltung Förderorganisation",
  }, { text: " Förderorganisation", href: "https://example.org" }]}];
  const settings = {
    ...project.settings.hyphenation,
    exceptions: parseExceptions("Musik-vermittlung\nKonzertveranstaltung"),
  };
  const calls = [];
  applyPdfExceptions(blocks, settings, (word) => {
    calls.push(word);
    return [6];
  });
  assert.deepEqual(calls, ["Förderorganisation"]);
  assert.equal(blocks[0].runs[0].text, "Musik\u00advermittlung Konzertveranstaltung Förder\u00adorganisation");
  assert.equal(blocks[0].runs[1].text, " Förderorganisation");
});
