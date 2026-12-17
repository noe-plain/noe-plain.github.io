// Share the existing A4 inner-page geometry, in millimetres, across the PDF
// vector ornament and the cover mask. The photo keeps its full-page crop.
const a4 = { width: 210, height: 297 };
const mmRect = (x, y, w, h) => Object.freeze({ x:x/a4.width, y:y/a4.height, w:w/a4.width, h:h/a4.height });
export const sheetAngleMm = Object.freeze([
  [0, 75], [105, 180], [210, 75], [210, 120], [105, 225], [0, 120],
].map(Object.freeze));
const wordmarkWidth = 78;
export const coverLayout = Object.freeze({
  ratio: a4.width / a4.height,
  referenceWidth: 1190,
  contrastMargin: 50,
  logo: mmRect(119.5, 269.5, wordmarkWidth, wordmarkWidth * 118.017 / 618.328),
  credit: mmRect(8, 272, 100, 15),
  title: mmRect(6, 12, 198, 92),
});

export function photoCrop(width, height, focus) {
  const w = Math.min(width, height * coverLayout.ratio);
  const h = Math.min(height, width / coverLayout.ratio);
  return { x: (width - w) * focus.x, y: (height - h) * focus.y, w, h };
}

export function contrastRegion(width, height, rect, padding = 0) {
  const px = padding * width / coverLayout.referenceWidth;
  const left = Math.max(0, Math.floor(rect.x * width - px));
  const top = Math.max(0, Math.floor(rect.y * height - px));
  const right = Math.min(width, Math.ceil((rect.x + rect.w) * width + px));
  const bottom = Math.min(height, Math.ceil((rect.y + rect.h) * height + px));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

const srgb = Array.from({ length: 256 }, (_, n) => {
  const c = n / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export function coverInk(rgba) {
  // Compare the lower tenth percentile of contrast in both directions.
  // A specular highlight or a few dark hairs should not control the whole logo.
  const histogram = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = 0.2126 * srgb[rgba[i]] + 0.7152 * srgb[rgba[i + 1]] + 0.0722 * srgb[rgba[i + 2]];
    histogram[Math.round(lum * 255)]++;
  }
  function quantile(q) {
    const rank = Math.floor((rgba.length / 4 - 1) * q);
    let count = 0;
    for (let i = 0; i < histogram.length; i++) {
      count += histogram[i];
      if (count > rank) return i / 255;
    }
    return 1;
  }
  const darkInk = 0.2126 * srgb[35] + 0.7152 * srgb[31] + 0.0722 * srgb[32];
  const near = quantile(0.1), far = quantile(0.9);
  const ratio = (a, b) => (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
  const black = near <= darkInk && far >= darkInk ? 1 : Math.min(ratio(near,darkInk),ratio(far,darkInk));
  const white = 1.05 / (quantile(0.9) + 0.05);
  return white > black ? "white" : "black";
}

export function coverAnglePoints(width, height) {
  return sheetAngleMm.map(([x, y]) => [x * width / a4.width, (y + 3) * height / a4.height]);
}

export function mirrorCoverPhoto(context, bitmap, focus, { width, height }) {
  const { x, y, w, h } = photoCrop(bitmap.width, bitmap.height, focus);
  const paint = () => context.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
  // The visible page remains opaque, even when the supplied image is transparent.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  paint();
  // Extend the arms beyond the crop so the glow continues to the page edge.
  const blur = 50 * width / coverLayout.referenceWidth;
  const pad = 3 * blur;
  const rise = pad * (height / a4.height) / (width / a4.width);
  const points = coverAnglePoints(width, height).map(([px, py]) => {
    if (px === 0) return [-pad, py - rise];
    if (px === width) return [width + pad, py - rise];
    return [px, py];
  });
  context.save();
  try {
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.closePath();
    context.save();
    context.shadowColor = "#ffffffcc";
    context.shadowBlur = blur;
    context.fill();
    context.restore();
    context.clip();
    context.translate(width, 0);
    context.scale(-1, 1);
    paint();
  } finally {
    context.restore();
  }
}
