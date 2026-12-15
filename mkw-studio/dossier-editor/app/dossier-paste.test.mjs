import { test } from "node:test";
import assert from "node:assert/strict";
import { clipboardRuns, plainClipboardBlocks, readClipboard } from "./dossier-paste.mjs";
import { insertRuns } from "./dossier-rich.mjs";
import { appendBlocks, newDossier, readDossier } from "./dossier-model.mjs";

test("plain insertion preserves empty paragraphs and adjacent authored formats", () => {
  const input = [{ text: "Vor", bold: true }, { text: "weg" }, { text: "Nach", italic: true }];
  const incoming = clipboardRuns(plainClipboardBlocks("Konzert\r\n\rProgramm"));
  assert.deepEqual(insertRuns(input, 3, 6, incoming), [
    { text: "Vor", bold: true }, { text: "Konzert" }, { break: "paragraph" },
    { break: "paragraph" }, { text: "Programm" }, { text: "Nach", italic: true },
  ]);
  assert.throws(() => plainClipboardBlocks("a".repeat(24001)), /zu gross/);
  const transfer = { getData: (kind) => kind === "text/plain" ? "Text" : "x".repeat(480001) };
  assert.deepEqual(readClipboard(transfer, {}), [{ type: "paragraph", runs: [{ text: "Text" }] }]);
});

test("pasted structural blocks are validated together, append in order, and leave the previous model unchanged", () => {
  const previous = newDossier("blank", () => "project");
  const incoming = [
    { type: "heading", level: 1, runs: [{ text: "Vermittlung" }] },
    { type: "bullets", items: [[{ text: "Ziel 1" }]] },
  ];
  const ids = ["first", "second"];
  const next = appendBlocks(previous, incoming, () => ids.shift());
  assert.deepEqual(next, readDossier({
    ...previous,
    blocks: incoming.map((block, i) => ({ ...block, id: i === 0 ? "first" : "second" })),
  }));
  assert.throws(() => appendBlocks(previous, incoming, () => "same"));
  assert.throws(() => appendBlocks(previous, [...incoming, { type: "unknown" }]));
  assert.deepEqual(previous.blocks, []);
});
