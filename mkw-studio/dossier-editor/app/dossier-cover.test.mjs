import test from "node:test";
import assert from "node:assert/strict";
import { coverLayout, photoCrop, contrastRegion, coverInk, coverAnglePoints, sheetAngleMm } from "./dossier-cover.mjs";
const fill = (shade, n = 64) => new Uint8ClampedArray(Array.from({length:n}, () => [shade,shade,shade,255]).flat());

test("cover is A4 at any focus, fills without stretching, no need to resample the original", () => {
  const crop = photoCrop(4000, 2300, {x:1, y:0.5});
  assert.ok(Math.abs(crop.w / crop.h - 210 / 297) < 0.000001);
  assert.equal(crop.x + crop.w, 4000);
  assert.equal(crop.y, 0);
});
test("logo contrast samples the whole box and 50 reference pixels at either resolution", () => {
  const normal = contrastRegion(1190,1684,coverLayout.logo,50);
  const small = contrastRegion(595,842,coverLayout.logo,50);
  assert.ok(Math.abs(normal.w / 2 - small.w) <= 1);
  assert.ok(normal.y + normal.h <= 1684 && normal.y < coverLayout.logo.y * 1684);
  assert.equal(coverInk(fill(242)), "black");
  assert.equal(coverInk(fill(24)), "white");
  assert.equal(coverInk(Uint8ClampedArray.of(...fill(240), ...fill(2, 2))), "black");
});

test("the cover retains both right angles and shifts the inner-page shape down 3 mm", () => {
  assert.deepEqual(sheetAngleMm, [[0, 75], [105, 180], [210, 75], [210, 120], [105, 225], [0, 120]]);
  assert.deepEqual(coverAnglePoints(210, 297), sheetAngleMm.map(([x, y]) => [x, y+3]));
  const points = coverAnglePoints(420, 594);
  assert.deepEqual(points, sheetAngleMm.map(([x, y]) => [2*x, 2*(y+3)]));
  const delta = (a, b) => points[a].map((v, i) => v - points[b][i]);
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
  assert.equal(dot(delta(0, 1), delta(2, 1)), 0);
  assert.equal(dot(delta(3, 4), delta(5, 4)), 0);
  assert.deepEqual(delta(0, 1), delta(5, 4));
  assert.deepEqual(delta(2, 1), delta(3, 4));
  assert.ok(Math.abs(coverLayout.logo.x * 210 - 119.5) < 1e-10);
  assert.equal(coverLayout.title.x * 210, 6);
});
