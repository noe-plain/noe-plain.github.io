import { test } from "node:test";
import assert from "node:assert/strict";
import { newDossier, changeBlock } from "./dossier-model.mjs";
import { decodeDossier, encodeDossier } from "./dossier-file.mjs";
import { sha256 } from "../../studio/static/mkw-zip/zip-reader.mjs";

const base =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lT8AAAAASUVORK5CYII=";
const bytes = new Uint8Array(Buffer.from(base, "base64"));
const blob = new Blob([bytes], { type: "image/png" });
const hash = await sha256(bytes);
const image = {
  hash,
  name: "Beispiel.png",
  mime: "image/png",
  width: 1,
  height: 1,
  bytes: bytes.length,
};
const assets = new Map([[hash, blob]]);
function example() {
  let i = 0;
  const model = {
    ...newDossier("short", () => "id-" + ++i),
    title: "Dossier mit ü",
    assets: [image],
  };
  const a = changeBlock(
    model,
    { kind: "add", block: { type: "image", image: { asset: hash } } },
    () => "picture",
  );
  return changeBlock(a, { kind: "duplicate", id: "picture" }, () => "second");
}
test("Dossier rolls through standard ZIP with one media entry and exact UTF-8 model", async () => {
  const input = example();
  const out = await encodeDossier(input, assets);
  const decoded = await decodeDossier(out);
  assert.equal(out.type, "application/zip");
  assert.deepEqual(decoded.model, input);
  assert.equal(decoded.assets.size, 1);
  assert.deepEqual(
    new Uint8Array(await decoded.assets.get(hash).arrayBuffer()),
    bytes,
  );
  const end = new DataView(await out.slice(out.size - 22).arrayBuffer());
  assert.equal(end.getUint16(10, true), 2);
});
test("Missing or substituted bytes cannot be written or loaded", async () => {
  const input = example();
  await assert.rejects(encodeDossier(input), /beschädigt|unbekannt/);
  const replacement = bytes.slice();
  replacement[replacement.length - 1] ^= 128;
  await assert.rejects(
    encodeDossier(input, new Map([[hash, new Blob([replacement])]])),
    /beschädigt/,
  );
  const out = await encodeDossier(input, assets);
  const flipped = new Uint8Array(await out.arrayBuffer());
  const mediaAt = flipped.findIndex(
    (b, i) => b === 137 && flipped[i + 1] === 80 && flipped[i + 2] === 78,
  );
  assert.ok(mediaAt > 30);
  flipped[mediaAt + 9] ^= 1;
  await assert.rejects(decodeDossier(new Blob([flipped])), /beschädigt/);
});
test("Rejects header mismatches, malformed archive, unsupported profiles and traversal names", async () => {
  const zip = await encodeDossier(example(), assets);
  await assert.rejects(
    decodeDossier(zip.slice(0, zip.size - 1)),
    /beschädigt|unbekannt/,
  );
  const modify = async (fn) => {
    const data = new Uint8Array(await zip.arrayBuffer());
    fn(data, new DataView(data.buffer));
    await assert.rejects(
      decodeDossier(new Blob([data])),
      /beschädigt|unbekannt/,
    );
  };
  await modify((_, v) => v.setUint16(8, 8, true));
  await modify((d) => {
    d[30] = 46;
    d[31] = 46;
    d[32] = 47;
  });
  await modify((d, v) => v.setUint32(d.length - 22 + 16, 0, true));
});
test("SVG content isn't accepted without normalization", async () => {
  const media = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], {
    type: "image/svg+xml",
  });
  const svgHash = await sha256(new Uint8Array(await media.arrayBuffer()));
  const doc = {
    ...newDossier("blank", () => "test-svg"),
    assets: [{ ...image, bytes: media.size, mime: media.type, hash: svgHash }],
  };
  await assert.rejects(
    encodeDossier(doc, new Map([[svgHash, media]])),
    /nicht unterstütztes Format/,
  );
});
