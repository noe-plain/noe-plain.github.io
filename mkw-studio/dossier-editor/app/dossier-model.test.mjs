import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blockTypes,
  changeBlock,
  newDossier,
  readDossier,
  safeLink,
} from "./dossier-model.mjs";
const ids = () => {
  let n = 0;
  return () => "id-" + ++n;
};
const blank = () => newDossier("blank", ids());
test("The two starter recipes are independent and share the same structured model", () => {
  const first = newDossier("short", ids()),
    second = newDossier("full", ids());
  assert.deepEqual(
    first.blocks.map((v) => v.type),
    ["cover", "summary", "request", "contact"],
  );
  assert.deepEqual(second.blocks.map(({ type }) => type), [
    "cover", "table", "project", "project", "project", "project", "project",
    "project", "project", "project", "budget", "request", "contact",
  ]);
  assert.equal(second.blocks[1].title, "Management Summary");
  assert.equal(second.blocks[1].showHeader, false);
  assert.ok(first.blocks.slice(1).every((block) => !block.title));
  assert.equal(second.settings.hyphenation.headings, false);
  assert.equal(second.language, "de-CH");
  second.blocks[0].title = "Projekt Titel";
  assert.equal(first.blocks[0].title, "");
  assert.deepEqual(readDossier(JSON.parse(JSON.stringify(second))), second);
  assert.equal(new Set(blockTypes).size, blockTypes.length);
  assert.ok(
    ["paragraph", "pageBreak", "budget", "partners"].every((type) =>
      blockTypes.includes(type),
    ),
  );
});
test("Block operations preserve input and keep unique, stable IDs", () => {
  const source = blank();
  const draft = changeBlock(
    source,
    {
      kind: "add",
      block: {
        type: "heading",
        level: 1,
        runs: [{ text: "Konzert", bold: true, style: "ignored" }],
      },
    },
    () => "heading",
  );
  assert.equal(source.blocks.length, 0);
  assert.deepEqual(draft.blocks[0].runs, [{ text: "Konzert", bold: true }]);
  assert.equal(draft.blocks[0].flow.keepWithNext, true);
  const dupe = changeBlock(
    draft,
    { kind: "duplicate", id: "heading" },
    () => "heading2",
  );
  assert.throws(
    () =>
      changeBlock(dupe, { kind: "duplicate", id: "heading" }, () => "heading2"),
    /doppelten IDs/,
  );
  const moved = changeBlock(dupe, { kind: "move", id: "heading2", index: 0 });
  assert.deepEqual(
    moved.blocks.map((b) => b.id),
    ["heading2", "heading"],
  );
  const update = changeBlock(moved, {
    kind: "update",
    id: "heading",
    patch: { type: "image", id: "other", level: 3 },
  });
  assert.deepEqual(update.blocks[1], { ...moved.blocks[1], level: 3 });
  assert.deepEqual(
    changeBlock(update, { kind: "delete", id: "heading" }).blocks.map(
      (b) => b.id,
    ),
    ["heading2"],
  );
});
test("Semantic text and hard/soft breaks survive JSON without imported style or URLs", () => {
  const runs = [
    { text: "Konzert & Projekttitel", italic: true },
    { break: "soft" },
    { text: "CHF 1’250" },
    { break: "paragraph" },
    { text: "Ansprechperson", href: "mailto:example@example.org" },
  ];
  const doc = changeBlock(
    blank(),
    { kind: "add", block: { type: "paragraph", runs } },
    () => "p",
  );
  assert.deepEqual(
    readDossier(JSON.parse(JSON.stringify(doc))).blocks[0].runs,
    runs,
  );
  assert.throws(() => safeLink("javascript:alert(1)"), TypeError);
  assert.throws(() => safeLink("https://user:secret@example.org"), TypeError);
  assert.throws(
    () => safeLink("mailto:test@example.org?subject=Hi%0ABcc:x"),
    TypeError,
  );
  assert.throws(
    () =>
      changeBlock(
        blank(),
        {
          kind: "add",
          block: { type: "paragraph", runs: [{ text: "mit\nUmbruch" }] },
        },
        () => "p",
      ),
    /eigenen Eintrag/,
  );
});
test("Multiple blocks reuse one media manifest entry; missing and duplicate entries fail", () => {
  const hash = "1".repeat(64);
  const initial = {
    ...blank(),
    assets: [
      {
        hash,
        name: "foto.webp",
        mime: "image/webp",
        bytes: 120,
        width: 600,
        height: 400,
      },
    ],
  };
  const options = {
    kind: "add",
    block: {
      type: "image",
      image: { asset: hash, focus: { x: 0.2, y: 0.7 }, format: "wide" },
    },
  };
  const a = changeBlock(initial, options, () => "image");
  const b = changeBlock(
    a,
    { kind: "duplicate", id: "image" },
    () => "same-asset",
  );
  assert.equal(b.assets.length, 1);
  assert.equal(b.blocks[1].image.asset, hash);
  assert.throws(() => readDossier({ ...b, assets: [] }), /fehlt/);
  assert.throws(
    () => readDossier({ ...a, assets: [...a.assets, ...a.assets] }),
    /Doppelte/,
  );
  assert.throws(
    () =>
      changeBlock(a, {
        kind: "update",
        id: "image",
        patch: { image: { asset: hash, focus: { x: 2, y: 0 } } },
      }),
    /ausserhalb/,
  );
});
test("Project formats, rows, unknown block types and invalid settings fail closed", () => {
  const d = blank();
  assert.throws(() => readDossier({ ...d, version: 99 }), /nicht unterstützt/);
  assert.throws(
    () => readDossier({ ...d, blocks: [{ id: "x", type: "constructor" }] }),
    /Unbekannter/,
  );
  assert.throws(
    () =>
      changeBlock(
        d,
        {
          kind: "add",
          block: { type: "table", columns: ["A", "B"], rows: [["nur A"]] },
        },
        () => "t",
      ),
    /unterschiedlich/,
  );
  assert.throws(
    () => readDossier({ ...d, settings: { hyphenation: { consecutive: -1 } } }),
    /Ungültige Zahl/,
  );
  const valid = readDossier({
    ...d,
    settings: {
      hyphenation: {
        exceptions: [
          { word: "Schifffahrt", boundaries: [] },
          { word: "Musikvermittlung", boundaries: [8, 5] },
        ],
      },
    },
  });
  assert.deepEqual(valid.settings.hyphenation.exceptions, [
    { word: "Schifffahrt", boundaries: [] },
    { word: "Musikvermittlung", boundaries: [5, 8] },
  ]);
});

test("gallery validates references, size and column count without colliding with table columns", () => {
  const asset = "4".repeat(64);
  const assets = [{ hash: asset, name: "probe.png", mime: "image/png", bytes: 120, width: 300, height: 220 }];
  const gallery = { id: "pictures", type: "gallery", photos: [{ asset, alt: "Orchester" }], galleryColumns: 3 };
  const load = data => readDossier({ ...blank(), assets, blocks: [{ ...gallery, ...data }] });
  const model = load({});
  assert.deepEqual(readDossier(JSON.parse(JSON.stringify(model))), model);
  assert.equal(model.blocks[0].galleryColumns, 3);
  assert.equal(model.blocks[0].columns, undefined);
  assert.throws(() => load({ galleryColumns: 4 }));
  assert.throws(() => load({ photos: [{ asset: "5".repeat(64) }] }));
  assert.throws(() => load({ photos: Array(21).fill({ asset }) }));
  assert.throws(() => load({ photos: [{ asset, alt: "x".repeat(501) }] }));
});
test("contents retains its own title, depth and optional page numbers", () => {
  const block = { type: "contents", id: "toc", title: "Im Überblick", depth: 2, numbers: false };
  const load = attrs => readDossier({ ...blank(), blocks: [{ ...block, ...attrs }] });
  const saved = load({});
  assert.equal(saved.blocks[0].numbers, false);
  assert.equal(saved.blocks[0].depth, 2);
  assert.equal(saved.blocks[0].title, block.title);
  assert.throws(() => load({ depth: 4 }));
  assert.throws(() => load({ numbers: "nein" }));
});
