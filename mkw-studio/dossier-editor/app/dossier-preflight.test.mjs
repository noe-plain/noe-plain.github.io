import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight } from "./dossier-preflight.mjs";

test("preflight only flags a photo when needed or actually attached", () => {
  const project = { title: "Dossier", blocks: [
    { id: "optional-portrait", type: "portrait", image: null },
    { id: "missing-file", type: "image", image: { asset: "missing" } },
    { id: "empty-slot", type: "imageText", image: null },
    { id: "cover", type: "cover", image: { asset: "cover" }, alt: "Bühne", credit: "Foto" },
    { id: "image-with-credit", type: "image", image: { asset: "photo" }, credit: "Person", alt: "Bühne" },
  ] };
  assert.deepEqual(preflight(project, (hash) => hash !== "missing").map(
    ({ severity, blockId, code }) => [severity, blockId, code],
  ), [
    ["error", "missing-file", "missing-asset"],
    ["warning", "empty-slot", "no-image"],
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

test("budget issues target the exact missing field, without duplicate invalid-draft errors", () => {
  const finance = {
    income: [{ label: "", cents: 200 }, { label: "", cents: null }],
    expenses: [{ label: "Druck", cents: null }, { label: "Taxi", cents: null }],
    requested: null,
  };
  const draft = { severity: "error", code: "invalid-budget-amount", blockId: "b",
    fieldId: "b-expenses-amount-0", message: "Ungültiger Betrag.", draftValue: "fragen" };
  assert.deepEqual(preflight({ title: "Dossier", blocks: [{ id: "b", finance }] }, () => false, null, [draft])
    .map(({ code, fieldId }) => [code, fieldId]), [
    ["invalid-budget-amount", "b-expenses-amount-0"],
    ["partial-budget", "b-income-pos-0"],
    ["partial-budget", "b-expenses-amount-1"],
  ]);
});

test("low-resolution warnings distinguish original shortage from e-mail downsampling", () => {
  const project = { title: "Dossier", blocks: [
    { id: "first", type: "image", image: { asset: "one" }, credit: "Fotografie", alt: "Bild" },
    { id: "second", type: "cover", image: { asset: "two" }, credit: "Fotografie", alt: "Bild" },
  ] };
  const [original, profile] = preflight(project, () => true, { profile: "mail", split: [], rasters: [
    { id: "first", role: "image", ppi: 84, sourcePpi: 84 },
    { id: "second", role: "image", ppi: 132, sourcePpi: 240 },
  ] });
  assert.match(original.message, /Original mit mehr Pixeln/);
  assert.match(profile.message, /240 ppi.*E-Mail-Qualität.*Hohe Bildqualität/);
});
