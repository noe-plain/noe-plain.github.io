import assert from "node:assert/strict";
import test from "node:test";
import { cropAxes } from "./editor-media.mjs";

test("focus sliders exist only on a non-trivial crop axis", () => {
  assert.deepEqual(cropAxes(1200, 600, 1), { x: true, y: false });
  assert.deepEqual(cropAxes(600, 1200, 1), { x: false, y: true });
  assert.deepEqual(cropAxes(1600, 900, 16 / 9), { x: false, y: false });
  assert.deepEqual(cropAxes(2480, 3508, 210 / 297), { x: false, y: false });
  assert.deepEqual(cropAxes(1600, 900, undefined), { x: false, y: false });
  assert.deepEqual(cropAxes(0, 0, 1), { x: false, y: false });
});
