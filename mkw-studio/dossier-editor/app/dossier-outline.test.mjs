import assert from "node:assert/strict";
import test from "node:test";
import { outlineBlockTitle } from "./editor-outline.mjs";

test("outline titles distinguish user labels, rich text, names and type fallbacks", () => {
  assert.equal(outlineBlockTitle({ title: "  Konzert\n2027", name: "A" }, "Projekt"), "Konzert");
  assert.equal(outlineBlockTitle({ title: "  ", name: " Maja " }, "Projekt"), "Maja");
  assert.equal(outlineBlockTitle({ runs: [{ text: "Erster Teil" }, { break: "paragraph" }, { text: "Zweiter Teil" }] }, "Absatz"), "Erster Teil");
  assert.equal(outlineBlockTitle({}, "Absatz"), "Absatz");
  assert.equal(outlineBlockTitle({ title: "🎶".repeat(91) }, "Absatz"), "🎶".repeat(90));
});
