import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatRuns,
  replaceChangedText,
  replaceRuns,
  runText,
} from "./dossier-rich.mjs";

test("replace the selected occurrence among equal letters without corrupting adjacent styles", () => {
  const runs = [
    { text: "a", bold: true },
    { text: "a", italic: true },
    { text: "a" },
  ];
  assert.deepEqual(
    replaceChangedText(runs, "aa", {
      start: 2,
      end: 2,
      type: "deleteContentBackward",
    }),
    [{ text: "a", bold: true }, { text: "a" }],
  );
  assert.deepEqual(
    replaceChangedText(runs, "aba", { start: 1, end: 2, type: "insertText" }),
    [{ text: "a", bold: true }, { text: "b", italic: true }, { text: "a" }],
  );
});
test("selection formatting retains existing styles, links, and hard / soft breaks", () => {
  const runs = [
    { text: "A", href: "https://example.org/" },
    { break: "soft" },
    { text: "B", italic: true },
    { break: "paragraph" },
    { text: "CD" },
  ];
  const bold = formatRuns(runs, 0, 5, "bold");
  assert.deepEqual(bold, [
    { text: "A", bold: true, href: "https://example.org/" },
    { break: "soft" },
    { text: "B", bold: true, italic: true },
    { break: "paragraph" },
    { text: "C", bold: true },
    { text: "D" },
  ]);
  assert.deepEqual(formatRuns(bold, 0, 1, "href", "")[0], {
    text: "A",
    bold: true,
  });
  assert.throws(() => formatRuns(bold, 0, 1, "href", "javascript:alert(1)"));
  assert.deepEqual(replaceRuns(bold, 4, 4, "\n", "soft").slice(-3), [
    { break: "soft" },
    { text: "C", bold: true },
    { text: "D" },
  ]);
  assert.equal(runText(runs), "A\nB\nCD");
});
test("long edits do not split UTF-16 supplementary characters", () => {
  const text = "a".repeat(23999) + "🎻";
  const runs = replaceRuns([], 0, 0, text);
  assert.equal(runs.length, 2);
  assert.equal(runs[1].text, "🎻");
  assert.equal(runText(runs), text);
});

test("word protection resolves only a single Unicode word near the selection or caret", async () => {
  const { protectionWord } = await import("./editor-rich.mjs");
  const text = "Das Zürcher Konzert";
  assert.equal(protectionWord(text, 4, 11), "Zürcher");
  assert.equal(protectionWord(text, 6), "Zürcher");
  assert.equal(protectionWord(text, 8, 9), "Zürcher");
  assert.equal(protectionWord(text, 3, 12), "Zürcher");
  assert.equal(protectionWord(text, 4, 19), null);
  assert.equal(protectionWord("—  !", 2), null);
  assert.equal(protectionWord("Plan12", 2), null);
  assert.equal(protectionWord("z", 0), null);
  assert.equal(protectionWord("a".repeat(161), 90), null);
  assert.equal(protectionWord("Zu\u0308rich", 2), "Zürich");
  assert.equal(protectionWord("🪕 Zürich", 5), "Zürich");
});

test("accent can be toggled independently of bold, italic and links", () => {
  const runs = [{ text: "AB", bold: true }, { text: "CD", italic: true, href: "https://example.org/" }];
  const styled = formatRuns(runs, 1, 3, "accent");
  assert.equal(styled.length, 4);
  assert.deepEqual(styled[1], { text: "B", bold: true, accent: true });
  assert.deepEqual(styled[2], { ...runs[1], text: "C", accent: true });
  assert.deepEqual(formatRuns(styled, 1, 3, "accent"), runs);
});
