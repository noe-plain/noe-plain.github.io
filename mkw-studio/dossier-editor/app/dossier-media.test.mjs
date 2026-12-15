import { test } from "node:test";
import assert from "node:assert/strict";
import { cropRaster, rasterInfo } from "./dossier-media.mjs";

test("rejects invalid types and oversized raster dimensions before decoding", () => {
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lT8AAAAASUVORK5CYII=",
      "base64",
    ),
  );
  assert.deepEqual(rasterInfo(png), { mime: "image/png", width: 1, height: 1 });
  const view = new DataView(png.buffer);
  view.setUint32(16, 12000);
  view.setUint32(20, 10000);
  assert.throws(() => rasterInfo(png), /40 Megapixel/);
  assert.throws(() => rasterInfo(png.subarray(0, 24)));
  assert.throws(() => rasterInfo(new TextEncoder().encode("<svg />")));
});

test("crop uses the same positioning as object-position without stretching", () => {
  assert.deepEqual(
    cropRaster(960, 480, { format: "square", focus: { x: 1, y: 0.5 } }),
    { x: 480, y: 0, w: 480, h: 480 },
  );
  assert.deepEqual(
    cropRaster(400, 800, { format: "auto", focus: { x: 0, y: 1 } }),
    { x: 0, y: 0, w: 400, h: 800 },
  );
});
