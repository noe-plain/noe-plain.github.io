"use strict";
// Rasterise only a bounded, reusable colour field, not the slide or export.
const studioMeshImages = new Map();
function studioMeshImage(value) {
  const key = JSON.stringify([value.kind, value.mesh]);
  let cached = studioMeshImages.get(key);
  if (cached) return cached;
  const pointMode = value.kind === "pointMesh",
    nodes = pointMode ? value.mesh.points : value.mesh.nodes,
    edge = 192,
    canvas = makeCanvas(edge, edge),
    ctx = canvas.getContext("2d"),
    pixels = ctx.createImageData(edge, edge),
    colours = nodes.map(({ colour, alpha }) => [
      parseInt(colour.slice(1, 3), 16) * alpha,
      parseInt(colour.slice(3, 5), 16) * alpha,
      parseInt(colour.slice(5, 7), 16) * alpha,
      alpha,
    ]),
    weights = new Float64Array(pointMode ? nodes.length : 4),
    indices = new Uint8Array(4);
  for (let py = 0, i = 0; py < edge; py++)
    for (let px = 0; px < edge; px++, i += 4) {
      const x = px / (edge - 1),
        y = py / (edge - 1);
      if (pointMode) studioPointMeshWeights(value.mesh, x, y, weights);
      else studioGridMeshWeights(value.mesh, x, y, indices, weights);
      let red = 0,
        green = 0,
        blue = 0,
        alpha = 0;
      for (let n = 0; n < weights.length; n++) {
        const w = weights[n],
          c = colours[pointMode ? n : indices[n]];
        red += w * c[0];
        green += w * c[1];
        blue += w * c[2];
        alpha += w * c[3];
      }
      if (alpha > 0) {
        pixels.data[i] = red / alpha;
        pixels.data[i + 1] = green / alpha;
        pixels.data[i + 2] = blue / alpha;
        pixels.data[i + 3] = alpha * 255;
      }
    }
  ctx.putImageData(pixels, 0, 0);
  if (studioMeshImages.size >= 12)
    studioMeshImages.delete(studioMeshImages.keys().next().value);
  cached = { canvas };
  studioMeshImages.set(key, cached);
  return cached;
}
function studioMeshCSS(value) {
  const image = studioMeshImage(value);
  image.url ??= image.canvas.toDataURL();
  return `url("${image.url}") center / 100% 100% no-repeat`;
}
function studioMeshPattern(ctx, value, o, channel) {
  const entry = studioMeshImage(value),
    image = entry.canvas,
    n = image.width;
  const width = Math.max(1, o.w),
    height = Math.max(1, o.h);
  let sx = width / n,
    sy = height / n,
    px = 0,
    py = 0,
    source = image;
  if (channel === "stroke") {
    // Extend edge colours over stroke/caps without repeating. Adapt the
    // centre size for extreme aspect ratios so padding always stays bounded.
    const pad = carouselVectorPadding(o);
    const aw = Math.min(n, Math.max(1, Math.floor((192 * width) / pad)));
    const ah = Math.min(n, Math.max(1, Math.floor((192 * height) / pad)));
    sx = width / aw;
    sy = height / ah;
    px = Math.min(192, Math.ceil(pad / sx));
    py = Math.min(192, Math.ceil(pad / sy));
    const key = `${aw}:${ah}:${px}:${py}`;
    if (entry.stroke?.key !== key) {
      const canvas = makeCanvas(aw + 2 * px, ah + 2 * py),
        pen = canvas.getContext("2d");
      const segments = (p, inner) => [
        [0, 1, 0, p],
        [0, n, p, inner],
        [n - 1, 1, p + inner, p],
      ];
      for (const [x, w, dx, dw] of segments(px, aw))
        for (const [y, h, dy, dh] of segments(py, ah))
          pen.drawImage(image, x, y, w, h, dx, dy, dw, dh);
      entry.stroke = { key, canvas };
    }
    source = entry.stroke.canvas;
  }
  const pattern = ctx.createPattern(source, "no-repeat");
  pattern.setTransform(
    new DOMMatrix().translate(-px * sx, -py * sy).scale(sx, sy),
  );
  return pattern;
}
