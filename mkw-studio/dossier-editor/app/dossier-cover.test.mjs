import test from "node:test";
import assert from "node:assert/strict";
import { coverLayout, photoCrop, contrastRegion, coverInk } from "./dossier-cover.mjs";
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

test("cover angle matches its measured tip and has a right angle in physical A4 coordinates", () => {
  const { leftY, rightY, tipX, tipY } = coverLayout.angle;
  assert.equal(Math.round(leftY * 297), 148);
  assert.equal(Math.round(rightY * 297), 146);
  assert.equal(Math.round(tipY * 297), 252);
  assert.ok(Math.abs((tipY - leftY) * 297 - tipX * 210) < 1e-10);
  assert.ok(Math.abs((tipY - rightY) * 297 - (1 - tipX) * 210) < 1e-10);
  assert.ok(Math.abs(coverLayout.logo.x * 210 - 119.5) < 1e-10);
  assert.equal(coverLayout.title.x * 210, 6);
});
