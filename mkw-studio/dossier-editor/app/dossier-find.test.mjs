import { test } from "node:test";
import assert from "node:assert/strict";
import { applyTextEdits, findText } from "./dossier-find.mjs";
import { changeBlock, newDossier, readDossier } from "./dossier-model.mjs";

let serial = 0;
const id = () => "search-" + ++serial;
const labels = { names: { paragraph: "Absatz" }, fields: { title: "Titel", caption: "Bildlegende" } };
const withBlocks = (...blocks) => readDossier({
  ...newDossier("blank", id), title: "MUSIK + Musik",
  blocks: blocks.map((block) => ({ ...block, id: id() })),
});

test("literal, Unicode case-aware matching with scoped counts across structured text", () => {
  const doc = withBlocks(
    { type: "bullets", items: [[{ text: "ORCHÉSTRE + [a]" }]] },
    { type: "budget", finance: { requested: null, income: [], expenses: [{ label: "MUSIK", cents: 12000 }] } },
  );
  const tests = [
    { q: "+", n: 2 }, { q: "[a]", n: 1 }, { q: "orchestre", n: 0 }, { q: "orchéstre", n: 1 },
    { q: "MUSIK", n: 3 }, { q: "MUSIK", exact: true, n: 2 }, { q: "MUSIK", scope: doc.blocks[1].id, n: 1 },
  ];
  for (const { q, n, ...opts } of tests)
    assert.equal(findText(doc, { query: q, ...opts }, labels).hits.length, n);
  assert.equal(findText(doc, { query: "12000" }, labels).hits.length, 0);
  const { hits } = findText(doc, { query: "MUSIK" }, labels);
  const { model, count } = applyTextEdits(doc, hits, "Konzert");
  assert.equal(count, 3);
  assert.equal(model.title, "Konzert + Konzert");
  assert.deepEqual(model.blocks[1].finance.expenses, [{ label: "Konzert", cents: 12000 }]);
});

test("rich matches retain link, marks and break type; matches crossing marks are read-only", () => {
  const doc = withBlocks({ type: "paragraph", runs: [
    { text: "Musik", bold: true, href: "https://example.com/musik" },
    { text: "vermittlung", italic: true },
    { break: "soft" },
    { text: "Musik" },
    { break: "paragraph" },
  ] });
  const cross = findText(doc, { query: "Musikvermittlung" }, labels).hits;
  assert.equal(cross.length, 1);
  assert.equal(cross[0].replaceable, false);
  assert.equal(applyTextEdits(doc, cross, "Streichmusik").model, doc);
  const { hits } = findText(doc, { query: "Musik", scope: doc.blocks[0].id }, labels);
  const { model, count } = applyTextEdits(doc, hits, "$& $1");
  assert.equal(count, 2);
  assert.deepEqual(model.blocks[0].runs, [
    { text: "$& $1", bold: true, href: "https://example.com/musik" },
    { text: "vermittlung", italic: true }, { break: "soft" },
    { text: "$& $1" }, { break: "paragraph" },
  ]);
  assert.equal(doc.blocks[0].runs[0].text, "Musik");
  assert.throws(() => applyTextEdits(doc, hits, "\n"));
  assert.throws(() => applyTextEdits(model, hits, "Alt"));
});

test("replace is atomic when a field would exceed its length limit", () => {
  const doc = withBlocks({ type: "summary", title: "Musik".padEnd(1000, "a") });
  const { hits } = findText(doc, { query: "Musik" }, labels);
  assert.throws(() => applyTextEdits(doc, hits, "Konzert"), /zu langer Text/);
  assert.equal(doc.title, "MUSIK + Musik");
});

test("duplicate makes a new editable block ID but does not duplicate media metadata", () => {
  const hash = "a".repeat(64);
  const doc = readDossier({
    ...newDossier("blank", id),
    assets: [{ hash, name: "Motiv.webp", mime: "image/webp", bytes: 250, width: 100, height: 100 }],
    blocks: [
      { id: "original", type: "imageText", image: { asset: hash, format: "square" }, runs: [{ text: "Konzert", italic: true }] },
      { id: "last", type: "pageBreak" },
    ],
  });
  const next = changeBlock(doc, { kind: "duplicate", id: "original" }, () => "copy");
  assert.deepEqual(next.blocks.map((block) => block.id), ["original", "copy", "last"]);
  assert.deepEqual(next.blocks[1], { ...doc.blocks[0], id: "copy" });
  assert.notEqual(next.blocks[0].runs[0], next.blocks[1].runs[0]);
  assert.deepEqual(next.assets, doc.assets);
});
