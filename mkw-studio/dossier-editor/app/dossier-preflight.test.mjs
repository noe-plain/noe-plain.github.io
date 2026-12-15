import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight } from "./dossier-preflight.mjs";

test("preflight only flags a photo when needed or actually attached", () => {
  const project = { title: "Dossier", blocks: [
    { id: "optional-portrait", type: "portrait", image: null },
    { id: "missing-file", type: "image", image: { asset: "missing" } },
    { id: "empty-slot", type: "imageText", image: null },
    { id: "cover", type: "cover", image: { asset: "cover" } },
    { id: "image-with-credit", type: "image", image: { asset: "photo" }, credit: "Person", alt: "Bühne" },
  ] };
  assert.deepEqual(preflight(project, (hash) => hash !== "missing").map(
    ({ severity, blockId, code }) => [severity, blockId, code],
  ), [
    ["error", "missing-file", "missing-asset"],
    ["warning", "empty-slot", "no-image"],
    ["warning", "cover", "cover-image"],
  ]);
});
test("incomplete budget blocks PDF but a request above calculated need is a review hint", () => {
  const make = (expenses, requested) => {
    const budget = { id: "budget", finance: { income: [], expenses, requested } };
    return preflight({ title: "Dossier", blocks: [budget] }, () => false);
  };
  assert.equal(make([{ label: "Druck", cents: null }], 50000)[0].severity, "error");
  assert.equal(make([{ label: "Druck", cents: 40000 }], 50000)[0].severity, "hint");
  assert.deepEqual(make([{ label: "", cents: null }], null), []);
});
